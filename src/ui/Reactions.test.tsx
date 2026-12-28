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
    expect(onSend).toHaveBeenCalledWith({ kind: 'phrase', id: 'p2' });
    expect(screen.queryByRole('group', { name: 'Reactions' })).toBeNull();
  });
});

describe('Favourites in the reactions panel', () => {
  async function signedIn() {
    const { saveSession } = await import('../admin/session');
    saveSession({ token: 't', user: 'u_aaaaaaaaaaaaaaaaaaaaaaaa', expiresAt: Date.now() + 1e6, role: 'user' });
  }
  afterEach(async () => {
    const { saveSession } = await import('../admin/session');
    const { setFavourites } = await import('../catalog/favourites');
    saveSession(null);
    setFavourites({ emoji: [], phrase: [], voice: [] });
    vi.restoreAllMocks();
  });

  it('a guest sees the whole list and no stars', () => {
    tray();
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    expect(screen.queryByRole('group', { name: 'Favourites' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /favourites/i })).toHaveLength(0);
  });

  it('a signed-in player sees their favourites first, then everything with a star on each', async () => {
    await signedIn();
    const { setFavourites } = await import('../catalog/favourites');
    setFavourites({ emoji: ['👏'], phrase: ['p2'], voice: [] });
    tray();
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    const groups = screen.getAllByRole('group', { name: 'Favourites' });
    expect(groups).toHaveLength(2); // emojis and phrases
    expect(groups[0]).toHaveTextContent('👏');
    expect(groups[1]).toHaveTextContent('Hurry up!');
    // The whole list is still there below, each with a star (the favourites are filled)
    expect(screen.getByRole('button', { name: 'Remove 👏 from favourites' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Add 😂 to favourites' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('tapping a star adds a favourite and saves it; a sixth is refused', async () => {
    await signedIn();
    const { setFavourites, getFavourites } = await import('../catalog/favourites');
    setFavourites({ emoji: [], phrase: [], voice: [] });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ emoji: ['😂'], phrase: [], voice: [] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    tray();
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 😂 to favourites' }));
    expect(getFavourites().emoji).toEqual(['😂']);
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalled();
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toEqual({ kind: 'emoji', ids: ['😂'] });
    // five already: a sixth does nothing
    setFavourites({ emoji: ['a', 'b', 'c', 'd', 'e'], phrase: [], voice: [] });
    const { toggled } = await import('../catalog/favourites');
    expect(toggled(['a', 'b', 'c', 'd', 'e'], 'f')).toBeNull();
    expect(toggled(['a', 'b'], 'b')).toEqual(['a']);
    vi.unstubAllGlobals();
  });
});

describe('Voice reactions with a GIF', () => {
  it('shows clips with a GIF on the GIF tab, and the others on the Audio tab', async () => {
    const { setCatalog, getCatalog } = await import('../catalog/catalogStore');
    const before = getCatalog();
    setCatalog([
      { id: 'v1', kind: 'voice', text: 'Boom', builtin: false, enabled: true, gif: 'https://media.example.com/boom.gif' },
      { id: 'v2', kind: 'voice', text: 'Plain clip', builtin: false, enabled: true },
    ]);
    const onSend = tray();
    fireEvent.click(screen.getByRole('button', { name: 'Voice reactions' }));
    expect(screen.getByRole('tab', { name: 'GIF' }).getAttribute('aria-selected')).toBe('true');
    const img = document.querySelector('.clip-gif') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://media.example.com/boom.gif');
    fireEvent.click(document.querySelector('.voice-clip.has-gif')!);
    expect(onSend).toHaveBeenCalledWith({ kind: 'voice', clip: 'v1' });
    fireEvent.click(screen.getByRole('button', { name: 'Voice reactions' }));
    expect(screen.queryByText('Plain clip')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Audio' }));
    expect(screen.getByText('Plain clip')).toBeTruthy();
    setCatalog(before);
  });
});

describe('Most used and favourites are pinned at the top of the panel', () => {
  it('shows "Most used" before the whole list, once something has been sent', async () => {
    const { resetUsage } = await import('../catalog/mostUsed');
    resetUsage();
    tray();
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    expect(screen.queryByRole('group', { name: 'Most used' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hurry up!' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reactions' }));
    const used = screen.getAllByRole('group', { name: 'Most used' });
    expect(used.length).toBeGreaterThan(0);
    const phrases = used[0].closest('.reaction-kind')!;
    const all = phrases.querySelector('.reaction-all')!;
    // The "Most used" block comes before the (scrolling) whole list in the page
    expect(all.compareDocumentPosition(used[0]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    resetUsage();
  });
});
