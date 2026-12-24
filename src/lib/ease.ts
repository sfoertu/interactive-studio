/**
 * Shared, deterministic easing and timing helpers for everything that can reach the exported MP4.
 *
 * Every function here is a pure function of its arguments: no clock, no randomness, no state between calls.
 * The monitor, Preview and the exporter call the same functions with the same clip time, so they produce the
 * same frame. Inputs outside 0–1 are clamped (an easing never extrapolates), and every easing returns exactly
 * 0 at p = 0 and exactly 1 at p = 1.
 *
 * Written for this project from the underlying maths (polynomials, the CSS cubic-Bézier definition, the
 * damped harmonic oscillator); no third-party easing code is used.
 */
import { clamp } from './time';

/** A normalised easing: p in 0–1 → eased value (0 at 0, 1 at 1; may overshoot in between). */
export type Easing = (p: number) => number;

const clamp01 = (p: number) => (p > 0 ? (p < 1 ? p : 1) : 0); // NaN → 0

// ── Timing ────────────────────────────────────────────────────────────────────────────────────────────────

/** Progress of `t` through [start, start + duration], clamped to 0–1. A zero-length range is a step at `start`. */
export function progress(t: number, start: number, duration: number): number {
  if (!(duration > 0)) return t >= start ? 1 : 0;
  return clamp01((t - start) / duration);
}

/** Linear interpolation from a to b. */
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Ramp in and out at both ends of a time range so an effect never pops: 0 at the edges, 1 inside, with ramps of
 * min(maxEdge, duration / 4) seconds. `local` is the time since the range's start. 0 outside the range.
 */
export function edgeEnvelope(local: number, duration: number, maxEdge = 0.12): number {
  if (!(duration > 0)) return 0;
  const edge = Math.min(maxEdge, duration / 4);
  return clamp(Math.min(local / edge, (duration - local) / edge), 0, 1);
}

