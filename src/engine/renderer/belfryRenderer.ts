import { DECK_SPLIT_Y } from '../cameraController';
import type { BelfryBossState, RoomSimulation, SimEnemy } from '../simulation/types';
import type { TableLayout } from '../tableBuilder';
import {
  drawExpressiveEyes,
  drawSculptedBody,
  type EyeExpressionState,
} from './miniaturePrimitives';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import { hexToRgba, type TableArtTheme } from './playfieldInserts';

const INK = '#181424';

function drawClockworkGearShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  teeth: number,
  angle: number,
  strokeStyle: string,
  fillStyle?: string,
  lineWidth = 1.2,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;

  const innerR = radius * 0.82;
  const outerR = radius;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.35) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.85) / teeth) * Math.PI * 2;
    const x0 = Math.cos(a0) * innerR;
    const y0 = Math.sin(a0) * innerR;
    if (i === 0) ctx.moveTo(x0, y0);
    else ctx.lineTo(x0, y0);
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
  ctx.stroke();

  for (let s = 0; s < 4; s += 1) {
    const sa = (s * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(sa) * radius * 0.28, Math.sin(sa) * radius * 0.28);
    ctx.lineTo(Math.cos(sa) * radius * 0.68, Math.sin(sa) * radius * 0.68);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGothicRomanClockDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.save();
  // Recessed dark obsidian inner dial plate for crisp steel-ball contrast
  const dialGrad = ctx.createRadialGradient(cx, cy, radius * 0.12, cx, cy, radius);
  dialGrad.addColorStop(0, 'rgba(20, 22, 34, 0.72)');
  dialGrad.addColorStop(0.76, 'rgba(14, 15, 24, 0.56)');
  dialGrad.addColorStop(1, 'rgba(10, 11, 18, 0.2)');
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = dialGrad;
  ctx.fill();

  // Concentric antique bronze & moonlit silver rings
  ctx.strokeStyle = 'rgba(154, 166, 196, 0.24)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(214, 178, 110, 0.22)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(140, 150, 178, 0.14)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.58, 0, Math.PI * 2);
  ctx.stroke();

  // 12 hour markers
  for (let h = 0; h < 12; h += 1) {
    const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
    const isCardinal = h % 3 === 0;
    const r0 = radius * (isCardinal ? 0.77 : 0.85);
    const r1 = radius * 0.98;
    ctx.strokeStyle = isCardinal ? 'rgba(214, 178, 110, 0.34)' : 'rgba(140, 150, 178, 0.19)';
    ctx.lineWidth = isCardinal ? 2.1 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Subtle low-luminance Roman numerals (XII / III / VI / IX)
  ctx.font = '700 8.5px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(214, 178, 110, 0.32)';
  const numR = radius * 0.69;
  ctx.fillText('XII', cx, cy - numR);
  ctx.fillText('III', cx + numR, cy + 0.5);
  ctx.fillText('VI', cx, cy + numR);
  ctx.fillText('IX', cx - numR, cy + 0.5);

  // Subtle midnight clock hands pointing near XII
  ctx.strokeStyle = 'rgba(168, 121, 230, 0.18)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - radius * 0.52);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + radius * 0.28, cy - radius * 0.2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 178, 110, 0.32)';
  ctx.fill();
  ctx.restore();
}

function drawGothicRoseArchTracery(ctx: CanvasRenderingContext2D, cx: number, topY: number): void {
  ctx.save();
  // Subtle gothic pointed-arch stained-glass rosette ribs behind the Boss duel zone
  ctx.strokeStyle = 'rgba(148, 158, 190, 0.12)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(cx, topY + 128, 76, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(214, 178, 110, 0.11)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(cx, topY + 128, 56, 0, Math.PI * 2);
  ctx.stroke();

  // Radial rose tracery spokes
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 26, topY + 128 + Math.sin(a) * 26);
    ctx.lineTo(cx + Math.cos(a) * 56, topY + 128 + Math.sin(a) * 56);
    ctx.stroke();
  }

  // Subtle top gothic arch molding line just inside the arch wall
  ctx.strokeStyle = 'rgba(168, 121, 230, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(181, topY + 82, 160, 75, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Bakes Table 5 (Shadow Belfry) single-screen dark obsidian gothic clocktower baseplate
 * mapped strictly to y = 640..1280:
 * - Deep obsidian stone slab (#0c0d14 -> #161824)
 * - Centered giant low-luminance Roman clock dial (166, 955) with XII/III/VI/IX markings
 * - Top gothic arch rosette dark tracery behind Boss (166, 804)
 * - Moonlit silver trim & antique purple-gold corner rivets
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function drawTable5Surface(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
  phase: 1 | 2 | 3 = 1,
): void {
  const { width, worldHeight } = layout;
  const cx = layout.playfieldCenterX;
  const startY = layout.singleScreen ? DECK_SPLIT_Y : 0;

  // Dark fill above single-screen region (invisible under cameraY=640)
  if (startY > 0) {
    ctx.fillStyle = '#0c0d14';
    ctx.fillRect(0, 0, width, startY);
  }

  const bgGrad = ctx.createLinearGradient(0, startY, 0, worldHeight);
  if (phase === 2) {
    bgGrad.addColorStop(0, '#0e0a1a');
    bgGrad.addColorStop(0.35, '#17102a');
    bgGrad.addColorStop(0.72, '#1d1430');
    bgGrad.addColorStop(1, '#140f24');
  } else if (phase === 3) {
    bgGrad.addColorStop(0, '#140812');
    bgGrad.addColorStop(0.35, '#1e0b1a');
    bgGrad.addColorStop(0.72, '#170a18');
    bgGrad.addColorStop(1, '#110814');
  } else {
    bgGrad.addColorStop(0, '#0c0d14');
    bgGrad.addColorStop(0.35, '#11131e');
    bgGrad.addColorStop(0.72, '#141622');
    bgGrad.addColorStop(1, '#161824');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, startY, width, worldHeight - startY);

  if (phase === 2) {
    // Abyssal Clockwork Pit: iron grating beams over giant recessed glowing bronze/amethyst gears
    drawClockworkGearShape(ctx, 116, 952, 56, 14, 0.25, 'rgba(168, 121, 230, 0.14)');
    drawClockworkGearShape(ctx, 216, 952, 56, 14, -0.25, 'rgba(214, 178, 110, 0.14)');
    drawClockworkGearShape(ctx, 166, 820, 44, 12, 0.1, 'rgba(168, 121, 230, 0.10)');
    ctx.strokeStyle = 'rgba(214, 178, 110, 0.08)';
    ctx.lineWidth = 1.2;
    for (let y = startY + 56; y < worldHeight; y += 56) {
      ctx.beginPath();
      ctx.moveTo(layout.bounds.left + 6, y);
      ctx.lineTo(layout.launchLane.dividerX - 6, y);
      ctx.stroke();
    }
    for (let x = 52; x < layout.launchLane.dividerX; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, startY + 48);
      ctx.lineTo(x, worldHeight - 88);
      ctx.stroke();
    }
  } else if (phase === 3) {
    // Blood-Moon Astral Eclipse: floating shattered floor slabs & fractured eclipse rings
    ctx.strokeStyle = 'rgba(255, 77, 99, 0.13)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, 796, 124, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 216, 122, 0.10)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, 952, 86, 0, Math.PI * 2);
    ctx.stroke();
    // Jagged void chasm fissures
    ctx.strokeStyle = 'rgba(255, 92, 114, 0.12)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(32, 850);
    ctx.lineTo(118, 892);
    ctx.lineTo(166, 952);
    ctx.lineTo(234, 1004);
    ctx.lineTo(304, 1044);
    ctx.moveTo(298, 840);
    ctx.lineTo(212, 898);
    ctx.lineTo(166, 952);
    ctx.lineTo(94, 1020);
    ctx.stroke();
  } else {
    // Recessed gothic flagstone seams
    ctx.strokeStyle = 'rgba(140, 150, 178, 0.06)';
    ctx.lineWidth = 1;
    for (let y = startY + 72; y < worldHeight; y += 72) {
      ctx.beginPath();
      ctx.moveTo(layout.bounds.left + 6, y);
      ctx.lineTo(layout.launchLane.dividerX - 6, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, startY + 60);
    ctx.lineTo(cx, worldHeight - 96);
    ctx.strokeStyle = 'rgba(140, 150, 178, 0.05)';
    ctx.stroke();
  }

  // Top gothic rosette tracery behind Boss arena
  drawGothicRoseArchTracery(ctx, cx, layout.bounds.top);

  // Recessed background flank gears (low-luminance engraved metalwork)
  drawClockworkGearShape(ctx, 74, 832, 34, 10, 0.2, 'rgba(140, 150, 178, 0.08)');
  drawClockworkGearShape(ctx, 258, 832, 34, 10, -0.2, 'rgba(168, 121, 230, 0.08)');

  // Centered giant Roman Clock Dial at (166, 952, r=58)
  drawGothicRomanClockDial(ctx, cx, 952, 58);

  // 4 low-saturation (alpha 0.10-0.14) embedded obsidian/silver/purple-gold shot-guide ribbons
  // fanning cleanly from the lower flipper arcs toward Left Ballista/Drops, Left Spinner, Right Spinner/Saucer, and Right Standups
  ctx.save();
  ctx.lineCap = 'round';
  const guideRibbons: readonly {
    readonly from: readonly [number, number];
    readonly ctrl: readonly [number, number];
    readonly to: readonly [number, number];
    readonly stroke: string;
  }[] = [
    // 1. Flippers -> Left Sweeping Ballista & Left Drop Target Bank
    { from: [122, 1184], ctrl: [64, 1068], to: [38, 840], stroke: 'rgba(190, 206, 232, 0.13)' },
    // 2. Flippers -> Left Wing Spinner & Back Arch
    { from: [142, 1178], ctrl: [44, 980], to: [42, 756], stroke: 'rgba(168, 121, 230, 0.12)' },
    // 3. Flippers -> Right Wing Spinner & Right Clockwork Saucer
    { from: [190, 1178], ctrl: [288, 980], to: [286, 756], stroke: 'rgba(214, 178, 110, 0.13)' },
    // 4. Flippers -> Right Chrono Standup Target Bank
    { from: [210, 1184], ctrl: [270, 1094], to: [298, 992], stroke: 'rgba(168, 121, 230, 0.12)' },
  ];
  for (let i = 0; i < guideRibbons.length; i += 1) {
    const r = guideRibbons[i]!;
    ctx.beginPath();
    ctx.moveTo(r.from[0], r.from[1]);
    ctx.quadraticCurveTo(r.ctrl[0], r.ctrl[1], r.to[0], r.to[1]);
    ctx.strokeStyle = r.stroke;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 224, 248, 0.10)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Subtle decorative wing-lane arch return curves flanking Boss (166, 796)
  ctx.strokeStyle = 'rgba(140, 150, 178, 0.11)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(42, 875);
  ctx.quadraticCurveTo(36, 784, 92, 726);
  ctx.moveTo(290, 875);
  ctx.quadraticCurveTo(296, 784, 240, 726);
  ctx.stroke();

  // Baked recessed octagonal mounting bezel for lower-mid Clockwork Pressure Plate at (166, 1048)
  ctx.beginPath();
  ctx.arc(cx, 1048, 15.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 9, 14, 0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 110, 0.22)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  // Antique purple-gold corner rivets framing the single-screen gothic arena
  const rivets: readonly [number, number][] = [
    [32, 768],
    [300, 768],
    [32, 924],
    [300, 924],
    [32, 1068],
    [300, 1068],
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3.0, 0, Math.PI * 2);
    ctx.fillStyle = '#25283a';
    ctx.fill();
    ctx.strokeStyle = hexToRgba(theme.secondary, 0.36);
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx - 0.8, ry - 0.8, 1.0, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(theme.accentBright, 0.45);
    ctx.fill();
  }
}

