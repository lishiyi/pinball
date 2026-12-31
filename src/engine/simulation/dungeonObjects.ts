import { HP_PER_HALF_HEART, roundToHalfHeart, type TableNumber } from '../../data/biomes';
import { type ActiveDeck, DECK_SPLIT_Y } from '../cameraController';
import type { CircleCollider } from '../mechanics/types';
import { clearBallRampState, spawnExtraBall } from '../physics';
import { MAX_ACTIVE_BALLS } from '../rankSystem';
import { clamp } from '../vector';
import {
  BELFRY_CHEST_COINS,
  BELFRY_CHEST_DIRECT_BUFF_SECONDS,
  BELFRY_CHEST_RESPAWN_SECONDS,
  BELFRY_GHOST_BALL_TTL,
  spawnBelfryGhostBallOrFallback,
  trySpawnBelfryEchoBumper,
} from './belfryBoss';
import { tryActivateCaptureWindow } from './captureWindow';
import { applyEnemyDamage } from './combatSkills';
import {
  addCombo,
  addSimCoins,
  addSquadEnergy,
  addTableRankEnergy,
  deckFromY,
  spawnArcProjectile,
  spawnResonanceWave,
} from './coreHelpers';
import { armComboShot } from './echoAndShots';
import { markMasterBadge } from './masterMatrix';
import {
  type BallEnchantKind,
  DMG_TABLE,
  type RoomSimulation,
  type SimCurseTile,
  type SimDungeonChest,
  type SimEnemy,
  type SimPickupMote,
} from './types';

export const MAX_ECHO_BUMPERS = 4;
export const MAX_PICKUP_MOTES = 10;
export const ECHO_BUMPER_RADIUS = 12;
export const ECHO_BUMPER_KICK_SPEED = 415;
export const ECHO_BUMPER_MAX_HITS = 3;
export const ECHO_BUMPER_TTL = 10;
export const ECHO_BUMPER_HIT_COOLDOWN = 0.12;
export const PICKUP_MOTE_SENSOR_RADIUS = 10;
export const PICKUP_MOTE_VISUAL_RADIUS = 6;
export const PICKUP_MOTE_TTL = 8;

export const ECHO_BUMPER_MIN_CLEARANCE = 28;

export function flushPendingDynamicColliderRemovals(sim: RoomSimulation): void {
  if (sim.pendingDynamicColliderRemovals.size === 0) return;
  const cols = sim.world.dynamicColliders;
  for (let i = cols.length - 1; i >= 0; i -= 1) {
    if (sim.pendingDynamicColliderRemovals.has(cols[i]!.id)) {
      cols.splice(i, 1);
    }
  }
  sim.pendingDynamicColliderRemovals.clear();
}

export function removeDynamicCollider(sim: RoomSimulation, colliderId: string): void {
  const cols = sim.world.dynamicColliders;
  for (let i = cols.length - 1; i >= 0; i -= 1) {
    if (cols[i]!.id === colliderId) {
      cols[i]!.active = false;
      if (sim.isSteppingPhysics) {
        sim.pendingDynamicColliderRemovals.add(colliderId);
      } else {
        cols.splice(i, 1);
      }
      return;
    }
  }
}

export function removeEchoBumper(sim: RoomSimulation, id: string): void {
  const idx = sim.echoBumpers.findIndex((e) => e.id === id);
  if (idx >= 0) {
    const [removed] = sim.echoBumpers.splice(idx, 1);
    if (removed) {
      removed.collider.active = false;
      removeDynamicCollider(sim, removed.collider.id);
    }
  }
  sim.echoBumperById.delete(id);
}

export function removePickupMote(sim: RoomSimulation, id: string): void {
  const idx = sim.pickupMotes.findIndex((m) => m.id === id);
  if (idx >= 0) {
    const [removed] = sim.pickupMotes.splice(idx, 1);
    if (removed) {
      removed.collected = true;
      removed.collider.active = false;
      removeDynamicCollider(sim, removed.collider.id);
    }
  }
  sim.pickupMoteById.delete(id);
}

