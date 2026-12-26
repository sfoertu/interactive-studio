/**
 * Pure maths for moving and resizing an effect strip on the Effects track. Every time is in seconds from the start of
 * the timeline copy that owns the effect (`ClipEffect.start`), so the result is bounded by that copy: start ≥ 0 and
 * end ≤ its length. The pointer delta is already converted to seconds by the caller (dx / pixels-per-second).
 */

/** Shortest effect a drag or a typed value can make (s). An effect stored shorter keeps its own length as the floor. */
export const MIN_FX_DRAG = 0.2;

/** Snap distance on screen (px): within it the edge lands on a snap target. */
export const FX_SNAP_PX = 8;

export type FxDragPart = 'move' | 'start' | 'end';

export interface FxRange {
  start: number;
  duration: number;
}

export interface FxDragInput extends FxRange {
  /** Which part is dragged: the body (move), the left edge (start) or the right edge (end). */
  part: FxDragPart;
  /** Pointer travel since the drag began, in seconds. */
  dt: number;
  /** Length of the copy that owns the effect (s). */
  length: number;
  /** Times an edge may snap to (s, copy time): playhead, the copy's edges, other effects' edges. */
  snaps?: readonly number[];
  /** Snap distance in seconds (FX_SNAP_PX / pixels-per-second); 0 turns snapping off. */
  tolerance?: number;
  /** Minimum duration (defaults to MIN_FX_DRAG, never more than the effect's own length when it is already shorter). */
  min?: number;
}

export interface FxDragResult extends FxRange {
  /** The snap target an edge landed on (copy time), for the guide line; null when nothing snapped. */
  snappedTo: number | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
/** Rounds to a hundredth so floating-point noise never shows in the Inspector. */
const tidy = (v: number) => Math.round(v * 100) / 100;

/** The closest snap target within `tolerance` of `t`, or null. */
export function nearestSnap(t: number, snaps: readonly number[], tolerance: number): number | null {
  let best: number | null = null;
  for (const s of snaps) {
    const d = Math.abs(s - t);
    if (d <= tolerance && (best === null || d < Math.abs(best - t))) best = s;
  }
  return best;
}

/**
 * Where the effect goes for a pointer travel of `dt`:
 * - move: start shifts, duration stays; clamped to 0 … length − duration; snaps whichever edge is closer to a target;
 * - start: the left edge moves, the end stays fixed; duration ≥ min;
 * - end: the right edge moves, the start stays fixed; duration ≥ min, end ≤ length.
 */
export function dragFx(input: FxDragInput): FxDragResult {
  const { part, dt, length } = input;
  const start0 = input.start;
  const dur0 = input.duration;
  const end0 = start0 + dur0;
  const min = Math.min(input.min ?? MIN_FX_DRAG, dur0, length);
  const snaps = input.snaps ?? [];
  const tol = input.tolerance ?? 0;

  if (part === 'move') {
    const maxStart = Math.max(0, length - dur0);
    let start = clamp(start0 + dt, 0, maxStart);
    let snappedTo: number | null = null;
    if (tol > 0) {
      const a = nearestSnap(start, snaps, tol);
      const b = nearestSnap(start + dur0, snaps, tol);
      const da = a === null ? Infinity : Math.abs(a - start);
      const db = b === null ? Infinity : Math.abs(b - (start + dur0));
      if (a !== null && da <= db && a >= 0 && a <= maxStart) {
        start = a;
        snappedTo = a;
      } else if (b !== null && b - dur0 >= 0 && b - dur0 <= maxStart) {
        start = b - dur0;
        snappedTo = b;
      }
    }
    return { start: tidy(start), duration: tidy(dur0), snappedTo };
  }

  if (part === 'start') {
    let start = clamp(start0 + dt, 0, end0 - min);
    let snappedTo: number | null = null;
    const s = tol > 0 ? nearestSnap(start, snaps, tol) : null;
    if (s !== null && s >= 0 && s <= end0 - min) {
      start = s;
      snappedTo = s;
    }
    return { start: tidy(start), duration: tidy(end0 - start), snappedTo };
  }

  let end = clamp(end0 + dt, start0 + min, length);
  let snappedTo: number | null = null;
  const s = tol > 0 ? nearestSnap(end, snaps, tol) : null;
  if (s !== null && s >= start0 + min && s <= length) {
    end = s;
    snappedTo = s;
  }
  return { start: tidy(start0), duration: tidy(end - start0), snappedTo };
}

/**
 * A range typed in the Inspector, made valid for the copy: start inside 0 … length − min, end after start + min and by
 * the copy's end. `fixed` says which value the user just typed, so the other one gives way.
 */
export function fitFxRange(start: number, end: number, length: number, fixed: 'start' | 'end', min = MIN_FX_DRAG): FxRange {
  const m = Math.min(min, length);
  if (fixed === 'start') {
    const s = clamp(start, 0, length - m);
    const e = clamp(Math.max(end, s + m), s + m, length);
    return { start: tidy(s), duration: tidy(e - s) };
  }
  const e = clamp(end, m, length);
  const s = clamp(Math.min(start, e - m), 0, e - m);
  return { start: tidy(s), duration: tidy(e - s) };
}
