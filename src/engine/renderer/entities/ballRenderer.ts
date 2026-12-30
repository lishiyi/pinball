import type { TableNumber } from '../../../data/biomes';
import type { BallState } from '../../physics';
import { computeBallVelocityStretch } from '../jellyMotion';
import {
  drawAdditiveGlow,
  drawCachedRingGlow as drawRingGlow,
  drawCachedSparkle as drawSparkle,
  type OffscreenGlowCache,
} from '../offscreenCache';
import { getTableArtTheme, hexToRgba } from '../playfieldInserts';

const PRISMATIC_TRAIL_COLORS = ['#ff7eb6', '#ffbe55', '#5bd1a4', '#6ec8ff', '#c084fc'] as const;

export function renderBall(
  ctx: CanvasRenderingContext2D,
  ball: BallState,
  trail: readonly { x: number; y: number }[],
  glowCache: OffscreenGlowCache,
  leaderColor = '#ffbe55',
  rankLevel = 1,
  elapsedSeconds = 0,
  isExtraBall = false,
  tableNumber: TableNumber = 1,
  enchantKind:
    | 'venom-fire'
    | 'frost-prism'
    | 'starfall'
    | 'molten-hammer'
    | 'chrono-stasis'
    | null = null,
  tempered = false,
  ambientLightColor: string | null = null,
  ambientLightStrength = 0,
  hasRampSurge = false,
  hasDivertedStrike = false,
  hasCampPrepBuff = false,
): void {
  if (ball.respawnTimer > 0) return;

  const theme = getTableArtTheme(tableNumber);
  const isGhost = ball.isGhost;
  const isWizardBall = ball.isWizardBall;
  const isElevated = ball.elevation === 'elevated';
  const z = isElevated ? Math.max(0, Math.min(1, ball.rampZ)) : 0;
  const zScale = isElevated ? 1 + 0.18 * z : 1;
  const isPrismatic = rankLevel >= 5;
  const isUpgradedTrail = rankLevel >= 2;
  const enchantColor =
    enchantKind === 'venom-fire'
      ? '#4ee28a'
      : enchantKind === 'frost-prism'
        ? '#6ec8ff'
        : enchantKind === 'starfall'
          ? '#d6a4ff'
          : enchantKind === 'molten-hammer'
            ? '#ff8c2e'
            : enchantKind === 'chrono-stasis'
              ? '#a879e6'
              : tempered
                ? '#ffd166'
                : null;
  const wizardAccent = '#ffd166';
  const ballCoreColor = isWizardBall
    ? wizardAccent
    : isGhost
      ? theme.accent
      : (enchantColor ?? (isExtraBall ? '#6ec8ff' : leaderColor));

  ctx.save();
  if (isGhost) {
    ctx.globalAlpha = 0.72 + 0.08 * Math.sin(elapsedSeconds * 10);
  }

  // 1. Smooth tapered glowing light-ribbon trail (monotonically increasing width & alpha)
  if (trail.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < trail.length; i += 1) {
      const pA = trail[i]!;
      const pB = i + 1 < trail.length ? trail[i + 1]! : { x: ball.x, y: ball.y };
      const frac = (i + 1) / (trail.length + 1);
      const segLen = Math.hypot(pB.x - pA.x, pB.y - pA.y);
      if (segLen > 85) continue; // Guard against warp/respawn teleport jumps

      const isBallistaShot = ball.ballistaShotTimer > 0;
      const trailColor = isWizardBall
        ? i % 2 === 1
          ? theme.accentBright
          : wizardAccent
        : isBallistaShot
          ? i % 2 === 1
            ? '#fff7d6'
            : '#ffbe55'
          : enchantColor !== null
            ? i % 2 === 1
              ? theme.accentBright
              : enchantColor
            : isElevated || hasRampSurge
              ? i % 2 === 1
                ? theme.accentBright
                : theme.accent
              : isPrismatic
                ? PRISMATIC_TRAIL_COLORS[
                    (i + Math.floor(elapsedSeconds * 12)) % PRISMATIC_TRAIL_COLORS.length
                  ]!
                : isUpgradedTrail && i % 2 === 1
                  ? '#ffe49e'
                  : ballCoreColor;

      const widthBoost = isWizardBall
        ? 1.46
        : isBallistaShot
          ? 1.42
          : enchantColor !== null
            ? 1.38
            : isElevated
              ? 1.24 * zScale
              : isPrismatic
                ? 1.35
                : isUpgradedTrail
                  ? 1.18
                  : 0.96;
      const alphaBoost = isWizardBall
        ? 0.62
        : isBallistaShot
          ? 0.58
          : enchantColor !== null
            ? 0.56
            : isElevated
              ? 0.46
              : isPrismatic
                ? 0.5
                : isUpgradedTrail
                  ? 0.38
                  : 0.26;
      const width = ball.radius * (0.28 + frac * widthBoost);
      const alpha = frac * frac * alphaBoost;

      ctx.strokeStyle = hexToRgba(trailColor, alpha);
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();

      // Inner bright core ribbon on upper trail segment
      if (frac > 0.45) {
        ctx.strokeStyle = `rgba(255, 253, 245, ${(alpha * (isWizardBall || isBallistaShot ? 0.76 : 0.55)).toFixed(3)})`;
        ctx.lineWidth = width * 0.38;
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Soft outer aura (restrained alpha when multiple buffs stack so steel ball body stays razor crisp)
  const buffStackCount =
    (isWizardBall ? 1 : 0) +
    (enchantKind ? 1 : 0) +
    (tempered ? 1 : 0) +
    (hasRampSurge ? 1 : 0) +
    (hasDivertedStrike ? 1 : 0) +
    (ball.ballistaShotTimer > 0 ? 1 : 0) +
    (ball.saucerChargeTimer > 0 ? 1 : 0) +
    (hasCampPrepBuff ? 1 : 0);
  const auraRestraint = buffStackCount >= 3 ? 0.68 : buffStackCount >= 2 ? 0.8 : 1;

  drawAdditiveGlow(
    ctx,
    glowCache,
    ball.x,
    ball.y,
    isWizardBall
      ? wizardAccent
      : ball.ballistaShotTimer > 0
        ? '#ffd166'
        : (enchantColor ??
          (hasDivertedStrike
            ? '#ffd166'
            : hasRampSurge
              ? theme.accentBright
              : isPrismatic
                ? '#ffbe55'
                : ballCoreColor)),
    ball.radius *
      zScale *
      (isWizardBall
        ? 2.65
        : enchantColor || ball.ballistaShotTimer > 0
          ? 2.45
          : isPrismatic || hasRampSurge || hasDivertedStrike
            ? 2.25
            : 1.95),
    (isWizardBall
      ? 0.48
      : enchantColor || ball.ballistaShotTimer > 0
        ? 0.42
        : isPrismatic
          ? 0.38
          : hasRampSurge || hasDivertedStrike
            ? 0.34
            : 0.28) * auraRestraint,
  );
  if (isWizardBall || enchantColor || isPrismatic || isExtraBall || isGhost) {
    drawRingGlow(
      ctx,
      glowCache,
      ball.x,
      ball.y,
      isWizardBall
        ? wizardAccent
        : (enchantColor ?? (isGhost ? theme.accent : isPrismatic ? '#ffbe55' : '#6ec8ff')),
      ball.radius * zScale + (isWizardBall ? 4.8 : enchantColor ? 4.4 : 3.6),
      (isWizardBall
        ? 0.58 + Math.sin(elapsedSeconds * 13) * 0.12
        : enchantColor
          ? 0.42 + Math.sin(elapsedSeconds * 11) * 0.1
          : isPrismatic
            ? 0.38 + Math.sin(elapsedSeconds * 9) * 0.1
            : 0.32) * auraRestraint,
      isWizardBall ? 2.1 : enchantColor ? 1.8 : 1.5,
    );
  }
  if ((isWizardBall || rankLevel >= 3 || enchantColor !== null) && trail.length >= 2) {
    const sparkPt = trail[trail.length - 2]!;
    drawSparkle(
      ctx,
      glowCache,
      sparkPt.x,
      sparkPt.y,
      isWizardBall ? wizardAccent : (enchantColor ?? (isPrismatic ? '#ffbe55' : ballCoreColor)),
      isWizardBall || enchantColor || isPrismatic ? 8.2 : 5.8,
      isWizardBall || enchantColor || isPrismatic ? 0.78 : 0.5,
    );
  }

  // 2. Contact elliptical shadow (dynamically projected & softened when elevated on wireform ramp)
  ctx.save();
  ctx.beginPath();
  if (isElevated) {
    const shadowOffX = 4 + z * 10;
    const shadowOffY = 6 + z * 14;
    const shadowAlpha = (isGhost ? 0.18 : 0.34) * (1 - 0.52 * z);
    ctx.ellipse(
      ball.x + shadowOffX,
      ball.y + shadowOffY,
      ball.radius * (1.02 + 0.26 * z),
      ball.radius * (0.86 + 0.22 * z),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
  } else {
    ctx.ellipse(
      ball.x + 3,
      ball.y + 4.5,
      ball.radius * 0.98,
      ball.radius * 0.84,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = isGhost ? 'rgba(0, 0, 0, 0.22)' : 'rgba(0, 0, 0, 0.44)';
  }
  ctx.fill();
  ctx.restore();

  const stretch = computeBallVelocityStretch(ball.vx, ball.vy);
  const r = ball.radius;

  ctx.save();
  ctx.translate(ball.x, ball.y);
  if (isElevated) {
    ctx.scale(zScale, zScale);
  }

  // Prioritized non-overlapping concentric status ring system (max 2 active buff tiers + shield shell)
  // Guarantees crisp readability even when 4+ buffs stack simultaneously and never muddies the chrome steel body.
  let usedOuterTier = false;

  // --- TIER 1 (Primary Combat Identity: inner ring r + 2.4..3.8) ---
  if (isWizardBall) {
    // Priority 1: Wizard Mode spirit ball golden ring + twin rotating theme arcs
    const wizSpin = elapsedSeconds * 5.4;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.6, 0, Math.PI * 2);
    ctx.lineWidth = 1.65;
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.88)';
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = hexToRgba(theme.accentBright, 0.82);
    for (let i = 0; i < 2; i += 1) {
      const a0 = wizSpin + i * Math.PI;
      ctx.beginPath();
      ctx.arc(0, 0, r + 4.4, a0, a0 + 1.1);
      ctx.stroke();
    }
    ctx.restore();
    usedOuterTier = true;
  } else if (enchantKind && enchantColor) {
    // Priority 2: Active Elemental Enchantment 3-segment orbiting arcs + elemental glints
    const spin = elapsedSeconds * 4.6;
    const orbitR = r + 3.4;
    ctx.save();
    ctx.strokeStyle = hexToRgba(enchantColor, 0.8);
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const a0 = spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, orbitR, a0, a0 + 1.0);
      ctx.stroke();

      const gx = Math.cos(a0 + 1.2) * orbitR;
      const gy = Math.sin(a0 + 1.2) * orbitR;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(a0 + 1.2);
      if (enchantKind === 'frost-prism') {
        ctx.fillStyle = '#e8fbff';
        ctx.beginPath();
        ctx.moveTo(0, -2.2);
        ctx.lineTo(1.5, 0);
        ctx.lineTo(0, 2.2);
        ctx.lineTo(-1.5, 0);
        ctx.closePath();
        ctx.fill();
      } else if (enchantKind === 'starfall') {
        ctx.fillStyle = '#fff2be';
        ctx.beginPath();
        ctx.moveTo(0, -2.4);
        ctx.lineTo(0.75, -0.75);
        ctx.lineTo(2.4, 0);
        ctx.lineTo(0.75, 0.75);
        ctx.lineTo(0, 2.4);
        ctx.lineTo(-0.75, 0.75);
        ctx.lineTo(-2.4, 0);
        ctx.lineTo(-0.75, -0.75);
        ctx.closePath();
        ctx.fill();
      } else if (enchantKind === 'molten-hammer') {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.moveTo(0, -2.3);
        ctx.lineTo(1.5, 0);
        ctx.lineTo(0, 2.3);
        ctx.lineTo(-1.5, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#d8ff9e';
        ctx.beginPath();
        ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  } else if (tempered) {
    // Priority 3: Forge Anvil tempered molten-amber opposing arcs
    const tempSpin = -elapsedSeconds * 3.8;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.45;
    ctx.strokeStyle = 'rgba(255, 148, 56, 0.84)';
    for (let i = 0; i < 2; i += 1) {
      const a0 = tempSpin + i * Math.PI;
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.5, a0, a0 + 1.05);
      ctx.stroke();
    }
    ctx.restore();
  } else if (isElevated) {
    // Priority 4: Elevated ramp kinetic altitude sheen arc
    const elevSpin = elapsedSeconds * 5.6;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = hexToRgba(theme.accentBright, 0.78);
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.6, elevSpin, elevSpin + 1.55);
    ctx.stroke();
    ctx.restore();
  } else if (isPrismatic) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.4, 0, Math.PI * 2);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(255, 212, 71, 0.65)';
    ctx.stroke();
  }

  // --- DIRECTIONAL SPEARHEAD OVERLAY: Upper Ballista Piercing Shot (+35% ballDirect) ---
  if (ball.ballistaShotTimer > 0 && !isElevated) {
    const spd = Math.hypot(ball.vx, ball.vy);
    const velAngle = spd > 15 ? Math.atan2(ball.vy, ball.vx) : -Math.PI * 0.5;
    ctx.save();
    ctx.rotate(velAngle);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r + 3.1, -0.78, 0.78);
    ctx.strokeStyle = 'rgba(255, 232, 138, 0.92)';
    ctx.lineWidth = 1.95;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r + 6.8, 0);
    ctx.lineTo(r + 1.8, -3.1);
    ctx.lineTo(r + 2.8, 0);
    ctx.lineTo(r + 1.8, 3.1);
    ctx.closePath();
    ctx.fillStyle = '#fff3b8';
    ctx.fill();
    ctx.restore();
  }

  // --- TIER 2 (Secondary Kinetic / Prep Buff: single clean outer accent arc at r + 5.1) ---
  if (!usedOuterTier && !isElevated) {
    const secondaryR = enchantKind ? r + 5.3 : r + 4.3;
    if (hasDivertedStrike || hasRampSurge) {
      const flowSpin = elapsedSeconds * 5.0;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = hasDivertedStrike
        ? 'rgba(255, 224, 130, 0.76)'
        : hexToRgba(theme.accentBright, 0.68);
      for (let i = 0; i < 2; i += 1) {
        const a0 = flowSpin + i * Math.PI;
        ctx.beginPath();
        ctx.arc(0, 0, secondaryR, a0, a0 + 1.0);
        ctx.stroke();
      }
      ctx.restore();
      usedOuterTier = true;
    } else if (ball.saucerChargeTimer > 0) {
      const chSpin = elapsedSeconds * 4.8;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = hexToRgba(theme.accentBright, 0.76);
      for (let i = 0; i < 2; i += 1) {
        const a0 = chSpin + i * Math.PI;
        ctx.beginPath();
        ctx.arc(0, 0, secondaryR, a0, a0 + 0.95);
        ctx.stroke();
      }
      ctx.restore();
      usedOuterTier = true;
    } else if (hasCampPrepBuff) {
      // Restrained warm-amber sharpened edge rim when Camp Prep (+20% ballDirect) is active
      const prepSpin = -elapsedSeconds * 4.0;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.15;
      ctx.strokeStyle = 'rgba(255, 204, 112, 0.68)';
      for (let i = 0; i < 2; i += 1) {
        const a0 = prepSpin + i * Math.PI;
        ctx.beginPath();
        ctx.arc(0, 0, secondaryR - 0.8, a0, a0 + 1.1);
        ctx.stroke();
      }
      ctx.restore();
      usedOuterTier = true;
    }
  }

  // --- TIER 3 (Outermost Defensive Shell): Bubble Shield crisp cyan ring ---
  if (ball.bubbleShieldTimer > 0) {
    const shieldR = r + (usedOuterTier || enchantKind ? 6.8 : 4.6);
    ctx.beginPath();
    ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
    ctx.lineWidth = 1.55;
    ctx.strokeStyle = 'rgba(110, 200, 255, 0.78)';
    ctx.stroke();
  }

  if (stretch.sx > 1.005) {
    ctx.rotate(stretch.angle);
    ctx.scale(stretch.sx, stretch.sy);
    ctx.rotate(-stretch.angle);
  }

  // 3. Chrome steel sphere with off-center radial gradient (-0.32r, -0.35r)
  const steelGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.35, r * 0.06, 0, 0, r);
  steelGrad.addColorStop(0, '#ffffff');
  steelGrad.addColorStop(0.24, isGhost ? theme.accentBright : isExtraBall ? '#e8f9ff' : '#eef3fa');
  steelGrad.addColorStop(0.56, isGhost ? theme.accent : isExtraBall ? '#7ab8dc' : '#96a5ba');
  steelGrad.addColorStop(0.84, isGhost ? theme.accentDeep : '#36445c');
  steelGrad.addColorStop(1, '#1a2334');

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = steelGrad;
  ctx.fill();

  // Subtle leader/enchant iridescent reflection band across chrome equator
  const tintGrad = ctx.createRadialGradient(-r * 0.12, -r * 0.12, r * 0.2, 0, 0, r);
  tintGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  tintGrad.addColorStop(
    0.58,
    hexToRgba(ballCoreColor, enchantColor ? 0.44 : isExtraBall ? 0.34 : 0.24),
  );
  tintGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = tintGrad;
  ctx.fill();

  // 4. High-contrast warm dark gunmetal + crisp thin bright metallic bevel ring so silver-blue chrome balls
  // stay unmistakable against Table 2 icy cyan/white crystal bumpers (zero shadowBlur)
  const dynamicBounceColor =
    ambientLightColor && ambientLightStrength > 0.08
      ? ambientLightColor
      : (enchantColor ?? (isGhost ? theme.ambientRim : '#ffd670'));
  const dynamicBounceIntensity = Math.min(
    1,
    (enchantColor ? 0.55 : 0.22) + ambientLightStrength * 0.72,
  );

  // Dynamic lower-right curved environmental light reflection cast across chrome steel belly
  if (dynamicBounceIntensity > 0.14) {
    const envGrad = ctx.createRadialGradient(
      r * 0.42,
      r * 0.44,
      r * 0.08,
      r * 0.22,
      r * 0.24,
      r * 0.92,
    );
    envGrad.addColorStop(0, hexToRgba(dynamicBounceColor, 0.52 * dynamicBounceIntensity));
    envGrad.addColorStop(0.55, hexToRgba(dynamicBounceColor, 0.2 * dynamicBounceIntensity));
    envGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = envGrad;
    ctx.fill();
  }

  if (!isGhost) {
    // Crisp ultra-thin inner warm-bright specular rim ring
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.75, 0, Math.PI * 2);
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = enchantColor
      ? hexToRgba(enchantColor, 0.9)
      : tableNumber === 2
        ? 'rgba(255, 214, 114, 0.92)'
        : 'rgba(255, 210, 108, 0.84)';
    ctx.stroke();
  }

  // Bottom-right dynamic environmental bounce rim accent (shifts color/intensity near lit lamps/braziers/bumpers)
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.15, 0.06 * Math.PI, 0.58 * Math.PI);
  ctx.lineWidth = 1.55 + dynamicBounceIntensity * 0.55;
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(dynamicBounceColor, 0.72 + dynamicBounceIntensity * 0.26);
  ctx.stroke();

  // Ultra-thin high-contrast machined dark outer edge for unmistakable separation against Table 2 crystal
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.2, 0, Math.PI * 2);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = isGhost ? hexToRgba(theme.accentBright, 0.72) : 'rgba(14, 10, 16, 0.94)';
  ctx.stroke();

  // 5. Sharp miniature studio softbox specular highlight at top-left
  ctx.save();
  ctx.translate(-r * 0.34, -r * 0.34);
  ctx.rotate(-0.65);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-r * 0.24, -r * 0.13, r * 0.46, r * 0.24, r * 0.08);
  ctx.fill();
  ctx.restore();

  ctx.restore();
  ctx.restore();
}
