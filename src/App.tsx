import { useCallback, useEffect, useRef, useState } from 'react';
import { LandscapeGuard } from './components/LandscapeGuard';
import { M0ChecklistView } from './components/M0ChecklistView';
import { computeAspectFit, type StageBox, TABLE_WIDTH } from './components/M0StagePreview';
import { PinballCanvas, type PinballCanvasHandle } from './components/PinballCanvas';
import { UpdateBanner } from './components/UpdateBanner';
import type { ControlMode, RoomHudSnapshot } from './engine/roomSimulation';
import { TABLE_HEIGHT_OPTIONS } from './engine/tableBuilder';
import {
  installPinballDebugProbe,
  isDebugQueryEnabled,
  type PinballDebugSnapshot,
  type TableHeightOption,
} from './game/debugProbe';
import { type UpdateState, updateManager } from './game/updateManager';
import { useViewportMetrics } from './hooks/useViewportMetrics';
import { zhCN } from './locales/zh-CN';
import { type AudioStatus, audioEngine } from './platform/audio';

type ActiveView = 'battle' | 'checklist';

const INITIAL_HUD: RoomHudSnapshot = {
  hp: 100,
  maxHp: 100,
  combo: 0,
  maxCombo: 0,
  energy: 0,
  wave: 1,
  totalHits: 0,
  enemiesRemaining: 3,
  activeEnemyHp: 120,
  inLaunchLane: true,
  plungerCharge: 0,
  bubbleShieldActive: false,
  lastShotSpeed: 0,
  lastShotZone: null,
  fps: 60,
  substeps: 8,
  drainCount: 0,
  breezeCount: 0,
};

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('battle');
  const [tableHeight, setTableHeight] = useState<TableHeightOption>(600);
  const [seed, setSeed] = useState<number>(1337);
  const [controlMode, setControlMode] = useState<ControlMode>('dual');
  const [autoFlipperBot, setAutoFlipperBot] = useState<boolean>(false);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>(() => audioEngine.getStatus());
  const [updateState, setUpdateState] = useState<UpdateState>(() => updateManager.getState());
  const [stageBox, setStageBox] = useState<StageBox>({ width: 360, height: 520 });
  const [hud, setHud] = useState<RoomHudSnapshot>(INITIAL_HUD);
  const [documentHidden, setDocumentHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false,
  );

  const canvasHandleRef = useRef<PinballCanvasHandle | null>(null);
  const { safeProbeRef, metrics, isLandscapeBlocked } = useViewportMetrics();
  const debugEnabled = isDebugQueryEnabled();

  useEffect(() => {
    const unsubAudio = audioEngine.subscribe(setAudioStatus);
    const unsubUpdate = updateManager.subscribe(setUpdateState);
    const onVisibility = () => {
      setDocumentHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubAudio();
      unsubUpdate();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const isPaused = isLandscapeBlocked || documentHidden || activeView !== 'battle';
  const { scale, fittedW, fittedH } = computeAspectFit(stageBox, tableHeight);

  const buildDebugSnapshot = useCallback((): PinballDebugSnapshot => {
    const pressed = canvasHandleRef.current?.getPressedState() ?? {
      leftPressed: false,
      rightPressed: false,
    };
    const physics =
      activeView === 'battle' ? (canvasHandleRef.current?.getPhysicsDebugSnapshot() ?? null) : null;

    return {
      milestone: 'M1',
      phase: activeView === 'battle' ? 'battle' : 'm0-checklist',
      debugEnabled,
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
        leftPressed: pressed.leftPressed,
        rightPressed: pressed.rightPressed,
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
      physics,
    };
  }, [
    activeView,
    audioStatus,
    debugEnabled,
    fittedH,
    fittedW,
    isLandscapeBlocked,
    metrics,
    scale,
    stageBox.height,
    stageBox.width,
    tableHeight,
    updateState,
  ]);

  const debugSnapshotFnRef = useRef(buildDebugSnapshot);
  debugSnapshotFnRef.current = buildDebugSnapshot;

  useEffect(() => {
    return installPinballDebugProbe(() => debugSnapshotFnRef.current(), {
      setTableHeight: (height) => setTableHeight(height),
      setPhase: (phase) => {
        if (phase === 'm0-checklist') setActiveView('checklist');
        else setActiveView('battle');
      },
      setAutoFlipperBot: (enabled) => setAutoFlipperBot(enabled),
      setWireframe: (enabled) => setWireframe(enabled),
      setControlMode: (mode) => setControlMode(mode),
      setSeed: (nextSeed) => setSeed(nextSeed >>> 0),
      launchBall: () => canvasHandleRef.current?.launchBall(),
      resetBall: () => canvasHandleRef.current?.resetBall(),
    });
  }, []);

  const handleRerollSeed = useCallback(() => {
    setSeed((prev) => ((prev * 1664525 + 1013904223) >>> 0) % 99999);
  }, []);

  const iconUrl = updateManager.resolveMediaUrl('assets/icons/icon-192.png');

  return (
    <div className="app-shell">
      <div ref={safeProbeRef} className="safe-area-probe" aria-hidden="true" />

      {/* Top Safe Area + Compact 44px Top Bar */}
      <header
        className="shrink-0 border-b border-white/10 bg-[#24182c]/88 backdrop-blur-sm"
        style={{ paddingTop: 'var(--safe-top)' }}
      >
        <div className="flex h-[44px] items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={iconUrl}
              alt={zhCN.app.name}
              className="h-7 w-7 shrink-0 rounded-lg border border-[#ffbe55]/70 object-cover"
            />
            <div className="flex min-w-0 items-center gap-1.5">
              <h1 className="truncate text-sm font-extrabold tracking-wide text-[#fff8ec]">
                {zhCN.app.name}
              </h1>
              {activeView === 'battle' ? (
                <div className="flex shrink-0 items-center gap-1 text-[11px] font-extrabold">
                  <span className="rounded-full bg-[#ff7b6b]/25 px-2 py-0.5 text-[#ffb4aa]">
                    ♥ {hud.hp}
                  </span>
                  <span className="rounded-full bg-[#ffbe55]/20 px-2 py-0.5 text-[#ffbe55]">
                    {hud.combo}x
                  </span>
                </div>
              ) : (
                <span className="shrink-0 rounded-full bg-[#ffbe55]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#ffbe55]">
                  {zhCN.app.milestoneBadge}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveView((v) => (v === 'battle' ? 'checklist' : 'battle'))}
              className="sticker-btn bg-[#3b2747] px-2 py-1 text-[11px] font-extrabold text-[#fff8ec]"
            >
              {activeView === 'battle' ? zhCN.m0.tabChecklist : zhCN.m1.tabPlay}
            </button>
            <button
              type="button"
              onClick={() => audioEngine.toggleMuted()}
              aria-label={audioStatus.muted ? '取消静音' : '静音'}
              className="sticker-btn bg-[#fff8ec] px-2 py-1 text-[11px] font-extrabold text-[#462c49]"
            >
              {audioStatus.muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeView === 'battle' ? (
          <PinballCanvas
            ref={canvasHandleRef}
            tableHeight={tableHeight}
            seed={seed}
            controlMode={controlMode}
            autoFlipperBot={autoFlipperBot}
            wireframe={wireframe}
            debugEnabled={debugEnabled}
            paused={isPaused}
            stageBox={stageBox}
            onStageBoxChange={setStageBox}
            onHudUpdate={setHud}
            onSelectTableHeight={setTableHeight}
            onToggleAutoFlipperBot={setAutoFlipperBot}
            onToggleWireframe={setWireframe}
            onRerollSeed={handleRerollSeed}
          />
        ) : (
          <M0ChecklistView metrics={metrics} audioStatus={audioStatus} updateState={updateState} />
        )}

        {/* UpdateBanner only displayed outside active battle */}
        {activeView !== 'battle' && (
          <UpdateBanner state={updateState} onApply={() => void updateManager.applyUpdate()} />
        )}
      </main>

      {/* Bottom Squad & M1 Feel-Gate Controls Bar (76px + Safe Area Bottom) */}
      <footer
        className="shrink-0 border-t border-white/10 bg-[#24182c]/92 backdrop-blur-sm"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex h-[76px] items-center justify-between gap-2 px-2.5">
          {/* Height selector (540 / 600 / 620) for real-iPhone M1 feel gate */}
          <div className="flex shrink-0 flex-col items-start gap-1">
            <span className="px-0.5 text-[9px] font-bold text-[#f7ebd4]/65">台面高度</span>
            <div className="flex gap-1">
              {TABLE_HEIGHT_OPTIONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setTableHeight(h)}
                  className={`rounded-lg border px-1.5 py-1 text-[10px] font-extrabold ${
                    tableHeight === h
                      ? 'border-[#ffbe55] bg-[#ffbe55] text-[#23152a]'
                      : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>

          {/* Placeholder squad energy / skill trigger */}
          <button
            type="button"
            onClick={() => canvasHandleRef.current?.triggerSkill()}
            disabled={hud.energy < 100}
            className={`sticker-btn flex h-12 min-w-0 flex-1 flex-col items-center justify-center px-2 text-[11px] font-extrabold ${
              hud.energy >= 100
                ? 'bg-[#ffbe55] text-[#23152a]'
                : 'bg-[#3b2747] text-[#fff8ec]/85 opacity-90'
            }`}
          >
            <span className="truncate">
              {hud.energy >= 100
                ? `✨ ${zhCN.m1.skillReady}`
                : `✨ ${zhCN.m1.skillCharging} ${hud.energy}%`}
            </span>
            <div className="mt-1 h-1.5 w-full max-w-[100px] overflow-hidden rounded-full bg-black/35">
              <div
                className="h-full rounded-full bg-[#5bd1a4] transition-all duration-100"
                style={{ width: `${Math.min(100, hud.energy)}%` }}
              />
            </div>
          </button>

          {/* Dual / One-hand control mode + quick reset ball */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setControlMode((m) => (m === 'dual' ? 'one-hand' : 'dual'))}
              className={`sticker-btn flex h-11 items-center justify-center px-2.5 text-[11px] font-extrabold ${
                controlMode === 'one-hand'
                  ? 'bg-[#5bd1a4] text-[#23152a]'
                  : 'bg-[#3b2747] text-[#fff8ec]'
              }`}
            >
              {controlMode === 'one-hand' ? `☝️${zhCN.m1.modeOneHand}` : `🙌${zhCN.m1.modeDual}`}
            </button>
            <button
              type="button"
              onClick={() => canvasHandleRef.current?.resetBall()}
              className="sticker-btn flex h-11 items-center justify-center bg-[#3b2747] px-2.5 text-[11px] font-extrabold text-[#fff8ec]"
            >
              🔄{zhCN.m1.resetBall}
            </button>
          </div>
        </div>
      </footer>

      <LandscapeGuard visible={isLandscapeBlocked} />
    </div>
  );
}

export default App;
