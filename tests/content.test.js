import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { checksum } from '../src/checksum.js';
import {
  EFFECTS, effectAt, hsv, toHueSaturation, turnsPerSecond, withEffect,
} from '../src/effects.js';
import { KEY_NAMES, LANGUAGES, LOCALES, languageTag, translator } from '../src/i18n.js';
import { CHOICES, describe, matchesLegend } from '../src/keycodes.js';
import { KEYBOARDS, keysOf } from '../src/keyboards/index.js';
import {
  createProfile, currentSetup, exportProfiles, followLighting, freeName, importProfiles, parseStored, setDraft,
} from '../src/profiles.js';
import { compare, withKey } from '../src/setup.js';
import { createStorage, loadSettings } from '../src/storage.js';
import { FACTORY_KEYMAP } from './fake-keyboard.js';

import s98 from '../src/keyboards/rk-s98.js';

const [r65] = KEYBOARDS;
const snapshot = () => ({
  protocol: 12, firmware: 0, layers: 9, keymap: [...FACTORY_KEYMAP],
  knob: Array.from({ length: 9 }, () => [0xaa, 0xa9]),
  lighting: { brightness: 255, effect: 6, speed: 153, hue: 0, saturation: 255 },
});
const date = new Date('2026-12-23T16:48:00Z');

test('finds exactly what changed', () => {
  const now = snapshot();
  assert.deepEqual(compare(snapshot(), now, r65), []);
  now.keymap[16 + 7] = 0x14;
  now.knob[1][0] = 0x52;
  now.lighting.effect = 12;
  assert.deepEqual(compare(snapshot(), now, r65), [
    { type: 'key', layer: 0, key: 'U', from: 0x18, to: 0x14 },
    { type: 'knob', layer: 1, turn: 0, from: 0xaa, to: 0x52 },
    { type: 'lighting', field: 'effect', from: 6, to: 12 },
  ]);
});

test('profiles keep changes apart until they are applied', () => {
  const key = keysOf(r65).find((k) => k.id === 'I');
  const profile = createProfile('GTA', snapshot());
  assert.equal(profile.setup.protocol, undefined);
  const changed = withKey(profile.setup, r65, 0, key, 0x60);
  setDraft(profile, changed, r65);
  assert.equal(currentSetup(profile), changed);
  assert.deepEqual(profile.setup.keymap, FACTORY_KEYMAP);
  setDraft(profile, withKey(changed, r65, 0, key, null), r65);
  assert.equal(profile.draft, null);
  assert.equal(freeName([{ name: 'P 2' }], (n) => `P ${n}`), 'P 3');
});

test('a profile follows the lighting keys only while it is on the keyboard', () => {
  const profile = createProfile('GTA', snapshot());
  const { lighting } = snapshot();
  const next = { ...lighting, effect: 7 };
  assert.equal(followLighting(profile, next, lighting), false, 'another profile is on the keyboard');
  assert.equal(profile.setup.lighting.effect, 6);
  profile.draft = { ...profile.setup, lighting: { ...lighting, hue: 9 } };
  assert.equal(followLighting(profile, lighting, next), true);
  assert.equal(profile.setup.lighting.effect, 7);
  assert.equal(profile.draft.lighting.hue, 9, 'lighting being edited is kept');
});

test('what was made before the app had its name still opens', () => {
  const kept = new Map([['keyboard-profiles:settings', '{"theme":"dark"}']]);
  const storage = createStorage({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) });
  assert.equal(loadSettings(storage, ['en']).theme, 'dark');
  assert.ok(storage.write('settings', '{"theme":"light"}'));
  assert.equal(loadSettings(storage, ['en']).theme, 'light');
  assert.equal(kept.get('keyboard-profiles:settings'), '{"theme":"dark"}', 'the old copy stays');

  const file = exportProfiles([createProfile('One', snapshot())], r65).replace('"format": "keytelier"', '"format": "keyboard-profiles"');
  assert.ok(file.includes('"keyboard-profiles"'));
  assert.equal(importProfiles(file, r65, new Set(), []).length, 1);
});

