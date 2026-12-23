import { beforeEach, describe, expect, it } from 'vitest';
import { PRESET_DESIGNS } from '../lib/choiceDesign';
import { itemId, layout, makeClip, project, seq, store } from '../test/helpers';
import { choiceTitleRuns, choiceTransition, CUT, MAX_CHOICES, normalizeTransitions, playableChoices, sceneDesign } from './project';

const flash = (start: number, duration: number) => ({ kind: 'flash' as const, start, duration, intensity: 1, params: {} });

describe('timeline edits (ripple, trims, copies)', () => {
  beforeEach(() => project(['a', 10], ['b', 6], ['c', 4]));

  it('imports append one item per clip with a full-length trim', () => {
    expect(seq().map((i) => [i.clipId, i.inPoint, i.outPoint, i.speed, i.volume])).toEqual([
      ['a', 0, 10, 1, 1],
      ['b', 0, 6, 1, 1],
      ['c', 0, 4, 1, 1],
    ]);
    expect(store().activeClipId).toBe('a');
  });

  it('trimming ripples later items and clamps to the source', () => {
    store().setTrim(itemId(0), { outPoint: 5 });
    expect(layout().items[1].start).toBe(5);
    store().setTrim(itemId(0), { outPoint: 99 });
    expect(seq()[0].outPoint).toBe(10);
    store().setTrim(itemId(0), { inPoint: 9.99 });
    expect(seq()[0].inPoint).toBeCloseTo(9.9);
  });

  it('every placement of a clip keeps its own trim', () => {
    const copy = store().insertItem('a', 3);
    store().setTrim(copy, { inPoint: 4 });
    expect(seq()[0].inPoint).toBe(0);
    expect(seq().find((i) => i.id === copy)?.inPoint).toBe(4);
    expect(new Set(seq().map((i) => i.id)).size).toBe(4);
  });

  it('removing an item ripples and drops the next item’s transition', () => {
    store().setOverlap(itemId(1), 2);
    store().removeItem(itemId(0));
    expect(seq()[0].clipId).toBe('b');
    expect(seq()[0].transition).toBeNull();
    expect(layout().total).toBe(10);
  });

  it('moving an item drops crossfades whose neighbour changed', () => {
    store().setOverlap(itemId(1), 2);
    store().moveItem(itemId(0), 3);
    expect(seq().map((i) => i.clipId)).toEqual(['b', 'c', 'a']);
    expect(seq().every((i) => !i.transition)).toBe(true);
  });

  it('removing a clip removes its items, choice targets and Start scene', () => {
    store().addChoice('a', 'b', 'To B');
    store().setStartClip('b');
    store().removeClip('b');
    expect(seq().map((i) => i.clipId)).toEqual(['a', 'c']);
    expect(store().clips[0].choices[0].targetClipId).toBeNull();
    expect(store().startClipId).toBeNull();
  });
});

describe('crossfades', () => {
  beforeEach(() => project(['a', 10], ['b', 6], ['c', 4]));

  it('clamps to the shorter clip and never lets three clips overlap', () => {
    store().setOverlap(itemId(1), 50);
    expect(seq()[1].transition?.duration).toBe(6);
    store().setOverlap(itemId(1), 4);
    store().setOverlap(itemId(2), 4);
    // b has 6 − 4 = 2 s free after its incoming crossfade.
    expect(seq()[2].transition?.duration).toBe(2);
  });

  it('0 removes it; re-creating it keeps the chosen type', () => {
    store().setOverlap(itemId(1), 2);
    store().setTransitionKind(itemId(1), 'wipe');
    store().setOverlap(itemId(1), 0);
    expect(seq()[1].transition).toBeNull();
    store().setOverlap(itemId(1), 1.5);
    expect(seq()[1].transition).toMatchObject({ kind: 'wipe', duration: 1.5, fromItemId: itemId(0) });
  });

  it('the first item cannot have one', () => {
    store().setOverlap(itemId(0), 2);
    expect(seq()[0].transition ?? null).toBeNull();
  });

  it('speed changes re-clamp transitions and fades', () => {
    store().setOverlap(itemId(1), 2);
    store().setOverlap(itemId(2), 3);
    store().setItemSettings(itemId(1), { speed: 1.7 }); // snaps to 2× → b lasts 3 s
    expect(seq()[1].speed).toBe(2);
    expect(seq()[1].transition?.duration).toBe(2);
    expect(seq()[2].transition?.duration).toBe(1);
  });

  it('normalizeTransitions returns the same array when nothing changes', () => {
    const s = seq();
    expect(normalizeTransitions(s)).toBe(s);
  });
});

describe('per-copy settings', () => {
  beforeEach(() => project(['a', 10], ['b', 4]));

  it('clamps volume, colour and fades', () => {
    store().setItemSettings(itemId(1), { volume: 1.5, effects: { brightness: 3, contrast: -1, saturation: 1 } });
    expect(seq()[1].volume).toBe(1);
    expect(seq()[1].effects).toEqual({ brightness: 2, contrast: 0, saturation: 1 });
    store().setItemSettings(itemId(1), { fadeIn: 9 });
    expect(seq()[1].fadeIn).toBe(4);
    store().setItemSettings(itemId(1), { speed: 2 });
    expect(seq()[1].fadeIn).toBe(2);
  });
});

