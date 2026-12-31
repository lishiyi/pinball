import { CAMP_UPGRADES, type CampUpgradeId, getCampUpgradeCost } from '../../data/campUpgrades';
import type { SaveData } from '../../game/saveMigrations';
import { audioEngine } from '../../platform/audio';
import { GameIcon, resolveGameIconName } from '../GameIcon';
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
      className="modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/78 backdrop-blur-xs"
    >
      <div className="cabinet-modal flex max-h-[88dvh] w-full max-w-[396px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 pb-2.5">
          <div className="min-w-0 flex-1">
            <h2 className="inline-flex items-center gap-1.5 truncate text-base font-black text-[#ffe5a3]">
              <GameIcon name="camp" size={17} />
              <span>营地永久设施</span>
            </h2>
            <p className="text-[11px] leading-snug font-bold text-[#e8d8be]/75">
              永久强化后续每局探险（上限 Lv.5）
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span
              data-testid="camp-star-coins"
              className="score-counter shrink-0 whitespace-nowrap px-2.5 py-1 text-xs font-extrabold text-[#ffe394]"
            >
              <GameIcon name="starCoin" size={13} />
              <span>{starCoins}</span>
            </span>
            <button
              type="button"
              data-testid="camp-close-btn"
              onClick={() => {
                audioEngine.playFlipperClick();
                onClose();
              }}
              className="arcade-btn arcade-btn-plum min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-extrabold"
            >
              关闭
            </button>
          </div>
        </div>

        {save.activeRun && (
          <div className="mb-2 flex shrink-0 items-center gap-1.5 rounded-xl border border-[#6ec8ff]/35 bg-[#6ec8ff]/12 px-2.5 py-1.5 text-[11px] font-bold text-[#bfe8ff]">
            <GameIcon name="info" size={13} />
            <span>当前有进行中的探险，营地设施升级将在下次新探险生效</span>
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
                className="cabinet-well p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#d4a85c]/45 bg-gradient-to-b from-[#382449] to-[#21142d]">
                      <GameIcon name={resolveGameIconName(cfg.icon, 'camp')} size={22} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-[#fff5e4]">{cfg.name}</span>
                        <span className="shrink-0 rounded-full border border-[#ffbe55]/40 bg-[#ffbe55]/18 px-1.5 py-0.5 text-[10px] font-extrabold text-[#ffe394] tabular-nums">
                          Lv.{lv}/{cfg.maxLevel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-bold text-[#7fe6bf]">
                        当前：{cfg.describeLevel(lv)}
                      </p>
                      {!maxed && (
                        <p className="text-[10px] font-semibold text-[#e8d8be]/75">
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
                    className={`arcade-btn inline-flex min-h-[38px] min-w-[74px] shrink-0 items-center justify-center gap-1 whitespace-nowrap px-2.5 py-1.5 text-xs font-black ${
                      maxed
                        ? 'border-[#5bd1a4]/45 bg-[#5bd1a4]/20 text-[#9ff0d1] shadow-none'
                        : affordable
                          ? 'arcade-btn-brass'
                          : 'arcade-btn-plum opacity-50'
                    }`}
                  >
                    {maxed ? (
                      '已满级'
                    ) : (
                      <>
                        <GameIcon name="starCoin" size={12} />
                        <span>{cost}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* 5-step illuminated LED progress gauge */}
                <div className="mt-2 grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((step) => (
                    <div
                      key={step}
                      className={`h-2 rounded-full ${
                        step <= lv
                          ? 'bg-gradient-to-r from-[#3dc494] to-[#6ff0be] shadow-[0_0_6px_rgba(91,209,164,0.45)]'
                          : 'bg-white/10'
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
