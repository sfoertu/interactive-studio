import type { ClipEffect, FxKind } from '../store/project';
import { clamp } from './time';

export interface FxParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  format: (v: number) => string;
}

export interface FxDef {
  label: string;
  hint: string;
  /** Default length in timeline seconds. */
  duration: number;
  params: FxParamDef[];
  /** Rendered by the lazily loaded WebGL stage (shader ported from pixi-filters). */
  gl?: true;
}

/** Effects drawn with CSS transforms, SVG filters and overlays. */
export const FX_KINDS: FxKind[] = ['zoomIn', 'shake', 'motionBlur', 'glitch', 'flash', 'grain'];
/** Effects drawn with WebGL shaders (see src/lib/gl and THIRD_PARTY_NOTICES.md). */
export const GL_FX_KINDS: FxKind[] = ['bloom', 'shockwave', 'zoomBlur', 'crt', 'pixelate'];
export const ALL_FX_KINDS: FxKind[] = [...FX_KINDS, ...GL_FX_KINDS];

const pct = (v: number) => `${v % 1 ? v.toFixed(1) : Math.round(v)} %`;

export const FX_LIBRARY: Record<FxKind, FxDef> = {
  zoomIn: {
    label: 'Zoom In',
    hint: 'Pushes into the frame',
    duration: 1,
    params: [{ key: 'endScale', label: 'End scale', min: 1.05, max: 2.5, step: 0.05, default: 1.4, format: (v) => `${v.toFixed(2)}×` }],
  },
  shake: {
    label: 'Camera Shake',
    hint: 'Handheld impact shake',
    duration: 0.5,
    params: [{ key: 'speed', label: 'Speed', min: 4, max: 30, step: 1, default: 16, format: (v) => `${Math.round(v)} Hz` }],
  },
  motionBlur: {
    label: 'Motion Blur',
    hint: 'Whip pan with directional blur',
    duration: 0.6,
    params: [
      { key: 'swing', label: 'Swing', min: 0, max: 20, step: 1, default: 8, format: (v) => `${Math.round(v)} %` },
      { key: 'vertical', label: 'Direction', min: 0, max: 1, step: 1, default: 0, format: (v) => (v >= 0.5 ? 'Vertical' : 'Horizontal') },
    ],
  },
  glitch: {
    label: 'RGB Glitch',
    hint: 'Colour channel split and jitter',
    duration: 0.8,
    params: [
      { key: 'split', label: 'Channel split', min: 0.5, max: 8, step: 0.5, default: 3, format: (v) => `${v.toFixed(1)} %` },
      { key: 'rate', label: 'Jitter rate', min: 4, max: 30, step: 1, default: 12, format: (v) => `${Math.round(v)} /s` },
    ],
  },
  flash: {
    label: 'Flash',
    hint: 'White flash frames',
    duration: 0.4,
    params: [{ key: 'count', label: 'Flashes', min: 1, max: 4, step: 1, default: 1, format: (v) => `${Math.round(v)}` }],
  },
  grain: {
    label: 'Film Grain',
    hint: 'Moving film grain and flicker',
    duration: 2,
    params: [{ key: 'size', label: 'Grain size', min: 1, max: 4, step: 0.5, default: 2, format: (v) => `${v.toFixed(1)}` }],
  },
  bloom: {
    label: 'Bloom',
    hint: 'Bright areas glow and breathe',
    duration: 1.5,
    gl: true,
    params: [
      { key: 'threshold', label: 'Threshold', min: 0.2, max: 0.9, step: 0.05, default: 0.55, format: (v) => `${Math.round(v * 100)} %` },
      { key: 'radius', label: 'Glow radius', min: 0.5, max: 4, step: 0.1, default: 1.5, format: pct },
    ],
  },
  shockwave: {
    label: 'Shockwave',
    hint: 'A ripple rings out from the centre',
    duration: 1,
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
    gl: true,
    params: [
      { key: 'strength', label: 'Strength', min: 0.05, max: 0.6, step: 0.01, default: 0.3, format: (v) => v.toFixed(2) },
      { key: 'inner', label: 'Sharp centre', min: 0, max: 40, step: 1, default: 10, format: pct },
    ],
  },
  crt: {
    label: 'CRT',
    hint: 'Rolling scanlines, noise and vignette',
    duration: 2,
    gl: true,
    params: [
      { key: 'lineWidth', label: 'Line width', min: 1, max: 5, step: 0.5, default: 3, format: (v) => v.toFixed(1) },
      { key: 'speed', label: 'Roll speed', min: 0, max: 60, step: 1, default: 20, format: (v) => `${Math.round(v)}` },
    ],
  },
  pixelate: {
    label: 'Pixelate',
    hint: 'Blocks grow, then resolve',
    duration: 0.8,
    gl: true,
    params: [{ key: 'size', label: 'Block size', min: 1, max: 8, step: 0.5, default: 3, format: pct }],
  },
};

export const DEFAULT_INTENSITY = 0.8;

export const defaultParams = (kind: FxKind) =>
  Object.fromEntries(FX_LIBRARY[kind].params.map((p) => [p.key, p.default])) as Record<string, number>;

const param = (e: ClipEffect, key: string) => e.params?.[key] ?? FX_LIBRARY[e.kind].params.find((p) => p.key === key)?.default ?? 0;

/** Deterministic pseudo-random in [0, 1) — the same step always gives the same value (scrub = play). */
const rand = (n: number) => {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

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
  grain: { opacity: number; x: number; y: number; size: number } | null;
  /** Kinds active at this moment (for tests and labels). */
  active: FxKind[];
}

export const EMPTY_FRAME: FxFrame = { transform: '', brightness: 1, blur: null, glitch: null, flash: 0, grain: null, active: [] };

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
  const active: FxKind[] = [];

  for (const e of effects) {
    const local = u - e.start;
    if (local < 0 || local >= e.duration || e.duration <= 0) continue;
    const I = clamp(e.intensity, 0, 1);
    active.push(e.kind);
    if (I <= 0) continue;
    const p = local / e.duration;
    // Short ramps at both ends so an effect never pops in or out.
    const edge = Math.min(0.12, e.duration / 4);
    const env = clamp(Math.min(local / edge, (e.duration - local) / edge), 0, 1);
    if (FX_LIBRARY[e.kind].gl) continue; // drawn by glPasses()
    switch (e.kind) {
      case 'zoomIn': {
        scale *= 1 + (param(e, 'endScale') - 1) * I * easeInOut(p);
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
        const step = Math.floor(local * 24);
        grain = { opacity: 0.55 * I * env, x: Math.floor(rand(step) * 256), y: Math.floor(rand(step + 7) * 256), size: param(e, 'size') };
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
  return { transform: parts.join(' '), brightness, blur, glitch, flash, grain, active };
}

export type GlKind = 'bloom' | 'shockwave' | 'zoomBlur' | 'crt' | 'pixelate';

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
    if (!FX_LIBRARY[e.kind].gl) continue;
    const local = u - e.start;
    if (local < 0 || local >= e.duration || e.duration <= 0) continue;
    const I = clamp(e.intensity, 0, 1);
    if (I <= 0) continue;
    const p = local / e.duration;
    const edge = Math.min(0.12, e.duration / 4);
    const env = clamp(Math.min(local / edge, (e.duration - local) / edge), 0, 1);
    const bell = Math.sin(Math.PI * p);
    switch (e.kind) {
      case 'bloom': {
        const breathe = 0.8 + 0.2 * Math.sin(2 * Math.PI * 1.2 * local);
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
