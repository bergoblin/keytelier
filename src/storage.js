import { APP, FORMER_SLUG } from './config.js';

/**
 * Small wrapper over localStorage. Browsers can block it or fill it up, so
 * nothing here throws: `write` says whether the value was really kept.
 */
export function createStorage(backend = globalThis.localStorage) {
  const path = (key, slug = APP.slug) => `${slug}:${key}`;
  return {
    /** @returns {string|null} */
    read(key) {
      try {
        return backend.getItem(path(key)) ?? backend.getItem(path(key, FORMER_SLUG));
      } catch {
        return null;
      }
    },
    /** @returns {boolean} */
    write(key, value) {
      try {
        backend.setItem(path(key), value);
        return backend.getItem(path(key)) === value;
      } catch {
        return false;
      }
    },
  };
}

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system', language: 'en', autoConnect: true, animate: true, keepTime: true,
});

/** Read the settings, dropping anything unknown or of the wrong type. */
export function loadSettings(storage, languages) {
  let saved = {};
  try {
    saved = JSON.parse(storage.read('settings') ?? '{}') ?? {};
  } catch {
    // Damaged settings are not worth an error: fall back to the defaults.
  }
  return {
    theme: ['light', 'dark', 'system'].includes(saved.theme) ? saved.theme : DEFAULT_SETTINGS.theme,
    language: languages.includes(saved.language) ? saved.language : DEFAULT_SETTINGS.language,
    autoConnect: typeof saved.autoConnect === 'boolean' ? saved.autoConnect : DEFAULT_SETTINGS.autoConnect,
    animate: typeof saved.animate === 'boolean' ? saved.animate : DEFAULT_SETTINGS.animate,
    keepTime: typeof saved.keepTime === 'boolean' ? saved.keepTime : DEFAULT_SETTINGS.keepTime,
  };
}
