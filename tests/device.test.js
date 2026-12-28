import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Connection } from '../src/connection.js';
import { READ, WRITE, assertReadOnly, assertWrite } from '../src/device/commands.js';
import { readSnapshot, readStatus } from '../src/device/reader.js';
import { HidTransport } from '../src/device/transport.js';
import { applySetup } from '../src/device/writer.js';
import { KEYBOARDS, identify, keysOf } from '../src/keyboards/index.js';
import {
  codeAt, compare, findForbidden, position, toSetup, unusualCodes, withKey, withKnob, withLighting, withPaint, withoutTwins,
} from '../src/setup.js';
import { FACTORY_KEYMAP, FakeKeyboard } from './fake-keyboard.js';

const [r65] = KEYBOARDS;
const connect = async (device = new FakeKeyboard(), options = { timeout: 30 }) => {
  const transport = new HidTransport(device, options);
  await transport.open();
  return { device, transport };
};

test('reads the whole keyboard', async () => {
  const { device, transport } = await connect();
  const progress = [];
  const snapshot = await readSnapshot(transport, r65, (done) => progress.push(done));
  assert.equal(snapshot.protocol, 12);
  assert.equal(snapshot.layers, 9);
  assert.deepEqual(snapshot.keymap, FACTORY_KEYMAP);
  assert.deepEqual(snapshot.knob, device.knob);
  assert.deepEqual(snapshot.lighting, { brightness: 255, effect: 6, speed: 153, hue: 0, saturation: 255 });
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((value, i) => i === 0 || value >= progress[i - 1]), 'progress never goes back');
});

test('only ever sends read commands', async () => {
  const { device, transport } = await connect();
  await readSnapshot(transport, r65);
  const allowed = new Set(Object.values(READ));
  assert.ok(device.sent.length > 100);
  assert.ok(device.sent.every(([command]) => allowed.has(command)));
});

test('refuses every other command before it reaches the keyboard', async () => {
  const { device, transport } = await connect();
  const reads = new Set(Object.values(READ));
  const writes = new Set(Object.values(WRITE));
  for (let command = 0; command < 256; command += 1) {
    if (!reads.has(command)) {
      assert.throws(() => assertReadOnly(command), /not a read command/);
      await assert.rejects(transport.request([command]), /not a read command/);
    }
    if (!writes.has(command)) {
      assert.throws(() => assertWrite(command), /not an allowed write/);
      await assert.rejects(transport.write([command]), /not an allowed write/);
    }
  }
  assert.equal(device.sent.length, 0);
});

test('commands that erase, restart or rewrite in bulk are not on any list', () => {
  // Set value, reset keymap, reset memory, bootloader, macros (read, write, reset), write keymap in bulk.
  const banned = [0x03, 0x06, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x13];
  const all = [...Object.values(READ), ...Object.values(WRITE)];
  assert.ok(banned.every((command) => !all.includes(command)));
});

const keyOf = (id) => keysOf(r65).find((k) => k.id === id);
const written = (device) => device.sent.filter(([command]) => Object.values(WRITE).includes(command));

test('applies only what is different and checks it', async () => {
  const { device, transport } = await connect();
  const original = await readSnapshot(transport, r65);
  let target = withKey(toSetup(original), r65, 0, keyOf('I'), 0x60);
  target = withKnob(target, r65, 0, 0, 0x50);
  target = withLighting(target, { effect: 2, hue: 128, speed: 40 });
  const after = await applySetup(transport, r65, target, new Set());
  assert.deepEqual(compare(after, target, r65), []);
  assert.deepEqual(written(device).map((r) => r.slice(0, 6)), [
    [0x05, 0, 1, 8, 0, 0x60], [0x15, 0, 0, 0, 0, 0x50],
    [0x05, 4, 1, 8, 0, 0x60], [0x15, 4, 0, 0, 0, 0x50],
    [0x07, 3, 2, 2, 0, 0], [0x07, 3, 3, 40, 0, 0], [0x07, 3, 4, 128, 255, 0], [0x09, 3, 0, 0, 0, 0],
  ]);
  assert.deepEqual(device.savedLighting, device.lighting);
  const untouched = device.keymap.filter((code, i) => code !== FACTORY_KEYMAP[i]);
  assert.deepEqual(untouched, [0x60, 0x60]);

  const count = written(device).length;
  await applySetup(transport, r65, target, new Set());
  assert.equal(written(device).length, count, 'applying again writes nothing');

  await applySetup(transport, r65, r65.factory, new Set());
  assert.deepEqual(device.keymap, FACTORY_KEYMAP, 'reset brings everything back');
  assert.deepEqual(device.lighting, { 1: [255], 2: [6], 3: [153], 4: [0, 255] });
});

