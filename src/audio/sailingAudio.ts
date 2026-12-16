/**
 * @file sailingAudio.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Instead of shipping big MP3 audio files, I learned how to use the browser's built-in
 * Web Audio API to synthesize live wind rush, hull water spray, and sail luffing!
 */

import { ArcadeCutsceneType } from '../sim/dinghyTypes';

export class SailingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private luffGain: GainNode | null = null;
  private luffLfo: OscillatorNode | null = null;
  private muted = false;
  private initialized = false;

  public init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.35;
      master.connect(ctx.destination);
      this.masterGain = master;

      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        output[i] = (b0 + b1 + b2 + white * 0.04) * 0.7;
      }

      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 420;
      windFilter.Q.value = 1.6;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.05;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = noiseBuffer;
      waterSrc.loop = true;
      const waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'lowpass';
      waterFilter.frequency.value = 500;
      const waterGain = ctx.createGain();
      waterGain.gain.value = 0.04;
      waterSrc.connect(waterFilter);
      waterFilter.connect(waterGain);
      waterGain.connect(master);
      waterSrc.start();
      this.waterFilter = waterFilter;
      this.waterGain = waterGain;

      const luffSrc = ctx.createBufferSource();
      luffSrc.buffer = noiseBuffer;
      luffSrc.loop = true;
      const luffFilter = ctx.createBiquadFilter();
      luffFilter.type = 'bandpass';
      luffFilter.frequency.value = 160;
      luffFilter.Q.value = 2.0;
      const luffGain = ctx.createGain();
      luffGain.gain.value = 0;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 8.5;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.08;
      lfo.connect(lfoDepth);
      lfoDepth.connect(luffGain.gain);

      luffSrc.connect(luffFilter);
      luffFilter.connect(luffGain);
      luffGain.connect(master);
      luffSrc.start();
      lfo.start();
      this.luffGain = luffGain;
      this.luffLfo = lfo;

      this.initialized = true;
    } catch {
      // Ignore audio errors in restricted headless environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.08);
    }
  }

  public setPaused(paused: boolean): void {
    if (!this.ctx) return;
    if (paused && this.ctx.state === 'running') {
      void this.ctx.suspend();
    } else if (!paused && this.ctx.state === 'suspended' && !this.muted) {
      void this.ctx.resume();
    }
  }

  public update(awsKnots: number, boatSpeedKnots: number, luffing: number, isPlaning: boolean): void {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const safeAws = Number.isFinite(awsKnots) ? Math.max(0, awsKnots) : 0;
    const safeSpeed = Number.isFinite(boatSpeedKnots) ? Math.max(0, boatSpeedKnots) : 0;
    const safeLuff = Number.isFinite(luffing) ? Math.max(0, Math.min(1, luffing)) : 0;

    if (this.windGain && this.windFilter) {
      const windNorm = Math.min(1, safeAws / 26);
      this.windGain.gain.setTargetAtTime(0.03 + windNorm * 0.24, now, 0.1);
      this.windFilter.frequency.setTargetAtTime(260 + windNorm * 720, now, 0.1);
    }

    if (this.waterGain && this.waterFilter) {
      const speedNorm = Math.min(1, safeSpeed / 13);
      const planeBoost = isPlaning ? 0.12 : 0;
      this.waterGain.gain.setTargetAtTime(0.02 + speedNorm * 0.22 + planeBoost, now, 0.1);
      this.waterFilter.frequency.setTargetAtTime(320 + speedNorm * 1400 + (isPlaning ? 650 : 0), now, 0.1);
    }

    if (this.luffGain && this.luffLfo) {
      const luffVol = safeLuff > 0.1 ? Math.min(0.26, safeLuff * 0.24 * Math.min(1.2, safeAws / 12)) : 0;
      this.luffGain.gain.setTargetAtTime(luffVol, now, 0.06);
      this.luffLfo.frequency.setTargetAtTime(7 + safeAws * 0.28, now, 0.1);
    }
  }

  public playArcadeHazardSound(type: ArcadeCutsceneType | 'gybeSnag'): void {
    if (!this.initialized || !this.ctx || this.muted) return;
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (type === 'capsize') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.42);
        gain.gain.setValueAtTime(0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.46);
      } else if (type === 'gybeSnag') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(175, now + 0.22);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(type === 'rocks' ? 190 : 250, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.28);
        gain.gain.setValueAtTime(0.32, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.31);
      }
    } catch {
      // Ignore Web Audio errors in headless environments
    }
  }

  public playRaceHorn(kind: 'short' | 'long' | 'recall' | 'finish'): void {
    if (!this.initialized || !this.ctx || this.muted) return;
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;

      const triggerBlast = (startOffset: number, dur: number, baseFreq: number) => {
        const start = now + startOffset;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1180, start);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.26, start + 0.035);
        gain.gain.setValueAtTime(0.24, start + dur - 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        filter.connect(gain);
        gain.connect(ctx.destination);

        for (const ratio of [1.0, 1.258]) {
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(baseFreq * ratio, start);
          osc.connect(filter);
          osc.start(start);
          osc.stop(start + dur + 0.02);
        }
      };

      if (kind === 'long') {
        triggerBlast(0, 1.5, 349);
      } else if (kind === 'recall') {
        triggerBlast(0, 0.38, 392);
        triggerBlast(0.52, 0.38, 392);
      } else if (kind === 'finish') {
        triggerBlast(0, 0.55, 440);
      } else {
        triggerBlast(0, 0.65, 370);
      }
    } catch {
      // Ignore Web Audio errors in headless environments
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
