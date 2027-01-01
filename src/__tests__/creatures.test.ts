import { describe, expect, it } from 'vitest';
import { getExpeditionTable, HP_PER_HALF_HEART, pickTableWildCapture } from '../data/biomes';
import {
  COLLECTIBLE_CREATURE_IDS,
  COMBO_BOLT_MAX_MULT,
  COMBO_BOLT_MIN_MULT,
  CREATURES,
  type CreaturePassiveKind,
  type CreatureSkillKind,
  FREEZE_CONTROL_DURATIONS,
  formatPassiveDescription,
  formatSkillDescription,
  getCreature,
  getPassiveEffectiveValue,
  getPassiveTriggerEvery,
  getScaledSkillFreezeDuration,
  MAX_SKILL_LEVEL,
  PASSIVE_SHORT_LABELS,
} from '../data/creatures';
import { buildTableStageEncounter } from '../data/encounters';

const VALID_PASSIVE_KINDS: ReadonlySet<CreaturePassiveKind> = new Set([
  'combo_bolt',
  'ult_charge_boost',
  'break_power',
  'heart_sustain',
]);

const VALID_SKILL_KINDS: ReadonlySet<CreatureSkillKind> = new Set([
  'single_snipe',
  'deck_aoe',
  'freeze_control',
]);

