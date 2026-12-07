import { useEffect, useRef } from 'react';
import type { GameState } from '../game/types';
import { throwKind } from '../game/seedEngine';
import { play, playClip, vibrateFor } from './sound';
import type { AutoClipId } from '../game/reactions';
import type { EventAudioMap } from '../net/catalogTypes';

interface Inputs {
  state: GameState | null;
  mode: 'local' | 'online';
  mySeat: number | null;
  /** The coin being walked along the track (a step sounds on each cell). */
  animIndex: number | null;
  /** Id of the kill in progress, set once the killer's coin has arrived on the cell (not while it is still walking). */
  killId: number | null;
  /** Recorded event clip for double, triple, or revenge kills. Ordinary single kills have no clip. */
  killClip?: AutoClipId;
  eventAudio?: EventAudioMap;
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
export function useGameSounds({ state, mode, mySeat, animIndex, killId, killClip, eventAudio = {}, throwSound, badgeId, flightId }: Inputs): void {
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
      // The first coin to reach the centre in the whole game gets its own clip; later ones keep the chime.
      const firstCentre = !(prevBadges ?? []).some((b) => b.id === 'first-centre') && (state.badges ?? []).some((b) => b.id === 'first-centre');
      if (firstCentre) {
        vibrateFor('centre');
        if (eventAudio.centre) playClip(eventAudio.centre);
      } else play('centre');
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
      vibrateFor(killClip === 'revenge' ? 'revenge' : 'kill');
      const event = killClip ?? 'kill';
      const assigned = eventAudio[event];
      if (assigned) playClip(assigned);
      seen.current.kill = killId;
    }
  }, [killId, killClip, eventAudio]);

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
