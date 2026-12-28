import { checksum } from './checksum.js';
import { LONGEST_NAME, createProfile, currentSetup, setDraft } from './profiles.js';
import { LIGHTING_FIELDS } from './setup.js';

/** Short text that changes when a profile does, whatever the order of its fields. */
export function fingerprint({ name, pinned }, setup) {
  return checksum([
    name, pinned === true, setup.keymap, setup.knob, LIGHTING_FIELDS.map((field) => setup.lighting[field]), setup.paint ?? null,
  ]);
}

/** One for each profile, by its id. */
export const fingerprints = (profiles) => Object.fromEntries(profiles.map((p) => [p.id, fingerprint(p, currentSetup(p))]));

/** The same name with the first number that is free. */
function nameForCopy(name, taken) {
  for (let number = 2; ; number += 1) {
    const end = ` (${number})`;
    const copy = name.slice(0, LONGEST_NAME - end.length) + end;
    if (!taken.has(copy)) return copy;
  }
}

/**
 * Join the profiles of this browser with the ones of a folder that another
 * computer may use too. Nothing is ever lost: a profile changed on both sides
 * is kept twice, and deleting one here does not delete it there.
 *
 * @param {import('./profiles.js').Profile[]} local
 * @param {Array<{ id: string, name: string, pinned: boolean, setup: object }>} remote
 * @param {Record<string, string>} last Fingerprints after the last time, by id.
 * @returns {{ profiles: import('./profiles.js').Profile[], changed: string[] }}
 *   `changed` are the ids that came from the folder.
 */
export function mergeProfiles(local, remote, last, keyboard) {
  const profiles = [...local];
  const changed = [];
  const taken = new Set([...local, ...remote].map((p) => p.name));
  for (const theirs of remote) {
    const mark = fingerprint(theirs, theirs.setup);
    const at = profiles.findIndex((p) => p.id === theirs.id);
    if (at < 0) {
      // Deleted here, and nobody touched it since: it stays deleted.
      if (last[theirs.id] === mark) continue;
      profiles.push({ ...createProfile(theirs.name, theirs.setup, theirs.pinned), id: theirs.id });
      changed.push(theirs.id);
      continue;
    }
    const mine = profiles[at];
    const myMark = fingerprint(mine, currentSetup(mine));
    if (mark === myMark || mark === last[theirs.id]) continue;
    if (myMark === last[theirs.id]) {
      const next = { ...mine, name: theirs.name, pinned: theirs.pinned };
      setDraft(next, theirs.setup, keyboard);
      // Same thing on the keyboard, but maybe not the colors that are not on show.
      if (!next.draft) next.setup = theirs.setup;
      profiles[at] = next;
      changed.push(theirs.id);
      continue;
    }
    const name = nameForCopy(theirs.name, taken);
    taken.add(name);
    const copy = createProfile(name, theirs.setup, theirs.pinned);
    profiles.push(copy);
    changed.push(copy.id);
  }
  return { profiles, changed };
}
