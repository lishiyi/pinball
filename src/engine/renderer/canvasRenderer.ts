import type { RoomSimulation } from '../roomSimulation';
import {
  renderBall,
  renderCaptureProjectile,
  renderCaptureRing,
  renderEnemy,
  renderFlipper,
  renderMushroomBumper,
  renderPlunger,
  renderRollover,
  renderSlingshot,
} from './entityRenderer';
import type { HudEffectsRenderer } from './hudEffectsRenderer';
import type { OffscreenGlowCache } from './offscreenCache';

/**
 * Renders one frame of the pinball playfield at logical 360 x tableHeight coordinates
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
  const { layout, world } = sim;
  const clampedDpr = Math.min(2, Math.max(1, dpr));
  const scaleX = (cssWidth * clampedDpr) / layout.width;
  const scaleY = (cssHeight * clampedDpr) / layout.height;

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  // 1. Warm dungeon stone playfield backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, layout.height);
  bgGrad.addColorStop(0, '#3e294c');
  bgGrad.addColorStop(0.55, '#332140');
  bgGrad.addColorStop(1, '#24162f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, layout.width, layout.height);

  // Subtle cozy stone grid pattern
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.035)';
  ctx.lineWidth = 1;
  for (let x = 24; x < layout.launchLane.dividerX; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, layout.height);
    ctx.stroke();
  }
  for (let y = 40; y < layout.height; y += 36) {
    ctx.beginPath();
    ctx.moveTo(layout.bounds.left, y);
    ctx.lineTo(layout.launchLane.dividerX, y);
    ctx.stroke();
  }

  // Launch lane floor shading
  ctx.fillStyle = 'rgba(18, 10, 26, 0.35)';
  ctx.fillRect(
    layout.launchLane.dividerX,
    layout.launchLane.gateTopY,
    layout.launchLane.rightX - layout.launchLane.dividerX,
    layout.launchLane.floorY - layout.launchLane.gateTopY,
  );

  // Subtle launch lane chevron hint when ball is ready to launch
  if (world.ball.inLaunchLane && world.ball.respawnTimer <= 0) {
    ctx.fillStyle = 'rgba(255, 190, 85, 0.45)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲', layout.launchLane.centerX, layout.height * 0.48);
    ctx.fillText('▲', layout.launchLane.centerX, layout.height * 0.54);
  }

  // Bottom bubble shield visual bar when active
  if (world.ball.bubbleShieldTimer > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(110, 200, 255, 0.75)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(layout.flippers.left.pivot.x + 12, layout.height - 10);
    ctx.lineTo(layout.flippers.right.pivot.x - 12, layout.height - 10);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Playfield outer arch, walls, inlanes, and one-way gate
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

  ctx.strokeStyle = world.ball.inLaunchLane ? 'rgba(91, 209, 164, 0.5)' : '#ff7b6b';
  ctx.lineWidth = 2.5;
  ctx.setLineDash(world.ball.inLaunchLane ? [5, 5] : []);
  ctx.beginPath();
  ctx.moveTo(layout.oneWayGate.ax, layout.oneWayGate.ay);
  ctx.lineTo(layout.oneWayGate.bx, layout.oneWayGate.by);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 3. Built-in mechanics (rollovers, bumpers, slingshots, capture ring)
  for (const mech of sim.mechanics) {
    const vis = mech.getVisualState();
    if (vis.type === 'rollover') {
      renderRollover(ctx, vis, glowCache);
    } else if (vis.type === 'bumper') {
      renderMushroomBumper(ctx, vis, glowCache);
    } else if (vis.type === 'slingshot') {
      renderSlingshot(ctx, vis, glowCache);
    }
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

  // 5. Plunger & Flippers
  renderPlunger(ctx, layout.launchLane, world.plunger, world.ball.inLaunchLane);
  renderFlipper(ctx, world.flippers.left);
  renderFlipper(ctx, world.flippers.right);

  // 6. Main Pinball (tinted by squad leader element)
  renderBall(ctx, world.ball, sim.ballTrail, glowCache, sim.leaderColor);

  // 7. Particles, floating damage text & optional debug wireframe
  effects.render(ctx, sim);

  ctx.restore();
}
