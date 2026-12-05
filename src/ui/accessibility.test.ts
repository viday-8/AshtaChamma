import { SEAT_COLORS } from '../game/playerConfig';
import { applyAccessibility } from './accessibility';
import { DEFAULT_SETTINGS } from '../persist/store';

describe('Accessibility settings', () => {
  afterEach(() => applyAccessibility({}));

  it('switch the seat colours and the page class together, and back again', () => {
    const normal = [...SEAT_COLORS];
    applyAccessibility({ colorBlind: true, largeText: true });
    expect([...SEAT_COLORS]).not.toEqual(normal);
    expect(new Set(SEAT_COLORS).size).toBe(4);
    expect(document.documentElement.classList.contains('large-text')).toBe(true);
    applyAccessibility({});
    expect([...SEAT_COLORS]).toEqual(normal);
    expect(document.documentElement.classList.contains('large-text')).toBe(false);
  });

  it('start with every aid off, hints on and no move timer', () => {
    expect(DEFAULT_SETTINGS.colorBlind).toBe(false);
    expect(DEFAULT_SETTINGS.largeText).toBe(false);
    expect(DEFAULT_SETTINGS.hints).toBe(true);
    expect(DEFAULT_SETTINGS.moveTimer).toBe(0);
  });
});
