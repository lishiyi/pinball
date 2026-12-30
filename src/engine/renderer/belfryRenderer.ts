import type { BelfryBossState, SimEnemy } from '../simulation/types';
import type { TableLayout } from '../tableBuilder';
import type { PhantomPendulumDef } from '../tablePresets';
import {
  drawExpressiveEyes,
  drawSculptedBody,
  type EyeExpressionState,
} from './miniaturePrimitives';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import { hexToRgba, type TableArtTheme } from './playfieldInserts';

const INK = '#181424';

function drawClockworkGearWatermark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  teeth: number,
  strokeStyle: string,
): void {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  const innerR = radius * 0.82;
  const outerR = radius;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.35) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.85) / teeth) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * innerR;
    const y0 = cy + Math.sin(a0) * innerR;
    if (i === 0) ctx.moveTo(x0, y0);
    else ctx.lineTo(x0, y0);
    ctx.lineTo(cx + Math.cos(a1) * outerR, cy + Math.sin(a1) * outerR);
    ctx.lineTo(cx + Math.cos(a2) * outerR, cy + Math.sin(a2) * outerR);
    ctx.lineTo(cx + Math.cos(a3) * innerR, cy + Math.sin(a3) * innerR);
  }
  ctx.closePath();
  ctx.stroke();

  for (let s = 0; s < 4; s += 1) {
    const sa = (s * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(sa) * radius * 0.34, cy + Math.sin(sa) * radius * 0.34);
    ctx.lineTo(cx + Math.cos(sa) * radius * 0.72, cy + Math.sin(sa) * radius * 0.72);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRomanClockDialWatermark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.save();
  // Ultra-low-luminance obsidian clock dial so steel ball, red charge bars & curses stay ultra-high contrast
  ctx.strokeStyle = 'rgba(140, 150, 178, 0.13)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(214, 178, 110, 0.11)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  for (let h = 0; h < 12; h += 1) {
    const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
    const isCardinal = h % 3 === 0;
    const r0 = radius * (isCardinal ? 0.76 : 0.84);
    const r1 = radius * 0.98;
    ctx.strokeStyle = isCardinal ? 'rgba(214, 178, 110, 0.19)' : 'rgba(140, 150, 178, 0.14)';
    ctx.lineWidth = isCardinal ? 2.1 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Subtle midnight hands pointing toward XII
  ctx.strokeStyle = 'rgba(168, 121, 230, 0.14)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - radius * 0.64);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + radius * 0.36, cy - radius * 0.24);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 178, 110, 0.2)';
  ctx.fill();
  ctx.restore();
}

/**
 * Bakes Table 5 (Shadow Belfry) dark obsidian slate baseplate with subtle Roman clock dials,
 * interlocked clockwork gear watermarks, moonlit silver panel seams, and antique purple-gold rivets.
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function drawTable5Surface(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const { width, worldHeight } = layout;
  const cx = layout.playfieldCenterX;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, worldHeight);
  bgGrad.addColorStop(0, '#0f1018');
  bgGrad.addColorStop(0.32, '#131520');
  bgGrad.addColorStop(0.55, '#161824');
  bgGrad.addColorStop(1, '#191b28');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, worldHeight);

  // Subtle recessed dark-slate floor panel seams
  ctx.strokeStyle = 'rgba(140, 150, 178, 0.06)';
  ctx.lineWidth = 1;
  for (let y = 120; y < worldHeight; y += 96) {
    ctx.beginPath();
    ctx.moveTo(layout.bounds.left + 8, y);
    ctx.lineTo(layout.launchLane.dividerX - 8, y);
    ctx.stroke();
  }

  // Interlocked low-luminance gears & Roman clock dials across both decks
  drawClockworkGearWatermark(ctx, 88, 224, 42, 12, 'rgba(140, 150, 178, 0.09)');
  drawClockworkGearWatermark(ctx, 246, 224, 38, 10, 'rgba(168, 121, 230, 0.08)');
  drawRomanClockDialWatermark(ctx, cx, 360, 88);

  drawClockworkGearWatermark(ctx, 96, 868, 44, 12, 'rgba(140, 150, 178, 0.08)');
  drawClockworkGearWatermark(ctx, 234, 886, 36, 10, 'rgba(214, 178, 110, 0.08)');
  drawRomanClockDialWatermark(ctx, cx, 945, 92);

  // Antique purple-gold corner rivets framing upper and lower belfry slabs
  const rivets: readonly [number, number][] = [
    [54, 124],
    [278, 124],
    [54, 520],
    [278, 520],
    [54, 704],
    [278, 704],
    [54, 1110],
    [278, 1110],
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#25283a';
    ctx.fill();
    ctx.strokeStyle = hexToRgba(theme.secondary, 0.34);
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx - 0.8, ry - 0.8, 1.1, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(theme.accentBright, 0.45);
    ctx.fill();
  }
}

/**
 * Renders Table 5's upper-deck Phantom Pendulum pure force field at (166, 392):
 * - Dark silver calibrated swing arc
 * - Swinging metallic rod & antique purple-gold pendulum bob driven by `pendulumPhase`
 * - P1 silver-blue stabilizing halo vs P2/P3 charging purple-gold deflection pulse (Glow Sprite Cache)
 */
