/**
 * Motion-graphics parts of the flagship choice styles (Kinetic Poster, Split Media Preview, Tactical HUD) and the
 * shared idle / hover details. Pure inline SVG + CSS + framer-motion. Every looping animation is skipped when
 * `reduced` is set (system reduced motion or a still thumbnail), leaving a static, complete picture.
 */
import { motion, type Variants } from 'framer-motion';
import { useEffect, useId, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { FRAME_CANVAS, rgba, type FrameMeta, type FrameName } from '../lib/choiceDesign';

/** Calm, cinematic ease-out used by every entrance and hover. */
export const EASE = [0.22, 1, 0.36, 1] as const;

// ── Kinetic Poster: hand-painted marker band ─────────────────────────────────────────────────────

/** Two brush silhouettes (ragged ends, uneven top / bottom) in a 200 × 40 box, stretched to the word. */
const BRUSH = [
  'M3 9 C38 4 92 7 142 4 C166 3 184 5 197 2 L194 11 L199 17 L193 24 L198 32 C172 36 122 33 72 37 C46 38 22 35 2 39 L6 31 L1 23 L5 15 Z',
  'M2 6 C44 8 96 3 150 5 C172 6 188 3 198 5 L195 13 L199 20 L194 27 L197 35 C168 33 118 37 66 34 C40 33 20 37 3 35 L7 28 L2 20 L6 12 Z',
];
/** Dry-brush streaks along the stroke. */
const STREAKS = ['M14 13 C60 11 120 12 186 10', 'M10 21 C70 19 130 22 190 19', 'M16 29 C80 30 140 28 184 30'];

export type BandDraw = {
  /** Seconds before the band starts painting (left → right). */
  delay: number;
  /** Painting time in seconds. */
  dur: number;
  /** When the one-time light sweep crosses the band (seconds from mount). */
  sweep: number;
  /** Seconds between idle repeats of the sweep (0 = once). */
  idle: number;
};

/**
 * The band behind a highlighted word: a slightly tilted SVG brush stroke in the accent colour. It paints in with
 * clip-path, catches one light sweep, and stretches a little on hover (`rest` / `hover` from the button).
 */
export function BrushBand({ color, variant, draw }: { color: string; variant: number; draw?: BandDraw | null }) {
  const id = `band${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const path = BRUSH[variant % BRUSH.length];
  return (
    <motion.span
      aria-hidden
      data-testid="choice-marker"
      className="pointer-events-none absolute"
      // em offsets (not %): the band wraps the full cap height whatever the line height of the face.
      style={{ inset: '-0.1em -0.12em -0.04em -0.14em', zIndex: -1, display: 'block' }}
      initial={draw ? { clipPath: 'inset(-20% 100% -20% 0%)' } : false}
      animate={{ clipPath: 'inset(-20% 0% -20% 0%)' }}
      transition={draw ? { delay: draw.delay, duration: draw.dur, ease: EASE } : { duration: 0 }}
    >
      <motion.span
        className="absolute inset-0 block"
        style={{ originX: 0 }}
        variants={{ rest: { scaleX: 1, transition: { duration: 0.35, ease: EASE } }, hover: { scaleX: 1.04, transition: { duration: 0.3, ease: EASE } } }}
      >
        <svg
          viewBox="0 0 200 40"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
          style={{ transform: 'rotate(-1.6deg)', filter: 'drop-shadow(0 0.1em 0.28em rgba(0,0,0,0.5))' }}
        >
          <defs>
            <clipPath id={`${id}c`}>
              <path d={path} />
            </clipPath>
            <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.75" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={path} fill={color} />
          <g clipPath={`url(#${id}c)`}>
            {STREAKS.map((d, i) => (
              <path key={i} d={d} fill="none" stroke="rgba(0,0,0,0.14)" strokeWidth={i === 1 ? 1.6 : 1} />
            ))}
            <path d="M8 8 C70 6 130 7 192 5" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.4" />
            {draw && (
              <motion.rect
                y="-10"
                width="46"
                height="60"
                fill={`url(#${id}g)`}
                initial={{ x: -80 }}
                animate={{ x: 260 }}
                transition={{ delay: draw.sweep, duration: 0.6, ease: EASE, repeat: draw.idle ? Infinity : 0, repeatDelay: draw.idle }}
              />
            )}
          </g>
        </svg>
      </motion.span>
    </motion.span>
  );
}

// ── Split Media Preview ──────────────────────────────────────────────────────────────────────────

/** Thin line arrow: the shaft extends and the head slides on hover. */
export function LineArrow({ color, size }: { color: string; size: number }) {
  return (
    <span aria-hidden className="relative flex shrink-0 items-center" style={{ width: size * 1.6, height: size }}>
      <motion.span
        className="absolute left-0 top-1/2 block"
        style={{ height: Math.max(1, size / 14), width: size * 1.1, marginTop: -Math.max(0.5, size / 28), background: color, originX: 0 }}
        variants={{ rest: { scaleX: 0.55, opacity: 0.7, transition: { duration: 0.35, ease: EASE } }, hover: { scaleX: 1, opacity: 1, transition: { duration: 0.3, ease: EASE } } }}
      />
      <motion.svg
        viewBox="0 0 10 10"
        className="absolute top-1/2"
        style={{ width: size * 0.5, height: size * 0.5, marginTop: -size * 0.25, left: size * 0.62 }}
        variants={{ rest: { x: -size * 0.42, opacity: 0.7, transition: { duration: 0.35, ease: EASE } }, hover: { x: 0, opacity: 1, transition: { duration: 0.3, ease: EASE } } }}
      >
        <path d="M3 1.5 L7 5 L3 8.5" fill="none" stroke={color} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </motion.svg>
    </span>
  );
}

/** Target scene thumbnail behind the card: it eases in to 1.08 on hover while the dark wash over it lifts. */
export function MediaBackdrop({ src, tint }: { src?: string; tint: string }) {
  const [failed, setFailed] = useState(false);
  const onError = () => setFailed(true);
  return (
    <span aria-hidden data-testid="choice-media" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ borderRadius: 'inherit' }}>
      {src && !failed && (
        <motion.img
          src={src}
          alt=""
          draggable={false}
          onError={onError}
          className="absolute inset-0 size-full object-cover"
          variants={{ rest: { scale: 1, transition: { duration: 0.8, ease: EASE } }, hover: { scale: 1.08, transition: { duration: 0.7, ease: EASE } } }}
        />
      )}
      {/* Constant floor: text stays readable at the bottom-left at all times. */}
      <span
        className="absolute inset-0"
        style={{
          background: `linear-gradient(0deg, ${rgba(tint, 0.96)} 0%, ${rgba(tint, 0.7)} 34%, ${rgba(tint, 0.12)} 72%, ${rgba(tint, 0.3)} 100%), linear-gradient(90deg, ${rgba(tint, 0.55)} 0%, transparent 70%)`,
        }}
      />
      {/* Extra dark wash that opens up on hover. */}
      <motion.span
        className="absolute inset-0"
        style={{ background: `linear-gradient(0deg, ${rgba(tint, 0.35)}, ${rgba(tint, 0.55)})` }}
        variants={{ rest: { opacity: 1, transition: { duration: 0.5, ease: EASE } }, hover: { opacity: 0.15, transition: { duration: 0.45, ease: EASE } } }}
      />
    </span>
  );
}

