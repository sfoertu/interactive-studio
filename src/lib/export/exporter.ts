import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { loadGl } from '../../components/editor/GlCanvas';
import { Compositor } from '../render/compositor';
import { fxDef, fxFrame, glPasses } from '../fx';
import { computeFrame, fadeGain, sampleTime, transitionStyle, type TimelineItem, type TimelineLayout } from '../sequence';
import { glTransitionFallbackFx, isGlTransition, withFallbackFx } from '../transitionsGl';
import { loadTextureImages } from '../texturePack';
import { clamp } from '../time';
import type { AspectRatio, Overlay } from '../../store/project';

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

const SAMPLE_RATE = 48000;

const abortError = () => new DOMException('Export cancelled', 'AbortError');
const check = (signal: AbortSignal) => {
  if (signal.aborted) throw abortError();
};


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
    const needsGl = layout.items.some(
      (i) => i.fx.some((e) => fxDef(e.kind)?.gl) || (i.overlapIn > 0 && isGlTransition(i.transitionKind)),
    );
    const gl = needsGl ? await loadGl() : null;
    const comp = new Compositor(W, H, gl);
    await comp.prepare(overlays);
    // Texture-pack images are decoded before the first frame (the frame loop draws synchronously).
    const textureIds = layout.items.flatMap((i) => i.fx.filter((e) => e.kind === 'texture' && e.asset).map((e) => e.asset as string));
    if (textureIds.length) await loadTextureImages(textureIds);
    const frames = Math.max(1, Math.round(layout.total * EXPORT_FPS));
    for (let n = 0; n < frames; n++) {
      check(signal);
      if (failure) throw failure;
      const t = Math.min(n / EXPORT_FPS, Math.max(0, layout.total - 1e-4));
      const frame = computeFrame(layout, t);
      comp.clear();
      // Same stacking as the monitor: outgoing (current) below, incoming above.
      const order = [frame.cur, frame.next && t >= frame.next.start ? frame.next : null].filter((x): x is TimelineItem => Boolean(x));
      // Shader transition (K-5): both sides through one two-texture pass — as the monitor does.
      let shaderTransition = false;
      if (order.length === 2 && frame.fade > 0 && isGlTransition(frame.kind)) {
        const sides = [];
        for (const item of order) {
          const u = t - item.start;
          sides.push({ item, el: await sources.frameOf(item, sampleTime(item, t), signal), fx: fxFrame(item.fx, u, W), passes: glPasses(item.fx, u) });
        }
        shaderTransition = comp.drawGlTransition(frame.kind, frame.fade, frame.settings, [sides[0], sides[1]]);
      }
      if (!shaderTransition) {
        // Without WebGL a shader transition uses its CSS stand-in (slide + motion blur / crossfade + flash).
        const extra = glTransitionFallbackFx(frame.kind, frame.fade, frame.settings);
        for (const item of order) {
          const isCur = item.id === frame.cur?.id;
          const look = transitionStyle(frame.kind, frame.fade, isCur ? 'out' : 'in', frame.settings);
          if (look.opacity <= 0) continue;
          const u = t - item.start;
          const el = await sources.frameOf(item, sampleTime(item, t), signal);
          const fx = withFallbackFx(fxFrame(item.fx, u, W), extra, W, H);
          const passes = glPasses(item.fx, u);
          const mask = look.mask ? { dir: frame.settings.direction, softness: frame.settings.softness, p: frame.fade } : null;
          comp.drawSlot(item, el, look, mask, fx, passes);
        }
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
