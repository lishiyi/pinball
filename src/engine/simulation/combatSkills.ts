import {
  CHEST_BONUS_COINS,
  CHEST_BONUS_ENERGY,
  CHEST_SHIELD_SECONDS,
  getExpeditionTable,
} from '../../data/biomes';
import {
  getCreature,
  getCreatureStarLevel,
  getScaledSkillFreezeDuration,
  getScaledSkillPowerMult,
} from '../../data/creatures';
import { evaluateMercyBreak, MERCY_BREAK_DURATION, MERCY_INVULN_DURATION } from '../captureSystem';
import { recordDamageBySource } from '../combatPipeline';
import { grantBottomShield } from '../physics';
import { getRankDmgMultiplier, RANK_ENERGY_REWARDS } from '../rankSystem';
import {
  applyBelfryBossPhaseTransitions,
  getBelfryBossDamageMultiplier,
  handleBelfryEnemyDefeated,
  openBelfryP3WeakpointIfEligible,
  trySpawnBelfryEchoBumper,
} from './belfryBoss';
import { tryActivateCaptureWindow } from './captureWindow';
import {
  addCombo,
  addSimCoins,
  addSquadEnergy,
  addTableRankEnergy,
  findNextAliveEnemyIndex,
  triggerMultiball,
} from './coreHelpers';
import { buildEnemyFromStageSpawn } from './createRoomSimulation';
import {
  findPriorityAliveEnemy,
  spawnBossMilestoneEcho,
  spawnEchoBumperWithMotes,
} from './echoAndShots';
import {
  DANGER_CHARGE_THRESHOLD,
  type DamageSource,
  getScaledSkillStagger,
  type RoomSimulation,
  type SimEnemy,
  ULT_BOSS_CHARGE_CUT,
  ULT_CHARGE_LOCK_SECONDS,
  ULT_HITSTOP_SECONDS,
  ULT_TACTICAL_COUNTER_MULT,
} from './types';
import { checkRoomOrWaveCleared } from './waveLifecycle';

export function triggerChestBreakBonus(
  sim: RoomSimulation,
  chest: SimEnemy,
  fromUlt = false,
): void {
  addSimCoins(sim, CHEST_BONUS_COINS, 'combatClear');
  if (!fromUlt) {
    addSquadEnergy(sim, CHEST_BONUS_ENERGY);
  }
  grantBottomShield(sim.world, CHEST_SHIELD_SECONDS);
  sim.eventBus.push(
    'chest-opened',
    chest.x,
    chest.y,
    CHEST_BONUS_COINS,
    CHEST_SHIELD_SECONDS,
    chest.id,
  );
  // M2.5c: breaking the Wave 2 chest immediately ejects a 2nd ball in place (capped at 2)
  triggerMultiball(sim, chest.x, chest.y, 'chest');
}

/**
 * Decays pure-visual enemy feedback timers (zero impact on physics, hitboxes, or combat logic).
 */
export function decayEnemyVisualTimers(enemy: SimEnemy, dt: number): void {
  if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 5.5);
  if (enemy.squash > 0) enemy.squash = Math.max(0, enemy.squash - dt * 6.5);
  if (enemy.hitSquashTimer > 0) enemy.hitSquashTimer = Math.max(0, enemy.hitSquashTimer - dt);
  if (enemy.breakStunTimer > 0) enemy.breakStunTimer = Math.max(0, enemy.breakStunTimer - dt);
  if (enemy.chargeCutTimer > 0) {
    enemy.chargeCutTimer = Math.max(0, enemy.chargeCutTimer - dt);
    if (enemy.chargeCutTimer === 0) enemy.chargeCutFrom = 0;
  }
  if (enemy.burnFlashTimer > 0) {
    enemy.burnFlashTimer = Math.max(0, enemy.burnFlashTimer - dt);
    if (enemy.burnFlashTimer === 0) enemy.burnFlashKind = 0;
  }
}

