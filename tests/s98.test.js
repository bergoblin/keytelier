import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  S98, clockPacket, describeParts, findPart, packet, RECEIVER,
} from '../src/device/s98.js';
import { Clock } from '../src/clock.js';
import { Connection } from '../src/connection.js';
import rkS98 from '../src/keyboards/rk-s98.js';
import rkR65 from '../src/keyboards/rk-r65.js';
import { S98Driver } from '../src/device/s98-driver.js';
import {
  S98_CHOICES, S98_MANY, S98_PAINT, currentEffect, effectAt, hsv,
} from '../src/effects.js';
import { CHOICES } from '../src/keycodes.js';
import { KeyTest } from '../src/keytest.js';
import { pickFrames, toPoints } from '../src/picture.js';
import {
  FOREIGN, decodeActions, fromAction, toAction,
} from '../src/device/s98-actions.js';
import {
  createProfile, exportProfiles, importProfiles, parseStored,
} from '../src/profiles.js';
import {
  compare, findForbidden, fitLighting, isSetup, toSetup, unusualCodes, withKey,
} from '../src/setup.js';
import { FakeS98 } from './fake-s98.js';

const start = async (options) => {
  const device = new FakeS98(options);
  const keyboard = new S98(device, { pause: 1, ackTime: 40 });
  await keyboard.open();
  return { device, keyboard };
};

test('the clock message has the local date and time, with Sunday as day 0', () => {
  const report = clockPacket(new Date(2026, 11, 27, 9, 5, 7));
  assert.equal(report.length, 519);
  assert.deepEqual([...report.slice(0, 21)], [0x0b, 0, 0, 1, 0, 14, 0, 0, 0, 0, 0xea, 0x07, 12, 27, 9, 5, 7, 0, 0, 0, 0]);
  assert.ok(report.slice(21).every((byte) => byte === 0));
});

test('nothing that erases or updates the firmware can be sent', () => {
  const made = [];
  for (let command = 0; command < 256; command += 1) {
    try { packet(command); made.push(command); } catch { /* Refused, as it should. */ }
  }
  assert.deepEqual(made, [0x03, 0x04, 0x06, 0x0a, 0x0b, 0x0c, 0x0d, 0x82, 0x83, 0x84]);
  const link = new S98(new FakeS98());
  for (const command of [0x0b, 0x0c, 0x0d, 0x11, 0x84]) assert.throws(() => link.write(command, []));
});

test('reading survives a lost first message and answers that are not answers', async () => {
  for (const prefix of [true, false]) {
    const { keyboard, device } = await start({ prefix });
    assert.equal(await keyboard.firmware(), '7001');
    assert.ok(device.received.every((report) => report[0] === 0x82));
    assert.equal((await keyboard.settings(1)).length, 128);
    assert.equal((await keyboard.keys(0)).length, 248);
  }
});

test('a keyboard that never gives a real answer is an error, not empty settings', async () => {
  const { keyboard, device } = await start();
  device.refused.add(0x83);
  await assert.rejects(keyboard.keys(0), (error) => error.code === 'errorUnexpected');
});

test('the clock is sent once, on a whole second, and says if it was confirmed', async () => {
  for (const confirms of [true, false]) {
    const { keyboard, device } = await start({ confirms });
    assert.equal(await keyboard.setClock(), confirms);
    assert.equal(device.received.length, 1);
    assert.ok(Math.abs(device.received[0][16] - new Date().getSeconds()) % 59 <= 1);
  }
});

test('only the part with report 9 of the right size is used', () => {
  const good = new FakeS98();
  const typing = { vendorId: 0x258a, productId: 0x022b, collections: [{ featureReports: [] }] };
  const odd = { vendorId: 0x258a, productId: 1, collections: [{ featureReports: [{ reportId: 9, items: [{ reportSize: 8, reportCount: 64 }] }] }] };
  assert.equal(findPart([typing, odd, good]), good);
  assert.equal(findPart([typing, odd]), undefined);
  assert.equal(describeParts([typing, odd, good]), '[] [9:64] [9:519]');
  const nested = { ...typing, collections: [{ featureReports: [], children: good.collections }] };
  assert.equal(findPart([nested]), nested);
});

test('the drawing has every key once, inside an opening and without overlaps', () => {
  assert.equal(new Set(rkS98.rows[0].map(({ code }) => code)).size, rkS98.rows[0].length);
  assert.equal(rkS98.rows[0].length, 99);
  const inside = (key, [x, y, w, h]) => key.x >= x && key.y >= y && key.x + key.width <= x + w && key.y + key.height <= y + h;
  for (const key of rkS98.rows[0]) {
    assert.ok(rkS98.openings.some((opening) => inside(key, opening)), key.code);
    assert.ok(key.x + key.width <= rkS98.width && key.y + key.height <= rkS98.height, key.code);
    for (const other of rkS98.rows[0]) {
      const apart = key === other || key.x + key.width <= other.x || other.x + other.width <= key.x
        || key.y + key.height <= other.y || other.y + other.height <= key.y;
      // The lower part of Enter is narrower and leaves room for this key.
      if (!apart) assert.deepEqual([key.code, other.code].sort(), ['Backslash', 'Enter']);
    }
  }
});

