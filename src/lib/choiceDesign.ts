/**
 * Design of the choice buttons shown at the end of a branching scene: presets, text styles, surface,
 * layout and entrance animation. Sizes are pixels on a 720 px tall frame and scale with the frame, so the
 * Choice Design panel and Preview show the same proportions. Title formatting is structured data (runs),
 * never HTML.
 */

export type ChoicePreset =
  | 'classic'
  | 'cinemaGlass'
  | 'editorial'
  | 'imageCards'
  | 'obsidianGlass'
  | 'minimalLine'
  | 'accentRail'
  | 'numberedPill'
  | 'daylightFrost'
  | 'anamorphicBar'
  | 'velvetVignette'
  | 'analog35'
  | 'ghostFrame'
  | 'monochromeInk'
  | 'kineticPoster'
  | 'stickerTag'
  | 'duotoneBlock'
  | 'splitMedia'
  | 'cockpitTelemetry'
  | 'signalBadge'
  | 'radarGlass'
  | 'comicBurst'
  | 'hazardTape'
  | 'glitchHud'
  | 'neonBar'
  | 'comicBlast'
  | 'cyberGraffiti';
export type PresetCategory = 'cinema' | 'editorial' | 'social' | 'hud';
export type ChoiceWeight = 400 | 500 | 600 | 700;
export type ChoiceAlign = 'left' | 'center' | 'right';
export type ChoicePosition = 'bottom' | 'center';
export type ChoiceLayout = 'row' | 'column';
/** How the buttons enter. */
export type ChoiceAnimation = 'instant' | 'fade' | 'slideUp';
/** How the title (and subtitle) text appears inside each button. */
export type ChoiceTextAnimation =
  | 'instant'
  | 'fade'
  | 'slideUp'
  | 'wordReveal'
  | 'typewriter'
  | 'blurIn'
  | 'pop'
  | 'slideMask'
  | 'shimmer'
  | 'slam'
  | 'tracking'
  | 'glitch'
  | 'wave'
  | 'neonFlicker';
/** Title typeface (OFL Google Fonts, loaded in index.html; files download only when used). */
export type ChoiceFont = 'inter' | 'montserrat' | 'bebas' | 'playfair' | 'syne' | 'mono';
/** CapCut-style finish of the title text. */
export type ChoiceTextEffect =
  | 'clean'
  | 'cinemaGold'
  | 'neonGlow'
  | 'hardOutline'
  | 'highlightWord'
  | 'chromatic'
  // Stamp looks as text effects (TEXT_EFFECT_RECIPES): new values of the existing v10 field, no migration.
  | 'goldExtrude'
  | 'neonTube'
  // Metallic fills (Color / Fill menu): the whole title in a metal gradient. Also new values of the same field.
  | 'brushedGold'
  | 'liquidChrome'
  | 'copperEmber'
  | 'roseGold';
export type ChoiceTracking = 'tight' | 'normal' | 'wide' | 'cinematic';
export type ChoiceAnimationSpeed = 'slow' | 'normal' | 'fast';

export interface ChoiceTextStyle {
  /** Font size in px on a 720 px tall frame. */
  size: number;
  weight: ChoiceWeight;
  /** #rrggbb */
  color: string;
  align: ChoiceAlign;
}

export interface ChoiceDesign {
  preset: ChoicePreset;
  title: ChoiceTextStyle;
  subtitle: ChoiceTextStyle;
  /** Button surface (#rrggbb) and its opacity 0–1. */
  background: string;
  opacity: number;
  border: string;
  borderOpacity: number;
  /** Border width and corner radius in px on a 720 px tall frame. */
  borderWidth: number;
  radius: number;
  /** Accent (#rrggbb): Accent Rail's rail, Minimal Line's hover line, Numbered Pill's badge. */
  accent: string;
  position: ChoicePosition;
  layout: ChoiceLayout;
  animation: ChoiceAnimation;
  textAnimation: ChoiceTextAnimation;
  animationSpeed: ChoiceAnimationSpeed;
  /** Delay between consecutive choices entering, in seconds (0–0.4). */
  stagger: number;
  /** Soft darkening from the bottom edge of the frame, for readability. */
  bottomScrim: boolean;
  /** Title typography: typeface, finish, letter spacing and capitals (the subtitle stays plain Inter). */
  font: ChoiceFont;
  textEffect: ChoiceTextEffect;
  tracking: ChoiceTracking;
  uppercase: boolean;
  /** Small uppercase label above the choices ('' = hidden). */
  kicker: string;
  /** Hovering / focusing a choice dims the others to 45 %. */
  focusDimming: boolean;
  /** Decision countdown in seconds: 0 = off, else 3–30. Preview follows the first choice when it runs out. */
  timerSeconds: number;
  /**
   * Free placement of the choice group, set by dragging it on the Choice Design stage: shift from the Position anchor
   * as a fraction of the frame width / height (−0.45 … 0.45; 0 = anchored). Optional in stored data (missing = 0).
   */
  offsetX: number;
  offsetY: number;
  /** Size of the buttons (corner handles): multiplies every button length, 0.6 … 1.6 (1 = the style's size). */
  scale: number;
  /** Space between the choices, × the style's gap (0.5 … 2.5). */
  spacing: number;
}

/** One formatted span of a choice title. */
export interface RichRun {
  text: string;
  b?: boolean;
  i?: boolean;
  /** #rrggbb */
  color?: string;
}

/** Frame height the design sizes refer to. */
export const DESIGN_REF_HEIGHT = 720;

export const PRESET_LABELS: Record<ChoicePreset, string> = {
  classic: 'Classic',
  cinemaGlass: 'Cinema Glass',
  editorial: 'Editorial',
  imageCards: 'Image Cards',
  obsidianGlass: 'Obsidian Glass',
  minimalLine: 'Minimal Line',
  accentRail: 'Accent Rail',
  numberedPill: 'Numbered Pill',
  daylightFrost: 'Daylight Frost',
  anamorphicBar: 'Anamorphic Bar',
  velvetVignette: 'Velvet Vignette',
  analog35: '35mm Analog',
  ghostFrame: 'Ghost Frame',
  monochromeInk: 'Monochrome Ink',
  kineticPoster: 'Kinetic Poster',
  stickerTag: 'Sticker Tag',
  duotoneBlock: 'Duotone Block',
  splitMedia: 'Split Media Preview',
  cockpitTelemetry: 'Tactical HUD',
  signalBadge: 'Signal Badge',
  radarGlass: 'Radar Glass',
  comicBurst: 'Comic Burst',
  hazardTape: 'Hazard Tape',
  glitchHud: 'Glitch HUD',
  neonBar: 'Neon Bar',
  comicBlast: 'Comic Blast',
  cyberGraffiti: 'Cyber Graffiti',
};

export const PRESET_CATEGORIES: PresetCategory[] = ['cinema', 'editorial', 'social', 'hud'];
export const CATEGORY_LABELS: Record<PresetCategory, string> = { cinema: 'Cinema', editorial: 'Editorial', social: 'Social', hud: 'HUD' };

/** Category of each preset in the panel (Classic is hidden and has none). */
export const PRESET_CATEGORY: Record<Exclude<ChoicePreset, 'classic'>, PresetCategory> = {
  cinemaGlass: 'cinema',
  obsidianGlass: 'cinema',
  daylightFrost: 'cinema',
  anamorphicBar: 'cinema',
  velvetVignette: 'cinema',
  editorial: 'editorial',
  minimalLine: 'editorial',
  analog35: 'editorial',
  ghostFrame: 'editorial',
  monochromeInk: 'editorial',
  imageCards: 'social',
  numberedPill: 'social',
  kineticPoster: 'social',
  stickerTag: 'social',
  duotoneBlock: 'social',
  splitMedia: 'social',
  accentRail: 'hud',
  cockpitTelemetry: 'hud',
  signalBadge: 'hud',
  radarGlass: 'hud',
  comicBurst: 'social',
  hazardTape: 'social',
  glitchHud: 'hud',
  neonBar: 'hud',
  comicBlast: 'social',
  cyberGraffiti: 'social',
};

/** Presets offered in the panel (Classic only appears for projects that still use it). */
export const PRESETS = Object.keys(PRESET_CATEGORY) as Exclude<ChoicePreset, 'classic'>[];

