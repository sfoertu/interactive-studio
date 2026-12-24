/**
 * Shader transitions (K-5): Whip Pan and Light Streaks. Each one is drawn by a two-texture GLSL pass on the shared
 * WebGL stage (outgoing + incoming picture → one frame, lib/gl/stage.ts renderTransition), in the monitor and in the
 * export alike. This module holds the pure, testable part: which kinds are shader transitions, their uniforms at
 * progress p, and the CSS / Canvas fallback used where WebGL is missing.
 *
 * The shaders are ported from gl-transitions (WhipPan.glsl and LightStreaks.glsl, author gre, MIT, commit 938f483;
 * see lib/gl/shaders.ts and THIRD_PARTY_NOTICES.md). The fallback curves below reuse the Whip Pan shader's own
 * position / blur-length curves so the stand-in moves the same way.
 */
import { smoothstep } from './ease';
import { clamp } from './time';
import type { TransitionKind, WipeDirection } from '../store/project';
import type { FxFrame } from './fx';

export type GlTransitionKind = 'whipPan' | 'lightStreaks';

export const isGlTransition = (kind: string): kind is GlTransitionKind => kind === 'whipPan' || kind === 'lightStreaks';

/** Settings a transition reads (same fields as the timeline layout's TransitionSettings). */
export interface GlTransitionSettings {
  direction: WipeDirection;
  softness: number;
}

/** Direction as signs in GL uv space (x right, y up). */
const SIGNS: Record<WipeDirection, [number, number]> = {
  right: [1, 0],
  left: [-1, 0],
  up: [0, 1],
  down: [0, -1],
  upRight: [1, 1],
  upLeft: [-1, 1],
  downRight: [1, -1],
  downLeft: [-1, -1],
};
export const directionSigns = (d: WipeDirection): [number, number] => SIGNS[d] ?? SIGNS.right;

/** Light Streaks run vertically when the direction is up or down. */
export const streaksVertical = (d: WipeDirection) => d === 'up' || d === 'down';

/** Whip Pan motion blur length at full speed (shader `blur`, default 0.4 at softness 0.5). */
export const whipBlur = (softness: number) => 0.8 * clamp(softness, 0, 1);
/** Light Streaks brightness (shader `intensity`, default 1.5 at softness 0.5). */
export const streakIntensity = (softness: number) => 3 * clamp(softness, 0, 1);

const hump = (p: number) => 1 - Math.abs(2 * clamp(p, 0, 1) - 1); // 0 at both ends, 1 in the middle

/** How far the pictures have travelled (0 → 1), WhipPan.glsl `pos`. */
export function whipPos(p: number): number {
  const h = hump(p);
  const e = 0.5 * h * (0.1 + 0.9 * h * h);
  return p < 0.5 ? e : 1 - e;
}

/** Motion blur length in frame sizes along the motion, WhipPan.glsl `len`. */
export function whipBlurLength(p: number, blur: number): number {
  const h = hump(p);
  return (blur * h * (0.1 + 2.7 * h * h)) / 2.8;
}

/** Light Streaks strength over time, LightStreaks.glsl `amount` (eased up to the switch, quickly down after). */
export function streakAmount(p: number): number {
  const q = clamp(p, 0, 1);
  return q < 0.5 ? smoothstep(0, 0.5, q) : (2 - 2 * q) ** 3;
}

export type Uniforms = Record<string, number | [number, number] | [number, number, number]>;

/** Uniforms of the shader transition at progress p; `ratio` = frame width / height. */
export function glTransitionUniforms(kind: GlTransitionKind, p: number, s: GlTransitionSettings, ratio: number): Uniforms {
  const progress = clamp(p, 0, 1);
  if (kind === 'whipPan') {
    return { progress, ratio, direction: directionSigns(s.direction), blur: whipBlur(s.softness) };
  }
  return {
    progress,
    ratio,
    reach: 0.6,
    threshold: 0.7,
    intensity: streakIntensity(s.softness),
    tint: [0.45, 0.7, 1],
    blur: 0.1,
    vertical: streaksVertical(s.direction) ? 1 : 0,
  };
}

// ── Fallback (no WebGL) ──────────────────────────────────────────────────────────────────────────────────

/**
 * CSS / Canvas stand-in for a slot during a shader transition: Whip Pan = both pictures slide along the shader's
 * own curve (the incoming one from the opposite side); Light Streaks = a crossfade around the switch point.
 * Returns null for kinds that are not shader transitions.
 */
export function glTransitionFallbackStyle(
  kind: TransitionKind | string,
  p: number,
  role: 'out' | 'in',
  s: GlTransitionSettings,
): { opacity: number; transform?: string } | null {
  if (kind === 'whipPan') {
    if (role === 'in' && p <= 0) return { opacity: 0 };
    const [sx, sy] = directionSigns(s.direction);
    const shift = role === 'out' ? whipPos(p) : whipPos(p) - 1;
    // GL y is up, CSS y is down.
    const x = (sx * shift * 100).toFixed(3);
    const y = (-sy * shift * 100).toFixed(3);
    return { opacity: 1, transform: `translate(${x}%, ${y}%)` };
  }
  if (kind === 'lightStreaks') {
    if (role === 'out') return { opacity: 1 };
    return { opacity: p <= 0 ? 0 : smoothstep(0.35, 0.65, p) };
  }
  return null;
}

/**
 * Extra picture effects of the fallback, the same for both slots: Whip Pan motion blur (Gaussian σ as a fraction
 * of the frame width / height) and Light Streaks flash (0–1). Zero outside the transition.
 */
export function glTransitionFallbackFx(kind: TransitionKind | string, p: number, s: GlTransitionSettings): { blurX: number; blurY: number; flash: number } {
  const none = { blurX: 0, blurY: 0, flash: 0 };
  if (!(p > 0 && p < 1)) return none;
  if (kind === 'whipPan') {
    const [sx, sy] = directionSigns(s.direction);
    // The shader averages evenly over the blur length; a Gaussian of σ ≈ 0.3 × length looks the same.
    const sigma = 0.3 * whipBlurLength(p, whipBlur(s.softness));
    return { blurX: sx ? sigma : 0, blurY: sy ? sigma : 0, flash: 0 };
  }
  if (kind === 'lightStreaks') {
    const a = streakAmount(p);
    return { blurX: 0, blurY: 0, flash: Math.min(1, ((0.55 * streakIntensity(s.softness)) / 1.5) * a * a * a) };
  }
  return none;
}

/**
 * A slot's effect frame with the fallback's blur and flash added (w × h = rendered picture size in px).
 * Blurs combine as independent Gaussians (√(a² + b²)); flashes as stacked white layers.
 */
export function withFallbackFx(fx: FxFrame, extra: { blurX: number; blurY: number; flash: number }, w: number, h: number): FxFrame {
  if (!extra.blurX && !extra.blurY && !extra.flash) return fx;
  const bx = extra.blurX * w;
  const by = extra.blurY * h;
  const blur = bx || by ? { x: Math.hypot(fx.blur?.x ?? 0, bx), y: Math.hypot(fx.blur?.y ?? 0, by) } : fx.blur;
  return { ...fx, blur, flash: 1 - (1 - fx.flash) * (1 - extra.flash) };
}
