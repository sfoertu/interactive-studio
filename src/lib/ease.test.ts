import { describe, expect, it } from 'vitest';
import {
  bell,
  cubicBezier,
  easingByName,
  EASINGS,
  edgeEnvelope,
  inBack,
  linear,
  mix,
  outBack,
  progress,
  smoothstep,
  spring,
  steps,
  type Easing,
} from './ease';

const samples = (n = 1000) => Array.from({ length: n + 1 }, (_, i) => i / n);
const maxOf = (f: Easing) => Math.max(...samples().map(f));
const minOf = (f: Easing) => Math.min(...samples().map(f));
const isMonotonic = (f: Easing) => samples().every((p, i, a) => i === 0 || f(p) >= f(a[i - 1]) - 1e-12);

/** Every normalised easing the module offers, with a readable name. */
const ALL: [string, Easing][] = [
  ...Object.entries(EASINGS),
  ['outBack(0.1)', outBack(0.1)],
  ['outBack(0)', outBack(0)],
  ['inBack(0.2)', inBack(0.2)],
  ['steps(4)', steps(4)],
  ['cubicBezier(ease)', cubicBezier(0.25, 0.1, 0.25, 1)],
  ['cubicBezier(overshoot)', cubicBezier(0.3, 1.6, 0.6, 1)],
  ['cubicBezier(flat ends)', cubicBezier(0, 0.5, 1, 0.5)],
  ...[0, 0.2, 0.5, 0.9].map((b): [string, Easing] => [`spring(${b})`, spring(b)]),
];
const NO_OVERSHOOT: [string, Easing][] = [
  ...Object.entries(EASINGS),
  ['outBack(0)', outBack(0)],
  ['steps(4)', steps(4)],
  ['cubicBezier(ease)', cubicBezier(0.25, 0.1, 0.25, 1)],
  ['cubicBezier(flat ends)', cubicBezier(0, 0.5, 1, 0.5)],
  ['spring(0)', spring(0)],
];

describe('every easing', () => {
  it.each(ALL)('%s is exactly 0 at p = 0 and exactly 1 at p = 1', (_, f) => {
    expect(f(0)).toBe(0);
    expect(f(1)).toBe(1);
  });

  it.each(ALL)('%s clamps out-of-range and NaN input', (_, f) => {
    expect(f(-0.5)).toBe(0);
    expect(f(-Infinity)).toBe(0);
    expect(f(1.7)).toBe(1);
    expect(f(Infinity)).toBe(1);
    expect(f(Number.NaN)).toBe(0);
  });

  it.each(ALL)('%s is deterministic (same p → same value, no state between calls)', (_, f) => {
    const once = samples(257).map(f);
    const twice = samples(257).map(f);
    expect(twice).toEqual(once);
    expect(once.every(Number.isFinite)).toBe(true);
  });

  it.each(NO_OVERSHOOT)('%s never decreases and stays within 0–1', (_, f) => {
    expect(isMonotonic(f)).toBe(true);
    expect(minOf(f)).toBeGreaterThanOrEqual(0);
    expect(maxOf(f)).toBeLessThanOrEqual(1);
  });
});

describe('curve families', () => {
  it('in / out are mirror images: out(p) = 1 − in(1 − p)', () => {
    for (const fam of ['Quad', 'Cubic', 'Quart', 'Sine', 'Expo'] as const) {
      const fin = EASINGS[`in${fam}`];
      const fout = EASINGS[`out${fam}`];
      for (const p of samples(64)) expect(fout(p)).toBeCloseTo(1 - fin(1 - p), 12);
    }
  });

  it('in-out curves and smoothstep are point-symmetric about (0.5, 0.5)', () => {
    for (const f of [EASINGS.inOutQuad, EASINGS.inOutCubic, EASINGS.inOutQuart, EASINGS.inOutSine, EASINGS.inOutExpo, EASINGS.smooth]) {
      expect(f(0.5)).toBeCloseTo(0.5, 12);
      for (const p of samples(64)) expect(f(1 - p)).toBeCloseTo(1 - f(p), 12);
    }
  });

  it('inOutQuad keeps the exact expression the Zoom In effect has always used', () => {
    const legacy = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
    for (const p of samples(997)) expect(EASINGS.inOutQuad(p)).toBe(legacy(p));
  });

  it('easingByName falls back to linear for an unknown name (e.g. from a newer version)', () => {
    expect(easingByName('outCubic')).toBe(EASINGS.outCubic);
    expect(easingByName('springy')).toBe(linear);
    expect(easingByName('toString')).toBe(linear);
  });
});

