import type { TableNumber } from '../../data/biomes';
import {
  getCreature,
  getPassiveEffectiveValue,
  getPassiveFirstDrainMitigation,
  getPassiveMaxRankBallDmgBonus,
  getPassiveMechBonusEnergy,
  getPassiveTriggerEvery,
  hasStarElementBonus,
  MECH_SYNERGY_COOLDOWN_SECONDS,
  MECH_SYNERGY_EMPTY_DECK_ENERGY,
  STAR_ELEMENT_ENERGY_BONUS,
} from '../../data/creatures';
import { type ActiveDeck, DECK_SPLIT_Y } from '../cameraController';
import { getSquadBaseAttack } from '../combatPipeline';
import { grantBottomShield, spawnExtraBall } from '../physics';
import {
  computeRankLevelFromEnergy,
  getRankChargeMultiplier,
  getRankDmgMultiplier,
  getTableBondMultiplier,
  MAX_ACTIVE_BALLS,
  MULTIBALL_OVERFLOW_ENERGY,
  MULTIBALL_SHIELD_SECONDS,
  RANK_MAX_DMG_LEVEL,
} from '../rankSystem';
import { DIVERTER_ACTIVE_DURATION } from '../upperDiverter';
import { clamp } from '../vector';
import { applyEnemyDamage, interruptOrStaggerEnemy } from './combatSkills';
import { findPriorityAliveEnemy } from './echoAndShots';
import {
  type ArcProjectileStyle,
  MAX_ULT_CHARGE_RATE_BONUS,
  MULTIBALL_CHARGE_MULTIPLIER,
  RELIC_COMBO_ENERGY_MILESTONE,
  type RoomSimulation,
  type SimEnemy,
  type SupportPassiveState,
} from './types';

export function getDefaultArcStyle(tableNumber: TableNumber): ArcProjectileStyle {
  if (tableNumber === 2) return 'crystal-shard';
  if (tableNumber === 3) return 'star-meteor';
  if (tableNumber === 4) return 'molten-slag';
  return 'spore';
}

export function getTableThemeRippleColors(tableNumber: TableNumber): {
  color: string;
  accent: string;
} {
  if (tableNumber === 2) return { color: '#6ec8ff', accent: '#ff99c8' };
  if (tableNumber === 3) return { color: '#c490ff', accent: '#ffdf7a' };
  if (tableNumber === 4) return { color: '#ff8c2e', accent: '#ffd166' };
  return { color: '#5bd1a4', accent: '#ffbe55' };
}

export function spawnArcProjectile(
  sim: RoomSimulation,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  style: ArcProjectileStyle = getDefaultArcStyle(sim.tableNumber),
  duration = 0.23,
  curveSign?: -1 | 1,
): void {
  const dx = endX - startX;
  const dy = endY - startY;
  const dist = Math.hypot(dx, dy);
  const nx = dist > 1e-3 ? -dy / dist : 0;
  const ny = dist > 1e-3 ? dx / dist : -1;
  const sign: -1 | 1 = curveSign ?? (sim.arcProjectiles.length % 2 === 0 ? 1 : -1);
  const archOffset = clamp(dist * 0.28, 22, 58) * sign;
  const ctrlX = (startX + endX) * 0.5 + nx * archOffset;
  const ctrlY = (startY + endY) * 0.5 + ny * archOffset;
  sim.arcProjectiles.push({
    startX,
    startY,
    ctrlX,
    ctrlY,
    endX,
    endY,
    style,
    elapsed: 0,
    duration,
  });
}

export function spawnResonanceWave(
  sim: RoomSimulation,
  x: number,
  y: number,
  maxRadius: number,
  color: string,
  accentColor: string,
  duration = 0.34,
): void {
  sim.resonanceWaves.push({
    x,
    y,
    maxRadius,
    color,
    accentColor,
    elapsed: 0,
    duration,
  });
}

export function spawnFrostArc(
  sim: RoomSimulation,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): void {
  const dx = endX - startX;
  const dy = endY - startY;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / dist;
  const ny = dx / dist;
  const segments = 5;
  const points: { x: number; y: number }[] = [{ x: startX, y: startY }];
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const jitter = (i % 2 === 0 ? 1 : -1) * (8 + sim.combatRng.next() * 7);
    points.push({
      x: startX + dx * t + nx * jitter,
      y: startY + dy * t + ny * jitter,
    });
  }
  points.push({ x: endX, y: endY });
  sim.frostArcs.push({
    points,
    elapsed: 0,
    duration: 0.18,
  });
}

