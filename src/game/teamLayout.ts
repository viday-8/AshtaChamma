/**
 * Team Up layout (PRD section 4.5). Team Up always plays on the 4-seat board: there are four team
 * slots, one per seat. Players are split into the slots automatically, and each slot holds up to
 * `teamSize` players. A slot with no players is an empty seat. Team gameplay rules are still
 * pending, so this file only describes who is in which team.
 */

/** Team Up: at least 3 players, and at least 2 teams (each team has 1 to 4 players). */
export const MIN_TEAM_PLAYERS = 3;
export const MAX_TEAM_PLAYERS = 8;
export const MIN_TEAMS = 2;
export const TEAM_SLOTS = 4;
export const MIN_TEAM_SIZE = 1;
export const MAX_TEAM_SIZE = 4;

export interface TeamLayout {
  /** Most players one team slot can hold. */
  teamSize: number;
  /** Player indices (0 to total-1) in each of the four slots. Empty slots are []. */
  slots: number[][];
}

/** Why a total and team size cannot be set up, or an empty list when they can. */
export function teamSetupProblems(total: number, teamSize: number): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(total) || total < MIN_TEAM_PLAYERS || total > MAX_TEAM_PLAYERS) {
    problems.push(`Team Up needs ${MIN_TEAM_PLAYERS} to ${MAX_TEAM_PLAYERS} players.`);
  }
  if (!Number.isInteger(teamSize) || teamSize < MIN_TEAM_SIZE || teamSize > MAX_TEAM_SIZE) {
    problems.push(`Players per team must be ${MIN_TEAM_SIZE} to ${MAX_TEAM_SIZE}.`);
  }
  if (problems.length === 0 && total > teamSize * TEAM_SLOTS) {
    problems.push(`${total} players do not fit in ${TEAM_SLOTS} teams of ${teamSize}. Pick a bigger team size.`);
  }
  if (problems.length === 0) {
    const teams = Math.ceil(total / teamSize);
    if (teams < MIN_TEAMS) {
      problems.push(`Team Up needs at least ${MIN_TEAMS} teams. Pick a smaller team size.`);
    }
  }
  return problems;
}

/**
 * Splits players into the team slots in order: the first `teamSize` players go to slot 1, the
 * next `teamSize` to slot 2, and so on. A short last team is fine: 3 players in teams of 2 give
 * [2, 1, empty, empty].
 */
export function autoSplit(total: number, teamSize: number): TeamLayout {
  const slots: number[][] = Array.from({ length: TEAM_SLOTS }, () => []);
  for (let p = 0; p < total; p++) {
    slots[Math.floor(p / teamSize)]?.push(p);
  }
  return { teamSize, slots };
}

/** Checks that every player is in exactly one slot, and no slot is over its size. */
export function teamLayoutProblems(layout: TeamLayout, total: number): string[] {
  const problems: string[] = [];
  if (layout.slots.length !== TEAM_SLOTS) problems.push(`A layout has ${TEAM_SLOTS} team slots.`);
  const seen = layout.slots.flat();
  if (seen.length !== total || new Set(seen).size !== total) {
    problems.push('Every player must be in exactly one team.');
  }
  if (layout.slots.some((s) => s.length > layout.teamSize)) {
    problems.push(`No team can hold more than ${layout.teamSize} players.`);
  }
  return problems;
}

/**
 * Moves one player to another team slot (drag and drop). Returns the new layout, or null when that
 * slot is full. Moving to the slot the player is already in changes nothing.
 */
export function movePlayer(layout: TeamLayout, player: number, toSlot: number): TeamLayout | null {
  if (toSlot < 0 || toSlot >= TEAM_SLOTS) return null;
  const from = layout.slots.findIndex((s) => s.includes(player));
  if (from < 0) return null;
  if (from === toSlot) return layout;
  if (layout.slots[toSlot].length >= layout.teamSize) return null;
  const slots = layout.slots.map((s, i) => {
    if (i === from) return s.filter((p) => p !== player);
    if (i === toSlot) return [...s, player];
    return s;
  });
  return { teamSize: layout.teamSize, slots };
}

/** The slots that have players, in seat order: these are the teams that play. */
export function teamsInUse(layout: TeamLayout): number[] {
  return layout.slots.map((s, i) => (s.length > 0 ? i : -1)).filter((i) => i >= 0);
}
