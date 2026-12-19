import type { MapNodeType } from '../data/biomes';
import { createSeededRng, deriveSeed } from './prng';

export interface FloorMapNode {
  readonly id: string;
  readonly floor: number;
  readonly step: number; // 1..5
  readonly col: number; // 0..2
  readonly colCount: number;
  readonly type: MapNodeType;
  readonly variantIndex: number;
  readonly nextIds: readonly string[];
}

export interface FloorMap {
  readonly floor: number;
  readonly seed: number;
  readonly steps: readonly (readonly FloorMapNode[])[];
  readonly nodesById: Readonly<Record<string, FloorMapNode>>;
}

function connectColumns(
  fromCount: number,
  toCount: number,
  rngNext: () => number,
  mandatoryToIndex?: number,
): number[][] {
  const edges: Set<number>[] = Array.from({ length: fromCount }, () => new Set<number>());

  // Ensure monotonic non-crossing primary mapping covering all source nodes
  for (let i = 0; i < fromCount; i += 1) {
    const mapped =
      fromCount === 1 ? 0 : Math.round((i / (fromCount - 1)) * Math.max(0, toCount - 1));
    edges[i]!.add(mapped);

    // Optional adjacent branch for rich choices
    if (toCount > 1 && rngNext() < 0.65) {
      const neighbor = mapped + (rngNext() < 0.5 ? -1 : 1);
      if (neighbor >= 0 && neighbor < toCount) {
        edges[i]!.add(neighbor);
      }
    }
  }

  // Ensure every target node in next step has at least 1 incoming edge
  for (let j = 0; j < toCount; j += 1) {
    const hasIncoming = edges.some((set) => set.has(j));
    if (!hasIncoming) {
      const nearestSrc =
        toCount === 1 ? 0 : Math.round((j / (toCount - 1)) * Math.max(0, fromCount - 1));
      edges[nearestSrc]!.add(j);
    }
  }

  // Guarantee every source node can reach mandatoryToIndex (used for Step 4 Bonfire rule)
  if (mandatoryToIndex !== undefined && mandatoryToIndex >= 0 && mandatoryToIndex < toCount) {
    for (let i = 0; i < fromCount; i += 1) {
      edges[i]!.add(mandatoryToIndex);
    }
  }

  return edges.map((set) => Array.from(set).sort((a, b) => a - b));
}

/**
 * Generates a deterministic 5-step branching dungeon floor map obeying PLAN.md §5:
 * - Step 1: 2 entrance nodes, all 'normal'
 * - Step 2: 2–3 nodes, normal + at most 1 'treasure' (total treasure <= 1 across floor)
 * - Step 3: 2–3 nodes, unlocks 'elite' (>= 1 elite, never earlier than step 3)
 * - Step 4: 2–3 nodes, guarantees every reachable path can enter at least 1 'bonfire'
 * - Step 5: 1 converging 'boss' node
 */