/**
 * Renders Table 5's real-time morphing midfield Clock Dial arena across all 3 phases:
 * - Phase I (铜钟封印): Cold silver-blue clock glow + live tether arcs from Clock Anchor Shield Towers to Boss
 * - Phase II (齿轮暴走): Dark-moon purple-gold halo + Dual Interlocked Rotating Shadow Gears (pure visual)
 * - Phase III (午夜破晓): Restrained crimson blood-moon eclipse halo + swinging metallic Phantom Pendulum
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderBelfryArenaMorph(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  belfry: BelfryBossState | null,
  enemies: readonly SimEnemy[],
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const pendulum = layout.phantomPendulum;
  if (!pendulum) return;
  const phase = belfry?.phase ?? 1;
  const cx = pendulum.x;
  const cy = pendulum.y;

  if (phase === 1) {
    // Phase I: Cold silver-blue stabilizing halo & Boss-to-Shield-Tower energy links
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.0);
    drawAdditiveGlow(
      ctx,
      glowCache,
      cx,
      cy,
      '#7cc7ff',
      pendulum.radius * 1.45,
      0.14 + pulse * 0.06,
    );

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, pendulum.radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(124, 199, 255, 0.25)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Draw shield energy tether arcs between alive P1 Clock Anchor Shield Towers and Boss
    const boss = enemies.find((e) => e.isBoss && e.alive);
    if (boss) {
      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i]!;
        if (!e.alive || e.creatureId !== 'summon_belfry_anchor') continue;
        const midX = (boss.x + e.x) * 0.5;
        const midY = (boss.y + e.y) * 0.5 - 12;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.quadraticCurveTo(midX, midY, boss.x, boss.y);
        ctx.strokeStyle = 'rgba(124, 199, 255, 0.32)';
        ctx.lineWidth = 4.2;
        ctx.stroke();
        ctx.strokeStyle = `rgba(210, 238, 255, ${(0.62 + pulse * 0.25).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (phase === 2) {
    // Phase II: Dark-moon purple-gold halo + Dual Interlocked Rotating Shadow Gears (pure visual)
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 5.2);
    drawAdditiveGlow(ctx, glowCache, cx, cy, '#a879e6', pendulum.radius * 1.55, 0.2 + pulse * 0.08);

    const gears = layout.belfryGears ?? [
      { id: 'belfry-gear-left', x: 122, y: 955, radius: 44, dir: -1 as const, accel: 360 },
      { id: 'belfry-gear-right', x: 210, y: 955, radius: 44, dir: 1 as const, accel: 360 },
    ];
    const gearAngle = belfry ? belfry.gearAngle : elapsedSeconds * 1.45;

    for (let i = 0; i < gears.length; i += 1) {
      const g = gears[i]!;
      const ang = g.dir * gearAngle + (i === 1 ? Math.PI / 12 : 0);
      drawAdditiveGlow(
        ctx,
        glowCache,
        g.x,
        g.y,
        i === 0 ? '#a879e6' : '#d6b26e',
        g.radius * 1.25,
        0.16 + pulse * 0.06,
      );
      drawClockworkGearShape(
        ctx,
        g.x,
        g.y,
        g.radius,
        12,
        ang,
        i === 0 ? 'rgba(186, 144, 248, 0.44)' : 'rgba(226, 192, 124, 0.44)',
        'rgba(32, 24, 52, 0.28)',
        1.5,
      );

      // Subtle directional swirl chevrons showing tangential deflection direction
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(ang * 1.2);
      for (let k = 0; k < 3; k += 1) {
        const ca = (k * Math.PI * 2) / 3;
        const r = g.radius * 0.52;
        ctx.save();
        ctx.rotate(ca);
        ctx.translate(r, 0);
        ctx.rotate(g.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        ctx.beginPath();
        ctx.moveTo(4.2, 0);
        ctx.lineTo(-2.5, -3.2);
        ctx.lineTo(-0.8, 0);
        ctx.lineTo(-2.5, 3.2);
        ctx.closePath();
        ctx.fillStyle = i === 0 ? 'rgba(216, 180, 255, 0.56)' : 'rgba(255, 224, 150, 0.56)';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    return;
  }

  // Phase III: Crimson blood-moon eclipse halo + metallic swinging Phantom Pendulum
  const phaseAngle = belfry ? belfry.pendulumPhase : elapsedSeconds * 2.15;
  const deflecting = Boolean(belfry?.pendulumDeflectActive);
  const swingAngle = Math.sin(phaseAngle) * 0.68;
  const pivotX = cx;
  const pivotY = cy - pendulum.radius * 0.68;
  const rodLen = pendulum.radius * 1.12;
  const bobX = pivotX + Math.sin(swingAngle) * rodLen;
  const bobY = pivotY + Math.cos(swingAngle) * rodLen;

  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * (deflecting ? 10.5 : 4.2));
  drawAdditiveGlow(
    ctx,
    glowCache,
    cx,
    cy,
    deflecting ? '#ff4d63' : '#c83a56',
    pendulum.radius * 1.55,
    deflecting ? 0.28 + pulse * 0.14 : 0.16 + pulse * 0.06,
  );

  ctx.save();
  // Blood-moon outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, pendulum.radius, 0, Math.PI * 2);
  ctx.strokeStyle = deflecting ? 'rgba(255, 92, 114, 0.45)' : 'rgba(214, 86, 112, 0.28)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Calibrated lower swing scale arc
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, rodLen, Math.PI * 0.5 - 0.78, Math.PI * 0.5 + 0.78);
  ctx.strokeStyle = deflecting ? 'rgba(255, 200, 120, 0.62)' : 'rgba(200, 120, 138, 0.42)';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  for (let i = -3; i <= 3; i += 1) {
    const a = Math.PI * 0.5 + i * 0.24;
    const r0 = rodLen - (i === 0 ? 6 : 3.5);
    const r1 = rodLen + (i === 0 ? 5 : 3);
    ctx.beginPath();
    ctx.moveTo(pivotX + Math.cos(a) * r0, pivotY + Math.sin(a) * r0);
    ctx.lineTo(pivotX + Math.cos(a) * r1, pivotY + Math.sin(a) * r1);
    ctx.strokeStyle = i === 0 ? 'rgba(255, 212, 128, 0.8)' : 'rgba(214, 132, 148, 0.48)';
    ctx.lineWidth = i === 0 ? 1.8 : 1.1;
    ctx.stroke();
  }

  // Pivot crown hub
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = '#3c1e2e';
  ctx.fill();
  ctx.strokeStyle = '#ffd87a';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Metallic pendulum rod
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(bobX, bobY);
  ctx.strokeStyle = '#241422';
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.strokeStyle = '#d4a6b4';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Crimson-gold weighted Midnight Scythe Pendulum blade & bob
  drawAdditiveGlow(
    ctx,
    glowCache,
    bobX,
    bobY,
    deflecting ? '#ffd87a' : '#ff4d63',
    deflecting ? 30 : 24,
    deflecting ? 0.42 : 0.24,
  );
  ctx.save();
  ctx.translate(bobX, bobY);
  ctx.rotate(-swingAngle);
  // Twin curved crescent scythe blades spanning across the bob
  const bladeSpan = deflecting ? 24 : 18;
  ctx.beginPath();
  ctx.moveTo(-bladeSpan, -2);
  ctx.quadraticCurveTo(0, 12, bladeSpan, -2);
  ctx.quadraticCurveTo(0, 5.5, -bladeSpan, -2);
  ctx.closePath();
  ctx.fillStyle = deflecting ? '#ff5c72' : '#9c2440';
  ctx.fill();
  ctx.strokeStyle = deflecting ? '#fff2c2' : '#ffd87a';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  const bobGrad = ctx.createRadialGradient(bobX - 2.5, bobY - 2.5, 1.2, bobX, bobY, 10);
  bobGrad.addColorStop(0, '#fff2cf');
  bobGrad.addColorStop(0.45, deflecting ? '#ffd87a' : '#ff4d63');
  bobGrad.addColorStop(1, '#4a1222');
  ctx.beginPath();
  ctx.arc(bobX, bobY, 9.6, 0, Math.PI * 2);
  ctx.fillStyle = bobGrad;
  ctx.fill();
  ctx.strokeStyle = '#181424';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(bobX, bobY, 4.4, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 224, 168, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders Phase 3's open Weakpoint Breach sensor behind Boss at (166, 722) with solid rotating arrows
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
  drawAdditiveGlow(ctx, glowCache, x, y, '#ff4d63', r * 1.9, 0.32);

  ctx.save();
  ctx.translate(x, y);

  const coreG = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.92);
  coreG.addColorStop(0, '#fff9e0');
  coreG.addColorStop(0.5, '#ffd87a');
  coreG.addColorStop(1, 'rgba(224, 48, 86, 0.78)');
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
  const rot = elapsedSeconds * 3.8;
  for (let i = 0; i < 4; i += 1) {
    const a = rot + (i * Math.PI) / 2;
    ctx.save();
    ctx.rotate(a);
    const tip = r * 0.56;
    const tail = r * 1.15;
    ctx.beginPath();
    ctx.moveTo(tip, 0);
    ctx.lineTo(tail, -4.4);
    ctx.lineTo(tail - 2.6, 0);
    ctx.lineTo(tail, 4.4);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#fff2c2' : '#ff8ca0';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Renders the live rotating 12-tooth clockwork gear halo behind the Table 5 True Boss
 * (shared by both the HD WebP storybook sticker and the procedural sculpture fallback).
 */
