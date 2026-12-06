import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { ReactionTray } from './Reactions';

function tray() {
  const onSend = vi.fn();
  render(<ReactionTray armed={null} onSend={onSend} onArm={() => {}} />);
  return onSend;
}

afterEach(() => {
  Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
});

describe('The reactions panel', () => {
  it('opens in the page, and closes when you tap outside it', () => {
    tray();
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    const panel = screen.getByRole('group', { name: 'Reactions' });
    expect(panel.closest('.reaction-scrim')).not.toBeNull();
    expect(document.body.contains(panel)).toBe(true);
    // Tapping inside the panel keeps it open
    fireEvent.click(panel);
    expect(screen.queryByRole('group', { name: 'Reactions' })).not.toBeNull();
    // Tapping the dark area around it closes it
    fireEvent.click(panel.closest('.reaction-scrim')!);
    expect(screen.queryByRole('group', { name: 'Reactions' })).toBeNull();
  });

  it('opens inside the fullscreen element when the game is fullscreen, so it can be seen', () => {
    const fullscreen = document.createElement('main');
    document.body.appendChild(fullscreen);
    Object.defineProperty(document, 'fullscreenElement', { value: fullscreen, configurable: true });
    tray();
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    expect(fullscreen.contains(screen.getByRole('group', { name: 'Reactions' }))).toBe(true);
    fullscreen.remove();
  });

  it('sends the reaction that was tapped and closes', () => {
    const onSend = tray();
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hurry up!' }));
    expect(onSend).toHaveBeenCalledWith({ kind: 'phrase', index: 2 });
    expect(screen.queryByRole('group', { name: 'Reactions' })).toBeNull();
  });
});
