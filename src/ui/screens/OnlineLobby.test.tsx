import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { OnlineLobby } from './OnlineScreen';
import type { GameTransport, RoomUpdate } from '../../net/transport';

function lobbyOf(total: number, joined: number): RoomUpdate['lobby'] {
  return {
    started: false,
    teamMode: false,
    seatOf: [],
    slots: [],
    teamSize: 1,
    host: 0,
    players: Array.from({ length: total }, (_, i) => ({ index: i, name: i < joined ? `P${i + 1}` : null, joined: i < joined, slot: 0 })),
  };
}

function renderLobby(total: number, joined: number, seat: number, room: { visibility?: 'public' | 'private'; passcode?: string } = { visibility: 'private', passcode: 'PASS77' }) {
  const update = { state: {}, claimedSeats: [], waitingFor: [], lobby: lobbyOf(total, joined), ...room } as unknown as RoomUpdate;
  const transport = { subscribeToUpdates: (cb: (u: RoomUpdate) => void) => { cb(update); return () => undefined; } } as unknown as GameTransport;
  render(<OnlineLobby transport={transport} roomId="ABC234" seat={seat} link="https://x.test/?room=ABC234" onReady={() => undefined} onLeave={() => undefined} />);
}

describe('Inviting from the lobby', () => {
  it('a 2-player room: the host can copy and share, the other player cannot', () => {
    renderLobby(2, 2, 0);
    expect(screen.getByRole('button', { name: 'Copy passcode' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Share/ })).toBeInTheDocument();
  });

  it('a 2-player room: the joined player has no copy or share buttons', () => {
    renderLobby(2, 2, 1);
    expect(screen.queryByRole('button', { name: 'Copy passcode' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Share/ })).toBeNull();
  });

  it('with more than two players everyone gets copy passcode, copy link and share', () => {
    renderLobby(3, 2, 1);
    expect(screen.getByRole('button', { name: 'Copy passcode' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Share/ })).toBeInTheDocument();
  });

  it('Share opens the share sheet with the room link, like sharing a result', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    renderLobby(4, 1, 0);
    fireEvent.click(screen.getByRole('button', { name: /Share/ }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0]).toMatchObject({ url: 'https://x.test/?room=ABC234&pass=PASS77' });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });

  it('a private room shows its passcode, not the room code', () => {
    renderLobby(3, 1, 0);
    expect(screen.getByText('PASS77')).toBeInTheDocument();
    expect(screen.queryByText('ABC234')).toBeNull();
  });

  it('a public room shows neither, and its link has the room code only', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    renderLobby(3, 1, 0, { visibility: 'public' });
    expect(screen.queryByText('ABC234')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy passcode' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Share/ }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0]).toMatchObject({ url: 'https://x.test/?room=ABC234' });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
});
