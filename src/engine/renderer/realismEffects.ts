import type { TableNumber } from '../../data/biomes';
import { DECK_SPLIT_Y } from '../cameraController';
import type { SegmentCollider } from '../mechanics/types';
import type { RoomSimulation } from '../tableSimulation';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import {
  drawMetalRivet,
  getTableArtTheme,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
} from './playfieldInserts';

const MAX_GI_LIGHTS = 28;
const INCANDESCENT_DECAY_TAU = 0.095; // ~100ms thermal filament falloff

export interface BallAmbientSample {
  color: string | null;
  strength: number;
}

/**
 * Lightweight zero-allocation per-room realism state:
 * - Incandescent lamp glow smoothing (`Map<string, number>`, ~100ms falloff)
 * - Fixed-capacity GI light emitter buffer for real-time chrome ball reflections
 * - Pure-visual damped spring swing state for one-way wire gates (zero physics impact)
 */
export class TableRealismState {
  private readonly lampGlow = new Map<string, number>();
  private readonly lightX = new Float32Array(MAX_GI_LIGHTS);
  private readonly lightY = new Float32Array(MAX_GI_LIGHTS);
  private readonly lightRadius = new Float32Array(MAX_GI_LIGHTS);
  private readonly lightIntensity = new Float32Array(MAX_GI_LIGHTS);
  private readonly lightColors: string[] = new Array<string>(MAX_GI_LIGHTS).fill('#fff8ec');
  private lightCount = 0;

  private lastElapsed = -1;
  private dt = 0.016;
  private prewarmedTable: TableNumber | 0 = 0;

  private launchGateAngle = 0;
  private launchGateVel = 0;
  private readonly returnGateAngles = new Float64Array(2);
  private readonly returnGateVels = new Float64Array(2);

  private readonly ambientScratch: BallAmbientSample = { color: null, strength: 0 };

  beginFrame(sim: RoomSimulation, glowCache: OffscreenGlowCache): void {
    const now = sim.elapsedSeconds;
    if (this.lastElapsed < 0 || now < this.lastElapsed - 0.001) {
      this.lampGlow.clear();
      this.launchGateAngle = 0;
      this.launchGateVel = 0;
      this.returnGateAngles[0] = 0;
      this.returnGateAngles[1] = 0;
      this.returnGateVels[0] = 0;
      this.returnGateVels[1] = 0;
      this.dt = 0.016;
    } else {
      this.dt = Math.max(0, Math.min(0.05, now - this.lastElapsed));
    }
    this.lastElapsed = now;
    this.lightCount = 0;

    if (this.prewarmedTable !== sim.tableNumber) {
      const theme = getTableArtTheme(sim.tableNumber);
      glowCache.prewarmSoftGlows([theme.accent, theme.secondary, '#fff8ec', '#ff4d4d']);
      this.prewarmedTable = sim.tableNumber;
    }

    this.updateGateSprings(sim);
  }

  /**
   * Samples smoothed incandescent filament brightness for a lamp/insert/bumper/target.
   * Rising edges respond crisply; falling edges decay smoothly over ~100ms.
   */
  sampleIncandescent(id: string, target: number): number {
    const clampedTarget = target < 0 ? 0 : Math.min(target, 1);
    const prev = this.lampGlow.get(id) ?? 0;

    let next: number;
    if (clampedTarget >= prev) {
      next = clampedTarget;
    } else if (this.dt <= 0) {
      next = prev;
    } else {
      const decay = Math.exp(-this.dt / INCANDESCENT_DECAY_TAU);
      next = clampedTarget + (prev - clampedTarget) * decay;
      if (next < 0.008 && clampedTarget === 0) {
        next = 0;
      }
    }

    if (next > 0) {
      this.lampGlow.set(id, next);
    } else if (prev > 0) {
      this.lampGlow.delete(id);
    }
    return next;
  }

  /**
   * Draws soft additive GI light bleed onto the playfield/adjacent rails and registers
   * the emitter for dynamic chrome ball reflections (zero per-frame allocations).
   */
  emitGiLightBleed(
    ctx: CanvasRenderingContext2D,
    glowCache: OffscreenGlowCache,
    x: number,
    y: number,
    color: string,
    bleedRadius: number,
    alpha: number,
    reflectionRange = bleedRadius * 1.45,
  ): void {
    if (alpha <= 0.02) return;
    const clampedAlpha = Math.min(alpha, 0.28);
    drawAdditiveGlow(ctx, glowCache, x, y, color, bleedRadius, clampedAlpha);
    this.registerLight(x, y, color, reflectionRange, clampedAlpha / 0.28);
  }

