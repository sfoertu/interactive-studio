import { useMemo } from 'react';
import { clampGain, fadeCurve, powerIn, powerOut } from './audio';
import {
  itemLength,
  NEUTRAL_EFFECTS,
  useProject,
  type Clip,
  type ClipEffect,
  type Effects,
  type SequenceItem,
  type TransitionKind,
  type WipeDirection,
} from '../store/project';
import { smoothstep } from './ease';
import { clamp } from './time';
import type { ColorKey } from './colorKeys';
import { glTransitionFallbackStyle } from './transitionsGl';

export interface TimelineItem {
  id: string;
  index: number;
  clip: Clip;
  /** This placement's own source-time trim. */
  inPoint: number;
  outPoint: number;
  /** Transition length shared with the previous item (0 = straight cut). */
  overlapIn: number;
  /** Kind of the incoming transition (meaningful when overlapIn > 0). */
  transitionKind: TransitionKind;
  /** Settings of the incoming transition (wipe direction / softness, zoom quickness). */
  transitionSettings: TransitionSettings;
  speed: number;
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  effects: Effects;
  /** Keyframed colour (times relative to `start`); overrides `effects` when present — see `colorAt`. */
  colorKeys?: ColorKey[];
  /** Animated effects of this copy (times relative to `start`). */
  fx: ClipEffect[];
  /** Position on the sequence time scale (seconds). */
  start: number;
  end: number;
  length: number;
}

export interface TimelineLayout {
  items: TimelineItem[];
  total: number;
}

/**
 * The time span the timeline's width shows at zoom 1. It grows when the sequence grows past it but never shrinks on
 * its own, so a trim, delete or split visibly shortens the clip against the same ruler; Fit / zoom re-fit it (null).
 */
export function nextTimelineSpan(span: number | null, total: number): number {
  return span === null || total > span ? total : span;
}

/** Where one copy sits in Trim Mode's view, on the timeline's display scale (seconds). */
export interface TrimView {
  itemId: string;
  /** Start of the copy's whole source (what is cut off from the head begins here). */
  fullStart: number;
  /** The kept range. */
  keptStart: number;
  keptEnd: number;
  /** End of the copy's whole source. */
  fullEnd: number;
  /** Cut-off head and tail, in timeline seconds. */
  head: number;
  tail: number;
  /** Sequence time → display time, and back (a time inside a cut-off part maps to the nearest kept edge). */
  toView: (t: number) => number;
  fromView: (v: number) => number;
}

/**
 * Trim Mode's display: the copy is drawn at its whole source length (the cut-off head and tail shown beside the
 * kept range) and every later copy moves right to make room. Display only — the stored sequence is untouched.
 */
export function trimViewLayout(layout: TimelineLayout, itemId: string): { layout: TimelineLayout; view: TrimView } | null {
  const it = layout.items.find((i) => i.id === itemId);
  if (!it) return null;
  const speed = it.speed || 1;
  const head = Math.max(0, it.inPoint) / speed;
  const tail = Math.max(0, it.clip.duration - it.outPoint) / speed;
  const shift = head + tail;
  const items = layout.items.map((i) => {
    if (i.index < it.index) return i;
    if (i.id !== it.id) return { ...i, start: i.start + shift, end: i.end + shift };
    return { ...i, inPoint: 0, outPoint: i.clip.duration, length: i.length + shift, end: i.start + i.length + shift };
  });
  const fullStart = it.start;
  const keptStart = it.start + head;
  const keptEnd = keptStart + it.length;
  const fullEnd = keptEnd + tail;
  const view: TrimView = {
    itemId,
    fullStart,
    keptStart,
    keptEnd,
    fullEnd,
    head,
    tail,
    toView: (t) => (t < it.start ? t : t <= it.end ? t + head : t + shift),
    fromView: (v) => (v < fullStart ? v : v < keptStart ? it.start : v <= keptEnd ? v - head : v < fullEnd ? it.end : v - shift),
  };
  return { layout: { items, total: layout.total + shift }, view };
}

/**
 * Display-only shift used while an In edge is dragged: the store has already rippled later items left by `dt`
 * (timeline seconds); shifting the dragged item and everything after it back by `dt` keeps its Out end and the
 * following clips where they were, so the In edge follows the pointer. The ripple shows on release.
 */
