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
  /** Id of the kill in progress. */
  killId: number | null;
  /** Id of the newest reaction badge (a new one pops). */
  badgeId: number | null;
  /** Id of the newest attack in flight. */
  flightId: number | null;
}

/**
 * Turns what happens in the game into sounds. It only listens: it never changes the game.
 * Each sound is tied to one change in the state, so nothing plays twice.
 */
export function useGameSounds({ state, mode, mySeat, animIndex, killId, badgeId, flightId }: Inputs): void {
  const seen = useRef<{ throwId: number | null; log: number; seat: number | null; over: boolean; finished: number; badges: number | null; flights: number | null; kill: number | null } | null>(null);

  // Game events: throws, no-move, centre, turn, win.
  useEffect(() => {
    if (!state) return;
    const finished = state.coins.filter((c) => c.state === 'FINISHED').length;
    const prev = seen.current;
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
      play('seeds');
      if (throwKind(state.lastThrow.value) === 'power') play('power', 0.55);
    }
    for (const entry of state.log.slice(prev.log)) {
      if (/no move|no legal move/.test(entry.text)) play('nomove', 0.9);
    }
    if (next.finished > prev.finished) play('centre');
    const myTurn = mode === 'online' ? state.currentSeat === mySeat : state.config.seats[state.currentSeat]?.kind === 'human';
    if (next.seat !== prev.seat && myTurn && !next.over && state.phase !== 'GAME_OVER') play('turn', 0.25);
    if (next.over && !prev.over) play('win', 0.4);
  }, [state, mode, mySeat]);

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
      play('kill');
      seen.current.kill = killId;
    }
  }, [killId]);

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
