import { useState } from 'react';
import { ELEMENT_META, getCreature, STARTER_IDS, type StarterId } from '../data/creatures';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';
import { GameIcon, resolveGameIconName } from './GameIcon';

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
        <span className="score-counter border-[#ffbe55]/55 px-3 py-1 text-[11px] font-extrabold text-[#ffe394]">
          <GameIcon name="sparkle" size={13} />
          <span>首次领养礼 · +50 星币</span>
        </span>
        <h2 className="mt-1.5 text-lg font-black tracking-wide text-[#fff5e4]">
          {zhCN.m2.starterTitle}
        </h2>
        <p className="mt-0.5 text-[11px] leading-snug text-[#e8d8be]/85">
          {zhCN.m2.starterSubtitle}
        </p>
      </div>

      <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto py-1 pr-0.5">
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
              className={`relative flex w-full items-center gap-2.5 p-2.5 text-left transition-all ${
                isSelected
                  ? 'cabinet-panel-gold ring-2 ring-[#ffbe55]/75'
                  : 'cabinet-panel opacity-85 hover:opacity-100'
              }`}
            >
              <CreatureBadge creatureId={id} size={52} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black text-[#fff5e4]">{creature.name}</span>
                  <span
                    className="inline-flex items-center gap-0.5 rounded-full border border-white/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[#fff5e4]"
                    style={{ backgroundColor: elem.bg }}
                  >
                    <GameIcon name={resolveGameIconName(elem.icon)} size={11} />
                    <span>{elem.label}</span>
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ffbe55] px-1.5 py-0.5 text-[10px] font-black text-[#221206]">
                      <GameIcon name="check" size={10} />
                      <span>已选</span>
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-[11px] font-extrabold text-[#ffd87a] tabular-nums">
                    ATK {creature.baseAtk}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-[#e8d8be]/85">
                  {creature.tagline}
                </p>
                <div className="cabinet-well mt-1.5 space-y-0.5 px-2 py-1.5 text-[10px] leading-snug">
                  <div className="flex items-start gap-1 font-bold text-[#ffe5a3]">
                    <GameIcon name="crown" size={11} className="mt-0.5" />
                    <span>
                      队长必杀：{creature.skill.name} — {creature.skill.description}
                    </span>
                  </div>
                  <div className="flex items-start gap-1 font-semibold text-[#e8d8be]/85">
                    <GameIcon name="sparkle" size={11} className="mt-0.5" />
                    <span>
                      助战被动：{creature.passive.shortLabel} — {creature.passive.description}
                    </span>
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
          className="arcade-btn arcade-btn-brass inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 py-2.5 text-sm font-black tracking-wide"
        >
          <GameIcon name="sword" size={16} />
          <span>
            {zhCN.m2.starterConfirm}（{getCreature(selected).name}）
          </span>
        </button>
      </div>
    </div>
  );
}
