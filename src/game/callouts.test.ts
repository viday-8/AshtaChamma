import { START_CALLOUTS, calloutsFor } from './callouts';

const kill = (seat: number, name: string, victim: string) => ({ seat, text: `${name} killed ${victim}'s coin 2. It goes home.` });

describe('kill callouts', () => {
  it('calls first blood, says nothing for the 2nd and 3rd kill in a row (the board already shows those), then Rampage at four', () => {
    let r = calloutsFor(START_CALLOUTS, [kill(0, 'Asha', 'Ravi')]);
    expect(r.callouts.map((c) => c.title)).toEqual(['First blood!']);
    r = calloutsFor(r.state, [kill(0, 'Asha', 'Ravi')]);
    expect(r.callouts).toEqual([]);
    r = calloutsFor(r.state, [kill(0, 'Asha', 'Kiran')]);
    expect(r.callouts).toEqual([]);
    r = calloutsFor(r.state, [kill(0, 'Asha', 'Kiran')]);
    expect(r.callouts[0].title).toBe('Rampage!');
  });
  it('a kill by someone else breaks the streak, and ordinary kills say nothing', () => {
    let r = calloutsFor(START_CALLOUTS, [kill(0, 'Asha', 'Ravi')]);
    r = calloutsFor(r.state, [kill(1, 'Ravi', 'Asha')]);
    expect(r.callouts).toEqual([]);
    r = calloutsFor(r.state, [kill(0, 'Asha', 'Ravi')]);
    expect(r.callouts).toEqual([]);
  });
  it('ignores other log lines', () => {
    expect(calloutsFor(START_CALLOUTS, [{ seat: 0, text: 'Asha threw 4.' }]).callouts).toEqual([]);
  });
});