export function applyEnemyDamage(
  sim: RoomSimulation,
  enemy: SimEnemy,
  rawDamage: number,
  isCrit: boolean,
  source: DamageSource,
  options?: { readonly fromUlt?: boolean; readonly hitDirX?: number; readonly hitDirY?: number },
): void {
  if (!enemy.alive || enemy.mercyInvulnTimer > 0) return;
  const belfryMult = getBelfryBossDamageMultiplier(sim, enemy);
  if (belfryMult <= 0) return;
  const scaledRawDamage =
    belfryMult < 0.999 ? Math.max(1, Math.round(rawDamage * belfryMult)) : rawDamage;
  const fromUlt = Boolean(options?.fromUlt);
  const mercy = evaluateMercyBreak(enemy, scaledRawDamage, sim.unlockedSet);
  const hpBefore = enemy.hp;
  enemy.hp = Math.max(0, enemy.hp - mercy.finalDamage);
  const effectiveDamage = Math.max(0, hpBefore - enemy.hp);
  if (enemy.isBoss && sim.belfryBoss) {
    applyBelfryBossPhaseTransitions(sim, enemy);
  }
  if (effectiveDamage > 0) {
    recordDamageBySource(sim.damageBySource, source, effectiveDamage);
  }
  enemy.hitFlash = 1;
  enemy.squash = 1;
  enemy.hitSquashTimer = 0.08;
  if (options?.hitDirX !== undefined && options?.hitDirY !== undefined) {
    const len = Math.hypot(options.hitDirX, options.hitDirY);
    if (len > 1e-4) {
      enemy.hitDirX = options.hitDirX / len;
      enemy.hitDirY = options.hitDirY / len;
    }
  } else {
    enemy.hitDirX = 0;
    enemy.hitDirY = -1;
  }
  if (isCrit) {
    enemy.breakStunTimer = Math.max(enemy.breakStunTimer, 0.45);
  }

  sim.eventBus.push('enemy-hit', enemy.x, enemy.y, mercy.finalDamage, isCrit ? 1 : 0, enemy.id);

  if (mercy.triggeredMercy) {
    enemy.mercyBreakTriggered = true;
    enemy.mercyInvulnTimer = MERCY_INVULN_DURATION;
    enemy.broken = true;
    enemy.breakTimer = MERCY_BREAK_DURATION;
    enemy.breakStunTimer = Math.max(enemy.breakStunTimer, 0.45);
    enemy.chargeProgress = 0;
    sim.eventBus.push('mercy-break', enemy.x, enemy.y, 1, 0, enemy.id);
    return;
  }

  // Boss HP milestones (~33% HP lost each: crossing 66% and 33% HP spawns an Echo Bumper nearby)
  if (enemy.isBoss && !sim.belfryBoss && enemy.hp > 0 && enemy.maxHp > 0) {
    const ratio = enemy.hp / enemy.maxHp;
    if (sim.bossEchoMilestones < 1 && ratio <= 2 / 3) {
      sim.bossEchoMilestones = 1;
      spawnBossMilestoneEcho(sim, fromUlt);
    }
    if (sim.bossEchoMilestones < 2 && ratio <= 1 / 3) {
      sim.bossEchoMilestones = 2;
      spawnBossMilestoneEcho(sim, fromUlt);
    }
  }

  if (enemy.hp <= 0) {
    enemy.alive = false;
    enemy.collider.active = false;
    sim.eventBus.push('enemy-defeated', enemy.x, enemy.y, mercy.finalDamage, 0, enemy.id);

    if (enemy.isChest) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.eliteOrChest);
      triggerChestBreakBonus(sim, enemy, fromUlt);
      tryActivateCaptureWindow(sim, enemy.deck);
    } else if (enemy.isElite) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.eliteOrChest);
      tryActivateCaptureWindow(sim, enemy.deck);
    } else if (enemy.creatureId.startsWith('summon_')) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.bossSummon);
    } else if (!enemy.isBoss) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.normalEnemy);
    }

    // Wave 3 Boss defeat immediately clears any remaining summons and completes the table
    if (enemy.isBoss) {
      for (const other of sim.enemies) {
        if (other.alive) {
          other.alive = false;
          other.hp = 0;
          other.collider.active = false;
        }
      }
      checkRoomOrWaveCleared(sim);
      return;
    }

    if (sim.belfryBoss) {
      handleBelfryEnemyDefeated(sim, enemy);
    }

    // Spawn an Echo Bumper + 2 Pickup Motes at the defeated non-Boss enemy's coordinates
    // (tagged noUltEnergy when defeated by Leader Ultimate to prevent self-refill loops)
    if (!sim.singleScreen) {
      spawnEchoBumperWithMotes(sim, enemy.x, enemy.y, fromUlt);
    }

    const nextAlive = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
    if (nextAlive === -1) {
      checkRoomOrWaveCleared(sim);
    } else if (!sim.enemies[sim.activeEnemyIndex]?.alive) {
      sim.activeEnemyIndex = nextAlive;
    }
  }
}

