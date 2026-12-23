import { create } from 'zustand';
import { requestPersistence } from '../lib/mediaDb';
import {
  addSnapshot,
  deleteProjectRecord,
  deleteSnapshot,
  getMeta,
  getProject,
  getSnapshot,
  listProjects,
  listSnapshots,
  openProjectDb,
  projectDbAvailable,
  putProject,
  setMeta,
  type ProjectRecord,
  type SnapshotRecord,
} from '../lib/projectDb';
import {
  buildProjectFile,
  copyTitle,
  CURRENT_SCHEMA,
  FILE_EXTENSION,
  LEGACY_KEY,
  parsePayload,
  parseProjectFile,
  projectFileName,
  schemaStatus,
  snapshotsToPrune,
  summarize,
  withTitle,
} from '../lib/projectFormat';
import { configureStorage, flushSave, hasUnsavedChanges, onSaveEvent, storageState } from '../lib/projectStorage';
import { clearHistory } from './history';
import { restoreStoredMedia } from './keep';
import { restoreLinks } from './links';
import { useMedia } from './media';
import { player } from './player';
import { blankProjectData, DEFAULT_TITLE, partializeProject, useProject } from './project';

/**
 * The project library (Paket 3): every project is a record in IndexedDB `interactive-studio-projects`, the
 * open one is autosaved through `projectStorage`, recovery points are snapshots of saved payloads, and a Web
 * Lock per project keeps a second tab read-only so two tabs never overwrite each other.
 *
 * The pre-library project in localStorage (`interactive-studio:project`) is imported once as a project and the
 * key is left exactly as it was.
 */

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export type ReadOnlyReason = 'other-tab' | 'newer' | 'unreadable' | null;

interface LibraryState {
  ready: boolean;
  /** idb: the project library · local: one project in localStorage (no IndexedDB). */
  mode: 'idb' | 'local';
  currentId: string | null;
  readOnly: boolean;
  readOnlyReason: ReadOnlyReason;
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  saveError: string | null;
  /** Bumped whenever records change (the Projects dialog reloads its lists). */
  revision: number;
}

export const useLibrary = create<LibraryState>()(() => ({
  ready: false,
  mode: 'idb',
  currentId: null,
  readOnly: false,
  readOnlyReason: null,
  saveStatus: 'idle',
  lastSavedAt: null,
  saveError: null,
  revision: 0,
}));

const KEEP_SNAPSHOTS = 20;
const SNAPSHOT_EVERY = 5 * 60 * 1000;
const LOCK_PREFIX = 'interactive-studio:project:';
const META_CURRENT = 'currentProjectId';
const META_LEGACY = 'legacyImportedAt';

const notice = (text: string, tone?: 'info' | 'warning' | 'error') => useMedia.getState().showNotice(text, tone);
const bump = () => useLibrary.setState((s) => ({ revision: s.revision + 1 }));
const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const payloadOf = (state: Record<string, unknown>, version = CURRENT_SCHEMA) => JSON.stringify({ state, version });

function recordFrom(id: string, payload: string, version: number, createdAt = Date.now()): ProjectRecord {
  const parsed = parsePayload(payload);
  const summary = summarize(parsed?.state ?? {});
  return {
    id,
    title: summary.title,
    createdAt,
    updatedAt: Date.now(),
    version,
    clipIds: summary.clipIds,
    clipCount: summary.clipCount,
    thumbnail: summary.thumbnail,
    duration: summary.duration,
    payload,
  };
}

// ── Web Locks: one editing tab per project ───────────────────────────────────────────────────────

type Locks = {
  request(name: string, opts: { ifAvailable?: boolean }, cb: (lock: unknown) => Promise<unknown> | unknown): Promise<unknown>;
  query?(): Promise<{ held?: { name?: string }[] }>;
};
const locks = (): Locks | null => (typeof navigator !== 'undefined' && (navigator as Navigator & { locks?: Locks }).locks) || null;

let releaseLock: (() => void) | null = null;

/** Takes the edit lock of a project; false when another tab holds it. Without Web Locks: always true. */
async function acquireLock(id: string): Promise<boolean> {
  releaseLock?.();
  releaseLock = null;
  const api = locks();
  if (!api) return true;
  return new Promise<boolean>((resolve) => {
    void api
      .request(LOCK_PREFIX + id, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false);
          return null;
        }
        resolve(true);
        return new Promise<void>((release) => {
          releaseLock = release;
        });
      })
      .catch(() => resolve(true));
  });
}

