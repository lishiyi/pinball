import { useEffect, useRef, useState } from 'react';
import type { ActiveDeck, CameraMode } from '../engine/cameraController';
import type { ControlMode } from '../engine/tableSimulation';
import { zhCN } from '../locales/zh-CN';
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
  autoSkill: boolean;
  cameraMode: CameraMode;
  showPerfOverlay: boolean;
  perfSummary: StandalonePerfSummary;
  onResume: () => void;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onToggleControlMode: () => void;
  onToggleAutoSkill: () => void;
  onSelectCameraMode: (mode: CameraMode) => void;
  onTogglePerfOverlay: () => void;
  onAbandonRun: () => void;
}

export function PauseModal({
  visible,
  debugEnabled = false,
  muted,
  bgmEnabled,
  controlMode,
  autoSkill,
  cameraMode,
  showPerfOverlay,
  perfSummary,
  onResume,
  onToggleMute,
  onToggleBgm,
  onToggleControlMode,
  onToggleAutoSkill,
  onSelectCameraMode,
  onTogglePerfOverlay,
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
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/72 backdrop-blur-xs"
    >
      <div className="sticker-card touch-scroll max-h-[88dvh] w-full max-w-[360px] overflow-y-auto p-4 text-center">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#462c49]">⏸ {zhCN.m2.pauseTitle}</h2>
          <button
            type="button"
            aria-label="继续游戏"
            onClick={handleResume}
            className="sticker-btn min-h-[34px] shrink-0 whitespace-nowrap bg-[#f7ebd4] px-2.5 py-1 text-xs font-extrabold text-[#462c49]"
          >
            关闭
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            data-testid="pause-resume-btn"
            onClick={handleResume}
            className="sticker-btn min-h-[44px] w-full bg-[#5bd1a4] py-2.5 text-sm font-extrabold text-[#1d3a2f]"
          >
            ▶ {zhCN.m2.pauseResume}
          </button>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              data-testid="pause-mute-toggle"
              aria-pressed={!muted}
              onClick={onToggleMute}
              className={`sticker-btn flex min-h-[42px] flex-col items-center justify-center py-1.5 text-[11px] font-extrabold leading-tight ${
                !muted ? 'bg-[#5bd1a4] text-[#17362b]' : 'bg-[#e5d8c5] text-[#5a385e]/70 opacity-85'
              }`}
            >
              <span>{muted ? '🔇 声音' : '🔊 声音'}</span>
              <span
                className={`mt-0.5 rounded-full px-1.5 py-0.2 text-[9px] font-extrabold ${
                  !muted ? 'bg-[#17362b]/15 text-[#17362b]' : 'bg-[#462c49]/15 text-[#5a385e]/80'
                }`}
              >
                {muted ? '已静音' : '已开启'}
              </span>
            </button>
            <button
              type="button"
              data-testid="pause-bgm-toggle"
              aria-pressed={bgmEnabled}
              onClick={onToggleBgm}
              className={`sticker-btn flex min-h-[42px] flex-col items-center justify-center py-1.5 text-[11px] font-extrabold leading-tight ${
                bgmEnabled
                  ? 'bg-[#5bd1a4] text-[#17362b]'
                  : 'bg-[#e5d8c5] text-[#5a385e]/70 opacity-85'
              }`}
            >
              <span>{bgmEnabled ? '🎶 BGM' : '🔇 BGM'}</span>
              <span
                className={`mt-0.5 rounded-full px-1.5 py-0.2 text-[9px] font-extrabold ${
                  bgmEnabled
                    ? 'bg-[#17362b]/15 text-[#17362b]'
                    : 'bg-[#462c49]/15 text-[#5a385e]/80'
                }`}
              >
                {bgmEnabled ? '已开启' : '已关闭'}
              </span>
            </button>
            <button
              type="button"
              data-testid="pause-control-mode-toggle"
              aria-pressed={controlMode === 'one-hand'}
              onClick={onToggleControlMode}
              className={`sticker-btn flex min-h-[42px] flex-col items-center justify-center py-1.5 text-[11px] font-extrabold leading-tight ${
                controlMode === 'one-hand'
                  ? 'bg-[#6ec8ff] text-[#142c44]'
                  : 'bg-[#ffbe55] text-[#23152a]'
              }`}
            >
              <span>{controlMode === 'one-hand' ? '☝️ 单手' : '🙌 双手'}</span>
              <span className="mt-0.5 rounded-full bg-black/12 px-1.5 py-0.2 text-[9px] font-extrabold">
                {controlMode === 'one-hand' ? '单手操控' : '双手操控'}
              </span>
            </button>
          </div>

          <button
            type="button"
            data-testid="pause-autoskill-toggle"
            aria-pressed={autoSkill}
            onClick={onToggleAutoSkill}
            className={`sticker-btn flex min-h-[42px] w-full items-center justify-between px-3 py-2 text-xs font-extrabold ${
              autoSkill ? 'bg-[#5bd1a4] text-[#17362b]' : 'bg-[#e5d8c5] text-[#462c49]'
            }`}
          >
            <span>⚡ 满能自动放技</span>
            <span className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold">{autoSkill ? '已开启' : '已关闭'}</span>
              <span
                aria-hidden="true"
                className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                  autoSkill ? 'justify-end bg-[#17362b]/35' : 'justify-start bg-[#462c49]/30'
                }`}
              >
                <span className="h-4 w-4 rounded-full bg-[#fff8ec] shadow-xs" />
              </span>
            </span>
          </button>

          {/* Collapsible Camera & Diagnostics (expanded automatically under ?debug=1) */}
          <details
            open={debugEnabled || showPerfOverlay}
            className="mt-0.5 rounded-xl border border-[#462c49]/18 bg-[#f7ebd4]/80 p-2 text-left"
          >
            <summary className="cursor-pointer list-none text-xs font-extrabold text-[#462c49] select-none">
              <div className="flex items-center justify-between">
                <span>🎥 视角与高级诊断</span>
                <span className="text-[10px] font-bold text-[#5a385e]/75">
                  {CAMERA_MODE_OPTIONS.find((o) => o.mode === cameraMode)?.label ?? '标准双层视角'}{' '}
                  ▾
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
                    className={`min-h-[42px] rounded-lg border px-1.5 py-1.5 text-center text-[10px] font-extrabold leading-tight transition-colors ${
                      active
                        ? 'border-[#462c49] bg-[#ffbe55] text-[#23152a]'
                        : 'border-[#462c49]/20 bg-[#fff8ec] text-[#462c49]'
                    }`}
                  >
                    <div>{opt.label}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 rounded-xl border border-[#462c49]/15 bg-[#2d1f36] p-2 text-left text-[10px] text-[#fff8ec]">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#ffbe55]">📊 帧率性能面板</span>
                <button
                  type="button"
                  data-testid="toggle-perf-overlay-btn"
                  onClick={onTogglePerfOverlay}
                  className={`min-h-[28px] rounded-md px-2.5 py-1 text-[10px] font-extrabold ${
                    showPerfOverlay ? 'bg-[#5bd1a4] text-[#1d3a2f]' : 'bg-white/15 text-[#fff8ec]'
                  }`}
                >
                  {showPerfOverlay ? '浮层：开' : '浮层：关'}
                </button>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono text-[10px]">
                <div className="rounded bg-white/10 px-1.5 py-1">
                  <div className="text-[10px] opacity-75">耗时P95</div>
                  <div className={`font-extrabold ${workOk ? 'text-[#5bd1a4]' : 'text-[#ff7b6b]'}`}>
                    {perfSummary.frameWorkP95Ms.toFixed(1)}ms
                  </div>
                </div>
                <div className="rounded bg-white/10 px-1.5 py-1">
                  <div className="text-[10px] opacity-75">帧间隔</div>
                  <div
                    className={`font-extrabold ${deltaOk ? 'text-[#5bd1a4]' : 'text-[#ff7b6b]'}`}
                  >
                    {perfSummary.frameDeltaP95Ms.toFixed(1)}ms
                  </div>
                </div>
                <div className="rounded bg-white/10 px-1.5 py-1">
                  <div className="text-[10px] opacity-75">物理步</div>
                  <div className="font-extrabold text-[#fff8ec]">
                    {perfSummary.substeps} / {perfSummary.breezeNudgeCount}
                  </div>
                </div>
              </div>
            </div>
          </details>

          {confirmAbandon ? (
            <div
              data-testid="pause-abandon-confirm"
              className="mt-0.5 rounded-xl border-2 border-[#ff7b6b] bg-[#fff4e6] p-2.5 text-center"
            >
              <p className="text-xs font-extrabold text-[#7a2320]">确认放弃当前探险进度？</p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="pause-cancel-abandon-btn"
                  onClick={() => setConfirmAbandon(false)}
                  className="sticker-btn min-h-[38px] bg-[#f7ebd4] py-1.5 text-xs font-extrabold text-[#462c49]"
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
                  className="sticker-btn min-h-[38px] bg-[#ff7b6b] py-1.5 text-xs font-extrabold text-white disabled:opacity-50"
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
              className="sticker-btn mt-0.5 min-h-[40px] w-full bg-[#ff7b6b] py-2 text-xs font-extrabold text-[#fff8ec]"
            >
              🏳️ {zhCN.m2.pauseAbandon}
            </button>
          )}

          <button
            type="button"
            data-testid="pause-version-tap"
            onClick={handleVersionTap}
            className="mt-0.5 text-[10px] font-bold text-[#462c49]/55"
          >
            版本 {perfSummary.buildId ? perfSummary.buildId.slice(0, 7) : 'local'}
          </button>
        </div>
      </div>
    </div>
  );
}
