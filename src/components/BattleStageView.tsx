import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { CameraMode } from '../engine/cameraConfig';
import type { StageBox } from '../engine/stageFit';
import type { ControlMode, RoomBattleConfig, RoomHudSnapshot } from '../engine/tableSimulation';
import type { TableHeightOption } from '../game/debugProbe';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';
import { GameIcon } from './GameIcon';
import {
  type PerfSnapshot,
  PinballCanvas,
  type PinballCanvasHandle,
  type RoomFinishedOutcome,
  type WaveCheckpointEvent,
} from './PinballCanvas';

export interface BattleStageViewProps {
  canvasHandleRef: RefObject<PinballCanvasHandle | null>;
  hud: RoomHudSnapshot;
  tableHeight: TableHeightOption;
  cameraMode: CameraMode;
  showPerfOverlay: boolean;
  enableBeginnerToasts: boolean;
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
  onPerfUpdate: (perf: PerfSnapshot) => void;
  onHintSeen?: (hintKey: string) => void;
  onCreatureCaptured?: (creatureId: string) => void;
  onWaveCheckpoint?: (checkpoint: WaveCheckpointEvent) => void;
  onHpDropped?: (hp: number, chestBonusCoins: number) => void;
  onRoomFinished: (outcome: RoomFinishedOutcome) => void;
  onSelectTableHeight: (height: TableHeightOption) => void;
  onToggleAutoFlipperBot: (enabled: boolean) => void;
  onToggleWireframe: (enabled: boolean) => void;
  onRerollSeed: () => void;
  onPause: () => void;
}

const INTERACTIVE_TOUCH_SELECTOR = 'button, a, input, [role="button"], [data-no-flipper="true"]';
const NUDGE_COOLDOWN_MAX_SEC = 3;

