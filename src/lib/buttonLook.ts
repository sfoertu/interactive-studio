/**
 * Per-button look set in a Story Flow card (optional Choice fields `buttonStyle`, `color`, `effect`; persist stays
 * v10). Absent = the scene's Choice Design draws the button as before. A value this build does not know is kept in
 * the data but drawn as absent.
 */

export const BUTTON_STYLES = ['solid', 'outline', 'glass'] as const;
export type ButtonStyle = (typeof BUTTON_STYLES)[number];
export const BUTTON_STYLE_LABELS: Record<ButtonStyle, string> = { solid: 'Solid', outline: 'Outline', glass: 'Glass' };

export const BUTTON_EFFECTS = ['none', 'sparkle', 'glow', 'pop'] as const;
export type ButtonEffect = (typeof BUTTON_EFFECTS)[number];
export const BUTTON_EFFECT_LABELS: Record<ButtonEffect, string> = {
  none: 'None',
  sparkle: 'Sparkle flash',
  glow: 'Glow pulse',
  pop: 'Scale pop',
};

export const DEFAULT_BUTTON_COLOR = '#2563EB';
/** Swatches offered next to the custom colour field. */
export const BUTTON_SWATCHES = ['#2563EB', '#7C3AED', '#DB2777', '#DC2626', '#EA580C', '#16A34A', '#0891B2', '#F5F5F5'];

export const isButtonStyle = (v: unknown): v is ButtonStyle => typeof v === 'string' && (BUTTON_STYLES as readonly string[]).includes(v);
export const isButtonEffect = (v: unknown): v is ButtonEffect => typeof v === 'string' && (BUTTON_EFFECTS as readonly string[]).includes(v);
export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** "2563eb", "#2563EB" or "#25e" → "#2563EB"; anything else → null. */
export function normalizeHex(input: string): string | null {
  let h = input.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, (c) => c + c);
  return /^[0-9a-f]{6}$/i.test(h) ? `#${h.toUpperCase()}` : null;
}

function channels(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
}
const rgba = (hex: string, a: number) => {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};
/** Relative luminance (sRGB), 0–1. */
export function luminance(hex: string) {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = channels(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export interface ButtonLook {
  background: string;
  border: string;
  backdropFilter?: string;
  /** Title colour that reads on the surface. */
  text: string;
  /** Colour of the hover glow / sparkle. */
  accent: string;
}

/**
 * The surface of a button with its own style, or null when it has none (or one this build does not know).
 * `k` scales border widths with the frame like every other length in ChoiceButtons.
 */
export function buttonLook(style: unknown, color: unknown, k = 1): ButtonLook | null {
  if (!isButtonStyle(style)) return null;
  const c = isHexColor(color) ? color : DEFAULT_BUTTON_COLOR;
  const w = Math.max(1, 1.5 * k);
  switch (style) {
    case 'solid':
      return { background: c, border: `${w}px solid ${c}`, text: luminance(c) > 0.45 ? '#0B0B0F' : '#FFFFFF', accent: c };
    case 'outline':
      return { background: 'rgba(9, 9, 11, 0.35)', border: `${w}px solid ${c}`, text: '#FFFFFF', accent: c };
    case 'glass':
      return {
        background: `linear-gradient(180deg, ${rgba(c, 0.3)}, ${rgba(c, 0.14)})`,
        border: `${w}px solid ${rgba(c, 0.5)}`,
        backdropFilter: 'blur(16px) saturate(140%)',
        text: '#FFFFFF',
        accent: c,
      };
  }
}
