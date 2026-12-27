import type { TableNumber } from '../../../data/biomes';
import type { SimEnemy } from '../../tableSimulation';
import {
  drawExpressiveEyes,
  drawSculptedBody,
  type EyeExpressionState,
  mixHexColors,
} from '../miniaturePrimitives';
import type { TableArtTheme } from '../playfieldInserts';

const INK = '#1c1226';

export function resolveEyeState(enemy: SimEnemy, isCharging: boolean): EyeExpressionState {
  if (enemy.broken) return 'broken';
  if (enemy.freezeTimer > 0) return 'frozen';
  if (enemy.hitSquashTimer > 0.015 || enemy.hitFlash > 0.55) return 'hit';
  if (isCharging && enemy.chargeProgress >= 0.45) return 'charging';
  return 'idle';
}

/**
 * Draws a directional crescent specular flash on the impacted hemisphere,
 * keeping 3D miniature shading intact instead of washing out into a flat white circle.
 */
export function renderDirectionalHitFlash(
  ctx: CanvasRenderingContext2D,
  radius: number,
  hitFlash: number,
  hitDirX: number,
  hitDirY: number,
): void {
  if (hitFlash <= 0.08) return;
  const alpha = Math.min(0.78, hitFlash * 0.78);
  const impactAngle = Math.atan2(-hitDirY, -hitDirX);

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.96, 0, Math.PI * 2);
  ctx.clip();

  ctx.rotate(impactAngle);
  const grad = ctx.createRadialGradient(
    radius * 0.52,
    0,
    radius * 0.05,
    radius * 0.28,
    0,
    radius * 0.92,
  );
  grad.addColorStop(0, `rgba(255, 252, 240, ${alpha.toFixed(3)})`);
  grad.addColorStop(0.45, `rgba(255, 244, 214, ${(alpha * 0.55).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(255, 244, 214, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(radius * 0.25, 0, radius * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // Sharp crescent rim arc on impacted edge
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, -Math.PI * 0.36, Math.PI * 0.36);
  ctx.lineWidth = Math.max(1.8, radius * 0.14);
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(255, 255, 248, ${Math.min(0.92, alpha * 1.15).toFixed(3)})`;
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders the Mimic Chest figurine — metal-cornered slightly-ajar square wooden/iron chest
 * with jagged golden teeth & glowing vertical-slit eyes inside the gap (strongly distinct from Sealed Chest).
 */
export function renderMimicFigurine(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  theme: TableArtTheme,
  tableNumber: TableNumber,
  isCharging: boolean,
  elapsedSeconds: number,
  phaseOffset: number,
): void {
  const r = enemy.radius;
  const w = r * 1.66;
  const h = r * 1.32;
  const chomp =
    isCharging && !enemy.broken
      ? Math.abs(Math.sin(elapsedSeconds * (enemy.chargeProgress >= 0.7 ? 20 : 9) + phaseOffset)) *
        (enemy.chargeProgress >= 0.7 ? 2.8 : 1.5)
      : 0.4 + 0.4 * Math.sin(elapsedSeconds * 3.4 + phaseOffset);
  const gapH = r * 0.34 + chomp;

  const boxBase =
    tableNumber === 2
      ? '#4d92bd'
      : tableNumber === 3
        ? '#6a4ea0'
        : tableNumber === 4
          ? '#4a505e'
          : '#9c5a28';
  const boxLit = mixHexColors(boxBase, '#ffffff', 0.35);
  const boxDark = mixHexColors(boxBase, '#100a18', 0.48);
  const trimCol = tableNumber === 4 ? '#d4dae6' : theme.metalHighlight;

  ctx.save();

  // Lower jaw box
  const botY = gapH * 0.22;
  const botH = h * 0.48;
  const botGrad = ctx.createLinearGradient(-w * 0.5, botY, w * 0.5, botY + botH);
  botGrad.addColorStop(0, boxLit);
  botGrad.addColorStop(0.5, boxBase);
  botGrad.addColorStop(1, boxDark);
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, botY, w, botH, 3.5);
  ctx.fillStyle = botGrad;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Dark maw cavity between lower box & ajar lid
  const mawTop = -gapH * 0.78;
  const mawH = gapH * 1.15;
  ctx.beginPath();
  ctx.rect(-w * 0.46, mawTop, w * 0.92, mawH);
  ctx.fillStyle = '#140614';
  ctx.fill();

  // Fierce glowing vertical-slit mimic eyes peeking inside the dark chest crack
  const eyeState = resolveEyeState(enemy, isCharging);
  drawExpressiveEyes(ctx, {
    x: 0,
    y: mawTop + mawH * 0.46,
    spacing: r * 0.62,
    radius: Math.max(2.1, r * 0.13),
    state: eyeState === 'idle' ? 'charging' : eyeState,
    elapsedSeconds,
    phaseOffset,
    chargeGlowColor: tableNumber === 2 ? '#7be3ff' : tableNumber === 4 ? '#ff8c2e' : '#ff4d63',
  });

  // Jagged golden fang teeth along top & bottom jaw edges
  ctx.fillStyle = '#ffe58f';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.9;
  const toothCount = 4;
  const toothW = (w * 0.82) / toothCount;
  for (let i = 0; i < toothCount; i += 1) {
    const tx = -w * 0.41 + i * toothW;
    // Upper fang pointing down
    ctx.beginPath();
    ctx.moveTo(tx + 0.6, mawTop);
    ctx.lineTo(tx + toothW * 0.5, mawTop + 3.8);
    ctx.lineTo(tx + toothW - 0.6, mawTop);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Lower fang pointing up
    ctx.beginPath();
    ctx.moveTo(tx + 1.2, botY + 0.6);
    ctx.lineTo(tx + toothW * 0.5, botY - 3.2);
    ctx.lineTo(tx + toothW - 1.2, botY + 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Hinged slightly-ajar upper lid (tilts subtly when chomping)
  ctx.save();
  ctx.translate(0, mawTop);
  ctx.rotate(-0.04 - chomp * 0.025);
  const lidH = h * 0.44;
  const lidGrad = ctx.createLinearGradient(-w * 0.5, -lidH, w * 0.5, 0);
  lidGrad.addColorStop(0, boxLit);
  lidGrad.addColorStop(0.55, boxBase);
  lidGrad.addColorStop(1, boxDark);
  ctx.beginPath();
  ctx.roundRect(-w * 0.52, -lidH, w * 1.04, lidH, [5, 5, 1.5, 1.5]);
  ctx.fillStyle = lidGrad;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Metallic corner brackets + vertical strap bands
  ctx.fillStyle = trimCol;
  ctx.fillRect(-w * 0.5, -lidH + 1, 4.2, lidH - 2);
  ctx.fillRect(w * 0.5 - 4.2, -lidH + 1, 4.2, lidH - 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(-w * 0.44, -lidH + 1.6, w * 0.65, 2.0);
  ctx.restore();

  // Lower metal corner brackets + clasp stud
  ctx.fillStyle = trimCol;
  ctx.fillRect(-w * 0.48, botY + 1, 4, botH - 2);
  ctx.fillRect(w * 0.48 - 4, botY + 1, 4, botH - 2);

  ctx.restore();
}

/**
 * Renders 4-table normal & summon miniature figurines with table-specific sculpted ornaments.
 */
export function renderNormalOrSummonFigurine(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  theme: TableArtTheme,
  tableNumber: TableNumber,
  isCharging: boolean,
  elapsedSeconds: number,
  phaseOffset: number,
): void {
  const r = enemy.radius;
  const eyeState = resolveEyeState(enemy, isCharging);
  const bodyR = r * 0.84;

  // === TABLE 4 DEDICATED FORGE MINIATURES ===
  if (tableNumber === 4) {
    if (enemy.creatureId === 'summon_ember_golem' || enemy.name.includes('火星铁偶')) {
      // Riveted carbon-steel sphere head + glowing orange furnace visor
      drawSculptedBody(ctx, {
        x: 0,
        y: 0,
        radius: bodyR,
        color: '#4c525f',
        theme,
        shape: 'octagon',
        glossAlpha: 0.38,
      });
      // 4 bronze dome rivets on forehead/cheeks
      for (const [rx, ry] of [
        [-bodyR * 0.46, -bodyR * 0.44],
        [bodyR * 0.46, -bodyR * 0.44],
        [-bodyR * 0.52, bodyR * 0.36],
        [bodyR * 0.52, bodyR * 0.36],
      ] as const) {
        ctx.beginPath();
        ctx.arc(rx, ry, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = '#e59a4b';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
      // Recessed glowing furnace visor slit
      ctx.beginPath();
      ctx.roundRect(-bodyR * 0.58, -bodyR * 0.16, bodyR * 1.16, bodyR * 0.42, 3);
      ctx.fillStyle = '#1a0c0a';
      ctx.fill();
      ctx.strokeStyle = '#d97736';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      drawExpressiveEyes(ctx, {
        x: 0,
        y: bodyR * 0.05,
        spacing: bodyR * 0.62,
        radius: Math.max(2.0, bodyR * 0.16),
        state: eyeState === 'idle' ? 'charging' : eyeState,
        elapsedSeconds,
        phaseOffset,
        chargeGlowColor: '#ff922e',
      });
      return;
    }

    if (enemy.name.includes('熔岩蟹')) {
      // Forged-steel pincer claws flanking armored crab carapace
      const clawWag = Math.sin(elapsedSeconds * 5 + phaseOffset) * 0.12;
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(dir * bodyR * 0.92, bodyR * 0.05);
        ctx.rotate(dir * (0.28 + clawWag));
        ctx.beginPath();
        ctx.arc(0, 0, bodyR * 0.36, 0.25 * Math.PI, 1.85 * Math.PI);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fillStyle = '#5c6270';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      }
      drawSculptedBody(ctx, {
        x: 0,
        y: 0.8,
        radius: bodyR * 0.96,
        color: '#5a5f6b',
        theme,
        shape: 'capsule',
        glossAlpha: 0.42,
      });
      // Glowing molten carapace seam
      ctx.beginPath();
      ctx.moveTo(-bodyR * 0.52, -bodyR * 0.26);
      ctx.lineTo(0, -bodyR * 0.4);
      ctx.lineTo(bodyR * 0.52, -bodyR * 0.26);
      ctx.strokeStyle = '#ff8c2e';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.stroke();
      drawExpressiveEyes(ctx, {
        x: 0,
        y: bodyR * 0.06,
        spacing: bodyR * 0.66,
        radius: Math.max(2.1, bodyR * 0.17),
        state: eyeState,
        elapsedSeconds,
        phaseOffset,
        chargeGlowColor: '#ff523b',
        fierce: true,
      });
      return;
    }

    if (enemy.name.includes('火卫')) {
      // Antique-bronze shield pauldrons + crested forge helm
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(
          dir * bodyR * 0.82,
          bodyR * 0.18,
          bodyR * 0.34,
          bodyR * 0.48,
          dir * 0.22,
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = '#c46c31';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.35;
        ctx.stroke();
      }
      drawSculptedBody(ctx, {
        x: 0,
        y: 0,
        radius: bodyR,
        color: '#3f444f',
        theme,
        shape: 'octagon',
        glossAlpha: 0.4,
      });
      // Bronze helmet crest fin
      ctx.beginPath();
      ctx.moveTo(-bodyR * 0.22, -bodyR * 0.72);
      ctx.lineTo(0, -bodyR * 1.2);
      ctx.lineTo(bodyR * 0.22, -bodyR * 0.72);
      ctx.closePath();
      ctx.fillStyle = '#ffd166';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      drawExpressiveEyes(ctx, {
        x: 0,
        y: bodyR * 0.05,
        spacing: bodyR * 0.6,
        radius: Math.max(2.1, bodyR * 0.17),
        state: eyeState,
        elapsedSeconds,
        phaseOffset,
        chargeGlowColor: '#ff7b36',
        fierce: true,
      });
      return;
    }

    // Default Table 4: 煤渣小恶魔 (pointed charcoal imp horns + glowing ember cracks)
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * bodyR * 0.28, -bodyR * 0.66);
      ctx.lineTo(dir * bodyR * 0.68, -bodyR * 1.18);
      ctx.lineTo(dir * bodyR * 0.66, -bodyR * 0.44);
      ctx.closePath();
      ctx.fillStyle = '#2d2630';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    drawSculptedBody(ctx, {
      x: 0,
      y: 0.6,
      radius: bodyR,
      color: '#463842',
      theme,
      shape: 'sphere',
      glossAlpha: 0.36,
    });
    // Glowing ember fissure lines across charcoal body
    ctx.beginPath();
    ctx.moveTo(-bodyR * 0.56, -bodyR * 0.22);
    ctx.lineTo(-bodyR * 0.24, -bodyR * 0.05);
    ctx.moveTo(bodyR * 0.52, bodyR * 0.25);
    ctx.lineTo(bodyR * 0.22, bodyR * 0.42);
    ctx.strokeStyle = '#ff8c2e';
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.stroke();
    drawExpressiveEyes(ctx, {
      x: 0,
      y: bodyR * 0.06,
      spacing: bodyR * 0.64,
      radius: Math.max(2.1, bodyR * 0.18),
      state: eyeState,
      elapsedSeconds,
      phaseOffset,
      chargeGlowColor: '#ff5c38',
      fierce: true,
    });
    return;
  }

  // === TABLE 2: Multi-faceted Ice-Crystal Prism Armor ===
  if (tableNumber === 2) {
    // Side ice-crystal shoulder facets
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * bodyR * 0.72, -bodyR * 0.45);
      ctx.lineTo(dir * bodyR * 1.12, -bodyR * 0.12);
      ctx.lineTo(dir * bodyR * 0.88, bodyR * 0.42);
      ctx.closePath();
      ctx.fillStyle = '#a8e6ff';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    drawSculptedBody(ctx, {
      x: 0,
      y: 0.5,
      radius: bodyR,
      color: enemy.color,
      theme,
      shape: 'gem',
      glossAlpha: 0.62,
    });
    // Cold-white internal prism facet refraction ridges
    ctx.beginPath();
    ctx.moveTo(0, -bodyR * 0.92);
    ctx.lineTo(-bodyR * 0.38, -bodyR * 0.18);
    ctx.lineTo(0, bodyR * 0.22);
    ctx.lineTo(bodyR * 0.38, -bodyR * 0.18);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.75)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    drawExpressiveEyes(ctx, {
      x: 0,
      y: bodyR * 0.1,
      spacing: bodyR * 0.64,
      radius: Math.max(2.1, bodyR * 0.17),
      state: eyeState,
      elapsedSeconds,
      phaseOffset,
    });
    return;
  }

  // === TABLE 3: Tilted Fine-Gold Astrolabe Ring & Miniature Star Crown ===
  if (tableNumber === 3) {
    // Back half of tilted fine-gold astrolabe halo
    ctx.save();
    ctx.rotate(-0.34 + Math.sin(elapsedSeconds * 1.8 + phaseOffset) * 0.08);
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyR * 1.26, bodyR * 0.44, 0, Math.PI, Math.PI * 2);
    ctx.strokeStyle = '#e2c06b';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    drawSculptedBody(ctx, {
      x: 0,
      y: 0.6,
      radius: bodyR * 0.95,
      color: enemy.color,
      theme,
      shape: 'sphere',
      glossAlpha: 0.56,
    });

    // Miniature 3-point golden star crown on top
    ctx.beginPath();
    ctx.moveTo(-bodyR * 0.42, -bodyR * 0.72);
    ctx.lineTo(-bodyR * 0.28, -bodyR * 1.12);
    ctx.lineTo(0, -bodyR * 0.88);
    ctx.lineTo(bodyR * 0.28, -bodyR * 1.12);
    ctx.lineTo(bodyR * 0.42, -bodyR * 0.72);
    ctx.closePath();
    ctx.fillStyle = '#ffe58f';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.15;
    ctx.stroke();

    drawExpressiveEyes(ctx, {
      x: 0,
      y: bodyR * 0.08,
      spacing: bodyR * 0.64,
      radius: Math.max(2.1, bodyR * 0.17),
      state: eyeState,
      elapsedSeconds,
      phaseOffset,
    });

    // Front half of tilted astrolabe ring + orbiting star bead
    ctx.save();
    ctx.rotate(-0.34 + Math.sin(elapsedSeconds * 1.8 + phaseOffset) * 0.08);
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyR * 1.26, bodyR * 0.44, 0, 0, Math.PI);
    ctx.strokeStyle = '#fff1b8';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // === TABLE 1 (Default): Forest Mushroom Cap / Soft Spore Tendrils ===
  const tendrilSway = Math.sin(elapsedSeconds * 4.2 + phaseOffset) * 1.8;
  // Soft forest tendrils / leaf ears
  ctx.strokeStyle = enemy.accentColor;
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-bodyR * 0.45, -bodyR * 0.6);
  ctx.quadraticCurveTo(
    -bodyR * 0.78,
    -bodyR * 1.05,
    -bodyR * 0.62 + tendrilSway * 0.4,
    -bodyR * 1.16,
  );
  ctx.moveTo(bodyR * 0.45, -bodyR * 0.6);
  ctx.quadraticCurveTo(
    bodyR * 0.78,
    -bodyR * 1.05,
    bodyR * 0.62 - tendrilSway * 0.4,
    -bodyR * 1.16,
  );
  ctx.stroke();

  drawSculptedBody(ctx, {
    x: 0,
    y: 1.4,
    radius: bodyR * 0.92,
    color: enemy.color,
    theme,
    shape: 'sphere',
    glossAlpha: 0.46,
  });

  // Glossy spotted mushroom cap dome sitting atop the miniature
  const capColor =
    enemy.shape === 'shroom' || enemy.shape === 'sporeling'
      ? enemy.accentColor === '#fff8ec'
        ? '#ff7b6b'
        : enemy.accentColor
      : mixHexColors(enemy.accentColor, '#5bd1a4', 0.35);
  const capGrad = ctx.createRadialGradient(
    -bodyR * 0.28,
    -bodyR * 0.68,
    1.5,
    0,
    -bodyR * 0.35,
    bodyR,
  );
  capGrad.addColorStop(0, mixHexColors(capColor, '#ffffff', 0.42));
  capGrad.addColorStop(0.55, capColor);
  capGrad.addColorStop(1, mixHexColors(capColor, '#160d1e', 0.45));

  ctx.beginPath();
  ctx.ellipse(0, -bodyR * 0.34, bodyR * 0.98, bodyR * 0.56, 0, Math.PI, 0);
  ctx.quadraticCurveTo(0, -bodyR * 0.14, -bodyR * 0.98, -bodyR * 0.34);
  ctx.closePath();
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Cream porcelain cap spots
  ctx.fillStyle = '#fff8ec';
  ctx.beginPath();
  ctx.arc(-bodyR * 0.36, -bodyR * 0.58, bodyR * 0.14, 0, Math.PI * 2);
  ctx.arc(bodyR * 0.28, -bodyR * 0.52, bodyR * 0.11, 0, Math.PI * 2);
  ctx.arc(0.5, -bodyR * 0.72, bodyR * 0.09, 0, Math.PI * 2);
  ctx.fill();

  drawExpressiveEyes(ctx, {
    x: 0,
    y: bodyR * 0.14,
    spacing: bodyR * 0.64,
    radius: Math.max(2.1, bodyR * 0.17),
    state: eyeState,
    elapsedSeconds,
    phaseOffset,
  });

  // Soft blush cheeks
  ctx.fillStyle = 'rgba(255, 130, 125, 0.42)';
  ctx.beginPath();
  ctx.arc(-bodyR * 0.54, bodyR * 0.34, bodyR * 0.13, 0, Math.PI * 2);
  ctx.arc(bodyR * 0.54, bodyR * 0.34, bodyR * 0.13, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Renders Elite miniature figurines with sculpted shoulder pauldrons, crown/hammer crests,
 * and commanding armored hierarchy over normal monsters.
 */
export function renderEliteFigurine(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  theme: TableArtTheme,
  tableNumber: TableNumber,
  isCharging: boolean,
  elapsedSeconds: number,
  phaseOffset: number,
): void {
  const r = enemy.radius;
  const eyeState = resolveEyeState(enemy, isCharging);
  const bodyR = r * 0.86;

  // Sculpted 3D metallic shoulder pauldrons (flanking main torso)
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(dir * bodyR * 0.88, bodyR * 0.08);
    ctx.rotate(dir * 0.26);
    const pGrad = ctx.createLinearGradient(-bodyR * 0.3, -bodyR * 0.4, bodyR * 0.3, bodyR * 0.4);
    pGrad.addColorStop(0, theme.metalHighlight);
    pGrad.addColorStop(0.5, theme.metalLight);
    pGrad.addColorStop(1, theme.metalShadow);
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyR * 0.36, bodyR * 0.54, 0, 0, Math.PI * 2);
    ctx.fillStyle = pGrad;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Pauldron rim spike
    ctx.beginPath();
    ctx.moveTo(dir * bodyR * 0.12, -bodyR * 0.36);
    ctx.lineTo(dir * bodyR * 0.52, -bodyR * 0.62);
    ctx.lineTo(dir * bodyR * 0.34, -bodyR * 0.14);
    ctx.closePath();
    ctx.fillStyle = theme.accentBright;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Table 4 Elite (熔炉重锤魔像): Heavy forged warhammer silhouette held at right flank
  if (tableNumber === 4) {
    const hammerTilt = -0.22 + Math.sin(elapsedSeconds * 3.4 + phaseOffset) * 0.09;
    ctx.save();
    ctx.translate(bodyR * 0.78, -bodyR * 0.15);
    ctx.rotate(hammerTilt);
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(-1.8, -bodyR * 0.65, 3.6, bodyR * 1.15);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.1;
    ctx.strokeRect(-1.8, -bodyR * 0.65, 3.6, bodyR * 1.15);
    // Forged steel hammer head with glowing orange core band
    ctx.beginPath();
    ctx.roundRect(-bodyR * 0.42, -bodyR * 0.88, bodyR * 0.84, bodyR * 0.42, 2.5);
    ctx.fillStyle = '#474c58';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff8c2e';
    ctx.fillRect(-bodyR * 0.12, -bodyR * 0.84, bodyR * 0.24, bodyR * 0.34);
    ctx.restore();
  }

  // Main armored elite core body
  drawSculptedBody(ctx, {
    x: 0,
    y: 0.4,
    radius: bodyR,
    color: tableNumber === 4 ? '#4b4d59' : enemy.color,
    theme,
    shape: tableNumber === 2 ? 'gem' : tableNumber === 4 ? 'octagon' : 'sphere',
    glossAlpha: 0.54,
  });

  // Table-specific chest/helm emblem + crowned elite crest
  ctx.beginPath();
  ctx.moveTo(-bodyR * 0.56, -bodyR * 0.68);
  ctx.lineTo(-bodyR * 0.36, -bodyR * 1.24);
  ctx.lineTo(0, -bodyR * 0.9);
  ctx.lineTo(bodyR * 0.36, -bodyR * 1.24);
  ctx.lineTo(bodyR * 0.56, -bodyR * 0.68);
  ctx.closePath();
  const crownGrad = ctx.createLinearGradient(0, -bodyR * 1.24, 0, -bodyR * 0.68);
  crownGrad.addColorStop(0, theme.metalHighlight);
  crownGrad.addColorStop(0.55, theme.accent);
  crownGrad.addColorStop(1, theme.metalDark);
  ctx.fillStyle = crownGrad;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Center crown jewel
  ctx.beginPath();
  ctx.arc(0, -bodyR * 0.84, bodyR * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = theme.accentBright;
  ctx.fill();

  drawExpressiveEyes(ctx, {
    x: 0,
    y: bodyR * 0.08,
    spacing: bodyR * 0.66,
    radius: Math.max(2.4, bodyR * 0.18),
    state: eyeState,
    elapsedSeconds,
    phaseOffset,
    chargeGlowColor: tableNumber === 4 ? '#ff8c2e' : '#ff3b52',
    fierce: true,
  });
}