export function buildSupportPassiveState(
  slotIndex: 1 | 2,
  creatureId: string,
  level: number,
): SupportPassiveState {
  const cfg = getCreature(creatureId);
  const p = cfg.passive;
  const clampedLevel = Math.max(1, Math.min(4, Math.floor(level)));
  const firstDrainMitigationHp = getPassiveFirstDrainMitigation(p, clampedLevel);
  return {
    slotIndex,
    creatureId,
    name: cfg.name,
    element: cfg.element,
    color: cfg.color,
    passiveId: p.id,
    passiveName: p.name,
    shortLabel: p.shortLabel,
    kind: p.kind,
    level: clampedLevel,
    effectiveValue: getPassiveEffectiveValue(p, clampedLevel),
    triggerEvery: getPassiveTriggerEvery(p, clampedLevel),
    cooldown: p.cooldown ?? MECH_SYNERGY_COOLDOWN_SECONDS,
    bonusEnergy: getPassiveMechBonusEnergy(p, clampedLevel),
    firstDrainMitigationHp,
    comboAccumulator: 0,
    cooldownTimer: 0,
    procFlashTimer: 0,
    firstDrainShieldAvailable: p.kind === 'heart_sustain' && firstDrainMitigationHp > 0,
    procCount: 0,
  };
}

export function computeSupportPassiveAggregates(passives: readonly SupportPassiveState[]): {
  ultChargeMult: number;
  breakPowerBonus: number;
  rankMult: number;
  maxRankBallDmgBonus: number;
} {
  const ultBoosts: number[] = [];
  let breakPowerBonus = 0;
  let rankBonus = 0;
  let maxRankBallDmgBonus = 0;
  for (let i = 0; i < passives.length; i += 1) {
    const p = passives[i]!;
    if (p.kind === 'ult_charge_boost') {
      ultBoosts.push(p.effectiveValue);
    } else if (p.kind === 'break_power') {
      breakPowerBonus += p.effectiveValue;
    } else if (p.kind === 'coin_rank_boost') {
      rankBonus += p.effectiveValue;
      maxRankBallDmgBonus += getPassiveMaxRankBallDmgBonus(
        getCreature(p.creatureId).passive,
        p.level,
      );
    }
  }
  ultBoosts.sort((a, b) => b - a);
  let ultBonus = 0;
  for (let i = 0; i < ultBoosts.length; i += 1) {
    ultBonus += i === 0 ? ultBoosts[i]! : ultBoosts[i]! * 0.5;
  }
  return {
    ultChargeMult: 1 + ultBonus,
    breakPowerBonus,
    rankMult: 1 + rankBonus,
    maxRankBallDmgBonus,
  };
}

export function recomputeSquadStats(sim: RoomSimulation): void {
  const ids = sim.squad.map((m) => m.creatureId);
  sim.baseAtk = getSquadBaseAttack(
    ids,
    sim.waxMultiplier * getTableBondMultiplier(sim.tableBondStacks),
    sim.creatureStars,
  );
  sim.starChargeMult = hasStarElementBonus(ids) ? STAR_ELEMENT_ENERGY_BONUS : 1;
  const agg = computeSupportPassiveAggregates(sim.supportPassives);
  sim.supportUltChargeMult = agg.ultChargeMult;
  sim.supportBreakPowerBonus = agg.breakPowerBonus;
  sim.supportRankMult = agg.rankMult;
  sim.supportMaxRankBallDmgBonus = agg.maxRankBallDmgBonus;
}

export function deckFromY(y: number): ActiveDeck {
  return y < DECK_SPLIT_Y ? 'upper' : 'lower';
}

export interface AddComboOptions {
  readonly grantRelicEnergy?: boolean;
  readonly deck?: ActiveDeck;
}

