import { fireEvent, render, screen } from '@testing-library/react';
import { GameSettingsSheet } from './GameSettingsSheet';
import { getLanguage, setLanguage } from '../i18n';
import { loadSettings } from '../persist/store';

afterEach(() => {
  setLanguage('en');
  window.localStorage.clear();
});

describe('Language in the middle of a game', () => {
  it('previews at once, is kept on Save, and is put back on Cancel', () => {
    const onChanged = vi.fn();
    const { unmount } = render(<GameSettingsSheet onClose={() => {}} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'తెలుగు' }));
    expect(getLanguage()).toBe('te');
    fireEvent.click(screen.getByRole('button', { name: 'రద్దు' }));
    expect(getLanguage()).toBe('en');
    unmount();

    render(<GameSettingsSheet onClose={() => {}} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'हिन्दी' }));
    fireEvent.click(screen.getByRole('button', { name: 'सहेजें' }));
    expect(loadSettings().language).toBe('hi');
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ language: 'hi' }));
  });
});
