'use client';

import ENGLISH from '@/content/english.json';
import { useSettings } from '../core/store';

const BOOK: Record<string, string> = ENGLISH;

/**
 * Speech in the language the player chose. It is translated when it is shown, so changing the setting works in the middle of a talk and with any save.
 * `sent` is the English that came from the server with a line. The website must not hold those lines, as they give away the killer.
 */
export function translate(text: string, language: 'te' | 'en', sent?: Record<string, string>): string {
  return language === 'en' ? (sent?.[text] ?? BOOK[text] ?? text) : text;
}

export function useSay() {
  const language = useSettings((s) => s.language);
  return {
    say: (text: string, sent?: Record<string, string>) => translate(text, language, sent),
    /** For the `lang` attribute. Telugu is written in English letters. */
    lang: language === 'en' ? 'en' : 'te-Latn',
  };
}
