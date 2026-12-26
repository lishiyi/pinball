import { describe, expect, it } from 'vitest';
import { HP_PER_HALF_HEART } from '../data/biomes';
import {
  COLLECTIBLE_CREATURE_IDS,
  CREATURES,
  type CreaturePassiveKind,
  getCreature,
  getPassiveEffectiveValue,
  getPassiveFirstDrainMitigation,
  getPassiveMaxRankBallDmgBonus,
  getPassiveMechBonusEnergy,
  getPassiveTriggerEvery,
  MAX_SKILL_LEVEL,
  MECH_SYNERGY_COOLDOWN_SECONDS,
  MECH_SYNERGY_EMPTY_DECK_ENERGY,
} from '../data/creatures';
import { buildTableStageEncounter } from '../data/encounters';

const VALID_PASSIVE_KINDS: ReadonlySet<CreaturePassiveKind> = new Set([
  'combo_bolt',
  'ult_charge_boost',
  'break_power',
  'mech_synergy',
  'heart_sustain',
  'coin_rank_boost',
]);

describe('Pokedex creature skills & support passives (src/data/creatures.ts)', () => {
  it('defines a valid structured passive for every creature in CREATURES', () => {
    const entries = Object.values(CREATURES);
    expect(entries.length).toBeGreaterThanOrEqual(COLLECTIBLE_CREATURE_IDS.length);

    for (const c of entries) {
      expect(c.passive, `${c.id} missing passive`).toBeDefined();
      expect(c.passive.id.length).toBeGreaterThan(0);
      expect(c.passive.name.length).toBeGreaterThan(0);
      expect(c.passive.shortLabel.length).toBeGreaterThanOrEqual(2);
      expect(c.passive.shortLabel.length).toBeLessThanOrEqual(4);
      expect(c.passive.description.length).toBeGreaterThan(0);
      expect(VALID_PASSIVE_KINDS.has(c.passive.kind)).toBe(true);
      expect(c.passive.baseValue).toBeGreaterThan(0);
      expect(c.passive.perLevelValue).toBeGreaterThanOrEqual(0);
    }
  });

  it('covers all 6 support passive archetypes across the 21 collectible creatures', () => {
    const seen = new Set<CreaturePassiveKind>();
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      seen.add(getCreature(id).passive.kind);
    }
    for (const kind of VALID_PASSIVE_KINDS) {
      expect(seen.has(kind), `missing passive kind ${kind} in collectible roster`).toBe(true);
    }
  });

  it('keeps all heart_sustain heals, drain mitigations, and active skill heals strictly multiples of 5 HP (0.5 heart)', () => {
    for (const c of Object.values(CREATURES)) {
      expect(c.skill.healAmount % HP_PER_HALF_HEART).toBe(0);

      if (c.passive.kind === 'heart_sustain') {
        expect(c.passive.baseValue % HP_PER_HALF_HEART).toBe(0);
        for (let lv = 1; lv <= MAX_SKILL_LEVEL; lv += 1) {
          const heal = getPassiveEffectiveValue(c.passive, lv);
          const mitigation = getPassiveFirstDrainMitigation(c.passive, lv);
          expect(heal % HP_PER_HALF_HEART, `${c.id} Lv.${lv} heal=${heal}`).toBe(0);
          expect(heal).toBeGreaterThanOrEqual(HP_PER_HALF_HEART);
          expect(mitigation % HP_PER_HALF_HEART, `${c.id} Lv.${lv} mit=${mitigation}`).toBe(0);
        }
      }
    }
  });

  it('scales evolved forms equal or stronger than their base forms in passive performance', () => {
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const base = getCreature(id);
      if (!base.evolvesTo) continue;
      const evolved = getCreature(base.evolvesTo);
      expect(evolved.passive.kind).toBe(base.passive.kind);
      expect(evolved.passive.baseValue).toBeGreaterThanOrEqual(base.passive.baseValue);
      if (base.passive.kind === 'combo_bolt') {
        expect(getPassiveTriggerEvery(evolved.passive, 1)).toBeLessThanOrEqual(
          getPassiveTriggerEvery(base.passive, 1),
        );
      }
    }
  });

  it('strictly improves every collectible creature passive at each upgrade level Lv.1 -> Lv.4', () => {
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      for (let lv = 2; lv <= MAX_SKILL_LEVEL; lv += 1) {
        const prev = getPassiveEffectiveValue(c.passive, lv - 1);
        const curr = getPassiveEffectiveValue(c.passive, lv);
        expect(curr, `${c.id} Lv.${lv - 1}->${lv} passive stalled at ${curr}`).toBeGreaterThan(
          prev,
        );
      }
    }
  });

  it('keeps combo_bolt thresholds at 12/11/10/9 and damage multipliers within 0.55–0.75x baseAtk', () => {
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      if (c.passive.kind !== 'combo_bolt') continue;
      expect([1, 2, 3, 4].map((lv) => getPassiveTriggerEvery(c.passive, lv))).toEqual([
        12, 11, 10, 9,
      ]);
      for (let lv = 1; lv <= MAX_SKILL_LEVEL; lv += 1) {
        const mult = getPassiveEffectiveValue(c.passive, lv);
        expect(mult, `${c.id} Lv.${lv} combo_bolt mult=${mult}`).toBeGreaterThanOrEqual(0.55);
        expect(mult, `${c.id} Lv.${lv} combo_bolt mult=${mult}`).toBeLessThanOrEqual(0.7501);
      }
    }
  });

  it('keeps mech_synergy cooldown at 1.10s, pulse multipliers within 0.58–0.72x, and empty-deck energy at +2', () => {
    expect(MECH_SYNERGY_COOLDOWN_SECONDS).toBeCloseTo(1.1, 5);
    expect(MECH_SYNERGY_EMPTY_DECK_ENERGY).toBe(2);
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      if (c.passive.kind !== 'mech_synergy') continue;
      expect(c.passive.cooldown).toBeCloseTo(MECH_SYNERGY_COOLDOWN_SECONDS, 5);
      for (let lv = 1; lv <= MAX_SKILL_LEVEL; lv += 1) {
        const mult = getPassiveEffectiveValue(c.passive, lv);
        expect(mult, `${c.id} Lv.${lv} mech_synergy mult=${mult}`).toBeGreaterThanOrEqual(0.58);
        expect(mult, `${c.id} Lv.${lv} mech_synergy mult=${mult}`).toBeLessThanOrEqual(0.7201);
        expect(getPassiveMechBonusEnergy(c.passive, lv)).toBe(MECH_SYNERGY_EMPTY_DECK_ENERGY);
      }
    }
  });

  it('grants +6%/+8%/+10%/+12% max-rank ball damage conversion for coin_rank_boost strictly below break_power', () => {
    let minBreakPowerLv1 = Number.POSITIVE_INFINITY;
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      if (c.passive.kind === 'break_power') {
        minBreakPowerLv1 = Math.min(minBreakPowerLv1, getPassiveEffectiveValue(c.passive, 1));
      }
    }
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      if (c.passive.kind !== 'coin_rank_boost') continue;
      expect([1, 2, 3, 4].map((lv) => getPassiveMaxRankBallDmgBonus(c.passive, lv))).toEqual([
        0.06, 0.08, 0.1, 0.12,
      ]);
      expect(getPassiveMaxRankBallDmgBonus(c.passive, MAX_SKILL_LEVEL)).toBeLessThan(
        minBreakPowerLv1,
      );
      expect(c.passive.description).toContain('满 Rank');
    }
  });

  it('covers all 6 passive archetypes and >=2 distinct combo_bolt species in T1/T2 capturable wild pools', () => {
    const t1WildIds = new Set<string>();
    const t2WildIds = new Set<string>();
    for (const stage of [1, 2, 3] as const) {
      for (let v = 0; v < 6; v += 1) {
        for (const s of buildTableStageEncounter(1, stage, v)) {
          if (s.capturable && !s.isBoss && !s.isChest) t1WildIds.add(s.creatureId);
        }
        for (const s of buildTableStageEncounter(2, stage, v)) {
          if (s.capturable && !s.isBoss && !s.isChest) t2WildIds.add(s.creatureId);
        }
      }
    }

    const t1ComboBolt = [...t1WildIds].filter(
      (id) => getCreature(id).passive.kind === 'combo_bolt',
    );
    const t2ComboBolt = [...t2WildIds].filter(
      (id) => getCreature(id).passive.kind === 'combo_bolt',
    );
    const combinedWildIds = new Set([...t1WildIds, ...t2WildIds]);
    const combinedComboBolt = [...combinedWildIds].filter(
      (id) => getCreature(id).passive.kind === 'combo_bolt',
    );
    const combinedKinds = new Set([...combinedWildIds].map((id) => getCreature(id).passive.kind));

    expect(t1ComboBolt.length).toBeGreaterThanOrEqual(1);
    expect(t2ComboBolt.length).toBeGreaterThanOrEqual(1);
    expect(combinedComboBolt.length).toBeGreaterThanOrEqual(2);
    for (const kind of VALID_PASSIVE_KINDS) {
      expect(combinedKinds.has(kind), `T1/T2 wild pool missing passive kind ${kind}`).toBe(true);
    }

    // Table 4 wild pool reuses high-synergy collectible creatures covering combo_bolt, break_power, and mech_synergy
    const t4WildIds = new Set<string>();
    for (const stage of [1, 2, 3] as const) {
      for (let v = 0; v < 6; v += 1) {
        for (const s of buildTableStageEncounter(4, stage, v)) {
          if (s.capturable && !s.isBoss && !s.isChest) t4WildIds.add(s.creatureId);
        }
      }
    }
    const t4Kinds = new Set([...t4WildIds].map((id) => getCreature(id).passive.kind));
    expect(t4Kinds.has('combo_bolt')).toBe(true);
    expect(t4Kinds.has('break_power')).toBe(true);
    expect(t4Kinds.has('mech_synergy')).toBe(true);
  });
});
