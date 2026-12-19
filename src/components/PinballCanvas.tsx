import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { renderPinballFrame } from '../engine/renderer/canvasRenderer';
import { HudEffectsRenderer } from '../engine/renderer/hudEffectsRenderer';
import { OffscreenGlowCache } from '../engine/renderer/offscreenCache';
import {
  type ControlMode,
  createRoomSimulation,
  getRoomHudSnapshot,
  type RoomHudSnapshot,
  type RoomSimulation,
  resetRoomBall,
  stepRoomFrame,
  triggerSkillPulse,
} from '../engine/roomSimulation';
import { TABLE_HEIGHT_OPTIONS, TABLE_WIDTH } from '../engine/tableBuilder';
import type { PinballPhysicsDebugSnapshot, TableHeightOption } from '../game/debugProbe';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { computeAspectFit, type StageBox } from './M0StagePreview';

export interface PinballCanvasHandle {
  getPhysicsDebugSnapshot: () => PinballPhysicsDebugSnapshot;
  getPressedState: () => { leftPressed: boolean; rightPressed: boolean };
  launchBall: () => void;
  resetBall: () => void;
  triggerSkill: () => boolean;
}

interface PinballCanvasProps {
  tableHeight: TableHeightOption;
  seed: number;
  controlMode: ControlMode;
  autoFlipperBot: boolean;
  wireframe: boolean;
  debugEnabled: boolean;
  paused: boolean;
  stageBox: StageBox;
  onStageBoxChange: (box: StageBox) => void;
  onHudUpdate: (hud: RoomHudSnapshot) => void;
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

export const PinballCanvas = forwardRef<PinballCanvasHandle, PinballCanvasProps>(
  function PinballCanvas(
    {
      tableHeight,
      seed,
      controlMode,
      autoFlipperBot,
      wireframe,
      debugEnabled,
      paused,
      stageBox,
      onStageBoxChange,
      onHudUpdate,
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

    // Input state stored in refs for 0-latency 480Hz reading without React re-renders
    const leftPointersRef = useRef<Set<number>>(new Set());
    const rightPointersRef = useRef<Set<number>>(new Set());
    const oneHandPointersRef = useRef<Map<number, { startY: number; swiped: boolean }>>(new Map());
    const plungerPointerRef = useRef<{ id: number; downAt: number } | null>(null);
    const keyboardRef = useRef({ left: false, right: false, plunger: false });
    const quickLaunchRef = useRef(false);
    const controlModeRef = useRef<ControlMode>(controlMode);
    const autoFlipperBotRef = useRef<boolean>(autoFlipperBot);
    const wireframeRef = useRef<boolean>(wireframe);
    const onHudUpdateRef = useRef(onHudUpdate);
    const pausedRef = useRef(paused);

    const [localHud, setLocalHud] = useState<RoomHudSnapshot>(() => {
      const initial = createRoomSimulation(tableHeight, seed, {
        autoFlipperBot,
        wireframe,
        controlMode,
      });
      return getRoomHudSnapshot(initial);
    });

    controlModeRef.current = controlMode;
    autoFlipperBotRef.current = autoFlipperBot;
    wireframeRef.current = wireframe;
    onHudUpdateRef.current = onHudUpdate;
    pausedRef.current = paused;

    // Ensure offscreen glow cache exists once
    if (!glowCacheRef.current) {
      glowCacheRef.current = new OffscreenGlowCache(createHtmlOffscreenCanvas);
    }

    // Recreate room simulation when tableHeight or seed changes
    useEffect(() => {
      const sim = createRoomSimulation(tableHeight, seed, {
        autoFlipperBot: autoFlipperBotRef.current,
        wireframe: wireframeRef.current,
        controlMode: controlModeRef.current,
      });
      const effects = new HudEffectsRenderer();
      effectsRef.current = effects;
      simRef.current = sim;

      // Wire 60Hz flushed events to visual effects and Web Audio SFX
      const unsubEvents = sim.eventBus.subscribe((event) => {
        effects.onCombatEvent(event);
        switch (event.kind) {
          case 'flipper-press':
            audioEngine.playFlipperClick();
            break;
          case 'bumper-hit':
          case 'slingshot-hit':
            audioEngine.playBumperPop();
            break;
          case 'rollover-lit':
            audioEngine.playCoinChime();
            break;
          case 'enemy-hit':
            audioEngine.playEnemyHit(event.secondaryValue > 0);
            break;
          case 'enemy-defeated':
          case 'wave-cleared':
            audioEngine.playCaptureHeart();
            break;
          case 'ball-launched':
            audioEngine.playPlungerLaunch();
            break;
          case 'ball-drained':
            audioEngine.playDrainDrop();
            break;
          case 'skill-pulse':
            audioEngine.playCaptureHeart();
            break;
          default:
            break;
        }
      });

      const initialHud = getRoomHudSnapshot(sim);
      setLocalHud(initialHud);
      onHudUpdateRef.current(initialHud);

      return () => {
        unsubEvents();
      };
    }, [tableHeight, seed]);

    // Sync live debug/control flags into the active simulation without resetting ball state
    useEffect(() => {
      const sim = simRef.current;
      if (!sim) return;
      sim.autoFlipperBot = autoFlipperBot;
    }, [autoFlipperBot]);

    useEffect(() => {
      const sim = simRef.current;
      if (!sim) return;
      sim.wireframe = wireframe;
    }, [wireframe]);

    useEffect(() => {
      const sim = simRef.current;
      if (!sim) return;
      sim.controlMode = controlMode;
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

    // Desktop keyboard support for fast testing
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyZ') {
          keyboardRef.current.left = true;
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Slash') {
          keyboardRef.current.right = true;
        } else if (e.code === 'Space' || e.code === 'ArrowDown') {
          keyboardRef.current.plunger = true;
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

    // Clear active touches when paused (landscape guard or app backgrounded)
    useEffect(() => {
      if (paused) {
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

    // Keep canvas backing store synced with CSS size * min(dpr, 2)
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

    // Main requestAnimationFrame loop: real dt -> 480Hz accumulator -> 60Hz event flush -> Canvas draw -> 10Hz HUD sync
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

        const rawDt = Math.max(0, (now - lastTime) / 1000);
        lastTime = now;

        const isHidden = typeof document !== 'undefined' && document.hidden;
        if (!pausedRef.current && !isHidden) {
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
          );
        }

        // Throttle React HUD sync to 10Hz (every 100ms)
        if (now - lastHudSyncTime >= 100) {
          lastHudSyncTime = now;
          const snapshot = getRoomHudSnapshot(sim);
          setLocalHud(snapshot);
          onHudUpdate(snapshot);
        }
      };

      rafId = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [onHudUpdate]);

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
              autoFlipperBot,
              wireframe,
              controlMode,
              seed,
              paused: pausedRef.current,
              ball: null,
            };
          }
          const hud = getRoomHudSnapshot(sim);
          const { ball } = sim.world;
          return {
            fps: hud.fps,
            substeps: hud.substeps,
            tableHeight: sim.layout.height,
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
            enemiesRemaining: hud.enemiesRemaining,
            activeEnemyHp: hud.activeEnemyHp,
          };
        },
        getPressedState: () => {
          const sim = simRef.current;
          return {
            leftPressed: sim?.world.flippers.left.pressed ?? false,
            rightPressed: sim?.world.flippers.right.pressed ?? false,
          };
        },
        launchBall: () => {
          quickLaunchRef.current = true;
        },
        resetBall: () => {
          if (simRef.current) {
            resetRoomBall(simRef.current);
          }
        },
        triggerSkill: () => {
          if (!simRef.current) return false;
          const ok = triggerSkillPulse(simRef.current);
          if (ok) {
            const snap = getRoomHudSnapshot(simRef.current);
            setLocalHud(snap);
            onHudUpdate(snap);
          }
          return ok;
        },
      }),
      [autoFlipperBot, controlMode, onHudUpdate, seed, tableHeight, wireframe],
    );

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (pausedRef.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const sim = simRef.current;
      if (!sim) return;

      const rect = e.currentTarget.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const isRightHalf = localX >= rect.width * 0.5;

      if (controlModeRef.current === 'one-hand') {
        if (sim.world.ball.inLaunchLane && plungerPointerRef.current === null) {
          plungerPointerRef.current = { id: e.pointerId, downAt: performance.now() };
          return;
        }
        oneHandPointersRef.current.set(e.pointerId, { startY: e.clientY, swiped: false });
        return;
      }

      // Dual-thumb mode: right side auto-switches to plunger when ball is inside the launch lane
      if (isRightHalf) {
        if (sim.world.ball.inLaunchLane && plungerPointerRef.current === null) {
          plungerPointerRef.current = { id: e.pointerId, downAt: performance.now() };
        } else {
          rightPointersRef.current.add(e.pointerId);
        }
      } else {
        leftPointersRef.current.add(e.pointerId);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (controlModeRef.current !== 'one-hand') return;
      const entry = oneHandPointersRef.current.get(e.pointerId);
      if (!entry || entry.swiped) return;
      if (e.clientY - entry.startY < -48) {
        entry.swiped = true;
        if (simRef.current) {
          triggerSkillPulse(simRef.current);
        }
      }
    };

    const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
      leftPointersRef.current.delete(e.pointerId);
      rightPointersRef.current.delete(e.pointerId);
      oneHandPointersRef.current.delete(e.pointerId);

      const plungerPtr = plungerPointerRef.current;
      if (plungerPtr && plungerPtr.id === e.pointerId) {
        const heldMs = performance.now() - plungerPtr.downAt;
        plungerPointerRef.current = null;
        if (heldMs < 180) {
          quickLaunchRef.current = true;
        }
      }
    };

    const zoneLabel =
      localHud.lastShotZone === 'tip'
        ? zhCN.m1.shotZoneTip
        : localHud.lastShotZone === 'mid'
          ? zhCN.m1.shotZoneMid
          : localHud.lastShotZone === 'root'
            ? zhCN.m1.shotZoneRoot
            : '--';

    return (
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Compact ?debug=1 floating HUD strip (never steals Canvas height on iPhone SE) */}
        {debugEnabled && (
          <div
            data-testid="m1-debug-panel"
            className="pointer-events-auto absolute top-1.5 right-1.5 left-1.5 z-20 flex flex-wrap items-center justify-between gap-1 rounded-xl border border-[#ffbe55]/50 bg-[#23152a]/88 px-2 py-1 text-[10px] font-bold text-[#fff8ec] shadow-md backdrop-blur-sm"
          >
            <div className="flex items-center gap-1.5">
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

        {/* Aspect-fit playfield container */}
        <div
          ref={stageContainerRef}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-1.5"
        >
          <div
            className="relative overflow-hidden rounded-[22px] border-[3px] border-[#ffbe55]/85 bg-[#271931] shadow-[0_8px_24px_rgba(0,0,0,0.48)]"
            style={{ width: `${fittedW}px`, height: `${fittedH}px` }}
          >
            <canvas
              ref={canvasRef}
              data-testid="pinball-canvas"
              className="touch-canvas block h-full w-full"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUpOrCancel}
              onPointerCancel={handlePointerUpOrCancel}
            />

            {/* Non-blocking launch lane instruction pill */}
            {localHud.inLaunchLane && !autoFlipperBot && (
              <div className="pointer-events-none absolute right-2 bottom-16 left-2 flex justify-center">
                <span className="rounded-full border border-[#ffbe55]/70 bg-[#23152a]/85 px-3 py-1 text-[11px] font-extrabold text-[#ffbe55] shadow">
                  {controlMode === 'one-hand' ? zhCN.m1.launchHintOneHand : zhCN.m1.launchHintDual}
                </span>
              </div>
            )}

            {/* Subtle wave & height tag inside top-left of playfield */}
            <div className="pointer-events-none absolute top-2 left-2.5 flex items-center gap-1.5 text-[10px] font-extrabold text-[#fff8ec]/75">
              <span>W{localHud.wave}</span>
              <span>·</span>
              <span>
                {TABLE_WIDTH}×{tableHeight}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
