import {
  CATALOG_LIMITS,
  CUSTOM_ID,
  allowedFrom,
  builtinItems,
  type AllowedIds,
  type CatalogItem,
  type CatalogKind,
} from '../../src/net/catalogTypes';
import { NO_SITE_THEME, cleanSiteTheme, themeForEveryone, type SiteThemeState } from '../../src/net/siteTheme';

/* ───────── Checking what the admin adds. The server never trusts the page. ───────── */

/** One emoji (a single picture, which may be made of several parts, like a flag or a skin tone). */
export function cleanEmoji(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text.length === 0 || text.length > 24) return null;
  const parts = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)] : [text];
  if (parts.length !== 1) return null;
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text) ? text : null;
}

/** A quick phrase: one line of ordinary text, 2 to 40 characters. */
export function cleanPhrase(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return text.length >= CATALOG_LIMITS.phraseMin && text.length <= CATALOG_LIMITS.phraseMax ? text : null;
}

export function cleanLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, CATALOG_LIMITS.labelMax);
  return text.length >= 2 ? text : null;
}

const AUDIO_TYPES = ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'];

/** Do these first bytes look like a sound file (not a picture or a program renamed to .mp3)? */
export function looksLikeAudio(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length < 12) return false;
  if (ascii(0, 3) === 'ID3') return true; // mp3 with a tag
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return true; // mp3 / aac frame
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return true; // wav
  if (ascii(0, 4) === 'OggS') return true; // ogg
  if (ascii(4, 8) === 'ftyp') return true; // m4a / mp4
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return true; // webm
  return false;
}

export interface ClipUpload {
  label: string;
  mime: string;
  data: Uint8Array;
  gain: number;
  duration?: number;
}

export function validateClipUpload(raw: unknown): { ok: true; clip: ClipUpload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Choose an audio file.' };
  const r = raw as Record<string, unknown>;
  const label = cleanLabel(r.label);
  if (!label) return { ok: false, error: 'Give the clip a name (2 to 40 characters).' };
  const mime = typeof r.mime === 'string' ? r.mime.toLowerCase().split(';')[0].trim() : '';
  if (!AUDIO_TYPES.includes(mime)) return { ok: false, error: 'That file type is not supported. Use mp3, m4a, wav, ogg or webm.' };
  if (typeof r.data !== 'string' || r.data.length === 0) return { ok: false, error: 'The audio file is empty.' };
  let data: Uint8Array;
  try {
    const binary = atob(r.data);
    data = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return { ok: false, error: 'The audio file could not be read.' };
  }
  if (data.length > CATALOG_LIMITS.clipBytesMax) return { ok: false, error: `That clip is too big (at most ${Math.round(CATALOG_LIMITS.clipBytesMax / 1000)} KB). Use a shorter one.` };
  if (!looksLikeAudio(data)) return { ok: false, error: 'That does not look like an audio file.' };
  const gain = Number(r.gain);
  const duration = Number(r.duration);
  if (r.duration !== undefined && (!Number.isFinite(duration) || duration <= 0 || duration > CATALOG_LIMITS.maxClipSeconds)) {
    return { ok: false, error: `That clip must be at most ${CATALOG_LIMITS.maxClipSeconds} seconds long.` };
  }
  return { ok: true, clip: { label, mime, data, gain: Number.isFinite(gain) ? Math.min(4, Math.max(0.05, gain)) : 1, ...(Number.isFinite(duration) && duration > 0 ? { duration } : {}) } };
}

/* ───────── Where the admin's changes are kept ───────── */

export interface CustomRow {
  id: string;
  kind: CatalogKind;
  text: string;
  createdAt: number;
  gain: number | null;
  mime: string | null;
  duration?: number | null;
  trimStart?: number | null;
  trimEnd?: number | null;
  fadeInMs?: number | null;
  fadeOutMs?: number | null;
  volume?: number | null;
}

