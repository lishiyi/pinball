import type { TableNumber } from '../../data/biomes';
import type { LockVaultDef, VaultState } from '../lockVault';
import type { OffscreenGlowCache } from './offscreenCache';

interface VaultPalette {
  readonly frameBase: string;
  readonly frameHi: string;
  readonly frameDark: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly cellarTop: string;
  readonly cellarBot: string;
  readonly targetTop: string;
  readonly targetSide: string;
  readonly targetPip: string;
  readonly gateMetal: string;
  readonly gateHi: string;
}

function getVaultPalette(tableNumber: TableNumber): VaultPalette {
  if (tableNumber === 2) {
    return {
      frameBase: '#6c8aa6',
      frameHi: '#cfe9ff',
      frameDark: '#26384d',
      accent: '#6ec8ff',
      accentSoft: 'rgba(110, 200, 255, 0.32)',
      cellarTop: '#0d1a2a',
      cellarBot: '#152940',
      targetTop: '#89d6ff',
      targetSide: '#3a6f94',
      targetPip: '#eefaff',
      gateMetal: '#8fb3cf',
      gateHi: '#e4f5ff',
    };
  }
  if (tableNumber === 3) {
    return {
      frameBase: '#b89448',
      frameHi: '#ffe5a3',
      frameDark: '#3c2a4d',
      accent: '#cfa3ff',
      accentSoft: 'rgba(207, 163, 255, 0.34)',
      cellarTop: '#150d26',
      cellarBot: '#24153d',
      targetTop: '#dfb8ff',
      targetSide: '#6d449c',
      targetPip: '#fff4d6',
      gateMetal: '#c9a659',
      gateHi: '#fff0c2',
    };
  }
  if (tableNumber === 4) {
    return {
      frameBase: '#4a4e57',
      frameHi: '#d97736',
      frameDark: '#22252b',
      accent: '#ff8c2e',
      accentSoft: 'rgba(255, 140, 46, 0.35)',
      cellarTop: '#14151a',
      cellarBot: '#241a18',
      targetTop: '#ff9d47',
      targetSide: '#7a2f16',
      targetPip: '#ffd166',
      gateMetal: '#5a606d',
      gateHi: '#d8dfe8',
    };
  }
  // Table 1: Antique bronze + glowing mossy vine
  return {
    frameBase: '#9e7643',
    frameHi: '#ebd09a',
    frameDark: '#362417',
    accent: '#5bd1a4',
    accentSoft: 'rgba(91, 209, 164, 0.34)',
    cellarTop: '#0e1916',
    cellarBot: '#192b24',
    targetTop: '#6ce0b4',
    targetSide: '#2c7559',
    targetPip: '#fff6d8',
    gateMetal: '#b58d58',
    gateHi: '#f5dfa9',
  };
}

