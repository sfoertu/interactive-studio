import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChoiceDesign } from '../../lib/choiceDesign';
import { captureLastFrame } from '../../lib/frameGrab';
import { useMedia } from '../../store/media';
import { useProject, type Choice, type Clip } from '../../store/project';
import { ChoiceButtons } from '../ChoiceButtons';

/**
 * Thumbnail of a style: the real ChoiceButtons (still, not focusable) with this scene's choices over its last
 * frame, drawn on a 320 × 180 frame and zoomed in on the buttons so the style reads at card size.
 */
export function StyleThumb({
  design,
  choices,
  clips,
  frame,
  live,
  zoom = 2.1,
}: {
  design: ChoiceDesign;
  choices: Choice[];
  clips: Clip[];
  frame?: string;
  /** When set, the buttons animate (entrance + text) and replay each time it changes; else they are drawn still. */
  live?: number;
  zoom?: number;
}) {
  const W = 320;
  const H = 180;
  const ZOOM = zoom;
  // Cards show the look, not the placement: the stage's drag / resize is left out so every card frames its buttons.
  const look = useMemo(() => ({ ...design, offsetX: 0, offsetY: 0, scale: 1 }), [design]);
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const s = (w / W) * ZOOM;
  const h = (w * H) / W;
  // Keep the point where the buttons sit (bottom centre or centre) at the same place in the card.
  const oy = design.position === 'bottom' ? 0.86 : 0.5;
  return (
    <div ref={ref} className="relative aspect-video w-full overflow-hidden rounded-md bg-gradient-to-br from-slate-600 via-slate-800 to-slate-950" inert>
      {w > 0 && (
        <div
          className="absolute"
          style={{ width: W, height: H, left: w / 2 - W / 2, top: h * oy - H * oy, transform: `scale(${s})`, transformOrigin: `50% ${oy * 100}%` }}
        >
          {frame && <img src={frame} alt="" className="absolute inset-0 size-full object-cover" />}
          <ChoiceButtons still={live === undefined} playKey={live === undefined ? undefined : String(live)} choices={choices} clips={clips} design={look} width={W} height={H} onChoose={() => {}} />
        </div>
      )}
    </div>
  );
}

/** The trimmed last frame of a scene (its first timeline copy, else the whole clip) as an image URL. */
export function useLastFrame(clip: Clip) {
  const url = useMedia((s) => s.urls[clip.id]);
  const item = useProject((s) => s.sequence.find((i) => i.clipId === clip.id));
  const inPoint = item?.inPoint ?? 0;
  const outPoint = item?.outPoint ?? clip.duration;
  const [frame, setFrame] = useState<string | null>(null);
  useEffect(() => {
    if (!url) {
      setFrame(null);
      return;
    }
    let alive = true;
    let made: string | null = null;
    captureLastFrame(url, clip, inPoint, outPoint)
      .then((f) => {
        made = URL.createObjectURL(f.blob);
        if (alive) setFrame(made);
        else URL.revokeObjectURL(made);
      })
      .catch(() => alive && setFrame(null));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [url, clip.id, inPoint, outPoint]); // eslint-disable-line react-hooks/exhaustive-deps
  return { frame, offline: !url };
}
