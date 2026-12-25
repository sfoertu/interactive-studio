import type { ClipEffect, FxKind } from '../store/project';
import { bell as bellOf, cubicBezier, edgeEnvelope, inOutQuad, inOutSine, linear, outCubic, progress, smoothstep, spring, type Easing } from './ease';
import { textureMeta, type TextureBlend } from './texturePack';
import { clamp } from './time';

export interface FxParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  format: (v: number) => string;
  /** Shown under the Inspector's closed "Advanced" group instead of with the main controls. */
  advanced?: true;
}

/** A quick look for the Inspector's preset pills: the intensity and the params it sets (others are left alone). */
export interface FxPreset {
  intensity: number;
  params?: Record<string, number>;
}

export interface FxDef {
  label: string;
  hint: string;
  /** Default length in timeline seconds. */
  duration: number;
  params: FxParamDef[];
  /** Rendered by the lazily loaded WebGL stage (glPasses). */
  gl?: true;
  /** With `gl`: also changes the picture in fxFrame (transform, brightness, overlays), so it works without WebGL. */
  css?: true;
  /** Inspector presets Subtle / Punchy (Balanced = the defaults of the same keys at DEFAULT_INTENSITY). UI only. */
  presets?: { subtle: FxPreset; punchy: FxPreset };
  /** Where the effect is strongest, as a fraction of its duration (default 0.5): the Inspector parks the playhead there. */
  peak?: number;
}

/** Drawn (at least partly) by fxFrame: every CSS effect, and shader effects that also have a CSS part. */
export const drawsCss = (def: FxDef) => !def.gl || Boolean(def.css);

/** Effects drawn with CSS transforms, SVG filters and overlays. */
export const FX_KINDS: FxKind[] = ['zoomIn', 'kenBurns', 'crashZoom', 'shake', 'motionBlur', 'glitch', 'flash', 'grain', 'lightLeak'];
/** Effects drawn with WebGL shaders (see src/lib/gl and THIRD_PARTY_NOTICES.md). */
/**
 * Longest side (px) a WebGL canvas renders at — monitor shader effects, shader transitions and the export's shader
 * passes alike. Capping the long side (not only the width) keeps 9:16 on high-DPI phones at ≤ 1280 × 720 pixels
 * (about 5–8 ms a frame for the transitions) instead of e.g. 1170 × 2080; 16:9 sizes are unchanged.
 */
export const GL_MAX_SIDE = 1280;
/** Scale (≤ 1) that fits w × h inside GL_MAX_SIDE on its longest side. */
export const glScale = (w: number, h: number) => Math.min(1, GL_MAX_SIDE / Math.max(w, h, 1));

export const GL_FX_KINDS: FxKind[] = ['vintageFilm', 'splitTone', 'bloom', 'shockwave', 'zoomBlur', 'crt', 'pixelate'];
export const ALL_FX_KINDS: FxKind[] = [...FX_KINDS, ...GL_FX_KINDS];

/** A 0–1 amount as a whole percentage ("25%"), like Intensity. */
const frac = (v: number) => `${Math.round(v * 100)}%`;
const pct = (v: number) => `${v % 1 ? v.toFixed(1) : Math.round(v)} %`;
const deg = (v: number) => `${Math.round(v)}°`;
const choice = (labels: readonly string[]) => (v: number) => labels[clamp(Math.round(v), 0, labels.length - 1)];

/** Slow Push curves (index = the `curve` param). 0 is the curve Zoom In has always used. */
const PUSH_CURVE_LABELS = ['Smooth', 'Glide', 'Ease out', 'Linear'] as const;
const PUSH_CURVES: readonly Easing[] = [inOutQuad, cubicBezier(0.45, 0, 0.2, 1), outCubic, linear];
/** Ken Burns pan directions: where the camera moves, as a unit vector in screen space (y down). */
const KB_DIR_LABELS = ['Right', 'Left', 'Up', 'Down', 'Up-right', 'Up-left', 'Down-right', 'Down-left'] as const;
const D = Math.SQRT1_2;
const KB_DIRS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, -1], [0, 1], [D, -D], [-D, -D], [D, D], [-D, D]];

/**
 * Speed of an effect's own animation (drift, flicker, grain steps, breathing), × its rate at 1. Default 1 gives the
 * frames the effect always gave; 0 holds it still (intensity and the in / out ramps still apply).
 */
const speedParam: FxParamDef = { key: 'speed', label: 'Speed', min: 0, max: 3, step: 0.05, default: 1, format: (v) => `${v.toFixed(2)}×`, advanced: true };
/** Texture Direction (the `motionDirection` param). Auto = each image's own slow drift (the original behaviour). */
const TEXTURE_DIR_LABELS = ['Auto', 'Static', 'Left', 'Right', 'Up', 'Down', 'Zoom in', 'Zoom out'] as const;
/** Screen-space unit vectors of Left / Right / Up / Down (y down): where the image travels. */
const TEXTURE_DIRS: Record<number, readonly [number, number]> = { 2: [-1, 0], 3: [1, 0], 4: [0, -1], 5: [0, 1] };
/** Light Leak sweep (the `direction` param): None keeps the glows around their edges, as always. */
const LEAK_DIR_LABELS = ['None', 'Left', 'Right', 'Up', 'Down'] as const;
const LEAK_DIRS: readonly (readonly [number, number])[] = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];

