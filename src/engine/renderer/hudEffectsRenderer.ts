import { formatHeartsText, type TableNumber } from '../../data/biomes';
import { type ElementType, getCreature } from '../../data/creatures';
import { DECK_SPLIT_Y } from '../cameraController';
import type { CombatEventSlot } from '../combatEvents';
import { getRankUnlockLabel } from '../rankSystem';
import type { RoomSimulation } from '../tableSimulation';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import { drawRotatingRuneSegments, getTableArtTheme, hexToRgba } from './playfieldInserts';
import { TableRealismState } from './realismEffects';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
}

export const FLOATING_TEXT_MERGE_WINDOW_SECONDS = 0.45;

interface FloatingTextSlot {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  age: number;
  popTimer: number;
  count: number;
  baseText: string;
  mergeKey: string;
  text: string;
  color: string;
  scale: number;
}

interface ShockwaveRingSlot {
  active: boolean;
  x: number;
  y: number;
  startRadius: number;
  endRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
  style: 'ring' | 'spikes' | 'rune' | 'starburst';
}

/**
 * Pooled particles, shockwave hit-rings, floating combat numbers, screen-space alerts,
 * and ?debug=1 wireframe overlay (zero shadowBlur / zero ctx.filter).
 */
export class HudEffectsRenderer {
  readonly realism = new TableRealismState();
  private readonly particles: ParticleSlot[];
  private readonly rings: ShockwaveRingSlot[];
  private readonly texts: FloatingTextSlot[];
  private readonly screenTexts: FloatingTextSlot[];
  private skillFlash = 0;
  private ultOverlayTimer = 0;
  private ultOverlayDuration = 0.45;
  private ultOverlayDeckY = 0;
  private ultOriginX = 180;
  private ultOriginY = 320;
  private ultColor = '#ffbe55';
  private ultAccentColor = '#fff8ec';
  private ultElement: ElementType = 'star';
  private damageEdgeFlash = 0;
  private drainBottomFlash = 0;
  private shakeTimer = 0;
  private shakeDuration = 0.28;
  private shakeIntensity = 0;
  private readonly shakeOffset = { x: 0, y: 0 };

  getShakeOffset(): Readonly<{ x: number; y: number }> {
    if (this.shakeTimer <= 0 || this.shakeIntensity <= 0) {
      this.shakeOffset.x = 0;
      this.shakeOffset.y = 0;
      return this.shakeOffset;
    }
    const progress = 1 - this.shakeTimer / Math.max(0.01, this.shakeDuration);
    const decay = (1 - progress) * (1 - progress);
    const phase = progress * Math.PI * 7;
    this.shakeOffset.x = Math.sin(phase) * this.shakeIntensity * decay;
    this.shakeOffset.y = Math.cos(phase * 1.35) * this.shakeIntensity * 0.65 * decay;
    return this.shakeOffset;
  }

  getActiveFloatingTexts(): readonly {
    text: string;
    baseText: string;
    count: number;
    x: number;
    y: number;
  }[] {
    const out: { text: string; baseText: string; count: number; x: number; y: number }[] = [];
    for (let i = 0; i < this.texts.length; i += 1) {
      const t = this.texts[i]!;
      if (t.active) {
        out.push({ text: t.text, baseText: t.baseText, count: t.count, x: t.x, y: t.y });
      }
    }
    return out;
  }

