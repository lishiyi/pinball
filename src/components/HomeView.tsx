import { useState } from 'react';
import { formatHeartsValue } from '../data/biomes';
import {
  COLLECTIBLE_CREATURE_IDS,
  ELEMENT_META,
  getCreature,
  getCreatureStarLevel,
  getLineCandyCount,
  isFinalFormCreature,
} from '../data/creatures';
import { swapSquadLeader, toggleSquadMember } from '../game/progression';
import type { SaveData } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';

interface HomeViewProps {
  save: SaveData;
  standalone: boolean;
  onContinueRun: () => void;
  onStartNewRun: () => void;
  onUpdateSquad: (nextSquad: string[]) => void;
  onOpenPokedex: () => void;
  onOpenSquad: () => void;
  onOpenCamp: () => void;
  onOpenSettings: () => void;
}

export function HomeView({
  save,
  standalone,
  onContinueRun,
  onStartNewRun,
  onUpdateSquad,
  onOpenPokedex,
  onOpenSquad,
  onOpenCamp,
  onOpenSettings,
}: HomeViewProps) {
  const { meta, activeRun } = save;
  const [confirmNewRun, setConfirmNewRun] = useState(false);
  const squad = meta.squad;
  const [inspectedId, setInspectedId] = useState<string>(
    squad[0] ?? meta.unlockedCreatures[0] ?? 'ember_fox',
  );
  const totalCampLv =
    meta.campLevels.tent +
    meta.campLevels.wax +
    meta.campLevels.cookie +
    meta.campLevels.pocket +
    meta.campLevels.nest;
  const unlockedCollectibleCount = COLLECTIBLE_CREATURE_IDS.filter((id) =>
    meta.unlockedCreatures.includes(id),
  ).length;

  const toggleInSquad = (creatureId: string) => {
    void audioEngine.unlock();
    audioEngine.playFlipperClick();
    setInspectedId(creatureId);
    onUpdateSquad(toggleSquadMember(squad, creatureId));
  };

  const swapWithLeader = (creatureId: string) => {
    void audioEngine.unlock();
    setInspectedId(creatureId);
    if (squad[0] === creatureId) {
      audioEngine.playFlipperClick();
      return;
    }
    audioEngine.playCoinChime();
    onUpdateSquad(swapSquadLeader(squad, creatureId));
  };

  return (
    <div
      data-testid="home-view"
      className="touch-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3"
    >
      {/* Camp Status Card */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-[#462c49]">🏕️ 萌弹探险营地</h2>
            <p className="text-[11px] font-semibold text-[#5a385e]/85">
              三大主题双层大台 · 21 只原创萌宠收集养成
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="rounded-full bg-[#ffbe55]/35 px-2.5 py-0.5 text-xs font-extrabold text-[#462c49]">
              ⭐ {meta.starCoins} 星币
            </span>
            {meta.firstClearFloors.length > 0 && (
              <span className="rounded-full bg-[#5bd1a4]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#225c44]">
                🏆 已首通 {meta.firstClearFloors.length}/3 台
              </span>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2">
          {activeRun && (
            <button
              type="button"
              data-testid="home-continue-btn"
              onClick={() => {
                void audioEngine.unlock();
                audioEngine.playCoinChime();
                setConfirmNewRun(false);
                onContinueRun();
              }}
              className="sticker-btn flex w-full items-center justify-between bg-[#5bd1a4] px-3.5 py-2.5 text-left text-[#1d3a2f]"
            >
              <div>
                <div className="text-sm font-extrabold">▶ {zhCN.m2.homeContinue}</div>
                <div className="text-[10px] font-bold opacity-85">
                  第 {activeRun.tableNumber} 台 · 阶段 {activeRun.stage}/3 · ❤️{' '}
                  {formatHeartsValue(activeRun.hp)}/{formatHeartsValue(activeRun.maxHp)} · 已通{' '}
                  {activeRun.stagesCleared} 阶段 · 遗物 {activeRun.relicIds.length}
                </div>
              </div>
              <span className="text-base font-extrabold">→</span>
            </button>
          )}

          {activeRun && confirmNewRun ? (
            <div
              data-testid="home-new-run-confirm"
              className="rounded-xl border-2 border-[#ff7b6b] bg-[#fff4e6] p-2 text-center"
            >
              <p className="text-[11px] font-extrabold text-[#7a2320]">
                当前探险进度将被覆盖，确认开始新探险？
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="home-confirm-new-run-btn"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.playCaptureHeart();
                    setConfirmNewRun(false);
                    onStartNewRun();
                  }}
                  className="sticker-btn bg-[#ff7b6b] py-1.5 text-xs font-extrabold text-white"
                >
                  确认开始新探险
                </button>
                <button
                  type="button"
                  data-testid="home-cancel-new-run-btn"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.playFlipperClick();
                    setConfirmNewRun(false);
                  }}
                  className="sticker-btn bg-[#f7ebd4] py-1.5 text-xs font-extrabold text-[#462c49]"
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid="home-new-run-btn"
              onClick={() => {
                void audioEngine.unlock();
                if (activeRun) {
                  audioEngine.playFlipperClick();
                  setConfirmNewRun(true);
                } else {
                  audioEngine.playCaptureHeart();
                  onStartNewRun();
                }
              }}
              className="sticker-btn w-full bg-[#ffbe55] py-2.5 text-sm font-extrabold text-[#23152a]"
            >
              ⚔️ {zhCN.m2.homeNewRun}
            </button>
          )}
        </div>

        {/* 3 Lazy Meta Progression Modal Triggers (Pokedex / Squad / Camp) */}
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="home-open-pokedex-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenPokedex();
            }}
            className="sticker-btn flex flex-col items-center bg-[#f7ebd4] py-2 text-center text-[#462c49]"
          >
            <span className="text-base leading-none">📖</span>
            <span className="mt-1 text-[11px] font-extrabold">萌宠图鉴</span>
            <span className="text-[9px] font-bold opacity-75">
              {unlockedCollectibleCount}/{COLLECTIBLE_CREATURE_IDS.length} 进化升星
            </span>
          </button>

          <button
            type="button"
            data-testid="home-open-squad-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenSquad();
            }}
            className="sticker-btn flex flex-col items-center bg-[#f7ebd4] py-2 text-center text-[#462c49]"
          >
            <span className="text-base leading-none">🛡️</span>
            <span className="mt-1 text-[11px] font-extrabold">编队换阵</span>
            <span className="text-[9px] font-bold opacity-75">出战 {squad.length}/3 只</span>
          </button>

          <button
            type="button"
            data-testid="home-open-camp-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenCamp();
            }}
            className="sticker-btn flex flex-col items-center bg-[#f7ebd4] py-2 text-center text-[#462c49]"
          >
            <span className="text-base leading-none">🏕️</span>
            <span className="mt-1 text-[11px] font-extrabold">营地升级</span>
            <span className="text-[9px] font-bold opacity-75">总等级 {totalCampLv}/25</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="home-open-settings-btn"
          onClick={() => {
            void audioEngine.unlock();
            audioEngine.playFlipperClick();
            onOpenSettings();
          }}
          className="mt-2 flex w-full items-center justify-between rounded-xl border border-[#462c49]/20 bg-[#f7ebd4]/80 px-3 py-1.5 text-[11px] font-extrabold text-[#462c49]"
        >
          <span>⚙️ 设置 · 3 套地牢 BGM · PKP1. 存档码迁移</span>
          <span className="opacity-70">→</span>
        </button>
      </section>

      {/* Active Squad (1-3 slots) */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-[#462c49]">{zhCN.m2.homeSquadTitle}</h3>
          <span className="text-[10px] font-bold text-[#5a385e]">已编成 {squad.length}/3</span>
        </div>
        <p className="mt-0.5 text-[10px] text-[#5a385e]/80">{zhCN.m2.homeSquadHint}</p>
        {activeRun && (
          <p className="mt-1 rounded-lg bg-[#ffbe55]/25 px-2 py-1 text-[10px] font-bold text-[#6e4500]">
            ℹ️ 当前有进行中探险，换阵将在下次新探险生效
          </p>
        )}

        <div className="mt-2 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((slotIdx) => {
            const id = squad[slotIdx];
            const isLeader = slotIdx === 0;
            const slotBadge = isLeader ? '1号位 · 👑队长' : `${slotIdx + 1}号位 · ✨助战`;
            if (!id) {
              return (
                <div
                  key={slotIdx}
                  className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#5a385e]/35 bg-[#f7ebd4]/55 px-1.5 py-3 text-center"
                >
                  <span className="text-[9px] font-extrabold text-[#5a385e]/70">{slotBadge}</span>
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
            return (
              <button
                key={id}
                type="button"
                data-testid={`home-squad-slot-${slotIdx}`}
                onClick={() => swapWithLeader(id)}
                className={`flex flex-col items-center rounded-xl border-2 p-2 text-center transition-colors ${
                  isLeader ? 'border-[#ffbe55] bg-[#fff4d8]' : 'border-[#462c49]/45 bg-[#f7ebd4]'
                }`}
              >
                <span
                  className={`mb-1 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                    isLeader ? 'bg-[#462c49] text-[#ffbe55]' : 'bg-[#5a385e]/15 text-[#462c49]'
                  }`}
                >
                  {slotBadge}
                </span>
                <CreatureBadge creatureId={id} size={40} />
                <span className="mt-1 w-full truncate text-[11px] font-extrabold text-[#462c49]">
                  {elem.icon} {c.name}
                </span>
                <span className="w-full truncate text-[9px] font-bold text-[#5a385e]/85">
                  {isLeader ? `⚡${c.skill.name}` : `✨${c.passive.shortLabel}`}
                </span>
                {isFinalFormCreature(id) && (
                  <span className="text-[9px] font-extrabold text-[#b36b00]">
                    {'★'.repeat(stars)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Creature Dual Role Preview (Leader Ultimate + Support Passive) */}
        {(() => {
          const preview = getCreature(inspectedId);
          return (
            <div className="mt-2 rounded-xl border border-[#462c49]/15 bg-[#f7ebd4]/80 px-2.5 py-1.5 text-[10px] leading-snug text-[#462c49]">
              <div className="font-extrabold">
                {ELEMENT_META[preview.element].icon} {preview.name} · 队长/助战效果
              </div>
              <div className="mt-0.5 font-bold">
                👑 作队长（必杀）：{preview.skill.name} — {preview.skill.description}
              </div>
              <div className="mt-0.5 font-bold text-[#5a385e]">
                ✨ 作助战（被动）：{preview.passive.name}（{preview.passive.shortLabel}）—{' '}
                {preview.passive.description}
              </div>
            </div>
          );
        })()}
      </section>

      {/* Unlocked Pokedex & Candies Quick Switch */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-[#462c49]">
            📖 {zhCN.m2.homeCollectionTitle}（{unlockedCollectibleCount}/
            {COLLECTIBLE_CREATURE_IDS.length}）
          </h3>
          <span className="text-[10px] font-bold text-[#5a385e]">点击切换上阵</span>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {meta.unlockedCreatures.map((id) => {
            const c = getCreature(id);
            const inSquad = squad.includes(id);
            const candyCount = getLineCandyCount(meta.candies, id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleInSquad(id)}
                className={`flex flex-col items-center rounded-xl border-2 p-1.5 text-center ${
                  inSquad ? 'border-[#ff7b6b] bg-[#ffbe55]/25' : 'border-[#5a385e]/30 bg-[#fff8ec]'
                }`}
              >
                <CreatureBadge creatureId={id} size={32} />
                <span className="mt-0.5 w-full truncate text-[10px] font-extrabold text-[#462c49]">
                  {c.name}
                </span>
                <span className="w-full truncate text-[9px] font-bold text-[#5a385e]/85">
                  ✨{c.passive.shortLabel}
                </span>
                <span className="text-[9px] font-bold text-[#5a385e]/80">
                  {inSquad ? (squad[0] === id ? '👑队长' : '✨助战') : '点击上阵'}
                  {candyCount > 0 ? ` · 🍬${candyCount}` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Non-standalone Safari install tip */}
      {!standalone && (
        <section className="rounded-2xl border border-[#ffbe55]/35 bg-[#3b2747]/80 p-2.5 text-[10px] leading-relaxed text-[#f7ebd4]/85">
          <strong className="text-[#ffbe55]">📱 {zhCN.iosInstall.title}</strong>
          <p className="mt-0.5">{zhCN.iosInstall.body}</p>
        </section>
      )}
    </div>
  );
}