export const TEXT_ANIMATIONS: ChoiceTextAnimation[] = [
  'instant',
  'fade',
  'slideUp',
  'wordReveal',
  'typewriter',
  'blurIn',
  'pop',
  'slideMask',
  'shimmer',
  'slam',
  'tracking',
  'glitch',
  'wave',
  'neonFlicker',
];

export const TEXT_ANIMATION_LABELS: Record<ChoiceTextAnimation, string> = {
  instant: 'Instant',
  fade: 'Fade',
  slideUp: 'Slide Up',
  wordReveal: 'Word Reveal',
  typewriter: 'Typewriter',
  blurIn: 'Blur In',
  pop: 'Pop',
  slideMask: 'Slide Mask',
  shimmer: 'Shimmer',
  slam: 'Slam',
  tracking: 'Tracking',
  glitch: 'Glitch',
  wave: 'Wave',
  neonFlicker: 'Neon Flicker',
};

export const FONTS: ChoiceFont[] = ['inter', 'montserrat', 'bebas', 'playfair', 'syne', 'mono'];

export interface FontMeta {
  label: string;
  /** Short character note shown in the picker. */
  note: string;
  family: string;
  /** Size multiplier so every face reads at a similar size (Bebas Neue is condensed caps). */
  scale: number;
  /** Faces with a single weight (no synthetic bold). */
  fixedWeight?: number;
}

export const MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export const FONT_META: Record<ChoiceFont, FontMeta> = {
  inter: { label: 'Inter', note: 'Clean', family: '"Inter", ui-sans-serif, system-ui, sans-serif', scale: 1 },
  montserrat: { label: 'Montserrat', note: 'Modern', family: '"Montserrat", "Inter", sans-serif', scale: 1 },
  bebas: { label: 'Bebas Neue', note: 'Cinematic', family: '"Bebas Neue", "Inter", sans-serif', scale: 1.3, fixedWeight: 400 },
  playfair: { label: 'Playfair Display', note: 'Editorial', family: '"Playfair Display", Georgia, serif', scale: 1.05 },
  syne: { label: 'Syne', note: 'Creative', family: '"Syne", "Inter", sans-serif', scale: 1 },
  mono: { label: 'IBM Plex Mono', note: 'Technical', family: MONO, scale: 0.95 },
};

/** Metallic fills, picked in the panel's Color / Fill menu (Title scope), not in the Text effect list. */
export const METALLIC_EFFECTS: ChoiceTextEffect[] = ['brushedGold', 'liquidChrome', 'copperEmber', 'roseGold'];
/** Every stored value of `textEffect` (normalizeDesign validates against it): the effect list plus the metallics. */
export const TEXT_EFFECTS: ChoiceTextEffect[] = [
  'clean', 'cinemaGold', 'neonGlow', 'hardOutline', 'highlightWord', 'chromatic', 'goldExtrude', 'neonTube', ...METALLIC_EFFECTS,
];

export const TEXT_EFFECT_LABELS: Record<ChoiceTextEffect, string> = {
  clean: 'Clean',
  cinemaGold: 'Cinema Gold',
  neonGlow: 'Neon Glow',
  hardOutline: 'Hard Outline',
  highlightWord: 'Highlight Word',
  chromatic: 'Chromatic',
  goldExtrude: 'Gold Extrude',
  neonTube: 'Neon Tube',
  brushedGold: 'Brushed Gold',
  liquidChrome: 'Liquid Chrome',
  copperEmber: 'Copper Ember',
  roseGold: 'Rose Gold',
};

export const TRACKINGS: ChoiceTracking[] = ['tight', 'normal', 'wide', 'cinematic'];
/** Letter spacing of each tracking, in em. */
export const TRACKING_EM: Record<ChoiceTracking, number> = { tight: -0.02, normal: 0, wide: 0.06, cinematic: 0.18 };

/** Duration multiplier of each animation speed. */
export const SPEED_FACTOR: Record<ChoiceAnimationSpeed, number> = { slow: 1.6, normal: 1, fast: 0.6 };

// ── Image frames ──────────────────────────────────────────────────────────────────────────────────

/**
 * What every file in public/styles/ is (rules: .claude/skills/choice-frame-style). Canonical id = the file stem
 * without its `frame-` / `stamp-` prefix, in camelCase (frame-comic-blast.webp → comicBlast); `assetId` derives it
 * and FRAMES / STAMPS are keyed by it. `test` files are kept on disk but registered nowhere.
 */
export const STYLE_FILES = {
  frame: ['kinetic-brush', 'comic-burst', 'tactical-hud', 'hazard-tape', 'sticker-badge', 'glitch-hud', 'neon-bar', 'frame-comic-blast', 'frame-cyber-graffiti'],
  stamp: ['stamp-next-level', 'stamp-make-decision', 'stamp-escape-city', 'stamp-go-all-in', 'stamp-choose-path', 'stamp-do-not-enter', 'stamp-take-shot', 'victory-royale', 'danger-zone', 'boss-fight', 'do-it-now', 'final-round', 'take-the-risk', 'watch-this'],
  test: ['deneme'],
} as const;

/** Canonical id of a style file: `frame-comic-blast.webp` → `comicBlast`, `stamp-go-all-in.webp` → `goAllIn`. */
export const assetId = (file: string) =>
  file
    .replace(/\.webp$/, '')
    .replace(/^(frame|stamp)-/, '')
    .replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

export type FrameName =
  | 'kineticBrush'
  | 'comicBurst'
  | 'tacticalHud'
  | 'hazardTape'
  | 'stickerBadge'
  | 'glitchHud'
  | 'neonBar'
  | 'comicBlast'
  | 'cyberGraffiti';

/** Canvas size of every frame image in public/styles/ (transparent WebP, frame drawn in the middle). */
export const FRAME_CANVAS = { w: 1344, h: 756 } as const;

/** One shadow layer of a frame title, px on the 720 px frame. `color: 'accent'` = the design's accent colour. */
export interface FrameShadow {
  x: number;
  y: number;
  blur: number;
  color: string;
  alpha?: number;
}

/**
 * CapCut-style live typography of a blank frame (rules: .claude/skills/choice-frame-style). `fontFamily`,
 * `fontWeight`, `uppercase` and `letterSpacing` are the frame preset's defaults (traits.type / title weight) — the
 * user's own choice wins. Everything else is render-only and never stored.
 */
export interface FrameTextPreset {
  fontFamily: ChoiceFont;
  fontWeight: ChoiceWeight;
  uppercase: boolean;
  letterSpacing: ChoiceTracking;
  /** Slant of the title block in degrees (skewX(-deg)); 0 = upright. */
  skewDeg: number;
  /** Outline under the fill, px on the 720 px frame; 0 = none. */
  strokeWidth: number;
  strokeColor: string;
  /** Shadow layers, front to back (replace the plain soft title shadow). */
  shadows: FrameShadow[];
  /** Extra [vertical, horizontal] inset inside `safe`, px on the 720 px frame. */
  safePadding: [number, number];
  /** Base title size multiplier inside this frame (the stored size is unchanged). */
  fit: number;
  /** Long titles shrink (down to minScale × size) to stay within maxLines. */
  autoShrink: { minScale: number; maxLines: number };
  /** Colours below `minContrast` on the frame's surface are drawn in ink (title) / inkSoft (subtitle). */
  inkFallback: { ink: string; inkSoft: string; minContrast: number };
  /**
   * Optional gradient fill of the title glyphs: 2–3 #rrggbb stops, top → bottom, spread evenly. Render-only like the
   * rest of the recipe: it replaces the plain title colour while the frame is usable (the stored colour returns when
   * it is not), and a word with its own colour keeps it. Absent = flat title colour.
   */
  fill?: { stops: string[] };
}

export interface FrameMeta {
  /** File in public/styles/. */
  file: string;
  /** Visible frame box on the canvas as [x0, y0, x1, y1] fractions — the button covers exactly this box. */
  bar: [number, number, number, number];
  /** Empty area for the text inside the frame, same units — the live text is centred in it. */
  safe: [number, number, number, number];
  /** Colour of the frame's inside (#rrggbb), for the contrast fallback. */
  surface: string;
  textPreset: FrameTextPreset;
}

