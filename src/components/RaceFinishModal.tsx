/**
 * @file RaceFinishModal.tsx
 * @author Dónal Ruaidhrí Maxwell
 *
 * First coding project note:
 * Displays final Olympic Triangle times and full 6-boat fleet standings after rounding the final leeward mark!
 */

import React from 'react';
import { BoatState, DINGHY_RIG_SPECS, RaceStanding, SailorSetup } from '../sim/dinghyTypes';

interface RaceFinishModalProps {
  state: BoatState;
  setup: SailorSetup;
  standings: RaceStanding[];
  onRaceAgain: () => void;
  onBackToTitle: () => void;
}

function formatRaceTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenths = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

function formatOrdinal(rank: number): string {
  if (rank === 1) return '1st';
  if (rank === 2) return '2nd';
  if (rank === 3) return '3rd';
  return `${rank}th`;
}

export const RaceFinishModal: React.FC<RaceFinishModalProps> = ({
  state,
  setup,
  standings,
  onRaceAgain,
  onBackToTitle,
}) => {
  const finishTime = state.raceFinishTimeSec ?? state.sessionTimeSec;
  const isFleet = setup.courseMode === 'fleet' && standings.length > 0;
  const rigSpec = DINGHY_RIG_SPECS[setup.rigClass];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Race Finished"
      className="fixed inset-0 z-30 bg-slate-950/75 flex items-center justify-center p-6"
    >
      <div className="w-full max-w-[460px] bg-[#0b1b2c] border border-sky-300/30 rounded-xl p-6 shadow-2xl flex flex-col gap-5">
        <div className="flex items-start justify-between border-b border-slate-700/70 pb-3">
          <div>
            <h2 className="font-display text-4xl font-bold text-white tracking-tight leading-none">
              {isFleet ? `${formatOrdinal(state.raceRank)} PLACE FINISH` : 'COURSE COMPLETE'}
            </h2>
            <p className="text-xs text-sky-300/90 mt-1.5">
              Olympic Triangle · {rigSpec.label} ({rigSpec.shortLabel}) · {setup.waveHeightM.toFixed(2)}m Chop
              {isFleet ? ` · ${setup.aiDifficulty} Fleet` : ''}
            </p>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Finish Time</div>
            <div className="font-display text-3xl font-bold font-mono-num text-amber-400 leading-none mt-0.5">
              {formatRaceTime(finishTime)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center bg-[#08131f] rounded-lg p-3 border border-slate-800">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Top Speed</div>
            <div className="font-display text-2xl font-bold font-mono-num text-white">
              {state.topSpeedKnots.toFixed(1)} <span className="text-xs text-sky-300">kts</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Marks Rounded</div>
            <div className="font-display text-2xl font-bold font-mono-num text-amber-400">
              {state.marksRounded}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Wind / Sea</div>
            <div className="font-display text-2xl font-bold font-mono-num text-slate-100">
              {setup.baseWindKnots}<span className="text-xs text-slate-400">kt</span>
            </div>
          </div>
        </div>

        {isFleet && (
          <div className="flex flex-col gap-1 bg-[#08131f] rounded-lg p-3 border border-slate-800">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Fleet Standings
            </div>
            {standings.map((entry) => (
              <div
                key={entry.id}
                className={`flex items-center justify-between text-xs px-2 py-1 rounded font-mono-num ${
                  entry.isPlayer
                    ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-400/35'
                    : 'text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-6 text-slate-400">{formatOrdinal(entry.rank)}</span>
                  <span className="font-sans">{entry.name}</span>
                  <span className="text-[10px] text-slate-500">#{entry.sailNumber}</span>
                </div>
                <span>
                  {entry.finished && entry.finishTimeSec !== null
                    ? formatRaceTime(entry.finishTimeSec)
                    : `Leg ${Math.min(entry.legIndex + 1, state.totalLegs)} · ${Math.round(entry.distanceToMarkM)}m`}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onRaceAgain}
            className="flex-1 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xl font-bold uppercase tracking-wide cursor-pointer"
          >
            Race Again
          </button>
          <button
            type="button"
            onClick={onBackToTitle}
            className="flex-1 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer"
          >
            Setup Screen
          </button>
        </div>
      </div>
    </div>
  );
};
