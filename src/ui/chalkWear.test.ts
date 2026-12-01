import { edgeKey, wearEdges, type EdgeWear } from './chalkWear';

describe('Chalk wear', () => {
  it('names the chalk segment between two neighbouring cells', () => {
    expect(edgeKey('A1', 'B1')).toBe('v1-0'); // grid line 1 (between A and B), row 1
    expect(edgeKey('B1', 'A1')).toBe('v1-0');
    expect(edgeKey('D1', 'D2')).toBe('h1-3'); // grid line 1 (below row 1), column D
    expect(edgeKey('C3', 'D4')).toBeNull(); // diagonal: no shared segment
  });

  it('fades a segment by 5% per crossing', () => {
    let w = wearEdges({}, ['v1-0']);
    expect(w['v1-0'].fade).toBe(0.95);
    w = wearEdges(w, ['v1-0', 'v1-0']);
    expect(w['v1-0'].fade).toBe(0.85);
  });

  it('redraws the segment to full at 50%', () => {
    let w: Record<string, EdgeWear> = {};
    for (let i = 0; i < 9; i++) w = wearEdges(w, ['h1-1']);
    expect(w['h1-1']).toEqual({ fade: 0.55, redraw: 0 });
    w = wearEdges(w, ['h1-1']); // reaches 50%: drawn again
    expect(w['h1-1']).toEqual({ fade: 1, redraw: 1 });
  });
});
