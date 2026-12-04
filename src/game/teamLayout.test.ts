import { autoSplit, movePlayer, teamLayoutProblems, teamSetupProblems, teamsInUse } from './teamLayout';

describe('Team Up setup limits', () => {
  it('3 to 8 players, teams of 1 to 4', () => {
    expect(teamSetupProblems(3, 1)).toEqual([]);
    expect(teamSetupProblems(8, 2)).toEqual([]);
    expect(teamSetupProblems(9, 4)).not.toEqual([]);
    expect(teamSetupProblems(2, 1)).not.toEqual([]); // a 2-player game is 1:1, not a team game
    expect(teamSetupProblems(4, 5)).not.toEqual([]);
  });

  it('there are 2 to 4 teams: a team size that leaves one team is refused', () => {
    expect(teamSetupProblems(3, 2)).toEqual([]); // teams of 2 and 1: two teams
    expect(teamSetupProblems(3, 3)).not.toEqual([]); // all in one team
    expect(teamSetupProblems(5, 4)).toEqual([]); // a team of 4 and a team of 1: two teams
  });

  it('the players must fit in four teams', () => {
    expect(teamSetupProblems(5, 1)).not.toEqual([]); // five single-player teams: only four seats
    expect(teamSetupProblems(4, 1)).toEqual([]);
    expect(teamSetupProblems(8, 2)).toEqual([]);
  });
});

describe('Automatic split', () => {
  it('3 players in teams of 2: one full team and one team with a single player', () => {
    const l = autoSplit(3, 2);
    expect(l.slots).toEqual([[0, 1], [2], [], []]);
    expect(teamsInUse(l)).toEqual([0, 1]);
    expect(teamLayoutProblems(l, 3)).toEqual([]);
  });

  it('6 players in teams of 2 make three teams of 2', () => {
    expect(autoSplit(6, 2).slots).toEqual([[0, 1], [2, 3], [4, 5], []]);
  });

  it('8 players in teams of 2 fill all four slots', () => {
    const l = autoSplit(8, 2);
    expect(teamsInUse(l)).toEqual([0, 1, 2, 3]);
    expect(teamLayoutProblems(l, 8)).toEqual([]);
  });

  it('5 players in teams of 2: 2, 2 and 1', () => {
    expect(autoSplit(5, 2).slots).toEqual([[0, 1], [2, 3], [4], []]);
  });
});

describe('Moving a player between teams', () => {
  it('a player can be dropped into any team with room', () => {
    const l = autoSplit(3, 2);
    const moved = movePlayer(l, 0, 1); // player 0 moves into the single-player team
    expect(moved?.slots).toEqual([[1], [2, 0], [], []]);
    expect(teamLayoutProblems(moved!, 3)).toEqual([]);
  });

  it('a full team cannot take another player', () => {
    const l = autoSplit(4, 2);
    expect(movePlayer(l, 0, 1)).toBeNull();
  });

  it('a player can move into an empty seat, so one team can stand alone', () => {
    const l = autoSplit(3, 2);
    expect(movePlayer(l, 2, 2)?.slots).toEqual([[0, 1], [], [2], []]);
  });
});