/** Ids of projects open for editing in other tabs. */
export async function projectsOpenElsewhere(): Promise<Set<string>> {
  const api = locks();
  const mine = useLibrary.getState().readOnly ? null : useLibrary.getState().currentId;
  const out = new Set<string>();
  try {
    const held = (await api?.query?.())?.held ?? [];
    for (const l of held) if (l.name?.startsWith(LOCK_PREFIX)) out.add(l.name.slice(LOCK_PREFIX.length));
  } catch {
    /* unknown: nothing marked */
  }
  if (mine) out.delete(mine);
  return out;
}

/** Runs `fn` while holding the startup lock, so two tabs never import or create the same project twice. */
async function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const api = locks();
  if (!api) return fn();
  let out!: T;
  await api.request('interactive-studio:library', {}, async () => {
    out = await fn();
  });
  return out;
}

// ── Recovery points ──────────────────────────────────────────────────────────────────────────────

let lastSnapshotPayload = '';

async function snapshot(rec: { id: string; payload: string; version: number }, reason: string) {
  const parsed = parsePayload(rec.payload);
  const summary = summarize(parsed?.state ?? {});
  const snap: SnapshotRecord = {
    projectId: rec.id,
    title: summary.title,
    at: Date.now(),
    reason,
    version: rec.version,
    clipIds: summary.clipIds,
    payload: rec.payload,
  };
  await addSnapshot(snap);
  if (rec.id === useLibrary.getState().currentId) lastSnapshotPayload = rec.payload;
  const all = await listSnapshots();
  for (const id of snapshotsToPrune(all.map((s) => ({ id: s.id!, projectId: s.projectId, at: s.at })), KEEP_SNAPSHOTS)) {
    await deleteSnapshot(id).catch(() => {});
  }
  bump();
}

/** A recovery point of the open project's saved state, unless it is the same as the last one. */
async function snapshotCurrent(reason: string) {
  const { currentId, readOnly, mode } = useLibrary.getState();
  if (mode !== 'idb' || !currentId || readOnly) return;
  await flushSave();
  const rec = await getProject(currentId);
  if (!rec || rec.payload === lastSnapshotPayload) return;
  await snapshot(rec, reason);
}

export async function listRecoveryPoints(): Promise<SnapshotRecord[]> {
  if (useLibrary.getState().mode !== 'idb') return [];
  return (await listSnapshots()).sort((a, b) => b.at - a.at);
}

// ── Opening a project ────────────────────────────────────────────────────────────────────────────

/** Every clip id any saved project or recovery point uses (media of other ids may be cleaned up). */
async function referencedClipIds(): Promise<Set<string> | null> {
  try {
    const ids = new Set<string>(useProject.getState().clips.map((c) => c.id));
    for (const p of await listProjects()) for (const id of p.clipIds) ids.add(id);
    for (const s of await listSnapshots()) for (const id of s.clipIds) ids.add(id);
    return ids;
  } catch {
    return null;
  }
}

/** Is this clip used by a project other than the open one (or a recovery point)? Then its media stays. */
export async function clipUsedElsewhere(clipId: string): Promise<boolean> {
  if (useLibrary.getState().mode !== 'idb') return false;
  const current = useLibrary.getState().currentId;
  try {
    if ((await listProjects()).some((p) => p.id !== current && p.clipIds.includes(clipId))) return true;
    return (await listSnapshots()).some((s) => s.clipIds.includes(clipId));
  } catch {
    return true;
  }
}

async function restoreMedia() {
  const keep = await referencedClipIds();
  await restoreLinks(keep).finally(() => restoreStoredMedia(keep));
}

function resetSession() {
  const media = useMedia.getState();
  media.setPreviewOpen(false);
  media.setExportOpen(false);
  media.setChoiceDesignClip(null);
  media.selectTransition(null);
  media.selectFx(null);
  player.pause();
  player.seek(0);
}

