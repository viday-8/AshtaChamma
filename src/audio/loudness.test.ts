import { gainFor, loudness, peakDb, PEAK_CEILING_DB, TARGET_LUFS } from './loudness';

const FS = 44100;
/** A 1 kHz tone of the given peak amplitude, `seconds` long. */
function tone(amplitude: number, seconds = 2): Float32Array {
  const x = new Float32Array(Math.floor(FS * seconds));
  for (let i = 0; i < x.length; i++) x[i] = amplitude * Math.sin((2 * Math.PI * 1000 * i) / FS);
  return x;
}

describe('Measuring how loud a clip is', () => {
  it('a louder recording measures higher, by the same number of decibels', () => {
    const loud = loudness(tone(0.5), FS);
    const quiet = loudness(tone(0.05), FS);
    expect(loud - quiet).toBeCloseTo(20, 0);
    // A full-scale-ish 1 kHz tone is about -3 LUFS (the standard's reference point).
    expect(loudness(tone(1), FS)).toBeGreaterThan(-5);
    expect(loudness(tone(1), FS)).toBeLessThan(-1);
  });

  it('silence around the voice does not make a clip look quiet', () => {
    const voice = tone(0.3, 1);
    const padded = new Float32Array(FS * 5);
    padded.set(voice, FS * 2);
    expect(Math.abs(loudness(padded, FS) - loudness(voice, FS))).toBeLessThan(1.5);
  });

  it('a very short clip is still measured', () => {
    expect(Number.isFinite(loudness(tone(0.3, 0.2), FS))).toBe(true);
  });
});

describe('The volume a new clip is given', () => {
  it('turns a loud clip down and a quiet one up, to the same loudness', () => {
    const loudGain = gainFor(tone(0.9), FS);
    const quietGain = gainFor(tone(0.1), FS);
    expect(loudGain).toBeLessThan(1);
    expect(quietGain).toBeGreaterThan(1);
    const loudAfter = loudness(tone(0.9).map((v) => v * loudGain), FS);
    const quietAfter = loudness(tone(0.1).map((v) => v * quietGain), FS);
    expect(loudAfter).toBeCloseTo(TARGET_LUFS, 0);
    expect(quietAfter).toBeCloseTo(TARGET_LUFS, 0);
  });

  it('never lets the peaks go above the ceiling', () => {
    // A very quiet clip with one sharp spike: lifting it to the target would clip the spike.
    const x = tone(0.01);
    x[1000] = 0.9;
    const g = gainFor(x, FS);
    expect(peakDb(x.map((v) => v * g))).toBeLessThanOrEqual(PEAK_CEILING_DB + 0.01);
  });
});
