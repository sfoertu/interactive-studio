import { describe, expect, it } from 'vitest';
import type { ClipEffect, FxKind } from '../store/project';
import { activeFxPreset, DEFAULT_INTENSITY, defaultParams, drawsCss, FX_PRESET_NAMES, fxPeakTime, fxPreset, effectLabel, EMPTY_FRAME, FX_LIBRARY, fxDef, fxFrame, fxLabel, GL_MAX_SIDE, glPasses, glScale, hsl, isKnownFx, leakStops, MISSING_TEXTURE_LABEL, UNKNOWN_FX_LABEL } from './fx';
import { registerTextures, type TextureAsset } from './texturePack';

/** Two pack images, as the manifest would list them: a screen glow with soft edges and an overlay grain plate. */
const GLOW: TextureAsset = { id: 'test/fx-light-leaks-05-dual-amber', category: 'light-leaks', name: 'Dual amber', url: '/fx/test/glow.webp', width: 1344, height: 756, portrait: false, blend: 'screen', edgeFade: true };
const PLATE: TextureAsset = { id: 'test/fx-film-grain-02-16mm-coarse', category: 'film-grain', name: '16mm coarse', url: '/fx/test/grain.webp', width: 1920, height: 1080, portrait: false, blend: 'overlay', edgeFade: false };
registerTextures([GLOW, PLATE]);

const fx = (kind: FxKind, extra: Partial<ClipEffect> = {}): ClipEffect => ({
  id: kind,
  kind,
  start: 1,
  duration: 2,
  intensity: 1,
  params: defaultParams(kind),
  ...(kind === 'texture' ? { asset: GLOW.id } : {}),
  ...extra,
});

/** Effects that change the picture in fxFrame (CSS, and shader effects with a CSS part). */
const CSS_KINDS = (Object.keys(FX_LIBRARY) as FxKind[]).filter((k) => drawsCss(FX_LIBRARY[k]));
/** Effects drawn only by the WebGL stage. */
const GL_ONLY = (Object.keys(FX_LIBRARY) as FxKind[]).filter((k) => !drawsCss(FX_LIBRARY[k]));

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
      const changed = f.transform !== '' || f.brightness !== 1 || f.blur !== null || f.glitch !== null || f.flash > 0 || f.grain !== null || f.leak !== null || f.textures !== null;
      expect(changed, kind).toBe(true);
    }
  });

  it('shader-only effects are listed as active but drawn by the WebGL stage, not CSS', () => {
    expect(GL_ONLY.length).toBeGreaterThan(0);
    const f = fxFrame(GL_ONLY.map((k) => fx(k)), 2, 1920);
    expect(f.active).toEqual(GL_ONLY);
    expect({ ...f, active: [], fallbackFilter: '' }).toEqual(EMPTY_FRAME);
  });

  it('every shader effect produces a pass mid-way, every CSS-only effect none', () => {
    for (const kind of Object.keys(FX_LIBRARY) as FxKind[]) {
      const passes = glPasses([fx(kind)], 1.3);
      expect(passes.length > 0, kind).toBe(Boolean(FX_LIBRARY[kind].gl));
    }
  });
});

describe('Film Grain (monitor ↔ export parity)', () => {
  it('gives the tile size and offset in pixels of the frame width, so every size draws the same grain', () => {
    const e = [fx('grain', { params: { size: 2 } })];
    const at1280 = fxFrame(e, 2, 1280).grain!;
    expect(at1280.size).toBe(256);
    for (const w of [360, 848, 1920]) {
      const g = fxFrame(e, 2, w).grain!;
      const k = w / 1280;
      expect(g.size).toBeCloseTo(at1280.size * k, 9);
      expect(g.x).toBeCloseTo(at1280.x * k, 9);
      expect(g.y).toBeCloseTo(at1280.y * k, 9);
      expect(g.opacity).toBe(at1280.opacity);
    }
  });
});

