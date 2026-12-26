import { describe, expect, it } from 'vitest';
import { assignSerials, clipTag, type Clip } from '../store/project';
import { branchPath, drillTrail, editorLinkRows, footerHostId, levelColumns, levelLinks, levelPath, storyLevels, storyRootId } from './sceneOrder';

const clip = (id: string, targets: string[] = [], serial?: number): Clip =>
  ({ id, name: id, serial, choices: targets.map((t, i) => ({ id: `${id}-${i}`, label: `B${i}`, targetClipId: t })) }) as unknown as Clip;

describe('story levels', () => {
  // a → b, c; b → d; c → d, a (cycle back to the start); e is not linked from anywhere.
  const clips = [clip('a', ['b', 'c']), clip('b', ['d']), clip('c', ['d', 'a']), clip('d'), clip('e', ['a'])];

  it('L0 is the start scene, else the first timeline clip, else the first clip', () => {
    expect(storyRootId(clips, 'c', 'b')).toBe('c');
    expect(storyRootId(clips, null, 'b')).toBe('b');
    expect(storyRootId(clips, 'gone', null)).toBe('a');
    expect(storyRootId([], null, null)).toBeNull();
  });

  it('levels are shortest link distances from L0; cycles end the search; unreached clips have none', () => {
    const lv = storyLevels(clips, 'a');
    expect(lv.level).toEqual({ a: 0, b: 1, c: 1, d: 2 });
    expect(lv.maxLevel).toBe(2);
    expect(lv.reached).toBe(4);
    expect(levelPath(lv, 'd')).toEqual(['a', 'b', 'd']);
    expect(levelPath(lv, 'e')).toEqual([]);
  });

  it('changing the start scene recomputes every level', () => {
    const lv = storyLevels(clips, 'c');
    expect(lv.level).toEqual({ c: 0, d: 1, a: 1, b: 2 });
    expect(storyLevels(clips, 'e').level).toEqual({ e: 0, a: 1, b: 2, c: 2, d: 3 });
  });

  it('a self-link or a link to a missing clip adds no level', () => {
    const lv = storyLevels([clip('a', ['a', 'zz', 'b']), clip('b')], 'a');
    expect(lv.level).toEqual({ a: 0, b: 1 });
  });

  it('drilling down follows the trail; Back / breadcrumb jumps shorten it; a stale trail falls back to the shortest path', () => {
    const lv = storyLevels(clips, 'a');
    let trail = drillTrail(branchPath(lv, clips, [], 'a'), 'c'); // START → c
    expect(trail).toEqual(['a', 'c']);
    trail = drillTrail(branchPath(lv, clips, trail, 'c'), 'd'); // c → d (not the shortest a → b → d)
    expect(branchPath(lv, clips, trail, 'd')).toEqual(['a', 'c', 'd']);
    expect(drillTrail(['a', 'c'], 'a')).toEqual(['a']); // c leads back to START: the trail returns to it
    expect(branchPath(lv, clips, ['a', 'c', 'd'], 'b')).toEqual(['a', 'b']); // selected elsewhere
    expect(branchPath(lv, clips, ['b', 'd'], 'd')).toEqual(['a', 'b', 'd']); // does not start at L0
    expect(branchPath(lv, clips, ['a', 'b', 'c'], 'c')).toEqual(['a', 'c']); // b does not lead to c
  });
});

describe('fixed clip IDs', () => {
  it('missing numbers are given in list order after the highest one, and never change', () => {
    const list = assignSerials([clip('a', [], 3), clip('b'), clip('c', [], 1), clip('d')]);
    expect(list.map((c) => c.serial)).toEqual([3, 4, 1, 5]);
    expect(assignSerials(list)).toBe(list);
    expect(clipTag(list[2], list)).toBe('#01');
    expect(clipTag(list[0], list)).toBe('#03');
  });

  it('the Story Flow menu pairs choice numbers with fixed IDs', () => {
    const list = assignSerials([clip('a', ['d', 'b']), clip('b'), clip('c'), clip('d')]);
    expect(editorLinkRows(list[0], list).map((r) => `${r.number ?? '-'}:${r.tag}`)).toEqual(['1:#04', '2:#02', '-:#03']);
  });
});