export interface CatalogStore {
  customs(): CustomRow[];
  addCustom(row: CustomRow, data?: Uint8Array): void;
  removeCustom(id: string): boolean;
  /** Ids (of built-in or custom items) the admin has taken out of the list. */
  disabled(): Set<string>;
  setDisabled(id: string, disabled: boolean): void;
  updateClipSettings(id: string, settings: ClipEditSettings): boolean;
  clipSettings(id: string): ClipEditSettings | null;
  clip(id: string): { mime: string; data: Uint8Array } | null;
  /** The site theme the admin chose, and whether everyone sees it. */
  siteTheme(): SiteThemeState;
  setSiteTheme(state: SiteThemeState): void;
  /** The GIF (a web link) that plays with a voice clip, by clip id. */
  /** Clip id -> the address the stored GIF is served at (with a version, so a new GIF is fetched fresh). */
  gifs(): Record<string, string>;
  /** Keeps the GIF itself (downloaded once), or removes it with null. */
  setGifData(id: string, gif: { mime: string; data: Uint8Array } | null): void;
  gifData(id: string): { mime: string; data: Uint8Array } | null;
  /** Links saved by an older version (the picture was only linked, not kept): to be downloaded and migrated. */
  legacyGifs?(): Record<string, string>;
  dropLegacyGif?(id: string): void;
}

export interface ClipEditSettings {
  duration: number;
  trimStart: number;
  trimEnd: number;
  fadeInMs: number;
  fadeOutMs: number;
  volume: number;
}

export class MemoryCatalog implements CatalogStore {
  private rows: CustomRow[] = [];
  private off = new Set<string>();
  private blobs = new Map<string, Uint8Array>();
  private builtinEdits = new Map<string, ClipEditSettings>();
  private theme: SiteThemeState = NO_SITE_THEME;
  private gifMap = new Map<string, { mime: string; data: Uint8Array; stamp: number }>();
  gifs() { return Object.fromEntries([...this.gifMap].map(([id, g]) => [id, gifPath(id, g.stamp)])); }
  setGifData(id: string, gif: { mime: string; data: Uint8Array } | null) { if (gif) this.gifMap.set(id, { ...gif, stamp: Date.now() }); else this.gifMap.delete(id); }
  gifData(id: string) { const g = this.gifMap.get(id); return g ? { mime: g.mime, data: g.data } : null; }
  siteTheme() {
    return this.theme;
  }
  setSiteTheme(state: SiteThemeState) {
    this.theme = state;
  }
  customs() {
    return this.rows;
  }
  addCustom(row: CustomRow, data?: Uint8Array) {
    this.rows.push(row);
    if (data) this.blobs.set(row.id, data);
  }
  removeCustom(id: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => r.id !== id);
    this.gifMap.delete(id);
    this.blobs.delete(id);
    this.off.delete(id);
    return this.rows.length < before;
  }
  disabled() {
    return this.off;
  }
  setDisabled(id: string, disabled: boolean) {
    if (disabled) this.off.add(id);
    else this.off.delete(id);
  }
  updateClipSettings(id: string, settings: ClipEditSettings) {
    const row = this.rows.find((item) => item.id === id && item.kind === 'voice');
    if (row) Object.assign(row, settings);
    else if (builtinItems().some((item) => item.kind === 'voice' && item.id === id)) this.builtinEdits.set(id, settings);
    else return false;
    return true;
  }
  clipSettings(id: string): ClipEditSettings | null {
    const row = this.rows.find((item) => item.id === id && item.kind === 'voice');
    if (row?.duration != null && row.trimStart != null && row.trimEnd != null && row.fadeInMs != null && row.fadeOutMs != null) return { duration: row.duration, trimStart: row.trimStart, trimEnd: row.trimEnd, fadeInMs: row.fadeInMs, fadeOutMs: row.fadeOutMs, volume: row.volume ?? 1 };
    return this.builtinEdits.get(id) ?? null;
  }
  clip(id: string) {
    const row = this.rows.find((r) => r.id === id);
    const data = this.blobs.get(id);
    return row && data && row.mime ? { mime: row.mime, data } : null;
  }
}

