import { computeSquadWeightedAtk, type ElementType, getElementMultiplier } from '../data/creatures';
import { getRelic, type RelicConfig } from '../data/relics';
import { clamp } from './vector';

export const BASE_COMBO_CAP = 25;
export const COMBO_STEP_BONUS = 0.018;
export const BASE_BREAK_MULTIPLIER = 1.3;
export const SPEED_FACTOR_DIVISOR = 405;
export const SPEED_FACTOR_MIN = 1.05;
export const SPEED_FACTOR_MAX = 2.05;
export const BALL_MULT_HARD_CAP = 5.0;
export const SKILL_MULT_HARD_CAP = 3.5;

export type DamageSource = 'ballDirect' | 'leaderUltimate' | 'assistComboBolt' | 'tableMechanic';

export interface DamageBySourceStats {
  ballDirect: number;
  leaderUltimate: number;
  assistPassive: number;
  assistComboBolt: number;
  tableMechanic: number;
}

export function createDamageBySourceStats(): DamageBySourceStats {
  return {
    ballDirect: 0,
    leaderUltimate: 0,
    assistPassive: 0,
    assistComboBolt: 0,
    tableMechanic: 0,
  };
}

export function recordDamageBySource(
  stats: DamageBySourceStats,
  source: DamageSource,
  amount: number,
): void {
  if (amount <= 0) return;
  stats[source] += amount;
  if (source === 'assistComboBolt') {
    stats.assistPassive += amount;
  }
}

export interface DamageContext {
  readonly baseAtk: number;
  readonly impactSpeed: number;
  readonly attackerElement: ElementType;
  readonly defenderElement: ElementType;
  readonly combo: number;
  readonly isBroken: boolean;
  readonly isSkill?: boolean;
  readonly isBossOrElite?: boolean;
  readonly skillPowerMult?: number;
  readonly rankDmgMult?: number;
  readonly breakPowerBonus?: number;
  readonly isCrit?: boolean;
  readonly enchantBreakCritBonus?: number;
  readonly temperedBonus?: number;
  readonly moltenVulnBonus?: number;
  readonly rampSurgeBonus?: number;
  readonly divertedStrikeBonus?: number;
  readonly campPrepBonus?: number;
  readonly wizardDirectBonus?: number;
  readonly ballistaPierceBonus?: number;
  readonly saucerChargeBonus?: number;
  readonly synergyBallDirectBonus?: number;
  readonly belfryResonanceBonus?: number;
  readonly belfryRedMoonBonus?: number;
  readonly belfryClockworkBonus?: number;
  readonly chronoStasisBonus?: number;
  readonly source?: DamageSource;
}

export interface CombatModifier {
  readonly id: string;
  readonly priority: number;
  /** Returns updated damage multiplier (multiplied cumulatively in priority order). */
  modifyDamageMult?: (currentMult: number, ctx: DamageContext) => number;
}

export interface RelicSummary {
  readonly startShieldSeconds: number;
  readonly freeDrainSavesPerStage: number;
  readonly freeDrainSavesPerRoom: number;
  readonly captureRateBonus: number;
  readonly captureCooldownDelta: number;
  readonly extraEnergyOnCombo: number;
  readonly extraComboCap: number;
  readonly extraPostBattleHeal: number;
  readonly extraStaggerFraction: number;
  readonly breakBonusMult: number;
  readonly coinRewardMult: number;
}

export interface DamageBreakdown {
  readonly damage: number;
  readonly speedFactor: number;
  readonly elementMult: number;
  readonly comboMult: number;
  readonly breakMult: number;
  readonly rankDmgMult: number;
  readonly modifierMult: number;
}

/**
 * Pure, synchronous, priority-sorted combat pipeline implementing M2.5-spec §3.1
 * capped damage formula and pluggable relic modifiers (18 M3 relics).
 */
export class CombatPipeline {
  private readonly modifiers: CombatModifier[] = [];
  readonly relicSummary: RelicSummary;