test('the browser finds the S98, and explains what is not one', async () => {
  const hid = (devices) => new Connection({ getDevices: async () => devices, requestDevice: async ({ filters }) => { hid.filters = filters; return devices; } });
  const good = new FakeS98();
  const typing = { vendorId: 0x258a, productId: 0x022b, collections: [] };
  const mouse = { ...typing, productId: 0x9999 };
  assert.equal(await hid([typing, good]).known(), good);
  assert.equal(await hid([typing, good]).choose(), good);
  assert.ok(hid.filters.some(({ vendorId, productId }) => vendorId === 0x342d && productId === 0xe453), 'the R65 is still offered');
  assert.equal(await hid([mouse, typing]).known(), null);
  assert.equal(await hid([]).choose(), null);
  await assert.rejects(hid([typing]).choose(), (error) => error.code === 'errorParts' && error.values.x === '[]');
  await assert.rejects(hid([{ ...typing, productId: RECEIVER }]).choose(), { code: 'errorReceiver' });
  await assert.rejects(hid([mouse]).choose(), { code: 'errorModel' });
});

const lights = async (options, memory = fakeMemory()) => {
  const { device, keyboard } = await start(options);
  return { device, memory, lights: new S98Driver(keyboard, memory, rkS98) };
};
function fakeMemory() {
  const kept = new Map();
  return { kept, read: (key) => kept.get(key) ?? null, write: (key, value) => Boolean(kept.set(key, value)) };
}
const writes = (device) => device.received.filter(([command]) => command < 0x80).map(([command]) => command);
const setup = (lighting, paint = null) => ({ layers: 2, keymap: [...rkS98.factory.keymap], knob: [], lighting: { brightness: 255, speed: 64, hue: 0, saturation: 255, ...lighting }, paint });

test('lights: reads a real keyboard with a color for each key, and writes nothing', async () => {
  const { device, lights: s98 } = await lights();
  const snapshot = await s98.read();
  assert.equal(snapshot.firmware, '7001');
  assert.equal(snapshot.lighting.effect, S98_PAINT);
  assert.equal(snapshot.lighting.brightness, 255);
  assert.equal(snapshot.unknownPaint, true, 'it does not tell the colors of its keys');
  assert.ok(isSetup(toSetup(snapshot), rkS98));
  assert.deepEqual(writes(device), []);
  const before = device.received.length;
  await s98.readLighting();
  assert.equal(device.received.length, before + 1, 'one message when nothing changed');
});

test('lights: every effect goes to the keyboard and comes back the same', async () => {
  const { device, lights: s98 } = await lights();
  await s98.read();
  const original = [...device.settings];
  for (const number of S98_CHOICES) {
    for (const effect of effectAt(number).uses.includes('color') ? [number, number + S98_MANY] : [number]) {
      const wanted = setup(fitLighting({ effect, brightness: 153, speed: 191, hue: 27, saturation: 255 }, rkS98));
      const now = await s98.apply(wanted);
      assert.deepEqual(compare(now, wanted, rkS98), [], `effect ${effect}`);
      assert.deepEqual(compare({ ...now, lighting: await s98.readLighting() }, wanted, rkS98), [], `effect ${effect}, read again`);
      const number98 = number === S98_PAINT ? 19 : number - 100;
      device.settings.forEach((byte, at) => {
        if (![9, 10, 11].includes(at) && at < 56) assert.equal(byte, original[at], `byte ${at}`);
      });
      assert.deepEqual([device.settings[9], device.settings[10]], [Number(number === S98_PAINT), number98]);
      if (number98 && number98 !== 19) assert.equal(device.settings[56 + number98 * 2], 12);
    }
  }
  assert.deepEqual([device.settings[126], device.settings[127]], [0x5a, 0xa5]);
});

