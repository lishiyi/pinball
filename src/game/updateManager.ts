import {
  buildVersionedMediaPath,
  normalizeRelativeAssetPath,
  type VersionManifest,
} from './swDelta';

export type UpdatePath = 'none' | 'delta' | 'sw-waiting';

export interface SyncStats {
  downloadedChunks: number;
  skippedChunks: number;
  downloadedMedia: number;
  skippedMedia: number;
}

export interface UpdateState {
  swSupported: boolean;
  swRegistered: boolean;
  swControlling: boolean;
  currentBuildId: string | null;
  remoteBuildId: string | null;
  updateReady: boolean;
  updatePath: UpdatePath;
  bannerVisible: boolean;
  inCombat: boolean;
  checking: boolean;
  applying: boolean;
  lastCheckedAt: string | null;
  lastSyncStats: SyncStats | null;
  lastPruneSummary: string | null;
  storagePersisted: boolean | null;
}

type Listener = (state: UpdateState) => void;

const CHECK_THROTTLE_MS = 30_000;
const CONTROLLER_CHANGE_TIMEOUT_MS = 1_200;
export const PRELOAD_RELOAD_GUARD_KEY = 'pokopinball:preload-reload-at';
export const PRELOAD_RELOAD_COOLDOWN_MS = 30_000;

/**
 * Prevents infinite reload loops when a lazy chunk persistently fails to load
 * (e.g. offline cold start or stale CDN). Allows at most one automatic reload
 * per cooldown window in the current tab session.
 */
