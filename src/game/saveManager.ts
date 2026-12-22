import { CURRENT_SAVE_VERSION, migrateSave, type SaveData } from './saveMigrations';
import { defaultStorageAdapter, type StorageAdapter } from './storageAdapter';

export const SAVE_STORAGE_KEY = 'save_v1';
export const SAVE_CORRUPT_BACKUP_KEY = 'pinball_save_corrupt_backup';
export const SAVE_CORRUPT_BACKUP_META_KEY = 'pinball_save_corrupt_backup_meta';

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

/**
 * Pure async SaveManager decoupled from window.localStorage via StorageAdapter.
 * Handles room-level checkpoint persistence, safe recovery, and corrupt-save auto-backup.
 */
export class SaveManager {
  private readonly storage: StorageAdapter;
  private lastLoadIssue: SaveLoadIssue | null = null;

  constructor(storage: StorageAdapter = defaultStorageAdapter) {
    this.storage = storage;
  }

  getLastLoadIssue(): SaveLoadIssue | null {
    return this.lastLoadIssue;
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

  async save(data: SaveData): Promise<void> {
    const payload: SaveData = {
      ...data,
      updatedAt: Date.now(),
    };
    await this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  }

  async clear(): Promise<void> {
    await this.storage.removeItem(SAVE_STORAGE_KEY);
  }
}

export const saveManager = new SaveManager();
