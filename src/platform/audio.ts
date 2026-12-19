export type AudioLifecycleState = AudioContextState | 'interrupted' | 'uninitialized';

export interface AudioStatus {
  state: AudioLifecycleState;
  unlocked: boolean;
  muted: boolean;
  bgmPlaying: boolean;
  audioSessionType: string;
  sampleRate: number | null;
  lastEvent: string;
}

type AudioListener = (status: AudioStatus) => void;

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type?: string;
  };
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const BGM_NOTES_HZ = [
  523.25, // C5
  659.25, // E5
  783.99, // G5
  659.25, // E5
  587.33, // D5
  698.46, // F5
  880.0, // A5
  783.99, // G5
];

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private listeners = new Set<AudioListener>();
  private lifecycleBound = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmPausedByVisibility = false;

  private status: AudioStatus = {
    state: 'uninitialized',
    unlocked: false,
    muted: false,
    bgmPlaying: false,
    audioSessionType: 'unsupported',
    sampleRate: null,
    lastEvent: '尚未初始化',
  };

  getStatus(): AudioStatus {
    return this.status;
  }

  subscribe(listener: AudioListener): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<AudioStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const listener of this.listeners) {
      listener(this.status);
    }
  }

  private configureAudioSession(): string {
    if (typeof navigator === 'undefined') return 'unsupported';
    const nav = navigator as NavigatorWithAudioSession;
    if (!nav.audioSession) return 'unsupported';
    try {
      nav.audioSession.type = 'ambient';
      return nav.audioSession.type || 'ambient';
    } catch {
      return 'readonly';
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const audioSessionType = this.configureAudioSession();
    const AudioCtor = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioCtor) {
      this.emit({
        audioSessionType,
        lastEvent: '当前浏览器不支持 Web Audio',
      });
      return null;
    }

    const ctx = new AudioCtor();
    const masterGain = ctx.createGain();
    masterGain.gain.value = this.status.muted ? 0 : 0.7;
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;

    ctx.addEventListener('statechange', () => {
      const currentState = ctx.state as AudioLifecycleState;
      this.emit({
        state: currentState,
        unlocked: currentState === 'running',
        sampleRate: ctx.sampleRate,
        lastEvent: `statechange -> ${currentState}`,
      });
    });

    this.emit({
      state: ctx.state as AudioLifecycleState,
      unlocked: ctx.state === 'running',
      audioSessionType,
      sampleRate: ctx.sampleRate,
      lastEvent: '已创建 AudioContext',
    });

    return ctx;
  }

  bindLifecycleListeners(): void {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;

    const audioSessionType = this.configureAudioSession();
    this.emit({ audioSessionType });

    const handlePointerUnlock = () => {
      void this.unlock('pointerdown');
    };

    window.addEventListener('pointerdown', handlePointerUnlock, {
      capture: true,
      passive: true,
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (this.status.bgmPlaying) {
          this.stopBgmTimer();
          this.bgmPausedByVisibility = true;
        }
        this.emit({
          state: (this.ctx?.state as AudioLifecycleState) ?? 'uninitialized',
          lastEvent: '切入后台 (hidden)',
        });
      } else if (document.visibilityState === 'visible') {
        void this.resumeFromLifecycle('visibilitychange').then(() => {
          if (this.bgmPausedByVisibility && this.status.bgmPlaying) {
            this.bgmPausedByVisibility = false;
            this.startBgmTimer();
          }
        });
      }
    });
  }

  async unlock(reason = 'manual'): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const currentState = ctx.state as AudioLifecycleState;
    if (currentState === 'suspended' || currentState === 'interrupted') {
      try {
        await ctx.resume();
      } catch {
        this.emit({
          state: ctx.state as AudioLifecycleState,
          lastEvent: `resume 失败 (${reason})`,
        });
        return false;
      }
    }

    // Play a 1-sample silent buffer on first unlock to wake iOS Safari / Standalone audio output.
    if (!this.status.unlocked && ctx.state === 'running') {
      try {
        const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore harmless WebKit edge cases.
      }
    }

    const running = ctx.state === 'running';
    this.emit({
      state: ctx.state as AudioLifecycleState,
      unlocked: running,
      sampleRate: ctx.sampleRate,
      lastEvent: running ? `已解锁 (${reason})` : `待解锁: ${ctx.state} (${reason})`,
    });
    return running;
  }

  async resumeFromLifecycle(reason: string): Promise<void> {
    if (!this.ctx) return;
    const state = this.ctx.state as AudioLifecycleState;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        await this.ctx.resume();
        this.emit({
          state: this.ctx.state as AudioLifecycleState,
          unlocked: this.ctx.state === 'running',
          lastEvent: `切回恢复 (${reason})`,
        });
      } catch {
        this.emit({
          state: this.ctx.state as AudioLifecycleState,
          unlocked: false,
          lastEvent: `待下次触摸恢复 (${reason})`,
        });
      }
    }
  }

  setMuted(muted: boolean): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.015);
    }
    this.emit({
      muted,
      lastEvent: muted ? '已静音' : '已取消静音',
    });
  }

  toggleMuted(): void {
    this.setMuted(!this.status.muted);
  }

  pauseAllForOverlay(): void {
    if (this.status.bgmPlaying) {
      this.stopBgmTimer();
      this.bgmPausedByVisibility = true;
    }
  }

  resumeAfterOverlay(): void {
    if (this.bgmPausedByVisibility && this.status.bgmPlaying) {
      this.bgmPausedByVisibility = false;
      this.startBgmTimer();
    }
  }

  private withReadyContext(fn: (ctx: AudioContext, dest: GainNode) => void): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state !== 'running') {
      void this.unlock('sfx').then((ok) => {
        if (ok && this.ctx && this.masterGain) {
          fn(this.ctx, this.masterGain);
        }
      });
      return;
    }
    fn(ctx, this.masterGain);
  }

  /** Warm bouncy mushroom bumper pop. */
  playBumperPop(): void {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.17);
    });
  }

  /** Crisp wooden pinball flipper snap. */
  playFlipperClick(): void {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.065);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.35, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  /** Sparkling twin star-coin chime. */
  playCoinChime(): void {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime;
      const notes = [1046.5, 1318.5]; // C6, E6
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.22, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    });
  }

  /** Dreamy heart-capture arpeggio. */
  playCaptureHeart(): void {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime;
      const arp = [523.25, 659.25, 783.99, 987.77, 1046.5];
      arp.forEach((freq, idx) => {
        const start = now + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.18, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    });
  }

  /** Soft bouncy monster hit thump (brighter pitch on high-speed critical hits). */
  playEnemyHit(strong = false): void {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = strong ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(strong ? 480 : 320, now);
      osc.frequency.exponentialRampToValueAtTime(strong ? 860 : 540, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.13);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(strong ? 0.3 : 0.24, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.15);
    });
  }

  /** Springy plunger release twang. */
  playPlungerLaunch(): void {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.11);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.15);
    });
  }

  /** Gentle descending cue when ball drains. */
  playDrainDrop(): void {
    this.withReadyContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.22);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.25);
    });
  }

  private playSoftBgmNote(freq: number): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  private startBgmTimer(): void {
    if (this.bgmTimer !== null || typeof window === 'undefined') return;
    const firstNote = BGM_NOTES_HZ[this.bgmStep % BGM_NOTES_HZ.length];
    if (firstNote !== undefined) {
      this.playSoftBgmNote(firstNote);
    }
    this.bgmStep += 1;
    this.bgmTimer = window.setInterval(() => {
      const note = BGM_NOTES_HZ[this.bgmStep % BGM_NOTES_HZ.length];
      if (note !== undefined) {
        this.playSoftBgmNote(note);
      }
      this.bgmStep += 1;
    }, 420);
  }

  private stopBgmTimer(): void {
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  async togglePreviewBgm(): Promise<void> {
    if (this.status.bgmPlaying) {
      this.stopBgmTimer();
      this.bgmPausedByVisibility = false;
      this.emit({ bgmPlaying: false, lastEvent: '停止测试 BGM' });
      return;
    }

    const ok = await this.unlock('bgm');
    if (!ok) return;
    this.bgmPausedByVisibility = false;
    this.emit({ bgmPlaying: true, lastEvent: '播放测试 BGM' });
    this.startBgmTimer();
  }
}

export const audioEngine = new AudioEngine();
