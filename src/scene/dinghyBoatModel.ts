/**
 * @file dinghyBoatModel.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Building a 4.2m racing dinghy from scratch taught me triangle winding order (counter-clockwise
 * outward!) and how to deform a grid of BufferGeometry vertices every frame so you can actually
 * see outhaul flatten the foot and vang pull leech twist out of the sail!
 */

import * as THREE from 'three';
import { BoatState, DINGHY_RIG_SPECS, DinghyRigClass, SailorGender, SailorSetup } from '../sim/dinghyTypes';
import { clamp } from '../sim/dinghyPhysics';
import { createDeckTexture, createSailTexture } from './textures';
import { SailorModel } from './sailorModel';

const SAIL_U_SEGS = 12; // chordwise (luff -> leech)
const SAIL_V_SEGS = 18; // spanwise (foot -> head)

/**
 * Builds a realistic lofted fiberglass 4.2m dinghy hull BufferGeometry (4.23m LOA, 1.37m beam).
 */
function buildDinghyHullGeometry(): THREE.BufferGeometry {
  const stations: Array<{ z: number; halfBeam: number; keelY: number; chineY: number; deckY: number; gunwaleBeam: number }> = [
    { z: -2.12, halfBeam: 0.015, keelY: 0.04, chineY: 0.12, deckY: 0.34, gunwaleBeam: 0.02 },
    { z: -1.75, halfBeam: 0.24, keelY: -0.07, chineY: 0.08, deckY: 0.35, gunwaleBeam: 0.29 },
    { z: -1.20, halfBeam: 0.45, keelY: -0.12, chineY: 0.04, deckY: 0.36, gunwaleBeam: 0.51 },
    { z: -0.50, halfBeam: 0.60, keelY: -0.14, chineY: 0.02, deckY: 0.35, gunwaleBeam: 0.66 },
    { z: 0.20, halfBeam: 0.64, keelY: -0.12, chineY: 0.02, deckY: 0.33, gunwaleBeam: 0.69 },
    { z: 0.95, halfBeam: 0.59, keelY: -0.07, chineY: 0.03, deckY: 0.31, gunwaleBeam: 0.63 },
    { z: 1.60, halfBeam: 0.51, keelY: -0.02, chineY: 0.05, deckY: 0.29, gunwaleBeam: 0.54 },
    { z: 2.11, halfBeam: 0.43, keelY: 0.02, chineY: 0.07, deckY: 0.27, gunwaleBeam: 0.45 },
  ];

  const profilePoints = 9;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const vCoord = s / (stations.length - 1);
    const pts: Array<[number, number]> = [
      [-st.gunwaleBeam, st.deckY],
      [-st.halfBeam, st.chineY + 0.06],
      [-st.halfBeam * 0.72, st.keelY + 0.03],
      [0, st.keelY],
      [st.halfBeam * 0.72, st.keelY + 0.03],
      [st.halfBeam, st.chineY + 0.06],
      [st.gunwaleBeam, st.deckY],
      [st.gunwaleBeam * 0.45, st.deckY + 0.035],
      [-st.gunwaleBeam * 0.45, st.deckY + 0.035],
    ];

    for (let p = 0; p < profilePoints; p++) {
      positions.push(pts[p][0], pts[p][1], st.z);
      uvs.push(p / (profilePoints - 1), vCoord);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const rowA = s * profilePoints;
    const rowB = (s + 1) * profilePoints;
    for (let p = 0; p < profilePoints; p++) {
      const pNext = (p + 1) % profilePoints;
      const a = rowA + p;
      const b = rowB + p;
      const c = rowB + pNext;
      const d = rowA + pNext;
      indices.push(a, c, b, a, d, c);
    }
  }

  const bowCenterIdx = positions.length / 3;
  const firstSt = stations[0];
  positions.push(0, (firstSt.keelY + firstSt.deckY) * 0.5, firstSt.z - 0.04);
  uvs.push(0.5, 0);
  for (let p = 0; p < profilePoints; p++) {
    const pNext = (p + 1) % profilePoints;
    indices.push(bowCenterIdx, p, pNext);
  }

  const lastRow = (stations.length - 1) * profilePoints;
  const transomCenterIdx = positions.length / 3;
  const lastSt = stations[stations.length - 1];
  positions.push(0, (lastSt.keelY + lastSt.deckY) * 0.5, lastSt.z);
  uvs.push(0.5, 1);
  for (let p = 0; p < profilePoints; p++) {
    const pNext = (p + 1) % profilePoints;
    indices.push(transomCenterIdx, lastRow + pNext, lastRow + p);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Composite 3D 4.2m Olympic Dinghy with bending mast, deformable sail mesh,
 * animated centreboard, rudder & tiller, masthead burgee, wool telltales, and articulated sailor.
 */
export class DinghyBoatModel {
  public readonly root: THREE.Group;
  public readonly sailor: SailorModel;

  private readonly hullGroup: THREE.Group;
  private readonly centreboardMesh: THREE.Mesh;
  private readonly rudderPivot: THREE.Group;
  private readonly tillerExtension: THREE.Mesh;
  private readonly tillerGrip: THREE.Mesh;
  private readonly boomPivot: THREE.Group;
  private readonly boomTube: THREE.Mesh;
  private readonly boomMidBlock: THREE.Mesh;
  private readonly boomEndBlock: THREE.Mesh;
  private readonly travellerBlockGroup: THREE.Group;
  private readonly vangLineMesh: THREE.Mesh;
  private readonly sheetCockpitToBoomMesh: THREE.Mesh;
  private readonly sheetAlongBoomMesh: THREE.Mesh;
  private readonly sheetBoomDownMesh: THREE.Mesh;
  private readonly sheetBoomUpMesh: THREE.Mesh;
  private readonly sheetHandTailMesh: THREE.Mesh;
  private readonly travLinePortMesh: THREE.Mesh;
  private readonly travLineStbdMesh: THREE.Mesh;
  private readonly bridleCleatLegMesh: THREE.Mesh;
  private readonly bridlePortLegMesh: THREE.Mesh;
  private readonly bridleStbdLegMesh: THREE.Mesh;
  private readonly mastSegments: THREE.Mesh[] = [];
  private readonly burgeePivot: THREE.Group;
  private readonly bowWindVaneMount: THREE.Group;
  private readonly bowWindVanePivot: THREE.Group;
  private readonly sailMesh: THREE.Mesh;
  private readonly sailGeometry: THREE.BufferGeometry;
  private readonly sailMaterial: THREE.MeshStandardMaterial;
  private readonly telltaleWindward: THREE.Mesh;
  private readonly telltaleLeeward: THREE.Mesh;

  private currentRigClass: DinghyRigClass;
  private readonly maxAnisotropy: number;
  private readonly sailNumber: string;
  private readonly hullAccentOverride?: string;
  private readonly sailTextures: Partial<Record<DinghyRigClass, THREE.CanvasTexture>> = {};
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    initialRigClass: DinghyRigClass,
    maxAnisotropy: number,
    options?: { sailNumber?: string; pfdColorHex?: string; hullAccentHex?: string; gender?: SailorGender },
  ) {
    this.currentRigClass = initialRigClass;
    this.maxAnisotropy = maxAnisotropy;
    this.sailNumber = options?.sailNumber ?? '224109';
    this.hullAccentOverride = options?.hullAccentHex;

    this.root = new THREE.Group();
    this.root.name = 'OlympicDinghyRoot';
    this.root.rotation.order = 'YXZ';

    this.hullGroup = new THREE.Group();
    this.root.add(this.hullGroup);

    const deckTex = createDeckTexture(maxAnisotropy);
    // Light dove-grey fiberglass gelcoat across all player and fleet hulls
    const hullMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbe1e7,
      map: deckTex,
      roughness: 0.28,
      metalness: 0.03,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.55,
      side: THREE.DoubleSide,
    });
    const cockpitWellMat = new THREE.MeshStandardMaterial({
      color: 0xb7c0c8,
      roughness: 0.66,
      metalness: 0.02,
    });
    const trimAccentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(options?.hullAccentHex ?? '#1e2e3f'),
      roughness: 0.36,
      metalness: 0.18,
    });
    const anodizedAluMat = new THREE.MeshStandardMaterial({
      color: 0x2a3441,
      roughness: 0.32,
      metalness: 0.82,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.35,
    });
    const foilMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4dbe1,
      roughness: 0.2,
      metalness: 0.04,
      clearcoat: 0.85,
    });
    const hikingStrapMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.92,
      metalness: 0.0,
    });
    const lineVangMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 });
    const lineSheetMat = new THREE.MeshStandardMaterial({ color: 0x161c24, roughness: 0.76, metalness: 0.04 });
    const lineTravMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.74, metalness: 0.06 });
    const sheaveSteelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.78 });
    const burgeeMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    this.disposables.push(
      deckTex,
      hullMat,
      cockpitWellMat,
      trimAccentMat,
      anodizedAluMat,
      carbonMat,
      foilMat,
      hikingStrapMat,
      lineVangMat,
      lineSheetMat,
      lineTravMat,
      sheaveSteelMat,
      burgeeMat,
    );

    const hullGeo = buildDinghyHullGeometry();
    const hullMesh = new THREE.Mesh(hullGeo, hullMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    this.hullGroup.add(hullMesh);
    this.disposables.push(hullGeo);

    // Cockpit Well Floor & Coaming
    const cockpitGeo = new THREE.BoxGeometry(0.76, 0.06, 1.38);
    const cockpitMesh = new THREE.Mesh(cockpitGeo, cockpitWellMat);
    cockpitMesh.position.set(0, 0.365, 0.64);
    cockpitMesh.receiveShadow = true;
    this.hullGroup.add(cockpitMesh);

    const gunwaleRailGeo = new THREE.BoxGeometry(0.055, 0.045, 1.48);
    const portRail = new THREE.Mesh(gunwaleRailGeo, trimAccentMat);
    portRail.position.set(-0.42, 0.39, 0.64);
    portRail.receiveShadow = true;
    const stbdRail = new THREE.Mesh(gunwaleRailGeo, trimAccentMat);
    stbdRail.position.set(0.42, 0.39, 0.64);
    stbdRail.receiveShadow = true;
    this.hullGroup.add(portRail, stbdRail);
    this.disposables.push(cockpitGeo, gunwaleRailGeo);

    // Padded Hiking Strap
    const strapGeo = new THREE.BoxGeometry(0.08, 0.025, 1.16);
    const strapMesh = new THREE.Mesh(strapGeo, hikingStrapMat);
    strapMesh.position.set(0, 0.415, 0.64);
    this.hullGroup.add(strapMesh);
    this.disposables.push(strapGeo);

    // Mast-Step Vang / Control Cleat Block & Aft-Deck Transom Bridle Hardware
    const cleatBlockGeo = new THREE.BoxGeometry(0.32, 0.055, 0.14);
    const cleatBlock = new THREE.Mesh(cleatBlockGeo, carbonMat);
    cleatBlock.position.set(0, 0.395, -0.32);
    this.hullGroup.add(cleatBlock);

    const padEyeGeo = new THREE.BoxGeometry(0.036, 0.024, 0.044);
    const portPadEye = new THREE.Mesh(padEyeGeo, anodizedAluMat);
    portPadEye.position.set(-0.41, 0.296, 1.97);
    const stbdPadEye = new THREE.Mesh(padEyeGeo, anodizedAluMat);
    stbdPadEye.position.set(0.41, 0.296, 1.97);
    const fwdTravCleatGeo = new THREE.BoxGeometry(0.044, 0.026, 0.068);
    const fwdTravCleat = new THREE.Mesh(fwdTravCleatGeo, carbonMat);
    fwdTravCleat.position.set(0, 0.334, 1.40);
    this.hullGroup.add(portPadEye, stbdPadEye, fwdTravCleat);
    this.disposables.push(cleatBlockGeo, padEyeGeo, fwdTravCleatGeo);

    // Centreboard Trunk & Animated Foil
    const trunkGeo = new THREE.BoxGeometry(0.09, 0.06, 0.56);
    const trunkMesh = new THREE.Mesh(trunkGeo, trimAccentMat);
    trunkMesh.position.set(0, 0.39, -0.15);
    this.hullGroup.add(trunkMesh);

    const boardShape = new THREE.Shape();
    boardShape.moveTo(-0.17, 0);
    boardShape.lineTo(0.15, 0);
    boardShape.lineTo(0.12, -1.02);
    boardShape.quadraticCurveTo(0, -1.12, -0.14, -1.02);
    boardShape.closePath();
    const boardGeo = new THREE.ExtrudeGeometry(boardShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 2,
    });
    boardGeo.rotateY(Math.PI / 2);
    boardGeo.translate(-0.016, 0, 0);
    this.centreboardMesh = new THREE.Mesh(boardGeo, foilMat);
    this.centreboardMesh.position.set(0, 0.32, -0.15);
    this.centreboardMesh.castShadow = true;
    this.hullGroup.add(this.centreboardMesh);
    this.disposables.push(trunkGeo, boardGeo);

    // Rudder Assembly + Tiller + Tiller Extension
    this.rudderPivot = new THREE.Group();
    this.rudderPivot.position.set(0, 0.24, 2.13);
    this.hullGroup.add(this.rudderPivot);

    const rudderStockGeo = new THREE.BoxGeometry(0.06, 0.36, 0.14);
    const rudderStock = new THREE.Mesh(rudderStockGeo, anodizedAluMat);
    rudderStock.position.set(0, 0.02, 0.05);
    this.rudderPivot.add(rudderStock);

    const rudderBladeGeo = new THREE.BoxGeometry(0.028, 0.88, 0.24);
    const rudderBlade = new THREE.Mesh(rudderBladeGeo, foilMat);
    rudderBlade.position.set(0, -0.44, 0.10);
    rudderBlade.castShadow = true;
    this.rudderPivot.add(rudderBlade);

    const tillerGeo = new THREE.CylinderGeometry(0.018, 0.022, 1.05, 10);
    tillerGeo.rotateX(Math.PI / 2);
    const tillerMesh = new THREE.Mesh(tillerGeo, carbonMat);
    tillerMesh.position.set(0, 0.19, -0.50);
    this.rudderPivot.add(tillerMesh);

    const extGeo = new THREE.CylinderGeometry(0.010, 0.012, 1, 8);
    extGeo.translate(0, 0.5, 0);
    this.tillerExtension = new THREE.Mesh(extGeo, carbonMat);
    this.tillerExtension.castShadow = true;
    this.hullGroup.add(this.tillerExtension);

    const gripGeo = new THREE.CylinderGeometry(0.015, 0.014, 0.22, 8);
    gripGeo.translate(0, 0.88, 0);
    this.tillerGrip = new THREE.Mesh(gripGeo, hikingStrapMat);
    this.tillerExtension.add(this.tillerGrip);

    this.disposables.push(rudderStockGeo, rudderBladeGeo, tillerGeo, extGeo, gripGeo);

    // Segmented Bending Mast
    const mastBaseZ = -1.24;
    const mastSegCount = 6;
    const mastSegGeo = new THREE.CylinderGeometry(0.024, 0.028, 1, 12);
    mastSegGeo.translate(0, 0.5, 0);
    this.disposables.push(mastSegGeo);

    for (let i = 0; i < mastSegCount; i++) {
      const seg = new THREE.Mesh(mastSegGeo, i < 3 ? anodizedAluMat : carbonMat);
      seg.position.set(0, 0.28, mastBaseZ);
      seg.castShadow = true;
      this.hullGroup.add(seg);
      this.mastSegments.push(seg);
    }

    // Masthead Wind Vane / Burgee
    this.burgeePivot = new THREE.Group();
    const burgeeGeo = new THREE.ConeGeometry(0.045, 0.42, 4);
    burgeeGeo.rotateX(-Math.PI / 2);
    burgeeGeo.translate(0, 0, 0.21);
    const burgeeMesh = new THREE.Mesh(burgeeGeo, burgeeMat);
    this.burgeePivot.add(burgeeMesh);
    this.hullGroup.add(this.burgeePivot);
    this.disposables.push(burgeeGeo);

    // Forward Lower-Mast Wind Indicator (mounted cleanly in front of boom gooseneck)
    this.bowWindVaneMount = new THREE.Group();
    this.bowWindVaneMount.position.set(0, 0.94, mastBaseZ);
    this.hullGroup.add(this.bowWindVaneMount);

    const clampGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.06, 12);
    const clampMesh = new THREE.Mesh(clampGeo, carbonMat);
    this.bowWindVaneMount.add(clampMesh);

    const armGeo = new THREE.CylinderGeometry(0.008, 0.01, 0.44, 8);
    armGeo.rotateX(Math.PI / 2);
    armGeo.translate(0, 0.04, -0.22);
    const armMesh = new THREE.Mesh(armGeo, anodizedAluMat);
    this.bowWindVaneMount.add(armMesh);

    const spindleGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.14, 8);
    const spindleMesh = new THREE.Mesh(spindleGeo, anodizedAluMat);
    spindleMesh.position.set(0, 0.11, -0.44);
    this.bowWindVaneMount.add(spindleMesh);

    const refTabMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
    const refTabGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.18, 6);
    refTabGeo.rotateX(Math.PI / 2);
    refTabGeo.translate(0, 0, 0.09);
    const refTabPort = new THREE.Mesh(refTabGeo, refTabMat);
    refTabPort.position.set(0, 0.15, -0.44);
    refTabPort.rotation.y = -0.66;
    const refTabStbd = new THREE.Mesh(refTabGeo, refTabMat);
    refTabStbd.position.set(0, 0.15, -0.44);
    refTabStbd.rotation.y = 0.66;
    this.bowWindVaneMount.add(refTabPort, refTabStbd);

    this.bowWindVanePivot = new THREE.Group();
    this.bowWindVanePivot.position.set(0, 0.18, -0.44);
    this.bowWindVaneMount.add(this.bowWindVanePivot);

    const vaneRodGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.34, 8);
    vaneRodGeo.rotateX(Math.PI / 2);
    const vaneRod = new THREE.Mesh(vaneRodGeo, burgeeMat);
    this.bowWindVanePivot.add(vaneRod);

    const vaneHeadGeo = new THREE.ConeGeometry(0.026, 0.085, 6);
    vaneHeadGeo.rotateX(-Math.PI / 2);
    vaneHeadGeo.translate(0, 0, -0.19);
    const vaneHead = new THREE.Mesh(vaneHeadGeo, burgeeMat);
    this.bowWindVanePivot.add(vaneHead);

    const vaneTailGeo = new THREE.BoxGeometry(0.006, 0.068, 0.13);
    vaneTailGeo.translate(0, 0.014, 0.13);
    const vaneTail = new THREE.Mesh(vaneTailGeo, burgeeMat);
    this.bowWindVanePivot.add(vaneTail);

    this.disposables.push(clampGeo, armGeo, spindleGeo, refTabMat, refTabGeo, vaneRodGeo, vaneHeadGeo, vaneTailGeo);

    // Boom + Vang + Mainsheet Lines
    this.boomPivot = new THREE.Group();
    this.boomPivot.position.set(0, 0.92, mastBaseZ);
    this.hullGroup.add(this.boomPivot);

    const boomGeo = new THREE.CylinderGeometry(0.026, 0.026, 1, 10);
    boomGeo.rotateX(Math.PI / 2);
    boomGeo.translate(0, 0, 0.5);
    this.boomTube = new THREE.Mesh(boomGeo, anodizedAluMat);
    this.boomTube.castShadow = true;
    this.boomPivot.add(this.boomTube);

    // Anodized pulley blocks on centre-boom, aft-boom (sheave + becket), cockpit swivel ratchet & sliding double traveller
    const blockGeo = new THREE.BoxGeometry(0.034, 0.042, 0.048);
    const endBlockGeo = new THREE.BoxGeometry(0.036, 0.046, 0.072);
    this.boomMidBlock = new THREE.Mesh(blockGeo, carbonMat);
    this.boomPivot.add(this.boomMidBlock);
    this.boomEndBlock = new THREE.Mesh(endBlockGeo, carbonMat);
    this.boomPivot.add(this.boomEndBlock);

    this.travellerBlockGroup = new THREE.Group();
    const travCheekGeo = new THREE.BoxGeometry(0.034, 0.068, 0.044);
    const travCheekMesh = new THREE.Mesh(travCheekGeo, carbonMat);
    const travSheaveGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.022, 10);
    travSheaveGeo.rotateZ(Math.PI / 2);
    const travLowerSheave = new THREE.Mesh(travSheaveGeo, sheaveSteelMat);
    travLowerSheave.position.set(0, -0.017, 0);
    const travUpperSheave = new THREE.Mesh(travSheaveGeo, sheaveSteelMat);
    travUpperSheave.position.set(0, 0.017, 0);
    this.travellerBlockGroup.add(travCheekMesh, travLowerSheave, travUpperSheave);
    this.travellerBlockGroup.position.set(0, 0.355, 1.90);
    this.hullGroup.add(this.travellerBlockGroup);

    const ratchetGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.06, 10);
    const cockpitRatchet = new THREE.Mesh(ratchetGeo, carbonMat);
    cockpitRatchet.position.set(0, 0.395, 0.32);
    this.hullGroup.add(cockpitRatchet);

    const lineGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 1, 6);
    lineGeo.translate(0, 0.5, 0);
    this.vangLineMesh = new THREE.Mesh(lineGeo, lineVangMat);
    this.hullGroup.add(this.vangLineMesh);

    const sheetGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 1, 6);
    sheetGeo.translate(0, 0.5, 0);
    this.sheetCockpitToBoomMesh = new THREE.Mesh(sheetGeo, lineSheetMat);
    this.sheetAlongBoomMesh = new THREE.Mesh(sheetGeo, lineSheetMat);
    this.sheetBoomDownMesh = new THREE.Mesh(sheetGeo, lineSheetMat);
    this.sheetBoomUpMesh = new THREE.Mesh(sheetGeo, lineSheetMat);
    this.sheetHandTailMesh = new THREE.Mesh(sheetGeo, lineSheetMat);

    const travLineGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 6);
    travLineGeo.translate(0, 0.5, 0);
    this.travLinePortMesh = new THREE.Mesh(travLineGeo, lineTravMat);
    this.travLineStbdMesh = new THREE.Mesh(travLineGeo, lineTravMat);
    this.bridleCleatLegMesh = new THREE.Mesh(travLineGeo, lineTravMat);
    this.bridlePortLegMesh = new THREE.Mesh(travLineGeo, lineTravMat);
    this.bridleStbdLegMesh = new THREE.Mesh(travLineGeo, lineTravMat);

    this.hullGroup.add(
      this.sheetCockpitToBoomMesh,
      this.sheetAlongBoomMesh,
      this.sheetBoomDownMesh,
      this.sheetBoomUpMesh,
      this.sheetHandTailMesh,
      this.travLinePortMesh,
      this.travLineStbdMesh,
      this.bridleCleatLegMesh,
      this.bridlePortLegMesh,
      this.bridleStbdLegMesh,
    );
    this.disposables.push(
      boomGeo,
      blockGeo,
      endBlockGeo,
      travCheekGeo,
      travSheaveGeo,
      ratchetGeo,
      lineGeo,
      sheetGeo,
      travLineGeo,
    );

    // Deformable Sail Mesh
    this.sailGeometry = this.createSailBufferGeometry();
    const initialTex = this.getOrCreateSailTexture(initialRigClass);
    this.sailMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: initialTex,
      roughness: 0.48,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.sailMesh = new THREE.Mesh(this.sailGeometry, this.sailMaterial);
    this.sailMesh.castShadow = true;
    this.sailMesh.receiveShadow = true;
    this.boomPivot.add(this.sailMesh);
    this.disposables.push(this.sailGeometry, this.sailMaterial);

    // Windward & Leeward 3D Wool Telltales
    const telltaleGeo = new THREE.BoxGeometry(0.012, 0.014, 0.24);
    telltaleGeo.translate(0, 0, 0.12);
    const ttWinMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const ttLeeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.telltaleWindward = new THREE.Mesh(telltaleGeo, ttWinMat);
    this.telltaleLeeward = new THREE.Mesh(telltaleGeo, ttLeeMat);
    this.boomPivot.add(this.telltaleWindward, this.telltaleLeeward);
    this.disposables.push(telltaleGeo, ttWinMat, ttLeeMat);

    // Articulated Sailor Figure
    this.sailor = new SailorModel(options?.pfdColorHex ?? '#c92522', options?.gender ?? 'female');
    this.hullGroup.add(this.sailor.root);
  }

  private getOrCreateSailTexture(rigClass: DinghyRigClass): THREE.CanvasTexture {
    if (!this.sailTextures[rigClass]) {
      const tex = createSailTexture(
        rigClass,
        this.maxAnisotropy,
        this.sailNumber,
        this.hullAccentOverride,
      );
      this.sailTextures[rigClass] = tex;
      this.disposables.push(tex);
    }
    return this.sailTextures[rigClass]!;
  }

  private createSailBufferGeometry(): THREE.BufferGeometry {
    const vertCount = (SAIL_U_SEGS + 1) * (SAIL_V_SEGS + 1);
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    let ptr = 0;
    for (let iv = 0; iv <= SAIL_V_SEGS; iv++) {
      const v = iv / SAIL_V_SEGS;
      for (let iu = 0; iu <= SAIL_U_SEGS; iu++) {
        const u = iu / SAIL_U_SEGS;
        uvs[ptr * 2] = 1 - u;
        uvs[ptr * 2 + 1] = v;
        ptr++;
      }
    }

    for (let iv = 0; iv < SAIL_V_SEGS; iv++) {
      for (let iu = 0; iu < SAIL_U_SEGS; iu++) {
        const a = iv * (SAIL_U_SEGS + 1) + iu;
        const b = a + 1;
        const c = a + (SAIL_U_SEGS + 1);
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private readonly _vStart = new THREE.Vector3();
  private readonly _vEnd = new THREE.Vector3();
  private readonly _vDir = new THREE.Vector3();
  private readonly _upVec = new THREE.Vector3(0, 1, 0);

  private positionLineBetween(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    this._vDir.subVectors(b, a);
    const len = this._vDir.length();
    if (len < 0.001) return;
    mesh.position.copy(a);
    mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(this._upVec, this._vDir.divideScalar(len));
  }

  public update(state: BoatState, setup: SailorSetup, waveHeightY: number, elapsedSec: number): void {
    const rig = DINGHY_RIG_SPECS[setup.rigClass];

    if (this.currentRigClass !== setup.rigClass) {
      this.currentRigClass = setup.rigClass;
      this.sailMaterial.map = this.getOrCreateSailTexture(setup.rigClass);
      this.sailMaterial.needsUpdate = true;
    }

    const sinkOffset = ((setup.weightKg - 72) / 50) * 0.035;
    const planingLift = state.isPlaning ? 0.075 : 0;
    this.root.position.set(state.x, waveHeightY - sinkOffset + planingLift, state.z);
    this.root.rotation.set(state.pitchAngle, -state.heading, -state.heelAngle);

    const boardLift = (1 - state.controls.centreboard) * 0.78;
    this.centreboardMesh.position.y = 0.30 + boardLift;

    // Update articulated sailor first so tiller extension & mainsheet tail track exact hand positions
    this.sailor.update(state, setup);

    const rudderYaw = state.rudderAngle * 0.85;
    this.rudderPivot.rotation.y = rudderYaw;
    const tillerTipX = -1.00 * Math.sin(rudderYaw);
    const tillerTipY = 0.43;
    const tillerTipZ = 2.13 - 1.00 * Math.cos(rudderYaw);
    this._vStart.set(tillerTipX, tillerTipY, tillerTipZ);
    this.positionLineBetween(this.tillerExtension, this._vStart, this.sailor.aftHandLocal);

    const mastBaseY = 0.28;
    const mastBaseZ = -1.24;
    const segLen = rig.mastHeightM / this.mastSegments.length;
    const bendAmt = state.mastBend * 0.42;
    let curY = mastBaseY;
    let curZ = mastBaseZ;
    for (let i = 0; i < this.mastSegments.length; i++) {
      const t0 = i / this.mastSegments.length;
      const t1 = (i + 1) / this.mastSegments.length;
      const z0 = mastBaseZ + Math.pow(t0, 2.0) * bendAmt;
      const z1 = mastBaseZ + Math.pow(t1, 2.0) * bendAmt;
      const dz = z1 - z0;
      const tilt = Math.atan2(dz, segLen);
      const seg = this.mastSegments[i];
      seg.position.set(0, curY, curZ);
      seg.scale.set(1 - t0 * 0.35, Math.hypot(segLen, dz), 1 - t0 * 0.35);
      seg.rotation.set(tilt, 0, 0);
      curY += segLen;
      curZ = z1;
    }

    const awaRad = (state.awaDeg * Math.PI) / 180;
    this.burgeePivot.position.set(0, curY + 0.08, curZ);
    this.burgeePivot.rotation.y = -awaRad;
    this.bowWindVanePivot.rotation.y = -awaRad;

    this.boomPivot.rotation.y = state.boomAngle;
    this.boomTube.scale.set(1, 1, rig.boomLengthM);

    const vangAttachDist = rig.boomLengthM * 0.34;
    this._vStart.set(0, 0.38, mastBaseZ + 0.05);
    this._vEnd.set(
      Math.sin(state.boomAngle) * vangAttachDist,
      0.90,
      mastBaseZ + Math.cos(state.boomAngle) * vangAttachDist,
    );
    this.positionLineBetween(this.vangLineMesh, this._vStart, this._vEnd);

    // Authentic 2:1 ILCA mainsheet & aft-deck transom traveller triangle:
    // 1) Cockpit ratchet <-> sailor hand
    // 2) Cockpit ratchet -> centre boom block
    // 3) Centre boom block -> aft boom block (forward sheave)
    // 4) Down: aft boom block -> double traveller block (upper sheave)
    // 5) Up:   double traveller block (upper sheave) -> aft boom block becket
    const sheetMidDist = rig.boomLengthM * 0.56;
    const sheetEndDist = rig.boomLengthM * 0.96;
    this.boomMidBlock.position.set(0, -0.028, sheetMidDist);
    this.boomEndBlock.position.set(0, -0.028, sheetEndDist);

    const sinB = Math.sin(state.boomAngle);
    const cosB = Math.cos(state.boomAngle);
    const midBlockX = sinB * sheetMidDist;
    const midBlockY = 0.89;
    const midBlockZ = mastBaseZ + cosB * sheetMidDist;
    const endBlockX = sinB * sheetEndDist;
    const endBlockY = 0.89;
    const endBlockZ = mastBaseZ + cosB * sheetEndDist;

    // 1) Cockpit swivel ratchet -> Sailor sheet hand
    this._vStart.set(0, 0.415, 0.32);
    this.positionLineBetween(this.sheetHandTailMesh, this._vStart, this.sailor.sheetHandLocal);

    // 2) Cockpit swivel ratchet -> Centre boom block
    this._vEnd.set(midBlockX, midBlockY, midBlockZ);
    this.positionLineBetween(this.sheetCockpitToBoomMesh, this._vStart, this._vEnd);

    // 3) Centre boom block -> Aft boom block
    this._vStart.set(midBlockX, midBlockY, midBlockZ);
    this._vEnd.set(endBlockX, endBlockY, endBlockZ);
    this.positionLineBetween(this.sheetAlongBoomMesh, this._vStart, this._vEnd);

    // Sliding double traveller block position on the aft-deck transom bridle:
    // Tight sheet upwind pulls traveller block to the windward corner; eased downwind slides toward leeward.
    const windwardSign = state.awaDeg >= 0 ? 1 : -1;
    const leewardSign = Math.abs(sinB) > 0.04 ? Math.sign(sinB) : -windwardSign;
    const upwindFactor = clamp(1 - (Math.abs(state.twaDeg) - 55) / 50, 0, 1);
    const tightSheet = clamp((state.controls.mainsheet - 0.52) / 0.45, 0, 1);
    const windwardPull = upwindFactor * tightSheet;
    const leewardPull = (1 - tightSheet) * clamp(Math.abs(sinB) * 1.5, 0.2, 1);
    const travX = clamp(windwardSign * windwardPull * 0.31 + leewardSign * leewardPull * 0.30, -0.34, 0.34);
    const travY = 0.355;
    const travZ = 1.90;
    const travLowerY = travY - 0.017;
    const travUpperY = travY + 0.017;

    this.travellerBlockGroup.position.set(travX, travY, travZ);
    this.travellerBlockGroup.rotation.y = state.boomAngle * 0.45;

    // Transom traveller rope spanning corner pad-eyes through lower sheave of double block
    this._vStart.set(-0.41, 0.298, 1.97);
    this._vEnd.set(travX, travLowerY, travZ);
    this.positionLineBetween(this.travLinePortMesh, this._vStart, this._vEnd);

    this._vStart.set(travX, travLowerY, travZ);
    this._vEnd.set(0.41, 0.298, 1.97);
    this.positionLineBetween(this.travLineStbdMesh, this._vStart, this._vEnd);

    // Flat aft-deck bridle triangle from forward aft-deck cleat out to both transom corners (underneath tiller)
    const bridleApexX = travX * 0.16;
    const bridleApexY = 0.335;
    const bridleApexZ = 1.65;
    this._vStart.set(0, 0.338, 1.40);
    this._vEnd.set(bridleApexX, bridleApexY, bridleApexZ);
    this.positionLineBetween(this.bridleCleatLegMesh, this._vStart, this._vEnd);

    this._vStart.set(bridleApexX, bridleApexY, bridleApexZ);
    this._vEnd.set(-0.41, 0.298, 1.97);
    this.positionLineBetween(this.bridlePortLegMesh, this._vStart, this._vEnd);

    this._vEnd.set(0.41, 0.298, 1.97);
    this.positionLineBetween(this.bridleStbdLegMesh, this._vStart, this._vEnd);

    // 4) Down: Aft boom block sheave -> Double traveller block upper sheave
    const parOffX = sinB * 0.022;
    const parOffZ = cosB * 0.022;
    this._vStart.set(endBlockX - parOffX, endBlockY, endBlockZ - parOffZ);
    this._vEnd.set(travX - parOffX, travUpperY, travZ - parOffZ);
    this.positionLineBetween(this.sheetBoomDownMesh, this._vStart, this._vEnd);

    // 5) Up: Double traveller block upper sheave -> Aft boom block becket
    this._vStart.set(travX + parOffX, travUpperY, travZ + parOffZ);
    this._vEnd.set(endBlockX + parOffX, endBlockY, endBlockZ + parOffZ);
    this.positionLineBetween(this.sheetBoomUpMesh, this._vStart, this._vEnd);

    const posAttr = this.sailGeometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const billowSign = state.awaDeg >= 0 ? -1 : 1;
    const luffH = rig.luffLengthM;
    const footL = rig.boomLengthM * 0.96;

    let idx = 0;
    for (let iv = 0; iv <= SAIL_V_SEGS; iv++) {
      const v = iv / SAIL_V_SEGS;
      const chordAtV = footL * Math.pow(1 - v, 0.82) + Math.sin(v * Math.PI) * 0.28 + 0.09;
      const y = 0.04 + v * luffH;
      const mastZShift = Math.pow(v, 2.0) * bendAmt * 0.85;
      const twistAtV = Math.pow(v, 1.55) * state.sailTwist * billowSign;

      for (let iu = 0; iu <= SAIL_U_SEGS; iu++) {
        const u = iu / SAIL_U_SEGS;
        const zChord = u * chordAtV;

        const p = clamp(state.sailDraftPos, 0.25, 0.55);
        const camberShape =
          u < p
            ? Math.sin((u / p) * (Math.PI * 0.5))
            : Math.cos(((u - p) / (1 - p)) * (Math.PI * 0.5));

        const verticalBell = Math.sin(clamp(v * 0.85 + 0.12, 0.08, 0.96) * Math.PI);
        const depth = state.sailCamber * chordAtV * (0.45 + 0.72 * verticalBell);
        let xBillow = billowSign * camberShape * depth;

        xBillow += Math.sin(twistAtV) * zChord;

        if (state.luffing > 0.04) {
          const flutterEnv = Math.sin(u * Math.PI) * (1 - u * 0.45) * Math.sin(v * Math.PI);
          const wave = Math.sin(elapsedSec * 24 - u * 9 + v * 4) * state.luffing * 0.14 * flutterEnv;
          xBillow += wave;
        }

        arr[idx++] = xBillow;
        arr[idx++] = y;
        arr[idx++] = mastZShift + zChord * Math.cos(twistAtV);
      }
    }
    posAttr.needsUpdate = true;
    this.sailGeometry.computeVertexNormals();

    const ttV = 0.42;
    const ttY = 0.04 + ttV * luffH;
    const ttZ = footL * 0.28;
    const ttX = billowSign * state.sailCamber * footL * 0.65;
    this.telltaleWindward.position.set(ttX - billowSign * 0.035, ttY, ttZ);
    this.telltaleLeeward.position.set(ttX + billowSign * 0.035, ttY, ttZ);

    const winJitter = (1 - state.telltaleWindward) * (0.65 + Math.sin(elapsedSec * 19) * 0.45);
    const leeJitter = (1 - state.telltaleLeeward) * (0.65 + Math.cos(elapsedSec * 16) * 0.45);
    this.telltaleWindward.rotation.set(winJitter, 0, 0);
    this.telltaleLeeward.rotation.set(-leeJitter, 0, 0);
  }

  public dispose(): void {
    this.sailor.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
