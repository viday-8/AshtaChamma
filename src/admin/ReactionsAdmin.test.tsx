import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { builtinItems, type CatalogItem } from '../net/catalogTypes';

const calls = vi.hoisted(() => [] as { path: string; body?: unknown }[]);
const state = vi.hoisted(() => ({ items: [] as CatalogItem[] }));

vi.mock('./session', () => ({
  useAdminSession: () => ({ token: 't', user: 'admin', expiresAt: Date.now() + 1e6, role: 'admin' }),
  adminFetch: async (path: string, init?: { body?: Record<string, unknown> }) => {
    calls.push({ path, body: init?.body });
    const op = init?.body?.op;
    if (op === 'addEmoji') state.items = [...state.items, { id: 'c_0123456789abcdef', kind: 'emoji', text: String(init?.body?.emoji), builtin: false, enabled: true }];
    if (op === 'setEnabled') state.items = state.items.map((i) => (i.id === init?.body?.id && i.kind === init?.body?.kind ? { ...i, enabled: init?.body?.enabled === true } : i));
    if (op === 'delete') state.items = state.items.filter((i) => i.id !== init?.body?.id);
    return { ok: true, data: { items: state.items } };
  },
}));
vi.mock('../ui/sound', () => ({ playClip: vi.fn() }));

import { ReactionsAdmin, ReactionsPage } from './ReactionsAdmin';

beforeEach(() => {
  calls.length = 0;
  state.items = builtinItems();
});

describe('The admin Reactions page', () => {
  it('lists the emojis, phrases and clips that come with the game', async () => {
    render(<ReactionsAdmin />);
    expect(await screen.findByText('Quick phrases')).toBeInTheDocument();
    expect(screen.getByText('Oh my god flash man')).toBeInTheDocument();
    expect(screen.getByText('Hurry up!')).toBeInTheDocument();
    expect(screen.getAllByText('built in').length).toBe(29);
    // The clips that used to play on their own are ordinary clips in the list now
    expect(screen.getByText('Sukhibava')).toBeInTheDocument();
    expect(screen.getByText('Party leda pushpa')).toBeInTheDocument();
    expect(screen.queryByText('Automatic game sounds')).toBeNull();
  });

  it('adds an emoji, and the new one can be deleted (a built-in one cannot)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ReactionsAdmin />);
    await screen.findByText('Quick phrases');
    fireEvent.change(screen.getByLabelText(/Add an emoji/), { target: { value: '🔥' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]);
    await waitFor(() => expect(calls.some((c) => (c.body as { op?: string })?.op === 'addEmoji')).toBe(true));
    expect(await screen.findByText('added by you')).toBeInTheDocument();
    // Only the new one has a Delete button
    expect(screen.getAllByRole('button', { name: /^Delete / })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete 🔥' }));
    await waitFor(() => expect(calls.some((c) => (c.body as { op?: string })?.op === 'delete')).toBe(true));
    await waitFor(() => expect(screen.queryByText('added by you')).toBeNull());
  });

  it('takes an item out of the list and puts it back', async () => {
    render(<ReactionsAdmin />);
    await screen.findByText('Quick phrases');
    const first = screen.getAllByRole('button', { name: 'Shown' })[0];
    fireEvent.click(first);
    await waitFor(() => expect(calls[calls.length - 1]?.body).toMatchObject({ op: 'setEnabled', enabled: false }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Hidden' })).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Hidden' }));
    await waitFor(() => expect(calls[calls.length - 1]?.body).toMatchObject({ op: 'setEnabled', enabled: true }));
  });
});

describe('The Reactions screen', () => {
  it('has its own title and a Back button, and shows the lists', async () => {
    const back = vi.fn();
    render(<ReactionsPage onBack={back} />);
    expect(screen.getByRole('heading', { name: 'Reactions' })).toBeInTheDocument();
    expect(await screen.findByText('Quick phrases')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalled();
  });
});
