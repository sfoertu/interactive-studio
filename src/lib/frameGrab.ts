import type { Clip } from '../store/project';

/**
 * Captures the last source frame of a timeline copy's trimmed range — the frame shown just before its Out
 * point — as a PNG at the source resolution. Only the raw clip picture: no transition, neighbour, colour,
 * effects or overlays. Uses its own hidden <video>, so the editor's playhead and playback are untouched.
 */

/** Seconds before Out the capture seeks to: picks the frame whose interval ends at Out, never the one starting there. */
const BEFORE_OUT = 0.001;
const TIMEOUT_MS = 15000;

export interface LastFrame {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  /** Source time the video was seeked to (seconds). */
  time: number;
}

/** `Clip name-son-kare.png`, with characters that are not allowed in file names replaced. */
export function lastFrameFileName(clip: Pick<Clip, 'name' | 'fileName'>) {
  const base = (clip.name || clip.fileName.replace(/\.[^.]+$/, '') || 'clip')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .trim()
    .replace(/\s+/g, '-');
  return `${base}-son-kare.png`;
}

/** Source time whose frame is the last one shown before `outPoint` (never before `inPoint`). */
export function lastFrameTime(inPoint: number, outPoint: number, duration: number) {
  const out = Math.min(outPoint, duration || outPoint);
  return Math.max(inPoint, out - BEFORE_OUT, 0);
}

function waitFor(video: HTMLVideoElement, event: string, what: string) {
  return new Promise<void>((resolve, reject) => {
    const done = (fn: () => void) => () => {
      clearTimeout(timer);
      video.removeEventListener(event, ok);
      video.removeEventListener('error', fail);
      fn();
    };
    const ok = done(resolve);
    const fail = done(() => reject(new Error(`The video could not be read (${what}).`)));
    const timer = setTimeout(done(() => reject(new Error(`Timed out while ${what}.`))), TIMEOUT_MS);
    video.addEventListener(event, ok, { once: true });
    video.addEventListener('error', fail, { once: true });
  });
}

export async function captureLastFrame(
  url: string,
  clip: Pick<Clip, 'name' | 'fileName'>,
  inPoint: number,
  outPoint: number,
): Promise<LastFrame> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    const loaded = waitFor(video, 'loadeddata', 'loading the clip');
    video.src = url;
    await loaded;
    const time = lastFrameTime(inPoint, outPoint, video.duration);
    const seeked = waitFor(video, 'seeked', 'seeking to the Out point');
    video.currentTime = time;
    await seeked;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error('The clip has no video frame.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');
    ctx.drawImage(video, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The PNG could not be created.');
    return { blob, fileName: lastFrameFileName(clip), width, height, time };
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

/** Triggers a browser download of a blob. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
