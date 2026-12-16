/**
 * @file sailorModel.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * My early sailor character had knees clipping straight through the fiberglass deck!
 * Learning 2-bone analytical Inverse Kinematics (cosine law!) let me lock the feet under
 * the hiking strap and keep an upward pole vector so knees always bend cleanly above the gunwale.
 * I also sculpted curly dark-brown hair, a navy-and-slate-grey neoprene wetsuit with grey
 * forearm & calf panels, bare feet/hands, and a high-cut red buoyancy aid with black shoulder
 * straps and front pocket to match a real dinghy sailor's kit!
 */

import * as THREE from 'three';
import { BoatState, SailorGender, SailorSetup } from '../sim/dinghyTypes';
import { clamp } from '../sim/dinghyPhysics';

/**
 * Athletic, sculpted 3D dinghy sailor modeled with navy & slate-grey neoprene wetsuit,
 * high-cut crimson buoyancy aid (padded black shoulder straps, chest pocket & side buckles),
 * selectable female (sleek ponytail + crisp white sun visor) or male hairstyle, bare hands/feet,
 * and exact 2-bone analytical leg & arm IK.
 */
export class SailorModel {
  public readonly root: THREE.Group;
  public readonly aftHandLocal = new THREE.Vector3(0.42, 0.56, 0.88);
  public readonly sheetHandLocal = new THREE.Vector3(0.14, 0.62, 0.54);

  private readonly pelvisGroup: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly maleHairGroup: THREE.Group;
  private readonly femaleHairGroup: THREE.Group;
  private readonly veteranBeardGroup: THREE.Group;
  private readonly ponytailPivot: THREE.Group;
  private readonly eyeAnchor: THREE.Object3D;

  private readonly leftThighMesh: THREE.Group;
  private readonly rightThighMesh: THREE.Group;
  private readonly leftShinMesh: THREE.Group;
  private readonly rightShinMesh: THREE.Group;
  private readonly leftFootMesh: THREE.Group;
  private readonly rightFootMesh: THREE.Group;

  private readonly leftUpperArm: THREE.Group;
  private readonly rightUpperArm: THREE.Group;
  private readonly leftForearm: THREE.Group;
  private readonly rightForearm: THREE.Group;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly _hipL = new THREE.Vector3();
  private readonly _hipR = new THREE.Vector3();
  private readonly _footL = new THREE.Vector3();
  private readonly _footR = new THREE.Vector3();
  private readonly _knee = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _sideVec = new THREE.Vector3();
  private readonly _pole = new THREE.Vector3();
  private readonly _upY = new THREE.Vector3(0, 1, 0);
  private readonly _shoulderW = new THREE.Vector3();
  private readonly _handTarget = new THREE.Vector3();
  private readonly _elbow = new THREE.Vector3();

