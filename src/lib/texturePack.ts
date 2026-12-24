import { useEffect, useSyncExternalStore } from 'react';

/**
 * Texture packs: still images (light leaks, bokeh, grain, smoke…) laid over the picture by the `texture` effect.
 * The pack's manifest.json (public/fx/<pack>/) is the single source of each image's blend, fit, edge fade and
 * orientation; the monitor, Preview and the exporter all read it through textureMeta().
 */

export type TextureBlend = 'screen' | 'overlay';

export interface TextureAsset {
  /** Stored in ClipEffect.asset: `<pack>/<file stem>`, e.g. `pack-02/fx-bokeh-06-large-soft-rose`. */
  id: string;
  category: string;
  /** Display name from the file's slug (“Large soft rose”). */
  name: string;
  url: string;
  width: number;
  height: number;
  portrait: boolean;
  blend: TextureBlend;
  /** Fade the image out towards the frame edges (bright borders would show as a hard edge). */
  edgeFade: boolean;
}

export const TEXTURE_PACK = 'pack-02';
/** Share of each frame side faded out by `edgeFade` (monitor CSS mask and export gradient alike). */
export const TEXTURE_EDGE_FADE = 0.12;
/** Alpha along one axis of the edge fade: [position 0–1, alpha]. Monitor (CSS mask) and export (canvas) share it. */
export const EDGE_FADE_STOPS: readonly [number, number][] = [
  [0, 0],
  [TEXTURE_EDGE_FADE, 1],
  [1 - TEXTURE_EDGE_FADE, 1],
  [1, 0],
];

/** Library order and labels of the pack's categories (the manifest's folder names). */
export const TEXTURE_CATEGORIES: readonly { id: string; label: string }[] = [
  { id: 'light-leaks', label: 'Light leaks' },
  { id: 'lens-flare', label: 'Lens flares' },
  { id: 'light-beams', label: 'Light beams' },
  { id: 'bokeh', label: 'Bokeh' },
  { id: 'golden-particles', label: 'Particles' },
  { id: 'prism-reflections', label: 'Prism' },
  { id: 'neon-lights', label: 'Neon' },
  { id: 'smoke-fog', label: 'Smoke & fog' },
  { id: 'film-grain', label: 'Film grain' },
  { id: 'dust-textures', label: 'Dust' },
];
export const categoryLabel = (id: string) => TEXTURE_CATEGORIES.find((c) => c.id === id)?.label ?? id;

const SAFE_FILE = /^[a-z0-9-]+\/[a-z0-9-]+\.webp$/;

/** Parses a manifest (unknown JSON) into assets; entries that are malformed are skipped. */
export function parseManifest(json: unknown, pack: string, base: string): TextureAsset[] {
  const items = (json as { items?: unknown })?.items;
  if (!Array.isArray(items)) return [];
  const out: TextureAsset[] = [];
  for (const raw of items) {
    const it = raw as Record<string, unknown>;
    const file = it?.file;
    if (typeof file !== 'string' || !SAFE_FILE.test(file)) continue;
    const width = Number(it.width);
    const height = Number(it.height);
    if (!(width > 0 && height > 0)) continue;
    const stem = file.slice(file.indexOf('/') + 1, -'.webp'.length);
    const category = typeof it.category === 'string' ? it.category : file.slice(0, file.indexOf('/'));
    const slug = stem.replace(/^fx-/, '').replace(`${category}-`, '').replace(/^\d+-/, '');
    const words = slug.replace(/-/g, ' ');
    out.push({
      id: `${pack}/${stem}`,
      category,
      name: words.charAt(0).toUpperCase() + words.slice(1),
      url: `${base}${file}`,
      width,
      height,
      portrait: it.orientation === 'portrait' || height > width,
      blend: it.blend === 'overlay' ? 'overlay' : 'screen',
      edgeFade: it.edgeFade === true,
    });
  }
  return out;
}

// --- Registry (module state + subscription, so components re-render once the manifest arrives) ---

type Status = 'idle' | 'loading' | 'ready' | 'error';
let assets: TextureAsset[] = [];
let byId = new Map<string, TextureAsset>();
let status: Status = 'idle';
let snapshot: { status: Status; assets: TextureAsset[] } = { status, assets };
const listeners = new Set<() => void>();
const emit = () => {
  snapshot = { status, assets };
  listeners.forEach((l) => l());
};

/** Replaces the registry (the loader; tests register fixtures directly). */
export function registerTextures(list: TextureAsset[]) {
  assets = list;
  byId = new Map(list.map((a) => [a.id, a]));
  status = 'ready';
  emit();
}

/** The asset an effect points at, or undefined (unknown id, or the manifest has not loaded). */
export const textureMeta = (id: string | undefined) => (id ? byId.get(id) : undefined);

let pending: Promise<TextureAsset[]> | null = null;

/** Loads the pack manifest once (later calls share the result); a failure can be retried. */
export function loadTexturePack(): Promise<TextureAsset[]> {
  if (status === 'ready') return Promise.resolve(assets);
  if (pending) return pending;
  status = 'loading';
  emit();
  const base = `${import.meta.env.BASE_URL}fx/${TEXTURE_PACK}/`;
  pending = fetch(`${base}manifest.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`manifest ${r.status}`);
      return r.json();
    })
    .then((json) => {
      registerTextures(parseManifest(json, TEXTURE_PACK, base));
      return assets;
    })
    .catch(() => {
      status = 'error';
      emit();
      return [] as TextureAsset[];
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/**
 * Registry state for React; re-renders when the manifest loads. `load`: fetch the manifest now (a texture is on the
 * timeline, previewed, or the library is open) — it is never fetched for projects that do not use the pack.
 */
export function useTexturePack(load = false) {
  useEffect(() => {
    if (load) void loadTexturePack();
  }, [load]);
  return useSyncExternalStore(subscribe, () => snapshot);
}

/** True when any of the effects is a texture (the manifest is then needed to draw it). */
export const usesTextures = (effects: readonly { kind: string }[] | undefined) => Boolean(effects?.some((e) => e.kind === 'texture'));

// --- Decoded images for canvas drawing (export, shader-transition compositor) ---

const images = new Map<string, HTMLImageElement>();

/** The decoded image of an asset, or null while it loads (loading starts on the first call). */
export function textureImage(id: string | undefined): HTMLImageElement | null {
  const meta = textureMeta(id);
  if (!meta) return null;
  let img = images.get(meta.id);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = meta.url;
    images.set(meta.id, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Loads the manifest and decodes the given assets (before an export draws its first frame). */
export async function loadTextureImages(ids: Iterable<string>) {
  await loadTexturePack();
  await Promise.all(
    [...new Set(ids)].map(async (id) => {
      textureImage(id);
      const img = textureMeta(id) && images.get(textureMeta(id)!.id);
      if (!img) return;
      try {
        await img.decode();
      } catch {
        /* missing file: the texture is skipped, like an unknown asset */
      }
    }),
  );
}