/** The whole list as it stands: the built-in items, then the admin's own, each marked on or off. */
export function currentItems(store: CatalogStore): CatalogItem[] {
  const off = store.disabled();
  const gifs = store.gifs();
  const custom = store.customs().map((c): CatalogItem => ({
    id: c.id,
    kind: c.kind,
    text: c.text,
    builtin: false,
    enabled: !off.has(c.id),
    ...(c.kind === 'voice' ? {
      gain: c.gain ?? 1,
      volume: c.volume ?? 1,
      ...(c.duration != null ? { duration: c.duration } : {}),
      ...(c.trimStart != null ? { trimStart: c.trimStart } : {}),
      ...(c.trimEnd != null ? { trimEnd: c.trimEnd } : {}),
      ...(c.fadeInMs != null ? { fadeInMs: c.fadeInMs } : {}),
      ...(c.fadeOutMs != null ? { fadeOutMs: c.fadeOutMs } : {}),
      ...(gifs[c.id] ? { gif: gifs[c.id] } : {}),
    } : {}),
  }));
  return [...builtinItems().filter((b) => !off.has(`removed:${b.kind}:${b.id}`)).map((b) => {
    const edits = b.kind === 'voice' ? store.clipSettings(b.id) : null;
    return { ...b, enabled: !off.has(`${b.kind}:${b.id}`), ...(edits ?? {}), ...(b.kind === 'voice' && gifs[b.id] ? { gif: gifs[b.id] } : {}) };
  }), ...custom];
}

