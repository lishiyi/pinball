import { describe, expect, it } from 'vitest';
import { generateFloorMap, getSelectableNodeIds } from '../game/mapGenerator';
import { createSeededRng, deriveSeed } from '../game/prng';

describe('M2 5-step branching map generator invariants', () => {
  it('strictly obeys PLAN.md §5 node distribution and connectivity rules across 100 seeds', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const map = generateFloorMap(seed * 7919, 1);

      expect(map.steps).toHaveLength(5);

      // Step 1: 2 entrance nodes, all normal
      const step1 = map.steps[0]!;
      expect(step1).toHaveLength(2);
      for (const n of step1) {
        expect(n.type).toBe('normal');
      }

      // Step 2: 2–3 nodes, never elite, never bonfire, never boss
      const step2 = map.steps[1]!;
      expect(step2.length).toBeGreaterThanOrEqual(2);
      expect(step2.length).toBeLessThanOrEqual(3);
      for (const n of step2) {
        expect(n.type === 'normal' || n.type === 'treasure').toBe(true);
      }

      // Step 3: 2–3 nodes, unlocks elite (>= 1 elite)
      const step3 = map.steps[2]!;
      expect(step3.length).toBeGreaterThanOrEqual(2);
      expect(step3.length).toBeLessThanOrEqual(3);
      expect(step3.some((n) => n.type === 'elite')).toBe(true);

      // Step 4: 2–3 nodes, at least 1 bonfire, EVERY Step 3 node has an edge to a Step 4 bonfire
      const step4 = map.steps[3]!;
      expect(step4.length).toBeGreaterThanOrEqual(2);
      expect(step4.length).toBeLessThanOrEqual(3);
      const step4BonfireIds = new Set(step4.filter((n) => n.type === 'bonfire').map((n) => n.id));
      expect(step4BonfireIds.size).toBeGreaterThanOrEqual(1);
      for (const s3Node of step3) {
        expect(s3Node.nextIds.some((id) => step4BonfireIds.has(id))).toBe(true);
      }

      // Step 5: single converging boss node
      const step5 = map.steps[4]!;
      expect(step5).toHaveLength(1);
      expect(step5[0]!.type).toBe('boss');
      for (const s4Node of step4) {
        expect(s4Node.nextIds).toEqual([step5[0]!.id]);
      }

      // Total treasure rooms across entire floor <= 1
      const allNodes = map.steps.flat();
      const treasureCount = allNodes.filter((n) => n.type === 'treasure').length;
      expect(treasureCount).toBeLessThanOrEqual(1);

      // Forward & backward connectivity: every node in step s<5 has >=1 outgoing, every node s>1 has >=1 incoming
      for (let s = 0; s < 4; s += 1) {
        const cur = map.steps[s]!;
        const next = map.steps[s + 1]!;
        for (const n of cur) {
          expect(n.nextIds.length).toBeGreaterThanOrEqual(1);
        }
        for (const target of next) {
          expect(cur.some((src) => src.nextIds.includes(target.id))).toBe(true);
        }
      }

      // Selectable entrance nodes before clearing any node match Step 1
      expect(getSelectableNodeIds(map, null)).toEqual(step1.map((n) => n.id));
    }
  });

  it('is 100% deterministic for identical seed and isolated from combat PRNG streams', () => {
    const mapA = generateFloorMap(424242, 1);

    // Roll unrelated combat PRNG streams heavily
    const combatRng = createSeededRng(deriveSeed(424242, 1, 'f1-s1-c0', 'combat'));
    for (let i = 0; i < 50; i += 1) combatRng.next();

    const mapB = generateFloorMap(424242, 1);
    expect(mapA).toEqual(mapB);
  });
});
