import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { FriendsDialog } from './Friends';
import { coinText } from '../account/coins';
import { ADMIN_COINS } from '../net/coins';
import * as session from '../admin/session';

describe('Friends', () => {
  it('the admin balance shows as unlimited', () => {
    expect(coinText(ADMIN_COINS)).toBe('∞');
    expect(coinText(1500)).toBe('1,500');
  });

  it('searching by username lists players with an Add button, and Add asks the server', async () => {
    vi.spyOn(session, 'getSession').mockReturnValue({ token: 't', user: 'me' } as never);
    const calls: string[] = [];
    vi.spyOn(session, 'authFetch').mockImplementation((async (path: string) => {
      calls.push(path);
      if (path.startsWith('/api/friends/search')) return { ok: true, data: [{ username: 'ravi', displayName: 'Ravi', relation: 'none' }] };
      return { ok: true, data: {} };
    }) as never);
    render(<FriendsDialog onClose={() => undefined} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ra' } });
    const add = await screen.findByRole('button', { name: 'Add' });
    fireEvent.click(add);
    await waitFor(() => expect(calls).toContain('/api/friends/request'));
    expect(await screen.findByRole('status')).toHaveTextContent('Request sent to ravi.');
  });

  it('the admin can send to any player found by username, with no friend step', async () => {
    vi.spyOn(session, 'authFetch').mockImplementation((async (path: string) => {
      if (path.startsWith('/api/friends/search')) return { ok: true, data: [{ username: 'ravi', displayName: 'Ravi', relation: 'none' }] };
      return { ok: true, data: {} };
    }) as never);
    render(<FriendsDialog admin onClose={() => undefined} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ra' } });
    expect(await screen.findByRole('button', { name: 'Send' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.queryByText('Your friends')).toBeNull();
  });
});
