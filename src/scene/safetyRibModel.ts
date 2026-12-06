/**
 * @file safetyRibModel.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Built a custom dirty-yellow Humber Assault-style club rescue RIB (with weathered Hypalon
 * tubes, black wear patches, rubbing strake, twin inline jockey seats, stainless grab hoops,
 * and black outboard) driven by our bearded safety helm in a red/navy drysuit, navy inflatable
 * lifejacket, and glasses pushed up on his forehead!
 */

import * as THREE from 'three';

export interface SafetyRibHandle {
  group: THREE.Group;
  driverHead: THREE.Group;
  wheelMesh: THREE.Group;
  propMesh: THREE.Group;
  dispose: () => void;
}

/**
 * Generates a weathered "dirty yellow" Hypalon tube canvas texture with subtle salt streaks,
 * waterline grime, seam lines, and faint scuff marks so the RIB looks like a real club workboat.
 */
function createDirtyYellowHypalonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  // Base industrial workboat mustard-yellow
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#d8b922');
  grad.addColorStop(0.55, '#c9a91b');
  grad.addColorStop(0.85, '#b09119');
  grad.addColorStop(1.0, '#85701c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle weathered dirt / rubber scuff smudges
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 240; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 6 + rand() * 28;
    const dark = rand() > 0.32;
    ctx.fillStyle = dark
      ? `rgba(48, 42, 20, ${(0.03 + rand() * 0.065).toFixed(3)})`
      : `rgba(244, 232, 165, ${(0.025 + rand() * 0.045).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r * 0.55, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint dock-fender horizontal rub scuffs
  ctx.strokeStyle = 'rgba(30, 28, 22, 0.14)';
  for (let i = 0; i < 28; i++) {
    const x = rand() * 440;
    const y = 120 + rand() * 340;
    ctx.lineWidth = 1.5 + rand() * 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 25 + rand() * 65, y + (rand() - 0.5) * 8);
    ctx.stroke();
  }

  // Subtle Hypalon panel seam bands
  ctx.strokeStyle = 'rgba(72, 58, 12, 0.22)';
  ctx.lineWidth = 2;
  for (let x = 64; x < 512; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * Generates a crisp transparent decal texture for the aft sponson quarter lettering ("HUMBER").
 */
function createQuarterLetteringTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 128);
    ctx.font = '900 72px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(35, 38, 42, 0.55)';
    ctx.strokeText(text, 256, 66);
    ctx.fillStyle = '#c8cfd6';
    ctx.fillText(text, 256, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a subtle glossy outboard cowling side badge texture ("60").
 */
function createOutboardCowlingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f1218';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle metallic diagonal slash & horsepower badge
    ctx.fillStyle = '#d4dae1';
    ctx.beginPath();
    ctx.moveTo(26, 172);
    ctx.lineTo(156, 76);
    ctx.lineTo(176, 86);
    ctx.lineTo(44, 184);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1f2530';
    ctx.fillRect(166, 36, 66, 38);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(166, 36, 66, 38);

    ctx.fillStyle = '#f1f5f9';
    ctx.font = '900 28px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('60', 199, 56);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the seasoned safety boat driver matching the attached character turnaround sheet:
 * - Balding crown with short silver-grey side/back hair & trimmed silver-grey beard/mustache
 * - Sunglasses pushed up resting on his forehead
 * - Red & dark-navy heavy-weather drysuit with silver reflective shoulder, wrist & ankle stripes
 * - Dark navy inflatable lifejacket collar with silver chest buckle, yellow toggle & red/white tab
 * - Dark deck boots with brown rubber soles
 */
function buildSafetyHelmDriver(
  disposables: Array<{ dispose: () => void }>,
): { root: THREE.Group; headGroup: THREE.Group } {
  const driver = new THREE.Group();
  driver.name = 'SafetyHelmDriver';

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Materials calibrated directly to the reference character turnaround
  const suitRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9231d, roughness: 0.72, metalness: 0.04 }));
  const suitNavyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16243d, roughness: 0.74, metalness: 0.06 }));
  const pfdNavyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d2e4c, roughness: 0.62, metalness: 0.08 }));
  const reflectMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe3ea, roughness: 0.28, metalness: 0.55 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdfa27e, roughness: 0.62, metalness: 0.02 }));
  const greyHairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2c8d0, roughness: 0.85 }));
  const darkHairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e959e, roughness: 0.85 }));
  const strapBlackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.78 }));
  const buckleSilverMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc8d2dc, roughness: 0.25, metalness: 0.85 }));
  const toggleYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
  const bootMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.72 }));
  const soleBrownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f5134, roughness: 0.84 }));
  const glassesFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.35, metalness: 0.4 }));
  const glassesLensMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8ea7ba, roughness: 0.14, metalness: 0.5 }));
  const eyeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.3 }));
  const badgeRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
  const badgeWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }));

  // Origin of driver group is on the RIB deck floor right at the front jockey seat center (y = 0)
  // 1. Legs straddling the narrow jockey seat (x = ±0.23)
  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.22, 0.78, 0.02);

    // Upper thigh (red drysuit with cargo thigh pocket, cleanly flanking the jockey seat)
    const thigh = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.102, 0.28, 8, 12)), suitRedMat);
    thigh.position.set(side * 0.04, -0.14, -0.04);
    thigh.rotation.x = 0.22;
    thigh.rotation.z = side * 0.16;
    thigh.castShadow = true;
    leg.add(thigh);

    // Red front cargo thigh pocket
    const pocket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.14, 0.042)), suitRedMat);
    pocket.position.set(side * 0.055, -0.15, -0.135);
    pocket.rotation.x = 0.20;
    leg.add(pocket);
    const pocketFlap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.114, 0.032, 0.048)), suitRedMat);
    pocketFlap.position.set(side * 0.055, -0.08, -0.14);
    pocketFlap.rotation.x = 0.20;
    leg.add(pocketFlap);

    // Navy reinforced knee pad panel
    const knee = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.096, 0.17, 8, 12)), suitNavyMat);
    knee.position.set(side * 0.075, -0.36, -0.07);
    knee.rotation.x = -0.10;
    leg.add(knee);

    // Red lower shin / leg cuff
    const shin = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.090, 0.22, 8, 12)), suitRedMat);
    shin.position.set(side * 0.085, -0.57, -0.04);
    shin.castShadow = true;
    leg.add(shin);

    // Bright silver reflective ankle band
    const ankleBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.094, 0.052, 14)), reflectMat);
    ankleBand.position.set(side * 0.085, -0.60, -0.04);
    leg.add(ankleBand);

    // Heavy dark deck boot + brown rubber sole planted on deck
    const bootUpper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.10, 0.24)), bootMat);
    bootUpper.position.set(side * 0.085, -0.71, -0.08);
    leg.add(bootUpper);
    const bootSole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.136, 0.032, 0.25)), soleBrownMat);
    bootSole.position.set(side * 0.085, -0.76, -0.08);
    leg.add(bootSole);

    return leg;
  };
  driver.add(buildLeg(-1), buildLeg(1));

  // 2. Pelvis / Seat (red front, dark navy reinforced seat panel on back!)
  const pelvisFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.22, 0.22)), suitRedMat);
  pelvisFront.position.set(0, 0.84, -0.01);
  pelvisFront.castShadow = true;
  const seatBackPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.41, 0.26, 0.14)), suitNavyMat);
  seatBackPanel.position.set(0, 0.83, 0.09);
  driver.add(pelvisFront, seatBackPanel);

  // 3. Sturdy Red Drysuit Torso (matching the sturdy belly & chest silhouette in side profile)
  const torso = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.21, 0.34, 8, 14)), suitRedMat);
  torso.scale.set(1.04, 1.0, 0.85);
  torso.position.set(0, 1.14, -0.02);
  torso.rotation.x = 0.08;
  torso.castShadow = true;
  driver.add(torso);

  // Dark navy upper yoke & turtleneck collar matching the reference sheet's navy shoulders/upper chest
  const upperYoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.14, 0.28)), suitNavyMat);
  upperYoke.position.set(0, 1.35, -0.03);
  upperYoke.rotation.x = 0.06;
  const upperBib = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.13, 0.16, 0.14, 12)), suitNavyMat);
  upperBib.position.set(0, 1.42, -0.04);
  driver.add(upperYoke, upperBib);

  // 4. Dark-Navy Automatic Inflatable Lifejacket (PFD horseshoe collar + center buckle + yellow toggle!)
  const pfdGroup = new THREE.Group();
  pfdGroup.position.set(0, 1.24, -0.03);
  pfdGroup.rotation.x = 0.08;

  // Left & Right contoured navy PFD chest lobes
  for (const side of [-1, 1] as const) {
    const lobe = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.074, 0.25, 8, 12)), pfdNavyMat);
    lobe.position.set(side * 0.115, 0.05, -0.148);
    lobe.rotation.z = side * -0.15;
    lobe.rotation.x = 0.10;
    lobe.castShadow = true;
    pfdGroup.add(lobe);
  }
  // Rear neck collar of the inflatable lifejacket
  const pfdCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.145, 0.058, 8, 16, Math.PI * 1.15)), pfdNavyMat);
  pfdCollar.rotation.x = Math.PI / 2;
  pfdCollar.rotation.z = -Math.PI * 0.075;
  pfdCollar.position.set(0, 0.19, 0.02);
  pfdGroup.add(pfdCollar);

  // Horizontal black chest belt + silver center buckle
  const chestBelt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.042, 0.34)), strapBlackMat);
  chestBelt.position.set(0, -0.02, -0.02);
  pfdGroup.add(chestBelt);

  const centerBuckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.068, 0.042)), buckleSilverMat);
  centerBuckle.position.set(0, -0.02, -0.198);
  pfdGroup.add(centerBuckle);

  // Center reflective patch just above buckle
  const chestReflect = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.045, 0.02)), reflectMat);
  chestReflect.position.set(0, 0.07, -0.188);
  pfdGroup.add(chestReflect);

  // Small red/white flag tab on left upper PFD collar
  const tabRed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.018, 0.014)), badgeRedMat);
  tabRed.position.set(-0.125, 0.15, -0.194);
  const tabWhite = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.014, 0.014)), badgeWhiteMat);
  tabWhite.position.set(-0.125, 0.135, -0.194);
  pfdGroup.add(tabRed, tabWhite);

  // Small bright-yellow inflation toggle hanging beneath right chest lobe
  const yellowToggle = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.018, 0.034, 4, 8)), toggleYellowMat);
  yellowToggle.position.set(0.11, -0.11, -0.198);
  pfdGroup.add(yellowToggle);

  // Vertical black crotch/harness strap curving down torso
  const verticalStrap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.32, 0.028)), strapBlackMat);
  verticalStrap.position.set(-0.07, -0.20, -0.185);
  verticalStrap.rotation.z = 0.08;
  pfdGroup.add(verticalStrap);

  driver.add(pfdGroup);

  // 5. Dark Navy Sleeves with Silver Reflective Shoulder & Wrist Bands (reaching directly onto steering wheel & throttle!)
  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.245, 1.35, -0.04);

    // Shoulder cap (navy) + reflective shoulder stripe
    const shoulder = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.086, 10, 8)), suitNavyMat);
    arm.add(shoulder);
    const shoulderReflect = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.028, 0.088)), reflectMat);
    shoulderReflect.position.set(side * 0.018, 0.074, 0);
    arm.add(shoulderReflect);

    // Upper arm angled down & forward toward helm console
    const upperArm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.064, 0.23, 6, 10)), suitNavyMat);
    upperArm.position.set(side * 0.025, -0.13, -0.09);
    upperArm.rotation.x = 0.68;
    upperArm.rotation.z = side * -0.10;
    upperArm.castShadow = true;
    arm.add(upperArm);

    // Forearm angled naturally down onto the steering wheel (left/port) and side throttle (right/stbd)
    const foreArm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.056, 0.24, 6, 10)), suitNavyMat);
    const reachX = side === -1 ? 0.09 : 0.04;
    foreArm.position.set(reachX, -0.29, -0.27);
    foreArm.rotation.x = 1.18;
    foreArm.rotation.z = side === -1 ? -0.34 : 0.08;
    arm.add(foreArm);

    // Crisp silver reflective wrist cuff band
    const wristBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.060, 0.058, 0.042, 10)), reflectMat);
    wristBand.position.set(reachX + (side === -1 ? 0.04 : 0.01), -0.335, -0.36);
    wristBand.rotation.x = 1.18;
    wristBand.rotation.z = side === -1 ? -0.34 : 0.08;
    arm.add(wristBand);

    // Bare weathered hand gripping wheel rim / throttle knob
    const hand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.048, 8, 8)), skinMat);
    hand.scale.set(0.95, 0.82, 1.15);
    hand.position.set(reachX + (side === -1 ? 0.07 : 0.02), -0.36, -0.42);
    arm.add(hand);

    return arm;
  };
  driver.add(buildArm(-1), buildArm(1));

  // 6. Character Head (Balding Crown, Silver-Grey Side/Back Hair, Full Trimmed Grey Beard, Glasses resting snugly on Forehead!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.56, -0.05);

  // Neck
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.078, 0.11, 10)), skinMat);
  neck.position.set(0, -0.07, 0);
  headGroup.add(neck);

  // Cranium / Balding head dome (smooth warm skin on top!)
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.128, 16, 14)), skinMat);
  head.scale.set(0.94, 1.08, 0.98);
  head.position.set(0, 0.05, 0);
  head.castShadow = true;
  headGroup.add(head);

  // Sculpted nose & ears
  const nose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.022, 0.052, 6)), skinMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0.045, -0.126);
  headGroup.add(nose);

  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.026, 6, 6)), skinMat);
    ear.scale.set(0.55, 1.15, 0.85);
    ear.position.set(side * 0.122, 0.045, 0.005);
    headGroup.add(ear);

    // Eyes & silver-grey eyebrows
    const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.013, 6, 6)), eyeMat);
    eye.position.set(side * 0.042, 0.068, -0.114);
    headGroup.add(eye);

    const brow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.013, 0.018)), darkHairMat);
    brow.position.set(side * 0.044, 0.090, -0.115);
    brow.rotation.z = side * -0.08;
    headGroup.add(brow);
  }

  // Silver-grey horseshoe hair fringe on the sides & back of head (leaving top crown bald!)
  const backHair = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.130, 14, 10, -Math.PI * 0.18, Math.PI * 1.36, Math.PI * 0.36, Math.PI * 0.42)),
    greyHairMat,
  );
  backHair.scale.set(0.97, 1.04, 1.01);
  backHair.position.set(0, 0.052, 0.008);
  headGroup.add(backHair);

  for (const side of [-1, 1] as const) {
    const sideBurn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.075, 0.085)), greyHairMat);
    sideBurn.position.set(side * 0.112, 0.05, 0.025);
    headGroup.add(sideBurn);
  }

  // Full trimmed silver-grey beard & mustache wrapping lower jaw and chin!
  const beardMain = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.106, 12, 10)), greyHairMat);
  beardMain.scale.set(0.98, 0.82, 0.92);
  beardMain.position.set(0, -0.028, -0.042);
  headGroup.add(beardMain);

  const beardChin = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.076, 10, 8)), greyHairMat);
  beardChin.scale.set(0.95, 0.78, 0.88);
  beardChin.position.set(0, -0.062, -0.068);
  headGroup.add(beardChin);

  const mustache = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.088, 0.024, 0.036)), greyHairMat);
  mustache.position.set(0, 0.012, -0.118);
  headGroup.add(mustache);

  // Signature Glasses / Spectacles pushed up resting snugly across his forehead with arms hugging his temples!
  const glassesGroup = new THREE.Group();
  glassesGroup.position.set(0, 0.144, -0.074);

  for (const side of [-1, 1] as const) {
    const frameHolder = new THREE.Group();
    frameHolder.position.set(side * 0.038, 0, 0);
    frameHolder.rotation.x = -0.52; // lenses rest flush on the upper forehead slope
    const rim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.054, 0.030, 0.014)), glassesFrameMat);
    const lens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.022, 0.017)), glassesLensMat);
    lens.position.set(0, 0, -0.001);
    frameHolder.add(rim, lens);
    glassesGroup.add(frameHolder);

    // Temple arm hugs smoothly downward & backward along the side of his head to his ear!
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.009, 0.009, 0.115)), glassesFrameMat);
    arm.position.set(side * 0.088, -0.038, 0.042);
    arm.rotation.x = -0.58;
    arm.rotation.y = side * 0.34;
    glassesGroup.add(arm);
  }
  const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.008, 0.012)), glassesFrameMat);
  bridge.rotation.x = -0.52;
  glassesGroup.add(bridge);
  headGroup.add(glassesGroup);

  driver.add(headGroup);
  return { root: driver, headGroup };
}

/**
 * Builds the weathered dirty-yellow Humber Assault Safety RIB with twin inline jockey seats,
 * black wear patches, rubbing strake, console + windscreen, glossy black 60hp outboard,
 * and our seasoned safety helm character at the wheel!
 */
export function buildSafetyRibModel(): SafetyRibHandle {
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
  grp.name = 'SafetyPatrolRIB';
  grp.rotation.order = 'YXZ';

  // Procedural dirty-yellow Hypalon texture & lettering
  const yellowTex = createDirtyYellowHypalonTexture();
  const humberTex = createQuarterLetteringTexture('HUMBER');
  const cowlingTex = createOutboardCowlingTexture();
  disposables.push(yellowTex, humberTex, cowlingTex);

  // Materials
  const tubeYellowMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: yellowTex,
      color: 0xe4d276, // earthy weathered dirty-yellow tint
      roughness: 0.56,
      metalness: 0.03,
    }),
  );
  const blackRubberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.78, metalness: 0.06 }));
  const deckCharcoalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.88, metalness: 0.05 }));
  const consoleBlackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x12161c, roughness: 0.36, metalness: 0.16 }));
  const seatVinylMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.68, metalness: 0.05 }));
  const hullDeepVMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.42, metalness: 0.10 }));
  const stainlessMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8e0e8, roughness: 0.22, metalness: 0.88 }));
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb8cdd8,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.42,
    }),
  );
  const outboardGlossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f1217,
      roughness: 0.16,
      metalness: 0.42,
    }),
  );
  const outboardDecalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: cowlingTex,
      roughness: 0.20,
      metalness: 0.34,
    }),
  );
  const outboardDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.32, metalness: 0.36 }));
  const letteringMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: humberTex,
      transparent: true,
      roughness: 0.62,
      metalness: 0.05,
      depthWrite: false,
    }),
  );
  const gaugeFaceMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 }));

  // 1. Continuous Dirty-Yellow Humber Assault Inflatable Sponson Collar (Pointed Raised Bow!)
  const tubeCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.84, 0.38, 2.24),
      new THREE.Vector3(-0.86, 0.38, 1.05),
      new THREE.Vector3(-0.84, 0.41, -0.35),
      new THREE.Vector3(-0.62, 0.48, -1.55),
      new THREE.Vector3(-0.24, 0.56, -2.26),
      new THREE.Vector3(0.0, 0.60, -2.44),
      new THREE.Vector3(0.24, 0.56, -2.26),
      new THREE.Vector3(0.62, 0.48, -1.55),
      new THREE.Vector3(0.84, 0.41, -0.35),
      new THREE.Vector3(0.86, 0.38, 1.05),
      new THREE.Vector3(0.84, 0.38, 2.24),
    ],
    false,
    'catmullrom',
    0.45,
  );
  const mainTubeGeo = trackGeo(new THREE.TubeGeometry(tubeCurve, 56, 0.31, 14, false));
  const mainTube = new THREE.Mesh(mainTubeGeo, tubeYellowMat);
  mainTube.castShadow = true;
  mainTube.receiveShadow = true;
  grp.add(mainTube);

  // Tapered yellow stern sponson cones + black end rub-caps (port & starboard)
  for (const side of [-1, 1] as const) {
    const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.308, 0.52, 14)), tubeYellowMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(side * 0.84, 0.38, 2.50);
    cone.castShadow = true;
    grp.add(cone);

    const endCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 8, 8)), blackRubberMat);
    endCap.position.set(side * 0.84, 0.38, 2.72);
    grp.add(endCap);
  }

  // 2. Continuous Heavy Black Rubbing Strake wrapping around the outer perimeter of the yellow tubes
  const strakeCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-1.14, 0.36, 2.28),
      new THREE.Vector3(-1.17, 0.36, 1.05),
      new THREE.Vector3(-1.15, 0.39, -0.35),
      new THREE.Vector3(-0.90, 0.46, -1.62),
      new THREE.Vector3(-0.42, 0.55, -2.38),
      new THREE.Vector3(0.0, 0.60, -2.74),
      new THREE.Vector3(0.42, 0.55, -2.38),
      new THREE.Vector3(0.90, 0.46, -1.62),
      new THREE.Vector3(1.15, 0.39, -0.35),
      new THREE.Vector3(1.17, 0.36, 1.05),
      new THREE.Vector3(1.14, 0.36, 2.28),
    ],
    false,
    'catmullrom',
    0.45,
  );
  const strakeMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(strakeCurve, 56, 0.052, 8, false)), blackRubberMat);
  grp.add(strakeMesh);

  // 3. Signature Humber Assault 3 Black Anti-Slip Wear Patches wrapping prominently over TOP of EACH yellow sponson!
  // Note: After rotateX(+PI/2), cylinder theta = PI points straight UP (+Y) onto the top crown of the tube!
  const patchSlots = [
    { z: -1.02, xOff: 0.74, y: 0.445, len: 0.68, yaw: 0.24 },
    { z: -0.05, xOff: 0.85, y: 0.405, len: 0.74, yaw: 0.02 },
    { z: 0.90, xOff: 0.86, y: 0.385, len: 0.76, yaw: -0.01 },
  ];
  for (const side of [-1, 1] as const) {
    for (const slot of patchSlots) {
      const patchGeo = trackGeo(
        new THREE.CylinderGeometry(0.320, 0.320, slot.len, 14, 1, true, Math.PI - 0.68, 1.36),
      );
      patchGeo.rotateX(Math.PI / 2);
      const patch = new THREE.Mesh(patchGeo, blackRubberMat);
      patch.position.set(side * slot.xOff, slot.y, slot.z);
      patch.rotation.y = side * -slot.yaw;
      patch.rotation.z = side * -0.14;
      grp.add(patch);
    }

    // Aft black grab handle near stern cone + forward black handle
    const aftHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.05, 0.24)), blackRubberMat);
    aftHandle.position.set(side * 0.85, 0.69, 2.02);
    const fwdHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.05, 0.20)), blackRubberMat);
    fwdHandle.position.set(side * 0.66, 0.78, -1.52);
    fwdHandle.rotation.y = side * -0.34;
    grp.add(aftHandle, fwdHandle);

    // Outer black grab-line rope along midship sponson
    const rope = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 2.35, 6)), blackRubberMat);
    rope.rotation.x = Math.PI / 2;
    rope.position.set(side * 1.13, 0.54, 0.32);
    grp.add(rope);

    // Cleanly positioned light-grey "HUMBER" lettering on upper-outer aft quarter tube above the rubbing strake
    const decalPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.86, 0.20)), letteringMat);
    decalPlane.position.set(side * 1.115, 0.53, 1.62);
    decalPlane.rotation.y = side * (Math.PI / 2);
    decalPlane.rotation.x = 0;
    decalPlane.rotation.z = 0;
    // Slight tilt to hug the upper curve of the sponson cleanly above the black strake
    decalPlane.rotateX(-0.36);
    grp.add(decalPlane);
  }

  // Heavy black bow cleat / fairlead nose pad
  const bowPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.14, 0.34)), blackRubberMat);
  bowPad.position.set(0, 0.88, -2.38);
  bowPad.rotation.x = 0.28;
  grp.add(bowPad);

  // 4. Matte Charcoal Non-Slip Inner Deck & Deep-V Hull Core
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-0.74, 2.08);
  deckShape.lineTo(-0.76, -0.35);
  deckShape.quadraticCurveTo(-0.56, -1.72, 0.0, -2.26);
  deckShape.quadraticCurveTo(0.56, -1.72, 0.76, -0.35);
  deckShape.lineTo(0.74, 2.08);
  deckShape.closePath();

  const deckGeo = trackGeo(new THREE.ExtrudeGeometry(deckShape, { depth: 0.12, bevelEnabled: false }));
  deckGeo.rotateX(Math.PI / 2);
  const deckMesh = new THREE.Mesh(deckGeo, deckCharcoalMat);
  deckMesh.position.set(0, 0.26, 0);
  deckMesh.receiveShadow = true;
  grp.add(deckMesh);

  // Deep-V lower hull beneath the deck
  const lowerHullGeo = trackGeo(new THREE.BoxGeometry(1.32, 0.34, 4.15));
  const lowerHull = new THREE.Mesh(lowerHullGeo, hullDeepVMat);
  lowerHull.position.set(0, 0.04, 0.05);
  grp.add(lowerHull);

  // Transom bulkhead (black reinforced transom)
  const transom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 0.62, 0.12)), blackRubberMat);
  transom.position.set(0, 0.44, 2.06);
  grp.add(transom);

  // 5. Black Forward Helm Console + Curved Windscreen + Stainless Grab Hoop + 5-Spoke Wheel
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(0, 0.26, -0.78);

  const consoleBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.84, 0.66)), consoleBlackMat);
  consoleBase.position.set(0, 0.42, 0);
  consoleBase.castShadow = true;
  consoleGroup.add(consoleBase);

  // Angled upper dashboard hood
  const dashHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.60, 0.24, 0.46)), consoleBlackMat);
  dashHood.position.set(0, 0.90, -0.06);
  dashHood.rotation.x = 0.22;
  consoleGroup.add(dashHood);

  // Marine compass dome on top of console + twin white instrument dials
  const compassDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.062, 10, 8)), blackRubberMat);
  compassDome.position.set(-0.12, 1.05, -0.14);
  consoleGroup.add(compassDome);

  for (const gx of [-0.17, -0.05]) {
    const dial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.016, 12)), gaugeFaceMat);
    dial.rotation.x = Math.PI / 2 + 0.24;
    dial.position.set(gx, 0.88, 0.20);
    consoleGroup.add(dial);
  }

  // Clear curved acrylic windscreen + stainless wraparound grab rail hoop
  const screenMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.36, 0.03)), glassMat);
  screenMesh.position.set(0, 1.16, -0.22);
  screenMesh.rotation.x = -0.34;
  consoleGroup.add(screenMesh);

  const consoleHoop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.28, 0.018, 8, 18, Math.PI)), stainlessMat);
  consoleHoop.position.set(0, 1.02, -0.14);
  consoleHoop.rotation.x = -0.25;
  consoleGroup.add(consoleHoop);

  // Stainless 5-spoke steering wheel angled cleanly toward driver's hands
  const wheelMesh = new THREE.Group();
  wheelMesh.position.set(-0.08, 0.92, 0.33);
  wheelMesh.rotation.x = 0.42;

  const wheelRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.165, 0.018, 8, 20)), blackRubberMat);
  const wheelHub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 10)), stainlessMat);
  wheelHub.rotation.x = Math.PI / 2;
  wheelMesh.add(wheelRim, wheelHub);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6)), stainlessMat);
    spoke.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0);
    spoke.rotation.z = a - Math.PI / 2;
    wheelMesh.add(spoke);
  }
  consoleGroup.add(wheelMesh);

  // Side throttle lever on starboard side of console right under driver's right hand
  const throttleStick = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.19, 6)), stainlessMat);
  throttleStick.position.set(0.32, 0.90, 0.26);
  throttleStick.rotation.x = -0.32;
  const throttleKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.030, 8, 8)), blackRubberMat);
  throttleKnob.position.set(0.32, 0.98, 0.22);
  consoleGroup.add(throttleStick, throttleKnob);

  grp.add(consoleGroup);

  // 6. Twin Inline Black Padded Jockey Seats + Stainless Backrest Hoops (signature Humber layout!)
  const jockeyBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.56, 1.48)), consoleBlackMat);
  jockeyBase.position.set(0, 0.54, 0.34);
  jockeyBase.castShadow = true;
  grp.add(jockeyBase);

  for (const seatZ of [-0.04, 0.68]) {
    // Contoured charcoal vinyl saddle cushion
    const cushion = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.15, 0.30, 6, 10)), seatVinylMat);
    cushion.rotation.x = Math.PI / 2;
    cushion.scale.set(1.02, 0.72, 1.0);
    cushion.position.set(0, 0.85, seatZ);
    grp.add(cushion);

    // Padded lumbar backrest + stainless tubular grab hoop
    const backrestPad = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.075, 0.22, 6, 10)), seatVinylMat);
    backrestPad.rotation.z = Math.PI / 2;
    backrestPad.position.set(0, 1.15, seatZ + 0.34);
    grp.add(backrestPad);

    const hoop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.21, 0.019, 8, 18, Math.PI)), stainlessMat);
    hoop.position.set(0, 1.05, seatZ + 0.36);
    grp.add(hoop);

    for (const sx of [-0.21, 0.21]) {
      const legPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.82, 8)), stainlessMat);
      legPost.position.set(sx, 0.66, seatZ + 0.36);
      grp.add(legPost);
    }
  }

  // 7. Sleek Sculpted Glossy Black 60hp Outboard Motor on Transom (Suzuki 60 profile!)
  const motorGroup = new THREE.Group();
  motorGroup.position.set(0, 0.56, 2.26);
  motorGroup.rotation.x = 0.16;

  // Rounded aerodynamic piano-black cowling (no boxy cube!)
  const cowlingMain = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.20, 0.30, 10, 16)), outboardGlossMat);
  cowlingMain.scale.set(0.92, 1.05, 1.38);
  cowlingMain.position.set(0, 0.38, 0.18);
  cowlingMain.castShadow = true;
  motorGroup.add(cowlingMain);

  // Side-only glossy "60" cowling badges (one on port side, one on starboard side)
  for (const side of [-1, 1] as const) {
    const sideBadge = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.42, 0.36)), outboardDecalMat);
    sideBadge.position.set(side * 0.188, 0.38, 0.18);
    sideBadge.rotation.y = side * (Math.PI / 2);
    motorGroup.add(sideBadge);
  }

  // Mid-leg shaft, cavitation plate & skeg
  const legShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.68, 0.24)), outboardDarkMat);
  legShaft.position.set(0, -0.22, 0.14);
  const cavPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.03, 0.34)), outboardDarkMat);
  cavPlate.position.set(0, -0.44, 0.18);
  const gearcase = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.072, 0.26, 6, 8)), outboardDarkMat);
  gearcase.rotation.x = Math.PI / 2;
  gearcase.position.set(0, -0.56, 0.18);
  motorGroup.add(legShaft, cavPlate, gearcase);

  // 3-blade black propeller
  const propMesh = new THREE.Group();
  propMesh.position.set(0, -0.56, 0.36);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.14, 0.015)), outboardDarkMat);
    blade.position.set(Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0);
    blade.rotation.z = a - Math.PI / 2;
    blade.rotation.y = 0.35;
    propMesh.add(blade);
  }
  motorGroup.add(propMesh);
  grp.add(motorGroup);

  // 8. Place our Seasoned Safety Helm Character right at the forward jockey seat gripping the wheel!
  const { root: driverRoot, headGroup: driverHead } = buildSafetyHelmDriver(disposables);
  driverRoot.position.set(0, 0.26, -0.02);
  grp.add(driverRoot);

  return {
    group: grp,
    driverHead,
    wheelMesh,
    propMesh,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
