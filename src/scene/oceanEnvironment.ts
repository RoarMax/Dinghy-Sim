/**
 * @file oceanEnvironment.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * I rebuilt the regatta bay to capture a moody local Irish Sea coast vibe!
 * Instead of bright tropical turquoise, a custom GLSL overcast sky dome paints sweeping
 * slate-blue stratocumulus clouds over a silver-grey horizon break, the water shader shifts
 * into authentic cool grey-teal coastal chop, and the shoreline features a weathered granite
 * stone seawall, rocky boulders, and a low offshore island topped with a stone Martello tower.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BoatState, SailorSetup } from '../sim/dinghyTypes';
import { COURSE_MARKS, START_FINISH_LINE, clamp } from '../sim/dinghyPhysics';
import { sampleWaveHeight, sampleWaveSlope } from '../sim/waveField';
import {
  COMMITTEE_BOAT_SPEC,
  DISTANT_HEADLANDS,
  EASTERN_ISLANDS_SPEC,
  GRANITE_SKERRY_REEFS,
  PIN_END_RIB_SPEC,
  ROCKABILL_SPEC,
  SHENICK_ISLAND_SPEC,
  SKERRIES_HARBOUR_SPEC,
  sampleSafetyRibKinematics,
} from '../sim/worldObstacles';
import { createWaterBumpTexture } from './textures';
import { SafetyRibHandle, buildSafetyRibModel } from './safetyRibModel';
import {
  CommitteeBoatHandle,
  PinEndRibHandle,
  buildCommitteeBoatModel,
  buildPinEndRibModel,
} from './committeeBoats';

interface WakeParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
  yaw: number;
}

interface WindStreak {
  x: number;
  y: number;
  z: number;
  phase: number;
  length: number;
}

interface CloudCluster {
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  speedMult: number;
}

interface SeagullActor {
  root: THREE.Group;
  leftWingPivot: THREE.Group;
  rightWingPivot: THREE.Group;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  baseY: number;
  speed: number;
  phase: number;
  flapRate: number;
  direction: number;
}

const WAKE_POOL_SIZE = 180;
const WIND_STREAK_COUNT = 54;

/**
 * Manages the moody local coastal regatta bay: procedural overcast stratocumulus sky dome,
 * 3D slate-grey cloud strata, PMREM reflections, diffused shadows, Irish Sea grey-teal PBR ocean,
 * regatta marks, granite stone seawall & offshore Martello tower island, patrol RIB, and seagulls.
 */
export class OceanEnvironment {
  private readonly skyMesh: THREE.Mesh;
  private readonly skyUniforms: {
    uTime: { value: number };
    uWindDirRad: { value: number };
  };
  private readonly oceanMesh: THREE.Mesh;
  private readonly oceanFarMesh: THREE.Mesh;
  private readonly oceanMaterial: THREE.MeshStandardMaterial;
  private readonly oceanUniforms: {
    uTime: { value: number };
    uWindKnots: { value: number };
    uWindDirRad: { value: number };
    uWaveHeight: { value: number };
    uCenterXZ: { value: THREE.Vector2 };
  };
  private readonly markMeshes: Array<{ group: THREE.Group; markIndex: number }> = [];
  private readonly activeMarkHalo: THREE.Mesh;
  private readonly pinBuoyGroup: THREE.Group;
  private readonly startFinishLineGroup: THREE.Group;
  private readonly startFinishLineMat: THREE.MeshBasicMaterial;
  private readonly wakeInstanced: THREE.InstancedMesh;
  private readonly wakePool: WakeParticle[] = [];
  private wakeCursor = 0;
  private wakeEmitAccum = 0;
  private ribWakeAccum = 0;

  private readonly windInstanced: THREE.InstancedMesh;
  private readonly windStreaks: WindStreak[] = [];

  private readonly clouds: CloudCluster[] = [];
  private readonly seagulls: SeagullActor[] = [];
  private safetyRib!: SafetyRibHandle;
  private committeeBoat!: CommitteeBoatHandle;
  private pinEndRib!: PinEndRibHandle;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly _dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // 1. Studio PMREM Reflections (muted cool overcast sheen on hulls & hardware)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;
    scene.environment = envTex;
    pmrem.dispose();
    this.disposables.push(envTex);

