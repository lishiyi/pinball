import { useEffect, useRef, useState } from 'react';
import type { ActiveDeck, CameraMode } from '../engine/cameraController';
import type { ControlMode } from '../engine/tableSimulation';
import { zhCN } from '../locales/zh-CN';
import { GameIcon } from './GameIcon';
import { CAMERA_MODE_OPTIONS, useDelayedConfirm, useModalEscape } from './uiUtils';

export interface StandalonePerfSummary {
  readonly frameWorkP95Ms: number;
  readonly frameDeltaP95Ms: number;
  readonly substeps: number;
  readonly breezeNudgeCount: number;
  readonly cameraY: number;
  readonly activeDeck: ActiveDeck;
  readonly viewportHeight: number;
  readonly ballCount: number;
  readonly buildId: string | null;
}

interface PauseModalProps {
  visible: boolean;
  debugEnabled?: boolean;
  muted: boolean;
  bgmEnabled: boolean;
  controlMode: ControlMode;
  cameraMode: CameraMode;
  showPerfOverlay: boolean;
  perfSummary: StandalonePerfSummary;
  onResume: () => void;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onToggleControlMode: () => void;
  onSelectCameraMode: (mode: CameraMode) => void;
  onTogglePerfOverlay: () => void;
  onOpenGuide?: () => void;
  onAbandonRun: () => void;
}

