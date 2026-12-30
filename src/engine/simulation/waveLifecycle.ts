import {
  getExpeditionTable,
  HP_PER_HALF_HEART,
  roundToHalfHeart,
  type TableStageNumber,
  WAVE_CLEAR_HEAL_HP,
  WAVE_TRANSITION_DURATION,
  WAVES_PER_TABLE,
} from '../../data/biomes';
import { HEART_SUSTAIN_OVERFLOW_COINS_PER_HALF_HEART } from '../../data/creatures';
import { buildTableStageEncounter } from '../../data/encounters';
import type { TableHeightOption } from '../../game/debugProbe';
import { type CameraMode, updateCameraState } from '../cameraController';
import type { ElevatedRampDef } from '../elevatedRamp';
import {
  type LockVaultDef,
  resetVaultState,
  VAULT_BALL_SAVER_SECONDS,
  type VaultCaptureMode,
} from '../lockVault';
import { applyTableNudge, type BallState, MAX_BALL_SPEED, resetBallToLaunchLane } from '../physics';
import {
  getRankDmgMultiplier,
  RANK_ENERGY_REWARDS,
  RANK_KICKBACK_ARC_LEVEL,
  RANK_RAIL_ARC_DAMAGE_MULT,
} from '../rankSystem';
import { resetUpperBallistaState } from '../upperBallista';
import {
  canSafelySwitchDiverter,
  DIVERTER_BLADE_ANIM_SECONDS,
  DIVERTER_BOSS_CHARGE_THRESHOLD,
  DIVERTER_BOSS_TRIGGER_COOLDOWN,
  DIVERTER_STRIKE_BASE_BOOST,
  DIVERTER_STRIKE_DURATION,
  DIVERTER_STRIKE_EMPTY_DECK_DURATION,
  DIVERTER_STRIKE_FULL_CHARGE_BOOST,
  type DiverterDef,
  resetDiverterState,
} from '../upperDiverter';
import { resetUpperSaucerState } from '../upperSaucer';
import { clamp } from '../vector';
import { openBelfryP3WeakpointIfEligible } from './belfryBoss';
import { applyEnemyDamage, interruptOrStaggerEnemy } from './combatSkills';
import {
  addCombo,
  addSimCoins,
  addSquadEnergy,
  addTableRankEnergy,
  buildCameraFocusContext,
  deckFromY,
  getDefaultArcStyle,
  requestDiverterOpen,
  spawnArcProjectile,
  spawnResonanceWave,
} from './coreHelpers';
import { buildEnemyFromStageSpawn } from './createRoomSimulation';
import {
  clearCurseTiles,
  clearDynamicAftermath,
  ECHO_BUMPER_MIN_CLEARANCE,
  removeDungeonChest,
  removeDynamicCollider,
  removeEchoBumper,
  spawnTreasureMotes,
} from './dungeonObjects';
import { findPriorityAliveEnemy, handleOrbitCrossShot } from './echoAndShots';
import { grantWizardBonusCoins, markMasterBadge, resetMasterMatrixState } from './masterMatrix';
import { tryArmKickback } from './tableColliderHandlers';
import {
  DMG_TABLE,
  EMPTY_DECK_FALLBACK_ENERGY,
  type RoomSimulation,
  type SimEnemy,
  WIZARD_MECHANIC_BONUS_COINS,
} from './types';

export function pushBallsOutOfSpawnedEnemies(
  sim: RoomSimulation,
  newEnemies: readonly SimEnemy[],
): void {
  const minX = sim.layout.bounds.left + 12;
  const maxX = sim.layout.launchLane.dividerX - 12;
  const minY = sim.layout.bounds.top + 12;
  const maxY = sim.layout.worldHeight - 40;

  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (b.respawnTimer > 0 || b.inLaunchLane) continue;
      for (let j = 0; j < newEnemies.length; j += 1) {
        const e = newEnemies[j]!;
        if (!e.alive) continue;
        const minDist = e.radius + b.radius + 6;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          let nx = dist > 1e-4 ? dx / dist : 0;
          let ny = dist > 1e-4 ? dy / dist : 1;
          if (!Number.isFinite(nx) || !Number.isFinite(ny) || (nx === 0 && ny === 0)) {
            nx = 0;
            ny = 1;
          }
          b.x = clamp(e.x + nx * minDist, minX, maxX);
          b.y = clamp(e.y + ny * minDist, minY, maxY);
          const radialVel = b.vx * nx + b.vy * ny;
          if (!Number.isFinite(radialVel) || radialVel < 260) {
            const pushBoost = Number.isFinite(radialVel) ? 260 - radialVel : 260;
            b.vx = (Number.isFinite(b.vx) ? b.vx : 0) + nx * pushBoost;
            b.vy = (Number.isFinite(b.vy) ? b.vy : 0) + ny * pushBoost;
            const spd = Math.hypot(b.vx, b.vy);
            if (spd > MAX_BALL_SPEED) {
              const s = MAX_BALL_SPEED / spd;
              b.vx *= s;
              b.vy *= s;
            }
          }
        }
      }
    }
  }
}

