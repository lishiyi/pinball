import { useEffect, useRef, useState } from 'react';
import { UpdateBanner } from './components/UpdateBanner';
import { type AudioStatus, audioEngine } from './engine/audio';
import {
  installPinballDebugProbe,
  isDebugQueryEnabled,
  type PinballDebugSnapshot,
  type TableHeightOption,
} from './game/debugProbe';
import { type UpdateState, updateManager } from './game/updateManager';
import { zhCN } from './locales/zh-CN';

type M0Tab = 'checklist' | 'stage';

interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  standalone: boolean;
  safeTop: number;
  safeBottom: number;
  safeLeft: number;
  safeRight: number;
}

const TABLE_WIDTH = 360;
const HEIGHT_OPTIONS: readonly TableHeightOption[] = [540, 600, 620];

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(nav.standalone) || window.matchMedia('(display-mode: standalone)').matches;
}

export function App() {
  const [activeTab, setActiveTab] = useState<M0Tab>('checklist');
  const [tableHeight, setTableHeight] = useState<TableHeightOption>(600);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>(() => audioEngine.getStatus());
  const [updateState, setUpdateState] = useState<UpdateState>(() => updateManager.getState());
  const [isLandscapeBlocked, setIsLandscapeBlocked] = useState(false);
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);
  const [metrics, setMetrics] = useState<ViewportMetrics>({
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 844,
    dpr: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
    standalone: detectStandaloneMode(),
    safeTop: 0,
    safeBottom: 0,
    safeLeft: 0,
    safeRight: 0,
  });

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const safeProbeRef = useRef<HTMLDivElement | null>(null);
  const leftPointersRef = useRef<Set<number>>(new Set());
  const rightPointersRef = useRef<Set<number>>(new Set());
  const [stageBox, setStageBox] = useState({ width: 360, height: 520 });

  useEffect(() => {
    const unsubAudio = audioEngine.subscribe(setAudioStatus);
    const unsubUpdate = updateManager.subscribe(setUpdateState);
    return () => {
      unsubAudio();
      unsubUpdate();
    };
  }, []);

  useEffect(() => {
    const readMetrics = () => {
      const probe = safeProbeRef.current;
      const computed = probe ? window.getComputedStyle(probe) : null;
      setMetrics({
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        standalone: detectStandaloneMode(),
        safeTop: computed ? Math.round(parseFloat(computed.paddingTop) || 0) : 0,
        safeBottom: computed ? Math.round(parseFloat(computed.paddingBottom) || 0) : 0,
        safeLeft: computed ? Math.round(parseFloat(computed.paddingLeft) || 0) : 0,
        safeRight: computed ? Math.round(parseFloat(computed.paddingRight) || 0) : 0,
      });
    };

    const landscapeQuery = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
    const syncLandscape = () => {
      const blocked = landscapeQuery.matches;
      setIsLandscapeBlocked(blocked);
      if (blocked) {
        audioEngine.pauseAllForOverlay();
      } else {
        audioEngine.resumeAfterOverlay();
      }
    };

    readMetrics();
    syncLandscape();

    window.addEventListener('resize', readMetrics);
    window.addEventListener('orientationchange', readMetrics);
    landscapeQuery.addEventListener('change', syncLandscape);
    return () => {
      window.removeEventListener('resize', readMetrics);
      window.removeEventListener('orientationchange', readMetrics);
      landscapeQuery.removeEventListener('change', syncLandscape);
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'stage') return;
    const node = stageContainerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setStageBox({
        width: Math.max(1, Math.floor(entry.contentRect.width)),
        height: Math.max(1, Math.floor(entry.contentRect.height)),
      });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [activeTab]);

  // Exact aspect-fit formula from PLAN.md: scale = min(availW / tableW, availH / tableH)
  const scale = Math.min(stageBox.width / TABLE_WIDTH, stageBox.height / tableHeight);
  const fittedW = Math.floor(TABLE_WIDTH * scale);
  const fittedH = Math.floor(tableHeight * scale);

  const debugSnapshotRef = useRef<PinballDebugSnapshot | null>(null);
  debugSnapshotRef.current = {
    milestone: 'M0',
    phase: activeTab === 'stage' ? 'm0-stage' : 'm0-checklist',
    debugEnabled: isDebugQueryEnabled(),
    viewport: {
      width: metrics.width,
      height: metrics.height,
      dpr: metrics.dpr,
      standalone: metrics.standalone,
      isLandscapeBlocked,
      safeTop: metrics.safeTop,
      safeBottom: metrics.safeBottom,
      safeLeft: metrics.safeLeft,
      safeRight: metrics.safeRight,
    },
    stage: {
      tableWidth: TABLE_WIDTH,
      tableHeight,
      availWidth: stageBox.width,
      availHeight: stageBox.height,
      scale,
      fittedW,
      fittedH,
      leftPressed,
      rightPressed,
    },
    audio: {
      state: audioStatus.state,
      unlocked: audioStatus.unlocked,
      bgmPlaying: audioStatus.bgmPlaying,
      audioSessionType: audioStatus.audioSessionType,
    },
    pwa: {
      currentBuildId: updateState.currentBuildId,
      remoteBuildId: updateState.remoteBuildId,
      updatePath: updateState.updatePath,
      bannerVisible: updateState.bannerVisible,
    },
    physics: null,
  };

  useEffect(() => {
    return installPinballDebugProbe(() => debugSnapshotRef.current!, {
      setTableHeight: (height) => setTableHeight(height),
      setPhase: (phase) => {
        if (phase === 'm0-stage') setActiveTab('stage');
        else if (phase === 'm0-checklist') setActiveTab('checklist');
      },
    });
  }, []);

  const iconUrl = updateManager.resolveMediaUrl('assets/icons/icon-192.png');

  const handleZonePointerDown = (
    side: 'left' | 'right',
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const set = side === 'left' ? leftPointersRef.current : rightPointersRef.current;
    const wasEmpty = set.size === 0;
    set.add(event.pointerId);
    if (side === 'left') setLeftPressed(true);
    else setRightPressed(true);
    if (wasEmpty) {
      audioEngine.playFlipperClick();
    }
  };

  const handleZonePointerUp = (
    side: 'left' | 'right',
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    const set = side === 'left' ? leftPointersRef.current : rightPointersRef.current;
    set.delete(event.pointerId);
    if (side === 'left') setLeftPressed(set.size > 0);
    else setRightPressed(set.size > 0);
  };

  return (
    <div className="app-shell">
      <div ref={safeProbeRef} className="safe-area-probe" aria-hidden="true" />

      {/* Top Safe Area + Compact 44px Top Bar */}
      <header
        className="shrink-0 border-b border-white/10 bg-[#24182c]/85 backdrop-blur-sm"
        style={{ paddingTop: 'var(--safe-top)' }}
      >
        <div className="flex h-[44px] items-center justify-between px-3">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={iconUrl}
              alt={zhCN.app.name}
              className="h-7 w-7 shrink-0 rounded-lg border border-[#ffbe55]/70 object-cover"
            />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-sm font-extrabold tracking-wide text-[#fff8ec]">
                  {zhCN.app.name}
                </h1>
                <span className="shrink-0 rounded-full bg-[#ffbe55]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#ffbe55]">
                  {zhCN.app.milestoneBadge}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => audioEngine.toggleMuted()}
            aria-label={audioStatus.muted ? '取消静音' : '静音'}
            className="sticker-btn shrink-0 bg-[#fff8ec] px-2.5 py-1 text-xs font-extrabold text-[#462c49]"
          >
            {audioStatus.muted ? '🔇 静音' : '🔊 音效'}
          </button>
        </div>
      </header>

      {/* Main Content Area (Middle Stage / Diagnostics) */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeTab === 'checklist' ? (
          <div className="touch-scroll flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {/* iOS Safari non-standalone install tip */}
            {!metrics.standalone && (
              <section className="rounded-2xl border-2 border-[#ffbe55]/60 bg-[#3f2a4c]/90 px-3 py-2.5 text-[#fff8ec]">
                <p className="text-xs font-extrabold text-[#ffbe55]">📱 {zhCN.iosInstall.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#f7ebd4]/90">
                  {zhCN.iosInstall.body}
                </p>
              </section>
            )}

            {/* Web Audio Unlock & Synthesizer Verification Card */}
            <section className="sticker-card p-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-extrabold">🎵 {zhCN.m0.audioSectionTitle}</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    audioStatus.unlocked
                      ? 'bg-[#5bd1a4]/30 text-[#195941]'
                      : 'bg-[#ff7b6b]/25 text-[#8a251b]'
                  }`}
                >
                  {audioStatus.state}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[#462c49]/80">{zhCN.m0.audioHint}</p>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void audioEngine.unlock('button')}
                  className={`sticker-btn px-2.5 py-2 text-xs font-extrabold ${
                    audioStatus.unlocked
                      ? 'bg-[#5bd1a4] text-[#23152a]'
                      : 'bg-[#ffbe55] text-[#23152a]'
                  }`}
                >
                  {audioStatus.unlocked ? `✅ ${zhCN.m0.btnUnlocked}` : `🔓 ${zhCN.m0.btnUnlock}`}
                </button>
                <button
                  type="button"
                  onClick={() => void audioEngine.togglePreviewBgm()}
                  className={`sticker-btn px-2.5 py-2 text-xs font-extrabold ${
                    audioStatus.bgmPlaying
                      ? 'bg-[#ff7b6b] text-white'
                      : 'bg-[#b58cff] text-[#23152a]'
                  }`}
                >
                  {audioStatus.bgmPlaying ? `⏹ ${zhCN.m0.btnBgmOn}` : `🎶 ${zhCN.m0.btnBgmOff}`}
                </button>
              </div>

              <div className="mt-2 grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => audioEngine.playBumperPop()}
                  className="sticker-btn bg-[#ffe0d6] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  🍄 {zhCN.m0.btnBumper}
                </button>
                <button
                  type="button"
                  onClick={() => audioEngine.playFlipperClick()}
                  className="sticker-btn bg-[#e9ddff] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  🏓 {zhCN.m0.btnFlipper}
                </button>
                <button
                  type="button"
                  onClick={() => audioEngine.playCoinChime()}
                  className="sticker-btn bg-[#fff0b8] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  ⭐ {zhCN.m0.btnCoin}
                </button>
                <button
                  type="button"
                  onClick={() => audioEngine.playCaptureHeart()}
                  className="sticker-btn bg-[#ffd9ec] px-1 py-1.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  💖 {zhCN.m0.btnCapture}
                </button>
              </div>

              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#462c49]/75">
                <span>audioSession: {audioStatus.audioSessionType}</span>
                <span>采样率: {audioStatus.sampleRate ? `${audioStatus.sampleRate}Hz` : '--'}</span>
                <span>最近事件: {audioStatus.lastEvent}</span>
              </div>
            </section>

            {/* PWA, Safe Area & Incremental Update Diagnostics Card */}
            <section className="sticker-card p-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-extrabold">🛡️ {zhCN.m0.envSectionTitle}</h2>
                <button
                  type="button"
                  disabled={updateState.checking}
                  onClick={() => void updateManager.checkForUpdate(true)}
                  className="sticker-btn bg-[#f7ebd4] px-2 py-1 text-[10px] font-extrabold text-[#462c49] disabled:opacity-60"
                >
                  {updateState.checking ? zhCN.update.checking : zhCN.update.checkNow}
                </button>
              </div>

              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
                  <dt className="opacity-75">运行模式</dt>
                  <dd className="font-extrabold">
                    {metrics.standalone ? '主屏幕全屏' : '浏览器模式'}
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
                  <dt className="opacity-75">视口 / DPR</dt>
                  <dd className="font-extrabold">
                    {metrics.width}×{metrics.height} @{metrics.dpr}x
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
                  <dt className="opacity-75">顶部/底部安全区</dt>
                  <dd className="font-extrabold">
                    {metrics.safeTop}px / {metrics.safeBottom}px
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
                  <dt className="opacity-75">持久化存储</dt>
                  <dd className="font-extrabold">
                    {updateState.storagePersisted === null
                      ? '检测中'
                      : updateState.storagePersisted
                        ? '已授权'
                        : '默认配额'}
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
                  <dt className="opacity-75">SW 状态</dt>
                  <dd className="font-extrabold">
                    {updateState.swControlling
                      ? '控制中'
                      : updateState.swRegistered
                        ? '已注册'
                        : '未启用'}
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg bg-[#f7ebd4]/80 px-2 py-1">
                  <dt className="opacity-75">Build ID</dt>
                  <dd className="truncate font-mono text-[10px] font-bold">
                    {updateState.currentBuildId ?? 'dev'}
                  </dd>
                </div>
              </dl>

              {(updateState.lastPruneSummary || updateState.lastCheckedAt) && (
                <p className="mt-2 text-[10px] text-[#462c49]/75">
                  {updateState.lastCheckedAt ? `上次检查 ${updateState.lastCheckedAt}` : ''}
                  {updateState.lastPruneSummary ? ` · ${updateState.lastPruneSummary}` : ''}
                </p>
              )}
            </section>
          </div>
        ) : (
          /* Aspect-fit Pinball Playfield Safe-Area Preview (360 x 540/600/620) */
          <div className="flex min-h-0 flex-1 flex-col px-2 pt-2">
            <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-bold text-[#f7ebd4]/90">
                台面尺寸: 360×{tableHeight} (缩放 {scale.toFixed(2)}×)
              </span>
              <div className="flex gap-1">
                {HEIGHT_OPTIONS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setTableHeight(h)}
                    className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold ${
                      tableHeight === h
                        ? 'border-[#ffbe55] bg-[#ffbe55] text-[#23152a]'
                        : 'border-white/25 bg-white/10 text-[#fff8ec]'
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            <div
              ref={stageContainerRef}
              className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
            >
              <div
                className="touch-canvas relative flex flex-col justify-between overflow-hidden rounded-[22px] border-[3px] border-[#ffbe55]/85 bg-gradient-to-b from-[#3d294a] via-[#342240] to-[#271931] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                style={{ width: `${fittedW}px`, height: `${fittedH}px` }}
              >
                <div className="pointer-events-none px-3 pt-3 text-center">
                  <span className="inline-block rounded-full bg-[#5bd1a4]/20 px-2.5 py-0.5 text-[10px] font-extrabold text-[#5bd1a4]">
                    等比内接安全框 · {fittedW}×{fittedH}px
                  </span>
                  <p className="mt-1.5 text-[10px] leading-relaxed text-[#f7ebd4]/80">
                    {zhCN.m0.stagePreviewHint}
                  </p>
                </div>

                {/* Decorative bumper preview button */}
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onPointerDown={() => audioEngine.playBumperPop()}
                    className="sticker-btn flex h-16 w-16 items-center justify-center rounded-full bg-[#ff7b6b] text-2xl shadow-[0_4px_0_#462c49]"
                    aria-label="测试蘑菇弹跳器"
                  >
                    🍄
                  </button>
                </div>

                {/* Dual-thumb touch test zones (touch-action: none) */}
                <div className="grid h-28 grid-cols-2 gap-2 p-2.5">
                  <div
                    onPointerDown={(e) => handleZonePointerDown('left', e)}
                    onPointerUp={(e) => handleZonePointerUp('left', e)}
                    onPointerCancel={(e) => handleZonePointerUp('left', e)}
                    className={`flex flex-col items-center justify-center rounded-2xl border-2 text-center text-[11px] font-extrabold transition-colors ${
                      leftPressed
                        ? 'border-[#ffbe55] bg-[#ffbe55]/30 text-[#fff8ec]'
                        : 'border-dashed border-white/25 bg-white/5 text-[#f7ebd4]/80'
                    }`}
                  >
                    <span>⬅️ {zhCN.m0.leftZone}</span>
                    <span className="mt-0.5 text-[10px] opacity-80">
                      {leftPressed ? '抬板中 (托球)' : '按住测试'}
                    </span>
                  </div>
                  <div
                    onPointerDown={(e) => handleZonePointerDown('right', e)}
                    onPointerUp={(e) => handleZonePointerUp('right', e)}
                    onPointerCancel={(e) => handleZonePointerUp('right', e)}
                    className={`flex flex-col items-center justify-center rounded-2xl border-2 text-center text-[11px] font-extrabold transition-colors ${
                      rightPressed
                        ? 'border-[#5bd1a4] bg-[#5bd1a4]/30 text-[#fff8ec]'
                        : 'border-dashed border-white/25 bg-white/5 text-[#f7ebd4]/80'
                    }`}
                  >
                    <span>{zhCN.m0.rightZone} ➡️</span>
                    <span className="mt-0.5 text-[10px] opacity-80">
                      {rightPressed ? '抬板中 (托球)' : '按住测试'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <UpdateBanner state={updateState} onApply={() => void updateManager.applyUpdate()} />
      </main>

      {/* Bottom Squad Bar (76px + Safe Area Bottom) */}
      <footer
        className="shrink-0 border-t border-white/10 bg-[#24182c]/92 backdrop-blur-sm"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex h-[76px] items-center justify-between gap-2 px-3">
          <button
            type="button"
            onClick={() => setActiveTab('checklist')}
            className={`sticker-btn flex h-12 flex-1 items-center justify-center gap-1.5 text-xs font-extrabold ${
              activeTab === 'checklist'
                ? 'bg-[#ffbe55] text-[#23152a]'
                : 'bg-[#3b2747] text-[#fff8ec]'
            }`}
          >
            <span>🧪</span>
            <span>{zhCN.m0.tabChecklist}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('stage')}
            className={`sticker-btn flex h-12 flex-1 items-center justify-center gap-1.5 text-xs font-extrabold ${
              activeTab === 'stage' ? 'bg-[#5bd1a4] text-[#23152a]' : 'bg-[#3b2747] text-[#fff8ec]'
            }`}
          >
            <span>🎯</span>
            <span>{zhCN.m0.tabStagePreview}</span>
          </button>
        </div>
      </footer>

      {/* Landscape Guard Overlay (CSS media query + JS state mirror) */}
      <div
        data-testid="landscape-guard"
        role="dialog"
        aria-modal="true"
        aria-hidden={!isLandscapeBlocked}
        className="landscape-guard fixed inset-0 z-50 flex-col items-center justify-center bg-[#23152a]/96 px-6 text-center text-[#fff8ec]"
      >
        <div className="sticker-card max-w-sm p-5 text-center">
          <div className="text-3xl">📱↩️</div>
          <h2 className="mt-2 text-base font-extrabold text-[#462c49]">{zhCN.landscape.title}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#462c49]/80">
            {zhCN.landscape.description}
          </p>
        </div>
      </div>
    </div>
  );
}

export default App;
