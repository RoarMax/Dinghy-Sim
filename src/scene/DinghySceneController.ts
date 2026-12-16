/**
 * @file DinghySceneController.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * I kept Three.js completely separated from React inside this single controller class so
 * WebGL renders smoothly every frame without React re-rendering the canvas! React only gets
 * throttled HUD snapshots ~10 times per second.
 */

import * as THREE from 'three';
import {
  ArcadeCutsceneEvent,
  ArcadeCutsceneType,
  BoatState,
  CameraMode,
  ControlInputs,
  FleetCompetitor,
  GamePhase,
  RaceStanding,
  SafetyDriverId,
  SailorSetup,
} from '../sim/dinghyTypes';
import { clearGybeSnag, jumpStartCountdown, rightCapsizedBoat, stepDinghyPhysics } from '../sim/dinghyPhysics';
import { sampleWaveHeight } from '../sim/waveField';
import { applyFleetSeparation, computeFleetStandings, stepFleetCompetitor } from '../sim/fleetAi';
import { clearDinghyFromHazard } from '../sim/worldObstacles';
import { DinghyBoatModel } from './dinghyBoatModel';
import { OceanEnvironment } from './oceanEnvironment';
import { SailingAudioEngine } from '../audio/sailingAudio';

const SAFETY_DRIVER_IDS: SafetyDriverId[] = ['veteran', 'lady', 'rugged'];
const FIXED_DT = 1 / 120;
const MAX_FIXED_STEPS_PER_FRAME = 12;

export interface SceneControllerCallbacks {
  onHudUpdate: (snapshot: BoatState, standings: RaceStanding[]) => void;
  onRaceFinish: (snapshot: BoatState, standings: RaceStanding[]) => void;
  onArcadeCutscene: (event: ArcadeCutsceneEvent) => void;
  onGybeSnag: () => void;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Self-contained Three.js scene controller mounted once inside an isolated DOM container.
 */
export class DinghySceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;
  private readonly boatModel: DinghyBoatModel;
  private readonly aiBoatModels: DinghyBoatModel[] = [];
  private readonly oceanEnv: OceanEnvironment;
  private readonly audio: SailingAudioEngine;
  private readonly callbacks: SceneControllerCallbacks;

  private readonly stateRef: { current: BoatState };
  private readonly setupRef: { current: SailorSetup };
  private readonly inputsRef: { current: ControlInputs };
  private readonly phaseRef: { current: GamePhase };
  private readonly cameraModeRef: { current: CameraMode };
  private readonly competitorsRef: { current: FleetCompetitor[] };
  private readonly cutsceneActiveRef: { current: boolean };

  private frameId = 0;
  private disposed = false;
  private lastNowMs = 0;
  private elapsedSec = 0;
  private stepAccumulator = 0;
  private hudThrottleAccum = 0;
  private finishNotified = false;
  private latestStandings: RaceStanding[] = [];
  private rockGraceTimer = 0;
  private ribGraceTimer = 0;
  private gybeSnagGraceTimer = 0;
  private capsizeCutsceneShown = false;
  private lastDriverIdx = -1;
  private countdownScale: 1 | 5 = 1;
  private hitCounts: Record<ArcadeCutsceneType, number> = {
    rocks: 0,
    safetyRib: 0,
    capsize: 0,
  };