test('lights: every color in every effect, one after another, without touching the others', async () => {
  const swatches = [[0, 255], [21, 255], [43, 255], [85, 255], [128, 255], [170, 255], [201, 255], [0, 0]];
  const more = Array.from({ length: 24 }, (_, i) => [(i * 37) % 256, 60 + ((i * 53) % 196)]);
  for (const shared of [0, 1]) {
    const { device, memory, lights: s98 } = await lights({ confirms: false, badAnswers: [] });
    s98.link.pause = 0;
    s98.link.ackTime = 0;
    device.settings[5] = shared;
    // The first one leaves the whole table as the app knows it.
    await s98.apply(setup({ effect: 101 }));
    for (const number of S98_CHOICES.filter((n) => effectAt(n).uses.includes('color'))) {
      const at = number - 100;
      for (const [hue, saturation] of [...swatches, ...more]) {
        const others = [...device.colors];
        const light = fitLighting({ effect: number, brightness: 255, speed: 128, hue, saturation }, rkS98);
        await s98.apply(setup(light));
        const index = shared ? device.settings[8] : device.settings[57 + at * 2] & 15;
        const shown = index === 0 ? [...device.colors.slice(at * 21, at * 21 + 3)] : [[0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255], [255, 255, 255]][index - 1];
        const wanted = hsv(light.hue / 255, light.saturation / 255, 1);
        assert.ok(shown.every((n, i) => Math.abs(n - wanted[i]) <= 3), `effect ${number}, ${hue} ${saturation}: ${shown} is not ${wanted}`);
        others.forEach((byte, i) => { if (i < at * 21 || i > at * 21 + 2) assert.equal(device.colors[i], byte, 'the colors of the others stay'); });
        assert.deepEqual(compare({ ...setup(light), lighting: await new S98Driver(s98.link, memory, rkS98).readLighting() }, setup(light), { ...rkS98 }), [], 'the same after opening the app again');
      }
    }
  }
});

test('lights: the effects that choose their own colors say so', () => {
  const own = S98_CHOICES.filter((n) => !effectAt(n).uses.includes('color')).map((n) => n - 100);
  // The ones without colors in the settings that RK made for this model, plus off, a color for
  // each key and Fading Trail, which with one color is like the solid one.
  assert.deepEqual(own, [0, 3, 9, 15, 16, 17, 18]);
  for (const n of [103, 115, 116, 117]) {
    const color = effectAt(n).draw({ x: 3, y: 1, at: 0 }, { time: 1, turn: 0.1, hue: 0, saturation: 0, speed: 0.5, presses: [] });
    assert.ok(Math.max(...color) - Math.min(...color) > 200, `effect ${n} is drawn with colors`);
  }
});

test('lights: any color goes to the first place of its effect, white too', async () => {
  const { device, memory, lights: s98 } = await lights();
  await s98.read();
  await s98.apply(setup({ effect: 101, hue: 85 }));
  assert.deepEqual(writes(device), [0x0a, 0x04]);
  assert.equal(device.settings[59], 0x10, 'the first color, and its speed as it was');
  await s98.apply(setup({ effect: 105, hue: 0, saturation: 0 }));
  assert.deepEqual([device.settings[67] & 15, ...device.colors.slice(105, 108)], [0, 255, 255, 255]);
  device.received.length = 0;
  await s98.apply(setup({ effect: 101, hue: 21 }));
  assert.deepEqual(writes(device), [0x0a, 0x04]);
  assert.deepEqual([...device.colors.slice(21, 24)], hsv(21 / 255, 1, 1));
  assert.deepEqual([...device.colors.slice(24, 42)], [...bytesBefore.slice(24, 42)], 'the rest of the table stays');
  const again = new S98Driver(s98.link, memory, rkS98);
  assert.equal((await again.read()).lighting.hue, 21);
  assert.equal(JSON.parse(memory.read('sent:rk-s98-es:original'))[10], 19, 'as it was before the first change');
  device.received.length = 0;
  await s98.apply(setup({ effect: 101, hue: 21 }));
  assert.deepEqual(writes(device), [0x0a], 'only the colors, which could have been lost');
});
const bytesBefore = new FakeS98().colors;

test('lights: the colors of the keys go in three blocks and are remembered', async () => {
  const { device, memory, lights: s98 } = await lights();
  const first = await s98.read();
  const paint = new Array(126).fill(0).map((_, i) => (i << 16) | ((i + 1) << 8) | (255 - i));
  const wanted = setup({ effect: S98_PAINT }, paint);
  assert.equal(compare(first, wanted, rkS98).filter(({ type }) => type === 'paint').length, 99, 'unknown colors are never the same');
  const now = await s98.apply(wanted);
  assert.deepEqual(writes(device), [0x06], 'it was already showing them');
  assert.deepEqual([device.paint.length, device.paint[5], device.paint[126 + 5], device.paint[252 + 5]], [378, 5, 6, 250]);
  assert.deepEqual([now.unknownPaint, compare(now, wanted, rkS98)], [false, []]);
  const again = await new S98Driver(s98.link, memory, rkS98).read();
  assert.deepEqual([again.unknownPaint, again.paint], [false, paint]);
  await s98.apply(setup({ effect: 100 }));
  device.received.length = 0;
  await s98.apply(wanted);
  assert.deepEqual(writes(device), [0x06, 0x04], 'nobody can tell if it still has them');
  assert.deepEqual([...device.settings.slice(9, 12)], [1, 19, 0x20]);
});