  private triggerShake(intensity: number, duration = 0.28): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(this.shakeDuration, duration);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  constructor(particleCapacity = 64, textCapacity = 24, screenTextCapacity = 8, ringCapacity = 16) {
    this.particles = Array.from({ length: particleCapacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.35,
      radius: 3,
      color: '#ffbe55',
    }));
    this.rings = Array.from({ length: ringCapacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      startRadius: 8,
      endRadius: 34,
      life: 0,
      maxLife: 0.28,
      color: '#ffbe55',
      lineWidth: 2.5,
      style: 'ring' as const,
    }));
    const makeTextPool = (n: number): FloatingTextSlot[] =>
      Array.from({ length: n }, () => ({
        active: false,
        x: 0,
        y: 0,
        vy: -42,
        life: 0,
        maxLife: 0.65,
        age: 0,
        popTimer: 0,
        count: 1,
        baseText: '',
        mergeKey: '',
        text: '',
        color: '#fff8ec',
        scale: 1,
      }));
    this.texts = makeTextPool(textCapacity);
    this.screenTexts = makeTextPool(screenTextCapacity);
  }

  private spawnRing(
    x: number,
    y: number,
    startRadius: number,
    endRadius: number,
    color: string,
    duration = 0.28,
    lineWidth = 2.6,
    style: 'ring' | 'spikes' | 'rune' | 'starburst' = 'ring',
  ): void {
    for (let i = 0; i < this.rings.length; i += 1) {
      const slot = this.rings[i]!;
      if (!slot.active) {
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.startRadius = startRadius;
        slot.endRadius = endRadius;
        slot.life = duration;
        slot.maxLife = duration;
        slot.color = color;
        slot.lineWidth = lineWidth;
        slot.style = style;
        return;
      }
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    color: string,
    life = 0.34,
  ): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      const slot = this.particles[i]!;
      if (!slot.active) {
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.vx = vx;
        slot.vy = vy;
        slot.life = life;
        slot.maxLife = life;
        slot.radius = radius;
        slot.color = color;
        return;
      }
    }
  }

  private resolveFloatingMergeKey(text: string): string {
    // Keep individual enemy damage numbers distinct so multi-target hits remain readable
    if (text.startsWith('-') || text.startsWith('暴击-') || text.startsWith('技-')) {
      return '';
    }
    return text;
  }

  private spawnText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
    duration = 0.72,
    explicitMergeKey?: string,
  ): void {
    const clampedX = Math.max(48, Math.min(312, x));
    const mergeKey = explicitMergeKey ?? this.resolveFloatingMergeKey(text);

    // Merge repeated same-category callouts within 0.45s into a single refreshed slot with ×N badge
    if (mergeKey) {
      for (let i = 0; i < this.texts.length; i += 1) {
        const slot = this.texts[i]!;
        if (
          slot.active &&
          slot.mergeKey === mergeKey &&
          slot.age <= FLOATING_TEXT_MERGE_WINDOW_SECONDS &&
          Math.abs(slot.y - y) < 260
        ) {
          slot.count += 1;
          slot.text = `${slot.baseText} ×${slot.count}`;
          slot.x = Math.max(48, Math.min(312, slot.x * 0.5 + clampedX * 0.5));
          slot.life = duration;
          slot.maxLife = duration;
          slot.age = 0;
          slot.popTimer = 0.16;
          slot.color = color;
          slot.scale = Math.max(slot.scale, scale);
          return;
        }
      }
    }

    // Vertically stagger distinct simultaneous floating texts so they never overlap each other
    let placedY = y;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      let collided = false;
      for (let i = 0; i < this.texts.length; i += 1) {
        const other = this.texts[i]!;
        if (!other.active) continue;
        if (Math.abs(other.x - clampedX) < 76 && Math.abs(other.y - placedY) < 18) {
          placedY -= 20;
          collided = true;
          break;
        }
      }
      if (!collided) break;
    }

    for (let i = 0; i < this.texts.length; i += 1) {
      const slot = this.texts[i]!;
      if (!slot.active) {
        slot.active = true;
        slot.x = clampedX;
        slot.y = placedY;
        slot.vy = -42;
        slot.life = duration;
        slot.maxLife = duration;
        slot.age = 0;
        slot.popTimer = 0;
        slot.count = 1;
        slot.baseText = text;
        slot.mergeKey = mergeKey;
        slot.text = text;
        slot.color = color;
        slot.scale = scale;
        return;
      }
    }
  }

  private spawnScreenText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1.08,
    vy = -18,
  ): void {
    for (let i = 0; i < this.screenTexts.length; i += 1) {
      const slot = this.screenTexts[i]!;
      if (!slot.active) {
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.vy = vy;
        slot.life = 1.15;
        slot.maxLife = 1.15;
        slot.age = 0;
        slot.popTimer = 0;
        slot.count = 1;
        slot.baseText = text;
        slot.mergeKey = '';
        slot.text = text;
        slot.color = color;
        slot.scale = scale;
        return;
      }
    }
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed = 130): void {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + 0.3;
      this.spawnParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, 3.2, color, 0.32);
    }
  }

  onCombatEvent(
    event: Readonly<CombatEventSlot>,
    tableNumber: TableNumber = 1,
    leaderColor = '#6ec8ff',
  ): void {
    switch (event.kind) {
      case 'bumper-hit':
        this.spawnBurst(event.x, event.y, 7, '#ffbe55', 145);
        this.spawnRing(event.x, event.y, 12, 34, '#ffbe55', 0.24, 2.4);
        if (event.secondaryValue % 2 === 1) {
          this.spawnText(event.x, event.y - 16, '+能量', '#ffbe55', 0.88, 0.52);
        }
        break;
      case 'slingshot-hit':
        this.spawnBurst(event.x, event.y, 6, '#5bd1a4', 150);
        this.spawnRing(event.x, event.y, 8, 28, '#5bd1a4', 0.22, 2.2);
        break;
      case 'rollover-lit': {
        const isRuneGate = event.targetId.startsWith('rune-gate') || event.secondaryValue === 2;
        const total = Math.max(2, Math.round(event.secondaryValue) || 3);
        const lit = Math.round(event.value);
        if (isRuneGate) {
          this.spawnBurst(event.x, event.y, 6, '#c490ff', 120);
          if (lit >= 1 && lit < total) {
            this.spawnText(event.x, event.y + 16, `◈ 符文门 ${lit}/${total}`, '#c490ff', 0.96);
          }
        } else {
          this.spawnBurst(event.x, event.y, 5, '#ffbe55', 110);
          if (lit >= 1 && lit < total) {
            const icon =
              tableNumber === 2 ? '晶' : tableNumber === 3 ? '✦' : tableNumber === 4 ? '焰' : '★';
            this.spawnText(event.x, event.y + 16, `${icon} ${lit}/${total}`, '#ffbe55', 0.96);
          }
        }
        break;
      }
      case 'rollover-all-lit':
        this.spawnBurst(event.x, event.y, 14, '#ffbe55', 195);
        this.spawnRing(event.x, event.y, 14, 52, '#ffbe55', 0.36, 3);
        this.spawnText(event.x, event.y + 8, '3道全亮！充能+破防', '#ffbe55', 1.06, 1.05);
        break;
      case 'rail-arc':
        this.spawnBurst(event.x, event.y, 12, '#6ec8ff', 185);
        this.spawnRing(event.x, event.y, 12, 46, '#6ec8ff', 0.32, 2.8);
        this.spawnText(
          166,
          Math.max(120, event.y - 10),
          event.secondaryValue > 0 ? '轨道电弧！打断破防' : '轨道连击！破防电弧',
          '#6ec8ff',
          1.05,
          1.0,
        );
        break;
      case 'enemy-hit': {
        const hitTheme = getTableArtTheme(tableNumber);
        const isCritHit = event.secondaryValue > 0;
        // 3-5 table-themed debris sparks (more on crits)
        this.spawnBurst(
          event.x,
          event.y,
          isCritHit ? 5 : 4,
          isCritHit ? '#ffe58f' : hitTheme.accent,
          isCritHit ? 175 : 145,
        );
        this.spawnRing(
          event.x,
          event.y,
          12,
          isCritHit ? 44 : 28,
          isCritHit ? '#ffbe55' : hitTheme.accent,
          0.25,
          isCritHit ? 3.0 : 2.1,
          isCritHit ? 'starburst' : 'ring',
        );
        this.spawnText(
          event.x,
          event.y - 16,
          `-${Math.round(event.value)}`,
          isCritHit ? '#ffbe55' : '#fff8ec',
          isCritHit ? 1.22 : 1,
        );
        break;
      }
      case 'enemy-defeated':
        this.spawnBurst(event.x, event.y, 12, '#ffbe55', 190);
        this.spawnRing(event.x, event.y, 14, 54, '#5bd1a4', 0.36, 3.2);
        this.spawnText(event.x, event.y - 18, 'KO!', '#5bd1a4', 1.28);
        break;
      case 'chest-opened':
        this.spawnBurst(event.x, event.y, 18, '#ffbe55', 220);
        this.spawnRing(event.x, event.y, 14, 62, '#ffbe55', 0.42, 3.4);
        this.spawnText(
          166,
          event.y - 14,
          `宝箱破开！+${Math.round(event.value)}星币 · 双球出击!`,
          '#ffbe55',
          1.0,
          1.2,
        );
        break;
      case 'mercy-break':
        this.spawnBurst(event.x, event.y, 10, '#ff7eb6', 165);
        this.spawnRing(event.x, event.y, 12, 46, '#ff7eb6', 0.34, 3, 'starburst');
        this.spawnText(event.x, event.y - 24, '防误杀破防', '#ff7eb6', 1.12);
        break;
      case 'enemy-break':
        this.spawnBurst(event.x, event.y, 9, '#6ec8ff', 165);
        this.spawnRing(event.x, event.y, 12, 50, '#ffe58f', 0.36, 3.1, 'starburst');
        this.spawnText(
          event.x,
          event.y - 22,
          event.secondaryValue > 0 ? '打断破防!' : '破防眩晕!',
          '#6ec8ff',
          1.12,
        );
        break;
      case 'enemy-attack': {
        this.damageEdgeFlash = 1;
        this.spawnBurst(event.x, event.y, 8, '#ff6464', 140);
        const dmgLabel = formatHeartsText(event.value);
        if (event.secondaryValue === 1) {
          this.spawnScreenText(180, 62, `▲ 上层攻击 -${dmgLabel}`, '#ff7b6b', 1.1, 10);
        } else if (event.secondaryValue === 2) {
          this.spawnScreenText(180, 560, `▼ 下层攻击 -${dmgLabel}`, '#ff7b6b', 1.1, -14);
        } else {
          this.spawnText(event.x, event.y + 18, `被攻击 -${dmgLabel}`, '#ff7b6b', 1.06, 0.95);
        }
        break;
      }
      case 'ball-drained':
        this.drainBottomFlash = 1;
        this.damageEdgeFlash = Math.max(this.damageEdgeFlash, 0.75);
        this.spawnScreenText(
          180,
          560,
          `掉球 -${formatHeartsText(event.value)}`,
          '#ff7b6b',
          1.12,
          -22,
        );
        break;
      case 'capture-throw':
        this.spawnBurst(event.x, event.y, 8, '#ff7eb6', 130);
        this.spawnRing(event.x, event.y, 10, 38, '#ff7eb6', 0.3, 2.6);
        this.spawnText(event.x, event.y - 22, `捕获 ${Math.round(event.value)}%`, '#ff99c8', 1.05);
        break;
      case 'capture-success':
        this.spawnBurst(event.x, event.y, 16, '#ff7eb6', 210);
        this.spawnRing(event.x, event.y, 14, 60, '#ff7eb6', 0.42, 3.4);
        this.spawnText(event.x, event.y - 20, '收服成功!', '#ffbe55', 1.3);
        break;
      case 'capture-zone-open':
        this.spawnRing(event.x, event.y, 18, 52, '#ffd166', 0.4, 2.8);
        this.spawnText(event.x, event.y - 28, '捕获阵开启!', '#ffd166', 1.12);
        break;
      case 'capture-zone-capture': {
        const petName = event.targetId ? getCreature(event.targetId).name : '萌宠';
        this.spawnBurst(event.x, event.y, 18, '#ffd166', 225);
        this.spawnRing(event.x, event.y, 16, 68, '#ffd166', 0.45, 3.4);
        this.spawnText(event.x, event.y - 24, `捕获成功！${petName}`, '#ffd166', 1.32);
        break;
      }
      case 'capture-fail':
        this.spawnBurst(event.x, event.y, 7, '#f7ebd4', 120);
        this.spawnText(event.x, event.y - 20, '挣脱了!', '#f7ebd4', 1.05);
        break;
      case 'boss-summon':
        this.spawnBurst(event.x, event.y, 10, '#5bd1a4', 150);
        this.spawnText(event.x, event.y - 18, '召唤小弟!', '#5bd1a4', 1.08);
        break;
      case 'flipper-hit':
        if (event.secondaryValue === 2) {
          this.spawnBurst(event.x, event.y, 6, '#ff7b6b', 120);
          this.spawnText(event.x, event.y - 20, '尖端抽射!', '#ffbe55', 1.05);
        }
        break;
      case 'breeze-nudge':
        this.spawnBurst(event.x, event.y, event.secondaryValue === 1 ? 10 : 6, '#6ec8ff', 120);
        if (event.secondaryValue === 1) {
          this.triggerShake(4.2, 0.18);
          this.spawnRing(event.x, event.y, 10, 44, '#6ec8ff', 0.28, 2.6);
          this.spawnText(event.x, event.y - 16, '气流破环', '#6ec8ff', 1.02);
        } else {
          this.spawnText(event.x, event.y - 14, '微风脱困', '#6ec8ff', 0.95);
        }
        break;
      case 'table-nudge':
        this.triggerShake(7.5, 0.28);
        this.spawnBurst(event.x, event.y, 12, '#ffbe55', 165);
        this.spawnRing(event.x, event.y, 12, 56, '#ffbe55', 0.3, 3.0);
        this.spawnText(event.x, Math.max(88, event.y - 20), '摇台震动!', '#ffbe55', 1.12);
        break;
      case 'bubble-saved':
        this.spawnBurst(event.x, event.y, 8, '#6ec8ff', 140);
        this.spawnRing(event.x, event.y, 10, 40, '#6ec8ff', 0.3, 2.6);
        this.spawnText(event.x, event.y - 18, '护盾救球!', '#6ec8ff', 1.1);
        break;
      case 'skill-pulse': {
        const cfg = event.targetId ? getCreature(event.targetId) : null;
        const isFreeze = cfg?.skill.kind === 'freeze_control';
        const primary = isFreeze ? '#7ce2ff' : (cfg?.color ?? '#ffbe55');
        const accent = isFreeze ? '#e8fbff' : (cfg?.accentColor ?? '#fff8ec');
        this.ultOverlayDuration = 0.45;
        this.ultOverlayTimer = 0.45;
        this.ultOverlayDeckY = event.y < DECK_SPLIT_Y ? 0 : DECK_SPLIT_Y;
        this.ultOriginX = event.x;
        this.ultOriginY = event.y;
        this.ultColor = primary;
        this.ultAccentColor = accent;
        this.ultElement = cfg?.element ?? 'star';
        this.triggerShake(6.5, 0.24);
        this.spawnBurst(event.x, event.y, 20, primary, 260);
        this.spawnRing(event.x, event.y, 18, 148, primary, 0.36, 4.4);
        this.spawnRing(event.x, event.y, 12, 108, accent, 0.28, 3.0);
        if (event.secondaryValue > 0) {
          this.spawnText(
            event.x,
            event.y - 26,
            isFreeze ? '冰封破招！' : '破招重击！',
            isFreeze ? '#bfefff' : '#ffe58f',
            1.38,
            0.92,
          );
          this.spawnText(
            event.x,
            event.y - 4,
            cfg ? `${cfg.skill.name}!` : '萌宠必杀!',
            accent,
            1.12,
            0.74,
          );
        } else {
          this.spawnText(
            event.x,
            event.y - 16,
            cfg ? `${cfg.skill.name}!` : isFreeze ? '冻结蓄力!' : '萌宠必杀!',
            isFreeze ? '#bfefff' : '#ffe58f',
            1.32,
            0.84,
          );
        }
        break;
      }
      case 'skill-ready':
        this.spawnRing(event.x, event.y, 12, 46, '#ffbe55', 0.34, 2.8);
        this.spawnText(event.x, event.y - 16, '必杀就绪！点击释放', '#ffbe55', 1.02, 0.95);
        break;
      case 'skill-blocked':
        this.spawnScreenText(
          180,
          248,
          event.secondaryValue === 1
            ? '本层无目标 · 先冲上层再放必杀！'
            : '本层无目标 · 落回下层再放必杀！',
          '#ffbe55',
          0.98,
          -10,
        );
        break;
      case 'wave-cleared':
        if (event.targetId === 'table-wave') {
          this.spawnBurst(event.x, event.y, 16, '#5bd1a4', 210);
          this.spawnRing(event.x, event.y, 16, 68, '#5bd1a4', 0.42, 3.4);
          const healText =
            event.secondaryValue > 0
              ? ` +${(event.secondaryValue / 10).toFixed(1).replace(/\.0$/, '')}心`
              : '';
          this.spawnText(
            event.x,
            event.y - 12,
            `第 ${Math.round(event.value)} 波清空${healText}`,
            '#5bd1a4',
            1.16,
            1.15,
          );
        } else {
          this.spawnText(event.x, event.y, '波次清空 +1心', '#5bd1a4', 1.15);
        }
        break;
      case 'stage-cleared':
        this.spawnBurst(event.x, event.y, 18, '#ffbe55', 230);
        this.spawnRing(event.x, event.y, 18, 72, '#5bd1a4', 0.46, 3.6);
        this.spawnScreenText(
          180,
          240,
          event.value === 3 ? '层底 Boss 击败！' : `第 ${Math.round(event.value)} 波完成！`,
          '#5bd1a4',
          1.25,
          -16,
        );
        break;
      case 'kickback-save':
      case 'kickback-fired': {
        const isLeft = event.secondaryValue === 0;
        const textX = isLeft ? Math.max(76, event.x) : Math.min(256, event.x);
        this.spawnBurst(event.x, event.y, 12, leaderColor, 210);
        this.spawnRing(event.x, event.y - 8, 9, 40, leaderColor, 0.45, 2.6, 'starburst');
        this.spawnRing(event.x, event.y, 10, 34, '#fff3c4', 0.28, 2.2);
        this.spawnText(
          textX,
          event.y - 22,
          isLeft ? '左外道救球！' : '右外道救球！',
          leaderColor,
          1.12,
        );
        break;
      }
      case 'kickback-armed': {
        const isLeft = event.secondaryValue === 0;
        const textX = isLeft ? Math.max(84, event.x) : Math.min(248, event.x);
        this.spawnBurst(event.x, event.y, 8, '#5bd1a4', 135);
        this.spawnRing(event.x, event.y, 10, 32, '#5bd1a4', 0.34, 2.4);
        this.spawnText(
          textX,
          event.y - 24,
          isLeft ? '左外道弹射就绪！' : '右外道弹射就绪！',
          '#5bd1a4',
          1.0,
        );
        break;
      }
      case 'target-hit':
        this.spawnBurst(event.x, event.y, 5, '#ffbe55', 130);
        break;
      case 'target-bank-cleared': {
        const isUpperSide = event.secondaryValue === 2;
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#c490ff'
              : tableNumber === 4
                ? '#ff8c2e'
                : '#5bd1a4';
        this.spawnBurst(event.x, event.y, isUpperSide ? 10 : 12, color, 175);
        this.spawnRing(event.x, event.y, 12, 46, color, 0.32, 2.8);
        this.spawnText(
          166,
          event.y - 12,
          isUpperSide ? '侧壁双靶达成！快击对侧触发超载' : '靶牌全破！救球柱点亮',
          color,
          0.98,
          1.0,
        );
        break;
      }
      case 'camp-hole-enter':
        this.spawnBurst(event.x, event.y, 10, '#ff9f43', 150);
        this.spawnRing(event.x, event.y, 10, 42, '#ff9f43', 0.32, 2.8);
        this.spawnText(214, event.y - 18, '营地补给 +1心 +能量', '#ffbe55', 0.96, 1.05);
        break;
      case 'camp-hole-repeat':
        this.spawnBurst(event.x, event.y, 6, '#ffbe55', 120);
        this.spawnText(224, event.y - 16, '营地余温 +5能量', '#f7ebd4', 0.9, 0.8);
        break;
      case 'camp-hole-prep': {
        const mode = Math.round(event.value);
        if (mode === 1) {
          this.spawnBurst(event.x, event.y, 10, '#5bd1a4', 155);
          this.spawnRing(event.x, event.y, 10, 44, '#5bd1a4', 0.36, 2.8);
          this.spawnText(206, event.y - 18, '营地整备 · 救球就绪！', '#5bd1a4', 0.98, 1.05);
        } else if (mode === 2) {
          this.spawnBurst(event.x, event.y, 12, '#ffd166', 170);
          this.spawnRing(event.x, event.y, 10, 46, '#ffd166', 0.38, 2.8, 'starburst');
          this.spawnText(204, event.y - 18, '营地整备 · 撞击 +20%！', '#ffd166', 0.98, 1.08);
        } else {
          this.spawnBurst(event.x, event.y, 5, '#ffbe55', 110);
          const cdCoins = Math.round(event.secondaryValue);
          this.spawnText(
            224,
            event.y - 16,
            cdCoins > 0 ? `营地小憩 +${cdCoins}星币` : '营地小憩 +1连击',
            '#f7ebd4',
            0.88,
            0.78,
          );
        }
        break;
      }
      case 'skill-shot': {
        const armedKickback = event.value > 0;
        this.spawnBurst(event.x, event.y, 14, '#ffd166', 200);
        this.spawnRing(event.x, event.y, 12, 48, '#ffd166', 0.36, 3.0, 'starburst');
        this.spawnText(
          166,
          event.y + 20,
          armedKickback ? '精准发球 · 救球就绪！' : '精准发球 · 额外星币！',
          '#ffd166',
          1.12,
          1.1,
        );
        break;
      }
      case 'mycelium-charge': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#c490ff'
              : tableNumber === 4
                ? '#ff8c2e'
                : '#5bd1a4';
        const label =
          tableNumber === 2
            ? '晶阵'
            : tableNumber === 3
              ? '涡流'
              : tableNumber === 4
                ? '风箱'
                : '菌丝';
        this.spawnBurst(event.x, event.y, 6, color, 120);
        this.spawnText(
          event.x,
          event.y - 26,
          `${label} ${Math.round(event.value)}/${Math.round(event.secondaryValue)}`,
          color,
          0.92,
          0.65,
        );
        break;
      }
      case 'mycelium-burst': {
        const isRuneResonance = event.targetId === 'rune-resonance';
        const isBelfryBumperResonance = event.targetId === 'belfry-bumper-resonance';
        const isUpwardBoost = event.targetId === 'upward-boost' || event.secondaryValue === 2;
        const color = isBelfryBumperResonance
          ? '#d6b26e'
          : isRuneResonance
            ? '#d9a7ff'
            : tableNumber === 2
              ? '#6ec8ff'
              : tableNumber === 3
                ? '#c490ff'
                : tableNumber === 4
                  ? '#ff8c2e'
                  : tableNumber === 5
                    ? '#a879e6'
                    : '#5bd1a4';
        this.spawnBurst(event.x, event.y, 16, color, 210);
        this.spawnRing(event.x, event.y, 14, 56, color, 0.36, 3.2);
        const dmgVal = Math.round(event.value);
        let text: string;
        if (isBelfryBumperResonance) {
          text = event.secondaryValue > 0 ? `钟铃共振 -${dmgVal}` : '钟铃共振！';
        } else if (isUpwardBoost) {
          text = tableNumber === 4 ? '风箱鼓风！' : `▲ 上攻充能助推 +${dmgVal}能！`;
        } else if (isRuneResonance) {
          text =
            event.secondaryValue > 0
              ? '✦ 双符文共鸣！打断破防'
              : dmgVal > 0
                ? `✦ 双符文共鸣！-${dmgVal}`
                : '✦ 双符文共鸣！';
        } else if (tableNumber === 2) {
          text = event.secondaryValue > 0 ? '晶石飞弹！打断破防' : `晶石飞弹 -${dmgVal}`;
        } else if (tableNumber === 3) {
          text =
            event.secondaryValue > 0
              ? '星陨魔弹！打断破防'
              : dmgVal > 0
                ? `星陨魔弹 -${dmgVal}`
                : '星光传送！';
        } else if (tableNumber === 4) {
          text = event.secondaryValue > 0 ? '熔渣弹！打断破防' : `熔渣弹 -${dmgVal}`;
        } else {
          text = event.secondaryValue > 0 ? '孢子魔弹！打断破防' : `孢子魔弹 -${dmgVal}`;
        }
        this.spawnText(event.x, Math.max(96, event.y - 18), text, color, 1.04, 1.0);
        break;
      }
      case 'guard-post-up': {
        const sec = Math.max(1, Math.round(event.value));
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#c490ff'
              : tableNumber === 4
                ? '#ff8c2e'
                : '#5bd1a4';
        const label =
          tableNumber === 2
            ? `晶石护柱 ${sec}s!`
            : tableNumber === 3
              ? `星光护柱 ${sec}s!`
              : tableNumber === 4
                ? `炙铁护柱 ${sec}s!`
                : `护球中柱 ${sec}s!`;
        this.spawnBurst(event.x, event.y, 8, color, 135);
        this.spawnText(event.x, event.y - 18, label, color, 0.96, 0.85);
        break;
      }
      case 'rank-up': {
        const lv = Math.round(event.value);
        const unlock = getRankUnlockLabel(lv);
        this.skillFlash = Math.max(this.skillFlash, 0.65);
        this.spawnBurst(event.x, event.y, 16, '#ffbe55', 210);
        this.spawnRing(event.x, event.y, 14, 68, '#ffbe55', 0.44, 3.6);
        this.spawnScreenText(
          180,
          176,
          unlock ? `台面 Rank Lv.${lv}！${unlock}` : `台面 Rank Lv.${lv}！`,
          '#ffbe55',
          1.08,
          -14,
        );
        break;
      }
      case 'multiball-start':
        this.skillFlash = Math.max(this.skillFlash, 0.75);
        this.spawnBurst(event.x, event.y, 18, '#6ec8ff', 220);
        this.spawnRing(event.x, event.y, 16, 70, '#6ec8ff', 0.44, 3.6);
        this.spawnScreenText(180, 214, '双球狂欢！8s底部护盾', '#6ec8ff', 1.15, -16);
        break;
      case 'multiball-overflow':
        this.spawnBurst(event.x, event.y, 14, '#ffbe55', 195);
        this.spawnScreenText(
          180,
          214,
          `双球满载！+${Math.round(event.value)}能量 +${Math.round(event.secondaryValue)}s护盾`,
          '#ffbe55',
          1.04,
          -14,
        );
        break;
      case 'squad-joined':
        this.spawnBurst(event.x, event.y, 14, '#5bd1a4', 190);
        this.spawnRing(event.x, event.y, 14, 52, '#5bd1a4', 0.36, 3);
        this.spawnText(event.x, event.y - 34, '当场入队！技能已就位', '#5bd1a4', 1.06, 1.1);
        break;
      case 'bond-stack-up':
        this.spawnBurst(event.x, event.y, 12, '#ff99c8', 175);
        this.spawnRing(event.x, event.y, 12, 48, '#ff99c8', 0.34, 2.8);
        this.spawnText(
          event.x,
          event.y - 34,
          `羁绊增伤 +${Math.round(event.secondaryValue)}% (${Math.round(event.value)}/3)`,
          '#ff99c8',
          1.04,
          1.1,
        );
        break;
      case 'echo-bumper-hit': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#ffbe55'
              : tableNumber === 4
                ? '#ff8c2e'
                : '#5bd1a4';
        this.spawnBurst(event.x, event.y, 5, color, 125);
        this.spawnRing(event.x, event.y, 10, 26, color, 0.22, 2.2);
        break;
      }
      case 'echo-bumper-burst': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#ffbe55'
              : tableNumber === 4
                ? '#ff8c2e'
                : '#5bd1a4';
        const burstLabel =
          tableNumber === 2
            ? '碎晶爆裂！'
            : tableNumber === 3
              ? '✦ 星骸脉冲！'
              : tableNumber === 4
                ? '炉渣爆裂！'
                : '孢子残响！';
        this.spawnBurst(event.x, event.y, 14, color, 200);
        this.spawnRing(event.x, event.y, 12, 54, color, 0.36, 3.2);
        this.spawnText(event.x, event.y - 16, burstLabel, color, 1.12, 0.95);
        break;
      }
      case 'pickup-mote': {
        const color =
          tableNumber === 2
            ? '#8ce4ff'
            : tableNumber === 3
              ? '#ffe082'
              : tableNumber === 4
                ? '#ffd166'
                : '#8ef0c7';
        this.spawnBurst(event.x, event.y, 4, color, 95);
        break;
      }
      case 'spinner-tick': {
        const color =
          event.value > 1
            ? '#ffbe55'
            : tableNumber === 2
              ? '#6ec8ff'
              : tableNumber === 3
                ? '#c490ff'
                : tableNumber === 4
                  ? '#ff8c2e'
                  : '#5bd1a4';
        this.spawnBurst(event.x, event.y, 2, color, 85);
        if (event.secondaryValue === 0) {
          this.spawnText(
            event.x,
            event.y - 14,
            event.value > 1 ? '风车×2!' : '风车连击!',
            color,
            0.88,
            0.55,
          );
        }
        break;
      }
      case 'overdrive-start': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#c490ff'
              : tableNumber === 4
                ? '#ff8c2e'
                : '#5bd1a4';
        const label =
          tableNumber === 2
            ? '棱镜超载 8s！风车×2 · 阵+2'
            : tableNumber === 3
              ? '✦ 星轨超载 8s！风车×2 · 阵+2'
              : tableNumber === 4
                ? '锻炉超载 8s！风车×2 · 阵+2'
                : '轨道超载 8s！风车×2 · 阵+2';
        this.skillFlash = Math.max(this.skillFlash, 0.55);
        this.spawnBurst(event.x, event.y, 16, color, 210);
        this.spawnRing(event.x, event.y, 14, 62, '#ffbe55', 0.4, 3.4);
        this.spawnText(166, Math.max(120, event.y - 18), label, color, 1.06, 1.15);
        break;
      }
      case 'cross-shot': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#ffbe55'
              : tableNumber === 4
                ? '#ffd166'
                : '#5bd1a4';
        const chain = Math.max(1, Math.round(event.secondaryValue));
        const dmg = Math.round(event.value);
        this.spawnBurst(event.x, event.y, 14, color, 200);
        this.spawnRing(event.x, event.y, 14, 54, '#ffbe55', 0.34, 3.0);
        this.spawnText(
          event.x,
          Math.max(96, event.y - 20),
          dmg > 0 ? `追灯连击 ×${chain}！-${dmg}` : `追灯连击 ×${chain}！`,
          color,
          1.1,
          0.95,
        );
        break;
      }
      case 'passive-proc': {
        const creature = getCreature(event.targetId);
        const kind = creature.passive.kind;
        const val = Math.round(event.value);
        const color = creature.color || '#ffbe55';
        this.spawnBurst(event.x, event.y, 6, color, 110);
        if (kind === 'combo_bolt') {
          this.spawnRing(event.x, event.y, 8, 28, color, 0.24, 2.0);
          this.spawnText(event.x, Math.max(88, event.y - 16), `追击 -${val}`, color, 0.9, 0.65);
        } else if (kind === 'heart_sustain') {
          const hearts = val % 10 === 0 ? `${val / 10}` : (val / 10).toFixed(1);
          this.spawnRing(event.x, event.y, 10, 34, '#6ec8ff', 0.28, 2.2);
          this.spawnText(
            event.x,
            Math.max(88, event.y - 16),
            `回心 +${hearts}心`,
            '#6ec8ff',
            0.92,
            0.75,
          );
        } else if (kind === 'break_power') {
          this.spawnText(event.x, Math.max(88, event.y - 18), `重击+${val}%`, color, 0.82, 0.55);
        }
        break;
      }
      case 'pressure-plate-trigger': {
        const theme = getTableArtTheme(tableNumber);
        const color = theme.accent;
        const hitCount = Math.round(event.secondaryValue);
        const dmg = Math.round(event.value);
        this.spawnBurst(event.x, event.y, 12, color, 175);
        this.spawnRing(event.x, event.y, 12, 46, color, 0.36, 2.8, 'spikes');
        this.spawnRing(event.x, event.y, 10, 54, '#ffd166', 0.34, 2.4, 'ring');
        this.spawnText(
          event.x,
          event.y - 16,
          hitCount > 0 ? `机关齐射 -${dmg}` : '机关触发!',
          color,
          0.98,
          0.8,
        );
        break;
      }
      case 'ramp-enter': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#e8c56b'
              : tableNumber === 4
                ? '#ff9248'
                : '#5bd1a4';
        this.spawnBurst(event.x, event.y, 10, color, 155);
        this.spawnRing(event.x, event.y, 10, 34, color, 0.28, 2.2);
        break;
      }
      case 'ramp-reject': {
        this.spawnBurst(event.x, event.y, 5, '#d8dee9', 95);
        break;
      }
      case 'ramp-complete': {
        const chain = Math.max(1, Math.round(event.value));
        const hadLowerEnemy = event.secondaryValue > 0;
        const isTriple = chain % 3 === 0;
        const color = isTriple
          ? '#ffd166'
          : tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#d6a4ff'
              : tableNumber === 4
                ? '#ff9248'
                : '#5bd1a4';
        this.spawnBurst(event.x, event.y, isTriple ? 18 : 12, color, isTriple ? 225 : 175);
        this.spawnRing(event.x, event.y, 10, isTriple ? 62 : 44, color, 0.36, isTriple ? 3.2 : 2.4);
        const label = isTriple
          ? '高架三连！'
          : !hadLowerEnemy
            ? '高架蓄势 · 冲上层！'
            : chain > 1
              ? `高架连击 ×${chain}`
              : '高架势能！';
        this.spawnText(
          event.x - 16,
          event.y - 20,
          label,
          color,
          isTriple ? 1.15 : 0.96,
          isTriple ? 1.05 : 0.85,
        );
        break;
      }
      case 'vault-target-hit': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#cfa3ff'
              : tableNumber === 4
                ? '#ff9d47'
                : '#5bd1a4';
        this.spawnBurst(event.x, event.y, 10, color, 165);
        this.spawnRing(event.x, event.y, 6, 26, color, 0.24, 2.2);
        break;
      }
      case 'vault-gate-hit': {
        this.spawnBurst(event.x, event.y, 6, '#e2e8f0', 120);
        break;
      }
      case 'vault-gate-open': {
        this.spawnBurst(event.x, event.y, 18, '#ffd166', 220);
        this.spawnRing(event.x, event.y, 10, 56, '#ffd166', 0.36, 3.0);
        this.spawnText(event.x - 14, event.y - 24, '密室门开 · 进坑锁球！', '#ffe699', 1.05, 1.1);
        break;
      }
      case 'vault-lock': {
        this.spawnBurst(event.x, event.y, 16, '#6ec8ff', 200);
        this.spawnRing(event.x, event.y, 10, 48, '#6ec8ff', 0.34, 2.8);
        this.spawnText(event.x - 16, event.y - 22, '锁球 1/2 · 补发新球！', '#aee6ff', 1.06, 1.15);
        break;
      }
      case 'vault-multiball': {
        this.triggerShake(4.5, 0.3);
        this.spawnBurst(event.x, event.y, 24, '#ffbe55', 260);
        this.spawnRing(event.x, event.y, 12, 72, '#ff8c2e', 0.42, 3.6);
        this.spawnRing(event.x, event.y, 8, 48, '#fff2b2', 0.3, 2.6);
        this.spawnText(event.x - 18, event.y - 26, '密室开闸 · 双球狂潮！', '#ffdf85', 1.18, 1.35);
        break;
      }
      case 'vault-jackpot': {
        const hitLower = event.secondaryValue > 0;
        const color = hitLower ? '#ffd166' : '#8ef0ff';
        this.spawnBurst(event.x, event.y, 18, color, 220);
        this.spawnRing(event.x, event.y, 10, 54, color, 0.35, 3.0);
        this.spawnText(
          event.x - 16,
          event.y - 22,
          hitLower ? '密室赏金！' : '密室赏金 · 冲上层！',
          color,
          1.1,
          1.05,
        );
        break;
      }
      case 'vault-ball-saved': {
        this.spawnBurst(event.x, event.y - 6, 10, leaderColor, 165);
        this.spawnRing(event.x, event.y - 8, 10, 44, leaderColor, 0.45, 2.8, 'starburst');
        this.spawnText(event.x - 42, event.y - 24, '护球重发！', leaderColor, 1.08, 1.05);
        break;
      }
      case 'vault-reset': {
        this.spawnBurst(event.x, event.y, 8, '#d8dee9', 110);
        break;
      }
      case 'diverter-open': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#d6a4ff'
              : tableNumber === 4
                ? '#ff9248'
                : '#ffbe55';
        this.spawnBurst(event.x, event.y, 12, color, 175);
        this.spawnRing(event.x, event.y, 8, 42, color, 0.32, 2.6);
        break;
      }
      case 'diverter-deflect': {
        const isFull = event.value >= 40;
        const color = isFull ? '#ffd166' : '#6ec8ff';
        this.spawnBurst(event.x, event.y, isFull ? 18 : 13, color, isFull ? 220 : 185);
        this.spawnRing(event.x, event.y, 8, isFull ? 54 : 42, color, 0.34, isFull ? 3.0 : 2.5);
        this.spawnText(
          Math.max(108, event.x + 42),
          Math.max(82, event.y + 18),
          '切轨破甲俯冲！',
          color,
          isFull ? 1.12 : 1.02,
          1.0,
        );
        break;
      }
      case 'lower-launch-divert': {
        const isSweetSpot = event.value > 0;
        this.spawnBurst(event.x, event.y, isSweetSpot ? 12 : 8, '#ffd166', isSweetSpot ? 175 : 140);
        this.spawnRing(event.x, event.y, 8, isSweetSpot ? 40 : 30, '#5bd1a4', 0.28, 2.2, 'ring');
        if (isSweetSpot) {
          this.spawnText(
            Math.max(120, event.x - 48),
            event.y - 20,
            '下层精准切入！',
            '#ffd166',
            1.02,
            0.95,
          );
        }
        break;
      }
      case 'ballista-load': {
        const color = getTableArtTheme(tableNumber).accentBright;
        this.spawnBurst(event.x, event.y, 8, color, 115);
        this.spawnRing(event.x, event.y, 8, 28, color, 0.24, 2.0);
        break;
      }
      case 'ballista-fire': {
        const color = tableNumber === 4 ? '#ffd166' : getTableArtTheme(tableNumber).accentBright;
        this.spawnBurst(event.x, event.y, 16, color, 220);
        this.spawnRing(event.x, event.y, 10, 48, color, 0.32, 2.8);
        this.spawnText(
          Math.min(256, Math.max(108, event.x - 42)),
          Math.max(76, event.y - 16),
          '弩炮穿甲狙击！',
          color,
          1.08,
          1.0,
        );
        break;
      }
      case 'ballista-pierce-hit': {
        this.spawnBurst(event.x, event.y, 18, '#ffd166', 235);
        this.spawnRing(event.x, event.y, 10, 56, '#ffd166', 0.3, 3.0);
        break;
      }
      case 'saucer-capture': {
        const color = getTableArtTheme(tableNumber).accent;
        this.spawnBurst(event.x, event.y, 9, color, 110);
        this.spawnRing(event.x, event.y, 18, 8, color, 0.26, 2.2);
        break;
      }
      case 'saucer-eject': {
        const isCombat = event.secondaryValue > 0;
        const color = isCombat ? getTableArtTheme(tableNumber).accentBright : '#ffd166';
        this.spawnBurst(event.x, event.y, isCombat ? 16 : 12, color, isCombat ? 210 : 170);
        this.spawnRing(event.x, event.y, 12, isCombat ? 56 : 44, color, 0.34, 2.8);
        this.spawnText(
          event.x,
          Math.max(72, event.y - 26),
          isCombat ? '暗坑蓄力弹射！' : '暗坑蓄势！',
          color,
          1.06,
          1.0,
        );
        break;
      }
      case 'master-badge-lit': {
        const litCount = Math.max(1, Math.min(5, Math.round(event.value)));
        const badgeLabel =
          event.targetId === 'ramp'
            ? '高架通关'
            : event.targetId === 'vault'
              ? '密室解锁'
              : event.targetId === 'enchant'
                ? '火盆附魔'
                : event.targetId === 'chest'
                  ? '破封宝箱'
                  : '地牢破局';
        const color = litCount >= 4 ? '#ffd166' : getTableArtTheme(tableNumber).accentBright;
        this.spawnBurst(event.x, event.y, 12, color, 180);
        this.spawnRing(event.x, event.y, 10, 48, color, 0.34, 2.6);
        this.spawnScreenText(
          180,
          196,
          `✦ 大师徽章 ${litCount}/5 · ${badgeLabel}！`,
          color,
          1.06,
          -14,
        );
        break;
      }
      case 'wizard-mode-start': {
        const durSec = Math.max(1, Math.round(event.value || 18));
        const compCoins = Math.round(event.secondaryValue);
        this.skillFlash = Math.max(this.skillFlash, 0.9);
        this.spawnBurst(event.x, event.y, 24, '#ffd166', 250);
        this.spawnRing(event.x, event.y, 16, 92, '#ffd166', 0.48, 3.6);
        this.spawnRing(
          event.x,
          event.y,
          10,
          64,
          getTableArtTheme(tableNumber).accentBright,
          0.38,
          2.6,
        );
        this.spawnScreenText(
          180,
          164,
          compCoins > 0
            ? `地牢终极狂潮 · ${durSec}s！（满球补偿 +${compCoins}币）`
            : `地牢终极狂潮 · ${durSec}s！`,
          '#ffd166',
          1.16,
          -14,
        );
        break;
      }
      case 'wizard-ball-saved': {
        this.spawnBurst(event.x, event.y, 12, '#ffd166', 170);
        this.spawnRing(event.x, event.y, 8, 42, '#ffd166', 0.32, 2.5);
        this.spawnScreenText(180, 224, '狂潮护球重发！', '#ffd166', 1.04, -14);
        break;
      }
      case 'wizard-ball-dissipate': {
        this.spawnBurst(event.x, event.y, 10, '#ffd166', 145);
        this.spawnRing(event.x, event.y, 6, 30, '#ffd166', 0.26, 2.0);
        break;
      }
      case 'wizard-mode-end': {
        this.spawnRing(event.x, event.y, 12, 56, '#ffd166', 0.36, 2.4);
        break;
      }
      case 'curse-tile-spawn': {
        const debrisColor =
          tableNumber === 2
            ? '#d68fff'
            : tableNumber === 3
              ? '#e6ca8a'
              : tableNumber === 4
                ? '#ff6b4a'
                : tableNumber === 5
                  ? '#d9a462'
                  : '#c866ff';
        this.spawnBurst(event.x, event.y, 10, debrisColor, 125);
        this.spawnRing(event.x, event.y, 10, 40, '#d866ff', 0.34, 2.5, 'rune');
        this.spawnRing(event.x, event.y, 26, 12, '#ff4d6d', 0.24, 1.8, 'ring');
        this.spawnText(event.x, event.y - 20, '诅咒阵! 踩灭反制', '#f0b8ff', 0.92, 0.85);
        break;
      }
      case 'curse-tile-dispel': {
        const theme = getTableArtTheme(tableNumber);
        const dmg = Math.round(event.value);
        const shardColor =
          tableNumber === 2
            ? '#8cd8ff'
            : tableNumber === 3
              ? '#f4d28c'
              : tableNumber === 4
                ? '#ff9d5c'
                : tableNumber === 5
                  ? '#e6c27a'
                  : '#70f0a8';
        this.spawnBurst(event.x, event.y, 14, shardColor, 225);
        this.spawnBurst(event.x, event.y, 10, '#ff75b5', 165);
        this.spawnRing(event.x, event.y, 10, 58, theme.accent, 0.38, 3.0, 'rune');
        this.spawnRing(event.x, event.y, 8, 44, '#ffd97a', 0.28, 2.2, 'ring');
        this.spawnText(
          event.x,
          event.y - 20,
          dmg > 0 ? `陷阱反噬 -${dmg}` : '诅咒解除 +10能',
          theme.accentBright,
          1.1,
          0.95,
        );
        break;
      }
      case 'curse-tile-explode': {
        this.spawnBurst(event.x, event.y, 18, '#ff3b5c', 220);
        this.spawnBurst(event.x, event.y, 10, '#ffd166', 150);
        this.spawnRing(event.x, event.y, 10, 58, '#ff3b5c', 0.4, 3.4, 'rune');
        this.spawnRing(event.x, event.y, 6, 42, '#ff8fa3', 0.28, 2.2, 'ring');
        this.spawnText(event.x, event.y - 20, '诅咒爆发 +25%蓄力', '#ff8fa3', 0.98, 0.95);
        break;
      }
      case 'brazier-lit': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#c490ff'
              : tableNumber === 4
                ? '#ff8c2e'
                : '#4ee28a';
        const lit = Math.round(event.value);
        const total = Math.round(event.secondaryValue);
        this.spawnBurst(event.x, event.y, 8, color, 130);
        this.spawnRing(event.x, event.y, 8, 28, '#ffbe55', 0.28, 2.0);
        this.spawnText(event.x, event.y - 14, `火盆 ${lit}/${total}`, color, 0.9, 0.65);
        break;
      }
      case 'ball-enchant-start': {
        const color =
          tableNumber === 2
            ? '#6ec8ff'
            : tableNumber === 3
              ? '#d6a4ff'
              : tableNumber === 4
                ? '#ff8c2e'
                : tableNumber === 5
                  ? '#a879e6'
                  : '#4ee28a';
        const label =
          tableNumber === 2
            ? '冰棱附魔 10s!'
            : tableNumber === 3
              ? '✦ 星陨附魔 10s!'
              : tableNumber === 4
                ? '熔核重锤 10s!'
                : tableNumber === 5
                  ? '刹那凝滞 10s!'
                  : '毒火附魔 10s!';
        this.skillFlash = Math.max(this.skillFlash, 0.5);
        this.spawnBurst(event.x, event.y, 18, color, 220);
        this.spawnRing(event.x, event.y, 12, 62, color, 0.4, 3.4);
        this.spawnText(166, Math.max(120, event.y - 18), label, color, 1.12, 1.1);
        break;
      }
      case 'enchant-proc': {
        const kind = Math.round(event.secondaryValue);
        const dmg = Math.round(event.value);
        if (kind === 1 && dmg > 0) {
          this.spawnBurst(event.x, event.y, 8, '#4ee28a', 140);
          this.spawnRing(event.x, event.y, 10, 40, '#4ee28a', 0.28, 2.4);
          this.spawnText(event.x, event.y - 18, `毒火溅射 -${dmg}`, '#9effcc', 0.86, 0.65);
        } else if (kind === 2) {
          this.spawnBurst(event.x, event.y, 8, '#6ec8ff', 140);
          this.spawnText(
            event.x,
            event.y - 18,
            dmg > 0 ? `冰棱折射 -${dmg}` : '冻结 2s',
            '#b8eeff',
            0.86,
            0.65,
          );
        } else if (kind === 3) {
          this.spawnBurst(event.x, event.y, 7, '#d6a4ff', 135);
          this.spawnRing(event.x, event.y, 8, 32, '#ffe47a', 0.24, 2.0);
        } else if (kind === 4) {
          this.spawnBurst(event.x, event.y, 9, '#ff8c2e', 150);
          this.spawnRing(event.x, event.y, 10, 42, '#ffd166', 0.28, 2.4);
          if (dmg > 0) {
            this.spawnText(event.x, event.y - 18, `铁花溅射 -${dmg}`, '#ffd166', 0.88, 0.65);
          }
        } else if (kind === 5) {
          this.spawnBurst(event.x, event.y, 9, '#a879e6', 150);
          this.spawnRing(event.x, event.y, 10, 46, '#d6b26e', 0.3, 2.4);
          if (dmg > 0) {
            this.spawnText(event.x, event.y - 18, `银紫钟波 -${dmg}`, '#e8d4ff', 0.88, 0.65);
          }
        }
        break;
      }
      case 'belfry-phase-change': {
        const nextPhase = Math.round(event.value);
        this.skillFlash = Math.max(this.skillFlash, 0.78);
        this.triggerShake(nextPhase === 3 ? 11.5 : 8.5, 0.55);
        this.spawnBurst(event.x, event.y, 26, nextPhase === 3 ? '#ff5c72' : '#c58aff', 280);
        this.spawnRing(
          event.x,
          event.y,
          18,
          124,
          nextPhase === 3 ? '#ffd87a' : '#d6b26e',
          0.58,
          3.8,
        );
        this.spawnText(
          166,
          Math.max(708, event.y - 36),
          nextPhase === 3 ? '破条 · III 午夜破晓！' : '破条 · II 齿轮暴走！',
          nextPhase === 3 ? '#ff9aa8' : '#ffd87a',
          1.18,
          1.25,
        );
        break;
      }
      case 'belfry-armor-break': {
        this.spawnBurst(event.x, event.y, 16, '#d6b26e', 200);
        this.spawnRing(166, 804, 18, 96, '#7cc7ff', 0.45, 3.2);
        this.spawnText(166, 756, '破甲共振 10s！', '#ffd87a', 1.08, 1.05);
        break;
      }
      case 'belfry-interference': {
        this.spawnBurst(event.x, event.y, event.value === 3 ? 14 : 8, '#a879e6', 140);
        this.spawnRing(event.x, event.y, 8, event.value === 3 ? 56 : 34, '#a879e6', 0.34, 2.2);
        this.spawnText(
          event.x,
          event.y - 14,
          event.value === 3
            ? '碎齿过载 · 蓄力+12%'
            : event.value === 2
              ? '幽影侵蚀 -3s'
              : '幽影熄灯',
          event.value === 3 ? '#ffd87a' : '#d8b4ff',
          0.86,
          0.8,
        );
        break;
      }
      case 'belfry-fixture-shatter': {
        const phase = Math.round(event.value);
        this.spawnBurst(event.x, event.y, 16, phase === 3 ? '#ff5c72' : '#c58aff', 220);
        this.spawnRing(event.x, event.y, 8, 52, '#ffd87a', 0.38, 2.8);
        break;
      }
      case 'belfry-fixture-rise': {
        const phase = Math.round(event.value);
        this.spawnBurst(event.x, event.y, 12, phase === 3 ? '#ff5c72' : '#d6b26e', 160);
        this.spawnRing(event.x, event.y, 6, 44, phase === 3 ? '#ff7a8a' : '#c58aff', 0.36, 2.4);
        break;
      }
      case 'belfry-sawtooth-clash': {
        const mode = Math.round(event.value);
        this.spawnBurst(
          event.x,
          event.y,
          mode === 1 ? 14 : 8,
          mode === 2 ? '#ff5c72' : '#ffd87a',
          170,
        );
        if (mode === 1) {
          this.spawnRing(event.x, event.y, 10, 48, '#ffd87a', 0.32, 2.4);
          this.spawnText(event.x, event.y - 16, '打断锯齿过载!', '#ffe6a3', 0.92, 0.85);
        }
        break;
      }
      case 'belfry-breach-open': {
        this.spawnBurst(event.x, event.y, 14, '#ffd87a', 190);
        this.spawnRing(event.x, event.y, 12, 56, '#ffd87a', 0.42, 3.0);
        this.spawnText(
          166,
          Math.max(698, event.y - 16),
          '钟芯贯穿口洞开 5s！',
          '#fff1b8',
          1.08,
          1.05,
        );
        break;
      }
      case 'belfry-breach-hit': {
        const dmg = Math.round(event.value);
        this.skillFlash = Math.max(this.skillFlash, 0.55);
        this.spawnBurst(event.x, event.y, 24, '#ffd87a', 260);
        this.spawnRing(event.x, event.y, 14, 98, '#ffd87a', 0.48, 3.6);
        this.spawnText(
          166,
          Math.max(706, event.y - 10),
          dmg > 0 ? `贯穿钟芯！-${dmg}` : '贯穿钟芯！',
          '#fff4c2',
          1.22,
          1.15,
        );
        break;
      }
      case 'belfry-dual-ball': {
        const isSpawn = Math.round(event.value) === 1;
        this.spawnBurst(event.x, event.y, 18, '#ff5c72', 220);
        this.spawnRing(event.x, event.y, 14, 86, '#ffd87a', 0.46, 3.2);
        this.spawnText(
          166,
          isSpawn ? 746 : 762,
          isSpawn ? '时骸共鸣 · 实体双球！' : '红月直撞 +25% · +6币！',
          '#ffd87a',
          1.12,
          1.15,
        );
        break;
      }
      case 'dungeon-chest-spawn': {
        this.spawnRing(event.x, event.y, 10, 42, '#ffbe55', 0.36, 2.6);
        break;
      }
      case 'dungeon-chest-hit': {
        const remaining = Math.round(event.value);
        const broke = Math.round(event.secondaryValue);
        this.spawnBurst(event.x, event.y, 9, '#ffbe55', 145);
        this.spawnText(
          event.x,
          event.y - 16,
          broke >= 2 ? `附魔破2锁 (${remaining})` : `破锁 (${remaining})`,
          '#ffd56b',
          0.9,
          0.65,
        );
        break;
      }
      case 'dungeon-chest-unseal': {
        const mode = Math.round(event.secondaryValue);
        this.spawnBurst(event.x, event.y, 20, '#ffd56b', 230);
        this.spawnRing(event.x, event.y, 12, 64, '#ffd56b', 0.42, 3.4);
        const label =
          mode === 1
            ? '幽灵副球 12s!'
            : mode === 2
              ? '秘宝爆裂 +8币!'
              : mode === 3
                ? '圣泉 +0.5心'
                : '圣泉破防震荡!';
        const color = mode === 3 ? '#6ec8ff' : mode === 1 ? '#d6a4ff' : '#ffd56b';
        this.spawnText(event.x, event.y - 20, label, color, 1.12, 1.1);
        break;
      }
      case 'prism-laser-fire': {
        const hits = Math.round(event.value);
        const lits = Math.round(event.secondaryValue);
        this.spawnBurst(event.x, event.y, 12, '#6ec8ff', 180);
        this.spawnRing(event.x, event.y, 10, 52, '#6ec8ff', 0.34, 2.6, 'ring');
        this.spawnRing(event.x, event.y, 6, 36, '#e5f9ff', 0.26, 2.0, 'ring');
        if (hits > 0 || lits > 0) {
          this.spawnText(
            event.x,
            event.y - 18,
            lits > 0 ? `晶石共振 · 亮${lits}靶!` : `晶石共振 ×${hits}`,
            '#b8eeff',
            0.94,
            0.75,
          );
        }
        break;
      }
      case 'gravity-well-pulse': {
        this.spawnBurst(event.x, event.y, 8, '#c490ff', 150);
        this.spawnRing(event.x, event.y, 12, 36, '#e2c06b', 0.26, 2.2);
        break;
      }
      case 'forge-anvil-hit': {
        const heat = Math.round(event.value);
        const maxHeat = Math.max(3, Math.round(event.secondaryValue));
        this.spawnBurst(event.x, event.y, 10, '#ffd166', 195);
        this.spawnBurst(event.x, event.y, 6, '#ff8c2e', 145);
        this.spawnRing(event.x, event.y, 10, 40, '#ff8c2e', 0.26, 2.4, 'starburst');
        this.spawnText(event.x, event.y - 18, `余温锻打 ${heat}/${maxHeat}`, '#ffd166', 0.9, 0.7);
        break;
      }
      case 'forge-anvil-slam': {
        const val = Math.round(event.value);
        const hits = Math.round(event.secondaryValue);
        this.skillFlash = Math.max(this.skillFlash, 0.45);
        this.spawnBurst(event.x, event.y, 18, '#ffd166', 245);
        this.spawnBurst(event.x, event.y, 10, '#ff8c2e', 185);
        // Dual concentric molten-gold shockwave ripples + short blazing forged cross-flash (zero shadowBlur)
        this.spawnRing(event.x, event.y, 14, 88, '#ff8c2e', 0.44, 3.6, 'ring');
        this.spawnRing(event.x, event.y, 10, 62, '#ffd166', 0.36, 2.8, 'ring');
        this.spawnRing(event.x, event.y, 8, 48, '#fff6d1', 0.24, 3.0, 'starburst');
        this.spawnText(
          event.x,
          event.y - 20,
          hits > 0 ? `锻炉震荡！-${val}` : `锻炉震荡 +${val}能`,
          '#ffd166',
          1.12,
          1.05,
        );
        break;
      }
      case 'guard-post-counter': {
        const val = Math.round(event.value);
        const hitEnemy = Math.round(event.secondaryValue) > 0;
        this.spawnBurst(event.x, event.y, 8, '#ff8c2e', 150);
        this.spawnRing(event.x, event.y, 10, 34, '#ffd166', 0.24, 2.2);
        this.spawnText(
          event.x,
          event.y - 16,
          hitEnemy ? `火星反击 -${val}` : `炙铁充能 +${val}`,
          '#ffd166',
          0.9,
          0.65,
        );
        break;
      }
      default:
        break;
    }
  }

  update(dt: number): void {
    if (this.skillFlash > 0) {
      this.skillFlash = Math.max(0, this.skillFlash - dt * 6);
    }
    if (this.ultOverlayTimer > 0) {
      this.ultOverlayTimer = Math.max(0, this.ultOverlayTimer - dt);
    }
    if (this.damageEdgeFlash > 0) {
      this.damageEdgeFlash = Math.max(0, this.damageEdgeFlash - dt * 3.4);
    }
    if (this.drainBottomFlash > 0) {
      this.drainBottomFlash = Math.max(0, this.drainBottomFlash - dt * 3.2);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) {
        this.shakeIntensity = 0;
      }
    }
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
    }
    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i]!;
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
      }
    }
    for (const pool of [this.texts, this.screenTexts]) {
      for (let i = 0; i < pool.length; i += 1) {
        const t = pool[i]!;
        if (!t.active) continue;
        t.life -= dt;
        if (t.life <= 0) {
          t.active = false;
          continue;
        }
        t.age += dt;
        if (t.popTimer > 0) {
          t.popTimer = Math.max(0, t.popTimer - dt);
        }
        t.y += t.vy * dt;
      }
    }
  }

  renderPlayfieldEffects(
    ctx: CanvasRenderingContext2D,
    sim: RoomSimulation,
    glowCache?: OffscreenGlowCache,
  ): void {
    if (this.skillFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 190, 85, ${(this.skillFlash * 0.22).toFixed(3)})`;
      ctx.fillRect(0, 0, sim.layout.width, sim.layout.worldHeight);
      ctx.restore();
    }

    // 0.45s same-deck ultimate ceremony: brief veil + crisp flash + expanding Leader Element Miniature Crest Ripple
    if (this.ultOverlayTimer > 0) {
      const progress = 1 - this.ultOverlayTimer / Math.max(0.01, this.ultOverlayDuration);
      const easeOut = 1 - (1 - progress) * (1 - progress);
      const deckTop = this.ultOverlayDeckY;
      const deckHeight = DECK_SPLIT_Y;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, deckTop, sim.layout.width, deckHeight);
      ctx.clip();

      // Subtle same-deck dim veil decays within first 62% so playfield stays crystal-clear
      if (progress < 0.65) {
        const vp = progress / 0.65;
        const darkAlpha = (1 - vp) * (1 - vp) * 0.44;
        ctx.fillStyle = `rgba(12, 8, 22, ${darkAlpha.toFixed(3)})`;
        ctx.fillRect(0, deckTop, sim.layout.width, deckHeight);
      }

      if (progress < 0.2) {
        const flashAlpha = (1 - progress / 0.2) * 0.32;
        ctx.fillStyle = `rgba(255, 250, 236, ${flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, deckTop, sim.layout.width, deckHeight);
      }

      const outerR = 24 + 190 * easeOut;
      const innerR = Math.max(2, outerR * 0.56);
      const ringAlpha = (1 - progress) * 0.68;
      const grad = ctx.createRadialGradient(
        this.ultOriginX,
        this.ultOriginY,
        innerR,
        this.ultOriginX,
        this.ultOriginY,
        outerR,
      );
      grad.addColorStop(0, hexToRgba(this.ultColor, 0));
      grad.addColorStop(0.58, hexToRgba(this.ultColor, ringAlpha * 0.44));
      grad.addColorStop(0.86, hexToRgba(this.ultAccentColor, ringAlpha * 0.85));
      grad.addColorStop(1, hexToRgba(this.ultAccentColor, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(this.ultOriginX, this.ultOriginY, outerR, 0, Math.PI * 2);
      ctx.fill();

      // Expanding Leader Element Miniature Crest (additive glow + crisp translucent geometric seal)
      const crestR = 22 + 116 * easeOut;
      const crestAlpha = Math.max(0, (1 - progress) * (1 - progress * 0.35));
      if (glowCache && crestAlpha > 0.04) {
        drawAdditiveGlow(
          ctx,
          glowCache,
          this.ultOriginX,
          this.ultOriginY,
          this.ultColor,
          crestR * 1.12,
          crestAlpha * 0.42,
        );
      }

      ctx.save();
      ctx.translate(this.ultOriginX, this.ultOriginY);
      ctx.rotate(easeOut * 0.48);
      ctx.globalAlpha = crestAlpha * 0.82;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer & inner precision engraved seal rings
      ctx.strokeStyle = this.ultColor;
      ctx.lineWidth = Math.max(1.2, 3.0 * (1 - progress * 0.5));
      ctx.beginPath();
      ctx.arc(0, 0, crestR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = this.ultAccentColor;
      ctx.lineWidth = Math.max(0.9, 1.6 * (1 - progress * 0.4));
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      // Element-specific geometric emblem silhouette
      const elem = this.ultElement;
      const points = elem === 'water' ? 6 : elem === 'leaf' ? 4 : 8;
      ctx.beginPath();
      for (let i = 0; i < points * 2; i += 1) {
        const a = (i * Math.PI) / points - Math.PI / 2;
        const rad =
          i % 2 === 0
            ? crestR * (elem === 'leaf' ? 0.94 : 0.96)
            : crestR * (elem === 'fire' ? 0.44 : elem === 'water' ? 0.56 : 0.36);
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = this.ultAccentColor;
      ctx.lineWidth = Math.max(1.1, 2.3 * (1 - progress * 0.45));
      ctx.stroke();

      // 4 cardinal accent beads on seal perimeter
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(
          Math.cos(a) * crestR,
          Math.sin(a) * crestR,
          Math.max(1.4, 3.2 * (1 - progress * 0.5)),
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = '#fff9e6';
        ctx.fill();
      }
      ctx.restore();

      ctx.restore();
    }

    // Expanding shockwave hit-rings, erupting spike volleys, starburst break waves & counter-rune rings
    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i]!;
      if (!r.active) continue;
      const progress = 1 - Math.max(0, r.life / r.maxLife);
      const eased = 1 - (1 - progress) * (1 - progress);
      const curRadius = r.startRadius + (r.endRadius - r.startRadius) * eased;
      const alpha = (1 - progress) * 0.86;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (r.style === 'starburst') {
        // Sharp 4-point starburst impact wave for break interrupts & heavy crits
        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.rotate(Math.PI / 4 + progress * 0.25);
        const outer = curRadius * 1.15;
        const inner = curRadius * 0.26;
        ctx.beginPath();
        for (let s = 0; s < 8; s += 1) {
          const a = (s * Math.PI) / 4;
          const d = s % 2 === 0 ? outer : inner;
          const px = Math.cos(a) * d;
          const py = Math.sin(a) * d;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1.2, r.lineWidth * (1 - progress * 0.55));
        ctx.stroke();

        // Secondary crisp inner white burst cross
        ctx.beginPath();
        for (let s = 0; s < 4; s += 1) {
          const a = (s * Math.PI) / 2;
          ctx.moveTo(Math.cos(a) * (inner * 0.65), Math.sin(a) * (inner * 0.65));
          ctx.lineTo(Math.cos(a) * (outer * 0.92), Math.sin(a) * (outer * 0.92));
        }
        ctx.strokeStyle = '#fff8e6';
        ctx.lineWidth = Math.max(1.0, 2.0 * (1 - progress * 0.5));
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();

        // Crisp shockwave perimeter
        ctx.beginPath();
        ctx.arc(r.x, r.y, curRadius * 0.84, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1, r.lineWidth * 0.65 * (1 - progress * 0.5));
        ctx.stroke();
      } else if (r.style === 'spikes') {
        // 6 short 3D beveled ground-spike silhouettes erupting radially around the triggered pressure plate
        const spikeLen = (1 - progress * 0.35) * 10.5;
        const spikeHalfW = 2.6;
        for (let s = 0; s < 6; s += 1) {
          const a = (s * Math.PI) / 3 + 0.25;
          const bx = r.x + Math.cos(a) * (curRadius * 0.78);
          const by = r.y + Math.sin(a) * (curRadius * 0.78);
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(a);
          // Contact shadow wedge
          ctx.fillStyle = 'rgba(8, 6, 14, 0.55)';
          ctx.beginPath();
          ctx.moveTo(1.2, -spikeHalfW + 1.4);
          ctx.lineTo(spikeLen + 1.2, 1.4);
          ctx.lineTo(1.2, spikeHalfW + 1.4);
          ctx.closePath();
          ctx.fill();
          // Lit upper facet of spike
          ctx.fillStyle = '#fff6dc';
          ctx.beginPath();
          ctx.moveTo(0, -spikeHalfW);
          ctx.lineTo(spikeLen, 0);
          ctx.lineTo(0, 0);
          ctx.closePath();
          ctx.fill();
          // Shaded lower facet of spike
          ctx.fillStyle = r.color;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(spikeLen, 0);
          ctx.lineTo(0, spikeHalfW);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        // Accompanying crisp ground shockwave ripple
        ctx.beginPath();
        ctx.arc(r.x, r.y, curRadius, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1, r.lineWidth * (1 - progress * 0.6));
        ctx.stroke();
      } else if (r.style === 'rune') {
        // Rotating 6-segment theme-colored counter-rune dispel wave (zero setLineDash)
        drawRotatingRuneSegments(
          ctx,
          r.x,
          r.y,
          curRadius,
          6,
          progress * 2.4,
          0.56,
          r.color,
          Math.max(1.2, r.lineWidth * (1 - progress * 0.45)),
          '#fff8e6',
          1.8 * (1 - progress * 0.5),
        );
      } else {
        ctx.beginPath();
        ctx.arc(r.x, r.y, curRadius, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1, r.lineWidth * (1 - progress * 0.6));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  renderWorldHud(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
    // World-space floating numbers & callouts (rendered above overpass & glass glare for clarity)
    for (let i = 0; i < this.texts.length; i += 1) {
      const t = this.texts[i]!;
      if (!t.active) continue;
      const alpha = Math.max(0, Math.min(1, (t.life / t.maxLife) * 1.4));
      const popBoost = t.popTimer > 0 ? 1 + (t.popTimer / 0.16) * 0.22 : 1;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(13 * t.scale * popBoost)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#2d1f36';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // Optional ?debug=1 physics wireframe overlay
    if (sim.wireframe) {
      this.renderWireframe(ctx, sim);
    }
  }

  render(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
    this.renderPlayfieldEffects(ctx, sim);
    this.renderWorldHud(ctx, sim);
  }

  /**
   * Renders viewport-anchored red damage flashes, non-blocking wave transition banners,
   * and offscreen attack/drain callouts in screen space (after world camera translation is restored).
   */
  renderScreenOverlay(
    ctx: CanvasRenderingContext2D,
    sim: RoomSimulation,
    suppressTopCue = false,
  ): void {
    const w = sim.layout.width;
    const h = sim.camera.viewportHeight;

    // Non-blocking continuous-wave transition banner in the unified top slot (zero shadowBlur, zero setLineDash)
    const showWaveBanner = sim.waveTransitionTimer > 0 && Boolean(sim.waveBannerText);
    if (showWaveBanner) {
      const fadeIn = Math.min(1, (1.8 - sim.waveTransitionTimer) / 0.2);
      const fadeOut = Math.min(1, sim.waveTransitionTimer / 0.25);
      const bannerAlpha = Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut)));
      const isBossIncoming = sim.waveIndex === 1;
      const bw = 236;
      const bh = 26;
      const bx = (w - bw) * 0.5;
      const by = 8;
      const borderCol = isBossIncoming ? '#ff7b6b' : '#5bd1a4';
      ctx.save();
      ctx.globalAlpha = bannerAlpha;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 13);
      ctx.fillStyle = isBossIncoming ? 'rgba(54, 18, 30, 0.92)' : 'rgba(22, 46, 38, 0.92)';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = borderCol;
      ctx.stroke();

      ctx.font = '800 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isBossIncoming ? '#ffd8d2' : '#d8fff0';
      ctx.fillText(sim.waveBannerText, w * 0.5, by + bh * 0.5 + 0.5);
      ctx.restore();
    }

    const hasCaptureHint = sim.lockedCaptureTargetId !== null && !sim.world.ball.inLaunchLane;
    const hasUpperGuide =
      sim.layout.isTwinDeck &&
      !sim.singleScreen &&
      ((sim.camera.mode !== 'continuous' &&
        sim.camera.activeDeck === 'lower' &&
        sim.enemies.some((e) => e.alive && e.y < DECK_SPLIT_Y) &&
        !sim.enemies.some((e) => e.alive && e.y >= DECK_SPLIT_Y)) ||
        (sim.camera.mode === 'continuous' &&
          sim.enemies.some((e) => e.alive && e.y + e.radius < sim.camera.cameraY + 12)));
    const hasTopCue = showWaveBanner || hasCaptureHint || hasUpperGuide || suppressTopCue;
    const topPlaqueY = sim.singleScreen ? 40 : hasTopCue ? 38 : 9;

    // Beveled arcade-gold Wizard Mode countdown capsule (zero shadowBlur / zero setLineDash)
    const showWizardPill = sim.masterMatrix.wizardActive && sim.masterMatrix.wizardTimer > 0;
    if (showWizardPill) {
      const theme = getTableArtTheme(sim.tableNumber);
      const frac = Math.max(0, Math.min(1, sim.masterMatrix.wizardTimer / 18));
      const pillW = 148;
      const pillH = 22;
      const px = (w - pillW) * 0.5;
      const py = topPlaqueY;
      const hasSaver = sim.masterMatrix.wizardSaverTimer > 0;
      const label = hasSaver
        ? `狂潮 ${sim.masterMatrix.wizardTimer.toFixed(1)}s · 护球`
        : `狂潮 ${sim.masterMatrix.wizardTimer.toFixed(1)}s`;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px + 1, py + 2.5, pillW, pillH, 11);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fill();

      const frameGrad = ctx.createLinearGradient(px, py, px, py + pillH);
      frameGrad.addColorStop(0, '#fff2be');
      frameGrad.addColorStop(0.5, '#ffd166');
      frameGrad.addColorStop(1, theme.metalDark);
      ctx.beginPath();
      ctx.roundRect(px - 1.4, py - 1.4, pillW + 2.8, pillH + 2.8, 12.4);
      ctx.fillStyle = frameGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 11);
      ctx.fillStyle = 'rgba(28, 16, 36, 0.94)';
      ctx.fill();

      const fillW = Math.max(0, (pillW - 4) * frac);
      if (fillW > 2) {
        const barGrad = ctx.createLinearGradient(px, py, px + pillW, py);
        barGrad.addColorStop(0, 'rgba(255, 209, 102, 0.78)');
        barGrad.addColorStop(0.65, hexToRgba(theme.accentBright, 0.62));
        barGrad.addColorStop(1, 'rgba(255, 160, 64, 0.74)');
        ctx.beginPath();
        ctx.roundRect(px + 2, py + 2, fillW, pillH - 4, 9);
        ctx.fillStyle = barGrad;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.roundRect(px + 5, py + 2.2, pillW - 10, pillH * 0.36, 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fill();

      ctx.beginPath();
      ctx.roundRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1, 10.5);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.92)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.font = '800 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(18, 10, 26, 0.88)';
      ctx.strokeText(label, px + pillW * 0.5, py + pillH * 0.5 + 0.5);
      ctx.fillStyle = '#fffdf5';
      ctx.fillText(label, px + pillW * 0.5, py + pillH * 0.5 + 0.5);
      ctx.restore();
    }

    // Beveled tabletop-metallic Enchanted Ball countdown plaque (zero shadowBlur)
    if (sim.ballEnchantTimer > 0 && sim.ballEnchantKind) {
      const theme = getTableArtTheme(sim.tableNumber);
      const frac = Math.max(
        0,
        Math.min(1, sim.ballEnchantTimer / Math.max(1, sim.ballEnchantMaxDuration)),
      );
      const pillW = 136;
      const pillH = 22;
      const px = (w - pillW) * 0.5;
      const py = showWizardPill ? topPlaqueY + 26 : topPlaqueY;
      const accent =
        sim.ballEnchantKind === 'frost-prism'
          ? '#6ec8ff'
          : sim.ballEnchantKind === 'starfall'
            ? '#d6a4ff'
            : sim.ballEnchantKind === 'molten-hammer'
              ? '#ff8c2e'
              : sim.ballEnchantKind === 'chrono-stasis'
                ? '#a879e6'
                : '#4ee28a';
      const label =
        sim.ballEnchantKind === 'frost-prism'
          ? `冰棱附魔 ${sim.ballEnchantTimer.toFixed(1)}s`
          : sim.ballEnchantKind === 'starfall'
            ? `✦ 星陨附魔 ${sim.ballEnchantTimer.toFixed(1)}s`
            : sim.ballEnchantKind === 'molten-hammer'
              ? `熔核重锤 ${sim.ballEnchantTimer.toFixed(1)}s`
              : sim.ballEnchantKind === 'chrono-stasis'
                ? `刹那凝滞 ${sim.ballEnchantTimer.toFixed(1)}s`
                : `毒火附魔 ${sim.ballEnchantTimer.toFixed(1)}s`;

      ctx.save();

      // Subtle soft drop shadow below plaque
      ctx.beginPath();
      ctx.roundRect(px + 1, py + 2.5, pillW, pillH, 11);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fill();

      // Outer beveled metallic frame (bronze / titanium / gilded brass)
      const frameGrad = ctx.createLinearGradient(px, py, px, py + pillH);
      frameGrad.addColorStop(0, theme.metalHighlight);
      frameGrad.addColorStop(0.5, theme.metalLight);
      frameGrad.addColorStop(1, theme.metalDark);
      ctx.beginPath();
      ctx.roundRect(px - 1.2, py - 1.2, pillW + 2.4, pillH + 2.4, 12.2);
      ctx.fillStyle = frameGrad;
      ctx.fill();

      // Dark recessed velvet-obsidian interior
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 11);
      ctx.fillStyle = 'rgba(18, 13, 28, 0.92)';
      ctx.fill();

      // Backlit elemental countdown fill bar
      const fillW = Math.max(0, (pillW - 4) * frac);
      if (fillW > 2) {
        const barGrad = ctx.createLinearGradient(px, py, px, py + pillH);
        barGrad.addColorStop(0, hexToRgba(accent, 0.62));
        barGrad.addColorStop(0.55, hexToRgba(accent, 0.36));
        barGrad.addColorStop(1, hexToRgba(theme.accentDeep, 0.55));
        ctx.beginPath();
        ctx.roundRect(px + 2, py + 2, fillW, pillH - 4, 9);
        ctx.fillStyle = barGrad;
        ctx.fill();
      }

      // Top glossy acrylic catch-light strip
      ctx.beginPath();
      ctx.roundRect(px + 5, py + 2.2, pillW - 10, pillH * 0.36, 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill();

      // Crisp inner elemental glow rim
      ctx.beginPath();
      ctx.roundRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1, 10.5);
      ctx.strokeStyle = hexToRgba(accent, 0.85);
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // High-contrast outlined label text
      ctx.font = '800 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(14, 10, 24, 0.85)';
      ctx.strokeText(label, px + pillW * 0.5, py + pillH * 0.5 + 0.5);
      ctx.fillStyle = '#fffdf5';
      ctx.fillText(label, px + pillW * 0.5, py + pillH * 0.5 + 0.5);
      ctx.restore();
    }

    // Screen-edge red danger pulse on enemy attack or drain
    if (this.damageEdgeFlash > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 86, 86, ${(this.damageEdgeFlash * 0.72).toFixed(3)})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.restore();
    }

    // Extra bottom red gradient flash on drain
    if (this.drainBottomFlash > 0) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, h - 80, 0, h);
      grad.addColorStop(0, 'rgba(255, 76, 76, 0)');
      grad.addColorStop(1, `rgba(255, 76, 76, ${(this.drainBottomFlash * 0.45).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, h - 80, w, 80);
      ctx.restore();
    }

    // Lightweight edge radar for offscreen balls on the opposite deck (zero shadowBlur/setLineDash)
    this.renderOffscreenBallRadar(ctx, sim);

    // Viewport-anchored screen-space floating texts (clamped to current viewport height)
    for (let i = 0; i < this.screenTexts.length; i += 1) {
      const t = this.screenTexts[i]!;
      if (!t.active) continue;
      const alpha = Math.max(0, Math.min(1, (t.life / t.maxLife) * 1.4));
      const clampedY = Math.max(36, Math.min(h - 32, t.y));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(13 * t.scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#23152a';
      ctx.strokeText(t.text, t.x, clampedY);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, clampedY);
      ctx.restore();
    }
  }

  /**
   * Renders lightweight horizontal edge markers tracking offscreen balls on the opposite deck
   * during split multiball (zero shadowBlur, zero ctx.filter, zero setLineDash).
   * - Viewing upper deck: bottom-edge inverted triangles track lower-deck balls; balls entering
   *   the flipper approach zone (y > 1050) pulse warm amber for blind-flip saves.
   * - Viewing lower deck: top-edge triangles track upper-deck balls.
   */
  private renderOffscreenBallRadar(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
    if (!sim.layout.isTwinDeck || sim.singleScreen || sim.camera.mode === 'continuous') return;
    const w = sim.layout.width;
    const h = sim.camera.viewportHeight;
    const viewingUpper = sim.camera.activeDeck === 'upper';

    let offscreenCount = 0;
    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (b.respawnTimer > 0 || b.inLaunchLane) continue;
      if (viewingUpper ? b.y >= DECK_SPLIT_Y : b.y < DECK_SPLIT_Y) {
        offscreenCount += 1;
      }
    }
    if (offscreenCount === 0) return;

    const theme = getTableArtTheme(sim.tableNumber);
    const pulse = 0.78 + 0.22 * Math.sin(sim.elapsedSeconds * 16);

    ctx.save();
    // Subtle edge track strip
    ctx.fillStyle = hexToRgba(viewingUpper ? theme.accent : theme.accentBright, 0.2);
    ctx.fillRect(14, viewingUpper ? h - 3.5 : 1, w - 28, 2.5);

    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (b.respawnTimer > 0 || b.inLaunchLane) continue;
      const isOffscreen = viewingUpper ? b.y >= DECK_SPLIT_Y : b.y < DECK_SPLIT_Y;
      if (!isOffscreen) continue;

      const bx = Math.max(18, Math.min(w - 18, b.x));
      const inFlipperZone = viewingUpper && b.y > 1050;
      const halfW = inFlipperZone ? 7.5 : 5.5;

      if (viewingUpper) {
        if (inFlipperZone) {
          ctx.fillStyle = `rgba(255, 190, 85, ${(0.55 * pulse).toFixed(3)})`;
          ctx.fillRect(bx - 14, h - 4, 28, 3);
        }
        ctx.beginPath();
        ctx.moveTo(bx, h - 1.5);
        ctx.lineTo(bx - halfW, h - (inFlipperZone ? 11 : 8.5));
        ctx.lineTo(bx + halfW, h - (inFlipperZone ? 11 : 8.5));
        ctx.closePath();
        ctx.fillStyle = inFlipperZone
          ? `rgba(255, 190, 85, ${pulse.toFixed(3)})`
          : b.isGhost
            ? hexToRgba(theme.accentBright, 0.55)
            : hexToRgba(theme.accentBright, 0.88);
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(18, 10, 26, 0.88)';
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(bx, 1.5);
        ctx.lineTo(bx - halfW, 8.5);
        ctx.lineTo(bx + halfW, 8.5);
        ctx.closePath();
        ctx.fillStyle = b.isGhost ? hexToRgba(theme.accentBright, 0.52) : hexToRgba('#5bd1a4', 0.9);
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(18, 10, 26, 0.88)';
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private renderWireframe(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
    const { layout, world } = sim;
    ctx.save();
    ctx.lineWidth = 1.2;

    // Static walls
    ctx.strokeStyle = 'rgba(91, 209, 164, 0.85)';
    for (const w of layout.walls) {
      ctx.beginPath();
      ctx.moveTo(w.ax, w.ay);
      ctx.lineTo(w.bx, w.by);
      ctx.stroke();
    }

    // One-way gates (solid cyan wire with directional normal ticks)
    ctx.strokeStyle = '#6ec8ff';
    const oneWayGates = [layout.oneWayGate, ...layout.returnRailGates];
    for (const g of oneWayGates) {
      ctx.beginPath();
      ctx.moveTo(g.ax, g.ay);
      ctx.lineTo(g.bx, g.by);
      ctx.stroke();

      const mx = (g.ax + g.bx) * 0.5;
      const my = (g.ay + g.by) * 0.5;
      const nx = g.oneWayNormalX ?? 0;
      const ny = g.oneWayNormalY ?? 0;
      if (nx !== 0 || ny !== 0) {
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + nx * 7, my + ny * 7);
        ctx.stroke();
      }
    }

    // Post caps
    ctx.strokeStyle = 'rgba(255, 248, 236, 0.75)';
    for (const cap of layout.postCaps) {
      ctx.beginPath();
      ctx.arc(cap.x, cap.y, cap.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Dynamic colliders
    for (const col of world.dynamicColliders) {
      if (col.active === false) continue;
      ctx.strokeStyle = col.isSensor ? '#b58cff' : '#ffbe55';
      ctx.beginPath();
      if (col.kind === 'circle') {
        ctx.arc(col.x, col.y, col.radius, 0, Math.PI * 2);
      } else {
        ctx.moveTo(col.ax, col.ay);
        ctx.lineTo(col.bx, col.by);
      }
      ctx.stroke();
    }

    // Ball velocity vector
    const { ball } = world;
    if (ball.respawnTimer <= 0) {
      ctx.strokeStyle = '#ff7b6b';
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x + ball.vx * 0.06, ball.y + ball.vy * 0.06);
      ctx.stroke();
    }

    ctx.restore();
  }
}