export function interruptOrStaggerEnemy(
  sim: RoomSimulation,
  enemy: SimEnemy,
  baseStagger: number,
  allowDangerInterrupt: boolean,
  forceBreak = false,
): boolean {
  if (!enemy.alive || enemy.broken) return false;
  const prevCharge = enemy.chargeProgress;
  if (forceBreak || (allowDangerInterrupt && prevCharge >= DANGER_CHARGE_THRESHOLD)) {
    enemy.broken = true;
    enemy.breakTimer = Math.max(enemy.breakTimer, 3.2);
    enemy.breakStunTimer = Math.max(enemy.breakStunTimer, 0.45);
    enemy.chargeProgress = 0;
    sim.eventBus.push('enemy-break', enemy.x, enemy.y, 1, 1, enemy.id);
    if (enemy.isBoss && sim.belfryBoss) {
      if (sim.belfryBoss.phase === 3) {
        openBelfryP3WeakpointIfEligible(sim, enemy);
      }
      trySpawnBelfryEchoBumper(sim, enemy.x, enemy.y + 92);
    }
    return true;
  }
  if (baseStagger > 0) {
    enemy.chargeProgress = Math.max(0, enemy.chargeProgress - baseStagger);
    if (
      enemy.isBoss &&
      sim.belfryBoss?.phase === 3 &&
      prevCharge >= 0.15 &&
      enemy.chargeProgress <= 0
    ) {
      openBelfryP3WeakpointIfEligible(sim, enemy);
      trySpawnBelfryEchoBumper(sim, enemy.x, enemy.y + 92);
      sim.eventBus.push('enemy-break', enemy.x, enemy.y, 1, 1, enemy.id);
      return true;
    }
  }
  return false;
}

export function spawnBossSporeling(sim: RoomSimulation): void {
  if (sim.tableNumber === 5) return;
  const tableCfg = getExpeditionTable(sim.tableNumber);
  const aliveSummons = sim.enemies.filter((e) => e.alive && e.creatureId === tableCfg.summonId);
  if (aliveSummons.length >= 2) return;

  const slotPositions: readonly { x: number; y: number; deck: 'upper' | 'lower' }[] = [
    { x: 82, y: 404, deck: 'upper' },
    { x: 106, y: 902, deck: 'lower' },
    { x: 250, y: 404, deck: 'upper' },
    { x: 212, y: 902, deck: 'lower' },
  ];
  const isFree = (p: { x: number; y: number }): boolean =>
    !aliveSummons.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 30);

  const upperCount = aliveSummons.filter((s) => s.deck === 'upper').length;
  const lowerCount = aliveSummons.filter((s) => s.deck === 'lower').length;
  const hasLowerAlive = sim.enemies.some((e) => e.alive && e.deck === 'lower');
  const hasUpperAlive = sim.enemies.some((e) => e.alive && e.deck === 'upper');
  const preferredDeck: 'upper' | 'lower' = !hasLowerAlive
    ? 'lower'
    : !hasUpperAlive
      ? 'upper'
      : upperCount > lowerCount
        ? 'lower'
        : lowerCount > upperCount
          ? 'upper'
          : sim.bossSummonCounter % 2 === 0
            ? 'lower'
            : 'upper';

  const startOffset = sim.bossSummonCounter % slotPositions.length;
  const rotatedSlots = [
    ...slotPositions.slice(startOffset),
    ...slotPositions.slice(0, startOffset),
  ];
  const slot =
    rotatedSlots.find((p) => p.deck === preferredDeck && isFree(p)) ??
    rotatedSlots.find((p) => isFree(p)) ??
    slotPositions[0]!;

  sim.bossSummonCounter += 1;
  const summonAttack = 5;
  const summonChargeDuration =
    sim.tableNumber === 4
      ? 11.4
      : sim.tableNumber === 3
        ? 12.0
        : sim.tableNumber === 2
          ? 12.6
          : 13.4;
  const spawned = buildEnemyFromStageSpawn(
    {
      creatureId: tableCfg.summonId,
      x: slot.x,
      y: slot.y,
      deck: slot.deck,
      radius: 17,
      maxHp: tableCfg.summonHp,
      attackDamage: summonAttack,
      chargeDuration: summonChargeDuration,
      capturable: false,
    },
    100 + sim.bossSummonCounter,
  );
  sim.enemies.push(spawned);
  sim.enemyById.set(spawned.id, spawned);
  sim.world.dynamicColliders.push(spawned.collider);
  sim.eventBus.push('boss-summon', spawned.x, spawned.y, 1, 0, spawned.id);
}

