import { describe, expect, it } from 'vitest';
import type { ClipEffect, FxKind } from '../store/project';
import { defaultParams, EMPTY_FRAME, FX_LIBRARY, fxFrame } from './fx';

const fx = (kind: FxKind, extra: Partial<ClipEffect> = {}): ClipEffect => ({
  id: kind,
  kind,
  start: 1,
  duration: 2,
  intensity: 1,
  params: defaultParams(kind),
  ...extra,
});

const CSS_KINDS = (Object.keys(FX_LIBRARY) as FxKind[]).filter((k) => !FX_LIBRARY[k].gl);
const GL_KINDS = (Object.keys(FX_LIBRARY) as FxKind[]).filter((k) => FX_LIBRARY[k].gl);

describe('fxFrame', () => {
  it('is a pure function of clip time (Play, scrubbing and export agree)', () => {
    const list = CSS_KINDS.map((k) => fx(k));
    for (const u of [1.01, 1.37, 2, 2.95]) expect(fxFrame(list, u, 1920)).toEqual(fxFrame(list, u, 1920));
  });

  it('leaves the picture untouched outside an effect’s time range', () => {
    expect(fxFrame(undefined, 1, 1920)).toBe(EMPTY_FRAME);
    const list = CSS_KINDS.map((k) => fx(k));
    expect(fxFrame(list, 0.5, 1920).active).toEqual([]);
    expect(fxFrame(list, 3, 1920).active).toEqual([]);
  });

  it('intensity 0 is the original picture', () => {
    const frame = fxFrame(CSS_KINDS.map((k) => fx(k, { intensity: 0 })), 2, 1920);
    expect(frame).toEqual({ ...EMPTY_FRAME, active: CSS_KINDS });
  });

  it('every CSS effect changes the picture mid-way', () => {
    for (const kind of CSS_KINDS) {
      const f = fxFrame([fx(kind)], 2.02, 1920);
      const changed = f.transform !== '' || f.brightness !== 1 || f.blur !== null || f.glitch !== null || f.flash > 0 || f.grain !== null;
      expect(changed, kind).toBe(true);
    }
  });

  it('shader effects are listed as active but drawn by the WebGL stage, not CSS', () => {
    expect(GL_KINDS.length).toBeGreaterThan(0);
    const f = fxFrame(GL_KINDS.map((k) => fx(k)), 2, 1920);
    expect(f.active).toEqual(GL_KINDS);
    expect({ ...f, active: [] }).toEqual(EMPTY_FRAME);
  });
});