  constructor(pfdColorHex = '#c92522', initialGender: SailorGender = 'female') {
    this.root = new THREE.Group();
    this.root.name = 'DinghySailor';

    // Neoprene full wetsuit materials (deep marine navy + cool slate-grey flex panels)
    const wetsuitNavyMat = new THREE.MeshStandardMaterial({
      color: 0x1c2c44,
      roughness: 0.76,
      metalness: 0.03,
    });
    const wetsuitKneePadMat = new THREE.MeshStandardMaterial({
      color: 0x162235,
      roughness: 0.86,
      metalness: 0.04,
    });
    const wetsuitGreyPanelMat = new THREE.MeshStandardMaterial({
      color: 0x8d98a5,
      roughness: 0.68,
      metalness: 0.04,
    });
    const pfdMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(pfdColorHex),
      roughness: 0.48,
      metalness: 0.05,
    });
    const pfdRibMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(pfdColorHex).multiplyScalar(0.84),
      roughness: 0.62,
      metalness: 0.04,
    });
    const pfdBlackMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughness: 0.78,
      metalness: 0.08,
    });
    const buckleMat = new THREE.MeshStandardMaterial({
      color: 0x2c323b,
      roughness: 0.42,
      metalness: 0.28,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xdfb292,
      roughness: 0.56,
      metalness: 0.0,
    });
    const hairDarkMat = new THREE.MeshStandardMaterial({
      color: 0x3b271b,
      roughness: 0.92,
      metalness: 0.02,
    });
    const hairWarmMat = new THREE.MeshStandardMaterial({
      color: 0x4f3524,
      roughness: 0.88,
      metalness: 0.02,
    });
    const hairGreyMat = new THREE.MeshStandardMaterial({
      color: 0xb4bcc4,
      roughness: 0.95,
      metalness: 0.02,
    });
    const hairGreyDarkMat = new THREE.MeshStandardMaterial({
      color: 0x8e979f,
      roughness: 0.95,
      metalness: 0.02,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x231b16,
      roughness: 0.25,
      metalness: 0.1,
    });
    const mouthMat = new THREE.MeshStandardMaterial({
      color: 0xbd836c,
      roughness: 0.65,
      metalness: 0.0,
    });

    this.disposables.push(
      wetsuitNavyMat,
      wetsuitKneePadMat,
      wetsuitGreyPanelMat,
      pfdMat,
      pfdRibMat,
      pfdBlackMat,
      buckleMat,
      skinMat,
      hairDarkMat,
      hairWarmMat,
      hairGreyMat,
      hairGreyDarkMat,
      eyeMat,
      mouthMat,
    );

    // 1. Sculpted Pelvis & Hips (navy neoprene)
    this.pelvisGroup = new THREE.Group();
    this.root.add(this.pelvisGroup);

    const pelvisGeo = new THREE.CapsuleGeometry(0.115, 0.13, 8, 16);
    pelvisGeo.rotateZ(Math.PI / 2);
    pelvisGeo.scale(1.0, 0.86, 0.92);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, wetsuitNavyMat);
    pelvisMesh.castShadow = true;
    this.pelvisGroup.add(pelvisMesh);
    this.disposables.push(pelvisGeo);

    // 2. Athletic Torso + Navy Mock-Neck Wetsuit + High-Cut Crimson PFD
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.06, 0);
    this.pelvisGroup.add(this.torsoGroup);

    const torsoProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.124, 0.02),
      new THREE.Vector2(0.116, 0.12),
      new THREE.Vector2(0.146, 0.28),
      new THREE.Vector2(0.166, 0.41),
      new THREE.Vector2(0.140, 0.485),
      new THREE.Vector2(0.062, 0.515),
      new THREE.Vector2(0.0, 0.525),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoProfile, 18);
    torsoGeo.scale(1.12, 1.0, 0.72);
    const torsoMesh = new THREE.Mesh(torsoGeo, wetsuitNavyMat);
    torsoMesh.castShadow = true;
    this.torsoGroup.add(torsoMesh);

    // Subtle cool-grey side-rib wetsuit panels visible under the PFD arms
    const sidePanelGeo = new THREE.CapsuleGeometry(0.042, 0.14, 6, 10);
    const lSidePanel = new THREE.Mesh(sidePanelGeo, wetsuitGreyPanelMat);
    lSidePanel.position.set(-0.148, 0.29, 0.01);
    lSidePanel.scale.set(0.55, 1.0, 0.9);
    const rSidePanel = new THREE.Mesh(sidePanelGeo, wetsuitGreyPanelMat);
    rSidePanel.position.set(0.148, 0.29, 0.01);
    rSidePanel.scale.set(0.55, 1.0, 0.9);
    this.torsoGroup.add(lSidePanel, rSidePanel);

    // Sculpted navy wetsuit shoulders
    const shoulderGeo = new THREE.SphereGeometry(0.072, 12, 10);
    const lShoulder = new THREE.Mesh(shoulderGeo, wetsuitNavyMat);
    lShoulder.position.set(-0.184, 0.415, 0);
    const rShoulder = new THREE.Mesh(shoulderGeo, wetsuitNavyMat);
    rShoulder.position.set(0.184, 0.415, 0);
    this.torsoGroup.add(lShoulder, rShoulder);

    // High-cut red buoyancy aid / PFD (matches sculpted contour of reference vest)
    const pfdShape = new THREE.Shape();
    pfdShape.moveTo(-0.145, 0.14);
    pfdShape.quadraticCurveTo(-0.178, 0.26, -0.156, 0.39);
    pfdShape.lineTo(-0.088, 0.46);
    pfdShape.quadraticCurveTo(0, 0.395, 0.088, 0.46);
    pfdShape.lineTo(0.156, 0.39);
    pfdShape.quadraticCurveTo(0.178, 0.26, 0.145, 0.14);
    pfdShape.quadraticCurveTo(0, 0.115, -0.145, 0.14);
    const pfdGeo = new THREE.ExtrudeGeometry(pfdShape, {
      depth: 0.195,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 4,
    });
    pfdGeo.translate(0, 0.015, -0.098);
    const pfdMesh = new THREE.Mesh(pfdGeo, pfdMat);
    pfdMesh.castShadow = true;
    this.torsoGroup.add(pfdMesh);

    // Ribbed lower crimson hem & black elastic bottom edge of PFD
    const pfdHemGeo = new THREE.TorusGeometry(0.148, 0.018, 8, 22);
    pfdHemGeo.rotateX(Math.PI / 2);
    pfdHemGeo.scale(1.16, 0.9, 0.88);
    const pfdHemMesh = new THREE.Mesh(pfdHemGeo, pfdRibMat);
    pfdHemMesh.position.set(0, 0.155, 0);
    this.torsoGroup.add(pfdHemMesh);

    const pfdTrimEdgeGeo = new THREE.TorusGeometry(0.142, 0.009, 6, 20);
    pfdTrimEdgeGeo.rotateX(Math.PI / 2);
    pfdTrimEdgeGeo.scale(1.15, 1.0, 0.87);
    const pfdTrimEdge = new THREE.Mesh(pfdTrimEdgeGeo, pfdBlackMat);
    pfdTrimEdge.position.set(0, 0.135, 0);
    this.torsoGroup.add(pfdTrimEdge);

    // Wide charcoal-black padded PFD shoulder straps (proud of vest bevel so crisp front & back)
    const strapArchGeo = new THREE.TorusGeometry(0.104, 0.026, 8, 16, Math.PI);
    strapArchGeo.rotateY(Math.PI / 2);
    strapArchGeo.scale(1.05, 0.78, 1.12);
    const lStrap = new THREE.Mesh(strapArchGeo, pfdBlackMat);
    lStrap.position.set(-0.118, 0.448, 0);
    const rStrap = new THREE.Mesh(strapArchGeo, pfdBlackMat);
    rStrap.position.set(0.118, 0.448, 0);
    this.torsoGroup.add(lStrap, rStrap);

    // Clean unbranded charcoal-black front chest flap pocket on PFD (facing -Z forward)
    const pocketGeo = new THREE.BoxGeometry(0.175, 0.056, 0.026);
    const pocketMesh = new THREE.Mesh(pocketGeo, pfdBlackMat);
    pocketMesh.position.set(0, 0.335, -0.13);
    this.torsoGroup.add(pocketMesh);

    // Black waist side-cinch buckle straps (left & right flanks of PFD)
    const buckleGeo = new THREE.BoxGeometry(0.032, 0.048, 0.092);
    const lBuckle = new THREE.Mesh(buckleGeo, buckleMat);
    lBuckle.position.set(-0.18, 0.205, 0);
    const rBuckle = new THREE.Mesh(buckleGeo, buckleMat);
    rBuckle.position.set(0.18, 0.205, 0);
    this.torsoGroup.add(lBuckle, rBuckle);

    // Navy wetsuit mock-neck collar + natural neck rising above it
    const collarGeo = new THREE.CylinderGeometry(0.053, 0.064, 0.056, 14);
    const collarMesh = new THREE.Mesh(collarGeo, wetsuitNavyMat);
    collarMesh.position.set(0, 0.528, 0.004);
    this.torsoGroup.add(collarMesh);

    const neckGeo = new THREE.CylinderGeometry(0.046, 0.052, 0.062, 14);
    const neckMesh = new THREE.Mesh(neckGeo, skinMat);
    neckMesh.position.set(0, 0.568, 0.004);
    this.torsoGroup.add(neckMesh);

    this.disposables.push(
      torsoGeo,
      sidePanelGeo,
      shoulderGeo,
      pfdGeo,
      pfdHemGeo,
      pfdTrimEdgeGeo,
      strapArchGeo,
      pocketGeo,
      buckleGeo,
      collarGeo,
      neckGeo,
    );

    // 3. Sculpted Head, Natural Facial Features & Short Curly Dark-Brown Hair (No Cap!)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.585, 0);
    this.torsoGroup.add(this.headGroup);

    const headGeo = new THREE.SphereGeometry(0.098, 20, 16);
    headGeo.scale(0.88, 1.12, 0.96);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.position.set(0, 0.095, 0);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // Subtle sculpted jaw/chin taper
    const jawGeo = new THREE.SphereGeometry(0.062, 12, 10);
    jawGeo.scale(0.95, 0.85, 0.92);
    const jawMesh = new THREE.Mesh(jawGeo, skinMat);
    jawMesh.position.set(0, 0.042, -0.028);
    this.headGroup.add(jawMesh);

    // Subtle ears, nose, brows, eyes & mouth (face looks toward -Z)
    const earGeo = new THREE.SphereGeometry(0.022, 8, 8);
    earGeo.scale(0.45, 1.15, 0.72);
    const lEar = new THREE.Mesh(earGeo, skinMat);
    lEar.position.set(-0.086, 0.094, 0.006);
    const rEar = new THREE.Mesh(earGeo, skinMat);
    rEar.position.set(0.086, 0.094, 0.006);
    this.headGroup.add(lEar, rEar);

    const noseGeo = new THREE.ConeGeometry(0.014, 0.034, 8);
    noseGeo.rotateX(-Math.PI * 0.44);
    const noseMesh = new THREE.Mesh(noseGeo, skinMat);
    noseMesh.position.set(0, 0.088, -0.096);
    this.headGroup.add(noseMesh);

    const eyeGeo = new THREE.SphereGeometry(0.0085, 8, 6);
    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.031, 0.106, -0.084);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.031, 0.106, -0.084);
    this.headGroup.add(lEye, rEye);

    const browGeo = new THREE.BoxGeometry(0.026, 0.0065, 0.008);
    const lBrow = new THREE.Mesh(browGeo, hairDarkMat);
    lBrow.position.set(-0.031, 0.122, -0.085);
    lBrow.rotation.z = 0.08;
    const rBrow = new THREE.Mesh(browGeo, hairDarkMat);
    rBrow.position.set(0.031, 0.122, -0.085);
    rBrow.rotation.z = -0.08;
    this.headGroup.add(lBrow, rBrow);

    const mouthGeo = new THREE.CapsuleGeometry(0.0055, 0.022, 4, 6);
    mouthGeo.rotateZ(Math.PI / 2);
    const mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
    mouthMesh.position.set(0, 0.056, -0.086);
    this.headGroup.add(mouthMesh);

    // Male Hair Group: short curly dark-brown hair
    this.maleHairGroup = new THREE.Group();
    this.headGroup.add(this.maleHairGroup);

    const hairBaseGeo = new THREE.SphereGeometry(0.106, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.68);
    hairBaseGeo.scale(0.95, 1.07, 1.03);
    const hairBase = new THREE.Mesh(hairBaseGeo, hairDarkMat);
    hairBase.position.set(0, 0.106, 0.014);
    hairBase.rotation.x = -0.24;
    hairBase.castShadow = true;
    this.maleHairGroup.add(hairBase);

    const curlGeo = new THREE.SphereGeometry(0.024, 8, 7);
    const curlOffsets: Array<[number, number, number, number, boolean]> = [
      // Crown & top wave curls (tightly nested into the hair cap for a natural curly texture)
      [0.0, 0.202, 0.004, 1.18, true],
      [-0.036, 0.197, -0.022, 1.08, false],
      [0.036, 0.197, -0.022, 1.08, true],
      [-0.034, 0.196, 0.032, 1.1, false],
      [0.034, 0.196, 0.032, 1.1, true],
      [0.0, 0.194, 0.056, 1.05, false],
      // Soft forehead fringe curls
      [0.0, 0.184, -0.062, 0.96, false],
      [-0.042, 0.176, -0.056, 0.92, true],
      [0.042, 0.176, -0.056, 0.92, false],
      [-0.068, 0.162, -0.034, 0.88, false],
      [0.068, 0.162, -0.034, 0.88, true],
      // Sides & above ears
      [-0.084, 0.146, 0.004, 0.9, true],
      [0.084, 0.146, 0.004, 0.9, false],
      [-0.082, 0.122, 0.038, 0.88, false],
      [0.082, 0.122, 0.038, 0.88, true],
      // Back & tapered nape curls
      [0.0, 0.162, 0.086, 1.12, true],
      [-0.048, 0.156, 0.076, 1.04, false],
      [0.048, 0.156, 0.076, 1.04, true],
      [0.0, 0.124, 0.094, 1.04, false],
      [-0.044, 0.118, 0.082, 0.94, true],
      [0.044, 0.118, 0.082, 0.94, false],
      [0.0, 0.088, 0.084, 0.88, true],
      [-0.034, 0.084, 0.074, 0.80, false],
      [0.034, 0.084, 0.074, 0.80, false],
    ];
    for (const [cx, cy, cz, cs, isWarm] of curlOffsets) {
      const curl = new THREE.Mesh(curlGeo, isWarm ? hairWarmMat : hairDarkMat);
      curl.position.set(cx, cy, cz);
      curl.scale.set(cs * 1.15, cs * 0.82, cs * 1.12);
      curl.rotation.set(cx * 6, cy * 5, cz * 6);
      curl.castShadow = true;
      this.maleHairGroup.add(curl);
    }

    // Veteran look (male + 8.10 m² composite rig): bald head with a short grey beard
    this.veteranBeardGroup = new THREE.Group();
    this.headGroup.add(this.veteranBeardGroup);

    const beardChinGeo = new THREE.SphereGeometry(0.058, 14, 10);
    beardChinGeo.scale(1.02, 0.72, 0.76);
    const beardChin = new THREE.Mesh(beardChinGeo, hairGreyMat);
    beardChin.position.set(0, 0.028, -0.034);
    beardChin.castShadow = true;
    this.veteranBeardGroup.add(beardChin);

    const beardJawGeo = new THREE.CapsuleGeometry(0.017, 0.062, 4, 8);
    for (const sgn of [-1, 1]) {
      const jawSide = new THREE.Mesh(beardJawGeo, hairGreyMat);
      jawSide.position.set(sgn * 0.056, 0.046, -0.03);
      jawSide.rotation.set(0.22, 0, sgn * 0.42);
      jawSide.scale.set(0.9, 1.0, 0.85);
      this.veteranBeardGroup.add(jawSide);
      const cheekStubble = new THREE.Mesh(beardJawGeo, hairGreyDarkMat);
      cheekStubble.position.set(sgn * 0.07, 0.082, -0.02);
      cheekStubble.rotation.set(0.1, 0, sgn * 0.12);
      cheekStubble.scale.set(0.72, 0.85, 0.7);
      this.veteranBeardGroup.add(cheekStubble);
    }

    const moustacheGeo = new THREE.CapsuleGeometry(0.0085, 0.026, 4, 6);
    moustacheGeo.rotateZ(Math.PI / 2);
    const moustache = new THREE.Mesh(moustacheGeo, hairGreyMat);
    moustache.position.set(0, 0.066, -0.088);
    this.veteranBeardGroup.add(moustache);

    this.veteranBeardGroup.visible = false;

    // Female Hair Group: sleek athletic pulled-back hair + flowing ponytail + crisp white sun visor
    this.femaleHairGroup = new THREE.Group();
    this.headGroup.add(this.femaleHairGroup);

    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.36,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const hairTieMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.72,
    });

    const fHairCapGeo = new THREE.SphereGeometry(0.104, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.72);
    fHairCapGeo.scale(0.92, 1.08, 1.04);
    const fHairCap = new THREE.Mesh(fHairCapGeo, hairWarmMat);
    fHairCap.position.set(0, 0.104, 0.015);
    fHairCap.rotation.x = -0.20;
    fHairCap.castShadow = true;
    this.femaleHairGroup.add(fHairCap);

    // Side hair sweep & nape taper
    const fNapeGeo = new THREE.SphereGeometry(0.068, 12, 10);
    fNapeGeo.scale(1.05, 0.9, 0.85);
    const fNape = new THREE.Mesh(fNapeGeo, hairDarkMat);
    fNape.position.set(0, 0.095, 0.066);
    this.femaleHairGroup.add(fNape);

    // Crisp white sun visor headband + sculpted brim
    const visorBandGeo = new THREE.TorusGeometry(0.098, 0.018, 8, 24);
    visorBandGeo.rotateX(Math.PI / 2);
    visorBandGeo.scale(0.95, 1.05, 1.15);
    const visorBand = new THREE.Mesh(visorBandGeo, visorMat);
    visorBand.position.set(0, 0.136, 0.005);
    visorBand.rotation.x = -0.18;
    visorBand.castShadow = true;
    this.femaleHairGroup.add(visorBand);

    const visorBrimGeo = new THREE.CylinderGeometry(0.132, 0.145, 0.014, 18, 1, false, Math.PI * 0.68, Math.PI * 0.64);
    visorBrimGeo.scale(1.0, 1.0, 1.32);
    const visorBrim = new THREE.Mesh(visorBrimGeo, visorMat);
    visorBrim.position.set(0, 0.134, -0.025);
    visorBrim.rotation.x = 0.06;
    visorBrim.castShadow = true;
    this.femaleHairGroup.add(visorBrim);

    // Athletic ponytail emerging cleanly behind the visor band (+Z aft)
    this.ponytailPivot = new THREE.Group();
    this.ponytailPivot.position.set(0, 0.128, 0.102);
    this.femaleHairGroup.add(this.ponytailPivot);

    const hairTieGeo = new THREE.TorusGeometry(0.024, 0.008, 6, 12);
    const hairTie = new THREE.Mesh(hairTieGeo, hairTieMat);
    hairTie.rotation.x = Math.PI * 0.12;
    this.ponytailPivot.add(hairTie);

    const ponyUpperGeo = new THREE.CapsuleGeometry(0.028, 0.095, 6, 10);
    ponyUpperGeo.rotateX(Math.PI * 0.42);
    const ponyUpper = new THREE.Mesh(ponyUpperGeo, hairWarmMat);
    ponyUpper.position.set(0, -0.018, 0.068);
    ponyUpper.castShadow = true;
    this.ponytailPivot.add(ponyUpper);

    const ponyLowerGeo = new THREE.ConeGeometry(0.028, 0.145, 10);
    ponyLowerGeo.rotateX(Math.PI * 0.56);
    const ponyLower = new THREE.Mesh(ponyLowerGeo, hairDarkMat);
    ponyLower.position.set(0, -0.056, 0.158);
    ponyLower.castShadow = true;
    this.ponytailPivot.add(ponyLower);

    this.maleHairGroup.visible = initialGender === 'male';
    this.femaleHairGroup.visible = initialGender !== 'male';

    this.eyeAnchor = new THREE.Object3D();
    this.eyeAnchor.position.set(0, 0.69, -0.07);
    this.torsoGroup.add(this.eyeAnchor);

    this.disposables.push(
      headGeo,
      jawGeo,
      earGeo,
      noseGeo,
      eyeGeo,
      browGeo,
      mouthGeo,
      hairBaseGeo,
      curlGeo,
      visorMat,
      hairTieMat,
      fHairCapGeo,
      fNapeGeo,
      visorBandGeo,
      visorBrimGeo,
      hairTieGeo,
      ponyUpperGeo,
      ponyLowerGeo,
    );

    // 4. Sculpted Limb Segment Builders with Wetsuit Grey Flex Panels & Bare Hands/Feet
    const buildLimbSegment = (
      rTop: number,
      rBot: number,
      mat: THREE.Material,
      jointStartMat?: THREE.Material,
      jointEndMat?: THREE.Material,
      midBandMat?: THREE.Material,
      midBandRange?: { y: number; h: number; rScale: number },
    ): THREE.Group => {
      const grp = new THREE.Group();
      const cylGeo = new THREE.CylinderGeometry(rTop, rBot, 1.0, 12);
      cylGeo.translate(0, 0.5, 0);
      const cyl = new THREE.Mesh(cylGeo, mat);
      cyl.castShadow = true;
      grp.add(cyl);

      const capStartGeo = new THREE.SphereGeometry(rBot, 10, 8);
      const capStart = new THREE.Mesh(capStartGeo, jointStartMat ?? mat);
      grp.add(capStart);

      const capEndGeo = new THREE.SphereGeometry(rTop, 10, 8);
      const capEnd = new THREE.Mesh(capEndGeo, jointEndMat ?? mat);
      capEnd.position.y = 1.0;
      grp.add(capEnd);

      this.disposables.push(cylGeo, capStartGeo, capEndGeo);

      if (midBandMat && midBandRange) {
        const avgR = (rBot + (rTop - rBot) * midBandRange.y) * midBandRange.rScale;
        const bandGeo = new THREE.CylinderGeometry(avgR * 0.96, avgR * 1.04, midBandRange.h, 12);
        const bandMesh = new THREE.Mesh(bandGeo, midBandMat);
        bandMesh.position.y = midBandRange.y;
        grp.add(bandMesh);
        this.disposables.push(bandGeo);
      }
      return grp;
    };

    // Thighs (navy neoprene with dark reinforced knee pads at the knee end)
    this.leftThighMesh = buildLimbSegment(0.056, 0.072, wetsuitNavyMat, wetsuitNavyMat, wetsuitKneePadMat);
    this.rightThighMesh = buildLimbSegment(0.056, 0.072, wetsuitNavyMat, wetsuitNavyMat, wetsuitKneePadMat);

    // Shins (navy neoprene with slate-grey upper-calf/behind-knee panel band as in reference!)
    this.leftShinMesh = buildLimbSegment(
      0.039,
      0.054,
      wetsuitNavyMat,
      wetsuitKneePadMat,
      skinMat,
      wetsuitGreyPanelMat,
      { y: 0.24, h: 0.26, rScale: 1.03 },
    );
    this.rightShinMesh = buildLimbSegment(
      0.039,
      0.054,
      wetsuitNavyMat,
      wetsuitKneePadMat,
      skinMat,
      wetsuitGreyPanelMat,
      { y: 0.24, h: 0.26, rScale: 1.03 },
    );

    // Bare feet (natural skin tone sculpted foot + heel emerging from wetsuit ankle cuff)
    const buildBareFoot = (): THREE.Group => {
      const grp = new THREE.Group();
      const footGeo = new THREE.CapsuleGeometry(0.034, 0.135, 6, 10);
      footGeo.rotateX(Math.PI / 2);
      footGeo.scale(1.06, 0.68, 1.0);
      const footMesh = new THREE.Mesh(footGeo, skinMat);
      footMesh.position.set(0, 0.02, -0.05);
      footMesh.castShadow = true;
      grp.add(footMesh);

      const ankleCuffGeo = new THREE.CylinderGeometry(0.038, 0.040, 0.035, 10);
      const ankleCuff = new THREE.Mesh(ankleCuffGeo, wetsuitNavyMat);
      ankleCuff.position.set(0, 0.048, 0.008);
      grp.add(ankleCuff);

      this.disposables.push(footGeo, ankleCuffGeo);
      return grp;
    };
    this.leftFootMesh = buildBareFoot();
    this.rightFootMesh = buildBareFoot();

    // Upper arms (navy neoprene with slate-grey lower/elbow transition)
    this.leftUpperArm = buildLimbSegment(0.040, 0.049, wetsuitNavyMat, wetsuitNavyMat, wetsuitGreyPanelMat);
    this.rightUpperArm = buildLimbSegment(0.040, 0.049, wetsuitNavyMat, wetsuitNavyMat, wetsuitGreyPanelMat);

    // Forearms (signature cool slate-grey neoprene sleeves from elbow to wrist + bare natural skin hands!)
    const buildForearmWithBareHand = (): THREE.Group => {
      const grp = buildLimbSegment(0.031, 0.040, wetsuitGreyPanelMat, wetsuitGreyPanelMat, skinMat);
      const handGeo = new THREE.SphereGeometry(0.036, 10, 8);
      handGeo.scale(0.85, 1.25, 0.72);
      const handMesh = new THREE.Mesh(handGeo, skinMat);
      handMesh.position.set(0, 1.04, 0);
      handMesh.castShadow = true;
      grp.add(handMesh);
      this.disposables.push(handGeo);
      return grp;
    };
    this.leftForearm = buildForearmWithBareHand();
    this.rightForearm = buildForearmWithBareHand();

    this.root.add(
      this.leftThighMesh,
      this.rightThighMesh,
      this.leftShinMesh,
      this.rightShinMesh,
      this.leftFootMesh,
      this.rightFootMesh,
      this.leftUpperArm,
      this.rightUpperArm,
      this.leftForearm,
      this.rightForearm,
    );
  }

  public setFirstPersonMode(isFirstPerson: boolean): void {
    this.headGroup.visible = !isFirstPerson;
  }

  public getEyeWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    this.root.updateWorldMatrix(true, true);
    return this.eyeAnchor.getWorldPosition(target);
  }

  private placeSegment(grp: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, radialScale: number): void {
    this._dir.subVectors(b, a);
    const len = this._dir.length();
    if (len < 0.001) return;
    grp.position.copy(a);
    grp.scale.set(radialScale, len, radialScale);
    grp.quaternion.setFromUnitVectors(this._upY, this._dir.divideScalar(len));
  }

  private solveTwoBoneIK(
    start: THREE.Vector3,
    end: THREE.Vector3,
    l1: number,
    l2: number,
    poleDir: THREE.Vector3,
    outJoint: THREE.Vector3,
  ): void {
    this._dir.subVectors(end, start);
    const rawDist = this._dir.length();
    const minDist = Math.abs(l1 - l2) + 0.02;
    const maxDist = l1 + l2 - 0.015;
    const d = clamp(rawDist, minDist, maxDist);

    if (rawDist > 0.0001) {
      this._dir.divideScalar(rawDist);
    } else {
      this._dir.set(0, -1, 0);
    }

    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const perpSq = Math.max(0, l1 * l1 - along * along);
    const perp = Math.sqrt(perpSq);

    const dot = poleDir.dot(this._dir);
    this._pole.copy(poleDir).addScaledVector(this._dir, -dot);
    if (this._pole.lengthSq() < 0.0001) {
      this._pole.set(0, 1, 0);
    } else {
      this._pole.normalize();
    }

    outJoint.copy(start).addScaledVector(this._dir, along).addScaledVector(this._pole, perp);
  }

  public update(state: BoatState, setup: SailorSetup): void {
    const isFemale = (setup.gender ?? 'female') === 'female';
    const isVeteran = !isFemale && setup.rigClass === 'RIG810';
    this.maleHairGroup.visible = !isFemale && !isVeteran;
    this.femaleHairGroup.visible = isFemale;
    this.veteranBeardGroup.visible = isVeteran;
    if (isFemale) {
      const windSway = Math.sin(state.sessionTimeSec * 4.2) * 0.06;
      const leewardStream = clamp(-(state.awaDeg * Math.PI) / 180 * 0.22, -0.35, 0.35);
      this.ponytailPivot.rotation.set(Math.sin(state.sessionTimeSec * 5.8) * 0.04, leewardStream + windSway, 0);
    }

    const heightScale = clamp(setup.heightCm / 178, 0.84, 1.16);
    const bmi = setup.weightKg / Math.pow(setup.heightCm / 100, 2);
    const bulkScale = clamp(Math.sqrt(bmi / 22.8), 0.84, 1.22);

    this.pelvisGroup.scale.set(bulkScale, heightScale, bulkScale);

    const lat = state.body.lateral;
    const fore = state.body.foreAft;
    const absLat = Math.abs(lat);
    const side = lat >= 0 ? 1 : -1;

    const zPos = 0.68 - fore * 0.44;
    const maxHikeOutboard = 0.56 + 0.36 * heightScale;
    const hipX =
      side *
      (absLat <= 0.52
        ? (absLat / 0.52) * 0.56
        : 0.56 + ((absLat - 0.52) / 0.48) * (maxHikeOutboard - 0.56));
    const hipY =
      absLat <= 0.52
        ? 0.53 - (absLat / 0.52) * 0.03
        : 0.50 - ((absLat - 0.52) / 0.48) * 0.03;

    this.pelvisGroup.position.set(hipX, hipY, zPos);

    const faceInward = clamp(absLat / 0.2, 0, 1);
    const pelvisYaw = faceInward * (Math.PI * 0.42) * side;
    this.pelvisGroup.rotation.set(0, pelvisYaw, 0);

    const hikeIntensity = clamp((absLat - 0.42) / 0.58, 0, 1);
    this.torsoGroup.rotation.set(-0.06 + hikeIntensity * 1.12, 0, 0);
    this.headGroup.rotation.set(-hikeIntensity * 0.88, -faceInward * side * 0.48, 0);

    const thighLen = 0.42 * heightScale;
    const shinLen = 0.42 * heightScale;
    const hipOffsetZ = 0.11 * bulkScale;

    this._hipL.set(hipX, hipY - 0.02, zPos - hipOffsetZ);
    this._hipR.set(hipX, hipY - 0.02, zPos + hipOffsetZ);

    const footX = absLat < 0.2 ? side * -0.14 : -side * 0.04;
    const footY = 0.415;
    const footZForwardShift = (1 - faceInward) * 0.34;
    this._footL.set(footX - (1 - faceInward) * 0.1, footY, zPos - 0.12 - footZForwardShift);
    this._footR.set(footX + (1 - faceInward) * 0.1, footY, zPos + 0.12 - footZForwardShift);

    this._pole.set(-side * 0.18, 1.0, -0.12).normalize();

    this.solveTwoBoneIK(this._hipL, this._footL, thighLen, shinLen, this._pole, this._knee);
    if (this._knee.y < 0.46) this._knee.y = 0.46;
    this.placeSegment(this.leftThighMesh, this._hipL, this._knee, bulkScale);
    this.placeSegment(this.leftShinMesh, this._knee, this._footL, bulkScale);
    this.leftFootMesh.position.copy(this._footL);
    this.leftFootMesh.rotation.set(0, pelvisYaw, 0);
    this.leftFootMesh.scale.setScalar(bulkScale * 0.95);

    this.solveTwoBoneIK(this._hipR, this._footR, thighLen, shinLen, this._pole, this._knee);
    if (this._knee.y < 0.46) this._knee.y = 0.46;
    this.placeSegment(this.rightThighMesh, this._hipR, this._knee, bulkScale);
    this.placeSegment(this.rightShinMesh, this._knee, this._footR, bulkScale);
    this.rightFootMesh.position.copy(this._footR);
    this.rightFootMesh.rotation.set(0, pelvisYaw, 0);
    this.rightFootMesh.scale.setScalar(bulkScale * 0.95);

    this.pelvisGroup.updateMatrix();
    this.torsoGroup.updateMatrix();
    const upperArmLen = 0.28 * heightScale;
    const foreArmLen = 0.27 * heightScale;

    const placeArmToTarget = (
      shoulderLocalX: number,
      targetX: number,
      targetY: number,
      targetZ: number,
      upperGrp: THREE.Group,
      foreGrp: THREE.Group,
      elbowSideSign: number,
    ) => {
      this._shoulderW
        .set(shoulderLocalX, 0.415, 0)
        .applyMatrix4(this.torsoGroup.matrix)
        .applyMatrix4(this.pelvisGroup.matrix);
      this._handTarget.set(targetX, targetY, targetZ);
      this._sideVec.set(side * 0.35, -0.55, elbowSideSign * 0.55).normalize();
      this.solveTwoBoneIK(
        this._shoulderW,
        this._handTarget,
        upperArmLen,
        foreArmLen,
        this._sideVec,
        this._elbow,
      );
      this.placeSegment(upperGrp, this._shoulderW, this._elbow, bulkScale);
      this.placeSegment(foreGrp, this._elbow, this._handTarget, bulkScale);
    };

    const sheetHandX = side * 0.14;
    const sheetHandY = 0.62;
    const sheetHandZ = Math.min(zPos - 0.14, 0.56);

    const tillerHandX = side * clamp(0.28 + absLat * 0.24, 0.18, 0.56) - state.rudderAngle * 0.18;
    const tillerHandY = 0.56;
    const tillerHandZ = Math.max(zPos + 0.16, 0.88);

    this.sheetHandLocal.set(sheetHandX, sheetHandY, sheetHandZ);
    this.aftHandLocal.set(tillerHandX, tillerHandY, tillerHandZ);

    if (side >= 0) {
      placeArmToTarget(0.184, sheetHandX, sheetHandY, sheetHandZ, this.rightUpperArm, this.rightForearm, -1);
      placeArmToTarget(-0.184, tillerHandX, tillerHandY, tillerHandZ, this.leftUpperArm, this.leftForearm, 1);
    } else {
      placeArmToTarget(-0.184, sheetHandX, sheetHandY, sheetHandZ, this.leftUpperArm, this.leftForearm, -1);
      placeArmToTarget(0.184, tillerHandX, tillerHandY, tillerHandZ, this.rightUpperArm, this.rightForearm, 1);
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
