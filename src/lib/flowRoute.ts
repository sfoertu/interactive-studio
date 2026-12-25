/**
 * How Story Flow draws a link between two scene cards. Pure geometry, so it can be tested.
 *
 * - forward (target column to the right): from the link row on the source's right edge to the target's entry dot
 *   on its left edge;
 * - back (target column to the left): an arch from the source card's left edge to the target card's right edge,
 *   arriving below that card's own link rows — so a 1 → 2 line (which leaves card 1 from a row and arrives high on
 *   card 2) and a 2 → 1 line never cross, and neither runs behind a card;
 * - same column: a C-curve out to the left, from the source's left edge to the target's entry dot.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Pt {
  x: number;
  y: number;
}

export type RouteKind = 'forward' | 'back' | 'column';

export interface Route {
  kind: RouteKind;
  /** SVG path: one cubic Bézier. */
  path: string;
  /** Where the Cut pill sits (on the curve, offset from its middle so two lines' pills never stack). */
  label: Pt;
  /** The end point: a back arch draws its own arrival dot there. */
  end: Pt;
}

/** The arrival point of a back arch sits this far above the target card's bottom edge (below its link rows). */
export const BACK_ARRIVAL_INSET = 14;
/** Forward pills sit before the middle, back pills after it. */
const PILL_T: Record<RouteKind, number> = { forward: 0.45, back: 0.55, column: 0.5 };

export function cubicPoint(p0: Pt, c1: Pt, c2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p0.x + b * c1.x + c * c2.x + d * p3.x, y: a * p0.y + b * c1.y + c * c2.y + d * p3.y };
}

/**
 * @param src source card box, @param tgt target card box (flow coordinates)
 * @param from the link row's anchor on the source's right edge, @param entry the target's entry dot (left edge)
 */
export function routeLink(src: Box, tgt: Box, from: Pt, entry: Pt): Route {
  let kind: RouteKind;
  let p0: Pt, c1: Pt, c2: Pt, p3: Pt;
  if (tgt.x > src.x + src.w + 20) {
    kind = 'forward';
    p0 = from;
    p3 = entry;
    const dx = Math.max(60, (p3.x - p0.x) * 0.5);
    c1 = { x: p0.x + dx, y: p0.y };
    c2 = { x: p3.x - dx, y: p3.y };
  } else if (tgt.x + tgt.w < src.x - 20) {
    kind = 'back';
    p0 = { x: src.x, y: from.y };
    p3 = { x: tgt.x + tgt.w, y: tgt.y + tgt.h - BACK_ARRIVAL_INSET };
    const dx = Math.max(60, (p0.x - p3.x) * 0.5);
    c1 = { x: p0.x - dx, y: p0.y };
    c2 = { x: p3.x + dx, y: p3.y };
  } else {
    kind = 'column';
    p0 = { x: src.x, y: from.y };
    p3 = entry;
    const xb = Math.min(p0.x, p3.x) - (60 + Math.min(120, Math.abs(p3.y - p0.y) * 0.15));
    c1 = { x: xb, y: p0.y };
    c2 = { x: xb, y: p3.y };
  }
  const f = (n: number) => Math.round(n * 10) / 10;
  return {
    kind,
    path: `M ${f(p0.x)},${f(p0.y)} C ${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(p3.x)},${f(p3.y)}`,
    label: cubicPoint(p0, c1, c2, p3, PILL_T[kind]),
    end: p3,
  };
}