  registerLight(x: number, y: number, color: string, radius: number, intensity: number): void {
    if (this.lightCount >= MAX_GI_LIGHTS || intensity <= 0.02) return;
    const idx = this.lightCount;
    this.lightX[idx] = x;
    this.lightY[idx] = y;
    this.lightRadius[idx] = radius;
    this.lightIntensity[idx] = intensity;
    this.lightColors[idx] = color;
    this.lightCount = idx + 1;
  }

  /**
   * Queries the strongest active GI emitter influencing a ball's position.
   * Returns a shared scratch object (read immediately before next call).
   */
  sampleBallAmbientLight(ballX: number, ballY: number): BallAmbientSample {
    let bestWeight = 0;
    let bestColor: string | null = null;

    for (let i = 0; i < this.lightCount; i += 1) {
      const dx = ballX - this.lightX[i]!;
      const dy = ballY - this.lightY[i]!;
      const range = this.lightRadius[i]!;
      const distSq = dx * dx + dy * dy;
      if (distSq >= range * range) continue;
      const falloff = 1 - Math.sqrt(distSq) / range;
      const weight = falloff * falloff * this.lightIntensity[i]!;
      if (weight > bestWeight) {
        bestWeight = weight;
        bestColor = this.lightColors[i]!;
      }
    }

    this.ambientScratch.color = bestColor;
    this.ambientScratch.strength = Math.min(bestWeight, 1);
    return this.ambientScratch;
  }

  getLaunchGateAngle(): number {
    return this.launchGateAngle;
  }

  getReturnGateAngle(index: number): number {
    return index >= 0 && index < this.returnGateAngles.length ? this.returnGateAngles[index]! : 0;
  }

  getActiveLampCount(): number {
    return this.lampGlow.size;
  }

  private updateGateSprings(sim: RoomSimulation): void {
    const dt = this.dt;
    if (dt <= 0) return;

    const gate = sim.layout.oneWayGate;
    const gateMinY = Math.min(gate.ay, gate.by) - 10;
    const gateMaxY = Math.max(gate.ay, gate.by) + 10;
    const gateX = gate.ax;

    // Detect ball emerging out of launch lane across top one-way exit (pure visual trigger)
    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (b.respawnTimer > 0) continue;
      if (
        b.x >= gateX - 20 &&
        b.x <= gateX + 18 &&
        b.y >= gateMinY &&
        b.y <= gateMaxY &&
        (b.vx < -25 || b.vy < -60)
      ) {
        this.launchGateVel = Math.min(this.launchGateVel, -15.5);
      }
    }

    // Damped torsional spring return for launch one-way wire gate
    const stiffness = 135;
    const damping = 10.5;
    const acc = -stiffness * this.launchGateAngle - damping * this.launchGateVel;
    this.launchGateVel += acc * dt;
    this.launchGateAngle += this.launchGateVel * dt;
    if (this.launchGateAngle < -0.95) {
      this.launchGateAngle = -0.95;
      if (this.launchGateVel < 0) this.launchGateVel *= -0.25;
    } else if (this.launchGateAngle > 0.14) {
      this.launchGateAngle = 0.14;
      if (this.launchGateVel > 0) this.launchGateVel *= -0.35;
    }
    if (Math.abs(this.launchGateAngle) < 0.002 && Math.abs(this.launchGateVel) < 0.02) {
      this.launchGateAngle = 0;
      this.launchGateVel = 0;
    }

