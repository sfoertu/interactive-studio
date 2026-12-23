import { beforeEach, describe, expect, it } from 'vitest';
import { PRESET_DESIGNS } from '../lib/choiceDesign';
import { resetProject } from '../test/helpers';
import * as legacy from '../test/legacyProjects';
import { CUT, useProject, type SequenceItem } from './project';

const KEY = 'interactive-studio:project';
const CURRENT_VERSION = 10;
type Migrated = ReturnType<typeof useProject.getState>;
const migrate = (state: unknown, version: number) => useProject.persist.getOptions().migrate!(state, version) as Migrated;

describe('persist migration of older projects', () => {
  it('the store is still at schema v10 (bump these fixtures with any new version)', () => {
    expect(useProject.persist.getOptions().version).toBe(CURRENT_VERSION);
  });

  it('v1 → timeline items from the clips, shared trim and volume move onto each item', () => {
    const m = migrate(legacy.v1(), 1);
    expect(m.sequence).toHaveLength(2);
    const [a, b] = m.sequence as SequenceItem[];
    expect(a).toMatchObject({ clipId: 'a', inPoint: 2, outPoint: 8, volume: 0.5, speed: 1, muted: false, fadeIn: 0, fadeOut: 0, transition: null, fx: [] });
    expect(a.effects).toEqual({ brightness: 1, contrast: 1, saturation: 1 });
    expect(b).toMatchObject({ clipId: 'b', inPoint: 0, outPoint: 5, volume: 1 });
    expect(a.id).not.toBe(b.id);
    const clipA = m.clips[0] as unknown as Record<string, unknown>;
    expect('inPoint' in clipA || 'outPoint' in clipA || 'volume' in clipA).toBe(false);
    expect(m.clips[0].choices[0]).toMatchObject({ label: 'Go', targetClipId: 'b', transition: CUT });
    expect(m.selectedItemId).toBeNull();
    expect(m.startClipId).toBe('a');
    expect(m.choiceDesign).toEqual(PRESET_DESIGNS.classic);
    expect(m.overlays).toEqual([]);
  });

  it('v3 → volume from the clip, transitions become crossfades, effects lists added', () => {
    const m = migrate(legacy.v3(), 3);
    expect(m.sequence[0]).toMatchObject({ id: 'i1', inPoint: 1, outPoint: 9, volume: 0.8, fx: [] });
    expect(m.sequence[1]).toMatchObject({ id: 'i2', volume: 1, transition: { fromItemId: 'i1', duration: 1, kind: 'crossfade' } });
    expect(m.clips[1].choices[0].transition).toEqual(CUT);
  });

  it('v6 → keeps choice transitions and overlays, gets the Classic look', () => {
    const m = migrate(legacy.v6(), 6);
    expect(m.clips[0].choices[0].transition).toEqual({ kind: 'crossfade', duration: 1 });
    expect(m.overlays).toHaveLength(1);
    expect(m.selectedOverlayId).toBeNull();
    expect(m.choiceDesign).toEqual(PRESET_DESIGNS.classic);
  });

  it('v8 → partial design filled from its preset, out-of-range values clamped, dimming stays off', () => {
    const m = migrate(legacy.v8(), 8);
    expect(m.choiceDesign.preset).toBe('editorial');
    expect(m.choiceDesign.opacity).toBe(1);
    expect(m.choiceDesign.stagger).toBe(0.2);
    expect(m.choiceDesign.font).toBe(PRESET_DESIGNS.editorial.font);
    expect(m.choiceDesign.focusDimming).toBe(false);
    expect(m.choiceDesign.timerSeconds).toBe(0);
  });

  it('v10 → unknown stamps dropped, title runs cleaned, scene designs clamped', () => {
    const m = migrate(legacy.v10(), 10);
    const [c1, c2] = m.clips[0].choices;
    expect(c1.stamp).toBeUndefined();
    expect(c2.stamp).toBe('nextLevel');
    expect(c1.title).toEqual([{ text: 'Go' }, { text: ' now', b: true }]);
    expect(m.clips[0].choiceDesign).toMatchObject({ preset: 'minimalLine', offsetX: 0.45, scale: 1.6 });
    expect(m.choiceDesign).toMatchObject({ preset: 'cinemaGlass', focusDimming: true, timerSeconds: 30, kicker: 'Choose' });
  });
});

describe('loading stored projects (rehydrate from localStorage)', () => {
  beforeEach(() => {
    localStorage.clear();
    resetProject();
  });

  it('a v1 project saved by an old build opens migrated', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: legacy.v1(), version: 1 }));
    await useProject.persist.rehydrate();
    const s = useProject.getState();
    expect(s.title).toBe('Legacy story');
    expect(s.sequence.map((i) => [i.clipId, i.inPoint, i.outPoint])).toEqual([
      ['a', 2, 8],
      ['b', 0, 5],
    ]);
    expect(s.choiceDesign.preset).toBe('classic');
  });

  it('a current project round-trips unchanged and only metadata is written', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: migrate(legacy.v10(), 10), version: CURRENT_VERSION }));
    await useProject.persist.rehydrate();
    const before = useProject.getState();
    useProject.getState().setTitle('Renamed');
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.version).toBe(CURRENT_VERSION);
    expect(stored.state.title).toBe('Renamed');
    expect(stored.state.sequence).toEqual(before.sequence);
    expect(stored.state.clips).toEqual(before.clips);
    // Never a blob / object URL in localStorage.
    expect(localStorage.getItem(KEY)).not.toMatch(/blob:/);
    expect(Object.keys(stored.state).sort()).toEqual(
      ['activeClipId', 'aspectRatio', 'choiceDesign', 'clips', 'overlays', 'selectedItemId', 'selectedOverlayId', 'sequence', 'startClipId', 'tab', 'timelineZoom', 'title'].sort(),
    );
  });
});
