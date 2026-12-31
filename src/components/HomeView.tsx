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
import { GameIcon, resolveGameIconName } from './GameIcon';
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
  const stdCleared = meta.firstClearFloors.filter((f) => f <= TOTAL_TABLES).length;
  const hasSecretConqueror = meta.secretBossCleared || (meta.trueClearCount ?? 0) > 0;
  const synergy = evaluateSquadSynergy(squad);
  const preview = getCreature(inspectedId);
  const previewElem = ELEMENT_META[preview.element];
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
      className="mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col overflow-hidden"
    >
      {/* Scrollable Lobby Showcase */}
      <div className="touch-scroll no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 pt-2.5 pb-2">
        {/* Top Brass Score Marquee */}
        <section className="cabinet-panel px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="score-counter px-2.5 py-1 text-xs font-extrabold text-[#ffe394]">
                <GameIcon name="starCoin" size={14} />
                <span>{meta.starCoins} 星币</span>
              </span>
              {stdCleared > 0 && (
                <span className="score-counter border-[#5bd1a4]/45 px-2 py-1 text-[10.5px] font-extrabold text-[#9ff0d1]">
                  <GameIcon name="trophy" size={12} />
                  <span>
                    已首通 {stdCleared}/{TOTAL_TABLES} 台
                  </span>
                </span>
              )}
            </div>
            {hasSecretConqueror && (
              <span
                data-testid="home-secret-conqueror-badge"
                className="score-counter border-[#b58cff]/55 px-2 py-0.5 text-[10px] font-extrabold text-[#e5d4ff]"
              >
                <GameIcon name="clocktower" size={12} />
                <span>幽影钟楼征服者</span>
              </span>
            )}
          </div>
        </section>

        {/* Centerpiece Hero Pedestal: Active Squad Diorama */}
        <section className="cabinet-panel-gold p-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <GameIcon name="camp" size={16} />
              <h2 className="text-xs font-extrabold tracking-wide text-[#ffe5a3]">出战小队展台</h2>
              {synergy && (
                <span
                  data-testid="home-squad-synergy"
                  className="inline-flex items-center gap-1 rounded-full border border-[#ffbe55]/50 bg-[#ffbe55]/18 px-2 py-0.5 text-[10px] font-extrabold text-[#ffe59e]"
                >
                  <GameIcon name={resolveGameIconName(synergy.icon)} size={11} />
                  <span>
                    {synergy.label} · {synergy.shortEffect}
                  </span>
                </span>
              )}
            </div>
            <span className="text-[10.5px] font-extrabold text-[#e8d8be]/80">
              编成 {squad.length}/3
            </span>
          </div>

          {/* 3-Pedestal Asymmetric Podium (Leader elevated in center via flex/grid order) */}
          <div className="mt-2.5 grid grid-cols-3 items-end gap-2">
            {[0, 1, 2].map((slotIdx) => {
              const id = squad[slotIdx];
              const isLeader = slotIdx === 0;
              const orderClass = slotIdx === 0 ? 'order-2' : slotIdx === 1 ? 'order-1' : 'order-3';

              if (!id) {
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    data-testid={`home-squad-slot-${slotIdx}`}
                    onClick={() => {
                      void audioEngine.unlock();
                      audioEngine.playFlipperClick();
                      onOpenSquad();
                    }}
                    className={`${orderClass} flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d4a85c]/35 bg-[#150d1e]/65 px-1.5 py-3 text-center transition-colors hover:border-[#ffbe55]/70 ${
                      isLeader ? 'min-h-[140px]' : 'min-h-[126px]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#e8d8be]/70">
                      <GameIcon name={isLeader ? 'crown' : 'sparkle'} size={10} />
                      <span>{isLeader ? '队长位' : `${slotIdx + 1}号助战`}</span>
                    </span>
                    <span className="mt-1.5 text-base font-black text-[#d4a85c]/55">+</span>
                    <span className="mt-0.5 text-[10px] font-bold text-[#e8d8be]/55">
                      {isLeader ? '释放必杀' : '提供被动'}
                    </span>
                  </button>
                );
              }

              const c = getCreature(id);
              const elem = ELEMENT_META[c.element];
              const isFinalForm = isFinalFormCreature(id);
              const stars = getCreatureStarLevel(meta.creatureStars, id);
              const isInspected = inspectedId === id;

              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`home-squad-slot-${slotIdx}`}
                  onClick={() => swapWithLeader(id)}
                  className={`${orderClass} relative flex flex-col items-center justify-center rounded-2xl border px-1.5 text-center transition-transform active:scale-[0.97] ${
                    isLeader
                      ? 'min-h-[140px] border-[#f5d07a] bg-gradient-to-b from-[#49305e] via-[#311f42] to-[#1e122b] py-2.5 shadow-[0_0_16px_rgba(255,196,88,0.22),inset_0_1px_0_rgba(255,245,204,0.38)]'
                      : isInspected
                        ? 'min-h-[126px] border-[#d4a85c]/75 bg-gradient-to-b from-[#362348] to-[#1d1229] py-2'
                        : 'min-h-[126px] border-[#c89a52]/30 bg-gradient-to-b from-[#2b1b3a] to-[#180f23] py-2'
                  }`}
                >
                  <span
                    className={`mb-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none ${
                      isLeader
                        ? 'bg-[#ffbe55] text-[#221206]'
                        : 'border border-white/12 bg-[#160d1f]/80 text-[#e8d8be]/90'
                    }`}
                  >
                    <GameIcon name={isLeader ? 'crown' : 'sparkle'} size={10} />
                    <span>{isLeader ? '队长' : `${slotIdx + 1}号助战`}</span>
                  </span>
                  <CreatureBadge creatureId={id} size={isLeader ? 52 : 40} />
                  <span className="mt-1 inline-flex max-w-full items-center justify-center gap-0.5 text-[11px] font-extrabold leading-tight text-[#fff5e4]">
                    <GameIcon name={resolveGameIconName(elem.icon)} size={11} />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="mt-0.5 inline-flex max-w-full items-center justify-center gap-0.5 text-[10px] font-bold leading-tight text-[#e8d8be]/80">
                    <GameIcon name={isLeader ? 'bolt' : 'sparkle'} size={10} />
                    <span className="truncate">
                      {isLeader ? c.skill.name : c.passive.shortLabel}
                    </span>
                  </span>
                  <span
                    aria-hidden={!isFinalForm}
                    className="mt-0.5 flex h-3.5 items-center justify-center text-[9.5px] font-extrabold leading-none tracking-tight text-[#ffd56b]"
                  >
                    {isFinalForm ? '★'.repeat(stars) : '\u00A0'}
                  </span>
                </button>
              );
            })}
          </div>

          {activeRun && (
            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-[#ffbe55]/30 bg-[#ffbe55]/10 px-2.5 py-1 text-[10.5px] font-bold text-[#ffe29e]">
              <GameIcon name="info" size={13} />
              <span className="truncate">当前有进行中探险，换阵将在下次新探险生效</span>
            </div>
          )}

          {/* Compact Dual-Role Readout Well */}
          <div className="cabinet-well mt-2 px-2.5 py-2 text-[11px] leading-snug">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-extrabold text-[#fff5e4]">
                <GameIcon name={resolveGameIconName(previewElem.icon)} size={13} />
                <span>{preview.name}</span>
              </span>
              <span className="text-[10px] font-bold text-[#e8d8be]/65">点击助战可一键换队长</span>
            </div>
            <div className="mt-1 flex items-start gap-1.5 text-[10.5px] font-bold text-[#ffe5a3]">
              <GameIcon name="crown" size={12} className="mt-0.5" />
              <span>
                必杀：{preview.skill.name} — {preview.skill.description}
              </span>
            </div>
            <div className="mt-0.5 flex items-start gap-1.5 text-[10.5px] font-semibold text-[#e8d8be]/85">
              <GameIcon name="sparkle" size={12} className="mt-0.5" />
              <span>
                被动：{preview.passive.shortLabel} — {preview.passive.description}
              </span>
            </div>
          </div>
        </section>

        {/* Arcade Plunger Launch Console */}
        <section className="mt-auto flex flex-col gap-2 pt-1">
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
              className="arcade-btn arcade-btn-emerald flex min-h-[54px] w-full items-center justify-between px-3.5 py-2.5 text-left"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#c6ffea]/45 bg-[#0e3829]/35 text-[#eafff7]">
                  <GameIcon name="play" size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-black tracking-wide">{zhCN.m2.homeContinue}</div>
                  <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-extrabold opacity-90">
                    {activeRun.awaitingSecretBossChoice ? (
                      <span>四台已通 · 待抉择幽影钟楼</span>
                    ) : activeRun.tableNumber === 5 ? (
                      <>
                        <span>隐藏终局 · 幽影钟楼 ·</span>
                        <GameIcon name="heart" size={11} />
                        <span>
                          {formatHeartsValue(activeRun.hp)}/{formatHeartsValue(activeRun.maxHp)}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          第 {activeRun.tableNumber} 台 · 第 {activeRun.stage}/3 波 ·
                        </span>
                        <GameIcon name="heart" size={11} />
                        <span>
                          {formatHeartsValue(activeRun.hp)}/{formatHeartsValue(activeRun.maxHp)} ·
                          遗物 {activeRun.relicIds.length}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <GameIcon name="arrowRight" size={18} className="ml-2 shrink-0" />
            </button>
          )}

          {activeRun && confirmNewRun ? (
            <div
              data-testid="home-new-run-confirm"
              className="cabinet-panel border-[#ff7b6b]/70 p-2.5 text-center"
            >
              <p className="inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#ffb4ab]">
                <GameIcon name="warn" size={14} />
                <span>当前探险进度将被覆盖，确认开始新探险？</span>
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="home-confirm-new-run-btn"
                  onClick={() => {
                    void audioEngine.unlock();
                    audioEngine.playCaptureHeart();
                    setConfirmNewRun(false);
                    onStartNewRun();
                  }}
                  className="arcade-btn arcade-btn-crimson min-h-[38px] py-1.5 text-xs font-extrabold"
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
                  className="arcade-btn arcade-btn-plum min-h-[38px] py-1.5 text-xs font-extrabold"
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
              className={`arcade-btn flex w-full items-center justify-center gap-2 font-black tracking-wide ${
                activeRun
                  ? 'arcade-btn-brass min-h-[44px] py-2 text-[13.5px]'
                  : 'arcade-btn-brass min-h-[52px] py-3 text-[15px]'
              }`}
            >
              <GameIcon name="sword" size={18} />
              <span>{zhCN.m2.homeNewRun}</span>
            </button>
          )}
        </section>

        {/* Non-standalone iOS Safari install tip (hidden on desktop browsers) */}
        {showIosInstallTip && (
          <section className="cabinet-well flex items-start gap-2 px-3 py-2 text-[11px] leading-relaxed text-[#e8d8be]/85">
            <GameIcon name="phone" size={16} className="mt-0.5" />
            <div className="min-w-0">
              <strong className="text-[#ffe29a]">{zhCN.iosInstall.title}</strong>
              <p className="mt-0.5">{zhCN.iosInstall.body}</p>
            </div>
          </section>
        )}
      </div>

      {/* Grounded 4-Key Brass Arcade Dock */}
      <nav
        aria-label="营地导航"
        className="shrink-0 border-t border-[#d4a85c]/22 bg-[#1b1125]/95 px-2.5 pt-2 pb-2.5"
      >
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            data-testid="home-open-pokedex-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenPokedex();
            }}
            className="arcade-dock-key flex min-h-[60px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center"
          >
            <GameIcon name="pokedex" size={20} />
            <span className="text-[11px] font-extrabold leading-tight text-[#fff5e4]">
              萌宠图鉴
            </span>
            <span className="truncate text-[9.5px] font-bold text-[#ffd87a]/90 tabular-nums">
              {unlockedCollectibleCount}/{COLLECTIBLE_CREATURE_IDS.length}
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
            className="arcade-dock-key flex min-h-[60px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center"
          >
            <GameIcon name="squad" size={20} />
            <span className="text-[11px] font-extrabold leading-tight text-[#fff5e4]">
              编队换阵
            </span>
            <span className="truncate text-[9.5px] font-bold text-[#8fd4ff] tabular-nums">
              出战 {squad.length}/3
            </span>
          </button>

          <button
            type="button"
            data-testid="home-open-camp-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenCamp();
            }}
            className="arcade-dock-key flex min-h-[60px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center"
          >
            <GameIcon name="camp" size={20} />
            <span className="text-[11px] font-extrabold leading-tight text-[#fff5e4]">
              营地升级
            </span>
            <span className="max-w-full truncate text-[9px] font-bold text-[#7fe6bf] tabular-nums">
              总等级 {totalCampLv}/25
            </span>
          </button>

          <button
            type="button"
            data-testid="home-open-settings-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playFlipperClick();
              onOpenSettings();
            }}
            className="arcade-dock-key flex min-h-[60px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center"
          >
            <GameIcon name="settings" size={20} />
            <span className="text-[11px] font-extrabold leading-tight text-[#fff5e4]">
              设置存档
            </span>
            <span className="truncate text-[9.5px] font-bold text-[#e8d8be]/70">音效·迁移</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
