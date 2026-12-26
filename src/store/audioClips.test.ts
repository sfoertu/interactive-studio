import { beforeEach, describe, expect, it } from 'vitest';
import { audioEnd } from '../lib/audio';
import { buildLayout, itemGain } from '../lib/sequence';
import { itemId, layout, project, resetProject, seq, store } from '../test/helpers';
import * as legacy from '../test/legacyProjects';
import { beginGesture, endGesture, redo, undo } from './history';
import { normalizeAudioClips, useProject, type AudioClip } from './project';

const KEY = 'interactive-studio:project';
const audio = () => store().audioClips;
const byId = (id: string) => audio().find((a) => a.id === id)!;

describe('free audio clips (lanes A2…)', () => {
  beforeEach(() => {
    project(['music', 30], ['voice', 6], ['sfx', 2]);
  });

  it('adding places the whole source at its start, without touching V1', () => {
    const before = seq();
    const id = store().addAudioClip('voice', 4);
    expect(byId(id)).toMatchObject({ clipId: 'voice', start: 4, inPoint: 0, outPoint: 6, lane: 0, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 });
    expect(seq()).toBe(before);
    expect(store().addAudioClip('missing', 0)).toBe('');
  });

  it('an overlapping clip that would hide another is routed to the next lane', () => {
    store().addAudioClip('music', 0);
    const sfx = store().addAudioClip('sfx', 5, 0);
    expect(byId(sfx).lane).toBe(1);
    // A partial overlap on the same lane is allowed (it crossfades).
    const voice = store().addAudioClip('voice', 27, 0);
    expect(byId(voice).lane).toBe(0);
  });

  it('updates are clamped: start ≥ 0, trim inside the source, gain 0–2, fades inside the clip', () => {
    const id = store().addAudioClip('voice', 4);
    store().updateAudioClip(id, { start: -3 });
    expect(byId(id).start).toBe(0);
    store().updateAudioClip(id, { outPoint: 99 });
    expect(byId(id).outPoint).toBe(6);
    store().updateAudioClip(id, { inPoint: 5.95 });
    expect(byId(id).inPoint).toBeCloseTo(5.8);
    store().updateAudioClip(id, { inPoint: 0, volume: 2.5 });
    expect(byId(id).volume).toBe(2);
    store().updateAudioClip(id, { volume: -1 });
    expect(byId(id).volume).toBe(0);
    store().updateAudioClip(id, { fadeIn: 4 });
    store().updateAudioClip(id, { fadeOut: 4 });
    expect(byId(id)).toMatchObject({ fadeIn: 4, fadeOut: 2 });
    // A Fade In edit gives way to the Fade Out (never shortens it).
    store().updateAudioClip(id, { fadeIn: 6 });
    expect(byId(id)).toMatchObject({ fadeIn: 4, fadeOut: 2 });
  });

  it('split cuts one clip into two that play back to back', () => {
    const id = store().addAudioClip('voice', 4);
    store().updateAudioClip(id, { fadeIn: 1, fadeOut: 1 });
    const second = store().splitAudioClip(id, 7)!;
    expect(second).toBeTruthy();
    const a = byId(id);
    const b = byId(second);
    expect(a).toMatchObject({ start: 4, inPoint: 0, outPoint: 3, fadeIn: 1, fadeOut: 0 });
    expect(b).toMatchObject({ start: 7, inPoint: 3, outPoint: 6, fadeIn: 0, fadeOut: 1, lane: a.lane });
    expect(audioEnd(a)).toBe(b.start);
    expect(store().splitAudioClip(id, 4.1)).toBeNull();
    expect(store().splitAudioClip(id, 20)).toBeNull();
  });

  it('removing a clip from Media removes its audio clips; removing an audio clip closes its lane', () => {
    store().addAudioClip('music', 0);
    const sfx = store().addAudioClip('sfx', 5);
    // A lane far below the others is clamped to the first new lane.
    store().addAudioClip('voice', 40, 5);
    expect(audio().map((a) => a.lane)).toEqual([0, 1, 2]);
    store().removeAudioClip(sfx);
    expect(audio().map((a) => a.lane)).toEqual([0, 1]);
    store().removeClip('music');
    expect(audio().map((a) => a.clipId)).toEqual(['voice']);
  });

  it('a drag is one undo step, and undo / redo restore audio clips', () => {
    const id = store().addAudioClip('voice', 4);
    beginGesture();
    for (const start of [5, 6, 7, 8]) store().updateAudioClip(id, { start });
    endGesture();
    expect(byId(id).start).toBe(8);
    undo();
    expect(byId(id).start).toBe(4);
    redo();
    expect(byId(id).start).toBe(8);
    beginGesture();
    for (const volume of [1.2, 1.5, 1.8]) store().updateAudioClip(id, { volume });
    endGesture();
    undo();
    expect(byId(id).volume).toBe(1);
    undo(); // the move
    undo(); // the add
    expect(audio()).toEqual([]);
  });
});

