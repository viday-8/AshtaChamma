import { useEffect, useRef } from 'react';
import type { GameState } from '../game/types';
import { throwKind } from '../game/seedEngine';
import { play } from './sound';

interface Inputs {
  state: GameState | null;
  mode: 'local' | 'online';
  mySeat: number | null;
  /** The coin being walked along the track (a step sounds on each cell). */
  animIndex: number | null;
  /** Id of the kill in progress, set once the killer's coin has arrived on the cell (not while it is still walking). */
  killId: number | null;
  /** Which kind of kill is in progress: a single kill, a double, a triple (or longer) streak, or a revenge kill. */
  killKind?: 'kill' | 'double' | 'triple' | 'revenge';
  /** The newest throw: its id, and how long until the seeds hit the ground (seconds), so the clatter lands with them. */
  throwSound: { id: number; delay: number } | null;
  /** Id of the newest reaction badge (a new one pops). */
  badgeId: number | null;
  /** Id of the newest attack in flight. */
  flightId: number | null;
}

/**
 * Turns what happens in the game into sounds. It only listens: it never changes the game.
 * Each sound is tied to one change in the state, so nothing plays twice.
 */
export function useGameSounds({ state, mode, mySeat, animIndex, killId, killKind, throwSound, badgeId, flightId }: Inputs): void {
  const seen = useRef<{ throwId: number | null; log: number; seat: number | null; over: boolean; finished: number; badges: number | null; flights: number | null; kill: number | null } | null>(null);

  const lastBadges = useRef<GameState['badges']>(undefined);

  // Game events: throws, no-move, centre, turn, win.
  useEffect(() => {
    if (!state) return;
    const finished = state.coins.filter((c) => c.state === 'FINISHED').length;
    const prev = seen.current;
    const prevBadges = lastBadges.current;
    lastBadges.current = state.badges;
    const next = {
      throwId: state.lastThrow?.id ?? null,
      log: state.log.length,
      seat: state.currentSeat,
      over: state.phase === 'GAME_OVER',
      finished,
      badges: prev ? prev.badges : badgeId,
      flights: prev ? prev.flights : flightId,
      kill: prev?.kill ?? killId,
    };
    seen.current = next;
    if (!prev) return; // the first look at a game makes no noise

    if (next.throwId !== null && next.throwId !== prev.throwId && state.lastThrow) {
      if (throwKind(state.lastThrow.value) === 'power') play('power', 0.55);
    }
    for (const entry of state.log.slice(prev.log)) {
      if (/no move|no legal move/.test(entry.text)) play('nomove', 0.9);
    }
    if (next.finished > prev.finished) {
      // The first coin to reach the centre in the whole game gets a bigger fanfare; later ones keep the chime.
      const firstCentre = !(prevBadges ?? []).some((b) => b.id === 'first-centre') && (state.badges ?? []).some((b) => b.id === 'first-centre');
      play(firstCentre ? 'achievement' : 'centre');
    }
    const myTurn = mode === 'online' ? state.currentSeat === mySeat : state.config.seats[state.currentSeat]?.kind === 'human';
    if (next.seat !== prev.seat && myTurn && !next.over && state.phase !== 'GAME_OVER') play('turn', 0.25);
    if (next.over && !prev.over) play('win', 0.4);
  }, [state, mode, mySeat]);

  // The seeds clatter as they hit the ground (the screen shows the result later, once they have settled).
  const lastThrowSound = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    const id = throwSound?.id ?? null;
    if (lastThrowSound.current === undefined) {
      lastThrowSound.current = id; // the first look at a game makes no noise
      return;
    }
    if (id !== null && id !== lastThrowSound.current) play('seeds', throwSound!.delay);
    lastThrowSound.current = id;
  }, [throwSound?.id]);

  // One chalk tap for each cell a coin walks.
  const lastStep = useRef<number | null>(null);
  useEffect(() => {
    if (animIndex === null) {
      lastStep.current = null;
      return;
    }
    if (lastStep.current !== null && lastStep.current !== animIndex) play('step');
    lastStep.current = animIndex;
  }, [animIndex]);

  // A kill.
  useEffect(() => {
    if (killId === null) return;
    if (seen.current && seen.current.kill !== killId) {
      // Game sound effects (made by the game itself): every kill sounds, a streak or a revenge sounds bigger.
      play(killKind === 'revenge' ? 'revenge' : killKind === 'triple' ? 'triplekill' : killKind === 'double' ? 'doublekill' : 'kill');
      seen.current.kill = killId;
    }
  }, [killId, killKind]);

  // Reactions: a pop for each badge, a whoosh and a boom for each attack.
  useEffect(() => {
    const s = seen.current;
    if (!s) return;
    if (badgeId !== null && badgeId !== s.badges) play('pop');
    s.badges = badgeId;
  }, [badgeId]);
  useEffect(() => {
    const s = seen.current;
    if (!s) return;
    if (flightId !== null && flightId !== s.flights) {
      play('whoosh');
      play('boom', 0.55);
    }
    s.flights = flightId;
  }, [flightId]);
}