test('says so when the keyboard forgets or stops halfway, and can finish later', async () => {
  const { device, transport } = await connect();
  const original = await readSnapshot(transport, r65);
  const target = withKey(withKey(toSetup(original), r65, 0, keyOf('I'), 0x60), r65, 0, keyOf('K'), 0x5d);
  device.forgetful = true;
  await assert.rejects(applySetup(transport, r65, target, new Set()), { code: 'errorVerify' });
  device.forgetful = false;
  const send = device.sendReport.bind(device);
  let writes = 0;
  device.sendReport = (id, data) => {
    if (data[0] === WRITE.KEY && (writes += 1) > 1) return Promise.reject(new Error('unplugged'));
    return send(id, data);
  };
  await assert.rejects(applySetup(transport, r65, target, new Set()), { code: 'errorLost' });
  device.sendReport = send;
  assert.deepEqual(compare(await applySetup(transport, r65, target, new Set()), target, r65), []);
});

test('never writes codes that could leave the keyboard stuck', async () => {
  const { device, transport } = await connect();
  const original = await readSnapshot(transport, r65);
  const spoil = (layer, id, code) => {
    const setup = toSetup(original);
    setup.keymap[position(r65, layer, keyOf(id))] = code;
    return setup;
  };
  const bad = [
    spoil(0, 'A', 0x7c00), spoil(0, 'A', 0x7c01), spoil(0, 'A', 0x7c03), spoil(0, 'A', 0x5208),
    spoil(0, 'Fn', 0x04), spoil(8, 'A', 0x04), spoil(0, 'A', 0xfffe), spoil(1, 'S', 0x04),
  ];
  for (const setup of bad) {
    assert.ok(findForbidden(setup, r65, new Set()));
    await assert.rejects(applySetup(transport, r65, setup, new Set()), { code: 'errorBlocked' });
  }
  assert.equal(written(device).length, 0);
  assert.equal(findForbidden(spoil(1, 'Space', 0), r65, new Set()), null, 'Fn + Space can be turned off');
  assert.equal(findForbidden(spoil(0, 'A', 0x0106), r65, new Set()), null, 'shortcuts are fine');
  assert.equal(findForbidden(r65.factory, r65, new Set()), null);
  assert.equal(withKey(original, r65, 0, keyOf('Fn'), 0x04), original, 'editing Fn does nothing');
  // Codes put there with another program can go back to the same place only.
  const known = new Set(unusualCodes(spoil(0, 'A', 0x7700), r65));
  assert.equal(findForbidden(spoil(0, 'A', 0x7700), r65, known), null);
  assert.ok(findForbidden(spoil(0, 'S', 0x7700), r65, known));
  assert.deepEqual(unusualCodes(spoil(0, 'A', 0x7c00), r65), [], 'dangerous codes are never learned');
});

test('brightness that the keyboard rounds is not a difference', async () => {
  const { device, transport } = await connect();
  const original = await readSnapshot(transport, r65);
  for (let brightness = 0; brightness < 256; brightness += 5) {
    const target = withLighting(toSetup(original), { brightness });
    const after = await applySetup(transport, r65, target, new Set());
    assert.deepEqual(compare(after, target, r65), [], `brightness ${brightness}`);
  }
  assert.equal(device.lighting[1].length, 1);
});

test('paints keys only on a firmware that can do it', async () => {
  const { device, transport } = await connect();
  const original = await readSnapshot(transport, r65);
  assert.equal(original.paint, null);
  assert.ok(device.sent.every(([command]) => command < 0xf0), 'the factory firmware never gets those commands');
  const wanted = withLighting(withPaint(toSetup(original), r65, [keyOf('W'), keyOf('Right')], 0x12ab34), { effect: 46 });
  await assert.rejects(applySetup(transport, r65, wanted, new Set()), { code: 'errorNeedsPaint' });
  assert.equal(written(device).length, 0);

  device.installPaint();
  const now = await readSnapshot(transport, r65);
  assert.equal(now.paint[0], 0xffffff);
  const target = withLighting(withPaint(toSetup(now), r65, [keyOf('W'), keyOf('Right')], 0x12ab34), { effect: 46 });
  assert.deepEqual(withoutTwins(compare(now, target, r65), r65).at(-1), { type: 'paint', count: 2 });
  const after = await applySetup(transport, r65, target, new Set());
  assert.equal(after.paint[18], 0x12ab34);
  assert.equal(after.paint[78], 0x12ab34);
  assert.equal(after.paint.filter((color) => color === 0xffffff).length, 64);
  assert.deepEqual(device.savedPaint, device.paint);
  assert.equal(written(device).filter(([command]) => command === 0xf4).length, 4, 'only two rows are sent');
  const other = withLighting(target, { effect: 1 });
  assert.equal(compare({ ...other, paint: now.paint }, other, r65).length, 0, 'hidden colors are not a difference');
});

