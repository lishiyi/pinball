import { useState } from 'react';
import { getCampWaxMultiplier } from '../../data/campUpgrades';
import {
  computeSquadWeightedAtk,
  ELEMENT_META,
  getCreature,
  getCreatureStarLevel,
  getStarAtkMultiplier,
  hasStarElementBonus,
  isFinalFormCreature,
} from '../../data/creatures';
import { swapSquadLeader, toggleSquadMember } from '../../game/progression';
import type { SaveData } from '../../game/saveMigrations';
import { audioEngine } from '../../platform/audio';
import { CreatureBadge } from '../CreatureBadge';
import { GameIcon, resolveGameIconName } from '../GameIcon';
import { useModalEscape } from '../uiUtils';

export interface SquadModalProps {
  save: SaveData;
  onUpdateSquad: (nextSquad: string[]) => void;
  onClose: () => void;
}

export default function SquadModal({ save, onUpdateSquad, onClose }: SquadModalProps) {
  useModalEscape(onClose);
  const { meta, activeRun } = save;
  const squad = meta.squad;
  const [selectedId, setSelectedId] = useState<string>(
    squad[0] ?? meta.unlockedCreatures[0] ?? 'ember_fox',
  );
  const waxMult = getCampWaxMultiplier(meta.campLevels);
  const weightedAtk = Math.round(computeSquadWeightedAtk(squad, waxMult, meta.creatureStars));
  const hasStarBonus = hasStarElementBonus(squad);
  const previewCreature = getCreature(selectedId);
  const previewElem = ELEMENT_META[previewCreature.element];

  const toggleInSquad = (id: string) => {
    void audioEngine.unlock();
    audioEngine.playFlipperClick();
    setSelectedId(id);
    onUpdateSquad(toggleSquadMember(squad, id));
  };

  const swapWithLeader = (id: string) => {
    void audioEngine.unlock();
    setSelectedId(id);
    if (squad[0] === id) {
      audioEngine.playFlipperClick();
      return;
    }
    audioEngine.playCoinChime();
    onUpdateSquad(swapSquadLeader(squad, id));
  };

  return (
    <div
      data-testid="squad-modal"
      role="dialog"
      aria-modal="true"
      aria-label="出战小队编成"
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
              <GameIcon name="squad" size={17} />
              <span>出战小队编成</span>
            </h2>
            <p className="text-[11px] leading-snug font-bold text-[#e8d8be]/75">
              1号位放必杀 · 2/3号位被动（点助战互换队长）
            </p>
          </div>
          <button
            type="button"
            data-testid="squad-close-btn"
            onClick={() => {
              audioEngine.playFlipperClick();
              onClose();
            }}
            className="arcade-btn arcade-btn-emerald min-h-[36px] shrink-0 whitespace-nowrap px-3.5 py-1.5 text-xs font-black"
          >
            完成
          </button>
        </div>

        {activeRun && (
          <div className="mb-2 flex shrink-0 items-center gap-1.5 rounded-xl border border-[#6ec8ff]/35 bg-[#6ec8ff]/12 px-2.5 py-1.5 text-[11px] font-bold text-[#bfe8ff]">
            <GameIcon name="info" size={13} />
            <span>当前有进行中的探险，编队调整将在下次新探险生效</span>
          </div>
        )}

        {/* Squad Stats Bar */}
        <div className="cabinet-well mb-2 flex shrink-0 flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 text-[11px] font-extrabold text-[#fff5e4]">
          <span className="inline-flex items-center gap-1">
            <GameIcon name="sword" size={13} />
            <span>综合撞击攻：{weightedAtk}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#e8d8be]">
            <GameIcon name="fire" size={12} />→<GameIcon name="leaf" size={12} />→
            <GameIcon name="water" size={12} />→<GameIcon name="fire" size={12} />
            <span className="text-[#ffe394]">1.35×</span>
          </span>
          {hasStarBonus && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#ffbe55]/45 bg-[#ffbe55]/18 px-2 py-0.5 text-[10px] text-[#ffe394]">
              <GameIcon name="star" size={11} />
              <span>星光充能 +20%</span>
            </span>
          )}
        </div>

        {/* Active 3 Squad Slots */}
        <div className="mb-2 grid shrink-0 grid-cols-3 gap-2">
          {[0, 1, 2].map((slotIdx) => {
            const id = squad[slotIdx];
            const isLeader = slotIdx === 0;
            if (!id) {
              return (
                <div
                  key={slotIdx}
                  className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#d4a85c]/35 bg-[#160e1f]/75 px-1.5 py-3 text-center"
                >
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#e8d8be]/70">
                    <GameIcon name={isLeader ? 'crown' : 'sparkle'} size={10} />
                    <span>{isLeader ? '1号 队长' : `${slotIdx + 1}号 助战`}</span>
                  </span>
                  <span className="mt-1 text-base font-black text-[#d4a85c]/45">+</span>
                  <span className="mt-0.5 text-[10px] font-bold text-[#e8d8be]/55">
                    {isLeader ? '释放必杀' : '提供被动'}
                  </span>
                </div>
              );
            }
            const c = getCreature(id);
            const elem = ELEMENT_META[c.element];
            const stars = getCreatureStarLevel(meta.creatureStars, id);
            const atk = Math.round(
              c.baseAtk * (isFinalFormCreature(id) ? getStarAtkMultiplier(stars) : 1),
            );
            return (
              <div
                key={id}
                className={`flex flex-col items-center rounded-xl border p-1.5 text-center ${
                  isLeader
                    ? 'border-[#ffbe55]/85 bg-gradient-to-b from-[#442c57] to-[#241631]'
                    : 'border-[#c89a52]/32 bg-[#21142c]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => (isLeader ? setSelectedId(id) : swapWithLeader(id))}
                  className="flex w-full flex-col items-center text-center"
                >
                  <span
                    className={`mb-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold ${
                      isLeader ? 'bg-[#ffbe55] text-[#221206]' : 'bg-white/10 text-[#e8d8be]'
                    }`}
                  >
                    <GameIcon name={isLeader ? 'crown' : 'sparkle'} size={9} />
                    <span>{isLeader ? '1号 队长' : `${slotIdx + 1}号 助战`}</span>
                  </span>
                  <CreatureBadge creatureId={id} size={40} />
                  <span className="mt-0.5 inline-flex max-w-full items-center justify-center gap-0.5 text-[11px] font-extrabold text-[#fff5e4]">
                    <GameIcon name={resolveGameIconName(elem.icon)} size={11} />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="inline-flex max-w-full items-center justify-center gap-0.5 text-[10px] font-bold text-[#e8d8be]/80">
                    <GameIcon name={isLeader ? 'bolt' : 'sparkle'} size={10} />
                    <span className="truncate">
                      {isLeader ? c.skill.name : c.passive.shortLabel}
                    </span>
                  </span>
                  <span className="whitespace-nowrap text-[10px] font-bold text-[#ffd56b]/85 tabular-nums">
                    攻 {atk}
                    {isFinalFormCreature(id) ? ` · ${stars}★` : ''}
                  </span>
                </button>
                <div className="mt-auto flex w-full gap-1 pt-1.5">
                  {!isLeader && (
                    <button
                      type="button"
                      data-testid={`squad-swap-leader-${slotIdx}`}
                      onClick={() => swapWithLeader(id)}
                      className="min-h-[28px] flex-1 rounded-lg bg-[#ffbe55] px-1 py-1 text-[10px] font-black text-[#221206]"
                    >
                      换队长
                    </button>
                  )}
                  {squad.length > 1 && (
                    <button
                      type="button"
                      onClick={() => toggleInSquad(id)}
                      className="min-h-[28px] flex-1 rounded-lg border border-white/15 bg-[#160e1f] px-1 py-1 text-[10px] font-extrabold text-[#e8d8be]"
                    >
                      下阵
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Dual Role Preview Well */}
        <div className="cabinet-well mb-2 shrink-0 px-2.5 py-1.5 text-[11px] leading-snug">
          <div className="inline-flex items-center gap-1 font-extrabold text-[#fff5e4]">
            <GameIcon name={resolveGameIconName(previewElem.icon)} size={12} />
            <span>{previewCreature.name} · 定位详情</span>
          </div>
          <div className="mt-0.5 flex items-start gap-1 text-[10.5px] font-bold text-[#ffe5a3]">
            <GameIcon name="crown" size={11} className="mt-0.5" />
            <span>
              作队长（必杀）：{previewCreature.skill.name} — {previewCreature.skill.description}
            </span>
          </div>
          <div className="mt-0.5 flex items-start gap-1 text-[10.5px] font-semibold text-[#e8d8be]/85">
            <GameIcon name="sparkle" size={11} className="mt-0.5" />
            <span>
              作助战（被动）：{previewCreature.passive.shortLabel} —{' '}
              {previewCreature.passive.description}
            </span>
          </div>
        </div>

        {/* Unlocked Roster Picker */}
        <div className="mb-1 flex shrink-0 items-center justify-between px-0.5">
          <h3 className="text-xs font-extrabold text-[#ffe5a3]">
            已解锁萌宠（{meta.unlockedCreatures.length}）
          </h3>
          <span className="text-[10px] font-bold text-[#e8d8be]/70">点击切换上阵</span>
        </div>

        <div className="touch-scroll grid min-h-0 flex-1 content-start grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 pb-1">
          {meta.unlockedCreatures.map((id) => {
            const c = getCreature(id);
            const inSquad = squad.includes(id);
            const stars = getCreatureStarLevel(meta.creatureStars, id);
            return (
              <button
                key={id}
                type="button"
                data-testid={`squad-pick-${id}`}
                onClick={() => toggleInSquad(id)}
                className={`flex flex-col items-center rounded-xl border p-1.5 text-center transition-colors ${
                  inSquad ? 'border-[#ffbe55]/85 bg-[#3e2852]' : 'border-white/12 bg-[#1a1024]'
                }`}
              >
                <CreatureBadge creatureId={id} size={36} />
                <span className="mt-0.5 inline-flex max-w-full items-center justify-center gap-0.5 text-[10px] font-extrabold text-[#fff5e4]">
                  <GameIcon name={resolveGameIconName(ELEMENT_META[c.element].icon)} size={10} />
                  <span className="truncate">{c.name}</span>
                </span>
                <span className="inline-flex max-w-full items-center justify-center gap-0.5 text-[10px] font-bold text-[#e8d8be]/75">
                  <GameIcon name="sparkle" size={9} />
                  <span className="truncate">{c.passive.shortLabel}</span>
                </span>
                <span
                  className={`whitespace-nowrap text-[10px] font-extrabold ${
                    inSquad ? 'text-[#7fe6bf]' : 'text-[#e8d8be]/65'
                  }`}
                >
                  {inSquad ? '已上阵' : '点此上阵'}
                  {isFinalFormCreature(id) ? ` · ${stars}★` : ''}
                </span>
              </button>
            );
          })}
          {meta.unlockedCreatures.length < 3 && (
            <div className="col-span-2 flex items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#160e1f]/65 p-2 text-center text-[11px] leading-snug font-bold text-[#e8d8be]/70">
              在弹珠台上层捕获萌宠或休整孵蛋，即可解锁更多助战伙伴！
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
