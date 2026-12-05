import { useMemo, useState } from 'react';
import { Board, type BoardSeat } from '../Board';
import { isSafeCell, HOME_SIDE_TURNS } from '../../game/boardConfig';
import { routeOfSeat } from '../../game/boardState';
import { DEFAULT_ENTRY_POLICY, DEFAULT_EXTRA_TURN_POLICY } from '../../game/entryEngine';
import { applyAction, createGame } from '../../game/gameEngine';
import { actionForMove, legalOptions } from '../../game/movementEngine';
import { FINISHED_INDEX } from '../../game/pathConfig';
import { buildSeats } from '../../game/playerConfig';
import { rollSeeds, throwKind } from '../../game/seedEngine';
import type { Coin, GameConfig, GameState } from '../../game/types';
import { normaliseTurns } from '../../game/coords';
import { play } from '../sound';
import { t } from '../../i18n';

/* ───────── Practice: hands-on lessons on the real board, with the real rules ───────── */

const CONFIG: GameConfig = {
  seats: buildSeats({ totalSeats: 2, humanCount: 2, names: ['You', 'Opponent'], botLevel: 'mixed', teamMode: false }),
  entryPolicy: DEFAULT_ENTRY_POLICY,
  extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
  allowTestThrows: true,
  passDevice: false,
  teamMode: false,
};

const ME = 0;
const BOARD_SEATS: BoardSeat[] = CONFIG.seats.map((s) => ({ seat: s.seat, name: s.name, side: s.side }));
/** Quarter turns that bring your home to the bottom, as in a real game. */
const TURNS = normaliseTurns(HOME_SIDE_TURNS.bottom - HOME_SIDE_TURNS[CONFIG.seats[ME].side]);
const MY_ROUTE = routeOfSeat(CONFIG, ME);
const OPP_ROUTE = routeOfSeat(CONFIG, 1);

/** A game where you must use the given numbers, with some coins placed where the lesson needs them. */
function scene(place: (coins: Coin[]) => Coin[], pending: number[], kills = 0): GameState {
  const base = createGame(CONFIG);
  return { ...base, captures: [kills, 0], coins: place(base.coins), phase: 'AWAIT_MOVE', pending, turnThrows: pending, rolling: false };
}

const onTrack = (coins: Coin[], id: string, pathIndex: number): Coin[] =>
  coins.map((c) => (c.id === id ? { ...c, state: 'ON_BOARD' as const, pathIndex, everDrawn: true } : c));

/** Your index of the first safe (X) cell from `from` on. */
const safeIndex = (from: number) => MY_ROUTE.findIndex((id, i) => i >= from && isSafeCell(id));
/** Your index of the first ordinary cell from `from` on. */
const plainIndex = (from: number) => MY_ROUTE.findIndex((id, i) => i >= from && !isSafeCell(id));

interface Lesson {
  title: string;
  say: string;
  tap: string;
  /** The starting game for this lesson (null: the lesson is the Throw button). */
  setup: (() => GameState) | null;
  done: (s: GameState) => boolean;
  praise: string;
}

const SAFE_AT = safeIndex(6);
const KILL_AT = plainIndex(9);

const LESSONS: Lesson[] = [
  {
    title: 'Throw the seeds',
    say: 'Seven seeds are thrown. The cream faces decide your number. Some numbers are power numbers: they let you throw again.',
    tap: 'Press Throw.',
    setup: null,
    done: (s) => s.lastThrow !== null,
    praise: 'That is your number. Try again as often as you like, then press Next.',
  },
  {
    title: 'Bring a coin out',
    say: 'You have a power number, 6. A power number brings a coin out of your home onto the board.',
    tap: 'Tap the glowing coin.',
    setup: () => scene((c) => c, [6]),
    done: (s) => s.coins.some((c) => c.seat === ME && c.state === 'ON_BOARD'),
    praise: 'Your first coin is on the board.',
  },
  {
    title: 'Move a coin',
    say: 'You threw a 4. A coin moves one box for every step of the number, along your route.',
    tap: 'Tap the glowing coin.',
    setup: () => scene((c) => onTrack(c, 's0-c0', 2), [4]),
    done: (s) => s.coins.find((c) => c.id === 's0-c0')?.pathIndex === 6,
    praise: 'Four boxes forward.',
  },
  {
    title: 'Safe boxes',
    say: 'Boxes marked with an X are safe. Coins of different players can stand together there, and nobody is killed.',
    tap: 'Move your coin onto the X where the opponent stands.',
    setup: () =>
      scene(
        (c) => onTrack(onTrack(c, 's0-c0', SAFE_AT - 3), 's1-c0', OPP_ROUTE.indexOf(MY_ROUTE[SAFE_AT])),
        [3],
      ),
    done: (s) => s.coins.find((c) => c.id === 's0-c0')?.pathIndex === SAFE_AT && s.coins.find((c) => c.id === 's1-c0')?.state === 'ON_BOARD',
    praise: 'Both coins share the X. Nobody was killed.',
  },
  {
    title: 'Kill a coin',
    say: 'On an ordinary box, landing on an opponent kills their coin. It goes back home, and you throw again.',
    tap: 'Land on the opponent with your coin.',
    setup: () =>
      scene(
        (c) => onTrack(onTrack(c, 's0-c0', KILL_AT - 3), 's1-c0', OPP_ROUTE.indexOf(MY_ROUTE[KILL_AT])),
        [3],
      ),
    done: (s) => s.coins.find((c) => c.id === 's1-c0')?.state === 'HOME',
    praise: 'Killed! Their coin goes home, and you throw again.',
  },
  {
    title: 'The centre',
    say: 'The centre needs the exact number: every box counts, including the one before it. You threw 3 and 4. The 3 does not fit, so only the 4 can bring this coin home. (This coin may use the inner area because you have already made a kill.)',
    tap: 'Tap the glowing coin.',
    setup: () => scene((c) => onTrack(c, 's0-c0', 44), [3, 4], 1),
    done: (s) => s.coins.find((c) => c.id === 's0-c0')?.pathIndex === FINISHED_INDEX,
    praise: 'A coin at the centre. Get all seven there to win.',
  },
];

