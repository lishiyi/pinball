import { DECK_SPLIT_Y } from '../cameraController';
import type { BelfryBossState, RoomSimulation, SimEnemy } from '../simulation/types';
import type { TableLayout } from '../tableBuilder';
import {
  drawExpressiveEyes,
  drawSculptedBody,
  type EyeExpressionState,
} from './miniaturePrimitives';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import {
  drawMetalRivet,
  drawPrismLensTexture,
  drawSolidProgressArc,
  hexToRgba,
  type TableArtTheme,
} from './playfieldInserts';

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
    // Phase II: Dark-moon purple-gold halo + Dual Interlocked Sculpted Shadow Gears
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 5.2);
    drawAdditiveGlow(ctx, glowCache, cx, cy, '#a879e6', pendulum.radius * 1.55, 0.2 + pulse * 0.08);

    const gears = layout.belfryGears ?? [
      { id: 'belfry-gear-left', x: 122, y: 955, radius: 44, dir: -1 as const, accel: 360 },
      { id: 'belfry-gear-right', x: 210, y: 955, radius: 44, dir: 1 as const, accel: 360 },
    ];
    const gearAngle = belfry ? belfry.gearAngle : elapsedSeconds * 1.45;

    for (let i = 0; i < gears.length; i += 1) {
      const g = gears[i]!;
      const isLeft = i === 0;
      const ang = g.dir * gearAngle + (isLeft ? 0 : Math.PI / 12);
      const primaryCol = isLeft ? '#a879e6' : '#d6b26e';
      const rimHi = isLeft ? 'rgba(218, 188, 255, 0.62)' : 'rgba(255, 232, 168, 0.62)';
      const rimMid = isLeft ? 'rgba(132, 92, 198, 0.34)' : 'rgba(176, 134, 66, 0.34)';
      const rimDark = isLeft ? 'rgba(28, 18, 48, 0.58)' : 'rgba(38, 26, 16, 0.58)';

      drawAdditiveGlow(ctx, glowCache, g.x, g.y, primaryCol, g.radius * 1.25, 0.14 + pulse * 0.06);

      ctx.save();
      ctx.translate(g.x, g.y);

      // Subtle grounded rim shadow beneath rotating shadow-gear
      ctx.beginPath();
      ctx.arc(1.5, 2.2, g.radius * 0.96, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.lineWidth = 6.5;
      ctx.stroke();

      ctx.save();
      ctx.rotate(ang);

      // 1. Sculpted 12-tooth chamfered metallic-translucent outer gear ring (hollow center via evenodd)
      const teeth = 12;
      const outerR = g.radius;
      const rootR = g.radius * 0.84;
      const innerRimR = g.radius * 0.66;
      const hubOuterR = g.radius * 0.28;
      ctx.beginPath();
      for (let t = 0; t < teeth; t += 1) {
        const a0 = (t / teeth) * Math.PI * 2;
        const a1 = ((t + 0.22) / teeth) * Math.PI * 2;
        const a2 = ((t + 0.52) / teeth) * Math.PI * 2;
        const a3 = ((t + 0.74) / teeth) * Math.PI * 2;
        const x0 = Math.cos(a0) * rootR;
        const y0 = Math.sin(a0) * rootR;
        if (t === 0) ctx.moveTo(x0, y0);
        else ctx.lineTo(x0, y0);
        ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
        ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
        ctx.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
      }
      ctx.closePath();
      ctx.moveTo(innerRimR, 0);
      ctx.arc(0, 0, innerRimR, 0, Math.PI * 2, true);

      const gearGrad = ctx.createRadialGradient(
        -g.radius * 0.25,
        -g.radius * 0.25,
        innerRimR * 0.7,
        0,
        0,
        outerR,
      );
      gearGrad.addColorStop(0, rimHi);
      gearGrad.addColorStop(0.55, rimMid);
      gearGrad.addColorStop(1, rimDark);
      ctx.fillStyle = gearGrad;
      ctx.fill('evenodd');
      ctx.strokeStyle = rimHi;
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Recessed inner race track line along toothed ring
      ctx.beginPath();
      ctx.arc(0, 0, g.radius * 0.75, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(primaryCol, 0.32);
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // 2. Six tapered gothic filigree spokes (sculpted width + specular spine + junction rivet)
      const spokes = 6;
      for (let s = 0; s < spokes; s += 1) {
        const sa = (s / spokes) * Math.PI * 2;
        ctx.save();
        ctx.rotate(sa);
        ctx.beginPath();
        ctx.moveTo(hubOuterR - 1, -2.5);
        ctx.quadraticCurveTo((hubOuterR + innerRimR) * 0.5, -1.1, innerRimR + 1, -3.0);
        ctx.lineTo(innerRimR + 1, 3.0);
        ctx.quadraticCurveTo((hubOuterR + innerRimR) * 0.5, 1.1, hubOuterR - 1, 2.5);
        ctx.closePath();
        ctx.fillStyle = rimMid;
        ctx.fill();
        ctx.strokeStyle = hexToRgba(primaryCol, 0.48);
        ctx.lineWidth = 0.85;
        ctx.stroke();

        // Subtle metallic ridge down spoke center
        ctx.beginPath();
        ctx.moveTo(hubOuterR + 1, 0);
        ctx.lineTo(innerRimR - 1, 0);
        ctx.strokeStyle = hexToRgba(isLeft ? '#ead6ff' : '#fff0c4', 0.38);
        ctx.lineWidth = 0.7;
        ctx.stroke();

        // Rim-spoke junction micro-rivet
        ctx.beginPath();
        ctx.arc(g.radius * 0.75, 0, 1.35, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(isLeft ? '#e4ccff' : '#ffebb2', 0.65);
        ctx.fill();
        ctx.restore();
      }

      // 3. Sculpted metallic center hub bushing
      ctx.beginPath();
      ctx.arc(0, 0, hubOuterR, 0, Math.PI * 2);
      ctx.fillStyle = rimDark;
      ctx.fill();
      ctx.strokeStyle = rimHi;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, hubOuterR * 0.52, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10, 8, 18, 0.72)';
      ctx.fill();
      ctx.strokeStyle = hexToRgba(primaryCol, 0.52);
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();

      // 4. Sleek curved directional slipstream arcs showing tangential deflection direction
      const swirlR = g.radius * 0.49;
      ctx.save();
      ctx.rotate(ang * 1.15);
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k += 1) {
        const baseA = (k * Math.PI * 2) / 3;
        const arcSpan = 0.56;
        const startA = g.dir > 0 ? baseA - arcSpan : baseA;
        const endA = g.dir > 0 ? baseA : baseA + arcSpan;
        ctx.beginPath();
        ctx.arc(0, 0, swirlR, startA, endA);
        ctx.strokeStyle = hexToRgba(isLeft ? '#d8b4ff' : '#ffe49e', 0.36 + pulse * 0.14);
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Sleek tapered dart tip pointing in rotation direction
        const tipA = g.dir > 0 ? endA + 0.04 : startA - 0.04;
        ctx.save();
        ctx.rotate(tipA);
        ctx.translate(swirlR, 0);
        ctx.rotate(g.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        ctx.beginPath();
        ctx.moveTo(4.2, 0);
        ctx.lineTo(-1.8, -2.3);
        ctx.lineTo(-0.5, 0);
        ctx.lineTo(-1.8, 2.3);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(isLeft ? '#ead8ff' : '#fff0c2', 0.68);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      ctx.restore();
    }
    return;
  }

  // Phase III: Crimson blood-moon eclipse halo + Cathedral Blood-Moon Scythe Pendulum
  const phaseAngle = belfry ? belfry.pendulumPhase : elapsedSeconds * 2.15;
  const deflecting = Boolean(belfry?.pendulumDeflectActive);
  const swingAngle = Math.sin(phaseAngle) * 0.68;
  const swingVelSign = Math.cos(phaseAngle) >= 0 ? 1 : -1;
  const pivotX = cx;
  const pivotY = cy - pendulum.radius * 0.68;
  const rodLen = pendulum.radius * 1.12;
  const bobX = pivotX + Math.sin(swingAngle) * rodLen;
  const bobY = pivotY + Math.cos(swingAngle) * rodLen;
  const bobArcAngle = Math.PI * 0.5 - swingAngle;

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
  // 1. Subtle engraved blood-moon outer astrolabe ring
  ctx.beginPath();
  ctx.arc(cx, cy, pendulum.radius, 0, Math.PI * 2);
  ctx.strokeStyle = deflecting ? 'rgba(255, 92, 114, 0.36)' : 'rgba(214, 86, 112, 0.22)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 2. Recessed dark astrolabe swing track groove + gilded guide rail
  const trackStart = Math.PI * 0.5 - 0.8;
  const trackEnd = Math.PI * 0.5 + 0.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, rodLen, trackStart, trackEnd);
  ctx.strokeStyle = 'rgba(10, 6, 14, 0.62)';
  ctx.lineWidth = 5.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pivotX + 0.6, pivotY + 0.8, rodLen, trackStart, trackEnd);
  ctx.strokeStyle = 'rgba(255, 224, 168, 0.2)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pivotX, pivotY, rodLen, trackStart, trackEnd);
  ctx.strokeStyle = deflecting ? 'rgba(255, 206, 128, 0.58)' : 'rgba(196, 122, 138, 0.42)';
  ctx.lineWidth = 1.55;
  ctx.stroke();

  // Dynamic motion-wake energy ribbon trailing behind the swinging scythe
  const wakeSpan = deflecting ? 0.32 : 0.22;
  const wakeStart = swingVelSign > 0 ? bobArcAngle : bobArcAngle - wakeSpan;
  const wakeEnd = swingVelSign > 0 ? bobArcAngle + wakeSpan : bobArcAngle;
  const clampedWakeStart = Math.max(trackStart, Math.min(trackEnd, wakeStart));
  const clampedWakeEnd = Math.max(trackStart, Math.min(trackEnd, wakeEnd));
  if (clampedWakeEnd - clampedWakeStart > 0.02) {
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, rodLen, clampedWakeStart, clampedWakeEnd);
    ctx.strokeStyle = deflecting ? 'rgba(255, 198, 118, 0.46)' : 'rgba(255, 77, 99, 0.34)';
    ctx.lineWidth = 3.2;
    ctx.stroke();
  }

  // Calibrated astrolabe degree pips (gilded diamonds at center & extremes, fine ticks between)
  for (let i = -3; i <= 3; i += 1) {
    const a = Math.PI * 0.5 + i * 0.24;
    const isMajor = i === 0 || Math.abs(i) === 3;
    if (isMajor) {
      const mx = pivotX + Math.cos(a) * rodLen;
      const my = pivotY + Math.sin(a) * rodLen;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(a);
      const sz = i === 0 ? 3.4 : 2.3;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(0, -sz * 0.72);
      ctx.lineTo(-sz, 0);
      ctx.lineTo(0, sz * 0.72);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? '#ffd87a' : 'rgba(232, 184, 140, 0.72)';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.75;
      ctx.stroke();
      ctx.restore();
    } else {
      const r0 = rodLen - 3.0;
      const r1 = rodLen + 3.0;
      ctx.beginPath();
      ctx.moveTo(pivotX + Math.cos(a) * r0, pivotY + Math.sin(a) * r0);
      ctx.lineTo(pivotX + Math.cos(a) * r1, pivotY + Math.sin(a) * r1);
      ctx.strokeStyle = 'rgba(220, 152, 164, 0.52)';
      ctx.lineWidth = 1.05;
      ctx.stroke();
    }
  }

  // 3. Grounded cast shadow offset (+3, +5) under the hovering pendulum rod, scythe & bob
  const bladeSpan = deflecting ? 27 : 22;
  ctx.save();
  ctx.translate(3.0, 5.0);
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(bobX, bobY);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.lineWidth = 4.6;
  ctx.stroke();
  ctx.save();
  ctx.translate(bobX, bobY);
  ctx.rotate(-swingAngle);
  ctx.beginPath();
  ctx.moveTo(-bladeSpan, -3.5);
  ctx.quadraticCurveTo(0, 13.5, bladeSpan, -3.5);
  ctx.quadraticCurveTo(0, 3.8, -bladeSpan, -3.5);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 10.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // 4. Sculpted fluted gothic pendulum lance shaft + decorative mid-collar ring
  ctx.save();
  ctx.translate(pivotX, pivotY);
  ctx.rotate(-swingAngle);

  // Tapered metallic shaft body
  const rodGrad = ctx.createLinearGradient(-2.6, 0, 2.6, 0);
  rodGrad.addColorStop(0, '#f4dce0');
  rodGrad.addColorStop(0.45, '#9e7a86');
  rodGrad.addColorStop(1, '#2a1622');
  ctx.beginPath();
  ctx.moveTo(-2.4, 3);
  ctx.lineTo(-1.35, rodLen * 0.48);
  ctx.lineTo(-2.2, rodLen - 8);
  ctx.lineTo(2.2, rodLen - 8);
  ctx.lineTo(1.35, rodLen * 0.48);
  ctx.lineTo(2.4, 3);
  ctx.closePath();
  ctx.fillStyle = rodGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Left-edge specular metallic glint down shaft
  ctx.beginPath();
  ctx.moveTo(-1.0, 6);
  ctx.lineTo(-0.55, rodLen - 11);
  ctx.strokeStyle = 'rgba(255, 244, 232, 0.65)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Decorative antique-gold mid-shaft collar ring
  const collarY = rodLen * 0.48;
  ctx.beginPath();
  ctx.roundRect(-3.4, collarY - 2.4, 6.8, 4.8, 1.8);
  ctx.fillStyle = '#c89b52';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2.2, collarY - 1.1);
  ctx.lineTo(2.2, collarY - 1.1);
  ctx.strokeStyle = '#fff0c4';
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.restore();

  // 5. Ornate rose-pinion pivot crown medallion at (pivotX, pivotY)
  ctx.save();
  ctx.translate(pivotX, pivotY);
  ctx.beginPath();
  ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
  const pivotGrad = ctx.createLinearGradient(-6, -6, 6, 6);
  pivotGrad.addColorStop(0, '#f4dca2');
  pivotGrad.addColorStop(0.5, '#966d36');
  pivotGrad.addColorStop(1, '#26141a');
  ctx.fillStyle = pivotGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.15;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 5.2, Math.PI * 0.92, Math.PI * 1.62);
  ctx.strokeStyle = 'rgba(255, 248, 224, 0.78)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Ruby center jewel in pivot crown
  const pivGemGrad = ctx.createRadialGradient(-1, -1, 0.3, 0, 0, 2.8);
  pivGemGrad.addColorStop(0, '#fff2d8');
  pivGemGrad.addColorStop(0.45, '#ff4d63');
  pivGemGrad.addColorStop(1, '#4a0c1e');
  ctx.beginPath();
  ctx.arc(0, 0, 2.7, 0, Math.PI * 2);
  ctx.fillStyle = pivGemGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  ctx.restore();

  // 6. Forged Twin-Crescent Midnight Scythe Blade & Blood-Moon Medallion Bob
  drawAdditiveGlow(
    ctx,
    glowCache,
    bobX,
    bobY,
    deflecting ? '#ffd87a' : '#ff4d63',
    deflecting ? 34 : 26,
    deflecting ? 0.44 : 0.25,
  );
  ctx.save();
  ctx.translate(bobX, bobY);
  ctx.rotate(-swingAngle);

  // Forged crescent scythe body (two-tone crimson-steel with gilded cutting bevel)
  const bladeGrad = ctx.createLinearGradient(0, -4, 0, 12);
  bladeGrad.addColorStop(0, deflecting ? '#ffd87a' : '#c4425c');
  bladeGrad.addColorStop(0.48, deflecting ? '#d93856' : '#6e162e');
  bladeGrad.addColorStop(1, '#260814');
  ctx.beginPath();
  ctx.moveTo(-bladeSpan, -4.2);
  ctx.quadraticCurveTo(0, 14.2, bladeSpan, -4.2);
  ctx.quadraticCurveTo(0, 3.8, -bladeSpan, -4.2);
  ctx.closePath();
  ctx.fillStyle = bladeGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Razor-honed outer metallic cutting bevel along the sweeping lower curve
  ctx.beginPath();
  ctx.moveTo(-bladeSpan + 1.4, -3.2);
  ctx.quadraticCurveTo(0, 12.6, bladeSpan - 1.4, -3.2);
  ctx.strokeStyle = deflecting ? '#fff6d6' : '#ffd898';
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // Engraved dark fuller groove inside scythe wing
  ctx.beginPath();
  ctx.moveTo(-bladeSpan * 0.72, -0.8);
  ctx.quadraticCurveTo(0, 7.6, bladeSpan * 0.72, -0.8);
  ctx.strokeStyle = 'rgba(20, 6, 14, 0.58)';
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Sculpted antique-gold & obsidian outer medallion bezel
  const bezelGrad = ctx.createLinearGradient(-10, -10, 10, 10);
  bezelGrad.addColorStop(0, '#fff0c2');
  bezelGrad.addColorStop(0.45, '#c4944a');
  bezelGrad.addColorStop(1, '#361c1c');
  ctx.beginPath();
  ctx.arc(0, 0, 10.2, 0, Math.PI * 2);
  ctx.fillStyle = bezelGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // 4 micro-claws gripping the blood-moon ruby dome
  for (let c = 0; c < 4; c += 1) {
    ctx.save();
    ctx.rotate((c * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(10.6, -1.6);
    ctx.lineTo(7.2, -0.8);
    ctx.lineTo(7.2, 0.8);
    ctx.lineTo(10.6, 1.6);
    ctx.closePath();
    ctx.fillStyle = '#f0d494';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.restore();
  }

  // Faceted Blood-Moon Ruby Core Dome (lit from top-left 35 deg)
  const bobGrad = ctx.createRadialGradient(-2.6, -2.8, 0.9, 0, 0, 8.2);
  bobGrad.addColorStop(0, '#fff8e2');
  bobGrad.addColorStop(0.32, deflecting ? '#ffd87a' : '#ff667e');
  bobGrad.addColorStop(0.7, '#b01638');
  bobGrad.addColorStop(1, '#340614');
  ctx.beginPath();
  ctx.arc(0, 0, 7.8, 0, Math.PI * 2);
  ctx.fillStyle = bobGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(24, 10, 18, 0.8)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Engraved golden astrolabe inner reticle & top-left crystal highlight crescent
  ctx.beginPath();
  ctx.arc(0, 0, 4.3, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 224, 160, 0.56)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 6.2, Math.PI * 0.96, Math.PI * 1.54);
  ctx.strokeStyle = 'rgba(255, 255, 245, 0.82)';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * Renders Phase 3's open Weakpoint Breach sensor behind Boss at (166, 722)
 * as a gilded gothic clock-core dimensional rift with sculpted compass pointers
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
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 11);

  drawAdditiveGlow(ctx, glowCache, x, y, '#ffd87a', r * 2.6, 0.34 + pulse * 0.2);
  drawAdditiveGlow(ctx, glowCache, x, y, '#ff4d63', r * 1.95, 0.28);

  ctx.save();
  ctx.translate(x, y);

  // 1. Fractured obsidian-gold rift bezel housing
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(18, 6, 14, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 216, 122, 0.65)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // 2. Radiant gilded-crimson prism lens core
  const coreR = r * (0.74 + pulse * 0.05);
  const coreG = ctx.createRadialGradient(-coreR * 0.2, -coreR * 0.2, 1.2, 0, 0, coreR);
  coreG.addColorStop(0, '#fffdf2');
  coreG.addColorStop(0.42, '#ffd87a');
  coreG.addColorStop(0.82, '#e84464');
  coreG.addColorStop(1, 'rgba(92, 12, 34, 0.88)');
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fillStyle = coreG;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, coreR - 0.8), 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(-elapsedSeconds * 1.6);
  drawPrismLensTexture(ctx, coreR, '#ffd87a', 0.68 + pulse * 0.24, 8);
  ctx.restore();

  // Counter-rotating delicate engraved astrolabe notches around core
  ctx.save();
  ctx.rotate(-elapsedSeconds * 1.4);
  ctx.strokeStyle = 'rgba(255, 240, 192, 0.72)';
  ctx.lineWidth = 0.95;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const r0 = r * 0.76;
    const r1 = r * (i % 2 === 0 ? 0.96 : 0.88);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Beveled countdown progress bezel
  drawSolidProgressArc(ctx, 0, 0, r + 3.4, frac, '#ffd87a', 2.4, 'rgba(16, 8, 18, 0.78)', 3.8);

  // 4. Four slender sculpted gothic compass-needle pointers pulsing inward
  const rot = elapsedSeconds * 2.4;
  const inwardShift = pulse * 2.0;
  for (let i = 0; i < 4; i += 1) {
    const a = rot + (i * Math.PI) / 2;
    ctx.save();
    ctx.rotate(a);
    const tip = r * 0.58 - inwardShift;
    const mid = r * 1.02 - inwardShift * 0.5;
    const tail = r * 1.24 - inwardShift * 0.5;
    // Upper light bevel facet
    ctx.beginPath();
    ctx.moveTo(tip, 0);
    ctx.lineTo(tail, -2.9);
    ctx.lineTo(mid, 0);
    ctx.closePath();
    ctx.fillStyle = '#fff5d2';
    ctx.fill();
    // Lower shaded crimson-gold facet
    ctx.beginPath();
    ctx.moveTo(tip, 0);
    ctx.lineTo(mid, 0);
    ctx.lineTo(tail, 2.9);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#e8a848' : '#ff667e';
    ctx.fill();
    // Crisp dark ink outline
    ctx.beginPath();
    ctx.moveTo(tip, 0);
    ctx.lineTo(tail, -2.9);
    ctx.lineTo(mid, 0);
    ctx.lineTo(tail, 2.9);
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Renders the live rotating 12-tooth chamfered gothic clockwork gear halo behind the Table 5 True Boss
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
  const gearSpin = elapsedSeconds * (isPhase3 ? 2.2 : isPhase2 ? 1.5 : 0.72);

  ctx.save();
  ctx.rotate(gearSpin);
  const teeth = 12;
  const rIn = r * 0.96;
  const rOut = r * 1.15;

  // Proper chamfered trapezoidal clockwork gear teeth (matching machined cathedral gears)
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.2) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.54) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.74) / teeth) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    else ctx.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    ctx.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
    ctx.lineTo(Math.cos(a2) * rOut, Math.sin(a2) * rOut);
    ctx.lineTo(Math.cos(a3) * rIn, Math.sin(a3) * rIn);
  }
  ctx.closePath();

  const gearGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.4, 0, 0, rOut);
  if (isPhase3) {
    gearGrad.addColorStop(0, '#6e2438');
    gearGrad.addColorStop(0.68, '#421222');
    gearGrad.addColorStop(1, '#240814');
  } else if (isPhase2) {
    gearGrad.addColorStop(0, '#503470');
    gearGrad.addColorStop(0.68, '#2d1c44');
    gearGrad.addColorStop(1, '#190f28');
  } else {
    gearGrad.addColorStop(0, '#445270');
    gearGrad.addColorStop(0.68, '#252e42');
    gearGrad.addColorStop(1, '#151a28');
  }
  ctx.fillStyle = gearGrad;
  ctx.fill();
  ctx.strokeStyle = isPhase3 ? '#e88268' : isPhase2 ? '#d6b26e' : '#96b4d8';
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // Inner engraved antique trim ring inside the gear rim
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.89, 0, Math.PI * 2);
  ctx.strokeStyle = isPhase3
    ? 'rgba(255, 216, 122, 0.42)'
    : isPhase2
      ? 'rgba(214, 178, 110, 0.42)'
      : 'rgba(182, 212, 245, 0.36)';
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders live 3-phase foreground emblems over the Table 5 True Boss HD WebP sticker:
 * - Phase 1 (铜钟封印): Silver-blue protective bell-seal shield ring with 4 cardinal clasps
 * - Phase 2 (齿轮暴走): Orbiting sculpted miniature antique-gold & amethyst bevel gears
 * - Phase 3 (午夜破晓): Refined crimson-gold blood-moon eclipse corona arcs with diamond tips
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
    ctx.lineWidth = 2.0;
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + elapsedSeconds * 0.4;
      drawMetalRivet(
        ctx,
        Math.cos(a) * r * 1.04,
        Math.sin(a) * r * 1.04,
        2.5,
        '#d6eeff',
        '#32537d',
        '#ffffff',
      );
    }
  } else if (phase === 2) {
    const pulse = 0.68 + 0.32 * Math.sin(elapsedSeconds * 7.5);
    for (let i = 0; i < 2; i += 1) {
      const a = elapsedSeconds * 2.0 + i * Math.PI;
      const gx = Math.cos(a) * r * 1.08;
      const gy = Math.sin(a) * r * 1.08;
      const isGold = i === 0;
      drawClockworkGearShape(
        ctx,
        gx,
        gy,
        6.2,
        6,
        (isGold ? 1 : -1) * elapsedSeconds * 3.6,
        hexToRgba(isGold ? '#ffebb2' : '#dec2ff', 0.92 * pulse),
        isGold ? 'rgba(136, 94, 34, 0.88)' : 'rgba(72, 42, 118, 0.88)',
        1.05,
      );
      ctx.beginPath();
      ctx.arc(gx, gy, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = isGold ? '#fff6d6' : '#f2e0ff';
      ctx.fill();
    }
  } else {
    const pulse = 0.72 + 0.28 * Math.sin(elapsedSeconds * 11);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const a0 = -elapsedSeconds * 2.1 + (i * Math.PI * 2) / 3;
      const arcEnd = a0 + 0.86;
      // Soft crimson eclipse corona arc
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.06, a0, arcEnd);
      ctx.strokeStyle = `rgba(255, 84, 108, ${(0.68 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      // Crisp gilded inner crescent filament
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.06, a0 + 0.14, arcEnd - 0.08);
      ctx.strokeStyle = `rgba(255, 224, 150, ${(0.84 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.0;
      ctx.stroke();
      // Tiny diamond star node at leading tip of each crescent
      ctx.save();
      ctx.rotate(a0);
      ctx.translate(r * 1.06, 0);
      ctx.beginPath();
      ctx.moveTo(2.4, 0);
      ctx.lineTo(0, -1.6);
      ctx.lineTo(-2.4, 0);
      ctx.lineTo(0, 1.6);
      ctx.closePath();
      ctx.fillStyle = '#fff3cc';
      ctx.fill();
      ctx.restore();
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
