import { type RefObject, useEffect, useRef } from 'react';
import type { CameraMode } from '../engine/cameraConfig';
import type { StageBox } from '../engine/stageFit';
import type { ControlMode, RoomBattleConfig, RoomHudSnapshot } from '../engine/tableSimulation';
import type { TableHeightOption } from '../game/debugProbe';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';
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
}

const INTERACTIVE_TOUCH_SELECTOR = 'button, a, input, [role="button"], [data-no-flipper="true"]';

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
}: BattleStageViewProps) {
  const battleSurfaceRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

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
  const leaderFullOnCooldown = Boolean(leaderUlt?.energyFull && leaderOnCooldown);
  const leaderCastable = Boolean(leaderUlt?.ready && leaderUlt.hasValidTarget);
  const leaderStandby = Boolean(leaderUlt?.ready && !leaderUlt.hasValidTarget);
  const leftSupport = hud.supports[0] ?? null;
  const rightSupport = hud.supports[1] ?? null;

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
        onSelectTableHeight={onSelectTableHeight}
        onToggleAutoFlipperBot={onToggleAutoFlipperBot}
        onToggleWireframe={onToggleWireframe}
        onRerollSeed={onRerollSeed}
      />

      {/* Symmetrical Battle Bottom Bar: Far-Left Nudge | Center Leader Ult (+ Support Badges) | Far-Right Mode */}
      <footer
        data-testid="battle-bottom-bar"
        className="bottom-bar-solid touch-canvas shrink-0 border-t border-white/10"
      >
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
                      <span className={leaderCastable ? 'inline-block animate-bounce' : ''}>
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
                      <span className="truncate opacity-85">Lv.{leaderUlt.skillLevel}</span>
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
      </footer>
    </div>
  );
}
