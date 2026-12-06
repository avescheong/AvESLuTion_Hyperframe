/**
 * Zero-asset procedural Web Audio API synthesizer for Energy/Sci-Fi & Shatter VFX.
 * Strictly muted by default (enabled = false) and unlocked only on explicit user gesture.
 */
export class VfxAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private humOscA: OscillatorNode | null = null;
  private humOscB: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;
  private enabled = false;
  private lastBoltAt = 0;
  private lastShatterAt = 0;

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): boolean {
    if (typeof window === 'undefined') return false;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      filter.Q.value = 2.6;

      const humGain = ctx.createGain();
      humGain.gain.value = 0.0;

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 54;

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 108.5;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(humGain);
      humGain.connect(master);

      oscA.start();
      oscB.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.humOscA = oscA;
      this.humOscB = oscB;
      this.humFilter = filter;
      this.humGain = humGain;
      return true;
    } catch {
      return false;
    }
  }

  setEnabled(next: boolean): boolean {
    this.enabled = Boolean(next);
    if (!this.enabled) {
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      return false;
    }
    if (!this.ensureContext()) {
      this.enabled = false;
      return false;
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.08);
    }
    return true;
  }

  updateEnergy(progress: number, chargeLevel: number): void {
    if (!this.enabled || !this.ctx || !this.humOscA || !this.humOscB || !this.humFilter || !this.humGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));
    const c = Math.max(0, Math.min(1, chargeLevel));
    const intensity = Math.min(1, p * 0.72 + c * 0.85);

    this.humOscA.frequency.setTargetAtTime(48 + p * 34 + c * 52, now, 0.06);
    this.humOscB.frequency.setTargetAtTime(96 + p * 68 + c * 114, now, 0.06);
    this.humFilter.frequency.setTargetAtTime(140 + intensity * 680, now, 0.08);
    this.humGain.gain.setTargetAtTime(0.04 + intensity * 0.24, now, 0.08);
  }

  triggerBoltSnap(intensity = 0.7): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBoltAt < 130) return;
    this.lastBoltAt = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.085);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600 + Math.random() * 1400, now);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22 * Math.max(0.2, Math.min(1, intensity)), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.09);
  }

  triggerShatterBoom(intensity = 0.85): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const nowMs = performance.now();
    if (nowMs - this.lastShatterAt < 150) return;
    this.lastShatterAt = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const clamped = Math.max(0.25, Math.min(1.2, intensity));

    // Sub-bass kinetic thump
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118 * clamped, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.28);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.36 * clamped, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);

    // Brittle stone crack transient
    this.triggerBoltSnap(clamped * 0.9);
  }

  triggerSupernovaWave(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.lastShatterAt = 0;
    this.triggerShatterBoom(1.15);
  }

  destroy(): void {
    try {
      this.humOscA?.stop();
      this.humOscB?.stop();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.masterGain = null;
    this.humOscA = null;
    this.humOscB = null;
    this.humFilter = null;
    this.humGain = null;
    this.enabled = false;
  }
}
