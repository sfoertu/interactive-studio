import { clampGain, fadeEnvelope } from '../audio';

/**
 * Audio export (Audio panel): uncompressed PCM .wav files of one clip or of the whole mix. Pure functions — the
 * browser decodes / mixes (OfflineAudioContext, `audioMix.ts`) and hands the channel data here.
 *
 * MP3 is not offered: every client-side MP3 encoder found (lamejs, @breezystack/lamejs, LAME in WebAssembly,
 * @mediabunny/mp3-encoder) is LGPL or MPL, outside the project's MIT / ISC rule.
 */

export const WAV_HEADER_BYTES = 44;

/** The sample frames [start, end) of a trim range In … Out in a buffer of `length` frames at `sampleRate`. */
export function sampleRange(inPoint: number, outPoint: number, sampleRate: number, length: number) {
  const start = Math.min(length, Math.max(0, Math.round(inPoint * sampleRate)));
  const end = Math.min(length, Math.max(start, Math.round(outPoint * sampleRate)));
  return { start, end };
}

export interface EnvelopeSettings {
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
}

/**
 * Multiplies the channels in place by the clip's gain: volume (0–200 %, clamped), mute, and the same S-curve
 * Fade In / Fade Out as playback (`fadeEnvelope`, seconds from the slice's start / to its end).
 */
export function applyEnvelope(channels: Float32Array[], sampleRate: number, s: EnvelopeSettings) {
  const frames = channels[0]?.length ?? 0;
  const length = frames / sampleRate;
  const volume = s.muted ? 0 : clampGain(s.volume);
  for (let i = 0; i < frames; i++) {
    // Each sample's gain at its own centre, so a fade reaches exactly 0 only outside the slice.
    const g = volume * fadeEnvelope(s.fadeIn, s.fadeOut, length, (i + 0.5) / sampleRate);
    for (const ch of channels) ch[i] *= g;
  }
  return channels;
}

/** One clip's sound as it plays: the In … Out slice of its decoded source with its volume and fades. */
export function renderClipChannels(
  source: { numberOfChannels: number; sampleRate: number; length: number; getChannelData(i: number): Float32Array },
  clip: EnvelopeSettings & { inPoint: number; outPoint: number },
): Float32Array[] {
  const { start, end } = sampleRange(clip.inPoint, clip.outPoint, source.sampleRate, source.length);
  const channels = Array.from({ length: Math.max(1, source.numberOfChannels) }, (_, c) =>
    source.getChannelData(Math.min(c, source.numberOfChannels - 1)).slice(start, end),
  );
  return applyEnvelope(channels, source.sampleRate, clip);
}

/** A 16-bit PCM RIFF / WAVE file of the channels (interleaved; samples clipped to −1 … 1). */
export function encodeWav(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const numChannels = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const blockAlign = numChannels * 2;
  const dataBytes = frames * blockAlign;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // byte rate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, dataBytes, true);
  let at = WAV_HEADER_BYTES;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const v = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      view.setInt16(at, v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff), true);
      at += 2;
    }
  }
  return buffer;
}

/** A safe download name: the clip name without characters file systems refuse. */
export function audioFileName(name: string, ext = 'wav') {
  const base = name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'audio';
  return `${base}.${ext}`;
}
