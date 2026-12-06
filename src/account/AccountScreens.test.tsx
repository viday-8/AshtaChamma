import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { Account } from '../net/accountTypes';

const state = vi.hoisted(() => ({ account: null as Account | null, role: 'user' as 'user' | 'admin' }));

vi.mock('./account', async (importOriginal) => {
  const real = await importOriginal<typeof import('./account')>();
  return { ...real, useAccount: () => state.account };
});

vi.mock('../admin/session', async (importOriginal) => {
  const real = await importOriginal<typeof import('../admin/session')>();
  return {
    ...real,
    useSession: () => (state.account ? { token: 't', user: state.account.id, expiresAt: Date.now() + 1e6, role: state.role } : null),
  };
});

import { AccountMenu } from '../ui/AccountMenu';
import { ProfileScreen } from './AccountScreens';

const base: Account = { id: 'u1', role: 'user', displayName: 'Asha', avatar: null, contactEmail: null, googleEmail: null, loginName: 'asha', createdAt: 1 };

function profile() {
  render(<ProfileScreen onBack={() => {}} onAnalytics={() => {}} onSignedOut={() => {}} />);
}

describe('Admin-only things', () => {
  it('a player sees no Role row, no Analytics button, but can delete their own account', () => {
    state.account = { ...base };
    state.role = 'user';
    profile();
    expect(screen.queryByText('Role')).toBeNull();
    expect(screen.queryByText('Admin')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open analytics' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeInTheDocument();
  });

  it('the admin sees the Role row and the Analytics button, and cannot delete the account', () => {
    state.account = { ...base, id: 'admin', role: 'admin', loginName: 'nakula8' };
    state.role = 'admin';
    profile();
    expect(screen.getByText('Role')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open analytics' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete my account' })).toBeNull();
  });

  it("the account menu offers Analytics to the admin only", () => {
    state.account = { ...base };
    state.role = 'user';
    const { unmount } = render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account and feedback' }));
    expect(screen.getByRole('button', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Analytics' })).toBeNull();
    unmount();

    state.account = { ...base, id: 'admin', role: 'admin' };
    state.role = 'admin';
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account and feedback' }));
    expect(screen.getByRole('button', { name: 'Analytics' })).toBeInTheDocument();
  });
});
