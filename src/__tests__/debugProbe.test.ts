import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BELFRY_PHASE_MAX_HP,
  createRoomSimulation,
  getRoomHudSnapshot,
  setBelfryBossPhaseForDebug,
  triggerBelfryBreakOrWeakpointForDebug,
} from '../engine/tableSimulation';
import {
  installPinballDebugProbe,
  isDebugQueryEnabled,
  isLocalDebugEnabled,
  LOCAL_DEBUG_STORAGE_KEY,
  type PinballDebugHandle,
  type PinballDebugSnapshot,
  setLocalDebugEnabled,
} from '../game/debugProbe';

function makeSnapshot(): PinballDebugSnapshot {
  return {
    milestone: 'M0',
    phase: 'm0-checklist',
    debugEnabled: false,
    viewport: {
      width: 375,
      height: 667,
      dpr: 2,
      standalone: false,
      isLandscapeBlocked: false,
      safeTop: 0,
      safeBottom: 0,
      safeLeft: 0,
      safeRight: 0,
    },
    stage: {
      tableWidth: 360,
      tableHeight: 600,
      availWidth: 360,
      availHeight: 520,
      scale: 0.866,
      fittedW: 312,
      fittedH: 520,
      leftPressed: false,
      rightPressed: false,
    },
    audio: {
      state: 'suspended',
      unlocked: false,
      bgmPlaying: false,
      audioSessionType: null,
    },
    pwa: {
      currentBuildId: null,
      remoteBuildId: null,
      updatePath: null,
      bannerVisible: false,
    },
    physics: null,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe('debugProbe', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses ?debug=1 and ?debug=true accurately', () => {
    expect(isDebugQueryEnabled('')).toBe(false);
    expect(isDebugQueryEnabled('?debug=0')).toBe(false);
    expect(isDebugQueryEnabled('?foo=bar')).toBe(false);
    expect(isDebugQueryEnabled('?debug=1')).toBe(true);
    expect(isDebugQueryEnabled('?foo=bar&debug=true')).toBe(true);
  });

  it('exposes read-only snapshot without actions when ?debug=1 is absent', () => {
    const target: { __PINBALL_DEBUG__?: PinballDebugHandle } = {};
    const setTableHeight = vi.fn();
    const dispose = installPinballDebugProbe(makeSnapshot, { setTableHeight }, target, '');

    expect(target.__PINBALL_DEBUG__).toBeDefined();
    expect(target.__PINBALL_DEBUG__?.debugEnabled).toBe(false);
    expect(target.__PINBALL_DEBUG__?.actions).toBeUndefined();

    const snap = target.__PINBALL_DEBUG__!.getSnapshot();
    expect(snap.milestone).toBe('M0');
    expect(snap.viewport.width).toBe(375);
    expect(snap.physics).toBeNull();

    // Mutating returned snapshot must not leak back
    snap.stage.tableHeight = 540;
    expect(target.__PINBALL_DEBUG__!.getSnapshot().stage.tableHeight).toBe(600);

    dispose();
    expect(target.__PINBALL_DEBUG__).toBeUndefined();
  });

  it('exposes gated actions when ?debug=1 is present', () => {
    const target: { __PINBALL_DEBUG__?: PinballDebugHandle } = {};
    const setTableHeight = vi.fn();
    const dispose = installPinballDebugProbe(makeSnapshot, { setTableHeight }, target, '?debug=1');

    expect(target.__PINBALL_DEBUG__?.debugEnabled).toBe(true);
    expect(target.__PINBALL_DEBUG__?.getSnapshot().debugEnabled).toBe(true);
    target.__PINBALL_DEBUG__?.actions?.setTableHeight?.(540);
    expect(setTableHeight).toHaveBeenCalledWith(540);

    dispose();
  });

  it('persists hidden local debug mode toggle and gates actions via forceEnabled', () => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage, location: { search: '' } });

    // Default without query or localStorage flag must stay strictly disabled
    expect(isLocalDebugEnabled()).toBe(false);
    const target: { __PINBALL_DEBUG__?: PinballDebugHandle } = {};
    const setTableHeight = vi.fn();

    const disposeOff = installPinballDebugProbe(
      makeSnapshot,
      { setTableHeight },
      target,
      '',
      isLocalDebugEnabled(),
    );
    expect(target.__PINBALL_DEBUG__?.debugEnabled).toBe(false);
    expect(target.__PINBALL_DEBUG__?.actions).toBeUndefined();
    disposeOff();

    // Turning on local debug mode persists key and unlocks actions
    setLocalDebugEnabled(true);
    expect(isLocalDebugEnabled()).toBe(true);
    expect(localStorage.getItem(LOCAL_DEBUG_STORAGE_KEY)).toBe('1');

    const disposeOn = installPinballDebugProbe(
      makeSnapshot,
      { setTableHeight },
      target,
      '',
      isLocalDebugEnabled(),
    );
    expect(target.__PINBALL_DEBUG__?.debugEnabled).toBe(true);
    expect(target.__PINBALL_DEBUG__?.getSnapshot().debugEnabled).toBe(true);
    target.__PINBALL_DEBUG__?.actions?.setTableHeight?.(580);
    expect(setTableHeight).toHaveBeenCalledWith(580);
    disposeOn();

    // Turning off resets cleanly
    setLocalDebugEnabled(false);
    expect(isLocalDebugEnabled()).toBe(false);
    expect(localStorage.getItem(LOCAL_DEBUG_STORAGE_KEY)).toBeNull();

    const disposeReset = installPinballDebugProbe(
      makeSnapshot,
      { setTableHeight },
      target,
      '',
      isLocalDebugEnabled(),
    );
    expect(target.__PINBALL_DEBUG__?.debugEnabled).toBe(false);
    expect(target.__PINBALL_DEBUG__?.actions).toBeUndefined();
    disposeReset();
  });

  it('falls back safely when localStorage is unavailable or throws', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('SecurityError');
        },
        removeItem: () => {
          throw new Error('SecurityError');
        },
      },
      location: { search: '' },
    });

    expect(isLocalDebugEnabled()).toBe(false);
    expect(() => setLocalDebugEnabled(true)).not.toThrow();
    expect(() => setLocalDebugEnabled(false)).not.toThrow();
  });

  it('switches Table 5 Belfry Boss phases and special windows cleanly for debug testing', () => {
    const sim = createRoomSimulation(640, 1337, {
      mode: 'dungeon',
      tableNumber: 5,
      stage: 3,
      squadIds: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
    });
    const boss = sim.enemies.find((e) => e.isBoss)!;
    expect(sim.singleScreen).toBe(true);
    expect(sim.belfryBoss?.phase).toBe(1);
    expect(getRoomHudSnapshot(sim).belfryPhase).toBe(1);
    expect(boss.hp).toBe(BELFRY_PHASE_MAX_HP[0]);

    // P1 -> P2 bar transition: P1 anchors cleared, bar refilled to P2 full HP, Ballista wakes up
    expect(setBelfryBossPhaseForDebug(sim, 2)).toBe(true);
    expect(sim.belfryBoss?.phase).toBe(2);
    expect(boss.hp).toBe(BELFRY_PHASE_MAX_HP[1]);
    expect(sim.belfryBoss?.phaseHp).toBe(BELFRY_PHASE_MAX_HP[1]);
    expect(sim.enemies.some((e) => e.alive && e.creatureId === 'summon_belfry_anchor')).toBe(false);
    expect(sim.upperBallista?.sleeping).toBe(false);

    // P2 -> P3 bar transition + rear weakpoint breach open & permanent dual-ball
    expect(setBelfryBossPhaseForDebug(sim, 3)).toBe(true);
    expect(sim.belfryBoss?.phase).toBe(3);
    expect(boss.hp).toBe(BELFRY_PHASE_MAX_HP[2]);
    expect(triggerBelfryBreakOrWeakpointForDebug(sim)).toBe(true);
    expect(sim.belfryBoss?.weakpointTimer).toBeGreaterThan(0);
    expect(sim.belfryBoss?.weakpointCollider?.active).toBe(true);
    expect(sim.world.balls.filter((b) => !b.isGhost).length).toBe(2);

    // Jump back to P1 and shatter both Clock Anchor Shield Towers for Armor-Break Resonance
    expect(setBelfryBossPhaseForDebug(sim, 1)).toBe(true);
    expect(sim.belfryBoss?.phase).toBe(1);
    expect(boss.hp).toBe(BELFRY_PHASE_MAX_HP[0]);
    expect(
      sim.enemies.filter((e) => e.alive && e.creatureId === 'summon_belfry_anchor').length,
    ).toBe(2);
    expect(triggerBelfryBreakOrWeakpointForDebug(sim)).toBe(true);
    expect(sim.belfryBoss?.armorBreakResonanceTimer).toBeGreaterThan(0);
  });
});
