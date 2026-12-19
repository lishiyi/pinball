export const STORAGE_PREFIX = 'pokopinball:';

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

function prefixKey(key: string): string {
  return key.startsWith(STORAGE_PREFIX) ? key : `${STORAGE_PREFIX}${key}`;
}

export class LocalStorageAdapter implements StorageAdapter {
  async getItem(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(prefixKey(key));
    } catch {
      return null;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    try {
      window.localStorage.setItem(prefixKey(key), value);
    } catch {
      // Ignore quota / private browsing errors gracefully.
    }
  }

  async removeItem(key: string): Promise<void> {
    try {
      window.localStorage.removeItem(prefixKey(key));
    } catch {
      // Ignore storage access errors gracefully.
    }
  }

  async keys(): Promise<string[]> {
    try {
      const result: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          result.push(k.slice(STORAGE_PREFIX.length));
        }
      }
      return result;
    } catch {
      return [];
    }
  }
}

export const defaultStorageAdapter: StorageAdapter = new LocalStorageAdapter();
