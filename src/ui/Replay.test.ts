import { MAX_REPLAY_FRAMES, recordFrame, type ReplayFrame } from './Replay';
import type { Coin } from '../game/types';

const coin = (pathIndex: number): Coin => ({ id: 's0-c0', seat: 0, state: 'ON_BOARD', pathIndex });

describe('Replay recording', () => {
  it('keeps a step only when the coins moved', () => {
    let frames: ReplayFrame[] = [];
    frames = recordFrame(frames, [coin(0)], 'a', 0);
    frames = recordFrame(frames, [coin(0)], 'b', 0); // same positions: not a new step
    frames = recordFrame(frames, [coin(3)], 'c', 0);
    expect(frames.map((f) => f.caption)).toEqual(['a', 'c']);
  });

  it('never grows past the limit, dropping the oldest steps', () => {
    let frames: ReplayFrame[] = [];
    for (let i = 0; i < MAX_REPLAY_FRAMES + 50; i++) frames = recordFrame(frames, [coin(i)], String(i), 0);
    expect(frames).toHaveLength(MAX_REPLAY_FRAMES);
    expect(frames[frames.length - 1].caption).toBe(String(MAX_REPLAY_FRAMES + 49));
  });
});
