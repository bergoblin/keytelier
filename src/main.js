import { Clock } from './clock.js';
import { APP } from './config.js';
import { Connection } from './connection.js';
import {
  baseOf, find, lostKeys, shortcuts,
} from './find.js';
import { Folder } from './folder.js';
import { History } from './history.js';
import { LANGUAGES, direction, languageTag, translator } from './i18n.js';
import {
  LONGEST_NAME, createProfile, currentSetup, exportProfiles, followLighting as followIn, freeName, importProfiles, parseBackup, parseStored, setDraft,
} from './profiles.js';
import {
  ZONES_EFFECT, compare, fitLighting, isPainted, paintEffect, paintable, sameSetup, toSetup, unusualCodes, withKey, withKeys, withKnob, withLighting, withPaint, withoutTwins,
} from './setup.js';
import { fingerprints, mergeProfiles } from './merge.js';
import { hsv, withEffect } from './effects.js';
import { hasStatus } from './device/reader.js';
import { REGIONS, isS98 } from './device/s98.js';
import { KeyTest, codeOf } from './keytest.js';
import { openPicture } from './picture.js';
import { createStorage, loadSettings } from './storage.js';
import { Board, turnFromEvent } from './ui/board.js';
import { clockPanel, optionsPanel, pictureField } from './ui/clock.js';
import { connectScreen } from './ui/connect.js';
import { h, icon, ICONS } from './ui/dom.js';
import { FIRST_GROUP, MEDIA_GROUP } from './ui/palette.js';
import {
  groupPanel, keyPanel, lightingPanel, nowPanel, testPanel,
} from './ui/panels.js';
import {
  FACTORY, NOW, applyButtons, differences, sidebar,
} from './ui/profiles.js';
import { finder } from './ui/finder.js';
import { S98Board } from './ui/s98-board.js';
import { settingsPanel } from './ui/settings.js';
import { comparePanel, lostText, sheetPanel } from './ui/tools.js';
import './ui/app.css';

const LARGEST_FILE = 8 * 1024 * 1024;
const LIGHTING_PERIOD = 700;
/** The S98 has its lamps in the same answer, so it is asked sooner, but it always rests twice as long as it works. */
const S98_REST = 300;
/** The small lights are followed more closely, and even more while testing the keys. */
const STATUS_PERIOD = 250;
const TEST_PERIOD = 40;
/** Good news goes away by itself. Problems stay until they are closed. */
const GOOD_NEWS = 5000;
/** Wait for a pause in the changes before saving them in the folder. */
const BACKUP_DELAY = 800;
/** A keyboard that was just plugged in needs a moment before it answers. */
const WAKE_UP = 1000;

const root = document.getElementById('app');
const storage = createStorage();
const connection = new Connection(navigator.hid, storage);
const folder = new Folder();
const past = new History();
const darkSystem = matchMedia('(prefers-color-scheme: dark)');

const state = {
  settings: loadSettings(storage, LANGUAGES),
  /** Progress of a reading or of Apply, from 0 to 1, or null. */
  progress: null,
  writing: false,
  keyboard: null,
  snapshot: null,
  /** Unusual codes seen on this keyboard. See `unusualCodes`. */
  known: new Set(),
  /** Profile whose name is being edited, or that is about to be deleted. */
  renaming: null,
  deleting: null,
  /** New profile that is not saved until the person says so. */
  fresh: null,
  askingReset: false,
  /** @type {import('./profiles.js').Profile[]} */
  profiles: [],
  chosen: NOW,
  /** Changes to what is on the keyboard that were not applied yet, without any profile. */
  draft: null,
  query: '',
  /** What is being looked for on the keyboard. */
  wanted: '',
  showChanges: false,
  layer: 0,
  selected: 'Esc',
  /** Keys chosen to be edited together: none, or two or more. */
  together: new Set(),
  /** While it is on, each click adds a key or takes it out. */
  several: false,
  /** Group of actions on screen, for the keys and for the knob. */
  keyGroup: FIRST_GROUP,
  knobGroup: MEDIA_GROUP,
  knobPart: 0,
  /** Test of the keys while it is on, or null. */
  test: null,
  /** Translation key of a message, with its blanks. */
  notice: null,
  noticeValues: {},
  /** @type {Clock|null} The one on the screen of the keyboard, if it has a screen. */
  clock: null,
  /** Settings of the keyboard itself that were changed and not saved yet. */
  options: {},
  /** Image chosen for the screen, and what stops it while it is being sent. */
  picture: null,
  sending: null,
  deviceName: '',
  /** Battery level, or null when the keyboard does not tell. */
  battery: null,
  settingsOpen: false,
  /** Panel over the page: { kind: 'compare', one, other }, { kind: 'sheet', id } or null. */
  panel: null,
  /** Time of the last copy in the folder. */
  savedAt: null,
};
let board = null;
let noticeTimer = 0;
let backupTimer = 0;
let backingUp = false;
let t = translator(state.settings.language);

/** Whether the dark colors are in use. */
const isDark = () => state.settings.theme === 'dark'
  || (state.settings.theme === 'system' && darkSystem.matches);

/* ---------- Files ---------- */

/** Save a file in the downloads of the browser. */
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Ask for a file and hand it to `use`. */
function openFile(use, accept = '.json,application/json') {
  const input = h('input', {
    type: 'file',
    accept,
    onchange: async () => {
      const [file] = input.files;
      if (!file || !state.keyboard) return;
      state.notice = null;
      try {
        await use(file);
      } catch (error) {
        report(error);
      }
      render();
    },
  });
  input.click();
}

/** Show a message. Good news goes away by itself. */
function tell(notice, values = {}) {
  state.notice = notice;
  state.noticeValues = values;
  clearTimeout(noticeTimer);
  if (notice.startsWith('error')) return;
  noticeTimer = setTimeout(() => {
    state.notice = null;
    root.querySelector('.notice.good')?.remove();
  }, GOOD_NEWS);
}

/* ---------- Profiles ---------- */