/** Measured from the images (1344 × 756); typography per the choice-frame-style skill. */
export const FRAMES: Record<FrameName, FrameMeta> = {
  // Blue brush band: tall condensed caps slammed on at a slant, hard drop + soft depth.
  kineticBrush: {
    file: 'kinetic-brush.webp',
    bar: [0.065, 0.254, 0.939, 0.743],
    safe: [0.164, 0.337, 0.841, 0.668],
    surface: '#0ea5e9',
    textPreset: {
      fontFamily: 'bebas', fontWeight: 700, uppercase: true, letterSpacing: 'normal', skewDeg: 6,
      strokeWidth: 0, strokeColor: '#0a0a0a',
      shadows: [{ x: 0, y: 3, blur: 0, color: '#0a0a0a', alpha: 0.45 }, { x: 0, y: 10, blur: 22, color: '#000000', alpha: 0.45 }],
      safePadding: [3, 8], fit: 0.68, autoShrink: { minScale: 0.6, maxLines: 2 },
      inkFallback: { ink: '#ffffff', inkSoft: '#e0f2fe', minContrast: 2.5 },
    },
  },
  // Comic panel (amber / red border, slanted): the Final Round recipe (STAMP_RECIPES.finalRound) fitted to it —
  // wide caps at a forward slant, a gold gradient over a dark maroon contour, a crimson 3D step and a warm glow.
  // Tighter fit than the stamp (the panel's text area is short) and a softer drop that stays on the dark panel.
  comicBurst: {
    file: 'comic-burst.webp',
    bar: [0.074, 0.245, 0.93, 0.747],
    safe: [0.171, 0.384, 0.841, 0.622],
    surface: '#1c1c1c',
    textPreset: {
      fontFamily: 'syne', fontWeight: 700, uppercase: true, letterSpacing: 'wide', skewDeg: 8,
      strokeWidth: 2, strokeColor: '#3b0a0a',
      shadows: [
        { x: 1, y: 1, blur: 0, color: '#991b1b' },
        { x: 2, y: 2, blur: 0, color: '#7f1d1d' },
        { x: 3, y: 3, blur: 0, color: '#5f1212' },
        { x: 0, y: 0, blur: 12, color: '#f59e0b', alpha: 0.4 },
        { x: 0, y: 6, blur: 12, color: '#000000', alpha: 0.45 },
      ],
      safePadding: [5, 10], fit: 0.88, autoShrink: { minScale: 0.62, maxLines: 2 },
      inkFallback: { ink: '#fbbf24', inkSoft: '#fcd34d', minContrast: 3 },
      fill: { stops: ['#fde68a', '#fbbf24', '#d97706'] },
    },
  },
  // Instrument read-out: upright mono caps, wide tracking, faint accent phosphor glow.
  tacticalHud: {
    file: 'tactical-hud.webp',
    bar: [0.095, 0.185, 0.904, 0.813],
    safe: [0.149, 0.258, 0.848, 0.741],
    surface: '#0b0f17',
    textPreset: {
      fontFamily: 'mono', fontWeight: 600, uppercase: true, letterSpacing: 'wide', skewDeg: 0,
      strokeWidth: 0, strokeColor: '#0a0a0a',
      shadows: [{ x: 0, y: 0, blur: 8, color: 'accent', alpha: 0.55 }, { x: 0, y: 1, blur: 2, color: '#000000', alpha: 0.8 }],
      safePadding: [4, 12], fit: 0.92, autoShrink: { minScale: 0.7, maxLines: 2 },
      inkFallback: { ink: '#f8fafc', inkSoft: '#cbd5e1', minContrast: 3 },
    },
  },
  // Warning tape: bold slanted caps, black outline and hard shadow.
  hazardTape: {
    file: 'hazard-tape.webp',
    bar: [0.071, 0.258, 0.934, 0.741],
    safe: [0.171, 0.357, 0.826, 0.661],
    surface: '#161616',
    textPreset: {
      fontFamily: 'montserrat', fontWeight: 700, uppercase: true, letterSpacing: 'wide', skewDeg: 8,
      strokeWidth: 1.6, strokeColor: '#000000',
      shadows: [{ x: 3, y: 3, blur: 0, color: '#000000' }, { x: 0, y: 6, blur: 16, color: '#000000', alpha: 0.5 }],
      safePadding: [5, 10], fit: 0.9, autoShrink: { minScale: 0.65, maxLines: 2 },
      inkFallback: { ink: '#ffffff', inkSoft: '#d9f99d', minContrast: 3 },
    },
  },
  // Sticker badge: chunky caps, thick black outline and a hard sticker shadow.
  stickerBadge: {
    file: 'sticker-badge.webp',
    bar: [0.099, 0.258, 0.915, 0.767],
    safe: [0.186, 0.37, 0.804, 0.635],
    surface: '#000000',
    textPreset: {
      fontFamily: 'montserrat', fontWeight: 700, uppercase: true, letterSpacing: 'normal', skewDeg: 3,
      strokeWidth: 2, strokeColor: '#0a0a0a',
      shadows: [{ x: 3, y: 4, blur: 0, color: '#0a0a0a' }],
      safePadding: [6, 8], fit: 1, autoShrink: { minScale: 0.65, maxLines: 2 },
      inkFallback: { ink: '#ffffff', inkSoft: '#fde047', minContrast: 3 },
    },
  },
  // Glitch panel: geometric caps with red / cyan channel splits.
  glitchHud: {
    file: 'glitch-hud.webp',
    bar: [0.078, 0.294, 0.923, 0.698],
    safe: [0.193, 0.354, 0.811, 0.646],
    surface: '#0a0614',
    textPreset: {
      fontFamily: 'syne', fontWeight: 700, uppercase: true, letterSpacing: 'wide', skewDeg: 0,
      strokeWidth: 0, strokeColor: '#0a0a0a',
      shadows: [
        { x: -2, y: 0, blur: 0, color: '#ff285a', alpha: 0.7 },
        { x: 2, y: 0, blur: 0, color: '#00e5ff', alpha: 0.7 },
        { x: 0, y: 2, blur: 10, color: '#000000', alpha: 0.6 },
      ],
      safePadding: [2, 10], fit: 0.85, autoShrink: { minScale: 0.65, maxLines: 2 },
      inkFallback: { ink: '#ffffff', inkSoft: '#a5f3fc', minContrast: 3 },
    },
  },
  // Recipe from the Take the Risk! stamp: heavy italic caps as lit tubes, a dark rim with a hard step, white core and
  // a widening accent glow. The lime → yellow gradient needs `fill`: the preset's title colour is its middle stop.
  // fill: ['#d9f99d', '#bef264', '#facc15']
  neonBar: {
    file: 'neon-bar.webp',
    bar: [0.103, 0.242, 0.899, 0.757],
    safe: [0.141, 0.284, 0.856, 0.714],
    surface: '#0d1426',
    textPreset: {
      fontFamily: 'montserrat', fontWeight: 700, uppercase: true, letterSpacing: 'normal', skewDeg: 10,
      strokeWidth: 1.5, strokeColor: '#0f172a',
      shadows: [
        { x: 0, y: 0, blur: 2, color: '#ffffff', alpha: 0.85 },
        { x: 2, y: 2, blur: 0, color: '#0b1220', alpha: 0.9 },
        { x: 0, y: 0, blur: 6, color: 'accent', alpha: 0.9 },
        { x: 0, y: 0, blur: 14, color: 'accent', alpha: 0.6 },
        { x: 0, y: 0, blur: 28, color: 'accent', alpha: 0.35 },
      ],
      safePadding: [4, 12], fit: 0.92, autoShrink: { minScale: 0.65, maxLines: 2 },
      inkFallback: { ink: '#bef264', inkSoft: '#c4b5fd', minContrast: 3 },
    },
  },
  // Comic explosion panel (maroon inside, burst on the left, chevrons on the right): outlined condensed caps.
  comicBlast: {
    file: 'frame-comic-blast.webp',
    bar: [0.083, 0.246, 0.914, 0.758],
    safe: [0.32, 0.35, 0.73, 0.66],
    surface: '#3a1416',
    textPreset: {
      fontFamily: 'bebas', fontWeight: 700, uppercase: true, letterSpacing: 'wide', skewDeg: 5,
      strokeWidth: 2.4, strokeColor: '#0a0a0a',
      shadows: [{ x: 3, y: 3, blur: 0, color: '#0a0a0a' }, { x: 0, y: 0, blur: 18, color: 'accent', alpha: 0.4 }],
      safePadding: [6, 8], fit: 0.95, autoShrink: { minScale: 0.62, maxLines: 2 },
      inkFallback: { ink: '#ffffff', inkSoft: '#fde68a', minContrast: 3 },
    },
  },
  // Street graffiti panel (black inside, spray arrows on the left, neon chevrons on the right): slanted caps, neon rim.
  cyberGraffiti: {
    file: 'frame-cyber-graffiti.webp',
    bar: [0.075, 0.235, 0.912, 0.78],
    safe: [0.3, 0.34, 0.735, 0.67],
    surface: '#111114',
    textPreset: {
      fontFamily: 'montserrat', fontWeight: 700, uppercase: true, letterSpacing: 'normal', skewDeg: 4,
      strokeWidth: 0, strokeColor: '#0a0a0a',
      shadows: [
        { x: 0, y: 0, blur: 2, color: '#ffffff', alpha: 0.7 },
        { x: 0, y: 0, blur: 12, color: 'accent', alpha: 0.6 },
        { x: 3, y: 3, blur: 0, color: '#000000', alpha: 0.9 },
      ],
      safePadding: [3, 8], fit: 0.92, autoShrink: { minScale: 0.65, maxLines: 2 },
      inkFallback: { ink: '#ffffff', inkSoft: '#d9f99d', minContrast: 3 },
    },
  },
};

