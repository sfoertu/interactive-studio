import { beforeEach, describe, expect, it } from 'vitest';
import { nextTimelineSpan, trimViewLayout } from '../lib/sequence';
import { itemId, layout, project, seq, store } from '../test/helpers';
import { undo, useHistory } from './history';
import { player } from './player';
import { MIN_TRIM } from './project';
import { applyTrim, cancelTrim, openTrim, setTrimEdge, useTrim } from './trim';

describe('Trim Mode', () => {
  beforeEach(() => {
    project(['a', 4], ['b', 6], ['c', 5]);
    useTrim.setState({ session: null });
  });

  it('Trim Start / Trim End open the mode without cutting anything', () => {
    store().selectItem(itemId(0));
    player.seek(0.2); // an accidental playhead position never becomes the cut
    expect(openTrim('in')).toBe(true);
    expect(useTrim.getState().session).toMatchObject({ itemId: itemId(0), origIn: 0, origOut: 4, edge: 'in' });
    expect(seq()[0]).toMatchObject({ inPoint: 0, outPoint: 4 });
    cancelTrim();
  });

  it('without a selection it opens on the copy under the playhead', () => {
    store().selectItem(null);
    player.seek(5);
    openTrim('out');
    expect(useTrim.getState().session?.itemId).toBe(itemId(1));
    cancelTrim();
  });

  it('Apply keeps the draft as one undo step', () => {
    store().selectItem(itemId(1));
    openTrim('in');
    setTrimEdge('in', 1.5);
    setTrimEdge('out', 4.2);
    setTrimEdge('out', 4);
    expect(seq()[1]).toMatchObject({ inPoint: 1.5, outPoint: 4 });
    expect(useTrim.getState().session?.edge).toBe('out');
    applyTrim();
    expect(useTrim.getState().session).toBeNull();
    expect(seq()[1]).toMatchObject({ inPoint: 1.5, outPoint: 4 });
    expect(undo()).toBe(true);
    expect(seq()[1]).toMatchObject({ inPoint: 0, outPoint: 6 });
  });

  it('Cancel restores the sequence exactly and leaves no undo step', () => {
    store().setOverlap(itemId(1), 2); // a crossfade the shorter draft clamps
    const before = JSON.stringify(seq());
    const canUndoBefore = useHistory.getState().canUndo;
    store().selectItem(itemId(1));
    openTrim('out');
    setTrimEdge('out', 0.5);
    expect(seq()[1].outPoint).toBe(0.5);
    cancelTrim();
    expect(JSON.stringify(seq())).toBe(before);
    expect(useHistory.getState().canUndo).toBe(canUndoBefore);
  });

  it('the draft is clamped: 0 … source duration, at least MIN_TRIM kept', () => {
    store().selectItem(itemId(0));
    openTrim('in');
    setTrimEdge('in', -2);
    expect(seq()[0].inPoint).toBe(0);
    setTrimEdge('in', 99);
    expect(seq()[0].inPoint).toBeCloseTo(4 - MIN_TRIM);
    setTrimEdge('in', 1);
    setTrimEdge('out', 99);
    expect(seq()[0].outPoint).toBe(4);
    setTrimEdge('out', 0);
    expect(seq()[0].outPoint).toBeCloseTo(1 + MIN_TRIM);
    cancelTrim();
  });
});

describe('trimViewLayout', () => {
  beforeEach(() => project(['a', 4], ['b', 6], ['c', 5]));

  it('draws the copy at its whole source length with the cut-off parts beside the kept range', () => {
    store().setTrim(itemId(1), { inPoint: 1, outPoint: 4 }); // kept 3 s of 6: head 1, tail 2
    const base = layout();
    const r = trimViewLayout(base, itemId(1))!;
    expect(r.view).toMatchObject({ fullStart: 4, keptStart: 5, keptEnd: 8, fullEnd: 10, head: 1, tail: 2 });
    expect(r.layout.items[0]).toBe(base.items[0]);
    expect(r.layout.items[1]).toMatchObject({ start: 4, end: 10, length: 6, inPoint: 0, outPoint: 6 });
    expect(r.layout.items[2].start).toBe(10); // later copies make room
    expect(r.layout.total).toBe(base.total + 3);
  });

  it('maps sequence time to the view and back; cut-off parts map to the nearest kept edge', () => {
    store().setTrim(itemId(1), { inPoint: 1, outPoint: 4 });
    const { view } = trimViewLayout(layout(), itemId(1))!;
    for (const t of [0, 3.9, 4, 5.5, 7, 7.5, 9]) expect(view.fromView(view.toView(t))).toBeCloseTo(t);
    expect(view.toView(4)).toBe(5);
    expect(view.fromView(4.5)).toBe(4); // inside the cut-off head
    expect(view.fromView(9)).toBe(7); // inside the cut-off tail
  });

  it('respects speed: a 2× copy shows half the source length on the timeline', () => {
    store().setItemSettings(itemId(0), { speed: 2 });
    store().setTrim(itemId(0), { inPoint: 1, outPoint: 3 });
    const { view } = trimViewLayout(layout(), itemId(0))!;
    expect(view).toMatchObject({ head: 0.5, tail: 0.5, keptStart: 0.5, keptEnd: 1.5, fullEnd: 2 });
  });
});

describe('timeline span (ruler scale)', () => {
  it('grows with the sequence but never shrinks on its own; null (Fit / zoom) re-fits', () => {
    expect(nextTimelineSpan(null, 12)).toBe(12); // first render fits
    expect(nextTimelineSpan(12, 11.4)).toBe(12); // a 0.6 s trim keeps the scale: the clip shrinks in place
    expect(nextTimelineSpan(12, 15)).toBe(15); // an import past the edge grows it
    expect(nextTimelineSpan(null, 11.4)).toBe(11.4); // Fit
  });
});