describe('A1 (audio of V1 copies): equal-power transition mix, gain up to 200 %', () => {
  it('crossfading copies keep constant power and the volume can go above 100 %', () => {
    project(['a', 10], ['b', 10]);
    store().setOverlap(itemId(1), 2);
    store().setItemSettings(itemId(0), { volume: 1.6 });
    const L = layout();
    const [a, b] = L.items;
    expect(itemGain(L, a, 4)).toBeCloseTo(1.6);
    for (const t of [8.2, 9, 9.8]) {
      const ga = itemGain(L, a, t) / 1.6;
      const gb = itemGain(L, b, t);
      expect(ga * ga + gb * gb).toBeCloseTo(1, 5);
    }
    // Silent outside its own range.
    expect(itemGain(L, b, 7)).toBe(0);
    expect(itemGain(buildLayout(seq(), store().clips), a, 11)).toBe(0);
  });
});

describe('stored audio clips', () => {
  beforeEach(() => {
    localStorage.clear();
    resetProject();
  });

  it('normalizeAudioClips drops clips whose source is gone and clamps the rest', () => {
    project(['a', 5]);
    const clips = store().clips;
    const raw = [
      { id: 'x', clipId: 'a', start: -1, inPoint: 0, outPoint: 9, lane: 3, volume: 7, muted: false, fadeIn: 0, fadeOut: 0 },
      { id: 'y', clipId: 'gone', start: 0, inPoint: 0, outPoint: 1, lane: 0, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 },
    ] as AudioClip[];
    expect(normalizeAudioClips(raw, clips)).toEqual([
      { id: 'x', clipId: 'a', start: 0, inPoint: 0, outPoint: 5, lane: 0, volume: 2, muted: false, fadeIn: 0, fadeOut: 0 },
    ]);
    expect(normalizeAudioClips(undefined, clips)).toEqual([]);
    const ok = [{ id: 'z', clipId: 'a', start: 1, inPoint: 0, outPoint: 2, lane: 0, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 }];
    expect(normalizeAudioClips(ok, clips)).toBe(ok);
  });

  it('an older project without audio clips opens with none, and stores none', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: legacy.v10(), version: 10 }));
    await useProject.persist.rehydrate();
    expect(store().audioClips).toEqual([]);
    store().setTitle('Renamed');
    expect('audioClips' in JSON.parse(localStorage.getItem(KEY)!).state).toBe(false);
  });

  it('audio clips round-trip through storage (schema stays v10)', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: legacy.v10(), version: 10 }));
    await useProject.persist.rehydrate();
    const clipId = store().clips[0].id;
    const id = store().addAudioClip(clipId, 1.5);
    store().updateAudioClip(id, { volume: 1.4, fadeIn: 0.5 });
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.version).toBe(10);
    expect(stored.state.audioClips).toEqual(store().audioClips);
    resetProject();
    localStorage.setItem(KEY, JSON.stringify(stored)); // resetting wrote a blank project
    await useProject.persist.rehydrate();
    expect(store().audioClips).toEqual(stored.state.audioClips);
  });
});

