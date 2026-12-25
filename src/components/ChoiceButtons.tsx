import { motion, type Transition, type Variants } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import {
  DESIGN_REF_HEIGHT,
  FRAMES,
  isStamp,
  STAMPS,
  TEXT_EFFECT_RECIPES,
  FONT_META,
  MONO,
  PRESET_TRAITS,
  rgba,
  safeColor,
  SPEED_FACTOR,
  TRACKING_EM,
  type ChoiceDesign,
  type ChoiceTextAnimation,
  type ChoiceTextEffect,
  type ChoiceTextStyle,
  type FrameMeta,
  type FrameShadow,
  type FrameTextPreset,
  type ChoiceFont,
  type PresetTraits,
  type RichRun,
} from '../lib/choiceDesign';
import { choiceTitleRuns, type Choice, type Clip } from '../store/project';
import { playConfirm, playTick } from '../lib/uiSound';
import { buttonLook, isButtonEffect, isHexColor, type ButtonEffect } from '../lib/buttonLook';
import {
  BorderSheen,
  BrushBand,
  EASE,
  FrameLayer,
  frameAspect,
  framePadding,
  useFrameUsable,
  useFramesUsable,
  GlassBadge,
  HoverUnderline,
  HudBrackets,
  HudIcon,
  IdleGlow,
  LineArrow,
  LineGlint,
  MediaBackdrop,
  PulseDot,
  ScannerLine,
  Waveform,
  type BandDraw,
} from './choiceFlagships';

const REDUCED = '(prefers-reduced-motion: reduce)';
const subscribeReduced = (cb: () => void) => {
  const m = window.matchMedia?.(REDUCED);
  m?.addEventListener('change', cb);
  return () => m?.removeEventListener('change', cb);
};
/** The system's reduced-motion setting, following changes live (framer-motion's hook reads it only once). */
const useReducedMotionLive = () => useSyncExternalStore(subscribeReduced, () => !!window.matchMedia?.(REDUCED).matches, () => false);

/** A span of the title, styled with the text effect. `base` keeps only bold / italic (for overlay copies). */
type Piece = {
  text: string;
  style?: CSSProperties;
  base?: CSSProperties;
  /** style belongs on the wrapper (Highlight Word pill, marker band) */
  wrap?: boolean;
  /** Kinetic Poster: colour of the brush band drawn behind the word. */
  marker?: string;
  /** Kinetic Poster layers: `ghost` = word spacing without the band, `only` = the band with invisible text. */
  markerMode?: 'ghost' | 'only';
  /** Which brush silhouette the band uses. */
  band?: number;
  /** Paint-in timing of the band (absent = drawn already). */
  draw?: BandDraw | null;
};
type Word = { pieces: Piece[]; space: boolean };

export interface TitleLook {
  effect: ChoiceTextEffect;
  accent: string;
  /** Frame scale (px multiplier). */
  k: number;
  /** Single-weight faces get no bold. */
  fixedWeight?: number;
  /** Kinetic Poster: highlighted word on a skewed marker band, strong drop shadow elsewhere. */
  marker?: boolean;
  /** Opaque button surface (#rrggbb): word colours too close to it get a thin outline in the title colour. */
  surface?: string;
  /** Title colour (outline of low-contrast words). */
  ink?: string;
  /** The style's own text shadow (replaces the soft Clean shadow). */
  shadow?: string;
  /** Frame recipe outline (`-webkit-text-stroke` value) for plain-filled words. */
  stroke?: string;
  /** Frame recipe gradient fill (`frameLook`): replaces colour, stroke and shadow on plain words without their own colour. */
  fill?: CSSProperties;
}

function luminance(hex: string) {
  const n = parseInt(safeColor(hex, '#000000').slice(1), 16);
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}

/** WCAG contrast ratio of two colours. */
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

/** CSS of one title span for a text effect. A word colour from the rich title is always kept. */
function effectCss({ effect, accent, k, marker, shadow }: TitleLook, color: string | undefined, hl: boolean): CSSProperties {
  const px = (v: number) => `${+(v * k).toFixed(2)}px`;
  const soft = shadow ?? `0 ${px(1)} ${px(3)} rgba(0,0,0,0.45)`;
  if (marker && hl) {
    // The band itself is an element (see MarkerWord); the word on it takes whichever of ink / white reads better.
    const bg = color ?? accent;
    return { color: contrast(bg, '#0a0a0a') >= contrast(bg, '#ffffff') ? '#0a0a0a' : '#ffffff', textShadow: 'none' };
  }
  switch (effect) {
    case 'cinemaGold':
      if (color) return { color, filter: `drop-shadow(0 0 ${px(6)} ${rgba(color, 0.45)})` };
      return {
        color: '#f3d58a',
        backgroundImage: 'linear-gradient(180deg, #fffdf2 0%, #f8e7b0 36%, #d4a64a 58%, #f3d68c 80%, #fff6d6 100%)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        filter: `drop-shadow(0 0 ${px(7)} rgba(244,196,96,0.42)) drop-shadow(0 ${px(1)} ${px(1)} rgba(0,0,0,0.5))`,
      };
    case 'neonGlow': {
      const c = color ?? accent;
      return { color: '#ffffff', textShadow: `0 0 ${px(1)} #ffffff, 0 0 ${px(4)} ${c}, 0 0 ${px(10)} ${c}, 0 0 ${px(22)} ${rgba(c, 0.75)}` };
    }
    case 'hardOutline':
      return {
        color,
        WebkitTextStroke: `${Math.max(1, +(2.2 * k).toFixed(2))}px #0a0a0a`,
        paintOrder: 'stroke fill',
        textShadow: `${px(3)} ${px(3)} 0 #0a0a0a`,
      };
    case 'highlightWord':
      if (hl) {
        const bg = color ?? accent;
        return {
          color: luminance(bg) > 0.45 ? '#0a0a0a' : '#ffffff',
          background: bg,
          padding: '0 0.26em',
          margin: '0 0.04em',
          borderRadius: '0.28em',
          boxDecorationBreak: 'clone',
          WebkitBoxDecorationBreak: 'clone',
        };
      }
      return { color, textShadow: soft };
    case 'chromatic':
      return { color, textShadow: `${px(-1.3)} 0 rgba(255,40,90,0.75), ${px(1.3)} 0 rgba(0,229,255,0.75), ${soft}` };
    default: {
      // Recipe effects: stamp looks (Gold Extrude, Neon Tube) and the metallic fills.
      const tp = TEXT_EFFECT_RECIPES[effect];
      if (tp) return recipeEffectCss(tp, accent, k, color);
      return { color, textShadow: soft };
    }
  }
}

/**
 * A recipe text effect (Gold Extrude, Neon Tube, the metallic fills). A plain word gets the recipe's gradient through
 * `gradientFill`, with the outline and depth as a drop-shadow chain. A word with its own colour keeps the colour and
 * wears the recipe's outline and shadows as text-stroke / text-shadow.
 */
function recipeEffectCss(tp: FrameTextPreset, accent: string, k: number, color: string | undefined): CSSProperties {
  const colorOf = (s: FrameShadow) => rgba(s.color === 'accent' ? accent : s.color, s.alpha ?? 1);
  if (!color && tp.fill) return gradientFill(tp, colorOf, k);
  const px = (v: number) => `${+(v * k).toFixed(2)}px`;
  return {
    color: color ?? tp.inkFallback.ink,
    WebkitTextStroke: tp.strokeWidth > 0 ? `${Math.max(1, +(tp.strokeWidth * k).toFixed(2))}px ${tp.strokeColor}` : undefined,
    paintOrder: 'stroke fill',
    textShadow: tp.shadows.map((s) => `${px(s.x)} ${px(s.y)} ${px(s.blur)} ${colorOf(s)}`).join(', ') || undefined,
  };
}

/**
 * Rich title runs → styled pieces (structured data — no HTML is ever injected). Highlight Word turns the
 * formatted words into pills, or the first word when nothing is formatted.
 */
export function titlePieces(runs: RichRun[], look: TitleLook): Piece[] {
  let list: (RichRun & { hl?: boolean })[] = runs;
  if (look.effect === 'highlightWord' || look.marker) {
    if (runs.some((r) => r.b || r.i || r.color)) list = runs.map((r) => ({ ...r, hl: !!(r.b || r.i || r.color) }));
    else {
      const m = /^(\s*)(\S+)([\s\S]*)$/.exec(runs.map((r) => r.text).join(''));
      if (m) list = [{ text: m[1] }, { text: m[2], hl: true }, { text: m[3] }].filter((r) => r.text);
    }
  }
  let bands = 0;
  return list.map((r) => {
    const base: CSSProperties = { fontWeight: r.b && !look.fixedWeight ? 700 : undefined, fontStyle: r.i ? 'italic' : undefined };
    const style = { ...base, ...effectCss(look, r.color, !!r.hl) };
    // A word colour that nearly disappears on the surface (yellow on a yellow sticker) keeps its colour but
    // gets a thin outline in the title colour, so it stays readable.
    if (r.color && look.surface && !r.hl && contrast(r.color, look.surface) < 1.8 && !style.WebkitTextStroke) {
      style.WebkitTextStroke = `${Math.max(1, +(1.4 * look.k).toFixed(2))}px ${look.ink ?? '#0a0a0a'}`;
      style.paintOrder = 'stroke fill';
    }
    // Frame recipe outline: only on plain fills (Clean, Chromatic, non-pill Highlight Word words); effects with their
    // own fill or stroke keep it, and the low-contrast outline above wins.
    const plainFill = look.effect === 'clean' || look.effect === 'chromatic' || (look.effect === 'highlightWord' && !r.hl);
    if (look.stroke && plainFill && !style.WebkitTextStroke) {
      style.WebkitTextStroke = look.stroke;
      style.paintOrder = 'stroke fill';
    }
    // Frame recipe gradient: only on Clean words (and non-pill Highlight Word words) that have no colour of their own.
    // Chromatic keeps its flat fill, because its red / cyan edges would show through a transparent one.
    if (look.fill && !r.color && !r.hl && (look.effect === 'clean' || look.effect === 'highlightWord')) {
      Object.assign(style, look.fill);
    }
    const marker = look.marker && r.hl ? (r.color ?? look.accent) : undefined;
    return { text: r.text, base, style, wrap: !!r.hl, marker, band: marker ? bands++ : undefined };
  });
}

