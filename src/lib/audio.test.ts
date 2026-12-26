import { describe, expect, it } from 'vitest';
import type { AudioClip } from '../store/project';
import {
  audioCrossfades,
  audioGainAt,
  audioSplitCheck,
  audioVoicesAt,
  clampFade,
  clampGain,
  compactLanes,
  fadeCurve,
  fadeEnvelope,
  fitsLane,
  gainFromY,
  laneNeighbours,
  moveAudio,
  powerIn,
  powerOut,
  routeLane,
  trimAudio,
  yFromGain,
} from './audio';

const clip = (id: string, start: number, length: number, extra: Partial<AudioClip> = {}): AudioClip => ({
  id,
  clipId: `src-${id}`,
  start,
  inPoint: 0,
  outPoint: length,
  lane: 0,
  volume: 1,
  muted: false,
  fadeIn: 0,
  fadeOut: 0,
  ...extra,
});

describe('gain', () => {
  it('clamps volume to 0–200 % and repairs non-numbers', () => {
    expect(clampGain(1.5)).toBe(1.5);
    expect(clampGain(3)).toBe(2);
    expect(clampGain(-0.5)).toBe(0);
    expect(clampGain(Number.NaN)).toBe(1);
    expect(clampGain(Infinity)).toBe(1);
  });

  it('the gain of a clip follows its volume above 100 %', () => {
    const a = clip('a', 0, 10, { volume: 1.8 });
    expect(audioGainAt(a, 5, [a])).toBeCloseTo(1.8);
    expect(audioGainAt({ ...a, volume: 5 }, 5, [a])).toBe(2);
    expect(audioGainAt({ ...a, muted: true }, 5, [a])).toBe(0);
  });

  it('is silent outside the clip', () => {
    const a = clip('a', 2, 3);
    expect(audioGainAt(a, 1.9, [a])).toBe(0);
    expect(audioGainAt(a, 5.1, [a])).toBe(0);
  });
});

describe('fade curves', () => {
  it('fadeCurve is a smooth 0 → 1 S-curve with no step or slope at its ends', () => {
    expect(fadeCurve(0)).toBe(0);
    expect(fadeCurve(1)).toBe(1);
    expect(fadeCurve(0.5)).toBeCloseTo(0.5);
    expect(fadeCurve(-1)).toBe(0);
    expect(fadeCurve(2)).toBe(1);
    // Flat at both ends (no click): the first and last 1 % move the level by well under 1 %.
    expect(fadeCurve(0.01)).toBeLessThan(0.001);
    expect(1 - fadeCurve(0.99)).toBeLessThan(0.001);
    // Monotonic.
    for (let p = 0; p < 1; p += 0.05) expect(fadeCurve(p + 0.05)).toBeGreaterThanOrEqual(fadeCurve(p));
  });

  it('fadeEnvelope ramps up over Fade In and down over Fade Out', () => {
    expect(fadeEnvelope(2, 4, 10, 0)).toBe(0);
    expect(fadeEnvelope(2, 4, 10, 1)).toBeCloseTo(0.5);
    expect(fadeEnvelope(2, 4, 10, 5)).toBe(1);
    expect(fadeEnvelope(2, 4, 10, 8)).toBeCloseTo(0.5);
    expect(fadeEnvelope(2, 4, 10, 10)).toBe(0);
    expect(fadeEnvelope(0, 0, 10, 3)).toBe(1);
  });

  it('fades multiply with the volume', () => {
    const a = clip('a', 10, 10, { volume: 2, fadeIn: 2 });
    expect(audioGainAt(a, 11, [a])).toBeCloseTo(1);
    expect(audioGainAt(a, 15, [a])).toBeCloseTo(2);
  });

  it('a fade never exceeds what fits beside the other fade', () => {
    expect(clampFade(8, 10, 4)).toBe(6);
    expect(clampFade(-1, 10, 0)).toBe(0);
    expect(clampFade(Number.NaN, 10, 0)).toBe(0);
  });
});