export function clearCurseTiles(sim: RoomSimulation): void {
  while (sim.curseTiles.length > 0) {
    const curse = sim.curseTiles.pop()!;
    curse.dispelled = true;
    curse.collider.active = false;
    removeDynamicCollider(sim, curse.collider.id);
  }
  sim.curseTileById.clear();
}

/**
 * Safely clears all temporary aftermath entities (Echo Bumpers, Pickup Motes, arc projectiles,
 * resonance waves, frost arcs, overdrive, and cross-shot chains) on stage/table finish or room reset.
 */
export function clearDynamicAftermath(sim: RoomSimulation): void {
  while (sim.echoBumpers.length > 0) {
    const echo = sim.echoBumpers.pop()!;
    echo.collider.active = false;
    removeDynamicCollider(sim, echo.collider.id);
  }
  sim.echoBumperById.clear();

  while (sim.pickupMotes.length > 0) {
    const mote = sim.pickupMotes.pop()!;
    mote.collected = true;
    mote.collider.active = false;
    removeDynamicCollider(sim, mote.collider.id);
  }
  sim.pickupMoteById.clear();

  clearCurseTiles(sim);

  if (sim.dungeonChest) {
    sim.dungeonChest.collider.active = false;
    removeDynamicCollider(sim, sim.dungeonChest.collider.id);
    sim.dungeonChest = null;
  }

  // Clear temporary ghost & wizard spirit balls cleanly on stage finish / room reset
  for (let i = sim.world.balls.length - 1; i >= 0; i -= 1) {
    const b = sim.world.balls[i]!;
    if (b.isGhost || b.isWizardBall) {
      if (sim.world.balls.length > 1) {
        sim.world.balls.splice(i, 1);
      } else {
        b.isGhost = false;
        b.ghostTtl = 0;
        b.isWizardBall = false;
      }
    }
  }
  sim.masterMatrix.wizardActive = false;
  sim.masterMatrix.wizardTimer = 0;
  sim.masterMatrix.wizardSaverTimer = 0;
  sim.masterMatrix.wizardPending = false;
  sim.masterMatrix.pendingWizardBalls = 0;
  sim.masterMatrix.wizardBallLaunchDelay = 0;
  sim.world.wizardSaverActive = false;
  if (sim.world.balls.length > 0) {
    sim.world.ball = sim.world.balls[0]!;
  }
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    clearBallRampState(b);
    b.vaultCaptured = false;
    b.ballistaCaptured = false;
    b.saucerCaptured = false;
    b.ballistaCooldown = 0;
    b.ballistaShotTimer = 0;
    b.saucerCooldown = 0;
    b.saucerChargeTimer = 0;
  }
  if (sim.vaultState) {
    sim.vaultState.capturingBall = null;
    sim.vaultState.pendingEjectCount = 0;
    sim.vaultState.ejectDelayTimer = 0;
  }
  if (sim.upperBallista && sim.layout.upperBallista) {
    sim.upperBallista.capturedBallId = null;
    sim.upperBallista.loadTimer = 0;
    sim.upperBallista.aimTimer = 0;
    sim.upperBallista.inputGraceTimer = 0;
    sim.upperBallista.recoilAnim = 0;
  }
  if (sim.upperSaucer) {
    sim.upperSaucer.capturedBallId = null;
    sim.upperSaucer.holdTimer = 0;
    sim.upperSaucer.kickAnim = 0;
  }

  sim.arcProjectiles.length = 0;
  sim.resonanceWaves.length = 0;
  sim.frostArcs.length = 0;
  sim.railBoostTimer = 0;
  sim.forgeAnvilHeat = 0;
  sim.forgeAnvil?.resetHeat();
  sim.temperedBallTimer = 0;
  sim.bellowsBoostTimer = 0;
  sim.guardPostCounterCooldown = 0;
  sim.moltenHammerHitCount = 0;
  if (sim.belfryBoss) {
    sim.belfryBoss.chronoStasisHitCount = 0;
    sim.belfryBoss.weakpointTimer = 0;
    if (sim.belfryBoss.weakpointCollider) {
      sim.belfryBoss.weakpointCollider.active = false;
      removeDynamicCollider(sim, sim.belfryBoss.weakpointCollider.id);
      sim.belfryBoss.weakpointCollider = null;
    }
  }
  sim.rampComboCount = 0;
  sim.rampComboTimer = 0;
  sim.rampSurgeTimer = 0;
  sim.rampSurgeBonus = 0;
  sim.rampEntryFlashTimer = 0;
  sim.vaultSurgeTimer = 0;
  sim.vaultSurgeBonus = 0;
  sim.divertedStrikeTimer = 0;
  sim.divertedStrikeBoost = 0;
  for (const enemy of sim.enemies) {
    enemy.moltenVulnerableTimer = 0;
  }
  sim.overdriveTimer = 0;
  sim.upperTargetGuideSide = null;
  sim.myceliumRing?.setChargeStep(1);
  for (const sp of sim.spinners) {
    sp.overdriveMult = 1;
    sp.resetSpin();
  }
  sim.comboShotTarget = {
    target: null,
    timer: 0,
    maxTimer: 5,
    chainCount: 0,
  };
}

