/**
 * @file PauseModal.tsx
 * @author Dónal Ruaidhrí Maxwell
 *
 * First coding project note:
 * Shows a quick summary of top speed, marks rounded, and a keyboard cheat-sheet whenever [P] or [Esc] is pressed.
 */

import React from 'react';
import { BoatState, DINGHY_RIG_SPECS, SailorSetup } from '../sim/dinghyTypes';

interface PauseModalProps {
  state: BoatState;
  setup: SailorSetup;
  onResume: () => void;
  onRestart: () => void;
  onBackToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  state,
  setup,
  onResume,
  onRestart,
  onBackToTitle,
}) => {
  const rig = DINGHY_RIG_SPECS[setup.rigClass];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simulation Paused"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#040d18]/75 p-4"
    >
      <div className="w-full max-w-[380px] rounded-xl bg-[#0b1c2e] border border-sky-200/25 p-6 shadow-2xl flex flex-col gap-5">
        <div>
          <h2 className="font-display text-4xl font-bold text-white tracking-wide leading-none">
            PAUSED
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            {rig.label} ({rig.shortLabel}) · {setup.weightKg} kg · {setup.heightCm} cm · {setup.baseWindKnots} kts base wind
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 border-y border-slate-700/70 py-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Top Speed</div>
            <div className="font-display text-2xl font-bold text-amber-400 font-mono-num">
              {state.topSpeedKnots.toFixed(1)} <span className="text-xs text-slate-300">kts</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Marks</div>
            <div className="font-display text-2xl font-bold text-white font-mono-num">
              {state.marksRounded}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Laps</div>
            <div className="font-display text-2xl font-bold text-sky-300 font-mono-num">
              {state.lapsCompleted}
            </div>
          </div>
        </div>

        <div className="text-[11px] font-mono-num text-slate-300 leading-relaxed space-y-1">
          <div><span className="text-sky-300">A / D</span> Rudder · <span className="text-sky-300">W / S</span> Mainsheet · <span className="text-amber-300">Q / E</span> Vang</div>
          <div><span className="text-orange-300">Z / X</span> Downhaul · <span className="text-purple-300">C / V</span> Outhaul · <span className="text-emerald-300">R / F</span> Centreboard</div>
          <div><span className="text-white">I / J / K / L</span> Body Hike &amp; Fore-Aft · <span className="text-white">Space</span> Center Body</div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Resume Sail [P]
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium cursor-pointer"
            >
              Restart Course
            </button>
            <button
              type="button"
              onClick={onBackToTitle}
              className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium cursor-pointer"
            >
              Setup Screen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
