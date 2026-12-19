import type { MapNodeType } from '../data/biomes';
import { getCreature } from '../data/creatures';
import { getRelic } from '../data/relics';
import { type FloorMapNode, getSelectableNodeIds } from '../game/mapGenerator';
import type { ActiveRunState } from '../game/saveMigrations';
import { zhCN } from '../locales/zh-CN';
import { audioEngine } from '../platform/audio';
import { CreatureBadge } from './CreatureBadge';

interface DungeonMapViewProps {
  run: ActiveRunState;
  onSelectNode: (node: FloorMapNode) => void;
  onReturnHome: () => void;
}

const NODE_META: Record<
  MapNodeType,
  { readonly icon: string; readonly bg: string; readonly ring: string }
> = {
  normal: { icon: '⚔️', bg: '#fff8ec', ring: '#5bd1a4' },
  elite: { icon: '💎', bg: '#ffe3ec', ring: '#ff7b6b' },
  treasure: { icon: '🎁', bg: '#fff3c7', ring: '#ffbe55' },
  bonfire: { icon: '🔥', bg: '#ffe7d4', ring: '#ff9452' },
  boss: { icon: '👑', bg: '#ffd6d0', ring: '#ff5d5d' },
};

function getNodeCenterX(col: number, colCount: number): number {
  if (colCount <= 1) return 150;
  if (colCount === 2) return col === 0 ? 85 : 215;
  return col === 0 ? 55 : col === 1 ? 150 : 245;
}

function getStepCenterY(step: number): number {
  // Step 5 (Boss) at top, Step 1 (Start) at bottom
  return 44 + (5 - step) * 82;
}

export function DungeonMapView({ run, onSelectNode, onReturnHome }: DungeonMapViewProps) {
  const selectableIds = new Set(getSelectableNodeIds(run.map, run.lastClearedNodeId));
  const clearedIds = new Set(run.clearedNodeIds);

  // Build SVG edge segments between steps
  const edges: { from: FloorMapNode; to: FloorMapNode; active: boolean }[] = [];
  for (const stepNodes of run.map.steps) {
    for (const node of stepNodes) {
      for (const nextId of node.nextIds) {
        const nextNode = run.map.nodesById[nextId];
        if (!nextNode) continue;
        const active =
          (run.lastClearedNodeId === node.id && selectableIds.has(nextId)) ||
          (clearedIds.has(node.id) && clearedIds.has(nextId));
        edges.push({ from: node, to: nextNode, active });
      }
    }
  }

  return (
    <div
      data-testid="dungeon-map-view"
      className="touch-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-2.5"
    >
      {/* Floor Banner & Run Status */}
      <div className="flex items-center justify-between rounded-2xl border border-white/15 bg-[#3b2747] px-3 py-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-extrabold text-[#fff8ec]">🍄 {zhCN.m2.mapTitle}</h2>
          <p className="text-[10px] font-semibold text-[#f7ebd4]/75">{zhCN.m2.mapNextHint}</p>
        </div>
        <button
          type="button"
          onClick={onReturnHome}
          className="sticker-btn shrink-0 bg-[#fff8ec] px-2.5 py-1 text-[11px] font-extrabold text-[#462c49]"
        >
          回营地
        </button>
      </div>

      {/* Squad & Relics Compact Strip */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#24182c] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          {run.squad.map((id) => (
            <div
              key={id}
              className="flex items-center gap-1 rounded-full bg-[#3b2747] pr-2 pl-1 py-0.5"
            >
              <CreatureBadge creatureId={id} size={22} />
              <span className="text-[10px] font-bold text-[#fff8ec]">
                {getCreature(id).name}
                <span className="ml-0.5 text-[#ffbe55]">Lv{run.skillLevels[id] ?? 1}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-1 text-xs">
          {run.relicIds.length === 0 ? (
            <span className="text-[10px] text-[#f7ebd4]/55">{zhCN.m2.mapRelicsEmpty}</span>
          ) : (
            run.relicIds.map((rid) => {
              const r = getRelic(rid);
              return (
                <span
                  key={rid}
                  title={r?.name}
                  className="rounded-md bg-[#3b2747] px-1.5 py-0.5 text-xs"
                >
                  {r?.icon ?? '✨'}
                </span>
              );
            })
          )}
        </div>
      </div>

      {/* Interactive 5-Step Branching Storybook Map */}
      <div className="relative mx-auto w-full max-w-[336px] rounded-3xl border-2 border-[#ffbe55]/45 bg-[#24182c]/90 p-2 shadow-inner">
        <div className="relative mx-auto h-[420px] w-[300px]">
          <svg
            width="300"
            height="420"
            viewBox="0 0 300 420"
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
          >
            {edges.map(({ from, to, active }) => (
              <line
                key={`${from.id}-${to.id}`}
                x1={getNodeCenterX(from.col, from.colCount)}
                y1={getStepCenterY(from.step)}
                x2={getNodeCenterX(to.col, to.colCount)}
                y2={getStepCenterY(to.step)}
                stroke={active ? '#ffbe55' : 'rgba(255, 248, 236, 0.25)'}
                strokeWidth={active ? 4 : 2.5}
                strokeDasharray={active ? undefined : '6 5'}
                strokeLinecap="round"
              />
            ))}
          </svg>

          {run.map.steps.flatMap((stepNodes) =>
            stepNodes.map((node) => {
              const meta = NODE_META[node.type];
              const isSelectable = selectableIds.has(node.id);
              const isCleared = clearedIds.has(node.id);
              const cx = getNodeCenterX(node.col, node.colCount);
              const cy = getStepCenterY(node.step);

              return (
                <button
                  key={node.id}
                  type="button"
                  disabled={!isSelectable}
                  data-testid={`map-node-${node.id}`}
                  data-node-type={node.type}
                  data-selectable={isSelectable ? 'true' : 'false'}
                  onClick={() => {
                    if (!isSelectable) return;
                    void audioEngine.unlock();
                    audioEngine.playFlipperClick();
                    onSelectNode(node);
                  }}
                  style={{
                    left: `${cx}px`,
                    top: `${cy}px`,
                    backgroundColor: isCleared ? '#5bd1a4' : meta.bg,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center rounded-2xl border-2 border-[#462c49] px-2 py-1 text-[#462c49] shadow-[0_3px_0_#462c49] transition-transform ${
                    node.type === 'boss' ? 'w-[128px] py-1.5' : 'w-[84px]'
                  } ${
                    isSelectable
                      ? 'ring-4 ring-[#ffbe55] scale-105 cursor-pointer'
                      : isCleared
                        ? 'opacity-90'
                        : 'opacity-55 cursor-not-allowed'
                  }`}
                >
                  <span className="text-base leading-none">{isCleared ? '✅' : meta.icon}</span>
                  <span className="mt-0.5 text-[10px] font-extrabold leading-tight">
                    {zhCN.m2.nodeLabels[node.type]}
                  </span>
                </button>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}
