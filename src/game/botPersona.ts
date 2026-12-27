/**
 * Bot personalities: only what a bot SAYS (a short bubble at its name). They never change how a bot plays: every bot
 * still chooses among the same legal moves as a person.
 */
export interface Persona {
  id: 'taunter' | 'cool' | 'dramatic';
  /** Lines (English; run through t() when shown) for what the bot just did or what happened to it. */
  kill: string[];
  killed: string[];
  win: string[];
}

const PERSONAS: Persona[] = [
  { id: 'taunter', kill: ['Too easy!', 'Go home, little coin!'], killed: ['Lucky throw!', 'You will pay for that.'], win: ['Bow to the champion!'] },
  { id: 'cool', kill: ['Nothing personal.', 'Noted.'], killed: ['Fair play.', 'Interesting move.'], win: ['Good game, everyone.'] },
  { id: 'dramatic', kill: ['Victory is mine!', 'Behold my power!'], killed: ['Betrayal!', 'My poor coin!'], win: ['The prophecy is fulfilled!'] },
];

/** The same seat always has the same personality. */
export const personaOf = (seat: number): Persona => PERSONAS[Math.abs(seat) % PERSONAS.length];

export type SayKind = 'kill' | 'killed' | 'win';

/** One line for the moment; `pick` is a number from 0 up to 1 (so a test can choose). */
export function lineFor(seat: number, kind: SayKind, pick: number): string {
  const lines = personaOf(seat)[kind];
  return lines[Math.min(lines.length - 1, Math.floor(pick * lines.length))];
}
