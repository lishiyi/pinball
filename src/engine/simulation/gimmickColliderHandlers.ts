import { type ActiveDeck, DECK_SPLIT_Y } from '../cameraController';
import {
  CAPTURE_RING_BASE_COOLDOWN,
  CAPTURE_SHAKE_DURATION,
  computeCaptureRate,
  selectCaptureTarget,
} from '../captureSystem';
import { grantBottomShield } from '../physics';
import { getRankDmgMultiplier } from '../rankSystem';
import {
  BALLISTA_PIERCE_DAMAGE_BONUS,
  BALLISTA_STAGGER_BOSS,
  BALLISTA_STAGGER_NORMAL,
} from '../upperBallista';
import { DIVERTER_BOSS_EXTRA_STAGGER } from '../upperDiverter';
import { SAUCER_CHARGE_DAMAGE_BONUS } from '../upperSaucer';
import {
  BELFRY_CHRONO_STASIS_DIRECT_BONUS,
  BELFRY_CHRONO_STASIS_DURATION,
  BELFRY_CHRONO_STASIS_WAVE_ATK_MULT,
  BELFRY_CHRONO_STASIS_WAVE_HITS,
  BELFRY_CHRONO_STASIS_WAVE_RADIUS,
  BELFRY_CLOCKWORK_DIRECT_BONUS,
  BELFRY_P1_RESONANCE_DIRECT_BONUS,
  BELFRY_P2_CURSE_DISPEL_STAGGER,
  BELFRY_P3_RED_MOON_DIRECT_BONUS,
  BELFRY_PRESSURE_PLATE_ATK_MULT,
  handleBelfryWeakpointSensorHit,
  openBelfryP3WeakpointIfEligible,
} from './belfryBoss';
import { handleBelfryPhaseFixtureHit } from './belfryPhaseArena';
import { applyEnemyDamage, interruptOrStaggerEnemy } from './combatSkills';
import {
  addCombo,
  addSquadEnergy,
  addTableRankEnergy,
  deckFromY,
  getDefaultArcStyle,
  getTableThemeRippleColors,
  spawnArcProjectile,
  spawnFrostArc,
  spawnResonanceWave,
} from './coreHelpers';
import {
  BALL_ENCHANT_DURATION,
  DUNGEON_CHEST_HIT_COOLDOWN,
  ECHO_BUMPER_HIT_COOLDOWN,
  getTableEnchantKind,
  removeCurseTile,
  removeDungeonChest,
  removeEchoBumper,
  removePickupMote,
  spawnTreasureMotes,
  triggerCrystalPrismResonance,
  unsealDungeonChest,
} from './dungeonObjects';
import { findPriorityAliveEnemy } from './echoAndShots';
import { grantWizardBonusCoins, markMasterBadge, recordMasterCounterStep } from './masterMatrix';
import type { ColliderHitContext } from './tableColliderHandlers';
import {
  CAMP_PREP_DIRECT_DAMAGE_BONUS,
  DMG_TABLE,
  EMPTY_DECK_FALLBACK_ENERGY,
  type SimEnemy,
  WIZARD_DIRECT_DAMAGE_BONUS,
  WIZARD_MECHANIC_BONUS_COINS,
} from './types';

