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
    if (op === 'setGif') state.items = state.items.map((i) => (i.id === init?.body?.id ? { ...i, gif: init?.body?.url ? `/api/catalog/gif/${i.id}?v=1` : undefined } : i));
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
    expect(screen.queryByText('built in')).toBeNull(); // no "built in" / "added by you" tags any more
    // The clips that used to play on their own are ordinary clips in the list now
    expect(screen.getByText('Sukhibava')).toBeInTheDocument();
    expect(screen.getByText('Party leda pushpa')).toBeInTheDocument();
    expect(screen.queryByText('Automatic game sounds')).toBeNull();
  });

  it('adds an emoji, and any item (the new one or a built-in one) can be deleted', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ReactionsAdmin />);
    await screen.findByText('Quick phrases');
    fireEvent.change(screen.getByLabelText(/Add an emoji/), { target: { value: '🔥' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]);
    await waitFor(() => expect(calls.some((c) => (c.body as { op?: string })?.op === 'addEmoji')).toBe(true));
    expect(screen.queryByText('added by you')).toBeNull();
    // Every visible item has a Delete button, built-in ones too
    expect(screen.getAllByRole('button', { name: /^Delete / }).length).toBeGreaterThan(20);
    fireEvent.click(screen.getByRole('button', { name: 'Delete 🔥' }));
    await waitFor(() => expect(calls.some((c) => (c.body as { op?: string })?.op === 'delete')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Hurry up!' }));
    await waitFor(() => expect(calls.some((c) => (c.body as { op?: string; id?: string })?.op === 'delete' && (c.body as { id?: string }).id === 'p2')).toBe(true));
  });

  it('hides an item into the Hidden list, and shows it again from there', async () => {
    render(<ReactionsAdmin />);
    await screen.findByText('Quick phrases');
    expect(screen.queryByText(/^Hidden \(/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hide Hurry up!' }));
    await waitFor(() => expect(calls[calls.length - 1]?.body).toMatchObject({ op: 'setEnabled', enabled: false }));
    // It left the visible list; the Hidden list holds it
    const toggle = await screen.findByRole('button', { name: /Hidden \(1\)/ });
    expect(screen.queryByRole('button', { name: 'Hide Hurry up!' })).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(await screen.findByRole('button', { name: 'Show Hurry up! again' }));
    await waitFor(() => expect(calls[calls.length - 1]?.body).toMatchObject({ op: 'setEnabled', enabled: true }));
    await waitFor(() => expect(screen.queryByText(/^Hidden \(/)).toBeNull());
  });
});

describe('Adding a GIF to a clip', () => {
  it('pasting a link adds it at once, and the kept GIF is previewed', async () => {
    render(<ReactionsAdmin />);
    await screen.findByText('Quick phrases');
    fireEvent.click(screen.getAllByRole('button', { name: /^GIF for / })[0]);
    const input = await screen.findByPlaceholderText('https://tenor.com/…');
    fireEvent.paste(input, { clipboardData: { getData: () => 'https://tenor.com/hl54UdxgW7p.gif' } });
    await waitFor(() => expect(calls[calls.length - 1]?.body).toMatchObject({ op: 'setGif', url: 'https://tenor.com/hl54UdxgW7p.gif' }));
    const img = await screen.findByAltText('GIF preview');
    expect(img.getAttribute('src')).toMatch(/\/api\/catalog\/gif\/.+\?v=1$/);
    expect(await screen.findByText('GIF added.')).toBeInTheDocument();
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
