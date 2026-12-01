import { render, screen } from '@testing-library/react';
import App from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';

describe('Phase 0 shell', () => {
  it('shows the English and Telugu title', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /Chintapikkala Aata/ })).toBeInTheDocument();
    expect(screen.getByText('చింతపిక్కల ఆట')).toBeInTheDocument();
  });
});

describe('ErrorBoundary', () => {
  it('shows a recovery screen instead of crashing when a child throws', () => {
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Boom = () => {
      throw new Error('kaboom');
    };
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    silence.mockRestore();
  });

  it('renders children normally when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>all good</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('all good')).toBeInTheDocument();
  });
});
