import type { ActiveDeck } from '../cameraController';
import {
  type DropTargetMechanic,
  MushroomBumperMechanic,
  StarWheelMechanic,
} from '../mechanics/builtInMechanics';
import type { PhysicsCollider, TableMechanic } from '../mechanics/types';
import {
  type BallState,
  ejectBallsFromGuardPost,
  grantBottomShield,
  MAX_BALL_SPEED,
} from '../physics';
import {
  LOWER_BUMPER_BASE_ENERGY,
  RANK_ENERGY_REWARDS,
  UPPER_BUMPER_BASE_ENERGY,
  UPPER_BUMPER_GOLDEN_ENERGY,
} from '../rankSystem';
import {
  BELFRY_CHRONO_STASIS_DURATION,
  BELFRY_ROLLOVER_ALL_LIT_COINS,
  BELFRY_ROLLOVER_ALL_LIT_STAGGER,
  findBelfryBoss,
  handleBelfryBumperHit,
  spawnBelfryGhostBallOrFallback,
} from './belfryBoss';
import { applyEnemyDamage, interruptOrStaggerEnemy } from './combatSkills';
import {
  addCombo,
  addSimCoins,
  addSquadEnergy,
  addTableRankEnergy,
  deckFromY,
  getDefaultArcStyle,
  getTableThemeRippleColors,
  requestDiverterOpen,
  spawnArcProjectile,
  spawnResonanceWave,
} from './coreHelpers';
import {
  armComboShot,
  findPriorityAliveEnemy,
  handleOrbitCrossShot,
  triggerCrossShot,
} from './echoAndShots';
import { grantWizardBonusCoins, recordMasterCounterStep } from './masterMatrix';
import {
  DMG_TABLE,
  EMPTY_DECK_FALLBACK_ENERGY,
  type RoomSimulation,
  SKILL_SHOT_COINS,
  SKILL_SHOT_COMBO,
  SKILL_SHOT_ENERGY,
  SKILL_SHOT_EXTRA_COINS,
  SKILL_SHOT_FLASH_SECONDS,
  WIZARD_MECHANIC_BONUS_COINS,
} from './types';

export interface ColliderHitContext {
  sim: RoomSimulation;
  collider: PhysicsCollider;
  impactSpeed: number;
  nx: number;
  ny: number;
  hitBall: BallState;
  hitDeck: ActiveDeck;
  mech: TableMechanic | undefined;
  triggered: boolean;
  wasRolloverLit: boolean;
  wasTargetLit: boolean;
  preTargetMech: DropTargetMechanic | undefined;
}

function activateGuardPost(sim: RoomSimulation): void {
  if (!sim.guardPost) return;
  const wasActive = sim.guardPost.isActive();
  const dur = sim.guardPost.getDefaultDuration();
  sim.guardPost.activate(dur);
  const gpVis = sim.guardPost.getVisualState();
  if (!wasActive) {
    ejectBallsFromGuardPost(sim.world, gpVis.x, gpVis.y, gpVis.radius);
  }
  sim.eventBus.push('guard-post-up', gpVis.x, gpVis.y, dur, 0, sim.guardPost.id);
}

/**
 * Arms the first relightable outlane kickback (prioritizing left then right) without
 * granting fallback coins/energy. Used by Skill Shot & Camp Prep tactical rewards.
 */
export function armUnlitKickback(sim: RoomSimulation): boolean {
  const target =
    sim.kickbacks.find((k) => k.side === 'left' && k.canRelight()) ??
    sim.kickbacks.find((k) => k.side === 'right' && k.canRelight());
  if (target?.arm(false)) {
    sim.eventBus.push(
      'kickback-armed',
      target.x,
      target.y,
      1,
      target.side === 'left' ? 0 : 1,
      target.id,
    );
    return true;
  }
  return false;
}

export function tryArmKickback(sim: RoomSimulation, side: 'left' | 'right' | 'auto'): boolean {
  const target =
    side === 'auto'
      ? (sim.kickbacks.find((k) => k.side === 'left' && k.canRelight()) ??
        sim.kickbacks.find((k) => k.side === 'right' && k.canRelight()))
      : sim.kickbacks.find((k) => k.side === side && k.canRelight());

  if (target?.arm(false)) {
    sim.eventBus.push(
      'kickback-armed',
      target.x,
      target.y,
      1,
      target.side === 'left' ? 0 : 1,
      target.id,
    );
    return true;
  }

  // Fallback feedback when already armed or still in grace/relight cooldown
  addSquadEnergy(sim, 2);
  return false;
}

