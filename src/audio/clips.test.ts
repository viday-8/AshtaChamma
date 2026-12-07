import { ALL_CLIP_IDS, clipFade, clipGain, clipUrl } from './clips';

describe('Voice clip levels', () => {
  it('every clip has a file and a level', () => {
    for (const id of ALL_CLIP_IDS) {
      expect(clipUrl(id), id).not.toBeNull();
      const g = clipGain(id);
      expect(g, id).toBeGreaterThan(0.05);
      expect(g, id).toBeLessThan(2);
    }
  });

  it('the loudest recording is turned right down and the quietest lifted', () => {
    expect(clipGain('kill')).toBeLessThan(0.2); // Fahhhh was nearly full scale
    expect(clipGain('manchodivi')).toBeGreaterThan(1);
  });
});

describe('Voice clip fades', () => {
  it('every clip has a short fade in (never long enough to dim the first word) and a clear fade out', () => {
    for (const id of ALL_CLIP_IDS) {
      const f = clipFade(id);
      expect(f.in, id).toBeGreaterThanOrEqual(5);
      expect(f.in, id).toBeLessThanOrEqual(120);
      expect(f.out, id).toBeGreaterThanOrEqual(250);
    }
  });

  it('clips that start on the first syllable get only a click-removing fade in', () => {
    expect(clipFade('enjoy').in).toBeLessThanOrEqual(10);
    expect(clipFade('revenge').in).toBeLessThanOrEqual(10);
  });
});
