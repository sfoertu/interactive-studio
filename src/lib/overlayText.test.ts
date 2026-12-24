import { describe, expect, it } from 'vitest';
import type { Overlay } from '../store/project';
import {
  ANIM_DURATION_MAX,
  ANIM_DURATION_MIN,
  REF_PX,
  SLAM_BOUNCE,
  TEXT_ANIMS,
  isKnownTextAnim,
  layoutOverlayText,
  overlayAnimFrame,
  overlayAnimKinds,
  wrapText,
  type Measure,
} from './overlayText';

/** Monospace stand-in for canvas measureText: every character is half the reference size wide. */
const mono: Measure = (s) => s.length * 0.5 * REF_PX;

const title = (patch: Partial<Overlay> = {}): Overlay => ({
  id: 'o',
  kind: 'title',
  start: 2,
  end: 8,
  text: 'Hello brave new world',
  size: 8,
  color: '#ffffff',
  x: 50,
  y: 50,
  ...patch,
});

describe('wrapText', () => {
  it('wraps greedily and keeps explicit line breaks', () => {
    expect(wrapText(mono, 'aa bb cc', 250)).toEqual(['aa bb', 'cc']);
    expect(wrapText(mono, 'aa\nbb cc', 1000)).toEqual(['aa', 'bb cc']);
    expect(wrapText(mono, '', 100)).toEqual(['']);
  });

  it('never breaks inside a word, even one wider than the line', () => {
    expect(wrapText(mono, 'extraordinarily long', 200)).toEqual(['extraordinarily', 'long']);
  });
});

describe('layoutOverlayText', () => {
  it('breaks lines identically at every output size (monitor and export)', () => {
    const o = title({ text: 'One two three four five six seven eight nine ten' });
    // 8 % of the shorter side: a 480×270 monitor vs the 1920×1080 export.
    const monitor = layoutOverlayText(o, 480, 0.08 * 270, mono);
    const exportL = layoutOverlayText(o, 1920, 0.08 * 1080, mono);
    expect(monitor).toEqual(exportL);
    expect(monitor.lines.length).toBeGreaterThan(1);
  });

  it('gives word offsets and widths in font sizes', () => {
    const l = layoutOverlayText(title({ text: 'ab  cde' }), 10000, 100, mono);
    expect(l.lines).toHaveLength(1);
    expect(l.lines[0].words).toEqual([
      { text: 'ab', x: 0, width: 1 },
      { text: 'cde', x: 2, width: 1.5 },
    ]);
    expect(l.width).toBe(3.5);
    expect(l.wordCount).toBe(2);
  });

  it('leaves room for the subtitle box padding', () => {
    const text = 'aaaa aaaa aaaa';
    // Frame 18 font sizes wide → 16.2 usable; a title fits 14 chars (7), a subtitle loses 1 font size of padding.
    expect(layoutOverlayText(title({ text }), 1800, 100, mono).lines).toHaveLength(1);
    const narrow = layoutOverlayText(title({ text: 'aaaa aaaa aaaa aaaa aaaa aaaa aaaa' }), 1800, 100, mono);
    const sub = layoutOverlayText({ kind: 'subtitle', text: 'aaaa aaaa aaaa aaaa aaaa aaaa aaaa' }, 1800, 100, mono);
    expect(sub.lines.length).toBeGreaterThanOrEqual(narrow.lines.length);
  });
});

describe('overlay animation: forward compatibility', () => {
  const layout = layoutOverlayText(title(), 1920, 86, mono);

  it('is static (null) without an animation, for logos and for kinds this build does not know', () => {
    expect(overlayAnimFrame(title(), 3, layout)).toBeNull();
    expect(overlayAnimFrame(title({ animation: {} }), 3, layout)).toBeNull();
    expect(overlayAnimFrame(title({ kind: 'logo', animation: { in: 'maskReveal' } }), 3, layout)).toBeNull();
    const future = { in: 'futureType', out: 'futureType' } as unknown as Overlay['animation'];
    expect(overlayAnimFrame(title({ animation: future }), 2.1, layout)).toBeNull();
    expect(isKnownTextAnim('futureType')).toBe(false);
    expect(isKnownTextAnim('toString')).toBe(false);
    expect(isKnownTextAnim('maskReveal')).toBe(true);
  });

  it('runs the known half when the other is unknown', () => {
    const anim = { in: 'futureType', out: 'maskReveal' } as unknown as Overlay['animation'];
    expect(overlayAnimKinds(title({ animation: anim }))).toEqual({ in: null, out: 'maskReveal' });
  });

  it('clamps the duration and ignores a non-number', () => {
    const at = (duration: unknown) => {
      const o = title({ animation: { in: 'wordSlam', duration: duration as number } });
      return overlayAnimFrame(o, 2 + 0.15, layout)!.words[0].scale;
    };
    expect(at(0)).toBe(at(ANIM_DURATION_MIN));
    expect(at(99)).toBe(at(ANIM_DURATION_MAX));
    expect(at(Number.NaN)).toBe(at(TEXT_ANIMS.wordSlam.duration));
    expect(at('fast')).toBe(at(TEXT_ANIMS.wordSlam.duration));
  });
});

