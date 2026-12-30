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
import { spawnExtraBall } from '../engine/physics';
import { applyEnemyDamage } from '../engine/simulation/combatSkills';
import { addSquadEnergy, getEffectiveUltChargeMultiplier } from '../engine/simulation/coreHelpers';
import { MAX_ULT_CHARGE_RATE_BONUS } from '../engine/simulation/types';
import {
  CAPTURE_WINDOW_COINS_BONUS,
  CAPTURE_WINDOW_COMBO_BONUS,
  CAPTURE_WINDOW_DURATION,
  CAPTURE_WINDOW_LOWER_POS,
  CAPTURE_WINDOW_MAX_PER_TABLE,
  CAPTURE_WINDOW_RADIUS,
  CAPTURE_WINDOW_UPPER_POS,
  createRoomSimulation,
  getRoomHudSnapshot,
  requestCameraDeckOverride,
  stepRoomFrame,
  triggerLeaderUltimate,
  triggerMultiball,
  triggerSquadSkill,
  tryActivateCaptureWindow,
  unsealDungeonChest,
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

  it('activates a 9s zero-collider Capture Window on elite defeat / chest unseal, ignores ghost balls, caps at 2 per table, and handles join + full-squad growth + expiry', () => {
    // 1. Sub-full squad on Table 4 Stage 2: elite defeat activates upper Capture Window and main ball captures a Table 4 signature pet into squad
    const sim = createRoomSimulation(640, 404, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 2,
      squadIds: ['ember_fox'],
      unlockedCreatureIds: ['ember_fox'],
    });
    const elite = sim.enemies.find((e) => e.isElite && e.alive)!;
    expect(elite).toBeDefined();
    elite.mercyBreakTriggered = true;
    elite.hp = 5;
    applyEnemyDamage(sim, elite, 50, true, 'ballDirect');

    expect(sim.captureWindow.active).toBe(true);
    expect(sim.captureWindow.timer).toBeCloseTo(CAPTURE_WINDOW_DURATION, 3);
    expect(sim.captureWindow.deck).toBe('upper');
    expect(sim.captureWindow.pos).toEqual({
      x: CAPTURE_WINDOW_UPPER_POS.x,
      y: CAPTURE_WINDOW_UPPER_POS.y,
    });
    expect(sim.captureWindow.radius).toBe(CAPTURE_WINDOW_RADIUS);

    // Ghost ball entering the Capture Window must be ignored
    const ghost = spawnExtraBall(
      sim.world,
      sim.captureWindow.pos.x,
      sim.captureWindow.pos.y,
      0,
      0,
      0,
      { isGhost: true, ghostTtl: 6 },
    );
    expect(ghost?.isGhost).toBe(true);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.captureWindow.active).toBe(true);
    expect(sim.captureWindow.triggeredCountThisTable).toBe(0);

    // Main playfield ball entering Capture Window captures immediately (+2 combo, +6 coins, joins squad)
    const coinsBefore = sim.chestBonusCoins;
    const comboBefore = sim.combo;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.elevation = 'playfield';
    sim.world.ball.x = sim.captureWindow.pos.x;
    sim.world.ball.y = sim.captureWindow.pos.y;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);

    expect(sim.captureWindow.active).toBe(false);
    expect(sim.captureWindow.triggeredCountThisTable).toBe(1);
    expect(sim.captureWindow.justCapturedAnim).toBeGreaterThan(0);
    expect(sim.combo).toBeGreaterThanOrEqual(comboBefore + CAPTURE_WINDOW_COMBO_BONUS);
    expect(sim.chestBonusCoins).toBeGreaterThanOrEqual(coinsBefore + CAPTURE_WINDOW_COINS_BONUS);
    expect(sim.squad).toHaveLength(2);
    expect(['cinder_ferret', 'magma_beetle']).toContain(sim.squad[1]!.creatureId);
    expect(sim.supportPassives).toHaveLength(1);

    // Release Upper Saucer hold before testing lower-deck Capture Window
    if (sim.upperSaucer) {
      sim.upperSaucer.capturedBallId = null;
      sim.upperSaucer.holdTimer = 0;
    }

    // 2. Unsealing a lower-deck dungeon chest with no upper enemies alive opens lower Capture Window (166, 945)
    for (const enemy of sim.enemies) {
      if (enemy.deck === 'upper') {
        enemy.alive = false;
        enemy.hp = 0;
        enemy.collider.active = false;
      }
    }
    unsealDungeonChest(sim, 166, 900, 1);
    expect(sim.captureWindow.active).toBe(true);
    expect(sim.captureWindow.deck).toBe('lower');
    expect(sim.captureWindow.pos).toEqual({
      x: CAPTURE_WINDOW_LOWER_POS.x,
      y: CAPTURE_WINDOW_LOWER_POS.y,
    });

    // Capture 2nd pet -> reaches hard cap of CAPTURE_WINDOW_MAX_PER_TABLE (2)
    sim.world.ball.x = sim.captureWindow.pos.x;
    sim.world.ball.y = sim.captureWindow.pos.y;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.captureWindow.triggeredCountThisTable).toBe(CAPTURE_WINDOW_MAX_PER_TABLE);

    // 3rd chest unseal on the same table must NOT re-activate Capture Window
    unsealDungeonChest(sim, 166, 900, 1);
    expect(sim.captureWindow.active).toBe(false);

    // 3. Full-squad growth: Lv.+1 when non-maxed, +8 star coins fallback when all Lv.4, plus 9s auto-expiry
    const fullSim = createRoomSimulation(640, 505, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox', 'cinder_ferret', 'magma_beetle'],
      skillLevels: { ember_fox: 1, cinder_ferret: 2, magma_beetle: 3 },
    });
    expect(tryActivateCaptureWindow(fullSim, 'upper')).toBe(true);
    fullSim.world.ball.inLaunchLane = false;
    fullSim.world.ball.atPlungerRest = false;
    fullSim.world.ball.elevation = 'playfield';
    fullSim.world.ball.x = fullSim.captureWindow.pos.x;
    fullSim.world.ball.y = fullSim.captureWindow.pos.y;
    fullSim.world.ball.vx = 0;
    fullSim.world.ball.vy = 0;
    stepRoomFrame(fullSim, 1 / 60, IDLE_INPUT);
    expect(fullSim.squad[0]!.skillLevel).toBe(2);

    // Max all teammates -> next capture awards +6 window coins + FULL_SQUAD_CAPTURE_FALLBACK_COINS (+8)
    for (const member of fullSim.squad) {
      member.skillLevel = MAX_SKILL_LEVEL;
    }
    if (fullSim.upperSaucer) {
      fullSim.upperSaucer.capturedBallId = null;
      fullSim.upperSaucer.holdTimer = 0;
    }
    const fullCoinsBefore = fullSim.chestBonusCoins;
    expect(tryActivateCaptureWindow(fullSim, 'upper')).toBe(true);
    fullSim.world.ball.x = fullSim.captureWindow.pos.x;
    fullSim.world.ball.y = fullSim.captureWindow.pos.y;
    fullSim.world.ball.vx = 0;
    fullSim.world.ball.vy = 0;
    stepRoomFrame(fullSim, 1 / 60, IDLE_INPUT);
    expect(fullSim.chestBonusCoins).toBeGreaterThanOrEqual(
      fullCoinsBefore + CAPTURE_WINDOW_COINS_BONUS + FULL_SQUAD_CAPTURE_FALLBACK_COINS,
    );

    // Expiry test: after > 9.0s with no ball hit, active becomes false
    const expirySim = createRoomSimulation(640, 606, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    expect(tryActivateCaptureWindow(expirySim, 'upper')).toBe(true);
    for (let f = 0; f < 560; f += 1) {
      stepRoomFrame(expirySim, 1 / 60, IDLE_INPUT);
    }
    expect(expirySim.captureWindow.active).toBe(false);
    expect(expirySim.captureWindow.timer).toBe(0);
  });

  it('auto-activates Lower Launch Diverter ONLY when upper deck is empty and lower deck has alive enemies (25% & 100% pull)', () => {
    for (const chargeTarget of [0.25, 0.75, 1.0]) {
      const sim = createRoomSimulation(640, 2026, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: 1,
        disableBreezeNudge: true,
      });
      const exitDef = sim.layout.lowerLaunchExit!;
      expect(exitDef).toBeDefined();

      // Clear all upper enemies, keep lower enemies alive
      for (const e of sim.enemies) {
        if (e.deck === 'upper') {
          e.hp = 0;
          e.alive = false;
          e.collider.active = false;
        }
      }
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      expect(sim.lowerLaunchDiverter.active).toBe(true);
      expect(getRoomHudSnapshot(sim).lowerLaunchDiverterActive).toBe(true);

      const coinsBefore = sim.chestBonusCoins;
      const comboBefore = sim.combo;

      // Hold plunger until chargeTarget, then release
      while (sim.world.plunger.charge < chargeTarget) {
        stepRoomFrame(sim, 1 / 60, { leftPressed: false, rightPressed: false, plungerHeld: true });
      }
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);

      let divertedEvent: { value: number; speed: number } | null = null;
      sim.eventBus.subscribe((ev) => {
        if (ev.kind === 'lower-launch-divert') {
          divertedEvent = { value: ev.value, speed: ev.secondaryValue };
        }
      });
      let everEnteredUpper = false;
      for (let f = 0; f < 90; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
        if (sim.camera.activeDeck === 'upper') everEnteredUpper = true;
        sim.eventBus.flush();
        if (divertedEvent) break;
      }

      expect(divertedEvent).not.toBeNull();
      expect(sim.world.ball.inLaunchLane).toBe(false);
      expect(sim.world.ball.y).toBeGreaterThan(640);
      expect(divertedEvent!.speed).toBeGreaterThanOrEqual(exitDef.minExitSpeed);
      expect(divertedEvent!.speed).toBeLessThanOrEqual(exitDef.maxExitSpeed);
      expect(everEnteredUpper).toBe(false);
      expect(sim.camera.activeDeck).toBe('lower');

      if (chargeTarget === 0.75) {
        expect(divertedEvent!.value).toBe(1);
        expect(sim.combo).toBeGreaterThanOrEqual(comboBefore + 2);
        expect(sim.chestBonusCoins).toBeGreaterThanOrEqual(coinsBefore + 1);
      } else {
        expect(divertedEvent!.value).toBe(0);
      }
    }
  });

  it('keeps Lower Launch Diverter inactive when upper enemies exist, both decks have enemies, or both decks are empty', () => {
    // Case A: Both decks alive (default Stage 1) -> launches normally to upper deck
    const simBoth = createRoomSimulation(640, 303, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      disableBreezeNudge: true,
    });
    stepRoomFrame(simBoth, 1 / 60, IDLE_INPUT);
    expect(simBoth.lowerLaunchDiverter.active).toBe(false);
    stepRoomFrame(simBoth, 1 / 60, {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
      plungerQuickLaunch: true,
    });
    let reachedUpper = false;
    for (let f = 0; f < 140; f += 1) {
      stepRoomFrame(simBoth, 1 / 60, IDLE_INPUT);
      if (!simBoth.world.ball.inLaunchLane && simBoth.world.ball.y < 640) {
        reachedUpper = true;
        break;
      }
    }
    expect(reachedUpper).toBe(true);

    // Case B: Only upper alive -> inactive
    const simUpperOnly = createRoomSimulation(640, 304, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
      disableBreezeNudge: true,
    });
    for (const e of simUpperOnly.enemies) {
      if (e.deck === 'lower') {
        e.hp = 0;
        e.alive = false;
        e.collider.active = false;
      }
    }
    stepRoomFrame(simUpperOnly, 1 / 60, IDLE_INPUT);
    expect(simUpperOnly.lowerLaunchDiverter.active).toBe(false);

    // Case C: Both decks empty (wave transition) -> inactive
    for (const e of simUpperOnly.enemies) {
      e.hp = 0;
      e.alive = false;
      e.collider.active = false;
    }
    stepRoomFrame(simUpperOnly, 1 / 60, IDLE_INPUT);
    expect(simUpperOnly.lowerLaunchDiverter.active).toBe(false);
  });

  it('never pulls back a launch-lane ball that has already passed triggerY, and blocks free playfield balls from entering the launch lane', () => {
    const sim = createRoomSimulation(640, 405, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      disableBreezeNudge: true,
    });
    const exitDef = sim.layout.lowerLaunchExit!;

    // 1. Place ascending ball ABOVE triggerY (already passed lower exit) while upper enemies die mid-flight
    sim.world.ball.inLaunchLane = true;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = sim.layout.launchLane.centerX;
    sim.world.ball.y = exitDef.triggerY - 40;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = -900;
    for (const e of sim.enemies) {
      if (e.deck === 'upper') {
        e.hp = 0;
        e.alive = false;
        e.collider.active = false;
      }
    }

    let divertedMidFlight = false;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'lower-launch-divert') {
        divertedMidFlight = true;
      }
    });
    for (let f = 0; f < 90; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      sim.eventBus.flush();
      if (!sim.world.ball.inLaunchLane) break;
    }
    expect(divertedMidFlight).toBe(false);
    expect(sim.world.ball.y).toBeLessThan(640);

    // 2. Fire a free playfield ball directly rightward at (dividerX, triggerY) -> strictly blocked by solid divider wall
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = sim.layout.launchLane.dividerX - 24;
    sim.world.ball.y = exitDef.triggerY;
    sim.world.ball.vx = 720;
    sim.world.ball.vy = 0;

    for (let f = 0; f < 10; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      expect(sim.world.ball.inLaunchLane).toBe(false);
      expect(sim.world.ball.x).toBeLessThan(sim.layout.launchLane.dividerX);
    }
    expect(sim.world.ball.vx).toBeLessThan(0);
  });
});
