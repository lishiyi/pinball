import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';

interface BattleGuideModalProps {
  visible: boolean;
  isFirstVisit: boolean;
  onClose: () => void;
}

const GUIDE_CARDS = [
  {
    icon: '🎯',
    accent: 'bg-[#5bd1a4]/25 border-[#5bd1a4]/60',
    title: '怎么赢 · 3 阶段大台',
    body: '跟随顶栏进度推进：阶段1 清空 4 怪 → 阶段2 精英+护卫+宝箱 → 阶段3 击败上层呆萌大菇王即通关！阶段达成自动休整（遗物 + 营地补给）。',
  },
  {
    icon: '⬆️',
    accent: 'bg-[#6ec8ff]/22 border-[#6ec8ff]/55',
    title: '双层舞台 · 跌回下层不扣血',
    body: '上层秘境与下层防线各有一对挡板（左右同侧联动）。上层漏球会安全跌回下层且 0 扣血；从下层射进左右绿色轨道可重返上层并触发破防电弧！',
  },
  {
    icon: '✨',
    accent: 'bg-[#ffbe55]/25 border-[#ffbe55]/60',
    title: '台面机关 · 全是正收益',
    body: '蘑菇充能、顶部 3 ★ 全亮充能+破防、左侧 3 靶牌全破点亮外道救球柱、下层 🔥 暖心营地洞每阶段首次滚入即时回 +12 HP 与能量。',
  },
  {
    icon: '🛡️',
    accent: 'bg-[#ff7eb6]/22 border-[#ff7eb6]/60',
    title: '扣血来源 & 💖 怎么抓宠',
    body: '仅两件事扣血：① 单球下层漏底 (-8 HP)；② 敌怪红圈蓄力转满出手（撞击可击退蓄力，最后 30% 红圈危险窗撞击/轨道电弧/放技能直接打断破防）。上层怪残血或破防冒粉色 💖 时，撞击上层发光粉色捕获环即可收服！',
  },
] as const;

export function BattleGuideModal({ visible, isFirstVisit, onClose }: BattleGuideModalProps) {
  if (!visible) return null;

  const handleClose = () => {
    void audioEngine.unlock();
    audioEngine.playFlipperClick();
    onClose();
  };

  return (
    <div
      data-testid="battle-guide-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-3 py-4"
    >
      <div className="sticker-card touch-scroll flex max-h-full w-full max-w-[348px] flex-col overflow-y-auto p-3.5 text-left">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#462c49]">
              📖 {isFirstVisit ? zhCN.m25b.guideFirstTitle : zhCN.m25b.guideRefTitle}
            </h2>
            <p className="mt-0.5 text-[10px] font-bold text-[#5a385e]/80">
              {zhCN.m25b.guideSubtitle}
            </p>
          </div>
          <button
            type="button"
            data-testid="battle-guide-skip-btn"
            onClick={handleClose}
            className="shrink-0 rounded-lg bg-[#462c49]/10 px-2 py-1 text-[10px] font-extrabold text-[#462c49]"
          >
            {isFirstVisit ? '跳过' : '关闭'}
          </button>
        </div>

        <div className="mt-2.5 flex flex-col gap-2">
          {GUIDE_CARDS.map((card) => (
            <div key={card.title} className={`rounded-xl border-2 px-2.5 py-2 ${card.accent}`}>
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#462c49]">
                <span className="text-base leading-none">{card.icon}</span>
                <span>{card.title}</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug font-semibold text-[#462c49]/90">
                {card.body}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-[#f7ebd4] px-2 py-1.5 text-[10px] font-extrabold text-[#462c49]">
          <span>🛡️ 血量</span>
          <span>·</span>
          <span>💖 捕获</span>
          <span>·</span>
          <span>🎯/👑 目标</span>
          <span>·</span>
          <span>★ 顶部通道</span>
          <span>·</span>
          <span>⚡ 技能</span>
          <span>·</span>
          <span>🔥 营地回血</span>
        </div>

        <button
          type="button"
          data-testid="battle-guide-close-btn"
          onClick={handleClose}
          className="sticker-btn mt-3 w-full bg-[#5bd1a4] py-2.5 text-sm font-extrabold text-[#1d3a2f]"
        >
          {isFirstVisit ? zhCN.m25b.guideStartBtn : zhCN.m25b.guideResumeBtn}
        </button>
      </div>
    </div>
  );
}
