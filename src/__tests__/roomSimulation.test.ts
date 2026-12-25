import { describe, expect, it } from 'vitest';
import { TABLE_HEIGHT_OPTIONS } from '../engine/tableBuilder';
import {
  createRoomSimulation,
  getRoomHudSnapshot,
  stepRoomFrame,
  triggerSkillPulse,
} from '../engine/tableSimulation';

describe('M1 room simulation and auto-flipper bot', () => {
  it('auto-flipper bot launches ball, scores hits, and stays NaN-free across all table heights', () => {
    for (const height of TABLE_HEIGHT_OPTIONS) {
      const sim = createRoomSimulation(height, 9001 + height, { autoFlipperBot: true });
      const idle = { leftPressed: false, rightPressed: false, plungerHeld: false };

      let exitedLane = false;
      for (let frame = 0; frame < 360; frame += 1) {
        stepRoomFrame(sim, 1 / 60, idle);
        sim.eventBus.flush();
        if (!sim.world.ball.inLaunchLane) {
          exitedLane = true;
        }
        expect(Number.isFinite(sim.world.ball.x)).toBe(true);
        expect(Number.isFinite(sim.world.ball.y)).toBe(true);
        expect(Number.isFinite(sim.world.ball.vx)).toBe(true);
        expect(Number.isFinite(sim.world.ball.vy)).toBe(true);
      }

      const hud = getRoomHudSnapshot(sim);
      expect(exitedLane).toBe(true);
      expect(hud.totalHits).toBeGreaterThan(0);
    }
  });

  it('triggers skill pulse strictly at maxEnergy and damages all alive enemies', () => {
    const sim = createRoomSimulation(600, 1234);
    expect(triggerSkillPulse(sim)).toBe(false);

    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy - 0.5;
    expect(triggerSkillPulse(sim)).toBe(false);

    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    const initialTotalHp = sim.enemies.reduce((sum, e) => sum + e.hp, 0);
    expect(triggerSkillPulse(sim)).toBe(true);
    expect(sim.energy).toBe(0);
    expect(sim.squad[0]!.energy).toBe(0);

    const afterTotalHp = sim.enemies.reduce((sum, e) => sum + e.hp, 0);
    expect(afterTotalHp).toBeLessThan(initialTotalHp);
  });
});