export function BattleStageView({
  canvasHandleRef,
  hud,
  tableHeight,
  cameraMode,
  showPerfOverlay,
  enableBeginnerToasts,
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
  onSelectTableHeight,
  onToggleAutoFlipperBot,
  onToggleWireframe,
  onRerollSeed,
  onPause,
}: BattleStageViewProps) {
  const battleSurfaceRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [ultBlockedShaking, setUltBlockedShaking] = useState(false);
  const ultShakeTimerRef = useRef<number | null>(null);

  const triggerUltBlockedShake = useCallback(() => {
    if (ultShakeTimerRef.current !== null) {
      window.clearTimeout(ultShakeTimerRef.current);
      ultShakeTimerRef.current = null;
    }
    setUltBlockedShaking(false);
    window.requestAnimationFrame(() => {
      setUltBlockedShaking(true);
      ultShakeTimerRef.current = window.setTimeout(() => {
        ultShakeTimerRef.current = null;
        setUltBlockedShaking(false);
      }, 260);
    });
  }, []);

  useEffect(
    () => () => {
      if (ultShakeTimerRef.current !== null) {
        window.clearTimeout(ultShakeTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    const surface = battleSurfaceRef.current;
    if (!surface) return undefined;
    const preventNativeTouch = (e: TouchEvent) => {
      if (pausedRef.current) return;
      const target = e.target as Element | null;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest(INTERACTIVE_TOUCH_SELECTOR)
      ) {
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
  }, []);

  const leaderUlt = hud.leaderUltimate;
  const leaderPct = leaderUlt
    ? leaderUlt.energyFull
      ? 100
      : Math.min(100, Math.round((leaderUlt.energy / leaderUlt.maxEnergy) * 100))
    : 0;
  const leaderCdSec = Math.ceil(hud.ultCooldown);
  const leaderOnCooldown = Boolean(leaderUlt && hud.ultCooldown > 0.05);
  const leaderCdFrac = leaderOnCooldown
    ? Math.max(0, Math.min(1, hud.ultCooldown / Math.max(1, hud.ultCooldownMax)))
    : 0;
  const leaderCdDeg = Math.round(leaderCdFrac * 360);
  const leaderCastable = Boolean(leaderUlt?.ready && leaderUlt.hasValidTarget);
  const leaderStandby = Boolean(leaderUlt?.ready && !leaderUlt.hasValidTarget);
  const leftSupport = hud.supports[0] ?? null;
  const rightSupport = hud.supports[1] ?? null;
  const nudgeOnCooldown = hud.nudgeCooldown > 0.05;
  const nudgeReady = !hud.atPlungerRest && !nudgeOnCooldown;
  const nudgeCdDeg = nudgeOnCooldown
    ? Math.round(Math.max(0, Math.min(1, hud.nudgeCooldown / NUDGE_COOLDOWN_MAX_SEC)) * 360)
    : 0;

  return (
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
      <PinballCanvas
        ref={canvasHandleRef}
        tableHeight={tableHeight}
        cameraMode={cameraMode}
        showPerfOverlay={showPerfOverlay}
        enableBeginnerToasts={enableBeginnerToasts}
        seenHints={seenHints}
        seed={seed}
        roomKey={roomKey}
        roomLabel={roomLabel}
        battleConfig={battleConfig}
        controlMode={controlMode}
        autoFlipperBot={autoFlipperBot}
        wireframe={wireframe}
        debugEnabled={debugEnabled}
        paused={paused}
        stageBox={stageBox}
        onStageBoxChange={onStageBoxChange}
        onHudUpdate={onHudUpdate}
        onPerfUpdate={onPerfUpdate}
        onHintSeen={onHintSeen}
        onCreatureCaptured={onCreatureCaptured}
        onWaveCheckpoint={onWaveCheckpoint}
        onHpDropped={onHpDropped}
        onRoomFinished={onRoomFinished}
        onUltBlocked={triggerUltBlockedShake}
        onSelectTableHeight={onSelectTableHeight}
        onToggleAutoFlipperBot={onToggleAutoFlipperBot}
        onToggleWireframe={onToggleWireframe}
        onRerollSeed={onRerollSeed}
      />

      {/* 3-Tier Symmetrical Battle Bottom Bar: Far-Left 38px Nudge | Pass-Through Left Support | Centered Leader Ult | Pass-Through Right Support | Far-Right 38px Pause */}
      <footer
        data-testid="battle-bottom-bar"
        className="bottom-bar-solid touch-canvas shrink-0 border-t border-[#d4a85c]/28"
      >
        <div className="mx-auto grid h-[58px] w-full max-w-[520px] grid-cols-[1fr_auto_1fr] items-end gap-1.5 px-2 pt-1">
          {/* Left Wing: Flush 38px Corner Nudge + Flat Pass-Through Left Support Medallion */}
          <div className="flex min-w-0 items-end justify-between">
            <button
              type="button"
              data-testid="nudge-table-btn"
              data-no-flipper="true"
              aria-label={zhCN.m1.nudgeTable}
              title={zhCN.m1.nudgeTable}
              disabled={!nudgeReady}
              onClick={() => {
                void audioEngine.unlock();
                canvasHandleRef.current?.nudgeTable();
              }}
              className={`relative flex h-[38px] w-[38px] shrink-0 items-center justify-center overflow-hidden rounded-[11px] border transition-transform ${
                nudgeReady
                  ? 'border-[#d4a85c]/50 bg-gradient-to-b from-[#3b264c] to-[#1f132a] text-[#ffd87a] shadow-[inset_0_1px_0_rgba(255,240,196,0.28),0_2px_0_#130a1c] active:scale-95'
                  : 'border-white/10 bg-[#171021]/65 text-[#e8d8be]/35'
              }`}
            >
              {nudgeOnCooldown && (
                <span
                  aria-hidden="true"
                  style={{
                    background: `conic-gradient(rgba(12, 8, 22, 0.72) ${nudgeCdDeg}deg, transparent 0deg)`,
                  }}
                  className="pointer-events-none absolute inset-0"
                />
              )}
              {nudgeOnCooldown ? (
                <span className="relative z-10 text-[11px] font-extrabold tabular-nums text-[#f7ebd4]/70">
                  {Math.ceil(hud.nudgeCooldown)}
                </span>
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="relative z-10"
                >
                  <path
                    d="M5.6 7.4L2.8 12L5.6 16.6M18.4 7.4L21.2 12L18.4 16.6"
                    stroke="#ffe599"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <rect
                    x="7.6"
                    y="5.6"
                    width="8.8"
                    height="12.8"
                    rx="2.4"
                    fill="#3f2757"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                  <circle cx="12" cy="10.2" r="1.8" fill="#ffe078" />
                  <path
                    d="M9.6 14.8L12 16L14.4 14.8"
                    stroke="#7fe6bf"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>

            <div className="pointer-events-none flex min-w-0 flex-1 items-end justify-end">
              {leftSupport && (
                <div
                  data-testid="support-badge-1"
                  data-proc-active={leftSupport.procActive ? 'true' : 'false'}
                  style={
                    leftSupport.procActive
                      ? {
                          borderColor: leftSupport.color,
                          boxShadow: `0 0 10px ${leftSupport.color}88`,
                        }
                      : undefined
                  }
                  className={`support-medallion pointer-events-none flex h-[46px] w-[54px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[11px] border px-0.5 py-0.5 transition-transform duration-150 ${
                    leftSupport.procActive
                      ? 'support-proc-pop bg-[#442d52]/90 text-[#fff8ec]'
                      : 'border-[#d4a85c]/22 bg-[#160e1f]/75 text-[#e8d8be]/85'
                  }`}
                >
                  <CreatureBadge creatureId={leftSupport.creatureId} size={22} />
                  <span className="mt-0.5 max-w-full whitespace-nowrap text-[9.5px] font-bold leading-none tracking-tight">
                    {leftSupport.shortLabel}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Tier-1 Strictly Centered Mechanical Leader Ultimate Button */}
          <div data-no-flipper="true" className="relative flex shrink-0 justify-center">
            {leaderUlt && (
              <>
                {leaderCastable && (
                  <span
                    aria-hidden="true"
                    className="ult-ready-ring pointer-events-none absolute -inset-0.5 rounded-[16px] border-2"
                    style={{ borderColor: leaderUlt.accentColor || '#ffe58f' }}
                  />
                )}
                <button
                  type="button"
                  data-testid="leader-ult-btn"
                  data-no-flipper="true"
                  data-ready={leaderUlt.ready ? 'true' : 'false'}
                  data-castable={leaderCastable ? 'true' : 'false'}
                  data-cooldown={leaderOnCooldown ? String(leaderCdSec) : '0'}
                  disabled={!leaderUlt.ready}
                  onClick={() => {
                    void audioEngine.unlock();
                    canvasHandleRef.current?.triggerSkill();
                  }}
                  className={`ult-bevel-shell sticker-btn relative flex h-[54px] w-[118px] items-center gap-1.5 overflow-hidden px-1.5 text-left transition-transform ${
                    ultBlockedShaking ? 'ult-blocked-shake ' : ''
                  }${
                    leaderCastable
                      ? 'ult-ready-btn text-[#23152a] ring-2 ring-[#fff8ec]'
                      : leaderStandby
                        ? 'border-[#ffbe55]/55 bg-gradient-to-b from-[#594132] to-[#32221e] text-[#f7ebd4]/90 opacity-90'
                        : 'border-[#c89a52]/50 bg-gradient-to-b from-[#493259] to-[#271834] text-[#fff8ec]/95'
                  }`}
                >
                  {/* Top curved acrylic button glass bevel highlight */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-1 top-0.5 h-3 rounded-t-[10px] bg-gradient-to-b from-white/25 to-transparent"
                  />
                  {leaderCastable && (
                    <span
                      aria-hidden="true"
                      className="ult-ready-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2"
                    />
                  )}
                  <CreatureBadge creatureId={leaderUlt.creatureId} size={28} />
                  <div className="relative z-10 min-w-0 flex-1">
                    <div
                      className={`flex items-center gap-0.5 truncate leading-tight ${
                        leaderCastable
                          ? 'text-[10.5px] font-black tracking-tight'
                          : leaderStandby
                            ? 'text-[9.5px] font-bold text-[#ffcf7d]/95'
                            : 'text-[9.5px] font-extrabold'
                      }`}
                    >
                      <span
                        className={leaderCastable ? 'inline-flex animate-bounce' : 'inline-flex'}
                      >
                        <GameIcon name={leaderUlt.ready ? 'bolt' : 'crown'} size={11} />
                      </span>
                      <span className="truncate">
                        {leaderCastable
                          ? '释放必杀!'
                          : leaderStandby
                            ? '本层无怪'
                            : leaderUlt.skillName}
                      </span>
                    </div>
                    <div
                      className={`mt-1 h-1.5 w-full overflow-hidden rounded-full ${
                        leaderCastable
                          ? 'bg-[#5c3008]/35 ring-1 ring-[#5c3008]/45'
                          : leaderStandby
                            ? 'bg-black/45 ring-1 ring-[#ffbe55]/35'
                            : 'bg-black/55 ring-1 ring-white/15'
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
                    <div className="mt-0.5 flex items-center justify-between gap-0.5 text-[9.5px] font-bold tabular-nums">
                      <span className="truncate opacity-85">Lv.{leaderUlt.skillLevel}</span>
                      {leaderCastable ? (
                        <span className="rounded bg-[#23152a] px-1 py-px text-[8.5px] font-black leading-none text-[#ffe58f]">
                          MAX
                        </span>
                      ) : leaderStandby ? (
                        <span className="text-[#ffcf7d]/90">100%</span>
                      ) : leaderOnCooldown ? (
                        <span className="text-[#ffcf7d]/90">{leaderCdSec}s</span>
                      ) : (
                        <span className="opacity-85">{leaderPct}%</span>
                      )}
                    </div>
                  </div>
                  {/* Mechanical radial pie-sweep countdown overlay during 14s hard cooldown */}
                  {leaderOnCooldown && (
                    <div
                      data-testid="leader-ult-cooldown-mask"
                      style={{
                        background: `conic-gradient(rgba(12, 8, 22, 0.84) ${leaderCdDeg}deg, rgba(12, 8, 22, 0.28) 0deg)`,
                      }}
                      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                    >
                      <span className="rounded-md border border-[#ffcf7d]/50 bg-[#1a1026]/92 px-2 py-0.5 text-sm font-black tracking-wide text-[#ffe08a] shadow-sm">
                        {leaderCdSec}s
                      </span>
                    </div>
                  )}
                </button>
              </>
            )}
          </div>

          {/* Right Wing: Flat Pass-Through Right Support Medallion + Flush 38px Corner Pause */}
          <div className="flex min-w-0 items-end justify-between">
            <div className="pointer-events-none flex min-w-0 flex-1 items-end justify-start">
              {rightSupport && (
                <div
                  data-testid="support-badge-2"
                  data-proc-active={rightSupport.procActive ? 'true' : 'false'}
                  style={
                    rightSupport.procActive
                      ? {
                          borderColor: rightSupport.color,
                          boxShadow: `0 0 10px ${rightSupport.color}88`,
                        }
                      : undefined
                  }
                  className={`support-medallion pointer-events-none flex h-[46px] w-[54px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[11px] border px-0.5 py-0.5 transition-transform duration-150 ${
                    rightSupport.procActive
                      ? 'support-proc-pop bg-[#442d52]/90 text-[#fff8ec]'
                      : 'border-[#d4a85c]/22 bg-[#160e1f]/75 text-[#e8d8be]/85'
                  }`}
                >
                  <CreatureBadge creatureId={rightSupport.creatureId} size={22} />
                  <span className="mt-0.5 max-w-full whitespace-nowrap text-[9.5px] font-bold leading-none tracking-tight">
                    {rightSupport.shortLabel}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="battle-pause-btn"
              data-no-flipper="true"
              aria-label="暂停游戏"
              title="暂停游戏"
              onClick={() => {
                if (canvasHandleRef.current?.isPlungerPauseGuarded()) return;
                onPause();
              }}
              className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] border border-[#d4a85c]/50 bg-gradient-to-b from-[#3b264c] to-[#1f132a] text-[#fff5e4] shadow-[inset_0_1px_0_rgba(255,240,196,0.28),0_2px_0_#130a1c] transition-transform active:scale-95"
            >
              <GameIcon name="pause" size={16} />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
