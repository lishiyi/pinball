import {
  type BgmIntensity,
  type BgmPercHit,
  type BgmSourceMode,
  type BgmTheme,
  type BgmTrackSpec,
  type BgmVoiceTimbre,
  DUNGEON_BGM_TRACKS,
  getBgmThemeForTable,
  getBgmTrackSpec,
  getBusFilterCutoffHz,
  getEffectiveStepDurationSec,
} from './bgmTracks';

export {
  type BgmIntensity,
  type BgmPercHit,
  type BgmSourceMode,
  type BgmTheme,
  type BgmTrackSpec,
  type BgmVoiceTimbre,
  DUNGEON_BGM_TRACKS,
  getBgmThemeForTable,
  getBgmTrackSpec,
};

export type AudioLifecycleState = AudioContextState | 'interrupted' | 'uninitialized';

export interface BgmContext {
  tableNumber: 1 | 2 | 3;
  intensity: BgmIntensity;
}

export interface AudioStatus {
  state: AudioLifecycleState;
  unlocked: boolean;
  muted: boolean;
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  bgmPlaying: boolean;
  bgmTheme: BgmTheme;
  bgmIntensity: BgmIntensity;
  bgmSourceMode: BgmSourceMode;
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

const AUDIO_PREFS_STORAGE_KEY = 'pokopinball:audio_prefs';
/** Lightweight timer cadence for Web Audio lookahead scheduling (40-50ms). */
const BGM_SCHEDULER_HEARTBEAT_MS = 45;
/** Future Web Audio clock window queued on each heartbeat (120ms). */
const BGM_SCHEDULE_AHEAD_SEC = 0.12;
/** Keep BGM bus noticeably below SFX bus (1.0) so impacts and skills stay crisp. */
const BGM_BUS_GAIN = 0.46;

interface StoredAudioPrefs {
  muted?: boolean;
  bgmEnabled?: boolean;
  sfxEnabled?: boolean;
}

function loadAudioPrefs(): { muted: boolean; bgmEnabled: boolean; sfxEnabled: boolean } {
  if (typeof window === 'undefined') {
    return { muted: false, bgmEnabled: true, sfxEnabled: true };
  }
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (!raw) return { muted: false, bgmEnabled: true, sfxEnabled: true };
    const parsed = JSON.parse(raw) as StoredAudioPrefs;
    return {
      muted: Boolean(parsed.muted),
      bgmEnabled: parsed.bgmEnabled !== false,
      sfxEnabled: parsed.sfxEnabled !== false,
    };
  } catch {
    return { muted: false, bgmEnabled: true, sfxEnabled: true };
  }
}

