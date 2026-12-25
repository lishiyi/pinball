export const STORAGE_PREFIX = 'pokopinball:';

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<boolean>;
  removeItem(key: string): Promise<boolean>;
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

  async setItem(key: string, value: string): Promise<boolean> {
    try {
      window.localStorage.setItem(prefixKey(key), value);
      return true;
    } catch {
      return false;
    }
  }

  async removeItem(key: string): Promise<boolean> {
    try {
      window.localStorage.removeItem(prefixKey(key));
      return true;
    } catch {
      return false;
    }
  }

  async keys(): Promise<string[]> {
    try {
      const result: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k?.startsWith(STORAGE_PREFIX)) {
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
