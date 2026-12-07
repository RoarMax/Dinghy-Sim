/**
 * @file ArcadeCutsceneModal.tsx
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Testers kept sailing ghost-style right through rocks, islands, and the safety RIB—and
 * dinghy sailors know the pain of forgetting an extra mainsheet tug during a gybe!
 * Now these moments trigger a cheeky 16-bit pixelated arcade cutscene starring one of
 * three randomised Humber Assault Safety RIB helms!
 */

import React, { useEffect, useRef, useState } from 'react';
import { ArcadeCutsceneEvent, ArcadeCutsceneType, SafetyDriverId } from '../sim/dinghyTypes';
import ladyRibUrl from '../assets/images/rib_cutscene_lady_1796640939210.jpg';
import ruggedRibUrl from '../assets/images/rib_cutscene_rugged_helm_1796640939453.jpg';

interface ArcadeCutsceneModalProps {
  event: ArcadeCutsceneEvent;
  onRecover: () => void;
}

interface CutsceneCopy {
  headline: string;
  headlineColor: string;
  headlineShadow: string;
  subline: string;
  sublineAccent?: boolean;
  buttonLabel: string;
}

const CUTSCENE_COPY: Record<ArcadeCutsceneType, CutsceneCopy> = {
  rocks: {
    headline: 'KERRRASHH!!!',
    headlineColor: '#f59e0b',
    headlineShadow: '#92400e',
    subline: "You've run aground — try avoid the rocks next time.",
    buttonLabel: 'Push Off Rocks [Space]',
  },
  safetyRib: {
    headline: 'KERRRASHH!!!',
    headlineColor: '#f59e0b',
    headlineShadow: '#92400e',
    subline: "Don't play chicken with your safety boat!",
    buttonLabel: 'Back to Course [Space]',
  },
  capsize: {
    headline: 'WIPEOUT!!',
    headlineColor: '#4cc3ea',
    headlineShadow: '#155e75',
    subline: 'Press T to right your boat and get back out',
    sublineAccent: true,
    buttonLabel: 'Right Boat [T]',
  },
};

function getSpeechBubbleText(type: ArcadeCutsceneType, driverId: SafetyDriverId): string {
  if (type === 'capsize') {
    return 'Do you want a tow?';
  }
  return driverId === 'rugged'
    ? "This isn't a game of bumper cars, punk!"
    : "This isn't a game of bumper cars!";
}

interface DriverSpriteConfig {
  src: string;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  eraseBoxes: Array<{ xMax: number; yMax: number }>;
  skyTolerance: number;
}

function getDriverSpriteConfig(driverId: SafetyDriverId): DriverSpriteConfig {
  if (driverId === 'lady') {
    return {
      src: ladyRibUrl,
      sx: 802,
      sy: 52,
      sw: 574,
      sh: 716,
      eraseBoxes: [
        { xMax: 428, yMax: 162 },
        { xMax: 366, yMax: 305 },
        { xMax: 26, yMax: 392 },
      ],
      skyTolerance: 44,
    };
  }
  if (driverId === 'rugged') {
    return {
      src: ruggedRibUrl,
      sx: 802,
      sy: 52,
      sw: 574,
      sh: 716,
      eraseBoxes: [
        { xMax: 428, yMax: 152 },
        { xMax: 278, yMax: 342 },
      ],
      skyTolerance: 44,
    };
  }
  return {
    src: `${import.meta.env.BASE_URL}assets/aistudio/Screenshot_2026-12-07_094639_9ec17c24.png`,
    sx: 556,
    sy: 44,
    sw: 399,
    sh: 492,
    eraseBoxes: [
      { xMax: 295, yMax: 86 },
      { xMax: 262, yMax: 202 },
    ],
    skyTolerance: 34,
  };
}

