import { WandSparkles } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { applyFx } from '../lib/commands';
import { DEFAULT_INTENSITY, defaultParams, FX_KINDS, FX_LIBRARY, fxFrame, GL_FX_KINDS, glPasses } from '../lib/fx';
import { itemAt, useTimelineLayout } from '../lib/sequence';
import { formatTime } from '../lib/time';
import { useMedia } from '../store/media';
import { usePlayer } from '../store/player';
import { useProject, type FxKind } from '../store/project';
import { loadTexturePack, TEXTURE_CATEGORIES, useTexturePack, type TextureAsset } from '../lib/texturePack';
import { cssId, FxDefs, FxLeak, FxOverlay, fxPicture, FxTexture } from './editor/FxLayers';
import { GlCanvas, useGl } from './editor/GlCanvas';

const CARD_W = 112;
/** Neutral built-in picture for previews when there is no clip yet (drawn with CSS, no stock imagery). */
const FALLBACK_BG = 'radial-gradient(circle at 30% 40%, #60a5fa 0 18%, transparent 19%), linear-gradient(135deg, #1e293b, #0f172a 60%, #312e81)';

const SRC_W = 224;
const SRC_H = 126;

/** The card picture as a canvas (thumbnail cropped to 16:9, or a drawn gradient) — the shader cards' texture. */
function useCardSource(thumb: string | null) {
  const [ready, setReady] = useState(0);
  const canvas = useMemo(() => Object.assign(document.createElement('canvas'), { width: SRC_W, height: SRC_H }), []);
  useEffect(() => {
    const g = canvas.getContext('2d');
    if (!g) return;
    const fallback = () => {
      const bg = g.createLinearGradient(0, 0, SRC_W, SRC_H);
      bg.addColorStop(0, '#1e293b');
      bg.addColorStop(0.6, '#0f172a');
      bg.addColorStop(1, '#312e81');
      g.fillStyle = bg;
      g.fillRect(0, 0, SRC_W, SRC_H);
      g.fillStyle = '#60a5fa';
      g.beginPath();
      g.arc(SRC_W * 0.3, SRC_H * 0.4, SRC_H * 0.22, 0, Math.PI * 2);
      g.fill();
      setReady((n) => n + 1);
    };
    if (!thumb) return fallback();
    const img = new Image();
    img.onload = () => {
      const s = Math.max(SRC_W / img.naturalWidth, SRC_H / img.naturalHeight);
      const w = img.naturalWidth * s;
      const h = img.naturalHeight * s;
      g.clearRect(0, 0, SRC_W, SRC_H);
      g.drawImage(img, (SRC_W - w) / 2, (SRC_H - h) / 2, w, h);
      setReady((n) => n + 1);
    };
    img.onerror = fallback;
    img.src = thumb;
  }, [canvas, thumb]);
  return { canvas, ready };
}