/** Loads the record `id` into the editor (the caller holds the startup lock or runs at startup). */
async function load(id: string) {
  configureStorage({ suspended: true });
  await flushSave();
  const editable = await acquireLock(id);
  const rec = await getProject(id);
  if (rec && editable && schemaStatus(rec.version) === 'older') {
    await snapshot(rec, `Before upgrade from format v${rec.version}`);
  }
  // Blank first, with writes suspended, so nothing of the previous project leaks into this one.
  useProject.setState(blankProjectData());
  configureStorage({ mode: 'idb', currentId: id, readOnly: !editable, suspended: false });
  await useProject.persist.rehydrate();
  const refused = storageState().refusedNewer;
  // A saved project that didn't load (migration error) must never be overwritten by the blank editor.
  const unreadable = !refused && !!rec && !useProject.persist.hasHydrated();
  const readOnly = refused || unreadable || !editable;
  if (refused || unreadable) {
    releaseLock?.();
    releaseLock = null;
  }
  configureStorage({ readOnly });
  clearHistory();
  resetSession();
  lastSnapshotPayload = '';
  useLibrary.setState({
    currentId: id,
    readOnly,
    readOnlyReason: refused ? 'newer' : unreadable ? 'unreadable' : !editable ? 'other-tab' : null,
    saveStatus: 'idle',
    saveError: null,
    lastSavedAt: rec?.updatedAt ?? null,
  });
  await setMeta(META_CURRENT, id).catch(() => {});
  if (!readOnly && rec) {
    // A recovery point of the state the project was opened in (skipped when it equals the newest one).
    const newest = (await listSnapshots()).filter((s) => s.projectId === id).sort((a, b) => b.at - a.at)[0];
    lastSnapshotPayload = newest?.payload ?? '';
    await snapshotCurrent('Opened');
  }
  bump();
  mediaRestored = restoreMedia().catch(() => {});
}

/** Settles when the open project's media links and kept copies have been tried. */
let mediaRestored: Promise<void> = Promise.resolve();

async function createRecord(payload: string, version = CURRENT_SCHEMA): Promise<string> {
  const id = newId();
  await putProject(recordFrom(id, payload, version));
  return id;
}

/** Imports the pre-library project from localStorage once. The key itself is never changed or removed. */
async function importLegacy(): Promise<string | null> {
  if (await getMeta<number>(META_LEGACY)) return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
  const parsed = parsePayload(raw);
  if (!raw || !parsed) {
    await setMeta(META_LEGACY, Date.now());
    return null;
  }
  const id = await createRecord(raw, parsed.version);
  const rec = await getProject(id);
  if (rec) await snapshot(rec, 'Imported from browser storage');
  await setMeta(META_LEGACY, Date.now());
  return id;
}

function startLocal() {
  configureStorage({ mode: 'local', readOnly: false, suspended: false });
  return useProject.persist.rehydrate();
}

let started = false;

/** Opens the library and the last project (or imports / creates one). Resolves when the editor can render. */
export async function startLibrary() {
  if (started) return;
  started = true;
  onSaveEvent((e) => {
    if (e.kind === 'saving') useLibrary.setState({ saveStatus: 'saving' });
    else if (e.kind === 'saved') {
      const first = useLibrary.getState().lastSavedAt === null;
      useLibrary.setState({ saveStatus: hasUnsavedChanges() ? 'saving' : 'saved', lastSavedAt: e.at, saveError: null });
      if (first) void requestPersistence();
    } else useLibrary.setState({ saveStatus: 'error', saveError: e.message });
  });

  let ok = projectDbAvailable();
  if (ok) ok = await openProjectDb().then(() => true, () => false);
  if (!ok) {
    useLibrary.setState({ mode: 'local' });
    await startLocal();
    useLibrary.setState({ ready: true });
    void restoreLinks().finally(() => restoreStoredMedia());
    return;
  }

  try {
    const id = await exclusive(async () => {
      const imported = await importLegacy();
      const projects = await listProjects();
      const last = await getMeta<string>(META_CURRENT);
      const pick =
        (last && projects.find((p) => p.id === last)) ||
        [...projects].filter((p) => schemaStatus(p.version) !== 'newer').sort((a, b) => b.updatedAt - a.updatedAt)[0] ||
        (imported && projects.find((p) => p.id === imported));
      if (pick) return pick.id;
      return createRecord(payloadOf(partializeProject(blankProjectData()) as unknown as Record<string, unknown>));
    });
    await load(id);
  } catch (err) {
    console.error('Interactive Studio: the project library could not be opened', err);
    useLibrary.setState({ mode: 'local' });
    await startLocal();
    notice('The project library couldn’t be opened, so only one project is kept in this browser for now.', 'warning');
  }
  useLibrary.setState({ ready: true });

  if (typeof window !== 'undefined') {
    const flush = () => void flushSave();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    window.addEventListener('beforeunload', (e) => {
      if (hasUnsavedChanges()) {
        flush();
        e.preventDefault();
      }
    });
    setInterval(() => void snapshotCurrent('Autosave'), SNAPSHOT_EVERY);
  }
}