/** Where the profiles of a keyboard are stored. */
const profilesKey = (keyboard) => `profiles:${keyboard.id}`;
/** The profile with that id, if there is one. */
const profileBy = (id) => state.profiles.find((p) => p.id === id);
/** The chosen profile, or null for the keyboard itself. */
const chosenProfile = () => profileBy(state.chosen) ?? null;
/** What an entry of the list has, with its changes. */
const setupOf = (id) => {
  if (id === FACTORY) return state.keyboard.factory;
  const profile = profileBy(id);
  return profile ? currentSetup(profile) : state.draft ?? state.snapshot;
};
/** What the screen shows and Apply would write. */
const shownSetup = () => setupOf(state.chosen);
const FIXED_NAMES = { [NOW]: 'keyboardNow', [FACTORY]: 'factory' };
/** Name of an entry of the list, or of the factory settings, which can only be compared. */
const nameOf = (id) => profileBy(id)?.name ?? t(FIXED_NAMES[id]);
/** Name of the chosen one. */
const chosenName = () => nameOf(state.chosen);
/** Name for a new profile. */
const nameFor = (n) => t('profileNumber', { n });

/** All of them but the new one that is not saved yet. */
const savedProfiles = () => state.profiles.filter(({ id }) => id !== state.fresh);

/** Store the profiles, and copy them to the folder in a moment. */
function saveProfiles() {
  if (!storage.write(profilesKey(state.keyboard), JSON.stringify(savedProfiles()))) tell('errorProfilesNotSaved');
  backUpSoon();
}

/* ---------- Automatic backup in a folder ---------- */

/** Name of the file, the same for the folder and for exporting. */
const backupFile = () => `${state.keyboard.id}-profiles.json`;

/** Copy to the folder once the changes stop. */
function backUpSoon() {
  if (folder.state !== 'on') return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(backUpInFolder, BACKUP_DELAY);
}

/** What the folder has, or nothing. A damaged file is set aside, never lost. */
async function readBackup(file) {
  const text = await folder.read(file);
  if (!text?.trim()) return { text, profiles: [], others: [] };
  try {
    return { text, ...parseBackup(text, state.keyboard, state.known) };
  } catch (error) {
    if (error.code !== 'errorProfileFile') throw error;
    await folder.write(file.replace('.json', '-damaged.json'), text);
    return { text: null, profiles: [], others: [] };
  }
}

/** Bring what another computer left in the folder, then leave there what is here. */
async function backUpInFolder() {
  const { keyboard } = state;
  if (!keyboard || folder.state !== 'on') return;
  // Not while something else is going on with the profiles.
  if (backingUp || state.progress !== null || state.renaming !== null) {
    backUpSoon();
    return;
  }
  backingUp = true;
  const key = `folder:${keyboard.id}`;
  const file = backupFile();
  try {
    const { text, profiles: theirs, others } = await readBackup(file);
    if (state.keyboard !== keyboard || folder.state !== 'on') return;
    if (state.progress !== null || state.renaming !== null) {
      backUpSoon();
      return;
    }
    const last = JSON.parse(storage.read(key) ?? '{}');
    const { profiles, changed } = mergeProfiles(savedProfiles(), theirs, last, keyboard);
    if (changed.length > 0) {
      changed.forEach((id) => { if (profileBy(id)) past.add(id, setupOf(id)); });
      const fresh = profileBy(state.fresh);
      state.profiles = fresh ? [...profiles, fresh] : profiles;
      storage.write(profilesKey(keyboard), JSON.stringify(savedProfiles()));
      tell('backupMerged', { n: changed.length });
    }
    const marks = fingerprints(profiles);
    const next = exportProfiles(profiles, keyboard, others);
    if (next !== text) await folder.write(file, next);
    storage.write(key, JSON.stringify({ ...last, ...marks }));
    state.savedAt = new Date();
    // Nothing to redraw while typing, unless there is something new to show.
    if (changed.length > 0 || state.settingsOpen) render();
  } catch (error) {
    console.error(error);
    if (state.keyboard && folder.state === 'on') {
      // The permission may have been taken away in the meantime.
      await folder.remember();
      if (folder.state === 'on') tell('errorBackupFolder');
      render();
    }
  } finally {
    backingUp = false;
  }
}

/** Run something about the folder that came from a click, and show how it ended. */
async function withFolder(action) {
  try {
    if (await action()) await backUpInFolder();
  } catch (error) {
    console.error(error);
    tell('errorBackupFolder');
  }
  render();
}

/** Ask for the folder. */
const chooseFolder = () => withFolder(async () => {
  if (!(await folder.choose())) return false;
  // Another folder: whatever it has is new.
  storage.write(`folder:${state.keyboard.id}`, '{}');
  state.savedAt = null;
  return true;
});
/** Ask the browser to let us in again. */
const resumeFolder = () => withFolder(() => folder.resume());
/** Stop copying to it. */
const forgetFolder = () => withFolder(async () => { await folder.forget(); return false; });

/** Remember the unusual codes on the keyboard, so they can be written back. */
function learnCodes() {
  const key = `codes:${state.keyboard.id}`;
  try {
    const saved = JSON.parse(storage.read(key) ?? '[]');
    if (Array.isArray(saved)) saved.forEach((code) => state.known.add(String(code)));
  } catch {
    // Damaged list: it fills up again with what is on the keyboard.
  }
  unusualCodes(state.snapshot, state.keyboard).forEach((code) => state.known.add(code));
  storage.write(key, JSON.stringify([...state.known]));
}

/** Bring the profiles of this keyboard from storage. */
function loadProfiles() {
  const unsaved = profileBy(state.fresh);
  const saved = storage.read(profilesKey(state.keyboard));
  state.profiles = parseStored(saved, state.keyboard, state.known);
  if (saved && JSON.stringify(state.profiles) !== saved) {
    // Something was left out. Keep the old text in case it can be rescued.
    storage.write(`${profilesKey(state.keyboard)}:damaged`, saved);
  }
  if (unsaved) state.profiles.push(unsaved);
  if (!chosenProfile()) state.chosen = NOW;
}

