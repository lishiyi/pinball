import { getExpeditionTable, type TableNumber } from '../data/biomes';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { GameIcon, type GameIconName } from './GameIcon';
import { useModalEscape } from './uiUtils';

interface BattleGuideModalProps {
  visible: boolean;
  isFirstVisit: boolean;
  tableNumber?: TableNumber;
  onClose: () => void;
}

interface GuideCard {
  readonly icon: GameIconName;
  readonly accent: string;
  readonly title: string;
  readonly body: string;
}

function getTableChannelLabel(tableNumber: TableNumber): { label: string; icon: GameIconName } {
  if (tableNumber === 2) return { label: '晶石', icon: 'crystal' };
  if (tableNumber === 3) return { label: '星纹', icon: 'star' };
  if (tableNumber === 4) return { label: '焰纹', icon: 'fire' };
  if (tableNumber === 5) return { label: '钟纹', icon: 'clocktower' };
  return { label: '星灯', icon: 'star' };
}

function getFirstVisitCards(tableNumber: TableNumber): readonly GuideCard[] {
  const ch = getTableChannelLabel(tableNumber);
  return [
    {
      icon: 'rocket',
      accent: 'border-[#ffbe55]/55 bg-[#ffbe55]/10',
      title: '发球：按住蓄力或轻点发射',
      body: `按住右侧发球槽蓄力松手（或轻点）即可发射弹珠；发球前可按挡板切换顶部高亮「${ch.label}」通道灯，开球直入触发精准发球奖励。`,
    },
    {
      icon: 'joystick',
      accent: 'border-[#5bd1a4]/55 bg-[#5bd1a4]/10',
      title: '挡板：点左右半屏上下联动',
      body: '点击左/右半屏同步挥动上下层挡板（单手模式点全屏）；上层跌落不扣心，其余机关首次碰到时会自动弹短提示。',
    },
  ];
}

