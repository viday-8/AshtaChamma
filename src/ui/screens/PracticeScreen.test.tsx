import { fireEvent, render, screen } from '@testing-library/react';
import { PracticeScreen } from './PracticeScreen';

function setup() {
  return render(<PracticeScreen onBack={() => {}} onGuide={() => {}} onStart={() => {}} />);
}

describe('Practice lessons', () => {
  it('the first lesson throws the seeds and unlocks Next', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Throw' }));
    expect(screen.getByText(/You threw/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('every other lesson can be finished by tapping the glowing coin, and Try again resets it', () => {
    const { container } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Throw' }));
    for (let lesson = 2; lesson <= 6; lesson++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByText(new RegExp(`Lesson ${lesson} of 6`))).toBeInTheDocument();
      const next = screen.getByRole('button', { name: lesson === 6 ? 'Start playing' : 'Next' });
      expect(next).toBeDisabled();
      const coin = container.querySelector('.coin.is-legal');
      expect(coin, `lesson ${lesson} has a coin to tap`).not.toBeNull();
      fireEvent.click(coin!);
      expect(next).toBeEnabled();
      if (lesson === 3) {
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
        fireEvent.click(container.querySelector('.coin.is-legal')!);
      }
    }
  });
});
