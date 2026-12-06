/**
 * @file TacticalCompass.tsx
 * @author Dónal Ruaidhrí Maxwell
 *
 * First coding project note:
 * Modeled after real regatta mast compasses! Using `useMemo` keeps the sliding compass tape
 * smooth without recalculating header/lift angles unnecessarily on unrelated renders.
 */

import React, { useMemo } from 'react';
import { BoatState } from '../sim/dinghyTypes';
import { clamp, normalizeDeg360 } from '../sim/dinghyPhysics';
import {
  computeTacticalCompassData,
  signedAngleDiffDeg,
} from '../sim/tacticalCompass';

interface TacticalCompassProps {
  state: BoatState;
  referenceWindDirDeg: number;
  hasCustomRef: boolean;
  shiftHistory: number[];
  onSetCustomRef: (twdDeg: number) => void;
  onResetRef: () => void;
}

function pad3(deg: number): string {
  const rounded = Math.round(normalizeDeg360(deg)) % 360;
  return String(rounded).padStart(3, '0');
}

const TAPE_WIDTH = 340;
const TAPE_HALF = TAPE_WIDTH / 2;
const PX_PER_DEG = 2.6;

const CARDINAL_LABELS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

export const TacticalCompass: React.FC<TacticalCompassProps> = ({
  state,
  referenceWindDirDeg,
  hasCustomRef,
  shiftHistory,
  onSetCustomRef,
  onResetRef,
}) => {
  const prevShift = shiftHistory.length >= 2 ? shiftHistory[shiftHistory.length - 2] : undefined;
  const data = useMemo(
    () => computeTacticalCompassData(state, referenceWindDirDeg, prevShift),
    [state, referenceWindDirDeg, prevShift],
  );

  const centerDeg = data.headingDeg;
  const startTick = Math.floor((centerDeg - 68) / 5) * 5;
  const endTick = Math.ceil((centerDeg + 68) / 5) * 5;
  const ticks: Array<{ deg: number; x: number; isMajor: boolean; label: string | null }> = [];
  for (let d = startTick; d <= endTick; d += 5) {
    const rel = signedAngleDiffDeg(d, centerDeg);
    const x = TAPE_HALF + rel * PX_PER_DEG;
    if (x < -10 || x > TAPE_WIDTH + 10) continue;
    const norm = Math.round(normalizeDeg360(d)) % 360;
    const isMajor = norm % 15 === 0;
    const cardinal = CARDINAL_LABELS[norm];
    const label = cardinal ?? (norm % 30 === 0 ? String(norm).padStart(3, '0') : null);
    ticks.push({ deg: d, x, isMajor, label });
  }

  const twX = clamp(TAPE_HALF + data.twaDeg * PX_PER_DEG, 10, TAPE_WIDTH - 10);
  const awX = clamp(TAPE_HALF + data.awaDeg * PX_PER_DEG, 10, TAPE_WIDTH - 10);
  const markX = clamp(TAPE_HALF + data.relativeMarkDeg * PX_PER_DEG, 10, TAPE_WIDTH - 10);
  const twClamped = Math.abs(data.twaDeg) > 64;
  const awClamped = Math.abs(data.awaDeg) > 64;

  const liftNorm = clamp(data.liftHeaderDeg / 12, -1, 1);
  const barWidthPct = Math.abs(liftNorm) * 50;
  const barLeftPct = liftNorm >= 0 ? 50 : 50 - barWidthPct;

  const statusColor =
    data.shiftStatus === 'LIFT'
      ? 'text-emerald-400'
      : data.shiftStatus === 'HEADER'
        ? 'text-rose-400'
        : 'text-slate-300';

  const barColor =
    data.shiftStatus === 'LIFT'
      ? '#10b981'
      : data.shiftStatus === 'HEADER'
        ? '#f43f5e'
        : '#64748b';

  const shiftSignStr = data.liftHeaderDeg >= 0 ? `+${Math.round(data.liftHeaderDeg)}°` : `${Math.round(data.liftHeaderDeg)}°`;
  const windShiftDirLabel =
    Math.abs(data.windShiftDeg) < 1.0
      ? 'MEAN'
      : data.windShiftDeg > 0
        ? `R +${Math.round(data.windShiftDeg)}°`
        : `L ${Math.round(data.windShiftDeg)}°`;

  const sparkPoints = useMemo(() => {
    if (shiftHistory.length < 2) return '';
    const w = 68;
    const h = 18;
    return shiftHistory
      .map((val, i) => {
        const px = (i / (shiftHistory.length - 1)) * w;
        const py = h / 2 - clamp(val / 12, -1, 1) * (h / 2 - 2);
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');
  }, [shiftHistory]);

  return (
    <section
      data-testid="tactical-compass"
      aria-label="Tactical Compass"
      className="bg-[#091624]/90 border border-sky-200/25 rounded-lg px-3 py-2 shadow-lg pointer-events-auto flex flex-col gap-1.5"
      style={{ width: '372px' }}
    >
      <div className="relative flex flex-col items-center">
        <div className="w-full flex items-center justify-between text-[10px] font-mono-num mb-0.5">
          <span className="text-sky-300 font-semibold">
            TWA {Math.round(Math.abs(data.twaDeg))}°{data.tack === 'STBD' ? 'S' : 'P'}
            <span className="text-slate-500 mx-1">·</span>
            <span className="text-amber-300">AWA {Math.round(Math.abs(data.awaDeg))}°{data.awaDeg >= 0 ? 'S' : 'P'}</span>
          </span>

          <div className="flex items-center gap-1.5">
            <span className="text-[9px] uppercase tracking-wider text-slate-400">HDG</span>
            <span
              data-testid="compass-heading"
              className="font-display text-xl font-bold leading-none text-white"
            >
              {pad3(data.headingDeg)}°
            </span>
            <span className="text-[10px] font-semibold text-sky-300">{data.cardinal}</span>
          </div>

          <span className="text-slate-300">
            {data.isDownwind ? 'OPP GYB' : 'OPP TCK'}{' '}
            <span className="text-white font-semibold">{pad3(data.oppositeTackHeadingDeg)}°</span>
          </span>
        </div>

        <svg
          viewBox={`0 0 ${TAPE_WIDTH} 30`}
          className="w-full h-[30px] rounded bg-[#06101b] border border-slate-700/70"
          aria-hidden="true"
        >
          {ticks.map((t) => (
            <g key={t.deg} transform={`translate(${t.x.toFixed(1)}, 0)`}>
              <line
                x1="0"
                y1={t.isMajor ? 18 : 22}
                x2="0"
                y2="29"
                stroke={t.label && CARDINAL_LABELS[Math.round(normalizeDeg360(t.deg)) % 360] ? '#e2e8f0' : '#475569'}
                strokeWidth={t.isMajor ? 1.3 : 0.9}
              />
              {t.label && (
                <text
                  x="0"
                  y="14"
                  textAnchor="middle"
                  fill={t.label === 'N' ? '#f59e0b' : CARDINAL_LABELS[Math.round(normalizeDeg360(t.deg)) % 360] ? '#e2e8f0' : '#94a3b8'}
                  fontSize="8.5"
                  fontWeight={t.label.length <= 2 ? '700' : '500'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {t.label}
                </text>
              )}
            </g>
          ))}

          <g transform={`translate(${markX.toFixed(1)}, 24)`}>
            <polygon points="0,-5 4,0 0,5 -4,0" fill="#f97316" stroke="#06101b" strokeWidth="0.9" />
          </g>

          <g transform={`translate(${twX.toFixed(1)}, 1)`} opacity={twClamped ? 0.65 : 1}>
            <polygon points="0,7 -4.5,0 4.5,0" fill="#38bdf8" stroke="#06101b" strokeWidth="0.8" />
          </g>

          <g transform={`translate(${awX.toFixed(1)}, 1)`} opacity={awClamped ? 0.65 : 1}>
            <polygon points="0,5.5 -3,0 3,0" fill="#f59e0b" stroke="#06101b" strokeWidth="0.6" />
          </g>

          <line x1={TAPE_HALF} y1="0" x2={TAPE_HALF} y2="30" stroke="#f8fafc" strokeWidth="1.6" />
          <polygon points={`${TAPE_HALF},0 ${TAPE_HALF - 3.5},5 ${TAPE_HALF + 3.5},5`} fill="#f8fafc" />
        </svg>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="flex-1 flex flex-col gap-0.5">
          <div className="flex items-center justify-between text-[9px] font-mono-num uppercase tracking-wider">
            <span className="text-rose-400/90 font-semibold">Header</span>
            <span data-testid="compass-shift-status" className={`font-bold text-[10px] ${statusColor}`}>
              {data.shiftStatus === 'NEUTRAL'
                ? 'ON MEAN'
                : `${data.shiftStatus} ${shiftSignStr}${data.advice === 'TACK' || data.advice === 'GYBE' ? ` · ${data.advice}!` : data.advice === 'HOLD' ? ' · HOLD' : ''}`}
            </span>
            <span className="text-emerald-400/90 font-semibold">Lift</span>
          </div>

          <div className="relative h-2.5 w-full rounded bg-[#06101b] border border-slate-700/70 overflow-hidden">
            <div className="absolute top-0 bottom-0 left-[29%] w-px bg-slate-700/70" />
            <div className="absolute top-0 bottom-0 left-[71%] w-px bg-slate-700/70" />
            <div
              className="absolute top-0 bottom-0 transition-all duration-100"
              style={{
                left: `${barLeftPct}%`,
                width: `${barWidthPct}%`,
                backgroundColor: barColor,
              }}
            />
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-white/85" />
          </div>
        </div>

        <div className="flex flex-col items-end shrink-0" title="Recent wind shift oscillation (Up = Right, Down = Left)">
          <span className="text-[8px] font-mono-num text-slate-400 leading-none mb-0.5">SHIFT</span>
          <svg
            viewBox="0 0 68 18"
            className="w-[68px] h-[18px] rounded bg-[#06101b] border border-slate-800"
            aria-hidden="true"
          >
            <line x1="0" y1="9" x2="68" y2="9" stroke="#334155" strokeWidth="0.8" strokeDasharray="2 2" />
            {sparkPoints && (
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
              />
            )}
          </svg>
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 border-t border-slate-800/80 pt-1">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-300">
            TWD <span className="text-sky-300 font-semibold">{pad3(data.trueWindDirDeg)}°</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Ref {pad3(data.referenceWindDirDeg)}° ({windShiftDirLabel})
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onSetCustomRef(data.trueWindDirDeg);
            }}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[9px] text-slate-200 cursor-pointer"
            title="Set current wind direction as 0° header/lift reference"
          >
            Zero Ref
          </button>
          {hasCustomRef && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onResetRef();
              }}
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[9px] text-amber-300 cursor-pointer"
              title="Reset reference back to course mean wind"
            >
              Mean
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