export const FX_LIBRARY: Record<FxKind, FxDef> = {
  zoomIn: {
    label: 'Slow Push',
    hint: 'Pushes in or pulls out, smoothly',
    duration: 1,
    presets: { subtle: { intensity: 0.6, params: { endScale: 1.15 } }, punchy: { intensity: 1, params: { endScale: 1.8 } } },
    params: [
      { key: 'endScale', label: 'End scale', min: 1.05, max: 2.5, step: 0.05, default: 1.4, format: (v) => `${v.toFixed(2)}×` },
      { key: 'direction', label: 'Direction', min: 0, max: 1, step: 1, default: 0, format: choice(['Push in', 'Pull out']) },
      { key: 'curve', label: 'Curve', min: 0, max: PUSH_CURVE_LABELS.length - 1, step: 1, default: 0, format: choice(PUSH_CURVE_LABELS), advanced: true },
    ],
  },
  kenBurns: {
    label: 'Ken Burns',
    hint: 'Slow zoom with a gentle pan',
    duration: 4,
    presets: { subtle: { intensity: 0.6, params: { zoom: 1.04, pan: 2 } }, punchy: { intensity: 1, params: { zoom: 1.15, pan: 6 } } },
    params: [
      { key: 'zoom', label: 'Zoom', min: 1, max: 1.25, step: 0.01, default: 1.08, format: (v) => `${v.toFixed(2)}×` },
      { key: 'pan', label: 'Pan', min: 0, max: 8, step: 0.5, default: 4, format: pct },
      { key: 'direction', label: 'Direction', min: 0, max: KB_DIR_LABELS.length - 1, step: 1, default: 0, format: choice(KB_DIR_LABELS) },
    ],
  },
  crashZoom: {
    label: 'Crash Zoom',
    hint: 'Snap zoom with a blur punch',
    duration: 0.8,
    presets: { subtle: { intensity: 0.6, params: { peak: 1.2, blur: 0.1, bounce: 0.08 } }, punchy: { intensity: 1, params: { peak: 1.6, blur: 0.45, bounce: 0.25 } } },
    peak: 0.25,
    gl: true,
    css: true,
    params: [
      { key: 'peak', label: 'Zoom', min: 1.1, max: 2, step: 0.05, default: 1.35, format: (v) => `${v.toFixed(2)}×` },
      { key: 'blur', label: 'Blur punch', min: 0, max: 0.6, step: 0.01, default: 0.25, format: frac },
      { key: 'bounce', label: 'Bounce', min: 0, max: 0.3, step: 0.01, default: 0.15, format: frac, advanced: true },
    ],
  },
  lightLeak: {
    label: 'Light Leak',
    hint: 'Warm light drifts in from the edges',
    duration: 3,
    presets: { subtle: { intensity: 0.5, params: { size: 70 } }, punchy: { intensity: 1, params: { size: 120 } } },
    params: [
      { key: 'tint', label: 'Colour', min: 0, max: 1, step: 0.05, default: 0.2, format: (v) => (v < 0.34 ? 'Amber' : v < 0.67 ? 'Coral' : 'Rose') },
      { key: 'size', label: 'Size', min: 40, max: 140, step: 5, default: 90, format: pct },
      { key: 'variation', label: 'Variation', min: 1, max: 8, step: 1, default: 1, format: (v) => `${Math.round(v)}`, advanced: true },
      { key: 'direction', label: 'Sweep', min: 0, max: LEAK_DIR_LABELS.length - 1, step: 1, default: 0, format: choice(LEAK_DIR_LABELS) },
      speedParam,
    ],
  },
  shake: {
    label: 'Camera Shake',
    hint: 'Handheld impact shake',
    duration: 0.5,
    presets: { subtle: { intensity: 0.5, params: { speed: 10 } }, punchy: { intensity: 1, params: { speed: 22 } } },
    params: [{ key: 'speed', label: 'Speed', min: 4, max: 30, step: 1, default: 16, format: (v) => `${Math.round(v)} Hz` }],
  },
  motionBlur: {
    label: 'Motion Blur',
    hint: 'Whip pan with directional blur',
    duration: 0.6,
    presets: { subtle: { intensity: 0.6, params: { swing: 4 } }, punchy: { intensity: 1, params: { swing: 14 } } },
    params: [
      { key: 'swing', label: 'Swing', min: 0, max: 20, step: 1, default: 8, format: (v) => `${Math.round(v)} %` },
      { key: 'vertical', label: 'Direction', min: 0, max: 1, step: 1, default: 0, format: (v) => (v >= 0.5 ? 'Vertical' : 'Horizontal') },
    ],
  },
  glitch: {
    label: 'RGB Glitch',
    hint: 'Colour channel split and jitter',
    duration: 0.8,
    presets: { subtle: { intensity: 0.5, params: { split: 1.5, rate: 8 } }, punchy: { intensity: 1, params: { split: 6, rate: 20 } } },
    params: [
      { key: 'split', label: 'Channel split', min: 0.5, max: 8, step: 0.5, default: 3, format: (v) => `${v.toFixed(1)} %` },
      { key: 'rate', label: 'Jitter rate', min: 4, max: 30, step: 1, default: 12, format: (v) => `${Math.round(v)} /s`, advanced: true },
    ],
  },
  flash: {
    label: 'Flash',
    hint: 'White flash frames',
    duration: 0.4,
    presets: { subtle: { intensity: 0.5 }, punchy: { intensity: 1, params: { count: 2 } } },
    peak: 0.12,
    params: [{ key: 'count', label: 'Flashes', min: 1, max: 4, step: 1, default: 1, format: (v) => `${Math.round(v)}` }],
  },
  grain: {
    label: 'Film Grain',
    hint: 'Moving film grain and flicker',
    duration: 2,
    presets: { subtle: { intensity: 0.4, params: { size: 1.5 } }, punchy: { intensity: 1, params: { size: 3 } } },
    params: [{ key: 'size', label: 'Grain size', min: 1, max: 4, step: 0.5, default: 2, format: (v) => `${v.toFixed(1)}` }, speedParam],
  },
  bloom: {
    label: 'Bloom',
    hint: 'Bright areas glow and breathe',
    duration: 1.5,
    presets: { subtle: { intensity: 0.5, params: { threshold: 0.7, radius: 1 } }, punchy: { intensity: 1, params: { threshold: 0.4, radius: 2.5 } } },
    gl: true,
    params: [
      { key: 'threshold', label: 'Threshold', min: 0.2, max: 0.9, step: 0.05, default: 0.55, format: (v) => `${Math.round(v * 100)} %` },
      { key: 'radius', label: 'Glow radius', min: 0.5, max: 4, step: 0.1, default: 1.5, format: pct },
      speedParam,
    ],
  },
  shockwave: {
    label: 'Shockwave',
    hint: 'A ripple rings out from the centre',
    duration: 1,
    presets: { subtle: { intensity: 0.5, params: { wavelength: 10, reach: 70 } }, punchy: { intensity: 1, params: { wavelength: 24, reach: 130 } } },
    peak: 0.4,
    gl: true,
    params: [
      { key: 'wavelength', label: 'Wave width', min: 5, max: 40, step: 1, default: 16, format: pct },
      { key: 'reach', label: 'Reach', min: 40, max: 150, step: 5, default: 100, format: pct },
    ],
  },
  zoomBlur: {
    label: 'Zoom Blur',
    hint: 'Radial blur punch into the frame',
    duration: 0.6,
    presets: { subtle: { intensity: 0.5, params: { strength: 0.15 } }, punchy: { intensity: 1, params: { strength: 0.5 } } },
    gl: true,
    params: [
      { key: 'strength', label: 'Strength', min: 0.05, max: 0.6, step: 0.01, default: 0.3, format: frac },
      { key: 'inner', label: 'Sharp centre', min: 0, max: 40, step: 1, default: 10, format: pct, advanced: true },
    ],
  },
  crt: {
    label: 'CRT',
    hint: 'Rolling scanlines, noise and vignette',
    duration: 2,
    presets: { subtle: { intensity: 0.5, params: { lineWidth: 2 } }, punchy: { intensity: 1, params: { lineWidth: 4 } } },
    gl: true,
    params: [
      { key: 'lineWidth', label: 'Line width', min: 1, max: 5, step: 0.5, default: 3, format: (v) => v.toFixed(1) },
      { key: 'speed', label: 'Roll speed', min: 0, max: 60, step: 1, default: 20, format: (v) => `${Math.round(v)}`, advanced: true },
    ],
  },
  vintageFilm: {
    label: 'Vintage Film',
    hint: 'Warm tone, gate weave, scratches',
    duration: 3,
    presets: { subtle: { intensity: 0.5, params: { age: 0.35, scratches: 0.25, weave: 0.25 } }, punchy: { intensity: 1, params: { age: 0.9, scratches: 0.8, weave: 0.8 } } },
    gl: true,
    css: true,
    params: [
      { key: 'age', label: 'Age', min: 0, max: 1, step: 0.05, default: 0.6, format: (v) => `${Math.round(v * 100)} %` },
      { key: 'scratches', label: 'Scratches', min: 0, max: 1, step: 0.05, default: 0.5, format: (v) => `${Math.round(v * 100)} %` },
      { key: 'weave', label: 'Gate weave', min: 0, max: 1, step: 0.05, default: 0.5, format: (v) => `${Math.round(v * 100)} %`, advanced: true },
      speedParam,
    ],
  },
  splitTone: {
    label: 'Split Tone',
    hint: 'Tints shadows and highlights',
    duration: 3,
    presets: { subtle: { intensity: 0.45 }, punchy: { intensity: 1 } },
    gl: true,
    params: [
      { key: 'shadows', label: 'Shadows', min: 0, max: 359, step: 1, default: 195, format: deg },
      { key: 'highlights', label: 'Highlights', min: 0, max: 359, step: 1, default: 35, format: deg },
      { key: 'balance', label: 'Balance', min: -1, max: 1, step: 0.05, default: 0, format: (v) => (Math.abs(v) < 0.025 ? 'Even' : v < 0 ? `Shadows ${Math.round(-v * 100)} %` : `Highlights ${Math.round(v * 100)} %`) },
    ],
  },
  texture: {
    label: 'Texture',
    hint: 'Light, particle and grain image over the picture',
    duration: 3,
    presets: { subtle: { intensity: 0.5, params: { motion: 0.3 } }, punchy: { intensity: 1, params: { motion: 0.8 } } },
    params: [
      { key: 'motionDirection', label: 'Direction', min: 0, max: TEXTURE_DIR_LABELS.length - 1, step: 1, default: 0, format: choice(TEXTURE_DIR_LABELS) },
      { ...speedParam, key: 'motionSpeed' },
      // Stored key stays `motion` (v10 projects); it sets how far the image travels.
      { key: 'motion', label: 'Amount', min: 0, max: 1, step: 0.05, default: 0.5, format: (v) => `${Math.round(v * 100)} %` },
    ],
  },
  pixelate: {
    label: 'Pixelate',
    hint: 'Blocks grow, then resolve',
    duration: 0.8,
    presets: { subtle: { intensity: 0.5, params: { size: 2 } }, punchy: { intensity: 1, params: { size: 6 } } },
    gl: true,
    params: [{ key: 'size', label: 'Block size', min: 1, max: 8, step: 0.5, default: 3, format: pct }],
  },
};