  constructor(relicIds: readonly string[] = []) {
    let startShieldSeconds = 0;
    let freeDrainSavesPerStage = 0;
    let captureRateBonus = 0;
    let captureCooldownDelta = 0;
    let extraEnergyOnCombo = 0;
    let extraComboCap = 0;
    let extraPostBattleHeal = 0;
    let extraStaggerFraction = 0;
    let breakBonusMult = 0;
    let coinRewardMult = 1;

    const loadedRelics: RelicConfig[] = [];
    for (const id of relicIds) {
      const relic = getRelic(id);
      if (relic) loadedRelics.push(relic);
    }
    loadedRelics.sort((a, b) => a.priority - b.priority);

    for (const relic of loadedRelics) {
      const fx = relic.effects;
      startShieldSeconds += fx.startShieldSeconds ?? 0;
      freeDrainSavesPerStage += fx.freeDrainSavesPerStage ?? fx.freeDrainSavesPerRoom ?? 0;
      captureRateBonus += fx.captureRateBonus ?? 0;
      captureCooldownDelta += fx.captureCooldownDelta ?? 0;
      extraEnergyOnCombo += fx.extraEnergyOnCombo ?? 0;
      extraComboCap += fx.extraComboCap ?? 0;
      extraPostBattleHeal += fx.extraPostBattleHeal ?? 0;
      extraStaggerFraction += fx.extraStaggerFraction ?? 0;
      breakBonusMult += fx.breakBonusMult ?? 0;
      if (fx.coinRewardMult !== undefined) {
        coinRewardMult *= fx.coinRewardMult;
      }

      if (fx.damageMult !== undefined) {
        const mult = fx.damageMult;
        this.registerModifier({
          id: `${relic.id}:damage`,
          priority: relic.priority,
          modifyDamageMult: (cur) => cur * mult,
        });
      }

      if (fx.skillDamageMult !== undefined) {
        const mult = fx.skillDamageMult;
        this.registerModifier({
          id: `${relic.id}:skill-damage`,
          priority: relic.priority + 0.25,
          modifyDamageMult: (cur, ctx) => (ctx.isSkill ? cur * mult : cur),
        });
      }

      if (fx.bossDamageMult !== undefined) {
        const mult = fx.bossDamageMult;
        this.registerModifier({
          id: `${relic.id}:boss-damage`,
          priority: relic.priority + 0.5,
          modifyDamageMult: (cur, ctx) => (ctx.isBossOrElite ? cur * mult : cur),
        });
      }

      if (fx.highComboDamageMult !== undefined && fx.highComboThreshold !== undefined) {
        const mult = fx.highComboDamageMult;
        const threshold = fx.highComboThreshold;
        this.registerModifier({
          id: `${relic.id}:high-combo`,
          priority: relic.priority + 1,
          modifyDamageMult: (cur, ctx) => (ctx.combo >= threshold ? cur * mult : cur),
        });
      }
    }

    this.relicSummary = {
      startShieldSeconds,
      freeDrainSavesPerStage,
      freeDrainSavesPerRoom: freeDrainSavesPerStage,
      captureRateBonus,
      captureCooldownDelta,
      extraEnergyOnCombo,
      extraComboCap,
      extraPostBattleHeal,
      extraStaggerFraction,
      breakBonusMult,
      coinRewardMult,
    };
  }

  registerModifier(mod: CombatModifier): void {
    this.modifiers.push(mod);
    this.modifiers.sort((a, b) => a.priority - b.priority);
  }

  getModifiers(): readonly CombatModifier[] {
    return this.modifiers;
  }

