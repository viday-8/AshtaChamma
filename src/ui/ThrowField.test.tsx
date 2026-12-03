import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { ThrowField } from './ThrowField';
import { buildSeedLayout } from './throwLayout';

const faces = [true, false, true, false, true, false, true];

describe('The seed toss', () => {
  it('plays once when the field appears, and not again when the seeds are moved', () => {
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    const seeds = buildSeedLayout(faces);
    const { rerender } = render(<ThrowField seeds={seeds} value={4} kind="normal" viewBox="0 0 100 100" />);
    const afterMount = frame.mock.calls.length;
    expect(afterMount).toBeGreaterThan(0);

    // The turn passes or the board turns: the seeds get new positions (a new array), but the throw is the same.
    rerender(<ThrowField seeds={buildSeedLayout(faces)} value={4} kind="normal" viewBox="0 0 100 100" />);
    expect(frame.mock.calls.length).toBe(afterMount);
    frame.mockRestore();
  });
});
