import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LandscapeGuard } from './components/LandscapeGuard';
import type {
  PerfSnapshot,
  PinballCanvasHandle,
  RoomFinishedOutcome,
  WaveCheckpointEvent,
} from './components/PinballCanvas';
import type { RunSummaryInfo } from './components/RunResultView';
import { ShellIcon } from './components/ShellIcon';
import { UpdateBanner } from './components/UpdateBanner';
import {
  formatHeartsValue,
  getSecretBossHalfHpFloor,
  HP_PER_HEART,
  roundToHalfHeart,
  type TableNumber,
  type TableStageNumber,
} from './data/biomes';
import { type CampUpgradeId, getCampCaptureBonus, getCampWaxMultiplier } from './data/campUpgrades';
import { STARTER_IDS, type StarterId } from './data/creatures';
import { type CameraMode, DECK_SPLIT_Y, resolveViewportHeight } from './engine/cameraConfig';
import { computeAspectFit, type StageBox, TABLE_WIDTH } from './engine/stageFit';
import type { ControlMode, RoomBattleConfig, RoomHudSnapshot } from './engine/tableSimulation';
import {
  installPinballDebugProbe,
  isDebugQueryEnabled,
  isLocalDebugEnabled,
  type PinballDebugSnapshot,
  type PinballPhase,
  setLocalDebugEnabled,
  type TableHeightOption,
} from './game/debugProbe';
import { deriveStageSeed, getNextPlayableTable } from './game/expeditionPlan';
import {
  type CampSupplyAction,
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  enterSecretFinalTable,
  evolveCreature,
  finishRunAsDefeatOrAbandon,
  flushUnbankedTableCoins,
  markHintSeen,
  markTutorialSeen,
  recordMidBattleCapture,
  recordMidBattleHpSync,
  recordWaveCheckpoint,
  rerollStageRelics,
  resolveStageCleared,
  startNewRun,
  starUpCreature,
  swapActiveRunLeader,
  updateMetaSquad,
  upgradeCampFacility,
} from './game/progression';
import { type SaveLoadIssue, saveManager } from './game/saveManager';
import type { SaveData } from './game/saveMigrations';
import { type UpdateState, updateManager } from './game/updateManager';
import { useViewportMetrics } from './hooks/useViewportMetrics';
import { zhCN } from './locales/zh-CN';
import { type AudioStatus, audioEngine, type BgmIntensity } from './platform/audio';

