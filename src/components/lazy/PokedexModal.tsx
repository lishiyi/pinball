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
import { GameIcon, type GameIconName, resolveGameIconName } from '../GameIcon';
import { useModalEscape } from '../uiUtils';

export interface PokedexModalProps {
  save: SaveData;
  onEvolve: (creatureId: string) => void;
  onStarUp: (creatureId: string) => void;
  onClose: () => void;
}

type ElementFilter = 'all' | ElementType;

const FILTER_TABS: readonly { id: ElementFilter; label: string; icon?: GameIconName }[] = [
  { id: 'all', label: '全部' },
  { id: 'fire', label: '火苗', icon: 'fire' },
  { id: 'water', label: '泡泡', icon: 'water' },
  { id: 'leaf', label: '嫩叶', icon: 'leaf' },
  { id: 'star', label: '星光', icon: 'star' },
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
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/78 backdrop-blur-xs"
    >
      <div className="cabinet-modal flex max-h-[88dvh] w-full max-w-[396px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="inline-flex items-center gap-1.5 truncate text-base font-black text-[#ffe5a3]">
              <GameIcon name="pokedex" size={17} />
              <span>萌宠图鉴 · 进化与升星</span>
            </h2>
            <p className="text-[11px] font-bold text-[#e8d8be]/75">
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
            className="arcade-btn arcade-btn-plum min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-extrabold"
          >
            关闭
          </button>
        </div>

        {/* Selected Detail Vitrine */}
        <div className="cabinet-well mb-2 shrink-0 p-2.5">
          <div className="flex items-start gap-2.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#d4a85c]/45 bg-[#261734]">
              <CreatureBadge creatureId={selectedId} size={50} silhouette={!isUnlocked} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-sm font-black text-[#fff5e4]">
                  {isUnlocked ? selected.name : '???'}
                </span>
                <span
                  className="inline-flex items-center gap-0.5 rounded-full border border-white/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[#fff5e4]"
                  style={{ backgroundColor: elem.bg }}
                >
                  <GameIcon name={resolveGameIconName(elem.icon)} size={11} />
                  <span>{elem.label}</span>
                </span>
                {isUnlocked && finalForm && (
                  <span className="rounded-full border border-[#ffbe55]/40 bg-[#ffbe55]/18 px-1.5 py-0.5 text-[10px] font-extrabold text-[#ffe394]">
                    {'★'.repeat(stars)}
                    {'☆'.repeat(MAX_CREATURE_STARS - stars)}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug font-semibold text-[#e8d8be]/80">
                {isUnlocked ? selected.tagline : getUnlockHint(selectedId)}
              </p>
              {isUnlocked && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
                  <span className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#2a1a38] px-1.5 py-0.5 text-[#fff5e4]">
                    <GameIcon name="sword" size={11} />
                    <span>攻 {effectiveAtk}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#ff8ec4]/35 bg-[#ff6aa8]/15 px-1.5 py-0.5 text-[#ffd4ea]">
                    <GameIcon name="candy" size={11} />
                    <span>糖果 {lineCandies}</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {isUnlocked && (
            <div className="mt-2 space-y-1 rounded-xl border border-white/10 bg-[#251733] px-2.5 py-1.5 text-[10px] leading-snug">
              <div className="flex items-start gap-1 text-[#ffe5a3]">
                <GameIcon name="crown" size={11} className="mt-0.5" />
                <span>
                  <strong className="font-extrabold">作队长 · 必杀：</strong>
                  <span className="font-bold text-[#fff5e4]">{selected.skill.name}</span>
                  <span className="text-[#e8d8be]/80"> — {selected.skill.description}</span>
                </span>
              </div>
              <div className="flex items-start gap-1 text-[#e8d8be]">
                <GameIcon name="sparkle" size={11} className="mt-0.5" />
                <span>
                  <strong className="font-extrabold">作助战 · 被动：</strong>
                  <span className="font-bold text-[#fff5e4]">{selected.passive.shortLabel}</span>
                  <span className="text-[#e8d8be]/80"> — {selected.passive.description}</span>
                </span>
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
              className={`arcade-btn mt-2 inline-flex min-h-[38px] w-full items-center justify-center gap-1 py-1.5 text-xs font-black ${
                lineCandies >= EVOLVE_CANDY_COST ? 'arcade-btn-brass' : 'arcade-btn-plum opacity-55'
              }`}
            >
              <GameIcon name="sparkle" size={13} />
              <span>
                进化为「{evolveTarget.name}」（糖果 {lineCandies}/{EVOLVE_CANDY_COST} · 攻 +25%）
              </span>
            </button>
          )}
          {isUnlocked && evolveTarget && alreadyEvolved && (
            <button
              type="button"
              onClick={() => setSelectedId(evolveTarget.id)}
              className="mt-2 inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl border border-[#5bd1a4]/55 bg-[#5bd1a4]/16 py-1.5 text-[11px] font-extrabold text-[#9ff0d1]"
            >
              <GameIcon name="check" size={12} />
              <span>已进化为「{evolveTarget.name}」· 点此查看终阶升星</span>
              <GameIcon name="arrowRight" size={12} />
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
              className={`arcade-btn mt-2 inline-flex min-h-[38px] w-full items-center justify-center gap-1 py-1.5 text-xs font-black ${
                lineCandies >= starCost ? 'arcade-btn-emerald' : 'arcade-btn-plum opacity-55'
              }`}
            >
              <GameIcon name="star" size={13} />
              <span>
                升星至 {stars + 1}★（糖果 {lineCandies}/{starCost} · 攻 +8% / 技 +6%）
              </span>
            </button>
          )}
          {isUnlocked && finalForm && starCost === null && (
            <div className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#ffbe55]/45 bg-[#ffbe55]/18 py-1.5 text-center text-[11px] font-extrabold text-[#ffe394]">
              <GameIcon name="trophy" size={13} />
              <span>已达满阶 5★（攻 +32% · 技 +24%）</span>
            </div>
          )}
        </div>

        {/* Element Filter Tabs */}
        <div className="no-scrollbar mb-2 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-extrabold transition-colors ${
                filter === tab.id
                  ? 'border-[#ffe6a3] bg-[#ffbe55] text-[#221206]'
                  : 'border-white/15 bg-[#190f23] text-[#e8d8be]'
              }`}
            >
              {tab.icon && <GameIcon name={tab.icon} size={12} />}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Collectible Grid */}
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
                  className={`relative flex flex-col items-center rounded-xl border p-1.5 text-center transition-all ${
                    selectedNow
                      ? 'border-[#ffbe55] bg-[#3f2954] shadow-[0_0_10px_rgba(255,190,85,0.22)]'
                      : unlocked
                        ? 'border-[#c89a52]/32 bg-[#231630]'
                        : 'border-dashed border-white/15 bg-[#160e1f]/75'
                  }`}
                >
                  {canAct && (
                    <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#ff5454] ring-2 ring-[#231630]" />
                  )}
                  <CreatureBadge creatureId={id} size={42} silhouette={!unlocked} />
                  <span className="mt-0.5 w-full truncate text-[10px] font-extrabold text-[#fff5e4]">
                    {unlocked ? c.name : '未收录'}
                  </span>
                  <span className="inline-flex items-center justify-center gap-0.5 text-[10px] font-bold text-[#e8d8be]/80">
                    {unlocked ? (
                      isFinalFormCreature(id) ? (
                        <>
                          <span className="text-[#ffd56b]">{cStars}★</span>
                          {cCandies > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              · <GameIcon name="candy" size={10} />
                              {cCandies}
                            </span>
                          )}
                        </>
                      ) : cCandies > 0 ? (
                        <>
                          <GameIcon name="candy" size={10} />
                          <span>{cCandies}/5</span>
                        </>
                      ) : (
                        '可进化'
                      )
                    ) : (
                      <GameIcon
                        name={resolveGameIconName(ELEMENT_META[c.element].icon)}
                        size={11}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-5 bg-gradient-to-t from-[#21142c] to-transparent"
          />
        </div>
      </div>
    </div>
  );
}