/**
 * Forward compatibility (K-1): a project saved by a newer build can hold effect kinds this build does not know.
 * Such an effect is kept in the project unchanged, but never drawn; the UI names it UNKNOWN_FX_LABEL.
 */
export const isKnownFx = (kind: string): kind is FxKind => Object.prototype.hasOwnProperty.call(FX_LIBRARY, kind);
export const fxDef = (kind: string): FxDef | undefined => (isKnownFx(kind) ? FX_LIBRARY[kind] : undefined);
export const UNKNOWN_FX_LABEL = 'Unavailable effect';
export const fxLabel = (kind: string) => fxDef(kind)?.label ?? UNKNOWN_FX_LABEL;
export const MISSING_TEXTURE_LABEL = 'Missing texture';
/** Name of one placed effect: a texture is named by its image (“Large soft rose”), the rest by their kind. */
export function effectLabel(e: Pick<ClipEffect, 'kind' | 'asset'>) {
  if (e.kind !== 'texture') return fxLabel(e.kind);
  return textureMeta(e.asset)?.name ?? (e.asset ? MISSING_TEXTURE_LABEL : fxLabel(e.kind));
}

export const DEFAULT_INTENSITY = 0.8;

export const defaultParams = (kind: FxKind) =>
  Object.fromEntries(FX_LIBRARY[kind].params.map((p) => [p.key, p.default])) as Record<string, number>;