export function handleTableColliderHit(ctx: ColliderHitContext): boolean {
  const {
    sim,
    collider,
    impactSpeed,
    nx,
    ny,
    hitBall,
    hitDeck,
    mech,
    triggered,
    wasRolloverLit,
    wasTargetLit,
    preTargetMech,
  } = ctx;
  if (collider.tag === 'bumper' && collider.kind === 'circle') {
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    const bumperEnergy =
      mech instanceof MushroomBumperMechanic && mech.isUpperCore
        ? mech.isGolden()
          ? UPPER_BUMPER_GOLDEN_ENERGY
          : UPPER_BUMPER_BASE_ENERGY
        : LOWER_BUMPER_BASE_ENERGY;
    addSquadEnergy(sim, bumperEnergy);
    addTableRankEnergy(sim, RANK_ENERGY_REWARDS.bumper);
    sim.eventBus.push('bumper-hit', collider.x, collider.y, impactSpeed, sim.combo, collider.id);
    if (sim.tableNumber === 5 && sim.belfryBoss) {
      // Prevent unfair SDTM center-drain bullets from the midfield pop-bumper cluster:
      // redirect nearly vertical downward kicks cleanly onto the left/right flipper lanes.
      if (
        hitBall.vy > 140 &&
        Math.abs(hitBall.vx) < 165 &&
        Math.abs(hitBall.x - sim.layout.playfieldCenterX) < 52
      ) {
        const dir =
          Math.abs(hitBall.x - sim.layout.playfieldCenterX) > 2
            ? hitBall.x >= sim.layout.playfieldCenterX
              ? 1
              : -1
            : sim.combatRng.next() < 0.5
              ? -1
              : 1;
        hitBall.vx = dir * Math.max(195, Math.abs(hitBall.vx) + 125);
        hitBall.vy = Math.min(hitBall.vy, 280);
      }
      handleBelfryBumperHit(sim, collider.x, collider.y);
    }
  } else if (collider.tag === 'guard-post' && collider.kind === 'circle') {
    if (!triggered) return true;
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 3);
    sim.eventBus.push('bumper-hit', collider.x, collider.y, impactSpeed, sim.combo, collider.id);
    if (sim.tableNumber === 4 && sim.guardPostCounterCooldown <= 0) {
      sim.guardPostCounterCooldown = 0.6;
      const lowerTarget = findPriorityAliveEnemy(sim, 'lower');
      if (lowerTarget) {
        const sparkDmg = Math.max(1, Math.round(sim.baseAtk * 0.55));
        applyEnemyDamage(sim, lowerTarget, sparkDmg, false, DMG_TABLE);
        spawnArcProjectile(
          sim,
          collider.x,
          collider.y,
          lowerTarget.x,
          lowerTarget.y,
          'molten-slag',
          0.22,
        );
        spawnResonanceWave(sim, collider.x, collider.y, 46, '#ff8c2e', '#ffd166', 0.24);
        sim.eventBus.push(
          'guard-post-counter',
          lowerTarget.x,
          lowerTarget.y,
          sparkDmg,
          1,
          lowerTarget.id,
        );
      } else {
        addSquadEnergy(sim, 2);
        spawnResonanceWave(sim, collider.x, collider.y, 42, '#ff8c2e', '#ffd166', 0.22);
        sim.eventBus.push('guard-post-counter', collider.x, collider.y, 2, 0, collider.id);
      }
    }
  } else if (collider.tag === 'slingshot') {
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 3);
    sim.eventBus.push('slingshot-hit', hitBall.x, hitBall.y, impactSpeed, sim.combo, collider.id);
  } else if (collider.tag === 'target') {
    if (!triggered) return true;
    const hitTarget = preTargetMech ?? sim.dropTargets.find((t) => t.id === collider.id);
    const bank = hitTarget?.bank ?? 'left';
    const isUpperTarget = bank === 'upper-left' || bank === 'upper-right';
    const wizardComboMult = sim.masterMatrix.wizardActive ? 2 : 1;

    if (sim.tableNumber === 5 && sim.belfryBoss) {
      const bankTargets = sim.dropTargets.filter((t) => t.bank === bank);
      if (bank === 'left') {
        // Left 3 Physical Clockwork Drop Targets: +2 combo, +2 leader energy per drop
        addCombo(sim, 2, { deck: hitDeck });
        sim.totalHits += 1;
        addSquadEnergy(sim, 2);
        sim.eventBus.push('target-hit', hitBall.x, hitBall.y, impactSpeed, sim.combo, collider.id);

        if (bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
          // All 3 dropped -> Clockwork Rescue: 9s Guard Post + relight 1 unlit Kickback + 10s Ghost Ball (<=3 cap)
          activateGuardPost(sim);
          const armed = tryArmKickback(sim, 'auto');
          if (!armed) {
            const unlit = sim.kickbacks.find((k) => !k.state.armed);
            if (unlit?.arm(true)) {
              sim.eventBus.push(
                'kickback-armed',
                unlit.x,
                unlit.y,
                1,
                unlit.side === 'left' ? 0 : 1,
                unlit.id,
              );
            }
          }
          spawnBelfryGhostBallOrFallback(sim, hitBall.x, hitBall.y, true);
          grantBottomShield(sim.world, 2.5);
          addTableRankEnergy(sim, RANK_ENERGY_REWARDS.targetBankLeft);
          sim.belfryBoss.dropBankClears += 1;
          sim.eventBus.push('target-bank-cleared', hitBall.x, hitBall.y, 1, 0, 'target-bank-left');

          // Re-raise all 3 drop targets cleanly and keep any nearby ball clear of the wall bank
          for (const t of bankTargets) t.resetLit();
          for (let bi = 0; bi < sim.world.balls.length; bi += 1) {
            const b = sim.world.balls[bi]!;
            if (b.respawnTimer <= 0 && !b.inLaunchLane && b.y >= 926 && b.y <= 1034 && b.x < 31) {
              b.x = 31;
              if (b.vx < 80) b.vx = 140;
            }
          }
        }
        return true;
      }

      // Right 3 Chrono Standup Targets: lighting all 3 activates 8.0s Chrono-Stasis Ball Enchant
      if (!wasTargetLit) {
        addCombo(sim, 1, { deck: hitDeck });
        sim.totalHits += 1;
        addSquadEnergy(sim, 4);
      }
      sim.eventBus.push('target-hit', hitBall.x, hitBall.y, impactSpeed, sim.combo, collider.id);

      if (!wasTargetLit && bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
        sim.ballEnchantTimer = BELFRY_CHRONO_STASIS_DURATION;
        sim.ballEnchantMaxDuration = BELFRY_CHRONO_STASIS_DURATION;
        sim.ballEnchantKind = 'chrono-stasis';
        sim.belfryBoss.chronoStasisHitCount = 0;
        sim.belfryBoss.standupBankClears += 1;
        addTableRankEnergy(sim, 18);
        activateGuardPost(sim);
        const unlitKb =
          sim.kickbacks.find((k) => k.side === 'left' && !k.state.armed) ??
          sim.kickbacks.find((k) => k.side === 'right' && !k.state.armed);
        if (unlitKb?.arm(true)) {
          sim.eventBus.push(
            'kickback-armed',
            unlitKb.x,
            unlitKb.y,
            1,
            unlitKb.side === 'left' ? 0 : 1,
            unlitKb.id,
          );
        }
        grantBottomShield(sim.world, 4.0);
        spawnResonanceWave(sim, hitBall.x, hitBall.y, 96, '#a879e6', '#d6b26e', 0.36);
        sim.eventBus.push(
          'ball-enchant-start',
          hitBall.x,
          hitBall.y,
          BELFRY_CHRONO_STASIS_DURATION,
          sim.tableNumber,
          'chrono-stasis',
        );
      }
      return true;
    }

    if (!isUpperTarget || !wasTargetLit) {
      addCombo(sim, 1 * wizardComboMult, { deck: hitDeck });
      grantWizardBonusCoins(sim, WIZARD_MECHANIC_BONUS_COINS);
      sim.totalHits += 1;
      addSquadEnergy(sim, 4);
    }
    sim.eventBus.push('target-hit', hitBall.x, hitBall.y, impactSpeed, sim.combo, collider.id);

    const bankTargets = sim.dropTargets.filter((t) => t.bank === bank);
    if (isUpperTarget) {
      if (!wasTargetLit && bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
        // Side 2-target bonus + Cross-Shot center-pad lighting (6s)
        addSquadEnergy(sim, 6);
        armComboShot(sim, 'center-pad', 6);

        const allUpperTargets = sim.dropTargets.filter(
          (t) => t.bank === 'upper-left' || t.bank === 'upper-right',
        );
        if (allUpperTargets.length > 0 && allUpperTargets.every((t) => t.isLit())) {
          for (const t of allUpperTargets) t.resetLit();
          sim.upperTargetGuideSide = null;
          sim.overdriveTimer = 8;
          sim.overdriveMaxDuration = 8;
          sim.myceliumRing?.setChargeStep(2);
          for (const sp of sim.spinners) sp.overdriveMult = 2;
          addTableRankEnergy(sim, 25);
          sim.eventBus.push(
            'overdrive-start',
            hitBall.x,
            hitBall.y,
            8,
            sim.tableNumber,
            'overdrive',
          );
        } else {
          sim.upperTargetGuideSide = bank === 'upper-left' ? 'upper-right' : 'upper-left';
          sim.eventBus.push(
            'target-bank-cleared',
            hitBall.x,
            hitBall.y,
            1,
            2,
            `target-bank-${bank}`,
          );
        }
      }
    } else if (bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
      for (const t of bankTargets) t.resetLit();
      if (!sim.singleScreen) {
        armComboShot(sim, 'center-pad', 6);
      }
      if (bank === 'left') {
        tryArmKickback(sim, 'left');
        addCombo(sim, 2 * wizardComboMult, { deck: hitDeck });
        addSquadEnergy(sim, 12);
        addTableRankEnergy(sim, RANK_ENERGY_REWARDS.targetBankLeft);
        sim.eventBus.push('target-bank-cleared', hitBall.x, hitBall.y, 1, 0, 'target-bank-left');
      } else {
        tryArmKickback(sim, 'right');
        addCombo(sim, 2 * wizardComboMult, { deck: hitDeck });
        addSquadEnergy(sim, 10);
        addTableRankEnergy(sim, RANK_ENERGY_REWARDS.targetBankRight);
        sim.eventBus.push('target-bank-cleared', hitBall.x, hitBall.y, 1, 1, 'target-bank-right');
      }
      activateGuardPost(sim);
    }
  } else if (collider.tag === 'prism-reflector') {
    if (!triggered) return true;
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 6);
    addTableRankEnergy(sim, 5);
    const vis = mech?.getVisualState();
    const originX = vis ? vis.x : hitBall.x;
    const originY = vis ? vis.y : hitBall.y;
    const reflectorDeck = deckFromY(originY);
    const target = findPriorityAliveEnemy(sim, reflectorDeck);
    let prismDmg = 0;
    if (target) {
      prismDmg = Math.max(1, Math.round(sim.baseAtk * 0.65));
      applyEnemyDamage(sim, target, prismDmg, false, DMG_TABLE);
      spawnArcProjectile(sim, originX, originY, target.x, target.y, 'crystal-shard', 0.22);
    } else {
      addSquadEnergy(sim, 4);
    }
    sim.eventBus.push('bumper-hit', hitBall.x, hitBall.y, impactSpeed, sim.combo, collider.id);
  } else if (collider.tag === 'star-wheel' && collider.kind === 'circle') {
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    if (mech instanceof StarWheelMechanic) {
      const spinDir = mech.getSpinDirection();
      const tx = -ny * spinDir;
      const ty = nx * spinDir;
      hitBall.vx += tx * mech.spinImpulse;
      hitBall.vy += ty * mech.spinImpulse;
      const speed = Math.hypot(hitBall.vx, hitBall.vy);
      if (speed > MAX_BALL_SPEED) {
        const s = MAX_BALL_SPEED / speed;
        hitBall.vx *= s;
        hitBall.vy *= s;
      }
      addSquadEnergy(sim, mech.isGolden() ? 12 : 8);
    } else {
      addSquadEnergy(sim, 8);
    }
    addTableRankEnergy(sim, 6);
    sim.eventBus.push('bumper-hit', collider.x, collider.y, impactSpeed, sim.combo, collider.id);
  } else if (collider.tag === 'rune-gate' && collider.kind === 'circle') {
    if (!triggered) return true;
    sim.totalHits += 1;
    addSquadEnergy(sim, 10);
    addTableRankEnergy(sim, 8);
    const litGates = sim.runeGates.filter((g) => g.isLit()).length;
    sim.eventBus.push(
      'rollover-lit',
      collider.x,
      collider.y,
      litGates,
      sim.runeGates.length || 2,
      collider.id,
    );

    if (sim.runeGates.length > 0 && sim.runeGates.every((g) => g.isLit())) {
      for (const g of sim.runeGates) g.resetLit();
      const gateDeck = deckFromY(collider.y);
      addCombo(sim, 3, { deck: gateDeck });
      addSquadEnergy(sim, 16);
      addTableRankEnergy(sim, 20);
      const target = findPriorityAliveEnemy(sim, gateDeck);
      let dmg = 0;
      let interrupted = false;
      if (target) {
        interrupted = interruptOrStaggerEnemy(sim, target, 0.4, true, false);
        dmg = Math.max(1, Math.round(sim.baseAtk * 1.1));
        applyEnemyDamage(sim, target, dmg, interrupted, DMG_TABLE);
        spawnArcProjectile(sim, collider.x, collider.y, target.x, target.y, 'star-meteor', 0.25);
      } else {
        addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
      }
      sim.eventBus.push(
        'mycelium-burst',
        target ? target.x : collider.x,
        target ? target.y : collider.y,
        dmg,
        interrupted ? 1 : 0,
        'rune-resonance',
      );
      recordMasterCounterStep(sim, collider.x, collider.y);
    }
  } else if (collider.tag === 'rollover' && collider.kind === 'circle') {
    if (!triggered) return true;
    const laneIdx = sim.rollovers.findIndex((r) => r.id === collider.id);
    sim.totalHits += 1;
    addSquadEnergy(sim, wasRolloverLit ? 2 : 8);
    addTableRankEnergy(
      sim,
      wasRolloverLit ? RANK_ENERGY_REWARDS.rolloverRepeat : RANK_ENERGY_REWARDS.rolloverLit,
    );
    const litCount = sim.rollovers.filter((r) => r.isLit()).length;
    sim.eventBus.push('rollover-lit', collider.x, collider.y, litCount, 3, collider.id);

    if (
      sim.skillShot.active &&
      sim.skillShot.launched &&
      sim.skillShot.windowTimer > 0 &&
      laneIdx === sim.skillShot.targetLaneIndex
    ) {
      sim.skillShot.active = false;
      sim.skillShot.launched = false;
      sim.skillShot.windowTimer = 0;
      sim.skillShot.flashTimer = SKILL_SHOT_FLASH_SECONDS;
      sim.skillShotReady = false;

      addSquadEnergy(sim, SKILL_SHOT_ENERGY);
      addSimCoins(sim, SKILL_SHOT_COINS, 'bonus');
      addCombo(sim, SKILL_SHOT_COMBO, { deck: sim.singleScreen ? 'lower' : 'upper' });

      const armedKickback = armUnlitKickback(sim);
      if (!armedKickback) {
        addSimCoins(sim, SKILL_SHOT_EXTRA_COINS, 'bonus');
      }
      sim.eventBus.push(
        'skill-shot',
        collider.x,
        collider.y,
        armedKickback ? 1 : 0,
        laneIdx,
        collider.id,
      );
    }

    if (sim.rollovers.length > 0 && sim.rollovers.every((r) => r.isLit())) {
      if (sim.tableNumber === 5 && sim.belfryBoss) {
        addCombo(sim, 3, { deck: 'lower' });
        addSimCoins(sim, BELFRY_ROLLOVER_ALL_LIT_COINS, 'mechanic');
        addSquadEnergy(sim, 14);
        addTableRankEnergy(sim, RANK_ENERGY_REWARDS.rolloverAllLit);
        const boss = findBelfryBoss(sim);
        if (boss) {
          interruptOrStaggerEnemy(sim, boss, BELFRY_ROLLOVER_ALL_LIT_STAGGER, true, false);
        }
        sim.belfryBoss.rolloverClears += 1;
        spawnResonanceWave(
          sim,
          sim.layout.playfieldCenterX,
          collider.y,
          82,
          '#a879e6',
          '#d6b26e',
          0.34,
        );
        sim.eventBus.push(
          'rollover-all-lit',
          sim.layout.playfieldCenterX,
          collider.y,
          BELFRY_ROLLOVER_ALL_LIT_COINS,
          0,
          'rollovers',
        );
        tryArmKickback(sim, 'auto');
        for (const r of sim.rollovers) r.resetLit();
      } else {
        addCombo(sim, 3, { deck: 'upper' });
        addSquadEnergy(sim, 20);
        addTableRankEnergy(sim, RANK_ENERGY_REWARDS.rolloverAllLit);
        const target = findPriorityAliveEnemy(sim, 'upper');
        if (target) {
          interruptOrStaggerEnemy(sim, target, 0.35, true, true);
        } else {
          addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
        }
        sim.eventBus.push('rollover-all-lit', sim.layout.playfieldCenterX, 108, 20, 0, 'rollovers');
        requestDiverterOpen(sim, 1);
        tryArmKickback(sim, 'auto');
        for (const r of sim.rollovers) r.resetLit();
      }
    }
  } else if (collider.tag === 'mycelium-ring' && collider.kind === 'circle') {
    if (!triggered || !sim.myceliumRing) return true;
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 4);

    if (sim.myceliumRing.consumeFullCharge()) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.myceliumBurst);
      if (sim.myceliumRing.warpToUpper && !hitBall.inLaunchLane && hitBall.respawnTimer <= 0) {
        // True Starlight Warp Vortex: teleport ball from lower vortex cleanly into upper ruins open air
        hitBall.x = sim.layout.playfieldCenterX;
        hitBall.y = 468;
        hitBall.vx = (sim.combatRng.next() - 0.5) * 180;
        hitBall.vy = -560;
        const trail = sim.ballTrails.get(hitBall.id);
        if (trail) trail.length = 0;
        if (hitBall.id === sim.world.ball.id) {
          sim.ballTrail.length = 0;
        }
      }

      // Strictly same-deck targeting (never shoot across decks to upper enemies!)
      const ringDeck = deckFromY(collider.y);
      const target = findPriorityAliveEnemy(sim, ringDeck);

      if (target) {
        const interrupted = interruptOrStaggerEnemy(sim, target, 0.35, true, false);
        const beamDmg = Math.max(1, Math.round(sim.baseAtk * 1.35));
        applyEnemyDamage(sim, target, beamDmg, interrupted, DMG_TABLE);
        spawnArcProjectile(
          sim,
          collider.x,
          collider.y,
          target.x,
          target.y,
          getDefaultArcStyle(sim.tableNumber),
          0.24,
        );
        sim.eventBus.push(
          'mycelium-burst',
          target.x,
          target.y,
          beamDmg,
          interrupted ? 1 : 0,
          target.id,
        );
      } else {
        // Upward Assault Charge Boost / Table 4 Furnace Bellows Boost:
        // +4 Leader energy + raise/extend Guard Post + upward rail boost (never cross-deck)
        addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
        if (sim.tableNumber === 4) {
          sim.bellowsBoostTimer = 6.0;
        } else {
          sim.railBoostTimer = 6.0;
        }
        activateGuardPost(sim);
        const ripple = getTableThemeRippleColors(sim.tableNumber);
        spawnResonanceWave(sim, collider.x, collider.y, 84, ripple.color, ripple.accent, 0.34);
        sim.eventBus.push(
          'mycelium-burst',
          collider.x,
          collider.y,
          EMPTY_DECK_FALLBACK_ENERGY,
          2,
          'upward-boost',
        );
      }
      recordMasterCounterStep(sim, collider.x, collider.y);
    } else {
      sim.eventBus.push(
        'mycelium-charge',
        collider.x,
        collider.y,
        sim.myceliumRing.getCharges(),
        sim.myceliumRing.requiredCharges,
        collider.id,
      );
    }

    if (
      sim.status === 'playing' &&
      sim.comboShotTarget.target === 'center-pad' &&
      sim.comboShotTarget.timer > 0
    ) {
      triggerCrossShot(sim, collider.x, collider.y, 'center-pad');
    }
  } else if (collider.tag === 'spinner') {
    if (!triggered) return true;
    const sp = sim.spinners.find((s) => s.id === collider.id);
    if (sp) {
      sim.totalHits += 1;
      sim.lastSpinnerTriggerTime[sp.side] = sim.elapsedSeconds;
      if (!sim.singleScreen) {
        handleOrbitCrossShot(sim, sp.side, hitBall.x, hitBall.y);
      }
    }
  } else {
    return false;
  }
  return true;
}
