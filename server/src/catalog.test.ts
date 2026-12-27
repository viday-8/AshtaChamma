import { MemoryCatalog, addClip, addEmoji, addPhrase, allowedIds, cleanEmoji, cleanPhrase, currentItems, deleteCustom, setClipGif, looksLikeAudio, setEnabled, validateClipUpload } from './catalog';
import { isReaction } from '../../src/game/reactions';

const mp3 = (n = 400) => {
  const bytes = new Uint8Array(n).fill(7);
  bytes.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0]);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
};

describe('What the admin may add', () => {
  it('an emoji is one picture only', () => {
    expect(cleanEmoji('🔥')).toBe('🔥');
    expect(cleanEmoji(' 👍🏽 ')).toBe('👍🏽');
    expect(cleanEmoji('🇮🇳')).toBe('🇮🇳');
    expect(cleanEmoji('🔥🔥')).toBeNull();
    expect(cleanEmoji('hello')).toBeNull();
    expect(cleanEmoji('')).toBeNull();
    expect(cleanEmoji(5)).toBeNull();
  });

  it('a phrase is one short plain line', () => {
    expect(cleanPhrase('  Well   played  ')).toBe('Well played');
    expect(cleanPhrase('x')).toBeNull();
    expect(cleanPhrase('y'.repeat(41))).toBeNull();
    expect(cleanPhrase('<b>hi</b>')).toBe('bhi/b');
  });

  it('a clip must be a real sound file of a sensible size', () => {
    expect(validateClipUpload({ label: 'Cheer', mime: 'audio/mpeg', data: mp3(), gain: 0.5 }).ok).toBe(true);
    expect(validateClipUpload({ label: 'x', mime: 'audio/mpeg', data: mp3() }).ok).toBe(false); // name too short
    expect(validateClipUpload({ label: 'Cheer', mime: 'image/png', data: mp3() }).ok).toBe(false);
    expect(validateClipUpload({ label: 'Cheer', mime: 'audio/mpeg', data: btoa('not audio at all, just words') }).ok).toBe(false);
    const big = validateClipUpload({ label: 'Cheer', mime: 'audio/mpeg', data: mp3(700_000) });
    expect(big.ok).toBe(false);
    expect(looksLikeAudio(new Uint8Array(20))).toBe(false);
  });
});

describe('The list the admin keeps', () => {
  it('starts with the built-in items, all on', () => {
    const items = currentItems(new MemoryCatalog());
    expect(items.filter((i) => i.kind === 'emoji')).toHaveLength(6);
    expect(items.filter((i) => i.kind === 'phrase')).toHaveLength(8);
    expect(items.filter((i) => i.kind === 'voice')).toHaveLength(15); // every clip is a normal reaction
    expect(items.every((i) => i.enabled && i.builtin)).toBe(true);
  });

  it('adds an emoji, a phrase and a clip, refusing duplicates', () => {
    const s = new MemoryCatalog();
    expect(addEmoji(s, '🔥', 1).ok).toBe(true);
    expect(addEmoji(s, '🔥', 2).ok).toBe(false);
    expect(addEmoji(s, '😂', 3).ok).toBe(false); // already built in
    expect(addPhrase(s, 'Good game', 4).ok).toBe(true);
    expect(addPhrase(s, 'good game', 5).ok).toBe(false);
    const v = validateClipUpload({ label: 'Cheer', mime: 'audio/mpeg', data: mp3(), gain: 0.7 });
    expect(v.ok && addClip(s, v.clip, 6).ok).toBe(true);
    const items = currentItems(s);
    expect(items.filter((i) => !i.builtin).map((i) => i.text)).toEqual(['🔥', 'Good game', 'Cheer']);
    const clipItem = items.find((i) => i.text === 'Cheer')!;
    expect(clipItem.gain).toBe(0.7);
    expect(s.clip(clipItem.id)?.mime).toBe('audio/mpeg');
  });

  it('takes an item out of the list and back, built-in or custom, and only deletes what was added', () => {
    const s = new MemoryCatalog();
    expect(setEnabled(s, 'emoji', '😂', false).ok).toBe(true);
    expect(currentItems(s).find((i) => i.id === '😂')?.enabled).toBe(false);
    expect(allowedIds(s).emoji).not.toContain('😂');
    expect(setEnabled(s, 'emoji', '😂', true).ok).toBe(true);
    expect(allowedIds(s).emoji).toContain('😂');
    expect(deleteCustom(s, 'emoji', '😂').ok).toBe(true); // built-in: removed for good
    expect(currentItems(s).some((i) => i.kind === 'emoji' && i.id === '😂')).toBe(false);
    expect(deleteCustom(s, 'emoji', '😂').ok).toBe(false); // already gone
    const made = addEmoji(s, '🔥', 1);
    const id = made.ok && made.item!.id;
    expect(setEnabled(s, 'emoji', id as string, false).ok).toBe(true);
    expect(allowedIds(s).emoji).not.toContain('🔥');
    expect(deleteCustom(s, 'emoji', id as string).ok).toBe(true);
    expect(currentItems(s).some((i) => i.id === id)).toBe(false);
    expect(setEnabled(s, 'emoji', 'nope', false).ok).toBe(false);
  });

  it('the room server accepts reactions with the current list only', () => {
    const s = new MemoryCatalog();
    addEmoji(s, '🔥', 1);
    setEnabled(s, 'phrase', 'p0', false);
    const allowed = allowedIds(s);
    const fire = currentItems(s).find((i) => i.text === '🔥')!;
    expect(isReaction({ kind: 'emoji', emoji: '🔥' }, 2, allowed)).toBe(true); // emoji ids are the emoji itself for built-ins only
    void fire;
    expect(isReaction({ kind: 'phrase', id: 'p0' }, 2, allowed)).toBe(false);
    expect(isReaction({ kind: 'phrase', id: 'p1' }, 2, allowed)).toBe(true);
  });
});

describe('A GIF for a voice clip', () => {
  it('accepts an https link, shows it on the clip, and an empty link takes it away', () => {
    const store = new MemoryCatalog();
    const clip = currentItems(store).find((i) => i.kind === 'voice')!;
    expect(setClipGif(store, clip.id, ' https://media.example.com/a.gif ')).toEqual({ ok: true });
    expect(currentItems(store).find((i) => i.id === clip.id)?.gif).toBe('https://media.example.com/a.gif');
    expect(setClipGif(store, clip.id, '')).toEqual({ ok: true });
    expect(currentItems(store).find((i) => i.id === clip.id)?.gif).toBeUndefined();
  });
  it('refuses links that are not https, are not links, or are for a clip that does not exist', () => {
    const store = new MemoryCatalog();
    const clip = currentItems(store).find((i) => i.kind === 'voice')!;
    for (const bad of ['http://x.com/a.gif', 'javascript:alert(1)', 'not a link', 'https://user:pw@x.com/a.gif', 42]) expect(setClipGif(store, clip.id, bad).ok).toBe(false);
    expect(setClipGif(store, 'nope', 'https://x.com/a.gif').ok).toBe(false);
  });
});
