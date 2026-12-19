import { getCreature, MAX_SKILL_LEVEL } from '../data/creatures';
import type { BonfireAction } from '../game/progression';
import type { ActiveRunState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';

interface BonfireViewProps {
  run: ActiveRunState;
  onChoose: (action: BonfireAction) => void;
}

export function BonfireView({ run, onChoose }: BonfireViewProps) {
  const healAmount = Math.round(run.maxHp * 0.4);

  return (
    <div
      data-testid="bonfire-view"
      className="touch-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3"
    >
      <div className="text-center">
        <div className="text-3xl">🔥</div>
        <h2 className="mt-1 text-base font-extrabold text-[#fff8ec]">{zhCN.m2.bonfireTitle}</h2>
        <p className="mt-0.5 text-[11px] text-[#f7ebd4]/80">
          {zhCN.m2.bonfireSubtitle}（当前 HP {run.hp}/{run.maxHp}）
        </p>
      </div>

      {/* Choice 1: Heal 40% */}
      <button
        type="button"
        data-testid="bonfire-heal-btn"
        onClick={() => {
          void audioEngine.unlock();
          audioEngine.playCaptureHeart();
          onChoose({ kind: 'heal' });
        }}
        className="sticker-card flex items-center gap-3 p-3 text-left"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ff7b6b]/20 text-2xl">
          🍡
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold text-[#462c49]">
            {zhCN.m2.bonfireHealTitle}（+{healAmount} HP）
          </div>
          <div className="text-[11px] font-semibold text-[#5a385e]/85">
            {zhCN.m2.bonfireHealDesc}
          </div>
        </div>
      </button>

      {/* Choice 2: Hatch Egg */}
      <button
        type="button"
        data-testid="bonfire-egg-btn"
        onClick={() => {
          void audioEngine.unlock();
          audioEngine.playCoinChime();
          onChoose({ kind: 'egg' });
        }}
        className="sticker-card flex items-center gap-3 p-3 text-left"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ffbe55]/30 text-2xl">
          🥚
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold text-[#462c49]">{zhCN.m2.bonfireEggTitle}</div>
          <div className="text-[11px] font-semibold text-[#5a385e]/85">
            {zhCN.m2.bonfireEggDesc}
          </div>
        </div>
      </button>

      {/* Choice 3: Skill +1 Level */}
      <div className="sticker-card p-3">
        <div className="text-sm font-extrabold text-[#462c49]">⚡ {zhCN.m2.bonfireSkillTitle}</div>
        <p className="mt-0.5 text-[11px] font-semibold text-[#5a385e]/85">
          {zhCN.m2.bonfireSkillDesc}
        </p>

        <div className="mt-2.5 flex flex-col gap-2">
          {run.squad.map((id) => {
            const c = getCreature(id);
            const curLv = run.skillLevels[id] ?? 1;
            const maxed = curLv >= MAX_SKILL_LEVEL;
            return (
              <button
                key={id}
                type="button"
                disabled={maxed}
                data-testid={`bonfire-skill-${id}`}
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.playCaptureHeart();
                  onChoose({ kind: 'upgrade_skill', creatureId: id });
                }}
                className={`sticker-btn flex items-center justify-between gap-2 px-3 py-2 text-left ${
                  maxed
                    ? 'bg-[#e5d8c3] text-[#5a385e]/60 opacity-70'
                    : 'bg-[#ffbe55] text-[#23152a]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <CreatureBadge creatureId={id} size={30} />
                  <div>
                    <div className="text-xs font-extrabold">
                      {c.name} · {c.skill.name}
                    </div>
                    <div className="text-[10px] font-bold opacity-80">
                      {maxed ? '已达满级 Lv.4' : `Lv.${curLv} → Lv.${curLv + 1}`}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-extrabold">{maxed ? 'MAX' : '强化 →'}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