export function PracticeScreen({ onBack, onGuide, onStart }: { onBack: () => void; onGuide: () => void; onStart: () => void }) {
  const [index, setIndex] = useState(0);
  const lesson = LESSONS[index];
  const fresh = useMemo(() => (lesson.setup ? lesson.setup() : createGame(CONFIG)), [lesson]);
  const [state, setState] = useState<GameState>(fresh);
  const [attempt, setAttempt] = useState(0);
  const completed = lesson.done(state);
  const last = LESSONS.length - 1;

  const go = (next: number) => {
    const target = LESSONS[next];
    setIndex(next);
    setState(target.setup ? target.setup() : createGame(CONFIG));
    setAttempt(0);
  };
  const retry = () => {
    setState(lesson.setup ? lesson.setup() : createGame(CONFIG));
    setAttempt((a) => a + 1);
  };

  const options = lesson.setup && !completed && state.phase === 'AWAIT_MOVE' ? legalOptions(state, ME) : [];
  const legal = Object.fromEntries(options.map((m) => [m.coinId, m.destinationId]));
  const hintCoin = options[0]?.coinId ?? null;

  const tapCoin = (id: string) => {
    const move = options.find((m) => m.coinId === id);
    if (!move) return;
    const result = applyAction(state, { ...actionForMove(move), seat: ME });
    if (result.ok) {
      setState(result.state);
      play('tap');
    }
  };

  const throwSeeds = () => {
    const base = createGame(CONFIG);
    const result = applyAction(base, { type: 'THROW', seat: ME, source: { kind: 'seeds', faces: rollSeeds() } });
    if (result.ok) {
      setState(result.state);
      play('seeds');
    }
  };

  const thrown = state.lastThrow;
  return (
    <main className="screen practice">
      <h1>{t('Practice')}</h1>
      <p className="muted small">Real rules, real board. Lesson {index + 1} of {LESSONS.length}.</p>
      <div className="guide-progress" role="group" aria-label="Lessons">
        {LESSONS.map((l, i) => (
          <button key={l.title} type="button" aria-label={`Lesson ${i + 1}: ${l.title}`} aria-current={i === index ? 'step' : undefined} onClick={() => go(i)} />
        ))}
      </div>

      <article className="practice-card" key={`${index}-${attempt}`}>
        <h2>
          <span className="guide-num">{index + 1}</span> {lesson.title}
        </h2>
        <p className="guide-say">{lesson.say}</p>
        <div className="practice-board">
          <Board
            seats={BOARD_SEATS}
            coins={state.coins}
            degrees={TURNS * 90}
            legal={legal}
            hintCoinId={hintCoin}
            onCoinClick={options.length ? tapCoin : undefined}
          />
        </div>
        {lesson.setup === null ? (
          <div className="practice-throw">
            <button type="button" className="btn-primary" onClick={throwSeeds}>
              Throw
            </button>
            {thrown && (
              <p className="practice-result" role="status">
                You threw <strong>{thrown.value}</strong> · {throwKind(thrown.value) === 'power' ? 'a power number: throw again!' : 'a normal number'}
              </p>
            )}
          </div>
        ) : (
          <p className="practice-numbers" aria-label="Your numbers">
            Your numbers {lesson.setup().pending.map((n, i) => <span key={i} className="seq">{n}</span>)}
          </p>
        )}
        <p className={completed ? 'practice-praise is-done' : 'guide-tap'} role="status">
          {completed ? `✓ ${lesson.praise}` : <><span className="guide-tap-label">What to do</span> {lesson.tap}</>}
        </p>
      </article>

      <div className="button-row guide-nav">
        <button type="button" onClick={index === 0 ? onBack : () => go(index - 1)}>
          {index === 0 ? t('Home') : t('Back')}
        </button>
        {lesson.setup && (
          <button type="button" onClick={retry}>
            {t('Try again')}
          </button>
        )}
        {index < last ? (
          <button type="button" className="btn-primary" disabled={!completed} onClick={() => go(index + 1)}>
            {t('Next')}
          </button>
        ) : (
          <button type="button" className="btn-primary" disabled={!completed} onClick={onStart}>
            {t('Start playing')}
          </button>
        )}
      </div>
      <p className="muted small">
        Prefer reading? <button type="button" className="linkish" onClick={onGuide}>Open the guided tour</button>
      </p>
    </main>
  );
}