describe('WebGL canvas size cap (glScale)', () => {
  it('caps the long side at GL_MAX_SIDE, so 9:16 phones stay at ≤ 1280 × 720 pixels and 16:9 is unchanged', () => {
    expect(GL_MAX_SIDE).toBe(1280);
    expect(glScale(1920, 1080) * 1920).toBeCloseTo(1280, 9); // 16:9 source: same as the old width cap
    expect(glScale(1170, 2080) * 2080).toBeCloseTo(1280, 9); // 9:16 at DPR 3 → 720 × 1280
    expect(Math.round(glScale(1170, 2080) * 1170)).toBe(720);
    expect(glScale(1080, 1920) * 1080 * glScale(1080, 1920) * 1920).toBeLessThanOrEqual(1280 * 720 + 1);
    expect(glScale(640, 360)).toBe(1); // small sizes render at their own size
    expect(glScale(0, 0)).toBe(1);
  });
});

describe('unknown effect kinds from a newer version (K-1)', () => {
  const unknown = { id: 'u', kind: 'futureGlow' as FxKind, start: 1, duration: 2, intensity: 1, params: { hue: 0.3 } };

  it('are recognised, labelled and never drawn', () => {
    expect(isKnownFx('futureGlow')).toBe(false);
    expect(isKnownFx('toString')).toBe(false);
    expect(isKnownFx('flash')).toBe(true);
    expect(fxDef('futureGlow')).toBeUndefined();
    expect(fxLabel('futureGlow')).toBe(UNKNOWN_FX_LABEL);
    expect(fxLabel('flash')).toBe('Flash');
    for (const u of [0.5, 1, 1.5, 2.99]) {
      expect(fxFrame([unknown], u, 1920)).toEqual({ ...EMPTY_FRAME, active: [] });
      expect(glPasses([unknown], u)).toEqual([]);
    }
  });

  it('do not change the known effects next to them', () => {
    const known = [fx('flash'), fx('shake'), fx('bloom')];
    for (const u of [1.1, 1.6, 2.4]) {
      expect(fxFrame([unknown, ...known], u, 1920)).toEqual(fxFrame(known, u, 1920));
      expect(glPasses([...known, unknown], u)).toEqual(glPasses(known, u));
    }
  });
});

/** Parses the scale / translate of an fxFrame transform. */
const parseT = (t: string) => ({
  scale: Number(t.match(/scale\(([-\d.]+)\)/)?.[1] ?? 1),
  tx: Number(t.match(/translate\(([-\d.]+)%, ([-\d.]+)%\)/)?.[1] ?? 0),
  ty: Number(t.match(/translate\(([-\d.]+)%, ([-\d.]+)%\)/)?.[2] ?? 0),
});

describe('Slow Push (Zoom In)', () => {
  const legacy = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
  it('with its default settings gives exactly the frames Zoom In always gave', () => {
    const oldStyle = fx('zoomIn', { params: { endScale: 1.4 } }); // stored before Direction / Curve existed
    for (let u = 1; u < 3; u += 0.037) {
      const expected = `scale(${(1 + 0.4 * 1 * legacy((u - 1) / 2)).toFixed(4)})`;
      expect(fxFrame([oldStyle], u, 1920).transform || 'scale(1.0000)').toBe(expected);
      expect(fxFrame([fx('zoomIn')], u, 1920)).toEqual(fxFrame([oldStyle], u, 1920));
    }
  });
  it('Pull out starts at the end scale and ends at 1; every curve starts and ends in the same place', () => {
    const out = fx('zoomIn', { params: { endScale: 1.4, direction: 1, curve: 0 } });
    expect(parseT(fxFrame([out], 1, 1920).transform).scale).toBeCloseTo(1.4, 4);
    expect(parseT(fxFrame([out], 2.9999, 1920).transform).scale).toBeCloseTo(1, 3);
    for (let curve = 0; curve < 4; curve++) {
      const f = fx('zoomIn', { params: { endScale: 1.4, direction: 0, curve } });
      expect(parseT(fxFrame([f], 1, 1920).transform).scale).toBeCloseTo(1, 4);
      expect(parseT(fxFrame([f], 2.9999, 1920).transform).scale).toBeCloseTo(1.4, 3);
    }
  });
});

