import type { TableNumber } from '../../../data/biomes';
import type { MechanicVisualState } from '../../mechanics/types';
import type { FlipperState, PlungerState } from '../../physics';
import type { LaunchLaneConfig } from '../../tableBuilder';
import { computeBumperJellyScale } from '../jellyMotion';
import {
  drawAdditiveGlow,
  drawCachedGlow as drawGlow,
  type OffscreenGlowCache,
} from '../offscreenCache';
import {
  drawMetalRivet,
  drawPlayfieldInsert,
  getTableArtTheme,
  getTableRivetColors,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
} from '../playfieldInserts';

export function renderRollover(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  smoothedGlow?: number,
  highlightLit = false,
  elapsedSeconds = 0,
  skillShotFlash = 0,
): void {
  const label = visual.label ?? '★';
  const accent =
    label === 'gem'
      ? '#6ec8ff'
      : label === '✦'
        ? '#cfa3ff'
        : label === 'flame'
          ? '#ff8c2e'
          : label === 'clock'
            ? '#a879e6'
            : '#ffbe55';
  const effectiveLit = visual.lit || highlightLit;
  const effectiveIntensity =
    smoothedGlow !== undefined
      ? smoothedGlow
      : effectiveLit
        ? 0.92 + visual.pulse * 0.08
        : visual.pulse * 0.6;
  const effectivePulse = highlightLit ? Math.max(visual.pulse, 0.45) : visual.pulse;

  if (effectiveLit || effectiveIntensity > 0.05 || skillShotFlash > 0) {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      highlightLit || skillShotFlash > 0 ? '#ffd166' : accent,
      visual.radius * (highlightLit || skillShotFlash > 0 ? 2.85 : 2.2),
      Math.max(effectiveIntensity * 0.52, effectiveLit ? 0.48 : 0) +
        effectivePulse * 0.35 +
        skillShotFlash * 0.35,
    );
  }

  const pulseScale = 1 + Math.max(0, Math.min(1, effectivePulse)) * 0.08;
  drawPlayfieldInsert(ctx, {
    x: visual.x,
    y: visual.y,
    radius: visual.radius,
    color: highlightLit ? '#ffd166' : accent,
    lit: effectiveLit,
    intensity: effectiveIntensity,
    shape: 'circle',
    label,
    labelColor: effectiveIntensity > 0.45 || effectiveLit ? '#24142c' : 'rgba(247, 238, 220, 0.58)',
    scaleX: pulseScale,
    scaleY: pulseScale,
  });

  // Active Skill Shot pulsing warm-gold guide chevron arrow & crisp outer ring above target lane
  if (highlightLit || skillShotFlash > 0) {
    const bob = Math.sin(elapsedSeconds * 8.2) * 2.2;
    const pulse = 0.55 + 0.45 * Math.sin(elapsedSeconds * 8.2);
    const ringAlpha = highlightLit ? 0.42 + pulse * 0.42 : Math.min(0.9, skillShotFlash);
    ctx.save();
    ctx.beginPath();
    ctx.arc(
      visual.x,
      visual.y,
      visual.radius + 3.4 + (highlightLit ? pulse * 1.1 : 1.8),
      0,
      Math.PI * 2,
    );
    ctx.strokeStyle = hexToRgba('#ffd166', ringAlpha);
    ctx.lineWidth = highlightLit ? 1.5 : 2.1;
    ctx.stroke();

    if (highlightLit) {
      const ay = visual.y - visual.radius - 9.5 + bob;
      ctx.translate(visual.x, ay);
      ctx.fillStyle = hexToRgba('#ffd166', 0.78 + pulse * 0.22);
      ctx.strokeStyle = '#24142c';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(0, 5.4);
      ctx.lineTo(5.6, -2.2);
      ctx.lineTo(2.1, -2.2);
      ctx.lineTo(2.1, -5.8);
      ctx.lineTo(-2.1, -5.8);
      ctx.lineTo(-2.1, -2.2);
      ctx.lineTo(-5.6, -2.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

export interface BelfryBumperResonanceVisual {
  readonly hits: number;
  readonly maxHits: number;
  readonly phase: 1 | 2 | 3;
}

export function renderMushroomBumper(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
  smoothedPulse?: number,
  belfryResonance?: BelfryBumperResonanceVisual,
): void {
  const r = visual.radius;
  const jelly = computeBumperJellyScale(visual.pulse, 0.28);
  const lampPulse =
    smoothedPulse !== undefined ? Math.max(visual.pulse, smoothedPulse) : visual.pulse;
  const isGolden = visual.golden === true;
  const isCrystal =
    visual.label === 'gem' || (!isGolden && tableNumber === 2 && visual.label !== '✦');
  const isStar = visual.label === '✦' || (!isGolden && tableNumber === 3 && visual.label !== 'gem');
  const isForge = !isGolden && !isCrystal && !isStar && tableNumber === 4;
  const isBelfry = !isGolden && !isCrystal && !isStar && !isForge && tableNumber === 5;
  const belfryPhase = belfryResonance?.phase ?? 1;
  const theme = getTableArtTheme(tableNumber);

  const baseGlow = isGolden
    ? '#ffbe55'
    : isCrystal
      ? '#6ec8ff'
      : isStar
        ? '#c490ff'
        : isForge
          ? lampPulse > 0.2
            ? '#ffd166'
            : '#ff8c2e'
          : isBelfry
            ? belfryPhase === 3
              ? '#ff4d63'
              : belfryPhase === 2
                ? '#a879e6'
                : '#7cc7ff'
            : lampPulse > 0.2
              ? '#ffbe55'
              : '#ff7b6b';

  drawAdditiveGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    baseGlow,
    r * (isGolden ? 2.5 : isForge ? 2.4 : isBelfry ? 2.3 : 2.2),
    Math.min(0.72, (isGolden ? 0.36 : isForge ? 0.36 : 0.26) + lampPulse * 0.42),
  );
  if (lampPulse > 0.08 || isGolden) {
    const ringR = r + 2 + lampPulse * 9;
    const ringAlpha = isGolden ? 0.34 + lampPulse * 0.48 : lampPulse * 0.68;
    ctx.save();
    ctx.beginPath();
    ctx.arc(visual.x, visual.y, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(baseGlow, ringAlpha * 0.42);
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba('#fff8e6', ringAlpha * 0.85);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // 1. Ground contact shadow (offset +2.5, +4)
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, r * 1.04, r * 0.96, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  ctx.scale(jelly.sx, jelly.sy);

  // 2. Translucent backlit lower bumper skirt (segmented molten lava fissure skirt on Table 4)
  const skirtGrad = ctx.createRadialGradient(0, 0, r * 0.52, 0, 0, r + 2.0);
  skirtGrad.addColorStop(0, hexToRgba(isForge ? '#ffe49e' : baseGlow, isForge ? 0.52 : 0.34));
  skirtGrad.addColorStop(
    0.68,
    hexToRgba(isForge ? '#ff9632' : baseGlow, (isForge ? 0.84 : 0.55) + lampPulse * 0.25),
  );
  skirtGrad.addColorStop(1, 'rgba(18, 10, 26, 0.9)');
  ctx.beginPath();
  ctx.arc(0, 0, r + 1.5, 0, Math.PI * 2);
  ctx.fillStyle = skirtGrad;
  ctx.fill();

  if (isForge) {
    // High-contrast glowing amber collar ring so Table 4 bumpers separate cleanly from dark basalt floors
    ctx.beginPath();
    ctx.arc(0, 0, r + 1.1, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba('#ffbe55', 0.82 + lampPulse * 0.18);
    ctx.lineWidth = 1.45;
    ctx.stroke();

    // Segmented dark basalt crust ribs around the skirt leaving glowing molten lava fissures between them
    ctx.strokeStyle = 'rgba(16, 13, 16, 0.78)';
    ctx.lineWidth = 2.0;
    for (let i = 0; i < 6; i += 1) {
      const a0 = (i * Math.PI) / 3 + 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, r + 0.55, a0, a0 + 0.52);
      ctx.stroke();
    }
  }

  // 3. Brushed silver/bronze/brass/forged-steel metallic clamping ring
  const ringGrad = ctx.createLinearGradient(-r, -r, r, r);
  ringGrad.addColorStop(
    0,
    isGolden ? '#fff4c4' : isForge ? '#ffe6b0' : isBelfry ? '#cfd6e6' : theme.metalHighlight,
  );
  ringGrad.addColorStop(
    0.45,
    isGolden ? '#e8b648' : isForge ? '#d98f46' : isBelfry ? '#626c84' : theme.metalLight,
  );
  ringGrad.addColorStop(
    1,
    isGolden ? '#7d520b' : isForge ? '#592e14' : isBelfry ? '#1d202e' : theme.metalDark,
  );
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.6, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(12, 8, 18, 0.82)';
  ctx.stroke();

  // 4. 3D Domed Radial-Gradient Cap (lit from top-left 35°)
  const capR = r - 3.0;
  const capGrad = ctx.createRadialGradient(-capR * 0.32, -capR * 0.34, capR * 0.08, 0, 0, capR);
  if (isGolden) {
    capGrad.addColorStop(0, '#fffbe0');
    capGrad.addColorStop(0.38, visual.pulse > 0.2 ? '#ffe585' : '#ffbe55');
    capGrad.addColorStop(0.82, '#c77c16');
    capGrad.addColorStop(1, '#6b3b06');
  } else if (isCrystal) {
    capGrad.addColorStop(0, '#f2fdff');
    capGrad.addColorStop(0.36, visual.pulse > 0.2 ? '#9ee9ff' : '#4ec0ff');
    capGrad.addColorStop(0.8, '#1f64a8');
    capGrad.addColorStop(1, '#102f5c');
  } else if (isStar) {
    capGrad.addColorStop(0, '#fff3cf');
    capGrad.addColorStop(0.32, visual.pulse > 0.2 ? '#dfb8ff' : '#946cf2');
    capGrad.addColorStop(0.78, '#4a298a');
    capGrad.addColorStop(1, '#22114a');
  } else if (isForge) {
    // High-contrast burnished copper-brass furnace cap with incandescent crown highlight
    capGrad.addColorStop(0, lampPulse > 0.25 ? '#fff6d6' : '#ffe0a3');
    capGrad.addColorStop(0.36, lampPulse > 0.25 ? '#ffa940' : '#d67e36');
    capGrad.addColorStop(0.78, '#7a361a');
    capGrad.addColorStop(1, '#361812');
  } else if (isBelfry) {
    // Table 5 Clockwork Bell cap: moonlit dark-silver + antique purple-gold core
    capGrad.addColorStop(0, lampPulse > 0.2 ? '#fff4d8' : '#b8c4de');
    capGrad.addColorStop(0.4, belfryPhase === 3 ? '#5a2234' : '#3a3454');
    capGrad.addColorStop(0.82, '#1d1e2e');
    capGrad.addColorStop(1, '#0e1019');
  } else {
    capGrad.addColorStop(0, '#ffd8c2');
    capGrad.addColorStop(0.35, visual.pulse > 0.2 ? '#ffbe55' : '#f06757');
    capGrad.addColorStop(0.82, '#a32e2e');
    capGrad.addColorStop(1, '#4c141d');
  }

  ctx.beginPath();
  ctx.arc(0, 0, capR, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(18, 10, 26, 0.58)';
  ctx.stroke();

  // 5. Table-specific cap surface craft details
  if (isGolden) {
    ctx.beginPath();
    ctx.arc(0, 0, capR * 0.68, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 252, 232, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = '#fff9e6';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 0.5);
  } else if (isCrystal) {
    // Faceted 6-sided ice crystal bevel planes
    const fr = capR * 0.78;
    ctx.beginPath();
    ctx.moveTo(0, -fr);
    ctx.lineTo(fr * 0.86, -fr * 0.35);
    ctx.lineTo(0, 0);
    ctx.lineTo(-fr * 0.86, -fr * 0.35);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(fr * 0.86, -fr * 0.35);
    ctx.lineTo(fr * 0.86, fr * 0.42);
    ctx.lineTo(0, fr);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 48, 92, 0.34)';
    ctx.fill();

    // Crisp facet star ribs
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.72)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -fr);
    ctx.lineTo(0, fr);
    ctx.moveTo(-fr * 0.86, -fr * 0.35);
    ctx.lineTo(fr * 0.86, fr * 0.42);
    ctx.moveTo(fr * 0.86, -fr * 0.35);
    ctx.lineTo(-fr * 0.86, fr * 0.42);
    ctx.stroke();
  } else if (isStar) {
    // Gilded astrolabe star medallion
    ctx.beginPath();
    ctx.arc(0, 0, capR * 0.72, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(235, 200, 108, 0.75)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = '#fff0be';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', 0, 0.6);
  } else if (isForge) {
    // Forged copper-brass furnace lid: bright retaining ring + 4 bronze rivets + incandescent ember core
    ctx.beginPath();
    ctx.arc(0, 0, capR * 0.74, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 224, 152, 0.86)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Crossed forged vent grooves with bright molten furnace glow
    ctx.strokeStyle = 'rgba(22, 12, 10, 0.78)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-capR * 0.56, 0);
    ctx.lineTo(capR * 0.56, 0);
    ctx.moveTo(0, -capR * 0.56);
    ctx.lineTo(0, capR * 0.56);
    ctx.stroke();

    ctx.strokeStyle = hexToRgba('#ffd166', 0.62 + lampPulse * 0.38);
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-capR * 0.5, 0);
    ctx.lineTo(capR * 0.5, 0);
    ctx.moveTo(0, -capR * 0.5);
    ctx.lineTo(0, capR * 0.5);
    ctx.stroke();

    // 4 antique-bronze dome rivets around the furnace cap perimeter
    const rivDist = capR * 0.68;
    const rivet = getTableRivetColors(theme);
    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI * 0.25 + i * Math.PI * 0.5;
      drawMetalRivet(
        ctx,
        Math.cos(a) * rivDist,
        Math.sin(a) * rivDist,
        1.55,
        rivet.light,
        rivet.dark,
        rivet.highlight,
      );
    }

    // Glowing recessed molten-gold hearth center jewel
    const coreR = Math.max(3.0, capR * 0.42);
    const coreGrad = ctx.createRadialGradient(-0.8, -0.8, 0.3, 0, 0, coreR);
    coreGrad.addColorStop(0, '#fffdf2');
    coreGrad.addColorStop(0.45, lampPulse > 0.18 ? '#ffe89a' : '#ffbd4a');
    coreGrad.addColorStop(1, '#a63812');
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fillStyle = coreGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(28, 14, 10, 0.8)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  } else if (isBelfry) {
    // Table 5 Clockwork Bell crown: antique purple-gold inner bezel + 5 (or P3 4) resonance LED pips
    const pipTotal = belfryResonance?.maxHits ?? 5;
    const pipLit = belfryResonance?.hits ?? 0;
    const pipColor = belfryPhase === 3 ? '#ff5c72' : belfryPhase === 2 ? '#c69df0' : '#7cc7ff';
    ctx.beginPath();
    ctx.arc(0, 0, capR * 0.72, 0, Math.PI * 2);
    ctx.strokeStyle = belfryPhase === 3 ? 'rgba(255, 92, 114, 0.7)' : 'rgba(214, 178, 110, 0.68)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    const pipOrbit = capR * 0.64;
    for (let i = 0; i < pipTotal; i += 1) {
      const a = -Math.PI * 0.5 + (i * Math.PI * 2) / pipTotal;
      const px = Math.cos(a) * pipOrbit;
      const py = Math.sin(a) * pipOrbit;
      const litPip = i < pipLit;
      ctx.beginPath();
      ctx.arc(px, py, litPip ? 1.7 : 1.25, 0, Math.PI * 2);
      ctx.fillStyle = litPip ? pipColor : 'rgba(14, 16, 26, 0.82)';
      ctx.fill();
      ctx.strokeStyle = litPip ? '#fff6dc' : 'rgba(160, 172, 200, 0.35)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    // Center clockwork axle jewel
    const coreR = Math.max(2.3, capR * 0.28);
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fillStyle = lampPulse > 0.2 ? '#fff4d8' : '#d6b26e';
    ctx.fill();
    ctx.strokeStyle = '#141624';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  } else {
    // Glossy organic mushroom cap spots with warm highlight
    ctx.fillStyle = 'rgba(255, 246, 224, 0.9)';
    ctx.beginPath();
    ctx.ellipse(-capR * 0.36, -capR * 0.24, 2.9, 2.2, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(capR * 0.4, -capR * 0.16, 2.2, 1.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-capR * 0.06, capR * 0.42, 2.4, 1.8, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Top-left crescent specular gloss reflection
  ctx.beginPath();
  ctx.arc(0, 0, capR - 1.4, Math.PI * 1.08, Math.PI * 1.56);
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.strokeStyle = isForge ? 'rgba(255, 236, 210, 0.48)' : 'rgba(255, 255, 255, 0.56)';
  ctx.stroke();

  ctx.restore();
}

export { renderSlingshot } from './slingshotRenderer';

function traceTaperedFlipperPath(
  ctx: CanvasRenderingContext2D,
  length: number,
  baseR: number,
  tipR: number,
): void {
  ctx.beginPath();
  ctx.arc(0, 0, baseR, Math.PI * 0.5, Math.PI * 1.5);
  ctx.lineTo(length, -tipR);
  ctx.arc(length, 0, tipR, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();
}

export function renderFlipper(
  ctx: CanvasRenderingContext2D,
  flipper: FlipperState,
  tableNumber: TableNumber = 1,
): void {
  const theme = getTableArtTheme(tableNumber);
  const rivet = getTableRivetColors(theme);
  const len = flipper.length;
  const r = flipper.radius;
  const baseR = r * 1.15;
  const tipR = r * 0.72;

  ctx.save();

  // Layer 1: Contact drop shadow offset (+2.5, +4)
  ctx.save();
  ctx.translate(flipper.pivot.x + SHADOW_OFFSET_X, flipper.pivot.y + SHADOW_OFFSET_Y);
  ctx.rotate(flipper.angle);
  traceTaperedFlipperPath(ctx, len, baseR + 1.8, tipR + 1.5);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  ctx.fill();
  ctx.restore();

  // Transform into flipper local coordinates (+X toward tip)
  ctx.translate(flipper.pivot.x, flipper.pivot.y);
  ctx.rotate(flipper.angle);

  // Layer 2: Thick dark high-grip rubber outer sleeve (wider than bat skeleton)
  traceTaperedFlipperPath(ctx, len, baseR + 2.0, tipR + 1.7);
  ctx.fillStyle = '#1f1628';
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.stroke();

  // Subtle rubber bounce edge tint along upper contact lip
  ctx.beginPath();
  ctx.moveTo(0, -(baseR + 0.8));
  ctx.lineTo(len, -(tipR + 0.6));
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = flipper.pressed ? theme.secondary : hexToRgba(theme.accent, 0.62);
  ctx.stroke();

  // Layer 3: Ivory-white / silver-gray gradient sculpted 3D bat body
  const bodyGrad = ctx.createLinearGradient(0, -baseR, 0, baseR);
  if (flipper.pressed) {
    bodyGrad.addColorStop(0, '#fffbe6');
    bodyGrad.addColorStop(0.42, '#ffe194');
    bodyGrad.addColorStop(0.85, '#d9a441');
    bodyGrad.addColorStop(1, '#8c5e18');
  } else {
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.38, '#f0eee8');
    bodyGrad.addColorStop(0.82, '#bcc4d4');
    bodyGrad.addColorStop(1, '#798399');
  }
  traceTaperedFlipperPath(ctx, len, baseR - 0.5, tipR - 0.3);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Soft center raised spine ridge highlight along bat centerline
  ctx.beginPath();
  ctx.moveTo(baseR * 0.55, 0);
  ctx.lineTo(len - tipR * 0.4, 0);
  ctx.lineWidth = Math.max(2.0, tipR * 0.75);
  ctx.lineCap = 'round';
  ctx.strokeStyle = flipper.pressed ? 'rgba(255, 252, 230, 0.65)' : 'rgba(255, 255, 255, 0.55)';
  ctx.stroke();

  // Accent tip cap band
  ctx.beginPath();
  ctx.moveTo(len * 0.74, 0);
  ctx.lineTo(len - 0.5, 0);
  ctx.lineWidth = tipR * 1.15;
  ctx.lineCap = 'round';
  ctx.strokeStyle = flipper.pressed
    ? tableNumber === 4
      ? '#ffd166'
      : tableNumber === 5
        ? '#f0d8a8'
        : '#ff7b6b'
    : theme.accent;
  ctx.stroke();

  // Layer 4: Thin crisp top-left specular bevel edge
  ctx.beginPath();
  ctx.moveTo(2, -(baseR - 1.5));
  ctx.lineTo(len - 2, -(tipR - 1.2));
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.stroke();

  // Layer 5: Circular brushed metallic pivot cap with cross-recess screw engraving
  ctx.beginPath();
  ctx.arc(0, 0, baseR * 0.66, 0, Math.PI * 2);
  ctx.fillStyle = '#181122';
  ctx.fill();

  drawMetalRivet(
    ctx,
    0,
    0,
    Math.max(3.6, baseR * 0.54),
    rivet.light,
    rivet.dark,
    rivet.highlight,
    false,
  );
  // Crisp Phillips cross engraving on pivot cap
  ctx.strokeStyle = 'rgba(20, 14, 24, 0.65)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(-2.2, 0);
  ctx.lineTo(2.2, 0);
  ctx.moveTo(0, -2.2);
  ctx.lineTo(0, 2.2);
  ctx.stroke();

  ctx.restore();
}

export function renderPlunger(
  ctx: CanvasRenderingContext2D,
  launchLane: LaunchLaneConfig,
  plunger: PlungerState,
  inLaunchLane: boolean,
  tableNumber: TableNumber = 1,
  glowCache?: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const theme = getTableArtTheme(tableNumber);
  const compression = plunger.charge * 18;
  const headY = launchLane.restY + 12 + compression;
  const baseY = launchLane.floorY;
  const cx = launchLane.centerX;
  const span = Math.max(5, baseY - headY);

  ctx.save();

  // 1. Central knurled metallic plunger shaft rod (runs behind coils)
  const shaftGrad = ctx.createLinearGradient(cx - 3.5, 0, cx + 3.5, 0);
  shaftGrad.addColorStop(0, theme.metalDark);
  shaftGrad.addColorStop(0.38, theme.metalHighlight);
  shaftGrad.addColorStop(0.7, theme.metalLight);
  shaftGrad.addColorStop(1, '#1a1420');
  ctx.fillStyle = shaftGrad;
  ctx.fillRect(cx - 3, headY + 2, 6, Math.max(2, span));

  // Fine knurling ticks along shaft
  ctx.strokeStyle = 'rgba(15, 10, 22, 0.35)';
  ctx.lineWidth = 0.8;
  for (let ky = headY + 4; ky < baseY - 2; ky += 3.5) {
    ctx.beginPath();
    ctx.moveTo(cx - 2.6, ky);
    ctx.lineTo(cx + 2.6, ky + 1.2);
    ctx.stroke();
  }

  // 2. Realistic compressible metallic helical spring coils (solid diagonal loops, zero dashes)
  const coils = 6;
  const coilHalfW = 7.2;
  const stepY = span / coils;

  // Back coil segments (darker shadow loops)
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#1b1424';
  for (let i = 0; i < coils; i += 1) {
    const y0 = headY + 2 + i * stepY;
    const y1 = y0 + stepY * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx + coilHalfW, y0);
    ctx.lineTo(cx - coilHalfW, y1);
    ctx.stroke();
  }

  // Front coil segments (gleaming metallic helical wire + specular edge)
  for (let i = 0; i < coils; i += 1) {
    const y0 = headY + 2 + i * stepY;
    const y1 = y0 + stepY;
    const coilGrad = ctx.createLinearGradient(cx - coilHalfW, y0, cx + coilHalfW, y1);
    if (inLaunchLane) {
      coilGrad.addColorStop(0, theme.metalHighlight);
      coilGrad.addColorStop(0.45, plunger.charge > 0.65 ? '#ff9d76' : theme.metalLight);
      coilGrad.addColorStop(1, theme.metalDark);
    } else {
      coilGrad.addColorStop(0, '#9aa8ba');
      coilGrad.addColorStop(0.5, '#687487');
      coilGrad.addColorStop(1, '#313847');
    }

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = coilGrad;
    ctx.beginPath();
    ctx.moveTo(cx - coilHalfW, y0 + stepY * 0.22);
    ctx.lineTo(cx + coilHalfW, y0 + stepY * 0.78);
    ctx.stroke();

    // Specular glint on top-left of each front coil
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.moveTo(cx - coilHalfW + 1, y0 + stepY * 0.16);
    ctx.lineTo(cx - 0.5, y0 + stepY * 0.44);
    ctx.stroke();
  }

  // 3. Domed metallic striker head cap with contact shadow & rubber strike pad
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(cx - 9.5 + 1.8, headY - 4.5 + 2.5, 19, 8.5, 3.5);
  ctx.fill();

  const inSweetSpot = inLaunchLane && plunger.charge >= 0.65 && plunger.charge <= 0.85;
  const headGrad = ctx.createLinearGradient(cx - 10, headY - 5, cx + 10, headY + 4);
  headGrad.addColorStop(0, inSweetSpot ? '#fff6d0' : theme.metalHighlight);
  headGrad.addColorStop(
    0.45,
    inSweetSpot ? '#ffd166' : plunger.charge > 0.65 ? '#ff7b6b' : theme.metalLight,
  );
  headGrad.addColorStop(1, theme.metalDark);
  ctx.fillStyle = headGrad;
  ctx.strokeStyle = inSweetSpot ? '#ffd166' : '#1a1122';
  ctx.lineWidth = inSweetSpot ? 1.65 : 1.4;
  ctx.beginPath();
  ctx.roundRect(cx - 10, headY - 5, 20, 8, 3.5);
  ctx.fill();
  ctx.stroke();

  // Black rubber cushion tip on top of striker head
  ctx.fillStyle = plunger.charge > 0.65 ? '#ff5454' : '#2a2233';
  ctx.beginPath();
  ctx.roundRect(cx - 7.5, headY - 7, 15, 3.2, 1.6);
  ctx.fill();

  // Crisp specular bar across striker face
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.fillRect(cx - 7, headY - 3.6, 8, 1.3);

  // 4. 5-level recessed glowing Skill Shot power gauge lamps beside plunger lane (~100ms thermal afterglow)
  const gaugeX = launchLane.dividerX + 3.4;
  const gaugeTopY = launchLane.restY + 12;
  const gaugeBottomY = launchLane.floorY - 8;
  const gaugeSpan = Math.max(16, gaugeBottomY - gaugeTopY);
  for (let i = 0; i < 5; i += 1) {
    const frac = i / 4;
    const ly = gaugeBottomY - frac * gaugeSpan;
    const threshold = (i + 1) * 0.2;
    const lit = inLaunchLane && plunger.charge >= threshold - 0.08;
    const isSweetLamp = i === 3;
    const lampColor = isSweetLamp ? '#ffd166' : i === 4 ? '#ff7b6b' : theme.accent;
    const rawLevel = lit ? (isSweetLamp && inSweetSpot ? 1 : 0.88) : isSweetLamp ? 0.14 : 0.06;
    const level = sampleIncandescent
      ? sampleIncandescent(`plunger-gauge-${i}`, rawLevel)
      : rawLevel;

    if (glowCache && level > 0.25) {
      drawAdditiveGlow(
        ctx,
        glowCache,
        gaugeX,
        ly,
        lampColor,
        isSweetLamp && inSweetSpot ? 11 : 7.5,
        level * (isSweetLamp && inSweetSpot ? 0.48 : 0.3),
      );
    }

    ctx.beginPath();
    ctx.arc(gaugeX, ly, 2.75, 0, Math.PI * 2);
    ctx.fillStyle = '#0f0c16';
    ctx.fill();
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = isSweetLamp ? 'rgba(255, 209, 102, 0.78)' : hexToRgba(theme.metalLight, 0.38);
    ctx.stroke();

    // Dark frosted acrylic base + radial incandescent backlight lens
    ctx.beginPath();
    ctx.arc(gaugeX, ly, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24, 18, 34, 0.86)';
    ctx.fill();
    if (level > 0.08) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, level);
      const lg = ctx.createRadialGradient(gaugeX - 0.5, ly - 0.5, 0.2, gaugeX, ly, 2.0);
      lg.addColorStop(0, '#fffdf5');
      lg.addColorStop(0.5, lampColor);
      lg.addColorStop(1, hexToRgba(lampColor, 0.55));
      ctx.fillStyle = lg;
      ctx.fill();
      ctx.restore();
    }

    // Crisp top-left lens specular pinpoint
    ctx.beginPath();
    ctx.arc(gaugeX - 0.6, ly - 0.6, 0.55, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.22 + level * 0.62).toFixed(3)})`;
    ctx.fill();
  }

  ctx.restore();
}