  computeDamage(ctx: DamageContext): DamageBreakdown {
    const speedFactor = ctx.isSkill
      ? (ctx.skillPowerMult ?? 1.6)
      : clamp(ctx.impactSpeed / SPEED_FACTOR_DIVISOR, SPEED_FACTOR_MIN, SPEED_FACTOR_MAX);
    const elementMult = getElementMultiplier(ctx.attackerElement, ctx.defenderElement);
    const comboCap = BASE_COMBO_CAP + this.relicSummary.extraComboCap;
    const comboMult = 1 + Math.min(Math.max(0, ctx.combo), comboCap) * COMBO_STEP_BONUS;
    const breakMult = ctx.isBroken ? BASE_BREAK_MULTIPLIER + this.relicSummary.breakBonusMult : 1;
    const rankDmgMult = ctx.rankDmgMult ?? 1;

    let modifierMult = 1;
    for (let i = 0; i < this.modifiers.length; i += 1) {
      const mod = this.modifiers[i]!;
      if (mod.modifyDamageMult) {
        modifierMult = mod.modifyDamageMult(modifierMult, ctx);
      }
    }
    if (!ctx.isSkill && ctx.breakPowerBonus && ctx.breakPowerBonus > 0) {
      modifierMult *= 1 + ctx.breakPowerBonus;
    }
    if (
      !ctx.isSkill &&
      ctx.enchantBreakCritBonus &&
      ctx.enchantBreakCritBonus > 0 &&
      (ctx.isBroken || ctx.isCrit || elementMult > 1)
    ) {
      modifierMult *= 1 + ctx.enchantBreakCritBonus;
    }
    if (!ctx.isSkill && ctx.temperedBonus && ctx.temperedBonus > 0) {
      modifierMult *= 1 + ctx.temperedBonus;
    }
    if (!ctx.isSkill && ctx.moltenVulnBonus && ctx.moltenVulnBonus > 0) {
      modifierMult *= 1 + ctx.moltenVulnBonus;
    }
    if (!ctx.isSkill && ctx.rampSurgeBonus && ctx.rampSurgeBonus > 0) {
      modifierMult *= 1 + ctx.rampSurgeBonus;
    }
    if (!ctx.isSkill && ctx.divertedStrikeBonus && ctx.divertedStrikeBonus > 0) {
      modifierMult *= 1 + ctx.divertedStrikeBonus;
    }
    if (!ctx.isSkill && ctx.campPrepBonus && ctx.campPrepBonus > 0) {
      modifierMult *= 1 + ctx.campPrepBonus;
    }
    if (!ctx.isSkill && ctx.wizardDirectBonus && ctx.wizardDirectBonus > 0) {
      modifierMult *= 1 + ctx.wizardDirectBonus;
    }
    if (!ctx.isSkill && ctx.ballistaPierceBonus && ctx.ballistaPierceBonus > 0) {
      modifierMult *= 1 + ctx.ballistaPierceBonus;
    }
    if (!ctx.isSkill && ctx.saucerChargeBonus && ctx.saucerChargeBonus > 0) {
      modifierMult *= 1 + ctx.saucerChargeBonus;
    }
    if (!ctx.isSkill && ctx.synergyBallDirectBonus && ctx.synergyBallDirectBonus > 0) {
      modifierMult *= 1 + ctx.synergyBallDirectBonus;
    }
    if (!ctx.isSkill && ctx.belfryResonanceBonus && ctx.belfryResonanceBonus > 0) {
      modifierMult *= 1 + ctx.belfryResonanceBonus;
    }
    if (!ctx.isSkill && ctx.belfryRedMoonBonus && ctx.belfryRedMoonBonus > 0) {
      modifierMult *= 1 + ctx.belfryRedMoonBonus;
    }
    if (!ctx.isSkill && ctx.belfryClockworkBonus && ctx.belfryClockworkBonus > 0) {
      modifierMult *= 1 + ctx.belfryClockworkBonus;
    }
    if (!ctx.isSkill && ctx.chronoStasisBonus && ctx.chronoStasisBonus > 0) {
      modifierMult *= 1 + ctx.chronoStasisBonus;
    }

    const raw = ctx.isSkill
      ? ctx.baseAtk *
        speedFactor *
        Math.min(
          SKILL_MULT_HARD_CAP,
          elementMult * comboMult * breakMult * rankDmgMult * modifierMult,
        )
      : ctx.baseAtk *
        Math.min(
          BALL_MULT_HARD_CAP,
          speedFactor * elementMult * comboMult * breakMult * rankDmgMult * modifierMult,
        );
    const damage = Math.max(1, Math.round(raw));

    return {
      damage,
      speedFactor,
      elementMult,
      comboMult,
      breakMult,
      rankDmgMult,
      modifierMult,
    };
  }
}

export function getSquadBaseAttack(
  squadIds: readonly string[],
  waxMultiplier = 1,
  creatureStars?: Readonly<Record<string, number>>,
): number {
  return computeSquadWeightedAtk(squadIds, waxMultiplier, creatureStars);
}