function EffectCard({ kind, thumb, disabled }: { kind: FxKind; thumb: string | null; disabled: boolean }) {
  const def = FX_LIBRARY[kind];
  const id = cssId(useId());
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(def.duration * 0.5);

  // Loops the effect while hovered / focused; at rest shows its middle frame.
  useEffect(() => {
    if (!playing) {
      setT(def.duration * 0.5);
      return;
    }
    const loop = def.duration + 0.35;
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      setT(((performance.now() - t0) / 1000) % loop);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, def.duration]);

  const cardFx = [{ id: 'card', kind, start: 0, duration: def.duration, intensity: DEFAULT_INTENSITY, params: defaultParams(kind) }];
  const frame = fxFrame(cardFx, t, CARD_W);
  const gl = useGl(Boolean(def.gl));
  // The shader draws the card when WebGL runs; otherwise (no WebGL) the card shows the CSS stand-in.
  const glReady = Boolean(def.gl && gl?.getStage());
  const pic = fxPicture(frame, id, {}, !glReady);
  const source = useCardSource(def.gl ? thumb : null);
  const passes = def.gl ? glPasses(cardFx, t) : [];
  const start = () => {
    setPlaying(true);
    useMedia.getState().setFxHover(kind);
  };
  const stop = () => {
    setPlaying(false);
    if (useMedia.getState().fxHover === kind) useMedia.getState().setFxHover(null);
  };

  return (
    <button
      type="button"
      data-testid="fx-card"
      data-kind={kind}
      disabled={disabled}
      onMouseEnter={start}
      onMouseLeave={stop}
      onFocus={start}
      onBlur={stop}
      onClick={() => applyFx(kind)}
      title={disabled ? 'Add a clip to the timeline first' : `Apply ${def.label} to the selected clip`}
      className="group flex flex-col gap-1.5 rounded-xl border border-line bg-raised/40 p-1.5 text-left transition-colors hover:border-line-strong hover:bg-raised focus-visible:border-accent disabled:opacity-50 disabled:hover:border-line"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
        <FxDefs id={id} frame={frame} />
        {glReady && gl ? (
          <GlCanvas
            mod={gl}
            getSource={() => source.canvas}
            size={{ w: SRC_W, h: SRC_H }}
            passes={passes}
            className="absolute inset-0 size-full"
            testId="fx-card-gl"
            data={{ ready: String(source.ready) }}
            style={{ transform: pic.transform, filter: pic.filter }}
          />
        ) : def.gl && !gl ? (
          <div className="absolute inset-0 animate-pulse bg-white/[0.04]" aria-label="Loading WebGL preview" />
        ) : (
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: thumb ? `url(${thumb})` : FALLBACK_BG, transform: pic.transform, filter: pic.filter }}
          />
        )}
        <FxOverlay frame={frame} />
        <FxLeak frame={frame} />
        {playing && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-amber-300" aria-hidden />}
      </div>
      <div className="px-0.5 pb-0.5">
        <p className="text-[12px] font-semibold text-fg">{def.label}</p>
        <p className="truncate text-[10px] text-fg-subtle">{def.hint}</p>
      </div>
    </button>
  );
}

const TEXTURE_DEF = FX_LIBRARY.texture;