export function renderBelfryBossRearGearHalo(
  ctx: CanvasRenderingContext2D,
  r: number,
  elapsedSeconds: number,
  belfryPhase?: 1 | 2 | 3,
): void {
  const phase: 1 | 2 | 3 = belfryPhase ?? 1;
  const isPhase2 = phase === 2;
  const isPhase3 = phase === 3;
  const gearSpin = elapsedSeconds * (isPhase3 ? 2.6 : isPhase2 ? 1.7 : 0.75);

  ctx.save();
  ctx.rotate(gearSpin);
  const teeth = 12;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.42) / teeth) * Math.PI * 2;
    const rIn = r * 0.96;
    const rOut = r * 1.18;
    if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    else ctx.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    ctx.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
  }
  ctx.closePath();
  ctx.fillStyle = isPhase3 ? '#4c182a' : isPhase2 ? '#34224f' : '#2b3449';
  ctx.fill();
  ctx.strokeStyle = isPhase3 ? '#ff6b80' : isPhase2 ? '#d6b26e' : '#96b4d8';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders live 3-phase foreground emblems over the Table 5 True Boss HD WebP sticker:
 * - Phase 1 (铜钟封印): Silver-blue protective bell-seal shield ring with 4 cardinal clasps
 * - Phase 2 (齿轮暴走): Orbiting antique-gold & amethyst arcane clockwork pips
 * - Phase 3 (午夜破晓): Pulsing crimson blood-moon eclipse corona arcs
 */
