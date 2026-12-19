import { describe, expect, it } from 'vitest';
import {
  computeSquadWeightedAtk,
  ELEMENT_ADVANTAGE_MULT,
  ELEMENT_DISADVANTAGE_MULT,
  getElementMultiplier,
  hasStarElementBonus,
  STAR_ELEMENT_ENERGY_BONUS,
} from '../data/creatures';
import {
  CAPTURE_FAIL_COOLDOWN,
  CAPTURE_NEWBIE_FLOOR_RATE,
  CAPTURE_SHAKE_DURATION,
  type CapturableEnemyLike,
  computeCaptureRate,
  evaluateMercyBreak,
  selectCaptureTarget,
} from '../engine/captureSystem';
import { BASE_BREAK_MULTIPLIER, CombatPipeline } from '../engine/combatPipeline';
import { createRoomSimulation, stepRoomFrame } from '../engine/tableSimulation';

function makeMockEnemy(overrides: Partial<CapturableEnemyLike> = {}): CapturableEnemyLike {
  return {
    id: 'e1',
    creatureId: 'slime_drop',
    x: 166,
    y: 120,
    hp: 30,
    maxHp: 100,
    alive: true,
    capturable: true,
    baseCaptureRate: 0.45,
    broken: false,
    mercyBreakTriggered: false,
    captured: false,
    captureCooldown: 0,
    captureShakeTimer: 0,
    ...overrides,
  };
}

