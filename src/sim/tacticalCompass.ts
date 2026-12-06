/**
 * @file tacticalCompass.ts
 * @author Dónal Ruaidhrí Maxwell
 *
 * First coding project note:
 * Sailing race strategy boils down to "sail the lifted tack, tack on headers".
 * Here I compute whether a wind shift helps or hurts whichever tack or gybe you are on right now!
 */

import { BoatState } from './dinghyTypes';
import { normalizeDeg360 } from './dinghyPhysics';

export type ShiftStatus = 'LIFT' | 'HEADER' | 'NEUTRAL';
export type TacticalAdvice = 'HOLD' | 'TACK' | 'GYBE' | 'STEADY';
export type ShiftTrend = 'RIGHT' | 'LEFT' | 'STEADY';

export interface TacticalCompassData {
  /** Current boat magnetic heading in degrees [0, 360), 0 = North */
  headingDeg: number;
  /** 8-point compass cardinal label */
  cardinal: string;
  /** Live True Wind Direction ("from" bearing) [0, 360) */
  trueWindDirDeg: number;
  /** Reference mean True Wind Direction [0, 360) */
  referenceWindDirDeg: number;
  /** Signed wind shift from reference (+ = Right/Veer, - = Left/Back) */
  windShiftDeg: number;
  /** True Wind Angle relative to boat bow (+ = Starboard, - = Port) */
  twaDeg: number;
  /** Apparent Wind Angle relative to boat bow (+ = Starboard, - = Port) */
  awaDeg: number;
  /** Current tack / gybe side */
  tack: 'STBD' | 'PORT';
  /** Whether boat is sailing downwind (|TWA| >= 105 deg) */
  isDownwind: boolean;
  /**
   * Tactical lift/header magnitude in degrees:
   *  > 0 => LIFT (wind shifted favorably, pointing closer to mark / axis)
   *  < 0 => HEADER (wind shifted unfavorably, pushed away from mark / axis)
   */
  liftHeaderDeg: number;
  shiftStatus: ShiftStatus;
  advice: TacticalAdvice;
  /** Expected compass heading after tacking/gybing at the same TWA */
  oppositeTackHeadingDeg: number;
  /** Active course mark bearing relative to bow [-180, +180) */
  relativeMarkDeg: number;
  /** Direction the wind is currently trending relative to previous sample */
  shiftTrend: ShiftTrend;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/**
 * Shortest signed angular difference (a - b) wrapped into [-180, +180).
 */
export function signedAngleDiffDeg(aDeg: number, bDeg: number): number {
  let diff = ((aDeg - bDeg + 180) % 360 + 360) % 360 - 180;
  if (diff === -180) diff = 180;
  return diff;
}

export function headingToCardinal(headingDeg: number): string {
  const norm = normalizeDeg360(headingDeg);
  const idx = Math.round(norm / 45) % 8;
  return CARDINALS[idx];
}

/**
 * Computes pure sailing tactical compass metrics (heading, wind relative to boat,
 * true wind shift, tack-aware headers & lifts, and opposite-tack target heading).
 */
export function computeTacticalCompassData(
  state: Pick<
    BoatState,
    'heading' | 'trueWindDirDeg' | 'twaDeg' | 'awaDeg' | 'bearingToMarkDeg'
  >,
  referenceWindDirDeg: number,
  prevWindShiftDeg?: number,
): TacticalCompassData {
  const headingDeg = normalizeDeg360((state.heading * 180) / Math.PI);
  const trueWindDirDeg = normalizeDeg360(state.trueWindDirDeg);
  const refDir = normalizeDeg360(referenceWindDirDeg);

  // Positive windShiftDeg = Right shift (Veer/CW); Negative = Left shift (Back/CCW)
  const windShiftDeg = signedAngleDiffDeg(trueWindDirDeg, refDir);

  const tackSign = state.twaDeg >= 0 ? 1 : -1;
  const tack: 'STBD' | 'PORT' = tackSign > 0 ? 'STBD' : 'PORT';
  const absTwa = Math.abs(state.twaDeg);
  const isDownwind = absTwa >= 105;

  // Upwind: Right shift lifts Starboard tack & headers Port tack.
  // Downwind: Left shift lifts Starboard gybe & headers Port gybe.
  const liftHeaderDeg = windShiftDeg * tackSign * (isDownwind ? -1 : 1);

  let shiftStatus: ShiftStatus = 'NEUTRAL';
  if (liftHeaderDeg >= 2.0) shiftStatus = 'LIFT';
  else if (liftHeaderDeg <= -2.0) shiftStatus = 'HEADER';

  let advice: TacticalAdvice = 'STEADY';
  if (liftHeaderDeg <= -4.5) {
    advice = isDownwind ? 'GYBE' : 'TACK';
  } else if (liftHeaderDeg >= 3.5) {
    advice = 'HOLD';
  }

  // On Starboard tack (twa > 0), boat heads at TWD - absTwa; tacking puts boat at TWD + absTwa.
  const oppositeTackHeadingDeg = normalizeDeg360(trueWindDirDeg + tackSign * absTwa);
  const relativeMarkDeg = signedAngleDiffDeg(state.bearingToMarkDeg, headingDeg);

  let shiftTrend: ShiftTrend = 'STEADY';
  if (prevWindShiftDeg !== undefined) {
    const delta = windShiftDeg - prevWindShiftDeg;
    if (delta > 0.25) shiftTrend = 'RIGHT';
    else if (delta < -0.25) shiftTrend = 'LEFT';
  }

  return {
    headingDeg,
    cardinal: headingToCardinal(headingDeg),
    trueWindDirDeg,
    referenceWindDirDeg: refDir,
    windShiftDeg,
    twaDeg: state.twaDeg,
    awaDeg: state.awaDeg,
    tack,
    isDownwind,
    liftHeaderDeg,
    shiftStatus,
    advice,
    oppositeTackHeadingDeg,
    relativeMarkDeg,
    shiftTrend,
  };
}
