/**
 * @file waveField.ts
 * @author Dónal Ruaidhrí Maxwell
 *
 * First coding project note:
 * I duplicated the exact same 3 sine/cosine wave formulas in both TypeScript here and in my
 * Three.js ocean vertex shader so the boat floats and pitches on the exact waves you see!
 */

/**
 * Deterministic coastal chop & ocean swell wave field shared between the pure physics engine
 * and the Three.js ocean shader / buoy / boat buoyancy renderer.
 *
 * waveHeightM: 0.05m (flat lake) .. 1.8m (heavy coastal chop & swell).
 */
export function sampleWaveHeight(
  x: number,
  z: number,
  timeSec: number,
  waveHeightM: number,
): number {
  const h = Math.max(0.02, waveHeightM);
  const w1 = Math.sin(z * 0.17 - timeSec * 1.75 + x * 0.04) * h * 0.46;
  const w2 = Math.cos(x * 0.27 + z * 0.21 - timeSec * 2.25) * h * 0.28;
  const w3 = Math.sin((x * 0.36 - z * 0.42) + timeSec * 2.75) * h * 0.16;
  return w1 + w2 + w3;
}

/**
 * Analytical spatial gradient (dh/dx, dh/dz) of the wave surface for realistic
 * wave-face pitching, roll rocking, upwind bow-slamming, and downwind wave surfing!
 */
export function sampleWaveSlope(
  x: number,
  z: number,
  timeSec: number,
  waveHeightM: number,
): { dhdx: number; dhdz: number } {
  const h = Math.max(0.02, waveHeightM);

  const p1 = z * 0.17 - timeSec * 1.75 + x * 0.04;
  const c1 = Math.cos(p1) * h * 0.46;

  const p2 = x * 0.27 + z * 0.21 - timeSec * 2.25;
  const s2 = -Math.sin(p2) * h * 0.28;

  const p3 = x * 0.36 - z * 0.42 + timeSec * 2.75;
  const c3 = Math.cos(p3) * h * 0.16;

  const dhdx = c1 * 0.04 + s2 * 0.27 + c3 * 0.36;
  const dhdz = c1 * 0.17 + s2 * 0.21 - c3 * 0.42;
  return { dhdx, dhdz };
}
