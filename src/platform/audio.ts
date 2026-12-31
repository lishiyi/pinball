import type { TableNumber } from '../data/biomes';
import { getBgmManifestEntry } from './bgmManifest';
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

export type ActiveBgmSource = 'file' | 'procedural' | 'none';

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
  activeBgmSource: ActiveBgmSource;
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

interface ActiveRampRollHandle {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode | null;
  gain: GainNode;
  tableNumber: TableNumber;
}

interface ActiveFileTrackHandle {
  theme: BgmTheme;
  source: AudioBufferSourceNode;
  intensityGain: GainNode;
  trackGain: GainNode;
}

interface TableSfxFlavor {
  readonly pitchMult: number;
  readonly lpfMult: number;
  readonly rollHz: number;
  readonly rollQ: number;
}

const TABLE_SFX_FLAVOR: Readonly<Record<TableNumber, TableSfxFlavor>> = {
  1: { pitchMult: 0.96, lpfMult: 0.86, rollHz: 1480, rollQ: 6.8 },
  2: { pitchMult: 1.07, lpfMult: 1.22, rollHz: 1960, rollQ: 8.0 },
  3: { pitchMult: 1.12, lpfMult: 1.32, rollHz: 2220, rollQ: 8.4 },
  4: { pitchMult: 0.89, lpfMult: 0.92, rollHz: 1260, rollQ: 6.4 },
  5: { pitchMult: 0.94, lpfMult: 1.08, rollHz: 1720, rollQ: 7.8 },
};

const AUDIO_PREFS_STORAGE_KEY = 'pokopinball:audio_prefs';
/** Lightweight timer cadence for Web Audio lookahead scheduling (40-50ms). */
const BGM_SCHEDULER_HEARTBEAT_MS = 45;
/** Future Web Audio clock window queued on each heartbeat (120ms). */
const BGM_SCHEDULE_AHEAD_SEC = 0.12;
/** Keep BGM bus noticeably below SFX bus (1.0) so impacts and skills stay crisp. */
const BGM_BUS_GAIN = 0.48;
/** Smooth crossfade window for anti-click BGM track transitions. */
const BGM_CROSSFADE_SEC = 0.28;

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

function createNoiseBuffer(ctx: AudioContext, durationSec = 0.16, pink = false): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  // Deterministic LCG noise for crisp transient & wireform rolling resonance
  let seed = pink ? 0x2f6e2b1 : 0x51a7c3d1;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    if (pink) {
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      channel[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    } else {
      channel[i] = white;
    }
  }
  return buffer;
}

