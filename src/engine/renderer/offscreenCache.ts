export interface OffscreenCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
}

export type CanvasFactory = (width: number, height: number) => OffscreenCanvasLike | null;

/**
 * Pre-rendered offscreen radial glow sprite cache.
 * Eliminates per-frame `shadowBlur` and `ctx.filter` for locked 60fps performance on iPhone Safari/PWA.
 */
export class OffscreenGlowCache {
  private readonly cache = new Map<string, OffscreenCanvasLike>();
  private readonly createCanvas: CanvasFactory;

  constructor(createCanvas?: CanvasFactory) {
    this.createCanvas =
      createCanvas ??
      ((width: number, height: number) => {
        if (typeof OffscreenCanvas !== 'undefined') {
          return new OffscreenCanvas(width, height);
        }
        return null;
      });
  }

  getGlowSprite(color: string, radius: number, alpha = 0.65): OffscreenCanvasLike | null {
    const quantizedR = Math.max(8, Math.round(radius));
    const key = `${color}|${quantizedR}|${alpha.toFixed(2)}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = quantizedR * 2;
    const canvas = this.createCanvas(size, size);
    if (!canvas) return null;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createRadialGradient(
      quantizedR,
      quantizedR,
      quantizedR * 0.12,
      quantizedR,
      quantizedR,
      quantizedR,
    );
    grad.addColorStop(0, color);
    grad.addColorStop(0.45, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(quantizedR, quantizedR, quantizedR, 0, Math.PI * 2);
    ctx.fill();

    this.cache.set(key, canvas);
    return canvas;
  }

  clear(): void {
    this.cache.clear();
  }
}
