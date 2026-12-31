import {
  CAMP_HOLE_FIRST_ENERGY,
  CAMP_HOLE_HEAL_HP,
  CAMP_HOLE_REPEAT_ENERGY,
  DRAIN_DAMAGE_HP,
  HP_PER_HALF_HEART,
  roundToHalfHeart,
} from '../../data/biomes';
import { computeAutoFlipperInput } from '../autoFlipperBot';
import { type ActiveDeck, DECK_SPLIT_Y, updateCameraState } from '../cameraController';
import { CAPTURE_FAIL_COOLDOWN, selectCaptureTarget } from '../captureSystem';
import { KICKBACK_TRIGGER_MIN_VY, StarRolloverMechanic } from '../mechanics/builtInMechanics';
import {
  advancePhysicsFrame,
  BALL_RADIUS,
  type BallState,
  type FlipperInput,
  SUB_DT,
} from '../physics';
import { RANK_ENERGY_REWARDS, RANK_MAX_DMG_LEVEL } from '../rankSystem';
import { clamp } from '../vector';
import {
  BELFRY_CHRONO_STASIS_CHARGE_MULT,
  BELFRY_PHASE_RESUME_SLOWMO_SECONDS,
  fastForwardBelfryCutscene,
  stepBelfryBossFrame,
  stepBelfryCutsceneFrame,
} from './belfryBoss';
import {
  applyInRunCreatureCapture,
  checkCaptureWindowSensorForBall,
  stepCaptureWindowTimers,
} from './captureWindow';
import { decayEnemyVisualTimers, spawnBossSporeling } from './combatSkills';
import {
  addCombo,
  addSimCoins,
  addSquadEnergy,
  addTableRankEnergy,
  applyTeamDamage,
  buildCameraFocusContext,
  deckFromY,
  findNextAliveEnemyIndex,
  findNextEligibleEnemyIndexOnDecks,
  getActiveBallDecks,
  syncLeaderUltReadyCue,
} from './coreHelpers';
import {
  flushPendingDynamicColliderRemovals,
  removeCurseTile,
  removeEchoBumper,
  removePickupMote,
  spawnCurseTileForCaster,
  spawnSealedDungeonChest,
} from './dungeonObjects';
import { handleGimmickOrEnemyHit } from './gimmickColliderHandlers';
import { grantWizardBonusCoins, stepMasterMatrixFrame } from './masterMatrix';
import {
  armUnlitKickback,
  type ColliderHitContext,
  handleTableColliderHit,
} from './tableColliderHandlers';
import {
  CAMP_PREP_BUFF_COINS,
  CAMP_PREP_BUFF_SECONDS,
  CAMP_PREP_COOLDOWN_COINS,
  CAMP_PREP_COOLDOWN_SECONDS,
  type RoomSimulation,
  SKILL_SHOT_WINDOW_SECONDS,
  SPINNER_MAX_BASE_ENERGY_NORMAL,
  SPINNER_MAX_BASE_ENERGY_OVERDRIVE,
  WIZARD_MECHANIC_BONUS_COINS,
} from './types';
import {
  handleUpperBallistaCapture,
  handleUpperBallistaFire,
  handleUpperSaucerCapture,
  handleUpperSaucerEject,
  hasUpperCaptureSlowdown,
} from './upperGimmicks';
import {
  armManualSkillShot,
  checkRoomOrWaveCleared,
  clearSingleBallTrail,
  clearSkillShot,
  cycleSkillShotTargetLane,
  handleDiverterFrontDeflect,
  handleDiverterOrbitPass,
  handleElevatedRampComplete,
  handleVaultBallSaved,
  handleVaultCaptureComplete,
  handleVaultGateHit,
  handleVaultTargetHit,
  isInReturnRailZone,
  pushSingleBallOutOfAliveEnemies,
  respawnWave,
  rotateRollovers,
  spawnNextContinuousWave,
  stepDiverterFrame,
  triggerReturnRailArc,
  trySafeSwitchDiverter,
} from './waveLifecycle';

/**
 * 480Hz substep outlane kickback rescue evaluator.
 * Strictly ignores elevated balls, ghost balls, launch-lane balls, and fast upward balls (vy <= -40).
 */
function stepOutlaneKickbacksForBall(sim: RoomSimulation, ball: BallState, subDt: number): void {
  if (sim.kickbacks.length === 0) return;
  for (let i = 0; i < sim.kickbacks.length; i += 1) {
    sim.kickbacks[i]!.tickBallCooldown(ball.id, subDt);
  }
  if (
    ball.elevation !== 'playfield' ||
    ball.isGhost ||
    ball.inLaunchLane ||
    ball.vy <= KICKBACK_TRIGGER_MIN_VY
  ) {
    return;
  }

  const dividerX = sim.layout.launchLane.dividerX;
  for (let i = 0; i < sim.kickbacks.length; i += 1) {
    const kb = sim.kickbacks[i]!;
    // Strictly confine sensor detection to the respective outlane channel (never inlane or launch lane)
    if (kb.side === 'left') {
      if (ball.x >= 46) continue;
    } else if (ball.x <= 286 || ball.x >= dividerX) {
      continue;
    }

    const dx = ball.x - kb.x;
    const dy = ball.y - kb.y;
    const triggerR = kb.radius + BALL_RADIUS;
    if (dx * dx + dy * dy > triggerR * triggerR) continue;

    const fired = kb.fireForBall(ball.id);
    if (!fired) continue;

    // Gentle <= 2u centering nudge to prevent scraping the outlane wall on launch
    ball.x += clamp(kb.x - ball.x, -2, 2);
    ball.vx = kb.launchDir.x * kb.kickSpeed;
    ball.vy = kb.launchDir.y * kb.kickSpeed;
    ball.stuckTimer = 0;

    addCombo(sim, 1, { deck: 'lower' });
    sim.totalHits += 1;
    addSquadEnergy(sim, 2);
    sim.eventBus.push(
      'kickback-fired',
      kb.x,
      kb.y,
      kb.kickSpeed,
      kb.side === 'left' ? 0 : 1,
      kb.id,
    );
    break;
  }
}