/**
 * Live-typography recipes read from stamps (choice-frame-style skill, "Stamp → live textPreset"), kept for a blank
 * frame that does not exist yet. Not wired to any frame or preset, so nothing renders them; they are static code,
 * not stored, so the v10 format and undo / redo are untouched. To use one, put it on a frame's `textPreset` and
 * give that frame's preset the title colour noted with it.
 */
export const STAMP_RECIPES: Partial<Record<StampName, FrameTextPreset>> = {
  // Final Round: wide caps at a forward slant, a gold gradient over a dark maroon contour and a crimson 3D step.
  // A preset using it should take the gradient's middle stop, #fbbf24, as its title colour (the look without the
  // frame image, and the ink of the low-contrast outline).
  finalRound: {
    fontFamily: 'syne', fontWeight: 700, uppercase: true, letterSpacing: 'wide', skewDeg: 8,
    strokeWidth: 2, strokeColor: '#3b0a0a',
    shadows: [
      { x: 1, y: 1, blur: 0, color: '#991b1b' },
      { x: 2, y: 2, blur: 0, color: '#7f1d1d' },
      { x: 3, y: 3, blur: 0, color: '#5f1212' },
      { x: 0, y: 0, blur: 14, color: '#f59e0b', alpha: 0.35 },
      { x: 0, y: 8, blur: 16, color: '#000000', alpha: 0.5 },
    ],
    safePadding: [5, 12], fit: 0.88, autoShrink: { minScale: 0.65, maxLines: 2 },
    inkFallback: { ink: '#fbbf24', inkSoft: '#fde68a', minContrast: 3 },
    fill: { stops: ['#fde68a', '#fbbf24', '#d97706'] },
  },
  // Take the Risk!: heavy italic caps as lit tubes, a dark rim with a hard step, a white core and a widening accent
  // glow, filled lime → yellow. The Neon Bar frame wears the same recipe without the gradient (its own look).
  takeTheRisk: {
    fontFamily: 'montserrat', fontWeight: 700, uppercase: true, letterSpacing: 'normal', skewDeg: 10,
    strokeWidth: 1.5, strokeColor: '#0f172a',
    shadows: [
      { x: 0, y: 0, blur: 2, color: '#ffffff', alpha: 0.85 },
      { x: 2, y: 2, blur: 0, color: '#0b1220', alpha: 0.9 },
      { x: 0, y: 0, blur: 6, color: 'accent', alpha: 0.9 },
      { x: 0, y: 0, blur: 14, color: 'accent', alpha: 0.6 },
      { x: 0, y: 0, blur: 28, color: 'accent', alpha: 0.35 },
    ],
    safePadding: [4, 12], fit: 0.92, autoShrink: { minScale: 0.65, maxLines: 2 },
    inkFallback: { ink: '#bef264', inkSoft: '#c4b5fd', minContrast: 3 },
    fill: { stops: ['#d9f99d', '#bef264', '#facc15'] },
  },
};

/**
 * A metal look: a banded top → bottom gradient (a bright band near the middle reads as polished metal), a thin dark
 * contour and a soft drop. Only the letter fields are used; the rest are inert defaults.
 */
const metal = (stops: string[], strokeColor: string, glow?: string): FrameTextPreset => ({
  fontFamily: 'inter', fontWeight: 700, uppercase: false, letterSpacing: 'normal', skewDeg: 0,
  strokeWidth: 1.2, strokeColor,
  shadows: [
    { x: 0, y: 1, blur: 0, color: strokeColor, alpha: 0.9 },
    ...(glow ? [{ x: 0, y: 0, blur: 10, color: glow, alpha: 0.35 }] : []),
    { x: 0, y: 4, blur: 8, color: '#000000', alpha: 0.45 },
  ],
  safePadding: [2, 8], fit: 1, autoShrink: { minScale: 0.65, maxLines: 2 },
  inkFallback: { ink: stops[Math.floor(stops.length / 2)], inkSoft: '#e5e7eb', minContrast: 3 },
  fill: { stops },
});

/**
 * Text effects that wear a recipe on any title, framed or not: its gradient `fill`, contour and shadows (drawn by
 * `gradientFill` in ChoiceButtons). Only the look of the letters: a recipe's font, slant, padding and fit stay with
 * frames, so the user's Typography choices are kept. Stamp looks come from STAMP_RECIPES; metallics are defined here.
 */
export const TEXT_EFFECT_RECIPES: Partial<Record<ChoiceTextEffect, FrameTextPreset>> = {
  goldExtrude: STAMP_RECIPES.finalRound,
  neonTube: STAMP_RECIPES.takeTheRisk,
  brushedGold: metal(['#fff7d6', '#f2d27a', '#b8862f', '#f6dc8e', '#8a5a14'], '#3d2606', '#f5c451'),
  liquidChrome: metal(['#ffffff', '#d7dde4', '#7b8794', '#eef2f6', '#4b5563'], '#111827', '#cbd5e1'),
  copperEmber: metal(['#ffe1c7', '#f0a36b', '#b4532a', '#f7b483', '#6b2a12'], '#2a0f05', '#fb923c'),
  roseGold: metal(['#fff1ec', '#f4c2b5', '#c98273', '#f7d3c8', '#8c4a3f'], '#3b1712', '#fda4af'),
};

/** Preset defaults brought by a frame's recipe (font, caps, tracking; the title weight is set in PRESET_DESIGNS). */
const frameType = (f: FrameName): Partial<Pick<ChoiceDesign, 'font' | 'uppercase' | 'tracking'>> => {
  const t = FRAMES[f].textPreset;
  return { font: t.fontFamily, uppercase: t.uppercase, tracking: t.letterSpacing };
};
const frameWeight = (f: FrameName) => FRAMES[f].textPreset.fontWeight;

// ── Stamps (ready-made choice graphics with their own words) ─────────────────────────────────────

export type StampName =
  | 'nextLevel'
  | 'makeDecision'
  | 'escapeCity'
  | 'goAllIn'
  | 'choosePath'
  | 'doNotEnter'
  | 'takeShot'
  | 'victoryRoyale'
  | 'dangerZone'
  | 'bossFight'
  | 'doItNow'
  | 'finalRound'
  | 'takeTheRisk'
  | 'watchThis';

export interface StampMeta {
  file: string;
  /** What the stamp says (picker name). The choice's own title stays its accessible name. */
  label: string;
  /** Solid body of the graphic on the 1344 × 756 canvas (measured, alpha > 200) — the clickable button box. */
  bar: [number, number, number, number];
}

