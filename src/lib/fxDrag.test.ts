import { describe, expect, it } from 'vitest';
import { dragFx, fitFxRange, MIN_FX_DRAG, nearestSnap } from './fxDrag';

const base = { start: 2, duration: 2, length: 10 };

describe('effect strip drag maths', () => {
  it('moves the whole effect and keeps its length', () => {
    expect(dragFx({ ...base, part: 'move', dt: 1.5 })).toEqual({ start: 3.5, duration: 2, snappedTo: null });
  });

  it('clamps a move to the copy: never before 0, never past its end', () => {
    expect(dragFx({ ...base, part: 'move', dt: -5 }).start).toBe(0);
    const late = dragFx({ ...base, part: 'move', dt: 20 });
    expect(late.start).toBe(8);
    expect(late.start + late.duration).toBe(10);
  });

  it('left edge: moves the start and keeps the end fixed', () => {
    const r = dragFx({ ...base, part: 'start', dt: -1 });
    expect(r).toEqual({ start: 1, duration: 3, snappedTo: null });
    expect(r.start + r.duration).toBe(4);
    expect(dragFx({ ...base, part: 'start', dt: -9 }).start).toBe(0);
  });

  it('right edge: changes the length and keeps the start fixed', () => {
    expect(dragFx({ ...base, part: 'end', dt: 1.2 })).toEqual({ start: 2, duration: 3.2, snappedTo: null });
    const r = dragFx({ ...base, part: 'end', dt: 50 });
    expect(r.start + r.duration).toBe(10);
  });

  it('never collapses or inverts: both edges stop at the minimum duration', () => {
    expect(dragFx({ ...base, part: 'start', dt: 5 }).duration).toBe(MIN_FX_DRAG);
    expect(dragFx({ ...base, part: 'start', dt: 5 }).start).toBe(4 - MIN_FX_DRAG);
    expect(dragFx({ ...base, part: 'end', dt: -5 }).duration).toBe(MIN_FX_DRAG);
    expect(dragFx({ ...base, part: 'end', dt: -5 }).start).toBe(2);
  });

  it('an effect stored shorter than the minimum is not stretched by a drag', () => {
    const r = dragFx({ start: 1, duration: 0.1, length: 10, part: 'end', dt: -1 });
    expect(r.duration).toBe(0.1);
  });

  it('snaps an edge to a nearby target and reports it for the guide', () => {
    // Playhead at 5: the end edge (4.9 after the move) lands on it.
    const r = dragFx({ ...base, part: 'move', dt: 0.9, snaps: [5], tolerance: 0.2 });
    expect(r).toEqual({ start: 3, duration: 2, snappedTo: 5 });
    expect(dragFx({ ...base, part: 'start', dt: -0.95, snaps: [1], tolerance: 0.1 }).snappedTo).toBe(1);
    expect(dragFx({ ...base, part: 'end', dt: 5.9, snaps: [10], tolerance: 0.2 })).toEqual({ start: 2, duration: 8, snappedTo: 10 });
  });

  it('does not snap outside the tolerance, or to a target that breaks the limits', () => {
    expect(dragFx({ ...base, part: 'move', dt: 0.5, snaps: [5], tolerance: 0.2 }).snappedTo).toBeNull();
    // Snapping the left edge to 3.9 would leave less than the minimum before the end at 4.
    expect(dragFx({ ...base, part: 'start', dt: 1.85, snaps: [3.9], tolerance: 0.2 }).snappedTo).toBeNull();
  });

  it('nearestSnap picks the closest target within tolerance', () => {
    expect(nearestSnap(2.07, [2, 2.1, 5], 0.1)).toBe(2.1);
    expect(nearestSnap(2.04, [2, 2.1, 5], 0.1)).toBe(2);
    expect(nearestSnap(3, [2, 5], 0.5)).toBeNull();
  });

  it('typed values in the Inspector stay valid; the other value gives way', () => {
    expect(fitFxRange(3, 6, 10, 'start')).toEqual({ start: 3, duration: 3 });
    expect(fitFxRange(-1, 6, 10, 'start')).toEqual({ start: 0, duration: 6 });
    expect(fitFxRange(7, 6, 10, 'start')).toEqual({ start: 7, duration: MIN_FX_DRAG }); // start past the end pushes the end
    expect(fitFxRange(2, 12, 10, 'end')).toEqual({ start: 2, duration: 8 });
    expect(fitFxRange(5, 4, 10, 'end')).toEqual({ start: 3.8, duration: MIN_FX_DRAG }); // end before the start pulls the start
  });
});
