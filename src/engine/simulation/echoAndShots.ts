import { type ActiveDeck, DECK_SPLIT_Y } from '../cameraController';
import type { CircleCollider } from '../mechanics/types';
import { clamp } from '../vector';
import { applyEnemyDamage } from './combatSkills';
import {
  addCombo,
  addSquadEnergy,
  addTableRankEnergy,
  deckFromY,
  getDefaultArcStyle,
  spawnArcProjectile,
} from './coreHelpers';
import {
  ECHO_BUMPER_KICK_SPEED,
  ECHO_BUMPER_MAX_HITS,
  ECHO_BUMPER_MIN_CLEARANCE,
  ECHO_BUMPER_RADIUS,
  ECHO_BUMPER_TTL,
  MAX_ECHO_BUMPERS,
  MAX_PICKUP_MOTES,
  PICKUP_MOTE_SENSOR_RADIUS,
  PICKUP_MOTE_TTL,
  PICKUP_MOTE_VISUAL_RADIUS,
  removeEchoBumper,
  removePickupMote,
} from './dungeonObjects';
import {
  type ComboShotTargetKind,
  DANGER_CHARGE_THRESHOLD,
  DMG_TABLE,
  EMPTY_DECK_FALLBACK_ENERGY,
  type RoomSimulation,
  type SimEchoBumper,
  type SimEnemy,
  type SimPickupMote,
} from './types';

export function findPriorityAliveEnemy(
  sim: RoomSimulation,
  preferredDeck?: ActiveDeck,
): SimEnemy | undefined {
  const pool = preferredDeck
    ? sim.enemies.filter((e) => e.alive && e.deck === preferredDeck)
    : sim.enemies.filter((e) => e.alive);
  if (pool.length === 0) return undefined;
  const danger = pool.find((e) => !e.broken && e.chargeProgress >= DANGER_CHARGE_THRESHOLD);
  if (danger) return danger;
  const active = sim.enemies[sim.activeEnemyIndex];
  if (active?.alive && (!preferredDeck || active.deck === preferredDeck)) return active;
  const boss = pool.find((e) => e.isBoss);
  if (boss) return boss;
  return pool[0];
}

export function clampMotePosition(
  sim: RoomSimulation,
  x: number,
  y: number,
  deck: ActiveDeck,
): { x: number; y: number } {
  if (deck === 'upper') {
    const minX = sim.layout.bounds.left + 32; // 46 (clear of outer wall & upper targets)
    const maxX = sim.layout.launchLane.dividerX - 32; // 286 (clear of divider & launch lane)
    return {
      x: clamp(x, minX, maxX),
      y: clamp(y, 122, 476),
    };
  }
  const minX = sim.layout.bounds.left + 48; // 62 (clear of left return rail & lower targets)
  const maxX = sim.layout.launchLane.dividerX - 48; // 270 (clear of right return rail & launch lane)
  return {
    x: clamp(x, minX, maxX),
    y: clamp(y, 692, 1054),
  };
}