/**
 * Kinetic Poster word on a hand-painted brush band (SVG, see BrushBand); the text stays upright on it.
 * `ghost` keeps the spacing without the band (text layer, overlay copies); `only` draws the band alone.
 */
function MarkerWord({ p, style, mode, children }: { p: Piece; style?: CSSProperties; mode?: 'ghost' | 'only'; children: ReactNode }) {
  return (
    <span style={{ ...style, position: 'relative', display: 'inline-block', zIndex: 0, padding: '0 0.24em', margin: '0 0.08em' }}>
      {mode !== 'ghost' && <BrushBand color={p.marker!} variant={p.band ?? 0} draw={p.draw} />}
      {mode === 'only' ? <span style={{ color: 'transparent', WebkitTextFillColor: 'transparent', textShadow: 'none' }}>{children}</span> : children}
    </span>
  );
}

function Pieces({ pieces, plain }: { pieces: Piece[]; plain?: boolean }) {
  return (
    <>
      {pieces.map((p, k) =>
        p.marker ? (
          <MarkerWord key={k} p={p} style={plain ? p.base : p.style} mode={plain ? 'ghost' : p.markerMode}>
            {p.text}
          </MarkerWord>
        ) : (
          <span key={k} style={plain ? p.base : p.style}>
            {p.text}
          </span>
        ),
      )}
    </>
  );
}

/** Splits pieces into words (a word may span several formatted pieces) and the spaces between them. */
function toWords(pieces: Piece[]): Word[] {
  const out: Word[] = [];
  let cur: Piece[] | null = null;
  for (const p of pieces) {
    for (const part of p.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        out.push({ pieces: [{ ...p, text: part }], space: true });
        cur = null;
      } else {
        if (!cur) {
          cur = [];
          out.push({ pieces: cur, space: false });
        }
        cur.push({ ...p, text: part });
      }
    }
  }
  return out;
}

const pieceSpans = (pieces: Piece[]) => <Pieces pieces={pieces} />;

/**
 * Characters of a piece, each animated by `char(ch, index)`. Effects that paint the glyphs (gradient fill,
 * glow) go on every character so they follow it; a Highlight Word pill stays on the wrapper.
 */
function charSpans(pieces: Piece[], char: (ch: string, style: CSSProperties | undefined, key: number) => ReactNode) {
  return pieces.map((p, pi) => {
    const chars = [...p.text].map((ch, ci) => char(ch, p.wrap ? undefined : p.style, ci));
    return p.marker ? (
      <MarkerWord key={pi} p={p} style={p.style} mode={p.markerMode}>
        {chars}
      </MarkerWord>
    ) : (
      <span key={pi} style={p.wrap ? p.style : undefined}>
        {chars}
      </span>
    );
  });
}

/**
 * One Word Reveal word: it rises from below its own line box through a mask. The mask is a clip-path that cuts only
 * the bottom edge (0.12 em under the line box, room for Ç Ş cedillas): above (İ Ğ Ü Ö dots / breve) and at the sides
 * it is open from the start (the word starts 150 % down, so dots above its caps stay under the edge), and on the last keyframe it lets go completely, so the resting word's stroke, shadows
 * and glow are never cut. The mask's own keyframes do it, with no completion callback to wait for.
 */
const REVEAL_MASK = 'inset(-120% -100% 0% -100%)';
const REVEAL_OPEN = 'inset(-120% -100% -400% -100%)';
function RevealWord({ delay, duration, children }: { delay: number; duration: number; children: ReactNode }) {
  return (
    <motion.span
      style={{ display: 'inline-block', verticalAlign: 'top', paddingBottom: '0.12em', marginBottom: '-0.12em' }}
      initial={{ clipPath: REVEAL_MASK }}
      animate={{ clipPath: [REVEAL_MASK, REVEAL_MASK, REVEAL_OPEN] }}
      transition={{ delay, duration, times: [0, 0.98, 1], ease: 'linear' }}
    >
      <motion.span style={{ display: 'inline-block' }} initial={{ y: '150%' }} animate={{ y: '0%' }} transition={{ delay, duration, ease: EASE }}>
        {children}
      </motion.span>
    </motion.span>
  );
}

/**
 * The title, appearing with a text animation. Formatting (bold / italic / colour per word) is kept: words and
 * characters are wrapped, never re-styled. `delay` / `sp` are seconds and the speed factor; `fs` is the font
 * size in px; `trackEm` the resting letter spacing.
 */
function AnimatedText({
  pieces,
  kind,
  delay,
  sp,
  k,
  fs,
  trackEm,
  origin,
}: {
  pieces: Piece[];
  kind: ChoiceTextAnimation;
  delay: number;
  sp: number;
  k: number;
  fs: number;
  trackEm: number;
  origin: string;
}) {
  if (kind === 'instant') return <Pieces pieces={pieces} />;

  if (kind === 'wordReveal' || kind === 'blurIn' || kind === 'pop') {
    const step = 0.05 * sp;
    let w = 0;
    return (
      <>
        {toWords(pieces).map((word, i) => {
          if (word.space) return <span key={i} style={word.pieces[0].wrap ? word.pieces[0].style : undefined}>{word.pieces[0].text}</span>;
          const d = delay + w++ * step;
          if (kind === 'wordReveal')
            return (
              <RevealWord key={i} delay={d} duration={0.55 * sp}>
                {pieceSpans(word.pieces)}
              </RevealWord>
            );
          if (kind === 'blurIn')
            return (
              <motion.span
                key={i}
                style={{ display: 'inline-block' }}
                initial={{ opacity: 0, filter: `blur(${Math.max(2, 8 * k)}px)`, y: 4 * k }}
                animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                transition={{ delay: d, duration: 0.6 * sp, ease: EASE }}
              >
                {pieceSpans(word.pieces)}
              </motion.span>
            );
          return (
            <motion.span
              key={i}
              style={{ display: 'inline-block', transformOrigin: '50% 70%' }}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: d, type: 'spring', duration: 0.5 * sp, bounce: 0.38 }}
            >
              {pieceSpans(word.pieces)}
            </motion.span>
          );
        })}
      </>
    );
  }

  if (kind === 'typewriter') {
    const step = 0.03 * sp;
    let c = 0;
    return (
      <>
        {charSpans(pieces, (ch, style, key) => (
          <motion.span key={key} style={style} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: delay + c++ * step, duration: 0.01 }}>
            {ch}
          </motion.span>
        ))}
      </>
    );
  }

  if (kind === 'wave') {
    // Letters ride in one after another, overshoot upwards and settle. Words never break inside.
    const step = 0.035 * sp;
    let c = 0;
    return (
      <>
        {toWords(pieces).map((word, i) =>
          word.space ? (
            <span key={i} style={word.pieces[0].wrap ? word.pieces[0].style : undefined}>
              {word.pieces[0].text}
            </span>
          ) : (
            <span key={i} style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>
              {charSpans(word.pieces, (ch, style, key) => (
                <motion.span
                  key={key}
                  style={{ ...style, display: 'inline-block' }}
                  initial={{ opacity: 0, y: 0.7 * fs }}
                  animate={{ opacity: [0, 1, 1], y: [0.7 * fs, -0.22 * fs, 0] }}
                  transition={{ delay: delay + c++ * step, duration: 0.6 * sp, times: [0, 0.55, 1], ease: 'easeOut' }}
                >
                  {ch}
                </motion.span>
              ))}
            </span>
          ),
        )}
      </>
    );
  }

  if (kind === 'slam')
    // Big and blurred, then it hits the frame and settles with a small recoil.
    return (
      <motion.span
        style={{ display: 'block', transformOrigin: origin }}
        initial={{ opacity: 0, scale: 1.7, filter: `blur(${Math.max(3, 10 * k)}px)` }}
        animate={{ opacity: [0, 1, 1], scale: [1.7, 0.95, 1], filter: [`blur(${Math.max(3, 10 * k)}px)`, 'blur(0px)', 'blur(0px)'] }}
        transition={{ delay, duration: 0.45 * sp, times: [0, 0.62, 1], ease: ['easeIn', 'easeOut'] }}
      >
        <Pieces pieces={pieces} />
      </motion.span>
    );

  if (kind === 'tracking')
    // Letters gather from wide spacing to the resting tracking.
    return (
      <motion.span
        style={{ display: 'block' }}
        initial={{ opacity: 0, letterSpacing: '0.35em', filter: `blur(${Math.max(1, 3 * k)}px)` }}
        animate={{ opacity: 1, letterSpacing: `${trackEm}em`, filter: 'blur(0px)' }}
        transition={{ delay, duration: 0.9 * sp, ease: EASE }}
      >
        <Pieces pieces={pieces} />
      </motion.span>
    );

  if (kind === 'glitch') {
    // 250 ms of RGB split (red / cyan copies) and micro jitter, then the clean title.
    const d = 0.25 * sp;
    return (
      <span style={{ display: 'block', position: 'relative' }}>
        <motion.span
          style={{ display: 'block' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 1, 1, 1, 1], x: [0, -3 * k, 3 * k, -2 * k, 1 * k, 0], y: [0, 1 * k, -1 * k, 0.5 * k, -0.5 * k, 0] }}
          transition={{ delay, duration: d, ease: 'linear' }}
        >
          <Pieces pieces={pieces} />
        </motion.span>
        {(
          [
            ['#ff2a55', -1],
            ['#00e5ff', 1],
          ] as const
        ).map(([c, dir]) => (
          <motion.span
            key={c}
            aria-hidden
            data-testid="choice-glitch"
            style={{ position: 'absolute', inset: 0, color: c, mixBlendMode: 'screen', pointerEvents: 'none' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.9, 0.8, 0.6, 0], x: [0, dir * 4 * k, -dir * 3 * k, dir * 2 * k, 0], y: [0, -dir * k, dir * k, 0, 0] }}
            transition={{ delay, duration: d, ease: 'linear' }}
          >
            <Pieces pieces={pieces} plain />
          </motion.span>
        ))}
      </span>
    );
  }

  if (kind === 'neonFlicker')
    // Like an old neon sign: two flickers, then fully lit.
    return (
      <motion.span
        style={{ display: 'block' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.85, 0.1, 0.9, 0.2, 1, 1] }}
        transition={{ delay, duration: 1.1 * sp, times: [0, 0.12, 0.2, 0.34, 0.42, 0.52, 1], ease: 'linear' }}
      >
        <Pieces pieces={pieces} />
      </motion.span>
    );

  if (kind === 'slideMask')
    return (
      <motion.span
        style={{ display: 'block' }}
        initial={{ clipPath: 'inset(-20% 100% -20% 0%)', x: -6 * k }}
        animate={{ clipPath: 'inset(-20% 0% -20% 0%)', x: 0 }}
        transition={{ delay, duration: 0.7 * sp, ease: EASE }}
      >
        <Pieces pieces={pieces} />
      </motion.span>
    );

  if (kind === 'shimmer')
    return (
      <motion.span
        style={{ display: 'block', position: 'relative' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay, duration: 0.45 * sp, ease: 'easeOut' }}
      >
        <Pieces pieces={pieces} />
        {/* A light band sweeps across the glyphs only (a masked white copy), so word colours stay intact. */}
        <motion.span
          aria-hidden
          data-testid="choice-shimmer"
          style={{
            position: 'absolute',
            inset: 0,
            color: '#ffffff',
            pointerEvents: 'none',
            maskImage: 'linear-gradient(100deg, transparent 40%, #000 50%, transparent 60%)',
            maskSize: '250% 100%',
            maskRepeat: 'no-repeat',
          }}
          initial={{ maskPosition: '120% 0%', opacity: 0.85 }}
          animate={{ maskPosition: '-20% 0%' }}
          transition={{ delay: delay + 0.35 * sp, duration: 1.1 * sp, ease: 'easeInOut', repeat: Infinity, repeatDelay: 2.4 }}
        >
          <Pieces pieces={pieces} plain />
        </motion.span>
      </motion.span>
    );

  // fade / slideUp
  return (
    <motion.span
      style={{ display: 'block' }}
      initial={{ opacity: 0, y: kind === 'slideUp' ? 10 * k : 0 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: (kind === 'slideUp' ? 0.5 : 0.45) * sp, ease: EASE }}
    >
      <Pieces pieces={pieces} />
    </motion.span>
  );
}

