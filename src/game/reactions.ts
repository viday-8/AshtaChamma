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
  | { kind: 'attack'; attack: AttackKind; target: number };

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
  if (r.kind === 'attack') {
    const known = ATTACKS.some((a) => a.kind === r.attack);
    return known && Number.isInteger(r.target) && (r.target as number) >= 0 && (r.target as number) < seatCount;
  }
  return false;
}

export function attackIcon(kind: AttackKind): string {
  return ATTACKS.find((a) => a.kind === kind)?.icon ?? '✨';
}
