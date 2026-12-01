import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { BoardPreviewScreen } from './ui/screens/InfoScreens';

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Screens from home to a game', () => {
  it('start game → setup → first throw shows a movable coin', async () => {
    // 0.4 gives seven cream faces: a power throw, so the player throws again.
    vi.spyOn(Math, 'random').mockReturnValue(0.4);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));

    expect(await screen.findByRole('button', { name: 'Throw' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Throw' }));
    // The numbers show once the seeds have settled (about 2.4 seconds).
    expect((await screen.findAllByText(/throws again/, {}, { timeout: 4000 })).length).toBeGreaterThan(0);
  });

  it('the bot count follows the number of human players', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(screen.getByText(/Bot players:/)).toHaveTextContent('Bot players: 1');
    fireEvent.change(screen.getByLabelText('Human players'), { target: { value: '2' } });
    expect(screen.getByText(/Bot players:/)).toHaveTextContent('Bot players: 0');
  });

  it('Team Up shows "Rules pending" and cannot start a game', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Team Up/ }));
    expect(screen.getByText('Rules pending.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled();
  });

  it('the error screen appears on a deliberate crash', () => {
    render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Test the error screen/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
  });
});

describe('Board and routes preview', () => {
  it('draws Player 1\'s route with 47 numbered cells and passes the route check', () => {
    render(<BoardPreviewScreen onBack={() => {}} />);
    expect(screen.getByText(/Route check: OK, 47 cells/)).toBeInTheDocument();
    expect(screen.getByText('47', { selector: 'text' })).toBeInTheDocument();
    expect(screen.getByText(/transcribed from the image/)).toBeInTheDocument();
  });
});