/** The subtitle follows the title with a calmer block version of the same animation. */
function AnimatedLine({ children, kind, delay, sp, k }: { children: ReactNode; kind: ChoiceTextAnimation; delay: number; sp: number; k: number }) {
  if (kind === 'instant') return <>{children}</>;
  const blur = kind === 'blurIn' || kind === 'slam' || kind === 'tracking';
  const rise = kind === 'slideUp' || kind === 'wordReveal' || kind === 'slideMask' || kind === 'wave';
  return (
    <motion.span
      style={{ display: 'block' }}
      initial={{ opacity: 0, y: rise ? 6 * k : 0, filter: blur ? `blur(${Math.max(2, 6 * k)}px)` : 'blur(0px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ delay, duration: 0.5 * sp, ease: EASE }}
    >
      {children}
    </motion.span>
  );
}

const textCss = (t: ChoiceTextStyle, k: number): CSSProperties => ({
  fontSize: t.size * k,
  fontWeight: t.weight,
  color: t.color,
  textAlign: t.align,
  lineHeight: 1.25,
  overflowWrap: 'anywhere',
  whiteSpace: 'normal',
  margin: 0,
});

/** Title typography of a design (typeface, size, tracking, capitals). */
export function titleCss(design: ChoiceDesign, k: number): CSSProperties {
  const font = FONT_META[design.font];
  return {
    ...textCss(design.title, k),
    fontSize: design.title.size * k * font.scale,
    fontFamily: font.family,
    fontWeight: font.fixedWeight ?? design.title.weight,
    fontSynthesis: font.fixedWeight ? 'none' : undefined,
    letterSpacing: `${TRACKING_EM[design.tracking]}em`,
    textTransform: design.uppercase ? 'uppercase' : undefined,
    lineHeight: design.font === 'bebas' ? 1.05 : 1.25,
  };
}

/** Static sample of a text effect for the panel's picker cards (same code as the real title). */
export function EffectSample({ design, effect, size = 20 }: { design: ChoiceDesign; effect: ChoiceTextEffect; size?: number }) {
  const look: TitleLook = { effect, accent: design.accent, k: size / 20, fixedWeight: FONT_META[design.font].fixedWeight };
  const css = titleCss({ ...design, title: { ...design.title, size, color: '#ffffff', align: 'center' } }, 1);
  return (
    <span style={{ ...css, display: 'block', whiteSpace: 'nowrap', overflowWrap: 'normal' }}>
      <Pieces pieces={titlePieces([{ text: 'Go ' }, { text: 'now', b: true }], look)} />
    </span>
  );
}

/** Target clip preview for Image Cards; a readable text card when it is missing or fails to load. */
function CardImage({ src, radius, side }: { src?: string; radius: number; side: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
      data-testid="choice-image"
      className={`block aspect-video object-cover ${side ? 'w-[38%] shrink-0' : 'w-full'}`}
      style={{ borderRadius: radius }}
    />
  );
}

/** Rough time until the title has appeared, so the subtitle starts after it. */
function titleTime(kind: ChoiceTextAnimation, text: string, sp: number) {
  const chars = [...text].length;
  const words = text.split(/\s+/).filter(Boolean).length;
  switch (kind) {
    case 'typewriter':
      return chars * 0.03 * sp;
    case 'wave':
      return (chars * 0.035 + 0.3) * sp;
    case 'wordReveal':
    case 'blurIn':
    case 'pop':
      return (words * 0.05 + 0.1) * sp;
    case 'slam':
      return 0.3 * sp;
    case 'tracking':
      return 0.5 * sp;
    case 'neonFlicker':
      return 0.55 * sp;
    case 'glitch':
      return 0.25 * sp;
    default:
      return 0.15 * sp;
  }
}

/**
 * Eased scrim from the bottom edge: eleven stops along an inverted smoothstep, so the darkening is deep under the
 * buttons and dissolves into the picture with no visible band edge (a 2–3 stop gradient shows one on dark footage).
 */
function scrimGradient(strength: number) {
  const stops: string[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const a = strength * (1 - t * t * (3 - 2 * t));
    stops.push(`rgba(3, 4, 8, ${+a.toFixed(3)}) ${t * 100}%`);
  }
  return `linear-gradient(to top, ${stops.join(', ')})`;
}

/** Mixes #rrggbb towards another #rrggbb by t (0–1). */
function mix(hex: string, to: string, t: number) {
  const a = parseInt(safeColor(hex, '#000000').slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** One bright pass of light across the title glyphs (a masked, glowing white copy), then gone. */
function GlyphSweep({ pieces, delay, repeatDelay }: { pieces: Piece[]; delay: number; repeatDelay: number }) {
  return (
    <motion.span
      aria-hidden
      data-testid="choice-sweep"
      className="pointer-events-none absolute inset-0 block"
      style={{
        color: '#ffffff',
        textShadow: '0 0 0.25em rgba(255,255,255,0.9), 0 0 0.6em rgba(255,255,255,0.5)',
        maskImage: 'linear-gradient(105deg, transparent 42%, #000 50%, transparent 58%)',
        WebkitMaskImage: 'linear-gradient(105deg, transparent 42%, #000 50%, transparent 58%)',
        maskSize: '260% 100%',
        WebkitMaskSize: '260% 100%',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
      }}
      initial={{ maskPosition: '120% 0%' }}
      animate={{ maskPosition: '-20% 0%' }}
      transition={{ delay, duration: 0.7, ease: EASE, repeat: repeatDelay ? Infinity : 0, repeatDelay }}
    >
      <Pieces pieces={pieces} plain />
    </motion.span>
  );
}

/**
 * Static film grain: grayscale fractal noise as an inline SVG tile (no file, no request). Drawn at 3 % opacity, so it
 * only takes the digital flatness off dark glass and frameless text without touching legibility.
 */
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)}")`;
const GRAIN_OPACITY = 0.03;

/**
 * Text inside an image frame: centred, and a title / subtitle colour that would not read on the frame's inside
 * (dark Sticker Tag ink on the black badge) takes the frame's own ink. Nothing is stored — it is only how it draws.
 */
function framedDesign(d: ChoiceDesign, f: Pick<FrameMeta, 'surface' | 'textPreset'>): ChoiceDesign {
  const { fit, inkFallback } = f.textPreset;
  const pick = (c: string, ink: string) => (contrast(c, f.surface) < inkFallback.minContrast ? ink : c);
  return {
    ...d,
    title: { ...d.title, size: d.title.size * fit, align: 'center', color: pick(d.title.color, inkFallback.ink) },
    subtitle: { ...d.subtitle, align: 'center', color: pick(d.subtitle.color, inkFallback.inkSoft) },
  };
}

/** Average advance of one character, em, per face (for auto-shrink without measuring the DOM). */
const CHAR_EM: Record<ChoiceFont, number> = { inter: 0.56, montserrat: 0.62, bebas: 0.4, playfair: 0.54, syne: 0.62, mono: 0.6 };

/** Frame recipe pieces of the title look: layered shadows and the outline (px × k). */
function frameLook(tp: FrameTextPreset, accent: string, k: number): Pick<TitleLook, 'shadow' | 'stroke' | 'fill'> {
  const px = (v: number) => `${+(v * k).toFixed(2)}px`;
  const colorOf = (s: FrameShadow) => rgba(s.color === 'accent' ? accent : s.color, s.alpha ?? 1);
  return {
    shadow: tp.shadows.length ? tp.shadows.map((s) => `${px(s.x)} ${px(s.y)} ${px(s.blur)} ${colorOf(s)}`).join(', ') : 'none',
    stroke: tp.strokeWidth > 0 ? `${Math.max(1, +(tp.strokeWidth * k).toFixed(2))}px ${tp.strokeColor}` : undefined,
    fill: tp.fill ? gradientFill(tp, colorOf, k) : undefined,
  };
}

/**
 * A recipe's gradient fill (`background-clip: text`). The fill is transparent, so a text-shadow would show through
 * the letters and a `-webkit-text-stroke` would paint over the gradient's edge and thin the letters. Both become a
 * `filter: drop-shadow()` chain on the filled glyphs instead:
 * - the outline is four hard 1-direction shadows (a square dilation by half the stroke width, the part of a
 *   `paint-order: stroke fill` stroke that shows outside the letters);
 * - each drop-shadow shadows everything before it, so consecutive hard layers are written as steps from the previous
 *   one (a 1 / 2 / 3 px extrusion stays 3 px deep), and soft layers (glow, drop) shadow the whole stack.
 */
function gradientFill(tp: FrameTextPreset, colorOf: (s: FrameShadow) => string, k: number): CSSProperties {
  const px = (v: number) => `${+(v * k).toFixed(2)}px`;
  const stops = tp.fill!.stops.map((c) => safeColor(c, '#ffffff'));
  const chain: string[] = [];
  if (tp.strokeWidth > 0) {
    const w = `${Math.max(0.75, +((tp.strokeWidth / 2) * k).toFixed(2))}px`;
    for (const [x, y] of [[w, '0'], [`-${w}`, '0'], ['0', w], ['0', `-${w}`]]) chain.push(`drop-shadow(${x} ${y} 0 ${tp.strokeColor})`);
  }
  let hx = 0;
  let hy = 0;
  for (const s of tp.shadows) {
    if (s.blur === 0) {
      chain.push(`drop-shadow(${px(s.x - hx)} ${px(s.y - hy)} 0 ${colorOf(s)})`);
      hx = s.x;
      hy = s.y;
    } else chain.push(`drop-shadow(${px(s.x)} ${px(s.y)} ${px(s.blur)} ${colorOf(s)})`);
  }
  return {
    color: stops[Math.floor(stops.length / 2)],
    backgroundImage: `linear-gradient(180deg, ${stops.join(', ')})`,
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    WebkitTextStroke: undefined,
    paintOrder: undefined,
    textShadow: 'none',
    filter: chain.length ? chain.join(' ') : undefined,
    // Each wrapped line of a word gets the whole top → bottom gradient.
    boxDecorationBreak: 'clone',
    WebkitBoxDecorationBreak: 'clone',
  };
}

/**
 * Frame recipe title CSS: the slant, and auto-shrink — the size falls (to minScale) as the text would need more than
 * maxLines across the text area. Uses container-query width (`cqi`), so the text area must be `container-type:
 * inline-size` (the frame button / the live stamp's text box).
 */
function frameTitleCss(tp: FrameTextPreset, d: ChoiceDesign, size: number, text: string): CSSProperties {
  const perChar = CHAR_EM[d.font] * (d.uppercase && d.font !== 'bebas' ? 1.14 : 1) + TRACKING_EM[d.tracking];
  const chars = Math.max(1, text.trim().length);
  // Word wrapping never fills lines completely: aim at ~86 % of each line.
  const cqi = (100 * tp.autoShrink.maxLines * 0.86) / (chars * perChar);
  return {
    fontSize: `clamp(${+(size * tp.autoShrink.minScale).toFixed(2)}px, ${+cqi.toFixed(3)}cqi, ${+size.toFixed(2)}px)`,
    transform: tp.skewDeg ? `skewX(${-tp.skewDeg}deg)` : undefined,
  };
}

/** With a frame the picture is the surface: no CSS box, band, brackets or badges — just the frame and the text. */
const framedTraits = (t: PresetTraits): PresetTraits => ({
  ...t,
  bare: true,
  blur: 0,
  highlight: false,
  marker: false,
  hud: false,
  tilt: false,
  smoke: false,
  bars: false,
  corners: false,
  underline: false,
  rail: false,
  badge: false,
  pulse: false,
  grid: false,
  duo: false,
  mediaBg: false,
  image: false,
  arrow: false,
  numbers: false,
  header: undefined,
  pad: undefined,
  textShadow: [2, 8, 0.55],
});

const contrastOn = (bg: string) => (luminance(bg) > 0.45 ? '#0a0a0a' : '#ffffff');

/**
 * The choice buttons of a scene, drawn inside the video frame (width × height px) with a choice design.
 * Shared by the Choice Design panel (onChoose selects a choice to edit; `still` draws the style thumbnails) and
 * Preview (onChoose follows it; `onTimeout` runs when the decision timer ends), so both show exactly the same
 * thing. A new `playKey` replays the entrance, text animations and the timer.
 */
/** Own hover / click effect of a drawn button: driven by the button's rest / hover / tap variants. */
function ButtonEffectLayer({ effect, color, k }: { effect: 'sparkle' | 'glow'; color: string; k: number }) {
  if (effect === 'glow') {
    return (
      <motion.span
        aria-hidden
        data-testid="choice-effect-glow"
        className="pointer-events-none absolute inset-0"
        style={{ borderRadius: 'inherit', boxShadow: `inset 0 0 ${18 * k}px ${color}, inset 0 0 0 ${Math.max(1, k)}px ${color}` }}
        variants={{
          rest: { opacity: 0, transition: { duration: 0.3 } },
          hover: { opacity: [0.45, 1, 0.45], transition: { duration: 1.4, ease: 'easeInOut', repeat: Infinity } },
          tap: { opacity: 1, transition: { duration: 0.08 } },
        }}
      />
    );
  }
  return (
    <>
      {/* Sparkle flash: a bright band sweeps across on hover; a click flashes the whole button. */}
      <motion.span
        aria-hidden
        data-testid="choice-effect-sparkle"
        className="pointer-events-none absolute inset-y-0 left-0 w-1/2"
        style={{ background: `linear-gradient(105deg, transparent, rgba(255,255,255,0.55) 45%, ${color} 50%, rgba(255,255,255,0.55) 55%, transparent)`, mixBlendMode: 'screen' }}
        variants={{
          rest: { x: '-120%', opacity: 0, transition: { duration: 0 } },
          hover: { x: '260%', opacity: [0, 1, 1, 0], transition: { duration: 0.7, ease: 'easeOut' } },
        }}
      />
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-white"
        style={{ borderRadius: 'inherit', mixBlendMode: 'screen' }}
        variants={{ rest: { opacity: 0 }, hover: { opacity: 0 }, tap: { opacity: [0.55, 0], transition: { duration: 0.35 } } }}
      />
    </>
  );
}

export function ChoiceButtons({
  choices,
  clips,
  design: designProp,
  width,
  height,
  onChoose,
  onTimeout,
  selectedId,
  playKey,
  still,
  sounds,
}: {
  choices: Choice[];
  clips: Clip[];
  design: ChoiceDesign;
  width: number;
  height: number;
  onChoose: (choice: Choice) => void;
  onTimeout?: () => void;
  selectedId?: string | null;
  playKey?: string | number;
  still?: boolean;
  /** Interface sounds (Preview): a tick on hover, a whoosh + confirm on choose, when the viewer has them on. */
  sounds?: boolean;
}) {
  const reducedPref = useReducedMotionLive();
  const reduced = reducedPref || !!still;
  // Image frame (public/styles/): while usable it replaces the CSS surface; on a failed load the CSS look returns.
  const frameName = PRESET_TRAITS[designProp.preset].frame;
  const frameUsable = useFrameUsable(frameName ? FRAMES[frameName].file : undefined);
  const frame = frameName && frameUsable ? FRAMES[frameName] : undefined;
  const stampUsable = useFramesUsable(choices.map((c) => (c.stamp && isStamp(c.stamp) ? STAMPS[c.stamp].file : undefined)));
  const design = frame ? framedDesign(designProp, frame) : designProp;
  const traits = frame ? framedTraits(PRESET_TRAITS[design.preset]) : PRESET_TRAITS[design.preset];
  // Size (the stage's corner handles) scales every button length; the scrim and margins follow the frame.
  const k = Math.max(0.2, height / DESIGN_REF_HEIGHT) * (design.scale ?? 1);
  const n = Math.max(1, choices.length);
  // Free placement (dragged on the stage): the kicker, buttons and timer move together; the scrim stays put.
  const shift: CSSProperties = design.offsetX || design.offsetY ? { translate: `${(design.offsetX ?? 0) * width}px ${(design.offsetY ?? 0) * height}px` } : {};
  // Every style but the original Classic look gets roomier buttons (~20 % more padding, width and air).
  const roomy = design.preset !== 'classic';
  const s = roomy ? 1.2 : 1;
  const gap = (traits.underline ? 20 : traits.bare ? 16 : 12) * k * (roomy ? 1.25 : 1) * (design.spacing ?? 1);
  const minW = (traits.image || traits.mediaBg ? 220 : 180) * k * s;
  // Side by side only when the frame is landscape and wide enough for every button.
  const stacked = design.layout === 'column' || height > width || width * 0.92 < n * minW + (n - 1) * gap;
  const animation = reduced ? 'instant' : design.animation;
  const textAnimation: ChoiceTextAnimation = reduced ? 'instant' : design.textAnimation;
  const sp = SPEED_FACTOR[design.animationSpeed] ?? 1;
  const stagger = reduced ? 0 : design.stagger;
  // Image Cards: picture on top side by side; a compact horizontal card (picture left) when stacked.
  const cardRow = traits.image && stacked;
  const surface = !traits.bare;
  // Film grain goes on dark glass (frost, paper and stickers stay clean).
  const darkGlass = roomy && surface && traits.fill === 'glass' && luminance(design.background) < 0.2;
  const blur =
    traits.blur > 0
      ? `blur(${Math.max(4, traits.blur * k)}px)${traits.saturate !== 1 ? ` saturate(${Math.round(traits.saturate * 100)}%)` : ''}`
      : undefined;
  // Cinema Glass / Obsidian Glass turn gold (thin amber frame + amber glow) with the Cinema Gold text effect.
  const gold = traits.glow === 'auto' && design.textEffect === 'cinemaGold';
  const borderColor = gold && design.border.toLowerCase() === '#ffffff' ? 'rgba(245, 158, 11, 0.45)' : rgba(design.border, design.borderOpacity);
  const [focusId, setFocusId] = useState<string | null>(null);
  const timer = design.timerSeconds;

  // Decision timer: Preview follows the first choice when it runs out (the panel only shows the bar).
  const timeoutRef = useRef(onTimeout);
  useEffect(() => {
    timeoutRef.current = onTimeout;
  });
  useEffect(() => {
    if (!timer || !onTimeout || still) return;
    const id = window.setTimeout(() => timeoutRef.current?.(), timer * 1000);
    return () => window.clearTimeout(id);
  }, [timer, playKey, still, !!onTimeout]); // eslint-disable-line react-hooks/exhaustive-deps

  const title = titleCss(design, k);
  const look: TitleLook = { effect: design.textEffect, accent: design.accent, k, fixedWeight: FONT_META[design.font].fixedWeight,
    marker: traits.marker,
    surface: surface && design.opacity >= 0.6 ? design.background : undefined,
    ink: design.title.color,
    shadow: traits.textShadow
      ? `0 ${traits.textShadow[0] * k}px ${traits.textShadow[1] * k}px rgba(0,0,0,${traits.textShadow[2]})`
      : // Dark text on a light surface (frost, paper, sticker) stays crisp: a dark halo would smudge it.
        roomy && surface && (traits.fill === 'frost' || (design.opacity >= 0.6 && luminance(design.background) > 0.5))
        ? 'none'
        : undefined,
    // Image frame: its typography recipe (layered shadows, outline) — see the choice-frame-style skill.
    ...(frame ? { ...frameLook(frame.textPreset, design.accent, k), surface: frame.surface } : {}),
  };
  // Capitals follow the viewer's language (Turkish i → İ).
  const lang = design.uppercase && typeof navigator !== 'undefined' ? navigator.language : undefined;
  const enter: Transition = { duration: (roomy ? 0.55 : 0.45) * sp, ease: EASE };
  const bottom = design.position === 'bottom';
  const portrait = height > width;
  // Bottom scrim: the lower 35 % of the frame (more when the buttons stack, the whole frame when centred).
  // The polished styles reach higher with an eased fade; frameless text gets the deepest floor, opaque cards the lightest.
  const scrimHeight = !bottom ? '100%' : roomy ? (stacked ? '64%' : '48%') : stacked ? '55%' : '35%';
  const scrimStrength = traits.bare ? 0.9 : traits.fill === 'glass' ? 0.8 : 0.64;
  const scrim = roomy
    ? scrimGradient(bottom ? scrimStrength : scrimStrength * 0.8)
    : 'linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.42) 45%, rgba(0,0,0,0) 100%)';
  // The scrim settles first, then the choices rise into the darkened area.
  const lead = animation !== 'instant' && roomy && design.bottomScrim ? 0.1 * sp : 0;
  // Title-safe margins in px of the frame: 9:16 keeps clear of phone UI at the bottom and the edges.
  const layerPad = roomy
    ? portrait
      ? `${height * 0.05}px ${width * 0.06}px ${bottom ? height * 0.085 : height * 0.05}px`
      : `${height * 0.06}px ${width * 0.045}px ${bottom ? height * 0.1 : height * 0.06}px`
    : `4% 4% ${bottom ? 7 : 4}%`;
  const listMax = stacked
    ? Math.min(width * (roomy && portrait ? 0.88 : 0.92), (traits.image || traits.mediaBg ? 420 : 460) * k * (roomy ? 1.13 : 1))
    : width * (roomy ? 0.91 : 0.94);
  // Widest a button gets side by side; the timer bar spans the button group, not the whole frame.
  const rowBtnMax = (frame ? 360 : traits.mediaBg ? 320 : traits.image ? 300 : 340) * k * s;
  const timerMax = stacked ? listMax : Math.min(listMax, n * rowBtnMax + (n - 1) * gap);

  // Hover / press states (the arrow, line, sheen and fill follow the button's state as variants).
  const lift = traits.tilt ? 1.04 : traits.underline ? 1 : traits.bare ? 1.02 : 1.015;
  // Shadows are part of the hover state (glow, sticker shadow), so rest and hover always list the same layers.
  const glowRest = '0 0 0 0 rgba(0,0,0,0)';
  const glowHover =
    traits.glow === 'white'
      ? `0 0 ${28 * k}px rgba(255,255,255,0.35)`
      : traits.glow === 'auto'
        ? gold
          ? `0 0 ${24 * k}px rgba(245,158,11,0.22)`
          : `0 0 ${24 * k}px rgba(255,255,255,0.12)`
        : glowRest;
  const buttonStates = (shadowRest: string, shadowHover: string): Variants => ({
    rest: {
      y: 0,
      scale: 1,
      boxShadow: shadowRest,
      ...(traits.tilt ? { rotate: -1.5 } : {}),
      ...(traits.fillHover ? { color: design.title.color } : {}),
      // Settling back is a touch slower than lifting, so leaving a button never snaps.
      ...(roomy ? { transition: { duration: 0.32, ease: EASE } } : {}),
    },
    hover: {
      ...(reduced ? {} : { y: -2 * k, scale: lift, ...(traits.tilt ? { rotate: 0 } : {}) }),
      boxShadow: shadowHover,
      ...(traits.fillHover ? { color: '#09090b' } : {}),
      transition: { duration: roomy ? 0.24 : 0.2, ease: EASE },
    },
    tap: reduced ? {} : { scale: 0.98, transition: { duration: 0.1 } },
  });
  // Scale pop (own effect): a springy grow on hover and a firm squeeze on click.
  const popStates = (v: Variants): Variants => ({
    ...v,
    hover: { ...(v.hover as object), scale: 1.06, transition: { type: 'spring', stiffness: 420, damping: 14 } },
    tap: { scale: 0.92, transition: { duration: 0.08 } },
  });
  // Stamp buttons: lift and grow a little more than drawn buttons (the image brightens itself, see FrameLayer).
  const stampStates = (selected: boolean): Variants => ({
    rest: { y: 0, scale: 1, boxShadow: selected ? '0 0 0 2px #3B82F6' : '0 0 0 0 rgba(0,0,0,0)', transition: { duration: 0.32, ease: EASE } },
    hover: { ...(reduced ? {} : { y: -2 * k, scale: 1.04 }), boxShadow: selected ? '0 0 0 2px #3B82F6' : '0 0 0 0 rgba(0,0,0,0)', transition: { duration: 0.24, ease: EASE } },
    tap: reduced ? {} : { scale: 0.97, transition: { duration: 0.1 } },
  });
  const arrowStates: Variants = {
    rest: { x: 0, opacity: 0.8, transition: { duration: 0.3, ease: EASE } },
    hover: { x: 4 * k, opacity: 1, transition: { duration: 0.24, ease: EASE } },
  };
  const sheenStates: Variants = {
    rest: { opacity: 0, transition: { duration: 0.3, ease: EASE } },
    hover: { opacity: 1, transition: { duration: 0.22, ease: EASE } },
  };
  /**
   * Layered depth under a surface — contact, key and ambient shadows — that deepens and spreads when the button
   * lifts. Rest and hover always return the same number of layers so framer-motion can interpolate them.
   */
  const depth = (hover: boolean): string[] => {
    if (!surface || traits.tilt) return [];
    if (!roomy) return [blur ? '0 12px 32px rgba(0,0,0,0.32)' : '0 6px 18px rgba(0,0,0,0.25)'];
    const h = hover ? 1 : 0;
    const px = (v: number) => `${+(v * k).toFixed(2)}px`;
    // An empty frame (Ghost Frame) only gets a faint halo: heavy shadows would ring its transparent inside.
    if (design.opacity < 0.15 && traits.fill !== 'frost') return [`0 ${px(4 + 2 * h)} ${px(14 + 6 * h)} rgba(0,0,0,${0.2 + 0.06 * h})`, glowRest, glowRest];
    if (traits.fill === 'frost')
      return [
        `0 ${px(1)} ${px(2)} rgba(15,23,42,0.12)`,
        `0 ${px(8 + 4 * h)} ${px(22 + 8 * h)} rgba(15,23,42,${0.16 + 0.04 * h})`,
        `0 ${px(24 + 8 * h)} ${px(56 + 16 * h)} rgba(0,0,0,${0.24 + 0.06 * h})`,
      ];
    return [
      `0 ${px(1)} ${px(1.5)} rgba(0,0,0,0.35)`,
      `0 ${px(6 + 3 * h)} ${px(16 + 8 * h)} rgba(0,0,0,${0.28 + 0.06 * h})`,
      `0 ${px(20 + 8 * h)} ${px(48 + 16 * h)} rgba(0,0,0,${(traits.fill === 'glass' ? 0.36 : 0.26) + 0.08 * h})`,
    ];
  };
  // Inner light: 1 px top highlight on glass and frost, plus a dark lower edge so the slab reads as thick.
  const insets: string[] = !surface
    ? []
    : traits.fill === 'frost'
      ? ['inset 0 1px 0 #ffffff', ...(roomy ? ['inset 0 -1px 0 rgba(15,23,42,0.08)'] : [])]
      : traits.highlight
        ? [`inset 0 1px 0 rgba(255,255,255,${roomy ? 0.16 : 0.12})`, ...(roomy ? ['inset 0 -1px 0 rgba(0,0,0,0.35)'] : [])]
        : [];
  const lineStates = (on: boolean): Variants => ({
    rest: { scaleX: on ? 1 : 0, transition: { duration: 0.3, ease: EASE } },
    hover: { scaleX: 1, transition: { duration: 0.35, ease: EASE } },
  });

  const padding = (): string | number => {
    const u = k * s;
    if (traits.image) return 8 * u;
    if (traits.duo) return 0;
    if (traits.underline) return `${12 * u}px ${2 * k}px ${14 * u}px`;
    if (traits.pad) return `${traits.pad[0] * k}px ${traits.pad[1] * k}px`;
    if (traits.mediaBg) return `${16 * u}px ${18 * u}px`;
    const left = traits.rail ? 23 : traits.badge ? 10 : traits.pulse ? 16 : 20;
    return `${14 * u}px ${(traits.badge ? 14 : 20) * u}px ${14 * u}px ${left * u}px`;
  };
  const surfaceBg = (): string => {
    if (!surface) return 'transparent';
    let fill = rgba(design.background, design.opacity);
    if (traits.fill === 'frost') fill = 'linear-gradient(180deg, rgba(255,255,255,0.86), rgba(240,244,248,0.72))';
    else if (traits.fill === 'glass' && design.opacity > 0) {
      // Glass: a vertical gradient — a touch of light at the top, deeper at the bottom.
      fill = `linear-gradient(180deg, ${rgba(mix(design.background, '#ffffff', 0.06), design.opacity * 0.92)}, ${rgba(mix(design.background, '#000000', 0.35), Math.min(1, design.opacity * 1.08))})`;
      // Specular sheen across the upper part of the slab (polished styles), the way light catches real glass.
      if (roomy) fill = `linear-gradient(180deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0.02) 38%, rgba(255,255,255,0) 60%), ${fill}`;
    }
    if (!traits.grid) return fill;
    const line = rgba(design.accent, 0.12);
    return `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px), ${fill}`;
  };
  const corner = (pos: CSSProperties, sides: string): CSSProperties => {
    const b = `${Math.max(1, design.borderWidth * k)}px solid ${rgba(design.border, design.borderOpacity)}`;
    return { position: 'absolute', width: 10 * k, height: 10 * k, ...pos, ...Object.fromEntries(sides.split(' ').map((s) => [`border${s}`, b])) };
  };

  return (
    <motion.div
      key={playKey}
      data-testid="choice-layer"
      data-layout={stacked ? 'column' : 'row'}
      data-position={design.position}
      data-animation={animation}
      data-text-animation={textAnimation}
      data-speed={design.animationSpeed}
      data-scrim={design.bottomScrim ? '1' : ''}
      data-preset={design.preset}
      data-font={design.font}
      data-effect={design.textEffect}
      data-timer={timer || ''}
      data-dimming={design.focusDimming ? '1' : ''}
      className="pointer-events-none absolute inset-0 z-[4] flex flex-col items-center"
      style={{
        justifyContent: bottom ? 'flex-end' : 'center',
        padding: layerPad,
        gap: (roomy ? 16 : 14) * k,
      }}
      initial={animation === 'instant' ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: animation === 'instant' ? 0 : 0.3 * sp }}
    >
      {design.bottomScrim && (
        <motion.span
          aria-hidden
          data-testid="choice-scrim"
          className="pointer-events-none absolute inset-x-0 bottom-0"
          style={{ height: scrimHeight, background: scrim }}
          initial={animation === 'instant' || !roomy ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.7 * sp, ease: EASE }}
        />
      )}
      {roomy && traits.bare && (
        // Frameless styles: grain over the lower frame, fading out upwards so it has no edge.
        <span
          aria-hidden
          data-testid="choice-grain"
          className="pointer-events-none absolute inset-x-0 bottom-0"
          style={{
            height: scrimHeight,
            backgroundImage: GRAIN,
            opacity: GRAIN_OPACITY,
            maskImage: 'linear-gradient(to top, #000 35%, transparent)',
            WebkitMaskImage: 'linear-gradient(to top, #000 35%, transparent)',
          }}
        />
      )}
      {traits.prompt && (
        <p className="relative font-medium uppercase text-white/60" style={{ fontSize: 12 * k, letterSpacing: '0.16em', margin: 0, ...shift }}>
          Choose what happens next
        </p>
      )}
      {design.kicker.trim() && (
        <p
          data-testid="choice-kicker"
          lang={typeof navigator !== 'undefined' ? navigator.language : undefined}
          className="relative uppercase"
          style={{
            fontSize: 11 * k,
            fontWeight: 600,
            letterSpacing: '0.22em',
            color: 'rgba(255,255,255,0.72)',
            textShadow: `0 ${k}px ${6 * k}px rgba(0,0,0,0.6)`,
            margin: 0,
            maxWidth: listMax,
            textAlign: 'center',
            ...shift,
          }}
        >
          {design.kicker.trim()}
        </p>
      )}
      <div
        className="pointer-events-auto relative flex justify-center"
        data-testid="choice-group"
        style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'center' : 'stretch', gap, width: '100%', maxWidth: listMax, ...shift }}
        onPointerLeave={() => setFocusId(null)}
      >
        {choices.map((choice, i) => {
          const target = clips.find((c) => c.id === choice.targetClipId);
          const titleRuns = choiceTitleRuns(choice);
          const hasTitle = titleRuns.some((r) => r.text.trim());
          const runs = hasTitle ? titleRuns : [{ text: target?.name ?? 'Continue' }];
          const plainTitle = runs.map((r) => r.text).join('');
          const subtitle = choice.subtitle?.trim();
          const selected = selectedId === choice.id;
          const enterDelay = lead + i * stagger;
          const textDelay = enterDelay + (animation === 'instant' ? 0 : 0.12 * sp);
          const num = String(i + 1).padStart(2, '0');
          const dimmed = design.focusDimming && focusId !== null && focusId !== choice.id;
          // Minimal Line marks the selected choice with its filled accent line instead of a ring.
          const ring = selected && !traits.underline ? ['0 0 0 2px #3B82F6'] : [];
          // Sticker Tag: a hard offset shadow that grows when the sticker straightens on hover.
          const restShadow = [...ring, ...insets, ...depth(false), traits.tilt ? `${4 * k}px ${4 * k}px 0 rgba(0,0,0,0.85)` : glowRest].join(', ');
          const hoverShadow = [...ring, ...insets, ...depth(true), traits.tilt ? `${6 * k}px ${6 * k}px 0 rgba(0,0,0,0.9)` : glowHover].join(', ');
          const railW = Math.max(2, 3 * k);
          const inherit = traits.fillHover ? { color: 'inherit' } : {};
          const pieces = titlePieces(runs, look);
          // Calm idle life while the viewer decides (never in thumbnails or with reduced motion).
          const idle = !reduced && roomy;
          // Tactical HUD opens behind a scanner line instead of sliding up.
          const scan = traits.hud && animation !== 'instant';
          // Kinetic Poster: the band paints in first, the text slams onto it, then one light sweep passes.
          const band: BandDraw | null = traits.marker && !reduced ? { delay: textDelay, dur: 0.32 * sp, sweep: textDelay + 0.62 * sp, idle: 6 } : null;
          const slamDelay = textDelay + (band ? 0.22 * sp : 0);
          // Stamp: the ready-made graphic is the whole button (its words replace the live text visually; the choice's
          // own title stays its accessible name). A stamp that fails to load falls back to the drawn button.
          const stamp = choice.stamp && isStamp(choice.stamp) && stampUsable(STAMPS[choice.stamp].file) ? STAMPS[choice.stamp] : undefined;
          // Frame title: the recipe's slant + auto-shrink on top of the design's typography.
          const titleStyle: CSSProperties = frame ? { ...title, ...frameTitleCss(frame.textPreset, design, Number(title.fontSize), plainTitle) } : title;
          // Own look from Story Flow (Solid / Outline / Glass + colour): replaces the surface of a drawn button; image
          // frames and stamps keep their own art. Effect: hover / click motion, off with reduced motion and in thumbnails.
          const own = frame ? null : buttonLook(choice.buttonStyle, choice.color, k);
          const fx: ButtonEffect | null = !reduced && isButtonEffect(choice.effect) && choice.effect !== 'none' ? choice.effect : null;
          const fxColor = own?.accent ?? (isHexColor(choice.color) ? choice.color : design.accent);
          const handlers = {
            onClick: () => {
              if (sounds && !still) playConfirm();
              onChoose(choice);
            },
            onPointerEnter: () => {
              setFocusId(choice.id);
              if (sounds && !still) playTick();
            },
            onFocus: () => setFocusId(choice.id),
            onBlur: () => setFocusId((f) => (f === choice.id ? null : f)),
          };
          return (
            // Entrance wrapper (the button inside handles hover / press, so leaving hover never waits on the stagger).
            <motion.div
              key={choice.id}
              className="flex min-w-0"
              style={{
                flex: stacked ? '0 0 auto' : '1 1 0',
                width: stacked ? '100%' : undefined,
                maxWidth: stacked ? undefined : rowBtnMax,
              }}
              initial={
                animation === 'instant'
                  ? false
                  : scan
                    ? { opacity: 0, clipPath: 'inset(0% 0% 100% 0%)' }
                    : { opacity: 0, y: animation === 'slideUp' ? 18 * k : 0, scale: roomy && animation === 'slideUp' ? 0.98 : 1 }
              }
              // The reveal clip is dropped when it ends, so it never clips hover lift, shadows or the glass backdrop.
              animate={scan ? { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', transitionEnd: { clipPath: 'none' } } : { opacity: 1, y: 0, scale: 1 }}
              transition={{ ...enter, ...(scan ? { duration: 0.6 * sp, opacity: { duration: 0.15 * sp, delay: enterDelay } } : {}), delay: animation === 'instant' ? 0 : enterDelay }}
            >
              {/* Focus dimming: the other choices fade to 45 % (and step back slightly) while one is hovered or focused. */}
              <motion.div
                className="relative flex w-full min-w-0"
                data-testid="choice-dim"
                animate={{ opacity: dimmed ? 0.45 : 1, scale: dimmed && roomy && !reduced ? 0.985 : 1 }}
                transition={{ duration: reduced ? 0 : roomy ? 0.32 : 0.25, ease: roomy ? EASE : 'easeOut' }}
              >
                {idle && surface && !stamp && !traits.tilt && !traits.mediaBg && !traits.hud && (
                  <IdleGlow color={traits.accent ? design.accent : '#ffffff'} radius={design.radius * k} k={k} phase={i * 0.8} />
                )}
                {stamp ? (
                  <motion.button
                    type="button"
                    tabIndex={still ? -1 : undefined}
                    {...handlers}
                    data-testid="choice-button"
                    data-choice-id={choice.id}
                    data-target={target?.name ?? ''}
                    data-stamp={choice.stamp}
                    aria-label={`${plainTitle}${subtitle ? ` — ${subtitle}` : ''}`}
                    variants={stampStates(selected)}
                    initial="rest"
                    animate="rest"
                    whileHover="hover"
                    whileTap="tap"
                    className="relative block w-full min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
                    style={{
                      aspectRatio: frameAspect(stamp),
                      overflow: 'visible',
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      borderRadius: 10 * k,
                      cursor: 'pointer',
                    }}
                  >
                    <FrameLayer name={choice.stamp!} meta={stamp} testId="choice-stamp" />
                  </motion.button>
                ) : (
                <motion.button
                  type="button"
                  tabIndex={still ? -1 : undefined}
                  {...handlers}
                  data-testid="choice-button"
                  data-choice-id={choice.id}
                  data-target={target?.name ?? ''}
                  aria-label={`${plainTitle}${subtitle ? ` — ${subtitle}` : ''}`}
                  variants={fx === 'pop' ? popStates(buttonStates(restShadow, hoverShadow)) : buttonStates(restShadow, hoverShadow)}
                  initial="rest"
                  animate="rest"
                  whileHover="hover"
                  whileTap="tap"
                  className="relative flex w-full min-w-0 overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
                  style={{
                    flexDirection: traits.image && !cardRow ? 'column' : 'row',
                    alignItems: traits.image && !cardRow ? 'stretch' : traits.duo || traits.mediaBg ? 'stretch' : 'center',
                    justifyContent: frame ? 'center' : undefined,
                    gap: (traits.image ? 8 : traits.badge ? 14 : traits.duo ? 0 : traits.hud ? 14 : 12) * k,
                    // Frame: the content box sits exactly on the frame's empty text area.
                    padding: frame ? framePadding(frame, k) : padding(),
                    // Frame: the text area is a size container, so the title can auto-shrink to it (frameTitleCss).
                    containerType: frame ? 'inline-size' : undefined,
                    // Split Media: a cinematic card — 16:9 side by side, 2.4:1 scope when stacked.
                    aspectRatio: frame ? frameAspect(frame) : traits.mediaBg ? (stacked ? '2.4 / 1' : '16 / 9') : undefined,
                    background: own ? own.background : surfaceBg(),
                    backgroundSize: traits.grid ? `${10 * k}px ${10 * k}px` : undefined,
                    border: own ? own.border : surface ? `${design.borderWidth * k}px solid ${borderColor}` : 'none',
                    borderRadius: own ? Math.max(8, design.radius) * k : surface ? design.radius * k : 0,
                    backdropFilter: own ? own.backdropFilter : blur,
                    WebkitBackdropFilter: own ? own.backdropFilter : blur,
                    // Sticker Tag overflows its own corner a little when tilted; a frame spills its glow and margins.
                    overflow: traits.tilt || frame ? 'visible' : undefined,
                    cursor: 'pointer',
                  }}
                >
                  {frame && frameName && <FrameLayer name={frameName} meta={frame} />}
                  {fx && fx !== 'pop' && <ButtonEffectLayer effect={fx} color={fxColor} k={k} />}
                  {traits.mediaBg && (
                    <>
                      <MediaBackdrop src={target?.thumbnail} tint={design.background} />
                      <BorderSheen width={Math.max(1, k)} color="#ffffff" reduced={reduced} />
                    </>
                  )}
                  {traits.smoke && (
                    // Velvet Vignette: the smoke behind the words breathes slowly.
                    <motion.span
                      aria-hidden
                      data-testid="choice-smoke"
                      className="pointer-events-none absolute inset-0"
                      style={{ background: 'radial-gradient(ellipse closest-side at 50% 50%, rgba(0,0,0,0.72), rgba(0,0,0,0.38) 55%, transparent)' }}
                      animate={idle ? { opacity: [0.85, 1, 0.85], scale: [1, 1.04, 1] } : undefined}
                      transition={idle ? { duration: 6, ease: 'easeInOut', repeat: Infinity, delay: i * 0.9 } : undefined}
                    />
                  )}
                  {darkGlass && (
                    <span
                      aria-hidden
                      data-testid="choice-grain"
                      className="pointer-events-none absolute inset-0"
                      style={{ backgroundImage: GRAIN, opacity: GRAIN_OPACITY, borderRadius: 'inherit' }}
                    />
                  )}
                  {surface && !traits.fillHover && !traits.mediaBg && (
                    // Soft light that rises on hover.
                    <motion.span
                      aria-hidden
                      variants={sheenStates}
                      className="pointer-events-none absolute inset-0"
                      style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.09), rgba(255,255,255,0.03))', borderRadius: 'inherit' }}
                    />
                  )}
                  {traits.fillHover && (
                    // Ghost Frame: the empty frame fills white on hover.
                    <motion.span aria-hidden data-testid="choice-fill" variants={sheenStates} className="pointer-events-none absolute inset-0 bg-white" />
                  )}
                  {traits.rail && (
                    <span
                      aria-hidden
                      data-testid="choice-rail"
                      className="pointer-events-none absolute left-0 top-0 bottom-0"
                      style={{
                        width: railW,
                        background: `linear-gradient(180deg, ${mix(design.accent, '#ffffff', 0.25)}, ${design.accent} 45%, ${mix(design.accent, '#000000', 0.2)})`,
                        boxShadow: `0 0 ${10 * k}px ${rgba(design.accent, 0.55)}`,
                      }}
                    />
                  )}
                  {traits.bars && (
                    <>
                      {['top-0', 'bottom-0'].map((pos, b) => (
                        <span
                          key={pos}
                          aria-hidden
                          data-testid="choice-bars"
                          className={`pointer-events-none absolute left-0 right-0 overflow-hidden ${pos}`}
                          style={{
                            height: Math.max(1, design.borderWidth * k),
                            background: `linear-gradient(90deg, transparent, ${rgba(design.border, design.borderOpacity)}, transparent)`,
                          }}
                        >
                          {idle && <LineGlint height={Math.max(1, design.borderWidth * k)} phase={i * 0.7 + b * 0.35} className="top-0" />}
                        </span>
                      ))}
                    </>
                  )}
                  {traits.corners && (
                    // 35mm Analog: the crop marks breathe like a viewfinder waiting for focus.
                    <motion.span
                      aria-hidden
                      className="pointer-events-none absolute inset-0"
                      animate={idle ? { opacity: [0.55, 1, 0.55] } : undefined}
                      transition={idle ? { duration: 4, ease: 'easeInOut', repeat: Infinity, delay: i * 0.6 } : undefined}
                    >
                      <span data-testid="choice-corners" style={corner({ top: 0, left: 0 }, 'Top Left')} />
                      <span data-testid="choice-corners" style={corner({ top: 0, right: 0 }, 'Top Right')} />
                      <span data-testid="choice-corners" style={corner({ bottom: 0, left: 0 }, 'Bottom Left')} />
                      <span data-testid="choice-corners" style={corner({ bottom: 0, right: 0 }, 'Bottom Right')} />
                    </motion.span>
                  )}
                  {traits.hud && (
                    <>
                      {/* Instrument glass: a very faint grid under fine scanlines. */}
                      <span
                        aria-hidden
                        data-testid="choice-scan"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background: [
                            `repeating-linear-gradient(180deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 1px, transparent 1px, transparent ${Math.max(2, 3 * k)}px)`,
                            `linear-gradient(${rgba(design.accent, 0.06)} 1px, transparent 1px)`,
                            `linear-gradient(90deg, ${rgba(design.accent, 0.06)} 1px, transparent 1px)`,
                          ].join(', '),
                          backgroundSize: `auto, ${14 * k}px ${14 * k}px, ${14 * k}px ${14 * k}px`,
                          borderRadius: 'inherit',
                        }}
                      />
                      <HudBrackets color={design.accent} k={k} />
                      {scan && <ScannerLine color={design.accent} k={k} delay={enterDelay} dur={0.6 * sp} />}
                    </>
                  )}
                  {traits.grid && (
                    <>
                      <span
                        aria-hidden
                        data-testid="choice-grid"
                        className="pointer-events-none absolute bottom-0 left-0 right-0"
                        style={{ height: Math.max(1, k), background: `linear-gradient(90deg, transparent, ${design.accent}, transparent)` }}
                      />
                      <span aria-hidden className="pointer-events-none absolute left-0" style={{ top: '30%', bottom: '30%', width: Math.max(1.5, 2 * k), background: design.accent }} />
                    </>
                  )}
                  {traits.underline && (
                    <>
                      <span
                        aria-hidden
                        className="pointer-events-none absolute bottom-0 left-0 right-0 overflow-hidden"
                        style={{ height: Math.max(1, design.borderWidth * k), background: rgba(design.border, design.borderOpacity) }}
                      >
                        {idle && <LineGlint height={Math.max(1, design.borderWidth * k)} phase={i * 0.7} className="top-0" />}
                      </span>
                      <motion.span
                        aria-hidden
                        data-testid="choice-line"
                        variants={lineStates(selected)}
                        className="pointer-events-none absolute bottom-0 left-0 right-0"
                        style={{ height: Math.max(2, (design.borderWidth + 1) * k), background: design.accent, originX: 0 }}
                      />
                    </>
                  )}
                  {traits.duo && (
                    <span
                      aria-hidden
                      data-testid="choice-duo"
                      className="relative flex shrink-0 items-center justify-center font-semibold tabular-nums"
                      style={{
                        width: 52 * k,
                        background: design.accent,
                        color: contrastOn(design.accent),
                        fontFamily: MONO,
                        fontSize: 14 * k,
                        borderRight: '1px solid rgba(255,255,255,0.2)',
                      }}
                    >
                      {num}
                    </span>
                  )}
                  {traits.image && <CardImage src={target?.thumbnail} radius={Math.max(0, design.radius - 4) * k} side={cardRow} />}
                  {traits.numbers && (
                    <kbd
                      className="relative flex shrink-0 items-center justify-center border border-white/25 text-white/70"
                      style={{ width: 24 * k, height: 24 * k, borderRadius: 6 * k, fontSize: 11 * k }}
                    >
                      {i + 1}
                    </kbd>
                  )}
                  {traits.pulse && <PulseDot color={design.accent} size={8 * k} reduced={reduced} />}
                  {traits.hud && (
                    // Left read-out: targeting reticle over a live status dot, then a hairline divider.
                    <span aria-hidden className="relative flex shrink-0 items-center" style={{ gap: 12 * k }}>
                      <span className="flex flex-col items-center" style={{ gap: 6 * k }}>
                        <HudIcon color={design.accent} size={18 * k} />
                        <PulseDot color={design.accent} size={5 * k} reduced={reduced} />
                      </span>
                      <span className="block" style={{ width: Math.max(1, k), height: 30 * k, background: rgba(design.accent, 0.3) }} />
                    </span>
                  )}
                  {traits.badge && (
                    <span
                      aria-hidden
                      data-testid="choice-badge"
                      className="relative flex shrink-0 items-center justify-center font-semibold tabular-nums"
                      style={{
                        minWidth: 30 * k,
                        height: 30 * k,
                        padding: `0 ${8 * k}px`,
                        borderRadius: 999,
                        fontSize: 11 * k,
                        letterSpacing: '0.04em',
                        color: design.accent,
                        background: rgba(design.accent, 0.14),
                        border: `${Math.max(1, k)}px solid ${rgba(design.accent, 0.35)}`,
                      }}
                    >
                      {num}
                    </span>
                  )}
                  <span
                    className="relative flex min-w-0 flex-1 flex-col"
                    style={{
                      gap: (roomy ? 4 : 3) * k,
                      padding: traits.image ? `${2 * k}px ${6 * k}px ${4 * k}px` : traits.duo ? `${16 * k}px ${17 * k}px` : 0,
                      alignSelf: traits.duo ? 'center' : undefined,
                      // Split Media: badge pinned top-left, title block sitting on the bottom of the frame.
                      justifyContent: traits.mediaBg ? 'flex-end' : frame ? 'center' : undefined,
                      alignItems: frame ? 'center' : undefined,
                      textAlign: frame ? 'center' : undefined,
                    }}
                  >
                    {traits.mediaBg && traits.header === 'badge' && (
                      <span className="self-start" style={{ marginBottom: 'auto' }}>
                        <GlassBadge text={num} k={k} />
                      </span>
                    )}
                    {!traits.mediaBg && traits.header === 'badge' && (
                      <span
                        aria-hidden
                        data-testid="choice-header"
                        className="self-start font-semibold tabular-nums"
                        style={{
                          fontSize: 10 * k,
                          lineHeight: 1,
                          padding: `${3 * k}px ${7 * k}px`,
                          marginBottom: 4 * k,
                          borderRadius: 999,
                          color: '#ffffff',
                          background: rgba(design.accent, 0.25),
                          border: `${Math.max(1, k)}px solid ${rgba(design.accent, 0.5)}`,
                        }}
                      >
                        {num}
                      </span>
                    )}
                    {traits.header === 'nav' && (
                      <span
                        aria-hidden
                        data-testid="choice-header"
                        style={{ fontFamily: MONO, fontSize: 10 * k, lineHeight: 1.2, letterSpacing: '0.16em', color: design.accent, marginBottom: 2 * k }}
                      >
                        NAV // {num}
                      </span>
                    )}
                    {traits.marker ? (
                      // Kinetic Poster in three layers on one layout: brush bands (painted first, never scaled by the
                      // slam), the text slamming onto them, and a single light sweep across the glyphs.
                      <span
                        data-testid="choice-title"
                        lang={lang}
                        style={{ ...title, ...inherit, display: 'block', position: 'relative', lineHeight: design.font === 'bebas' ? 0.98 : 1.1 }}
                      >
                        <span aria-hidden className="pointer-events-none absolute inset-0 block">
                          <Pieces
                            pieces={pieces.map((p) => ({ ...p, style: { ...p.base, color: 'transparent', textShadow: 'none' }, markerMode: 'only' as const, draw: band }))}
                          />
                        </span>
                        <span className="relative block">
                          <AnimatedText
                            pieces={pieces.map((p) => ({ ...p, markerMode: 'ghost' as const }))}
                            kind={textAnimation}
                            delay={slamDelay}
                            sp={sp}
                            k={k}
                            fs={Number(title.fontSize)}
                            trackEm={TRACKING_EM[design.tracking]}
                            origin={design.title.align === 'center' ? '50% 50%' : design.title.align === 'right' ? '100% 50%' : '0% 50%'}
                          />
                        </span>
                        {band && <GlyphSweep pieces={pieces} delay={band.sweep} repeatDelay={band.idle} />}
                      </span>
                    ) : (
                      <span data-testid="choice-title" lang={lang} style={{ ...titleStyle, ...(own ? { color: own.text } : {}), ...inherit, display: 'block' }}>
                        <AnimatedText
                          pieces={pieces}
                          kind={textAnimation}
                          delay={textDelay}
                          sp={sp}
                          k={k}
                          fs={Number(title.fontSize)}
                          trackEm={TRACKING_EM[design.tracking]}
                          origin={design.title.align === 'center' ? '50% 50%' : design.title.align === 'right' ? '100% 50%' : '0% 50%'}
                        />
                      </span>
                    )}
                    {subtitle && (
                      <span
                        data-testid="choice-subtitle"
                        style={{
                          ...textCss(design.subtitle, k),
                          ...inherit,
                          ...(roomy ? { lineHeight: 1.38 } : {}),
                          opacity: traits.fillHover ? 0.75 : undefined,
                          display: 'block',
                        }}
                      >
                        <AnimatedLine kind={textAnimation} delay={slamDelay + titleTime(textAnimation, plainTitle, sp)} sp={sp} k={k}>
                          {subtitle}
                        </AnimatedLine>
                      </span>
                    )}
                    {roomy && surface && !traits.mediaBg && !traits.hud && (
                      <HoverUnderline
                        color={traits.fillHover ? undefined : traits.accent ? design.accent : rgba(design.title.color, 0.7)}
                        k={k}
                        align={design.title.align}
                      />
                    )}
                  </span>
                  {traits.hud && <Waveform color={design.accent} k={k} reduced={reduced} />}
                  {traits.mediaBg && (
                    <span className="relative flex shrink-0" style={{ alignSelf: 'flex-end', marginBottom: 4 * k }}>
                      <LineArrow color={design.title.color} size={design.title.size * k} />
                    </span>
                  )}
                  {traits.arrow && !traits.mediaBg && (
                    <motion.span
                      aria-hidden
                      variants={arrowStates}
                      className="relative flex shrink-0"
                      style={{ alignSelf: 'center', paddingRight: traits.duo ? 14 * k : 0 }}
                    >
                      <ArrowRight
                        style={{ width: design.title.size * k, height: design.title.size * k, color: traits.fillHover ? 'currentColor' : design.title.color }}
                        strokeWidth={roomy ? 1.5 : 2}
                      />
                    </motion.span>
                  )}
                </motion.button>
                )}
              </motion.div>
            </motion.div>
          );
        })}
      </div>
      {timer > 0 && (
        // Track + draining bar. No overflow clipping on the track, so the bar's glow and its bright head can bloom.
        <motion.div
          data-testid="choice-timer"
          className="relative w-full shrink-0 rounded-full"
          style={{
            maxWidth: timerMax,
            ...shift,
            height: Math.max(2, 3 * k),
            background: 'rgba(255,255,255,0.12)',
            boxShadow: `inset 0 ${Math.max(0.5, 0.5 * k)}px 0 rgba(0,0,0,0.35)`,
          }}
          initial={animation === 'instant' ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 * sp, ease: EASE, delay: animation === 'instant' ? 0 : lead + n * stagger }}
        >
          <motion.div
            data-testid="choice-timer-fill"
            className="absolute inset-y-0 left-0 rounded-full"
            style={{
              background: `linear-gradient(90deg, ${rgba(mix(design.accent, '#000000', 0.3), 0.85)} 0%, ${design.accent} 72%, ${mix(design.accent, '#ffffff', 0.55)} 100%)`,
              boxShadow: reducedPref ? undefined : `0 0 ${10 * k}px ${rgba(design.accent, 0.6)}`,
            }}
            initial={{ width: '100%' }}
            animate={{ width: still ? '100%' : '0%' }}
            transition={{ duration: still ? 0 : timer, ease: 'linear' }}
          >
            {!reducedPref && (
              <span
                aria-hidden
                data-testid="choice-timer-head"
                className="absolute right-0 top-1/2 rounded-full"
                style={{
                  width: Math.max(3, 5 * k),
                  height: Math.max(3, 5 * k),
                  transform: 'translate(50%, -50%)',
                  background: '#ffffff',
                  boxShadow: `0 0 ${6 * k}px ${2 * k}px ${rgba(mix(design.accent, '#ffffff', 0.4), 0.85)}`,
                }}
              />
            )}
          </motion.div>
        </motion.div>
      )}
    </motion.div>
  );
}
