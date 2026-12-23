import { describe, expect, it } from 'vitest';
import { makeClip } from '../test/helpers';
import * as legacy from '../test/legacyProjects';
import {
  buildProjectFile,
  copyTitle,
  CURRENT_SCHEMA,
  FILE_FORMAT,
  parsePayload,
  parseProjectFile,
  projectFileName,
  schemaStatus,
  snapshotsToPrune,
  summarize,
  withTitle,
} from './projectFormat';

const state = () => ({
  title: 'Ad cut',
  clips: [makeClip('a', 10, { fileName: 'a.mp4', fileSize: 1234, thumbnail: 'data:image/jpeg;base64,AA' }), makeClip('b', 6, { fileName: 'b.webm' })],
  sequence: [
    { id: 'i1', clipId: 'a', inPoint: 0, outPoint: 10, speed: 1, transition: null },
    { id: 'i2', clipId: 'b', inPoint: 0, outPoint: 6, speed: 2, transition: { fromItemId: 'i1', duration: 1, kind: 'crossfade' } },
  ],
  overlays: [],
});

describe('project format', () => {
  it('classifies schema versions: older, current, newer, invalid', () => {
    expect(schemaStatus(1)).toBe('older');
    expect(schemaStatus(CURRENT_SCHEMA)).toBe('current');
    expect(schemaStatus(CURRENT_SCHEMA + 1)).toBe('newer');
    expect(schemaStatus('10')).toBe('invalid');
    expect(schemaStatus(undefined)).toBe('invalid');
  });

  it('reads persist payloads and rejects anything else', () => {
    expect(parsePayload(JSON.stringify({ state: { a: 1 }, version: 3 }))).toEqual({ state: { a: 1 }, version: 3 });
    expect(parsePayload('not json')).toBeNull();
    expect(parsePayload(JSON.stringify({ state: [], version: 1 }))).toBeNull();
    expect(parsePayload(null)).toBeNull();
  });

  it('summarizes a project for the list (speed- and crossfade-aware length)', () => {
    const s = summarize(state());
    expect(s).toMatchObject({ title: 'Ad cut', clipIds: ['a', 'b'], clipCount: 2, thumbnail: 'data:image/jpeg;base64,AA', fileNames: ['a.mp4', 'b.webm'] });
    expect(s.duration).toBeCloseTo(10 + 3 - 1);
    // Tolerant of older schemas and damaged data.
    expect(summarize(legacy.v1() as unknown as Record<string, unknown>).clipCount).toBe(2);
    expect(summarize({})).toMatchObject({ title: 'Untitled Story', clipCount: 0, duration: 0 });
  });

  it('names copies without clashing', () => {
    expect(copyTitle('Story', [])).toBe('Story (copy)');
    expect(copyTitle('Story', ['Story (copy)'])).toBe('Story (copy 2)');
    expect(copyTitle('Story (copy)', ['Story (copy)'])).toBe('Story (copy 2)');
    expect(copyTitle('Story', [], 'recovered')).toBe('Story (recovered)');
  });

  it('retitles a payload without touching the rest', () => {
    const out = JSON.parse(withTitle({ state: state(), version: 7 }, 'New'));
    expect(out.version).toBe(7);
    expect(out.state.title).toBe('New');
    expect(out.state.clips).toEqual(state().clips);
  });

  it('keeps the newest recovery points per project', () => {
    const list = [
      { id: 1, projectId: 'p', at: 1 },
      { id: 2, projectId: 'p', at: 3 },
      { id: 3, projectId: 'p', at: 2 },
      { id: 4, projectId: 'q', at: 1 },
    ];
    expect(snapshotsToPrune(list, 2)).toEqual([1]);
    expect(snapshotsToPrune(list, 1).sort()).toEqual([1, 3]);
  });
});

describe('project files', () => {
  it('round-trips the project and says video files are not included', () => {
    const text = buildProjectFile(state(), CURRENT_SCHEMA, new Date('2026-12-23T10:00:00Z'));
    const file = JSON.parse(text);
    expect(file).toMatchObject({ format: FILE_FORMAT, formatVersion: 1, schemaVersion: CURRENT_SCHEMA, mediaIncluded: false, savedAt: '2026-12-23T10:00:00.000Z' });
    expect(file.media).toEqual([
      { fileName: 'a.mp4', fileSize: 1234, duration: 10 },
      { fileName: 'b.webm', fileSize: expect.any(Number), duration: 6 },
    ]);
    expect(text).not.toMatch(/blob:/);
    const parsed = parseProjectFile(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload).toEqual({ state: state(), version: CURRENT_SCHEMA });
      expect(parsed.summary.clipCount).toBe(2);
    }
  });

  it('opens files of older schemas (migrated when loaded)', () => {
    const parsed = parseProjectFile(buildProjectFile(legacy.v3() as unknown as Record<string, unknown>, 3));
    expect(parsed.ok && parsed.payload.version).toBe(3);
  });

  it('refuses newer, foreign and damaged files', () => {
    const file = JSON.parse(buildProjectFile(state(), CURRENT_SCHEMA));
    const reject = (f: unknown) => parseProjectFile(typeof f === 'string' ? f : JSON.stringify(f));
    expect(reject({ ...file, schemaVersion: CURRENT_SCHEMA + 1 })).toMatchObject({ ok: false, reason: expect.stringMatching(/newer version/) });
    expect(reject({ ...file, formatVersion: 2 })).toMatchObject({ ok: false, reason: expect.stringMatching(/newer version/) });
    expect(reject({ ...file, format: 'other' })).toMatchObject({ ok: false });
    expect(reject('{')).toMatchObject({ ok: false });
    expect(reject({ ...file, schemaVersion: undefined })).toMatchObject({ ok: false });
    expect(reject({ ...file, project: { ...file.project, clips: 'x' } })).toMatchObject({ ok: false });
    expect(reject({ ...file, project: { ...file.project, sequence: {} } })).toMatchObject({ ok: false });
    expect(reject({ ...file, project: { ...file.project, clips: [{ name: 'no id' }] } })).toMatchObject({ ok: false });
  });

  it('makes safe file names', () => {
    expect(projectFileName('My: story / cut?')).toBe('My story cut.isproj.json');
    expect(projectFileName('   ')).toBe('Untitled Story.isproj.json');
  });
});
