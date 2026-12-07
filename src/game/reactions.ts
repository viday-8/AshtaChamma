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
 * Voice clips. Some play by themselves when something happens in the game (AUTO_CLIPS); the rest are listed in the
 * voice button for a player to pick (VOICE_CLIPS). The sound files are in assets/audio clips and are matched to these
 * ids in src/audio/clips.ts.
 */
export const VOICE_CLIPS = [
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
] as const;

export type VoiceClipId = (typeof VOICE_CLIPS)[number]['id'];

/** Clips that play on their own: a kill, a double kill, a triple kill, a revenge kill, and the first coin to the centre. */
export const AUTO_CLIPS = ['kill', 'double', 'triple', 'revenge', 'centre'] as const;
export type AutoClipId = (typeof AUTO_CLIPS)[number];
export type ClipId = VoiceClipId | AutoClipId;

export type AttackKind = (typeof ATTACKS)[number]['kind'];

/** The number a player says they need: 1 to 14, the throw values. */
export const NEED_MIN = 1;
export const NEED_MAX = 14;

/** How long a reaction stays on a name (ms). */
export const REACTION_SHOW_MS = 5000;

export type Reaction =
  | { kind: 'emoji'; emoji: string }
  | { kind: 'need'; value: number }
  /** A quick phrase, by its place in PHRASES. */
  | { kind: 'phrase'; index: number }
  | { kind: 'attack'; attack: AttackKind; target: number }
  /** A voice clip picked from the voice button, by its id in VOICE_CLIPS. Everyone at the table hears it. */
  | { kind: 'voice'; clip: VoiceClipId };

/** A reaction as every player sees it. `seat` is who sent it. */
export interface ReactionEvent {
  id: number;
  seat: number;
  name: string;
  reaction: Reaction;
}

/** Checks a reaction from a player (the server uses this; it never trusts the client). */
export function isReaction(value: unknown, seatCount: number): value is Reaction {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  if (r.kind === 'emoji') return typeof r.emoji === 'string' && (EMOJI_REACTIONS as readonly string[]).includes(r.emoji);
  if (r.kind === 'need') return Number.isInteger(r.value) && (r.value as number) >= NEED_MIN && (r.value as number) <= NEED_MAX;
  if (r.kind === 'phrase') return Number.isInteger(r.index) && (r.index as number) >= 0 && (r.index as number) < PHRASES.length;
  if (r.kind === 'voice') return VOICE_CLIPS.some((c) => c.id === r.clip);
  if (r.kind === 'attack') {
    const known = ATTACKS.some((a) => a.kind === r.attack);
    return known && Number.isInteger(r.target) && (r.target as number) >= 0 && (r.target as number) < seatCount;
  }
  return false;
}

export function attackIcon(kind: AttackKind): string {
  return ATTACKS.find((a) => a.kind === kind)?.icon ?? '✨';
}