/** Per choice (`Choice.stamp`): the stamp image replaces the drawn button; a stamp that cannot load falls back to it. */
export const STAMPS: Record<StampName, StampMeta> = {
  nextLevel: { file: 'stamp-next-level.webp', label: 'Proceed to Next Level', bar: [0.171, 0.241, 0.89, 0.796] },
  makeDecision: { file: 'stamp-make-decision.webp', label: 'Make Your Decision', bar: [0.172, 0.179, 0.857, 0.858] },
  escapeCity: { file: 'stamp-escape-city.webp', label: 'Escape the City', bar: [0.178, 0.185, 0.833, 0.808] },
  goAllIn: { file: 'stamp-go-all-in.webp', label: 'Go All In', bar: [0.061, 0.184, 0.923, 0.813] },
  choosePath: { file: 'stamp-choose-path.webp', label: 'Choose the Dangerous Path', bar: [0.136, 0.108, 0.859, 0.893] },
  doNotEnter: { file: 'stamp-do-not-enter.webp', label: 'Do Not Enter', bar: [0.132, 0.13, 0.877, 0.878] },
  takeShot: { file: 'stamp-take-shot.webp', label: 'Take the Shot', bar: [0.162, 0.136, 0.856, 0.874] },
  // Added as fixed graphics on request (no stamp- prefix; ids still follow assetId). Live text stays off.
  victoryRoyale: { file: 'victory-royale.webp', label: 'Victory Royale', bar: [0.139, 0.159, 0.862, 0.849] },
  dangerZone: { file: 'danger-zone.webp', label: 'Danger Zone', bar: [0.074, 0.156, 0.961, 0.844] },
  bossFight: { file: 'boss-fight.webp', label: 'Boss Fight', bar: [0.177, 0.144, 0.815, 0.885] },
  doItNow: { file: 'do-it-now.webp', label: 'Do It Now!', bar: [0.206, 0.13, 0.819, 0.87] },
  finalRound: { file: 'final-round.webp', label: 'Final Round', bar: [0.103, 0.163, 0.913, 0.86] },
  takeTheRisk: { file: 'take-the-risk.webp', label: 'Take the Risk!', bar: [0.119, 0.118, 0.891, 0.905] },
  watchThis: { file: 'watch-this.webp', label: 'Watch This!', bar: [0.153, 0.159, 0.859, 0.86] },
};
export const STAMP_NAMES = Object.keys(STAMPS) as StampName[];
// Saved choices with a stamp that is no longer registered (the removed 'deneme' test) lose it on load → text button.
export const isStamp = (v: unknown): v is StampName => typeof v === 'string' && Object.hasOwn(STAMPS, v);

// Dev guard: registry keys must be the canonical ids of their files.
if (import.meta.env.DEV) {
  for (const [id, m] of [...Object.entries(FRAMES), ...Object.entries(STAMPS)]) {
    if (assetId(m.file) !== id) console.warn(`choiceDesign: "${m.file}" is registered as "${id}", expected "${assetId(m.file)}"`);
  }
}

/** Look of each preset beyond the editable values. */
export interface PresetTraits {
  /** Image frame drawn behind the text (public/styles/); the rest of the traits are the fallback if it fails to load. */
  frame?: FrameName;
  /** Backdrop blur in px on a 720 px tall frame (0 = none). */
  blur: number;
  /** Thin inset highlight along the top edge (glass). */
  highlight: boolean;
  /** "Choose what happens next" prompt (the original Preview look). */
  prompt: boolean;
  /** Number key badges (1–4). */
  numbers: boolean;
  /** Arrow at the end; it slides 4 px on hover. */
  arrow: boolean;
  image: boolean;
  /** 3 px accent rail on the left edge. */
  rail: boolean;
  /** No surface: a thin line under the text that fills left → right in the accent colour on hover. */
  underline: boolean;
  /** Small 01 / 02 badge before the text. */
  badge: boolean;
  /** Whether the accent colour is used (shows the Accent control). */
  accent: boolean;
  /** No box: no surface, border or shadow (the text sits on the picture). */
  bare: boolean;
  /** Padding [vertical, horizontal] in px on a 720 px tall frame (else the default). */
  pad?: [number, number];
  /** Thin film-strip lines above and below (Anamorphic Bar). */
  bars: boolean;
  /** L-shaped crop marks in the four corners (35mm Analog). */
  corners: boolean;
  /** Soft dark smoke behind the text (Velvet Vignette). */
  smoke: boolean;
  /** Hover fills the frame white and turns the text black (Ghost Frame). */
  fillHover: boolean;
  /** Skewed marker band behind the highlighted word + strong drop shadow (Kinetic Poster). */
  marker: boolean;
  /** Tilted label that straightens on hover, with a hard offset shadow (Sticker Tag). */
  tilt: boolean;
  /** Two-part block: accent number cell + dark text area (Duotone Block). */
  duo: boolean;
  /** Target scene thumbnail as the card background (Split Media Preview). */
  mediaBg: boolean;
  /** Line above the title: a small 01 badge, or a monospace NAV // 01 read-out. */
  header?: 'badge' | 'nav';
  /** Pulsing live dot on the left (Signal Badge). */
  pulse: boolean;
  /** Fine grid on the surface + accent line (Radar Glass). */
  grid: boolean;
  /** Tactical HUD: SVG corner brackets, grid + scanlines, reticle + live dot, waveform, scanner-line entrance. */
  hud: boolean;
  /** Backdrop saturation with the blur (1 = none). */
  saturate: number;
  /**
   * Surface fill: `glass` = vertical gradient from the background colour + 1 px top light + soft depth shadow;
   * `frost` = milky white glass (Daylight Frost); `flat` = the plain colour (Classic, Editorial, ink, sticker).
   */
  fill: 'glass' | 'frost' | 'flat';
  /** Soft outer glow on hover: white, or gold when the title uses Cinema Gold. */
  glow?: 'white' | 'auto';
  /** The style's own title shadow as [y, blur, alpha] in px on a 720 px frame (bare styles). */
  textShadow?: [number, number, number];
  /** Typography the preset brings with it when chosen. */
  type?: Partial<Pick<ChoiceDesign, 'font' | 'uppercase' | 'tracking' | 'textEffect'>>;
}

const T = (t: Partial<PresetTraits>): PresetTraits => ({
  blur: 0,
  highlight: false,
  prompt: false,
  numbers: false,
  arrow: false,
  image: false,
  rail: false,
  underline: false,
  badge: false,
  accent: false,
  bare: false,
  bars: false,
  corners: false,
  smoke: false,
  fillHover: false,
  marker: false,
  tilt: false,
  duo: false,
  mediaBg: false,
  pulse: false,
  grid: false,
  hud: false,
  saturate: 1.4,
  fill: 'glass',
  ...t,
});

export const PRESET_TRAITS: Record<ChoicePreset, PresetTraits> = {
  // Classic keeps the original look exactly (projects saved before Choice Design).
  classic: T({ blur: 16, prompt: true, numbers: true, saturate: 1, fill: 'flat' }),
  cinemaGlass: T({ blur: 18, highlight: true, glow: 'auto' }),
  editorial: T({ arrow: true, fill: 'flat' }),
  imageCards: T({ blur: 18, highlight: true, image: true }),
  obsidianGlass: T({ blur: 18, highlight: true, arrow: true, glow: 'auto' }),
  minimalLine: T({ underline: true, bare: true, arrow: true, accent: true, textShadow: [2, 10, 0.6] }),
  accentRail: T({ blur: 18, highlight: true, rail: true, accent: true }),
  numberedPill: T({ blur: 18, highlight: true, badge: true, arrow: true, accent: true }),
  daylightFrost: T({ blur: 20, saturate: 1.6, highlight: true, arrow: true, fill: 'frost' }),
  anamorphicBar: T({ bare: true, bars: true, pad: [16, 14], textShadow: [2, 14, 0.6], type: { uppercase: true, tracking: 'cinematic' } }),
  velvetVignette: T({ bare: true, smoke: true, pad: [24, 36], textShadow: [2, 16, 0.8] }),
  analog35: T({ bare: true, corners: true, pad: [17, 22], textShadow: [2, 10, 0.75], type: { font: 'mono' } }),
  ghostFrame: T({ blur: 6, saturate: 1, fillHover: true, arrow: true, glow: 'white', fill: 'flat' }),
  monochromeInk: T({ arrow: true, fill: 'flat' }),
  kineticPoster: T({ frame: 'kineticBrush', bare: true, marker: true, accent: true, pad: [8, 8], textShadow: [6, 24, 0.85], type: frameType('kineticBrush') }),
  stickerTag: T({ frame: 'stickerBadge', tilt: true, fill: 'flat', type: frameType('stickerBadge') }),
  duotoneBlock: T({ blur: 18, duo: true, accent: true, arrow: true }),
  splitMedia: T({ blur: 18, highlight: true, mediaBg: true, header: 'badge', arrow: true, accent: true }),
  cockpitTelemetry: T({ frame: 'tacticalHud', blur: 18, highlight: true, header: 'nav', hud: true, accent: true, type: frameType('tacticalHud') }),
  signalBadge: T({ blur: 18, highlight: true, pulse: true, accent: true, arrow: true }),
  radarGlass: T({ blur: 18, highlight: true, grid: true, accent: true }),
  // Image-frame styles; the traits after `frame` are the CSS look used if the image cannot load.
  comicBurst: T({ frame: 'comicBurst', fill: 'flat', accent: true, type: frameType('comicBurst') }),
  hazardTape: T({ frame: 'hazardTape', fill: 'flat', accent: true, type: frameType('hazardTape') }),
  glitchHud: T({ frame: 'glitchHud', blur: 18, highlight: true, accent: true, type: frameType('glitchHud') }),
  neonBar: T({ frame: 'neonBar', blur: 18, highlight: true, grid: true, accent: true, type: frameType('neonBar') }),
  comicBlast: T({ frame: 'comicBlast', fill: 'flat', accent: true, type: frameType('comicBlast') }),
  cyberGraffiti: T({ frame: 'cyberGraffiti', blur: 18, highlight: true, accent: true, type: frameType('cyberGraffiti') }),
};