const HomeView = lazy(() => import('./components/HomeView').then((m) => ({ default: m.HomeView })));
const HeartBar = lazy(() => import('./components/HeartBar').then((m) => ({ default: m.HeartBar })));
const CreatureBadge = lazy(() =>
  import('./components/CreatureBadge').then((m) => ({ default: m.CreatureBadge })),
);
const BattleStageView = lazy(() =>
  import('./components/BattleStageView').then((m) => ({ default: m.BattleStageView })),
);
const SaveRecoveryBanner = lazy(() =>
  import('./components/SaveRecoveryBanner').then((m) => ({ default: m.SaveRecoveryBanner })),
);
const StarterPickerView = lazy(() =>
  import('./components/StarterPickerView').then((m) => ({ default: m.StarterPickerView })),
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
  upperBallCount: 0,
  lowerBallCount: 1,
  upperBallistaCaptured: false,
  upperEnemyChargingDanger: false,
  cameraManualOverrideDeck: null,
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
  vaultLockedCount: 0,
  vaultGateOpen: false,
  vaultMultiballActive: false,
  vaultBallSaverTimer: 0,
  masterBadgesLit: 0,
  wizardModeActive: false,
  wizardModeTimer: 0,
  wizardSaverTimer: 0,
  wizardCompletions: 0,
  lowerLaunchDiverterActive: false,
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
  const [quickSandboxTable, setQuickSandboxTable] = useState<TableNumber>(1);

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
  const activeUnpausedBattleRef = useRef(false);
  const { safeProbeRef, metrics, isLandscapeBlocked } = useViewportMetrics();
  const [localDebugMode, setLocalDebugMode] = useState<boolean>(() => isLocalDebugEnabled());
  const debugQueryEnabled = isDebugQueryEnabled();
  const debugEnabled = debugQueryEnabled || localDebugMode;
  const tableHeight = resolveViewportHeight(
    cameraMode,
    stageBox.height,
    debugHeightOverride,
  ) as TableHeightOption;

  const controlMode: ControlMode = save?.meta.settings.controlMode ?? 'dual';

  const [saveWriteError, setSaveWriteError] = useState(false);
  const [battleEntryStage, setBattleEntryStage] = useState<TableStageNumber>(1);
  const saveRef = useRef<SaveData | null>(null);
  saveRef.current = save;

  const commitSave = useCallback((next: SaveData) => {
    saveRef.current = next;
    setSave(next);
    void saveManager.save(next).then((ok) => {
      setSaveWriteError(!ok);
    });
  }, []);

  const updateSave = useCallback(
    (updater: (current: SaveData) => SaveData): SaveData | null => {
      const current = saveRef.current;
      if (!current) return null;
      const next = updater(current);
      if (next !== current) {
        commitSave(next);
      }
      return next;
    },
    [commitSave],
  );

  // Boot: asynchronously load v2 save with corrupt/incompatible auto-backup detection
  useEffect(() => {
    let active = true;
    void saveManager.loadWithStatus().then(({ save: loaded, issue }) => {
      if (!active) return;
      setSaveLoadIssue(issue);
      if (!loaded?.meta.starterPicked) {
        saveRef.current = null;
        setSave(null);
        setPhase('starter');
        return;
      }
      saveRef.current = loaded;
      setSave(loaded);
      if (loaded.activeRun?.awaitingSecretBossChoice) {
        setRunSummary({
          victory: true,
          tableNumber: loaded.activeRun.tableNumber,
          stagesCleared: loaded.activeRun.stagesCleared,
          coinsEarned: loaded.activeRun.coinsEarned,
          capturedIds: loaded.activeRun.capturedInRun,
          bossBabiesUnlocked: loaded.activeRun.bossBabiesUnlockedInRun ?? [],
        });
        setPhase('result');
      } else if (loaded.activeRun?.pendingStageRest) {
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
      if (hidden) {
        audioEngine.stopRampRoll(true);
        if (activeUnpausedBattleRef.current) {
          setManualPause(true);
        }
      }
    };
    const onPageHide = () => {
      audioEngine.stopRampRoll(true);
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
    if (quickSandboxBattle) {
      if (quickSandboxTable === 1) return undefined;
      return {
        mode: quickSandboxTable === 5 ? 'dungeon' : 'sandbox',
        tableNumber: quickSandboxTable,
        stage: quickSandboxTable === 5 ? 3 : 1,
        squadIds: save?.meta.unlockedCreatures.slice(0, 3) ?? ['slime_drop'],
        unlockedCreatureIds: save?.meta.unlockedCreatures ?? ['slime_drop'],
      };
    }
    if (!save?.activeRun) {
      return undefined;
    }
    const run = save.activeRun;
    const tableVariantBase = run.runSeed + 31;
    const variantIndex = run.stage === 1 ? tableVariantBase : tableVariantBase + run.stage * 31;
    return {
      mode: 'dungeon',
      tableNumber: run.tableNumber,
      stage: run.stage,
      variantIndex,
      tableVariantBase,
      initialWaveCoinsEarned: run.tableWaveCoins ?? 0,
      initialChestBonusCoins: run.tableChestCoins ?? 0,
      initialWavesCleared: run.tableWavesClearedCount ?? Math.max(0, run.stage - 1),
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
  }, [quickSandboxBattle, quickSandboxTable, save]);

  const activeRunSeed = save?.activeRun?.runSeed ?? null;
  const activeRunTable = save?.activeRun?.tableNumber ?? null;

  const roomKey = useMemo(() => {
    if (quickSandboxBattle) return `sandbox-t${quickSandboxTable}-${seed}`;
    if (activeRunSeed === null || activeRunTable === null) return 'idle';
    return `${activeRunSeed}-t${activeRunTable}-entry${battleEntryStage}`;
  }, [
    activeRunSeed,
    activeRunTable,
    battleEntryStage,
    quickSandboxBattle,
    quickSandboxTable,
    seed,
  ]);

  const roomSeed = useMemo(() => {
    if (quickSandboxBattle || activeRunSeed === null || activeRunTable === null) return seed;
    return deriveStageSeed(activeRunSeed, activeRunTable, battleEntryStage, 'encounter');
  }, [activeRunSeed, activeRunTable, battleEntryStage, quickSandboxBattle, seed]);

  const isPaused =
    isLandscapeBlocked ||
    documentHidden ||
    manualPause ||
    guideOpen ||
    settingsOpen ||
    phase !== 'battle';
  activeUnpausedBattleRef.current =
    phase === 'battle' && !manualPause && !guideOpen && !settingsOpen && !isLandscapeBlocked;

  const { scale, fittedW, fittedH } = computeAspectFit(stageBox, tableHeight);

  const activeBattleTable: TableNumber = battleConfig?.tableNumber ?? 1;
  const isBossPhase =
    phase === 'battle' &&
    (hud.waveIndex === 2 ||
      (hud.bossHpRatio !== null && hud.bossHpRatio > 0) ||
      ((battleConfig?.stage === 3 || hud.stage === 3) && hud.bossHpRatio === null));
  const isMultiballBgm = hud.ballCount > 1 || hud.vaultMultiballActive || hud.wizardModeActive;
  const activeBattleIntensity: BgmIntensity =
    phase !== 'battle'
      ? 'normal'
      : isBossPhase && isMultiballBgm
        ? 'boss_multiball'
        : isMultiballBgm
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

    if (!battlePlaying) {
      audioEngine.stopRampRoll();
    }
    audioEngine.setBgmDucked(phase === 'battle' && (manualPause || guideOpen));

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
  }, [
    activeBattleIntensity,
    activeBattleTable,
    guideOpen,
    isPaused,
    manualPause,
    phase,
    settingsOpen,
  ]);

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
    audioEngine.stopRampRoll(true);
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
    } else if (imported.activeRun?.awaitingSecretBossChoice) {
      setRunSummary({
        victory: true,
        tableNumber: imported.activeRun.tableNumber,
        stagesCleared: imported.activeRun.stagesCleared,
        coinsEarned: imported.activeRun.coinsEarned,
        capturedIds: imported.activeRun.capturedInRun,
        bossBabiesUnlocked: imported.activeRun.bossBabiesUnlockedInRun ?? [],
      });
      setPhase('result');
    } else if (imported.activeRun?.pendingStageRest) {
      setPhase('reward');
    } else {
      setPhase('home');
    }
  }, []);

  const handleResetSave = useCallback(() => {
    audioEngine.stopRampRoll(true);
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
    if (save.activeRun.awaitingSecretBossChoice) {
      setRunSummary({
        victory: true,
        tableNumber: save.activeRun.tableNumber,
        stagesCleared: save.activeRun.stagesCleared,
        coinsEarned: save.activeRun.coinsEarned,
        capturedIds: save.activeRun.capturedInRun,
        bossBabiesUnlocked: save.activeRun.bossBabiesUnlockedInRun ?? [],
      });
      setPhase('result');
    } else if (save.activeRun.pendingStageRest) {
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

  const handleSwapRunLeader = useCallback(
    (slotIndex: number) => {
      if (!save) return;
      commitSave(swapActiveRunLeader(save, slotIndex));
    },
    [commitSave, save],
  );

  const handleEnterActiveTable = useCallback(() => {
    const current = saveRef.current;
    if (!current?.activeRun) return;
    setQuickSandboxBattle(false);
    setManualPause(false);
    setBattleEntryStage(current.activeRun.stage);
    lastDamageSeqRef.current = 0;
    if (!current.meta.tutorialSeen) {
      setGuideFirstVisit(true);
      setGuideOpen(true);
    }
    setPhase('battle');
  }, []);

  const handleCloseGuide = useCallback(() => {
    setGuideOpen(false);
    setGuideFirstVisit(false);
    updateSave((cur) => (cur.meta.tutorialSeen ? cur : markTutorialSeen(cur)));
  }, [updateSave]);

  const handleHintSeen = useCallback(
    (hintKey: string) => {
      updateSave((cur) => markHintSeen(cur, hintKey));
    },
    [updateSave],
  );

  const handleCreatureCaptured = useCallback(
    (creatureId: string) => {
      updateSave((cur) => recordMidBattleCapture(cur, creatureId));
    },
    [updateSave],
  );

  const handleWaveCheckpoint = useCallback(
    (checkpoint: WaveCheckpointEvent) => {
      updateSave((cur) => recordWaveCheckpoint(cur, checkpoint));
    },
    [updateSave],
  );

  const handleHpDropped = useCallback(
    (hp: number, chestBonusCoins: number) => {
      updateSave((cur) => recordMidBattleHpSync(cur, hp, chestBonusCoins));
    },
    [updateSave],
  );

  const handleRoomFinished = useCallback(
    (outcome: RoomFinishedOutcome) => {
      const current = saveRef.current;
      if (!current?.activeRun) return;
      const run = current.activeRun;
      if (outcome.status === 'victory') {
        audioEngine.playStinger('victory', run.tableNumber);
        const next = resolveStageCleared(current, {
          endingHp: outcome.hp,
          capturedIds: outcome.capturedIds,
          chestBonusCoins: outcome.chestBonusCoins,
          waveCoinsEarned: outcome.waveCoinsEarned,
          sustainOverflowCoins: outcome.sustainOverflowCoins,
          clearedStage: outcome.stage,
          wavesCleared: outcome.wavesCleared,
          rankLevel: outcome.rankLevel,
          rankEnergy: outcome.rankEnergy,
          activeBallCount: outcome.activeBallCount,
        });
        const nextRun = next.activeRun;
        const isSecretVictory = run.tableNumber === 5;
        const isTable4SecretChoice = Boolean(nextRun?.awaitingSecretBossChoice);
        const isFinalTableClear =
          Boolean(nextRun?.pendingStageRest?.isTableBoss) &&
          getNextPlayableTable(run.tableNumber) === null;
        if (isTable4SecretChoice && nextRun) {
          // Table 4 cleared: persist 4-table victory rewards immediately and present optional Table 5 choice
          commitSave(next);
          setRunSummary({
            victory: true,
            tableNumber: run.tableNumber,
            stagesCleared: nextRun.stagesCleared,
            coinsEarned: nextRun.coinsEarned,
            capturedIds: nextRun.capturedInRun,
            bossBabiesUnlocked: nextRun.bossBabiesUnlockedInRun ?? [],
          });
          setPhase('result');
        } else if (isFinalTableClear && nextRun) {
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
            trueClear: isSecretVictory,
          });
          setPhase('result');
        } else {
          commitSave(next);
          setPhase('reward');
        }
      } else {
        audioEngine.playStinger('defeat', run.tableNumber);
        const flushed = flushUnbankedTableCoins(
          current,
          outcome.waveCoinsEarned,
          outcome.chestBonusCoins,
        );
        const finalRun = flushed.activeRun ?? run;
        const standardClearedFallback =
          finalRun.tableNumber === 5 || finalRun.clearedTables.includes(4);
        setRunSummary({
          victory: false,
          tableNumber: finalRun.tableNumber,
          stagesCleared: finalRun.stagesCleared,
          coinsEarned: finalRun.coinsEarned,
          capturedIds: finalRun.capturedInRun,
          bossBabiesUnlocked: finalRun.bossBabiesUnlockedInRun ?? [],
          standardClearedFallback,
        });
        commitSave(finishRunAsDefeatOrAbandon(flushed));
        setPhase('result');
      }
    },
    [commitSave],
  );

  const handleFinishStandardVictory = useCallback(() => {
    const current = saveRef.current;
    if (!current?.activeRun) {
      setRunSummary(null);
      setPhase('home');
      return;
    }
    const { save: finishedSave } = completeStageRestAndAdvance(current, {
      chosenRelicId: null,
      campAction: null,
    });
    commitSave(finishedSave);
    setRunSummary(null);
    setPhase('home');
  }, [commitSave]);

  const handleEnterSecretBoss = useCallback(() => {
    const current = saveRef.current;
    if (!current?.activeRun) return;
    const entered = enterSecretFinalTable(current);
    if (!entered.activeRun) return;
    commitSave(entered);
    setRunSummary(null);
    setManualPause(false);
    setBattleEntryStage(entered.activeRun.stage);
    setPhase('battle');
  }, [commitSave]);

  const handleToggleDebugMode = useCallback(() => {
    setLocalDebugMode((prev) => {
      const next = !prev;
      setLocalDebugEnabled(next);
      return next;
    });
  }, []);

  const ensureDebugRunSave = useCallback((requireFullSquad: boolean): SaveData => {
    let baseSave = saveRef.current;
    if (!baseSave) {
      const initial = createInitialSaveWithStarter('ember_fox');
      baseSave = {
        ...initial,
        meta: {
          ...initial.meta,
          tutorialSeen: true,
        },
      };
    }
    if (!baseSave.activeRun) {
      const runSeed =
        ((Date.now() & 0xfffffff) ^ ((baseSave.meta.totalRuns + 1) * 2654435761)) >>> 0;
      baseSave = startNewRun(baseSave, runSeed || 1337);
    }
    const run = baseSave.activeRun!;
    const squad = [...run.squad];
    if (requireFullSquad) {
      for (const id of STARTER_IDS) {
        if (squad.length >= 3) break;
        if (!squad.includes(id)) squad.push(id);
      }
    }
    const skillLevels: Record<string, number> = { ...run.skillLevels };
    for (const id of squad) {
      skillLevels[id] = Math.max(skillLevels[id] ?? 1, requireFullSquad ? 2 : 1);
    }
    const unlockedSet = new Set(baseSave.meta.unlockedCreatures);
    for (const id of squad) unlockedSet.add(id);

    return {
      ...baseSave,
      updatedAt: Date.now(),
      meta: {
        ...baseSave.meta,
        tutorialSeen: true,
        unlockedCreatures: Array.from(unlockedSet),
      },
      activeRun: {
        ...run,
        squad,
        skillLevels,
      },
    };
  }, []);

  const handleDebugJumpTable = useCallback(
    (targetTable: TableNumber) => {
      const prepared = ensureDebugRunSave(targetTable === 5);
      const run = prepared.activeRun!;
      const targetStage: TableStageNumber = targetTable === 5 ? 3 : 1;
      const halfFloor = getSecretBossHalfHpFloor(run.maxHp);
      const targetHp =
        targetTable === 5
          ? Math.min(run.maxHp, Math.max(run.hp, roundToHalfHeart(run.maxHp * 0.8), halfFloor))
          : Math.min(run.maxHp, Math.max(run.hp, halfFloor));
      const nextSeed = (run.runSeed + 1) >>> 0 || 1337;

      const nextSave: SaveData = {
        ...prepared,
        updatedAt: Date.now(),
        activeRun: {
          ...run,
          runSeed: nextSeed,
          tableNumber: targetTable,
          stage: targetStage,
          hp: targetHp,
          rankLevel: 1,
          rankEnergy: 0,
          tableBondStacks: 0,
          carryMultiball: false,
          tableCapturedIds: undefined,
          tableNewUnlocks: undefined,
          tableCandiesEarned: undefined,
          tableBondStacksGained: undefined,
          tableBankedCoins: undefined,
          tableWaveCoins: undefined,
          tableChestCoins: undefined,
          tableWavesClearedCount: undefined,
          awaitingSecretBossChoice: false,
          pendingStageRest: null,
        },
      };

      audioEngine.stopPreviewBgm();
      commitSave(nextSave);
      setSettingsOpen(false);
      setActiveMetaModal(null);
      setGuideOpen(false);
      setManualPause(false);
      setQuickSandboxBattle(false);
      setRunSummary(null);
      setBattleEntryStage(targetStage);
      lastDamageSeqRef.current = 0;
      setPhase('battle');
    },
    [commitSave, ensureDebugRunSave],
  );

  const handleDebugJumpSecretChoice = useCallback(() => {
    const prepared = ensureDebugRunSave(true);
    const run = prepared.activeRun!;
    const halfFloor = getSecretBossHalfHpFloor(run.maxHp);
    const testHp = Math.min(run.hp, Math.max(10, roundToHalfHeart(halfFloor - 15)));
    const stagesCleared = Math.max(run.stagesCleared, 12);

    const nextSave: SaveData = {
      ...prepared,
      updatedAt: Date.now(),
      activeRun: {
        ...run,
        tableNumber: 4,
        stage: 3,
        clearedTables: [1, 2, 3, 4],
        stagesCleared,
        hp: testHp,
        awaitingSecretBossChoice: true,
        pendingStageRest: {
          tableNumber: 4,
          clearedStage: 3,
          coinsEarned: 0,
          chestBonusCoins: 0,
          hpHealed: 0,
          capturedIds: [],
          newUnlocks: [],
          candiesEarned: {},
          relicChoices: [],
          bossFirstClearBabyId: null,
          bossRepeatCandyId: null,
          isTableBoss: true,
        },
      },
    };

    audioEngine.stopPreviewBgm();
    commitSave(nextSave);
    setSettingsOpen(false);
    setActiveMetaModal(null);
    setGuideOpen(false);
    setManualPause(false);
    setQuickSandboxBattle(false);
    setRunSummary({
      victory: true,
      tableNumber: 4,
      stagesCleared,
      coinsEarned: run.coinsEarned,
      capturedIds: run.capturedInRun,
      bossBabiesUnlocked: run.bossBabiesUnlockedInRun ?? [],
    });
    setPhase('result');
  }, [commitSave, ensureDebugRunSave]);

  const handleClaimStageRest = useCallback(
    (chosenRelicId: string | null, campAction: CampSupplyAction | null) => {
      const current = saveRef.current;
      const run = current?.activeRun;
      const pending = run?.pendingStageRest;
      if (!current || !run || !pending) return;

      const {
        save: next,
        runCompleted,
        campSummary,
        hatchedCreatureId,
      } = completeStageRestAndAdvance(current, {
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
        if (next.activeRun) {
          setBattleEntryStage(next.activeRun.stage);
        }
        setPhase('battle');
      }
    },
    [commitSave],
  );

  const handleToggleControlMode = useCallback(() => {
    updateSave((cur) => {
      const nextMode: ControlMode = cur.meta.settings.controlMode === 'dual' ? 'one-hand' : 'dual';
      return {
        ...cur,
        meta: {
          ...cur.meta,
          settings: { ...cur.meta.settings, controlMode: nextMode },
        },
      };
    });
  }, [updateSave]);

  const handleAbandonRun = useCallback(() => {
    setManualPause(false);
    setGuideOpen(false);
    const current = saveRef.current;
    if (quickSandboxBattle || !current?.activeRun) {
      setQuickSandboxBattle(false);
      setPhase(current?.meta.starterPicked ? 'home' : 'starter');
      return;
    }
    const flushed = flushUnbankedTableCoins(current, hud.waveCoinsEarned, hud.chestBonusCoins);
    const run = flushed.activeRun ?? current.activeRun;
    setRunSummary({
      victory: false,
      tableNumber: run.tableNumber,
      stagesCleared: run.stagesCleared,
      coinsEarned: run.coinsEarned,
      capturedIds: run.capturedInRun,
      bossBabiesUnlocked: run.bossBabiesUnlockedInRun ?? [],
    });
    commitSave(finishRunAsDefeatOrAbandon(flushed));
    setPhase('result');
  }, [commitSave, hud.chestBonusCoins, hud.waveCoinsEarned, quickSandboxBattle]);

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
    return installPinballDebugProbe(
      () => debugSnapshotFnRef.current(),
      {
        setTableHeight: (height) => setDebugHeightOverride(height),
        setCameraMode: (mode) => handleSelectCameraMode(mode),
        setPhase: (nextPhase) => {
          if (nextPhase === 'battle') {
            setQuickSandboxBattle(true);
          }
          setPhase(nextPhase);
        },
        startQuickBattle: (tableNumber) => {
          setQuickSandboxTable(tableNumber ?? 1);
          setQuickSandboxBattle(true);
          setManualPause(false);
          setGuideOpen(false);
          setPhase('battle');
        },
        setCameraDeckForDebug: (deck) => {
          canvasHandleRef.current?.setCameraDeckForDebug(deck);
        },
        completeRoomForDebug: (capturedIds) => {
          canvasHandleRef.current?.forceRoomClearForDebug(capturedIds);
        },
        captureCreatureForDebug: (creatureId) =>
          canvasHandleRef.current?.captureCreatureForDebug(creatureId) ?? null,
        clearCurrentWaveForDebug: () =>
          canvasHandleRef.current?.clearCurrentWaveForDebug() ?? false,
        setBelfryPhaseForDebug: (targetPhase) =>
          canvasHandleRef.current?.setBelfryPhaseForDebug(targetPhase) ?? false,
        triggerBelfryBreakOrWeakpointForDebug: () =>
          canvasHandleRef.current?.triggerBelfryBreakOrWeakpointForDebug() ?? false,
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
      },
      undefined,
      undefined,
      debugEnabled,
    );
  }, [debugEnabled, handleSelectCameraMode]);

  const iconUrl = updateManager.resolveMediaUrl('assets/icons/icon-192.png');
  const displayHp = phase === 'battle' ? hud.hp : (save?.activeRun?.hp ?? 100);
  const displayMaxHp = phase === 'battle' ? hud.maxHp : (save?.activeRun?.maxHp ?? 100);
  const lowHp = displayHp <= 3 * HP_PER_HEART;

  const objectiveLabel = useMemo(() => {
    if (quickSandboxBattle) {
      return `W${hud.wave} · 剩${hud.enemiesRemaining}`;
    }
    const waveNum = hud.waveIndex + 1;
    if (hud.waveIndex === hud.wavesPerTable - 1 && hud.bossHpRatio !== null) {
      const pct = Math.ceil(hud.bossHpRatio * 100);
      return `台${hud.tableNumber} · 首领 ${pct}%`;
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
      <header className="top-bar-solid shrink-0 border-b border-[#d4a85c]/26">
        {phase === 'battle' ? (
          <div
            data-testid="battle-top-hud"
            className="mx-auto grid h-[42px] w-full max-w-[520px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 px-2"
          >
            {/* Left Segment: Compact non-wrapping HeartBar */}
            <div
              data-testid="battle-hp-badge"
              className={`flex shrink-0 items-center rounded-xl border px-1.5 py-1 ${
                hpShaking
                  ? 'animate-hp-shake border-[#ff5454] bg-[#ff5454]/35'
                  : lowHp
                    ? 'animate-pulse border-[#ff5c77] bg-[#ff5c77]/25'
                    : 'border-[#ff5c77]/45 bg-[#190f23]'
              }`}
            >
              <Suspense
                fallback={
                  <span className="inline-flex items-center gap-0.5 px-1 text-[10px] font-extrabold text-[#ffd4dc]">
                    <ShellIcon name="heart" size={10} />
                    <span>{formatHeartsValue(displayHp)}</span>
                  </span>
                }
              >
                <HeartBar hp={displayHp} maxHp={displayMaxHp} compact shaking={hpShaking} />
              </Suspense>
            </div>

            {/* Center Segment: Wave / Objective Pill (expanded with freed top-right width) */}
            <span
              data-testid="battle-objective-pill"
              className="min-w-0 truncate whitespace-nowrap rounded-full border border-[#d4a85c]/50 bg-[#190f23] px-2 py-0.5 text-center text-[10.5px] font-extrabold tracking-tight text-[#ffe191]"
            >
              {objectiveLabel}
            </span>

            {/* Right Segment: Pure-display Star Coins / Combo & Compact Rank/Multiball */}
            <div className="flex shrink-0 items-center gap-1">
              <span
                data-testid="battle-coin-combo-pill"
                className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-[#d4a85c]/40 bg-[#190f23] px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums tracking-tight text-[#ffe29a]"
              >
                <ShellIcon name="starCoin" size={11} />
                <span>
                  {(quickSandboxBattle ? 0 : (save?.meta.starCoins ?? 0)) +
                    hud.waveCoinsEarned +
                    hud.chestBonusCoins}
                  {hud.combo > 0 ? ` · ${hud.combo}连` : ''}
                </span>
              </span>
              <span
                data-testid="battle-rank-pill"
                className={`shrink-0 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-extrabold tracking-tight ${
                  hud.rankLevel >= 5
                    ? 'border-[#ffe6a3] bg-[#ffbe55] text-[#23152a]'
                    : 'border-[#d4a85c]/45 bg-[#190f23] text-[#ffbe55]'
                }`}
              >
                ★{hud.rankLevel >= 5 ? 'MAX' : `Lv.${hud.rankLevel}`}
                {hud.ballCount >= 2 ? ' ×2' : ''}
              </span>
            </div>
          </div>
        ) : (
          <div className="mx-auto flex h-[46px] w-full max-w-[460px] items-center justify-between gap-1.5 px-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#e3b96c]/75 bg-[#160d1f] p-0.5 shadow-[inset_0_1px_0_rgba(255,240,196,0.35)]">
                <img
                  src={iconUrl}
                  alt={zhCN.app.name}
                  className="h-full w-full rounded-[5px] object-cover"
                />
              </span>
              <div className="flex min-w-0 items-center gap-1.5">
                <h1 className="truncate text-sm font-black tracking-wider text-[#fff5e4]">
                  {zhCN.app.name}
                </h1>
                {(phase === 'map' || phase === 'reward') && (
                  <div className="flex shrink-0 items-center gap-1 text-[11px] font-extrabold">
                    <span className="score-counter border-[#ff5c77]/45 px-2 py-0.5 text-[#ffd4dc]">
                      <ShellIcon name="heart" size={11} />
                      <span>
                        {formatHeartsValue(displayHp)}/{formatHeartsValue(displayMaxHp)}
                      </span>
                    </span>
                    <span className="score-counter px-2 py-0.5 text-[#ffe191]">
                      <ShellIcon name="starCoin" size={11} />
                      <span>{save?.meta.starCoins ?? 0}</span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {phase === 'm0-checklist' ? (
                <button
                  type="button"
                  onClick={() => setPhase(save?.meta.starterPicked ? 'home' : 'starter')}
                  className="arcade-btn arcade-btn-plum min-h-[34px] px-2.5 py-1 text-xs font-extrabold"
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
                  className="arcade-btn arcade-btn-plum inline-flex min-h-[34px] items-center gap-1 px-2.5 py-1 text-xs font-extrabold"
                >
                  <ShellIcon name="settings" size={13} />
                  <span>{zhCN.m4.settingsButton}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => audioEngine.toggleMuted()}
                aria-label={audioStatus.muted ? '取消静音' : '静音'}
                className={`arcade-btn flex h-[34px] w-[34px] items-center justify-center ${
                  audioStatus.muted
                    ? 'border-white/15 bg-[#1b1124] text-[#e8d8be]/55'
                    : 'arcade-btn-plum text-[#ffd87a]'
                }`}
              >
                <ShellIcon name={audioStatus.muted ? 'volumeOff' : 'volumeOn'} size={16} />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        style={{ paddingBottom: phase === 'battle' ? '0px' : 'var(--safe-bottom)' }}
      >
        {phase === 'boot' && (
          <div className="flex flex-1 items-center justify-center text-xs font-bold text-[#e8d8be]/80">
            加载地牢存档中…
          </div>
        )}

        {saveWriteError && phase !== 'boot' && (
          <div
            role="alert"
            data-testid="save-write-error-banner"
            className="mx-auto mt-1.5 flex w-[calc(100%-24px)] max-w-[460px] shrink-0 items-center justify-between gap-2 rounded-xl border border-[#ff7b6b]/70 bg-[#351828] px-2.5 py-1.5 text-[11px] font-bold text-[#ffe6e2]"
          >
            <span className="inline-flex items-center gap-1.5">
              <ShellIcon name="warn" size={13} />
              <span>存档写入失败（可能是隐私模式或存储空间不足），进度暂仅保留在内存</span>
            </span>
            <button
              type="button"
              aria-label="关闭存档写入提示"
              onClick={() => setSaveWriteError(false)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-white/12 text-[#fff5e4]"
            >
              <ShellIcon name="close" size={12} />
            </button>
          </div>
        )}

        {saveLoadIssue && (phase === 'starter' || phase === 'home') && (
          <Suspense fallback={null}>
            <SaveRecoveryBanner issue={saveLoadIssue} onDismiss={() => setSaveLoadIssue(null)} />
          </Suspense>
        )}

        {phase === 'starter' && (
          <Suspense fallback={null}>
            <StarterPickerView onSelectStarter={handleSelectStarter} />
          </Suspense>
        )}

        {phase === 'home' && save && (
          <Suspense fallback={null}>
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
          </Suspense>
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
              onSwapLeader={handleSwapRunLeader}
              onClaim={handleClaimStageRest}
            />
          </Suspense>
        )}

        {phase === 'result' && runSummary && (
          <Suspense fallback={null}>
            <RunResultView
              summary={runSummary}
              secretChoiceRun={save?.activeRun?.awaitingSecretBossChoice ? save.activeRun : null}
              onSwapLeader={handleSwapRunLeader}
              onEnterSecretBoss={handleEnterSecretBoss}
              onFinishStandardVictory={handleFinishStandardVictory}
              onReturnHome={() => {
                setRunSummary(null);
                setPhase('home');
              }}
            />
          </Suspense>
        )}

        {phase === 'battle' && (
          <Suspense
            fallback={
              <div className="flex h-full w-full items-center justify-center text-sm font-extrabold text-[#fff8ec]">
                {zhCN.app.loadingBattle}
              </div>
            }
          >
            <BattleStageView
              canvasHandleRef={canvasHandleRef}
              hud={hud}
              tableHeight={tableHeight}
              cameraMode={cameraMode}
              showPerfOverlay={showPerfOverlay}
              enableBeginnerToasts={!quickSandboxBattle}
              seenHints={save?.meta.seenHints}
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
              onHintSeen={handleHintSeen}
              onCreatureCaptured={handleCreatureCaptured}
              onWaveCheckpoint={handleWaveCheckpoint}
              onHpDropped={handleHpDropped}
              onRoomFinished={handleRoomFinished}
              onSelectTableHeight={(h) => setDebugHeightOverride(h)}
              onToggleAutoFlipperBot={setAutoFlipperBot}
              onToggleWireframe={setWireframe}
              onRerollSeed={handleRerollSeed}
              onPause={() => setManualPause(true)}
            />
          </Suspense>
        )}

        {/* Top-center floating capsule slot (strictly below top HUD bar, mutually exclusive: split-multiball deck-switch vs. single-ball no-enemy guide) */}
        {phase === 'battle' &&
          !isPaused &&
          (hud.upperBallCount > 0 && hud.lowerBallCount > 0 ? (
            <div
              data-no-flipper="true"
              className="pointer-events-auto absolute top-1.5 left-1/2 z-20 -translate-x-1/2"
            >
              <button
                type="button"
                data-testid="deck-switch-pill"
                data-no-flipper="true"
                onClick={() => {
                  const targetDeck = hud.activeDeck === 'lower' ? 'upper' : 'lower';
                  canvasHandleRef.current?.requestCameraDeckOverride(targetDeck);
                }}
                className={`flex h-[30px] min-w-[104px] items-center justify-center gap-1 rounded-full border px-3 text-[11px] font-extrabold tracking-tight shadow-md backdrop-blur-[2px] active:scale-95 ${
                  hud.activeDeck === 'lower'
                    ? 'border-[#5bd1a4]/80 bg-[#16342a]/88 text-[#d8fff0]'
                    : 'border-[#ffbe55]/80 bg-[#352316]/88 text-[#fff2d2]'
                }`}
              >
                <ShellIcon
                  name={hud.activeDeck === 'lower' ? 'chevronUp' : 'chevronDown'}
                  size={13}
                />
                <span>
                  {hud.activeDeck === 'lower'
                    ? `切上层 · ${hud.upperBallCount}球`
                    : `切下层 · ${hud.lowerBallCount}球`}
                </span>
                {hud.activeDeck === 'lower' && hud.upperBallistaCaptured && (
                  <ShellIcon name="crossbow" size={13} />
                )}
                {hud.activeDeck === 'lower' && hud.upperEnemyChargingDanger && (
                  <ShellIcon name="warn" size={13} />
                )}
              </button>
            </div>
          ) : null)}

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
              <Suspense fallback={null}>
                <CreatureBadge creatureId={restOutcomeToast.hatchedCreatureId} size={22} />
              </Suspense>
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
            debugEnabled={debugEnabled}
            localDebugMode={localDebugMode}
            debugQueryForced={debugQueryEnabled}
            onToggleControlMode={handleToggleControlMode}
            onSelectCameraMode={handleSelectCameraMode}
            onTogglePerfOverlay={handleTogglePerfOverlay}
            onToggleDebugMode={handleToggleDebugMode}
            onDebugJumpTable={handleDebugJumpTable}
            onDebugJumpSecretChoice={handleDebugJumpSecretChoice}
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
            onOpenGuide={() => {
              setGuideFirstVisit(false);
              setGuideOpen(true);
            }}
            onAbandonRun={handleAbandonRun}
          />
        </Suspense>
      )}

      <LandscapeGuard visible={isLandscapeBlocked} />
    </div>
  );
}

export default App;
