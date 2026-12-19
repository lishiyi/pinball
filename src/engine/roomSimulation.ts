import type { TableHeightOption } from '../game/debugProbe';
import { CombatEventBus } from './combatEvents';
import {
  createBuiltInMechanicRegistry,
  type StarRolloverMechanic,
} from './mechanics/builtInMechanics';
import type { CircleCollider, PhysicsCollider, TableMechanic } from './mechanics/types';
import {
  advancePhysicsFrame,
  createPhysicsWorld,
  type FlipperInput,
  type PhysicsWorld,
  resetBallToLaunchLane,
  type ShotZone,
  SUB_DT,
} from './physics';
import { buildTableLayout, type EnemyAnchorConfig, type TableLayout } from './tableBuilder';
import { clamp } from './vector';

export type ControlMode = 'dual' | 'one-hand';

export interface SimEnemy {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly maxHp: number;
  readonly color: string;
  readonly accentColor: string;
  readonly shape: EnemyAnchorConfig['shape'];
  hp: number;
  alive: boolean;
  hitFlash: number;
  squash: number;
  chargeProgress: number;
  chargeDuration: number;
  hitCooldown: number;
  collider: CircleCollider;
}

export interface RoomHudSnapshot {
  hp: number;
  maxHp: number;
  combo: number;
  maxCombo: number;
  energy: number;
  wave: number;
  totalHits: number;
  enemiesRemaining: number;
  activeEnemyHp: number | null;
  inLaunchLane: boolean;
  plungerCharge: number;
  bubbleShieldActive: boolean;
  lastShotSpeed: number;
  lastShotZone: ShotZone;
  fps: number;
  substeps: number;
  drainCount: number;
  breezeCount: number;
}

export interface RoomSimulation {
  readonly layout: TableLayout;
  readonly world: PhysicsWorld;
  readonly eventBus: CombatEventBus;
  readonly mechanics: readonly TableMechanic[];
  readonly rollovers: readonly StarRolloverMechanic[];
  readonly enemies: SimEnemy[];
  autoFlipperBot: boolean;
  wireframe: boolean;
  controlMode: ControlMode;
  hp: number;
  maxHp: number;
  combo: number;
  maxCombo: number;
  energy: number;
  wave: number;
  totalHits: number;
  activeEnemyIndex: number;
  waveRespawnTimer: number;
  ballTrail: { x: number; y: number }[];
  fpsEstimate: number;
  botLeftHoldTimer: number;
  botRightHoldTimer: number;
  botLeftCooldown: number;
  botRightCooldown: number;
}

function createEnemies(layout: TableLayout): SimEnemy[] {
  return layout.enemyAnchors.map((anchor, index) => {
    const collider: CircleCollider = {
      kind: 'circle',
      id: anchor.id,
      tag: 'enemy',
      x: anchor.x,
      y: anchor.y,
      radius: anchor.radius,
      restitution: 0.9,
      kickSpeed: 380,
      active: true,
    };

    return {
      ...anchor,
      hp: anchor.maxHp,
      alive: true,
      hitFlash: 0,
      squash: 0,
      chargeProgress: 0,
      chargeDuration: 9.5 + index * 0.7,
      hitCooldown: 0,
      collider,
    };
  });
}

export function createRoomSimulation(
  height: TableHeightOption,
  seed = 1337,
  options?: { autoFlipperBot?: boolean; wireframe?: boolean; controlMode?: ControlMode },
): RoomSimulation {
  const layout = buildTableLayout(height);
  const registry = createBuiltInMechanicRegistry();

  const mechanics: TableMechanic[] = [];
  for (const cfg of layout.bumpers) {
    mechanics.push(registry.create('bumper', cfg));
  }
  for (const cfg of layout.slingshots) {
    mechanics.push(registry.create('slingshot', cfg));
  }
  const rollovers: StarRolloverMechanic[] = [];
  for (const cfg of layout.rollovers) {
    const rollover = registry.create('rollover', cfg) as StarRolloverMechanic;
    mechanics.push(rollover);
    rollovers.push(rollover);
  }

  const enemies = createEnemies(layout);
  const dynamicColliders: PhysicsCollider[] = [];
  for (const mech of mechanics) {
    dynamicColliders.push(...mech.getColliders());
  }
  for (const enemy of enemies) {
    dynamicColliders.push(enemy.collider);
  }

  const world = createPhysicsWorld(layout, seed, dynamicColliders);
  const eventBus = new CombatEventBus(128);

  return {
    layout,
    world,
    eventBus,
    mechanics,
    rollovers,
    enemies,
    autoFlipperBot: options?.autoFlipperBot ?? false,
    wireframe: options?.wireframe ?? false,
    controlMode: options?.controlMode ?? 'dual',
    hp: 100,
    maxHp: 100,
    combo: 0,
    maxCombo: 0,
    energy: 0,
    wave: 1,
    totalHits: 0,
    activeEnemyIndex: 0,
    waveRespawnTimer: 0,
    ballTrail: [],
    fpsEstimate: 60,
    botLeftHoldTimer: 0,
    botRightHoldTimer: 0,
    botLeftCooldown: 0,
    botRightCooldown: 0,
  };
}