export function pushSingleBallOutOfAliveEnemies(sim: RoomSimulation, ball: BallState): void {
  const minX = sim.layout.bounds.left + 12;
  const maxX = sim.layout.launchLane.dividerX - 12;
  const minY = sim.layout.bounds.top + 12;
  const maxY = sim.layout.worldHeight - 40;

  for (let pass = 0; pass < 2; pass += 1) {
    for (let j = 0; j < sim.enemies.length; j += 1) {
      const e = sim.enemies[j]!;
      if (!e.alive) continue;
      const minDist = e.radius + ball.radius + 6;
      const dx = ball.x - e.x;
      const dy = ball.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        let nx = dist > 1e-4 ? dx / dist : 0;
        let ny = dist > 1e-4 ? dy / dist : 1;
        if (!Number.isFinite(nx) || !Number.isFinite(ny) || (nx === 0 && ny === 0)) {
          nx = 0;
          ny = 1;
        }
        ball.x = clamp(e.x + nx * minDist, minX, maxX);
        ball.y = clamp(e.y + ny * minDist, minY, maxY);
        const radialVel = ball.vx * nx + ball.vy * ny;
        if (!Number.isFinite(radialVel) || radialVel < 260) {
          const pushBoost = Number.isFinite(radialVel) ? 260 - radialVel : 260;
          ball.vx = (Number.isFinite(ball.vx) ? ball.vx : 0) + nx * pushBoost;
          ball.vy = (Number.isFinite(ball.vy) ? ball.vy : 0) + ny * pushBoost;
          const spd = Math.hypot(ball.vx, ball.vy);
          if (spd > MAX_BALL_SPEED) {
            const s = MAX_BALL_SPEED / spd;
            ball.vx *= s;
            ball.vy *= s;
          }
        }
      }
    }
  }
}

export function clearSingleBallTrail(sim: RoomSimulation, ball: BallState): void {
  const trail = sim.ballTrails.get(ball.id);
  if (trail) trail.length = 0;
  if (ball === sim.world.ball) {
    sim.ballTrail.length = 0;
  }
}

export function handleElevatedRampComplete(
  sim: RoomSimulation,
  ball: BallState,
  ramp: ElevatedRampDef,
): void {
  pushSingleBallOutOfAliveEnemies(sim, ball);
  clearSingleBallTrail(sim, ball);

  if (sim.status !== 'playing') {
    sim.eventBus.push('ramp-complete', ramp.exitX, ramp.exitY, 1, 0, ramp.id);
    return;
  }

  sim.rampCompletions += 1;
  sim.rampComboCount += 1;
  sim.rampComboTimer = 6.5;

  const wizardComboMult = sim.masterMatrix.wizardActive ? 2 : 1;
  addCombo(sim, 2 * wizardComboMult, { deck: 'lower' });
  sim.totalHits += 1;
  addSimCoins(sim, Math.min(3, 1 + Math.floor(sim.rampComboCount / 2)), 'mechanic');
  grantWizardBonusCoins(sim, WIZARD_MECHANIC_BONUS_COINS);
  addSquadEnergy(sim, 4);

  const surgeBonus = sim.rampComboCount >= 3 ? 0.4 : sim.rampComboCount === 2 ? 0.3 : 0.2;
  sim.rampSurgeBonus = Math.max(sim.rampSurgeBonus, surgeBonus);
  sim.rampSurgeTimer = Math.max(sim.rampSurgeTimer, 3.5);

  // Strict same-deck pulse: ONLY target alive lower-deck enemies; never attack upper deck!
  const lowerTarget = findPriorityAliveEnemy(sim, 'lower');
  if (lowerTarget) {
    const pulseDmg = Math.max(1, Math.round(sim.baseAtk * 0.55));
    spawnArcProjectile(
      sim,
      ramp.exitX,
      ramp.exitY,
      lowerTarget.x,
      lowerTarget.y,
      getDefaultArcStyle(sim.tableNumber),
      0.24,
    );
    applyEnemyDamage(sim, lowerTarget, pulseDmg, false, DMG_TABLE);
  } else {
    // Empty lower deck -> extend Ramp Surge to 4.5s to empower upward rail assault
    sim.rampSurgeTimer = Math.max(sim.rampSurgeTimer, 4.5);
  }

  // 3-chain Ramp Master bonus: 2 safe lower-deck PickupMotes + 3 bonus coins
  if (sim.rampComboCount % 3 === 0) {
    const safeSlot = sim.layout.curseSafeSlots?.lower[0] ?? {
      x: sim.layout.playfieldCenterX,
      y: 1008,
    };
    spawnTreasureMotes(sim, safeSlot.x, safeSlot.y, 2, 24);
    addSimCoins(sim, 3, 'mechanic');
  }

  sim.eventBus.push(
    'ramp-complete',
    ramp.exitX,
    ramp.exitY,
    sim.rampComboCount,
    lowerTarget ? 1 : 0,
    ramp.id,
  );
  markMasterBadge(sim, 'ramp', ramp.exitX, ramp.exitY);
}

