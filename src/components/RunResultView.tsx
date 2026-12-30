import { formatHeartsText, getSecretBossHalfHpFloor, STANDARD_TABLE_COUNT } from '../data/biomes';
import { getCreature } from '../data/creatures';
import type { ActiveRunState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';

export interface RunSummaryInfo {
  readonly victory: boolean;
  readonly tableNumber: number;
  readonly stagesCleared: number;
  readonly coinsEarned: number;
  readonly capturedIds: readonly string[];
  readonly bossBabiesUnlocked: readonly string[];
  readonly trueClear?: boolean;
  readonly standardClearedFallback?: boolean;
}

interface RunResultViewProps {
  summary: RunSummaryInfo;
  secretChoiceRun?: ActiveRunState | null;
  onSwapLeader?: (slotIndex: number) => void;
  onEnterSecretBoss?: () => void;
  onFinishStandardVictory?: () => void;
  onReturnHome: () => void;
}

export function RunResultView({
  summary,
  secretChoiceRun,
  onSwapLeader,
  onEnterSecretBoss,
  onFinishStandardVictory,
  onReturnHome,
}: RunResultViewProps) {
  const showSecretChoice = Boolean(
    secretChoiceRun?.awaitingSecretBossChoice && onEnterSecretBoss && onFinishStandardVictory,
  );
  const halfFloor = secretChoiceRun ? getSecretBossHalfHpFloor(secretChoiceRun.maxHp) : 0;
  const needsHalfHeal = secretChoiceRun ? secretChoiceRun.hp < halfFloor : false;

  const headingIcon = summary.trueClear
    ? '🕰️'
    : summary.victory
      ? '🏆'
      : summary.standardClearedFallback
        ? '🏆'
        : '💫';

  const headingTitle = showSecretChoice
    ? '四台通关 · 隐藏终局抉择'
    : summary.trueClear
      ? '真结局通关 · 幽影钟楼征服者！'
      : summary.victory
        ? summary.tableNumber >= STANDARD_TABLE_COUNT
          ? '四大主题弹珠台全通胜利！'
          : zhCN.m2.resultVictoryTitle
        : summary.standardClearedFallback
          ? '常规 4 台已通关 · 幽影钟楼挑战未竟'
          : zhCN.m2.resultDefeatTitle;

  return (
    <div
      data-testid="run-result-view"
      className="touch-scroll mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-4"
    >
      <div className="sticker-card w-full max-w-[356px] p-4 text-center">
        <div className="text-4xl">{headingIcon}</div>
        <h2 className="mt-1.5 text-lg font-extrabold text-[#462c49]">{headingTitle}</h2>

        {showSecretChoice && (
          <p className="mt-1 rounded-lg bg-[#5bd1a4]/20 px-2.5 py-1 text-[11px] font-extrabold text-[#1d543e]">
            🎉 四大主题弹珠台全通胜利！常规奖励已全额落袋。
          </p>
        )}
        {summary.trueClear && (
          <p className="mt-1 rounded-lg bg-[#a879e6]/25 px-2.5 py-1 text-[11px] font-extrabold text-[#3c1f63]">
            ✨ 已点亮「🕰️ 幽影钟楼征服者」徽章 · 额外发放 +50% 终局赏金（星币/糖果）！
          </p>
        )}
        {!summary.victory && summary.standardClearedFallback && (
          <p className="mt-1 rounded-lg bg-[#5bd1a4]/25 px-2.5 py-1 text-[11px] font-extrabold text-[#1d543e]">
            ✅ 前 4 台通关记录、首通与常规星币/糖果已全额保留，零进度惩罚！
          </p>
        )}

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

        {showSecretChoice && secretChoiceRun ? (
          <div
            data-testid="secret-boss-choice-panel"
            className="mt-3 rounded-2xl border-2 border-[#a879e6]/70 bg-[#1a1829] p-3 text-left text-[#f2ecff]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#d6b26e]">
                🕰️ 隐藏终局 · 幽影钟楼战前整备
              </span>
              <span className="rounded-full bg-[#a879e6]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#e4d4ff]">
                高难真首领
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-snug font-semibold text-[#c9c3de]">
              前 4 台通关奖励已安全落袋；进门不发新遗物与技能升级，点助战宠可免费换队长。
            </p>

            {/* Embedded Free Leader Swap */}
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {secretChoiceRun.squad.map((id, idx) => {
                const c = getCreature(id);
                const isLeader = idx === 0;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`secret-prep-slot-${idx}`}
                    onClick={() => {
                      void audioEngine.unlock();
                      if (!isLeader && onSwapLeader) {
                        audioEngine.playCoinChime();
                        onSwapLeader(idx);
                      } else {
                        audioEngine.playFlipperClick();
                      }
                    }}
                    className={`flex flex-col items-center rounded-xl border px-1.5 py-1.5 text-center transition-colors ${
                      isLeader
                        ? 'border-[#d6b26e] bg-[#2f2848] text-[#fff2cc]'
                        : 'border-white/20 bg-[#231f36] text-[#dcd6f0]'
                    }`}
                  >
                    <span className="text-[9px] font-extrabold opacity-85">
                      {isLeader ? '👑队长' : '点选换队长'}
                    </span>
                    <CreatureBadge creatureId={id} size={28} />
                    <span className="mt-0.5 w-full truncate text-[10px] font-extrabold">
                      {c.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Half-HP Floor Indicator */}
            <div
              data-testid="secret-prep-hp-note"
              className="mt-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-extrabold text-[#ffe4b5]"
            >
              {needsHalfHeal
                ? `❤️ 战前保底：进台自动恢复至 ${formatHeartsText(halfFloor)}（当前 ${formatHeartsText(secretChoiceRun.hp)}）`
                : `❤️ 当前血量 ${formatHeartsText(secretChoiceRun.hp)}/${formatHeartsText(secretChoiceRun.maxHp)}（原样保留进入）`}
            </div>

            <div className="mt-3 flex flex-col gap-2">
              <button
                type="button"
                data-testid="enter-secret-boss"
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.playCaptureHeart();
                  onEnterSecretBoss?.();
                }}
                className="sticker-btn min-h-[44px] w-full bg-[#a879e6] py-2.5 text-sm font-extrabold text-[#160f24]"
              >
                🕰️ 挑战隐藏终局 · 幽影钟楼
              </button>
              <button
                type="button"
                data-testid="result-return-home-btn"
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.playCoinChime();
                  onFinishStandardVictory?.();
                }}
                className="sticker-btn min-h-[42px] w-full bg-[#ffbe55] py-2 text-sm font-extrabold text-[#23152a]"
              >
                🏆 凯旋结算
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            data-testid="result-return-home-btn"
            onClick={onReturnHome}
            className="sticker-btn mt-4 min-h-[44px] w-full bg-[#ffbe55] py-2.5 text-sm font-extrabold text-[#23152a]"
          >
            🏕️ {zhCN.m2.resultReturnHome}
          </button>
        )}
      </div>
    </div>
  );
}