    // Return rail top exit one-way wire gates
    const returnGates = sim.layout.returnRailGates;
    for (let g = 0; g < Math.min(2, returnGates.length); g += 1) {
      const rg = returnGates[g]!;
      const gx = (rg.ax + rg.bx) * 0.5;
      const gy = (rg.ay + rg.by) * 0.5;
      for (let i = 0; i < sim.world.balls.length; i += 1) {
        const b = sim.world.balls[i]!;
        if (b.respawnTimer > 0) continue;
        if (Math.abs(b.x - gx) <= 20 && Math.abs(b.y - gy) <= 18 && b.vy < -50) {
          this.returnGateVels[g] = Math.min(this.returnGateVels[g]!, -13);
        }
      }
      const ang = this.returnGateAngles[g]!;
      const vel = this.returnGateVels[g]!;
      const rAcc = -140 * ang - 11 * vel;
      let nextVel = vel + rAcc * dt;
      let nextAng = ang + nextVel * dt;
      if (nextAng < -0.78) {
        nextAng = -0.78;
        if (nextVel < 0) nextVel *= -0.2;
      } else if (nextAng > 0.12) {
        nextAng = 0.12;
        if (nextVel > 0) nextVel *= -0.3;
      }
      if (Math.abs(nextAng) < 0.002 && Math.abs(nextVel) < 0.02) {
        nextAng = 0;
        nextVel = 0;
      }
      this.returnGateAngles[g] = nextAng;
      this.returnGateVels[g] = nextVel;
    }
  }
}

/**
 * Draws a hinged spring-wire one-way gate with an optional visual deflection angle
 * (pivoting cleanly from endpoint A without affecting any physics colliders).
 */
export function renderAnimatedOneWayWireGate(
  ctx: CanvasRenderingContext2D,
  gate: SegmentCollider,
  isOpenStyle: boolean,
  accentColor: string,
  tableNumber: TableNumber,
  swingAngle = 0,
): void {
  const theme = getTableArtTheme(tableNumber);
  const dx = gate.bx - gate.ax;
  const dy = gate.by - gate.ay;
  const cos = Math.cos(swingAngle);
  const sin = Math.sin(swingAngle);
  const tipX = gate.ax + dx * cos - dy * sin;
  const tipY = gate.ay + dx * sin + dy * cos;
  const mx = (gate.ax + tipX) * 0.5;
  const my = (gate.ay + tipY) * 0.5;

  ctx.save();
  ctx.lineCap = 'round';

  // Elevated contact shadow shifts slightly as gate swings upward
  const liftOffset = Math.abs(swingAngle) * 3.5;
  ctx.beginPath();
  ctx.moveTo(gate.ax + SHADOW_OFFSET_X * 0.7, gate.ay + SHADOW_OFFSET_Y * 0.7);
  ctx.lineTo(tipX + SHADOW_OFFSET_X * 0.7 + liftOffset, tipY + SHADOW_OFFSET_Y * 0.7 + liftOffset);
  ctx.lineWidth = 4.4;
  ctx.strokeStyle = SHADOW_COLOR;
  ctx.stroke();

  // Dark metallic wire casing
  ctx.beginPath();
  ctx.moveTo(gate.ax, gate.ay);
  ctx.lineTo(tipX, tipY);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#140f1e';
  ctx.stroke();

  // Brushed chrome/accent hinged wire flap
  ctx.beginPath();
  ctx.moveTo(gate.ax, gate.ay);
  ctx.lineTo(tipX, tipY);
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = isOpenStyle ? accentColor : '#ff7b6b';
  ctx.stroke();

  // Crisp steel specular highlight along wire rod
  ctx.beginPath();
  ctx.moveTo(gate.ax - 0.55, gate.ay - 0.55);
  ctx.lineTo(tipX - 0.55, tipY - 0.55);
  ctx.lineWidth = 0.85;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.stroke();

  // Mini coiled spring sleeve near hinge pivot
  ctx.beginPath();
  ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = isOpenStyle ? hexToRgba(accentColor, 0.92) : '#ff7b6b';
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.stroke();

  // Fixed hinge mount bracket & pivot dome rivet at A, end stop stud at rest B
  drawMetalRivet(
    ctx,
    gate.ax,
    gate.ay,
    2.7,
    theme.metalLight,
    theme.metalDark,
    theme.metalHighlight,
    true,
  );
  drawMetalRivet(
    ctx,
    gate.bx,
    gate.by,
    1.85,
    theme.metalLight,
    theme.metalDark,
    theme.metalHighlight,
  );

  ctx.restore();
}

