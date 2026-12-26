import type { Effects } from '../store/project';

/**
 * Keyframed colour (brightness / contrast / saturation) of one timeline copy. Pure maths, unit-tested.
 *
 * A key sits at `t` timeline seconds from the copy's start (the same clock as its animated effects, so Play,
 * scrubbing, Preview and the export read the same value). With no keys the copy's static `effects` apply; with
 * keys the colour is linearly interpolated between them and held before the first / after the last key.
 * Stored as the optional `SequenceItem.colorKeys` (persist stays v10; cleaned on load by `normalizeColorKeys`).
 */
export interface ColorKey extends Effects {
  /** Timeline seconds from the copy's start. */
  t: number;
}

const FPS = 30;
/** Keys closer than half a frame are one key: a new one replaces it. */
export const KEY_MERGE = 0.5 / FPS;
/** Live recording writes at most one key per this many timeline seconds (newer moves replace the last key). */
export const RECORD_GAP = 0.1;
/** Factors are CSS filter values, 0–200 %. */
export const COLOR_MIN = 0;
export const COLOR_MAX = 2;

const clampN = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const frame = (t: number) => Math.round(t * FPS) / FPS;
const factor = (v: number) => (Number.isFinite(v) ? Math.round(clampN(v, COLOR_MIN, COLOR_MAX) * 1000) / 1000 : 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** A clean key: time on a whole frame inside 0 … len, factors inside 0–2. */
export function clampKey(k: ColorKey, len: number): ColorKey {
  return {
    t: clampN(frame(k.t), 0, Math.max(0, len)),
    brightness: factor(k.brightness),
    contrast: factor(k.contrast),
    saturation: factor(k.saturation),
  };
}

/** Sorted by time, clamped, and never two keys within `KEY_MERGE` (the later one in the list wins). */
export function clampKeys(keys: readonly ColorKey[], len: number): ColorKey[] {
  const out: ColorKey[] = [];
  for (const raw of keys) {
    const k = clampKey(raw, len);
    const i = out.findIndex((o) => Math.abs(o.t - k.t) < KEY_MERGE);
    if (i >= 0) out[i] = k;
    else out.push(k);
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Colour at copy time `u`: interpolated between keys (held outside them), else the static values. */
export function colorAt(item: { effects: Effects; colorKeys?: readonly ColorKey[] }, u: number): Effects {
  const keys = item.colorKeys;
  if (!keys || keys.length === 0) return item.effects;
  return interpolate(keys, u);
}

/** Linear interpolation over sorted keys (at least one). */
export function interpolate(keys: readonly ColorKey[], u: number): Effects {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (u <= first.t) return pick(first);
  if (u >= last.t) return pick(last);
  let i = 1;
  while (keys[i].t < u) i++;
  const a = keys[i - 1];
  const b = keys[i];
  const k = b.t > a.t ? (u - a.t) / (b.t - a.t) : 1;
  return { brightness: lerp(a.brightness, b.brightness, k), contrast: lerp(a.contrast, b.contrast, k), saturation: lerp(a.saturation, b.saturation, k) };
}

const pick = (k: Effects): Effects => ({ brightness: k.brightness, contrast: k.contrast, saturation: k.saturation });

/** Adds a key at `t` (or replaces the one within `window`, default half a frame). Returns a new sorted list. */
export function upsertKey(keys: readonly ColorKey[], t: number, values: Effects, len: number, window = KEY_MERGE): ColorKey[] {
  const k = clampKey({ t, ...values }, len);
  const rest = keys.filter((o) => Math.abs(o.t - k.t) >= Math.max(window, KEY_MERGE));
  return clampKeys([...rest, k], len);
}

/** Index of the key at `t` (within half a frame), else -1. */
export const keyIndexAt = (keys: readonly ColorKey[], t: number) => keys.findIndex((k) => Math.abs(k.t - t) < KEY_MERGE);

/** Removes the key at index `i`. */
export const removeKey = (keys: readonly ColorKey[], i: number) => keys.filter((_, j) => j !== i);

/**
 * Moves key `i` to `t`, kept strictly between its neighbours (one frame apart), so keys never swap order.
 * Returns the new list.
 */
export function moveKey(keys: readonly ColorKey[], i: number, t: number, len: number): ColorKey[] {
  const lo = i > 0 ? keys[i - 1].t + 1 / FPS : 0;
  const hi = i < keys.length - 1 ? keys[i + 1].t - 1 / FPS : len;
  const nt = clampN(frame(t), lo, Math.max(lo, hi));
  return keys.map((k, j) => (j === i ? { ...k, t: nt } : k));
}

/** Shifts every key by `dt`, the whole group staying inside 0 … len. */
export function shiftKeys(keys: readonly ColorKey[], dt: number, len: number): ColorKey[] {
  if (!keys.length) return [];
  const d = clampN(dt, -keys[0].t, len - keys[keys.length - 1].t);
  return keys.map((k) => ({ ...k, t: frame(k.t + d) }));
}

/**
 * Maps the keys' range (first … last key) onto `start … end` (seconds), scaling the keys in between. A single key
 * moves to `start`. Used by the Inspector's Start / End fields.
 */
export function rescaleKeys(keys: readonly ColorKey[], start: number, end: number, len: number): ColorKey[] {
  if (!keys.length) return [];
  const s = clampN(start, 0, len);
  if (keys.length === 1) return clampKeys([{ ...keys[0], t: s }], len);
  const e = clampN(end, s + (keys.length - 1) / FPS, len);
  const a = keys[0].t;
  const b = keys[keys.length - 1].t;
  const span = b - a || 1;
  return clampKeys(
    keys.map((k) => ({ ...k, t: s + ((k.t - a) / span) * (e - s) })),
    len,
  );
}

/** The keys split at copy time `at`: each part keeps its keys plus one at the cut holding the colour there. */
export function splitKeys(keys: readonly ColorKey[] | undefined, at: number, len: number): [ColorKey[] | undefined, ColorKey[] | undefined] {
  if (!keys || keys.length === 0) return [keys ? [] : undefined, keys ? [] : undefined];
  const mid = { t: at, ...interpolate(keys, at) };
  const first = clampKeys([...keys.filter((k) => k.t < at - KEY_MERGE), mid], at);
  const second = clampKeys(
    [{ ...mid, t: 0 }, ...keys.filter((k) => k.t > at + KEY_MERGE).map((k) => ({ ...k, t: k.t - at }))],
    Math.max(0, len - at),
  );
  return [first, second];
}

/** Cleans stored keys (any shape) for a copy of length `len`; undefined when there were none. */
export function normalizeColorKeys(list: unknown, len: number): ColorKey[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const ok = list.filter(
    (k): k is ColorKey =>
      !!k && typeof k === 'object' && ['t', 'brightness', 'contrast', 'saturation'].every((f) => typeof (k as Record<string, unknown>)[f] === 'number'),
  );
  return ok.length ? clampKeys(ok, len) : undefined;
}

/**
 * Live recording state of one take (one Record session on one copy). `record` is pure: it returns the new key list
 * and the state to pass next time.
 * - The first move of a take first anchors the colour the copy had there (one frame before), so the change starts
 *   from it instead of jumping from the copy's start.
 * - Later moves within `RECORD_GAP` timeline seconds of the take's last key update that key's values instead of
 *   adding another, so a slider dragged during playback leaves about ten keys a second, not one per input event.
 */
export interface RecordTake {
  /** Time of the last key this take wrote, null before the first. */
  lastT: number | null;
}

export const newTake = (): RecordTake => ({ lastT: null });

export function record(
  item: { effects: Effects; colorKeys?: readonly ColorKey[] },
  take: RecordTake,
  u: number,
  values: Effects,
  len: number,
): { keys: ColorKey[]; take: RecordTake } {
  let keys = [...(item.colorKeys ?? [])];
  const t = clampN(frame(u), 0, len);
  if (take.lastT === null) {
    const before = Math.max(0, t - 1 / FPS);
    if (before < t && keyIndexAt(keys, before) < 0) keys = upsertKey(keys, before, colorAt(item, before), len);
    keys = upsertKey(keys, t, values, len);
    return { keys, take: { lastT: t } };
  }
  // Inside the gap: the take's last key takes the new values and keeps its time (also when the playhead went back a
  // little); past it, a new key.
  if (Math.abs(t - take.lastT) < RECORD_GAP) {
    return { keys: upsertKey(keys, take.lastT, values, len), take };
  }
  keys = upsertKey(keys, t, values, len);
  return { keys, take: { lastT: t } };
}
