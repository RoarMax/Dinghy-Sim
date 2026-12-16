/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * @file App.tsx
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * This root component glues React HUD overlays together with mutable `useRef` state
 * passed into my Three.js controller, plus a single window keyboard listener for WASD + IJKL!
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArcadeCutsceneEvent,
  AutoTrimConfig,
  BoatState,
  CameraMode,
  ControlInputs,
  FleetCompetitor,
  GamePhase,
  RaceStanding,
  RigControls,
  SafetyDriverId,
  SailorSetup,
} from './sim/dinghyTypes';
import {
  createEmptyInputs,
  createInitialBoatState,
  jumpStartCountdown,
  rightCapsizedBoat,
} from './sim/dinghyPhysics';
import { computeFleetStandings, createFleetCompetitors } from './sim/fleetSailors';
import { signedAngleDiffDeg } from './sim/tacticalCompass';
import { DinghySceneController } from './scene/DinghySceneController';
import { TitleScreen } from './components/TitleScreen';
import { SplashScreen } from './components/SplashScreen';
import { SailingHud } from './components/SailingHud';
import { PauseModal } from './components/PauseModal';
import { RaceFinishModal } from './components/RaceFinishModal';
import { ArcadeCutsceneModal } from './components/ArcadeCutsceneModal';

const DEFAULT_SETUP: SailorSetup = {
  rigClass: 'RIG576',
  gender: 'female',
  weightKg: 72,
  heightCm: 178,
  baseWindKnots: 14,
  baseWindDirDeg: 0,
  waveHeightM: 0.7,
  courseMode: 'fleet',
  fleetDifficulty: 'intermediate',
};

const CAMERA_ORDER: CameraMode[] = ['chase', 'firstPerson', 'helm', 'tactical', 'orbit', 'safetyRib'];

function getInitialSetup(): SailorSetup {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const genderParam = params.get('gender');
    const courseParam = params.get('course');
    return {
      ...DEFAULT_SETUP,
      gender: genderParam === 'male' ? 'male' : DEFAULT_SETUP.gender,
      courseMode:
        courseParam === 'practice' || courseParam === 'olympic' || courseParam === 'fleet'
          ? courseParam
          : DEFAULT_SETUP.courseMode,
    };
  }
  return DEFAULT_SETUP;
}

function getInitialCamera(): CameraMode {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const cam = params.get('cam') as CameraMode | null;
    if (cam && CAMERA_ORDER.includes(cam)) return cam;
  }
  return 'chase';
}

function createBootBoatState(initSetup: SailorSetup): BoatState {
  const s = createInitialBoatState(initSetup);
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const startSecRaw = params.get('startsec');
    if (startSecRaw !== null && initSetup.courseMode !== 'practice') {
      const parsed = Number(startSecRaw);
      if (Number.isFinite(parsed)) {
        jumpStartCountdown(s, parsed);
      }
    }
  }
  return s;
}

function getInitialPhase(): GamePhase {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'playing';
  }
  return 'title';
}

function getInitialCutscene(): ArcadeCutsceneEvent | null {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const c = params.get('cutscene');
      if (c === 'rocks' || c === 'safetyRib' || c === 'capsize') {
        const d = params.get('driver');
        const driverId: SafetyDriverId =
          d === 'veteran' || d === 'lady' || d === 'rugged' ? d : 'lady';
        return {
          type: c,
          normalX: 0,
          normalZ: 1,
          obstacleLabel: c === 'rocks' ? 'Granite Skerry' : c === 'safetyRib' ? 'Safety RIB' : null,
          hitCount: 1,
          driverId,
        };
      }
    }
  }
  return null;
}

function getInitialGybeSnag(): boolean {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && (params.get('gybesnag') === '1' || params.get('cutscene') === 'gybeSnag')) {
      return true;
    }
  }
  return false;
}

function getInitialSplashVisible(): boolean {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('splash') === '0') return false;
  }
  return true;
}

