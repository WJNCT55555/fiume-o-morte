// Procedural Web Audio API Harp Synthesizer for The Golden Lyre of Fumu

class HarpAudioEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;

  private getContext(): AudioContext | null {
    if (this.isMuted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  /**
   * Synthesizes a rich metallic concert harp string pluck using fundamental + warm brass harmonics
   */
  public pluckString(baseFreqHz: number, pitchMultiplier: number = 1.0, velocity: number = 0.22) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freq = baseFreqHz * pitchMultiplier;

    // Master gain for this note with sharp harp attack and resonant decay
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(velocity, now + 0.012);
    masterGain.gain.exponentialRampToValueAtTime(velocity * 0.35, now + 0.28);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);

    // Warm low-pass filter that closes slightly as the string settles
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 6.5, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.8, now + 1.4);
    filter.Q.setValueAtTime(1.8, now);

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Fundamental triangle wave (body resonance of the soundbox)
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc1.connect(filter);

    // 2nd harmonic sine wave (golden brass overtone)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);
    gain2.gain.setValueAtTime(0.35, now);
    gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.7);
    osc2.connect(gain2);
    gain2.connect(filter);

    // 3rd harmonic subtle shimmer (plucked metallic transient)
    const osc3 = ctx.createOscillator();
    const gain3 = ctx.createGain();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, now);
    gain3.gain.setValueAtTime(0.14, now);
    gain3.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc3.connect(gain3);
    gain3.connect(filter);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);

    osc1.stop(now + 1.9);
    osc2.stop(now + 0.75);
    osc3.stop(now + 0.3);
  }

  /**
   * Plays a solemn Art Deco brass seal stamp sound when enacting a law level
   */
  public playEnactSeal(freqHz: number) {
    const ctx = this.getContext();
    if (!ctx) return;

    // Pluck the string first
    this.pluckString(freqHz, 1.0, 0.26);

    // Add an octave fifth harmonic chime
    setTimeout(() => {
      this.pluckString(freqHz * 1.5, 1.0, 0.14);
    }, 90);
  }
}

export const harpAudio = new HarpAudioEngine();
