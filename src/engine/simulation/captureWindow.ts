import { pickTableWildCapture } from '../../data/biomes';
import {
  FULL_SQUAD_CAPTURE_FALLBACK_COINS,
  getCreature,
  getPassiveEffectiveValue,
  getPassiveTriggerEvery,
  getScaledSkillEnergyCost,
  MAX_SKILL_LEVEL,
  pickFullSquadCaptureUpgradeTarget,
} from '../../data/creatures';
import type { ActiveDeck } from '../cameraController';
import type { BallState } from '../physics';
import { getTableBondMultiplier, MAX_TABLE_BOND_STACKS } from '../rankSystem';
import {
  addCombo,
  addSimCoins,
  buildSupportPassiveState,
  recomputeSquadStats,
} from './coreHelpers';
import {
  CAPTURE_WINDOW_CAPTURED_ANIM_SECONDS,
  CAPTURE_WINDOW_COINS_BONUS,
  CAPTURE_WINDOW_COMBO_BONUS,
  CAPTURE_WINDOW_DURATION,
  CAPTURE_WINDOW_LOWER_POS,
  CAPTURE_WINDOW_MAX_PER_TABLE,
  CAPTURE_WINDOW_RADIUS,
  CAPTURE_WINDOW_UPPER_POS,
  type RoomSimulation,
  type SimCaptureWindow,
} from './types';

export function createInitialCaptureWindow(): SimCaptureWindow {
  return {
    active: false,
    timer: 0,
    maxDuration: CAPTURE_WINDOW_DURATION,
    deck: 'upper',
    pos: { x: CAPTURE_WINDOW_UPPER_POS.x, y: CAPTURE_WINDOW_UPPER_POS.y },
    radius: CAPTURE_WINDOW_RADIUS,
    triggeredCountThisTable: 0,
    justCapturedAnim: 0,
    lastCapturedPos: { x: CAPTURE_WINDOW_UPPER_POS.x, y: CAPTURE_WINDOW_UPPER_POS.y },
    lastCapturedCreatureId: null,
  };
}

export function resetCaptureWindow(sim: RoomSimulation): void {
  const cw = sim.captureWindow;
  cw.active = false;
  cw.timer = 0;
  cw.maxDuration = CAPTURE_WINDOW_DURATION;
  cw.deck = 'upper';
  cw.pos = { x: CAPTURE_WINDOW_UPPER_POS.x, y: CAPTURE_WINDOW_UPPER_POS.y };
  cw.radius = CAPTURE_WINDOW_RADIUS;
  cw.triggeredCountThisTable = 0;
  cw.justCapturedAnim = 0;
  cw.lastCapturedPos = { x: CAPTURE_WINDOW_UPPER_POS.x, y: CAPTURE_WINDOW_UPPER_POS.y };
  cw.lastCapturedCreatureId = null;
}

/**
 * Shared in-run capture resolution used by both the top Capture Ring and the timed Capture Window:
 * - Unlocks creature in sim.unlockedSet and appends to sim.capturedCreatureIds
 * - Auto-joins squad (< 3 & unique ID) with immediate active support passive
 * - Or triggers full-squad bond (+8% stack up to 3 + lowest teammate skill Lv.+1, or +8 star coins when all maxed)
 */
export function applyInRunCreatureCapture(
  sim: RoomSimulation,
  creatureId: string,
  x: number,
  y: number,
): void {
  sim.capturedCreatureIds.push(creatureId);
  sim.unlockedSet.add(creatureId);

  const alreadyInSquad = sim.squad.some((m) => m.creatureId === creatureId);
  if (sim.squad.length < 3 && !alreadyInSquad) {
    const cfg = getCreature(creatureId);
    const newSlotIndex = sim.squad.length;
    sim.squad.push({
      slotIndex: newSlotIndex,
      role: 'support',
      creatureId,
      name: cfg.name,
      element: cfg.element,
      color: cfg.color,
      accentColor: cfg.accentColor,
      shape: cfg.shape,
      skillName: cfg.skill.name,
      passiveShortLabel: cfg.passive.shortLabel,
      skillLevel: 1,
      maxEnergy: getScaledSkillEnergyCost(cfg.maxEnergy, 1),
      energy: 0,
    });
    if (newSlotIndex === 1 || newSlotIndex === 2) {
      sim.supportPassives.push(buildSupportPassiveState(newSlotIndex, creatureId, 1));
    }
    recomputeSquadStats(sim);
    sim.eventBus.push('squad-joined', x, y, sim.squad.length, 0, creatureId);
    return;
  }

  if (sim.tableBondStacks < MAX_TABLE_BOND_STACKS) {
    sim.tableBondStacks += 1;
    recomputeSquadStats(sim);
  }
  sim.eventBus.push(
    'bond-stack-up',
    x,
    y,
    sim.tableBondStacks,
    Math.round((getTableBondMultiplier(sim.tableBondStacks) - 1) * 100),
    creatureId,
  );

  // Immediate in-run positive feedback when capturing with a full 3-member squad
  if (sim.squad.length >= 3) {
    const levelMap: Record<string, number> = {};
    for (let s = 0; s < sim.squad.length; s += 1) {
      const m = sim.squad[s]!;
      levelMap[m.creatureId] = m.skillLevel;
    }
    const targetId = pickFullSquadCaptureUpgradeTarget(
      sim.squad.map((m) => m.creatureId),
      levelMap,
    );
    const targetMember = targetId ? sim.squad.find((m) => m.creatureId === targetId) : null;
    if (targetMember && targetMember.skillLevel < MAX_SKILL_LEVEL) {
      targetMember.skillLevel = Math.min(MAX_SKILL_LEVEL, targetMember.skillLevel + 1);
      const targetCfg = getCreature(targetMember.creatureId);
      targetMember.maxEnergy = getScaledSkillEnergyCost(
        targetCfg.maxEnergy,
        targetMember.skillLevel,
      );
      if (targetMember.slotIndex === 1 || targetMember.slotIndex === 2) {
        const passive = sim.supportPassives.find((p) => p.slotIndex === targetMember.slotIndex);
        if (passive) {
          passive.level = targetMember.skillLevel;
          passive.effectiveValue = getPassiveEffectiveValue(
            targetCfg.passive,
            targetMember.skillLevel,
          );
          passive.triggerEvery = getPassiveTriggerEvery(targetCfg.passive, targetMember.skillLevel);
        }
        recomputeSquadStats(sim);
      }
      sim.eventBus.push(
        'full-squad-bonus',
        x,
        y,
        targetMember.skillLevel,
        0,
        targetMember.creatureId,
      );
    } else {
      addSimCoins(sim, FULL_SQUAD_CAPTURE_FALLBACK_COINS, 'bonus');
      sim.eventBus.push('full-squad-bonus', x, y, FULL_SQUAD_CAPTURE_FALLBACK_COINS, 1, creatureId);
    }
  }
}

