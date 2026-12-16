/**
 * @file worldObstacles.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Putting the coastal islands, seawall, rocks, and Safety RIB patrol loop into one shared file
 * means the Three.js scenery and the physics collision bounds always line up to the exact meter—
 * no more sailing ghost-style right through solid granite or the rescue RIB!
 */

import { BoatState } from './dinghyTypes';

export interface RockSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface IslandLandmarkSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
  stones: RockSpec[];
}

export interface HeadlandSpec {
  x: number;
  z: number;
  rx: number;
  h: number;
  rz: number;
}

export interface SkerryReefSpec {
  x: number;
  z: number;
  rotY: number;
  rocks: RockSpec[];
}

export interface SafetyRibKinematics {
  x: number;
  z: number;
  dx: number;
  dz: number;
  heading: number;
}

export interface CollisionCheckResult {
  hitRocks: boolean;
  hitSafetyRib: boolean;
  normalX: number;
  normalZ: number;
  obstacleLabel: string | null;
}

export interface PierSegmentSpec {
  x: number;
  z: number;
  w: number;
  l: number;
  rotY: number;
}

export interface SkerriesHarbourSpec {
  x: number;
  z: number;
  rotY: number;
  redIslandBluffs: RockSpec[];
  martelloPos: { x: number; y: number; z: number };
  pierSegments: PierSegmentSpec[];
  southStrand: { x: number; z: number; rx: number; rz: number; h: number; rotY: number };
}

export interface RockabillSpec {
  x: number;
  z: number;
  rotY: number;
  cowRock: RockSpec;
  calfRock: RockSpec;
}

/** Red Island Headland, Martello Tower, Skerries Harbour Pier & South Strand (West / South-West) */
export const SKERRIES_HARBOUR_SPEC: SkerriesHarbourSpec = {
  x: -340,
  z: 110,
  rotY: 0.18,
  redIslandBluffs: [
    { x: -35, y: 1.5, z: 10, sx: 145, sy: 13.5, sz: 115 },
    { x: -85, y: 1.0, z: 85, sx: 120, sy: 10.5, sz: 95 },
  ],
  martelloPos: { x: -38, y: 12.2, z: 6 },
  pierSegments: [
    { x: 92, z: -38, w: 9.5, l: 58, rotY: -0.52 },
    { x: 142, z: -60, w: 9.5, l: 54, rotY: -0.22 },
    { x: 192, z: -62, w: 9.5, l: 48, rotY: 0.18 },
  ],
  southStrand: { x: 85, z: 245, rx: 240, rz: 125, h: 8.5, rotY: -0.46 },
};

/** Shenick Island (low flat grassy island with dark intertidal rocks, South-East) */
export const SHENICK_ISLAND_SPEC: IslandLandmarkSpec = {
  x: 340,
  y: -0.5,
  z: 390,
  rotY: 0.32,
  stones: [
    { x: 0, y: 0.8, z: 0, sx: 135, sy: 7.2, sz: 82 },
    { x: -75, y: 0.3, z: 18, sx: 55, sy: 4.0, sz: 42 },
  ],
};

/** Colt Island & St Patrick's Island (low rocky islands off the eastern course) */
export const EASTERN_ISLANDS_SPEC: Array<IslandLandmarkSpec & { label: string }> = [
  {
    label: 'Colt Island',
    x: 490,
    y: -0.5,
    z: 65,
    rotY: -0.22,
    stones: [{ x: 0, y: 0.6, z: 0, sx: 92, sy: 6.2, sz: 54 }],
  },
  {
    label: "St Patrick's Island",
    x: 710,
    y: -0.5,
    z: -115,
    rotY: 0.18,
    stones: [
      { x: 0, y: 1.0, z: 0, sx: 148, sy: 11.2, sz: 72 },
      { x: 85, y: 0.4, z: -14, sx: 68, sy: 5.8, sz: 44 },
    ],
  },
];

/** Rockabill Lighthouse — The Cow & The Calf twin granite rocks (North-East Horizon) */
export const ROCKABILL_SPEC: RockabillSpec = {
  x: 960,
  z: -690,
  rotY: -0.45,
  cowRock: { x: 0, y: 0.8, z: 0, sx: 62, sy: 9.2, sz: 42 },
  calfRock: { x: -118, y: 0.5, z: 26, sx: 44, sy: 6.8, sz: 32 },
};