export function handleVaultTargetHit(
  sim: RoomSimulation,
  vault: LockVaultDef,
  targetIndex: 0 | 1 | 2,
  allCleared: boolean,
): void {
  const target = vault.dropTargets[targetIndex];
  const vaultState = sim.vaultState;
  const remainingUp = vaultState
    ? (vaultState.targetsUp[0] ? 1 : 0) +
      (vaultState.targetsUp[1] ? 1 : 0) +
      (vaultState.targetsUp[2] ? 1 : 0)
    : 0;

  if (sim.status !== 'playing') {
    sim.eventBus.push(
      'vault-target-hit',
      target.cx,
      target.cy,
      targetIndex,
      remainingUp,
      target.id,
    );
    return;
  }

  const wizardComboMult = sim.masterMatrix.wizardActive ? 2 : 1;
  addCombo(sim, 1 * wizardComboMult, { deck: 'lower' });
  sim.totalHits += 1;
  grantWizardBonusCoins(sim, WIZARD_MECHANIC_BONUS_COINS);
  addSquadEnergy(sim, 2);
  sim.eventBus.push('vault-target-hit', target.cx, target.cy, targetIndex, remainingUp, target.id);

  if (allCleared) {
    addCombo(sim, 3 * wizardComboMult, { deck: 'lower' });
    addSimCoins(sim, 3, 'mechanic');
    addSquadEnergy(sim, 4);
    tryArmKickback(sim, 'right');
    sim.eventBus.push(
      'vault-gate-open',
      vault.center.x,
      vault.center.y,
      vaultState?.lockedCount ?? 0,
      0,
      vault.id,
    );
    markMasterBadge(sim, 'vault', vault.center.x, vault.center.y);
  }
}

export function handleVaultGateHit(
  sim: RoomSimulation,
  ball: BallState,
  vault: LockVaultDef,
): void {
  sim.eventBus.push('vault-gate-hit', ball.x, ball.y, 0, 0, vault.id);
}

export function handleVaultCaptureComplete(
  sim: RoomSimulation,
  vault: LockVaultDef,
  mode: VaultCaptureMode,
  ball: BallState | null,
): void {
  if (ball) {
    pushSingleBallOutOfAliveEnemies(sim, ball);
    clearSingleBallTrail(sim, ball);
  }

  if (sim.status !== 'playing') return;

  if (mode === 'lock1') {
    clearSkillShot(sim);
    addSimCoins(sim, 2, 'mechanic');
    addSquadEnergy(sim, 4);
    sim.eventBus.push('vault-lock', vault.scoopPos.x, vault.scoopPos.y, 1, 2, vault.id);
    markMasterBadge(sim, 'vault', vault.scoopPos.x, vault.scoopPos.y);
    return;
  }

  if (mode === 'multiball_start') {
    sim.eventBus.push(
      'vault-multiball',
      vault.scoopPos.x,
      vault.scoopPos.y,
      2,
      VAULT_BALL_SAVER_SECONDS,
      vault.id,
    );
    markMasterBadge(sim, 'vault', vault.scoopPos.x, vault.scoopPos.y);
    return;
  }

  // Multiball Vault Jackpot: strict same-deck targeting (never hits upper deck!)
  addCombo(sim, 5, { deck: 'lower' });
  sim.totalHits += 1;
  addSimCoins(sim, 3, 'mechanic');
  addSquadEnergy(sim, 4);

  const firstLower = findPriorityAliveEnemy(sim, 'lower');
  if (firstLower) {
    const shotDmg = Math.max(1, Math.round(sim.baseAtk * 0.65));
    let totalDmg = 0;
    for (let s = 0; s < 2; s += 1) {
      const target = findPriorityAliveEnemy(sim, 'lower');
      if (!target) break;
      spawnArcProjectile(
        sim,
        vault.scoopPos.x,
        vault.scoopPos.y,
        target.x,
        target.y,
        getDefaultArcStyle(sim.tableNumber),
        0.22 + s * 0.06,
      );
      applyEnemyDamage(sim, target, shotDmg, false, DMG_TABLE);
      totalDmg += shotDmg;
    }
    sim.eventBus.push('vault-jackpot', vault.scoopPos.x, vault.scoopPos.y, totalDmg, 1, vault.id);
  } else {
    // Lower deck empty: 100% forbidden to attack upper deck; grant 3.5s Vault Surge (+25% ballDirect + rail boost)
    sim.vaultSurgeTimer = Math.max(sim.vaultSurgeTimer, 3.5);
    sim.vaultSurgeBonus = Math.max(sim.vaultSurgeBonus, 0.25);
    sim.eventBus.push('vault-jackpot', vault.scoopPos.x, vault.scoopPos.y, 0, 0, vault.id);
  }
}

