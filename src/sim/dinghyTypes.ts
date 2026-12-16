/**
 * @file dinghyTypes.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * I put all the TypeScript interfaces and boat measurements in this one types file
 * first so the physics math, 3D models, and React HUD all speak the exact same language!
 */

export type DinghyRigClass = 'RIG470' | 'RIG576' | 'RIG706' | 'RIG810';

export type SailorGender = 'female' | 'male';

export type SafetyDriverId = 'veteran' | 'lady' | 'rugged';

export type GamePhase = 'title' | 'playing' | 'paused' | 'finished';

export type ArcadeCutsceneType = 'rocks' | 'safetyRib' | 'capsize';

export interface ArcadeCutsceneEvent {
  type: ArcadeCutsceneType;
  normalX: number;
  normalZ: number;
  obstacleLabel?: string | null;
  hitCount: number;
  driverId: SafetyDriverId;
}

export type CameraMode = 'chase' | 'firstPerson' | 'helm' | 'tactical' | 'orbit' | 'safetyRib';

export type CourseMode = 'practice' | 'olympic' | 'fleet';

export type RacePhase = 'prestart' | 'racing' | 'finished';

export type Rule26SignalId = 'warning_5' | 'prep_4' | 'one_min_1' | 'start_0' | 'ocs_recall';

export interface Rule26SignalEvent {
  id: Rule26SignalId;
  label: string;
  sound: 'short' | 'long' | 'recall';
  classFlagUp: boolean;
  prepFlagUp: boolean;
  finishFlagUp: boolean;
}

export type FleetDifficulty = 'beginner' | 'intermediate' | 'expert';

export interface AutoTrimConfig {
  vang: boolean;
  downhaul: boolean;
  outhaul: boolean;
}

export interface RecommendedTrim {
  vang: number;
  downhaul: number;
  outhaul: number;
}

export interface DinghyRigSpec {
  id: DinghyRigClass;
  label: string;
  shortLabel: string;
  sailAreaM2: number;
  sailAreaSqFt: number;
  ceHeightM: number;
  mastHeightM: number;
  boomLengthM: number;
  luffLengthM: number;
  mastStiffness: number; // 0.72 (softest spar) .. 1.0 (stiffest full-rig spar)
  idealWeightRangeKg: [number, number];
  accentHex: string;
  description: string;
}

/**
 * First project note: Real-world sail areas for the three single-handed 4.2m Olympic dinghy rigs!
 * Using exact square meters and square feet instead of trademarked class names.
 */
export const DINGHY_RIG_SPECS: Record<DinghyRigClass, DinghyRigSpec> = {
  RIG470: {
    id: 'RIG470',
    label: '4.70 m²',
    shortLabel: '50.6 sq ft',
    sailAreaM2: 4.7,
    sailAreaSqFt: 50.6,
    ceHeightM: 2.02,
    mastHeightM: 4.85,
    boomLengthM: 2.55,
    luffLengthM: 4.35,
    mastStiffness: 0.72,
    idealWeightRangeKg: [45, 62],
    accentHex: '#38bdf8',
    description: 'Compact 4.70 m² (50.6 sq ft) sail with pre-bent lower spar. Forgiving heeling moment for lighter sailors or heavy breeze.',
  },
  RIG576: {
    id: 'RIG576',
    label: '5.76 m²',
    shortLabel: '62.0 sq ft',
    sailAreaM2: 5.76,
    sailAreaSqFt: 62.0,
    ceHeightM: 2.34,
    mastHeightM: 5.38,
    boomLengthM: 2.68,
    luffLengthM: 4.82,
    mastStiffness: 0.86,
    idealWeightRangeKg: [58, 76],
    accentHex: '#f59e0b',
    description: 'Radial-cut 5.76 m² (62.0 sq ft) sail with responsive flexible lower mast. Balanced power across all wind bands.',
  },
  RIG706: {
    id: 'RIG706',
    label: '7.06 m²',
    shortLabel: '76.0 sq ft',
    sailAreaM2: 7.06,
    sailAreaSqFt: 76.0,
    ceHeightM: 2.66,
    mastHeightM: 5.95,
    boomLengthM: 2.74,
    luffLengthM: 5.36,
    mastStiffness: 1.0,
    idealWeightRangeKg: [75, 92],
    accentHex: '#ef4444',
    description: 'Full 7.06 m² (76.0 sq ft) Olympic-size rig. Tall center of effort rewards hard hiking and active vang-sheeting in gusts.',
  },
  RIG810: {
    id: 'RIG810',
    label: '8.10 m²',
    shortLabel: '87.2 sq ft',
    sailAreaM2: 8.1,
    sailAreaSqFt: 87.2,
    ceHeightM: 2.92,
    mastHeightM: 6.45,
    boomLengthM: 2.98,
    luffLengthM: 5.88,
    mastStiffness: 1.12,
    idealWeightRangeKg: [85, 120],
    accentHex: '#a855f7',
    description: 'Rooster 8.1 composite rig: an 8.10 m² (87.2 sq ft) laminate sail on a stiffer, taller spar. Big horsepower upwind for heavy sailors who can hike it flat.',
  },
};

