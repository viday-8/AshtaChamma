/**
 * Custom layout: each player can move and resize the game's controls, separately for a phone, a tablet
 * and a desktop. Positions are kept as a share of the screen (so they survive a resize) and applied
 * with the CSS `translate` and `scale` properties, so the game's own layout is never changed.
 */
import { scheduleLayoutPush } from '../account/layoutSync';
import { loadSettings, saveLayouts } from '../persist/store';

export type DeviceClass = 'phone' | 'tablet' | 'desktop';

export const DEVICES: { id: DeviceClass; label: string }[] = [
  { id: 'phone', label: 'Phone' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'desktop', label: 'Desktop' },
];

/** Which kind of device this screen is, by its width. */
export function deviceClassFor(width: number): DeviceClass {
  if (width < 700) return 'phone';
  if (width < 1100) return 'tablet';
  return 'desktop';
}

export function currentDevice(): DeviceClass {
  return deviceClassFor(typeof window === 'undefined' ? 1280 : Math.min(window.innerWidth, window.screen?.width || window.innerWidth));
}

export interface LayoutElement {
  id: string;
  label: string;
  selector: string;
}

/** Everything in the game that can be moved. Players' cards are one each. */
export const LAYOUT_ELEMENTS: LayoutElement[] = [
  { id: 'home', label: 'Home button', selector: '.game-home' },
  { id: 'sound', label: 'Sound button', selector: '.game-sound' },
  { id: 'fullscreen', label: 'Fullscreen button', selector: '.game-fullscreen' },
  { id: 'clock', label: 'Game clock', selector: '.game-clock' },
  { id: 'menu', label: 'Menu button', selector: '.menu-button' },
  { id: 'throw', label: 'Throw button', selector: '.throw-button' },
  { id: 'numbers', label: 'Throw numbers', selector: '.seat-seq' },
  { id: 'feed', label: 'Game updates', selector: '.live-feed' },
  { id: 'chat', label: 'Chat', selector: '.chat-dock' },
  { id: 'board', label: 'Board', selector: '.board-wrap' },
  ...[0, 1, 2, 3].map((n) => ({ id: `player-${n}`, label: `Player ${n + 1} card`, selector: `.seat-info[data-seat-card="${n}"]` })),
];

export interface ItemLayout {
  /** Sideways move, as a percent of the screen width. */
  x: number;
  /** Up and down move, as a percent of the screen height. */
  y: number;
  /** Size, 1 is normal. */
  scale: number;
}

export interface Group {
  id: string;
  members: string[];
}

export interface LayoutPrefs {
  items: Record<string, ItemLayout>;
  groups: Group[];
  /** Size of the whole layout (every control and card, not the board). 1 is normal. */
  all?: number;
}

export const EMPTY_LAYOUT: LayoutPrefs = { items: {}, groups: [] };
export const MIN_SCALE = 0.5;
export const MAX_SCALE = 2;
export const MIN_ALL = 0.6;
export const MAX_ALL = 1.6;
const LIMIT = 100;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 100) / 100;
const known = (id: string) => LAYOUT_ELEMENTS.some((e) => e.id === id);

/** Cleans anything read from storage: unknown elements, bad numbers and tiny groups are dropped. */
export function sanitize(value: unknown): LayoutPrefs {
  const out: LayoutPrefs = { items: {}, groups: [] };
  if (!value || typeof value !== 'object') return out;
  const v = value as Partial<LayoutPrefs>;
  const all = Number(v.all);
  if (Number.isFinite(all) && all !== 1) out.all = clamp(all, MIN_ALL, MAX_ALL);
  for (const [id, raw] of Object.entries(v.items ?? {})) {
    if (!known(id) || !raw || typeof raw !== 'object') continue;
    const r = raw as Partial<ItemLayout>;
    const x = Number(r.x), y = Number(r.y), s = Number(r.scale ?? 1);
    if (![x, y, s].every(Number.isFinite)) continue;
    out.items[id] = { x: clamp(x, -LIMIT, LIMIT), y: clamp(y, -LIMIT, LIMIT), scale: clamp(s, MIN_SCALE, MAX_SCALE) };
  }
  const used = new Set<string>();
  for (const g of Array.isArray(v.groups) ? v.groups : []) {
    if (!g || typeof g.id !== 'string' || !Array.isArray(g.members)) continue;
    const members = g.members.filter((m) => typeof m === 'string' && known(m) && !used.has(m));
    if (members.length < 2) continue;
    members.forEach((m) => used.add(m));
    out.groups.push({ id: g.id, members });
  }
  return out;
}

/** Layouts live in the same settings store as the rest of the game's settings (persist/store.ts). */
const LEGACY_LAYOUT_KEY = (device: DeviceClass) => `chintapikkala.layout.v1.${device}`;
const LEGACY_CHOICE_KEY = (device: DeviceClass) => `chintapikkala.layoutchoice.v1.${device}`;

