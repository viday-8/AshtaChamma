import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { makeGame, placeCoin } from '../../game/fixtures';
import type { GameState } from '../../game/types';
import type { GameTransport } from '../../net/transport';
import { DEFAULT_SETTINGS } from '../../persist/store';
import { GameScreen } from './GameScreen';

/**
 * Every coin has been drawn at least once, and the pending numbers are a power number (5) and a
 * normal number (3). A coin that can move with either number must open the number chooser.
 */
function state(): GameState {
  let g = makeGame({ total: 2, humans: 1 });
  // Coins 1 and 2 can each move with a 5 and a 3 (no capture yet, so nothing may pass index 23).
  // Coins 4 to 7 cannot move with these numbers, so they are not clickable.
  const positions = [1, 8, 14, 40, 40, 40, 40];
  for (let i = 0; i < 7; i++) {
    g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: positions[i], everDrawn: true });
  }
  return { ...g, phase: 'AWAIT_MOVE', pending: [5, 3], turnThrows: [5, 3], rolling: false, lastThrow: null };
}

function fakeTransport(s: GameState): GameTransport {
  const update = { state: s, claimedSeats: [0], waitingFor: [] };
  return {
    createRoom: vi.fn(),
    joinRoom: vi.fn(),
    leaveRoom: vi.fn(),
    sendMove: vi.fn(),
    subscribeToUpdates: (cb: (u: typeof update) => void) => {
      cb(update);
      return () => {};
    },
    subscribeToErrors: () => () => {},
    currentState: () => s,
    disconnect: vi.fn(async () => {}),
  } as unknown as GameTransport;
}

describe('Choosing a number for a coin that can move with two numbers', () => {
  it('clicking the coin opens the number chooser, and the chosen number is played', async () => {
    const transport = fakeTransport(state());
    render(
      <GameScreen
        transport={transport}
        mode="local"
        mySeat={null}
        settings={{ ...DEFAULT_SETTINGS, animate: false }}
        onHome={() => {}}
        onNewGame={() => {}}
      />,
    );
    const coin = await screen.findByRole('button', { name: /coin 2, on the track, can move/ }, { timeout: 4000 });
    fireEvent.click(coin);
    const chooser = await screen.findByRole('group', { name: 'Choose a number to move this coin' }, { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: /^3:/ }));
    await waitFor(() => expect(transport.sendMove).toHaveBeenCalled());
    expect(chooser).toBeTruthy();
    expect(transport.sendMove).toHaveBeenCalledWith(expect.objectContaining({ type: 'MOVE', coinId: 's0-c1', value: 3 }), 0);
  });

  it('with a chooser open, tapping another coin moves the chooser to that coin', async () => {
    const transport = fakeTransport(state());
    render(
      <GameScreen
        transport={transport}
        mode="local"
        mySeat={null}
        settings={{ ...DEFAULT_SETTINGS, animate: false }}
        onHome={() => {}}
        onNewGame={() => {}}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /coin 2, on the track, can move/ }, { timeout: 4000 }));
    await screen.findByRole('group', { name: 'Choose a number to move this coin' }, { timeout: 2000 });
    // Coin 3 (pathIndex 14) can also move with both numbers.
    fireEvent.click(screen.getByRole('button', { name: /coin 3, on the track, can move/ }));
    const chooser = await screen.findByRole('group', { name: 'Choose a number to move this coin' });
    expect(chooser.textContent).toBe('53');
    expect(screen.getByRole('button', { name: /^5: Coin 3 moves 5 steps$/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Coin 2 moves/ })).toBeNull();
    expect(transport.sendMove).not.toHaveBeenCalled();
  });
});

describe('A coin tap opens the chooser, even with one legal number', () => {
  it('a coin with only one legal number does not move until that number is chosen', async () => {
    // Only coin 1 is on the board (index 20, before the roaming wall at 23) and only the 3 is queued:
    // a 3 reaches index 23, so it is the one legal number.
    let g = makeGame({ total: 2, humans: 1 });
    g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 20, everDrawn: true });
    const s: GameState = { ...g, phase: 'AWAIT_MOVE', pending: [3], turnThrows: [3], rolling: false, lastThrow: null };
    const transport = fakeTransport(s);
    render(
      <GameScreen transport={transport} mode="local" mySeat={null} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={() => {}} onNewGame={() => {}} />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /coin 1, on the track, can move/ }, { timeout: 4000 }));
    await screen.findByRole('group', { name: 'Choose a number to move this coin' }, { timeout: 2000 });
    expect(transport.sendMove).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^3: Coin 1 moves 3 steps$/ })).toBeTruthy();
  });
});