describe('Ken Burns', () => {
  it('never shows the picture edges: scale ≥ 1 + 2 |translate| on both axes, for every setting', () => {
    for (let dir = 0; dir < 8; dir++)
      for (const pan of [0, 2, 4, 8])
        for (const zoom of [1, 1.08, 1.25])
          for (const intensity of [0.3, 1])
            for (let u = 1; u < 3; u += 0.07) {
              const t = parseT(fxFrame([fx('kenBurns', { intensity, params: { zoom, pan, direction: dir } })], u, 1920).transform);
              const need = 1 + (2 * Math.max(Math.abs(t.tx), Math.abs(t.ty))) / 100;
              expect(t.scale + 1e-4, `dir ${dir} pan ${pan} zoom ${zoom}`).toBeGreaterThanOrEqual(need);
            }
  });
  it('pans against the camera direction and zooms in over time', () => {
    const right = (u: number) => parseT(fxFrame([fx('kenBurns', { params: { zoom: 1.1, pan: 4, direction: 0 } })], u, 1920).transform);
    expect(right(1.01).tx).toBeGreaterThan(0); // content starts right of centre…
    expect(right(2.99).tx).toBeLessThan(0); // …and moves left as the camera pans right
    expect(right(2.99).scale).toBeGreaterThan(right(1.01).scale);
  });
});

describe('Crash Zoom', () => {
  const cz = (extra: Partial<ClipEffect> = {}) => fx('crashZoom', { start: 0, duration: 0.8, ...extra });
  it('snaps to its peak in the first quarter, holds, and releases at the end', () => {
    const s = (u: number) => parseT(fxFrame([cz({ intensity: 1 })], u, 1920).transform).scale;
    expect(s(0)).toBeCloseTo(1, 4);
    expect(s(0.2)).toBeCloseTo(1.35, 2);
    expect(s(0.5)).toBeCloseTo(1.35, 2);
    expect(s(0.7999)).toBeLessThan(1.01);
  });
  it('overshoots at most a little (bounce ≤ 0.3, even if a larger value is stored)', () => {
    let peak = 0;
    for (let u = 0; u < 0.8; u += 0.002) peak = Math.max(peak, parseT(fxFrame([cz({ intensity: 1, params: { peak: 1.35, blur: 0.25, bounce: 5 } })], u, 1920).transform).scale);
    expect(peak).toBeGreaterThan(1.35);
    expect(peak).toBeLessThan(1.35 + 0.35 * 0.2);
  });
  it('is one strip with a CSS zoom and a shader blur that only rides the snap', () => {
    expect(FX_LIBRARY.crashZoom.gl && FX_LIBRARY.crashZoom.css).toBe(true);
    expect(glPasses([cz()], 0.15)[0]).toMatchObject({ kind: 'zoomBlur' });
    expect(glPasses([cz()], 0.5)).toEqual([]);
    expect(glPasses([cz({ params: { peak: 1.35, blur: 0, bounce: 0.15 } })], 0.15)).toEqual([]);
  });
});

describe('Light Leak', () => {
  it('draws glows that fade in and out with the effect, deterministically', () => {
    const at = (u: number, extra: Partial<ClipEffect> = {}) => fxFrame([fx('lightLeak', extra)], u, 1920).leak;
    expect(at(1)?.every((b) => b.alpha === 0)).toBe(true);
    expect(at(2)?.some((b) => b.alpha > 0.2)).toBe(true);
    expect(at(2.37)).toEqual(at(2.37));
    expect(at(2, { params: { tint: 0.2, size: 90, variation: 2 } })).not.toEqual(at(2));
    for (const b of at(2)!) {
      expect(b.rgb.every((c) => c >= 0 && c <= 1)).toBe(true);
      expect(b.alpha).toBeLessThanOrEqual(1);
    }
  });
  it('gradient stops change only alpha (so CSS and canvas interpolate identically)', () => {
    const b = fxFrame([fx('lightLeak')], 2, 1920).leak![0];
    const rgb = leakStops(b).map(([, c]) => c.replace(/,[\d.]+\)$/, ')'));
    expect(new Set(rgb).size).toBe(1);
    expect(leakStops(b).map(([o]) => o)).toEqual([0, 0.38, 1]);
  });
});

