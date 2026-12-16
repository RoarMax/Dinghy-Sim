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
  GRANITE_SKERRY_REEFS,
  MARTELLO_ISLAND_SPEC,
  PIN_END_RIB_SPEC,
  WEST_SHORE_SPEC,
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
    scene.fog = new THREE.FogExp2(0xb8c7cf, 0.00142);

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
      this.wakePool.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, age: 10, life: 1, scale: 0.001 });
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

  /**
   * Builds authentic local Irish Sea coastal landmarks inspired by the reference shore:
   * - Offshore low rocky granite island crowned by a round stone Martello Tower (like Dalkey Island)
   * - Rugged dark granite coastal seawall, battlemented stone bluff & concrete slipway on the western shore
   * - Dark coastal boulders along the waterline & misty distant headlands
   */
  private buildLocalCoastalLandmarks(scene: THREE.Scene): void {
    // Procedural weathered granite stonework CanvasTexture for natural coastal walls & Martello tower
    const stoneCanvas = document.createElement('canvas');
    stoneCanvas.width = 256;
    stoneCanvas.height = 256;
    const sctx = stoneCanvas.getContext('2d')!;
    sctx.fillStyle = '#474c4f';
    sctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row++) {
      const y = row * 16;
      const offset = (row % 2) * 14;
      for (let col = -1; col < 10; col++) {
        const x = col * 28 + offset;
        const shade = 58 + ((row * 17 + col * 31) & 31);
        sctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 3})`;
        sctx.fillRect(x + 1, y + 1, 26, 14);
      }
    }
    const stoneTex = new THREE.CanvasTexture(stoneCanvas);
    stoneTex.colorSpace = THREE.SRGBColorSpace;
    stoneTex.wrapS = THREE.RepeatWrapping;
    stoneTex.wrapT = THREE.RepeatWrapping;
    stoneTex.repeat.set(4, 2);

    const darkGraniteMat = new THREE.MeshStandardMaterial({ color: 0x343a3d, roughness: 0.96, metalness: 0.02, envMapIntensity: 0.2 });
    const stoneWallMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x7b8184, roughness: 0.92, metalness: 0.03, envMapIntensity: 0.2 });
    const martelloStoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x868c8f, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.25 });
    const slipwayConcreteMat = new THREE.MeshStandardMaterial({ color: 0x6f7674, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.2 });
    const coastalTurfMat = new THREE.MeshStandardMaterial({ color: 0x3b4836, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.15 });
    const darkSlitMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.9 });
    this.disposables.push(
      stoneTex,
      darkGraniteMat,
      stoneWallMat,
      martelloStoneMat,
      slipwayConcreteMat,
      coastalTurfMat,
      darkSlitMat,
    );

    const islandRockGeo = new THREE.DodecahedronGeometry(1, 1);

    // A. Iconic Low Offshore Rocky Island with Round Granite Martello Tower (framed cleanly in the NW horizon!)
    const martelloIsland = new THREE.Group();
    martelloIsland.position.set(MARTELLO_ISLAND_SPEC.x, MARTELLO_ISLAND_SPEC.y, MARTELLO_ISLAND_SPEC.z);
    martelloIsland.rotation.y = MARTELLO_ISLAND_SPEC.rotY;

    for (const st of MARTELLO_ISLAND_SPEC.stones) {
      const rock = new THREE.Mesh(islandRockGeo, darkGraniteMat);
      rock.position.set(st.x, st.y, st.z);
      rock.scale.set(st.sx, st.sy, st.sz);
      martelloIsland.add(rock);
    }

    const turfCapGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const islandTurf = new THREE.Mesh(turfCapGeo, coastalTurfMat);
    islandTurf.position.set(0, 5.5, 0);
    islandTurf.scale.set(56, 5.4, 24);
    martelloIsland.add(islandTurf);

    // Classic battered cylindrical stone Martello Tower perched on the low rocky island (like Dalkey Island)
    const mtGroup = new THREE.Group();
    mtGroup.position.set(4, 9.6, -2);
    const mtBodyGeo = new THREE.CylinderGeometry(5.2, 6.8, 12.2, 16);
    const mtBody = new THREE.Mesh(mtBodyGeo, martelloStoneMat);
    mtBody.position.y = 6.1;
    const mtParapetGeo = new THREE.CylinderGeometry(5.6, 5.3, 1.9, 16);
    const mtParapet = new THREE.Mesh(mtParapetGeo, stoneWallMat);
    mtParapet.position.y = 12.9;
    const mtDoorGeo = new THREE.BoxGeometry(1.5, 2.8, 1.4);
    const mtDoor = new THREE.Mesh(mtDoorGeo, darkSlitMat);
    mtDoor.position.set(0, 6.6, 5.8);
    mtGroup.add(mtBody, mtParapet, mtDoor);
    martelloIsland.add(mtGroup);

    scene.add(martelloIsland);

    // A2. Offshore Granite Skerry Reefs (low tide rocks off the island channel with foam ring)
    const skerryFoamGeo = new THREE.RingGeometry(7.2, 9.6, 20);
    skerryFoamGeo.rotateX(-Math.PI / 2);
    const skerryFoamMat = new THREE.MeshBasicMaterial({
      color: 0xd9e4e8,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.disposables.push(skerryFoamGeo, skerryFoamMat);
    for (const reef of GRANITE_SKERRY_REEFS) {
      const reefGrp = new THREE.Group();
      reefGrp.position.set(reef.x, 0, reef.z);
      reefGrp.rotation.y = reef.rotY;
      for (const rk of reef.rocks) {
        const mesh = new THREE.Mesh(islandRockGeo, darkGraniteMat);
        mesh.position.set(rk.x, rk.y, rk.z);
        mesh.scale.set(rk.sx, rk.sy, rk.sz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        reefGrp.add(mesh);
      }
      const foam = new THREE.Mesh(skerryFoamGeo, skerryFoamMat);
      foam.position.y = 0.08;
      foam.scale.set(1.25, 1, 0.9);
      reefGrp.add(foam);
      scene.add(reefGrp);
    }

    // B. Natural Sloping Granite Coastal Headland, Stone Seawall Promenade & Shoreline Boulders (Far Western Coast)
    const westShore = new THREE.Group();
    westShore.position.set(WEST_SHORE_SPEC.x, WEST_SHORE_SPEC.y, WEST_SHORE_SPEC.z);
    westShore.rotation.y = WEST_SHORE_SPEC.rotY;

    for (const bluff of WEST_SHORE_SPEC.headlandBluffs) {
      const bluffMesh = new THREE.Mesh(islandRockGeo, darkGraniteMat);
      bluffMesh.position.set(bluff.x, bluff.y, bluff.z);
      bluffMesh.scale.set(bluff.sx, bluff.sy, bluff.sz);
      westShore.add(bluffMesh);

      const turf = new THREE.Mesh(turfCapGeo, coastalTurfMat);
      turf.position.set(bluff.x - 6, bluff.y + bluff.sy * 0.45, bluff.z);
      turf.scale.set(bluff.sx * 0.82, bluff.sy * 0.48, bluff.sz * 0.82);
      westShore.add(turf);
    }

    // Tapered weathered stone coastal seawall hugging the base of the cliff
    const seawallGeo = new THREE.BoxGeometry(WEST_SHORE_SPEC.seawall.w, WEST_SHORE_SPEC.seawall.h, WEST_SHORE_SPEC.seawall.l);
    const seawall = new THREE.Mesh(seawallGeo, stoneWallMat);
    seawall.position.set(WEST_SHORE_SPEC.seawall.x, WEST_SHORE_SPEC.seawall.y, WEST_SHORE_SPEC.seawall.z);
    westShore.add(seawall);

    // Low concrete coastal slipway / walkway ledge along the rocks
    const slipwayGeo = new THREE.BoxGeometry(WEST_SHORE_SPEC.slipway.w, WEST_SHORE_SPEC.slipway.h, WEST_SHORE_SPEC.slipway.l);
    const slipway = new THREE.Mesh(slipwayGeo, slipwayConcreteMat);
    slipway.position.set(WEST_SHORE_SPEC.slipway.x, WEST_SHORE_SPEC.slipway.y, WEST_SHORE_SPEC.slipway.z);
    westShore.add(slipway);

    // Dark wet granite shoreline rocks along the water's edge
    for (const b of WEST_SHORE_SPEC.boulders) {
      const boulder = new THREE.Mesh(islandRockGeo, darkGraniteMat);
      boulder.position.set(b.x, b.y, b.z);
      boulder.scale.set(b.sx, b.sy, b.sz);
      westShore.add(boulder);
    }

    scene.add(westShore);

    // C. Distant Misty Granite Headlands (Howth / Bray Head silhouettes) across the far bay
    const headlandGeo = new THREE.ConeGeometry(1, 1, 10);
    const headlandCapGeo = new THREE.ConeGeometry(0.76, 0.52, 10);

    for (const hl of DISTANT_HEADLANDS) {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(headlandGeo, darkGraniteMat);
      base.scale.set(hl.rx, hl.h, hl.rz);
      base.position.y = hl.h * 0.36;
      const turf = new THREE.Mesh(headlandCapGeo, coastalTurfMat);
      turf.scale.set(hl.rx * 0.84, hl.h * 0.72, hl.rz * 0.84);
      turf.position.y = hl.h * 0.50;
      grp.add(base, turf);
      grp.position.set(hl.x, -2.5, hl.z);
      scene.add(grp);
    }

    this.disposables.push(
      islandRockGeo,
      turfCapGeo,
      mtBodyGeo,
      mtParapetGeo,
      mtDoorGeo,
      seawallGeo,
      slipwayGeo,
      headlandGeo,
      headlandCapGeo,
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
      this._dummy.rotation.set(0, 0, 0);
      this._dummy.scale.set(s * 1.3, s * 0.45, s * 1.3);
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
