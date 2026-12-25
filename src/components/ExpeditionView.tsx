import { getCreature } from '../data/creatures';
import { getRelic } from '../data/relics';
import { buildExpeditionItinerary, getTableStages } from '../game/expeditionPlan';
import type { ActiveRunState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';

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
      {/* Header Banner */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/15 bg-[#3b2747] px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-extrabold text-[#fff8ec]">
            🗺️ {zhCN.m25b.expeditionTitle}
          </h2>
          <p className="text-[11px] font-semibold text-[#f7ebd4]/80">
            {zhCN.m25b.expeditionSubtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onReturnHome}
          className="sticker-btn min-h-[34px] shrink-0 whitespace-nowrap bg-[#fff8ec] px-3 py-1 text-xs font-extrabold text-[#462c49]"
        >
          回营地
        </button>
      </div>

      {/* Squad & Relics Strip (wraps gracefully when 4+ relics are collected) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#24182c] px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {run.squad.map((id, idx) => (
            <div
              key={id}
              className="flex items-center gap-1 rounded-full bg-[#3b2747] py-0.5 pr-2 pl-1"
            >
              <CreatureBadge creatureId={id} size={22} />
              <span className="text-[11px] font-bold text-[#fff8ec]">
                {idx === 0 ? '👑' : '✨'}
                {getCreature(id).name}
                <span className="ml-0.5 text-[#ffbe55]">Lv{run.skillLevels[id] ?? 1}</span>
              </span>
            </div>
          ))}
        </div>
        {run.relicIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {run.relicIds.map((rid) => {
              const r = getRelic(rid);
              return (
                <span
                  key={rid}
                  title={r?.name}
                  className="rounded-md bg-[#3b2747] px-1.5 py-0.5 text-xs"
                >
                  {r?.icon ?? '✨'}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* 3-Table Grand Expedition Cards */}
      <div className="flex flex-col gap-2 pb-2">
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
              className={`rounded-2xl border-2 transition-all ${
                isActive
                  ? 'border-[#ffbe55] bg-[#fff8ec] p-3 text-[#462c49] shadow-[0_4px_0_#462c49]'
                  : isCleared
                    ? 'border-[#5bd1a4] bg-[#eefaf3] p-2.5 text-[#215942]'
                    : 'border-white/15 bg-[#2a1c36]/90 p-2.5 text-[#f7ebd4]/85'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-lg leading-none">{config.icon}</span>
                    <h3 className="truncate text-sm font-extrabold">
                      第 {config.tableNumber} 台 · {config.name}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold opacity-80">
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
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-[#ffbe55] px-2.5 py-0.5 text-[11px] font-extrabold text-[#23152a]">
                    第 {currentStage}/3 波
                  </span>
                )}
                {isCleared && (
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-[#5bd1a4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1d3a2f]">
                    ✅ 已通关
                  </span>
                )}
                {isLocked && (
                  <span
                    data-testid={`table-${config.tableNumber}-locked-badge`}
                    className="shrink-0 whitespace-nowrap rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-extrabold text-[#ffbe55]"
                  >
                    🔒 通关第 {config.tableNumber - 1} 台解锁
                  </span>
                )}
              </div>

              {/* Compact boss teaser on locked/cleared tables; full deck highlights on active table */}
              {isLocked || isCleared ? (
                <div
                  className={`mt-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${
                    isLocked ? 'bg-black/25 text-[#f7ebd4]/80' : 'bg-[#5bd1a4]/15 text-[#1d543e]'
                  }`}
                >
                  👑 终局 Boss：{config.bossName} · 首通赠 {config.bossBabyIcon}{' '}
                  {config.bossBabyName}
                </div>
              ) : (
                <div className="mt-2 flex flex-col gap-1 rounded-xl bg-[#f7ebd4] px-2.5 py-1.5 text-[11px] leading-snug font-semibold text-[#462c49]/90">
                  <div>⬆️ 上层：{config.upperSummary}</div>
                  <div>⬇️ 下层：{config.lowerSummary}</div>
                  <div>
                    👑 Boss：{config.bossName}（首通赠 {config.bossBabyIcon} {config.bossBabyName}）
                  </div>
                </div>
              )}

              {/* Wave 1->2->3 continuous chain pills on active table */}
              {isActive && currentStage && (
                <>
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    {tableStages.map((st) => {
                      const done = st.stage < currentStage;
                      const now = st.stage === currentStage;
                      return (
                        <div
                          key={st.stage}
                          className={`rounded-lg border px-1.5 py-1.5 text-center text-[10px] font-extrabold ${
                            done
                              ? 'border-[#5bd1a4] bg-[#5bd1a4]/25 text-[#1d543e]'
                              : now
                                ? 'border-[#ff7b6b] bg-[#ffbe55]/35 text-[#462c49]'
                                : 'border-[#462c49]/15 bg-white/60 text-[#462c49]/65'
                          }`}
                        >
                          <div>
                            {done ? '✅' : st.icon} 第{st.stage}波
                          </div>
                          <div className="mt-0.5 truncate text-[10px] font-bold">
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
                    className="sticker-btn mt-2.5 min-h-[44px] w-full bg-[#5bd1a4] py-2.5 text-sm font-extrabold text-[#1d3a2f]"
                  >
                    ▶{' '}
                    {currentStage === 1
                      ? `进入${config.name}（3 波连续挑战）`
                      : `继续攻略 · 第 ${currentStage}/3 波`}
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