describe('M2 CombatPipeline, element triangle, and CaptureSystem invariants', () => {
  it('enforces fire > leaf > water > fire triangle and Star 1.0x +20% charge bonus', () => {
    expect(getElementMultiplier('fire', 'leaf')).toBe(ELEMENT_ADVANTAGE_MULT);
    expect(getElementMultiplier('leaf', 'water')).toBe(ELEMENT_ADVANTAGE_MULT);
    expect(getElementMultiplier('water', 'fire')).toBe(ELEMENT_ADVANTAGE_MULT);

    expect(getElementMultiplier('leaf', 'fire')).toBe(ELEMENT_DISADVANTAGE_MULT);
    expect(getElementMultiplier('water', 'leaf')).toBe(ELEMENT_DISADVANTAGE_MULT);
    expect(getElementMultiplier('fire', 'water')).toBe(ELEMENT_DISADVANTAGE_MULT);

    // Star is always 1.0x offensively and defensively
    for (const el of ['fire', 'water', 'leaf', 'star'] as const) {
      expect(getElementMultiplier('star', el)).toBe(1);
      expect(getElementMultiplier(el, 'star')).toBe(1);
    }

    expect(hasStarElementBonus(['ember_fox', 'slime_drop'])).toBe(false);
    expect(hasStarElementBonus(['ember_fox', 'stardust_hamster'])).toBe(true);
    expect(STAR_ELEMENT_ENERGY_BONUS).toBe(1.2);
  });

  it('computes weighted squad attack and applies priority-sorted relic modifiers deterministically', () => {
    const atk1 = computeSquadWeightedAtk(['ember_fox']);
    const atk3 = computeSquadWeightedAtk(['ember_fox', 'bubble_otter', 'leaf_hedgehog']);
    expect(atk1).toBeGreaterThan(0);
    expect(atk3).toBeGreaterThan(0);

    const basePipe = new CombatPipeline([]);
    const relicPipe = new CombatPipeline(['star_clover', 'amber_wax', 'break_hammer']);

    // Modifiers must be sorted ascending by priority
    const priorities = relicPipe.getModifiers().map((m) => m.priority);
    const sorted = [...priorities].sort((a, b) => a - b);
    expect(priorities).toEqual(sorted);

    const ctx = {
      baseAtk: atk3,
      impactSpeed: 1050,
      attackerElement: 'fire' as const,
      defenderElement: 'leaf' as const,
      combo: 10,
      isBroken: true,
    };

    const baseResult = basePipe.computeDamage(ctx);
    const relicResult = relicPipe.computeDamage(ctx);
    expect(baseResult.breakMult).toBe(BASE_BREAK_MULTIPLIER);
    expect(relicResult.breakMult).toBeGreaterThan(baseResult.breakMult);
    expect(relicResult.damage).toBeGreaterThan(baseResult.damage);
  });

  it('triggers Mercy Break (1 HP protection) once for unlocked wild creatures only', () => {
    const unlocked = new Set<string>(['ember_fox']);
    const wild = makeMockEnemy({ creatureId: 'slime_drop', hp: 18, maxHp: 100 });

    const first = evaluateMercyBreak(wild, 50, unlocked);
    expect(first.triggeredMercy).toBe(true);
    expect(wild.hp - first.finalDamage).toBe(1);

    // Second hit after Mercy Break already triggered kills normally
    const afterMercy = { ...wild, hp: 1, mercyBreakTriggered: true };
    const second = evaluateMercyBreak(afterMercy, 20, unlocked);
    expect(second.triggeredMercy).toBe(false);
    expect(second.finalDamage).toBe(20);

    // Already unlocked creature does NOT trigger Mercy Break
    const unlockedWild = makeMockEnemy({ creatureId: 'ember_fox', hp: 18, maxHp: 100 });
    const third = evaluateMercyBreak(unlockedWild, 50, unlocked);
    expect(third.triggeredMercy).toBe(false);
  });

  it('enforces Capture Ring target lock priority (unlocked > lowest HP ratio > nearest) and newbie floor', () => {
    const unlocked = new Set<string>(['slime_drop']);
    const eUnlockedLow = makeMockEnemy({
      id: 'unlocked-low',
      creatureId: 'slime_drop',
      hp: 5,
      maxHp: 100,
      x: 166,
      y: 190,
    });
    const eNewHigh = makeMockEnemy({
      id: 'new-high',
      creatureId: 'shroom_calf',
      hp: 34,
      maxHp: 100,
      x: 80,
      y: 260,
    });
    const eNewLow = makeMockEnemy({
      id: 'new-low',
      creatureId: 'coal_dragon',
      hp: 10,
      maxHp: 100,
      x: 240,
      y: 260,
    });

    // Priority 1: new beats already-unlocked even with higher HP; Priority 2: among new, lower HP ratio wins
    const picked = selectCaptureTarget([eUnlockedLow, eNewHigh, eNewLow], 166, 198, unlocked);
    expect(picked?.id).toBe('new-low');

    // Newbie guarantee on Floor 1 first 2 battles with squadSize < 3
    const newbieRate = computeCaptureRate(eNewHigh, {
      floor: 1,
      roomsClearedThisRun: 0,
      squadSize: 1,
    });
    expect(newbieRate).toBeGreaterThanOrEqual(CAPTURE_NEWBIE_FLOOR_RATE);
  });

  it('rotates shared single-enemy action queue and resolves capture shake without freezing ball', () => {
    const sim = createRoomSimulation(600, 777, {
      mode: 'dungeon',
      roomType: 'normal',
      floor: 1,
      step: 1,
      squadIds: ['ember_fox', 'stardust_hamster'],
      unlockedCreatureIds: ['ember_fox'],
      autoFlipperBot: false,
    });

    // Launch ball manually into open playfield away from bumpers/enemies
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 166;
    sim.world.ball.y = 460;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = -120;

    // Only enemy[activeEnemyIndex] should accumulate chargeProgress
    const initialIdx = sim.activeEnemyIndex;
    for (let f = 0; f < 30; f += 1) {
      stepRoomFrame(sim, 1 / 60, { leftPressed: false, rightPressed: false, plungerHeld: false });
    }
    expect(sim.enemies[initialIdx]!.chargeProgress).toBeGreaterThan(0);
    for (let i = 0; i < sim.enemies.length; i += 1) {
      if (i !== initialIdx) {
        expect(sim.enemies[i]!.chargeProgress).toBe(0);
      }
    }

    // Trigger failed capture shake -> 4s cooldown without healing
    const target = sim.enemies[0]!;
    target.hp = 10;
    target.captureShakeTimer = CAPTURE_SHAKE_DURATION;
    target.pendingCaptureSuccess = false;
    const prevBallY = sim.world.ball.y;

    for (let f = 0; f < 60; f += 1) {
      stepRoomFrame(sim, 1 / 60, { leftPressed: false, rightPressed: false, plungerHeld: false });
    }
    expect(sim.world.ball.y).not.toBe(prevBallY); // Ball was never frozen
    expect(target.hp).toBe(10); // No healing on escape
    expect(target.captureCooldown).toBeGreaterThan(CAPTURE_FAIL_COOLDOWN - 0.5);
  });
});
