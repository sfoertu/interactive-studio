import { beforeEach, describe, expect, it } from 'vitest';
import { itemId, project, resetProject, seq, store } from '../test/helpers';
import { redo, undo } from '../store/history';
import { useProject } from '../store/project';
import * as legacy from '../test/legacyProjects';
import {
  clampKey,
  clampKeys,
  colorAt,
  interpolate,
  moveKey,
  newTake,
  normalizeColorKeys,
  record,
  RECORD_GAP,
  rescaleKeys,
  shiftKeys,
  splitKeys,
  upsertKey,
  type ColorKey,
} from './colorKeys';

const N = { brightness: 1, contrast: 1, saturation: 1 };
const key = (t: number, brightness = 1, contrast = 1, saturation = 1): ColorKey => ({ t, brightness, contrast, saturation });

describe('colour keyframes: insertion', () => {
  it('inserts sorted and replaces a key within half a frame', () => {
    let keys = upsertKey([], 2, { ...N, brightness: 1.4 }, 10);
    keys = upsertKey(keys, 0, N, 10);
    keys = upsertKey(keys, 1, { ...N, contrast: 0.5 }, 10);
    expect(keys.map((k) => k.t)).toEqual([0, 1, 2]);
    keys = upsertKey(keys, 1.01, { ...N, contrast: 0.8 }, 10);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toEqual(key(1, 1, 0.8, 1));
  });

  it('snaps key times to whole frames', () => {
    expect(upsertKey([], 1.2345, N, 10)[0].t).toBeCloseTo(37 / 30);
  });
});

describe('colour keyframes: interpolation', () => {
  const keys = [key(0, 1), key(3, 1.4, 1.2, 0)];

  it('is linear between two keys', () => {
    expect(interpolate(keys, 1.5)).toEqual({ brightness: 1.2, contrast: 1.1, saturation: 0.5 });
    expect(interpolate(keys, 0.75).brightness).toBeCloseTo(1.1);
  });

  it('holds the first / last key outside the range', () => {
    expect(interpolate(keys, -1).brightness).toBe(1);
    expect(interpolate(keys, 99)).toEqual({ brightness: 1.4, contrast: 1.2, saturation: 0 });
  });

  it('walks several segments', () => {
    const k3 = [key(0, 0), key(1, 1), key(3, 2)];
    expect(interpolate(k3, 0.5).brightness).toBeCloseTo(0.5);
    expect(interpolate(k3, 2).brightness).toBeCloseTo(1.5);
    expect(interpolate(k3, 1).brightness).toBe(1);
  });

  it('uses the static colour without keys', () => {
    const effects = { brightness: 1.2, contrast: 1, saturation: 0.3 };
    expect(colorAt({ effects }, 5)).toBe(effects);
    expect(colorAt({ effects, colorKeys: [] }, 5)).toBe(effects);
    expect(colorAt({ effects, colorKeys: keys }, 3)).toEqual({ brightness: 1.4, contrast: 1.2, saturation: 0 });
  });
});

describe('colour keyframes: clamping', () => {
  it('clamps factors to 0–2 and time to the copy', () => {
    expect(clampKey(key(-2, 5, -1, Number.NaN), 4)).toEqual(key(0, 2, 0, 1));
    expect(clampKey(key(9, 1), 4).t).toBe(4);
  });

  it('sorts and merges keys that collapse onto one time', () => {
    const keys = clampKeys([key(5, 1.5), key(1), key(7, 0.5)], 4);
    expect(keys.map((k) => [k.t, k.brightness])).toEqual([
      [1, 1],
      [4, 0.5],
    ]);
  });

  it('a moved key stays between its neighbours', () => {
    const keys = [key(0), key(1), key(2)];
    expect(moveKey(keys, 1, 5, 3)[1].t).toBeCloseTo(2 - 1 / 30);
    expect(moveKey(keys, 1, -5, 3)[1].t).toBeCloseTo(1 / 30);
    expect(moveKey(keys, 2, 9, 3)[2].t).toBe(3);
  });

  it('shifting keeps the whole group inside the copy', () => {
    expect(shiftKeys([key(1), key(2)], 5, 3).map((k) => k.t)).toEqual([2, 3]);
    expect(shiftKeys([key(1), key(2)], -5, 3).map((k) => k.t)).toEqual([0, 1]);
  });

  it('rescales the keyed range onto new Start / End', () => {
    const keys = rescaleKeys([key(1), key(2), key(3)], 0, 4, 10);
    expect(keys.map((k) => k.t)).toEqual([0, 2, 4]);
    expect(rescaleKeys([key(1)], 3, 9, 10)[0].t).toBe(3);
  });

  it('cleans stored keys of any shape', () => {
    expect(normalizeColorKeys('x', 5)).toBeUndefined();
    expect(normalizeColorKeys([{ t: 'a' }, null], 5)).toBeUndefined();
    expect(normalizeColorKeys([{ t: 9, brightness: 3, contrast: 1, saturation: 1 }, { t: 1, brightness: 1, contrast: 1, saturation: 1 }], 5)).toEqual([key(1), key(5, 2)]);
  });

  it('splits into two parts that keep the colour at the cut', () => {
    const [a, b] = splitKeys([key(0, 1), key(4, 2)], 1, 6);
    expect(a!.map((k) => [k.t, k.brightness])).toEqual([
      [0, 1],
      [1, 1.25],
    ]);
    expect(b!.map((k) => [k.t, k.brightness])).toEqual([
      [0, 1.25],
      [3, 2],
    ]);
    expect(splitKeys(undefined, 1, 6)).toEqual([undefined, undefined]);
  });
});