describe('imported audio sources and Detach', () => {
  beforeEach(() => {
    project(['a', 10], ['b', 8]);
  });

  it('an audio source is never put on V1, made active, or offered as a story scene', async () => {
    const { makeClip } = await import('../test/helpers');
    const { storyLevels, storyRootId, editorLinkRows } = await import('../lib/sceneOrder');
    const before = seq();
    store().addClip(makeClip('song', 30, { kind: 'audio' }));
    expect(seq()).toBe(before);
    expect(store().activeClipId).not.toBe('song');
    expect(store().insertItem('song', 0)).toBe('');
    store().addChoice('a', 'song');
    expect(store().clips.find((c) => c.id === 'a')!.choices).toHaveLength(0);
    const clips = store().clips;
    expect(storyRootId([clips[2], ...clips.slice(0, 2)], null, null)).toBe('a');
    expect(storyLevels(clips, 'song').rootId).toBeNull();
    expect(editorLinkRows(clips[0], clips).map((r) => r.id)).toEqual(['b']);
  });

  it('Detach moves a copy’s sound to a lane with its trim, volume and fades and mutes the copy — one undo step', () => {
    store().setItemSettings(itemId(1), { volume: 1.4, fadeIn: 0.5, fadeOut: 1 });
    store().setTrim(itemId(1), { inPoint: 1, outPoint: 6 });
    const item = seq()[1];
    const id = store().detachItemAudio(item.id)!;
    const a = byId(id);
    expect(a).toMatchObject({ clipId: 'b', start: layout().items[1].start, inPoint: item.inPoint, outPoint: item.outPoint, volume: 1.4, fadeIn: 0.5, fadeOut: 1, muted: false });
    expect(seq()[1].muted).toBe(true);
    undo();
    expect(audio()).toHaveLength(0);
    expect(seq()[1].muted).toBe(false);
  });

  it('Detach refuses only copies not at 1×', () => {
    store().setItemSettings(itemId(1), { speed: 2 });
    expect(store().detachItemAudio(itemId(1))).toBeNull();
    expect(audio()).toHaveLength(0);
  });

  it('Detach is never locked: Restore brings the sound back in one undo step, a deleted copy can be detached again', () => {
    const item = itemId(0);
    const first = store().detachItemAudio(item)!;
    expect(byId(first).detachedFrom).toBe(item);
    // Already detached (muted): another copy can still be detached.
    const second = store().detachItemAudio(item)!;
    expect(second).not.toBe(first);
    expect(audio().filter((a) => a.detachedFrom === item)).toHaveLength(2);
    // Restore: unmuted, both detached copies gone — one undo step.
    store().restoreItemAudio(item);
    expect(seq()[0].muted).toBe(false);
    expect(audio()).toHaveLength(0);
    undo();
    expect(seq()[0].muted).toBe(true);
    expect(audio()).toHaveLength(2);
    // The user deletes the detached clips: the muted copy detaches again.
    store().removeAudioClip(first);
    store().removeAudioClip(second);
    const again = store().detachItemAudio(item)!;
    expect(byId(again)).toMatchObject({ detachedFrom: item, clipId: 'a' });
    // Restore without removing keeps the copy.
    store().restoreItemAudio(item, false);
    expect(seq()[0].muted).toBe(false);
    expect(audio()).toHaveLength(1);
  });

  it('detachedFrom survives a reload; a broken value is dropped', () => {
    const clips = store().clips;
    const base = { id: 'x', clipId: 'a', start: 0, inPoint: 0, outPoint: 2, lane: 0, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 };
    expect(normalizeAudioClips([{ ...base, detachedFrom: 'item-1' }], clips)[0].detachedFrom).toBe('item-1');
    expect('detachedFrom' in normalizeAudioClips([{ ...base, detachedFrom: 7 }], clips)[0]).toBe(false);
  });
});

