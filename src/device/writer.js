import { PAINT_EFFECT, compare, findForbidden } from '../setup.js';
import { PAINT_KEYS, WRITE } from './commands.js';
import { readSnapshot } from './reader.js';
import { DeviceError } from './transport.js';

/** Time to let go of the key that pressed Apply before its code can change. */
const PAUSE = 250;

/** A code as two bytes, the big one first. */
const pair = (code) => [code >> 8, code & 0xff];

/** Send the rows that have a new color. Whole rows keep the plan short. */
function planPaint(changes, paint, keyboard, keys) {
  const { cols } = keyboard.matrix;
  const rows = new Set(changes.map((change) => keys.get(change.key).row));
  const plan = [];
  for (const row of rows) {
    for (let col = 0; col < cols; col += PAINT_KEYS) {
      const colors = paint.slice(row * cols + col, row * cols + Math.min(col + PAINT_KEYS, cols));
      plan.push([WRITE.PAINT, row, col, colors.length, ...colors.flatMap((c) => [c >> 16, (c >> 8) & 0xff, c & 0xff])]);
    }
  }
  return [...plan, [WRITE.STORE_PAINT]];
}

/** Requests needed to go from one setup to another. */
function planWrites(changes, target, keyboard) {
  const keys = new Map(keyboard.rows.flat().map((key) => [key.id, key]));
  const plan = [];
  for (const change of changes) {
    if (change.type === 'key') {
      const { row, col } = keys.get(change.key);
      plan.push([WRITE.KEY, change.layer, row, col, ...pair(change.to)]);
    } else if (change.type === 'knob') {
      plan.push([WRITE.KNOB, change.layer, keyboard.knob.index, change.turn, ...pair(change.to)]);
    }
  }
  const painted = changes.filter((change) => change.type === 'paint');
  if (painted.length > 0) plan.push(...planPaint(painted, target.paint, keyboard, keys));
  const fields = new Set(changes.filter((c) => c.type === 'lighting').map((c) => c.field));
  if (fields.size > 0) {
    const { channel, ids } = keyboard.lighting;
    const { effect, speed, hue, saturation, brightness } = target.lighting;
    const set = (id, ...values) => plan.push([WRITE.LIGHTING_VALUE, channel, id, ...values]);
    if (fields.has('effect')) set(ids.effect, effect);
    if (fields.has('speed')) set(ids.speed, speed);
    if (fields.has('hue') || fields.has('saturation')) set(ids.color, hue, saturation);
    if (fields.has('brightness')) set(ids.brightness, brightness);
    plan.push([WRITE.SAVE_LIGHTING, channel]);
  }
  return plan;
}

/**
 * Make the keyboard match a setup.
 *
 * It reads the keyboard first, checks the whole plan, writes only what is
 * different and reads everything again to make sure it stayed.
 *
 * @param {import('./transport.js').HidTransport} transport
 * @param {import('../keyboards/index.js').Keyboard} keyboard
 * @param {import('../setup.js').Setup} target
 * @param {Set<string>} known Unusual codes that were on this keyboard.
 * @param {(done: number) => void} [onProgress] Called with a value from 0 to 1.
 * @returns {Promise<import('./reader.js').Snapshot>} The keyboard after writing.
 */
export async function applySetup(transport, keyboard, target, known, onProgress = () => {}) {
  const forbidden = findForbidden(target, keyboard, known);
  if (forbidden) throw new DeviceError('errorBlocked', forbidden);

  const before = await readSnapshot(transport, keyboard, (done) => onProgress(done * 0.3));
  if (before.layers !== target.layers) throw new DeviceError('errorUnexpected', 'layer count');
  if (target.lighting.effect === PAINT_EFFECT && !before.paint) throw new DeviceError('errorNeedsPaint');
  const plan = planWrites(compare(before, target, keyboard), target, keyboard);
  if (plan.length === 0) {
    onProgress(1);
    return before;
  }

  await new Promise((resolve) => { setTimeout(resolve, PAUSE); });
  for (const [index, request] of plan.entries()) {
    await transport.write(request);
    onProgress(0.3 + 0.4 * ((index + 1) / plan.length));
  }

  const after = await readSnapshot(transport, keyboard, (done) => onProgress(0.7 + done * 0.3));
  const missing = compare(after, target, keyboard);
  if (missing.length > 0) throw new DeviceError('errorVerify', JSON.stringify(missing.slice(0, 5)));
  return after;
}
