import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { vi } from 'vitest';

const played = vi.hoisted(() => [] as [string, number | undefined][]);
vi.mock('./sound', () => ({
  play: (name: string, delay?: number) => played.push([name, delay]),
  playClip: (id: string, pan?: number) => played.push([`clip:${id}`, pan]),
}));

import { BadgeStars } from './BadgeStars';
import { GameOverScreen } from './GameOverScreen';
import { useGameSounds } from './useGameSounds';
import { makeGame } from '../game/fixtures';

beforeEach(() => {
  played.length = 0;
});

describe('Badge stars', () => {
  it('show nothing without badges', () => {
    const { container } = render(<BadgeStars badges={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('show a note on hover, and on a tap, and close it on Escape', () => {
    render(<BadgeStars badges={['first-kill', 'revenge']} />);
    const stars = screen.getAllByRole('button');
    expect(stars).toHaveLength(2);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerEnter(stars[0].parentElement!, { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip')).toHaveTextContent('First kill');
    fireEvent.pointerLeave(stars[0].parentElement!, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    // A finger first looks like a hover, then a click: it must still open (not open and shut again).
    fireEvent.pointerEnter(stars[1].parentElement!, { pointerType: 'touch' });
    fireEvent.click(stars[1]);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Revenge');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('Game over screen', () => {
  const place = (seat: number, name: string, badges: ('first-draw' | 'first-kill')[]) => ({ seat, name, color: '#fff', centre: 7, kills: 1, badges });
  it('tells how many badges the winner earned and shows each player\'s stars', () => {
    render(<GameOverScreen placings={[place(0, 'Asha', ['first-draw', 'first-kill']), place(1, 'Ravi', [])]} onNewGame={() => {}} onHome={() => {}} />);
    expect(screen.getByText('Asha earned 2 badges')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /First kill|First to draw/ })).toHaveLength(2);
  });
});

describe('The first coin to the centre has its own fanfare', () => {
  const start = makeGame({ total: 2, humans: 2 });
  const base: Parameters<typeof useGameSounds>[0] = { state: start, mode: 'local', mySeat: null, animIndex: null, killId: null, badgeId: null, flightId: null, throwSound: null };
  const finish = (s: typeof start, coinId: string) => ({ ...s, coins: s.coins.map((c) => (c.id === coinId ? { ...c, state: 'FINISHED' as const, pathIndex: 48 } : c)) });

  it('plays for the first one only; the next coin to the centre keeps the chime', () => {
    const { rerender } = renderHook((p) => useGameSounds(p), { initialProps: base });
    const first = { ...finish(start, 's0-c0'), badges: [{ id: 'first-centre' as const, seat: 0, turn: 3 }] };
    rerender({ ...base, state: first });
    expect(played.map((p) => p[0])).toEqual(['achievement']);
    played.length = 0;
    rerender({ ...base, state: { ...finish(first, 's1-c0') } });
    expect(played.map((p) => p[0])).toEqual(['centre']);
  });
});

describe('Game sounds timing', () => {
  const state = makeGame({ total: 2, humans: 2 });
  const base: Parameters<typeof useGameSounds>[0] = { state, mode: 'local', mySeat: null, animIndex: null, killId: null, badgeId: null, flightId: null, throwSound: null };

  it('the seeds clatter at the time they hit the ground, not when the result shows', () => {
    const { rerender } = renderHook((p) => useGameSounds(p), { initialProps: base });
    rerender({ ...base, throwSound: { id: 1, delay: 1.82 } });
    expect(played).toContainEqual(['seeds', 1.82]);
    played.length = 0;
    rerender({ ...base, throwSound: { id: 1, delay: 1.82 } });
    expect(played).toEqual([]);
  });

  it('every kill sounds only once the killer has arrived, and a streak or a revenge sounds bigger', () => {
    const { rerender } = renderHook((p) => useGameSounds(p), { initialProps: base });
    rerender({ ...base, killId: null }); // killer still walking: nothing
    expect(played).toEqual([]);
    const next = (id: number, killKind: 'kill' | 'double' | 'triple' | 'revenge') => {
      played.length = 0;
      rerender({ ...base, killId: id, killKind });
      return played.map((p) => p[0]);
    };
    expect(next(1, 'kill')).toEqual(['kill']);
    expect(next(2, 'double')).toEqual(['doublekill']);
    expect(next(3, 'triple')).toEqual(['triplekill']);
    expect(next(4, 'revenge')).toEqual(['revenge']);
  });

  it('no recorded voice clip plays by itself any more', () => {
    const { rerender } = renderHook((p) => useGameSounds(p), { initialProps: base });
    rerender({ ...base, killId: 1, killKind: 'revenge' });
    expect(played.some(([name]) => String(name).startsWith('clip:'))).toBe(false);
  });
});