/** Keep what is on the keyboard now as one more profile. */
function backUp() {
  const date = new Intl.DateTimeFormat(languageTag(state.settings.language), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
  const base = t('backupName', { d: date }).slice(0, LONGEST_NAME - 4);
  const taken = new Set(state.profiles.map((p) => p.name));
  let name = base;
  for (let number = 2; taken.has(name); number += 1) name = `${base} (${number})`;
  state.profiles.push(createProfile(name, state.snapshot));
  tell('backupDone');
  saveProfiles();
  render();
}

/** Colors that cannot be read cannot be kept either. */
const canBackUp = () => !(state.snapshot.unknownPaint && isPainted(state.snapshot.lighting.effect));

/** Whether some profile already has the keys of the keyboard. */
const keysAreSaved = () => [state.keyboard.factory, ...state.profiles.map((p) => p.setup)]
  .some((setup) => compare(state.snapshot, setup, state.keyboard).every(({ type }) => type === 'lighting'));

/** Entry of the list that matches the keyboard now, if there is one. */
function profileOnKeyboard() {
  const matches = (setup) => sameSetup(state.snapshot, setup, state.keyboard);
  const chosen = chosenProfile();
  if (chosen && matches(chosen.setup)) return chosen.id;
  return state.profiles.find((p) => matches(p.setup))?.id ?? null;
}

/** Forget a new profile that was never saved. */
function dropFresh() {
  if (state.fresh === null) return;
  state.profiles = savedProfiles();
  if (state.chosen === state.fresh) state.chosen = NOW;
  state.fresh = null;
}

/** Go to an entry of the list. */
function choose(id) {
  // Left without a single change: it was opened by mistake or just to look.
  if (id !== state.fresh && !profileBy(state.fresh)?.draft) dropFresh();
  state.chosen = id;
  state.renaming = null;
  state.deleting = null;
  render();
}

/** Start a new profile from what is on screen. */
function createNew() {
  if (state.fresh === null) {
    const profile = createProfile(freeName(state.profiles, nameFor), shownSetup());
    state.profiles.push(profile);
    state.fresh = profile.id;
  }
  state.query = '';
  state.chosen = state.fresh;
  state.deleting = null;
  state.renaming = null;
  render();
  focusName();
}

/** The new profile stays. The changes it was made from are in it now. */
function settleFresh() {
  const profile = profileBy(state.fresh);
  if (state.draft && profile && sameSetup(state.draft, profile.setup, state.keyboard)) state.draft = null;
  state.fresh = null;
}

/** Save the new profile. */
function keepFresh() {
  settleFresh();
  saveProfiles();
  render();
}

/** Go to the name, ready to type another. */
function focusName() {
  const field = document.getElementById('profile-name');
  field.scrollIntoView({ block: 'nearest' });
  field.focus();
  field.select();
}

/** Change the name of a profile. */
function startRename(id) {
  state.deleting = null;
  state.renaming = id;
  render();
  focusName();
}

/** The field being typed in is not rebuilt, only the stored name changes. */
function rename(id, text) {
  profileBy(id).name = text.trim() || nameFor(1);
  saveProfiles();
}

/** The name is finished. */
function renamed() {
  if (state.renaming === null) return;
  state.renaming = null;
  // Wait for the click that took the focus away, or its button would be
  // replaced before the click reaches it.
  setTimeout(() => { if (state.renaming === null) render(); }, 200);
}

/** Delete a profile for good. */
function removeProfile(id) {
  state.profiles = state.profiles.filter((p) => p.id !== id);
  saveProfiles();
  choose(state.chosen === id ? NOW : state.chosen);
}

/** Undo and redo of what is chosen. Each keyboard has its own without a profile. */
const pastKey = () => chosenProfile()?.id ?? `${state.keyboard.id}:${NOW}`;

/** Change what is chosen, and remember how it was. */
function edit(setup) {
  past.add(pastKey(), shownSetup());
  replaceSetup(setup);
}

/** The same, without a step to undo. */
function replaceSetup(setup) {
  const profile = chosenProfile();
  if (profile) {
    setDraft(profile, setup, state.keyboard);
    saveProfiles();
  } else {
    changeKeyboard(setup);
  }
  render();
}

/** Keep a change to what is on the keyboard, or drop it when nothing is different. */
function changeKeyboard(setup) {
  const { snapshot } = state;
  // Colors that nobody could read stay on the keyboard until someone paints over them.
  const unknownPaint = Boolean(snapshot.unknownPaint) && setup.paint?.every((color, at) => color === snapshot.paint[at]);
  const next = { ...toSetup(setup), unknownPaint };
  state.draft = sameSetup(snapshot, next, state.keyboard) ? null : next;
}

/** @param {'undo'|'redo'} way */
function goBack(way) {
  if (!canEdit()) return;
  const setup = past.go(pastKey(), way, shownSetup());
  if (setup) replaceSetup(setup);
}

/** What a click on a letter key or on any other means for the zones. */
const inZone = (zone) => ({ id }) => (id.length === 1) === (zone === 'letters');

/**
 * Color of one of the two zones. The effect has a hue for each one but a
 * single saturation, so red and white cannot be together in it. Then the same
 * picture is made with a color per key.
 */
function colorZone(zone, hue, saturation, final) {
  const setup = shownSetup();
  const { lighting } = setup;
  const wrap = (n) => ((n % 256) + 256) % 256;
  const zones = { letters: [lighting.hue, lighting.saturation], others: [wrap(lighting.hue + lighting.speed), lighting.saturation] };
  zones[zone] = [hue, saturation];
  const { letters, others } = zones;
  if (letters[1] === others[1]) {
    editLighting({ hue: letters[0], saturation, speed: wrap(others[0] - letters[0]) }, final);
    return;
  }
  let next = withLighting(setup, { effect: paintEffect(state.keyboard) });
  for (const [name, [ownHue, ownSaturation]] of Object.entries(zones)) {
    const [r, g, b] = hsv(ownHue / 255, ownSaturation / 255, 1);
    next = withPaint(next, state.keyboard, paintable(state.keyboard).filter(inZone(name)), (r << 16) | (g << 8) | b);
  }
  if (!final) {
    showLights(next);
    return;
  }
  tell('zonesPainted');
  edit(next);
  // Ready to go on with the color of the same keys.
  selectSome(zone);
}

/** Change the lighting. `final` is false while a slider moves. */
function editLighting(values, final) {
  const { lighting } = shownSetup();
  const next = { ...lighting, ...values, effect: lighting.effect };
  let setup = withLighting(shownSetup(), fitLighting('effect' in values ? withEffect(next, values.effect) : next, state.keyboard));
  if (isPainted(values.effect) && !setup.paint) setup = { ...setup, paint: [...state.snapshot.paint] };
  if (final) {
    edit(setup);
    return;
  }
  // Still moving: only the preview follows, so the slider is not rebuilt.
  showLights(setup);
}

/** Show some lighting on the drawing. */
const showLights = ({ lighting, paint = null }) => board.setScene({
  // Without two real zones the keyboard shows one color, and so does the drawing.
  lighting: lighting.effect === ZONES_EFFECT && state.snapshot.paint === null ? { ...lighting, effect: 1 } : lighting,
  paint, animate: state.settings.animate, dark: isDark(),
});

/** Everything can be edited, but not while reading or writing. */
const canEdit = () => state.progress === null;

/** Choose one key, or several to edit them together. */
function selectKeys(ids) {
  state.together = new Set(ids.length > 1 || state.several ? ids : []);
  if (ids.length > 0) state.selected = ids.at(-1);
  render();
}

/** Choose several keys with plain clicks, for who does not know about Shift. */
function chooseSeveral(on) {
  const ids = [...state.together];
  state.several = on;
  selectKeys(ids);
}

/** Add a key to the ones chosen, or take it out. */
function toggleKey(id) {
  if (!canEdit()) {
    selectKeys([id]);
    return;
  }
  // The knob is edited in its own way, so it is never part of a group.
  if (id === state.keyboard.knob?.key) return;
  const start = state.several ? [] : [state.selected].filter((one) => one !== state.keyboard.knob?.key);
  const ids = new Set(state.together.size ? state.together : start);
  if (!ids.delete(id)) ids.add(id);
  selectKeys([...ids]);
}

/** Keys that a color would go to. The knob has no light. */
const keysToColor = () => paintable(state.keyboard)
  .filter(({ id }) => (state.together.size || state.several ? state.together.has(id) : id === state.selected));

/** First the keys, then the color. While the color is still moving, only the drawing follows. */
function colorKeys(color, final) {
  const setup = withPaint(shownSetup(), state.keyboard, keysToColor(), color);
  if (final) edit(setup);
  else showLights(setup);
}

/** Choose all the keys, the letters or the others. */
function selectSome(which) {
  selectKeys(paintable(state.keyboard).filter((key) => which === 'all' || inZone(which)(key)).map(({ id }) => id));
}

/** Add the profiles of a file. */
function importFile(text) {
  const added = importProfiles(text, state.keyboard, state.known, state.profiles);
  state.profiles.push(...added);
  saveProfiles();
  if (state.notice === null) tell('imported', { n: added.length });
  state.settingsOpen = false;
}

/* ---------- Writing to the keyboard ---------- */

/** Make the keyboard match a setup. See `write`. */
const writeSetup = (setup) => write(() => connection.apply(setup, state.known, onProgress));

/**
 * Change the keyboard and show the result.
 * @param {() => Promise<object>} action Gives what the keyboard has at the end.
 * @returns {Promise<boolean>} Whether everything was written.
 */
async function write(action) {
  if (state.progress !== null) return false;
  state.notice = null;
  state.writing = true;
  state.progress = 0;
  render();
  let written = false;
  try {
    const snapshot = await action();
    if (state.keyboard) {
      state.snapshot = snapshot;
      written = true;
    }
  } catch (error) {
    if (state.keyboard) {
      report(error);
      if (!['errorBlocked', 'errorVerify', 'errorNeedsPaint', 'errorScreen', 'errorScreenStopped'].includes(error.code)) state.notice = 'errorStopped';
      try {
        // Show what is really on the keyboard after stopping halfway.
        const snapshot = await connection.read(() => {});
        if (state.keyboard) state.snapshot = snapshot;
      } catch (second) {
        console.error(second);
      }
    }
  } finally {
    state.writing = false;
    state.progress = null;
    render();
  }
  return written;
}

/** Write what is on screen to the keyboard. */
async function applyChosen() {
  const profile = chosenProfile();
  const setup = structuredClone(shownSetup());
  const name = chosenName();
  if (setup.unknownPaint) setup.paint = null;
  if (!(await writeSetup(setup))) return;
  if (!profile) {
    state.draft = null;
    tell('optionsSaved');
    render();
    return;
  }
  tell('statusDone', { p: name });
  // A keyboard that has a few steps for each value says exactly which ones it has now.
  if (state.keyboard.lights) setup.lighting = { ...state.snapshot.lighting };
  // On the keyboard, so it is worth keeping.
  if (state.fresh === profile.id) settleFresh();
  profile.setup = setup;
  setDraft(profile, currentSetup(profile), state.keyboard);
  if (sameSetup(currentSetup(profile), setup, state.keyboard)) profile.draft = null;
  saveProfiles();
  render();
}

/** Ask for the image of the screen of the S98. */
const choosePicture = () => openFile(async (file) => { state.picture = await openPicture(file); }, 'image/*');

/** Send it. The keyboard sets the pace. */
async function sendPicture() {
  const { transport } = connection;
  const { frames, delay } = state.picture;
  state.sending = new AbortController();
  const { signal } = state.sending;
  const sent = await write(async () => {
    await transport.showFrames(frames, delay, { onProgress, signal });
    return state.snapshot;
  });
  state.sending = null;
  if (sent) {
    state.picture = null;
    tell('imageSent');
  }
  render();
}

/** Write the settings of the keyboard itself. */
async function saveOptions() {
  const { driver } = connection;
  const wanted = { ...driver.options, ...state.options };
  if (await write(async () => { await driver.setOptions(wanted); return state.snapshot; })) {
    state.options = {};
    board.showStatus(driver.status);
    tell('optionsSaved');
    render();
  }
}

/** Leave the keyboard as it came. The profiles stay. */
async function resetKeyboard() {
  state.settingsOpen = false;
  state.askingReset = false;
  const { driver } = connection;
  const done = driver
    ? await write(() => driver.reset(onProgress))
    : await writeSetup(structuredClone(state.keyboard.factory));
  if (done) {
    state.options = {};
    if (driver) board.showStatus(driver.status);
    state.draft = null;
    tell('resetDone');
    choose(NOW);
  }
}

/* ---------- Connection ---------- */

/** Show a problem in the language of the page. */
function report(error) {
  console.error(error);
  tell(error.code && t(error.code) !== error.code ? error.code : 'errorUnexpected', error.values);
}

/** Follow a reading or a writing, redrawing only for whole percents. */
function onProgress(done) {
  const before = Math.round((state.progress ?? 0) * 100);
  state.progress = done;
  if (Math.round(done * 100) !== before) render();
}

/** Open the keyboard that `findDevice` gives, unless there is one already. */
async function connect(findDevice) {
  const taken = () => state.progress !== null || state.snapshot;
  if (taken()) return;
  state.notice = null;
  /** Several can be waiting for the same keyboard. Only the one that opens it may end the progress. */
  let opening = false;
  try {
    const device = await findDevice();
    // Something else may have connected while the list was open.
    if (!device || taken()) return;
    opening = true;
    onProgress(0);
    render();
    state.snapshot = await connection.open(device, onProgress);
    state.keyboard = connection.keyboard;
    state.deviceName = connection.deviceName;
    state.layer = 0;
    state.selected = 'Esc';
    state.together = new Set();
    learnCodes();
    loadProfiles();
    state.chosen = profileOnKeyboard() ?? NOW;
    backUpSoon();
    const Drawing = connection.driver ? S98Board : Board;
    board = new Drawing(state.keyboard, {
      onSelect: (id) => (state.several && canEdit() ? toggleKey(id) : selectKeys([id])),
      onToggle: toggleKey,
      onGroup: (ids) => selectKeys(canEdit() ? [...new Set([...(state.several ? state.together : []), ...ids])] : ids.slice(0, 1)),
    });
    if (connection.driver) startClock();
  } catch (error) {
    report(error);
  } finally {
    if (opening) state.progress = null;
    render();
  }
}

/** What only the S98 has: its clock and its Win lamp. */
function startClock() {
  state.clock = new Clock(connection.transport);
  board.showStatus(connection.driver.status);
  state.clock.every(() => { if (state.settings.keepTime) setTime(); });
  if (state.settings.keepTime) setTime();
}

/** Only one at a time, and nothing after the keyboard is gone. */
async function setTime() {
  const { clock } = state;
  if (!clock || clock.busy) return;
  clock.busy = true;
  render();
  try {
    await clock.set();
    if (state.notice === 'errorSilent') state.notice = null;
  } catch (error) {
    if (state.clock === clock) report(error);
  } finally {
    clock.busy = false;
    if (state.clock === clock) render();
  }
}

/** Leave the page as it was before connecting. */
function forget() {
  state.clock?.stop();
  state.clock = null;
  board?.destroy();
  board = null;
  state.notice = null;
  state.sending?.abort();
  Object.assign(state, { draft: null, options: {}, picture: null, sending: null, battery: null, panel: null, wanted: '', test: null, fresh: null, several: false, snapshot: null, keyboard: null, known: new Set(), renaming: null, deleting: null, askingReset: false });
}

/** Let go of the keyboard. */
async function disconnect() {
  forget();
  render();
  await connection.close();
}

/** Read everything again. */
async function readAgain() {
  if (state.progress !== null) return;
  state.notice = null;
  state.progress = 0;
  render();
  try {
    const snapshot = await connection.read(onProgress);
    // The cable may have come out while reading.
    if (state.keyboard) state.snapshot = snapshot;
  } catch (error) {
    if (state.keyboard) report(error);
  } finally {
    state.progress = null;
    render();
  }
}

/** Follow lighting changes made with the Fn keys. */
async function readChanges() {
  if (!state.snapshot || state.progress !== null || state.renaming !== null || document.hidden) return;
  const { snapshot } = state;
  const before = JSON.stringify(connection.driver?.options);
  try {
    const lighting = await connection.readLighting((status) => board.showStatus(status));
    // A new reading or a disconnection may have happened in the meantime.
    if (state.snapshot !== snapshot) return;
    if (connection.driver?.wasReset) {
      // Someone held Fn + Space: the keys and their colors are other ones too.
      await readAgain();
      return;
    }
    if (connection.driver) board.showStatus(connection.driver.status);
    if (Object.keys(lighting).every((field) => lighting[field] === snapshot.lighting[field])) {
      if (JSON.stringify(connection.driver?.options) !== before) render();
      return;
    }
    const profile = chosenProfile();
    if (profile && followIn(profile, snapshot.lighting, lighting)) saveProfiles();
    // Changes to other things stay. So does lighting that is being changed here.
    const own = { setup: snapshot, draft: state.draft };
    followIn(own, snapshot.lighting, lighting);
    state.snapshot = { ...snapshot, lighting };
    if (own.draft) changeKeyboard(own.draft);
    render();
  } catch {
    // One lost answer is not worth a warning: it tries again soon.
  }
}

/** Look for changes for as long as the app is open. The next time counts from the end of the last one, so they never pile up. */
async function followLighting() {
  const start = performance.now();
  await readChanges();
  setTimeout(followLighting, connection.driver ? Math.max(S98_REST, (performance.now() - start) * 2) : LIGHTING_PERIOD);
}

/** Follow the small lights of the keyboard, and Fn while testing the keys. */
async function followStatus() {
  if (state.snapshot && hasStatus(state.snapshot.firmware) && state.progress === null && !document.hidden) {
    try {
      const status = await connection.readStatus(state.snapshot.firmware);
      board?.setSmallLights(status);
      const news = state.battery !== status.battery;
      state.battery = status.battery;
      if (state.test?.layer(status.layer)) render();
      // Only the header, so nothing being typed or opened is disturbed.
      else if (news) root.querySelector('.top').replaceWith(header());
    } catch {
      // One lost answer is not worth a warning.
    }
  }
  setTimeout(followStatus, state.test ? TEST_PERIOD : STATUS_PERIOD);
}

/* ---------- Screen ---------- */

/** Change a setting of the app and keep it. */
function changeSetting(field, value) {
  state.settings = { ...state.settings, [field]: value };
  storage.write('settings', JSON.stringify(state.settings));
  t = translator(state.settings.language);
  render();
}

/** Close the settings and go back to their button. */
function closeSettings() {
  state.settingsOpen = false;
  state.askingReset = false;
  render();
  document.getElementById('gear').focus();
}

/** Top of the page. */
const header = () => h('header', { class: 'top' },
  h('h1', {}, APP.name),
  h('div', { class: 'top-tools' },
    state.snapshot && folder.state === 'paused' && h('button', { type: 'button', id: 'backup-resume', class: 'link', onclick: resumeFolder }, t('backupPaused')),
    state.snapshot && state.battery !== null && h('span', { class: 'status', id: 'battery', title: t.say('Battery level') },
      icon(ICONS.battery), state.battery < 100 ? t('charging', { n: state.battery }) : '100%'),
    state.snapshot && h('span', { class: 'status' }, icon(ICONS.plug), `${state.deviceName} - ${t('connected')}`),
    state.snapshot && h('button', { type: 'button', class: 'link', onclick: disconnect }, t('disconnect')),
    h('button', {
      type: 'button', id: 'gear', class: 'square', title: t('settings'), 'aria-label': t('settings'),
      onclick: () => {
        state.settingsOpen = true;
        render();
        document.getElementById('setting-theme').focus();
      },
    }, icon(ICONS.gear, { size: 22 }))));

/** The message, if there is one. */
const notice = () => state.notice && h('div', {
  class: `notice${state.notice.startsWith('error') ? '' : ' good'}`, role: 'alert',
}, h('span', {}, t(state.notice, state.noticeValues)),
  h('button', {
    type: 'button', class: 'square', 'aria-label': t('dismiss'), title: t('dismiss'),
    onclick: () => { state.notice = null; render(); },
  }, icon(ICONS.close)));

/** Which layer the key card is about. Most people only ever need the first one. */
const layerPicker = () => h('label', { class: 'layer' }, t('layer'),
  h('select', { id: 'layer', onchange: (e) => { state.layer = Number(e.target.value); render(); } },
    Array.from({ length: state.snapshot.layers }, (_, i) => h('option', { value: i, selected: i === state.layer }, state.keyboard.layers[i] ?? String(i)))));

/** Start the test of the keys, or start it again. */
function startTest() {
  state.test = new KeyTest(state.snapshot, state.keyboard);
  // So that no button answers to the keys.
  document.activeElement?.blur();
  render();
}

/** The keyboard as it is now, with a light under every key that already answered. */
function testScreen() {
  const { keyboard, snapshot, test } = state;
  const paint = new Array(keyboard.matrix.rows * keyboard.matrix.cols).fill(0);
  keyboard.rows.flat().filter(({ id }) => test.done.has(id))
    .forEach(({ id, row, col }) => { paint[row * keyboard.matrix.cols + col] = test.bouncing.has(id) ? 0xff5030 : 0x00e676; });
  board.showLayer(snapshot, keyboard.mainLayers[0], t.say);
  board.markFound(new Set());
  board.select(new Set());
  board.markKnob([...test.done].map((id) => (id === keyboard.knob?.key ? 'press' : id)).filter((id) => ['press', 'turnLeft', 'turnRight'].includes(id)));
  board.setScene({
    lighting: { ...snapshot.lighting, effect: paintEffect(keyboard), brightness: 255 }, paint, animate: false, dark: isDark(),
  });
  return h('main', { class: 'main test' }, board.element, testPanel(t, {
    total: test.total, missing: test.missing, bouncing: [...test.bouncing], fn: test.fn, seesFn: hasStatus(snapshot.firmware), hint: keyboard.lights ? 'testHintKeys' : 'testHint',
  }, {
    onRestart: startTest,
    onFinish: () => { state.test = null; render(); },
  }));
}

/** Close what is over the page and go back to where it was opened from. */
function closePanel() {
  const id = state.panel.id ?? state.panel.one;
  state.panel = null;
  render();
  document.getElementById(`more-${id}`)?.focus();
}

/** Open a panel over the page. */
function openPanel(panel) {
  state.panel = panel;
  render();
  document.getElementById('close').focus();
}

/** Compare an entry of the list with another. */
function openCompare(id) {
  // Against what is on the keyboard, or the factory settings if that is the one.
  const now = profileOnKeyboard() ?? NOW;
  openPanel({ kind: 'compare', one: id, other: id === now || id === NOW ? FACTORY : now });
}

/** The panel that is open, if there is one. */
function toolPanel() {
  const { panel, keyboard } = state;
  if (!panel || !state.snapshot) return null;
  if (panel.kind === 'compare') {
    const options = [NOW, FACTORY, ...savedProfiles().map(({ id }) => id)].map((id) => [id, nameOf(id)]);
    return comparePanel(t, { ...panel, options, setupOf, keyboard }, {
      onChange: (field, id) => { panel[field] = id; render(); },
      onClose: closePanel,
    });
  }
  const name = nameOf(panel.id);
  return sheetPanel(t, { name, sheet: shortcuts(setupOf(panel.id), keyboard, baseOf(keyboard, state.layer)), keyboard }, {
    onClose: closePanel,
    onImage: (canvas) => canvas.toBlob((blob) => download(blob, `${name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'keyboard'}.png`)),
  });
}

/** Search field for the keys. The answer lights up on the drawing. */
const keyFinder = (setup) => finder(t, {
  query: state.wanted,
  look: (query) => find(query, setup, state.keyboard, baseOf(state.keyboard, state.layer), t.say),
  keyboard: state.keyboard,
}, {
  onQuery: (query, places) => {
    state.wanted = query;
    board.markFound(new Set(places.flatMap(({ held, key }) => [held, key])));
  },
  onGo: ({ layer, key, turn }) => {
    state.layer = layer;
    state.knobPart = turn ?? 2;
    state.several = false;
    selectKeys([key]);
  },
});

/** The page with a keyboard connected. */
function keyboardScreen() {
  if (state.test) return testScreen();
  const { keyboard, layer, selected } = state;
  const profile = chosenProfile();
  const setup = shownSetup();
  const busy = state.progress !== null;
  const { together } = state;
  const changes = withoutTwins(compare(state.snapshot, setup, keyboard), keyboard);
  const lost = changes.some(({ type }) => type === 'key' || type === 'knob') ? lostKeys(state.snapshot, setup, keyboard) : [];
  const { undo, redo } = past.can(pastKey());

  board.showLayer(setup, layer, t.say);
  board.markKnob([]);
  const { several } = state;
  board.select(together.size || several ? together : new Set([selected]));
  showLights(setup);

  const key = keyboard.rows.flat().find((k) => k.id === selected);
  const groupField = selected === keyboard.knob?.key ? 'knobGroup' : 'keyGroup';
  const reading = busy && !state.writing;
  const readText = reading ? t('reading', { n: Math.round(state.progress * 100) }) : t('readAgain');
  const keyCard = together.size || several ? groupPanel(t, {
    keyboard, setup, layer, ids: together, group: state.keyGroup, layers: layerPicker(),
  }, {
    onKeys: (code) => edit(withKeys(shownSetup(), keyboard, layer, keyboard.rows.flat().filter(({ id }) => together.has(id)), code)),
    onGroup: (group) => { state.keyGroup = group; render(); },
    onClear: () => selectKeys(several ? [] : [selected]),
  }) : keyPanel(t, {
    keyboard, setup, layer, selected, part: state.knobPart, group: state[groupField], layers: layerPicker(),
  }, {
    onPart: (part) => { state.knobPart = part; render(); },
    onGroup: (group) => { state[groupField] = group; render(); },
    onKey: (code) => edit(withKey(shownSetup(), keyboard, layer, key, code)),
    onKnob: (turn, code) => edit(withKnob(shownSetup(), keyboard, layer, turn, code)),
  });
  const lightCard = lightingPanel(t, {
    keyboard,
    unknown: setup.unknownPaint === true,
    lighting: setup.lighting,
    canPaint: state.snapshot.paint !== null,
    onKnob: !several && together.size === 0 && selected === keyboard.knob?.key,
    colors: keysToColor().map(({ row, col }) => setup.paint?.[row * keyboard.matrix.cols + col] ?? 0xffffff),
  }, {
    onChange: editLighting,
    onColor: colorKeys,
    onSelect: selectSome,
    onZone: colorZone,
  });
  const aboutCard = !profile && nowPanel(t, backUp, canBackUp());
  // The S98 has more cards. They go in columns, so a tall one leaves no hole next to it.
  let cards = [keyCard, lightCard, aboutCard];
  if (keyboard.lights) {
    const [screen, own] = [screenPanel(), keyboardPanel(busy)];
    cards = [[keyCard, aboutCard, own], [lightCard, screen]]
      .map((column) => h('div', { class: 'card-column' }, column));
  }
  return h('div', { class: 'layout' },
    sidebar(t, {
      profiles: state.profiles,
      changed: state.draft !== null,
      chosen: state.chosen,
      onKeyboard: profileOnKeyboard(),
      query: state.query,
      renaming: state.renaming,
      fresh: state.fresh,
      deleting: state.deleting,
    }, {
      choose,
      create: createNew,
      keep: keepFresh,
      drop: () => { dropFresh(); render(); },
      search: (text) => { state.query = text; },
      startRename,
      rename,
      renamed,
      askDelete: (id) => {
        state.deleting = id;
        state.renaming = null;
        render();
        document.getElementById('delete-no').focus();
      },
      cancel: () => { state.deleting = null; render(); },
      remove: removeProfile,
      compare: openCompare,
      sheet: (id) => openPanel({ kind: 'sheet', id }),
      pin: (id) => {
        profileBy(id).pinned = !profileBy(id).pinned;
        saveProfiles();
        render();
      },
    }),
    h('main', { class: 'main' },
      h('div', { class: 'toolbar' },
        h('div', { class: 'row-actions' },
          ['undo', 'redo'].map((way) => h('button', {
            type: 'button', id: way, class: 'square', disabled: busy || !{ undo, redo }[way], title: t(way), 'aria-label': t(way), onclick: () => goBack(way),
          }, icon(way === 'undo' ? ICONS.back : ICONS.forward))),
          h('button', {
            type: 'button', id: 'several', class: 'button', disabled: busy, 'aria-pressed': String(several), onclick: () => chooseSeveral(!several),
          }, icon(ICONS.several, { size: 18 }), t('several')),
          h('button', { type: 'button', id: 'test', class: 'button', disabled: busy, onclick: startTest },
            icon(ICONS.keyboard, { size: 18 }), t('testTitle'))),
        h('div', { class: 'row-actions' },
          // The S98 is followed all the time, and the rest it does not tell.
          !connection.driver && h('button', {
            type: 'button', id: 'read-again', class: 'square', disabled: busy, onclick: readAgain,
            title: readText, 'aria-label': readText,
          }, icon(ICONS.reload, { className: reading ? 'spin' : '' })),
          applyButtons(t, {
            changes, hasDraft: Boolean(profile ? profile.draft : state.draft), progress: state.writing && !state.sending ? state.progress : null,
          }, {
            apply: applyChosen,
            discard: () => { edit(profile?.setup ?? state.snapshot); },
          }))),
      keyFinder(setup),
      board.element,
      h('p', { class: 'hint', id: 'hint' }, t(several ? 'severalHint' : 'selectHint')),
      changes.length > 0 && differences(t, {
          name: profile?.name, changes, keyboard, open: state.showChanges, unsaved: !keysAreSaved() && canBackUp(), lost: lost.length > 0 ? lostText(t, lost, keyboard) : state.snapshot.unknownPaint && !setup.unknownPaint && isPainted(setup.lighting.effect) && t('colorsReplaced'),
        }, { onToggle: (open) => { state.showChanges = open; }, onBackup: backUp }),
      // Nothing to touch while writing, but it stays where it is.
      h('div', { class: 'cards', inert: busy }, cards)));
}

/* ---------- Clock of the S98 ---------- */

/** Two digits. */
const two = (n) => String(n).padStart(2, '0');

/** Runs on every whole second, without rebuilding the page. */
function showClock() {
  const now = new Date();
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join(':');
  const field = document.getElementById('clock-time');
  if (field) field.textContent = time;
  if (state.clock?.setAt) board.showTime([now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-'), time);
}

/** Call `showClock` on every whole second. */
function clockTick() {
  showClock();
  setTimeout(clockTick, 1000 - (Date.now() % 1000));
}

/** Settings of the S98 itself. */
function keyboardPanel(busy) {
  const now = connection.driver?.options ?? {};
  const options = { ...now, ...state.options };
  return optionsPanel(t, {
    facts: `${state.keyboard.name} ${REGIONS[connection.transport?.device.productId] ?? ''}, firmware ${state.snapshot.firmware}`,
    busy, options, slowPort: connection.transport?.slowPort, changed: Object.keys(options).some((field) => options[field] !== now[field]),
  }, {
    onChange: (values) => { Object.assign(state.options, values); render(); },
    onSave: saveOptions,
  });
}

/** Clock and image of the screen of the S98. */
function screenPanel() {
  const { clock } = state;
  const last = clock.setAt && new Intl.DateTimeFormat(languageTag(state.settings.language), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(clock.setAt);
  return clockPanel(t, {
    busy: clock.busy, keep: state.settings.keepTime, last, confirmed: clock.confirmed,
  }, {
    onSet: setTime,
    onKeep: (on) => { changeSetting('keepTime', on); if (on) setTime(); },
  }, pictureField(t, { picture: state.picture, busy: state.progress !== null, progress: state.sending && state.progress }, {
    onChoose: choosePicture, onSend: sendPicture, onStop: () => state.sending?.abort(),
  }));
}

/** Rebuild the page around the keyboard drawing, which is kept as it is. */
function render() {
  const { language } = state.settings;
  document.title = APP.name;
  document.documentElement.lang = languageTag(language);
  document.documentElement.dir = direction(language);
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';

  const focused = document.activeElement?.id;
  const caret = document.activeElement?.matches('input:is([type=text], [type=search])') ? document.activeElement.selectionEnd : null;
  const inBoard = board?.element.contains(document.activeElement) ? document.activeElement : null;
  const scroll = board?.element.scrollLeft ?? 0;
  const listScroll = document.getElementById('profile-list')?.scrollTop ?? 0;
  const screen = state.snapshot
    ? keyboardScreen()
    : connectScreen(t, { progress: state.progress, onConnect: () => connect(() => connection.choose()) });

  root.replaceChildren(...[
    header(), notice(), screen, toolPanel(),
    state.settingsOpen && settingsPanel(t, state.settings, {
      connected: state.snapshot !== null,
      busy: state.progress !== null,
      askingReset: state.askingReset,
      reports: Boolean(connection.driver),
      hasProfiles: state.profiles.length > 0,
      folder,
      savedAt: state.savedAt && new Intl.DateTimeFormat(languageTag(language), { dateStyle: 'medium', timeStyle: 'short' }).format(state.savedAt),
    }, {
      onChange: changeSetting,
      onClose: closeSettings,
      onImport: () => openFile(async (file) => {
        if (file.size > LARGEST_FILE) throw Object.assign(new Error('too large'), { code: 'errorProfileFile' });
        importFile(await file.text());
      }),
      onExport: () => download(new Blob([exportProfiles(savedProfiles(), state.keyboard)], { type: 'application/json' }), backupFile()),
      onReport: async () => {
        try {
          download(new Blob([JSON.stringify(await connection.driver.report(), null, 1)], { type: 'application/json' }), `${state.keyboard.id}-report.json`);
        } catch (error) {
          report(error);
          render();
        }
      },
      onAskReset: () => { state.askingReset = true; render(); document.getElementById('reset-no').focus(); },
      onCancelReset: () => { state.askingReset = false; render(); document.getElementById('reset').focus(); },
      onReset: resetKeyboard,
      onFolder: chooseFolder,
      onForgetFolder: forgetFolder,
      onResume: resumeFolder,
    }),
  ].filter(Boolean));

  showClock();
  if (board) board.element.scrollLeft = scroll;
  if (listScroll) document.getElementById('profile-list')?.scrollTo(0, listScroll);
  if (inBoard) inBoard.focus({ preventScroll: true });
  else if (focused) {
    const field = document.getElementById(focused);
    field?.focus({ preventScroll: true });
    if (caret !== null) field?.setSelectionRange?.(caret, caret);
  }
}

/* ---------- Real keys move the drawing ---------- */

/** Fields and panels, where the keys have their own use. */
const inField = (target) => target instanceof Element && target.closest('select, input, .veil') !== null;

/** Fields where the browser has an undo of its own. */
const isTyping = (target) => target instanceof Element && target.matches('input:is([type=text], [type=search])');

/** What the browser knows about the small lights. The drawing has the ones of its keyboard. */
const locks = (event) => ({ capsLock: event.getModifierState('CapsLock'), numLock: event.getModifierState('NumLock') });

addEventListener('keydown', (event) => {
  if (!board) return;
  const letter = /^[a-z]$/i.test(event.key) ? event.key.toLowerCase() : event.code.replace('Key', '').toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.altKey && ['z', 'y'].includes(letter) && !state.test && !state.panel && !state.settingsOpen && !isTyping(event.target)) {
    event.preventDefault();
    goBack(letter === 'y' || event.shiftKey ? 'redo' : 'undo');
  }
  if (state.test && !state.settingsOpen && !state.panel) {
    // Nothing the keys usually do may get in the way.
    event.preventDefault();
    if (!event.repeat && state.test.press(codeOf(event), performance.now())) render();
  }
  const turn = turnFromEvent(event);
  if (turn) board.turnKnob(turn);
  board.setSmallLights(locks(event));
  const id = board.keyOf(event);
  if (!id) return;
  // Typing with a key of the drawing focused must not scroll or press it.
  if (board.element.contains(event.target) && !['Tab', 'Enter', 'Space'].includes(id)
    && !inField(event.target) && !event.ctrlKey && !event.metaKey && !event.altKey) event.preventDefault();
  if (!event.repeat) board.press(id, true);
});
addEventListener('keyup', (event) => {
  if (!board) return;
  if (state.test && !state.settingsOpen) {
    event.preventDefault();
    state.test.release(codeOf(event), performance.now());
  }
  board.setSmallLights(locks(event));
  const id = board.keyOf(event);
  if (id) board.press(id, false);
});
// Moving the mouse also tells, so nothing has to be pressed first. When the page
// is rebuilt under a mouse that is still, the browser makes up an event that
// does not move and says that every light is off: that one is left out.
addEventListener('pointermove', (event) => {
  if (event.movementX || event.movementY) board?.setSmallLights(locks(event));
}, { passive: true });
addEventListener('pointerdown', (event) => board?.setSmallLights(locks(event)), { passive: true });
addEventListener('blur', () => board?.releaseAll());

/* ---------- Start ---------- */

darkSystem.addEventListener('change', render);
// Another tab of the app changed the profiles: follow it instead of overwriting.
addEventListener('storage', (event) => {
  if (!state.keyboard || state.progress !== null || !event.key?.endsWith(profilesKey(state.keyboard))) return;
  loadProfiles();
  render();
});
// Back from another program, or from the other computer.
addEventListener('focus', backUpSoon);
setTimeout(followLighting, LIGHTING_PERIOD);
clockTick();
followStatus();
connection.hid?.addEventListener('disconnect', ({ device }) => {
  if (!connection.owns(device)) return;
  connection.close();
  forget();
  state.notice = 'errorLost';
  render();
});
connection.hid?.addEventListener('connect', () => {
  if (!state.settings.autoConnect) return;
  connect(async () => {
    const device = await connection.known();
    if (device && isS98(device)) await new Promise((resolve) => { setTimeout(resolve, WAKE_UP); });
    return device;
  });
});

addEventListener('beforeunload', (event) => { if (state.sending) event.preventDefault(); });

if (!connection.available) state.notice = 'errorUnsupportedBrowser';
render();
folder.remember().then(() => { backUpSoon(); if (state.snapshot) render(); });
if (connection.available && state.settings.autoConnect) connect(() => connection.known());
