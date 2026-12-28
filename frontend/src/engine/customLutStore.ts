import type { CustomLutItem } from '../types';

const IDB_DB_NAME = 'lutfilms_custom_lut_vault_v1';
const IDB_STORE_NAME = 'custom_luts';
const IDB_VERSION = 1;

interface StoredLutRecord {
  id: string;
  name: string;
  subtitle: string;
  folder?: string;
  pinned?: boolean;
  sourceSize?: number;
  size: number;
  createdAt?: string;
  buffer: ArrayBuffer;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAllCustomLutsFromVault(): Promise<Record<string, CustomLutItem>> {
  const db = await openVaultDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result ?? []) as StoredLutRecord[];
        const map: Record<string, CustomLutItem> = {};
        for (const r of rows) {
          if (!r || !r.id || !r.buffer || !r.size) continue;
          const arr = new Float32Array(r.buffer);
          if (arr.length !== r.size * r.size * r.size * 3) continue;
          map[r.id] = {
            id: r.id,
            name: r.name,
            subtitle: r.subtitle,
            folder: r.folder || '',
            pinned: Boolean(r.pinned),
            sourceSize: r.sourceSize || r.size,
            size: r.size,
            createdAt: r.createdAt || '',
            data: arr,
          };
        }
        db.close();
        resolve(map);
      };
      req.onerror = () => {
        db.close();
        resolve({});
      };
    } catch {
      db.close();
      resolve({});
    }
  });
}

export async function upsertCustomLutsInVault(items: CustomLutItem[]): Promise<void> {
  if (!items.length) return;
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      for (const item of items) {
        const copy = new Float32Array(item.data.length);
        copy.set(item.data);
        const rec: StoredLutRecord = {
          id: item.id,
          name: item.name,
          subtitle: item.subtitle,
          folder: item.folder || '',
          pinned: Boolean(item.pinned),
          sourceSize: item.sourceSize || item.size,
          size: item.size,
          createdAt: item.createdAt || new Date().toISOString().slice(0, 10),
          buffer: copy.buffer,
        };
        store.put(rec);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function removeCustomLutsFromVault(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

