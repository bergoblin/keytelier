import {
  S98_PAINT, effectAt, hexOf, hsv, toHueSaturation,
} from './effects.js';
import { CHOICES } from './keycodes.js';
import { keysOf } from './keyboards/index.js';

/**
 * A setup is the part of a keyboard that a profile stores and applies.
 *
 * @typedef {object} Setup
 * @property {number} layers
 * @property {number[]} keymap One code per matrix position, layer after layer.
 * @property {number[][]} knob Per layer: [turn left, turn right].
 * @property {number[]|null} [paint] A color such as 0xff8800 per matrix position.
 * @property {boolean} [unknownPaint] The keyboard did not tell its colors. Never in a profile.
 * @property {{ brightness: number, effect: number, speed: number, hue: number, saturation: number }} lighting
 */

/** Number of the lighting effect that shows the color of each key. */
export const PAINT_EFFECT = 46;
/** The number of that effect on each keyboard. */
export const paintEffect = (keyboard) => keyboard.lights?.paint ?? PAINT_EFFECT;
/** Whether an effect shows the color of each key. */
export const isPainted = (effect) => effect === PAINT_EFFECT || effect === S98_PAINT;

/**
 * Number of "two zones", where the speed holds the second color. The factory
 * firmware of the R65 puts every key in the same zone, so there it is one color.
 */
export const ZONES_EFFECT = 2;

export const LIGHTING_FIELDS = ['effect', 'speed', 'hue', 'saturation', 'brightness'];

/** Keep only what a profile stores. */
export const toSetup = ({
  layers, keymap, knob, lighting, paint = null,
}) => structuredClone({
  layers, keymap, knob, lighting, paint,
});

/** Index of a key inside a keymap. */
export const position = ({ matrix }, layer, key) => (layer * matrix.rows + key.row) * matrix.cols + key.col;

/** Code stored for a key on a layer. */
export const codeAt = (setup, keyboard, layer, key) => setup.keymap[position(keyboard, layer, key)];

/**
 * Are two lighting values the same for the keyboard? It keeps the brightness
 * in 115 steps, so 200 comes back as 199.
 */
export const sameLight = (field, a, b) => (field === 'brightness' ? Math.abs(a - b) <= 3 && (a === 0) === (b === 0) : a === b);

/**
 * The S98 has settings of its own for each effect, and does not tell the ones
 * that the effect in use has no need for. They must not count as differences.
 */
const matters = (field, { effect }, keyboard) => !keyboard.lights || field === 'effect'
  || effectAt(effect).uses.includes(['hue', 'saturation'].includes(field) ? 'color' : field);

/** Whether two setups leave the keyboard the same. */
export const sameSetup = (a, b, keyboard) => compare(a, b, keyboard).length === 0;

/** Keys with a light of their own. The knob has none. */
export const paintable = (keyboard) => keysOf(keyboard).filter((key) => key.id !== keyboard.knob?.key);

/**
 * List every difference between two setups of the same keyboard.
 *
 * @returns {Array<{ type: 'key'|'knob'|'lighting'|'paint', layer?: number, key?: string, turn?: 0|1, field?: string, from?: number, to?: number }>}
 */
export function compare(before, after, keyboard) {
  const changes = [];
  for (let layer = 0; layer < Math.min(before.layers, after.layers); layer += 1) {
    for (const key of keysOf(keyboard)) {
      const from = before.keymap[position(keyboard, layer, key)];
      const to = after.keymap[position(keyboard, layer, key)];
      if (from !== to) changes.push({ type: 'key', layer, key: key.id, from, to });
    }
    for (const turn of keyboard.knob ? [0, 1] : []) {
      const from = before.knob[layer][turn];
      const to = after.knob[layer][turn];
      if (from !== to) changes.push({ type: 'knob', layer, turn, from, to });
    }
  }
  for (const field of LIGHTING_FIELDS) {
    if (matters(field, after.lighting, keyboard) && !sameLight(field, before.lighting[field], after.lighting[field])) {
      changes.push({ type: 'lighting', field, from: before.lighting[field], to: after.lighting[field] });
    }
  }
  // Colors that are not on show do not matter.
  if (before.paint && after.paint && isPainted(after.lighting.effect)) {
    for (const key of paintable(keyboard)) {
      const at = position(keyboard, 0, key);
      if ((before.unknownPaint && !after.unknownPaint) || before.paint[at] !== after.paint[at]) {
        changes.push({ type: 'paint', key: key.id, from: before.paint[at], to: after.paint[at] });
      }
    }
  }
  return changes;
}