export function addCombo(sim: RoomSimulation, delta: number, options?: AddComboOptions): void {
  if (delta <= 0) return;
  sim.combo += delta;
  sim.maxCombo = Math.max(sim.maxCombo, sim.combo);

  if (sim.status !== 'playing') return;
  const grantRelicEnergy = options?.grantRelicEnergy ?? true;
  if (grantRelicEnergy && sim.pipeline.relicSummary.extraEnergyOnCombo > 0) {
    sim.relicComboEnergyAccumulator += delta;
    while (sim.relicComboEnergyAccumulator >= RELIC_COMBO_ENERGY_MILESTONE) {
      sim.relicComboEnergyAccumulator -= RELIC_COMBO_ENERGY_MILESTONE;
      addSquadEnergy(sim, sim.pipeline.relicSummary.extraEnergyOnCombo);
    }
  }

  const comboDeck = options?.deck ?? sim.camera.activeDeck;
  for (let i = 0; i < sim.supportPassives.length; i += 1) {
    const p = sim.supportPassives[i]!;
    if (p.kind !== 'combo_bolt') continue;
    p.comboAccumulator += delta;
    while (p.comboAccumulator >= p.triggerEvery && sim.status === 'playing') {
      p.comboAccumulator -= p.triggerEvery;
      const target = findPriorityAliveEnemy(sim, comboDeck);
      p.procFlashTimer = 0.7;
      p.procCount += 1;
      const originX = p.slotIndex === 1 ? 64 : sim.layout.width - 64;
      const originY = comboDeck === 'upper' ? 560 : 1200;
      if (!target) {
        addSquadEnergy(sim, 2);
        sim.eventBus.push('passive-proc', originX, originY, 0, p.slotIndex, p.creatureId);
        break;
      }
      const dmg = Math.max(
        1,
        Math.round(sim.baseAtk * p.effectiveValue * getRankDmgMultiplier(sim.rankLevel)),
      );
      spawnArcProjectile(
        sim,
        originX,
        originY,
        target.x,
        target.y,
        getDefaultArcStyle(sim.tableNumber),
        0.24,
        p.slotIndex === 1 ? -1 : 1,
      );
      interruptOrStaggerEnemy(sim, target, 0.15, true, false);
      applyEnemyDamage(sim, target, dmg, true, 'assistComboBolt');
      sim.eventBus.push('passive-proc', target.x, target.y, dmg, p.slotIndex, p.creatureId);
    }
  }
}

export function triggerMechSynergyPassives(
  sim: RoomSimulation,
  originX: number,
  originY: number,
): void {
  if (sim.status !== 'playing') return;
  const triggerDeck = deckFromY(originY);
  for (let i = 0; i < sim.supportPassives.length; i += 1) {
    const p = sim.supportPassives[i]!;
    if (p.kind !== 'mech_synergy' || p.cooldownTimer > 0) continue;
    p.cooldownTimer = p.cooldown;
    p.procFlashTimer = 0.7;
    p.procCount += 1;

    // Single-effect split (no double-dipping damage + energy):
    // - Same-deck alive target: fire 1 lightweight pulse (no ult energy)
    // - Empty deck: grant +2 leader ult energy only (respecting 3s lock, 0.6x multiball, 1.6x cap)
    const target = findPriorityAliveEnemy(sim, triggerDeck);
    let dmg = 0;
    if (target) {
      dmg = Math.max(
        1,
        Math.round(sim.baseAtk * p.effectiveValue * getRankDmgMultiplier(sim.rankLevel)),
      );
      spawnArcProjectile(
        sim,
        originX,
        originY,
        target.x,
        target.y,
        getDefaultArcStyle(sim.tableNumber),
        0.23,
      );
      interruptOrStaggerEnemy(sim, target, 0.15, true, false);
      applyEnemyDamage(sim, target, dmg, false, 'assistMechSynergy');
    } else {
      const energyGain = p.bonusEnergy > 0 ? p.bonusEnergy : MECH_SYNERGY_EMPTY_DECK_ENERGY;
      addSquadEnergy(sim, energyGain);
    }
    sim.eventBus.push(
      'passive-proc',
      target ? target.x : originX,
      target ? target.y : originY,
      dmg,
      p.slotIndex,
      p.creatureId,
    );
  }
}

export function findNextAliveEnemyIndex(enemies: readonly SimEnemy[], startAfter: number): number {
  const len = enemies.length;
  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (startAfter + offset) % len;
    if (enemies[idx]?.alive) return idx;
  }
  return -1;
}

/**
 * Returns the set of decks ('upper' | 'lower') currently occupied by live in-play balls
 * (excluding respawning balls and balls still inside the launch lane).
 */
