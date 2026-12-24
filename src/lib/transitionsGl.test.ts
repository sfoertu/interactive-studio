import { describe, expect, it } from 'vitest';
import { EMPTY_FRAME } from './fx';
import { transitionStyle } from './sequence';
import {
  directionSigns,
  glTransitionFallbackFx,
  glTransitionFallbackStyle,
  glTransitionUniforms,
  isGlTransition,
  streakAmount,
  whipBlurLength,
  whipPos,
  withFallbackFx,
} from './transitionsGl';
import { isKnownTransition, transitionLabel, TRANSITION_LABELS, UNKNOWN_TRANSITION_LABEL, type TransitionKind } from '../store/project';

const S = { direction: 'left' as const, softness: 0.5 };
const range = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

describe('shader transitions: kinds and labels', () => {
  it('are known transitions with English labels; nothing else is a shader transition', () => {
    expect(isKnownTransition('whipPan')).toBe(true);
    expect(isKnownTransition('lightStreaks')).toBe(true);
    expect(TRANSITION_LABELS.whipPan).toBe('Whip Pan');
    expect(TRANSITION_LABELS.lightStreaks).toBe('Light Streaks');
    for (const k of ['crossfade', 'dip', 'slide', 'wipe', 'zoom', 'futureSweep']) expect(isGlTransition(k)).toBe(false);
  });

  it('keeps the K-1 fallback: an unknown kind is labelled "Unavailable transition" and plays as a crossfade', () => {
    expect(transitionLabel('futureSweep')).toBe(UNKNOWN_TRANSITION_LABEL);
    const unknown = 'futureSweep' as TransitionKind;
    for (const p of range(10)) {
      expect(transitionStyle(unknown, p, 'in')).toEqual(transitionStyle('crossfade', p, 'in'));
      expect(transitionStyle(unknown, p, 'out')).toEqual(transitionStyle('crossfade', p, 'out'));
    }
    expect(glTransitionFallbackFx('futureSweep', 0.5, S)).toEqual({ blurX: 0, blurY: 0, flash: 0 });
  });
});

describe('Whip Pan curves (from WhipPan.glsl)', () => {
  it('travels from 0 to 1, symmetric about the middle, never backwards', () => {
    expect(whipPos(0)).toBe(0);
    expect(whipPos(1)).toBe(1);
    expect(whipPos(0.5)).toBeCloseTo(0.5, 12);
    let prev = -1;
    for (const p of range(200)) {
      const v = whipPos(p);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(whipPos(1 - p)).toBeCloseTo(1 - v, 12);
      prev = v;
    }
  });

  it('blurs most at full speed (the middle) and not at all at the ends', () => {
    expect(whipBlurLength(0, 0.4)).toBe(0);
    expect(whipBlurLength(1, 0.4)).toBe(0);
    expect(whipBlurLength(0.5, 0.4)).toBeCloseTo(0.4, 12);
    expect(whipBlurLength(0.25, 0.4)).toBeLessThan(whipBlurLength(0.5, 0.4));
  });

  it('gives the shader its uniforms: direction signs and blur 0.4 at the default setting', () => {
    expect(glTransitionUniforms('whipPan', 0.3, S, 16 / 9)).toEqual({ progress: 0.3, ratio: 16 / 9, direction: [-1, 0], blur: 0.4 });
    expect(glTransitionUniforms('whipPan', 2, { direction: 'up', softness: 1 }, 1)).toMatchObject({ progress: 1, direction: [0, 1], blur: 0.8 });
    expect(directionSigns('downRight')).toEqual([1, -1]);
  });
});

describe('Light Streaks (from LightStreaks.glsl)', () => {
  it('rises to the switch and dies down quickly after it', () => {
    expect(streakAmount(0)).toBe(0);
    expect(streakAmount(0.5)).toBe(1);
    expect(streakAmount(1)).toBe(0);
    expect(streakAmount(0.75)).toBeCloseTo(0.125, 12);
  });

  it('uniforms: intensity 1.5 at the default, vertical for up / down', () => {
    expect(glTransitionUniforms('lightStreaks', 0.5, S, 1.5)).toEqual({
      progress: 0.5,
      ratio: 1.5,
      reach: 0.6,
      threshold: 0.7,
      intensity: 1.5,
      tint: [0.45, 0.7, 1],
      blur: 0.1,
      vertical: 0,
    });
    expect(glTransitionUniforms('lightStreaks', 0.5, { direction: 'down', softness: 0 }, 1)).toMatchObject({ vertical: 1, intensity: 0 });
  });
});

