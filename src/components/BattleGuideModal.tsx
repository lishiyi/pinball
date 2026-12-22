import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';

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
          topIcon: '💎',
          mechanics:
            '上层棱镜反射器与旋转棱镜激光塔折射贯穿射线（可隔空点亮立靶）、顶部 3 💎 全亮充能+破防、中心水晶阵满 3 次发射射线、右靶牌点亮 10s 晶石护柱；点亮 3 盏火盆可触发 10s「冰棱附魔」冻结敌怪蓄力并折射冰束。',
        }
      : tableNumber === 3
        ? {
            bossName: '星冠幼龙王',
            railDesc: '紫金上行轨',
            topIcon: '✦',
            mechanics:
              '上层星界引力井以弧线加速甩射并防吸死、旋转星轮与双符文门 ◈ 共鸣爆发、顶部 3 ✦ 全亮充能+破防、中心星光涡流满 2 次瞬移回上层；点亮 3 盏火盆可触发 10s「星陨附魔」扩大攻敌判定并强化破防/暴击。',
          }
        : {
            bossName: '呆萌大菇王',
            railDesc: '绿色上行轨',
            topIcon: '★',
            mechanics:
              '下层间歇孢子喷口定时托举弹珠重返上行轨、顶部 3 ★ 全亮充能+破防、中心菌丝阵满 3 次发射孢子光束、左右靶牌点亮救球柱与 8s 护球中柱；点亮 3 盏火盆可触发 10s「毒火附魔」命中敌怪触发同层溅射。',
          };

  return [
    {
      icon: '🎯',
      accent: 'bg-[#5bd1a4]/25 border-[#5bd1a4]/60',
      title: `怎么赢 · 第 ${tableNumber} 台 3 阶段`,
      body: `跟随顶栏进度推进：阶段1 清空 4 怪 → 阶段2 精英+护卫+宝箱 → 阶段3 击败上层「${tableSpec.bossName}」即通关！阶段达成自动休整（遗物 + 营地补给）。`,
    },
    {
      icon: '⬆️',
      accent: 'bg-[#6ec8ff]/22 border-[#6ec8ff]/55',
      title: '双层舞台 · 跌回下层不扣血',
      body: `上层秘境与下层防线各有一对挡板（左右同侧联动）。上层漏球会安全跌回下层且 0 扣血；从下层射进左右${tableSpec.railDesc}可重返上层并触发破防电弧！`,
    },
    {
      icon: '👑',
      accent: 'bg-[#ffbe55]/25 border-[#ffbe55]/60',
      title: '1 位队长放必杀 · 2 位助战自动被动',
      body: '全场能量集中充入底栏居中的「1号位队长必杀」，蓄满轻点即可爆发并打断敌怪危险红圈！两侧「2/3号位助战」无需手动操作，连击追弹、破防重击、机关共鸣、充能加速、暖心续航与星运加成全程自动触发；底栏两侧空白与助战徽章区均可直接点击控左右挡板。',
    },
    {
      icon: '✨',
      accent: 'bg-[#6ec8ff]/22 border-[#6ec8ff]/55',
      title: '地牢机关 · 附魔、宝箱与陷阱反制',
      body: `${tableSpec.mechanics} 滚过上下层压力板可齐射同层敌怪；精英/Boss 蓄力过半会投下诅咒阵，主动滚过可踩灭反噬敌怪并回能！每阶段还会刷出 3 锁封印宝箱，撞碎随机触发幽灵副球（漏底不扣血）、秘宝星屑或圣泉祝福。`,
    },
    {
      icon: '❤️',
      accent: 'bg-[#ff7eb6]/22 border-[#ff7eb6]/60',
      title: '爱心生命 & 同层蓄力规则',
      body: '顶部爱心代表小队生命，仅两件事扣心：① 单球下层漏底 (-1❤，暖心助战首次可减免 0.5❤)；② 与弹珠同一层的敌怪红圈蓄满出手 (-0.5–1.5❤)。只有与弹珠同一层的怪物会蓄力攻击，球落回下层时上层怪会暂停蓄力；撞击/轨道电弧/队长必杀可直接打断最后 30% 红圈破防。上层怪冒粉色 💖 时撞击捕获环即可收服！',
    },
  ];
}

export function BattleGuideModal({
  visible,
  isFirstVisit,
  tableNumber = 1,
  onClose,
}: BattleGuideModalProps) {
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
          {cards.map((card) => (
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
