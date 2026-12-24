/**
 * Overlay text: one line-wrapping and one animation function shared by the monitor / Preview (OverlayLayer, DOM)
 * and the MP4 export (exporter.drawOverlays, Canvas), so both break lines in the same places and draw the same
 * animated frame at the same time.
 *
 * Line breaks are measured with canvas `measureText` at a fixed reference size (REF_PX) and the result is scaled
 * by font size / REF_PX. The wrap width is expressed in the same reference units, and the ratio "frame width /
 * font size" is the same at every output size, so a 480 px monitor and the 1920 px export get identical breaks
 * (measuring at each real size would let font hinting move a borderline word to the next line).
 *
 * Animations are pure functions of the time since the overlay's start: no clock, no state between frames.
 * Written for this project; timing uses src/lib/ease.ts.
 */
import { inCubic, outCubic, progress, spring, type Easing } from './ease';
import type { Overlay, OverlayAnimation, TextAnimKind } from '../store/project';

export const OVERLAY_FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
/** Line height as a multiple of the font size (Tailwind `leading-tight`). */
export const LINE_HEIGHT = 1.25;
/** Font size the text is measured at; layouts are scaled from it. */
export const REF_PX = 100;

/** Measures the advance width of a string, in px at REF_PX. */
export type Measure = (text: string) => number;

export const overlayWeight = (o: Pick<Overlay, 'kind'>) => (o.kind === 'title' ? 700 : 500);
export const overlayFontAt = (o: Pick<Overlay, 'kind'>, px: number) => `${overlayWeight(o)} ${px}px ${OVERLAY_FONT}`;

/** Box padding in font sizes (subtitles sit on a rounded dark box; titles have none). */
export const overlayPadding = (o: Pick<Overlay, 'kind'>) => (o.kind === 'title' ? { x: 0, y: 0 } : { x: 0.5, y: 0.2 });

/** Greedy word wrap (pre-wrap: explicit line breaks kept). */
export function wrapText(measure: Measure, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      const next = line + w;
      if (line && measure(next.trimEnd()) > max) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = next;
    }
    out.push(line.trimEnd());
  }
  return out;
}

export interface TextWord {
  text: string;
  /** Left edge from the line's left edge, and width — in font sizes. */
  x: number;
  width: number;
}
export interface TextLine {
  text: string;
  /** In font sizes. */
  width: number;
  words: TextWord[];
}
export interface TextLayout {
  lines: TextLine[];
  /** Widest line, in font sizes. */
  width: number;
  wordCount: number;
}

/**
 * Lines and word positions of an overlay's text, in units of its font size. `frameW / fontPx` is the frame
 * width measured in font sizes (the same at every output size); `measure` works at REF_PX.
 */
export function layoutOverlayText(o: Pick<Overlay, 'kind' | 'text'>, frameW: number, fontPx: number, measure: Measure): TextLayout {
  const pad = overlayPadding(o);
  const maxRef = fontPx > 0 ? (0.9 * frameW / fontPx - 2 * pad.x) * REF_PX : Infinity;
  const lines: TextLine[] = [];
  let wordCount = 0;
  for (const text of wrapText(measure, o.text, maxRef)) {
    const words: TextWord[] = [];
    let at = 0;
    for (const part of text.split(/(\s+)/)) {
      if (part && !/^\s+$/.test(part)) {
        words.push({ text: part, x: measure(text.slice(0, at)) / REF_PX, width: measure(part) / REF_PX });
      }
      at += part.length;
    }
    wordCount += words.length;
    lines.push({ text, width: measure(text) / REF_PX, words });
  }
  return { lines, width: Math.max(0, ...lines.map((l) => l.width)), wordCount };
}

// ── Animations ────────────────────────────────────────────────────────────────────────────────────────────

export interface TextAnimDef {
  label: string;
  note: string;
  /** What moves as one piece. */
  unit: 'line' | 'word';
  /** Default seconds per unit, and the delay between units. */
  duration: number;
  stagger: number;
}

export const TEXT_ANIMS: Record<TextAnimKind, TextAnimDef> = {
  maskReveal: { label: 'Mask Reveal', note: 'Each line rises from behind its baseline', unit: 'line', duration: 0.6, stagger: 0.08 },
  wordSlam: { label: 'Word Slam', note: 'Words punch in one by one and settle', unit: 'word', duration: 0.5, stagger: 0.09 },
};
export const TEXT_ANIM_KINDS = Object.keys(TEXT_ANIMS) as TextAnimKind[];

export const isKnownTextAnim = (k: unknown): k is TextAnimKind =>
  typeof k === 'string' && Object.prototype.hasOwnProperty.call(TEXT_ANIMS, k);

export const ANIM_DURATION_MIN = 0.2;
export const ANIM_DURATION_MAX = 1.5;
/** Word Slam spring (bounce ≤ 0.3): the overshoot dips the scale just under 1 — the recoil on landing. */
export const SLAM_BOUNCE = 0.25;
const SLAM_FROM = 1.6;
const SLAM_OUT_TO = 1.25;
/** Blur at the start of a slam, in font sizes. */
const SLAM_BLUR = 0.08;
const slamSpring: Easing = spring(SLAM_BOUNCE);
/** Fraction of the overlay's length the entrance and exit may use together. */
const MAX_SHARE = 0.9;

