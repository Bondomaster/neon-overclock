import type { AudioSettings } from '../types/game';

/**
 * 100% Procedural Web Audio API Sound Engine.
 * Zero external .mp3/.wav assets — synthesizes crisp retro-cyber SFX via
 * oscillators, noise buffers, biquad filters, and exponential gain envelopes.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private masterVolume = 0.75;
  private sfxVolume = 0.85;
  private userMuted = false;
  private systemMuted = false;

  private lastPlayTimes: Map<string, number> = new Map();
  private pickupCombo = 0;
  private lastPickupAt = 0;

  public applySettings(settings: AudioSettings): void {
    this.masterVolume = Math.max(0, Math.min(1, settings.masterVolume));
    this.sfxVolume = Math.max(0, Math.min(1, settings.sfxVolume));
    this.userMuted = settings.muted;
    this.syncGainNodes();
  }

  public unlock(): void {
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setSystemMute(muted: boolean): void {
    this.systemMuted = muted;
    this.syncGainNodes();
    if (this.ctx) {
      if (muted && this.ctx.state === 'running') {
        void this.ctx.suspend();
      } else if (!muted && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    }
  }

  public getEffectiveVolume(): number {
    if (this.userMuted || this.systemMuted) return 0;
    return this.masterVolume * this.sfxVolume;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;

      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.syncGainNodes();
    }
    return this.ctx;
  }

  private syncGainNodes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const masterVal = this.userMuted || this.systemMuted ? 0 : this.masterVolume;
    this.masterGain.gain.setTargetAtTime(masterVal, now, 0.012);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.012);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private canPlay(key: string, minGapMs: number): boolean {
    if (this.userMuted || this.systemMuted) return false;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = performance.now();
    const prev = this.lastPlayTimes.get(key) ?? 0;
    if (now - prev < minGapMs) return false;
    this.lastPlayTimes.set(key, now);
    return true;
  }

  public playClick(): void {
    if (!this.canPlay('click', 25) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.038);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playPlace(): void {
    if (!this.canPlay('place', 35) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.09);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  public playConnect(): void {
    if (!this.canPlay('connect', 45) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const notes = [440, 659.25, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = t + idx * 0.032;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, start + 0.12);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.17);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  public playDisconnect(): void {
    if (!this.canPlay('disconnect', 45) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.11);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, t);

    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  public playError(): void {
    if (!this.canPlay('error', 90) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.setValueAtTime(132, t + 0.055);

    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playPulse(isCrit = false): void {
    if (!this.canPlay('pulse', 34) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const jitter = 0.94 + Math.random() * 0.12;

    osc.type = isCrit ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((isCrit ? 1240 : 920) * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(260 * jitter, t + 0.065);

    gain.gain.setValueAtTime(isCrit ? 0.13 : 0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.072);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  public playCrit(): void {
    if (!this.canPlay('crit', 55) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1560, t);
    osc.frequency.exponentialRampToValueAtTime(2480, t + 0.045);

    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  public playChain(): void {
    if (!this.canPlay('chain', 48) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1600, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.08);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2100, t);
    filter.Q.setValueAtTime(3.2, t);

    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playEmp(): void {
    if (!this.canPlay('emp', 80) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.22);

    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playPickup(): void {
    if (!this.canPlay('pickup', 28) || !this.ctx || !this.sfxGain) return;
    const nowMs = performance.now();
    if (nowMs - this.lastPickupAt < 380) {
      this.pickupCombo = Math.min(12, this.pickupCombo + 1);
    } else {
      this.pickupCombo = 0;
    }
    this.lastPickupAt = nowMs;

    const t = this.ctx.currentTime;
    const semitoneFactor = Math.pow(2, this.pickupCombo / 12);
    const baseFreq = 620 * semitoneFactor;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.32, t + 0.06);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  public playUpgrade(): void {
    if (!this.canPlay('upgrade', 60) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = t + i * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  public playExplosion(heavy = false): void {
    if (!this.canPlay(heavy ? 'explosionHeavy' : 'explosion', heavy ? 70 : 42) || !this.ctx || !this.sfxGain) {
      return;
    }
    const t = this.ctx.currentTime;
    const dur = heavy ? 0.36 : 0.16;

    // Filtered noise burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(heavy ? 1400 : 2200, t);
      filter.frequency.exponentialRampToValueAtTime(140, t + dur);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(heavy ? 0.28 : 0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      noise.start(t);
      noise.stop(t + dur + 0.02);
    }

    // Sub punch
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 150 : 195, t);
    sub.frequency.exponentialRampToValueAtTime(38, t + dur);

    subGain.gain.setValueAtTime(heavy ? 0.3 : 0.16, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + dur + 0.02);
  }

  public playCoreHit(): void {
    if (!this.canPlay('coreHit', 90) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.28);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, t);

    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  public playAchievement(): void {
    if (!this.canPlay('achievement', 150) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 880, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = t + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  public playGameOver(victory: boolean): void {
    if (!this.canPlay('gameOver', 200) || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const notes = victory
      ? [440, 554.37, 659.25, 880, 1108.73]
      : [330, 293.66, 246.94, 185, 130.81];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = t + idx * 0.095;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = victory ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(victory ? 3200 : 900, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }
}