export function isEchoBumperPositionSafe(
  sim: RoomSimulation,
  px: number,
  py: number,
  deck: ActiveDeck,
): boolean {
  const wallMargin = ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE;
  const minX = sim.layout.bounds.left + wallMargin;
  const maxX = sim.layout.launchLane.dividerX - wallMargin;
  if (px < minX || px > maxX) return false;
  if (deck === 'upper') {
    if (py < sim.layout.bounds.top + wallMargin || py > DECK_SPLIT_Y - 110) return false;
  } else {
    const minLowerY = sim.singleScreen ? sim.layout.bounds.top + 60 : DECK_SPLIT_Y + 48;
    if (py < minLowerY || py > 1044) return false;
  }

  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (b.respawnTimer > 0 || b.inLaunchLane) continue;
    if (Math.hypot(b.x - px, b.y - py) < b.radius + ECHO_BUMPER_RADIUS + 4) {
      return false;
    }
  }

  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (
      enemy.alive &&
      Math.hypot(enemy.x - px, enemy.y - py) <
        enemy.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
    ) {
      return false;
    }
  }

  for (let i = 0; i < sim.echoBumpers.length; i += 1) {
    const echo = sim.echoBumpers[i]!;
    if (
      Math.hypot(echo.x - px, echo.y - py) <
      echo.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
    ) {
      return false;
    }
  }

  if (
    sim.dungeonChest &&
    Math.hypot(sim.dungeonChest.x - px, sim.dungeonChest.y - py) <
      sim.dungeonChest.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  for (let i = 0; i < sim.layout.bumpers.length; i += 1) {
    const bumper = sim.layout.bumpers[i]!;
    if (
      Math.hypot(bumper.x - px, bumper.y - py) <
      bumper.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
    ) {
      return false;
    }
  }

  if (
    sim.layout.upperBallista &&
    Math.hypot(sim.layout.upperBallista.pos.x - px, sim.layout.upperBallista.pos.y - py) <
      sim.layout.upperBallista.captureRadius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  if (
    sim.layout.upperSaucer &&
    Math.hypot(sim.layout.upperSaucer.pos.x - px, sim.layout.upperSaucer.pos.y - py) <
      sim.layout.upperSaucer.outerRadius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  if (
    sim.layout.starWheel &&
    Math.hypot(sim.layout.starWheel.x - px, sim.layout.starWheel.y - py) <
      sim.layout.starWheel.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  if (
    sim.layout.forgeAnvil &&
    Math.hypot(sim.layout.forgeAnvil.x - px, sim.layout.forgeAnvil.y - py) <
      sim.layout.forgeAnvil.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  return true;
}

export function findSafeEchoBumperPosition(
  sim: RoomSimulation,
  preferredX: number,
  preferredY: number,
): { x: number; y: number } | null {
  const deck = deckFromY(preferredY);
  if (isEchoBumperPositionSafe(sim, preferredX, preferredY, deck)) {
    return { x: preferredX, y: preferredY };
  }
  const radii = [34, 46, 60];
  for (let rIdx = 0; rIdx < radii.length; rIdx += 1) {
    const dist = radii[rIdx]!;
    for (let k = 0; k < 8; k += 1) {
      const angle = (k * Math.PI) / 4;
      const cx = preferredX + Math.cos(angle) * dist;
      const cy = preferredY + Math.sin(angle) * dist;
      if (isEchoBumperPositionSafe(sim, cx, cy, deck)) {
        return { x: cx, y: cy };
      }
    }
  }
  return null;
}

export function spawnEchoBumperWithMotes(
  sim: RoomSimulation,
  x: number,
  y: number,
  fromUlt = false,
): boolean {
  const safePos = findSafeEchoBumperPosition(sim, x, y);
  if (!safePos) return false;
  const sx = safePos.x;
  const sy = safePos.y;

  const maxEchos = sim.tableNumber === 5 ? 2 : MAX_ECHO_BUMPERS;
  while (sim.echoBumpers.length >= maxEchos) {
    const oldest = sim.echoBumpers[0];
    if (!oldest) break;
    removeEchoBumper(sim, oldest.id);
  }

  sim.echoSpawnCounter += 1;
  const seq = sim.echoSpawnCounter;
  const echoId = `echo-bumper-${seq}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id: echoId,
    tag: 'echo-bumper',
    x: sx,
    y: sy,
    radius: ECHO_BUMPER_RADIUS,
    restitution: 1.0,
    kickSpeed: ECHO_BUMPER_KICK_SPEED,
    active: true,
  };
  const echo: SimEchoBumper = {
    id: echoId,
    x: sx,
    y: sy,
    radius: ECHO_BUMPER_RADIUS,
    maxHits: ECHO_BUMPER_MAX_HITS,
    hits: 0,
    ttl: ECHO_BUMPER_TTL,
    maxTtl: ECHO_BUMPER_TTL,
    hitCooldown: 0,
    pulse: 1,
    noUltEnergy: fromUlt,
    collider,
  };
  sim.echoBumpers.push(echo);
  sim.echoBumperById.set(echoId, echo);
  sim.world.dynamicColliders.push(collider);

  // Spawn 2 Pickup Motes in safe 26-36u ring around the Echo Bumper, avoiding active balls on spawn frame
  const deck: ActiveDeck = sy < DECK_SPLIT_Y ? 'upper' : 'lower';
  let baseAngle = sim.combatRng.next() * Math.PI * 2;
  const nearestBall = sim.world.balls.find((b) => b.respawnTimer <= 0 && !b.inLaunchLane);
  if (nearestBall) {
    const ballAngle = Math.atan2(nearestBall.y - sy, nearestBall.x - sx);
    baseAngle = ballAngle + Math.PI * 0.5 + (sim.combatRng.next() - 0.5) * 0.35;
  }
  const overlapsAnyBall = (px: number, py: number): boolean =>
    sim.world.balls.some(
      (b) =>
        b.respawnTimer <= 0 &&
        !b.inLaunchLane &&
        Math.hypot(px - b.x, py - b.y) < b.radius + PICKUP_MOTE_SENSOR_RADIUS + 4,
    );

  for (let i = 0; i < 2; i += 1) {
    if (sim.pickupMotes.length >= MAX_PICKUP_MOTES) {
      const oldestMote = sim.pickupMotes[0];
      if (oldestMote) removePickupMote(sim, oldestMote.id);
    }
    const dist = 26 + sim.combatRng.next() * 10; // 26..36u
    let angle = baseAngle + i * Math.PI + (sim.combatRng.next() - 0.5) * 0.35;
    let clamped = clampMotePosition(
      sim,
      sx + Math.cos(angle) * dist,
      sy + Math.sin(angle) * dist,
      deck,
    );
    // Rotate candidate angle if clamping pushed it onto an active ball
    for (let attempt = 1; attempt <= 6 && overlapsAnyBall(clamped.x, clamped.y); attempt += 1) {
      angle += Math.PI / 3;
      clamped = clampMotePosition(
        sim,
        sx + Math.cos(angle) * dist,
        sy + Math.sin(angle) * dist,
        deck,
      );
    }
    const moteId = `pickup-mote-${seq}-${i}`;
    const moteCol: CircleCollider = {
      kind: 'circle',
      id: moteId,
      tag: 'pickup-mote',
      x: clamped.x,
      y: clamped.y,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      restitution: 0,
      isSensor: true,
      active: true,
    };
    const mote: SimPickupMote = {
      id: moteId,
      x: clamped.x,
      y: clamped.y,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      visualRadius: PICKUP_MOTE_VISUAL_RADIUS,
      ttl: PICKUP_MOTE_TTL,
      maxTtl: PICKUP_MOTE_TTL,
      phase: sim.combatRng.next() * Math.PI * 2,
      collected: false,
      noUltEnergy: fromUlt,
      collider: moteCol,
    };
    sim.pickupMotes.push(mote);
    sim.pickupMoteById.set(moteId, mote);
    sim.world.dynamicColliders.push(moteCol);
  }
  return true;
}

export function spawnBossMilestoneEcho(sim: RoomSimulation, fromUlt = false): void {
  // Verified safe upper-deck offset points near Boss (166, 144) and summon slots
  const candidates: readonly { x: number; y: number }[] = [
    { x: 94, y: 176 },
    { x: 238, y: 176 },
    { x: 82, y: 404 },
    { x: 250, y: 404 },
  ];
  const chosen = candidates.find((pt) => isEchoBumperPositionSafe(sim, pt.x, pt.y, 'upper'));
  if (!chosen) return;
  spawnEchoBumperWithMotes(sim, chosen.x, chosen.y, fromUlt);
}

export function armComboShot(
  sim: RoomSimulation,
  target: ComboShotTargetKind,
  duration: number,
): void {
  sim.comboShotTarget.target = target;
  sim.comboShotTarget.timer = duration;
  sim.comboShotTarget.maxTimer = duration;
}

export function triggerCrossShot(
  sim: RoomSimulation,
  originX: number,
  originY: number,
  hitKind: ComboShotTargetKind,
): void {
  sim.comboShotTarget.chainCount += 1;
  const chain = sim.comboShotTarget.chainCount;
  const triggerDeck = deckFromY(originY);
  addCombo(sim, 3, { deck: triggerDeck });
  addTableRankEnergy(sim, 12);

  const target = findPriorityAliveEnemy(sim, triggerDeck);
  let dmg = 0;
  if (target) {
    addSquadEnergy(sim, 6);
    const mult = 0.9 + Math.min(chain, 3) * 0.12;
    dmg = Math.max(1, Math.round(sim.baseAtk * mult));
    applyEnemyDamage(sim, target, dmg, true, DMG_TABLE);
    spawnArcProjectile(
      sim,
      originX,
      originY,
      target.x,
      target.y,
      getDefaultArcStyle(sim.tableNumber),
      0.25,
    );
  } else {
    addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
  }

  sim.eventBus.push(
    'cross-shot',
    target ? target.x : originX,
    target ? target.y : originY,
    dmg,
    chain,
    hitKind,
  );

  // Chain-light the next target guide point (orbit -> center-pad -> opposite orbit)
  if (sim.status === 'playing') {
    if (hitKind === 'left-orbit' || hitKind === 'right-orbit') {
      armComboShot(sim, 'center-pad', 6);
    } else {
      armComboShot(sim, chain % 2 === 1 ? 'left-orbit' : 'right-orbit', 5);
    }
  }
}

export function handleOrbitCrossShot(
  sim: RoomSimulation,
  side: 'left' | 'right',
  originX: number,
  originY: number,
): void {
  const hitKind: ComboShotTargetKind = side === 'left' ? 'left-orbit' : 'right-orbit';
  const opposite: ComboShotTargetKind = side === 'left' ? 'right-orbit' : 'left-orbit';
  if (sim.comboShotTarget.target === hitKind && sim.comboShotTarget.timer > 0) {
    triggerCrossShot(sim, originX, originY, hitKind);
  } else {
    armComboShot(sim, opposite, 5);
  }
}
