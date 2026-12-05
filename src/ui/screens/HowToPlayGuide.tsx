import { useState, type ReactNode } from 'react';
import { Board, cellIdAt, type BoardSeat } from '../Board';
import { cellCentre, homeSlot, VIEW, type Point } from '../boardGeometry';
import { routeForSide } from '../../game/pathConfig';
import type { Coin } from '../../game/types';

/* ───────── A guided first game: each step shows what to look at and what to tap ───────── */

/** Two players, you at the bottom. The board is drawn exactly as in the game. */
const SEATS: BoardSeat[] = [
  { seat: 0, name: 'You', side: 'bottom' },
  { seat: 1, name: 'Opponent', side: 'top' },
];

function coin(seat: number, n: number, state: Coin['state'], pathIndex: number): Coin {
  return { id: `s${seat}-c${n}`, seat, state, pathIndex, everDrawn: state !== 'HOME' };
}

function homeCoins(seat: number, count = 7, from = 0): Coin[] {
  return Array.from({ length: count }, (_, i) => coin(seat, from + i, 'HOME', -1));
}

interface Mark {
  at: Point;
  label?: string;
  tone?: 'gold' | 'red';
}

/** The real board, with fixed markers drawn over it to point at the thing to look at. */
function GuideBoard({ coins, marks = [], legal = {} }: { coins: Coin[]; marks?: Mark[]; legal?: Record<string, string> }) {
  return (
    <div className="guide-board">
      <Board seats={SEATS} coins={coins} legal={legal} />
      <svg className="guide-overlay" viewBox={`0 0 ${VIEW} ${VIEW}`} aria-hidden="true" focusable="false">
        {marks.map((m, i) => (
          <g key={i} transform={`translate(${m.at.x} ${m.at.y})`}>
            <circle r={30} fill="none" stroke={m.tone === 'red' ? '#ff6b5e' : '#f2c14e'} strokeWidth={4} strokeDasharray="7 5" />
            {m.label && (
              <text y={-38} textAnchor="middle" className="guide-mark-label" fill={m.tone === 'red' ? '#ff9d92' : '#f6d27a'}>
                {m.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** A static copy of one of the game's buttons and chips, for the steps that are about tapping. */
function ChipRow({ values, power, used }: { values: number[]; power?: boolean; used?: number[] }) {
  return (
    <div className="guide-chips" aria-hidden="true">
      {values.map((v, i) => (
        <span key={i} className={`guide-chip${power !== false && [5, 6, 7, 11, 12, 14].includes(v) ? ' is-power' : ''}${used?.includes(i) ? ' is-used' : ''}`}>
          {v}
        </span>
      ))}
    </div>
  );
}

interface Step {
  title: string;
  /** What is on the screen in this step. */
  say: string;
  /** What to tap, or what to watch for. */
  tap: string;
  art: ReactNode;
}

const OUTER_CELL = cellIdAt(SEATS, 0, 8) ?? 'D1';
const OPPONENT_INDEX = Math.max(0, routeForSide('top').indexOf(OUTER_CELL));

const STEPS: Step[] = [
  {
    title: 'Your home',
    say: 'Your seven coins start in your home: the half-circle on your side of the board. The board turns so that your home is always at the bottom of your screen.',
    tap: 'Find your home and your coins. Nothing to tap yet.',
    art: <GuideBoard coins={homeCoins(0)} marks={[{ at: homeSlot('bottom', 3), label: 'Your home', tone: 'gold' }]} />,
  },
  {
    title: 'Throwing',
    say: 'When it is your turn, a Throw button appears on your name card. Each throw tosses seven seeds. Press Throw and watch them land.',
    tap: 'Tap Throw (or press Space on a keyboard).',
    art: (
      <div className="guide-card" aria-hidden="true">
        <div className="guide-card-name"><span className="guide-initial">Y</span> You · you</div>
        <span className="guide-throw">Throw</span>
        <p className="guide-note">Only your Throw button is active on your turn.</p>
      </div>
    ),
  },
  {
    title: 'Reading the seeds',
    say: 'Count the cream (light) faces. No cream face is 14. One cream face is 11. Two to seven cream faces score that number.',
    tap: 'Look at the number the seeds show. The Log in the menu also records every throw.',
    art: (
      <div className="guide-table" aria-hidden="true">
        <div><b>0</b> cream faces</div><div>= <b>14</b></div>
        <div><b>1</b> cream face</div><div>= <b>11</b></div>
        <div><b>2</b> to <b>7</b> cream faces</div><div>= that number</div>
      </div>
    ),
  },
  {
    title: 'Power and normal numbers',
    say: 'Power numbers give you another throw: 5, 6, 7, 11, 12 and 14. Normal numbers 2, 3 and 4 end your throwing. Your turn then moves on to using the numbers you have.',
    tap: 'Gold numbers are power numbers. White ones are normal.',
    art: <ChipRow values={[5, 6, 7, 11, 12, 14, 2, 3, 4]} />,
  },
  {
    title: 'Your numbers',
    say: 'The numbers you have are shown above your name card, in order. You may use them in any order. A used number greys out. A number that cannot move any coin is cancelled, with a note in the Log.',
    tap: 'Tap a coin to use one of your numbers.',
    art: <ChipRow values={[11, 2, 4]} used={[0]} />,
  },
  {
    title: 'Bringing coins out',
    say: 'Until all seven of your coins have come out once, a power number brings coins out by itself: 5, 6, 7 and 12 bring out one, 11 brings out two, and 14 brings out three. Coins come out onto the marked entry cell.',
    tap: 'Watch the coins come out. You do not need to tap anything.',
    art: (
      <GuideBoard
        coins={[coin(0, 0, 'ON_BOARD', 0), coin(0, 1, 'ON_BOARD', 0), ...homeCoins(0, 5, 2)]}
        marks={[{ at: cellCentre(cellIdAt(SEATS, 0, 0) ?? 'D1'), label: 'Entry', tone: 'gold' }]}
      />
    ),
  },
  {
    title: 'Moving a coin',
    say: 'Coins move one box per step along your route. A coin with a legal move is marked. If only one number fits, the coin moves at once. If two or more fit, a small chooser opens above the coin. Numbers that would overshoot are not offered.',
    tap: 'Tap a marked coin. If the chooser opens, tap the number you want.',
    art: (
      <GuideBoard
        coins={[coin(0, 0, 'ON_BOARD', 5), ...homeCoins(0, 6, 1)]}
        legal={{ 's0-c0': '6' }}
        marks={[{ at: cellCentre(cellIdAt(SEATS, 0, 5) ?? 'D1'), label: 'Tap me', tone: 'gold' }]}
      />
    ),
  },
  {
    title: 'Killing an opponent',
    say: 'Land on an opponent\'s coin on a normal cell and it is killed: it goes back home. You then throw again. X-marked cells are safe, so nothing can be killed there.',
    tap: 'Move your coin onto the red-ringed cell. The coin there is killed.',
    art: (
      <GuideBoard
        coins={[coin(0, 0, 'ON_BOARD', 7), coin(1, 0, 'ON_BOARD', OPPONENT_INDEX), ...homeCoins(1, 6, 1)]}
        marks={[{ at: cellCentre(OUTER_CELL), label: 'Kill', tone: 'red' }]}
      />
    ),
  },
  {
    title: 'The inner area',
    say: 'Your coins go round the outer ring first. After your first kill, a coin may step into the inner area and go round to the centre. Each player may bring at most three coins into the inner area. A fourth waits until every other player has made a kill.',
    tap: 'Watch for the inner area\'s entry point. Keep track of how many coins you have brought in.',
    art: <GuideBoard coins={[coin(0, 0, 'ON_BOARD', 23), ...homeCoins(0, 6, 1)]} marks={[{ at: cellCentre('F2'), label: 'Inner area', tone: 'gold' }]} />,
  },
  {
    title: 'The centre',
    say: 'The centre is D4, two boxes past C3. A coin must land on it with the exact count. A coin never stops on D3.',
    tap: 'Move a coin on exactly the count it needs to reach the centre.',
    art: <GuideBoard coins={homeCoins(0)} marks={[{ at: cellCentre('D4'), label: 'Centre', tone: 'gold' }]} />,
  },
  {
    title: 'Winning',
    say: 'Bring all seven of your coins to the centre to finish. In a two-player game, the first to finish wins. With more players, the game goes on for each place, and the last player left is last. Each place gets a crown on the final screen.',
    tap: 'Bring your coins home. The final screen shows every place.',
    art: <div className="guide-card" aria-hidden="true"><span className="guide-crown">♛</span><p className="guide-note">1st, 2nd, 3rd, and so on: each finisher gets a crown.</p></div>,
  },
  {
    title: 'One whole turn',
    say: 'Throw. Use your numbers, one tap at a time. When none are left, or none can be used, your turn ends and the next player throws.',
    tap: 'Throw, tap a coin, tap a number. Then the next player goes.',
    art: (
      <ol className="guide-flow" aria-hidden="true">
        <li>Throw</li>
        <li>Use a number (tap a coin)</li>
        <li>Repeat until no numbers are left</li>
        <li>The next player throws</li>
      </ol>
    ),
  },
  {
    title: 'Menu and Home',
    say: 'The ⋮ button opens the menu: the Log of every move, the invite link online, and New game. The home button in the corner goes back to the start. It asks first, and a local game in progress is lost if you leave.',
    tap: 'You are ready. Press Start, or Pass and play.',
    art: <div className="guide-card" aria-hidden="true"><span className="guide-menu">⋮</span><p className="guide-note">Menu: Log, invite link and New game. Home: back to the start.</p></div>,
  },
];

export function HowToPlayGuide({ onBack, onRules, onStart, onPractice }: { onBack: () => void; onRules: () => void; onStart: () => void; onPractice?: () => void }) {
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const last = STEPS.length - 1;
  return (
    <main className="screen guide">
      <h1>How to play</h1>
      <p className="muted small">A short guided tour of your first game. Step {index + 1} of {STEPS.length}.</p>

      <div className="guide-progress" role="group" aria-label="Steps">
        {STEPS.map((s, i) => (
          <button key={s.title} type="button" aria-label={`Step ${i + 1}: ${s.title}`} aria-current={i === index ? 'step' : undefined} onClick={() => setIndex(i)} />
        ))}
      </div>

      <article className="guide-step" key={index}>
        <h2>
          <span className="guide-num">{index + 1}</span> {step.title}
        </h2>
        <div className="guide-art">{step.art}</div>
        <p className="guide-say">{step.say}</p>
        <p className="guide-tap">
          <span className="guide-tap-label">What to do</span> {step.tap}
        </p>
      </article>

      <div className="button-row guide-nav">
        <button type="button" onClick={index === 0 ? onBack : () => setIndex(index - 1)}>
          {index === 0 ? 'Home' : 'Back'}
        </button>
        {index < last ? (
          <button type="button" className="btn-primary" onClick={() => setIndex(index + 1)}>
            Next
          </button>
        ) : (
          <button type="button" className="btn-primary" onClick={onStart}>
            Start playing
          </button>
        )}
      </div>
      <p className="muted small">
        Want the full list of rules? <button type="button" className="linkish" onClick={onRules}>Open the Rules</button>
        {onPractice && (
          <>
            {' '}Or <button type="button" className="linkish" onClick={onPractice}>practice on the real board</button>.
          </>
        )}
      </p>
    </main>
  );
}
