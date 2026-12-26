import { beforeEach, describe, expect, it } from 'vitest';
import { PRESET_DESIGNS } from '../lib/choiceDesign';
import { resetProject } from '../test/helpers';
import * as legacy from '../test/legacyProjects';
import { fxFrame, glPasses } from '../lib/fx';
import { layoutOverlayText, overlayAnimFrame } from '../lib/overlayText';
import { buildLayout, computeFrame, transitionStyle } from '../lib/sequence';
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
      ['activeClipId', 'aspectRatio', 'choiceDesign', 'clips', 'lastSerial', 'overlays', 'selectedItemId', 'selectedOverlayId', 'sequence', 'startClipId', 'tab', 'timelineZoom', 'title'].sort(),
    );
  });
});

describe('loading drops links that cannot be followed', () => {
  beforeEach(() => {
    localStorage.clear();
    resetProject();
  });

  it('a current project with empty, missing or self links opens without them', async () => {
    const state = migrate(legacy.v10(), 10) as { clips: { id: string; choices: { id: string; label: string; targetClipId: string | null }[] }[] };
    const [a, b] = state.clips;
    a.choices = [
      { id: 'keep', label: 'To B', targetClipId: b.id },
      { id: 'self', label: 'Loop', targetClipId: a.id },
      { id: 'empty', label: 'Empty', targetClipId: null },
    ];
    b.choices = [{ id: 'gone', label: 'Gone', targetClipId: 'deleted-scene' }];
    localStorage.setItem(KEY, JSON.stringify({ state, version: CURRENT_VERSION }));
    await useProject.persist.rehydrate();
    const s = useProject.getState();
    expect(s.clips[0].choices.map((c) => c.id)).toEqual(['keep']);
    expect(s.clips[1].choices).toEqual([]);
  });
});

describe('projects from a newer build with unknown effect / transition kinds (K-1)', () => {
  beforeEach(() => {
    localStorage.clear();
    resetProject();
  });

  const open = async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: legacy.v10FromNewerBuild(), version: CURRENT_VERSION }));
    await useProject.persist.rehydrate();
    return useProject.getState();
  };
  const unknownFx = () => legacy.v10FromNewerBuild().sequence[0].fx[0];

  it('opens, lays out and renders every frame without a crash', async () => {
    const s = await open();
    expect(s.sequence[0].fx[0]).toEqual(unknownFx());
    const lay = buildLayout(s.sequence, s.clips);
    expect(lay.items[1].transitionKind).toBe('futureSweep');
    for (let t = 0; t <= lay.total; t += 0.25) {
      const frame = computeFrame(lay, t);
      for (const it of lay.items) {
        const u = t - it.start;
        expect(() => fxFrame(it.fx, u, 1920)).not.toThrow();
        expect(fxFrame(it.fx, u, 1920).active).not.toContain('futureGlow');
        expect(glPasses(it.fx, u)).toEqual([]);
      }
      // The unknown transition plays as a crossfade, in the monitor and in the export (same function).
      expect(transitionStyle(frame.kind, frame.fade, 'in')).toEqual(transitionStyle('crossfade', frame.fade, 'in'));
    }
  });

  it('keeps the unknown values unchanged through edits and saving', async () => {
    await open();
    useProject.getState().setTitle('Edited in an older build');
    let stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.version).toBe(CURRENT_VERSION);
    expect(stored.state.sequence[0].fx[0]).toEqual(unknownFx());
    expect(stored.state.sequence[1].transition).toEqual(legacy.v10FromNewerBuild().sequence[1].transition);

    // Edits on the copy move / clamp the effect like any other, but never drop or rewrite it.
    const s = useProject.getState();
    s.setItemSettings(s.sequence[0].id, { volume: 0.5 });
    s.updateFx(s.sequence[0].id, 'fx-new', { start: 1.5 });
    stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.state.sequence[0].fx[0]).toEqual({ ...unknownFx(), start: 1.5 });
  });

  it('keeps overlay animations, known and unknown, and animates only the known part', async () => {
    const s = await open();
    const fixture = legacy.v10FromNewerBuild().overlays;
    expect(s.overlays).toEqual(fixture);
    const layout = layoutOverlayText(s.overlays[1], 1920, 54, (t) => t.length * 50);
    for (let t = 0; t <= 6; t += 0.1) {
      for (const o of s.overlays) expect(() => overlayAnimFrame(o, t, layout)).not.toThrow();
    }
    // The unknown entrance is drawn static; the known exit still runs.
    expect(overlayAnimFrame(s.overlays[1], 1.05, layout)!.words.every((w) => w.opacity === 1 && w.scale === 1)).toBe(true);
    expect(overlayAnimFrame(s.overlays[1], 4.99, layout)!.words[0].opacity).toBeLessThan(0.1);
    useProject.getState().updateOverlay('o-future', { x: 40 });
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.state.overlays[1]).toEqual({ ...fixture[1], x: 40 });
  });

  it('split hands the unknown effect to its part with its kind and settings', async () => {
    const s = await open();
    expect(s.splitItem(s.sequence[0].id, 2)).toBeTruthy();
    const [first, second] = useProject.getState().sequence;
    const { id: _id, start: _s, duration: _d, ...rest } = unknownFx();
    expect(first.fx[0]).toMatchObject({ ...rest, id: 'fx-new', start: 1, duration: 1 });
    expect(second.fx.find((e) => (e.kind as string) === 'futureGlow')).toMatchObject({ ...rest, start: 0, duration: 1 });
  });
});