/** Low offshore granite skerry outcrops well clear of racing laylines */
export const GRANITE_SKERRY_REEFS: SkerryReefSpec[] = [
  {
    x: -165,
    z: -145,
    rotY: 0.42,
    rocks: [
      { x: 0, y: 0.6, z: 0, sx: 8.5, sy: 2.6, sz: 5.8 },
      { x: -9.5, y: 0.2, z: 4.5, sx: 5.2, sy: 1.8, sz: 4.2 },
      { x: 8.2, y: 0.1, z: -3.6, sx: 4.6, sy: 1.5, sz: 3.8 },
    ],
  },
];

/** Distant Mourne / Cooley mountain silhouettes across the far northern bay */
export const DISTANT_HEADLANDS: HeadlandSpec[] = [
  { x: -240, z: -1480, rx: 460, h: 52, rz: 140 },
  { x: 320, z: -1560, rx: 520, h: 58, rz: 155 },
];

/** Anchored Race Committee Vessel at the starboard end of the Start/Finish Line (bow at x=38, z=98) */
export const COMMITTEE_BOAT_SPEC = {
  x: 41.4,
  z: 98,
  heading: (270 * Math.PI) / 180, // bow pointing West toward pin end
  halfW: 1.55,
  halfL: 3.45,
} as const;

/** Anchored Pin-End Line RIB stationed outboard of the port start/finish pin buoy (pin at x=-42, z=98) */
export const PIN_END_RIB_SPEC = {
  x: -50,
  z: 99,
  heading: (12 * Math.PI) / 180,
  halfW: 1.25,
  halfL: 2.55,
} as const;

/**
 * Deterministic Safety RIB patrol position and heading at any elapsed world time.
 * Shared verbatim by OceanEnvironment (rendering) and physics collision detection.
 */
export function sampleSafetyRibKinematics(worldTimeSec: number): SafetyRibKinematics {
  const ribAngle = worldTimeSec * 0.052 + 2.66;
  const ribCenterX = 80;
  const ribCenterZ = -24;
  const ribRx = 58;
  const ribRz = 102;
  const x = ribCenterX + Math.cos(ribAngle) * ribRx;
  const z = ribCenterZ + Math.sin(ribAngle) * ribRz;
  const dx = -Math.sin(ribAngle) * ribRx;
  const dz = Math.cos(ribAngle) * ribRz;
  const heading = Math.atan2(dx, -dz);
  return { x, z, dx, dz, heading };
}

interface WorldEllipseObstacle {
  cx: number;
  cz: number;
  cosR: number;
  sinR: number;
  rx: number;
  rz: number;
  label: string;
}

interface WorldBoxObstacle {
  cx: number;
  cz: number;
  cosR: number;
  sinR: number;
  halfW: number;
  halfL: number;
  kind: 'rock' | 'rib';
  label: string;
}