export function generateFloorMap(runSeed: number, floor: number): FloorMap {
  const mapSeed = deriveSeed(runSeed, floor, 'map', 'graph');
  const rng = createSeededRng(mapSeed);

  const stepCounts: readonly number[] = [2, rng.int(2, 3), rng.int(2, 3), rng.int(2, 3), 1];

  let treasurePlaced = false;
  const rawSteps: {
    id: string;
    step: number;
    col: number;
    colCount: number;
    type: MapNodeType;
    variantIndex: number;
  }[][] = [];

  // Step 1: 2 normal rooms
  rawSteps.push(
    Array.from({ length: stepCounts[0]! }, (_, col) => ({
      id: `f${floor}-s1-c${col}`,
      step: 1,
      col,
      colCount: stepCounts[0]!,
      type: 'normal' as const,
      variantIndex: rng.int(0, 99),
    })),
  );

  // Step 2: normal + at most 1 treasure
  const s2Count = stepCounts[1]!;
  const placeTreasureInS2 = rng.next() < 0.6;
  const s2TreasureCol = placeTreasureInS2 ? rng.int(0, s2Count - 1) : -1;
  if (placeTreasureInS2) treasurePlaced = true;
  rawSteps.push(
    Array.from({ length: s2Count }, (_, col) => ({
      id: `f${floor}-s2-c${col}`,
      step: 2,
      col,
      colCount: s2Count,
      type: col === s2TreasureCol ? ('treasure' as const) : ('normal' as const),
      variantIndex: rng.int(0, 99),
    })),
  );

  // Step 3: unlocks elite (>= 1 elite), optional treasure if not yet placed
  const s3Count = stepCounts[2]!;
  const eliteCol = rng.int(0, s3Count - 1);
  let s3TreasureCol = -1;
  if (!treasurePlaced && s3Count >= 2 && rng.next() < 0.75) {
    const candidates = Array.from({ length: s3Count }, (_, c) => c).filter((c) => c !== eliteCol);
    s3TreasureCol = candidates[rng.int(0, candidates.length - 1)]!;
    treasurePlaced = true;
  }
  rawSteps.push(
    Array.from({ length: s3Count }, (_, col) => {
      let type: MapNodeType = 'normal';
      if (col === eliteCol) type = 'elite';
      else if (col === s3TreasureCol) type = 'treasure';
      return {
        id: `f${floor}-s3-c${col}`,
        step: 3,
        col,
        colCount: s3Count,
        type,
        variantIndex: rng.int(0, 99),
      };
    }),
  );

  // Step 4: guaranteed reachable bonfire (center slot for 3 nodes, chosen slot for 2 nodes)
  const s4Count = stepCounts[3]!;
  const bonfireCol = s4Count === 3 ? 1 : rng.int(0, s4Count - 1);
  rawSteps.push(
    Array.from({ length: s4Count }, (_, col) => ({
      id: `f${floor}-s4-c${col}`,
      step: 4,
      col,
      colCount: s4Count,
      type:
        col === bonfireCol
          ? ('bonfire' as const)
          : rng.next() < 0.45
            ? ('elite' as const)
            : ('normal' as const),
      variantIndex: rng.int(0, 99),
    })),
  );

  // Step 5: single converging Boss
  rawSteps.push([
    {
      id: `f${floor}-s5-c0`,
      step: 5,
      col: 0,
      colCount: 1,
      type: 'boss' as const,
      variantIndex: 0,
    },
  ]);

  // Connect steps 1->2, 2->3, 3->4 (mandatory bonfire edge!), 4->5 (all to boss)
  const adjacency: number[][][] = [
    connectColumns(stepCounts[0]!, stepCounts[1]!, rng.next),
    connectColumns(stepCounts[1]!, stepCounts[2]!, rng.next),
    connectColumns(stepCounts[2]!, stepCounts[3]!, rng.next, bonfireCol),
    Array.from({ length: stepCounts[3]! }, () => [0]),
  ];

  const nodesById: Record<string, FloorMapNode> = {};
  const steps: FloorMapNode[][] = rawSteps.map((stepNodes, stepIdx) =>
    stepNodes.map((raw, colIdx) => {
      const nextCols = stepIdx < 4 ? adjacency[stepIdx]![colIdx]! : [];
      const nextIds = nextCols.map((nc) => rawSteps[stepIdx + 1]![nc]!.id);
      const node: FloorMapNode = {
        id: raw.id,
        floor,
        step: raw.step,
        col: raw.col,
        colCount: raw.colCount,
        type: raw.type,
        variantIndex: raw.variantIndex,
        nextIds,
      };
      nodesById[node.id] = node;
      return node;
    }),
  );

  return {
    floor,
    seed: mapSeed,
    steps,
    nodesById,
  };
}

/**
 * Returns the node IDs currently selectable on the map.
 * Before clearing any node on this floor, all Step 1 entrance nodes are selectable.
 */
export function getSelectableNodeIds(map: FloorMap, lastClearedNodeId: string | null): string[] {
  if (!lastClearedNodeId) {
    return (map.steps[0] ?? []).map((n) => n.id);
  }
  const node = map.nodesById[lastClearedNodeId];
  return node ? [...node.nextIds] : [];
}