/**
 * Foreground Overpass Occlusion Layer — rendered AFTER pinballs & playfield effects,
 * BEFORE floating damage HUD text:
 * 1) Solid metallic twin-deck bridge cornice cap & soft leading overhang shadow at y ≈ 640
 *    (balls zip naturally underneath when crossing between upper & lower decks).
 * 2) Hinged spring-steel one-way wire gates (launch lane exit & return rail exits) with
 *    ball-triggered visual swing deflection.
 * 3) Overhead metallic wireform rail clamps spanning strictly left/right return rail widths
 *    (zero monster/flipper occlusion).
 */
export function renderOverpassLayer(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  realism: TableRealismState,
): void {
  const { layout, world } = sim;
  const theme = getTableArtTheme(sim.tableNumber);

  ctx.save();

  // 1. Twin-deck waist metallic bridge eaves top cap & overhang shadow (y ≈ DECK_SPLIT_Y = 640)
  if (layout.isTwinDeck) {
    const y = DECK_SPLIT_Y;
    const cx = layout.playfieldCenterX;
    const bridgeLeft = 78;
    const bridgeRight = 254;
    const bridgeW = bridgeRight - bridgeLeft;

    // Soft cast shadow dropped onto playfield/ball immediately beneath bridge cornice
    const shadowGrad = ctx.createLinearGradient(0, y + 1, 0, y + 13);
    shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    shadowGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.16)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(bridgeLeft, y + 1, bridgeW, 12);

    // Slim sculpted overhanging metallic bridge cornice cap (y - 4.5 .. y + 2.5)
    const capGrad = ctx.createLinearGradient(0, y - 5, 0, y + 3);
    capGrad.addColorStop(0, theme.metalHighlight);
    capGrad.addColorStop(0.32, theme.metalLight);
    capGrad.addColorStop(0.75, theme.metalDark);
    capGrad.addColorStop(1, theme.metalShadow);

    ctx.beginPath();
    ctx.moveTo(bridgeLeft, y - 3.5);
    ctx.lineTo(bridgeRight, y - 3.5);
    ctx.lineTo(bridgeRight - 6, y + 2.2);
    ctx.lineTo(bridgeLeft + 6, y + 2.2);
    ctx.closePath();
    ctx.fillStyle = capGrad;
    ctx.fill();

    // Fine top-edge chrome catch-light & bottom beveled lip
    ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.72);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(bridgeLeft + 3, y - 2.9);
    ctx.lineTo(bridgeRight - 3, y - 2.9);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(10, 8, 16, 0.72)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(bridgeLeft + 6, y + 2.2);
    ctx.lineTo(bridgeRight - 6, y + 2.2);
    ctx.stroke();

    // Center raised bridge crest medallion + flank rivets
    ctx.fillStyle = theme.metalShadow;
    ctx.beginPath();
    ctx.moveTo(cx, y - 5.2);
    ctx.lineTo(cx + 8, y - 0.6);
    ctx.lineTo(cx, y + 3.6);
    ctx.lineTo(cx - 8, y - 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hexToRgba(theme.accent, 0.75);
    ctx.lineWidth = 1.0;
    ctx.stroke();

    drawMetalRivet(
      ctx,
      bridgeLeft + 10,
      y - 0.8,
      1.6,
      theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
    );
    drawMetalRivet(
      ctx,
      bridgeRight - 10,
      y - 0.8,
      1.6,
      theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
    );

    // 2. Left & right upward return rail overhead metallic wireform bridge clamps
    // Strictly limited to rail trough widths (left 14..45, right 287..318)
    const rails = [
      { leftX: layout.bounds.left, rightX: 45 },
      { leftX: 287, rightX: layout.launchLane.dividerX },
    ];
    const clampYs = [542, 656, 770];

    for (let r = 0; r < rails.length; r += 1) {
      const rail = rails[r]!;
      const rw = rail.rightX - rail.leftX;
      for (let c = 0; c < clampYs.length; c += 1) {
        const by = clampYs[c]!;
        // Soft shadow cast onto rail/ball passing underneath
        ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
        ctx.fillRect(rail.leftX + 1.5, by + 2.4, rw - 3, 4.2);

        // Overhead curved brushed-metal arch strap
        const strapGrad = ctx.createLinearGradient(0, by - 2.2, 0, by + 2.6);
        strapGrad.addColorStop(0, theme.metalHighlight);
        strapGrad.addColorStop(0.42, theme.metalLight);
        strapGrad.addColorStop(0.85, theme.metalDark);
        strapGrad.addColorStop(1, theme.metalShadow);
        ctx.fillStyle = strapGrad;
        ctx.beginPath();
        ctx.roundRect(rail.leftX + 1.5, by - 2.2, rw - 3, 4.6, 1.5);
        ctx.fill();

        // Top specular glint
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(rail.leftX + 4, by - 1.3);
        ctx.lineTo(rail.rightX - 4, by - 1.3);
        ctx.stroke();

        // End clamp mounting screws
        drawMetalRivet(
          ctx,
          rail.leftX + 4.4,
          by + 0.1,
          1.45,
          theme.metalLight,
          theme.metalDark,
          theme.metalHighlight,
        );
        drawMetalRivet(
          ctx,
          rail.rightX - 4.4,
          by + 0.1,
          1.45,
          theme.metalLight,
          theme.metalDark,
          theme.metalHighlight,
        );
      }
    }
  }

  // 3. Foreground animated spring-steel one-way wire gates (launch exit & return rail exits)
  renderAnimatedOneWayWireGate(
    ctx,
    layout.oneWayGate,
    world.ball.inLaunchLane,
    '#5bd1a4',
    sim.tableNumber,
    realism.getLaunchGateAngle(),
  );
  for (let i = 0; i < layout.returnRailGates.length; i += 1) {
    renderAnimatedOneWayWireGate(
      ctx,
      layout.returnRailGates[i]!,
      true,
      theme.accent,
      sim.tableNumber,
      realism.getReturnGateAngle(i),
    );
  }

  ctx.restore();
}