const base = {
  position: 'bottom',
  layout: 'row',
  animation: 'slideUp',
  textAnimation: 'instant',
  animationSpeed: 'normal',
  stagger: 0.07,
  accent: '#3B82F6',
  font: 'inter',
  textEffect: 'clean',
  tracking: 'normal',
  uppercase: false,
  kicker: '',
  // Hovering one choice dims the others (projects saved before v10 keep it off, see normalizeDesign).
  focusDimming: true,
  timerSeconds: 0,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  spacing: 1,
} as const;

const dark = (s: { title?: Partial<ChoiceTextStyle>; subtitle?: Partial<ChoiceTextStyle> } = {}) => ({
  title: { size: 18, weight: 600 as ChoiceWeight, color: '#fafafa', align: 'left' as ChoiceAlign, ...s.title },
  subtitle: { size: 13, weight: 400 as ChoiceWeight, color: '#a1a1aa', align: 'left' as ChoiceAlign, ...s.subtitle },
});

export const PRESET_DESIGNS: Record<ChoicePreset, ChoiceDesign> = {
  // The look choices had before Choice Design (white glass, 15 px medium text).
  classic: {
    ...base,
    preset: 'classic',
    title: { size: 15, weight: 500, color: '#ffffff', align: 'left' },
    subtitle: { size: 12, weight: 400, color: '#d4d4d8', align: 'left' },
    background: '#ffffff',
    opacity: 0.1,
    border: '#ffffff',
    borderOpacity: 0.2,
    borderWidth: 1,
    radius: 16,
    bottomScrim: true,
    focusDimming: false,
  },
  cinemaGlass: {
    ...base,
    preset: 'cinemaGlass',
    title: { size: 19, weight: 600, color: '#ffffff', align: 'center' },
    subtitle: { size: 13, weight: 400, color: '#d4d4d8', align: 'center' },
    background: '#12161c',
    opacity: 0.82,
    border: '#ffffff',
    borderOpacity: 0.18,
    borderWidth: 1,
    radius: 12,
    bottomScrim: true,
  },
  editorial: {
    ...base,
    preset: 'editorial',
    title: { size: 19, weight: 600, color: '#14213d', align: 'left' },
    subtitle: { size: 13, weight: 400, color: '#4a5468', align: 'left' },
    background: '#f4f1ea',
    opacity: 0.97,
    border: '#14213d',
    borderOpacity: 0,
    borderWidth: 0,
    radius: 4,
    bottomScrim: false,
  },
  imageCards: {
    ...base,
    preset: 'imageCards',
    title: { size: 17, weight: 600, color: '#ffffff', align: 'left' },
    subtitle: { size: 13, weight: 400, color: '#a1a1aa', align: 'left' },
    background: '#111114',
    opacity: 0.9,
    border: '#ffffff',
    borderOpacity: 0.12,
    borderWidth: 1,
    radius: 12,
    bottomScrim: true,
  },
  obsidianGlass: {
    ...base,
    preset: 'obsidianGlass',
    title: { size: 18, weight: 600, color: '#fafafa', align: 'left' },
    subtitle: { size: 13, weight: 400, color: '#a1a1aa', align: 'left' },
    background: '#0e1218',
    opacity: 0.84,
    border: '#ffffff',
    borderOpacity: 0.18,
    borderWidth: 1,
    radius: 14,
    textAnimation: 'blurIn',
    bottomScrim: true,
  },
  minimalLine: {
    ...base,
    preset: 'minimalLine',
    title: { size: 21, weight: 500, color: '#fafafa', align: 'left' },
    subtitle: { size: 13, weight: 400, color: '#d4d4d8', align: 'left' },
    background: '#000000',
    opacity: 0,
    // The resting line under the text (no box border on this preset).
    border: '#ffffff',
    borderOpacity: 0.3,
    borderWidth: 1,
    radius: 0,
    textAnimation: 'slideMask',
    bottomScrim: true,
  },
  accentRail: {
    ...base,
    preset: 'accentRail',
    title: { size: 18, weight: 600, color: '#fafafa', align: 'left' },
    subtitle: { size: 13, weight: 400, color: '#a1a1aa', align: 'left' },
    background: '#0c0c10',
    opacity: 0.82,
    border: '#ffffff',
    borderOpacity: 0.08,
    borderWidth: 1,
    radius: 10,
    textAnimation: 'wordReveal',
    bottomScrim: true,
  },
  numberedPill: {
    ...base,
    preset: 'numberedPill',
    title: { size: 18, weight: 600, color: '#fafafa', align: 'left' },
    subtitle: { size: 13, weight: 400, color: '#a1a1aa', align: 'left' },
    background: '#111114',
    opacity: 0.84,
    border: '#ffffff',
    borderOpacity: 0.1,
    borderWidth: 1,
    radius: 32,
    textAnimation: 'fade',
    bottomScrim: true,
  },
  daylightFrost: {
    ...base,
    preset: 'daylightFrost',
    ...dark({ title: { color: '#111827' }, subtitle: { color: '#4b5563' } }),
    background: '#ffffff',
    opacity: 0.86,
    border: '#ffffff',
    borderOpacity: 0.95,
    borderWidth: 1,
    radius: 14,
    bottomScrim: false,
  },
  anamorphicBar: {
    ...base,
    preset: 'anamorphicBar',
    ...dark({ title: { size: 17, weight: 500, align: 'center' }, subtitle: { size: 12, align: 'center', color: '#d4d4d8' } }),
    background: '#000000',
    opacity: 0,
    border: '#ffffff',
    borderOpacity: 0.65,
    borderWidth: 1,
    radius: 0,
    textAnimation: 'tracking',
    bottomScrim: true,
  },
  velvetVignette: {
    ...base,
    preset: 'velvetVignette',
    ...dark({ title: { size: 22, align: 'center' }, subtitle: { align: 'center', color: '#d4d4d8' } }),
    background: '#000000',
    opacity: 0,
    border: '#ffffff',
    borderOpacity: 0,
    borderWidth: 0,
    radius: 0,
    textAnimation: 'blurIn',
    bottomScrim: false,
  },
  analog35: {
    ...base,
    preset: 'analog35',
    ...dark({ title: { size: 17, weight: 500, color: '#f5f0e1' }, subtitle: { size: 12, color: '#d6cfbd' } }),
    background: '#000000',
    opacity: 0,
    border: '#f5f0e1',
    borderOpacity: 0.75,
    borderWidth: 1.5,
    radius: 0,
    textAnimation: 'typewriter',
    bottomScrim: true,
  },
  ghostFrame: {
    ...base,
    preset: 'ghostFrame',
    ...dark({ title: { weight: 500, color: '#ffffff' }, subtitle: { color: '#e4e4e7' } }),
    background: '#000000',
    opacity: 0,
    border: '#ffffff',
    borderOpacity: 0.75,
    borderWidth: 1,
    radius: 2,
    bottomScrim: true,
  },
  monochromeInk: {
    ...base,
    preset: 'monochromeInk',
    ...dark({ title: { weight: 700, color: '#ffffff' }, subtitle: { color: '#d4d4d8' } }),
    background: '#000000',
    opacity: 0.92,
    border: '#ffffff',
    borderOpacity: 1,
    borderWidth: 1.5,
    radius: 0,
    bottomScrim: true,
  },
  kineticPoster: {
    ...base,
    preset: 'kineticPoster',
    ...dark({ title: { size: 38, weight: frameWeight('kineticBrush'), color: '#ffffff' }, subtitle: { size: 13, weight: 600, color: '#f4f4f5' } }),
    background: '#000000',
    opacity: 0,
    border: '#ffffff',
    borderOpacity: 0,
    borderWidth: 0,
    radius: 0,
    accent: '#F59E0B',
    textAnimation: 'slam',
    bottomScrim: true,
  },
  stickerTag: {
    ...base,
    preset: 'stickerTag',
    ...dark({ title: { weight: frameWeight('stickerBadge'), color: '#0a0a0a' }, subtitle: { weight: 500, color: '#3f3f46' } }),
    background: '#fde047',
    opacity: 1,
    border: '#0a0a0a',
    borderOpacity: 1,
    borderWidth: 2,
    radius: 6,
    textAnimation: 'pop',
    bottomScrim: false,
  },
  duotoneBlock: {
    ...base,
    preset: 'duotoneBlock',
    ...dark(),
    background: '#0d1117',
    opacity: 0.9,
    accent: '#0EA5E9',
    border: '#ffffff',
    borderOpacity: 0.08,
    borderWidth: 1,
    radius: 10,
    bottomScrim: true,
  },
  splitMedia: {
    ...base,
    preset: 'splitMedia',
    ...dark({ title: { size: 19, weight: 700 }, subtitle: { color: '#c4c4cc' } }),
    background: '#0a0e14',
    opacity: 0.72,
    border: '#ffffff',
    borderOpacity: 0.12,
    borderWidth: 1,
    radius: 14,
    bottomScrim: true,
  },
  cockpitTelemetry: {
    ...base,
    preset: 'cockpitTelemetry',
    ...dark({ title: { size: 17, weight: frameWeight('tacticalHud') } }),
    background: '#07090c',
    opacity: 0.8,
    border: '#ffffff',
    borderOpacity: 0.14,
    borderWidth: 1,
    radius: 2,
    accent: '#38bdf8',
    textAnimation: 'typewriter',
    bottomScrim: true,
  },
  signalBadge: {
    ...base,
    preset: 'signalBadge',
    ...dark({ title: { size: 17 } }),
    background: '#0b0b0f',
    opacity: 0.84,
    border: '#ffffff',
    borderOpacity: 0.1,
    borderWidth: 1,
    radius: 8,
    accent: '#22c55e',
    bottomScrim: true,
  },
  radarGlass: {
    ...base,
    preset: 'radarGlass',
    ...dark({ title: { size: 17 } }),
    background: '#06121a',
    opacity: 0.62,
    border: '#38bdf8',
    borderOpacity: 0.3,
    borderWidth: 1,
    radius: 6,
    accent: '#38bdf8',
    textAnimation: 'fade',
    bottomScrim: true,
  },
  comicBurst: {
    ...base,
    preset: 'comicBurst',
    ...dark({ title: { size: 24, weight: frameWeight('comicBurst'), color: '#fbbf24', align: 'center' }, subtitle: { size: 13, weight: 600, align: 'center', color: '#fcd34d' } }),
    background: '#1c1c1c',
    opacity: 0.95,
    border: '#f59e0b',
    borderOpacity: 1,
    borderWidth: 3,
    radius: 2,
    accent: '#f59e0b',
    textAnimation: 'pop',
    bottomScrim: true,
  },
  hazardTape: {
    ...base,
    preset: 'hazardTape',
    ...dark({ title: { size: 18, weight: frameWeight('hazardTape'), align: 'center' }, subtitle: { size: 12, weight: 500, align: 'center', color: '#d9f99d' } }),
    background: '#161616',
    opacity: 0.95,
    border: '#d4f41c',
    borderOpacity: 1,
    borderWidth: 3,
    radius: 2,
    accent: '#d4f41c',
    textAnimation: 'slam',
    bottomScrim: true,
  },
  glitchHud: {
    ...base,
    preset: 'glitchHud',
    ...dark({ title: { size: 18, weight: frameWeight('glitchHud'), align: 'center' }, subtitle: { size: 12, align: 'center', color: '#a5f3fc' } }),
    background: '#0a0614',
    opacity: 0.85,
    border: '#ec4899',
    borderOpacity: 0.7,
    borderWidth: 1,
    radius: 6,
    accent: '#22d3ee',
    textAnimation: 'glitch',
    bottomScrim: true,
  },
  neonBar: {
    ...base,
    preset: 'neonBar',
    ...dark({ title: { size: 19, weight: frameWeight('neonBar'), color: '#bef264', align: 'center' }, subtitle: { size: 13, align: 'center', color: '#c4b5fd' } }),
    background: '#0d1426',
    opacity: 0.8,
    border: '#a855f7',
    borderOpacity: 0.7,
    borderWidth: 1,
    radius: 10,
    accent: '#38bdf8',
    textAnimation: 'neonFlicker',
    bottomScrim: true,
  },
  comicBlast: {
    ...base,
    preset: 'comicBlast',
    ...dark({ title: { size: 24, weight: frameWeight('comicBlast'), align: 'center' }, subtitle: { size: 13, weight: 600, align: 'center', color: '#fde68a' } }),
    background: '#2a0f10',
    opacity: 0.95,
    border: '#f97316',
    borderOpacity: 1,
    borderWidth: 3,
    radius: 2,
    accent: '#f97316',
    textAnimation: 'slam',
    bottomScrim: true,
  },
  cyberGraffiti: {
    ...base,
    preset: 'cyberGraffiti',
    ...dark({ title: { size: 20, weight: frameWeight('cyberGraffiti'), align: 'center' }, subtitle: { size: 13, align: 'center', color: '#d9f99d' } }),
    background: '#0b0b0f',
    opacity: 0.88,
    border: '#ec4899',
    borderOpacity: 0.8,
    borderWidth: 2,
    radius: 4,
    accent: '#a3e635',
    textAnimation: 'wave',
    bottomScrim: true,
  },
};

