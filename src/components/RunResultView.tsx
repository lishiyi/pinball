import { formatHeartsText, getSecretBossHalfHpFloor, STANDARD_TABLE_COUNT } from '../data/biomes';
import { getCreature } from '../data/creatures';
import type { ActiveRunState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';
import { GameIcon, type GameIconName } from './GameIcon';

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

  const headingIcon: GameIconName = summary.trueClear
    ? 'clocktower'
    : summary.victory || summary.standardClearedFallback
      ? 'trophy'
      : 'sparkle';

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
      <div className="cabinet-panel-gold w-full max-w-[366px] p-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#f5d07a]/70 bg-gradient-to-b from-[#49305e] to-[#21142d] shadow-[0_0_20px_rgba(255,198,92,0.28)]">
          <GameIcon name={headingIcon} size={34} />
        </div>
        <h2 className="mt-2 text-lg font-black tracking-wide text-[#ffe5a3]">{headingTitle}</h2>

        {showSecretChoice && (
          <p className="mt-1.5 inline-flex items-center justify-center gap-1 rounded-xl border border-[#5bd1a4]/45 bg-[#5bd1a4]/15 px-2.5 py-1 text-[11px] font-extrabold text-[#9ff0d1]">
            <GameIcon name="trophy" size={12} />
            <span>四大主题弹珠台全通胜利！常规奖励已全额落袋。</span>
          </p>
        )}
        {summary.trueClear && (
          <p className="mt-1.5 inline-flex items-center justify-center gap-1 rounded-xl border border-[#b58cff]/55 bg-[#a879e6]/20 px-2.5 py-1 text-[11px] font-extrabold text-[#e7d6ff]">
            <GameIcon name="clocktower" size={12} />
            <span>已点亮「幽影钟楼征服者」徽章 · 额外发放 +50% 终局赏金！</span>
          </p>
        )}
        {!summary.victory && summary.standardClearedFallback && (
          <p className="mt-1.5 inline-flex items-center justify-center gap-1 rounded-xl border border-[#5bd1a4]/45 bg-[#5bd1a4]/18 px-2.5 py-1 text-[11px] font-extrabold text-[#9ff0d1]">
            <GameIcon name="check" size={12} />
            <span>前 4 台通关记录、首通与常规星币/糖果已全额保留，零进度惩罚！</span>
          </p>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-extrabold">
          <div className="cabinet-well p-2.5 text-[#fff5e4]">
            <div className="text-[11px] text-[#e8d8be]/75">完成波次</div>
            <div className="mt-0.5 text-base font-black tabular-nums">
              {summary.stagesCleared} 波
            </div>
          </div>
          <div className="cabinet-well p-2.5 text-[#ffe394]">
            <div className="text-[11px] text-[#e8d8be]/75">获得星币</div>
            <div className="mt-0.5 inline-flex items-center justify-center gap-1 text-base font-black tabular-nums">
              <GameIcon name="starCoin" size={15} />
              <span>+{summary.coinsEarned}</span>
            </div>
          </div>
        </div>

        {(summary.capturedIds.length > 0 || summary.bossBabiesUnlocked.length > 0) && (
          <div className="cabinet-well mt-3 p-2.5 text-left">
            <div className="text-[11px] font-extrabold text-[#ffe5a3]">本局收获萌宠</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {summary.bossBabiesUnlocked.map((babyId) => (
                <span
                  key={`boss-baby-${babyId}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[#ffbe55]/55 bg-[#ffbe55]/18 px-2 py-0.5 text-[11px] font-extrabold text-[#ffe5a3]"
                >
                  <CreatureBadge creatureId={babyId} size={20} />
                  {getCreature(babyId).name}
                </span>
              ))}
              {summary.capturedIds.map((id, idx) => (
                <span
                  key={`${id}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#2d1d3c] px-2 py-0.5 text-[11px] font-extrabold text-[#fff5e4]"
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
            className="mt-3 rounded-2xl border-2 border-[#a879e6]/70 bg-[#151226] p-3 text-left text-[#f2ecff]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-black text-[#e6c47e]">
                <GameIcon name="clocktower" size={14} />
                <span>隐藏终局 · 幽影钟楼战前整备</span>
              </span>
              <span className="rounded-full border border-[#b58cff]/45 bg-[#a879e6]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#e4d4ff]">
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
                        : 'border-white/15 bg-[#201c34] text-[#dcd6f0]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold opacity-85">
                      {isLeader && <GameIcon name="crown" size={10} />}
                      <span>{isLeader ? '队长' : '点选换队长'}</span>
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
              className="mt-2 flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/8 px-2.5 py-1.5 text-[11px] font-extrabold text-[#ffe4b5]"
            >
              <GameIcon name="heart" size={12} />
              <span>
                {needsHalfHeal
                  ? `战前保底：进台自动恢复至 ${formatHeartsText(halfFloor)}（当前 ${formatHeartsText(secretChoiceRun.hp)}）`
                  : `当前血量 ${formatHeartsText(secretChoiceRun.hp)}/${formatHeartsText(secretChoiceRun.maxHp)}（原样保留进入）`}
              </span>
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
                className="arcade-btn arcade-btn-amethyst inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 py-2.5 text-sm font-black"
              >
                <GameIcon name="clocktower" size={16} />
                <span>挑战隐藏终局 · 幽影钟楼</span>
              </button>
              <button
                type="button"
                data-testid="result-return-home-btn"
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.playCoinChime();
                  onFinishStandardVictory?.();
                }}
                className="arcade-btn arcade-btn-brass inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 py-2 text-sm font-black"
              >
                <GameIcon name="trophy" size={15} />
                <span>凯旋结算</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            data-testid="result-return-home-btn"
            onClick={onReturnHome}
            className="arcade-btn arcade-btn-brass mt-4 inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 py-2.5 text-sm font-black"
          >
            <GameIcon name="camp" size={16} />
            <span>{zhCN.m2.resultReturnHome}</span>
          </button>
        )}
      </div>
    </div>
  );
}
