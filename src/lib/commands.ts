import { redo, undo } from '../store/history';
import { useMedia } from '../store/media';
import { player, usePlayer } from '../store/player';
import { useProject, type FxKind, type OverlayKind } from '../store/project';
import { DEFAULT_INTENSITY, defaultParams, FX_LIBRARY } from './fx';
import { captureLastFrame, downloadBlob } from './frameGrab';
import { getLayout, itemAt, splitCheck } from './sequence';
import { audioSplitCheck } from './audio';
import { clamp, roundTenth } from './time';

/** Keeps the playhead inside the (possibly shorter) timeline after an edit. */
function clampPlayhead() {
  const total = getLayout().total;
  if (usePlayer.getState().currentTime > total) player.seek(total);
}

/**
 * The item a split at the playhead applies to: the given one (strictly), else the selected one when the
 * playhead is over it, else the one under the playhead.
 */
export function splitTarget(itemId?: string | null) {
  const layout = getLayout();
  const t = usePlayer.getState().currentTime;
  let item = itemId ? (layout.items.find((i) => i.id === itemId) ?? null) : null;
  if (!itemId) {
    const sel = layout.items.find((i) => i.id === useProject.getState().selectedItemId) ?? null;
    item = sel && t >= sel.start && t <= sel.end ? sel : itemAt(layout, t);
  }
  return { item, t, check: splitCheck(layout, item, t) };
}

/** Splits a timeline item at the playhead into two independent parts. */
export function splitAtPlayhead(itemId?: string | null) {
  // A selected audio clip (lanes A2…) is cut instead of the picture.
  const audioId = useMedia.getState().selectedAudioId;
  const audio = !itemId && audioId ? useProject.getState().audioClips.find((a) => a.id === audioId) : undefined;
  if (audio) {
    const at = usePlayer.getState().currentTime;
    if (!audioSplitCheck(audio, at).ok) return false;
    player.pause();
    const second = useProject.getState().splitAudioClip(audio.id, at);
    // The piece after the cut stays selected, so its own Inspector (and Download .wav) is one click away.
    if (second) useMedia.getState().selectAudio(second);
    return second !== null;
  }
  const { item, t, check } = splitTarget(itemId);
  if (!item || !check.ok) return false;
  player.pause();
  useMedia.getState().selectTransition(null);
  return useProject.getState().splitItem(item.id, t) !== null;
}

/** The copy an effect from the library goes to: the selected copy, else the one under the playhead. */
export function fxTarget() {
  const layout = getLayout();
  const id = useProject.getState().selectedItemId;
  return layout.items.find((i) => i.id === id) ?? itemAt(layout, usePlayer.getState().currentTime);
}

/**
 * Applies a library effect to the target copy: from the playhead when it is over the copy, else from the
 * copy's start, with the effect's default length (clamped to the copy). Selects the new effect.
 * `asset`: the texture-pack image of a `texture` effect.
 */

export function applyFx(kind: FxKind, asset?: string) {
  const item = fxTarget();
  if (!item) return null;
  const t = usePlayer.getState().currentTime;
  const def = FX_LIBRARY[kind];
  const duration = Math.min(def.duration, item.length);
  const inside = t >= item.start && t < item.end - 0.05;
  const start = roundTenth(clamp(inside ? t - item.start : 0, 0, Math.max(0, item.length - duration)));
  player.pause();
  const project = useProject.getState();
  project.selectItem(item.id);
  const id = project.addFx(item.id, { kind, start, duration, intensity: DEFAULT_INTENSITY, params: defaultParams(kind), ...(asset ? { asset } : {}) });
  const media = useMedia.getState();
  media.selectTransition(null);
  media.selectFx(id);
  player.seek(item.start + start);
  return id;
}

/**
 * Delete: the selected audio clip, else effect, else overlay, else transition, else the selected timeline copy (Media
 * keeps the file).
 */
export function deleteSelection() {
  const s = useProject.getState();
  const media = useMedia.getState();
  if (media.selectedAudioId && s.audioClips.some((a) => a.id === media.selectedAudioId)) {
    s.removeAudioClip(media.selectedAudioId);
    media.selectAudio(null);
    return true;
  }
  const fxItem = s.sequence.find((i) => i.id === s.selectedItemId && i.fx?.some((e) => e.id === media.selectedFxId));
  if (fxItem && media.selectedFxId) {
    s.removeFx(fxItem.id, media.selectedFxId);
    media.selectFx(null);
    return true;
  }
  if (s.selectedOverlayId) {
    s.removeOverlay(s.selectedOverlayId);
    return true;
  }
  if (!s.selectedItemId) return false;
  player.pause();
  if (media.selectedTransitionId === s.selectedItemId) {
    s.setOverlap(s.selectedItemId, 0);
    media.selectTransition(null);
  } else {
    s.removeItem(s.selectedItemId);
  }
  clampPlayhead();
  return true;
}

export function undoEdit() {
  player.pause();
  const done = undo();
  if (done) clampPlayhead();
  return done;
}

export function redoEdit() {
  player.pause();
  const done = redo();
  if (done) clampPlayhead();
  return done;
}

const OVERLAY_DEFAULTS: Record<OverlayKind, { text: string; size: number; x: number; y: number }> = {
  title: { text: 'Title', size: 9, x: 50, y: 45 },
  subtitle: { text: 'Subtitle', size: 5, x: 50, y: 86 },
  logo: { text: '', size: 16, x: 86, y: 12 },
};

/** Adds a title, subtitle or logo at the playhead (3 s, kept inside the timeline). */
export function addOverlayAtPlayhead(kind: OverlayKind, image?: { src: string; aspect: number }) {
  const total = getLayout().total;
  if (total <= 0) return null;
  const length = Math.min(3, total);
  const start = roundTenth(clamp(usePlayer.getState().currentTime, 0, Math.max(0, total - length)));
  const d = OVERLAY_DEFAULTS[kind];
  return useProject.getState().addOverlay({
    kind,
    start,
    end: roundTenth(start + length),
    text: d.text,
    size: d.size,
    color: '#ffffff',
    x: d.x,
    y: d.y,
    ...(image ? { image: image.src, aspect: image.aspect } : {}),
  });
}

/** Reads a local image and downscales it (max 480 px) to a small data URL for a logo overlay. */
export async function loadLogo(file: File): Promise<{ src: string; aspect: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return { src: canvas.toDataURL('image/png'), aspect: w / h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Downloads the last source frame of a copy's trimmed range (just before its Out) as
 * `Clip-name-son-kare.png` at the source resolution. Raw clip picture only; the playhead is not moved.
 * When the source is offline, a notice names the file to locate.
 */
export async function downloadLastFrame(itemId: string) {
  const item = getLayout().items.find((i) => i.id === itemId);
  if (!item) return null;
  const media = useMedia.getState();
  const url = media.urls[item.clip.id];
  if (!url) {
    media.showNotice(`Locate “${item.clip.fileName}” in the Media panel to download its last frame.`, 'warning');
    return null;
  }
  try {
    const frame = await captureLastFrame(url, item.clip, item.inPoint, item.outPoint);
    downloadBlob(frame.blob, frame.fileName);
    useMedia.getState().showNotice(`Downloaded “${frame.fileName}” · ${frame.width} × ${frame.height}`);
    return frame;
  } catch (err) {
    useMedia.getState().showNotice(`Couldn’t capture the last frame of “${item.clip.name}”: ${(err as Error).message}`, 'error');
    return null;
  }
}
