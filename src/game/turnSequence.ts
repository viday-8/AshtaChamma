/**
 * Which of this turn's throws have been used. Numbers can be used in any order, so each waiting
 * number is matched to a thrown number of the same value. A throw is used when no waiting number
 * is left to match it. (Assuming the first throws were used would mark the wrong number as used.)
 */
export function usedThrows(turnThrows: readonly number[], pending: readonly number[]): boolean[] {
  const waiting = [...pending];
  return turnThrows.map((value) => {
    const at = waiting.indexOf(value);
    if (at >= 0) {
      waiting.splice(at, 1);
      return false;
    }
    return true;
  });
}
