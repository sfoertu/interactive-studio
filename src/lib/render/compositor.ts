import { overlayVisible } from '../../components/editor/OverlayLayer';
import { smoothstep } from '../ease';
import { glScale, grainTileUrl, leakStops, textureTransform, type FxFrame, type glPasses } from '../fx';
import { EDGE_FADE_STOPS, textureImage } from '../texturePack';
import { LINE_HEIGHT, OVERLAY_FONT, REF_PX, layoutOverlayText, overlayAnimFrame, overlayFontAt, overlayPadding } from '../overlayText';
import { effectsFilter, WIPE_DIRECTIONS, type TimelineItem } from '../sequence';
import { colorAt } from '../colorKeys';
import { clamp } from '../time';
import { glTransitionUniforms, type GlTransitionKind, type GlTransitionSettings } from '../transitionsGl';
import type { Overlay, WipeDirection } from '../../store/project';

/**
 * Canvas compositing of one output frame, shared by the MP4 export and the monitor's shader transitions: the
 * same drawing code mirrors SequenceVideo + FxLayers + OverlayLayer, so both produce the same picture.
 */

type StageModule = typeof import('../gl/stage');

/** One side of a shader transition: the copy, its video at the right time, and its effect state. */
export interface GlTransitionSide {
  item: TimelineItem;
  el: HTMLVideoElement;
  fx: FxFrame;
  passes: ReturnType<typeof glPasses>;
  /** Copy time (seconds from the item's start) for its keyframed colour; 0 when omitted. */
  u?: number;
}

const OPAQUE = { opacity: 1 } as const;

/** Widest blur (σ, px) drawn with full-size taps; wider ones are blurred on a shrunk copy (blurAxis). */
const BLUR_DIRECT_MAX = 8;

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: false });
  if (!g) throw new Error('Canvas 2D is not available');
  return { c, g };
}

// ── Picture compositing (mirrors SequenceVideo + FxLayers + OverlayLayer) ─────

/** Applies a CSS transform list (translate/translateX/rotate/scale, origin = centre) to a 2D context. */
function applyCssTransform(g: CanvasRenderingContext2D, transform: string | undefined, w: number, h: number) {
  if (!transform) return;
  g.translate(w / 2, h / 2);
  for (const m of transform.matchAll(/(translateX|translate|rotate|scale)\(([^)]*)\)/g)) {
    const args = m[2].split(',').map((s) => parseFloat(s));
    if (m[1] === 'translateX') g.translate((args[0] / 100) * w, 0);
    else if (m[1] === 'translate') g.translate((args[0] / 100) * w, ((args[1] ?? 0) / 100) * h);
    else if (m[1] === 'rotate') g.rotate((args[0] * Math.PI) / 180);
    else if (m[1] === 'scale') g.scale(args[0], args[1] ?? args[0]);
  }
  g.translate(-w / 2, -h / 2);
}