export const CURSE_TILE_RADIUS = 22;
export const CURSE_TILE_DURATION = 8;
export const CURSE_TILE_SPAWN_COOLDOWN = 10;
export const BALL_ENCHANT_DURATION = 10;
export const DUNGEON_CHEST_RADIUS = 15;
export const DUNGEON_CHEST_LOCKS = 3;
export const DUNGEON_CHEST_HIT_COOLDOWN = 0.14;
export const GHOST_BALL_TTL = 12;

export function getTableEnchantKind(tableNumber: TableNumber): BallEnchantKind {
  if (tableNumber === 2) return 'frost-prism';
  if (tableNumber === 3) return 'starfall';
  if (tableNumber === 4) return 'molten-hammer';
  if (tableNumber === 5) return 'chrono-stasis';
  return 'venom-fire';
}

export function removeCurseTile(sim: RoomSimulation, id: string): void {
  const idx = sim.curseTiles.findIndex((c) => c.id === id);
  if (idx >= 0) {
    const [removed] = sim.curseTiles.splice(idx, 1);
    if (removed) {
      removed.dispelled = true;
      removed.collider.active = false;
      removeDynamicCollider(sim, removed.collider.id);
    }
  }
  sim.curseTileById.delete(id);
}

export function spawnCurseTileForCaster(
  sim: RoomSimulation,
  caster: SimEnemy,
): SimCurseTile | null {
  if (sim.status !== 'playing' || !caster.alive) return null;
  if (sim.curseTiles.some((c) => c.deck === caster.deck)) return null;
  if (sim.elapsedSeconds - sim.lastCurseSpawnTime[caster.deck] < CURSE_TILE_SPAWN_COOLDOWN) {
    return null;
  }

  const slots = sim.layout.curseSafeSlots?.[caster.deck] ?? [];
  if (slots.length === 0) return null;

  let chosen = slots[0]!;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]!;
    const blockedByEnemy = sim.enemies.some(
      (e) => e.alive && Math.hypot(e.x - slot.x, e.y - slot.y) < e.radius + CURSE_TILE_RADIUS + 4,
    );
    const blockedByChest =
      sim.dungeonChest !== null &&
      Math.hypot(sim.dungeonChest.x - slot.x, sim.dungeonChest.y - slot.y) <
        sim.dungeonChest.radius + CURSE_TILE_RADIUS + 4;
    if (!blockedByEnemy && !blockedByChest) {
      chosen = slot;
      break;
    }
  }

  sim.curseSpawnCounter += 1;
  const id = `curse-tile-${sim.curseSpawnCounter}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id,
    tag: 'curse-tile',
    x: chosen.x,
    y: chosen.y,
    radius: CURSE_TILE_RADIUS,
    restitution: 0,
    isSensor: true,
    active: true,
  };
  const tile: SimCurseTile = {
    id,
    x: chosen.x,
    y: chosen.y,
    radius: CURSE_TILE_RADIUS,
    deck: caster.deck,
    casterId: caster.id,
    ttl: CURSE_TILE_DURATION,
    maxTtl: CURSE_TILE_DURATION,
    dispelled: false,
    collider,
  };
  sim.curseTiles.push(tile);
  sim.curseTileById.set(id, tile);
  sim.world.dynamicColliders.push(collider);
  sim.lastCurseSpawnTime[caster.deck] = sim.elapsedSeconds;
  sim.eventBus.push('curse-tile-spawn', tile.x, tile.y, CURSE_TILE_DURATION, 0, caster.id);
  return tile;
}

export function removeDungeonChest(sim: RoomSimulation): void {
  if (!sim.dungeonChest) return;
  sim.dungeonChest.collider.active = false;
  removeDynamicCollider(sim, sim.dungeonChest.collider.id);
  sim.dungeonChest = null;
}

export function spawnSealedDungeonChest(sim: RoomSimulation): SimDungeonChest | null {
  if (sim.status !== 'playing' || sim.dungeonChest !== null) return null;
  const slots = sim.layout.chestSafeSlots ?? [];
  if (slots.length === 0) return null;

  let chosen: { x: number; y: number } | null = null;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]!;
    const blockedByEnemy = sim.enemies.some(
      (e) =>
        e.alive && Math.hypot(e.x - slot.x, e.y - slot.y) < e.radius + DUNGEON_CHEST_RADIUS + 28,
    );
    if (blockedByEnemy) continue;
    const overlappingBall = sim.world.balls.some(
      (b) =>
        b.respawnTimer <= 0 &&
        !b.inLaunchLane &&
        Math.hypot(b.x - slot.x, b.y - slot.y) < b.radius + DUNGEON_CHEST_RADIUS + 10,
    );
    if (overlappingBall) continue;
    chosen = slot;
    break;
  }
  if (!chosen) return null;

  sim.dungeonChestCounter += 1;
  const id = `dungeon-chest-${sim.dungeonChestCounter}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id,
    tag: 'dungeon-chest',
    x: chosen.x,
    y: chosen.y,
    radius: DUNGEON_CHEST_RADIUS,
    restitution: 0.82,
    kickSpeed: 430,
    isSensor: false,
    active: true,
  };
  const chest: SimDungeonChest = {
    id,
    x: chosen.x,
    y: chosen.y,
    radius: DUNGEON_CHEST_RADIUS,
    locks: DUNGEON_CHEST_LOCKS,
    maxLocks: DUNGEON_CHEST_LOCKS,
    hitCooldown: 0,
    pulse: 1,
    collider,
  };
  sim.dungeonChest = chest;
  sim.dungeonChestSpawnedThisStage = true;
  sim.world.dynamicColliders.push(collider);
  sim.eventBus.push('dungeon-chest-spawn', chest.x, chest.y, chest.locks, 0, chest.id);
  return chest;
}

