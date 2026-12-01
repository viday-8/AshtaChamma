import type { GameConfig } from './types';

export function nextSeat(config: GameConfig, from: number): number {
  return (from + 1) % config.seats.length;
}

export function isHumanSeat(config: GameConfig, seat: number): boolean {
  return config.seats[seat]?.kind === 'human';
}

export function humanSeatCount(config: GameConfig): number {
  return config.seats.filter((s) => s.kind === 'human').length;
}

/**
 * The pass-device screen appears when the next seat is a human who is not the
 * human who just played, on a device shared by more than one human.
 */
export function needsPassDevice(
  config: GameConfig,
  next: number,
  lastHumanSeat: number | null,
): boolean {
  return (
    config.passDevice &&
    humanSeatCount(config) > 1 &&
    isHumanSeat(config, next) &&
    next !== lastHumanSeat
  );
}
