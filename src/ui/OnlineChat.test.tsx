import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { OnlineChat } from './OnlineChat';
import { CHAT_SHOW_MS } from '../net/chat';
import type { GameTransport } from '../net/transport';

function fakeTransport() {
  let listener: ((e: { seat: number; name: string; text: string }) => void) | null = null;
  const sendChat = vi.fn();
  const transport = {
    sendChat,
    subscribeToChat: (cb: (e: { seat: number; name: string; text: string }) => void) => {
      listener = cb;
      return () => {
        listener = null;
      };
    },
  } as unknown as GameTransport;
  return { transport, sendChat, receive: (name: string, text: string) => listener?.({ seat: 0, name, text }) };
}

describe('Online chat', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('a line from the game shows with the name Vidhi, and goes away like any message', () => {
    const { transport } = fakeTransport();
    render(<OnlineChat transport={transport} systemNotes={[{ key: 1, text: 'Asha missed a chance to kill Ravi\'s coin 2.' }]} />);
    expect(screen.getByText('Vidhi')).toBeTruthy();
    expect(screen.getByText(/Asha missed a chance to kill/)).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(CHAT_SHOW_MS + 100);
    });
    expect(screen.queryByText('Vidhi')).toBeNull();
  });

  it('two lines that arrive together both show', () => {
    const { transport } = fakeTransport();
    render(<OnlineChat transport={transport} systemNotes={[{ key: 1, text: 'one line' }, { key: 2, text: 'two line' }]} systemOnly />);
    expect(screen.getByText(/one line/)).toBeTruthy();
    expect(screen.getByText(/two line/)).toBeTruthy();
    expect(screen.queryByLabelText('Open chat')).toBeNull();
  });

  it('a message pops up for 3 seconds, then disappears (nothing is kept)', () => {
    const { transport, receive } = fakeTransport();
    render(<OnlineChat transport={transport} />);
    act(() => receive('Asha', 'Good luck'));
    expect(screen.getByText('Good luck')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(CHAT_SHOW_MS - 100);
    });
    expect(screen.getByText('Good luck')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByText('Good luck')).toBeNull();
  });

  it('sends what the player types, then closes back to the chat icon', () => {
    const { transport, sendChat } = fakeTransport();
    render(<OnlineChat transport={transport} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open chat' }));
    const input = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.change(input, { target: { value: '  Your turn  ' } });
    fireEvent.submit(input.closest('form')!);
    expect(sendChat).toHaveBeenCalledWith('Your turn');
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open chat' })).toBeTruthy();
  });
});
