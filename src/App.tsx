import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CreatureBadge } from './components/CreatureBadge';
import { HeartBar } from './components/HeartBar';
import { HomeView } from './components/HomeView';
import { LandscapeGuard } from './components/LandscapeGuard';
import type {
  PerfSnapshot,
  PinballCanvasHandle,
  RoomFinishedOutcome,
} from './components/PinballCanvas';
import type { RunSummaryInfo } from './components/RunResultView';
import { SaveRecoveryBanner } from './components/SaveRecoveryBanner';
import { StarterPickerView } from './components/StarterPickerView';
import { UpdateBanner } from './components/UpdateBanner';
import { formatHeartsValue, HP_PER_HEART } from './data/biomes';
import { type CampUpgradeId, getCampCaptureBonus, getCampWaxMultiplier } from './data/campUpgrades';
import type { StarterId } from './data/creatures';
import { type CameraMode, DECK_SPLIT_Y, resolveViewportHeight } from './engine/cameraController';
import { computeAspectFit, type StageBox, TABLE_WIDTH } from './engine/stageFit';
import type { ControlMode, RoomBattleConfig, RoomHudSnapshot } from './engine/tableSimulation';
import {
  installPinballDebugProbe,
  isDebugQueryEnabled,
  type PinballDebugSnapshot,
  type PinballPhase,
  type TableHeightOption,
} from './game/debugProbe';
import { deriveStageSeed, getNextPlayableTable } from './game/expeditionPlan';
import {
  type CampSupplyAction,
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  evolveCreature,
  finishRunAsDefeatOrAbandon,
  markTutorialSeen,
  rerollStageRelics,
  resolveStageCleared,
  startNewRun,
  starUpCreature,
  updateMetaSquad,
  upgradeCampFacility,
} from './game/progression';
import { type SaveLoadIssue, saveManager } from './game/saveManager';
import type { SaveData } from './game/saveMigrations';
import { type UpdateState, updateManager } from './game/updateManager';
import { useViewportMetrics } from './hooks/useViewportMetrics';
import { zhCN } from './locales/zh-CN';
import { type AudioStatus, audioEngine, type BgmIntensity } from './platform/audio';

const PinballCanvas = lazy(() =>
  import('./components/PinballCanvas').then((m) => ({ default: m.PinballCanvas })),
);
const ExpeditionView = lazy(() =>
  import('./components/ExpeditionView').then((m) => ({ default: m.ExpeditionView })),
);
const RunResultView = lazy(() =>
  import('./components/RunResultView').then((m) => ({ default: m.RunResultView })),
);
const BattleGuideModal = lazy(() =>
  import('./components/BattleGuideModal').then((m) => ({ default: m.BattleGuideModal })),
);
const M0ChecklistView = lazy(() =>
  import('./components/M0ChecklistView').then((m) => ({ default: m.M0ChecklistView })),
);
const PauseModal = lazy(() =>
  import('./components/PauseModal').then((m) => ({ default: m.PauseModal })),
);
const RewardModal = lazy(() =>
  import('./components/RewardModal').then((m) => ({ default: m.RewardModal })),
);
const PokedexModal = lazy(() => import('./components/lazy/PokedexModal'));
const SquadModal = lazy(() => import('./components/lazy/SquadModal'));
const CampModal = lazy(() => import('./components/lazy/CampModal'));
const SettingsModal = lazy(() => import('./components/lazy/SettingsModal'));

const CAMERA_MODE_STORAGE_KEY = 'pokopinball:m25a-camera-mode';
const PERF_OVERLAY_STORAGE_KEY = 'pokopinball:m25a-perf-overlay';

function loadSavedCameraMode(): CameraMode {
  try {
    const raw = window.localStorage.getItem(CAMERA_MODE_STORAGE_KEY);
    if (raw === 'discrete-640' || raw === 'follow-580' || raw === 'continuous') return raw;
  } catch {
    // Ignore restricted storage environments
  }
  return 'discrete-640';
}