export function handleVaultBallSaved(
  sim: RoomSimulation,
  ball: BallState,
  vault: LockVaultDef,
): void {
  clearSkillShot(sim);
  sim.eventBus.push('vault-ball-saved', ball.x, ball.y, 1, 0, vault.id);
}

export function pruneOverlappingEchoBumpers(
  sim: RoomSimulation,
  newEnemies: readonly SimEnemy[],
): void {
  for (let i = sim.echoBumpers.length - 1; i >= 0; i -= 1) {
    const echo = sim.echoBumpers[i]!;
    const overlaps = newEnemies.some(
      (e) =>
        e.alive &&
        Math.hypot(echo.x - e.x, echo.y - e.y) < echo.radius + e.radius + ECHO_BUMPER_MIN_CLEARANCE,
    );
    if (overlaps) {
      removeEchoBumper(sim, echo.id);
    }
  }
}

export function spawnNextContinuousWave(sim: RoomSimulation): void {
  const nextWaveIndex = Math.min(WAVES_PER_TABLE - 1, sim.waveIndex + 1) as 0 | 1 | 2;
  const nextStage = (nextWaveIndex + 1) as TableStageNumber;

  // Remove previous wave enemy colliders cleanly
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const old = sim.enemies[i]!;
    old.collider.active = false;
    removeDynamicCollider(sim, old.collider.id);
  }
  sim.enemies.length = 0;
  sim.enemyById.clear();

  const spawns =
    sim.pendingWaveSpawns.length > 0
      ? sim.pendingWaveSpawns
      : buildTableStageEncounter(sim.tableNumber, nextStage, sim.tableVariantBase + nextStage * 31);

  const spawnedEnemies = spawns.map((spawn, idx) =>
    buildEnemyFromStageSpawn(spawn, nextWaveIndex * 10 + idx),
  );
  for (let i = 0; i < spawnedEnemies.length; i += 1) {
    const e = spawnedEnemies[i]!;
    sim.enemies.push(e);
    sim.enemyById.set(e.id, e);
    sim.world.dynamicColliders.push(e.collider);
  }

  sim.waveIndex = nextWaveIndex;
  sim.stage = nextStage;
  sim.wave = nextStage;
  sim.stageTargetTotal = nextStage === 3 ? 1 : spawnedEnemies.length;
  sim.activeEnemyIndex = 0;
  sim.bossSummonCounter = 0;
  sim.bossEchoMilestones = 0;
  sim.pendingWaveSpawns = [];
  sim.waveBannerText = '';

  // Safe anti-overlap ball push-out & overlapping EchoBumper cleanup
  pushBallsOutOfSpawnedEnemies(sim, spawnedEnemies);
  pruneOverlappingEchoBumpers(sim, spawnedEnemies);

  // Refresh Sealed Dungeon Chest eligibility if previous chest was unsealed or overlaps new spawns
  if (sim.dungeonChest) {
    const chestOverlaps = spawnedEnemies.some(
      (e) =>
        e.alive &&
        Math.hypot(sim.dungeonChest!.x - e.x, sim.dungeonChest!.y - e.y) <
          sim.dungeonChest!.radius + e.radius + 20,
    );
    if (chestOverlaps) {
      removeDungeonChest(sim);
    }
  }
  if (sim.dungeonChest === null) {
    sim.dungeonChestSpawnedThisStage = false;
    sim.dungeonChestSpawnDelay = sim.elapsedSeconds + 3.0;
  }
}

