import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { useModalEscape } from './uiUtils';

interface BattleGuideModalProps {
  visible: boolean;
  isFirstVisit: boolean;
  tableNumber?: 1 | 2 | 3;
  onClose: () => void;
}

interface GuideCard {
  readonly icon: string;
  readonly accent: string;
  readonly title: string;
  readonly body: string;
}

function getGuideCards(tableNumber: 1 | 2 | 3): readonly GuideCard[] {
  const tableSpec =
    tableNumber === 2
      ? {
          bossName: '棱镜水母王',
          railDesc: '冰蓝上行轨',
          mechanics: '折射棱镜激光、顶部 3 💎 破防、3 火盆触发 10s「冰棱附魔」冻结敌怪。',
        }
      : tableNumber === 3
        ? {
            bossName: '星冠幼龙王',
            railDesc: '紫金上行轨',
            mechanics: '星界引力井甩射、顶部 3 ✦ 破防、3 火盆触发 10s「星陨附魔」强化暴击。',
          }
        : {
            bossName: '呆萌大菇王',
            railDesc: '绿色上行轨',
            mechanics: '孢子喷口托举上轨、顶部 3 ★ 破防、3 火盆触发 10s「毒火附魔」溅射敌怪。',
          };

  return [
    {
      icon: '🎯',
      accent: 'bg-[#5bd1a4]/25 border-[#5bd1a4]/60',
      title: `第 ${tableNumber} 台 3 阶段通关`,
      body: `阶段1 清 4 怪 → 阶段2 精英+宝箱 → 阶段3 击败上层「${tableSpec.bossName}」。过关自动休整选遗物。`,
    },
    {
      icon: '⬆️',
      accent: 'bg-[#6ec8ff]/22 border-[#6ec8ff]/55',
      title: '双层舞台 · 上层跌落不扣血',
      body: `上下层挡板联动，上层漏球安全落回下层不扣心；射入左右${tableSpec.railDesc}即可重返上层并破防。`,
    },
    {
      icon: '👑',
      accent: 'bg-[#ffbe55]/25 border-[#ffbe55]/60',
      title: '1 队长放必杀 · 2 助战自动触发',
      body: '底栏居中「队长必杀」满能轻点爆发并打断敌怪红圈；助战被动全程自动触发，底栏两侧可直控挡板。',
    },
    {
      icon: '✨',
      accent: 'bg-[#6ec8ff]/22 border-[#6ec8ff]/55',
      title: '本台机关 · 附魔、宝箱与陷阱反制',
      body: `${tableSpec.mechanics} 踩灭诅咒阵反噬敌怪，撞碎 3 锁宝箱获幽灵副球或祝福。`,
    },
    {
      icon: '❤️',
      accent: 'bg-[#ff7eb6]/22 border-[#ff7eb6]/60',
      title: '生命与捕获规则',
      body: '单球下层漏底或同层敌怪红圈蓄满会扣心；上层怪冒粉色 💖 时撞击捕获环即可收服！',
    },
  ];
}

export function BattleGuideModal({
  visible,
  isFirstVisit,
  tableNumber = 1,
  onClose,
}: BattleGuideModalProps) {
  useModalEscape(onClose, visible);

  if (!visible) return null;

  const cards = getGuideCards(tableNumber);
  const topIcon = tableNumber === 2 ? '💎' : tableNumber === 3 ? '✦' : '★';

  const handleClose = () => {
    void audioEngine.unlock();
    audioEngine.playFlipperClick();
    onClose();
  };

  return (
    <div
      data-testid="battle-guide-modal"
      role="dialog"
      aria-modal="true"
      aria-label="战斗玩法引导"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="modal-backdrop fixed inset-0 z-[45] flex items-center justify-center bg-black/75 backdrop-blur-xs"
    >
      <div className="sticker-card flex max-h-[88dvh] w-full max-w-[368px] flex-col overflow-hidden p-3 text-left">
        <div className="flex shrink-0 items-start justify-between gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-extrabold text-[#462c49]">
              📖 {isFirstVisit ? zhCN.m25b.guideFirstTitle : zhCN.m25b.guideRefTitle}
            </h2>
            <p className="mt-0.5 text-[11px] font-bold text-[#5a385e]/80">
              {zhCN.m25b.guideSubtitle}
            </p>
          </div>
          <button
            type="button"
            data-testid="battle-guide-skip-btn"
            onClick={handleClose}
            className="sticker-btn min-h-[34px] shrink-0 whitespace-nowrap bg-[#f7ebd4] px-2.5 py-1 text-xs font-extrabold text-[#462c49]"
          >
            {isFirstVisit ? '跳过' : '关闭'}
          </button>
        </div>

        <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5 pb-1">
          {cards.map((card) => (
            <div key={card.title} className={`rounded-xl border-2 px-2.5 py-1.5 ${card.accent}`}>
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#462c49]">
                <span className="text-sm leading-none">{card.icon}</span>
                <span>{card.title}</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug font-semibold text-[#462c49]/90">
                {card.body}
              </p>
            </div>
          ))}

          <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-[#f7ebd4] px-2 py-1.5 text-[10px] font-extrabold text-[#462c49]">
            <span>❤️ 爱心生命</span>
            <span>·</span>
            <span>💖 捕获</span>
            <span>·</span>
            <span>🎯/👑 目标</span>
            <span>·</span>
            <span>{topIcon} 顶部通道</span>
            <span>·</span>
            <span>⭐ Rank双球</span>
            <span>·</span>
            <span>🔥 营地回血</span>
          </div>
        </div>

        <button
          type="button"
          data-testid="battle-guide-close-btn"
          onClick={handleClose}
          className="sticker-btn mt-2.5 min-h-[42px] w-full shrink-0 bg-[#5bd1a4] py-2.5 text-sm font-extrabold text-[#1d3a2f]"
        >
          {isFirstVisit ? zhCN.m25b.guideStartBtn : zhCN.m25b.guideResumeBtn}
        </button>
      </div>
    </div>
  );
}
