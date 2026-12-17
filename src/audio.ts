import { DEFAULT_AUDIO_LEVELS } from './config';
import type { DummyMaterialKind } from './types';

export type SfxName =
  | 'ui'
  | 'tick'
  | 'reset'
  | 'snap'
  | 'clear'
  | 'land'
  | 'woodSnap'
  | 'woodLock'
  | 'hint'
  | 'stamp'
  | 'bonusStar'
  | 'endingFanfare';

/**
 * Pure Web Audio API Procedural ASMR & Dynamic Sound Engine
 * - Zero external audio file fetches (immune to 404/decode failures)
 * - Master DynamicsCompressorNode limiter prevents clipping
 * - Ambient Lo-Fi Rhodes/pad loop with per-stage harmonic root
 * - Dynamic crystalline bell/pad chord that swells smoothly within 30° of solution
 * - Inspection mode dreamy low-pass filter sweep
 * - Camera fast-rotation dry wooden desk friction / soft air brush
 * - Material-specific dummy prop ASMR taps (wood, ceramic, metal)
 * - Safe visibilitychange / pagehide auto-pause & resume
 * - Every Web Audio call guarded by try-catch
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;

  // Separate buses
  private bgmBus: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private shimmerBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;

  // Proximity harmonic layer (within 30 deg)
  private proxGain: GainNode | null = null;
  private proxOscs: OscillatorNode[] = [];

  // Camera fast-rotation friction noise layer
  private frictionGain: GainNode | null = null;
  private frictionFilter: BiquadFilterNode | null = null;
  private frictionSource: AudioBufferSourceNode | null = null;

  // Movable prop desk sliding friction ("スーッ" / "ゴトッ")
  private propFrictionGain: GainNode | null = null;
  private propFrictionFilter: BiquadFilterNode | null = null;
  private propFrictionSource: AudioBufferSourceNode | null = null;

  // Spinning globe soft wind whoosh
  private globeWhooshGain: GainNode | null = null;
  private globeWhooshFilter: BiquadFilterNode | null = null;
  private globeWhooshSource: AudioBufferSourceNode | null = null;

  // Ambient hearth & rainy day filtered noise
  private fireSource: AudioBufferSourceNode | null = null;
  private fireLfo: OscillatorNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private unlocked = false;
  private initialized = false;
  private bgmVolume = DEFAULT_AUDIO_LEVELS.bgmVolume; // 0.60 default
  private sfxVolume = DEFAULT_AUDIO_LEVELS.sfxVolume; // 0.60 default
  private ambientEnabled = true;
  private ambientVolume = DEFAULT_AUDIO_LEVELS.ambientVolume;
  private rainyEnabled = false;
  private inspectionMuffled = false;
  private hiddenPaused = false;

  // Procedural Lo-Fi BGM scheduler state
  private bgmRootHz = 220; // A3 default
  private bgmChordStep = 0;
  private bgmBeatTimer = 0;
  private readonly bgmStepDuration = 2.4; // Calm, unhurried Lo-Fi chord every 2.4s

  // Ambient crackle, rain patters & clock
  private nextCrackleTimer = 0.45;
  private nextRainDropTimer = 0.35;
  private clockTimer = 0;
  private clockTickFlip = false;

  // Voice polyphony limiter
  private activeVoices = 0;
  private readonly maxVoices = 24;

  private onVisibilityChangeBound: () => void;
  private onPageHideBound: () => void;
  private drawerThudTimer: number | null = null;

  constructor() {
    this.onVisibilityChangeBound = () => {
      this.handleVisibility(document.hidden);
    };
    this.onPageHideBound = () => {
      this.handleVisibility(true);
    };
    try {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
      window.addEventListener('pagehide', this.onPageHideBound);
      window.addEventListener('pageshow', this.onVisibilityChangeBound);
    } catch {
      // Ignore in non-DOM environments
    }
  }

  private handleVisibility(hidden: boolean): void {
    try {
      this.hiddenPaused = hidden;
      if (!this.ctx) return;
      if (hidden) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      } else if (this.unlocked && !this.muted) {
        if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
          void this.ctx.resume().catch(() => {});
        }
      }
    } catch {
      // Safe fallback
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      if (!mute && this.unlocked && !this.hiddenPaused && this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore
    }
    this.syncGains();
  }

  public setVolumes(bgmVol: number, sfxVol: number, ambientEnabled: boolean, ambientVol: number): void {
    this.bgmVolume = Math.min(1, Math.max(0, Number.isFinite(bgmVol) ? bgmVol : 0.6));
    this.sfxVolume = Math.min(1, Math.max(0, Number.isFinite(sfxVol) ? sfxVol : 0.6));
    this.ambientEnabled = ambientEnabled;
    this.ambientVolume = Math.min(1, Math.max(0, Number.isFinite(ambientVol) ? ambientVol : 0.45));
    this.syncGains();
  }

  public setRainyDay(enabled: boolean): void {
    this.rainyEnabled = enabled;
    this.syncGains();
  }

  public setStageBgmRoot(rootHz: number): void {
    if (Number.isFinite(rootHz) && rootHz >= 110 && rootHz <= 440) {
      this.bgmRootHz = rootHz;
      this.updateProximityChordFrequencies();
    }
  }

  public setInspectionMuffled(muffled: boolean): void {
    this.inspectionMuffled = muffled;
    try {
      if (!this.ctx || !this.bgmFilter) return;
      const now = this.ctx.currentTime;
      const targetFreq = muffled ? 620 : 14000;
      this.bgmFilter.frequency.setTargetAtTime(targetFreq, now, 0.22);
    } catch {
      // Ignore
    }
  }

  /**
   * Must be called inside a user gesture to safely unlock Web Audio on iOS/Chrome/Safari.
   */
  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !this.hiddenPaused) {
        void this.ctx.resume().catch(() => {});
      }
      if (!this.initialized) {
        this.initialized = true;
        this.setupGraph();
      }
      this.unlocked = true;
      this.syncGains();
    } catch {
      // Never crash game if Web Audio is blocked
    }
  }

  private setupGraph(): void {
    try {
      if (!this.ctx) return;
      const ctx = this.ctx;

      // Master Limiter (prevents clipping even on rapid overlapping triggers)
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -6;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.14;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.0001; // Fade in cleanly

      this.masterGain.connect(this.limiter);
      this.limiter.connect(ctx.destination);

      // BGM Bus + Dreamy Inspection Low-Pass Filter
      this.bgmFilter = ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.frequency.value = this.inspectionMuffled ? 620 : 14000;
      this.bgmFilter.Q.value = 0.8;

      this.bgmBus = ctx.createGain();
      this.bgmBus.gain.value = this.bgmVolume * 0.42;
      this.bgmBus.connect(this.bgmFilter);
      this.bgmFilter.connect(this.masterGain);

      // SFX Bus
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume * 0.82;
      this.sfxBus.connect(this.masterGain);

      // Gentle Stereo Shimmer Tail Bus (for crystal harp, chimes, and distant hint bells)
      this.shimmerBus = ctx.createGain();
      this.shimmerBus.gain.value = 1.0;
      this.shimmerBus.connect(this.sfxBus);

      try {
        const delayL = ctx.createDelay(0.5);
        const delayR = ctx.createDelay(0.5);
        delayL.delayTime.value = 0.115;
        delayR.delayTime.value = 0.172;

        const lpL = ctx.createBiquadFilter();
        lpL.type = 'lowpass';
        lpL.frequency.value = 2600;
        const lpR = ctx.createBiquadFilter();
        lpR.type = 'lowpass';
        lpR.frequency.value = 2400;

        const fbL = ctx.createGain();
        const fbR = ctx.createGain();
        fbL.gain.value = 0.28;
        fbR.gain.value = 0.26;

        const wetL = ctx.createGain();
        const wetR = ctx.createGain();
        wetL.gain.value = 0.22;
        wetR.gain.value = 0.22;

        this.shimmerBus.connect(delayL);
        this.shimmerBus.connect(delayR);
        delayL.connect(lpL);
        delayR.connect(lpR);
        lpL.connect(fbL);
        fbL.connect(delayR); // Cross-feedback stereo bloom
        lpR.connect(fbR);
        fbR.connect(delayL);

        if (typeof ctx.createStereoPanner === 'function') {
          const panL = ctx.createStereoPanner();
          const panR = ctx.createStereoPanner();
          panL.pan.value = -0.55;
          panR.pan.value = 0.55;
          lpL.connect(wetL);
          wetL.connect(panL);
          panL.connect(this.sfxBus);
          lpR.connect(wetR);
          wetR.connect(panR);
          panR.connect(this.sfxBus);
        } else {
          lpL.connect(wetL);
          wetL.connect(this.sfxBus);
          lpR.connect(wetR);
          wetR.connect(this.sfxBus);
        }
      } catch {
        // Fallback: dry shimmerBus already connected to sfxBus
      }

      // Ambient Bus
      this.ambientBus = ctx.createGain();
      this.ambientBus.gain.value = this.ambientEnabled ? this.ambientVolume * 0.36 : 0;
      this.ambientBus.connect(this.bgmFilter);

      // Reusable 2-second warm brown/pink noise buffer
      const sr = ctx.sampleRate;
      const len = sr * 2;
      const buf = ctx.createBuffer(1, len, sr);
      const ch = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.04 * white) / 1.04;
        ch[i] = lastOut * 2.2;
      }
      this.noiseBuffer = buf;

      // Cozy Hearth Rumble with gentle breathing LFO modulation
      const fireSrc = ctx.createBufferSource();
      fireSrc.buffer = buf;
      fireSrc.loop = true;
      const fireLp = ctx.createBiquadFilter();
      fireLp.type = 'lowpass';
      fireLp.frequency.value = 215;
      const fireGain = ctx.createGain();
      fireGain.gain.value = 0.22;

      const fireLfo = ctx.createOscillator();
      fireLfo.type = 'sine';
      fireLfo.frequency.value = 0.22; // Gentle slow hearth glow
      const fireLfoGain = ctx.createGain();
      fireLfoGain.gain.value = 0.045;
      fireLfo.connect(fireLfoGain);
      fireLfoGain.connect(fireGain.gain);
      fireLfo.start();
      this.fireLfo = fireLfo;

      fireSrc.connect(fireLp);
      fireLp.connect(fireGain);
      if (typeof ctx.createStereoPanner === 'function') {
        const firePan = ctx.createStereoPanner();
        firePan.pan.value = -0.22; // Subtle cozy warmth slightly to the left
        fireGain.connect(firePan);
        firePan.connect(this.ambientBus);
      } else {
        fireGain.connect(this.ambientBus);
      }
      fireSrc.start();
      this.fireSource = fireSrc;

      // Gentle Rainy Day filtered noise (pink/brown noise through bandpass + highpass)
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainHp = ctx.createBiquadFilter();
      rainHp.type = 'highpass';
      rainHp.frequency.value = 420;
      const rainLp = ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 2600;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = this.rainyEnabled ? Math.max(0.18, this.ambientVolume) * 0.24 : 0.0001;
      rainSrc.connect(rainHp);
      rainHp.connect(rainLp);
      rainLp.connect(this.rainGain);
      this.rainGain.connect(this.bgmFilter);
      rainSrc.start();
      this.rainSource = rainSrc;

      // Camera rotation wood friction / subtle air brush
      const fricSrc = ctx.createBufferSource();
      fricSrc.buffer = buf;
      fricSrc.loop = true;
      this.frictionFilter = ctx.createBiquadFilter();
      this.frictionFilter.type = 'bandpass';
      this.frictionFilter.frequency.value = 720;
      this.frictionFilter.Q.value = 1.6;
      this.frictionGain = ctx.createGain();
      this.frictionGain.gain.value = 0.0001;
      fricSrc.connect(this.frictionFilter);
      this.frictionFilter.connect(this.frictionGain);
      this.frictionGain.connect(this.sfxBus);
      fricSrc.start();
      this.frictionSource = fricSrc;

      // Movable prop desk sliding friction ("スーッ" / "ゴトッ")
      const propFricSrc = ctx.createBufferSource();
      propFricSrc.buffer = buf;
      propFricSrc.loop = true;
      this.propFrictionFilter = ctx.createBiquadFilter();
      this.propFrictionFilter.type = 'bandpass';
      this.propFrictionFilter.frequency.value = 340;
      this.propFrictionFilter.Q.value = 1.4;
      this.propFrictionGain = ctx.createGain();
      this.propFrictionGain.gain.value = 0.0001;
      propFricSrc.connect(this.propFrictionFilter);
      this.propFrictionFilter.connect(this.propFrictionGain);
      this.propFrictionGain.connect(this.sfxBus);
      propFricSrc.start();
      this.propFrictionSource = propFricSrc;

      // Spinning globe soft wind whoosh
      const globeSrc = ctx.createBufferSource();
      globeSrc.buffer = buf;
      globeSrc.loop = true;
      this.globeWhooshFilter = ctx.createBiquadFilter();
      this.globeWhooshFilter.type = 'bandpass';
      this.globeWhooshFilter.frequency.value = 480;
      this.globeWhooshFilter.Q.value = 2.0;
      this.globeWhooshGain = ctx.createGain();
      this.globeWhooshGain.gain.value = 0.0001;
      globeSrc.connect(this.globeWhooshFilter);
      this.globeWhooshFilter.connect(this.globeWhooshGain);
      this.globeWhooshGain.connect(this.sfxBus);
      globeSrc.start();
      this.globeWhooshSource = globeSrc;

      // Dynamic Proximity Bell/Pad Chord Layer (swells smoothly within 30 deg)
      this.proxGain = ctx.createGain();
      this.proxGain.gain.value = 0.0001;
      this.proxGain.connect(this.bgmBus);

      const ratios = [1.0, 1.5, 2.0, 2.5]; // Warm root + 5th + octave + major 10th shimmer
      this.proxOscs = ratios.map((r) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = this.bgmRootHz * r;
        const g = ctx.createGain();
        g.gain.value = r > 1.8 ? 0.14 : 0.22;
        osc.connect(g);
        g.connect(this.proxGain!);
        osc.start();
        return osc;
      });
    } catch {
      // Safe fallback
    }
  }

  private updateProximityChordFrequencies(): void {
    try {
      if (!this.ctx || this.proxOscs.length === 0) return;
      const now = this.ctx.currentTime;
      const ratios = [1.0, 1.5, 2.0, 2.5];
      this.proxOscs.forEach((osc, i) => {
        osc.frequency.setTargetAtTime(this.bgmRootHz * ratios[i], now, 0.25);
      });
    } catch {
      // Ignore
    }
  }

  private syncGains(): void {
    try {
      if (!this.ctx || !this.masterGain || !this.bgmBus || !this.sfxBus || !this.ambientBus) return;
      const now = this.ctx.currentTime;
      const masterTarget = this.muted ? 0.0001 : 0.92;
      this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.04);
      this.bgmBus.gain.setTargetAtTime(this.bgmVolume * 0.42, now, 0.05);
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume * 0.82, now, 0.05);
      this.ambientBus.gain.setTargetAtTime(
        this.ambientEnabled ? this.ambientVolume * 0.34 : 0.0001,
        now,
        0.08
      );
      if (this.rainGain) {
        const rainTarget = this.rainyEnabled ? Math.max(0.18, this.ambientVolume) * 0.24 : 0.0001;
        this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.16);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Called every frame from simulation loop:
   * - Schedules calm ambient Lo-Fi chord loop
   * - Modulates proximity crystalline pad/bell volume within 30°
   * - Modulates wooden desk friction sound on fast camera orbit
   * - Schedules subtle fireplace crackles, raindrop patters, and antique clock ticks
   */
  public updateFrame(dt: number, angleDiffDeg: number, cameraAngularSpeedDeg: number, playing: boolean): void {
    try {
      if (!this.unlocked || this.muted || this.hiddenPaused || !this.ctx || this.ctx.state !== 'running') {
        return;
      }
      const safeDt = Math.min(0.05, Math.max(0, dt));
      const now = this.ctx.currentTime;

      // 1. Calm Ambient Lo-Fi Chord Loop
      this.bgmBeatTimer -= safeDt;
      if (this.bgmBeatTimer <= 0) {
        this.bgmBeatTimer = this.bgmStepDuration;
        this.triggerLofiChordStep(this.bgmChordStep);
        this.bgmChordStep = (this.bgmChordStep + 1) % 4;
      }

      // 2. Dynamic Proximity Bell/Pad Swell (0..30 deg)
      if (this.proxGain) {
        const proximity = playing ? Math.max(0, Math.min(1, 1 - angleDiffDeg / 30)) : 0;
        const curved = proximity * proximity; // Smooth musical swell
        this.proxGain.gain.setTargetAtTime(0.0001 + curved * 0.48, now, 0.12);
      }

      // 3. Camera Fast-Rotation Dry Wood Friction / Air Brush
      if (this.frictionGain && this.frictionFilter) {
        const speedNorm = Math.max(0, Math.min(1, (cameraAngularSpeedDeg - 35) / 180));
        const targetFric = speedNorm * 0.11;
        this.frictionGain.gain.setTargetAtTime(0.0001 + targetFric, now, 0.05);
        this.frictionFilter.frequency.setTargetAtTime(520 + speedNorm * 680, now, 0.06);
      }

      // 4. Subtle Fireplace Crackle & Antique Clock Tick
      if (this.ambientEnabled && this.ambientVolume > 0.01) {
        this.clockTimer += safeDt;
        if (this.clockTimer >= 1.0) {
          this.clockTimer -= 1.0;
          this.clockTickFlip = !this.clockTickFlip;
          this.triggerClockTick(this.clockTickFlip);
        }
        this.nextCrackleTimer -= safeDt;
        if (this.nextCrackleTimer <= 0) {
          this.nextCrackleTimer = 0.28 + Math.random() * 1.1;
          this.triggerFireCrackle();
        }
      }

      // 5. Gentle Raindrop Window Patters when Rainy Day is enabled
      if (this.rainyEnabled) {
        this.nextRainDropTimer -= safeDt;
        if (this.nextRainDropTimer <= 0) {
          this.nextRainDropTimer = 0.18 + Math.random() * 0.52;
          this.triggerRainPatter();
        }
      }
    } catch {
      // Never propagate audio errors
    }
  }

  /** Plays a single calm Lo-Fi ambient chord with smooth fade-in/out (zero loop click) */
  private triggerLofiChordStep(step: number): void {
    try {
      if (!this.ctx || !this.bgmBus || this.bgmVolume <= 0.01) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const root = this.bgmRootHz;

      // 4-bar Lo-Fi warm progression (Imaj7 -> vi7 -> IVmaj7 -> V6)
      const progressions: number[][] = [
        [1.0, 1.25, 1.5, 1.875],      // Imaj7
        [0.833, 1.0, 1.25, 1.5],      // vi7
        [0.667, 0.833, 1.0, 1.25],    // IVmaj7
        [0.75, 0.9375, 1.125, 1.333], // V6/9
      ];
      const chord = progressions[step % progressions.length];

      chord.forEach((ratio, i) => {
        if (this.activeVoices >= this.maxVoices) return;
        this.activeVoices++;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        const freq = root * ratio * (i === 0 ? 0.5 : 1.0);
        osc.frequency.setValueAtTime(freq, now);

        const start = now + i * 0.045; // Gentle strummed warmth
        const peak = i === 0 ? 0.14 : 0.085;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.35);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + this.bgmStepDuration + 0.55);

        osc.connect(gain);
        gain.connect(this.bgmBus!);
        osc.onended = () => {
          this.activeVoices = Math.max(0, this.activeVoices - 1);
        };
        osc.start(start);
        osc.stop(start + this.bgmStepDuration + 0.65);
      });
    } catch {
      // Ignore
    }
  }

  /** Play a short preview motif for Sound Test in Collection */
  public playSoundTestPreview(rootHz: number): void {
    try {
      this.unlock();
      this.setStageBgmRoot(rootHz);
      this.bgmChordStep = 0;
      this.bgmBeatTimer = this.bgmStepDuration;
      this.triggerLofiChordStep(0);
      this.playSfx('hint', 0.55);
    } catch {
      // Ignore
    }
  }

  /** Material-specific ASMR sound when tapping desk dummy props */
  public playDummyTap(kind: DummyMaterialKind): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const now = ctx.currentTime;

      if (kind === 'ceramic') {
        // Crisp resonant "コツン / チン" ceramic mug/pot tap
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const f = 1480 + Math.random() * 180;
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.94, now + 0.14);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (kind === 'metal') {
        // Delicate brass "チリン" metallic ring
        [2150, 3240].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq + Math.random() * 60, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(idx === 0 ? 0.18 : 0.09, now + 0.004);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
          osc.connect(gain);
          gain.connect(this.sfxBus!);
          osc.start(now);
          osc.stop(now + 0.38);
        });
      } else {
        // Warm hollow wooden knock "コツン"
        this.synthWoodClick(0.85, 320, 0.07);
      }
    } catch {
      // Ignore
    }
  }

  public playSfx(name: SfxName, volumeScale = 1.0): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') {
        return;
      }
      switch (name) {
        case 'ui':
          // Soft wooden marimba tap (gentle, never shrill)
          this.synthMarimbaTap(volumeScale, 520 + Math.random() * 40);
          break;
        case 'tick':
          this.synthMarimbaTap(volumeScale * 0.7, 680);
          break;
        case 'reset':
          this.synthMarimbaTap(volumeScale * 0.85, 392);
          this.synthMarimbaTap(volumeScale * 0.65, 330, 0.06);
          break;
        case 'land':
          this.synthWoodClick(volumeScale * 0.8, 260, 0.065);
          break;
        case 'snap':
        case 'woodSnap':
          // Precision mechanical ASMR "カチャッ" lock click
          this.synthPrecisionClick(volumeScale);
          break;
        case 'woodLock':
          this.synthPrecisionClick(volumeScale * 1.15);
          break;
        case 'clear':
          // Crystal chime & harp arpeggio immediately after click
          this.synthCrystalHarpClear(volumeScale);
          break;
        case 'hint':
          // Distant mystical bell / wind-chime
          this.synthDistantBellHint(volumeScale);
          break;
        case 'stamp':
          // Soft leather notebook rubber stamp thud
          this.synthWoodClick(volumeScale * 0.9, 175, 0.09);
          break;
        case 'bonusStar':
          this.synthBonusStarChime(volumeScale);
          break;
        case 'endingFanfare':
          this.synthEndingCelebrationMelody(volumeScale);
          break;
      }
    } catch {
      // Ignore
    }
  }

  private synthMarimbaTap(vol: number, freq: number, delaySec = 0): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t0 + 0.09);

    const peak = Math.min(0.32, 0.24 * vol);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + 0.13);
  }

  private synthWoodClick(vol: number, baseFreq: number, dur: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    const jitter = 0.94 + Math.random() * 0.12;
    osc.frequency.setValueAtTime(baseFreq * jitter * 1.75, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * jitter * 0.65, now + dur);

    filter.type = 'bandpass';
    filter.frequency.value = baseFreq * 2.1;
    filter.Q.value = 3.0;

    const peak = Math.min(0.55, 0.42 * vol);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** Crisp 3-layer ASMR precision mechanical puzzle lock ("カチャッ" + brass detent shimmer) */
  private synthPrecisionClick(vol: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Warm wooden seating knock
    this.synthWoodClick(vol * 1.05, 420, 0.048);

    // 2. Crisp brass detent latch 14ms later
    const tLatch = now + 0.014;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2650, tLatch);
    osc.frequency.exponentialRampToValueAtTime(1080, tLatch + 0.03);
    gain.gain.setValueAtTime(0.0001, tLatch);
    gain.gain.linearRampToValueAtTime(Math.min(0.42, 0.34 * vol), tLatch + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, tLatch + 0.04);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(tLatch);
    osc.stop(tLatch + 0.048);

    // 3. Delicate brass harmonic resonance 24ms later (watch-gear lock feel)
    const tRing = now + 0.024;
    const ringOut = this.shimmerBus ?? this.sfxBus;
    [3320, 4980].forEach((freq, idx) => {
      const rOsc = ctx.createOscillator();
      const rGain = ctx.createGain();
      rOsc.type = 'sine';
      rOsc.frequency.setValueAtTime(freq, tRing);
      const peak = Math.min(0.14, (idx === 0 ? 0.11 : 0.055) * vol);
      rGain.gain.setValueAtTime(0.0001, tRing);
      rGain.gain.linearRampToValueAtTime(peak, tRing + 0.004);
      rGain.gain.exponentialRampToValueAtTime(0.0001, tRing + 0.14);
      rOsc.connect(rGain);
      rGain.connect(ringOut);
      rOsc.start(tRing);
      rOsc.stop(tRing + 0.16);
    });
  }

  /** Lush stereo crystal chime & harp arpeggio on stage clear */
  private synthCrystalHarpClear(vol: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.shimmerBus ?? this.sfxBus;

    // Warm low harp pedal foundation (C4)
    const bassOsc = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bassOsc.type = 'triangle';
    bassOsc.frequency.setValueAtTime(261.63, now);
    bassGain.gain.setValueAtTime(0.0001, now);
    bassGain.gain.linearRampToValueAtTime(Math.min(0.18, 0.15 * vol), now + 0.035);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);
    bassOsc.connect(bassGain);
    bassGain.connect(dest);
    bassOsc.start(now);
    bassOsc.stop(now + 1.7);

    // Rising stereo-spread Cmaj9 crystal harp arpeggio
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51, 1567.98];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.062;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const sparkle = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, t0);
      sparkle.type = 'sine';
      sparkle.frequency.setValueAtTime(freq * 3, t0);

      const ovGain = ctx.createGain();
      ovGain.gain.value = 0.16;
      const spGain = ctx.createGain();
      spGain.gain.value = 0.055;
      overtone.connect(ovGain);
      sparkle.connect(spGain);
      ovGain.connect(gain);
      spGain.connect(gain);
      osc.connect(gain);

      const peak = Math.min(0.24, (0.21 - idx * 0.014) * vol);
      const decay = 1.25 + idx * 0.09;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

      if (typeof ctx.createStereoPanner === 'function') {
        const pan = ctx.createStereoPanner();
        pan.pan.value = -0.36 + (idx / (notes.length - 1)) * 0.72;
        gain.connect(pan);
        pan.connect(dest);
      } else {
        gain.connect(dest);
      }

      osc.start(t0);
      overtone.start(t0);
      sparkle.start(t0);
      osc.stop(t0 + decay + 0.05);
      overtone.stop(t0 + decay + 0.05);
      sparkle.stop(t0 + decay + 0.05);
    });
  }

  /** Distant mystical bell chime for Hint */
  private synthDistantBellHint(vol: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.shimmerBus ?? this.sfxBus;
    const freqs = [1174.66, 1567.98, 2093.0];
    freqs.forEach((f, i) => {
      const t0 = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      const peak = Math.min(0.18, 0.14 * vol);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.05);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 1.1);
    });
  }

  private synthBonusStarChime(vol: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.shimmerBus ?? this.sfxBus;
    [880, 1108.73, 1318.51, 1760].forEach((f, i) => {
      const t0 = now + i * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.18 * vol, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.75);
    });
  }

  /** Special celebration melody linking all stage scale degrees on All-Clear Ending */
  private synthEndingCelebrationMelody(vol: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.shimmerBus ?? this.sfxBus;
    const melody = [
      523.25, 587.33, 659.25, 783.99, 880.0,
      987.77, 1046.5, 1318.51, 1567.98,
    ];
    melody.forEach((f, i) => {
      const t0 = now + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      const isLast = i === melody.length - 1;
      const dur = isLast ? 2.4 : 0.92;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime((isLast ? 0.26 : 0.19) * vol, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    });
  }

  private triggerClockTick(high: boolean): void {
    if (!this.ctx || !this.ambientBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(high ? 980 : 790, now);
    osc.frequency.exponentialRampToValueAtTime(high ? 270 : 210, now + 0.024);
    filter.type = 'bandpass';
    filter.frequency.value = high ? 1240 : 960;
    filter.Q.value = 2.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.068, now + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.034);

    osc.connect(filter);
    filter.connect(gain);
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = 0.24; // Antique clock softly to the right
      gain.connect(pan);
      pan.connect(this.ambientBus);
    } else {
      gain.connect(this.ambientBus);
    }
    osc.start(now);
    osc.stop(now + 0.04);
  }

  private triggerFireCrackle(): void {
    if (!this.ctx || !this.ambientBus || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1650 + Math.random() * 2000;
    bp.Q.value = 2.8;
    const gain = ctx.createGain();
    const peak = 0.036 + Math.random() * 0.072;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.034);
    src.connect(bp);
    bp.connect(gain);
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = -0.5 + Math.random() * 0.35; // Warm hearth crackles on the left
      gain.connect(pan);
      pan.connect(this.ambientBus);
    } else {
      gain.connect(this.ambientBus);
    }
    src.start(now, Math.random() * 1.4, 0.06);
  }

  private triggerRainPatter(): void {
    if (!this.ctx || !this.bgmFilter || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 1800;
    bp.Q.value = 3.2;
    const gain = ctx.createGain();
    const vol = Math.max(0.18, this.ambientVolume);
    const peak = (0.015 + Math.random() * 0.028) * vol;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    src.connect(bp);
    bp.connect(gain);
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = -0.6 + Math.random() * 1.2;
      gain.connect(pan);
      pan.connect(this.bgmFilter);
    } else {
      gain.connect(this.bgmFilter);
    }
    src.start(now, Math.random() * 1.2, 0.055);
  }

  /** Desk lamp mechanical brass toggle switch */
  public playLampSwitch(isOn: boolean): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isOn ? 1850 : 1320, now);
      osc.frequency.exponentialRampToValueAtTime(isOn ? 920 : 640, now + 0.032);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.048);
      this.synthWoodClick(0.55, isOn ? 460 : 340, 0.035);
    } catch {
      // Ignore
    }
  }

  /** Small wooden drawer slide + soft stop knock */
  public playDrawerSlide(opening: boolean): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || !this.noiseBuffer || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(opening ? 320 : 420, now);
      bp.frequency.linearRampToValueAtTime(opening ? 480 : 260, now + 0.28);
      bp.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now, Math.random() * 0.6, 0.34);

      if (!opening) {
        // Soft wooden thud when closing
        if (this.drawerThudTimer !== null) {
          window.clearTimeout(this.drawerThudTimer);
        }
        this.drawerThudTimer = window.setTimeout(() => {
          this.drawerThudTimer = null;
          if (!this.muted && !this.hiddenPaused && this.unlocked && this.ctx?.state === 'running') {
            this.synthWoodClick(0.75, 210, 0.07);
          }
        }, 210);
      }
    } catch {
      // Ignore
    }
  }

  /** Antique book cover / parchment page turn */
  public playBookFlip(opening: boolean): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || !this.noiseBuffer || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(opening ? 1450 : 980, now);
      hp.frequency.exponentialRampToValueAtTime(opening ? 2400 : 520, now + 0.22);
      hp.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      src.connect(hp);
      hp.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now, Math.random() * 0.8, 0.28);
      if (!opening) {
        this.synthWoodClick(0.55, 220, 0.06);
      }
    } catch {
      // Ignore
    }
  }

  /** Hourglass flip glass clink + gentle sand trickle */
  public playHourglassFlip(): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      // Delicate glass ping
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2480, now);
      osc.frequency.exponentialRampToValueAtTime(2320, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.12, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.2);

      // Soft falling sand hiss
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'highpass';
        bp.frequency.value = 2800;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now + 0.08);
        ng.gain.linearRampToValueAtTime(0.065, now + 0.22);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(this.sfxBus);
        src.start(now + 0.08, 0, 1.35);
      }
    } catch {
      // Ignore
    }
  }

  /** Gentle 5-second antique music box lullaby arpeggio */
  public playMusicBoxMelody(): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const dest = this.shimmerBus ?? this.sfxBus;
      // Soft wind-up click
      this.synthWoodClick(0.5, 680, 0.03);
      // Warm celesta/music-box notes (Fmaj7 / Dm9 waltz)
      const notes = [
        1046.5, 1318.5, 1568.0, 1396.9, 1318.5, 1174.7,
        880.0, 1046.5, 1318.5, 1174.7, 1046.5, 987.8,
        1046.5, 1568.0, 1760.0, 1568.0,
      ];
      notes.forEach((freq, i) => {
        const t0 = now + 0.09 + i * 0.27;
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        over.type = 'triangle';
        over.frequency.setValueAtTime(freq * 2.0, t0);
        const og = ctx.createGain();
        og.gain.value = 0.14;
        over.connect(og);
        og.connect(gain);
        osc.connect(gain);

        const peak = 0.14;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);
        gain.connect(dest);
        osc.start(t0);
        over.start(t0);
        osc.stop(t0 + 0.9);
        over.stop(t0 + 0.9);
      });
    } catch {
      // Ignore
    }
  }

  /** Soft bump ("ゴトッ") when a movable prop starts moving or collides */
  public playPropBump(kind: DummyMaterialKind, intensity = 0.7): void {
    try {
      if (this.muted || !this.unlocked || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
      const clamped = Math.min(1.0, Math.max(0.2, intensity));
      if (kind === 'metal') {
        this.synthWoodClick(clamped * 0.75, 520, 0.055);
      } else if (kind === 'ceramic') {
        this.synthWoodClick(clamped * 0.75, 420, 0.055);
      } else {
        this.synthWoodClick(clamped * 0.95, 195, 0.075);
      }
    } catch {
      // Ignore
    }
  }

  /** Real-time desk sliding friction ("スーッ") modulated by drag speed */
  public updatePropDragFriction(speedWorldPerSec: number, dragging: boolean): void {
    try {
      if (!this.ctx || !this.propFrictionGain || !this.propFrictionFilter) return;
      const now = this.ctx.currentTime;
      if (!dragging || this.muted || !this.unlocked || this.ctx.state !== 'running' || speedWorldPerSec < 0.05) {
        this.propFrictionGain.gain.setTargetAtTime(0.0001, now, 0.04);
        return;
      }
      const norm = Math.min(1, speedWorldPerSec / 3.2);
      const targetGain = 0.0001 + norm * 0.24;
      const targetFreq = 260 + norm * 520;
      this.propFrictionGain.gain.setTargetAtTime(targetGain, now, 0.03);
      this.propFrictionFilter.frequency.setTargetAtTime(targetFreq, now, 0.04);
    } catch {
      // Ignore
    }
  }

  /** Real-time soft wind whoosh modulated by antique globe spin speed */
  public updateGlobeWhoosh(angularSpeedRadPerSec: number): void {
    try {
      if (!this.ctx || !this.globeWhooshGain || !this.globeWhooshFilter) return;
      const now = this.ctx.currentTime;
      const absSpeed = Math.abs(angularSpeedRadPerSec);
      if (this.muted || !this.unlocked || this.ctx.state !== 'running' || absSpeed < 0.35) {
        this.globeWhooshGain.gain.setTargetAtTime(0.0001, now, 0.06);
        return;
      }
      const norm = Math.min(1, (absSpeed - 0.35) / 10.0);
      const targetGain = 0.0001 + norm * 0.16;
      const targetFreq = 360 + norm * 780;
      this.globeWhooshGain.gain.setTargetAtTime(targetGain, now, 0.05);
      this.globeWhooshFilter.frequency.setTargetAtTime(targetFreq, now, 0.06);
    } catch {
      // Ignore
    }
  }

  public dispose(): void {
    try {
      if (this.drawerThudTimer !== null) {
        window.clearTimeout(this.drawerThudTimer);
        this.drawerThudTimer = null;
      }
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
      window.removeEventListener('pagehide', this.onPageHideBound);
      window.removeEventListener('pageshow', this.onVisibilityChangeBound);
      this.fireSource?.stop();
      this.fireLfo?.stop();
      this.rainSource?.stop();
      this.frictionSource?.stop();
      this.propFrictionSource?.stop();
      this.globeWhooshSource?.stop();
      this.proxOscs.forEach((o) => {
        try {
          o.stop();
        } catch {
          // Ignore
        }
      });
      this.proxOscs = [];
      if (this.ctx) {
        void this.ctx.close().catch(() => {});
        this.ctx = null;
      }
    } catch {
      // Ignore
    }
  }
}