test('lights: works without confirmations, and tells when a change did not stay', async () => {
  const quiet = await lights({ confirms: false });
  await quiet.lights.apply(setup({ effect: 102 }));
  assert.equal(quiet.device.settings[10], 2);
  const stubborn = await lights();
  stubborn.device.keeps = false;
  await assert.rejects(stubborn.lights.apply(setup({ effect: 102 })), { code: 'errorVerify' });
  const odd = await lights();
  odd.device.settings[127] = 0;
  await assert.rejects(odd.lights.apply(setup({ effect: 102 })), { code: 'errorUnstable' });
  assert.deepEqual(writes(odd.device), [], 'nothing is written over settings that look wrong');
  await assert.rejects(odd.lights.apply(setup({ effect: 6 })), { code: 'errorBlocked' }, 'an effect of the other keyboard');
});

test('options: only their two bytes change, and the lights stay', async () => {
  const { device, lights: s98 } = await lights();
  await s98.read();
  assert.deepEqual(s98.options, { sleep: 20, filter: 4 });
  const wanted = [...device.settings];
  await s98.setOptions({ sleep: 0, filter: 1 });
  Object.assign(wanted, { 3: 1, 24: 0 });
  assert.deepEqual([...device.settings], wanted);
  assert.deepEqual(s98.options, { sleep: 0, filter: 1 });
  await assert.rejects(s98.setOptions({ sleep: 300, filter: 1 }), { code: 'errorBlocked' });
  await assert.rejects(s98.setOptions({ sleep: 3 }), { code: 'errorBlocked' });
  assert.deepEqual(writes(device), [0x04]);
});

test('keys: the ones it came with are the same in the app and in its own program', async () => {
  const { device, lights: s98 } = await lights();
  const snapshot = await s98.read();
  assert.deepEqual(snapshot.keymap, rkS98.factory.keymap);
  await s98.apply({ ...rkS98.factory, lighting: snapshot.lighting });
  assert.deepEqual(device.keys.map((layer) => [...layer]), new FakeS98().keys.map((layer) => [...layer]), 'byte by byte, also the part that cannot be read');
  assert.equal(findForbidden(rkS98.factory, rkS98, new Set()), null);
});

test('keys: every action goes to the keyboard and back', () => {
  const codes = CHOICES.flatMap(({ codes: list, extra }) => [...list, ...(extra?.codes ?? [])]).concat(Object.keys(rkS98.codes).map(Number), rkS98.factory.keymap);
  const accepted = [...new Set(codes)].filter((code) => rkS98.accepts(code));
  assert.ok(accepted.length > 150);
  for (const code of accepted) assert.equal(fromAction(toAction(code)), code, code.toString(16));
  for (const code of [0x0104, 0x0304, 0x0f3a, 0x1104, 0x1204]) assert.equal(fromAction(toAction(code)), code, code.toString(16));
  assert.deepEqual([toAction(0x0106), toAction(0xe1), toAction(0xe6), toAction(0xa9), toAction(0x5221, 0), toAction(0x5221, 1)], [0x10006, 0x20000, 0x400000, 0x20000e9, 0xd000000, 0]);
  for (const code of [1, 0x7820, 0x7013, 0x7c00, 0x5202, FOREIGN]) assert.equal(rkS98.accepts(code), false, code.toString(16));
  assert.deepEqual([fromAction(0x3000001), fromAction(0x110004), fromAction(0x1010100)], [FOREIGN, FOREIGN, FOREIGN]);
  assert.deepEqual(decodeActions(Array(248).fill(0)), [], 'all zeros is not a layer');
  assert.deepEqual(decodeActions([0x90, 0x0b, 0xa9, 0xe0, 0, 0, 0, 4]), [], 'memory that is not keys');
});

test('keys: a change writes its layer and nothing else, also where it cannot be read', async () => {
  const { device, memory, lights: s98 } = await lights();
  const now = await s98.read();
  const key = (id) => rkS98.rows[0].find((one) => one.id === id);
  let wanted = withKey(toSetup(now), rkS98, 0, key('Caps Lock'), 0xe0);
  const after = await s98.apply(wanted);
  assert.deepEqual(writes(device), [0x03, 0x06], 'and the colors, because it was showing them');
  assert.deepEqual([...device.keys[0].slice(12, 16)], [0, 1, 0, 0]);
  assert.deepEqual(compare(after, wanted, rkS98).filter(({ type }) => type === 'key'), []);
  wanted = withKey(wanted, rkS98, 1, key('Num 7'), 0x0106);
  await s98.apply(wanted);
  assert.deepEqual([...device.keys[1].slice(92 * 4, 93 * 4)], [0, 1, 0, 6]);
  const again = await new S98Driver(s98.link, memory, rkS98).read();
  assert.deepEqual(compare(again, wanted, rkS98), [], 'remembered');
  device.reset();
  assert.deepEqual((await new S98Driver(s98.link, memory, rkS98).read()).keymap, rkS98.factory.keymap, 'a reset made on the keyboard is noticed');
});

