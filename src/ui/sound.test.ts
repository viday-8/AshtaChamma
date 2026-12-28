import { applyFeedbackSettings, isSoundEnabled, play, playClip } from './sound';

describe('Game sounds', () => {
  it('never throw when the browser has no audio', () => {
    applyFeedbackSettings({ sound: true, vibration: true });
    expect(() => {
      play('seeds');
      play('kill', 0.2);
    }).not.toThrow();
  });

  it('follow the Sound and Vibration switches', () => {
    applyFeedbackSettings({ sound: false, vibration: false });
    expect(isSoundEnabled()).toBe(false);
    applyFeedbackSettings({});
    expect(isSoundEnabled()).toBe(true);
  });

  it('buzz the phone on a kill only when vibration is on', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    applyFeedbackSettings({ sound: false, vibration: true });
    play('kill');
    expect(vibrate).toHaveBeenCalledTimes(1);
    applyFeedbackSettings({ sound: false, vibration: false });
    play('kill');
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});

describe('Voice clips and their pictures', () => {
  it('tell the picture to start at once when no sound will play', () => {
    applyFeedbackSettings({ sound: false, vibration: false });
    let started = 0;
    playClip('anything', 0, undefined, 'queue', () => { started += 1; });
    expect(started).toBe(1);
  });
});