/**
 * The same list without repeats: a change made on twin layers is one change
 * for the person who made it. All the painted keys are one change too.
 */
export function withoutTwins(changes, keyboard) {
  const painted = changes.filter(({ type }) => type === 'paint').length;
  const others = changes.filter((change) => {
    if (change.type === 'paint') return false;
    const twin = keyboard.twins[change.layer];
    if (twin === undefined || twin > change.layer) return true;
    return !changes.some((other) => other.layer === twin && other.type === change.type
      && other.key === change.key && other.turn === change.turn && other.to === change.to);
  });
  return painted > 0 ? [...others, { type: 'paint', count: painted }] : others;
}

/* ---------- What may be written ---------- */

const plain = new Set(CHOICES.flatMap(({ codes, extra }) => [...codes, ...(extra?.codes ?? [])]));
/** Codes that open or change layers. */
const isLayerSwitch = (code) => code >= 0x5200 && code < 0x52c0;
/** Firmware update mode, restart and debug. */
const isDangerous = (code) => code >= 0x7c00 && code < 0x7c03;

/** Can this code be put on any key? */
export function isOrdinary(code, keyboard) {
  if (keyboard.accepts && !keyboard.accepts(code)) return false;
  if (code === 0 || code === 1 || plain.has(code) || keyboard.codes[code]) return true;
  // A key together with Ctrl, Shift, Alt or Win.
  const key = code & 0xff;
  return code >= 0x0100 && code < 0x2000 && key < 0xa5 && plain.has(key);
}

/**
 * Keys that change layer, and the whole maintenance layer, stay as they came:
 * without them it would be easy to get stuck.
 */
export function isLocked(keyboard, layer, key) {
  return keyboard.lockedLayers.includes(layer)
    || isLayerSwitch(keyboard.factory.keymap[position(keyboard, layer, key)]);
}

/** Every key and knob movement, with its code and the factory one. */
function* places(setup, keyboard) {
  const { factory } = keyboard;
  for (let layer = 0; layer < setup.layers; layer += 1) {
    for (const key of keysOf(keyboard)) {
      const at = position(keyboard, layer, key);
      yield {
        id: `${layer}/${key.id}`, code: setup.keymap[at], original: factory.keymap[at], locked: isLocked(keyboard, layer, key),
      };
    }
    for (const turn of keyboard.knob ? [0, 1] : []) {
      yield {
        id: `${layer}/turn ${turn}`, code: setup.knob[layer][turn], original: factory.knob[layer][turn], locked: false,
      };
    }
  }
}

/** What it came with, or something that anyone can choose. */
const isStandard = ({ code, original, locked }, keyboard) => code === original
  || (!locked && isOrdinary(code, keyboard));

/**
 * Unusual codes that are on the keyboard, put there with another program. The
 * app remembers them so it can write them back to the same place.
 *
 * @returns {string[]} Such as "0/A:7700".
 */
export const unusualCodes = (setup, keyboard) => [...places(setup, keyboard)]
  .filter((place) => !isStandard(place, keyboard) && !isDangerous(place.code))
  .map(({ id, code }) => `${id}:${code.toString(16)}`);

/**
 * Find the first thing in a setup that must not be written.
 *
 * @param {Setup} setup
 * @param {import('./keyboards/index.js').Keyboard} keyboard
 * @param {Set<string>} known Unusual codes seen on this keyboard before.
 * @returns {string|null}
 */
export function findForbidden(setup, keyboard, known) {
  for (const place of places(setup, keyboard)) {
    const name = `${place.id}:${place.code.toString(16)}`;
    if (!isStandard(place, keyboard) && (isDangerous(place.code) || !known.has(name))) return name;
  }
  return null;
}

