// Minimal promise wrapper around IndexedDB with an in-memory fallback.
// If IndexedDB is unavailable (private mode, disabled storage, quota errors) the app keeps working
// for the session and tells the user that data will not persist.
//
// Reliability rules implemented here:
//  • one connection, reopened automatically after the browser closes it (versionchange, crash);
//  • writes to the same store are serialised, so an older save can never overwrite a newer one;
//  • quota errors are detected (Safari/Chrome/Firefox variants) and reported with an actionable
//    message, and they never silently drop data — the caller keeps the value in memory;
//  • transient failures are retried once before giving up.

import { BRAND } from '../config/branding';

export type StoreName = 'projects' | 'conversations' | 'kv';
const STORES: StoreName[] = ['projects', 'conversations', 'kv'];
const KEYPATH: Record<StoreName, string> = { projects: 'id', conversations: 'id', kv: 'key' };
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;
const memory = new Map<StoreName, Map<string, unknown>>(STORES.map((s) => [s, new Map()]));
export let storageMode: 'indexeddb' | 'memory' = 'indexeddb';
const listeners = new Set<(mode: 'indexeddb' | 'memory', reason?: string) => void>();
export const onStorageModeChange = (fn: (mode: 'indexeddb' | 'memory', reason?: string) => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};

function fallback(reason: string) {
  if (storageMode === 'memory') return;
  storageMode = 'memory';
  console.warn('[storage] falling back to memory:', reason);
  listeners.forEach((l) => l('memory', reason));
}

/** True for every browser's way of reporting a full disk. */
export function isQuotaError(e: unknown): boolean {
  if (!e) return false;
  if (typeof DOMException !== 'undefined' && e instanceof DOMException) {
    return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014;
  }
  const name = (e as { name?: string }).name;
  const msg = (e as { message?: string }).message ?? '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota/i.test(msg);
}

export class StorageQuotaError extends Error {
  constructor() {
    super('Browser storage is full. Export a backup and delete old projects to free space.');
    this.name = 'StorageQuotaError';
  }
}

function open(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { fallback('IndexedDB is not available in this browser.'); resolve(null); return; }
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(`${BRAND.storageKey}-db`, DB_VERSION); } catch (e) { fallback(String(e)); resolve(null); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: KEYPATH[s] });
    };
    req.onsuccess = () => {
      const db = req.result;
      // The browser can close the connection (another tab upgraded the schema, storage evicted).
      // Forget it so the next operation opens a fresh one instead of failing forever.
      db.onversionchange = () => { db.close(); dbPromise = null; };
      db.onclose = () => { dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { fallback(req.error?.message ?? 'Could not open the database.'); dbPromise = null; resolve(null); };
    req.onblocked = () => { fallback('The database is blocked by another tab.'); dbPromise = null; resolve(null); };
  });
  return dbPromise;
}

function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    if (!db) { reject(new Error('memory')); return; }
    let t: IDBTransaction;
    try { t = db.transaction(store, mode); } catch (e) { dbPromise = null; reject(e); return; }
    let r: IDBRequest<T>;
    try { r = fn(t.objectStore(store)); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(r.result);
    t.onerror = () => reject(t.error ?? r.error);
    t.onabort = () => reject(t.error ?? new Error('Transaction aborted'));
  }));
}

const isMemoryErr = (e: unknown) => e instanceof Error && e.message === 'memory';

/** Serialises all writes per store so an older save can never land after a newer one. */
const writeQueues = new Map<StoreName, Promise<unknown>>();
function enqueue<T>(store: StoreName, task: () => Promise<T>): Promise<T> {
  const prev = writeQueues.get(store) ?? Promise.resolve();
  const next = prev.then(task, task);
  // Keep the chain alive but never let a rejection break later writes.
  writeQueues.set(store, next.catch(() => undefined));
  return next;
}

export async function dbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  try { return await run<T>(store, 'readonly', (s) => s.get(key) as IDBRequest<T>); }
  catch (e) { if (!isMemoryErr(e)) throw e; return memory.get(store)!.get(key) as T | undefined; }
}

export async function dbAll<T>(store: StoreName): Promise<T[]> {
  try { return await run<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>); }
  catch (e) { if (!isMemoryErr(e)) throw e; return [...memory.get(store)!.values()] as T[]; }
}

export async function dbPut<T extends object>(store: StoreName, value: T): Promise<void> {
  const key = (value as Record<string, string>)[KEYPATH[store]];
  return enqueue(store, async () => {
    try {
      await run(store, 'readwrite', (s) => s.put(value));
    } catch (e) {
      if (isMemoryErr(e)) {
        // No IndexedDB at all: keep working in memory so nothing is lost during the session.
        memory.get(store)!.set(key, structuredClone(value));
        return;
      }
      if (isQuotaError(e)) throw new StorageQuotaError();
      // One retry for transient failures (a closing connection is the usual cause).
      try {
        await run(store, 'readwrite', (s) => s.put(value));
      } catch (e2) {
        if (isQuotaError(e2)) throw new StorageQuotaError();
        throw e2;
      }
    }
    // Writes made while IndexedDB was unavailable stay visible in the same session.
    if (storageMode === 'memory') memory.get(store)!.set(key, structuredClone(value));
  });
}

export async function dbDelete(store: StoreName, key: string): Promise<void> {
  return enqueue(store, async () => {
    try { await run(store, 'readwrite', (s) => s.delete(key)); }
    catch (e) { if (!isMemoryErr(e)) throw e; }
    memory.get(store)!.delete(key);
  });
}

export async function dbClear(store: StoreName): Promise<void> {
  return enqueue(store, async () => {
    try { await run(store, 'readwrite', (s) => s.clear()); }
    catch (e) { if (!isMemoryErr(e)) throw e; }
    memory.get(store)!.clear();
  });
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const row = await dbGet<{ key: string; value: T }>('kv', key);
  return row?.value;
}
export async function kvSet<T>(key: string, value: T): Promise<void> {
  await dbPut('kv', { key, value });
}

export interface StorageEstimate { usage: number; quota: number; persisted: boolean; ratio: number }

export async function storageEstimate(): Promise<StorageEstimate | null> {
  try {
    if (!navigator.storage?.estimate) return null;
    const e = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    const usage = e.usage ?? 0;
    const quota = e.quota ?? 0;
    return { usage, quota, persisted, ratio: quota > 0 ? usage / quota : 0 };
  } catch {
    return null;
  }
}

export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