export function newCustomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `c_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export type CatalogResult = { ok: true; item?: CatalogItem } | { ok: false; error: string };

export function addEmoji(store: CatalogStore, raw: unknown, now: number): CatalogResult {
  const emoji = cleanEmoji(raw);
  if (!emoji) return { ok: false, error: 'Add one emoji.' };
  const all = currentItems(store).filter((i) => i.kind === 'emoji');
  if (all.some((i) => i.text === emoji)) return { ok: false, error: 'That emoji is already in the list.' };
  if (all.length >= CATALOG_LIMITS.emojis) return { ok: false, error: `The list can hold ${CATALOG_LIMITS.emojis} emojis. Remove one first.` };
  const id = newCustomId();
  store.addCustom({ id, kind: 'emoji', text: emoji, createdAt: now, gain: null, mime: null });
  return { ok: true, item: { id, kind: 'emoji', text: emoji, builtin: false, enabled: true } };
}

export function addPhrase(store: CatalogStore, raw: unknown, now: number): CatalogResult {
  const text = cleanPhrase(raw);
  if (!text) return { ok: false, error: `Write a phrase of ${CATALOG_LIMITS.phraseMin} to ${CATALOG_LIMITS.phraseMax} characters.` };
  const all = currentItems(store).filter((i) => i.kind === 'phrase');
  if (all.some((i) => i.text.toLowerCase() === text.toLowerCase())) return { ok: false, error: 'That phrase is already in the list.' };
  if (all.length >= CATALOG_LIMITS.phrases) return { ok: false, error: `The list can hold ${CATALOG_LIMITS.phrases} phrases. Remove one first.` };
  const id = newCustomId();
  store.addCustom({ id, kind: 'phrase', text, createdAt: now, gain: null, mime: null });
  return { ok: true, item: { id, kind: 'phrase', text, builtin: false, enabled: true } };
}

export function addClip(store: CatalogStore, clip: ClipUpload, now: number): CatalogResult {
  const customClips = store.customs().filter((c) => c.kind === 'voice');
  if (customClips.length >= CATALOG_LIMITS.customClips) return { ok: false, error: `You can add ${CATALOG_LIMITS.customClips} clips. Delete one first.` };
  const id = newCustomId();
  const edit = { duration: clip.duration, trimStart: 0, trimEnd: clip.duration, fadeInMs: 10, fadeOutMs: 300 };
  store.addCustom({ id, kind: 'voice', text: clip.label, createdAt: now, gain: clip.gain, mime: clip.mime, ...edit }, clip.data);
  return { ok: true, item: { id, kind: 'voice', text: clip.label, builtin: false, enabled: true, gain: clip.gain, ...edit } };
}

export function updateClipSettings(store: CatalogStore, id: string, raw: unknown): CatalogResult {
  const row = store.customs().find((item) => item.id === id && item.kind === 'voice');
  const isBuiltin = builtinItems().some((item) => item.kind === 'voice' && item.id === id);
  if (!row && !isBuiltin) return { ok: false, error: 'That audio clip could not be found.' };
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const trimStart = Number(value.trimStart);
  const trimEnd = Number(value.trimEnd);
  const fadeInMs = Number(value.fadeInMs);
  const fadeOutMs = Number(value.fadeOutMs);
  const duration = Number(value.duration ?? row?.duration);
  const durationLimit = row ? CATALOG_LIMITS.maxClipSeconds : 120;
  if (!Number.isFinite(duration) || duration <= 0 || duration > durationLimit || !Number.isFinite(trimStart) || !Number.isFinite(trimEnd) || trimStart < 0 || trimEnd <= trimStart || trimEnd > duration) {
    return { ok: false, error: 'Choose a valid section of the audio clip.' };
  }
  if (![fadeInMs, fadeOutMs].every((ms) => Number.isFinite(ms) && ms >= 0 && ms <= 5000)) {
    return { ok: false, error: 'Fade lengths must be between 0 and 5 seconds.' };
  }
  const volume = Number(value.volume);
  if (!Number.isFinite(volume) || volume < 0 || volume > 2) return { ok: false, error: 'Volume must be between 0 and 200 percent.' };
  if (!store.updateClipSettings(id, { duration, trimStart, trimEnd, fadeInMs, fadeOutMs, volume })) {
    return { ok: false, error: 'Those clip settings could not be saved.' };
  }
  return { ok: true };
}

const GIF_CHUNK = 1_000_000;
/** The biggest picture kept (bytes). The small versions the GIF sites offer are a few hundred KB; a big original is refused. */
export const GIF_MAX_BYTES = 2_000_000;
export const gifPath = (id: string, stamp: number): string => `/api/catalog/gif/${id}?v=${stamp}`;

/** The sites whose normal page links (not picture links) we know how to open to find the GIF. */
const GIF_PAGE_HOSTS = /^(www\.)?(tenor\.com|giphy\.com|imgur\.com)$/;

/**
 * True when the link already points at a picture file (a GIF, WebP, PNG or JPEG). A short link on a GIF site such as
 * "tenor.com/abc123.gif" ends in .gif but is really a page that leads to the picture, so it does not count.
 */
export function isDirectImage(url: string): boolean {
  try {
    const u = new URL(url);
    if (GIF_PAGE_HOSTS.test(u.hostname)) return false;
    return /\.(gif|webp|png|jpe?g|apng)$/i.test(u.pathname) || /^(media\d*\.tenor\.com|c\.tenor\.com|media\d*\.giphy\.com|i\.giphy\.com|i\.imgur\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

/**
 * A pasted link may be a page ("tenor.com/view/…", "tenor.com/abc.gif") rather than the picture. For the known GIF sites, open
 * the page and take the picture address it advertises (og:image). Returns the picture link, or null if none could be found.
 */
export async function resolveGifUrl(url: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  if (isDirectImage(url)) return url;
  let host: string;
  try { host = new URL(url).hostname; } catch { return null; }
  if (!GIF_PAGE_HOSTS.test(host)) return null;
  try {
    const res = await fetcher(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; GameBot)', accept: 'text/html' }, redirect: 'follow' });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 400_000);
    const tag = html.match(/<meta[^>]+property=["']og:image["'][^>]*>/i)?.[0] ?? html.match(/<meta[^>]+name=["']twitter:image["'][^>]*>/i)?.[0];
    const found = tag?.match(/content=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g, '&');
    const clean = found ? cleanGifUrl(found) : null;
    return clean ?? null;
  } catch {
    return null;
  }
}

/**
 * Smaller copies of the same GIF, smallest first. Tenor and Giphy keep small versions of every GIF (about 200 pixels wide,
 * 10 to 20 times lighter than the original); a player sees the GIF in a box less than 200 pixels wide, so the small copy is
 * all that is kept. Returns nothing for pictures from other places.
 */
export function smallerVersions(picture: string): string[] {
  try {
    const u = new URL(picture);
    if (/^media\d*\.tenor\.com$/.test(u.hostname)) {
      // …/<id>AAAAC/<name>.gif is the full GIF. The same id ending AAAA1 is a small animated WebP, AAAAM a small GIF.
      const m = /^\/(?:m\/)?(.+)AAAA[A-Za-z0-9]\/([^/]+)\.[a-z0-9]+$/i.exec(u.pathname);
      if (m) return [`https://media.tenor.com/${m[1]}AAAA1/${m[2]}.webp`, `https://media.tenor.com/${m[1]}AAAAM/${m[2]}.gif`];
    }
    if (/^(media\d*|i)\.giphy\.com$/.test(u.hostname)) {
      const m = /^(\/media\/(?:v1\.[^/]+\/)?[A-Za-z0-9]+\/)[^/]+\.gif$/.exec(u.pathname);
      if (m) return [`https://i.giphy.com${m[1]}200w.gif`];
    }
  } catch { /* not a link */ }
  return [];
}

