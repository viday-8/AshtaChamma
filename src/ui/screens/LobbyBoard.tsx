import { Board, type BoardSeat } from '../Board';
import { SEAT_SIDES } from '../../game/playerConfig';

/** The board as the backdrop: blurred, with a box in front for the room's players and invite. */
const BACKDROP_SEATS: BoardSeat[] = SEAT_SIDES[4].map((side, seat) => ({ seat, name: `Player ${seat + 1}`, side }));

export function LobbyBoard({ children }: { children: React.ReactNode }) {
  return (
    <main className="lobby-stage">
      <div className="lobby-backdrop" aria-hidden="true">
        <Board seats={BACKDROP_SEATS} coins={[]} />
      </div>
      <section className="lobby-box" aria-labelledby="lobby-title">
        {children}
      </section>
    </main>
  );
}
