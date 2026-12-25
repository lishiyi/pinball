import { CURRENT_SAVE_VERSION, migrateSave, type SaveData } from './saveMigrations';
import { defaultStorageAdapter, type StorageAdapter } from './storageAdapter';

export const SAVE_STORAGE_KEY = 'save_v1';
export const SAVE_BACKUP_PREFIX = 'save_backup_';
export const MAX_SAVE_BACKUPS = 3;
export const SAVE_CORRUPT_BACKUP_KEY = 'pinball_save_corrupt_backup';
export const SAVE_CORRUPT_BACKUP_META_KEY = 'pinball_save_corrupt_backup_meta';
export const SAVE_CORRUPT_BACKUP_SLOT_PREFIX = 'pinball_save_corrupt_backup_';
export const MAX_CORRUPT_BACKUPS = 3;

export type SaveLoadIssueKind = 'corrupt_json' | 'invalid_schema' | 'unsupported_version';

export interface CorruptSaveBackupMeta {
  readonly reason: SaveLoadIssueKind;
  readonly backedUpAt: number;
  readonly detectedVersion?: number;
  readonly rawLength: number;
}

export interface SaveLoadIssue {
  readonly kind: SaveLoadIssueKind;
  readonly backupKey: string;
  readonly rawBackup: string;
  readonly backedUpAt: number;
  readonly detectedVersion?: number;
}

export interface SaveLoadResult {
  readonly save: SaveData | null;
  readonly issue: SaveLoadIssue | null;
}

function detectUnsupportedVersion(parsed: unknown): number | undefined {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }
  const version = (parsed as Record<string, unknown>).saveVersion;
  if (typeof version === 'number' && Number.isFinite(version) && version > CURRENT_SAVE_VERSION) {
    return version;
  }
  return undefined;
}

function isCorruptSlotKey(key: string): boolean {
  if (!key.startsWith(SAVE_CORRUPT_BACKUP_SLOT_PREFIX)) return false;
  return key !== SAVE_CORRUPT_BACKUP_META_KEY;
}

/**
 * Pure async SaveManager decoupled from window.localStorage via StorageAdapter.
 * Handles room-level checkpoint persistence, safe recovery, pre-overwrite auto-backups,
 * and multi-slot corrupt-save backups.
 */
export class SaveManager {
  private readonly storage: StorageAdapter;
  private lastLoadIssue: SaveLoadIssue | null = null;
  private lastBackupStamp = 0;

  constructor(storage: StorageAdapter = defaultStorageAdapter) {
    this.storage = storage;
  }

  getLastLoadIssue(): SaveLoadIssue | null {
    return this.lastLoadIssue;
  }

  private nextBackupStamp(): number {
    const now = Date.now();
    this.lastBackupStamp = Math.max(now, this.lastBackupStamp + 1);
    return this.lastBackupStamp;
  }

  private async prunePrefix(predicate: (key: string) => boolean, maxKeep: number): Promise<void> {
    const allKeys = await this.storage.keys();
    const matched = allKeys.filter(predicate).sort();
    const excess = matched.length - maxKeep;
    for (let i = 0; i < excess; i += 1) {
      await this.storage.removeItem(matched[i]!);
    }
  }

  /**
   * Snapshots the current valid primary save into a timestamped backup slot before destructive
   * actions (clear / import overwrite), keeping at most `MAX_SAVE_BACKUPS` recent copies.
   */
  async backupCurrentSave(reason: 'clear' | 'import'): Promise<string | null> {
    const raw = await this.storage.getItem(SAVE_STORAGE_KEY);
    if (!raw || raw.trim().length === 0) return null;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!migrateSave(parsed)) return null;

    const stamp = String(this.nextBackupStamp()).padStart(15, '0');
    const backupKey = `${SAVE_BACKUP_PREFIX}${stamp}_${reason}`;
    const ok = await this.storage.setItem(backupKey, raw);
    if (!ok) return null;

