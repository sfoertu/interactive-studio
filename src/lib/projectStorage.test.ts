import { afterEach, describe, expect, it } from 'vitest';
import { resetProject } from '../test/helpers';
import { useProject } from '../store/project';
import { CURRENT_SCHEMA, LEGACY_KEY } from './projectFormat';
import { configureStorage, onSaveEvent, storageState, type SaveEvent } from './projectStorage';

// Node has no IndexedDB, so the storage runs in its `local` mode (one project in localStorage) — the same
// path a browser without IndexedDB takes.
describe('project storage guards', () => {
  afterEach(() => {
    configureStorage({ readOnly: false, suspended: false });
    localStorage.clear();
    resetProject();
  });

  it('runs in local mode without IndexedDB and reports saves', () => {
    const events: SaveEvent[] = [];
    onSaveEvent((e) => events.push(e));
    expect(storageState().mode).toBe('local');
    useProject.getState().setTitle('Saved title');
    expect(JSON.parse(localStorage.getItem(LEGACY_KEY)!).state.title).toBe('Saved title');
    expect(events.at(-1)?.kind).toBe('saved');
  });

  it('refuses a project saved by a newer build and never writes over it', async () => {
    const newer = JSON.stringify({ state: { title: 'From the future', clips: [], futureField: 1 }, version: CURRENT_SCHEMA + 1 });
    localStorage.setItem(LEGACY_KEY, newer);
    await useProject.persist.rehydrate();
    expect(storageState()).toMatchObject({ refusedNewer: true, readOnly: true });
    expect(useProject.getState().title).not.toBe('From the future');
    useProject.getState().setTitle('Edited anyway');
    expect(localStorage.getItem(LEGACY_KEY)).toBe(newer);
  });

  it('writes nothing while read-only or suspended', () => {
    localStorage.setItem(LEGACY_KEY, 'untouched');
    configureStorage({ readOnly: true });
    useProject.getState().setTitle('A');
    configureStorage({ readOnly: false, suspended: true });
    useProject.getState().setTitle('B');
    expect(localStorage.getItem(LEGACY_KEY)).toBe('untouched');
  });

  it('the migration refuses versions newer than this build', () => {
    expect(() => useProject.persist.getOptions().migrate!({}, CURRENT_SCHEMA + 1)).toThrow(/newer/);
  });
});