/** One texture-pack image: the card shows it over the clip with its real blend and motion; click applies it. */
function TextureCard({ asset, thumb, disabled }: { asset: TextureAsset; thumb: string | null; disabled: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(TEXTURE_DEF.duration * 0.5);
  useEffect(() => {
    if (!playing) {
      setT(TEXTURE_DEF.duration * 0.5);
      return;
    }
    const loop = TEXTURE_DEF.duration + 0.35;
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      setT(((performance.now() - t0) / 1000) % loop);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const cardFx = [{ id: 'card', kind: 'texture' as const, start: 0, duration: TEXTURE_DEF.duration, intensity: 1, params: defaultParams('texture'), asset: asset.id }];
  const frame = fxFrame(cardFx, t, CARD_W);
  const start = () => {
    setPlaying(true);
    useMedia.getState().setFxHover('texture', asset.id);
  };
  const stop = () => {
    setPlaying(false);
    if (useMedia.getState().fxHoverAsset === asset.id) useMedia.getState().setFxHover(null);
  };

  return (
    <button
      type="button"
      data-testid="texture-card"
      data-asset={asset.id}
      disabled={disabled}
      onMouseEnter={start}
      onMouseLeave={stop}
      onFocus={start}
      onBlur={stop}
      onClick={() => applyFx('texture', asset.id)}
      title={disabled ? 'Add a clip to the timeline first' : `Apply ${asset.name} to the selected clip`}
      className="group flex flex-col gap-1.5 rounded-xl border border-line bg-raised/40 p-1.5 text-left transition-colors hover:border-line-strong hover:bg-raised focus-visible:border-accent disabled:opacity-50 disabled:hover:border-line"
    >
      <div className="relative isolate aspect-video w-full overflow-hidden rounded-lg bg-black">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: thumb ? `url(${thumb})` : FALLBACK_BG }} />
        <FxTexture frame={frame} />
        {asset.portrait && (
          <span className="absolute left-1 top-1 z-[1] rounded bg-black/70 px-1 text-[9px] font-semibold tabular-nums text-fg" title="Made for 9:16 projects">
            9:16
          </span>
        )}
        {playing && <span className="absolute right-1 top-1 z-[1] size-1.5 rounded-full bg-amber-300" aria-hidden />}
      </div>
      <div className="px-0.5 pb-0.5">
        <p className="truncate text-[12px] font-semibold text-fg">{asset.name}</p>
        <p className="truncate text-[10px] text-fg-subtle">{asset.blend === 'overlay' ? 'Overlay blend' : 'Screen blend'}</p>
      </div>
    </button>
  );
}

/** Last category picked in the texture section (this session only). */
let lastTextureCategory = TEXTURE_CATEGORIES[0].id;

/** Texture pack: one category at a time; 9:16 images first in a 9:16 project. */
function TextureSection({ thumb, disabled }: { thumb: string | null; disabled: boolean }) {
  const pack = useTexturePack(true);
  const aspect = useProject((s) => s.aspectRatio);
  const [category, setCategory] = useState(lastTextureCategory);
  const categories = TEXTURE_CATEGORIES.filter((c) => pack.assets.some((a) => a.category === c.id));
  const list = pack.assets
    .filter((a) => a.category === category)
    .sort((a, b) => (aspect === '9:16' ? Number(b.portrait) - Number(a.portrait) : 0));

  return (
    <>
      <h4 className="mt-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Light &amp; texture</h4>
      {pack.status === 'error' ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-raised/40 px-3 py-2.5 text-[11px] text-fg-muted">
          Textures couldn’t be loaded.
          <button type="button" onClick={() => void loadTexturePack()} className="rounded-md px-2 py-1 font-medium text-fg hover:bg-white/10">
            Try again
          </button>
        </div>
      ) : pack.status !== 'ready' ? (
        <p className="px-1 text-[11px] text-fg-subtle">Loading textures…</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Texture category">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                data-testid={`texture-category-${c.id}`}
                onClick={() => {
                  lastTextureCategory = c.id;
                  setCategory(c.id);
                }}
                className={`flex h-7 items-center rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                  category === c.id ? 'bg-white/[0.1] text-fg' : 'text-fg-muted hover:bg-white/[0.05] hover:text-fg'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2" data-testid="texture-group">
            {list.map((a) => (
              <TextureCard key={a.id} asset={a} thumb={thumb} disabled={disabled} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Library of animated effects: hover to preview (cards and monitor), click to apply to the selected copy. */
export function EffectsLibrary() {
  const layout = useTimelineLayout();
  const selectedItemId = useProject((s) => s.selectedItemId);
  const time = usePlayer((s) => s.currentTime);
  const target = layout.items.find((i) => i.id === selectedItemId) ?? itemAt(layout, time);
  const thumb = target?.clip.thumbnail || layout.items[0]?.clip.thumbnail || null;
  const at = target && time >= target.start && time < target.end - 0.05 ? time - target.start : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3" data-testid="effects-library">
      <div className="rounded-xl border border-line bg-raised/40 px-3 py-2.5 text-[11px] text-fg-muted">
        {target ? (
          <>
            Applies to <span className="font-medium text-fg">“{target.clip.name}”</span> from{' '}
            <span className="tabular-nums text-fg">{formatTime(at)}</span> in the clip. Hover to preview on the monitor.
          </>
        ) : (
          'Add a clip to the timeline, then pick an effect.'
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {FX_KINDS.map((kind) => (
          <EffectCard key={kind} kind={kind} thumb={thumb} disabled={!target} />
        ))}
      </div>
      <h4 className="mt-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Shader effects · WebGL</h4>
      <div className="grid grid-cols-2 gap-2" data-testid="fx-gl-group">
        {GL_FX_KINDS.map((kind) => (
          <EffectCard key={kind} kind={kind} thumb={thumb} disabled={!target} />
        ))}
      </div>
      <TextureSection thumb={thumb} disabled={!target} />
      <p className="flex items-center gap-1.5 px-1 text-[11px] text-fg-subtle">
        <WandSparkles className="size-3" />
        Effects appear as strips above the clip — drag to move, drag the edges to change the length.
      </p>
    </div>
  );
}