/** Design for new projects. Projects saved before Choice Design keep `classic`. */
export const DEFAULT_DESIGN = PRESET_DESIGNS.cinemaGlass;

/**
 * Switches preset: the look becomes the preset's, but the position, arrangement and animation settings the
 * user chose are kept, and so is the title typography (choice text, targets and transitions live on the choices and are never touched).
 */
export const applyPreset = (design: ChoiceDesign, preset: ChoicePreset): ChoiceDesign => {
  // Type the previous preset brought (and the user left as it was) goes back to the default when leaving it.
  const type = { font: design.font, textEffect: design.textEffect, tracking: design.tracking, uppercase: design.uppercase };
  const brought = PRESET_TRAITS[design.preset].type ?? {};
  for (const key of Object.keys(brought) as (keyof typeof type)[]) {
    if (type[key] === brought[key]) (type as Record<string, unknown>)[key] = base[key];
  }
  return {
    ...PRESET_DESIGNS[preset],
    kicker: design.kicker,
    focusDimming: design.focusDimming,
    timerSeconds: design.timerSeconds,
    position: design.position,
    offsetX: design.offsetX,
    offsetY: design.offsetY,
    scale: design.scale,
    spacing: design.spacing,
    layout: design.layout,
    animation: design.animation,
    textAnimation: design.textAnimation,
    animationSpeed: design.animationSpeed,
    stagger: design.stagger,
    ...type,
    // …unless the new preset brings its own type (Kinetic Poster, Anamorphic Bar, 35mm Analog).
    ...PRESET_TRAITS[preset].type,
  };
};