/** A slow light travelling around the card's 1 px edge (a conic gradient spun inside a masked ring). */
export function BorderSheen({ width, color, reduced }: { width: number; color: string; reduced: boolean }) {
  const ring: CSSProperties = {
    padding: width,
    borderRadius: 'inherit',
    WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
    WebkitMaskComposite: 'xor',
    mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)',
  };
  return (
    <motion.span
      aria-hidden
      data-testid="choice-sheen"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={ring}
      variants={{ rest: { opacity: 0.7, transition: { duration: 0.4 } }, hover: { opacity: 1, transition: { duration: 0.3 } } }}
    >
      <motion.span
        className="absolute left-1/2 top-1/2 block aspect-square"
        style={{
          width: '300%',
          x: '-50%',
          y: '-50%',
          background: `conic-gradient(from 0deg, transparent 0deg, ${rgba(color, 0.0)} 20deg, ${rgba(color, 0.85)} 48deg, transparent 80deg, transparent 200deg, ${rgba(color, 0.35)} 232deg, transparent 262deg)`,
        }}
        animate={reduced ? undefined : { rotate: 360 }}
        transition={reduced ? undefined : { duration: 8, ease: 'linear', repeat: Infinity }}
      />
    </motion.span>
  );
}

/** Small frosted 01 / 02 tag in the card's top-left corner. */
export function GlassBadge({ text, k }: { text: string; k: number }) {
  return (
    <span
      aria-hidden
      data-testid="choice-header"
      className="relative self-start font-semibold tabular-nums"
      style={{
        fontSize: 10 * k,
        lineHeight: 1,
        letterSpacing: '0.06em',
        padding: `${4 * k}px ${8 * k}px`,
        borderRadius: 999,
        color: '#ffffff',
        background: 'rgba(255,255,255,0.12)',
        border: `${Math.max(1, k)}px solid rgba(255,255,255,0.26)`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 2px 8px rgba(0,0,0,0.25)',
        backdropFilter: 'blur(8px) saturate(140%)',
        WebkitBackdropFilter: 'blur(8px) saturate(140%)',
      }}
    >
      {text}
    </span>
  );
}