export interface SailorSetup {
  rigClass: DinghyRigClass;
  gender: SailorGender;
  weightKg: number; // 45..175
  heightCm: number; // 150..205
  baseWindKnots: number; // 6..24
  baseWindDirDeg: number; // 0 = North wind (blowing toward South)
  waveHeightM: number; // 0.05 (flat lake) .. 1.80 (steep chop)
  courseMode: CourseMode;
  fleetDifficulty: FleetDifficulty;
}

export interface RigControls {
  mainsheet: number; // 0 = fully eased (86°), 1 = sheeted hard in (6°)
  vang: number; // 0 = off/loose, 1 = cranked hard
  downhaul: number; // 0 = off, 1 = max cunningham
  outhaul: number; // 0 = loose/deep foot, 1 = bar-tight flat
  centreboard: number; // 0.15 = mostly up (downwind), 1 = full down (upwind)
}

export interface BodyPosition {
  /** Lateral position: -1 = full port hike, 0 = centerline, +1 = full starboard hike */
  lateral: number;
  /** Fore-aft position: -1 = aft near transom, 0 = mid-cockpit, +1 = forward near trunk */
  foreAft: number;
}

export interface ControlInputs {
  steerLeft: boolean; // A
  steerRight: boolean; // D
  sheetIn: boolean; // W
  sheetEase: boolean; // S
  vangTighten: boolean; // E
  vangEase: boolean; // Q
  downhaulTighten: boolean; // X
  downhaulEase: boolean; // Z
  outhaulTighten: boolean; // V
  outhaulEase: boolean; // C
  boardDown: boolean; // R
  boardUp: boolean; // F
  bodyForward: boolean; // I
  bodyAft: boolean; // K
  bodyPort: boolean; // J
  bodyStarboard: boolean; // L
  /** Optional direct helm target (-1 full port .. +1 full starboard) while dragging the HUD rudder bar */
  rudderTarget?: number | null;
}

export type PointOfSail =
  | 'In Irons'
  | 'Close-Hauled'
  | 'Close Reach'
  | 'Beam Reach'
  | 'Broad Reach'
  | 'Running';

export interface CourseMark {
  id: string;
  name: string;
  x: number;
  z: number;
  colorHex: string;
  radius: number;
}

export interface CourseLeg {
  markIndex: number; // index into COURSE_MARKS
  label: string;
}

export interface FleetCompetitor {
  id: string;
  name: string;
  sailNumber: string;
  gender: SailorGender;
  hullAccentHex: string;
  pfdHex: string;
  setup: SailorSetup;
  state: BoatState;
  skillJitter: number; // deterministic slight variation per boat
  tackBias: number; // -1 or +1 preferred layline tack
  tackHoldTimer: number;
  finished: boolean;
  finishTimeSec: number | null;
}

