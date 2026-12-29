import { useState } from 'react';
import { ELEMENT_META, getCreature, STARTER_IDS, type StarterId } from '../data/creatures';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';

interface StarterPickerViewProps {
  onSelectStarter: (starterId: StarterId) => void;
}

export function StarterPickerView({ onSelectStarter }: StarterPickerViewProps) {
  const [selected, setSelected] = useState<StarterId>('ember_fox');

  return (
    <div
      data-testid="starter-picker-view"
      className="mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col overflow-hidden px-3 pt-2.5"
    >
      <div className="shrink-0 pb-2 text-center">
        <span className="inline-block rounded-full bg-[#ffbe55]/20 px-3 py-0.5 text-[11px] font-extrabold text-[#ffbe55]">
          ✨ 首次领养礼 · +50 星币
        </span>
        <h2 className="mt-1 text-lg font-extrabold text-[#fff8ec]">{zhCN.m2.starterTitle}</h2>
        <p className="mt-0.5 text-[11px] leading-snug text-[#f7ebd4]/85">
          {zhCN.m2.starterSubtitle}
        </p>
      </div>

      <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto py-1 pr-0.5">
        {STARTER_IDS.map((id) => {
          const creature = getCreature(id);
          const elem = ELEMENT_META[creature.element];
          const isSelected = selected === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`starter-card-${id}`}
              aria-pressed={isSelected}
              onClick={() => {
                void audioEngine.unlock();
                audioEngine.playFlipperClick();
                setSelected(id);
              }}
              className={`sticker-card relative flex w-full items-center gap-2.5 p-2.5 text-left transition-all ${
                isSelected
                  ? 'border-[#ffbe55] bg-[#fffaf0] ring-3 ring-[#ffbe55]'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <CreatureBadge creatureId={id} size={50} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-[#462c49]">{creature.name}</span>
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold"
                    style={{ backgroundColor: elem.bg, color: '#462c49' }}
                  >
                    {elem.icon} {elem.label}
                  </span>
                  {isSelected && (
                    <span className="rounded-full bg-[#ffbe55] px-1.5 py-0.5 text-[10px] font-extrabold text-[#23152a]">
                      ✓ 已选
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-[11px] font-extrabold text-[#5a385e]">
                    ATK {creature.baseAtk}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-[#5a385e]/90">
                  {creature.tagline}
                </p>
                <div className="mt-1 space-y-0.5 rounded-lg bg-[#f7ebd4] px-2 py-1 text-[10px] leading-snug font-bold text-[#462c49]">
                  <div>
                    👑 队长必杀：{creature.skill.name} — {creature.skill.description}
                  </div>
                  <div className="text-[#5a385e]">
                    ✨ 助战被动：{creature.passive.shortLabel} — {creature.passive.description}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="shrink-0 pt-2 pb-3">
        <button
          type="button"
          data-testid="starter-confirm-btn"
          onClick={() => {
            void audioEngine.unlock();
            audioEngine.playCaptureHeart();
            onSelectStarter(selected);
          }}
          className="sticker-btn min-h-[44px] w-full bg-[#ffbe55] py-2.5 text-sm font-extrabold text-[#23152a]"
        >
          {zhCN.m2.starterConfirm}（{getCreature(selected).name}）
        </button>
      </div>
    </div>
  );
}
