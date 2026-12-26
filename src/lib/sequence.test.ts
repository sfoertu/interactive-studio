import { beforeEach, describe, expect, it } from 'vitest';
import { itemId, layout, project, store, seq } from '../test/helpers';
import {
  boundaryAt,
  clockTime,
  HANDOFF_TOLERANCE,
  sequenceTimeOf,
  transitionHandoff,
  boundaryTime,
  buildLayout,
  computeFrame,
  effectsFilter,
  fadeGain,
  itemAt,
  localTime,
  rangeForClip,
  SAMPLE_EPSILON,
  sampleTime,
  splitCheck,
  transitionStyle,
  wipeAt,
  wipeMask,
} from './sequence';
import { isKnownTransition, transitionLabel, UNKNOWN_TRANSITION_LABEL, type TransitionKind } from '../store/project';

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

  it('samples a still frame 1 ms past the exact source time, inside the trim', () => {
    store().setTrim(itemId(1), { inPoint: 2 });
    const b = layout().items[1];
    expect(SAMPLE_EPSILON).toBe(0.001);
    // Frame 50 at 30 fps (1.6667 s): the exact boundary is ambiguous; +1 ms lands inside that frame.
    expect(sampleTime(b, b.start + 50 / 30)).toBeCloseTo(2 + 50 / 30 + 0.001, 9);
    expect(sampleTime(b, b.start)).toBeCloseTo(2.001, 9);
    expect(sampleTime(b, b.start - 5)).toBeCloseTo(2.001, 9);
    expect(sampleTime(b, b.end)).toBeCloseTo(b.outPoint - 0.001, 9);
    expect(sampleTime(b, b.end + 5)).toBeCloseTo(b.outPoint - 0.001, 9);
  });

  it('applies the offset in source time at every speed', () => {
    for (const speed of [0.5, 1, 2]) {
      store().setItemSettings(itemId(1), { speed });
      const b = layout().items[1];
      const t = b.start + 1.5;
      expect(sampleTime(b, t) - localTime(b, t)).toBeCloseTo(0.001, 9);
    }
  });

  it('is pure and never leaves the trim, even for a trim shorter than the offset', () => {
    const b = layout().items[1];
    expect(sampleTime(b, b.start + 2)).toBe(sampleTime(b, b.start + 2));
    const tiny = { ...b, inPoint: 1, outPoint: 1.0015 };
    for (const t of [b.start - 1, b.start, b.start + 0.0005, b.end]) {
      const v = sampleTime(tiny, t);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(1.0015);
    }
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

describe('crossfade end: handing over to the incoming copy', () => {
  // Two copies of the same video (#06 → #06, both trimmed from 0) and two different videos, 0.7 s crossfade.
  const cases: [string, () => void][] = [
    ['same clip', () => {
      project(['a', 5]);
      store().insertItem('a', 1);
    }],
    ['different clips', () => {
      project(['a', 5], ['b', 6]);
      store().setTrim(itemId(1), { inPoint: 1.5 });
      store().setItemSettings(itemId(1), { speed: 2 });
    }],
  ];
  for (const [name, setup] of cases) {
    describe(name, () => {
      beforeEach(() => {
        setup();
        store().setOverlap(itemId(1), 0.7);
      });

      it('the incoming copy has its own slot, so the outgoing one never shares its <video>', () => {
        const l = layout();
        const [a, b] = l.items;
        expect(a.id).not.toBe(b.id);
        const f = computeFrame(l, a.end - 0.1);
        expect(f.slots[a.index % 2]?.id).toBe(a.id);
        expect(f.slots[b.index % 2]?.id).toBe(b.id);
        expect(a.index % 2).not.toBe(b.index % 2);
      });

      it('a video in step keeps playing: no seek, and the playhead never steps back into the transition', () => {
        const [a, b] = layout().items;
        // The incoming video lags 3 frames behind the outgoing end (it started playing a little late).
        const lagging = localTime(b, a.end) - (3 / 30) * b.speed;
        const h = transitionHandoff(b, lagging, a.end);
        expect(h.seek).toBeNull();
        expect(h.time).toBe(a.end);
        expect(itemAt(layout(), h.time)?.id).toBe(b.id); // not the outgoing copy again
        // While it catches up the playhead holds at the end, then follows the video, never going back.
        expect(clockTime(b, lagging + 0.01 * b.speed, h.floor)).toBe(a.end);
        expect(clockTime(b, localTime(b, a.end + 0.05), h.floor)).toBeCloseTo(a.end + 0.05, 9);
        // A video slightly ahead is kept as it is (the playhead follows it).
        const ahead = transitionHandoff(b, localTime(b, a.end + 0.04), a.end);
        expect(ahead.seek).toBeNull();
        expect(ahead.time).toBeCloseTo(a.end + 0.04, 9);
      });

      it('a video far off is re-seated exactly where the outgoing copy ended', () => {
        const [a, b] = layout().items;
        const h = transitionHandoff(b, b.inPoint, a.end);
        expect(h.seek).toBeCloseTo(localTime(b, a.end), 9);
        expect(h.time).toBe(a.end);
        expect(Math.abs(sequenceTimeOf(b, b.inPoint) - a.end)).toBeGreaterThan(HANDOFF_TOLERANCE);
      });

      it('the last crossfade frame and the first standalone frame show the same source time of the incoming copy', () => {
        const l = layout();
        const [a, b] = l.items;
        // The incoming copy starts exactly one crossfade before the outgoing end.
        expect(b.start).toBeCloseTo(a.end - 0.7, 9);
        const lastFade = a.end - 1 / 30;
        expect(computeFrame(l, lastFade).fade).toBeLessThan(1);
        expect(computeFrame(l, a.end).cur?.id).toBe(b.id);
        // One frame apart in sequence time = one frame × speed in its source: no step backwards.
        expect(localTime(b, a.end) - localTime(b, lastFade)).toBeCloseTo((1 / 30) * b.speed, 9);
        expect(sequenceTimeOf(b, localTime(b, a.end))).toBeCloseTo(a.end, 9);
      });
    });
  }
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

  it('a kind from a newer version plays as a crossfade, without a mask or transform (K-1)', () => {
    const unknown = 'futureSweep' as TransitionKind;
    for (const p of [0, 0.3, 0.5, 1]) {
      expect(transitionStyle(unknown, p, 'in')).toEqual(transitionStyle('crossfade', p, 'in'));
      expect(transitionStyle(unknown, p, 'out')).toEqual(transitionStyle('crossfade', p, 'out'));
    }
    expect(transitionLabel('futureSweep')).toBe(UNKNOWN_TRANSITION_LABEL);
    expect(transitionLabel('dip')).toBe('Dip to Black');
    expect(isKnownTransition('constructor')).toBe(false);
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
