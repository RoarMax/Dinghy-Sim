/**
 * @file committeeBoats.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Builds the Race Committee flagship (with hoisted Class, Preparatory "P", Finish,
 * and Orange Line flags on its signal mast) plus the orange Pin-End Line RIB with
 * its tall striped sighting pole guarding the port end of the Start/Finish Line!
 */

import * as THREE from 'three';

export interface CommitteeBoatHandle {
  group: THREE.Group;
  update: (
    elapsedSec: number,
    waveHeightM: number,
    windDirRad: number,
    flags: { classFlagUp: boolean; prepFlagUp: boolean; finishFlagUp: boolean },
    dt: number,
  ) => void;
  dispose: () => void;
}

export interface PinEndRibHandle {
  group: THREE.Group;
  update: (elapsedSec: number, waveHeightM: number, windDirRad: number) => void;
  dispose: () => void;
}

function createFlagTexture(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso = 4,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, 256, 160);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createCheckeredPoleTexture(maxAniso = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#e2e8f0' : '#3b526b';
      ctx.fillRect(0, (i * 512) / 24, 64, 512 / 24 + 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function buildFlagBanner(
  texture: THREE.CanvasTexture,
  width: number,
  height: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const pivot = new THREE.Group();
  const geo = new THREE.PlaneGeometry(width, height, 6, 2);
  // Shift plane so x=0 is attached cleanly to the halyard/mast
  geo.translate(width * 0.5 + 0.04, 0, 0);
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.65,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  disposables.push(geo, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

/**
 * Builds the anchored Race Committee Vessel (~6.9m cabin launch) with wheelhouse,
 * orange sighting bow fender, Race Officer on deck, and animated RRS Rule 26 flags.
 */
export function buildCommitteeBoatModel(maxAniso = 4): CommitteeBoatHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const grp = new THREE.Group();
  grp.name = 'RaceCommitteeBoat';
  grp.rotation.order = 'YXZ';

  // PBR Materials
  const hullWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.34, metalness: 0.05 }));
  const stripeNavyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x172b49, roughness: 0.44, metalness: 0.08 }));
  const deckGreyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78, metalness: 0.03 }));
  const teakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c5738, roughness: 0.85 }));
  const cabinGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const stainlessMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8e1ea, roughness: 0.22, metalness: 0.88 }));
  const orangeFenderMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42, metalness: 0.05 }));
  const darkRubberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.82 }));
  const suitJacketMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.72 }));
  const pfdNavyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.65 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdca583, roughness: 0.62 }));

  // 1. Hull Silhouette (Extrude deck plan along boat length, bow at -Z = -3.4m, stern at +Z = +3.35m)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.32, 3.35);
  hullShape.lineTo(-1.42, 0.3);
  hullShape.quadraticCurveTo(-1.26, -2.05, 0, -3.45);
  hullShape.quadraticCurveTo(1.26, -2.05, 1.42, 0.3);
  hullShape.lineTo(1.32, 3.35);
  hullShape.closePath();

  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.05,
      bevelEnabled: true,
      bevelSize: 0.09,
      bevelThickness: 0.12,
      bevelSegments: 2,
    }),
  );
  hullGeo.rotateX(Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, hullWhiteMat);
  hullMesh.position.y = 0.88;
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  grp.add(hullMesh);

  // Navy waterline & gunwale sheer stripe
  const sheerBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.88, 0.22, 6.45)), stripeNavyMat);
  sheerBand.position.set(0, 0.68, 0.15);
  grp.add(sheerBand);

  // Recessed cockpit deck & teak gunwale capping
  const cockpitFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 0.12, 3.4)), deckGreyMat);
  cockpitFloor.position.set(0, 0.88, 1.4);
  cockpitFloor.receiveShadow = true;
  grp.add(cockpitFloor);

  for (const side of [-1, 1] as const) {
    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.08, 3.45)), teakMat);
    cap.position.set(side * 1.24, 1.04, 1.42);
    grp.add(cap);
  }

  // Prominent Orange Line-Sighting Bow Fender right at the Start Line reference point!
  const bowFender = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.82, 12)), orangeFenderMat);
  bowFender.position.set(0, 0.65, -3.46);
  bowFender.castShadow = true;
  grp.add(bowFender);

  // 2. Forward Wheelhouse Cabin + Dark Tinted Windscreen + Radar Arch
  const cabinBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.92, 0.92, 2.35)), hullWhiteMat);
  cabinBase.position.set(0, 1.38, -0.68);
  cabinBase.castShadow = true;
  grp.add(cabinBase);

  const cabinWindow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.96, 0.54, 1.88)), cabinGlassMat);
  cabinWindow.position.set(0, 1.82, -0.62);
  grp.add(cabinWindow);

  const cabinRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.04, 0.12, 2.52)), hullWhiteMat);
  cabinRoof.position.set(0, 2.16, -0.58);
  cabinRoof.castShadow = true;
  grp.add(cabinRoof);

  // Stainless bow rail
  for (const sx of [-0.95, 0.95]) {
    const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6)), stainlessMat);
    post.position.set(sx, 1.25, -2.05);
    grp.add(post);
  }
  const bowRail = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.95, 0.025, 6, 14, Math.PI)), stainlessMat);
  bowRail.rotation.x = Math.PI / 2;
  bowRail.rotation.z = Math.PI;
  bowRail.position.set(0, 1.54, -2.05);
  grp.add(bowRail);

  // Aft outboard motor / stern drive cowling
  const sternMotor = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.22, 0.34, 8, 12)), darkRubberMat);
  sternMotor.scale.set(0.95, 1.0, 1.35);
  sternMotor.position.set(0, 0.92, 3.55);
  grp.add(sternMotor);

  // 3. Race Officer standing on aft cockpit deck overlooking the line
  const roGroup = new THREE.Group();
  roGroup.position.set(-0.42, 0.94, 1.25);
  const roTorso = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.18, 0.42, 6, 10)), suitJacketMat);
  roTorso.position.y = 0.92;
  const roPfd = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.42, 0.24)), pfdNavyMat);
  roPfd.position.y = 0.98;
  const roLegs = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.72, 0.18)), darkRubberMat);
  roLegs.position.y = 0.36;
  const roHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 10, 8)), skinMat);
  roHead.position.y = 1.38;
  const roCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10)), stripeNavyMat);
  roCap.position.set(0, 1.46, 0);
  roGroup.add(roTorso, roPfd, roLegs, roHead, roCap);
  grp.add(roGroup);

  // 4. Tall Aluminum Signal Mast & Cross-Yardarm (y = 2.15 .. 7.4m)
  const mastGroup = new THREE.Group();
  mastGroup.position.set(0, 2.16, -0.38);

  const mainMast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.048, 0.068, 5.2, 10)), stainlessMat);
  mainMast.position.y = 2.6;
  mainMast.castShadow = true;
  mastGroup.add(mainMast);

  const yardarm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 2.2, 8)), stainlessMat);
  yardarm.rotation.z = Math.PI / 2;
  yardarm.position.y = 4.55;
  mastGroup.add(yardarm);

  // Procedural Flag Textures
  const orangeLineTex = createFlagTexture((ctx, w, h) => {
    ctx.fillStyle = '#f97316';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
  }, maxAniso);

  const classFlagTex = createFlagTexture((ctx, w, h) => {
    // Crisp white Class Flag with bold red-amber dinghy regatta insignia
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.8);
    ctx.lineTo(w * 0.42, h * 0.18);
    ctx.quadraticCurveTo(w * 0.72, h * 0.42, w * 0.68, h * 0.78);
    ctx.closePath();
    ctx.fill();
  }, maxAniso);

  const prepFlagTex = createFlagTexture((ctx, w, h) => {
    // Official International Code "P" (Papa) Preparatory Flag: deep blue outer + centered white square
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(w * 0.26, h * 0.24, w * 0.48, h * 0.52);
  }, maxAniso);

  const finishFlagTex = createFlagTexture((ctx, w, h) => {
    // Official Blue Finish Line Flag
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, h * 0.42, w, h * 0.16);
  }, maxAniso);

  disposables.push(orangeLineTex, classFlagTex, prepFlagTex, finishFlagTex);

  // Orange line flag fixed at masthead forward/yardarm
  const orangeFlag = buildFlagBanner(orangeLineTex, 0.92, 0.58, disposables);
  orangeFlag.position.set(-0.98, 4.55, 0);
  mastGroup.add(orangeFlag);

  // Animated RRS Rule 26 Halyard Flags
  const classFlag = buildFlagBanner(classFlagTex, 1.05, 0.66, disposables);
  classFlag.position.set(0.06, 4.35, 0);
  mastGroup.add(classFlag);

  const prepFlag = buildFlagBanner(prepFlagTex, 0.96, 0.60, disposables);
  prepFlag.position.set(0.95, 3.9, 0);
  mastGroup.add(prepFlag);

  const finishFlag = buildFlagBanner(finishFlagTex, 0.96, 0.58, disposables);
  finishFlag.position.set(0.06, 0.8, 0);
  finishFlag.visible = false;
  mastGroup.add(finishFlag);

  grp.add(mastGroup);

  let classH = 4.35;
  let prepH = 0.85;
  let finishH = 0.85;

  return {
    group: grp,
    update: (elapsedSec, waveHeightM, windDirRad, flags, dt) => {
      const pitch = Math.sin(elapsedSec * 1.15) * (0.015 + waveHeightM * 0.032);
      const roll = Math.cos(elapsedSec * 1.4) * (0.018 + waveHeightM * 0.036);
      grp.rotation.x = pitch;
      grp.rotation.z = roll;

      const classTarget = flags.classFlagUp ? 4.45 : 0.72;
      const prepTarget = flags.prepFlagUp ? 4.2 : 0.65;
      const finishTarget = flags.finishFlagUp ? 4.55 : 0.65;

      classH = THREE.MathUtils.damp(classH, classTarget, 6.5, dt);
      prepH = THREE.MathUtils.damp(prepH, prepTarget, 6.5, dt);
      finishH = THREE.MathUtils.damp(finishH, finishTarget, 6.5, dt);

      classFlag.position.y = classH;
      classFlag.visible = classH > 0.78;
      prepFlag.position.y = prepH;
      prepFlag.visible = prepH > 0.72;
      finishFlag.position.y = finishH;
      finishFlag.visible = finishH > 0.72;

      // Flags stream cleanly downwind from boat yaw (-grp.rotation.y = (270°))
      const relWindYaw = -windDirRad - grp.rotation.y + Math.PI * 0.5;
      const flutter = Math.sin(elapsedSec * 8.5) * 0.14;
      orangeFlag.rotation.y = relWindYaw + flutter;
      classFlag.rotation.y = relWindYaw + Math.sin(elapsedSec * 7.8 + 1.1) * 0.16;
      prepFlag.rotation.y = relWindYaw + Math.sin(elapsedSec * 8.2 + 2.3) * 0.16;
      finishFlag.rotation.y = relWindYaw + Math.sin(elapsedSec * 7.5 + 0.5) * 0.15;
    },
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}