function clampUnit(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmPauseDuckGain: GainNode | null = null;
  private bgmPauseFilter: BiquadFilterNode | null = null;
  private bgmPulseDuckGain: GainNode | null = null;
  private stingerGain: GainNode | null = null;
  private bgmGraph: BgmAudioGraph | null = null;
  private bgmRuntime: BgmSynthRuntime | null = null;
  private bgmRuntimePromise: Promise<BgmSynthRuntime> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private rampNoiseBuffer: AudioBuffer | null = null;
  private rampRoll: ActiveRampRollHandle | null = null;
  private activeFileTrack: ActiveFileTrackHandle | null = null;
  private readonly bgmBufferCache = new Map<BgmTheme, AudioBuffer>();
  private readonly bgmMissingCache = new Set<BgmTheme>();
  private bgmLoadRequestId = 0;
  private bgmLoadController: AbortController | null = null;
  private bgmPauseDucked = false;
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
  private jitterSeed = 0x1a2b3c4d;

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

  private pitchJitter(range = 0.05): number {
    this.jitterSeed = (Math.imul(this.jitterSeed, 1664525) + 1013904223) >>> 0;
    const unit = (this.jitterSeed / 0xffffffff) * 2 - 1;
    return 1 + unit * range;
  }

  private resolveTableNumber(tableNumber?: TableNumber): TableNumber {
    if (tableNumber) return tableNumber;
    if (this.status.bgmTheme === 'table2') return 2;
    if (this.status.bgmTheme === 'table3') return 3;
    if (this.status.bgmTheme === 'table4') return 4;
    if (this.status.bgmTheme === 'table5') return 5;
    return 1;
  }

  private getTableFlavor(tableNumber?: TableNumber): TableSfxFlavor {
    return TABLE_SFX_FLAVOR[this.resolveTableNumber(tableNumber)];
  }

  private getBgmInputNode(): AudioNode | null {
    return this.bgmPulseDuckGain ?? this.bgmGain;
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
      activeBgmSource: 'none',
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
          !this.activeFileTrack &&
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
    const bgmDest = this.getBgmInputNode();
    if (!this.ctx || !bgmDest || !this.bgmRuntime) return null;
    const initialTrack = this.bgmRuntime.getBgmTrackSpec(this.status.bgmTheme);
    this.bgmGraph = this.bgmRuntime.createBgmAudioGraph(
      this.ctx,
      bgmDest as GainNode,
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

  /**
   * Expresses combat intensity on external MP3 tracks via subtle gain lift instead of
   * `playbackRate` resampling, which pitch-shifts the entire track (+51 to +101 cents).
   */
  private getFileIntensityGain(intensity: BgmIntensity): number {
    if (intensity === 'boss_multiball') return 1.1;
    if (intensity === 'multiball') return 1.07;
    if (intensity === 'boss') return 1.05;
    return 1.0;
  }

  private syncBgmGraph(): void {
    if (this.ctx && this.activeFileTrack) {
      const now = this.ctx.currentTime;
      this.activeFileTrack.intensityGain.gain.setTargetAtTime(
        this.getFileIntensityGain(this.status.bgmIntensity),
        now,
        0.12,
      );
    }
    const graph = this.ensureBgmGraph();
    if (!this.ctx || !graph || !this.bgmRuntime) return;
    const track = this.bgmRuntime.getBgmTrackSpec(this.status.bgmTheme);
    this.bgmRuntime.syncBgmGraphParams(this.ctx, graph, track, this.status.bgmIntensity);
  }

  private fadeInBgm(durationSec = 0.24, delaySec = 0): void {
    const graph = this.ensureBgmGraph();
    if (!this.ctx || !graph || !this.bgmRuntime) return;
    const track = this.bgmRuntime.getBgmTrackSpec(this.status.bgmTheme);
    this.bgmRuntime.rampBgmFade(this.ctx, graph, track.gainScale, durationSec, undefined, delaySec);
  }

  private abortPendingBgmLoad(): void {
    this.bgmLoadRequestId += 1;
    if (this.bgmLoadController) {
      this.bgmLoadController.abort();
      this.bgmLoadController = null;
    }
  }

  /**
   * Smoothly fades out an active MP3 file track on its isolated trackGain node,
   * avoiding hard gain jumps or clicks during crossfades and stops.
   */
  private retireFileTrack(fadeOutSec = BGM_CROSSFADE_SEC): boolean {
    const oldTrack = this.activeFileTrack;
    if (!oldTrack) return false;
    this.activeFileTrack = null;
    if (!this.ctx) {
      try {
        oldTrack.source.stop();
        oldTrack.source.disconnect();
        oldTrack.intensityGain.disconnect();
        oldTrack.trackGain.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
      return true;
    }

    const now = this.ctx.currentTime;
    const dur = Math.max(0.02, fadeOutSec);
    const param = oldTrack.trackGain.gain as AudioParam & {
      cancelAndHoldAtTime?: (t: number) => AudioParam;
    };
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(now);
    } else {
      const current = Math.max(0.0001, param.value);
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
    }
    param.linearRampToValueAtTime(0.0001, now + dur);

    try {
      oldTrack.source.stop(now + dur + 0.02);
    } catch {
      // Ignore already-stopped source.
    }

    const cleanupMs = Math.ceil((dur + 0.08) * 1000);
    const timer = setTimeout(() => {
      this.retiredGraphTimers.delete(timer);
      try {
        oldTrack.source.disconnect();
        oldTrack.intensityGain.disconnect();
        oldTrack.trackGain.disconnect();
      } catch {
        // Ignore already-disconnected nodes.
      }
    }, cleanupMs);
    this.retiredGraphTimers.add(timer);
    return true;
  }

  private startFileTrack(theme: BgmTheme, buffer: AudioBuffer, fadeSec = BGM_CROSSFADE_SEC): void {
    const bgmDest = this.getBgmInputNode();
    if (!this.ctx || !bgmDest) return;

    this.stopBgmScheduler();
    this.retireBgmGraph(fadeSec);
    this.retireFileTrack(fadeSec);

    const entry = getBgmManifestEntry(theme);
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = entry.loop;
    const hasDuration = typeof buffer.duration === 'number' && Number.isFinite(buffer.duration);
    const safeStart =
      hasDuration && buffer.duration > 0 && entry.loopStart >= buffer.duration
        ? 0
        : entry.loopStart;
    source.loopStart = safeStart;
    source.loopEnd =
      hasDuration && buffer.duration > safeStart && buffer.duration < entry.loopEnd
        ? buffer.duration
        : entry.loopEnd;
    if (source.playbackRate) {
      // Always keep playbackRate locked at 1.0 so MP3 BGM never pitch-shifts on intensity changes
      source.playbackRate.setValueAtTime(1.0, now);
    }

    const intensityGain = this.ctx.createGain();
    intensityGain.gain.setValueAtTime(this.getFileIntensityGain(this.status.bgmIntensity), now);

    const trackGain = this.ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(entry.gain, now + Math.max(0.04, fadeSec));

    source.connect(intensityGain);
    intensityGain.connect(trackGain);
    trackGain.connect(bgmDest);
    source.start(now, safeStart);

    this.activeFileTrack = { theme, source, intensityGain, trackGain };
    this.emit({
      activeBgmSource: 'file',
      lastEvent: `播放 MP3：${getBgmTrackMeta(theme).name}`,
    });
  }

  private async tryLoadAndSwitchToFileTrack(
    theme: BgmTheme,
    isPreview: boolean,
    previewReqId: number,
  ): Promise<boolean> {
    if (this.bgmMissingCache.has(theme)) return false;
    const cached = this.bgmBufferCache.get(theme);
    if (cached) {
      if (
        this.ctx?.state === 'running' &&
        this.status.bgmPlaying &&
        this.status.bgmEnabled &&
        !this.status.muted &&
        this.isPageVisible() &&
        this.status.bgmTheme === theme &&
        (!isPreview || (this.manualPreviewActive && previewReqId === this.previewRequestId))
      ) {
        this.startFileTrack(theme, cached, BGM_CROSSFADE_SEC);
        return true;
      }
      return false;
    }

    if (
      typeof fetch !== 'function' ||
      !this.ctx ||
      typeof this.ctx.decodeAudioData !== 'function'
    ) {
      return false;
    }

    const activeCtx = this.ctx;
    this.abortPendingBgmLoad();
    const loadReqId = ++this.bgmLoadRequestId;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.bgmLoadController = controller;
    const entry = getBgmManifestEntry(theme);

    const isStillValid = (): boolean =>
      loadReqId === this.bgmLoadRequestId &&
      this.ctx === activeCtx &&
      activeCtx.state === 'running' &&
      this.status.bgmPlaying &&
      this.status.bgmEnabled &&
      !this.status.muted &&
      this.isPageVisible() &&
      this.status.bgmTheme === theme &&
      (!isPreview || (this.manualPreviewActive && previewReqId === this.previewRequestId));

    try {
      const response = await fetch(
        entry.url,
        controller ? { signal: controller.signal } : undefined,
      );
      if (!isStillValid()) return false;
      if (!response.ok || response.status !== 200) {
        this.bgmMissingCache.add(theme);
        return false;
      }
      const arrayBuffer = await response.arrayBuffer();
      if (!isStillValid()) return false;
      const decoded = await activeCtx.decodeAudioData(arrayBuffer);
      this.bgmBufferCache.set(theme, decoded);
      if (!isStillValid()) return false;
      this.startFileTrack(theme, decoded, BGM_CROSSFADE_SEC);
      return true;
    } catch (err) {
      if (err && typeof err === 'object' && 'name' in err && err.name === 'AbortError') {
        return false;
      }
      this.bgmMissingCache.add(theme);
      return false;
    } finally {
      if (this.bgmLoadController === controller) {
        this.bgmLoadController = null;
      }
    }
  }

  /**
   * Smoothly fades out the active BGM graph from its current gain and isolates it from
   * future tracks so already-scheduled lookahead notes never overlap a new track or click.
   */
  private retireBgmGraph(fadeOutSec = BGM_CROSSFADE_SEC): boolean {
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

  private transitionBgmTrack(
    fadeOutSec = BGM_CROSSFADE_SEC,
    resetStep = false,
    isPreview = false,
    previewReqId = this.previewRequestId,
  ): void {
    const theme = this.status.bgmTheme;
    this.abortPendingBgmLoad();

    const cachedBuffer = this.bgmBufferCache.get(theme);
    if (cachedBuffer && this.ctx && this.getBgmInputNode()) {
      this.startFileTrack(theme, cachedBuffer, fadeOutSec);
      return;
    }

    this.stopBgmScheduler();
    const hadOldFile = this.retireFileTrack(fadeOutSec);
    const hadOldGraph = this.retireBgmGraph(fadeOutSec);
    this.emit({ activeBgmSource: 'procedural' });
    this.syncBgmGraph();
    this.startBgmScheduler(resetStep, hadOldGraph || hadOldFile ? Math.min(0.12, fadeOutSec) : 0);

    if (!this.bgmMissingCache.has(theme)) {
      void this.tryLoadAndSwitchToFileTrack(theme, isPreview, previewReqId);
    }
  }

  /**
   * Momentary SFX ducking on an independent serial gain stage (`bgmPulseDuckGain`),
   * so brief dips (Leader Ult, Vault Lock, Ramp Exit) never conflict with pause-modal ducking.
   */
  pulseBgmDuck(durationSec = 0.55, targetMultiplier = 0.72): void {
    if (!this.ctx || !this.status.bgmPlaying) return;
    const clampedTarget = clampUnit(targetMultiplier, 0.18, 1.0);
    const totalDur = Math.max(0.12, durationSec);
    if (this.bgmPulseDuckGain) {
      const now = this.ctx.currentTime;
      const param = this.bgmPulseDuckGain.gain as AudioParam & {
        cancelAndHoldAtTime?: (t: number) => AudioParam;
      };
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(now);
      } else {
        param.cancelScheduledValues(now);
        param.setValueAtTime(Math.max(0.0001, param.value), now);
      }
      const attackSec = Math.min(0.045, totalDur * 0.18);
      const holdEnd = now + Math.min(totalDur * 0.45, attackSec + 0.18);
      param.linearRampToValueAtTime(clampedTarget, now + attackSec);
      param.setValueAtTime(clampedTarget, holdEnd);
      param.linearRampToValueAtTime(1.0, now + totalDur);
      return;
    }
    this.duckBgm(clampedTarget, totalDur * 0.35, totalDur * 0.65);
  }

  /**
   * Sustained pause/overlay BGM muffling on its own dedicated stage (`bgmPauseDuckGain` + LPF),
   * completely orthogonal to momentary `pulseBgmDuck()`.
   */
  setBgmDucked(ducked: boolean): void {
    this.bgmPauseDucked = ducked;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.bgmPauseDuckGain) {
      this.bgmPauseDuckGain.gain.setTargetAtTime(ducked ? 0.36 : 1.0, now, 0.055);
    }
    if (this.bgmPauseFilter) {
      this.bgmPauseFilter.frequency.setTargetAtTime(ducked ? 920 : 20000, now, 0.055);
    }
  }

  private duckBgm(duckLevel = 0.56, holdSec = 0.18, releaseSec = 0.26): void {
    if (!this.ctx || !this.status.bgmPlaying) return;
    if (this.bgmPulseDuckGain) {
      this.pulseBgmDuck(holdSec + releaseSec, duckLevel);
      return;
    }
    if (!this.bgmGraph || !this.bgmRuntime) return;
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
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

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

    // Dedicated soft SFX bus limiter keeps multiball + spinner + ramp roll punchy without distortion
    let sfxDest: AudioNode = mixDest;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const sfxLimiter = ctx.createDynamicsCompressor();
      sfxLimiter.threshold.value = -12;
      sfxLimiter.knee.value = 16;
      sfxLimiter.ratio.value = 4;
      sfxLimiter.attack.value = 0.003;
      sfxLimiter.release.value = 0.14;
      sfxLimiter.connect(mixDest);
      sfxDest = sfxLimiter;
    }

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = this.status.sfxEnabled ? 1.0 : 0;
    sfxGain.connect(sfxDest);

    const bgmGain = ctx.createGain();
    bgmGain.gain.value = this.status.bgmEnabled ? BGM_BUS_GAIN : 0;
    bgmGain.connect(mixDest);

    const bgmPauseDuckGain = ctx.createGain();
    bgmPauseDuckGain.gain.value = this.bgmPauseDucked ? 0.36 : 1.0;
    bgmPauseDuckGain.connect(bgmGain);

    let bgmPauseInput: AudioNode = bgmPauseDuckGain;
    let bgmPauseFilter: BiquadFilterNode | null = null;
    if (typeof ctx.createBiquadFilter === 'function') {
      bgmPauseFilter = ctx.createBiquadFilter();
      bgmPauseFilter.type = 'lowpass';
      bgmPauseFilter.frequency.value = this.bgmPauseDucked ? 920 : 20000;
      bgmPauseFilter.Q.value = 0.7;
      bgmPauseFilter.connect(bgmPauseDuckGain);
      bgmPauseInput = bgmPauseFilter;
    }

    const bgmPulseDuckGain = ctx.createGain();
    bgmPulseDuckGain.gain.value = 1.0;
    bgmPulseDuckGain.connect(bgmPauseInput);

    const stingerGain = ctx.createGain();
    stingerGain.gain.value = !this.status.muted && this.status.bgmEnabled ? 0.65 : 0;
    stingerGain.connect(mixDest);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.sfxGain = sfxGain;
    this.bgmGain = bgmGain;
    this.bgmPauseDuckGain = bgmPauseDuckGain;
    this.bgmPauseFilter = bgmPauseFilter;
    this.bgmPulseDuckGain = bgmPulseDuckGain;
    this.stingerGain = stingerGain;
    if (typeof ctx.createBuffer === 'function') {
      this.noiseBuffer = createNoiseBuffer(ctx, 0.16, false);
      this.rampNoiseBuffer = createNoiseBuffer(ctx, 0.45, true);
    }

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
        this.stopRampRoll(true);
        this.abortPendingBgmLoad();
        if (this.status.bgmPlaying) {
          this.stopBgmScheduler();
          this.retireBgmGraph(0.05);
          this.retireFileTrack(0.05);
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
      this.emit({
        bgmPlaying: true,
        lastEvent: `${eventPrefix} ${getBgmTrackMeta(this.status.bgmTheme).name} BGM`,
      });
      this.transitionBgmTrack(BGM_CROSSFADE_SEC, false);
    } else if (this.ambientBgmWanted && !this.manualPreviewActive) {
      this.bgmPausedByVisibility = false;
      if (this.status.bgmTheme !== 'camp' || this.status.bgmIntensity !== 'normal') {
        this.emit({ bgmTheme: 'camp', bgmIntensity: 'normal' });
      }
      this.emit({
        bgmPlaying: true,
        lastEvent: `${eventPrefix} ${CAMP_BGM_META.name} BGM`,
      });
      this.transitionBgmTrack(BGM_CROSSFADE_SEC, false);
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

      // Re-check visibility & mute after async resume resolves so quick backgrounding never steals audio
      if (!this.isPageVisible() || this.status.muted) {
        if (!this.isPageVisible() && this.ctx.state === 'running') {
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
        this.transitionBgmTrack(0.18, false, this.manualPreviewActive, this.previewRequestId);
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
      this.stopRampRoll(true);
      this.abortPendingBgmLoad();
      this.stopBgmScheduler();
      this.retireBgmGraph(0.05);
      this.retireFileTrack(0.05);
      this.emit({
        muted: true,
        bgmPlaying: false,
        activeBgmSource: 'none',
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
      this.abortPendingBgmLoad();
      this.stopBgmScheduler();
      this.retireBgmGraph(0.07);
      this.retireFileTrack(0.07);
      if (this.status.bgmPlaying || this.status.activeBgmSource !== 'none') {
        this.emit({ bgmPlaying: false, activeBgmSource: 'none' });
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
    if (!enabled) {
      this.stopRampRoll(true);
    }
    this.emit({
      sfxEnabled: enabled,
      lastEvent: enabled ? '音效已开启' : '音效已关闭',
    });
    this.syncGainNodes();
  }

  /**
   * Extension point for switching between built-in procedural synthesis and external audio files.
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
        this.transitionBgmTrack(BGM_CROSSFADE_SEC, true);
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
      this.transitionBgmTrack(BGM_CROSSFADE_SEC, true);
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
          this.transitionBgmTrack(BGM_CROSSFADE_SEC, themeChanged);
        }
      }
      return;
    }

    // Leaving active battle or pausing: stop battle BGM unless preview or camp ambience takes over.
    if (!this.manualPreviewActive && !this.ambientBgmWanted && this.status.bgmPlaying) {
      this.abortPendingBgmLoad();
      this.stopBgmScheduler();
      this.retireBgmGraph(0.25);
      this.retireFileTrack(0.25);
      this.bgmPausedByVisibility = false;
      this.emit({ bgmPlaying: false, activeBgmSource: 'none', lastEvent: '暂停战斗 BGM' });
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
          this.transitionBgmTrack(BGM_CROSSFADE_SEC, themeChanged);
        }
      }
      return;
    }

    if (this.status.bgmPlaying && this.status.bgmTheme === 'camp') {
      this.abortPendingBgmLoad();
      this.stopBgmScheduler();
      this.retireBgmGraph(0.25);
      this.retireFileTrack(0.25);
      this.bgmPausedByVisibility = false;
      this.emit({ bgmPlaying: false, activeBgmSource: 'none', lastEvent: '暂停营地 BGM' });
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
    this.stopRampRoll(true);
    this.abortPendingBgmLoad();
    if (this.status.bgmPlaying) {
      this.stopBgmScheduler();
      this.retireBgmGraph(0.08);
      this.retireFileTrack(0.08);
      this.bgmPausedByVisibility = true;
    }
  }

  resumeAfterOverlay(): void {
    if (
      this.bgmPausedByVisibility &&
      this.status.bgmPlaying &&
      this.status.bgmEnabled &&
      !this.status.muted &&
      this.isPageVisible()
    ) {
      this.bgmPausedByVisibility = false;
      this.transitionBgmTrack(0.18, false, this.manualPreviewActive, this.previewRequestId);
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

  /** Warm bouncy bumper pop with ±5% pitch jitter, velocity-mapped brightness, and table flavor. */
  playBumperPop(velocity = 0.85, tableNumber?: TableNumber): void {
    if (!this.canPlayThrottled('bumper', 28)) return;
    this.withReadySfxContext((ctx, dest) => {
      const v = clampUnit(velocity, 0.3, 1.0);
      const flavor = this.getTableFlavor(tableNumber);
      const jitter = this.pitchJitter(0.05) * flavor.pitchMult;
      const cutoff = (1600 + v * 4600) * flavor.lpfMult;
      this.scheduleSfxTone(
        ctx,
        dest,
        'triangle',
        340 * jitter,
        520 * jitter,
        0,
        0.15,
        0.31 * v,
        760 * jitter,
        cutoff,
      );
    });
  }

  /** Crisp stand-up target / echo-bumper clack with pitch jitter, velocity, and table flavor. */
  playTargetHit(velocity = 0.85, tableNumber?: TableNumber): void {
    if (!this.canPlayThrottled('target', 32)) return;
    this.withReadySfxContext((ctx, dest) => {
      const v = clampUnit(velocity, 0.3, 1.0);
      const flavor = this.getTableFlavor(tableNumber);
      const jitter = this.pitchJitter(0.05) * flavor.pitchMult;
      const cutoff = (2100 + v * 4400) * flavor.lpfMult;
      this.scheduleSfxTone(
        ctx,
        dest,
        'triangle',
        580 * jitter,
        320 * jitter,
        0,
        0.085,
        0.24 * v,
        undefined,
        cutoff,
      );
      this.scheduleSfxTone(ctx, dest, 'sine', 1160 * jitter, 880 * jitter, 0.006, 0.06, 0.11 * v);
    });
  }

  /** Crisp mechanical pinball flipper snap with subtle pitch jitter and table flavor. */
  playFlipperClick(velocity = 0.9, tableNumber?: TableNumber): void {
    if (!this.canPlayThrottled('flipper', 24)) return;
    this.withReadySfxContext((ctx, dest) => {
      const v = clampUnit(velocity, 0.3, 1.0);
      const flavor = this.getTableFlavor(tableNumber);
      const jitter = this.pitchJitter(0.045) * flavor.pitchMult;
      const cutoff = (1400 + v * 3200) * flavor.lpfMult;
      this.scheduleSfxTone(
        ctx,
        dest,
        'sine',
        220 * jitter,
        95 * jitter,
        0,
        0.075,
        0.34 * v,
        undefined,
        cutoff,
      );
    });
  }

  /** Ultra-crisp mechanical spinner flick with >=55ms anti-overlap throttle and pitch jitter. */
  playSpinnerTick(velocity = 0.8, tableNumber?: TableNumber): void {
    this.withReadySfxContext((ctx, dest) => {
      const now = ctx.currentTime;
      if (this.lastSpinnerTickTime >= 0 && now - this.lastSpinnerTickTime < 0.055) {
        return;
      }
      this.lastSpinnerTickTime = now;

      const v = clampUnit(velocity, 0.3, 1.0);
      const flavor = this.getTableFlavor(tableNumber);
      const jitter = this.pitchJitter(0.05) * flavor.pitchMult;

      this.scheduleSfxTone(ctx, dest, 'triangle', 1820 * jitter, 920 * jitter, 0, 0.028, 0.16 * v);

      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3600 * flavor.lpfMult, now);
        bp.Q.setValueAtTime(2.4, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.08 * v, now + 0.002);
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

  /** Light sparkling 2-note chime when the timed Capture Window opens on playfield. */
  playCaptureWindowOpen(): void {
    if (!this.canPlayThrottled('cwo', 200)) return;
    this.withReadySfxContext((ctx, dest) => {
      const f1 = this.getActiveScaleFreq(4, 1);
      const f2 = this.getActiveScaleFreq(7, 1);
      this.scheduleSfxTone(ctx, dest, 'sine', f1, f1 * 1.02, 0, 0.15, 0.15);
      this.scheduleSfxTone(ctx, dest, 'triangle', f2, f2 * 1.03, 0.06, 0.22, 0.17);
    });
  }

  /** Crisp celebratory harmonic chime when a main ball captures a pet via the Capture Window. */
  playCaptureWindowSuccess(): void {
    if (!this.canPlayThrottled('cws', 160)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.55, 0.2, 0.26);
      const degrees = [2, 4, 7, 9];
      degrees.forEach((deg, idx) => {
        const freq = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(ctx, dest, 'sine', freq, freq, idx * 0.045, 0.24, 0.18);
        this.scheduleSfxTone(ctx, dest, 'triangle', freq * 2, freq * 2, idx * 0.045, 0.14, 0.08);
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
    if (!this.canPlayThrottled('inv', 400)) return;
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
    lpfCutoffHz?: number,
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
    if (lpfCutoffHz !== undefined && typeof ctx.createBiquadFilter === 'function') {
      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(clampUnit(lpfCutoffHz, 300, 18000), t0);
      lpf.Q.setValueAtTime(0.8, t0);
      gain.connect(lpf);
      lpf.connect(dest);
    } else {
      gain.connect(dest);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  private scheduleNoiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    delay: number,
    dur: number,
    peak: number,
    filterType: BiquadFilterType,
    freqHz: number,
    q = 2.0,
  ): void {
    if (!this.noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, t0);
    nGain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.004, dur * 0.25));
    nGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    if (typeof ctx.createBiquadFilter === 'function') {
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freqHz, t0);
      filter.Q.setValueAtTime(q, t0);
      src.connect(filter);
      filter.connect(nGain);
    } else {
      src.connect(nGain);
    }
    nGain.connect(dest);
    src.start(t0);
    src.stop(t0 + dur + 0.01);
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

  /** Multi-stage cathedral bell toll, arena collapse/shatter & harmonic swell for Table 5 phase transformations. */
  playBelfryBellToll(nextPhase: 2 | 3 = 2): void {
    if (!this.canPlayThrottled('belfry-bell', 180)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.45, 0.3, 0.55);
      // Crisp HP-bar shatter transient
      this.scheduleNoiseBurst(ctx, dest, 0, 0.08, 0.22, 'bandpass', 2600, 2.4);
      // Deep cathedral bronze bell toll
      this.scheduleSfxTone(ctx, dest, 'triangle', 146.83, 145.5, 0, 0.85, 0.36);
      this.scheduleSfxTone(ctx, dest, 'sine', 293.66, 292.0, 0.008, 0.65, 0.24);
      this.scheduleSfxTone(ctx, dest, 'sine', 704.8, 698.0, 0.012, 0.42, 0.16);
      if (nextPhase === 3) {
        // P2 -> P3: double ominous midnight bell toll + sky-shatter chimes + crimson organ fifth
        this.scheduleSfxTone(ctx, dest, 'triangle', 130.81, 129.0, 0.36, 0.9, 0.38);
        this.scheduleSfxTone(ctx, dest, 'sine', 261.63, 259.5, 0.37, 0.72, 0.24);
        this.scheduleNoiseBurst(ctx, dest, 0.42, 0.18, 0.22, 'highpass', 1800, 1.4);
        this.scheduleSfxTone(ctx, dest, 'sawtooth', 73.42, 65.41, 0.52, 0.78, 0.18);
        this.scheduleSfxTone(ctx, dest, 'triangle', 392.0, 783.99, 0.78, 0.45, 0.16);
        this.scheduleSfxTone(ctx, dest, 'sine', 587.33, 1174.66, 0.86, 0.42, 0.14);
      } else {
        // P1 -> P2: stone floor collapse rumble + meshing brass gear grind + amethyst chord
        this.scheduleNoiseBurst(ctx, dest, 0.24, 0.36, 0.24, 'lowpass', 420, 1.2);
        this.scheduleSfxTone(ctx, dest, 'sawtooth', 98.0, 76.0, 0.28, 0.44, 0.16);
        this.scheduleSfxTone(ctx, dest, 'triangle', 329.63, 659.25, 0.62, 0.36, 0.15);
        this.scheduleSfxTone(ctx, dest, 'sine', 493.88, 987.77, 0.7, 0.38, 0.13);
      }
    });
  }

  /** Crisp metallic spark clang for Table 5 P2 Sawtooth Posts & P3 Astral Obelisks. */
  playBelfryFixtureClash(isInterrupt = false): void {
    if (!this.canPlayThrottled('belfry-fixture', 65)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleNoiseBurst(
        ctx,
        dest,
        0,
        0.035,
        0.14,
        'bandpass',
        isInterrupt ? 3200 : 2100,
        2.8,
      );
      this.scheduleSfxTone(
        ctx,
        dest,
        'square',
        isInterrupt ? 740 : 420,
        isInterrupt ? 1120 : 260,
        0,
        0.09,
        0.16,
      );
      if (isInterrupt) {
        this.scheduleSfxTone(ctx, dest, 'triangle', 880, 1320, 0.02, 0.18, 0.18);
      }
    });
  }

  /** High-impact crystalline shatter + bell resonance for Table 5 Phase 3 Weakpoint Breach strike. */
  playWeakpointBreach(): void {
    if (!this.canPlayThrottled('belfry-breach', 120)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.duckBgm(0.52, 0.18, 0.28);
      this.scheduleNoiseBurst(ctx, dest, 0, 0.055, 0.2, 'bandpass', 2400, 2.2);
      this.scheduleSfxTone(ctx, dest, 'sawtooth', 176, 68, 0, 0.26, 0.32);
      this.scheduleSfxTone(ctx, dest, 'triangle', 587.33, 1174.66, 0.012, 0.22, 0.22);
      this.scheduleSfxTone(ctx, dest, 'sine', 1396.91, 1760, 0.032, 0.28, 0.18);
    });
  }

  /**
   * Stage 1 Elevated Ramp SFX: crisp metallic ramp-mouth impact transient + upward sweep.
   * Pitch climbs in semitone steps with comboCount (capped at 6 levels).
   */
  playRampEnter(comboCount = 0, tableNumber?: TableNumber): void {
    if (!this.canPlayThrottled('ramp-enter', 70)) return;
    this.withReadySfxContext((ctx, dest) => {
      const semitoneStep = Math.min(6, Math.max(0, Math.round(comboCount)));
      const flavor = this.getTableFlavor(tableNumber);
      const pitchMult = 2 ** (semitoneStep / 12) * flavor.pitchMult;
      // Metallic ramp-mouth strike transient
      this.scheduleNoiseBurst(ctx, dest, 0, 0.028, 0.12, 'bandpass', 2850 * flavor.lpfMult, 3.2);
      this.scheduleSfxTone(ctx, dest, 'square', 980 * pitchMult, 620 * pitchMult, 0, 0.032, 0.11);
      // Rising wireform climb sweep
      this.scheduleSfxTone(
        ctx,
        dest,
        'triangle',
        330 * pitchMult,
        820 * pitchMult,
        0.006,
        0.17,
        0.2,
      );
      this.scheduleSfxTone(ctx, dest, 'sine', 660 * pitchMult, 1380 * pitchMult, 0.018, 0.15, 0.14);
    });
  }

  /**
   * Stage 2 Elevated Ramp SFX: continuous steel-ball wireform rail rolling resonance.
   * Always cleans up any existing rolling handle first so repeated calls can never leak.
   */
  startRampRoll(tableNumber?: TableNumber): void {
    if (!this.status.sfxEnabled || this.status.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;

    this.stopRampRoll(true);

    if (!this.rampNoiseBuffer && typeof ctx.createBuffer === 'function') {
      this.rampNoiseBuffer = createNoiseBuffer(ctx, 0.45, true);
    }
    const buffer = this.rampNoiseBuffer ?? this.noiseBuffer;
    if (!buffer) return;

    const resolvedTable = this.resolveTableNumber(tableNumber);
    const flavor = this.getTableFlavor(resolvedTable);
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    let filter: BiquadFilterNode | null = null;
    if (typeof ctx.createBiquadFilter === 'function') {
      filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(flavor.rollHz, now);
      filter.Q.setValueAtTime(flavor.rollQ, now);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.032);

    if (filter) {
      source.connect(filter);
      filter.connect(gain);
    } else {
      source.connect(gain);
    }
    gain.connect(this.sfxGain);
    source.start(now);

    this.rampRoll = { source, filter, gain, tableNumber: resolvedTable };
  }

  /** Smoothly modulates active wireform rail rolling pitch and volume by ball speed & elevation. */
  updateRampRoll(speedRatio: number, elevationZ: number): void {
    if (!this.ctx || !this.rampRoll) return;
    const now = this.ctx.currentTime;
    const speed = clampUnit(speedRatio, 0.2, 1.5);
    const z = clampUnit(elevationZ, 0, 1);
    const flavor = this.getTableFlavor(this.rampRoll.tableNumber);

    if (this.rampRoll.filter) {
      const targetFreq = flavor.rollHz * (0.72 + speed * 0.56 + z * 0.26);
      this.rampRoll.filter.frequency.setTargetAtTime(clampUnit(targetFreq, 600, 5400), now, 0.03);
    }
    const targetGain = clampUnit(0.04 + speed * 0.085 + z * 0.035, 0.02, 0.19);
    this.rampRoll.gain.gain.setTargetAtTime(targetGain, now, 0.03);
  }

  /**
   * Immediately releases the active ramp-roll handle with a ~45ms click-free fadeout,
   * followed by `stop()` and `disconnect()` to guarantee zero lingering background hum.
   */
  stopRampRoll(immediate = false): void {
    const handle = this.rampRoll;
    if (!handle) return;
    this.rampRoll = null;

    const fadeSec = immediate ? 0.015 : 0.045;
    const disconnectAll = () => {
      try {
        handle.source.disconnect();
        handle.filter?.disconnect();
        handle.gain.disconnect();
      } catch {
        // Ignore already-disconnected nodes.
      }
    };

    if (!this.ctx) {
      try {
        handle.source.stop();
      } catch {
        // Ignore already-stopped source.
      }
      disconnectAll();
      return;
    }

    const now = this.ctx.currentTime;
    const param = handle.gain.gain as AudioParam & {
      cancelAndHoldAtTime?: (t: number) => AudioParam;
    };
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(Math.max(0.0001, param.value), now);
    }
    param.linearRampToValueAtTime(0.0001, now + fadeSec);

    try {
      handle.source.stop(now + fadeSec + 0.01);
    } catch {
      // Ignore already-stopped source.
    }

    const cleanupDelayMs = Math.ceil((fadeSec + 0.03) * 1000);
    const timer = setTimeout(() => {
      this.retiredGraphTimers.delete(timer);
      disconnectAll();
    }, cleanupDelayMs);
    this.retiredGraphTimers.add(timer);
  }

  /** Stage 3 Elevated Ramp SFX: descending slide + dull thud on half-ramp reject. */
  playRampReject(): void {
    if (!this.canPlayThrottled('ramp-reject', 90)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'triangle', 490, 210, 0, 0.11, 0.18);
      this.scheduleSfxTone(ctx, dest, 'sine', 165, 88, 0.025, 0.09, 0.19);
      this.scheduleNoiseBurst(ctx, dest, 0.02, 0.045, 0.07, 'lowpass', 720, 1.1);
    });
  }

  /**
   * Stage 4 Elevated Ramp SFX: crisp steel-ball inlane landing "clack" + bright chord chime
   * signaling Ramp Surge activation, paired with brief BGM ducking.
   */
  playRampExit(comboCount = 1): void {
    if (!this.canPlayThrottled('ramp-complete', 75)) return;
    this.withReadySfxContext((ctx, dest) => {
      const isTriple = comboCount > 0 && comboCount % 3 === 0;
      const degrees = isTriple ? [0, 4, 7, 11] : [0, 4, 7];
      // Crisp metallic landing click-clack onto playfield inlane
      this.scheduleNoiseBurst(ctx, dest, 0, 0.026, 0.13, 'bandpass', 2400, 2.6);
      this.scheduleSfxTone(ctx, dest, 'triangle', 260, 115, 0, 0.055, 0.22);
      // Brief BGM duck so the ramp-surge chord pops cleanly
      this.pulseBgmDuck(isTriple ? 0.58 : 0.42, isTriple ? 0.68 : 0.78);
      degrees.forEach((deg, i) => {
        const f = this.getActiveScaleFreq(deg, isTriple ? 2 : 1);
        this.scheduleSfxTone(
          ctx,
          dest,
          'sine',
          f,
          f * 1.03,
          0.018 + i * 0.034,
          isTriple ? 0.22 : 0.16,
          isTriple ? 0.21 : 0.18,
        );
      });
    });
  }

  /** Backward-compatible alias for Stage 4 Elevated Ramp exit chime. */
  playRampComplete(comboCount = 1): void {
    this.playRampExit(comboCount);
  }

  /** Crisp mechanical drop-target clack; pitch steps higher for 1/2/3 knocked down (remaining 2 -> 1 -> 0). */
  playVaultTargetDrop(remainingUp = 2): void {
    if (!this.canPlayThrottled('vault-target-drop', 50)) return;
    this.withReadySfxContext((ctx, dest) => {
      const knockedCount = Math.max(1, Math.min(3, 3 - Math.round(remainingUp)));
      const pitchMult = 2 ** (((knockedCount - 1) * 2) / 12);
      const baseFreq = 540 * pitchMult;
      this.scheduleNoiseBurst(ctx, dest, 0, 0.026, 0.1, 'bandpass', 2100 * pitchMult, 2.2);
      this.scheduleSfxTone(ctx, dest, 'triangle', baseFreq * 1.38, baseFreq * 0.62, 0, 0.07, 0.21);
      this.scheduleSfxTone(ctx, dest, 'sine', baseFreq * 0.92, baseFreq * 0.46, 0.018, 0.075, 0.15);
    });
  }

  /** Crisp electromagnetic solenoid snap + spring twang for outlane kickback rescue. */
  playKickbackSolenoid(): void {
    if (!this.canPlayThrottled('kickback-solenoid', 90)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'square', 220, 740, 0, 0.055, 0.16);
      this.scheduleSfxTone(ctx, dest, 'triangle', 340, 980, 0.014, 0.11, 0.2);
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

  /** Heavy sliding iron gate low-frequency mechanical rumble + chime when all 3 vault targets clear. */
  playVaultGateOpen(): void {
    if (!this.canPlayThrottled('vault-gate-open', 140)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleNoiseBurst(ctx, dest, 0, 0.24, 0.14, 'lowpass', 380, 1.4);
      this.scheduleSfxTone(ctx, dest, 'sawtooth', 92, 148, 0, 0.28, 0.18, 124, 520);
      this.scheduleSfxTone(ctx, dest, 'triangle', 190, 360, 0.06, 0.22, 0.17);
      const f = this.getActiveScaleFreq(7, 1);
      this.scheduleSfxTone(ctx, dest, 'sine', f, f * 1.04, 0.16, 0.2, 0.18);
    });
  }

  /** Magnetic vault capture hum + solid mechanical latch into the ball storage slot. */
  playVaultLock(slotNumber = 1): void {
    if (!this.canPlayThrottled('vault-lock', 120)) return;
    this.withReadySfxContext((ctx, dest) => {
      const pitchBoost = slotNumber >= 2 ? 1.18 : 1;
      this.pulseBgmDuck(0.45, 0.74);
      // Magnetic suction hum rising smoothly into latch
      this.scheduleSfxTone(ctx, dest, 'sine', 190 * pitchBoost, 480 * pitchBoost, 0, 0.19, 0.18);
      this.scheduleSfxTone(
        ctx,
        dest,
        'sawtooth',
        140 * pitchBoost,
        320 * pitchBoost,
        0.01,
        0.16,
        0.08,
        undefined,
        780,
      );
      // Mechanical latch clack
      this.scheduleNoiseBurst(ctx, dest, 0.12, 0.028, 0.11, 'bandpass', 1800, 2.5);
      this.scheduleSfxTone(
        ctx,
        dest,
        'triangle',
        860 * pitchBoost,
        520 * pitchBoost,
        0.12,
        0.08,
        0.2,
      );
      const f = this.getActiveScaleFreq(slotNumber >= 2 ? 7 : 4, 1);
      this.scheduleSfxTone(ctx, dest, 'sine', f, f * 1.02, 0.16, 0.18, 0.17);
    });
  }

  /** Sequential multiball solenoid ejection bursts + triumphant dual-horn launch fanfare. */
  playVaultMultiball(): void {
    if (!this.canPlayThrottled('vault-multiball', 220)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.pulseBgmDuck(0.68, 0.66);
      // Staggered sequential ball-ejection solenoid bursts
      [0, 0.085, 0.17].forEach((offset, idx) => {
        const lift = 1 + idx * 0.14;
        this.scheduleNoiseBurst(ctx, dest, offset, 0.032, 0.11, 'bandpass', 1900 * lift, 2.0);
        this.scheduleSfxTone(ctx, dest, 'square', 210 * lift, 680 * lift, offset, 0.055, 0.13);
      });
      const degrees = [0, 4, 7, 11, 14];
      degrees.forEach((deg, i) => {
        const f = this.getActiveScaleFreq(deg, 1);
        this.scheduleSfxTone(
          ctx,
          dest,
          'sawtooth',
          f * 0.5,
          f * 0.505,
          0.04 + i * 0.048,
          0.22,
          0.11,
        );
        this.scheduleSfxTone(ctx, dest, 'triangle', f, f * 1.03, 0.04 + i * 0.048, 0.24, 0.19);
      });
    });
  }

  /** Bright Vault Jackpot bounty chord + metallic coin burst. */
  playVaultJackpot(): void {
    if (!this.canPlayThrottled('vault-jackpot', 140)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.pulseBgmDuck(0.48, 0.72);
      this.scheduleNoiseBurst(ctx, dest, 0, 0.03, 0.1, 'bandpass', 3200, 3.0);
      [0, 4, 7, 12].forEach((deg, i) => {
        const f = this.getActiveScaleFreq(deg, 2);
        this.scheduleSfxTone(ctx, dest, 'triangle', f, f * 1.02, i * 0.038, 0.22, 0.19);
        this.scheduleSfxTone(ctx, dest, 'sine', f * 1.5, f * 1.52, i * 0.038 + 0.01, 0.16, 0.1);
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

  /** Crisp mechanical wire-gate flip + latch click when the lower launch diverter feeds the lower deck. */
  playLowerLaunchDiverter(sweetSpot = false): void {
    if (!this.canPlayThrottled('lower-launch-divert', 80)) return;
    this.withReadySfxContext((ctx, dest) => {
      this.scheduleSfxTone(ctx, dest, 'square', 420, 780, 0, 0.032, 0.11);
      this.scheduleSfxTone(ctx, dest, 'triangle', 920, 1340, 0.012, 0.07, 0.15);
      if (sweetSpot) {
        this.scheduleSfxTone(ctx, dest, 'sine', 1320, 1760, 0.03, 0.11, 0.14);
      }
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
    if (!this.status.bgmEnabled || this.status.muted || this.activeFileTrack) return;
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
      this.fadeInBgm(0.24, startDelaySec);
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
    this.abortPendingBgmLoad();
    this.stopBgmScheduler();
    this.retireBgmGraph(0.22);
    this.retireFileTrack(0.22);
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying || this.status.activeBgmSource !== 'none') {
      this.emit({ bgmPlaying: false, activeBgmSource: 'none', lastEvent: '停止 BGM' });
    }
  }

  stopPreviewBgm(): void {
    // Always invalidate any in-flight async previewBgm() & MP3 fetch request immediately
    this.previewRequestId += 1;
    this.abortPendingBgmLoad();
    if (!this.manualPreviewActive) return;
    this.manualPreviewActive = false;
    this.stopBgmScheduler();
    this.retireBgmGraph(0.2);
    this.retireFileTrack(0.2);
    this.bgmPausedByVisibility = false;
    if (this.status.bgmPlaying || this.status.activeBgmSource !== 'none') {
      this.emit({ bgmPlaying: false, activeBgmSource: 'none', lastEvent: '停止试听 BGM' });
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
    this.abortPendingBgmLoad();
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
    this.transitionBgmTrack(BGM_CROSSFADE_SEC, true, true, requestId);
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
