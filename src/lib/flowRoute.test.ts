import { describe, expect, it } from 'vitest';
import { BACK_ARRIVAL_INSET, cubicPoint, routeLink, type Box, type Pt, type Route } from './flowRoute';

const nums = (r: Route) => r.path.match(/-?\d+(\.\d+)?/g)!.map(Number);
const pts = (r: Route): Pt[] => {
  const [a, b, c, d, e, f, g, h] = nums(r);
  return [{ x: a, y: b }, { x: c, y: d }, { x: e, y: f }, { x: g, y: h }];
};
const sample = (r: Route, n = 64) => {
  const [p0, c1, c2, p3] = pts(r);
  return Array.from({ length: n + 1 }, (_, i) => cubicPoint(p0, c1, c2, p3, i / n));
};
const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};
const intersects = (r1: Route, r2: Route) => {
  const s1 = sample(r1), s2 = sample(r2);
  for (let i = 0; i < s1.length - 1; i++) for (let j = 0; j < s2.length - 1; j++) if (cross(s1[i], s1[i + 1], s2[j], s2[j + 1])) return true;
  return false;
};
const inside = (p: Pt, b: Box) => p.x > b.x + 1 && p.x < b.x + b.w - 1 && p.y > b.y + 1 && p.y < b.y + b.h - 1;

// Two cards side by side, each with one link row near its bottom and the entry dot high on the left edge.
const A: Box = { x: 0, y: 0, w: 300, h: 330 };
const B: Box = { x: 420, y: 10, w: 300, h: 330 };
const rowA = { x: A.x + A.w, y: A.y + 290 }, entryA = { x: A.x, y: A.y + 84 };
const rowB = { x: B.x + B.w, y: B.y + 290 }, entryB = { x: B.x, y: B.y + 84 };

describe('routeLink', () => {
  const fwd = routeLink(A, B, rowA, entryB);
  const back = routeLink(B, A, rowB, entryA);

  it('draws 1 → 2 forward and 2 → 1 as a back arch between the facing edges', () => {
    expect(fwd.kind).toBe('forward');
    expect(back.kind).toBe('back');
    expect(pts(back)[0]).toEqual({ x: B.x, y: rowB.y });
    expect(back.end).toEqual({ x: A.x + A.w, y: A.y + A.h - BACK_ARRIVAL_INSET });
  });

  it('the two lines of a 1 ↔ 2 pair never cross', () => {
    expect(intersects(fwd, back)).toBe(false);
  });

  it('no line runs behind a card', () => {
    for (const r of [fwd, back]) for (const p of sample(r).slice(1, -1)) expect(inside(p, A) || inside(p, B)).toBe(false);
  });

  it('the Cut pills of the pair sit apart', () => {
    expect(Math.hypot(fwd.label.x - back.label.x, fwd.label.y - back.label.y)).toBeGreaterThan(40);
  });

  it('a link within one column curves out to the left of both cards', () => {
    const below: Box = { x: 0, y: 400, w: 300, h: 330 };
    const r = routeLink(below, A, { x: 300, y: 690 }, entryA);
    expect(r.kind).toBe('column');
    for (const p of sample(r).slice(1, -1)) expect(p.x).toBeLessThanOrEqual(0.5);
  });
});
