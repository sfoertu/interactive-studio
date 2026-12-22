/**
 * IndexedDB for media, never localStorage and never uploaded. Two opt-in, alternative stores keyed by clip id:
 * - `files`: copies of imported video files ("Keep media on this device");
 * - `handles`: FileSystemFileHandles pointing at the original files ("Link original files") — no copy.
 * The project metadata stays in the Zustand store.
 */

const DB_NAME = 'interactive-studio-media';
const STORE = 'files';
const HANDLES = 'handles';

export interface StoredMedia {
  clipId: string;
  fileName: string;
  fileSize: number;
  type: string;
  blob: Blob;
  savedAt: number;
}

export type StoredInfo = Omit<StoredMedia, 'blob'>;

let dbPromise: Promise<IDBDatabase> | null = null;

export const mediaDbAvailable = () => typeof indexedDB !== 'undefined';

function open(): Promise<IDBDatabase> {
  if (!mediaDbAvailable()) return Promise.reject(new Error('This browser has no IndexedDB.'));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    // v2 adds the handle store; v1 copies are kept as they are.
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'clipId' });
      if (!req.result.objectStoreNames.contains(HANDLES)) req.result.createObjectStore(HANDLES, { keyPath: 'clipId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB could not be opened.'));
    req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab.'));
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

/** Runs one request in its own transaction and resolves when the transaction has committed. */
async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>, name = STORE): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const req = fn(tx.objectStore(name));
    tx.oncomplete = () => resolve(req.result);
    // A quota failure can surface on the request or only as the transaction's abort.
    tx.onabort = () => reject(tx.error ?? req.error ?? new Error('The browser aborted the write.'));
    tx.onerror = () => reject(req.error ?? tx.error ?? new Error('The browser could not write the file.'));
  });
}

export async function putMedia(record: StoredMedia) {
  await run('readwrite', (s) => s.put(record));
}

export const getMedia = (clipId: string) => run<StoredMedia | undefined>('readonly', (s) => s.get(clipId));

export const getAllMedia = () => run<StoredMedia[]>('readonly', (s) => s.getAll());

export async function deleteMedia(clipId: string) {
  await run('readwrite', (s) => s.delete(clipId));
}

export async function clearMedia() {
  await run('readwrite', (s) => s.clear());
}

/** A remembered link to an original file (the handle is a small reference, not the file's bytes). */
export interface StoredHandle {
  clipId: string;
  handle: FileSystemFileHandle;
  fileName: string;
  fileSize: number;
  savedAt: number;
}

export async function putHandle(record: StoredHandle) {
  await run('readwrite', (s) => s.put(record), HANDLES);
}

export const getAllHandles = () => run<StoredHandle[]>('readonly', (s) => s.getAll(), HANDLES);

export async function deleteHandle(clipId: string) {
  await run('readwrite', (s) => s.delete(clipId), HANDLES);
}

export async function clearHandles() {
  await run('readwrite', (s) => s.clear(), HANDLES);
}

/** True when the browser reports the error as running out of storage space. */
export const isQuotaError = (err: unknown) =>
  err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22);

/** Free space the browser reports for this site, or null when it doesn't say. */
export async function freeSpace(): Promise<number | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est || est.quota == null || est.usage == null) return null;
    return est.quota - est.usage;
  } catch {
    return null;
  }
}

/** Asks the browser not to evict this site's storage under pressure (it may say no). */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
