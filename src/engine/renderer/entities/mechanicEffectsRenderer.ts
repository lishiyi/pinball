import type { TableNumber } from '../../../data/biomes';
import type { MechanicVisualState } from '../../mechanics/types';
import type {
  ActiveArcProjectile,
  ActiveFrostArc,
  ActiveResonanceWave,
  SimEchoBumper,
  SimPickupMote,
} from '../../tableSimulation';
import { computeBumperJellyScale } from '../jellyMotion';
import {
  drawAdditiveGlow,
  drawCachedGlow as drawGlow,
  drawCachedSparkle as drawSparkle,
  type OffscreenGlowCache,
} from '../offscreenCache';
import {
  drawBeveledMetalBase,
  drawContactShadowEllipse,
  drawMetalRivet,
  drawPlayfieldInsert,
  drawRecessedWell,
  drawRotatingRuneSegments,
  drawSolidProgressArc,
  getTableArtTheme,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
  traceRegularPolygon,
} from '../playfieldInserts';

export function renderMyceliumRing(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
  bellowsBoostTimer = 0,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const charge = visual.charge ?? 0;
  const maxCharge = Math.max(1, visual.maxCharge ?? 3);
  const r = visual.radius;
  const theme = visual.theme ?? 'mycelium';
  const artTheme = getTableArtTheme(tableNumber);
  const sample = (id: string, target: number) =>
    sampleIncandescent ? sampleIncandescent(id, target) : target;
  const primaryColor =
    theme === 'vortex'
      ? '#c490ff'
      : theme === 'crystal'
        ? '#6ec8ff'
        : theme === 'bellows'
          ? '#ff8c2e'
          : '#5bd1a4';

  if (theme === 'bellows') {
    const boostActive = bellowsBoostTimer > 0;
    const breathe = 0.5 + 0.5 * Math.sin(elapsedSeconds * (boostActive ? 9.5 : 3.6));
    const intensity = sample(
      'bellows-core-glow',
      Math.min(
        1,
        0.16 + (charge / maxCharge) * 0.58 + visual.pulse * 0.35 + (boostActive ? 0.35 : 0),
      ),
    );

    if (intensity > 0.16 || boostActive) {
      drawAdditiveGlow(
        ctx,
        glowCache,
        visual.x,
        visual.y,
        boostActive ? '#ffd166' : '#ff8c2e',
        r * (boostActive ? 2.55 : 2.15),
        Math.min(0.65, 0.12 + intensity * 0.38 + breathe * 0.1),
      );
    }

    ctx.save();
    ctx.translate(visual.x, visual.y);

    // 1. Carbon-steel riveted octagonal furnace housing
    drawBeveledMetalBase(ctx, 0, 0, r + 1.2, artTheme, {
      sides: 8,
      rotation: Math.PI / 8,
      rivetCount: 4,
      rivetRadius: 1.65,
      rivetOffset: r - 0.6,
      lit: boostActive || charge > 0 || intensity > 0.4,
      outerLip: 2.6,
    });

    // Dark recessed furnace chamber cavity
    ctx.beginPath();
    ctx.arc(0, 0, r - 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#120d0c';
    ctx.fill();

    // 2. Three backlit sector furnace hearth light-panes (1 -> 2 -> 3) with ~100ms thermal afterglow & prism ribs
    const segSpan = (Math.PI * 2) / maxCharge;
    const gap = 0.18;
    const paneOuterR = r - 3.6;
    const paneInnerR = 7.4;
    for (let i = 0; i < maxCharge; i += 1) {
      const a0 = -Math.PI / 2 + i * segSpan + gap * 0.5;
      const a1 = -Math.PI / 2 + (i + 1) * segSpan - gap * 0.5;
      const aMid = (a0 + a1) * 0.5;
      const rawPane = boostActive ? 0.85 + breathe * 0.15 : i < charge ? 0.94 : 0.08;
      const paneLvl = sample(`bellows-pane-${i}`, rawPane);

      ctx.beginPath();
      ctx.arc(0, 0, paneOuterR, a0, a1);
      ctx.arc(0, 0, paneInnerR, a1, a0, true);
      ctx.closePath();

      // Always paint dark frosted amber base first so incandescent decay blends smoothly
      ctx.fillStyle = 'rgba(26, 15, 14, 0.9)';
      ctx.fill();

      if (paneLvl > 0.08) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, paneLvl);
        const paneGrad = ctx.createRadialGradient(
          Math.cos(aMid) * (paneInnerR + 4),
          Math.sin(aMid) * (paneInnerR + 4),
          1,
          0,
          0,
          paneOuterR,
        );
        paneGrad.addColorStop(0, '#fff7d8');
        paneGrad.addColorStop(0.35, boostActive ? '#ffd166' : '#ff9f43');
        paneGrad.addColorStop(0.85, '#c94a14');
        paneGrad.addColorStop(1, '#5e1e0a');
        ctx.fillStyle = paneGrad;
        ctx.fill();
        ctx.restore();
      }

      ctx.strokeStyle =
        paneLvl > 0.2 ? hexToRgba('#ffe096', 0.2 + paneLvl * 0.42) : 'rgba(8, 6, 10, 0.85)';
      ctx.lineWidth = 1.0;
      ctx.stroke();

      // 3 fine molded prism diffraction ribs inside each furnace hearth pane
      ctx.strokeStyle = `rgba(255, 250, 232, ${(0.08 + paneLvl * 0.36).toFixed(3)})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let rib = 0; rib < 3; rib += 1) {
        const ra = a0 + (a1 - a0) * (0.24 + rib * 0.26);
        ctx.moveTo(Math.cos(ra) * (paneInnerR + 1.2), Math.sin(ra) * (paneInnerR + 1.2));
        ctx.lineTo(Math.cos(ra) * (paneOuterR - 1.4), Math.sin(ra) * (paneOuterR - 1.4));
      }
      ctx.stroke();
    }

    // 3. Central carbon-steel louvered vent grille over furnace hearth core
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, paneInnerR + 1.6, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1d24';
    ctx.fill();
    ctx.strokeStyle = '#6b707c';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.clip();

    // Glowing hearth bed visible through louver slits
    const coreGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, paneInnerR + 1);
    coreGlow.addColorStop(0, boostActive || charge > 0 ? '#ffd166' : '#8a3a18');
    coreGlow.addColorStop(0.65, boostActive || charge > 0 ? '#ff6b1a' : '#3a1810');
    coreGlow.addColorStop(1, '#120a0a');
    ctx.fillStyle = coreGlow;
    ctx.fillRect(-paneInnerR - 2, -paneInnerR - 2, (paneInnerR + 2) * 2, (paneInnerR + 2) * 2);

    // 4 horizontal brushed carbon-steel louver slats with top specular catch-light
    for (let s = -2; s <= 2; s += 1) {
      const sy = s * 3.1;
      ctx.fillStyle = '#323640';
      ctx.fillRect(-paneInnerR - 2, sy - 0.9, (paneInnerR + 2) * 2, 1.55);
      ctx.fillStyle = 'rgba(218, 226, 238, 0.45)';
      ctx.fillRect(-paneInnerR - 2, sy - 0.9, (paneInnerR + 2) * 2, 0.45);
    }
    ctx.restore();

    // 4. Active bellows updraft airflow ribbons & floating embers at furnace mouth
    if (boostActive) {
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i += 1) {
        const cyc = (elapsedSeconds * 2.8 + i * 0.333) % 1;
        const lx = (i - 1) * 9.5;
        const ly = r * 0.55 - cyc * (r * 1.9);
        const alpha = Math.sin(cyc * Math.PI);
        const sway = Math.sin(elapsedSeconds * 7 + i * 1.9) * 2.8;
        ctx.strokeStyle = hexToRgba('#ff9c3b', alpha * 0.8);
        ctx.lineWidth = 1.85;
        ctx.beginPath();
        ctx.moveTo(lx - 1.5, ly + 8);
        ctx.quadraticCurveTo(lx + sway, ly + 1, lx + 1.0, ly - 7);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(lx + sway * 0.65, ly - 4, 1.75, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba('#ffd166', alpha * 0.95);
        ctx.fill();
      }
    }

    ctx.restore();

    // Rising molten-orange updraft currents at left/right return-rail lower entrances (visible on lower deck) & upper exits
    if (boostActive) {
      const rails = [29.5, 302.5];
      const railBasesY = [844, 556];
      ctx.save();
      ctx.lineCap = 'round';
      for (let b = 0; b < railBasesY.length; b += 1) {
        const baseY = railBasesY[b]!;
        for (let side = 0; side < rails.length; side += 1) {
          const rx = rails[side]!;
          for (let k = 0; k < 2; k += 1) {
            const cyc = (elapsedSeconds * 2.4 + k * 0.5 + side * 0.25 + b * 0.15) % 1;
            const ry = baseY - cyc * 68;
            const alpha = Math.sin(cyc * Math.PI) * 0.74;
            const sway = Math.sin(elapsedSeconds * 6.5 + k * 2 + side) * 3.0;
            ctx.strokeStyle = hexToRgba('#ff8c2e', alpha);
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.moveTo(rx - 2, ry + 11);
            ctx.quadraticCurveTo(rx + sway, ry, rx + 1.5, ry - 11);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(rx + sway * 0.7, ry - 6, 1.6, 0, Math.PI * 2);
            ctx.fillStyle = hexToRgba('#ffd166', Math.min(1, alpha * 1.15));
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
    return;
  }

  if (charge > 0 || visual.pulse > 0.05 || theme === 'vortex') {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      primaryColor,
      r * 2.15,
      0.18 + (charge / maxCharge) * 0.34 + visual.pulse * 0.35,
    );
  }

  // Base: recessed cosmic vortex well for Table 3, or recessed circular acrylic playfield insert for Tables 1 & 2
  if (theme === 'vortex') {
    drawRecessedWell(ctx, {
      x: visual.x,
      y: visual.y,
      radius: r - 2.5,
      rimLight: artTheme.metalLight,
      rimDark: artTheme.metalDark,
      glowColor: charge > 0 ? '#ffbe55' : primaryColor,
      glowAlpha: 0.45 + (charge / maxCharge) * 0.45 + visual.pulse * 0.3,
      swirlAngle: elapsedSeconds * 1.9,
      swirlArms: 4,
    });
  } else {
    drawPlayfieldInsert(ctx, {
      x: visual.x,
      y: visual.y,
      radius: r - 2.5,
      color: primaryColor,
      lit: charge > 0 || visual.pulse > 0.15,
      intensity: Math.min(1, 0.18 + (charge / maxCharge) * 0.65 + visual.pulse * 0.35),
      shape: 'circle',
    });
  }

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Rotating solid inner rune-arc blades + orbital beads (zero setLineDash!)
  drawRotatingRuneSegments(
    ctx,
    0,
    0,
    r - 7.5,
    theme === 'vortex' ? 4 : 3,
    elapsedSeconds * (theme === 'vortex' ? 1.6 : 0.55),
    0.58,
    charge > 0 ? 'rgba(255, 224, 130, 0.78)' : hexToRgba(primaryColor, 0.52),
    theme === 'vortex' ? 1.8 : 1.4,
    charge > 0 ? '#fff5cc' : hexToRgba(primaryColor, 0.78),
    1.5,
  );

  // Recessed outer segmented charge channel + solid backlit charge arcs
  const segSpan = (Math.PI * 2) / maxCharge;
  const gap = 0.24;
  for (let i = 0; i < maxCharge; i += 1) {
    const startA = -Math.PI / 2 + i * segSpan + gap * 0.5;
    const endA = -Math.PI / 2 + (i + 1) * segSpan - gap * 0.5;
    const isLit = i < charge;

    // Recessed dark track under each arc segment
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.6, startA, endA);
    ctx.lineCap = 'round';
    ctx.lineWidth = 5.4;
    ctx.strokeStyle = 'rgba(10, 8, 18, 0.78)';
    ctx.stroke();

    // Segment insert lens (lit radiant or frosted unlit)
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.6, startA, endA);
    ctx.lineWidth = isLit ? 3.4 : 2.2;
    ctx.strokeStyle = isLit
      ? charge >= maxCharge - 1
        ? '#ffbe55'
        : primaryColor
      : hexToRgba(artTheme.metalLight, 0.34);
    ctx.stroke();
  }

  // Center vector emblem + charge counter
  const emblemCol = charge > 0 ? '#fff8ec' : 'rgba(255, 248, 236, 0.45)';
  ctx.fillStyle = emblemCol;
  ctx.strokeStyle = emblemCol;
  if (theme === 'vortex') {
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -4, 4.2, 0.2, Math.PI * 1.65);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -4, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === 'crystal') {
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(4.2, -4);
    ctx.lineTo(0, 1);
    ctx.lineTo(-4.2, -4);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, -4, 4.5, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-1.5, -4, 3, 3.6);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 8px sans-serif';
  ctx.fillStyle = charge > 0 ? '#fff5d4' : 'rgba(255, 248, 236, 0.4)';
  ctx.fillText(
    theme === 'vortex' ? `传送 ${charge}/${maxCharge}` : `充能 ${charge}/${maxCharge}`,
    0,
    9,
  );

  ctx.restore();
}

export function renderPrismReflector(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 3) return;
  const p0 = pts[0]!;
  const p1 = pts[1]!;
  const p2 = pts[2]!;
  const midY = (p0.y + p2.y) * 0.5;

  drawGlow(ctx, glowCache, visual.x, visual.y, '#7fe2ff', 30, 0.24 + visual.pulse * 0.62);

  ctx.save();

  // Contact shadow
  ctx.save();
  ctx.translate(SHADOW_OFFSET_X, SHADOW_OFFSET_Y);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();
  ctx.restore();

  // Top lit crystal facet
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p0.x, midY);
  ctx.closePath();
  ctx.fillStyle = visual.pulse > 0.2 ? '#f0fdff' : '#89dcff';
  ctx.fill();

  // Lower shaded crystal facet
  ctx.beginPath();
  ctx.moveTo(p0.x, midY);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.fillStyle = visual.pulse > 0.2 ? '#9ee9ff' : '#2a78bd';
  ctx.fill();

  // Beveled titanium frame stroke
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.lineWidth = 2.1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#e5f8ff';
  ctx.stroke();

  // Luminous pink-white prism dispersion ridge
  ctx.beginPath();
  ctx.moveTo(p0.x, midY);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255, 200, 238, 0.88)';
  ctx.stroke();

  // Metallic mounting rivets at base corners
  drawMetalRivet(ctx, p0.x, p0.y, 2.0, '#cfdceb', '#5a708a');
  drawMetalRivet(ctx, p2.x, p2.y, 2.0, '#cfdceb', '#5a708a');

  ctx.restore();
}

export function renderStarWheel(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const r = visual.radius;
  const isGolden = visual.golden === true;
  const angle = visual.angle ?? 0;

  drawGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    isGolden ? '#ffbe55' : '#c490ff',
    r * 2.35,
    (isGolden ? 0.5 : 0.36) + visual.pulse * 0.45,
  );

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Contact shadow
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, r * 1.05, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  const wheelJelly = computeBumperJellyScale(visual.pulse, 0.22);
  ctx.scale(wheelJelly.sx, wheelJelly.sy);

  // Rotating 6 sculpted brass/starlight turbine blades
  ctx.save();
  ctx.rotate(angle);
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((Math.PI * 2 * i) / 6);
    const bladeGrad = ctx.createLinearGradient(4, -2.5, r + 2, 2.5);
    bladeGrad.addColorStop(0, isGolden ? '#fff4c4' : '#f0e2ff');
    bladeGrad.addColorStop(0.55, isGolden ? '#e2c06b' : '#b58cff');
    bladeGrad.addColorStop(1, isGolden ? '#7d5d22' : '#4a2a82');

    ctx.beginPath();
    ctx.moveTo(4, -2.2);
    ctx.lineTo(r + 2, -0.9);
    ctx.lineTo(r + 2, 1.4);
    ctx.lineTo(4, 2.2);
    ctx.closePath();
    ctx.fillStyle = bladeGrad;
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(18, 10, 30, 0.72)';
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Metallic clamping collar
  const hubR = r - 3.6;
  const collarGrad = ctx.createLinearGradient(-hubR, -hubR, hubR, hubR);
  collarGrad.addColorStop(0, '#fff2c4');
  collarGrad.addColorStop(0.5, '#e2c06b');
  collarGrad.addColorStop(1, '#7d5d22');
  ctx.beginPath();
  ctx.arc(0, 0, hubR + 1.2, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();

  // 3D domed star jewel center hub
  const hubGrad = ctx.createRadialGradient(-hubR * 0.3, -hubR * 0.3, 1, 0, 0, hubR);
  hubGrad.addColorStop(0, '#fff7dc');
  hubGrad.addColorStop(0.4, isGolden ? '#ffbe55' : visual.pulse > 0.25 ? '#ffe599' : '#9b74f7');
  hubGrad.addColorStop(1, isGolden ? '#8c5308' : '#351c6e');
  ctx.beginPath();
  ctx.arc(0, 0, hubR - 0.8, 0, Math.PI * 2);
  ctx.fillStyle = hubGrad;
  ctx.fill();

  ctx.fillStyle = '#fff8ec';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦', 0, 0.5);
  ctx.restore();
}

export function renderRuneGate(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const r = visual.radius;
  const color = visual.lit ? '#ffbe55' : '#c490ff';

  drawGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    color,
    r * 2.1,
    (visual.lit ? 0.5 : 0.22) + visual.pulse * 0.4,
  );

  const gateJelly = computeBumperJellyScale(visual.pulse, 0.22);

  // Recessed backlit circular rune playfield insert (zero setLineDash!)
  drawPlayfieldInsert(ctx, {
    x: visual.x,
    y: visual.y,
    radius: r - 1.5,
    color,
    lit: visual.lit,
    intensity: visual.lit ? 0.92 : 0.22 + visual.pulse * 0.5,
    shape: 'circle',
    scaleX: gateJelly.sx,
    scaleY: gateJelly.sy,
  });

  ctx.save();
  ctx.translate(visual.x, visual.y);
  ctx.scale(gateJelly.sx, gateJelly.sy);

  // 4 solid rotating brass/starlight rune arc blades around the bezel
  ctx.save();
  ctx.rotate(elapsedSeconds * (visual.lit ? 1.5 : 0.65));
  ctx.lineWidth = visual.lit ? 2.4 : 1.7;
  ctx.lineCap = 'round';
  ctx.strokeStyle = visual.lit ? '#ffe89e' : 'rgba(226, 192, 107, 0.72)';
  for (let i = 0; i < 4; i += 1) {
    const a0 = (Math.PI * i) / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.8, a0 + 0.2, a0 + Math.PI / 2 - 0.35);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = visual.lit ? '#241432' : '#efe0ff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(visual.label ?? '◈', 0, 0.5);
  ctx.restore();
}

/**
 * Renders a themed curved Quadratic-Bezier magic projectile (spore orb / crystal shard /
 * star-meteor / curse-counter orb) with tapered glowing tail and arrival impact burst.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */

export function renderArcProjectile(
  ctx: CanvasRenderingContext2D,
  proj: ActiveArcProjectile,
  glowCache: OffscreenGlowCache,
): void {
  const t = Math.max(0, Math.min(1, proj.elapsed / proj.duration));
  const invT = 1 - t;
  const px = invT * invT * proj.startX + 2 * invT * t * proj.ctrlX + t * t * proj.endX;
  const py = invT * invT * proj.startY + 2 * invT * t * proj.ctrlY + t * t * proj.endY;

  // Tangent vector for directional crystal shard orientation
  const tx = 2 * invT * (proj.ctrlX - proj.startX) + 2 * t * (proj.endX - proj.ctrlX);
  const ty = 2 * invT * (proj.ctrlY - proj.startY) + 2 * t * (proj.endY - proj.ctrlY);
  const angle = Math.atan2(ty, tx);

  let mainColor = '#5bd1a4';
  let coreColor = '#e9fff4';
  let accentColor = '#ffbe55';
  if (proj.style === 'crystal-shard') {
    mainColor = '#6ec8ff';
    coreColor = '#f0fcff';
    accentColor = '#ff99c8';
  } else if (proj.style === 'star-meteor') {
    mainColor = '#c490ff';
    coreColor = '#fff7d6';
    accentColor = '#ffbe55';
  } else if (proj.style === 'curse-counter') {
    mainColor = '#ffd56b';
    coreColor = '#ffffff';
    accentColor = '#5bd1a4';
  } else if (proj.style === 'molten-slag') {
    mainColor = '#ff8c2e';
    coreColor = '#fff4d1';
    accentColor = '#ffd166';
  } else if (proj.style === 'belfry-chime') {
    mainColor = '#a879e6';
    coreColor = '#fff6dc';
    accentColor = '#d6b26e';
  }

  const headAlpha = t < 0.88 ? 1 : Math.max(0, (1 - t) / 0.12);

  // Soft tapered Bezier trail (7 trailing samples, zero setLineDash)
  ctx.save();
  ctx.lineCap = 'round';
  const trailSteps = 7;
  const tailSpan = 0.34;
  let prevX = px;
  let prevY = py;
  for (let i = 1; i <= trailSteps; i += 1) {
    const frac = i / trailSteps;
    const st = Math.max(0, t - frac * tailSpan);
    const si = 1 - st;
    const sx = si * si * proj.startX + 2 * si * st * proj.ctrlX + st * st * proj.endX;
    const sy = si * si * proj.startY + 2 * si * st * proj.ctrlY + st * st * proj.endY;
    const segAlpha = (1 - frac) * 0.68 * headAlpha;
    if (segAlpha > 0.02) {
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(sx, sy);
      ctx.lineWidth = Math.max(1.2, (1 - frac) * 6.2);
      ctx.strokeStyle = hexToRgba(mainColor, segAlpha);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(sx, sy);
      ctx.lineWidth = Math.max(0.7, (1 - frac) * 2.4);
      ctx.strokeStyle = hexToRgba(coreColor, segAlpha * 0.85);
      ctx.stroke();
    }
    prevX = sx;
    prevY = sy;
  }
  ctx.restore();

  // Solid glowing magic projectile head
  if (headAlpha > 0.04) {
    drawGlow(ctx, glowCache, px, py, mainColor, 18, headAlpha * 0.72);
    ctx.save();
    ctx.translate(px, py);
    ctx.globalAlpha = headAlpha;

    if (proj.style === 'crystal-shard') {
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(8.5, 0);
      ctx.lineTo(0, -4.2);
      ctx.lineTo(-6.5, 0);
      ctx.lineTo(0, 4.2);
      ctx.closePath();
      ctx.fillStyle = mainColor;
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(4.2, 0);
      ctx.lineTo(-2.4, 0);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (proj.style === 'star-meteor') {
      ctx.rotate(t * Math.PI * 3);
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 7.2 : 3.2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = accentColor;
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    } else if (proj.style === 'curse-counter') {
      // Sculpted counter-strike spearhead with golden-magenta seal core
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(9.2, 0);
      ctx.lineTo(1.2, -4.6);
      ctx.lineTo(-5.8, 0);
      ctx.lineTo(1.2, 4.6);
      ctx.closePath();
      ctx.fillStyle = mainColor;
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Inner magenta counter-rune diamond
      ctx.beginPath();
      ctx.moveTo(4.6, 0);
      ctx.lineTo(0.8, -2.0);
      ctx.lineTo(-2.6, 0);
      ctx.lineTo(0.8, 2.0);
      ctx.closePath();
      ctx.fillStyle = '#ff5ea8';
      ctx.fill();
    } else {
      // Glowing emerald spore orb / themed orb
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = mainColor;
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-1.4, -1.4, 2.0, 0, Math.PI * 2);
      ctx.fillStyle = coreColor;
      ctx.fill();
    }
    ctx.restore();
  }

  // Arrival impact ring & star sparkle burst in final 22% of flight
  if (t >= 0.78) {
    const bt = (t - 0.78) / 0.22;
    const ringR = 5 + bt * 19;
    const ringAlpha = (1 - bt) * 0.85;
    drawGlow(ctx, glowCache, proj.endX, proj.endY, accentColor, 24, ringAlpha * 0.65);
    drawSparkle(ctx, glowCache, proj.endX, proj.endY, coreColor, 10, ringAlpha);
    ctx.save();
    ctx.globalAlpha = ringAlpha;
    ctx.beginPath();
    ctx.arc(proj.endX, proj.endY, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = Math.max(1.2, 3.2 * (1 - bt));
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders an expanding concentric ground shockwave / crystal resonance ripple (zero shadowBlur, zero setLineDash).
 */

export function renderResonanceWave(
  ctx: CanvasRenderingContext2D,
  wave: ActiveResonanceWave,
  glowCache: OffscreenGlowCache,
): void {
  const t = Math.max(0, Math.min(1, wave.elapsed / wave.duration));
  const eased = 1 - (1 - t) * (1 - t);
  const alpha = (1 - t) * 0.86;
  if (alpha <= 0.02) return;

  const outerR = Math.max(6, wave.maxRadius * eased);
  const innerR = Math.max(4, wave.maxRadius * Math.max(0, eased - 0.22));

  drawGlow(ctx, glowCache, wave.x, wave.y, wave.color, Math.min(54, outerR * 0.65), alpha * 0.42);

  ctx.save();
  // Soft translucent fill pulse inside the ring
  ctx.beginPath();
  ctx.arc(wave.x, wave.y, outerR, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(wave.color, alpha * 0.14);
  ctx.fill();

  // Primary expanding outer wave
  ctx.beginPath();
  ctx.arc(wave.x, wave.y, outerR, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba(wave.color, alpha * 0.92);
  ctx.lineWidth = Math.max(1.4, 4.2 * (1 - t * 0.55));
  ctx.stroke();

  // Secondary concentric accent echo ring
  if (innerR > 6) {
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, innerR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(wave.accentColor, alpha * 0.72);
    ctx.lineWidth = Math.max(1.0, 2.4 * (1 - t * 0.5));
    ctx.stroke();
  }

  // 6 crisp prismatic glint ticks riding the primary crystal wave perimeter
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba('#ffffff', alpha * 0.85);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 + t * 1.4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(wave.x + c * (outerR - 3.5), wave.y + s * (outerR - 3.5));
    ctx.lineTo(wave.x + c * (outerR + 3.5), wave.y + s * (outerR + 3.5));
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders a short-range jagged frost crackle arc between two nearby same-deck enemies (Table 2 Frost Enchant).
 * Zero shadowBlur, zero setLineDash.
 */

export function renderFrostArc(
  ctx: CanvasRenderingContext2D,
  arc: ActiveFrostArc,
  glowCache: OffscreenGlowCache,
): void {
  if (arc.points.length < 2) return;
  const t = Math.max(0, Math.min(1, arc.elapsed / arc.duration));
  const alpha = (1 - t) * 0.95;
  if (alpha <= 0.02) return;

  const first = arc.points[0]!;
  const last = arc.points[arc.points.length - 1]!;
  drawSparkle(ctx, glowCache, first.x, first.y, '#e5f9ff', 9, alpha * 0.8);
  drawSparkle(ctx, glowCache, last.x, last.y, '#e5f9ff', 10, alpha * 0.9);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft icy outer glow stroke
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < arc.points.length; i += 1) {
    const pt = arc.points[i]!;
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = hexToRgba('#6ec8ff', alpha * 0.58);
  ctx.lineWidth = 5.4 * (1 - t * 0.45);
  ctx.stroke();

  // Crisp bright white-ice frost crackle filament
  ctx.strokeStyle = hexToRgba('#eefcff', alpha);
  ctx.lineWidth = 2.0 * (1 - t * 0.35);
  ctx.stroke();
  ctx.restore();
}

export function getTableThemeColors(tableNumber: TableNumber): {
  readonly primary: string;
  readonly highlight: string;
  readonly deep: string;
} {
  const t = getTableArtTheme(tableNumber);
  return { primary: t.accent, highlight: t.accentBright, deep: t.accentDeep };
}

/**
 * Renders a defeated-monster Echo Bumper with 3D dome, metallic collar,
 * pulsing outer halo, outer-collar durability beads (3), and thin remaining TTL arc (zero shadowBlur).
 */
export function renderEchoBumper(
  ctx: CanvasRenderingContext2D,
  echo: SimEchoBumper,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
  smoothedPulse?: number,
): void {
  const artTheme = getTableArtTheme(tableNumber);
  const theme = getTableThemeColors(tableNumber);
  const ttlFrac = Math.max(0, Math.min(1, echo.ttl / Math.max(0.001, echo.maxTtl)));
  const remainHits = Math.max(0, echo.maxHits - echo.hits);
  const breathe = 0.5 + 0.5 * Math.sin(elapsedSeconds * 7.2 + echo.x * 0.1);
  const r = echo.radius;
  const fadeAlpha = Math.min(1, ttlFrac * 2.5 + 0.25);
  const glowPulse = smoothedPulse !== undefined ? Math.max(echo.pulse, smoothedPulse) : echo.pulse;

  drawAdditiveGlow(
    ctx,
    glowCache,
    echo.x,
    echo.y,
    theme.primary,
    r * 2.2,
    (0.22 + breathe * 0.14 + glowPulse * 0.36) * fadeAlpha,
  );

  // Bottom-right contact shadow
  drawContactShadowEllipse(ctx, echo.x, echo.y, r * 1.04, r * 0.92, 0.38);

  ctx.save();
  ctx.translate(echo.x, echo.y);
  const jelly = computeBumperJellyScale(echo.pulse, 0.24);
  ctx.scale(jelly.sx, jelly.sy);

  // Glowing lower skirt rim
  const skirtGrad = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r + 2.2);
  skirtGrad.addColorStop(0, hexToRgba(theme.primary, 0.22));
  skirtGrad.addColorStop(0.75, hexToRgba(theme.primary, 0.45 + breathe * 0.2));
  skirtGrad.addColorStop(1, 'rgba(12, 8, 18, 0.82)');
  ctx.beginPath();
  ctx.arc(0, 0, r + 1.6, 0, Math.PI * 2);
  ctx.fillStyle = skirtGrad;
  ctx.fill();

  // Metallic clamping collar
  const collarGrad = ctx.createLinearGradient(-r, -r, r, r);
  collarGrad.addColorStop(0, artTheme.metalHighlight);
  collarGrad.addColorStop(0.5, artTheme.metalLight);
  collarGrad.addColorStop(1, artTheme.metalDark);
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.3, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = '#140e1c';
  ctx.stroke();

  const domeR = Math.max(3, r - 2.4);
  if (tableNumber === 2) {
    // Table 2: Multi-crystal shard cluster (main hexagonal crystal + flanking twin side shards)
    ctx.save();
    ctx.rotate(elapsedSeconds * 0.35 + echo.x * 0.05);

    for (const [sx, sy, rot] of [
      [-domeR * 0.42, domeR * 0.16, -0.52],
      [domeR * 0.42, -domeR * 0.18, 0.48],
    ] as const) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -domeR * 0.62);
      ctx.lineTo(domeR * 0.32, 0);
      ctx.lineTo(0, domeR * 0.48);
      ctx.lineTo(-domeR * 0.32, 0);
      ctx.closePath();
      ctx.fillStyle = '#8adfff';
      ctx.fill();
      ctx.strokeStyle = '#17385c';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    traceRegularPolygon(ctx, 6, domeR * 0.84, 0);
    const cGrad = ctx.createLinearGradient(-domeR, -domeR, domeR, domeR);
    cGrad.addColorStop(0, '#eefcff');
    cGrad.addColorStop(0.45, '#5ec8ff');
    cGrad.addColorStop(1, '#1a4c84');
    ctx.fillStyle = cGrad;
    ctx.fill();
    ctx.strokeStyle = '#dff9ff';
    ctx.lineWidth = 1.0;
    ctx.stroke();
    // Internal facet ridge
    ctx.beginPath();
    ctx.moveTo(-domeR * 0.56, -domeR * 0.24);
    ctx.lineTo(0, 0);
    ctx.lineTo(domeR * 0.6, domeR * 0.2);
    ctx.moveTo(0, -domeR * 0.72);
    ctx.lineTo(0, 0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();
  } else if (tableNumber === 3) {
    // Table 3: Spinning astral remnant core with gilded gimbal ring
    const domeGrad = ctx.createRadialGradient(-domeR * 0.3, -domeR * 0.3, 0.8, 0, 0, domeR);
    domeGrad.addColorStop(0, '#fff7dc');
    domeGrad.addColorStop(0.4, '#c490ff');
    domeGrad.addColorStop(1, '#2a1252');
    ctx.beginPath();
    ctx.arc(0, 0, domeR, 0, Math.PI * 2);
    ctx.fillStyle = domeGrad;
    ctx.fill();
    ctx.save();
    ctx.rotate(elapsedSeconds * 2.2);
    ctx.strokeStyle = 'rgba(255, 232, 160, 0.75)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(0, 0, domeR * 0.85, domeR * 0.38, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (tableNumber === 4) {
    // Table 4: Cracked incandescent forge slag
    traceRegularPolygon(ctx, 7, domeR + 0.1, echo.x * 0.1);
    const slagGrad = ctx.createRadialGradient(-domeR * 0.25, -domeR * 0.25, 0.8, 0, 0, domeR);
    slagGrad.addColorStop(0, echo.pulse > 0.2 ? '#ffd166' : '#565a66');
    slagGrad.addColorStop(0.6, '#2b2e36');
    slagGrad.addColorStop(1, '#14161b');
    ctx.fillStyle = slagGrad;
    ctx.fill();
    ctx.strokeStyle = '#ff8c2e';
    ctx.lineWidth = 1.05;
    ctx.stroke();
    // Glowing magma fissure cracks across basalt slag
    ctx.strokeStyle = echo.pulse > 0.2 ? '#fff4cc' : '#ff9838';
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-domeR * 0.6, -domeR * 0.24);
    ctx.lineTo(0, 0.4);
    ctx.lineTo(domeR * 0.56, -domeR * 0.3);
    ctx.moveTo(0, 0.4);
    ctx.lineTo(domeR * 0.22, domeR * 0.62);
    ctx.stroke();
  } else {
    // Table 1: Bioluminescent spore sac dome with organic glowing spots
    const domeGrad = ctx.createRadialGradient(-domeR * 0.3, -domeR * 0.32, 0.8, 0, 0, domeR);
    domeGrad.addColorStop(0, '#ecfff5');
    domeGrad.addColorStop(0.38, echo.pulse > 0.25 ? '#b8ffd9' : '#5bd1a4');
    domeGrad.addColorStop(0.85, '#1d5c45');
    domeGrad.addColorStop(1, '#0e291f');
    ctx.beginPath();
    ctx.arc(0, 0, domeR, 0, Math.PI * 2);
    ctx.fillStyle = domeGrad;
    ctx.fill();
    // Glowing spore sac pores
    ctx.fillStyle = 'rgba(232, 255, 240, 0.78)';
    ctx.beginPath();
    ctx.arc(-domeR * 0.34, -domeR * 0.24, 1.8, 0, Math.PI * 2);
    ctx.arc(domeR * 0.36, -domeR * 0.14, 1.4, 0, Math.PI * 2);
    ctx.arc(0, domeR * 0.36, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top-left crescent specular highlight (only on round domes; polygonal T2/T4 use facet ridges)
  if (tableNumber === 1 || tableNumber === 3) {
    ctx.beginPath();
    ctx.arc(0, 0, domeR - 1.1, Math.PI * 1.1, Math.PI * 1.54);
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.stroke();
  }

  // Outer thin solid remaining-TTL arc
  if (ttlFrac > 0.02) {
    drawSolidProgressArc(
      ctx,
      0,
      0,
      r + 2.4,
      ttlFrac,
      ttlFrac < 0.25 ? '#ff5c6c' : theme.highlight,
      1.7,
      'rgba(10, 8, 16, 0.62)',
      2.6,
    );
  }

  // 3 miniature embedded durability LED beads mounted cleanly on the outer metallic collar rim
  for (let i = 0; i < echo.maxHits; i += 1) {
    const a = -Math.PI / 2 + (Math.PI * 2 * i) / echo.maxHits;
    const px = Math.cos(a) * (r * 0.88);
    const py = Math.sin(a) * (r * 0.88);
    const activePip = i < remainHits;
    ctx.beginPath();
    ctx.arc(px, py, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 8, 18, 0.88)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, activePip ? 1.55 : 0.95, 0, Math.PI * 2);
    ctx.fillStyle = activePip ? '#fffdf5' : 'rgba(200, 195, 215, 0.22)';
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Renders a floating pass-through Pickup Mote as a 3D spinning faceted diamond crystal (Tables 1-3)
 * or tumbling incandescent molten ember slag core (Table 4) with top-left glint & additive halo.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderPickupMote(
  ctx: CanvasRenderingContext2D,
  mote: SimPickupMote,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  if (mote.collected) return;
  const theme = getTableThemeColors(tableNumber);
  const ttlFrac = Math.max(0, Math.min(1, mote.ttl / Math.max(0.001, mote.maxTtl)));
  const bobY = Math.sin(elapsedSeconds * 4.6 + mote.phase) * 2.2;
  const breathe = 0.92 + 0.12 * Math.sin(elapsedSeconds * 6.2 + mote.phase);
  const blink = ttlFrac < 0.25 ? 0.45 + 0.55 * Math.abs(Math.sin(elapsedSeconds * 16)) : 1;
  const vr = mote.visualRadius * breathe;
  const spin = elapsedSeconds * 2.8 + mote.phase;

  drawAdditiveGlow(
    ctx,
    glowCache,
    mote.x,
    mote.y + bobY,
    tableNumber === 4 ? '#ff8c2e' : theme.primary,
    vr * 2.35,
    0.26 * blink,
  );

  // Subtle ground contact shadow beneath floating pickup (scales inversely with bob height)
  drawContactShadowEllipse(ctx, mote.x, mote.y + vr * 0.85, vr * 0.78, vr * 0.38, 0.26 * blink);

  ctx.save();
  ctx.translate(mote.x, mote.y + bobY);
  ctx.globalAlpha = blink;

  if (tableNumber === 4) {
    // Table 4: Slowly tumbling cracked incandescent forge ember core
    ctx.rotate(spin * 0.45);
    const scaleX = 0.84 + 0.16 * Math.abs(Math.cos(spin));
    ctx.scale(scaleX, 1);
    traceRegularPolygon(ctx, 6, vr * 1.08, 0.35);
    const slagGrad = ctx.createRadialGradient(-vr * 0.25, -vr * 0.25, 0.4, 0, 0, vr * 1.1);
    slagGrad.addColorStop(0, '#fff4cc');
    slagGrad.addColorStop(0.45, '#ff8c2e');
    slagGrad.addColorStop(0.85, '#592616');
    slagGrad.addColorStop(1, '#221c22');
    ctx.fillStyle = slagGrad;
    ctx.fill();
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = '#ffd166';
    ctx.stroke();

    // Glowing molten crack cross
    ctx.strokeStyle = '#fff9df';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-vr * 0.48, -vr * 0.15);
    ctx.lineTo(vr * 0.12, vr * 0.15);
    ctx.lineTo(vr * 0.46, -vr * 0.28);
    ctx.stroke();
  } else {
    // Tables 1-3: True pseudo-3D axial-spinning 4-facet diamond crystal
    const w = vr * (0.72 + 0.2 * Math.abs(Math.cos(spin)));
    const h = vr * 1.24;
    const ridgeX = Math.sin(spin) * w * 0.65;
    const litLeft = Math.cos(spin) >= 0;

    // Top-left facet
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(ridgeX, 0);
    ctx.lineTo(-w, 0);
    ctx.closePath();
    ctx.fillStyle = litLeft ? '#ffffff' : theme.highlight;
    ctx.fill();

    // Top-right facet
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(w, 0);
    ctx.lineTo(ridgeX, 0);
    ctx.closePath();
    ctx.fillStyle = litLeft ? theme.highlight : '#ffffff';
    ctx.fill();

    // Bottom-left facet
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(ridgeX, 0);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = litLeft ? theme.primary : theme.deep;
    ctx.fill();

    // Bottom-right facet
    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(0, h);
    ctx.lineTo(ridgeX, 0);
    ctx.closePath();
    ctx.fillStyle = litLeft ? theme.deep : theme.primary;
    ctx.fill();

    // Crisp cut crystal rim + rotating center spine
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, h);
    ctx.lineTo(-w, 0);
    ctx.closePath();
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(ridgeX, 0);
    ctx.lineTo(0, h);
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.stroke();
  }

  // Crisp top-left specular glint pinpoint
  ctx.beginPath();
  ctx.arc(-vr * 0.24, -vr * 0.34, Math.max(0.85, vr * 0.2), 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore();
}

/**
 * Renders a rail-entrance high-speed Spinner with side metallic mounting brackets,
 * cross-axle rod, cos(spinAngle) perspective foreshortening, and dynamic metallic sheen sweep.
 */