export function spawnTreasureMotes(
  sim: RoomSimulation,
  cx: number,
  cy: number,
  count: number,
  spreadRadius = 22,
): void {
  const minX = sim.layout.bounds.left + 26;
  const maxX = sim.layout.launchLane.dividerX - 26;
  const minY = sim.layout.bounds.top + 36;
  const maxY = sim.layout.worldHeight - 130;
  for (let i = 0; i < count; i += 1) {
    while (sim.pickupMotes.length >= MAX_PICKUP_MOTES) {
      const oldest = sim.pickupMotes[0];
      if (!oldest) break;
      removePickupMote(sim, oldest.id);
    }
    const angle = (Math.PI * 2 * i) / count + Math.PI * 0.25;
    const mx = clamp(cx + Math.cos(angle) * spreadRadius, minX, maxX);
    const my = clamp(cy + Math.sin(angle) * spreadRadius, minY, maxY);
    sim.echoSpawnCounter += 1;
    const moteId = `pickup-mote-${sim.echoSpawnCounter}`;
    const moteCol: CircleCollider = {
      kind: 'circle',
      id: moteId,
      tag: 'pickup-mote',
      x: mx,
      y: my,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      restitution: 0,
      isSensor: true,
      active: true,
    };
    const mote: SimPickupMote = {
      id: moteId,
      x: mx,
      y: my,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      visualRadius: PICKUP_MOTE_VISUAL_RADIUS,
      ttl: PICKUP_MOTE_TTL,
      maxTtl: PICKUP_MOTE_TTL,
      phase: i * 1.4,
      collected: false,
      collider: moteCol,
    };
    sim.pickupMotes.push(mote);
    sim.pickupMoteById.set(moteId, mote);
    sim.world.dynamicColliders.push(moteCol);
  }
}