describe('simultaneous playback', () => {
  it('clips on different lanes play together at full gain', () => {
    const music = clip('music', 0, 20, { lane: 0, volume: 0.5 });
    const voice = clip('voice', 4, 6, { lane: 1 });
    const voices = audioVoicesAt([music, voice], 5);
    expect(voices.map((v) => v.id)).toEqual(['music', 'voice']);
    expect(voices[0]).toMatchObject({ source: 5, gain: 0.5 });
    expect(voices[1].source).toBeCloseTo(1);
    expect(voices[1].gain).toBe(1);
    // Before the voice starts and after it ends only the music sounds.
    expect(audioVoicesAt([music, voice], 3).map((v) => v.id)).toEqual(['music']);
    expect(audioVoicesAt([music, voice], 10).map((v) => v.id)).toEqual(['music']);
    expect(audioVoicesAt([music, voice], 20)).toEqual([]);
  });

  it('the source time follows the trim', () => {
    const a = clip('a', 3, 4, { inPoint: 10, outPoint: 14 });
    expect(audioVoicesAt([a], 5)[0].source).toBe(12);
  });

  it('two clips overlapping on one lane crossfade with equal power', () => {
    const a = clip('a', 0, 10);
    const b = clip('b', 8, 10);
    const list = [a, b];
    expect(laneNeighbours(list, b).prev?.id).toBe('a');
    expect(laneNeighbours(list, a).next?.id).toBe('b');
    expect(audioCrossfades(list)).toEqual([{ fromId: 'a', toId: 'b', lane: 0, start: 8, end: 10 }]);
    for (const t of [8, 8.5, 9, 9.5, 9.99]) {
      const ga = audioGainAt(a, t, list);
      const gb = audioGainAt(b, t, list);
      // Constant power: the sum of squares stays 1 across the overlap.
      expect(ga * ga + gb * gb).toBeCloseTo(1, 5);
    }
    expect(audioGainAt(a, 9, list)).toBeCloseTo(Math.SQRT1_2);
    expect(audioGainAt(b, 7.9, list)).toBe(0);
    expect(audioGainAt(b, 12, list)).toBe(1);
  });

  it('clips on different lanes never crossfade', () => {
    const a = clip('a', 0, 10);
    const b = clip('b', 8, 10, { lane: 1 });
    expect(audioCrossfades([a, b])).toEqual([]);
    expect(audioGainAt(a, 9, [a, b])).toBe(1);
    expect(audioGainAt(b, 9, [a, b])).toBe(1);
  });

  it('powerIn / powerOut are sin / cos ramps', () => {
    expect(powerIn(0)).toBe(0);
    expect(powerIn(1)).toBeCloseTo(1);
    expect(powerOut(0)).toBe(1);
    expect(powerOut(1)).toBeCloseTo(0);
  });
});

describe('lane routing', () => {
  it('a partial overlap may share a lane (it becomes a crossfade)', () => {
    const a = clip('a', 0, 10);
    expect(fitsLane([a], clip('b', 8, 5), 0)).toBe(true);
    expect(routeLane([a], clip('b', 8, 5), 0)).toBe(0);
  });

  it('a clip inside another, or holding one, goes to the next lane', () => {
    const music = clip('music', 0, 30);
    expect(fitsLane([music], clip('sfx', 5, 2), 0)).toBe(false);
    expect(routeLane([music], clip('sfx', 5, 2), 0)).toBe(1);
    expect(routeLane([clip('sfx', 5, 2)], clip('music', 0, 30), 0)).toBe(1);
  });

  it('never three at once on a lane', () => {
    const a = clip('a', 0, 10);
    const b = clip('b', 8, 10);
    // c overlaps both a and b where they already overlap.
    expect(fitsLane([a, b], clip('c', 9, 15), 0)).toBe(false);
    // d overlaps only b's tail: fine.
    expect(fitsLane([a, b], clip('d', 17, 5), 0)).toBe(true);
    // e bridges a gap between two clips that do not overlap each other: fine.
    const p = clip('p', 0, 5);
    const q = clip('q', 8, 5);
    expect(fitsLane([p, q], clip('e', 4, 5), 0)).toBe(true);
  });

  it('starts from the wanted lane and only goes down', () => {
    const lane1 = clip('x', 0, 10, { lane: 1 });
    expect(routeLane([lane1], clip('y', 2, 2), 1)).toBe(2);
    expect(routeLane([lane1], clip('y', 2, 2), 0)).toBe(0);
  });

  it('compactLanes closes empty lanes and keeps the order', () => {
    const list = [clip('a', 0, 1, { lane: 0 }), clip('b', 0, 1, { lane: 3 }), clip('c', 0, 1, { lane: 5 })];
    expect(compactLanes(list).map((a) => a.lane)).toEqual([0, 1, 2]);
    const tidy = [clip('a', 0, 1), clip('b', 0, 1, { lane: 1 })];
    expect(compactLanes(tidy)).toBe(tidy);
  });
});

