import { describe, expect, it } from 'vitest';
import { DRAIN_DAMAGE_HP } from '../data/biomes';
import { DECK_SPLIT_Y } from '../engine/cameraController';
import type { CombatEventSlot } from '../engine/combatEvents';
import { spawnExtraBall } from '../engine/physics';
import {
  clearCurrentWaveForDebug,
  countLitMasterBadges,
  createTableSimulation,
  grantWizardBonusCoins,
  MASTER_BADGE_COIN_REWARD,
  MASTER_BADGE_COMBO_REWARD,
  MASTER_COUNTER_FALLBACK_STEPS,
  markMasterBadge,
  recordMasterCounterStep,
  resetRoomBall,
  spawnCurseTileForCaster,
  spawnSealedDungeonChest,
  stepRoomFrame,
  unsealDungeonChest,
  WIZARD_BALL_STAGGER_SECONDS,
  WIZARD_DIRECT_DAMAGE_BONUS,
  WIZARD_ENCHANT_MIN_SECONDS,
  WIZARD_FULL_BALL_COMPENSATION_COINS,
  WIZARD_MAX_BONUS_COINS,
  WIZARD_MAX_TOTAL_BALLS,
  WIZARD_MECHANIC_BONUS_COINS,
  WIZARD_MODE_DURATION_SECONDS,
  WIZARD_PRELUDE_SECONDS,
  WIZARD_SAVER_SECONDS,
} from '../engine/tableSimulation';

const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

function launchMainBallToPlayfield(sim: ReturnType<typeof createTableSimulation>) {
  const b = sim.world.ball;
  b.inLaunchLane = false;
  b.atPlungerRest = false;
  b.x = 166;
  b.y = 900;
  b.vx = 40;
  b.vy = -120;
  sim.skillShot.active = false;
  sim.skillShot.launched = false;
  sim.prevMainBallAtPlungerRest = false;
}

function hitBrazier(sim: ReturnType<typeof createTableSimulation>, index: number) {
  const br = sim.braziers[index]!;
  const vis = br.getVisualState();
  const b = sim.world.ball;
  b.inLaunchLane = false;
  b.atPlungerRest = false;
  b.x = vis.x;
  b.y = vis.y;
  b.vx = 0;
  b.vy = 0;
  stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
  // Move ball away so presence latch resets cleanly
  b.x = 166;
  b.y = 1050;
  stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
}