export function PauseModal({
  visible,
  debugEnabled = false,
  muted,
  bgmEnabled,
  controlMode,
  cameraMode,
  showPerfOverlay,
  perfSummary,
  onResume,
  onToggleMute,
  onToggleBgm,
  onToggleControlMode,
  onSelectCameraMode,
  onTogglePerfOverlay,
  onOpenGuide,
  onAbandonRun,
}: PauseModalProps) {
  const versionTapCountRef = useRef(0);
  const versionTapResetRef = useRef(0);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const abandonConfirmReady = useDelayedConfirm(visible && confirmAbandon);

  const handleResume = () => {
    setConfirmAbandon(false);
    onResume();
  };

  useModalEscape(handleResume, visible);

  useEffect(() => {
    if (!visible) {
      setConfirmAbandon(false);
    }
  }, [visible]);

  if (!visible) return null;

  const handleVersionTap = () => {
    const now = performance.now();
    if (now - versionTapResetRef.current > 1800) {
      versionTapCountRef.current = 0;
    }
    versionTapResetRef.current = now;
    versionTapCountRef.current += 1;
    if (versionTapCountRef.current >= 5) {
      versionTapCountRef.current = 0;
      onTogglePerfOverlay();
    }
  };

  const isMultiball = perfSummary.ballCount >= 2;
  const workOk = perfSummary.frameWorkP95Ms <= (isMultiball ? 11 : 8);
  const deltaOk = perfSummary.frameDeltaP95Ms <= (isMultiball ? 22 : 18);

  return (
    <div
      data-testid="pause-modal"
      role="dialog"
      aria-modal="true"
      aria-label={zhCN.m2.pauseTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleResume();
      }}
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/78 backdrop-blur-xs"
    >
      <div className="cabinet-modal touch-scroll max-h-[88dvh] w-full max-w-[366px] overflow-y-auto p-4 text-center">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-1.5 text-base font-black text-[#ffe5a3]">
            <GameIcon name="pause" size={16} />
            <span>{zhCN.m2.pauseTitle}</span>
          </h2>
          <div className="flex shrink-0 items-center gap-1.5">
            {onOpenGuide && (
              <button
                type="button"
                data-testid="pause-guide-btn"
                aria-label="战斗规则图例"
                onClick={onOpenGuide}
                className="arcade-btn arcade-btn-plum inline-flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap px-2.5 py-1 text-xs font-extrabold text-[#ffe394]"
              >
                <GameIcon name="pokedex" size={13} />
                <span>图例</span>
              </button>
            )}
            <button
              type="button"
              aria-label="继续游戏"
              onClick={handleResume}
              className="arcade-btn arcade-btn-plum min-h-[34px] shrink-0 whitespace-nowrap px-2.5 py-1 text-xs font-extrabold"
            >
              关闭
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2.5">
          <button
            type="button"
            data-testid="pause-resume-btn"
            onClick={handleResume}
            className="arcade-btn arcade-btn-emerald inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 py-2.5 text-sm font-black"
          >
            <GameIcon name="play" size={15} />
            <span>{zhCN.m2.pauseResume}</span>
          </button>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              data-testid="pause-mute-toggle"
              aria-pressed={!muted}
              onClick={onToggleMute}
              className={`arcade-btn flex min-h-[48px] flex-col items-center justify-center py-1.5 text-[11px] font-extrabold leading-tight ${
                !muted ? 'arcade-btn-emerald' : 'arcade-btn-plum opacity-75'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <GameIcon name={muted ? 'volumeOff' : 'volumeOn'} size={13} />
                <span>声音</span>
              </span>
              <span className="mt-0.5 rounded-full bg-black/18 px-1.5 py-0.2 text-[9px] font-extrabold">
                {muted ? '已静音' : '已开启'}
              </span>
            </button>
            <button
              type="button"
              data-testid="pause-bgm-toggle"
              aria-pressed={bgmEnabled}
              onClick={onToggleBgm}
              className={`arcade-btn flex min-h-[48px] flex-col items-center justify-center py-1.5 text-[11px] font-extrabold leading-tight ${
                bgmEnabled ? 'arcade-btn-emerald' : 'arcade-btn-plum opacity-75'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <GameIcon name={bgmEnabled ? 'music' : 'volumeOff'} size={13} />
                <span>BGM</span>
              </span>
              <span className="mt-0.5 rounded-full bg-black/18 px-1.5 py-0.2 text-[9px] font-extrabold">
                {bgmEnabled ? '已开启' : '已关闭'}
              </span>
            </button>
            <button
              type="button"
              data-testid="pause-control-mode-toggle"
              aria-pressed={controlMode === 'one-hand'}
              onClick={onToggleControlMode}
              className={`arcade-btn flex min-h-[48px] flex-col items-center justify-center py-1.5 text-[11px] font-extrabold leading-tight ${
                controlMode === 'one-hand' ? 'arcade-btn-sky' : 'arcade-btn-brass'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <GameIcon name={controlMode === 'one-hand' ? 'oneHand' : 'twoHands'} size={13} />
                <span>{controlMode === 'one-hand' ? '单手' : '双手'}</span>
              </span>
              <span className="mt-0.5 rounded-full bg-black/18 px-1.5 py-0.2 text-[9px] font-extrabold">
                {controlMode === 'one-hand' ? '单手操控' : '双手操控'}
              </span>
            </button>
          </div>

          {/* Collapsible Camera & Diagnostics */}
          <details open={debugEnabled || showPerfOverlay} className="cabinet-well p-2.5 text-left">
            <summary className="cursor-pointer list-none text-xs font-extrabold text-[#ffe5a3] select-none">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <GameIcon name="camera" size={14} />
                  <span>视角与高级诊断</span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#e8d8be]/75">
                  <span>
                    {CAMERA_MODE_OPTIONS.find((o) => o.mode === cameraMode)?.label ??
                      '标准双层视角'}
                  </span>
                  <GameIcon name="chevronDown" size={12} />
                </span>
              </div>
            </summary>

            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {CAMERA_MODE_OPTIONS.map((opt) => {
                const active = cameraMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    data-testid={`camera-mode-${opt.mode}`}
                    onClick={() => onSelectCameraMode(opt.mode)}
                    className={`min-h-[40px] rounded-xl border px-1.5 py-1.5 text-center text-[10px] font-extrabold leading-tight transition-colors ${
                      active
                        ? 'border-[#ffe6a3] bg-[#ffbe55] text-[#221206]'
                        : 'border-white/15 bg-[#2a1a38] text-[#e8d8be]'
                    }`}
                  >
                    <div>{opt.label}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 rounded-xl border border-white/10 bg-[#120a1a] p-2 text-left text-[10px] text-[#fff5e4]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-extrabold text-[#ffe394]">
                  <GameIcon name="chart" size={12} />
                  <span>帧率性能面板</span>
                </span>
                <button
                  type="button"
                  data-testid="toggle-perf-overlay-btn"
                  onClick={onTogglePerfOverlay}
                  className={`min-h-[28px] rounded-lg px-2.5 py-1 text-[10px] font-extrabold ${
                    showPerfOverlay ? 'bg-[#5bd1a4] text-[#0e2c21]' : 'bg-white/12 text-[#fff5e4]'
                  }`}
                >
                  {showPerfOverlay ? '浮层：开' : '浮层：关'}
                </button>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono text-[10px]">
                <div className="rounded bg-white/8 px-1.5 py-1">
                  <div className="text-[10px] opacity-70">耗时P95</div>
                  <div className={`font-extrabold ${workOk ? 'text-[#5bd1a4]' : 'text-[#ff7b6b]'}`}>
                    {perfSummary.frameWorkP95Ms.toFixed(1)}ms
                  </div>
                </div>
                <div className="rounded bg-white/8 px-1.5 py-1">
                  <div className="text-[10px] opacity-70">帧间隔</div>
                  <div
                    className={`font-extrabold ${deltaOk ? 'text-[#5bd1a4]' : 'text-[#ff7b6b]'}`}
                  >
                    {perfSummary.frameDeltaP95Ms.toFixed(1)}ms
                  </div>
                </div>
                <div className="rounded bg-white/8 px-1.5 py-1">
                  <div className="text-[10px] opacity-70">物理步</div>
                  <div className="font-extrabold text-[#fff5e4]">
                    {perfSummary.substeps} / {perfSummary.breezeNudgeCount}
                  </div>
                </div>
              </div>
            </div>
          </details>

          {confirmAbandon ? (
            <div
              data-testid="pause-abandon-confirm"
              className="rounded-xl border-2 border-[#ff7b6b]/75 bg-[#331624] p-2.5 text-center"
            >
              <p className="text-xs font-extrabold text-[#ffb4ab]">确认放弃当前探险进度？</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="pause-cancel-abandon-btn"
                  onClick={() => setConfirmAbandon(false)}
                  className="arcade-btn arcade-btn-plum min-h-[38px] py-1.5 text-xs font-extrabold"
                >
                  取消
                </button>
                <button
                  type="button"
                  data-testid="pause-confirm-abandon-btn"
                  disabled={!abandonConfirmReady}
                  onClick={() => {
                    setConfirmAbandon(false);
                    onAbandonRun();
                  }}
                  className="arcade-btn arcade-btn-crimson min-h-[38px] py-1.5 text-xs font-extrabold disabled:opacity-50"
                >
                  确认放弃
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid="pause-abandon-btn"
              onClick={() => setConfirmAbandon(true)}
              className="arcade-btn arcade-btn-crimson mt-0.5 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 py-2 text-xs font-extrabold"
            >
              <GameIcon name="flag" size={14} />
              <span>{zhCN.m2.pauseAbandon}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="pause-version-tap"
            onClick={handleVersionTap}
            className="mt-0.5 font-mono text-[10px] font-bold text-[#e8d8be]/50"
          >
            版本 {perfSummary.buildId ? perfSummary.buildId.slice(0, 7) : 'local'}
          </button>
        </div>
      </div>
    </div>
  );
}
