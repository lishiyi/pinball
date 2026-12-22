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

export interface SquadModalProps {
  save: SaveData;
  onUpdateSquad: (nextSquad: string[]) => void;
  onClose: () => void;
}

function getSlotRoleLabel(slotIdx: number): string {
  if (slotIdx === 0) return '1号位 · 👑队长';
  return `${slotIdx + 1}号位 · ✨助战`;
}

export default function SquadModal({ save, onUpdateSquad, onClose }: SquadModalProps) {
  const { meta, activeRun } = save;
  const squad = meta.squad;
  const [selectedId, setSelectedId] = useState<string>(
    squad[0] ?? meta.unlockedCreatures[0] ?? 'ember_fox',
  );
  const waxMult = getCampWaxMultiplier(meta.campLevels);
  const weightedAtk = Math.round(computeSquadWeightedAtk(squad, waxMult, meta.creatureStars));
  const hasStarBonus = hasStarElementBonus(squad);
  const previewCreature = getCreature(selectedId);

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
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-3 backdrop-blur-xs"
    >
      <div className="sticker-card flex max-h-[88dvh] w-full max-w-[390px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-2">
          <div>
            <h2 className="text-base font-extrabold text-[#462c49]">🛡️ 出战小队编成</h2>
            <p className="text-[11px] font-bold text-[#5a385e]/85">
              1号位队长放必杀 · 2/3号位助战自动触发被动（点击助战可互换队长）
            </p>
          </div>
          <button
            type="button"
            data-testid="squad-close-btn"
            onClick={() => {
              audioEngine.playFlipperClick();
              onClose();
            }}
            className="sticker-btn bg-[#f7ebd4] px-2.5 py-1 text-xs font-extrabold text-[#462c49]"
          >
            完成
          </button>
        </div>

        {activeRun && (
          <div className="mb-2 rounded-lg bg-[#6ec8ff]/20 px-2.5 py-1 text-[10px] font-bold text-[#2b4d6e]">
            💡 当前有进行中的探险，编队调整将在下次新探险生效
          </div>
        )}

        {/* Squad Stats Bar */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-[#f7ebd4] px-2.5 py-1.5 text-[11px] font-extrabold text-[#462c49]">
          <span>⚔️ 综合撞击攻：{weightedAtk}</span>
          <span>🔥→🌿→💧→🔥 1.35×</span>
          {hasStarBonus && (
            <span className="rounded-full bg-[#ffbe55]/45 px-2 py-0.5 text-[10px]">
              ✨ 星光充能 +20%
            </span>
          )}
        </div>

        {/* Active 3 Squad Slots */}
        <div className="mb-2 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((slotIdx) => {
            const id = squad[slotIdx];
            const isLeader = slotIdx === 0;
            if (!id) {
              return (
                <div
                  key={slotIdx}
                  className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#5a385e]/35 bg-[#f7ebd4]/60 px-1.5 py-3 text-center"
                >
                  <span className="text-[9px] font-extrabold text-[#5a385e]/70">
                    {getSlotRoleLabel(slotIdx)}
                  </span>
                  <span className="mt-1 text-base opacity-45">＋</span>
                  <span className="mt-0.5 text-[9px] font-bold text-[#5a385e]/60">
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
                onClick={() => setSelectedId(id)}
                className={`flex flex-col items-center rounded-xl border-2 p-1.5 text-center ${
                  isLeader ? 'border-[#ffbe55] bg-[#fff4d8]' : 'border-[#462c49]/40 bg-[#fff8ec]'
                }`}
              >
                <span
                  className={`mb-1 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                    isLeader ? 'bg-[#462c49] text-[#ffbe55]' : 'bg-[#5a385e]/15 text-[#462c49]'
                  }`}
                >
                  {getSlotRoleLabel(slotIdx)}
                </span>
                <CreatureBadge creatureId={id} size={40} />
                <span className="mt-0.5 w-full truncate text-[11px] font-extrabold text-[#462c49]">
                  {elem.icon} {c.name}
                </span>
                <span className="w-full truncate text-[9px] font-bold text-[#5a385e]/85">
                  {isLeader ? `⚡${c.skill.name}` : `✨${c.passive.shortLabel}`}
                </span>
                <span className="text-[9px] font-bold text-[#5a385e]/70">
                  攻 {atk}
                  {isFinalFormCreature(id) ? ` · ${stars}★` : ''}
                </span>
                <div className="mt-1 flex w-full gap-1">
                  {!isLeader && (
                    <button
                      type="button"
                      data-testid={`squad-swap-leader-${slotIdx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        swapWithLeader(id);
                      }}
                      className="flex-1 rounded-lg bg-[#ffbe55] py-0.5 text-[9px] font-extrabold text-[#23152a]"
                    >
                      换队长
                    </button>
                  )}
                  {squad.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleInSquad(id);
                      }}
                      className="flex-1 rounded-lg bg-[#f7ebd4] py-0.5 text-[9px] font-extrabold text-[#5a385e]"
                    >
                      下阵
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Dual Role Preview Card (Leader Ultimate + Support Passive) */}
        <div className="mb-2 rounded-xl border border-[#462c49]/20 bg-[#f7ebd4]/85 px-2.5 py-1.5 text-[10px] leading-snug text-[#462c49]">
          <div className="font-extrabold">
            {ELEMENT_META[previewCreature.element].icon} {previewCreature.name} · 定位详情
          </div>
          <div className="mt-0.5 font-bold">
            👑 作队长（必杀）：{previewCreature.skill.name} — {previewCreature.skill.description}
          </div>
          <div className="mt-0.5 font-bold text-[#5a385e]">
            ✨ 作助战（被动）：{previewCreature.passive.name}（{previewCreature.passive.shortLabel}
            ）— {previewCreature.passive.description}
          </div>
        </div>

        {/* Unlocked Roster Picker */}
        <div className="mb-1 flex items-center justify-between px-0.5">
          <h3 className="text-xs font-extrabold text-[#462c49]">
            已解锁萌宠（{meta.unlockedCreatures.length}）
          </h3>
          <span className="text-[10px] font-bold text-[#5a385e]/75">点击切换上阵</span>
        </div>

        <div className="touch-scroll grid min-h-0 flex-1 grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 pb-1">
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
                className={`flex flex-col items-center rounded-xl border-2 p-1.5 text-center ${
                  inSquad ? 'border-[#ff7b6b] bg-[#ffbe55]/25' : 'border-[#462c49]/20 bg-[#fff8ec]'
                }`}
              >
                <CreatureBadge creatureId={id} size={36} />
                <span className="mt-0.5 w-full truncate text-[10px] font-extrabold text-[#462c49]">
                  {ELEMENT_META[c.element].icon} {c.name}
                </span>
                <span className="w-full truncate text-[9px] font-bold text-[#5a385e]/85">
                  ✨{c.passive.shortLabel}
                </span>
                <span className="text-[9px] font-bold text-[#5a385e]/75">
                  {inSquad ? '已上阵' : '点此上阵'}
                  {isFinalFormCreature(id) ? ` · ${stars}★` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
