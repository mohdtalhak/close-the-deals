/**
 * Procedural Web Audio synthesizer for crisp arcade CRM feedback.
 * Zero external audio assets required.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, filterFreq: number, volume: number, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(1.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playPickup(): void {
    this.playTone(260, 420, 0.075, 'triangle', 0.08);
  }

  public playStageAdvance(stage: number): void {
    const base = stage === 1 ? 392 : 494;
    this.playTone(base, base * 1.12, 0.09, 'sine', 0.09);
  }

  public playDealWon(combo: number, isGold: boolean, isHot: boolean): void {
    const pitchBoost = Math.min(1.45, 1 + (combo - 1) * 0.055);
    this.playTone(523.25 * pitchBoost, 523.25 * pitchBoost, 0.14, 'triangle', 0.12, 0);
    this.playTone(659.25 * pitchBoost, 659.25 * pitchBoost, 0.16, 'triangle', 0.12, 0.055);
    this.playTone(783.99 * pitchBoost, 783.99 * pitchBoost, 0.24, 'sine', 0.14, 0.11);
    if (isGold) {
      this.playTone(1046.5 * pitchBoost, 1046.5 * pitchBoost, 0.34, 'triangle', 0.11, 0.16);
    }
    if (isHot) {
      this.playTone(880 * pitchBoost, 1318 * pitchBoost, 0.2, 'sine', 0.09, 0.14);
    }
  }

  public playShred(wasGoodCard: boolean): void {
    this.playNoise(0.22, wasGoodCard ? 600 : 1800, 0.11, 0);
    if (wasGoodCard) {
      this.playTone(190, 95, 0.2, 'sawtooth', 0.08);
    } else {
      this.playTone(440, 660, 0.1, 'triangle', 0.08, 0.08);
      this.playTone(660, 880, 0.12, 'sine', 0.07, 0.14);
    }
  }

  public playGateBounce(): void {
    this.playTone(165, 82, 0.14, 'square', 0.09);
    this.playNoise(0.08, 900, 0.07);
  }

  public playTrapAlert(): void {
    this.playTone(220, 120, 0.26, 'sawtooth', 0.11, 0);
    this.playTone(165, 92, 0.34, 'sawtooth', 0.11, 0.1);
  }

  public playTrojanReveal(): void {
    this.playTone(587, 293, 0.16, 'sawtooth', 0.09, 0);
    this.playTone(440, 196, 0.24, 'square', 0.07, 0.09);
  }

  public playTick(urgent: boolean): void {
    this.playTone(urgent ? 980 : 720, urgent ? 700 : 560, 0.045, 'square', urgent ? 0.055 : 0.032);
  }

  public playStart(): void {
    this.playTone(392, 392, 0.1, 'triangle', 0.1, 0);
    this.playTone(523.25, 523.25, 0.1, 'triangle', 0.1, 0.09);
    this.playTone(783.99, 783.99, 0.24, 'triangle', 0.12, 0.18);
  }

  public playGameOver(won: boolean): void {
    if (won) {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        this.playTone(freq, freq, 0.42, 'triangle', 0.11, i * 0.085);
      });
    } else {
      this.playTone(293.66, 220, 0.3, 'sawtooth', 0.09, 0);
      this.playTone(207.65, 130, 0.48, 'sawtooth', 0.08, 0.18);
    }
  }
}
