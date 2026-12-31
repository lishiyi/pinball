import type { UpdateState } from '../game/updateManager';
import { zhCN } from '../locales/zh-CN';
import { ShellIcon } from './ShellIcon';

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
      className="cabinet-panel-gold mx-auto mb-2 flex w-[calc(100%-24px)] max-w-[460px] shrink-0 items-center justify-between gap-2 px-3 py-2 text-[#fff5e4]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <ShellIcon name="sparkle" size={16} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-extrabold text-[#ffe5a3]">{title}</p>
          {state.remoteBuildId && (
            <p className="truncate text-[11px] text-[#e8d8be]/75">
              目标版本: {state.remoteBuildId}
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        disabled={state.applying}
        onClick={onApply}
        className="arcade-btn arcade-btn-emerald shrink-0 px-3 py-1.5 text-xs font-black disabled:opacity-60"
      >
        {state.applying ? zhCN.update.applying : zhCN.update.action}
      </button>
    </div>
  );
}
