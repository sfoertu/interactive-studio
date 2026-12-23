import type { StateStorage } from 'zustand/middleware';
import { getProject, putProject, type ProjectRecord } from './projectDb';
import { parsePayload, schemaStatus, summarize } from './projectFormat';

/**
 * Storage behind the project store's `persist`.
 *
 * - `pending` (browser, before startup has chosen a project): reads nothing, writes nothing.
 * - `idb`: the current project's record in IndexedDB; writes are batched (debounced) and flushed before any
 *   project switch, recovery point or page hide.
 * - `local`: the pre-Paket 3 behaviour (one project in localStorage) — used in Node tests and when IndexedDB
 *   can't be opened.
 *
 * Writes are refused while read-only (the project is open in another tab, or was saved by a newer build) or
 * suspended (during a switch), so a stale or blank state can never overwrite a saved project.
 */
type Mode = 'pending' | 'local' | 'idb';

export type SaveEvent =
  | { kind: 'saving' }
  | { kind: 'saved'; at: number }
  | { kind: 'error'; message: string };

const SAVE_DELAY = 400;

const state = {
  mode: (typeof indexedDB === 'undefined' ? 'local' : 'pending') as Mode,
  currentId: null as string | null,
  readOnly: false,
  suspended: false,
  /** Set when the last read refused a project from a newer schema. */
  refusedNewer: false,
};

let pending: { id: string; value: string } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();
let listener: (e: SaveEvent) => void = () => {};

export const storageState = () => ({ ...state });
export const onSaveEvent = (fn: (e: SaveEvent) => void) => {
  listener = fn;
};
export function configureStorage(patch: Partial<typeof state>) {
  Object.assign(state, patch);
}

async function write(id: string, value: string) {
  const payload = parsePayload(value);
  if (!payload) return;
  const existing = await getProject(id);
  const summary = summarize(payload.state);
  const now = Date.now();
  const rec: ProjectRecord = {
    id,
    title: summary.title,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    version: payload.version,
    clipIds: summary.clipIds,
    clipCount: summary.clipCount,
    thumbnail: summary.thumbnail,
    duration: summary.duration,
    payload: value,
  };
  await putProject(rec);
  listener({ kind: 'saved', at: now });
}

/** Writes the batched change now (no-op when there is none). */
export function flushSave(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const job = pending;
  pending = null;
  if (job) {
    writing = writing
      .then(() => write(job.id, job.value))
      .catch((err: unknown) => {
        // Keep the change so the next flush (or the next edit) tries again.
        pending ??= job;
        listener({ kind: 'error', message: (err as Error)?.message ?? String(err) });
      });
  }
  return writing;
}

export const hasUnsavedChanges = () => pending !== null;

export const projectStorage: StateStorage = {
  getItem: async (name) => {
    state.refusedNewer = false;
    let text: string | null = null;
    if (state.mode === 'local') text = localStorage.getItem(name);
    else if (state.mode === 'idb' && state.currentId) text = (await getProject(state.currentId))?.payload ?? null;
    const payload = parsePayload(text);
    if (payload && schemaStatus(payload.version) === 'newer') {
      // Never hand a newer project to this build's migration, and never write over it.
      state.refusedNewer = true;
      state.readOnly = true;
      return null;
    }
    return text;
  },
  setItem: (name, value) => {
    if (state.readOnly || state.suspended || state.mode === 'pending') return;
    if (state.mode === 'local') {
      try {
        localStorage.setItem(name, value);
        listener({ kind: 'saved', at: Date.now() });
      } catch (error) {
        console.warn('Interactive Studio: could not save project metadata', error);
        listener({ kind: 'error', message: (error as Error)?.message ?? 'Browser storage is full.' });
      }
      return;
    }
    if (!state.currentId) return;
    pending = { id: state.currentId, value };
    listener({ kind: 'saving' });
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flushSave(), SAVE_DELAY);
  },
  removeItem: () => {
    // Projects are never deleted through the store; the project library removes records explicitly.
  },
};