export function renderPhantomPendulum(
  ctx: CanvasRenderingContext2D,
  pendulum: PhantomPendulumDef,
  belfry: BelfryBossState | null,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const phase = belfry ? belfry.pendulumPhase : elapsedSeconds * 2.15;
  const deflecting = Boolean(belfry?.pendulumDeflectActive);
  const swingAngle = Math.sin(phase) * 0.68;
  const pivotX = pendulum.x;
  const pivotY = pendulum.y - pendulum.radius * 0.68;
  const rodLen = pendulum.radius * 1.12;
  const bobX = pivotX + Math.sin(swingAngle) * rodLen;
  const bobY = pivotY + Math.cos(swingAngle) * rodLen;

  const auraColor = deflecting ? '#a879e6' : '#80b8f0';
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * (deflecting ? 9.5 : 3.2));
  drawAdditiveGlow(
    ctx,
    glowCache,
    pendulum.x,
    pendulum.y,
    auraColor,
    pendulum.radius * 1.35,
    deflecting ? 0.24 + pulse * 0.14 : 0.14 + pulse * 0.06,
  );

  ctx.save();
  // Outer calibrated dark-silver arc
  ctx.beginPath();
  ctx.arc(pendulum.x, pendulum.y, pendulum.radius, 0, Math.PI * 2);
  ctx.strokeStyle = deflecting ? 'rgba(168, 121, 230, 0.34)' : 'rgba(140, 150, 178, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Calibrated lower swing scale arc
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, rodLen, Math.PI * 0.5 - 0.78, Math.PI * 0.5 + 0.78);
  ctx.strokeStyle = deflecting ? 'rgba(214, 178, 110, 0.55)' : 'rgba(140, 150, 178, 0.42)';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  for (let i = -3; i <= 3; i += 1) {
    const a = Math.PI * 0.5 + i * 0.24;
    const r0 = rodLen - (i === 0 ? 6 : 3.5);
    const r1 = rodLen + (i === 0 ? 5 : 3);
    ctx.beginPath();
    ctx.moveTo(pivotX + Math.cos(a) * r0, pivotY + Math.sin(a) * r0);
    ctx.lineTo(pivotX + Math.cos(a) * r1, pivotY + Math.sin(a) * r1);
    ctx.strokeStyle = i === 0 ? 'rgba(214, 178, 110, 0.75)' : 'rgba(140, 150, 178, 0.45)';
    ctx.lineWidth = i === 0 ? 1.8 : 1.1;
    ctx.stroke();
  }

  // Pivot crown hub
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = '#363b4e';
  ctx.fill();
  ctx.strokeStyle = '#d6b26e';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Metallic pendulum rod
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(bobX, bobY);
  ctx.strokeStyle = '#242838';
  ctx.lineWidth = 4.0;
  ctx.stroke();
  ctx.strokeStyle = '#a4aec9';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Purple-gold weighted bob
  drawAdditiveGlow(
    ctx,
    glowCache,
    bobX,
    bobY,
    deflecting ? '#d6b26e' : '#a879e6',
    22,
    deflecting ? 0.34 : 0.22,
  );
  const bobGrad = ctx.createRadialGradient(bobX - 2.5, bobY - 2.5, 1.2, bobX, bobY, 10);
  bobGrad.addColorStop(0, '#fff2cf');
  bobGrad.addColorStop(0.45, deflecting ? '#d6b26e' : '#a879e6');
  bobGrad.addColorStop(1, '#2d2045');
  ctx.beginPath();
  ctx.arc(bobX, bobY, 9.2, 0, Math.PI * 2);
  ctx.fillStyle = bobGrad;
  ctx.fill();
  ctx.strokeStyle = '#181424';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(bobX, bobY, 4.2, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(240, 216, 168, 0.72)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders Phase 3's open Weakpoint Breach sensor behind Boss with solid rotating arrows
 * (strictly zero setLineDash / zero shadowBlur).
 */
export function renderBelfryWeakpointBreach(
  ctx: CanvasRenderingContext2D,
  belfry: BelfryBossState | null,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  if (!belfry || belfry.weakpointTimer <= 0) return;
  const { x, y } = belfry.weakpointPos;
  const r = belfry.weakpointRadius;
  const frac = Math.max(0, Math.min(1, belfry.weakpointTimer / belfry.weakpointMaxDuration));
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 13);

  drawAdditiveGlow(ctx, glowCache, x, y, '#ffd87a', r * 2.5, 0.36 + pulse * 0.22);
  drawAdditiveGlow(ctx, glowCache, x, y, '#a879e6', r * 1.9, 0.32);

  ctx.save();
  ctx.translate(x, y);

  // Inner luminous breach core
  const coreG = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.92);
  coreG.addColorStop(0, '#fff9e0');
  coreG.addColorStop(0.5, '#d6b26e');
  coreG.addColorStop(1, 'rgba(122, 66, 204, 0.75)');
  ctx.beginPath();
  ctx.arc(0, 0, r * (0.72 + pulse * 0.08), 0, Math.PI * 2);
  ctx.fillStyle = coreG;
  ctx.fill();
  ctx.strokeStyle = '#fff5d6';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Remaining time arc
  ctx.beginPath();
  ctx.arc(0, 0, r + 3.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
  ctx.strokeStyle = '#ffd87a';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // 4 solid rotating inward chevron arrows
  const rot = elapsedSeconds * 3.6;
  for (let i = 0; i < 4; i += 1) {
    const a = rot + (i * Math.PI) / 2;
    ctx.save();
    ctx.rotate(a);
    const tip = r * 0.58;
    const tail = r * 1.15;
    ctx.beginPath();
    ctx.moveTo(tip, 0);
    ctx.lineTo(tail, -4.2);
    ctx.lineTo(tail - 2.6, 0);
    ctx.lineTo(tail, 4.2);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#fff2c2' : '#d8b4ff';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Renders Table 5 True Boss 「时骸钟楼领主」 with 3-phase visual evolution:
 * - Phase 1 (>66% HP): Silver-plated armor shield ring & bronze-silver belfry helm
 * - Phase 2 (33%–66% HP): Cracked gears leaking violet-gold energy
 * - Phase 3 (<=33% HP): Exposed radiant purple-gold clockwork core & furious midnight crown
 */
export function renderBelfryBossSculpture(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  theme: TableArtTheme,
  elapsedSeconds: number,
  phaseOffset: number,
  eyeState: EyeExpressionState,
): void {
  const r = enemy.radius;
  const hpRatio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 1;
  const isPhase1 = hpRatio > 0.66;
  const isPhase2 = hpRatio <= 0.66 && hpRatio > 0.33;
  const isPhase3 = hpRatio <= 0.33;
  const sway = Math.sin(elapsedSeconds * 3.1 + phaseOffset) * 0.08;

  // Rear rotating twin clockwork gear halo
  const gearSpin = elapsedSeconds * (isPhase3 ? 2.4 : isPhase2 ? 1.5 : 0.7);
  ctx.save();
  ctx.rotate(gearSpin);
  const teeth = 10;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.4) / teeth) * Math.PI * 2;
    const rIn = r * 0.92;
    const rOut = r * 1.12;
    if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    else ctx.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    ctx.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
  }
  ctx.closePath();
  ctx.fillStyle = isPhase3 ? '#3b2459' : '#2d3245';
  ctx.fill();
  ctx.strokeStyle = isPhase3 ? '#d6b26e' : '#8c96b2';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // Main obsidian-silver sculpted torso
  drawSculptedBody(ctx, {
    x: 0,
    y: 0.5,
    radius: r * 0.84,
    color: isPhase3 ? '#3a2254' : isPhase2 ? '#2c2944' : '#32384c',
    theme,
    shape: 'octagon',
    glossAlpha: 0.42,
  });

  // Belfry spire crown horns
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.rotate(dir * sway * 0.6);
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.3, -r * 0.6);
    ctx.lineTo(dir * r * 0.72, -r * 1.12);
    ctx.lineTo(dir * r * 0.56, -r * 0.38);
    ctx.closePath();
    ctx.fillStyle = isPhase3 ? '#d6b26e' : '#8c96b2';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
  // Center steeple finial
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, -r * 0.68);
  ctx.lineTo(0, -r * 1.18);
  ctx.lineTo(r * 0.2, -r * 0.68);
  ctx.closePath();
  ctx.fillStyle = '#d6b26e';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Phase-specific chest armor / exposed core evolution
  if (isPhase1) {
    // Phase 1: Intact silver-plated shield ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(206, 216, 240, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, r * 0.28, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#6c7794';
    ctx.fill();
    ctx.strokeStyle = '#d6b26e';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  } else if (isPhase2) {
    // Phase 2: Cracked gear seams leaking violet-gold energy
    const p2Pulse = 0.65 + 0.35 * Math.sin(elapsedSeconds * 7.5);
    ctx.strokeStyle = hexToRgba('#a879e6', 0.85 * p2Pulse);
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.12);
    ctx.lineTo(-r * 0.12, r * 0.18);
    ctx.lineTo(r * 0.18, r * 0.06);
    ctx.lineTo(r * 0.46, r * 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, r * 0.24, r * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba('#d6b26e', 0.82 * p2Pulse);
    ctx.fill();
  } else {
    // Phase 3: Exposed radiant purple-gold clockwork core
    const p3Pulse = 0.72 + 0.28 * Math.sin(elapsedSeconds * 13);
    const coreG = ctx.createRadialGradient(0, r * 0.2, 2, 0, r * 0.2, r * 0.44);
    coreG.addColorStop(0, `rgba(255, 248, 212, ${p3Pulse.toFixed(3)})`);
    coreG.addColorStop(0.5, `rgba(214, 178, 110, ${(0.9 * p3Pulse).toFixed(3)})`);
    coreG.addColorStop(1, 'rgba(138, 72, 224, 0.92)');
    ctx.beginPath();
    ctx.arc(0, r * 0.2, r * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = coreG;
    ctx.fill();
    ctx.strokeStyle = '#fff1bf';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  drawExpressiveEyes(ctx, {
    x: 0,
    y: -r * 0.16,
    spacing: r * 0.56,
    radius: Math.max(2.6, r * 0.135),
    state: eyeState === 'idle' ? 'charging' : eyeState,
    elapsedSeconds,
    phaseOffset,
    chargeGlowColor: isPhase3 ? '#ffd87a' : '#c69bff',
    fierce: true,
  });
}
