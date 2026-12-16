/**
 * @file fleetAi.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Instead of cheating by moving opponent boats along fake spline paths, every AI boat here
 * actually steers a rudder, trims its own sail, hikes out to windward, and runs through my
 * real `stepDinghyPhysics()` function!
 */

import {
  AiDifficulty,
  BoatState,
  FleetCompetitor,
  RaceStanding,
  SailorGender,
  SailorSetup,
} from './dinghyTypes';
import {
  COURSE_MARKS,
  START_FINISH_LINE,
  clamp,
  createEmptyInputs,
  createInitialBoatState,
  getCourseLegs,
  normalizeAngleRad,
  stepDinghyPhysics,
} from './dinghyPhysics';

interface DifficultyProfile {
  performanceScale: number;
  laylineAngleDeg: number; // closer = sharper upwind pointing
  trimAccuracy: number; // 0..1
  hikeEfficiency: number; // 0..1
  steeringGain: number;
}

export const AI_DIFFICULTY_PROFILES: Record<AiDifficulty, DifficultyProfile> = {
  beginner: {
    performanceScale: 0.76,
    laylineAngleDeg: 55,
    trimAccuracy: 0.65,
    hikeEfficiency: 0.68,
    steeringGain: 0.85,
  },
  intermediate: {
    performanceScale: 0.90,
    laylineAngleDeg: 47,
    trimAccuracy: 0.86,
    hikeEfficiency: 0.88,
    steeringGain: 1.05,
  },
  expert: {
    performanceScale: 1.03,
    laylineAngleDeg: 42,
    trimAccuracy: 0.98,
    hikeEfficiency: 1.0,
    steeringGain: 1.25,
  },
};

const COMPETITOR_ROSTER: Array<{
  id: string;
  name: string;
  sailNumber: string;
  gender: SailorGender;
  hullAccentHex: string;
  pfdHex: string;
  weightDelta: number;
  heightDelta: number;
  jitter: number;
}> = [
  { id: 'ai-1', name: 'M. Lindqvist', sailNumber: '219402', gender: 'female', hullAccentHex: '#0284c7', pfdHex: '#0ea5e9', weightDelta: -3, heightDelta: 2, jitter: 0.99 },
  { id: 'ai-2', name: 'S. Morales', sailNumber: '221874', gender: 'male', hullAccentHex: '#16a34a', pfdHex: '#22c55e', weightDelta: 4, heightDelta: 4, jitter: 1.015 },
  { id: 'ai-3', name: 'K. Takahashi', sailNumber: '217335', gender: 'female', hullAccentHex: '#9333ea', pfdHex: '#a855f7', weightDelta: -5, heightDelta: -3, jitter: 0.975 },
  { id: 'ai-4', name: 'E. Brennan', sailNumber: '223018', gender: 'male', hullAccentHex: '#ea580c', pfdHex: '#f97316', weightDelta: 2, heightDelta: -1, jitter: 1.005 },
  { id: 'ai-5', name: 'L. Dubois', sailNumber: '220611', gender: 'female', hullAccentHex: '#db2777', pfdHex: '#ec4899', weightDelta: 0, heightDelta: 3, jitter: 0.985 },
];

/**
 * Spawns 5 AI dinghy competitors lined up cleanly leeward of the starting line (z = 98).
 */