export function holdTrimEnd(layout: TimelineLayout, fromIndex: number, dt: number): TimelineLayout {
  if (!dt) return layout;
  return {
    items: layout.items.map((i) => (i.index < fromIndex ? i : { ...i, start: i.start + dt, end: i.end + dt })),
    total: layout.total + dt,
  };
}

/**
 * Lays items out back to back: each lasts its own Out − In, so trims ripple automatically.
 * An item with a crossfade starts `overlapIn` seconds before the previous item ends.
 */
export function buildLayout(sequence: SequenceItem[], clips: Clip[]): TimelineLayout {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const items: TimelineItem[] = [];
  let t = 0;
  for (const entry of sequence) {
    const clip = byId.get(entry.clipId);
    if (!clip) continue;
    const length = itemLength(entry);
    const prev = items[items.length - 1];
    const tr = entry.transition;
    const overlapIn = prev && tr && tr.fromItemId === prev.id ? Math.min(tr.duration, length, prev.length) : 0;
    const start = t - overlapIn;
    items.push({
      id: entry.id,
      index: items.length,
      clip,
      inPoint: entry.inPoint,
      outPoint: entry.outPoint,
      overlapIn,
      transitionKind: tr?.kind ?? 'crossfade',
      transitionSettings: {
        direction: tr?.direction ?? DEFAULT_TRANSITION_SETTINGS.direction,
        softness: tr?.softness ?? DEFAULT_TRANSITION_SETTINGS.softness,
        quickness: tr?.quickness ?? DEFAULT_TRANSITION_SETTINGS.quickness,
      },
      speed: entry.speed || 1,
      volume: entry.volume ?? 1,
      muted: Boolean(entry.muted),
      fadeIn: entry.fadeIn ?? 0,
      fadeOut: entry.fadeOut ?? 0,
      effects: entry.effects ?? NEUTRAL_EFFECTS,
      colorKeys: entry.colorKeys,
      fx: entry.fx ?? [],
      start,
      end: start + length,
      length,
    });
    t = start + length;
  }
  return { items, total: t };
}

export interface SequenceFrame {
  /** Item that owns the playhead (the outgoing one during a crossfade). */
  cur: TimelineItem | null;
  /** Following item: preloaded, and fading in while the playhead is inside its crossfade. */
  next: TimelineItem | null;
  /** 0–1 progress of the transition into `next` (0 outside it). */
  fade: number;
  kind: TransitionKind;
  settings: TransitionSettings;
  /** Which item each of the two <video> slots shows (items alternate slots by index). */
  slots: [TimelineItem | null, TimelineItem | null];
}

export function computeFrame(layout: TimelineLayout, t: number): SequenceFrame {
  const cur = itemAt(layout, t);
  if (!cur) return { cur: null, next: null, fade: 0, kind: 'crossfade', settings: DEFAULT_TRANSITION_SETTINGS, slots: [null, null] };
  const next = layout.items[cur.index + 1] ?? null;
  const fade =
    next && next.overlapIn > 0 && t >= next.start ? clamp((t - next.start) / next.overlapIn, 0, 1) : 0;
  const slots: [TimelineItem | null, TimelineItem | null] = [null, null];
  slots[cur.index % 2] = cur;
  if (next) slots[next.index % 2] = next;
  return {
    cur,
    next,
    fade,
    kind: next?.transitionKind ?? 'crossfade',
    settings: next?.transitionSettings ?? DEFAULT_TRANSITION_SETTINGS,
    slots,
  };
}

export function useTimelineLayout() {
  const sequence = useProject((s) => s.sequence);
  const clips = useProject((s) => s.clips);
  return useMemo(() => buildLayout(sequence, clips), [sequence, clips]);
}

export const getLayout = () => {
  const s = useProject.getState();
  return buildLayout(s.sequence, s.clips);
};

/** Item under sequence time `t` (the last item when `t` is at or past the end). */
export function itemAt(layout: TimelineLayout, t: number): TimelineItem | null {
  const { items } = layout;
  if (items.length === 0) return null;
  for (const item of items) if (t < item.end) return item;
  return items[items.length - 1];
}

/** Source-clip time for sequence time `t` inside `item`. */
export const localTime = (item: TimelineItem, t: number) =>
  clamp(item.inPoint + (t - item.start) * item.speed, item.inPoint, item.outPoint);

