import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { makeGame } from '../../game/fixtures';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { DEFAULT_SETTINGS } from '../../persist/store';
import { GameScreen } from './GameScreen';

function show(seats: 2 | 3) {
  const state = makeGame({ total: seats, humans: seats });
  const sendReaction = vi.fn();
  const transport = {
    sendMove: vi.fn(),
    sendReaction,
    subscribeToUpdates: (cb: (u: RoomUpdate) => void) => {
      cb({ state, claimedSeats: [0], waitingFor: [] });
      return () => {};
    },
    subscribeToErrors: () => () => {},
    subscribeToReactions: () => () => {},
    currentState: () => state,
  } as unknown as GameTransport;
  render(<GameScreen transport={transport} mode="local" mySeat={null} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={() => {}} onNewGame={() => {}} />);
  return sendReaction;
}

describe('Attacks', () => {
  it('in a two-player game go straight to the opponent, with nobody to pick', () => {
    const sendReaction = show(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reactions' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Bomb/ }));
    expect(sendReaction).toHaveBeenCalledTimes(1);
    const [reaction, from] = sendReaction.mock.calls[0];
    expect(reaction).toMatchObject({ kind: 'attack', attack: 'bomb' });
    expect(reaction.target).not.toBe(from);
    expect(screen.queryByText(/Tap a player's name/)).toBeNull();
  });

  it('with three players wait for you to tap who to aim at', () => {
    const sendReaction = show(3);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reactions' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Bomb/ }));
    expect(sendReaction).not.toHaveBeenCalled();
    expect(screen.getByText(/Tap a player's name/)).toBeInTheDocument();
  });
});
