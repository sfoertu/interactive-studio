import { itemGain, type TimelineLayout } from '../sequence';
import { audioEnd, audioGainAt } from '../audio';
import type { AudioClip } from '../../store/project';

/**
 * The soundtrack mix shared by the MP4 export and Audio export (Export Mix): the V1 copies' own sound (A1) and the
 * free audio clips, each with the same gains as the monitor (volume, mute, S-curve fades, equal-power transition and
 * same-lane crossfade mixes), rendered in an OfflineAudioContext.
 */

export const SAMPLE_RATE = 48000;

export interface MixInput {
  layout: TimelineLayout;
  audioClips?: AudioClip[];
  /** Object URL of each clip whose sound is mixed. */
  urls: Record<string, string>;
  signal: AbortSignal;
  onProgress: (p: { phase: 'audio'; done: number; total: number }) => void;
  /** Where the mix ends (default: the timeline's end — the MP4 export cuts free audio there). */
  until?: number;
}

const abortError = () => new DOMException('Export cancelled', 'AbortError');
export const checkAbort = (signal: AbortSignal) => {
  if (signal.aborted) throw abortError();
};

/** A gain curve sampled 200× a second over [from, to] (the same gain functions as the monitor). */
export function gainCurve(from: number, to: number, at: (t: number) => number) {
  const steps = Math.max(2, Math.ceil((to - from) * 200));
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) curve[i] = at(from + ((to - from) * i) / (steps - 1));
  return curve;
}

/** The whole mix as a stereo 48 kHz buffer, or null when nothing in it has sound. */
export async function mixAudio(input: MixInput): Promise<AudioBuffer | null> {
  const { layout, urls, signal } = input;
  const until = input.until ?? layout.total;
  const length = Math.max(1, Math.ceil(until * SAMPLE_RATE));
  const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);
  const decoded = new Map<string, AudioBuffer | null>();
  const decode = async (clipId: string) => {
    if (!decoded.has(clipId)) {
      try {
        const bytes = await (await fetch(urls[clipId])).arrayBuffer();
        decoded.set(clipId, await ctx.decodeAudioData(bytes));
      } catch {
        decoded.set(clipId, null); // no audio track
      }
    }
    return decoded.get(clipId) ?? null;
  };
  const free = (input.audioClips ?? []).filter((a) => !a.muted && a.volume > 0 && a.start < until && urls[a.clipId]);
  const total = layout.items.length + free.length;
  let any = false;
  let done = 0;
  for (const item of layout.items) {
    checkAbort(signal);
    input.onProgress({ phase: 'audio', done: done++, total });
    if (item.muted || item.volume <= 0 || item.start >= until) continue;
    const buffer = await decode(item.clip.id);
    if (!buffer) continue;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = item.speed;
    const gain = ctx.createGain();
    const curve = gainCurve(item.start, item.end, (t) => itemGain(layout, item, t));
    gain.gain.setValueAtTime(curve[0], 0);
    gain.gain.setValueCurveAtTime(curve, item.start, Math.max(0.001, item.end - item.start));
    src.connect(gain).connect(ctx.destination);
    src.start(item.start, item.inPoint, Math.max(0, item.outPoint - item.inPoint));
    any = true;
  }
  // Free audio clips: each plays at its own time, all at once where they overlap; same-lane overlaps crossfade.
  const all = input.audioClips ?? [];
  for (const a of free) {
    checkAbort(signal);
    input.onProgress({ phase: 'audio', done: done++, total });
    const buffer = await decode(a.clipId);
    if (!buffer) continue;
    const end = Math.min(audioEnd(a), until);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    const curve = gainCurve(a.start, end, (t) => audioGainAt(a, t, all));
    gain.gain.setValueAtTime(curve[0], 0);
    gain.gain.setValueCurveAtTime(curve, a.start, Math.max(0.001, end - a.start));
    src.connect(gain).connect(ctx.destination);
    src.start(a.start, a.inPoint, Math.max(0, end - a.start));
    any = true;
  }
  if (!any) return null;
  return ctx.startRendering();
}
