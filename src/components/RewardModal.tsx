import { useEffect, useState } from 'react';
import {
  CROSS_TABLE_HEAL_PERCENT,
  formatHeartsText,
  getExpeditionTable,
  roundToHalfHeart,
  STAGE_REST_HEAL_PERCENT,
} from '../data/biomes';
import { getCreature, MAX_SKILL_LEVEL } from '../data/creatures';
import { getRelic } from '../data/relics';
import { getNextPlayableTable } from '../game/expeditionPlan';
import type { CampSupplyAction } from '../game/progression';
import type { ActiveRunState, PendingStageRestState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';
import { HeartBar } from './HeartBar';

interface RewardModalProps {
  reward: PendingStageRestState;
  run: ActiveRunState;
  onRerollRelics?: () => void;
  onClaim: (chosenRelicId: string | null, campAction: CampSupplyAction | null) => void;
}

export function RewardModal({ reward, run, onRerollRelics, onClaim }: RewardModalProps) {
  const upgradableSquadIds = run.squad.filter((id) => (run.skillLevels[id] ?? 1) < MAX_SKILL_LEVEL);
  const allSkillsMaxed = upgradableSquadIds.length === 0;
  const isFullHp = run.hp >= run.maxHp;

  const [selectedRelicId, setSelectedRelicId] = useState<string | null>(
    reward.relicChoices[0] ?? null,
  );
  const [campKind, setCampKind] = useState<'heal' | 'egg' | 'upgrade_skill'>(() =>
    isFullHp ? 'egg' : 'heal',
  );
  const [selectedSkillCreatureId, setSelectedSkillCreatureId] = useState<string>(
    upgradableSquadIds[0] ?? run.squad[0] ?? 'ember_fox',
  );

  // Sync default selected relic whenever choices are rerolled
  useEffect(() => {
    setSelectedRelicId((prev) =>
      prev && reward.relicChoices.includes(prev) ? prev : (reward.relicChoices[0] ?? null),
    );
  }, [reward.relicChoices]);

  // Sync default upgradable skill target and fall back if full HP or all squad skills are maxed
  useEffect(() => {
    if (reward.isTableBoss) return;
    if (isFullHp && campKind === 'heal') {
      setCampKind('egg');
    }
    const firstUpgradable = run.squad.find((id) => (run.skillLevels[id] ?? 1) < MAX_SKILL_LEVEL);
    if (!firstUpgradable) {
      setCampKind((prev) => (prev === 'upgrade_skill' ? (isFullHp ? 'egg' : 'heal') : prev));
      setSelectedSkillCreatureId(run.squad[0] ?? 'ember_fox');
      return;
    }
    setSelectedSkillCreatureId((prev) =>
      run.squad.includes(prev) && (run.skillLevels[prev] ?? 1) < MAX_SKILL_LEVEL
        ? prev
        : firstUpgradable,
    );
  }, [campKind, isFullHp, reward.isTableBoss, run.squad, run.skillLevels]);

  const tableCfg = getExpeditionTable(reward.tableNumber);
  const nextTableNum = reward.isTableBoss ? getNextPlayableTable(reward.tableNumber) : null;
  const nextTableCfg = nextTableNum ? getExpeditionTable(nextTableNum) : null;
  const rerollsLeft = run.relicRerollsLeft ?? 0;

  const candyEntries = Object.entries(reward.candiesEarned);
  const healPreview = roundToHalfHeart(run.maxHp * STAGE_REST_HEAL_PERCENT);
  const crossTableHealPreview = roundToHalfHeart(run.maxHp * CROSS_TABLE_HEAL_PERCENT);
  const nextStage = Math.min(3, reward.clearedStage + 1);

  const handleConfirm = () => {
    void audioEngine.unlock();
    audioEngine.playCoinChime();
    if (reward.isTableBoss) {
      onClaim(null, null);
      return;
    }
    const effectiveCampKind =
      (campKind === 'upgrade_skill' && allSkillsMaxed) || (campKind === 'heal' && isFullHp)
        ? 'egg'
        : campKind;
    const campAction: CampSupplyAction =
      effectiveCampKind === 'upgrade_skill'
        ? { kind: 'upgrade_skill', creatureId: selectedSkillCreatureId }
        : { kind: effectiveCampKind };
    onClaim(selectedRelicId, campAction);
  };

  return (
    <div
      data-testid="reward-modal"
      className="mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col overflow-hidden px-3 pt-2"
    >
      <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-4">
        {/* Stage Clear / Boss Victory Summary Card */}
        <div className="sticker-card p-2.5 text-center">
          <div className="text-2xl">{reward.isTableBoss ? '👑' : '🎉'}</div>
          <h2 className="mt-1 text-base font-extrabold text-[#462c49]">
            {reward.isTableBoss
              ? `${tableCfg.bossName}击败！第 ${reward.tableNumber} 台通关！`
              : `第 ${reward.tableNumber} 台 · 阶段 ${reward.clearedStage}/3 完成`}
          </h2>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-extrabold">
            <span className="rounded-full bg-[#ffbe55]/40 px-2.5 py-0.5 text-[#462c49]">
              ⭐ +{reward.coinsEarned} 星币
            </span>
            {reward.chestBonusCoins > 0 && (
              <span className="rounded-full bg-[#f7ebd4] px-2 py-0.5 text-[#5a385e]">
                宝箱 +{reward.chestBonusCoins}
              </span>
            )}
            {(reward.rankBonusCoins ?? 0) > 0 && (
              <span className="rounded-full bg-[#f7ebd4] px-2 py-0.5 text-[#5a385e]">
                ★Lv.{reward.rankLevel ?? run.rankLevel} +{reward.rankBonusCoins}
              </span>
            )}
            {(reward.relicBonusCoins ?? 0) > 0 && (
              <span className="rounded-full bg-[#f7ebd4] px-2 py-0.5 text-[#5a385e]">
                遗物 +{reward.relicBonusCoins}
              </span>
            )}
            {(reward.supportBonusCoins ?? 0) > 0 && (
              <span className="rounded-full bg-[#f7ebd4] px-2 py-0.5 text-[#5a385e]">
                助战 +{reward.supportBonusCoins}
              </span>
            )}
            {!reward.isTableBoss && reward.hpHealed > 0 && (
              <span className="rounded-full bg-[#5bd1a4]/30 px-2.5 py-0.5 text-[#1d543e]">
                ❤️ 阶段回血 +{formatHeartsText(reward.hpHealed)}
              </span>
            )}
            {reward.isTableBoss && nextTableCfg && (
              <span className="rounded-full bg-[#5bd1a4]/30 px-2.5 py-0.5 text-[#1d543e]">
                ❤️ 跨台休整 +{formatHeartsText(crossTableHealPreview)}
              </span>
            )}
            {run.tableBondStacks > 0 && (
              <span className="rounded-full bg-[#ff99c8]/30 px-2.5 py-0.5 text-[#5a2240]">
                💞 本台羁绊 +{run.tableBondStacks * 8}%（{run.tableBondStacks}/3）
              </span>
            )}
            {!reward.isTableBoss && run.carryMultiball && (
              <span className="rounded-full bg-[#6ec8ff]/35 px-2.5 py-0.5 text-[#182e46]">
                ✨ 双球将带入下一阶段！
              </span>
            )}
          </div>

          {(reward.newUnlocks.length > 0 ||
            candyEntries.length > 0 ||
            reward.bossFirstClearBabyId ||
            reward.bossRepeatCandyId) && (
            <div className="mt-2.5 rounded-xl bg-[#f7ebd4] p-2 text-left">
              {reward.bossFirstClearBabyId && (
                <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-[#ffbe55]/35 px-2 py-1.5 text-xs font-extrabold text-[#462c49]">
                  <CreatureBadge creatureId={reward.bossFirstClearBabyId} size={28} />
                  <span>
                    {zhCN.m2.rewardBossBabyGift}「{getCreature(reward.bossFirstClearBabyId).name}
                    」！
                  </span>
                </div>
              )}
              {reward.bossRepeatCandyId && (
                <div className="mb-1 text-xs font-extrabold text-[#5a385e]">
                  🍬 重复击败奖励：{getCreature(reward.bossRepeatCandyId).name}糖果 +3
                </div>
              )}
              {reward.newUnlocks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-extrabold text-[#ff7b6b]">💖 新收录萌宠：</span>
                  {reward.newUnlocks.map((id) => (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 rounded-full bg-[#fff8ec] px-2 py-0.5 text-[11px] font-extrabold text-[#462c49]"
                    >
                      <CreatureBadge creatureId={id} size={18} />
                      {getCreature(id).name}
                    </span>
                  ))}
                </div>
              )}
              {candyEntries.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#5a385e]">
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

        {/* Part 1: 3-Choice Relic Picker (Stage 1 & 2) */}
        {!reward.isTableBoss && reward.relicChoices.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1 px-1">
              <h3 className="text-xs font-extrabold text-[#ffbe55]">
                ① ✨ {zhCN.m2.rewardRelicPick}
              </h3>
              <div className="flex items-center gap-1.5">
                {rerollsLeft > 0 && onRerollRelics && (
                  <button
                    type="button"
                    data-testid="relic-reroll-btn"
                    onClick={() => {
                      void audioEngine.unlock();
                      audioEngine.playCoinChime();
                      onRerollRelics();
                    }}
                    className="min-h-[30px] rounded-full bg-[#6ec8ff] px-2.5 py-1 text-[11px] font-extrabold text-[#182e46]"
                  >
                    🔄 刷新({rerollsLeft})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedRelicId(null)}
                  className={`min-h-[30px] rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                    selectedRelicId === null
                      ? 'bg-[#ffbe55] text-[#23152a]'
                      : 'bg-white/15 text-[#f7ebd4]'
                  }`}
                >
                  不选遗物
                </button>
              </div>
            </div>
            {reward.relicChoices.map((relicId) => {
              const relic = getRelic(relicId);
              if (!relic) return null;
              const selected = selectedRelicId === relicId;
              return (
                <button
                  key={relicId}
                  type="button"
                  data-testid={`relic-choice-${relicId}`}
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.playFlipperClick();
                    setSelectedRelicId(relicId);
                  }}
                  className={`sticker-card flex items-center gap-2 p-2 text-left transition-all ${
                    selected ? 'bg-[#fff4d4] ring-3 ring-[#ffbe55]' : 'opacity-90'
                  }`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#ffbe55]/30 text-lg">
                    {relic.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-[#462c49]">{relic.name}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          relic.rarity === 'rare'
                            ? 'bg-[#b58cff]/35 text-[#462c49]'
                            : 'bg-[#5bd1a4]/30 text-[#1d543e]'
                        }`}
                      >
                        {relic.rarity === 'rare' ? '稀有' : '普通'}
                      </span>
                      {selected && (
                        <span className="ml-auto text-[11px] font-extrabold text-[#1d543e]">
                          ✓ 已选
                        </span>
                      )}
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

        {/* Part 2: Unified Camp Supply 3-Choice */}
        {!reward.isTableBoss && (
          <section className="flex flex-col gap-1.5 pb-1">
            <div className="flex flex-wrap items-center justify-between gap-1 px-1">
              <h3 className="text-xs font-extrabold text-[#5bd1a4]">② 🔥 营地补给三选一</h3>
              <HeartBar hp={run.hp} maxHp={run.maxHp} compact />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="rest-camp-heal"
                disabled={isFullHp}
                onClick={() => {
                  if (!isFullHp) setCampKind('heal');
                }}
                className={`rounded-xl border-2 p-2 text-center transition-all ${
                  isFullHp
                    ? 'cursor-not-allowed border-white/10 bg-[#3b2747]/45 text-[#fff8ec]/45 opacity-65'
                    : campKind === 'heal'
                      ? 'border-[#462c49] bg-[#5bd1a4] text-[#1d3a2f] ring-2 ring-[#fff8ec]'
                      : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                }`}
              >
                <div className="text-lg">🍖</div>
                <div className="mt-0.5 text-[11px] font-extrabold">回血 35%</div>
                <div className="text-[10px] font-bold opacity-85">
                  {isFullHp ? '已满血' : `+${formatHeartsText(healPreview)}`}
                </div>
              </button>

              <button
                type="button"
                data-testid="rest-camp-egg"
                onClick={() => setCampKind('egg')}
                className={`rounded-xl border-2 p-2 text-center transition-all ${
                  campKind === 'egg'
                    ? 'border-[#462c49] bg-[#ffbe55] text-[#23152a] ring-2 ring-[#fff8ec]'
                    : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                }`}
              >
                <div className="text-lg">🥚</div>
                <div className="mt-0.5 text-[11px] font-extrabold">当场孵蛋</div>
                <div className="text-[10px] font-bold opacity-85">新宠/糖果+4</div>
              </button>

              <button
                type="button"
                data-testid="rest-camp-skill"
                disabled={allSkillsMaxed}
                onClick={() => setCampKind('upgrade_skill')}
                className={`rounded-xl border-2 p-2 text-center transition-all ${
                  allSkillsMaxed
                    ? 'cursor-not-allowed border-white/10 bg-[#3b2747]/50 text-[#fff8ec]/50'
                    : campKind === 'upgrade_skill'
                      ? 'border-[#462c49] bg-[#6ec8ff] text-[#182e46] ring-2 ring-[#fff8ec]'
                      : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                }`}
              >
                <div className="text-lg">⚡</div>
                <div className="mt-0.5 text-[11px] font-extrabold">强化技能 +1</div>
                <div className="text-[10px] font-bold opacity-85">
                  {allSkillsMaxed ? '全队已满级' : '必杀/被动成长'}
                </div>
              </button>
            </div>

            {campKind === 'upgrade_skill' && !allSkillsMaxed && (
              <div className="flex flex-wrap justify-center gap-1.5 rounded-xl bg-[#24182c] p-2">
                {run.squad.map((id, idx) => {
                  const lv = run.skillLevels[id] ?? 1;
                  const maxed = lv >= MAX_SKILL_LEVEL;
                  const active = selectedSkillCreatureId === id;
                  const isLeader = idx === 0;
                  const roleTag = isLeader ? '👑 必杀' : '✨ 被动';
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`rest-skill-target-${idx}`}
                      disabled={maxed}
                      onClick={() => setSelectedSkillCreatureId(id)}
                      className={`flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${
                        active
                          ? 'border-[#ffbe55] bg-[#ffbe55] text-[#23152a]'
                          : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                      } ${maxed ? 'opacity-45' : ''}`}
                    >
                      <CreatureBadge creatureId={id} size={18} />
                      <span>{getCreature(id).name}</span>
                      <span className="opacity-90">
                        {roleTag} {maxed ? 'MAX' : `Lv.${lv}→Lv.${lv + 1}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Pinned Solid Primary Action CTA (separated cleanly from scroll area) */}
      <div className="relative z-10 shrink-0 border-t border-white/10 bg-[#2d1f36] pt-2 pb-2.5">
        <button
          type="button"
          data-testid="reward-continue-btn"
          onClick={handleConfirm}
          className="sticker-btn min-h-[44px] w-full bg-[#5bd1a4] py-2.5 text-sm font-extrabold text-[#1d3a2f]"
        >
          {reward.isTableBoss
            ? nextTableCfg
              ? `▶ 前往第 ${nextTableCfg.tableNumber} 台 · ${nextTableCfg.name}`
              : `🏆 ${zhCN.m2.rewardFinishRun}`
            : `▶ 确认整备 · 进入阶段 ${nextStage}/3`}
        </button>
      </div>
    </div>
  );
}