/** object-fit: contain rectangle of a w × h source in a W × H box. */
function contain(sw: number, sh: number, W: number, H: number) {
  const s = Math.min(W / sw, H / sh);
  const w = sw * s;
  const h = sh * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

/**
 * Directional Wipe mask as a canvas gradient — the same function as wipeMask() (gl-transitions
 * DirectionalWipe): m(g) = 1 − smoothstep(−s, 0, g − p(1 + s)) along g = v·uv − min(v·uv).
 */
function wipeGradient(g: CanvasRenderingContext2D, dir: WipeDirection, softness: number, p: number, W: number, H: number) {
  const [vx, vy] = (WIPE_DIRECTIONS[dir] ?? WIPE_DIRECTIONS.right).v;
  // g(x, y) = vx·x/W + vy·(1 − y/H) − min; gradient in px space = (vx/W, −vy/H).
  const gx = vx / W;
  const gy = -vy / H;
  const x0 = vx > 0 ? 0 : vx < 0 ? W : 0;
  const y0 = vy > 0 ? H : vy < 0 ? 0 : 0;
  const len2 = gx * gx + gy * gy;
  const grad = g.createLinearGradient(x0, y0, x0 + gx / len2, y0 + gy / len2);
  const s = clamp(softness, 0, 1);
  const c = p * (1 + s);
  const m = (pos: number) => (s < 0.005 ? (pos < c ? 1 : 0) : 1 - smoothstep(-s, 0, pos - c));
  const stops = new Set<number>([0, 1]);
  for (let k = 0; k <= 10; k++) {
    const pos = c - s + (s * k) / 10;
    if (pos > 0 && pos < 1) stops.add(pos);
  }
  if (s < 0.005 && c > 0 && c < 1) {
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(c, 'rgba(0,0,0,1)');
    grad.addColorStop(c, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    return grad;
  }
  for (const pos of [...stops].sort((a, b) => a - b)) grad.addColorStop(pos, `rgba(0,0,0,${m(pos).toFixed(4)})`);
  return grad;
}

export class Compositor {
  readonly out: ReturnType<typeof canvas>;
  private pic: ReturnType<typeof canvas>;
  private tmp: ReturnType<typeof canvas>;
  private chan: ReturnType<typeof canvas>;
  private glOut: HTMLCanvasElement | null = null;
  private grain: HTMLImageElement | null = null;
  private logos = new Map<string, HTMLImageElement>();

  constructor(
    readonly W: number,
    readonly H: number,
    private gl: StageModule | null,
  ) {
    this.out = canvas(W, H);
    this.pic = canvas(W, H);
    this.tmp = canvas(W, H);
    this.chan = canvas(W, H);
  }

  async prepare(overlays: Overlay[]) {
    const load = (src: string) =>
      new Promise<HTMLImageElement>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(img);
        img.src = src;
      });
    const tile = grainTileUrl();
    if (tile) this.grain = await load(tile);
    for (const o of overlays) if (o.kind === 'logo' && o.image) this.logos.set(o.id, await load(o.image));
    try {
      await document.fonts.load(`700 48px ${OVERLAY_FONT}`);
      await document.fonts.load(`500 48px ${OVERLAY_FONT}`);
    } catch {
      /* system fonts */
    }
  }

  clear() {
    const g = this.out.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.filter = 'none';
    g.fillStyle = '#000';
    g.fillRect(0, 0, this.W, this.H);
  }

  private layers: [ReturnType<typeof canvas>, ReturnType<typeof canvas>] | null = null;
  private trOut: HTMLCanvasElement | null = null;

  /**
   * A shader transition (K-5): each side is painted in full — picture, colour, animated effects, its own shader
   * effects — on an opaque black layer, then both layers go through the two-texture transition pass and the
   * result is drawn on the output. Returns false when WebGL is not running (the caller then uses the fallback).
   */
  drawGlTransition(
    kind: GlTransitionKind,
    p: number,
    settings: GlTransitionSettings,
    sides: readonly [GlTransitionSide, GlTransitionSide],
  ): boolean {
    const stage = this.gl?.getStage();
    if (!stage) return false;
    const { W, H } = this;
    this.layers ??= [canvas(W, H), canvas(W, H)];
    for (let i = 0; i < 2; i++) {
      const layer = this.layers[i];
      const side = sides[i];
      layer.g.setTransform(1, 0, 0, 1, 0, 0);
      layer.g.globalAlpha = 1;
      layer.g.globalCompositeOperation = 'source-over';
      layer.g.filter = 'none';
      layer.g.fillStyle = '#000';
      layer.g.fillRect(0, 0, W, H);
      this.drawSlot(side.item, side.el, OPAQUE, null, side.fx, side.passes, layer.g, side.u);
    }
    if (!this.trOut) {
      this.trOut = document.createElement('canvas');
      this.trOut.width = W;
      this.trOut.height = H;
    }
    const u = glTransitionUniforms(kind, p, settings, W / H);
    if (!stage.renderTransition(kind, this.layers[0].c, this.layers[1].c, u, this.trOut)) return false;
    const g = this.out.g;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.filter = 'none';
    g.drawImage(this.trOut, 0, 0);
    g.restore();
    return true;
  }

  /** Draws one slot: picture with colour / blur / glitch / brightness, transform, opacity, wipe mask; then flash + grain. */
  drawSlot(
    item: TimelineItem,
    el: HTMLVideoElement,
    look: { opacity: number; transform?: string; mask?: string },
    mask: { dir: WipeDirection; softness: number; p: number } | null,
    fx: FxFrame,
    passes: ReturnType<typeof glPasses>,
    /** Where the slot is composited: the output frame, or a transition layer. */
    target: CanvasRenderingContext2D = this.out.g,
    /** Copy time for the keyframed colour (`colorAt`). */
    u = 0,
  ) {
    const { W, H } = this;
    // 1) Picture in the frame's local space (object-contain, transparent bars), colour filter applied.
    let source: CanvasImageSource = el;
    let sw = el.videoWidth;
    let sh = el.videoHeight;
    let shaderDrawn = false;
    if (passes.length && this.gl) {
      const stage = this.gl.getStage();
      if (stage) {
        const scale = glScale(sw, sh); // long side ≤ GL_MAX_SIDE, as the monitor's GlCanvas
        const w = Math.round(sw * scale);
        const h = Math.round(sh * scale);
        if (!this.glOut) this.glOut = document.createElement('canvas');
        if (this.glOut.width !== w || this.glOut.height !== h) {
          this.glOut.width = w;
          this.glOut.height = h;
        }
        if (stage.render(el, passes, this.glOut)) {
          shaderDrawn = true;
          source = this.glOut;
          sw = w;
          sh = h;
        }
      }
    }
    const r = contain(sw, sh, W, H);
    const pg = this.pic.g;
    pg.setTransform(1, 0, 0, 1, 0, 0);
    pg.globalCompositeOperation = 'source-over';
    pg.globalAlpha = 1;
    pg.clearRect(0, 0, W, H);
    // Without a shader pass (no WebGL) the shader effects' CSS stand-in applies — as in the monitor (fxPicture).
    pg.filter = [effectsFilter(colorAt(item, u)), shaderDrawn ? '' : fx.fallbackFilter].filter(Boolean).join(' ') || 'none';
    pg.drawImage(source, r.x, r.y, r.w, r.h);
    pg.filter = 'none';

    // 2) Directional motion blur (feGaussianBlur stdDeviation x y): separable Gaussian taps.
    if (fx.blur) {
      if (fx.blur.x > 0.05) this.blurAxis(fx.blur.x, 1, 0);
      if (fx.blur.y > 0.05) this.blurAxis(fx.blur.y, 0, 1);
    }
    // 3) RGB split: red / blue channels offset, recombined additively (screen of disjoint channels).
    if (fx.glitch) this.glitch(fx.glitch);

    // 4) Wipe mask in local space.
    if (mask) {
      pg.globalCompositeOperation = 'destination-in';
      pg.fillStyle = wipeGradient(pg, mask.dir, mask.softness, mask.p, W, H);
      pg.fillRect(0, 0, W, H);
      pg.globalCompositeOperation = 'source-over';
    }

    // 5) Composite with the slot's opacity, transition + effect transform and grain flicker brightness.
    const g = target;
    g.save();
    g.globalAlpha = look.opacity;
    g.filter = fx.brightness !== 1 ? `brightness(${fx.brightness.toFixed(3)})` : 'none';
    applyCssTransform(g, [look.transform, fx.transform].filter(Boolean).join(' '), W, H);
    g.drawImage(this.pic.c, 0, 0);
    g.restore();

    // 6) FxOverlay: flash (white) and grain (overlay blend), moved with the transition only.
    if (fx.flash > 0 || (fx.grain && fx.grain.opacity > 0)) {
      g.save();
      applyCssTransform(g, look.transform, W, H);
      if (fx.grain && fx.grain.opacity > 0 && this.grain?.naturalWidth) {
        const pat = g.createPattern(this.grain, 'repeat');
        if (pat) {
          // fxFrame gives the tile size and offset in pixels of W (the same numbers the monitor uses).
          const k = fx.grain.size / this.grain.naturalWidth;
          pat.setTransform(new DOMMatrix([k, 0, 0, k, fx.grain.x, fx.grain.y]));
          g.globalCompositeOperation = 'overlay';
          g.globalAlpha = look.opacity * fx.grain.opacity;
          g.fillStyle = pat;
          g.fillRect(0, 0, W, H);
        }
      }
      if (fx.flash > 0) {
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = look.opacity * fx.flash;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, W, H);
      }
      g.restore();
    }

    // 7) FxLeak: light-leak glows drawn into a layer (normal blending among themselves), wipe-masked, then
    //    composited with 'screen' — the monitor's mix-blend-mode: screen layer. Same stops (leakStops), same circles.
    if (fx.leak?.some((b) => b.alpha > 0)) {
      const lg = this.tmp.g;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalAlpha = 1;
      lg.globalCompositeOperation = 'source-over';
      lg.filter = 'none';
      lg.clearRect(0, 0, W, H);
      for (const b of fx.leak) {
        if (b.alpha <= 0) continue;
        const grad = lg.createRadialGradient(b.x * W, b.y * H, 0, b.x * W, b.y * H, b.r * W);
        for (const [o, c] of leakStops(b)) grad.addColorStop(o, c);
        lg.fillStyle = grad;
        lg.fillRect(0, 0, W, H);
      }
      if (mask) {
        lg.globalCompositeOperation = 'destination-in';
        lg.fillStyle = wipeGradient(lg, mask.dir, mask.softness, mask.p, W, H);
        lg.fillRect(0, 0, W, H);
        lg.globalCompositeOperation = 'source-over';
      }
      g.save();
      applyCssTransform(g, look.transform, W, H);
      g.globalAlpha = look.opacity;
      g.globalCompositeOperation = 'screen';
      g.drawImage(this.tmp.c, 0, 0);
      g.restore();
    }

    // 8) FxTexture: each texture-pack image cover-fitted and moved inside the frame, edge-faded and wipe-masked
    //    (destination-in, one after the other = the monitor's intersected masks), then composited with its blend.
    for (const t of fx.textures ?? []) {
      const img = textureImage(t.asset);
      if (!img || t.opacity <= 0) continue;
      const lg = this.tmp.g;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalAlpha = 1;
      lg.globalCompositeOperation = 'source-over';
      lg.filter = 'none';
      lg.clearRect(0, 0, W, H);
      lg.save();
      applyCssTransform(lg, textureTransform(t), W, H);
      const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const iw = img.naturalWidth * s;
      const ih = img.naturalHeight * s;
      lg.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
      lg.restore();
      lg.globalCompositeOperation = 'destination-in';
      if (t.edgeFade) {
        for (const [x1, y1] of [[W, 0], [0, H]] as const) {
          const grad = lg.createLinearGradient(0, 0, x1, y1);
          for (const [o, a] of EDGE_FADE_STOPS) grad.addColorStop(o, `rgba(0,0,0,${a})`);
          lg.fillStyle = grad;
          lg.fillRect(0, 0, W, H);
        }
      }
      if (mask) {
        lg.fillStyle = wipeGradient(lg, mask.dir, mask.softness, mask.p, W, H);
        lg.fillRect(0, 0, W, H);
      }
      lg.globalCompositeOperation = 'source-over';
      g.save();
      applyCssTransform(g, look.transform, W, H);
      g.globalAlpha = look.opacity * t.opacity;
      g.globalCompositeOperation = t.blend;
      g.drawImage(this.tmp.c, 0, 0);
      g.restore();
    }
  }

  private small: ReturnType<typeof canvas> | null = null;

  /**
   * Separable Gaussian taps along one axis. Up to BLUR_DIRECT_MAX px the 15 taps are drawn at full size (as
   * always). A wider blur (strong Motion Blur, Whip Pan fallback) would leave its taps far apart and band, so the
   * picture is shrunk along the axis until σ is 4 px, blurred there, and stretched back.
   */
  private blurAxis(sigma: number, dx: number, dy: number) {
    const { W, H } = this;
    const k = sigma > BLUR_DIRECT_MAX ? sigma / 4 : 1;
    const w = dx && k > 1 ? Math.max(1, Math.round(W / k)) : W;
    const h = dy && k > 1 ? Math.max(1, Math.round(H / k)) : H;
    let src = this.pic.c;
    if (k > 1) {
      this.small ??= canvas(W, H);
      const sg = this.small.g;
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.globalAlpha = 1;
      sg.globalCompositeOperation = 'source-over';
      sg.clearRect(0, 0, W, H);
      sg.imageSmoothingQuality = 'high';
      sg.drawImage(this.pic.c, 0, 0, W, H, 0, 0, w, h);
      src = this.small.c;
    }
    const s = sigma / k;
    const taps = 15;
    const span = 2.5 * s;
    const weights: number[] = [];
    for (let i = 0; i < taps; i++) {
      const o = -span + (2 * span * i) / (taps - 1);
      weights.push(Math.exp(-(o * o) / (2 * s * s)));
    }
    const sum = weights.reduce((a, b) => a + b, 0);
    const tg = this.tmp.g;
    tg.setTransform(1, 0, 0, 1, 0, 0);
    tg.globalAlpha = 1;
    tg.globalCompositeOperation = 'source-over';
    tg.clearRect(0, 0, W, H);
    tg.globalCompositeOperation = 'lighter';
    for (let i = 0; i < taps; i++) {
      const o = -span + (2 * span * i) / (taps - 1);
      tg.globalAlpha = weights[i] / sum;
      if (k > 1) tg.drawImage(src, 0, 0, w, h, o * dx, o * dy, w, h);
      else tg.drawImage(src, o * dx, o * dy);
    }
    tg.globalCompositeOperation = 'source-over';
    tg.globalAlpha = 1;
    const pg = this.pic.g;
    pg.clearRect(0, 0, W, H);
    if (k > 1) {
      pg.imageSmoothingQuality = 'high';
      pg.drawImage(this.tmp.c, 0, 0, w, h, 0, 0, W, H);
    } else {
      pg.drawImage(this.tmp.c, 0, 0);
    }
  }

  private glitch(gl: NonNullable<FxFrame['glitch']>) {
    const { W, H } = this;
    const tg = this.tmp.g;
    tg.setTransform(1, 0, 0, 1, 0, 0);
    tg.globalAlpha = 1;
    tg.globalCompositeOperation = 'source-over';
    tg.clearRect(0, 0, W, H);
    const channel = (color: string, ox: number, oy: number) => {
      const cg = this.chan.g;
      cg.setTransform(1, 0, 0, 1, 0, 0);
      cg.globalCompositeOperation = 'source-over';
      cg.clearRect(0, 0, W, H);
      cg.drawImage(this.pic.c, ox, oy);
      cg.globalCompositeOperation = 'multiply';
      cg.fillStyle = color;
      cg.fillRect(0, 0, W, H);
      cg.globalCompositeOperation = 'destination-in';
      cg.drawImage(this.pic.c, ox, oy);
      cg.globalCompositeOperation = 'source-over';
      tg.globalCompositeOperation = 'lighter';
      tg.drawImage(this.chan.c, 0, 0);
    };
    channel('#ff0000', gl.r[0], gl.r[1]);
    channel('#00ff00', 0, 0);
    channel('#0000ff', gl.b[0], gl.b[1]);
    tg.globalCompositeOperation = 'source-over';
    const pg = this.pic.g;
    pg.clearRect(0, 0, W, H);
    pg.drawImage(this.tmp.c, 0, 0);
  }

  /** Titles, subtitles and logos — same geometry as OverlayLayer (%, text size % of the shorter side). */
  drawOverlays(overlays: Overlay[], t: number) {
    const { W, H } = this;
    const g = this.out.g;
    for (const o of overlays) {
      if (!overlayVisible(o, t)) continue;
      const cx = (o.x / 100) * W;
      const cy = (o.y / 100) * H;
      g.save();
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      g.filter = 'none';
      if (o.kind === 'logo') {
        const img = this.logos.get(o.id);
        if (img?.naturalWidth) {
          const w = (o.size / 100) * W;
          const h = (w * img.naturalHeight) / img.naturalWidth;
          g.drawImage(img, cx - w / 2, cy - h / 2, w, h);
        }
        g.restore();
        continue;
      }
      this.drawText(o, t, cx, cy);
      g.restore();
    }
  }

  /**
   * A title or subtitle: lines from the shared layout (lib/overlayText.ts), so they break where the monitor
   * breaks them; animated words when the overlay has a known animation — same maths as OverlayLayer.
   */
  private drawText(o: Overlay, t: number, cx: number, cy: number) {
    const { W, H } = this;
    const g = this.out.g;
    const fs = (o.size / 100) * Math.min(W, H);
    const title = o.kind === 'title';
    const refFont = overlayFontAt(o, REF_PX);
    const layout = layoutOverlayText(o, W, fs, (s) => {
      g.font = refFont;
      return g.measureText(s).width;
    });
    const anim = overlayAnimFrame(o, t, layout);
    g.font = overlayFontAt(o, fs);
    g.textAlign = 'center';
    // Baseline placed as CSS places it in a line box: the font's ascent + descent box centred in the line height.
    // (textBaseline 'middle' centres the em box instead, which sat text a few px off the monitor's.)
    g.textBaseline = 'alphabetic';
    const m = g.measureText('Hg');
    const asc = m.fontBoundingBoxAscent;
    const desc = m.fontBoundingBoxDescent;
    const base = Number.isFinite(asc) && Number.isFinite(desc) ? (asc - desc) / 2 : 0.35 * fs;
    const pad = overlayPadding(o);
    const lh = LINE_HEIGHT * fs;
    const boxW = (layout.width + 2 * pad.x) * fs;
    const boxH = layout.lines.length * lh + 2 * pad.y * fs;
    const top = cy - boxH / 2 + pad.y * fs;
    if (!title) {
      g.save();
      g.globalAlpha = anim ? anim.box : 1;
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.beginPath();
      g.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 0.3 * fs);
      g.fill();
      g.restore();
    } else {
      g.shadowColor = 'rgba(0,0,0,0.55)';
      g.shadowOffsetY = 0.05 * fs;
      g.shadowBlur = 0.3 * fs;
    }
    g.fillStyle = o.color;
    if (!anim) {
      layout.lines.forEach((line, i) => g.fillText(line.text, cx, top + lh * (i + 0.5) + base));
      return;
    }
    const slack = 0.5 * fs; // room for glyph overhang inside the line mask
    let w = 0;
    layout.lines.forEach((line, li) => {
      const lineLeft = cx - (line.width * fs) / 2;
      const lineTop = top + li * lh;
      g.save();
      if (anim.masked) {
        g.beginPath();
        g.rect(lineLeft - slack, lineTop, line.width * fs + 2 * slack, lh);
        g.clip();
      }
      for (const word of line.words) {
        const s = anim.words[w++];
        if (s.opacity <= 0) continue;
        g.save();
        g.globalAlpha = s.opacity;
        g.filter = s.blur > 0 ? `blur(${s.blur * fs}px)` : 'none';
        g.translate(lineLeft + (word.x + word.width / 2) * fs, lineTop + lh / 2 + s.rise * lh);
        g.scale(s.scale, s.scale);
        g.fillText(word.text, 0, base);
        g.restore();
      }
      g.restore();
    });
  }
}

