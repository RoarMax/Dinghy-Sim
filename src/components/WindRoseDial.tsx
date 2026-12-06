/**
 * @file WindRoseDial.tsx
 * @author Dónal Ruaidhrí Maxwell
 *
 * First coding project note:
 * A simple SVG dial showing true wind, apparent wind, no-go zone, and boom swing all relative to the bow!
 */

import React from 'react';
import { BoatState } from '../sim/dinghyTypes';

interface WindRoseDialProps {
  state: BoatState;
}

export const WindRoseDial: React.FC<WindRoseDialProps> = ({ state }) => {
  const headingDeg = (state.heading * 180) / Math.PI;
  const twa = state.twaDeg;
  const awa = state.awaDeg;
  const boomDeg = (state.boomAngle * 180) / Math.PI;
  const relMarkDeg = ((state.bearingToMarkDeg - headingDeg + 540) % 360) - 180;

  const noGoStart = ((twa - 34 - 90) * Math.PI) / 180;
  const noGoEnd = ((twa + 34 - 90) * Math.PI) / 180;
  const r = 41;
  const cx = 54;
  const cy = 54;
  const x1 = cx + r * Math.cos(noGoStart);
  const y1 = cy + r * Math.sin(noGoStart);
  const x2 = cx + r * Math.cos(noGoEnd);
  const y2 = cy + r * Math.sin(noGoEnd);
  const noGoPath = `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;

  return (
    <svg
      viewBox="0 0 108 108"
      className="w-[96px] h-[96px] shrink-0"
      aria-label="Wind rose and heading indicator"
    >
      <circle cx={cx} cy={cy} r="50" fill="rgba(7, 17, 29, 0.9)" stroke="rgba(148, 179, 206, 0.35)" strokeWidth="1.5" />
      <circle cx={cx} cy={cy} r="41" fill="none" stroke="rgba(148, 179, 206, 0.16)" strokeWidth="1" />

      <path d={noGoPath} fill="rgba(239, 68, 68, 0.22)" stroke="rgba(239, 68, 68, 0.55)" strokeWidth="1" />

      <g transform={`rotate(${-headingDeg.toFixed(1)} ${cx} ${cy})`}>
        <text x={cx} y="15" textAnchor="middle" fill="#f8fafc" fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          N
        </text>
        <text x="95" y={cy + 3} textAnchor="middle" fill="#94a3b8" fontSize="7" fontFamily="JetBrains Mono, monospace">
          E
        </text>
        <text x={cx} y="98" textAnchor="middle" fill="#94a3b8" fontSize="7" fontFamily="JetBrains Mono, monospace">
          S
        </text>
        <text x="13" y={cy + 3} textAnchor="middle" fill="#94a3b8" fontSize="7" fontFamily="JetBrains Mono, monospace">
          W
        </text>
      </g>

      <g transform={`rotate(${relMarkDeg.toFixed(1)} ${cx} ${cy})`}>
        <polygon points={`${cx},6 ${cx - 4},13 ${cx + 4},13`} fill="#f97316" stroke="#091522" strokeWidth="1" />
      </g>

      <g transform={`rotate(${twa.toFixed(1)} ${cx} ${cy})`}>
        <line x1={cx} y1="13" x2={cx} y2="27" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
        <polygon points={`${cx},31 ${cx - 4},24 ${cx + 4},24`} fill="#38bdf8" />
      </g>

      <g transform={`rotate(${awa.toFixed(1)} ${cx} ${cy})`}>
        <line x1={cx} y1="18" x2={cx} y2="31" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points={`${cx},35 ${cx - 3},29 ${cx + 3},29`} fill="#f59e0b" />
      </g>

      <path
        d={`M ${cx} ${cy - 15} Q ${cx + 7} ${cy - 4} ${cx + 5} ${cy + 14} L ${cx - 5} ${cy + 14} Q ${cx - 7} ${cy - 4} ${cx} ${cy - 15} Z`}
        fill="#f1f5f9"
        stroke="#0f172a"
        strokeWidth="1.2"
      />

      <g transform={`rotate(${boomDeg.toFixed(1)} ${cx} ${cy - 7})`}>
        <line x1={cx} y1={cy - 7} x2={cx} y2={cy + 15} stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  );
};
