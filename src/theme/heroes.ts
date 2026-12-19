/**
 * The heroes of the Doomsday theme: one stands behind each seat (matched to the seat's colour), and Doom
 * commands every kill. Seats keep their own colours and shapes, so nothing about telling coins apart changes.
 */
export interface Hero {
  id: 'magneto' | 'thor' | 'shangchi' | 'sentry';
  name: string;
  mark: string;
  /** What the hero is known for, shown on the seat card. */
  power: string;
}

/** Seat 1 red, seat 2 blue, seat 3 green, seat 4 gold. */
export const HEROES: readonly Hero[] = [
  { id: 'magneto', name: 'Magneto', mark: '🧲', power: 'Master of magnetism' },
  { id: 'thor', name: 'Thor', mark: '⚡', power: 'God of thunder' },
  { id: 'shangchi', name: 'Shang-Chi', mark: '🐉', power: 'Wielder of the Ten Rings' },
  { id: 'sentry', name: 'Sentry', mark: '☀️', power: 'The golden guardian' },
];

export function heroOf(seat: number): Hero {
  return HEROES[((seat % HEROES.length) + HEROES.length) % HEROES.length];
}

const DECREES = [
  (k: string, v: string) => `Doom commands: ${k} strikes down ${v}.`,
  (_k: string, v: string) => `By Doom's decree, ${v} is sent home.`,
  (k: string, v: string) => `Doom has spoken. ${v} falls to ${k}.`,
  (_k: string, v: string) => `Doom commands it: ${v} kneels.`,
];

/** The line Doom speaks when a coin is killed (a different one each time, the same for every player). */
export function decreeFor(killerSeat: number, victimSeat: number, n: number): string {
  return DECREES[Math.abs(n) % DECREES.length](heroOf(killerSeat).name, heroOf(victimSeat).name);
}
