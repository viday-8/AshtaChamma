import { useSyncExternalStore } from 'react';
import { isSoundEnabled, onSoundChange } from './sound';

/** True while the Sound switch is on; the screen updates the moment it is turned off or on. */
export function useSoundOn(): boolean {
  return useSyncExternalStore(onSoundChange, isSoundEnabled, () => true);
}
