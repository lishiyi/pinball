export type TopBannerPriority = 'normal' | 'high';

export interface TopBannerItem {
  readonly id: string;
  readonly text: string;
  readonly priority: TopBannerPriority;
  readonly durationMs: number;
}

export const DEFAULT_TOP_BANNER_DURATION_MS = 2400;

/**
 * Pure single-slot top HUD banner queue.
 * Guarantees at most 1 banner is active at any time, deduplicates identical text/id,
 * allows high-priority alerts to preempt normal banners, and dequeues remaining items FIFO.
 */
export class TopBannerQueue {
  private active: TopBannerItem | null = null;
  private remainingMs = 0;
  private readonly pending: TopBannerItem[] = [];

  getActive(): TopBannerItem | null {
    return this.active;
  }

  getPendingCount(): number {
    return this.pending.length;
  }

  getRemainingMs(): number {
    return this.remainingMs;
  }

  enqueue(
    id: string,
    text: string,
    options?: { priority?: TopBannerPriority; durationMs?: number },
  ): TopBannerItem | null {
    const trimmed = text.trim();
    if (!trimmed) return this.active;
    const priority: TopBannerPriority = options?.priority ?? 'normal';
    const durationMs = Math.max(400, options?.durationMs ?? DEFAULT_TOP_BANNER_DURATION_MS);

    // Deduplicate against currently displayed banner
    if (this.active && (this.active.id === id || this.active.text === trimmed)) {
      this.remainingMs = Math.max(this.remainingMs, durationMs);
      return this.active;
    }

    // Deduplicate against queued items
    for (let i = 0; i < this.pending.length; i += 1) {
      const existing = this.pending[i]!;
      if (existing.id === id || existing.text === trimmed) {
        if (priority === 'high' && existing.priority !== 'high') {
          this.pending.splice(i, 1);
          break;
        }
        return this.active;
      }
    }

    const item: TopBannerItem = { id, text: trimmed, priority, durationMs };

    if (!this.active) {
      this.active = item;
      this.remainingMs = item.durationMs;
      return this.active;
    }

    // High-priority banner preempts an active normal banner (re-queuing nothing for low-value tips)
    if (priority === 'high' && this.active.priority === 'normal') {
      this.active = item;
      this.remainingMs = item.durationMs;
      return this.active;
    }

    // Insert high-priority items ahead of normal queued items, FIFO within same priority
    if (priority === 'high') {
      const insertAt = this.pending.findIndex((p) => p.priority !== 'high');
      if (insertAt === -1) {
        this.pending.push(item);
      } else {
        this.pending.splice(insertAt, 0, item);
      }
    } else {
      this.pending.push(item);
    }

    return this.active;
  }

  advance(dtMs: number): TopBannerItem | null {
    if (!this.active || dtMs <= 0) return this.active;
    this.remainingMs -= dtMs;
    while (this.active && this.remainingMs <= 0) {
      const overflow = -this.remainingMs;
      const next = this.pending.shift() ?? null;
      this.active = next;
      if (!next) {
        this.remainingMs = 0;
        break;
      }
      this.remainingMs = next.durationMs - overflow;
    }
    return this.active;
  }

  dismissActive(): TopBannerItem | null {
    const next = this.pending.shift() ?? null;
    this.active = next;
    this.remainingMs = next ? next.durationMs : 0;
    return this.active;
  }

  clear(): void {
    this.active = null;
    this.remainingMs = 0;
    this.pending.length = 0;
  }
}