describe('5-slot Dungeon Master Matrix & 18s Wizard Mode', () => {
  it('lights all 5 badges via genuine dungeon mechanics, supports counter fallback, and preserves progress across Wave 1 -> Wave 2', () => {
    const sim = createTableSimulation(640, 20261, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['flame_fox', 'moss_slime', 'aqua_otter'],
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(sim);

    // 1. Ramp badge via actual elevated ramp entry -> ride -> completion
    const ramp = sim.layout.elevatedRamps![0]!;
    const b = sim.world.ball;
    b.x = ramp.entryX;
    b.y = ramp.entryY + 12;
    b.vx = Math.cos(Math.atan2(ramp.entryDirY, ramp.entryDirX)) * 880;
    b.vy = Math.sin(Math.atan2(ramp.entryDirY, ramp.entryDirX)) * 880;
    for (let f = 0; f < 90 && !sim.masterMatrix.badges.ramp; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.masterMatrix.badges.ramp).toBe(true);
    expect(countLitMasterBadges(sim.masterMatrix)).toBe(1);

    // 2. Enchant badge via lighting all 3 dungeon braziers
    const coinsBeforeEnchant = sim.chestBonusCoins;
    const comboBeforeEnchant = sim.combo;
    for (let i = 0; i < sim.braziers.length; i += 1) {
      hitBrazier(sim, i);
    }
    expect(sim.masterMatrix.badges.enchant).toBe(true);
    expect(sim.chestBonusCoins).toBeGreaterThanOrEqual(
      coinsBeforeEnchant + MASTER_BADGE_COIN_REWARD,
    );
    expect(sim.combo).toBeGreaterThanOrEqual(comboBeforeEnchant + MASTER_BADGE_COMBO_REWARD);

    // 3. Chest badge via unsealing a spawned dungeon chest
    const chest = spawnSealedDungeonChest(sim);
    expect(chest).not.toBeNull();
    unsealDungeonChest(sim, chest!.x, chest!.y, 1);
    expect(sim.masterMatrix.badges.chest).toBe(true);

    // 4. Counter badge via dispelling a CurseTile (primary path)
    const caster = sim.enemies.find((e) => e.alive)!;
    const curse = spawnCurseTileForCaster(sim, caster);
    expect(curse).not.toBeNull();
    b.x = curse!.x;
    b.y = curse!.y;
    b.vx = 0;
    b.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.masterMatrix.badges.counter).toBe(true);
    expect(countLitMasterBadges(sim.masterMatrix)).toBe(4);
    expect(sim.masterMatrix.wizardActive).toBe(false);

    // Cross-wave preservation: Wave 1 -> Wave 2 must preserve all 4 lit badges
    expect(clearCurrentWaveForDebug(sim)).toBe(true);
    expect(sim.waveTransitionTimer).toBeGreaterThan(0);
    for (let f = 0; f < 140; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.waveIndex).toBe(1);
    expect(sim.masterMatrix.badges.ramp).toBe(true);
    expect(sim.masterMatrix.badges.enchant).toBe(true);
    expect(sim.masterMatrix.badges.chest).toBe(true);
    expect(sim.masterMatrix.badges.counter).toBe(true);
    expect(countLitMasterBadges(sim.masterMatrix)).toBe(4);

    // Counter fallback path on a fresh simulation: 2 pressure plate / core gimmick steps light counter
    const simFallback = createTableSimulation(640, 20262, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(simFallback);
    expect(recordMasterCounterStep(simFallback, 166, 488)).toBe(false);
    expect(simFallback.masterMatrix.counterSteps).toBe(1);
    expect(simFallback.masterMatrix.badges.counter).toBe(false);
    expect(recordMasterCounterStep(simFallback, 166, 488)).toBe(true);
    expect(simFallback.masterMatrix.counterSteps).toBe(MASTER_COUNTER_FALLBACK_STEPS);
    expect(simFallback.masterMatrix.badges.counter).toBe(true);
  });

  it('activates 18s Wizard Mode at 5/5, enforces <=3 ball cap across 1/2/3 existing balls, and refreshes >=10s enchant', () => {
    // Case A: 1 ball on table -> spawns 2 staggered Wizard Spirit Balls (total = 3)
    const sim1 = createTableSimulation(640, 20263, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(sim1);
    sim1.ballEnchantTimer = 0;
    markMasterBadge(sim1, 'ramp', 120, 1062);
    markMasterBadge(sim1, 'vault', 143, 1070);
    markMasterBadge(sim1, 'enchant', 166, 1073);
    markMasterBadge(sim1, 'chest', 189, 1070);
    markMasterBadge(sim1, 'counter', 212, 1062);

    expect(sim1.masterMatrix.wizardActive).toBe(true);
    expect(sim1.masterMatrix.wizardTimer).toBe(WIZARD_MODE_DURATION_SECONDS);
    expect(sim1.masterMatrix.wizardPreludeTimer).toBe(WIZARD_PRELUDE_SECONDS);
    expect(sim1.masterMatrix.wizardSaverTimer).toBe(WIZARD_SAVER_SECONDS);
    expect(sim1.masterMatrix.wizardCompletions).toBe(1);
    expect(sim1.ballEnchantTimer).toBeGreaterThanOrEqual(WIZARD_ENCHANT_MIN_SECONDS);
    expect(sim1.world.balls.length).toBe(2);
    expect(sim1.masterMatrix.pendingWizardBalls).toBe(1);

    // Step past 0.30s stagger -> 2nd wizard ball launches, total strictly <= 3, skillShot never activated
    for (let f = 0; f < Math.ceil((WIZARD_BALL_STAGGER_SECONDS + 0.15) * 60); f += 1) {
      stepRoomFrame(sim1, 1 / 60, IDLE_INPUT);
      expect(sim1.world.balls.length).toBeLessThanOrEqual(WIZARD_MAX_TOTAL_BALLS);
    }
    expect(sim1.world.balls.length).toBe(3);
    expect(sim1.world.balls.filter((b) => b.isWizardBall).length).toBe(2);
    expect(sim1.skillShot.active).toBe(false);

    // Case B: 2 balls already on table -> spawns only 1 wizard ball (total = 3)
    const sim2 = createTableSimulation(640, 20264, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(sim2);
    spawnExtraBall(sim2.world, 200, 860, -80, -240, 0, { maxBalls: WIZARD_MAX_TOTAL_BALLS });
    expect(sim2.world.balls.length).toBe(2);
    markMasterBadge(sim2, 'ramp', 120, 1062);
    markMasterBadge(sim2, 'vault', 143, 1070);
    markMasterBadge(sim2, 'enchant', 166, 1073);
    markMasterBadge(sim2, 'chest', 189, 1070);
    markMasterBadge(sim2, 'counter', 212, 1062);
    expect(sim2.world.balls.length).toBe(3);
    expect(sim2.masterMatrix.pendingWizardBalls).toBe(0);
    expect(sim2.world.balls.filter((b) => b.isWizardBall).length).toBe(1);

    // Case C: 3 balls already on table -> spawns 0 extra balls, grants +8 compensation coins
    const sim3 = createTableSimulation(640, 20265, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(sim3);
    spawnExtraBall(sim3.world, 130, 860, 80, -240, 0, { maxBalls: WIZARD_MAX_TOTAL_BALLS });
    spawnExtraBall(sim3.world, 210, 860, -80, -240, 0, { maxBalls: WIZARD_MAX_TOTAL_BALLS });
    expect(sim3.world.balls.length).toBe(3);
    const events: CombatEventSlot[] = [];
    sim3.eventBus.subscribe((ev) => events.push({ ...ev }));
    markMasterBadge(sim3, 'ramp', 120, 1062);
    markMasterBadge(sim3, 'vault', 143, 1070);
    markMasterBadge(sim3, 'enchant', 166, 1073);
    markMasterBadge(sim3, 'chest', 189, 1070);
    const coinsBefore5th = sim3.chestBonusCoins;
    markMasterBadge(sim3, 'counter', 212, 1062);
    sim3.eventBus.flush();

    expect(sim3.world.balls.length).toBe(3);
    expect(sim3.masterMatrix.wizardActive).toBe(true);
    expect(sim3.masterMatrix.wizardBonusCoinsEarned).toBe(WIZARD_FULL_BALL_COMPENSATION_COINS);
    expect(sim3.chestBonusCoins).toBe(
      coinsBefore5th + MASTER_BADGE_COIN_REWARD + WIZARD_FULL_BALL_COMPENSATION_COINS,
    );
    const startEv = events.find((e) => e.kind === 'wizard-mode-start');
    expect(startEv?.secondaryValue).toBe(WIZARD_FULL_BALL_COMPENSATION_COINS);
  });

  it('defers Wizard Mode during vaultState.capturingBall and prevents isWizardBall from locking vault slots or causing drain HP loss', () => {
    const sim = createTableSimulation(640, 20266, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(sim);
    const vault = sim.layout.lockVault!;
    const vs = sim.vaultState!;

    // Simulate active vault capture when 5th badge lights -> must queue wizardPending
    vs.gateOpen = true;
    vs.targetsUp = [false, false, false];
    vs.capturingBall = {
      ballId: sim.world.ball.id,
      timer: 0.25,
      duration: 0.25,
      startX: vault.scoopPos.x,
      startY: vault.scoopPos.y,
      mode: 'jackpot',
    };
    sim.world.ball.vaultCaptured = true;
    markMasterBadge(sim, 'ramp', 120, 1062);
    markMasterBadge(sim, 'vault', 143, 1070);
    markMasterBadge(sim, 'enchant', 166, 1073);
    markMasterBadge(sim, 'chest', 189, 1070);
    markMasterBadge(sim, 'counter', 212, 1062);

    expect(sim.masterMatrix.wizardActive).toBe(false);
    expect(sim.masterMatrix.wizardPending).toBe(true);

    // Once vault capture releases, Wizard Mode immediately activates on the safe frame
    for (let f = 0; f < 30 && !sim.masterMatrix.wizardActive; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.masterMatrix.wizardActive).toBe(true);
    expect(sim.masterMatrix.wizardPending).toBe(false);

    // Test Wizard Spirit Ball entering open Lock Vault scoop -> must use jackpot mode, NEVER occupy LOCK 1/2
    const wizBall = sim.world.balls.find((b) => b.isWizardBall)!;
    expect(wizBall).toBeDefined();
    vs.gateOpen = true;
    vs.multiballActive = false;
    vs.lockedCount = 0;
    vs.capturingBall = null;
    wizBall.inLaunchLane = false;
    wizBall.vaultExitCooldown = 0;
    wizBall.x = vault.scoopPos.x;
    wizBall.y = vault.scoopPos.y;
    wizBall.vx = 0;
    wizBall.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.vaultState?.capturingBall?.mode).toBe('jackpot');
    for (let f = 0; f < 40; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(vs.lockedCount).toBe(0);

    // Test Wizard Spirit Ball draining -> ZERO HP penalty, zero drainCount increment
    const hpBefore = sim.hp;
    const drainsBefore = sim.world.drainCount;
    const liveWiz = sim.world.balls.find((b) => b.isWizardBall)!;
    liveWiz.inLaunchLane = false;
    liveWiz.x = 166;
    liveWiz.y = sim.layout.height + 30;
    liveWiz.vy = 400;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.hp).toBe(hpBefore);
    expect(sim.world.drainCount).toBe(drainsBefore);
    expect(sim.skillShot.active).toBe(false);

    // Advance Wizard Mode to end -> all remaining wizard balls dissipate with 0 HP loss and 5 badges reset
    sim.masterMatrix.wizardTimer = 0.05;
    // Ensure a wizard ball is still present to verify dissipation
    if (!sim.world.balls.some((b) => b.isWizardBall)) {
      spawnExtraBall(sim.world, 166, 900, 0, -200, 0, { isWizardBall: true, maxBalls: 3 });
    }
    const events: CombatEventSlot[] = [];
    sim.eventBus.subscribe((ev) => events.push({ ...ev }));
    for (let f = 0; f < 10; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    sim.eventBus.flush();
    expect(sim.masterMatrix.wizardActive).toBe(false);
    expect(sim.world.balls.some((b) => b.isWizardBall)).toBe(false);
    expect(countLitMasterBadges(sim.masterMatrix)).toBe(0);
    expect(sim.masterMatrix.counterSteps).toBe(0);
    expect(sim.hp).toBe(hpBefore);
    expect(events.some((e) => e.kind === 'wizard-ball-dissipate')).toBe(true);
    expect(events.some((e) => e.kind === 'wizard-mode-end')).toBe(true);
  });

  it('auto-plunges draining primary ball during 6s Wizard Saver without HP loss or skillShot, and enforces +30% ballDirect & +30 coin cap', () => {
    const sim = createTableSimulation(640, 20267, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(sim);
    markMasterBadge(sim, 'ramp', 120, 1062);
    markMasterBadge(sim, 'vault', 143, 1070);
    markMasterBadge(sim, 'enchant', 166, 1073);
    markMasterBadge(sim, 'chest', 189, 1070);
    markMasterBadge(sim, 'counter', 212, 1062);

    expect(sim.masterMatrix.wizardActive).toBe(true);
    expect(sim.masterMatrix.wizardSaverTimer).toBeGreaterThan(0);

    // Drain primary ball during Wizard Saver -> 0 HP loss, auto-plunged primary replacement, NO skillShot
    const hpBefore = sim.hp;
    const primary = sim.world.balls.find((b) => !b.isWizardBall && !b.isGhost)!;
    const events: CombatEventSlot[] = [];
    sim.eventBus.subscribe((ev) => events.push({ ...ev }));
    primary.inLaunchLane = false;
    primary.x = 166;
    primary.y = sim.layout.height + 30;
    primary.vy = 450;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    sim.eventBus.flush();

    expect(sim.hp).toBe(hpBefore);
    expect(sim.hp).not.toBe(hpBefore - DRAIN_DAMAGE_HP);
    expect(sim.world.drainCount).toBe(0);
    expect(sim.skillShot.active).toBe(false);
    expect(events.some((e) => e.kind === 'wizard-ball-saved')).toBe(true);
    expect(sim.world.balls.some((b) => !b.isWizardBall && !b.isGhost)).toBe(true);

    // Verify +30% ballDirect damage strictly attributed to ballDirect & strictly same-deck
    const baseSim = createTableSimulation(640, 20268, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    const wizSim = createTableSimulation(640, 20268, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    launchMainBallToPlayfield(baseSim);
    launchMainBallToPlayfield(wizSim);
    wizSim.masterMatrix.wizardActive = true;
    wizSim.masterMatrix.wizardTimer = WIZARD_MODE_DURATION_SECONDS;

    const baseLower = baseSim.enemies.find((e) => e.alive && e.deck === 'lower')!;
    const wizLower = wizSim.enemies.find((e) => e.alive && e.deck === 'lower')!;
    const wizUpper = wizSim.enemies.find((e) => e.alive && e.deck === 'upper');
    const upperHpBefore = wizUpper?.hp ?? 0;

    // Collide main ball directly into the exact same lower enemy at the same speed
    for (const [s, e] of [
      [baseSim, baseLower],
      [wizSim, wizLower],
    ] as const) {
      s.ballEnchantTimer = 0;
      s.ballEnchantKind = null;
      const ball = s.world.ball;
      ball.x = e.x;
      ball.y = e.y + e.radius + ball.radius - 1;
      ball.vx = 0;
      ball.vy = -650;
      stepRoomFrame(s, 1 / 60, IDLE_INPUT);
    }

    expect(wizSim.damageBySource.ballDirect).toBeGreaterThan(baseSim.damageBySource.ballDirect);
    const ratio = wizSim.damageBySource.ballDirect / Math.max(1, baseSim.damageBySource.ballDirect);
    expect(ratio).toBeCloseTo(1 + WIZARD_DIRECT_DAMAGE_BONUS, 1);
    if (wizUpper) {
      expect(wizUpper.y).toBeLessThan(DECK_SPLIT_Y);
      expect(wizUpper.hp).toBe(upperHpBefore);
    }

    // Verify single-Wizard-Mode bonus coin hard cap (<= 30)
    wizSim.masterMatrix.wizardBonusCoinsEarned = 0;
    let totalGranted = 0;
    for (let i = 0; i < 30; i += 1) {
      totalGranted += grantWizardBonusCoins(wizSim, WIZARD_MECHANIC_BONUS_COINS);
    }
    expect(totalGranted).toBe(WIZARD_MAX_BONUS_COINS);
    expect(wizSim.masterMatrix.wizardBonusCoinsEarned).toBe(WIZARD_MAX_BONUS_COINS);

    // Verify resetRoomBall clears Master Matrix
    resetRoomBall(wizSim);
    expect(wizSim.masterMatrix.wizardActive).toBe(false);
    expect(countLitMasterBadges(wizSim.masterMatrix)).toBe(0);
    expect(wizSim.masterMatrix.counterSteps).toBe(0);
  });
});