function loadSavedPerfOverlay(): boolean {
  try {
    return window.localStorage.getItem(PERF_OVERLAY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const INITIAL_HUD: RoomHudSnapshot = {
  hp: 100,
  maxHp: 100,
  combo: 0,
  maxCombo: 0,
  energy: 0,
  wave: 1,
  waveIndex: 0,
  wavesPerTable: 3,
  waveTransitionTimer: 0,
  waveBannerText: '',
  waveCoinsEarned: 0,
  wavesCleared: 0,
  tableNumber: 1,
  stage: 1,
  stageTargetTotal: 4,
  stageTargetsRemaining: 4,
  bossHpRatio: null,
  bossName: null,
  chestBonusCoins: 0,
  campHoleHealedThisStage: false,
  chargingEnemyDeck: null,
  chargingEnemyProgress: 0,
  chargingEnemyDanger: false,
  chargingEnemyOffscreen: false,
  chargingEnemyName: null,
  offscreenObjectiveDeck: null,
  teamDamageFlashSeq: 0,
  lastDamageAmount: 0,
  totalHits: 0,
  enemiesRemaining: 4,
  activeEnemyHp: 720,
  inLaunchLane: true,
  atPlungerRest: true,
  plungerCharge: 0,
  bubbleShieldActive: false,
  freeDrainSavesLeft: 0,
  lastShotSpeed: 0,
  lastShotZone: null,
  fps: 60,
  substeps: 8,
  drainCount: 0,
  breezeCount: 0,
  loopBreakCount: 0,
  nudgeCount: 0,
  nudgeCooldown: 0,
  status: 'playing',
  captureRingActive: false,
  lockedCaptureTargetId: null,
  capturedCreatureIds: [],
  leaderUltimate: null,
  ultCooldown: 0,
  ultCooldownMax: 14,
  supports: [],
  squad: [],
  elapsedSeconds: 0,
  damageTaken: 0,
  worldHeight: DECK_SPLIT_Y * 2,
  viewportHeight: DECK_SPLIT_Y,
  cameraY: DECK_SPLIT_Y,
  activeDeck: 'lower',
  cameraMode: 'discrete-640',
  skillShotLaneIndex: 1,
  ballCount: 1,
  rankLevel: 1,
  rankEnergy: 0,
  rankProgress: 0,
  tableBondStacks: 0,
  ballEnchantTimer: 0,
  ballEnchantMaxDuration: 10,
  ballEnchantKind: null,
  litBraziers: 0,
  totalBraziers: 3,
  hasGhostBall: false,
};

export function App() {
  const [phase, setPhase] = useState<PinballPhase>('boot');
  const [save, setSave] = useState<SaveData | null>(null);
  const [runSummary, setRunSummary] = useState<RunSummaryInfo | null>(null);
  const [manualPause, setManualPause] = useState(false);
  const [activeMetaModal, setActiveMetaModal] = useState<'pokedex' | 'squad' | 'camp' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideFirstVisit, setGuideFirstVisit] = useState(false);
  const [hpShaking, setHpShaking] = useState(false);
  const lastDamageSeqRef = useRef(0);

  // Twin-deck camera mode & Standalone read-only perf overlay
  const [cameraMode, setCameraMode] = useState<CameraMode>(() => loadSavedCameraMode());
  const [showPerfOverlay, setShowPerfOverlay] = useState<boolean>(() => loadSavedPerfOverlay());
  const [debugHeightOverride, setDebugHeightOverride] = useState<TableHeightOption | null>(null);
  const [perfMetrics, setPerfMetrics] = useState<PerfSnapshot>({
    frameWorkP95Ms: 0,
    frameDeltaP95Ms: 0,
  });

  const [seed, setSeed] = useState<number>(1337);
  const [autoFlipperBot, setAutoFlipperBot] = useState<boolean>(false);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [quickSandboxBattle, setQuickSandboxBattle] = useState<boolean>(false);

  const [audioStatus, setAudioStatus] = useState<AudioStatus>(() => audioEngine.getStatus());
  const [updateState, setUpdateState] = useState<UpdateState>(() => updateManager.getState());
  const [stageBox, setStageBox] = useState<StageBox>({ width: 360, height: 520 });
  const [hud, setHud] = useState<RoomHudSnapshot>(INITIAL_HUD);
  const [documentHidden, setDocumentHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [saveLoadIssue, setSaveLoadIssue] = useState<SaveLoadIssue | null>(null);
  const [restOutcomeToast, setRestOutcomeToast] = useState<{
    summary: string;
    hatchedCreatureId: string | null;
  } | null>(null);

  useEffect(() => {
    if (!restOutcomeToast) return;
    const timer = window.setTimeout(() => {
      setRestOutcomeToast(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [restOutcomeToast]);

  const canvasHandleRef = useRef<PinballCanvasHandle | null>(null);
  const battleSurfaceRef = useRef<HTMLDivElement | null>(null);
  const activeUnpausedBattleRef = useRef(false);
  const { safeProbeRef, metrics, isLandscapeBlocked } = useViewportMetrics();
  const debugEnabled = isDebugQueryEnabled();
  const tableHeight = resolveViewportHeight(
    cameraMode,
    stageBox.height,
    debugHeightOverride,
  ) as TableHeightOption;

  const controlMode: ControlMode = save?.meta.settings.controlMode ?? 'dual';

  const [saveWriteError, setSaveWriteError] = useState(false);

  const commitSave = useCallback((next: SaveData) => {
    setSave(next);
    void saveManager.save(next).then((ok) => {
      setSaveWriteError(!ok);
    });
  }, []);

  // Boot: asynchronously load v2 save with corrupt/incompatible auto-backup detection
  useEffect(() => {
    let active = true;
    void saveManager.loadWithStatus().then(({ save: loaded, issue }) => {
      if (!active) return;
      setSaveLoadIssue(issue);
      if (!loaded?.meta.starterPicked) {
        setSave(null);
        setPhase('starter');
        return;
      }
      setSave(loaded);
      if (loaded.activeRun?.pendingStageRest) {
        setPhase('reward');
      } else {
        setPhase('home');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubAudio = audioEngine.subscribe(setAudioStatus);
    const unsubUpdate = updateManager.subscribe(setUpdateState);
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden' || document.hidden;
      setDocumentHidden(hidden);
      if (hidden && activeUnpausedBattleRef.current) {
        setManualPause(true);
      }
    };
    const onPageHide = () => {
      setDocumentHidden(true);
      if (activeUnpausedBattleRef.current) {
        setManualPause(true);
      }
    };
    const onPageShow = () => {
      setDocumentHidden(document.visibilityState === 'hidden' || document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      unsubAudio();
      unsubUpdate();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  // Trigger top-bar HP shake when team takes damage
  useEffect(() => {
    if (hud.teamDamageFlashSeq > lastDamageSeqRef.current) {
      lastDamageSeqRef.current = hud.teamDamageFlashSeq;
      setHpShaking(true);
      const timer = window.setTimeout(() => setHpShaking(false), 320);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [hud.teamDamageFlashSeq]);

  const battleConfig: RoomBattleConfig | undefined = useMemo(() => {
    if (quickSandboxBattle || !save?.activeRun) {
      return undefined;
    }
    const run = save.activeRun;
    return {
      mode: 'dungeon',
      tableNumber: run.tableNumber,
      stage: run.stage,
      variantIndex: run.runSeed + run.stage * 31,
      squadIds: run.squad,
      skillLevels: run.skillLevels,
      relicIds: run.relicIds,
      unlockedCreatureIds: save.meta.unlockedCreatures,
      hp: run.hp,
      maxHp: run.maxHp,
      waxMultiplier: run.waxMultiplier ?? getCampWaxMultiplier(save.meta.campLevels),
      creatureStars: run.creatureStars ?? save.meta.creatureStars,
      campCaptureBonus: run.campCaptureBonus ?? getCampCaptureBonus(save.meta.campLevels),
      rankLevel: run.rankLevel,
      rankEnergy: run.rankEnergy,
      tableBondStacks: run.tableBondStacks,
      carryMultiball: run.carryMultiball,
    };
  }, [quickSandboxBattle, save]);

  const roomKey = useMemo(() => {
    if (quickSandboxBattle) return `sandbox-${seed}`;
    if (!save?.activeRun) return 'idle';
    return `${save.activeRun.runSeed}-t${save.activeRun.tableNumber}-s${save.activeRun.stage}`;
  }, [quickSandboxBattle, save, seed]);

  const roomSeed = useMemo(() => {
    if (quickSandboxBattle || !save?.activeRun) return seed;
    return deriveStageSeed(
      save.activeRun.runSeed,
      save.activeRun.tableNumber,
      save.activeRun.stage,
      'encounter',
    );
  }, [quickSandboxBattle, save, seed]);

  const isPaused =
    isLandscapeBlocked ||
    documentHidden ||
    manualPause ||
    guideOpen ||
    settingsOpen ||
    phase !== 'battle';
  activeUnpausedBattleRef.current =
    phase === 'battle' && !manualPause && !guideOpen && !settingsOpen && !isLandscapeBlocked;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  useEffect(() => {
    if (phase !== 'battle') return undefined;
    const surface = battleSurfaceRef.current;
    if (!surface) return undefined;
    const interactiveSelector = 'button, a, input, [role="button"], [data-no-flipper="true"]';
    const preventNativeTouch = (e: TouchEvent) => {
      if (isPausedRef.current) return;
      const target = e.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest(interactiveSelector)) {
        return;
      }
      e.preventDefault();
    };
    const preventSelect = (e: Event) => {
      e.preventDefault();
    };
    surface.addEventListener('touchstart', preventNativeTouch, { passive: false });
    surface.addEventListener('selectstart', preventSelect);
    return () => {
      surface.removeEventListener('touchstart', preventNativeTouch);
      surface.removeEventListener('selectstart', preventSelect);
    };
  }, [phase]);

  const { scale, fittedW, fittedH } = computeAspectFit(stageBox, tableHeight);

  const activeBattleTable: 1 | 2 | 3 = battleConfig?.tableNumber ?? 1;
  const isBossPhase =
    phase === 'battle' &&
    (hud.waveIndex === 2 ||
      (hud.bossHpRatio !== null && hud.bossHpRatio > 0) ||
      ((battleConfig?.stage === 3 || hud.stage === 3) && hud.bossHpRatio === null));
  const activeBattleIntensity: BgmIntensity =
    phase !== 'battle'
      ? 'normal'
      : isBossPhase && hud.ballCount > 1
        ? 'boss_multiball'
        : hud.ballCount > 1
          ? 'multiball'
          : isBossPhase
            ? 'boss'
            : 'normal';

  const prevBossActiveRef = useRef(false);
  useEffect(() => {
    const bossActiveNow = phase === 'battle' && !isPaused && isBossPhase;
    if (bossActiveNow && !prevBossActiveRef.current) {
      audioEngine.playStinger('boss_intro', activeBattleTable);
    }
    prevBossActiveRef.current = bossActiveNow;
  }, [activeBattleTable, isBossPhase, isPaused, phase]);

  useEffect(() => {
    const battlePlaying = phase === 'battle' && !isPaused;
    const ambientScene =
      (phase === 'home' || phase === 'map' || phase === 'reward') && !settingsOpen && !isPaused;

    if (battlePlaying) {
      audioEngine.setAmbientBgmActive(false);
      audioEngine.setBgmContext({
        tableNumber: activeBattleTable,
        intensity: activeBattleIntensity,
      });
      audioEngine.setBattleBgmActive(true, activeBattleTable, activeBattleIntensity);
      return;
    }

    audioEngine.setBattleBgmActive(false, activeBattleTable, activeBattleIntensity);
    audioEngine.setAmbientBgmActive(ambientScene);
  }, [activeBattleIntensity, activeBattleTable, isPaused, phase, settingsOpen]);

  // Handlers
  const handleSelectStarter = useCallback(
    (starterId: StarterId) => {
      const initial = createInitialSaveWithStarter(starterId);
      commitSave(initial);
      setPhase('home');
    },
    [commitSave],
  );

  const handleImportSave = useCallback((imported: SaveData) => {
    setQuickSandboxBattle(false);
    setManualPause(false);
    setGuideOpen(false);
    setActiveMetaModal(null);
    setRunSummary(null);
    setSettingsOpen(false);
    setSaveLoadIssue(null);
    setSave(imported);
    void saveManager.importSave(imported).then((ok) => {
      setSaveWriteError(!ok);
    });
    if (!imported.meta.starterPicked) {
      setPhase('starter');
    } else if (imported.activeRun?.pendingStageRest) {
      setPhase('reward');
    } else {
      setPhase('home');
    }
  }, []);

  const handleResetSave = useCallback(() => {
    audioEngine.stopPreviewBgm();
    setQuickSandboxBattle(false);
    setManualPause(false);
    setGuideOpen(false);
    setActiveMetaModal(null);
    setRunSummary(null);
    setRestOutcomeToast(null);
    setSettingsOpen(false);
    setSaveLoadIssue(null);
    setSaveWriteError(false);
    setSave(null);
    void saveManager.clear();
    setPhase('starter');
  }, []);

  const handleStartNewRun = useCallback(() => {
    if (!save) return;
    const runSeed = ((Date.now() & 0xfffffff) ^ ((save.meta.totalRuns + 1) * 2654435761)) >>> 0;
    const next = startNewRun(save, runSeed || 1337);
    setQuickSandboxBattle(false);
    setRunSummary(null);
    commitSave(next);
    setPhase('map');
  }, [commitSave, save]);

  const handleContinueRun = useCallback(() => {
    if (!save?.activeRun) return;
    setQuickSandboxBattle(false);
    if (save.activeRun.pendingStageRest) {
      setPhase('reward');
    } else {
      setPhase('map');
    }
  }, [save]);

  const handleUpdateSquad = useCallback(
    (nextSquad: string[]) => {
      if (!save) return;
      commitSave(updateMetaSquad(save, nextSquad));
    },
    [commitSave, save],
  );

  const handleEvolveCreature = useCallback(
    (creatureId: string) => {
      if (!save) return;
      commitSave(evolveCreature(save, creatureId));
    },
    [commitSave, save],
  );

  const handleStarUpCreature = useCallback(
    (creatureId: string) => {
      if (!save) return;
      commitSave(starUpCreature(save, creatureId));
    },
    [commitSave, save],
  );

  const handleUpgradeCamp = useCallback(
    (facilityId: CampUpgradeId) => {
      if (!save) return;
      commitSave(upgradeCampFacility(save, facilityId));
    },
    [commitSave, save],
  );

  const handleRerollRelics = useCallback(() => {
    if (!save) return;
    commitSave(rerollStageRelics(save));
  }, [commitSave, save]);

  const handleEnterActiveTable = useCallback(() => {
    if (!save?.activeRun) return;
    setQuickSandboxBattle(false);
    setManualPause(false);
    lastDamageSeqRef.current = 0;
    if (!save.meta.tutorialSeen) {
      setGuideFirstVisit(true);
      setGuideOpen(true);
    }
    setPhase('battle');
  }, [save]);

  const handleCloseGuide = useCallback(() => {
    setGuideOpen(false);
    setGuideFirstVisit(false);
    if (save && !save.meta.tutorialSeen) {
      commitSave(markTutorialSeen(save));
    }
  }, [commitSave, save]);

  const handleRoomFinished = useCallback(
    (outcome: RoomFinishedOutcome) => {
      if (!save?.activeRun) return;
      const run = save.activeRun;
      if (outcome.status === 'victory') {
        audioEngine.playStinger('victory', run.tableNumber);
        const next = resolveStageCleared(save, {
          endingHp: outcome.hp,
          capturedIds: outcome.capturedIds,
          chestBonusCoins: outcome.chestBonusCoins,
          waveCoinsEarned: outcome.waveCoinsEarned,
          clearedStage: outcome.stage,
          wavesCleared: outcome.wavesCleared,
          rankLevel: outcome.rankLevel,
          rankEnergy: outcome.rankEnergy,
          activeBallCount: outcome.activeBallCount,
        });
        const nextRun = next.activeRun;
        const isFinalTableClear =
          Boolean(nextRun?.pendingStageRest?.isTableBoss) &&
          getNextPlayableTable(run.tableNumber) === null;
        if (isFinalTableClear && nextRun) {
          const { save: finishedSave } = completeStageRestAndAdvance(next, {
            chosenRelicId: null,
            campAction: null,
          });
          commitSave(finishedSave);
          setRunSummary({
            victory: true,
            tableNumber: run.tableNumber,
            stagesCleared: nextRun.stagesCleared,
            coinsEarned: nextRun.coinsEarned,
            capturedIds: nextRun.capturedInRun,
            bossBabiesUnlocked: nextRun.bossBabiesUnlockedInRun ?? [],
          });
          setPhase('result');
        } else {
          commitSave(next);
          setPhase('reward');
        }
      } else {
        audioEngine.playStinger('defeat', run.tableNumber);
        setRunSummary({
          victory: false,
          tableNumber: run.tableNumber,
          stagesCleared: run.stagesCleared,
          coinsEarned: run.coinsEarned,
          capturedIds: run.capturedInRun,
          bossBabiesUnlocked: run.bossBabiesUnlockedInRun ?? [],
        });
        commitSave(finishRunAsDefeatOrAbandon(save));
        setPhase('result');
      }
    },
    [commitSave, save],
  );

  const handleClaimStageRest = useCallback(
    (chosenRelicId: string | null, campAction: CampSupplyAction | null) => {
      const run = save?.activeRun;
      const pending = run?.pendingStageRest;
      if (!save || !run || !pending) return;

      const {
        save: next,
        runCompleted,
        campSummary,
        hatchedCreatureId,
      } = completeStageRestAndAdvance(save, {
        chosenRelicId,
        campAction,
      });
      commitSave(next);
      if (campSummary) {
        setRestOutcomeToast({ summary: campSummary, hatchedCreatureId });
      }

      if (runCompleted) {
        audioEngine.playStinger('victory', run.tableNumber);
        const unlockedBabies = [...(run.bossBabiesUnlockedInRun ?? [])];
        if (
          pending.bossFirstClearBabyId &&
          !unlockedBabies.includes(pending.bossFirstClearBabyId)
        ) {
          unlockedBabies.push(pending.bossFirstClearBabyId);
        }
        setRunSummary({
          victory: true,
          tableNumber: run.tableNumber,
          stagesCleared: run.stagesCleared,
          coinsEarned: run.coinsEarned,
          capturedIds: run.capturedInRun,
          bossBabiesUnlocked: unlockedBabies,
        });
        setPhase('result');
      } else if (pending.isTableBoss) {
        // Show expedition itinerary when advancing to the next major table
        setManualPause(false);
        setPhase('map');
      } else {
        setManualPause(false);
        setPhase('battle');
      }
    },
    [commitSave, save],
  );

  const handleToggleControlMode = useCallback(() => {
    if (!save) return;
    const nextMode: ControlMode = controlMode === 'dual' ? 'one-hand' : 'dual';
    commitSave({
      ...save,
      meta: {
        ...save.meta,
        settings: { ...save.meta.settings, controlMode: nextMode },
      },
    });
  }, [commitSave, controlMode, save]);

  const handleAbandonRun = useCallback(() => {
    setManualPause(false);
    setGuideOpen(false);
    if (quickSandboxBattle || !save?.activeRun) {
      setQuickSandboxBattle(false);
      setPhase(save?.meta.starterPicked ? 'home' : 'starter');
      return;
    }
    const run = save.activeRun;
    setRunSummary({
      victory: false,
      tableNumber: run.tableNumber,
      stagesCleared: run.stagesCleared,
      coinsEarned: run.coinsEarned,
      capturedIds: run.capturedInRun,
      bossBabiesUnlocked: run.bossBabiesUnlockedInRun ?? [],
    });
    commitSave(finishRunAsDefeatOrAbandon(save));
    setPhase('result');
  }, [commitSave, quickSandboxBattle, save]);

  const handleRerollSeed = useCallback(() => {
    setSeed((prev) => ((prev * 1664525 + 1013904223) >>> 0) % 99999);
  }, []);

  const handleSelectCameraMode = useCallback((mode: CameraMode) => {
    setDebugHeightOverride(null);
    setCameraMode(mode);
    try {
      window.localStorage.setItem(CAMERA_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handleTogglePerfOverlay = useCallback(() => {
    setShowPerfOverlay((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(PERF_OVERLAY_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  // Structured Debug Probe (M2.5)
  const buildDebugSnapshot = useCallback((): PinballDebugSnapshot => {
    const pressed = canvasHandleRef.current?.getPressedState() ?? {
      leftPressed: false,
      rightPressed: false,
    };
    const physics =
      phase === 'battle' ? (canvasHandleRef.current?.getPhysicsDebugSnapshot() ?? null) : null;

    return {
      milestone: 'M4',
      phase,
      debugEnabled,
      viewport: {
        width: metrics.width,
        height: metrics.height,
        dpr: metrics.dpr,
        standalone: metrics.standalone,
        isLandscapeBlocked,
        safeTop: metrics.safeTop,
        safeBottom: metrics.safeBottom,
        safeLeft: metrics.safeLeft,
        safeRight: metrics.safeRight,
      },
      stage: {
        tableWidth: TABLE_WIDTH,
        tableHeight,
        availWidth: stageBox.width,
        availHeight: stageBox.height,
        scale,
        fittedW,
        fittedH,
        leftPressed: pressed.leftPressed,
        rightPressed: pressed.rightPressed,
      },
      audio: {
        state: audioStatus.state,
        unlocked: audioStatus.unlocked,
        bgmPlaying: audioStatus.bgmPlaying,
        bgmTheme: audioStatus.bgmTheme,
        bgmIntensity: audioStatus.bgmIntensity,
        bgmEnabled: audioStatus.bgmEnabled,
        sfxEnabled: audioStatus.sfxEnabled,
        audioSessionType: audioStatus.audioSessionType,
      },
      pwa: {
        currentBuildId: updateState.currentBuildId,
        remoteBuildId: updateState.remoteBuildId,
        updatePath: updateState.updatePath,
        bannerVisible: updateState.bannerVisible,
      },
      physics,
    };
  }, [
    audioStatus,
    debugEnabled,
    fittedH,
    fittedW,
    isLandscapeBlocked,
    metrics,
    phase,
    scale,
    stageBox.height,
    stageBox.width,
    tableHeight,
    updateState,
  ]);

  const debugSnapshotFnRef = useRef(buildDebugSnapshot);
  debugSnapshotFnRef.current = buildDebugSnapshot;

  useEffect(() => {
    return installPinballDebugProbe(() => debugSnapshotFnRef.current(), {
      setTableHeight: (height) => setDebugHeightOverride(height),
      setCameraMode: (mode) => handleSelectCameraMode(mode),
      setPhase: (nextPhase) => {
        if (nextPhase === 'battle') {
          setQuickSandboxBattle(true);
        }
        setPhase(nextPhase);
      },
      startQuickBattle: () => {
        setQuickSandboxBattle(true);
        setManualPause(false);
        setGuideOpen(false);
        setPhase('battle');
      },
      completeRoomForDebug: (capturedIds) => {
        canvasHandleRef.current?.forceRoomClearForDebug(capturedIds);
      },
      grantRankEnergyForDebug: (amount) => {
        canvasHandleRef.current?.grantRankEnergyForDebug(amount);
      },
      triggerMultiballForDebug: () => {
        canvasHandleRef.current?.triggerMultiballForDebug();
      },
      setAutoFlipperBot: (enabled) => setAutoFlipperBot(enabled),
      setWireframe: (enabled) => setWireframe(enabled),
      setControlMode: (mode) => {
        setSave((prev) =>
          prev
            ? {
                ...prev,
                meta: { ...prev.meta, settings: { ...prev.meta.settings, controlMode: mode } },
              }
            : prev,
        );
      },
      setSeed: (nextSeed) => setSeed(nextSeed >>> 0),
      launchBall: () => canvasHandleRef.current?.launchBall(),
      resetBall: () => canvasHandleRef.current?.resetBall(),
      nudgeTable: () => canvasHandleRef.current?.nudgeTable() ?? false,
    });
  }, [handleSelectCameraMode]);

  const iconUrl = updateManager.resolveMediaUrl('assets/icons/icon-192.png');
  const displayHp = phase === 'battle' ? hud.hp : (save?.activeRun?.hp ?? 100);
  const displayMaxHp = phase === 'battle' ? hud.maxHp : (save?.activeRun?.maxHp ?? 100);
  const lowHp = displayHp <= 3 * HP_PER_HEART;

  const objectiveLabel = useMemo(() => {
    if (quickSandboxBattle) {
      return `W${hud.wave} · 🎯${hud.enemiesRemaining}`;
    }
    const waveNum = hud.waveIndex + 1;
    if (hud.waveIndex === hud.wavesPerTable - 1 && hud.bossHpRatio !== null) {
      const pct = Math.ceil(hud.bossHpRatio * 100);
      return `台${hud.tableNumber} · 👑${pct}%`;
    }
    return `台${hud.tableNumber} · 第${waveNum}/${hud.wavesPerTable}波`;
  }, [
    hud.bossHpRatio,
    hud.enemiesRemaining,
    hud.tableNumber,
    hud.wave,
    hud.waveIndex,
    hud.wavesPerTable,
    quickSandboxBattle,
  ]);

  return (
    <div className="app-shell">
      <div
        className="ios-status-edge-sentinel"
        data-testid="ios-status-edge-sentinel"
        aria-hidden="true"
      />
      <div ref={safeProbeRef} className="safe-area-probe" aria-hidden="true" />

      {/* Solid Opaque Sticky Top Bar */}
      <header className="top-bar-solid shrink-0 border-b border-white/10">
        <div
          className={`flex h-[46px] items-center justify-between gap-1 ${
            phase === 'battle'
              ? 'mx-auto w-full max-w-[520px] px-1.5'
              : 'mx-auto w-full max-w-[460px] px-2'
          }`}
        >
          {phase === 'battle' ? (
            <div className="flex min-w-0 flex-1 items-center gap-1">
              {/* Zero-collision discrete HeartBar pill + low-HP pulse + damage shake */}
              <div
                data-testid="battle-hp-badge"
                className={`flex shrink-0 items-center rounded-xl border px-1 py-1 ${
                  hpShaking
                    ? 'animate-hp-shake border-[#ff5454] bg-[#ff5454]/35'
                    : lowHp
                      ? 'animate-pulse border-[#ff5c77] bg-[#ff5c77]/25'
                      : 'border-[#ff5c77]/45 bg-[#3b2747]'
                }`}
              >
                <HeartBar hp={displayHp} maxHp={displayMaxHp} compact shaking={hpShaking} />
              </div>

              {/* Stage Objective Pill (🎯 / 👑) — prioritized never to truncate on 375px during Multiball */}
              <span
                data-testid="battle-objective-pill"
                className="flex-1 whitespace-nowrap rounded-full border border-[#ffbe55]/45 bg-[#3b2747] px-1.5 py-0.5 text-center text-[10px] font-extrabold tracking-tight text-[#ffbe55]"
              >
                {objectiveLabel}
              </span>

              {/* Compact Rank ★ & Multiball ×2 pill */}
              <span
                data-testid="battle-rank-pill"
                className={`shrink-0 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-extrabold tracking-tight ${
                  hud.rankLevel >= 5
                    ? 'border-[#ffbe55] bg-[#ffbe55] text-[#23152a]'
                    : 'border-[#ffbe55]/40 bg-[#3b2747] text-[#ffbe55]'
                }`}
              >
                ★{hud.rankLevel >= 5 ? 'MAX' : `Lv.${hud.rankLevel}`}
                {hud.ballCount >= 2 ? ' ×2' : ''}
              </span>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={iconUrl}
                alt={zhCN.app.name}
                className="h-6 w-6 shrink-0 rounded-lg border border-[#ffbe55]/70 object-cover"
              />
              <div className="flex min-w-0 items-center gap-1.5">
                <h1 className="truncate text-sm font-extrabold tracking-wide text-[#fff8ec]">
                  {zhCN.app.name}
                </h1>
                {(phase === 'map' || phase === 'reward') && (
                  <div className="flex shrink-0 items-center gap-1 text-[11px] font-extrabold">
                    <span className="rounded-full bg-[#ff5c77]/25 px-2 py-0.5 text-[#ffd4dc]">
                      ❤️ {formatHeartsValue(displayHp)}/{formatHeartsValue(displayMaxHp)}
                    </span>
                    <span className="rounded-full bg-[#ffbe55]/20 px-2 py-0.5 text-[#ffbe55]">
                      ⭐ {save?.meta.starCoins ?? 0}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-1">
            {phase === 'battle' ? (
              <>
                <button
                  type="button"
                  data-testid="battle-guide-btn"
                  aria-label="战斗规则图例"
                  onClick={() => {
                    setGuideFirstVisit(false);
                    setGuideOpen(true);
                  }}
                  className="sticker-btn flex h-[34px] w-[30px] items-center justify-center bg-[#3b2747] text-xs font-extrabold text-[#ffbe55]"
                >
                  ?
                </button>
                <button
                  type="button"
                  data-testid="battle-pause-btn"
                  aria-label="暂停游戏"
                  onClick={() => setManualPause(true)}
                  className="sticker-btn flex h-[34px] w-[30px] items-center justify-center bg-[#3b2747] text-xs font-extrabold text-[#fff8ec]"
                >
                  ⏸
                </button>
              </>
            ) : phase === 'm0-checklist' ? (
              <button
                type="button"
                onClick={() => setPhase(save?.meta.starterPicked ? 'home' : 'starter')}
                className="sticker-btn min-h-[34px] bg-[#3b2747] px-2.5 py-1 text-xs font-extrabold text-[#fff8ec]"
              >
                {zhCN.m1.tabPlay}
              </button>
            ) : phase !== 'home' ? (
              <button
                type="button"
                data-testid="header-settings-btn"
                aria-label={zhCN.m4.settingsTitle}
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.playFlipperClick();
                  setSettingsOpen(true);
                }}
                className="sticker-btn min-h-[34px] bg-[#3b2747] px-2.5 py-1 text-xs font-extrabold text-[#fff8ec]"
              >
                ⚙️ {zhCN.m4.settingsButton}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => audioEngine.toggleMuted()}
              aria-label={audioStatus.muted ? '取消静音' : '静音'}
              className={`sticker-btn flex h-[34px] w-[34px] items-center justify-center text-xs font-extrabold ${
                audioStatus.muted ? 'bg-[#2d1f36] text-[#f7ebd4]/60' : 'bg-[#3b2747] text-[#ffbe55]'
              }`}
            >
              {audioStatus.muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        style={{ paddingBottom: phase === 'battle' ? '0px' : 'var(--safe-bottom)' }}
      >
        {phase === 'boot' && (
          <div className="flex flex-1 items-center justify-center text-xs font-bold text-[#f7ebd4]/80">
            加载地牢存档中…
          </div>
        )}

        {saveWriteError && phase !== 'boot' && (
          <div
            role="alert"
            data-testid="save-write-error-banner"
            className="mx-auto mt-1.5 flex w-[calc(100%-24px)] max-w-[460px] shrink-0 items-center justify-between gap-2 rounded-xl border border-[#ff7b6b] bg-[#3a1f2d] px-2.5 py-1.5 text-[11px] font-bold text-[#ffe6e2]"
          >
            <span>⚠️ 存档写入失败（可能是隐私模式或存储空间不足），进度暂仅保留在内存</span>
            <button
              type="button"
              aria-label="关闭存档写入提示"
              onClick={() => setSaveWriteError(false)}
              className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[#fff8ec]"
            >
              ✕
            </button>
          </div>
        )}

        {saveLoadIssue && (phase === 'starter' || phase === 'home') && (
          <SaveRecoveryBanner issue={saveLoadIssue} onDismiss={() => setSaveLoadIssue(null)} />
        )}

        {phase === 'starter' && <StarterPickerView onSelectStarter={handleSelectStarter} />}

        {phase === 'home' && save && (
          <HomeView
            save={save}
            standalone={metrics.standalone}
            onContinueRun={handleContinueRun}
            onStartNewRun={handleStartNewRun}
            onUpdateSquad={handleUpdateSquad}
            onOpenPokedex={() => setActiveMetaModal('pokedex')}
            onOpenSquad={() => setActiveMetaModal('squad')}
            onOpenCamp={() => setActiveMetaModal('camp')}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {phase === 'map' && save?.activeRun && (
          <Suspense fallback={null}>
            <ExpeditionView
              run={save.activeRun}
              onEnterActiveTable={handleEnterActiveTable}
              onReturnHome={() => setPhase('home')}
            />
          </Suspense>
        )}

        {phase === 'reward' && save?.activeRun?.pendingStageRest && (
          <Suspense fallback={null}>
            <RewardModal
              reward={save.activeRun.pendingStageRest}
              run={save.activeRun}
              onRerollRelics={handleRerollRelics}
              onClaim={handleClaimStageRest}
            />
          </Suspense>
        )}

        {phase === 'result' && runSummary && (
          <Suspense fallback={null}>
            <RunResultView
              summary={runSummary}
              onReturnHome={() => {
                setRunSummary(null);
                setPhase('home');
              }}
            />
          </Suspense>
        )}

        {phase === 'battle' && (
          <div
            ref={battleSurfaceRef}
            data-testid="battle-touch-surface"
            className="touch-canvas relative flex min-h-0 flex-1 flex-col overflow-hidden"
            onPointerDown={(e) => canvasHandleRef.current?.handleSurfacePointerDown(e)}
            onPointerMove={(e) => canvasHandleRef.current?.handleSurfacePointerMove(e)}
            onPointerUp={(e) => canvasHandleRef.current?.handleSurfacePointerUpOrCancel(e)}
            onPointerCancel={(e) => canvasHandleRef.current?.handleSurfacePointerUpOrCancel(e)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center text-sm font-extrabold text-[#fff8ec]">
                  {zhCN.app.loadingBattle}
                </div>
              }
            >
              <PinballCanvas
                ref={canvasHandleRef}
                tableHeight={tableHeight}
                cameraMode={cameraMode}
                showPerfOverlay={showPerfOverlay}
                enableBeginnerToasts={!quickSandboxBattle && (save?.meta.totalRuns ?? 1) <= 2}
                seed={roomSeed}
                roomKey={roomKey}
                roomLabel={
                  !quickSandboxBattle && save?.activeRun
                    ? `台${hud.tableNumber}·第${hud.waveIndex + 1}/${hud.wavesPerTable}波`
                    : undefined
                }
                battleConfig={battleConfig}
                controlMode={controlMode}
                autoFlipperBot={autoFlipperBot}
                wireframe={wireframe}
                debugEnabled={debugEnabled}
                paused={isPaused}
                stageBox={stageBox}
                onStageBoxChange={setStageBox}
                onHudUpdate={setHud}
                onPerfUpdate={setPerfMetrics}
                onRoomFinished={handleRoomFinished}
                onSelectTableHeight={(h) => setDebugHeightOverride(h)}
                onToggleAutoFlipperBot={setAutoFlipperBot}
                onToggleWireframe={setWireframe}
                onRerollSeed={handleRerollSeed}
              />
            </Suspense>

            {/* Symmetrical Battle Bottom Bar: Far-Left Nudge | Center Leader Ult (+ Support Badges) | Far-Right Mode */}
            <footer
              data-testid="battle-bottom-bar"
              className="bottom-bar-solid touch-canvas shrink-0 border-t border-white/10"
            >
              {(() => {
                const leaderUlt = hud.leaderUltimate;
                const leaderPct = leaderUlt
                  ? leaderUlt.energyFull
                    ? 100
                    : Math.min(100, Math.round((leaderUlt.energy / leaderUlt.maxEnergy) * 100))
                  : 0;
                const leaderCdSec = Math.ceil(hud.ultCooldown);
                const leaderOnCooldown = Boolean(leaderUlt && hud.ultCooldown > 0.05);
                const leaderFullOnCooldown = Boolean(leaderUlt?.energyFull && leaderOnCooldown);
                const leaderCastable = Boolean(leaderUlt?.ready && leaderUlt.hasValidTarget);
                const leaderStandby = Boolean(leaderUlt?.ready && !leaderUlt.hasValidTarget);
                const leftSupport = hud.supports[0] ?? null;
                const rightSupport = hud.supports[1] ?? null;
                return (
                  <div className="mx-auto grid h-[64px] w-full max-w-[520px] grid-cols-[1fr_auto_1fr] items-center gap-1 px-2">
                    {/* Left Wing: Far-left Nudge button + inner pass-through Left Support badge */}
                    <div className="flex min-w-0 items-center justify-between gap-1">
                      <div data-no-flipper="true" className="flex shrink-0">
                        <button
                          type="button"
                          data-testid="nudge-table-btn"
                          aria-label={zhCN.m1.nudgeTable}
                          disabled={hud.atPlungerRest || hud.nudgeCooldown > 0.05}
                          onClick={() => {
                            void audioEngine.unlock();
                            canvasHandleRef.current?.nudgeTable();
                          }}
                          className={`flex h-[46px] w-[46px] flex-col items-center justify-center rounded-xl border text-[10px] leading-tight font-extrabold transition-colors ${
                            !hud.atPlungerRest && hud.nudgeCooldown <= 0.05
                              ? 'border-[#ffbe55]/70 bg-[#ffbe55]/20 text-[#ffbe55] active:scale-95'
                              : 'border-white/15 bg-[#2d1f36] text-[#f7ebd4]/50'
                          }`}
                        >
                          <span className="text-sm leading-none">🫨</span>
                          <span className="mt-0.5">
                            {hud.nudgeCooldown > 0.05
                              ? `${Math.ceil(hud.nudgeCooldown)}s`
                              : zhCN.m1.nudgeTable}
                          </span>
                        </button>
                      </div>

                      <div className="pointer-events-none flex min-w-0 flex-1 items-center justify-end">
                        {leftSupport && (
                          <div
                            data-testid="support-badge-1"
                            data-proc-active={leftSupport.procActive ? 'true' : 'false'}
                            className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-0.5 transition-all duration-150 ${
                              leftSupport.procActive
                                ? 'border-[#ffbe55] bg-[#ffbe55]/30 text-[#fff8ec] ring-1 ring-[#ffbe55]'
                                : 'border-white/15 bg-[#2f1e3a]/85 text-[#f7ebd4]/90'
                            }`}
                          >
                            <CreatureBadge creatureId={leftSupport.creatureId} size={22} />
                            <span className="mt-0.5 whitespace-nowrap text-[10px] font-extrabold leading-none">
                              {leftSupport.shortLabel}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Strictly Centered Leader Ultimate Hero Button */}
                    <div data-no-flipper="true" className="relative flex shrink-0 justify-center">
                      {leaderUlt && (
                        <>
                          {leaderCastable && (
                            <span
                              aria-hidden="true"
                              className="ult-ready-ring pointer-events-none absolute -inset-1 rounded-[18px] border-2 border-[#ffe58f]"
                            />
                          )}
                          <button
                            type="button"
                            data-testid="leader-ult-btn"
                            data-ready={leaderUlt.ready ? 'true' : 'false'}
                            data-castable={leaderCastable ? 'true' : 'false'}
                            data-cooldown={leaderOnCooldown ? String(leaderCdSec) : '0'}
                            disabled={!leaderUlt.ready}
                            onClick={() => {
                              void audioEngine.unlock();
                              canvasHandleRef.current?.triggerSkill();
                            }}
                            className={`sticker-btn relative flex h-[54px] w-[132px] items-center gap-1.5 overflow-hidden px-2 text-left transition-transform ${
                              leaderCastable
                                ? 'ult-ready-btn text-[#23152a] ring-2 ring-[#fff8ec]'
                                : leaderStandby
                                  ? 'border-[#ffbe55]/45 bg-[#4c382c] text-[#f7ebd4]/85 opacity-85'
                                  : 'bg-[#3b2747] text-[#fff8ec]/95'
                            }`}
                          >
                            {leaderCastable && (
                              <span
                                aria-hidden="true"
                                className="ult-ready-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2"
                              />
                            )}
                            <CreatureBadge creatureId={leaderUlt.creatureId} size={32} />
                            <div className="relative z-10 min-w-0 flex-1">
                              <div
                                className={`flex items-center gap-0.5 truncate leading-tight ${
                                  leaderCastable
                                    ? 'text-[11px] font-black tracking-tight'
                                    : leaderStandby
                                      ? 'text-[10px] font-bold text-[#ffcf7d]/90'
                                      : 'text-[10px] font-extrabold'
                                }`}
                              >
                                <span
                                  className={leaderCastable ? 'inline-block animate-bounce' : ''}
                                >
                                  {leaderUlt.ready ? '⚡' : '👑'}
                                </span>
                                <span className="truncate">
                                  {leaderCastable
                                    ? '释放必杀!'
                                    : leaderStandby
                                      ? '本层无目标'
                                      : leaderUlt.skillName}
                                </span>
                              </div>
                              <div
                                className={`mt-1 h-2 w-full overflow-hidden rounded-full ${
                                  leaderCastable
                                    ? 'bg-[#5c3008]/35 ring-1 ring-[#5c3008]/45'
                                    : leaderStandby
                                      ? 'bg-black/40 ring-1 ring-[#ffbe55]/30'
                                      : 'bg-black/45'
                                }`}
                              >
                                <div
                                  data-testid="leader-ult-bar-fill"
                                  className={`h-full rounded-full transition-all duration-100 ${
                                    leaderCastable
                                      ? 'ult-ready-bar-fill'
                                      : leaderStandby
                                        ? 'bg-[#ffbe55]/75'
                                        : ''
                                  }`}
                                  style={{
                                    width: `${leaderPct}%`,
                                    backgroundColor: leaderUlt.ready ? undefined : leaderUlt.color,
                                  }}
                                />
                              </div>
                              <div className="mt-0.5 flex items-center justify-between text-[10px] font-bold">
                                <span className="truncate opacity-85">
                                  Lv.{leaderUlt.skillLevel}
                                </span>
                                {leaderCastable ? (
                                  <span className="rounded bg-[#23152a] px-1 py-px text-[9px] font-black leading-none text-[#ffe58f]">
                                    100%
                                  </span>
                                ) : leaderStandby ? (
                                  <span className="text-[#ffcf7d]/85">100%</span>
                                ) : leaderOnCooldown ? (
                                  <span className="text-[#ffcf7d]/80">{leaderCdSec}s</span>
                                ) : (
                                  <span className="opacity-85">{leaderPct}%</span>
                                )}
                              </div>
                            </div>
                            {leaderFullOnCooldown && (
                              <div
                                data-testid="leader-ult-cooldown-mask"
                                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#1b1024]/70"
                              >
                                <span className="rounded-md border border-white/20 bg-[#2a1a38]/90 px-2 py-0.5 text-xs font-black tracking-wide text-[#ffdf91]">
                                  {leaderCdSec}s
                                </span>
                              </div>
                            )}
                          </button>
                        </>
                      )}
                    </div>

                    {/* Right Wing: pass-through Right Support badge + unobstructed right-flipper touch zone */}
                    <div className="pointer-events-none flex min-w-0 items-center justify-start">
                      {rightSupport && (
                        <div
                          data-testid="support-badge-2"
                          data-proc-active={rightSupport.procActive ? 'true' : 'false'}
                          className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-0.5 transition-all duration-150 ${
                            rightSupport.procActive
                              ? 'border-[#ffbe55] bg-[#ffbe55]/30 text-[#fff8ec] ring-1 ring-[#ffbe55]'
                              : 'border-white/15 bg-[#2f1e3a]/85 text-[#f7ebd4]/90'
                          }`}
                        >
                          <CreatureBadge creatureId={rightSupport.creatureId} size={22} />
                          <span className="mt-0.5 whitespace-nowrap text-[10px] font-extrabold leading-none">
                            {rightSupport.shortLabel}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </footer>
          </div>
        )}

        {phase === 'm0-checklist' && (
          <Suspense fallback={null}>
            <M0ChecklistView
              metrics={metrics}
              audioStatus={audioStatus}
              updateState={updateState}
            />
          </Suspense>
        )}

        {/* UpdateBanner strictly outside active battle */}
        {phase !== 'battle' && (
          <UpdateBanner state={updateState} onApply={() => void updateManager.applyUpdate()} />
        )}

        {/* Non-blocking 3.5s stage rest outcome banner (safe-area aware) */}
        {restOutcomeToast && (
          <div
            data-testid="rest-outcome-toast"
            className="pointer-events-none fixed top-[calc(var(--safe-top)+52px)] left-1/2 z-[45] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-2xl border-2 border-[#ffbe55] bg-[#2a1935]/95 px-3.5 py-2 text-xs font-extrabold text-[#fff8ec] shadow-lg"
          >
            {restOutcomeToast.hatchedCreatureId && (
              <CreatureBadge creatureId={restOutcomeToast.hatchedCreatureId} size={22} />
            )}
            <span>{restOutcomeToast.summary}</span>
          </div>
        )}
      </main>

      {guideOpen && phase === 'battle' && (
        <Suspense fallback={null}>
          <BattleGuideModal
            visible={true}
            isFirstVisit={guideFirstVisit}
            tableNumber={battleConfig?.tableNumber ?? 1}
            onClose={handleCloseGuide}
          />
        </Suspense>
      )}

      {phase === 'home' && save && activeMetaModal !== null && (
        <Suspense fallback={null}>
          {activeMetaModal === 'pokedex' && (
            <PokedexModal
              save={save}
              onEvolve={handleEvolveCreature}
              onStarUp={handleStarUpCreature}
              onClose={() => setActiveMetaModal(null)}
            />
          )}
          {activeMetaModal === 'squad' && (
            <SquadModal
              save={save}
              onUpdateSquad={handleUpdateSquad}
              onClose={() => setActiveMetaModal(null)}
            />
          )}
          {activeMetaModal === 'camp' && (
            <CampModal
              save={save}
              onUpgradeCamp={handleUpgradeCamp}
              onClose={() => setActiveMetaModal(null)}
            />
          )}
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            save={save}
            audioStatus={audioStatus}
            updateState={updateState}
            controlMode={controlMode}
            cameraMode={cameraMode}
            showPerfOverlay={showPerfOverlay}
            onToggleControlMode={handleToggleControlMode}
            onSelectCameraMode={handleSelectCameraMode}
            onTogglePerfOverlay={handleTogglePerfOverlay}
            onImportSave={handleImportSave}
            onResetSave={handleResetSave}
            onOpenChecklist={() => setPhase('m0-checklist')}
            onClose={() => {
              audioEngine.stopPreviewBgm();
              setSettingsOpen(false);
            }}
          />
        </Suspense>
      )}

      {manualPause && !guideOpen && phase === 'battle' && (
        <Suspense fallback={null}>
          <PauseModal
            visible={true}
            debugEnabled={debugEnabled}
            muted={audioStatus.muted}
            bgmEnabled={audioStatus.bgmEnabled}
            controlMode={controlMode}
            cameraMode={cameraMode}
            showPerfOverlay={showPerfOverlay}
            perfSummary={{
              frameWorkP95Ms: perfMetrics.frameWorkP95Ms,
              frameDeltaP95Ms: perfMetrics.frameDeltaP95Ms,
              substeps: hud.substeps,
              breezeNudgeCount: hud.breezeCount,
              cameraY: hud.cameraY,
              activeDeck: hud.activeDeck,
              viewportHeight: hud.viewportHeight,
              ballCount: hud.ballCount,
              buildId: updateState.currentBuildId,
            }}
            onResume={() => {
              void audioEngine.unlock('pause-resume');
              setManualPause(false);
            }}
            onToggleMute={() => audioEngine.toggleMuted()}
            onToggleBgm={() => audioEngine.setBgmEnabled(!audioStatus.bgmEnabled)}
            onToggleControlMode={handleToggleControlMode}
            onSelectCameraMode={handleSelectCameraMode}
            onTogglePerfOverlay={handleTogglePerfOverlay}
            onAbandonRun={handleAbandonRun}
          />
        </Suspense>
      )}

      <LandscapeGuard visible={isLandscapeBlocked} />
    </div>
  );
}

export default App;
