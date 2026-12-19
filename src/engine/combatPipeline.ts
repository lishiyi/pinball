import { computeSquadWeightedAtk, type ElementType, getElementMultiplier } from '../data/creatures';
import { getRelic, type RelicConfig } from '../data/relics';
import { clamp } from './vector';

export const BASE_COMBO_CAP = 30;
export const COMBO_STEP_BONUS = 0.03;
export const BASE_BREAK_MULTIPLIER = 1.5;
export const SPEED_FACTOR_DIVISOR = 700;
export const SPEED_FACTOR_MIN = 0.7;
export const SPEED_FACTOR_MAX = 1.85;

export interface DamageContext {
  readonly baseAtk: number;
  readonly impactSpeed: number;
  readonly attackerElement: ElementType;
  readonly defenderElement: ElementType;
  readonly combo: number;
  readonly isBroken: boolean;
  readonly isSkill?: boolean;
  readonly skillPowerMult?: number;
}

export interface CombatModifier {
  readonly id: string;
  readonly priority: number;
  /** Returns updated damage multiplier (multiplied cumulatively in priority order). */
  modifyDamageMult?: (currentMult: number, ctx: DamageContext) => number;
}

export interface RelicSummary {
  readonly startShieldSeconds: number;
  readonly freeDrainSavesPerRoom: number;
  readonly captureRateBonus: number;
  readonly captureCooldownDelta: number;
  readonly extraEnergyOnCombo: number;
  readonly extraComboCap: number;
  readonly extraPostBattleHeal: number;
  readonly extraStaggerFraction: number;
  readonly breakBonusMult: number;
}

export interface DamageBreakdown {
  readonly damage: number;
  readonly speedFactor: number;
  readonly elementMult: number;
  readonly comboMult: number;
  readonly breakMult: number;
  readonly modifierMult: number;
}

/**
 * Pure, synchronous, priority-sorted combat pipeline implementing PLAN.md damage formula
 * and pluggable relic modifiers.
 */
export class CombatPipeline {
  private readonly modifiers: CombatModifier[] = [];
  readonly relicSummary: RelicSummary;

  constructor(relicIds: readonly string[] = []) {
    let startShieldSeconds = 0;
    let freeDrainSavesPerRoom = 0;
    let captureRateBonus = 0;
    let captureCooldownDelta = 0;
    let extraEnergyOnCombo = 0;
    let extraComboCap = 0;
    let extraPostBattleHeal = 0;
    let extraStaggerFraction = 0;
    let breakBonusMult = 0;

    const loadedRelics: RelicConfig[] = [];
    for (const id of relicIds) {
      const relic = getRelic(id);
      if (relic) loadedRelics.push(relic);
    }
    loadedRelics.sort((a, b) => a.priority - b.priority);

    for (const relic of loadedRelics) {
      const fx = relic.effects;
      startShieldSeconds += fx.startShieldSeconds ?? 0;
      freeDrainSavesPerRoom += fx.freeDrainSavesPerRoom ?? 0;
      captureRateBonus += fx.captureRateBonus ?? 0;
      captureCooldownDelta += fx.captureCooldownDelta ?? 0;
      extraEnergyOnCombo += fx.extraEnergyOnCombo ?? 0;
      extraComboCap += fx.extraComboCap ?? 0;
      extraPostBattleHeal += fx.extraPostBattleHeal ?? 0;
      extraStaggerFraction += fx.extraStaggerFraction ?? 0;
      breakBonusMult += fx.breakBonusMult ?? 0;

      if (fx.damageMult !== undefined) {
        const mult = fx.damageMult;
        this.registerModifier({
          id: `${relic.id}:damage`,
          priority: relic.priority,
          modifyDamageMult: (cur) => cur * mult,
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
      freeDrainSavesPerRoom,
      captureRateBonus,
      captureCooldownDelta,
      extraEnergyOnCombo,
      extraComboCap,
      extraPostBattleHeal,
      extraStaggerFraction,
      breakBonusMult,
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

    let modifierMult = 1;
    for (let i = 0; i < this.modifiers.length; i += 1) {
      const mod = this.modifiers[i]!;
      if (mod.modifyDamageMult) {
        modifierMult = mod.modifyDamageMult(modifierMult, ctx);
      }
    }

    const raw = ctx.baseAtk * speedFactor * elementMult * comboMult * breakMult * modifierMult;
    const damage = Math.max(1, Math.round(raw));

    return {
      damage,
      speedFactor,
      elementMult,
      comboMult,
      breakMult,
      modifierMult,
    };
  }
}

export function getSquadBaseAttack(squadIds: readonly string[], waxMultiplier = 1): number {
  return computeSquadWeightedAtk(squadIds, waxMultiplier);
}