export function checkRoomOrWaveCleared(sim: RoomSimulation): void {
  const anyAlive = sim.enemies.some((e) => e.alive);
  if (anyAlive) return;

  if (sim.mode === 'dungeon') {
    if (sim.status !== 'playing') return;

    // Continuous 3-wave table combat: Wave 1 & Wave 2 clear transition smoothly without pausing ball physics
    if (sim.continuousWaves && sim.waveIndex < WAVES_PER_TABLE - 1) {
      if (sim.waveTransitionTimer > 0) return;

      const clearedWaveStage = (sim.waveIndex + 1) as TableStageNumber;
      const nextStage = (sim.waveIndex + 2) as TableStageNumber;
      const tableCfg = getExpeditionTable(sim.tableNumber);

      sim.wavesCleared += 1;
      const waveClearCoins = tableCfg.stageCoins[clearedWaveStage] ?? 20;
      sim.waveCoinsEarned += waveClearCoins;
      sim.coinBySource.combatClear += waveClearCoins;

      // Clear enemy curse traps from the cleared wave while keeping balls, motes, and table mechanics live
      clearCurseTiles(sim);

      // Wave-clear sustain: base +10 HP (1❤ via WAVE_CLEAR_HEAL_HP); heart_sustain heals strictly once on full table clear
      const totalWaveHeal = roundToHalfHeart(WAVE_CLEAR_HEAL_HP, 0);
      const beforeHp = sim.hp;
      if (totalWaveHeal > 0) {
        sim.hp = Math.min(sim.maxHp, roundToHalfHeart(sim.hp + totalWaveHeal, HP_PER_HALF_HEART));
      }
      const actualHeal = Math.max(0, sim.hp - beforeHp);

      sim.pendingWaveSpawns = buildTableStageEncounter(
        sim.tableNumber,
        nextStage,
        sim.tableVariantBase + nextStage * 31,
      );
      sim.waveTransitionTimer = WAVE_TRANSITION_DURATION;
      sim.waveBannerText =
        sim.waveIndex === 0
          ? '✨ 第 1 波清除 · 精英来袭！'
          : `⚠️ 第 2 波清除 · ${tableCfg.bossName}降临！`;

      sim.eventBus.push(
        'wave-cleared',
        sim.layout.playfieldCenterX,
        sim.camera.cameraY + sim.camera.viewportHeight * 0.35,
        clearedWaveStage,
        actualHeal,
        'table-wave',
      );
      return;
    }

    // Wave 3 (Boss) cleared — or legacy non-continuous single-room clear -> table victory!
    sim.wavesCleared += 1;

    // Apply support `heart_sustain` table-clear heal (strictly quantized to 5-HP / 0.5❤ increments)
    // Any overflow above maxHp silently converts into +4 star coins per 5 HP (0.5❤)
    let sustainRaw = 0;
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'heart_sustain' && p.effectiveValue > 0) {
        sustainRaw += p.effectiveValue;
        p.procFlashTimer = 0.9;
        p.procCount += 1;
      }
    }
    const rawHeal = sustainRaw > 0 ? roundToHalfHeart(sustainRaw, 0) : 0;
    if (rawHeal > 0) {
      const actualHeal = Math.min(rawHeal, Math.max(0, sim.maxHp - sim.hp));
      const overflowHp = Math.max(0, rawHeal - actualHeal);
      if (actualHeal > 0) {
        sim.hp = Math.min(sim.maxHp, sim.hp + actualHeal);
      }
      const overflowCoins =
        overflowHp > 0
          ? Math.floor(overflowHp / HP_PER_HALF_HEART) * HEART_SUSTAIN_OVERFLOW_COINS_PER_HALF_HEART
          : 0;
      if (overflowCoins > 0) {
        sim.sustainOverflowCoins += overflowCoins;
        sim.coinBySource.bonus += overflowCoins;
      }
      if (actualHeal > 0 || overflowCoins > 0) {
        const healer = sim.supportPassives.find((p) => p.kind === 'heart_sustain');
        sim.eventBus.push(
          'passive-proc',
          sim.layout.playfieldCenterX,
          sim.camera.cameraY + sim.camera.viewportHeight * 0.52,
          actualHeal,
          healer?.slotIndex ?? 1,
          healer?.creatureId ?? 'heart_sustain',
        );
      }
    }

    sim.status = 'victory';
    clearDynamicAftermath(sim);
    sim.eventBus.push(
      'stage-cleared',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.35,
      sim.stage,
      sim.capturedCreatureIds.length,
    );
    sim.eventBus.push(
      'room-cleared',
      sim.layout.playfieldCenterX,
      sim.layout.height * 0.32,
      sim.capturedCreatureIds.length,
    );
    return;
  }

  if (sim.waveRespawnTimer <= 0) {
    sim.waveRespawnTimer = 1.1;
    sim.hp = Math.min(sim.maxHp, sim.hp + 10);
    sim.eventBus.push(
      'wave-cleared',
      sim.layout.playfieldCenterX,
      sim.layout.height * 0.3,
      sim.wave,
    );
  }
}

/**
 * Debug-only helper (gated behind ?debug=1) that defeats remaining enemies of the current wave
 * and runs the genuine wave-clear transition & event emission.
 */
export function clearCurrentWaveForDebug(sim: RoomSimulation): boolean {
  if (sim.mode !== 'dungeon' || sim.status !== 'playing') return false;
  if (!sim.continuousWaves || sim.waveIndex >= WAVES_PER_TABLE - 1) return false;
  for (const e of sim.enemies) {
    e.alive = false;
    e.hp = 0;
    e.collider.active = false;
  }
  checkRoomOrWaveCleared(sim);
  return true;
}

