import type { ClipId } from '../game/reactions';

/**
 * The voice clips, matched to their ids. The files live in assets/audio clips (the build gives each one its own
 * address). A missing file is only a missing sound: nothing else breaks.
 */
const found = import.meta.glob('../../assets/audio clips/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const FILE: Record<ClipId, string> = {
  // Picked from the voice button
  kill: 'Fahhhh.mp3',
  // Play by themselves for game events
  double: 'Sairam sairam .mp3',
  triple: 'Thaggedhe Le.mp3',
  revenge: 'Sukhibava.mp3',
  centre: 'Party leda pushpa.mp3',
  flash: 'Oh my god flash man .mp3',
  leendi: 'Leendi saar.mp3',
  manchodivi: 'Manchodivi anna nuvvu.mp3',
  sampesthe: 'Sampesthe sampeyandi ra.mp3',
  enjoy: 'Enjoy pandago.mp3',
  chinna: 'Chinna sekalu levu ra.mp3',
  atluntadhi: 'Atluntadhi manathoni.mp3',
  karma: 'Mana karma atla undhi.mp3',
  shewilldie: 'She will die.mp3',
  thanks: 'Thanks andi chala thanks andi.mp3',
};

export function clipUrl(id: string): string | null {
  const name = (FILE as Record<string, string | undefined>)[id];
  if (!name) return null;
  const key = Object.keys(found).find((k) => k.endsWith(`/${name}`));
  return key ? found[key] : null;
}

/**
 * Volume of each clip, as a multiplier, so they all play at the same loudness (about -22 LUFS, a calm speaking level)
 * with no peak above -3 dB. Worked out by measuring each file's loudness (ITU-R BS.1770, the broadcast standard):
 * the recordings ranged from -2.9 LUFS (Fahhhh, painfully loud) to -25.6 LUFS (Manchodivi, quiet). The files
 * themselves are untouched. Measure again and change these if a clip is replaced.
 */
const GAIN: Record<ClipId, number> = {
  kill: 0.11,
  double: 0.2,
  triple: 0.85,
  revenge: 0.38,
  centre: 1.05,
  flash: 0.55,
  leendi: 0.55,
  manchodivi: 1.51,
  sampesthe: 0.36,
  enjoy: 0.8,
  chinna: 0.46,
  atluntadhi: 0.25,
  karma: 0.21,
  shewilldie: 1.23,
  thanks: 0.52,
};

export function clipGain(id: string): number {
  return (GAIN as Record<string, number | undefined>)[id] ?? 1;
}

/**
 * Fade in and fade out of each clip, in milliseconds. Every clip ends with the same clearly audible fade-out (it is
 * shortened for a very short clip, see playClip), because an abrupt end sounds bad. The fade-in is only as long as the
 * quiet start of the recording (more than 26 dB below the voice), so the first word is never dimmed; clips that start on
 * the first syllable get just a few milliseconds, enough to remove the click.
 */
export const FADE_OUT_MS = 300;
const FADE_IN: Record<ClipId, number> = {
  atluntadhi: 95,
  chinna: 30,
  enjoy: 8,
  kill: 105,
  leendi: 120,
  karma: 40,
  manchodivi: 20,
  flash: 45,
  centre: 8,
  double: 120,
  sampesthe: 8,
  shewilldie: 8,
  revenge: 8,
  triple: 20,
  thanks: 30,
};

export function clipFade(id: string): { in: number; out: number } {
  return { in: (FADE_IN as Record<string, number | undefined>)[id] ?? 8, out: FADE_OUT_MS };
}

export const ALL_CLIP_IDS = Object.keys(FILE) as ClipId[];