describe('Story Tree columns and the branch panel', () => {
  it('one column per level in search order, then the clips L0 does not reach', () => {
    const clips = [clip('a', ['c', 'b']), clip('b', ['d']), clip('c'), clip('d'), clip('e')];
    expect(levelColumns(clips, storyLevels(clips, 'a'))).toEqual({ levels: [['a'], ['c', 'b'], ['d']], unreached: ['e'] });
    expect(levelColumns([], storyLevels([], null))).toEqual({ levels: [], unreached: [] });
  });
});

describe('remove level', () => {
  it('lists only the choices that lead from the level above into the level; L0 has none', () => {
    // a → b, c (L1); b → d (L2), b → a (a back link); c → b (sideways, b is already L1); d → e (L3)
    const clips = [clip('a', ['b', 'c']), clip('b', ['d', 'a']), clip('c', ['b']), clip('d', ['e']), clip('e')];
    const levels = storyLevels(clips, 'a');
    expect(levelLinks(0, clips, levels)).toEqual([]);
    expect(levelLinks(1, clips, levels)).toEqual([{ clipId: 'a', choiceId: 'a-0' }, { clipId: 'a', choiceId: 'a-1' }]);
    expect(levelLinks(2, clips, levels)).toEqual([{ clipId: 'b', choiceId: 'b-0' }]);
    // Without those choices the level and everything below it are no longer reached.
    const cut = clips.map((c) => (c.id === 'b' ? { ...c, choices: c.choices.filter((ch) => ch.id !== 'b-0') } : c));
    const after = storyLevels(cut, 'a');
    expect(after.maxLevel).toBe(1);
    expect(levelColumns(cut, after).unreached).toEqual(['d', 'e']);
  });
});

describe('Story Flow footer target (Add Video / Add Level)', () => {
  it('is the selected clip on the story path, else the Start Point — never a Not linked clip', () => {
    const clips = [clip('a', ['b']), clip('b'), clip('e')];
    const levels = storyLevels(clips, 'a');
    expect(footerHostId(levels, 'b')).toBe('b');
    expect(footerHostId(levels, 'a')).toBe('a');
    expect(footerHostId(levels, 'e')).toBe('a');
    expect(footerHostId(levels, null)).toBe('a');
  });

  it('with no links at all, every clip but L0 is Not linked and the footer adds Level 1 to L0', () => {
    const clips = [clip('a'), clip('b'), clip('c')];
    const levels = storyLevels(clips, 'a');
    expect(levels.maxLevel).toBe(0);
    expect(footerHostId(levels, 'c')).toBe('a');
    expect(levels.level[footerHostId(levels, 'c')!] + 1).toBe(1);
  });
});

describe('unlimited levels', () => {
  it('a chain of any depth gets L0 … L6 with one column per level, colours cycling after L4', async () => {
    const { levelTone } = await import('./levelColor');
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const clips = ids.map((id, i) => clip(id, ids[i + 1] ? [ids[i + 1]] : []));
    const levels = storyLevels(clips, 'a');
    expect(levels.maxLevel).toBe(6);
    expect(ids.map((id) => levels.level[id])).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(levelColumns(clips, levels).levels).toHaveLength(7);
    expect(levelTone(3).solid).toContain('violet');
    expect(levelTone(4).solid).toContain('rose');
    expect(levelTone(5).solid).toBe(levelTone(1).solid);
  });

  it('linking a L2 clip to a Not linked clip makes Level 3; linking it to a clip already on a level adds none', () => {
    const base = [clip('s', ['b', 'c']), clip('b', ['d', 'e']), clip('c'), clip('d'), clip('e'), clip('x')];
    expect(storyLevels(base, 's').maxLevel).toBe(2);
    const toNew = base.map((c) => (c.id === 'e' ? clip('e', ['x']) : c));
    expect(storyLevels(toNew, 's').level.x).toBe(3);
    const loop = base.map((c) => (c.id === 'e' ? clip('e', ['s']) : c));
    expect(storyLevels(loop, 's').maxLevel).toBe(2);
  });
});
