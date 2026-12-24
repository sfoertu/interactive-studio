import type { CSSProperties } from 'react';
import { grainTileUrl, leakStops, type FxFrame } from '../../lib/fx';

/** Makes a React id usable inside url(#…). */
export const cssId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

/**
 * Transform and filter of a picture with its effects (on top of an optional transition transform / colour filter).
 * `shaderOff`: the shader passes are not drawing this picture (no WebGL, or not loaded yet), so the shader effects'
 * CSS stand-in (`frame.fallbackFilter`) is applied — the exporter does the same in the same case.
 */
export function fxPicture(frame: FxFrame, id: string, base: { transform?: string; filter?: string } = {}, shaderOff = false) {
  const transform = [base.transform, frame.transform].filter(Boolean).join(' ') || undefined;
  const filters = [base.filter];
  if (shaderOff && frame.fallbackFilter) filters.push(frame.fallbackFilter);
  if (frame.blur) filters.push(`url(#${id}-blur)`);
  if (frame.glitch) filters.push(`url(#${id}-glitch)`);
  if (frame.brightness !== 1) filters.push(`brightness(${frame.brightness.toFixed(3)})`);
  const filter = filters.filter(Boolean).join(' ') || undefined;
  return { transform, filter };
}

/** SVG filters for the animated blur and channel split, regenerated every frame from the effect state. */
export function FxDefs({ id, frame }: { id: string; frame: FxFrame }) {
  if (!frame.blur && !frame.glitch) return null;
  const g = frame.glitch;
  return (
    <svg width="0" height="0" className="pointer-events-none absolute" aria-hidden style={{ position: 'absolute' }}>
      <defs>
        {frame.blur && (
          // Clipped to the frame, as the export's blur (its picture canvas is the frame): what spreads past an
          // edge is dropped in both, which matters once a slide or Whip Pan moves the blurred edge into view.
          <filter id={`${id}-blur`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation={`${frame.blur.x.toFixed(2)} ${frame.blur.y.toFixed(2)}`} />
          </filter>
        )}
        {g && (
          <filter id={`${id}-glitch`} x="-10%" y="-5%" width="120%" height="110%" colorInterpolationFilters="sRGB">
            <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
            <feOffset in="r" dx={g.r[0].toFixed(2)} dy={g.r[1].toFixed(2)} result="ro" />
            <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="gr" />
            <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
            <feOffset in="b" dx={g.b[0].toFixed(2)} dy={g.b[1].toFixed(2)} result="bo" />
            <feBlend in="ro" in2="gr" mode="screen" result="rg" />
            <feBlend in="rg" in2="bo" mode="screen" />
          </filter>
        )}
      </defs>
    </svg>
  );
}

/**
 * Light-leak glows over a picture. The whole layer is blended with `screen` onto what is below it (the glows
 * themselves combine normally inside it) — the exporter draws them into a layer and composites it with
 * globalCompositeOperation 'screen'. Each glow is a square of side 2r × frame width centred on its point,
 * filled with a radial gradient to its closest side: the same circle as the canvas gradient.
 */
export function FxLeak({ frame, style, testId }: { frame: FxFrame; style?: CSSProperties; testId?: string }) {
  if (!frame.leak?.some((b) => b.alpha > 0)) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ ...style, mixBlendMode: 'screen' }} data-testid={testId}>
      {frame.leak.map((b, i) => (
        <div
          key={i}
          data-testid="fx-leak-glow"
          className="absolute aspect-square"
          style={{
            left: `${(b.x * 100).toFixed(3)}%`,
            top: `${(b.y * 100).toFixed(3)}%`,
            width: `${(2 * b.r * 100).toFixed(3)}%`,
            transform: 'translate(-50%, -50%)',
            background: `radial-gradient(circle closest-side, ${leakStops(b).map(([o, c]) => `${c} ${(o * 100).toFixed(1)}%`).join(', ')})`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Flash and grain layers drawn over a picture (they do not shake with it). Siblings, each carrying `style`
 * (transition transform, opacity, z-index, mask) — not children of a styled wrapper: a wrapper with opacity /
 * transform / z-index is its own stacking context, and the grain's overlay blend would then blend with that empty
 * wrapper instead of the picture (plain alpha-painted noise, unlike the exporter's overlay composite).
 */
export function FxOverlay({ frame, style, testId }: { frame: FxFrame; style?: CSSProperties; testId?: string }) {
  if (frame.flash <= 0 && !frame.grain) return null;
  const base = typeof style?.opacity === 'number' ? style.opacity : 1;
  return (
    <>
      {frame.grain && frame.grain.opacity > 0 && (
        <div
          data-testid="fx-grain"
          data-layer={testId}
          className="pointer-events-none absolute inset-0"
          style={{
            ...style,
            backgroundImage: `url(${grainTileUrl()})`,
            // Pixels of the frame width fxFrame was given (scaled with the frame, as the exporter draws it).
            backgroundSize: `${frame.grain.size}px`,
            backgroundPosition: `${frame.grain.x}px ${frame.grain.y}px`,
            mixBlendMode: 'overlay',
            opacity: base * frame.grain.opacity,
          }}
        />
      )}
      {frame.flash > 0 && (
        <div
          data-testid="fx-flash"
          data-layer={testId}
          className="pointer-events-none absolute inset-0 bg-white"
          style={{ ...style, opacity: base * frame.flash }}
        />
      )}
    </>
  );
}
