import { makeGame } from '../game/fixtures';
import { legalOptions } from '../game/movementEngine';
import { reportToMarkdown } from '../admin/reportMarkdown';
import { buildReport } from './report';
import { anonymiseLine, clearSteps, describeGame, describeOptions, describePositions, describeSituation, lastSteps, recordStep, setClockProvider, setSnapshotProvider } from './stepLog';

beforeEach(() => {
  clearSteps();
  setSnapshotProvider(null);
  setClockProvider(null);
});

describe('The step log', () => {
  it('keeps the last 20 steps in order, numbered, with times counted from the first', () => {
    for (let i = 0; i < 30; i++) recordStep('action', `step ${i}`, undefined, 1000 + i * 100);
    const steps = lastSteps(20);
    expect(steps).toHaveLength(20);
    expect(steps[0]).toMatchObject({ n: 1, at: 0, text: 'step 10' });
    expect(steps[19]).toMatchObject({ n: 20, at: 1900, text: 'step 29' });
  });

  it('never keeps more than it needs to, however long the session', () => {
    for (let i = 0; i < 500; i++) recordStep('info', `s${i}`);
    expect(lastSteps(1000).length).toBeLessThanOrEqual(60);
  });
});

describe('Describing the game for a report', () => {
  it('shows positions and the last log lines but never a player name', () => {
    const game = makeGame({ total: 2, humans: 2 });
    const named = { ...game, config: { ...game.config, seats: game.config.seats.map((s, i) => ({ ...s, name: i === 0 ? 'Asha Rao' : 'Ravi' })) }, log: [{ text: 'Asha Rao threw 6 (power).', seat: 0 }] };
    const text = describeGame(named);
    expect(text).not.toContain('Asha');
    expect(text).not.toContain('Ravi');
    expect(text).toContain('Seat 1 threw 6');
    expect(anonymiseLine('Ravi throws again.', named)).toBe('Seat 2 throws again.');
  });

  it('says which box every coin is in, with its step number', () => {
    const game = makeGame({ total: 2, humans: 2 });
    const coins = game.coins.map((c) => (c.id === 's0-c0' ? { ...c, state: 'ON_BOARD' as const, pathIndex: 3 } : c.id === 's0-c1' ? { ...c, state: 'FINISHED' as const, pathIndex: 48 } : c));
    const state = { ...game, coins };
    const text = describePositions(state);
    expect(text).toMatch(/Seat 1 \[[a-z]+\]: coin 1 [A-G][1-7] \(step 3\), coin 2 centre, coin 3 home/);
    expect(text).toContain('Seat 2');
    expect(describeSituation(state)).toContain('Coins: Seat 1');
    const json = JSON.parse(describeGame(state));
    expect(Object.values(json.boxes).flat()).toContain('Seat 1 coin 1');
    expect(json.players[0].coins['coin 1']).toMatch(/\(step 3\)/);
  });

  it('lists the legal options in plain words', () => {
    const game = { ...makeGame({ total: 2, humans: 1 }), phase: 'AWAIT_MOVE' as const, pending: [6] };
    expect(describeOptions(legalOptions(game, 0))).toContain('draw 1 coin with 6');
    expect(describeOptions([])).toBe('no legal move');
  });
});

describe('A bug report', () => {
  it('carries the words, the last 20 steps, the game snapshot and the device', () => {
    for (let i = 0; i < 25; i++) recordStep('decision', `d${i}`);
    setSnapshotProvider(() => '{"phase":"AWAIT_MOVE"}');
    const report = buildReport('  The coin did not move  ');
    expect(report.issue).toBe('The coin did not move');
    expect(report.steps).toHaveLength(20);
    expect(report.snapshot).toBe('{"phase":"AWAIT_MOVE"}');
    expect(report.env).toHaveProperty('viewport');
    expect(report.env).toHaveProperty('version');
  });

  it('turns into a plain-text write-up for fixing', () => {
    const md = reportToMarkdown({
      id: 7,
      ts: Date.UTC(2026, 11, 6),
      status: 'new',
      issue: 'Coin stuck',
      steps: [{ n: 1, at: 0, kind: 'action', text: 'Pressed Throw', detail: 'phase AWAIT_THROW' }],
      snapshot: '{"phase":"AWAIT_MOVE"}',
      env: { device: 'phone' },
    });
    expect(md).toContain('# Bug report #7');
    expect(md).toContain('Coin stuck');
    expect(md).toContain('1. [+0.0s] **action**: Pressed Throw');
    expect(md).toContain('phase AWAIT_THROW');
    expect(md).toContain('"phase":"AWAIT_MOVE"');
    expect(md).toContain('- device: phone');
  });
});

describe('The game clock in a report', () => {
  it('is stamped on each step and on the report itself', () => {
    let clock = '00:10';
    setClockProvider(() => clock);
    recordStep('action', 'Pressed Throw');
    clock = '00:42';
    recordStep('result', 'Seat 1 threw 6');
    const steps = lastSteps(20);
    expect(steps.map((s) => s.clock)).toEqual(['00:10', '00:42']);
    expect(buildReport('It froze').env.gameTime).toBe('00:42');
  });

  it('is left out when no game is being played', () => {
    recordStep('screen', 'Opened the home screen');
    expect(lastSteps(20)[0].clock).toBeUndefined();
    expect(buildReport('x y z').env.gameTime).toBe('');
  });
});