describe('colour keyframes: live recording throttle', () => {
  it('anchors the old colour, then writes about one key per RECORD_GAP', () => {
    let item = { effects: N, colorKeys: [] as ColorKey[] };
    let take = newTake();
    // 60 input events over 1 s of playback, brightness rising.
    for (let i = 0; i <= 60; i++) {
      const u = 2 + i / 60;
      const r = record(item, take, u, { ...N, brightness: 1 + i / 60 }, 10);
      item = { ...item, colorKeys: r.keys };
      take = r.take;
    }
    const keys = item.colorKeys;
    // Anchor one frame before the take + one key per 0.1 s (about 10), never one per event.
    expect(keys.length).toBeGreaterThanOrEqual(10);
    expect(keys.length).toBeLessThanOrEqual(13);
    expect(keys[0]).toEqual(key(2 - 1 / 30, 1));
    for (let i = 2; i < keys.length; i++) expect(keys[i].t - keys[i - 1].t).toBeGreaterThanOrEqual(RECORD_GAP - 1e-6);
    // The last move's value is kept (on the take's last key).
    expect(keys[keys.length - 1].brightness).toBe(2);
    expect(colorAt(item, 3.5).brightness).toBe(2);
  });

  it('updates the last key in place while the playhead stays inside the gap', () => {
    let take = newTake();
    let r = record({ effects: N }, take, 1, { ...N, saturation: 0.5 }, 10);
    take = r.take;
    r = record({ effects: N, colorKeys: r.keys }, take, 1.05, { ...N, saturation: 0.2 }, 10);
    expect(r.keys.map((k) => [k.t, k.saturation])).toEqual([
      [1 - 1 / 30, 1],
      [1, 0.2],
    ]);
  });
});

describe('colour keyframes in the project', () => {
  beforeEach(() => project(['a', 10], ['b', 6]));

  it('setColorKeys stores clean keys, clears with none, and undo / redo cover it', () => {
    store().setColorKeys(itemId(0), [key(12, 3), key(1, 1)]);
    expect(seq()[0].colorKeys).toEqual([key(1, 1), key(10, 2)]);
    store().setColorKeys(itemId(0), undefined);
    expect('colorKeys' in seq()[0]).toBe(false);
    undo();
    expect(seq()[0].colorKeys).toHaveLength(2);
    redo();
    expect(seq()[0].colorKeys).toBeUndefined();
  });

  it('a trim clamps keys to the shorter copy', () => {
    store().setColorKeys(itemId(0), [key(0), key(8, 2)]);
    store().setTrim(itemId(0), { outPoint: 5 });
    expect(seq()[0].colorKeys!.map((k) => k.t)).toEqual([0, 5]);
  });

  it('split hands each part its keys and the colour at the cut', () => {
    store().setColorKeys(itemId(0), [key(0, 1), key(10, 2)]);
    store().splitItem(itemId(0), 5);
    expect(seq()[0].colorKeys!.map((k) => [k.t, k.brightness])).toEqual([
      [0, 1],
      [5, 1.5],
    ]);
    expect(seq()[1].colorKeys!.map((k) => [k.t, k.brightness])).toEqual([
      [0, 1.5],
      [5, 2],
    ]);
  });
});

describe('colour keyframes on load', () => {
  beforeEach(() => {
    localStorage.clear();
    resetProject();
  });

  it('a stored project keeps clean keys and drops malformed ones (persist stays v10)', async () => {
    const state = legacy.v10() as { sequence: Record<string, unknown>[] };
    state.sequence[0].colorKeys = [{ t: 99, brightness: 5, contrast: 1, saturation: 1 }, { t: 0, brightness: 1, contrast: 1, saturation: 1 }];
    if (state.sequence[1]) state.sequence[1].colorKeys = 'broken';
    localStorage.setItem('interactive-studio:project', JSON.stringify({ state, version: 10 }));
    await useProject.persist.rehydrate();
    const s = useProject.getState().sequence;
    const len = (s[0].outPoint - s[0].inPoint) / s[0].speed;
    expect(s[0].colorKeys).toEqual([key(0), key(len, 2)]);
    if (s[1]) expect(s[1].colorKeys).toBeUndefined();
  });
});
