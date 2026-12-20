import { getExpeditionTable } from '../../data/biomes';
import { DECK_SPLIT_Y } from '../cameraController';
import { getRankProgressFraction } from '../rankSystem';
import type { RoomSimulation } from '../tableSimulation';
import {
  renderBall,
  renderCampHole,
  renderCaptureProjectile,
  renderCaptureRing,
  renderComboShotInserts,
  renderDropTarget,
  renderEchoBumper,
  renderEnemy,
  renderFlipper,
  renderGuardPost,
  renderKickback,
  renderMushroomBumper,
  renderMyceliumBeam,
  renderMyceliumRing,
  renderPickupMote,
  renderPlunger,
  renderPrismReflector,
  renderRankFloorEmblem,
  renderRollover,
  renderRuneGate,
  renderSlingshot,
  renderSpinner,
  renderStarWheel,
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

  // Active charging enemy indicator dot on the mini deck bar
  const activeEnemy = sim.enemies[sim.activeEnemyIndex];
  if (activeEnemy?.alive && !activeEnemy.broken && activeEnemy.chargeProgress > 0.05) {
    const enemyDotY = barY + Math.max(0.03, Math.min(0.97, activeEnemy.y / worldH)) * barH;
    const isDanger = activeEnemy.chargeProgress >= 0.7;
    const pulseR = isDanger ? 2.8 + Math.sin(sim.elapsedSeconds * 16) * 0.8 : 2.1;
    ctx.beginPath();
    ctx.arc(barX + barW * 0.5, enemyDotY, pulseR, 0, Math.PI * 2);
    ctx.fillStyle = isDanger ? '#ff5454' : '#ffbe55';
    ctx.fill();
  }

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
 * Renders cross-deck blindspot charge warning banners (Stage 1/2/3 required)
 * and Plan B directional hints when targets are outside the active camera viewport.
 */
function renderCrossDeckWarnings(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
  const { camera, enemies, elapsedSeconds } = sim;
  const vpTop = camera.cameraY;
  const vpBottom = camera.cameraY + camera.viewportHeight;

  const activeEnemy = enemies[sim.activeEnemyIndex];
  const isCharging = Boolean(activeEnemy?.alive && !activeEnemy.broken);
  const enemyAbove = Boolean(
    isCharging && activeEnemy && activeEnemy.y + activeEnemy.radius < vpTop + 6,
  );
  const enemyBelow = Boolean(
    isCharging && activeEnemy && activeEnemy.y - activeEnemy.radius > vpBottom - 6,
  );

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if ((enemyAbove || enemyBelow) && activeEnemy) {
    const isDanger = activeEnemy.chargeProgress >= 0.7;
    const pulse = isDanger ? 0.82 + Math.sin(elapsedSeconds * 16) * 0.18 : 0.9;
    const bannerW = isDanger ? 266 : 168;
    const bannerH = 22;
    const bannerX = (sim.layout.width - bannerW) / 2;
    const bannerY = enemyAbove ? 8 : camera.viewportHeight - 30;

    ctx.globalAlpha = pulse;
    ctx.fillStyle = isDanger ? 'rgba(186, 36, 48, 0.92)' : 'rgba(35, 21, 42, 0.86)';
    ctx.beginPath();
    ctx.roundRect(bannerX, bannerY, bannerW, bannerH, 11);
    ctx.fill();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isDanger ? '#ffbe55' : 'rgba(255, 190, 85, 0.7)';
    ctx.stroke();

    // Mini charge fill strip along bottom edge of badge
    const barPad = 10;
    const barW = bannerW - barPad * 2;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(bannerX + barPad, bannerY + bannerH - 4, barW, 2.5);
    ctx.fillStyle = isDanger ? '#ffbe55' : '#ff7b6b';
    ctx.fillRect(
      bannerX + barPad,
      bannerY + bannerH - 4,
      barW * Math.min(1, activeEnemy.chargeProgress),
      2.5,
    );

    ctx.fillStyle = '#fff8ec';
    ctx.font = 'bold 10px sans-serif';
    const label = enemyAbove
      ? isDanger
        ? '⬆️ 上层蓄力危险！射轨道电弧/放技能打断'
        : `⬆️ 上层蓄力中 ${Math.round(activeEnemy.chargeProgress * 100)}%`
      : isDanger
        ? '⬇️ 下层蓄力危险！落回下层/放技能打断'
        : `⬇️ 下层蓄力中 ${Math.round(activeEnemy.chargeProgress * 100)}%`;
    ctx.fillText(label, sim.layout.width / 2, bannerY + 9.5);
    ctx.restore();
    return;
  }

  // Fallback Plan B directional hints when no offscreen enemy is actively charging
  if (camera.mode === 'continuous') {
    let hasAliveAbove = false;
    let hasAliveBelow = false;
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i]!;
      if (!e.alive) continue;
      if (e.y + e.radius < vpTop + 12) hasAliveAbove = true;
      if (e.y - e.radius > vpBottom - 12) hasAliveBelow = true;
    }

    ctx.font = 'bold 10px sans-serif';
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
  }

  ctx.restore();
}

