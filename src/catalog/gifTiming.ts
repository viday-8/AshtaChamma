import type { CatalogItem } from '../net/catalogTypes';

/** A GIF reaction is shown at least this long (ms), even for a very short sound. */
export const GIF_MIN_MS = 2000;
/** The default time a reaction stays on a name (ms) when the length of the sound is not known. */
const DEFAULT_SHOW_MS = 5000;
/** A little extra so the GIF does not vanish before the last word has ended. */
const TAIL_MS = 250;

/** How long a voice clip plays (ms), from its trim points and length; null when that is not known. */
export function clipLengthMs(item: Pick<CatalogItem, 'duration' | 'trimStart' | 'trimEnd'> | undefined): number | null {
  if (!item) return null;
  const end = item.trimEnd ?? item.duration;
  if (end === undefined || !Number.isFinite(end)) return null;
  const ms = (end - (item.trimStart ?? 0)) * 1000;
  return ms > 0 ? Math.round(ms) : null;
}

/** How long a voice reaction stays on the name: a GIF stays for the whole sound (at least 2 s); without a GIF it is unchanged. */
export function voiceShowMs(item: CatalogItem | undefined): number {
  if (!item?.gif) return DEFAULT_SHOW_MS;
  const len = clipLengthMs(item);
  return len === null ? DEFAULT_SHOW_MS : Math.max(GIF_MIN_MS, len + TAIL_MS);
}

export interface GifLoop {
  /** Time one pass through all the frames takes (ms). */
  passMs: number;
  /** How many passes it plays: 0 means for ever. */
  loops: number;
}

/** Reads how long an animated GIF or WebP plays and how often it repeats. null when it is not animated or cannot be read. */
export function gifLoopOf(bytes: Uint8Array): GifLoop | null {
  const text = (at: number, n: number) => String.fromCharCode(...bytes.slice(at, at + n));
  if (text(0, 3) === 'GIF') return gifLoop(bytes);
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') return webpLoop(bytes, text);
  return null;
}

function gifLoop(b: Uint8Array): GifLoop | null {
  let p = 13;
  if (b[10] & 0x80) p += 3 * 2 ** ((b[10] & 7) + 1);
  let passMs = 0;
  let frames = 0;
  let loops = 1; // no loop extension: it plays once
  const skipBlocks = () => { while (p < b.length && b[p] !== 0) p += b[p] + 1; p += 1; };
  while (p < b.length) {
    const tag = b[p];
    if (tag === 0x3b) break;
    if (tag === 0x21) {
      const label = b[p + 1];
      if (label === 0xf9 && b[p + 2] === 4) {
        const cs = b[p + 4] | (b[p + 5] << 8);
        passMs += (cs < 2 ? 10 : cs) * 10; // browsers treat 0 or 1 centisecond as 100 ms
        p += 8;
        continue;
      }
      if (label === 0xff && b[p + 2] === 11 && String.fromCharCode(...b.slice(p + 3, p + 14)) === 'NETSCAPE2.0' && b[p + 14] === 3) {
        loops = b[p + 16] | (b[p + 17] << 8);
      }
      p += 2;
      skipBlocks();
    } else if (tag === 0x2c) {
      frames += 1;
      const flags = b[p + 9];
      p += 10;
      if (flags & 0x80) p += 3 * 2 ** ((flags & 7) + 1);
      p += 1; // LZW minimum code size
      skipBlocks();
    } else {
      return null;
    }
  }
  return frames > 1 && passMs > 0 ? { passMs, loops } : null;
}

function webpLoop(b: Uint8Array, text: (at: number, n: number) => string): GifLoop | null {
  let p = 12;
  let passMs = 0;
  let frames = 0;
  let loops = 0;
  while (p + 8 <= b.length) {
    const kind = text(p, 4);
    const size = b[p + 4] | (b[p + 5] << 8) | (b[p + 6] << 16) | (b[p + 7] << 24);
    const body = p + 8;
    if (kind === 'ANIM') loops = b[body + 4] | (b[body + 5] << 8);
    if (kind === 'ANMF') {
      frames += 1;
      passMs += b[body + 12] | (b[body + 13] << 8) | (b[body + 14] << 16);
    }
    p = body + size + (size & 1);
  }
  return frames > 1 && passMs > 0 ? { passMs, loops } : null;
}