function drawStorageTubeShell(
  ctx: CanvasRenderingContext2D,
  vault: LockVaultDef,
  pal: VaultPalette,
): void {
  const s0 = vault.storageSlots[0];
  const s1 = vault.storageSlots[1];
  const tubeX = s0.x - 10;
  const tubeY = s0.y - 12;
  const tubeW = 20;
  const tubeH = s1.y - s0.y + 24;

  ctx.save();
  // Cast drop shadow (upper-left 35 deg lighting)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(tubeX + 2, tubeY + 3, tubeW, tubeH, 9);
  ctx.fill();

  // Dark metallic interior cradle
  const tubeGrad = ctx.createLinearGradient(tubeX, tubeY, tubeX + tubeW, tubeY);
  tubeGrad.addColorStop(0, pal.frameDark);
  tubeGrad.addColorStop(0.45, '#12151e');
  tubeGrad.addColorStop(1, pal.frameDark);
  ctx.fillStyle = tubeGrad;
  ctx.beginPath();
  ctx.roundRect(tubeX, tubeY, tubeW, tubeH, 9);
  ctx.fill();

  // Dual recessed ball sockets
  for (let i = 0; i < 2; i += 1) {
    const slot = vault.storageSlots[i]!;
    ctx.beginPath();
    ctx.arc(slot.x, slot.y, 8.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();
  }

  // Outer themed metallic casing
  ctx.lineWidth = 2;
  ctx.strokeStyle = pal.frameBase;
  ctx.beginPath();
  ctx.roundRect(tubeX, tubeY, tubeW, tubeH, 9);
  ctx.stroke();

  // Top-left specular bezel rim
  ctx.lineWidth = 1;
  ctx.strokeStyle = pal.frameHi;
  ctx.beginPath();
  ctx.moveTo(tubeX + 3, tubeY + tubeH - 8);
  ctx.lineTo(tubeX + 3, tubeY + 6);
  ctx.stroke();
  ctx.restore();
}

/**
 * Bakes the static Drop-Target Gate & Ball Lock Vault recess, metal slide tracks,
 * beveled portal arch, and 2-slot transparent storage tube casing into the offscreen backdrop.
 * Zero ctx.shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderLockVaultStatic(
  ctx: CanvasRenderingContext2D,
  vault: LockVaultDef,
  tableNumber: TableNumber,
): void {
  const pal = getVaultPalette(tableNumber);
  const poly = vault.cavityPolygon;
  if (poly.length < 4) return;

  ctx.save();

  // 1. Cast shadow beneath beveled portal housing (upper-left 35 deg lighting)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.moveTo(poly[0]!.x + 3, poly[0]!.y + 4);
  for (let i = 1; i < poly.length; i += 1) {
    ctx.lineTo(poly[i]!.x + 3, poly[i]!.y + 4);
  }
  ctx.closePath();
  ctx.fill();

  // 2. Deep recessed cellar floor inside the vault cavity
  const cellarGrad = ctx.createLinearGradient(
    vault.scoopPos.x - 24,
    vault.scoopPos.y - 26,
    vault.scoopPos.x + 20,
    vault.scoopPos.y + 26,
  );
  cellarGrad.addColorStop(0, pal.cellarTop);
  cellarGrad.addColorStop(1, pal.cellarBot);
  ctx.fillStyle = cellarGrad;
  ctx.beginPath();
  ctx.moveTo(poly[0]!.x, poly[0]!.y);
  for (let i = 1; i < poly.length; i += 1) {
    ctx.lineTo(poly[i]!.x, poly[i]!.y);
  }
  ctx.closePath();
  ctx.fill();

  // 3. Static scoop well recess rim
  ctx.beginPath();
  ctx.arc(vault.scoopPos.x, vault.scoopPos.y, vault.scoopRadius - 3, 0, Math.PI * 2);
  ctx.fillStyle = '#07090f';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = pal.frameDark;
  ctx.stroke();

  // 4. Recessed drop-target floor tracks (3 slots aligned along vault.tangent)
  for (let i = 0; i < 3; i += 1) {
    const t = vault.dropTargets[i]!;
    ctx.save();
    ctx.translate(t.cx, t.cy);
    ctx.rotate(vault.tiltRad);
    ctx.fillStyle = '#0b0e14';
    ctx.beginPath();
    ctx.roundRect(-t.length * 0.5 - 0.5, -3.4, t.length + 1, 6.8, 2.2);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.frameDark;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Beveled portal walls (left cheek, sloped anti-jam roof, right flush bevel)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < vault.housingWalls.length; i += 1) {
    const w = vault.housingWalls[i]!;
    // Base dark bevel
    ctx.lineWidth = 7.5;
    ctx.strokeStyle = pal.frameDark;
    ctx.beginPath();
    ctx.moveTo(w.ax, w.ay);
    ctx.lineTo(w.bx, w.by);
    ctx.stroke();
    // Main metallic / stone body
    ctx.lineWidth = 5;
    ctx.strokeStyle = pal.frameBase;
    ctx.beginPath();
    ctx.moveTo(w.ax, w.ay);
    ctx.lineTo(w.bx, w.by);
    ctx.stroke();
    // Upper-left 35 deg specular highlight ridge
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = pal.frameHi;
    ctx.beginPath();
    ctx.moveTo(w.ax - 0.8, w.ay - 1);
    ctx.lineTo(w.bx - 0.8, w.by - 1);
    ctx.stroke();
  }

  // Corner brass/steel rivets at portal cheek vertices
  const rivets = [poly[0]!, poly[1]!, poly[4]!];
  for (let i = 0; i < rivets.length; i += 1) {
    const r = rivets[i]!;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = pal.frameBase;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r.x - 0.8, r.y - 0.8, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = pal.frameHi;
    ctx.fill();
  }

  // 6. Right-flank 2-slot metallic storage tube housing
  drawStorageTubeShell(ctx, vault, pal);

  ctx.restore();
}

function drawChromeStoredBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  accent: string,
): void {
  ctx.save();
  // Drop shadow inside tube
  ctx.beginPath();
  ctx.arc(x + 1.2, y + 1.8, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.fill();

  // Metallic chrome sphere gradient (upper-left 35 deg light)
  const grad = ctx.createRadialGradient(
    x - radius * 0.34,
    y - radius * 0.34,
    radius * 0.12,
    x,
    y,
    radius,
  );
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.32, '#dce7f5');
  grad.addColorStop(0.7, '#7c8ca3');
  grad.addColorStop(1, '#313a4a');
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle themed rim reflection
  ctx.lineWidth = 1;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.6;
  ctx.stroke();

  // Crisp upper-left specular glint
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.arc(x - radius * 0.32, y - radius * 0.34, radius * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the dynamic 3D Drop Targets, sliding inner iron gate, glowing scoop pit,
 * embedded guide LEDs + chasing LOCK arrows, and live chrome steel balls in the 2-slot tube.
 * Strictly zero ctx.shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderLockVaultDynamic(
  ctx: CanvasRenderingContext2D,
  vault: LockVaultDef,
  state: VaultState,
  elapsedSeconds: number,
  tableNumber: TableNumber,
  glowCache: OffscreenGlowCache,
): void {
  const pal = getVaultPalette(tableNumber);

  ctx.save();

  // 1. Embedded playfield guide LEDs (3 pips in front of targets) & chasing LOCK chevrons
  for (let i = 0; i < 3; i += 1) {
    const led = vault.guideLights[i]!;
    const isDown = !state.targetsUp[i];
    const pulse = isDown ? 0.92 : 0.42 + 0.32 * Math.sin(elapsedSeconds * 5 + i * 0.9);
    ctx.beginPath();
    ctx.arc(led.x, led.y, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#18141f';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(led.x, led.y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = isDown ? pal.accent : '#ffbe55';
    ctx.globalAlpha = pulse;
    ctx.fill();
    ctx.globalAlpha = 1;

    if (isDown) {
      const sprite = glowCache.getGlowSprite(pal.accent, 11, 0.55);
      if (sprite) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.45;
        ctx.drawImage(sprite as CanvasImageSource, led.x - 11, led.y - 11, 22, 22);
        ctx.restore();
      }
    }
  }

  // Chasing LOCK chevrons when gate is open (or pulsing faintly during multiball)
  const chevronAngle = Math.atan2(vault.inNormal.y, vault.inNormal.x) + Math.PI * 0.5;
  const activeStep = Math.floor(elapsedSeconds * 6) % 3;
  for (let i = 0; i < 3; i += 1) {
    const pos = vault.lockChevrons[i]!;
    const lit = state.gateOpen;
    const isChasePeak = lit && i === activeStep;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(chevronAngle);
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(6.5, 2.5);
    ctx.lineTo(3.2, 4.2);
    ctx.lineTo(0, 0.5);
    ctx.lineTo(-3.2, 4.2);
    ctx.lineTo(-6.5, 2.5);
    ctx.closePath();
    ctx.fillStyle = state.multiballActive
      ? '#ffbe55'
      : lit
        ? isChasePeak
          ? '#fff6cf'
          : pal.accent
        : 'rgba(255, 240, 210, 0.16)';
    ctx.globalAlpha = lit ? (isChasePeak ? 0.96 : 0.62) : 0.25;
    ctx.fill();
    ctx.restore();

    if (isChasePeak) {
      const glow = glowCache.getGlowSprite(state.multiballActive ? '#ffbe55' : pal.accent, 14, 0.5);
      if (glow) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.42;
        ctx.drawImage(glow as CanvasImageSource, pos.x - 14, pos.y - 14, 28, 28);
        ctx.restore();
      }
    }
  }

  // 2. Magnetic scoop pit beacon inside vault cavity
  const scoopGlowColor = state.multiballActive ? '#ffbe55' : pal.accent;
  const scoopPulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * (state.multiballActive ? 10 : 5.5));
  if (state.gateOpen || state.capturingBall) {
    const beacon = glowCache.getGlowSprite(scoopGlowColor, 26, 0.65);
    if (beacon) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = state.capturingBall ? 0.78 : 0.34 + scoopPulse * 0.24;
      ctx.drawImage(
        beacon as CanvasImageSource,
        vault.scoopPos.x - 26,
        vault.scoopPos.y - 26,
        52,
        52,
      );
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(vault.scoopPos.x, vault.scoopPos.y, 11 + scoopPulse * 2.5, 0, Math.PI * 2);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = scoopGlowColor;
    ctx.globalAlpha = 0.68;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 3. Sliding double-leaf inner iron gate (slides apart outward as gateOpenAnim 0 -> 1)
  const gateOpen = state.gateOpenAnim;
  if (gateOpen < 0.98) {
    const gx0 = vault.gateSegment.ax;
    const gy0 = vault.gateSegment.ay;
    const gx1 = vault.gateSegment.bx;
    const gy1 = vault.gateSegment.by;
    const gmx = (gx0 + gx1) * 0.5;
    const gmy = (gy0 + gy1) * 0.5;
    const fullLen = Math.hypot(gx1 - gx0, gy1 - gy0);
    const halfLen = fullLen * 0.5;
    const leafLen = halfLen * (1 - gateOpen * 0.88);
    const tx = vault.tangent.x;
    const ty = vault.tangent.y;

    ctx.save();
    ctx.lineCap = 'butt';
    // Left leaf (retracting toward bankLeft) & Right leaf (retracting toward bankRight)
    const leaves = [
      [gx0, gy0, gx0 + tx * leafLen, gy0 + ty * leafLen],
      [gx1 - tx * leafLen, gy1 - ty * leafLen, gx1, gy1],
    ] as const;

    for (let l = 0; l < leaves.length; l += 1) {
      const [ax, ay, bx, by] = leaves[l]!;
      // Dark steel bar backing
      ctx.lineWidth = 4.6;
      ctx.strokeStyle = '#1c1d26';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      // Main iron gate rail
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = state.gateHitFlash > 0.05 ? '#fff3cc' : pal.gateMetal;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      // Top-left metallic highlight
      ctx.lineWidth = 1;
      ctx.strokeStyle = pal.gateHi;
      ctx.beginPath();
      ctx.moveTo(ax - 0.5, ay - 0.8);
      ctx.lineTo(bx - 0.5, by - 0.8);
      ctx.stroke();
    }

    // Center lock clasp when fully closed
    if (gateOpen < 0.25) {
      ctx.beginPath();
      ctx.arc(gmx, gmy, 3.8 * (1 - gateOpen * 3), 0, Math.PI * 2);
      ctx.fillStyle = state.gateHitFlash > 0.05 ? '#fff8dd' : pal.frameHi;
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. 3D Drop Targets (smooth vertical drop into recessed floor tracks as targetDropAnim 1 -> 0)
  for (let i = 0; i < 3; i += 1) {
    const t = vault.dropTargets[i]!;
    const anim = state.targetDropAnim[i]!;
    const flash = state.targetHitFlash[i]!;
    if (anim <= 0.02) continue;

    const lift = anim * 6.5; // 3D extruded height above floor
    const halfL = t.length * 0.5;
    const thickness = 4.4 * (0.45 + 0.55 * anim);

    ctx.save();
    ctx.translate(t.cx, t.cy);
    ctx.rotate(vault.tiltRad);

    // Cast shadow down-right (upper-left 35 deg lighting)
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.38 * anim).toFixed(2)})`;
    ctx.beginPath();
    ctx.roundRect(-halfL + 1.8, -thickness * 0.5 + 2.4, t.length, thickness + lift * 0.32, 2);
    ctx.fill();

    // Vertical 3D front face (depth wall)
    ctx.fillStyle = pal.targetSide;
    ctx.beginPath();
    ctx.roundRect(-halfL, -thickness * 0.5 - lift * 0.55, t.length, thickness + lift * 0.55, 2);
    ctx.fill();

    // Lit beveled top cap (shifts up-left with lift height)
    ctx.fillStyle = flash > 0.05 ? '#ffffff' : pal.targetTop;
    ctx.beginPath();
    ctx.roundRect(-halfL, -thickness * 0.5 - lift * 0.65, t.length, thickness, 2);
    ctx.fill();

    // Crisp top-left specular bevel edge
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(-halfL + 1.5, -thickness * 0.5 - lift * 0.65 + 0.6);
    ctx.lineTo(halfL - 1.5, -thickness * 0.5 - lift * 0.65 + 0.6);
    ctx.stroke();

    // Center emblem pip on the target face
    ctx.beginPath();
    ctx.arc(0, -lift * 0.65, 2.0 * anim, 0, Math.PI * 2);
    ctx.fillStyle = pal.targetPip;
    ctx.fill();

    ctx.restore();
  }

  // 5. Physical chrome steel balls inside the 2-slot right-flank storage tube
  const cap = state.capturingBall;
  const visualLocked =
    cap && cap.mode === 'multiball_start' && cap.timer / Math.max(1e-4, cap.duration) < 0.35
      ? 2
      : state.lockedCount;
  for (let s = 0; s < 2; s += 1) {
    if (s < visualLocked) {
      const slot = vault.storageSlots[s]!;
      drawChromeStoredBall(ctx, slot.x, slot.y, 7.6, pal.accent);
    }
  }

  // Translucent acrylic glass tube highlight over the stored chrome balls
  const s0 = vault.storageSlots[0];
  const s1 = vault.storageSlots[1];
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.moveTo(s0.x - 5.2, s0.y - 8);
  ctx.lineTo(s0.x - 5.2, s1.y + 8);
  ctx.stroke();

  // Compact world-space LOCK counter label on top of storage tube
  ctx.font = 'bold 7.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = state.multiballActive ? '#ffbe55' : pal.frameHi;
  ctx.fillText(state.multiballActive ? 'MB' : `${state.lockedCount}/2`, s0.x, s0.y - 16.5);

  ctx.restore();
}

/**
 * Renders a concise screen-space Ball Saver pill during active Lock Vault 5s ball saver
 * so the player sees it clearly on both upper and lower decks.
 */
export function renderVaultBallSaverBadge(
  ctx: CanvasRenderingContext2D,
  vaultState: VaultState | null,
  tableWidth: number,
  elapsedSeconds: number,
): void {
  if (!vaultState || vaultState.ballSaverTimer <= 0) return;
  const secs = Math.ceil(vaultState.ballSaverTimer);
  const pulse = 0.84 + 0.16 * Math.sin(elapsedSeconds * 10);
  const w = 96;
  const h = 20;
  const x = (tableWidth - w) * 0.5;
  const y = 32;

  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = 'rgba(20, 38, 54, 0.88)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#6ec8ff';
  ctx.stroke();
  ctx.fillStyle = '#e8f9ff';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`🛡️ 护球 ${secs}s`, tableWidth * 0.5, y + h * 0.5 + 0.5);
  ctx.restore();
}
