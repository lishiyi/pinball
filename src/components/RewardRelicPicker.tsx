import { getRelic } from '../data/relics';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { GameIcon } from './GameIcon';
import { RelicIcon } from './RelicIcon';

interface RewardRelicPickerProps {
  relicChoices: readonly string[];
  selectedRelicId: string | null;
  rerollsLeft: number;
  onSelectRelic: (relicId: string | null) => void;
  onRerollRelics?: () => void;
}

/**
 * Compact 3-column horizontal relic picker matching the Squad & Camp 3-choice
 * layout, paired with a tap-to-inspect detail drawer right underneath.
 */
export function RewardRelicPicker({
  relicChoices,
  selectedRelicId,
  rerollsLeft,
  onSelectRelic,
  onRerollRelics,
}: RewardRelicPickerProps) {
  if (relicChoices.length === 0) return null;

  const selectedRelic = selectedRelicId ? getRelic(selectedRelicId) : undefined;
  const gridColsClass =
    relicChoices.length <= 1
      ? 'grid-cols-1'
      : relicChoices.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-3';

  return (
    <section data-testid="reward-relic-section" className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-1 px-0.5">
        <h3 className="inline-flex min-w-0 items-center gap-1 truncate text-[11.5px] font-extrabold text-[#ffe394]">
          <GameIcon name="sparkle" size={14} />
          <span>① {zhCN.m2.rewardRelicPick}</span>
        </h3>
        <div className="flex shrink-0 items-center gap-1.5">
          {rerollsLeft > 0 && onRerollRelics && (
            <button
              type="button"
              data-testid="relic-reroll-btn"
              onClick={() => {
                void audioEngine.unlock();
                audioEngine.playCoinChime();
                onRerollRelics();
              }}
              className="arcade-btn arcade-btn-sky inline-flex min-h-[28px] items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold"
            >
              <GameIcon name="refresh" size={12} />
              <span>刷新({rerollsLeft})</span>
            </button>
          )}
          <button
            type="button"
            data-testid="relic-skip-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onSelectRelic(null);
            }}
            className={`min-h-[28px] rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold transition-colors ${
              selectedRelicId === null
                ? 'border-[#ffe6a3] bg-[#ffbe55] text-[#221206]'
                : 'border-white/15 bg-[#2a1a38] text-[#e8d8be]'
            }`}
          >
            不选遗物
          </button>
        </div>
      </div>

      {/* Horizontal 3-choice relic grid */}
      <div className={`grid gap-1.5 ${gridColsClass}`}>
        {relicChoices.map((relicId) => {
          const relic = getRelic(relicId);
          if (!relic) return null;
          const selected = selectedRelicId === relicId;
          const isRare = relic.rarity === 'rare';
          return (
            <button
              key={relicId}
              type="button"
              data-testid={`relic-choice-${relicId}`}
              aria-pressed={selected}
              onClick={() => {
                void audioEngine.unlock();
                audioEngine.playFlipperClick();
                onSelectRelic(relicId);
              }}
              className={`relative flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 px-1.5 py-2 text-center transition-all active:scale-[0.98] ${
                selected
                  ? 'border-[#ffd978] bg-[#3b2550] ring-2 ring-[#ffbe55]/75 shadow-[inset_0_1px_0_rgba(255,243,204,0.35),0_2px_8px_rgba(255,190,85,0.22)]'
                  : 'border-[#d4a85c]/28 bg-[#251734]/90 opacity-88 hover:opacity-100'
              }`}
            >
              {selected && (
                <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#5bd1a4] text-[#17281f] shadow-sm">
                  <GameIcon name="check" size={10} />
                </span>
              )}
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-[#160e1f] ${
                  selected
                    ? 'border-[#ffe294]/80 shadow-[inset_0_0_10px_rgba(255,204,96,0.22)]'
                    : isRare
                      ? 'border-[#b58cff]/50'
                      : 'border-[#5bd1a4]/40'
                }`}
              >
                <RelicIcon iconKey={relic.icon} size={30} />
              </span>
              <span className="w-full truncate text-[11px] font-black leading-tight text-[#fff5e4]">
                {relic.name}
              </span>
              <span
                className={`rounded-full px-1.5 py-[1px] text-[9.5px] font-extrabold leading-tight ${
                  isRare ? 'bg-[#b58cff]/28 text-[#e5d4ff]' : 'bg-[#5bd1a4]/22 text-[#9ff0d1]'
                }`}
              >
                {isRare ? '稀有' : '普通'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected relic detail panel (tap any card above to inspect & select) */}
      {selectedRelic ? (
        <div
          data-testid="relic-detail-panel"
          className="cabinet-well flex items-start gap-2 border-[#ffbe55]/45 px-2.5 py-2 text-left"
        >
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#d4a85c]/45 bg-[#160e1f]">
            <RelicIcon iconKey={selectedRelic.icon} size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[11.5px] font-black leading-tight text-[#ffe5a3]">
                {selectedRelic.name}
              </span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-extrabold ${
                  selectedRelic.rarity === 'rare'
                    ? 'bg-[#b58cff]/28 text-[#e5d4ff]'
                    : 'bg-[#5bd1a4]/22 text-[#9ff0d1]'
                }`}
              >
                {selectedRelic.rarity === 'rare' ? '稀有' : '普通'}
              </span>
              <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[10px] font-extrabold text-[#7fe6bf]">
                <GameIcon name="check" size={11} />
                <span>已选</span>
              </span>
            </div>
            <p className="mt-0.5 text-[10.5px] font-semibold leading-snug text-[#f5e7cf]/90">
              {selectedRelic.description}
            </p>
          </div>
        </div>
      ) : (
        <div
          data-testid="relic-detail-panel"
          className="cabinet-well px-2.5 py-1.5 text-center text-[10.5px] font-semibold text-[#e8d8be]/70"
        >
          暂不携带遗物 · 点击上方任意遗物可查看详情并选择
        </div>
      )}
    </section>
  );
}