export type ChestUnsealRewardKind =
  'ghost-ball' | 'treasure-burst' | 'holy-spring-heal' | 'holy-spring-shockwave';

export function unsealDungeonChest(
  sim: RoomSimulation,
  cx: number,
  cy: number,
  forcedRoll?: 0 | 1 | 2,
): ChestUnsealRewardKind {
  if (sim.tableNumber === 5 && sim.belfryBoss) {
    addSimCoins(sim, BELFRY_CHEST_COINS, 'mechanic');
    spawnTreasureMotes(sim, cx, cy, 2, 26);
    sim.belfryBoss.clockworkDirectBuffTimer = Math.max(
      sim.belfryBoss.clockworkDirectBuffTimer,
      BELFRY_CHEST_DIRECT_BUFF_SECONDS,
    );
    sim.belfryBoss.chestRespawnTimer = BELFRY_CHEST_RESPAWN_SECONDS;
    sim.belfryBoss.chestUnseals += 1;
    if (sim.guardPost) {
      sim.guardPost.activate(sim.guardPost.getDefaultDuration());
    }
    const spawnedGhost = spawnBelfryGhostBallOrFallback(sim, cx, cy, false);
    trySpawnBelfryEchoBumper(sim, cx, cy);
    spawnResonanceWave(sim, cx, cy, 92, '#d6b26e', '#a879e6', 0.36);
    sim.eventBus.push(
      'dungeon-chest-unseal',
      cx,
      cy,
      spawnedGhost ? BELFRY_GHOST_BALL_TTL : BELFRY_CHEST_COINS,
      spawnedGhost ? 1 : 2,
      spawnedGhost ? 'ghost-ball' : 'treasure-burst',
    );
    return spawnedGhost ? 'ghost-ball' : 'treasure-burst';
  }

  const rawRoll = forcedRoll ?? Math.floor(sim.combatRng.next() * 3);
  let branch = rawRoll;
  if (branch === 0 && sim.world.balls.length >= MAX_ACTIVE_BALLS) {
    branch = 1;
  }

  const chestDeck: ActiveDeck = cy < DECK_SPLIT_Y ? 'upper' : 'lower';

  if (branch === 0) {
    const dir = sim.combatRng.next() < 0.5 ? -1 : 1;
    const vx = dir * sim.combatRng.range(150, 240);
    const vy = -sim.combatRng.range(480, 620);
    spawnExtraBall(sim.world, cx, cy, vx, vy, 0, {
      isGhost: true,
      ghostTtl: GHOST_BALL_TTL,
    });
    sim.eventBus.push('dungeon-chest-unseal', cx, cy, GHOST_BALL_TTL, 1, 'ghost-ball');
    markMasterBadge(sim, 'chest', cx, cy);
    tryActivateCaptureWindow(sim, chestDeck);
    return 'ghost-ball';
  }

  if (branch === 1) {
    spawnTreasureMotes(sim, cx, cy, 4);
    addSimCoins(sim, 4, 'mechanic');
    addSquadEnergy(sim, 18);
    sim.eventBus.push('dungeon-chest-unseal', cx, cy, 4, 2, 'treasure-burst');
    markMasterBadge(sim, 'chest', cx, cy);
    tryActivateCaptureWindow(sim, chestDeck);
    return 'treasure-burst';
  }

  // Branch 2: Holy Spring Blessing (+5 HP strict half-heart heal, or full-deck break shockwave at full HP)
  if (sim.hp < sim.maxHp) {
    const healHp = roundToHalfHeart(5, HP_PER_HALF_HEART);
    sim.hp = Math.min(sim.maxHp, roundToHalfHeart(sim.hp + healHp, HP_PER_HALF_HEART));
    sim.eventBus.push('dungeon-chest-unseal', cx, cy, healHp, 3, 'holy-spring-heal');
    markMasterBadge(sim, 'chest', cx, cy);
    tryActivateCaptureWindow(sim, chestDeck);
    return 'holy-spring-heal';
  }

  const shockDmg = Math.max(1, Math.round(sim.baseAtk * 1.0));
  spawnResonanceWave(sim, cx, cy, 130, '#6ec8ff', '#ffd56b', 0.38);
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive || e.deck !== chestDeck) continue;
    e.chargeProgress = Math.max(0, e.chargeProgress - 0.35);
    applyEnemyDamage(sim, e, shockDmg, true, DMG_TABLE);
  }
  sim.eventBus.push('dungeon-chest-unseal', cx, cy, shockDmg, 4, 'holy-spring-shockwave');
  markMasterBadge(sim, 'chest', cx, cy);
  tryActivateCaptureWindow(sim, chestDeck);
  return 'holy-spring-shockwave';
}

