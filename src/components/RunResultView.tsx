import { TOTAL_TABLES } from '../data/biomes';
import { getCreature } from '../data/creatures';
import { zhCN } from '../locales/zh-CN';
import { CreatureBadge } from './CreatureBadge';

export interface RunSummaryInfo {
  readonly victory: boolean;
  readonly tableNumber: number;
  readonly stagesCleared: number;
  readonly coinsEarned: number;
  readonly capturedIds: readonly string[];
  readonly bossBabiesUnlocked: readonly string[];
}

interface RunResultViewProps {
  summary: RunSummaryInfo;
  onReturnHome: () => void;
}

export function RunResultView({ summary, onReturnHome }: RunResultViewProps) {
  return (
    <div
      data-testid="run-result-view"
      className="touch-scroll mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-4"
    >
      <div className="sticker-card w-full max-w-[350px] p-4 text-center">
        <div className="text-4xl">{summary.victory ? '🏆' : '💫'}</div>
        <h2 className="mt-1.5 text-lg font-extrabold text-[#462c49]">
          {summary.victory
            ? summary.tableNumber >= TOTAL_TABLES
              ? '四大主题弹珠台全通胜利！'
              : zhCN.m2.resultVictoryTitle
            : zhCN.m2.resultDefeatTitle}
        </h2>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-extrabold">
          <div className="rounded-xl bg-[#f7ebd4] p-2.5 text-[#462c49]">
            <div className="text-[11px] opacity-75">完成波次</div>
            <div className="mt-0.5 text-base">{summary.stagesCleared} 波</div>
          </div>
          <div className="rounded-xl bg-[#f7ebd4] p-2.5 text-[#462c49]">
            <div className="text-[11px] opacity-75">获得星币</div>
            <div className="mt-0.5 text-base">⭐ +{summary.coinsEarned}</div>
          </div>
        </div>

        {(summary.capturedIds.length > 0 || summary.bossBabiesUnlocked.length > 0) && (
          <div className="mt-3 rounded-xl bg-[#f7ebd4] p-2.5 text-left">
            <div className="text-[11px] font-extrabold text-[#462c49]">本局收获萌宠：</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {summary.bossBabiesUnlocked.map((babyId) => (
                <span
                  key={`boss-baby-${babyId}`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#ffbe55]/40 px-2 py-0.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  <CreatureBadge creatureId={babyId} size={20} />
                  {getCreature(babyId).name}
                </span>
              ))}
              {summary.capturedIds.map((id, idx) => (
                <span
                  key={`${id}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#fff8ec] px-2 py-0.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  <CreatureBadge creatureId={id} size={20} />
                  {getCreature(id).name}
                </span>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          data-testid="result-return-home-btn"
          onClick={onReturnHome}
          className="sticker-btn mt-4 min-h-[44px] w-full bg-[#ffbe55] py-2.5 text-sm font-extrabold text-[#23152a]"
        >
          🏕️ {zhCN.m2.resultReturnHome}
        </button>
      </div>
    </div>
  );
}