function findNextAliveEnemyIndex(enemies: readonly SimEnemy[], startAfter: number): number {
  const len = enemies.length;
  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (startAfter + offset) % len;
    if (enemies[idx]?.alive) return idx;
  }
  return -1;
}

function computeBotInput(sim: RoomSimulation, dt: number): FlipperInput {
  const { ball, layout, plunger } = sim.world;
  const flipperY = layout.flippers.left.pivot.y;

  sim.botLeftHoldTimer = Math.max(0, sim.botLeftHoldTimer - dt);
  sim.botRightHoldTimer = Math.max(0, sim.botRightHoldTimer - dt);
  sim.botLeftCooldown = Math.max(0, sim.botLeftCooldown - dt);
  sim.botRightCooldown = Math.max(0, sim.botRightCooldown - dt);

  if (ball.inLaunchLane) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: plunger.charge < 0.78,
    };
  }

  const inVerticalZone = ball.y > flipperY - 58 && ball.y < flipperY + 28 && ball.vy > -110;
  if (inVerticalZone) {
    if (
      ball.x <= layout.playfieldCenterX + 10 &&
      sim.botLeftCooldown <= 0 &&
      sim.botLeftHoldTimer <= 0
    ) {
      sim.botLeftHoldTimer = 0.11;
      sim.botLeftCooldown = 0.19;
    }
    if (
      ball.x >= layout.playfieldCenterX - 10 &&
      sim.botRightCooldown <= 0 &&
      sim.botRightHoldTimer <= 0
    ) {
      sim.botRightHoldTimer = 0.11;
      sim.botRightCooldown = 0.19;
    }
  }

  return {
    leftPressed: sim.botLeftHoldTimer > 0,
    rightPressed: sim.botRightHoldTimer > 0,
    plungerHeld: false,
  };
}

export function triggerSkillPulse(sim: RoomSimulation): boolean {
  if (sim.energy < 100) return false;
  sim.energy = 0;

  let aliveCount = 0;
  for (const enemy of sim.enemies) {
    if (!enemy.alive) continue;
    enemy.hp = Math.max(0, enemy.hp - 28);
    enemy.hitFlash = 1;
    enemy.squash = 1;
    enemy.chargeProgress = Math.max(0, enemy.chargeProgress - 0.35);
    sim.eventBus.push('enemy-hit', enemy.x, enemy.y, 28, 1, enemy.id);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.collider.active = false;
      sim.eventBus.push('enemy-defeated', enemy.x, enemy.y, 0, 0, enemy.id);
    } else {
      aliveCount += 1;
    }
  }

  // Give the ball a playful upward spark if descending in main playfield
  const { ball } = sim.world;
  if (!ball.inLaunchLane && ball.respawnTimer <= 0 && ball.vy > -250) {
    ball.vy = Math.min(ball.vy - 360, -520);
  }

  sim.eventBus.push('skill-pulse', sim.layout.playfieldCenterX, sim.layout.height * 0.48, 28);

  if (aliveCount === 0 && sim.waveRespawnTimer <= 0) {
    startWaveClear(sim);
  }
  return true;
}

function startWaveClear(sim: RoomSimulation): void {
  sim.waveRespawnTimer = 1.1;
  sim.hp = Math.min(sim.maxHp, sim.hp + 8);
  sim.eventBus.push('wave-cleared', sim.layout.playfieldCenterX, sim.layout.height * 0.3, sim.wave);
}