export const HEX = /^#[0-9a-f]{6}$/i;
export const safeColor = (c: string | undefined, fallback: string) => (c && HEX.test(c) ? c : fallback);

/** #rrggbb + opacity → rgba() */
export function rgba(hex: string, alpha: number) {
  const h = safeColor(hex, '#000000');
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.min(1, Math.max(0, alpha))})`;
}

const clampNum = (v: unknown, min: number, max: number, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;

const oneOf = <V extends string>(v: unknown, list: readonly V[], d: V): V => (list.includes(v as V) ? (v as V) : d);

const textStyle = (t: Partial<ChoiceTextStyle> | undefined, d: ChoiceTextStyle): ChoiceTextStyle => ({
  size: clampNum(t?.size, 8, 48, d.size),
  weight: ([400, 500, 600, 700] as const).includes(t?.weight as ChoiceWeight) ? (t!.weight as ChoiceWeight) : d.weight,
  color: safeColor(t?.color, d.color),
  align: oneOf(t?.align, ['left', 'center', 'right'] as const, d.align),
});

/** 0 = off, else a whole number of seconds from 3 to 30. */
export const normalizeTimer = (v: unknown, d = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? (v <= 0 ? 0 : Math.round(Math.min(30, Math.max(3, v)))) : d;

/** Fills missing / invalid fields from the preset (stored data is never trusted for CSS). */
export function normalizeDesign(d: Partial<ChoiceDesign> | undefined | null, fallback: ChoiceDesign = DEFAULT_DESIGN): ChoiceDesign {
  const preset = d?.preset && d.preset in PRESET_DESIGNS ? d.preset : fallback.preset;
  const p = d?.preset ? PRESET_DESIGNS[preset] : fallback;
  return {
    preset,
    title: textStyle(d?.title, p.title),
    subtitle: textStyle(d?.subtitle, p.subtitle),
    background: safeColor(d?.background, p.background),
    opacity: clampNum(d?.opacity, 0, 1, p.opacity),
    border: safeColor(d?.border, p.border),
    borderOpacity: clampNum(d?.borderOpacity, 0, 1, p.borderOpacity),
    borderWidth: clampNum(d?.borderWidth, 0, 6, p.borderWidth),
    radius: clampNum(d?.radius, 0, 40, p.radius),
    accent: safeColor(d?.accent, p.accent),
    position: oneOf(d?.position, ['bottom', 'center'] as const, p.position),
    layout: oneOf(d?.layout, ['row', 'column'] as const, p.layout),
    animation: oneOf(d?.animation, ['instant', 'fade', 'slideUp'] as const, p.animation),
    textAnimation: oneOf(d?.textAnimation, TEXT_ANIMATIONS, p.textAnimation),
    animationSpeed: oneOf(d?.animationSpeed, ['slow', 'normal', 'fast'] as const, p.animationSpeed),
    stagger: clampNum(d?.stagger, 0, 0.4, p.stagger),
    bottomScrim: typeof d?.bottomScrim === 'boolean' ? d.bottomScrim : p.bottomScrim,
    font: oneOf(d?.font, FONTS, p.font),
    textEffect: oneOf(d?.textEffect, TEXT_EFFECTS, p.textEffect),
    tracking: oneOf(d?.tracking, TRACKINGS, p.tracking),
    uppercase: typeof d?.uppercase === 'boolean' ? d.uppercase : p.uppercase,
    kicker: typeof d?.kicker === 'string' ? d.kicker.slice(0, 60) : p.kicker,
    // Stored designs without the field predate v10, when dimming did not exist: they stay off.
    focusDimming: typeof d?.focusDimming === 'boolean' ? d.focusDimming : d ? false : p.focusDimming,
    timerSeconds: normalizeTimer(d?.timerSeconds, p.timerSeconds),
    // Layout fields arrived after v10: a design without them is anchored at the style's size (no migration).
    offsetX: clampNum(d?.offsetX, -0.45, 0.45, 0),
    offsetY: clampNum(d?.offsetY, -0.45, 0.45, 0),
    scale: clampNum(d?.scale, 0.6, 1.6, 1),
    spacing: clampNum(d?.spacing, 0.5, 2.5, 1),
  };
}

// ── Rich title text ────────────────────────────────────────────────────────────────────────────

type CharStyle = Omit<RichRun, 'text'>;

export const runsText = (runs: RichRun[]) => runs.map((r) => r.text).join('');

const sameStyle = (a: CharStyle, b: CharStyle) => !!a.b === !!b.b && !!a.i === !!b.i && (a.color ?? '') === (b.color ?? '');

const styleOf = (r: RichRun): CharStyle => {
  const s: CharStyle = {};
  if (r.b) s.b = true;
  if (r.i) s.i = true;
  if (r.color && HEX.test(r.color)) s.color = r.color;
  return s;
};

/** Per-character styles of the runs. */
function chars(runs: RichRun[]): { ch: string; s: CharStyle }[] {
  return runs.flatMap((r) => [...r.text].map((ch) => ({ ch, s: styleOf(r) })));
}

/** Merges per-character styles back into the fewest runs. */
function merge(list: { ch: string; s: CharStyle }[]): RichRun[] {
  const out: RichRun[] = [];
  for (const { ch, s } of list) {
    const last = out[out.length - 1];
    if (last && sameStyle(styleOf(last), s)) last.text += ch;
    else out.push({ text: ch, ...s });
  }
  return out;
}

/** Cleans stored runs (drops unknown keys and invalid colours, merges neighbours). */
export const normalizeRuns = (runs: unknown): RichRun[] | undefined =>
  Array.isArray(runs)
    ? merge(chars(runs.filter((r): r is RichRun => !!r && typeof (r as RichRun).text === 'string')))
    : undefined;

/**
 * Keeps formatting while the plain text is edited: the changed middle part (between the common prefix and
 * suffix) is replaced, and typed characters take the style of the character before them.
 */
export function editRuns(runs: RichRun[], next: string): RichRun[] {
  const list = chars(runs);
  const prev = list.map((c) => c.ch);
  const nextChars = [...next];
  let start = 0;
  while (start < prev.length && start < nextChars.length && prev[start] === nextChars[start]) start++;
  let endPrev = prev.length;
  let endNext = nextChars.length;
  while (endPrev > start && endNext > start && prev[endPrev - 1] === nextChars[endNext - 1]) {
    endPrev--;
    endNext--;
  }
  const inherit = (list[start - 1] ?? list[endPrev] ?? { s: {} }).s;
  const inserted = nextChars.slice(start, endNext).map((ch) => ({ ch, s: { ...inherit } }));
  return merge([...list.slice(0, start), ...inserted, ...list.slice(endPrev)]);
}

export type RunFormat = { b: boolean } | { i: boolean } | { color: string | null };

/** Applies bold / italic / colour to characters [from, to) of the title (in code points). */
export function formatRuns(runs: RichRun[], from: number, to: number, format: RunFormat): RichRun[] {
  const list = chars(runs);
  return merge(
    list.map((c, k) => {
      if (k < from || k >= to) return c;
      const s = { ...c.s };
      if ('b' in format) {
        if (format.b) s.b = true;
        else delete s.b;
      } else if ('i' in format) {
        if (format.i) s.i = true;
        else delete s.i;
      } else if (format.color && HEX.test(format.color)) s.color = format.color;
      else delete s.color;
      return { ch: c.ch, s };
    }),
  );
}

/** Whether every character in [from, to) has the format (for toolbar pressed states). */
export function hasFormat(runs: RichRun[], from: number, to: number, key: 'b' | 'i') {
  const list = chars(runs).slice(from, to);
  return list.length > 0 && list.every((c) => !!c.s[key]);
}

/** The word around a caret, as [from, to) in code points (for formatting without a selection). */
export function wordAt(text: string, caret: number): [number, number] {
  const cs = [...text];
  const isWord = (ch: string | undefined) => !!ch && !/\s/.test(ch);
  let a = caret;
  let b = caret;
  while (a > 0 && isWord(cs[a - 1])) a--;
  while (b < cs.length && isWord(cs[b])) b++;
  return [a, b];
}

/** UTF-16 index (input selection) → code point index. */
export const toCodePoint = (text: string, utf16: number) => [...text.slice(0, utf16)].length;