describe('drag maths', () => {
  it('moving lands on frames and never before 0', () => {
    expect(moveAudio({ start: 2 }, 1.01)).toBeCloseTo(3);
    expect(moveAudio({ start: 2 }, -5)).toBe(0);
    expect(moveAudio({ start: 0 }, 0.5) * 30).toBeCloseTo(15);
  });

  it('trimming Out stays within In + 0.2 s … the source', () => {
    const a = clip('a', 4, 10);
    expect(trimAudio(a, 'out', -3, 12)).toEqual({ start: 4, inPoint: 0, outPoint: 7 });
    expect(trimAudio(a, 'out', 5, 12).outPoint).toBe(12);
    expect(trimAudio(a, 'out', -20, 12).outPoint).toBeCloseTo(0.2);
  });

  it('trimming In moves the start with it, so the Out end stays put', () => {
    const a = clip('a', 4, 10, { inPoint: 2, outPoint: 10 });
    const r = trimAudio(a, 'in', 1, 12);
    expect(r).toEqual({ start: 5, inPoint: 3, outPoint: 10 });
    // Extending: never before source 0 …
    expect(trimAudio(a, 'in', -5, 12)).toEqual({ start: 2, inPoint: 0, outPoint: 10 });
    // … nor before project time 0.
    const early = clip('b', 1, 8, { inPoint: 3, outPoint: 11 });
    expect(trimAudio(early, 'in', -5, 12)).toEqual({ start: 0, inPoint: 2, outPoint: 11 });
    // Shortening: at least 0.2 s are kept.
    const short = trimAudio(a, 'in', 20, 12);
    expect(short.outPoint - short.inPoint).toBeCloseTo(0.2);
    expect(short.start + (short.outPoint - short.inPoint)).toBeCloseTo(12);
  });

  it('trim values land on whole frames', () => {
    const r = trimAudio(clip('a', 0, 10), 'out', -0.512, 10);
    expect(Math.abs(r.outPoint * 30 - Math.round(r.outPoint * 30))).toBeLessThan(1e-9);
  });

  it('the volume line maps height to 0–200 % and snaps to 100 %', () => {
    expect(gainFromY(0, 40)).toBe(2);
    expect(gainFromY(40, 40)).toBe(0);
    expect(gainFromY(20, 40)).toBe(1);
    expect(gainFromY(19.6, 40)).toBe(1); // 102 % snaps to 100 %
    expect(gainFromY(10, 40)).toBe(1.5);
    expect(gainFromY(-30, 40)).toBe(2);
    expect(gainFromY(90, 40)).toBe(0);
    expect(yFromGain(1, 40)).toBe(20);
    expect(yFromGain(2, 40)).toBe(0);
    expect(yFromGain(7, 40)).toBe(0);
  });

  it('a split needs both parts at least 0.2 s long', () => {
    const a = clip('a', 2, 4);
    expect(audioSplitCheck(a, 4).ok).toBe(true);
    expect(audioSplitCheck(a, 2.1).ok).toBe(false);
    expect(audioSplitCheck(a, 5.9).ok).toBe(false);
    expect(audioSplitCheck(null, 3).ok).toBe(false);
  });
});

describe('solo and listening alone', () => {
  it('liveSolo keeps only soloed clips that still exist; soloGain silences everything else', async () => {
    const { liveSolo, soloGain } = await import('./audio');
    const list = [{ id: 'a' }, { id: 'b' }];
    expect([...liveSolo(['b', 'gone'], list)]).toEqual(['b']);
    const none = liveSolo(['gone'], list);
    expect(soloGain(none, 'a')).toBe(1);
    expect(soloGain(none, null)).toBe(1);
    const b = liveSolo(['b'], list);
    expect(soloGain(b, 'b')).toBe(1);
    expect(soloGain(b, 'a')).toBe(0);
    expect(soloGain(b, null)).toBe(0);
  });

  it('auditionFrame plays In … Out with volume (clamped) and S-curve fades, ignoring mute', async () => {
    const { auditionFrame, fadeCurve } = await import('./audio');
    const s = { inPoint: 2, outPoint: 6, volume: 1.5, fadeIn: 1, fadeOut: 1 };
    expect(auditionFrame(s, 4).gain).toBeCloseTo(1.5);
    expect(auditionFrame(s, 2.5).gain).toBeCloseTo(1.5 * fadeCurve(0.5));
    expect(auditionFrame(s, 5.75).gain).toBeCloseTo(1.5 * fadeCurve(0.25));
    expect(auditionFrame(s, 1).gain).toBe(0);
    expect(auditionFrame(s, 6).done).toBe(true);
    expect(auditionFrame(s, 4).progress).toBeCloseTo(0.5);
    expect(auditionFrame({ ...s, volume: 9 }, 4).gain).toBe(2);
    // Speed: fades are in played seconds (2× → the 1 s fade covers 2 s of source).
    expect(auditionFrame({ ...s, speed: 2, fadeIn: 1, fadeOut: 0 }, 3).gain).toBeCloseTo(1.5 * fadeCurve(0.5));
  });

  it('detachedCopies lists a copy’s detached clips in time order', async () => {
    const { detachedCopies } = await import('./audio');
    const mk = (id: string, start: number, detachedFrom?: string) => ({ id, clipId: 'c', start, inPoint: 0, outPoint: 1, lane: 0, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, detachedFrom });
    expect(detachedCopies([mk('b', 5, 'i'), mk('x', 0), mk('a', 1, 'i')], 'i').map((a) => a.id)).toEqual(['a', 'b']);
  });
});
