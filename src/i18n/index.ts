import { useSyncExternalStore } from 'react';
import { HI } from './hi';
import { TE } from './te';

/**
 * Languages. Text in the code is written in English and used as the key, so a missing translation simply
 * shows the English. `{name}` style holes are filled from the values given to t().
 */
export type Language = 'en' | 'te' | 'hi';

export const LANGUAGES: { code: Language; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
];

const DICTIONARIES: Record<Language, Record<string, string>> = { en: {}, te: TE, hi: HI };

let current: Language = 'en';
const listeners = new Set<() => void>();

export function setLanguage(language: Language): void {
  if (language === current) return;
  current = language;
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  listeners.forEach((l) => l());
}

export function getLanguage(): Language {
  return current;
}

/** Translates a piece of text into the chosen language. Unknown text comes back unchanged. */
export function t(text: string, values?: Record<string, string | number>): string {
  const translated = DICTIONARIES[current][text] ?? text;
  if (!values) return translated;
  return translated.replace(/\{(\w+)\}/g, (hole, key: string) => (key in values ? String(values[key]) : hole));
}

/** Makes a component draw again when the language changes. */
export function useLanguage(): Language {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => current,
  );
}