test('a change on twin layers counts once, and the number row stays apart', () => {
  const shared = withKey(r65.factory, r65, 0, keyOf('I'), 0x60);
  assert.equal(compare(r65.factory, shared, r65).length, 2);
  assert.equal(withoutTwins(compare(r65.factory, shared, r65), r65).length, 1);
  const apart = withKey(r65.factory, r65, 0, keyOf('1'), 0x60);
  assert.equal(compare(r65.factory, apart, r65).length, 1);
  assert.deepEqual(withKey(shared, r65, 0, keyOf('I'), null), r65.factory);
});

test('ignores answers meant for another program', async () => {
  const { device, transport } = await connect();
  device.noise = true;
  const snapshot = await readSnapshot(transport, r65);
  assert.deepEqual(snapshot.keymap, FACTORY_KEYMAP);
});

test('tries again when an answer is lost, and gives up in the end', async () => {
  const { device, transport } = await connect();
  device.silent = 2;
  assert.equal((await transport.request([READ.LAYER_COUNT]))[1], 9);
  device.silent = Infinity;
  await assert.rejects(transport.request([READ.LAYER_COUNT]), { code: 'errorTimeout' });
  device.silent = 0;
  assert.equal((await transport.request([READ.LAYER_COUNT]))[1], 9, 'the queue keeps working');
});

test('answers stay with their question when many are asked at once', async () => {
  const { transport } = await connect();
  const answers = await Promise.all([0, 28, 56].map((at) => transport.request([READ.KEYMAP_BUFFER, 0, at, 4])));
  assert.deepEqual(answers.map((a) => (a[4] << 8) | a[5]), [0, 14, 28].map((i) => FACTORY_KEYMAP[i]));
});

test('rejects a reading that changed halfway', async () => {
  const device = new FakeKeyboard();
  const { transport } = await connect(device);
  const send = device.sendReport.bind(device);
  let reads = 0;
  device.sendReport = (id, data) => {
    if (data[0] === READ.KEYMAP_BUFFER && (reads += 1) === 53) device.keymap[3] = 0x04;
    return send(id, data);
  };
  await assert.rejects(readSnapshot(transport, r65), { code: 'errorUnstable' });
});

test('says so when the keyboard is taken or gone', async () => {
  const busy = new FakeKeyboard();
  busy.open = async () => { throw new Error('in use'); };
  await assert.rejects(connect(busy), { code: 'errorBusy' });
  const { device, transport } = await connect();
  device.opened = false;
  await assert.rejects(transport.request([READ.LAYER_COUNT]), { code: 'errorLost' });
});

test('recognizes the keyboard and closes it after a failure', async () => {
  const device = new FakeKeyboard();
  assert.equal(identify(device), r65);
  const connection = new Connection({ getDevices: async () => [device], requestDevice: async () => [] });
  assert.equal(await connection.known(), device);
  assert.equal(await connection.choose(), null, 'closing the dialog is not an error');
  device.answer = () => [0x11, 0];
  await assert.rejects(connection.open(device, () => {}));
  assert.equal(device.opened, false);
  await assert.rejects(new Connection(undefined).choose(), { code: 'errorUnsupportedBrowser' });
  const other = Object.assign(new FakeKeyboard(), { productId: 1 });
  assert.equal(identify(other), null);
});

test('the R65 definition is consistent', () => {
  const keys = keysOf(r65);
  assert.equal(keys.length, 67, '66 keys and the knob');
  assert.equal(new Set(keys.map((k) => k.id)).size, 67);
  assert.equal(new Set(keys.map((k) => `${k.row},${k.col}`)).size, 67);
  r65.rows.forEach((row) => assert.equal(row.reduce((sum, k) => sum + k.width, 0), 16));
  const snapshot = { keymap: FACTORY_KEYMAP };
  assert.deepEqual(r65.factory.keymap, FACTORY_KEYMAP);
  keys.forEach((key) => assert.equal(codeAt(snapshot, r65, 0, key), key.factory, key.id));
  assert.ok(r65.mainLayers.every((layer) => r65.layers[layer]));
  // Positions without a key hold nothing, so no key is missing from the drawing.
  const used = new Set(keys.map((k) => k.row * 16 + k.col));
  FACTORY_KEYMAP.slice(0, 80).forEach((code, i) => assert.equal(code !== 0, used.has(i), `position ${i}`));
});

test('the battery is only shown when the keyboard really tells it', async () => {
  const answer = (bytes) => ({ request: async () => bytes });
  const level = async (firmware, bytes) => (await readStatus(answer(bytes), firmware)).battery;
  assert.equal(await level(0x4b500003, [0xf7, 4, 0, 78]), 78);
  assert.equal(await level(0x4b500003, [0xf7, 4, 0, 0]), 0);
  assert.equal(await level(0x4b500003, [0xf7, 4, 0, 255]), null);
  assert.equal(await level(0x4b500002, [0xf7, 4, 0, 0]), null, 'an older firmware sends back a zero');
});
