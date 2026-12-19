import type { ControlMode } from '../engine/roomSimulation';
import { zhCN } from '../locales/zh-CN';

interface PauseModalProps {
  visible: boolean;
  muted: boolean;
  controlMode: ControlMode;
  autoSkill: boolean;
  onResume: () => void;
  onToggleMute: () => void;
  onToggleControlMode: () => void;
  onToggleAutoSkill: () => void;
  onAbandonRun: () => void;
}

export function PauseModal({
  visible,
  muted,
  controlMode,
  autoSkill,
  onResume,
  onToggleMute,
  onToggleControlMode,
  onToggleAutoSkill,
  onAbandonRun,
}: PauseModalProps) {
  if (!visible) return null;

  return (
    <div
      data-testid="pause-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-5"
    >
      <div className="sticker-card w-full max-w-[320px] p-4 text-center">
        <h2 className="text-base font-extrabold text-[#462c49]">⏸ {zhCN.m2.pauseTitle}</h2>
        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            data-testid="pause-resume-btn"
            onClick={onResume}
            className="sticker-btn w-full bg-[#5bd1a4] py-2.5 text-sm font-extrabold text-[#1d3a2f]"
          >
            ▶ {zhCN.m2.pauseResume}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              className="sticker-btn bg-[#f7ebd4] py-2 text-xs font-extrabold text-[#462c49]"
            >
              {muted ? '🔇 已静音' : '🔊 音效开'}
            </button>
            <button
              type="button"
              onClick={onToggleControlMode}
              className="sticker-btn bg-[#f7ebd4] py-2 text-xs font-extrabold text-[#462c49]"
            >
              {controlMode === 'one-hand' ? '☝️ 单手模式' : '🙌 双手模式'}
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

          <button
            type="button"
            data-testid="pause-abandon-btn"
            onClick={onAbandonRun}
            className="sticker-btn mt-1 w-full bg-[#ff7b6b] py-2 text-xs font-extrabold text-[#fff8ec]"
          >
            🏳️ {zhCN.m2.pauseAbandon}
          </button>
        </div>
      </div>
    </div>
  );
}