function buildStaticObstacles(): { ellipses: WorldEllipseObstacle[]; boxes: WorldBoxObstacle[] } {
  const ellipses: WorldEllipseObstacle[] = [];
  const boxes: WorldBoxObstacle[] = [];

  const addGroupEllipse = (
    gx: number,
    gz: number,
    rotY: number,
    rock: RockSpec,
    scaleFactor: number,
    label: string,
  ) => {
    const cosR = Math.cos(-rotY);
    const sinR = Math.sin(-rotY);
    // Group rotation.y = rotY rotates local (lx, lz) -> (lx*cos(rotY) + lz*sin(rotY), -lx*sin(rotY) + lz*cos(rotY))
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const cx = gx + rock.x * c + rock.z * s;
    const cz = gz - rock.x * s + rock.z * c;
    ellipses.push({
      cx,
      cz,
      cosR,
      sinR,
      rx: Math.max(1.5, rock.sx * scaleFactor),
      rz: Math.max(1.5, rock.sz * scaleFactor),
      label,
    });
  };

  const addGroupBox = (
    gx: number,
    gz: number,
    rotY: number,
    b: { x: number; z: number; w: number; l: number },
    label: string,
  ) => {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    boxes.push({
      cx: gx + b.x * c + b.z * s,
      cz: gz - b.x * s + b.z * c,
      cosR: Math.cos(-rotY),
      sinR: Math.sin(-rotY),
      halfW: b.w * 0.5,
      halfL: b.l * 0.5,
      kind: 'rock',
      label,
    });
  };

  // 1. Red Island headland bluffs, harbour pier & South Strand
  for (const bluff of SKERRIES_HARBOUR_SPEC.redIslandBluffs) {
    addGroupEllipse(SKERRIES_HARBOUR_SPEC.x, SKERRIES_HARBOUR_SPEC.z, SKERRIES_HARBOUR_SPEC.rotY, bluff, 0.95, 'Red Island');
  }
  for (const pier of SKERRIES_HARBOUR_SPEC.pierSegments) {
    addGroupBox(SKERRIES_HARBOUR_SPEC.x, SKERRIES_HARBOUR_SPEC.z, SKERRIES_HARBOUR_SPEC.rotY, pier, 'Skerries Pier');
  }
  addGroupEllipse(
    SKERRIES_HARBOUR_SPEC.x,
    SKERRIES_HARBOUR_SPEC.z,
    SKERRIES_HARBOUR_SPEC.rotY,
    {
      x: SKERRIES_HARBOUR_SPEC.southStrand.x,
      y: 0,
      z: SKERRIES_HARBOUR_SPEC.southStrand.z,
      sx: SKERRIES_HARBOUR_SPEC.southStrand.rx,
      sy: SKERRIES_HARBOUR_SPEC.southStrand.h,
      sz: SKERRIES_HARBOUR_SPEC.southStrand.rz,
    },
    0.94,
    'South Strand',
  );

  // 2. Shenick Island
  for (const st of SHENICK_ISLAND_SPEC.stones) {
    addGroupEllipse(SHENICK_ISLAND_SPEC.x, SHENICK_ISLAND_SPEC.z, SHENICK_ISLAND_SPEC.rotY, st, 0.94, 'Shenick Island');
  }

  // 3. Colt Island & St Patrick's Island
  for (const isl of EASTERN_ISLANDS_SPEC) {
    for (const st of isl.stones) {
      addGroupEllipse(isl.x, isl.z, isl.rotY, st, 0.94, isl.label);
    }
  }

  // 4. Rockabill — The Cow & The Calf
  addGroupEllipse(ROCKABILL_SPEC.x, ROCKABILL_SPEC.z, ROCKABILL_SPEC.rotY, ROCKABILL_SPEC.cowRock, 0.94, 'Rockabill');
  addGroupEllipse(ROCKABILL_SPEC.x, ROCKABILL_SPEC.z, ROCKABILL_SPEC.rotY, ROCKABILL_SPEC.calfRock, 0.94, 'Rockabill');

  // Race Committee Vessel & Pin-End Line RIB hulls
  boxes.push({
    cx: COMMITTEE_BOAT_SPEC.x,
    cz: COMMITTEE_BOAT_SPEC.z,
    cosR: Math.cos(COMMITTEE_BOAT_SPEC.heading),
    sinR: Math.sin(COMMITTEE_BOAT_SPEC.heading),
    halfW: COMMITTEE_BOAT_SPEC.halfW,
    halfL: COMMITTEE_BOAT_SPEC.halfL,
    kind: 'rib',
    label: 'Committee Boat',
  });
  boxes.push({
    cx: PIN_END_RIB_SPEC.x,
    cz: PIN_END_RIB_SPEC.z,
    cosR: Math.cos(PIN_END_RIB_SPEC.heading),
    sinR: Math.sin(PIN_END_RIB_SPEC.heading),
    halfW: PIN_END_RIB_SPEC.halfW,
    halfL: PIN_END_RIB_SPEC.halfL,
    kind: 'rib',
    label: 'Pin-End Line RIB',
  });

  for (const reef of GRANITE_SKERRY_REEFS) {
    for (const rk of reef.rocks) {
      addGroupEllipse(reef.x, reef.z, reef.rotY, rk, 0.94, 'Granite Skerry');
    }
  }

  for (const hl of DISTANT_HEADLANDS) {
    ellipses.push({
      cx: hl.x,
      cz: hl.z,
      cosR: 1,
      sinR: 0,
      rx: hl.rx * 0.88,
      rz: hl.rz * 0.88,
      label: 'Coastal Headland',
    });
  }

  return { ellipses, boxes };
}