export function respawnWave(sim: RoomSimulation): void {
  clearDynamicAftermath(sim);
  sim.wave += 1;
  const scale = 1 + (sim.wave - 1) * 0.16;
  for (const enemy of sim.enemies) {
    enemy.hp = Math.round(enemy.maxHp * scale);
    enemy.alive = true;
    enemy.captured = false;
    enemy.broken = false;
    enemy.breakTimer = 0;
    enemy.mercyBreakTriggered = false;
    enemy.mercyInvulnTimer = 0;
    enemy.captureCooldown = 0;
    enemy.captureShakeTimer = 0;
    enemy.chargeProgress = 0;
    enemy.hitFlash = 0;
    enemy.squash = 0;
    enemy.hitSquashTimer = 0;
    enemy.breakStunTimer = 0;
    enemy.chargeCutFrom = 0;
    enemy.chargeCutTimer = 0;
    enemy.burnFlashTimer = 0;
    enemy.burnFlashKind = 0;
    enemy.collider.active = true;
  }
  sim.activeEnemyIndex = 0;
}

export function armManualSkillShot(sim: RoomSimulation): void {
  const laneCount = Math.max(1, sim.rollovers.length || 3);
  const nextIdx = (Math.floor(sim.combatRng.next() * laneCount) % 3) as 0 | 1 | 2;
  sim.skillShot.active = true;
  sim.skillShot.targetLaneIndex = nextIdx;
  sim.skillShot.launched = false;
  sim.skillShot.windowTimer = 0;
  sim.skillShotLaneIndex = nextIdx;
  sim.skillShotReady = true;
}

export function clearSkillShot(sim: RoomSimulation): void {
  sim.skillShot.active = false;
  sim.skillShot.launched = false;
  sim.skillShot.windowTimer = 0;
  sim.skillShotReady = false;
}

export function cycleSkillShotTargetLane(sim: RoomSimulation, direction: -1 | 1): void {
  const count = Math.max(1, Math.min(3, sim.rollovers.length || 3));
  const nextIdx = ((sim.skillShot.targetLaneIndex + direction + count) % count) as 0 | 1 | 2;
  sim.skillShot.targetLaneIndex = nextIdx;
  sim.skillShotLaneIndex = nextIdx;
  const rollover = sim.rollovers[nextIdx];
  const vis = rollover?.getVisualState();
  sim.eventBus.push(
    'skill-shot-cycle',
    vis ? vis.x : sim.layout.playfieldCenterX,
    vis ? vis.y : 68,
    nextIdx,
    direction,
    rollover?.id ?? 'skill-shot',
  );
}

export function resetRoomBall(sim: RoomSimulation): void {
  const hadUnopenedChest = sim.dungeonChest !== null;
  clearDynamicAftermath(sim);
  if (sim.vaultState) {
    resetVaultState(sim.vaultState);
  }
  if (sim.diverter) {
    resetDiverterState(sim.diverter);
  }
  if (sim.upperBallista && sim.layout.upperBallista) {
    resetUpperBallistaState(sim.upperBallista, sim.layout.upperBallista);
  }
  sim.upperBallistaPostFireTimer = 0;
  sim.cameraManualOverrideDeck = null;
  sim.cameraManualOverrideTimer = 0;
  if (sim.upperSaucer) {
    resetUpperSaucerState(sim.upperSaucer);
  }
  resetMasterMatrixState(sim.masterMatrix);
  if (hadUnopenedChest) {
    sim.dungeonChestSpawnedThisStage = false;
  }
  resetBallToLaunchLane(sim.world);
  sim.campPrepCooldown = 0;
  sim.campPrepBuffTimer = 0;
  armManualSkillShot(sim);
  sim.prevMainBallAtPlungerRest = true;
  sim.ballTrail.length = 0;
  sim.ballTrails.clear();
}

/**
 * Triggers a player-initiated table nudge/shake to rescue stuck or looping balls.
 */
export function triggerTableNudge(sim: RoomSimulation): boolean {
  if (sim.status !== 'playing') return false;
  return applyTableNudge(sim.world, sim.eventBus);
}

export function setRoomCameraConfig(
  sim: RoomSimulation,
  cameraMode: CameraMode,
  viewportHeight: TableHeightOption,
): void {
  sim.viewportHeight = viewportHeight;
  sim.camera.viewportHeight = viewportHeight;
  sim.camera.mode = cameraMode;
  updateCameraState(sim.camera, sim.world.balls, 0, buildCameraFocusContext(sim));
}

