/**
 * @file dinghyPhysics.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * This is the core sailing physics engine for Single-Handed Racing Dinghy Sim!
 * Earlier I had a sneaky minus-sign bug on `effectiveBoomFromAft` that made the sail think
 * it was stalled even when sheeted in cleanly (sending the boat backwards!). Fixing that sign
 * plus adding strong transom reverse braking and smoother roll damping makes tacking, beating,
 * and downwind wave-surfing feel crisp and fun like real Masters racing.
 */

import {
  BoatState,
  ControlInputs,
  CourseLeg,
  CourseMark,
  CourseMode,
  DINGHY_RIG_SPECS,
  PointOfSail,
  RecommendedTrim,
  Rule26SignalEvent,
  SailorSetup,
} from './dinghyTypes';
import { sampleWaveSlope } from './waveField';
import { CollisionCheckResult, resolveDinghyCollisions } from './worldObstacles';

export const HULL_MASS_KG = 59; // 4.2m fiberglass dinghy hull + spars
export const KNOTS_PER_MS = 1.943844;
export const MS_PER_KNOT = 1 / KNOTS_PER_MS;
export const AIR_DENSITY = 1.225;
export const GRAVITY = 9.81;

/**
 * Start & Finish Line coordinates (East-West line at z = 98m, perpendicular to North wind):
 * Port Pin Buoy (-42, 98), Pin-End RIB (-50, 99), Starboard Committee Vessel bow (38, 98).
 */
export const START_FINISH_LINE = {
  z: 98,
  pinX: -42,
  pinZ: 98,
  pinRibX: -50,
  pinRibZ: 99,
  committeeX: 38,
  committeeZ: 98,
  midX: -2,
} as const;

/**
 * Coastal regatta triangle buoys + Start/Finish line center target (wind from North, -Z):
 * Mark 1 (Windward) -> Mark 2 (Gybe Wing) -> Mark 3 (Leeward) -> Start/Finish Line.
 */
export const COURSE_MARKS: CourseMark[] = [
  { id: 'windward', name: 'Mark 1 · Windward', x: -12, z: -135, colorHex: '#f97316', radius: 14 },
  { id: 'wing', name: 'Mark 2 · Wing Gybe', x: 130, z: -32, colorHex: '#eab308', radius: 14 },
  { id: 'leeward', name: 'Mark 3 · Leeward', x: -6, z: 70, colorHex: '#f97316', radius: 15 },
  { id: 'finish', name: 'Finish Line', x: START_FINISH_LINE.midX, z: START_FINISH_LINE.z, colorHex: '#38bdf8', radius: 42 },
];

/** Classic 5-leg Olympic Triangle (Triangle + Windward-Leeward Sausage): 1 -> 2 -> 3 -> 1 -> Finish Line */
export const OLYMPIC_TRIANGLE_LEGS: CourseLeg[] = [
  { markIndex: 0, label: 'Leg 1/5 · Windward Beat' },
  { markIndex: 1, label: 'Leg 2/5 · Wing Reach' },
  { markIndex: 2, label: 'Leg 3/5 · Broad Reach' },
  { markIndex: 0, label: 'Leg 4/5 · Final Beat' },
  { markIndex: 3, label: 'Leg 5/5 · Run to Finish' },
];

/** Endless 3-mark Practice loop */
export const PRACTICE_LEGS: CourseLeg[] = [
  { markIndex: 0, label: 'Practice · Windward Mark' },
  { markIndex: 1, label: 'Practice · Wing Mark' },
  { markIndex: 2, label: 'Practice · Leeward Mark' },
];

export function getCourseLegs(mode: CourseMode): CourseLeg[] {
  return mode === 'practice' ? PRACTICE_LEGS : OLYMPIC_TRIANGLE_LEGS;
}

export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

/**
 * Replaces any non-finite numeric value anywhere in the boat state (including nested
 * controls, trim and body objects) with a safe finite number. Returns true when the
 * state was already finite.
 */
export function sanitizeBoatState(state: BoatState): boolean {
  let finite = true;
  const visit = (obj: Record<string, unknown>): void => {
    for (const key of Object.keys(obj)) {
      const value = obj[key];
      if (typeof value === 'number') {
        if (!Number.isFinite(value)) {
          obj[key] = 0;
          finite = false;
        }
      } else if (value !== null && typeof value === 'object') {
        visit(value as Record<string, unknown>);
      }
    }
  };
  visit(state as unknown as Record<string, unknown>);
  return finite;
}

