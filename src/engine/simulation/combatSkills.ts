import {
  CHEST_BONUS_COINS,
  CHEST_BONUS_ENERGY,
  CHEST_SHIELD_SECONDS,
  getExpeditionTable,
  HP_PER_HALF_HEART,
} from '../../data/biomes';
import { getCreature, getCreatureStarLevel, getScaledSkillPowerMult } from '../../data/creatures';
import { evaluateMercyBreak, MERCY_BREAK_DURATION, MERCY_INVULN_DURATION } from '../captureSystem';
import { recordDamageBySource } from '../combatPipeline';
import { grantBottomShield } from '../physics';
import { getRankDmgMultiplier, RANK_ENERGY_REWARDS } from '../rankSystem';
import {
  addCombo,
  addSquadEnergy,
  addTableRankEnergy,
  findNextAliveEnemyIndex,
  triggerMultiball,
} from './coreHelpers';
import { buildEnemyFromStageSpawn } from './createRoomSimulation';
import { spawnBossMilestoneEcho, spawnEchoBumperWithMotes } from './echoAndShots';
import {
  DANGER_CHARGE_THRESHOLD,
  type DamageSource,
  getScaledSkillHealHp,
  getScaledSkillShieldDuration,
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
  sim.chestBonusCoins += CHEST_BONUS_COINS;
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
  const fromUlt = Boolean(options?.fromUlt);
  const mercy = evaluateMercyBreak(enemy, rawDamage, sim.unlockedSet);
  const hpBefore = enemy.hp;
  enemy.hp = Math.max(0, enemy.hp - mercy.finalDamage);
  const effectiveDamage = Math.max(0, hpBefore - enemy.hp);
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
  if (enemy.isBoss && enemy.hp > 0 && enemy.maxHp > 0) {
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
    } else if (enemy.isElite) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.eliteOrChest);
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

    // Spawn an Echo Bumper + 2 Pickup Motes at the defeated non-Boss enemy's coordinates
    // (tagged noUltEnergy when defeated by Leader Ultimate to prevent self-refill loops)
    spawnEchoBumperWithMotes(sim, enemy.x, enemy.y, fromUlt);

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
  if (forceBreak || (allowDangerInterrupt && enemy.chargeProgress >= DANGER_CHARGE_THRESHOLD)) {
    enemy.broken = true;
    enemy.breakTimer = Math.max(enemy.breakTimer, 3.2);
    enemy.breakStunTimer = Math.max(enemy.breakStunTimer, 0.45);
    enemy.chargeProgress = 0;
    sim.eventBus.push('enemy-break', enemy.x, enemy.y, 1, 1, enemy.id);
    return true;
  }
  if (baseStagger > 0) {
    enemy.chargeProgress = Math.max(0, enemy.chargeProgress - baseStagger);
  }
  return false;
}

export function spawnBossSporeling(sim: RoomSimulation): void {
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
  const preferredDeck: 'upper' | 'lower' =
    upperCount > lowerCount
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

export function isPureDefensiveSkill(skill: ReturnType<typeof getCreature>['skill']): boolean {
  return (
    skill.damageMult <= 0 &&
    !skill.forceBreak &&
    skill.staggerFraction <= 0 &&
    (skill.healAmount > 0 || skill.shieldDuration > 0)
  );
}

export function hasLeaderUltimateTarget(sim: RoomSimulation, creatureId: string): boolean {
  const skill = getCreature(creatureId).skill;
  if (isPureDefensiveSkill(skill)) return true;
  const activeDeck = sim.camera.activeDeck;
  return sim.enemies.some((e) => e.alive && e.deck === activeDeck);
}

/**
 * Triggers the Leader's active ultimate skill manually (slot 0 only).
 * Strictly scoped to `sim.camera.activeDeck`: offensive/control ultimates refuse to fire
 * (without consuming energy or starting cooldown) if no alive enemy exists on the current active deck.
 */
export function triggerSquadSkill(sim: RoomSimulation, slotIndex: number): boolean {
  if (sim.status !== 'playing') return false;
  if (slotIndex !== 0) return false;
  const member = sim.squad[0];
  if (!member) return false;

  if (member.energy < member.maxEnergy) return false;
  if (sim.ultCooldownTimer > 0) return false;

  const cfg = getCreature(member.creatureId);
  const skill = cfg.skill;
  const activeDeck = sim.camera.activeDeck;
  const sameDeckEnemies = sim.enemies.filter((e) => e.alive && e.deck === activeDeck);
  const isPureDefensive = isPureDefensiveSkill(skill);

  // Anti-whiff protection: never cross-deck attack, never burn energy, and never start cooldown
  if (!isPureDefensive && sameDeckEnemies.length === 0) {
    sim.eventBus.push(
      'skill-blocked',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.48,
      0,
      activeDeck === 'lower' ? 1 : 2,
      member.creatureId,
    );
    return false;
  }

  // Snapshot tactical counter targets BEFORE forceBreak / stagger alters enemy state
  const tacticalEnemyIds = new Set<string>();
  if (skill.damageMult > 0) {
    for (let i = 0; i < sameDeckEnemies.length; i += 1) {
      const e = sameDeckEnemies[i]!;
      if (e.broken || e.chargeProgress >= DANGER_CHARGE_THRESHOLD) {
        tacticalEnemyIds.add(e.id);
      }
    }
  }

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

  if (skill.bonusCombo > 0) {
    addCombo(sim, skill.bonusCombo, { grantRelicEnergy: false, deck: activeDeck });
  }

  if (skill.healAmount > 0) {
    const heal = getScaledSkillHealHp(skill.healAmount, member.skillLevel);
    sim.hp = Math.min(sim.maxHp, sim.hp + heal);
  }

  // Support `heart_sustain` resonance: gently heals +5 HP (0.5❤) on Leader Ult cast (15s cooldown)
  if (sim.hp < sim.maxHp) {
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'heart_sustain' && p.cooldownTimer <= 0 && sim.hp < sim.maxHp) {
        p.cooldownTimer = 15;
        p.procFlashTimer = 0.7;
        p.procCount += 1;
        const resonanceHeal = HP_PER_HALF_HEART;
        sim.hp = Math.min(sim.maxHp, sim.hp + resonanceHeal);
        sim.eventBus.push(
          'passive-proc',
          sim.layout.playfieldCenterX,
          sim.camera.cameraY + sim.camera.viewportHeight * 0.52,
          resonanceHeal,
          p.slotIndex,
          p.creatureId,
        );
      }
    }
  }

  if (skill.shieldDuration > 0) {
    const shieldSec = getScaledSkillShieldDuration(skill.shieldDuration, member.skillLevel);
    grantBottomShield(sim.world, shieldSec);
  }

  // Force break strictly on active deck's non-Boss enemy (Bosses use fixed charge cut below)
  if (skill.forceBreak && sameDeckEnemies.length > 0) {
    const active = sim.enemies[sim.activeEnemyIndex];
    const target =
      active?.alive && active.deck === activeDeck && !active.isBoss
        ? active
        : sameDeckEnemies.find((e) => !e.isBoss);
    if (target) {
      interruptOrStaggerEnemy(sim, target, 0, true, true);
    }
  }

  let totalSkillDmg = 0;
  let tacticalCounterHits = 0;
  const rankDmgMult = getRankDmgMultiplier(sim.rankLevel);
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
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
      }
    } else {
      interruptOrStaggerEnemy(sim, enemy, scaledStagger, true, false);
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

  // Upward playful boost for fire/star skills only when ball is descending in mid/lower playfield
  if (skill.kind === 'aoe_scorch' || skill.kind === 'star_burst') {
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