export function stepRoomFrame(
  sim: RoomSimulation,
  rawFrameDt: number,
  manualInput: FlipperInput,
): number {
  if (sim.status !== 'playing') return 0;

  if (rawFrameDt > 0 && Number.isFinite(rawFrameDt)) {
    const instFps = clamp(1 / rawFrameDt, 1, 240);
    sim.fpsEstimate = sim.fpsEstimate * 0.88 + instFps * 0.12;
  }

  // 90ms Ultimate Hitstop: freezes physics integration without accumulating fixed-step dt debt
  if (sim.ultHitstopTimer > 0) {
    const safeDt = Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, 1 / 20) : 0;
    sim.ultHitstopTimer = Math.max(0, sim.ultHitstopTimer - safeDt);
    sim.world.accumulator = 0;
    sim.world.lastSubsteps = 0;
    return 0;
  }

  // Table 5 Boss 2.0s time-stop cutscene: freezes physics & shield timers cleanly; rising-edge input fast-forwards after 0.35s
  if (sim.belfryBoss && sim.belfryBoss.phaseCutsceneTimer > 0) {
    const safeDt = Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, 1 / 20) : 0;
    const leftRising = manualInput.leftPressed && !sim.prevLeftPressed;
    const rightRising = manualInput.rightPressed && !sim.prevRightPressed;
    sim.prevLeftPressed = manualInput.leftPressed;
    sim.prevRightPressed = manualInput.rightPressed;
    if (!sim.autoFlipperBot && (leftRising || rightRising)) {
      fastForwardBelfryCutscene(sim);
    }
    stepBelfryCutsceneFrame(sim, safeDt);
    sim.world.accumulator = 0;
    sim.world.lastSubsteps = 0;
    return 0;
  }

  // Smooth 0.3s ease-in slow-motion (0.35x -> 1.0x) right after Table 5 cutscene finishes (no vy hard clamp)
  let effectiveFrameDt = rawFrameDt;
  if (sim.belfryBoss && sim.belfryBoss.phaseResumeSlowMoTimer > 0) {
    const safeDt = Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, 1 / 20) : 0;
    const progress = 1 - sim.belfryBoss.phaseResumeSlowMoTimer / BELFRY_PHASE_RESUME_SLOWMO_SECONDS;
    const timeScale = 0.35 + 0.65 * clamp(progress, 0, 1);
    sim.belfryBoss.phaseResumeSlowMoTimer = Math.max(
      0,
      sim.belfryBoss.phaseResumeSlowMoTimer - safeDt,
    );
    effectiveFrameDt = rawFrameDt * timeScale;
  }

  // Re-arm Skill Shot ONLY on rising edge when a sole primary ball settles at manual plunger rest
  // (never triggered by Lock 1, Ball Saver, or Wizard Mode spirit ball auto-plunge)
  const atManualPlungerRest =
    sim.world.balls.length === 1 &&
    sim.world.ball.atPlungerRest &&
    !sim.world.ball.isGhost &&
    !sim.world.ball.isWizardBall;
  if (atManualPlungerRest && !sim.prevMainBallAtPlungerRest && !sim.skillShot.active) {
    armManualSkillShot(sim);
  }

  // Lane Change: rising edge of left/right input rotates top ★ rollovers & Skill Shot target.
  // While waiting at plunger rest (skillShot.active && !skillShot.launched), flipper taps cycle targetLaneIndex.
  const leftRising = manualInput.leftPressed && !sim.prevLeftPressed;
  const rightRising = manualInput.rightPressed && !sim.prevRightPressed;
  if (!sim.autoFlipperBot && (leftRising || rightRising)) {
    const preLaunchCycleOnly =
      sim.world.ball.atPlungerRest && sim.skillShot.active && !sim.skillShot.launched;
    if (preLaunchCycleOnly) {
      if (sim.controlMode === 'one-hand') {
        cycleSkillShotTargetLane(sim, 1);
      } else {
        if (leftRising) cycleSkillShotTargetLane(sim, -1);
        if (rightRising) cycleSkillShotTargetLane(sim, 1);
      }
    } else if (!sim.world.ball.atPlungerRest) {
      if (sim.controlMode === 'one-hand') {
        rotateRollovers(sim, 1);
      } else {
        if (leftRising) rotateRollovers(sim, -1);
        if (rightRising) rotateRollovers(sim, 1);
      }
    }
  }
  sim.prevLeftPressed = manualInput.leftPressed;
  sim.prevRightPressed = manualInput.rightPressed;

  // Sync Capture Ring availability, overdrive step, Wizard Saver flag, empty-deck routing, and sensor presence
  let hasUpperAlivePre = false;
  let hasLowerAlivePre = false;
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive) continue;
    if (e.deck === 'upper') hasUpperAlivePre = true;
    else hasLowerAlivePre = true;
  }
  const upperFastDrop =
    !sim.singleScreen && sim.waveTransitionTimer <= 0 && !hasUpperAlivePre && hasLowerAlivePre;
  const lowerEmptyBoost =
    !sim.singleScreen && sim.waveTransitionTimer <= 0 && !hasLowerAlivePre && hasUpperAlivePre;
  sim.world.upperFastDropActive = upperFastDrop;
  sim.world.lowerEmptyBoostActive = lowerEmptyBoost;
  sim.lowerLaunchDiverter.active = upperFastDrop;
  sim.world.lowerLaunchDiverterActive = upperFastDrop;
  const preAnimDt =
    Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, 1 / 20) : 0;
  const flapTarget = upperFastDrop ? 1 : 0;
  const flapDelta = 8 * preAnimDt;
  if (sim.lowerLaunchDiverter.flapAnim < flapTarget) {
    sim.lowerLaunchDiverter.flapAnim = Math.min(1, sim.lowerLaunchDiverter.flapAnim + flapDelta);
  } else if (sim.lowerLaunchDiverter.flapAnim > flapTarget) {
    sim.lowerLaunchDiverter.flapAnim = Math.max(0, sim.lowerLaunchDiverter.flapAnim - flapDelta);
  }
  if (sim.lowerLaunchDiverter.gateKickAnim > 0) {
    sim.lowerLaunchDiverter.gateKickAnim = Math.max(
      0,
      sim.lowerLaunchDiverter.gateKickAnim - 5.5 * preAnimDt,
    );
  }
  if (sim.upperBallista) {
    sim.upperBallista.sleeping = sim.singleScreen ? false : !hasUpperAlivePre;
  }
  if (sim.upperSaucer) {
    sim.upperSaucer.fastDropMode = upperFastDrop;
  }

  sim.world.wizardSaverActive =
    !sim.singleScreen && sim.masterMatrix.wizardActive && sim.masterMatrix.wizardSaverTimer > 0;
  if (sim.captureRing && sim.layout.captureRing) {
    const preTarget = selectCaptureTarget(
      sim.enemies,
      sim.layout.captureRing.x,
      sim.layout.captureRing.y,
      sim.unlockedSet,
    );
    sim.lockedCaptureTargetId = preTarget?.id ?? null;
    sim.captureRing.setAvailable(preTarget !== null);
  } else {
    sim.lockedCaptureTargetId = null;
  }
  const preOverdriveMult = sim.overdriveTimer > 0 ? 2 : 1;
  sim.myceliumRing?.setChargeStep(preOverdriveMult);
  for (const r of sim.rollovers) r.syncBallPresence(sim.world.balls);
  sim.myceliumRing?.syncBallPresence(sim.world.balls);
  for (const g of sim.runeGates) g.syncBallPresence(sim.world.balls);
  for (const sp of sim.spinners) {
    sp.overdriveMult = preOverdriveMult;
    sp.syncBallPresence(sim.world.balls);
  }
  for (const plate of sim.pressurePlates) plate.syncBallPresence(sim.world.balls);
  for (const brazier of sim.braziers) brazier.syncBallPresence(sim.world.balls);

  // Table 3 Starfall Enchant expands enemy attack-only hit radius by +3u (zero wall/solid collision change)
  sim.world.enemyExtraHitRadius =
    sim.ballEnchantTimer > 0 && sim.ballEnchantKind === 'starfall' ? 3 : 0;

  if (sim.diverter) {
    const preDt = Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, 1 / 20) : 0;
    if (sim.diverter.flutterTimer > 0) {
      sim.diverter.flutterTimer = Math.max(0, sim.diverter.flutterTimer - preDt);
    }
    trySafeSwitchDiverter(sim);
  }

  const { mechanicByColliderId } = sim;
  const prevDrainCount = sim.world.drainCount;
  const wasSkillShotLaunchedPreStep = sim.skillShot.active && sim.skillShot.launched;

  let steps = 0;
  sim.isSteppingPhysics = true;
  try {
    steps = advancePhysicsFrame(
      sim.world,
      effectiveFrameDt,
      () => {
        if (!sim.autoFlipperBot) return manualInput;
        let bonusTargets:
          | { readonly x: number; readonly y: number; readonly priority: number }[]
          | undefined;
        if (sim.singleScreen && (sim.curseTiles.length > 0 || sim.dungeonChest)) {
          bonusTargets = [];
          for (let ci = 0; ci < sim.curseTiles.length; ci += 1) {
            const c = sim.curseTiles[ci]!;
            if (!c.dispelled) bonusTargets.push({ x: c.x, y: c.y, priority: 0.72 });
          }
          if (sim.dungeonChest && sim.dungeonChest.locks > 0) {
            bonusTargets.push({
              x: sim.dungeonChest.x,
              y: sim.dungeonChest.y,
              priority: 0.35,
            });
          }
        }
        return computeAutoFlipperInput(
          sim.world,
          sim.botProfile,
          sim.combatRng,
          sim,
          SUB_DT,
          sim.enemies,
          bonusTargets,
        );
      },
      sim.eventBus,
      {
        onSubstepForce: (ball, subDt) => {
          if (sim.status !== 'playing') return;
          sim.sporeGeyser?.applyForceToBall(ball, subDt);
          sim.gravityWell?.applyForceToBall(ball, subDt);
          stepOutlaneKickbacksForBall(sim, ball, subDt);
          checkCaptureWindowSensorForBall(sim, ball);
        },
        onFlipperContact: (_side, isLower) => {
          if (isLower && sim.skillShot.active && sim.skillShot.launched) {
            clearSkillShot(sim);
          }
        },
        onLaunchLaneExit: (ball) => {
          if (
            !ball.isWizardBall &&
            !ball.isGhost &&
            sim.skillShot.active &&
            !sim.skillShot.launched &&
            ball.respawnTimer <= 0
          ) {
            sim.skillShot.launched = true;
            sim.skillShot.windowTimer = SKILL_SHOT_WINDOW_SECONDS;
          }
        },
        onLowerLaunchExit: (ball, exitSpeed, sweetSpot) => {
          sim.lowerLaunchDiverter.gateKickAnim = 1.0;
          if (!ball.isWizardBall && !ball.isGhost && sim.skillShot.active) {
            clearSkillShot(sim);
          }
          if (sweetSpot && sim.status === 'playing') {
            addCombo(sim, 2, { deck: 'lower' });
            addSimCoins(sim, 1, 'mechanic');
            addSquadEnergy(sim, 6);
          }
          sim.eventBus.push('lower-launch-divert', ball.x, ball.y, sweetSpot ? 1 : 0, exitSpeed);
        },
        onCampHoleTrigger: (_ball, isFirstHealMode) => {
          if (sim.status !== 'playing') return;
          const hole = sim.layout.campHole;
          const hx = hole?.x ?? 268;
          const hy = hole?.y ?? 956;
          const hid = hole?.id ?? 'camp-hole';

          if (sim.hp < sim.maxHp) {
            // Preserve existing 5-HP atomic (+10 HP / +1 heart) first-visit heal per stage
            if (isFirstHealMode && !sim.campHoleHealedThisStage) {
              const healHp = roundToHalfHeart(CAMP_HOLE_HEAL_HP, HP_PER_HALF_HEART);
              sim.hp = Math.min(sim.maxHp, sim.hp + healHp);
              addSquadEnergy(sim, CAMP_HOLE_FIRST_ENERGY);
              sim.campHoleHealedThisStage = true;
              sim.world.campHoleInstantEject = true;
              sim.eventBus.push('camp-hole-enter', hx, hy, healHp, CAMP_HOLE_FIRST_ENERGY, hid);
            } else {
              addSquadEnergy(sim, CAMP_HOLE_REPEAT_ENERGY);
              sim.eventBus.push('camp-hole-repeat', hx, hy, CAMP_HOLE_REPEAT_ENERGY, 0, hid);
            }
            return;
          }

          // Full HP: Camp Prep (20s cooldown) -> arm 1 unlit kickback OR grant 6s +20% ballDirect buff +5 coins
          if (sim.campPrepCooldown <= 0) {
            sim.campPrepCooldown = CAMP_PREP_COOLDOWN_SECONDS;
            const armedKickback = armUnlitKickback(sim);
            if (armedKickback) {
              sim.eventBus.push('camp-hole-prep', hx, hy, 1, 0, hid);
            } else {
              sim.campPrepBuffTimer = CAMP_PREP_BUFF_SECONDS;
              addSimCoins(sim, CAMP_PREP_BUFF_COINS, 'mechanic');
              sim.eventBus.push('camp-hole-prep', hx, hy, 2, CAMP_PREP_BUFF_COINS, hid);
            }
          } else {
            // Cooling down at full HP: lightweight +2 coins & +1 combo feedback without resetting buff
            addSimCoins(sim, CAMP_PREP_COOLDOWN_COINS, 'mechanic');
            addCombo(sim, 1, { deck: 'lower' });
            sim.eventBus.push('camp-hole-prep', hx, hy, 0, CAMP_PREP_COOLDOWN_COINS, hid);
          }
        },
        onRampEnter: (ball, ramp, approachSpeed) => {
          clearSingleBallTrail(sim, ball);
          sim.rampEntryFlashTimer = 0.22;
          sim.eventBus.push(
            'ramp-enter',
            ramp.entryX,
            ramp.entryY,
            approachSpeed,
            sim.rampComboCount,
            ramp.id,
          );
        },
        onRampComplete: (ball, ramp) => {
          handleElevatedRampComplete(sim, ball, ramp);
        },
        onVaultTargetHit: (_ball, vault, targetIndex, allCleared) => {
          handleVaultTargetHit(sim, vault, targetIndex, allCleared);
        },
        onVaultGateHit: (ball, vault) => {
          handleVaultGateHit(sim, ball, vault);
        },
        onVaultCaptureComplete: (vault, mode, ball) => {
          handleVaultCaptureComplete(sim, vault, mode, ball);
        },
        onVaultBallEjected: (ball) => {
          pushSingleBallOutOfAliveEnemies(sim, ball);
          clearSingleBallTrail(sim, ball);
        },
        onVaultBallSaved: (ball, vault) => {
          handleVaultBallSaved(sim, ball, vault);
        },
        onWizardBallSaved: (ball) => {
          clearSkillShot(sim);
          sim.eventBus.push('wizard-ball-saved', ball.x, ball.y, 1, 0, 'wizard-saver');
        },
        onDiverterOrbitPass: (_ball, diverter) => {
          handleDiverterOrbitPass(sim, diverter);
        },
        onDiverterFrontDeflect: (_ball, diverter, contactX, contactY) => {
          handleDiverterFrontDeflect(sim, diverter, contactX, contactY);
        },
        onBallistaCapture: (ball, ballista) => {
          handleUpperBallistaCapture(sim, ball, ballista);
        },
        onBallistaFire: (ball, ballista, angle, autoTimeout) => {
          handleUpperBallistaFire(sim, ball, ballista, angle, autoTimeout);
        },
        onSaucerCapture: (ball, saucer) => {
          handleUpperSaucerCapture(sim, ball, saucer);
        },
        onSaucerEject: (ball, saucer, angle) => {
          handleUpperSaucerEject(sim, ball, saucer, angle);
        },
        onColliderHit: (collider, impactSpeed, nx, ny, hitBall) => {
          if (sim.status !== 'playing') return;
          const hitDeck = deckFromY(hitBall.y);

          const mech = mechanicByColliderId.get(collider.id);
          const wasRolloverLit =
            collider.tag === 'rollover' && mech instanceof StarRolloverMechanic
              ? mech.isLit()
              : false;
          const preTargetMech =
            collider.tag === 'target'
              ? sim.dropTargets.find((t) => t.id === collider.id)
              : undefined;
          const wasTargetLit = preTargetMech ? preTargetMech.isLit() : false;
          const triggered = mech
            ? mech.onBallInteract({
                colliderId: collider.id,
                ballId: hitBall.id,
                ballX: hitBall.x,
                ballY: hitBall.y,
                impactSpeed,
                normalX: nx,
                normalY: ny,
              })
            : true;

          const hitCtx: ColliderHitContext = {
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
          };
          if (!handleTableColliderHit(hitCtx)) {
            handleGimmickOrEnemyHit(hitCtx);
          }
        },
      },
    );
  } finally {
    sim.isSteppingPhysics = false;
    flushPendingDynamicColliderRemovals(sim);
  }

  // Prune exited balls from sensor presence sets after physics step
  for (const r of sim.rollovers) r.syncBallPresence(sim.world.balls);
  sim.myceliumRing?.syncBallPresence(sim.world.balls);
  for (const g of sim.runeGates) g.syncBallPresence(sim.world.balls);
  for (const sp of sim.spinners) sp.syncBallPresence(sim.world.balls);
  for (const plate of sim.pressurePlates) plate.syncBallPresence(sim.world.balls);
  for (const brazier of sim.braziers) brazier.syncBallPresence(sim.world.balls);

  const simDt = steps * SUB_DT;
  sim.elapsedSeconds += simDt;
  if (sim.ultChargeLockTimer > 0) {
    sim.ultChargeLockTimer = Math.max(0, sim.ultChargeLockTimer - simDt);
  }
  if (sim.ultCooldownTimer > 0) {
    sim.ultCooldownTimer = Math.max(0, sim.ultCooldownTimer - simDt);
    if (sim.ultCooldownTimer === 0) {
      syncLeaderUltReadyCue(sim);
    }
  }
  if (sim.railArcCooldown > 0) {
    sim.railArcCooldown = Math.max(0, sim.railArcCooldown - simDt);
  }
  if (sim.railBoostTimer > 0) {
    sim.railBoostTimer = Math.max(0, sim.railBoostTimer - simDt);
  }
  if (sim.temperedBallTimer > 0) {
    sim.temperedBallTimer = Math.max(0, sim.temperedBallTimer - simDt);
  }
  if (sim.campPrepCooldown > 0) {
    sim.campPrepCooldown = Math.max(0, sim.campPrepCooldown - simDt);
  }
  if (sim.campPrepBuffTimer > 0) {
    sim.campPrepBuffTimer = Math.max(0, sim.campPrepBuffTimer - simDt);
  }
  if (sim.skillShot.flashTimer > 0) {
    sim.skillShot.flashTimer = Math.max(0, sim.skillShot.flashTimer - simDt);
  }
  if (wasSkillShotLaunchedPreStep && sim.skillShot.active && sim.skillShot.launched) {
    sim.skillShot.windowTimer = Math.max(0, sim.skillShot.windowTimer - simDt);
    if (sim.skillShot.windowTimer === 0) {
      clearSkillShot(sim);
    }
  }
  if (sim.bellowsBoostTimer > 0) {
    sim.bellowsBoostTimer = Math.max(0, sim.bellowsBoostTimer - simDt);
  }
  if (sim.guardPostCounterCooldown > 0) {
    sim.guardPostCounterCooldown = Math.max(0, sim.guardPostCounterCooldown - simDt);
  }
  if (sim.rampComboTimer > 0 && sim.waveTransitionTimer <= 0) {
    sim.rampComboTimer = Math.max(0, sim.rampComboTimer - simDt);
    if (sim.rampComboTimer === 0) {
      sim.rampComboCount = 0;
    }
  }
  if (sim.rampSurgeTimer > 0) {
    sim.rampSurgeTimer = Math.max(0, sim.rampSurgeTimer - simDt);
    if (sim.rampSurgeTimer === 0) {
      sim.rampSurgeBonus = 0;
    }
  }
  if (sim.vaultSurgeTimer > 0) {
    sim.vaultSurgeTimer = Math.max(0, sim.vaultSurgeTimer - simDt);
    if (sim.vaultSurgeTimer === 0) {
      sim.vaultSurgeBonus = 0;
    }
  }
  if (sim.divertedStrikeTimer > 0) {
    sim.divertedStrikeTimer = Math.max(0, sim.divertedStrikeTimer - simDt);
    if (sim.divertedStrikeTimer === 0) {
      sim.divertedStrikeBoost = 0;
    }
  }
  stepDiverterFrame(sim, simDt);
  if (sim.rampEntryFlashTimer > 0) {
    sim.rampEntryFlashTimer = Math.max(0, sim.rampEntryFlashTimer - simDt);
  }
  for (let i = 0; i < sim.supportPassives.length; i += 1) {
    const p = sim.supportPassives[i]!;
    if (p.cooldownTimer > 0) {
      p.cooldownTimer = Math.max(0, p.cooldownTimer - simDt);
    }
    if (p.procFlashTimer > 0) {
      p.procFlashTimer = Math.max(0, p.procFlashTimer - simDt);
    }
  }

  // Update Overdrive timer (8s double spinner combo/rank yield + 2-charge center pad; spinner ult energy stays capped)
  if (sim.overdriveTimer > 0) {
    sim.overdriveTimer = Math.max(0, sim.overdriveTimer - simDt);
    if (sim.overdriveTimer === 0) {
      sim.myceliumRing?.setChargeStep(1);
      for (const sp of sim.spinners) sp.overdriveMult = 1;
    }
  }

  // Settle Spinner damped rotation ticks (capped base energy <= 6 per spin even during Overdrive)
  const spinnerMult = sim.overdriveTimer > 0 ? 2 : 1;
  const spinnerComboMult = spinnerMult * (sim.masterMatrix.wizardActive ? 2 : 1);
  const maxSpinEnergy =
    spinnerMult > 1 ? SPINNER_MAX_BASE_ENERGY_OVERDRIVE : SPINNER_MAX_BASE_ENERGY_NORMAL;
  for (const sp of sim.spinners) {
    sp.overdriveMult = spinnerMult;
    const ticksDone = sp.consumeTicks(simDt);
    if (ticksDone > 0 && sim.status === 'playing') {
      const vis = sp.getVisualState();
      const spinnerDeck = deckFromY(vis.y);
      grantWizardBonusCoins(sim, WIZARD_MECHANIC_BONUS_COINS);
      for (let t = 0; t < ticksDone; t += 1) {
        addCombo(sim, spinnerComboMult, { grantRelicEnergy: false, deck: spinnerDeck });
        const remaining = Math.max(0, maxSpinEnergy - sp.spinEnergyGranted);
        const energyGrant = Math.min(1, remaining);
        if (energyGrant > 0) {
          sp.spinEnergyGranted += energyGrant;
          addSquadEnergy(sim, energyGrant);
        }
        addTableRankEnergy(sim, spinnerMult);
        sim.eventBus.push('spinner-tick', vis.x, vis.y, spinnerComboMult, sp.pendingTicks, sp.id);
      }
    }
  }

  // Update Cross-Shot Combo Insert countdown
  if (sim.comboShotTarget.timer > 0 && sim.waveTransitionTimer <= 0) {
    sim.comboShotTarget.timer = Math.max(0, sim.comboShotTarget.timer - simDt);
    if (sim.comboShotTarget.timer === 0) {
      sim.comboShotTarget.target = null;
      sim.comboShotTarget.chainCount = 0;
    }
  }

  // Update Ball Enchant countdown
  if (sim.ballEnchantTimer > 0) {
    sim.ballEnchantTimer = Math.max(0, sim.ballEnchantTimer - simDt);
    if (sim.ballEnchantTimer === 0) {
      const prevKind = sim.ballEnchantKind;
      sim.ballEnchantKind = null;
      sim.world.enemyExtraHitRadius = 0;
      if (sim.tableNumber === 5 && prevKind === 'chrono-stasis') {
        for (let i = 0; i < sim.dropTargets.length; i += 1) {
          const t = sim.dropTargets[i]!;
          if (t.bank === 'right') t.resetLit();
        }
      }
    }
  }

  // Spawn 1 Sealed Dungeon Chest ~3s into each dungeon stage (prioritizing open safe slots)
  if (
    sim.mode === 'dungeon' &&
    sim.status === 'playing' &&
    !sim.dungeonChestSpawnedThisStage &&
    sim.elapsedSeconds >= sim.dungeonChestSpawnDelay
  ) {
    spawnSealedDungeonChest(sim);
  }
  if (sim.dungeonChest) {
    if (sim.dungeonChest.hitCooldown > 0) {
      sim.dungeonChest.hitCooldown = Math.max(0, sim.dungeonChest.hitCooldown - simDt);
    }
    if (sim.dungeonChest.pulse > 0) {
      sim.dungeonChest.pulse = Math.max(0, sim.dungeonChest.pulse - simDt * 4.5);
    }
  }

  const activeBallDecks = getActiveBallDecks(sim);

  // Update Curse Tiles TTL -> pause while no live ball occupies that deck;
  // timeout boosts caster charge by +0.25 (capped at 0.90 so returning players still have reaction time)
  for (let i = sim.curseTiles.length - 1; i >= 0; i -= 1) {
    const curse = sim.curseTiles[i]!;
    if (activeBallDecks.has(curse.deck)) {
      curse.ttl -= simDt;
    }
    if (curse.ttl <= 0 || curse.dispelled) {
      const cx = curse.x;
      const cy = curse.y;
      const casterId = curse.casterId;
      const wasDispelled = curse.dispelled;
      removeCurseTile(sim, curse.id);
      if (!wasDispelled && sim.status === 'playing') {
        const caster = sim.enemyById.get(casterId);
        if (caster?.alive) {
          caster.chargeProgress = Math.max(
            caster.chargeProgress,
            Math.min(0.9, caster.chargeProgress + 0.25),
          );
        }
        sim.eventBus.push('curse-tile-explode', cx, cy, 25, 0, casterId);
      }
    }
  }

  // Update Echo Bumpers & Pickup Motes TTL/cooldowns and prune expired entities
  for (let i = sim.echoBumpers.length - 1; i >= 0; i -= 1) {
    const echo = sim.echoBumpers[i]!;
    if (echo.hitCooldown > 0) echo.hitCooldown = Math.max(0, echo.hitCooldown - simDt);
    if (echo.pulse > 0) echo.pulse = Math.max(0, echo.pulse - simDt * 5);
    echo.ttl -= simDt;
    if (echo.ttl <= 0) {
      removeEchoBumper(sim, echo.id);
    }
  }
  for (let i = sim.pickupMotes.length - 1; i >= 0; i -= 1) {
    const mote = sim.pickupMotes[i]!;
    mote.ttl -= simDt;
    if (mote.ttl <= 0 || mote.collected) {
      removePickupMote(sim, mote.id);
    }
  }

  // Track upward return rail climbs -> trigger Break Arc when exiting to upper deck
  for (const b of sim.world.balls) {
    if (b.respawnTimer > 0 || b.inLaunchLane || b.elevation === 'elevated') {
      sim.ballInReturnRailIds.delete(b.id);
      continue;
    }
    if (isInReturnRailZone(b.x, b.y) && b.vy < -80) {
      if (sim.railBoostTimer > 0 && b.vy > -820) {
        b.vy = -820;
        sim.railBoostTimer = 0;
      } else if (sim.bellowsBoostTimer > 0 && b.vy > -780) {
        b.vy = Math.max(-780, b.vy - 120 * simDt * 60);
      } else if ((sim.rampSurgeTimer > 0 || sim.vaultSurgeTimer > 0) && b.vy > -760) {
        b.vy = Math.max(-760, b.vy - 95 * simDt * 60);
      }
      sim.ballInReturnRailIds.add(b.id);
    } else if (sim.ballInReturnRailIds.has(b.id) && b.y < 512) {
      sim.ballInReturnRailIds.delete(b.id);
      if (sim.bellowsBoostTimer > 0) {
        sim.temperedBallTimer = Math.max(sim.temperedBallTimer, 2.5);
      }
      if (sim.railArcCooldown <= 0 && sim.status === 'playing') {
        triggerReturnRailArc(sim, b.x, b.y);
      }
    } else if (b.y > 860) {
      sim.ballInReturnRailIds.delete(b.id);
    }
  }

  // Detect first safe upper->lower drop for Tier 2 newbie toast (twin-deck only)
  const mainBall = sim.world.ball;
  if (!sim.singleScreen && !mainBall.inLaunchLane && mainBall.respawnTimer <= 0) {
    const curDeck: ActiveDeck = mainBall.y < DECK_SPLIT_Y ? 'upper' : 'lower';
    if (
      !sim.safeDropEmitted &&
      sim.prevBallDeck === 'upper' &&
      curDeck === 'lower' &&
      mainBall.y > 668
    ) {
      sim.safeDropEmitted = true;
      sim.eventBus.push('deck-drop-safe', mainBall.x, mainBall.y, 0, 0, 'safe-drop');
    }
    sim.prevBallDeck = curDeck;
  }

  // Handle lower-deck drain penalty (with bubble_charm free drain save)
  if (sim.world.drainCount > prevDrainCount) {
    clearSkillShot(sim);
    if (sim.freeDrainSavesLeft > 0) {
      sim.freeDrainSavesLeft -= 1;
      sim.eventBus.push('bubble-saved', sim.layout.playfieldCenterX, sim.layout.height - 20, 1);
    } else {
      // Preserve combo during wave transition grace buffer
      if (sim.waveTransitionTimer <= 0) {
        sim.combo = 0;
      }
      applyTeamDamage(sim, DRAIN_DAMAGE_HP);
      for (const kb of sim.kickbacks) {
        kb.resetForNewBall();
      }
    }
  }

  // Update mechanic animations & timers
  for (const mech of sim.mechanics) {
    mech.update(simDt);
  }
  stepCaptureWindowTimers(sim, simDt);

  // Update flying capture ball, curved arc projectiles, resonance waves & frost crackle arcs
  if (sim.captureProjectile) {
    sim.captureProjectile.elapsed += simDt;
    if (sim.captureProjectile.elapsed >= sim.captureProjectile.duration) {
      sim.captureProjectile = null;
    }
  }
  for (let i = sim.arcProjectiles.length - 1; i >= 0; i -= 1) {
    const proj = sim.arcProjectiles[i]!;
    proj.elapsed += simDt;
    if (proj.elapsed >= proj.duration) {
      sim.arcProjectiles.splice(i, 1);
    }
  }
  for (let i = sim.resonanceWaves.length - 1; i >= 0; i -= 1) {
    const wave = sim.resonanceWaves[i]!;
    wave.elapsed += simDt;
    if (wave.elapsed >= wave.duration) {
      sim.resonanceWaves.splice(i, 1);
    }
  }
  for (let i = sim.frostArcs.length - 1; i >= 0; i -= 1) {
    const arc = sim.frostArcs[i]!;
    arc.elapsed += simDt;
    if (arc.elapsed >= arc.duration) {
      sim.frostArcs.splice(i, 1);
    }
  }

  // Update enemies (cooldowns, freeze timers, break timers, capture shake resolution)
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (enemy.hitCooldown > 0) enemy.hitCooldown = Math.max(0, enemy.hitCooldown - simDt);
    if (enemy.mercyInvulnTimer > 0) {
      enemy.mercyInvulnTimer = Math.max(0, enemy.mercyInvulnTimer - simDt);
    }
    decayEnemyVisualTimers(enemy, simDt);
    if (enemy.freezeTimer > 0) enemy.freezeTimer = Math.max(0, enemy.freezeTimer - simDt);
    if (enemy.freezeCooldown > 0) enemy.freezeCooldown = Math.max(0, enemy.freezeCooldown - simDt);
    if (enemy.moltenVulnerableTimer > 0) {
      enemy.moltenVulnerableTimer = Math.max(0, enemy.moltenVulnerableTimer - simDt);
    }
    if (enemy.captureCooldown > 0) {
      enemy.captureCooldown = Math.max(0, enemy.captureCooldown - simDt);
    }
    if (enemy.broken) {
      enemy.breakTimer = Math.max(0, enemy.breakTimer - simDt);
      if (enemy.breakTimer === 0) {
        enemy.broken = false;
      }
    }
    if (enemy.alive && enemy.captureShakeTimer > 0) {
      enemy.captureShakeTimer = Math.max(0, enemy.captureShakeTimer - simDt);
      if (enemy.captureShakeTimer === 0) {
        if (enemy.pendingCaptureSuccess) {
          enemy.captured = true;
          enemy.alive = false;
          enemy.collider.active = false;
          addTableRankEnergy(
            sim,
            enemy.isElite ? RANK_ENERGY_REWARDS.eliteOrChest : RANK_ENERGY_REWARDS.normalEnemy,
          );
          sim.eventBus.push('capture-success', enemy.x, enemy.y, 1, 0, enemy.creatureId);
          applyInRunCreatureCapture(sim, enemy.creatureId, enemy.x, enemy.y);

          const nextAlive = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
          if (nextAlive === -1) {
            checkRoomOrWaveCleared(sim);
          } else if (!sim.enemies[sim.activeEnemyIndex]?.alive) {
            sim.activeEnemyIndex = nextAlive;
          }
        } else {
          enemy.captureCooldown = CAPTURE_FAIL_COOLDOWN;
          enemy.squash = 0.8;
          sim.eventBus.push('capture-fail', enemy.x, enemy.y, 0, 0, enemy.id);
        }
      }
    }
  }

  // Same-deck single-enemy action queue & continuous 3-wave transition timer:
  // Leader Ultimate is strictly manual-only (never auto-cast!).
  if (sim.status === 'playing') {
    syncLeaderUltReadyCue(sim);
    if (sim.waveTransitionTimer > 0) {
      sim.waveTransitionTimer = Math.max(0, sim.waveTransitionTimer - simDt);
      if (sim.waveTransitionTimer === 0) {
        spawnNextContinuousWave(sim);
      }
    }
    if (!sim.singleScreen) {
      stepMasterMatrixFrame(sim, simDt);
    }
    if (sim.belfryBoss) {
      stepBelfryBossFrame(sim, simDt);
    }
    if (sim.waveTransitionTimer > 0) {
      // Hold enemy charging & sandbox respawn while wave transition banner is active
    } else if (sim.mode === 'sandbox' && sim.waveRespawnTimer > 0) {
      sim.waveRespawnTimer = Math.max(0, sim.waveRespawnTimer - simDt);
      if (sim.waveRespawnTimer === 0) {
        respawnWave(sim);
      }
    } else if (activeBallDecks.size > 0) {
      let active = sim.enemies[sim.activeEnemyIndex];
      if (!active?.alive || active.broken || !activeBallDecks.has(active.deck)) {
        const nextIdx = findNextEligibleEnemyIndexOnDecks(
          sim.enemies,
          sim.activeEnemyIndex,
          activeBallDecks,
          sim.camera.activeDeck,
        );
        if (nextIdx >= 0) {
          sim.activeEnemyIndex = nextIdx;
          active = sim.enemies[nextIdx];
        } else {
          active = undefined;
        }
      }
      if (
        active?.alive &&
        !active.broken &&
        active.freezeTimer <= 0 &&
        activeBallDecks.has(active.deck) &&
        active.captureShakeTimer <= 0 &&
        !sim.vaultState?.capturingBall
      ) {
        const prevCharge = active.chargeProgress;
        let chargeRateMult =
          (active.deck === 'upper' || sim.singleScreen) && hasUpperCaptureSlowdown(sim) ? 0.25 : 1;
        if (sim.ballEnchantTimer > 0 && sim.ballEnchantKind === 'chrono-stasis') {
          chargeRateMult *= BELFRY_CHRONO_STASIS_CHARGE_MULT;
        }
        active.chargeProgress += (simDt / active.chargeDuration) * chargeRateMult;
        if (
          (active.isElite || active.isBoss) &&
          prevCharge < 0.5 &&
          active.chargeProgress >= 0.5 &&
          (!sim.belfryBoss || sim.belfryBoss.phase >= 2)
        ) {
          spawnCurseTileForCaster(sim, active);
        }
        if (active.chargeProgress >= 1) {
          active.chargeProgress = 0;
          active.squash = 0.85;
          applyTeamDamage(sim, active.attackDamage);

          // Flag whether attacking enemy was offscreen above (1), below (2), or onscreen (0)
          const offscreenDir = sim.singleScreen
            ? 0
            : active.y + active.radius < sim.camera.cameraY + 6
              ? 1
              : active.y - active.radius > sim.camera.cameraY + sim.camera.viewportHeight - 6
                ? 2
                : 0;
          sim.eventBus.push(
            'enemy-attack',
            active.x,
            active.y,
            active.attackDamage,
            offscreenDir,
            active.id,
          );
          if (active.isBoss && !sim.belfryBoss && sim.status === 'playing') {
            spawnBossSporeling(sim);
          }
          const nextIdx = findNextEligibleEnemyIndexOnDecks(
            sim.enemies,
            sim.activeEnemyIndex,
            activeBallDecks,
            sim.camera.activeDeck,
          );
          if (nextIdx >= 0) {
            sim.activeEnemyIndex = nextIdx;
          }
        }
      }
    }
  }

  // Refresh capture target lock after step
  if (sim.captureRing && sim.layout.captureRing) {
    const postTarget = selectCaptureTarget(
      sim.enemies,
      sim.layout.captureRing.x,
      sim.layout.captureRing.y,
      sim.unlockedSet,
    );
    sim.lockedCaptureTargetId = postTarget?.id ?? null;
    sim.captureRing.setAvailable(postTarget !== null);
  } else {
    sim.lockedCaptureTargetId = null;
  }

  // Mirror Skill Shot state for legacy HUD/debug fields and track manual plunger rest edge
  sim.skillShotLaneIndex = sim.skillShot.targetLaneIndex;
  sim.skillShotReady = sim.skillShot.active;
  sim.prevMainBallAtPlungerRest =
    sim.world.balls.length === 1 && sim.world.ball.atPlungerRest && !sim.world.ball.isGhost;

  // Decay upper ballista post-fire hold & manual camera deck override timers
  if (sim.upperBallistaPostFireTimer > 0) {
    sim.upperBallistaPostFireTimer = Math.max(0, sim.upperBallistaPostFireTimer - simDt);
  }
  if (sim.cameraManualOverrideTimer > 0) {
    sim.cameraManualOverrideTimer = Math.max(0, sim.cameraManualOverrideTimer - simDt);
    if (sim.cameraManualOverrideTimer === 0) {
      sim.cameraManualOverrideDeck = null;
    }
  }
  if (sim.cameraManualOverrideDeck !== null) {
    const targetDeck = sim.cameraManualOverrideDeck;
    const hasLiveOnTarget = sim.world.balls.some(
      (b) =>
        b.respawnTimer <= 0 && (targetDeck === 'upper' ? b.y < DECK_SPLIT_Y : b.y >= DECK_SPLIT_Y),
    );
    const ballistaFiredWithoutUpperReal =
      targetDeck === 'upper' &&
      sim.upperBallistaPostFireTimer > 0 &&
      !sim.world.balls.some((b) => b.respawnTimer <= 0 && !b.isGhost && b.y < DECK_SPLIT_Y);
    if (!hasLiveOnTarget || ballistaFiredWithoutUpperReal) {
      sim.cameraManualOverrideDeck = null;
      sim.cameraManualOverrideTimer = 0;
    }
  }

  // Update twin-deck camera with 4-tier multiball focus & hysteresis
  updateCameraState(sim.camera, sim.world.balls, simDt, buildCameraFocusContext(sim));

  // Record smooth per-ball trails scaled by Rank (Lv.1: 6, Lv.2-4: 10, Lv.5: 12)
  const maxTrailLen = sim.rankLevel >= RANK_MAX_DMG_LEVEL ? 12 : sim.rankLevel >= 2 ? 10 : 6;
  const activeBallIds = new Set<number>();
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    activeBallIds.add(b.id);
    let trail = sim.ballTrails.get(b.id);
    if (!trail) {
      trail = [];
      sim.ballTrails.set(b.id, trail);
    }
    if (b.respawnTimer <= 0) {
      trail.push({ x: b.x, y: b.y });
      while (trail.length > maxTrailLen) {
        trail.shift();
      }
    } else if (trail.length > 0) {
      trail.length = 0;
    }
  }
  for (const id of sim.ballTrails.keys()) {
    if (!activeBallIds.has(id)) {
      sim.ballTrails.delete(id);
    }
  }
  sim.ballTrail = sim.ballTrails.get(sim.world.ball.id) ?? [];

  return steps;
}
