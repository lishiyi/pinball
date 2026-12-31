import type {
  BelfryBossState,
  BelfryDestroyedFixture,
  BelfryPhaseFixture,
} from '../simulation/types';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import { drawMetalRivet, hexToRgba } from './playfieldInserts';

const INK = '#130e1c';

/** Deterministic 0..1 hash from world coordinates & index (pure engine, zero Math.random). */
function deterministicHash(seedA: number, seedB: number, idx: number): number {
  const v = Math.sin(seedA * 12.9898 + seedB * 78.233 + idx * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Draws a sculpted Gothic Crimson Eclipse Altar collar framing the P3 overcharged right saucer.
 * Integrates 4 beveled obsidian-and-gold altar claws (interleaved at cardinal axes),
 * recessed charred stone fissures, and a slow counter-rotating engraved astrolabe ring.
 */
function renderCrimsonAltarSaucerCollar(
  ctx: CanvasRenderingContext2D,
  crater: BelfryDestroyedFixture,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius } = crater;
  const emberPulse = 0.48 + 0.52 * Math.sin(elapsedSeconds * 3.6 + x * 0.08);

  drawAdditiveGlow(ctx, glowCache, x, y, '#ff4d63', radius * 2.05, 0.24 + emberPulse * 0.12);
  drawAdditiveGlow(ctx, glowCache, x, y, '#ffd87a', radius * 1.45, 0.1 + emberPulse * 0.06);

  ctx.save();
  ctx.translate(x, y);

  // 1. Charred obsidian ritual ring recessed into the surrounding stone
  const stoneGrad = ctx.createRadialGradient(0, 0, radius * 0.88, 0, 0, radius * 1.42);
  stoneGrad.addColorStop(0, 'rgba(18, 6, 14, 0.88)');
  stoneGrad.addColorStop(0.62, 'rgba(34, 12, 22, 0.62)');
  stoneGrad.addColorStop(1, 'rgba(12, 6, 14, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.42, 0, Math.PI * 2);
  ctx.fillStyle = stoneGrad;
  ctx.fill();

  // 2. Organic crimson fracture veins radiating softly from the altar socket
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    const baseA = (i / 6) * Math.PI * 2 + 0.28;
    const midA = baseA + (i % 2 === 0 ? 0.09 : -0.09);
    const r0 = radius * 0.98;
    const r1 = radius * 1.16;
    const r2 = radius * (1.28 + (i % 2) * 0.08);
    ctx.beginPath();
    ctx.moveTo(Math.cos(baseA) * r0, Math.sin(baseA) * r0);
    ctx.lineTo(Math.cos(midA) * r1, Math.sin(midA) * r1);
    ctx.lineTo(Math.cos(baseA + 0.03) * r2, Math.sin(baseA + 0.03) * r2);
    ctx.strokeStyle = hexToRgba('#ff4d63', 0.22 + emberPulse * 0.14);
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba('#ffd87a', 0.26 + emberPulse * 0.16);
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  // 3. Counter-rotating engraved crimson-gold astrolabe rune ring (4 solid arcs + 4 diamond pips)
  const ringR = radius + 3.0;
  ctx.save();
  ctx.rotate(-elapsedSeconds * 0.55);
  for (let i = 0; i < 4; i += 1) {
    const a0 = (i * Math.PI) / 2 + 0.2;
    const a1 = a0 + 1.15;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, a0, a1);
    ctx.strokeStyle = hexToRgba('#ff4d63', 0.42 + emberPulse * 0.2);
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, ringR, a0 + 0.12, a1 - 0.12);
    ctx.strokeStyle = hexToRgba('#ffd87a', 0.56 + emberPulse * 0.22);
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Engraved diamond compass pip at mid-gap
    const pa = a0 - 0.2;
    ctx.save();
    ctx.rotate(pa);
    ctx.translate(ringR, 0);
    ctx.beginPath();
    ctx.moveTo(2.3, 0);
    ctx.lineTo(0, -1.6);
    ctx.lineTo(-2.3, 0);
    ctx.lineTo(0, 1.6);
    ctx.closePath();
    ctx.fillStyle = '#ffd87a';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 4. Four sculpted gothic obsidian-and-gold altar talon brackets at cardinal axes
  // (interleaving cleanly between the saucer's 45/135/225/315 deg mechanical claws)
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);

    // Contact shadow beneath bracket
    ctx.beginPath();
    ctx.moveTo(radius - 0.2 + 1.1, -4.6 + 1.5);
    ctx.quadraticCurveTo(radius + 4.4 + 1.1, -3.2 + 1.5, radius + 7.4 + 1.1, 1.5);
    ctx.quadraticCurveTo(radius + 4.4 + 1.1, 3.2 + 1.5, radius - 0.2 + 1.1, 4.6 + 1.5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();

    // Sculpted forged-obsidian & burnished-gold talon housing
    const talonGrad = ctx.createLinearGradient(radius - 0.4, -4.5, radius + 7, 4.5);
    talonGrad.addColorStop(0, '#5a2a40');
    talonGrad.addColorStop(0.45, '#2b1628');
    talonGrad.addColorStop(1, '#120a16');
    ctx.beginPath();
    ctx.moveTo(radius - 0.2, -4.6);
    ctx.quadraticCurveTo(radius + 4.2, -3.3, radius + 7.2, 0);
    ctx.quadraticCurveTo(radius + 4.2, 3.3, radius - 0.2, 4.6);
    ctx.quadraticCurveTo(radius + 1.0, 0, radius - 0.2, -4.6);
    ctx.closePath();
    ctx.fillStyle = talonGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Gilded upper bevel crest along the claw spine
    ctx.beginPath();
    ctx.moveTo(radius + 0.5, -3.1);
    ctx.quadraticCurveTo(radius + 3.6, -2.0, radius + 6.2, 0);
    ctx.strokeStyle = hexToRgba('#ffd87a', 0.82);
    ctx.lineWidth = 1.05;
    ctx.stroke();

    // Tiny crimson ember stud nested in each altar bracket
    ctx.beginPath();
    ctx.arc(radius + 2.4, 0, 1.55, 0, Math.PI * 2);
    ctx.fillStyle = emberPulse > 0.65 ? '#fff2cc' : '#ff5c72';
    ctx.fill();
    ctx.strokeStyle = '#4a1022';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws a compact sheared bronze-and-stone mortise scar where a top lane divider was shattered in P3.
 * Cleanly fits between top rollover lamps without sprawling circular clutter.
 */
function renderDividerScar(
  ctx: CanvasRenderingContext2D,
  crater: BelfryDestroyedFixture,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y } = crater;
  const emberPulse = 0.45 + 0.55 * Math.sin(elapsedSeconds * 4.2 + x * 0.17);
  drawAdditiveGlow(ctx, glowCache, x, y, '#ff5c72', 14, 0.1 + emberPulse * 0.06);

  ctx.save();
  ctx.translate(x, y);

  // Recessed charred vertical mortise slot
  ctx.beginPath();
  ctx.roundRect(-2.8, -8.5, 5.6, 17, 2.6);
  ctx.fillStyle = 'rgba(8, 6, 14, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 110, 0.28)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Subtle molten seam inside the sheared socket
  ctx.beginPath();
  ctx.moveTo(0, -5.8);
  ctx.lineTo(0.4, -0.8);
  ctx.lineTo(-0.4, 5.8);
  ctx.strokeStyle = hexToRgba('#ff5c72', 0.42 + emberPulse * 0.26);
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Twin sheared iron rivet stubs at top & bottom ends
  drawMetalRivet(ctx, 0, -6.4, 1.35, '#8c7e98', '#1e1928', '#e6d8c8');
  drawMetalRivet(ctx, 0, 6.4, 1.35, '#8c7e98', '#1e1928', '#e6d8c8');

  ctx.restore();
}

/**
 * Draws a sculpted shattered mechanical socket crater (broken stone rim, recessed pit shadow wall,
 * glowing phase fissures, half-buried broken brass gear arc, sheared central axle stub, and angular rubble).
 */
function renderMechanicalRuinsCrater(
  ctx: CanvasRenderingContext2D,
  crater: BelfryDestroyedFixture,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius, destroyedInPhase } = crater;
  const isCrimson = destroyedInPhase === 3;
  const emberPulse = 0.45 + 0.55 * Math.sin(elapsedSeconds * 3.4 + x * 0.11 + y * 0.05);
  const glowColor = isCrimson ? '#ff4d63' : '#a879e6';
  const emberCore = isCrimson ? '#ffd87a' : '#d8b4ff';

  drawAdditiveGlow(ctx, glowCache, x, y, glowColor, radius * 1.5, 0.1 + emberPulse * 0.06);

  ctx.save();
  ctx.translate(x, y);

  // 1. Irregular deterministic jagged stone pit silhouette (10 vertices, never a sterile circle)
  const verts = 10;
  const rimPts: [number, number][] = [];
  for (let i = 0; i < verts; i += 1) {
    const a = (i / verts) * Math.PI * 2 + deterministicHash(x, y, i + 1) * 0.16;
    const r = radius * (0.86 + deterministicHash(x, y, i + 20) * 0.28);
    rimPts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }

  // Outer chipped stone lip shadow
  ctx.beginPath();
  for (let i = 0; i < verts; i += 1) {
    const [px, py] = rimPts[i]!;
    if (i === 0) ctx.moveTo(px * 1.14, py * 1.14);
    else ctx.lineTo(px * 1.14, py * 1.14);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(26, 22, 36, 0.68)';
  ctx.fill();

  // Deep recessed scorched socket pit
  const pitGrad = ctx.createRadialGradient(-1.5, -1.5, radius * 0.1, 0, 0, radius * 1.08);
  pitGrad.addColorStop(0, '#05040a');
  pitGrad.addColorStop(0.64, 'rgba(13, 10, 22, 0.94)');
  pitGrad.addColorStop(1, 'rgba(42, 36, 56, 0.84)');
  ctx.beginPath();
  for (let i = 0; i < verts; i += 1) {
    const [px, py] = rimPts[i]!;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = pitGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Lower-right inner pit wall catch-light (top-left 35 deg directional light hits the far inner rim)
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.86, -0.15, Math.PI * 0.78);
  ctx.strokeStyle = 'rgba(196, 188, 218, 0.3)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // 2. Exposed broken clockwork gear fragment half-buried inside the socket
  const brokenGearAngle = deterministicHash(x, y, 77) * Math.PI * 2;
  ctx.save();
  ctx.rotate(brokenGearAngle);
  ctx.beginPath();
  const gearInner = radius * 0.42;
  const gearOuter = radius * 0.78;
  for (let t = 0; t < 4; t += 1) {
    const a0 = -0.7 + t * 0.42;
    const a1 = a0 + 0.14;
    const a2 = a0 + 0.28;
    const a3 = a0 + 0.4;
    if (t === 0) ctx.moveTo(Math.cos(a0) * gearInner, Math.sin(a0) * gearInner);
    else ctx.lineTo(Math.cos(a0) * gearInner, Math.sin(a0) * gearInner);
    ctx.lineTo(Math.cos(a1) * gearOuter, Math.sin(a1) * gearOuter);
    ctx.lineTo(Math.cos(a2) * gearOuter, Math.sin(a2) * gearOuter);
    ctx.lineTo(Math.cos(a3) * gearInner, Math.sin(a3) * gearInner);
  }
  ctx.arc(0, 0, gearInner * 0.65, 0.9, -0.7, true);
  ctx.closePath();
  ctx.fillStyle = '#47382e';
  ctx.fill();
  ctx.strokeStyle = 'rgba(198, 166, 108, 0.52)';
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.restore();

  // 3. Subtle glowing magma/amethyst fracture cracks contained tightly near pit lip
  ctx.lineCap = 'round';
  const crackCount = 4;
  for (let i = 0; i < crackCount; i += 1) {
    const a0 = (i / crackCount) * Math.PI * 2 + deterministicHash(x, y, i + 40) * 0.5;
    const a1 = a0 + (i % 2 === 0 ? 0.18 : -0.18);
    const rMid = radius * 0.58;
    const rEnd = radius * (0.94 + deterministicHash(x, y, i + 55) * 0.24);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * (radius * 0.24), Math.sin(a0) * (radius * 0.24));
    ctx.lineTo(Math.cos(a1) * rMid, Math.sin(a1) * rMid);
    ctx.lineTo(Math.cos(a0 + 0.05) * rEnd, Math.sin(a0 + 0.05) * rEnd);
    ctx.strokeStyle = hexToRgba(glowColor, 0.22 + emberPulse * 0.14);
    ctx.lineWidth = 1.65;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(emberCore, 0.24 + emberPulse * 0.16);
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  // 4. Sheared central bronze mounting spindle stub
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = '#252132';
  ctx.fill();
  ctx.strokeStyle = hexToRgba(isCrimson ? '#d6a46e' : '#9aa4c2', 0.48);
  ctx.lineWidth = 1.0;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(glowColor, 0.4 + emberPulse * 0.3);
  ctx.fill();

  // 5. Angular faceted stone/iron debris shards scattered naturally around rim
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + deterministicHash(x, y, i + 90) * 0.9;
    const dist = radius * (0.88 + deterministicHash(x, y, i + 100) * 0.38);
    const sx = Math.cos(a) * dist;
    const sy = Math.sin(a) * dist;
    const sz = 1.7 + deterministicHash(x, y, i + 110) * 1.4;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + 0.5);
    ctx.beginPath();
    ctx.moveTo(-sz, -sz * 0.55);
    ctx.lineTo(sz * 0.7, -sz * 0.85);
    ctx.lineTo(sz * 1.05, sz * 0.45);
    ctx.lineTo(-sz * 0.45, sz * 0.85);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#3a344d' : '#4a3d38';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.75;
    ctx.stroke();
    // Tiny top-left shard edge catch-light
    ctx.beginPath();
    ctx.moveTo(-sz * 0.8, -sz * 0.45);
    ctx.lineTo(sz * 0.55, -sz * 0.7);
    ctx.strokeStyle = 'rgba(220, 214, 240, 0.35)';
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function renderDestroyedFixtureCrater(
  ctx: CanvasRenderingContext2D,
  crater: BelfryDestroyedFixture,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  if (crater.kind === 'saucer_shell') {
    renderCrimsonAltarSaucerCollar(ctx, crater, elapsedSeconds, glowCache);
    return;
  }
  if (crater.kind === 'divider') {
    renderDividerScar(ctx, crater, elapsedSeconds, glowCache);
    return;
  }
  renderMechanicalRuinsCrater(ctx, crater, elapsedSeconds, glowCache);
}

/**
 * Draws a sculpted Gothic Clockwork Buzzsaw Post (P2 dynamic fixture):
 * - Anchored stationary recessed obsidian-bronze mounting collar with 4 iron lugs
 * - Rotating 10-tooth forged raked sawblade with beveled metallic cutting edges & lightening vents
 * - Stationary beveled brass locknut cap with 4 micro-rivets & faceted amethyst/amber jewel core
 */
function renderClockworkBuzzsawPost(
  ctx: CanvasRenderingContext2D,
  fixture: BelfryPhaseFixture,
  finalScale: number,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius, pulse, overchargeActive } = fixture;
  const warnPulse = overchargeActive ? 0.5 + 0.5 * Math.sin(elapsedSeconds * 16) : 0;
  const glowCol = overchargeActive ? '#ffbe48' : '#a879e6';

  drawAdditiveGlow(
    ctx,
    glowCache,
    x,
    y,
    glowCol,
    radius * (overchargeActive ? 2.9 : 2.1),
    (overchargeActive ? 0.36 + warnPulse * 0.22 : 0.17) + pulse * 0.24,
  );

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(finalScale, finalScale);

  // 1. Overcharge segmented golden-amber warning arcs
  if (overchargeActive) {
    const ringR = radius + 4.5 + warnPulse * 4.5;
    ctx.save();
    ctx.rotate(elapsedSeconds * 4.5 * (x < 166 ? -1 : 1));
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const a0 = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, a0, a0 + 1.15);
      ctx.strokeStyle = hexToRgba('#ff8c38', 0.48 + warnPulse * 0.32);
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, ringR, a0 + 0.14, a0 + 1.0);
      ctx.strokeStyle = hexToRgba('#fff3c4', 0.78 + warnPulse * 0.2);
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Grounded drop shadow
  ctx.beginPath();
  ctx.ellipse(2.0, 3.2, radius * 1.12, radius * 1.06, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.fill();

  // 3. Anchored stationary obsidian-bronze socket base with 4 stubby mounting lugs
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.25 + (i * Math.PI) / 2);
    ctx.beginPath();
    ctx.roundRect(radius * 0.78, -2.5, radius * 0.44, 5.0, 1.4);
    ctx.fillStyle = '#2c253b';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.05, 0, Math.PI * 2);
  ctx.fillStyle = '#151120';
  ctx.fill();
  ctx.strokeStyle = hexToRgba(overchargeActive ? '#ffd078' : '#7b63a8', 0.55);
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // 4. Rotating 10-tooth forged raked buzzsaw wheel
  const spinSpeed = overchargeActive ? 7.8 : 2.35;
  const dir = x < 166 ? -1 : 1;
  const teeth = 10;
  ctx.save();
  ctx.rotate(dir * elapsedSeconds * spinSpeed);

  const bladeGrad = ctx.createRadialGradient(-2, -2, radius * 0.2, 0, 0, radius * 1.24);
  if (overchargeActive) {
    bladeGrad.addColorStop(0, '#5c2630');
    bladeGrad.addColorStop(0.58, '#a84434');
    bladeGrad.addColorStop(0.86, '#f0a648');
    bladeGrad.addColorStop(1, '#fff0b8');
  } else {
    bladeGrad.addColorStop(0, '#231d36');
    bladeGrad.addColorStop(0.55, '#463a66');
    bladeGrad.addColorStop(0.84, '#7d6ea6');
    bladeGrad.addColorStop(1, '#d2c6f0');
  }

  const rIn = radius * 0.78;
  const rOut = radius * 1.24;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const aTip = ((i + (dir > 0 ? 0.62 : 0.38)) / teeth) * Math.PI * 2;
    const aGullet = ((i + (dir > 0 ? 0.78 : 0.22)) / teeth) * Math.PI * 2;
    const x0 = Math.cos(a0) * rIn;
    const y0 = Math.sin(a0) * rIn;
    if (i === 0) ctx.moveTo(x0, y0);
    else ctx.lineTo(x0, y0);
    ctx.lineTo(Math.cos(aTip) * rOut, Math.sin(aTip) * rOut);
    ctx.lineTo(Math.cos(aGullet) * (rIn * 0.94), Math.sin(aGullet) * (rIn * 0.94));
  }
  ctx.closePath();
  ctx.fillStyle = bladeGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Honed metallic bevel sheen along each tooth's cutting face
  ctx.strokeStyle = overchargeActive ? 'rgba(255, 246, 200, 0.88)' : 'rgba(228, 222, 255, 0.68)';
  ctx.lineWidth = 0.85;
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const aTip = ((i + (dir > 0 ? 0.62 : 0.38)) / teeth) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * (rIn * 1.04), Math.sin(a0) * (rIn * 1.04));
    ctx.lineTo(Math.cos(aTip) * (rOut * 0.96), Math.sin(aTip) * (rOut * 0.96));
    ctx.stroke();
  }

  // 5 stamped circular lightening holes in blade web
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2;
    const hx = Math.cos(a) * (radius * 0.67);
    const hy = Math.sin(a) * (radius * 0.67);
    ctx.beginPath();
    ctx.arc(hx, hy, 1.35, 0, Math.PI * 2);
    ctx.fillStyle = '#141020';
    ctx.fill();
    ctx.strokeStyle = 'rgba(218, 206, 246, 0.3)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }
  ctx.restore();

  // 5. Stationary sculpted gothic antique-bronze clamping cap (does not spin with sawblade)
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.61, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.fill();

  const capGrad = ctx.createLinearGradient(
    -radius * 0.55,
    -radius * 0.55,
    radius * 0.55,
    radius * 0.55,
  );
  capGrad.addColorStop(0, overchargeActive ? '#fff0bd' : '#e6cf98');
  capGrad.addColorStop(0.45, overchargeActive ? '#c98838' : '#8a6b3e');
  capGrad.addColorStop(1, '#2a1d14');
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Crisp top-left 35 deg metallic specular crescent on brass bezel
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.5, Math.PI * 0.94, Math.PI * 1.62);
  ctx.strokeStyle = 'rgba(255, 250, 232, 0.72)';
  ctx.lineWidth = 0.95;
  ctx.stroke();

  // 4 micro-rivets on the stationary brass collar
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI * 0.25;
    drawMetalRivet(
      ctx,
      Math.cos(a) * (radius * 0.43),
      Math.sin(a) * (radius * 0.43),
      0.95,
      '#edd8a8',
      '#3a2814',
      '#fff8e2',
    );
  }

  // 6. Central faceted amethyst / blazing amber gemstone core
  const gemR = radius * 0.3;
  const gemGrad = ctx.createRadialGradient(-gemR * 0.32, -gemR * 0.34, 0.4, 0, 0, gemR);
  if (overchargeActive) {
    gemGrad.addColorStop(0, '#fffce6');
    gemGrad.addColorStop(0.42, '#ffbe48');
    gemGrad.addColorStop(1, '#7a2010');
  } else {
    gemGrad.addColorStop(0, '#faf0ff');
    gemGrad.addColorStop(0.45, '#b67cf5');
    gemGrad.addColorStop(1, '#36155e');
  }
  ctx.beginPath();
  ctx.arc(0, 0, gemR, 0, Math.PI * 2);
  ctx.fillStyle = gemGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Tiny sharp crystal glint dot
  ctx.beginPath();
  ctx.arc(-gemR * 0.3, -gemR * 0.32, gemR * 0.26, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a sculpted Gothic Blood-Moon Relic Crystal Pylon (P3 Astral Obelisk):
 * - Grounded octagonal obsidian-and-iron pedestal plinth with molten-crimson energy moat
 * - 4 curved gilded-bronze retaining prongs cradling the crystal
 * - Multi-faceted 8-side cut blood-ruby prism lit from top-left 35 deg (distinct directional facets)
 * - Delicate counter-orbiting golden astrolabe rune wisps & diamond motes
 */
function renderBloodMoonObelisk(
  ctx: CanvasRenderingContext2D,
  fixture: BelfryPhaseFixture,
  finalScale: number,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius, pulse } = fixture;
  const obeliskPulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 6.2 + x * 0.05);
  const shimmer = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.4 + x * 0.13);

  drawAdditiveGlow(
    ctx,
    glowCache,
    x,
    y,
    '#ff4d63',
    radius * 2.6,
    0.24 + obeliskPulse * 0.12 + pulse * 0.28,
  );
  drawAdditiveGlow(
    ctx,
    glowCache,
    x,
    y,
    '#ffd87a',
    radius * 1.45,
    0.1 + shimmer * 0.07 + pulse * 0.16,
  );

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(finalScale, finalScale);

  // 1. Grounded elliptical contact shadow
  ctx.beginPath();
  ctx.ellipse(2.2, 3.6, radius * 1.16, radius * 1.08, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.54)';
  ctx.fill();

  // 2. Sculpted octagonal dark obsidian-iron pedestal socket
  const plinthR = radius * 1.18;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(a) * plinthR;
    const py = Math.sin(a) * plinthR;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const plinthGrad = ctx.createLinearGradient(-plinthR, -plinthR, plinthR, plinthR);
  plinthGrad.addColorStop(0, '#5a4e68');
  plinthGrad.addColorStop(0.45, '#2b2236');
  plinthGrad.addColorStop(1, '#100c18');
  ctx.fillStyle = plinthGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Recessed glowing crimson ritual moat inside the plinth
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = '#180814';
  ctx.fill();
  ctx.strokeStyle = hexToRgba('#ff4d63', 0.45 + obeliskPulse * 0.3);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 3. Multi-faceted 8-side cut Blood-Ruby crystal prism (lit from top-left 35 deg)
  const sides = 8;
  const outerR = radius * 0.92;
  const tableR = radius * 0.45;
  const tableOffX = -0.85;
  const tableOffY = -0.95;
  const facetRot = Math.PI / 8;

  const outerPts: [number, number][] = [];
  const innerPts: [number, number][] = [];
  for (let i = 0; i < sides; i += 1) {
    const a = facetRot + (i / sides) * Math.PI * 2;
    // Slightly elongate vertical/horizontal diamond cardinal vertices for gothic spire proportion
    const rScale = i % 2 === 0 ? 1.03 : 0.94;
    outerPts.push([Math.cos(a) * outerR * rScale, Math.sin(a) * outerR * rScale]);
    innerPts.push([
      tableOffX + Math.cos(a) * tableR * rScale,
      tableOffY + Math.sin(a) * tableR * rScale,
    ]);
  }

  // Per-facet directional shading relative to top-left light vector (-0.82, -0.57)
  const lightX = -0.82;
  const lightY = -0.57;
  for (let i = 0; i < sides; i += 1) {
    const j = (i + 1) % sides;
    const midA = facetRot + ((i + 0.5) / sides) * Math.PI * 2;
    const dot = Math.cos(midA) * lightX + Math.sin(midA) * lightY; // -1..+1
    let facetFill: string;
    if (dot > 0.55) facetFill = '#ffd8cc';
    else if (dot > 0.15) facetFill = '#ff6b82';
    else if (dot > -0.25) facetFill = '#d4244a';
    else if (dot > -0.62) facetFill = '#8c1230';
    else facetFill = '#480a1c';

    ctx.beginPath();
    ctx.moveTo(outerPts[i]![0], outerPts[i]![1]);
    ctx.lineTo(outerPts[j]![0], outerPts[j]![1]);
    ctx.lineTo(innerPts[j]![0], innerPts[j]![1]);
    ctx.lineTo(innerPts[i]![0], innerPts[i]![1]);
    ctx.closePath();
    ctx.fillStyle = facetFill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 224, 168, 0.24)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }

  // Crisp dark ink outline around crystal girdle
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const [px, py] = outerPts[i]!;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#240814';
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Inner crown table polygon with luminous crimson-gold refraction core
  const tableGrad = ctx.createLinearGradient(-tableR, -tableR, tableR, tableR);
  tableGrad.addColorStop(0, '#fff9e6');
  tableGrad.addColorStop(0.45, '#ff7a90');
  tableGrad.addColorStop(1, '#a6183b');
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const [px, py] = innerPts[i]!;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = tableGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 240, 200, 0.65)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Crisp diagonal specular slash across the crystal table
  ctx.beginPath();
  ctx.moveTo(tableOffX - tableR * 0.58, tableOffY - tableR * 0.12);
  ctx.lineTo(tableOffX + tableR * 0.16, tableOffY - tableR * 0.62);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.stroke();

  // 4. Four gilded-bronze gothic retaining claws gripping the crystal at 45/135/225/315 deg
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.25 + (i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(radius * 1.15, -2.3);
    ctx.lineTo(radius * 0.64, -1.0);
    ctx.lineTo(radius * 0.54, 0);
    ctx.lineTo(radius * 0.64, 1.0);
    ctx.lineTo(radius * 1.15, 2.3);
    ctx.closePath();
    const clawGrad = ctx.createLinearGradient(radius * 1.15, -2, radius * 0.54, 2);
    clawGrad.addColorStop(0, '#5a3d1e');
    clawGrad.addColorStop(0.5, '#d6b26e');
    clawGrad.addColorStop(1, '#fff2c4');
    ctx.fillStyle = clawGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Delicate orbiting golden astrolabe rune wisps & twin diamond motes
  const orbitR = radius * 1.28;
  const dir = x < 166 ? -1 : 1;
  ctx.save();
  ctx.rotate(dir * elapsedSeconds * 1.35);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i += 1) {
    const a0 = i * Math.PI + 0.35;
    ctx.beginPath();
    ctx.arc(0, 0, orbitR, a0, a0 + 1.05);
    ctx.strokeStyle = hexToRgba('#ffd87a', 0.45 + shimmer * 0.3);
    ctx.lineWidth = 1.05;
    ctx.stroke();

    // Orbiting diamond mote at leading tip
    const tipA = a0 + 1.12;
    ctx.save();
    ctx.rotate(tipA);
    ctx.translate(orbitR, 0);
    ctx.beginPath();
    ctx.moveTo(2.1, 0);
    ctx.lineTo(0, -1.3);
    ctx.lineTo(-2.1, 0);
    ctx.lineTo(0, 1.3);
    ctx.closePath();
    ctx.fillStyle = '#fff3cc';
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  ctx.restore();
}

