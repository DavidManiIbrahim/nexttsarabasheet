/**
 * Minimal promise-based IndexedDB key/value store used for the large,
 * quota-sensitive data (workbook, audit log, pending sync queue).
 * localStorage stays reserved for small keys (auth token, session, users).
 *
 * Falls back to an in-memory Map when IndexedDB is unavailable (private mode,
 * very old browsers) so the app keeps working for the current session.
 */

const DB_NAME = "nexttsarabasheet-store";
const STORE = "kv";
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
const memory = new Map<string, string>();
let useMemory = false;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === "undefined") {
    useMemory = true;
    return Promise.reject(new Error("indexedDB unavailable"));
  }
  dbPromise = new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB open failed"));
  });
  return dbPromise;
}

async function getDb(): Promise<IDBDatabase> {
  try {
    return await openDb();
  } catch (err) {
    dbPromise = null;
    throw err;
  }
}

function run<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE, mode);
    } catch (err) {
      reject(err);
      return;
    }
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
    tx.onerror = () => reject(tx.error);
  });
}

async function runWithDb<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await getDb();
  return run<T>(db, mode, fn);
}

export async function idbGet(key: string): Promise<string | null> {
  if (useMemory) return memory.get(key) ?? null;
  try {
    const value = await runWithDb<string | null>("readonly", (s) => s.get(key));
    return value ?? null;
  } catch {
    useMemory = true;
    return memory.get(key) ?? null;
  }
}

export async function idbSet(key: string, value: string): Promise<void> {
  if (useMemory) {
    memory.set(key, value);
    return;
  }
  try {
    await runWithDb<IDBValidKey>("readwrite", (s) => s.put(value, key));
  } catch {
    useMemory = true;
    memory.set(key, value);
  }
}

export async function idbRemove(key: string): Promise<void> {
  if (useMemory) {
    memory.delete(key);
    return;
  }
  try {
    await runWithDb<undefined>("readwrite", (s) => s.delete(key));
  } catch {
    useMemory = true;
    memory.delete(key);
  }
}

export async function idbKeys(): Promise<string[]> {
  if (useMemory) return [...memory.keys()];
  try {
    const keys = await runWithDb<string[]>(
      "readonly",
      (s) => s.getAllKeys() as IDBRequest<string[]>,
    );
    return keys;
  } catch {
    useMemory = true;
    return [...memory.keys()];
  }
}

/** True when IndexedDB is usable (not the in-memory fallback). */
export function isIndexedDbActive(): boolean {
  return !useMemory;
}