// ── Library actions (Projects dialog) ────────────────────────────────────────────────────────────

const busyError = (err: unknown) => notice(`That didn’t work: ${(err as Error)?.message ?? String(err)}`, 'error');

export async function listLibrary(): Promise<ProjectRecord[]> {
  if (useLibrary.getState().mode !== 'idb') return [];
  await flushSave();
  return (await listProjects()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function openProject(id: string) {
  if (id === useLibrary.getState().currentId && !useLibrary.getState().readOnly) return;
  try {
    await snapshotCurrent('Before switching projects');
    await load(id);
  } catch (err) {
    busyError(err);
  }
}

export async function newProject() {
  try {
    await snapshotCurrent('Before switching projects');
    const taken = (await listProjects()).map((p) => p.title);
    const title = taken.includes(DEFAULT_TITLE) ? copyTitle(DEFAULT_TITLE, taken, 'new') : DEFAULT_TITLE;
    const state = { ...(partializeProject(blankProjectData()) as unknown as Record<string, unknown>), title };
    await load(await createRecord(payloadOf(state)));
  } catch (err) {
    busyError(err);
  }
}

/** A copy of a saved project (clip ids are kept, so the copy shares the same media links). */
export async function duplicateProject(id: string) {
  try {
    if (id === useLibrary.getState().currentId) await flushSave();
    const rec = await getProject(id);
    const parsed = parsePayload(rec?.payload);
    if (!rec || !parsed) throw new Error('the project couldn’t be read');
    const title = copyTitle(rec.title, (await listProjects()).map((p) => p.title));
    await createRecord(withTitle(parsed, title), parsed.version);
    bump();
    notice(`Made “${title}”.`);
  } catch (err) {
    busyError(err);
  }
}

export async function renameProject(id: string, title: string) {
  const name = title.trim();
  if (!name) return;
  const lib = useLibrary.getState();
  if (id === lib.currentId) {
    if (lib.readOnly) return notice('This project is read-only here, so it can’t be renamed.', 'warning');
    useProject.getState().setTitle(name);
    await flushSave();
    bump();
    return;
  }
  try {
    if ((await projectsOpenElsewhere()).has(id)) return notice('That project is open in another tab. Rename it there.', 'warning');
    const rec = await getProject(id);
    const parsed = parsePayload(rec?.payload);
    if (!rec || !parsed) throw new Error('the project couldn’t be read');
    if (schemaStatus(parsed.version) === 'newer') return notice('That project was saved by a newer version and can’t be changed here.', 'warning');
    await putProject({ ...rec, title: name, payload: withTitle(parsed, name), updatedAt: Date.now() });
    bump();
  } catch (err) {
    busyError(err);
  }
}

/** Removes a project from the list. A recovery point of it is kept, so it can be brought back. */
export async function deleteProject(id: string) {
  if (id === useLibrary.getState().currentId) return notice('Open another project before deleting this one.', 'warning');
  try {
    if ((await projectsOpenElsewhere()).has(id)) return notice('That project is open in another tab. Close it there first.', 'warning');
    const rec = await getProject(id);
    if (!rec) return;
    await snapshot(rec, 'Deleted project');
    await deleteProjectRecord(id);
    bump();
    notice(`Deleted “${rec.title}”. It can be restored from Recovery points.`);
  } catch (err) {
    busyError(err);
  }
}

/** Restores a recovery point: into its project when that is the open one, otherwise as a new project. */
export async function restoreRecoveryPoint(snapId: number) {
  try {
    const snap = await getSnapshot(snapId);
    const parsed = parsePayload(snap?.payload);
    if (!snap || !parsed) throw new Error('the recovery point couldn’t be read');
    if (schemaStatus(parsed.version) === 'newer') return notice('This recovery point is from a newer version and can’t be opened here.', 'warning');
    const lib = useLibrary.getState();
    if (snap.projectId === lib.currentId && !lib.readOnly) {
      await snapshotCurrent('Before restoring');
      configureStorage({ suspended: true });
      const rec = await getProject(snap.projectId);
      await putProject({ ...recordFrom(snap.projectId, snap.payload, parsed.version, rec?.createdAt), updatedAt: Date.now() });
      await load(snap.projectId);
      notice(`Restored the version from ${new Date(snap.at).toLocaleString()}.`);
      return;
    }
    const title = copyTitle(snap.title, (await listProjects()).map((p) => p.title), 'recovered');
    await snapshotCurrent('Before switching projects');
    await load(await createRecord(withTitle(parsed, title), parsed.version));
    notice(`Opened the recovery point as “${title}”.`);
  } catch (err) {
    busyError(err);
  }
}

// ── Read-only tab ────────────────────────────────────────────────────────────────────────────────

/** Saves what this read-only tab shows as a new project and opens it for editing. */
export async function copyReadOnlyProject() {
  try {
    const state = partializeProject(useProject.getState()) as unknown as Record<string, unknown>;
    const title = copyTitle(String(state.title ?? DEFAULT_TITLE), (await listProjects()).map((p) => p.title));
    const id = await createRecord(payloadOf({ ...state, title }));
    await load(id);
  } catch (err) {
    busyError(err);
  }
}

/** Tries to take over editing (the other tab was closed); reloads the latest saved version first. */
export async function retryEditing() {
  const { currentId } = useLibrary.getState();
  if (!currentId) return;
  await load(currentId);
  if (useLibrary.getState().readOnlyReason === 'other-tab') notice('The project is still open in another tab.', 'warning');
}

// ── Project files ────────────────────────────────────────────────────────────────────────────────

type SaveWindow = Window & {
  showSaveFilePicker?: (opts: { suggestedName?: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
  showOpenFilePicker?: (opts: { types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>;
};
const FILE_TYPES = [{ description: 'Interactive Studio project', accept: { 'application/json': [FILE_EXTENSION, '.json'] } }];

/** What a project file of the open project would hold (for the confirmation view). */
export function projectFileContents() {
  const state = partializeProject(useProject.getState());
  return {
    fileName: projectFileName(state.title),
    videos: state.clips.map((c) => ({ name: c.fileName, size: c.fileSize })),
    logos: state.overlays.filter((o) => o.kind === 'logo').length,
  };
}

/** Writes the open project (edit and settings, no video files) to a file. True when written. */
export async function saveProjectToFile(): Promise<boolean> {
  const state = partializeProject(useProject.getState()) as unknown as Record<string, unknown>;
  const text = buildProjectFile(state, CURRENT_SCHEMA);
  const name = projectFileName(String(state.title ?? DEFAULT_TITLE));
  const w = window as SaveWindow;
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({ suggestedName: name, types: FILE_TYPES });
      const out = await (handle as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
      await out.write(text);
      await out.close();
      notice(`Saved “${handle.name}”. Video files are not in it.`);
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      console.warn('Interactive Studio: save picker failed, downloading instead', err);
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  notice(`Downloaded “${name}”. Video files are not in it.`);
  return true;
}

async function pickProjectFile(): Promise<File | null> {
  const w = window as SaveWindow;
  if (typeof w.showOpenFilePicker === 'function') {
    try {
      const [handle] = await w.showOpenFilePicker({ types: FILE_TYPES });
      return handle ? handle.getFile() : null;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${FILE_EXTENSION},.json,application/json`;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** Opens a project file as a new project (the open project is untouched). */
export async function openProjectFromFile(file?: File) {
  const picked = file ?? (await pickProjectFile());
  if (!picked) return;
  let text: string;
  try {
    text = await picked.text();
  } catch {
    return notice('That file couldn’t be read.', 'error');
  }
  const parsed = parseProjectFile(text);
  if (!parsed.ok) return notice(parsed.reason, 'error');
  try {
    const taken = (await listProjects()).map((p) => p.title);
    const title = taken.includes(parsed.summary.title) ? copyTitle(parsed.summary.title, taken, 'opened') : parsed.summary.title;
    await snapshotCurrent('Before switching projects');
    await load(await createRecord(withTitle(parsed.payload, title), parsed.payload.version));
    await mediaRestored;
    const offline = useProject.getState().clips.filter((c) => !useMedia.getState().urls[c.id]).length;
    if (offline) {
      notice(`Opened “${title}”. Its ${offline === 1 ? 'video isn’t' : `${offline} videos aren’t`} in the project file — use Locate files in Media to reconnect them.`, 'warning');
    } else notice(`Opened “${title}”.`);
  } catch (err) {
    busyError(err);
  }
}
