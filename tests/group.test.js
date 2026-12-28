import assert from 'node:assert/strict';
import test from 'node:test';
import { keysOf } from '../src/keyboards/index.js';
import r65 from '../src/keyboards/rk-r65.js';
import { codeAt, isLocked, sameSetup, toSetup, withKeys } from '../src/setup.js';

test('several keys change together, and the locked ones stay', () => {
  const setup = toSetup(r65.factory);
  const keys = keysOf(r65).filter(({ id }) => ['A', 'S', 'Fn'].includes(id));
  const next = withKeys(setup, r65, 0, keys, 0);
  keys.forEach((key) => {
    const locked = isLocked(r65, 0, key);
    assert.equal(codeAt(next, r65, 0, key), locked ? codeAt(setup, r65, 0, key) : 0);
  });
  assert.ok(sameSetup(withKeys(next, r65, 0, keys, null), setup, r65));
});
