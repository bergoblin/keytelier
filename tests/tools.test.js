import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  baseOf, find, lostKeys, reachable, shortcuts,
} from '../src/find.js';
import { Folder } from '../src/folder.js';
import { History } from '../src/history.js';
import { KEYBOARDS, keysOf } from '../src/keyboards/index.js';
import { fingerprint, fingerprints, mergeProfiles } from '../src/merge.js';
import {
  createProfile, currentSetup, exportProfiles, parseBackup, setDraft,
} from '../src/profiles.js';
import { PAINT_EFFECT, toSetup, withKey, withKnob, withLighting, withPaint } from '../src/setup.js';

const [r65] = KEYBOARDS;
const { factory } = r65;
const key = (id) => keysOf(r65).find((k) => k.id === id);
const where = (query, setup = factory, base = 0) => find(query, setup, r65, base).places
  .map(({ held, key: id, turn }) => `${held ? `${held}+` : ''}${id}${turn === null ? '' : ['<', '>'][turn]}`);

test('finds keys that the keyboard has only with Fn', () => {
  assert.deepEqual(where('F5'), ['Fn+5']);
  assert.deepEqual(where('f12'), ['Fn+=']);
  assert.deepEqual(where('Inicio'), where('home'));
  assert.deepEqual(where('home'), ['Fn+[']);
  assert.deepEqual(where('supr'), ['Del']);
  assert.deepEqual(where('a'), ['A']);
  assert.deepEqual(where('5'), ['5']);
  assert.deepEqual(where('Bluetooth 2'), ['Fn+W']);
  assert.deepEqual(where('volumen').sort(), ['Knob<', 'Knob>']);
  assert.deepEqual(where('MAYÚS').sort(), ['Right Shift', 'Shift']);
  assert.deepEqual(where('  '), []);
  assert.deepEqual(where('zzz'), []);
  assert.equal(find('zzz', factory, r65, 0).missing, null);
});

test('says when a key is nowhere', () => {
  const { places, missing } = find('F13', factory, r65, 0);
  assert.deepEqual([places, missing], [[], 0x68]);
  const without = withKey(factory, r65, 1, key('['), 0);
  assert.equal(find('home', without, r65, 0).missing, 0x4a, 'and does not answer with something similar');
  assert.deepEqual(where('F13', withKey(factory, r65, 0, key('Caps Lock'), 0x68)), ['Caps Lock']);
});

test('knows which layer Fn starts from', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((layer) => baseOf(r65, layer)), [0, 0, 2, 2, 4, 4, 6, 6, 0]);
  assert.ok(reachable(factory, r65, 2).some(({ held, code }) => held === 'Fn' && code === 0x3a));
  assert.ok(reachable(factory, r65, 0).every(({ layer }) => layer !== 8), 'never the maintenance layer');
});

test('warns only about keys that are really gone', () => {
  assert.deepEqual(lostKeys(factory, factory, r65), []);
  const caps = withKey(factory, r65, 0, key('Caps Lock'), 0xe0);
  assert.deepEqual(lostKeys(factory, caps, r65), [0x39]);
  assert.deepEqual(lostKeys(caps, caps, r65), [], 'it was gone already');
  assert.deepEqual(lostKeys(factory, withKey(caps, r65, 1, key('A'), 0x39), r65), [], 'moved to Fn + A');
  assert.deepEqual(lostKeys(factory, withKey(factory, r65, 0, key('Right Shift'), 0), r65), [], 'the left one is still there');
  assert.deepEqual(lostKeys(withKey(factory, r65, 0, key('Caps Lock'), 0x68), factory, r65), [], 'going back to factory is not a loss');
  assert.deepEqual(lostKeys(factory, withKnob(factory, r65, 0, 0, 0), r65), [], 'Fn and the knob still do it');
});

test('the sheet has every Fn shortcut and the changed keys', () => {
  const sheet = shortcuts(withKnob(withKey(factory, r65, 0, key('Caps Lock'), 0), r65, 0, 1, 0x52), r65, 0);
  assert.deepEqual(sheet.changed.map(({ key: id, turn, code }) => [id, turn, code]), [['Caps Lock', null, 0], ['Knob', 1, 0x52]]);
  const labels = sheet.held.map(({ key: id }) => id);
  ['1', '=', 'Q', 'W', 'E', 'P', '[', ']', 'Space'].forEach((id) => assert.ok(labels.includes(id), id));
  assert.ok(sheet.held.every(({ held }) => held === 'Fn'));
});