test('profiles survive a file, and bad files are refused', () => {
  const key = keysOf(r65).find((k) => k.id === 'I');
  const profiles = Array.from({ length: 20 }, (_, i) => createProfile(`P ${i}`, withKey(snapshot(), r65, 0, key, 0x59 + (i % 9)), i === 0));
  assert.deepEqual(parseStored(JSON.stringify(profiles), r65, new Set()), profiles);
  const text = exportProfiles(profiles, r65);
  const read = (value, existing = []) => importProfiles(value, r65, new Set(), existing);
  const added = read(text);
  assert.deepEqual(added.map(({ name, pinned, setup }) => ({ name, pinned, setup })), profiles.map(({ name, pinned, setup }) => ({ name, pinned, setup })));
  assert.equal(read(text, profiles).length, 0, 'the same file twice adds nothing');
  const broken = (change) => {
    const file = JSON.parse(text);
    change(file);
    return JSON.stringify(file);
  };
  const invalid = { code: 'errorProfileFile' };
  assert.throws(() => read('{'), invalid);
  assert.throws(() => read('{}'), invalid);
  assert.throws(() => read(broken((f) => { f.profiles[0].name = 'x'; })), invalid, 'checksum');
  assert.throws(() => read(broken((f) => { f.keyboard.id = 'x'; })), { code: 'errorBackupOtherKeyboard' });
  for (const change of [(p) => { p.name = ''; }, (p) => { p.setup.keymap[17] = 0x7c00; }, (p) => { p.setup = null; }]) {
    assert.throws(() => read(broken((f) => { change(f.profiles[0]); f.checksum = checksum(f.profiles); })), invalid);
  }
  const damaged = structuredClone(profiles);
  damaged[3].setup.keymap.pop();
  assert.equal(parseStored(JSON.stringify(damaged), r65, new Set()).length, 19);
  for (const bad of ['{', 'null', '3', null]) assert.deepEqual(parseStored(bad, r65, new Set()), []);
});

test('every offered action has a name and is offered once', () => {
  const codes = CHOICES.flatMap((group) => [...group.codes, ...(group.extra?.codes ?? [])]);
  assert.equal(new Set(codes).size, codes.length);
  codes.forEach((code) => assert.equal(describe(code, r65).kind, 'named', code.toString(16)));
  assert.equal(describe(0x0306, r65).long, 'Ctrl + Shift + C');
});

test('names keys correctly', () => {
  const long = (code) => describe(code, r65).long;
  const expected = {
    0x04: 'A', 0x1d: 'Z', 0x1e: '1', 0x27: '0', 0x28: 'Enter', 0x31: '\\', 0x33: ';', 0x39: 'Caps Lock',
    0x3a: 'F1', 0x45: 'F12', 0x46: 'Print Screen', 0x4c: 'Delete', 0x52: 'Up', 0x53: 'Num Lock',
    0x59: 'Num 1', 0x60: 'Num 8', 0x62: 'Num 0', 0x65: 'Menu', 0x68: 'F13', 0x73: 'F24', 0xa8: 'Mute',
    0xa9: 'Volume up', 0xaa: 'Volume down', 0xae: 'Play or pause', 0xb2: 'Calculator',
    0xbd: 'Screen brightness up', 0xbe: 'Screen brightness down', 0xe0: 'Left Ctrl',
    0xe7: 'Right Win or Command', 0x5221: 'Layer while held: Windows + Fn', 0x5202: 'Go to layer Mac',
    0x7013: 'N-key rollover on or off', 0x7821: 'Next lighting effect', 0x782a: 'Lighting slower',
    0x7c00: 'Firmware update mode', 0x7e05: '2.4 GHz receiver', 0x7e58: 'Number row sends F1-F12',
  };
  for (const [code, name] of Object.entries(expected)) assert.equal(long(Number(code)), name);
  assert.equal(describe(0, r65).kind, 'nothing');
  assert.equal(describe(1, r65).kind, 'transparent');
});