/** One picture, downloaded if it is a real image of an acceptable size. */
async function fetchPicture(url: string, fetcher: typeof fetch): Promise<{ ok: true; mime: string; data: Uint8Array } | { ok: false; error: string }> {
  try {
    const res = await fetcher(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; GameBot)', accept: 'image/*' }, redirect: 'follow' });
    if (!res.ok) return { ok: false, error: 'That picture could not be downloaded.' };
    const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(gif|webp|png|jpeg|apng)$/.test(mime)) return { ok: false, error: 'That link is not a picture.' };
    const tooBig = { ok: false as const, error: `That GIF is too big (over ${GIF_MAX_BYTES / 1_000_000} MB) and has no smaller version. Pick a lighter GIF.` };
    if (Number(res.headers.get('content-length') ?? 0) > GIF_MAX_BYTES) return tooBig;
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.length === 0) return { ok: false, error: 'That picture is empty.' };
    if (data.length > GIF_MAX_BYTES) return tooBig;
    return { ok: true, mime, data };
  } catch {
    return { ok: false, error: 'That picture could not be downloaded.' };
  }
}

/** Finds the picture behind a link and downloads it once, in its smallest available version. */
export async function downloadGif(url: string, fetcher: typeof fetch = fetch): Promise<{ ok: true; mime: string; data: Uint8Array } | { ok: false; error: string }> {
  const picture = await resolveGifUrl(url, fetcher);
  if (!picture) return { ok: false, error: 'No picture was found at that link. On Tenor, open the GIF and paste its page link, or right-click it and choose "Copy image address".' };
  for (const small of smallerVersions(picture)) {
    const got = await fetchPicture(small, fetcher);
    if (got.ok) return got;
  }
  return fetchPicture(picture, fetcher);
}

/** Adds a GIF to a voice clip: the link is opened, the picture downloaded and kept here. An empty link takes the GIF away. */
export async function saveClipGif(store: CatalogStore, id: string, raw: unknown, fetcher: typeof fetch = fetch): Promise<CatalogResult> {
  if (!currentItems(store).some((i) => i.kind === 'voice' && i.id === id)) return { ok: false, error: 'That audio clip could not be found.' };
  const url = cleanGifUrl(raw);
  if (url === undefined) return { ok: false, error: 'Paste a full https link to a GIF.' };
  if (url === null) { store.setGifData(id, null); return { ok: true }; }
  const got = await downloadGif(url, fetcher);
  if (!got.ok) return got;
  store.setGifData(id, { mime: got.mime, data: got.data });
  return { ok: true };
}

/** A link to a GIF (https), cleaned; an empty one means "no GIF"; undefined when it is not a usable link. */
export function cleanGifUrl(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return null;
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim();
  if (text.length > 600) return undefined;
  try {
    const u = new URL(text);
    if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** Takes an item out of the list (or puts it back). Works for built-in and custom items. */
export function setEnabled(store: CatalogStore, kind: CatalogKind, id: string, enabled: boolean): CatalogResult {
  const item = currentItems(store).find((i) => i.kind === kind && i.id === id);
  if (!item) return { ok: false, error: 'That item is not in the list.' };
  store.setDisabled(item.builtin ? `${kind}:${id}` : id, !enabled);
  return { ok: true };
}

/**
 * Deletes an item for good, built-in or added by the admin. A built-in item cannot leave the program, so it is
 * marked as removed and never listed again; an added one is erased with its audio.
 */
export function deleteCustom(store: CatalogStore, kind: CatalogKind, id: string): CatalogResult {
  if (!CUSTOM_ID.test(id)) {
    const builtin = builtinItems().some((b) => b.kind === kind && b.id === id) && !store.disabled().has(`removed:${kind}:${id}`);
    if (!builtin) return { ok: false, error: 'That item is not in the list.' };
    store.setDisabled(`removed:${kind}:${id}`, true);
    store.setDisabled(`${kind}:${id}`, false);
    store.setGifData(id, null);
    return { ok: true };
  }
  const row = store.customs().find((c) => c.id === id && c.kind === kind);
  if (!row) return { ok: false, error: 'That item is not in the list.' };
  store.removeCustom(id);
  return { ok: true };
}

export function allowedIds(store: CatalogStore): AllowedIds {
  return allowedFrom(currentItems(store));
}

/* ───────── The Durable Object ───────── */

class SqlCatalog implements CatalogStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS custom_items (id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL, gain REAL, mime TEXT, duration REAL, trim_start REAL, trim_end REAL, fade_in_ms REAL, fade_out_ms REAL, volume REAL, data BLOB)`);
    const columns = new Set(sql.exec('PRAGMA table_info(custom_items)').toArray().map((row) => row.name as string));
    for (const [name, type] of [['duration', 'REAL'], ['trim_start', 'REAL'], ['trim_end', 'REAL'], ['fade_in_ms', 'REAL'], ['fade_out_ms', 'REAL'], ['volume', 'REAL']] as const) {
      if (!columns.has(name)) sql.exec(`ALTER TABLE custom_items ADD COLUMN ${name} ${type}`);
    }
    sql.exec(`CREATE TABLE IF NOT EXISTS disabled_items (id TEXT PRIMARY KEY)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS clip_gifs (id TEXT NOT NULL, seq INTEGER NOT NULL, mime TEXT NOT NULL, stamp INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (id, seq))`);
    sql.exec(`CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS builtin_clip_settings (id TEXT PRIMARY KEY, duration REAL NOT NULL, trim_start REAL NOT NULL, trim_end REAL NOT NULL, fade_in_ms REAL NOT NULL, fade_out_ms REAL NOT NULL, volume REAL NOT NULL)`);
  }
  gifs(): Record<string, string> {
    return Object.fromEntries(this.sql.exec('SELECT id, stamp FROM clip_gifs WHERE seq = 0').toArray().map((r) => [String(r.id), gifPath(String(r.id), Number(r.stamp))]));
  }
  setGifData(id: string, gif: { mime: string; data: Uint8Array } | null): void {
    this.sql.exec('DELETE FROM clip_gifs WHERE id = ?', id);
    if (!gif) return;
    const stamp = Date.now();
    // A stored value may not be bigger than 2 MB, so a GIF is kept in pieces of about 1 MB.
    for (let seq = 0, at = 0; at < gif.data.length || seq === 0; seq += 1, at += GIF_CHUNK) {
      const part = gif.data.slice(at, at + GIF_CHUNK);
      this.sql.exec('INSERT INTO clip_gifs (id, seq, mime, stamp, data) VALUES (?, ?, ?, ?, ?)', id, seq, gif.mime, stamp, part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength));
    }
  }
  gifData(id: string): { mime: string; data: Uint8Array } | null {
    const rows = this.sql.exec('SELECT mime, data FROM clip_gifs WHERE id = ? ORDER BY seq', id).toArray();
    if (rows.length === 0) return null;
    const parts = rows.map((r) => new Uint8Array(r.data as ArrayBuffer));
    const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
    let at = 0;
    for (const x of parts) { out.set(x, at); at += x.length; }
    return { mime: String(rows[0].mime), data: out };
  }
  legacyGifs(): Record<string, string> {
    return Object.fromEntries(this.sql.exec("SELECT key, value FROM site_settings WHERE key LIKE 'gif:%'").toArray().map((r) => [String(r.key).slice(4), String(r.value)]));
  }
  dropLegacyGif(id: string): void {
    this.sql.exec('DELETE FROM site_settings WHERE key = ?', `gif:${id}`);
  }
  siteTheme(): SiteThemeState {
    const row = this.sql.exec("SELECT value FROM site_settings WHERE key = 'theme'").toArray()[0];
    try {
      return row ? cleanSiteTheme(JSON.parse(row.value as string)) : NO_SITE_THEME;
    } catch {
      return NO_SITE_THEME;
    }
  }
  setSiteTheme(state: SiteThemeState): void {
    this.sql.exec("INSERT INTO site_settings (key, value) VALUES ('theme', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(state));
  }
  customs(): CustomRow[] {
    return this.sql
      .exec('SELECT id, kind, text, created_at, gain, mime, duration, trim_start, trim_end, fade_in_ms, fade_out_ms, volume FROM custom_items ORDER BY created_at, id')
      .toArray()
      .map((r) => ({
        id: r.id as string,
        kind: r.kind as CatalogKind,
        text: r.text as string,
        createdAt: r.created_at as number,
        gain: (r.gain as number | null) ?? null,
        mime: (r.mime as string | null) ?? null,
        duration: (r.duration as number | null) ?? null,
        trimStart: (r.trim_start as number | null) ?? null,
        trimEnd: (r.trim_end as number | null) ?? null,
        fadeInMs: (r.fade_in_ms as number | null) ?? null,
        fadeOutMs: (r.fade_out_ms as number | null) ?? null,
        volume: (r.volume as number | null) ?? null,
      }));
  }
  addCustom(row: CustomRow, data?: Uint8Array): void {
    this.sql.exec(
      'INSERT INTO custom_items (id, kind, text, created_at, gain, mime, duration, trim_start, trim_end, fade_in_ms, fade_out_ms, volume, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      row.id, row.kind, row.text, row.createdAt, row.gain, row.mime, row.duration ?? null, row.trimStart ?? null, row.trimEnd ?? null,
      row.fadeInMs ?? null, row.fadeOutMs ?? null, row.volume ?? 1, data ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : null,
    );
  }
  removeCustom(id: string): boolean {
    const had = this.sql.exec('SELECT 1 AS x FROM custom_items WHERE id = ?', id).toArray().length > 0;
    this.sql.exec('DELETE FROM custom_items WHERE id = ?', id);
    this.sql.exec('DELETE FROM disabled_items WHERE id = ?', id);
    this.sql.exec('DELETE FROM clip_gifs WHERE id = ?', id);
    return had;
  }
  disabled(): Set<string> {
    return new Set(this.sql.exec('SELECT id FROM disabled_items').toArray().map((r) => r.id as string));
  }
  setDisabled(id: string, disabled: boolean): void {
    if (disabled) this.sql.exec('INSERT OR IGNORE INTO disabled_items (id) VALUES (?)', id);
    else this.sql.exec('DELETE FROM disabled_items WHERE id = ?', id);
  }
  updateClipSettings(id: string, settings: ClipEditSettings): boolean {
    const exists = this.sql.exec("SELECT 1 AS x FROM custom_items WHERE id = ? AND kind = 'voice'", id).toArray().length > 0;
    if (exists) {
      this.sql.exec(
        "UPDATE custom_items SET duration = ?, trim_start = ?, trim_end = ?, fade_in_ms = ?, fade_out_ms = ?, volume = ? WHERE id = ? AND kind = 'voice'",
        settings.duration, settings.trimStart, settings.trimEnd, settings.fadeInMs, settings.fadeOutMs, settings.volume, id,
      );
    } else if (builtinItems().some((item) => item.kind === 'voice' && item.id === id)) {
      this.sql.exec('INSERT INTO builtin_clip_settings (id, duration, trim_start, trim_end, fade_in_ms, fade_out_ms, volume) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET duration = excluded.duration, trim_start = excluded.trim_start, trim_end = excluded.trim_end, fade_in_ms = excluded.fade_in_ms, fade_out_ms = excluded.fade_out_ms, volume = excluded.volume', id, settings.duration, settings.trimStart, settings.trimEnd, settings.fadeInMs, settings.fadeOutMs, settings.volume);
    } else return false;
    return true;
  }
  clipSettings(id: string): ClipEditSettings | null {
    const row = this.sql.exec("SELECT duration, trim_start, trim_end, fade_in_ms, fade_out_ms, volume FROM custom_items WHERE id = ? AND kind = 'voice'", id).toArray()[0]
      ?? this.sql.exec('SELECT duration, trim_start, trim_end, fade_in_ms, fade_out_ms, volume FROM builtin_clip_settings WHERE id = ?', id).toArray()[0];
    if (!row || row.duration == null || row.trim_start == null || row.trim_end == null || row.fade_in_ms == null || row.fade_out_ms == null) return null;
    return { duration: row.duration as number, trimStart: row.trim_start as number, trimEnd: row.trim_end as number, fadeInMs: row.fade_in_ms as number, fadeOutMs: row.fade_out_ms as number, volume: (row.volume as number | null) ?? 1 };
  }
  clip(id: string): { mime: string; data: Uint8Array } | null {
    const row = this.sql.exec("SELECT mime, data FROM custom_items WHERE id = ? AND kind = 'voice'", id).toArray()[0];
    return row && row.data && row.mime ? { mime: row.mime as string, data: new Uint8Array(row.data as ArrayBuffer) } : null;
  }
}

/**
 * One Durable Object keeps the list the admin manages. The Worker checks the admin's login before it passes on
 * a change; reading the list (and a clip) is open to every player.
 */
export class Catalog {
  private store: CatalogStore;
  constructor(ctx: DurableObjectState) {
    this.store = new SqlCatalog(ctx.storage.sql);
  }

  private gifTried = new Map<string, number>();
  /** A GIF saved earlier as a link only is downloaded and kept, once an hour at most per clip. */
  private async repairGifs(): Promise<void> {
    const old = this.store.legacyGifs?.() ?? {};
    const now = Date.now();
    for (const [id, url] of Object.entries(old)) {
      if (now - (this.gifTried.get(id) ?? 0) < 3_600_000) continue;
      this.gifTried.set(id, now);
      const got = await downloadGif(url);
      if (got.ok) { this.store.setGifData(id, { mime: got.mime, data: got.data }); this.store.dropLegacyGif?.(id); }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const op = body?.op;
    const now = Date.now();
    if (op === 'list' || op === 'adminList') {
      await this.repairGifs();
      const items = currentItems(this.store);
      return Response.json({ items: op === 'list' ? items.filter((i) => i.enabled) : items });
    }
    // The site theme: players get only a published one; the admin's own view (adminTheme) shows the setting itself.
    if (op === 'theme') return Response.json({ theme: themeForEveryone(this.store.siteTheme()) });
    if (op === 'adminTheme') return Response.json(this.store.siteTheme());
    if (op === 'setTheme') {
      const next = cleanSiteTheme(body);
      this.store.setSiteTheme(next);
      return Response.json(next);
    }
    if (op === 'allowed') return Response.json(allowedIds(this.store));
    if (op === 'gif' && typeof body?.id === 'string') {
      const found = this.store.gifData(body.id);
      return found ? new Response(found.data, { headers: { 'content-type': found.mime } }) : Response.json({ error: 'No such GIF.' }, { status: 404 });
    }
    if (op === 'clip' && typeof body?.id === 'string') {
      const found = this.store.clip(body.id);
      return found ? new Response(found.data, { headers: { 'content-type': found.mime } }) : Response.json({ error: 'No such clip.' }, { status: 404 });
    }
    let result: CatalogResult | null = null;
    if (op === 'addEmoji') result = addEmoji(this.store, body?.emoji, now);
    else if (op === 'addPhrase') result = addPhrase(this.store, body?.text, now);
    else if (op === 'addClip') {
      const checked = validateClipUpload(body?.clip);
      result = checked.ok ? addClip(this.store, checked.clip, now) : checked;
    } else if (op === 'updateClip' && typeof body?.id === 'string') {
      result = updateClipSettings(this.store, body.id, body.settings);
    } else if (op === 'setGif' && typeof body?.id === 'string') {
      result = await saveClipGif(this.store, body.id, body.url);
    } else if (op === 'setEnabled' && (body?.kind === 'emoji' || body?.kind === 'phrase' || body?.kind === 'voice') && typeof body.id === 'string') {
      result = setEnabled(this.store, body.kind, body.id, body.enabled === true);
    } else if (op === 'delete' && (body?.kind === 'emoji' || body?.kind === 'phrase' || body?.kind === 'voice') && typeof body.id === 'string') {
      result = deleteCustom(this.store, body.kind, body.id);
    }
    if (!result) return Response.json({ error: 'Not found.' }, { status: 404 });
    return result.ok ? Response.json({ ok: true, item: result.item ?? null, items: currentItems(this.store) }, { status: 200 }) : Response.json({ error: result.error }, { status: 400 });
  }
}