function respawnWave(sim: RoomSimulation): void {
  sim.wave += 1;
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    enemy.hp = enemy.maxHp;
    enemy.alive = true;
    enemy.hitFlash = 0.6;
    enemy.squash = 0.6;
    enemy.chargeProgress = 0;
    enemy.hitCooldown = 0;
    enemy.collider.active = true;
  }
  sim.activeEnemyIndex = 0;
}

export function resetRoomBall(sim: RoomSimulation): void {
  resetBallToLaunchLane(sim.world);
  sim.ballTrail.length = 0;
}

/**
 * Advances the entire M1 room simulation by one animation frame using the 480Hz physics accumulator.
 */
export function stepRoomFrame(
  sim: RoomSimulation,
  rawFrameDt: number,
  manualInput: FlipperInput,
): number {
  if (rawFrameDt > 0 && Number.isFinite(rawFrameDt)) {
    const instFps = clamp(1 / rawFrameDt, 1, 240);
    sim.fpsEstimate = sim.fpsEstimate * 0.88 + instFps * 0.12;
  }

  // Map collider id -> mechanic / enemy for zero-alloc lookup inside substeps
  const mechanicByColliderId = new Map<string, TableMechanic>();
  for (const mech of sim.mechanics) {
    for (const col of mech.getColliders()) {
      mechanicByColliderId.set(col.id, mech);
    }
  }
  const enemyById = new Map<string, SimEnemy>();
  for (const enemy of sim.enemies) {
    enemyById.set(enemy.id, enemy);
  }

  const prevDrainCount = sim.world.drainCount;

  const steps = advancePhysicsFrame(
    sim.world,
    rawFrameDt,
    () => (sim.autoFlipperBot ? computeBotInput(sim, SUB_DT) : manualInput),
    sim.eventBus,
    {
      onColliderHit: (collider, impactSpeed, nx, ny) => {
        const mech = mechanicByColliderId.get(collider.id);
        if (mech) {
          mech.onBallInteract({
            colliderId: collider.id,
            ballX: sim.world.ball.x,
            ballY: sim.world.ball.y,
            impactSpeed,
            normalX: nx,
            normalY: ny,
          });
        }

        if (collider.tag === 'bumper' && collider.kind === 'circle') {
          sim.combo += 1;
          sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
          sim.totalHits += 1;
          sim.energy = Math.min(100, sim.energy + 6);
          sim.eventBus.push(
            'bumper-hit',
            collider.x,
            collider.y,
            impactSpeed,
            sim.combo,
            collider.id,
          );
        } else if (collider.tag === 'slingshot') {
          sim.combo += 1;
          sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
          sim.totalHits += 1;
          sim.energy = Math.min(100, sim.energy + 4);
          sim.eventBus.push(
            'slingshot-hit',
            sim.world.ball.x,
            sim.world.ball.y,
            impactSpeed,
            sim.combo,
            collider.id,
          );
        } else if (collider.tag === 'rollover' && collider.kind === 'circle') {
          sim.energy = Math.min(100, sim.energy + 10);
          sim.eventBus.push('rollover-lit', collider.x, collider.y, 1, 0, collider.id);
          if (sim.rollovers.length > 0 && sim.rollovers.every((r) => r.isLit())) {
            sim.combo += 3;
            sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
            sim.energy = Math.min(100, sim.energy + 18);
            for (const r of sim.rollovers) r.resetLit();
          }
        } else if (collider.tag === 'enemy') {
          const enemy = enemyById.get(collider.id);
          if (!enemy?.alive || enemy.hitCooldown > 0) return;

          enemy.hitCooldown = 0.06;
          enemy.hitFlash = 1;
          enemy.squash = 1;
          sim.combo += 1;
          sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
          sim.totalHits += 1;
          sim.energy = Math.min(100, sim.energy + 12);

          const speedFactor = clamp(impactSpeed / 700, 0.7, 1.85);
          const comboMult = 1 + Math.min(sim.combo, 30) * 0.03;
          const damage = Math.max(1, Math.round(14 * speedFactor * comboMult));
          enemy.hp = Math.max(0, enemy.hp - damage);

          // High-speed hits stagger enemy charge progress
          if (impactSpeed >= 880) {
            enemy.chargeProgress = Math.max(0, enemy.chargeProgress - 0.25);
          }

          sim.eventBus.push(
            'enemy-hit',
            enemy.x,
            enemy.y,
            damage,
            impactSpeed >= 1150 ? 1 : 0,
            enemy.id,
          );

          if (enemy.hp <= 0) {
            enemy.alive = false;
            enemy.collider.active = false;
            sim.eventBus.push('enemy-defeated', enemy.x, enemy.y, damage, 0, enemy.id);

            const nextAlive = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
            if (nextAlive === -1) {
              startWaveClear(sim);
            } else if (!sim.enemies[sim.activeEnemyIndex]?.alive) {
              sim.activeEnemyIndex = nextAlive;
            }
          }
        }
      },
    },
  );

  const simDt = steps * SUB_DT;
  if (sim.world.drainCount > prevDrainCount) {
    sim.combo = 0;
    sim.hp = Math.max(10, sim.hp - 8);
  }

  // Update mechanic animations & enemy hit/charge timers at frame cadence
  for (const mech of sim.mechanics) {
    mech.update(simDt);
  }

  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (enemy.hitCooldown > 0) enemy.hitCooldown = Math.max(0, enemy.hitCooldown - simDt);
    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - simDt * 5.5);
    if (enemy.squash > 0) enemy.squash = Math.max(0, enemy.squash - simDt * 6.5);
  }

  // Shared single-enemy action queue (only 1 enemy charges at a time)
  if (sim.waveRespawnTimer > 0) {
    sim.waveRespawnTimer = Math.max(0, sim.waveRespawnTimer - simDt);
    if (sim.waveRespawnTimer === 0) {
      respawnWave(sim);
    }
  } else if (!sim.world.ball.inLaunchLane) {
    let active = sim.enemies[sim.activeEnemyIndex];
    if (!active?.alive) {
      const nextIdx = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
      if (nextIdx >= 0) {
        sim.activeEnemyIndex = nextIdx;
        active = sim.enemies[nextIdx];
      }
    }
    if (active?.alive) {
      active.chargeProgress += simDt / active.chargeDuration;
      if (active.chargeProgress >= 1) {
        active.chargeProgress = 0;
        active.squash = 0.85;
        sim.hp = Math.max(10, sim.hp - 5);
        const nextIdx = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
        if (nextIdx >= 0) {
          sim.activeEnemyIndex = nextIdx;
        }
      }
    }
  }

  // Record smooth ball trail (ring-like capped array of 10 points)
  if (sim.world.ball.respawnTimer <= 0) {
    sim.ballTrail.push({ x: sim.world.ball.x, y: sim.world.ball.y });
    if (sim.ballTrail.length > 10) {
      sim.ballTrail.shift();
    }
  } else if (sim.ballTrail.length > 0) {
    sim.ballTrail.length = 0;
  }

  return steps;
}

export function getRoomHudSnapshot(sim: RoomSimulation): RoomHudSnapshot {
  let enemiesRemaining = 0;
  for (const enemy of sim.enemies) {
    if (enemy.alive) enemiesRemaining += 1;
  }
  const activeEnemy = sim.enemies[sim.activeEnemyIndex];

  return {
    hp: sim.hp,
    maxHp: sim.maxHp,
    combo: sim.combo,
    maxCombo: sim.maxCombo,
    energy: Math.round(sim.energy),
    wave: sim.wave,
    totalHits: sim.totalHits,
    enemiesRemaining,
    activeEnemyHp: activeEnemy?.alive ? activeEnemy.hp : null,
    inLaunchLane: sim.world.ball.inLaunchLane,
    plungerCharge: sim.world.plunger.charge,
    bubbleShieldActive: sim.world.ball.bubbleShieldTimer > 0,
    lastShotSpeed: Math.round(sim.world.lastShotSpeed),
    lastShotZone: sim.world.lastShotZone,
    fps: Math.round(sim.fpsEstimate),
    substeps: sim.world.lastSubsteps,
    drainCount: sim.world.drainCount,
    breezeCount: sim.world.breezeCount,
  };
}
