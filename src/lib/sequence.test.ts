import { beforeEach, describe, expect, it } from 'vitest';
import { itemId, layout, project, store, seq } from '../test/helpers';
import {
  boundaryAt,
  boundaryTime,
  buildLayout,
  computeFrame,
  effectsFilter,
  fadeGain,
  itemAt,
  localTime,
  rangeForClip,
  splitCheck,
  transitionStyle,
  wipeAt,
  wipeMask,
} from './sequence';

describe('buildLayout', () => {
  beforeEach(() => project(['a', 10], ['b', 6], ['c', 4]));

  it('lays items back to back in import order', () => {
    const l = layout();
    expect(l.items.map((i) => [i.clip.id, i.start, i.end])).toEqual([
      ['a', 0, 10],
      ['b', 10, 16],
      ['c', 16, 20],
    ]);
    expect(l.total).toBe(20);
  });

  it('starts an item early by its crossfade and shortens the total', () => {
    store().setOverlap(itemId(1), 2);
    const l = layout();
    expect(l.items[1].overlapIn).toBe(2);
    expect(l.items[1].start).toBe(8);
    expect(l.total).toBe(18);
  });

  it('ignores a transition whose fromItemId is not the previous item', () => {
    const s = seq().map((i, n) => (n === 2 ? { ...i, transition: { fromItemId: seq()[0].id, duration: 1, kind: 'crossfade' as const } } : i));
    expect(buildLayout(s, store().clips).items[2].overlapIn).toBe(0);
  });

  it('skips items whose clip is missing', () => {
    const clips = store().clips.filter((c) => c.id !== 'b');
    const l = buildLayout(seq(), clips);
    expect(l.items.map((i) => i.clip.id)).toEqual(['a', 'c']);
    expect(l.items[1].start).toBe(10);
  });

  it('uses speed for the timeline length', () => {
    store().setItemSettings(itemId(0), { speed: 2 });
    expect(layout().items[0].length).toBe(5);
    expect(layout().total).toBe(15);
  });
});

describe('itemAt / localTime / computeFrame', () => {
  beforeEach(() => project(['a', 10], ['b', 6]));

  it('finds the item under the playhead, and the last item past the end', () => {
    const l = layout();
    expect(itemAt(l, 0)?.clip.id).toBe('a');
    expect(itemAt(l, 9.99)?.clip.id).toBe('a');
    expect(itemAt(l, 10)?.clip.id).toBe('b');
    expect(itemAt(l, 99)?.clip.id).toBe('b');
    expect(itemAt(buildLayout([], []), 0)).toBeNull();
  });

  it('maps sequence time to source time with trim and speed, clamped to the trim', () => {
    store().setTrim(itemId(1), { inPoint: 2 });
    store().setItemSettings(itemId(1), { speed: 2 });
    const b = layout().items[1];
    expect(localTime(b, b.start + 1)).toBe(4);
    expect(localTime(b, b.start - 5)).toBe(2);
    expect(localTime(b, b.end + 5)).toBe(6);
  });

  it('reports crossfade progress and alternates the two video slots', () => {
    store().setOverlap(itemId(1), 2);
    const l = layout();
    const mid = computeFrame(l, 9);
    expect(mid.cur?.clip.id).toBe('a');
    expect(mid.next?.clip.id).toBe('b');
    expect(mid.fade).toBeCloseTo(0.5);
    expect(mid.slots[0]?.clip.id).toBe('a');
    expect(mid.slots[1]?.clip.id).toBe('b');
    expect(computeFrame(l, 5).fade).toBe(0);
    expect(computeFrame(buildLayout([], []), 0).cur).toBeNull();
  });
});

describe('audio and colour helpers', () => {
  it('fadeGain multiplies fade in and fade out', () => {
    const item = { start: 0, end: 10, fadeIn: 2, fadeOut: 4 };
    expect(fadeGain(item, 0)).toBe(0);
    expect(fadeGain(item, 1)).toBeCloseTo(0.5);
    expect(fadeGain(item, 5)).toBe(1);
    expect(fadeGain(item, 8)).toBeCloseTo(0.5);
    expect(fadeGain({ start: 0, end: 10, fadeIn: 0, fadeOut: 0 }, 3)).toBe(1);
  });

  it('effectsFilter is undefined when neutral', () => {
    expect(effectsFilter({ brightness: 1, contrast: 1, saturation: 1 })).toBeUndefined();
    expect(effectsFilter({ brightness: 1.2, contrast: 1, saturation: 0 })).toBe('brightness(1.2) contrast(1) saturate(0)');
  });
});

