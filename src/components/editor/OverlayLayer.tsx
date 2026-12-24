import { useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import {
  LINE_HEIGHT,
  REF_PX,
  layoutOverlayText,
  overlayAnimFrame,
  overlayFontAt,
  overlayPadding,
  OVERLAY_FONT,
  overlayWeight,
  type Measure,
} from '../../lib/overlayText';
import { useProject, type Overlay } from '../../store/project';

/** True while an overlay is on screen at sequence time `t`. */
export const overlayVisible = (o: Overlay, t: number) => t >= o.start && t < o.end;

// ── Measuring (the same canvas measureText the exporter uses) ────────────────────────────────────────────

let measureCtx: CanvasRenderingContext2D | null = null;
function measurerFor(o: Overlay): Measure {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const g = measureCtx;
  const font = overlayFontAt(o, REF_PX);
  return (s) => {
    if (!g) return s.length * 0.55 * REF_PX;
    g.font = font;
    return g.measureText(s).width;
  };
}

/** Bumps when a web font finishes loading, so layouts measured with a fallback font are redone. */
let fontEpoch = 0;
function subscribeFonts(cb: () => void) {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts) return () => {};
  const on = () => {
    fontEpoch++;
    cb();
  };
  fonts.addEventListener('loadingdone', on);
  return () => fonts.removeEventListener('loadingdone', on);
}
const useFontEpoch = () => useSyncExternalStore(subscribeFonts, () => fontEpoch, () => 0);

/**
 * Titles, subtitles and logos over the video, laid out in the frame's own coordinates: positions are % of
 * the frame, text size is % of the frame's shorter side and logo width % of the frame width, so 16:9 and
 * 9:16 frames show them in the same relative place without text overflowing a vertical frame.
 * Text lines come from the shared wrapper (lib/overlayText.ts), so they break where the export breaks them.
 */
export function OverlayLayer({ time, width, height }: { time: number; width: number; height: number }) {
  const overlays = useProject((s) => s.overlays);
  if (!width || !height) return null;
  const visible = overlays.filter((o) => overlayVisible(o, time));
  if (!visible.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[3] overflow-hidden" data-testid="overlay-layer">
      {visible.map((o) => {
        if (o.kind === 'logo') {
          return o.image ? (
            <img
              key={o.id}
              data-testid="overlay-logo"
              src={o.image}
              alt=""
              className="absolute max-w-none select-none"
              style={{ left: `${o.x}%`, top: `${o.y}%`, transform: 'translate(-50%, -50%)', width: (o.size / 100) * width }}
            />
          ) : null;
        }
        return <OverlayText key={o.id} overlay={o} time={time} width={width} height={height} />;
      })}
    </div>
  );
}

function OverlayText({ overlay: o, time, width, height }: { overlay: Overlay; time: number; width: number; height: number }) {
  const epoch = useFontEpoch();
  const fs = (o.size / 100) * Math.min(width, height);
  const layout = useMemo(
    () => layoutOverlayText(o, width, fs, measurerFor(o)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [o.text, o.kind, width, fs, epoch],
  );
  const anim = overlayAnimFrame(o, time, layout);
  const title = o.kind === 'title';
  const pad = overlayPadding(o);
  const lh = LINE_HEIGHT * fs;
  const boxW = (layout.width + 2 * pad.x) * fs;
  const boxH = layout.lines.length * lh + 2 * pad.y * fs;
  const textShadow = title ? '0 0.05em 0.3em rgba(0,0,0,0.55)' : undefined;
  let w = 0;
  return (
    <div
      data-testid={title ? 'overlay-title' : 'overlay-subtitle'}
      data-anim={anim ? '1' : undefined}
      aria-label={o.text}
      className="absolute"
      style={{
        left: `${o.x}%`,
        top: `${o.y}%`,
        width: boxW,
        height: boxH,
        transform: 'translate(-50%, -50%)',
        fontFamily: OVERLAY_FONT,
        fontWeight: overlayWeight(o),
        fontSize: fs,
        lineHeight: `${lh}px`,
        color: o.color,
        textShadow,
      }}
    >
      {!title && (
        <div className="absolute inset-0 bg-black/60" style={{ borderRadius: 0.3 * fs, opacity: anim ? anim.box : 1 }} />
      )}
      {layout.lines.map((line, li) => {
        const top = pad.y * fs + li * lh;
        const left = pad.x * fs + ((layout.width - line.width) / 2) * fs;
        if (!anim) {
          return (
            <div key={li} aria-hidden className="absolute whitespace-pre" style={{ top, left, height: lh }}>
              {line.text}
            </div>
          );
        }
        // Animated: every word placed at its measured offset, moved about its own centre.
        const slack = 0.5 * fs; // room for glyph overhang inside the line mask
        return (
          <div
            key={li}
            aria-hidden
            className="absolute"
            style={{ top, left: left - slack, width: line.width * fs + 2 * slack, height: lh, overflow: anim.masked ? 'hidden' : 'visible' }}
          >
            {line.words.map((word, wi) => {
              const s = anim.words[w++];
              const style: CSSProperties = {
                left: slack + word.x * fs,
                width: word.width * fs,
                height: lh,
                opacity: s.opacity,
                transform: `translateY(${s.rise * lh}px) scale(${s.scale})`,
                filter: s.blur > 0 ? `blur(${s.blur * fs}px)` : undefined,
              };
              return (
                <span key={wi} className="absolute top-0 whitespace-pre" style={style}>
                  {word.text}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