test('keys: Fn stays, an empty keyboard is refused and foreign actions are kept', async () => {
  const { device, lights: s98 } = await lights();
  device.keys[0].set([3, 0, 0, 1], 4 * 24);
  const now = await s98.read();
  assert.equal(now.keymap[24], FOREIGN);
  const known = new Set(unusualCodes(now, rkS98));
  assert.equal(findForbidden(toSetup(now), rkS98, known), null);
  const key = (id) => rkS98.rows[0].find((one) => one.id === id);
  assert.equal(withKey(now, rkS98, 0, key('Fn'), 4), now);
  await s98.apply(withKey(toSetup(now), rkS98, 0, key('A'), 5));
  assert.deepEqual([...device.keys[0].slice(96, 100)], [3, 0, 0, 1]);
  device.received.length = 0;
  await assert.rejects(s98.apply({ ...setup({ effect: 101 }), keymap: new Array(252).fill(0) }), { code: 'errorBlocked' });
  assert.deepEqual(writes(device), []);
  await s98.apply(setup({ effect: 101 }));
  await assert.rejects(s98.apply(toSetup(now)), { code: 'errorBlocked' }, 'it is not there any more');
});

test('keys: a keyboard that gives nothing back still works', async () => {
  const { device, lights: s98 } = await lights();
  [0x83, 0x8a].forEach((command) => device.refused.add(command));
  assert.deepEqual((await s98.read()).keymap, rkS98.factory.keymap);
  const wanted = withKey(setup({ effect: 101, hue: 21 }), rkS98, 0, rkS98.rows[0].find(({ id }) => id === 'A'), 5);
  assert.deepEqual(compare(await s98.apply(wanted), wanted, rkS98), []);
  assert.equal(device.keys[0][39], 5);
});

test('profiles of the first version, with only lights, get the keys it came with', () => {
  const old = { ...createProfile('Old', setup({ effect: 101 })), draft: { ...setup({ effect: 102 }), layers: 0, keymap: [] } };
  old.setup = { ...old.setup, layers: 0, keymap: [] };
  const [profile] = parseStored(JSON.stringify([old]), rkS98, new Set());
  assert.deepEqual([profile.setup.keymap, profile.draft.keymap], [rkS98.factory.keymap, rkS98.factory.keymap]);
  assert.equal(importProfiles(exportProfiles([{ ...old, draft: null }], rkS98), rkS98, new Set(), []).length, 1);
});

test('reset: the same as holding Fn + Space, whatever it had', async () => {
  const { device, lights: s98 } = await lights();
  device.settings.set([1], 17);
  await s98.setOptions({ sleep: 3, filter: 1 });
  await s98.apply(withKey(setup({ effect: 113, hue: 21, brightness: 51 }), rkS98, 0, rkS98.rows[0].find(({ id }) => id === 'Num 5'), 4));
  assert.equal(device.keys[0][99 * 4 + 3], 4);
  assert.deepEqual(compare(await s98.reset(), rkS98.factory, rkS98), []);
  const fresh = new FakeS98();
  fresh.reset();
  assert.deepEqual([...device.settings], [...fresh.settings]);
  assert.deepEqual(device.keys.map((layer) => [...layer]), fresh.keys.map((layer) => [...layer]));
  device.keeps = false;
  device.settings[10] = 3;
  await assert.rejects(s98.reset(), { code: 'errorVerify' }, 'it does not say it is done when it is not');
});

test('reset: one made on the keyboard is noticed, and a change of brightness is not one', async () => {
  const { device, lights: s98 } = await lights();
  await s98.apply({ ...setup({ effect: 118 }), paint: new Array(126).fill(0x112233) });
  Object.assign(device.settings, { 9: 0, 10: 11, 78: 16, 79: 0x17 });
  await s98.read();
  device.settings[78] = 20;
  await s98.readLighting();
  assert.deepEqual([s98.wasReset, s98.sentPaint[0]], [false, 0x112233]);
  Object.assign(device.settings, { 78: 8, 79: 0x31, 24: 60 });
  await s98.readLighting();
  device.reset();
  await s98.readLighting();
  assert.equal(s98.wasReset, true);
  device.settings[10] = 19;
  const { paint, unknownPaint } = await s98.read();
  const lit = rkS98.rows[0].filter(({ col }) => paint[col]).map(({ id }) => id);
  assert.deepEqual([lit.sort(), unknownPaint, s98.wasReset], [['A', 'D', 'Esc', 'S', 'W'], false, false]);
});

