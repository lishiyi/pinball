/**
 * Zero-GC fixed-ring-buffer frame performance tracker for M2.5a Standalone telemetry.
 * Measures frame work time (physics + render) and frame-to-frame delta time P95.
 */
export class FramePerfTracker {
  private readonly capacity: number;
  private readonly workSamples: Float64Array;
  private readonly deltaSamples: Float64Array;
  private readonly scratch: Float64Array;
  private workCount = 0;
  private workCursor = 0;
  private deltaCount = 0;
  private deltaCursor = 0;

  constructor(capacity = 180) {
    this.capacity = capacity;
    this.workSamples = new Float64Array(capacity);
    this.deltaSamples = new Float64Array(capacity);
    this.scratch = new Float64Array(capacity);
  }

  recordWorkMs(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.workSamples[this.workCursor] = ms;
    this.workCursor = (this.workCursor + 1) % this.capacity;
    if (this.workCount < this.capacity) this.workCount += 1;
  }

  recordDeltaMs(ms: number): void {
    // Ignore tab-switch / pause gaps > 250ms so P95 reflects active frame pacing
    if (!Number.isFinite(ms) || ms <= 0 || ms > 250) return;
    this.deltaSamples[this.deltaCursor] = ms;
    this.deltaCursor = (this.deltaCursor + 1) % this.capacity;
    if (this.deltaCount < this.capacity) this.deltaCount += 1;
  }

  reset(): void {
    this.workCount = 0;
    this.workCursor = 0;
    this.deltaCount = 0;
    this.deltaCursor = 0;
  }

  private computeP95(buf: Float64Array, count: number): number {
    if (count === 0) return 0;
    for (let i = 0; i < count; i += 1) {
      this.scratch[i] = buf[i]!;
    }
    const slice = this.scratch.subarray(0, count);
    slice.sort();
    const idx = Math.min(count - 1, Math.floor(count * 0.95));
    return Number(slice[idx]!.toFixed(2));
  }

  getWorkP95Ms(): number {
    return this.computeP95(this.workSamples, this.workCount);
  }

  getDeltaP95Ms(): number {
    return this.computeP95(this.deltaSamples, this.deltaCount);
  }
}
