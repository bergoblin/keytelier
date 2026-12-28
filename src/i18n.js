import ar from './locales/ar.json' with { type: 'json' };
import de from './locales/de.json' with { type: 'json' };
import en from './locales/en.json' with { type: 'json' };
import es from './locales/es.json' with { type: 'json' };
import fr from './locales/fr.json' with { type: 'json' };
import hi from './locales/hi.json' with { type: 'json' };
import ja from './locales/ja.json' with { type: 'json' };
import pt from './locales/pt.json' with { type: 'json' };
import ru from './locales/ru.json' with { type: 'json' };
import zh from './locales/zh.json' with { type: 'json' };
import arKeys from './locales/keys/ar.json' with { type: 'json' };
import deKeys from './locales/keys/de.json' with { type: 'json' };
import esKeys from './locales/keys/es.json' with { type: 'json' };
import frKeys from './locales/keys/fr.json' with { type: 'json' };
import hiKeys from './locales/keys/hi.json' with { type: 'json' };
import jaKeys from './locales/keys/ja.json' with { type: 'json' };
import ptKeys from './locales/keys/pt.json' with { type: 'json' };
import ruKeys from './locales/keys/ru.json' with { type: 'json' };
import zhKeys from './locales/keys/zh.json' with { type: 'json' };

/** English comes first because it is the default. */
export const LOCALES = { en, es, pt, fr, de, ru, zh, ja, hi, ar };
/** What each key does. The names in `keycodes.js` and in the keyboard files are the English ones. */
export const KEY_NAMES = {
  es: esKeys, pt: ptKeys, fr: frKeys, de: deKeys, ru: ruKeys, zh: zhKeys, ja: jaKeys, hi: hiKeys, ar: arKeys,
};
export const LANGUAGES = Object.keys(LOCALES);

/** Tags for dates and for the page's `lang` attribute. */
const TAGS = { pt: 'pt-BR', zh: 'zh-CN' };
/** Name of the language for dates and for the page. */
export const languageTag = (language) => TAGS[language] ?? language;
/** Arabic goes from right to left. */
export const direction = (language) => (language === 'ar' ? 'rtl' : 'ltr');

/**
 * @param {string} language
 * @returns {((key: string, values?: Record<string, string|number>) => string) & { say: (name: string) => string }}
 *   `say` translates the name of a key, and leaves alone the ones that are the same everywhere.
 */
export function translator(language) {
  const texts = LOCALES[language] ?? en;
  const translate = (key, values = {}) => {
    const text = texts[key] ?? en[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match));
  };
  translate.say = (name) => KEY_NAMES[language]?.[name] ?? name;
  return translate;
}