test('no key looks changed on a factory keyboard', () => {
  keysOf(r65).forEach((key) => assert.ok(matchesLegend(key.factory, key, r65), key.id));
  assert.ok(!matchesLegend(0x14, keysOf(r65).find((k) => k.id === 'U'), r65));
});

test('all 47 effects give valid colors', () => {
  assert.equal(EFFECTS.length, 47);
  assert.deepEqual([hsv(0, 1, 1), hsv(1 / 3, 1, 1), hsv(2 / 3, 1, 1)], [[255, 0, 0], [0, 255, 0], [0, 0, 255]]);
  const presses = [{ x: 5, y: 2, age: 0.3 }];
  for (const [number, effect] of EFFECTS.entries()) {
    for (let time = 0; time < 20; time += 0.37) {
      for (const light of [{ x: 0.5, y: 0.5, letter: false }, { x: 8, y: 2.5, letter: true }, { x: 15.5, y: 4.5 }]) {
        const color = effect.draw(light, { time, turn: time / 2, hue: 0.4, saturation: 0.9, speed: 0.5, presses });
        assert.ok(color.every((c) => Number.isFinite(c) && c >= 0 && c <= 255), `effect ${number}: ${color}`);
      }
    }
  }
  assert.deepEqual(['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#800000'].map(toHueSaturation), [[0, 255], [85, 255], [170, 255], [0, 0], [0, 255]]);
  assert.equal(effectAt(200).name, '#200');
  assert.equal(turnsPerSecond(255), 0.9765625);
});

test('every language has every text and the same blanks', () => {
  const blanks = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
  const keys = Object.keys(LOCALES.en);
  assert.equal(LANGUAGES[0], 'en');
  for (const language of LANGUAGES) {
    const texts = LOCALES[language];
    assert.deepEqual(Object.keys(texts).sort(), [...keys].sort(), language);
    for (const key of keys) {
      assert.ok(texts[key].trim(), `${language} ${key}`);
      assert.equal(blanks(texts[key]), blanks(LOCALES.en[key]), `${language} ${key}`);
      assert.ok(!/[\u2013\u2014]/.test(texts[key]), `${language} ${key} has a long dash`);
    }
    new Intl.DateTimeFormat(languageTag(language)).format(date);
  }
  assert.equal(translator('en')('differences', { n: 3 }), 'Differences with the keyboard: 3');
});