test('lights: a key press fades out, and leaves the keyboard dark', () => {
  for (const number of [104, 107, 112, 124, 127, 132]) {
    const light = (age) => Math.max(...[0, 3, 8, 15].map((x) => Math.max(...effectAt(number).draw({ x, y: 2, at: 1 }, { time: 9, turn: 0, hue: 0, saturation: 1, speed: 1, presses: [{ x: 3, y: 2, age }] }))));
    assert.ok(light(0.05) > 150, `${number} answers`);
    for (const age of [1.8, 3, 10, 60]) assert.ok(light(age) < 20, `${number} after ${age} s`);
  }
});

test('snake goes back and forth along the rows, and the stream to the right', () => {
  const at = (number, light, moment) => effectAt(number + S98_MANY).draw({ at: 1, y: 0, ...light }, { time: 0, turn: 0, hue: 0, saturation: 1, ...moment });
  const lit = (light, time) => Math.max(...at(110, light, { time })) > 200;
  const step = 1 / 0.42 / 6;
  assert.ok(lit({ row: 0, x: 1 }, step * 0.2) && !lit({ row: 0, x: 15 }, step * 0.2), 'first row, to the right');
  assert.ok(lit({ row: 1, x: 15 }, step * 1.2) && !lit({ row: 1, x: 1 }, step * 1.2), 'second row, to the left');
  assert.notDeepEqual(at(110, { row: 0, x: 1, at: 3 }, { time: 0.3 }), at(110, { row: 0, x: 1, at: 4 }, { time: 0.3 }), 'each key has its color');
  assert.deepEqual(at(111, { x: 8 }, { turn: 0 }), at(111, { x: 16 }, { turn: 0.85 / 2 / 0.82 }), 'a color moves to the right');
});

test('the stream with one color keeps it, and moves right in waves', () => {
  const at = (x, turn) => effectAt(111).draw({ x, y: 0, at: 1 }, { time: 0, turn, hue: 0, saturation: 0 });
  const row = (turn) => Array.from({ length: 16 }, (_, x) => at(x, turn)[0]);
  const now = row(0);
  assert.ok(Math.max(...now) > 240 && Math.min(...now) < 100, 'light and dark at once');
  assert.ok(now.every((value, x) => at(x, 0).every((channel) => channel === value)), 'still white');
  const step = 1.8 / 16 / 1.39;
  assert.ok(now.slice(0, -1).every((value, x) => Math.abs(at(x + 1, step)[0] - value) <= 1), 'to the right');
});

test('screen: a picture goes in parts, again when asked, and can be stopped', async () => {
  const { device, keyboard } = await start();
  const frame = new Uint8Array(1300).map((_, i) => i % 251);
  device.refuseParts = 2;
  const done = [];
  await keyboard.showFrames([frame, frame], 300, { onProgress: (n) => done.push(n), signal: new AbortController().signal });
  assert.deepEqual(device.screen, [[0x40, 2, 0, 0x2c, 1], [0, 2, 0, 0x2c, 1]]);
  assert.deepEqual(device.picture.map(({ frame: f, part }) => [f, part]), [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]]);
  assert.deepEqual(device.picture.slice(0, 3).flatMap(({ data }) => [...data]), [...frame]);
  assert.ok(device.picture.every(({ sum, data }) => sum === data.reduce((a, b) => (a + b) & 0xff, 0)));
  assert.equal(done.at(-1), 1);
  const stop = new AbortController();
  await assert.rejects(keyboard.showFrames([frame], 0, { onProgress: () => stop.abort(), signal: stop.signal }), { code: 'errorScreenStopped' });
  assert.equal(device.screen.at(-1)[0], 0x80);
  device.confirms = false;
  await assert.rejects(keyboard.showFrames([frame], 0, { onProgress() {}, signal: new AbortController().signal }), { code: 'errorScreen' });
});

test('report: what changed on the keyboard, and nothing about typing', async () => {
  const { device, lights: s98 } = await lights();
  await s98.read();
  device.settings[30] = 7;
  await s98.readLighting();
  const { changes, settings } = await s98.report();
  assert.deepEqual([changes.map(({ bytes }) => bytes), settings[30], writes(device)], [[{ 30: [0, 7] }], 7, []]);
});

