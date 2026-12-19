import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GameSettingsSheet } from './GameSettingsSheet';
import { MenuItem } from './MenuItems';
import { ToastHost } from './ToastHost';
import { clearToasts, notify } from './toastBus';
import { closeAllMenus, useExclusiveMenu } from './menuBus';
import { loadSettings } from '../persist/store';

afterEach(() => {
  clearToasts();
  closeAllMenus();
  window.localStorage.clear();
  delete document.documentElement.dataset.palette;
});

function Pair() {
  const [a, setA] = useExclusiveMenu('a');
  const [b, setB] = useExclusiveMenu('b');
  return (
    <>
      <button onClick={() => setA(!a)}>menu A {a ? 'open' : 'closed'}</button>
      <button onClick={() => setB(!b)}>menu B {b ? 'open' : 'closed'}</button>
    </>
  );
}

describe('Only one menu is open at a time', () => {
  it('opening one closes the other', () => {
    render(<Pair />);
    fireEvent.click(screen.getByRole('button', { name: /menu A/ }));
    expect(screen.getByRole('button', { name: 'menu A open' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /menu B/ }));
    expect(screen.getByRole('button', { name: 'menu B open' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'menu A closed' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /menu B/ }));
    expect(screen.getByRole('button', { name: 'menu B closed' })).toBeInTheDocument();
  });
});

describe('Menu entries', () => {
  it('show an icon next to the name', () => {
    render(<MenuItem icon="settings" label="Settings" onClick={() => {}} />);
    const button = screen.getByRole('button', { name: 'Settings' });
    expect(button.querySelector('svg.menu-icon')).not.toBeNull();
  });
});

describe('Messages that tell what happened', () => {
  it('show for a few seconds and can be tapped away', () => {
    render(<ToastHost />);
    act(() => notify('You are signed out.', 'info'));
    expect(screen.getByRole('status')).toHaveTextContent('You are signed out.');
    fireEvent.click(screen.getByRole('status'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keep only the latest few if many arrive', () => {
    render(<ToastHost />);
    act(() => {
      for (let i = 1; i <= 6; i++) notify(`message ${i}`);
    });
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.getByText(/message 6/)).toBeInTheDocument();
  });
});

describe('Settings inside a game', () => {
  it('a change is only a preview until Save, and Save keeps it', () => {
    let last = loadSettings();
    render(<GameSettingsSheet onClose={() => {}} onChanged={(s) => (last = s)} />);
    fireEvent.click(screen.getByRole('button', { name: /Rose/ }));
    fireEvent.click(screen.getByLabelText(/Game sounds/));
    fireEvent.click(screen.getByLabelText(/Vibration/));
    // Previewed on screen, not saved yet.
    expect(document.documentElement.dataset.palette).toBe('rose');
    expect(loadSettings()).toMatchObject({ palette: 'violet', sound: true, vibration: true });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(loadSettings()).toMatchObject({ palette: 'rose', sound: false, vibration: false });
    expect(last.palette).toBe('rose');
  });

  it('Cancel puts the saved look back', () => {
    render(<GameSettingsSheet onClose={() => {}} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Rose/ }));
    expect(document.documentElement.dataset.palette).toBe('rose');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.documentElement.dataset.palette).toBeUndefined();
    expect(loadSettings().palette).toBe('violet');
  });
});