export function tryConsumePreloadReloadGuard(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  now = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(PRELOAD_RELOAD_GUARD_KEY);
    if (raw !== null) {
      const last = Number(raw);
      if (Number.isFinite(last) && now - last < PRELOAD_RELOAD_COOLDOWN_MS) {
        return false;
      }
    }
    storage.setItem(PRELOAD_RELOAD_GUARD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

class UpdateManager {
  private state: UpdateState = {
    swSupported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    swRegistered: false,
    swControlling:
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller),
    currentBuildId: null,
    remoteBuildId: null,
    updateReady: false,
    updatePath: 'none',
    bannerVisible: false,
    inCombat: false,
    checking: false,
    applying: false,
    lastCheckedAt: null,
    lastSyncStats: null,
    lastPruneSummary: null,
    storagePersisted: null,
  };

  private currentManifest: VersionManifest | null = null;
  private registration: ServiceWorkerRegistration | null = null;
  private listeners = new Set<Listener>();
  private lastCheckEpoch = 0;
  private initialized = false;
  private beforeReloadHooks = new Set<() => Promise<void> | void>();

  getState(): UpdateState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  registerBeforeReloadHook(hook: () => Promise<void> | void): () => void {
    this.beforeReloadHooks.add(hook);
    return () => {
      this.beforeReloadHooks.delete(hook);
    };
  }

  private setState(patch: Partial<UpdateState>): void {
    const next: UpdateState = { ...this.state, ...patch };
    next.bannerVisible = next.updateReady && !next.inCombat;
    this.state = next;
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  /**
   * Resolves a relative media path (e.g. 'assets/icons/icon-192.png') with
   * base URL and ?v=<8-char-hash> to bypass GitHub Pages CDN caching.
   */
  resolveMediaUrl(relPath: string): string {
    const clean = normalizeRelativeAssetPath(relPath);
    const hash = this.currentManifest?.assetHashes[clean];
    const versioned = buildVersionedMediaPath(clean, hash);
    const base = import.meta.env.BASE_URL || '/';
    return `${base.endsWith('/') ? base : `${base}/`}${versioned}`;
  }

  setInCombat(inCombat: boolean): void {
    if (this.state.inCombat === inCombat) return;
    this.setState({ inCombat });
  }

  async init(): Promise<void> {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    // Request persistent storage on supported iOS 16.4+ / modern browsers.
    if (navigator.storage?.persist) {
      navigator.storage
        .persist()
        .then((persisted) => this.setState({ storagePersisted: persisted }))
        .catch(() => this.setState({ storagePersisted: false }));
    }

    // Fallback recovery if a lazily imported chunk fails to load on an old tab,
    // guarded against infinite reload loops when offline or persistently failing.
    window.addEventListener('vite:preloadError', (event) => {
      event.preventDefault();
      if (tryConsumePreloadReloadGuard(window.sessionStorage)) {
        window.location.reload();
      }
    });

    const initialVersion = await this.fetchVersionManifest();
    if (initialVersion) {
      this.currentManifest = initialVersion;
      this.setState({
        currentBuildId: initialVersion.buildId,
        lastCheckedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      });
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', this.handleSwMessage);
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        this.setState({ swControlling: Boolean(navigator.serviceWorker.controller) });
      });

      try {
        const base = import.meta.env.BASE_URL || '/';
        const swPath = `${base.endsWith('/') ? base : `${base}/`}sw.js`;
        const reg = await navigator.serviceWorker.register(swPath, { scope: base });
        this.registration = reg;
        this.setState({
          swRegistered: true,
          swControlling: Boolean(navigator.serviceWorker.controller),
        });

        this.watchRegistration(reg);

        // Once booted cleanly on the active build, notify SW to register buildId & prune stale caches.
        if (initialVersion) {
          this.postToActiveSw({
            type: 'REGISTER_CLIENT',
            buildId: initialVersion.buildId,
          });
          this.postToActiveSw({
            type: 'PRUNE_CACHE',
            buildId: initialVersion.buildId,
            chunks: initialVersion.chunks,
            assetHashes: initialVersion.assetHashes,
          });
        }
      } catch {
        this.setState({ swRegistered: false });
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.checkForUpdate(false);
      }
    });
  }

  private watchRegistration(reg: ServiceWorkerRegistration): void {
    if (reg.waiting) {
      this.markWaitingReady();
    }

    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          this.markWaitingReady();
        }
      });
    });
  }

  private markWaitingReady(): void {
    this.setState({
      updateReady: true,
      updatePath: 'sw-waiting',
    });
  }

  private handleSwMessage = (event: MessageEvent): void => {
    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data.type !== 'string') return;

    if (data.type === 'SYNC_COMPLETE') {
      const buildId = typeof data.buildId === 'string' ? data.buildId : this.state.remoteBuildId;
      this.setState({
        remoteBuildId: buildId,
        updateReady: true,
        updatePath: this.state.updatePath === 'sw-waiting' ? 'sw-waiting' : 'delta',
        lastSyncStats: {
          downloadedChunks: Number(data.downloadedChunks ?? 0),
          skippedChunks: Number(data.skippedChunks ?? 0),
          downloadedMedia: Number(data.downloadedMedia ?? 0),
          skippedMedia: Number(data.skippedMedia ?? 0),
        },
      });
      return;
    }

    if (data.type === 'PRUNE_COMPLETE') {
      const chunks = Number(data.prunedChunks ?? 0);
      const media = Number(data.prunedMedia ?? 0);
      this.setState({
        lastPruneSummary: `清理旧资源: ${chunks} chunks / ${media} media`,
      });
    }
  };

  private postToActiveSw(message: Record<string, unknown>): boolean {
    const target = navigator.serviceWorker?.controller || this.registration?.active || null;
    if (!target) return false;
    target.postMessage(message);
    return true;
  }

  async fetchVersionManifest(): Promise<VersionManifest | null> {
    try {
      const base = import.meta.env.BASE_URL || '/';
      const url = `${base.endsWith('/') ? base : `${base}/`}version.json?t=${Date.now()}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const json = (await res.json()) as VersionManifest;
      if (!json || typeof json.buildId !== 'string') return null;
      return json;
    } catch {
      return null;
    }
  }

  async checkForUpdate(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - this.lastCheckEpoch < CHECK_THROTTLE_MS) {
      return;
    }
    this.lastCheckEpoch = now;
    this.setState({ checking: true });

    try {
      const [, remote] = await Promise.all([
        this.registration?.update().catch(() => undefined),
        this.fetchVersionManifest(),
      ]);

      if (this.registration?.waiting) {
        this.markWaitingReady();
      }

      if (remote) {
        if (!this.currentManifest) {
          this.currentManifest = remote;
          this.setState({ currentBuildId: remote.buildId });
        } else if (remote.buildId !== this.currentManifest.buildId) {
          this.setState({ remoteBuildId: remote.buildId });
          const sent = this.postToActiveSw({
            type: 'SYNC_DELTA',
            version: remote,
          });
          if (!sent) {
            // Fallback when SW is not yet controlling (e.g. dev mode or first load).
            this.setState({
              updateReady: true,
              updatePath: 'delta',
            });
          }
        }
      }
    } finally {
      this.setState({
        checking: false,
        lastCheckedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      });
    }
  }

  async applyUpdate(): Promise<void> {
    if (this.state.applying) return;
    this.setState({ applying: true });

    for (const hook of this.beforeReloadHooks) {
      try {
        await hook();
      } catch {
        // Proceed with reload even if a hook fails.
      }
    }

    const waiting = this.registration?.waiting;
    if (this.state.updatePath === 'sw-waiting' && waiting && 'serviceWorker' in navigator) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const timer = window.setTimeout(finish, CONTROLLER_CHANGE_TIMEOUT_MS);
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => {
            window.clearTimeout(timer);
            finish();
          },
          { once: true },
        );
        waiting.postMessage({ type: 'SKIP_WAITING' });
      });
    }

    window.location.reload();
  }
}

export const updateManager = new UpdateManager();
