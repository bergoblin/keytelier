import rkR65 from './rk-r65.js';

/**
 * @typedef {object} Key
 * @property {string} id
 * @property {number|null} row Matrix row, or null for a part that is not a key.
 * @property {number|null} col
 * @property {number} width In key units.
 * @property {number|null} factory
 *
 * @typedef {object} Keyboard
 * @property {string} id
 * @property {string} name
 * @property {{ vendorId: number, productId: number, usagePage: number, usage: number }} usb
 * @property {{ rows: number, cols: number }} matrix
 * @property {Key[][]} rows Physical rows, from the back of the keyboard to the front.
 * @property {{ key: string, index: number }|null} knob
 * @property {Record<string, number[]>} sameAsFactory
 * @property {string[]} layers
 * @property {number[]} mainLayers
 * @property {Record<number, number>} twins
 * @property {number[]} lockedLayers
 * @property {import('../setup.js').Setup} factory
 * @property {{ channel: number, ids: { brightness: number, effect: number, speed: number, color: number } }} lighting
 * @property {Record<number, [string, string]>} codes
 */

/** To support a new keyboard, add its file here. See docs/ADDING_A_KEYBOARD.md. */
export const KEYBOARDS = [rkR65];

/** Filters for the browser's device picker. */
export const usbFilters = () => KEYBOARDS.map(({ usb }) => ({ ...usb }));

/** Find the definition of a connected device. */
export function identify(device) {
  return KEYBOARDS.find(({ usb }) => usb.vendorId === device.vendorId
    && usb.productId === device.productId
    && device.collections.some((c) => c.usagePage === usb.usagePage && c.usage === usb.usage)) ?? null;
}

/** Real keys of a keyboard, in reading order. */
export const keysOf = (keyboard) => keyboard.rows.flat().filter((key) => key.row !== null);