export function rotateRollovers(sim: RoomSimulation, direction: -1 | 1): void {
  const count = sim.rollovers.length;
  if (count < 2) return;
  const prevLit = sim.rollovers.map((r) => r.isLit());
  for (let i = 0; i < count; i += 1) {
    const fromIdx = (i - direction + count) % count;
    sim.rollovers[i]!.setLit(prevLit[fromIdx]!);
  }
  const nextIdx = ((sim.skillShot.targetLaneIndex + direction + count) % count) as 0 | 1 | 2;
  sim.skillShot.targetLaneIndex = nextIdx;
  sim.skillShotLaneIndex = nextIdx;
  if (sim.skillShot.active && !sim.skillShot.launched) {
    const rollover = sim.rollovers[nextIdx];
    const vis = rollover?.getVisualState();
    sim.eventBus.push(
      'skill-shot-cycle',
      vis ? vis.x : sim.layout.playfieldCenterX,
      vis ? vis.y : 68,
      nextIdx,
      direction,
      rollover?.id ?? 'skill-shot',
    );
  }
}

export function isInReturnRailZone(x: number, y: number): boolean {
  if (y < 492 || y > 838) return false;
  return x <= 46 || (x >= 286 && x <= 318);
}

export function triggerReturnRailArc(sim: RoomSimulation, x: number, y: number): void {
  sim.railArcCooldown = 1.2;
  const arcDeck = deckFromY(y);
  addCombo(sim, 2, { deck: arcDeck });
  addSquadEnergy(sim, 10);
  addTableRankEnergy(sim, RANK_ENERGY_REWARDS.railArc);

  const target = findPriorityAliveEnemy(sim, arcDeck);
  let interrupted = false;
  let arcDmg = 0;

  if (target) {
    interrupted = interruptOrStaggerEnemy(sim, target, 0.35, true, false);
    const arcMult = sim.rankLevel >= RANK_KICKBACK_ARC_LEVEL ? RANK_RAIL_ARC_DAMAGE_MULT : 1;
    arcDmg = Math.max(
      1,
      Math.round(sim.baseAtk * 0.92 * arcMult * getRankDmgMultiplier(sim.rankLevel)),
    );
    applyEnemyDamage(sim, target, arcDmg, interrupted, DMG_TABLE);
  } else {
    addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
  }

  sim.eventBus.push('rail-arc', x, y, arcDmg, interrupted ? 1 : 0, target?.id ?? '');

  // Also arm/complete Cross-Shot orbit if not already triggered by the rail entrance spinner
  const side: 'left' | 'right' = x < sim.layout.playfieldCenterX ? 'left' : 'right';
  if (sim.status === 'playing' && sim.elapsedSeconds - sim.lastSpinnerTriggerTime[side] > 1.2) {
    handleOrbitCrossShot(sim, side, x, y);
  }
}

export function trySafeSwitchDiverter(sim: RoomSimulation): boolean {
  const diverter = sim.diverter;
  const def = sim.layout.diverter;
  if (!diverter || !def) return false;
  if (diverter.activeState === diverter.desiredState) return false;
  if (!canSafelySwitchDiverter(def, sim.world.balls)) return false;

  diverter.activeState = diverter.desiredState;
  sim.eventBus.push(
    'diverter-switch',
    def.pivot.x,
    def.pivot.y,
    diverter.activeState === 'divert' ? 1 : 0,
    diverter.charge,
    def.id,
  );
  return true;
}

export function handleDiverterOrbitPass(sim: RoomSimulation, _diverter: DiverterDef): void {
  if (sim.status !== 'playing' || !sim.diverter) return;
  addCombo(sim, 1, { deck: 'upper' });
  sim.totalHits += 1;
  addSquadEnergy(sim, 2);
  sim.diverter.charge = Math.min(2, sim.diverter.charge + 1);
  if (sim.diverter.charge >= 2) {
    requestDiverterOpen(sim, 0);
  }
}

