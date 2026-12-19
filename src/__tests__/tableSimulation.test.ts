import { describe, expect, it } from 'vitest';
import { CAMP_HOLE_HEAL_HP, CHEST_BONUS_COINS, CHEST_SHIELD_SECONDS } from '../data/biomes';
import {
  BALL_MULT_HARD_CAP,
  BASE_BREAK_MULTIPLIER,
  CombatPipeline,
  SKILL_MULT_HARD_CAP,
} from '../engine/combatPipeline';
import {
  createTableSimulation,
  DANGER_CHARGE_THRESHOLD,
  getRoomHudSnapshot,
  stepRoomFrame,
  triggerSquadSkill,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('M2.5b 3-stage Table 1 mechanics, capped damage, camp hole, chest, Boss, and cross-deck cues', () => {
  it('enforces M2.5-spec §3.1 capped ball (5.0x) and independent skill (3.5x) multipliers', () => {
    const pipe = new CombatPipeline(['amber_wax', 'star_clover', 'break_hammer']);
    // Extreme stacked modifiers must be hard-capped at 5.0x for ball hits
    pipe.registerModifier({
      id: 'test-huge',
      priority: 100,
      modifyDamageMult: (m) => m * 20,
    });

    const ballHit = pipe.computeDamage({
      baseAtk: 20,
      impactSpeed: 1500,
      attackerElement: 'fire',
      defenderElement: 'leaf',
      combo: 30,
      isBroken: true,
    });
    expect(ballHit.breakMult).toBeCloseTo(BASE_BREAK_MULTIPLIER + 0.25, 5);
    expect(ballHit.damage).toBe(Math.round(20 * BALL_MULT_HARD_CAP));

    // Skill powerMult (e.g. 3.6x at Lv.4) sits outside the 3.5x multiplier cap
    const skillHit = pipe.computeDamage({
      baseAtk: 20,
      impactSpeed: 1000,
      attackerElement: 'fire',
      defenderElement: 'leaf',
      combo: 30,
      isBroken: true,
      isSkill: true,
      skillPowerMult: 3.6,
    });
    expect(skillHit.damage).toBe(Math.round(20 * 3.6 * SKILL_MULT_HARD_CAP));
  });

  it('interrupts & breaks charging enemy in last 30% red danger window via skill or direct hit', () => {
    const sim = createTableSimulation(640, 2026, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
      unlockedCreatureIds: ['ember_fox'],
    });

    const target = sim.enemies[0]!;
    target.chargeProgress = DANGER_CHARGE_THRESHOLD + 0.08;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;

    // Triggering squad skill interrupts danger-window enemy immediately
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(target.broken).toBe(true);
    expect(target.chargeProgress).toBe(0);
  });

  it('heals +12 HP once per stage in warm camp hole, then dims & instant-ejects with +5 energy only', () => {
    const sim = createTableSimulation(640, 3100, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 60,
      maxHp: 100,
    });
    const hole = sim.layout.campHole!;
    const ball = sim.world.ball;

    // First entry -> holds 0.4s, heals +12 HP, dims hole
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.campHoleHealedThisStage).toBe(true);
    expect(sim.hp).toBe(60 + CAMP_HOLE_HEAL_HP);
    expect(ball.campHoldTimer).toBeGreaterThan(0);
    expect(sim.world.campHoleInstantEject).toBe(true);

    // Wait out hold & cooldown
    for (let f = 0; f < 160; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }

    // Second entry in same stage -> instant eject (campHoldTimer === 0), NO repeat HP heal, +energy only
    const hpBeforeRepeat = sim.hp;
    const energyBeforeRepeat = sim.squad[0]!.energy;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.campHoleCooldown = 0;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.hp).toBe(hpBeforeRepeat);
    expect(ball.campHoldTimer).toBe(0);
    expect(sim.squad[0]!.energy).toBeGreaterThan(energyBeforeRepeat);
  });

  it('awards Stage 2 chest bonus coins + 8s shield and clears Stage 3 summons immediately when Boss falls', () => {
    // Stage 2 Chest
    const s2 = createTableSimulation(640, 4444, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
    });
    const chest = s2.enemies.find((e) => e.isChest)!;
    expect(chest).toBeDefined();
    chest.hp = 1;
    s2.squad[0]!.energy = s2.squad[0]!.maxEnergy;
    triggerSquadSkill(s2, 0);

    expect(chest.alive).toBe(false);
    expect(s2.chestBonusCoins).toBe(CHEST_BONUS_COINS);
    expect(s2.world.ball.bubbleShieldTimer).toBeGreaterThanOrEqual(CHEST_SHIELD_SECONDS);

    // Stage 3 Boss defeat clears remaining summons immediately
    const s3 = createTableSimulation(640, 5555, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    expect(s3.enemies.length).toBeGreaterThanOrEqual(2);
    const boss = s3.enemies.find((e) => e.isBoss)!;
    boss.hp = 1;
    s3.squad[0]!.energy = s3.squad[0]!.maxEnergy;
    triggerSquadSkill(s3, 0);

    expect(boss.alive).toBe(false);
    expect(s3.enemies.every((e) => !e.alive)).toBe(true);
    expect(s3.status).toBe('victory');
  });

  it('flags cross-deck offscreen enemy charge in HUD snapshot when ball is on lower deck', () => {
    const sim = createTableSimulation(640, 6666, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2, // All Stage 2 enemies are on upper deck
    });
    // Camera starts at lower deck (cameraY = 640); advance enemy charge into danger window
    sim.enemies[0]!.chargeProgress = 0.8;
    const hud = getRoomHudSnapshot(sim);

    expect(hud.activeDeck).toBe('lower');
    expect(hud.chargingEnemyDeck).toBe('upper');
    expect(hud.chargingEnemyOffscreen).toBe(true);
    expect(hud.chargingEnemyDanger).toBe(true);
  });
});