describe('fallback without WebGL', () => {
  it('Whip Pan: both pictures slide together, the incoming from the opposite side, meeting edge to edge', () => {
    expect(transitionStyle('whipPan', 0, 'in', { ...S, quickness: 0.8 })).toEqual({ opacity: 0 });
    const out = glTransitionFallbackStyle('whipPan', 0.25, 'out', S)!;
    const inc = glTransitionFallbackStyle('whipPan', 0.25, 'in', S)!;
    const x = (t?: string) => Number(/translate\(([-\d.]+)%/.exec(t ?? '')![1]);
    expect(x(out.transform)).toBeLessThan(0); // moving left
    expect(x(out.transform) - x(inc.transform)).toBeCloseTo(-100, 2); // incoming right behind it
    expect(glTransitionFallbackStyle('whipPan', 1, 'in', S)!.transform).toBe('translate(0.000%, 0.000%)');
    // Vertical: GL up is CSS up (negative y).
    expect(glTransitionFallbackStyle('whipPan', 0.5, 'out', { direction: 'up', softness: 0.5 })!.transform).toBe('translate(0.000%, -50.000%)');
  });

  it('Whip Pan: motion blur along the motion only, peaking in the middle', () => {
    const mid = glTransitionFallbackFx('whipPan', 0.5, S);
    expect(mid.blurY).toBe(0);
    expect(mid.blurX).toBeCloseTo(0.3 * 0.4, 12);
    expect(glTransitionFallbackFx('whipPan', 0, S).blurX).toBe(0);
    expect(glTransitionFallbackFx('whipPan', 0.5, { direction: 'down', softness: 0.5 })).toMatchObject({ blurX: 0, flash: 0 });
  });

  it('Light Streaks: crossfade around the switch with a flash peaking there', () => {
    expect(glTransitionFallbackStyle('lightStreaks', 0.2, 'out', S)).toEqual({ opacity: 1 });
    expect(glTransitionFallbackStyle('lightStreaks', 0.2, 'in', S)!.opacity).toBe(0);
    expect(glTransitionFallbackStyle('lightStreaks', 0.5, 'in', S)!.opacity).toBeCloseTo(0.5, 12);
    expect(glTransitionFallbackStyle('lightStreaks', 0.8, 'in', S)!.opacity).toBe(1);
    const flashes = range(100).map((p) => glTransitionFallbackFx('lightStreaks', p, S).flash);
    expect(Math.max(...flashes)).toBeCloseTo(0.55, 6);
    expect(flashes[50]).toBeCloseTo(0.55, 6);
    expect(flashes[0]).toBe(0);
    expect(flashes[100]).toBe(0);
    expect(glTransitionFallbackFx('lightStreaks', 0.5, { ...S, softness: 1 }).flash).toBeLessThanOrEqual(1);
  });

  it('adds the blur and flash to a slot\'s own effects', () => {
    expect(withFallbackFx(EMPTY_FRAME, { blurX: 0, blurY: 0, flash: 0 }, 1920, 1080)).toBe(EMPTY_FRAME);
    const f = withFallbackFx({ ...EMPTY_FRAME, blur: { x: 3, y: 0 }, flash: 0.5 }, { blurX: 0.002, blurY: 0, flash: 0.5 }, 2000, 1000);
    expect(f.blur).toEqual({ x: 5, y: 0 });
    expect(f.flash).toBeCloseTo(0.75, 12);
  });

  it('is a pure function of progress (seek in any order, same values)', () => {
    const ps = range(40);
    const a = ps.map((p) => [glTransitionFallbackStyle('whipPan', p, 'in', S), glTransitionFallbackFx('lightStreaks', p, S)]);
    const b = [...ps].reverse().map((p) => [glTransitionFallbackStyle('whipPan', p, 'in', S), glTransitionFallbackFx('lightStreaks', p, S)]).reverse();
    expect(b).toEqual(a);
  });
});
