export type AudioLifecycleState = AudioContextState | 'interrupted' | 'uninitialized';

export type BgmTheme = 'table1' | 'table2' | 'table3';

export interface BgmTrackSpec {
  readonly id: BgmTheme;
  readonly tableNumber: 1 | 2 | 3;
  readonly name: string;
  readonly mood: string;
  readonly stepMs: number;
  readonly leadWave: OscillatorType;
  readonly bassWave: OscillatorType;
  readonly shimmerRatio: number;
  readonly leadNotes: readonly (number | null)[];
  readonly bassNotes: readonly (number | null)[];
}

export interface AudioStatus {
  state: AudioLifecycleState;
  unlocked: boolean;
  muted: boolean;
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  bgmPlaying: boolean;
  bgmTheme: BgmTheme;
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

/**
 * Three distinct procedural dungeon BGM themes (M4), one per twin-deck table:
 * - Table 1: Mushroom Grotto — warm bouncy pentatonic marimba groove
 * - Table 2: Candy Crystal Mine — sparkling Lydian celesta/music-box arpeggio
 * - Table 3: Starlight Citadel — whimsical fantasy harp-adventure in G minor / Bb major
 */
export const DUNGEON_BGM_TRACKS: readonly BgmTrackSpec[] = [
  {
    id: 'table1',
    tableNumber: 1,
    name: '荧光蘑菇林窟',
    mood: '轻快木琴 · 森林探险',
    stepMs: 255,
    leadWave: 'triangle',
    bassWave: 'sine',
    shimmerRatio: 0,
    leadNotes: [
      523.25, // C5
      null,
      659.25, // E5
      783.99, // G5
      659.25, // E5
      587.33, // D5
      523.25, // C5
      null,
      440.0, // A4
      523.25, // C5
      659.25, // E5
      null,
      783.99, // G5
      880.0, // A5
      783.99, // G5
      659.25, // E5
    ],
    bassNotes: [
      130.81, // C3
      null,
      null,
      null,
      196.0, // G3
      null,
      null,
      null,
      110.0, // A2
      null,
      null,
      null,
      146.83, // D3
      null,
      196.0, // G3
      null,
    ],
  },
  {
    id: 'table2',
    tableNumber: 2,
    name: '糖果水晶矿洞',
    mood: '晶莹八音盒 · 棱镜闪烁',
    stepMs: 235,
    leadWave: 'sine',
    bassWave: 'triangle',
    shimmerRatio: 2.0,
    leadNotes: [
      698.46, // F5
      880.0, // A5
      1046.5, // C6
      987.77, // B5 (Lydian #4 shimmer)
      880.0, // A5
      null,
      783.99, // G5
      880.0, // A5
      659.25, // E5
      783.99, // G5
      1046.5, // C6
      null,
      1174.66, // D6
      1046.5, // C6
      880.0, // A5
      783.99, // G5
    ],
    bassNotes: [
      174.61, // F3
      null,
      261.63, // C4
      null,
      196.0, // G3
      null,
      293.66, // D4
      null,
      164.81, // E3
      null,
      246.94, // B3
      null,
      146.83, // D3
      null,
      196.0, // G3
      null,
    ],
  },
  {
    id: 'table3',
    tableNumber: 3,
    name: '星光古堡遗迹',
    mood: '奇幻竖琴 · 星夜决战',
    stepMs: 224,
    leadWave: 'triangle',
    bassWave: 'triangle',
    shimmerRatio: 1.5,
    leadNotes: [
      587.33, // D5
      783.99, // G5
      932.33, // Bb5
      880.0, // A5
      783.99, // G5
      698.46, // F5
      659.25, // E5
      null,
      587.33, // D5
      698.46, // F5
      880.0, // A5
      1046.5, // C6
      932.33, // Bb5
      880.0, // A5
      783.99, // G5
      null,
    ],
    bassNotes: [
      196.0, // G3
      null,
      293.66, // D4
      null,
      174.61, // F3
      null,
      261.63, // C4
      null,
      155.56, // Eb3
      null,
      233.08, // Bb3
      null,
      146.83, // D3
      null,
      220.0, // A3
      196.0, // G3
    ],
  },
];

export function getBgmThemeForTable(tableNumber: 1 | 2 | 3): BgmTheme {
  return tableNumber === 2 ? 'table2' : tableNumber === 3 ? 'table3' : 'table1';
}

export function getBgmTrackSpec(theme: BgmTheme): BgmTrackSpec {
  return DUNGEON_BGM_TRACKS.find((t) => t.id === theme) ?? DUNGEON_BGM_TRACKS[0]!;
}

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

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private listeners = new Set<AudioListener>();
  private lifecycleBound = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmPausedByVisibility = false;
  private battleBgmWanted = false;
  private manualPreviewActive = false;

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
      this.bgmGain.gain.setTargetAtTime(this.status.bgmEnabled ? 0.58 : 0, now, 0.025);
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
    masterGain.gain.value = this.status.muted ? 0 : 0.75;
    masterGain.connect(ctx.destination);

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = this.status.sfxEnabled ? 1.0 : 0;
    sfxGain.connect(masterGain);