describe('outBack / inBack', () => {
  it('overshoots by the requested amount and then settles at 1', () => {
    for (const o of [0.05, 0.1, 0.3]) {
      expect(maxOf(outBack(o)) - 1).toBeCloseTo(o, 5);
      expect(minOf(inBack(o))).toBeCloseTo(-o, 5);
    }
  });

  it('overshoot 0 is a plain ease-out cubic', () => {
    for (const p of samples(64)) expect(outBack(0)(p)).toBeCloseTo(EASINGS.outCubic(p), 12);
  });
});

describe('cubicBezier', () => {
  /** Independent reference: dense bisection on x(s), then y(s). */
  const reference = (x1: number, y1: number, x2: number, y2: number, x: number) => {
    const b = (a: number, c: number, s: number) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * c + s ** 3;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (b(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return b(y1, y2, (lo + hi) / 2);
  };

  it('matches the CSS definition for common curves (incl. flat slopes where Newton stalls)', () => {
    const curves: [number, number, number, number][] = [
      [0.25, 0.1, 0.25, 1],
      [0.42, 0, 0.58, 1],
      [0.45, 0, 0.2, 1],
      [0, 0.5, 1, 0.5],
      [0.3, 1.6, 0.6, 1],
      [1, 0, 0, 1],
    ];
    for (const c of curves) {
      const f = cubicBezier(...c);
      // Where x(s) has a vertical tangent (e.g. 1, 0, 0, 1 at its midpoint) doubles only fix s to ≈ ∛ε, ±4e-6.
      for (const p of samples(200)) expect(f(p)).toBeCloseTo(reference(...c, p), 4);
    }
  });

  it('linear control points give the identity; x outside 0–1 is clamped so the curve stays a function', () => {
    const id = cubicBezier(0.3, 0.3, 0.7, 0.7);
    for (const p of samples(50)) expect(id(p)).toBeCloseTo(p, 12);
    const wild = cubicBezier(-1, 0, 2, 1); // treated as cubic-bezier(0, 0, 1, 1)
    expect(isMonotonic(wild)).toBe(true);
  });

  it('a symmetric curve is point-symmetric', () => {
    const f = cubicBezier(0.42, 0, 0.58, 1);
    for (const p of samples(64)) expect(f(1 - p)).toBeCloseTo(1 - f(p), 8);
  });
});

describe('spring', () => {
  it('bounce 0 settles without overshoot; more bounce overshoots more', () => {
    expect(maxOf(spring(0))).toBeLessThanOrEqual(1);
    const peaks = [0.2, 0.5, 0.9].map((b) => maxOf(spring(b)));
    expect(peaks[0]).toBeGreaterThan(1);
    expect(peaks[1]).toBeGreaterThan(peaks[0]);
    expect(peaks[2]).toBeGreaterThan(peaks[1]);
  });

  it('starts at rest and ends at exactly 1 without a jump', () => {
    for (const b of [0, 0.3, 0.9]) {
      const f = spring(b);
      expect(f(1e-4)).toBeLessThan(1e-3); // zero initial velocity: barely moved
      expect(Math.abs(f(0.999) - 1)).toBeLessThan(5e-3);
      // Continuous: halving the sample spacing halves the largest step (a jump would not shrink).
      const maxStep = (n: number) => {
        const s = samples(n).map(f);
        return Math.max(...s.slice(1).map((v, i) => Math.abs(v - s[i])));
      };
      expect(maxStep(8000) / maxStep(4000)).toBeLessThan(0.55);
      expect(Math.abs(f(1) - f(1 - 1e-7))).toBeLessThan(1e-4);
    }
  });

  it('is the same function whichever frame rate samples it (60 fps play = 30 fps export)', () => {
    const f = spring(0.4);
    const at60 = Array.from({ length: 61 }, (_, i) => f(i / 60));
    const at30 = Array.from({ length: 31 }, (_, i) => f(i / 30));
    for (let i = 0; i <= 30; i++) expect(at30[i]).toBe(at60[2 * i]);
  });

  it('out-of-range bounce is clamped', () => {
    for (const p of samples(32)) {
      expect(spring(-1)(p)).toBe(spring(0)(p));
      expect(spring(5)(p)).toBe(spring(0.9)(p));
    }
  });
});

describe('timing helpers', () => {
  it('progress clamps and treats a zero / negative length as a step', () => {
    expect(progress(1, 1, 2)).toBe(0);
    expect(progress(2, 1, 2)).toBe(0.5);
    expect(progress(3, 1, 2)).toBe(1);
    expect(progress(-5, 1, 2)).toBe(0);
    expect(progress(9, 1, 2)).toBe(1);
    expect(progress(0.99, 1, 0)).toBe(0);
    expect(progress(1, 1, 0)).toBe(1);
    expect(progress(5, 1, -2)).toBe(1);
  });

  it('edgeEnvelope ramps in and out over min(0.12 s, duration / 4) and is 0 outside', () => {
    expect(edgeEnvelope(0, 2)).toBe(0);
    expect(edgeEnvelope(0.06, 2)).toBeCloseTo(0.5, 12);
    expect(edgeEnvelope(1, 2)).toBe(1);
    expect(edgeEnvelope(2, 2)).toBe(0);
    expect(edgeEnvelope(-0.1, 2)).toBe(0);
    expect(edgeEnvelope(2.1, 2)).toBe(0);
    expect(edgeEnvelope(0.05, 0.2)).toBeCloseTo(1, 12); // short: ramps of 0.05 s
    expect(edgeEnvelope(0.025, 0.2)).toBeCloseTo(0.5, 12);
    expect(edgeEnvelope(0, 0)).toBe(0);
    expect(edgeEnvelope(0.3, 1, 0.5)).toBeCloseTo(1, 12);
  });

  it('smoothstep follows GLSL (incl. equal and reversed edges)', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0.3, 0.3, 0.29)).toBe(0);
    expect(smoothstep(0.3, 0.3, 0.3)).toBe(1);
    expect(smoothstep(1, 0, 0.25)).toBeCloseTo(1 - smoothstep(0, 1, 0.25), 12);
  });

  it('bell is 0 at both ends, 1 in the middle and symmetric', () => {
    expect(bell(0)).toBe(0);
    expect(bell(0.5)).toBe(1);
    expect(bell(1)).toBeCloseTo(0, 12);
    expect(bell(-1)).toBe(0);
    for (const p of samples(40)) expect(bell(1 - p)).toBeCloseTo(bell(p), 12);
  });

  it('steps holds in equal steps and reaches 1 only at the end', () => {
    const f = steps(4);
    expect([0, 0.2, 0.25, 0.6, 0.99, 1].map(f)).toEqual([0, 0, 0.25, 0.5, 0.75, 1]);
    expect(steps(0)(0.5)).toBe(0); // at least one step
    expect(steps(2.6)(0.4)).toBe(1 / 3);
  });

  it('mix interpolates', () => {
    expect(mix(2, 6, 0)).toBe(2);
    expect(mix(2, 6, 0.25)).toBe(3);
    expect(mix(2, 6, 1)).toBe(6);
  });
});
