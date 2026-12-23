import { render } from '@testing-library/react';
import { useWakeLock } from './wakeLock';

function Probe({ on }: { on: boolean }) {
  useWakeLock(on);
  return null;
}

function fakeWakeLock() {
  const sentinel = { released: false, release: vi.fn(async () => { sentinel.released = true; }), addEventListener: vi.fn() };
  const request = vi.fn(async () => { sentinel.released = false; return sentinel; });
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  return { sentinel, request };
}

afterEach(() => {
  delete (navigator as unknown as Record<string, unknown>).wakeLock;
});

describe('Keeping the screen on', () => {
  it('asks for the lock while on, asks again when the page returns, and lets go when off', async () => {
    const { sentinel, request } = fakeWakeLock();
    const { rerender, unmount } = render(<Probe on />);
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    // The browser dropped the lock while the page was hidden; coming back asks again.
    sentinel.released = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(2);
    rerender(<Probe on={false} />);
    expect(sentinel.release).toHaveBeenCalled();
    unmount();
  });

  it('does nothing, without an error, where the browser has no wake lock', () => {
    expect(() => render(<Probe on />)).not.toThrow();
  });
});
