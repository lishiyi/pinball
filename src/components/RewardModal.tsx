import { getCreature } from '../data/creatures';
import { getRelic } from '../data/relics';
import type { PendingRewardState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';

interface RewardModalProps {
  reward: PendingRewardState;
  onClaim: (chosenRelicId: string | null) => void;
}

export function RewardModal({ reward, onClaim }: RewardModalProps) {
  const candyEntries = Object.entries(reward.candiesEarned);

  return (
    <div
      data-testid="reward-modal"
      className="touch-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3"
    >
      <div className="sticker-card p-3.5 text-center">
        <div className="text-2xl">{reward.isFloorBoss ? '👑' : '🎉'}</div>
        <h2 className="mt-1 text-base font-extrabold text-[#462c49]">
          {reward.isFloorBoss ? zhCN.m2.rewardBossTitle : zhCN.m2.rewardTitle}
        </h2>

        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-xs font-extrabold">
          <span className="rounded-full bg-[#ffbe55]/35 px-2.5 py-1 text-[#462c49]">
            ⭐ +{reward.coinsEarned} 星币
          </span>
          <span className="rounded-full bg-[#5bd1a4]/30 px-2.5 py-1 text-[#215942]">
            ♥ 战后回血 +{reward.hpHealed} HP
          </span>
        </div>

        {/* Captured Creatures & Candies */}
        {(reward.newUnlocks.length > 0 || candyEntries.length > 0) && (
          <div className="mt-3 rounded-xl bg-[#f7ebd4] p-2.5 text-left">
            {reward.bossFirstClearBabyId && (
              <div className="mb-2 flex items-center gap-2 rounded-lg bg-[#ffbe55]/35 px-2 py-1.5 text-xs font-extrabold text-[#462c49]">
                <CreatureBadge creatureId={reward.bossFirstClearBabyId} size={30} />
                <span>
                  {zhCN.m2.rewardBossBabyGift}「{getCreature(reward.bossFirstClearBabyId).name}」！
                </span>
              </div>
            )}
            {reward.bossRepeatCandyId && (
              <div className="mb-1.5 text-xs font-extrabold text-[#5a385e]">
                🍬 {zhCN.m2.rewardBossRepeatCandy}
              </div>
            )}
            {reward.newUnlocks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold text-[#ff7b6b]">新收录萌宠：</span>
                {reward.newUnlocks.map((id) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 rounded-full bg-[#fff8ec] px-2 py-0.5 text-[11px] font-extrabold text-[#462c49]"
                  >
                    <CreatureBadge creatureId={id} size={20} />
                    {getCreature(id).name}
                  </span>
                ))}
              </div>
            )}
            {candyEntries.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#5a385e]">
                <span>🍬 糖果：</span>
                {candyEntries.map(([id, count]) => (
                  <span key={id} className="rounded-full bg-[#fff8ec] px-2 py-0.5">
                    {getCreature(id).name} +{count}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3-Choice Relic Picker (non-Boss rooms) */}
      {reward.relicChoices.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-center text-xs font-extrabold text-[#ffbe55]">
            ✨ {zhCN.m2.rewardRelicPick}
          </h3>
          {reward.relicChoices.map((relicId) => {
            const relic = getRelic(relicId);
            if (!relic) return null;
            return (
              <button
                key={relicId}
                type="button"
                data-testid={`relic-choice-${relicId}`}
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.playCoinChime();
                  onClaim(relicId);
                }}
                className="sticker-card flex items-center gap-3 p-3 text-left"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ffbe55]/30 text-2xl">
                  {relic.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-extrabold text-[#462c49]">{relic.name}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                        relic.rarity === 'rare'
                          ? 'bg-[#b58cff]/35 text-[#462c49]'
                          : 'bg-[#5bd1a4]/30 text-[#215942]'
                      }`}
                    >
                      {relic.rarity === 'rare' ? '稀有' : '普通'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold text-[#5a385e]/90">
                    {relic.description}
                  </p>
                </div>
              </button>
            );
          })}
        </section>
      )}

      <div className="mt-auto pb-2">
        <button
          type="button"
          data-testid="reward-continue-btn"
          onClick={() => {
            void audioEngine.unlock();
            audioEngine.playFlipperClick();
            onClaim(null);
          }}
          className="sticker-btn w-full bg-[#3b2747] py-2.5 text-xs font-extrabold text-[#fff8ec]"
        >
          {reward.isFloorBoss
            ? zhCN.m2.rewardFinishRun
            : reward.relicChoices.length > 0
              ? zhCN.m2.rewardSkipRelic
              : zhCN.m2.rewardContinueMap}
        </button>
      </div>
    </div>
  );
}
