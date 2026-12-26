import { render, screen } from '@testing-library/react';
import { Leaderboard } from './AdminScreens';
import type { PlayerSummary } from '../net/telemetryTypes';

const player = (i: number, name: string, xp: number, won: number): PlayerSummary => ({
  id: `u_${String(i).padStart(24, '0')}`, displayName: name, loginName: name.toLowerCase(), method: 'username', createdAt: 0, gamesPlayed: i,
  totalSeconds: 0, lastPlayedAt: null, emails: [], playSeconds: 0, lastSeenAt: null, xp, level: Math.floor(xp / 50) + 1, won,
});

describe('Levels and top players', () => {
  it('ranks players by XP and names the leader', () => {
    const { container } = render(<Leaderboard players={[player(1, 'Asha', 410, 9), player(2, 'Bala', 265, 6), player(3, 'Chitra', 49, 0), player(4, 'Dev', 0, 0)]} />);
    const rows = [...container.querySelectorAll('.adm-lb li')];
    expect(rows[0].textContent).toContain('Asha');
    expect(rows[0].textContent).toContain('410 XP');
    expect(rows[1].textContent).toContain('Bala');
    expect(rows).toHaveLength(3); // Dev has no XP, so is not ranked
    expect(screen.getByText('Leading player').parentElement?.textContent).toContain('Asha');
    expect(screen.getByText('Highest level').parentElement?.textContent).toContain('9'); // 410 XP = level 9
  });

  it('says so when nobody has XP yet', () => {
    render(<Leaderboard players={[player(1, 'Asha', 0, 0)]} />);
    expect(screen.getByText(/Nobody has earned XP yet/)).toBeInTheDocument();
  });
});
