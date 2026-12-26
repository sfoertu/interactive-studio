import { clampGain } from './audio';
import { clamp } from './time';

/**
 * Plays a media element at a gain of 0–2. Up to 100 % the element's own volume is enough; the first time a gain above
 * 100 % is asked for, the element is routed once through a Web Audio GainNode (it stays routed from then on).
 * Without Web Audio the gain is capped at 100 %.
 */
let ctx: AudioContext | null = null;
const nodes = new WeakMap<HTMLMediaElement, GainNode>();
const failed = new WeakSet<HTMLMediaElement>();

function route(el: HTMLMediaElement): GainNode | null {
  if (failed.has(el)) return null;
  try {
    ctx ??= new AudioContext();
    const gain = ctx.createGain();
    ctx.createMediaElementSource(el).connect(gain).connect(ctx.destination);
    nodes.set(el, gain);
    return gain;
  } catch {
    failed.add(el);
    return null;
  }
}

export function setElementGain(el: HTMLMediaElement, gain: number) {
  const g = clampGain(gain);
  const node = nodes.get(el) ?? (g > 1 ? route(el) : null);
  if (!node || !ctx) {
    el.volume = clamp(g, 0, 1);
    return;
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  if (el.volume !== 1) el.volume = 1;
  // A short glide instead of a jump, so per-frame gain updates never click.
  node.gain.setTargetAtTime(g, ctx.currentTime, 0.012);
}