describe('Vintage Film and Split Tone', () => {
  it('Vintage Film: shader pass + gate weave in CSS, both held for 1/24 s', () => {
    const f = (u: number) => fxFrame([fx('vintageFilm')], u, 1920);
    const p = (u: number) => glPasses([fx('vintageFilm')], u)[0];
    expect(p(2)).toMatchObject({ kind: 'vintageFilm' });
    expect(f(2).transform).toMatch(/translate/);
    expect(f(2 + 0.01)).toEqual(f(2)); // same 1/24 s step
    expect(p(2 + 0.01)).toEqual(p(2));
    expect(f(2 + 1 / 24 + 0.001).transform).not.toBe(f(2).transform);
  });
  it('Split Tone: colours from the hue settings, amount follows intensity', () => {
    const pass = glPasses([fx('splitTone')], 2)[0];
    expect(pass.kind).toBe('splitTone');
    expect(pass.u.uShadow).toEqual(hsl(195, 0.8, 0.5));
    expect(pass.u.uHighlight).toEqual(hsl(35, 0.8, 0.5));
    expect(glPasses([fx('splitTone', { intensity: 0.5 })], 2)[0].u.uAmount).toBeCloseTo((pass.u.uAmount as number) / 2, 10);
  });
  it('both have a CSS stand-in for when WebGL is not running, none at intensity 0', () => {
    expect(fxFrame([fx('vintageFilm')], 2, 1920).fallbackFilter).toMatch(/^sepia\(/);
    expect(fxFrame([fx('splitTone')], 2, 1920).fallbackFilter).toMatch(/saturate\(/);
    expect(fxFrame([fx('splitTone', { intensity: 0 })], 2, 1920).fallbackFilter).toBe('');
    expect(fxFrame([fx('bloom')], 2, 1920).fallbackFilter).toBe('');
  });
  it('hsl() converts the primaries', () => {
    expect(hsl(0, 1, 0.5)).toEqual([1, 0, 0]);
    expect(hsl(120, 1, 0.5)).toEqual([0, 1, 0]);
    expect(hsl(240, 1, 0.5)).toEqual([0, 0, 1]);
    expect(hsl(-120, 1, 0.5)).toEqual([0, 0, 1]);
  });
});

describe('Texture (pack images)', () => {
  it('takes blend, edge fade and image from the manifest entry, in effect order', () => {
    const f = fxFrame([fx('texture'), fx('texture', { id: 'b', asset: PLATE.id })], 2, 1920);
    expect(f.textures!.map((t) => [t.asset, t.url, t.blend, t.edgeFade])).toEqual([
      [GLOW.id, GLOW.url, 'screen', true],
      [PLATE.id, PLATE.url, 'overlay', false],
    ]);
  });

  it('an asset the pack does not have is kept but draws nothing, and is named as missing', () => {
    const e = fx('texture', { asset: 'pack-99/fx-gone-01-x' });
    const f = fxFrame([e], 2, 1920);
    expect(f.active).toEqual(['texture']);
    expect(f.textures).toBeNull();
    expect(effectLabel(e)).toBe(MISSING_TEXTURE_LABEL);
    expect(effectLabel(fx('texture'))).toBe('Dual amber');
    expect(effectLabel(fx('flash'))).toBe(fxLabel('flash'));
  });

  it('never shows the image edges: scale ≥ 1 + 2 |translate| for every Direction, Speed and Amount', () => {
    for (const asset of [GLOW.id, PLATE.id])
      for (let motionDirection = 0; motionDirection <= 7; motionDirection++)
        for (const motionSpeed of [0, 1, 3])
          for (const motion of [0, 0.5, 1])
            for (let u = 1; u < 3; u += 0.037) {
              const t = fxFrame([fx('texture', { asset, params: { motion, motionDirection, motionSpeed } })], u, 1920).textures?.[0];
              if (!t) continue;
              expect(t.scale + 1e-9).toBeGreaterThanOrEqual(1 + (2 * Math.max(Math.abs(t.x), Math.abs(t.y))) / 100);
              expect(t.scale).toBeGreaterThanOrEqual(1);
            }
  });

  it('Direction moves the image the named way; Static and Speed 0 hold it still', () => {
    const at = (motionDirection: number, u: number, motionSpeed = 1) => fxFrame([fx('texture', { params: { motion: 1, motionDirection, motionSpeed } })], u, 1920).textures![0];
    expect(at(2, 2.8).x).toBeLessThan(at(2, 1.2).x); // Left
    expect(at(3, 2.8).x).toBeGreaterThan(at(3, 1.2).x); // Right
    expect(at(4, 2.8).y).toBeLessThan(at(4, 1.2).y); // Up
    expect(at(5, 2.8).y).toBeGreaterThan(at(5, 1.2).y); // Down
    expect(at(6, 2.8).scale).toBeGreaterThan(at(6, 1.2).scale); // Zoom in
    expect(at(7, 2.8).scale).toBeLessThan(at(7, 1.2).scale); // Zoom out
    for (const still of [at(1, 1.7), at(1, 2.6), at(3, 2.6, 0)]) expect([still.x, still.y, still.scale].map((v) => Math.abs(v))).toEqual([0, 0, 1]);
    // Speed doubles the distance of a pass.
    const span = (sp: number) => at(3, 2.999, sp).x - at(3, 1.001, sp).x;
    expect(span(2)).toBeCloseTo(2 * span(1), 6);
  });

  it('a grain plate jumps 24 × Speed times a second', () => {
    const x = (u: number, motionSpeed: number) => fxFrame([fx('texture', { asset: PLATE.id, params: { motionSpeed } })], u, 1920).textures![0].x;
    expect(x(1.5 + 0.001, 2)).toEqual(x(1.5 + 0.02, 2)); // inside one 1/48 s step
    expect(x(1.5 + 0.001, 2)).not.toEqual(x(1.5 + 0.03, 2)); // the next step
    expect(x(1.6, 0)).toEqual(x(2.4, 0)); // Speed 0: still
  });

  it('fades in and out with the effect and follows intensity', () => {
    const at = (u: number, intensity = 1) => fxFrame([fx('texture', { intensity })], u, 1920).textures?.[0]?.opacity ?? 0;
    expect(at(1)).toBe(0);
    expect(at(2)).toBeCloseTo(1);
    expect(at(2, 0.4)).toBeCloseTo(0.4);
    expect(at(2.9999)).toBeLessThan(0.01);
    expect(fxFrame([fx('texture', { intensity: 0 })], 2, 1920).textures).toBeNull();
  });

  it('a grain plate re-seats every 1/24 s (held within a step); a glow drifts smoothly', () => {
    const plate = (u: number) => fxFrame([fx('texture', { asset: PLATE.id })], u, 1920).textures![0];
    expect(plate(1.5 + 0.001)).toEqual(plate(1.5 + 0.03));
    expect(plate(1.5 + 0.001).x).not.toBe(plate(1.5 + 0.05).x);
    const glow = (u: number) => fxFrame([fx('texture')], u, 1920).textures![0];
    expect(Math.abs(glow(2.01).x - glow(2).x)).toBeLessThan(0.05);
    expect(glow(1.2).x).not.toBe(glow(2.8).x);
  });

  it('Motion 0 holds the image still at cover size', () => {
    const t = fxFrame([fx('texture', { params: { motion: 0 } })], 2.3, 1920).textures![0];
    expect(t.x).toBeCloseTo(0);
    expect(t.y).toBeCloseTo(0);
    expect(t.scale).toBeCloseTo(1);
  });
});

describe('Speed and direction controls (backward compatible)', () => {
  /** The new params; a v10 project saved before them has none of these keys. */
  const NEW_KEYS: Partial<Record<FxKind, string[]>> = { lightLeak: ['speed', 'direction'], grain: ['speed'], bloom: ['speed'], vintageFilm: ['speed'], texture: ['motionDirection', 'motionSpeed'] };
  const legacy = (kind: FxKind) => Object.fromEntries(Object.entries(defaultParams(kind)).filter(([k]) => !NEW_KEYS[kind]?.includes(k)));

  it('a stored effect without the new keys gives exactly the frames of the defaults (no migration needed)', () => {
    for (const kind of Object.keys(FX_LIBRARY) as FxKind[])
      for (const u of [1.01, 1.4, 2, 2.6, 2.97]) {
        expect(fxFrame([fx(kind, { params: legacy(kind) })], u, 1920), kind).toEqual(fxFrame([fx(kind)], u, 1920));
        expect(glPasses([fx(kind, { params: legacy(kind) })], u), kind).toEqual(glPasses([fx(kind)], u));
      }
  });

  it('only animated effects got Speed / Direction; static ones are unchanged', () => {
    const keys = (k: FxKind) => FX_LIBRARY[k].params.map((p) => p.key);
    for (const kind of ['lightLeak', 'grain', 'bloom', 'vintageFilm'] as FxKind[]) expect(keys(kind), kind).toContain('speed');
    expect(keys('texture')).toEqual(expect.arrayContaining(['motionDirection', 'motionSpeed', 'motion']));
    for (const kind of ['splitTone', 'flash', 'pixelate', 'zoomBlur', 'shockwave'] as FxKind[]) expect(keys(kind), kind).not.toContain('speed');
    for (const kind of Object.keys(NEW_KEYS) as FxKind[]) for (const p of FX_LIBRARY[kind].params) expect(p.default, `${kind}.${p.key}`).toBeGreaterThanOrEqual(p.min);
  });

  it('Speed 0 holds Film Grain, Vintage Film, Bloom and Light Leak still; Speed 2 runs them twice as fast', () => {
    const grain = (u: number, speed: number) => fxFrame([fx('grain', { params: { size: 2, speed } })], u, 1920).grain!;
    expect([grain(1.6, 0).x, grain(1.6, 0).y]).toEqual([grain(2.4, 0).x, grain(2.4, 0).y]);
    expect(grain(1.5 + 0.001, 2).x).toEqual(grain(1.5 + 0.02, 2).x);
    expect(grain(1.5 + 0.001, 2)).not.toEqual(grain(1.5 + 0.03, 2));
    // Speed 2 at u is Speed 1 at twice the local time (same grain step).
    expect(grain(1 + 0.3, 2).x).toEqual(grain(1 + 0.6, 1).x);

    const seed = (u: number, speed: number) => glPasses([fx('vintageFilm', { params: { ...defaultParams('vintageFilm'), speed } })], u)[0].u.uSeed;
    expect(seed(1.6, 0)).toEqual(seed(2.4, 0));
    expect(seed(1.6, 1)).not.toEqual(seed(2.4, 1));

    const bloom = (u: number, speed: number) => glPasses([fx('bloom', { params: { ...defaultParams('bloom'), speed } })], u)[0].u.uScale as number;
    expect(bloom(1.6, 0)).toBeCloseTo(bloom(2.3, 0), 9); // full envelope at both, no breathing

    const leak = (u: number, speed: number) => fxFrame([fx('lightLeak', { params: { ...defaultParams('lightLeak'), speed } })], u, 1920).leak!.map((b) => [b.x, b.y]);
    expect(leak(1.6, 0)).toEqual(leak(2.4, 0));
    expect(leak(1.6, 1)).not.toEqual(leak(2.4, 1));
  });

  it('Light Leak Sweep carries the glows across the frame the named way', () => {
    const cx = (direction: number, u: number) => {
      const b = fxFrame([fx('lightLeak', { params: { ...defaultParams('lightLeak'), direction } })], u, 1920).leak!;
      return [b.reduce((s, g) => s + g.x, 0) / b.length, b.reduce((s, g) => s + g.y, 0) / b.length];
    };
    const moved = (d: number) => [cx(d, 2.9)[0] - cx(d, 1.1)[0] - (cx(0, 2.9)[0] - cx(0, 1.1)[0]), cx(d, 2.9)[1] - cx(d, 1.1)[1] - (cx(0, 2.9)[1] - cx(0, 1.1)[1])];
    expect(moved(1)[0]).toBeLessThan(-0.2); // Left
    expect(moved(2)[0]).toBeGreaterThan(0.2); // Right
    expect(moved(3)[1]).toBeLessThan(-0.2); // Up
    expect(moved(4)[1]).toBeGreaterThan(0.2); // Down
  });
});

describe('Inspector presets, peak and advanced groups (UI only)', () => {
  const kinds = Object.keys(FX_LIBRARY) as FxKind[];

  it('every preset stays inside each param range and names only real params', () => {
    for (const kind of kinds) {
      const def = FX_LIBRARY[kind];
      for (const name of FX_PRESET_NAMES) {
        const preset = fxPreset(kind, name);
        if (!preset) continue;
        expect(preset.intensity).toBeGreaterThanOrEqual(0);
        expect(preset.intensity).toBeLessThanOrEqual(1);
        for (const [key, v] of Object.entries(preset.params)) {
          const p = def.params.find((d) => d.key === key);
          expect(p, `${kind}.${key}`).toBeDefined();
          expect(v).toBeGreaterThanOrEqual(p!.min);
          expect(v).toBeLessThanOrEqual(p!.max);
        }
      }
    }
  });

  it('a freshly applied effect (and a stored one without params) reads as Balanced', () => {
    for (const kind of kinds) {
      if (!FX_LIBRARY[kind].presets) continue;
      expect(activeFxPreset({ kind, intensity: DEFAULT_INTENSITY, params: defaultParams(kind) })).toBe('balanced');
      expect(activeFxPreset({ kind, intensity: DEFAULT_INTENSITY, params: {} })).toBe('balanced');
    }
  });

  it('each preset is recognised after it is applied, and leaves the other settings alone', () => {
    for (const kind of kinds) {
      for (const name of FX_PRESET_NAMES) {
        const preset = fxPreset(kind, name);
        if (!preset) continue;
        const own = { ...defaultParams(kind), ...preset.params };
        expect(activeFxPreset({ kind, intensity: preset.intensity, params: own })).toBe(name);
      }
    }
    // Ken Burns direction is not part of a preset: picking Punchy keeps it.
    expect(fxPreset('kenBurns', 'punchy')!.params.direction).toBeUndefined();
  });

  it('Subtle, Balanced and Punchy are different looks', () => {
    for (const kind of kinds) {
      if (!FX_LIBRARY[kind].presets) continue;
      const looks = FX_PRESET_NAMES.map((n) => JSON.stringify(fxPreset(kind, n)));
      expect(new Set(looks).size).toBe(3);
    }
  });

  it('the peak frame lies inside the effect', () => {
    for (const kind of kinds) {
      const t = fxPeakTime({ kind, start: 1, duration: 2 });
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(3);
    }
    // Crash Zoom: the snap lands in the first quarter.
    expect(fxPeakTime({ kind: 'crashZoom', start: 0, duration: 0.8 })).toBeCloseTo(0.2);
  });

  it('every effect with settings keeps at least one main control outside Advanced', () => {
    for (const kind of kinds) {
      const params = FX_LIBRARY[kind].params;
      if (params.length) expect(params.some((p) => !p.advanced), kind).toBe(true);
    }
  });

  it('0–1 amounts read as percentages', () => {
    const fmt = (kind: FxKind, key: string, v: number) => FX_LIBRARY[kind].params.find((p) => p.key === key)!.format(v);
    expect(fmt('crashZoom', 'blur', 0.25)).toBe('25%');
    expect(fmt('crashZoom', 'bounce', 0.14)).toBe('14%');
    expect(fmt('zoomBlur', 'strength', 0.3)).toBe('30%');
  });
});
