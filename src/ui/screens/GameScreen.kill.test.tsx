import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { applyAction } from '../../game/gameEngine';
import { routeOfSeat } from '../../game/boardState';
import { makeGame, placeCoin } from '../../game/fixtures';
import type { GameState } from '../../game/types';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { DEFAULT_SETTINGS } from '../../persist/store';
import { killWord } from '../KillFx';
import { GameScreen } from './GameScreen';

/**
 * Player 1's coin 1 is at index 3 and can move 2 onto the bot's coin, which stands on the same
 * board cell (each seat's route is rotated, so the bot's index is looked up by cell). That is a kill.
 */
function killSetup(): GameState {
  let g = makeGame({ total: 2, humans: 1 });
  const targetCell = routeOfSeat(g.config, 0)[5];
  const botIndex = routeOfSeat(g.config, 1).indexOf(targetCell);
  g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 3, everDrawn: true });
  g = placeCoin(g, 's1-c0', { state: 'ON_BOARD', pathIndex: botIndex, everDrawn: true });
  return { ...g, phase: 'AWAIT_MOVE', pending: [2], turnThrows: [2], rolling: false, lastThrow: null };
}

/** A transport that runs the real engine on each move and tells the screen about it. */
function liveTransport(start: GameState) {
  let current = start;
  let push: (u: RoomUpdate) => void = () => {};
  const transport = {
    createRoom: vi.fn(),
    joinRoom: vi.fn(),
    leaveRoom: vi.fn(),
    sendMove: vi.fn((action: Parameters<GameTransport['sendMove']>[0]) => {
      const r = applyAction(current, { ...action, seat: current.currentSeat });
      if (!r.ok) throw new Error(r.error);
      current = r.state;
      push({ state: current, claimedSeats: [0], waitingFor: [] });
    }),
    subscribeToUpdates: (cb: (u: RoomUpdate) => void) => {
      push = cb;
      cb({ state: current, claimedSeats: [0], waitingFor: [] });
      return () => {};
    },
    subscribeToErrors: () => () => {},
    currentState: () => current,
    disconnect: vi.fn(async () => {}),
  };
  return transport as unknown as GameTransport;
}

describe('The kill word', () => {
  it('appears on the cell only after the killer arrives, then is gone once the killed coin is home', async () => {
    const transport = liveTransport(killSetup());
    render(
      <GameScreen transport={transport} mode="local" mySeat={null} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={() => {}} onNewGame={() => {}} />,
    );
    expect(screen.queryByText('Kill')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /coin 1, on the track, can move/ }, { timeout: 4000 }));
    expect(await screen.findByText('Kill', {}, { timeout: 2000 })).toBeTruthy();
    // Kill word over, once it has flown to the killed player's card and the coin has walked home.
    await waitFor(() => expect(screen.queryByText('Kill')).toBeNull(), { timeout: 5000 });
  });

  it('tells the first kill in the Vidhi chat (no pop-up), and the killed bot answers in its own voice', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    const transport = liveTransport(killSetup());
    render(
      <GameScreen transport={transport} mode="local" mySeat={null} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={() => {}} onNewGame={() => {}} />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /coin 1, on the track, can move/ }, { timeout: 4000 }));
    expect(await screen.findByText(/First kill/, {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText('Vidhi')).toBeTruthy();
    expect(await screen.findByText('Fair play.', {}, { timeout: 3000 })).toBeTruthy();
    random.mockRestore();
  });

  it('counts kills in a row by the same player in one turn', () => {
    expect(killWord(1)).toBe('Kill');
    expect(killWord(2)).toBe('Double kill');
    expect(killWord(3)).toBe('Triple kill');
  });
});