export function createFleetCompetitors(playerSetup: SailorSetup): FleetCompetitor[] {
  const startSlots: Array<{ x: number; z: number; tack: number }> = [
    { x: -30, z: 115, tack: 1 },
    { x: -14, z: 113, tack: 1 },
    { x: -1, z: 114, tack: 1 },
    { x: 26, z: 115, tack: -1 },
    { x: -36, z: 118, tack: 1 },
  ];

  return COMPETITOR_ROSTER.map((entry, idx) => {
    const slot = startSlots[idx];
    const aiSetup: SailorSetup = {
      ...playerSetup,
      gender: entry.gender,
      courseMode: 'fleet',
      weightKg: clamp(playerSetup.weightKg + entry.weightDelta, 48, 98),
      heightCm: clamp(playerSetup.heightCm + entry.heightDelta, 155, 200),
    };
    const headingRad = slot.tack > 0 ? (310 * Math.PI) / 180 : (52 * Math.PI) / 180;
    const state = createInitialBoatState(aiSetup, { x: slot.x, z: slot.z, headingRad });
    state.autoTrim = { vang: true, downhaul: true, outhaul: true };

    return {
      id: entry.id,
      name: entry.name,
      sailNumber: entry.sailNumber,
      gender: entry.gender,
      hullAccentHex: entry.hullAccentHex,
      pfdHex: entry.pfdHex,
      setup: aiSetup,
      state,
      skillJitter: entry.jitter,
      tackBias: slot.tack,
      tackHoldTimer: 3.5 + idx * 0.7,
      finished: false,
      finishTimeSec: null,
    };
  });
}

const _aiInputs = createEmptyInputs();

const AI_LINE_SLOTS_X = [-30, -14, -1, 25, -34];

/**
 * Steps a single AI competitor boat using the dinghy physics engine.
 */
