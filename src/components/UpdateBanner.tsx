import type { UpdateState } from '../game/updateManager';
import { zhCN } from '../locales/zh-CN';

interface UpdateBannerProps {
  state: UpdateState;
  onApply: () => void;
}

export function UpdateBanner({ state, onApply }: UpdateBannerProps) {
  if (!state.bannerVisible) return null;

  const title = state.updatePath === 'sw-waiting' ? zhCN.update.titleSw : zhCN.update.titleDelta;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto mb-2 flex w-[calc(100%-24px)] max-w-[460px] shrink-0 items-center justify-between gap-2 rounded-2xl border-2 border-[#462c49] bg-[#ffefc7] px-3 py-2 text-[#462c49] shadow-[0_4px_0_rgba(25,13,33,0.45)]"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-extrabold">{title}</p>
        {state.remoteBuildId && (
          <p className="truncate text-[11px] opacity-75">目标版本: {state.remoteBuildId}</p>
        )}
      </div>
      <button
        type="button"
        disabled={state.applying}
        onClick={onApply}
        className="sticker-btn shrink-0 bg-[#5bd1a4] px-3 py-1.5 text-xs font-extrabold text-[#23152a] disabled:opacity-60"
      >
        {state.applying ? zhCN.update.applying : zhCN.update.action}
      </button>
    </div>
  );
}