/** One word's look at time t. `rise` is in line heights: 0 at rest, +1 fully below its line, −1 above. */
export interface WordState {
  opacity: number;
  scale: number;
  /** Blur radius in font sizes. */
  blur: number;
  rise: number;
}

export interface OverlayAnimFrame {
  /** One entry per word, in reading order (line by line). */
  words: WordState[];
  /** Clip each line to its own box (Mask Reveal while moving). */
  masked: boolean;
  /** Opacity of the subtitle box. */
  box: number;
}

const REST: WordState = { opacity: 1, scale: 1, blur: 0, rise: 0 };

function unitDuration(anim: OverlayAnimation | undefined, kind: TextAnimKind) {
  const d = anim?.duration;
  return typeof d === 'number' && Number.isFinite(d) ? Math.min(ANIM_DURATION_MAX, Math.max(ANIM_DURATION_MIN, d)) : TEXT_ANIMS[kind].duration;
}

const unitCount = (kind: TextAnimKind, layout: TextLayout) => Math.max(1, TEXT_ANIMS[kind].unit === 'line' ? layout.lines.length : layout.wordCount);

/** The animation the overlay asks for and this build knows, or null (static, as before Stage 4). */
export function overlayAnimKinds(o: Pick<Overlay, 'kind' | 'animation'>) {
  if (o.kind === 'logo') return null;
  const a = o.animation;
  const inK = isKnownTextAnim(a?.in) ? a.in : null;
  const outK = isKnownTextAnim(a?.out) ? a.out : null;
  return inK || outK ? { in: inK, out: outK } : null;
}

/**
 * The animated state of every word of a text overlay at sequence time `t`, or null when the overlay has no
 * (known) animation — then it is drawn exactly as a static overlay. Pure and seekable.
 *
 * The entrance starts at the overlay's start, the exit ends at its end. Each unit (line for Mask Reveal, word for
 * Word Slam) runs `duration` seconds, `stagger` apart; when entrance + exit do not fit in 90 % of the overlay,
 * both are compressed by the same factor so they never overlap.
 */
export function overlayAnimFrame(o: Pick<Overlay, 'kind' | 'start' | 'end' | 'animation'>, t: number, layout: TextLayout): OverlayAnimFrame | null {
  const kinds = overlayAnimKinds(o);
  if (!kinds) return null;
  const len = Math.max(0, o.end - o.start);
  const local = t - o.start;
  const total = (k: TextAnimKind | null) =>
    k ? unitDuration(o.animation, k) + (unitCount(k, layout) - 1) * TEXT_ANIMS[k].stagger : 0;
  const inTotal = total(kinds.in);
  const outTotal = total(kinds.out);
  const sum = inTotal + outTotal;
  const squeeze = sum > len * MAX_SHARE && sum > 0 ? (len * MAX_SHARE) / sum : 1;
  const inEnd = inTotal * squeeze;
  const outStart = len - outTotal * squeeze;

  let phase: { kind: TextAnimKind; out: boolean; start: number } | null = null;
  if (kinds.in && local < inEnd) phase = { kind: kinds.in, out: false, start: 0 };
  else if (kinds.out && local > outStart) phase = { kind: kinds.out, out: true, start: outStart };

  // The subtitle box fades with the first unit in and the last unit out.
  const fadeIn = Math.min(0.25, inEnd);
  const fadeOut = Math.min(0.25, len - outStart);
  const boxIn = kinds.in ? outCubic(progress(local, 0, fadeIn)) : 1;
  const boxOut = kinds.out ? 1 - inCubic(progress(local, len - fadeOut, fadeOut)) : 1;
  const box = Math.min(boxIn, boxOut);

  const words: WordState[] = [];
  if (!phase) {
    for (const line of layout.lines) for (let i = 0; i < line.words.length; i++) words.push(REST);
    return { words, masked: false, box };
  }
  const def = TEXT_ANIMS[phase.kind];
  const d = unitDuration(o.animation, phase.kind) * squeeze;
  const gap = def.stagger * squeeze;
  let masked = false;
  let w = 0;
  layout.lines.forEach((line, li) => {
    for (let j = 0; j < line.words.length; j++, w++) {
      const unit = def.unit === 'line' ? li : w;
      const p = progress(local, phase.start + unit * gap, d);
      let s: WordState;
      if (phase.kind === 'maskReveal') {
        const rise = phase.out ? inCubic(p) : 1 - outCubic(p);
        if (rise > 0) masked = true;
        s = { opacity: 1, scale: 1, blur: 0, rise };
      } else if (!phase.out) {
        s = p <= 0
          ? { opacity: 0, scale: SLAM_FROM, blur: SLAM_BLUR, rise: 0 }
          : {
              opacity: outCubic(progress(p, 0, 0.35)),
              scale: SLAM_FROM - (SLAM_FROM - 1) * slamSpring(p),
              blur: SLAM_BLUR * (1 - outCubic(p)),
              rise: 0,
            };
      } else {
        const q = inCubic(p);
        s = { opacity: 1 - q, scale: 1 + (SLAM_OUT_TO - 1) * q, blur: SLAM_BLUR * q, rise: 0 };
      }
      words.push(s);
    }
  });
  return { words, masked, box };
}
