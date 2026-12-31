export type CombatEventKind =
  | 'flipper-press'
  | 'flipper-hit'
  | 'bumper-hit'
  | 'slingshot-hit'
  | 'rollover-lit'
  | 'rollover-all-lit'
  | 'rail-arc'
  | 'enemy-hit'
  | 'enemy-break'
  | 'mercy-break'
  | 'enemy-attack'
  | 'enemy-defeated'
  | 'chest-opened'
  | 'capture-throw'
  | 'capture-success'
  | 'capture-fail'
  | 'capture-zone-open'
  | 'capture-zone-capture'
  | 'boss-summon'
  | 'wave-cleared'
  | 'stage-cleared'
  | 'room-cleared'
  | 'room-failed'
  | 'ball-launched'
  | 'ball-drained'
  | 'bubble-saved'
  | 'breeze-nudge'
  | 'table-nudge'
  | 'skill-pulse'
  | 'skill-ready'
  | 'skill-blocked'
  | 'kickback-save'
  | 'kickback-fired'
  | 'kickback-armed'
  | 'target-hit'
  | 'target-bank-cleared'
  | 'camp-hole-enter'
  | 'camp-hole-repeat'
  | 'camp-hole-prep'
  | 'camp-hole-eject'
  | 'skill-shot'
  | 'skill-shot-cycle'
  | 'deck-drop-safe'
  | 'mycelium-charge'
  | 'mycelium-burst'
  | 'guard-post-up'
  | 'rank-up'
  | 'multiball-start'
  | 'multiball-overflow'
  | 'squad-joined'
  | 'bond-stack-up'
  | 'full-squad-bonus'
  | 'echo-bumper-hit'
  | 'echo-bumper-burst'
  | 'pickup-mote'
  | 'spinner-tick'
  | 'overdrive-start'
  | 'cross-shot'
  | 'passive-proc'
  | 'pressure-plate-trigger'
  | 'curse-tile-spawn'
  | 'curse-tile-dispel'
  | 'curse-tile-explode'
  | 'brazier-lit'
  | 'ball-enchant-start'
  | 'enchant-proc'
  | 'dungeon-chest-spawn'
  | 'dungeon-chest-hit'
  | 'dungeon-chest-unseal'
  | 'prism-laser-fire'
  | 'gravity-well-pulse'
  | 'forge-anvil-hit'
  | 'forge-anvil-slam'
  | 'guard-post-counter'
  | 'ramp-enter'
  | 'ramp-reject'
  | 'ramp-complete'
  | 'vault-target-hit'
  | 'vault-gate-hit'
  | 'vault-gate-open'
  | 'vault-lock'
  | 'vault-multiball'
  | 'vault-jackpot'
  | 'vault-ball-saved'
  | 'vault-reset'
  | 'diverter-switch'
  | 'diverter-open'
  | 'diverter-deflect'
  | 'master-badge-lit'
  | 'wizard-mode-start'
  | 'wizard-ball-saved'
  | 'wizard-ball-dissipate'
  | 'wizard-mode-end'
  | 'ballista-load'
  | 'ballista-fire'
  | 'ballista-pierce-hit'
  | 'saucer-capture'
  | 'saucer-eject'
  | 'lower-launch-divert'
  | 'belfry-phase-change'
  | 'belfry-armor-break'
  | 'belfry-interference'
  | 'belfry-breach-open'
  | 'belfry-breach-hit'
  | 'belfry-dual-ball'
  | 'belfry-fixture-shatter'
  | 'belfry-fixture-rise'
  | 'belfry-sawtooth-clash';

export interface CombatEventSlot {
  kind: CombatEventKind;
  x: number;
  y: number;
  value: number;
  secondaryValue: number;
  targetId: string;
}

export type CombatEventListener = (event: Readonly<CombatEventSlot>) => void;

const DEFAULT_BUFFER_CAPACITY = 128;

/**
 * Pre-allocated zero-GC frame event buffer.
 * 480Hz physics substeps write into existing slots without allocating objects;
 * once per 60Hz render frame, `flush` dispatches accumulated events to listeners.
 */
export class CombatEventBus {
  private readonly slots: CombatEventSlot[];
  private count = 0;
  private readonly listeners = new Set<CombatEventListener>();

  constructor(capacity = DEFAULT_BUFFER_CAPACITY) {
    this.slots = [];
    for (let i = 0; i < capacity; i += 1) {
      this.slots.push({
        kind: 'bumper-hit',
        x: 0,
        y: 0,
        value: 0,
        secondaryValue: 0,
        targetId: '',
      });
    }
  }

  subscribe(listener: CombatEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Zero-allocation write safe for 480Hz substeps. */
  push(
    kind: CombatEventKind,
    x: number,
    y: number,
    value = 0,
    secondaryValue = 0,
    targetId = '',
  ): void {
    if (this.count >= this.slots.length) return;
    const slot = this.slots[this.count]!;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.value = value;
    slot.secondaryValue = secondaryValue;
    slot.targetId = targetId;
    this.count += 1;
  }

  /** Dispatches all buffered events at the end of a render frame and resets the cursor. */
  flush(): number {
    const flushed = this.count;
    for (let i = 0; i < flushed; i += 1) {
      const slot = this.slots[i]!;
      for (const listener of this.listeners) {
        listener(slot);
      }
    }
    this.count = 0;
    return flushed;
  }

  clear(): void {
    this.count = 0;
  }

  getPendingCount(): number {
    return this.count;
  }
}
