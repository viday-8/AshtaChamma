import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { makeGame } from '../../game/fixtures';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { DEFAULT_SETTINGS } from '../../persist/store';
import { GameScreen } from './GameScreen';

function show(seats: 2 | 3, mode: 'local' | 'online') {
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
  render(<GameScreen transport={transport} mode={mode} mySeat={mode === 'online' ? 0 : null} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={() => {}} onNewGame={() => {}} />);
  return sendReaction;
}

describe('Attacks (online games)', () => {
  it('in a two-player game go straight to the opponent, with nobody to pick', () => {
    const sendReaction = show(2, 'online');
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    fireEvent.click(screen.getByRole('button', { name: /Bomb/ }));
    expect(sendReaction).toHaveBeenCalledTimes(1);
    const [reaction, from] = sendReaction.mock.calls[0];
    expect(reaction).toMatchObject({ kind: 'attack', attack: 'bomb' });
    expect(reaction.target).not.toBe(from);
    expect(screen.queryByText(/Tap a player's name/)).toBeNull();
  });

  it('with three players wait for you to tap who to aim at', () => {
    const sendReaction = show(3, 'online');
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    fireEvent.click(screen.getByRole('button', { name: /Bomb/ }));
    expect(sendReaction).not.toHaveBeenCalled();
    expect(screen.getByText(/Tap a player's name/)).toBeInTheDocument();
  });
});

describe('Pass and play', () => {
  it('has no React button on any player', () => {
    show(3, 'local');
    expect(screen.queryByRole('button', { name: 'Reactions' })).toBeNull();
    expect(screen.queryByText('React')).toBeNull();
  });

  it('puts Throw on the box of the player whose turn it is, in the row where React would be, and nowhere else', async () => {
    show(3, 'local');
    // The button arrives a moment after the turn begins.
    const throws = await screen.findAllByRole('button', { name: 'Throw' }, { timeout: 3000 });
    expect(throws).toHaveLength(1);
    const card = throws[0].closest('[data-seat-card]');
    expect(card).not.toBeNull();
    expect(card?.getAttribute('data-seat-card')).toBe('0'); // Player 1 starts
    expect(throws[0].closest('.card-action')).not.toBeNull();
  });
});
