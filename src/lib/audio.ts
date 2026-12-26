import { clamp, roundFrame } from './time';
import type { AudioClip } from '../store/project';

/**
 * Free audio clips (lanes A2, A3… under the linked A1 track): pure maths shared by the timeline, Editor playback,
 * plain Preview and the MP4 export, so all of them hear the same gains.
 *
 * - Volume is a gain 0–2 (0 % – 200 %).
 * - Fades are smooth S-curves (zero slope at both ends, so a fade never clicks).
 * - Two clips overlapping on one lane crossfade with equal power (cos / sin), so the overlap keeps its loudness.
 * - A lane never holds a clip inside another one, nor more than two clips at any moment; a clip that would break
 *   this is routed to the next lane down (`routeLane`).
 */

export const MAX_GAIN = 2;
/** Shortest an audio clip can be trimmed to (seconds), as MIN_TRIM for timeline copies. */
export const MIN_AUDIO = 0.2;
const EPS = 1e-6;

export const clampGain = (v: number) => (Number.isFinite(v) ? clamp(v, 0, MAX_GAIN) : 1);
export const audioLength = (a: Pick<AudioClip, 'inPoint' | 'outPoint'>) => Math.max(0, a.outPoint - a.inPoint);
export const audioEnd = (a: Pick<AudioClip, 'start' | 'inPoint' | 'outPoint'>) => a.start + audioLength(a);

/**
 * A free clip's place among the clips of the same source (split pieces, repeated uses) in timeline order: 1-based
 * `index` of `count`. Labels read "#07.2" and downloads "name-part2.wav" when a source has several clips.
 */
export function audioSegment(list: readonly AudioClip[], a: Pick<AudioClip, 'id' | 'clipId'>) {
  const same = list.filter((x) => x.clipId === a.clipId).sort((x, y) => x.start - y.start || x.lane - y.lane);
  return { index: same.findIndex((x) => x.id === a.id) + 1, count: same.length };
}
export const segmentSuffix = (seg: { index: number; count: number }) => (seg.count > 1 && seg.index > 0 ? `.${seg.index}` : '');

/** The detached audio clips of a V1 copy (Detach), in timeline order. */
export function detachedCopies(list: readonly AudioClip[], itemId: string): AudioClip[] {
  return list.filter((a) => a.detachedFrom === itemId).sort((a, b) => a.start - b.start);
}

/**
 * Solo: the soloed clip ids that still exist. When any is soloed, only those clips are heard in playback — the V1
 * copies' own sound (id null) and every other free clip are silent.
 */
export function liveSolo(solo: readonly string[], list: readonly Pick<AudioClip, 'id'>[]): Set<string> {
  const ids = new Set(list.map((a) => a.id));
  return new Set(solo.filter((id) => ids.has(id)));
}
export const soloGain = (live: ReadonlySet<string>, id: string | null) => (live.size === 0 || (id !== null && live.has(id)) ? 1 : 0);

/**
 * Listening to one source alone (Audio panel ▶): gain and end at source time `sourceTime` of a range In … Out played at
 * `speed`, with its volume (0–200 %) and S-curve fades in played seconds. Mute is ignored (a muted copy's sound is
 * usually its detached copy, still worth hearing).
 */
export function auditionFrame(
  s: { inPoint: number; outPoint: number; volume: number; fadeIn: number; fadeOut: number; speed?: number },
  sourceTime: number,
) {
  const speed = s.speed && s.speed > 0 ? s.speed : 1;
  const length = Math.max(0, s.outPoint - s.inPoint) / speed;
  const u = (sourceTime - s.inPoint) / speed;
  const done = sourceTime >= s.outPoint - 1e-3;
  return { gain: done || u < 0 ? 0 : clampGain(s.volume) * fadeEnvelope(s.fadeIn, s.fadeOut, length, u), done, progress: length > 0 ? clamp(u / length, 0, 1) : 1 };
}

/** Smooth fade shape 0 → 1 (half cosine): no step in level or slope at either end. */
export const fadeCurve = (p: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(p, 0, 1));
/** Equal-power crossfade: incoming sin, outgoing cos (sin² + cos² = 1). */
export const powerIn = (p: number) => Math.sin((Math.PI / 2) * clamp(p, 0, 1));
export const powerOut = (p: number) => Math.cos((Math.PI / 2) * clamp(p, 0, 1));

/** Fade envelope (0–1) at `u` seconds from a clip's start, for a clip `length` long. */
export function fadeEnvelope(fadeIn: number, fadeOut: number, length: number, u: number) {
  if (u < -EPS || u > length + EPS) return 0;
  let g = 1;
  if (fadeIn > 0) g *= fadeCurve(u / fadeIn);
  if (fadeOut > 0) g *= fadeCurve((length - u) / fadeOut);
  return g;
}

