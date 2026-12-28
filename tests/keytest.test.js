import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KEYBOARDS, keysOf } from '../src/keyboards/index.js';
import { KeyTest, codeOf } from '../src/keytest.js';
import { toSetup, withKey } from '../src/setup.js';

const [r65] = KEYBOARDS;
const press = (keys, code, at) => keys.press(codeOf({ code }), at);

test('every key of the factory setup and the knob can be tested', () => {
  const keys = new KeyTest(toSetup(r65.factory), r65);
  assert.equal(keys.total, 69); // 66 keys, the knob pressed and its two turns.
  press(keys, 'KeyA', 0);
  press(keys, 'AudioVolumeUp', 10);
  assert.ok(keys.done.has('A') && keys.done.has('turnRight') && keys.done.size === 2);
  assert.ok(!keys.done.has('Fn'));
  press(keys, 'F1', 20);
  assert.ok(keys.done.has('Fn') && !keys.done.has('1'));
  assert.equal(keys.missing.length, 66);
});

test('a changed key answers with its new code, and one turned off is left out', () => {
  const keyOf = (id) => keysOf(r65).find((key) => key.id === id);
  let setup = withKey(toSetup(r65.factory), r65, 0, keyOf('Up'), 0x60);
  setup = withKey(setup, r65, 0, keyOf('Del'), 0);
  const keys = new KeyTest(setup, r65);
  assert.equal(keys.total, 68);
  press(keys, 'ArrowUp', 0);
  assert.equal(keys.done.size, 0);
  press(keys, 'Numpad8', 0);
  assert.deepEqual([...keys.done], ['Up']);
});

test('two presses too close together are reported', () => {
  const keys = new KeyTest(toSetup(r65.factory), r65);
  press(keys, 'KeyK', 0);
  keys.release(codeOf({ code: 'KeyK' }), 80);
  press(keys, 'KeyK', 95);
  press(keys, 'KeyL', 0);
  keys.release(codeOf({ code: 'KeyL' }), 80);
  press(keys, 'KeyL', 200);
  assert.deepEqual([...keys.bouncing], ['K']);
});
