/**
 * Reactions a player can send in a game: funny emoji, a number they need, and attacks that fly at
 * another player's name (a bomb, a gift, a snowball). They are not saved: each one shows for a few
 * seconds, then goes.
 */
export const EMOJI_REACTIONS = ['👍', '😂', '😮', '😡', '👏', '🎉'] as const;

export const ATTACKS = [
  { kind: 'bomb', icon: '💣', label: 'Bomb' },
  { kind: 'gift', icon: '🎁', label: 'Gift' },
  { kind: 'snowball', icon: '❄️', label: 'Snowball' },
  { kind: 'banana', icon: '🍌', label: 'Banana peel' },
  { kind: 'pie', icon: '🥧', label: 'Pie' },
  { kind: 'confetti', icon: '🎊', label: 'Confetti' },
] as const;

/** Quick phrases: one tap says it. Short, friendly and the same for everyone (no typing, nothing to moderate). */
export const PHRASES = ['Nice one!', 'Oh no!', 'Hurry up!', 'Well played!', 'So close!', 'Lucky!', 'Ouch!', 'My turn!'] as const;

/**
 * The voice clips that come with the game. Every one of them is a normal voice reaction a player picks from the
 * speaker button: none plays by itself. (The ids kill, double, triple, revenge and centre are historical names of the
 * clips that once played on game events; they are kept so saved favourites and edits stay valid.) The sound files are
 * in assets/audio clips and are matched to these ids in src/audio/clips.ts.
 */
export const VOICE_CLIPS = [
  { id: 'kill', label: 'Fahhhh' },
  { id: 'flash', label: 'Oh my god flash man' },
  { id: 'leendi', label: 'Leendi saar' },
  { id: 'manchodivi', label: 'Manchodivi anna nuvvu' },
  { id: 'sampesthe', label: 'Sampesthe sampeyandi ra' },
  { id: 'enjoy', label: 'Enjoy pandago' },
  { id: 'chinna', label: 'Chinna sekalu levu ra' },
  { id: 'atluntadhi', label: 'Atluntadhi manathoni' },
  { id: 'karma', label: 'Mana karma atla undhi' },
  { id: 'shewilldie', label: 'She will die' },
  { id: 'thanks', label: 'Thanks andi chala thanks andi' },
  { id: 'double', label: 'Sairam sairam' },
  { id: 'triple', label: 'Thaggedhe Le' },
  { id: 'revenge', label: 'Sukhibava' },
  { id: 'centre', label: 'Party leda pushpa' },
] as const;

export type VoiceClipId = (typeof VOICE_CLIPS)[number]['id'];

export type ClipId = VoiceClipId;

export type AttackKind = (typeof ATTACKS)[number]['kind'];

/** The number a player says they need: 1 to 14, the throw values. */
export const NEED_MIN = 1;
export const NEED_MAX = 14;

/** How long a reaction stays on a name (ms). */
export const REACTION_SHOW_MS = 5000;

export type Reaction =
  | { kind: 'emoji'; emoji: string }
  | { kind: 'need'; value: number }
  /** A quick phrase, by its id in the catalog ("p0" is the first built-in one). */
  | { kind: 'phrase'; id: string }
  | { kind: 'attack'; attack: AttackKind; target: number }
  /** A voice clip picked from the voice button, by its id in the catalog. Everyone at the table hears it. */
  | { kind: 'voice'; clip: string };

/** A reaction as every player sees it. `seat` is who sent it. */
export interface ReactionEvent {
  id: number;
  seat: number;
  name: string;
  reaction: Reaction;
}

/** The emojis, phrases and clips a reaction may use right now (the admin can change them). By default, the built-in ones. */
export interface AllowedReactions {
  emoji: readonly string[];
  phrase: readonly string[];
  voice: readonly string[];
}

export const BUILTIN_ALLOWED: AllowedReactions = {
  emoji: EMOJI_REACTIONS,
  phrase: PHRASES.map((_, i) => `p${i}`),
  voice: VOICE_CLIPS.map((c) => c.id),
};

/** Checks a reaction from a player (the server uses this; it never trusts the client). */
export function isReaction(value: unknown, seatCount: number, allowed: AllowedReactions = BUILTIN_ALLOWED): value is Reaction {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  if (r.kind === 'emoji') return typeof r.emoji === 'string' && allowed.emoji.includes(r.emoji);
  if (r.kind === 'need') return Number.isInteger(r.value) && (r.value as number) >= NEED_MIN && (r.value as number) <= NEED_MAX;
  if (r.kind === 'phrase') return typeof r.id === 'string' && allowed.phrase.includes(r.id);
  if (r.kind === 'voice') return typeof r.clip === 'string' && allowed.voice.includes(r.clip);
  if (r.kind === 'attack') {
    const known = ATTACKS.some((a) => a.kind === r.attack);
    return known && Number.isInteger(r.target) && (r.target as number) >= 0 && (r.target as number) < seatCount;
  }
  return false;
}

export function attackIcon(kind: AttackKind): string {
  return ATTACKS.find((a) => a.kind === kind)?.icon ?? '✨';
}