    const bgmGain = ctx.createGain();
    bgmGain.gain.value = this.status.bgmEnabled ? 0.58 : 0;
    bgmGain.connect(masterGain);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.sfxGain = sfxGain;
    this.bgmGain = bgmGain;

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

    // If battle BGM was requested before first user gesture unlocked audio, start it now.
    if (
      running &&
      this.battleBgmWanted &&
      this.status.bgmEnabled &&
      !this.status.muted &&
      !this.status.bgmPlaying
    ) {
      this.bgmPausedByVisibility = false;
      this.emit({
        bgmPlaying: true,
        lastEvent: `自动播放 ${getBgmTrackSpec(this.status.bgmTheme).name} BGM`,
      });
      this.startBgmTimer();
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
        this.startBgmTimer();
      } else if (
        this.battleBgmWanted &&
        this.status.bgmEnabled &&
        !this.status.muted &&
        !this.status.bgmPlaying
      ) {
        this.bgmPausedByVisibility = false;
        this.emit({
          bgmPlaying: true,
          lastEvent: `恢复播放 ${getBgmTrackSpec(this.status.bgmTheme).name} BGM`,
        });
        this.startBgmTimer();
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
      this.stopBgmTimer();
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
        this.emit({ bgmPlaying: true });
        this.startBgmTimer();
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
      this.stopBgmTimer();
      if (this.status.bgmPlaying) {
        this.emit({ bgmPlaying: false });
      }
    } else if (this.battleBgmWanted && !this.status.muted && this.status.unlocked) {
      this.emit({ bgmPlaying: true });
      this.startBgmTimer();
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

  setBgmTheme(theme: BgmTheme): void {
    const changed = this.status.bgmTheme !== theme;
    this.emit({
      bgmTheme: theme,
      lastEvent: `切换 BGM：${getBgmTrackSpec(theme).name}`,
    });
    if (changed && this.status.bgmPlaying) {
      this.bgmStep = 0;
      this.stopBgmTimer();
      this.startBgmTimer();
    }
  }

  /**
   * Synchronizes automatic per-table dungeon BGM with battle play/pause state.
   */
  setBattleBgmActive(active: boolean, tableNumber: 1 | 2 | 3): void {
    const theme = getBgmThemeForTable(tableNumber);
    this.battleBgmWanted = active;

    if (active) {
      this.manualPreviewActive = false;
      const themeChanged = this.status.bgmTheme !== theme;
      if (themeChanged) {
        this.bgmStep = 0;
        this.emit({ bgmTheme: theme });
      }
      if (!this.status.bgmEnabled || this.status.muted) {
        return;
      }
      if (this.status.unlocked && this.ctx?.state === 'running') {
        this.bgmPausedByVisibility = false;
        if (!this.status.bgmPlaying || themeChanged) {
          this.stopBgmTimer();
          this.emit({
            bgmPlaying: true,
            lastEvent: `播放 ${getBgmTrackSpec(theme).name} BGM`,
          });
          this.startBgmTimer();
        }
      }
      return;
    }

    // Leaving active battle or pausing: stop battle BGM unless user explicitly previewed a track.
    if (!this.manualPreviewActive && this.status.bgmPlaying) {
      this.stopBgmTimer();
      this.bgmPausedByVisibility = false;
      this.emit({ bgmPlaying: false, lastEvent: '暂停战斗 BGM' });
    }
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

  private playBgmStep(track: BgmTrackSpec, stepIndex: number): void {
    if (!this.ctx || !this.bgmGain || this.ctx.state !== 'running') return;
    if (!this.status.bgmEnabled || this.status.muted) return;

    const now = this.ctx.currentTime;
    const idx = stepIndex % track.leadNotes.length;
    const leadFreq = track.leadNotes[idx];
    const bassFreq = track.bassNotes[idx % track.bassNotes.length];
    const noteDur = (track.stepMs / 1000) * 1.45;

    if (leadFreq !== null && leadFreq !== undefined) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = track.leadWave;
      osc.frequency.setValueAtTime(leadFreq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.095, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + noteDur);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + noteDur + 0.02);

      // Optional crystalline / starry overtone shimmer
      if (track.shimmerRatio > 0 && idx % 2 === 0) {
        const shim = this.ctx.createOscillator();
        const shimGain = this.ctx.createGain();
        shim.type = 'sine';
        shim.frequency.setValueAtTime(leadFreq * track.shimmerRatio, now);
        shimGain.gain.setValueAtTime(0.001, now);
        shimGain.gain.linearRampToValueAtTime(0.028, now + 0.015);
        shimGain.gain.exponentialRampToValueAtTime(0.001, now + noteDur * 0.85);

        shim.connect(shimGain);
        shimGain.connect(this.bgmGain);
        shim.start(now);
        shim.stop(now + noteDur);
      }
    }

    if (bassFreq !== null && bassFreq !== undefined) {
      const bassOsc = this.ctx.createOscillator();
      const bassGain = this.ctx.createGain();
      bassOsc.type = track.bassWave;
      bassOsc.frequency.setValueAtTime(bassFreq, now);

      bassGain.gain.setValueAtTime(0.001, now);
      bassGain.gain.linearRampToValueAtTime(0.08, now + 0.02);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + noteDur * 1.35);

      bassOsc.connect(bassGain);
      bassGain.connect(this.bgmGain);
      bassOsc.start(now);
      bassOsc.stop(now + noteDur * 1.4);
    }
  }

  private startBgmTimer(): void {
    if (this.bgmTimer !== null || typeof window === 'undefined') return;
    const track = getBgmTrackSpec(this.status.bgmTheme);
    this.playBgmStep(track, this.bgmStep);
    this.bgmStep += 1;
    this.bgmTimer = window.setInterval(() => {
      const activeTrack = getBgmTrackSpec(this.status.bgmTheme);
      this.playBgmStep(activeTrack, this.bgmStep);
      this.bgmStep += 1;
    }, track.stepMs);
  }

  private stopBgmTimer(): void {
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  stopBgm(): void {
    this.manualPreviewActive = false;
    this.stopBgmTimer();
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying) {
      this.emit({ bgmPlaying: false, lastEvent: '停止 BGM' });
    }
  }

  stopPreviewBgm(): void {
    if (!this.manualPreviewActive) return;
    this.manualPreviewActive = false;
    this.stopBgmTimer();
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying) {
      this.emit({ bgmPlaying: false, lastEvent: '停止试听 BGM' });
    }
  }

  async previewBgm(theme: BgmTheme): Promise<void> {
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
    this.bgmStep = 0;
    this.stopBgmTimer();
    this.emit({
      bgmTheme: theme,
      bgmPlaying: true,
      lastEvent: `试听 BGM：${getBgmTrackSpec(theme).name}`,
    });
    this.startBgmTimer();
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
