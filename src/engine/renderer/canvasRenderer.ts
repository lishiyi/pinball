import { DECK_SPLIT_Y } from '../cameraController';
import type { RoomSimulation } from '../roomSimulation';
import {
  renderBall,
  renderCampHole,
  renderCaptureProjectile,
  renderCaptureRing,
  renderDropTarget,
  renderEnemy,
  renderFlipper,
  renderKickback,
  renderMushroomBumper,
  renderPlunger,
  renderRollover,
  renderSlingshot,
} from './entityRenderer';
import type { HudEffectsRenderer } from './hudEffectsRenderer';
import type { OffscreenGlowCache } from './offscreenCache';

/**
 * Renders the screen-space side mini deck bar (with top Skill Shot ★ pips,
 * viewport frame highlight, and live ball dots) without per-frame shadowBlur.
 */
function renderMiniDeckBar(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
  const { camera, world, rollovers, skillShotLaneIndex, skillShotReady } = sim;
  const barX = 2.5;
  const barW = 9;
  const barY = 48;
  const barH = 104;
  const worldH = camera.worldHeight;

  ctx.save();

  // Top 3 Skill Shot ★ lane pips directly above the mini bar (always visible even at bottom plunger)
  for (let i = 0; i < Math.min(3, rollovers.length); i += 1) {
    const pipX = barX + 1.5 + i * 3;
    const pipY = barY - 7;
    const isTarget = skillShotReady && i === skillShotLaneIndex;
    const isLit = rollovers[i]!.isLit();
    ctx.beginPath();
    ctx.arc(pipX, pipY, isTarget ? 2.1 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = isTarget ? '#ffbe55' : isLit ? '#5bd1a4' : 'rgba(255, 248, 236, 0.35)';
    ctx.fill();
  }

  // Mini bar shell (upper emerald tint / lower amber tint)
  ctx.fillStyle = 'rgba(20, 11, 28, 0.78)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 4);
  ctx.fill();

  const splitY = barY + (DECK_SPLIT_Y / worldH) * barH;
  ctx.fillStyle = 'rgba(91, 209, 164, 0.14)';
  ctx.fillRect(barX + 1, barY + 1, barW - 2, splitY - barY - 1);
  ctx.fillStyle = 'rgba(255, 190, 85, 0.12)';
  ctx.fillRect(barX + 1, splitY, barW - 2, barY + barH - splitY - 1);

  // Deck midline divider tick
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(barX + 1, splitY);
  ctx.lineTo(barX + barW - 1, splitY);
  ctx.stroke();

  // Active camera viewport highlight bracket
  const vpTop = barY + (camera.cameraY / worldH) * barH;
  const vpHeight = (camera.viewportHeight / worldH) * barH;
  ctx.strokeStyle = camera.activeDeck === 'upper' ? '#5bd1a4' : '#ffbe55';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(barX + 0.8, vpTop + 0.8, barW - 1.6, Math.max(4, vpHeight - 1.6));

  // Outer frame
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 4);
  ctx.stroke();

  // Live ball dot(s)
  for (let i = 0; i < world.balls.length; i += 1) {
    const b = world.balls[i]!;
    if (b.respawnTimer > 0) continue;
    const dotY = barY + Math.max(0.02, Math.min(0.98, b.y / worldH)) * barH;
    ctx.beginPath();
    ctx.arc(barX + barW * 0.5, dotY, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8ec';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(barX + barW * 0.5, dotY, 1.7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffbe55';
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Renders directional edge indicator arrows in Plan B continuous mode (or when upper targets are offscreen).
 */
function renderEdgeDirectionHints(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
  const { camera, enemies } = sim;
  if (camera.mode !== 'continuous') return;

  const vpTop = camera.cameraY;
  const vpBottom = camera.cameraY + camera.viewportHeight;
  let hasAliveAbove = false;
  let hasAliveBelow = false;
  for (let i = 0; i < enemies.length; i += 1) {
    const e = enemies[i]!;
    if (!e.alive) continue;
    if (e.y + e.radius < vpTop + 12) hasAliveAbove = true;
    if (e.y - e.radius > vpBottom - 12) hasAliveBelow = true;
  }

  ctx.save();
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (hasAliveAbove) {
    ctx.fillStyle = 'rgba(35, 21, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(128, 8, 104, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#5bd1a4';
    ctx.fillText('▲ 上层目标', 180, 17);
  }
  if (hasAliveBelow) {
    ctx.fillStyle = 'rgba(35, 21, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(128, camera.viewportHeight - 26, 104, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#ffbe55';
    ctx.fillText('▼ 下层目标', 180, camera.viewportHeight - 17);
  }

  ctx.restore();
}

/**
 * Renders one frame of the 360x1280 twin-deck pinball playfield through the active camera viewport
 * with zero per-frame shadowBlur or ctx.filter.
 */
export function renderPinballFrame(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  effects: HudEffectsRenderer,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
): void {
  const { layout, world, camera } = sim;
  const clampedDpr = Math.min(2, Math.max(1, dpr));
  const viewportH = camera.viewportHeight;
  const scaleX = (cssWidth * clampedDpr) / layout.width;
  const scaleY = (cssHeight * clampedDpr) / viewportH;

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  // --- WORLD-SPACE PASS (translated by -camera.cameraY) ---
  ctx.save();
  ctx.translate(0, -camera.cameraY);

  // 1. Twin-deck warm dungeon stone backdrop (upper grotto -> lower sanctuary)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, layout.worldHeight);
  bgGrad.addColorStop(0, '#3e294c');
  bgGrad.addColorStop(0.42, '#342446');
  bgGrad.addColorStop(0.52, '#2d1e3c');
  bgGrad.addColorStop(1, '#22142d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, layout.width, layout.worldHeight);

  // Subtle cozy stone grid pattern
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.032)';
  ctx.lineWidth = 1;
  for (let x = 24; x < layout.launchLane.dividerX; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, layout.worldHeight);
    ctx.stroke();
  }
  for (let y = 40; y < layout.worldHeight; y += 36) {
    ctx.beginPath();
    ctx.moveTo(layout.bounds.left, y);
    ctx.lineTo(layout.launchLane.dividerX, y);
    ctx.stroke();
  }

  // Twin-deck transition divider line at y = 640
  if (layout.isTwinDeck) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 190, 85, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(48, DECK_SPLIT_Y);
    ctx.lineTo(284, DECK_SPLIT_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 248, 236, 0.28)';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲ 上层秘境 · 漏球安全跌回下层 ▼', layout.playfieldCenterX, DECK_SPLIT_Y - 6);
    ctx.restore();

    // Left & right upward return rail shading + upward chevron hints
    ctx.fillStyle = 'rgba(91, 209, 164, 0.08)';
    ctx.fillRect(layout.bounds.left, 510, 31, 326);
    ctx.fillRect(287, 510, 31, 326);

    ctx.fillStyle = 'rgba(91, 209, 164, 0.42)';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    for (const cy of [580, 660, 740, 810]) {
      ctx.fillText('▲', 29.5, cy);
      ctx.fillText('▲', 302.5, cy);
    }

    // Lower deck floor center emblem (M2.5c Rank badge placeholder)
    ctx.save();
    ctx.translate(layout.playfieldCenterX, 945);
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 190, 85, 0.06)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 190, 85, 0.22)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 190, 85, 0.32)';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, -4);
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText('DECK 1', 0, 10);
    ctx.restore();
  }

  // Launch lane floor shading & upward chevrons
  ctx.fillStyle = 'rgba(18, 10, 26, 0.36)';
  ctx.fillRect(
    layout.launchLane.dividerX,
    layout.launchLane.gateTopY,
    layout.launchLane.rightX - layout.launchLane.dividerX,
    layout.launchLane.floorY - layout.launchLane.gateTopY,
  );

  if (world.ball.inLaunchLane && world.ball.respawnTimer <= 0) {
    ctx.fillStyle = 'rgba(255, 190, 85, 0.45)';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    for (let cy = 260; cy < layout.launchLane.restY - 60; cy += 150) {
      ctx.fillText('▲', layout.launchLane.centerX, cy);
    }
  }

  // Bottom bubble shield visual bar when active
  if (world.ball.bubbleShieldTimer > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(110, 200, 255, 0.78)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(layout.flippers.left.pivot.x + 12, layout.worldHeight - 10);
    ctx.lineTo(layout.flippers.right.pivot.x - 12, layout.worldHeight - 10);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Playfield outer arch, walls, divider posts, and one-way gates
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = '#ffbe55';
  ctx.lineWidth = 4;
  for (const wall of layout.walls) {
    if (wall.id.includes('drain-guard')) continue;
    ctx.beginPath();
    ctx.moveTo(wall.ax, wall.ay);
    ctx.lineTo(wall.bx, wall.by);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 248, 236, 0.42)';
  ctx.lineWidth = 1.4;
  for (const wall of layout.walls) {
    if (wall.id.includes('drain-guard')) continue;
    ctx.beginPath();
    ctx.moveTo(wall.ax, wall.ay);
    ctx.lineTo(wall.bx, wall.by);
    ctx.stroke();
  }

  // Rounded rubber post caps
  for (const cap of layout.postCaps) {
    ctx.beginPath();
    ctx.arc(cap.x, cap.y, cap.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8ec';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#462c49';
    ctx.stroke();
  }

  // Launch lane one-way exit gate
  ctx.strokeStyle = world.ball.inLaunchLane ? 'rgba(91, 209, 164, 0.55)' : '#ff7b6b';
  ctx.lineWidth = 2.5;
  ctx.setLineDash(world.ball.inLaunchLane ? [5, 5] : []);
  ctx.beginPath();
  ctx.moveTo(layout.oneWayGate.ax, layout.oneWayGate.ay);
  ctx.lineTo(layout.oneWayGate.bx, layout.oneWayGate.by);
  ctx.stroke();

  // Slanted upward return rail exit gates
  ctx.strokeStyle = 'rgba(91, 209, 164, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([4, 4]);
  for (const g of layout.returnRailGates) {
    ctx.beginPath();
    ctx.moveTo(g.ax, g.ay);
    ctx.lineTo(g.bx, g.by);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // 3. Built-in mechanics (rollovers, bumpers, slingshots, kickbacks, targets, camp hole, capture ring)
  for (let i = 0; i < sim.rollovers.length; i += 1) {
    const vis = sim.rollovers[i]!.getVisualState();
    const highlightSkillShot = sim.skillShotReady && i === sim.skillShotLaneIndex;
    renderRollover(
      ctx,
      highlightSkillShot ? { ...vis, lit: true, pulse: Math.max(vis.pulse, 0.45) } : vis,
      glowCache,
    );
  }
  for (const mech of sim.mechanics) {
    const vis = mech.getVisualState();
    if (vis.type === 'bumper') {
      renderMushroomBumper(ctx, vis, glowCache);
    } else if (vis.type === 'slingshot') {
      renderSlingshot(ctx, vis, glowCache);
    } else if (vis.type === 'kickback') {
      renderKickback(ctx, vis, glowCache);
    } else if (vis.type === 'target') {
      renderDropTarget(ctx, vis, glowCache);
    }
  }
  if (layout.campHole) {
    renderCampHole(
      ctx,
      layout.campHole.x,
      layout.campHole.y,
      layout.campHole.radius,
      world.balls.some((b) => b.campHoldTimer > 0),
      sim.elapsedSeconds,
      glowCache,
    );
  }
  renderCaptureRing(
    ctx,
    sim.captureRing,
    sim.lockedCaptureTargetId !== null,
    sim.elapsedSeconds,
    glowCache,
  );

  // 4. Dungeon enemies
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    renderEnemy(
      ctx,
      enemy,
      i === sim.activeEnemyIndex,
      enemy.id === sim.lockedCaptureTargetId,
      sim.elapsedSeconds,
      glowCache,
    );
  }

  // 4b. Flying heart capture ball
  renderCaptureProjectile(ctx, sim.captureProjectile, glowCache);

  // 5. Plunger & Lower + Upper Flippers
  renderPlunger(ctx, layout.launchLane, world.plunger, world.ball.atPlungerRest);
  renderFlipper(ctx, world.flippers.left);
  renderFlipper(ctx, world.flippers.right);
  if (world.flippers.upperLeft) renderFlipper(ctx, world.flippers.upperLeft);
  if (world.flippers.upperRight) renderFlipper(ctx, world.flippers.upperRight);

  // 6. Pinball(s)
  for (let i = 0; i < world.balls.length; i += 1) {
    renderBall(ctx, world.balls[i]!, i === 0 ? sim.ballTrail : [], glowCache, sim.leaderColor);
  }

  // 7. World-space particles, floating damage text & debug wireframe
  effects.render(ctx, sim);

  ctx.restore(); // End world-space camera translation

  // --- SCREEN-SPACE OVERLAY PASS ---
  if (layout.isTwinDeck) {
    renderMiniDeckBar(ctx, sim);
    renderEdgeDirectionHints(ctx, sim);
  }

  ctx.restore();
}