function getReferenceCards(tableNumber: TableNumber): readonly GuideCard[] {
  const tableCfg = getExpeditionTable(tableNumber);
  const tableSpec =
    tableNumber === 2
      ? {
          bossName: tableCfg.bossName,
          railDesc: '冰蓝上行轨',
          mechanics:
            '晶石共振棱柱释放环形共振波与弧线晶石飞片、顶部 3 棱镜破防、3 火盆触发 10s「冰棱附魔」冻结敌怪。',
        }
      : tableNumber === 3
        ? {
            bossName: tableCfg.bossName,
            railDesc: '紫金上行轨',
            mechanics: '星界引力井甩射、顶部 3 星纹破防、3 火盆触发 10s「星陨附魔」强化暴击。',
          }
        : tableNumber === 4
          ? {
              bossName: tableCfg.bossName,
              railDesc: '炽橙锻铁上行轨',
              mechanics:
                '上层淬火铁砧 3 击震荡上层并赋「余温锻打」、下层熔炉风箱鼓风助推、9s 炙铁护柱反击下层敌怪、3 火盆触发 10s「熔核重锤」易伤溅射。',
            }
          : tableNumber === 5
            ? {
                bossName: tableCfg.bossName,
                railDesc: '单屏哥特钟楼',
                mechanics:
                  '顶部 3 钟纹通道全亮削 Boss 红条并奖星币，双翼风车连刷充能；左壁处刑弩炮全 3 阶段常驻（1.8s 自动发、10s 冷却），右暗坑蓄力射 2 枚钟刃弹并斜弹入中场；三联钟铃撞柱 5 撞（P3 降至 4 撞）迸发 120u 银紫共振波；左 3 降靶全沉触发 9s 护柱 + 救球 + 10s 幽灵副球，右 3 立靶全亮触发 8s「刹那凝滞」，中下压力板发钟波防死落。',
              }
            : {
                bossName: tableCfg.bossName,
                railDesc: '绿色上行轨',
                mechanics:
                  '孢子喷口托举上轨、顶部 3 星灯破防、3 火盆触发 10s「毒火附魔」溅射同层敌怪。',
              };

  if (tableNumber === 5) {
    return [
      {
        icon: 'clocktower',
        accent: 'border-[#a879e6]/65 bg-[#a879e6]/14',
        title: '单屏钟楼 · 三段独立长血条',
        body: `单屏全景直面「${tableSpec.bossName}」三段满格长血条（打爆一条再灌满下一条，溢出不跨条）：I·铜钟封印（先碎双盾塔破甲 10s）→ II·齿轮暴走（双暗影齿轮涡流 + 诅咒阵 + 暗影卫）→ III·午夜破晓（绯红钟摆 + 4 撞狂暴撞柱 + 1.5心 重击 + 钟芯贯穿口）。`,
      },
      {
        icon: 'bolt',
        accent: 'border-[#ff5c72]/60 bg-[#ff5c72]/12',
        title: '三阶段高潮 · 永久实体双球（上限 3 球）',
        body: '三阶段打断 Boss 蓄力红条或绕背贯穿「钟芯贯穿口」（高额直撞暴击）时，若场上不足 2 颗实体主球将释放第 2 颗永久共存实体主球（无倒计时、漏掉 1 颗不扣心）；全场最多同屏 3 球（2 实球 + 1 幽灵副球），满球溢出转星币与直撞增伤。',
      },
      {
        icon: 'sparkle',
        accent: 'border-[#d6b26e]/60 bg-[#d6b26e]/12',
        title: '高密度中场机关 · 魔盒与残核',
        body: `${tableSpec.mechanics} 战斗中约每 26s 生成 3 锁发条魔盒，破封奖星币、直撞增伤与残核撞柱！`,
      },
      {
        icon: 'crown',
        accent: 'border-[#ffbe55]/60 bg-[#ffbe55]/12',
        title: '手动必杀与战败保底',
        body: '队长必杀单屏全员生效（对 Boss 红条最多削韧 55%，需配合弩炮或弹珠补刀破招）；台 5 战败保留常规 4 台通关成果，击败真首领解锁真结局与 +50% 赏金！',
      },
    ];
  }

  return [
    {
      icon: 'target',
      accent:
        tableNumber === 4
          ? 'border-[#ff8c2e]/60 bg-[#ff8c2e]/12'
          : 'border-[#5bd1a4]/55 bg-[#5bd1a4]/12',
      title: `第 ${tableNumber} 台 · 3 波连续作战`,
      body: `第 1 波小怪 → 第 2 波精英 → 第 3 波「${tableSpec.bossName}」无缝衔接；每清一波回 1心 并自动存档，整台通关后进跨台营地整备。发球前可按挡板切换顶部高亮通道灯，开球直入触发精准发球奖励。`,
    },
    {
      icon: 'chevronUp',
      accent: 'border-[#6ec8ff]/55 bg-[#6ec8ff]/12',
      title: '双层舞台 · 上层跌落不扣血',
      body: `上下层挡板联动，上层漏球安全落回下层不扣心；射入左右${tableSpec.railDesc}即可重返上层并破防。上层顶部暗坑吞球蓄力并安全弹射；滚入侧壁旋转弩炮后，拍任意挡板键即可瞄准发射穿甲弹。顶拱动态分流闸门切闸后可破甲俯冲；下层高架滑道与右侧 3 降靶锁球密室可触发双球狂潮。`,
    },
    {
      icon: 'crown',
      accent: 'border-[#ffbe55]/55 bg-[#ffbe55]/12',
      title: '手动必杀同层生效 · 4 类助战被动',
      body: '底栏居中「队长必杀」满能时手动释放（狙击/群攻/冻结蓄力），仅打当前层敌人、本层无怪不耗能；助战位自动生效（重击/充能/追击/过台回心）。',
    },
    {
      icon: 'sparkle',
      accent:
        tableNumber === 4
          ? 'border-[#ffd166]/55 bg-[#ff8c2e]/12'
          : 'border-[#b58cff]/55 bg-[#b58cff]/12',
      title: '本台机关 · 增益标签与陷阱反制',
      body: `${tableSpec.mechanics} 绿色/金色标签为增益机关，红色「踩灭」紫色诅咒阵为敌方陷阱，滚过踩灭可反噬同层敌怪。`,
    },
    {
      icon: 'star',
      accent: 'border-[#ffd166]/60 bg-[#ffbe55]/12',
      title: '大师阵 5 格 → 18s 地牢终极狂潮',
      body: '点亮下层中央 5 格大师徽章（高架/密室/火盆/宝箱/破局）触发 18 秒地牢终极狂潮：免费追加狂潮灵球、自动附魔且弹珠直撞 +30%。',
    },
    {
      icon: 'heart',
      accent: 'border-[#ff7eb6]/55 bg-[#ff7eb6]/12',
      title: '生命与捕获规则',
      body: '单球下层漏底或同层敌怪红圈蓄满会扣心；左右外道配单次救球弹射（左路默认就绪），清侧靶、破降靶门或亮满顶部通道灯可重充，与中缝护柱共同防漏球。满血进入右下营地洞可触发营地整备（点亮救球或短暂强化撞击）。上层怪冒粉色爱心时撞击捕获环即可收服，击败精英或开启封印宝箱会限时激活捕获阵，将球打入即可当场收服萌宠！',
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

  const cards = isFirstVisit ? getFirstVisitCards(tableNumber) : getReferenceCards(tableNumber);
  const channel = getTableChannelLabel(tableNumber);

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
      className="modal-backdrop fixed inset-0 z-[45] flex items-center justify-center bg-black/78 backdrop-blur-xs"
    >
      <div className="cabinet-modal flex max-h-[88dvh] w-full max-w-[374px] flex-col overflow-hidden p-3 text-left">
        <div className="flex shrink-0 items-start justify-between gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="inline-flex items-center gap-1.5 truncate text-sm font-black text-[#ffe5a3]">
              <GameIcon name="pokedex" size={15} />
              <span>{isFirstVisit ? zhCN.m25b.guideFirstTitle : zhCN.m25b.guideRefTitle}</span>
            </h2>
            <p className="mt-0.5 text-[11px] font-bold text-[#e8d8be]/75">
              {zhCN.m25b.guideSubtitle}
            </p>
          </div>
          <button
            type="button"
            data-testid="battle-guide-skip-btn"
            onClick={handleClose}
            className="arcade-btn arcade-btn-plum min-h-[34px] shrink-0 whitespace-nowrap px-2.5 py-1 text-xs font-extrabold"
          >
            {isFirstVisit ? '跳过' : '关闭'}
          </button>
        </div>

        <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5 pb-1">
          {cards.map((card) => (
            <div key={card.title} className={`rounded-xl border px-2.5 py-2 ${card.accent}`}>
              <div className="flex items-center gap-1.5 text-xs font-black text-[#fff5e4]">
                <GameIcon name={card.icon} size={14} />
                <span>{card.title}</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug font-semibold text-[#f0e3cc]/90">
                {card.body}
              </p>
            </div>
          ))}

          {!isFirstVisit && (
            <div className="cabinet-well mt-1 flex flex-wrap items-center justify-center gap-2 px-2.5 py-2 text-[10px] font-extrabold text-[#f5e7cf]">
              <span className="inline-flex items-center gap-1">
                <GameIcon name="heart" size={11} /> 爱心生命
              </span>
              <span className="inline-flex items-center gap-1">
                <GameIcon name="captureHeart" size={11} /> 捕获
              </span>
              <span className="inline-flex items-center gap-1">
                <GameIcon name="crown" size={11} /> 首领目标
              </span>
              <span className="inline-flex items-center gap-1">
                <GameIcon name={channel.icon} size={11} /> 顶部通道
              </span>
              <span className="inline-flex items-center gap-1">
                <GameIcon name="starCoin" size={11} /> Rank双球
              </span>
              <span className="inline-flex items-center gap-1">
                <GameIcon name="campfire" size={11} /> 营地回血
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="battle-guide-close-btn"
          onClick={handleClose}
          className="arcade-btn arcade-btn-emerald mt-2.5 min-h-[44px] w-full shrink-0 py-2.5 text-sm font-black"
        >
          {isFirstVisit ? zhCN.m25b.guideStartBtn : zhCN.m25b.guideResumeBtn}
        </button>
      </div>
    </div>
  );
}
