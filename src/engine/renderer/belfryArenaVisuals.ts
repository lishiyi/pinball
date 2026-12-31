import type {
  BelfryBossState,
  BelfryDestroyedFixture,
  BelfryPhaseFixture,
} from '../simulation/types';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import { hexToRgba } from './playfieldInserts';

const INK = '#181424';

function drawSawtoothBladeRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  teeth: number,
  angle: number,
  fill: string,
  stroke: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const aTip = ((i + 0.35) / teeth) * Math.PI * 2;
    const aBack = ((i + 0.72) / teeth) * Math.PI * 2;
    const rIn = radius * 0.78;
    const rOut = radius * 1.18;
    if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    else ctx.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    ctx.lineTo(Math.cos(aTip) * rOut, Math.sin(aTip) * rOut);
    ctx.lineTo(Math.cos(aBack) * rIn, Math.sin(aBack) * rIn);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function renderDestroyedFixtureCrater(
  ctx: CanvasRenderingContext2D,
  crater: BelfryDestroyedFixture,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius, kind, destroyedInPhase } = crater;
  const emberPulse = 0.45 + 0.55 * Math.sin(elapsedSeconds * 3.2 + x * 0.1);
  const glowColor = destroyedInPhase === 3 ? '#ff4d63' : '#a879e6';

  if (kind === 'saucer_shell') {
    // Cracked crimson eclipse halo framing the mutated right Crimson Altar saucer
    drawAdditiveGlow(ctx, glowCache, x, y, '#ff4d63', radius * 1.9, 0.22 + emberPulse * 0.1);
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 6; i += 1) {
      const a = elapsedSeconds * 0.8 + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (radius * 0.92), Math.sin(a) * (radius * 0.92));
      ctx.lineTo(Math.cos(a + 0.16) * (radius * 1.24), Math.sin(a + 0.16) * (radius * 1.24));
      ctx.lineTo(Math.cos(a + 0.34) * (radius * 0.98), Math.sin(a + 0.34) * (radius * 0.98));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 84, 108, 0.48)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 216, 122, 0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Recessed scorched crater / shattered divider socket
  drawAdditiveGlow(ctx, glowCache, x, y, glowColor, radius * 1.5, 0.11 + emberPulse * 0.06);
  ctx.save();
  ctx.translate(x, y);

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 7, 14, 0.72)';
  ctx.fill();
  ctx.strokeStyle = hexToRgba(glowColor, 0.35 + emberPulse * 0.18);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Jagged radial fracture spokes
  const spokes = kind === 'divider' ? 4 : 6;
  ctx.strokeStyle = hexToRgba(destroyedInPhase === 3 ? '#ffd87a' : '#c58aff', 0.42);
  ctx.lineWidth = 1.1;
  for (let i = 0; i < spokes; i += 1) {
    const a = (i / spokes) * Math.PI * 2 + 0.35;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (radius * 0.25), Math.sin(a) * (radius * 0.25));
    ctx.lineTo(Math.cos(a + 0.12) * (radius * 0.65), Math.sin(a + 0.12) * (radius * 0.65));
    ctx.lineTo(Math.cos(a) * (radius * 1.15), Math.sin(a) * (radius * 1.15));
    ctx.stroke();
  }

  // Broken rubble pebbles around rim
  for (let i = 0; i < 3; i += 1) {
    const a = i * 2.1 + 0.5;
    const rx = Math.cos(a) * (radius * 0.62);
    const ry = Math.sin(a) * (radius * 0.62);
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#2c293d';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.restore();
}