export function normalizeAngleRad(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export function normalizeDeg360(d: number): number {
  return ((d % 360) + 360) % 360;
}

export function createEmptyInputs(): ControlInputs {
  return {
    steerLeft: false,
    steerRight: false,
    sheetIn: false,
    sheetEase: false,
    vangTighten: false,
    vangEase: false,
    downhaulTighten: false,
    downhaulEase: false,
    outhaulTighten: false,
    outhaulEase: false,
    boardDown: false,
    boardUp: false,
    bodyForward: false,
    bodyAft: false,
    bodyPort: false,
    bodyStarboard: false,
  };
}

/**
 * First project note: Taller sailors can lean their torso farther outboard past the gunwale,
 * which creates a longer lever arm and much more righting torque in gusts!
 */
export function computeMaxHikingLeverM(heightCm: number): number {
  const heightM = clamp(heightCm, 145, 210) / 100;
  return 0.58 + 0.58 * (heightM / 1.75);
}

/**
 * Maximum righting moment (N·m) achievable by the sailor at full hike.
 */
export function computeMaxSailorRightingMomentNm(weightKg: number, heightCm: number): number {
  return weightKg * GRAVITY * computeMaxHikingLeverM(heightCm);
}

/**
 * Computes spatial + temporal true wind (direction in deg "from", speed in m/s) at world position (x, z, t).
 */
export function sampleTrueWind(
  setup: SailorSetup,
  x: number,
  z: number,
  timeSec: number,
  enableDynamicWind = true,
): { windDirRad: number; windDirDeg: number; windSpeedMs: number; windKnots: number; puffFactor: number } {
  const baseDirRad = (setup.baseWindDirDeg * Math.PI) / 180;
  if (!enableDynamicWind) {
    const speedMs = setup.baseWindKnots * MS_PER_KNOT;
    return {
      windDirRad: baseDirRad,
      windDirDeg: normalizeDeg360(setup.baseWindDirDeg),
      windSpeedMs: speedMs,
      windKnots: setup.baseWindKnots,
      puffFactor: 0,
    };
  }

  const gustTravel = z * 0.011 - timeSec * 0.28;
  const crossWave = x * 0.014 + timeSec * 0.06;

  const shiftDeg =
    Math.sin(timeSec * 0.115 + x * 0.0045) * 7.2 +
    Math.cos(timeSec * 0.052 - z * 0.0035) * 4.0;

  const puffSignal =
    Math.sin(gustTravel) * 0.55 +
    Math.cos(gustTravel * 0.53 + crossWave) * 0.45;
  const puffMultiplier = 1 + puffSignal * 0.18;

  const windKnots = clamp(setup.baseWindKnots * puffMultiplier, 3.5, 32);
  const windDirDeg = normalizeDeg360(setup.baseWindDirDeg + shiftDeg);
  return {
    windDirRad: (windDirDeg * Math.PI) / 180,
    windDirDeg,
    windSpeedMs: windKnots * MS_PER_KNOT,
    windKnots,
    puffFactor: puffSignal,
  };
}

export function classifyPointOfSail(absTwaDeg: number): PointOfSail {
  if (absTwaDeg < 34) return 'In Irons';
  if (absTwaDeg < 58) return 'Close-Hauled';
  if (absTwaDeg < 80) return 'Close Reach';
  if (absTwaDeg < 112) return 'Beam Reach';
  if (absTwaDeg < 152) return 'Broad Reach';
  return 'Running';
}

/**
 * Computes recommended dinghy racing trim targets (0..1) for Vang, Downhaul, and Outhaul.
 * Automatically eases outhaul slightly in steeper chop (> 0.5m) for extra grunt through waves.
 */
export function computeRecommendedRigTrim(
  absTwaDeg: number,
  windKnots: number,
  setup: SailorSetup,
): RecommendedTrim {
  const rig = DINGHY_RIG_SPECS[setup.rigClass];
  const maxRm = computeMaxSailorRightingMomentNm(setup.weightKg, setup.heightCm);
  const rigDemand = rig.sailAreaM2 * rig.ceHeightM;
  const baselineDemand = 5.76 * 2.34;
  const baselineRm = 72 * GRAVITY * computeMaxHikingLeverM(178);
  const depowerBias = clamp(((rigDemand / baselineDemand) / (maxRm / baselineRm) - 1) * 0.22, -0.14, 0.24);

  const windNorm = clamp((windKnots - 6) / 14 + depowerBias, 0, 1.15);
  const upwindWeight = 1 - clamp((absTwaDeg - 58) / 77, 0, 1);
  const runWeight = clamp((absTwaDeg - 115) / 40, 0, 1);
  const chopOuthaulEase = clamp((setup.waveHeightM - 0.5) * 0.1, 0, 0.14);

  const upwindVang = clamp(0.18 + windNorm * 0.78, 0.12, 0.98);
  const downwindVang = clamp(0.46 - Math.max(0, windKnots - 13) * 0.022 - runWeight * 0.12, 0.18, 0.52);
  const vang = clamp(downwindVang + (upwindVang - downwindVang) * upwindWeight, 0.1, 0.98);

  const upwindDownhaul = clamp((windNorm - 0.16) * 1.05, 0.05, 0.96);
  const downhaul = clamp(0.05 + (upwindDownhaul - 0.05) * upwindWeight, 0.04, 0.96);

  const upwindOuthaul = clamp(0.28 + windNorm * 0.72 - chopOuthaulEase, 0.22, 0.96);
  const downwindOuthaul = clamp(0.26 - runWeight * 0.11, 0.12, 0.35);
  const outhaul = clamp(downwindOuthaul + (upwindOuthaul - downwindOuthaul) * upwindWeight, 0.12, 0.96);

  return { vang, downhaul, outhaul };
}

export function createInitialBoatState(
  setup: SailorSetup,
  spawnOverride?: { x: number; z: number; headingRad?: number },
): BoatState {
  const legs = getCourseLegs(setup.courseMode);
  const firstLeg = legs[0];
  const mark0 = COURSE_MARKS[firstLeg.markIndex];
  const isRaceMode = setup.courseMode === 'olympic' || setup.courseMode === 'fleet';

  // In Olympic / Fleet racing, spawn leeward of the start line (z = 98) during the 5-minute Rule 26 sequence
  const spawnX = spawnOverride?.x ?? (isRaceMode ? 16 : 18);
  const spawnZ = spawnOverride?.z ?? (isRaceMode ? 114 : 52);
  const heading = spawnOverride?.headingRad ?? (312 * Math.PI) / 180;
  const initialSpeedMs = clamp(setup.baseWindKnots * 0.24, 2.0, 4.2);
  const vx = Math.sin(heading) * initialSpeedMs;
  const vz = -Math.cos(heading) * initialSpeedMs;

  const dx = mark0.x - spawnX;
  const dz = mark0.z - spawnZ;

  return {
    x: spawnX,
    z: spawnZ,
    vx,
    vz,
    heading,
    yawRate: 0,
    rudderAngle: 0,
    heelAngle: -0.06,
    heelVel: 0,
    pitchAngle: 0.01,
    pitchVel: 0,
    boomAngle: -0.35,
    sailCamber: 0.11,
    sailDraftPos: 0.41,
    sailTwist: 0.16,
    mastBend: 0.22,
    luffing: 0,
    controls: {
      mainsheet: 0.76,
      vang: 0.45,
      downhaul: 0.25,
      outhaul: 0.55,
      centreboard: 0.95,
    },
    autoTrim: {
      vang: false,
      downhaul: false,
      outhaul: false,
    },
    recommendedTrim: computeRecommendedRigTrim(48, setup.baseWindKnots, setup),
    body: {
      lateral: 0.55,
      foreAft: 0.12,
    },
    speedKnots: initialSpeedMs * KNOTS_PER_MS,
    forwardSpeedMs: initialSpeedMs,
    leewayDeg: 2.5,
    vmgKnots: initialSpeedMs * Math.cos((48 * Math.PI) / 180) * KNOTS_PER_MS,
    trueWindKnots: setup.baseWindKnots,
    trueWindDirDeg: setup.baseWindDirDeg,
    twaDeg: 48,
    awaDeg: 33,
    awsKnots: setup.baseWindKnots * 1.24,
    pointOfSail: 'Close-Hauled',
    sailEfficiency: 0.88,
    weatherHelm: 0.06,
    rightingMomentNm: 450,
    heelingMomentNm: 410,
    isPlaning: false,
    isSurfingWave: false,
    isCapsized: false,
    capsizeDurationSec: 0,
    telltaleWindward: 0.95,
    telltaleLeeward: 0.95,
    activeLegIndex: 0,
    totalLegs: legs.length,
    activeLegLabel: firstLeg.label,
    activeMarkIndex: firstLeg.markIndex,
    marksRounded: 0,
    lapsCompleted: 0,
    racePhase: isRaceMode ? 'prestart' : 'racing',
    startCountdownSec: isRaceMode ? 300 : 0,
    raceElapsedSec: 0,
    isOcs: false,
    classFlagUp: isRaceMode,
    prepFlagUp: false,
    finishFlagUp: false,
    lastRule26SignalId: null,
    lastRule26Label: isRaceMode ? '5:00 Warning · Class Flag UP' : null,
    startLineDistM: spawnZ - START_FINISH_LINE.z,
    raceFinished: false,
    raceFinishTimeSec: null,
    raceRank: 1,
    totalRacers: setup.courseMode === 'fleet' ? 6 : 1,
    sessionTimeSec: 0,
    topSpeedKnots: initialSpeedMs * KNOTS_PER_MS,
    distanceToMarkM: Math.hypot(dx, dz),
    bearingToMarkDeg: normalizeDeg360((Math.atan2(dx, -dz) * 180) / Math.PI),
    lastTackSide: 1,
    rollTackPulse: 0,
    prevBoomSide: -1,
    sheetTugTimerSec: 0,
  };
}

export interface StepPhysicsResult extends CollisionCheckResult {
  hitGybeSnag: boolean;
  rule26Signal: Rule26SignalEvent | null;
  crossedFinish: boolean;
}

function isBoatOnCourseSide(state: BoatState): boolean {
  return (
    state.z < START_FINISH_LINE.z &&
    state.x >= START_FINISH_LINE.pinX - 12 &&
    state.x <= START_FINISH_LINE.committeeX + 12
  );
}

/**
 * Jumps or fast-forwards the RRS Rule 26 countdown cleanly to `targetSec` (e.g. 15s or 0s)
 * and synchronizes Committee Boat signal flags & starting gun state.
 */
export function jumpStartCountdown(state: BoatState, targetSec: number): Rule26SignalEvent | null {
  const clamped = clamp(targetSec, 0, 300);
  state.startCountdownSec = clamped;
  state.startLineDistM = state.z - START_FINISH_LINE.z;

  if (clamped > 240) {
    state.racePhase = 'prestart';
    state.classFlagUp = true;
    state.prepFlagUp = false;
    state.lastRule26SignalId = 'warning_5';
    state.lastRule26Label = '5:00 Warning · Class Flag UP';
    return null;
  }
  if (clamped > 60) {
    state.racePhase = 'prestart';
    state.classFlagUp = true;
    state.prepFlagUp = true;
    state.lastRule26SignalId = 'prep_4';
    state.lastRule26Label = '4:00 Prep · P Flag UP';
    return null;
  }
  if (clamped > 0) {
    state.racePhase = 'prestart';
    state.classFlagUp = true;
    state.prepFlagUp = false;
    state.lastRule26SignalId = 'one_min_1';
    state.lastRule26Label = '1:00 One-Min · P Flag DOWN';
    return null;
  }

  // Starting gun at 0:00
  state.racePhase = 'racing';
  state.raceElapsedSec = 0;
  state.classFlagUp = false;
  state.prepFlagUp = false;
  if (isBoatOnCourseSide(state)) {
    state.isOcs = true;
    state.lastRule26SignalId = 'ocs_recall';
    state.lastRule26Label = 'OCS · Over Early! Dip Below Line';
    return {
      id: 'ocs_recall',
      label: 'OCS · Over Early! Dip Below Line',
      sound: 'recall',
      classFlagUp: false,
      prepFlagUp: false,
      finishFlagUp: state.finishFlagUp,
    };
  }
  state.isOcs = false;
  state.lastRule26SignalId = 'start_0';
  state.lastRule26Label = '0:00 START · Class Flag DOWN';
  return {
    id: 'start_0',
    label: '0:00 START · Class Flag DOWN',
    sound: 'short',
    classFlagUp: false,
    prepFlagUp: false,
    finishFlagUp: state.finishFlagUp,
  };
}

function advanceRule26Sequence(state: BoatState, mode: CourseMode, dt: number): Rule26SignalEvent | null {
  state.startLineDistM = state.z - START_FINISH_LINE.z;

  if (mode === 'practice') {
    state.racePhase = 'racing';
    state.startCountdownSec = 0;
    state.classFlagUp = false;
    state.prepFlagUp = false;
    state.finishFlagUp = false;
    state.isOcs = false;
    state.raceElapsedSec += dt;
    return null;
  }

  if (state.racePhase === 'finished') {
    return null;
  }

  if (state.racePhase === 'prestart') {
    // Emit initial 5:00 Warning signal horn on first active play step
    if (state.lastRule26SignalId === null && state.startCountdownSec > 295) {
      state.classFlagUp = true;
      state.prepFlagUp = false;
      state.lastRule26SignalId = 'warning_5';
      state.lastRule26Label = '5:00 Warning · Class Flag UP';
      return {
        id: 'warning_5',
        label: '5:00 Warning · Class Flag UP',
        sound: 'short',
        classFlagUp: true,
        prepFlagUp: false,
        finishFlagUp: false,
      };
    }

    const prevCd = state.startCountdownSec;
    state.startCountdownSec = Math.max(0, prevCd - dt);

    if (prevCd > 240 && state.startCountdownSec <= 240) {
      state.classFlagUp = true;
      state.prepFlagUp = true;
      state.lastRule26SignalId = 'prep_4';
      state.lastRule26Label = '4:00 Prep · P Flag UP';
      return {
        id: 'prep_4',
        label: '4:00 Prep · P Flag UP',
        sound: 'short',
        classFlagUp: true,
        prepFlagUp: true,
        finishFlagUp: false,
      };
    }

    if (prevCd > 60 && state.startCountdownSec <= 60) {
      state.classFlagUp = true;
      state.prepFlagUp = false;
      state.lastRule26SignalId = 'one_min_1';
      state.lastRule26Label = '1:00 One-Min · P Flag DOWN';
      return {
        id: 'one_min_1',
        label: '1:00 One-Min · P Flag DOWN',
        sound: 'long',
        classFlagUp: true,
        prepFlagUp: false,
        finishFlagUp: false,
      };
    }

    if (prevCd > 0 && state.startCountdownSec <= 0) {
      state.racePhase = 'racing';
      state.raceElapsedSec = 0;
      state.classFlagUp = false;
      state.prepFlagUp = false;
      if (isBoatOnCourseSide(state)) {
        state.isOcs = true;
        state.lastRule26SignalId = 'ocs_recall';
        state.lastRule26Label = 'OCS · Over Early! Dip Below Line';
        return {
          id: 'ocs_recall',
          label: 'OCS · Over Early! Dip Below Line',
          sound: 'recall',
          classFlagUp: false,
          prepFlagUp: false,
          finishFlagUp: false,
        };
      }
      state.isOcs = false;
      state.lastRule26SignalId = 'start_0';
      state.lastRule26Label = '0:00 START · Class Flag DOWN';
      return {
        id: 'start_0',
        label: '0:00 START · Class Flag DOWN',
        sound: 'short',
        classFlagUp: false,
        prepFlagUp: false,
        finishFlagUp: false,
      };
    }
    return null;
  }

  // Racing phase
  state.raceElapsedSec += dt;
  if (state.isOcs && state.z >= START_FINISH_LINE.z + 1.5) {
    state.isOcs = false;
    state.lastRule26Label = 'OCS Cleared · Racing!';
  }
  return null;
}

/** Clears a transom-corner mainsheet snag after a slack gybe */
export function clearGybeSnag(state: BoatState): void {
  state.controls.mainsheet = Math.max(state.controls.mainsheet, 0.38);
  state.sheetTugTimerSec = 1.6;
  state.prevBoomSide = state.boomAngle >= 0 ? 1 : -1;
  state.yawRate = 0;
  state.vx *= 0.65;
  state.vz *= 0.65;
}

/** Right a capsized dinghy smoothly */
export function rightCapsizedBoat(state: BoatState): void {
  state.isCapsized = false;
  state.capsizeDurationSec = 0;
  state.heelAngle = 0;
  state.heelVel = 0;
  state.pitchAngle = 0;
  state.pitchVel = 0;
  state.body.lateral = 0;
  state.body.foreAft = 0;
  state.controls.mainsheet = Math.min(state.controls.mainsheet, 0.35);
  state.vx *= 0.25;
  state.vz *= 0.25;
}

/**
 * Pure physics integration step (dt clamped <= 0.05s).
 * First project note: Breaking the step into wind -> sail trim -> foil/hull forces -> roll/pitch/yaw
 * kept the math easy for me to test and tune without needing any external physics library!
 */
export function stepDinghyPhysics(
  state: BoatState,
  setup: SailorSetup,
  inputs: ControlInputs,
  rawDt: number,
  options?: {
    enableDynamicWind?: boolean;
    autoDemoPilot?: boolean;
    performanceScale?: number;
    worldTimeSec?: number;
  },
): StepPhysicsResult {
  sanitizeBoatState(state);
  const dt = clamp(rawDt, 0.001, 0.05);
  const enableDynamicWind = options?.enableDynamicWind ?? true;
  const autoDemoPilot = options?.autoDemoPilot ?? false;
  const performanceScale = options?.performanceScale ?? 1.0;
  const worldTimeSec = options?.worldTimeSec ?? state.sessionTimeSec;

  state.sessionTimeSec += dt;
  state.sheetTugTimerSec = Math.max(0, state.sheetTugTimerSec - dt);
  const prevZ = state.z;
  const rig = DINGHY_RIG_SPECS[setup.rigClass];
  const rule26Signal = autoDemoPilot ? null : advanceRule26Sequence(state, setup.courseMode, dt);

  // 1. Sample true wind
  const wind = sampleTrueWind(setup, state.x, state.z, state.sessionTimeSec, enableDynamicWind);
  state.trueWindKnots = wind.windKnots;
  state.trueWindDirDeg = wind.windDirDeg;

  const twVelX = -Math.sin(wind.windDirRad) * wind.windSpeedMs;
  const twVelZ = Math.cos(wind.windDirRad) * wind.windSpeedMs;

  // Boat axes in world XZ
  const fwdX = Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  const rightX = Math.cos(state.heading);
  const rightZ = Math.sin(state.heading);

  // 2. Apply player inputs (smooth, responsive, and approachable for Masters & new helms)
  if (autoDemoPilot) {
    const targetHeading = (310 * Math.PI) / 180 + Math.sin(state.sessionTimeSec * 0.24) * 0.06;
    const hErr = normalizeAngleRad(targetHeading - state.heading);
    state.rudderAngle += (clamp(hErr * 1.1, -0.32, 0.32) - state.rudderAngle) * Math.min(1, dt * 5);
    state.controls.mainsheet = 0.76;
    state.controls.vang = 0.48;
    state.controls.downhaul = 0.3;
    state.controls.outhaul = 0.58;
    state.controls.centreboard = 0.95;
    const targetHike = clamp(0.45 + (setup.baseWindKnots - 10) * 0.04, 0.2, 0.95);
    state.body.lateral += (targetHike - state.body.lateral) * Math.min(1, dt * 3.5);
    state.body.foreAft += (0.12 - state.body.foreAft) * Math.min(1, dt * 3.5);
  } else if (!state.isCapsized) {
    const maxRudder = 0.65; // ~37°
    const steerInput = (inputs.steerRight ? 1 : 0) - (inputs.steerLeft ? 1 : 0);
    if (steerInput !== 0) {
      state.rudderAngle = clamp(state.rudderAngle + steerInput * 1.55 * dt, -maxRudder, maxRudder);
    } else if (inputs.rudderTarget !== null && inputs.rudderTarget !== undefined) {
      const targetRad = clamp(inputs.rudderTarget, -1, 1) * maxRudder;
      state.rudderAngle += (targetRad - state.rudderAngle) * Math.min(1, dt * 11);
    } else {
      // Return rudder cleanly to dead-center when hands-off so real CE/CLR sail-trim & heel steering shines
      state.rudderAngle += (0 - state.rudderAngle) * Math.min(1, dt * 6.0);
    }

    const sheetRate = 0.62;
    const lineRate = 0.5;
    const boardRate = 0.52;

    const prevMainsheet = state.controls.mainsheet;
    if (inputs.sheetIn) state.controls.mainsheet = clamp(state.controls.mainsheet + sheetRate * dt, 0, 1);
    if (inputs.sheetEase) state.controls.mainsheet = clamp(state.controls.mainsheet - sheetRate * dt, 0, 1);
    if (inputs.sheetIn || state.controls.mainsheet - prevMainsheet > 0.002) {
      state.sheetTugTimerSec = 1.45;
    }

    if (inputs.vangTighten) state.controls.vang = clamp(state.controls.vang + lineRate * dt, 0, 1);
    if (inputs.vangEase) state.controls.vang = clamp(state.controls.vang - lineRate * dt, 0, 1);

    if (inputs.downhaulTighten) state.controls.downhaul = clamp(state.controls.downhaul + lineRate * dt, 0, 1);
    if (inputs.downhaulEase) state.controls.downhaul = clamp(state.controls.downhaul - lineRate * dt, 0, 1);

    if (inputs.outhaulTighten) state.controls.outhaul = clamp(state.controls.outhaul + lineRate * dt, 0, 1);
    if (inputs.outhaulEase) state.controls.outhaul = clamp(state.controls.outhaul - lineRate * dt, 0, 1);

    if (inputs.boardDown) state.controls.centreboard = clamp(state.controls.centreboard + boardRate * dt, 0.15, 1);
    if (inputs.boardUp) state.controls.centreboard = clamp(state.controls.centreboard - boardRate * dt, 0.15, 1);

    // Smooth IJKL body trim
    const bodyLatRate = 1.35;
    const bodyForeRate = 1.15;
    const latInput = (inputs.bodyStarboard ? 1 : 0) - (inputs.bodyPort ? 1 : 0);
    const foreInput = (inputs.bodyForward ? 1 : 0) - (inputs.bodyAft ? 1 : 0);

    if (latInput !== 0) {
      state.body.lateral = clamp(state.body.lateral + latInput * bodyLatRate * dt, -1, 1);
    }
    if (foreInput !== 0) {
      state.body.foreAft = clamp(state.body.foreAft + foreInput * bodyForeRate * dt, -1, 1);
    }
  }

  // 3. True & Apparent Wind Angles in boat frame
  const twFromX = -twVelX;
  const twFromZ = -twVelZ;
  const twFwd = twFromX * fwdX + twFromZ * fwdZ;
  const twRight = twFromX * rightX + twFromZ * rightZ;
  const twaRad = Math.atan2(twRight, twFwd);
  const twaDeg = (twaRad * 180) / Math.PI;
  const absTwaDeg = Math.abs(twaDeg);
  state.twaDeg = twaDeg;
  state.pointOfSail = classifyPointOfSail(absTwaDeg);

  // Recommended trim + Auto Trim drive
  const rec = computeRecommendedRigTrim(absTwaDeg, wind.windKnots, setup);
  state.recommendedTrim = rec;
  if (!autoDemoPilot && !state.isCapsized) {
    const autoRate = Math.min(1, dt * 2.8);
    if (state.autoTrim.vang) {
      state.controls.vang += (rec.vang - state.controls.vang) * autoRate;
    }
    if (state.autoTrim.downhaul) {
      state.controls.downhaul += (rec.downhaul - state.controls.downhaul) * autoRate;
    }
    if (state.autoTrim.outhaul) {
      state.controls.outhaul += (rec.outhaul - state.controls.outhaul) * autoRate;
    }
  }

  // Apparent wind
  const awVelX = twVelX - state.vx;
  const awVelZ = twVelZ - state.vz;
  const awSpeedMs = Math.hypot(awVelX, awVelZ);
  const awFromX = -awVelX;
  const awFromZ = -awVelZ;
  const awFwd = awFromX * fwdX + awFromZ * fwdZ;
  const awRight = awFromX * rightX + awFromZ * rightZ;
  const awaRad = Math.atan2(awRight, awFwd);
  const awaDeg = (awaRad * 180) / Math.PI;
  state.awaDeg = awaDeg;
  state.awsKnots = awSpeedMs * KNOTS_PER_MS;

  // Roll-tack boost
  const currentTackSide = awaRad >= 0 ? 1 : -1;
  if (currentTackSide !== state.lastTackSide && absTwaDeg < 88 && state.forwardSpeedMs > 1.0) {
    if (Math.abs(state.heelVel) > 0.22 || Math.abs(state.body.lateral) > 0.3) {
      state.rollTackPulse = 0.65;
    }
    state.lastTackSide = currentTackSide;
  }
  state.rollTackPulse = Math.max(0, state.rollTackPulse - dt * 0.85);

  // 4. Sail Shape from Vang, Downhaul, Outhaul, and Mast Bend
  const { mainsheet, vang, downhaul, outhaul, centreboard } = state.controls;
  const windLoadFactor = clamp((awSpeedMs - 3) / 10, 0, 1);
  const mastFlexFactor = 1.18 - rig.mastStiffness * 0.32;
  const mastBend = clamp(
    (vang * 0.45 + downhaul * 0.35 + windLoadFactor * 0.25) * mastFlexFactor,
    0,
    1,
  );
  state.mastBend = mastBend;

  const sailCamber = clamp(0.165 - outhaul * 0.08 - mastBend * 0.045, 0.045, 0.175);
  state.sailCamber = sailCamber;

  const sailDraftPos = clamp(0.47 - downhaul * 0.14 + windLoadFactor * 0.02, 0.30, 0.50);
  state.sailDraftPos = sailDraftPos;

  const sheetOpen = 1 - mainsheet;
  const sailTwist = clamp(
    0.05 + sheetOpen * (1 - vang * 0.78) * 0.36 + downhaul * 0.08 - vang * 0.06,
    0.04,
    0.44,
  );
  state.sailTwist = sailTwist;

  // 5. Boom Angle Physics
  // Note for learning: When wind blows from Starboard (+awaRad), the boom swings to Port (-X, leewardSign = -1).
  const maxBoomAngleRad = ((86 - mainsheet * 80) * Math.PI) / 180;
  const leewardSign = awaRad >= 0 ? -1 : 1;
  const absAwa = Math.abs(awaRad);
  const unconstrainedBoom = leewardSign * Math.min(absAwa, Math.PI * 0.52);
  const targetBoomAngle = clamp(unconstrainedBoom, -maxBoomAngleRad, maxBoomAngleRad);
  const boomResponse = 5.6 + windLoadFactor * 4.2;
  state.boomAngle += (targetBoomAngle - state.boomAngle) * Math.min(1, dt * boomResponse);

  const newBoomSide = state.boomAngle >= 0 ? 1 : -1;
  const boomFlipped = state.prevBoomSide !== 0 && newBoomSide !== state.prevBoomSide;
  state.prevBoomSide = newBoomSide;

  let hitGybeSnag = false;
  if (
    boomFlipped &&
    absTwaDeg > 130 &&
    state.forwardSpeedMs > 1.7 &&
    wind.windKnots >= 8.5 &&
    !autoDemoPilot &&
    !inputs.sheetIn &&
    mainsheet < 0.36 &&
    state.sheetTugTimerSec <= 0
  ) {
    hitGybeSnag = true;
    state.yawRate += newBoomSide * 0.65;
    state.vx *= 0.85;
    state.vz *= 0.85;
  }

  // 6. Capsize early exit
  if (state.isCapsized) {
    state.capsizeDurationSec += dt;
    state.vx *= Math.exp(-3.2 * dt);
    state.vz *= Math.exp(-3.2 * dt);
    state.x += state.vx * dt;
    state.z += state.vz * dt;
    const capsizeCol = resolveDinghyCollisions(state, worldTimeSec);
    state.yawRate *= Math.exp(-4.0 * dt);
    state.heelAngle += (Math.sign(state.heelAngle || 1) * 1.48 - state.heelAngle) * Math.min(1, dt * 3);
    state.luffing = 0.2;
    state.sailEfficiency = 0;
    state.isPlaning = false;
    state.isSurfingWave = false;
    state.forwardSpeedMs = state.vx * fwdX + state.vz * fwdZ;
    state.speedKnots = Math.hypot(state.vx, state.vz) * KNOTS_PER_MS;
    state.vmgKnots = 0;
    const crossedFinish = updateCourseProgress(state, setup.courseMode, prevZ);
    sanitizeBoatState(state);
    return { ...capsizeCol, hitGybeSnag: false, rule26Signal, crossedFinish };
  }
  state.capsizeDurationSec = 0;

  // 7. Aerodynamic Lift & Drag
  // FIXED SIGN BUG: boomAngle carries `leewardSign`, so multiplying by `+leewardSign`
  // yields the positive angle between boat centerline and boom (0..86 deg)!
  const effectiveBoomFromAft = leewardSign * state.boomAngle;
  const rawAoA = absAwa - effectiveBoomFromAft;
  const luffing = rawAoA < 0.11 ? clamp((0.11 - rawAoA) / 0.11, 0, 1) : 0;
  state.luffing = luffing;

  state.telltaleWindward = clamp((rawAoA - 0.08) / 0.12, 0, 1);
  state.telltaleLeeward = absAwa < 2.2 ? clamp((0.68 - rawAoA) / 0.22, 0, 1) : 0.68;

  const cosHeel = Math.cos(clamp(state.heelAngle, -1.3, 1.3));
  const projectedArea = rig.sailAreaM2 * Math.pow(Math.max(0.2, cosHeel), 1.3);
  const dynPressure = 0.5 * AIR_DENSITY * awSpeedMs * awSpeedMs * projectedArea;

  const camberBonus = 0.84 + sailCamber * 2.3;
  const twistDepower = 1 - sailTwist * 0.36;

  let cl = 0;
  let cd = 0.07;
  if (rawAoA > 0.02) {
    if (rawAoA < 0.62) {
      // Attached airfoil lift peaking smoothly between 12° and 24° angle of attack
      const normA = rawAoA / 0.38;
      cl = 1.56 * Math.sin(clamp(normA, 0, 1.45) * (Math.PI / 2)) * camberBonus * twistDepower;
      cd = 0.075 + 0.30 * rawAoA * rawAoA + sailCamber * 0.35;
    } else {
      // Stalled / downwind bluff-body parachute regime (great downwind push!)
      const stallT = clamp((rawAoA - 0.62) / 1.0, 0, 1);
      cl = (1.18 * (1 - stallT) + 0.20 * Math.sin(rawAoA * 2)) * camberBonus * twistDepower;
      cd = 0.28 + 1.18 * Math.sin(clamp(rawAoA, 0, Math.PI * 0.52)) * (0.88 + sailCamber * 1.4);
    }
  } else {
    cl = -0.10;
    cd = 0.12 + luffing * 0.16;
  }

  const idealCl = absAwa < 0.5 ? 0 : absAwa < 2.1 ? 1.45 : 1.15;
  state.sailEfficiency =
    absAwa < 0.5
      ? 0
      : absAwa < 2.1
        ? clamp((cl / Math.max(0.5, idealCl)) * (1 - luffing * 0.7), 0, 1)
        : clamp((cd / 1.2) * (1 - Math.abs(rawAoA - 1.35) * 0.42), 0, 1);

  const flowFwd = -Math.cos(awaRad);
  const flowRight = -Math.sin(awaRad);
  const liftFwd = Math.sin(absAwa);
  const liftRight = -Math.cos(absAwa) * (awaRad >= 0 ? 1 : -1);

  const liftForce = dynPressure * cl;
  const dragForce = dynPressure * cd;

  let aeroFwdForce = (liftForce * liftFwd + dragForce * flowFwd) * performanceScale;
  const aeroSideForce = liftForce * liftRight + dragForce * flowRight;

  if (state.rollTackPulse > 0) {
    aeroFwdForce += state.rollTackPulse * 95;
  }

  // 8. Coastal Chop Wave Surface Slope, Slamming & Downwind Wave Surfing!
  const waveSlope = sampleWaveSlope(state.x, state.z, state.sessionTimeSec, setup.waveHeightM);
  const slopeFwd = waveSlope.dhdx * fwdX + waveSlope.dhdz * fwdZ;
  const slopeRight = waveSlope.dhdx * rightX + waveSlope.dhdz * rightZ;

  const totalMassKg = HULL_MASS_KG + setup.weightKg;
  const fwdSpeed = state.vx * fwdX + state.vz * fwdZ;
  const sideSpeed = state.vx * rightX + state.vz * rightZ;
  state.forwardSpeedMs = fwdSpeed;

  const waveSurfForce = -slopeFwd * totalMassKg * GRAVITY * 0.52;
  const upwindSlamDrag =
    slopeFwd > 0.04 && fwdSpeed > 1.2
      ? slopeFwd * fwdSpeed * fwdSpeed * (7 + setup.waveHeightM * 8) * (1 - clamp(sailCamber * 2.2, 0, 0.35))
      : 0;
  state.isSurfingWave = setup.waveHeightM >= 0.4 && slopeFwd < -0.045 && fwdSpeed > 3.5;

  // 9. Hydrodynamics (Hull Drag, Planing, Centreboard Lateral Resistance, Leeway)
  const displacementRatio = totalMassKg / 131;
  const speedRatio = clamp(fwdSpeed / 5.2, 0, 1.5);
  const optimalForeAft = 0.38 - speedRatio * 0.88 - clamp(setup.waveHeightM * 0.12, 0, 0.22);
  const trimMismatch = Math.abs(state.body.foreAft - optimalForeAft);
  const pitchDragMultiplier = 1 + trimMismatch * 0.13;

  const planingScore =
    clamp((fwdSpeed - 3.6) / 1.4, 0, 1) *
    clamp((0.30 - state.body.foreAft) / 0.75, 0.3, 1) *
    clamp(1 - Math.abs(state.heelAngle) * 1.2, 0.35, 1);
  state.isPlaning = (planingScore > 0.4 && fwdSpeed > 4.0) || (state.isSurfingWave && fwdSpeed > 4.2);

  const absFwd = Math.abs(fwdSpeed);
  const waveHump =
    absFwd > 2.2
      ? Math.exp(-Math.pow((absFwd - 4.35) / 1.1, 2)) * 18 * displacementRatio * (1 - planingScore * 0.65)
      : 0;

  const boardDragCoeff = 1.4 + centreboard * 2.4;
  const heelDragMultiplier = 1 + Math.pow(Math.abs(state.heelAngle), 2) * 0.72;
  const rudderDragCoeff = Math.abs(state.rudderAngle) * Math.abs(state.rudderAngle) * 4.5;
  // Flat transom creates massive hydrodynamic drag if pushed backwards, preventing unrealistic astern speed!
  const reverseTransomPenalty = fwdSpeed < 0 ? 5.2 : 1.0;

  const baseDragCoeff =
    (10.6 * Math.pow(displacementRatio, 0.65) + boardDragCoeff + rudderDragCoeff) *
    pitchDragMultiplier *
    heelDragMultiplier *
    reverseTransomPenalty *
    (1 - planingScore * 0.30);

  const hydroFwdDrag = Math.sign(fwdSpeed) * (baseDragCoeff * absFwd * absFwd + waveHump + 2.8 * absFwd);

  const boardLateralFactor = 0.22 + Math.pow(centreboard, 1.35) * 0.94;
  const hydroSideForce =
    -sideSpeed * (46 + absFwd * 165 * boardLateralFactor) -
    Math.sign(sideSpeed) * sideSpeed * sideSpeed * 125 * boardLateralFactor;

  const netFwdForce = aeroFwdForce + waveSurfForce - hydroFwdDrag - upwindSlamDrag;
  const netSideForce = aeroSideForce + hydroSideForce;

  const newFwdSpeed = clamp(fwdSpeed + (netFwdForce / totalMassKg) * dt, -0.55, 12.5);
  const newSideSpeed = sideSpeed + (netSideForce / totalMassKg) * dt;

  state.vx = newFwdSpeed * fwdX + newSideSpeed * rightX;
  state.vz = newFwdSpeed * fwdZ + newSideSpeed * rightZ;
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Keep boat inside wide scenic coastal bay (650m radius)
  const distFromCenter = Math.hypot(state.x, state.z);
  if (distFromCenter > 620) {
    const pushBack = (distFromCenter - 620) / distFromCenter;
    state.x -= state.x * pushBack * 0.2;
    state.z -= state.z * pushBack * 0.2;
  }

  // Solid collision detection & physical separation against coastal rocks, islands, seawall & Safety RIB
  const collisionResult = resolveDinghyCollisions(state, worldTimeSec);

  // 10. Heeling Moment vs Righting Moment (Forgiving & Enjoyable Masters Stability!)
  const effectiveCeHeight = rig.ceHeightM * (1 - downhaul * 0.12 - sailTwist * 0.18);
  const heelingMomentNm = aeroSideForce * effectiveCeHeight * Math.max(0.25, cosHeel);

  const maxLeverM = computeMaxHikingLeverM(setup.heightCm);
  const sailorLeverM = state.body.lateral * maxLeverM;
  const sailorTorqueNm = setup.weightKg * GRAVITY * sailorLeverM * Math.cos(state.heelAngle * 0.65);

  const absHeel = Math.abs(state.heelAngle);
  const gunwaleReserve =
    absHeel > 0.28 ? Math.sin(clamp((absHeel - 0.28) * 1.9, 0, Math.PI * 0.88)) * 290 : 0;
  const hullRightingNm =
    -Math.sign(state.heelAngle) *
    (Math.sin(absHeel) * (585 * displacementRatio) * Math.max(0.24, Math.cos(absHeel * 0.74)) + gunwaleReserve);

  const waveRollTorque = -slopeRight * 165;

  let deathRollTorque = 0;
  if (absTwaDeg > 152 && wind.windKnots > 14 && !autoDemoPilot) {
    const instability = (vang * 0.55 + centreboard * 0.45) * ((wind.windKnots - 14) / 10);
    deathRollTorque = Math.sin(state.sessionTimeSec * 2.1) * instability * 95;
  }

  state.heelingMomentNm = Math.abs(heelingMomentNm);
  state.rightingMomentNm = Math.abs(sailorTorqueNm);

  const rollInertia = 148 + setup.weightKg * 1.1;
  const rollDamping = 360 + centreboard * 135;
  const netRollTorque =
    heelingMomentNm + sailorTorqueNm + hullRightingNm + waveRollTorque + deathRollTorque - state.heelVel * rollDamping;

  state.heelVel += (netRollTorque / rollInertia) * dt;
  state.heelAngle += state.heelVel * dt;

  // Capsize threshold (~73° = 1.28 rad)
  if (!autoDemoPilot && Math.abs(state.heelAngle) > 1.28) {
    state.isCapsized = true;
    state.heelVel = 0;
  } else {
    state.heelAngle = clamp(state.heelAngle, -1.24, 1.24);
  }

  // 11. Pitch Physics (Fore-Aft Weight + Planing Lift + Wave-Face Pitching)
  const wavePitchRad = clamp(Math.atan(slopeFwd) * 0.85, -0.22, 0.24);
  const targetPitch = clamp(
    -state.body.foreAft * 0.08 +
      planingScore * 0.095 +
      wavePitchRad -
      clamp((absFwd - 4.8) * 0.02 * Math.max(0, state.body.foreAft), 0, 0.06),
    -0.24,
    0.28,
  );
  const pitchAccel = (targetPitch - state.pitchAngle) * 16 - state.pitchVel * 6.8;
  state.pitchVel += pitchAccel * dt;
  state.pitchAngle = clamp(state.pitchAngle + state.pitchVel * dt, -0.26, 0.30);

  // 12. Yaw Physics (Rudder + Real CE-vs-CLR Sail Trim & Heel-Induced Rudderless Steering!)
  // First project note: Real dinghy sailors practice "rudderless sailing" by balancing Centre of
  // Effort (CE) against Centre of Lateral Resistance (CLR):
  //  - Sheet IN -> boom pulls aft -> CE moves behind CLR -> Weather Helm (bow turns UP into wind)
  //  - Ease OUT -> boom swings forward -> CE moves ahead of CLR + forward mast/luff pressure -> Lee Helm (bears AWAY)
  //  - Heel leeward -> curved leeward hull & off-center rig drive -> Weather Helm (heads UP)
  //  - Heel windward -> hiking hard / rolling windward -> Lee Helm (bears AWAY)
  //  - Board down & weight forward -> CLR shifts forward (weather helm); board up & weight aft -> CLR shifts aft (lee helm)
  const windSide = awaRad >= 0 ? 1 : -1;

  // A. Heel-induced yaw (curved underwater hull waterline + off-center sail drive force)
  const headwayFactor = clamp(Math.max(0, newFwdSpeed) / 2.2, 0.25, 1.35);
  const driveLoad = clamp(aeroFwdForce / 220, 0, 1.3);
  const ironsHeelGate = clamp((absAwa - 0.24) / 0.44, 0.40, 1.0);
  const heelYawTorque =
    -Math.sin(state.heelAngle) * (headwayFactor * 0.90 + driveLoad * 0.68) * ironsHeelGate;

  // B. Longitudinal CE vs CLR balance from boom/mainsheet trim, draft position, centreboard & fore-aft weight
  const balancedBoomRad = clamp(absAwa * 0.66 - 0.08, 0.24, 1.38);
  const boomCeShift =
    (Math.cos(effectiveBoomFromAft) - Math.cos(balancedBoomRad)) * 1.35 +
    clamp((balancedBoomRad - effectiveBoomFromAft) * 0.55, -0.55, 0.55);
  const draftCeShift = (sailDraftPos - 0.41) * 1.1;
  const boardClrShift = (centreboard - 0.85) * 0.42;
  const foreAftClrShift = state.body.foreAft * 0.28;
  const ceBehindClr = boomCeShift + draftCeShift + boardClrShift + foreAftClrShift;

  const sideForceScale = clamp(Math.abs(aeroSideForce) / 210, 0.12, 1.45);
  const sailTrimYawTorque = windSide * sideForceScale * ceBehindClr * 0.78;

  // C. Eased-sheet / forward mast & luff pressure: letting the mainsheet out past the wind angle
  // dumps aft weather helm so forward rig windage ahead of CLR cleanly bears the bow away from the wind
  const sheetSlackRad = Math.max(0, maxBoomAngleRad - effectiveBoomFromAft);
  const offWindGate = clamp((absAwa - 0.14) / 0.24, 0, 1);
  const luffEaseFactor = clamp(sheetSlackRad / 0.62, 0, 1) * clamp(awSpeedMs / 5.5, 0.22, 1.35);
  const easedMastLeeTorque = -windSide * luffEaseFactor * offWindGate * 0.62;

  const totalHelmTorque = clamp(heelYawTorque + sailTrimYawTorque + easedMastLeeTorque, -1.65, 1.65);
  // Signed relative to the wind: + = weather helm (bow wants to head UP), - = lee helm (bow wants to bear AWAY)
  state.weatherHelm = clamp(totalHelmTorque * windSide, -1, 1);

  const minRudderFlow = Math.abs(state.rudderAngle) > 0.1 ? 0.85 : 0.35;
  const rudderFlow = Math.max(clamp(Math.abs(newFwdSpeed) / 1.8, 0.35, 1.55), minRudderFlow);
  const rudderDir = newFwdSpeed >= -0.3 ? 1 : -1;
  const rudderTorque = state.rudderAngle * rudderFlow * 3.45 * rudderDir;

  const yawDamping = 2.3 + centreboard * 0.8;
  const netYawAccel = (rudderTorque + totalHelmTorque * 0.68 - state.yawRate * yawDamping) * 2.05;
  state.yawRate += netYawAccel * dt;
  state.heading = normalizeDeg360(((state.heading + state.yawRate * dt) * 180) / Math.PI) * (Math.PI / 180);

  // 13. Derived Telemetry & Course Progress
  const speedMs = Math.hypot(state.vx, state.vz);
  state.speedKnots = speedMs * KNOTS_PER_MS;
  state.forwardSpeedMs = newFwdSpeed;
  if (state.speedKnots > state.topSpeedKnots && !autoDemoPilot) {
    state.topSpeedKnots = state.speedKnots;
  }

  state.leewayDeg =
    speedMs > 0.35
      ? (Math.atan2(Math.abs(newSideSpeed), Math.max(0.2, Math.abs(newFwdSpeed))) * 180) / Math.PI
      : 0;

  const vmgMs = state.vx * Math.sin(wind.windDirRad) + state.vz * -Math.cos(wind.windDirRad);
  state.vmgKnots = vmgMs * KNOTS_PER_MS;

  const crossedFinish = updateCourseProgress(state, setup.courseMode, prevZ);
  // Any division by zero or extreme tuning can never leak a non-finite value into the scene.
  sanitizeBoatState(state);
  return { ...collisionResult, hitGybeSnag, rule26Signal, crossedFinish };
}

function updateCourseProgress(state: BoatState, mode: CourseMode, prevZ: number): boolean {
  const legs = getCourseLegs(mode);
  state.totalLegs = legs.length;
  const safeLegIdx = clamp(state.activeLegIndex, 0, legs.length - 1);
  const leg = legs[safeLegIdx];
  state.activeMarkIndex = leg.markIndex;
  state.activeLegLabel = state.raceFinished ? 'Finished' : leg.label;

  const mark = COURSE_MARKS[leg.markIndex];
  if (!mark) return false;
  const dx = mark.x - state.x;
  const dz = mark.z - state.z;
  const dist = Math.hypot(dx, dz);
  state.distanceToMarkM = dist;
  state.bearingToMarkDeg = normalizeDeg360((Math.atan2(dx, -dz) * 180) / Math.PI);
  state.startLineDistM = state.z - START_FINISH_LINE.z;

  if (state.raceFinished) return false;

  // Raise Finish Flag on Committee Boat during the final leg to the Finish Line
  state.finishFlagUp = mode !== 'practice' && state.racePhase === 'racing' && safeLegIdx === legs.length - 1;

  // Do not round marks during pre-start sequence or while OCS (must dip below line first!)
  if (mode !== 'practice' && (state.racePhase !== 'racing' || state.isOcs)) {
    return false;
  }

  let rounded = false;
  if (mode !== 'practice' && safeLegIdx === legs.length - 1) {
    // Finish line gate between Port Pin Buoy (-42, 98) and Committee Vessel (38, 98)
    const inGateX =
      state.x >= START_FINISH_LINE.pinX - 8 && state.x <= START_FINISH_LINE.committeeX + 8;
    const crossedDownwind = prevZ < START_FINISH_LINE.z && state.z >= START_FINISH_LINE.z;
    const withinLineBand = Math.abs(state.z - START_FINISH_LINE.z) <= 5;
    rounded = inGateX && (crossedDownwind || withinLineBand);
  } else {
    rounded = dist <= mark.radius;
  }

  let crossedFinish = false;
  if (rounded) {
    state.marksRounded += 1;
    if (mode === 'practice') {
      state.activeLegIndex = (safeLegIdx + 1) % legs.length;
      if (state.activeLegIndex === 0) {
        state.lapsCompleted += 1;
      }
    } else {
      // Olympic Triangle & Fleet Race: advance through 5 legs, then cross Finish Line!
      if (safeLegIdx + 1 >= legs.length) {
        state.racePhase = 'finished';
        state.raceFinished = true;
        state.raceFinishTimeSec =
          state.raceElapsedSec > 0 ? state.raceElapsedSec : state.sessionTimeSec;
        state.lapsCompleted += 1;
        state.activeLegLabel = 'Finished';
        crossedFinish = true;
      } else {
        state.activeLegIndex = safeLegIdx + 1;
      }
    }
    const nextLeg = legs[clamp(state.activeLegIndex, 0, legs.length - 1)];
    state.activeMarkIndex = nextLeg.markIndex;
    state.finishFlagUp =
      mode !== 'practice' &&
      state.racePhase === 'racing' &&
      state.activeLegIndex === legs.length - 1;
    if (!state.raceFinished) {
      state.activeLegLabel = nextLeg.label;
    }
  }
  return crossedFinish;
}