test('every text key used in the code exists, and none is left over', async () => {
  const base = new URL('../src/', import.meta.url);
  const files = (await readdir(base, { recursive: true })).filter((f) => f.endsWith('.js'));
  const code = (await Promise.all(files.map((f) => readFile(new URL(f, base), 'utf8')))).join('\n');
  for (const [, key] of code.matchAll(/\bt\('(\w+)'/g)) assert.ok(LOCALES.en[key], key);
  for (const [, key] of code.matchAll(/text: '(\w+)'/g)) assert.ok(LOCALES.en[key], key);
  for (const [, key] of code.matchAll(/'(error[A-Z]\w+)'/g)) assert.ok(LOCALES.en[key] || key === 'errorUnsupportedCommand', key);
  const built = /^step[123](Title|Text)$/;
  for (const key of Object.keys(LOCALES.en)) {
    assert.ok(built.test(key) || code.includes(`'${key}'`) || code.includes(`.${key}`), `unused: ${key}`);
  }
});

test('settings survive damaged or blocked storage', () => {
  const memory = new Map();
  const backend = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  const storage = createStorage(backend);
  assert.deepEqual(loadSettings(storage, LANGUAGES), { theme: 'system', language: 'en', autoConnect: true, animate: true, keepTime: true });
  for (const text of ['{', 'null', '[]', '{"theme":"pink","language":"xx","animate":"no"}']) {
    storage.write('settings', text);
    assert.deepEqual(loadSettings(storage, LANGUAGES), { theme: 'system', language: 'en', autoConnect: true, animate: true, keepTime: true });
  }
  const blocked = createStorage({ getItem() { throw new Error(); }, setItem() { throw new Error(); } });
  assert.equal(blocked.read('x'), null);
  assert.equal(blocked.write('x', '1'), false);
});

test('what every key does has a translation in every language', () => {
  const codes = [...CHOICES.flatMap(({ codes: list, extra }) => [...list, ...(extra?.codes ?? [])]),
    ...Object.keys(r65.codes).map(Number), ...FACTORY_KEYMAP, 0x5240, 0x5260, 0x5280, 0x0104, 0x1104, 0x7009, 0x700a, 0x7011, 0x7012, 0x7c01, 0x7c02, 0xa5, 0xa6, 0xa7, 0xb0, 0xbb, 0xbc, 0x2b, 0x29];
  const used = new Set();
  for (const [keyboard, list] of [[r65, codes], [s98, Object.keys(s98.codes).map(Number)]]) {
    list.filter((code) => describe(code, keyboard).kind === 'named').forEach((code) => describe(code, keyboard, (name) => { used.add(name); return name; }));
  }
  // The same everywhere: letters, numbers, signs, F1-F24 and brands.
  const needed = [...used].filter((name) => !/^(.|F\d+|USB|Bluetooth \d)$/.test(name)).sort();
  assert.equal(Object.keys(KEY_NAMES).length, LANGUAGES.length - 1);
  for (const [language, names] of Object.entries(KEY_NAMES)) {
    assert.deepEqual(Object.keys(names).sort(), needed, language);
    for (const [name, text] of Object.entries(names)) {
      assert.ok(text.trim() === text && text, `${language} ${name}`);
      assert.equal(text.includes('{x}'), name.includes('{x}'), `${language} ${name}`);
      assert.ok(!/[\u2013\u2014]/.test(text), `${language} ${name} has a long dash`);
    }
    // Two different actions must not read the same.
    const repeated = Object.values(names).filter((text, i, all) => all.indexOf(text) !== i);
    assert.deepEqual(repeated, [], language);
  }
  const { say } = translator('es');
  assert.equal(describe(0xa9, r65, say).long, 'Subir volumen');
  assert.equal(describe(0x58, r65, say).long, 'Num Enter');
  assert.equal(describe(0x5202, r65, say).long, 'Ir a la capa Mac');
  assert.equal(describe(0x1306, r65, say).long, 'Ctrl derecho + Shift derecho + C');
});

test('choosing another effect never leaves it white, dark or with a color for a speed', () => {
  const now = { effect: 1, hue: 40, saturation: 255, speed: 200, brightness: 200 };
  const go = (from, number) => withEffect({ ...now, ...from }, number);
  assert.deepEqual(go({}, 13), { ...now, effect: 13 }, 'nothing else changes when there is no need');
  assert.equal(go({ saturation: 0 }, 13).saturation, 255, 'a rainbow after white');
  assert.equal(go({ saturation: 0 }, 5).saturation, 0, 'white breathing is fine');
  assert.equal(go({ effect: 2, speed: 3 }, 13).speed, 128, 'the second color is not a speed');
  assert.equal(go({ speed: 200 }, 2).speed, 128);
  assert.equal(go({ effect: 3, speed: 90 }, 2).speed, 90);
  assert.equal(go({ brightness: 0 }, 13).brightness, 128);
  assert.equal(go({ brightness: 0 }, 0).brightness, 0, 'off stays off');
  for (let number = 0; number < EFFECTS.length; number += 1) {
    const next = go({ effect: 2, saturation: 0, speed: 0, brightness: 0 }, number);
    assert.ok(Object.values(next).every((n) => Number.isInteger(n) && n >= 0 && n <= 255), `effect ${number}`);
    assert.deepEqual(withEffect(next, number), next, `twice ${number}`);
  }
});