export function renderBelfryBossFrontPhaseOverlay(
  ctx: CanvasRenderingContext2D,
  r: number,
  elapsedSeconds: number,
  belfryPhase?: 1 | 2 | 3,
): void {
  const phase: 1 | 2 | 3 = belfryPhase ?? 1;
  ctx.save();
  if (phase === 1) {
    const pulse = 0.68 + 0.32 * Math.sin(elapsedSeconds * 4.5);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.04, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(176, 218, 255, ${(0.55 + 0.25 * pulse).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + elapsedSeconds * 0.4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 1.04, Math.sin(a) * r * 1.04, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e0f2ff';
      ctx.fill();
      ctx.strokeStyle = '#3a5d8a';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  } else if (phase === 2) {
    const pulse = 0.65 + 0.35 * Math.sin(elapsedSeconds * 7.5);
    for (let i = 0; i < 2; i += 1) {
      const a = elapsedSeconds * 2.1 + i * Math.PI;
      const gx = Math.cos(a) * r * 1.08;
      const gy = Math.sin(a) * r * 1.08;
      drawClockworkGearShape(
        ctx,
        gx,
        gy,
        5.8,
        6,
        (i === 0 ? 1 : -1) * elapsedSeconds * 3.8,
        hexToRgba(i === 0 ? '#d6b26e' : '#c58aff', 0.85 * pulse),
        'rgba(32, 20, 52, 0.72)',
        1.1,
      );
    }
  } else {
    const pulse = 0.7 + 0.3 * Math.sin(elapsedSeconds * 13);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const a0 = -elapsedSeconds * 2.4 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.06, a0, a0 + 0.92);
      ctx.strokeStyle = `rgba(255, 92, 114, ${(0.88 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.06, a0 + 0.16, a0 + 0.76);
      ctx.strokeStyle = `rgba(255, 224, 150, ${(0.78 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Renders Table 5 True Boss 「时骸钟楼领主」 (r=28) procedural fallback with 3-phase damage evolution:
 * - Phase 1: Silver-plated armor shield ring & bronze-silver belfry helm
 * - Phase 2: Shattered armor exposing meshing dark-moon purple-gold gears
 * - Phase 3: Crimson blood-moon furious core & radiant golden spire crown
 */
export function renderBelfryBossSculpture(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  theme: TableArtTheme,
  elapsedSeconds: number,
  phaseOffset: number,
  eyeState: EyeExpressionState,
  belfryPhase?: 1 | 2 | 3,
): void {
  const r = enemy.radius;
  const phase: 1 | 2 | 3 = belfryPhase ?? 1;
  const isPhase1 = phase === 1;
  const isPhase2 = phase === 2;
  const isPhase3 = phase === 3;
  const sway = Math.sin(elapsedSeconds * 3.1 + phaseOffset) * 0.08;

  // Rear rotating twin clockwork gear halo
  renderBelfryBossRearGearHalo(ctx, r, elapsedSeconds, phase);

  // Main obsidian-silver sculpted torso
  drawSculptedBody(ctx, {
    x: 0,
    y: 0.5,
    radius: r * 0.84,
    color: isPhase3 ? '#4a1b30' : isPhase2 ? '#2e2548' : '#2d374c',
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
    ctx.fillStyle = isPhase3 ? '#ffd87a' : isPhase2 ? '#c58aff' : '#9eb8d9';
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
  ctx.fillStyle = isPhase3 ? '#ff5c72' : '#d6b26e';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Phase-specific armor / exposed clockwork / crimson core
  if (isPhase1) {
    // Phase 1: Intact silver-blue shield ring & sealed bronze medallion
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(176, 218, 255, 0.82)';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, r * 0.26, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#5c7296';
    ctx.fill();
    ctx.strokeStyle = '#d6eaff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else if (isPhase2) {
    // Phase 2: Shattered armor with exposed meshing inner gears & purple-gold energy cracks
    const p2Pulse = 0.65 + 0.35 * Math.sin(elapsedSeconds * 7.5);
    drawClockworkGearShape(
      ctx,
      -r * 0.22,
      r * 0.24,
      r * 0.24,
      8,
      elapsedSeconds * 2.2,
      'rgba(214, 178, 110, 0.88)',
      'rgba(48, 30, 74, 0.8)',
      1.2,
    );
    drawClockworkGearShape(
      ctx,
      r * 0.2,
      r * 0.24,
      r * 0.2,
      8,
      -elapsedSeconds * 2.6,
      'rgba(186, 138, 255, 0.9)',
      'rgba(48, 30, 74, 0.8)',
      1.2,
    );
    ctx.strokeStyle = hexToRgba('#c58aff', 0.85 * p2Pulse);
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, -r * 0.14);
    ctx.lineTo(-r * 0.14, r * 0.1);
    ctx.lineTo(r * 0.18, -r * 0.02);
    ctx.lineTo(r * 0.48, r * 0.28);
    ctx.stroke();
  } else {
    // Phase 3: Furious crimson blood-moon exposed core
    const p3Pulse = 0.72 + 0.28 * Math.sin(elapsedSeconds * 13);
    const coreG = ctx.createRadialGradient(0, r * 0.2, 2, 0, r * 0.2, r * 0.46);
    coreG.addColorStop(0, `rgba(255, 246, 212, ${p3Pulse.toFixed(3)})`);
    coreG.addColorStop(0.45, `rgba(255, 92, 114, ${(0.95 * p3Pulse).toFixed(3)})`);
    coreG.addColorStop(1, 'rgba(138, 18, 46, 0.94)');
    ctx.beginPath();
    ctx.arc(0, r * 0.2, r * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = coreG;
    ctx.fill();
    ctx.strokeStyle = '#ffd87a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  drawExpressiveEyes(ctx, {
    x: 0,
    y: -r * 0.16,
    spacing: r * 0.56,
    radius: Math.max(3.0, r * 0.135),
    state: eyeState === 'idle' ? 'charging' : eyeState,
    elapsedSeconds,
    phaseOffset,
    chargeGlowColor: isPhase3 ? '#ff5c72' : isPhase2 ? '#d6b26e' : '#8ad2ff',
    fierce: true,
  });
}

const BELFRY_PHASE_META: Record<
  1 | 2 | 3,
  {
    readonly title: string;
    readonly fillStart: string;
    readonly fillEnd: string;
    readonly ghostColor: string;
    readonly borderColor: string;
    readonly glowColor: string;
  }
> = {
  1: {
    title: 'I · 铜钟封印',
    fillStart: '#a8e4ff',
    fillEnd: '#4f92df',
    ghostColor: 'rgba(232, 246, 255, 0.85)',
    borderColor: '#90bce8',
    glowColor: '#7cc7ff',
  },
  2: {
    title: 'II · 齿轮暴走',
    fillStart: '#c994ff',
    fillEnd: '#d6a452',
    ghostColor: 'rgba(255, 240, 198, 0.88)',
    borderColor: '#d6b26e',
    glowColor: '#a879e6',
  },
  3: {
    title: 'III · 午夜破晓',
    fillStart: '#ff7a8a',
    fillEnd: '#d81e46',
    ghostColor: 'rgba(255, 232, 186, 0.92)',
    borderColor: '#ff7c8e',
    glowColor: '#ff4d63',
  },
};

function formatCompactHp(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('en-US');
}

/**
 * Renders Table 5's screen-space Top Wide Gothic 3-Bar Boss Health HUD (~82% canvas width)
 * tucked cleanly inside the reserved y = 0..34 header strip above the single-screen arch (y = 36).
 * - Left: Current Phase title (`I · 铜钟封印` / `II · 齿轮暴走` / `III · 午夜破晓`)
 * - Right: 3 diamond phase markers (`◆ ◆ ◆`), extinguishing one per shattered bar
 * - Bar: Gradient live HP + bright ghost catch-up trail + left-to-right refill animation + compact HP text
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderBelfryTopBossBar(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
): void {
  const belfry = sim.belfryBoss;
  if (!belfry || sim.tableNumber !== 5) return;

  const w = sim.layout.width; // 360
  const barOuterW = Math.round(w * 0.82); // 295u (~82% screen width)
  const barX = Math.round((w - barOuterW) * 0.5); // 32u
  const topY = 4;
  const panelH = 29;
  const meta = BELFRY_PHASE_META[belfry.phase];
  const refill = Math.max(0, Math.min(1, belfry.phaseRefillProgress));
  const hpFrac =
    belfry.phaseMaxHp > 0 ? Math.max(0, Math.min(1, belfry.phaseHp / belfry.phaseMaxHp)) : 0;
  const ghostFrac =
    belfry.phaseMaxHp > 0 ? Math.max(0, Math.min(1, belfry.phaseGhostHp / belfry.phaseMaxHp)) : 0;

  ctx.save();

  // Subtle gothic dark obsidian housing plate (zero arch occlusion)
  ctx.beginPath();
  ctx.roundRect(barX - 5, topY - 1, barOuterW + 10, panelH + 2, 7);
  ctx.fillStyle = 'rgba(12, 13, 22, 0.9)';
  ctx.fill();
  ctx.strokeStyle =
    belfry.phaseBreakFlashTimer > 0
      ? 'rgba(255, 242, 196, 0.95)'
      : hexToRgba(meta.borderColor, 0.58);
  ctx.lineWidth = belfry.phaseBreakFlashTimer > 0 ? 1.8 : 1.1;
  ctx.stroke();

  // Phase break glow flare
  if (belfry.phaseBreakFlashTimer > 0) {
    const flashA = Math.min(1, belfry.phaseBreakFlashTimer / 0.45);
    drawAdditiveGlow(
      ctx,
      glowCache,
      w * 0.5,
      topY + panelH * 0.5,
      meta.glowColor,
      90,
      0.34 * flashA,
    );
  }

  // Row 1: Left phase title & Right 3 diamond phase markers (◆ ◆ ◆)
  const headerY = topY + 7.5;
  ctx.font = '800 9.5px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f3eefc';
  ctx.fillText(meta.title, barX + 1, headerY);

  // 3 phase diamonds on the right (remaining bars = 4 - phase: P1->3, P2->2, P3->1)
  const remainingBars = belfry.phaseHp <= 0 && belfry.phase === 3 ? 0 : 4 - belfry.phase;
  for (let i = 0; i < 3; i += 1) {
    const dx = barX + barOuterW - 6 - (2 - i) * 12;
    const dy = headerY;
    const lit = i < remainingBars;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.beginPath();
    ctx.moveTo(0, -4.2);
    ctx.lineTo(3.8, 0);
    ctx.lineTo(0, 4.2);
    ctx.lineTo(-3.8, 0);
    ctx.closePath();
    if (lit) {
      ctx.fillStyle = i === 0 ? '#ff6b80' : i === 1 ? '#d6b26e' : '#8ad2ff';
      ctx.fill();
      ctx.strokeStyle = '#fff5dc';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(42, 44, 62, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 138, 168, 0.45)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Row 2: Wide Boss HP Bar Track
  const trackY = topY + 14.5;
  const trackH = 11.5;
  ctx.beginPath();
  ctx.roundRect(barX, trackY, barOuterW, trackH, 4.5);
  ctx.fillStyle = '#181424';
  ctx.fill();

  const innerPad = 1.5;
  const innerW = barOuterW - innerPad * 2;
  const innerH = trackH - innerPad * 2;
  const liveW = innerW * hpFrac * refill;
  const ghostW = innerW * ghostFrac * refill;

  // Clip inside rounded bar track
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(barX + innerPad, trackY + innerPad, innerW, innerH, 3.2);
  ctx.clip();

  // Ghost HP catch-up bar
  if (ghostW > liveW + 0.5) {
    ctx.fillStyle = meta.ghostColor;
    ctx.fillRect(barX + innerPad, trackY + innerPad, ghostW, innerH);
  }

  // Live HP gradient bar
  if (liveW > 0.5) {
    const barGrad = ctx.createLinearGradient(barX + innerPad, trackY, barX + barOuterW, trackY);
    barGrad.addColorStop(0, meta.fillStart);
    barGrad.addColorStop(1, meta.fillEnd);
    ctx.fillStyle = barGrad;
    ctx.fillRect(barX + innerPad, trackY + innerPad, liveW, innerH);

    // Top specular gloss strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect(barX + innerPad, trackY + innerPad, liveW, innerH * 0.38);
  }

  // Subtle bar-break white flash wash inside track
  if (belfry.phaseBreakFlashTimer > 0) {
    const fA = Math.min(0.65, (belfry.phaseBreakFlashTimer / 0.45) * 0.65);
    ctx.fillStyle = `rgba(255, 248, 224, ${fA.toFixed(3)})`;
    ctx.fillRect(barX + innerPad, trackY + innerPad, innerW, innerH);
  }
  ctx.restore();

  // Crisp metallic bar border
  ctx.beginPath();
  ctx.roundRect(barX, trackY, barOuterW, trackH, 4.5);
  ctx.strokeStyle = hexToRgba(meta.borderColor, 0.85);
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Compact HP readout centered on the bar
  const hpText = `${formatCompactHp(belfry.phaseHp)} / ${formatCompactHp(belfry.phaseMaxHp)}`;
  ctx.font = '800 8.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgba(12, 10, 20, 0.9)';
  ctx.strokeText(hpText, barX + barOuterW * 0.5, trackY + trackH * 0.5 + 0.5);
  ctx.fillStyle = '#fff9ee';
  ctx.fillText(hpText, barX + barOuterW * 0.5, trackY + trackH * 0.5 + 0.5);

  ctx.restore();
}