describe('transitionStyle', () => {
  it('crossfade fades the incoming slot in', () => {
    expect(transitionStyle('crossfade', 0, 'in').opacity).toBe(0);
    expect(transitionStyle('crossfade', 0.4, 'in').opacity).toBe(0.4);
    expect(transitionStyle('crossfade', 0.4, 'out').opacity).toBe(1);
  });

  it('dip goes through black at the midpoint', () => {
    expect(transitionStyle('dip', 0.5, 'out').opacity).toBe(0);
    expect(transitionStyle('dip', 0.5, 'in').opacity).toBe(0);
    expect(transitionStyle('dip', 0.25, 'out').opacity).toBe(0.5);
    expect(transitionStyle('dip', 1, 'in').opacity).toBe(1);
  });

  it('slide moves the incoming picture in from the right', () => {
    expect(transitionStyle('slide', 0.5, 'in').transform).toBe('translateX(50.000%)');
    expect(transitionStyle('slide', 1, 'in').transform).toBe('translateX(0.000%)');
  });

  it('wipe masks the incoming slot; zoom scales the outgoing one', () => {
    expect(transitionStyle('wipe', 0.5, 'in').mask).toContain('linear-gradient(to right');
    const out = transitionStyle('zoom', 0.5, 'out');
    expect(Number(out.transform?.match(/scale\(([\d.]+)\)/)?.[1])).toBeGreaterThan(1);
    expect(transitionStyle('zoom', 0, 'out').transform).toBeUndefined();
    expect(transitionStyle('zoom', 1, 'in').opacity).toBe(1);
  });

  it('wipeAt follows the DirectionalWipe maths (hard edge)', () => {
    expect(wipeAt('right', 0, 0, 0.1, 0.5)).toBe(0);
    expect(wipeAt('right', 0, 0.5, 0.25, 0.5)).toBe(1);
    expect(wipeAt('right', 0, 0.5, 0.75, 0.5)).toBe(0);
    expect(wipeAt('left', 0, 0.5, 0.75, 0.5)).toBe(1);
    expect(wipeMask('right', 0, 0.5)).toBe('linear-gradient(to right, #000 50.000%, transparent 50.000%)');
  });
});

describe('splitCheck / boundaries / rangeForClip', () => {
  beforeEach(() => project(['a', 10], ['b', 6]));

  it('explains why a split is refused', () => {
    store().setOverlap(itemId(1), 2);
    const l = layout();
    const [a] = l.items;
    expect(splitCheck(l, null, 5).ok).toBe(false);
    expect(splitCheck(l, a, 12).reason).toMatch(/Move the playhead/);
    expect(splitCheck(l, a, 9).reason).toMatch(/inside a transition/);
    expect(splitCheck(l, a, 0.05).reason).toMatch(/edge/);
    expect(splitCheck(l, a, 5).ok).toBe(true);
  });

  it('snaps to the nearest item boundary', () => {
    const l = layout();
    expect(boundaryAt(l, 1)).toBe(0);
    expect(boundaryAt(l, 9)).toBe(1);
    expect(boundaryAt(l, 15)).toBe(2);
    expect(boundaryTime(l, 0)).toBe(0);
    expect(boundaryTime(l, 1)).toBe(10);
    expect(boundaryTime(l, 2)).toBe(16);
  });

  it('a clip reached by a choice plays its first placement, else the whole clip', () => {
    store().insertItem('a', 2);
    store().setTrim(itemId(2), { inPoint: 4 });
    store().setTrim(itemId(0), { inPoint: 1, outPoint: 3 });
    const a = store().clips[0];
    expect(rangeForClip(a, seq())).toEqual({ inPoint: 1, outPoint: 3, speed: 1 });
    expect(rangeForClip(a, [])).toEqual({ inPoint: 0, outPoint: 10, speed: 1 });
  });
});