export function handleUpperTargetBankProgress(
  sim: RoomSimulation,
  bank: 'upper-left' | 'upper-right',
  wasTargetLit: boolean,
  hitX: number,
  hitY: number,
): void {
  const bankTargets = sim.dropTargets.filter((t) => t.bank === bank);
  if (!wasTargetLit && bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
    addSquadEnergy(sim, 6);
    armComboShot(sim, 'center-pad', 6);

    const allUpperTargets = sim.dropTargets.filter(
      (t) => t.bank === 'upper-left' || t.bank === 'upper-right',
    );
    if (allUpperTargets.length > 0 && allUpperTargets.every((t) => t.isLit())) {
      for (const t of allUpperTargets) t.resetLit();
      sim.upperTargetGuideSide = null;
      sim.overdriveTimer = 8;
      sim.overdriveMaxDuration = 8;
      sim.myceliumRing?.setChargeStep(2);
      for (const sp of sim.spinners) sp.overdriveMult = 2;
      addTableRankEnergy(sim, 25);
      sim.eventBus.push('overdrive-start', hitX, hitY, 8, sim.tableNumber, 'overdrive');
    } else {
      sim.upperTargetGuideSide = bank === 'upper-left' ? 'upper-right' : 'upper-left';
      sim.eventBus.push('target-bank-cleared', hitX, hitY, 1, 2, `target-bank-${bank}`);
    }
  }
}

export const CRYSTAL_PRISM_WAVE_RADIUS = 125;

/**
 * Table 2 signature Crystal Resonance Prism:
 * 1) Emits a local circular crystal resonance wave (radius 125u, strictly same-deck)
 *    dealing AoE damage and shaving enemy charge bars.
 * 2) Launches 2 curved Crystal Shards toward nearby same-deck alive enemies or unlit standup targets.
 */
