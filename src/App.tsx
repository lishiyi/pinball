import { useEffect, useRef, useState } from 'react';
import { LandscapeGuard } from './components/LandscapeGuard';
import { M0ChecklistView } from './components/M0ChecklistView';
import {
  computeAspectFit,
  M0StagePreview,
  type StageBox,
  TABLE_WIDTH,
} from './components/M0StagePreview';
import { UpdateBanner } from './components/UpdateBanner';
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

type M0Tab = 'checklist' | 'stage';

export function App() {
  const [activeTab, setActiveTab] = useState<M0Tab>('checklist');
  const [tableHeight, setTableHeight] = useState<TableHeightOption>(600);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>(() => audioEngine.getStatus());
  const [updateState, setUpdateState] = useState<UpdateState>(() => updateManager.getState());
  const [stageBox, setStageBox] = useState<StageBox>({ width: 360, height: 520 });
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);

  const { safeProbeRef, metrics, isLandscapeBlocked } = useViewportMetrics();

  useEffect(() => {
    const unsubAudio = audioEngine.subscribe(setAudioStatus);
    const unsubUpdate = updateManager.subscribe(setUpdateState);
    return () => {
      unsubAudio();
      unsubUpdate();
    };
  }, []);

  const { scale, fittedW, fittedH } = computeAspectFit(stageBox, tableHeight);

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
          <M0ChecklistView metrics={metrics} audioStatus={audioStatus} updateState={updateState} />
        ) : (
          <M0StagePreview
            tableHeight={tableHeight}
            stageBox={stageBox}
            leftPressed={leftPressed}
            rightPressed={rightPressed}
            onSelectTableHeight={setTableHeight}
            onStageBoxChange={setStageBox}
            onLeftPressedChange={setLeftPressed}
            onRightPressedChange={setRightPressed}
          />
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

      <LandscapeGuard visible={isLandscapeBlocked} />
    </div>
  );
}

export default App;
