import { ELEMENT_META, getCreature } from '../data/creatures';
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
}

export function HomeView({
  save,
  standalone,
  onContinueRun,
  onStartNewRun,
  onUpdateSquad,
}: HomeViewProps) {
  const { meta, activeRun } = save;
  const squad = meta.squad;

  const toggleInSquad = (creatureId: string) => {
    void audioEngine.unlock();
    audioEngine.playFlipperClick();
    if (squad.includes(creatureId)) {
      if (squad.length <= 1) return;
      onUpdateSquad(squad.filter((id) => id !== creatureId));
      return;
    }
    if (squad.length < 3) {
      onUpdateSquad([...squad, creatureId]);
    } else {
      onUpdateSquad([squad[0]!, squad[1]!, creatureId]);
    }
  };

  const promoteLeader = (creatureId: string) => {
    void audioEngine.unlock();
    audioEngine.playCoinChime();
    const rest = squad.filter((id) => id !== creatureId);
    onUpdateSquad([creatureId, ...rest]);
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
              荧光蘑菇林窟 · 360×1280 双层弹珠大台
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="rounded-full bg-[#ffbe55]/35 px-2.5 py-0.5 text-xs font-extrabold text-[#462c49]">
              ⭐ {meta.starCoins} 星币
            </span>
            {meta.firstClearFloors.includes(1) && (
              <span className="rounded-full bg-[#5bd1a4]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#225c44]">
                🏆 {zhCN.m2.homeClearedBadge}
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
                onContinueRun();
              }}
              className="sticker-btn flex w-full items-center justify-between bg-[#5bd1a4] px-3.5 py-2.5 text-left text-[#1d3a2f]"
            >
              <div>
                <div className="text-sm font-extrabold">▶ {zhCN.m2.homeContinue}</div>
                <div className="text-[10px] font-bold opacity-85">
                  第 {activeRun.tableNumber} 台 · 阶段 {activeRun.stage}/3 · 🛡️ {activeRun.hp}/
                  {activeRun.maxHp} · 已通 {activeRun.stagesCleared} 阶段 · 遗物{' '}
                  {activeRun.relicIds.length}
                </div>
              </div>
              <span className="text-base font-extrabold">→</span>
            </button>
          )}

          <button
            type="button"
            data-testid="home-new-run-btn"
            onClick={() => {
              void audioEngine.unlock();
              audioEngine.playCaptureHeart();
              onStartNewRun();
            }}
            className="sticker-btn w-full bg-[#ffbe55] py-2.5 text-sm font-extrabold text-[#23152a]"
          >
            ⚔️ {zhCN.m2.homeNewRun}
          </button>
        </div>
      </section>

      {/* Active Squad (1-3 slots) */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-[#462c49]">{zhCN.m2.homeSquadTitle}</h3>
          <span className="text-[10px] font-bold text-[#5a385e]">已编成 {squad.length}/3</span>
        </div>
        <p className="mt-0.5 text-[10px] text-[#5a385e]/80">{zhCN.m2.homeSquadHint}</p>

        <div className="mt-2 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((slotIdx) => {
            const id = squad[slotIdx];
            if (!id) {
              return (
                <div
                  key={slotIdx}
                  className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#5a385e]/35 bg-[#f7ebd4]/55 px-2 py-3 text-center"
                >
                  <span className="text-base opacity-45">＋</span>
                  <span className="mt-0.5 text-[10px] font-bold text-[#5a385e]/60">
                    {zhCN.m2.homeEmptySlot}
                  </span>
                </div>
              );
            }
            const c = getCreature(id);
            const elem = ELEMENT_META[c.element];
            return (
              <button
                key={id}
                type="button"
                onClick={() => promoteLeader(id)}
                className="flex flex-col items-center rounded-xl border-2 border-[#462c49] bg-[#f7ebd4] p-2 text-center"
              >
                <span className="mb-1 rounded-full bg-[#462c49] px-1.5 py-0.5 text-[9px] font-extrabold text-[#ffbe55]">
                  {slotIdx === 0 ? '★ 队长' : `队员 ${slotIdx + 1}`}
                </span>
                <CreatureBadge creatureId={id} size={40} />
                <span className="mt-1 truncate text-[11px] font-extrabold text-[#462c49]">
                  {elem.icon} {c.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Unlocked Pokedex & Candies */}
      <section className="sticker-card p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-[#462c49]">
            📖 {zhCN.m2.homeCollectionTitle}（{meta.unlockedCreatures.length}）
          </h3>
          <span className="text-[10px] font-bold text-[#5a385e]">点击切换上阵</span>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {meta.unlockedCreatures.map((id) => {
            const c = getCreature(id);
            const inSquad = squad.includes(id);
            const candyCount = meta.candies[id] ?? 0;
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
                <span className="mt-0.5 truncate text-[10px] font-extrabold text-[#462c49]">
                  {c.name}
                </span>
                <span className="text-[9px] font-bold text-[#5a385e]/80">
                  {inSquad ? '已上阵' : '点击上阵'}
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