/** The longest Fade In (or Out) a clip `length` long takes beside the other fade. */
export const maxFade = (length: number, otherFade: number) => Math.max(0, length - Math.max(0, otherFade));
export const clampFade = (v: number, length: number, otherFade: number) =>
  Number.isFinite(v) ? clamp(v, 0, maxFade(length, otherFade)) : 0;

/** The clips on `a`'s lane that overlap its start (prev) and its end (next). */
export function laneNeighbours(clips: readonly AudioClip[], a: AudioClip): { prev: AudioClip | null; next: AudioClip | null } {
  let prev: AudioClip | null = null;
  let next: AudioClip | null = null;
  const end = audioEnd(a);
  for (const o of clips) {
    if (o.id === a.id || o.lane !== a.lane) continue;
    const oEnd = audioEnd(o);
    if (o.start < a.start - EPS && oEnd > a.start + EPS && (!prev || o.start > prev.start)) prev = o;
    else if (o.start > a.start + EPS && o.start < end - EPS && (!next || o.start < next.start)) next = o;
  }
  return { prev, next };
}

/** Same-lane overlaps: one crossfade per pair, from the later clip's start to the earlier clip's end. */
export function audioCrossfades(clips: readonly AudioClip[]): { fromId: string; toId: string; lane: number; start: number; end: number }[] {
  const out: { fromId: string; toId: string; lane: number; start: number; end: number }[] = [];
  for (const a of clips) {
    const { prev } = laneNeighbours(clips, a);
    if (prev) out.push({ fromId: prev.id, toId: a.id, lane: a.lane, start: a.start, end: Math.min(audioEnd(prev), audioEnd(a)) });
  }
  return out.sort((p, q) => p.start - q.start);
}

/**
 * Gain of a free audio clip at project time `t`: volume × its fades × the equal-power crossfade with the clip it
 * overlaps on its lane. 0 outside the clip or when muted.
 */
export function audioGainAt(a: AudioClip, t: number, clips: readonly AudioClip[]) {
  if (a.muted) return 0;
  const len = audioLength(a);
  const u = t - a.start;
  const env = fadeEnvelope(a.fadeIn, a.fadeOut, len, u);
  if (env <= 0) return 0;
  let mix = 1;
  const { prev, next } = laneNeighbours(clips, a);
  if (prev) {
    const xEnd = Math.min(audioEnd(prev), audioEnd(a));
    if (t < xEnd) mix *= powerIn((t - a.start) / Math.max(EPS, xEnd - a.start));
  }
  if (next) {
    const xEnd = Math.min(audioEnd(a), audioEnd(next));
    if (t >= next.start) mix *= powerOut((t - next.start) / Math.max(EPS, xEnd - next.start));
  }
  return clampGain(a.volume) * env * mix;
}

/** Source time of a free audio clip at project time `t`. */
export const audioSourceTime = (a: AudioClip, t: number) => a.inPoint + (t - a.start);

export interface AudioVoice {
  id: string;
  clipId: string;
  /** Where the source plays (seconds). */
  source: number;
  gain: number;
}

/** Every free audio clip sounding at project time `t` (several play at once), by lane then start. */
export function audioVoicesAt(clips: readonly AudioClip[], t: number): AudioVoice[] {
  return clips
    .filter((a) => t >= a.start - EPS && t < audioEnd(a) - EPS)
    .sort((p, q) => p.lane - q.lane || p.start - q.start)
    .map((a) => ({ id: a.id, clipId: a.clipId, source: audioSourceTime(a, t), gain: audioGainAt(a, t, clips) }));
}

/** A stretch of project time (seconds). */
export interface Span {
  start: number;
  end: number;
}

/** The A1 row as a lane for free clips (detached sound stays there, in place of the copy's linked sound). */
export const A1_LANE = -1;

/**
 * True when `cand` can sit on `lane`: it overlaps others only partly, and never where two of them already overlap.
 * On A1 (lane -1) it must also stay clear of the copies whose sound is still linked there (`blocked`).
 */
export function fitsLane(clips: readonly AudioClip[], cand: AudioClip, lane: number, blocked: readonly Span[] = []): boolean {
  const s = cand.start;
  const e = audioEnd(cand);
  if (lane < A1_LANE) return false;
  if (lane === A1_LANE && blocked.some((b) => b.start < e - EPS && b.end > s + EPS)) return false;
  const over = clips.filter((o) => o.id !== cand.id && o.lane === lane && o.start < e - EPS && audioEnd(o) > s + EPS);
  if (over.length > 2) return false;
  for (const o of over) {
    const oEnd = audioEnd(o);
    // Inside another clip, or holding one: it would hide it and no crossfade could separate them.
    if ((o.start >= s - EPS && oEnd <= e + EPS) || (s >= o.start - EPS && e <= oEnd + EPS)) return false;
  }
  if (over.length === 2) {
    const [p, q] = [...over].sort((a, b) => a.start - b.start);
    // One on each side, and they must not overlap each other (that would make three at once).
    if (!(p.start < s && q.start > s) || audioEnd(p) > q.start + EPS) return false;
  }
  return true;
}

