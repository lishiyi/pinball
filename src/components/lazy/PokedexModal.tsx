import { useState } from 'react';
import {
  COLLECTIBLE_CREATURE_IDS,
  ELEMENT_META,
  type ElementType,
  EVOLVE_CANDY_COST,
  getCreature,
  getCreatureStarLevel,
  getLineCandyCount,
  getStarAtkMultiplier,
  getStarUpCandyCost,
  isFinalFormCreature,
  MAX_CREATURE_STARS,
} from '../../data/creatures';
import type { SaveData } from '../../game/saveMigrations';
import { audioEngine } from '../../platform/audio';
import { CreatureBadge } from '../CreatureBadge';
import { useModalEscape } from '../uiUtils';

export interface PokedexModalProps {
  save: SaveData;
  onEvolve: (creatureId: string) => void;
  onStarUp: (creatureId: string) => void;
  onClose: () => void;
}

type ElementFilter = 'all' | ElementType;

const FILTER_TABS: readonly { id: ElementFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'fire', label: '🔥火苗' },
  { id: 'water', label: '💧泡泡' },
  { id: 'leaf', label: '🌿嫩叶' },
  { id: 'star', label: '✨星光' },
];

function getUnlockHint(id: string): string {
  const c = getCreature(id);
  if (c.evolvedFrom) {
    return `收集 5 颗「${getCreature(c.evolvedFrom).name}」糖果进化解锁`;
  }
  if (id === 'shroom_baby') return '首通第 1 台（荧光蘑菇林窟）赠礼';
  if (id === 'gem_turtle_baby') return '首通第 2 台（糖果水晶矿洞）赠礼';
  if (id === 'sleepy_dragon_baby') return '首通第 3 台（星光古堡遗迹）赠礼';
  if (c.rarity === 'starter') return '开局三选一，亦可在大台上层捕获或休整孵蛋解锁';
  if (c.rarity === 'rare') return '大台精英/孵蛋稀有收录';
  return '在大台上层粉色捕获环捕获或孵蛋解锁';
}

