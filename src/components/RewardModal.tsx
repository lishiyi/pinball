import { useEffect, useState } from 'react';
import {
  CROSS_TABLE_HEAL_PERCENT,
  formatHeartsText,
  getExpeditionTable,
  roundToHalfHeart,
  STAGE_REST_HEAL_PERCENT,
} from '../data/biomes';
import {
  evaluateSquadSynergy,
  getCreature,
  getCreatureStarLevel,
  getPassiveEffectiveValue,
  getPassiveTriggerEvery,
  getScaledSkillFreezeDuration,
  getScaledSkillPowerMult,
  MAX_SKILL_LEVEL,
} from '../data/creatures';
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
  onSwapLeader?: (slotIndex: number) => void;
  onClaim: (chosenRelicId: string | null, campAction: CampSupplyAction | null) => void;
}

export function RewardModal({
  reward,
  run,
  onRerollRelics,
  onSwapLeader,
  onClaim,
}: RewardModalProps) {
  const tableCfg = getExpeditionTable(reward.tableNumber);
  const nextTableNum = reward.isTableBoss ? getNextPlayableTable(reward.tableNumber) : null;
  const nextTableCfg = nextTableNum ? getExpeditionTable(nextTableNum) : null;
  const showRestChoices = !reward.isTableBoss || nextTableCfg !== null;
  const squadSynergy = evaluateSquadSynergy(run.squad);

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
    if (!showRestChoices) return;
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
  }, [campKind, isFullHp, showRestChoices, run.squad, run.skillLevels]);

  const rerollsLeft = run.relicRerollsLeft ?? 0;

  const candyEntries = Object.entries(reward.candiesEarned);
  const healPct = reward.isTableBoss ? CROSS_TABLE_HEAL_PERCENT : STAGE_REST_HEAL_PERCENT;
  const healPctLabel = Math.round(healPct * 100);
  const healPreview = roundToHalfHeart(run.maxHp * healPct);
  const nextStage = Math.min(3, reward.clearedStage + 1);

  const handleConfirm = () => {
    void audioEngine.unlock();
    audioEngine.playCoinChime();
    if (!showRestChoices) {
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
      className="mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col overflow-hidden"
    >
      <div className="touch-scroll no-scrollbar flex min-h-0 flex-1 flex-col gap-1.5 overflow-x-hidden overflow-y-auto px-3 pt-1.5 pb-1.5">
        {/* Table Clear / Cross-Table Camp Rest Summary Card */}
        <div className="sticker-card px-2.5 py-2 text-center">
          <h2 className="flex items-center justify-center gap-1 text-[15px] font-extrabold leading-tight text-[#462c49]">
            <span>{reward.isTableBoss ? '👑' : '🎉'}</span>
            <span>
              {reward.isTableBoss
                ? `${tableCfg.bossName}击败！第 ${reward.tableNumber} 台通关！`
                : `第 ${reward.tableNumber} 台 · 第 ${reward.clearedStage}/3 波完成`}
            </span>
          </h2>

          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1 text-[10.5px] font-extrabold">
            <span className="rounded-full bg-[#ffbe55]/40 px-2 py-0.5 text-[#462c49]">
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
            {(reward.sustainOverflowCoins ?? 0) > 0 && (
              <span
                data-testid="reward-sustain-overflow"
                className="rounded-full bg-[#ffbe55]/35 px-2 py-0.5 text-[#5a385e]"
              >
                ❤ 回心溢出转 +{reward.sustainOverflowCoins} 星币
              </span>
            )}
            {reward.hpHealed > 0 && (
              <span className="rounded-full bg-[#5bd1a4]/30 px-2 py-0.5 text-[#1d543e]">
                ❤️ 战后回血 +{formatHeartsText(reward.hpHealed)}
              </span>
            )}
            {!reward.isTableBoss && run.tableBondStacks > 0 && (
              <span className="rounded-full bg-[#ff99c8]/30 px-2 py-0.5 text-[#5a2240]">
                💞 本台羁绊 +{run.tableBondStacks * 8}%（{run.tableBondStacks}/3）
              </span>
            )}
            {!reward.isTableBoss && run.carryMultiball && (
              <span className="rounded-full bg-[#6ec8ff]/35 px-2 py-0.5 text-[#182e46]">
                ✨ 双球将带入下一波！
              </span>
            )}
          </div>

          {(reward.newUnlocks.length > 0 ||
            candyEntries.length > 0 ||
            reward.bossFirstClearBabyId ||
            reward.bossRepeatCandyId) && (
            <div className="mt-1.5 rounded-xl bg-[#f7ebd4] px-2 py-1.5 text-left">
              {reward.bossFirstClearBabyId && (
                <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-[#ffbe55]/35 px-2 py-1 text-[11px] font-extrabold text-[#462c49]">
                  <CreatureBadge creatureId={reward.bossFirstClearBabyId} size={24} />
                  <span>
                    {zhCN.m2.rewardBossBabyGift}「{getCreature(reward.bossFirstClearBabyId).name}
                    」！
                  </span>
                </div>
              )}
              {reward.bossRepeatCandyId && (
                <div className="mb-0.5 text-[11px] font-extrabold leading-tight text-[#5a385e]">
                  🍬 重复击败奖励：{getCreature(reward.bossRepeatCandyId).name}糖果 +3
                </div>
              )}
              {reward.newUnlocks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10.5px] font-extrabold text-[#ff7b6b]">
                    💖 新收录萌宠：
                  </span>
                  {reward.newUnlocks.map((id) => (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 rounded-full bg-[#fff8ec] px-1.5 py-0.5 text-[10.5px] font-extrabold text-[#462c49]"
                    >
                      <CreatureBadge creatureId={id} size={16} />
                      {getCreature(id).name}
                    </span>
                  ))}
                </div>
              )}
              {candyEntries.length > 0 && (
                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] font-bold text-[#5a385e]">
                  <span>🍬 糖果：</span>
                  {candyEntries.map(([id, count]) => (
                    <span key={id} className="rounded-full bg-[#fff8ec] px-1.5 py-0.5">
                      {getCreature(id).name} +{count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cross-Table Rest Squad Lineup & One-Click Leader Swap */}
        {showRestChoices && run.squad.length > 0 && (
          <section
            data-testid="rest-squad-section"
            className="rounded-2xl border border-white/15 bg-[#24182c]/90 px-2 py-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-1 px-0.5">
              <h3 className="text-[10.5px] font-extrabold text-[#f7ebd4]">
                🐾 出战阵容（1队长必杀 · 2助战被动）
              </h3>
              {squadSynergy && (
                <span
                  data-testid="rest-squad-synergy"
                  className="rounded-full bg-[#ffbe55]/25 px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#ffbe55]"
                >
                  {squadSynergy.label} · {squadSynergy.shortEffect}
                </span>
              )}
            </div>
            <div
              className={`mt-1 grid gap-1.5 ${
                run.squad.length <= 1
                  ? 'grid-cols-1'
                  : run.squad.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-3'
              }`}
            >
              {run.squad.map((id, idx) => {
                const creature = getCreature(id);
                const lv = run.skillLevels[id] ?? 1;
                const isLeader = idx === 0;
                return (
                  <div
                    key={id}
                    data-testid={`rest-squad-slot-${idx}`}
                    className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl border px-1 py-1 text-center ${
                      isLeader
                        ? 'border-[#ffbe55]/80 bg-[#462c49]/95 text-[#fff8ec]'
                        : 'border-white/15 bg-[#3b2747]/80 text-[#f7ebd4]'
                    }`}
                  >
                    <span
                      className={`max-w-full truncate rounded-full px-1.5 py-[2px] text-[9px] font-extrabold leading-none ${
                        isLeader ? 'bg-[#ffbe55] text-[#23152a]' : 'bg-black/30 text-[#f7ebd4]/85'
                      }`}
                    >
                      {isLeader ? '1号位 · 👑 队长' : `${idx + 1}号位 · ✨ 助战`}
                    </span>
                    <CreatureBadge creatureId={id} size={22} />
                    <span className="w-full truncate text-[10.5px] font-extrabold leading-tight">
                      {creature.name}
                    </span>
                    <span className="w-full truncate text-[9.5px] font-bold leading-tight opacity-80">
                      {isLeader ? `必杀 Lv.${lv}` : `${creature.passive.shortLabel} Lv.${lv}`}
                    </span>
                    {run.squad.length > 1 && !isLeader && onSwapLeader && (
                      <button
                        type="button"
                        data-testid={`rest-set-leader-${idx}`}
                        onClick={() => {
                          void audioEngine.unlock();
                          audioEngine.playFlipperClick();
                          onSwapLeader(idx);
                        }}
                        className="mt-0.5 rounded-full bg-[#ffbe55]/25 px-2 py-[2px] text-[9.5px] font-extrabold leading-tight text-[#ffbe55] ring-1 ring-[#ffbe55]/50 active:scale-95"
                      >
                        👑 换队长
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Part 1: 3-Choice Relic Picker (Cross-Table Rest after Table 1 & Table 2) */}
        {showRestChoices && reward.relicChoices.length > 0 && (
          <section className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1 px-0.5">
              <h3 className="min-w-0 truncate text-[11.5px] font-extrabold text-[#ffbe55]">
                ① ✨ {zhCN.m2.rewardRelicPick}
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
                    className="min-h-[26px] rounded-full bg-[#6ec8ff] px-2.5 py-0.5 text-[10.5px] font-extrabold text-[#182e46]"
                  >
                    🔄 刷新({rerollsLeft})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedRelicId(null)}
                  className={`min-h-[26px] rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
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
                  className={`sticker-card flex w-full items-center gap-2 px-2 py-1.5 text-left transition-all ${
                    selected ? 'bg-[#fff4d4] ring-2 ring-[#ffbe55]' : 'opacity-90'
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#ffbe55]/30 text-base">
                    {relic.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11.5px] font-extrabold leading-tight text-[#462c49]">
                        {relic.name}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-[1px] text-[9.5px] font-extrabold ${
                          relic.rarity === 'rare'
                            ? 'bg-[#b58cff]/35 text-[#462c49]'
                            : 'bg-[#5bd1a4]/30 text-[#1d543e]'
                        }`}
                      >
                        {relic.rarity === 'rare' ? '稀有' : '普通'}
                      </span>
                      {selected && (
                        <span className="ml-auto shrink-0 text-[10.5px] font-extrabold text-[#1d543e]">
                          ✓ 已选
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10.5px] font-semibold leading-snug text-[#5a385e]/90">
                      {relic.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </section>
        )}

        {/* Part 2: Unified Cross-Table Camp Supply 3-Choice */}
        {showRestChoices && (
          <section className="flex flex-col gap-1 pb-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1 px-0.5">
              <h3 className="text-[11.5px] font-extrabold text-[#5bd1a4]">
                ② 🔥 {reward.isTableBoss ? '跨台营地整备三选一' : '营地补给三选一'}
              </h3>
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
                className={`min-w-0 rounded-xl border-2 px-1.5 py-1.5 text-center transition-all ${
                  isFullHp
                    ? 'cursor-not-allowed border-white/10 bg-[#3b2747]/45 text-[#fff8ec]/45 opacity-65'
                    : campKind === 'heal'
                      ? 'border-[#462c49] bg-[#5bd1a4] text-[#1d3a2f] ring-2 ring-[#fff8ec]'
                      : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                }`}
              >
                <div className="text-base leading-none">🍖</div>
                <div className="mt-1 truncate text-[10.5px] font-extrabold leading-tight">
                  烤棉花糖 {healPctLabel}%
                </div>
                <div className="text-[9.5px] font-bold leading-tight opacity-85">
                  {isFullHp ? '已满血' : `+${formatHeartsText(healPreview)}`}
                </div>
              </button>

              <button
                type="button"
                data-testid="rest-camp-egg"
                onClick={() => setCampKind('egg')}
                className={`min-w-0 rounded-xl border-2 px-1.5 py-1.5 text-center transition-all ${
                  campKind === 'egg'
                    ? 'border-[#462c49] bg-[#ffbe55] text-[#23152a] ring-2 ring-[#fff8ec]'
                    : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                }`}
              >
                <div className="text-base leading-none">🥚</div>
                <div className="mt-1 truncate text-[10.5px] font-extrabold leading-tight">
                  营地孵蛋
                </div>
                <div className="text-[9.5px] font-bold leading-tight opacity-85">新宠/糖果+4</div>
              </button>

              <button
                type="button"
                data-testid="rest-camp-skill"
                disabled={allSkillsMaxed}
                onClick={() => setCampKind('upgrade_skill')}
                className={`min-w-0 rounded-xl border-2 px-1.5 py-1.5 text-center transition-all ${
                  allSkillsMaxed
                    ? 'cursor-not-allowed border-white/10 bg-[#3b2747]/50 text-[#fff8ec]/50'
                    : campKind === 'upgrade_skill'
                      ? 'border-[#462c49] bg-[#6ec8ff] text-[#182e46] ring-2 ring-[#fff8ec]'
                      : 'border-white/20 bg-[#3b2747] text-[#fff8ec]'
                }`}
              >
                <div className="text-base leading-none">⚡</div>
                <div className="mt-1 truncate text-[10.5px] font-extrabold leading-tight">
                  强化技能 +1
                </div>
                <div className="text-[9.5px] font-bold leading-tight opacity-85">
                  {allSkillsMaxed ? '全队已满级' : '必杀/被动成长'}
                </div>
              </button>
            </div>

            {campKind === 'upgrade_skill' && !allSkillsMaxed && (
              <div
                data-testid="rest-skill-picker"
                className="rounded-xl border border-[#6ec8ff]/35 bg-[#24182c] p-1.5"
              >
                <div
                  className={`grid gap-1.5 ${
                    run.squad.length <= 1
                      ? 'grid-cols-1'
                      : run.squad.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-3'
                  }`}
                >
                  {run.squad.map((id, idx) => {
                    const creature = getCreature(id);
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
                        onClick={() => {
                          void audioEngine.unlock();
                          audioEngine.playFlipperClick();
                          setSelectedSkillCreatureId(id);
                        }}
                        className={`relative flex min-w-0 flex-col items-center gap-0.5 rounded-xl border-2 px-1 py-1.5 text-center transition-all ${
                          active
                            ? 'border-[#ffbe55] bg-[#ffbe55] text-[#23152a] ring-1 ring-[#fff8ec]'
                            : 'border-white/15 bg-[#3b2747] text-[#fff8ec]'
                        } ${maxed ? 'cursor-not-allowed opacity-45' : ''}`}
                      >
                        {active && (
                          <span className="absolute top-1 right-1.5 text-[10px] font-black text-[#23152a]">
                            ✓
                          </span>
                        )}
                        <CreatureBadge creatureId={id} size={22} />
                        <span className="w-full truncate text-[10.5px] font-extrabold leading-tight">
                          {creature.name}
                        </span>
                        <span className="text-[9.5px] font-bold leading-tight opacity-85">
                          {roleTag}
                        </span>
                        <span
                          className={`mt-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none ${
                            active ? 'bg-[#23152a]/15 text-[#23152a]' : 'bg-black/25 text-[#ffbe55]'
                          }`}
                        >
                          {maxed ? 'MAX' : `Lv.${lv}→${lv + 1}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {(() => {
                  const selectedIdx = run.squad.indexOf(selectedSkillCreatureId);
                  if (selectedIdx < 0) return null;
                  const selectedCreature = getCreature(selectedSkillCreatureId);
                  const selectedIsLeader = selectedIdx === 0;
                  const curLv = run.skillLevels[selectedSkillCreatureId] ?? 1;
                  const nextLv = Math.min(MAX_SKILL_LEVEL, curLv + 1);
                  const stars = getCreatureStarLevel(run.creatureStars, selectedSkillCreatureId);

                  let previewText: string;
                  if (selectedIsLeader) {
                    const curMult = getScaledSkillPowerMult(
                      selectedCreature.skill.damageMult,
                      curLv,
                      stars,
                    ).toFixed(1);
                    const nextMult = getScaledSkillPowerMult(
                      selectedCreature.skill.damageMult,
                      nextLv,
                      stars,
                    ).toFixed(1);
                    if (selectedCreature.skill.kind === 'freeze_control') {
                      const curFreeze = getScaledSkillFreezeDuration(
                        selectedCreature.skill,
                        curLv,
                      ).toFixed(1);
                      const nextFreeze = getScaledSkillFreezeDuration(
                        selectedCreature.skill,
                        nextLv,
                      ).toFixed(1);
                      previewText = `👑 ${selectedCreature.skill.name} · 伤害 ${curMult}× → ${nextMult}× · 冻结 ${curFreeze}s → ${nextFreeze}s`;
                    } else {
                      previewText = `👑 ${selectedCreature.skill.name} · 必杀伤害 ${curMult}× → ${nextMult}×`;
                    }
                  } else {
                    const p = selectedCreature.passive;
                    if (p.kind === 'break_power') {
                      const curPct = Math.round(getPassiveEffectiveValue(p, curLv) * 100);
                      const nextPct = Math.round(getPassiveEffectiveValue(p, nextLv) * 100);
                      previewText = `✨ ${p.shortLabel} · 直撞 +${curPct}% → +${nextPct}%`;
                    } else if (p.kind === 'ult_charge_boost') {
                      const curPct = Math.round(getPassiveEffectiveValue(p, curLv) * 100);
                      const nextPct = Math.round(getPassiveEffectiveValue(p, nextLv) * 100);
                      previewText = `✨ ${p.shortLabel} · 充能 +${curPct}% → +${nextPct}%`;
                    } else if (p.kind === 'combo_bolt') {
                      const curHits = getPassiveTriggerEvery(p, curLv);
                      const nextHits = getPassiveTriggerEvery(p, nextLv);
                      previewText = `✨ ${p.shortLabel} · ${curHits} 连击 → ${nextHits} 连击`;
                    } else {
                      const curHp = getPassiveEffectiveValue(p, curLv);
                      const nextHp = getPassiveEffectiveValue(p, nextLv);
                      previewText = `✨ ${p.shortLabel} · 过台 +${formatHeartsText(curHp)} → +${formatHeartsText(nextHp)}`;
                    }
                  }
                  return (
                    <div
                      data-testid="rest-skill-preview"
                      className="mt-1 rounded-lg bg-[#3b2747]/75 px-2 py-1 text-center text-[10px] font-bold leading-snug text-[#f7ebd4]/95"
                    >
                      {previewText}
                    </div>
                  );
                })()}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Pinned Solid Primary Action CTA (separated cleanly from scroll area) */}
      <div className="relative z-10 shrink-0 border-t border-white/10 bg-[#2d1f36] px-3 pt-1.5 pb-2">
        <button
          type="button"
          data-testid="reward-continue-btn"
          onClick={handleConfirm}
          className="sticker-btn min-h-[42px] w-full bg-[#5bd1a4] py-2 text-[13px] font-extrabold text-[#1d3a2f]"
        >
          {reward.isTableBoss
            ? nextTableCfg
              ? `▶ 确认整备 · 前往第 ${nextTableCfg.tableNumber} 台（${nextTableCfg.name}）`
              : `🏆 ${zhCN.m2.rewardFinishRun}`
            : `▶ 确认整备 · 进入第 ${nextStage}/3 波`}
        </button>
      </div>
    </div>
  );
}
