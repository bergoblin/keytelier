/**
 * Every VIA command this app may send. Nothing else can reach a keyboard.
 *
 * Commands that erase memory, restart into firmware update mode or touch
 * macros are left out on purpose.
 */
export const READ = Object.freeze({
  PROTOCOL_VERSION: 0x01,
  KEYBOARD_VALUE: 0x02,
  LIGHTING_VALUE: 0x08,
  LAYER_COUNT: 0x11,
  KEYMAP_BUFFER: 0x12,
  KNOB: 0x14,
  /** Only understood by a firmware made for this app. See `PAINT_FIRMWARE`. */
  PAINT: 0xf6,
  /** The same, from its second version on. See `STATUS_FIRMWARE`. */
  STATUS: 0xf7,
});

/** Used only by `writer.js`, after the person presses Apply or Reset. */
export const WRITE = Object.freeze({
  KEY: 0x05,
  LIGHTING_VALUE: 0x07,
  SAVE_LIGHTING: 0x09,
  KNOB: 0x15,
  PAINT: 0xf4,
  STORE_PAINT: 0xf5,
});

/**
 * Firmware version, without its last byte, of keyboards that keep a color for
 * each key. The paint commands are never sent to any other keyboard.
 */
export const PAINT_FIRMWARE = 0x4b5000;
/** First version that also tells which small lights are on and the layer in use. */
export const STATUS_FIRMWARE = 0x4b500002;
/** First version that tells the battery level too. */
export const BATTERY_FIRMWARE = 0x4b500003;
/** Colors that fit in one report. */
export const PAINT_KEYS = 9;

/** Sub-command of KEYBOARD_VALUE that returns the firmware version. */
export const FIRMWARE_VERSION = 0x04;

/** Answer the firmware gives when it does not know a command. */
export const UNHANDLED = 0xff;

const reads = new Set(Object.values(READ));
const writes = new Set(Object.values(WRITE));

/** @param {number} command First byte of a request. */
export function assertReadOnly(command) {
  if (!reads.has(command)) {
    throw new Error(`Blocked: 0x${Number(command).toString(16)} is not a read command`);
  }
}

/** @param {number} command First byte of a request. */
export function assertWrite(command) {
  if (!writes.has(command)) {
    throw new Error(`Blocked: 0x${Number(command).toString(16)} is not an allowed write command`);
  }
}