export function hasLeaderUltimateTarget(sim: RoomSimulation, _creatureId?: string): boolean {
  const activeDeck = sim.camera.activeDeck;
  return sim.enemies.some((e) => e.alive && e.deck === activeDeck);
}

/**
 * Triggers the Leader's active ultimate skill manually (slot 0 only).
 * Strictly scoped to `sim.camera.activeDeck`: all ultimates refuse to fire
 * (without consuming energy or starting cooldown) if no alive enemy exists on the active deck.
 * Supports 3 archetypes: `single_snipe`, `deck_aoe`, and `freeze_control`.
 */
export function triggerSquadSkill(sim: RoomSimulation, slotIndex: number): boolean {
  if (sim.status !== 'playing') return false;
  if (sim.belfryBoss && sim.belfryBoss.phaseCutsceneTimer > 0) return false;
  if (slotIndex !== 0) return false;
  const member = sim.squad[0];
  if (!member) return false;

  if (member.energy < member.maxEnergy) return false;
  if (sim.ultCooldownTimer > 0) return false;

  const cfg = getCreature(member.creatureId);
  const skill = cfg.skill;
  const activeDeck = sim.camera.activeDeck;
  const sameDeckEnemies = sim.enemies.filter((e) => e.alive && e.deck === activeDeck);

  // Anti-whiff protection: never cross-deck attack, never burn energy, and never start cooldown
  if (sameDeckEnemies.length === 0) {
    const hasUpperAlive = sim.enemies.some((e) => e.alive && e.deck === 'upper');
    const hasLowerAlive = sim.enemies.some((e) => e.alive && e.deck === 'lower');
    const blockedReason =
      activeDeck === 'lower' && hasUpperAlive
        ? 'no-target-upper'
        : activeDeck === 'upper' && hasLowerAlive
          ? 'no-target-lower'
          : 'no-target';
    sim.lastUltBlockedReason = blockedReason;
    sim.eventBus.push(
      'skill-blocked',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.48,
      0,
      blockedReason === 'no-target-upper' ? 1 : blockedReason === 'no-target-lower' ? 2 : 0,
      member.creatureId,
    );
    return false;
  }

  const targets: SimEnemy[] =
    skill.kind === 'single_snipe'
      ? (() => {
          const primary = findPriorityAliveEnemy(sim, activeDeck);
          return primary ? [primary] : [];
        })()
      : sameDeckEnemies;

  if (targets.length === 0) return false;

  // Snapshot tactical counter targets BEFORE forceBreak / stagger alters enemy state
  const tacticalEnemyIds = new Set<string>();
  if (skill.damageMult > 0) {
    for (let i = 0; i < targets.length; i += 1) {
      const e = targets[i]!;
      if (e.broken || e.chargeProgress >= DANGER_CHARGE_THRESHOLD) {
        tacticalEnemyIds.add(e.id);
      }
    }
  }

  sim.lastUltBlockedReason = null;
  member.energy = 0;
  sim.energy = 0;
  sim.wasLeaderUltReady = false;
  sim.ultCooldownTimer = sim.ultCooldownMax;
  sim.ultChargeLockTimer = ULT_CHARGE_LOCK_SECONDS;
  sim.ultHitstopTimer = ULT_HITSTOP_SECONDS;
  sim.world.accumulator = 0;

  const starLevel = getCreatureStarLevel(sim.creatureStars, member.creatureId);
  const scaledMult = getScaledSkillPowerMult(skill.damageMult, member.skillLevel, starLevel);
  const scaledStagger = getScaledSkillStagger(skill.staggerFraction, member.skillLevel);
  const freezeSeconds = getScaledSkillFreezeDuration(skill, member.skillLevel);

  if (skill.bonusCombo > 0) {
    addCombo(sim, skill.bonusCombo, { grantRelicEnergy: false, deck: activeDeck });
  }

  // Force break strictly on active deck's non-Boss primary target (Bosses use fixed 55% charge cut)
  if (skill.forceBreak) {
    const breakTarget =
      skill.kind === 'single_snipe'
        ? targets.find((e) => !e.isBoss)
        : (() => {
            const active = sim.enemies[sim.activeEnemyIndex];
            return active?.alive && active.deck === activeDeck && !active.isBoss
              ? active
              : targets.find((e) => !e.isBoss);
          })();
    if (breakTarget) {
      interruptOrStaggerEnemy(sim, breakTarget, 0, true, true);
    }
  }

  let totalSkillDmg = 0;
  let tacticalCounterHits = 0;
  const rankDmgMult = getRankDmgMultiplier(sim.rankLevel);
  for (let i = 0; i < targets.length; i += 1) {
    const enemy = targets[i]!;
    if (!enemy.alive || enemy.deck !== activeDeck) continue;

    // Normal/Elite enemies in the red danger zone are reliably interrupted & broken;
    // Bosses retain charge pressure via a fixed 55% bar cut instead of instant full clear.
    if (enemy.isBoss) {
      if (!enemy.broken) {
        const prevCharge = enemy.chargeProgress;
        enemy.chargeProgress = Math.max(0, enemy.chargeProgress - ULT_BOSS_CHARGE_CUT);
        if (prevCharge > enemy.chargeProgress + 0.01) {
          enemy.chargeCutFrom = prevCharge;
          enemy.chargeCutTimer = 0.35;
        }
        if (sim.belfryBoss?.phase === 3 && prevCharge >= 0.45 && enemy.chargeProgress <= 0) {
          openBelfryP3WeakpointIfEligible(sim, enemy);
        }
      }
    } else {
      interruptOrStaggerEnemy(sim, enemy, scaledStagger, true, false);
    }

    // Freeze control pauses enemy charge bar growth on the same deck for 2.0 / 2.3 / 2.6 / 3.0s
    if (freezeSeconds > 0) {
      enemy.freezeTimer = Math.max(enemy.freezeTimer, freezeSeconds);
    }

    const isTacticalCounter = tacticalEnemyIds.has(enemy.id);
    if (isTacticalCounter) {
      tacticalCounterHits += 1;
    }
    const breakdown = sim.pipeline.computeDamage({
      baseAtk: sim.baseAtk,
      impactSpeed: 1000,
      attackerElement: cfg.element,
      defenderElement: enemy.element,
      combo: sim.combo,
      isBroken: enemy.broken,
      isSkill: true,
      isBossOrElite: enemy.isBoss || enemy.isElite,
      skillPowerMult: scaledMult,
      rankDmgMult,
    });
    const finalDamage = isTacticalCounter
      ? Math.max(1, Math.round(breakdown.damage * ULT_TACTICAL_COUNTER_MULT))
      : breakdown.damage;
    totalSkillDmg += finalDamage;
    applyEnemyDamage(
      sim,
      enemy,
      finalDamage,
      isTacticalCounter || breakdown.elementMult > 1,
      'leaderUltimate',
      {
        fromUlt: true,
      },
    );
  }

  // Upward playful boost for deck_aoe skills only when ball is descending in mid/lower playfield
  if (skill.kind === 'deck_aoe') {
    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (!b.inLaunchLane && b.respawnTimer <= 0 && b.y > 240 && b.vy > 0) {
        b.vy = Math.min(b.vy - 360, -540);
      }
    }
  }

  sim.eventBus.push(
    'skill-pulse',
    sim.layout.playfieldCenterX,
    sim.camera.cameraY + sim.camera.viewportHeight * 0.45,
    totalSkillDmg,
    tacticalCounterHits > 0 ? 1 : 0,
    member.creatureId,
  );

  checkRoomOrWaveCleared(sim);
  return true;
}

/**
 * Triggers the Leader's active ultimate skill (single-button, keyboard & swipe-up API).
 */
export function triggerSkillPulse(sim: RoomSimulation): boolean {
  return triggerSquadSkill(sim, 0);
}

/**
 * Triggers the Leader's active ultimate skill and returns a structured result with
 * directional `blockedReason` when anti-whiff protection blocks an empty-deck cast.
 */
export function triggerLeaderUltimate(sim: RoomSimulation): {
  readonly triggered: boolean;
  readonly blockedReason: RoomSimulation['lastUltBlockedReason'];
} {
  sim.lastUltBlockedReason = null;
  const triggered = triggerSquadSkill(sim, 0);
  return {
    triggered,
    blockedReason: triggered ? null : sim.lastUltBlockedReason,
  };
}
