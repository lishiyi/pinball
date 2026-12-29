import type { TableNumber } from '../data/biomes';
import {
  ALL_BGM_META,
  type BgmIntensity,
  type BgmPercHit,
  type BgmScaleMode,
  type BgmSourceMode,
  type BgmStingerType,
  type BgmTheme,
  type BgmTrackMeta,
  CAMP_BGM_META,
  DUNGEON_BGM_META,
  getBgmThemeForTable,
  getBgmTrackMeta,
  getScaleDegreeFreq,
} from './bgmMeta';
import type { BgmAudioGraph } from './bgmSynth';
import type { BgmTrackSpec, BgmVoiceTimbre } from './bgmTracks';

export {
  ALL_BGM_META,
  type BgmIntensity,
  type BgmPercHit,
  type BgmScaleMode,
  type BgmSourceMode,
  type BgmStingerType,
  type BgmTheme,
  type BgmTrackMeta,
  type BgmTrackSpec,
  type BgmVoiceTimbre,
  CAMP_BGM_META,
  DUNGEON_BGM_META,
  getBgmThemeForTable,
  getBgmTrackMeta,
};

type BgmSynthRuntime = typeof import('./bgmSynth');

export type AudioLifecycleState = AudioContextState | 'interrupted' | 'uninitialized';

