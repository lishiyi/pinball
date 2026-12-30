import { describe, expect, it } from 'vitest';
import { HP_PER_HALF_HEART } from '../data/biomes';
import {
  CREATURES,
  FULL_SQUAD_CAPTURE_FALLBACK_COINS,
  HEART_SUSTAIN_OVERFLOW_COINS_PER_HALF_HEART,
  MAX_SKILL_LEVEL,
  SAME_ELEMENT_SYNERGY_BALL_BONUS,
} from '../data/creatures';
import {
  DECK_SPLIT_Y,
  MANUAL_DECK_OVERRIDE_SECONDS,
  UPPER_BALLISTA_POST_FIRE_HOLD,
} from '../engine/cameraController';
import { addSquadEnergy, getEffectiveUltChargeMultiplier } from '../engine/simulation/coreHelpers';
import { MAX_ULT_CHARGE_RATE_BONUS } from '../engine/simulation/types';
import {
  createRoomSimulation,
  getRoomHudSnapshot,
  requestCameraDeckOverride,
  stepRoomFrame,
  triggerLeaderUltimate,
  triggerMultiball,
  triggerSquadSkill,
} from '../engine/tableSimulation';

const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('tableSimulation — multiball camera focus, manual override & same-deck ultimate', () => {
  it('auto-focuses upper deck when split multiball has upper-only enemies and fires Leader Ultimate strictly on upper deck', () => {
    const sim = createRoomSimulation(640, 42, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'dew_slime', 'moss_golem'],
    });

    // Put main ball in upper deck and spawn a second real ball in lower deck
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 170;
    sim.world.ball.y = 260;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = -40;

    triggerMultiball(sim, 170, 920);
    const secondBall = sim.world.balls[1]!;
    secondBall.inLaunchLane = false;
    secondBall.atPlungerRest = false;
    secondBall.isGhost = false;
    secondBall.x = 170;
    secondBall.y = 920;
    secondBall.vx = 0;
    secondBall.vy = 40;

    // Eliminate all lower-deck enemies so only upper-deck enemies remain alive
    for (const enemy of sim.enemies) {
      if (enemy.deck === 'lower') {
        enemy.alive = false;
        enemy.hp = 0;
        enemy.collider.active = false;
      }
    }
    const upperEnemies = sim.enemies.filter((e) => e.alive && e.deck === 'upper');
    expect(upperEnemies.length).toBeGreaterThan(0);

    // Step simulation: camera switches to upper deck despite lower real ball
    sim.camera.switchCooldown = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.camera.activeDeck).toBe('upper');

    const hud = getRoomHudSnapshot(sim);
    expect(hud.upperBallCount).toBe(1);
    expect(hud.lowerBallCount).toBe(1);
    expect(hud.activeDeck).toBe('upper');
    expect(hud.leaderUltimate?.hasValidTarget).toBe(true);

    // Charge leader ultimate to full and fire: must damage upper enemy and never touch lower deck
    const hpBefore = upperEnemies.map((e) => e.hp);
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    sim.energy = 100;
    sim.ultCooldownTimer = 0;

    const fired = triggerSquadSkill(sim, 0);
    expect(fired).toBe(true);
    const hpAfter = upperEnemies.map((e) => e.hp);
    expect(hpAfter.some((hp, idx) => hp < hpBefore[idx]!)).toBe(true);
  });

  it('locks camera deck for 4.5s via requestCameraDeckOverride and auto-clears when that deck empties', () => {
    const sim = createRoomSimulation(640, 77, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });

    // Place 1 real ball in upper deck and 1 real ball in lower deck (with lower enemies alive)
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 170;
    sim.world.ball.y = 280;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;

    triggerMultiball(sim, 170, 940);
    const lowerBall = sim.world.balls[1]!;
    lowerBall.inLaunchLane = false;
    lowerBall.atPlungerRest = false;
    lowerBall.isGhost = false;
    lowerBall.x = 170;
    lowerBall.y = 940;
    lowerBall.vx = 0;
    lowerBall.vy = 0;

    // Request manual lock to upper deck
    expect(requestCameraDeckOverride(sim, 'upper')).toBe(true);
    expect(sim.cameraManualOverrideDeck).toBe('upper');
    expect(sim.cameraManualOverrideTimer).toBeCloseTo(MANUAL_DECK_OVERRIDE_SECONDS, 3);
    expect(sim.camera.activeDeck).toBe('upper');

    // Step 1 frame: stays locked on upper even though lower enemies are alive
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.camera.activeDeck).toBe('upper');
    expect(sim.cameraManualOverrideDeck).toBe('upper');
    expect(sim.cameraManualOverrideTimer).toBeLessThan(MANUAL_DECK_OVERRIDE_SECONDS);

    // Move the upper ball into lower deck -> manual override must auto-clear
    sim.world.ball.y = DECK_SPLIT_Y + 140;
    sim.world.ball.vy = 420;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.cameraManualOverrideDeck).toBeNull();
    expect(sim.cameraManualOverrideTimer).toBe(0);
    expect(sim.camera.activeDeck).toBe('lower');

    // Refuses to lock onto an empty deck
    expect(requestCameraDeckOverride(sim, 'upper')).toBe(false);
  });

  it('locks camera on upper deck during Upper Ballista capture and holds for 0.8s after firing', () => {
    const sim = createRoomSimulation(640, 101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    expect(sim.layout.upperBallista).not.toBeNull();
    expect(sim.upperBallista).not.toBeNull();
    const ballistaDef = sim.layout.upperBallista!;
    const ballistaState = sim.upperBallista!;

    // Split multiball: upper ball captured in ballista, lower ball active on lower deck
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = ballistaDef.pos.x;
    sim.world.ball.y = ballistaDef.pos.y;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;
    sim.world.ball.ballistaCaptured = true;
    ballistaState.capturedBallId = sim.world.ball.id;
    ballistaState.loadTimer = 0;
    ballistaState.inputGraceTimer = 0;
    ballistaState.aimTimer = 0.2;

    triggerMultiball(sim, 170, 950);
    const lowerBall = sim.world.balls[1]!;
    lowerBall.inLaunchLane = false;
    lowerBall.atPlungerRest = false;
    lowerBall.isGhost = false;
    lowerBall.x = 170;
    lowerBall.y = 950;
    lowerBall.vx = 0;
    lowerBall.vy = 0;

    // Force lower deck + active cooldown first, then step: ballista capture breaks cooldown -> upper
    sim.camera.activeDeck = 'lower';
    sim.camera.switchCooldown = 0.8;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.camera.activeDeck).toBe('upper');
    expect(getRoomHudSnapshot(sim).upperBallistaCaptured).toBe(true);

    // Fire ballista with flipper rising edge -> sets 0.8s post-fire timer and holds upper deck
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: false, plungerHeld: false });
    expect(ballistaState.capturedBallId).toBeNull();
    expect(sim.upperBallistaPostFireTimer).toBeGreaterThan(UPPER_BALLISTA_POST_FIRE_HOLD - 0.05);
    expect(sim.camera.activeDeck).toBe('upper');
  });

  it('applies same-element +8% strictly to ballDirect damage and enforces global 1.6x cap on tri-element charge', () => {
    const simSame = createRoomSimulation(640, 201, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'flame_cub', 'bubble_otter'],
    });
    expect(simSame.synergyBallDirectBonus).toBe(SAME_ELEMENT_SYNERGY_BALL_BONUS);

    const baseCtx = {
      baseAtk: 100,
      impactSpeed: 500,
      attackerElement: 'fire' as const,
      defenderElement: 'water' as const,
      combo: 0,
      isBroken: false,
    };
    const withoutSynergy = simSame.pipeline.computeDamage(baseCtx);
    const withSynergy = simSame.pipeline.computeDamage({
      ...baseCtx,
      synergyBallDirectBonus: simSame.synergyBallDirectBonus,
    });
    expect(withSynergy.damage).toBeGreaterThan(withoutSynergy.damage);
    expect(withSynergy.modifierMult).toBeCloseTo(
      withoutSynergy.modifierMult * (1 + SAME_ELEMENT_SYNERGY_BALL_BONUS),
      4,
    );

    // Skill hits must ignore synergyBallDirectBonus
    const skillWithout = simSame.pipeline.computeDamage({ ...baseCtx, isSkill: true });
    const skillWith = simSame.pipeline.computeDamage({
      ...baseCtx,
      isSkill: true,
      synergyBallDirectBonus: simSame.synergyBallDirectBonus,
    });
    expect(skillWith.damage).toBe(skillWithout.damage);

    // Tri-element +10% charge bonus stacks additively and respects global <= 1.6x hard cap
    const starCreature = Object.values(CREATURES).find((c) => c.element === 'star')!;
    const simTri = createRoomSimulation(640, 202, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'bubble_otter', starCreature.id],
      rankLevel: 5,
    });
    expect(simTri.synergyUltChargeBonus).toBeGreaterThan(0);
    simTri.supportUltChargeMult = 1.45;
    expect(getEffectiveUltChargeMultiplier(simTri)).toBeLessThanOrEqual(
      1 + MAX_ULT_CHARGE_RATE_BONUS + 1e-6,
    );
  });

  it('converts heart_sustain full-HP overflow on table clear into +4 coins per 5 HP and flashes passive', () => {
    const sim = createRoomSimulation(640, 203, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
      skillLevels: { ember_fox: 1, bubble_otter: 2, leaf_hedgehog: 1 },
      hp: 100,
      maxHp: 100,
    });
    const sustainPassive = sim.supportPassives.find((p) => p.kind === 'heart_sustain');
    expect(sustainPassive).toBeDefined();
    const expectedOverflowHp = sustainPassive!.effectiveValue;
    expect(expectedOverflowHp % HP_PER_HALF_HEART).toBe(0);

    // Clear all enemies on Wave 3 (Boss) and step one frame to trigger table-clear settlement
    for (const enemy of sim.enemies) {
      enemy.alive = false;
      enemy.hp = 0;
      enemy.collider.active = false;
    }
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    // Trigger checkRoomOrWaveCleared via a 1-damage lethal hit on the first enemy instead
    const boss = sim.enemies[0]!;
    boss.alive = true;
    boss.hp = 1;
    boss.collider.active = true;
    sim.camera.activeDeck = boss.deck;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    sim.energy = 100;
    sim.ultCooldownTimer = 0;
    expect(triggerSquadSkill(sim, 0)).toBe(true);

    expect(sim.status).toBe('victory');
    expect(sim.hp).toBe(sim.maxHp);
    expect(sim.hp % HP_PER_HALF_HEART).toBe(0);
    expect(sim.sustainOverflowCoins).toBe(
      (expectedOverflowHp / HP_PER_HALF_HEART) * HEART_SUSTAIN_OVERFLOW_COINS_PER_HALF_HEART,
    );
    expect(sustainPassive!.procFlashTimer).toBeGreaterThan(0);
  });

  it('grants +1 skill level to lowest non-maxed teammate on full-squad capture, or +8 coins when all maxed', () => {
    const sim = createRoomSimulation(640, 204, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
      skillLevels: { ember_fox: 2, bubble_otter: 1, leaf_hedgehog: 2 },
    });
    const target = sim.enemies.find((e) => e.alive)!;
    target.captureShakeTimer = 0.01;
    target.pendingCaptureSuccess = true;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);

    expect(sim.squad[1]!.skillLevel).toBe(2);
    expect(sim.chestBonusCoins).toBe(0);

    // Max all 3 teammates and capture another enemy -> fallback +8 coins
    for (const m of sim.squad) {
      m.skillLevel = MAX_SKILL_LEVEL;
    }
    const target2 = sim.enemies.find((e) => e.alive)!;
    target2.captureShakeTimer = 0.01;
    target2.pendingCaptureSuccess = true;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);

    expect(sim.chestBonusCoins).toBe(FULL_SQUAD_CAPTURE_FALLBACK_COINS);
  });

  it('flashes break_power on high-speed impact and ult_charge_boost on 50% / 100% energy thresholds', () => {
    const breakCreature = Object.values(CREATURES).find((c) => c.passive.kind === 'break_power')!;
    const chargeCreature = Object.values(CREATURES).find(
      (c) => c.passive.kind === 'ult_charge_boost',
    )!;
    const sim = createRoomSimulation(640, 205, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['bubble_otter', breakCreature.id, chargeCreature.id],
    });
    const chargePassive = sim.supportPassives.find((p) => p.kind === 'ult_charge_boost');
    const breakPassive = sim.supportPassives.find((p) => p.kind === 'break_power');
    expect(chargePassive).toBeDefined();
    expect(breakPassive).toBeDefined();

    // Cross 50% energy -> ult_charge_boost flashes
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy * 0.45;
    addSquadEnergy(sim, sim.squad[0]!.maxEnergy * 0.15);
    expect(chargePassive!.procFlashTimer).toBeGreaterThan(0);

    // Decay flash, then reach 100% -> flashes again
    chargePassive!.procFlashTimer = 0;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy * 0.95;
    addSquadEnergy(sim, sim.squad[0]!.maxEnergy * 0.2);
    expect(chargePassive!.procFlashTimer).toBeGreaterThan(0);

    // High-speed direct collision with lower enemy -> break_power flashes
    const enemy = sim.enemies.find((e) => e.alive && e.deck === 'lower') ?? sim.enemies[0]!;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = enemy.x;
    sim.world.ball.y = enemy.y + enemy.radius + 10;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = -950;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(breakPassive!.procFlashTimer).toBeGreaterThan(0);
  });

  it('blocks empty-deck manual ultimate safely without consuming energy or cooldown and returns directional reason', () => {
    const sim = createRoomSimulation(640, 206, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
    });
    // Leave only upper-deck enemies alive while camera is on lower deck
    for (const enemy of sim.enemies) {
      if (enemy.deck === 'lower') {
        enemy.alive = false;
        enemy.hp = 0;
        enemy.collider.active = false;
      }
    }
    sim.camera.activeDeck = 'lower';
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    sim.energy = 100;
    sim.ultCooldownTimer = 0;

    const resUpper = triggerLeaderUltimate(sim);
    expect(resUpper.triggered).toBe(false);
    expect(resUpper.blockedReason).toBe('no-target-upper');
    expect(sim.squad[0]!.energy).toBe(sim.squad[0]!.maxEnergy);
    expect(sim.ultCooldownTimer).toBe(0);

    // Flip scenario: only lower enemy alive while camera is on upper deck
    for (const enemy of sim.enemies) {
      enemy.alive = enemy.deck === 'lower';
      enemy.hp = enemy.alive ? enemy.maxHp : 0;
      enemy.collider.active = enemy.alive;
    }
    sim.camera.activeDeck = 'upper';
    const resLower = triggerLeaderUltimate(sim);
    expect(resLower.triggered).toBe(false);
    expect(resLower.blockedReason).toBe('no-target-lower');
    expect(sim.squad[0]!.energy).toBe(sim.squad[0]!.maxEnergy);
    expect(sim.ultCooldownTimer).toBe(0);
  });
});
