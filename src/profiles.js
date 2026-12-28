import { APP, FORMER_SLUG } from './config.js';
import { checksum } from './checksum.js';
import { currentEffect } from './effects.js';
import {
  findForbidden, isSetup, sameLight, sameSetup, toSetup, withAllKeys,
} from './setup.js';

/** What a file of profiles says it is. */
const FORMATS = [APP.slug, FORMER_SLUG];
const FORMAT_VERSION = 1;
export const LONGEST_NAME = 40;

/**
 * @typedef {object} Profile
 * @property {string} id
 * @property {string} name
 * @property {boolean} pinned
 * @property {import('./setup.js').Setup} setup As last applied or created.
 * @property {import('./setup.js').Setup|null} draft Changes that are not applied yet.
 */

/** A profile file that cannot be used. `code` is a translation key. */
class ProfileError extends Error {
  constructor(code, detail = '') {
    super(detail || code);
    this.name = 'ProfileError';
    this.code = code;
  }
}

/** @returns {Profile} */
export const createProfile = (name, setup, pinned = false) => ({
  id: crypto.randomUUID(), name: name.slice(0, LONGEST_NAME), pinned, setup: toSetup(setup), draft: null,
});

/** What the profile looks like now, with its changes. */
export const currentSetup = (profile) => profile.draft ?? profile.setup;

/** Keep a change as a draft, or drop the draft when nothing is different. */
export function setDraft(profile, setup, keyboard) {
  profile.draft = sameSetup(profile.setup, setup, keyboard) ? null : setup;
}

/** First name of the kind "Profile 3" that is not taken. */
export function freeName(profiles, nameFor) {
  const taken = new Set(profiles.map((p) => p.name));
  let number = profiles.length + 1;
  while (taken.has(nameFor(number))) number += 1;
  return nameFor(number);
}

/** A setup from an earlier version, as this one has it. See `withAllKeys` and `currentEffect`. */
function upToDate(setup, keyboard) {
  const whole = withAllKeys(setup, keyboard);
  return whole?.lighting ? { ...whole, lighting: { ...whole.lighting, effect: currentEffect(whole.lighting.effect) } } : whole;
}

/** A profile with everything this version needs. */
const complete = (profile, keyboard) => (profile && typeof profile === 'object' ? {
  ...profile, setup: upToDate(profile.setup, keyboard), ...(profile.draft ? { draft: upToDate(profile.draft, keyboard) } : {}),
} : profile);

/** Whether it can be the name of a profile. */
const isName = (name) => typeof name === 'string' && name.trim() !== '' && name.length <= LONGEST_NAME;

/** Whether a profile is whole and can be written to this keyboard. */
function isProfile(profile, keyboard, known) {
  const fits = (setup) => isSetup(setup, keyboard) && findForbidden(setup, keyboard, known) === null;
  return Boolean(profile) && isName(profile.name) && fits(profile.setup)
    && (!profile.draft || fits(profile.draft));
}

/** Read the stored list. Profiles that are damaged are left out. */
export function parseStored(text, keyboard, known) {
  let list;
  try {
    list = JSON.parse(text ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.map((p) => complete(p, keyboard))
    .filter((p) => isProfile(p, keyboard, known) && typeof p.id === 'string')
    .map(({ id, name, pinned, setup, draft }) => ({
      id, name, pinned: pinned === true, setup, draft: draft ?? null,
    }));
}

/** Text of a file with every profile, changes included. `others` are written as they came. */
export function exportProfiles(profiles, keyboard, others = []) {
  const list = profiles.map((p) => ({ id: p.id, name: p.name, pinned: p.pinned, setup: currentSetup(p) })).concat(others);
  return `${JSON.stringify({
    format: APP.slug,
    formatVersion: FORMAT_VERSION,
    app: `${APP.slug} ${APP.version}`,
    keyboard: { id: keyboard.id, name: keyboard.name },
    profiles: list,
    checksum: checksum(list),
  }, null, 1)}\n`;
}

/**
 * Read the file of the automatic backup. A profile that cannot be used on this
 * keyboard is set apart instead of refused, so it can be written back.
 *
 * @returns {{ profiles: Array<object>, others: Array<object> }}
 */
export function parseBackup(text, keyboard, known) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new ProfileError('errorProfileFile', 'not JSON');
  }
  if (!FORMATS.includes(file?.format) || !Array.isArray(file.profiles)) throw new ProfileError('errorProfileFile', 'unknown format');
  if (file.formatVersion !== FORMAT_VERSION) throw new ProfileError('errorBackupFolder', 'made by a newer version');
  if (file.keyboard?.id !== keyboard.id) throw new ProfileError('errorBackupFolder', 'another keyboard');
  if (checksum(file.profiles) !== file.checksum) throw new ProfileError('errorProfileFile', 'damaged');
  const fits = (p) => typeof p?.id === 'string' && isProfile(p, keyboard, known);
  const list = file.profiles.map((p) => complete(p, keyboard));
  return {
    profiles: list.filter(fits).map(({ id, name, pinned, setup }) => ({ id, name, pinned: pinned === true, setup })),
    others: list.filter((p) => !fits(p)),
  };
}

/**
 * Read a profile file. Profiles that are already in the list are skipped.
 *
 * @returns {Profile[]} The new ones, ready to add.
 */
export function importProfiles(text, keyboard, known, existing) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new ProfileError('errorProfileFile', 'not JSON');
  }
  if (!FORMATS.includes(file?.format) || file.formatVersion !== FORMAT_VERSION || !Array.isArray(file.profiles)) {
    throw new ProfileError('errorProfileFile', 'unknown format');
  }
  if (file.keyboard?.id !== keyboard.id) throw new ProfileError('errorBackupOtherKeyboard');
  const list = file.profiles.map((p) => complete(p, keyboard));
  if (checksum(file.profiles) !== file.checksum
    || !list.every((p) => isProfile(p, keyboard, known))) {
    throw new ProfileError('errorProfileFile', 'unexpected content');
  }
  return list
    .filter((p) => !existing.some((e) => e.name === p.name && sameSetup(currentSetup(e), p.setup, keyboard)))
    .map((p) => createProfile(p.name, p.setup, p.pinned === true));
}

/**
 * Follow a lighting change made on the keyboard itself, with the Fn keys.
 *
 * @param {Profile} profile
 * @param {object} before Lighting the keyboard had.
 * @param {object} now Lighting it has now.
 * @returns {boolean} Whether the profile was the one on the keyboard, and so changed.
 */
export function followLighting(profile, before, now) {
  const same = (lighting) => Object.keys(before).every((field) => sameLight(field, lighting[field], before[field]));
  if (!same(profile.setup.lighting)) return false;
  // Lighting being edited but not applied yet is left alone.
  if (profile.draft && same(profile.draft.lighting)) profile.draft = { ...profile.draft, lighting: { ...now } };
  profile.setup = { ...profile.setup, lighting: { ...now } };
  return true;
}
