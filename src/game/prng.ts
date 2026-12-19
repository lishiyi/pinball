export interface SeededRng {
  /** Returns a deterministic float in [0, 1). */
  next: () => number;
  /** Returns a deterministic float in [min, max). */
  range: (min: number, max: number) => number;
  /** Returns a deterministic integer in [min, max] inclusive. */
  int: (min: number, max: number) => number;
  /** Returns current internal 32-bit state for debugging/snapshots. */
  getState: () => number;
}

/**
 * FNV-1a 32-bit string hash used for deterministic seed stream derivation.
 */
export function hashString32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Derives an isolated 32-bit PRNG seed for a specific run/floor/node/stream tuple
 * so combat rolls never perturb map or loot generation.
 */
export function deriveSeed(
  runSeed: number,
  floor: number,
  nodeId: string,
  streamKey: string,
): number {
  return hashString32(`${runSeed >>> 0}|f${floor}|${nodeId}|${streamKey}`);
}

/**
 * Mulberry32 deterministic PRNG. Pure, fast, and identical across platforms.
 */
export function createSeededRng(seed: number): SeededRng {
  let state = seed >>> 0;
  if (state === 0) state = 0x6d2b79f5;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    range: (min: number, max: number) => min + (max - min) * next(),
    int: (min: number, max: number) => Math.floor(min + (max - min + 1) * next()),
    getState: () => state,
  };
}
