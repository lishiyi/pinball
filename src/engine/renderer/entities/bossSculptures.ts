import type { TableNumber } from '../../../data/biomes';
import type { SimEnemy } from '../../tableSimulation';
import { renderBelfryBossSculpture } from '../belfryRenderer';
import { drawExpressiveEyes, drawSculptedBody } from '../miniaturePrimitives';
import { drawRotatingRuneSegments, hexToRgba, type TableArtTheme } from '../playfieldInserts';
import { resolveEyeState } from './enemySculptures';

const INK = '#1c1226';

/**
 * Renders 3-stage mechanical damage fractures across Boss miniatures based on HP ratio:
 * - > 0.66: pristine coat
 * - 0.33..0.66: subtle dark + faint core hairline cracks
 * - <= 0.33: blazing core-lit fissures radiating high-tension critical energy
 */
export function renderBossDamageCracks(
  ctx: CanvasRenderingContext2D,
  r: number,
  hpRatio: number,
  coreColor: string,
  elapsedSeconds: number,
): void {
  if (hpRatio > 0.66) return;
  const critical = hpRatio <= 0.33;
  const flicker = critical ? 0.72 + 0.28 * Math.sin(elapsedSeconds * 16) : 0.42;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawFissures = (stroke: string, width: number) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.52);
    ctx.lineTo(r * 0.32, -r * 0.22);
    ctx.lineTo(r * 0.18, r * 0.04);
    ctx.lineTo(r * 0.44, r * 0.26);
    ctx.moveTo(-r * 0.46, r * 0.06);
    ctx.lineTo(-r * 0.22, r * 0.18);
    ctx.lineTo(-r * 0.34, r * 0.42);
    if (critical) {
      ctx.moveTo(-r * 0.16, -r * 0.34);
      ctx.lineTo(0, -r * 0.08);
      ctx.lineTo(r * 0.18, r * 0.04);
      ctx.moveTo(-r * 0.22, r * 0.18);
      ctx.lineTo(r * 0.08, r * 0.34);
    }
    ctx.stroke();
  };

  drawFissures('rgba(10, 6, 16, 0.88)', critical ? 2.8 : 2.1);
  drawFissures(hexToRgba(coreColor, flicker), critical ? 1.75 : 0.95);
  if (critical) {
    drawFissures('rgba(255, 250, 232, 0.85)', 0.75);
  }

  ctx.restore();
}

/**
 * Renders the 4 articulated centerpiece Boss sculptures with animated parts
 * and 3-stage HP damage fractures (>66% / 33–66% / <=33%).
 */
