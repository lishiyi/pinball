import { migrateSave, type SaveData } from './saveMigrations';
import { defaultStorageAdapter, type StorageAdapter } from './storageAdapter';

export const SAVE_STORAGE_KEY = 'save_v1';

/**
 * Pure async SaveManager decoupled from window.localStorage via StorageAdapter.
 * Handles room-level checkpoint persistence and safe recovery.
 */
export class SaveManager {
  private readonly storage: StorageAdapter;

  constructor(storage: StorageAdapter = defaultStorageAdapter) {
    this.storage = storage;
  }

  async load(): Promise<SaveData | null> {
    const raw = await this.storage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return migrateSave(parsed);
    } catch {
      return null;
    }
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
