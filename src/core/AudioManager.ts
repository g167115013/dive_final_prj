/**
 * Pure Web Audio API Synthesizer (Zero-Backend per SPEC.md §1).
 * Provides:
 * - Light, cozy Nintendo-style looping background music (soft marimba / electric-piano triad arpeggio)
 * - Speed-adaptive footstep sound effects (distinct cadence & timbre for slow walk, walk, and sprint,
 *   plus subtle floor material adaptation between wood and lab tile!)
 * - Soft jump & room-door transition chimes
 */

export type FloorSoundType = 'tile' | 'wood';

const BGM_CHORD_NOTES: number[][] = [
  // Cozy Cmaj7 -> Am7 -> Fmaj7 -> G6 loop (frequencies in Hz)
  [261.63, 329.63, 392.0, 493.88], // Cmaj7
  [220.0, 261.63, 329.63, 392.0],  // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 329.63], // G6
];

const BGM_MELODY_STEPS: Array<number | null> = [
  523.25, null, 659.25, 587.33, 523.25, null, 392.0, null,
  440.0, null, 523.25, 493.88, 392.0, null, null, null,
  349.23, null, 440.0, 523.25, 587.33, null, 523.25, null,
  493.88, null, 440.0, 392.0, 392.0, null, null, null,
];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private isMuted = false;
  private isUnlocked = false;
  private bgmTimerId: number | null = null;
  private bgmStepIndex = 0;

  // Footstep phase & floor acoustics
  private stepAccum = 0;
  private stepParity = false;
  private floorType: FloorSoundType = 'tile';
  private noiseBuffer: AudioBuffer | null = null;

  private unlockHandler: (() => void) | null = null;

  constructor() {
    this.installAutoUnlock();
  }

  public setFloorType(type: FloorSoundType): void {
    this.floorType = type;
  }

  public isAudioMuted(): boolean {
    return this.isMuted;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.ensureContext();
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    if (!this.isMuted && !this.isUnlocked) {
      this.unlockAndStart();
    }
    return this.isMuted;
  }

  /**
   * Drives rhythmic footsteps continuously from character horizontal speed.
   * - Slow walk (~1.5 m/s): gentle spaced steps (~0.48s)
   * - Normal walk (~3.1 m/s): steady walking cadence (~0.36s)
   * - Running / Fast movement (~5.2 m/s): brisk energetic cadence (~0.22s) with punchier tap
   */
  public updateFootsteps(dt: number, horizontalSpeed: number, isGrounded: boolean): void {
    if (!isGrounded || horizontalSpeed < 0.35) {
      // Prime accumulator slightly so starting to walk triggers an immediate crisp first step
      this.stepAccum = Math.min(this.stepAccum, 0.22);
      return;
    }

    // Continuous non-linear cadence mapping: clearly distinct rhythm between walk and sprint!
    const clampedSpeed = Math.min(horizontalSpeed, 6.2);
    const runRatio = Math.max(0, Math.min(1, (clampedSpeed - 3.0) / 2.2));
    const stepInterval =
      clampedSpeed < 3.0
        ? 0.56 - (clampedSpeed / 3.0) * 0.19 // ~0.50s (slow) -> 0.37s (walk)
        : 0.37 - runRatio * 0.155;           // 0.37s (walk) -> 0.215s (sprint)

    this.stepAccum += dt;
    if (this.stepAccum >= stepInterval) {
      this.stepAccum -= stepInterval;
      this.stepParity = !this.stepParity;
      this.playFootstep(runRatio, this.stepParity);
    }
  }

  public playJump(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.11);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playDoorTransition(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.09, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.17);
    });
  }

  public playCorrect(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.11, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.21);
    });
  }

  public playWrong(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [220, 174.61].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const t0 = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.08, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    });
  }

  public playLocked(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.setValueAtTime(160, now + 0.07);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playLevelUp(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.12, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
  }

  public playGameOver(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [392.0, 349.23, 311.13, 261.63].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const t0 = now + i * 0.16;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.075, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.27);
    });
  }

  public playWaterWash(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Two gentle filtered noise splashes mimicking handwashing at a sink
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.14;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 + i * 350, t0);
      filter.Q.value = 1.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.14, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(t0);
      src.stop(t0 + 0.14);
    }
  }

  public playEquip(): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [440, 659.25].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t0 = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.1, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.15);
    });
  }

  public dispose(): void {
    if (this.bgmTimerId !== null) {
      window.clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
    if (this.unlockHandler) {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
      window.removeEventListener('touchstart', this.unlockHandler);
      this.unlockHandler = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Web Audio Setup & Synthesis
  // ---------------------------------------------------------------------------

  private installAutoUnlock(): void {
    this.unlockHandler = () => {
      this.unlockAndStart();
      if (this.unlockHandler) {
        window.removeEventListener('pointerdown', this.unlockHandler);
        window.removeEventListener('keydown', this.unlockHandler);
        window.removeEventListener('touchstart', this.unlockHandler);
        this.unlockHandler = null;
      }
    };
    window.addEventListener('pointerdown', this.unlockHandler, { passive: true });
    window.addEventListener('keydown', this.unlockHandler, { passive: true });
    window.addEventListener('touchstart', this.unlockHandler, { passive: true });
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = 0.22;
    this.bgmGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(this.masterGain);

    this.createNoiseBuffer();
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const length = Math.floor(this.ctx.sampleRate * 0.1);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.35));
    }
    this.noiseBuffer = buffer;
  }

  private unlockAndStart(): void {
    this.ensureContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.isUnlocked = true;
    this.startBgmLoop();
  }

  private startBgmLoop(): void {
    if (this.bgmTimerId !== null) return;
    // 100 BPM eighth-note grid = 300 ms per step
    const stepMs = 300;
    this.playBgmTick();
    this.bgmTimerId = window.setInterval(() => {
      this.playBgmTick();
    }, stepMs);
  }

  private playBgmTick(): void {
    if (this.isMuted || !this.ctx || !this.bgmGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const step = this.bgmStepIndex % BGM_MELODY_STEPS.length;
    const barIdx = Math.floor(step / 8) % BGM_CHORD_NOTES.length;
    const beatInBar = step % 8;

    // Soft warm Nintendo electric-piano pad on beat 0 & light bass pulse on beat 4
    if (beatInBar === 0) {
      const chord = BGM_CHORD_NOTES[barIdx];
      for (const freq of chord) {
        this.playSoftTone(freq, now, 1.8, 0.055, 'sine');
      }
    } else if (beatInBar === 4) {
      const root = BGM_CHORD_NOTES[barIdx][0] * 0.5;
      this.playSoftTone(root, now, 0.75, 0.08, 'triangle');
    }

    // Gentle marimba/kalimba melody plucks
    const melodyFreq = BGM_MELODY_STEPS[step];
    if (melodyFreq) {
      this.playSoftTone(melodyFreq, now, 0.32, 0.095, 'triangle');
    }

    this.bgmStepIndex = (this.bgmStepIndex + 1) % BGM_MELODY_STEPS.length;
  }

  private playSoftTone(
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    type: OscillatorType
  ): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    gain.connect(this.bgmGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playFootstep(runRatio: number, isRightFoot: boolean): void {
    if (this.isMuted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Subtle alternating left/right pitch + floor material timbre (wood vs tile)
    const parityDetune = isRightFoot ? 1.04 : 0.96;
    const isWood = this.floorType === 'wood';

    // 1. Short tonal heel tap
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = isWood ? 'triangle' : 'sine';
    const baseFreq = (isWood ? 155 : 215) * (1 + runRatio * 0.25) * parityDetune;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, now + 0.055);

    const vol = 0.08 + runRatio * 0.065;
    oscGain.gain.setValueAtTime(vol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);

    // 2. Crisp filtered shoe sole scuff noise
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = (isWood ? 620 : 1280) * (1 + runRatio * 0.35);
      filter.Q.value = 1.6;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.055 + runRatio * 0.06, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.055);
    }
  }
}