/**
 * Activates a 9.0s zero-collider Capture Window on the active deck (max 2 captures per table).
 * Placement rule avoids empty-deck bait:
 * - Upper source OR any alive upper enemy -> existing Upper Saucer sensor point (166, 210)
 * - Lower source with no alive upper enemy -> existing Lower Center sensor point (166, 945)
 */
export function tryActivateCaptureWindow(sim: RoomSimulation, sourceDeck: ActiveDeck): boolean {
  const cw = sim.captureWindow;
  if (
    sim.status !== 'playing' ||
    cw.active ||
    cw.triggeredCountThisTable >= CAPTURE_WINDOW_MAX_PER_TABLE
  ) {
    return false;
  }

  const hasUpperAlive = sim.enemies.some((e) => e.alive && e.deck === 'upper');
  const useUpper = sourceDeck === 'upper' || hasUpperAlive;

  const upperPos = sim.layout.upperSaucer?.pos ?? CAPTURE_WINDOW_UPPER_POS;
  cw.active = true;
  cw.timer = CAPTURE_WINDOW_DURATION;
  cw.maxDuration = CAPTURE_WINDOW_DURATION;
  cw.deck = useUpper ? 'upper' : 'lower';
  cw.pos = useUpper
    ? { x: upperPos.x, y: upperPos.y }
    : { x: CAPTURE_WINDOW_LOWER_POS.x, y: CAPTURE_WINDOW_LOWER_POS.y };
  cw.radius = CAPTURE_WINDOW_RADIUS;

  sim.eventBus.push(
    'capture-zone-open',
    cw.pos.x,
    cw.pos.y,
    CAPTURE_WINDOW_DURATION,
    useUpper ? 0 : 1,
    cw.deck,
  );
  return true;
}

/**
 * 480Hz pure radial sensor check (zero colliders, zero physics forces).
 * Triggers instant capture when a main playfield ball enters the active Capture Window circle.
 */
export function checkCaptureWindowSensorForBall(sim: RoomSimulation, ball: BallState): boolean {
  const cw = sim.captureWindow;
  if (!cw.active || sim.status !== 'playing') return false;
  if (ball.isGhost || ball.inLaunchLane || ball.elevation !== 'playfield') return false;

  const dx = ball.x - cw.pos.x;
  const dy = ball.y - cw.pos.y;
  if (dx * dx + dy * dy > cw.radius * cw.radius) return false;

  const hitX = cw.pos.x;
  const hitY = cw.pos.y;
  const hitDeck = cw.deck;

  cw.active = false;
  cw.timer = 0;
  cw.triggeredCountThisTable += 1;
  cw.justCapturedAnim = CAPTURE_WINDOW_CAPTURED_ANIM_SECONDS;
  cw.lastCapturedPos = { x: hitX, y: hitY };

  addCombo(sim, CAPTURE_WINDOW_COMBO_BONUS, { deck: hitDeck });
  addSimCoins(sim, CAPTURE_WINDOW_COINS_BONUS, 'bonus');

  const capturedId = pickTableWildCapture(
    sim.tableNumber,
    () => sim.combatRng.next(),
    sim.unlockedSet,
    sim.squad.map((m) => m.creatureId),
  );
  cw.lastCapturedCreatureId = capturedId;

  applyInRunCreatureCapture(sim, capturedId, hitX, hitY);
  sim.eventBus.push(
    'capture-zone-capture',
    hitX,
    hitY,
    CAPTURE_WINDOW_COINS_BONUS,
    CAPTURE_WINDOW_COMBO_BONUS,
    capturedId,
  );
  return true;
}

export function stepCaptureWindowTimers(sim: RoomSimulation, simDt: number): void {
  const cw = sim.captureWindow;
  if (cw.justCapturedAnim > 0) {
    cw.justCapturedAnim = Math.max(0, cw.justCapturedAnim - simDt);
  }
  if (cw.active) {
    cw.timer = Math.max(0, cw.timer - simDt);
    if (cw.timer <= 0) {
      cw.active = false;
      cw.timer = 0;
    }
  }
}