/**
 * Renders one frame of the 360x1280 twin-deck pinball playfield through the active camera viewport
 * with zero per-frame shadowBlur or ctx.filter.
 */
export type CreatureSpriteLookup = (creatureId: string) => CanvasImageSource | null;

export function renderPinballFrame(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  effects: HudEffectsRenderer,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  spriteLookup?: CreatureSpriteLookup,
): void {
  const { layout, world, camera } = sim;
  const tableCfg = getExpeditionTable(sim.tableNumber);
  const palette = tableCfg.palette;
  const clampedDpr = Math.min(2, Math.max(1, dpr));
  const viewportH = camera.viewportHeight;
  const scaleX = (cssWidth * clampedDpr) / layout.width;
  const scaleY = (cssHeight * clampedDpr) / viewportH;

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  // --- WORLD-SPACE PASS (translated by -camera.cameraY) ---
  ctx.save();
  ctx.translate(0, -camera.cameraY);

  // 1. Twin-deck themed dungeon stone backdrop (Table 1 Mushroom / Table 2 Crystal / Table 3 Starlight)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, layout.worldHeight);
  bgGrad.addColorStop(0, palette.bgTop);
  bgGrad.addColorStop(0.42, palette.bgUpperMid);
  bgGrad.addColorStop(0.52, palette.bgLowerMid);
  bgGrad.addColorStop(1, palette.bgBottom);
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

  // M4 Ambient themed offscreen glows & twinkles (fixed 6 sprites, zero shadowBlur)
  const ambientColor =
    sim.tableNumber === 2 ? '#6ec8ff' : sim.tableNumber === 3 ? '#cfa3ff' : '#5bd1a4';
  const ambientAccent =
    sim.tableNumber === 2 ? '#ff99c8' : sim.tableNumber === 3 ? '#ffbe55' : '#ffbe55';
  const ambientSpots = [
    { x: 64, y: 170, r: 44, phase: 0.2 },
    { x: 266, y: 215, r: 42, phase: 1.5 },
    { x: 164, y: 420, r: 48, phase: 2.7 },
    { x: 76, y: 800, r: 42, phase: 3.9 },
    { x: 256, y: 840, r: 44, phase: 5.1 },
    { x: 164, y: 1030, r: 46, phase: 0.9 },
  ];
  for (let i = 0; i < ambientSpots.length; i += 1) {
    const spot = ambientSpots[i]!;
    const pulse = 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * 1.9 + spot.phase);
    const glowSprite = glowCache.getGlowSprite(
      i % 2 === 0 ? ambientColor : ambientAccent,
      spot.r,
      0.55,
    );
    if (glowSprite) {
      ctx.save();
      ctx.globalAlpha = 0.1 + pulse * 0.1;
      ctx.drawImage(
        glowSprite as CanvasImageSource,
        spot.x - spot.r,
        spot.y - spot.r,
        spot.r * 2,
        spot.r * 2,
      );
      ctx.restore();
    }
    const sparkle = glowCache.getSparkleSprite(i % 2 === 0 ? ambientAccent : ambientColor, 8);
    if (sparkle && pulse > 0.35) {
      const sr = 5 + pulse * 4;
      ctx.save();
      ctx.globalAlpha = (pulse - 0.35) * 0.72;
      ctx.drawImage(
        sparkle as CanvasImageSource,
        spot.x + Math.sin(sim.elapsedSeconds + spot.phase) * 8 - sr,
        spot.y + Math.cos(sim.elapsedSeconds * 0.8 + spot.phase) * 6 - sr,
        sr * 2,
        sr * 2,
      );
      ctx.restore();
    }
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
    ctx.fillStyle = palette.railTint;
    ctx.fillRect(layout.bounds.left, 510, 31, 326);
    ctx.fillRect(287, 510, 31, 326);

    ctx.fillStyle = palette.railChevron;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    for (const cy of [580, 660, 740, 810]) {
      ctx.fillText('▲', 29.5, cy);
      ctx.fillText('▲', 302.5, cy);
    }

    // Space-Cadet-style lower-deck center Rank Star Emblem (open floor between slingshots)
    renderRankFloorEmblem(
      ctx,
      layout.playfieldCenterX,
      1130,
      sim.rankLevel,
      getRankProgressFraction(sim.rankLevel, sim.rankEnergy),
      sim.tableBondStacks,
      sim.elapsedSeconds,
      glowCache,
    );

    // Classic Cross-Shot Combo Insert floor chevrons (left-orbit, right-orbit, center-pad)
    renderComboShotInserts(ctx, sim.comboShotTarget, sim.elapsedSeconds, sim.tableNumber);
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

  // Bottom bubble shield visual bar when active on any ball
  if (world.balls.some((b) => b.bubbleShieldTimer > 0)) {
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

  ctx.strokeStyle = palette.wallStroke;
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

  // Rounded rubber post caps & rail-mouth deflectors
  for (const cap of layout.postCaps) {
    ctx.beginPath();
    ctx.arc(cap.x, cap.y, cap.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8ec';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#462c49';
    ctx.stroke();
    if (cap.radius >= 5) {
      ctx.beginPath();
      ctx.arc(cap.x, cap.y, cap.radius - 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#ffbe55';
      ctx.fill();
    }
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

  // 3. Built-in mechanics (rollovers, bumpers, slingshots, kickbacks, targets, mycelium ring, guard post, camp hole, capture ring)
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
      const guided = sim.upperTargetGuideSide !== null && vis.bank === sim.upperTargetGuideSide;
      renderDropTarget(ctx, vis, glowCache, guided, sim.elapsedSeconds, sim.tableNumber);
    } else if (vis.type === 'spinner') {
      renderSpinner(ctx, vis, glowCache, sim.tableNumber);
    } else if (vis.type === 'mycelium-ring') {
      renderMyceliumRing(ctx, vis, sim.elapsedSeconds, glowCache);
    } else if (vis.type === 'guard-post') {
      renderGuardPost(ctx, vis, glowCache, sim.tableNumber);
    } else if (vis.type === 'prism-reflector') {
      renderPrismReflector(ctx, vis, glowCache);
    } else if (vis.type === 'star-wheel') {
      renderStarWheel(ctx, vis, glowCache);
    } else if (vis.type === 'rune-gate') {
      renderRuneGate(ctx, vis, sim.elapsedSeconds, glowCache);
    }
  }
  if (layout.campHole) {
    renderCampHole(
      ctx,
      layout.campHole.x,
      layout.campHole.y,
      layout.campHole.radius,
      world.balls.some((b) => b.campHoldTimer > 0),
      sim.campHoleHealedThisStage,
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

  // 3b. Dynamic aftermath Pickup Motes & Echo Bumpers (spawned on enemy defeats / Boss HP milestones)
  for (let i = 0; i < sim.pickupMotes.length; i += 1) {
    renderPickupMote(ctx, sim.pickupMotes[i]!, sim.elapsedSeconds, glowCache, sim.tableNumber);
  }
  for (let i = 0; i < sim.echoBumpers.length; i += 1) {
    renderEchoBumper(ctx, sim.echoBumpers[i]!, sim.elapsedSeconds, glowCache, sim.tableNumber);
  }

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
      spriteLookup?.(enemy.creatureId),
    );
  }

  // 4b. Flying heart capture ball, mycelium beam & cross-shot / echo homing beams
  renderCaptureProjectile(ctx, sim.captureProjectile, glowCache);
  renderMyceliumBeam(ctx, sim.myceliumBeam, glowCache, sim.tableNumber);
  for (let i = 0; i < sim.homingBeams.length; i += 1) {
    renderMyceliumBeam(ctx, sim.homingBeams[i]!, glowCache, sim.tableNumber);
  }

  // 5. Plunger & Lower + Upper Flippers
  renderPlunger(ctx, layout.launchLane, world.plunger, world.ball.atPlungerRest);
  renderFlipper(ctx, world.flippers.left);
  renderFlipper(ctx, world.flippers.right);
  if (world.flippers.upperLeft) renderFlipper(ctx, world.flippers.upperLeft);
  if (world.flippers.upperRight) renderFlipper(ctx, world.flippers.upperRight);

  // 6. Pinball(s) with per-ball Rank-upgraded trails
  for (let i = 0; i < world.balls.length; i += 1) {
    const b = world.balls[i]!;
    const trail = sim.ballTrails.get(b.id) ?? (i === 0 ? sim.ballTrail : []);
    renderBall(ctx, b, trail, glowCache, sim.leaderColor, sim.rankLevel, sim.elapsedSeconds, i > 0);
  }

  // 7. World-space particles, floating damage text & debug wireframe
  effects.render(ctx, sim);

  ctx.restore(); // End world-space camera translation

  // --- SCREEN-SPACE OVERLAY PASS ---
  if (layout.isTwinDeck) {
    renderMiniDeckBar(ctx, sim);
    renderCrossDeckWarnings(ctx, sim);
  }
  effects.renderScreenOverlay(ctx, sim);

  ctx.restore();
}