// ── Tactical HUD ─────────────────────────────────────────────────────────────────────────────────

/** Four sharp L-brackets; on hover they push out to the very corners. */
export function HudBrackets({ color, k }: { color: string; k: number }) {
  const s = 12 * k;
  const off = 4 * k;
  const corners = [
    { pos: { top: 0, left: 0 }, d: 'M1 11 V1 H11', dx: -1, dy: -1 },
    { pos: { top: 0, right: 0 }, d: 'M1 1 H11 V11', dx: 1, dy: -1 },
    { pos: { bottom: 0, left: 0 }, d: 'M1 1 V11 H11', dx: -1, dy: 1 },
    { pos: { bottom: 0, right: 0 }, d: 'M11 1 V11 H1', dx: 1, dy: 1 },
  ];
  return (
    <>
      {corners.map((c, i) => (
        <motion.svg
          key={i}
          aria-hidden
          data-testid={i === 0 ? 'choice-brackets' : undefined}
          viewBox="0 0 12 12"
          className="pointer-events-none absolute"
          style={{ ...c.pos, width: s, height: s, overflow: 'visible', filter: `drop-shadow(0 0 ${3 * k}px ${rgba(color, 0.7)})` }}
          variants={{
            rest: { x: -c.dx * off, y: -c.dy * off, transition: { duration: 0.35, ease: EASE } },
            hover: { x: -c.dx * 1 * k, y: -c.dy * 1 * k, transition: { duration: 0.28, ease: EASE } },
          }}
        >
          <path d={c.d} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="square" vectorEffect="non-scaling-stroke" />
        </motion.svg>
      ))}
    </>
  );
}