describe('split', () => {
  beforeEach(() => project(['a', 10], ['b', 6]));

  it('cuts an item in two without changing the timeline length', () => {
    const second = store().splitItem(itemId(0), 4);
    expect(second).toBeTruthy();
    expect(seq().map((i) => [i.clipId, i.inPoint, i.outPoint])).toEqual([
      ['a', 0, 4],
      ['a', 4, 10],
      ['b', 0, 6],
    ]);
    expect(layout().total).toBe(16);
  });

  it('refuses edges and transitions, and hands the outgoing transition to the second part', () => {
    store().setOverlap(itemId(1), 2);
    expect(store().splitItem(itemId(0), 0.05)).toBeNull();
    expect(store().splitItem(itemId(0), 8.5)).toBeNull();
    const second = store().splitItem(itemId(0), 5);
    expect(seq()[2].transition?.fromItemId).toBe(second);
    expect(seq()[2].transition?.duration).toBe(2);
  });

  it('gives each effect to its part and splits one that spans the cut', () => {
    const spanning = store().addFx(itemId(0), flash(3, 2));
    const later = store().addFx(itemId(0), flash(6, 1));
    store().splitItem(itemId(0), 4);
    const [first, second] = seq();
    expect(first.fx).toEqual([expect.objectContaining({ id: spanning, start: 3, duration: 1 })]);
    expect(second.fx).toHaveLength(2);
    expect(second.fx[0]).toMatchObject({ start: 0, duration: 1 });
    expect(second.fx[0].id).not.toBe(spanning);
    expect(second.fx[1]).toMatchObject({ id: later, start: 2, duration: 1 });
  });
});

describe('animated effects', () => {
  beforeEach(() => project(['a', 10], ['b', 6]));

  it('are clamped to their copy, also after a trim', () => {
    store().addFx(itemId(1), flash(5.5, 3));
    expect(seq()[1].fx[0]).toMatchObject({ start: 5.5, duration: 0.5 });
    store().setTrim(itemId(1), { outPoint: 3 });
    expect(seq()[1].fx[0].start).toBeCloseTo(2.9);
    expect(seq()[1].fx[0].duration).toBeCloseTo(0.1);
  });

  it('belong to one copy only', () => {
    const copy = store().insertItem('a', 2);
    store().addFx(itemId(0), flash(1, 1));
    expect(seq().find((i) => i.id === copy)?.fx).toEqual([]);
  });

  it('intensity is clamped and removing an effect keeps the others', () => {
    const one = store().addFx(itemId(0), flash(1, 1));
    const two = store().addFx(itemId(0), flash(3, 1));
    store().updateFx(itemId(0), one, { intensity: 4 });
    expect(seq()[0].fx[0].intensity).toBe(1);
    store().removeFx(itemId(0), one);
    expect(seq()[0].fx.map((e) => e.id)).toEqual([two]);
  });
});

describe('interactive choices and routing', () => {
  beforeEach(() => project(['a', 10], ['b', 6], ['c', 4]));

  it('new choices default to a Cut and stop at the maximum', () => {
    for (let i = 0; i < MAX_CHOICES + 1; i++) store().addChoice('a', 'b');
    const choices = store().clips[0].choices;
    expect(choices).toHaveLength(MAX_CHOICES);
    expect(choices[0].transition).toEqual(CUT);
    expect(choices[1].label).toBe('Choice 2');
  });

  it('only choices with an existing target are playable', () => {
    store().addChoice('a', 'b', 'Valid');
    store().addChoice('a', null, 'No target');
    store().addChoice('a', 'gone', 'Missing target');
    const s = store();
    expect(playableChoices(s.clips[0], s.clips).map((c) => c.label)).toEqual(['Valid']);
  });

  it('pre-v6 choices without a transition play as a Cut', () => {
    expect(choiceTransition({ id: 'x', label: 'Old', targetClipId: 'b' })).toEqual(CUT);
  });

  it('formatted titles follow label edits; unformatted titles are not stored', () => {
    store().addChoice('a', 'b', 'Go');
    const id = store().clips[0].choices[0].id;
    store().setChoiceTitle('a', id, [{ text: 'Go ' }, { text: 'now', b: true }]);
    expect(store().clips[0].choices[0].label).toBe('Go now');
    store().updateChoice('a', id, { label: 'Go now!' });
    const runs = choiceTitleRuns(store().clips[0].choices[0]);
    expect(runs.map((r) => r.text).join('')).toBe('Go now!');
    expect(runs.some((r) => r.b && r.text.includes('now'))).toBe(true);
    store().setChoiceTitle('a', id, [{ text: 'Plain' }]);
    expect(store().clips[0].choices[0].title).toBeUndefined();
  });

  it('a title whose text no longer matches the label falls back to the label', () => {
    expect(choiceTitleRuns({ id: 'x', label: 'New', targetClipId: null, title: [{ text: 'Old', b: true }] })).toEqual([{ text: 'New' }]);
  });

  it('scene designs override the project default and can become it', () => {
    const s = store();
    expect(sceneDesign(s.clips[0], s.choiceDesign)).toBe(s.choiceDesign);
    store().setSceneDesign('a', true);
    store().setChoiceDesign('a', PRESET_DESIGNS.editorial);
    expect(sceneDesign(store().clips[0], store().choiceDesign).preset).toBe('editorial');
    expect(store().choiceDesign.preset).not.toBe('editorial');
    store().makeSceneDesignDefault('a');
    expect(store().choiceDesign.preset).toBe('editorial');
    expect(store().clips[0].choiceDesign).toBeUndefined();
  });

  it('a clip added later is appended to the end of the timeline', () => {
    store().addClip(makeClip('d', 3));
    expect(seq().at(-1)?.clipId).toBe('d');
    expect(layout().total).toBe(23);
  });
});
