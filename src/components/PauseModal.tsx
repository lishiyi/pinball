import { useEffect, useRef, useState } from 'react';
import type { ActiveDeck, CameraMode } from '../engine/cameraController';
import type { ControlMode } from '../engine/tableSimulation';
import { zhCN } from '../locales/zh-CN';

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

const CAMERA_MODE_OPTIONS: readonly { mode: CameraMode; label: string; hint: string }[] = [
  { mode: 'discrete-640', label: '640 离散', hint: '默认双层零盲区' },
  { mode: 'follow-580', label: '580 微随动', hint: '矮屏放大评估' },
  { mode: 'continuous', label: 'Plan B 跟随', hint: '连续平滑镜头' },
];

export function PauseModal({
  visible,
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
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-4"
    >
      <div className="sticker-card w-full max-w-[336px] p-4 text-center">
        <h2 className="text-base font-extrabold text-[#462c49]">⏸ {zhCN.m2.pauseTitle}</h2>
        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            data-testid="pause-resume-btn"
            onClick={() => {
              setConfirmAbandon(false);
              onResume();
            }}
            className="sticker-btn w-full bg-[#5bd1a4] py-2.5 text-sm font-extrabold text-[#1d3a2f]"
          >
            ▶ {zhCN.m2.pauseResume}
          </button>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              className="sticker-btn bg-[#f7ebd4] py-2 text-[11px] font-extrabold text-[#462c49]"
            >
              {muted ? '🔇 静音' : '🔊 声音'}
            </button>
            <button
              type="button"
              data-testid="pause-bgm-toggle"
              onClick={onToggleBgm}
              className={`sticker-btn py-2 text-[11px] font-extrabold ${
                bgmEnabled ? 'bg-[#ffbe55]/75 text-[#23152a]' : 'bg-[#f7ebd4] text-[#462c49]'
              }`}
            >
              {bgmEnabled ? '🎶 BGM开' : '🔇 BGM关'}
            </button>
            <button
              type="button"
              onClick={onToggleControlMode}
              className="sticker-btn bg-[#f7ebd4] py-2 text-[11px] font-extrabold text-[#462c49]"
            >
              {controlMode === 'one-hand' ? '☝️ 单手' : '🙌 双手'}
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleAutoSkill}
            className={`sticker-btn w-full py-2 text-xs font-extrabold ${
              autoSkill ? 'bg-[#ffbe55] text-[#23152a]' : 'bg-[#f7ebd4] text-[#462c49]'
            }`}
          >
            ⚡ 满能自动放技：{autoSkill ? '已开启' : '手动释放'}
          </button>

          {/* M2.5a Camera Mode Switcher (accessible in Standalone PWA without ?debug=1) */}
          <div className="mt-1 rounded-xl border border-[#462c49]/15 bg-[#f7ebd4]/80 p-2 text-left">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-extrabold text-[#462c49]">
              <span>🎥 双层镜头模式（M2.5a）</span>
              <span className="text-[10px] opacity-75">
                {perfSummary.activeDeck === 'upper' ? '上层' : '下层'} · vp
                {perfSummary.viewportHeight}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {CAMERA_MODE_OPTIONS.map((opt) => {
                const active = cameraMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    data-testid={`camera-mode-${opt.mode}`}
                    onClick={() => onSelectCameraMode(opt.mode)}
                    className={`rounded-lg border px-1.5 py-1.5 text-center text-[10px] font-extrabold leading-tight transition-colors ${
                      active
                        ? 'border-[#462c49] bg-[#ffbe55] text-[#23152a]'
                        : 'border-[#462c49]/20 bg-[#fff8ec] text-[#462c49]'
                    }`}
                  >
                    <div>{opt.label}</div>
                    <div className="mt-0.5 text-[8px] font-bold opacity-75">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Standalone Read-Only Performance Telemetry Panel */}
          <div className="rounded-xl border border-[#462c49]/15 bg-[#2d1f36] p-2 text-left text-[10px] text-[#fff8ec]">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#ffbe55]">📊 只读性能实测</span>
              <button
                type="button"
                data-testid="toggle-perf-overlay-btn"
                onClick={onTogglePerfOverlay}
                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                  showPerfOverlay ? 'bg-[#5bd1a4] text-[#1d3a2f]' : 'bg-white/15 text-[#fff8ec]'
                }`}
              >
                {showPerfOverlay ? '浮层：开' : '浮层：关'}
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono text-[10px]">
              <div className="rounded bg-white/10 px-1.5 py-1">
                <div className="text-[8px] opacity-70">workP95</div>
                <div className={`font-extrabold ${workOk ? 'text-[#5bd1a4]' : 'text-[#ff7b6b]'}`}>
                  {perfSummary.frameWorkP95Ms.toFixed(1)}ms
                </div>
              </div>
              <div className="rounded bg-white/10 px-1.5 py-1">
                <div className="text-[8px] opacity-70">deltaP95</div>
                <div className={`font-extrabold ${deltaOk ? 'text-[#5bd1a4]' : 'text-[#ff7b6b]'}`}>
                  {perfSummary.frameDeltaP95Ms.toFixed(1)}ms
                </div>
              </div>
              <div className="rounded bg-white/10 px-1.5 py-1">
                <div className="text-[8px] opacity-70">sub / nudge</div>
                <div className="font-extrabold text-[#fff8ec]">
                  {perfSummary.substeps} / {perfSummary.breezeNudgeCount}
                </div>
              </div>
            </div>
          </div>

          {confirmAbandon ? (
            <div
              data-testid="pause-abandon-confirm"
              className="mt-0.5 rounded-xl border-2 border-[#ff7b6b] bg-[#fff4e6] p-2 text-center"
            >
              <p className="text-[11px] font-extrabold text-[#7a2320]">确认放弃当前探险进度？</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="pause-confirm-abandon-btn"
                  onClick={() => {
                    setConfirmAbandon(false);
                    onAbandonRun();
                  }}
                  className="sticker-btn bg-[#ff7b6b] py-1.5 text-xs font-extrabold text-white"
                >
                  确认放弃
                </button>
                <button
                  type="button"
                  data-testid="pause-cancel-abandon-btn"
                  onClick={() => setConfirmAbandon(false)}
                  className="sticker-btn bg-[#f7ebd4] py-1.5 text-xs font-extrabold text-[#462c49]"
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid="pause-abandon-btn"
              onClick={() => setConfirmAbandon(true)}
              className="sticker-btn mt-0.5 w-full bg-[#ff7b6b] py-2 text-xs font-extrabold text-[#fff8ec]"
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
            M4 · {perfSummary.buildId ? perfSummary.buildId.slice(0, 7) : 'dev'}（连点 5 次切浮层）
          </button>
        </div>
      </div>
    </div>
  );
}