    await this.prunePrefix((k) => k.startsWith(SAVE_BACKUP_PREFIX), MAX_SAVE_BACKUPS);
    return backupKey;
  }

  async listAutoBackups(): Promise<Array<{ key: string; raw: string }>> {
    const keys = (await this.storage.keys()).filter((k) => k.startsWith(SAVE_BACKUP_PREFIX)).sort();
    const items: Array<{ key: string; raw: string }> = [];
    for (const key of keys) {
      const raw = await this.storage.getItem(key);
      if (raw) items.push({ key, raw });
    }
    return items;
  }

  async listCorruptBackups(): Promise<Array<{ key: string; raw: string }>> {
    const keys = (await this.storage.keys()).filter(isCorruptSlotKey).sort();
    const items: Array<{ key: string; raw: string }> = [];
    for (const key of keys) {
      const raw = await this.storage.getItem(key);
      if (raw) items.push({ key, raw });
    }
    return items;
  }

  private async backupCorruptRaw(
    raw: string,
    reason: SaveLoadIssueKind,
    detectedVersion?: number,
  ): Promise<SaveLoadIssue> {
    const existingBackup = await this.storage.getItem(SAVE_CORRUPT_BACKUP_KEY);
    const existingMetaRaw = await this.storage.getItem(SAVE_CORRUPT_BACKUP_META_KEY);
    let backedUpAt = Date.now();

    if (existingBackup === raw && existingMetaRaw) {
      try {
        const parsedMeta = JSON.parse(existingMetaRaw) as Partial<CorruptSaveBackupMeta>;
        if (typeof parsedMeta.backedUpAt === 'number' && Number.isFinite(parsedMeta.backedUpAt)) {
          backedUpAt = parsedMeta.backedUpAt;
        }
      } catch {
        // Rewrite corrupted metadata below.
      }
    }

    const existingSlots = await this.listCorruptBackups();
    // Preserve any legacy single-slot backup before writing a newer corrupt payload
    if (
      existingBackup &&
      existingBackup !== raw &&
      !existingSlots.some((slot) => slot.raw === existingBackup)
    ) {
      const legacyStamp = String(this.nextBackupStamp()).padStart(15, '0');
      await this.storage.setItem(
        `${SAVE_CORRUPT_BACKUP_SLOT_PREFIX}${legacyStamp}`,
        existingBackup,
      );
    }

    if (!existingSlots.some((slot) => slot.raw === raw)) {
      const stamp = String(this.nextBackupStamp()).padStart(15, '0');
      await this.storage.setItem(`${SAVE_CORRUPT_BACKUP_SLOT_PREFIX}${stamp}`, raw);
      await this.prunePrefix(isCorruptSlotKey, MAX_CORRUPT_BACKUPS);
    }

    if (existingBackup !== raw) {
      await this.storage.setItem(SAVE_CORRUPT_BACKUP_KEY, raw);
    }

    const meta: CorruptSaveBackupMeta = {
      reason,
      backedUpAt,
      ...(detectedVersion !== undefined ? { detectedVersion } : {}),
      rawLength: raw.length,
    };
    await this.storage.setItem(SAVE_CORRUPT_BACKUP_META_KEY, JSON.stringify(meta));

    return {
      kind: reason,
      backupKey: SAVE_CORRUPT_BACKUP_KEY,
      rawBackup: raw,
      backedUpAt,
      ...(detectedVersion !== undefined ? { detectedVersion } : {}),
    };
  }

  async loadWithStatus(): Promise<SaveLoadResult> {
    const raw = await this.storage.getItem(SAVE_STORAGE_KEY);
    if (!raw || raw.trim().length === 0) {
      this.lastLoadIssue = null;
      return { save: null, issue: null };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const issue = await this.backupCorruptRaw(raw, 'corrupt_json');
      this.lastLoadIssue = issue;
      return { save: null, issue };
    }

    const unsupportedVersion = detectUnsupportedVersion(parsed);
    if (unsupportedVersion !== undefined) {
      const issue = await this.backupCorruptRaw(raw, 'unsupported_version', unsupportedVersion);
      this.lastLoadIssue = issue;
      return { save: null, issue };
    }

    const migrated = migrateSave(parsed);
    if (!migrated) {
      const issue = await this.backupCorruptRaw(raw, 'invalid_schema');
      this.lastLoadIssue = issue;
      return { save: null, issue };
    }

    this.lastLoadIssue = null;
    return { save: migrated, issue: null };
  }

  async load(): Promise<SaveData | null> {
    const result = await this.loadWithStatus();
    return result.save;
  }

  async getCorruptBackup(): Promise<{ raw: string; meta: CorruptSaveBackupMeta | null } | null> {
    const raw = await this.storage.getItem(SAVE_CORRUPT_BACKUP_KEY);
    if (!raw || raw.trim().length === 0) return null;
    const metaRaw = await this.storage.getItem(SAVE_CORRUPT_BACKUP_META_KEY);
    let meta: CorruptSaveBackupMeta | null = null;
    if (metaRaw) {
      try {
        meta = JSON.parse(metaRaw) as CorruptSaveBackupMeta;
      } catch {
        meta = null;
      }
    }
    return { raw, meta };
  }

  async save(data: SaveData): Promise<boolean> {
    const payload: SaveData = {
      ...data,
      updatedAt: Date.now(),
    };
    return this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  }

  async importSave(data: SaveData): Promise<boolean> {
    await this.backupCurrentSave('import');
    return this.save(data);
  }

  async clear(): Promise<boolean> {
    await this.backupCurrentSave('clear');
    return this.storage.removeItem(SAVE_STORAGE_KEY);
  }
}

export const saveManager = new SaveManager();