/** Thin targeting reticle. */
export function HudIcon({ color, size }: { color: string; size: number }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" style={{ width: size, height: size, display: 'block' }}>
      <circle cx="10" cy="10" r="6.5" fill="none" stroke={color} strokeWidth="1" />
      <circle cx="10" cy="10" r="1.4" fill={color} />
      <path d="M10 0.8 V4.4 M10 15.6 V19.2 M0.8 10 H4.4 M15.6 10 H19.2" stroke={color} strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

/** Live status dot with an expanding ring. */
export function PulseDot({ color, size, reduced }: { color: string; size: number; reduced: boolean }) {
  return (
    <span aria-hidden data-testid="choice-pulse" className="relative flex shrink-0" style={{ width: size, height: size }}>
      {!reduced && (
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ background: color }}
          animate={{ scale: [1, 2.6], opacity: [0.55, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
        />
      )}
      <span className="relative size-full rounded-full" style={{ background: color, boxShadow: `0 0 ${size}px ${rgba(color, 0.8)}` }} />
    </span>
  );
}

/** Rest heights and loop timings of the five waveform bars. */
const BARS = [
  { h: 0.45, seq: [0.45, 0.9, 0.35, 0.7, 0.45], dur: 1.3 },
  { h: 0.8, seq: [0.8, 0.4, 1, 0.55, 0.8], dur: 1.1 },
  { h: 0.6, seq: [0.6, 1, 0.5, 0.85, 0.6], dur: 1.5 },
  { h: 0.95, seq: [0.95, 0.5, 0.75, 0.3, 0.95], dur: 1.2 },
  { h: 0.5, seq: [0.5, 0.75, 0.3, 0.9, 0.5], dur: 1.4 },
];

/** Five-bar audio read-out that keeps moving gently (static bars under reduced motion). */
export function Waveform({ color, k, reduced }: { color: string; k: number; reduced: boolean }) {
  const h = 18 * k;
  return (
    <span aria-hidden data-testid="choice-wave" className="relative flex shrink-0 items-end" style={{ height: h, gap: 2.5 * k }}>
      {BARS.map((b, i) => (
        <motion.span
          key={i}
          className="block rounded-full"
          style={{ width: Math.max(1.5, 2.5 * k), height: h, background: color, originY: 1, boxShadow: `0 0 ${4 * k}px ${rgba(color, 0.5)}` }}
          initial={{ scaleY: b.h }}
          animate={reduced ? { scaleY: b.h } : { scaleY: b.seq }}
          transition={reduced ? { duration: 0 } : { duration: b.dur, ease: 'easeInOut', repeat: Infinity, delay: i * 0.12 }}
        />
      ))}
    </span>
  );
}

/** Bright scanner line with a trailing glow that sweeps down the card once as it opens. */
export function ScannerLine({ color, k, delay, dur }: { color: string; k: number; delay: number; dur: number }) {
  return (
    <motion.span
      aria-hidden
      data-testid="choice-scanner"
      className="pointer-events-none absolute inset-x-0 block"
      style={{ height: 28 * k, marginTop: -28 * k, zIndex: 3 }}
      initial={{ top: '0%', opacity: 1 }}
      animate={{ top: '100%', opacity: [1, 1, 0] }}
      transition={{ delay, duration: dur, ease: EASE, opacity: { delay, duration: dur, times: [0, 0.8, 1] } }}
    >
      <span className="absolute inset-0 block" style={{ background: `linear-gradient(180deg, transparent, ${rgba(color, 0.22)})` }} />
      <span
        className="absolute inset-x-0 bottom-0 block"
        style={{ height: Math.max(1, 1.5 * k), background: color, boxShadow: `0 0 ${10 * k}px ${rgba(color, 0.9)}` }}
      />
    </motion.span>
  );
}

// ── Shared idle / hover details ──────────────────────────────────────────────────────────────────

/** Soft outer glow behind a boxed choice that breathes slowly while the viewer decides. */
export function IdleGlow({ color, radius, k, phase }: { color: string; radius: number; k: number; phase: number }) {
  return (
    <motion.span
      aria-hidden
      data-testid="choice-idle"
      className="pointer-events-none absolute inset-0"
      style={{ borderRadius: radius, boxShadow: `0 0 ${22 * k}px ${2 * k}px ${rgba(color, 0.22)}` }}
      initial={{ opacity: 0.15 }}
      animate={{ opacity: [0.15, 0.6, 0.15] }}
      transition={{ duration: 5, ease: 'easeInOut', repeat: Infinity, delay: phase }}
    />
  );
}

/** A short glint that runs along a line now and then (Minimal Line, Anamorphic Bar). */
export function LineGlint({ height, phase, className }: { height: number; phase: number; className: string }) {
  return (
    <motion.span
      aria-hidden
      data-testid="choice-glint"
      className={`pointer-events-none absolute block ${className}`}
      style={{ width: '28%', height, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.95), transparent)' }}
      initial={{ left: '-30%' }}
      animate={{ left: '102%' }}
      transition={{ duration: 2.2, ease: 'easeInOut', repeat: Infinity, repeatDelay: 4.5, delay: 1.2 + phase }}
    />
  );
}

/** Short accent line under the title that extends on hover. */
export function HoverUnderline({ color, k, align }: { color?: string; k: number; align: 'left' | 'center' | 'right' }) {
  const variants: Variants = {
    rest: { scaleX: 0, opacity: 0, transition: { duration: 0.3, ease: EASE } },
    hover: { scaleX: 1, opacity: 1, transition: { duration: 0.32, ease: EASE } },
  };
  return (
    <motion.span
      aria-hidden
      data-testid="choice-underline"
      className="pointer-events-none absolute block"
      style={{
        bottom: -7 * k,
        height: Math.max(1.5, 2 * k),
        width: 40 * k,
        borderRadius: 999,
        background: color ?? 'currentColor',
        ...(align === 'center' ? { left: '50%', marginLeft: -20 * k, originX: 0.5 } : align === 'right' ? { right: 0, originX: 1 } : { left: 0, originX: 0 }),
      }}
      variants={variants}
    />
  );
}

// ── Image frames (public/styles/) ────────────────────────────────────────────────────────────────

const frameState = new Map<string, 'loading' | 'ok' | 'error'>();
const frameSubs = new Set<() => void>();
let frameVersion = 0;
const notifyFrames = () => {
  frameVersion++;
  frameSubs.forEach((f) => f());
};
const subscribeFrames = (cb: () => void) => {
  frameSubs.add(cb);
  return () => {
    frameSubs.delete(cb);
  };
};

function loadFrame(src: string) {
  if (frameState.has(src)) return;
  frameState.set(src, 'loading');
  const img = new Image();
  img.onload = () => {
    frameState.set(src, 'ok');
    notifyFrames();
  };
  img.onerror = () => {
    frameState.set(src, 'error');
    notifyFrames();
  };
  img.src = src;
}

export const frameUrl = (file: string) => `${import.meta.env.BASE_URL}styles/${file}`;

/**
 * Whether a frame image can be used. A frame that is still loading counts as usable (the layout is the frame's
 * from the first frame, the picture appears when decoded); only a failed load switches to the CSS fallback.
 */
export function useFrameUsable(file?: string): boolean {
  const src = file ? frameUrl(file) : undefined;
  const state = useSyncExternalStore(
    (cb) => {
      frameSubs.add(cb);
      return () => frameSubs.delete(cb);
    },
    () => (src ? frameState.get(src) : undefined),
    () => undefined,
  );
  useEffect(() => {
    if (src) loadFrame(src);
  }, [src]);
  return !!src && state !== 'error';
}

/**
 * Several images at once (stamps: one per choice). Returns a check that is true while an image loads or has loaded,
 * false once it failed — the caller then falls back to the drawn button.
 */
export function useFramesUsable(files: (string | undefined)[]): (file?: string) => boolean {
  useSyncExternalStore(subscribeFrames, () => frameVersion, () => 0);
  const key = files.filter(Boolean).join('|');
  useEffect(() => {
    for (const file of key.split('|')) if (file) loadFrame(frameUrl(file));
  }, [key]);
  return (file) => !!file && frameState.get(frameUrl(file)) !== 'error';
}

/** Image with a visible box on the 1344 × 756 canvas (frames and stamps). */
type Boxed = Pick<FrameMeta, 'file' | 'bar'>;

/** Button box = the frame's visible box, so the stretched canvas lines up without distortion. */
export const frameAspect = (m: Boxed) => ((m.bar[2] - m.bar[0]) * FRAME_CANVAS.w) / ((m.bar[3] - m.bar[1]) * FRAME_CANVAS.h);

/**
 * Padding that puts the content box on the frame's empty text area (CSS % padding is relative to the width), plus
 * the recipe's `safePadding` (px on the 720 px frame, × k) so glyphs never touch the artwork.
 */
export function framePadding(m: Pick<FrameMeta, 'bar' | 'safe' | 'textPreset'>, k = 1): string {
  const bw = (m.bar[2] - m.bar[0]) * FRAME_CANVAS.w;
  const [py, px] = m.textPreset.safePadding;
  const side = (canvasPx: number, extra: number) => `calc(${+((canvasPx / bw) * 100).toFixed(3)}% + ${+(extra * k).toFixed(2)}px)`;
  return [
    side((m.safe[1] - m.bar[1]) * FRAME_CANVAS.h, py),
    side((m.bar[2] - m.safe[2]) * FRAME_CANVAS.w, px),
    side((m.bar[3] - m.safe[3]) * FRAME_CANVAS.h, py),
    side((m.safe[0] - m.bar[0]) * FRAME_CANVAS.w, px),
  ].join(' ');
}

/**
 * The frame image over the whole canvas (`background-size: 100% 100%`), positioned so its visible box matches the
 * button; the transparent margins and glow spill outside the button. Brightens slightly on hover.
 */
export function FrameLayer({ name, meta, testId = 'choice-frame' }: { name: FrameName | string; meta: Boxed; testId?: string }) {
  const [x0, y0, x1, y1] = meta.bar;
  const bw = x1 - x0;
  const bh = y1 - y0;
  return (
    <motion.span
      aria-hidden
      data-testid={testId}
      data-frame={name}
      className="pointer-events-none absolute block"
      style={{
        left: `${(-x0 / bw) * 100}%`,
        top: `${(-y0 / bh) * 100}%`,
        width: `${100 / bw}%`,
        height: `${100 / bh}%`,
        backgroundImage: `url("${frameUrl(meta.file)}")`,
        backgroundSize: '100% 100%',
        backgroundRepeat: 'no-repeat',
      }}
      variants={{
        // Same filter list in both states so framer-motion interpolates it: brighten + a soft glow on hover.
        rest: { filter: 'brightness(1) saturate(1) drop-shadow(0px 0px 0px rgba(255,255,255,0))', transition: { duration: 0.35, ease: EASE } },
        hover: { filter: 'brightness(1.12) saturate(1.12) drop-shadow(0px 0px 14px rgba(255,255,255,0.28))', transition: { duration: 0.25, ease: EASE } },
      }}
    />
  );
}