describe('Mask Reveal', () => {
  const o = title({ text: 'First line\nSecond line', animation: { in: 'maskReveal', out: 'maskReveal' } });
  const layout = layoutOverlayText(o, 1920, 86, mono);
  const rises = (t: number) => overlayAnimFrame(o, t, layout)!.words.map((w) => w.rise);

  it('starts with every line fully below its mask and ends at rest', () => {
    expect(rises(2)).toEqual([1, 1, 1, 1]);
    expect(overlayAnimFrame(o, 2, layout)!.masked).toBe(true);
    const rest = overlayAnimFrame(o, 4, layout)!;
    expect(rest.words.every((w) => w.rise === 0 && w.opacity === 1 && w.scale === 1 && w.blur === 0)).toBe(true);
    expect(rest.masked).toBe(false); // the title shadow is not clipped at rest
  });

  it('moves a line as one piece, the second line 80 ms behind the first', () => {
    const r = rises(2.3);
    expect(r[0]).toBe(r[1]);
    expect(r[2]).toBe(r[3]);
    expect(r[2]).toBeGreaterThan(r[0]);
    expect(rises(2.38)[2]).toBeCloseTo(r[0], 12);
  });

  it('rises monotonically in and sinks back out, reaching the mask at the very end', () => {
    let prev = 2;
    for (let t = 2; t <= 2.7; t += 0.01) {
      const r = rises(t)[0];
      expect(r).toBeLessThanOrEqual(prev + 1e-12);
      prev = r;
    }
    expect(rises(8 - 1e-9)[2]).toBeCloseTo(1, 6);
    expect(rises(7)[0]).toBe(0);
  });
});

describe('Word Slam', () => {
  const o = title({ text: 'Hit them hard', animation: { in: 'wordSlam', out: 'wordSlam' } });
  const layout = layoutOverlayText(o, 1920, 86, mono);
  const frame = (t: number) => overlayAnimFrame(o, t, layout)!;

  it('keeps words hidden until their turn, 90 ms apart', () => {
    const f = frame(2.05);
    expect(f.words[0].opacity).toBeGreaterThan(0);
    expect(f.words[1]).toMatchObject({ opacity: 0, scale: 1.6 });
    expect(frame(2.09 + 0.05).words[1].scale).toBeCloseTo(f.words[0].scale, 12);
  });

  it('punches in from 1.6× with blur, recoils just under 1× (spring ≤ 0.3) and settles exactly', () => {
    expect(SLAM_BOUNCE).toBeLessThanOrEqual(0.3);
    expect(frame(2).words[0]).toMatchObject({ scale: 1.6 });
    let min = Infinity;
    for (let t = 2; t <= 2.5; t += 0.005) min = Math.min(min, frame(t).words[0].scale);
    expect(min).toBeLessThan(1);
    expect(min).toBeGreaterThan(0.85);
    expect(frame(2.5).words[0]).toEqual({ opacity: 1, scale: 1, blur: 0, rise: 0 });
    expect(frame(2.02).words[0].blur).toBeGreaterThan(frame(2.2).words[0].blur);
  });

  it('exits by fading, growing and blurring, gone at the end', () => {
    const end = frame(8 - 1e-9).words.at(-1)!;
    expect(end.opacity).toBeCloseTo(0, 6);
    expect(end.scale).toBeCloseTo(1.25, 6);
    expect(frame(6).words.every((w) => w.opacity === 1 && w.scale === 1)).toBe(true);
  });
});

describe('timing and determinism', () => {
  it('compresses entrance and exit together on a short overlay so they never overlap', () => {
    const o = title({ start: 0, end: 0.6, text: 'a b c d e f', animation: { in: 'wordSlam', out: 'wordSlam', duration: 1.5 } });
    const layout = layoutOverlayText(o, 1920, 86, mono);
    // 90 % of 0.6 s shared: each half ends by 0.27 s; the middle is at rest.
    expect(overlayAnimFrame(o, 0.3, layout)!.words.every((w) => w.opacity === 1 && w.scale === 1)).toBe(true);
    expect(overlayAnimFrame(o, 0.29, layout)!.words.at(-1)!.opacity).toBeGreaterThan(0.99);
  });

  it('is a pure function of time: any visiting order gives the same frame', () => {
    const o = title({ animation: { in: 'wordSlam', out: 'maskReveal' } });
    const layout = layoutOverlayText(o, 1920, 86, mono);
    const ts = Array.from({ length: 80 }, (_, i) => 2 + i * 0.075);
    const forward = ts.map((t) => overlayAnimFrame(o, t, layout));
    const backward = [...ts].reverse().map((t) => overlayAnimFrame(o, t, layout)).reverse();
    expect(backward).toEqual(forward);
  });

  it('fades the subtitle box with the first unit in and the last unit out', () => {
    const o = title({ kind: 'subtitle', animation: { in: 'maskReveal', out: 'maskReveal' } });
    const layout = layoutOverlayText(o, 1920, 54, mono);
    expect(overlayAnimFrame(o, 2, layout)!.box).toBe(0);
    expect(overlayAnimFrame(o, 5, layout)!.box).toBe(1);
    expect(overlayAnimFrame(o, 8 - 1e-9, layout)!.box).toBeCloseTo(0, 6);
  });
});
