import { describe, expect, it } from 'vitest';
import type { Clip } from '../store/project';
import { clipNumbers, flowColumns, linkOptions, linkSummary, sceneNumbers } from './sceneOrder';

const clip = (id: string, targets: (string | null)[] = []): Clip =>
  ({ id, name: id, choices: targets.map((t, i) => ({ id: `${id}-${i}`, label: `B${i}`, targetClipId: t })) }) as unknown as Clip;

describe('sceneOrder', () => {
  it('numbers scenes in story order: start, the scenes it leads to, then the rest', () => {
    const clips = [clip('a'), clip('b', ['c', 'e']), clip('c', ['d']), clip('d'), clip('e')];
    expect(flowColumns(clips, 'b')).toEqual([['b', 'a'], ['c', 'e'], ['d']]);
    expect(sceneNumbers(clips, 'b')).toEqual({ b: 1, c: 2, e: 3, d: 4, a: 5 });
  });

  it('uses the clip order without a start scene', () => {
    const clips = [clip('a'), clip('b')];
    expect(sceneNumbers(clips, null)).toEqual({ a: 1, b: 2 });
  });

  it('summarises links by target scene number', () => {
    const clips = [clip('a', ['c', 'b', 'c', null, 'gone']), clip('b'), clip('c')];
    const numbers = sceneNumbers(clips, 'a');
    expect(linkSummary(clips[0], numbers)).toBe('Linked to 2, 3');
    expect(linkSummary(clips[1], numbers)).toBe('Not linked');
    expect(linkSummary(clip('x', [null]), numbers)).toBe('Not linked');
  });

  it('Editor clip numbers follow the clip order and do not move when links change', () => {
    const clips = [clip('a', ['c']), clip('b'), clip('c')];
    const numbers = clipNumbers(clips);
    expect(numbers).toEqual({ a: 1, b: 2, c: 3 });
    expect(linkSummary(clips[0], numbers)).toBe('Linked to 3');
    // The Link to menu never offers the clip itself.
    expect(linkOptions(clips[0], clips, numbers).map((o) => o.label)).toEqual(['2 · b', '3 · c']);
  });
});
