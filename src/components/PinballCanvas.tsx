import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { getExpeditionTable, type TableNumber, type TableStageNumber } from '../data/biomes';
import { getCreature } from '../data/creatures';
import { buildTableStageEncounter } from '../data/encounters';
import { type ActiveDeck, type CameraMode, DECK_SPLIT_Y } from '../engine/cameraController';
import { renderPinballFrame } from '../engine/renderer/canvasRenderer';
import { HudEffectsRenderer } from '../engine/renderer/hudEffectsRenderer';
import { OffscreenGlowCache } from '../engine/renderer/offscreenCache';
import { TableBackdropCache } from '../engine/renderer/tableBackdropCache';
import { computeAspectFit, type StageBox } from '../engine/stageFit';
import { TABLE_HEIGHT_OPTIONS } from '../engine/tableBuilder';
import {
  addTableRankEnergy,
  type ControlMode,
  clearCurrentWaveForDebug as clearSimWaveForDebug,
  createRoomSimulation,
  fastForwardBelfryCutscene,
  getRoomHudSnapshot,
  type RoomBattleConfig,
  type RoomHudSnapshot,
  type RoomSimulation,
  requestCameraDeckOverride,
  resetRoomBall,
  setBelfryBossPhaseForDebug,
  setRoomCameraConfig,
  stepRoomFrame,
  triggerBelfryBreakOrWeakpointForDebug,
  triggerMultiball,
  triggerSkillPulse,
  triggerTableNudge,
} from '../engine/tableSimulation';
import type {
  DebugBallSnapshot,
  PinballPhysicsDebugSnapshot,
  TableHeightOption,
} from '../game/debugProbe';
import { FramePerfTracker } from '../game/perfTracker';
import { DEFAULT_TOP_BANNER_DURATION_MS, TopBannerQueue } from '../game/topBannerQueue';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { getCreatureSpriteImage, preloadCreatureSprites } from '../platform/spriteCache';
import { getTableBackdropArtImage, preloadTableBackdropArt } from '../platform/tableArtCache';
import { GameIcon } from './GameIcon';
import { shouldIgnorePauseDuringPlunger } from './uiUtils';

export interface WaveCheckpointEvent {
  readonly nextStage: TableStageNumber;
  readonly hp: number;
  readonly rankLevel: number;
  readonly rankEnergy: number;
  readonly tableBondStacks: number;
  readonly waveCoinsEarned: number;
  readonly chestBonusCoins: number;
  readonly wavesCleared: number;
  readonly activeBallCount: number;
}

export interface RoomFinishedOutcome {
  readonly status: 'victory' | 'defeat';
  readonly hp: number;
  readonly capturedIds: readonly string[];
  readonly chestBonusCoins: number;
  readonly waveCoinsEarned: number;
  readonly sustainOverflowCoins?: number;
  readonly stage: TableStageNumber;
  readonly wavesCleared: number;
  readonly damageTaken: number;
  readonly rankLevel: number;
  readonly rankEnergy: number;
  readonly activeBallCount: number;
}

export interface PerfSnapshot {
  readonly frameWorkP95Ms: number;
  readonly frameDeltaP95Ms: number;
}

export const INTERACTIVE_CONTROL_SELECTOR =
  'button, a, input, [role="button"], [data-no-flipper="true"]';

export function isInteractiveControlTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  return (target as Element).closest(INTERACTIVE_CONTROL_SELECTOR) !== null;
}

export interface PinballCanvasHandle {
  getPhysicsDebugSnapshot: () => PinballPhysicsDebugSnapshot;
  getPressedState: () => { leftPressed: boolean; rightPressed: boolean };
  isPlungerPauseGuarded: (nowMs?: number) => boolean;
  handleSurfacePointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  handleSurfacePointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  handleSurfacePointerUpOrCancel: (e: React.PointerEvent<HTMLElement>) => void;
  launchBall: () => void;
  resetBall: () => void;
  nudgeTable: () => boolean;
  triggerSkill: () => boolean;
  requestCameraDeckOverride: (deck: ActiveDeck) => boolean;
  forceRoomClearForDebug: (capturedIds?: string[]) => void;
  captureCreatureForDebug: (creatureId?: string) => string | null;
  clearCurrentWaveForDebug: () => boolean;
  setBelfryPhaseForDebug: (phase: 1 | 2 | 3) => boolean;
  triggerBelfryBreakOrWeakpointForDebug: () => boolean;
  grantRankEnergyForDebug: (amount: number) => void;
  triggerMultiballForDebug: () => void;
  setCameraDeckForDebug: (deck: 'upper' | 'lower') => void;
}

interface PinballCanvasProps {
  tableHeight: TableHeightOption;
  cameraMode: CameraMode;
  showPerfOverlay: boolean;
  enableBeginnerToasts?: boolean;
  seenHints?: readonly string[];
  seed: number;
  roomKey: string;
  roomLabel?: string;
  battleConfig?: RoomBattleConfig;
  controlMode: ControlMode;
  autoFlipperBot: boolean;
  wireframe: boolean;
  debugEnabled: boolean;
  paused: boolean;
  stageBox: StageBox;
  onStageBoxChange: (box: StageBox) => void;
  onHudUpdate: (hud: RoomHudSnapshot) => void;
  onPerfUpdate?: (perf: PerfSnapshot) => void;
  onHintSeen?: (hintKey: string) => void;
  onCreatureCaptured?: (creatureId: string) => void;
  onWaveCheckpoint?: (checkpoint: WaveCheckpointEvent) => void;
  onHpDropped?: (hp: number, chestBonusCoins: number) => void;
  onRoomFinished?: (outcome: RoomFinishedOutcome) => void;
  onUltBlocked?: () => void;
  onSelectTableHeight: (height: TableHeightOption) => void;
  onToggleAutoFlipperBot: (enabled: boolean) => void;
  onToggleWireframe: (enabled: boolean) => void;
  onRerollSeed: () => void;
}

function createHtmlOffscreenCanvas(width: number, height: number) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

const SKILL_SHOT_LABELS_BY_TABLE: Record<TableNumber, readonly [string, string, string]> = {
  1: ['左★', '中★', '右★'],
  2: ['左晶', '中晶', '右晶'],
  3: ['左✦', '中✦', '右✦'],
  4: ['左焰', '中焰', '右焰'],
  5: ['左钟', '中钟', '右钟'],
};

type BeginnerToastKey =
  | 'launch'
  | 'safe-drop'
  | 'mechanic'
  | 'capture'
  | 'skill'
  | 'pressure-plate'
  | 'brazier'
  | 'curse-tile'
  | 'dungeon-chest'
  | 'camp-hole'
  | 'prism-turret'
  | 'gravity-well'
  | 'forge-anvil'
  | 'wave-clear';

