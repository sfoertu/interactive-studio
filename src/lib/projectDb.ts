/**
 * IndexedDB store of projects: `interactive-studio-projects` v1 (separate from the media database, which keeps
 * its own version). Project payloads are the strings zustand `persist` writes; nothing here holds video data
 * or blob URLs.
 *
 * - `projects`  { id, title, createdAt, updatedAt, version, clipIds, clipCount, thumbnail, duration, payload }
 * - `snapshots` { id (auto), projectId, title, at, reason, version, clipIds, payload } — recovery points
 * - `meta`      { key, value } — currentProjectId, legacyImportedAt
 */
const DB_NAME = 'interactive-studio-projects';
const PROJECTS = 'projects';
const SNAPSHOTS = 'snapshots';
const META = 'meta';

export interface ProjectRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  clipIds: string[];
  clipCount: number;
  thumbnail: string;
  duration: number;
  payload: string;
}

export interface SnapshotRecord {
  id?: number;
  projectId: string;
  title: string;
  at: number;
  reason: string;
  version: number;
  clipIds: string[];
  payload: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export const projectDbAvailable = () => typeof indexedDB !== 'undefined';

function open(): Promise<IDBDatabase> {
  if (!projectDbAvailable()) return Promise.reject(new Error('This browser has no IndexedDB.'));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS, { keyPath: 'id', autoIncrement: true }).createIndex('projectId', 'projectId');
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
    };
    req.onsuccess = () => {
      // Another tab upgrading later must not be blocked by this one.
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB could not be opened.'));
    req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab.'));
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

/** Runs one request in its own transaction; resolves once the transaction has committed. */
async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error ?? req.error ?? new Error('The browser aborted the write.'));
    tx.onerror = () => reject(req.error ?? tx.error ?? new Error('The browser could not save the project.'));
  });
}

export const openProjectDb = () => open().then(() => undefined);

export const listProjects = () => run<ProjectRecord[]>(PROJECTS, 'readonly', (s) => s.getAll());
export const getProject = (id: string) => run<ProjectRecord | undefined>(PROJECTS, 'readonly', (s) => s.get(id));
export const putProject = (rec: ProjectRecord) => run(PROJECTS, 'readwrite', (s) => s.put(rec)).then(() => undefined);
export const deleteProjectRecord = (id: string) => run(PROJECTS, 'readwrite', (s) => s.delete(id)).then(() => undefined);

export const addSnapshot = (rec: SnapshotRecord) => run<IDBValidKey>(SNAPSHOTS, 'readwrite', (s) => s.add(rec)).then((k) => Number(k));
export const listSnapshots = () => run<SnapshotRecord[]>(SNAPSHOTS, 'readonly', (s) => s.getAll());
export const getSnapshot = (id: number) => run<SnapshotRecord | undefined>(SNAPSHOTS, 'readonly', (s) => s.get(id));
export const deleteSnapshot = (id: number) => run(SNAPSHOTS, 'readwrite', (s) => s.delete(id)).then(() => undefined);

export const getMeta = <T>(key: string) =>
  run<{ key: string; value: T } | undefined>(META, 'readonly', (s) => s.get(key)).then((r) => r?.value);
export const setMeta = (key: string, value: unknown) => run(META, 'readwrite', (s) => s.put({ key, value })).then(() => undefined);
