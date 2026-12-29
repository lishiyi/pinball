import type { ActiveDeck, CameraMode } from '../engine/cameraController';

export type PinballPhase =
  | 'm0-checklist'
  | 'm0-stage'
  | 'boot'
  | 'starter'
  | 'home'
  | 'map'
  | 'battle'
  | 'bonfire'
  | 'reward'
  | 'result';

export type TableHeightOption = 540 | 580 | 600 | 620 | 640 | 660;

export interface DebugBallSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
}

export interface PinballPhysicsDebugSnapshot {
  fps: number;
  substeps: number;
  tableHeight: TableHeightOption;
  worldHeight?: number;
  viewportHeight?: number;
  cameraY?: number;
  activeDeck?: ActiveDeck;
  cameraMode?: CameraMode;
  frameWorkP95Ms?: number;
  frameDeltaP95Ms?: number;
  breezeNudgeCount?: number;
  loopBreakCount?: number;
  nudgeCount?: number;
  nudgeCooldown?: number;
  atPlungerRest?: boolean;
  autoFlipperBot: boolean;
  wireframe?: boolean;
  controlMode?: 'dual' | 'one-hand';
  seed?: number;
  paused?: boolean;
  inLaunchLane?: boolean;
  combo?: number;
  totalHits?: number;
  wave?: number;
  lastShotSpeed?: number;
  lastShotZone?: 'root' | 'mid' | 'tip' | null;
  tableNumber?: number;
  stage?: number;
  stageTargetsRemaining?: number;
  chestBonusCoins?: number;
  chargingEnemyOffscreen?: boolean;
  chargingEnemyDanger?: boolean;
  captureRingActive?: boolean;
  capturedCount?: number;
  status?: 'playing' | 'victory' | 'defeat';
  ball: DebugBallSnapshot | null;
  balls?: readonly DebugBallSnapshot[];
  ballCount?: number;
  rankLevel?: number;
  rankEnergy?: number;
  tableBondStacks?: number;
  enemiesRemaining?: number;
  activeEnemyHp?: number | null;
  backdropArtStatus?: 'art' | 'procedural';
}

export interface PinballDebugSnapshot {
  milestone: 'M0' | 'M1' | 'M2' | 'M2.5' | 'M3' | 'M4';
  phase: PinballPhase;
  debugEnabled: boolean;
  viewport: {
    width: number;
    height: number;
    dpr: number;
    standalone: boolean;
    isLandscapeBlocked: boolean;
    safeTop: number;
    safeBottom: number;
    safeLeft: number;
    safeRight: number;
  };
  stage: {
    tableWidth: number;
    tableHeight: TableHeightOption;
    availWidth: number;
    availHeight: number;
    scale: number;
    fittedW: number;
    fittedH: number;
    leftPressed: boolean;
    rightPressed: boolean;
  };
  audio: {
    state: string;
    unlocked: boolean;
    bgmPlaying: boolean;
    bgmTheme?: string;
    bgmIntensity?: string;
    bgmEnabled?: boolean;
    sfxEnabled?: boolean;
    audioSessionType: string | null;
  };
  pwa: {
    currentBuildId: string | null;
    remoteBuildId: string | null;
    updatePath: string | null;
    bannerVisible: boolean;
  };
  physics: PinballPhysicsDebugSnapshot | null;
}

export interface PinballDebugActions {
  setTableHeight?: (height: TableHeightOption) => void;
  setCameraMode?: (mode: CameraMode) => void;
  setPhase?: (phase: PinballPhase) => void;
  setAutoFlipperBot?: (enabled: boolean) => void;
  setWireframe?: (enabled: boolean) => void;
  setControlMode?: (mode: 'dual' | 'one-hand') => void;
  setSeed?: (seed: number) => void;
  launchBall?: () => void;
  resetBall?: () => void;
  nudgeTable?: () => boolean;
  startQuickBattle?: (tableNumber?: 1 | 2 | 3 | 4) => void;
  setCameraDeckForDebug?: (deck: ActiveDeck) => void;
  completeRoomForDebug?: (capturedIds?: string[]) => void;
  captureCreatureForDebug?: (creatureId?: string) => string | null;
  clearCurrentWaveForDebug?: () => boolean;
  grantRankEnergyForDebug?: (amount: number) => void;
  triggerMultiballForDebug?: () => void;
}

export interface PinballDebugHandle {
  readonly debugEnabled: boolean;
  getSnapshot: () => PinballDebugSnapshot;
  readonly actions?: Readonly<PinballDebugActions>;
}

declare global {
  interface Window {
    __PINBALL_DEBUG__?: PinballDebugHandle;
  }
}

/**
 * Checks whether `?debug=1` (or `?debug=true`) is present in a URL query string.
 */
export function isDebugQueryEnabled(search?: string): boolean {
  const raw =
    search !== undefined ? search : typeof window !== 'undefined' ? window.location.search : '';
  if (!raw) return false;
  const params = new URLSearchParams(raw.startsWith('?') ? raw : `?${raw}`);
  const value = params.get('debug');
  return value === '1' || value === 'true';
}

/**
 * Installs a lightweight, read-only debug probe at `window.__PINBALL_DEBUG__`.
 * Mutation helpers in `actions` are strictly gated behind `?debug=1`.
 */
export function installPinballDebugProbe(
  getSnapshot: () => PinballDebugSnapshot,
  actions?: PinballDebugActions,
  target: { __PINBALL_DEBUG__?: PinballDebugHandle } | undefined = typeof window !== 'undefined'
    ? window
    : undefined,
  search?: string,
): () => void {
  if (!target) return () => {};

  const debugEnabled = isDebugQueryEnabled(search);
  const handle: PinballDebugHandle = {
    debugEnabled,
    getSnapshot: () => {
      const snap = getSnapshot();
      return {
        ...snap,
        debugEnabled,
        viewport: { ...snap.viewport },
        stage: { ...snap.stage },
        audio: { ...snap.audio },
        pwa: { ...snap.pwa },
        physics: snap.physics
          ? {
              ...snap.physics,
              ball: snap.physics.ball ? { ...snap.physics.ball } : null,
              balls: snap.physics.balls ? snap.physics.balls.map((b) => ({ ...b })) : undefined,
            }
          : null,
      };
    },
    ...(debugEnabled && actions ? { actions: Object.freeze({ ...actions }) } : {}),
  };

  target.__PINBALL_DEBUG__ = Object.freeze(handle);

  return () => {
    if (target.__PINBALL_DEBUG__ === handle) {
      delete target.__PINBALL_DEBUG__;
    }
  };
}
