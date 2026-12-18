import { setColourBlindPalette } from '../game/playerConfig';

/** Applies the colour-blind palette and the large-text switch from Settings to the whole page. */
export function applyAccessibility(settings: { colorBlind?: boolean; largeText?: boolean; palette?: string }): void {
  setColourBlindPalette(settings.colorBlind === true);
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('large-text', settings.largeText === true);
    const palette = settings.palette && settings.palette !== 'violet' ? settings.palette : null;
    if (palette) document.documentElement.dataset.palette = palette;
    else delete document.documentElement.dataset.palette;
    delete document.documentElement.dataset.theme;
    document.documentElement.classList.toggle('colour-blind', settings.colorBlind === true);
  }
}
