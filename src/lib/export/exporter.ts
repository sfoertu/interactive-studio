import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { overlayVisible } from '../../components/editor/OverlayLayer';
import { loadGl } from '../../components/editor/GlCanvas';
import { fxFrame, glPasses, grainTileUrl, type FxFrame } from '../fx';
import {
  computeFrame,
  effectsFilter,
  fadeGain,
  localTime,
  transitionStyle,
  WIPE_DIRECTIONS,
  type TimelineItem,
  type TimelineLayout,
} from '../sequence';
import { clamp } from '../time';
import type { AspectRatio, Overlay, WipeDirection } from '../../store/project';

/**
 * MP4 export of the plain edit (timeline order), rendered in the browser:
 * every frame is drawn on a canvas with the same time functions the editor and Preview use
 * (computeFrame / transitionStyle / fxFrame / glPasses / overlays), encoded with WebCodecs (H.264)
 * and muxed with mp4-muxer (MIT). The audio is mixed in an OfflineAudioContext with the same gains
 * (volume, mute, fades, transition mixes) and encoded as AAC (Opus if AAC is unavailable).
 */

export const EXPORT_FPS = 30;
export const exportSize = (aspect: AspectRatio) => (aspect === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 });

export interface ExportInput {
  layout: TimelineLayout;
  overlays: Overlay[];
  aspect: AspectRatio;
  /** Object URL of each clip (all clips on the timeline must be online). */
  urls: Record<string, string>;
  signal: AbortSignal;
  onProgress: (p: { phase: 'audio' | 'video' | 'finish'; done: number; total: number }) => void;
}

export interface ExportResult {
  blob: Blob;
  duration: number;
  frames: number;
  width: number;
  height: number;
  videoCodec: string;
  audioCodec: string | null;
}

const FONT_STACK = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const SAMPLE_RATE = 48000;

const abortError = () => new DOMException('Export cancelled', 'AbortError');
const check = (signal: AbortSignal) => {
  if (signal.aborted) throw abortError();
};

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: false });
  if (!g) throw new Error('Canvas 2D is not available');
  return { c, g };
}

// ── Video sources ─────────────────────────────────────────────────────────────

/** One muted <video> per timeline item, seeked frame by frame. */
class Sources {
  private els = new Map<string, HTMLVideoElement>();
  constructor(private urls: Record<string, string>) {}

  async frameOf(item: TimelineItem, time: number, signal: AbortSignal): Promise<HTMLVideoElement> {
    let el = this.els.get(item.id);
    if (!el) {
      el = document.createElement('video');
      el.muted = true;
      el.preload = 'auto';
      el.playsInline = true;
      el.src = this.urls[item.clip.id];
      this.els.set(item.id, el);
      await waitFor(el, 'loadeddata', signal, () => el!.readyState >= 2);
    }
    if (Math.abs(el.currentTime - time) > 1e-4 || el.readyState < 2) {
      el.currentTime = time;
      await waitFor(el, 'seeked', signal, () => !el!.seeking && el!.readyState >= 2);
    }
    return el;
  }

  /** Releases items that are behind the playhead. */
  release(keep: Set<string>) {
    for (const [id, el] of this.els) {
      if (keep.has(id)) continue;
      el.removeAttribute('src');
      el.load();
      this.els.delete(id);
    }
  }

  dispose() {
    this.release(new Set());
  }
}

function waitFor(el: HTMLVideoElement, event: string, signal: AbortSignal, done: () => boolean) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    let timer = 0;
    const finish = (ok: boolean, err?: unknown) => {
      el.removeEventListener(event, onEvent);
      el.removeEventListener('error', onError);
      signal.removeEventListener('abort', onAbort);
      window.clearTimeout(timer);
      if (ok) resolve();
      else reject(err);
    };
    const onEvent = () => finish(true);
    const onError = () => finish(false, new Error('A source video could not be decoded'));
    const onAbort = () => finish(false, abortError());
    el.addEventListener(event, onEvent);
    el.addEventListener('error', onError);
    signal.addEventListener('abort', onAbort);
    timer = window.setTimeout(() => (done() ? finish(true) : finish(false, new Error('A source video stopped responding while seeking'))), 15000);
  });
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

