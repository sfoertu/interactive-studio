import { create } from 'zustand';
import { clearHandles, deleteHandle, getAllHandles, mediaDbAvailable, putHandle, type StoredHandle } from '../lib/mediaDb';
import { useMedia } from './media';
import { useProject } from './project';

/**
 * Automatic media links: where the browser supports the File System Access API, every imported, dropped or
 * located file is remembered as a FileSystemFileHandle in IndexedDB under its clip id — no copy of the video —
 * and reopened read-only when the project opens. When a handle can't be had or stored, store/keep.ts keeps a
 * copy instead (if there is room). There is nothing for the user to choose.
 */

/** linked: open in this session · permission: the browser asks again (Allow access) · missing: moved / renamed / deleted (Locate file). */
export type LinkStatus = 'linked' | 'permission' | 'missing';

/** Read-only access. Write access is never requested. */
const READ = { mode: 'read' } as const;

type PermissionState = 'granted' | 'denied' | 'prompt';
interface HandlePermissions {
  queryPermission(d: typeof READ): Promise<PermissionState>;
  requestPermission(d: typeof READ): Promise<PermissionState>;
}
type PickerWindow = Window & {
  showOpenFilePicker?: (opts: {
    multiple?: boolean;
    excludeAcceptAllOption?: boolean;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle[]>;
};
type HandleItem = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };

/** File System Access with remembered, re-openable handles (Chromium browsers such as Edge and Chrome). */
export const linkSupported = () =>
  typeof window !== 'undefined' &&
  mediaDbAvailable() &&
  typeof (window as PickerWindow).showOpenFilePicker === 'function' &&
  typeof FileSystemFileHandle !== 'undefined' &&
  typeof (FileSystemFileHandle.prototype as unknown as Partial<HandlePermissions>).queryPermission === 'function';

interface LinkState {
  restoring: boolean;
  status: Record<string, LinkStatus>;
}

export const useLinks = create<LinkState>()(() => ({
  restoring: linkSupported(),
  status: {},
}));

/** Picking and dropping go through File System Access (to get handles) wherever the browser has it. */
export const linkingActive = () => linkSupported();



/** Handles of this session's records (kept to re-request permission or re-open). */
const records = new Map<string, StoredHandle>();

/** The remembered link of a clip (for Manage stored media). */
export const linkRecord = (clipId: string) => records.get(clipId);

const setStatus = (clipId: string, status: LinkStatus | null) =>
  useLinks.setState((s) => {
    const next = { ...s.status };
    if (status) next[clipId] = status;
    else delete next[clipId];
    return { status: next };
  });

const clipOf = (clipId: string) => useProject.getState().clips.find((c) => c.id === clipId);

/** Remembers the original file of a clip (no copy). Called after a successful import or Re-link. */
export async function rememberHandle(clipId: string, handle: FileSystemFileHandle, file: File) {
  const record: StoredHandle = { clipId, handle, fileName: file.name, fileSize: file.size, savedAt: Date.now() };
  try {
    await putHandle(record);
    if (!clipOf(clipId)) {
      await deleteHandle(clipId).catch(() => {});
      return false;
    }
    records.set(clipId, record);
    setStatus(clipId, 'linked');
    return true;
  } catch (err) {
    console.warn('Interactive Studio: could not remember the file link', err);
    // The browser can't store the link: keep a copy instead when there is room.
    const { keepClipFile } = await import('./keep');
    await keepClipFile(clipId, file, file.name);
    return false;
  }
}

/** Forgets one clip's link (the clip, the edit and the file itself are untouched). */
export async function forgetHandle(clipId: string) {
  records.delete(clipId);
  setStatus(clipId, null);
  await deleteHandle(clipId).catch(() => {});
}

export async function forgetAllHandles() {
  try {
    await clearHandles();
    records.clear();
    useLinks.setState({ status: {} });
    useMedia.getState().showNotice('Forgot all file links. Your clips, edit and files are not affected.');
  } catch (err) {
    useMedia.getState().showNotice(`The links couldn’t be removed: ${(err as Error).message}`, 'error');
  }
}

const isGone = (err: unknown) =>
  err instanceof DOMException && (err.name === 'NotFoundError' || err.name === 'NotReadableError' || err.name === 'TypeMismatchError');

/**
 * Opens a remembered file (read-only) and links it to its clip. A file of the same name and size is linked
 * as is; a changed file goes through the Re-link path, which re-fits the clip's timeline copies.
 */
async function openRecord(rec: StoredHandle): Promise<boolean> {
  try {
    const file = await rec.handle.getFile();
    const clip = clipOf(rec.clipId);
    if (!clip) return false;
    if (file.name === clip.fileName && file.size === clip.fileSize) {
      if (!useMedia.getState().urls[rec.clipId]) useMedia.getState().setUrl(rec.clipId, URL.createObjectURL(file));
    } else {
      const { relinkClip } = await import('../lib/importer');
      if (!(await relinkClip(rec.clipId, file, { quiet: true }))) throw new DOMException('Unreadable', 'NotReadableError');
    }
    setStatus(rec.clipId, 'linked');
    return true;
  } catch (err) {
    if (!isGone(err)) console.warn('Interactive Studio: a linked file could not be opened', err);
    setStatus(rec.clipId, 'missing');
    return false;
  }
}

/**
 * When a project opens: re-opens every remembered file of its clips whose permission is still granted and
 * marks the rest. Links of clips that belong to other projects are left alone; only ids in no saved project
 * or recovery point at all (`keep`, from store/library.ts) are dropped. Without `keep` nothing is deleted.
 */
export async function restoreLinks(keep: Set<string> | null = null) {
  if (!linkSupported()) return;
  try {
    const all = await getAllHandles();
    const { clips } = useProject.getState();
    const { urls } = useMedia.getState();
    for (const rec of all) {
      if (!clips.some((c) => c.id === rec.clipId)) {
        if (keep && !keep.has(rec.clipId)) await deleteHandle(rec.clipId).catch(() => {});
        continue;
      }
      // Already open in this session (e.g. a clip shared with the project opened before).
      if (urls[rec.clipId] && records.has(rec.clipId)) continue;
      records.set(rec.clipId, rec);
      let perm: PermissionState = 'prompt';
      try {
        perm = await (rec.handle as unknown as HandlePermissions).queryPermission(READ);
      } catch {
        /* treat as needing permission */
      }
      if (perm === 'granted') await openRecord(rec);
      else setStatus(rec.clipId, perm === 'prompt' ? 'permission' : 'missing');
    }
  } catch (err) {
    console.warn('Interactive Studio: file links could not be read', err);
  } finally {
    useLinks.setState({ restoring: false });
  }
}

/**
 * Asks the browser for read access to remembered files (needs a click). Granted files are opened; refused
 * ones keep "Allow access" and can still be re-linked by picking the file.
 */
export async function allowAccess(clipIds?: string[]) {
  const ids = clipIds ?? Object.entries(useLinks.getState().status).filter(([, s]) => s === 'permission').map(([id]) => id);
  const refused: string[] = [];
  for (const id of ids) {
    const rec = records.get(id);
    if (!rec) continue;
    let perm: PermissionState = 'denied';
    try {
      perm = await (rec.handle as unknown as HandlePermissions).requestPermission(READ);
    } catch (err) {
      console.warn('Interactive Studio: permission request failed', err);
    }
    if (perm === 'granted') await openRecord(rec);
    else refused.push(clipOf(id)?.fileName ?? rec.fileName);
  }
  if (refused.length) {
    useMedia
      .getState()
      .showNotice(`Access wasn’t allowed for ${refused.map((n) => `“${n}”`).join(', ')}. Allow access again, or use Locate file to pick it.`, 'warning');
  }
}

export const VIDEO_TYPES = [{ description: 'Video', accept: { 'video/mp4': ['.mp4'], 'video/webm': ['.webm'] } }];
export const AUDIO_TYPES = [{ description: 'Audio', accept: { 'audio/mpeg': ['.mp3'], 'audio/wav': ['.wav'] } }];
/** Video or audio: what Locate files accepts (a missing clip may be either). */
export const MEDIA_TYPES = [{ description: 'Video or audio', accept: { ...VIDEO_TYPES[0].accept, ...AUDIO_TYPES[0].accept } }];

/** Opens the File System Access picker. Returns the picked files with their handles ([] when cancelled). */
export async function pickWithHandles(
  multiple: boolean,
  types: { description: string; accept: Record<string, string[]> }[] = VIDEO_TYPES,
): Promise<{ file: File; handle: FileSystemFileHandle }[]> {
  try {
    const handles = await (window as PickerWindow).showOpenFilePicker!({ multiple, types });
    return Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })));
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) {
      useMedia.getState().showNotice(`The file picker couldn’t open: ${(err as Error).message}`, 'error');
    }
    return [];
  }
}

/**
 * Starts reading handles from a drop (must be called synchronously inside the drop event). Every dropped file
 * is returned, with its handle when the browser gives one (files without one fall back to a kept copy).
 */
export function handlesFromDrop(dt: DataTransfer): Promise<{ file: File; handle: FileSystemFileHandle | null }[]> | null {
  const items = [...dt.items].filter((i) => i.kind === 'file') as HandleItem[];
  if (!items.length || items.some((i) => typeof i.getAsFileSystemHandle !== 'function')) return null;
  const files = items.map((i) => i.getAsFile());
  const pending = items.map((i) => i.getAsFileSystemHandle!().catch(() => null));
  return Promise.all(pending).then(async (hs) => {
    const out: { file: File; handle: FileSystemFileHandle | null }[] = [];
    for (let k = 0; k < hs.length; k++) {
      const h = hs[k];
      if (h && h.kind === 'file') out.push({ handle: h as FileSystemFileHandle, file: await (h as FileSystemFileHandle).getFile() });
      else if (files[k]) out.push({ handle: null, file: files[k]! });
    }
    return out;
  });
}