test('reading: never asks for the colors of the keys, which makes a real one stop for seconds', async () => {
  const { device, lights: s98 } = await lights();
  const asked = [];
  const send = device.sendFeatureReport.bind(device);
  device.sendFeatureReport = (id, data) => { asked.push(data[0]); return send(id, data); };
  assert.equal(s98.sentPaint, null, 'the first time on a computer');
  await s98.read();
  assert.ok(asked.includes(0x83) && !asked.includes(0x86));
});

test('slow port: asks for nothing long, says so, and works with what it remembers', async () => {
  const { device, memory, lights: s98 } = await lights();
  const send = device.sendFeatureReport.bind(device);
  // What a real one does through the hub of some boards.
  device.sendFeatureReport = async (id, data) => {
    await new Promise((resolve) => { setTimeout(resolve, 130); });
    return send(id, data);
  };
  device.refused.add(0x83);
  const sent = () => device.received.splice(0).map(([command]) => command);
  const { keymap } = await s98.read();
  assert.deepEqual([s98.link.slowPort, sent().filter((command) => ![0x82, 0x84].includes(command)), keymap], [true, [], rkS98.factory.keymap]);
  const white = setup({ effect: 102, hue: 0, saturation: 0 });
  await s98.apply(white);
  assert.deepEqual(sent().filter((command) => command < 0x80), [0x03, 0x03, 0x0a, 0x04], 'nobody knew the keys, so they go the first time');
  assert.deepEqual([...device.colors.slice(42, 45)], [255, 255, 255]);
  const again = new S98Driver(s98.link, memory, rkS98);
  await again.read();
  await again.apply(white);
  assert.deepEqual(sent().filter((command) => command !== 0x82 && command !== 0x84), [0x0a], 'the colors come back even if they were lost');
});

test('fast port: nobody is told that it is slow', async () => {
  const { lights: s98 } = await lights();
  await s98.read();
  assert.deepEqual([s98.link.slowPort, s98.seenKeys, s98.guessed], [false, [62, 62], false]);
});

test('report: tells which messages were slow, and how long applying took', async () => {
  const { device, lights: s98 } = await lights();
  await s98.read();
  const send = device.sendFeatureReport.bind(device);
  device.sendFeatureReport = async (id, data) => {
    if (data[0] === 0x04) await new Promise((resolve) => { setTimeout(resolve, 250); });
    return send(id, data);
  };
  await s98.apply(setup({ effect: 113 }));
  const { slow, applied } = await s98.report();
  assert.deepEqual(slow.map(({ command, failed }) => [command, failed]), [['0x4', 0]]);
  assert.ok(slow[0].took >= 240 && applied >= slow[0].took);
});

test('status: follows Fn + Win and the change to Mac, as seen on a real one', async () => {
  const { device, lights: s98 } = await lights();
  await s98.read();
  assert.deepEqual(s98.status, { winLock: false, mac: false });
  for (const [winLock, mac] of [[true, false], [false, true], [true, true], [false, false]]) {
    device.settings[31] = winLock ? 255 : 0;
    device.settings[54] = Number(mac);
    await s98.readLighting();
    assert.deepEqual(s98.status, { winLock, mac });
  }
  assert.deepEqual(writes(device), []);
});

test('screen: a GIF loses frames but not its pace', () => {
  assert.deepEqual(pickFrames([100]), { frames: [0], delay: 0 });
  assert.deepEqual(pickFrames([500, 500, 1000]), { frames: [0, 1, 2], delay: 487 });
  const long = pickFrames(new Array(200).fill(50));
  assert.equal(long.frames.length, 20);
  assert.equal(long.delay, 320);
  assert.deepEqual(long.frames.slice(0, 3), [0, 10, 20]);
  assert.equal(pickFrames(new Array(6).fill(0)).frames.length, 3, 'no times means ten a second');
  assert.deepEqual([...toPoints([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255])], [0xf8, 0, 0x07, 0xe0, 0, 0x1f]);
});

test('lights: settings shared by all the effects are written in their place', async () => {
  const { device, lights: s98 } = await lights();
  device.settings[5] = 1;
  const own = [...device.settings.slice(56)];
  const wanted = setup({ effect: 104, hue: 170, brightness: 102, speed: 255 });
  assert.deepEqual(compare(await s98.apply(wanted), wanted, rkS98), []);
  assert.deepEqual([...device.settings.slice(5, 11)], [1, 8, 4, 0, 0, 4]);
  assert.deepEqual([...device.settings.slice(56)], own);
});

