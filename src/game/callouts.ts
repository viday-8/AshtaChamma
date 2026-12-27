/**
 * Kill callouts at the player's name: "First blood" for the first kill of the game and "Rampage" for four in a row. A streak is kills by the same player with
 * nobody else killing in between. Works only from the game log lines, so it never changes the game.
 */
export interface CalloutState {
  seat: number | null;
  streak: number;
  kills: number;
}
export const START_CALLOUTS: CalloutState = { seat: null, streak: 0, kills: 0 };

export interface Callout {
  seat: number;
  /** English title (run through t() when shown). */
  title: string;
  /** Who was killed. */
  victim: string;
  streak: number;
}

const KILL = /^(.+) killed (.+)'s coin \d+\. It goes home\.$/;

/** "Double kill" and "Triple kill" already have their own word on the board cell (KillFx), so they are not repeated here. */
const titleFor = (streak: number, first: boolean): string | null => (streak >= 4 ? 'Rampage!' : first ? 'First blood!' : null);

/** Reads new log lines: returns the callouts they earned and the state to carry on from. */
export function calloutsFor(state: CalloutState, lines: { text: string; seat: number | null }[]): { callouts: Callout[]; state: CalloutState } {
  let cur = state;
  const callouts: Callout[] = [];
  for (const line of lines) {
    const m = KILL.exec(line.text);
    if (!m || line.seat === null) continue;
    const streak = cur.seat === line.seat ? cur.streak + 1 : 1;
    const title = titleFor(streak, cur.kills === 0);
    cur = { seat: line.seat, streak, kills: cur.kills + 1 };
    if (title) callouts.push({ seat: line.seat, title, victim: m[2], streak });
  }
  return { callouts, state: cur };
}
