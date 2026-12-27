'use client';

import { type Language, useSettings } from '../core/store';

const LANGUAGES: { id: Language; name: string }[] = [
  { id: 'te', name: 'Telugu' },
  { id: 'en', name: 'English' },
];

/** The language people speak in. Menus and clues are always in English. */
export function LanguageSetting() {
  const { language, setLanguage } = useSettings();
  return (
    <div className="field">
      <span id="spoken-language">Spoken language</span>
      <div className="row" role="group" aria-labelledby="spoken-language">
        {LANGUAGES.map(({ id, name }) => (
          <button key={id} className={id === language ? 'primary' : undefined} aria-pressed={id === language} onClick={() => setLanguage(id)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One button for the start screen, as the first voice is heard before the pause menu can be opened. */
export function LanguageButton() {
  const { language, setLanguage } = useSettings();
  return (
    <button className="plain" onClick={() => setLanguage(language === 'te' ? 'en' : 'te')}>
      Spoken language: {LANGUAGES.find((l) => l.id === language)!.name}
    </button>
  );
}