const smoothstep = (e0: number, e1: number, x: number) => {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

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

class Compositor {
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
    private gl: Awaited<ReturnType<typeof loadGl>> | null,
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
      await document.fonts.load(`700 48px ${FONT_STACK}`);
      await document.fonts.load(`500 48px ${FONT_STACK}`);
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

  /** Draws one slot: picture with colour / blur / glitch / brightness, transform, opacity, wipe mask; then flash + grain. */
  drawSlot(
    item: TimelineItem,
    el: HTMLVideoElement,
    look: { opacity: number; transform?: string; mask?: string },
    mask: { dir: WipeDirection; softness: number; p: number } | null,
    fx: FxFrame,
    passes: ReturnType<typeof glPasses>,
  ) {
    const { W, H } = this;
    // 1) Picture in the frame's local space (object-contain, transparent bars), colour filter applied.
    let source: CanvasImageSource = el;
    let sw = el.videoWidth;
    let sh = el.videoHeight;
    if (passes.length && this.gl) {
      const stage = this.gl.getStage();
      if (stage) {
        const scale = sw > 1280 ? 1280 / sw : 1;
        const w = Math.round(sw * scale);
        const h = Math.round(sh * scale);
        if (!this.glOut) this.glOut = document.createElement('canvas');
        if (this.glOut.width !== w || this.glOut.height !== h) {
          this.glOut.width = w;
          this.glOut.height = h;
        }
        if (stage.render(el, passes, this.glOut)) {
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
    pg.filter = effectsFilter(item.effects) ?? 'none';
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
    const g = this.out.g;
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
          const size = 128 * fx.grain.size * (W / 1280);
          const k = size / this.grain.naturalWidth;
          pat.setTransform(new DOMMatrix([k, 0, 0, k, fx.grain.x * (W / 1280), fx.grain.y * (W / 1280)]));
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
  }

  private blurAxis(sigma: number, dx: number, dy: number) {
    const { W, H } = this;
    const taps = 15;
    const span = 2.5 * sigma;
    const weights: number[] = [];
    for (let i = 0; i < taps; i++) {
      const o = -span + (2 * span * i) / (taps - 1);
      weights.push(Math.exp(-(o * o) / (2 * sigma * sigma)));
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
      tg.drawImage(this.pic.c, o * dx, o * dy);
    }
    tg.globalCompositeOperation = 'source-over';
    tg.globalAlpha = 1;
    const pg = this.pic.g;
    pg.clearRect(0, 0, W, H);
    pg.drawImage(this.tmp.c, 0, 0);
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
      const fs = (o.size / 100) * Math.min(W, H);
      const title = o.kind === 'title';
      g.font = `${title ? 700 : 500} ${fs}px ${FONT_STACK}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const padX = title ? 0 : 0.5 * fs;
      const padY = title ? 0 : 0.2 * fs;
      const lines = wrap(g, o.text, 0.9 * W - 2 * padX);
      const lh = 1.25 * fs;
      const textW = Math.max(...lines.map((l) => g.measureText(l).width), 0);
      const boxW = textW + 2 * padX;
      const boxH = lines.length * lh + 2 * padY;
      if (!title) {
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.beginPath();
        g.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 0.3 * fs);
        g.fill();
      } else {
        g.shadowColor = 'rgba(0,0,0,0.55)';
        g.shadowOffsetY = 0.05 * fs;
        g.shadowBlur = 0.3 * fs;
      }
      g.fillStyle = o.color;
      lines.forEach((line, i) => g.fillText(line, cx, cy - boxH / 2 + padY + lh * (i + 0.5)));
      g.restore();
    }
  }
}

/** Greedy word wrap (pre-wrap: explicit line breaks kept). */
function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      const next = line + w;
      if (line && g.measureText(next.trimEnd()).width > max) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = next;
    }
    out.push(line.trimEnd());
  }
  return out;
}

// ── Audio ────────────────────────────────────────────────────────────────────

/** Audio gain of an item at sequence time t: volume × its fades × the transition mix (as SequenceVideo). */
function itemGain(layout: TimelineLayout, item: TimelineItem, t: number) {
  if (item.muted) return 0;
  let mix = 1;
  if (item.overlapIn > 0 && t < item.start + item.overlapIn) mix *= clamp((t - item.start) / item.overlapIn, 0, 1);
  const next = layout.items[item.index + 1];
  if (next && next.overlapIn > 0 && t >= next.start) mix *= 1 - clamp((t - next.start) / next.overlapIn, 0, 1);
  return clamp(item.volume * fadeGain(item, t) * mix, 0, 1);
}

async function mixAudio(input: ExportInput): Promise<AudioBuffer | null> {
  const { layout, urls, signal } = input;
  const length = Math.max(1, Math.ceil(layout.total * SAMPLE_RATE));
  const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);
  const decoded = new Map<string, AudioBuffer | null>();
  let any = false;
  let done = 0;
  for (const item of layout.items) {
    check(signal);
    input.onProgress({ phase: 'audio', done: done++, total: layout.items.length });
    if (item.muted || item.volume <= 0) continue;
    if (!decoded.has(item.clip.id)) {
      try {
        const bytes = await (await fetch(urls[item.clip.id])).arrayBuffer();
        decoded.set(item.clip.id, await ctx.decodeAudioData(bytes));
      } catch {
        decoded.set(item.clip.id, null); // no audio track
      }
    }
    const buffer = decoded.get(item.clip.id);
    if (!buffer) continue;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = item.speed;
    const gain = ctx.createGain();
    const steps = Math.max(2, Math.ceil((item.end - item.start) * 200));
    const curve = new Float32Array(steps);
    for (let i = 0; i < steps; i++) curve[i] = itemGain(layout, item, item.start + ((item.end - item.start) * i) / (steps - 1));
    gain.gain.setValueAtTime(curve[0], 0);
    gain.gain.setValueCurveAtTime(curve, item.start, Math.max(0.001, item.end - item.start));
    src.connect(gain).connect(ctx.destination);
    src.start(item.start, item.inPoint, Math.max(0, item.outPoint - item.inPoint));
    any = true;
  }
  if (!any) return null;
  return ctx.startRendering();
}

async function pickAudioCodec(): Promise<{ codec: string; mux: 'aac' | 'opus' } | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [codec, mux] of [
    ['mp4a.40.2', 'aac'],
    ['opus', 'opus'],
  ] as const) {
    try {
      const r = await AudioEncoder.isConfigSupported({ codec, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 });
      if (r.supported) return { codec, mux };
    } catch {
      /* try the next */
    }
  }
  return null;
}

async function pickVideoCodec(width: number, height: number) {
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 10_000_000, framerate: EXPORT_FPS });
      if (r.supported) return codec;
    } catch {
      /* next */
    }
  }
  return null;
}

/** True when this browser can export (WebCodecs H.264). */
export async function exportSupported() {
  return typeof VideoEncoder !== 'undefined' && (await pickVideoCodec(1920, 1080)) !== null;
}

// ── Export ───────────────────────────────────────────────────────────────────

export async function exportMp4(input: ExportInput): Promise<ExportResult> {
  const { layout, overlays, aspect, signal } = input;
  const { width: W, height: H } = exportSize(aspect);
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot encode video (WebCodecs is missing). Use a current Chrome or Edge.');
  const videoCodec = await pickVideoCodec(W, H);
  if (!videoCodec) throw new Error('This browser has no H.264 encoder for 1080p.');
  const audioPick = await pickAudioCodec();

  // Audio first (fast), so its track is known before muxing starts.
  const mixed = audioPick ? await mixAudio(input) : null;
  check(signal);

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: W, height: H, frameRate: EXPORT_FPS },
    audio: mixed && audioPick ? { codec: audioPick.mux, numberOfChannels: 2, sampleRate: SAMPLE_RATE } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let failure: unknown = null;
  const venc = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => (failure = e),
  });
  venc.configure({ codec: videoCodec, width: W, height: H, bitrate: 10_000_000, framerate: EXPORT_FPS, avc: { format: 'avc' } });

  let aenc: AudioEncoder | null = null;
  const sources = new Sources(input.urls);
  try {
    // Encode the mixed audio.
    if (mixed && audioPick) {
      aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => (failure = e) });
      aenc.configure({ codec: audioPick.codec, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 });
      const block = 4800;
      const left = mixed.getChannelData(0);
      const right = mixed.getChannelData(1);
      for (let i = 0; i < mixed.length; i += block) {
        check(signal);
        const n = Math.min(block, mixed.length - i);
        const data = new Float32Array(n * 2);
        data.set(left.subarray(i, i + n), 0);
        data.set(right.subarray(i, i + n), n);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SAMPLE_RATE) * 1e6), data });
        aenc.encode(ad);
        ad.close();
      }
      await aenc.flush();
    }

    // Render and encode every frame.
    const needsGl = layout.items.some((i) => i.fx.some((e) => ['bloom', 'shockwave', 'zoomBlur', 'crt', 'pixelate'].includes(e.kind)));
    const gl = needsGl ? await loadGl() : null;
    const comp = new Compositor(W, H, gl);
    await comp.prepare(overlays);
    const frames = Math.max(1, Math.round(layout.total * EXPORT_FPS));
    for (let n = 0; n < frames; n++) {
      check(signal);
      if (failure) throw failure;
      const t = Math.min(n / EXPORT_FPS, Math.max(0, layout.total - 1e-4));
      const frame = computeFrame(layout, t);
      comp.clear();
      // Same stacking as the monitor: outgoing (current) below, incoming above.
      const order = [frame.cur, frame.next && t >= frame.next.start ? frame.next : null].filter((x): x is TimelineItem => Boolean(x));
      for (const item of order) {
        const isCur = item.id === frame.cur?.id;
        const look = transitionStyle(frame.kind, frame.fade, isCur ? 'out' : 'in', frame.settings);
        if (look.opacity <= 0) continue;
        const u = t - item.start;
        const el = await sources.frameOf(item, localTime(item, t), signal);
        const fx = fxFrame(item.fx, u, W);
        const passes = glPasses(item.fx, u);
        const mask = look.mask ? { dir: frame.settings.direction, softness: frame.settings.softness, p: frame.fade } : null;
        comp.drawSlot(item, el, look, mask, fx, passes);
      }
      comp.drawOverlays(overlays, t);
      sources.release(new Set(order.map((i) => i.id).concat(frame.next ? [frame.next.id] : [])));

      const vf = new VideoFrame(comp.out.c, { timestamp: Math.round((n * 1e6) / EXPORT_FPS), duration: Math.round(1e6 / EXPORT_FPS) });
      venc.encode(vf, { keyFrame: n % (EXPORT_FPS * 2) === 0 });
      vf.close();
      while (venc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
      input.onProgress({ phase: 'video', done: n + 1, total: frames });
    }
    input.onProgress({ phase: 'finish', done: 0, total: 1 });
    await venc.flush();
    if (failure) throw failure;
    muxer.finalize();
    return {
      blob: new Blob([target.buffer], { type: 'video/mp4' }),
      duration: frames / EXPORT_FPS,
      frames,
      width: W,
      height: H,
      videoCodec,
      audioCodec: mixed && audioPick ? audioPick.codec : null,
    };
  } finally {
    sources.dispose();
    if (venc.state !== 'closed') venc.close();
    if (aenc && aenc.state !== 'closed') aenc.close();
  }
}