function renderPhaseFixture(
  ctx: CanvasRenderingContext2D,
  fixture: BelfryPhaseFixture,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  // Spring-pop rise scale (0.25 -> 1.08 -> 1.0)
  const t = Math.max(0, Math.min(1, fixture.emergeProgress));
  const scale = t < 1 ? 0.25 + 0.83 * Math.sin(t * Math.PI * 0.65) : 1;
  const hitBoost = 1 + fixture.pulse * 0.12;
  const finalScale = Math.max(0.2, scale * hitBoost);

  if (fixture.kind === 'sawtooth_post') {
    renderClockworkBuzzsawPost(ctx, fixture, finalScale, elapsedSeconds, glowCache);
    return;
  }
  renderBloodMoonObelisk(ctx, fixture, finalScale, elapsedSeconds, glowCache);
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
    ctx.translate(166, 796);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const a0 = elapsedSeconds * 1.45 + (i * Math.PI * 2) / 3;
      const aMid = a0 + 0.62;
      // Soft outer crimson eclipse bloom arc
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a0 + 1.24);
      ctx.strokeStyle = hexToRgba('#ff4d63', (0.22 + pulse * 0.16) * inten);
      ctx.lineWidth = 4.0;
      ctx.stroke();
      // Crisp gilded astrolabe filament
      ctx.beginPath();
      ctx.arc(0, 0, r, a0 + 0.14, a0 + 1.1);
      ctx.strokeStyle = hexToRgba('#ffd87a', (0.34 + pulse * 0.24) * inten);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      // Diamond star pip at arc midpoint
      ctx.save();
      ctx.rotate(aMid);
      ctx.translate(r, 0);
      ctx.beginPath();
      ctx.moveTo(3.2, 0);
      ctx.lineTo(0, -2.0);
      ctx.lineTo(-3.2, 0);
      ctx.lineTo(0, 2.0);
      ctx.closePath();
      ctx.fillStyle = hexToRgba('#fff0c8', (0.55 + pulse * 0.35) * inten);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
