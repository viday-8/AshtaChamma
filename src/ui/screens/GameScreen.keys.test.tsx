import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { makeGame, placeCoin } from '../../game/fixtures';
import type { SeedFace } from '../../game/seedEngine';
import type { GameState } from '../../game/types';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { DEFAULT_SETTINGS } from '../../persist/store';
import { GameScreen } from './GameScreen';

/** A throw has just landed: the number pop-up and the seed field both appear for it. */
function withThrow(): GameState {
  let g = makeGame({ total: 2, humans: 1 });
  g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 3, everDrawn: true });
  return {
    ...g,
    phase: 'AWAIT_MOVE',
    pending: [3],
    turnThrows: [3],
    rolling: false,
    lastThrow: { value: 3, faces: Array<SeedFace>(7).fill('dark'), source: 'seeds', seat: 0, id: 19 },
  };
}

describe('Keys in the game screen', () => {
  it('a throw renders without duplicate React keys', () => {
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
    const state = withThrow();
    const transport = {
      sendMove: vi.fn(),
      subscribeToUpdates: (cb: (u: RoomUpdate) => void) => {
        cb({ state, claimedSeats: [0], waitingFor: [] });
        return () => {};
      },
      subscribeToErrors: () => () => {},
      currentState: () => state,
    } as unknown as GameTransport;
    render(<GameScreen transport={transport} mode="local" mySeat={null} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={() => {}} onNewGame={() => {}} />);
    spy.mockRestore();
    expect(errors.filter((e) => e.includes('same key'))).toEqual([]);
  });
});
