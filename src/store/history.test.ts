import { beforeEach, describe, expect, it } from 'vitest';
import { PRESET_DESIGNS } from '../lib/choiceDesign';
import { itemId, project, seq, store } from '../test/helpers';
import { beginGesture, endGesture, redo, undo, useHistory } from './history';

describe('undo / redo', () => {
  beforeEach(() => {
    project(['a', 10], ['b', 6]);
  });

  it('undoes and redoes a trim', () => {
    store().setTrim(itemId(0), { outPoint: 4 });
    expect(useHistory.getState().canUndo).toBe(true);
    expect(undo()).toBe(true);
    expect(seq()[0].outPoint).toBe(10);
    expect(useHistory.getState().canRedo).toBe(true);
    expect(redo()).toBe(true);
    expect(seq()[0].outPoint).toBe(4);
  });

  it('a gesture (drag) is one step', () => {
    beginGesture();
    for (const out of [9, 8, 7, 6]) store().setTrim(itemId(0), { outPoint: out });
    endGesture();
    undo();
    expect(seq()[0].outPoint).toBe(10);
  });

  it('a gesture cannot be undone half-way', () => {
    beginGesture();
    store().setTrim(itemId(0), { outPoint: 5 });
    expect(undo()).toBe(false);
    endGesture();
  });

  it('covers overlays and choice design / text, not adding a choice', () => {
    store().addChoice('a', 'b', 'Go');
    const choiceId = store().clips[0].choices[0].id;

    store().setChoiceDesign(null, PRESET_DESIGNS.editorial);
    undo();
    expect(store().choiceDesign.preset).not.toBe('editorial');

    store().setChoiceTitle('a', choiceId, [{ text: 'Go now', b: true }]);
    undo();
    expect(store().clips[0].choices[0].label).toBe('Go');
    expect(store().clips[0].choices).toHaveLength(1);

    // Saving a button in Story Flow (text + own look) is one step.
    beginGesture();
    store().updateChoice('a', choiceId, { label: 'Board', buttonStyle: 'glass', color: '#DB2777', effect: 'glow' });
    endGesture();
    undo();
    expect(store().clips[0].choices[0]).toMatchObject({ label: 'Go', buttonStyle: undefined, color: undefined, effect: undefined });
    redo();
    expect(store().clips[0].choices[0]).toMatchObject({ label: 'Board', buttonStyle: 'glass', effect: 'glow' });

    const overlay = store().addOverlay({ kind: 'title', start: 0, end: 2, text: 'T', size: 8, color: '#ffffff', x: 50, y: 50 });
    undo();
    expect(store().overlays.find((o) => o.id === overlay)).toBeUndefined();
  });

  it('an undone step never brings back media that was removed from the library', () => {
    store().setTrim(itemId(1), { outPoint: 3 });
    store().removeClip('b');
    undo(); // back to before the clip removal: the item of b must not return without its clip
    expect(seq().every((i) => i.clipId === 'a')).toBe(true);
  });
});