export type FxPresetName = 'subtle' | 'balanced' | 'punchy';
export const FX_PRESET_NAMES: FxPresetName[] = ['subtle', 'balanced', 'punchy'];
export const FX_PRESET_LABELS: Record<FxPresetName, string> = { subtle: 'Subtle', balanced: 'Balanced', punchy: 'Punchy' };

/**
 * The values a preset pill sets: its intensity and only the params its presets name — direction, colour and other
 * choices the user made stay. Balanced is the defaults of those params at DEFAULT_INTENSITY. Null without presets.
 */
export function fxPreset(kind: FxKind, name: FxPresetName): Required<FxPreset> | null {
  const def = fxDef(kind);
  if (!def?.presets) return null;
  const { subtle, punchy } = def.presets;
  if (name !== 'balanced') return { intensity: def.presets[name].intensity, params: { ...def.presets[name].params } };
  const keys = new Set([...Object.keys(subtle.params ?? {}), ...Object.keys(punchy.params ?? {})]);
  const params: Record<string, number> = {};
  for (const p of def.params) if (keys.has(p.key)) params[p.key] = p.default;
  return { intensity: DEFAULT_INTENSITY, params };
}

/** The preset the effect's current values match (missing params count as their defaults), else null. */
export function activeFxPreset(e: Pick<ClipEffect, 'kind' | 'intensity' | 'params'>): FxPresetName | null {
  const def = fxDef(e.kind);
  if (!def) return null;
  return (
    FX_PRESET_NAMES.find((name) => {
      const preset = fxPreset(e.kind, name);
      if (!preset || Math.abs(preset.intensity - e.intensity) > 0.005) return false;
      return Object.entries(preset.params).every(([key, v]) => {
        const p = def.params.find((d) => d.key === key);
        return Math.abs((e.params?.[key] ?? p?.default ?? 0) - v) < (p ? p.step / 2 : 1e-6);
      });
    }) ?? null
  );
}

/** Clip time (from the copy's start) where the effect is strongest: what the Inspector shows while a setting changes. */
export const fxPeakTime = (e: Pick<ClipEffect, 'kind' | 'start' | 'duration'>) =>
  e.start + e.duration * (fxDef(e.kind)?.peak ?? 0.5);

const param =(e: ClipEffect, key: string) => e.params?.[key] ?? FX_LIBRARY[e.kind].params.find((p) => p.key === key)?.default ?? 0;