const STATIC_OBSTACLES = buildStaticObstacles();

const HULL_PROBES: Array<{ fwdOffset: number; radius: number }> = [
  { fwdOffset: 1.55, radius: 0.42 },
  { fwdOffset: 0.0, radius: 0.72 },
  { fwdOffset: -1.55, radius: 0.58 },
];

const RIB_PROBES: Array<{ fwdOffset: number; radius: number }> = [
  { fwdOffset: 1.75, radius: 0.96 },
  { fwdOffset: 0.0, radius: 1.24 },
  { fwdOffset: -1.85, radius: 1.15 },
];

/**
 * Checks and resolves solid hull collisions against islands, rocks, seawall, headlands,
 * and the moving Humber Assault Safety RIB so boats physically deflect instead of clipping.
 */
export function resolveDinghyCollisions(
  state: BoatState,
  worldTimeSec: number,
  options?: { bounceRestitution?: number },
): CollisionCheckResult {
  const bounce = options?.bounceRestitution ?? 0.25;
  const fwdX = Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);

  let hitRocks = false;
  let hitSafetyRib = false;
  let lastNormalX = 0;
  let lastNormalZ = 0;
  let obstacleLabel: string | null = null;

  const pushAndReflect = (nx: number, nz: number, overlap: number, kind: 'rock' | 'rib', label: string) => {
    if (overlap <= 0) return;
    state.x += nx * overlap;
    state.z += nz * overlap;

    const vn = state.vx * nx + state.vz * nz;
    if (vn < 0) {
      state.vx -= (1 + bounce) * vn * nx;
      state.vz -= (1 + bounce) * vn * nz;
    }
    state.vx *= 0.48;
    state.vz *= 0.48;
    state.yawRate *= 0.35;

    lastNormalX = nx;
    lastNormalZ = nz;
    obstacleLabel = label;
    if (kind === 'rock') hitRocks = true;
    else hitSafetyRib = true;
  };

  // 1. Static coastal rocks, Martello island, seawall, slipway & headlands
  for (const probe of HULL_PROBES) {
    const px = state.x + fwdX * probe.fwdOffset;
    const pz = state.z + fwdZ * probe.fwdOffset;

    for (const el of STATIC_OBSTACLES.ellipses) {
      // Quick broadphase AABB reject
      const maxR = Math.max(el.rx, el.rz) + probe.radius;
      const dxW = px - el.cx;
      const dzW = pz - el.cz;
      if (Math.abs(dxW) > maxR || Math.abs(dzW) > maxR) continue;

      // Transform probe center into obstacle local XZ (inverse of group rotation.y)
      const lx = dxW * el.cosR + dzW * el.sinR;
      const lz = -dxW * el.sinR + dzW * el.cosR;

      const erx = el.rx + probe.radius;
      const erz = el.rz + probe.radius;
      const nxNorm = lx / erx;
      const nzNorm = lz / erz;
      const dNorm = Math.hypot(nxNorm, nzNorm);
      if (dNorm < 1.0) {
        let localNx = dNorm > 1e-5 ? nxNorm / erx / dNorm : 0;
        let localNz = dNorm > 1e-5 ? nzNorm / erz / dNorm : 1;
        const nLen = Math.hypot(localNx, localNz) || 1;
        localNx /= nLen;
        localNz /= nLen;
        const penLocal = (1.0 - dNorm) * Math.min(erx, erz);
        const overlap = Math.max(penLocal + 0.04, 0.06);

        // Rotate normal back to world XZ
        const wx = localNx * el.cosR - localNz * el.sinR;
        const wz = localNx * el.sinR + localNz * el.cosR;
        pushAndReflect(wx, wz, overlap, 'rock', el.label);
      }
    }

    for (const box of STATIC_OBSTACLES.boxes) {
      const maxExtent = Math.hypot(box.halfW, box.halfL) + probe.radius;
      const dxW = px - box.cx;
      const dzW = pz - box.cz;
      if (Math.abs(dxW) > maxExtent || Math.abs(dzW) > maxExtent) continue;

      const lx = dxW * box.cosR + dzW * box.sinR;
      const lz = -dxW * box.sinR + dzW * box.cosR;

      const clampedX = Math.max(-box.halfW, Math.min(box.halfW, lx));
      const clampedZ = Math.max(-box.halfL, Math.min(box.halfL, lz));
      const diffX = lx - clampedX;
      const diffZ = lz - clampedZ;
      const dist = Math.hypot(diffX, diffZ);

      if (dist < probe.radius) {
        let localNx = 0;
        let localNz = 1;
        let overlap = probe.radius - dist;
        if (dist > 1e-4) {
          localNx = diffX / dist;
          localNz = diffZ / dist;
        } else {
          // Deep inside box: push out nearest face
          const penX = box.halfW - Math.abs(lx);
          const penZ = box.halfL - Math.abs(lz);
          if (penX < penZ) {
            localNx = lx >= 0 ? 1 : -1;
            localNz = 0;
            overlap = penX + probe.radius;
          } else {
            localNx = 0;
            localNz = lz >= 0 ? 1 : -1;
            overlap = penZ + probe.radius;
          }
        }
        const wx = localNx * box.cosR - localNz * box.sinR;
        const wz = localNx * box.sinR + localNz * box.cosR;
        pushAndReflect(wx, wz, overlap + 0.04, box.kind, box.label);
      }
    }
  }

  // 2. Moving Humber Assault Safety RIB
  const rib = sampleSafetyRibKinematics(worldTimeSec);
  const quickRibDist = Math.hypot(state.x - rib.x, state.z - rib.z);
  if (quickRibDist < 6.0) {
    const ribFwdX = Math.sin(rib.heading);
    const ribFwdZ = -Math.cos(rib.heading);

    for (const hProbe of HULL_PROBES) {
      const hx = state.x + fwdX * hProbe.fwdOffset;
      const hz = state.z + fwdZ * hProbe.fwdOffset;

      for (const rProbe of RIB_PROBES) {
        const rx = rib.x + ribFwdX * rProbe.fwdOffset;
        const rz = rib.z + ribFwdZ * rProbe.fwdOffset;
        const dx = hx - rx;
        const dz = hz - rz;
        const dist = Math.hypot(dx, dz);
        const minDist = hProbe.radius + rProbe.radius;
        if (dist < minDist) {
          const nx = dist > 1e-4 ? dx / dist : -ribFwdZ;
          const nz = dist > 1e-4 ? dz / dist : ribFwdX;
          pushAndReflect(nx, nz, minDist - dist + 0.08, 'rib', 'Safety RIB');
        }
      }
    }
  }

  return {
    hitRocks,
    hitSafetyRib,
    normalX: lastNormalX,
    normalZ: lastNormalZ,
    obstacleLabel,
  };
}