export function getActiveBallDecks(sim: RoomSimulation): Set<ActiveDeck> {
  const decks = new Set<ActiveDeck>();
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (b.respawnTimer <= 0 && !b.inLaunchLane) {
      decks.add(b.y < DECK_SPLIT_Y ? 'upper' : 'lower');
    }
  }
  return decks;
}

/**
 * Finds the next alive, non-broken enemy residing on one of `activeBallDecks`.
 * When multiball occupies both decks simultaneously, prioritizes `preferredDeck` (camera.activeDeck).
 */
export function findNextEligibleEnemyIndexOnDecks(
  enemies: readonly SimEnemy[],
  startAfter: number,
  activeBallDecks: ReadonlySet<ActiveDeck>,
  preferredDeck: ActiveDeck,
): number {
  const len = enemies.length;
  if (len === 0 || activeBallDecks.size === 0) return -1;

  if (activeBallDecks.size > 1) {
    for (let offset = 1; offset <= len; offset += 1) {
      const idx = (startAfter + offset) % len;
      const e = enemies[idx];
      if (e?.alive && !e.broken && e.deck === preferredDeck) {
        return idx;
      }
    }
  }

  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (startAfter + offset) % len;
    const e = enemies[idx];
    if (e?.alive && !e.broken && activeBallDecks.has(e.deck)) {
      return idx;
    }
  }
  return -1;
}

export function syncLeaderUltReadyCue(sim: RoomSimulation): void {
  const leader = sim.squad[0];
  if (!leader) return;
  const isReadyNow = leader.energy >= leader.maxEnergy && sim.ultCooldownTimer <= 0;
  if (isReadyNow && !sim.wasLeaderUltReady) {
    sim.wasLeaderUltReady = true;
    sim.eventBus.push(
      'skill-ready',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.52,
      100,
      0,
      leader.creatureId,
    );
  } else if (!isReadyNow) {
    sim.wasLeaderUltReady = false;
  }
}

/**
 * Computes the effective Leader ultimate charge efficiency using additive stacking
 * (Star element + support `ult_charge_boost` + Rank bonus) hard-capped at +60% (1.6x).
 */
export function getEffectiveUltChargeMultiplier(sim: RoomSimulation): number {
  const starBonus = Math.max(0, sim.starChargeMult - 1);
  const supportBonus = Math.max(0, sim.supportUltChargeMult - 1);
  const rankBonus = Math.max(0, getRankChargeMultiplier(sim.rankLevel) - 1);
  const totalBonus = Math.min(MAX_ULT_CHARGE_RATE_BONUS, starBonus + supportBonus + rankBonus);
  return 1 + totalBonus;
}

/**
 * Concentrates all battle energy into the single Leader Ultimate gauge (squad[0]),
 * scaled by additive capped charge efficiency (<= 1.6x) and multiball 0.6x dampening.
 * Blocked during the 3s post-cast charge lock (`ultChargeLockTimer > 0`).
 * Emits a one-shot `'skill-ready'` cue when full AND off cooldown.
 */
export function addSquadEnergy(sim: RoomSimulation, baseGain: number): void {
  if (baseGain <= 0 || sim.ultChargeLockTimer > 0) return;
  const leader = sim.squad[0];
  if (!leader) {
    sim.energy = 0;
    return;
  }
  const multiballScale = sim.world.balls.length > 1 ? MULTIBALL_CHARGE_MULTIPLIER : 1;
  const gain = baseGain * getEffectiveUltChargeMultiplier(sim) * multiballScale;
  leader.energy = Math.min(leader.maxEnergy, leader.energy + gain);
  sim.energy = Math.min(100, Math.floor((leader.energy / leader.maxEnergy) * 100));
  syncLeaderUltReadyCue(sim);

  // Briefly flash ult_charge_boost support badges on significant charge gains (throttled)
  if (baseGain >= 4 && sim.supportUltChargeMult > 1) {
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'ult_charge_boost' && p.cooldownTimer <= 0) {
        p.procFlashTimer = 0.7;
        p.cooldownTimer = 2.0;
        p.procCount += 1;
      }
    }
  }
}

/**
 * Triggers 2-ball Multiball from the specified playfield position (never entering launch lane).
 * Enforces the global MAX_ACTIVE_BALLS (2) hard cap: if already at 2 balls, refreshes the 8s
 * bottom shield and pulses +25 leader ultimate energy instead.
 */
