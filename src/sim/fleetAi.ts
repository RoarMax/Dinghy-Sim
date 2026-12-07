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
  SailorSetup,
} from './dinghyTypes';
import {
  COURSE_MARKS,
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

const COMPETITOR_ROSTER = [
  { id: 'ai-1', name: 'M. Lindqvist', sailNumber: '219402', hullAccentHex: '#0284c7', pfdHex: '#0ea5e9', weightDelta: -3, heightDelta: 2, jitter: 0.99 },
  { id: 'ai-2', name: 'S. Morales', sailNumber: '221874', hullAccentHex: '#16a34a', pfdHex: '#22c55e', weightDelta: 4, heightDelta: 4, jitter: 1.015 },
  { id: 'ai-3', name: 'K. Takahashi', sailNumber: '217335', hullAccentHex: '#9333ea', pfdHex: '#a855f7', weightDelta: -5, heightDelta: -3, jitter: 0.975 },
  { id: 'ai-4', name: 'E. Brennan', sailNumber: '223018', hullAccentHex: '#ea580c', pfdHex: '#f97316', weightDelta: 2, heightDelta: -1, jitter: 1.005 },
  { id: 'ai-5', name: 'L. Dubois', sailNumber: '220611', hullAccentHex: '#db2777', pfdHex: '#ec4899', weightDelta: 0, heightDelta: 3, jitter: 0.985 },
];

/**
 * Spawns 5 AI dinghy competitors lined up cleanly across the starting line alongside the player.
 */
export function createFleetCompetitors(playerSetup: SailorSetup): FleetCompetitor[] {
  const startSlots: Array<{ x: number; z: number; tack: number }> = [
    { x: -16, z: 54, tack: 1 },
    { x: -3, z: 53, tack: 1 },
    { x: 7, z: 52, tack: 1 },
    { x: 30, z: 53, tack: 1 },
    { x: 42, z: 55, tack: -1 },
  ];

  return COMPETITOR_ROSTER.map((entry, idx) => {
    const slot = startSlots[idx];
    const aiSetup: SailorSetup = {
      ...playerSetup,
      courseMode: 'fleet',
      weightKg: clamp(playerSetup.weightKg + entry.weightDelta, 48, 98),
      heightCm: clamp(playerSetup.heightCm + entry.heightDelta, 155, 200),
    };
    const headingRad = slot.tack > 0 ? (312 * Math.PI) / 180 : (46 * Math.PI) / 180;
    const state = createInitialBoatState(aiSetup, { x: slot.x, z: slot.z, headingRad });
    state.autoTrim = { vang: true, downhaul: true, outhaul: true };

    return {
      id: entry.id,
      name: entry.name,
      sailNumber: entry.sailNumber,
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

/**
 * Steps a single AI competitor boat using the dinghy physics engine.
 */
export function stepFleetCompetitor(
  comp: FleetCompetitor,
  playerSetup: SailorSetup,
  dt: number,
  enableDynamicWind = true,
  worldTimeSec?: number,
): void {
  comp.setup.rigClass = playerSetup.rigClass;
  comp.setup.baseWindKnots = playerSetup.baseWindKnots;
  comp.setup.baseWindDirDeg = playerSetup.baseWindDirDeg;
  comp.setup.waveHeightM = playerSetup.waveHeightM;
  comp.setup.aiDifficulty = playerSetup.aiDifficulty;

  const profile = AI_DIFFICULTY_PROFILES[playerSetup.aiDifficulty];
  const s = comp.state;

  const legs = getCourseLegs('fleet');
  const leg = legs[clamp(s.activeLegIndex, 0, legs.length - 1)];
  const mark = COURSE_MARKS[leg.markIndex];

  const dx = mark.x - s.x;
  const dz = mark.z - s.z;
  const bearingToMarkRad = Math.atan2(dx, -dz);
  const windDirRad = (s.trueWindDirDeg * Math.PI) / 180;

  const relMarkToWind = normalizeAngleRad(bearingToMarkRad - windDirRad);
  const laylineRad = (profile.laylineAngleDeg * Math.PI) / 180;
  let desiredHeadingRad = bearingToMarkRad;

  comp.tackHoldTimer = Math.max(0, comp.tackHoldTimer - dt);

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

  const headingErr = normalizeAngleRad(desiredHeadingRad - s.heading);
  const targetRudder = clamp(headingErr * 1.15 * profile.steeringGain, -0.52, 0.52);
  s.rudderAngle += (targetRudder - s.rudderAngle) * Math.min(1, dt * 4.5);

  const absTwa = Math.abs(s.twaDeg);
  const idealSheet = clamp(1 - (absTwa - 38) / 138, 0.08, 0.92);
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
