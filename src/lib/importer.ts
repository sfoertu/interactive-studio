import { maybeKeep } from '../store/keep';
import { AUDIO_TYPES, MEDIA_TYPES, pickWithHandles, rememberHandle } from '../store/links';
import { useMedia } from '../store/media';
import { usePlayer } from '../store/player';
import { isAudioSource, useProject, type Clip } from '../store/project';
import { computeWaveform, probeAudio, probeVideo } from './media';

export const ACCEPT_ATTR = '.mp4,.webm,video/mp4,video/webm';

const SUPPORTED_EXT = /\.(mp4|webm)$/i;
const SUPPORTED_TYPES = new Set(['video/mp4', 'video/webm']);

export const isSupportedFile = (file: File) =>
  SUPPORTED_EXT.test(file.name) || SUPPORTED_TYPES.has(file.type);

export const AUDIO_ACCEPT_ATTR = '.mp3,.wav,audio/mpeg,audio/wav,audio/x-wav,audio/wave';
const AUDIO_EXT = /\.(mp3|wav)$/i;
const AUDIO_MIME = new Set(['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave']);

/** An .mp3 / .wav file (Import Audio). */
export const isAudioFile = (file: File) => AUDIO_EXT.test(file.name) || AUDIO_MIME.has(file.type);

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
  // Audio files dropped with videos go to Import Audio (placed on the audio lanes, not on V1).
  const audio = files.filter((f) => !isSupportedFile(f) && isAudioFile(f));
  if (audio.length) await importAudioFiles(audio, { handles: opts.handles });
  const skipped = files.length - supported.length - audio.length;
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
  const audioSource = isAudioSource(useProject.getState().clips.find((c) => c.id === clipId) ?? {});
  if (audioSource ? !isAudioFile(file) : !isSupportedFile(file)) {
    notify(audioSource ? 'Only .mp3 and .wav files can be linked to an audio clip.' : 'Only .mp4 and .webm files can be linked.', 'warning');
    return false;
  }
  const url = URL.createObjectURL(file);
  try {
    const probe = audioSource ? { ...(await probeAudio(url)), width: 0, height: 0, thumbnail: '' } : await probeVideo(url);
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
  const audio = isAudioSource(useProject.getState().clips.find((c) => c.id === clipId) ?? {});
  const [p] = await pickWithHandles(false, audio ? AUDIO_TYPES : undefined);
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
  const picked = await pickWithHandles(true, MEDIA_TYPES);
  if (picked.length) await locateFiles(picked);
}

/**
 * Import Audio (.mp3 / .wav): each file becomes an audio source (not a story scene, not on V1) and its sound is placed
 * at the playhead as a free audio clip on the first lane where it fits. A file matching an offline clip re-links it.
 */
export async function importAudioFiles(input: FileList | File[], opts: { handles?: Handles; start?: number } = {}) {
  const files = Array.from(input);
  const supported = files.filter(isAudioFile);
  const skipped = files.length - supported.length;
  const start = Math.max(0, opts.start ?? usePlayer.getState().currentTime);
  let imported = 0;
  let relinked = 0;
  let failed = 0;
  let lastId: string | null = null;

  for (const file of supported) {
    const { clips } = useProject.getState();
    const { urls } = useMedia.getState();
    const offline = clips.find((c) => !urls[c.id] && c.fileName === file.name && c.fileSize === file.size);
    if (offline) {
      if (await relinkClip(offline.id, file, { quiet: true, handle: opts.handles?.get(file) })) relinked++;
      else failed++;
      continue;
    }
    const url = URL.createObjectURL(file);
    try {
      const { duration } = await probeAudio(url);
      const clip: Clip = {
        id: crypto.randomUUID(),
        kind: 'audio',
        name: stripExtension(file.name),
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || (/\.wav$/i.test(file.name) ? 'audio/wav' : 'audio/mpeg'),
        duration,
        width: 0,
        height: 0,
        thumbnail: '',
        waveform: null,
        waveformStatus: 'pending',
        choices: [],
        position: null,
      };
      useMedia.getState().setUrl(clip.id, url);
      useProject.getState().addClip(clip);
      lastId = useProject.getState().addAudioClip(clip.id, start) || lastId;
      const handle = opts.handles?.get(file);
      if (handle) void rememberHandle(clip.id, handle, file);
      else maybeKeep(clip.id, file);
      imported++;
      void analyzeAudio(clip.id, file);
    } catch (error) {
      console.warn(`Interactive Studio: failed to import ${file.name}`, error);
      URL.revokeObjectURL(url);
      failed++;
    }
  }

  if (lastId) useMedia.getState().selectAudio(lastId);
  const parts: string[] = [];
  if (relinked) parts.push(`Located ${plural(relinked, 'audio file')}.`);
  if (failed) parts.push(`${plural(failed, 'file')} couldn't be read.`);
  if (skipped) parts.push(`Skipped ${plural(skipped, 'file')} — only .mp3 and .wav are supported.`);
  if (parts.length) useMedia.getState().showNotice(parts.join(' '), failed || skipped ? 'warning' : 'info');
  return { imported, relinked, failed, skipped };
}

/** Import Audio through the File System Access picker (the original files are remembered, no copy). */
export async function importAudioWithPicker() {
  const picked = await pickWithHandles(true, AUDIO_TYPES);
  if (picked.length) await importAudioFiles(picked.map((p) => p.file), { handles: new Map(picked.map((p) => [p.file, p.handle])) });
}