describe('detached audio is fully independent of its video copy', () => {
  beforeEach(() => {
    project(['a', 10], ['b', 8]);
  });
  // Timing, trim, gain and fades never change; only the lane may (out of A1 when linked sound would overlap it).
  const snapshot = (id: string) => {
    const { lane: _lane, ...rest } = byId(id);
    void _lane;
    return JSON.stringify(rest);
  };

  it('moving, trimming, splitting, muting or deleting the video copy never touches the detached clip', () => {
    const item = itemId(1);
    const id = store().detachItemAudio(item)!;
    const before = snapshot(id);
    store().moveItem(item, 0);
    expect(snapshot(id)).toBe(before);
    store().setTrim(item, { inPoint: 2, outPoint: 5 });
    expect(snapshot(id)).toBe(before);
    store().splitItem(item, layout().items.find((i) => i.id === item)!.start + 1);
    expect(snapshot(id)).toBe(before);
    store().setItemSettings(item, { muted: false, volume: 0.3, fadeIn: 1 });
    expect(snapshot(id)).toBe(before);
    for (const i of [...seq()]) store().removeItem(i.id);
    expect(seq()).toHaveLength(0);
    expect(snapshot(id)).toBe(before);
  });

  it('moving, trimming, splitting, muting or deleting the detached clip never touches the video', () => {
    const id = store().detachItemAudio(itemId(0))!;
    const before = JSON.stringify(seq());
    store().updateAudioClip(id, { start: 7, lane: 1 });
    store().updateAudioClip(id, { inPoint: 1, outPoint: 4, muted: true, volume: 1.8, fadeOut: 0.5 });
    const second = store().splitAudioClip(id, byId(id).start + 1)!;
    store().removeAudioClip(second);
    store().removeAudioClip(id);
    expect(JSON.stringify(seq())).toBe(before);
  });
});

describe('splitting an audio clip at the playhead', () => {
  beforeEach(() => {
    project(['music', 30]);
  });

  it('gives two independent pieces with continuous In / Out, start and duration, keeping volume and outer fades', () => {
    const id = store().addAudioClip('music', 2);
    store().updateAudioClip(id, { inPoint: 3, outPoint: 13, volume: 1.4, fadeIn: 1.5, fadeOut: 2, muted: false });
    const a = byId(id);
    const second = store().splitAudioClip(id, 7.25)!;
    const [p1, p2] = [byId(id), byId(second)];
    expect(p1).toMatchObject({ start: 2, inPoint: 3, outPoint: 8.25, volume: 1.4, fadeIn: 1.5, fadeOut: 0, lane: a.lane });
    expect(p2).toMatchObject({ start: 7.25, inPoint: 8.25, outPoint: 13, volume: 1.4, fadeIn: 0, fadeOut: 2, lane: a.lane });
    expect(audioEnd(p1)).toBeCloseTo(p2.start, 9);
    expect(p1.outPoint).toBe(p2.inPoint);
    expect(p1.outPoint - p1.inPoint + (p2.outPoint - p2.inPoint)).toBeCloseTo(a.outPoint - a.inPoint, 9);
    // Each piece edits on its own.
    store().updateAudioClip(second, { start: 20, muted: true });
    expect(byId(id)).toMatchObject({ start: 2, muted: false });
    store().removeAudioClip(id);
    expect(byId(second)).toMatchObject({ start: 20, inPoint: 8.25 });
  });

  it('is one undo / redo step, and refuses cuts outside or within 0.2 s of the edges', () => {
    const id = store().addAudioClip('music', 0);
    expect(store().splitAudioClip(id, 0.1)).toBeNull();
    expect(store().splitAudioClip(id, 29.9)).toBeNull();
    expect(store().splitAudioClip(id, 31)).toBeNull();
    store().splitAudioClip(id, 10);
    expect(audio()).toHaveLength(2);
    undo();
    expect(audio()).toHaveLength(1);
    expect(byId(id)).toMatchObject({ inPoint: 0, outPoint: 30 });
    redo();
    expect(audio()).toHaveLength(2);
  });

  it('numbers the pieces of one source in time order (#ID.1, #ID.2)', async () => {
    const { audioSegment, segmentSuffix } = await import('../lib/audio');
    const id = store().addAudioClip('music', 0);
    expect(segmentSuffix(audioSegment(audio(), byId(id)))).toBe('');
    const second = store().splitAudioClip(id, 10)!;
    expect(segmentSuffix(audioSegment(audio(), byId(id)))).toBe('.1');
    expect(segmentSuffix(audioSegment(audio(), byId(second)))).toBe('.2');
  });

  it('each piece’s .wav buffer is exactly that piece’s length', async () => {
    const { renderClipChannels } = await import('../lib/export/audioExport');
    const sr = 48000;
    const source = { numberOfChannels: 2, sampleRate: sr, length: 30 * sr, getChannelData: () => new Float32Array(30 * sr).fill(0.5) };
    const id = store().addAudioClip('music', 0);
    store().updateAudioClip(id, { inPoint: 4, outPoint: 9 });
    const second = store().splitAudioClip(id, 2)!;
    const [p1, p2] = [byId(id), byId(second)];
    const r1 = renderClipChannels(source, p1);
    const r2 = renderClipChannels(source, p2);
    expect(r1[0]).toHaveLength(Math.round((p1.outPoint - p1.inPoint) * sr));
    expect(r2[0]).toHaveLength(Math.round((p2.outPoint - p2.inPoint) * sr));
    expect(r1[0].length + r2[0].length).toBe(5 * sr);
    expect(r1[0].length).toBe(2 * sr);
  });
});