export default function PokedexModal({ save, onEvolve, onStarUp, onClose }: PokedexModalProps) {
  useModalEscape(onClose);
  const unlockedSet = new Set(save.meta.unlockedCreatures);
  const unlockedCount = COLLECTIBLE_CREATURE_IDS.filter((id) => unlockedSet.has(id)).length;
  const [filter, setFilter] = useState<ElementFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(
    save.meta.squad[0] ?? COLLECTIBLE_CREATURE_IDS[0]!,
  );

  const visibleIds =
    filter === 'all'
      ? COLLECTIBLE_CREATURE_IDS
      : COLLECTIBLE_CREATURE_IDS.filter((id) => getCreature(id).element === filter);

  const selected = getCreature(selectedId);
  const isUnlocked = unlockedSet.has(selectedId);
  const elem = ELEMENT_META[selected.element];
  const lineCandies = getLineCandyCount(save.meta.candies, selectedId);
  const finalForm = isFinalFormCreature(selectedId);
  const stars = getCreatureStarLevel(save.meta.creatureStars, selectedId);
  const starCost = finalForm ? getStarUpCandyCost(stars) : null;
  const evolveTarget = selected.evolvesTo ? getCreature(selected.evolvesTo) : null;
  const alreadyEvolved = Boolean(selected.evolvesTo && unlockedSet.has(selected.evolvesTo));
  const effectiveAtk = Math.round(selected.baseAtk * (finalForm ? getStarAtkMultiplier(stars) : 1));

  return (
    <div
      data-testid="pokedex-modal"
      role="dialog"
      aria-modal="true"
      aria-label="萌宠图鉴"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          audioEngine.playFlipperClick();
          onClose();
        }
      }}
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/72 backdrop-blur-xs"
    >
      <div className="sticker-card flex max-h-[88dvh] w-full max-w-[390px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-extrabold text-[#462c49]">
              📖 萌宠图鉴 · 进化与升星
            </h2>
            <p className="text-[11px] font-bold text-[#5a385e]/85">
              已收录 {unlockedCount} / {COLLECTIBLE_CREATURE_IDS.length} 只原创萌宠
            </p>
          </div>
          <button
            type="button"
            data-testid="pokedex-close-btn"
            onClick={() => {
              audioEngine.playFlipperClick();
              onClose();
            }}
            className="sticker-btn min-h-[36px] shrink-0 whitespace-nowrap bg-[#f7ebd4] px-3 py-1.5 text-xs font-extrabold text-[#462c49]"
          >
            关闭
          </button>
        </div>

        {/* Selected Detail Drawer */}
        <div className="mb-2 shrink-0 rounded-2xl border-2 border-[#462c49]/20 bg-[#f7ebd4] p-2.5">
          <div className="flex items-start gap-2.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-[#462c49]/25 bg-[#fff8ec]">
              <CreatureBadge creatureId={selectedId} size={50} silhouette={!isUnlocked} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-sm font-extrabold text-[#462c49]">
                  {isUnlocked ? selected.name : '???'}
                </span>
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-[#462c49]"
                  style={{ backgroundColor: elem.bg }}
                >
                  {elem.icon} {elem.label}
                </span>
                {isUnlocked && finalForm && (
                  <span className="rounded-full bg-[#ffbe55]/45 px-1.5 py-0.5 text-[10px] font-extrabold text-[#462c49]">
                    {'★'.repeat(stars)}
                    {'☆'.repeat(MAX_CREATURE_STARS - stars)}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug font-semibold text-[#5a385e]/90">
                {isUnlocked ? selected.tagline : getUnlockHint(selectedId)}
              </p>
              {isUnlocked && (
                <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] font-extrabold text-[#462c49]">
                  <span className="rounded-md bg-[#fff8ec] px-1.5 py-0.5">⚔️ 攻 {effectiveAtk}</span>
                  <span className="rounded-md bg-[#ffbe55]/30 px-1.5 py-0.5">
                    🍬 糖果 {lineCandies}
                  </span>
                </div>
              )}
            </div>
          </div>

          {isUnlocked && (
            <div className="mt-2 space-y-1 rounded-xl bg-[#fff8ec] px-2 py-1.5 text-[10px] leading-snug text-[#462c49]">
              <div>
                <span className="font-extrabold">👑 作队长 · 必杀：</span>
                <span className="font-bold">{selected.skill.name}</span>
                <span className="text-[#5a385e]"> — {selected.skill.description}</span>
              </div>
              <div>
                <span className="font-extrabold">✨ 作助战 · 被动：</span>
                <span className="font-bold">
                  {selected.passive.name}（{selected.passive.shortLabel}）
                </span>
                <span className="text-[#5a385e]"> — {selected.passive.description}</span>
              </div>
            </div>
          )}

          {/* Evolution / Star-Up Action Row */}
          {isUnlocked && evolveTarget && !alreadyEvolved && (
            <button
              type="button"
              data-testid="pokedex-evolve-btn"
              disabled={lineCandies < EVOLVE_CANDY_COST}
              onClick={() => {
                void audioEngine.unlock();
                audioEngine.playCaptureHeart();
                onEvolve(selectedId);
                setSelectedId(evolveTarget.id);
              }}
              className={`sticker-btn mt-2 min-h-[38px] w-full py-1.5 text-xs font-extrabold ${
                lineCandies >= EVOLVE_CANDY_COST
                  ? 'bg-[#ffbe55] text-[#23152a]'
                  : 'bg-[#dfd2be] text-[#462c49]/80'
              }`}
            >
              ✨ 进化为「{evolveTarget.name}」（🍬 {lineCandies}/{EVOLVE_CANDY_COST} · 攻 +25%）
            </button>
          )}
          {isUnlocked && evolveTarget && alreadyEvolved && (
            <button
              type="button"
              onClick={() => setSelectedId(evolveTarget.id)}
              className="mt-2 min-h-[36px] w-full rounded-xl border border-[#5bd1a4] bg-[#5bd1a4]/20 py-1.5 text-[11px] font-extrabold text-[#215942]"
            >
              ✅ 已进化为「{evolveTarget.name}」· 点此查看终阶升星 →
            </button>
          )}
          {isUnlocked && finalForm && starCost !== null && (
            <button
              type="button"
              data-testid="pokedex-starup-btn"
              disabled={lineCandies < starCost}
              onClick={() => {
                void audioEngine.unlock();
                audioEngine.playCoinChime();
                onStarUp(selectedId);
              }}
              className={`sticker-btn mt-2 min-h-[38px] w-full py-1.5 text-xs font-extrabold ${
                lineCandies >= starCost
                  ? 'bg-[#5bd1a4] text-[#1d3a2f]'
                  : 'bg-[#dfd2be] text-[#462c49]/80'
              }`}
            >
              ⭐ 升星至 {stars + 1}★（🍬 {lineCandies}/{starCost} · 攻 +8% / 技 +6%）
            </button>
          )}
          {isUnlocked && finalForm && starCost === null && (
            <div className="mt-2 rounded-xl bg-[#ffbe55]/30 py-1.5 text-center text-[11px] font-extrabold text-[#462c49]">
              🏆 已达满阶 5★（攻 +32% · 技 +24%）
            </div>
          )}
        </div>

        {/* Element Filter Tabs (shrink-0 prevents short-screen vertical collapse) */}
        <div className="mb-2 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                filter === tab.id ? 'bg-[#462c49] text-[#ffbe55]' : 'bg-[#f7ebd4] text-[#462c49]/85'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 21-Creature Scrollable Grid with bottom fade cue */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="touch-scroll grid min-h-0 flex-1 grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 pb-4">
            {visibleIds.map((id) => {
              const c = getCreature(id);
              const unlocked = unlockedSet.has(id);
              const selectedNow = id === selectedId;
              const cStars = getCreatureStarLevel(save.meta.creatureStars, id);
              const cCandies = getLineCandyCount(save.meta.candies, id);
              const canAct =
                unlocked &&
                ((c.evolvesTo && !unlockedSet.has(c.evolvesTo) && cCandies >= EVOLVE_CANDY_COST) ||
                  (isFinalFormCreature(id) &&
                    (getStarUpCandyCost(cStars) ?? Infinity) <= cCandies));

              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`pokedex-card-${id}`}
                  onClick={() => {
                    audioEngine.playFlipperClick();
                    setSelectedId(id);
                  }}
                  className={`relative flex flex-col items-center rounded-xl border-2 p-1.5 text-center transition-all ${
                    selectedNow
                      ? 'border-[#ff7b6b] bg-[#ffbe55]/30'
                      : unlocked
                        ? 'border-[#462c49]/25 bg-[#fff8ec]'
                        : 'border-dashed border-[#462c49]/20 bg-[#f7ebd4]/65'
                  }`}
                >
                  {canAct && (
                    <span className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-[#ff5454]" />
                  )}
                  <CreatureBadge creatureId={id} size={42} silhouette={!unlocked} />
                  <span className="mt-0.5 w-full truncate text-[10px] font-extrabold text-[#462c49]">
                    {unlocked ? c.name : '未收录'}
                  </span>
                  <span className="text-[10px] font-bold text-[#5a385e]/80">
                    {unlocked
                      ? isFinalFormCreature(id)
                        ? `${cStars}★${cCandies > 0 ? ` · 🍬${cCandies}` : ''}`
                        : cCandies > 0
                          ? `🍬${cCandies}/5`
                          : '可进化'
                      : ELEMENT_META[c.element].icon}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-5 bg-gradient-to-t from-[#fff8ec] to-transparent"
          />
        </div>
      </div>
    </div>
  );
}