test('undo and redo, apart for each profile', () => {
  const past = new History();
  past.add('a', 1);
  past.add('a', 2);
  past.add('b', 10);
  assert.deepEqual(past.can('a'), { undo: true, redo: false });
  assert.equal(past.go('a', 'undo', 3), 2);
  assert.equal(past.go('a', 'undo', 2), 1);
  assert.equal(past.go('a', 'undo', 1), null);
  assert.equal(past.go('a', 'redo', 1), 2);
  assert.equal(past.go('a', 'redo', 2), 3);
  assert.equal(past.go('a', 'redo', 3), null);
  past.go('a', 'undo', 3);
  past.add('a', 2);
  assert.deepEqual(past.can('a'), { undo: true, redo: false }, 'a new change ends the redo');
  assert.equal(past.go('b', 'undo', 11), 10);
  for (let i = 0; i < 300; i += 1) past.add('c', i);
  let steps = 0;
  while (past.go('c', 'undo', 0) !== null) steps += 1;
  assert.equal(steps, 100);
});

/* ---------- Two computers with the same folder ---------- */

const plain = (p) => ({ id: p.id, name: p.name, pinned: p.pinned, setup: currentSetup(p) });
const edited = (p, code) => {
  const next = structuredClone(p);
  setDraft(next, withKey(currentSetup(next), r65, 0, key('A'), code), r65);
  return next;
};

test('joining keeps every version', () => {
  const [work, game] = [createProfile('Work', factory), createProfile('Game', factory)];
  const last = fingerprints([work, game]);
  const merge = (local, remote, before = last) => mergeProfiles(local, remote.map(plain), before, r65);

  assert.deepEqual(merge([work, game], [work, game]).changed, []);
  assert.deepEqual(merge([work], [work, game], {}).changed, [game.id], 'new there');
  assert.deepEqual(merge([], [work, game], {}).profiles.map((p) => p.name), ['Work', 'Game'], 'this browser lost everything');
  assert.deepEqual(merge([work], [work, game]).profiles, [work], 'deleted here');
  assert.equal(merge([work], [work, edited(game, 5)]).profiles.length, 2, 'deleted here but changed there');
  assert.deepEqual(merge([work, game], [work]).profiles, [work, game], 'deleted there stays here');

  const theirs = merge([work, game], [work, edited(game, 5)]);
  assert.deepEqual(theirs.changed, [game.id]);
  assert.equal(theirs.profiles[1].draft.keymap[2 * 16 + 1], 5);
  assert.equal(theirs.profiles[1].setup.keymap[2 * 16 + 1], 4, 'not on the keyboard yet');
  assert.deepEqual(merge([work, edited(game, 6)], [work, game]).changed, [], 'only changed here');

  const both = merge([work, edited(game, 6)], [work, edited(game, 5)]);
  assert.deepEqual(both.profiles.map((p) => p.name), ['Work', 'Game', 'Game (2)']);
  assert.deepEqual(both.profiles.slice(1).map((p) => currentSetup(p).keymap[33]), [6, 5]);
  const renamed = merge([{ ...work, name: 'Office' }], [{ ...work, name: 'Job' }]);
  assert.deepEqual(renamed.profiles.map((p) => p.name), ['Office', 'Job (2)']);
  assert.ok(merge([edited({ ...work, name: 'x'.repeat(40) }, 6)], [edited({ ...work, name: 'x'.repeat(40) }, 5)]).profiles[1].name.length <= 40);
});

test('many turns between two computers settle without copies', () => {
  let file = [];
  const computers = [{ list: [createProfile('P', factory)], last: {} }, { list: [], last: {} }];
  const sync = (computer) => {
    const { profiles } = mergeProfiles(computer.list, file, computer.last, r65);
    computer.list = profiles;
    file = JSON.parse(JSON.stringify(profiles.map(plain)));
    computer.last = { ...computer.last, ...fingerprints(profiles) };
  };
  for (let turn = 0; turn < 12; turn += 1) {
    const computer = computers[turn % 2];
    sync(computer);
    computer.list = computer.list.map((p) => edited(p, 4 + turn));
    sync(computer);
  }
  computers.forEach(sync);
  computers.forEach(({ list }) => assert.deepEqual(list.map((p) => p.name), ['P']));
});