export function triggerCrystalPrismResonance(
  sim: RoomSimulation,
  originX: number,
  originY: number,
  _angleRad = 0,
): { hitEnemies: number; litTargets: number; shardsLaunched: number } {
  const sourceDeck = deckFromY(originY);
  spawnResonanceWave(sim, originX, originY, CRYSTAL_PRISM_WAVE_RADIUS, '#6ec8ff', '#ff99c8', 0.34);

  // 1. Local circular resonance wave (125u, strictly same-deck)
  const waveDmg = Math.max(1, Math.round(sim.baseAtk * 0.48));
  const hitEnemyIds = new Set<string>();
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive || e.deck !== sourceDeck) continue;
    const dist = Math.hypot(e.x - originX, e.y - originY);
    if (dist <= CRYSTAL_PRISM_WAVE_RADIUS + e.radius) {
      hitEnemyIds.add(e.id);
      e.chargeProgress = Math.max(0, e.chargeProgress - 0.18);
      applyEnemyDamage(sim, e, waveDmg, false, DMG_TABLE);
    }
  }

  // 2. Launch 2 curved Crystal Shards toward nearby same-deck alive enemies or unlit same-deck standup targets
  const shardDmg = Math.max(1, Math.round(sim.baseAtk * 0.34));
  const sameDeckEnemies = sim.enemies
    .filter((e) => e.alive && e.deck === sourceDeck)
    .sort(
      (a, b) => Math.hypot(a.x - originX, a.y - originY) - Math.hypot(b.x - originX, b.y - originY),
    );
  const sameDeckUnlitTargets = sim.dropTargets
    .filter((t) => {
      const isUpper = t.bank === 'upper-left' || t.bank === 'upper-right';
      return (sourceDeck === 'upper' ? isUpper : !isUpper) && !t.isLit();
    })
    .sort((a, b) => {
      const sa = a.getSegment();
      const sb = b.getSegment();
      const da = Math.hypot((sa.ax + sa.bx) * 0.5 - originX, (sa.ay + sa.by) * 0.5 - originY);
      const db = Math.hypot((sb.ax + sb.bx) * 0.5 - originX, (sb.ay + sb.by) * 0.5 - originY);
      return da - db;
    });

  let shardsLaunched = 0;
  let litTargets = 0;

  // Assign up to 2 shards across distinct same-deck enemies first
  for (let i = 0; i < sameDeckEnemies.length && shardsLaunched < 2; i += 1) {
    const target = sameDeckEnemies[i]!;
    if (!target.alive) continue;
    const sign: -1 | 1 = shardsLaunched % 2 === 0 ? -1 : 1;
    spawnArcProjectile(sim, originX, originY, target.x, target.y, 'crystal-shard', 0.23, sign);
    hitEnemyIds.add(target.id);
    applyEnemyDamage(sim, target, shardDmg, true, DMG_TABLE);
    shardsLaunched += 1;
  }

  // Remaining shard slots light unlit same-deck standup targets
  for (let i = 0; i < sameDeckUnlitTargets.length && shardsLaunched < 2; i += 1) {
    const target = sameDeckUnlitTargets[i]!;
    if (target.isLit()) continue;
    if (target.forceLight()) {
      litTargets += 1;
      const seg = target.getSegment();
      const midX = (seg.ax + seg.bx) * 0.5;
      const midY = (seg.ay + seg.by) * 0.5;
      const sign: -1 | 1 = shardsLaunched % 2 === 0 ? -1 : 1;
      spawnArcProjectile(sim, originX, originY, midX, midY, 'crystal-shard', 0.22, sign);
      addCombo(sim, 1, { deck: sourceDeck });
      addSquadEnergy(sim, 4);
      sim.eventBus.push('target-hit', midX, midY, 500, sim.combo, target.id);
      if (target.bank === 'upper-left' || target.bank === 'upper-right') {
        handleUpperTargetBankProgress(sim, target.bank, false, midX, midY);
      }
      shardsLaunched += 1;
    }
  }

  // If 1 shard remains and an alive same-deck enemy still stands, curve the 2nd shard to it
  if (shardsLaunched < 2) {
    const fallbackEnemy = sim.enemies.find((e) => e.alive && e.deck === sourceDeck);
    if (fallbackEnemy) {
      const sign: -1 | 1 = shardsLaunched % 2 === 0 ? -1 : 1;
      spawnArcProjectile(
        sim,
        originX,
        originY,
        fallbackEnemy.x,
        fallbackEnemy.y,
        'crystal-shard',
        0.24,
        sign,
      );
      hitEnemyIds.add(fallbackEnemy.id);
      applyEnemyDamage(sim, fallbackEnemy, shardDmg, true, DMG_TABLE);
      shardsLaunched += 1;
    }
  }

  const hitEnemies = hitEnemyIds.size;
  if (hitEnemies === 0 && litTargets === 0) {
    addSquadEnergy(sim, 4);
  }

  sim.eventBus.push('prism-laser-fire', originX, originY, hitEnemies, litTargets, 'prism-turret');
  return { hitEnemies, litTargets, shardsLaunched };
}

/** Backward-compatible alias for Table 2 Crystal Resonance Prism trigger. */
export const firePrismTurretLaser = triggerCrystalPrismResonance;
