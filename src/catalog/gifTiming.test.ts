import { GIF_MIN_MS, clipLengthMs, gifLoopOf, voiceShowMs } from './gifTiming';
import type { CatalogItem } from '../net/catalogTypes';

const item = (patch: Partial<CatalogItem>): CatalogItem => ({ id: 'c_1', kind: 'voice', text: 'x', builtin: false, enabled: true, ...patch });

describe('GIF reaction time', () => {
  it('lasts as long as the sound, and never less than 2 seconds', () => {
    expect(voiceShowMs(item({ gif: '/g', duration: 6, trimStart: 1, trimEnd: 4 }))).toBe(3250);
    expect(voiceShowMs(item({ gif: '/g', duration: 0.8 }))).toBe(GIF_MIN_MS);
    expect(voiceShowMs(item({ gif: '/g' }))).toBe(5000);
    expect(voiceShowMs(item({ duration: 12 }))).toBe(5000); // no GIF: unchanged
  });
  it('reads the playing length of a clip', () => {
    expect(clipLengthMs(item({ duration: 3 }))).toBe(3000);
    expect(clipLengthMs(item({}))).toBeNull();
  });
});

describe('GIF loop', () => {
  // GIF89a, 1x1, no colour table; two frames of 20 cs each; NETSCAPE loop count given.
  const gif = (loops: number | null) => {
    const head = [...'GIF89a'].map((c) => c.charCodeAt(0)).concat([1, 0, 1, 0, 0, 0, 0]);
    const net = loops === null ? [] : [0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, loops & 255, loops >> 8, 0];
    const frame = [0x21, 0xf9, 4, 0, 20, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0x44, 0];
    return new Uint8Array([...head, ...net, ...frame, ...frame, 0x3b]);
  };
  it('finds a GIF that plays once or a few times, and one that never stops', () => {
    expect(gifLoopOf(gif(null))).toEqual({ passMs: 400, loops: 1 });
    expect(gifLoopOf(gif(3))).toEqual({ passMs: 400, loops: 3 });
    expect(gifLoopOf(gif(0))).toEqual({ passMs: 400, loops: 0 });
  });
  it('ignores something that is not an animation', () => {
    expect(gifLoopOf(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
