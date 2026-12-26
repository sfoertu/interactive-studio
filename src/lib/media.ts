import type { Waveform } from '../store/project';

function waitFor(el: HTMLMediaElement, event: string, timeoutMs = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timer);
      el.removeEventListener(event, onEvent);
      el.removeEventListener('error', onError);
    };
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('The file could not be decoded by this browser.'));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for "${event}".`));
    }, timeoutMs);
    el.addEventListener(event, onEvent);
    el.addEventListener('error', onError);
  });
}

export interface VideoProbe {
  duration: number;
  width: number;
  height: number;
  thumbnail: string;
}

const THUMB_MAX = 320;

/** Reads duration + dimensions and grabs a thumbnail frame from a local video URL. */
export async function probeVideo(url: string): Promise<VideoProbe> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    const loaded = waitFor(video, 'loadedmetadata');
    video.src = url;
    await loaded;

    let duration = video.duration;
    // Some WebM files report Infinity until the end has been seeked.
    if (!Number.isFinite(duration) || duration <= 0) {
      const changed = waitFor(video, 'durationchange', 5000).catch(() => undefined);
      video.currentTime = Number.MAX_SAFE_INTEGER;
      await changed;
      duration = video.duration;
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Could not read the clip duration.');
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error('The file has no video track.');

    const seeked = waitFor(video, 'seeked', 8000);
    video.currentTime = Math.min(1, duration * 0.25);
    await seeked;
    if (video.readyState < 2) await waitFor(video, 'loadeddata', 5000).catch(() => undefined);

    const scale = THUMB_MAX / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    return { duration, width, height, thumbnail: canvas.toDataURL('image/jpeg', 0.75) };
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

const MAX_DECODE_BYTES = 300 * 1024 * 1024;
const WAVEFORM_BINS = 480;

/** Decodes the audio track on-device and reduces it to peak amplitudes. Null when there is no audio. */
export async function computeWaveform(file: File): Promise<Waveform | null> {
  if (file.size > MAX_DECODE_BYTES) return null;
  try {
    const data = await file.arrayBuffer();
    const ctx = new OfflineAudioContext(1, 1, 22050);
    const buffer = await ctx.decodeAudioData(data);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    const length = buffer.length;
    if (!length || channels.length === 0) return null;

    const binSize = Math.max(1, Math.floor(length / WAVEFORM_BINS));
    const bins = Math.min(WAVEFORM_BINS, Math.ceil(length / binSize));
    const stride = Math.max(1, Math.floor(binSize / 256));
    const peaks: number[] = [];
    let max = 0;
    for (let b = 0; b < bins; b++) {
      const start = b * binSize;
      const end = Math.min(length, start + binSize);
      let peak = 0;
      for (let i = start; i < end; i += stride) {
        for (const channel of channels) {
          const v = Math.abs(channel[i]);
          if (v > peak) peak = v;
        }
      }
      peaks.push(peak);
      if (peak > max) max = peak;
    }
    const norm = max > 1e-4 ? max : 1;
    return {
      peaks: peaks.map((p) => Math.round((p / norm) * 100) / 100),
      duration: buffer.duration,
    };
  } catch {
    return null;
  }
}

/** Reads the duration of a local audio file URL (.mp3 / .wav). */
export async function probeAudio(url: string): Promise<{ duration: number }> {
  const audio = document.createElement('audio');
  audio.preload = 'metadata';
  try {
    const loaded = waitFor(audio, 'loadedmetadata');
    audio.src = url;
    await loaded;
    let duration = audio.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      const changed = waitFor(audio, 'durationchange', 5000).catch(() => undefined);
      audio.currentTime = Number.MAX_SAFE_INTEGER;
      await changed;
      duration = audio.duration;
    }
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not read the audio duration.');
    return { duration };
  } finally {
    audio.removeAttribute('src');
    audio.load();
  }
}