describe('Detach stays in place on A1', () => {
  beforeEach(() => {
    project(['a', 10], ['b', 8], ['c', 6]);
  });

  it('the detached clip takes the copy’s place on A1 — no A2 lane — with the copy’s exact timing and settings', async () => {
    const { a1Blocked, isDetached } = await import('./project');
    const { A1_LANE, laneCount } = await import('../lib/audio');
    store().setItemSettings(itemId(1), { volume: 1.3, fadeIn: 0.4, fadeOut: 0.6 });
    store().setTrim(itemId(1), { inPoint: 1, outPoint: 7 });
    const item = layout().items[1];
    const id = store().detachItemAudio(item.id)!;
    expect(byId(id)).toMatchObject({ lane: A1_LANE, start: item.start, inPoint: 1, outPoint: 7, volume: 1.3, fadeIn: 0.4, fadeOut: 0.6, detachedFrom: item.id });
    expect(laneCount(audio())).toBe(0); // no lane under A1
    expect(isDetached(audio(), item.id)).toBe(true);
    // A1 is no longer taken by that copy's linked sound, only by its neighbours'.
    expect(a1Blocked(seq(), audio()).map((b) => b.id)).toEqual([itemId(0), itemId(2)]);
  });

  it('Restore reverts to the linked state: copy unmuted, its A1 clip gone, one undo step', () => {
    const item = itemId(0);
    const id = store().detachItemAudio(item)!;
    store().updateAudioClip(id, { volume: 0.5 });
    store().restoreItemAudio(item);
    expect(audio()).toHaveLength(0);
    expect(seq()[0].muted).toBe(false);
    undo();
    expect(byId(id)).toMatchObject({ lane: -1, volume: 0.5 });
    expect(seq()[0].muted).toBe(true);
  });

  it('a copy that overlaps a linked neighbour (transition) goes under A1; an explicit second copy too', () => {
    store().setOverlap(itemId(1), 1);
    const first = store().detachItemAudio(itemId(1))!;
    expect(byId(first).lane).toBe(0);
    const solo = store().detachItemAudio(itemId(2))!;
    expect(byId(solo).lane).toBe(-1);
    const again = store().detachItemAudio(itemId(2))!;
    expect(byId(again).lane).toBeGreaterThanOrEqual(0);
  });

  it('A1 stays clean: when linked sound comes back under an A1 clip, that clip moves under A1 in the same step', () => {
    const id = store().detachItemAudio(itemId(1))!; // b at 10–18 on A1
    expect(byId(id).lane).toBe(-1);
    store().moveItem(itemId(1), 0); // a (linked) now plays at 8–18, under the A1 clip
    expect(byId(id)).toMatchObject({ lane: 0, start: 10 });
    undo();
    expect(byId(id).lane).toBe(-1);
  });

  it('dragging a clip onto A1 is allowed only where no linked sound is', async () => {
    const { a1Blocked } = await import('./project');
    const { routeLane } = await import('../lib/audio');
    const id = store().addAudioClip('c', 30);
    const a = byId(id);
    expect(routeLane(audio(), { ...a, start: 30 }, -1, a1Blocked(seq(), audio()))).toBe(-1); // after the last copy
    expect(routeLane(audio(), { ...a, start: 2 }, -1, a1Blocked(seq(), audio()))).toBe(0); // over linked sound
    expect(routeLane(audio(), { ...a, start: 30 }, -1)).toBe(0); // A1 only when its spans are known
  });
});