export const PinballCanvas = forwardRef<PinballCanvasHandle, PinballCanvasProps>(
  function PinballCanvas(
    {
      tableHeight,
      cameraMode,
      showPerfOverlay,
      enableBeginnerToasts = false,
      seenHints,
      seed,
      roomKey,
      roomLabel,
      battleConfig,
      controlMode,
      autoFlipperBot,
      wireframe,
      debugEnabled,
      paused,
      stageBox,
      onStageBoxChange,
      onHudUpdate,
      onPerfUpdate,
      onHintSeen,
      onCreatureCaptured,
      onWaveCheckpoint,
      onHpDropped,
      onRoomFinished,
      onUltBlocked,
      onSelectTableHeight,
      onToggleAutoFlipperBot,
      onToggleWireframe,
      onRerollSeed,
    },
    ref,
  ) {
    const stageContainerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const simRef = useRef<RoomSimulation | null>(null);
    const effectsRef = useRef<HudEffectsRenderer>(new HudEffectsRenderer());
    const glowCacheRef = useRef<OffscreenGlowCache | null>(null);
    const backdropCacheRef = useRef<TableBackdropCache | null>(null);
    const perfTrackerRef = useRef<FramePerfTracker>(new FramePerfTracker(180));
    const finishedNotifiedRef = useRef<boolean>(false);
    const shownToastsRef = useRef<Set<string>>(new Set(seenHints ?? []));
    const bannerQueueRef = useRef<TopBannerQueue>(new TopBannerQueue());
    const toastTimerRef = useRef<number | null>(null);
    const nudgeShakeTimerRef = useRef<number | null>(null);

    const leftPointersRef = useRef<Set<number>>(new Set());
    const rightPointersRef = useRef<Set<number>>(new Set());
    const oneHandPointersRef = useRef<Map<number, { startY: number; swiped: boolean }>>(new Map());
    const plungerPointerRef = useRef<{ id: number; downAt: number } | null>(null);
    const lastPlungerReleaseAtRef = useRef<number | null>(null);
    const keyboardRef = useRef({ left: false, right: false, plunger: false });
    const quickLaunchRef = useRef(false);

    const tableHeightRef = useRef<TableHeightOption>(tableHeight);
    const cameraModeRef = useRef<CameraMode>(cameraMode);
    const controlModeRef = useRef<ControlMode>(controlMode);
    const autoFlipperBotRef = useRef<boolean>(autoFlipperBot);
    const wireframeRef = useRef<boolean>(wireframe);
    const enableToastsRef = useRef<boolean>(enableBeginnerToasts);
    const onHudUpdateRef = useRef(onHudUpdate);
    const onPerfUpdateRef = useRef(onPerfUpdate);
    const onHintSeenRef = useRef(onHintSeen);
    const onCreatureCapturedRef = useRef(onCreatureCaptured);
    const onWaveCheckpointRef = useRef(onWaveCheckpoint);
    const onHpDroppedRef = useRef(onHpDropped);
    const onRoomFinishedRef = useRef(onRoomFinished);
    const onUltBlockedRef = useRef(onUltBlocked);
    const lastUltBlockedToastAtRef = useRef<number>(-9999);
    const battleConfigRef = useRef(battleConfig);
    const pausedRef = useRef(paused);

    const [activeToast, setActiveToast] = useState<string | null>(null);
    const [openingHintDismissed, setOpeningHintDismissed] = useState(false);
    const prevAtPlungerRestRef = useRef(true);
    const [nudgeShakeActive, setNudgeShakeActive] = useState(false);

    useEffect(() => {
      if (!seenHints) return;
      for (const h of seenHints) {
        shownToastsRef.current.add(h);
      }
    }, [seenHints]);

    const triggerCabinetShake = useRef(() => {
      setNudgeShakeActive(false);
      if (nudgeShakeTimerRef.current !== null) {
        window.clearTimeout(nudgeShakeTimerRef.current);
      }
      window.requestAnimationFrame(() => {
        setNudgeShakeActive(true);
      });
      nudgeShakeTimerRef.current = window.setTimeout(() => {
        setNudgeShakeActive(false);
        nudgeShakeTimerRef.current = null;
      }, 270);
    });

    const scheduleBannerAdvance = useRef(() => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      const active = bannerQueueRef.current.getActive();
      if (!active) {
        setActiveToast(null);
        return;
      }
      setActiveToast(active.text);
      const waitMs = Math.max(400, bannerQueueRef.current.getRemainingMs());
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        bannerQueueRef.current.dismissActive();
        scheduleBannerAdvance.current();
      }, waitMs);
    });

    const showToastOnce = useRef((key: BeginnerToastKey, text: string) => {
      if (!enableToastsRef.current || shownToastsRef.current.has(key)) return;
      shownToastsRef.current.add(key);
      onHintSeenRef.current?.(key);
      const priority =
        key === 'capture' || key === 'skill' || key === 'wave-clear' ? 'high' : 'normal';
      const hadActive = bannerQueueRef.current.getActive();
      const nextActive = bannerQueueRef.current.enqueue(key, text, {
        priority,
        durationMs: DEFAULT_TOP_BANNER_DURATION_MS,
      });
      if (!hadActive || hadActive.id !== nextActive?.id) {
        scheduleBannerAdvance.current();
      }
    });

    const enqueueBannerToast = useRef(
      (key: string, text: string, priority: 'normal' | 'high' = 'high', durationMs = 2400) => {
        const hadActive = bannerQueueRef.current.getActive();
        const nextActive = bannerQueueRef.current.enqueue(key, text, {
          priority,
          durationMs,
        });
        if (!hadActive || hadActive.id !== nextActive?.id) {
          scheduleBannerAdvance.current();
        }
      },
    );

    const [localHud, setLocalHud] = useState<RoomHudSnapshot>(() => {
      const initial = createRoomSimulation(tableHeight, seed, {
        ...battleConfig,
        cameraMode,
        autoFlipperBot,
        wireframe,
        controlMode,
      });
      return getRoomHudSnapshot(initial);
    });
    const [localPerf, setLocalPerf] = useState<PerfSnapshot>({
      frameWorkP95Ms: 0,
      frameDeltaP95Ms: 0,
    });

    useEffect(() => {
      if (!prevAtPlungerRestRef.current && localHud.atPlungerRest) {
        setOpeningHintDismissed(false);
      }
      prevAtPlungerRestRef.current = localHud.atPlungerRest;
    }, [localHud.atPlungerRest]);

    tableHeightRef.current = tableHeight;
    cameraModeRef.current = cameraMode;
    controlModeRef.current = controlMode;
    autoFlipperBotRef.current = autoFlipperBot;
    wireframeRef.current = wireframe;
    enableToastsRef.current = enableBeginnerToasts;
    onHudUpdateRef.current = onHudUpdate;
    onPerfUpdateRef.current = onPerfUpdate;
    onHintSeenRef.current = onHintSeen;
    onCreatureCapturedRef.current = onCreatureCaptured;
    onWaveCheckpointRef.current = onWaveCheckpoint;
    onHpDroppedRef.current = onHpDropped;
    onRoomFinishedRef.current = onRoomFinished;
    onUltBlockedRef.current = onUltBlocked;
    battleConfigRef.current = battleConfig;
    pausedRef.current = paused;

    if (!glowCacheRef.current) {
      glowCacheRef.current = new OffscreenGlowCache(createHtmlOffscreenCanvas);
    }
    if (!backdropCacheRef.current) {
      backdropCacheRef.current = new TableBackdropCache(
        createHtmlOffscreenCanvas,
        createHtmlOffscreenCanvas,
      );
    }

    const rampRollActiveRef = useRef(false);
    const lastRampRollUpdateMsRef = useRef(0);

    useEffect(() => {
      return () => {
        audioEngine.stopRampRoll(true);
        rampRollActiveRef.current = false;
        backdropCacheRef.current?.clear();
        backdropCacheRef.current = null;
        glowCacheRef.current?.clear();
        glowCacheRef.current = null;
      };
    }, []);

    // Recreate room simulation only when roomKey or seed changes (camera/viewport changes are live!)
    useEffect(() => {
      void roomKey;
      audioEngine.stopRampRoll(true);
      rampRollActiveRef.current = false;
      finishedNotifiedRef.current = false;
      perfTrackerRef.current.reset();
      const sim = createRoomSimulation(tableHeightRef.current, seed, {
        ...battleConfigRef.current,
        cameraMode: cameraModeRef.current,
        autoFlipperBot: autoFlipperBotRef.current,
        wireframe: wireframeRef.current,
        controlMode: controlModeRef.current,
      });
      const effects = new HudEffectsRenderer();
      effectsRef.current = effects;
      simRef.current = sim;
      const preloadIds = new Set<string>([
        ...sim.enemies.map((e) => e.creatureId),
        ...sim.squad.map((m) => m.creatureId),
        `sealed_chest_t${sim.tableNumber}`,
      ]);
      const tableCfgForPreload = getExpeditionTable(sim.tableNumber);
      for (const entry of tableCfgForPreload.wildCapturePool) {
        preloadIds.add(entry.creatureId);
      }
      if (sim.continuousWaves) {
        const tableCfg = tableCfgForPreload;
        preloadIds.add(tableCfg.bossId);
        preloadIds.add(tableCfg.summonId);
        for (const st of [1, 2, 3] as const) {
          for (const sp of buildTableStageEncounter(
            sim.tableNumber,
            st,
            sim.tableVariantBase + st * 31,
          )) {
            preloadIds.add(sp.creatureId);
          }
        }
      }
      if (sim.tableNumber === 5) {
        preloadIds.add('boss_clockwork_lord');
        preloadIds.add('boss_clockwork_lord_p2');
        preloadIds.add('boss_clockwork_lord_p3');
        preloadIds.add('summon_belfry_anchor');
        preloadIds.add('summon_belfry_guard');
        preloadIds.add('summon_clockwork_doll');
        preloadIds.add('summon_shadow_shard');
      }
      preloadCreatureSprites(Array.from(preloadIds));
      preloadTableBackdropArt(sim.tableNumber);

      const unsubEvents = sim.eventBus.subscribe((event) => {
        effects.onCombatEvent(event, sim.tableNumber, sim.leaderColor);
        const normVel = Math.max(0.3, Math.min(1, (event.value || 520) / 700));
        switch (event.kind) {
          case 'flipper-press':
            audioEngine.playFlipperClick(0.9, sim.tableNumber);
            break;
          case 'bumper-hit':
          case 'slingshot-hit':
            audioEngine.playBumperPop(normVel, sim.tableNumber);
            break;
          case 'target-hit':
          case 'echo-bumper-hit':
            audioEngine.playTargetHit(normVel, sim.tableNumber);
            break;
          case 'kickback-save':
          case 'kickback-fired':
            audioEngine.playKickbackSolenoid();
            break;
          case 'gravity-well-pulse':
            audioEngine.playBumperPop(0.9, sim.tableNumber);
            showToastOnce.current('gravity-well', zhCN.m25b.toastGravityWell);
            break;
          case 'forge-anvil-hit':
            audioEngine.playAnvilStrike(false);
            showToastOnce.current('forge-anvil', zhCN.m25b.toastForgeAnvil);
            break;
          case 'forge-anvil-slam':
            audioEngine.playAnvilStrike(true);
            showToastOnce.current('forge-anvil', zhCN.m25b.toastForgeAnvil);
            break;
          case 'guard-post-counter':
            audioEngine.playAnvilStrike(false);
            break;
          case 'pressure-plate-trigger':
            audioEngine.playPressurePlateTrigger();
            showToastOnce.current('pressure-plate', zhCN.m25b.toastPressurePlate);
            break;
          case 'ramp-enter':
            audioEngine.playRampEnter(Math.round(event.secondaryValue), sim.tableNumber);
            audioEngine.startRampRoll(sim.tableNumber);
            rampRollActiveRef.current = true;
            break;
          case 'ramp-reject':
            audioEngine.playRampReject();
            break;
          case 'ramp-complete':
            audioEngine.playRampExit(Math.round(event.value));
            break;
          case 'vault-target-hit':
            audioEngine.playVaultTargetDrop(Math.round(event.secondaryValue));
            break;
          case 'vault-gate-hit':
            audioEngine.playVaultGateClang();
            break;
          case 'vault-gate-open':
            audioEngine.playVaultGateOpen();
            break;
          case 'vault-lock':
            audioEngine.playVaultLock(Math.round(event.value));
            break;
          case 'vault-multiball':
            audioEngine.playVaultMultiball();
            break;
          case 'vault-jackpot':
            audioEngine.playVaultJackpot();
            break;
          case 'vault-ball-saved':
          case 'wizard-ball-saved':
            audioEngine.playPlungerLaunch();
            break;
          case 'master-badge-lit':
            audioEngine.playMasterBadge(Math.round(event.value));
            break;
          case 'wizard-mode-start':
            audioEngine.playWizardModeStart();
            break;
          case 'diverter-switch':
            audioEngine.playDiverterSwitch(event.value > 0);
            break;
          case 'diverter-open':
            enqueueBannerToast.current('diverter-open', '分流闸开 · 冲上轨破招！', 'normal', 2000);
            break;
          case 'diverter-deflect':
            audioEngine.playDiverterDeflect();
            break;
          case 'lower-launch-divert':
            audioEngine.playLowerLaunchDiverter(event.value > 0);
            break;
          case 'ballista-load':
            audioEngine.playBallistaLoad();
            break;
          case 'ballista-fire':
            audioEngine.playBallistaFire(false);
            break;
          case 'ballista-pierce-hit':
            audioEngine.playBallistaFire(true);
            break;
          case 'saucer-capture':
            audioEngine.playSaucerKickout(true);
            break;
          case 'saucer-eject':
            audioEngine.playSaucerKickout(false);
            break;
          case 'curse-tile-spawn':
            showToastOnce.current('curse-tile', zhCN.m25b.toastCurseTile);
            break;
          case 'curse-tile-dispel':
            audioEngine.playCurseDispel();
            showToastOnce.current('curse-tile', zhCN.m25b.toastCurseTile);
            break;
          case 'dungeon-chest-spawn':
            if (enableToastsRef.current && !shownToastsRef.current.has('dungeon-chest')) {
              showToastOnce.current('dungeon-chest', zhCN.m25b.toastDungeonChest);
            } else {
              enqueueBannerToast.current(
                'dungeon-chest-spawn',
                '封印宝箱出现！撞碎 3 把锁',
                'normal',
                2000,
              );
            }
            break;
          case 'dungeon-chest-hit':
            audioEngine.playChestLockBreak(false);
            showToastOnce.current('dungeon-chest', zhCN.m25b.toastDungeonChest);
            break;
          case 'dungeon-chest-unseal':
            audioEngine.playChestLockBreak(true);
            break;
          case 'prism-laser-fire':
            audioEngine.playPrismLaser();
            showToastOnce.current('prism-turret', zhCN.m25b.toastPrismTurret);
            break;
          case 'spinner-tick':
            audioEngine.playSpinnerTick(normVel, sim.tableNumber);
            break;
          case 'brazier-lit':
            audioEngine.playCoinChime();
            showToastOnce.current('brazier', zhCN.m25b.toastBrazier);
            break;
          case 'skill-shot':
            audioEngine.playSkillShot();
            break;
          case 'skill-shot-cycle':
            audioEngine.playLaneSwitchClick();
            break;
          case 'rollover-lit':
          case 'capture-throw':
          case 'camp-hole-repeat':
          case 'camp-hole-prep':
          case 'mycelium-charge':
          case 'guard-post-up':
          case 'pickup-mote':
            audioEngine.playCoinChime();
            break;
          case 'enemy-hit':
            audioEngine.playEnemyHit(event.secondaryValue > 0);
            break;
          case 'camp-hole-enter':
            audioEngine.playCoinChime();
            showToastOnce.current('camp-hole', zhCN.m25b.toastCampHole);
            break;
          case 'rollover-all-lit':
          case 'rail-arc':
          case 'chest-opened':
          case 'target-bank-cleared':
          case 'mycelium-burst':
          case 'echo-bumper-burst':
          case 'cross-shot':
            audioEngine.playCoinChime();
            showToastOnce.current('mechanic', zhCN.m25b.toastMechanic);
            break;
          case 'deck-drop-safe':
            showToastOnce.current('safe-drop', zhCN.m25b.toastSafeDrop);
            break;
          case 'capture-success':
            audioEngine.playCaptureHeart();
            if (sim.mode === 'dungeon' && event.targetId) {
              onCreatureCapturedRef.current?.(event.targetId);
            }
            break;
          case 'capture-zone-open':
            audioEngine.playCaptureWindowOpen();
            enqueueBannerToast.current(
              `capture-zone-open-${Math.round(sim.elapsedSeconds * 10)}`,
              zhCN.m25b.toastCaptureWindowOpen,
              'high',
              2600,
            );
            break;
          case 'capture-zone-capture':
            audioEngine.playCaptureWindowSuccess();
            if (sim.mode === 'dungeon' && event.targetId) {
              onCreatureCapturedRef.current?.(event.targetId);
            }
            break;
          case 'wave-cleared':
            audioEngine.playCaptureHeart();
            if (sim.mode === 'dungeon' && event.targetId === 'table-wave') {
              const clearedStage = Math.max(1, Math.min(2, Math.floor(event.value || 1)));
              const nextStage = Math.min(3, clearedStage + 1) as TableStageNumber;
              onWaveCheckpointRef.current?.({
                nextStage,
                hp: sim.hp,
                rankLevel: sim.rankLevel,
                rankEnergy: sim.rankEnergy,
                tableBondStacks: sim.tableBondStacks,
                waveCoinsEarned: sim.waveCoinsEarned,
                chestBonusCoins: sim.chestBonusCoins,
                wavesCleared: sim.wavesCleared,
                activeBallCount: sim.world.balls.length,
              });
              showToastOnce.current('wave-clear', zhCN.m25b.toastWaveCheckpoint);
            }
            break;
          case 'mercy-break':
          case 'enemy-break':
          case 'enemy-defeated':
          case 'stage-cleared':
          case 'room-cleared':
          case 'squad-joined':
          case 'bond-stack-up':
            audioEngine.playCaptureHeart();
            break;
          case 'full-squad-bonus': {
            if (event.secondaryValue === 1) {
              enqueueBannerToast.current(
                `full-squad-coins-${Math.round(sim.elapsedSeconds * 10)}`,
                `满队羁绊！获得 +${Math.round(event.value)} 星币`,
                'high',
                2400,
              );
            } else if (event.targetId) {
              const name = getCreature(event.targetId).name;
              enqueueBannerToast.current(
                `full-squad-skill-${event.targetId}-${Math.round(event.value)}`,
                `满队羁绊！${name} 技能 Lv.${Math.round(event.value)}`,
                'high',
                2400,
              );
            }
            break;
          }
          case 'skill-ready':
            audioEngine.playSkillReady();
            break;
          case 'skill-blocked': {
            audioEngine.playInvalidAction();
            onUltBlockedRef.current?.();
            const nowMs = performance.now();
            if (nowMs - lastUltBlockedToastAtRef.current >= 800) {
              lastUltBlockedToastAtRef.current = nowMs;
              const msg =
                event.secondaryValue === 1
                  ? '▲ 目标在上层 · 打左右轨道冲锋'
                  : event.secondaryValue === 2
                    ? '▼ 目标在下层'
                    : '当前无存活目标';
              enqueueBannerToast.current('ult-blocked-dir', msg, 'high', 1800);
            }
            break;
          }
          case 'skill-pulse':
          case 'overdrive-start':
          case 'ball-enchant-start':
            audioEngine.playSkillPulse();
            break;
          case 'rank-up':
          case 'multiball-start':
          case 'multiball-overflow':
          case 'belfry-armor-break':
          case 'belfry-breach-open':
          case 'belfry-dual-ball':
            audioEngine.playRankUp();
            break;
          case 'belfry-phase-change':
            audioEngine.playBelfryBellToll(Math.round(event.value) === 3 ? 3 : 2);
            triggerCabinetShake.current();
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate([45, 30, 75]);
            }
            break;
          case 'belfry-sawtooth-clash':
            audioEngine.playBelfryFixtureClash(Math.round(event.value) === 1);
            break;
          case 'belfry-fixture-shatter':
            audioEngine.playBelfryFixtureClash(false);
            break;
          case 'belfry-breach-hit':
            audioEngine.playWeakpointBreach();
            break;
          case 'ball-launched':
            setOpeningHintDismissed(true);
            audioEngine.playPlungerLaunch();
            break;
          case 'camp-hole-eject':
            audioEngine.playPlungerLaunch();
            break;
          case 'table-nudge':
            audioEngine.playTableNudge();
            triggerCabinetShake.current();
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(35);
            }
            break;
          case 'ball-drained':
          case 'enemy-attack':
          case 'curse-tile-explode':
            audioEngine.playDrainDrop();
            if (sim.mode === 'dungeon' && sim.hp > 0) {
              onHpDroppedRef.current?.(sim.hp, sim.chestBonusCoins);
            }
            break;
          case 'capture-fail':
            audioEngine.playDrainDrop();
            break;
          default:
            break;
        }
      });

      const initialHud = getRoomHudSnapshot(sim);
      setOpeningHintDismissed(false);
      setLocalHud(initialHud);
      onHudUpdateRef.current(initialHud);

      return () => {
        unsubEvents();
        bannerQueueRef.current.clear();
        setActiveToast(null);
        if (toastTimerRef.current !== null) {
          window.clearTimeout(toastTimerRef.current);
          toastTimerRef.current = null;
        }
        if (nudgeShakeTimerRef.current !== null) {
          window.clearTimeout(nudgeShakeTimerRef.current);
          nudgeShakeTimerRef.current = null;
        }
      };
    }, [seed, roomKey]);

    // Live camera mode & viewport height update without resetting active playfield
    useEffect(() => {
      if (simRef.current) {
        setRoomCameraConfig(simRef.current, cameraMode, tableHeight);
      }
    }, [cameraMode, tableHeight]);

    useEffect(() => {
      if (simRef.current) simRef.current.autoFlipperBot = autoFlipperBot;
    }, [autoFlipperBot]);

    useEffect(() => {
      if (simRef.current) simRef.current.wireframe = wireframe;
    }, [wireframe]);

    useEffect(() => {
      if (simRef.current) simRef.current.controlMode = controlMode;
    }, [controlMode]);

    // Measure available stage container box
    useEffect(() => {
      const node = stageContainerRef.current;
      if (!node || typeof ResizeObserver === 'undefined') return;
      const updateBox = () => {
        const rect = node.getBoundingClientRect();
        onStageBoxChange({
          width: Math.max(1, Math.floor(rect.width)),
          height: Math.max(1, Math.floor(rect.height)),
        });
      };
      updateBox();
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        onStageBoxChange({
          width: Math.max(1, Math.floor(entry.contentRect.width)),
          height: Math.max(1, Math.floor(entry.contentRect.height)),
        });
      });
      observer.observe(node);
      return () => observer.disconnect();
    }, [onStageBoxChange]);

    // Prevent iOS Safari / Standalone PWA long-press text selection & loupe on playfield canvas
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const preventNativeTouch = (e: TouchEvent) => {
        if (pausedRef.current) return;
        e.preventDefault();
      };
      const preventSelect = (e: Event) => {
        e.preventDefault();
      };
      canvas.addEventListener('touchstart', preventNativeTouch, { passive: false });
      canvas.addEventListener('selectstart', preventSelect);
      return () => {
        canvas.removeEventListener('touchstart', preventNativeTouch);
        canvas.removeEventListener('selectstart', preventSelect);
      };
    }, []);

    // Desktop keyboard support
    useEffect(() => {
      const isEditableTarget = (target: EventTarget | null): boolean => {
        if (!(target instanceof HTMLElement)) return false;
        const tag = target.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (isEditableTarget(e.target)) return;
        if (pausedRef.current) {
          keyboardRef.current.left = false;
          keyboardRef.current.right = false;
          keyboardRef.current.plunger = false;
          return;
        }
        const activeSim = simRef.current;
        const isLeftFlipperKey = e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyZ';
        const isRightFlipperKey =
          e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Slash';
        const inBelfryCutscene = Boolean(
          activeSim?.belfryBoss && activeSim.belfryBoss.phaseCutsceneTimer > 0,
        );
        if (inBelfryCutscene) {
          if (
            !e.repeat &&
            activeSim &&
            (isLeftFlipperKey || isRightFlipperKey || e.code === 'Space' || e.code === 'Enter')
          ) {
            fastForwardBelfryCutscene(activeSim);
          }
          if (isLeftFlipperKey) {
            e.preventDefault();
            keyboardRef.current.left = true;
          } else if (isRightFlipperKey) {
            e.preventDefault();
            keyboardRef.current.right = true;
          } else if (
            e.code === 'Space' ||
            e.code === 'ArrowDown' ||
            e.code === 'Digit1' ||
            e.code === 'Enter' ||
            e.code === 'KeyE' ||
            e.code === 'ArrowUp' ||
            e.code === 'KeyW' ||
            e.code === 'ShiftLeft' ||
            e.code === 'ShiftRight' ||
            e.code === 'Tab'
          ) {
            e.preventDefault();
          }
          return;
        }
        if (isLeftFlipperKey) {
          e.preventDefault();
          keyboardRef.current.left = true;
        } else if (isRightFlipperKey) {
          e.preventDefault();
          keyboardRef.current.right = true;
        } else if (e.code === 'Space' || e.code === 'ArrowDown') {
          e.preventDefault();
          const sim = simRef.current;
          const atPlunger = sim && sim.world.balls.length === 1 && sim.world.ball.atPlungerRest;
          if (e.code === 'Space' && !e.repeat && sim && !atPlunger) {
            const ok = triggerSkillPulse(sim);
            sim.eventBus.flush();
            if (ok) {
              const snap = getRoomHudSnapshot(sim);
              setLocalHud(snap);
              onHudUpdateRef.current(snap);
            }
          } else {
            keyboardRef.current.plunger = true;
          }
        } else if (!e.repeat && (e.code === 'Digit1' || e.code === 'Enter' || e.code === 'KeyE')) {
          e.preventDefault();
          const sim = simRef.current;
          if (sim) {
            const ok = triggerSkillPulse(sim);
            sim.eventBus.flush();
            if (ok) {
              const snap = getRoomHudSnapshot(sim);
              setLocalHud(snap);
              onHudUpdateRef.current(snap);
            }
          }
        } else if (
          !e.repeat &&
          (e.code === 'ArrowUp' ||
            e.code === 'KeyW' ||
            e.code === 'ShiftLeft' ||
            e.code === 'ShiftRight')
        ) {
          e.preventDefault();
          const sim = simRef.current;
          if (sim && triggerTableNudge(sim)) {
            sim.eventBus.flush();
            const snap = getRoomHudSnapshot(sim);
            setLocalHud(snap);
            onHudUpdateRef.current(snap);
          }
        } else if (!e.repeat && e.code === 'Tab') {
          const sim = simRef.current;
          if (sim && sim.status === 'playing') {
            let hasUpper = false;
            let hasLower = false;
            for (let i = 0; i < sim.world.balls.length; i += 1) {
              const b = sim.world.balls[i]!;
              if (b.respawnTimer > 0) continue;
              if (b.y < DECK_SPLIT_Y) hasUpper = true;
              else hasLower = true;
            }
            if (hasUpper && hasLower) {
              e.preventDefault();
              const targetDeck: ActiveDeck = sim.camera.activeDeck === 'lower' ? 'upper' : 'lower';
              if (requestCameraDeckOverride(sim, targetDeck)) {
                const snap = getRoomHudSnapshot(sim);
                setLocalHud(snap);
                onHudUpdateRef.current(snap);
              }
            }
          }
        }
      };
      const handleKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyZ') {
          keyboardRef.current.left = false;
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Slash') {
          keyboardRef.current.right = false;
        } else if (e.code === 'Space' || e.code === 'ArrowDown') {
          keyboardRef.current.plunger = false;
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
      };
    }, []);

    useEffect(() => {
      if (paused) {
        audioEngine.stopRampRoll();
        rampRollActiveRef.current = false;
        leftPointersRef.current.clear();
        rightPointersRef.current.clear();
        oneHandPointersRef.current.clear();
        plungerPointerRef.current = null;
        keyboardRef.current.left = false;
        keyboardRef.current.right = false;
        keyboardRef.current.plunger = false;
      }
    }, [paused]);

    const { fittedW, fittedH } = computeAspectFit(stageBox, tableHeight);
    const fittedRef = useRef({ fittedW, fittedH });
    fittedRef.current = { fittedW, fittedH };

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(1, Math.round(fittedW * dpr));
      const targetH = Math.max(1, Math.round(fittedH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    }, [fittedW, fittedH]);

    // Main RAF loop with zero-GC P95 telemetry sampling
    useEffect(() => {
      let rafId = 0;
      let lastTime = performance.now();
      let lastHudSyncTime = lastTime;

      const tick = (now: number) => {
        rafId = window.requestAnimationFrame(tick);
        const sim = simRef.current;
        const canvas = canvasRef.current;
        const glowCache = glowCacheRef.current;
        if (!sim || !canvas || !glowCache) return;

        const frameDeltaMs = Math.max(0, now - lastTime);
        const rawDt = frameDeltaMs / 1000;
        lastTime = now;

        const isHidden = typeof document !== 'undefined' && document.hidden;
        const activeFrame = !pausedRef.current && !isHidden;
        const workStart = activeFrame ? performance.now() : 0;

        if (activeFrame) {
          perfTrackerRef.current.recordDeltaMs(frameDeltaMs);

          const oneHandActive =
            controlModeRef.current === 'one-hand' && oneHandPointersRef.current.size > 0;
          const leftPressed =
            leftPointersRef.current.size > 0 || oneHandActive || keyboardRef.current.left;
          const rightPressed =
            rightPointersRef.current.size > 0 || oneHandActive || keyboardRef.current.right;
          const plungerHeld = plungerPointerRef.current !== null || keyboardRef.current.plunger;
          const plungerQuickLaunch = quickLaunchRef.current;
          quickLaunchRef.current = false;

          stepRoomFrame(sim, rawDt, {
            leftPressed,
            rightPressed,
            plungerHeld,
            plungerQuickLaunch,
          });
          sim.eventBus.flush();
          effectsRef.current.update(Math.min(rawDt, 1 / 20));

          // Sync continuous elevated-ramp wireform rolling SFX with live elevated balls
          let fastestElevatedSpeed = -1;
          let elevatedZ = 0;
          for (let i = 0; i < sim.world.balls.length; i += 1) {
            const b = sim.world.balls[i]!;
            if (b.elevation === 'elevated' && b.respawnTimer <= 0) {
              const spd = Math.hypot(b.vx, b.vy);
              if (spd > fastestElevatedSpeed) {
                fastestElevatedSpeed = spd;
                elevatedZ = b.rampZ;
              }
            }
          }
          if (fastestElevatedSpeed >= 0 && sim.status === 'playing') {
            if (!rampRollActiveRef.current) {
              audioEngine.startRampRoll(sim.tableNumber);
              rampRollActiveRef.current = true;
              lastRampRollUpdateMsRef.current = now;
            } else if (now - lastRampRollUpdateMsRef.current >= 45) {
              lastRampRollUpdateMsRef.current = now;
              audioEngine.updateRampRoll(fastestElevatedSpeed / 650, elevatedZ);
            }
          } else if (rampRollActiveRef.current) {
            audioEngine.stopRampRoll();
            rampRollActiveRef.current = false;
          }

          if (sim.mode === 'dungeon' && sim.status !== 'playing' && !finishedNotifiedRef.current) {
            finishedNotifiedRef.current = true;
            audioEngine.stopRampRoll();
            rampRollActiveRef.current = false;
            const snap = getRoomHudSnapshot(sim);
            setLocalHud(snap);
            onHudUpdateRef.current(snap);
            onRoomFinishedRef.current?.({
              status: sim.status,
              hp: sim.hp,
              capturedIds: [...sim.capturedCreatureIds],
              chestBonusCoins: sim.chestBonusCoins,
              waveCoinsEarned: sim.waveCoinsEarned,
              sustainOverflowCoins: sim.sustainOverflowCoins,
              stage: sim.stage,
              wavesCleared: sim.wavesCleared,
              damageTaken: sim.damageTaken,
              rankLevel: sim.rankLevel,
              rankEnergy: sim.rankEnergy,
              activeBallCount: sim.world.balls.length,
            });
          }
        } else if (rampRollActiveRef.current) {
          audioEngine.stopRampRoll();
          rampRollActiveRef.current = false;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          renderPinballFrame(
            ctx,
            sim,
            glowCache,
            effectsRef.current,
            fittedRef.current.fittedW,
            fittedRef.current.fittedH,
            dpr,
            getCreatureSpriteImage,
            backdropCacheRef.current ?? undefined,
            getTableBackdropArtImage,
            (bannerQueueRef.current.getActive() !== null && !sim.world.ball.atPlungerRest) ||
              (sim.lockedCaptureTargetId !== null && !sim.world.ball.inLaunchLane),
          );
        }

        if (activeFrame) {
          perfTrackerRef.current.recordWorkMs(performance.now() - workStart);
        }

        if (now - lastHudSyncTime >= 100) {
          lastHudSyncTime = now;
          const snapshot = getRoomHudSnapshot(sim);
          const perfSnap: PerfSnapshot = {
            frameWorkP95Ms: perfTrackerRef.current.getWorkP95Ms(),
            frameDeltaP95Ms: perfTrackerRef.current.getDeltaP95Ms(),
          };
          if (snapshot.captureRingActive) {
            showToastOnce.current('capture', zhCN.m25b.toastCapture);
          } else if (snapshot.leaderUltimate?.ready) {
            showToastOnce.current('skill', zhCN.m25b.toastSkill);
          }
          setLocalHud(snapshot);
          setLocalPerf(perfSnap);
          onHudUpdate(snapshot);
          onPerfUpdateRef.current?.(perfSnap);
        }
      };

      rafId = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [onHudUpdate]);

    const handleSurfacePointerDown = (e: React.PointerEvent<HTMLElement>) => {
      if (pausedRef.current) return;
      if (isInteractiveControlTarget(e.target)) return;
      e.preventDefault();
      void audioEngine.unlock();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic/non-capturable pointer events cleanly.
      }
      const sim = simRef.current;
      if (!sim) return;

      const inBelfryCutscene = Boolean(sim.belfryBoss && sim.belfryBoss.phaseCutsceneTimer > 0);
      if (inBelfryCutscene) {
        fastForwardBelfryCutscene(sim);
      }

      setOpeningHintDismissed(true);

      const rect = e.currentTarget.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const isRightHalf = localX >= rect.width * 0.5;
      // Only capture plunger gesture when sole ball is resting on the plunger spring;
      // once launched and ascending the lane (or during Belfry phase cutscene), touch drives flippers.
      const canCapturePlunger =
        !inBelfryCutscene &&
        sim.world.balls.length === 1 &&
        sim.world.ball.atPlungerRest &&
        plungerPointerRef.current === null;

      if (controlModeRef.current === 'one-hand') {
        if (canCapturePlunger) {
          plungerPointerRef.current = { id: e.pointerId, downAt: performance.now() };
          return;
        }
        oneHandPointersRef.current.set(e.pointerId, { startY: e.clientY, swiped: false });
        return;
      }

      if (isRightHalf) {
        if (canCapturePlunger) {
          plungerPointerRef.current = { id: e.pointerId, downAt: performance.now() };
        } else {
          rightPointersRef.current.add(e.pointerId);
        }
      } else {
        leftPointersRef.current.add(e.pointerId);
      }
    };

    const handleSurfacePointerMove = (e: React.PointerEvent<HTMLElement>) => {
      if (controlModeRef.current !== 'one-hand') return;
      const entry = oneHandPointersRef.current.get(e.pointerId);
      if (!entry || entry.swiped) return;
      const sim = simRef.current;
      if (sim?.belfryBoss && sim.belfryBoss.phaseCutsceneTimer > 0) {
        // Block skill swipe gesture during cutscene and re-anchor startY so resume needs a fresh swipe
        entry.startY = e.clientY;
        return;
      }
      if (e.clientY - entry.startY < -48) {
        entry.swiped = true;
        if (sim) {
          const ok = triggerSkillPulse(sim);
          sim.eventBus.flush();
          if (ok) {
            const snap = getRoomHudSnapshot(sim);
            setLocalHud(snap);
            onHudUpdateRef.current(snap);
          }
        }
      }
    };

    const handleSurfacePointerUpOrCancel = (e: React.PointerEvent<HTMLElement>) => {
      leftPointersRef.current.delete(e.pointerId);
      rightPointersRef.current.delete(e.pointerId);
      oneHandPointersRef.current.delete(e.pointerId);

      const plungerPtr = plungerPointerRef.current;
      if (plungerPtr && plungerPtr.id === e.pointerId) {
        const now = performance.now();
        const heldMs = now - plungerPtr.downAt;
        plungerPointerRef.current = null;
        lastPlungerReleaseAtRef.current = now;
        if (heldMs < 180) {
          quickLaunchRef.current = true;
        }
      }
    };

    const surfaceHandlersRef = useRef({
      down: handleSurfacePointerDown,
      move: handleSurfacePointerMove,
      up: handleSurfacePointerUpOrCancel,
    });
    surfaceHandlersRef.current = {
      down: handleSurfacePointerDown,
      move: handleSurfacePointerMove,
      up: handleSurfacePointerUpOrCancel,
    };

    useImperativeHandle(
      ref,
      () => ({
        getPhysicsDebugSnapshot: (): PinballPhysicsDebugSnapshot => {
          const sim = simRef.current;
          if (!sim) {
            return {
              fps: 0,
              substeps: 0,
              tableHeight,
              worldHeight: 1280,
              viewportHeight: tableHeight,
              cameraY: 640,
              activeDeck: 'lower',
              cameraMode,
              frameWorkP95Ms: 0,
              frameDeltaP95Ms: 0,
              breezeNudgeCount: 0,
              loopBreakCount: 0,
              nudgeCount: 0,
              nudgeCooldown: 0,
              atPlungerRest: true,
              autoFlipperBot,
              wireframe,
              controlMode,
              seed,
              paused: pausedRef.current,
              ball: null,
              balls: [],
              ballCount: 0,
              rankLevel: 1,
              rankEnergy: 0,
              tableBondStacks: 0,
            };
          }
          const hud = getRoomHudSnapshot(sim);
          const { ball, balls } = sim.world;
          const liveBalls: DebugBallSnapshot[] = balls
            .filter((b) => b.respawnTimer <= 0)
            .map((b) => ({
              x: Number(b.x.toFixed(2)),
              y: Number(b.y.toFixed(2)),
              vx: Number(b.vx.toFixed(2)),
              vy: Number(b.vy.toFixed(2)),
              speed: Number(Math.hypot(b.vx, b.vy).toFixed(2)),
            }));
          return {
            fps: hud.fps,
            substeps: hud.substeps,
            tableHeight: sim.camera.viewportHeight as TableHeightOption,
            worldHeight: sim.layout.worldHeight,
            viewportHeight: sim.camera.viewportHeight,
            cameraY: hud.cameraY,
            activeDeck: hud.activeDeck,
            cameraMode: hud.cameraMode,
            frameWorkP95Ms: perfTrackerRef.current.getWorkP95Ms(),
            frameDeltaP95Ms: perfTrackerRef.current.getDeltaP95Ms(),
            breezeNudgeCount: sim.world.breezeCount,
            loopBreakCount: sim.world.loopBreakCount,
            nudgeCount: sim.world.nudgeCount,
            nudgeCooldown: hud.nudgeCooldown,
            atPlungerRest: ball.atPlungerRest,
            autoFlipperBot: sim.autoFlipperBot,
            wireframe: sim.wireframe,
            controlMode: sim.controlMode,
            seed: sim.world.seed,
            paused: pausedRef.current,
            inLaunchLane: ball.inLaunchLane,
            combo: hud.combo,
            totalHits: hud.totalHits,
            wave: hud.wave,
            lastShotSpeed: hud.lastShotSpeed,
            lastShotZone: hud.lastShotZone,
            tableNumber: hud.tableNumber,
            stage: hud.stage,
            stageTargetsRemaining: hud.stageTargetsRemaining,
            chestBonusCoins: hud.chestBonusCoins,
            chargingEnemyOffscreen: hud.chargingEnemyOffscreen,
            chargingEnemyDanger: hud.chargingEnemyDanger,
            captureRingActive: hud.captureRingActive,
            capturedCount: hud.capturedCreatureIds.length,
            status: hud.status,
            ball:
              ball.respawnTimer > 0
                ? null
                : {
                    x: Number(ball.x.toFixed(2)),
                    y: Number(ball.y.toFixed(2)),
                    vx: Number(ball.vx.toFixed(2)),
                    vy: Number(ball.vy.toFixed(2)),
                    speed: Number(Math.hypot(ball.vx, ball.vy).toFixed(2)),
                  },
            balls: liveBalls,
            ballCount: liveBalls.length,
            rankLevel: hud.rankLevel,
            rankEnergy: hud.rankEnergy,
            tableBondStacks: hud.tableBondStacks,
            enemiesRemaining: hud.enemiesRemaining,
            activeEnemyHp: hud.activeEnemyHp,
            backdropArtStatus:
              backdropCacheRef.current?.getActiveBackdropArtStatus() ?? 'procedural',
            belfryPhase: sim.belfryBoss?.phase ?? null,
            belfryCutsceneTimer: sim.belfryBoss
              ? Number(sim.belfryBoss.phaseCutsceneTimer.toFixed(3))
              : 0,
            belfryFixtureCount: sim.belfryBoss?.phaseFixtures.length ?? 0,
            belfryDestroyedCount: sim.belfryBoss?.destroyedFixtures.length ?? 0,
          };
        },
        getPressedState: () => {
          const sim = simRef.current;
          return {
            leftPressed: sim?.world.flippers.left.pressed ?? false,
            rightPressed: sim?.world.flippers.right.pressed ?? false,
          };
        },
        isPlungerPauseGuarded: (nowMs = performance.now()) =>
          shouldIgnorePauseDuringPlunger(
            plungerPointerRef.current !== null,
            lastPlungerReleaseAtRef.current,
            nowMs,
          ),
        handleSurfacePointerDown: (e) => surfaceHandlersRef.current.down(e),
        handleSurfacePointerMove: (e) => surfaceHandlersRef.current.move(e),
        handleSurfacePointerUpOrCancel: (e) => surfaceHandlersRef.current.up(e),
        launchBall: () => {
          setOpeningHintDismissed(true);
          quickLaunchRef.current = true;
        },
        resetBall: () => {
          audioEngine.stopRampRoll();
          rampRollActiveRef.current = false;
          if (simRef.current) {
            resetRoomBall(simRef.current);
          }
        },
        nudgeTable: () => {
          const sim = simRef.current;
          if (!sim || pausedRef.current) return false;
          const ok = triggerTableNudge(sim);
          if (ok) {
            sim.eventBus.flush();
            const snap = getRoomHudSnapshot(sim);
            setLocalHud(snap);
            onHudUpdate(snap);
          }
          return ok;
        },
        triggerSkill: () => {
          const sim = simRef.current;
          if (!sim) return false;
          const ok = triggerSkillPulse(sim);
          sim.eventBus.flush();
          if (ok) {
            const snap = getRoomHudSnapshot(sim);
            setLocalHud(snap);
            onHudUpdate(snap);
          }
          return ok;
        },
        requestCameraDeckOverride: (deck: ActiveDeck) => {
          const sim = simRef.current;
          if (!sim || pausedRef.current) return false;
          const ok = requestCameraDeckOverride(sim, deck);
          if (ok) {
            const snap = getRoomHudSnapshot(sim);
            setLocalHud(snap);
            onHudUpdate(snap);
          }
          return ok;
        },
        forceRoomClearForDebug: (capturedIds?: string[]) => {
          const sim = simRef.current;
          if (sim?.mode !== 'dungeon' || finishedNotifiedRef.current) return;
          if (capturedIds) {
            for (const id of capturedIds) sim.capturedCreatureIds.push(id);
          }
          for (const e of sim.enemies) {
            e.alive = false;
            e.hp = 0;
            e.collider.active = false;
          }
          if (sim.continuousWaves) {
            const tableCfg = getExpeditionTable(sim.tableNumber);
            for (let s = sim.stage; s < 3; s++) {
              sim.waveCoinsEarned += tableCfg.stageCoins[s as TableStageNumber] ?? 20;
            }
            sim.wavesCleared += Math.max(1, 3 - sim.waveIndex);
            sim.waveIndex = 2;
            sim.stage = 3;
          } else {
            sim.wavesCleared += 1;
          }
          sim.status = 'victory';
          finishedNotifiedRef.current = true;
          onRoomFinishedRef.current?.({
            status: 'victory',
            hp: sim.hp,
            capturedIds: [...sim.capturedCreatureIds],
            chestBonusCoins: sim.chestBonusCoins,
            waveCoinsEarned: sim.waveCoinsEarned,
            sustainOverflowCoins: sim.sustainOverflowCoins,
            stage: sim.stage,
            wavesCleared: sim.wavesCleared,
            damageTaken: sim.damageTaken,
            rankLevel: sim.rankLevel,
            rankEnergy: sim.rankEnergy,
            activeBallCount: sim.world.balls.length,
          });
        },
        captureCreatureForDebug: (creatureId?: string) => {
          const sim = simRef.current;
          if (sim?.mode !== 'dungeon' || finishedNotifiedRef.current) return null;
          const target =
            sim.enemies.find((e) => e.alive && (!creatureId || e.creatureId === creatureId)) ??
            sim.enemies.find((e) => e.alive);
          const resolvedId = creatureId ?? target?.creatureId ?? null;
          if (!resolvedId) return null;
          if (target) {
            target.captured = true;
            target.alive = false;
            target.hp = 0;
            target.collider.active = false;
          }
          sim.capturedCreatureIds.push(resolvedId);
          sim.unlockedSet.add(resolvedId);
          sim.eventBus.push(
            'capture-success',
            target?.x ?? sim.layout.playfieldCenterX,
            target?.y ?? 240,
            1,
            0,
            resolvedId,
          );
          sim.eventBus.flush();
          const snap = getRoomHudSnapshot(sim);
          setLocalHud(snap);
          onHudUpdateRef.current(snap);
          return resolvedId;
        },
        clearCurrentWaveForDebug: () => {
          const sim = simRef.current;
          if (!sim || finishedNotifiedRef.current) return false;
          const ok = clearSimWaveForDebug(sim);
          if (!ok) return false;
          sim.eventBus.flush();
          const snap = getRoomHudSnapshot(sim);
          setLocalHud(snap);
          onHudUpdateRef.current(snap);
          return true;
        },
        setBelfryPhaseForDebug: (phase: 1 | 2 | 3, triggerCutscene = true) => {
          const sim = simRef.current;
          if (!sim || finishedNotifiedRef.current) return false;
          const ok = setBelfryBossPhaseForDebug(sim, phase, triggerCutscene);
          if (!ok) return false;
          sim.eventBus.flush();
          const snap = getRoomHudSnapshot(sim);
          setLocalHud(snap);
          onHudUpdateRef.current(snap);
          return true;
        },
        triggerBelfryBreakOrWeakpointForDebug: () => {
          const sim = simRef.current;
          if (!sim || finishedNotifiedRef.current) return false;
          const ok = triggerBelfryBreakOrWeakpointForDebug(sim);
          if (!ok) return false;
          sim.eventBus.flush();
          const snap = getRoomHudSnapshot(sim);
          setLocalHud(snap);
          onHudUpdateRef.current(snap);
          return true;
        },
        grantRankEnergyForDebug: (amount: number) => {
          const sim = simRef.current;
          if (!sim) return;
          addTableRankEnergy(sim, amount);
          sim.eventBus.flush();
          const snap = getRoomHudSnapshot(sim);
          setLocalHud(snap);
          onHudUpdate(snap);
        },
        triggerMultiballForDebug: () => {
          const sim = simRef.current;
          if (!sim) return;
          triggerMultiball(sim, sim.layout.playfieldCenterX, 278, 'chest');
          sim.eventBus.flush();
          const snap = getRoomHudSnapshot(sim);
          setLocalHud(snap);
          onHudUpdate(snap);
        },
        setCameraDeckForDebug: (deck: 'upper' | 'lower') => {
          const sim = simRef.current;
          if (!sim) return;
          const targetY =
            deck === 'upper' ? 0 : Math.max(0, sim.camera.worldHeight - sim.camera.viewportHeight);
          const ball = sim.world.ball;
          ball.inLaunchLane = false;
          ball.atPlungerRest = false;
          ball.x = sim.layout.playfieldCenterX;
          ball.y = deck === 'upper' ? 320 : 1010;
          ball.vx = 0;
          ball.vy = deck === 'upper' ? -120 : -80;
          sim.camera.activeDeck = deck;
          sim.camera.cameraY = targetY;
          sim.camera.targetY = targetY;
          sim.camera.cameraVy = 0;
          sim.camera.switchCooldown = 2;
          const snap = getRoomHudSnapshot(sim);
          setLocalHud(snap);
          onHudUpdate(snap);
        },
      }),
      [autoFlipperBot, cameraMode, controlMode, onHudUpdate, seed, tableHeight, wireframe],
    );

    const handleDebugSkipWave = () => {
      const sim = simRef.current;
      if (!sim || finishedNotifiedRef.current) return;
      if (!clearSimWaveForDebug(sim)) return;
      sim.eventBus.flush();
      const snap = getRoomHudSnapshot(sim);
      setLocalHud(snap);
      onHudUpdateRef.current(snap);
    };

    const handleDebugClearTable = () => {
      const sim = simRef.current;
      if (sim?.mode !== 'dungeon' || finishedNotifiedRef.current) return;
      for (const e of sim.enemies) {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
      if (sim.continuousWaves) {
        const tableCfg = getExpeditionTable(sim.tableNumber);
        for (let s = sim.stage; s < 3; s++) {
          sim.waveCoinsEarned += tableCfg.stageCoins[s as TableStageNumber] ?? 20;
        }
        sim.wavesCleared += Math.max(1, 3 - sim.waveIndex);
        sim.waveIndex = 2;
        sim.stage = 3;
      } else {
        sim.wavesCleared += 1;
      }
      sim.status = 'victory';
      finishedNotifiedRef.current = true;
      onRoomFinishedRef.current?.({
        status: 'victory',
        hp: sim.hp,
        capturedIds: [...sim.capturedCreatureIds],
        chestBonusCoins: sim.chestBonusCoins,
        waveCoinsEarned: sim.waveCoinsEarned,
        sustainOverflowCoins: sim.sustainOverflowCoins,
        stage: sim.stage,
        wavesCleared: sim.wavesCleared,
        damageTaken: sim.damageTaken,
        rankLevel: sim.rankLevel,
        rankEnergy: sim.rankEnergy,
        activeBallCount: sim.world.balls.length,
      });
    };

    const handleDebugBelfryPhase = (phase: 1 | 2 | 3) => {
      const sim = simRef.current;
      if (!sim || finishedNotifiedRef.current) return;
      if (!setBelfryBossPhaseForDebug(sim, phase)) return;
      sim.eventBus.flush();
      const snap = getRoomHudSnapshot(sim);
      setLocalHud(snap);
      onHudUpdateRef.current(snap);
    };

    const handleDebugBelfrySpecial = () => {
      const sim = simRef.current;
      if (!sim || finishedNotifiedRef.current) return;
      if (!triggerBelfryBreakOrWeakpointForDebug(sim)) return;
      sim.eventBus.flush();
      const snap = getRoomHudSnapshot(sim);
      setLocalHud(snap);
      onHudUpdateRef.current(snap);
    };

    const zoneLabel =
      localHud.lastShotZone === 'tip'
        ? zhCN.m1.shotZoneTip
        : localHud.lastShotZone === 'mid'
          ? zhCN.m1.shotZoneMid
          : localHud.lastShotZone === 'root'
            ? zhCN.m1.shotZoneRoot
            : '--';

    const skillShotLabels =
      SKILL_SHOT_LABELS_BY_TABLE[localHud.tableNumber] ?? SKILL_SHOT_LABELS_BY_TABLE[1];
    const skillShotLabel = skillShotLabels[localHud.skillShotLaneIndex] ?? skillShotLabels[1];

    return (
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Compact ?debug=1 HUD strip (sits cleanly above stage container, never occludes playfield arch) */}
        {debugEnabled && (
          <div
            data-testid="m1-debug-panel"
            data-no-flipper="true"
            className="pointer-events-auto mx-1.5 mt-1 flex shrink-0 flex-wrap items-center justify-between gap-1 rounded-xl border border-[#ffbe55]/50 bg-[#23152a]/95 px-2 py-1 text-[10px] font-bold text-[#fff8ec] shadow-md"
          >
            <div className="flex flex-wrap items-center gap-1">
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[#5bd1a4]">
                {localHud.fps}fps · {localHud.substeps}sub
              </span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[#ffbe55]">
                {zoneLabel} {localHud.lastShotSpeed}
              </span>
              <button
                type="button"
                onClick={onRerollSeed}
                className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[#f7ebd4]"
              >
                {zhCN.m1.debugSeed}:{seed}
              </button>
              <button
                type="button"
                aria-label={zhCN.m1.resetBall}
                title={zhCN.m1.resetBall}
                onClick={() => {
                  audioEngine.stopRampRoll();
                  rampRollActiveRef.current = false;
                  const sim = simRef.current;
                  if (!sim) return;
                  resetRoomBall(sim);
                  const snap = getRoomHudSnapshot(sim);
                  setLocalHud(snap);
                  onHudUpdateRef.current(snap);
                }}
                className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[#fff8ec]"
              >
                <GameIcon name="refresh" size={11} />
                <span>重置球</span>
              </button>
              {battleConfig?.mode === 'dungeon' && localHud.tableNumber !== 5 && (
                <button
                  type="button"
                  data-testid="debug-skip-wave-btn"
                  disabled={localHud.waveIndex >= localHud.wavesPerTable - 1}
                  onClick={handleDebugSkipWave}
                  className="rounded border border-[#ffbe55]/45 bg-[#ffbe55]/20 px-1.5 py-0.5 font-extrabold text-[#ffe4b5] disabled:opacity-40"
                >
                  跳波
                </button>
              )}
              {battleConfig?.mode === 'dungeon' && (
                <button
                  type="button"
                  data-testid="debug-clear-table-btn"
                  onClick={handleDebugClearTable}
                  className="rounded border border-[#5bd1a4]/50 bg-[#5bd1a4]/20 px-1.5 py-0.5 font-extrabold text-[#b8ffe2]"
                >
                  过台
                </button>
              )}
              {localHud.tableNumber === 5 && (
                <span className="inline-flex items-center gap-0.5">
                  {([1, 2, 3] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      data-testid={`debug-belfry-p${p}-btn`}
                      onClick={() => handleDebugBelfryPhase(p)}
                      className={`rounded px-1.5 py-0.5 font-extrabold ${
                        localHud.belfryPhase === p
                          ? 'bg-[#a879e6] text-[#160f24]'
                          : 'border border-[#a879e6]/45 bg-[#a879e6]/15 text-[#e4d4ff]'
                      }`}
                    >
                      P{p}
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid="debug-belfry-special-btn"
                    onClick={handleDebugBelfrySpecial}
                    className="rounded border border-[#d6b26e]/60 bg-[#d6b26e]/25 px-1.5 py-0.5 font-extrabold text-[#ffe4b5]"
                  >
                    {localHud.belfryPhase === 1 ? '破甲' : '贯穿'}
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {TABLE_HEIGHT_OPTIONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => onSelectTableHeight(h)}
                  className={`rounded px-1.5 py-0.5 font-extrabold ${
                    tableHeight === h ? 'bg-[#ffbe55] text-[#23152a]' : 'bg-white/10 text-[#fff8ec]'
                  }`}
                >
                  {h}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onToggleWireframe(!wireframe)}
                className={`rounded px-1.5 py-0.5 font-extrabold ${
                  wireframe ? 'bg-[#6ec8ff] text-[#23152a]' : 'bg-white/10 text-[#fff8ec]'
                }`}
              >
                {zhCN.m1.debugWireframe}
              </button>
              <button
                type="button"
                onClick={() => onToggleAutoFlipperBot(!autoFlipperBot)}
                className={`rounded px-1.5 py-0.5 font-extrabold ${
                  autoFlipperBot ? 'bg-[#5bd1a4] text-[#23152a]' : 'bg-white/10 text-[#fff8ec]'
                }`}
              >
                {zhCN.m1.debugBot}
              </button>
            </div>
          </div>
        )}

        {/* Aspect-fit twin-deck viewport container */}
        <div
          ref={stageContainerRef}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-1"
        >
          <div
            className={`relative overflow-hidden rounded-[22px] border-[3px] border-[#ffbe55]/85 bg-[#271931] shadow-[0_8px_24px_rgba(0,0,0,0.48)] ${
              nudgeShakeActive ? 'animate-table-nudge' : ''
            }`}
            style={{ width: `${fittedW}px`, height: `${fittedH}px` }}
          >
            <canvas
              ref={canvasRef}
              data-testid="pinball-canvas"
              className="touch-canvas block h-full w-full"
              onContextMenu={(e) => e.preventDefault()}
            />

            {/* Standalone Read-Only Performance Overlay (toggled from PauseModal, zero pointer interference) */}
            {showPerfOverlay && (
              <div
                data-testid="perf-overlay"
                className="pointer-events-none absolute top-2 right-2 z-10 rounded-lg border border-[#ffbe55]/45 bg-[#1b0f24]/88 px-2 py-1 font-mono text-[10px] font-bold leading-snug text-[#fff8ec]"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={
                      localPerf.frameWorkP95Ms <= (localHud.ballCount >= 2 ? 11 : 8)
                        ? 'text-[#5bd1a4]'
                        : 'text-[#ff7b6b]'
                    }
                  >
                    W95:{localPerf.frameWorkP95Ms.toFixed(1)}ms
                  </span>
                  <span
                    className={
                      localPerf.frameDeltaP95Ms <= (localHud.ballCount >= 2 ? 22 : 18)
                        ? 'text-[#5bd1a4]'
                        : 'text-[#ff7b6b]'
                    }
                  >
                    Δ95:{localPerf.frameDeltaP95Ms.toFixed(1)}ms
                  </span>
                </div>
                <div className="text-[10px] text-[#f7ebd4]/85">
                  sub:{localHud.substeps} · b:{localHud.ballCount} · cam:
                  {Math.round(localHud.cameraY)}
                </div>
              </div>
            )}

            {/* Unified single-slot top playfield banner: strictly at most 1 banner at a time, never vertically stacked */}
            {!paused &&
              !(localHud.upperBallCount > 0 && localHud.lowerBallCount > 0) &&
              localHud.waveTransitionTimer <= 0 &&
              (localHud.captureRingActive && !localHud.inLaunchLane ? (
                <div
                  data-testid="capture-ring-hint"
                  className={`pointer-events-none absolute right-2 z-10 flex justify-center ${
                    showPerfOverlay
                      ? 'top-12 left-2'
                      : localHud.singleScreen
                        ? 'top-10 left-2'
                        : 'top-2 left-[68px]'
                  }`}
                >
                  <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-[#ff99c8]/80 bg-[#1f1228]/94 px-2.5 py-0.5 text-[10px] font-extrabold text-[#ffb5d6] shadow">
                    <GameIcon name="captureHeart" size={12} />
                    <span className="truncate">{zhCN.m2.captureHint}</span>
                  </span>
                </div>
              ) : activeToast && !localHud.atPlungerRest ? (
                <div
                  data-testid="battle-tip-toast"
                  className={`pointer-events-none absolute right-2 z-10 flex justify-center ${
                    showPerfOverlay
                      ? 'top-12 left-2'
                      : localHud.singleScreen
                        ? 'top-10 left-2'
                        : 'top-2 left-[68px]'
                  }`}
                >
                  <span className="max-w-full truncate rounded-full border border-[#ffbe55]/85 bg-[#23152a]/92 px-3 py-0.5 text-center text-[10px] font-extrabold text-[#fff8ec] shadow">
                    {activeToast}
                  </span>
                </div>
              ) : null)}

            {/* Opening launch capsule in lower-center open safe zone (completely clear of top star lanes & bumpers; hides immediately on pull/launch) */}
            {localHud.atPlungerRest &&
              localHud.plungerCharge <= 0.02 &&
              !openingHintDismissed &&
              !autoFlipperBot &&
              !paused && (
                <div
                  data-testid="opening-launch-hint"
                  className="pointer-events-none absolute right-10 bottom-[16%] left-3 z-10 flex justify-center transition-opacity duration-150"
                >
                  <span className="max-w-full truncate rounded-full border border-[#ffbe55]/80 bg-[#23152a]/92 px-2.5 py-0.5 text-[10px] font-extrabold text-[#ffbe55] shadow">
                    {localHud.singleScreen
                      ? '按住右侧蓄力/轻点发球 · 绕背强攻'
                      : localHud.lowerLaunchDiverterActive
                        ? '发球 · 直入下层'
                        : controlMode === 'one-hand'
                          ? `按住蓄力/轻点发球 · 上滑放技 · 目标${skillShotLabel}`
                          : `按住右侧蓄力/轻点发球 · 目标${skillShotLabel}`}
                  </span>
                </div>
              )}

            {/* Minimal active-deck badge inside top-left of playfield (hidden on Table 5 single-screen arena) */}
            {!localHud.singleScreen && (
              <div className="pointer-events-none absolute top-2 left-3 flex items-center gap-1 text-[10px] font-extrabold text-[#fff8ec]/90">
                <span
                  className={`rounded-md px-1.5 py-0.5 ${
                    localHud.activeDeck === 'upper'
                      ? 'bg-[#1a3a2f]/85 text-[#5bd1a4]'
                      : 'bg-[#3a2818]/85 text-[#ffbe55]'
                  }`}
                >
                  {localHud.activeDeck === 'upper' ? '上层' : '下层'}
                </span>
                {!roomLabel && <span className="opacity-75">W{localHud.wave}</span>}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
);
