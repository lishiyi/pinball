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
      className="touch-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3"
    >
      <div className="text-center">
        <span className="inline-block rounded-full bg-[#ffbe55]/20 px-3 py-0.5 text-[11px] font-extrabold text-[#ffbe55]">
          ✨ 首次领养礼 · +50 星星币
        </span>
        <h2 className="mt-1.5 text-lg font-extrabold text-[#fff8ec]">{zhCN.m2.starterTitle}</h2>
        <p className="mt-0.5 text-[11px] leading-relaxed text-[#f7ebd4]/80">
          {zhCN.m2.starterSubtitle}
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        {STARTER_IDS.map((id) => {
          const creature = getCreature(id);
          const elem = ELEMENT_META[creature.element];
          const isSelected = selected === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`starter-card-${id}`}
              onClick={() => {
                void audioEngine.unlock();
                audioEngine.playFlipperClick();
                setSelected(id);
              }}
              className={`sticker-card flex w-full items-center gap-3 p-3 text-left transition-transform ${
                isSelected ? 'ring-4 ring-[#ffbe55] scale-[1.01]' : 'opacity-90'
              }`}
            >
              <CreatureBadge creatureId={id} size={52} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-[#462c49]">{creature.name}</span>
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold"
                    style={{ backgroundColor: elem.bg, color: '#462c49' }}
                  >
                    {elem.icon} {elem.label}
                  </span>
                  <span className="ml-auto text-[11px] font-extrabold text-[#5a385e]">
                    ATK {creature.baseAtk}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-[#5a385e]/90">
                  {creature.tagline}
                </p>
                <div className="mt-1 space-y-0.5 rounded-lg bg-[#f7ebd4] px-2 py-1 text-[10px] font-bold text-[#462c49]">
                  <div>
                    👑 作队长（必杀）：{creature.skill.name} — {creature.skill.description}
                  </div>
                  <div className="text-[#5a385e]">
                    ✨ 作助战（被动）：{creature.passive.name}（{creature.passive.shortLabel}）—{' '}
                    {creature.passive.description}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-auto pt-1 pb-2">
        <button
          type="button"
          data-testid="starter-confirm-btn"
          onClick={() => {
            void audioEngine.unlock();
            audioEngine.playCaptureHeart();
            onSelectStarter(selected);
          }}
          className="sticker-btn w-full bg-[#ffbe55] py-3 text-sm font-extrabold text-[#23152a]"
        >
          {zhCN.m2.starterConfirm}（{getCreature(selected).name}）
        </button>
      </div>
    </div>
  );
}
