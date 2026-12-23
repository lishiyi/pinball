import { describe, expect, it } from 'vitest';
import { HP_PER_HALF_HEART } from '../data/biomes';
import {
  COLLECTIBLE_CREATURE_IDS,
  CREATURES,
  type CreaturePassiveKind,
  getCreature,
  getPassiveEffectiveValue,
  getPassiveFirstDrainMitigation,
  getPassiveTriggerEvery,
  MAX_SKILL_LEVEL,
} from '../data/creatures';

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
});
