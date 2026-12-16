/**
 * @file TitleScreen.tsx
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * I kept the start overlay pinned to the left third over a calm dark gradient scrim so
 * you can watch the 3D dinghy sailing live across the sunlit bay on the right before launching!
 * Also includes the official trademark disclaimer and exact sail area options (4.70 / 5.76 / 7.06 m²).
 */

import React from 'react';
import {
  FleetDifficulty,
  CourseMode,
  DINGHY_RIG_SPECS,
  DinghyRigClass,
  SailorGender,
  SailorSetup,
} from '../sim/dinghyTypes';
import { computeMaxHikingLeverM, computeMaxSailorRightingMomentNm } from '../sim/dinghyPhysics';

interface TitleScreenProps {
  setup: SailorSetup;
  onSetupChange: (next: SailorSetup) => void;
  onLaunch: () => void;
}

const RIG_ORDER: DinghyRigClass[] = ['RIG470', 'RIG576', 'RIG706'];

const COURSE_OPTIONS: Array<{ id: CourseMode; label: string; sub: string }> = [
  { id: 'practice', label: 'Practice', sub: 'Open loop' },
  { id: 'olympic', label: 'Olympic', sub: '5-leg triangle' },
  { id: 'fleet', label: 'Fleet Race', sub: 'vs 5 boats' },
];

const DIFFICULTY_OPTIONS: Array<{ id: FleetDifficulty; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'expert', label: 'Expert' },
];