export interface BgmContext {
  tableNumber: TableNumber;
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
const BGM_BUS_GAIN = 0.48;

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
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.16));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  // Deterministic LCG white noise for crisp hi-hat, snare, and mallet click transients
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
  private stingerGain: GainNode | null = null;
  private bgmGraph: BgmAudioGraph | null = null;
  private bgmRuntime: BgmSynthRuntime | null = null;
  private bgmRuntimePromise: Promise<BgmSynthRuntime> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private listeners = new Set<AudioListener>();
  private lifecycleBound = false;
  private bgmSchedulerTimer: number | null = null;
  private bgmStep = 0;
  private bgmCycle = 0;
  private bgmNextNoteTime = 0;
  private bgmPausedByVisibility = false;
  private battleBgmWanted = false;
  private ambientBgmWanted = false;
  private manualPreviewActive = false;
  private previewRequestId = 0;
  private readonly retiredGraphTimers = new Set<ReturnType<typeof setTimeout>>();
  private lastSpinnerTickTime = -1;
  private readonly lastSfxTimeByKey = new Map<string, number>();

  private status: AudioStatus;

  private isPageVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState === 'visible';
  }

  private canPlayThrottled(key: string, minGapMs: number): boolean {
    const nowMs = Date.now();
    const prev = this.lastSfxTimeByKey.get(key) ?? -99999;
    if (nowMs - prev < minGapMs) return false;
    this.lastSfxTimeByKey.set(key, nowMs);
    return true;
  }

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

  /**
   * Lazily loads the procedural 16-bar score library and 4-bus synth chunk on demand,
   * keeping the initial PWA entry bundle lean.
   */
  private ensureBgmRuntime(): Promise<BgmSynthRuntime> {
    if (this.bgmRuntime) return Promise.resolve(this.bgmRuntime);
    if (!this.bgmRuntimePromise) {
      this.bgmRuntimePromise = import('./bgmSynth').then((mod) => {
        this.bgmRuntime = mod;
        this.ensureBgmGraph();
        if (
          this.status.bgmPlaying &&
          this.bgmSchedulerTimer === null &&
          !this.bgmPausedByVisibility &&
          this.ctx?.state === 'running' &&
          this.status.bgmEnabled &&
          !this.status.muted &&
          this.isPageVisible()
        ) {
          this.syncBgmGraph();
          this.startBgmScheduler(false);
        }
        return mod;
      });
    }
    return this.bgmRuntimePromise;
  }

  private ensureBgmGraph(): BgmAudioGraph | null {
    if (this.bgmGraph) return this.bgmGraph;
    if (!this.ctx || !this.bgmGain || !this.bgmRuntime) return null;
    const initialTrack = this.bgmRuntime.getBgmTrackSpec(this.status.bgmTheme);
    this.bgmGraph = this.bgmRuntime.createBgmAudioGraph(
      this.ctx,
      this.bgmGain,
      initialTrack,
      this.status.bgmIntensity,
    );
    return this.bgmGraph;
  }

  private syncGainNodes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.status.muted ? 0 : 0.78, now, 0.015);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.status.sfxEnabled ? 1.0 : 0, now, 0.015);
    }
    if (this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(this.status.bgmEnabled ? BGM_BUS_GAIN : 0, now, 0.025);
    }
    if (this.stingerGain) {
      this.stingerGain.gain.setTargetAtTime(
        !this.status.muted && this.status.bgmEnabled ? 0.65 : 0,
        now,
        0.02,
      );
    }
  }

  private syncBgmGraph(): void {
    const graph = this.ensureBgmGraph();
    if (!this.ctx || !graph || !this.bgmRuntime) return;
    const track = this.bgmRuntime.getBgmTrackSpec(this.status.bgmTheme);
    this.bgmRuntime.syncBgmGraphParams(this.ctx, graph, track, this.status.bgmIntensity);
  }

  private fadeInBgm(durationSec = 0.14, delaySec = 0): void {
    const graph = this.ensureBgmGraph();
    if (!this.ctx || !graph || !this.bgmRuntime) return;
    const track = this.bgmRuntime.getBgmTrackSpec(this.status.bgmTheme);
    this.bgmRuntime.rampBgmFade(this.ctx, graph, track.gainScale, durationSec, undefined, delaySec);
  }

  /**
   * Smoothly fades out the active BGM graph from its current gain and isolates it from
   * future tracks so already-scheduled lookahead notes never overlap a new track or click.
   */
  private retireBgmGraph(fadeOutSec = 0.08): boolean {
    const oldGraph = this.bgmGraph;
    if (!oldGraph) return false;
    this.bgmGraph = null;
    if (!this.ctx || !this.bgmRuntime) return true;

    const runtime = this.bgmRuntime;
    const now = this.ctx.currentTime;
    runtime.rampBgmFade(this.ctx, oldGraph, 0.0001, fadeOutSec);
    oldGraph.delayFeedback.gain.setTargetAtTime(0.0001, now, Math.max(0.015, fadeOutSec * 0.4));

    const cleanupDelayMs = Math.ceil((Math.max(0.015, fadeOutSec) + 0.08) * 1000);
    const timer = setTimeout(() => {
      this.retiredGraphTimers.delete(timer);
      runtime.disposeBgmAudioGraph(oldGraph);
    }, cleanupDelayMs);
    this.retiredGraphTimers.add(timer);
    return true;
  }

  private transitionBgmTrack(fadeOutSec: number, resetStep: boolean): void {
    this.stopBgmScheduler();
    const hadOldGraph = this.retireBgmGraph(fadeOutSec);
    this.syncBgmGraph();
    this.startBgmScheduler(resetStep, hadOldGraph ? fadeOutSec : 0);
  }

  private duckBgm(duckLevel = 0.56, holdSec = 0.18, releaseSec = 0.26): void {
    if (!this.ctx || !this.bgmGraph || !this.bgmRuntime || !this.status.bgmPlaying) return;
    this.bgmRuntime.triggerBgmDuck(this.ctx, this.bgmGraph, duckLevel, holdSec, releaseSec);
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
    masterGain.gain.value = this.status.muted ? 0 : 0.78;
    masterGain.connect(ctx.destination);

    // Master limiter prevents digital clipping when multiball BGM layers collide with dense SFX
    let mixDest: AudioNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -8;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;
      compressor.connect(masterGain);
      mixDest = compressor;
    }

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = this.status.sfxEnabled ? 1.0 : 0;
    sfxGain.connect(mixDest);

    const bgmGain = ctx.createGain();
    bgmGain.gain.value = this.status.bgmEnabled ? BGM_BUS_GAIN : 0;
    bgmGain.connect(mixDest);

    const stingerGain = ctx.createGain();
    stingerGain.gain.value = !this.status.muted && this.status.bgmEnabled ? 0.65 : 0;
    stingerGain.connect(mixDest);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.sfxGain = sfxGain;
    this.bgmGain = bgmGain;
    this.stingerGain = stingerGain;
    this.noiseBuffer = createNoiseBuffer(ctx);

    this.ensureBgmGraph();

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

    const handleGestureUnlock = (ev: Event) => {
      void this.unlock(ev.type);
    };

    window.addEventListener('pointerdown', handleGestureUnlock, {
      capture: true,
      passive: true,
    });
    window.addEventListener('touchend', handleGestureUnlock, {
      capture: true,
      passive: true,
    });
    window.addEventListener('keydown', handleGestureUnlock, {
      capture: true,
      passive: true,
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (this.status.bgmPlaying) {
          this.stopBgmScheduler();
          this.retireBgmGraph(0.05);
          this.bgmPausedByVisibility = true;
        }
        if (this.ctx && this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {
            // Ignore suspend edge cases on restricted webviews.
          });
        }
        this.emit({
          state: (this.ctx?.state as AudioLifecycleState) ?? 'uninitialized',
          lastEvent: '切入后台 (hidden)',
        });
      } else if (document.visibilityState === 'visible') {
        void this.resumeFromLifecycle('visibilitychange');
      }
    });
  }

  private maybeAutoStartDesiredBgm(eventPrefix: string): void {
    if (!this.status.bgmEnabled || this.status.muted || this.status.bgmPlaying) return;
    if (!this.isPageVisible()) return;
    if (this.battleBgmWanted) {
      this.bgmPausedByVisibility = false;
      this.syncBgmGraph();
      this.emit({
        bgmPlaying: true,
        lastEvent: `${eventPrefix} ${getBgmTrackMeta(this.status.bgmTheme).name} BGM`,
      });
      this.startBgmScheduler(false);
    } else if (this.ambientBgmWanted && !this.manualPreviewActive) {
      this.bgmPausedByVisibility = false;
      if (this.status.bgmTheme !== 'camp' || this.status.bgmIntensity !== 'normal') {
        this.emit({ bgmTheme: 'camp', bgmIntensity: 'normal' });
      }
      this.syncBgmGraph();
      this.emit({
        bgmPlaying: true,
        lastEvent: `${eventPrefix} ${CAMP_BGM_META.name} BGM`,
      });
      this.startBgmScheduler(false);
    }
  }

  async unlock(reason = 'manual'): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    // Warm the lazy BGM synth chunk in parallel with audio unlock
    if (this.status.bgmEnabled && !this.status.muted) {
      void this.ensureBgmRuntime();
    }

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

    if (running) {
      this.maybeAutoStartDesiredBgm('自动播放');
    }

    return running;
  }

  async resumeFromLifecycle(reason: string): Promise<void> {
    if (!this.ctx || !this.isPageVisible()) return;
    const state = this.ctx.state as AudioLifecycleState;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        await this.ctx.resume();
      } catch {
        this.emit({
          state: this.ctx.state as AudioLifecycleState,
          unlocked: false,
          lastEvent: `待下次触摸恢复 (${reason})`,
        });
        return;
      }

      // Re-check visibility after async resume resolves so quick backgrounding never steals audio
      if (!this.isPageVisible()) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {
            // Ignore suspend edge cases on restricted webviews.
          });
        }
        return;
      }

      this.emit({
        state: this.ctx.state as AudioLifecycleState,
        unlocked: this.ctx.state === 'running',
        lastEvent: `切回恢复 (${reason})`,
      });
    }

    if (this.ctx.state === 'running' && this.isPageVisible() && !this.status.muted) {
      if (this.bgmPausedByVisibility && this.status.bgmPlaying && this.status.bgmEnabled) {
        this.bgmPausedByVisibility = false;
        this.syncBgmGraph();
        this.startBgmScheduler(false);
      } else {
        this.maybeAutoStartDesiredBgm('恢复播放');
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
      this.previewRequestId += 1;
      this.manualPreviewActive = false;
      this.bgmPausedByVisibility = false;
      this.stopBgmScheduler();
      this.retireBgmGraph(0.05);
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
    if (this.status.bgmEnabled && this.status.unlocked) {
      this.maybeAutoStartDesiredBgm('恢复播放');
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
      this.previewRequestId += 1;
      this.manualPreviewActive = false;
      this.stopBgmScheduler();
      this.retireBgmGraph(0.07);
      if (this.status.bgmPlaying) {
        this.emit({ bgmPlaying: false });
      }
    } else if (!this.status.muted && this.status.unlocked) {
      this.maybeAutoStartDesiredBgm('恢复播放');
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
      lastEvent: `切换 BGM：${getBgmTrackMeta(theme).name}`,
    });
    if (changed) {
      if (this.status.bgmPlaying) {
        this.transitionBgmTrack(0.06, true);
      } else {
        this.syncBgmGraph();
      }
    }
  }

  /**
   * Updates active table theme and combat intensity seamlessly.
   * Intensity transitions (`normal` / `boss` / `multiball` / `boss_multiball`) smoothly adjust
   * tempo, filter brightness, delay, and voice layers without interrupting the current bar.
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
        ? `切换 BGM：${getBgmTrackMeta(theme).name} (${context.intensity})`
        : `BGM 强度 -> ${context.intensity}`,
    });

    if (themeChanged && this.status.bgmPlaying) {
      this.transitionBgmTrack(0.06, true);
    } else {
      this.syncBgmGraph();
    }
  }

  /**
   * Synchronizes automatic per-table dungeon BGM with battle play/pause state.
   */
  setBattleBgmActive(active: boolean, tableNumber: TableNumber, intensity?: BgmIntensity): void {
    const theme = getBgmThemeForTable(tableNumber);
    this.battleBgmWanted = active;

    if (active) {
      this.previewRequestId += 1;
      this.ambientBgmWanted = false;
      this.manualPreviewActive = false;
      const themeChanged = this.status.bgmTheme !== theme;
      const nextIntensity = intensity ?? this.status.bgmIntensity;
      const intensityChanged = this.status.bgmIntensity !== nextIntensity;

      if (themeChanged || intensityChanged) {
        this.emit({ bgmTheme: theme, bgmIntensity: nextIntensity });
        if (!themeChanged) {
          this.syncBgmGraph();
        }
      }
      if (!this.status.bgmEnabled || this.status.muted) {
        return;
      }
      if (this.status.unlocked && this.ctx?.state === 'running' && this.isPageVisible()) {
        this.bgmPausedByVisibility = false;
        if (!this.status.bgmPlaying || themeChanged) {
          this.emit({
            bgmPlaying: true,
            lastEvent: `播放 ${getBgmTrackMeta(theme).name} BGM`,
          });
          this.transitionBgmTrack(0.06, themeChanged);
        }
      }
      return;
    }

    // Leaving active battle or pausing: stop battle BGM unless preview or camp ambience takes over.
    if (!this.manualPreviewActive && !this.ambientBgmWanted && this.status.bgmPlaying) {
      this.stopBgmScheduler();
      this.retireBgmGraph(0.09);
      this.bgmPausedByVisibility = false;
      this.emit({ bgmPlaying: false, lastEvent: '暂停战斗 BGM' });
    }
  }

  /**
   * Synchronizes cozy camp/map ambient BGM when outside active battle.
   * Yields automatically whenever battle BGM or manual settings preview is active.
   */
  setAmbientBgmActive(active: boolean): void {
    this.ambientBgmWanted = active;
    if (this.battleBgmWanted || this.manualPreviewActive) {
      return;
    }

    if (active) {
      const themeChanged = this.status.bgmTheme !== 'camp';
      if (themeChanged || this.status.bgmIntensity !== 'normal') {
        this.emit({ bgmTheme: 'camp', bgmIntensity: 'normal' });
        if (!themeChanged) {
          this.syncBgmGraph();
        }
      }
      if (!this.status.bgmEnabled || this.status.muted) return;
      if (this.status.unlocked && this.ctx?.state === 'running' && this.isPageVisible()) {
        this.bgmPausedByVisibility = false;
        if (!this.status.bgmPlaying || themeChanged) {
          this.emit({
            bgmPlaying: true,
            lastEvent: `播放 ${CAMP_BGM_META.name} BGM`,
          });
          this.transitionBgmTrack(0.06, themeChanged);
        }
      }
      return;
    }

    if (this.status.bgmPlaying && this.status.bgmTheme === 'camp') {
      this.stopBgmScheduler();
      this.retireBgmGraph(0.09);
      this.bgmPausedByVisibility = false;
      this.emit({ bgmPlaying: false, lastEvent: '暂停营地 BGM' });
    }
  }

  /**
   * Plays a key-adapted musical stinger (Boss intro, Victory fanfare, or Defeat cadence).
   * Temporarily ducks any running BGM so the jingle stands out cleanly.
   */
  playStinger(type: BgmStingerType, tableNumber?: TableNumber): void {
    if (!this.status.bgmEnabled || this.status.muted) return;
    if (!this.canPlayThrottled(`stinger:${type}`, 450)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.stingerGain) return;

    const trigger = (activeCtx: AudioContext, dest: GainNode, runtime: BgmSynthRuntime) => {
      const targetTheme = tableNumber ? getBgmThemeForTable(tableNumber) : this.status.bgmTheme;
      const track = runtime.getBgmTrackSpec(targetTheme);
      const durationSec = runtime.scheduleStingerOnGraph(
        activeCtx,
        dest,
        this.bgmGraph?.delaySend ?? null,
        track,
        type,
      );
      if (this.status.bgmPlaying) {
        this.duckBgm(type === 'boss_intro' ? 0.24 : 0.18, Math.min(1.4, durationSec * 0.72), 0.38);
      }
    };

    const runWithRuntime = (activeCtx: AudioContext, dest: GainNode) => {
      if (this.bgmRuntime) {
        trigger(activeCtx, dest, this.bgmRuntime);
        return;
      }
      void this.ensureBgmRuntime().then((runtime) => {
        if (
          this.ctx === activeCtx &&
          this.stingerGain &&
          this.status.bgmEnabled &&
          !this.status.muted
        ) {
          trigger(activeCtx, dest, runtime);
        }
      });
    };

    if (ctx.state !== 'running') {
      void this.unlock(`stinger:${type}`).then((ok) => {
        if (ok && this.ctx && this.stingerGain && this.status.bgmEnabled && !this.status.muted) {
          runWithRuntime(this.ctx, this.stingerGain);
        }
      });
      return;
    }
    runWithRuntime(ctx, this.stingerGain);
  }

  pauseAllForOverlay(): void {
    if (this.status.bgmPlaying) {
      this.stopBgmScheduler();
      this.retireBgmGraph(0.06);
      this.bgmPausedByVisibility = true;
    }
  }

  resumeAfterOverlay(): void {
    if (this.bgmPausedByVisibility && this.status.bgmPlaying) {
      this.bgmPausedByVisibility = false;
      this.syncBgmGraph();
      this.startBgmScheduler(false);
    }
  }

  private getActiveScaleFreq(degree: number, octaveShift = 0): number {
    const meta = getBgmTrackMeta(this.status.bgmTheme);
    return getScaleDegreeFreq(meta, degree, octaveShift);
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
      this.scheduleSfxTone(ctx, dest, 'triangle', 340, 520, 0, 0.16, 0.32, 760);
    });
  }

  /** Crisp wooden pinball flipper snap. */
  playFlipperClick(): void {
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'sine', 220, 95, 0, 0.075, 0.35);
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

      this.scheduleSfxTone(ctx, dest, 'triangle', 1820, 920, 0, 0.028, 0.16);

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

  /** Sparkling twin star-coin chime tuned to the active table's scale. */
  playCoinChime(): void {
    this.withReadySfxContext((ctx, dest) => {
      const notes = [this.getActiveScaleFreq(4, 1), this.getActiveScaleFreq(7, 1)];
      notes.forEach((freq, idx) => {
        this.scheduleSfxTone(ctx, dest, 'sine', freq, freq, idx * 0.062, 0.22, 0.21);
      });
    });
  }

  /** Dreamy heart-capture arpeggio harmonized with the active scale + soft BGM ducking. */
  playCaptureHeart(): void {
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.58, 0.22, 0.28);
      const degrees = [0, 2, 4, 6, 7];
      degrees.forEach((deg, idx) => {
        const freq = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(ctx, dest, 'triangle', freq, freq, idx * 0.052, 0.28, 0.18);
      });
    });
  }

  /** Shimmering chord sweep + heavy sub-bass impact drop (120Hz -> 42Hz) for ultimate skills. */
  playSkillPulse(): void {
    if (!this.canPlayThrottled('ult', 120)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.45, 0.28, 0.32);
      this.scheduleSfxTone(ctx, dest, 'sine', 120, 42, 0, 0.25, 0.34);
      this.scheduleSfxTone(ctx, dest, 'triangle', 160, 56, 0.01, 0.16, 0.18);
      const degrees = [0, 2, 4, 7];
      degrees.forEach((deg, idx) => {
        const freq = this.getActiveScaleFreq(deg, 0);
        this.scheduleSfxTone(
          ctx,
          dest,
          'triangle',
          freq,
          freq * 1.12,
          0.02 + idx * 0.03,
          0.34,
          0.2,
        );
      });
    });
  }

  /** Crisp ascending crystalline chime played once when Leader Ultimate fills to 100%. */
  playSkillReady(): void {
    if (!this.canPlayThrottled('sr', 250)) return;
    this.withReadySfxContext((ctx, dest) => {
      const f1 = this.getActiveScaleFreq(4, 1);
      const f2 = this.getActiveScaleFreq(7, 1);
      const f3 = this.getActiveScaleFreq(9, 1);
      this.scheduleSfxTone(ctx, dest, 'sine', f1, f1, 0, 0.16, 0.18);
      this.scheduleSfxTone(ctx, dest, 'triangle', f2, f2, 0.055, 0.18, 0.19);
      this.scheduleSfxTone(ctx, dest, 'sine', f3, f3, 0.11, 0.24, 0.16);
    });
  }

  /** Subtle muted double-blip when manual ultimate is blocked (no valid target on current deck). */
  playInvalidAction(): void {
    if (!this.canPlayThrottled('inv', 180)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 220, 185, 0, 0.07, 0.15);
      this.scheduleSfxTone(ctx, dest, 'triangle', 175, 145, 0.075, 0.09, 0.14);
    });
  }

  /** Bright triumphant fanfare for Rank Up and Multiball activation + BGM ducking. */
  playRankUp(): void {
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.52, 0.24, 0.3);
      const degrees = [0, 2, 4, 7];
      degrees.forEach((deg, idx) => {
        const freq = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(ctx, dest, 'triangle', freq, freq, idx * 0.068, 0.3, 0.22);
      });
    });
  }

  /** Soft bouncy monster hit thump (brighter pitch on high-speed critical hits). */
  playEnemyHit(strong = false): void {
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(
        ctx,
        dest,
        strong ? 'triangle' : 'sine',
        strong ? 480 : 320,
        220,
        0,
        0.14,
        strong ? 0.3 : 0.24,
        strong ? 860 : 540,
      );
    });
  }

  /** Springy plunger release twang. */
  playPlungerLaunch(): void {
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 190, 640, 0, 0.14, 0.28);
    });
  }

  /** Gentle descending cue when ball drains. */
  playDrainDrop(): void {
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'sine', 340, 140, 0, 0.24, 0.22);
    });
  }

  /** Tactile low cabinet thump + metallic spring rattle when nudging the table. */
  playTableNudge(): void {
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 145, 52, 0, 0.16, 0.34);
      this.scheduleSfxTone(ctx, dest, 'sine', 420, 260, 0.02, 0.14, 0.14);
    });
  }

  private scheduleSfxTone(
    ctx: AudioContext,
    dest: AudioNode,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    delay: number,
    dur: number,
    peak: number,
    midFreq?: number,
  ): void {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    if (midFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(midFreq, t0 + dur * 0.42);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur * 0.9);
    } else if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur * 0.85);
    }
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  /** Crisp stone click + crossbow snap when stepping on a dungeon pressure plate. */
  playPressurePlateTrigger(): void {
    if (!this.canPlayThrottled('p', 70)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 240, 110, 0, 0.075, 0.24);
      this.scheduleSfxTone(ctx, dest, 'sawtooth', 620, 1120, 0.02, 0.1, 0.14);
    });
  }

  /** Purifying counter-beam chime when dispelling a monster Curse Tile. */
  playCurseDispel(): void {
    if (!this.canPlayThrottled('c', 80)) return;
    this.withReadySfxContext((ctx, dest) => {
      [0, 4, 7].forEach((deg, i) => {
        const f = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(ctx, dest, 'triangle', f, f * 1.08, i * 0.035, 0.2, 0.19);
      });
    });
  }

  /** Metallic padlock snap (or bright unseal triad) for Sealed Dungeon Chest. */
  playChestLockBreak(unsealed = false): void {
    if (!this.canPlayThrottled(unsealed ? 'u' : 'l', 60)) return;
    this.withReadySfxContext((ctx, dest) => {
      if (!unsealed) {
        this.scheduleSfxTone(ctx, dest, 'square', 740, 360, 0, 0.09, 0.16);
        return;
      }
      this.duckBgm(0.65, 0.16, 0.22);
      [0, 2, 4, 7].forEach((deg, i) => {
        const f = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(ctx, dest, 'triangle', f, f, i * 0.042, 0.26, 0.21);
      });
    });
  }

  /** Crystalline high-frequency refractive sweep for Table 2 Prism Laser Turret. */
  playPrismLaser(): void {
    if (!this.canPlayThrottled('r', 80)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'sine', 1480, 620, 0, 0.18, 0.2);
    });
  }

  /** Crisp metallic hammer-on-anvil ring for Table 4 Quenching Forge Anvil (with anti-spam throttle). */
  playAnvilStrike(slam = false): void {
    if (!this.canPlayThrottled(slam ? 'anvil-slam' : 'anvil', slam ? 110 : 75)) return;
    this.withReadySfxContext((ctx, dest) => {
      if (slam) {
        this.duckBgm(0.62, 0.16, 0.24);
        this.scheduleSfxTone(ctx, dest, 'triangle', 150, 52, 0, 0.22, 0.34);
        this.scheduleSfxTone(ctx, dest, 'square', 988, 659, 0.01, 0.18, 0.18);
        this.scheduleSfxTone(ctx, dest, 'sine', 1976, 1318, 0.015, 0.24, 0.16);
      } else {
        this.scheduleSfxTone(ctx, dest, 'triangle', 880, 660, 0, 0.09, 0.22);
        this.scheduleSfxTone(ctx, dest, 'sine', 1760, 1480, 0.008, 0.14, 0.14);
      }
    });
  }

  /** Metallic wireform rail whoosh on ramp boarding; pitch climbs subtly with rampComboCount. */
  playRampEnter(comboCount = 0): void {
    if (!this.canPlayThrottled('ramp-enter', 75)) return;
    this.withReadySfxContext((ctx, dest) => {
      const stepMult = 1 + Math.min(4, Math.max(0, comboCount)) * 0.085;
      this.scheduleSfxTone(ctx, dest, 'triangle', 320 * stepMult, 780 * stepMult, 0, 0.18, 0.2);
      this.scheduleSfxTone(ctx, dest, 'sine', 640 * stepMult, 1320 * stepMult, 0.02, 0.16, 0.14);
    });
  }

  /** Crisp metallic clink on half-ramp reject when entry speed falls short. */
  playRampReject(): void {
    if (!this.canPlayThrottled('ramp-reject', 90)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 520, 290, 0, 0.075, 0.17);
      this.scheduleSfxTone(ctx, dest, 'sine', 1120, 740, 0.01, 0.055, 0.09);
    });
  }

  /** Bright metallic completion chime (with extra harmonic sparkle on 3-chain master bonus). */
  playRampComplete(comboCount = 1): void {
    if (!this.canPlayThrottled('ramp-complete', 80)) return;
    this.withReadySfxContext((ctx, dest) => {
      const isTriple = comboCount > 0 && comboCount % 3 === 0;
      const degrees = isTriple ? [0, 4, 7, 11] : [0, 4, 7];
      if (isTriple) {
        this.duckBgm(0.7, 0.14, 0.2);
      }
      degrees.forEach((deg, i) => {
        const f = this.getActiveScaleFreq(deg, isTriple ? 2 : 1);
        this.scheduleSfxTone(
          ctx,
          dest,
          'sine',
          f,
          f * 1.03,
          i * 0.036,
          isTriple ? 0.22 : 0.16,
          isTriple ? 0.2 : 0.17,
        );
      });
    });
  }

  /** Crisp mechanical drop-target clack; pitch steps higher as targets clear (2 -> 1 -> 0). */
  playVaultTargetDrop(remainingUp = 2): void {
    if (!this.canPlayThrottled('vault-target-drop', 55)) return;
    this.withReadySfxContext((ctx, dest) => {
      const step = Math.max(0, Math.min(2, 2 - remainingUp));
      const baseFreq = 560 + step * 145;
      this.scheduleSfxTone(ctx, dest, 'triangle', baseFreq * 1.35, baseFreq * 0.62, 0, 0.068, 0.2);
      this.scheduleSfxTone(ctx, dest, 'sine', baseFreq * 0.9, baseFreq * 0.45, 0.018, 0.075, 0.14);
    });
  }

  /** Crisp electromagnetic solenoid snap + spring twang for outlane kickback rescue. */
  playKickbackSolenoid(): void {
    if (!this.canPlayThrottled('kickback-solenoid', 90)) return;
    this.withReadySfxContext((ctx, dest) => {
      // Sharp solenoid thump + metallic snap
      this.scheduleSfxTone(ctx, dest, 'square', 220, 740, 0, 0.055, 0.16);
      // Rising compressed-spring twang
      this.scheduleSfxTone(ctx, dest, 'triangle', 340, 980, 0.014, 0.11, 0.2);
      // Crisp high confirmation ping
      this.scheduleSfxTone(ctx, dest, 'sine', 1180, 1560, 0.03, 0.085, 0.11);
    });
  }

  /** Light metallic clink when rebounding off the closed inner iron gate. */
  playVaultGateClang(): void {
    if (!this.canPlayThrottled('vault-gate-clang', 85)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 840, 620, 0, 0.065, 0.15);
      this.scheduleSfxTone(ctx, dest, 'sine', 1420, 1180, 0.008, 0.055, 0.09);
    });
  }

  /** Heavy sliding iron gate rumble + chime when all 3 vault targets clear. */
  playVaultGateOpen(): void {
    if (!this.canPlayThrottled('vault-gate-open', 140)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'sawtooth', 120, 195, 0, 0.24, 0.14);
      this.scheduleSfxTone(ctx, dest, 'triangle', 260, 420, 0.05, 0.22, 0.18);
      const f = this.getActiveScaleFreq(7, 1);
      this.scheduleSfxTone(ctx, dest, 'sine', f, f * 1.04, 0.14, 0.2, 0.18);
    });
  }

  /** Magnetic vault capture & solid mechanical latch into the ball storage slot. */
  playVaultLock(slotNumber = 1): void {
    if (!this.canPlayThrottled('vault-lock', 120)) return;
    this.withReadySfxContext((ctx, dest) => {
      const pitchBoost = slotNumber >= 2 ? 1.18 : 1;
      this.scheduleSfxTone(ctx, dest, 'sine', 280 * pitchBoost, 640 * pitchBoost, 0, 0.16, 0.18);
      this.scheduleSfxTone(
        ctx,
        dest,
        'triangle',
        860 * pitchBoost,
        520 * pitchBoost,
        0.11,
        0.08,
        0.2,
      );
      const f = this.getActiveScaleFreq(slotNumber >= 2 ? 7 : 4, 1);
      this.scheduleSfxTone(ctx, dest, 'sine', f, f * 1.02, 0.15, 0.18, 0.17);
    });
  }

  /** Triumphant dual-horn multiball launch fanfare with gentle BGM ducking. */
  playVaultMultiball(): void {
    if (!this.canPlayThrottled('vault-multiball', 220)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.65, 0.16, 0.28);
      const degrees = [0, 4, 7, 11, 14];
      degrees.forEach((deg, i) => {
        const f = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(ctx, dest, 'sawtooth', f * 0.5, f * 0.505, i * 0.048, 0.22, 0.11);
        this.scheduleSfxTone(ctx, dest, 'triangle', f, f * 1.03, i * 0.048, 0.24, 0.19);
      });
    });
  }

  /** Crisp mechanical solenoid clack when the upper arch diverter blade toggles state. */
  playDiverterSwitch(toDivert = true): void {
    if (!this.canPlayThrottled('diverter-switch', 70)) return;
    this.withReadySfxContext((ctx, dest) => {
      const f0 = toDivert ? 320 : 250;
      const f1 = toDivert ? 760 : 520;
      this.scheduleSfxTone(ctx, dest, 'square', f0, f1, 0, 0.036, 0.14);
      this.scheduleSfxTone(ctx, dest, 'triangle', f1 * 1.15, f0 * 0.85, 0.012, 0.052, 0.16);
    });
  }

  /** Crisp high-speed metallic refraction ring when a ball dives off the extended diverter blade. */
  playDiverterDeflect(): void {
    if (!this.canPlayThrottled('diverter-deflect', 90)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 1040, 1480, 0, 0.075, 0.18);
      this.scheduleSfxTone(ctx, dest, 'sine', 1620, 2120, 0.014, 0.12, 0.14);
    });
  }

  /** Mechanical ratchet click when a pinball locks into the Upper Sweeping Ballista. */
  playBallistaLoad(): void {
    if (!this.canPlayThrottled('ballista-load', 90)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'square', 280, 520, 0, 0.035, 0.13);
      this.scheduleSfxTone(ctx, dest, 'triangle', 620, 880, 0.032, 0.055, 0.15);
    });
  }

  /** Punchy bowstring twang + high-energy release when the Upper Ballista fires an armor-piercing shot. */
  playBallistaFire(isPierceHit = false): void {
    const key = isPierceHit ? 'ballista-pierce' : 'ballista-fire';
    if (!this.canPlayThrottled(key, 95)) return;
    this.withReadySfxContext((ctx, dest) => {
      if (isPierceHit) {
        this.scheduleSfxTone(ctx, dest, 'sawtooth', 840, 1580, 0, 0.065, 0.17);
        this.scheduleSfxTone(ctx, dest, 'triangle', 1320, 460, 0.015, 0.12, 0.18);
        return;
      }
      this.scheduleSfxTone(ctx, dest, 'sawtooth', 220, 680, 0, 0.07, 0.18);
      this.scheduleSfxTone(ctx, dest, 'triangle', 740, 310, 0.02, 0.13, 0.2);
      this.scheduleSfxTone(ctx, dest, 'sine', 1180, 1680, 0.015, 0.09, 0.11);
    });
  }

  /** Electromagnetic suction hum (capture) or crisp saucer solenoid kickout (eject). */
  playSaucerKickout(isCapture = false): void {
    const key = isCapture ? 'saucer-capture' : 'saucer-eject';
    if (!this.canPlayThrottled(key, 90)) return;
    this.withReadySfxContext((ctx, dest) => {
      if (isCapture) {
        this.scheduleSfxTone(ctx, dest, 'sine', 520, 860, 0, 0.09, 0.14);
        this.scheduleSfxTone(ctx, dest, 'triangle', 340, 560, 0.02, 0.11, 0.12);
        return;
      }
      this.scheduleSfxTone(ctx, dest, 'square', 240, 620, 0, 0.04, 0.15);
      this.scheduleSfxTone(ctx, dest, 'triangle', 680, 1380, 0.012, 0.11, 0.18);
      this.scheduleSfxTone(ctx, dest, 'sine', 1240, 1860, 0.03, 0.1, 0.11);
    });
  }

  /** Crisp ascending triad chord pluck celebrating a manual Skill Shot hit. */
  playSkillShot(): void {
    if (!this.canPlayThrottled('skill-shot', 140)) return;
    this.withReadySfxContext((ctx, dest) => {
      const degrees = [0, 4, 7, 12];
      degrees.forEach((deg, idx) => {
        const f = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(ctx, dest, 'triangle', f, f * 1.015, idx * 0.038, 0.16, 0.17);
        this.scheduleSfxTone(ctx, dest, 'sine', f * 2, f * 2.02, idx * 0.038, 0.11, 0.09);
      });
    });
  }

  /** Ultra-light acrylic light-pane switch tick when cycling Skill Shot target lanes pre-launch. */
  playLaneSwitchClick(): void {
    if (!this.canPlayThrottled('lane-switch', 45)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 1320, 920, 0, 0.028, 0.09);
      this.scheduleSfxTone(ctx, dest, 'sine', 1980, 1680, 0.004, 0.024, 0.06);
    });
  }

  /** Crisp ascending bell chime when one of the 5 Master Matrix badges lights up. */
  playMasterBadge(litCount = 1): void {
    if (!this.canPlayThrottled('master-badge', 110)) return;
    this.withReadySfxContext((ctx, dest) => {
      const step = Math.max(0, Math.min(4, Math.round(litCount) - 1));
      const baseFreq = this.getActiveScaleFreq(step * 2, 1);
      const fifthFreq = this.getActiveScaleFreq(step * 2 + 4, 1);
      this.scheduleSfxTone(ctx, dest, 'triangle', baseFreq, baseFreq * 1.01, 0, 0.14, 0.18);
      this.scheduleSfxTone(ctx, dest, 'sine', fifthFreq, fifthFreq * 1.015, 0.042, 0.18, 0.15);
    });
  }

  /** 4-note ascending arcade brass/chime fanfare celebrating 5/5 Master Matrix Wizard Mode. */
  playWizardModeStart(): void {
    if (!this.canPlayThrottled('wizard-mode', 260)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.58, 0.22, 0.34);
      const degrees = [0, 4, 7, 12];
      degrees.forEach((deg, idx) => {
        const f = this.getActiveScaleFreq(deg, 1);
        const start = idx * 0.058;
        const hold = idx === 3 ? 0.34 : 0.18;
        this.scheduleSfxTone(ctx, dest, 'sawtooth', f * 0.5, f * 0.506, start, hold, 0.12);
        this.scheduleSfxTone(ctx, dest, 'triangle', f, f * 1.02, start, hold + 0.04, 0.2);
        this.scheduleSfxTone(ctx, dest, 'sine', f * 2, f * 2.02, start + 0.01, hold * 0.7, 0.09);
      });
    });
  }

  private scheduleBgmWindow(): void {
    const graph = this.ensureBgmGraph();
    if (!this.ctx || !graph || !this.bgmGain || !this.bgmRuntime || this.ctx.state !== 'running') {
      return;
    }
    if (!this.status.bgmEnabled || this.status.muted) return;
    if (this.status.bgmSourceMode !== 'procedural') return;

    const now = this.ctx.currentTime;
    // Guard against burst-scheduling if browser throttled timers while hidden or lagging
    if (this.bgmNextNoteTime < now - 0.2) {
      this.bgmNextNoteTime = now + 0.025;
    }

    const track = this.bgmRuntime.getBgmTrackSpec(this.status.bgmTheme);
    const totalSteps = track.leadNotes.length;
    while (this.bgmNextNoteTime < now + BGM_SCHEDULE_AHEAD_SEC) {
      const stepDur = this.bgmRuntime.getEffectiveStepDurationSec(track, this.status.bgmIntensity);
      this.bgmRuntime.scheduleBgmStepOnGraph(
        this.ctx,
        graph,
        this.noiseBuffer,
        track,
        this.bgmStep,
        this.bgmCycle,
        this.bgmNextNoteTime,
        stepDur,
        this.status.bgmIntensity,
      );
      this.bgmNextNoteTime += stepDur;
      const nextStep = (this.bgmStep + 1) % totalSteps;
      if (nextStep === 0) {
        this.bgmCycle += 1;
      }
      this.bgmStep = nextStep;
    }
  }

  private startBgmScheduler(resetStep = false, startDelaySec = 0): void {
    if (this.bgmSchedulerTimer !== null || typeof window === 'undefined') return;
    if (resetStep) {
      this.bgmStep = 0;
      this.bgmCycle = 0;
    }
    if (!this.bgmRuntime) {
      void this.ensureBgmRuntime();
      return;
    }
    if (this.ctx) {
      const leadSec = Math.max(0.035, startDelaySec);
      this.bgmNextNoteTime = this.ctx.currentTime + leadSec;
      this.fadeInBgm(0.14, startDelaySec);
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
    this.previewRequestId += 1;
    this.manualPreviewActive = false;
    this.stopBgmScheduler();
    this.retireBgmGraph(0.08);
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying) {
      this.emit({ bgmPlaying: false, lastEvent: '停止 BGM' });
    }
  }

  stopPreviewBgm(): void {
    // Always invalidate any in-flight async previewBgm() request, even before it begins playing
    this.previewRequestId += 1;
    if (!this.manualPreviewActive) return;
    this.manualPreviewActive = false;
    this.stopBgmScheduler();
    this.retireBgmGraph(0.08);
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying) {
      this.emit({ bgmPlaying: false, lastEvent: '停止试听 BGM' });
    }
    if (
      this.ambientBgmWanted &&
      !this.battleBgmWanted &&
      this.status.bgmEnabled &&
      !this.status.muted
    ) {
      this.setAmbientBgmActive(true);
    }
  }

  async previewBgm(theme: BgmTheme, intensity: BgmIntensity = 'normal'): Promise<void> {
    if (this.status.bgmPlaying && this.status.bgmTheme === theme && this.manualPreviewActive) {
      this.stopBgm();
      return;
    }
    const requestId = ++this.previewRequestId;
    if (!this.status.bgmEnabled) {
      this.setBgmEnabled(true);
    }
    if (this.status.muted) {
      this.setMuted(false);
    }
    const [ok] = await Promise.all([this.unlock('bgm-preview'), this.ensureBgmRuntime()]);
    if (
      !ok ||
      requestId !== this.previewRequestId ||
      this.status.muted ||
      !this.status.bgmEnabled ||
      !this.isPageVisible()
    ) {
      return;
    }
    this.manualPreviewActive = true;
    this.bgmPausedByVisibility = false;
    this.emit({
      bgmTheme: theme,
      bgmIntensity: intensity,
      bgmPlaying: true,
      lastEvent: `试听 BGM：${getBgmTrackMeta(theme).name}`,
    });
    this.transitionBgmTrack(0.06, true);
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
