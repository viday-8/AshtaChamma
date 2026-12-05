import { setColourBlindPalette } from '../game/playerConfig';

/** Applies the colour-blind palette and the large-text switch from Settings to the whole page. */
export function applyAccessibility(settings: { colorBlind?: boolean; largeText?: boolean; theme?: string }): void {
  setColourBlindPalette(settings.colorBlind === true);
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('large-text', settings.largeText === true);
    const theme = settings.theme && settings.theme !== 'chalkboard' ? settings.theme : null;
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    document.documentElement.classList.toggle('colour-blind', settings.colorBlind === true);
  }
}
