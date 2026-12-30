import { describe, expect, it } from 'vitest';
import { CONFIRM_GUARD_DELAY_MS } from '../components/uiUtils';
import {
  BrazierMechanic,
  MyceliumRingMechanic,
  PressurePlateMechanic,
  RuneGateMechanic,
  SpinnerMechanic,
  StarRolloverMechanic,
} from '../engine/mechanics/builtInMechanics';
import {
  createRoomSimulation,
  createTableSimulation,
  spawnSealedDungeonChest,
  stepRoomFrame,
  triggerSquadSkill,
  unsealDungeonChest,
} from '../engine/tableSimulation';
import { createInitialSaveWithStarter, startNewRun } from '../game/progression';
import { decodeSaveCode } from '../game/saveCodec';
import {
  MAX_CORRUPT_BACKUPS,
  MAX_SAVE_BACKUPS,
  SAVE_STORAGE_KEY,
  SaveManager,
} from '../game/saveManager';
import { migrateSave } from '../game/saveMigrations';
import type { StorageAdapter } from '../game/storageAdapter';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

function createMemoryStorage(options?: { failWrites?: boolean }): {
  storage: StorageAdapter;
  store: Map<string, string>;
  setFailWrites: (fail: boolean) => void;
} {
  const store = new Map<string, string>();
  let failWrites = options?.failWrites ?? false;
  const storage: StorageAdapter = {
    async getItem(key) {
      return store.get(key) ?? null;
    },
    async setItem(key, value) {
      if (failWrites) return false;
      store.set(key, value);
      return true;
    },
    async removeItem(key) {
      if (failWrites) return false;
      store.delete(key);
      return true;
    },
    async keys() {
      return [...store.keys()];
    },
  };
  return {
    storage,
    store,
    setFailWrites: (fail: boolean) => {
      failWrites = fail;
    },
  };
}

