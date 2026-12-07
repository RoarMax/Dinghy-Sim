/**
 * @file SailingHud.tsx
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * On a real racing dinghy you want open water right in front of your bow!
 * So I tucked telemetry into the top corners, put the tactical compass cleanly at top-center,
 * and made the bottom trim dock collapsible with [H].
 */

import React, { useRef } from 'react';
import {
  AiDifficulty,
  AutoTrimConfig,
  BoatState,
  CameraMode,
  CourseMode,
  DINGHY_RIG_SPECS,
  DinghyRigClass,
  RaceStanding,
  RigControls,
  SailorSetup,
} from '../sim/dinghyTypes';
import { COURSE_MARKS, clamp } from '../sim/dinghyPhysics';
import { WindRoseDial } from './WindRoseDial';
import { TacticalCompass } from './TacticalCompass';

interface SailingHudProps {
  state: BoatState;
  setup: SailorSetup;
  standings: RaceStanding[];
  cameraMode: CameraMode;
  muted: boolean;
  dockCollapsed: boolean;
  setupOpen: boolean;
  compassVisible: boolean;
  hideCapsizePrompt?: boolean;
  referenceWindDirDeg: number;
  hasCustomRef: boolean;
  shiftHistory: number[];
  onToggleCompass: () => void;
  onSetCustomRef: (twdDeg: number) => void;
  onResetRef: () => void;
  onToggleDock: () => void;
  onToggleSetup: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRightBoat: () => void;
  onSetupChange: (next: SailorSetup) => void;
  onControlChange: <K extends keyof RigControls>(key: K, val: number) => void;
  onToggleAutoTrim: (key: keyof AutoTrimConfig) => void;
  onToggleAutoAll: () => void;
  onBodyChange: (lateral: number, foreAft: number) => void;
  onSteerHold: (dir: 'left' | 'right', active: boolean) => void;
  onRudderTargetChange: (target: number | null) => void;
}

const RIG_ORDER: DinghyRigClass[] = ['RIG470', 'RIG576', 'RIG706'];
const COURSE_MODES: Array<{ id: CourseMode; label: string }> = [
  { id: 'practice', label: 'Practice' },
  { id: 'olympic', label: 'Olympic' },
  { id: 'fleet', label: 'Fleet' },
];
const DIFFICULTIES: Array<{ id: AiDifficulty; label: string }> = [
  { id: 'beginner', label: 'Beg' },
  { id: 'intermediate', label: 'Int' },
  { id: 'expert', label: 'Exp' },
];

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  firstPerson: '1st Person',
  helm: 'Helm',
  tactical: 'Tactical',
  orbit: 'Orbit',
  safetyRib: 'Safety RIB',
};

