import { maybeKeep } from '../store/keep';
import { pickWithHandles, rememberHandle } from '../store/links';
import { useMedia } from '../store/media';
import { useProject, type Clip } from '../store/project';
import { computeWaveform, probeVideo } from './media';

export const ACCEPT_ATTR = '.mp4,.webm,video/mp4,video/webm';

const SUPPORTED_EXT = /\.(mp4|webm)$/i;
const SUPPORTED_TYPES = new Set(['video/mp4', 'video/webm']);

export const isSupportedFile = (file: File) =>
  SUPPORTED_EXT.test(file.name) || SUPPORTED_TYPES.has(file.type);

const stripExtension = (name: string) => name.replace(/\.[^.]+$/, '') || name;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function analyzeAudio(clipId: string, file: File) {
  const waveform = await computeWaveform(file);
  if (!useProject.getState().clips.some((c) => c.id === clipId)) return;
  useProject.getState().updateClip(clipId, {
    waveform,
    waveformStatus: waveform ? 'ready' : 'none',
  });
}

type Handles = Map<File, FileSystemFileHandle>;

/**
 * Imports local files. Files matching an offline clip (same name + size) re-link it instead. With `handles`
 * (Link original files), each file's handle is remembered for its clip — no copy is made.
 */
export async function importFiles(input: FileList | File[], opts: { handles?: Handles } = {}) {
  const files = Array.from(input);
  const supported = files.filter(isSupportedFile);
  const skipped = files.length - supported.length;
  const media = useMedia.getState();
  let imported = 0;
  let relinked = 0;
  let failed = 0;

  for (const file of supported) {
    const { clips } = useProject.getState();
    const { urls } = useMedia.getState();
    const offline = clips.find(
      (c) => !urls[c.id] && c.fileName === file.name && c.fileSize === file.size,
    );
    if (offline) {
      if (await relinkClip(offline.id, file, { quiet: true, handle: opts.handles?.get(file) })) relinked++;
      else failed++;
      continue;
    }

    media.beginImport();
    const url = URL.createObjectURL(file);
    try {
      const probe = await probeVideo(url);
      const clip: Clip = {
        id: crypto.randomUUID(),
        name: stripExtension(file.name),
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || (/\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4'),
        duration: probe.duration,
        width: probe.width,
        height: probe.height,
        thumbnail: probe.thumbnail,
        waveform: null,
        waveformStatus: 'pending',
        choices: [],
        position: null,
      };
      useMedia.getState().setUrl(clip.id, url);
      useProject.getState().addClip(clip);
      const handle = opts.handles?.get(file);
      if (handle) void rememberHandle(clip.id, handle, file);
      else maybeKeep(clip.id, file);
      imported++;
      void analyzeAudio(clip.id, file);
    } catch (error) {
      console.warn(`Interactive Studio: failed to import ${file.name}`, error);
      URL.revokeObjectURL(url);
      failed++;
    } finally {
      useMedia.getState().endImport();
    }
  }

  const parts: string[] = [];
  if (relinked) parts.push(`Located ${plural(relinked, 'clip')}.`);
  if (failed) parts.push(`${plural(failed, 'file')} couldn't be read.`);
  if (skipped) parts.push(`Skipped ${plural(skipped, 'file')} — only .mp4 and .webm are supported.`);
  if (parts.length) {
    useMedia.getState().showNotice(parts.join(' '), failed || skipped ? 'warning' : 'info');
  }
  return { imported, relinked, failed, skipped };
}

/** Points an existing (usually offline) clip at a new local file. */
export async function relinkClip(clipId: string, file: File, opts: { quiet?: boolean; handle?: FileSystemFileHandle } = {}) {
  const notify = useMedia.getState().showNotice;
  if (!isSupportedFile(file)) {
    notify('Only .mp4 and .webm files can be linked.', 'warning');
    return false;
  }
  const url = URL.createObjectURL(file);
  try {
    const probe = await probeVideo(url);
    const clip = useProject.getState().clips.find((c) => c.id === clipId);
    if (!clip) {
      URL.revokeObjectURL(url);
      return false;
    }
    const durationChanged = Math.abs(probe.duration - clip.duration) > 0.25;
    const { updateClip, fitItemsToClip } = useProject.getState();
    updateClip(clipId, {
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || clip.mimeType,
      duration: probe.duration,
      width: probe.width,
      height: probe.height,
      thumbnail: probe.thumbnail,
    });
    fitItemsToClip(clipId);
    useMedia.getState().setUrl(clipId, url);
    if (opts.handle) void rememberHandle(clipId, opts.handle, file);
    else maybeKeep(clipId, file);
    if (clip.waveformStatus === 'pending' || durationChanged || clip.fileName !== file.name) {
      useProject.getState().updateClip(clipId, { waveformStatus: 'pending', waveform: null });
      void analyzeAudio(clipId, file);
    }
    if (durationChanged) {
      notify(`"${clip.name}" was linked to a file with a different length — check its In / Out.`, 'warning');
    } else if (!opts.quiet) {
      notify(`Located "${clip.name}".`);
    }
    return true;
  } catch (error) {
    console.warn(`Interactive Studio: failed to relink ${file.name}`, error);
    URL.revokeObjectURL(url);
    notify(`"${file.name}" couldn't be read.`, 'error');
    return false;
  }
}

/** Import Clips through the File System Access picker, remembering each original file (Link original files). */
export async function importWithPicker() {
  const picked = await pickWithHandles(true);
  if (picked.length) await importFiles(picked.map((p) => p.file), { handles: new Map(picked.map((p) => [p.file, p.handle])) });
}

/** Locate file for one clip through the File System Access picker; the new link is remembered under the same clip id. */
export async function relinkWithPicker(clipId: string) {
  const [p] = await pickWithHandles(false);
  if (p) await relinkClip(clipId, p.file, { handle: p.handle });
}

/**
 * Locate files for several missing clips at once (Media banner): each picked file with a missing clip's
 * name and size reconnects that clip (same id — copies, trims and effects stay). Files that match no
 * missing clip are not imported; a renamed file is located from its clip's own Locate file.
 */
export async function locateFiles(picked: { file: File; handle?: FileSystemFileHandle | null }[]) {
  const unmatched: string[] = [];
  let located = 0;
  for (const p of picked) {
    const { urls } = useMedia.getState();
    const clip = useProject.getState().clips.find((c) => !urls[c.id] && c.fileName === p.file.name && c.fileSize === p.file.size);
    if (!clip) unmatched.push(p.file.name);
    else if (await relinkClip(clip.id, p.file, { quiet: true, handle: p.handle ?? undefined })) located++;
  }
  const parts: string[] = [];
  if (located) parts.push(`Located ${plural(located, 'clip')}.`);
  if (unmatched.length) {
    parts.push(`${unmatched.map((n) => `“${n}”`).join(', ')} ${unmatched.length === 1 ? 'doesn’t' : 'don’t'} match a missing clip — for a renamed file, use Locate file on the clip.`);
  }
  if (parts.length) useMedia.getState().showNotice(parts.join(' '), unmatched.length ? 'warning' : 'info');
}

/** Locate files through the File System Access picker (new links are remembered for their clips). */
export async function locateFilesWithPicker() {
  const picked = await pickWithHandles(true);
  if (picked.length) await locateFiles(picked);
}