/* ---------- Checks and edits ---------- */

/** The first profiles of the S98 had only lights. Their keys are the ones it came with. */
export const withAllKeys = (setup, { lights, factory }) => (lights && setup?.layers === 0
  ? { ...setup, layers: factory.layers, keymap: [...factory.keymap] } : setup);

/** Whether it is a list of whole numbers, none over `max`. */
const isNumberList = (list, length, max) => Array.isArray(list)
  && (length === null || list.length === length)
  && list.every((n) => Number.isInteger(n) && n >= 0 && n <= max);

/** Check the shape of a setup that comes from a file or from storage. */
export function isSetup(setup, keyboard) {
  if (!setup || typeof setup !== 'object') return false;
  const { layers, keymap, knob, lighting } = setup;
  const { rows, cols } = keyboard.matrix;
  return layers === keyboard.layers.length
    && isNumberList(keymap, layers * rows * cols, 0xffff)
    && Array.isArray(knob) && knob.length === (keyboard.knob ? layers : 0)
    && knob.every((pair) => isNumberList(pair, 2, 0xffff))
    && (!setup.paint || isNumberList(setup.paint, rows * cols, 0xffffff))
    && Boolean(lighting)
    && isNumberList(LIGHTING_FIELDS.map((field) => lighting[field]), LIGHTING_FIELDS.length, 0xff);
}

/** The layer itself and its twin, when both came with the same code. */
function layersToEdit(keyboard, layer, factoryAt) {
  const twin = keyboard.twins[layer];
  return twin !== undefined && factoryAt(layer) === factoryAt(twin) ? [layer, twin] : [layer];
}

/**
 * Put a code on a key. `null` means the factory code.
 * @returns {Setup} A new setup.
 */
export function withKey(setup, keyboard, layer, key, code) {
  if (isLocked(keyboard, layer, key)) return setup;
  const next = structuredClone(setup);
  const { keymap } = keyboard.factory;
  for (const target of layersToEdit(keyboard, layer, (l) => keymap[position(keyboard, l, key)])) {
    const at = position(keyboard, target, key);
    next.keymap[at] = code ?? keymap[at];
  }
  return next;
}

/** The same for several keys. The locked ones stay as they are. */
export const withKeys = (setup, keyboard, layer, keys, code) => keys
  .reduce((next, key) => withKey(next, keyboard, layer, key, code), setup);

/** Put a code on one direction of the knob. `null` means the factory code. */
export function withKnob(setup, keyboard, layer, turn, code) {
  const next = structuredClone(setup);
  const { knob } = keyboard.factory;
  for (const target of layersToEdit(keyboard, layer, (l) => knob[l][turn])) {
    next.knob[target][turn] = code ?? knob[target][turn];
  }
  return next;
}

/** The closest lighting that the keyboard can really show. */
export function fitLighting(lighting, { lights }) {
  if (!lights) return lighting;
  const fit = (value, steps) => Math.round((Math.round((value / 255) * steps) * 255) / steps);
  // It takes red, green and blue, where some pale tones are the same.
  let [hue, saturation] = [lighting.hue, lighting.saturation];
  for (let i = 0; i < 4; i += 1) [hue, saturation] = toHueSaturation(hexOf(hsv(hue / 255, saturation / 255, 1)));
  return { ...lighting, hue, saturation, brightness: fit(lighting.brightness, lights.steps.brightness), speed: fit(lighting.speed, lights.steps.speed) };
}

/** Change some of the values of the lighting. */
export const withLighting = (setup, values) => ({ ...setup, lighting: { ...setup.lighting, ...values } });

/** Give a color to some keys. */
export function withPaint(setup, keyboard, keys, color) {
  const paint = [...(setup.paint ?? new Array(keyboard.matrix.rows * keyboard.matrix.cols).fill(0xffffff))];
  keys.forEach((key) => { paint[position(keyboard, 0, key)] = color; });
  return { ...setup, paint };
}