export function stepFleetCompetitor(
  comp: FleetCompetitor,
  playerSetup: SailorSetup,
  dt: number,
  enableDynamicWind = true,
  worldTimeSec?: number,
  syncRaceClock?: { startCountdownSec: number; racePhase: BoatState['racePhase']; raceElapsedSec: number },
): void {
  comp.setup.rigClass = playerSetup.rigClass;
  comp.setup.baseWindKnots = playerSetup.baseWindKnots;
  comp.setup.baseWindDirDeg = playerSetup.baseWindDirDeg;
  comp.setup.waveHeightM = playerSetup.waveHeightM;
  comp.setup.aiDifficulty = playerSetup.aiDifficulty;

  const profile = AI_DIFFICULTY_PROFILES[playerSetup.aiDifficulty];
  const s = comp.state;

  if (syncRaceClock) {
    s.startCountdownSec = syncRaceClock.startCountdownSec;
    s.racePhase = syncRaceClock.racePhase;
    s.raceElapsedSec = syncRaceClock.raceElapsedSec;
    if (syncRaceClock.racePhase === 'prestart') {
      s.isOcs = false;
    }
  }

  const legs = getCourseLegs('fleet');
  const leg = legs[clamp(s.activeLegIndex, 0, legs.length - 1)];
  const mark = COURSE_MARKS[leg.markIndex];

  const windDirRad = (s.trueWindDirDeg * Math.PI) / 180;
  const laylineRad = (profile.laylineAngleDeg * Math.PI) / 180;
  let desiredHeadingRad: number;
  let sheetOverride: number | null = null;

  comp.tackHoldTimer = Math.max(0, comp.tackHoldTimer - dt);

  if (s.racePhase === 'prestart') {
    const slotIdx = Math.max(0, COMPETITOR_ROSTER.findIndex((r) => r.id === comp.id));
    const slotX = AI_LINE_SLOTS_X[slotIdx] ?? 0;

    if (s.startCountdownSec > 18) {
      // Jockey back and forth cleanly leeward of the start line without going OCS
      if (s.z < START_FINISH_LINE.z + 9) {
        // Too close to line: bear off gently onto broad reach away from line
        desiredHeadingRad = windDirRad + comp.tackBias * ((122 * Math.PI) / 180);
        sheetOverride = 0.25;
      } else if (s.z > START_FINISH_LINE.z + 30) {
        // Drifted far leeward: work back up toward holding zone
        const tx = slotX - s.x;
        const tz = START_FINISH_LINE.z + 15 - s.z;
        desiredHeadingRad = Math.atan2(tx, -tz);
      } else {
        if (s.x > 26) comp.tackBias = -1;
        else if (s.x < -34) comp.tackBias = 1;
        // Beam/close reach parallel to the start line
        desiredHeadingRad = windDirRad + comp.tackBias * ((84 * Math.PI) / 180);
        sheetOverride = 0.48;
      }
    } else {
      // Final 18-second run-in: turn onto starboard close-hauled toward assigned start-line gap
      const targetZ = s.startCountdownSec > 4 ? START_FINISH_LINE.z + 3 : START_FINISH_LINE.z - 6;
      const dxLine = slotX - s.x;
      const dzLine = targetZ - s.z;
      desiredHeadingRad = Math.atan2(dxLine, -dzLine);
      // If slightly early near the line with > 4s left, luff/ease sheet to burn time cleanly
      if (s.z < START_FINISH_LINE.z + 5 && s.startCountdownSec > 3.5) {
        desiredHeadingRad = windDirRad - (38 * Math.PI) / 180;
        sheetOverride = 0.22;
      } else {
        sheetOverride = 0.86;
      }
    }
  } else if (s.isOcs) {
    // Dip back cleanly below the start line if over early
    const dxLine = 0 - s.x;
    const dzLine = START_FINISH_LINE.z + 4 - s.z;
    desiredHeadingRad = Math.atan2(dxLine, -dzLine);
  } else {
    const dx = mark.x - s.x;
    const dz = mark.z - s.z;
    const bearingToMarkRad = Math.atan2(dx, -dz);
    const relMarkToWind = normalizeAngleRad(bearingToMarkRad - windDirRad);
    desiredHeadingRad = bearingToMarkRad;

    if (Math.abs(relMarkToWind) < laylineRad * 0.96) {
      if (comp.tackHoldTimer <= 0) {
        if (relMarkToWind > 0.24 && comp.tackBias > 0) {
          comp.tackBias = -1;
          comp.tackHoldTimer = 5.5;
        } else if (relMarkToWind < -0.24 && comp.tackBias < 0) {
          comp.tackBias = 1;
          comp.tackHoldTimer = 5.5;
        }
      }
      desiredHeadingRad = windDirRad - comp.tackBias * laylineRad;
    } else if (Math.abs(relMarkToWind) > (166 * Math.PI) / 180 && playerSetup.aiDifficulty === 'expert') {
      desiredHeadingRad = windDirRad + Math.sign(relMarkToWind || 1) * ((156 * Math.PI) / 180);
    }
  }

  // In-irons recovery: a stalled bow inside the no-go zone bears away until the sail draws again.
  if (s.racePhase === 'racing' && s.speedKnots < 0.7 && Math.abs(s.twaDeg) < 38) {
    desiredHeadingRad = windDirRad - comp.tackBias * 1.15;
    sheetOverride = 0.55;
  }

  const headingErr = normalizeAngleRad(desiredHeadingRad - s.heading);
  const targetRudder = clamp(headingErr * 1.15 * profile.steeringGain, -0.52, 0.52);
  s.rudderAngle += (targetRudder - s.rudderAngle) * Math.min(1, dt * 4.5);

  const absTwa = Math.abs(s.twaDeg);
  const idealSheet = sheetOverride ?? clamp(1 - (absTwa - 38) / 138, 0.08, 0.92);
  const sheetError = (1 - profile.trimAccuracy) * 0.14 * Math.sin(s.sessionTimeSec * 0.8 + comp.skillJitter * 10);
  s.controls.mainsheet += (clamp(idealSheet + sheetError, 0.05, 0.95) - s.controls.mainsheet) * Math.min(1, dt * 3.5);

  const idealBoard = absTwa < 65 ? 0.96 : absTwa < 125 ? 0.58 : 0.26;
  s.controls.centreboard += (idealBoard - s.controls.centreboard) * Math.min(1, dt * 2.2);

  const windwardSide = s.twaDeg >= 0 ? 1 : -1;
  const neededHike = clamp((s.trueWindKnots - 6) / 11, 0.15, 1.0) * (absTwa < 145 ? 1 : 0.25);
  const targetLat = windwardSide * neededHike * profile.hikeEfficiency;
  const targetFore = absTwa > 105 && s.trueWindKnots > 11 ? -0.45 : s.trueWindKnots < 9 ? 0.35 : 0.05;
  s.body.lateral += (targetLat - s.body.lateral) * Math.min(1, dt * 3.2);
  s.body.foreAft += (targetFore - s.body.foreAft) * Math.min(1, dt * 2.5);

  s.autoTrim.vang = true;
  s.autoTrim.downhaul = true;
  s.autoTrim.outhaul = true;

  stepDinghyPhysics(s, comp.setup, _aiInputs, dt, {
    enableDynamicWind,
    performanceScale: profile.performanceScale * comp.skillJitter,
    worldTimeSec,
  });

  if (s.raceFinished && !comp.finished) {
    comp.finished = true;
    comp.finishTimeSec = s.raceFinishTimeSec ?? s.sessionTimeSec;
  }
}