    // 2. Moody Overcast Irish Sea Sky Dome (Custom Procedural GLSL Stratocumulus Shader)
    this.skyUniforms = {
      uTime: { value: 0 },
      uWindDirRad: { value: 0 },
    };
    const skyGeo = new THREE.SphereGeometry(2400, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uWindDirRad;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.82, -0.57, 0.57, 0.82);
          for (int i = 0; i < 5; i++) {
            v += a * noise2D(p);
            p = rot * p * 2.04 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = max(dir.y, 0.0);

          // Base overcast Irish Sea gradient: pale silvery-mist horizon -> cool slate-blue zenith
          vec3 mistHorizon = vec3(0.79, 0.84, 0.87);
          vec3 paleBreak = vec3(0.86, 0.89, 0.91);
          vec3 midSkyBlue = vec3(0.42, 0.54, 0.62);
          vec3 zenithSlate = vec3(0.27, 0.38, 0.46);

          vec3 skyCol = mix(mistHorizon, midSkyBlue, smoothstep(0.01, 0.34, elev));
          skyCol = mix(skyCol, zenithSlate, smoothstep(0.28, 0.85, elev));

          // Pale silvery-lavender coastal horizon ribbon (signature moody break along the waterline)
          float breakBand = exp(-pow((elev - 0.085) / 0.055, 2.0));
          skyCol = mix(skyCol, paleBreak, breakBand * 0.58);

          // Project wind-swept stratocumulus cloud deck across dome
          vec2 domeUV = dir.xz / (elev + 0.16);
          // Stretch clouds into sweeping coastal fronts
          vec2 sweptUV = vec2(domeUV.x * 0.55 + domeUV.y * 0.35, domeUV.y * 0.82 - domeUV.x * 0.24);
          vec2 windDrift = vec2(-sin(uWindDirRad), cos(uWindDirRad)) * uTime * 0.012;

          float c1 = fbm(sweptUV * 0.85 + windDrift);
          float c2 = fbm(sweptUV * 2.1 - windDrift * 1.4 + vec2(c1 * 1.35, c1 * 0.7));
          float cloudDensity = smoothstep(0.30, 0.78, c1 * 0.65 + c2 * 0.52);

          // Brooding dark slate-grey cloud undersides + cool silver sunlit cloud edges
          vec3 cloudDarkBelly = vec3(0.29, 0.38, 0.45);
          vec3 cloudMidGrey = vec3(0.56, 0.64, 0.70);
          vec3 cloudSilverRim = vec3(0.83, 0.87, 0.90);

          float bellyWeight = smoothstep(0.45, 0.82, c1) * (0.45 + 0.55 * smoothstep(0.04, 0.45, elev));
          vec3 cloudCol = mix(cloudSilverRim, cloudMidGrey, smoothstep(0.28, 0.65, c2));
          cloudCol = mix(cloudCol, cloudDarkBelly, bellyWeight * 0.82);

          // Soft diffused coastal sun-break glow filtering behind clouds
          vec3 sunDir = normalize(vec3(-0.48, 0.42, -0.76));
          float sunGlow = pow(max(dot(dir, sunDir), 0.0), 8.0);
          cloudCol += vec3(0.11, 0.12, 0.13) * sunGlow * (1.0 - bellyWeight * 0.65);

          float horizonFade = smoothstep(0.0, 0.095, elev);
          vec3 finalCol = mix(skyCol, cloudCol, cloudDensity * 0.90 * horizonFade);

          // Blend seamlessly into misty horizon fog below waterline
          finalCol = mix(mistHorizon, finalCol, smoothstep(-0.02, 0.045, dir.y));
          gl_FragColor = vec4(finalCol, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);
    this.disposables.push(skyGeo, skyMat);

    // Cool coastal mist background & atmospheric fog
    const horizonMistColor = new THREE.Color(0xb8c7cf);
    scene.background = horizonMistColor;
    scene.fog = new THREE.FogExp2(0xb8c7cf, 0.00095);

    // 3. Diffused Overcast Coastal 3-Point Lighting Rig (crisp soft shadows, zero harsh tropical tint)
    const hemiLight = new THREE.HemisphereLight(0xc2d0d9, 0x22363c, 1.18);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xeef4f7, 1.48);
    sunLight.position.set(-42, 48, -52);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 1024 : 2048);
    sunLight.shadow.camera.near = 15;
    sunLight.shadow.camera.far = 185;
    const d = 26;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.radius = 2.8;
    sunLight.shadow.bias = -0.0003;
    sunLight.shadow.normalBias = 0.015;
    scene.add(sunLight);
    scene.add(sunLight.target);
    this.sunLight = sunLight;

    const rimLight = new THREE.DirectionalLight(0x95adb9, 0.58);
    rimLight.position.set(44, 24, 52);
    scene.add(rimLight);

    // 4. Moody Irish Sea Ocean Surface (Grey-Teal / Pewter-Green Coastal Chop PBR Shader)
    const waterBump = createWaterBumpTexture(maxAniso);
    this.disposables.push(waterBump);

    this.oceanUniforms = {
      uTime: { value: 0 },
      uWindKnots: { value: 12 },
      uWindDirRad: { value: 0 },
      uWaveHeight: { value: 0.65 },
      uCenterXZ: { value: new THREE.Vector2(0, 0) },
    };

    const nearSize = 260;
    const nearSegs = isSoftwareGl ? 72 : 96;
    const oceanGeo = new THREE.PlaneGeometry(nearSize, nearSize, nearSegs, nearSegs);
    oceanGeo.rotateX(-Math.PI / 2);

    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x264148,
      roughness: 0.52,
      metalness: 0.08,
      bumpMap: waterBump,
      bumpScale: 0.36,
      envMapIntensity: 0.20,
    });
    this.oceanMaterial = oceanMat;

    oceanMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.oceanUniforms.uTime;
      shader.uniforms.uWindKnots = this.oceanUniforms.uWindKnots;
      shader.uniforms.uWindDirRad = this.oceanUniforms.uWindDirRad;
      shader.uniforms.uWaveHeight = this.oceanUniforms.uWaveHeight;
      shader.uniforms.uCenterXZ = this.oceanUniforms.uCenterXZ;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uWindKnots;
          uniform float uWaveHeight;
          uniform vec2 uCenterXZ;
          varying vec3 vWorldPos;
          varying float vWaveNorm;`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec4 wpN = modelMatrix * vec4(position, 1.0);
          float hAmpN = max(0.02, uWaveHeight);
          float edgeDistN = length(wpN.xz - uCenterXZ);
          float edgeFadeN = 1.0 - smoothstep(92.0, 126.0, edgeDistN);
          float p1N = wpN.z * 0.17 - uTime * 1.75 + wpN.x * 0.04;
          float p2N = wpN.x * 0.27 + wpN.z * 0.21 - uTime * 2.25;
          float p3N = wpN.x * 0.36 - wpN.z * 0.42 + uTime * 2.75;
          float c1N = cos(p1N) * hAmpN * 0.46 * edgeFadeN;
          float s2N = -sin(p2N) * hAmpN * 0.28 * edgeFadeN;
          float c3N = cos(p3N) * hAmpN * 0.16 * edgeFadeN;
          float dhdx = c1N * 0.04 + s2N * 0.27 + c3N * 0.36;
          float dhdz = c1N * 0.17 + s2N * 0.21 - c3N * 0.42;
          objectNormal = normalize(vec3(-dhdx, 1.0, -dhdz));`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 wp = modelMatrix * vec4(transformed, 1.0);
          float hAmp = max(0.02, uWaveHeight);
          float edgeDist = length(wp.xz - uCenterXZ);
          float edgeFade = 1.0 - smoothstep(92.0, 126.0, edgeDist);
          float w1 = sin(wp.z * 0.17 - uTime * 1.75 + wp.x * 0.04) * hAmp * 0.46;
          float w2 = cos(wp.x * 0.27 + wp.z * 0.21 - uTime * 2.25) * hAmp * 0.28;
          float w3 = sin((wp.x * 0.36 - wp.z * 0.42) + uTime * 2.75) * hAmp * 0.16;
          float h = (w1 + w2 + w3) * edgeFade;
          transformed.y += h;
          vWorldPos = vec3(wp.x, wp.y + h, wp.z);
          vWaveNorm = (w1 + w2 + w3) / hAmp;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uWindKnots;
          uniform float uWaveHeight;
          varying vec3 vWorldPos;
          varying float vWaveNorm;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float gustBand = sin(vWorldPos.z * 0.011 - uTime * 0.28) * 0.55
                         + cos((vWorldPos.z * 0.011 - uTime * 0.28) * 0.53 + vWorldPos.x * 0.014 + uTime * 0.06) * 0.45;
          float puffDarken = smoothstep(0.15, 0.85, gustBand);
          float crest = smoothstep(0.04, 0.68, vWaveNorm);
          float trough = smoothstep(-0.75, 0.06, vWaveNorm);
          // Rich moody Irish Sea palette: deep slate-green troughs, cool grey-teal midwater, soft pewter wave faces
          vec3 deepSea = vec3(0.028, 0.078, 0.092);
          vec3 midSea = vec3(0.072, 0.152, 0.168);
          vec3 crestSea = vec3(0.145, 0.245, 0.262);
          vec3 overcastSheen = vec3(0.28, 0.36, 0.39);

          vec3 baseWater = mix(deepSea, midSea, 0.26 + trough * 0.74);
          baseWater = mix(baseWater, deepSea, puffDarken * 0.48);
          baseWater = mix(baseWater, crestSea, crest * (0.34 + min(0.38, uWaveHeight * 0.32)));

          // Subtle moody overcast sky sheen on distant grazing angles (keeps foreground water rich teal-slate)
          vec3 viewDirW = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(viewDirW.y, 0.0), 3.6);
          baseWater = mix(baseWater, overcastSheen, fresnel * 0.34);

          float chopNoise = sin(vWorldPos.x * 0.88 + vWorldPos.z * 0.72 - uTime * 2.8) * 0.5 + 0.5;
          float seaState = smoothstep(0.28, 1.10, uWaveHeight) + smoothstep(13.0, 22.0, uWindKnots) * 0.32;
          float whitecap = smoothstep(0.44, 0.76, vWaveNorm) * smoothstep(0.40, 0.80, chopNoise) * clamp(seaState, 0.0, 1.0);
          baseWater = mix(baseWater, vec3(0.76, 0.83, 0.86), whitecap * 0.65);
          diffuseColor.rgb = baseWater;`,
        );
    };

    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.receiveShadow = !isSoftwareGl;
    scene.add(this.oceanMesh);

    const farGeo = new THREE.RingGeometry(122, 1850, 64, 4);
    farGeo.rotateX(-Math.PI / 2);
    const farMat = new THREE.MeshStandardMaterial({
      color: 0x264148,
      roughness: 0.46,
      metalness: 0.10,
      bumpMap: waterBump,
      bumpScale: 0.16,
      envMapIntensity: 0.22,
    });
    this.oceanFarMesh = new THREE.Mesh(farGeo, farMat);
    this.oceanFarMesh.position.y = -0.01;
    scene.add(this.oceanFarMesh);

    this.disposables.push(oceanGeo, oceanMat, farGeo, farMat);

    // 5. Inflatable Regatta Course Buoys
    const buoyBaseGeo = new THREE.CylinderGeometry(1.15, 1.35, 0.45, 16);
    const buoyBodyGeo = new THREE.CylinderGeometry(0.92, 1.12, 2.35, 16);
    const buoyTopGeo = new THREE.SphereGeometry(0.92, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const buoyBandGeo = new THREE.CylinderGeometry(1.03, 1.08, 0.42, 16);
    const darkRubberMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const whiteBandMat = new THREE.MeshStandardMaterial({ color: 0xe6edf2, roughness: 0.45 });
    this.disposables.push(buoyBaseGeo, buoyBodyGeo, buoyTopGeo, buoyBandGeo, darkRubberMat, whiteBandMat);

    for (let i = 0; i < COURSE_MARKS.length; i++) {
      const mark = COURSE_MARKS[i];
      if (mark.id === 'finish') continue;
      const group = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(mark.colorHex),
        roughness: 0.36,
        metalness: 0.05,
      });
      this.disposables.push(bodyMat);

      const base = new THREE.Mesh(buoyBaseGeo, darkRubberMat);
      base.position.y = 0.08;
      const body = new THREE.Mesh(buoyBodyGeo, bodyMat);
      body.position.y = 1.4;
      body.castShadow = true;
      const dome = new THREE.Mesh(buoyTopGeo, bodyMat);
      dome.position.y = 2.57;
      const band = new THREE.Mesh(buoyBandGeo, whiteBandMat);
      band.position.y = 1.55;

      group.add(base, body, dome, band);
      group.position.set(mark.x, 0, mark.z);
      scene.add(group);
      this.markMeshes.push({ group, markIndex: i });
    }

    // Port-End Orange Start/Finish Pin Buoy
    this.pinBuoyGroup = new THREE.Group();
    const pinMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.34, metalness: 0.05 });
    const pinBase = new THREE.Mesh(buoyBaseGeo, darkRubberMat);
    pinBase.position.y = 0.06;
    pinBase.scale.setScalar(0.88);
    const pinBody = new THREE.Mesh(buoyBodyGeo, pinMat);
    pinBody.position.y = 1.25;
    pinBody.scale.setScalar(0.88);
    pinBody.castShadow = true;
    const pinDome = new THREE.Mesh(buoyTopGeo, pinMat);
    pinDome.position.y = 2.28;
    pinDome.scale.setScalar(0.88);
    const pinBand = new THREE.Mesh(buoyBandGeo, whiteBandMat);
    pinBand.position.y = 1.38;
    pinBand.scale.setScalar(0.89);
    this.pinBuoyGroup.add(pinBase, pinBody, pinDome, pinBand);
    this.pinBuoyGroup.position.set(START_FINISH_LINE.pinX, 0, START_FINISH_LINE.pinZ);
    scene.add(this.pinBuoyGroup);
    this.disposables.push(pinMat);

    // Subtle Dashed Water-Surface Start/Finish Sightline (between Pin Buoy and Committee Boat)
    this.startFinishLineGroup = new THREE.Group();
    const lineCanvas = document.createElement('canvas');
    lineCanvas.width = 512;
    lineCanvas.height = 32;
    const lctx = lineCanvas.getContext('2d');
    if (lctx) {
      lctx.clearRect(0, 0, 512, 32);
      for (let x = 0; x < 512; x += 32) {
        lctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
        lctx.fillRect(x, 8, 18, 16);
      }
    }
    const lineTex = new THREE.CanvasTexture(lineCanvas);
    lineTex.colorSpace = THREE.SRGBColorSpace;
    lineTex.wrapS = THREE.RepeatWrapping;
    lineTex.repeat.set(16, 1);
    const lineSpan = START_FINISH_LINE.committeeX - START_FINISH_LINE.pinX;
    const lineGeo = new THREE.PlaneGeometry(lineSpan, 0.72);
    lineGeo.rotateX(-Math.PI / 2);
    this.startFinishLineMat = new THREE.MeshBasicMaterial({
      map: lineTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const lineMesh = new THREE.Mesh(lineGeo, this.startFinishLineMat);
    lineMesh.position.set(
      (START_FINISH_LINE.pinX + START_FINISH_LINE.committeeX) * 0.5,
      0.38,
      START_FINISH_LINE.z,
    );
    this.startFinishLineGroup.add(lineMesh);
    scene.add(this.startFinishLineGroup);
    this.disposables.push(lineTex, lineGeo, this.startFinishLineMat);

    const haloGeo = new THREE.RingGeometry(4.2, 5.1, 32);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.activeMarkHalo = new THREE.Mesh(haloGeo, haloMat);
    this.activeMarkHalo.position.set(COURSE_MARKS[0].x, 0.14, COURSE_MARKS[0].z);
    scene.add(this.activeMarkHalo);
    this.disposables.push(haloGeo, haloMat);

    // 6. Local Irish Coastal Landmarks (Martello Tower Island + Granite Stone Seawall),
    // Moody Layered Clouds, Safety Patrol RIB, Start/Finish Committee Vessels & Coastal Seagulls
    this.buildLocalCoastalLandmarks(scene);
    this.buildClouds(scene);
    this.buildSafetyRib(scene);
    this.buildStartFinishVessels(scene, maxAniso);
    this.buildSeagulls(scene);

    // 7. Pooled InstancedMesh Wake Foam & Planing Spray (cool misty coastal seafoam)
    const wakeGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.04, 10);
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0xd9e4e8,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.wakeInstanced = new THREE.InstancedMesh(wakeGeo, wakeMat, WAKE_POOL_SIZE);
    this.wakeInstanced.frustumCulled = false;
    scene.add(this.wakeInstanced);
    this.disposables.push(wakeGeo, wakeMat);

    for (let i = 0; i < WAKE_POOL_SIZE; i++) {
      this.wakePool.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, age: 10, life: 1, scale: 0.001, yaw: 0 });
      this._dummy.position.set(0, -50, 0);
      this._dummy.scale.setScalar(0.001);
      this._dummy.updateMatrix();
      this.wakeInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.wakeInstanced.instanceMatrix.needsUpdate = true;

    // 8. Pooled 3D Wind Streaks
    const streakGeo = new THREE.BoxGeometry(0.032, 0.022, 1.0);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xcad8df,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.windInstanced = new THREE.InstancedMesh(streakGeo, streakMat, WIND_STREAK_COUNT);
    this.windInstanced.frustumCulled = false;
    scene.add(this.windInstanced);
    this.disposables.push(streakGeo, streakMat);

    for (let i = 0; i < WIND_STREAK_COUNT; i++) {
      this.windStreaks.push({
        x: (Math.random() - 0.5) * 90,
        y: 1.0 + Math.random() * 6.5,
        z: (Math.random() - 0.5) * 90,
        phase: Math.random() * Math.PI * 2,
        length: 2.2 + Math.random() * 2.8,
      });
    }
  }

  private createCoastalTerrain(params: {
    rx: number;
    rz: number;
    maxHeight: number;
    segsX?: number;
    segsZ?: number;
    seed?: number;
    steepness?: number;
    grassHex?: number;
    cliffHex?: number;
    shingleHex?: number;
  }): THREE.Mesh {
    const {
      rx,
      rz,
      maxHeight,
      segsX = 52,
      segsZ = 52,
      seed = 1.0,
      steepness = 2.4,
      grassHex = 0x415436,
      cliffHex = 0x625646,
      shingleHex = 0x7d7668,
    } = params;

    const width = rx * 2.15;
    const depth = rz * 2.15;
    const geo = new THREE.PlaneGeometry(width, depth, segsX, segsZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const wetRock = new THREE.Color(0x23282a);
    const shingle = new THREE.Color(shingleHex);
    const cliff = new THREE.Color(cliffHex);
    const grass = new THREE.Color(grassHex);
    const tmp = new THREE.Color();

    const hash = (x: number, z: number) => {
      const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };

    const noise = (x: number, z: number) => {
      const ix = Math.floor(x);
      const iz = Math.floor(z);
      const fx = x - ix;
      const fz = z - iz;
      const ux = fx * fx * (3 - 2 * fx);
      const uz = fz * fz * (3 - 2 * fz);
      return (
        hash(ix, iz) * (1 - ux) * (1 - uz) +
        hash(ix + 1, iz) * ux * (1 - uz) +
        hash(ix, iz + 1) * (1 - ux) * uz +
        hash(ix + 1, iz + 1) * ux * uz
      );
    };

    const fbm = (x: number, z: number) =>
      0.55 * noise(x, z) + 0.3 * noise(x * 2.07 + 3.1, z * 2.07 - 1.7) + 0.15 * noise(x * 4.13, z * 4.13);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = x / rx;
      const nz = z / rz;
      const r = Math.hypot(nx, nz);

      const warp = (fbm(nx * 2.3 + seed, nz * 2.3 - seed) - 0.5) * 0.28;
      const d = r + warp;

      const falloff = Math.max(0, 1 - Math.pow(Math.max(0, d), steepness));
      const detail = fbm(nx * 4.0 + seed * 2.1, nz * 4.0 + seed * 1.3);
      let y = falloff * maxHeight * (0.52 + 0.65 * detail) - 0.4;
      if (d > 1.04) y = -1.4;

      pos.setY(i, y);

      if (y < 0.32) {
        tmp.copy(wetRock);
      } else if (y < 1.15) {
        tmp.copy(wetRock).lerp(shingle, (y - 0.32) / 0.83);
      } else if (y < 2.7) {
        tmp.copy(cliff).lerp(grass, (y - 1.15) / 1.55);
      } else {
        tmp.copy(grass).offsetHSL(0, 0, (detail - 0.5) * 0.04);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.01,
      envMapIntensity: 0.16,
    });

    this.disposables.push(geo, mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  private buildLocalCoastalLandmarks(scene: THREE.Scene): void {
    const stoneCanvas = document.createElement('canvas');
    stoneCanvas.width = 256;
    stoneCanvas.height = 256;
    const sctx = stoneCanvas.getContext('2d')!;
    sctx.fillStyle = '#5a5d5e';
    sctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row++) {
      const y = row * 16;
      const offset = (row % 2) * 14;
      for (let col = -1; col < 10; col++) {
        const x = col * 28 + offset;
        const shade = 74 + ((row * 17 + col * 31) & 27);
        sctx.fillStyle = `rgb(${shade}, ${shade + 1}, ${shade - 2})`;
        sctx.fillRect(x + 1, y + 1, 26, 14);
      }
    }
    const stoneTex = new THREE.CanvasTexture(stoneCanvas);
    stoneTex.colorSpace = THREE.SRGBColorSpace;
    stoneTex.wrapS = THREE.RepeatWrapping;
    stoneTex.wrapT = THREE.RepeatWrapping;
    stoneTex.repeat.set(4, 2);

    const stoneWallMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x85898a, roughness: 0.92, envMapIntensity: 0.2 });
    const martelloMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x949184, roughness: 0.9, envMapIntensity: 0.22 });
    const darkSlitMat = new THREE.MeshStandardMaterial({ color: 0x181b1e, roughness: 0.9 });
    const roofSlateMat = new THREE.MeshStandardMaterial({ color: 0x383e45, roughness: 0.85 });
    const lighthouseWhiteMat = new THREE.MeshStandardMaterial({ color: 0xeff3f5, roughness: 0.55 });
    const lighthouseBlackMat = new THREE.MeshStandardMaterial({ color: 0x191d21, roughness: 0.65 });
    const lighthouseRedMat = new THREE.MeshStandardMaterial({ color: 0xb92b27, roughness: 0.45 });
    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: 0xdbeff7,
      emissive: 0xfff0b8,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });
    const darkGraniteMat = new THREE.MeshStandardMaterial({ color: 0x2d3336, roughness: 0.96, envMapIntensity: 0.15 });

    this.disposables.push(
      stoneTex,
      stoneWallMat,
      martelloMat,
      darkSlitMat,
      roofSlateMat,
      lighthouseWhiteMat,
      lighthouseBlackMat,
      lighthouseRedMat,
      lanternGlowMat,
      darkGraniteMat,
    );

    // 1. RED ISLAND, MARTELLO TOWER, SKERRIES HARBOUR PIER & SOUTH STRAND
    const harbourGroup = new THREE.Group();
    harbourGroup.position.set(SKERRIES_HARBOUR_SPEC.x, 0, SKERRIES_HARBOUR_SPEC.z);
    harbourGroup.rotation.y = SKERRIES_HARBOUR_SPEC.rotY;

    for (let i = 0; i < SKERRIES_HARBOUR_SPEC.redIslandBluffs.length; i++) {
      const b = SKERRIES_HARBOUR_SPEC.redIslandBluffs[i];
      const terrain = this.createCoastalTerrain({
        rx: b.sx,
        rz: b.sz,
        maxHeight: b.sy,
        seed: 2.7 + i * 3.1,
        steepness: 2.6,
        grassHex: 0x435737,
        cliffHex: 0x695a47,
        shingleHex: 0x877e6d,
      });
      terrain.position.set(b.x, 0, b.z);
      harbourGroup.add(terrain);
    }

    // Squat cylindrical Martello Tower on Red Island
    const mt = SKERRIES_HARBOUR_SPEC.martelloPos;
    const mtGroup = new THREE.Group();
    mtGroup.position.set(mt.x, mt.y, mt.z);
    const mtBodyGeo = new THREE.CylinderGeometry(5.2, 6.2, 10.6, 24);
    const mtBody = new THREE.Mesh(mtBodyGeo, martelloMat);
    mtBody.position.y = 5.3;
    const mtParapetGeo = new THREE.CylinderGeometry(5.55, 5.3, 1.4, 24);
    const mtParapet = new THREE.Mesh(mtParapetGeo, stoneWallMat);
    mtParapet.position.y = 11.2;
    const mtDoorGeo = new THREE.BoxGeometry(1.3, 2.4, 1.0);
    const mtDoor = new THREE.Mesh(mtDoorGeo, darkSlitMat);
    mtDoor.position.set(5.4, 5.0, 0);
    mtGroup.add(mtBody, mtParapet, mtDoor);
    harbourGroup.add(mtGroup);

    // Solid Stone Harbour Pier segments matching SKERRIES_HARBOUR_SPEC.pierSegments
    for (const seg of SKERRIES_HARBOUR_SPEC.pierSegments) {
      const pierGeo = new THREE.BoxGeometry(seg.w, 4.4, seg.l);
      const pierMesh = new THREE.Mesh(pierGeo, stoneWallMat);
      pierMesh.position.set(seg.x, 1.9, seg.z);
      pierMesh.rotation.y = seg.rotY;
      harbourGroup.add(pierMesh);
      this.disposables.push(pierGeo);
    }

    // Pier-head navigation beacon at end of outer pier
    const lastSeg = SKERRIES_HARBOUR_SPEC.pierSegments[SKERRIES_HARBOUR_SPEC.pierSegments.length - 1];
    const pierBeaconGeo = new THREE.CylinderGeometry(0.55, 0.75, 5.2, 12);
    const pierBeacon = new THREE.Mesh(pierBeaconGeo, lighthouseWhiteMat);
    pierBeacon.position.set(lastSeg.x + 22, 6.0, lastSeg.z + 4);
    harbourGroup.add(pierBeacon);

    // Harbour Road pastel & whitewashed cottages
    const houseColors = [0xf2efe9, 0xe6d4b3, 0xd8c3a5, 0xc7d4d2, 0xdfb495, 0xf5f5f0];
    const houseGeo = new THREE.BoxGeometry(11, 6.8, 8.5);
    const roofGeo = new THREE.BoxGeometry(11.4, 1.6, 8.9);
    for (let i = 0; i < 16; i++) {
      const hMat = new THREE.MeshStandardMaterial({
        color: houseColors[i % houseColors.length],
        roughness: 0.86,
      });
      this.disposables.push(hMat);

      const hx = 12 + i * 11.2;
      const hz = 24 + Math.pow(i * 0.27, 2) * 4.2;
      const house = new THREE.Mesh(houseGeo, hMat);
      house.position.set(hx, 4.4, hz);
      house.rotation.y = -0.35 + i * 0.03;

      const roof = new THREE.Mesh(roofGeo, roofSlateMat);
      roof.position.set(hx, 8.4, hz);
      roof.rotation.y = house.rotation.y;
      harbourGroup.add(house, roof);
    }

    // Moored cruisers & dayboats sheltered inside the pier
    const hullGeo = new THREE.BoxGeometry(2.4, 1.1, 7.5);
    const cabinGeo = new THREE.BoxGeometry(1.7, 0.85, 3.4);
    const mastGeo = new THREE.CylinderGeometry(0.06, 0.08, 9.5, 6);
    const mooredHullMat = new THREE.MeshStandardMaterial({ color: 0xe8edf0, roughness: 0.45 });
    const mooredNavyMat = new THREE.MeshStandardMaterial({ color: 0x1e3246, roughness: 0.45 });
    this.disposables.push(hullGeo, cabinGeo, mastGeo, mooredHullMat, mooredNavyMat);

    for (let i = 0; i < 14; i++) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, i % 3 === 0 ? mooredNavyMat : mooredHullMat);
      hull.position.y = 0.35;
      const cabin = new THREE.Mesh(cabinGeo, mooredHullMat);
      cabin.position.set(0, 1.1, 0.3);
      boat.add(hull, cabin);
      if (i % 2 === 0) {
        const mast = new THREE.Mesh(mastGeo, lighthouseWhiteMat);
        mast.position.set(0, 5.2, -0.4);
        boat.add(mast);
      }
      boat.position.set(88 + (i % 5) * 22, 0, -24 + Math.floor(i / 5) * 20);
      boat.rotation.y = 0.35 + (i % 4) * 0.08;
      harbourGroup.add(boat);
    }

    // South Strand sandy curve
    const ss = SKERRIES_HARBOUR_SPEC.southStrand;
    const southStrandMesh = this.createCoastalTerrain({
      rx: ss.rx,
      rz: ss.rz,
      maxHeight: ss.h,
      segsX: 44,
      segsZ: 28,
      seed: 5.4,
      steepness: 1.9,
      grassHex: 0x46583a,
      cliffHex: 0x9c8e74,
      shingleHex: 0xb0a184,
    });
    southStrandMesh.position.set(ss.x, 0, ss.z);
    southStrandMesh.rotation.y = ss.rotY;
    harbourGroup.add(southStrandMesh);

    scene.add(harbourGroup);

    // 2. SHENICK ISLAND (South-East)
    const shenickGroup = new THREE.Group();
    shenickGroup.position.set(SHENICK_ISLAND_SPEC.x, 0, SHENICK_ISLAND_SPEC.z);
    shenickGroup.rotation.y = SHENICK_ISLAND_SPEC.rotY;
    for (let i = 0; i < SHENICK_ISLAND_SPEC.stones.length; i++) {
      const st = SHENICK_ISLAND_SPEC.stones[i];
      const mesh = this.createCoastalTerrain({
        rx: st.sx,
        rz: st.sz,
        maxHeight: st.sy,
        seed: 8.3 + i * 2.1,
        steepness: 2.3,
        grassHex: 0x455838,
        cliffHex: 0x625849,
        shingleHex: 0x7d7668,
      });
      mesh.position.set(st.x, 0, st.z);
      shenickGroup.add(mesh);
    }
    scene.add(shenickGroup);

    // 3. COLT ISLAND & ST PATRICK'S ISLAND (East)
    for (let idx = 0; idx < EASTERN_ISLANDS_SPEC.length; idx++) {
      const isl = EASTERN_ISLANDS_SPEC[idx];
      const grp = new THREE.Group();
      grp.position.set(isl.x, 0, isl.z);
      grp.rotation.y = isl.rotY;
      for (let i = 0; i < isl.stones.length; i++) {
        const st = isl.stones[i];
        const mesh = this.createCoastalTerrain({
          rx: st.sx,
          rz: st.sz,
          maxHeight: st.sy,
          seed: 11.2 + idx * 4.3 + i,
          steepness: 2.4,
          grassHex: 0x3f4f35,
          cliffHex: 0x4a4842,
        });
        mesh.position.set(st.x, 0, st.z);
        grp.add(mesh);
      }
      scene.add(grp);
    }

    // 4. ROCKABILL LIGHTHOUSE (The Cow & The Calf, North-East Horizon)
    const rockabillGroup = new THREE.Group();
    rockabillGroup.position.set(ROCKABILL_SPEC.x, 0, ROCKABILL_SPEC.z);
    rockabillGroup.rotation.y = ROCKABILL_SPEC.rotY;

    const cowMesh = this.createCoastalTerrain({
      rx: ROCKABILL_SPEC.cowRock.sx,
      rz: ROCKABILL_SPEC.cowRock.sz,
      maxHeight: ROCKABILL_SPEC.cowRock.sy,
      segsX: 36,
      segsZ: 28,
      seed: 19.1,
      steepness: 2.2,
      grassHex: 0x4c5442,
      cliffHex: 0x524f49,
      shingleHex: 0x343635,
    });
    rockabillGroup.add(cowMesh);

    const calfMesh = this.createCoastalTerrain({
      rx: ROCKABILL_SPEC.calfRock.sx,
      rz: ROCKABILL_SPEC.calfRock.sz,
      maxHeight: ROCKABILL_SPEC.calfRock.sy,
      segsX: 28,
      segsZ: 24,
      seed: 22.6,
      steepness: 2.1,
      grassHex: 0x3b3e3a,
      cliffHex: 0x454440,
      shingleHex: 0x2b2d2c,
    });
    calfMesh.position.set(ROCKABILL_SPEC.calfRock.x, 0, ROCKABILL_SPEC.calfRock.z);
    rockabillGroup.add(calfMesh);

    const rbTower = new THREE.Group();
    rbTower.position.set(4, 6.2, -2);
    const rbLower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.3, 16, 20), lighthouseWhiteMat);
    rbLower.position.y = 8.0;
    const rbBlackBand = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 3.2, 11, 20), lighthouseBlackMat);
    rbBlackBand.position.y = 21.5;
    const rbUpper = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.75, 8.5, 20), lighthouseWhiteMat);
    rbUpper.position.y = 31.25;
    const rbGallery = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 2.9, 1.2, 20), lighthouseWhiteMat);
    rbGallery.position.y = 36.1;
    const rbLantern = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 3.2, 18), lanternGlowMat);
    rbLantern.position.y = 38.3;
    const rbDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      lighthouseRedMat,
    );
    rbDome.position.y = 39.9;

    const keeperHouse = new THREE.Mesh(new THREE.BoxGeometry(18, 5.5, 8.5), martelloMat);
    keeperHouse.position.set(-11, 2.75, 2);
    const keeperRoof = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.4, 9.0), roofSlateMat);
    keeperRoof.position.set(-11, 6.1, 2);

    rbTower.add(rbLower, rbBlackBand, rbUpper, rbGallery, rbLantern, rbDome, keeperHouse, keeperRoof);
    rockabillGroup.add(rbTower);
    scene.add(rockabillGroup);

    // 5. GRANITE SKERRY REEFS & DISTANT MOURNE SILHOUETTES
    const skerryRockGeo = new THREE.DodecahedronGeometry(1, 1);
    const skerryFoamGeo = new THREE.RingGeometry(7.2, 9.6, 20);
    skerryFoamGeo.rotateX(-Math.PI / 2);
    const skerryFoamMat = new THREE.MeshBasicMaterial({
      color: 0xd9e4e8,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    for (const reef of GRANITE_SKERRY_REEFS) {
      const reefGrp = new THREE.Group();
      reefGrp.position.set(reef.x, 0, reef.z);
      reefGrp.rotation.y = reef.rotY;
      for (const rk of reef.rocks) {
        const mesh = new THREE.Mesh(skerryRockGeo, darkGraniteMat);
        mesh.position.set(rk.x, rk.y, rk.z);
        mesh.scale.set(rk.sx, rk.sy, rk.sz);
        reefGrp.add(mesh);
      }
      const foam = new THREE.Mesh(skerryFoamGeo, skerryFoamMat);
      foam.position.y = 0.08;
      foam.scale.set(1.25, 1, 0.9);
      reefGrp.add(foam);
      scene.add(reefGrp);
    }

    for (let i = 0; i < DISTANT_HEADLANDS.length; i++) {
      const hl = DISTANT_HEADLANDS[i];
      const ridge = this.createCoastalTerrain({
        rx: hl.rx,
        rz: hl.rz,
        maxHeight: hl.h,
        segsX: 48,
        segsZ: 16,
        seed: 31.4 + i * 7.2,
        steepness: 1.5,
        grassHex: 0x5c6d78,
        cliffHex: 0x5c6d78,
        shingleHex: 0x5c6d78,
      });
      ridge.position.set(hl.x, -2, hl.z);
      scene.add(ridge);
    }

    this.disposables.push(
      mtBodyGeo,
      mtParapetGeo,
      mtDoorGeo,
      pierBeaconGeo,
      houseGeo,
      roofGeo,
      skerryRockGeo,
      skerryFoamGeo,
      skerryFoamMat,
    );
  }

  /**
   * Keeps the overcast sky crisp and seamless by letting the procedural multi-octave GLSL
   * stratocumulus sky dome handle wind-drifting cloud layers without translucent polygon seams.
   */
  private buildClouds(_scene: THREE.Scene): void {
    // Wind-drifting overcast cloud strata are rendered seamlessly in the GLSL sky shader above.
  }

  /**
   * Builds the weathered dirty-yellow Humber Assault Safety RIB & bearded safety helm character.
   */
  private buildSafetyRib(scene: THREE.Scene): void {
    this.safetyRib = buildSafetyRibModel();
    this.safetyRib.group.position.set(28.6, 0, 23.2);
    scene.add(this.safetyRib.group);
    this.disposables.push({ dispose: () => this.safetyRib.dispose() });
  }

  /**
   * Builds the Race Committee Vessel (starboard end) & Orange Pin-End Line RIB (port end).
   */
  private buildStartFinishVessels(scene: THREE.Scene, maxAniso: number): void {
    this.committeeBoat = buildCommitteeBoatModel(maxAniso);
    this.committeeBoat.group.position.set(COMMITTEE_BOAT_SPEC.x, 0, COMMITTEE_BOAT_SPEC.z);
    this.committeeBoat.group.rotation.y = -COMMITTEE_BOAT_SPEC.heading;
    scene.add(this.committeeBoat.group);

    this.pinEndRib = buildPinEndRibModel(maxAniso);
    this.pinEndRib.group.position.set(PIN_END_RIB_SPEC.x, 0, PIN_END_RIB_SPEC.z);
    this.pinEndRib.group.rotation.y = -PIN_END_RIB_SPEC.heading;
    scene.add(this.pinEndRib.group);

    this.disposables.push(
      { dispose: () => this.committeeBoat.dispose() },
      { dispose: () => this.pinEndRib.dispose() },
    );
  }

  /**
   * Builds 6 articulated coastal seagulls with hinged left/right wing pivots gliding overhead.
   */
  private buildSeagulls(scene: THREE.Scene): void {
    const whiteFeatherMat = new THREE.MeshStandardMaterial({ color: 0xeef3f6, roughness: 0.68 });
    const slateTipMat = new THREE.MeshStandardMaterial({ color: 0x3b4856, roughness: 0.72 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42 });

    const bodyGeo = new THREE.CapsuleGeometry(0.11, 0.48, 4, 8);
    bodyGeo.rotateX(Math.PI / 2);
    const headGeo = new THREE.SphereGeometry(0.095, 8, 6);
    const beakGeo = new THREE.ConeGeometry(0.035, 0.16, 6);
    beakGeo.rotateX(-Math.PI / 2);
    const tailGeo = new THREE.BoxGeometry(0.24, 0.02, 0.24);
    const innerWingGeo = new THREE.BoxGeometry(0.58, 0.026, 0.22);
    const outerWingGeo = new THREE.BoxGeometry(0.46, 0.02, 0.16);
    this.disposables.push(whiteFeatherMat, slateTipMat, beakMat, bodyGeo, headGeo, beakGeo, tailGeo, innerWingGeo, outerWingGeo);

    const gullConfigs = [
      { cx: -35, cz: -85, rx: 75, rz: 62, y: 17, speed: 0.21, phase: 0.2, dir: 1 },
      { cx: 55, cz: -45, rx: 95, rz: 70, y: 21, speed: 0.18, phase: 1.7, dir: -1 },
      { cx: -15, cz: 20, rx: 68, rz: 54, y: 15, speed: 0.24, phase: 3.1, dir: 1 },
      { cx: 20, cz: -140, rx: 105, rz: 82, y: 25, speed: 0.16, phase: 4.5, dir: 1 },
      { cx: -110, cz: -20, rx: 85, rz: 95, y: 19, speed: 0.2, phase: 2.4, dir: -1 },
      { cx: 95, cz: 60, rx: 80, rz: 65, y: 23, speed: 0.19, phase: 5.2, dir: 1 },
    ];

    for (const cfg of gullConfigs) {
      const root = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, whiteFeatherMat);
      const head = new THREE.Mesh(headGeo, whiteFeatherMat);
      head.position.set(0, 0.04, -0.32);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.set(0, 0.025, -0.45);
      const tail = new THREE.Mesh(tailGeo, whiteFeatherMat);
      tail.position.set(0, 0.01, 0.34);
      root.add(body, head, beak, tail);

      const leftWingPivot = new THREE.Group();
      leftWingPivot.position.set(-0.08, 0.04, -0.05);
      const lInner = new THREE.Mesh(innerWingGeo, whiteFeatherMat);
      lInner.position.set(-0.29, 0, 0);
      lInner.rotation.y = 0.12;
      const lOuter = new THREE.Mesh(outerWingGeo, slateTipMat);
      lOuter.position.set(-0.74, -0.02, 0.08);
      lOuter.rotation.y = 0.28;
      leftWingPivot.add(lInner, lOuter);

      const rightWingPivot = new THREE.Group();
      rightWingPivot.position.set(0.08, 0.04, -0.05);
      const rInner = new THREE.Mesh(innerWingGeo, whiteFeatherMat);
      rInner.position.set(0.29, 0, 0);
      rInner.rotation.y = -0.12;
      const rOuter = new THREE.Mesh(outerWingGeo, slateTipMat);
      rOuter.position.set(0.74, -0.02, 0.08);
      rOuter.rotation.y = -0.28;
      rightWingPivot.add(rInner, rOuter);

      root.add(leftWingPivot, rightWingPivot);
      scene.add(root);

      this.seagulls.push({
        root,
        leftWingPivot,
        rightWingPivot,
        centerX: cfg.cx,
        centerZ: cfg.cz,
        radiusX: cfg.rx,
        radiusZ: cfg.rz,
        baseY: cfg.y,
        speed: cfg.speed,
        phase: cfg.phase,
        flapRate: 6.2 + Math.random() * 1.6,
        direction: cfg.dir,
      });
    }
  }

  private emitWakeParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    scale: number,
    yaw: number,
  ): void {
    const p = this.wakePool[this.wakeCursor];
    this.wakeCursor = (this.wakeCursor + 1) % WAKE_POOL_SIZE;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = life;
    p.scale = scale;
    p.yaw = yaw;
  }

  public update(state: BoatState, setup: SailorSetup, elapsedSec: number, dt: number): void {
    const windRad = (state.trueWindDirDeg * Math.PI) / 180;
    const waveH = setup.waveHeightM;

    // 1. Update Sky Dome + Ocean Shader Uniforms & snap ocean grid cleanly to boat
    this.skyUniforms.uTime.value = elapsedSec;
    this.skyUniforms.uWindDirRad.value = windRad;
    this.skyMesh.position.set(state.x, 0, state.z);

    this.oceanUniforms.uTime.value = elapsedSec;
    this.oceanUniforms.uWindKnots.value = state.trueWindKnots;
    this.oceanUniforms.uWindDirRad.value = windRad;
    this.oceanUniforms.uWaveHeight.value = waveH;
    this.oceanMaterial.bumpScale = 0.14 + waveH * 0.30;

    const geomParams = (this.oceanMesh.geometry as THREE.PlaneGeometry).parameters;
    const gridStep = geomParams.width / geomParams.widthSegments;
    const snappedX = Math.round(state.x / gridStep) * gridStep;
    const snappedZ = Math.round(state.z / gridStep) * gridStep;
    this.oceanMesh.position.x = snappedX;
    this.oceanMesh.position.z = snappedZ;
    this.oceanUniforms.uCenterXZ.value.set(snappedX, snappedZ);
    this.oceanFarMesh.position.x = snappedX;
    this.oceanFarMesh.position.z = snappedZ;

    // Keep shadow frustum centered on the player boat
    this.sunLight.target.position.set(state.x, 0, state.z);
    this.sunLight.position.set(state.x - 42, 48, state.z - 52);

    // 2. Bob Regatta Course Marks, Pin Buoy & Start/Finish Vessels on the waves
    const buoyRoll = 0.04 + waveH * 0.14;
    for (let i = 0; i < this.markMeshes.length; i++) {
      const entry = this.markMeshes[i];
      const m = COURSE_MARKS[entry.markIndex];
      const wh = sampleWaveHeight(m.x, m.z, elapsedSec, waveH);
      entry.group.position.y = wh;
      entry.group.rotation.z = Math.sin(elapsedSec * 1.5 + i * 2) * buoyRoll;
      entry.group.rotation.x = Math.cos(elapsedSec * 1.2 + i) * buoyRoll * 0.85;
    }

    const isRaceMode = setup.courseMode === 'olympic' || setup.courseMode === 'fleet';
    this.pinBuoyGroup.visible = isRaceMode;
    this.committeeBoat.group.visible = isRaceMode;
    this.pinEndRib.group.visible = isRaceMode;

    if (isRaceMode) {
      const pinWaveY = sampleWaveHeight(START_FINISH_LINE.pinX, START_FINISH_LINE.pinZ, elapsedSec, waveH);
      this.pinBuoyGroup.position.y = pinWaveY;
      this.pinBuoyGroup.rotation.z = Math.sin(elapsedSec * 1.6 + 1.4) * buoyRoll;
      this.pinBuoyGroup.rotation.x = Math.cos(elapsedSec * 1.3 + 0.6) * buoyRoll * 0.85;

      const cbY = sampleWaveHeight(COMMITTEE_BOAT_SPEC.x, COMMITTEE_BOAT_SPEC.z, elapsedSec, waveH);
      this.committeeBoat.group.position.y = cbY;
      this.committeeBoat.update(
        elapsedSec,
        waveH,
        windRad,
        {
          classFlagUp: state.classFlagUp,
          prepFlagUp: state.prepFlagUp,
          finishFlagUp: state.finishFlagUp,
        },
        dt,
      );

      const pinRibY = sampleWaveHeight(PIN_END_RIB_SPEC.x, PIN_END_RIB_SPEC.z, elapsedSec, waveH);
      this.pinEndRib.group.position.y = pinRibY;
      this.pinEndRib.update(elapsedSec, waveH, windRad);

      const showLine =
        state.racePhase === 'prestart' || state.isOcs || state.finishFlagUp || state.raceElapsedSec < 12;
      this.startFinishLineGroup.visible = showLine;
      if (showLine) {
        this.startFinishLineGroup.position.y =
          sampleWaveHeight(START_FINISH_LINE.midX, START_FINISH_LINE.z, elapsedSec, waveH) * 0.35;
        this.startFinishLineMat.color.setHex(
          state.isOcs ? 0xef4444 : state.finishFlagUp ? 0x38bdf8 : 0xf8fafc,
        );
      }
    } else {
      this.startFinishLineGroup.visible = false;
    }

    const activeMark = COURSE_MARKS[state.activeMarkIndex];
    if (activeMark && activeMark.id !== 'finish') {
      this.activeMarkHalo.visible = true;
      const awh = sampleWaveHeight(activeMark.x, activeMark.z, elapsedSec, waveH);
      this.activeMarkHalo.position.set(activeMark.x, awh + 0.16, activeMark.z);
      this.activeMarkHalo.rotation.z = elapsedSec * 0.45;
    } else {
      this.activeMarkHalo.visible = false;
    }

    // 3. Drift 3D Clouds gently downwind across the sky
    const cloudVelX = -Math.sin(windRad) * state.trueWindKnots * 0.35;
    const cloudVelZ = Math.cos(windRad) * state.trueWindKnots * 0.35;
    for (const c of this.clouds) {
      c.x += cloudVelX * c.speedMult * dt;
      c.z += cloudVelZ * c.speedMult * dt;
      if (c.x > 680) c.x -= 1360;
      if (c.x < -680) c.x += 1360;
      if (c.z > 680) c.z -= 1360;
      if (c.z < -680) c.z += 1360;
      c.group.position.set(c.x, c.y, c.z);
    }

    // 4. Cruise Humber Assault Safety RIB along scenic regatta-watch patrol loop
    const ribKin = sampleSafetyRibKinematics(elapsedSec);
    const ribX = ribKin.x;
    const ribZ = ribKin.z;
    const ribHeading = ribKin.heading;
    const ribWaveY = sampleWaveHeight(ribX, ribZ, elapsedSec, waveH);
    const ribSlope = sampleWaveSlope(ribX, ribZ, elapsedSec, waveH);
    const ribFwdX = Math.sin(ribHeading);
    const ribFwdZ = -Math.cos(ribHeading);
    const ribRgtX = Math.cos(ribHeading);
    const ribRgtZ = Math.sin(ribHeading);
    const ribPitch = clamp(-(ribSlope.dhdx * ribFwdX + ribSlope.dhdz * ribFwdZ) * 0.65 + 0.05, -0.18, 0.22);
    const ribRoll = clamp(-(ribSlope.dhdx * ribRgtX + ribSlope.dhdz * ribRgtZ) * 0.45, -0.16, 0.16);

    this.safetyRib.group.position.set(ribX, ribWaveY, ribZ);
    this.safetyRib.group.rotation.set(ribPitch, -ribHeading, ribRoll);
    this.safetyRib.driverHead.rotation.y = Math.sin(elapsedSec * 0.65) * 0.32;
    this.safetyRib.wheelMesh.rotation.z = Math.sin(elapsedSec * 1.15) * 0.14;
    this.safetyRib.propMesh.rotation.z += dt * 26;

    this.ribWakeAccum += 20 * dt;
    while (this.ribWakeAccum >= 1) {
      this.ribWakeAccum -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.emitWakeParticle(
        ribX - ribFwdX * 2.55 + ribRgtX * side * 0.52,
        ribWaveY + 0.04,
        ribZ - ribFwdZ * 2.55 + ribRgtZ * side * 0.52,
        ribRgtX * side * 0.85,
        0.04,
        ribRgtZ * side * 0.85,
        1.9,
        1.45,
        ribHeading,
      );
    }

    // 5. Soar & Flap Overhead Seagulls
    for (const gull of this.seagulls) {
      const ang = elapsedSec * gull.speed * gull.direction + gull.phase;
      const gx = gull.centerX + Math.cos(ang) * gull.radiusX;
      const gz = gull.centerZ + Math.sin(ang) * gull.radiusZ;
      const gdx = -Math.sin(ang) * gull.radiusX * gull.direction;
      const gdz = Math.cos(ang) * gull.radiusZ * gull.direction;
      const yaw = Math.atan2(gdx, -gdz);
      const gy = gull.baseY + Math.sin(elapsedSec * 0.7 + gull.phase) * 2.2;

      gull.root.position.set(gx, gy, gz);
      gull.root.rotation.set(0, -yaw, gull.direction * 0.14);

      const glideCycle = Math.sin(elapsedSec * 0.65 + gull.phase);
      const flapAmp = glideCycle > -0.25 ? 0.58 : 0.12;
      const flapAngle = Math.sin(elapsedSec * gull.flapRate + gull.phase) * flapAmp + 0.08;
      gull.leftWingPivot.rotation.z = -flapAngle;
      gull.rightWingPivot.rotation.z = flapAngle;
    }

    // 6. Emit & Update Player Boat Wake Foam / Planing Spray
    const speedMs = Math.hypot(state.vx, state.vz);
    const emitRate = state.isCapsized ? 0 : speedMs > 0.8 ? (state.isPlaning || state.isSurfingWave ? 54 : 26) : 0;
    this.wakeEmitAccum += emitRate * dt;

    const fwdX = Math.sin(state.heading);
    const fwdZ = -Math.cos(state.heading);
    const rightX = Math.cos(state.heading);
    const rightZ = Math.sin(state.heading);

    while (this.wakeEmitAccum >= 1) {
      this.wakeEmitAccum -= 1;
      const isBowSpray = (state.isPlaning || waveH > 0.7) && Math.random() < (state.isPlaning ? 0.45 : 0.22);
      const side = Math.random() < 0.5 ? -1 : 1;
      if (isBowSpray) {
        const px = state.x + fwdX * 0.85 + rightX * side * 0.55;
        const pz = state.z + fwdZ * 0.85 + rightZ * side * 0.55;
        this.emitWakeParticle(
          px,
          sampleWaveHeight(px, pz, elapsedSec, waveH) + 0.12,
          pz,
          rightX * side * (1.2 + Math.random() * 1.4) + state.vx * 0.35,
          0.8 + Math.random() * 1.2,
          rightZ * side * (1.2 + Math.random() * 1.4) + state.vz * 0.35,
          0.65 + Math.random() * 0.35,
          0.75 + Math.random() * 0.45,
          state.heading,
        );
      } else {
        const px = state.x - fwdX * 2.05 + rightX * side * (0.28 + Math.random() * 0.22);
        const pz = state.z - fwdZ * 2.05 + rightZ * side * (0.28 + Math.random() * 0.22);
        this.emitWakeParticle(
          px,
          sampleWaveHeight(px, pz, elapsedSec, waveH) + 0.03,
          pz,
          rightX * side * (0.55 + speedMs * 0.12),
          0.02,
          rightZ * side * (0.55 + speedMs * 0.12),
          1.6 + Math.random() * 0.8,
          1.0 + (state.isPlaning ? 0.55 : 0),
          state.heading,
        );
      }
    }

    for (let i = 0; i < WAKE_POOL_SIZE; i++) {
      const p = this.wakePool[i];
      if (p.age >= p.life) {
        this._dummy.position.set(0, -50, 0);
        this._dummy.scale.setScalar(0.001);
        this._dummy.updateMatrix();
        this.wakeInstanced.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      p.age += dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (p.vy > 0 || p.y > 0.15) {
        p.vy -= 4.8 * dt;
        p.y = Math.max(0.02, p.y + p.vy * dt);
      }
      const t = p.age / p.life;
      const s = p.scale * (0.5 + t * 1.7) * (1 - t);
      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.rotation.set(0, Math.PI - p.yaw, 0);
      this._dummy.scale.set(s * 0.55, s * 0.45, s * 3.2);
      this._dummy.updateMatrix();
      this.wakeInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.wakeInstanced.instanceMatrix.needsUpdate = true;

    // 7. Update 3D Wind Streaks
    const twVelX = -Math.sin(windRad) * (state.trueWindKnots * 0.65);
    const twVelZ = Math.cos(windRad) * (state.trueWindKnots * 0.65);
    const span = 88;
    const halfSpan = span * 0.5;

    for (let i = 0; i < WIND_STREAK_COUNT; i++) {
      const ws = this.windStreaks[i];
      ws.x += twVelX * dt;
      ws.z += twVelZ * dt;

      let rx = ws.x - state.x;
      let rz = ws.z - state.z;
      if (rx > halfSpan) rx -= span;
      if (rx < -halfSpan) rx += span;
      if (rz > halfSpan) rz -= span;
      if (rz < -halfSpan) rz += span;
      ws.x = state.x + rx;
      ws.z = state.z + rz;

      const pulse = 0.6 + 0.4 * Math.sin(elapsedSec * 2.1 + ws.phase);
      this._dummy.position.set(ws.x, ws.y, ws.z);
      this._dummy.rotation.set(0, -windRad, 0);
      this._dummy.scale.set(1, 1, ws.length * pulse * (0.65 + setup.baseWindKnots / 24));
      this._dummy.updateMatrix();
      this.windInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.windInstanced.instanceMatrix.needsUpdate = true;
  }

  public getSafetyRibTransform(outPos: THREE.Vector3): number {
    outPos.copy(this.safetyRib.group.position);
    return -this.safetyRib.group.rotation.y;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
