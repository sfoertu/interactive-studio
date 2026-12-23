import { create } from 'zustand';
import {
  clearMedia,
  deleteMedia,
  freeSpace,
  getAllMedia,
  isQuotaError,
  mediaDbAvailable,
  putMedia,
  requestPersistence,
} from '../lib/mediaDb';
import { useMedia } from './media';
import { useProject } from './project';

/**
 * Fallback copies of video files in IndexedDB, restored to their clip ids when the app opens. Used
 * automatically when the browser can't remember a link to the original file (store/links.ts) and there is
 * room; managed in Settings → Manage stored media.
 */

export type KeepStatus = 'saving' | 'stored' | 'failed';

export interface KeepEntry {
  status: KeepStatus;
  size: number;
  /** Why the copy could not be stored (status 'failed'). */
  reason?: string;
}

interface KeepState {
  /** True while stored files are being reconnected at startup. */
  restoring: boolean;
  entries: Record<string, KeepEntry>;
}

export const useKeep = create<KeepState>()(() => ({
  restoring: mediaDbAvailable(),
  entries: {},
}));

let persistenceAsked = false;

const patch = (clipId: string, entry: KeepEntry | null) =>
  useKeep.setState((s) => {
    const entries = { ...s.entries };
    if (entry) entries[clipId] = entry;
    else delete entries[clipId];
    return { entries };
  });

const clipName = (clipId: string) => useProject.getState().clips.find((c) => c.id === clipId)?.fileName ?? 'This file';

/**
 * Stores a clip's file. Failures (storage full, browser refusal) are shown by name; the clip stays linked
 * for this session and gets Locate file after a reload.
 */
export async function keepClipFile(clipId: string, file: Blob, fileName: string) {
  if (!mediaDbAvailable()) {
    patch(clipId, { status: 'failed', size: file.size, reason: 'this browser can’t store files' });
    useMedia.getState().showNotice(`“${fileName}” can’t be kept on this device — this browser can’t store files. You can keep editing; after a reload use Locate file to reconnect it.`, 'error');
    return false;
  }
  patch(clipId, { status: 'saving', size: file.size });
  if (!persistenceAsked) {
    persistenceAsked = true;
    void requestPersistence();
  }
  try {
    const free = await freeSpace();
    if (free != null && free < file.size) {
      throw new DOMException('Not enough storage', 'QuotaExceededError');
    }
    const clip = useProject.getState().clips.find((c) => c.id === clipId);
    await putMedia({
      clipId,
      fileName,
      fileSize: file.size,
      type: file.type || clip?.mimeType || 'video/mp4',
      blob: file,
      savedAt: Date.now(),
    });
    // The clip may have been removed (or keeping switched off and copies cleared) meanwhile.
    if (!useProject.getState().clips.some((c) => c.id === clipId)) {
      await deleteMedia(clipId).catch(() => {});
      patch(clipId, null);
      return false;
    }
    patch(clipId, { status: 'stored', size: file.size });
    return true;
  } catch (err) {
    const full = isQuotaError(err);
    const reason = full ? 'not enough browser storage' : 'the browser couldn’t store it';
    console.warn(`Interactive Studio: could not keep ${fileName}`, err);
    patch(clipId, { status: 'failed', size: file.size, reason });
    useMedia
      .getState()
      .showNotice(`“${fileName}” wasn’t kept on this device — ${reason}. You can keep editing; after a reload use Locate file to reconnect it.`, 'error');
    return false;
  }
}

/** Stores the file of a clip that is linked in this session (its object URL is read back as a blob). */
async function keepLinked(clipId: string) {
  const url = useMedia.getState().urls[clipId];
  if (!url) return false;
  try {
    const blob = await (await fetch(url)).blob();
    return keepClipFile(clipId, blob, clipName(clipId));
  } catch (err) {
    console.warn('Interactive Studio: could not read a linked file', err);
    patch(clipId, { status: 'failed', size: 0, reason: 'the file couldn’t be read' });
    return false;
  }
}

/** Stores every linked clip whose copy failed or is missing (Try again in Manage stored media). */
export async function keepLinkedClips() {
  const { clips } = useProject.getState();
  const { urls } = useMedia.getState();
  for (const clip of clips) {
    const e = useKeep.getState().entries[clip.id];
    if (urls[clip.id] && e?.status === 'failed') await keepLinked(clip.id);
  }
}

/** Called after an import or Locate file without a remembered link: keeps a copy when there is room. */
export function maybeKeep(clipId: string, file: File) {
  void keepClipFile(clipId, file, file.name);
}

/** Removes the stored copy of one clip. The clip, its edit and this session's link are untouched. */
export async function removeStored(clipId: string, opts: { quiet?: boolean } = {}) {
  try {
    await deleteMedia(clipId);
    patch(clipId, null);
    if (!opts.quiet) useMedia.getState().showNotice(`Removed the stored copy of “${clipName(clipId)}” from this device.`);
  } catch (err) {
    if (!opts.quiet) useMedia.getState().showNotice(`The stored copy couldn’t be removed: ${(err as Error).message}`, 'error');
  }
}

/** Removes every stored copy (the project and the files on disk are untouched). */
export async function removeAllStored() {
  try {
    await clearMedia();
    useKeep.setState({ entries: {} });
    useMedia.getState().showNotice('Removed all stored copies from this device.');
  } catch (err) {
    useMedia.getState().showNotice(`The stored copies couldn’t be removed: ${(err as Error).message}`, 'error');
  }
}

/**
 * At startup: reconnects stored files to their clips (same ids — nothing is re-imported, so the timeline,
 * trims, effects and transitions are unchanged). Copies of clips in other projects are kept; only ids in no saved
 * project or recovery point (`keep`, from store/library.ts) are dropped. Without `keep` nothing is deleted.
 */
export async function restoreStoredMedia(keep: Set<string> | null = null) {
  if (!mediaDbAvailable()) return;
  try {
    const records = await getAllMedia();
    const { clips } = useProject.getState();
    const entries: Record<string, KeepEntry> = {};
    for (const rec of records) {
      const clip = clips.find((c) => c.id === rec.clipId);
      if (!clip) {
        if (keep && !keep.has(rec.clipId)) await deleteMedia(rec.clipId).catch(() => {});
        else entries[rec.clipId] = { status: 'stored', size: rec.fileSize };
        continue;
      }
      entries[rec.clipId] = { status: 'stored', size: rec.fileSize };
      // Keep a link made in this session (e.g. Locate file during startup).
      if (!useMedia.getState().urls[rec.clipId]) useMedia.getState().setUrl(rec.clipId, URL.createObjectURL(rec.blob));
    }
    useKeep.setState((s) => ({ entries: { ...entries, ...s.entries } }));
  } catch (err) {
    console.warn('Interactive Studio: stored media could not be read', err);
    useMedia.getState().showNotice('Media kept on this device couldn’t be read. Use Locate file to reconnect them.', 'warning');
  } finally {
    useKeep.setState({ restoring: false });
  }
}
