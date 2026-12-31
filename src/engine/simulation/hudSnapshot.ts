import { WAVES_PER_TABLE } from '../../data/biomes';
import { type ActiveDeck, DECK_SPLIT_Y } from '../cameraController';
import { getRankProgressFraction } from '../rankSystem';
import { clamp } from '../vector';
import { hasLeaderUltimateTarget } from './combatSkills';
import { getActiveBallDecks } from './coreHelpers';
import { countLitMasterBadges } from './masterMatrix';
import {
  DANGER_CHARGE_THRESHOLD,
  type LeaderUltimateHud,
  type RoomHudSnapshot,
  type RoomSimulation,
  type SimEnemy,
  type SupportPassiveHud,
} from './types';

export function getRoomHudSnapshot(sim: RoomSimulation): RoomHudSnapshot {
  let enemiesRemaining = 0;
  let hasUpperAlive = false;
  let hasLowerAlive = false;
  let upperEnemyChargingDanger = false;
  let bossEnemy: SimEnemy | null = null;
  for (const enemy of sim.enemies) {
    if (enemy.alive) {
      enemiesRemaining += 1;
      if (enemy.deck === 'upper') {
        hasUpperAlive = true;
        if (!enemy.broken && enemy.chargeProgress >= DANGER_CHARGE_THRESHOLD) {
          upperEnemyChargingDanger = true;
        }
      } else {
        hasLowerAlive = true;
      }
    }
    if (enemy.isBoss) bossEnemy = enemy;
  }
  let upperBallCount = 0;
  let lowerBallCount = 0;
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (b.respawnTimer > 0) continue;
    if (b.y < DECK_SPLIT_Y) upperBallCount += 1;
    else lowerBallCount += 1;
  }
  const activeBallDecks = getActiveBallDecks(sim);
  const activeEnemy = sim.enemies[sim.activeEnemyIndex];
  const isCharging = Boolean(
    activeEnemy?.alive && !activeEnemy.broken && activeBallDecks.has(activeEnemy.deck),
  );
  const chargingOffscreen =
    !sim.singleScreen && isCharging && activeEnemy
      ? activeEnemy.y + activeEnemy.radius < sim.camera.cameraY + 6 ||
        activeEnemy.y - activeEnemy.radius > sim.camera.cameraY + sim.camera.viewportHeight - 6
      : false;
  const offscreenObjectiveDeck: ActiveDeck | null = sim.singleScreen
    ? null
    : sim.camera.activeDeck === 'lower' && !hasLowerAlive && hasUpperAlive
      ? 'upper'
      : sim.camera.activeDeck === 'upper' && !hasUpperAlive && hasLowerAlive
        ? 'lower'
        : null;

  const stageTargetsRemaining =
    sim.stage === 3 && bossEnemy ? (bossEnemy.alive ? 1 : 0) : enemiesRemaining;

  const leader = sim.squad[0];
  const ultCooldownRounded = Number(sim.ultCooldownTimer.toFixed(2));
  const leaderEnergyFull = Boolean(
    leader && (leader.energy >= leader.maxEnergy || sim.energy >= 100),
  );
  const leaderReady = Boolean(leaderEnergyFull && sim.ultCooldownTimer <= 0);
  const leaderUltimate: LeaderUltimateHud | null = leader
    ? {
        creatureId: leader.creatureId,
        name: leader.name,
        element: leader.element,
        color: leader.color,
        accentColor: leader.accentColor,
        skillName: leader.skillName,
        skillLevel: leader.skillLevel,
        energy: Math.round(leader.energy),
        maxEnergy: leader.maxEnergy,
        ready: leaderReady,
        energyFull: leaderEnergyFull,
        cooldown: ultCooldownRounded,
        cooldownMax: sim.ultCooldownMax,
        hasValidTarget: hasLeaderUltimateTarget(sim, leader.creatureId),
      }
    : null;

  const supports: SupportPassiveHud[] = sim.supportPassives.map((p) => ({
    slotIndex: p.slotIndex,
    creatureId: p.creatureId,
    name: p.name,
    element: p.element,
    color: p.color,
    passiveName: p.passiveName,
    shortLabel: p.shortLabel,
    kind: p.kind,
    level: p.level,
    procActive: p.procFlashTimer > 0,
    procFlashTimer: Number(p.procFlashTimer.toFixed(2)),
  }));

  return {
    hp: sim.hp,
    maxHp: sim.maxHp,
    combo: sim.combo,
    maxCombo: sim.maxCombo,
    energy: Math.round(sim.energy),
    wave: sim.wave,
    waveIndex: sim.waveIndex,
    wavesPerTable: WAVES_PER_TABLE,
    waveTransitionTimer: Number(sim.waveTransitionTimer.toFixed(2)),
    waveBannerText: sim.waveBannerText,
    waveCoinsEarned: sim.waveCoinsEarned,
    wavesCleared: sim.wavesCleared,
    tableNumber: sim.tableNumber,
    stage: sim.stage,
    stageTargetTotal: sim.stageTargetTotal,
    stageTargetsRemaining,
    bossHpRatio: bossEnemy ? clamp(bossEnemy.hp / bossEnemy.maxHp, 0, 1) : null,
    bossName: bossEnemy?.name ?? null,
    chestBonusCoins: sim.chestBonusCoins,
    campHoleHealedThisStage: sim.campHoleHealedThisStage,
    chargingEnemyDeck: isCharging && activeEnemy ? activeEnemy.deck : null,
    chargingEnemyProgress: isCharging && activeEnemy ? activeEnemy.chargeProgress : 0,
    chargingEnemyDanger:
      isCharging && activeEnemy ? activeEnemy.chargeProgress >= DANGER_CHARGE_THRESHOLD : false,
    chargingEnemyOffscreen: chargingOffscreen,
    chargingEnemyName: isCharging && activeEnemy ? activeEnemy.name : null,
    offscreenObjectiveDeck,
    teamDamageFlashSeq: sim.teamDamageFlashSeq,
    lastDamageAmount: sim.lastDamageAmount,
    totalHits: sim.totalHits,
    enemiesRemaining,
    activeEnemyHp: activeEnemy?.alive ? activeEnemy.hp : null,
    inLaunchLane: sim.world.ball.inLaunchLane,
    atPlungerRest: sim.world.ball.atPlungerRest,
    plungerCharge: sim.world.plunger.charge,
    bubbleShieldActive: sim.world.balls.some((b) => b.bubbleShieldTimer > 0),
    freeDrainSavesLeft: sim.freeDrainSavesLeft,
    lastShotSpeed: Math.round(sim.world.lastShotSpeed),
    lastShotZone: sim.world.lastShotZone,
    fps: Math.round(sim.fpsEstimate),
    substeps: sim.world.lastSubsteps,
    drainCount: sim.world.drainCount,
    breezeCount: sim.world.breezeCount,
    loopBreakCount: sim.world.loopBreakCount,
    nudgeCount: sim.world.nudgeCount,
    nudgeCooldown: Number(sim.world.nudgeCooldown.toFixed(2)),
    status: sim.status,
    captureRingActive: sim.lockedCaptureTargetId !== null,
    lockedCaptureTargetId: sim.lockedCaptureTargetId,
    capturedCreatureIds: [...sim.capturedCreatureIds],
    leaderUltimate,
    ultCooldown: ultCooldownRounded,
    ultCooldownMax: sim.ultCooldownMax,
    supports,
    squad: sim.squad.map((m) => {
      const passiveState = sim.supportPassives.find((p) => p.slotIndex === m.slotIndex);
      return {
        slotIndex: m.slotIndex,
        role: m.role,
        creatureId: m.creatureId,
        name: m.name,
        element: m.element,
        color: m.color,
        skillName: m.skillName,
        passiveShortLabel: m.passiveShortLabel,
        skillLevel: m.skillLevel,
        energy: m.slotIndex === 0 ? Math.round(m.energy) : 0,
        maxEnergy: m.maxEnergy,
        ready: m.slotIndex === 0 && leaderReady,
        procActive: Boolean(passiveState && passiveState.procFlashTimer > 0),
      };
    }),
    elapsedSeconds: Math.round(sim.elapsedSeconds),
    damageTaken: sim.damageTaken,
    worldHeight: sim.layout.worldHeight,
    viewportHeight: sim.camera.viewportHeight,
    cameraY: Number(sim.camera.cameraY.toFixed(1)),
    activeDeck: sim.camera.activeDeck,
    cameraMode: sim.camera.mode,
    skillShotLaneIndex: sim.skillShotLaneIndex,
    ballCount: sim.world.balls.length,
    upperBallCount,
    lowerBallCount,
    upperBallistaCaptured: Boolean(sim.upperBallista && sim.upperBallista.capturedBallId !== null),
    upperEnemyChargingDanger,
    cameraManualOverrideDeck: sim.cameraManualOverrideDeck,
    rankLevel: sim.rankLevel,
    rankEnergy: sim.rankEnergy,
    rankProgress: getRankProgressFraction(sim.rankLevel, sim.rankEnergy),
    tableBondStacks: sim.tableBondStacks,
    ballEnchantTimer: Number(sim.ballEnchantTimer.toFixed(2)),
    ballEnchantMaxDuration: sim.ballEnchantMaxDuration,
    ballEnchantKind: sim.ballEnchantKind,
    litBraziers: sim.braziers.filter((b) => b.isLit()).length,
    totalBraziers: sim.braziers.length,
    hasGhostBall: sim.world.balls.some((b) => b.isGhost),
    vaultLockedCount: sim.vaultState?.lockedCount ?? 0,
    vaultGateOpen: sim.vaultState?.gateOpen ?? false,
    vaultMultiballActive: Boolean(
      sim.vaultState &&
        (sim.vaultState.multiballActive ||
          sim.vaultState.capturingBall?.mode === 'multiball_start'),
    ),
    vaultBallSaverTimer: Number((sim.vaultState?.ballSaverTimer ?? 0).toFixed(2)),
    masterBadgesLit: countLitMasterBadges(sim.masterMatrix),
    wizardModeActive: sim.masterMatrix.wizardActive,
    wizardModeTimer: Number(sim.masterMatrix.wizardTimer.toFixed(2)),
    wizardSaverTimer: Number(sim.masterMatrix.wizardSaverTimer.toFixed(2)),
    wizardCompletions: sim.masterMatrix.wizardCompletions,
    lowerLaunchDiverterActive: sim.lowerLaunchDiverter.active,
    ...(sim.singleScreen ? { singleScreen: true } : {}),
    ...(sim.belfryBoss
      ? {
          belfryPhase: sim.belfryBoss.phase,
          belfryPhaseHp: Math.round(sim.belfryBoss.phaseHp),
          belfryPhaseMaxHp: sim.belfryBoss.phaseMaxHp,
          belfryPhaseGhostHp: Math.round(sim.belfryBoss.phaseGhostHp),
          belfryPhaseRefillProgress: Number(sim.belfryBoss.phaseRefillProgress.toFixed(3)),
        }
      : {}),
  };
}
