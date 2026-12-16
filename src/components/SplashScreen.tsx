/**
 * @file SplashScreen.tsx
 *
 * Opening splash screen for Thincsus: the mark and wordmark over an ink-dark backdrop.
 * Click anywhere or press any key to continue to the title screen.
 */

import React from 'react';

interface SplashScreenProps {
  onDismiss: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onDismiss }) => {
  return (
    <button
      type="button"
      aria-label="Thincsus.com, continue to the title screen"
      data-testid="splash-screen"
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center cursor-pointer select-none overflow-hidden focus:outline-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 40%, #101613 0%, #0A0D0C 55%, #060908 100%)',
      }}
    >
      {/* faint horizon rule echoing the studio site */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[62%] h-px"
        style={{ background: 'linear-gradient(90deg, transparent, rgba(237,232,220,0.16), transparent)' }}
      />

      <div className="relative flex flex-col items-center gap-7 px-6 splash-rise">
        <svg
          viewBox="330 200 363 410"
          className="w-24 h-24 md:w-32 md:h-32"
          fill="#EDE8DC"
          aria-hidden="true"
        >
          <path d="M502 214 L338 378 L418 378 L445 352 L445 552 L502 596 Z" />
          <path d="M520 214 L684 378 L604 378 L577 352 L577 552 L520 596 Z" />
        </svg>

        <div className="flex flex-col items-center gap-3">
          <div
            className="flex items-baseline gap-0 text-[#EDE8DC] leading-none"
            style={{ fontFamily: '"Barlow Condensed", system-ui, sans-serif', fontWeight: 700, letterSpacing: '-0.02em' }}
          >
            <span className="text-5xl md:text-7xl md:text-7xl uppercase tracking-tight">THINCSUS</span>
            <span className="text-5xl md:text-7xl" style={{ color: '#FF6A3D' }}>.</span>
            <span className="text-2xl md:text-4xl ml-1.5" style={{ color: '#6FD3C4' }}>com</span>
          </div>
          <p
            className="text-[11px] md:text-xs uppercase tracking-[0.38em]"
            style={{ color: '#8D9992', fontFamily: '"JetBrains Mono", ui-monospace, monospace' }}
          >
            Independent studio, Dublin
          </p>
        </div>
      </div>

      <span
        className="absolute bottom-8 text-[11px] uppercase tracking-[0.3em] splash-pulse"
        style={{ color: 'rgba(237,232,220,0.45)', fontFamily: '"JetBrains Mono", ui-monospace, monospace' }}
      >
        Click or press any key
      </span>
    </button>
  );
};