export function handleDiverterFrontDeflect(
  sim: RoomSimulation,
  diverter: DiverterDef,
  contactX: number,
  contactY: number,
): void {
  if (sim.status !== 'playing' || !sim.diverter) return;
  const wasFullCharge = sim.diverter.charge >= 2;
  sim.diverter.charge = 0;
  sim.diverter.activeTimer = 0;
  sim.diverter.desiredState = 'orbit';

  addCombo(sim, 3, { deck: 'upper' });
  sim.totalHits += 1;
  addSimCoins(sim, 3, 'mechanic');
  addSquadEnergy(sim, 4);

  const hasUpperEnemy = sim.enemies.some((e) => e.alive && e.deck === 'upper');
  sim.divertedStrikeBoost = wasFullCharge
    ? DIVERTER_STRIKE_FULL_CHARGE_BOOST
    : DIVERTER_STRIKE_BASE_BOOST;
  sim.divertedStrikeTimer = hasUpperEnemy
    ? DIVERTER_STRIKE_DURATION
    : DIVERTER_STRIKE_EMPTY_DECK_DURATION;

  // Lightweight 4-table themed micro-synergy (strictly upper-deck only, zero cross-deck damage)
  if (sim.tableNumber === 1) {
    spawnTreasureMotes(sim, 126, 134, 2, 22);
  } else if (sim.tableNumber === 2) {
    spawnResonanceWave(sim, contactX, contactY, 145, '#6ec8ff', '#ff99c8', 0.3);
    if (hasUpperEnemy) {
      const microDmg = Math.max(1, Math.round(sim.baseAtk * 0.35));
      for (let i = 0; i < sim.enemies.length; i += 1) {
        const e = sim.enemies[i]!;
        if (!e.alive || e.deck !== 'upper') continue;
        applyEnemyDamage(sim, e, microDmg, false, DMG_TABLE);
      }
    }
  } else if (sim.tableNumber === 3) {
    const unlitGate = sim.runeGates.find((g) => !g.isLit());
    if (unlitGate?.forceLight()) {
      const vis = unlitGate.getVisualState();
      const litCount = sim.runeGates.filter((g) => g.isLit()).length;
      sim.eventBus.push(
        'rollover-lit',
        vis.x,
        vis.y,
        litCount,
        sim.runeGates.length || 2,
        unlitGate.id,
      );
    } else {
      addSimCoins(sim, 2, 'mechanic');
    }
  } else if (sim.tableNumber === 4) {
    if (sim.forgeAnvil && sim.forgeAnvilHeat < 2) {
      sim.forgeAnvilHeat = (sim.forgeAnvilHeat + 1) as 1 | 2;
      sim.forgeAnvil.setHeat(sim.forgeAnvilHeat);
    }
    sim.temperedBallTimer = Math.max(sim.temperedBallTimer, 2.5);
  } else if (sim.tableNumber === 5) {
    spawnResonanceWave(sim, contactX, contactY, 150, '#a879e6', '#d6b26e', 0.34);
    if (hasUpperEnemy) {
      const microDmg = Math.max(1, Math.round(sim.baseAtk * 0.55));
      for (let i = 0; i < sim.enemies.length; i += 1) {
        const e = sim.enemies[i]!;
        if (!e.alive || e.deck !== 'upper') continue;
        const prevCharge = e.chargeProgress;
        applyEnemyDamage(sim, e, microDmg, false, DMG_TABLE);
        if (e.alive && prevCharge > 0 && !e.broken) {
          e.chargeProgress = Math.max(0, e.chargeProgress - 0.16);
          if (
            e.isBoss &&
            sim.belfryBoss?.phase === 3 &&
            prevCharge >= 0.45 &&
            e.chargeProgress <= 0
          ) {
            openBelfryP3WeakpointIfEligible(sim, e);
          }
        }
      }
    }
  }

  sim.eventBus.push(
    'diverter-deflect',
    contactX,
    contactY,
    wasFullCharge ? 40 : 30,
    hasUpperEnemy ? 1 : 0,
    diverter.id,
  );
}

export function stepDiverterFrame(sim: RoomSimulation, simDt: number): void {
  const dv = sim.diverter;
  if (!dv) return;
  if (dv.bossTriggerCooldown > 0) {
    dv.bossTriggerCooldown = Math.max(0, dv.bossTriggerCooldown - simDt);
  }
  if (
    sim.waveTransitionTimer <= 0 &&
    (dv.activeState === 'divert' || dv.desiredState === 'divert') &&
    dv.activeTimer > 0
  ) {
    dv.activeTimer = Math.max(0, dv.activeTimer - simDt);
    if (dv.activeTimer === 0 && dv.desiredState === 'divert') {
      dv.desiredState = 'orbit';
    }
  }
  if (
    sim.status === 'playing' &&
    sim.waveTransitionTimer <= 0 &&
    dv.activeState === 'orbit' &&
    dv.desiredState === 'orbit' &&
    dv.bossTriggerCooldown <= 0
  ) {
    for (let i = 0; i < sim.enemies.length; i += 1) {
      const e = sim.enemies[i]!;
      if (
        e.alive &&
        e.deck === 'upper' &&
        (e.isElite || e.isBoss) &&
        !e.broken &&
        e.chargeProgress >= DIVERTER_BOSS_CHARGE_THRESHOLD
      ) {
        dv.bossTriggerCooldown = DIVERTER_BOSS_TRIGGER_COOLDOWN;
        requestDiverterOpen(sim, 2);
        break;
      }
    }
  }
  trySafeSwitchDiverter(sim);
  const targetAnim = dv.activeState === 'divert' ? 1 : 0;
  const animStep = simDt / DIVERTER_BLADE_ANIM_SECONDS;
  if (dv.bladeAnim < targetAnim) {
    dv.bladeAnim = Math.min(targetAnim, dv.bladeAnim + animStep);
  } else if (dv.bladeAnim > targetAnim) {
    dv.bladeAnim = Math.max(targetAnim, dv.bladeAnim - animStep);
  }
}

/**
 * Advances the twin-deck table simulation by one animation frame using the 480Hz physics accumulator.
 */
