import { keysOf } from './keyboards/index.js';
import { codeAt, isLocked } from './setup.js';

/** The codes that open a layer while they are held. */
const opens = (code) => (code >= 0x5220 && code < 0x5240 ? code & 0x1f : null);

/**
 * Tells which keys of the keyboard were already pressed.
 *
 * Firmwares do not hand out the pressed keys, on purpose, so this works with
 * what reaches the browser: the code each key sends in its current setup. Fn
 * sends nothing: it is known to work when a key arrives with its Fn meaning, or
 * when the firmware says that one of its layers is in use.
 */

const LETTERS = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c, i) => [`Key${c}`, 0x04 + i]));
const DIGITS = Object.fromEntries([...'1234567890'].map((c, i) => [`Digit${c}`, 0x1e + i]));
const F_KEYS = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`F${i + 1}`, i < 12 ? 0x3a + i : 0x68 + i - 12]));
const PAD_DIGITS = Object.fromEntries([...'1234567890'].map((c, i) => [`Numpad${c}`, 0x59 + i]));
/** Browser name of a key and the code of the keyboard that produces it. */
const CODES = {
  ...LETTERS, ...DIGITS, ...F_KEYS, ...PAD_DIGITS,
  Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c, Minus: 0x2d, Equal: 0x2e,
  BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31, Semicolon: 0x33, Quote: 0x34, Backquote: 0x35,
  Comma: 0x36, Period: 0x37, Slash: 0x38, CapsLock: 0x39, PrintScreen: 0x46, ScrollLock: 0x47, Pause: 0x48,
  Insert: 0x49, Home: 0x4a, PageUp: 0x4b, Delete: 0x4c, End: 0x4d, PageDown: 0x4e,
  ArrowRight: 0x4f, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52, NumLock: 0x53,
  NumpadDivide: 0x54, NumpadMultiply: 0x55, NumpadSubtract: 0x56, NumpadAdd: 0x57, NumpadEnter: 0x58,
  NumpadDecimal: 0x63, IntlBackslash: 0x64, ContextMenu: 0x65,
  ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3,
  ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7,
  AudioVolumeMute: 0xa8, AudioVolumeUp: 0xa9, AudioVolumeDown: 0xaa,
  MediaTrackNext: 0xab, MediaTrackPrevious: 0xac, MediaPlayPause: 0xae,
};
const VISIBLE = new Set(Object.values(CODES));

/** Two presses closer than this, in milliseconds, are not made by a finger. */
const BOUNCE = 30;

/** Code of a browser key event. Media keys can arrive without a `code`. */
export const codeOf = (event) => CODES[event.code || event.key] ?? null;

/** Keeps which keys already answered, and which ones answered twice. */
export class KeyTest {
  /**
   * @param {import('./setup.js').Setup} setup What the keyboard has now.
   * @param {import('./keyboards/index.js').Keyboard} keyboard
   */
  constructor(setup, keyboard) {
    const [base, fnLayer] = keyboard.mainLayers;
    this.fn = null;
    /** Things to press: the keys and the two turns of the knob. */
    this.targets = [];
    this.fnCodes = new Set();
    this.fnLayers = new Set(keyboard.factory.keymap.map(opens).filter((layer) => layer !== null));
    for (const key of keysOf(keyboard)) {
      if (!keyboard.lights && isLocked(keyboard, base, key)) this.fn ??= key.id;
      const code = codeAt(setup, keyboard, base, key);
      this.targets.push({ id: key.id, code });
      if (fnLayer !== undefined) this.fnCodes.add(codeAt(setup, keyboard, fnLayer, key));
    }
    (setup.knob[base] ?? []).forEach((code, turn) => this.targets.push({ id: turn === 0 ? 'turnLeft' : 'turnRight', code }));
    // Keys that send nothing, or something the browser never sees, cannot be tested here.
    this.targets = this.targets.filter(({ id, code }) => id === this.fn || VISIBLE.has(code));
    this.baseCodes = new Set(this.targets.map(({ code }) => code));
    this.done = new Set();
    this.bouncing = new Set();
    this.releasedAt = new Map();
  }

  /** How many things there are to press. */
  get total() {
    return this.targets.length;
  }

  /** The ones that did not answer yet. */
  get missing() {
    return this.targets.filter(({ id }) => !this.done.has(id)).map(({ id }) => id);
  }

  /**
   * @param {number|null} code
   * @param {number} time In milliseconds.
   * @returns {boolean} Whether something new is known.
   */
  press(code, time) {
    const before = this.done.size + this.bouncing.size;
    if (this.baseCodes.has(code)) {
      const same = this.targets.filter((target) => target.code === code);
      // Two keys can send the same. Each press counts for one of them.
      const target = same.find(({ id }) => !this.done.has(id)) ?? same[0];
      this.done.add(target.id);
      const turns = target.id.startsWith('turn');
      if (!turns && same.length === 1 && time - (this.releasedAt.get(code) ?? -Infinity) < BOUNCE) this.bouncing.add(target.id);
    } else if (this.fn && this.fnCodes.has(code)) {
      this.done.add(this.fn);
    }
    return this.done.size + this.bouncing.size !== before;
  }

  /** @returns {boolean} Whether something new is known. */
  layer(number) {
    if (!this.fn || this.done.has(this.fn) || !this.fnLayers.has(number)) return false;
    this.done.add(this.fn);
    return true;
  }

  /** Remember when it was let go, to notice a second press too soon. */
  release(code, time) {
    this.releasedAt.set(code, time);
  }
}