export interface RaceStanding {
  id: string;
  name: string;
  sailNumber: string;
  isPlayer: boolean;
  rank: number;
  legIndex: number;
  distanceToMarkM: number;
  finished: boolean;
  finishTimeSec: number | null;
}

export interface BoatState {
  // Position in world meters (North = -Z, East = +X)
  x: number;
  z: number;
  // World velocity m/s
  vx: number;
  vz: number;
  // Heading in radians: 0 = North (-Z), +PI/2 = East (+X)
  heading: number;
  yawRate: number;
  // Rudder angle in radians (+ = turning right/starboard, - = turning left/port)
  rudderAngle: number;
  // Heel in radians (+ = starboard heel, - = port heel)
  heelAngle: number;
  heelVel: number;
  // Pitch in radians (+ = bow up)
  pitchAngle: number;
  pitchVel: number;
  // Sail & boom physical state
  boomAngle: number; // radians, + = boom to starboard, - = boom to port
  sailCamber: number; // 0.04..0.18 normalized draft depth
  sailDraftPos: number; // 0.30..0.52 fraction from luff
  sailTwist: number; // 0.05..0.45 radians of upper leech twist
  mastBend: number; // 0..1 normalized aft bend
  luffing: number; // 0..1 intensity of luff flutter
  // Controls & body
  controls: RigControls;
  autoTrim: AutoTrimConfig;
  recommendedTrim: RecommendedTrim;
  body: BodyPosition;
  // Derived live telemetry
  speedKnots: number;
  forwardSpeedMs: number;
  leewayDeg: number;
  vmgKnots: number;
  trueWindKnots: number;
  trueWindDirDeg: number; // meteorological "from" deg
  twaDeg: number; // signed -180..+180 (+ = wind from starboard)
  awaDeg: number; // signed -180..+180 (+ = apparent wind from starboard)
  awsKnots: number;
  pointOfSail: PointOfSail;
  sailEfficiency: number; // 0..1
  weatherHelm: number; // -1 (lee helm) .. +1 (heavy weather helm)
  rightingMomentNm: number;
  heelingMomentNm: number;
  isPlaning: boolean;
  isSurfingWave: boolean;
  isCapsized: boolean;
  capsizeDurationSec: number;
  telltaleWindward: number; // 0 = stalled/lifting, 1 = streaming cleanly
  telltaleLeeward: number; // 0 = stalled, 1 = streaming cleanly
  // Course & Race tracking
  activeLegIndex: number; // 0..legs.length-1
  totalLegs: number;
  activeLegLabel: string;
  activeMarkIndex: number; // index in COURSE_MARKS
  marksRounded: number;
  lapsCompleted: number;
  racePhase: RacePhase;
  startCountdownSec: number; // 300 down to 0 during RRS Rule 26 sequence
  raceElapsedSec: number; // race timer counting up after 0:00 start gun
  isOcs: boolean; // On Course Side (crossed start line early at 0:00)
  classFlagUp: boolean;
  prepFlagUp: boolean;
  finishFlagUp: boolean;
  lastRule26SignalId: Rule26SignalId | null;
  lastRule26Label: string | null;
  startLineDistM: number; // >0 = safely leeward/below line, <0 = above/course side of line
  raceFinished: boolean;
  raceFinishTimeSec: number | null;
  raceRank: number; // 1-based rank in fleet mode
  totalRacers: number;
  sessionTimeSec: number;
  topSpeedKnots: number;
  distanceToMarkM: number;
  bearingToMarkDeg: number;
  // Roll-tack boost timer
  lastTackSide: number; // -1 or +1
  rollTackPulse: number;
  // Gybe transom-corner mainsheet tug tracking
  prevBoomSide: number; // -1 (port) or +1 (starboard)
  sheetTugTimerSec: number; // > 0 when mainsheet was tugged in recently
}
