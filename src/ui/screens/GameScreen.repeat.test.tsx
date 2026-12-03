import { act, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { makeGame, placeCoin } from '../../game/fixtures';
import type { SeedFace } from '../../game/seedEngine';
import type { GameState } from '../../game/types';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { DEFAULT_SETTINGS } from '../../persist/store';
import { GameScreen } from './GameScreen';

/** A state after a seed throw of 3, with coin 1 able to move 3 steps. */
function afterThrow(): GameState {
  let g = makeGame({ total: 2, humans: 1 });
  for (let i = 0; i < 7; i++) {
    g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: i === 0 ? 1 : 40, everDrawn: true });
  }
  return {
    ...g,
    phase: 'AWAIT_MOVE',
    pending: [3],
    turnThrows: [3],
    rolling: false,
    lastThrow: { value: 3, faces: Array<SeedFace>(7).fill('dark'), source: 'seeds', seat: 0, id: 7 },
  };
}

describe('An update that repeats the same throw', () => {
  it('does not replay the throw: the board stays playable right away', async () => {
    const base = afterThrow();
    let push: (u: RoomUpdate) => void = () => {};
    const transport = {
      createRoom: vi.fn(),
      joinRoom: vi.fn(),
      leaveRoom: vi.fn(),
      sendMove: vi.fn(),
      subscribeToUpdates: (cb: (u: RoomUpdate) => void) => {
        push = cb;
        cb({ state: base, claimedSeats: [0], waitingFor: [] });
        return () => {};
      },
      subscribeToErrors: () => () => {},
      currentState: () => base,
      disconnect: vi.fn(async () => {}),
    } as unknown as GameTransport;

    render(
      <GameScreen transport={transport} mode="online" mySeat={0} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={() => {}} onNewGame={() => {}} />,
    );
    // The first throw is shown, then the board becomes playable once the seeds settle.
    await screen.findByRole('button', { name: /coin 1, on the track, can move/ }, { timeout: 5000 });

    // A later update (for example after a move elsewhere) carries the same throw as a new object.
    const copy = JSON.parse(JSON.stringify(base)) as GameState;
    act(() => push({ state: { ...copy, version: copy.version + 1 }, claimedSeats: [0], waitingFor: [] }));
    await waitFor(() => expect(screen.getByRole('button', { name: /coin 1, on the track, can move/ })).toBeTruthy());
  });
});