function describeWaveState(waveHeightM: number): string {
  if (waveHeightM <= 0.2) return 'Flat Lake';
  if (waveHeightM <= 0.55) return 'Light Chop';
  if (waveHeightM <= 1.05) return 'Coastal Chop';
  return 'Heavy Swell';
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ setup, onSetupChange, onLaunch }) => {
  const activeRig = DINGHY_RIG_SPECS[setup.rigClass];
  const maxLeverM = computeMaxHikingLeverM(setup.heightCm);
  const maxRmNm = Math.round(computeMaxSailorRightingMomentNm(setup.weightKg, setup.heightCm));
  const [idealMin, idealMax] = activeRig.idealWeightRangeKg;
  const weightFit =
    setup.weightKg < idealMin
      ? 'Light for rig'
      : setup.weightKg > idealMax
        ? 'Heavy for rig'
        : 'Ideal weight band';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Calm left-side dark scrim keeping controls legible while right 55% showcases the 3D regatta bay */}
      <div
        className="fixed inset-y-0 left-0 w-full md:w-[560px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8, 19, 31, 0.94) 0%, rgba(8, 19, 31, 0.82) 72%, rgba(8, 19, 31, 0) 100%)',
        }}
      />

      {/* Main Left-Third Title & Rig/Sailor/Course Configurator */}
      <div className="relative z-10 max-w-[462px] w-full pointer-events-auto my-auto flex flex-col gap-2.5">
        {/* Original Nautical Sail Pennant Emblem + Title Lockup */}
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 56 56" className="w-11 h-11 shrink-0" aria-hidden="true">
            <rect x="2" y="2" width="52" height="52" rx="10" fill="#0d2238" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="1.5" />
            <path d="M 19 42 L 19 12 Q 37 22 40 40 Z" fill="#f8fafc" />
            <path d="M 22 38 L 22 19 Q 33 25 35 37 Z" fill="#f59e0b" />
            <path d="M 12 45 Q 28 49 45 44" fill="none" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <div>
            <h1 className="font-display text-[26px] md:text-[29px] font-bold tracking-tight text-white leading-[1.02] hud-text-shadow">
              SINGLE-HANDED RACING DINGHY SIM
            </h1>
            <p className="text-xs text-sky-200/85 mt-1">
              By <span className="text-amber-300 font-semibold">Ruaidhrí Maxwell</span> · 4.2m Single-Handed Sailing Simulator
            </p>
          </div>
        </div>

        {/* Course Mode & Competitor Skill Selector */}
        <section aria-label="Course Mode Selection" className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-300">
              Course &amp; Format
            </span>
            <span className="text-[11px] font-mono-num text-sky-300">
              {setup.courseMode === 'practice'
                ? 'Endless Marks'
                : setup.courseMode === 'olympic'
                  ? 'Solo 5-Leg Olympic'
                  : `6-Boat Fleet · ${setup.fleetDifficulty}`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {COURSE_OPTIONS.map((opt) => {
              const selected = setup.courseMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSetupChange({ ...setup, courseMode: opt.id })}
                  aria-pressed={selected}
                  className={`py-1.5 px-2.5 rounded-lg text-left transition-colors border cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    selected
                      ? 'bg-[#12314f] border-sky-400 text-white'
                      : 'bg-[#0b1b2c]/90 border-slate-700/70 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  <div className="font-display text-base font-bold leading-tight whitespace-nowrap">
                    {opt.label}
                  </div>
                  <div className="text-[10px] text-slate-300 whitespace-nowrap">
                    {opt.sub}
                  </div>
                </button>
              );
            })}
          </div>

          {setup.courseMode === 'fleet' && (
            <div className="grid grid-cols-3 gap-1.5 pt-0.5" role="group" aria-label="Competitor Skill Level">
              {DIFFICULTY_OPTIONS.map((diff) => {
                const selected = setup.fleetDifficulty === diff.id;
                return (
                  <button
                    key={diff.id}
                    type="button"
                    onClick={() => onSetupChange({ ...setup, fleetDifficulty: diff.id })}
                    aria-pressed={selected}
                    className={`py-1 px-2 rounded-md text-xs font-semibold transition-colors border cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[#0b1b2c]/90 text-slate-300 border-slate-700/70 hover:text-white'
                    }`}
                  >
                    {diff.label}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Sail Area Selector */}
        <section aria-label="Sail Area Selection" className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-300">
              Sail Size
            </span>
            <span className="text-[11px] font-mono-num text-amber-400">
              {activeRig.sailAreaM2.toFixed(2)} m² ({activeRig.sailAreaSqFt.toFixed(1)} sq ft) · Mast {activeRig.mastHeightM.toFixed(2)}m
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {RIG_ORDER.map((rigId) => {
              const spec = DINGHY_RIG_SPECS[rigId];
              const selected = setup.rigClass === rigId;
              return (
                <button
                  key={rigId}
                  type="button"
                  onClick={() => onSetupChange({ ...setup, rigClass: rigId })}
                  aria-pressed={selected}
                  className={`py-1.5 px-2.5 rounded-lg text-left transition-colors border cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    selected
                      ? 'bg-[#12314f] border-amber-400 text-white'
                      : 'bg-[#0b1b2c]/90 border-slate-700/70 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  <div className="font-display text-lg font-bold leading-tight whitespace-nowrap">
                    {spec.label}
                  </div>
                  <div className="text-[10px] font-mono-num text-slate-300 whitespace-nowrap">
                    ({spec.shortLabel})
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Sailor Gender Toggle */}
        <section aria-label="Sailor Selection" className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-300">
              Sailor
            </span>
            <span className="text-[10px] text-sky-300/90">
              {setup.rigClass === 'RIG576' ? '5.76m² Olympic Women' : '~60% Women in Class'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'female', label: 'Female' },
                { id: 'male', label: 'Male' },
              ] as Array<{ id: SailorGender; label: string }>
            ).map((g) => {
              const selected = setup.gender === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  data-testid={`title-gender-${g.id}`}
                  aria-pressed={selected}
                  onClick={() => onSetupChange({ ...setup, gender: g.id })}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#12314f] border-sky-400 text-white'
                      : 'bg-[#0b1b2c]/90 border-slate-700/70 text-slate-300 hover:text-white'
                  }`}
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Sailor Weight, Height, Wind & Waves/Chop Sliders */}
        <section
          aria-label="Sailor, Wind, and Sea State Configuration"
          className="flex flex-col gap-2 pt-1.5 border-t border-slate-700/60"
        >
          {/* Weight Slider */}
          <div>
            <div className="flex items-baseline justify-between mb-0.5">
              <label htmlFor="setup-weight" className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                Sailor Weight
              </label>
              <span className="text-[11px] font-mono-num font-semibold text-white">
                {setup.weightKg} kg · <span className="text-sky-300 font-normal">{weightFit}</span>
              </span>
            </div>
            <input
              id="setup-weight"
              type="range"
              min={45}
              max={105}
              step={1}
              value={setup.weightKg}
              onChange={(e) => onSetupChange({ ...setup, weightKg: Number(e.target.value) })}
              className="w-full marine-slider"
            />
          </div>

          {/* Height Slider */}
          <div>
            <div className="flex items-baseline justify-between mb-0.5">
              <label htmlFor="setup-height" className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                Sailor Height
              </label>
              <span className="text-[11px] font-mono-num font-semibold text-white">
                {setup.heightCm} cm · <span className="text-slate-300 font-normal">{maxLeverM.toFixed(2)}m · {maxRmNm} N·m</span>
              </span>
            </div>
            <input
              id="setup-height"
              type="range"
              min={150}
              max={205}
              step={1}
              value={setup.heightCm}
              onChange={(e) => onSetupChange({ ...setup, heightCm: Number(e.target.value) })}
              className="w-full marine-slider"
            />
          </div>

          {/* Wind Speed Slider */}
          <div>
            <div className="flex items-baseline justify-between mb-0.5">
              <label htmlFor="setup-wind" className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                Base Wind
              </label>
              <span className="text-[11px] font-mono-num font-semibold text-sky-300">
                {setup.baseWindKnots} kts
              </span>
            </div>
            <input
              id="setup-wind"
              type="range"
              min={6}
              max={24}
              step={1}
              value={setup.baseWindKnots}
              onChange={(e) => onSetupChange({ ...setup, baseWindKnots: Number(e.target.value) })}
              className="w-full marine-slider"
            />
          </div>

          {/* Waves / Coastal Chop Slider */}
          <div>
            <div className="flex items-baseline justify-between mb-0.5">
              <label htmlFor="setup-waves" className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                Waves &amp; Chop
              </label>
              <span className="text-[11px] font-mono-num font-semibold text-amber-300">
                {setup.waveHeightM.toFixed(2)} m · {describeWaveState(setup.waveHeightM)}
              </span>
            </div>
            <input
              id="setup-waves"
              type="range"
              min={0.05}
              max={1.8}
              step={0.05}
              value={setup.waveHeightM}
              onChange={(e) => onSetupChange({ ...setup, waveHeightM: Number(e.target.value) })}
              className="w-full marine-slider"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>0.05m Flat Lake</span>
              <span>0.75m Coastal Chop</span>
              <span>1.80m Heavy Sea</span>
            </div>
          </div>
        </section>

        {/* Primary Launch Action */}
        <div className="pt-0.5 flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onLaunch}
            className="flex-1 py-2 px-6 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-display text-2xl font-bold tracking-wide uppercase transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap"
          >
            {setup.courseMode === 'fleet'
              ? 'Start Fleet Race'
              : setup.courseMode === 'olympic'
                ? 'Start Olympic Course'
                : 'Launch Practice'}
          </button>
        </div>

        {/* Legal Trademark & Unofficial Project Disclaimer */}
        <p
          data-testid="trademark-disclaimer"
          className="text-[10px] leading-[1.35] text-slate-300/85 bg-[#071320]/85 border border-slate-700/60 rounded-lg px-3 py-2"
        >
          This is a physics-based simulator for a 4.2-meter single-handed Olympic racing dinghy, inspired by ILCA 4/6/7 / Laser class racing. The International Laser Class Association (ILCA) is the sole legal owner of the ILCA trademark for sailing events, boats, sails, equipment, and merchandise. According to ILCA Bylaws, ILCA holds ownership of the trademark and registers and enforces it worldwide through its Executive Secretary and World Council. This is an unofficial, non-commercial fan project and is not affiliated with, endorsed by, or sponsored by the International Laser Class Association (ILCA).
        </p>
      </div>

      {/* Bottom Safe-Margin Flat Control Hint */}
      <div className="relative z-10 text-xs text-slate-200/90 font-mono-num hud-text-shadow truncate">
        A/D or ←/→ Rudder · W/S Mainsheet (CE/CLR steer) · Q/E Vang · Z/X Downhaul · C/V Outhaul · R/F Board · I/J/K/L Body Hike · Space Center · B Camera
      </div>
    </div>
  );
};
