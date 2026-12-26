import type { PointerEvent as ReactPointerEvent } from 'react';

/** Drags that cancel the pointer default keep focus where it was; release it from inputs so keys act on the timeline. */
export function releaseFocus() {
  const el = document.activeElement as HTMLElement | null;
  if (el && el !== document.body && el.matches('input, textarea, select, [role="slider"]')) el.blur();
}

/** Captures the pointer and reports moves until release. */
export function trackPointer(
  e: ReactPointerEvent<HTMLElement>,
  onMove: (ev: PointerEvent) => void,
  onUp?: (ev: PointerEvent) => void,
) {
  // Listen on window, not on the pressed element: a drag often re-renders the timeline (selection, trims), and an
  // element that unmounts mid-drag would otherwise take its listeners with it and freeze the gesture.
  const id = e.pointerId;
  try {
    e.currentTarget.setPointerCapture(id);
  } catch {
    /* capture is only an optimisation */
  }
  const move = (ev: PointerEvent) => {
    if (ev.pointerId === id) onMove(ev);
  };
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    onUp?.(ev);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
