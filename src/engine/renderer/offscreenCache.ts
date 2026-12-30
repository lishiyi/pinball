export interface OffscreenCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
}

export type CanvasFactory = (width: number, height: number) => OffscreenCanvasLike | null;

const MAX_CACHE_ENTRIES = 96;

function safeHexAlpha(color: string, alphaHex: string): string {
  return color.startsWith('#') && color.length === 7 ? `${color}${alphaHex}` : color;
}

/**
 * Pre-rendered offscreen radial glow, halo ring, and star-sparkle sprite cache.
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

  private remember(key: string, canvas: OffscreenCanvasLike): OffscreenCanvasLike {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = this.cache.get(oldestKey);
        this.cache.delete(oldestKey);
        if (evicted) {
          evicted.width = 0;
          evicted.height = 0;
        }
      }
    }
    this.cache.set(key, canvas);
    return canvas;
  }

  getGlowSprite(color: string, radius: number, alpha = 0.65): OffscreenCanvasLike | null {
    // Quantize to 2px buckets to maximize cache reuse across animated radii
    const quantizedR = Math.max(8, Math.round(radius / 2) * 2);
    const key = `glow|${color}|${quantizedR}|${alpha.toFixed(2)}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = quantizedR * 2;
    const canvas = this.createCanvas(size, size);
    if (!canvas) return null;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    const grad = ctx.createRadialGradient(
      quantizedR,
      quantizedR,
      quantizedR * 0.08,
      quantizedR,
      quantizedR,
      quantizedR,
    );
    grad.addColorStop(0, color);
    grad.addColorStop(0.32, color);
    grad.addColorStop(0.68, safeHexAlpha(color, '55'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(quantizedR, quantizedR, quantizedR, 0, Math.PI * 2);
    ctx.fill();

    return this.remember(key, canvas);
  }

  /**
   * Pre-rendered soft glowing ring for boss halos, Rank emblems, and shockwaves.
   */
  getRingSprite(color: string, radius: number, thickness = 3): OffscreenCanvasLike | null {
    const quantizedR = Math.max(12, Math.round(radius / 2) * 2);
    const qThick = Math.max(1.5, Math.round(thickness * 2) / 2);
    const key = `ring|${color}|${quantizedR}|${qThick}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const pad = Math.ceil(qThick * 2.5);
    const half = quantizedR + pad;
    const size = half * 2;
    const canvas = this.createCanvas(size, size);
    if (!canvas) return null;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    // Soft outer bloom stroke (layered translucent strokes instead of shadowBlur)
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(half, half, quantizedR, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = qThick * 3.2;
    ctx.stroke();

    ctx.globalAlpha = 0.45;
    ctx.lineWidth = qThick * 1.8;
    ctx.stroke();

    ctx.globalAlpha = 0.95;
    ctx.lineWidth = qThick;
    ctx.stroke();

    return this.remember(key, canvas);
  }

  /**
   * Pre-rendered 4-point storybook star sparkle sprite (zero per-frame shadowBlur).
   */
  getSparkleSprite(color: string, radius: number): OffscreenCanvasLike | null {
    const quantizedR = Math.max(6, Math.round(radius / 2) * 2);
    const key = `sparkle|${color}|${quantizedR}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = quantizedR * 2;
    const canvas = this.createCanvas(size, size);
    if (!canvas) return null;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    // Subtle soft glow backing
    const grad = ctx.createRadialGradient(
      quantizedR,
      quantizedR,
      1,
      quantizedR,
      quantizedR,
      quantizedR,
    );
    grad.addColorStop(0, color);
    grad.addColorStop(0.45, safeHexAlpha(color, '66'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(quantizedR, quantizedR, quantizedR, 0, Math.PI * 2);
    ctx.fill();

    // Crisp 4-point star diamond
    const outer = quantizedR * 0.86;
    const inner = quantizedR * 0.22;
    ctx.fillStyle = '#fff8ec';
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * i) / 4;
      const dist = i % 2 === 0 ? outer : inner;
      const px = quantizedR + Math.cos(a) * dist;
      const py = quantizedR + Math.sin(a) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    return this.remember(key, canvas);
  }

  /**
   * Pre-baked lightweight 64x64 radial soft-circle glow sprite keyed solely by color.
   * Designed for ultra-cheap additive ('lighter') GI light bleed & bloom via drawImage.
   */
  getSoftGlowSprite(color: string): OffscreenCanvasLike | null {
    const key = `soft64|${color}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 64;
    const half = 32;
    const canvas = this.createCanvas(size, size);
    if (!canvas) return null;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
    grad.addColorStop(0, color);
    grad.addColorStop(0.28, safeHexAlpha(color, 'cc'));
    grad.addColorStop(0.6, safeHexAlpha(color, '44'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, half, 0, Math.PI * 2);
    ctx.fill();

    return this.remember(key, canvas);
  }

  /**
   * Pre-warms core 64x64 soft radial glow sprites for a table palette + warm white + danger red.
   */
  prewarmSoftGlows(colors: readonly string[]): void {
    for (let i = 0; i < colors.length; i += 1) {
      this.getSoftGlowSprite(colors[i]!);
    }
  }

  getEntryCount(): number {
    return this.cache.size;
  }

  clear(): void {
    for (const canvas of this.cache.values()) {
      canvas.width = 0;
      canvas.height = 0;
    }
    this.cache.clear();
  }
}

export function drawAdditiveGlow(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
): void {
  if (alpha <= 0.01 || radius <= 0.5) return;
  const sprite = glowCache.getSoftGlowSprite(color);
  if (!sprite) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite as CanvasImageSource, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

export function drawCachedGlow(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
  spriteAlpha = 0.8,
): void {
  if (alpha <= 0.01) return;
  const sprite = glowCache.getGlowSprite(color, radius, spriteAlpha);
  if (!sprite) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite as CanvasImageSource, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

export function drawCachedRingGlow(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
  thickness = 2.5,
): void {
  if (alpha <= 0.01) return;
  const sprite = glowCache.getRingSprite(color, radius, thickness);
  if (!sprite) return;
  const half = sprite.width / 2;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite as CanvasImageSource, x - half, y - half, sprite.width, sprite.height);
  ctx.restore();
}

export function drawCachedSparkle(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  const sprite = glowCache.getSparkleSprite(color, Math.max(6, Math.round(radius)));
  if (!sprite) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite as CanvasImageSource, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}
