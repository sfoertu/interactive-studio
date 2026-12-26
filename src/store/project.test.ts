import { beforeEach, describe, expect, it } from 'vitest';
import { PRESET_DESIGNS } from '../lib/choiceDesign';
import { itemId, layout, makeClip, project, seq, store } from '../test/helpers';
import { editorLinkRows, flowLinks, linkedClips, linkOptions, sceneNumbers } from '../lib/sceneOrder';
import { holdTrimEnd } from '../lib/sequence';
import { roundFrame } from '../lib/time';
import { assignSerials, choiceTitleRuns, choiceTransition, CUT, MAX_CHOICES, MIN_TRIM, normalizeTransitions, playableChoices, pruneLinks, sceneDesign, type Clip } from './project';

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
    expect(seq()[0].inPoint).toBeCloseTo(9.8);
  });

  it('left-edge trim: In moves within 0 … Out − MIN_TRIM and drags back to the start', () => {
    store().setTrim(itemId(1), { inPoint: 2.5 });
    expect(seq()[1]).toMatchObject({ inPoint: 2.5, outPoint: 6 });
    expect(layout().items[2].start).toBe(13.5); // ripple: 10 + (6 − 2.5)
    store().setTrim(itemId(1), { inPoint: 50 });
    expect(seq()[1].inPoint).toBeCloseTo(6 - MIN_TRIM);
    store().setTrim(itemId(1), { inPoint: -3 });
    expect(seq()[1].inPoint).toBe(0);
    expect(layout().items[2].start).toBe(16);
  });

  it('right-edge trim: Out moves within In + MIN_TRIM … source duration and drags back to full length', () => {
    store().setTrim(itemId(1), { inPoint: 1 });
    store().setTrim(itemId(1), { outPoint: 4 });
    expect(seq()[1]).toMatchObject({ inPoint: 1, outPoint: 4 });
    store().setTrim(itemId(1), { outPoint: 0 });
    expect(seq()[1].outPoint).toBeCloseTo(1 + MIN_TRIM);
    expect(seq()[1].inPoint).toBe(1);
    store().setTrim(itemId(1), { outPoint: 99 });
    expect(seq()[1].outPoint).toBe(6);
  });

  it('a 0.5× copy trims in source seconds and its timeline length stays at least MIN_TRIM / speed', () => {
    store().setItemSettings(itemId(0), { speed: 0.5 });
    store().setTrim(itemId(0), { outPoint: 0.05 });
    expect(layout().items[0].length).toBeCloseTo(MIN_TRIM / 0.5);
  });

  it('trim drags snap to whole frames (30 fps)', () => {
    expect(roundFrame(1.2345)).toBeCloseTo(37 / 30);
    store().setTrim(itemId(0), { inPoint: roundFrame(0.51) });
    expect(seq()[0].inPoint * 30).toBeCloseTo(15);
  });

  it('while an In edge is dragged the display holds the Out end and later clips in place', () => {
    const before = layout();
    store().setTrim(itemId(1), { inPoint: 2 });
    const after = layout();
    const dt = before.items[1].end - after.items[1].end;
    expect(dt).toBe(2);
    const held = holdTrimEnd(after, 1, dt);
    expect(held.items[0]).toBe(after.items[0]); // earlier clips untouched
    expect(held.items[1].start).toBe(12); // the In edge moved right with the pointer
    expect(held.items[1].end).toBe(before.items[1].end);
    expect(held.items[2].start).toBe(before.items[2].start);
    expect(held.total).toBe(before.total);
    expect(holdTrimEnd(after, 1, 0)).toBe(after);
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

  it('removing a clip removes its items, the links into it and Start scene', () => {
    store().addChoice('a', 'b', 'To B');
    store().addChoice('a', 'c', 'To C');
    store().setStartClip('b');
    store().removeClip('b');
    expect(seq().map((i) => i.clipId)).toEqual(['a', 'c']);
    // No empty "Not linked" row is left behind.
    expect(store().clips[0].choices.map((c) => c.label)).toEqual(['To C']);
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
    // Volume is a gain up to 200 %.
    store().setItemSettings(itemId(1), { volume: 1.5, effects: { brightness: 3, contrast: -1, saturation: 1 } });
    expect(seq()[1].volume).toBe(1.5);
    store().setItemSettings(itemId(1), { volume: 3 });
    expect(seq()[1].volume).toBe(2);
    store().setItemSettings(itemId(1), { volume: -1 });
    expect(seq()[1].volume).toBe(0);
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
    project(['a', 10], ['b', 6], ['c', 4], ['d', 4], ['e', 4], ['f', 4]);
    for (const t of ['b', 'c', 'd', 'e', 'f']) store().addChoice('a', t); // one more than the maximum
    const choices = store().clips[0].choices;
    expect(choices).toHaveLength(MAX_CHOICES);
    expect(choices[0].transition).toEqual(CUT);
    expect(choices[1].label).toBe('Button 2');
  });

  it('only choices with an existing target are playable', () => {
    store().addChoice('a', 'b', 'Valid');
    store().addChoice('a', null, 'No target');
    store().addChoice('a', 'gone', 'Missing target');
    const s = store();
    expect(playableChoices(s.clips[0], s.clips).map((c) => c.label)).toEqual(['Valid']);
  });

  it('a scene never links to itself', () => {
    store().addChoice('a', 'a', 'Loop');
    // Not created at all: no empty row.
    expect(store().clips[0].choices).toEqual([]);
    store().addChoice('a', null, 'Go');
    const id = store().clips[0].choices[0].id;
    store().updateChoice('a', id, { targetClipId: 'b' });
    store().updateChoice('a', id, { targetClipId: 'a' });
    // Refused: the previous target stays.
    expect(store().clips[0].choices[0].targetClipId).toBe('b');
  });

  it('pruneLinks drops links with no target, a missing scene or the scene itself', () => {
    const s = store();
    const a = { ...s.clips[0], choices: [
      { id: 'ok', label: 'Ok', targetClipId: 'b' },
      { id: 'self', label: 'Loop', targetClipId: 'a' },
      { id: 'none', label: 'Empty', targetClipId: null },
      { id: 'gone', label: 'Gone', targetClipId: 'zzz' },
    ] };
    const clips = [a, ...s.clips.slice(1)];
    expect(pruneLinks(clips)[0].choices.map((c) => c.id)).toEqual(['ok']);
    // Nothing to drop: the same array comes back.
    expect(pruneLinks(s.clips)).toBe(s.clips);
  });

  it('self-links in stored data are never playable or drawn', () => {
    const s = store();
    const looped = { ...s.clips[0], choices: [{ id: 'x', label: 'Loop', targetClipId: 'a' }] };
    const clips = [looped, ...s.clips.slice(1)];
    expect(playableChoices(looped, clips)).toEqual([]);
    expect(flowLinks(clips)).toEqual([]);
  });

  it('the Link to menu offers every other scene, and choosing one draws its line', () => {
    const numbers = sceneNumbers(store().clips, 'a');
    expect(linkOptions(store().clips[0], store().clips, numbers).map((o) => o.label)).toEqual(['2 · B', '3 · C']);
    store().addChoice('a', null, 'Go');
    expect(flowLinks(store().clips)).toEqual([]);
    const id = store().clips[0].choices[0].id;
    store().updateChoice('a', id, { targetClipId: 'c' });
    expect(flowLinks(store().clips)).toEqual([{ id, source: 'a', target: 'c' }]);
  });

  it('a clip links to several clips: each new link is appended, never twice to the same clip, never to itself', () => {
    store().addChoice('a', 'c');
    store().addChoice('a', 'b');
    store().addChoice('a', 'c'); // already linked: refused
    store().addChoice('a', 'a'); // itself: refused
    expect(store().clips[0].choices.map((c) => c.targetClipId)).toEqual(['c', 'b']);
    // A target another link already has is refused when editing a link too.
    const [first] = store().clips[0].choices;
    store().updateChoice('a', first.id, { targetClipId: 'b' });
    expect(store().clips[0].choices.map((c) => c.targetClipId)).toEqual(['c', 'b']);
  });

  it('the Leads to list numbers links 1, 2, 3… in link order and renumbers after a removal', () => {
    project(['a', 4], ['b', 4], ['c', 4], ['d', 4], ['e', 4]);
    for (const t of ['d', 'b', 'e', 'c']) store().addChoice('a', t);
    const list = () => linkedClips(store().clips[0], store().clips).map((l) => `${l.number}:${l.target.id}`);
    expect(list()).toEqual(['1:d', '2:b', '3:e', '4:c']);
    store().addChoice('a', 'b'); // full (MAX_CHOICES) and a duplicate: nothing changes
    expect(list()).toHaveLength(MAX_CHOICES);
    store().removeChoice('a', store().clips[0].choices[1].id);
    expect(list()).toEqual(['1:d', '2:e', '3:c']);
  });

  it('imported clips get the next fixed number; removing one does not renumber the rest', () => {
    project(['a', 4], ['b', 4], ['c', 4]);
    const serials = () => store().clips.map((c) => `${c.id}:${c.serial}`);
    expect(serials()).toEqual(['a:1', 'b:2', 'c:3']);
    store().removeClip('b');
    store().addClip({ ...store().clips[0], id: 'd', serial: undefined, choices: [] });
    expect(serials()).toEqual(['a:1', 'c:3', 'd:4']);
  });

  it('a removed clip’s #ID is never given again, and a repeated number is made unique', () => {
    project(['a', 4], ['b', 4], ['c', 4]);
    const serials = () => store().clips.map((c) => `${c.id}:${c.serial}`);
    store().removeClip('c'); // the highest number goes…
    store().addClip({ ...store().clips[0], id: 'd', serial: undefined, choices: [] });
    expect(serials()).toEqual(['a:1', 'b:2', 'd:4']); // …and #03 is not reused
    expect(store().lastSerial).toBe(4);
    store().addClip({ ...store().clips[0], id: 'e', serial: 2, choices: [] }); // a copy carrying #02
    expect(serials()).toEqual(['a:1', 'b:2', 'd:4', 'e:5']);
    expect(assignSerials([{ id: 'x', serial: 7 } as Clip, { id: 'y', serial: 7 } as Clip, { id: 'z', serial: 0 } as Clip], 9).map((c) => c.serial)).toEqual([7, 10, 11]);
  });

  it('the Link to menu numbers linked clips exactly like Leads to (1, 2, 3…), then lists the rest unnumbered', () => {
    project(['a', 4], ['b', 4], ['c', 4], ['d', 4], ['e', 4]);
    const rows = () => editorLinkRows(store().clips[0], store().clips).map((r) => `${r.number ?? '-'}:${r.id}`);
    expect(rows()).toEqual(['-:b', '-:c', '-:d', '-:e']); // never the clip itself
    store().addChoice('a', 'd');
    store().addChoice('a', 'c');
    expect(rows()).toEqual(['1:d', '2:c', '-:b', '-:e']);
    const cards = linkedClips(store().clips[0], store().clips).map((l) => `${l.number}:${l.target.id}`);
    expect(rows().slice(0, 2)).toEqual(cards);
    store().removeChoice('a', store().clips[0].choices[0].id);
    expect(rows()).toEqual(['1:c', '-:b', '-:d', '-:e']);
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