/**
 * Restrained Parallax Playfield Glass Glare Layer — rendered in screen-space
 * ABOVE the foreground overpass layer and BELOW UI HUD & floating text.
 * - Ultra-subtle 4-corner glass retainer bevel darkening
 * - Two broad diagonal overhead light reflections (alpha 0.025 - 0.042) shifted
 *   smoothly with `camera.cameraY * 0.15` for physical depth under glass.
 */
export function renderPlayfieldGlassGlare(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
): void {
  const w = sim.layout.width;
  const h = sim.camera.viewportHeight;
  const parallaxY = -(sim.camera.cameraY * 0.15);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();

  // 1. Subtle 4-corner glass retainer frame shadow (kept to extreme corners only)
  const cornerR = 54;
  const corners = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ] as const;
  for (let i = 0; i < corners.length; i += 1) {
    const cx = corners[i]![0];
    const cy = corners[i]![1];
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, cornerR);
    g.addColorStop(0, 'rgba(6, 4, 12, 0.24)');
    g.addColorStop(0.55, 'rgba(6, 4, 12, 0.07)');
    g.addColorStop(1, 'rgba(6, 4, 12, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx === 0 ? 0 : w - cornerR, cy === 0 ? 0 : h - cornerR, cornerR, cornerR);
  }

  // 2. Broad diagonal overhead softbox glass reflection band #1 (alpha max 0.04)
  ctx.save();
  ctx.translate(0, parallaxY);

  const band1Grad = ctx.createLinearGradient(0, 40, w, 340);
  band1Grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  band1Grad.addColorStop(0.32, 'rgba(244, 249, 255, 0.036)');
  band1Grad.addColorStop(0.52, 'rgba(255, 255, 255, 0.042)');
  band1Grad.addColorStop(0.72, 'rgba(244, 249, 255, 0.022)');
  band1Grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = band1Grad;
  ctx.beginPath();
  ctx.moveTo(-20, 175);
  ctx.lineTo(w + 20, -15);
  ctx.lineTo(w + 20, 115);
  ctx.lineTo(-20, 305);
  ctx.closePath();
  ctx.fill();

  // Secondary faint reflection band lower down the glass (alpha max 0.028)
  const band2Grad = ctx.createLinearGradient(0, 360, w, 660);
  band2Grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  band2Grad.addColorStop(0.45, 'rgba(240, 248, 255, 0.028)');
  band2Grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = band2Grad;
  ctx.beginPath();
  ctx.moveTo(-20, 505);
  ctx.lineTo(w + 20, 315);
  ctx.lineTo(w + 20, 395);
  ctx.lineTo(-20, 585);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // 3. Whisper-thin top/left glass retainer edge catch-light
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  ctx.restore();
}