const MIN_HULL_SEPARATION_M = 4.4;

/**
 * Soft hull separation for the fleet so AI boats (and the player) never occupy the same water.
 * Positions are pushed apart symmetrically and closing velocity is damped on contact.
 */
export function applyFleetSeparation(competitors: FleetCompetitor[], playerState?: BoatState): void {
  const bodies: BoatState[] = competitors.map((c) => c.state);
  if (playerState) bodies.push(playerState);

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      let dist = Math.hypot(dx, dz);
      if (dist >= MIN_HULL_SEPARATION_M) continue;
      if (!Number.isFinite(dist) || dist < 1e-4) {
        dx = Math.cos(i * 1.7 + j);
        dz = Math.sin(i * 1.7 + j);
        dist = 1;
      } else {
        dx /= dist;
        dz /= dist;
      }
      const overlap = (MIN_HULL_SEPARATION_M - Math.min(dist, MIN_HULL_SEPARATION_M)) * 0.5;
      a.x -= dx * overlap;
      a.z -= dz * overlap;
      b.x += dx * overlap;
      b.z += dz * overlap;

      const relVx = b.vx - a.vx;
      const relVz = b.vz - a.vz;
      const closing = relVx * dx + relVz * dz;
      if (closing < 0) {
        const impulse = closing * 0.35;
        a.vx += dx * impulse;
        a.vz += dz * impulse;
        b.vx -= dx * impulse;
        b.vz -= dz * impulse;
      }
    }
  }
}

/**
 * Computes live sorted fleet race standings (1st..6th) comparing the player and all AI competitors.
 */
export function computeFleetStandings(
  playerState: BoatState,
  competitors: FleetCompetitor[],
): RaceStanding[] {
  const entries: RaceStanding[] = [
    {
      id: 'player',
      name: 'You',
      sailNumber: '224109',
      isPlayer: true,
      rank: 1,
      legIndex: playerState.raceFinished ? playerState.totalLegs : playerState.activeLegIndex,
      distanceToMarkM: playerState.distanceToMarkM,
      finished: playerState.raceFinished,
      finishTimeSec: playerState.raceFinishTimeSec,
    },
    ...competitors.map((c) => ({
      id: c.id,
      name: c.name,
      sailNumber: c.sailNumber,
      isPlayer: false,
      rank: 1,
      legIndex: c.finished ? c.state.totalLegs : c.state.activeLegIndex,
      distanceToMarkM: c.state.distanceToMarkM,
      finished: c.finished,
      finishTimeSec: c.finishTimeSec,
    })),
  ];

  entries.sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeSec ?? 9999) - (b.finishTimeSec ?? 9999);
    }
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.legIndex !== b.legIndex) return b.legIndex - a.legIndex;
    return a.distanceToMarkM - b.distanceToMarkM;
  });

  entries.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  const playerEntry = entries.find((e) => e.isPlayer);
  if (playerEntry) {
    playerState.raceRank = playerEntry.rank;
    playerState.totalRacers = entries.length;
  }

  return entries;
}