function legacy(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function dropLegacy(...keys: string[]): void {
  try {
    for (const k of keys) window.localStorage.removeItem(k);
  } catch {
    // Ignore.
  }
}

export function loadLayout(device: DeviceClass): LayoutPrefs {
  const stored = loadSettings().layouts?.custom?.[device];
  if (stored) return sanitize(stored);
  // A layout saved before layouts joined the settings store.
  const old = legacy(LEGACY_LAYOUT_KEY(device));
  try {
    return old ? sanitize(JSON.parse(old)) : EMPTY_LAYOUT;
  } catch {
    return EMPTY_LAYOUT;
  }
}

export function saveLayout(device: DeviceClass, prefs: LayoutPrefs): void {
  const settings = loadSettings();
  const custom = { ...(settings.layouts?.custom ?? {}) };
  if (isCustomised(prefs)) custom[device] = prefs;
  else delete custom[device];
  saveLayouts({ ...settings.layouts, custom });
  scheduleLayoutPush();
  dropLegacy(LEGACY_LAYOUT_KEY(device));
}

export function isCustomised(prefs: LayoutPrefs): boolean {
  return Object.keys(prefs.items).length > 0 || (prefs.all ?? 1) !== 1;
}

/** Sets the size of the whole layout. */
export function setAll(prefs: LayoutPrefs, value: number): LayoutPrefs {
  const all = round(clamp(value, MIN_ALL, MAX_ALL));
  const { all: _old, ...rest } = prefs;
  return all === 1 ? rest : { ...rest, all };
}

/** Sets the exact size of the chosen elements. */
export function setScale(prefs: LayoutPrefs, ids: readonly string[], value: number): LayoutPrefs {
  const items = { ...prefs.items };
  for (const id of ids) items[id] = { ...(items[id] ?? { x: 0, y: 0, scale: 1 }), scale: round(clamp(value, MIN_SCALE, MAX_SCALE)) };
  return { ...prefs, items };
}

/** The ids that move together with `id`: its whole group, or just itself. */
export function withGroup(prefs: LayoutPrefs, id: string): string[] {
  return prefs.groups.find((g) => g.members.includes(id))?.members ?? [id];
}

const at = (prefs: LayoutPrefs, id: string): ItemLayout => prefs.items[id] ?? { x: 0, y: 0, scale: 1 };

/** Moves the chosen elements together by a share of the screen. */
export function moveBy(prefs: LayoutPrefs, ids: readonly string[], dx: number, dy: number): LayoutPrefs {
  const items = { ...prefs.items };
  for (const id of ids) {
    const cur = at(prefs, id);
    items[id] = { ...cur, x: round(clamp(cur.x + dx, -LIMIT, LIMIT)), y: round(clamp(cur.y + dy, -LIMIT, LIMIT)) };
  }
  return { ...prefs, items };
}

/** Makes each chosen element bigger or smaller, by a factor. */
export function scaleBy(prefs: LayoutPrefs, ids: readonly string[], factor: number): LayoutPrefs {
  const items = { ...prefs.items };
  for (const id of ids) {
    const cur = at(prefs, id);
    items[id] = { ...cur, scale: round(clamp(cur.scale * factor, MIN_SCALE, MAX_SCALE)) };
  }
  return { ...prefs, items };
}

/** Puts the chosen elements in one group (they leave any group they were in). */
export function groupOf(prefs: LayoutPrefs, ids: readonly string[], newId: string): LayoutPrefs {
  const chosen = [...new Set(ids)].filter(known);
  if (chosen.length < 2) return prefs;
  const rest = prefs.groups
    .map((g) => ({ ...g, members: g.members.filter((m) => !chosen.includes(m)) }))
    .filter((g) => g.members.length >= 2);
  return { ...prefs, groups: [...rest, { id: newId, members: chosen }] };
}

/** Breaks up every group that has one of the chosen elements. */
export function ungroup(prefs: LayoutPrefs, ids: readonly string[]): LayoutPrefs {
  return { ...prefs, groups: prefs.groups.filter((g) => !g.members.some((m) => ids.includes(m))) };
}

/** Puts the chosen elements back where the game placed them. */
export function resetItems(prefs: LayoutPrefs, ids: readonly string[]): LayoutPrefs {
  const items = { ...prefs.items };
  for (const id of ids) delete items[id];
  return { ...prefs, items };
}

/** The style sheet that applies a layout. While editing, it also outlines every movable element. */
export function layoutCss(prefs: LayoutPrefs, edit?: { selected: readonly string[] }): string {
  const rules: string[] = [];
  const all = prefs.all ?? 1;
  for (const el of LAYOUT_ELEMENTS) {
    const it = prefs.items[el.id] ?? { x: 0, y: 0, scale: 1 };
    // The whole-layout size does not resize the board, which already fills its space.
    const scale = round(it.scale * (el.id === 'board' ? 1 : all));
    if (it.x !== 0 || it.y !== 0 || scale !== 1) rules.push(`${el.selector}{translate:${it.x}vw ${it.y}vh;scale:${scale};}`);
  }
  if (edit) {
    const grouped = new Set(prefs.groups.flatMap((g) => g.members));
    for (const el of LAYOUT_ELEMENTS) {
      const picked = edit.selected.includes(el.id);
      const colour = picked ? '#43d9ff' : grouped.has(el.id) ? '#b58cff' : '#e9b949';
      rules.push(
        `body.layout-editing ${el.selector}{outline:${picked ? 3 : 2}px ${picked ? 'solid' : 'dashed'} ${colour} !important;outline-offset:2px;pointer-events:auto !important;touch-action:none !important;cursor:grab;user-select:none;-webkit-user-select:none;visibility:visible;}`,
      );
    }
  }
  return rules.join('\n');
}

/** Which movable element a click landed on (the first in the list that contains it). */
export function elementAt(target: Element | null): string | null {
  if (!target) return null;
  for (const el of LAYOUT_ELEMENTS) if (target.closest(el.selector)) return el.id;
  return null;
}

/* ───────── Ready-made layouts ───────── */

export type LayoutChoice = 'classic' | 'thumb' | 'large' | 'lefty' | 'custom';

export const LAYOUT_CHOICES: { id: LayoutChoice; label: string; note: string }[] = [
  { id: 'classic', label: 'Classic', note: 'The layout the game comes with.' },
  { id: 'thumb', label: 'Thumb bar', note: 'Home, sound and fullscreen move to the bottom, within thumb reach.' },
  { id: 'large', label: 'Large and clear', note: 'Bigger buttons, cards and numbers.' },
  { id: 'lefty', label: 'Left-handed', note: 'The buttons swap sides, and your card and Throw move to the left.' },
  { id: 'custom', label: 'My layout', note: 'Your own arrangement.' },
];

/** Where the game puts things on a typical screen of each kind (px), used to work out the presets. */
const REF: Record<DeviceClass, { w: number; h: number; home: number; sound: number; full: number; menu: number; card: [number, number]; throw: [number, number] }> = {
  phone: { w: 390, h: 800, home: 12, sound: 56, full: 294, menu: 338, card: [274, 93], throw: [250, 105] },
  tablet: { w: 820, h: 1180, home: 12, sound: 58, full: 716, menu: 768, card: [687, 93], throw: [493, 156] },
  desktop: { w: 1440, h: 900, home: 12, sound: 68, full: 1332, menu: 1386, card: [1094, 101], throw: [797, 156] },
};

/** The layout a ready-made choice gives on a device (the Classic one changes nothing). */
export function presetPrefs(choice: LayoutChoice, device: DeviceClass): LayoutPrefs {
  const r = REF[device];
  const items: Record<string, ItemLayout> = {};
  const move = (id: string, dxPx: number, dyPx: number, scale = 1) => {
    items[id] = { x: round((dxPx / r.w) * 100), y: round((dyPx / r.h) * 100), scale };
  };
  if (choice === 'thumb') {
    const y = r.h - 110 - 12;
    move('home', 0, y);
    move('sound', 60 - r.sound, y);
    move('fullscreen', 108 - r.full, y);
    return { items, groups: [{ id: 'thumb-bar', members: ['home', 'sound', 'fullscreen'] }] };
  }
  if (choice === 'large') {
    return { items, groups: [], all: 1.15 };
  }
  if (choice === 'lefty') {
    const mirror = (x: number, width: number) => r.w - x - width;
    move('home', r.menu - r.home, 0);
    move('menu', r.home - r.menu, 0);
    move('sound', r.full - r.sound, 0);
    move('fullscreen', r.sound - r.full, 0);
    move('player-0', mirror(r.card[0], r.card[1]) - r.card[0], 0);
    move('throw', mirror(r.throw[0], r.throw[1]) - r.throw[0], 0);
    return { items, groups: [], };
  }
  return EMPTY_LAYOUT;
}

export function loadChoice(device: DeviceClass): LayoutChoice {
  const v = loadSettings().layouts?.choice?.[device] ?? legacy(LEGACY_CHOICE_KEY(device));
  if (LAYOUT_CHOICES.some((c) => c.id === v)) return v as LayoutChoice;
  // Layouts saved before there were ready-made ones are the player's own.
  return isCustomised(loadLayout(device)) ? 'custom' : 'classic';
}

export function saveChoice(device: DeviceClass, choice: LayoutChoice): void {
  const settings = loadSettings();
  saveLayouts({ ...settings.layouts, choice: { ...(settings.layouts?.choice ?? {}), [device]: choice } });
  scheduleLayoutPush();
  dropLegacy(LEGACY_CHOICE_KEY(device));
}

/** The layout in use on a device: the chosen ready-made one, or the player's own. */
export function activePrefs(device: DeviceClass): LayoutPrefs {
  const choice = loadChoice(device);
  return choice === 'custom' ? loadLayout(device) : presetPrefs(choice, device);
}
