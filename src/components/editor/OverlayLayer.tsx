import { useProject, type Overlay } from '../../store/project';

/** True while an overlay is on screen at sequence time `t`. */
export const overlayVisible = (o: Overlay, t: number) => t >= o.start && t < o.end;

/**
 * Titles, subtitles and logos over the video, laid out in the frame's own coordinates: positions are % of
 * the frame, text size is % of the frame's shorter side and logo width % of the frame width, so 16:9 and
 * 9:16 frames show them in the same relative place without text overflowing a vertical frame.
 */
export function OverlayLayer({ time, width, height }: { time: number; width: number; height: number }) {
  const overlays = useProject((s) => s.overlays);
  if (!width || !height) return null;
  const visible = overlays.filter((o) => overlayVisible(o, time));
  if (!visible.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[3] overflow-hidden" data-testid="overlay-layer">
      {visible.map((o) => {
        const style = {
          left: `${o.x}%`,
          top: `${o.y}%`,
          transform: 'translate(-50%, -50%)',
        } as const;
        if (o.kind === 'logo') {
          return o.image ? (
            <img
              key={o.id}
              data-testid="overlay-logo"
              src={o.image}
              alt=""
              className="absolute max-w-none select-none"
              style={{ ...style, width: (o.size / 100) * width }}
            />
          ) : null;
        }
        const fontSize = (o.size / 100) * Math.min(width, height);
        return (
          <div
            key={o.id}
            data-testid={o.kind === 'title' ? 'overlay-title' : 'overlay-subtitle'}
            className={`absolute max-w-[90%] whitespace-pre-wrap text-center leading-tight ${
              o.kind === 'title' ? 'font-bold' : 'rounded-[0.3em] bg-black/60 px-[0.5em] py-[0.2em] font-medium'
            }`}
            style={{
              ...style,
              width: 'max-content',
              fontSize,
              color: o.color,
              textShadow: o.kind === 'title' ? '0 0.05em 0.3em rgba(0,0,0,0.55)' : undefined,
            }}
          >
            {o.text}
          </div>
        );
      })}
    </div>
  );
}