export function triggerMultiball(
  sim: RoomSimulation,
  spawnX: number,
  spawnY: number,
  source: 'chest' | 'rank5' = 'chest',
): boolean {
  if (sim.world.balls.length >= MAX_ACTIVE_BALLS) {
    grantBottomShield(sim.world, MULTIBALL_SHIELD_SECONDS);
    addSquadEnergy(sim, MULTIBALL_OVERFLOW_ENERGY);
    sim.eventBus.push(
      'multiball-overflow',
      spawnX,
      spawnY,
      MULTIBALL_OVERFLOW_ENERGY,
      MULTIBALL_SHIELD_SECONDS,
      source,
    );
    return false;
  }

  const dir = sim.combatRng.next() < 0.5 ? -1 : 1;
  const vx = dir * sim.combatRng.range(160, 260);
  const vy = -sim.combatRng.range(520, 680);
  const spawned = spawnExtraBall(sim.world, spawnX, spawnY, vx, vy, MULTIBALL_SHIELD_SECONDS);
  if (!spawned) return false;

  sim.eventBus.push(
    'multiball-start',
    spawnX,
    spawnY,
    sim.world.balls.length,
    MULTIBALL_SHIELD_SECONDS,
    source,
  );
  return true;
}

/**
 * Adds table Rank energy (scaled by support `coin_rank_boost` passives) and triggers
 * Rank Lv.2 -> Lv.5 mechanic evolutions without ever resetting on ball drain.
 */
export function addTableRankEnergy(sim: RoomSimulation, amount: number): void {
  if (amount <= 0 || sim.status !== 'playing') return;
  const exactGain = sim.supportRankMult > 1 ? amount * sim.supportRankMult : amount;
  const total = sim.rankEnergyFraction + exactGain;
  const wholeGain = Math.floor(total + 1e-9);
  sim.rankEnergyFraction = Math.max(0, total - wholeGain);
  if (wholeGain > 0) {
    sim.rankEnergy += wholeGain;
  }
  if (sim.supportRankMult > 1 && amount >= 5) {
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'coin_rank_boost' && p.cooldownTimer <= 0) {
        p.procFlashTimer = 0.7;
        p.cooldownTimer = 2.0;
        p.procCount += 1;
      }
    }
  }
  const nextLevel = computeRankLevelFromEnergy(sim.rankEnergy);
  if (nextLevel <= sim.rankLevel) return;

  for (let lv = sim.rankLevel + 1; lv <= nextLevel; lv += 1) {
    sim.rankLevel = lv;
    for (const mech of sim.mechanics) {
      mech.onRankChange?.(lv);
    }
    sim.eventBus.push(
      'rank-up',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.35,
      lv,
      sim.rankEnergy,
      'rank',
    );

    if (lv >= RANK_MAX_DMG_LEVEL && !sim.rank5MultiballTriggered) {
      sim.rank5MultiballTriggered = true;
      // Upper-deck core spout (166, 278): verified zero-overlap clear point
      triggerMultiball(sim, sim.layout.playfieldCenterX, 278, 'rank5');
    }
  }
}

export function applyTeamDamage(sim: RoomSimulation, amount: number): void {
  if (amount <= 0 || sim.status !== 'playing') return;
  sim.damageTaken += amount;
  sim.teamDamageFlashSeq += 1;
  sim.lastDamageAmount = amount;
  if (sim.mode === 'sandbox') {
    sim.hp = Math.max(10, sim.hp - amount);
    return;
  }
  sim.hp = Math.max(0, sim.hp - amount);
  if (sim.hp <= 0) {
    sim.status = 'defeat';
    sim.eventBus.push('room-failed', sim.layout.playfieldCenterX, sim.layout.height * 0.5, 0);
  }
}

export function requestDiverterOpen(sim: RoomSimulation, reasonCode: 0 | 1 | 2): void {
  const diverter = sim.diverter;
  const def = sim.layout.diverter;
  if (!diverter || !def) return;
  if (diverter.activeState !== 'orbit') return;
  const wasAlreadyDesired = diverter.desiredState === 'divert';
  diverter.desiredState = 'divert';
  diverter.activeTimer = DIVERTER_ACTIVE_DURATION;
  if (!wasAlreadyDesired) {
    sim.eventBus.push(
      'diverter-open',
      def.pivot.x,
      def.pivot.y,
      diverter.charge,
      reasonCode,
      def.id,
    );
  }
}
