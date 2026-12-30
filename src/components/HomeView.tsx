import { useState } from 'react';
import { formatHeartsValue, TOTAL_TABLES } from '../data/biomes';
import {
  COLLECTIBLE_CREATURE_IDS,
  ELEMENT_META,
  evaluateSquadSynergy,
  getCreature,
  getCreatureStarLevel,
  isFinalFormCreature,
} from '../data/creatures';
import { swapSquadLeader } from '../game/progression';
import type { SaveData } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';
import { isIosTouchDevice } from './uiUtils';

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
  const showIosInstallTip = !standalone && isIosTouchDevice();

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
      className="touch-scroll mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col gap-3 overflow-y-auto px-3 py-3"
    >
      {/* Camp Status Card */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-extrabold text-[#462c49]">🏕️ 萌弹探险营地</h2>
            <p className="text-[11px] font-semibold text-[#5a385e]/85">
              四大主题双层大台 · 21 只原创萌宠收集养成
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="whitespace-nowrap rounded-full bg-[#ffbe55]/40 px-2.5 py-0.5 text-xs font-extrabold text-[#462c49]">
              ⭐ {meta.starCoins} 星币
            </span>
            {(() => {
              const stdCleared = meta.firstClearFloors.filter((f) => f <= TOTAL_TABLES).length;
              return stdCleared > 0 ? (
                <span className="whitespace-nowrap rounded-full bg-[#5bd1a4]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#1d543e]">
                  🏆 已首通 {stdCleared}/{TOTAL_TABLES} 台
                </span>
              ) : null;
            })()}
            {(meta.secretBossCleared || (meta.trueClearCount ?? 0) > 0) && (
              <span
                data-testid="home-secret-conqueror-badge"
                className="whitespace-nowrap rounded-full bg-[#a879e6]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#3c1f63]"
              >
                🕰️ 幽影钟楼征服者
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
              className="sticker-btn flex min-h-[48px] w-full items-center justify-between bg-[#5bd1a4] px-3.5 py-2.5 text-left text-[#1d3a2f]"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold">▶ {zhCN.m2.homeContinue}</div>
                <div className="truncate text-[11px] font-bold opacity-85">
                  {activeRun.awaitingSecretBossChoice
                    ? '四台已通 · 待抉择幽影钟楼'
                    : activeRun.tableNumber === 5
                      ? `隐藏终局 · 幽影钟楼 · ❤️ ${formatHeartsValue(activeRun.hp)}/${formatHeartsValue(activeRun.maxHp)}`
                      : `第 ${activeRun.tableNumber} 台 · 第 ${activeRun.stage}/3 波 · ❤️ ${formatHeartsValue(activeRun.hp)}/${formatHeartsValue(activeRun.maxHp)} · 遗物 ${activeRun.relicIds.length}`}
                </div>
              </div>
              <span className="ml-2 shrink-0 text-base font-extrabold">→</span>
            </button>
          )}

          {activeRun && confirmNewRun ? (
            <div
              data-testid="home-new-run-confirm"
              className="rounded-xl border-2 border-[#ff7b6b] bg-[#fff4e6] p-2.5 text-center"
            >
              <p className="text-xs font-extrabold text-[#7a2320]">
                当前探险进度将被覆盖，确认开始新探险？
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="home-confirm-new-run-btn"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.playCaptureHeart();
                    setConfirmNewRun(false);
                    onStartNewRun();
                  }}
                  className="sticker-btn min-h-[38px] bg-[#ff7b6b] py-1.5 text-xs font-extrabold text-white"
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
                  className="sticker-btn min-h-[38px] bg-[#f7ebd4] py-1.5 text-xs font-extrabold text-[#462c49]"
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
              className="sticker-btn min-h-[44px] w-full bg-[#ffbe55] py-2.5 text-sm font-extrabold text-[#23152a]"
            >
              ⚔️ {zhCN.m2.homeNewRun}
            </button>
          )}
        </div>

        {/* Balanced 2x2 Meta Navigation Grid (Pokedex / Squad / Camp / Settings) */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="home-open-pokedex-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenPokedex();
            }}
            className="sticker-btn flex min-h-[54px] items-center gap-2.5 bg-[#f7ebd4] px-3 py-2 text-left text-[#462c49]"
          >
            <span className="text-xl leading-none">📖</span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold">萌宠图鉴</div>
              <div className="truncate text-[10px] font-bold text-[#5a385e]/80">
                {unlockedCollectibleCount}/{COLLECTIBLE_CREATURE_IDS.length} 进化升星
              </div>
            </div>
          </button>

          <button
            type="button"
            data-testid="home-open-squad-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenSquad();
            }}
            className="sticker-btn flex min-h-[54px] items-center gap-2.5 bg-[#f7ebd4] px-3 py-2 text-left text-[#462c49]"
          >
            <span className="text-xl leading-none">🛡️</span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold">编队换阵</div>
              <div className="truncate text-[10px] font-bold text-[#5a385e]/80">
                出战 {squad.length}/3 只
              </div>
            </div>
          </button>

          <button
            type="button"
            data-testid="home-open-camp-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenCamp();
            }}
            className="sticker-btn flex min-h-[54px] items-center gap-2.5 bg-[#f7ebd4] px-3 py-2 text-left text-[#462c49]"
          >
            <span className="text-xl leading-none">🏕️</span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold">营地升级</div>
              <div className="truncate text-[10px] font-bold text-[#5a385e]/80">
                总等级 {totalCampLv}/25
              </div>
            </div>
          </button>

          <button
            type="button"
            data-testid="home-open-settings-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenSettings();
            }}
            className="sticker-btn flex min-h-[54px] items-center gap-2.5 bg-[#f7ebd4] px-3 py-2 text-left text-[#462c49]"
          >
            <span className="text-xl leading-none">⚙️</span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold">设置与存档</div>
              <div className="truncate text-[10px] font-bold text-[#5a385e]/80">
                音效 · BGM · 存档
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Active Squad Quick-Swap (1-3 slots) */}
      <section className="sticker-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-xs font-extrabold text-[#462c49]">{zhCN.m2.homeSquadTitle}</h3>
            {(() => {
              const synergy = evaluateSquadSynergy(squad);
              if (!synergy) return null;
              return (
                <span
                  data-testid="home-squad-synergy"
                  className="rounded-full bg-[#ffbe55]/35 px-2 py-0.5 text-[10px] font-extrabold text-[#462c49]"
                >
                  {synergy.label} · {synergy.shortEffect}
                </span>
              );
            })()}
          </div>
          <span className="text-[11px] font-bold text-[#5a385e]">已编成 {squad.length}/3</span>
        </div>
        <p className="mt-0.5 text-[11px] text-[#5a385e]/85">{zhCN.m2.homeSquadHint}</p>
        {activeRun && (
          <p className="mt-1.5 rounded-lg bg-[#ffbe55]/25 px-2.5 py-1 text-[11px] font-bold text-[#6e4500]">
            ℹ️ 当前有进行中探险，换阵将在下次新探险生效
          </p>
        )}

        <div className="mt-2 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((slotIdx) => {
            const id = squad[slotIdx];
            const isLeader = slotIdx === 0;
            const slotBadge = isLeader ? '1号 · 👑队长' : `${slotIdx + 1}号 · ✨助战`;
            if (!id) {
              return (
                <button
                  key={slotIdx}
                  type="button"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.playFlipperClick();
                    onOpenSquad();
                  }}
                  className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#5a385e]/35 bg-[#f7ebd4]/55 px-1.5 py-3 text-center transition-colors hover:bg-[#f7ebd4]"
                >
                  <span className="text-[10px] font-extrabold text-[#5a385e]/75">{slotBadge}</span>
                  <span className="mt-1 text-base opacity-45">＋</span>
                  <span className="mt-0.5 text-[10px] font-bold text-[#5a385e]/70">
                    {isLeader ? '释放必杀' : '提供被动'}
                  </span>
                </button>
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
                  isLeader ? 'border-[#ffbe55] bg-[#fff4d8]' : 'border-[#462c49]/40 bg-[#f7ebd4]'
                }`}
              >
                <span
                  className={`mb-1 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    isLeader ? 'bg-[#462c49] text-[#ffbe55]' : 'bg-[#5a385e]/15 text-[#462c49]'
                  }`}
                >
                  {slotBadge}
                </span>
                <CreatureBadge creatureId={id} size={40} />
                <span className="mt-1 w-full truncate text-[11px] font-extrabold text-[#462c49]">
                  {elem.icon} {c.name}
                </span>
                <span className="w-full truncate text-[10px] font-bold text-[#5a385e]/85">
                  {isLeader ? `⚡${c.skill.name}` : `✨${c.passive.shortLabel}`}
                </span>
                {isFinalFormCreature(id) && (
                  <span className="text-[10px] font-extrabold text-[#b36b00]">
                    {'★'.repeat(stars)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Creature Dual Role Preview (concise 2-line summary) */}
        {(() => {
          const preview = getCreature(inspectedId);
          return (
            <div className="mt-2 rounded-xl border border-[#462c49]/15 bg-[#f7ebd4]/80 px-2.5 py-1.5 text-[11px] leading-snug text-[#462c49]">
              <div className="font-extrabold">
                {ELEMENT_META[preview.element].icon} {preview.name}
              </div>
              <div className="mt-0.5 font-bold">
                👑 必杀：{preview.skill.name} — {preview.skill.description}
              </div>
              <div className="mt-0.5 font-bold text-[#5a385e]">
                ✨ 被动：{preview.passive.shortLabel} — {preview.passive.description}
              </div>
            </div>
          );
        })()}
      </section>

      {/* Non-standalone iOS Safari install tip (hidden on desktop browsers) */}
      {showIosInstallTip && (
        <section className="rounded-2xl border border-[#ffbe55]/35 bg-[#3b2747]/80 p-2.5 text-[11px] leading-relaxed text-[#f7ebd4]/85">
          <strong className="text-[#ffbe55]">📱 {zhCN.iosInstall.title}</strong>
          <p className="mt-0.5">{zhCN.iosInstall.body}</p>
        </section>
      )}
    </div>
  );
}
