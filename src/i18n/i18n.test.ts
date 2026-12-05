import { PHRASES, ATTACKS } from '../game/reactions';
import { HI } from './hi';
import { LANGUAGES, getLanguage, setLanguage, t } from './index';
import { TE } from './te';

afterEach(() => setLanguage('en'));

describe('Languages', () => {
  it('show English by default and fill in {holes}', () => {
    expect(t('Throw')).toBe('Throw');
    expect(t('{name} wins!', { name: 'Asha' })).toBe('Asha wins!');
  });

  it('switch to Telugu and Hindi, and fall back to English for text with no translation', () => {
    setLanguage('te');
    expect(getLanguage()).toBe('te');
    expect(t('Throw')).toBe('విసరండి');
    expect(t('{name} wins!', { name: 'Asha' })).toBe('Asha గెలిచారు!');
    setLanguage('hi');
    expect(t('Throw')).toBe('फेंकें');
    expect(t('Some text nobody translated')).toBe('Some text nobody translated');
  });

  it('cover every phrase, attack and award title, in both languages', () => {
    const needed = [...PHRASES, ...ATTACKS.map((a) => a.label), 'Top killer', 'Luckiest thrower', 'Unluckiest', 'kills', 'power throws', 'coins lost'];
    for (const dict of [TE, HI]) for (const key of needed) expect(dict[key], key).toBeTruthy();
  });

  it('keep the same {holes} in every translation as in the English text', () => {
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const dict of [TE, HI]) for (const [en, tr] of Object.entries(dict)) expect(holes(tr), en).toBe(holes(en));
  });

  it('offer English, Telugu and Hindi', () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(['en', 'te', 'hi']);
  });
});