  private orbitYaw = 0.55;
  private orbitPitch = 0.28;
  private orbitDist = 9.2;
  private fpLookYaw = 0;
  private fpLookPitch = -0.04;
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private readonly _camTargetPos = new THREE.Vector3();
  private readonly _camLookAt = new THREE.Vector3();
  private readonly _currentLookAt = new THREE.Vector3();
  private readonly _eyeWorld = new THREE.Vector3();
  private readonly _resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    refs: {
      stateRef: { current: BoatState };
      setupRef: { current: SailorSetup };
      inputsRef: { current: ControlInputs };
      phaseRef: { current: GamePhase };
      cameraModeRef: { current: CameraMode };
      competitorsRef: { current: FleetCompetitor[] };
      cutsceneActiveRef: { current: boolean };
    },
    callbacks: SceneControllerCallbacks,
  ) {
    this.container = container;
    this.stateRef = refs.stateRef;
    this.setupRef = refs.setupRef;
    this.inputsRef = refs.inputsRef;
    this.phaseRef = refs.phaseRef;
    this.cameraModeRef = refs.cameraModeRef;
    this.competitorsRef = refs.competitorsRef;
    this.cutsceneActiveRef = refs.cutsceneActiveRef;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.15, 2800);
    this.camera.position.set(stateInitPosX(refs.stateRef.current), 3.6, refs.stateRef.current.z + 9.5);
    this._currentLookAt.set(refs.stateRef.current.x, 1.8, refs.stateRef.current.z);

    this.oceanEnv = new OceanEnvironment(this.scene, this.renderer, this.isSoftwareGl);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.boatModel = new DinghyBoatModel(refs.setupRef.current.rigClass, maxAniso);
    this.scene.add(this.boatModel.root);

    const initialFleet = refs.competitorsRef.current;
    for (let i = 0; i < initialFleet.length; i++) {
      const comp = initialFleet[i];
      const aiModel = new DinghyBoatModel(refs.setupRef.current.rigClass, maxAniso, {
        sailNumber: comp.sailNumber,
        pfdColorHex: comp.pfdHex,
        hullAccentHex: comp.hullAccentHex,
        gender: comp.gender,
      });
      aiModel.root.visible = false;
      this.scene.add(aiModel.root);
      this.aiBoatModels.push(aiModel);
    }

    this.audio = new SailingAudioEngine();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });

    this._resizeObserver = new ResizeObserver(() => this.handleResize());
    this._resizeObserver.observe(container);

    this.lastNowMs = performance.now();
    this.tick();
  }

  private pickRandomDriverId(): SafetyDriverId {
    let idx = Math.floor(Math.random() * SAFETY_DRIVER_IDS.length);
    if (idx === this.lastDriverIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (SAFETY_DRIVER_IDS.length - 1))) % SAFETY_DRIVER_IDS.length;
    }
    this.lastDriverIdx = idx;
    return SAFETY_DRIVER_IDS[idx];
  }

  public initAudio(): void {
    this.audio.init();
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public setCountdownScale(scale: 1 | 5): void {
    this.countdownScale = scale;
  }

  public jumpToCountdown(targetSec: number): void {
    const state = this.stateRef.current;
    const sig = jumpStartCountdown(state, targetSec);
    if (sig) {
      this.audio.playRaceHorn(sig.sound);
    }
    this.countdownScale = 1;
    const competitors = this.competitorsRef.current;
    for (const comp of competitors) {
      comp.state.startCountdownSec = state.startCountdownSec;
      comp.state.racePhase = state.racePhase;
      comp.state.raceElapsedSec = state.raceElapsedSec;
      comp.state.classFlagUp = state.classFlagUp;
      comp.state.prepFlagUp = state.prepFlagUp;
      comp.state.isOcs = false;
    }
  }

  /** Clears controller-owned session timers and counters so a replay starts clean. */
  public resetSession(): void {
    this.elapsedSec = 0;
    this.stepAccumulator = 0;
    this.hudThrottleAccum = 0;
    this.finishNotified = false;
    this.latestStandings = [];
    this.rockGraceTimer = 0;
    this.ribGraceTimer = 0;
    this.gybeSnagGraceTimer = 0;
    this.capsizeCutsceneShown = false;
    this.countdownScale = 1;
    this.hitCounts = { rocks: 0, safetyRib: 0, capsize: 0 };
    this.lastNowMs = performance.now();
  }

  public snapCameraToPlay(): void {
    this.finishNotified = false;
    this.rockGraceTimer = 0;
    this.ribGraceTimer = 0;
    this.gybeSnagGraceTimer = 0;
    this.capsizeCutsceneShown = false;
    this.countdownScale = 1;
    const s = this.stateRef.current;
    const fwdX = Math.sin(s.heading);
    const fwdZ = -Math.cos(s.heading);
    const rightX = Math.cos(s.heading);
    const rightZ = Math.sin(s.heading);
    this.camera.position.set(s.x - fwdX * 8.2 + rightX * 2.8, 3.4, s.z - fwdZ * 8.2 + rightZ * 2.8);
    this._currentLookAt.set(s.x + fwdX * 2.5, 1.65, s.z + fwdZ * 2.5);
  }

  public recoverFromGybeSnag(): void {
    const state = this.stateRef.current;
    clearGybeSnag(state);
    this.gybeSnagGraceTimer = 4.0;
    const waveY = sampleWaveHeight(state.x, state.z, this.elapsedSec, this.setupRef.current.waveHeightM);
    this.boatModel.update(state, this.setupRef.current, waveY, this.elapsedSec);
  }

  public recoverFromCutscene(event: ArcadeCutsceneEvent): void {
    const state = this.stateRef.current;
    if (event.type === 'capsize') {
      rightCapsizedBoat(state);
      this.capsizeCutsceneShown = false;
    } else {
      clearDinghyFromHazard(state, event.type, event.normalX, event.normalZ);
      if (event.type === 'rocks') {
        this.rockGraceTimer = 2.5;
      } else {
        this.ribGraceTimer = 3.0;
      }
    }
    const waveY = sampleWaveHeight(state.x, state.z, this.elapsedSec, this.setupRef.current.waveHeightM);
    this.boatModel.update(state, this.setupRef.current, waveY, this.elapsedSec);
    this.snapCameraToPlay();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phaseRef.current !== 'playing') return;
    this.dragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.cameraModeRef.current === 'firstPerson') {
      this.fpLookYaw = THREE.MathUtils.clamp(this.fpLookYaw - dx * 0.0045, -1.35, 1.35);
      this.fpLookPitch = THREE.MathUtils.clamp(this.fpLookPitch - dy * 0.004, -0.45, 0.65);
    } else {
      this.orbitYaw -= dx * 0.0065;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0055, 0.06, 1.15);
    }
  };

  private handlePointerUp = (): void => {
    this.dragging = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.cameraModeRef.current === 'orbit') {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.006, 4.5, 22);
    }
  };

  private handleResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private updateCamera(state: BoatState, phase: GamePhase, mode: CameraMode, dt: number): void {
    const fwdX = Math.sin(state.heading);
    const fwdZ = -Math.cos(state.heading);
    const rightX = Math.cos(state.heading);
    const rightZ = Math.sin(state.heading);

    const isFp = phase === 'playing' && mode === 'firstPerson';
    this.boatModel.sailor.setFirstPersonMode(isFp);

    if (phase === 'title') {
      const angle = 0.62 + Math.sin(this.elapsedSec * 0.22) * 0.16;
      const dist = 8.4;
      const relX = Math.sin(angle) * dist;
      const relZ = Math.cos(angle) * dist;
      this._camTargetPos.set(
        state.x + rightX * relX - fwdX * relZ,
        2.75 + Math.sin(this.elapsedSec * 0.45) * 0.14,
        state.z + rightZ * relX - fwdZ * relZ,
      );
      this._camLookAt.set(
        state.x - rightX * 1.45 + fwdX * 0.8,
        1.85,
        state.z - rightZ * 1.45 + fwdZ * 0.8,
      );
    } else if (mode === 'firstPerson') {
      this.boatModel.sailor.getEyeWorldPosition(this._eyeWorld);
      this._camTargetPos.copy(this._eyeWorld);

      const lookHeading = state.heading - this.fpLookYaw;
      const lookFwdX = Math.sin(lookHeading);
      const lookFwdZ = -Math.cos(lookHeading);
      const lookElev = Math.sin(this.fpLookPitch + state.pitchAngle * 0.6) * 8.0;
      this._camLookAt.set(
        this._eyeWorld.x + lookFwdX * 8.0,
        this._eyeWorld.y + lookElev + 0.15,
        this._eyeWorld.z + lookFwdZ * 8.0,
      );

      const fpAlpha = 1 - Math.exp(-16 * dt);
      this.camera.position.lerp(this._camTargetPos, fpAlpha);
      this._currentLookAt.lerp(this._camLookAt, fpAlpha);
      this.camera.up.set(
        rightX * Math.sin(state.heelAngle * 0.32),
        Math.cos(state.heelAngle * 0.32),
        rightZ * Math.sin(state.heelAngle * 0.32),
      );
      this.camera.lookAt(this._currentLookAt);

      const fpTargetFov = state.isPlaning ? 74 : 68;
      if (Math.abs(this.camera.fov - fpTargetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, fpTargetFov, 1 - Math.exp(-4 * dt));
        this.camera.updateProjectionMatrix();
      }
      return;
    } else if (mode === 'helm') {
      const sideSign = state.body.lateral >= 0 ? 1 : -1;
      this._camTargetPos.set(
        state.x - fwdX * 2.4 + rightX * sideSign * 1.05,
        1.58,
        state.z - fwdZ * 2.4 + rightZ * sideSign * 1.05,
      );
      this._camLookAt.set(state.x + fwdX * 4.5, 1.55, state.z + fwdZ * 4.5);
    } else if (mode === 'tactical') {
      this._camTargetPos.set(state.x - fwdX * 14.5 + rightX * 4.5, 10.2, state.z - fwdZ * 14.5 + rightZ * 4.5);
      this._camLookAt.set(state.x + fwdX * 4.0, 1.2, state.z + fwdZ * 4.0);
    } else if (mode === 'orbit') {
      const horiz = Math.cos(this.orbitPitch) * this.orbitDist;
      const yOff = Math.sin(this.orbitPitch) * this.orbitDist;
      const yaw = -state.heading + this.orbitYaw;
      this._camTargetPos.set(
        state.x + Math.sin(yaw) * horiz,
        Math.max(0.8, yOff + 1.0),
        state.z + Math.cos(yaw) * horiz,
      );
      this._camLookAt.set(state.x, 1.85, state.z);
    } else if (mode === 'safetyRib') {
      const ribHeading = this.oceanEnv.getSafetyRibTransform(this._eyeWorld);
      const ribFwdX = Math.sin(ribHeading);
      const ribFwdZ = -Math.cos(ribHeading);
      const ribRgtX = Math.cos(ribHeading);
      const ribRgtZ = Math.sin(ribHeading);
      // Crisp 3/4 bow-starboard hero camera orbiting smoothly alongside the Humber Assault RIB
      const camYaw = this.orbitYaw * 0.65;
      const sideX = ribRgtX * Math.cos(camYaw) + ribFwdX * Math.sin(camYaw);
      const sideZ = ribRgtZ * Math.cos(camYaw) + ribFwdZ * Math.sin(camYaw);
      this._camTargetPos.set(
        this._eyeWorld.x + ribFwdX * 3.5 + sideX * 4.5,
        this._eyeWorld.y + 2.85,
        this._eyeWorld.z + ribFwdZ * 3.5 + sideZ * 4.5,
      );
      this._camLookAt.set(this._eyeWorld.x, this._eyeWorld.y + 0.85, this._eyeWorld.z);
      const ribAlpha = 1 - Math.exp(-8 * dt);
      this.camera.up.set(0, 1, 0);
      this.camera.position.lerp(this._camTargetPos, ribAlpha);
      this._currentLookAt.lerp(this._camLookAt, ribAlpha);
      this.camera.lookAt(this._currentLookAt);
      return;
    } else {
      const windwardSide = state.awaDeg >= 0 ? 1 : -1;
      const planingPull = state.isPlaning ? 1.15 : 0;
      this._camTargetPos.set(
        state.x - fwdX * (8.4 + planingPull) + rightX * windwardSide * 2.9,
        3.25,
        state.z - fwdZ * (8.4 + planingPull) + rightZ * windwardSide * 2.9,
      );
      this._camLookAt.set(state.x + fwdX * 2.8, 1.75, state.z + fwdZ * 2.8);
    }

    this.camera.up.set(0, 1, 0);
    const alpha = 1 - Math.exp(-4.8 * dt);
    this.camera.position.lerp(this._camTargetPos, alpha);
    this._currentLookAt.lerp(this._camLookAt, alpha);
    this.camera.lookAt(this._currentLookAt);

    const targetFov = phase === 'playing' && state.isPlaning ? 58 : 52;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-3.5 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastNowMs) / 1000;
    this.lastNowMs = nowMs;
    const frameDt = Math.min(Math.max(rawDt, 0.001), 0.25);

    const phase = this.phaseRef.current;
    const state = this.stateRef.current;
    const setup = this.setupRef.current;

    const cutsceneOpen = this.cutsceneActiveRef.current;
    this.audio.setPaused(phase === 'paused' || cutsceneOpen);

    if (phase !== 'paused' && !cutsceneOpen) {
      const showFleet = setup.courseMode === 'fleet' && phase !== 'title';
      const competitors = this.competitorsRef.current;
      const isPrestart = phase === 'playing' && state.racePhase === 'prestart';
      const timeScale = isPrestart && this.countdownScale === 5 ? 5 : 1;
      this.stepAccumulator = Math.min(
        this.stepAccumulator + frameDt * timeScale,
        FIXED_DT * MAX_FIXED_STEPS_PER_FRAME,
      );

      let collision = {
        hitRocks: false,
        hitSafetyRib: false,
        hitGybeSnag: false,
        normalX: 0,
        normalZ: 0,
        obstacleLabel: null as string | null,
      };
      let stepsRun = 0;

      while (this.stepAccumulator >= FIXED_DT && stepsRun < MAX_FIXED_STEPS_PER_FRAME) {
        this.stepAccumulator -= FIXED_DT;
        stepsRun++;
        this.elapsedSec += FIXED_DT;
        this.rockGraceTimer = Math.max(0, this.rockGraceTimer - FIXED_DT);
        this.ribGraceTimer = Math.max(0, this.ribGraceTimer - FIXED_DT);
        this.gybeSnagGraceTimer = Math.max(0, this.gybeSnagGraceTimer - FIXED_DT);

        const stepCol = stepDinghyPhysics(state, setup, this.inputsRef.current, FIXED_DT, {
          enableDynamicWind: true,
          autoDemoPilot: phase === 'title' || phase === 'finished',
          worldTimeSec: this.elapsedSec,
        });
        if (stepCol.rule26Signal && phase === 'playing') {
          this.audio.playRaceHorn(stepCol.rule26Signal.sound);
        }
        if (stepCol.crossedFinish && phase === 'playing') {
          this.audio.playRaceHorn('finish');
        }
        if (stepCol.hitRocks || stepCol.hitSafetyRib) {
          collision.hitRocks = collision.hitRocks || stepCol.hitRocks;
          collision.hitSafetyRib = collision.hitSafetyRib || stepCol.hitSafetyRib;
          collision.normalX = stepCol.normalX;
          collision.normalZ = stepCol.normalZ;
          collision.obstacleLabel = stepCol.obstacleLabel;
        }
        collision.hitGybeSnag = collision.hitGybeSnag || stepCol.hitGybeSnag;

        if (showFleet && (phase === 'playing' || phase === 'finished')) {
          for (const comp of competitors) {
            stepFleetCompetitor(comp, setup, FIXED_DT, true, this.elapsedSec, {
              startCountdownSec: state.startCountdownSec,
              racePhase: state.racePhase,
              raceElapsedSec: state.raceElapsedSec,
            });
          }
          applyFleetSeparation(competitors, phase === 'playing' ? state : undefined);
        }

        if (state.racePhase !== 'prestart') {
          this.countdownScale = 1;
        }
        if (stepCol.hitRocks || stepCol.hitSafetyRib || stepCol.hitGybeSnag) {
          break;
        }
      }

      const waveY = sampleWaveHeight(state.x, state.z, this.elapsedSec, setup.waveHeightM);
      this.boatModel.update(state, setup, waveY, this.elapsedSec);

      for (let i = 0; i < this.aiBoatModels.length; i++) {
        const model = this.aiBoatModels[i];
        const comp = competitors[i];
        if (!showFleet || !comp) {
          model.root.visible = false;
          continue;
        }
        model.root.visible = true;
        const aiWaveY = sampleWaveHeight(comp.state.x, comp.state.z, this.elapsedSec, setup.waveHeightM);
        model.update(comp.state, comp.setup, aiWaveY, this.elapsedSec);
      }

      if (showFleet) {
        this.latestStandings = computeFleetStandings(state, competitors);
      } else {
        this.latestStandings = [];
      }

      this.oceanEnv.update(state, setup, this.elapsedSec, frameDt);

      if (phase === 'playing') {
        this.audio.update(state.awsKnots, state.speedKnots, state.luffing, state.isPlaning);

        if (!state.isCapsized) {
          this.capsizeCutsceneShown = false;
        }

        let triggeredCutscene: ArcadeCutsceneEvent | null = null;
        if (collision.hitRocks && this.rockGraceTimer <= 0) {
          this.hitCounts.rocks += 1;
          this.rockGraceTimer = 2.5;
          triggeredCutscene = {
            type: 'rocks',
            normalX: collision.normalX,
            normalZ: collision.normalZ,
            obstacleLabel: collision.obstacleLabel,
            hitCount: this.hitCounts.rocks,
            driverId: this.pickRandomDriverId(),
          };
        } else if (collision.hitSafetyRib && this.ribGraceTimer <= 0) {
          this.hitCounts.safetyRib += 1;
          this.ribGraceTimer = 3.0;
          triggeredCutscene = {
            type: 'safetyRib',
            normalX: collision.normalX,
            normalZ: collision.normalZ,
            obstacleLabel: collision.obstacleLabel,
            hitCount: this.hitCounts.safetyRib,
            driverId: this.pickRandomDriverId(),
          };
        } else if (collision.hitGybeSnag && this.gybeSnagGraceTimer <= 0) {
          this.gybeSnagGraceTimer = 4.0;
          this.audio.playArcadeHazardSound('gybeSnag');
          this.callbacks.onGybeSnag();
        } else if (state.isCapsized && state.capsizeDurationSec >= 3.2 && !this.capsizeCutsceneShown) {
          this.hitCounts.capsize += 1;
          this.capsizeCutsceneShown = true;
          triggeredCutscene = {
            type: 'capsize',
            normalX: 0,
            normalZ: 1,
            obstacleLabel: null,
            hitCount: this.hitCounts.capsize,
            driverId: this.pickRandomDriverId(),
          };
        }

        if (triggeredCutscene) {
          this.audio.playArcadeHazardSound(triggeredCutscene.type);
          this.callbacks.onArcadeCutscene(triggeredCutscene);
        }

        if (state.raceFinished && !this.finishNotified) {
          this.finishNotified = true;
          this.callbacks.onRaceFinish(
            {
              ...state,
              controls: { ...state.controls },
              autoTrim: { ...state.autoTrim },
              recommendedTrim: { ...state.recommendedTrim },
              body: { ...state.body },
            },
            this.latestStandings,
          );
        }
      }
    }

    this.updateCamera(state, phase, this.cameraModeRef.current, frameDt);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);

    this.hudThrottleAccum += frameDt;
    if (this.hudThrottleAccum >= 0.1) {
      this.hudThrottleAccum = 0;
      this.callbacks.onHudUpdate(
        {
          ...state,
          controls: { ...state.controls },
          autoTrim: { ...state.autoTrim },
          recommendedTrim: { ...state.recommendedTrim },
          body: { ...state.body },
        },
        this.latestStandings,
      );
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this._resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);

    this.boatModel.dispose();
    for (const aiModel of this.aiBoatModels) {
      aiModel.dispose();
    }
    this.oceanEnv.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

function stateInitPosX(s: BoatState): number {
  return s.x + 5.5;
}
