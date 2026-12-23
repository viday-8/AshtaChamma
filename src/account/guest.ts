/**
 * A guest has no account, so the game gives them a name for this device: an animal and a number, like "Tiger 482".
 * It is made once and kept, so it does not change on every visit. It is only a label: it is not a username and cannot be searched.
 */
const KEY = 'chintapikkala.guestName';
const ANIMALS = ['Tiger', 'Peacock', 'Parrot', 'Lion', 'Elephant', 'Koel', 'Deer', 'Eagle', 'Panda', 'Dolphin', 'Falcon', 'Otter', 'Cheetah', 'Swan', 'Rabbit', 'Monkey'];

export function guestName(): string {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved) return saved;
    const made = `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]} ${100 + Math.floor(Math.random() * 900)}`;
    window.localStorage.setItem(KEY, made);
    return made;
  } catch {
    return 'Guest';
  }
}