/**
 * Safely repositions and stops the player dinghy clear into open water after recovering from
 * hitting rocks or the Safety RIB so gameplay resumes cleanly without immediately re-colliding.
 */
export function clearDinghyFromHazard(
  state: BoatState,
  hazard: 'rocks' | 'safetyRib',
  normalX: number,
  normalZ: number,
): void {
  const len = Math.hypot(normalX, normalZ);
  const nx = len > 1e-4 ? normalX / len : 0;
  const nz = len > 1e-4 ? normalZ / len : 1;
  const pushDist = hazard === 'rocks' ? 7.5 : 5.5;

  state.x += nx * pushDist;
  state.z += nz * pushDist;
  state.vx = 0;
  state.vz = 0;
  state.yawRate = 0;
  state.heelAngle = 0;
  state.heelVel = 0;
  state.pitchAngle = 0;
  state.pitchVel = 0;
  state.isCapsized = false;
  state.capsizeDurationSec = 0;
  state.controls.mainsheet = Math.min(state.controls.mainsheet, 0.45);
  state.rudderAngle = 0;

  // Turn bow away from the hazard if currently pointed into it
  const fwdX = Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  if (fwdX * nx + fwdZ * nz < -0.15) {
    state.heading = Math.atan2(nx, -nz);
  }
}