/**
 * Builds the Pin-End Line RIB inspired by coastal fleet race start photography:
 * bright orange inflatable sponsons, non-slip white/grey deck, outboard engine,
 * 2 race line crew, and a tall checkered sighting mast flying an orange/gold line flag.
 */
export function buildPinEndRibModel(maxAniso = 4): PinEndRibHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const grp = new THREE.Group();
  grp.name = 'PinEndLineRIB';
  grp.rotation.order = 'YXZ';

  const tubeOrangeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xec5b2a, roughness: 0.46, metalness: 0.04 }));
  const deckWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe3ea, roughness: 0.76, metalness: 0.03 }));
  const blackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x171b22, roughness: 0.62, metalness: 0.12 }));
  const crewDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.78 }));
  const crewBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65 }));
  const hatWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdca583, roughness: 0.62 }));

  const poleTex = createCheckeredPoleTexture(maxAniso);
  const flagTex = createFlagTexture((ctx, w, h) => {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(0, 0, w * 0.25, h);
  }, maxAniso);
  disposables.push(poleTex, flagTex);

  const poleMat = trackMat(new THREE.MeshStandardMaterial({ map: poleTex, roughness: 0.5, metalness: 0.12 }));

  // 1. Orange Inflatable Sponson Collar
  const tubeCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.76, 0.34, 1.98),
      new THREE.Vector3(-0.78, 0.35, 0.9),
      new THREE.Vector3(-0.74, 0.38, -0.45),
      new THREE.Vector3(-0.52, 0.44, -1.45),
      new THREE.Vector3(0.0, 0.50, -2.18),
      new THREE.Vector3(0.52, 0.44, -1.45),
      new THREE.Vector3(0.74, 0.38, -0.45),
      new THREE.Vector3(0.78, 0.35, 0.9),
      new THREE.Vector3(0.76, 0.34, 1.98),
    ],
    false,
    'catmullrom',
    0.45,
  );
  const mainTube = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(tubeCurve, 40, 0.28, 12, false)), tubeOrangeMat);
  mainTube.castShadow = true;
  mainTube.receiveShadow = true;
  grp.add(mainTube);

  // Black rubbing strake
  const strake = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(tubeCurve, 40, 0.305, 8, false)), blackMat);
  strake.scale.set(1.03, 0.22, 1.02);
  strake.position.y = 0.27;
  grp.add(strake);

  // Deck & Console
  const deckMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.32, 0.26, 3.65)), deckWhiteMat);
  deckMesh.position.set(0, 0.22, 0.08);
  deckMesh.receiveShadow = true;
  grp.add(deckMesh);

  const consoleBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.72, 0.46)), deckWhiteMat);
  consoleBox.position.set(0, 0.65, -0.45);
  consoleBox.castShadow = true;
  grp.add(consoleBox);

  // Black Outboard Motor
  const outboard = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.18, 0.28, 6, 10)), blackMat);
  outboard.scale.set(0.9, 1.0, 1.25);
  outboard.position.set(0, 0.68, 2.15);
  grp.add(outboard);

  // 2 Race Line Crew aboard
  const crewA = new THREE.Group();
  crewA.position.set(-0.28, 0.36, 0.15);
  const cATorso = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.16, 0.36, 6, 8)), crewDarkMat);
  cATorso.position.y = 0.54;
  const cAHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), skinMat);
  cAHead.position.y = 0.92;
  const cAHat = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.18, 0.06, 10)), hatWhiteMat);
  cAHat.position.y = 0.98;
  crewA.add(cATorso, cAHead, cAHat);

  const crewB = new THREE.Group();
  crewB.position.set(0.28, 0.36, 0.72);
  const cBTorso = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.16, 0.36, 6, 8)), crewBlueMat);
  cBTorso.position.y = 0.54;
  const cBHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), skinMat);
  cBHead.position.y = 0.92;
  crewB.add(cBTorso, cBHead);
  grp.add(crewA, crewB);

  // Tall Checkered Sighting Mast & Orange/Gold Flag (mounted forward!)
  const sightingPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.055, 5.6, 10)), poleMat);
  sightingPole.position.set(0, 3.05, -1.12);
  sightingPole.castShadow = true;
  grp.add(sightingPole);

  const lineFlag = buildFlagBanner(flagTex, 0.85, 0.52, disposables);
  lineFlag.position.set(0, 2.35, -1.12);
  grp.add(lineFlag);

  return {
    group: grp,
    update: (elapsedSec, waveHeightM, windDirRad) => {
      grp.rotation.x = Math.sin(elapsedSec * 1.45 + 0.8) * (0.025 + waveHeightM * 0.048);
      grp.rotation.z = Math.cos(elapsedSec * 1.7 + 1.2) * (0.028 + waveHeightM * 0.052);
      const relWindYaw = -windDirRad - grp.rotation.y + Math.PI * 0.5;
      lineFlag.rotation.y = relWindYaw + Math.sin(elapsedSec * 9.0 + 0.4) * 0.18;
    },
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}
