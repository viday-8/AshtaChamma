import {
  CATALOG_LIMITS,
  CUSTOM_ID,
  allowedFrom,
  builtinItems,
  type AllowedIds,
  type CatalogItem,
  type CatalogKind,
} from '../../src/net/catalogTypes';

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
  return { ok: true, clip: { label, mime, data, gain: Number.isFinite(gain) ? Math.min(4, Math.max(0.05, gain)) : 1 } };
}

/* ───────── Where the admin's changes are kept ───────── */

export interface CustomRow {
  id: string;
  kind: CatalogKind;
  text: string;
  createdAt: number;
  gain: number | null;
  mime: string | null;
}

export interface CatalogStore {
  customs(): CustomRow[];
  addCustom(row: CustomRow, data?: Uint8Array): void;
  removeCustom(id: string): boolean;
  /** Ids (of built-in or custom items) the admin has taken out of the list. */
  disabled(): Set<string>;
  setDisabled(id: string, disabled: boolean): void;
  clip(id: string): { mime: string; data: Uint8Array } | null;
}

export class MemoryCatalog implements CatalogStore {
  private rows: CustomRow[] = [];
  private off = new Set<string>();
  private blobs = new Map<string, Uint8Array>();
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
  clip(id: string) {
    const row = this.rows.find((r) => r.id === id);
    const data = this.blobs.get(id);
    return row && data && row.mime ? { mime: row.mime, data } : null;
  }
}

/** The whole list as it stands: the built-in items, then the admin's own, each marked on or off. */
export function currentItems(store: CatalogStore): CatalogItem[] {
  const off = store.disabled();
  const custom = store.customs().map((c): CatalogItem => ({ id: c.id, kind: c.kind, text: c.text, builtin: false, enabled: !off.has(c.id), ...(c.kind === 'voice' && c.gain ? { gain: c.gain } : {}) }));
  return [...builtinItems().map((b) => ({ ...b, enabled: !off.has(`${b.kind}:${b.id}`) })), ...custom];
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
  store.addCustom({ id, kind: 'voice', text: clip.label, createdAt: now, gain: clip.gain, mime: clip.mime }, clip.data);
  return { ok: true, item: { id, kind: 'voice', text: clip.label, builtin: false, enabled: true, gain: clip.gain } };
}

/** Takes an item out of the list (or puts it back). Works for built-in and custom items. */
export function setEnabled(store: CatalogStore, kind: CatalogKind, id: string, enabled: boolean): CatalogResult {
  const item = currentItems(store).find((i) => i.kind === kind && i.id === id);
  if (!item) return { ok: false, error: 'That item is not in the list.' };
  store.setDisabled(item.builtin ? `${kind}:${id}` : id, !enabled);
  return { ok: true };
}

/** Deletes an item the admin added. A built-in item cannot be deleted, only taken out of the list. */
export function deleteCustom(store: CatalogStore, kind: CatalogKind, id: string): CatalogResult {
  if (!CUSTOM_ID.test(id)) return { ok: false, error: 'A built-in item cannot be deleted. Take it out of the list instead.' };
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
    sql.exec(`CREATE TABLE IF NOT EXISTS custom_items (id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL, gain REAL, mime TEXT, data BLOB)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS disabled_items (id TEXT PRIMARY KEY)`);
  }
  customs(): CustomRow[] {
    return this.sql
      .exec('SELECT id, kind, text, created_at, gain, mime FROM custom_items ORDER BY created_at, id')
      .toArray()
      .map((r) => ({ id: r.id as string, kind: r.kind as CatalogKind, text: r.text as string, createdAt: r.created_at as number, gain: (r.gain as number | null) ?? null, mime: (r.mime as string | null) ?? null }));
  }
  addCustom(row: CustomRow, data?: Uint8Array): void {
    this.sql.exec('INSERT INTO custom_items (id, kind, text, created_at, gain, mime, data) VALUES (?, ?, ?, ?, ?, ?, ?)', row.id, row.kind, row.text, row.createdAt, row.gain, row.mime, data ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : null);
  }
  removeCustom(id: string): boolean {
    const had = this.sql.exec('SELECT 1 AS x FROM custom_items WHERE id = ?', id).toArray().length > 0;
    this.sql.exec('DELETE FROM custom_items WHERE id = ?', id);
    this.sql.exec('DELETE FROM disabled_items WHERE id = ?', id);
    return had;
  }
  disabled(): Set<string> {
    return new Set(this.sql.exec('SELECT id FROM disabled_items').toArray().map((r) => r.id as string));
  }
  setDisabled(id: string, disabled: boolean): void {
    if (disabled) this.sql.exec('INSERT OR IGNORE INTO disabled_items (id) VALUES (?)', id);
    else this.sql.exec('DELETE FROM disabled_items WHERE id = ?', id);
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

  async fetch(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const op = body?.op;
    const now = Date.now();
    if (op === 'list') return Response.json({ items: currentItems(this.store).filter((i) => i.enabled) });
    if (op === 'adminList') return Response.json({ items: currentItems(this.store) });
    if (op === 'allowed') return Response.json(allowedIds(this.store));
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
    } else if (op === 'setEnabled' && (body?.kind === 'emoji' || body?.kind === 'phrase' || body?.kind === 'voice') && typeof body.id === 'string') {
      result = setEnabled(this.store, body.kind, body.id, body.enabled === true);
    } else if (op === 'delete' && (body?.kind === 'emoji' || body?.kind === 'phrase' || body?.kind === 'voice') && typeof body.id === 'string') {
      result = deleteCustom(this.store, body.kind, body.id);
    }
    if (!result) return Response.json({ error: 'Not found.' }, { status: 404 });
    return result.ok ? Response.json({ ok: true, item: result.item ?? null, items: currentItems(this.store) }, { status: 200 }) : Response.json({ error: result.error }, { status: 400 });
  }
}