/** Sequence time shown by `item`'s video at source time `videoTime` (the inverse of localTime, inside the item). */
export const sequenceTimeOf = (item: TimelineItem, videoTime: number) =>
  item.start + (clamp(videoTime, item.inPoint, item.outPoint) - item.inPoint) / item.speed;

/**
 * How far the incoming video may be from the outgoing item's end when a transition hands over to it before it is
 * re-seated (seconds of sequence time). Larger than the in-transition correction (0.15 s of source time) so a video that
 * stayed in step is never seeked at the handoff.
 */
export const HANDOFF_TOLERANCE = 0.2;

/**
 * The end of a transition: the outgoing item has reached its Out and the incoming one, already playing, becomes the
 * clock. Works the same for two copies of one video (each copy has its own slot) and for two different videos.
 * - `seek`: null when the incoming video is within HANDOFF_TOLERANCE (it keeps playing untouched); otherwise the source
 *   time to re-seat it at, exactly where the outgoing item ended.
 * - `time`: the playhead after the handoff, never before the outgoing item's end, so the playhead does not step back
 *   into the transition (which would bring the outgoing picture back for a frame).
 * - `floor`: the playhead holds at least here until the incoming video's own time passes it (a video a few frames
 *   behind catches up while it plays, instead of being seeked).
 */
export function transitionHandoff(next: TimelineItem, videoTime: number, outEnd: number): { seek: number | null; time: number; floor: number } {
  const own = sequenceTimeOf(next, videoTime);
  if (Math.abs(own - outEnd) > HANDOFF_TOLERANCE) return { seek: localTime(next, outEnd), time: outEnd, floor: outEnd };
  return { seek: null, time: Math.max(own, outEnd), floor: outEnd };
}

/** The playhead from the current video's own time, held at `floor` until that time reaches it (see transitionHandoff). */
export const clockTime = (item: TimelineItem, videoTime: number, floor: number | null) => {
  const t = item.start + Math.max(0, videoTime - item.inPoint) / item.speed;
  return floor !== null && t < floor ? floor : t;
};

/**
 * How far past the exact source time a still frame is sampled (seconds). A seek to exactly a frame boundary is
 * ambiguous: source timestamps are rounded to the container's time scale (e.g. 4.666667 s for frame 140 at 30 fps),
 * so a seek to 4.6666… s returns the previous frame. 1 ms clears that rounding but stays far inside the shortest
 * source frame (8.3 ms at 120 fps), so it never skips to the next frame. Same idea as `BEFORE_OUT` in frameGrab.
 */
export const SAMPLE_EPSILON = 0.001;

/**
 * Source time to seek to when showing the still frame at sequence time `t`: the export (every frame) and the
 * paused monitor both use it, so they pick the same source frame. Playback keeps `localTime` (the video is the clock).
 */
export const sampleTime = (item: TimelineItem, t: number) =>
  clamp(localTime(item, t) + SAMPLE_EPSILON, item.inPoint, Math.max(item.inPoint, item.outPoint - SAMPLE_EPSILON));

/** CSS filter for an item's colour effects (undefined when neutral). */
export function effectsFilter(e: Effects): string | undefined {
  if (e.brightness === 1 && e.contrast === 1 && e.saturation === 1) return undefined;
  return `brightness(${e.brightness}) contrast(${e.contrast}) saturate(${e.saturation})`;
}

/** Audio fade envelope (0–1) of an item at sequence time `t` from its own Fade In / Fade Out (smooth S-curves). */
export function fadeGain(item: Pick<TimelineItem, 'start' | 'end' | 'fadeIn' | 'fadeOut'>, t: number) {
  let g = 1;
  if (item.fadeIn > 0) g *= fadeCurve((t - item.start) / item.fadeIn);
  if (item.fadeOut > 0) g *= fadeCurve((item.end - t) / item.fadeOut);
  return g;
}

/**
 * Audio gain of a timeline item (A1) at sequence time t: volume (0–2) × its fades × the equal-power transition mix
 * (outgoing cos, incoming sin). Used by Editor playback, plain Preview and the export.
 */
