import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { makeGame } from '../../game/fixtures';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { DEFAULT_SETTINGS, loadGame, saveGame } from '../../persist/store';
import { GameScreen } from './GameScreen';

function setup(onHome = vi.fn(), onNewGame = vi.fn()) {
  const state = makeGame({ total: 2, humans: 1 });
  const transport = {
    sendMove: vi.fn(),
    subscribeToUpdates: (cb: (u: RoomUpdate) => void) => {
      cb({ state, claimedSeats: [0], waitingFor: [] });
      return () => {};
    },
    subscribeToErrors: () => () => {},
    currentState: () => state,
  } as unknown as GameTransport;
  render(
    <GameScreen transport={transport} mode="local" mySeat={null} settings={{ ...DEFAULT_SETTINGS, animate: false }} onHome={onHome} onNewGame={onNewGame} />,
  );
  return { onHome, onNewGame };
}

const homeIcon = () => document.querySelector('.game-home') as HTMLElement;

describe('Home during a game', () => {
  it('opens the game dialog, not a browser box, and stays in the game when cancelled', () => {
    const confirmSpy = vi.spyOn(window, 'confirm');
    const { onHome } = setup();
    fireEvent.click(homeIcon());
    expect(screen.getByRole('dialog', { name: 'Leave this game?' })).toBeTruthy();
    expect(confirmSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onHome).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    confirmSpy.mockRestore();
  });

  it('goes home, and clears the saved local game, once the player confirms', () => {
    saveGame(makeGame({ total: 2, humans: 1 }));
    const { onHome } = setup();
    fireEvent.click(homeIcon());
    fireEvent.click(screen.getByRole('button', { name: 'Go to home' }));
    expect(onHome).toHaveBeenCalledTimes(1);
    expect(loadGame()).toBeNull();
  });

  it('Escape closes the dialog and keeps the game', () => {
    const { onHome } = setup();
    fireEvent.click(homeIcon());
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onHome).not.toHaveBeenCalled();
  });
});
