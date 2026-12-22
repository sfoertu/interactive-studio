import type { CSSProperties } from 'react';
import { grainTileUrl, type FxFrame } from '../../lib/fx';

/** Makes a React id usable inside url(#…). */
export const cssId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

/** Transform and filter of a picture with its effects (on top of an optional transition transform / colour filter). */
export function fxPicture(frame: FxFrame, id: string, base: { transform?: string; filter?: string } = {}) {
  const transform = [base.transform, frame.transform].filter(Boolean).join(' ') || undefined;
  const filters = [base.filter];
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
          <filter id={`${id}-blur`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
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

/** Flash and grain layers drawn over a picture (they do not shake with it). */
export function FxOverlay({ frame, style, testId }: { frame: FxFrame; style?: CSSProperties; testId?: string }) {
  if (frame.flash <= 0 && !frame.grain) return null;
  return (
    <div className="pointer-events-none absolute inset-0" style={style} data-testid={testId}>
      {frame.grain && frame.grain.opacity > 0 && (
        <div
          data-testid="fx-grain"
          className="absolute inset-0"
          style={{
            backgroundImage: `url(${grainTileUrl()})`,
            backgroundSize: `${128 * frame.grain.size}px`,
            backgroundPosition: `${frame.grain.x}px ${frame.grain.y}px`,
            mixBlendMode: 'overlay',
            opacity: frame.grain.opacity,
          }}
        />
      )}
      {frame.flash > 0 && <div data-testid="fx-flash" className="absolute inset-0 bg-white" style={{ opacity: frame.flash }} />}
    </div>
  );
}