export function itemGain(layout: TimelineLayout, item: TimelineItem, t: number) {
  if (item.muted || t < item.start - 1e-6 || t > item.end + 1e-6) return 0;
  let mix = 1;
  if (item.overlapIn > 0 && t < item.start + item.overlapIn) mix *= powerIn((t - item.start) / item.overlapIn);
  const next = layout.items[item.index + 1];
  if (next && next.overlapIn > 0 && t >= next.start) mix *= powerOut((t - next.start) / next.overlapIn);
  return clampGain(item.volume) * fadeGain(item, t) * mix;
}

export interface TransitionSettings {
  direction: WipeDirection;
  softness: number;
  quickness: number;
}

export const DEFAULT_TRANSITION_SETTINGS: TransitionSettings = { direction: 'right', softness: 0.5, quickness: 0.8 };

/** Edge direction as a unit-L1 vector in GL uv space (y up), and the CSS gradient keyword that matches it. */
/*! Directional Wipe / Zoom transition maths adapted from gl-transitions (https://github.com/gl-transitions/gl-transitions):
 * DirectionalWipe.glsl by gre and SimpleZoom.glsl by 0gust1 — MIT License,
 * Copyright (c) 2017-present gl-transitions contributors. See THIRD_PARTY_NOTICES.md. */
export const WIPE_DIRECTIONS: Record<WipeDirection, { v: [number, number]; css: string; label: string }> = {
  right: { v: [1, 0], css: 'to right', label: 'Left to right' },
  left: { v: [-1, 0], css: 'to left', label: 'Right to left' },
  up: { v: [0, 1], css: 'to top', label: 'Bottom to top' },
  down: { v: [0, -1], css: 'to bottom', label: 'Top to bottom' },
  upRight: { v: [0.5, 0.5], css: 'to top right', label: 'Bottom-left to top-right' },
  upLeft: { v: [-0.5, 0.5], css: 'to top left', label: 'Bottom-right to top-left' },
  downRight: { v: [0.5, -0.5], css: 'to bottom right', label: 'Top-left to bottom-right' },
  downLeft: { v: [-0.5, -0.5], css: 'to bottom left', label: 'Top-right to bottom-left' },
};

/**
 * Directional Wipe mask of the incoming picture — gl-transitions "DirectionalWipe.glsl" (author gre, MIT;
 * see THIRD_PARTY_NOTICES.md). The shader's mix factor is
 *   m = 1 − smoothstep(−s, 0, v·uv − (d − 0.5 + p·(1 + s))),  v = dir / (|dir.x| + |dir.y|),  d = v·(0.5, 0.5).
 * Measured along the CSS gradient line (position g = v·uv − min(v·uv) ∈ [0, 1]) this is
 *   m(g) = 1 − smoothstep(−s, 0, g − p·(1 + s)),
 * so a linear-gradient sampled at the smoothstep's knots reproduces the shader on the frame.
 */
export function wipeMask(direction: WipeDirection, softness: number, p: number): string {
  const s = clamp(softness, 0, 1);
  const c = p * (1 + s);
  const { css } = WIPE_DIRECTIONS[direction] ?? WIPE_DIRECTIONS.right;
  if (s < 0.005) return `linear-gradient(${css}, #000 ${(c * 100).toFixed(3)}%, transparent ${(c * 100).toFixed(3)}%)`;
  const stops: string[] = [];
  const N = 10;
  for (let k = 0; k <= N; k++) {
    const g = c - s + (s * k) / N;
    const m = 1 - smoothstep(-s, 0, g - c);
    stops.push(`rgba(0,0,0,${m.toFixed(4)}) ${(g * 100).toFixed(3)}%`);
  }
  return `linear-gradient(${css}, ${stops.join(', ')})`;
}

/** Value of the Directional Wipe mask at a point of the frame (x, y in 0–1, y down) — for tests and checks. */
export function wipeAt(direction: WipeDirection, softness: number, p: number, x: number, y: number) {
  if (p <= 0) return 0;
  const s = clamp(softness, 0, 1);
  const [vx, vy] = (WIPE_DIRECTIONS[direction] ?? WIPE_DIRECTIONS.right).v;
  const uvY = 1 - y;
  const d = vx * 0.5 + vy * 0.5;
  return 1 - smoothstep(-s, 0, vx * x + vy * uvY - (d - 0.5 + p * (1 + s)));
}