export default function App() {
  const [splashVisible, setSplashVisible] = useState(getInitialSplashVisible);
  const splashVisibleRef = useRef(splashVisible);
  const [setup, setSetup] = useState<SailorSetup>(getInitialSetup);
  const [phase, setPhase] = useState<GamePhase>(getInitialPhase);
  const [cameraMode, setCameraMode] = useState<CameraMode>(getInitialCamera);
  const [muted, setMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [compassVisible, setCompassVisible] = useState(true);
  const [countdownScale, setCountdownScale] = useState<1 | 5>(1);
  const [customWindRefDeg, setCustomWindRefDeg] = useState<number | null>(null);
  const [shiftHistory, setShiftHistory] = useState<number[]>([0]);
  const [hudState, setHudState] = useState<BoatState>(() => createBootBoatState(getInitialSetup()));
  const [standings, setStandings] = useState<RaceStanding[]>([]);
  const [activeCutscene, setActiveCutscene] = useState<ArcadeCutsceneEvent | null>(getInitialCutscene);
  const [gybeSnagActive, setGybeSnagActive] = useState<boolean>(getInitialGybeSnag);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DinghySceneController | null>(null);
  const stateRef = useRef<BoatState>(createBootBoatState(setup));
  const competitorsRef = useRef<FleetCompetitor[]>(createFleetCompetitors(setup));
  const setupRef = useRef<SailorSetup>(setup);
  const inputsRef = useRef<ControlInputs>(createEmptyInputs());
  const phaseRef = useRef<GamePhase>(phase);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const cutsceneActiveRef = useRef<boolean>(activeCutscene !== null);
  const activeCutsceneRef = useRef<ArcadeCutsceneEvent | null>(activeCutscene);
  const gybeSnagActiveRef = useRef<boolean>(gybeSnagActive);
  const customWindRef = useRef<number | null>(null);
  const lastShiftSampleSecRef = useRef<number>(-99);

  useEffect(() => {
    setupRef.current = setup;
  }, [setup]);

  useEffect(() => {
    phaseRef.current = phase;
    document.body.dataset.state = phase === 'finished' ? 'gameover' : phase;
  }, [phase]);

  useEffect(() => {
    splashVisibleRef.current = splashVisible;
  }, [splashVisible]);

  const handleDismissSplash = useCallback(() => {
    splashVisibleRef.current = false;
    setSplashVisible(false);
  }, []);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    activeCutsceneRef.current = activeCutscene;
    cutsceneActiveRef.current = activeCutscene !== null;
  }, [activeCutscene]);

  useEffect(() => {
    gybeSnagActiveRef.current = gybeSnagActive;
  }, [gybeSnagActive]);

  const clearInputs = useCallback(() => {
    const inp = inputsRef.current;
    inp.steerLeft = false;
    inp.steerRight = false;
    inp.sheetIn = false;
    inp.sheetEase = false;
    inp.vangTighten = false;
    inp.vangEase = false;
    inp.downhaulTighten = false;
    inp.downhaulEase = false;
    inp.outhaulTighten = false;
    inp.outhaulEase = false;
    inp.boardDown = false;
    inp.boardUp = false;
    inp.bodyForward = false;
    inp.bodyAft = false;
    inp.bodyPort = false;
    inp.bodyStarboard = false;
    inp.rudderTarget = null;
  }, []);

  const resetSessionForSetup = useCallback((nextSetup: SailorSetup) => {
    const fresh = createInitialBoatState(nextSetup);
    const fleet = createFleetCompetitors(nextSetup);
    stateRef.current = fresh;
    competitorsRef.current = fleet;
    activeCutsceneRef.current = null;
    cutsceneActiveRef.current = false;
    setActiveCutscene(null);
    gybeSnagActiveRef.current = false;
    setGybeSnagActive(false);
    setCountdownScale(1);
    controllerRef.current?.setCountdownScale(1);
    customWindRef.current = null;
    setCustomWindRefDeg(null);
    lastShiftSampleSecRef.current = -99;
    setShiftHistory([0]);
    const initStandings = nextSetup.courseMode === 'fleet' ? computeFleetStandings(fresh, fleet) : [];
    setStandings(initStandings);
    setHudState({
      ...fresh,
      controls: { ...fresh.controls },
      autoTrim: { ...fresh.autoTrim },
      recommendedTrim: { ...fresh.recommendedTrim },
      body: { ...fresh.body },
    });
  }, []);

  const handleSetupChange = useCallback(
    (next: SailorSetup) => {
      const courseChanged = next.courseMode !== setupRef.current.courseMode;
      setupRef.current = next;
      setSetup(next);
      if (courseChanged && phaseRef.current === 'playing') {
        clearInputs();
        resetSessionForSetup(next);
        controllerRef.current?.snapCameraToPlay();
      }
    },
    [clearInputs, resetSessionForSetup],
  );

  const handleLaunch = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    clearInputs();
    resetSessionForSetup(setupRef.current);
    document.body.dataset.state = 'playing';
    phaseRef.current = 'playing';
    setPhase('playing');
    setSetupOpen(false);
    controllerRef.current?.initAudio();
    controllerRef.current?.snapCameraToPlay();
  }, [clearInputs, resetSessionForSetup]);

  const handleRestart = useCallback(() => {
    clearInputs();
    resetSessionForSetup(setupRef.current);
    document.body.dataset.state = 'playing';
    phaseRef.current = 'playing';
    setPhase('playing');
    controllerRef.current?.snapCameraToPlay();
  }, [clearInputs, resetSessionForSetup]);

  const handleResume = useCallback(() => {
    clearInputs();
    document.body.dataset.state = 'playing';
    phaseRef.current = 'playing';
    setPhase('playing');
  }, [clearInputs]);

  const handlePause = useCallback(() => {
    clearInputs();
    document.body.dataset.state = 'paused';
    phaseRef.current = 'paused';
    setPhase('paused');
  }, [clearInputs]);

  const handleBackToTitle = useCallback(() => {
    clearInputs();
    resetSessionForSetup(setupRef.current);
    document.body.dataset.state = 'title';
    phaseRef.current = 'title';
    setPhase('title');
    setSetupOpen(false);
  }, [clearInputs, resetSessionForSetup]);

  const handleCycleCamera = useCallback(() => {
    setCameraMode((prev) => {
      const idx = CAMERA_ORDER.indexOf(prev);
      return CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      controllerRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleRightBoat = useCallback(() => {
    rightCapsizedBoat(stateRef.current);
    setHudState({
      ...stateRef.current,
      controls: { ...stateRef.current.controls },
      autoTrim: { ...stateRef.current.autoTrim },
      recommendedTrim: { ...stateRef.current.recommendedTrim },
      body: { ...stateRef.current.body },
    });
  }, []);

  const handleRecoverCutscene = useCallback(() => {
    const current = activeCutsceneRef.current;
    if (!current) return;
    clearInputs();
    controllerRef.current?.recoverFromCutscene(current);
    activeCutsceneRef.current = null;
    cutsceneActiveRef.current = false;
    setActiveCutscene(null);
    setHudState({
      ...stateRef.current,
      controls: { ...stateRef.current.controls },
      autoTrim: { ...stateRef.current.autoTrim },
      recommendedTrim: { ...stateRef.current.recommendedTrim },
      body: { ...stateRef.current.body },
    });
  }, [clearInputs]);

  const handleClearGybeSnag = useCallback(() => {
    controllerRef.current?.recoverFromGybeSnag();
    gybeSnagActiveRef.current = false;
    setGybeSnagActive(false);
    setHudState({
      ...stateRef.current,
      controls: { ...stateRef.current.controls },
      autoTrim: { ...stateRef.current.autoTrim },
      recommendedTrim: { ...stateRef.current.recommendedTrim },
      body: { ...stateRef.current.body },
    });
  }, []);

  const handleControlChange = useCallback(<K extends keyof RigControls>(key: K, val: number) => {
    stateRef.current.controls[key] = val;
    if (key === 'vang') stateRef.current.autoTrim.vang = false;
    else if (key === 'downhaul') stateRef.current.autoTrim.downhaul = false;
    else if (key === 'outhaul') stateRef.current.autoTrim.outhaul = false;
    setHudState((prev) => ({
      ...prev,
      controls: { ...prev.controls, [key]: val },
      autoTrim: { ...stateRef.current.autoTrim },
    }));
  }, []);

  const handleToggleAutoTrim = useCallback((key: keyof AutoTrimConfig) => {
    const nextVal = !stateRef.current.autoTrim[key];
    stateRef.current.autoTrim[key] = nextVal;
    setHudState((prev) => ({
      ...prev,
      autoTrim: { ...prev.autoTrim, [key]: nextVal },
    }));
  }, []);

  const handleToggleAutoAll = useCallback(() => {
    const at = stateRef.current.autoTrim;
    const allOn = at.vang && at.downhaul && at.outhaul;
    const next = !allOn;
    at.vang = next;
    at.downhaul = next;
    at.outhaul = next;
    setHudState((prev) => ({
      ...prev,
      autoTrim: { vang: next, downhaul: next, outhaul: next },
    }));
  }, []);

  const handleBodyChange = useCallback((lateral: number, foreAft: number) => {
    stateRef.current.body.lateral = lateral;
    stateRef.current.body.foreAft = foreAft;
    setHudState((prev) => ({
      ...prev,
      body: { lateral, foreAft },
    }));
  }, []);

  const handleSteerHold = useCallback((dir: 'left' | 'right', active: boolean) => {
    if (dir === 'left') {
      inputsRef.current.steerLeft = active;
    } else {
      inputsRef.current.steerRight = active;
    }
    if (active) {
      inputsRef.current.rudderTarget = null;
    }
  }, []);

  const handleRudderTargetChange = useCallback((target: number | null) => {
    inputsRef.current.rudderTarget = target;
  }, []);

  const handleSetCustomRef = useCallback((twdDeg: number) => {
    customWindRef.current = twdDeg;
    setCustomWindRefDeg(twdDeg);
    lastShiftSampleSecRef.current = -99;
    setShiftHistory([0]);
  }, []);

  const handleResetRef = useCallback(() => {
    customWindRef.current = null;
    setCustomWindRefDeg(null);
    lastShiftSampleSecRef.current = -99;
    setShiftHistory([0]);
  }, []);

  const handleSetCountdownScale = useCallback((scale: 1 | 5) => {
    setCountdownScale(scale);
    controllerRef.current?.setCountdownScale(scale);
  }, []);

  const handleJumpStartCountdown = useCallback((targetSec: number) => {
    setCountdownScale(1);
    controllerRef.current?.jumpToCountdown(targetSec);
    setHudState({
      ...stateRef.current,
      controls: { ...stateRef.current.controls },
      autoTrim: { ...stateRef.current.autoTrim },
      recommendedTrim: { ...stateRef.current.recommendedTrim },
      body: { ...stateRef.current.body },
    });
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const controller = new DinghySceneController(
      container,
      { stateRef, setupRef, inputsRef, phaseRef, cameraModeRef, competitorsRef, cutsceneActiveRef },
      {
        onHudUpdate: (snapshot, nextStandings) => {
          setHudState(snapshot);
          setStandings(nextStandings);
          if (snapshot.racePhase !== 'prestart') {
            setCountdownScale(1);
          }
          if (snapshot.sessionTimeSec - lastShiftSampleSecRef.current >= 0.85) {
            lastShiftSampleSecRef.current = snapshot.sessionTimeSec;
            const refDir = customWindRef.current ?? setupRef.current.baseWindDirDeg;
            const shift = signedAngleDiffDeg(snapshot.trueWindDirDeg, refDir);
            setShiftHistory((prev) => {
              const next = [...prev, shift];
              return next.length > 24 ? next.slice(next.length - 24) : next;
            });
          }
        },
        onRaceFinish: (snapshot, finalStandings) => {
          setHudState(snapshot);
          setStandings(finalStandings);
          document.body.dataset.state = 'gameover';
          phaseRef.current = 'finished';
          setPhase('finished');
        },
        onArcadeCutscene: (event) => {
          clearInputs();
          gybeSnagActiveRef.current = false;
          setGybeSnagActive(false);
          activeCutsceneRef.current = event;
          cutsceneActiveRef.current = true;
          setActiveCutscene(event);
        },
        onGybeSnag: () => {
          gybeSnagActiveRef.current = true;
          setGybeSnagActive(true);
        },
      },
    );
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    type BoolControlKey = Exclude<keyof ControlInputs, 'rudderTarget'>;
    const mapKeyToInput = (code: string): BoolControlKey | null => {
      switch (code) {
        case 'KeyA':
        case 'ArrowLeft':
          return 'steerLeft';
        case 'KeyD':
        case 'ArrowRight':
          return 'steerRight';
        case 'KeyW':
        case 'ArrowUp':
          return 'sheetIn';
        case 'KeyS':
        case 'ArrowDown':
          return 'sheetEase';
        case 'KeyE':
          return 'vangTighten';
        case 'KeyQ':
          return 'vangEase';
        case 'KeyX':
          return 'downhaulTighten';
        case 'KeyZ':
          return 'downhaulEase';
        case 'KeyV':
          return 'outhaulTighten';
        case 'KeyC':
          return 'outhaulEase';
        case 'KeyR':
          return 'boardDown';
        case 'KeyF':
          return 'boardUp';
        case 'KeyI':
          return 'bodyForward';
        case 'KeyK':
          return 'bodyAft';
        case 'KeyJ':
          return 'bodyPort';
        case 'KeyL':
          return 'bodyStarboard';
        default:
          return null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (splashVisibleRef.current) {
        e.preventDefault();
        splashVisibleRef.current = false;
        setSplashVisible(false);
        return;
      }
      if (phaseRef.current === 'title' || phaseRef.current === 'finished') {
        if ((e.code === 'Enter' || e.code === 'Space') && !(e.target instanceof HTMLInputElement)) {
          e.preventDefault();
          handleLaunch();
        }
        return;
      }

      if (e.repeat) {
        const heldKey = mapKeyToInput(e.code);
        if (heldKey) {
          inputsRef.current[heldKey] = true;
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (phaseRef.current === 'playing') handlePause();
        else if (phaseRef.current === 'paused') handleResume();
        return;
      }

      if (phaseRef.current !== 'playing') return;

      if (activeCutsceneRef.current) {
        if (e.code === 'KeyT' || e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handleRecoverCutscene();
        }
        return;
      }

      if (e.code === 'KeyB') {
        e.preventDefault();
        handleCycleCamera();
        return;
      }
      if (e.code === 'KeyH') {
        e.preventDefault();
        setDockCollapsed((c) => !c);
        return;
      }
      if (e.code === 'KeyN') {
        e.preventDefault();
        setCompassVisible((v) => !v);
        return;
      }
      if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
        return;
      }
      if (e.code === 'KeyT' && stateRef.current.isCapsized) {
        e.preventDefault();
        handleRightBoat();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (gybeSnagActiveRef.current) {
          handleClearGybeSnag();
        } else {
          handleBodyChange(0, 0);
        }
        return;
      }

      const inputField = mapKeyToInput(e.code);
      if (inputField) {
        if (e.code.startsWith('Arrow')) e.preventDefault();
        inputsRef.current[inputField] = true;
        if (inputField === 'sheetIn' && gybeSnagActiveRef.current) {
          handleClearGybeSnag();
        }
        if (inputField === 'vangTighten' || inputField === 'vangEase') {
          stateRef.current.autoTrim.vang = false;
        } else if (inputField === 'downhaulTighten' || inputField === 'downhaulEase') {
          stateRef.current.autoTrim.downhaul = false;
        } else if (inputField === 'outhaulTighten' || inputField === 'outhaulEase') {
          stateRef.current.autoTrim.outhaul = false;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const inputField = mapKeyToInput(e.code);
      if (inputField) {
        inputsRef.current[inputField] = false;
      }
    };

    const onBlurOrHidden = () => {
      clearInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlurOrHidden);
    document.addEventListener('visibilitychange', onBlurOrHidden);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurOrHidden);
      document.removeEventListener('visibilitychange', onBlurOrHidden);
    };
  }, [
    clearInputs,
    handleBodyChange,
    handleClearGybeSnag,
    handleCycleCamera,
    handleLaunch,
    handlePause,
    handleRecoverCutscene,
    handleResume,
    handleRightBoat,
    handleToggleMute,
  ]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#091522]">
      <div
        ref={mountRef}
        data-testid="webgl-viewport"
        className="fixed inset-0 w-full h-full"
      />

      {splashVisible && (
        <SplashScreen onDismiss={handleDismissSplash} />
      )}

      {phase === 'title' && (
        <TitleScreen
          setup={setup}
          onSetupChange={handleSetupChange}
          onLaunch={handleLaunch}
        />
      )}

      {(phase === 'playing' || phase === 'paused' || phase === 'finished') && (
        <SailingHud
          state={hudState}
          setup={setup}
          standings={standings}
          cameraMode={cameraMode}
          muted={muted}
          dockCollapsed={dockCollapsed}
          setupOpen={setupOpen}
          compassVisible={compassVisible}
          hideCapsizePrompt={activeCutscene !== null}
          gybeSnagActive={gybeSnagActive}
          referenceWindDirDeg={customWindRefDeg ?? setup.baseWindDirDeg}
          hasCustomRef={customWindRefDeg !== null}
          shiftHistory={shiftHistory}
          countdownScale={countdownScale}
          onSetCountdownScale={handleSetCountdownScale}
          onJumpStartCountdown={handleJumpStartCountdown}
          onToggleCompass={() => setCompassVisible((v) => !v)}
          onSetCustomRef={handleSetCustomRef}
          onResetRef={handleResetRef}
          onToggleDock={() => setDockCollapsed((c) => !c)}
          onToggleSetup={() => setSetupOpen((o) => !o)}
          onCycleCamera={handleCycleCamera}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onRightBoat={handleRightBoat}
          onClearGybeSnag={handleClearGybeSnag}
          onSetupChange={handleSetupChange}
          onControlChange={handleControlChange}
          onToggleAutoTrim={handleToggleAutoTrim}
          onToggleAutoAll={handleToggleAutoAll}
          onBodyChange={handleBodyChange}
          onSteerHold={handleSteerHold}
          onRudderTargetChange={handleRudderTargetChange}
        />
      )}

      {phase === 'playing' && activeCutscene && (
        <ArcadeCutsceneModal
          event={activeCutscene}
          onRecover={handleRecoverCutscene}
        />
      )}

      {phase === 'paused' && (
        <PauseModal
          state={hudState}
          setup={setup}
          onResume={handleResume}
          onRestart={handleRestart}
          onBackToTitle={handleBackToTitle}
        />
      )}

      {phase === 'finished' && (
        <RaceFinishModal
          state={hudState}
          setup={setup}
          standings={standings}
          onRaceAgain={handleRestart}
          onBackToTitle={handleBackToTitle}
        />
      )}
    </main>
  );
}
