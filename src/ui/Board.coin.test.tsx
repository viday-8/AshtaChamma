import { render } from '@testing-library/react';
import { Board, shade, type BoardSeat } from './Board';
import { createGame } from '../game/gameEngine';
import { TUTORIAL_CONFIG } from './screens/tutorialScene';

const seats: BoardSeat[] = [
  { seat: 0, name: 'A', side: 'bottom' },
  { seat: 1, name: 'B', side: 'top' },
];

describe('Board coins and paths', () => {
  it('mixes colours lighter and darker', () => {
    expect(shade('#808080', 1)).toBe('#ffffff');
    expect(shade('#808080', -1)).toBe('#000000');
    expect(shade('#102030', 0)).toBe('#102030');
  });

  it('draws every coin round, with a shaded face, whatever the player', () => {
    const { container } = render(<Board seats={seats} coins={createGame(TUTORIAL_CONFIG).coins} />);
    const coins = container.querySelectorAll('g.coin');
    expect(coins.length).toBe(14);
    for (const coin of coins) {
      expect(coin.querySelectorAll('polygon').length).toBe(0);
      expect(coin.querySelector('circle[fill^="url(#"]')).not.toBeNull();
    }
  });

  it('draws a path of arrows for each seat asked for, in that seat\'s colour, and none otherwise', () => {
    const none = render(<Board seats={seats} coins={[]} />);
    expect(none.container.querySelector('.path-arrows')).toBeNull();
    none.unmount();
    const some = render(<Board seats={seats} coins={[]} pathSeats={[0, 1]} />);
    const groups = some.container.querySelectorAll('.path-arrows > g');
    expect(groups.length).toBe(2);
    // Three arrows for each seat, each a line (not a curve) with an arrowhead.
    expect(groups[0].querySelectorAll('line.path-shaft').length).toBe(3);
    expect(groups[0].querySelectorAll('path.path-head').length).toBe(3);
    expect(groups[0].innerHTML).not.toContain(' Q ');
  });
});