function saveAudioPrefs(prefs: { muted: boolean; bgmEnabled: boolean; sfxEnabled: boolean }): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore private-browsing / quota errors.
  }
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  // Deterministic LCG white noise for crisp hi-hat / rimshot transients
  let seed = 0x51a7c3d1;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    channel[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private listeners = new Set<AudioListener>();
  private lifecycleBound = false;
  private bgmSchedulerTimer: number | null = null;
  private bgmStep = 0;
  private bgmNextNoteTime = 0;
  private bgmPausedByVisibility = false;
  private battleBgmWanted = false;
  private manualPreviewActive = false;
  private lastSpinnerTickTime = -1;

  private status: AudioStatus;

  constructor() {
    const prefs = loadAudioPrefs();
    this.status = {
      state: 'uninitialized',
      unlocked: false,
      muted: prefs.muted,
      bgmEnabled: prefs.bgmEnabled,
      sfxEnabled: prefs.sfxEnabled,
      bgmPlaying: false,
      bgmTheme: 'table1',
      bgmIntensity: 'normal',
      bgmSourceMode: 'procedural',
      audioSessionType: 'unsupported',
      sampleRate: null,
      lastEvent: '尚未初始化',
    };
  }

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

  private syncGainNodes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.status.muted ? 0 : 0.75, now, 0.015);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.status.sfxEnabled ? 1.0 : 0, now, 0.015);
    }
    if (this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(this.status.bgmEnabled ? BGM_BUS_GAIN : 0, now, 0.025);
    }
  }

  private syncBgmFilter(): void {
    if (!this.ctx || !this.bgmFilter) return;
    const track = getBgmTrackSpec(this.status.bgmTheme);
    const cutoff = getBusFilterCutoffHz(track, this.status.bgmIntensity);
    const q =
      this.status.bgmIntensity === 'multiball'
        ? 1.15
        : this.status.bgmIntensity === 'boss'
          ? 1.05
          : 0.75;
    const now = this.ctx.currentTime;
    this.bgmFilter.frequency.setTargetAtTime(cutoff, now, 0.12);
    this.bgmFilter.Q.setTargetAtTime(q, now, 0.12);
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
    masterGain.gain.value = this.status.muted ? 0 : 0.75;
    masterGain.connect(ctx.destination);

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = this.status.sfxEnabled ? 1.0 : 0;
    sfxGain.connect(masterGain);

    const bgmGain = ctx.createGain();
    bgmGain.gain.value = this.status.bgmEnabled ? BGM_BUS_GAIN : 0;
    bgmGain.connect(masterGain);

    const bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass';
    const initialTrack = getBgmTrackSpec(this.status.bgmTheme);
    bgmFilter.frequency.value = getBusFilterCutoffHz(initialTrack, this.status.bgmIntensity);
    bgmFilter.Q.value = 0.75;
    bgmFilter.connect(bgmGain);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.sfxGain = sfxGain;
    this.bgmGain = bgmGain;
    this.bgmFilter = bgmFilter;
    this.noiseBuffer = createNoiseBuffer(ctx);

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
          this.stopBgmScheduler();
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
            this.startBgmScheduler(false);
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

    // If battle BGM was requested before first user gesture unlocked audio, start it now.
    if (
      running &&
      this.battleBgmWanted &&
      this.status.bgmEnabled &&
      !this.status.muted &&
      !this.status.bgmPlaying
    ) {
      this.bgmPausedByVisibility = false;
      this.syncBgmFilter();
      this.emit({
        bgmPlaying: true,
        lastEvent: `自动播放 ${getBgmTrackSpec(this.status.bgmTheme).name} BGM`,
      });
      this.startBgmScheduler(false);
    }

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
        return;
      }
    }

    if (this.ctx.state === 'running') {
      if (
        this.bgmPausedByVisibility &&
        this.status.bgmPlaying &&
        !this.status.muted &&
        this.status.bgmEnabled
      ) {
        this.bgmPausedByVisibility = false;
        this.syncBgmFilter();
        this.startBgmScheduler(false);
      } else if (
        this.battleBgmWanted &&
        this.status.bgmEnabled &&
        !this.status.muted &&
        !this.status.bgmPlaying
      ) {
        this.bgmPausedByVisibility = false;
        this.syncBgmFilter();
        this.emit({
          bgmPlaying: true,
          lastEvent: `恢复播放 ${getBgmTrackSpec(this.status.bgmTheme).name} BGM`,
        });
        this.startBgmScheduler(false);
      }
    }
  }

  setMuted(muted: boolean): void {
    saveAudioPrefs({
      muted,
      bgmEnabled: this.status.bgmEnabled,
      sfxEnabled: this.status.sfxEnabled,
    });
    if (muted) {
      this.manualPreviewActive = false;
      this.bgmPausedByVisibility = false;
      this.stopBgmScheduler();
      this.emit({
        muted: true,
        bgmPlaying: false,
        lastEvent: '已静音',
      });
      this.syncGainNodes();
      return;
    }

    this.emit({
      muted: false,
      lastEvent: '已取消静音',
    });
    this.syncGainNodes();
    if (this.battleBgmWanted && this.status.bgmEnabled && this.status.unlocked) {
      if (!this.status.bgmPlaying) {
        this.syncBgmFilter();
        this.emit({ bgmPlaying: true });
        this.startBgmScheduler(false);
      }
    }
  }

  toggleMuted(): void {
    this.setMuted(!this.status.muted);
  }

  setBgmEnabled(enabled: boolean): void {
    saveAudioPrefs({
      muted: this.status.muted,
      bgmEnabled: enabled,
      sfxEnabled: this.status.sfxEnabled,
    });
    this.emit({
      bgmEnabled: enabled,
      lastEvent: enabled ? 'BGM 已开启' : 'BGM 已关闭',
    });
    this.syncGainNodes();
    if (!enabled) {
      this.manualPreviewActive = false;
      this.stopBgmScheduler();
      if (this.status.bgmPlaying) {
        this.emit({ bgmPlaying: false });
      }
    } else if (this.battleBgmWanted && !this.status.muted && this.status.unlocked) {
      this.syncBgmFilter();
      this.emit({ bgmPlaying: true });
      this.startBgmScheduler(false);
    }
  }

  setSfxEnabled(enabled: boolean): void {
    saveAudioPrefs({
      muted: this.status.muted,
      bgmEnabled: this.status.bgmEnabled,
      sfxEnabled: enabled,
    });
    this.emit({
      sfxEnabled: enabled,
      lastEvent: enabled ? '音效已开启' : '音效已关闭',
    });
    this.syncGainNodes();
  }

  /**
   * Extension point for switching between built-in procedural synthesis and future external audio files.
   */
  setBgmSourceMode(mode: BgmSourceMode): void {
    if (this.status.bgmSourceMode === mode) return;
    this.emit({
      bgmSourceMode: mode,
      lastEvent: mode === 'procedural' ? 'BGM 音源：程序化四声部' : 'BGM 音源：外部音轨',
    });
  }

  setBgmTheme(theme: BgmTheme): void {
    const changed = this.status.bgmTheme !== theme;
    this.emit({
      bgmTheme: theme,
      lastEvent: `切换 BGM：${getBgmTrackSpec(theme).name}`,
    });
    if (changed) {
      this.syncBgmFilter();
      if (this.status.bgmPlaying) {
        this.stopBgmScheduler();
        this.startBgmScheduler(true);
      }
    }
  }

  /**
   * Updates active table theme and combat intensity seamlessly.
   * Intensity transitions (`normal` / `boss` / `multiball`) smoothly adjust tempo,
   * filter brightness, and voice layers without interrupting the current bar.
   */
  setBgmContext(context: BgmContext): void {
    const theme = getBgmThemeForTable(context.tableNumber);
    const themeChanged = this.status.bgmTheme !== theme;
    const intensityChanged = this.status.bgmIntensity !== context.intensity;
    if (!themeChanged && !intensityChanged) return;

    this.emit({
      bgmTheme: theme,
      bgmIntensity: context.intensity,
      lastEvent: themeChanged
        ? `切换 BGM：${getBgmTrackSpec(theme).name} (${context.intensity})`
        : `BGM 强度 -> ${context.intensity}`,
    });
    this.syncBgmFilter();

    if (themeChanged && this.status.bgmPlaying) {
      this.stopBgmScheduler();
      this.startBgmScheduler(true);
    }
  }

  /**
   * Synchronizes automatic per-table dungeon BGM with battle play/pause state.
   */
  setBattleBgmActive(active: boolean, tableNumber: 1 | 2 | 3, intensity?: BgmIntensity): void {
    const theme = getBgmThemeForTable(tableNumber);
    this.battleBgmWanted = active;

    if (active) {
      this.manualPreviewActive = false;
      const themeChanged = this.status.bgmTheme !== theme;
      const nextIntensity = intensity ?? this.status.bgmIntensity;
      const intensityChanged = this.status.bgmIntensity !== nextIntensity;

      if (themeChanged || intensityChanged) {
        this.emit({ bgmTheme: theme, bgmIntensity: nextIntensity });
        this.syncBgmFilter();
      }
      if (!this.status.bgmEnabled || this.status.muted) {
        return;
      }
      if (this.status.unlocked && this.ctx?.state === 'running') {
        this.bgmPausedByVisibility = false;
        if (!this.status.bgmPlaying || themeChanged) {
          this.stopBgmScheduler();
          this.syncBgmFilter();
          this.emit({
            bgmPlaying: true,
            lastEvent: `播放 ${getBgmTrackSpec(theme).name} BGM`,
          });
          this.startBgmScheduler(themeChanged);
        }
      }
      return;
    }

    // Leaving active battle or pausing: stop battle BGM unless user explicitly previewed a track.
    if (!this.manualPreviewActive && this.status.bgmPlaying) {
      this.stopBgmScheduler();
      this.bgmPausedByVisibility = false;
      this.emit({ bgmPlaying: false, lastEvent: '暂停战斗 BGM' });
    }
  }

  pauseAllForOverlay(): void {
    if (this.status.bgmPlaying) {
      this.stopBgmScheduler();
      this.bgmPausedByVisibility = true;
    }
  }

  resumeAfterOverlay(): void {
    if (this.bgmPausedByVisibility && this.status.bgmPlaying) {
      this.bgmPausedByVisibility = false;
      this.syncBgmFilter();
      this.startBgmScheduler(false);
    }
  }

  private withReadySfxContext(fn: (ctx: AudioContext, dest: GainNode) => void): void {
    if (!this.status.sfxEnabled || this.status.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    if (ctx.state !== 'running') {
      void this.unlock('sfx').then((ok) => {
        if (ok && this.ctx && this.sfxGain && this.status.sfxEnabled && !this.status.muted) {
          fn(this.ctx, this.sfxGain);
        }
      });
      return;
    }
    fn(ctx, this.sfxGain);
  }

  /** Warm bouncy mushroom bumper pop. */
  playBumperPop(): void {
    this.withReadySfxContext((ctx, dest) => {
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
    this.withReadySfxContext((ctx, dest) => {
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

  /** Ultra-crisp mechanical spinner flick with >=55ms anti-overlap throttle. */
  playSpinnerTick(): void {
    this.withReadySfxContext((ctx, dest) => {
      const now = ctx.currentTime;
      if (this.lastSpinnerTickTime >= 0 && now - this.lastSpinnerTickTime < 0.055) {
        return;
      }
      this.lastSpinnerTickTime = now;

      // High-frequency metallic triangle flick
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1820, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.024);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.03);

      // Subtle short mechanical noise transient
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3600, now);
        bp.Q.setValueAtTime(2.4, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.08, now + 0.002);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

        src.connect(bp);
        bp.connect(nGain);
        nGain.connect(dest);
        src.start(now);
        src.stop(now + 0.02);
      }
    });
  }

  /** Sparkling twin star-coin chime. */
  playCoinChime(): void {
    this.withReadySfxContext((ctx, dest) => {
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
    this.withReadySfxContext((ctx, dest) => {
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

  /** Shimmering chord sweep for creature ultimate skills. */
  playSkillPulse(): void {
    this.withReadySfxContext((ctx, dest) => {
      const now = ctx.currentTime;
      const chord = [440, 554.37, 659.25, 880];
      chord.forEach((freq, idx) => {
        const start = now + idx * 0.03;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, start + 0.22);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.18, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.34);
      });
    });
  }

  /** Bright triumphant fanfare for Rank Up and Multiball activation. */
  playRankUp(): void {
    this.withReadySfxContext((ctx, dest) => {
      const now = ctx.currentTime;
      const fanfare = [587.33, 739.99, 880.0, 1174.66];
      fanfare.forEach((freq, idx) => {
        const start = now + idx * 0.07;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.22, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.32);
      });
    });
  }

  /** Soft bouncy monster hit thump (brighter pitch on high-speed critical hits). */
  playEnemyHit(strong = false): void {
    this.withReadySfxContext((ctx, dest) => {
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
    this.withReadySfxContext((ctx, dest) => {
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
    this.withReadySfxContext((ctx, dest) => {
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

  /** Tactile low cabinet thump + metallic spring rattle when nudging the table. */
  playTableNudge(): void {
    this.withReadySfxContext((ctx, dest) => {
      const now = ctx.currentTime;
      // 1) Low cabinet thump
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(145, now);
      thump.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      thumpGain.gain.setValueAtTime(0.001, now);
      thumpGain.gain.linearRampToValueAtTime(0.34, now + 0.008);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      thump.connect(thumpGain);
      thumpGain.connect(dest);
      thump.start(now);
      thump.stop(now + 0.17);

      // 2) Short metallic spring shimmer
      const rattle = ctx.createOscillator();
      const rattleGain = ctx.createGain();
      rattle.type = 'sine';
      rattle.frequency.setValueAtTime(420, now + 0.02);
      rattle.frequency.exponentialRampToValueAtTime(260, now + 0.13);
      rattleGain.gain.setValueAtTime(0.001, now + 0.02);
      rattleGain.gain.linearRampToValueAtTime(0.14, now + 0.035);
      rattleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      rattle.connect(rattleGain);
      rattleGain.connect(dest);
      rattle.start(now + 0.02);
      rattle.stop(now + 0.16);
    });
  }

  private scheduleMelodicVoice(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    durationSec: number,
    timbre: BgmVoiceTimbre,
    gainScale = 1,
  ): void {
    const peakGain = timbre.gain * gainScale;
    if (peakGain <= 0.0005 || !Number.isFinite(freq) || freq <= 0) return;

    const attack = Math.min(timbre.attackSec, durationSec * 0.4);
    const totalDur = Math.max(durationSec, attack + 0.04);

    const osc = ctx.createOscillator();
    osc.type = timbre.wave;
    osc.frequency.setValueAtTime(freq, time);
    if (timbre.detuneCents) {
      osc.detune.setValueAtTime(timbre.detuneCents, time);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, time + totalDur);

    if (timbre.wave === 'sawtooth' || timbre.filterCutoffHz < 2200) {
      const voiceFilter = ctx.createBiquadFilter();
      voiceFilter.type = 'lowpass';
      voiceFilter.frequency.setValueAtTime(timbre.filterCutoffHz, time);
      voiceFilter.Q.setValueAtTime(timbre.filterQ ?? 0.9, time);
      osc.connect(voiceFilter);
      voiceFilter.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(dest);
    osc.start(time);
    osc.stop(time + totalDur + 0.02);

    if (timbre.overtoneRatio && timbre.overtoneGain) {
      const overtoneFreq = freq * timbre.overtoneRatio;
      if (overtoneFreq > 20 && overtoneFreq < 12000) {
        const overOsc = ctx.createOscillator();
        const overEnv = ctx.createGain();
        overOsc.type = 'sine';
        overOsc.frequency.setValueAtTime(overtoneFreq, time);

        const overDur = Math.max(0.05, totalDur * 0.78);
        overEnv.gain.setValueAtTime(0.0001, time);
        overEnv.gain.linearRampToValueAtTime(peakGain * timbre.overtoneGain, time + attack);
        overEnv.gain.exponentialRampToValueAtTime(0.0001, time + overDur);

        overOsc.connect(overEnv);
        overEnv.connect(dest);
        overOsc.start(time);
        overOsc.stop(time + overDur + 0.02);
      }
    }
  }

  private scheduleKick(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.085);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(env);
    env.connect(dest);
    osc.start(time);
    osc.stop(time + 0.125);
  }

  private scheduleHat(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6400, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.036);

    src.connect(hp);
    hp.connect(env);
    env.connect(dest);
    src.start(time);
    src.stop(time + 0.045);
  }

  private scheduleRim(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(860, time);
    osc.frequency.exponentialRampToValueAtTime(520, time + 0.028);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.042);

    osc.connect(env);
    env.connect(dest);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  private schedulePercussionStep(
    ctx: AudioContext,
    dest: AudioNode,
    hit: BgmPercHit,
    stepIdx: number,
    time: number,
    baseGain: number,
    intensity: BgmIntensity,
  ): void {
    const elevated = intensity !== 'normal';
    const effectiveHit: BgmPercHit = hit ?? (elevated && stepIdx % 2 === 1 ? 'hat' : null);
    if (!effectiveHit) return;

    if (effectiveHit === 'kick' || effectiveHit === 'kick+hat') {
      const kickLevel = baseGain * (elevated ? 1.55 : 0.92);
      this.scheduleKick(ctx, dest, time, kickLevel);
    }
    if (effectiveHit === 'rim') {
      if (elevated || stepIdx % 4 === 2) {
        const rimLevel = baseGain * (elevated ? 0.78 : 0.45);
        this.scheduleRim(ctx, dest, time, rimLevel);
      }
    }
    if (effectiveHit === 'hat' || effectiveHit === 'kick+hat') {
      if (elevated || stepIdx % 4 === 3) {
        const hatLevel = baseGain * (elevated ? 0.48 : 0.24);
        this.scheduleHat(ctx, dest, time, hatLevel);
      }
    }
  }

  private scheduleBgmStep(
    track: BgmTrackSpec,
    stepIndex: number,
    time: number,
    stepDur: number,
  ): void {
    if (!this.ctx || !this.bgmFilter || !this.bgmGain || this.ctx.state !== 'running') return;
    if (!this.status.bgmEnabled || this.status.muted) return;

    const ctx = this.ctx;
    const dest = this.bgmFilter;
    const intensity = this.status.bgmIntensity;
    const totalSteps = track.leadNotes.length;
    const idx = stepIndex % totalSteps;

    const leadFreq = track.leadNotes[idx];
    const arpFreq = track.arpNotes[idx % track.arpNotes.length];
    const bassFreq = track.bassNotes[idx % track.bassNotes.length];
    const percHit = track.percSteps[idx % track.percSteps.length] ?? null;

    // 1. Lead melody (+ octave shimmer layer during Multiball climax)
    if (leadFreq !== null && leadFreq !== undefined) {
      const leadDur = Math.max(track.leadTimbre.releaseSec, stepDur * 1.18);
      this.scheduleMelodicVoice(ctx, dest, leadFreq, time, leadDur, track.leadTimbre, 1.0);

      if (intensity === 'multiball' && idx % 2 === 0 && leadFreq * 2 < 4200) {
        this.scheduleMelodicVoice(
          ctx,
          dest,
          leadFreq * 2,
          time,
          leadDur * 0.72,
          {
            wave: 'sine',
            filterCutoffHz: 4800,
            attackSec: 0.008,
            releaseSec: 0.14,
            gain: track.leadTimbre.gain * 0.34,
          },
          1.0,
        );
      }
    }

    // 2. Chord arpeggio bed (airy in normal, dense in boss, sparkling high echo in multiball)
    if (arpFreq !== null && arpFreq !== undefined) {
      const playArp = intensity !== 'normal' || idx % 2 === 0 || idx % 4 === 3;
      if (playArp) {
        const arpScale = intensity === 'multiball' ? 1.05 : intensity === 'boss' ? 0.92 : 0.68;
        const arpDur = Math.max(track.arpTimbre.releaseSec, stepDur * 0.92);
        this.scheduleMelodicVoice(ctx, dest, arpFreq, time, arpDur, track.arpTimbre, arpScale);

        if (intensity === 'multiball' && arpFreq * 2 < 4600) {
          this.scheduleMelodicVoice(
            ctx,
            dest,
            arpFreq * 2,
            time + stepDur * 0.5,
            stepDur * 0.55,
            {
              wave: 'sine',
              filterCutoffHz: 5200,
              attackSec: 0.005,
              releaseSec: 0.1,
              gain: track.arpTimbre.gain * 0.45,
            },
            1.0,
          );
        }
      }
    }

    // 3. Bassline foundation (+ driving offbeat pulse in boss / multiball)
    const bassDur = Math.max(track.bassTimbre.releaseSec, stepDur * 1.25);
    if (bassFreq !== null && bassFreq !== undefined) {
      const bassScale = intensity === 'normal' ? 0.92 : 1.15;
      this.scheduleMelodicVoice(ctx, dest, bassFreq, time, bassDur, track.bassTimbre, bassScale);
    } else if (intensity !== 'normal' && idx % 2 === 1) {
      const prevIdx = (idx - 1 + track.bassNotes.length) % track.bassNotes.length;
      const prevBass = track.bassNotes[prevIdx];
      if (prevBass !== null && prevBass !== undefined) {
        this.scheduleMelodicVoice(ctx, dest, prevBass, time, stepDur * 0.8, track.bassTimbre, 0.46);
      }
    }

    // 4. Percussion kit (soft groove in normal, full kit unlocked in boss / multiball)
    this.schedulePercussionStep(ctx, dest, percHit, idx, time, track.percGain, intensity);
  }

  private scheduleBgmWindow(): void {
    if (!this.ctx || !this.bgmFilter || !this.bgmGain || this.ctx.state !== 'running') return;
    if (!this.status.bgmEnabled || this.status.muted) return;
    if (this.status.bgmSourceMode !== 'procedural') return;

    const now = this.ctx.currentTime;
    // Guard against burst-scheduling if browser throttled timers while hidden or lagging
    if (this.bgmNextNoteTime < now - 0.2) {
      this.bgmNextNoteTime = now + 0.02;
    }

    const track = getBgmTrackSpec(this.status.bgmTheme);
    const totalSteps = track.leadNotes.length;
    while (this.bgmNextNoteTime < now + BGM_SCHEDULE_AHEAD_SEC) {
      const stepDur = getEffectiveStepDurationSec(track, this.status.bgmIntensity);
      this.scheduleBgmStep(track, this.bgmStep, this.bgmNextNoteTime, stepDur);
      this.bgmNextNoteTime += stepDur;
      this.bgmStep = (this.bgmStep + 1) % totalSteps;
    }
  }

  private startBgmScheduler(resetStep = false): void {
    if (this.bgmSchedulerTimer !== null || typeof window === 'undefined') return;
    if (resetStep) {
      this.bgmStep = 0;
    }
    if (this.ctx) {
      this.bgmNextNoteTime = this.ctx.currentTime + 0.025;
    }
    this.scheduleBgmWindow();
    this.bgmSchedulerTimer = window.setInterval(() => {
      this.scheduleBgmWindow();
    }, BGM_SCHEDULER_HEARTBEAT_MS);
  }

  private stopBgmScheduler(): void {
    if (this.bgmSchedulerTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmSchedulerTimer);
      this.bgmSchedulerTimer = null;
    }
  }

  stopBgm(): void {
    this.manualPreviewActive = false;
    this.stopBgmScheduler();
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying) {
      this.emit({ bgmPlaying: false, lastEvent: '停止 BGM' });
    }
  }

  stopPreviewBgm(): void {
    if (!this.manualPreviewActive) return;
    this.manualPreviewActive = false;
    this.stopBgmScheduler();
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying) {
      this.emit({ bgmPlaying: false, lastEvent: '停止试听 BGM' });
    }
  }

  async previewBgm(theme: BgmTheme, intensity: BgmIntensity = 'normal'): Promise<void> {
    if (this.status.bgmPlaying && this.status.bgmTheme === theme && this.manualPreviewActive) {
      this.stopBgm();
      return;
    }
    if (!this.status.bgmEnabled) {
      this.setBgmEnabled(true);
    }
    if (this.status.muted) {
      this.setMuted(false);
    }
    const ok = await this.unlock('bgm-preview');
    if (!ok) return;
    this.manualPreviewActive = true;
    this.bgmPausedByVisibility = false;
    this.stopBgmScheduler();
    this.emit({
      bgmTheme: theme,
      bgmIntensity: intensity,
      bgmPlaying: true,
      lastEvent: `试听 BGM：${getBgmTrackSpec(theme).name}`,
    });
    this.syncBgmFilter();
    this.startBgmScheduler(true);
  }

  async togglePreviewBgm(theme?: BgmTheme): Promise<void> {
    const targetTheme = theme ?? this.status.bgmTheme;
    if (this.status.bgmPlaying && (!theme || this.status.bgmTheme === targetTheme)) {
      this.stopBgm();
      return;
    }
    await this.previewBgm(targetTheme);
  }
}

export const audioEngine = new AudioEngine();