const ArcadeRibSprite: React.FC<{ driverId: SafetyDriverId }> = ({ driverId }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const cfg = getDriverSpriteConfig(driverId);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    const img = new Image();
    img.src = cfg.src;
    img.onload = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { sx, sy, sw, sh, eraseBoxes, skyTolerance } = cfg;
      canvas.width = sw;
      canvas.height = sh;
      ctx.clearRect(0, 0, sw, sh);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const frame = ctx.getImageData(0, 0, sw, sh);
      const data = frame.data;

      // Remove baked-in speech-bubble / corner text pixels cleanly outside driver & RIB silhouette
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          let erase = false;
          for (let b = 0; b < eraseBoxes.length; b++) {
            if (x < eraseBoxes[b].xMax && y < eraseBoxes[b].yMax) {
              erase = true;
              break;
            }
          }
          if (erase) {
            const i = (y * sw + x) * 4;
            data[i + 3] = 0;
          }
        }
      }

      // Flood-fill outer #c1e5f5 sky-blue backdrop to transparent while preserving opaque wave/suit pixels
      const visited = new Uint8Array(sw * sh);
      const queue = new Int32Array(sw * sh);
      let head = 0;
      let tail = 0;

      const isSkyBlue = (idx: number): boolean => {
        const a = data[idx * 4 + 3];
        if (a === 0) return true;
        const r = data[idx * 4];
        const g = data[idx * 4 + 1];
        const b = data[idx * 4 + 2];
        return Math.abs(r - 193) + Math.abs(g - 229) + Math.abs(b - 245) <= skyTolerance;
      };

      const enqueue = (x: number, y: number) => {
        if (x < 0 || x >= sw || y < 0 || y >= sh) return;
        const idx = y * sw + x;
        if (visited[idx]) return;
        if (!isSkyBlue(idx)) return;
        visited[idx] = 1;
        data[idx * 4 + 3] = 0;
        queue[tail++] = idx;
      };

      for (let x = 0; x < sw; x++) {
        enqueue(x, 0);
        enqueue(x, sh - 1);
      }
      for (let y = 0; y < sh; y++) {
        enqueue(0, y);
        enqueue(sw - 1, y);
      }

      while (head < tail) {
        const idx = queue[head++];
        const x = idx % sw;
        const y = (idx - x) / sw;
        enqueue(x - 1, y);
        enqueue(x + 1, y);
        enqueue(x, y - 1);
        enqueue(x, y + 1);
      }

      ctx.putImageData(frame, 0, 0);
      setLoaded(true);
    };
    return () => {
      cancelled = true;
    };
  }, [cfg.src, cfg.sw, cfg.sh, cfg.sx, cfg.sy, cfg.skyTolerance]);

  return (
    <canvas
      ref={canvasRef}
      width={cfg.sw}
      height={cfg.sh}
      aria-label="Pixel-art safety officer driving yellow Humber Assault RIB"
      className={`pixelated w-auto h-full max-h-full object-contain select-none transition-opacity duration-100 ${
        loaded ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};

export const ArcadeCutsceneModal: React.FC<ArcadeCutsceneModalProps> = ({ event, onRecover }) => {
  const copy = CUTSCENE_COPY[event.type];
  const quip = getSpeechBubbleText(event.type, event.driverId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="arcade-cutscene-headline"
      data-testid="arcade-cutscene-modal"
      data-cutscene-type={event.type}
      data-driver-id={event.driverId}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#06111d]/78 backdrop-blur-[2px] p-4 sm:p-8"
    >
      {/* 16-bit Arcade Cabinet Frame contrasting sharply with the 3D sim behind it */}
      <div className="relative w-full max-w-[920px] aspect-[16/9] min-h-[380px] rounded-xl border-[6px] border-[#0f172a] bg-[#c1e5f5] shadow-[0_24px_70px_rgba(0,0,0,0.75)] overflow-hidden select-none">
        {/* Crisp pixelated inner cabinet bezel */}
        <div className="absolute inset-0 border-4 border-[#38bdf8]/45 pointer-events-none z-20" />
        {/* Subtle retro CRT scanlines */}
        <div className="absolute inset-0 arcade-scanlines pointer-events-none z-20" />

        {/* Pixelated Ocean Band across bottom edge */}
        <div
          className="absolute inset-x-0 bottom-0 h-[16%] pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(193,229,245,0) 0%, rgba(125,193,220,0.45) 45%, rgba(44,116,142,0.58) 100%)',
          }}
        />

        {/* LEFT COLUMN: Retro Pixel Headline, Situation Copy & Arcade Recovery CTA */}
        <div className="relative z-10 h-full flex flex-col justify-between p-5 sm:p-8 max-w-[58%]">
          <div className="flex flex-col gap-4 sm:gap-6">
            <h2
              id="arcade-cutscene-headline"
              className="font-arcade text-[clamp(17px,2.5vw,32px)] leading-tight tracking-wide uppercase whitespace-nowrap"
              style={{
                color: copy.headlineColor,
                textShadow: `4px 4px 0 ${copy.headlineShadow}, -2px -2px 0 rgba(255,255,255,0.45)`,
              }}
            >
              {copy.headline}
            </h2>

            {copy.sublineAccent ? (
              <p
                className="font-arcade text-[clamp(12px,1.5vw,18px)] leading-relaxed max-w-[95%]"
                style={{
                  color: '#f59e0b',
                  textShadow: '2px 2px 0 #78350f',
                }}
              >
                {copy.subline}
              </p>
            ) : (
              <div className="flex flex-col gap-2.5 max-w-[95%]">
                <p className="font-arcade-body text-2xl sm:text-3xl md:text-[34px] leading-snug text-slate-900">
                  {copy.subline}
                </p>
                <span className="font-arcade text-[10px] sm:text-xs uppercase tracking-wider text-slate-800">
                  AVOID HAZARDS!
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pb-1">
            <button
              type="button"
              data-testid="arcade-cutscene-recover"
              onClick={onRecover}
              className="font-arcade text-[10px] sm:text-xs uppercase tracking-wider px-5 py-3.5 bg-amber-400 hover:bg-amber-300 active:translate-y-[2px] text-slate-950 border-[3px] border-slate-950 shadow-[4px_4px_0_#0f172a] cursor-pointer transition-colors"
            >
              {copy.buttonLabel}
            </button>
          </div>
        </div>

        {/* COMIC SPEECH BUBBLE pointing cleanly to the Humber Safety Helm driver */}
        <div className="absolute top-[5%] right-[13.5%] z-20 max-w-[205px] sm:max-w-[235px]">
          <div className="relative bg-white border-[3px] border-slate-900 rounded-[48px] px-4 py-3 sm:px-5 sm:py-3.5 shadow-[4px_4px_0_rgba(15,23,42,0.28)]">
            <p className="font-arcade-body text-lg sm:text-2xl leading-[1.08] text-slate-950 text-center">
              {quip}
            </p>
            {/* Comic pointer tail aimed straight toward the safety driver */}
            <svg
              viewBox="0 0 44 30"
              className="absolute -bottom-[18px] right-[18px] w-10 h-7 pointer-events-none"
              aria-hidden="true"
            >
              <polygon points="4,0 40,26 18,0" fill="#ffffff" stroke="#0f172a" strokeWidth="3" strokeLinejoin="round" />
              <line x1="5" y1="0" x2="19" y2="0" stroke="#ffffff" strokeWidth="5" />
            </svg>
          </div>
        </div>

        {/* BOTTOM-RIGHT: Randomised Pixel-Art Humber Assault Safety RIB & Helm Character */}
        <div className="absolute right-0 bottom-0 h-[89%] z-10 pointer-events-none flex items-end justify-end">
          <ArcadeRibSprite driverId={event.driverId} />
        </div>
      </div>
    </div>
  );
};