/** Hermite smoothstep between two edges (GLSL semantics; e0 === e1 is a hard step). */
export function smoothstep(e0: number, e1: number, x: number): number {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 0 → 1 → 0 over the range (half a sine): for effects that go in and come back (blur, pixelate). */
export const bell: Easing = (p) => Math.sin(Math.PI * clamp01(p));

/** Holds in `n` equal steps; reaches 1 only at p = 1 (for typewriter, flicker or stop-motion timing). */
export function steps(n: number): Easing {
  const count = Math.max(1, Math.round(n));
  return (p) => {
    const q = clamp01(p);
    return q >= 1 ? 1 : Math.floor(q * count) / count;
  };
}

// ── Curves ────────────────────────────────────────────────────────────────────────────────────────────────

export const linear: Easing = (p) => clamp01(p);

/** Mirrors an ease-in into an ease-out: out(p) = 1 − in(1 − p). */
const outOf = (fIn: Easing): Easing => (p) => 1 - fIn(1 - clamp01(p));
/** Joins an ease-in and its mirror at the midpoint; the result is point-symmetric about (0.5, 0.5). */
const inOutOf = (fIn: Easing): Easing => (p) => {
  const q = clamp01(p);
  return q < 0.5 ? fIn(2 * q) / 2 : 1 - fIn(2 - 2 * q) / 2;
};

const power = (n: number): Easing => (p) => clamp01(p) ** n;

export const inQuad = power(2);
export const outQuad = outOf(inQuad);
/** Same expression as the Zoom In effect has always used, so its frames do not change. */
export const inOutQuad: Easing = (p) => {
  const q = clamp01(p);
  return q < 0.5 ? 2 * q * q : 1 - (-2 * q + 2) ** 2 / 2;
};

export const inCubic = power(3);
export const outCubic = outOf(inCubic);
export const inOutCubic = inOutOf(inCubic);

export const inQuart = power(4);
export const outQuart = outOf(inQuart);
export const inOutQuart = inOutOf(inQuart);

export const outSine: Easing = (p) => Math.sin((Math.PI / 2) * clamp01(p));
// Mirrored rather than 1 − cos(…), whose value at p = 1 is 0.9999999999999999.
export const inSine: Easing = (p) => 1 - Math.sin((Math.PI / 2) * (1 - clamp01(p)));
export const inOutSine: Easing = (p) => (1 - Math.cos(Math.PI * clamp01(p))) / 2;

/** Exponential ease-out, normalised so it reaches exactly 1 at p = 1 (no special case at the end). */
const EXPO_K = 10;
const EXPO_NORM = 1 - 2 ** -EXPO_K;
export const outExpo: Easing = (p) => (1 - 2 ** (-EXPO_K * clamp01(p))) / EXPO_NORM;
export const inExpo: Easing = (p) => 1 - outExpo(1 - clamp01(p));
export const inOutExpo = inOutOf(inExpo);

/** The CSS keyword curve `smooth` stand-in: smoothstep over 0–1. */
export const smooth: Easing = (p) => smoothstep(0, 1, clamp01(p));

// ── Overshoot: "back" ─────────────────────────────────────────────────────────────────────────────────────

/** Peak overshoot (fraction above 1) of out(p) = 1 + (k + 1)(p − 1)³ + k(p − 1)²: o(k) = 4k³ / (27(k + 1)²). */
const backOvershoot = (k: number) => (4 * k ** 3) / (27 * (k + 1) ** 2);

/** The cubic's k for a wanted peak overshoot (bisection: o(k) is increasing for k ≥ 0; fixed steps → deterministic). */
function backK(overshoot: number): number {
  const o = clamp(overshoot, 0, 1);
  if (!(o > 0)) return 0;
  let lo = 0;
  let hi = 20;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (backOvershoot(mid) < o) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Ease-out that passes the target and settles back ("pop"). `overshoot` is the peak above 1 as a fraction
 * (0.1 = 10 %), 0–1; 0 is a plain ease-out cubic. The parameter is the visible overshoot, not a curve constant.
 */
export function outBack(overshoot = 0.1): Easing {
  const k = backK(overshoot);
  return (p) => {
    const c = clamp01(p);
    if (c === 0) return 0; // exact, whatever rounding k brings
    const q = c - 1;
    return 1 + (k + 1) * q ** 3 + k * q * q;
  };
}

/** Ease-in that first pulls back below 0 by `overshoot`, then accelerates to 1 (mirror of outBack). */
export function inBack(overshoot = 0.1): Easing {
  return outOf(outBack(overshoot));
}

// ── Cubic Bézier (CSS `cubic-bezier(x1, y1, x2, y2)`) ─────────────────────────────────────────────────────

/**
 * The CSS timing function `cubic-bezier(x1, y1, x2, y2)`: control points P0 = (0, 0), P1, P2, P3 = (1, 1).
 * x1 and x2 are clamped to 0–1 (as CSS requires), so x(s) is monotonic and the curve is a function of x.
 * Solves x(s) = p with Newton–Raphson, falling back to bisection where the slope is flat; fixed iteration
 * counts keep it deterministic. y1 / y2 may leave 0–1 (overshoot).
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Easing {
  const ax1 = clamp(x1, 0, 1);
  const ax2 = clamp(x2, 0, 1);
  // B(s) = 3(1−s)²s·c1 + 3(1−s)s²·c2 + s³ = ((a·s + b)·s + c)·s
  const cx = 3 * ax1;
  const bx = 3 * (ax2 - ax1) - cx;
  const axc = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ayc = 1 - cy - by;
  const xAt = (s: number) => ((axc * s + bx) * s + cx) * s;
  const yAt = (s: number) => ((ayc * s + by) * s + cy) * s;
  const dxAt = (s: number) => (3 * axc * s + 2 * bx) * s + cx;
  if (ax1 === y1 && ax2 === y2) return linear;

  const solve = (x: number) => {
    let s = x;
    for (let i = 0; i < 8; i++) {
      const err = xAt(s) - x;
      if (Math.abs(err) < 1e-9) return s;
      const d = dxAt(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = x;
    for (let i = 0; i < 60; i++) {
      const v = xAt(s);
      if (Math.abs(v - x) < 1e-9) return s;
      if (v < x) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return s;
  };

  return (p) => {
    const q = clamp01(p);
    if (q === 0 || q === 1) return q;
    return yAt(solve(q));
  };
}

// ── Spring (closed form, seekable) ────────────────────────────────────────────────────────────────────────

/**
 * A spring released from rest at 0 towards 1, evaluated in closed form at any p — never simulated step by step,
 * so a seek, 60 fps playback and the 30 fps export all land on the same value.
 *
 * `bounce` 0–0.9: 0 is critically damped (fastest settle, no overshoot); higher values overshoot and oscillate
 * more (damping ratio ζ = 1 − bounce). The stiffness is chosen so the motion has settled to within 0.1 % by
 * p = 1, and the small remaining error is removed linearly, so the curve ends at exactly 1 with no jump.
 * The time scale is the caller's: map clip time onto p with progress(t, start, duration).
 */
export function spring(bounce = 0.2): Easing {
  const zeta = 1 - clamp(bounce, 0, 0.9);
  const TOL = 1e-3;
  let x: (t: number) => number;
  if (zeta >= 0.999) {
    // Critically damped: 1 − e^(−ωt)(1 + ωt). ω so that e^(−ω)(1 + ω) = TOL (Newton, fixed steps).
    let w = 9;
    for (let i = 0; i < 20; i++) {
      const f = Math.exp(-w) * (1 + w) - TOL;
      const df = -w * Math.exp(-w);
      w -= f / df;
    }
    x = (t) => 1 - Math.exp(-w * t) * (1 + w * t);
  } else {
    // Underdamped: 1 − e^(−at)(cos(ωd t) + (a/ωd) sin(ωd t)), a = ζω, ωd = ω√(1 − ζ²).
    // The error is at most e^(−at)/√(1 − ζ²); a is set so that bound is TOL at t = 1.
    const root = Math.sqrt(1 - zeta * zeta);
    const a = Math.log(1 / (TOL * root));
    const wd = (a / zeta) * root;
    x = (t) => 1 - Math.exp(-a * t) * (Math.cos(wd * t) + (a / wd) * Math.sin(wd * t));
  }
  const residual = 1 - x(1);
  return (p) => {
    const q = clamp01(p);
    if (q === 0) return 0;
    if (q === 1) return 1;
    return x(q) + q * residual;
  };
}

// ── Named curves (data-driven presets) ────────────────────────────────────────────────────────────────────

export const EASINGS = {
  linear,
  smooth,
  inQuad,
  outQuad,
  inOutQuad,
  inCubic,
  outCubic,
  inOutCubic,
  inQuart,
  outQuart,
  inOutQuart,
  inSine,
  outSine,
  inOutSine,
  inExpo,
  outExpo,
  inOutExpo,
} as const satisfies Record<string, Easing>;

export type EasingName = keyof typeof EASINGS;

/** Looks up a named curve; an unknown name (e.g. from a newer version's preset) falls back to linear. */
export function easingByName(name: string): Easing {
  return Object.prototype.hasOwnProperty.call(EASINGS, name) ? EASINGS[name as EasingName] : linear;
}