test('the connection reads the S98 as any other keyboard, and its profiles are kept', async () => {
  const device = new FakeS98();
  const connection = new Connection({}, fakeMemory());
  const snapshot = await connection.open(device, () => {});
  assert.equal(connection.deviceName, 'RK S98');
  assert.ok(connection.owns(device));
  const profile = createProfile('Work', { ...snapshot, lighting: { ...snapshot.lighting, effect: 101 } });
  assert.equal('unknownPaint' in profile.setup, false);
  assert.equal(parseStored(JSON.stringify([profile]), rkS98, new Set()).length, 1);
  assert.equal(importProfiles(exportProfiles([profile], rkS98), rkS98, new Set(), []).length, 1);
  assert.throws(() => importProfiles(exportProfiles([profile], rkS98), rkR65, new Set(), []), { code: 'errorBackupOtherKeyboard' });
  await connection.close();
  assert.deepEqual([device.opened, connection.driver], [false, null]);
  const silent = new FakeS98();
  silent.failNext = 99;
  await assert.rejects(connection.open(silent, () => {}), { code: 'errorSilent' });
  assert.equal(silent.opened, false);
});

test('every light and the place of each key', () => {
  const keys = rkS98.rows.flat();
  assert.equal(new Set(keys.map(({ col }) => col)).size, 99);
  assert.equal(new Set(keys.map(({ id }) => id)).size, 99);
  const at = Object.fromEntries(keys.map(({ code, col }) => [code, col]));
  assert.deepEqual([at.Escape, at.Digit1, at.KeyA, at.Backslash, at.IntlBackslash, at.Enter, at.NumpadEnter], [0, 7, 9, 75, 76, 81, 112]);
  // Fn sends nothing. The rest can be told apart by the browser.
  assert.equal(new KeyTest(rkS98.factory, rkS98).total, 98);
  for (const number of [...S98_CHOICES, ...S98_CHOICES.map((n) => n + S98_MANY)]) {
    for (const light of [{ x: 0.5, y: 0.4, at: 0 }, { x: 15.4, y: 4.6, at: 112 }]) {
      const color = effectAt(number).draw(light, { time: 3, turn: 0.4, hue: 0.2, saturation: 1, speed: 0.5, paint: new Array(126).fill(0xff00), presses: [{ x: 3, y: 2, age: 0.2 }] });
      assert.ok(color.length === 3 && color.every((n) => n >= 0 && n <= 255), `effect ${number}`);
    }
  }
});

test('the clock is set by the app and stops with it', async () => {
  const { keyboard, device } = await start();
  const clock = new Clock(keyboard);
  await clock.set();
  assert.equal(clock.confirmed, true);
  assert.ok(clock.setAt instanceof Date);
  assert.deepEqual(writes(device), [0x0b]);
  clock.every(() => {});
  clock.stop();
});

test('Fading Trail: a still color for every key, and with a single one it is the solid effect', async () => {
  const at = (place, time) => effectAt(109).draw({ x: place, y: 2, at: place }, { time, turn: time / 3, hue: 0.5, saturation: 0, speed: 0.25, presses: [] }).join();
  const places = Array.from({ length: 20 }, (_, place) => place);
  assert.deepEqual(places.map((place) => at(place, 0)), places.map((place) => at(place, 7.3)));
  assert.ok(new Set(places.map((place) => at(place, 0))).size > 15);

  // A pressed key goes dark and returns in another color.
  const pressed = (time) => effectAt(109).draw({ x: 1, y: 2, at: 1, struck: 5, times: 1 }, { time, turn: 0, hue: 0, saturation: 0, speed: 0.25, presses: [] });
  assert.equal(Math.max(...pressed(5.3)), 0);
  assert.equal(Math.max(...pressed(6)), 255);
  assert.notEqual(pressed(6).join(), at(1, 6));

  const { device, lights: s98 } = await lights();
  await s98.read();
  await s98.apply(setup({ effect: 109 }));
  assert.equal(device.settings[10], 9);
  assert.equal(device.settings[75] & 15, 7, 'many colors');
  assert.equal((await s98.readLighting()).effect, 109);
  device.settings[75] = (device.settings[75] & 0xf0) | 1;
  assert.equal((await s98.readLighting()).effect, 101, 'one color chosen on the keyboard');
  assert.deepEqual([129, 137, 131, 109, 5].map(currentEffect), [109, 117, 131, 109, 5]);
});

test('status: the lamps change with the first message, before the rest is confirmed', async () => {
  const { device, lights: s98 } = await lights();
  await s98.read();
  device.received.length = 0;
  const seen = [];
  const look = () => s98.readLighting((status) => seen.push([status.winLock, device.received.length]));
  await look();
  assert.deepEqual([seen, device.received.length], [[], 1], 'nothing new, one message');
  device.settings[31] = 0xff;
  await look();
  assert.deepEqual([seen, device.received.length], [[[true, 2]], 3]);
  device.settings[31] = 0;
  await look();
  assert.deepEqual([seen.at(-1), s98.status.winLock], [[false, 4], false]);
});
