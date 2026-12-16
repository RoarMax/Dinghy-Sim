/**
 * @file dinghyPhysics.test.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Writing unit tests for my sailing physics caught the huge sign bug where the boat went
 * backwards! Running `tsx --test` verifies upwind VMG, tacking, beam reaching, leeway,
 * sail trim controls, coastal chop, and AI fleet scaling automatically.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COURSE_MARKS,
  OLYMPIC_TRIANGLE_LEGS,
  START_FINISH_LINE,
  clearGybeSnag,
  computeMaxHikingLeverM,
  computeMaxSailorRightingMomentNm,
  createEmptyInputs,
  createInitialBoatState,
  jumpStartCountdown,
  rightCapsizedBoat,
  sanitizeBoatState,
  stepDinghyPhysics,
} from './dinghyPhysics';
import { sampleWaveHeight, sampleWaveSlope } from './waveField';
import {
  applyFleetSeparation,
  computeFleetStandings,
  createFleetCompetitors,
  stepFleetCompetitor,
} from './fleetAi';
import { SailorSetup } from './dinghyTypes';

function makeSetup(overrides: Partial<SailorSetup> = {}): SailorSetup {
  return {
    rigClass: 'RIG576',
    gender: 'female',
    weightKg: 72,
    heightCm: 178,
    baseWindKnots: 13,
    baseWindDirDeg: 0,
    waveHeightM: 0.25,
    courseMode: 'practice',
    aiDifficulty: 'intermediate',
    ...overrides,
  };
}

function runSteps(
  setup: SailorSetup,
  configure: (state: ReturnType<typeof createInitialBoatState>) => void,
  steps = 120,
  dt = 0.025,
) {
  const state = createInitialBoatState(setup);
  configure(state);
  const inputs = createEmptyInputs();
  for (let i = 0; i < steps; i++) {
    stepDinghyPhysics(state, setup, inputs, dt, { enableDynamicWind: false });
  }
  return state;
}

test('boat sails briskly FORWARD close-hauled on both starboard and port tacks (never backwards!)', () => {
  const setup = makeSetup({ rigClass: 'RIG576', weightKg: 75, baseWindKnots: 14 });

  // Starboard tack close-hauled (heading 314 deg with North wind = 0 deg)
  const stbdBeat = runSteps(
    setup,
    (s) => {
      s.heading = (314 * Math.PI) / 180;
      s.vx = 0;
      s.vz = 0;
      s.controls.mainsheet = 0.78;
      s.controls.centreboard = 1.0;
      s.body.lateral = 0.75;
    },
    180,
  );
  assert.ok(
    stbdBeat.forwardSpeedMs > 2.2 && stbdBeat.vmgKnots > 1.8,
    `Expected brisk forward starboard close-hauled speed, got fwd=${stbdBeat.forwardSpeedMs.toFixed(2)} m/s, vmg=${stbdBeat.vmgKnots.toFixed(2)} kts`,
  );

  // Port tack close-hauled (heading 46 deg with North wind = 0 deg)
  const portBeat = runSteps(
    setup,
    (s) => {
      s.heading = (46 * Math.PI) / 180;
      s.vx = 0;
      s.vz = 0;
      s.controls.mainsheet = 0.78;
      s.controls.centreboard = 1.0;
      s.body.lateral = -0.75;
    },
    180,
  );
  assert.ok(
    portBeat.forwardSpeedMs > 2.2 && portBeat.vmgKnots > 1.8,
    `Expected brisk forward port close-hauled speed, got fwd=${portBeat.forwardSpeedMs.toFixed(2)} m/s, vmg=${portBeat.vmgKnots.toFixed(2)} kts`,
  );
});

test('tacking through head-to-wind smoothly carries headway onto opposite tack without getting stuck backwards', () => {
  const setup = makeSetup({ rigClass: 'RIG706', weightKg: 80, baseWindKnots: 14 });
  const state = createInitialBoatState(setup);
  state.heading = (314 * Math.PI) / 180;
  state.controls.mainsheet = 0.78;
  state.body.lateral = 0.75;
  const inputs = createEmptyInputs();

  // Hold starboard rudder (D) until crossed through North onto port tack (~046 deg), then hike port
  inputs.steerRight = true;
  for (let i = 0; i < 160; i++) {
    const hDeg = (state.heading * 180) / Math.PI;
    if (hDeg > 42 && hDeg < 90) {
      inputs.steerRight = false;
      state.body.lateral = -0.75;
    }
    stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
  }

  assert.ok(
    state.forwardSpeedMs > 2.0,
    `Boat should accelerate forward cleanly after completing a tack, got ${state.forwardSpeedMs.toFixed(2)} m/s`,
  );
});

test('taller and heavier sailors generate greater maximum hiking leverage and righting moment', () => {
  const shortLever = computeMaxHikingLeverM(155);
  const tallLever = computeMaxHikingLeverM(195);
  assert.ok(tallLever > shortLever, `Expected tall lever (${tallLever}) > short lever (${shortLever})`);

  const lightRm = computeMaxSailorRightingMomentNm(55, 165);
  const heavyTallRm = computeMaxSailorRightingMomentNm(85, 190);
  assert.ok(heavyTallRm > lightRm * 1.5, 'Heavier taller sailor should produce significantly higher righting moment');
});

test('7.06 m² full rig produces stronger heeling moment and drive than 4.70 m² rig on identical beam reach', () => {
  const setup4 = makeSetup({ rigClass: 'RIG470', weightKg: 75, baseWindKnots: 14 });
  const setup7 = makeSetup({ rigClass: 'RIG706', weightKg: 75, baseWindKnots: 14 });

  const configureBeamReach = (s: ReturnType<typeof createInitialBoatState>) => {
    s.heading = (270 * Math.PI) / 180;
    s.vx = -3.0;
    s.vz = 0;
    s.controls.mainsheet = 0.45;
    s.controls.vang = 0.5;
    s.controls.outhaul = 0.5;
    s.controls.downhaul = 0.3;
    s.controls.centreboard = 0.7;
    s.body.lateral = 0.8;
    s.body.foreAft = -0.2;
  };

  const s4 = runSteps(setup4, configureBeamReach, 80);
  const s7 = runSteps(setup7, configureBeamReach, 80);

  assert.ok(
    s7.heelingMomentNm > s4.heelingMomentNm * 1.35,
    `7.06 m² heel moment (${s7.heelingMomentNm.toFixed(1)}) should exceed 4.70 m² (${s4.heelingMomentNm.toFixed(1)})`,
  );
  assert.ok(
    s7.forwardSpeedMs > 3.5 && s7.speedKnots > s4.speedKnots,
    `7.06 m² speed (${s7.speedKnots.toFixed(2)}) should exceed 4.70 m² (${s4.speedKnots.toFixed(2)}) forward on a reach`,
  );
});

test('head-to-wind (In Irons) causes sail luffing and stalls forward speed without zooming backwards', () => {
  const setup = makeSetup({ rigClass: 'RIG576', weightKg: 70, heightCm: 175, baseWindKnots: 12 });

  const state = runSteps(
    setup,
    (s) => {
      s.heading = 0;
      s.vx = 0;
      s.vz = -2.5;
      s.controls.mainsheet = 0.9;
      s.body.lateral = 0;
    },
    140,
  );

  assert.equal(state.pointOfSail, 'In Irons');
  assert.ok(state.luffing > 0.5, `Expected sail to luff in irons, got ${state.luffing}`);
  assert.ok(state.forwardSpeedMs < 0.8, `Expected boat to stall in irons, got ${state.forwardSpeedMs.toFixed(2)} m/s`);
  assert.ok(state.forwardSpeedMs >= -0.6, `Expected transom drag to stop excessive astern drift, got ${state.forwardSpeedMs.toFixed(2)} m/s`);
});

test('raising centreboard upwind increases leeway drift significantly', () => {
  const setup = makeSetup({ rigClass: 'RIG576', baseWindKnots: 13 });

  const boardDown = runSteps(
    setup,
    (s) => {
      s.heading = (312 * Math.PI) / 180;
      s.controls.mainsheet = 0.82;
      s.controls.centreboard = 1.0;
      s.body.lateral = 0.7;
    },
    60,
  );

  const boardUp = runSteps(
    setup,
    (s) => {
      s.heading = (312 * Math.PI) / 180;
      s.controls.mainsheet = 0.82;
      s.controls.centreboard = 0.15;
      s.body.lateral = 0.7;
    },
    60,
  );

  assert.ok(
    boardUp.leewayDeg > boardDown.leewayDeg * 1.4,
    `Board up leeway (${boardUp.leewayDeg.toFixed(1)}°) should be much larger than board down (${boardDown.leewayDeg.toFixed(1)}°)`,
  );
});

test('vang, downhaul, and outhaul measurably reshape sail camber, draft position, and twist', () => {
  const setup = makeSetup({ rigClass: 'RIG706', weightKg: 80, heightCm: 184, baseWindKnots: 16 });

  const looseRig = runSteps(
    setup,
    (s) => {
      s.controls.mainsheet = 0.4;
      s.controls.vang = 0.05;
      s.controls.downhaul = 0.05;
      s.controls.outhaul = 0.05;
      s.body.lateral = 0.8;
    },
    10,
  );

  const flatRig = runSteps(
    setup,
    (s) => {
      s.controls.mainsheet = 0.4;
      s.controls.vang = 0.95;
      s.controls.downhaul = 0.95;
      s.controls.outhaul = 0.95;
      s.body.lateral = 0.8;
    },
    10,
  );

  assert.ok(flatRig.sailCamber < looseRig.sailCamber, 'Tight outhaul/vang should flatten sail camber');
  assert.ok(flatRig.sailDraftPos < looseRig.sailDraftPos, 'Tight downhaul should pull draft forward');
  assert.ok(flatRig.sailTwist < looseRig.sailTwist, 'Tight vang should reduce upper leech twist');
});

test('extreme un-hiked heel in heavy wind capsizes the dinghy and rightCapsizedBoat recovers cleanly', () => {
  const setup = makeSetup({ rigClass: 'RIG706', weightKg: 52, heightCm: 160, baseWindKnots: 24 });

  const state = runSteps(
    setup,
    (s) => {
      s.heading = (285 * Math.PI) / 180;
      s.controls.mainsheet = 0.95;
      s.controls.vang = 0.85;
      s.controls.downhaul = 0.0;
      s.controls.outhaul = 0.1;
      s.body.lateral = -0.8;
    },
    220,
  );

  assert.equal(state.isCapsized, true, 'Overpowered un-hiked 7.06 m² dinghy should capsize');

  rightCapsizedBoat(state);
  assert.equal(state.isCapsized, false);
  assert.equal(state.heelAngle, 0);
  assert.equal(state.body.lateral, 0);
});

test('auto-trim targets depower upwind in heavy breeze and ease off for downwind power', () => {
  const setupHeavy = makeSetup({ rigClass: 'RIG706', weightKg: 74, baseWindKnots: 19 });
  const setupLight = makeSetup({ rigClass: 'RIG706', weightKg: 74, baseWindKnots: 7 });

  const lightUpwind = runSteps(
    setupLight,
    (s) => {
      s.heading = (312 * Math.PI) / 180;
      s.autoTrim = { vang: true, downhaul: true, outhaul: true };
    },
    100,
  );

  const heavyUpwind = runSteps(
    setupHeavy,
    (s) => {
      s.heading = (312 * Math.PI) / 180;
      s.autoTrim = { vang: true, downhaul: true, outhaul: true };
    },
    100,
  );

  const heavyDownwind = runSteps(
    setupHeavy,
    (s) => {
      s.heading = (165 * Math.PI) / 180;
      s.autoTrim = { vang: true, downhaul: true, outhaul: true };
    },
    100,
  );

  assert.ok(
    heavyUpwind.controls.downhaul > lightUpwind.controls.downhaul + 0.3,
    'Heavy upwind auto-trim should pull significantly more downhaul than light air',
  );
  assert.ok(
    heavyUpwind.controls.outhaul > lightUpwind.controls.outhaul + 0.25,
    'Heavy upwind auto-trim should pull much flatter outhaul than light air',
  );
  assert.ok(
    heavyUpwind.controls.vang > heavyDownwind.controls.vang + 0.2,
    'Auto-trim should ease vang downwind to prevent death-rolls and open twist',
  );
  assert.ok(
    heavyDownwind.controls.outhaul < 0.35 && heavyDownwind.controls.downhaul < 0.15,
    'Downwind auto-trim should ease outhaul and downhaul for full sail power',
  );
});

test('wave field scales amplitude and slope linearly with waveHeightM and induces hull pitch in coastal chop', () => {
  const flatH = Math.abs(sampleWaveHeight(12, -24, 3.2, 0.05));
  const chopH = Math.abs(sampleWaveHeight(12, -24, 3.2, 1.5));
  assert.ok(chopH > flatH * 20, `Expected 1.5m chop height (${chopH}) >> 0.05m flat (${flatH})`);

  const flatSlope = sampleWaveSlope(12, -24, 3.2, 0.05);
  const chopSlope = sampleWaveSlope(12, -24, 3.2, 1.5);
  const flatMag = Math.hypot(flatSlope.dhdx, flatSlope.dhdz);
  const chopMag = Math.hypot(chopSlope.dhdx, chopSlope.dhdz);
  assert.ok(chopMag > flatMag * 20, 'Coastal chop slope gradient should scale directly with waveHeightM');

  const flatSetup = makeSetup({ waveHeightM: 0.05, baseWindKnots: 14 });
  const chopSetup = makeSetup({ waveHeightM: 1.5, baseWindKnots: 14 });
  const inputs = createEmptyInputs();
  const sFlat = createInitialBoatState(flatSetup);
  const sChop = createInitialBoatState(chopSetup);
  let maxPitchDiff = 0;
  for (let i = 0; i < 160; i++) {
    stepDinghyPhysics(sFlat, flatSetup, inputs, 0.025, { enableDynamicWind: false });
    stepDinghyPhysics(sChop, chopSetup, inputs, 0.025, { enableDynamicWind: false });
    maxPitchDiff = Math.max(maxPitchDiff, Math.abs(sChop.pitchAngle - sFlat.pitchAngle));
  }
  assert.ok(maxPitchDiff > 0.06, `Expected significant pitch motion in 1.5m chop, got max diff ${maxPitchDiff.toFixed(3)} rad`);
});

test('Olympic Triangle course progresses through all 5 legs and finishes cleanly across the Finish Line', () => {
  const setup = makeSetup({ courseMode: 'olympic' });
  const state = createInitialBoatState(setup);
  const inputs = createEmptyInputs();

  assert.equal(state.racePhase, 'prestart');
  assert.equal(state.startCountdownSec, 300);
  assert.equal(state.classFlagUp, true);
  assert.equal(state.totalLegs, OLYMPIC_TRIANGLE_LEGS.length);
  assert.equal(state.activeLegIndex, 0);
  assert.equal(state.raceFinished, false);

  // Jump past the 5-minute Rule 26 countdown to start the race cleanly
  jumpStartCountdown(state, 0);
  assert.equal(state.racePhase, 'racing');
  assert.equal(state.isOcs, false);

  let finishCrossed = false;
  for (let legIdx = 0; legIdx < OLYMPIC_TRIANGLE_LEGS.length; legIdx++) {
    const mark = COURSE_MARKS[OLYMPIC_TRIANGLE_LEGS[legIdx].markIndex];
    state.x = mark.x;
    state.z = mark.z;
    const res = stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
    if (legIdx === OLYMPIC_TRIANGLE_LEGS.length - 2) {
      assert.equal(state.finishFlagUp, true, 'Final leg to Finish Line should raise Finish Flag on Committee Boat');
    }
    if (res.crossedFinish) {
      finishCrossed = true;
    }
    assert.equal(state.marksRounded, legIdx + 1);
  }

  assert.equal(finishCrossed, true, 'Crossing Finish Line on final leg should signal crossedFinish');
  assert.equal(state.racePhase, 'finished');
  assert.equal(state.raceFinished, true, 'Completing leg 5 should mark Olympic Triangle raceFinished');
  assert.ok(state.raceFinishTimeSec !== null && state.raceFinishTimeSec > 0);
});

test('fleet AI competitors spawn behind start line, sail upwind without stalling, and scale cleanly across beginner/intermediate/expert', () => {
  const runFleetForDifficulty = (aiDifficulty: 'beginner' | 'intermediate' | 'expert') => {
    const setup = makeSetup({
      courseMode: 'fleet',
      aiDifficulty,
      baseWindKnots: 14,
      waveHeightM: 0.65,
    });
    const competitors = createFleetCompetitors(setup);
    assert.equal(competitors.length, 5, 'Fleet mode should spawn 5 AI competitors');
    for (const comp of competitors) {
      assert.ok(
        comp.state.z > START_FINISH_LINE.z,
        `Fleet competitor should spawn leeward of start line (z=${comp.state.z.toFixed(1)} > ${START_FINISH_LINE.z})`,
      );
      jumpStartCountdown(comp.state, 0);
    }

    for (let step = 0; step < 360; step++) {
      for (const comp of competitors) {
        stepFleetCompetitor(comp, setup, 0.05, false);
      }
    }
    const avgDistToMark1 =
      competitors.reduce((sum, c) => sum + c.state.distanceToMarkM, 0) / competitors.length;
    const avgSpeed =
      competitors.reduce((sum, c) => sum + c.state.speedKnots, 0) / competitors.length;
    return { competitors, avgDistToMark1, avgSpeed, setup };
  };

  const beg = runFleetForDifficulty('beginner');
  const int = runFleetForDifficulty('intermediate');
  const exp = runFleetForDifficulty('expert');

  assert.ok(beg.avgSpeed > 2.8, `Beginner AI should sail cleanly forward without stalling, got ${beg.avgSpeed.toFixed(2)} kts`);
  assert.ok(
    exp.avgDistToMark1 < int.avgDistToMark1 && int.avgDistToMark1 < beg.avgDistToMark1,
    `Expected Expert (${exp.avgDistToMark1.toFixed(1)}m) < Intermediate (${int.avgDistToMark1.toFixed(1)}m) < Beginner (${beg.avgDistToMark1.toFixed(1)}m) distance to Mark 1`,
  );

  const playerState = createInitialBoatState(exp.setup);
  jumpStartCountdown(playerState, 0);
  const standings = computeFleetStandings(playerState, exp.competitors);
  assert.equal(standings.length, 6);
  assert.equal(standings[0].rank, 1);
  assert.equal(standings[5].rank, 6);
  assert.ok(playerState.raceRank >= 1 && playerState.raceRank <= 6);
});

test('rudderless sail-trim CE/CLR steering: sheeting IN heads up and easing OUT bears away on both tacks', () => {
  const setup = makeSetup({ rigClass: 'RIG576', weightKg: 74, baseWindKnots: 14, waveHeightM: 0.05 });

  // Starboard tack close/beam reach (heading 285 deg => TWA +75 deg)
  const stbdSheetIn = runSteps(
    setup,
    (s) => {
      s.heading = (285 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.96;
      s.controls.centreboard = 0.95;
      s.body.lateral = 0.65;
    },
    120,
  );
  const stbdSheetOut = runSteps(
    setup,
    (s) => {
      s.heading = (285 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.08;
      s.controls.centreboard = 0.95;
      s.body.lateral = 0.65;
    },
    120,
  );

  assert.ok(
    Math.abs(stbdSheetIn.twaDeg) < 62,
    `Starboard tack sheeting IN with no rudder should head UP into wind (|TWA| < 62°), got ${Math.abs(stbdSheetIn.twaDeg).toFixed(1)}°`,
  );
  assert.ok(
    Math.abs(stbdSheetOut.twaDeg) > 88,
    `Starboard tack easing OUT with no rudder should bear AWAY from wind (|TWA| > 88°), got ${Math.abs(stbdSheetOut.twaDeg).toFixed(1)}°`,
  );

  // Port tack close/beam reach (heading 75 deg => TWA -75 deg)
  const portSheetIn = runSteps(
    setup,
    (s) => {
      s.heading = (75 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.96;
      s.controls.centreboard = 0.95;
      s.body.lateral = -0.65;
    },
    120,
  );
  const portSheetOut = runSteps(
    setup,
    (s) => {
      s.heading = (75 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.08;
      s.controls.centreboard = 0.95;
      s.body.lateral = -0.65;
    },
    120,
  );

  assert.ok(
    Math.abs(portSheetIn.twaDeg) < 62,
    `Port tack sheeting IN with no rudder should head UP into wind (|TWA| < 62°), got ${Math.abs(portSheetIn.twaDeg).toFixed(1)}°`,
  );
  assert.ok(
    Math.abs(portSheetOut.twaDeg) > 88,
    `Port tack easing OUT with no rudder should bear AWAY from wind (|TWA| > 88°), got ${Math.abs(portSheetOut.twaDeg).toFixed(1)}°`,
  );
});

test('rudderless heel & CLR weight steering: leeward heel heads UP and windward heel bears AWAY', () => {
  const setup = makeSetup({ rigClass: 'RIG576', weightKg: 76, baseWindKnots: 12, waveHeightM: 0.05 });

  // Same balanced mainsheet (0.52) on a 75° reach; only sailor lateral weight changes!
  const leewardHeel = runSteps(
    setup,
    (s) => {
      s.heading = (285 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.52;
      s.controls.centreboard = 0.85;
      s.body.lateral = -0.35; // sitting leeward -> leeward heel
    },
    120,
  );

  const windwardHeel = runSteps(
    setup,
    (s) => {
      s.heading = (285 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.52;
      s.controls.centreboard = 0.85;
      s.body.lateral = 1.0; // hiking hard windward -> windward heel
    },
    120,
  );

  assert.ok(
    leewardHeel.heelAngle < -0.15 && Math.abs(leewardHeel.twaDeg) < 60,
    `Leeward heel should create weather helm and head UP, got heel=${leewardHeel.heelAngle.toFixed(2)}, |TWA|=${Math.abs(leewardHeel.twaDeg).toFixed(1)}°`,
  );
  assert.ok(
    windwardHeel.heelAngle > 0.08 && Math.abs(windwardHeel.twaDeg) > 84,
    `Windward heel should create lee helm and bear AWAY, got heel=${windwardHeel.heelAngle.toFixed(2)}, |TWA|=${Math.abs(windwardHeel.twaDeg).toFixed(1)}°`,
  );
  assert.ok(
    Math.abs(windwardHeel.twaDeg) - Math.abs(leewardHeel.twaDeg) > 30,
    `Weight/heel steering spread should exceed 30°, got ${(Math.abs(windwardHeel.twaDeg) - Math.abs(leewardHeel.twaDeg)).toFixed(1)}°`,
  );
});

test('raising centreboard and shifting weight aft moves CLR aft (more lee helm than board down + weight forward)', () => {
  const setup = makeSetup({ rigClass: 'RIG576', weightKg: 74, baseWindKnots: 13, waveHeightM: 0.05 });

  const clrForward = runSteps(
    setup,
    (s) => {
      s.heading = (285 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.55;
      s.controls.centreboard = 1.0;
      s.body.lateral = 0.5;
      s.body.foreAft = 0.7;
    },
    80,
  );

  const clrAft = runSteps(
    setup,
    (s) => {
      s.heading = (285 * Math.PI) / 180;
      s.vx = Math.sin(s.heading) * 3.2;
      s.vz = -Math.cos(s.heading) * 3.2;
      s.controls.mainsheet = 0.55;
      s.controls.centreboard = 0.2;
      s.body.lateral = 0.5;
      s.body.foreAft = -0.7;
    },
    80,
  );

  assert.ok(
    Math.abs(clrAft.twaDeg) > Math.abs(clrForward.twaDeg) + 5,
    `Board up + weight aft should bear further away than board down + weight forward (aft=${Math.abs(clrAft.twaDeg).toFixed(1)}° vs fwd=${Math.abs(clrForward.twaDeg).toFixed(1)}°)`,
  );
});

test('direct HUD rudderTarget steers smoothly and auto-centers cleanly to 0 on release', () => {
  const setup = makeSetup({ rigClass: 'RIG576', baseWindKnots: 12, waveHeightM: 0.05 });
  const state = createInitialBoatState(setup);
  const inputs = createEmptyInputs();
  inputs.rudderTarget = 0.85;
  for (let i = 0; i < 30; i++) {
    stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
  }
  assert.ok(state.rudderAngle > 0.45, `Expected positive rudder angle while holding starboard target, got ${state.rudderAngle.toFixed(3)}`);

  inputs.rudderTarget = null;
  for (let i = 0; i < 40; i++) {
    stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
  }
  assert.ok(Math.abs(state.rudderAngle) < 0.02, `Expected rudder to cleanly center to 0 on release, got ${state.rudderAngle.toFixed(4)}`);
});

import {
  COMMITTEE_BOAT_SPEC,
  GRANITE_SKERRY_REEFS,
  SKERRIES_HARBOUR_SPEC,
  PIN_END_RIB_SPEC,
  clearDinghyFromHazard,
  resolveDinghyCollisions,
  sampleSafetyRibKinematics,
} from './worldObstacles';

test('solid collision stops boat from clipping through Red Island and Granite Skerry Reef', () => {
  const setup = makeSetup({ baseWindKnots: 14, waveHeightM: 0.05 });
  const state = createInitialBoatState(setup);

  // Sail directly toward the center of the Granite Skerry Reef from just seaward of it
  const reef = GRANITE_SKERRY_REEFS[0];
  state.x = reef.x + 11.5;
  state.z = reef.z;
  state.heading = (270 * Math.PI) / 180; // West (-X) straight into reef
  state.vx = -4.2;
  state.vz = 0;

  let hitDetected = false;
  const inputs = createEmptyInputs();
  for (let i = 0; i < 40; i++) {
    const col = stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
    if (col.hitRocks) {
      hitDetected = true;
      break;
    }
  }
  assert.equal(hitDetected, true, 'Approaching granite skerry reef should register hitRocks collision');
  assert.ok(state.x > reef.x + 6.5, `Boat must stay outside rock radius without clipping inside (got x=${state.x.toFixed(2)})`);

  // Verify Red Island perimeter blocks inward travel too
  const islandState = createInitialBoatState(setup);
  const redBluff = SKERRIES_HARBOUR_SPEC.redIslandBluffs[0];
  islandState.x =
    SKERRIES_HARBOUR_SPEC.x +
    redBluff.x * Math.cos(SKERRIES_HARBOUR_SPEC.rotY) +
    redBluff.z * Math.sin(SKERRIES_HARBOUR_SPEC.rotY);
  islandState.z =
    SKERRIES_HARBOUR_SPEC.z -
    redBluff.x * Math.sin(SKERRIES_HARBOUR_SPEC.rotY) +
    redBluff.z * Math.cos(SKERRIES_HARBOUR_SPEC.rotY);
  const islandCol = resolveDinghyCollisions(islandState, 0);
  assert.equal(islandCol.hitRocks, true, 'Boat overlapping Red Island should register hitRocks');

  clearDinghyFromHazard(islandState, 'rocks', islandCol.normalX, islandCol.normalZ);
  assert.equal(islandState.vx, 0);
  assert.equal(islandState.isCapsized, false);
});

test('solid collision blocks clipping through moving Humber Safety RIB and clears safely', () => {
  const setup = makeSetup({ baseWindKnots: 12, waveHeightM: 0.05 });
  const state = createInitialBoatState(setup);
  const worldTimeSec = 10.5;
  const rib = sampleSafetyRibKinematics(worldTimeSec);

  // Place player approaching right alongside the Safety RIB's starboard side
  const rgtX = Math.cos(rib.heading);
  const rgtZ = Math.sin(rib.heading);
  state.x = rib.x + rgtX * 1.4;
  state.z = rib.z + rgtZ * 1.4;
  state.vx = -rgtX * 3.5;
  state.vz = -rgtZ * 3.5;

  const col = stepDinghyPhysics(state, setup, createEmptyInputs(), 0.025, {
    enableDynamicWind: false,
    worldTimeSec,
  });

  assert.equal(col.hitSafetyRib, true, 'Contacting moving Safety RIB should register hitSafetyRib collision');
  const postDist = Math.hypot(state.x - rib.x, state.z - rib.z);
  assert.ok(postDist >= 1.85, `Boat should be pushed cleanly outside Safety RIB collar (dist=${postDist.toFixed(2)}m)`);

  clearDinghyFromHazard(state, 'safetyRib', col.normalX, col.normalZ);
  const clearedDist = Math.hypot(state.x - rib.x, state.z - rib.z);
  assert.ok(clearedDist > 6.5, `Recovery should place dinghy safely clear of RIB (dist=${clearedDist.toFixed(2)}m)`);
});

test('staying capsized accumulates capsizeDurationSec past WIPEOUT threshold and resets on righting', () => {
  const setup = makeSetup({ rigClass: 'RIG706', weightKg: 54, baseWindKnots: 22 });
  const state = createInitialBoatState(setup);
  state.isCapsized = true;
  state.heelAngle = 1.4;
  const inputs = createEmptyInputs();

  for (let i = 0; i < 140; i++) {
    stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
  }
  assert.equal(state.isCapsized, true);
  assert.ok(state.capsizeDurationSec >= 3.4, `Expected sustained capsize duration >= 3.4s, got ${state.capsizeDurationSec.toFixed(2)}s`);

  rightCapsizedBoat(state);
  assert.equal(state.isCapsized, false);
  assert.equal(state.capsizeDurationSec, 0);
});

test('gybing downwind with a slack mainsheet and no tug triggers transom-corner gybe snag', () => {
  const setup = makeSetup({ baseWindKnots: 14, waveHeightM: 0.05 });
  const state = createInitialBoatState(setup);
  // Broad reach port gybe (heading 205 deg, wind from North 0 deg => boom to port, boomSide = -1)
  state.heading = (205 * Math.PI) / 180;
  state.vx = Math.sin(state.heading) * 3.4;
  state.vz = -Math.cos(state.heading) * 3.4;
  state.boomAngle = -0.9;
  state.prevBoomSide = -1;
  state.controls.mainsheet = 0.14;
  state.sheetTugTimerSec = 0;

  const inputs = createEmptyInputs();
  inputs.steerLeft = true; // bear off by the lee through 180 deg onto starboard gybe (~150 deg)
  let snagged = false;
  for (let i = 0; i < 120; i++) {
    const res = stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
    if (res.hitGybeSnag) {
      snagged = true;
      break;
    }
  }
  assert.equal(snagged, true, 'Slack downwind gybe without sheet tug should catch on transom corner');

  clearGybeSnag(state);
  assert.ok(state.controls.mainsheet >= 0.36);
  assert.ok(state.sheetTugTimerSec > 1.0);
});

test('giving mainsheet an extra tug during downwind gybe clears transom corner without snagging', () => {
  const setup = makeSetup({ baseWindKnots: 14, waveHeightM: 0.05 });
  const state = createInitialBoatState(setup);
  state.heading = (205 * Math.PI) / 180;
  state.vx = Math.sin(state.heading) * 3.4;
  state.vz = -Math.cos(state.heading) * 3.4;
  state.boomAngle = -0.9;
  state.prevBoomSide = -1;
  state.controls.mainsheet = 0.14;

  const inputs = createEmptyInputs();
  inputs.steerLeft = true;
  inputs.sheetIn = true; // sailor gives the mainsheet a timely tug through the gybe!
  let snagged = false;
  for (let i = 0; i < 120; i++) {
    const res = stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
    if (res.hitGybeSnag) {
      snagged = true;
    }
  }
  assert.equal(snagged, false, 'Tugging mainsheet while gybing should prevent transom-corner snag');
});

test('RRS Rule 26 5-4-1-0 sequence triggers exact flag states and horn signals', () => {
  const setup = makeSetup({ courseMode: 'fleet', baseWindKnots: 12, waveHeightM: 0.05 });
  const state = createInitialBoatState(setup);
  const inputs = createEmptyInputs();

  // First step at 5:00 fires Warning Signal (Class Flag UP, short horn)
  const sig5 = stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false }).rule26Signal;
  assert.equal(sig5?.id, 'warning_5');
  assert.equal(sig5?.sound, 'short');
  assert.equal(state.classFlagUp, true);
  assert.equal(state.prepFlagUp, false);

  // Crossing 4:00 (240s) fires Preparatory Signal (P Flag UP, short horn)
  jumpStartCountdown(state, 240.02);
  const sig4 = stepDinghyPhysics(state, setup, inputs, 0.04, { enableDynamicWind: false }).rule26Signal;
  assert.equal(sig4?.id, 'prep_4');
  assert.equal(sig4?.sound, 'short');
  assert.equal(state.classFlagUp, true);
  assert.equal(state.prepFlagUp, true);

  // Crossing 1:00 (60s) lowers P Flag + fires 1 LONG horn
  jumpStartCountdown(state, 60.02);
  const sig1 = stepDinghyPhysics(state, setup, inputs, 0.04, { enableDynamicWind: false }).rule26Signal;
  assert.equal(sig1?.id, 'one_min_1');
  assert.equal(sig1?.sound, 'long');
  assert.equal(state.classFlagUp, true);
  assert.equal(state.prepFlagUp, false);

  // Crossing 0:00 (0s) lowers Class Flag + starts race!
  jumpStartCountdown(state, 0.02);
  state.z = START_FINISH_LINE.z + 12; // safely below line
  const sig0 = stepDinghyPhysics(state, setup, inputs, 0.04, { enableDynamicWind: false }).rule26Signal;
  assert.equal(sig0?.id, 'start_0');
  assert.equal(sig0?.sound, 'short');
  assert.equal(state.racePhase, 'racing');
  assert.equal(state.classFlagUp, false);
  assert.equal(state.isOcs, false);
});

test('OCS over-early detection triggers recall signal, blocks Mark 1 rounding, and clears after dipping back', () => {
  const setup = makeSetup({ courseMode: 'olympic', baseWindKnots: 12, waveHeightM: 0.05 });
  const state = createInitialBoatState(setup);
  const inputs = createEmptyInputs();

  // Place boat 6m past the start line at 0:00 gun
  state.x = 0;
  state.z = START_FINISH_LINE.z - 6;
  const ocsSig = jumpStartCountdown(state, 0);
  assert.equal(ocsSig?.id, 'ocs_recall');
  assert.equal(ocsSig?.sound, 'recall');
  assert.equal(state.isOcs, true);

  // Attempt to round Mark 1 while OCS must be ignored
  state.x = COURSE_MARKS[0].x;
  state.z = COURSE_MARKS[0].z;
  stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
  assert.equal(state.marksRounded, 0, 'OCS boat must not score Mark 1 until dipping below the start line');

  // Dip back 3m below Start Line -> clears OCS cleanly
  state.x = 0;
  state.z = START_FINISH_LINE.z + 3;
  stepDinghyPhysics(state, setup, inputs, 0.025, { enableDynamicWind: false });
  assert.equal(state.isOcs, false, 'Dipping back below the start line should clear OCS');
});

test('solid collision stops boat from clipping through Committee Boat and Pin-End Line RIB', () => {
  const setup = makeSetup({ courseMode: 'fleet', baseWindKnots: 12, waveHeightM: 0.05 });

  const cbState = createInitialBoatState(setup);
  cbState.x = COMMITTEE_BOAT_SPEC.x;
  cbState.z = COMMITTEE_BOAT_SPEC.z;
  const cbCol = resolveDinghyCollisions(cbState, 0);
  assert.equal(cbCol.hitSafetyRib, true);
  assert.equal(cbCol.obstacleLabel, 'Committee Boat');

  const pinRibState = createInitialBoatState(setup);
  pinRibState.x = PIN_END_RIB_SPEC.x;
  pinRibState.z = PIN_END_RIB_SPEC.z;
  const pinCol = resolveDinghyCollisions(pinRibState, 0);
  assert.equal(pinCol.hitSafetyRib, true);
  assert.equal(pinCol.obstacleLabel, 'Pin-End Line RIB');
});





test('non-finite boat state is sanitized and never propagates through physics', () => {
  const setup = makeSetup({ baseWindKnots: 14, waveHeightM: 0.9 });
  const state = createInitialBoatState(setup);
  const inputs = createEmptyInputs();
  state.vx = Number.NaN;
  state.x = Number.POSITIVE_INFINITY;
  state.controls.mainsheet = Number.NaN;

  assert.equal(sanitizeBoatState(state), false);
  for (let i = 0; i < 120; i++) {
    stepDinghyPhysics(state, setup, inputs, 1 / 120, { enableDynamicWind: false });
  }

  const numericKeys = [
    'x', 'z', 'vx', 'vz', 'heading', 'yawRate', 'heelAngle', 'speedKnots',
    'forwardSpeedMs', 'vmgKnots', 'twaDeg', 'awaDeg', 'awsKnots', 'trueWindKnots',
  ] as const;
  for (const key of numericKeys) {
    assert.ok(Number.isFinite(state[key]), `${key} should stay finite`);
  }
  assert.ok(Number.isFinite(state.controls.mainsheet));
  assert.ok(Number.isFinite(state.body.lateral));
});

test('fleet separation pushes AI hulls apart and never leaves them overlapping', () => {
  const setup = makeSetup({ courseMode: 'fleet' });
  const fleet = createFleetCompetitors(setup);
  fleet[0].state.x = 0;
  fleet[0].state.z = 0;
  fleet[1].state.x = 0.4;
  fleet[1].state.z = 0.2;
  for (const comp of fleet.slice(2)) {
    comp.state.x = 80;
    comp.state.z = 80;
  }

  for (let i = 0; i < 30; i++) applyFleetSeparation(fleet);

  const dist = Math.hypot(fleet[1].state.x - fleet[0].state.x, fleet[1].state.z - fleet[0].state.z);
  assert.ok(dist >= 4.3, `expected separated hulls, got ${dist.toFixed(2)} m`);
  assert.ok(Number.isFinite(fleet[0].state.x) && Number.isFinite(fleet[1].state.z));
});

test('fleet AI escapes irons when stalled head to wind', () => {
  const setup = makeSetup({ courseMode: 'fleet', baseWindKnots: 12, aiDifficulty: 'expert' });
  const fleet = createFleetCompetitors(setup);
  const comp = fleet[0];
  jumpStartCountdown(comp.state, 0);
  comp.state.heading = 0;
  comp.state.x = 0;
  comp.state.z = 60;
  comp.state.speedKnots = 0.1;
  comp.state.vx = 0;
  comp.state.vz = 0;
  const startHeading = comp.state.heading;

  for (let i = 0; i < 480; i++) {
    stepFleetCompetitor(comp, setup, 1 / 120, false);
  }

  const headingMoved = Math.abs(
    Math.atan2(Math.sin(comp.state.heading - startHeading), Math.cos(comp.state.heading - startHeading)),
  );
  assert.ok(headingMoved > 0.35, `expected AI to bear away out of irons, moved ${headingMoved.toFixed(2)} rad`);
});
