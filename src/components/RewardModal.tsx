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
import { GameIcon, resolveGameIconName } from './GameIcon';
import { HeartBar } from './HeartBar';
import { RelicIcon } from './RelicIcon';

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

  useEffect(() => {
    setSelectedRelicId((prev) =>
      prev && reward.relicChoices.includes(prev) ? prev : (reward.relicChoices[0] ?? null),
    );
  }, [reward.relicChoices]);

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
      <div className="touch-scroll no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto px-3 pt-2 pb-2">
        {/* Table Clear / Rest Summary Plaque */}
        <div className="cabinet-panel-gold px-3 py-2.5 text-center">
          <h2 className="flex items-center justify-center gap-1.5 text-[15px] font-black leading-tight text-[#ffe5a3]">
            <GameIcon name={reward.isTableBoss ? 'crown' : 'trophy'} size={16} />
            <span>
              {reward.isTableBoss
                ? `${tableCfg.bossName}击败！第 ${reward.tableNumber} 台通关！`
                : `第 ${reward.tableNumber} 台 · 第 ${reward.clearedStage}/3 波完成`}
            </span>
          </h2>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1 text-[10.5px] font-extrabold">
            <span className="score-counter px-2 py-0.5 text-[#ffe394]">
              <GameIcon name="starCoin" size={12} />
              <span>+{reward.coinsEarned} 星币</span>
            </span>
            {reward.chestBonusCoins > 0 && (
              <span className="score-counter px-2 py-0.5 text-[#e8d8be]">
                宝箱 +{reward.chestBonusCoins}
              </span>
            )}
            {(reward.rankBonusCoins ?? 0) > 0 && (
              <span className="score-counter px-2 py-0.5 text-[#ffe394]">
                ★Lv.{reward.rankLevel ?? run.rankLevel} +{reward.rankBonusCoins}
              </span>
            )}
            {(reward.relicBonusCoins ?? 0) > 0 && (
              <span className="score-counter px-2 py-0.5 text-[#e8d8be]">
                遗物 +{reward.relicBonusCoins}
              </span>
            )}
            {(reward.supportBonusCoins ?? 0) > 0 && (
              <span className="score-counter px-2 py-0.5 text-[#e8d8be]">
                助战 +{reward.supportBonusCoins}
              </span>
            )}
            {(reward.sustainOverflowCoins ?? 0) > 0 && (
              <span
                data-testid="reward-sustain-overflow"
                className="score-counter border-[#ffbe55]/45 px-2 py-0.5 text-[#ffe394]"
              >
                <GameIcon name="heart" size={11} />
                <span>回心溢出转 +{reward.sustainOverflowCoins} 星币</span>
              </span>
            )}
            {reward.hpHealed > 0 && (
              <span className="score-counter border-[#5bd1a4]/45 px-2 py-0.5 text-[#9ff0d1]">
                <GameIcon name="heart" size={11} />
                <span>战后回血 +{formatHeartsText(reward.hpHealed)}</span>
              </span>
            )}
            {!reward.isTableBoss && run.tableBondStacks > 0 && (
              <span className="score-counter border-[#ff82bc]/45 px-2 py-0.5 text-[#ffc2df]">
                <GameIcon name="captureHeart" size={11} />
                <span>
                  本台羁绊 +{run.tableBondStacks * 8}%（{run.tableBondStacks}/3）
                </span>
              </span>
            )}
            {!reward.isTableBoss && run.carryMultiball && (
              <span className="score-counter border-[#6ec8ff]/45 px-2 py-0.5 text-[#bfe8ff]">
                <GameIcon name="sparkle" size={11} />
                <span>双球将带入下一波！</span>
              </span>
            )}
          </div>

          {(reward.newUnlocks.length > 0 ||
            candyEntries.length > 0 ||
            reward.bossFirstClearBabyId ||
            reward.bossRepeatCandyId) && (
            <div className="cabinet-well mt-2 px-2.5 py-2 text-left">
              {reward.bossFirstClearBabyId && (
                <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-[#ffbe55]/45 bg-[#ffbe55]/15 px-2 py-1 text-[11px] font-extrabold text-[#ffe5a3]">
                  <CreatureBadge creatureId={reward.bossFirstClearBabyId} size={24} />
                  <span>
                    {zhCN.m2.rewardBossBabyGift}「{getCreature(reward.bossFirstClearBabyId).name}
                    」！
                  </span>
                </div>
              )}
              {reward.bossRepeatCandyId && (
                <div className="mb-1 flex items-center gap-1 text-[11px] font-extrabold text-[#ffd4ea]">
                  <GameIcon name="candy" size={12} />
                  <span>重复击败奖励：{getCreature(reward.bossRepeatCandyId).name}糖果 +3</span>
                </div>
              )}
              {reward.newUnlocks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold text-[#ff9ec8]">
                    <GameIcon name="captureHeart" size={12} />
                    <span>新收录萌宠：</span>
                  </span>
                  {reward.newUnlocks.map((id) => (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#2d1d3c] px-1.5 py-0.5 text-[10.5px] font-extrabold text-[#fff5e4]"
                    >
                      <CreatureBadge creatureId={id} size={16} />
                      {getCreature(id).name}
                    </span>
                  ))}
                </div>
              )}
              {candyEntries.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] font-bold text-[#e8d8be]">
                  <span className="inline-flex items-center gap-1">
                    <GameIcon name="candy" size={12} />
                    <span>糖果：</span>
                  </span>
                  {candyEntries.map(([id, count]) => (
                    <span
                      key={id}
                      className="rounded-full border border-white/12 bg-[#2a1a38] px-1.5 py-0.5 text-[#fff5e4]"
                    >
                      {getCreature(id).name} +{count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Squad Lineup & Quick Leader Swap */}
        {showRestChoices && run.squad.length > 0 && (
          <section data-testid="rest-squad-section" className="cabinet-panel px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-1 px-0.5">
              <h3 className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#ffe5a3]">
                <GameIcon name="paw" size={13} />
                <span>出战阵容（1队长必杀 · 2助战被动）</span>
              </h3>
              {squadSynergy && (
                <span
                  data-testid="rest-squad-synergy"
                  className="inline-flex items-center gap-1 rounded-full border border-[#ffbe55]/40 bg-[#ffbe55]/15 px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#ffe394]"
                >
                  <GameIcon name={resolveGameIconName(squadSynergy.icon)} size={10} />
                  <span>
                    {squadSynergy.label} · {squadSynergy.shortEffect}
                  </span>
                </span>
              )}
            </div>
            <div
              className={`mt-1.5 grid gap-1.5 ${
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
                    className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl border px-1 py-1.5 text-center ${
                      isLeader
                        ? 'border-[#ffbe55]/80 bg-[#3d284f] text-[#fff5e4]'
                        : 'border-white/12 bg-[#1a1024] text-[#e8d8be]'
                    }`}
                  >
                    <span
                      className={`inline-flex max-w-full items-center gap-0.5 truncate rounded-full px-1.5 py-[2px] text-[9px] font-extrabold leading-none ${
                        isLeader ? 'bg-[#ffbe55] text-[#221206]' : 'bg-white/10 text-[#e8d8be]/85'
                      }`}
                    >
                      <GameIcon name={isLeader ? 'crown' : 'sparkle'} size={9} />
                      <span>{isLeader ? '1号 队长' : `${idx + 1}号 助战`}</span>
                    </span>
                    <CreatureBadge creatureId={id} size={24} />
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
                        className="mt-0.5 inline-flex items-center gap-0.5 rounded-full border border-[#ffbe55]/55 bg-[#ffbe55]/20 px-2 py-[2px] text-[9.5px] font-extrabold text-[#ffe394] active:scale-95"
                      >
                        <GameIcon name="crown" size={9} />
                        <span>换队长</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Part 1: 3-Choice Relic Picker */}
        {showRestChoices && reward.relicChoices.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1 px-0.5">
              <h3 className="inline-flex min-w-0 items-center gap-1 truncate text-[11.5px] font-extrabold text-[#ffe394]">
                <GameIcon name="sparkle" size={13} />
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
                    <GameIcon name="refresh" size={11} />
                    <span>刷新({rerollsLeft})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedRelicId(null)}
                  className={`min-h-[28px] rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                    selectedRelicId === null
                      ? 'border-[#ffe6a3] bg-[#ffbe55] text-[#221206]'
                      : 'border-white/15 bg-[#2a1a38] text-[#e8d8be]'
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
                  className={`flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition-all ${
                    selected
                      ? 'cabinet-panel-gold ring-2 ring-[#ffbe55]/75'
                      : 'cabinet-panel opacity-85 hover:opacity-100'
                  }`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#d4a85c]/45 bg-[#160e1f]">
                    <RelicIcon iconKey={relic.icon} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11.5px] font-black leading-tight text-[#fff5e4]">
                        {relic.name}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-[1px] text-[9.5px] font-extrabold ${
                          relic.rarity === 'rare'
                            ? 'bg-[#b58cff]/28 text-[#e5d4ff]'
                            : 'bg-[#5bd1a4]/22 text-[#9ff0d1]'
                        }`}
                      >
                        {relic.rarity === 'rare' ? '稀有' : '普通'}
                      </span>
                      {selected && (
                        <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[10.5px] font-extrabold text-[#7fe6bf]">
                          <GameIcon name="check" size={11} />
                          <span>已选</span>
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10.5px] font-semibold leading-snug text-[#e8d8be]/85">
                      {relic.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </section>
        )}

        {/* Part 2: Camp Supply 3-Choice */}
        {showRestChoices && (
          <section className="flex flex-col gap-1.5 pb-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1 px-0.5">
              <h3 className="inline-flex items-center gap-1 text-[11.5px] font-extrabold text-[#7fe6bf]">
                <GameIcon name="campfire" size={13} />
                <span>② {reward.isTableBoss ? '跨台营地整备三选一' : '营地补给三选一'}</span>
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
                className={`min-w-0 rounded-xl border-2 px-1.5 py-2 text-center transition-all ${
                  isFullHp
                    ? 'cursor-not-allowed border-white/10 bg-[#21152c]/55 text-[#e8d8be]/40 opacity-65'
                    : campKind === 'heal'
                      ? 'arcade-btn arcade-btn-emerald ring-2 ring-[#e4fff5]'
                      : 'arcade-btn arcade-btn-plum'
                }`}
              >
                <div className="flex justify-center">
                  <GameIcon name="marshmallow" size={18} />
                </div>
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
                className={`min-w-0 rounded-xl border-2 px-1.5 py-2 text-center transition-all ${
                  campKind === 'egg'
                    ? 'arcade-btn arcade-btn-brass ring-2 ring-[#fff5d6]'
                    : 'arcade-btn arcade-btn-plum'
                }`}
              >
                <div className="flex justify-center">
                  <GameIcon name="egg" size={18} />
                </div>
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
                className={`min-w-0 rounded-xl border-2 px-1.5 py-2 text-center transition-all ${
                  allSkillsMaxed
                    ? 'cursor-not-allowed border-white/10 bg-[#21152c]/55 text-[#e8d8be]/40'
                    : campKind === 'upgrade_skill'
                      ? 'arcade-btn arcade-btn-sky ring-2 ring-[#e6f7ff]'
                      : 'arcade-btn arcade-btn-plum'
                }`}
              >
                <div className="flex justify-center">
                  <GameIcon name="bolt" size={18} />
                </div>
                <div className="mt-1 truncate text-[10.5px] font-extrabold leading-tight">
                  强化技能 +1
                </div>
                <div className="text-[9.5px] font-bold leading-tight opacity-85">
                  {allSkillsMaxed ? '全队已满级' : '必杀/被动成长'}
                </div>
              </button>
            </div>

            {campKind === 'upgrade_skill' && !allSkillsMaxed && (
              <div data-testid="rest-skill-picker" className="cabinet-well border-[#6ec8ff]/40 p-2">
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
                            ? 'border-[#ffe6a3] bg-[#ffbe55] text-[#221206]'
                            : 'border-white/15 bg-[#2a1a38] text-[#fff5e4]'
                        } ${maxed ? 'cursor-not-allowed opacity-45' : ''}`}
                      >
                        {active && (
                          <span className="absolute top-1 right-1 text-[#221206]">
                            <GameIcon name="check" size={11} />
                          </span>
                        )}
                        <CreatureBadge creatureId={id} size={22} />
                        <span className="w-full truncate text-[10.5px] font-extrabold leading-tight">
                          {creature.name}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[9.5px] font-bold leading-tight opacity-85">
                          <GameIcon name={isLeader ? 'crown' : 'sparkle'} size={10} />
                          <span>{isLeader ? '必杀' : '被动'}</span>
                        </span>
                        <span
                          className={`mt-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none ${
                            active ? 'bg-black/15 text-[#221206]' : 'bg-black/30 text-[#ffe394]'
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
                      previewText = `${selectedCreature.skill.name} · 伤害 ${curMult}× → ${nextMult}× · 冻结 ${curFreeze}s → ${nextFreeze}s`;
                    } else {
                      previewText = `${selectedCreature.skill.name} · 必杀伤害 ${curMult}× → ${nextMult}×`;
                    }
                  } else {
                    const p = selectedCreature.passive;
                    if (p.kind === 'break_power') {
                      const curPct = Math.round(getPassiveEffectiveValue(p, curLv) * 100);
                      const nextPct = Math.round(getPassiveEffectiveValue(p, nextLv) * 100);
                      previewText = `${p.shortLabel} · 直撞 +${curPct}% → +${nextPct}%`;
                    } else if (p.kind === 'ult_charge_boost') {
                      const curPct = Math.round(getPassiveEffectiveValue(p, curLv) * 100);
                      const nextPct = Math.round(getPassiveEffectiveValue(p, nextLv) * 100);
                      previewText = `${p.shortLabel} · 充能 +${curPct}% → +${nextPct}%`;
                    } else if (p.kind === 'combo_bolt') {
                      const curHits = getPassiveTriggerEvery(p, curLv);
                      const nextHits = getPassiveTriggerEvery(p, nextLv);
                      previewText = `${p.shortLabel} · ${curHits} 连击 → ${nextHits} 连击`;
                    } else {
                      const curHp = getPassiveEffectiveValue(p, curLv);
                      const nextHp = getPassiveEffectiveValue(p, nextLv);
                      previewText = `${p.shortLabel} · 过台 +${formatHeartsText(curHp)} → +${formatHeartsText(nextHp)}`;
                    }
                  }
                  return (
                    <div
                      data-testid="rest-skill-preview"
                      className="mt-1.5 flex items-center justify-center gap-1 rounded-lg bg-[#2a1a38] px-2 py-1 text-center text-[10px] font-bold leading-snug text-[#f5e7cf]"
                    >
                      <GameIcon name={selectedIsLeader ? 'crown' : 'sparkle'} size={11} />
                      <span>{previewText}</span>
                    </div>
                  );
                })()}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Pinned Solid Brass Primary Action Footer */}
      <div className="relative z-10 shrink-0 border-t border-[#d4a85c]/22 bg-[#1c1226] px-3 pt-2 pb-2.5">
        <button
          type="button"
          data-testid="reward-continue-btn"
          onClick={handleConfirm}
          className="arcade-btn arcade-btn-emerald inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 py-2 text-[13px] font-black tracking-wide"
        >
          <GameIcon name={reward.isTableBoss && !nextTableCfg ? 'trophy' : 'play'} size={15} />
          <span>
            {reward.isTableBoss
              ? nextTableCfg
                ? `确认整备 · 前往第 ${nextTableCfg.tableNumber} 台（${nextTableCfg.name}）`
                : zhCN.m2.rewardFinishRun
              : `确认整备 · 进入第 ${nextStage}/3 波`}
          </span>
        </button>
      </div>
    </div>
  );
}
