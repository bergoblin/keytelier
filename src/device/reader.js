import {
  BATTERY_FIRMWARE, FIRMWARE_VERSION, PAINT_FIRMWARE, PAINT_KEYS, READ, STATUS_FIRMWARE,
} from './commands.js';
import { DeviceError } from './transport.js';

/** A report holds 32 bytes: 4 of echo and up to 28 of data. */
const CHUNK = 28;
const MAX_LAYERS = 32;

/**
 * Everything the app knows about the state of a keyboard.
 *
 * @typedef {object} Snapshot
 * @property {number} protocol
 * @property {number} firmware
 * @property {number} layers
 * @property {number[]} keymap One code per matrix position, layer after layer.
 * @property {number[]|null} paint A color such as 0xff8800 per matrix position, or
 *   null when the firmware cannot do it.
 * @property {number[][]} knob Per layer: [turn left, turn right].
 * @property {{ brightness: number, effect: number, speed: number, hue: number, saturation: number }} lighting
 */

/** Two bytes as one number, the big one first. */
const word = (bytes, at) => (bytes[at] << 8) | bytes[at + 1];

/** Read a memory area of the keyboard in chunks. */
async function readBuffer(transport, command, size, onChunk) {
  const data = [];
  for (let offset = 0; offset < size; offset += CHUNK) {
    const length = Math.min(CHUNK, size - offset);
    const answer = await transport.request([command, offset >> 8, offset & 0xff, length]);
    data.push(...answer.slice(4, 4 + length));
    onChunk(length);
  }
  return data;
}

/** Read only the lighting, which is quick enough to do every second. */
export async function readLighting(transport, { lighting }) {
  const read = async (id) => {
    const answer = await transport.request([READ.LIGHTING_VALUE, lighting.channel, id]);
    return answer.slice(3, 5);
  };
  const { ids } = lighting;
  const [brightness] = await read(ids.brightness);
  const [effect] = await read(ids.effect);
  const [speed] = await read(ids.speed);
  const [hue, saturation] = await read(ids.color);
  return { brightness, effect, speed, hue, saturation };
}

/** Whether the firmware tells its small lights. */
export const hasStatus = (firmware) => firmware >>> 8 === PAINT_FIRMWARE && firmware >= STATUS_FIRMWARE;

/**
 * Small lights and layer in use. Only for a firmware with `hasStatus`.
 * @returns {Promise<{ capsLock: boolean, winLock: boolean, cable: boolean, layer: number, battery: number|null }>} `battery` goes from 0 to 100, or is null when it is not known.
 */
export async function readStatus(transport, firmware) {
  const [, flags, layer, battery] = await transport.request([READ.STATUS]);
  return {
    capsLock: Boolean(flags & 1), winLock: Boolean(flags & 2), cable: Boolean(flags & 4), layer,
    battery: firmware >= BATTERY_FIRMWARE && battery <= 100 ? battery : null,
  };
}

/** The color of each key, a few keys at a time. */
async function readPaint(transport, { rows, cols }) {
  const paint = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += PAINT_KEYS) {
      const count = Math.min(PAINT_KEYS, cols - col);
      const answer = await transport.request([READ.PAINT, row, col, count]);
      for (let i = 0; i < count; i += 1) {
        const at = 4 + i * 3;
        paint.push((answer[at] << 16) | (answer[at + 1] << 8) | answer[at + 2]);
      }
    }
  }
  return paint;
}

/**
 * Read the whole state of a keyboard without changing it.
 *
 * The keymap is read twice. If both readings differ, something else is writing
 * to the keyboard and the result cannot be trusted.
 *
 * @param {import('./transport.js').HidTransport} transport
 * @param {import('../keyboards/index.js').Keyboard} keyboard
 * @param {(done: number) => void} [onProgress] Called with a value from 0 to 1.
 * @returns {Promise<Snapshot>}
 */
export async function readSnapshot(transport, keyboard, onProgress = () => {}) {
  const protocol = word(await transport.request([READ.PROTOCOL_VERSION]), 1);
  const version = await transport.request([READ.KEYBOARD_VALUE, FIRMWARE_VERSION]);
  const firmware = ((version[2] << 24) | (version[3] << 16) | (version[4] << 8) | version[5]) >>> 0;

  const layers = (await transport.request([READ.LAYER_COUNT]))[1];
  if (layers < 1 || layers > MAX_LAYERS) {
    throw new DeviceError('errorUnexpected', `${layers} layers`);
  }
  const { rows, cols } = keyboard.matrix;
  const keymapBytes = layers * rows * cols * 2;

  const total = keymapBytes * 2;
  let done = 0;
  const onChunk = (length) => {
    done += length;
    onProgress(done / total);
  };

  const first = await readBuffer(transport, READ.KEYMAP_BUFFER, keymapBytes, onChunk);
  const second = await readBuffer(transport, READ.KEYMAP_BUFFER, keymapBytes, onChunk);
  if (first.some((value, index) => value !== second[index])) {
    throw new DeviceError('errorUnstable');
  }
  const keymap = [];
  for (let at = 0; at < first.length; at += 2) keymap.push(word(first, at));

  const knob = [];
  if (keyboard.knob) {
    for (let layer = 0; layer < layers; layer += 1) {
      const left = await transport.request([READ.KNOB, layer, keyboard.knob.index, 0]);
      const right = await transport.request([READ.KNOB, layer, keyboard.knob.index, 1]);
      knob.push([word(left, 4), word(right, 4)]);
    }
  }

  const lighting = await readLighting(transport, keyboard);
  const paint = firmware >>> 8 === PAINT_FIRMWARE ? await readPaint(transport, keyboard.matrix) : null;
  onProgress(1);
  return {
    protocol, firmware, layers, keymap, knob, lighting, paint,
  };
}
