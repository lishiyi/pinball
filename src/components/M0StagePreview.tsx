import { useEffect, useRef } from 'react';
import type { TableHeightOption } from '../game/debugProbe';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';

export const TABLE_WIDTH = 360;
const HEIGHT_OPTIONS: readonly TableHeightOption[] = [540, 600, 640, 660];

export interface StageBox {
  width: number;
  height: number;
}

interface M0StagePreviewProps {
  tableHeight: TableHeightOption;
  stageBox: StageBox;
  leftPressed: boolean;
  rightPressed: boolean;
  onSelectTableHeight: (height: TableHeightOption) => void;
  onStageBoxChange: (box: StageBox) => void;
  onLeftPressedChange: (pressed: boolean) => void;
  onRightPressedChange: (pressed: boolean) => void;
}

export function computeAspectFit(stageBox: StageBox, tableHeight: TableHeightOption) {
  const scale = Math.min(stageBox.width / TABLE_WIDTH, stageBox.height / tableHeight);
  const fittedW = Math.floor(TABLE_WIDTH * scale);
  const fittedH = Math.floor(tableHeight * scale);
  return { scale, fittedW, fittedH };
}

export function M0StagePreview({
  tableHeight,
  stageBox,
  leftPressed,
  rightPressed,
  onSelectTableHeight,
  onStageBoxChange,
  onLeftPressedChange,
  onRightPressedChange,
}: M0StagePreviewProps) {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const leftPointersRef = useRef<Set<number>>(new Set());
  const rightPointersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const node = stageContainerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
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

  const { scale, fittedW, fittedH } = computeAspectFit(stageBox, tableHeight);

  const handleZonePointerDown = (
    side: 'left' | 'right',
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const set = side === 'left' ? leftPointersRef.current : rightPointersRef.current;
    const wasEmpty = set.size === 0;
    set.add(event.pointerId);
    if (side === 'left') onLeftPressedChange(true);
    else onRightPressedChange(true);
    if (wasEmpty) {
      audioEngine.playFlipperClick();
    }
  };

  const handleZonePointerUp = (
    side: 'left' | 'right',
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    const set = side === 'left' ? leftPointersRef.current : rightPointersRef.current;
    set.delete(event.pointerId);
    if (side === 'left') onLeftPressedChange(set.size > 0);
    else onRightPressedChange(set.size > 0);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col px-2 pt-2">
      <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-bold text-[#f7ebd4]/90">
          台面尺寸: 360×{tableHeight} (缩放 {scale.toFixed(2)}×)
        </span>
        <div className="flex gap-1">
          {HEIGHT_OPTIONS.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => onSelectTableHeight(h)}
              className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold ${
                tableHeight === h
                  ? 'border-[#ffbe55] bg-[#ffbe55] text-[#23152a]'
                  : 'border-white/25 bg-white/10 text-[#fff8ec]'
              }`}
            >
              {h}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={stageContainerRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
      >
        <div
          className="touch-canvas relative flex flex-col justify-between overflow-hidden rounded-[22px] border-[3px] border-[#ffbe55]/85 bg-gradient-to-b from-[#3d294a] via-[#342240] to-[#271931] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
          style={{ width: `${fittedW}px`, height: `${fittedH}px` }}
        >
          <div className="pointer-events-none px-3 pt-3 text-center">
            <span className="inline-block rounded-full bg-[#5bd1a4]/20 px-2.5 py-0.5 text-[10px] font-extrabold text-[#5bd1a4]">
              等比内接安全框 · {fittedW}×{fittedH}px
            </span>
            <p className="mt-1.5 text-[10px] leading-relaxed text-[#f7ebd4]/80">
              {zhCN.m0.stagePreviewHint}
            </p>
          </div>

          {/* Decorative bumper preview button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onPointerDown={() => audioEngine.playBumperPop()}
              className="sticker-btn flex h-16 w-16 items-center justify-center rounded-full bg-[#ff7b6b] text-2xl shadow-[0_4px_0_#462c49]"
              aria-label="测试蘑菇弹跳器"
            >
              🍄
            </button>
          </div>

          {/* Dual-thumb touch test zones (touch-action: none) */}
          <div className="grid h-28 grid-cols-2 gap-2 p-2.5">
            <div
              onPointerDown={(e) => handleZonePointerDown('left', e)}
              onPointerUp={(e) => handleZonePointerUp('left', e)}
              onPointerCancel={(e) => handleZonePointerUp('left', e)}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 text-center text-[11px] font-extrabold transition-colors ${
                leftPressed
                  ? 'border-[#ffbe55] bg-[#ffbe55]/30 text-[#fff8ec]'
                  : 'border-dashed border-white/25 bg-white/5 text-[#f7ebd4]/80'
              }`}
            >
              <span>⬅️ {zhCN.m0.leftZone}</span>
              <span className="mt-0.5 text-[10px] opacity-80">
                {leftPressed ? '抬板中 (托球)' : '按住测试'}
              </span>
            </div>
            <div
              onPointerDown={(e) => handleZonePointerDown('right', e)}
              onPointerUp={(e) => handleZonePointerUp('right', e)}
              onPointerCancel={(e) => handleZonePointerUp('right', e)}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 text-center text-[11px] font-extrabold transition-colors ${
                rightPressed
                  ? 'border-[#5bd1a4] bg-[#5bd1a4]/30 text-[#fff8ec]'
                  : 'border-dashed border-white/25 bg-white/5 text-[#f7ebd4]/80'
              }`}
            >
              <span>{zhCN.m0.rightZone} ➡️</span>
              <span className="mt-0.5 text-[10px] opacity-80">
                {rightPressed ? '抬板中 (托球)' : '按住测试'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
