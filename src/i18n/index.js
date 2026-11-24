// Simple UI language switch (Sinhala by default / English).
//
// Every user-facing Sinhala string in the app is wrapped in `tr('<sinhala text>')`.
// The Sinhala text itself is the lookup key, so in Sinhala mode the original text is
// shown unchanged, and in English mode it is looked up in `translations.js`.
// Strings missing from the dictionary fall back to the original Sinhala text.
//
// The language is stored in localStorage; changing it reloads the page so that
// module-level constants and print templates are rebuilt in the new language.
import EN from './translations';

const STORAGE_KEY = 'appLanguage';
export const LANGUAGES = { EN: 'en', SI: 'si' };

const readLang = () => {
    try {
        const v = localStorage.getItem(STORAGE_KEY);
        return v === LANGUAGES.EN ? LANGUAGES.EN : LANGUAGES.SI;
    } catch {
        return LANGUAGES.SI;
    }
};

let currentLang = readLang();
if (typeof document !== 'undefined') document.documentElement.lang = currentLang;

export const getLang = () => currentLang;

export const setLang = (lang) => {
    if (lang === currentLang) return;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
    window.location.reload();
};

export const tr = (text) => {
    if (currentLang === LANGUAGES.SI || typeof text !== 'string') return text;
    const m = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const core = m[2].replace(/\s+/g, ' ');
    const en = EN[core];
    return en === undefined ? text : m[1] + en + m[3];
};
