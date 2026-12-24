import { describe, expect, it } from 'vitest';
import { categoryLabel, parseManifest, TEXTURE_CATEGORIES } from './texturePack';

// The pack images are not in git until their licence terms are confirmed: skip when the folder is absent.
const found = import.meta.glob<{ default: unknown }>('../../public/fx/pack-02/manifest.json', { eager: true });
const manifest = Object.values(found)[0]?.default ?? null;
const assets = parseManifest(manifest, 'pack-02', '/fx/pack-02/');

describe.skipIf(!manifest)('texture pack manifest (pack-02)', () => {
  it('lists the 88 working images with unique ids under the pack', () => {
    expect(assets).toHaveLength(88);
    expect(new Set(assets.map((a) => a.id)).size).toBe(88);
    expect(assets.every((a) => a.id.startsWith('pack-02/fx-') && a.url.startsWith('/fx/pack-02/') && a.url.endsWith('.webp'))).toBe(true);
  });

  it('film grain blends with overlay, everything else with screen', () => {
    const overlay = assets.filter((a) => a.blend === 'overlay');
    expect(overlay).toHaveLength(9);
    expect(overlay.every((a) => a.category === 'film-grain')).toBe(true);
    expect(assets.filter((a) => a.category !== 'film-grain').every((a) => a.blend === 'screen')).toBe(true);
  });

  it('fades the edges of the 8 bright-edge images and tags the one portrait image', () => {
    expect(assets.filter((a) => a.edgeFade).map((a) => a.id.replace('pack-02/fx-', '').replace(/^(.+-\d{2})-.*$/, '$1')).sort()).toEqual([
      'bokeh-06',
      'light-leaks-01',
      'light-leaks-05',
      'light-leaks-06',
      'neon-lights-10',
      'prism-reflections-06',
      'smoke-fog-05',
      'smoke-fog-07',
    ]);
    expect(assets.filter((a) => a.portrait).map((a) => a.id)).toEqual(['pack-02/fx-light-leaks-01-warm-vertical']);
  });

  it('names an image from its slug and every category has a label', () => {
    expect(assets.find((a) => a.id === 'pack-02/fx-bokeh-06-large-soft-rose')?.name).toBe('Large soft rose');
    for (const a of assets) expect(TEXTURE_CATEGORIES.some((c) => c.id === a.category), a.category).toBe(true);
    expect(categoryLabel('smoke-fog')).toBe('Smoke & fog');
  });

});

describe('parseManifest', () => {
  it('skips malformed or unsafe entries', () => {
    const bad = parseManifest(
      { items: [{ file: '../secret.webp', width: 1, height: 1 }, { file: 'a/b.png', width: 1, height: 1 }, { file: 'a/fx-a-01-x.webp', width: 0, height: 5 }, { file: 'a/fx-a-01-x.webp', width: 4, height: 3, blend: 'multiply' }] },
      'p',
      '/',
    );
    expect(bad).toHaveLength(1);
    expect(bad[0].blend).toBe('screen');
    expect(parseManifest(null, 'p', '/')).toEqual([]);
  });
});
