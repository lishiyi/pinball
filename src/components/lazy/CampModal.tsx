import { CAMP_UPGRADES, type CampUpgradeId, getCampUpgradeCost } from '../../data/campUpgrades';
import type { SaveData } from '../../game/saveMigrations';
import { audioEngine } from '../../platform/audio';
import { useModalEscape } from '../uiUtils';

export interface CampModalProps {
  save: SaveData;
  onUpgradeCamp: (facilityId: CampUpgradeId) => void;
  onClose: () => void;
}

export default function CampModal({ save, onUpgradeCamp, onClose }: CampModalProps) {
  useModalEscape(onClose);
  const { starCoins, campLevels } = save.meta;

  return (
    <div
      data-testid="camp-modal"
      role="dialog"
      aria-modal="true"
      aria-label="营地永久设施"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          audioEngine.playFlipperClick();
          onClose();
        }
      }}
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/72 backdrop-blur-xs"
    >
      <div className="sticker-card flex max-h-[88dvh] w-full max-w-[390px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-extrabold text-[#462c49]">🏕️ 营地永久设施</h2>
            <p className="text-[11px] leading-snug font-bold text-[#5a385e]/85">
              永久强化后续每局探险（上限 Lv.5）
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span
              data-testid="camp-star-coins"
              className="shrink-0 whitespace-nowrap rounded-full bg-[#ffbe55]/50 px-2.5 py-1 text-xs font-extrabold text-[#462c49]"
            >
              ⭐ {starCoins}
            </span>
            <button
              type="button"
              data-testid="camp-close-btn"
              onClick={() => {
                audioEngine.playFlipperClick();
                onClose();
              }}
              className="sticker-btn min-h-[36px] shrink-0 whitespace-nowrap bg-[#f7ebd4] px-3 py-1.5 text-xs font-extrabold text-[#462c49]"
            >
              关闭
            </button>
          </div>
        </div>

        {save.activeRun && (
          <div className="mb-2 shrink-0 rounded-lg bg-[#6ec8ff]/20 px-2.5 py-1.5 text-[11px] font-bold text-[#2b4d6e]">
            💡 当前有进行中的探险，营地设施升级将在下次新探险生效
          </div>
        )}

        {/* 5 Permanent Camp Facility Cards */}
        <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5 pb-1">
          {CAMP_UPGRADES.map((cfg) => {
            const lv = campLevels[cfg.id];
            const cost = getCampUpgradeCost(cfg.id, lv);
            const maxed = cost === null;
            const affordable = cost !== null && starCoins >= cost;

            return (
              <div
                key={cfg.id}
                data-testid={`camp-facility-${cfg.id}`}
                className="rounded-2xl border-2 border-[#462c49]/20 bg-[#fff8ec] p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f7ebd4] text-xl">
                      {cfg.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-[#462c49]">{cfg.name}</span>
                        <span className="shrink-0 rounded-full bg-[#462c49] px-1.5 py-0.5 text-[10px] font-extrabold text-[#ffbe55]">
                          Lv.{lv}/{cfg.maxLevel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-bold text-[#215942]">
                        当前：{cfg.describeLevel(lv)}
                      </p>
                      {!maxed && (
                        <p className="text-[10px] font-semibold text-[#5a385e]/85">
                          下级：{cfg.describeLevel(lv + 1)}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid={`camp-upgrade-${cfg.id}`}
                    disabled={maxed || !affordable}
                    onClick={() => {
                      void audioEngine.unlock();
                      audioEngine.playCoinChime();
                      onUpgradeCamp(cfg.id);
                    }}
                    className={`sticker-btn min-h-[38px] min-w-[68px] shrink-0 whitespace-nowrap px-2.5 py-1.5 text-xs font-extrabold ${
                      maxed
                        ? 'bg-[#5bd1a4]/35 text-[#1d543e]'
                        : affordable
                          ? 'bg-[#ffbe55] text-[#23152a]'
                          : 'bg-[#dfd2be] text-[#462c49]/80'
                    }`}
                  >
                    {maxed ? '已满级' : `⭐ ${cost}`}
                  </button>
                </div>

                {/* 5-step progress pips */}
                <div className="mt-2 grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((step) => (
                    <div
                      key={step}
                      className={`h-2 rounded-full ${
                        step <= lv ? 'bg-[#3db88b]' : 'bg-[#462c49]/22'
                      }`}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
