import { MemoryCatalog, addClip, addEmoji, addPhrase, allowedIds, cleanEmoji, cleanPhrase, currentItems, deleteCustom, saveClipGif, smallerVersions, GIF_MAX_BYTES, looksLikeAudio, setEnabled, validateClipUpload } from './catalog';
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

const GIF_BYTES = new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 0, 0, 0, 59]);
/** A fake web: pages by address, pictures by address. */
function web(pages: Record<string, string>, pictures: Record<string, { type: string; bytes: Uint8Array }>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (pictures[url]) return new Response(pictures[url].bytes, { status: 200, headers: { 'content-type': pictures[url].type } });
    if (pages[url] !== undefined) return new Response(pages[url], { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response('nope', { status: 404 });
  }) as unknown as typeof fetch;
}
const og = (u: string) => `<html><head><meta class="dynamic" property="og:image" content="${u}"></head></html>`;
const aClip = (store: MemoryCatalog) => currentItems(store).find((i) => i.kind === 'voice')!;

describe('Small GIF versions', () => {
  it('finds the small versions of Tenor and Giphy GIFs, and nothing for other places', () => {
    expect(smallerVersions('https://media1.tenor.com/m/U8Z8CEC6hHkAAAAC/iamhemuk-xhk.gif')).toEqual([
      'https://media.tenor.com/U8Z8CEC6hHkAAAA1/iamhemuk-xhk.webp',
      'https://media.tenor.com/U8Z8CEC6hHkAAAAM/iamhemuk-xhk.gif',
    ]);
    expect(smallerVersions('https://media2.giphy.com/media/abc123XYZ/giphy.gif')).toEqual(['https://i.giphy.com/media/abc123XYZ/200w.gif']);
    expect(smallerVersions('https://example.com/a.gif')).toEqual([]);
  });
  it('keeps the smallest version that downloads, falls back to the next, then to the original', async () => {
    const big = new Uint8Array(1_500_000);
    const small = new Uint8Array([82, 73, 70, 70, 1, 2, 3]);
    const store = new MemoryCatalog();
    const clip = aClip(store);
    const orig = 'https://media1.tenor.com/m/ZZZAAAAC/cat.gif';
    // The smallest (webp) works: that one is kept
    await saveClipGif(store, clip.id, orig, web({}, { [orig]: { type: 'image/gif', bytes: big }, 'https://media.tenor.com/ZZZAAAA1/cat.webp': { type: 'image/webp', bytes: small }, 'https://media.tenor.com/ZZZAAAAM/cat.gif': { type: 'image/gif', bytes: new Uint8Array(9) } }));
    expect(store.gifData(clip.id)).toMatchObject({ mime: 'image/webp' });
    // The webp is missing: the small GIF is kept
    await saveClipGif(store, clip.id, orig, web({}, { [orig]: { type: 'image/gif', bytes: big }, 'https://media.tenor.com/ZZZAAAAM/cat.gif': { type: 'image/gif', bytes: small } }));
    expect(store.gifData(clip.id)?.data.length).toBe(small.length);
    // No small version at all: the original is kept (it is under the limit)
    await saveClipGif(store, clip.id, orig, web({}, { [orig]: { type: 'image/gif', bytes: new Uint8Array(1000) } }));
    expect(store.gifData(clip.id)?.data.length).toBe(1000);
  });
});

describe('A GIF for a voice clip: downloaded once and kept', () => {
  it('opens a Tenor page link, downloads the picture, keeps it, and the clip points at the kept copy', async () => {
    const store = new MemoryCatalog();
    const clip = aClip(store);
    const fetcher = web({ 'https://tenor.com/view/cat-gif-1': og('https://media1.tenor.com/m/AAA/cat.gif') }, { 'https://media1.tenor.com/m/AAA/cat.gif': { type: 'image/gif', bytes: GIF_BYTES } });
    expect((await saveClipGif(store, clip.id, 'https://tenor.com/view/cat-gif-1', fetcher)).ok).toBe(true);
    expect(currentItems(store).find((i) => i.id === clip.id)?.gif).toMatch(new RegExp(`^/api/catalog/gif/${clip.id}\\?v=\\d+$`));
    expect(store.gifData(clip.id)).toMatchObject({ mime: 'image/gif' });
    expect(store.gifData(clip.id)?.data).toEqual(GIF_BYTES);
  });
  it('treats a short tenor.com/xxxx.gif link as a page (it leads to the picture), like the one in the wild', async () => {
    const store = new MemoryCatalog();
    const clip = aClip(store);
    const fetcher = web({ 'https://tenor.com/hl54UdxgW7p.gif': og('https://media1.tenor.com/m/BBB/x.gif') }, { 'https://media1.tenor.com/m/BBB/x.gif': { type: 'image/gif', bytes: GIF_BYTES } });
    expect((await saveClipGif(store, clip.id, 'https://tenor.com/hl54UdxgW7p.gif', fetcher)).ok).toBe(true);
    expect(store.gifData(clip.id)).not.toBeNull();
  });
  it('downloads a direct picture link as it is, and an empty link removes the GIF', async () => {
    const store = new MemoryCatalog();
    const clip = aClip(store);
    const fetcher = web({}, { 'https://media.tenor.com/x/y.gif': { type: 'image/gif', bytes: GIF_BYTES } });
    expect((await saveClipGif(store, clip.id, 'https://media.tenor.com/x/y.gif', fetcher)).ok).toBe(true);
    expect((await saveClipGif(store, clip.id, '', fetcher)).ok).toBe(true);
    expect(store.gifData(clip.id)).toBeNull();
    expect(currentItems(store).find((i) => i.id === clip.id)?.gif).toBeUndefined();
  });
  it('refuses: not https, not a link, other sites\' pages, not a picture, too big, unknown clip', async () => {
    const store = new MemoryCatalog();
    const clip = aClip(store);
    const fetcher = web({ 'https://evil.example.com/page': '<html></html>' }, {
      'https://media.tenor.com/x/notpic.gif': { type: 'text/html', bytes: GIF_BYTES },
      'https://media.tenor.com/x/huge.gif': { type: 'image/gif', bytes: new Uint8Array(GIF_MAX_BYTES + 1) },
    });
    for (const bad of ['http://x.com/a.gif', 'javascript:alert(1)', 'not a link', 'https://user:pw@x.com/a.gif', 42, 'https://evil.example.com/page', 'https://media.tenor.com/x/notpic.gif', 'https://media.tenor.com/x/huge.gif', 'https://tenor.com/view/none-gif-9']) {
      expect((await saveClipGif(store, clip.id, bad, fetcher)).ok).toBe(false);
    }
    expect((await saveClipGif(store, 'nope', 'https://media.tenor.com/x/y.gif', fetcher)).ok).toBe(false);
    expect(store.gifData(clip.id)).toBeNull();
  });
});