export function renderBossFigurine(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  theme: TableArtTheme,
  tableNumber: TableNumber,
  isCharging: boolean,
  elapsedSeconds: number,
  phaseOffset: number,
  belfryPhase?: 1 | 2 | 3,
): void {
  const r = enemy.radius;
  const hpRatio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 1;
  const eyeState = resolveEyeState(enemy, isCharging);
  const sway = Math.sin(elapsedSeconds * 2.4 + phaseOffset) * 0.06;

  if (enemy.creatureId === 'boss_clockwork_lord' || tableNumber === 5) {
    renderBelfryBossSculpture(
      ctx,
      enemy,
      theme,
      elapsedSeconds,
      phaseOffset,
      eyeState,
      belfryPhase,
    );
    return;
  }

  if (enemy.creatureId === 'boss_gem_tortoise' || tableNumber === 2) {
    // === TABLE 2 BOSS: Crystal Prism Monarch ===
    drawRotatingRuneSegments(
      ctx,
      0,
      0,
      r * 0.98,
      6,
      elapsedSeconds * 0.45,
      0.52,
      theme.metalHighlight,
      2.2,
      '#e5f9ff',
      1.8,
    );

    ctx.save();
    ctx.rotate(elapsedSeconds * 0.28);
    drawSculptedBody(ctx, {
      x: 0,
      y: 0,
      radius: r * 0.86,
      color: '#4fc3f7',
      theme,
      shape: 'gem',
      glossAlpha: 0.68,
    });
    ctx.strokeStyle = 'rgba(232, 252, 255, 0.78)';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 6; i += 1) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
      ctx.stroke();
    }
    ctx.restore();

    drawSculptedBody(ctx, {
      x: 0,
      y: 0.5,
      radius: r * 0.56,
      color: '#7ce0ff',
      theme,
      shape: 'octagon',
      glossAlpha: 0.72,
    });
    drawExpressiveEyes(ctx, {
      x: 0,
      y: 1.5,
      spacing: r * 0.52,
      radius: Math.max(2.6, r * 0.13),
      state: eyeState,
      elapsedSeconds,
      phaseOffset,
      fierce: true,
    });

    for (let i = 0; i < 3; i += 1) {
      const a = -elapsedSeconds * 1.15 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * (r * 0.95);
      const sy = Math.sin(a) * (r * 0.95);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -5.2);
      ctx.lineTo(3.4, 0);
      ctx.lineTo(0, 5.2);
      ctx.lineTo(-3.4, 0);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#e5f9ff' : '#ffbae6';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.0;
      ctx.stroke();
      ctx.restore();
    }

    renderBossDamageCracks(ctx, r * 0.84, hpRatio, '#6ec8ff', elapsedSeconds);
    return;
  }

  if (enemy.creatureId === 'boss_star_dragon' || tableNumber === 3) {
    // === TABLE 3 BOSS: Celestial Zodiac Star Monarch ===
    drawRotatingRuneSegments(
      ctx,
      0,
      0,
      r * 1.0,
      8,
      elapsedSeconds * 0.42,
      0.56,
      '#e2c06b',
      2.2,
      '#fff2c4',
      1.7,
    );
    drawRotatingRuneSegments(ctx, 0, 0, r * 0.82, 4, -elapsedSeconds * 0.68, 0.62, '#c490ff', 1.8);

    const wingFlap = Math.sin(elapsedSeconds * 3.2 + phaseOffset) * 0.1;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * r * 0.56, -r * 0.08);
      ctx.rotate(dir * (0.2 + wingFlap));
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.25);
      ctx.lineTo(dir * r * 0.52, -r * 0.54);
      ctx.lineTo(dir * r * 0.38, r * 0.22);
      ctx.lineTo(0, r * 0.18);
      ctx.closePath();
      ctx.fillStyle = '#8b6be0';
      ctx.fill();
      ctx.strokeStyle = '#ffe58f';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();
    }

    drawSculptedBody(ctx, {
      x: 0,
      y: 0.8,
      radius: r * 0.72,
      color: '#9c8bff',
      theme,
      shape: 'sphere',
      glossAlpha: 0.62,
    });

    ctx.save();
    ctx.rotate(sway * 0.8);
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, -r * 0.5);
    ctx.lineTo(-r * 0.34, -r * 1.04);
    ctx.lineTo(-r * 0.12, -r * 0.74);
    ctx.lineTo(0, -r * 1.15);
    ctx.lineTo(r * 0.12, -r * 0.74);
    ctx.lineTo(r * 0.34, -r * 1.04);
    ctx.lineTo(r * 0.48, -r * 0.5);
    ctx.closePath();
    const crownG = ctx.createLinearGradient(0, -r * 1.15, 0, -r * 0.5);
    crownG.addColorStop(0, '#fff5cc');
    crownG.addColorStop(0.55, '#e2c06b');
    crownG.addColorStop(1, '#7d5d22');
    ctx.fillStyle = crownG;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    drawExpressiveEyes(ctx, {
      x: 0,
      y: r * 0.08,
      spacing: r * 0.56,
      radius: Math.max(2.7, r * 0.14),
      state: eyeState,
      elapsedSeconds,
      phaseOffset,
      chargeGlowColor: '#ffd166',
      fierce: true,
    });

    renderBossDamageCracks(ctx, r * 0.74, hpRatio, '#ffe58f', elapsedSeconds);
    return;
  }

  if (enemy.creatureId === 'boss_magma_smith' || tableNumber === 4) {
    // === TABLE 4 BOSS: Molten Core Forge King ===
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * r * 0.72, r * 0.06);
      ctx.rotate(dir * (0.2 + sway * 0.5));
      const armorG = ctx.createLinearGradient(-r * 0.3, -r * 0.4, r * 0.3, r * 0.4);
      armorG.addColorStop(0, '#787e8c');
      armorG.addColorStop(0.5, '#424652');
      armorG.addColorStop(1, '#191b22');
      ctx.beginPath();
      ctx.roundRect(-r * 0.3, -r * 0.44, r * 0.6, r * 0.84, 5);
      ctx.fillStyle = armorG;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -r * 0.24, 2.0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd166';
      ctx.fill();
      ctx.restore();
    }

    drawSculptedBody(ctx, {
      x: 0,
      y: 0.6,
      radius: r * 0.84,
      color: '#3c404b',
      theme,
      shape: 'octagon',
      glossAlpha: 0.4,
    });

    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * r * 0.28, -r * 0.58);
      ctx.quadraticCurveTo(dir * r * 0.88, -r * 0.94, dir * r * 0.76, -r * 1.18);
      ctx.quadraticCurveTo(dir * r * 0.54, -r * 0.8, dir * r * 0.58, -r * 0.42);
      ctx.closePath();
      ctx.fillStyle = '#d97736';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.45;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.66);
    ctx.lineTo(0, -r * 1.06);
    ctx.lineTo(r * 0.24, -r * 0.66);
    ctx.closePath();
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    const furnacePulse = 0.72 + 0.28 * Math.sin(elapsedSeconds * (hpRatio <= 0.33 ? 13 : 5.5));
    const grateW = r * 0.74;
    const grateH = r * 0.42;
    const grateY = r * 0.16;
    const coreG = ctx.createRadialGradient(
      0,
      grateY + grateH * 0.5,
      2,
      0,
      grateY + grateH * 0.5,
      grateW * 0.65,
    );
    coreG.addColorStop(0, `rgba(255, 244, 178, ${furnacePulse.toFixed(3)})`);
    coreG.addColorStop(0.55, `rgba(255, 134, 38, ${(0.82 * furnacePulse).toFixed(3)})`);
    coreG.addColorStop(1, 'rgba(138, 32, 12, 0.92)');
    ctx.beginPath();
    ctx.roundRect(-grateW * 0.5, grateY, grateW, grateH, 4);
    ctx.fillStyle = coreG;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#1b141a';
    ctx.stroke();

    ctx.strokeStyle = '#252830';
    ctx.lineWidth = 1.6;
    for (const bx of [-grateW * 0.22, 0, grateW * 0.22]) {
      ctx.beginPath();
      ctx.moveTo(bx, grateY + 1);
      ctx.lineTo(bx, grateY + grateH - 1);
      ctx.stroke();
    }

    drawExpressiveEyes(ctx, {
      x: 0,
      y: -r * 0.14,
      spacing: r * 0.58,
      radius: Math.max(2.6, r * 0.135),
      state: eyeState === 'idle' ? 'charging' : eyeState,
      elapsedSeconds,
      phaseOffset,
      chargeGlowColor: '#ff962e',
      fierce: true,
    });

    renderBossDamageCracks(ctx, r * 0.82, hpRatio, '#ff8c2e', elapsedSeconds);
    return;
  }

  // === TABLE 1 BOSS: Giant Mushroom Monarch (大菇王) ===
  ctx.save();
  ctx.rotate(sway * 0.6);
  const gillPulse = 0.55 + 0.35 * Math.sin(elapsedSeconds * 4.2 + phaseOffset);
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.08, r * 0.94, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba('#8effc8', 0.42 + gillPulse * 0.28);
  ctx.fill();
  ctx.strokeStyle = '#285e46';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  drawSculptedBody(ctx, {
    x: 0,
    y: r * 0.22,
    radius: r * 0.66,
    color: '#5bd1a4',
    theme,
    shape: 'sphere',
    glossAlpha: 0.46,
  });

  ctx.save();
  ctx.rotate(sway);
  const capG = ctx.createRadialGradient(-r * 0.32, -r * 0.58, 3, 0, -r * 0.28, r * 1.06);
  capG.addColorStop(0, '#ffb4a6');
  capG.addColorStop(0.45, '#ff6e5e');
  capG.addColorStop(1, '#8c2628');

  ctx.beginPath();
  ctx.ellipse(0, -r * 0.18, r * 1.04, r * 0.66, 0, Math.PI, 0);
  ctx.quadraticCurveTo(0, r * 0.04, -r * 1.04, -r * 0.18);
  ctx.closePath();
  ctx.fillStyle = capG;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.fillStyle = '#fff6e4';
  for (const [sx, sy, sr] of [
    [-r * 0.44, -r * 0.42, r * 0.15],
    [r * 0.4, -r * 0.38, r * 0.13],
    [0, -r * 0.58, r * 0.14],
    [-r * 0.16, -r * 0.28, r * 0.09],
  ] as const) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(-r * 0.34, -r * 0.78);
  ctx.lineTo(-r * 0.22, -r * 1.16);
  ctx.lineTo(0, -r * 0.94);
  ctx.lineTo(r * 0.22, -r * 1.16);
  ctx.lineTo(r * 0.34, -r * 0.78);
  ctx.closePath();
  ctx.fillStyle = '#ffbe55';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.35;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -r * 1.16, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = '#e0fff2';
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawExpressiveEyes(ctx, {
    x: 0,
    y: r * 0.24,
    spacing: r * 0.54,
    radius: Math.max(2.6, r * 0.13),
    state: eyeState,
    elapsedSeconds,
    phaseOffset,
  });

  renderBossDamageCracks(ctx, r * 0.84, hpRatio, '#5bd1a4', elapsedSeconds);
}