function renderPhaseFixture(
  ctx: CanvasRenderingContext2D,
  fixture: BelfryPhaseFixture,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius, kind, emergeProgress, pulse, overchargeActive } = fixture;
  // Spring-pop rise scale (0.25 -> 1.08 -> 1.0)
  const t = Math.max(0, Math.min(1, emergeProgress));
  const scale = t < 1 ? 0.25 + 0.83 * Math.sin(t * Math.PI * 0.65) : 1;
  const hitBoost = 1 + pulse * 0.12;
  const finalScale = Math.max(0.2, scale * hitBoost);

  if (kind === 'sawtooth_post') {
    const warnPulse = overchargeActive ? 0.5 + 0.5 * Math.sin(elapsedSeconds * 18) : 0;
    const glowCol = overchargeActive ? '#ffd87a' : '#a879e6';
    drawAdditiveGlow(
      ctx,
      glowCache,
      x,
      y,
      glowCol,
      radius * (overchargeActive ? 2.8 : 2.0),
      (overchargeActive ? 0.34 + warnPulse * 0.22 : 0.16) + pulse * 0.22,
    );

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(finalScale, finalScale);

    // Expanding overcharge telegraph ring
    if (overchargeActive) {
      const ringR = radius + 4 + warnPulse * 7;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba('#ffd87a', 0.65 + warnPulse * 0.3);
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // Contact shadow
    ctx.beginPath();
    ctx.arc(2, 3, radius * 1.02, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();

    // Rotating sawtooth gear blades
    const spinSpeed = overchargeActive ? 8.5 : 2.4;
    const dir = x < 166 ? -1 : 1;
    drawSawtoothBladeRing(
      ctx,
      0,
      0,
      radius,
      8,
      dir * elapsedSeconds * spinSpeed,
      overchargeActive ? '#5a2f52' : '#2d2346',
      overchargeActive ? '#ffd87a' : '#c58aff',
    );

    // Metallic hub dome
    const hubGrad = ctx.createRadialGradient(-2.5, -2.5, 1, 0, 0, radius * 0.72);
    hubGrad.addColorStop(0, overchargeActive ? '#fff5c8' : '#e6d4ff');
    hubGrad.addColorStop(0.5, overchargeActive ? '#ff9d4d' : '#a879e6');
    hubGrad.addColorStop(1, '#261a3c');
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Center rivet spark
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = overchargeActive ? '#fff7d6' : '#d6b26e';
    ctx.fill();
    ctx.restore();
    return;
  }

  // P3 Astral Obelisk crystal pylon
  const obeliskPulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 7.5 + x * 0.05);
  drawAdditiveGlow(
    ctx,
    glowCache,
    x,
    y,
    '#ff4d63',
    radius * 2.4,
    0.22 + obeliskPulse * 0.1 + pulse * 0.28,
  );

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(finalScale, finalScale);

  // Contact shadow
  ctx.beginPath();
  ctx.arc(2, 3, radius * 0.98, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.fill();

  // Octagonal crimson-gold crystal prism
  ctx.rotate(elapsedSeconds * 0.65 * (x < 166 ? -1 : 1));
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const rr = i % 2 === 0 ? radius * 1.1 : radius * 0.88;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  const prismGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, radius * 1.05);
  prismGrad.addColorStop(0, '#fff4cf');
  prismGrad.addColorStop(0.45, '#ff5c72');
  prismGrad.addColorStop(1, '#4c1026');
  ctx.fillStyle = prismGrad;
  ctx.fill();
  ctx.strokeStyle = '#ffd87a';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner bright star core
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = '#fff5d6';
  ctx.fill();
  ctx.restore();
}

/**
 * Renders destroyed Table 5 fixture craters and active dynamic P2/P3 phase fixtures,
 * plus the P3 upper-midfield Eclipse Squeeze warning halo.
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderBelfryPhaseFixturesAndCraters(
  ctx: CanvasRenderingContext2D,
  belfry: BelfryBossState | null,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  if (!belfry) return;

  for (let i = 0; i < belfry.destroyedFixtures.length; i += 1) {
    renderDestroyedFixtureCrater(ctx, belfry.destroyedFixtures[i]!, elapsedSeconds, glowCache);
  }

  for (let i = 0; i < belfry.phaseFixtures.length; i += 1) {
    renderPhaseFixture(ctx, belfry.phaseFixtures[i]!, elapsedSeconds, glowCache);
  }

  // P3 Upper-midfield Blood-Moon Eclipse Squeeze halo around Boss sanctuary
  if (belfry.phase === 3 && belfry.p3EclipseSqueezeIntensity > 0.05) {
    const inten = belfry.p3EclipseSqueezeIntensity;
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 11.5);
    const r = 138 - inten * 24 + pulse * 4;
    ctx.save();
    // Constricting crimson eclipse arcs (3 segmented solid arcs, zero setLineDash)
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const a0 = elapsedSeconds * 1.45 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(166, 796, r, a0, a0 + 1.25);
      ctx.strokeStyle = hexToRgba('#ff4d63', (0.28 + pulse * 0.22) * inten);
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(166, 796, r, a0 + 0.18, a0 + 1.05);
      ctx.strokeStyle = hexToRgba('#ffd87a', (0.24 + pulse * 0.2) * inten);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }
}
