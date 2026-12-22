/** Where the choice group sits on the Choice Design stage, in px of the stage frame. */
export interface Boxes {
  frame: DOMRect;
  /** The kicker, buttons and timer together (what dragging moves), as drawn. */
  group: DOMRect;
}

const OFFSET_MAX = 0.45;
/** Margin kept between the choice group and the frame edge, as a fraction of the frame side. */
export const EDGE = 0.03;

export function measure(): Boxes | null {
  const frame = document.querySelector<HTMLElement>('[data-testid="design-frame"]');
  const layer = frame?.querySelector<HTMLElement>('[data-testid="choice-layer"]');
  if (!frame || !layer) return null;
  const parts = [...layer.querySelectorAll<HTMLElement>('[data-testid="choice-kicker"], [data-testid="choice-button"], [data-testid="choice-timer"]')];
  if (!parts.length) return null;
  const rects = parts.map((p) => p.getBoundingClientRect());
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  return { frame: frame.getBoundingClientRect(), group: new DOMRect(left, top, right - left, bottom - top) };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The offset after moving the group by (dx, dy) px from where it was measured (`start`, at offset `from`), kept
 * inside the frame with a small margin, so the buttons never leave the picture.
 */
export function movedOffset(start: Boxes, from: { x: number; y: number }, dx: number, dy: number) {
  const { frame, group } = start;
  const mx = frame.width * EDGE;
  const my = frame.height * EDGE;
  const minDx = frame.left + mx - group.left;
  const maxDx = frame.right - mx - group.right;
  const minDy = frame.top + my - group.top;
  const maxDy = frame.bottom - my - group.bottom;
  const cx = minDx > maxDx ? (minDx + maxDx) / 2 : clamp(dx, minDx, maxDx);
  const cy = minDy > maxDy ? (minDy + maxDy) / 2 : clamp(dy, minDy, maxDy);
  return {
    offsetX: clamp(from.x + cx / frame.width, -OFFSET_MAX, OFFSET_MAX),
    offsetY: clamp(from.y + cy / frame.height, -OFFSET_MAX, OFFSET_MAX),
  };
}

/** Rounds an offset fraction to 0.1 % so stored values stay short. */
export const round3 = (v: number) => Math.round(v * 1000) / 1000;