describe('First-batch audit fixes (P0 + core P1 + engine bugfixes)', () => {
  it('decouples extraEnergyOnCombo from non-combo gains & Spinner ticks and caps Spinner per-spin energy', () => {
    const relicIds = ['combo_bell', 'spark_feather', 'nebula_crown']; // +5 extraEnergyOnCombo total

    // 1. Non-combo treasure chest burst must NOT receive extraEnergyOnCombo
    const baseChestSim = createTableSimulation(640, 9101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      relicIds: [],
    });
    const relicChestSim = createTableSimulation(640, 9101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      relicIds,
    });
    unsealDungeonChest(baseChestSim, 166, 860, 1);
    unsealDungeonChest(relicChestSim, 166, 860, 1);
    expect(relicChestSim.squad[0]!.energy).toBeCloseTo(baseChestSim.squad[0]!.energy, 5);

    // 2. Spinner ticks must NOT trigger extraEnergyOnCombo per tick AND must cap base energy per spin
    const baseSpinSim = createTableSimulation(640, 9102, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
      relicIds: [],
    });
    const relicSpinSim = createTableSimulation(640, 9102, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
      relicIds,
    });

    for (const sim of [baseSpinSim, relicSpinSim]) {
      const sp = sim.spinners[0]!;
      sp.pendingTicks = 18;
      sp.spinVelocity = 45;
      sim.world.ball.inLaunchLane = false;
      sim.world.ball.atPlungerRest = false;
      for (let f = 0; f < 360 && sp.pendingTicks > 0; f += 1) {
        sim.world.ball.x = 166;
        sim.world.ball.y = 480;
        sim.world.ball.vx = 0;
        sim.world.ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
      expect(sp.pendingTicks).toBe(0);
    }

    // Both receive the exact same capped energy (<= 6 base * multipliers) without per-tick relic explosion
    expect(relicSpinSim.squad[0]!.energy).toBeCloseTo(baseSpinSim.squad[0]!.energy, 5);
    expect(relicSpinSim.squad[0]!.energy).toBeLessThanOrEqual(6.01);

    // 3. Overdrive spinner spin cap stays bounded at <= 6 base energy (Overdrive doubles combo/rank, NOT ult energy)
    const odSim = createTableSimulation(640, 9103, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
      relicIds,
    });
    odSim.overdriveTimer = 8;
    const odSp = odSim.spinners[0]!;
    odSp.pendingTicks = 18;
    odSp.spinVelocity = 45;
    odSim.world.ball.inLaunchLane = false;
    odSim.world.ball.atPlungerRest = false;
    for (let f = 0; f < 360 && odSp.pendingTicks > 0; f += 1) {
      odSim.world.ball.x = 166;
      odSim.world.ball.y = 480;
      odSim.world.ball.vx = 0;
      odSim.world.ball.vy = 0;
      stepRoomFrame(odSim, 1 / 60, IDLE);
      odSim.eventBus.flush();
    }
    expect(odSp.pendingTicks).toBe(0);
    expect(odSim.squad[0]!.energy).toBeLessThanOrEqual(6.01);

    // 4. Relic combo energy does NOT trigger on single bumper hit, and triggers fixed milestone energy at 10 combos
    const baseBumperSim = createTableSimulation(640, 9104, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      relicIds: [],
    });
    const relicBumperSim = createTableSimulation(640, 9104, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      relicIds,
    });
    const bumper = baseBumperSim.layout.bumpers[0]!;
    const hitBumperOnce = (sim: ReturnType<typeof createTableSimulation>) => {
      sim.world.ball.inLaunchLane = false;
      sim.world.ball.atPlungerRest = false;
      sim.world.ball.x = bumper.x;
      sim.world.ball.y = bumper.y + bumper.radius + sim.world.ball.radius - 1;
      sim.world.ball.vx = 0;
      sim.world.ball.vy = -420;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    };
    hitBumperOnce(baseBumperSim);
    hitBumperOnce(relicBumperSim);
    // Single hit (< 10 combo milestone) grants 0 extra relic energy
    expect(relicBumperSim.squad[0]!.energy - baseBumperSim.squad[0]!.energy).toBeCloseTo(0, 3);

    // Reaching 10 combo hits triggers the milestone bonus once (+16 for all 3 relics: 6 + 4 + 6)
    for (let i = 1; i < 10; i += 1) {
      hitBumperOnce(baseBumperSim);
      hitBumperOnce(relicBumperSim);
    }
    const expectedMilestone = relicBumperSim.pipeline.relicSummary.extraEnergyOnCombo;
    expect(relicBumperSim.squad[0]!.energy - baseBumperSim.squad[0]!.energy).toBeCloseTo(
      expectedMilestone,
      3,
    );
  });

  it('enforces manual-only ultimate (never auto-fires when full) and strict member.energy >= maxEnergy threshold', () => {
    const sim = createTableSimulation(640, 9110, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 166;
    sim.world.ball.y = 480;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;
    sim.camera.activeDeck = 'upper';

    // 99.5% of maxEnergy must NOT be ready manually
    const leader = sim.squad[0]!;
    leader.energy = leader.maxEnergy * 0.995;
    sim.energy = Math.floor((leader.energy / leader.maxEnergy) * 100);
    expect(sim.energy).toBe(99);
    expect(triggerSquadSkill(sim, 0)).toBe(false);

    // Full energy must NOT auto-fire over multiple seconds; instead emits one-shot skill-ready chime
    let skillPulses = 0;
    let skillReadyCount = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-pulse') skillPulses += 1;
      if (ev.kind === 'skill-ready') skillReadyCount += 1;
    });
    leader.energy = leader.maxEnergy;
    for (let f = 0; f < 90; f += 1) {
      sim.world.ball.x = 166;
      sim.world.ball.y = 480;
      sim.world.ball.vx = 0;
      sim.world.ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(skillPulses).toBe(0);
    expect(skillReadyCount).toBe(1);
    expect(leader.energy).toBe(leader.maxEnergy);

    // Manual trigger casts cleanly on activeDeck with targets
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    sim.eventBus.flush();
    expect(skillPulses).toBe(1);
    expect(leader.energy).toBe(0);
  });

  it('reports storage write failures, auto-backups before clear/import (max 3), preserves multi-slot corrupt backups, and imports raw JSON', async () => {
    const { storage, store, setFailWrites } = createMemoryStorage();
    const manager = new SaveManager(storage);

    // 1. Write failure surfaces as `false` instead of silent swallow
    const save1 = createInitialSaveWithStarter('ember_fox');
    setFailWrites(true);
    expect(await manager.save(save1)).toBe(false);
    setFailWrites(false);
    expect(await manager.save(save1)).toBe(true);

    // 2. Auto-backup before clear & import keeps at most MAX_SAVE_BACKUPS (3) recent snapshots
    for (let i = 1; i <= 5; i += 1) {
      const next = {
        ...save1,
        meta: { ...save1.meta, starCoins: i * 10 },
      };
      if (i % 2 === 0) {
        await manager.clear();
        await manager.save(next);
      } else {
        await manager.importSave(next);
      }
    }
    const autoBackups = await manager.listAutoBackups();
    expect(autoBackups.length).toBe(MAX_SAVE_BACKUPS);

    // 3. Raw backup JSON can be decoded directly via decodeSaveCode and migrates cleanly
    const rawJsonBackup = autoBackups[autoBackups.length - 1]!.raw;
    const decodedJson = await decodeSaveCode(`  \n${rawJsonBackup}\n  `);
    expect(decodedJson.ok).toBe(true);
    if (decodedJson.ok) {
      expect(decodedJson.save.meta.starterPicked).toBe(true);
    }

    const badJson = await decodeSaveCode('{"saveVersion":2,"meta":{broken');
    expect(badJson.ok).toBe(false);
    const badSchemaJson = await decodeSaveCode('{"saveVersion":2,"meta":null}');
    expect(badSchemaJson.ok).toBe(false);

    // 4. Multi-slot corrupt backups keep MAX_CORRUPT_BACKUPS (3) distinct payloads without clobbering earlier ones
    for (let i = 1; i <= 4; i += 1) {
      store.set(SAVE_STORAGE_KEY, `{"broken": ${i}`);
      const res = await manager.loadWithStatus();
      expect(res.save).toBeNull();
      expect(res.issue?.kind).toBe('corrupt_json');
    }
    const corruptSlots = await manager.listCorruptBackups();
    expect(corruptSlots.length).toBe(MAX_CORRUPT_BACKUPS);
    expect(corruptSlots.map((s) => s.raw)).toEqual([
      '{"broken": 2',
      '{"broken": 3',
      '{"broken": 4',
    ]);
  });

  it('does not resurrect hp=0 activeRun during migration and normalizes startHp to 5-HP increments', () => {
    const base = startNewRun(createInitialSaveWithStarter('ember_fox'), 4242);
    const deadRunPayload = {
      ...base,
      activeRun: {
        ...base.activeRun!,
        hp: 0,
      },
    };
    const migrated = migrateSave(deadRunPayload);
    expect(migrated).not.toBeNull();
    expect(migrated!.activeRun).toBeNull();

    // Positive legacy non-multiple hp still rounds cleanly to 5-HP
    const alivePayload = {
      ...base,
      activeRun: {
        ...base.activeRun!,
        hp: 43,
      },
    };
    const migratedAlive = migrateSave(alivePayload);
    expect(migratedAlive?.activeRun?.hp).toBe(45);

    // createRoomSimulation enforces 5-HP atomic startHp and never resurrects hp=0
    const simOdd = createRoomSimulation(640, 9120, { hp: 43, maxHp: 100 });
    expect(simOdd.hp).toBe(45);
    const simZero = createRoomSimulation(640, 9121, { hp: 0, maxHp: 100 });
    expect(simZero.hp).toBe(0);
  });

  it('defers DungeonChest spawn when all slots are occupied by balls and avoids EchoBumper ball overlap', () => {
    const sim = createTableSimulation(640, 9130, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const slots = sim.layout.chestSafeSlots ?? [];
    expect(slots.length).toBeGreaterThanOrEqual(2);

    // Place a live ball on every single chest slot (including the last slot!)
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = slots[0]!.x;
    sim.world.ball.y = slots[0]!.y;
    for (let i = 1; i < slots.length; i += 1) {
      sim.world.balls.push({
        ...sim.world.ball,
        id: 100 + i,
        x: slots[i]!.x,
        y: slots[i]!.y,
      });
    }

    expect(spawnSealedDungeonChest(sim)).toBeNull();
    expect(sim.dungeonChest).toBeNull();
    expect(sim.dungeonChestSpawnedThisStage).toBe(false);

    // Move one ball away -> chest now spawns cleanly on the freed slot
    sim.world.ball.x = 166;
    sim.world.ball.y = 480;
    const chest = spawnSealedDungeonChest(sim);
    expect(chest).not.toBeNull();
    expect(chest!.x).toBe(slots[0]!.x);
    expect(chest!.y).toBe(slots[0]!.y);

    // Boss milestone EchoBumper must NOT spawn on top of balls occupying all 4 candidate spots
    const bossSim = createTableSimulation(640, 9131, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    const candidates = [
      { x: 94, y: 176 },
      { x: 238, y: 176 },
      { x: 82, y: 404 },
      { x: 250, y: 404 },
    ];
    bossSim.world.ball.inLaunchLane = false;
    bossSim.world.ball.atPlungerRest = false;
    bossSim.world.ball.x = candidates[0]!.x;
    bossSim.world.ball.y = candidates[0]!.y;
    for (let i = 1; i < candidates.length; i += 1) {
      bossSim.world.balls.push({
        ...bossSim.world.ball,
        id: 200 + i,
        x: candidates[i]!.x,
        y: candidates[i]!.y,
      });
    }
    const boss = bossSim.enemies.find((e) => e.isBoss)!;
    boss.hp = Math.round(boss.maxHp * 0.67);
    bossSim.squad[0]!.energy = bossSim.squad[0]!.maxEnergy;
    triggerSquadSkill(bossSim, 0);
    // All 4 milestone positions had live balls directly on top -> must skip rather than overlap!
    expect(bossSim.echoBumpers.length).toBe(0);
  });

  it('strictly enforces same-deck targeting (no cross-deck fallback damage) across reflectors, rune gates, and passives', () => {
    // 1. Table 2 Prism Reflector (upper deck) must NOT damage lower-deck enemies when upper deck is cleared
    const t2 = createTableSimulation(640, 9140, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox', 'ember_fox', 'shroom_calf'], // dual combo_bolt
    });
    for (const e of t2.enemies) {
      if (e.deck === 'upper') {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
    }
    const lowerEnemiesT2 = t2.enemies.filter((e) => e.alive && e.deck === 'lower');
    expect(lowerEnemiesT2.length).toBeGreaterThan(0);
    const lowerHpBefore = lowerEnemiesT2.map((e) => e.hp);
    const coinsBefore = t2.chestBonusCoins;

    const leftPrism = t2.prismReflectors[0]!.getVisualState();
    t2.world.ball.inLaunchLane = false;
    t2.world.ball.atPlungerRest = false;
    t2.world.ball.x = leftPrism.points![1]!.x + 10;
    t2.world.ball.y = leftPrism.points![1]!.y;
    t2.world.ball.vx = -450;
    t2.world.ball.vy = 0;
    stepRoomFrame(t2, 1 / 60, IDLE);
    t2.eventBus.flush();

    expect(lowerEnemiesT2.map((e) => e.hp)).toEqual(lowerHpBefore);
    expect(t2.chestBonusCoins).toBe(coinsBefore);
    expect(t2.squad[0]!.energy).toBeGreaterThan(0);

    // 2. Table 3 Dual Rune Gates (upper deck) must NOT damage lower-deck enemies when upper deck is cleared
    const t3 = createTableSimulation(640, 9141, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 2,
      squadIds: ['ember_fox'],
    });
    for (const e of t3.enemies) {
      if (e.deck === 'upper') {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
    }
    const lowerEnemiesT3 = t3.enemies.filter((e) => e.alive && e.deck === 'lower');
    expect(lowerEnemiesT3.length).toBeGreaterThan(0);
    const lowerHpT3Before = lowerEnemiesT3.map((e) => e.hp);
    const coinsT3Before = t3.chestBonusCoins;

    t3.world.ball.inLaunchLane = false;
    t3.world.ball.atPlungerRest = false;
    for (const gate of t3.runeGates) {
      const gVis = gate.getVisualState();
      t3.world.ball.x = gVis.x;
      t3.world.ball.y = gVis.y;
      t3.world.ball.vx = 0;
      t3.world.ball.vy = 0;
      stepRoomFrame(t3, 1 / 60, IDLE);
      t3.eventBus.flush();
    }
    expect(lowerEnemiesT3.map((e) => e.hp)).toEqual(lowerHpT3Before);
    expect(t3.chestBonusCoins).toBe(coinsT3Before);
    expect(t3.squad[0]!.energy).toBeGreaterThan(0);
  });

  it('does not skip adjacent dynamic colliders when one removes itself during a physics substep', () => {
    const sim = createTableSimulation(640, 9150, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    // Trigger treasure burst to spawn multiple pickup motes, then overlap two motes at the same point
    unsealDungeonChest(sim, 166, 860, 1);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(2);
    const m0 = sim.pickupMotes[0]! as {
      x: number;
      y: number;
      collected: boolean;
      id: string;
      collider: { x: number; y: number };
    };
    const m1 = sim.pickupMotes[1]! as {
      x: number;
      y: number;
      collected: boolean;
      id: string;
      collider: { x: number; y: number };
    };
    m0.x = 166;
    m0.y = 860;
    m0.collider.x = 166;
    m0.collider.y = 860;
    m1.x = 166;
    m1.y = 860;
    m1.collider.x = 166;
    m1.collider.y = 860;

    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 166;
    sim.world.ball.y = 860;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;

    const coinsBefore = sim.chestBonusCoins;
    const comboBefore = sim.combo;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    // Both overlapping motes must be collected in the same frame without skipping the adjacent collider
    expect(m0.collected).toBe(true);
    expect(m1.collected).toBe(true);
    expect(sim.chestBonusCoins).toBe(coinsBefore);
    expect(sim.combo).toBeGreaterThanOrEqual(comboBefore + 2);
    expect(sim.world.dynamicColliders.some((c) => c.id === m0.id || c.id === m1.id)).toBe(false);
  });

  it('does not trap a second ball in sensor overlappingBallIds when rejected during cooldown', () => {
    const baseCtx = (ballId: number, x: number, y: number) => ({
      colliderId: 'test',
      ballId,
      ballX: x,
      ballY: y,
      impactSpeed: 520,
      normalX: 0,
      normalY: -1,
    });

    const sensors = [
      {
        name: 'rollover',
        mech: new StarRolloverMechanic({ id: 'r1', x: 100, y: 100, radius: 14, label: 'A' }),
        cooldown: 0.4,
      },
      {
        name: 'mycelium',
        mech: new MyceliumRingMechanic({
          id: 'm1',
          x: 100,
          y: 100,
          radius: 14,
          requiredCharges: 3,
          cooldownSeconds: 0.5,
        }),
        cooldown: 0.6,
      },
      {
        name: 'rune-gate',
        mech: new RuneGateMechanic({
          id: 'g1',
          side: 'left',
          x: 100,
          y: 100,
          radius: 14,
          cooldownSeconds: 0.4,
        }),
        cooldown: 0.5,
      },
      {
        name: 'spinner',
        mech: new SpinnerMechanic({
          id: 's1',
          side: 'left',
          ax: 85,
          ay: 100,
          bx: 115,
          by: 100,
          cooldownSeconds: 0.25,
        }),
        cooldown: 0.3,
      },
      {
        name: 'pressure-plate',
        mech: new PressurePlateMechanic({
          id: 'p1',
          deck: 'lower',
          x: 100,
          y: 100,
          radius: 14,
          cooldownSeconds: 1.0,
        }),
        cooldown: 1.1,
      },
      {
        name: 'brazier',
        mech: new BrazierMechanic({
          id: 'b1',
          x: 100,
          y: 100,
          radius: 14,
          cooldownSeconds: 0.25,
        }),
        cooldown: 0.3,
      },
    ];

    for (const s of sensors) {
      // Ball 1 enters and triggers -> enters cooldown
      expect(s.mech.onBallInteract(baseCtx(1, 100, 100))).toBe(true);
      // Ball 2 enters while sensor is on cooldown -> rejected, MUST NOT be marked as already inside
      expect(s.mech.onBallInteract(baseCtx(2, 100, 100))).toBe(false);
      // Advance past cooldown (and extinguish brazier so it can be re-lit)
      s.mech.update(s.cooldown);
      if (s.mech instanceof BrazierMechanic) {
        s.mech.extinguish();
      }
      // Ball 1 staying inside is still gated; Ball 2 CAN now trigger without having to leave first!
      expect(s.mech.onBallInteract(baseCtx(1, 100, 100))).toBe(false);
      expect(s.mech.onBallInteract(baseCtx(2, 100, 100))).toBe(true);
    }

    // Also verify destructive confirmation guard delay constant is strictly 400ms
    expect(CONFIRM_GUARD_DELAY_MS).toBe(400);
  });
});