describe('Pokedex creature skills & support passives (src/data/creatures.ts)', () => {
  it('enforces 3 combat ultimate archetypes (zero heal) and 4 zero-branch passives with strict copy length caps', () => {
    const entries = Object.values(CREATURES);
    expect(entries.length).toBeGreaterThanOrEqual(COLLECTIBLE_CREATURE_IDS.length);

    for (const c of entries) {
      expect(VALID_SKILL_KINDS.has(c.skill.kind), `${c.id} invalid skill kind`).toBe(true);
      expect('healAmount' in c.skill, `${c.id} still has healAmount`).toBe(false);
      expect('shieldDuration' in c.skill, `${c.id} still has shieldDuration`).toBe(false);
      expect(c.skill.description.length).toBeGreaterThan(0);
      expect(
        c.skill.description.length,
        `${c.id} skill desc "${c.skill.description}" > 14 chars`,
      ).toBeLessThanOrEqual(14);

      expect(c.passive, `${c.id} missing passive`).toBeDefined();
      expect(c.passive.id.length).toBeGreaterThan(0);
      expect(c.passive.name.length).toBeGreaterThan(0);
      expect(VALID_PASSIVE_KINDS.has(c.passive.kind), `${c.id} invalid passive kind`).toBe(true);
      expect(c.passive.shortLabel, `${c.id} wrong shortLabel`).toBe(
        PASSIVE_SHORT_LABELS[c.passive.kind],
      );
      expect(c.passive.shortLabel.length, `${c.id} shortLabel length !== 2`).toBe(2);
      expect(c.passive.description.length).toBeGreaterThan(0);
      expect(
        c.passive.description.length,
        `${c.id} passive desc "${c.passive.description}" > 12 chars`,
      ).toBeLessThanOrEqual(12);
      expect(c.passive.baseValue).toBeGreaterThan(0);
      expect(c.passive.perLevelValue).toBeGreaterThanOrEqual(0);

      for (let lv = 1; lv <= MAX_SKILL_LEVEL; lv += 1) {
        const dynSkill = formatSkillDescription(c.skill, lv);
        const dynPassive = formatPassiveDescription(c.passive, lv);
        expect(dynSkill.length, `${c.id} Lv.${lv} dynSkill="${dynSkill}" > 14`).toBeLessThanOrEqual(
          14,
        );
        expect(
          dynPassive.length,
          `${c.id} Lv.${lv} dynPassive="${dynPassive}" > 12`,
        ).toBeLessThanOrEqual(12);
      }
    }
  });

  it('covers all 3 skill archetypes and all 4 support passives across the 21 collectible creatures', () => {
    const seenPassives = new Set<CreaturePassiveKind>();
    const seenSkills = new Set<CreatureSkillKind>();
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      seenPassives.add(c.passive.kind);
      seenSkills.add(c.skill.kind);
    }
    for (const kind of VALID_PASSIVE_KINDS) {
      expect(seenPassives.has(kind), `missing passive kind ${kind} in collectible roster`).toBe(
        true,
      );
    }
    for (const kind of VALID_SKILL_KINDS) {
      expect(seenSkills.has(kind), `missing skill kind ${kind} in collectible roster`).toBe(true);
    }
  });

  it('enforces exact Lv.1->4 value curves for freeze_control and all 4 passives', () => {
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);

      if (c.skill.kind === 'freeze_control') {
        expect([1, 2, 3, 4].map((lv) => getScaledSkillFreezeDuration(c.skill, lv))).toEqual([
          ...FREEZE_CONTROL_DURATIONS,
        ]);
      } else {
        expect(getScaledSkillFreezeDuration(c.skill, 1)).toBe(0);
      }

      if (c.passive.kind === 'break_power') {
        expect([1, 2, 3, 4].map((lv) => getPassiveEffectiveValue(c.passive, lv))).toEqual([
          0.2, 0.25, 0.3, 0.35,
        ]);
      } else if (c.passive.kind === 'ult_charge_boost') {
        expect([1, 2, 3, 4].map((lv) => getPassiveEffectiveValue(c.passive, lv))).toEqual([
          0.15, 0.2, 0.25, 0.3,
        ]);
      } else if (c.passive.kind === 'combo_bolt') {
        expect([1, 2, 3, 4].map((lv) => getPassiveTriggerEvery(c.passive, lv))).toEqual([
          12, 11, 10, 9,
        ]);
        for (let lv = 1; lv <= MAX_SKILL_LEVEL; lv += 1) {
          const mult = getPassiveEffectiveValue(c.passive, lv);
          expect(mult, `${c.id} Lv.${lv} combo_bolt mult=${mult}`).toBeGreaterThanOrEqual(
            COMBO_BOLT_MIN_MULT,
          );
          expect(mult, `${c.id} Lv.${lv} combo_bolt mult=${mult}`).toBeLessThanOrEqual(
            COMBO_BOLT_MAX_MULT + 0.0001,
          );
        }
      } else if (c.passive.kind === 'heart_sustain') {
        const heals = [1, 2, 3, 4].map((lv) => getPassiveEffectiveValue(c.passive, lv));
        expect(heals).toEqual([5, 10, 15, 20]);
        for (const heal of heals) {
          expect(heal % HP_PER_HALF_HEART).toBe(0);
        }
      }
    }
  });

  it('scales evolved forms equal or stronger than their base forms and strictly improves every passive Lv.1 -> Lv.4', () => {
    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      if (c.evolvesTo) {
        const evolved = getCreature(c.evolvesTo);
        expect(evolved.passive.kind).toBe(c.passive.kind);
        expect(evolved.passive.baseValue).toBeGreaterThanOrEqual(c.passive.baseValue);
        if (c.passive.kind === 'combo_bolt') {
          expect(getPassiveTriggerEvery(evolved.passive, 1)).toBeLessThanOrEqual(
            getPassiveTriggerEvery(c.passive, 1),
          );
        }
      }
      for (let lv = 2; lv <= MAX_SKILL_LEVEL; lv += 1) {
        const prev = getPassiveEffectiveValue(c.passive, lv - 1);
        const curr = getPassiveEffectiveValue(c.passive, lv);
        expect(curr, `${c.id} Lv.${lv - 1}->${lv} passive stalled at ${curr}`).toBeGreaterThan(
          prev,
        );
      }
    }
  });

  it('covers all 4 passive archetypes and >=2 common combo_bolt species in T1/T2 capturable wild pools', () => {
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

    expect(t1ComboBolt.length).toBeGreaterThanOrEqual(2);
    expect(t2ComboBolt.length).toBeGreaterThanOrEqual(2);
    expect(combinedComboBolt.length).toBeGreaterThanOrEqual(3);
    for (const kind of VALID_PASSIVE_KINDS) {
      expect(combinedKinds.has(kind), `T1/T2 wild pool missing passive kind ${kind}`).toBe(true);
    }

    const t4WildIds = new Set<string>();
    for (const stage of [1, 2, 3] as const) {
      for (let v = 0; v < 6; v += 1) {
        for (const s of buildTableStageEncounter(4, stage, v)) {
          if (s.capturable && !s.isBoss && !s.isChest) t4WildIds.add(s.creatureId);
        }
      }
    }
    expect(t4WildIds.has('cinder_ferret')).toBe(true);
    expect(t4WildIds.has('magma_beetle')).toBe(true);
    const t4Kinds = new Set([...t4WildIds].map((id) => getCreature(id).passive.kind));
    expect(t4Kinds.has('combo_bolt')).toBe(true);
    expect(t4Kinds.has('break_power')).toBe(true);

    // Table 4 exclusive wild pets: strict archetype, copy caps, and wildCapturePool registration
    const ferret = getCreature('cinder_ferret');
    const beetle = getCreature('magma_beetle');
    expect(ferret.skill.kind).toBe('single_snipe');
    expect('healAmount' in ferret.skill).toBe(false);
    expect(ferret.skill.description.length).toBeLessThanOrEqual(14);
    expect(ferret.passive.kind).toBe('combo_bolt');
    expect(ferret.passive.shortLabel).toBe('追击');
    expect(ferret.passive.shortLabel.length).toBe(2);
    expect(ferret.passive.description.length).toBeLessThanOrEqual(12);

    expect(beetle.skill.kind).toBe('freeze_control');
    expect('healAmount' in beetle.skill).toBe(false);
    expect(beetle.skill.description.length).toBeLessThanOrEqual(14);
    expect(beetle.passive.kind).toBe('break_power');
    expect(beetle.passive.shortLabel).toBe('重击');
    expect(beetle.passive.shortLabel.length).toBe(2);
    expect(beetle.passive.description.length).toBeLessThanOrEqual(12);

    const t4PoolIds = getExpeditionTable(4).wildCapturePool.map((e) => e.creatureId);
    expect(t4PoolIds).toContain('cinder_ferret');
    expect(t4PoolIds).toContain('magma_beetle');
    const pickedT4 = pickTableWildCapture(4, () => 0.1, new Set(['ember_fox']), ['ember_fox']);
    expect(['cinder_ferret', 'magma_beetle']).toContain(pickedT4);
  });
});