export function handleGimmickOrEnemyHit(ctx: ColliderHitContext): void {
  const { sim, collider, impactSpeed, hitBall, hitDeck, triggered } = ctx;
  const { enemyById } = sim;
  if (collider.tag === 'belfry-weakpoint' && collider.kind === 'circle') {
    handleBelfryWeakpointSensorHit(sim, hitBall);
    return;
  }
  if (collider.tag === 'belfry-fixture' && collider.kind === 'circle') {
    handleBelfryPhaseFixtureHit(sim, collider.id, hitBall);
    return;
  }
  if (collider.tag === 'echo-bumper' && collider.kind === 'circle') {
    const echo = sim.echoBumperById.get(collider.id);
    if (!echo || echo.hitCooldown > 0 || echo.hits >= echo.maxHits) return;
    echo.hitCooldown = ECHO_BUMPER_HIT_COOLDOWN;
    echo.hits += 1;
    echo.pulse = 1;
    addCombo(sim, 2, { deck: hitDeck });
    sim.totalHits += 1;
    if (!echo.noUltEnergy) {
      addSquadEnergy(sim, 2);
    }
    sim.eventBus.push('echo-bumper-hit', echo.x, echo.y, echo.hits, echo.maxHits, echo.id);

    if (echo.hits >= echo.maxHits) {
      const ex = echo.x;
      const ey = echo.y;
      const echoNoUltEnergy = Boolean(echo.noUltEnergy);
      removeEchoBumper(sim, echo.id);

      const ripple = getTableThemeRippleColors(sim.tableNumber);
      spawnResonanceWave(sim, ex, ey, 72, ripple.color, ripple.accent, 0.3);

      const echoDeck: ActiveDeck = ey < DECK_SPLIT_Y ? 'upper' : 'lower';
      const target = findPriorityAliveEnemy(sim, echoDeck);
      if (target) {
        const splashDmg = Math.max(1, Math.round(sim.baseAtk * 0.68));
        target.chargeProgress = Math.max(0, target.chargeProgress - 0.2);
        applyEnemyDamage(sim, target, splashDmg, false, DMG_TABLE);
        spawnArcProjectile(
          sim,
          ex,
          ey,
          target.x,
          target.y,
          getDefaultArcStyle(sim.tableNumber),
          0.22,
        );
        sim.eventBus.push('echo-bumper-burst', ex, ey, splashDmg, 1, target.id);
      } else {
        const burstEnergy = echoNoUltEnergy ? 0 : EMPTY_DECK_FALLBACK_ENERGY;
        if (burstEnergy > 0) {
          addSquadEnergy(sim, burstEnergy);
        }
        sim.eventBus.push('echo-bumper-burst', ex, ey, burstEnergy, 0, 'empty');
      }
    }
  } else if (collider.tag === 'pressure-plate' && collider.kind === 'circle') {
    if (!triggered) return;
    const plate = sim.pressurePlates.find((p) => p.id === collider.id);
    if (!plate) return;
    const wizardComboMult = sim.masterMatrix.wizardActive ? 2 : 1;
    addCombo(sim, 2 * wizardComboMult, { deck: plate.deck });
    grantWizardBonusCoins(sim, WIZARD_MECHANIC_BONUS_COINS);
    sim.totalHits += 1;
    const ripple = getTableThemeRippleColors(sim.tableNumber);
    spawnResonanceWave(sim, collider.x, collider.y, 112, ripple.color, ripple.accent, 0.32);

    if (sim.tableNumber === 5) {
      const target = findPriorityAliveEnemy(sim, 'lower');
      const plateDmg = Math.max(1, Math.round(sim.baseAtk * BELFRY_PRESSURE_PLATE_ATK_MULT));
      let hitCount = 0;
      if (target) {
        hitCount = 1;
        target.chargeProgress = Math.max(0, target.chargeProgress - 0.15);
        spawnArcProjectile(sim, collider.x, collider.y, target.x, target.y, 'belfry-chime', 0.24);
        applyEnemyDamage(sim, target, plateDmg, false, DMG_TABLE);
      } else {
        addSquadEnergy(sim, 4);
      }
      // Diagonal anti-SDTM nudge steering center-falling balls cleanly onto left/right flipper blades
      if (Math.abs(hitBall.vx) < 175) {
        const dir =
          Math.abs(hitBall.x - sim.layout.playfieldCenterX) > 2
            ? hitBall.x >= sim.layout.playfieldCenterX
              ? 1
              : -1
            : sim.combatRng.next() < 0.5
              ? -1
              : 1;
        hitBall.vx = dir * Math.max(185, Math.abs(hitBall.vx) + 125);
      }
      sim.eventBus.push(
        'pressure-plate-trigger',
        collider.x,
        collider.y,
        plateDmg,
        hitCount,
        plate.id,
      );
      return;
    }

    const plateDmg = Math.max(1, Math.round(sim.baseAtk * 0.6));
    let hitCount = 0;
    for (let i = 0; i < sim.enemies.length; i += 1) {
      const e = sim.enemies[i]!;
      if (!e.alive || e.deck !== plate.deck) continue;
      hitCount += 1;
      e.chargeProgress = Math.max(0, e.chargeProgress - 0.15);
      applyEnemyDamage(sim, e, plateDmg, false, DMG_TABLE);
    }
    if (hitCount === 0) {
      addSquadEnergy(sim, 4);
    }
    sim.eventBus.push(
      'pressure-plate-trigger',
      collider.x,
      collider.y,
      plateDmg,
      hitCount,
      plate.id,
    );
    recordMasterCounterStep(sim, collider.x, collider.y);
  } else if (collider.tag === 'curse-tile' && collider.kind === 'circle') {
    const curse = sim.curseTileById.get(collider.id);
    if (!curse || curse.dispelled) return;
    const cx = curse.x;
    const cy = curse.y;
    const cDeck = curse.deck;
    const casterId = curse.casterId;
    removeCurseTile(sim, curse.id);

    const caster = sim.enemyById.get(casterId);
    const target =
      caster?.alive && caster.deck === cDeck ? caster : findPriorityAliveEnemy(sim, cDeck);
    let counterDmg = 0;
    if (target) {
      counterDmg = Math.max(2, Math.round(sim.baseAtk * 1.35));
      const prevCharge = target.chargeProgress;
      const curseCut = sim.tableNumber === 5 ? BELFRY_P2_CURSE_DISPEL_STAGGER : 0.3;
      target.chargeProgress = Math.max(0, target.chargeProgress - curseCut);
      if (
        target.isBoss &&
        sim.belfryBoss?.phase === 3 &&
        prevCharge >= 0.45 &&
        target.chargeProgress <= 0
      ) {
        openBelfryP3WeakpointIfEligible(sim, target);
      }
      applyEnemyDamage(sim, target, counterDmg, true, DMG_TABLE);
      spawnArcProjectile(sim, cx, cy, target.x, target.y, 'curse-counter', 0.24);
    } else {
      addSquadEnergy(sim, 4);
    }
    if (sim.tableNumber === 5) {
      grantBottomShield(sim.world, 2.5);
    }
    addSquadEnergy(sim, 10);
    addCombo(sim, 2, { deck: cDeck });
    sim.totalHits += 1;
    sim.eventBus.push(
      'curse-tile-dispel',
      cx,
      cy,
      counterDmg,
      target ? 1 : 0,
      target?.id ?? casterId,
    );
    markMasterBadge(sim, 'counter', cx, cy);
  } else if (collider.tag === 'brazier' && collider.kind === 'circle') {
    if (!triggered) return;
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 4);
    let litCount = 0;
    for (let i = 0; i < sim.braziers.length; i += 1) {
      if (sim.braziers[i]!.isLit()) litCount += 1;
    }
    sim.eventBus.push(
      'brazier-lit',
      collider.x,
      collider.y,
      litCount,
      sim.braziers.length,
      collider.id,
    );
    if (sim.braziers.length > 0 && litCount === sim.braziers.length) {
      for (const b of sim.braziers) b.extinguish();
      const enchantKind = getTableEnchantKind(sim.tableNumber);
      const enchantDuration =
        enchantKind === 'chrono-stasis' ? BELFRY_CHRONO_STASIS_DURATION : BALL_ENCHANT_DURATION;
      sim.ballEnchantTimer = enchantDuration;
      sim.ballEnchantMaxDuration = enchantDuration;
      sim.ballEnchantKind = enchantKind;
      sim.moltenHammerHitCount = 0;
      if (sim.belfryBoss) {
        sim.belfryBoss.chronoStasisHitCount = 0;
        addTableRankEnergy(sim, 18);
        if (sim.guardPost) {
          const gpDur = sim.guardPost.getDefaultDuration();
          sim.guardPost.activate(gpDur);
          const gpVis = sim.guardPost.getVisualState();
          sim.eventBus.push('guard-post-up', gpVis.x, gpVis.y, gpDur, 0, sim.guardPost.id);
        }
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
      }
      sim.eventBus.push(
        'ball-enchant-start',
        collider.x,
        collider.y,
        enchantDuration,
        sim.tableNumber,
        enchantKind,
      );
      if (!sim.singleScreen) {
        markMasterBadge(sim, 'enchant', collider.x, collider.y);
      }
    }
  } else if (collider.tag === 'dungeon-chest' && collider.kind === 'circle') {
    const chest = sim.dungeonChest;
    if (!chest || chest.id !== collider.id || chest.hitCooldown > 0 || chest.locks <= 0) {
      return;
    }
    chest.hitCooldown = DUNGEON_CHEST_HIT_COOLDOWN;
    const lockBreak = sim.ballEnchantTimer > 0 ? 2 : 1;
    chest.locks = Math.max(0, chest.locks - lockBreak);
    chest.pulse = 1;
    addSquadEnergy(sim, 5);
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    sim.eventBus.push('dungeon-chest-hit', chest.x, chest.y, chest.locks, lockBreak, chest.id);
    if (chest.locks <= 0) {
      const cx = chest.x;
      const cy = chest.y;
      removeDungeonChest(sim);
      unsealDungeonChest(sim, cx, cy);
    }
  } else if (collider.tag === 'prism-turret' && collider.kind === 'circle') {
    if (!triggered || !sim.prismTurret) return;
    const prismDeck = deckFromY(collider.y);
    addCombo(sim, 1, { deck: prismDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 4);
    triggerCrystalPrismResonance(sim, collider.x, collider.y, sim.prismTurret.getAngle());
    recordMasterCounterStep(sim, collider.x, collider.y);
  } else if (collider.tag === 'gravity-well-core' && collider.kind === 'circle') {
    if (!triggered) return;
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 3);
    sim.eventBus.push(
      'gravity-well-pulse',
      collider.x,
      collider.y,
      impactSpeed,
      sim.combo,
      collider.id,
    );
    recordMasterCounterStep(sim, collider.x, collider.y);
  } else if (collider.tag === 'forge-anvil' && collider.kind === 'circle') {
    if (!triggered || !sim.forgeAnvil) return;
    const anvilDeck = deckFromY(collider.y);
    addCombo(sim, 1, { deck: anvilDeck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 4);
    sim.temperedBallTimer = 2.5;

    const nextHeat = sim.forgeAnvilHeat + 1;
    if (nextHeat >= 3) {
      sim.forgeAnvilHeat = 0;
      sim.forgeAnvil.setHeat(0);
      spawnResonanceWave(sim, collider.x, collider.y, 148, '#ff8c2e', '#ffd166', 0.42);
      const slamDmg = Math.max(2, Math.round(sim.baseAtk * 1.15));
      let hitCount = 0;
      for (let i = 0; i < sim.enemies.length; i += 1) {
        const target = sim.enemies[i]!;
        if (!target.alive || target.deck !== 'upper') continue;
        hitCount += 1;
        const interrupted = interruptOrStaggerEnemy(sim, target, 0.2, true, false);
        applyEnemyDamage(sim, target, slamDmg, interrupted, DMG_TABLE);
      }
      if (hitCount === 0) {
        addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
      }
      spawnTreasureMotes(sim, collider.x, collider.y, 2, 34);
      sim.eventBus.push(
        'forge-anvil-slam',
        collider.x,
        collider.y,
        hitCount > 0 ? slamDmg : EMPTY_DECK_FALLBACK_ENERGY,
        hitCount,
        collider.id,
      );
    } else {
      sim.forgeAnvilHeat = nextHeat as 1 | 2;
      sim.forgeAnvil.setHeat(sim.forgeAnvilHeat);
      spawnResonanceWave(sim, collider.x, collider.y, 52, '#ff8c2e', '#ffd166', 0.24);
      sim.eventBus.push(
        'forge-anvil-hit',
        collider.x,
        collider.y,
        sim.forgeAnvilHeat,
        3,
        collider.id,
      );
    }
    recordMasterCounterStep(sim, collider.x, collider.y);
  } else if (collider.tag === 'pickup-mote' && collider.kind === 'circle') {
    const mote = sim.pickupMoteById.get(collider.id);
    if (!mote || mote.collected) return;
    const mx = mote.x;
    const my = mote.y;
    const mid = mote.id;
    const moteNoUltEnergy = Boolean(mote.noUltEnergy);
    removePickupMote(sim, mid);
    addCombo(sim, 1, { deck: hitDeck });
    sim.totalHits += 1;
    if (!moteNoUltEnergy) {
      addSquadEnergy(sim, 1);
    }
    sim.eventBus.push('pickup-mote', mx, my, 1, 0, mid);
  } else if (collider.tag === 'capture-ring') {
    if (!sim.captureRing || !sim.layout.captureRing || !sim.captureRing.isReady()) return;
    const target = selectCaptureTarget(
      sim.enemies,
      sim.layout.captureRing.x,
      sim.layout.captureRing.y,
      sim.unlockedSet,
    );
    if (!target) return;

    const cd = Math.max(
      0.4,
      CAPTURE_RING_BASE_COOLDOWN + sim.pipeline.relicSummary.captureCooldownDelta,
    );
    sim.captureRing.triggerThrow(cd);
    const rate = computeCaptureRate(target, {
      relicBonus: sim.pipeline.relicSummary.captureRateBonus,
      campBonus: sim.campCaptureBonus,
      tableNumber: sim.tableNumber,
      stage: sim.stage,
      squadSize: sim.squad.length,
    });
    target.captureShakeTimer = CAPTURE_SHAKE_DURATION;
    target.pendingCaptureSuccess = sim.combatRng.next() < rate;
    sim.captureProjectile = {
      targetId: target.id,
      startX: sim.layout.captureRing.x,
      startY: sim.layout.captureRing.y,
      endX: target.x,
      endY: target.y,
      elapsed: 0,
      duration: 0.22,
    };
    sim.eventBus.push('capture-throw', target.x, target.y, Math.round(rate * 100), 0, target.id);
  } else if (collider.tag === 'enemy') {
    const enemy = enemyById.get(collider.id);
    if (!enemy?.alive || enemy.hitCooldown > 0) return;

    enemy.hitCooldown = 0.12;
    addCombo(sim, 1, { deck: enemy.deck });
    sim.totalHits += 1;
    addSquadEnergy(sim, 9);
    if (!enemy.alive) return;

    // M2.5b: regular hits push back charge (boosted by support `break_power`);
    // ANY hit in last 30% red danger zone interrupts & breaks!
    const hadTemperedBall = sim.temperedBallTimer > 0;
    if (hadTemperedBall) {
      sim.temperedBallTimer = 0;
    }
    const hadRampSurge = sim.rampSurgeTimer > 0 && sim.rampSurgeBonus > 0;
    const appliedRampSurgeBonus = hadRampSurge ? sim.rampSurgeBonus : 0;
    if (hadRampSurge) {
      sim.rampSurgeTimer = 0;
      sim.rampSurgeBonus = 0;
    }
    const hadVaultSurge = sim.vaultSurgeTimer > 0 && sim.vaultSurgeBonus > 0;
    const appliedVaultSurgeBonus = hadVaultSurge ? sim.vaultSurgeBonus : 0;
    if (hadVaultSurge) {
      sim.vaultSurgeTimer = 0;
      sim.vaultSurgeBonus = 0;
    }
    const hadDivertedStrike =
      enemy.deck === 'upper' && sim.divertedStrikeTimer > 0 && sim.divertedStrikeBoost > 0;
    const appliedDivertedStrikeBonus = hadDivertedStrike ? sim.divertedStrikeBoost : 0;
    if (hadDivertedStrike) {
      sim.divertedStrikeTimer = 0;
      sim.divertedStrikeBoost = 0;
    }
    const hadBallistaPierce =
      (sim.singleScreen || enemy.deck === 'upper') && hitBall.ballistaShotTimer > 0;
    if (hadBallistaPierce) {
      hitBall.ballistaShotTimer = 0;
    }
    const hadSaucerCharge = hitBall.saucerChargeTimer > 0;
    if (hadSaucerCharge) {
      hitBall.saucerChargeTimer = 0;
    }
    const isBelfryTrueBoss = Boolean(enemy.isBoss && sim.belfryBoss);
    const staggerAmount =
      0.12 +
      sim.pipeline.relicSummary.extraStaggerFraction +
      (hadTemperedBall ? 0.15 : 0) +
      (hadRampSurge ? 0.12 : 0) +
      (hadDivertedStrike && enemy.isBoss ? DIVERTER_BOSS_EXTRA_STAGGER : 0) +
      (hadBallistaPierce
        ? enemy.isBoss
          ? isBelfryTrueBoss
            ? Math.max(BALLISTA_STAGGER_BOSS, 0.45)
            : BALLISTA_STAGGER_BOSS
          : BALLISTA_STAGGER_NORMAL
        : 0);
    const highSpeedBreak =
      !isBelfryTrueBoss &&
      (!enemy.isBoss || !hadBallistaPierce) &&
      (impactSpeed >= 1080 || (hadDivertedStrike && !enemy.isBoss));
    const prevEnemyCharge = enemy.chargeProgress;
    // On Table 5, Leader Ult is strictly capped at 55% Boss stagger; skilled Ballista pierce or
    // solid direct ball hits (>= 480) in the red danger zone counter-break the Boss (opening P3 Weakpoint + Dual-Ball).
    const allowDangerInterrupt = isBelfryTrueBoss
      ? hadBallistaPierce || impactSpeed >= 480
      : !(hadBallistaPierce && enemy.isBoss);
    const brokeEnemy = interruptOrStaggerEnemy(
      sim,
      enemy,
      staggerAmount,
      allowDangerInterrupt,
      highSpeedBreak,
    );
    const interruptedCharge = brokeEnemy || prevEnemyCharge > enemy.chargeProgress + 0.01;
    if (hadBallistaPierce && prevEnemyCharge > enemy.chargeProgress + 0.01) {
      enemy.chargeCutFrom = prevEnemyCharge;
      enemy.chargeCutTimer = 0.35;
    }

    const activeEnchant = sim.ballEnchantTimer > 0 ? sim.ballEnchantKind : null;
    if (activeEnchant === 'molten-hammer') {
      enemy.moltenVulnerableTimer = 4.0;
    }
    const hasMoltenVuln = enemy.moltenVulnerableTimer > 0;
    const hasCampPrepBuff = sim.campPrepBuffTimer > 0;
    const hasWizardDirectBuff = sim.masterMatrix.wizardActive;
    const isHighSpeedCrit = impactSpeed >= 940;
    const hasBelfryResonance = Boolean(
      enemy.isBoss && sim.belfryBoss?.phase === 1 && sim.belfryBoss.armorBreakResonanceTimer > 0,
    );
    const hasBelfryRedMoon = Boolean(sim.belfryBoss && sim.belfryBoss.p3RedMoonBuffTimer > 0);
    const hasBelfryClockwork = Boolean(
      sim.belfryBoss && sim.belfryBoss.clockworkDirectBuffTimer > 0,
    );
    const hasChronoStasis = activeEnchant === 'chrono-stasis';
    const breakdown = sim.pipeline.computeDamage({
      baseAtk: sim.baseAtk,
      impactSpeed,
      attackerElement: sim.leaderElement,
      defenderElement: enemy.element,
      combo: sim.combo,
      isBroken: enemy.broken,
      isBossOrElite: enemy.isBoss || enemy.isElite,
      rankDmgMult: getRankDmgMultiplier(sim.rankLevel),
      breakPowerBonus: sim.supportBreakPowerBonus,
      isCrit: isHighSpeedCrit,
      enchantBreakCritBonus: activeEnchant === 'starfall' ? 0.35 : 0,
      temperedBonus: hadTemperedBall ? 0.2 : 0,
      moltenVulnBonus: hasMoltenVuln ? 0.25 : 0,
      rampSurgeBonus: appliedRampSurgeBonus + appliedVaultSurgeBonus,
      divertedStrikeBonus: appliedDivertedStrikeBonus,
      campPrepBonus: hasCampPrepBuff ? CAMP_PREP_DIRECT_DAMAGE_BONUS : 0,
      wizardDirectBonus: hasWizardDirectBuff ? WIZARD_DIRECT_DAMAGE_BONUS : 0,
      ballistaPierceBonus: hadBallistaPierce ? BALLISTA_PIERCE_DAMAGE_BONUS : 0,
      saucerChargeBonus: hadSaucerCharge ? SAUCER_CHARGE_DAMAGE_BONUS : 0,
      synergyBallDirectBonus: sim.synergyBallDirectBonus,
      belfryResonanceBonus: hasBelfryResonance ? BELFRY_P1_RESONANCE_DIRECT_BONUS : 0,
      belfryRedMoonBonus: hasBelfryRedMoon ? BELFRY_P3_RED_MOON_DIRECT_BONUS : 0,
      belfryClockworkBonus: hasBelfryClockwork ? BELFRY_CLOCKWORK_DIRECT_BONUS : 0,
      chronoStasisBonus: hasChronoStasis ? BELFRY_CHRONO_STASIS_DIRECT_BONUS : 0,
    });

    applyEnemyDamage(
      sim,
      enemy,
      breakdown.damage,
      isHighSpeedCrit ||
        breakdown.elementMult > 1 ||
        enemy.broken ||
        hadTemperedBall ||
        hadRampSurge ||
        hadVaultSurge ||
        hadDivertedStrike ||
        hadBallistaPierce ||
        hadSaucerCharge ||
        hasMoltenVuln ||
        hasCampPrepBuff ||
        hasWizardDirectBuff ||
        hasBelfryResonance ||
        hasBelfryRedMoon ||
        hasBelfryClockwork ||
        hasChronoStasis,
      'ballDirect',
      {
        hitDirX: enemy.x - hitBall.x,
        hitDirY: enemy.y - hitBall.y,
      },
    );

    // Anti-SDTM gothic facet deflection on Table 5's giant centered Boss (single-screen only):
    // angles straight-down center rebounds toward left/right flippers without adding kinetic energy.
    if (sim.singleScreen && enemy.isBoss && hitBall.vy > 110 && Math.abs(hitBall.vx) < 120) {
      const speed = Math.hypot(hitBall.vx, hitBall.vy);
      if (speed > 180) {
        const dir = hitBall.x >= enemy.x ? 1 : -1;
        const targetVx = Math.min(speed * 0.62, Math.max(155, Math.abs(hitBall.vx) + 110));
        hitBall.vx = dir * targetVx;
        hitBall.vy = Math.sqrt(Math.max(1, speed * speed - targetVx * targetVx));
      }
    }

    if (hadBallistaPierce) {
      sim.eventBus.push(
        'ballista-pierce-hit',
        enemy.x,
        enemy.y,
        breakdown.damage,
        enemy.isBoss ? 1 : 0,
        enemy.id,
      );
    }

    // Table-specific Enchanted Ball procs (strictly same-deck)
    if (activeEnchant === 'venom-fire') {
      enemy.burnFlashTimer = 0.42;
      enemy.burnFlashKind = 1;
      const splashDmg = Math.max(1, Math.round(breakdown.damage * 0.5));
      spawnResonanceWave(sim, enemy.x, enemy.y, 72, '#4ee28a', '#ff9f43', 0.28);
      let splashed = 0;
      for (let i = 0; i < sim.enemies.length; i += 1) {
        const other = sim.enemies[i]!;
        if (!other.alive || other.id === enemy.id || other.deck !== enemy.deck) continue;
        splashed += 1;
        other.burnFlashTimer = 0.42;
        other.burnFlashKind = 1;
        applyEnemyDamage(sim, other, splashDmg, false, DMG_TABLE);
        spawnArcProjectile(sim, enemy.x, enemy.y, other.x, other.y, 'spore', 0.21);
      }
      sim.eventBus.push(
        'enchant-proc',
        enemy.x,
        enemy.y,
        splashed > 0 ? splashDmg : 0,
        1,
        enemy.id,
      );
    } else if (activeEnchant === 'frost-prism') {
      if (enemy.alive && enemy.freezeCooldown <= 0) {
        enemy.freezeTimer = 2.0;
        enemy.freezeCooldown = 4.0;
      }
      let nearest: SimEnemy | null = null;
      let bestDistSq = Number.POSITIVE_INFINITY;
      for (let i = 0; i < sim.enemies.length; i += 1) {
        const other = sim.enemies[i]!;
        if (!other.alive || other.id === enemy.id || other.deck !== enemy.deck) continue;
        const dSq = (other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = other;
        }
      }
      let refractDmg = 0;
      if (nearest) {
        refractDmg = Math.max(1, Math.round(sim.baseAtk * 0.6));
        applyEnemyDamage(sim, nearest, refractDmg, false, DMG_TABLE);
        if (bestDistSq <= 160 * 160) {
          spawnFrostArc(sim, enemy.x, enemy.y, nearest.x, nearest.y);
        } else {
          spawnArcProjectile(sim, enemy.x, enemy.y, nearest.x, nearest.y, 'crystal-shard', 0.22);
        }
      }
      sim.eventBus.push(
        'enchant-proc',
        nearest ? nearest.x : enemy.x,
        nearest ? nearest.y : enemy.y,
        refractDmg,
        2,
        nearest?.id ?? enemy.id,
      );
    } else if (activeEnchant === 'starfall') {
      sim.eventBus.push('enchant-proc', enemy.x, enemy.y, breakdown.damage, 3, enemy.id);
    } else if (activeEnchant === 'molten-hammer') {
      enemy.burnFlashTimer = 0.42;
      enemy.burnFlashKind = 2;
      sim.moltenHammerHitCount += 1;
      if (sim.moltenHammerHitCount >= 2) {
        sim.moltenHammerHitCount = 0;
        const sparkRadius = 95;
        const sparkDmg = Math.max(1, Math.round(sim.baseAtk * 0.45));
        spawnResonanceWave(sim, enemy.x, enemy.y, sparkRadius, '#ff8c2e', '#ffd166', 0.3);
        let splashed = 0;
        for (let i = 0; i < sim.enemies.length; i += 1) {
          const other = sim.enemies[i]!;
          if (!other.alive || other.id === enemy.id || other.deck !== enemy.deck) continue;
          if (Math.hypot(other.x - enemy.x, other.y - enemy.y) > sparkRadius) continue;
          splashed += 1;
          other.burnFlashTimer = 0.42;
          other.burnFlashKind = 2;
          applyEnemyDamage(sim, other, sparkDmg, false, DMG_TABLE);
          spawnArcProjectile(sim, enemy.x, enemy.y, other.x, other.y, 'molten-slag', 0.19);
        }
        sim.eventBus.push(
          'enchant-proc',
          enemy.x,
          enemy.y,
          splashed > 0 ? sparkDmg : 0,
          4,
          enemy.id,
        );
      } else {
        sim.eventBus.push('enchant-proc', enemy.x, enemy.y, 0, 4, enemy.id);
      }
    } else if (activeEnchant === 'chrono-stasis') {
      let hitCount: number;
      if (sim.belfryBoss) {
        sim.belfryBoss.chronoStasisHitCount += 1;
        hitCount = sim.belfryBoss.chronoStasisHitCount;
      } else {
        sim.moltenHammerHitCount += 1;
        hitCount = sim.moltenHammerHitCount;
      }
      if (hitCount >= BELFRY_CHRONO_STASIS_WAVE_HITS) {
        if (sim.belfryBoss) sim.belfryBoss.chronoStasisHitCount = 0;
        else sim.moltenHammerHitCount = 0;
        const waveDmg = Math.max(1, Math.round(sim.baseAtk * BELFRY_CHRONO_STASIS_WAVE_ATK_MULT));
        spawnResonanceWave(
          sim,
          enemy.x,
          enemy.y,
          BELFRY_CHRONO_STASIS_WAVE_RADIUS,
          '#a879e6',
          '#d6b26e',
          0.32,
        );
        let hitAny = 0;
        for (let i = 0; i < sim.enemies.length; i += 1) {
          const other = sim.enemies[i]!;
          if (!other.alive || other.deck !== enemy.deck) continue;
          if (Math.hypot(other.x - enemy.x, other.y - enemy.y) > BELFRY_CHRONO_STASIS_WAVE_RADIUS) {
            continue;
          }
          hitAny += 1;
          applyEnemyDamage(sim, other, waveDmg, false, DMG_TABLE);
          if (other.id !== enemy.id) {
            spawnArcProjectile(sim, enemy.x, enemy.y, other.x, other.y, 'belfry-chime', 0.2);
          }
        }
        sim.eventBus.push('enchant-proc', enemy.x, enemy.y, hitAny > 0 ? waveDmg : 0, 5, enemy.id);
      } else {
        sim.eventBus.push('enchant-proc', enemy.x, enemy.y, 0, 5, enemy.id);
      }
    }

    if (sim.supportBreakPowerBonus > 0 && (impactSpeed >= 780 || interruptedCharge)) {
      for (let i = 0; i < sim.supportPassives.length; i += 1) {
        const p = sim.supportPassives[i]!;
        if (p.cooldownTimer > 0) continue;
        if (p.kind === 'break_power') {
          p.procFlashTimer = 0.55;
          p.cooldownTimer = 0.8;
          p.procCount += 1;
          sim.eventBus.push(
            'passive-proc',
            enemy.x,
            enemy.y,
            Math.round(p.effectiveValue * 100),
            p.slotIndex,
            p.creatureId,
          );
        }
      }
    }
  }
}