test('a fingerprint does not depend on the order of the fields, and sees hidden colors', () => {
  const { effect, ...others } = factory.lighting;
  const p = { name: 'P', pinned: false };
  const setup = toSetup(factory);
  assert.equal(fingerprint(p, setup), fingerprint(p, { ...setup, lighting: { ...others, effect } }));
  const painted = withPaint(setup, r65, [key('A')], 0xff0000);
  assert.notEqual(fingerprint(p, setup), fingerprint(p, painted));
  const local = createProfile('P', withPaint(setup, r65, [key('A')], 0x00ff00));
  const { profiles } = mergeProfiles([local], [{ id: local.id, ...p, setup: painted }], fingerprints([local]), r65);
  assert.deepEqual(currentSetup(profiles[0]).paint, painted.paint);
  assert.ok(withLighting(painted, { effect: PAINT_EFFECT }));
});

test('the backup file keeps what this keyboard cannot use', () => {
  const good = createProfile('Good', factory);
  const odd = createProfile('Odd', withKey(factory, r65, 0, key('A'), 0x7700));
  const { profiles, others } = parseBackup(exportProfiles([good, odd], r65), r65, new Set());
  assert.deepEqual([profiles.map((p) => p.name), others.map((p) => p.name)], [['Good'], ['Odd']]);
  const again = parseBackup(exportProfiles([good], r65, others), r65, new Set());
  assert.deepEqual(again.others, others);
  const change = (f) => { const file = JSON.parse(exportProfiles([good], r65)); f(file); return JSON.stringify(file); };
  assert.throws(() => parseBackup('', r65, new Set()), { code: 'errorProfileFile' });
  assert.throws(() => parseBackup(change((f) => { f.profiles[0].name = 'x'; }), r65, new Set()), { code: 'errorProfileFile' });
  assert.throws(() => parseBackup(change((f) => { f.formatVersion = 2; }), r65, new Set()), { code: 'errorBackupFolder' });
  assert.throws(() => parseBackup(change((f) => { f.keyboard.id = 'x'; }), r65, new Set()), { code: 'errorBackupFolder' });
});

/** Enough of a folder of the browser for the tests. */
class FakeFolder {
  constructor(permission = 'granted') { Object.assign(this, { name: 'Backup', files: new Map(), permission, gone: false, full: false }); }

  async queryPermission() { return this.permission; }

  async requestPermission() { this.permission = 'granted'; return 'granted'; }

  async* keys() { if (this.gone) throw new DOMException('gone', 'NotFoundError'); yield* this.files.keys(); }

  async getFileHandle(name, { create = false } = {}) {
    if (this.gone || (!this.files.has(name) && !create)) throw new DOMException('missing', 'NotFoundError');
    const folder = this;
    return {
      getFile: async () => ({ text: async () => folder.files.get(name) ?? '' }),
      createWritable: async () => {
        let text = '';
        return {
          write: async (more) => { if (folder.full) throw new DOMException('full', 'QuotaExceededError'); text += more; },
          close: async () => { folder.files.set(name, text); },
          abort: async () => {},
        };
      },
    };
  }
}

test('the folder is remembered, asked for again and never taken for empty', async () => {
  const kept = [];
  const memory = { read: async () => kept[0], write: async (f) => { kept[0] = f; }, clear: async () => { kept.length = 0; } };
  const real = new FakeFolder();
  const folder = new Folder({ pick: async () => real, memory });
  await folder.remember();
  assert.equal(folder.state, 'off');
  assert.equal(await folder.choose(), true);
  assert.equal(await folder.read('a.json'), null);
  await folder.write('a.json', 'one');
  assert.equal(await folder.read('a.json'), 'one');
  real.full = true;
  await assert.rejects(folder.write('a.json', 'two'));
  assert.equal(await folder.read('a.json'), 'one', 'the old file is still whole');
  real.gone = true;
  await assert.rejects(folder.read('a.json'), 'an unplugged drive is an error');

  real.permission = 'prompt';
  const later = new Folder({ pick: async () => real, memory });
  await later.remember();
  assert.deepEqual([later.state, later.name], ['paused', 'Backup']);
  assert.equal(await later.resume(), true);
  await later.forget();
  assert.deepEqual([later.state, kept.length], ['off', 0]);

  const no = new Folder({ pick: async () => { throw new DOMException('no', 'AbortError'); }, memory });
  assert.equal(await no.choose(), false);
  assert.equal(new Folder({ pick: undefined, memory }).available, false);
});