/**
 * Picture of the two slots during a transition at progress `p` (0 → 1):
 * crossfade — incoming fades in over the outgoing; dip — outgoing fades to black, then incoming fades up;
 * slide — incoming slides in from the right edge over the outgoing;
 * wipe — gl-transitions DirectionalWipe (a soft edge travels across, revealing the incoming picture);
 * zoom — gl-transitions SimpleZoom (author 0gust1, MIT): zooms into the outgoing picture, then fades to the
 * incoming one: from = zoom(uv, smoothstep(0, q, p)), mix = smoothstep(q − 0.2, 1, p).
 * whipPan / lightStreaks are shader transitions (lib/transitionsGl.ts); this is their CSS fallback, used only
 * where the shader stage is not running.
 */
export function transitionStyle(
  kind: TransitionKind,
  p: number,
  role: 'out' | 'in',
  settings: TransitionSettings = DEFAULT_TRANSITION_SETTINGS,
): { opacity: number; transform?: string; mask?: string } {
  const glFallback = glTransitionFallbackStyle(kind, p, role, settings);
  if (glFallback) return glFallback;
  if (role === 'out') {
    if (kind === 'zoom' && p > 0) {
      const q = clamp(settings.quickness, 0.2, 1);
      const a = smoothstep(0, q, p);
      // zoom(uv, a) samples 0.5 + (uv − 0.5)(1 − a): the picture is scaled by 1 / (1 − a) about the centre.
      const scale = Math.min(60, 1 / Math.max(1e-3, 1 - a));
      return { opacity: 1, transform: `scale(${scale.toFixed(4)})` };
    }
    return { opacity: kind === 'dip' ? clamp(1 - 2 * p, 0, 1) : 1 };
  }
  if (p <= 0) return { opacity: 0 };
  if (kind === 'dip') return { opacity: clamp(2 * p - 1, 0, 1) };
  if (kind === 'slide') return { opacity: 1, transform: `translateX(${((1 - p) * 100).toFixed(3)}%)` };
  if (kind === 'wipe') return { opacity: 1, mask: wipeMask(settings.direction, settings.softness, p) };
  if (kind === 'zoom') {
    const q = clamp(settings.quickness, 0.2, 1);
    return { opacity: smoothstep(q - 0.2, 1, p) };
  }
  // Crossfade — also the fallback for a kind from a newer version (K-1), in the monitor and in the export.
  return { opacity: p };
}

/** Whether `item` can be split at sequence time `t`, with the reason when it cannot. */
export function splitCheck(layout: TimelineLayout, item: TimelineItem | null, t: number): { ok: boolean; reason: string } {
  if (!item) return { ok: false, reason: 'Select a clip on the timeline' };
  const next = layout.items[item.index + 1];
  const outOverlap = next?.overlapIn ?? 0;
  if (t < item.start || t > item.end) return { ok: false, reason: 'Move the playhead over this clip to split it' };
  if (t < item.start + item.overlapIn || t > item.end - outOverlap) return { ok: false, reason: 'The playhead is inside a transition' };
  if (t <= item.start + item.overlapIn + 0.1 || t >= item.end - outOverlap - 0.1) return { ok: false, reason: 'The playhead is on the clip’s edge' };
  return { ok: true, reason: 'Split at the playhead (S)' };
}

/** Nearest item boundary (0…items.length) to sequence time `t` — used for drop / reorder targets. */
export function boundaryAt(layout: TimelineLayout, t: number): number {
  const edges = [0, ...layout.items.map((i) => i.end)];
  let best = 0;
  for (let b = 1; b < edges.length; b++) {
    if (Math.abs(edges[b] - t) < Math.abs(edges[best] - t)) best = b;
  }
  return best;
}

export const boundaryTime = (layout: TimelineLayout, boundary: number) =>
  boundary <= 0 ? 0 : (layout.items[boundary - 1]?.end ?? layout.total);

/** Source range a clip plays when reached outside the timeline order (e.g. via a choice): its first placement, else whole. */
export function rangeForClip(clip: Clip, sequence: SequenceItem[]) {
  const item = sequence.find((i) => i.clipId === clip.id);
  return item
    ? { inPoint: item.inPoint, outPoint: item.outPoint, speed: item.speed || 1 }
    : { inPoint: 0, outPoint: clip.duration, speed: 1 };
}