/**
 * The lane a clip lands on: `wanted` when it fits there, else the next lane down that fits (a new one at worst).
 * A1 (lane -1) is only offered when the A1 spans still linked to copies are given (`a1Blocked`).
 */
export function routeLane(clips: readonly AudioClip[], cand: AudioClip, wanted: number, a1Blocked?: readonly Span[]): number {
  let lane = Math.max(a1Blocked ? A1_LANE : 0, Math.floor(wanted));
  while (!fitsLane(clips, cand, lane, a1Blocked)) lane++;
  return lane;
}

/** Label of a lane: A1 for the A1 row, else A2, A3… */
export const laneLabel = (lane: number) => `A${lane < 0 ? 1 : lane + 2}`;

/** Number of lanes in use (highest lane + 1). */
export const laneCount = (clips: readonly AudioClip[]) => clips.reduce((m, a) => Math.max(m, a.lane + 1), 0);

/** Renumbers lanes so none in between is empty (order kept). Returns the same array when nothing changes. */
export function compactLanes(clips: AudioClip[]): AudioClip[] {
  // A1 (lane -1) is a fixed row, not one of the lanes under it.
  const used = [...new Set(clips.map((a) => a.lane).filter((l) => l >= 0))].sort((a, b) => a - b);
  const map = new Map(used.map((lane, i) => [lane, i]));
  if (used.every((lane, i) => lane === i)) return clips;
  return clips.map((a) => (a.lane < 0 || map.get(a.lane) === a.lane ? a : { ...a, lane: map.get(a.lane)! }));
}

/* ---------- Drag maths (timeline): move, edge trim, fades, volume line ---------- */

/** Moves a clip by `dt` seconds; it lands on a whole frame and never before 0. */
export const moveAudio = (a: Pick<AudioClip, 'start'>, dt: number) => Math.max(0, roundFrame(a.start + dt));

/**
 * Trims one edge by `dt` timeline seconds. The In edge moves the clip's start with it (the Out end stays put on the
 * timeline); In stays within 0 … Out − MIN_AUDIO and never before project time 0; Out stays within
 * In + MIN_AUDIO … the source duration. Values land on whole frames.
 */
export function trimAudio(
  a: Pick<AudioClip, 'start' | 'inPoint' | 'outPoint'>,
  edge: 'in' | 'out',
  dt: number,
  sourceDuration: number,
): { start: number; inPoint: number; outPoint: number } {
  if (edge === 'out') {
    const hi = Math.max(a.inPoint + MIN_AUDIO, sourceDuration);
    return { start: a.start, inPoint: a.inPoint, outPoint: clamp(roundFrame(a.outPoint + dt), a.inPoint + MIN_AUDIO, hi) };
  }
  const lo = -Math.min(a.inPoint, a.start);
  const hi = a.outPoint - MIN_AUDIO - a.inPoint;
  let d = clamp(dt, lo, Math.max(lo, hi));
  // Land the new In on a frame, then stay inside the limits.
  d = clamp(roundFrame(a.inPoint + d) - a.inPoint, lo, Math.max(lo, hi));
  return { start: Math.max(0, a.start + d), inPoint: Math.max(0, a.inPoint + d), outPoint: a.outPoint };
}

/** Volume line: pointer height in a bar `h` px tall → gain (top = 200 %, bottom = 0 %), 1 % steps, snapping to 100 %. */
export function gainFromY(y: number, h: number) {
  if (h <= 0) return 1;
  const g = clampGain((1 - y / h) * MAX_GAIN);
  const rounded = Math.round(g * 100) / 100;
  return Math.abs(rounded - 1) <= 0.03 ? 1 : rounded;
}
/** Where the volume line is drawn for a gain (px from the bar's top). */
export const yFromGain = (g: number, h: number) => (1 - clampGain(g) / MAX_GAIN) * h;
export const gainLabel = (g: number) => `${Math.round(clampGain(g) * 100)}%`;

/** Whether an audio clip can be cut at project time `t` (both parts at least MIN_AUDIO long). */
export function audioSplitCheck(a: AudioClip | null | undefined, t: number): { ok: boolean; reason: string } {
  if (!a) return { ok: false, reason: 'Select an audio clip' };
  if (t <= a.start + MIN_AUDIO || t >= audioEnd(a) - MIN_AUDIO) return { ok: false, reason: 'Move the playhead inside the audio clip' };
  return { ok: true, reason: 'Split the audio clip at the playhead (S)' };
}