export const SailingHud: React.FC<SailingHudProps> = ({
  state,
  setup,
  standings,
  cameraMode,
  muted,
  dockCollapsed,
  setupOpen,
  compassVisible,
  hideCapsizePrompt = false,
  referenceWindDirDeg,
  hasCustomRef,
  shiftHistory,
  onToggleCompass,
  onSetCustomRef,
  onResetRef,
  onToggleDock,
  onToggleSetup,
  onCycleCamera,
  onToggleMute,
  onPause,
  onRightBoat,
  onSetupChange,
  onControlChange,
  onToggleAutoTrim,
  onToggleAutoAll,
  onBodyChange,
  onSteerHold,
  onRudderTargetChange,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const rudderBarRef = useRef<HTMLDivElement | null>(null);
  const rigSpec = DINGHY_RIG_SPECS[setup.rigClass];
  const activeMark = COURSE_MARKS[state.activeMarkIndex];

  const heelDeg = Math.round(Math.abs((state.heelAngle * 180) / Math.PI));
  const heelSide = Math.abs(state.heelAngle) < 0.04 ? 'FLAT' : state.heelAngle > 0 ? 'STBD' : 'PORT';
  const heelWarn = heelDeg >= 24;

  const rudderNorm = clamp(state.rudderAngle / 0.65, -1, 1);
  const rudderDeg = Math.round((state.rudderAngle * 180) / Math.PI);
  const helmBalanceLabel =
    state.weatherHelm > 0.14 ? 'WTH ↑' : state.weatherHelm < -0.14 ? 'LEE ↓' : 'BAL';
  const helmBalanceColor =
    state.weatherHelm > 0.14
      ? 'text-amber-300'
      : state.weatherHelm < -0.14
        ? 'text-sky-300'
        : 'text-emerald-400';

  const updateBodyFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = clamp(((clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = clamp(-(((clientY - rect.top) / rect.height) * 2 - 1), -1, 1);
    onBodyChange(nx, ny);
  };

  const updateRudderFromPointer = (clientX: number) => {
    const el = rudderBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = clamp(((clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    onRudderTargetChange(nx);
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* TOP-LEFT: Compact Nautical Telemetry & Wind Rose */}
      <div className="absolute top-4 left-4 flex items-start gap-3 bg-[#091624]/88 border border-sky-200/20 rounded-lg p-3 shadow-lg pointer-events-auto">
        <WindRoseDial state={state} />

        <div className="flex flex-col justify-between min-w-[200px] gap-1.5">
          <div className="flex items-baseline gap-4">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Speed
              </div>
              <div className="flex items-baseline gap-1">
                <span
                  data-testid="hud-speed"
                  className="font-display text-4xl font-bold leading-none text-white font-mono-num"
                >
                  {state.speedKnots.toFixed(1)}
                </span>
                <span className="text-xs font-mono-num text-sky-300">kts</span>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                VMG
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-2xl font-semibold leading-none text-sky-200 font-mono-num">
                  {state.vmgKnots.toFixed(1)}
                </span>
                <span className="text-[11px] font-mono-num text-slate-400">kts</span>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Heel
              </div>
              <div className={`font-display text-2xl font-semibold leading-none font-mono-num ${heelWarn ? 'text-amber-400' : 'text-slate-100'}`}>
                {heelDeg}°
                <span className="text-[10px] ml-1 text-slate-400">{heelSide}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs border-t border-slate-700/60 pt-1.5">
            <span data-testid="hud-pos" className="font-semibold text-amber-400 whitespace-nowrap">
              {state.pointOfSail}
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="font-mono-num text-sky-300 whitespace-nowrap">
              TWS {Math.round(state.trueWindKnots)} kts
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="font-mono-num text-slate-300 whitespace-nowrap">
              TWA {Math.round(Math.abs(state.twaDeg))}°
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-300 font-mono-num gap-2">
            <span className="truncate max-w-[165px]" title={state.activeLegLabel}>
              {state.activeLegLabel
                ? `${state.activeLegLabel.split('·')[0].trim()} · ${Math.round(state.distanceToMarkM)}m`
                : activeMark
                  ? `${activeMark.name.split('·')[0].trim()} ${Math.round(state.distanceToMarkM)}m`
                  : ''}
            </span>
            <span className={state.isSurfingWave || state.isPlaning ? 'text-sky-300 font-semibold' : 'text-slate-400'}>
              {state.isSurfingWave
                ? 'SURFING'
                : state.isPlaning
                  ? 'PLANING'
                  : state.luffing > 0.35
                    ? 'LUFFING'
                    : `CHOP ${setup.waveHeightM.toFixed(1)}m`}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 pt-0.5">
            <span>
              {rigSpec.label} ({rigSpec.shortLabel}) · {setup.weightKg}kg
            </span>
            {setup.courseMode === 'fleet' ? (
              <span data-testid="hud-fleet-rank" className="font-mono-num font-semibold text-amber-300">
                POS {state.raceRank}/{state.totalRacers} · {setup.aiDifficulty.toUpperCase()}
              </span>
            ) : (
              <span className={state.telltaleWindward > 0.65 && state.telltaleLeeward > 0.65 ? 'text-emerald-400' : 'text-amber-300'}>
                {state.telltaleWindward < 0.45
                  ? 'Trim In / Bear Off'
                  : state.telltaleLeeward < 0.45
                    ? 'Ease Sheet'
                    : 'Telltales Clean'}
              </span>
            )}
          </div>

          {setup.courseMode === 'fleet' && standings.length > 0 && (
            <div className="border-t border-slate-700/60 pt-1.5 mt-0.5 flex flex-col gap-0.5 text-[10px] font-mono-num">
              {standings.slice(0, 3).map((entry) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between ${
                    entry.isPlayer ? 'text-amber-300 font-semibold' : 'text-slate-300'
                  }`}
                >
                  <span>
                    {entry.rank}. {entry.name}
                  </span>
                  <span className="text-slate-400">
                    L{Math.min(entry.legIndex + 1, state.totalLegs)} · {Math.round(entry.distanceToMarkM)}m
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TOP-CENTER: Tactical Compass Overlay */}
      {compassVisible && (
        <div className="absolute top-4 left-0 right-0 mx-auto w-fit pointer-events-none">
          <TacticalCompass
            state={state}
            referenceWindDirDeg={referenceWindDirDeg}
            hasCustomRef={hasCustomRef}
            shiftHistory={shiftHistory}
            onSetCustomRef={onSetCustomRef}
            onResetRef={onResetRef}
          />
        </div>
      )}

      {/* TOP-RIGHT: Utility Controls */}
      <div className="absolute top-4 right-4 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleCompass();
          }}
          aria-pressed={compassVisible}
          aria-label={compassVisible ? 'Hide tactical compass' : 'Show tactical compass'}
          title="Toggle Tactical Compass [N]"
          className={`w-10 h-10 rounded-lg border flex items-center justify-center cursor-pointer ${
            compassVisible
              ? 'bg-[#12314f] border-sky-400/70 text-sky-300'
              : 'bg-[#091624]/88 hover:bg-[#112840] border-sky-200/20 text-slate-400'
          }`}
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
          </svg>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleCamera();
          }}
          aria-label={`Cycle camera view (${CAMERA_LABELS[cameraMode]})`}
          className="h-10 px-3 rounded-lg bg-[#091624]/88 hover:bg-[#112840] border border-sky-200/20 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4 text-sky-300" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          <span>{CAMERA_LABELS[cameraMode]} [B]</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleSetup();
          }}
          aria-expanded={setupOpen}
          aria-label="Open Rig and Sailor Setup"
          className={`h-10 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            setupOpen
              ? 'bg-amber-500 text-slate-950 border-amber-400'
              : 'bg-[#091624]/88 hover:bg-[#112840] border-sky-200/20 text-slate-100'
          }`}
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
          </svg>
          <span>Rig &amp; Sailor</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="w-10 h-10 rounded-lg bg-[#091624]/88 hover:bg-[#112840] border border-sky-200/20 text-slate-100 flex items-center justify-center cursor-pointer"
        >
          {muted ? (
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-sky-300" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          aria-label="Pause simulation"
          className="w-10 h-10 rounded-lg bg-[#091624]/88 hover:bg-[#112840] border border-sky-200/20 text-slate-100 flex items-center justify-center cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        </button>
      </div>

      {/* LIVE IN-SESSION RIG & SAILOR POPOVER */}
      {setupOpen && (
        <div
          role="region"
          aria-label="Live Rig and Sailor Configuration"
          className="absolute top-16 right-4 w-[310px] bg-[#091624]/95 border border-sky-200/25 rounded-lg p-4 shadow-xl pointer-events-auto flex flex-col gap-3"
        >
          <div className="flex items-center justify-between border-b border-slate-700/70 pb-2">
            <span className="font-display text-lg font-bold tracking-wide text-white">
              LIVE RIG &amp; SAILOR
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={onToggleSetup}
              aria-label="Close setup drawer"
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {RIG_ORDER.map((id) => {
              const active = setup.rigClass === id;
              return (
                <button
                  key={id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSetupChange({ ...setup, rigClass: id });
                  }}
                  className={`py-1.5 rounded text-xs font-semibold cursor-pointer border ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                  }`}
                >
                  {DINGHY_RIG_SPECS[id].label}
                </button>
              );
            })}
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="live-weight" className="text-slate-300">Sailor Weight</label>
              <span className="font-mono-num text-white">{setup.weightKg} kg</span>
            </div>
            <input
              id="live-weight"
              type="range"
              min={45}
              max={105}
              value={setup.weightKg}
              onChange={(e) => onSetupChange({ ...setup, weightKg: Number(e.target.value) })}
              className="w-full marine-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="live-height" className="text-slate-300">Sailor Height</label>
              <span className="font-mono-num text-white">{setup.heightCm} cm</span>
            </div>
            <input
              id="live-height"
              type="range"
              min={150}
              max={205}
              value={setup.heightCm}
              onChange={(e) => onSetupChange({ ...setup, heightCm: Number(e.target.value) })}
              className="w-full marine-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="live-wind" className="text-slate-300">Base Wind</label>
              <span className="font-mono-num text-sky-300">{setup.baseWindKnots} kts</span>
            </div>
            <input
              id="live-wind"
              type="range"
              min={6}
              max={24}
              value={setup.baseWindKnots}
              onChange={(e) => onSetupChange({ ...setup, baseWindKnots: Number(e.target.value) })}
              className="w-full marine-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="live-waves" className="text-slate-300">Waves &amp; Chop</label>
              <span className="font-mono-num text-amber-300">{setup.waveHeightM.toFixed(2)} m</span>
            </div>
            <input
              id="live-waves"
              type="range"
              min={0.05}
              max={1.8}
              step={0.05}
              value={setup.waveHeightM}
              onChange={(e) => onSetupChange({ ...setup, waveHeightM: Number(e.target.value) })}
              className="w-full marine-slider"
            />
          </div>

          <div className="border-t border-slate-700/70 pt-2.5 flex flex-col gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Course &amp; Fleet
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {COURSE_MODES.map((m) => {
                const active = setup.courseMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetupChange({ ...setup, courseMode: m.id });
                    }}
                    className={`py-1.5 rounded text-xs font-semibold cursor-pointer border ${
                      active
                        ? 'bg-sky-500 text-slate-950 border-sky-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {setup.courseMode === 'fleet' && (
              <div className="grid grid-cols-3 gap-1.5">
                {DIFFICULTIES.map((d) => {
                  const active = setup.aiDifficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSetupChange({ ...setup, aiDifficulty: d.id });
                      }}
                      className={`py-1 rounded text-[11px] font-semibold cursor-pointer border ${
                        active
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CAPSIZE RECOVERY PROMPT */}
      {state.isCapsized && !hideCapsizePrompt && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#091624]/95 border border-amber-400/70 rounded-lg px-6 py-4 shadow-2xl pointer-events-auto flex flex-col items-center gap-3">
          <div className="font-display text-3xl font-bold text-amber-400 tracking-wide">
            CAPSIZED
          </div>
          <p className="text-xs text-slate-300 text-center max-w-[260px]">
            Excessive heel rolled the spar into the water. Climb on the centreboard to right the hull.
          </p>
          <button
            type="button"
            onClick={onRightBoat}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Right Boat [T]
          </button>
        </div>
      )}

      {/* BOTTOM-CENTER COLLAPSIBLE HELM, TRIM & BODY POSITION DOCK */}
      <div
        className="absolute bottom-3 left-0 right-0 mx-auto flex flex-col items-center pointer-events-auto transition-transform duration-200"
        style={{
          width: 'min(1120px, 97vw)',
          transform: dockCollapsed ? 'translateY(calc(100% - 28px))' : 'translateY(0)',
        }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDock();
            }}
            aria-expanded={!dockCollapsed}
            aria-label={dockCollapsed ? 'Show helm and trim controls' : 'Hide helm and trim controls'}
            className="px-3 py-1 rounded-t-md bg-[#091624]/90 border border-b-0 border-sky-200/20 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            {dockCollapsed ? '▲ Show Helm, Trim & Body [H]' : '▼ Hide Helm & Trim [H]'}
          </button>

          {!dockCollapsed && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAutoAll();
              }}
              aria-pressed={state.autoTrim.vang && state.autoTrim.downhaul && state.autoTrim.outhaul}
              aria-label="Toggle auto trim for vang, downhaul, and outhaul"
              className={`px-3 py-1 rounded-t-md border border-b-0 text-[11px] font-semibold cursor-pointer transition-colors ${
                state.autoTrim.vang && state.autoTrim.downhaul && state.autoTrim.outhaul
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[#091624]/90 text-amber-300 border-sky-200/20 hover:bg-[#112840]'
              }`}
            >
              {state.autoTrim.vang && state.autoTrim.downhaul && state.autoTrim.outhaul
                ? 'Auto Trim: ON (V/DH/OH)'
                : 'Auto Trim Guide'}
            </button>
          )}
        </div>

        <div className="w-full bg-[#091624]/90 border border-sky-200/20 rounded-lg px-3.5 py-2.5 shadow-xl flex flex-wrap lg:flex-nowrap items-center justify-between gap-3.5">
          {/* RUDDER / HELM CONTROL & CE/CLR BALANCE */}
          <div className="flex flex-col gap-1.5 w-[158px] shrink-0">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-100 whitespace-nowrap">Rudder</span>
              <span className="font-mono-num text-[10px] text-sky-300">A/D · ←/→</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Steer port"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onSteerHold('left', true);
                }}
                onPointerUp={() => onSteerHold('left', false)}
                onPointerCancel={() => onSteerHold('left', false)}
                onLostPointerCapture={() => onSteerHold('left', false)}
                className="w-7 h-7 rounded bg-slate-800 hover:bg-slate-700 active:bg-sky-500 active:text-slate-950 border border-sky-200/20 text-slate-200 text-xs font-bold flex items-center justify-center cursor-pointer select-none shrink-0"
              >
                ◀
              </button>

              <div
                ref={rudderBarRef}
                data-testid="rudder-bar"
                role="slider"
                aria-label="Rudder helm angle"
                aria-valuemin={-37}
                aria-valuemax={37}
                aria-valuenow={rudderDeg}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateRudderFromPointer(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (e.buttons === 1) updateRudderFromPointer(e.clientX);
                }}
                onPointerUp={() => onRudderTargetChange(null)}
                onPointerCancel={() => onRudderTargetChange(null)}
                onLostPointerCapture={() => onRudderTargetChange(null)}
                className="relative flex-1 h-7 rounded bg-[#0e2236] border border-sky-300/25 cursor-ew-resize select-none overflow-hidden"
                title="Drag to steer rudder (release to center for rudderless sail-trim & heel steering)"
              >
                {/* Center dead-ahead reference tick */}
                <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-500/60 pointer-events-none" />
                {/* Active rudder deflection bar */}
                <div
                  className="absolute top-1.5 bottom-1.5 bg-sky-400/75 rounded-sm pointer-events-none"
                  style={{
                    left: rudderNorm >= 0 ? '50%' : `${(0.5 + rudderNorm * 0.5) * 100}%`,
                    width: `${Math.abs(rudderNorm) * 50}%`,
                  }}
                />
                {/* Thumb */}
                <div
                  className="absolute top-1 bottom-1 w-2 rounded-sm bg-amber-400 border border-slate-950 shadow pointer-events-none"
                  style={{
                    left: `${(0.5 + rudderNorm * 0.46) * 100}%`,
                    transform: 'translateX(-50%)',
                  }}
                />
              </div>

              <button
                type="button"
                tabIndex={-1}
                aria-label="Steer starboard"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onSteerHold('right', true);
                }}
                onPointerUp={() => onSteerHold('right', false)}
                onPointerCancel={() => onSteerHold('right', false)}
                onLostPointerCapture={() => onSteerHold('right', false)}
                className="w-7 h-7 rounded bg-slate-800 hover:bg-slate-700 active:bg-sky-500 active:text-slate-950 border border-sky-200/20 text-slate-200 text-xs font-bold flex items-center justify-center cursor-pointer select-none shrink-0"
              >
                ▶
              </button>
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono-num">
              <span className="text-slate-300">
                {rudderDeg === 0 ? '0° CTR' : `${Math.abs(rudderDeg)}° ${rudderDeg > 0 ? 'STBD' : 'PORT'}`}
              </span>
              <span
                data-testid="hud-helm-balance"
                className={`font-semibold ${helmBalanceColor}`}
                title="Live CE vs CLR balance (Weather Helm heads UP, Lee Helm bears AWAY)"
              >
                {helmBalanceLabel}
              </span>
            </div>
          </div>

          <div className="hidden lg:block w-px h-16 bg-slate-700/70" />

          <div className="flex-1 grid grid-cols-5 gap-2.5 min-w-[440px]">
            {(
              [
                { key: 'mainsheet', label: 'Sheet', keys: 'W/S', min: 0, max: 1, accent: '#38bdf8', autoKey: null },
                { key: 'vang', label: 'Vang', keys: 'Q/E', min: 0, max: 1, accent: '#eab308', autoKey: 'vang' },
                { key: 'downhaul', label: 'Downhaul', keys: 'Z/X', min: 0, max: 1, accent: '#f97316', autoKey: 'downhaul' },
                { key: 'outhaul', label: 'Outhaul', keys: 'C/V', min: 0, max: 1, accent: '#a855f7', autoKey: 'outhaul' },
                { key: 'centreboard', label: 'Board', keys: 'R/F', min: 0.15, max: 1, accent: '#22c55e', autoKey: null },
              ] as const
            ).map((item) => {
              const val = state.controls[item.key];
              const pct = Math.round(((val - item.min) / (item.max - item.min)) * 100);
              const isAuto = item.autoKey ? state.autoTrim[item.autoKey] : false;
              const recPct = item.autoKey ? Math.round(state.recommendedTrim[item.autoKey] * 100) : null;
              return (
                <div key={item.key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] gap-1">
                    <label htmlFor={`trim-${item.key}`} className="font-semibold text-slate-200 whitespace-nowrap">
                      {item.label}
                    </label>
                    {item.autoKey ? (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onToggleAutoTrim(item.autoKey);
                        }}
                        aria-pressed={isAuto}
                        aria-label={`Toggle auto ${item.label}`}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-semibold tracking-wide uppercase cursor-pointer transition-colors ${
                          isAuto
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                        }`}
                      >
                        {isAuto ? 'AUTO' : item.keys}
                      </button>
                    ) : (
                      <span className="font-mono-num text-[10px] text-slate-400">{item.keys}</span>
                    )}
                  </div>
                  <div className="relative h-2 w-full rounded bg-slate-800 overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{ width: `${pct}%`, backgroundColor: item.accent }}
                    />
                    {recPct !== null && (
                      <div
                        title={`Recommended ${item.label}: ${recPct}%`}
                        className="absolute top-0 bottom-0 w-[2px] bg-white/90 pointer-events-none"
                        style={{ left: `${recPct}%` }}
                      />
                    )}
                  </div>
                  <input
                    id={`trim-${item.key}`}
                    type="range"
                    tabIndex={-1}
                    min={item.min}
                    max={item.max}
                    step={0.02}
                    value={val}
                    onChange={(e) => {
                      onControlChange(item.key, Number(e.target.value));
                      e.currentTarget.blur();
                    }}
                    className="w-full marine-slider"
                    aria-label={`${item.label} trim`}
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-300">
                    <span className="text-slate-400">
                      {recPct !== null ? `Rec ${recPct}%` : ''}
                    </span>
                    <span>{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block w-px h-16 bg-slate-700/70" />

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex flex-col gap-1 text-[11px]">
              <span className="font-semibold text-slate-200 whitespace-nowrap">Body Trim</span>
              <span className="font-mono-num text-[10px] text-slate-400">I/J/K/L</span>
              <span className="font-mono-num text-[10px] text-sky-300">
                {Math.abs(state.body.lateral) < 0.15
                  ? 'Center'
                  : state.body.lateral > 0
                    ? `Stbd ${Math.round(state.body.lateral * 100)}%`
                    : `Port ${Math.round(-state.body.lateral * 100)}%`}
              </span>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onBodyChange(0, 0);
                }}
                className="mt-0.5 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Center [Space]
              </button>
            </div>

            <div
              ref={padRef}
              data-testid="body-trim-pad"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateBodyFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 1) updateBodyFromPointer(e.clientX, e.clientY);
              }}
              className="relative w-[92px] h-[72px] rounded-md bg-[#0e2236] border border-sky-300/25 cursor-crosshair shrink-0"
              aria-label="Body position trim pad"
            >
              <svg viewBox="0 0 92 72" className="w-full h-full pointer-events-none" aria-hidden="true">
                <path
                  d="M 46 6 Q 63 22 60 64 L 32 64 Q 29 22 46 6 Z"
                  fill="rgba(241, 245, 249, 0.12)"
                  stroke="rgba(148, 179, 206, 0.45)"
                  strokeWidth="1.2"
                />
                <line x1="46" y1="6" x2="46" y2="66" stroke="rgba(148, 179, 206, 0.25)" strokeDasharray="2 2" />
                <line x1="8" y1="36" x2="84" y2="36" stroke="rgba(148, 179, 206, 0.25)" strokeDasharray="2 2" />
                <text x="5" y="13" fill="#64748b" fontSize="7" fontFamily="JetBrains Mono, monospace">P</text>
                <text x="81" y="13" fill="#64748b" fontSize="7" fontFamily="JetBrains Mono, monospace">S</text>
              </svg>
              <div
                className="absolute w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 shadow pointer-events-none"
                style={{
                  left: `${((state.body.lateral + 1) * 0.5) * 100}%`,
                  top: `${((1 - state.body.foreAft) * 0.5) * 100}%`,
                  transform: 'translate(-50%, -50%)',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