/** Deterministic pseudo-random in [0, 1) — the same step always gives the same value (scrub = play). */
const rand = (n: number) => {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth deterministic noise in [0, 1): random values at whole x, smoothly joined between them. */
const vnoise = (x: number) => {
  const i = Math.floor(x);
  return rand(i) + (rand(i + 1) - rand(i)) * smoothstep(0, 1, x - i);
};

/** HSL (h in degrees, s / l in 0–1) → RGB in 0–1. */
export function hsl(h: number, s: number, l: number): [number, number, number] {
  const hh = (((h % 360) + 360) % 360) / 60;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}

/** Springs by bounce (Crash Zoom), built once — not per frame. */
const springs = new Map<number, Easing>();
const springOf = (bounce: number) => {
  const key = Math.round(clamp(bounce, 0, 0.3) * 100);
  let f = springs.get(key);
  if (!f) springs.set(key, (f = spring(key / 100)));
  return f;
};

/** One light-leak glow: a radial gradient centred at (x, y) (fractions of the frame), radius r × frame width. */
export interface LeakBlob {
  x: number;
  y: number;
  r: number;
  rgb: [number, number, number];
  alpha: number;
}

/**
 * Colour stops of a leak glow — shared by the monitor (CSS radial-gradient) and the export (canvas gradient).
 * Only alpha changes along the gradient, so CSS (premultiplied) and canvas interpolation give the same pixels.
 */
export function leakStops(b: LeakBlob): [number, string][] {
  const [r, g, bl] = b.rgb.map((v) => Math.round(clamp(v, 0, 1) * 255));
  const c = (a: number) => `rgba(${r},${g},${bl},${clamp(a, 0, 1).toFixed(4)})`;
  return [
    [0, c(b.alpha)],
    [0.38, c(b.alpha * 0.42)],
    [1, c(0)],
  ];
}

/** What the active effects do to one picture at one moment. */
export interface FxFrame {
  /** CSS transform for the picture (empty when untouched). */
  transform: string;
  /** Extra brightness factor (grain flicker); 1 = none. */
  brightness: number;
  /** Directional blur in px (SVG feGaussianBlur). */
  blur: { x: number; y: number } | null;
  /** Red / blue channel offsets in px (green stays). */
  glitch: { r: [number, number]; b: [number, number] } | null;
  /** White flash opacity 0–1. */
  flash: number;
  /**
   * Film grain: tile offset `x` / `y` and tile `size` in pixels of the frame width passed to fxFrame (the tile is
   * 128 × size param px on a 1280 px wide frame, scaled with the frame), so the monitor and the export draw the same
   * grain relative to the picture.
   */
  grain: { opacity: number; x: number; y: number; size: number } | null;
  /** Light-leak glows, drawn over the picture with screen blending (null when none). */
  leak: LeakBlob[] | null;
  /** Texture-pack images over the picture, in effect order, above the leak glows (null when none). */
  textures: TextureLayer[] | null;
  /**
   * CSS filter functions that stand in for the shader effects (Vintage Film, Split Tone) when WebGL is not
   * running; '' when none. Applied by the monitor and the exporter only when the shader pass did not draw.
   */
  fallbackFilter: string;
  /** Kinds active at this moment (for tests and labels). */
  active: FxKind[];
}

/**
 * One texture image at one moment. It covers the frame (object-fit: cover, centred), then moves by `x` / `y`
 * (% of the frame) and `scale` about the centre — the scale always hides the image's edges. Blended onto the
 * picture with `blend` at `opacity`; `edgeFade` fades it out over TEXTURE_EDGE_FADE of each side.
 */
export interface TextureLayer {
  asset: string;
  url: string;
  blend: TextureBlend;
  edgeFade: boolean;
  opacity: number;
  x: number;
  y: number;
  scale: number;
}

/** CSS transform of a texture layer (the canvas parses the same string). */
export const textureTransform = (t: TextureLayer) => `translate(${t.x.toFixed(3)}%, ${t.y.toFixed(3)}%) scale(${t.scale.toFixed(4)})`;

/** Stable number from an asset id (its drift direction), so the same texture always moves the same way. */
const hashId = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

export const EMPTY_FRAME: FxFrame = { transform: '', brightness: 1, blur: null, glitch: null, flash: 0, grain: null, leak: null, textures: null, fallbackFilter: '', active: [] };

/**
 * Computes the picture of a clip's effects at `u` seconds after the clip's start on the timeline.
 * Everything is a function of time only, so Play, scrubbing and Preview agree frame for frame.
 * `width` is the rendered picture width (px values scale with it).
 */
export function fxFrame(effects: readonly ClipEffect[] | undefined, u: number, width: number): FxFrame {
  if (!effects?.length) return EMPTY_FRAME;
  let tx = 0;
  let ty = 0;
  let rot = 0;
  let scale = 1;
  let brightness = 1;
  let blurX = 0;
  let blurY = 0;
  let glitch: FxFrame['glitch'] = null;
  let flash = 0;
  let grain: FxFrame['grain'] = null;
  let leak: LeakBlob[] | null = null;
  let textures: TextureLayer[] | null = null;
  const fallback: string[] = [];
  const active: FxKind[] = [];

  for (const e of effects) {
    if (!isKnownFx(e.kind)) continue; // K-1: kept in the project, not drawn
    const local = u - e.start;
    if (local < 0 || local >= e.duration || e.duration <= 0) continue;
    const I = clamp(e.intensity, 0, 1);
    active.push(e.kind);
    if (I <= 0) continue;
    const p = local / e.duration;
    // Short ramps at both ends so an effect never pops in or out.
    const env = edgeEnvelope(local, e.duration);
    const def = FX_LIBRARY[e.kind];
    if (def.gl) {
      // Stand-ins for the shader look, used only when the shader pass cannot run.
      const a = I * env;
      if (e.kind === 'vintageFilm') fallback.push(`sepia(${(0.85 * param(e, 'age') * a).toFixed(3)})`, `contrast(${(1 + 0.08 * a).toFixed(3)})`);
      if (e.kind === 'splitTone') fallback.push(`saturate(${(1 + 0.12 * a).toFixed(3)})`, `contrast(${(1 + 0.05 * a).toFixed(3)})`);
      if (!def.css) continue; // drawn by glPasses() only
    }
    switch (e.kind) {
      case 'zoomIn': {
        // Slow Push. Defaults (push in, curve 0) give exactly the frames Zoom In always gave.
        const curve = PUSH_CURVES[clamp(Math.round(param(e, 'curve')), 0, PUSH_CURVES.length - 1)];
        const amount = param(e, 'direction') >= 0.5 ? 1 - curve(p) : curve(p);
        scale *= 1 + (param(e, 'endScale') - 1) * I * amount;
        break;
      }
      case 'kenBurns': {
        // Pan from −pan/2 to +pan/2 around the centre; the picture is scaled by at least 1 + pan so its edges
        // never come into view (a translation t needs a scale of 1 + 2|t|).
        const ease = inOutSine(p);
        const panFrac = (clamp(param(e, 'pan'), 0, 20) / 100) * I;
        const [vx, vy] = KB_DIRS[clamp(Math.round(param(e, 'direction')), 0, KB_DIRS.length - 1)];
        const offset = panFrac * (ease - 0.5) * 100; // % of the frame; content moves against the camera
        tx -= vx * offset;
        ty -= vy * offset;
        scale *= (1 + panFrac) * (1 + (Math.max(1, param(e, 'zoom')) - 1) * I * ease);
        break;
      }
      case 'crashZoom': {
        // Snaps in over the first quarter (spring, bounce ≤ 0.3), holds, eases back over the last ramp.
        const punch = springOf(param(e, 'bounce'))(progress(local, 0, e.duration * 0.25));
        const release = clamp((e.duration - local) / Math.min(0.12, e.duration / 4), 0, 1);
        scale *= 1 + (param(e, 'peak') - 1) * I * punch * release;
        break;
      }
      case 'lightLeak': {
        const seed = Math.round(param(e, 'variation'));
        const baseHue = 28 - 48 * clamp(param(e, 'tint'), 0, 1);
        const size = clamp(param(e, 'size'), 10, 300) / 100;
        // Speed scales the drift and flicker clock; a sweep carries all glows across the frame over the effect.
        const sp = clamp(param(e, 'speed'), 0, 3);
        const lt = local * sp;
        const [sx, sy] = LEAK_DIRS[clamp(Math.round(param(e, 'direction')), 0, LEAK_DIRS.length - 1)];
        const sweep = 0.3 * sp * (inOutSine(p) - 0.5); // 30 % of the frame at 1×
        const blobs = leak ?? (leak = []);
        for (let i = 0; i < 3; i++) {
          const angle = 2 * Math.PI * rand(seed * 7.3 + i * 3.7);
          blobs.push({
            x: 0.5 + 0.62 * Math.cos(angle) + 0.07 * Math.sin(0.6 * lt + i * 2.1 + seed) + sx * sweep,
            y: 0.5 + 0.62 * Math.sin(angle) + 0.05 * Math.cos(0.47 * lt + i * 1.3 + seed * 0.7) + sy * sweep,
            r: size * [0.55, 0.42, 0.32][i],
            rgb: hsl(baseHue + [0, 14, -16][i], 0.95, 0.56),
            alpha: clamp(I * env * (0.5 + 0.5 * vnoise(lt * 1.4 + i * 4.3 + seed * 9.1)) * [0.85, 0.65, 0.5][i], 0, 1),
          });
        }
        break;
      }
      case 'texture': {
        const meta = textureMeta(e.asset);
        if (!meta) break; // unknown asset or manifest not loaded: nothing drawn (the effect stays in the project)
        // Amount (stored as `motion`), Direction (`motionDirection`) and Speed (`motionSpeed`). Defaults (Auto, 1×) give the
        // original frames. Every move keeps scale ≥ 1 + 2 |translate| so the image's edges never show.
        const m = clamp(param(e, 'motion'), 0, 1);
        const sp = clamp(param(e, 'motionSpeed'), 0, 3);
        const dir = clamp(Math.round(param(e, 'motionDirection')), 0, TEXTURE_DIR_LABELS.length - 1);
        const ease = inOutSine(p);
        let x = 0;
        let y = 0;
        let scale = 1;
        if (dir === 1 || sp <= 0) {
          // Static, or Speed 0: the image holds still at cover size.
        } else if (meta.blend === 'overlay') {
          // Grain plates re-seat 24 × Speed times a second, like a projected print; ±2 % at full Amount.
          const step = Math.floor(local * 24 * sp);
          const j = 0.02 * m;
          x = (rand(step + 211) - 0.5) * 2 * j * 100;
          y = (rand(step + 223) - 0.5) * 2 * j * 100;
          scale = 1 + 2 * j;
        } else if (dir === 0) {
          // Auto: light and particles drift slowly along their own direction and breathe in a little.
          const pan = 0.04 * m * sp;
          const angle = ((hashId(meta.id) % 360) * Math.PI) / 180;
          x = Math.cos(angle) * pan * (ease - 0.5) * 100;
          y = Math.sin(angle) * pan * (ease - 0.5) * 100;
          scale = (1 + pan) * (1 + 0.06 * m * sp * ease);
        } else if (dir >= 6) {
          // Zoom in / out about the centre (never below cover size).
          const z = 0.12 * m * sp;
          scale = 1 + z * (dir === 6 ? ease : 1 - ease);
        } else {
          // Left / Right / Up / Down: one even pass across the effect, centred on the frame.
          const [vx, vy] = TEXTURE_DIRS[dir];
          const travel = 0.06 * m * sp;
          x = vx * travel * (ease - 0.5) * 100;
          y = vy * travel * (ease - 0.5) * 100;
          scale = 1 + travel;
        }
        (textures ??= []).push({ asset: meta.id, url: meta.url, blend: meta.blend, edgeFade: meta.edgeFade, opacity: I * env, x, y, scale });
        break;
      }
      case 'vintageFilm': {
        // Gate weave and flicker, held for 1/24 s like a projector (Speed scales the rate); tone and scratches are the shader's.
        const step = Math.floor(local * 24 * clamp(param(e, 'speed'), 0, 3));
        const w = clamp(param(e, 'weave'), 0, 1) * I * env;
        const dy = (rand(step + 101) - 0.5) * 0.45 * w;
        const dx = (rand(step + 131) - 0.5) * 0.2 * w;
        tx += dx;
        ty += dy;
        scale *= 1 + (2 * Math.max(Math.abs(dx), Math.abs(dy))) / 100;
        brightness *= 1 + (rand(step + 151) - 0.5) * 0.1 * I * env;
        break;
      }
      case 'shake': {
        const f = param(e, 'speed');
        const a = 5 * I * env; // % of the frame
        const w = 2 * Math.PI * f * local;
        tx += (a * (Math.sin(w) + 0.5 * Math.sin(1.73 * w + 1.3))) / 1.5;
        ty += (a * (Math.cos(1.21 * w + 0.4) + 0.5 * Math.sin(2.37 * w + 2.1))) / 1.5;
        rot += 1.6 * I * env * Math.sin(0.83 * w + 0.7);
        scale *= 1 + (a * 2.4) / 100;
        break;
      }
      case 'motionBlur': {
        const bell = Math.sin(Math.PI * p);
        const px = 0.04 * width * I * bell;
        const vertical = param(e, 'vertical') >= 0.5;
        const swing = param(e, 'swing') * I * Math.sin(2 * Math.PI * p);
        if (vertical) ty += swing;
        else tx += swing;
        scale *= 1 + (param(e, 'swing') * I * 2) / 100;
        if (vertical) blurY += px;
        else blurX += px;
        break;
      }
      case 'glitch': {
        const step = Math.floor(local * param(e, 'rate'));
        const r1 = rand(step + 1);
        const r2 = rand(step + 17);
        const r3 = rand(step + 41);
        const amp = (param(e, 'split') / 100) * width * I * env;
        // Most steps split the channels; some also jump the whole picture sideways.
        const on = r1 > 0.15 ? 1 : 0.2;
        glitch = {
          r: [(0.4 + r2) * amp * on, (r3 - 0.5) * amp * 0.3 * on],
          b: [-(0.4 + r3) * amp * on, (r2 - 0.5) * amp * 0.3 * on],
        };
        if (r1 > 0.7) tx += (r2 - 0.5) * 6 * I * env;
        break;
      }
      case 'flash': {
        const count = Math.max(1, Math.round(param(e, 'count')));
        const q = (p * count) % 1;
        // Fast rise (12 %), then decay.
        const pulse = q < 0.12 ? q / 0.12 : Math.exp(-(q - 0.12) * 5);
        flash = Math.max(flash, I * pulse);
        break;
      }
      case 'grain': {
        const step = Math.floor(local * 24 * clamp(param(e, 'speed'), 0, 3)); // new grain 24 × Speed times a second
        const k = width / 1280;
        grain = { opacity: 0.55 * I * env, x: Math.floor(rand(step) * 256) * k, y: Math.floor(rand(step + 7) * 256) * k, size: 128 * param(e, 'size') * k };
        brightness *= 1 + (rand(step + 3) - 0.5) * 0.12 * I * env;
        break;
      }
    }
  }

  const parts: string[] = [];
  if (tx || ty) parts.push(`translate(${tx.toFixed(3)}%, ${ty.toFixed(3)}%)`);
  if (rot) parts.push(`rotate(${rot.toFixed(3)}deg)`);
  if (scale !== 1) parts.push(`scale(${scale.toFixed(4)})`);
  const blur = blurX > 0.05 || blurY > 0.05 ? { x: blurX, y: blurY } : null;
  return { transform: parts.join(' '), brightness, blur, glitch, flash, grain, leak, textures, fallbackFilter: fallback.join(' '), active };
}

export type GlKind = 'bloom' | 'shockwave' | 'zoomBlur' | 'crt' | 'pixelate' | 'vintageFilm' | 'splitTone';

/** One shader pass: the effect and its uniforms (resolution-independent: sizes are fractions of the width). */
export interface GlPass {
  kind: GlKind;
  u: Record<string, number | number[]>;
}

/**
 * Shader passes of a clip's WebGL effects at `u` seconds after the clip's start (applied in list order).
 * Pure function of time, like fxFrame(). Intensity 0 adds no pass, so the picture is untouched.
 */
export function glPasses(effects: readonly ClipEffect[] | undefined, u: number): GlPass[] {
  const out: GlPass[] = [];
  if (!effects?.length) return out;
  for (const e of effects) {
    if (!fxDef(e.kind)?.gl) continue; // CSS effect, or unknown (K-1)
    const local = u - e.start;
    if (local < 0 || local >= e.duration || e.duration <= 0) continue;
    const I = clamp(e.intensity, 0, 1);
    if (I <= 0) continue;
    const p = local / e.duration;
    const env = edgeEnvelope(local, e.duration);
    const bell = Math.sin(Math.PI * p);
    switch (e.kind) {
      case 'bloom': {
        const breathe = 0.8 + 0.2 * Math.sin(2 * Math.PI * 1.2 * clamp(param(e, 'speed'), 0, 3) * local);
        out.push({
          kind: 'bloom',
          u: {
            uThreshold: param(e, 'threshold'),
            uRadius: param(e, 'radius') / 100,
            uScale: 1.6 * I * env * breathe,
            uBrightness: 1 + 0.12 * I * env,
          },
        });
        break;
      }
      case 'shockwave': {
        const reach = param(e, 'reach') / 100;
        const eased = 1 - (1 - p) ** 2;
        out.push({
          kind: 'shockwave',
          u: {
            uCenter: [0.5, 0.5],
            uRadius: eased * reach,
            uHalfWave: param(e, 'wavelength') / 200,
            uAmp: 0.035 * I,
            uBright: 1 + 0.3 * I,
            uFade: (1 - eased * eased) * env,
          },
        });
        break;
      }
      case 'zoomBlur': {
        out.push({ kind: 'zoomBlur', u: { uStrength: param(e, 'strength') * I * bell, uCenter: [0.5, 0.5], uInner: param(e, 'inner') / 100 } });
        break;
      }
      case 'crt': {
        const a = I * env;
        out.push({
          kind: 'crt',
          u: {
            // curvature, line width, line contrast, vertical lines (pixi-filters CRTFilter layout)
            uLine: [1, param(e, 'lineWidth'), 0.5 * a, 0],
            uNoise: [0.35 * a, 1],
            uVignette: [0.3, a, 0.3],
            uSeed: 0.1 + rand(Math.floor(local * 24)) * 0.9,
            uTime: local * param(e, 'speed'),
          },
        });
        break;
      }
      case 'pixelate': {
        out.push({ kind: 'pixelate', u: { uBlock: (param(e, 'size') / 100) * I * bell } });
        break;
      }
      case 'crashZoom': {
        // The radial blur rides the snap: up and back down over the first 40 % (the CSS part does the zoom).
        const window = e.duration * 0.4;
        const strength = local < window ? param(e, 'blur') * I * bellOf(progress(local, 0, window)) : 0;
        if (strength > 1e-6) out.push({ kind: 'zoomBlur', u: { uStrength: strength, uCenter: [0.5, 0.5], uInner: 0.1 } });
        break;
      }
      case 'vintageFilm': {
        const a = I * env;
        const s = clamp(param(e, 'scratches'), 0, 1);
        out.push({
          kind: 'vintageFilm',
          u: {
            uSepia: clamp(param(e, 'age'), 0, 1) * a,
            uNoise: [0.18 * a, 1.2],
            // brightness of a scratch, how often one shows (vs the per-frame seed), width (px at 1280)
            uScratch: [0.45 * a, s > 0 ? 0.12 + 0.45 * s : 0, 1.2],
            uVignetting: [0.3, 0.85 * a, 0.35],
            uSeed: rand(Math.floor(local * 24 * clamp(param(e, 'speed'), 0, 3)) + 7),
          },
        });
        break;
      }
      case 'splitTone': {
        out.push({
          kind: 'splitTone',
          u: {
            uShadow: hsl(param(e, 'shadows'), 0.8, 0.5),
            uHighlight: hsl(param(e, 'highlights'), 0.8, 0.5),
            uBalance: clamp(param(e, 'balance'), -1, 1),
            uAmount: 0.45 * I * env,
          },
        });
        break;
      }
    }
  }
  return out;
}

let grainTile: string | null = null;
/** A 256 px tile of random grey noise, generated once in the browser. */
export function grainTileUrl() {
  if (grainTile) return grainTile;
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = c.getContext('2d');
  if (!g) return '';
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(Math.random() * 256);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grainTile = c.toDataURL('image/png');
  return grainTile;
}
