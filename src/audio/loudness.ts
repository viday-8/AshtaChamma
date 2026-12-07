/**
 * How loud a recording sounds, and how much to turn it up or down so every clip is equally loud. It follows the
 * broadcast standard (ITU-R BS.1770): the sound is filtered the way the ear hears it (K-weighting), and the power is
 * measured in 400 ms blocks, ignoring silence. Used when the admin uploads a clip, so a new clip fits in with the rest.
 */

function biquad(x: Float32Array, b: number[], a: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** The ear-shaped filter: a gentle boost of the high sounds, and a cut of the very low rumble. */
function kWeight(x: Float32Array, fs: number): Float32Array {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelfB = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0];
  const shelfA = [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const highpassA = [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  return biquad(biquad(x, shelfB, shelfA), [1, -2, 1], highpassA);
}

/** Loudness in LUFS (more negative is quieter). Very short clips are measured over the whole clip. */
export function loudness(samples: Float32Array, sampleRate: number): number {
  const y = kWeight(samples, sampleRate);
  const block = Math.floor(0.4 * sampleRate);
  const hop = Math.floor(0.1 * sampleRate);
  const power = (from: number, to: number) => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += y[i] * y[i];
    return sum / Math.max(1, to - from);
  };
  const lufs = (ms: number) => -0.691 + 10 * Math.log10(ms + 1e-12);
  if (y.length < block) return lufs(power(0, y.length));
  const blocks: number[] = [];
  for (let i = 0; i + block <= y.length; i += hop) blocks.push(power(i, i + block));
  const loud = blocks.filter((p) => lufs(p) > -70);
  if (loud.length === 0) return -70;
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  const relative = lufs(mean(loud)) - 10;
  const kept = loud.filter((p) => lufs(p) > relative);
  return lufs(mean(kept.length ? kept : loud));
}

export function peakDb(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  return 20 * Math.log10(peak + 1e-9);
}

/** The target loudness for every clip, and the highest peak allowed after the gain is applied. */
export const TARGET_LUFS = -22;
export const PEAK_CEILING_DB = -3;

/** The multiplier that brings this recording to the target loudness without its peaks going above the ceiling. */
export function gainFor(samples: Float32Array, sampleRate: number): number {
  const db = Math.min(TARGET_LUFS - loudness(samples, sampleRate), PEAK_CEILING_DB - peakDb(samples));
  return Math.min(4, Math.max(0.05, Math.pow(10, db / 20)));
}
