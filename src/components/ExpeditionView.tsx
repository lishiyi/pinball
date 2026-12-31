import { getCreature } from '../data/creatures';
import { getRelic } from '../data/relics';
import { buildExpeditionItinerary, getTableStages } from '../game/expeditionPlan';
import type { ActiveRunState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';
import { GameIcon, resolveGameIconName } from './GameIcon';
import { RelicIcon } from './RelicIcon';

interface ExpeditionViewProps {
  run: ActiveRunState;
  onEnterActiveTable: () => void;
  onReturnHome: () => void;
}

export function ExpeditionView({ run, onEnterActiveTable, onReturnHome }: ExpeditionViewProps) {
  const itinerary = buildExpeditionItinerary(run.tableNumber, run.stage, run.clearedTables);

  return (
    <div
      data-testid="expedition-view"
      className="touch-scroll mx-auto flex min-h-0 w-full max-w-[460px] flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-2.5"
    >
      {/* Brass Expedition Header Plaque */}
      <div className="cabinet-panel flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 truncate text-sm font-black tracking-wide text-[#ffe5a3]">
            <GameIcon name="map" size={16} />
            <span className="truncate">{zhCN.m25b.expeditionTitle}</span>
          </h2>
          <p className="mt-0.5 text-[11px] font-semibold text-[#e8d8be]/80">
            {zhCN.m25b.expeditionSubtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onReturnHome}
          className="arcade-btn arcade-btn-plum min-h-[34px] shrink-0 whitespace-nowrap px-3 py-1 text-xs font-extrabold"
        >
          回营地
        </button>
      </div>

      {/* Squad & Relics Recessed Tray */}
      <div className="cabinet-well flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {run.squad.map((id, idx) => (
            <div
              key={id}
              className={`flex items-center gap-1 rounded-full border py-0.5 pr-2 pl-1 ${
                idx === 0 ? 'border-[#ffbe55]/55 bg-[#3a2548]' : 'border-white/12 bg-[#251733]'
              }`}
            >
              <CreatureBadge creatureId={id} size={22} />
              <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#fff5e4]">
                <GameIcon name={idx === 0 ? 'crown' : 'sparkle'} size={11} />
                <span>{getCreature(id).name}</span>
                <span className="ml-0.5 text-[#ffd56b]">Lv{run.skillLevels[id] ?? 1}</span>
              </span>
            </div>
          ))}
        </div>
        {run.relicIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {run.relicIds.map((rid) => {
              const r = getRelic(rid);
              return (
                <span
                  key={rid}
                  title={r?.name}
                  className="flex h-6 w-6 items-center justify-center rounded-lg border border-[#d4a85c]/35 bg-[#2a1a38]"
                >
                  <RelicIcon iconKey={r?.icon ?? rid} size={15} />
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Themed Pinball Table Cabinet Cards */}
      <div className="flex flex-col gap-2.5 pb-2">
        {itinerary.map(({ config, state, currentStage }) => {
          const isActive = state === 'active';
          const isCleared = state === 'cleared';
          const isLocked = state === 'locked';
          const tableStages = getTableStages(config.tableNumber);

          return (
            <section
              key={config.id}
              data-testid={`expedition-table-${config.tableNumber}`}
              data-state={state}
              style={
                isActive
                  ? {
                      borderColor: config.accentColor,
                      backgroundImage: `radial-gradient(ellipse 80% 50% at 50% 0%, ${config.accentColor}26, transparent 72%), linear-gradient(180deg, ${config.palette.bgTop} 0%, ${config.palette.bgBottom} 100%)`,
                    }
                  : undefined
              }
              className={`rounded-2xl border-2 transition-all ${
                isActive
                  ? 'p-3 text-[#fff5e4] shadow-[inset_0_1px_0_rgba(255,244,210,0.3),0_5px_0_rgba(12,6,20,0.75)]'
                  : isCleared
                    ? 'border-[#5bd1a4]/60 bg-gradient-to-b from-[#1e352d] to-[#13221d] p-2.5 text-[#d9fced]'
                    : 'border-[#c89a52]/22 bg-[#1c1326]/90 p-2.5 text-[#e8d8be]/75'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black/30"
                      style={{ borderColor: isActive ? `${config.accentColor}80` : undefined }}
                    >
                      <GameIcon name={resolveGameIconName(config.icon, 'camp')} size={16} />
                    </span>
                    <h3 className="truncate text-sm font-black tracking-wide">
                      第 {config.tableNumber} 台 · {config.name}
                    </h3>
                  </div>
                  <p className="mt-1 text-[11px] font-semibold opacity-80">
                    {(() => {
                      const idx = config.subtitle.lastIndexOf('（');
                      if (idx === -1) return config.subtitle;
                      return (
                        <>
                          {config.subtitle.slice(0, idx)}
                          <span className="inline-block whitespace-nowrap">
                            {config.subtitle.slice(idx)}
                          </span>
                        </>
                      );
                    })()}
                  </p>
                </div>

                {isActive && (
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-[#ffe6a3]/70 bg-[#ffbe55] px-2.5 py-0.5 text-[11px] font-black text-[#221206]">
                    第 {currentStage}/3 波
                  </span>
                )}
                {isCleared && (
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#9bf2cf]/50 bg-[#5bd1a4]/22 px-2.5 py-0.5 text-[11px] font-extrabold text-[#9ff0d1]">
                    <GameIcon name="check" size={11} />
                    <span>已通关</span>
                  </span>
                )}
                {isLocked && (
                  <span
                    data-testid={`table-${config.tableNumber}-locked-badge`}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#d4a85c]/30 bg-black/35 px-2 py-0.5 text-[10px] font-extrabold text-[#ffd87a]"
                  >
                    <GameIcon name="lock" size={11} />
                    <span>通关第 {config.tableNumber - 1} 台解锁</span>
                  </span>
                )}
              </div>

              {/* Boss teaser on locked/cleared; full recessed deck briefing on active */}
              {isLocked || isCleared ? (
                <div
                  className={`mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold ${
                    isLocked
                      ? 'border-white/8 bg-black/30 text-[#e8d8be]/75'
                      : 'border-[#5bd1a4]/25 bg-black/25 text-[#c5f8e2]'
                  }`}
                >
                  <GameIcon name="crown" size={12} />
                  <span>终局 Boss：{config.bossName} · 首通赠</span>
                  <GameIcon name={resolveGameIconName(config.bossBabyIcon, 'sparkle')} size={12} />
                  <span>{config.bossBabyName}</span>
                </div>
              ) : (
                <div className="cabinet-well mt-2 flex flex-col gap-1 px-2.5 py-2 text-[11px] leading-snug font-semibold text-[#f5e7cf]">
                  <div className="flex items-start gap-1.5">
                    <GameIcon name="chevronUp" size={13} className="mt-0.5 text-[#7fe6bf]" />
                    <span>上层：{config.upperSummary}</span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <GameIcon name="chevronDown" size={13} className="mt-0.5 text-[#8fd4ff]" />
                    <span>下层：{config.lowerSummary}</span>
                  </div>
                  <div className="flex items-start gap-1.5 text-[#ffe5a3]">
                    <GameIcon name="crown" size={13} className="mt-0.5" />
                    <span className="inline-flex flex-wrap items-center gap-1">
                      <span>Boss：{config.bossName}（首通赠</span>
                      <GameIcon
                        name={resolveGameIconName(config.bossBabyIcon, 'sparkle')}
                        size={12}
                      />
                      <span>{config.bossBabyName}）</span>
                    </span>
                  </div>
                </div>
              )}

              {/* Wave 1->2->3 progress nodes on active table */}
              {isActive && currentStage && (
                <>
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    {tableStages.map((st) => {
                      const done = st.stage < currentStage;
                      const now = st.stage === currentStage;
                      return (
                        <div
                          key={st.stage}
                          className={`rounded-xl border px-1.5 py-1.5 text-center text-[10px] font-extrabold ${
                            done
                              ? 'border-[#5bd1a4]/65 bg-[#5bd1a4]/18 text-[#9ff0d1]'
                              : now
                                ? 'border-[#ffbe55] bg-[#ffbe55]/22 text-[#fff5e4] shadow-[0_0_10px_rgba(255,190,85,0.2)]'
                                : 'border-white/12 bg-black/30 text-[#e8d8be]/60'
                          }`}
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <GameIcon
                              name={done ? 'check' : resolveGameIconName(st.icon, 'target')}
                              size={11}
                            />
                            <span>第{st.stage}波</span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] font-bold opacity-90">
                            {st.shortGoal}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    data-testid={
                      config.tableNumber === 1
                        ? 'enter-table-1-btn'
                        : `enter-table-${config.tableNumber}-btn`
                    }
                    onClick={() => {
                      void audioEngine.unlock();
                      audioEngine.playCaptureHeart();
                      onEnterActiveTable();
                    }}
                    className="arcade-btn arcade-btn-emerald mt-2.5 inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 py-2.5 text-sm font-black tracking-wide"
                  >
                    <GameIcon name="play" size={15} />
                    <span>
                      {currentStage === 1
                        ? `进入${config.name}（3 波连续挑战）`
                        : `继续攻略 · 第 ${currentStage}/3 波`}
                    </span>
                  </button>
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
