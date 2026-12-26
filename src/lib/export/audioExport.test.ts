import { describe, expect, it } from 'vitest';
import { applyEnvelope, audioFileName, encodeWav, renderClipChannels, sampleRange, WAV_HEADER_BYTES } from './audioExport';
import { fadeCurve } from '../audio';

const str = (v: DataView, at: number, n: number) => String.fromCharCode(...Array.from({ length: n }, (_, i) => v.getUint8(at + i)));

describe('encodeWav', () => {
  it('writes a 16-bit PCM RIFF header with the right sizes', () => {
    const left = new Float32Array([0, 0.5, -0.5]);
    const right = new Float32Array([1, -1, 0]);
    const buf = encodeWav([left, right], 48000);
    const v = new DataView(buf);
    expect(buf.byteLength).toBe(WAV_HEADER_BYTES + 3 * 2 * 2);
    expect(str(v, 0, 4)).toBe('RIFF');
    expect(v.getUint32(4, true)).toBe(36 + 12);
    expect(str(v, 8, 4)).toBe('WAVE');
    expect(str(v, 12, 4)).toBe('fmt ');
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(28, true)).toBe(48000 * 4);
    expect(v.getUint16(32, true)).toBe(4);
    expect(v.getUint16(34, true)).toBe(16);
    expect(str(v, 36, 4)).toBe('data');
    expect(v.getUint32(40, true)).toBe(12);
  });

  it('interleaves channels and clips samples to −1 … 1', () => {
    const v = new DataView(encodeWav([new Float32Array([0.5, 2]), new Float32Array([-1, -3])], 8000));
    const s = (i: number) => v.getInt16(WAV_HEADER_BYTES + i * 2, true);
    expect([s(0), s(1), s(2), s(3)]).toEqual([Math.round(0.5 * 0x7fff), -0x8000, 0x7fff, -0x8000]);
  });

  it('writes a valid empty mono file', () => {
    const buf = encodeWav([new Float32Array(0)], 44100);
    expect(buf.byteLength).toBe(WAV_HEADER_BYTES);
    expect(new DataView(buf).getUint32(40, true)).toBe(0);
  });
});

describe('sampleRange', () => {
  it('maps In / Out seconds to frames', () => {
    expect(sampleRange(1, 2.5, 1000, 10_000)).toEqual({ start: 1000, end: 2500 });
  });
  it('clamps to the buffer and never runs backwards', () => {
    expect(sampleRange(-1, 99, 100, 500)).toEqual({ start: 0, end: 500 });
    expect(sampleRange(3, 1, 100, 500)).toEqual({ start: 300, end: 300 });
  });
});

describe('applyEnvelope', () => {
  const ones = (n: number) => new Float32Array(n).fill(1);

  it('applies the volume (clamped to 200 %) and mute', () => {
    expect(applyEnvelope([ones(4)], 4, { volume: 1.5, muted: false, fadeIn: 0, fadeOut: 0 })[0][2]).toBeCloseTo(1.5);
    expect(applyEnvelope([ones(4)], 4, { volume: 5, muted: false, fadeIn: 0, fadeOut: 0 })[0][0]).toBeCloseTo(2);
    expect(applyEnvelope([ones(4)], 4, { volume: 1, muted: true, fadeIn: 0, fadeOut: 0 })[0][1]).toBe(0);
  });

  it('shapes the fades with the playback S-curve', () => {
    const sr = 100;
    const [ch] = applyEnvelope([ones(200)], sr, { volume: 1, muted: false, fadeIn: 0.5, fadeOut: 0.5 });
    expect(ch[0]).toBeCloseTo(fadeCurve(0.005 / 0.5), 5);
    expect(ch[25]).toBeCloseTo(fadeCurve(0.255 / 0.5), 5);
    expect(ch[100]).toBeCloseTo(1, 5);
    expect(ch[199]).toBeCloseTo(fadeCurve(0.005 / 0.5), 5);
    expect(ch[0]).toBeLessThan(0.01);
  });

  it('multiplies every channel alike', () => {
    const [l, r] = applyEnvelope([ones(10), ones(10)], 10, { volume: 0.5, muted: false, fadeIn: 0.5, fadeOut: 0 });
    expect(Array.from(l)).toEqual(Array.from(r));
  });
});

describe('renderClipChannels', () => {
  const source = (frames: number, sr: number, channels = 2) => ({
    numberOfChannels: channels,
    sampleRate: sr,
    length: frames,
    getChannelData: (c: number) => Float32Array.from({ length: frames }, (_, i) => (c + 1) * (i / frames)),
  });

  it('slices the trim range and keeps the source untouched', () => {
    const src = source(1000, 100);
    const out = renderClipChannels(src, { inPoint: 2, outPoint: 4, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 });
    expect(out).toHaveLength(2);
    expect(out[0]).toHaveLength(200);
    expect(out[0][0]).toBeCloseTo(0.2);
    expect(out[1][0]).toBeCloseTo(0.4);
    expect(src.getChannelData(0)[200]).toBeCloseTo(0.2);
  });

  it('applies the volume to the slice', () => {
    const out = renderClipChannels(source(100, 10, 1), { inPoint: 5, outPoint: 6, volume: 2, muted: false, fadeIn: 0, fadeOut: 0 });
    expect(out[0][0]).toBeCloseTo(1);
  });
});

describe('audioFileName', () => {
  it('keeps the name and removes characters file systems refuse', () => {
    expect(audioFileName('Theme: main/v2')).toBe('Theme- main-v2.wav');
    expect(audioFileName('  ')).toBe('audio.wav');
  });
});
