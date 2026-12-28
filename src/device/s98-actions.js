/**
 * What a key of the S98 does is a number of 32 bits: a type, a value and a
 * code. The rest of the app uses the codes of `keycodes.js`, of 16 bits. This
 * file goes from one to the other.
 */

const MEDIA = 0x02000000;
/** The ones that are not a plain key: [code of the app, number of the keyboard]. */
const PAIRS = [
  [0xa8, MEDIA | 0xe2], [0xa9, MEDIA | 0xe9], [0xaa, MEDIA | 0xea], [0xab, MEDIA | 0xb5], [0xac, MEDIA | 0xb6],
  [0xad, MEDIA | 0xb7], [0xae, MEDIA | 0xcd], [0xaf, MEDIA | 0x183], [0xb1, MEDIA | 0x18a], [0xb2, MEDIA | 0x192],
  [0xb3, MEDIA | 0x194], [0xb4, MEDIA | 0x221], [0xb5, MEDIA | 0x223], [0xb6, MEDIA | 0x224], [0xb7, MEDIA | 0x225],
  [0xb8, MEDIA | 0x226], [0xb9, MEDIA | 0x227], [0xba, MEDIA | 0x22a], [0xbd, MEDIA | 0x6f], [0xbe, MEDIA | 0x70],
  // Lights
  [0x7821, 0x08000000], [0x7822, 0x08000200], [0x7823, 0x08020000], [0x7824, 0x08020200],
  [0x7827, 0x08030100], [0x7828, 0x08030200], [0x7829, 0x08040100], [0x782a, 0x08040200],
  // Its own
  [0x700b, 0x07000001], [0x7e00, 0x07000005], [0x7e01, 0x07000006], [0x7e02, 0x07000007],
  [0x7e10, 0x07000020], [0x7e11, 0x07000021], [0x7e12, 0x08091300], [0x7e13, 0x08ff0000], [0x7e14, 0x07000000],
  // It came with these and nobody says what they do. They can only stay where they are.
  [0x7e20, 0x07000008], [0x7e21, 0x07000012], [0x7e22, 0x0700000f], [0x7e23, 0x07000022], [0x7e24, 0x0700000a], [0x7e25, 0x08070000],
];
export const UNNAMED = new Set([0x7e20, 0x7e21, 0x7e22, 0x7e23, 0x7e24, 0x7e25]);
const TO = new Map(PAIRS);
const FROM = new Map(PAIRS.map(([code, action]) => [action, code]));

/** Holding this key opens the second layer. On that layer it has nothing. */
export const HOLD_FN = 0x5221;
const FN = 0x0d000000;
/** Something put there with another program, such as a macro. It is kept as it is. */
export const FOREIGN = 0x7eff;

/** A plain key, in the numbers of the USB standard. */
const isKey = (code) => code >= 0x04 && code <= 0x73;

/** @returns {number|null} The number for the keyboard, or null if it has none. */
export function toAction(code, layer = 0) {
  if (code === 0) return 0;
  if (code === HOLD_FN) return layer === 0 ? FN : 0;
  if (isKey(code)) return code;
  if (code >= 0xe0 && code <= 0xe7) return (1 << (code - 0xe0)) * 0x10000;
  if (code >= 0x0100 && code < 0x2000 && isKey(code & 0xff) && code & 0x0f00) {
    const held = (code >> 8) & 0x0f;
    return (code & 0x1000 ? held << 4 : held) * 0x10000 + (code & 0xff);
  }
  return TO.get(code) ?? null;
}

/** @returns {number} The code of the app. */
export function fromAction(action) {
  if (action === 0) return 0;
  if (action === FN) return HOLD_FN;
  if (FROM.has(action)) return FROM.get(action);
  const [type, held, code] = [action >>> 24, (action >>> 16) & 0xff, action & 0xffff];
  if (type !== 0 || (code !== 0 && !isKey(code))) return FOREIGN;
  if (held === 0) return code;
  if (code === 0) return Number.isInteger(Math.log2(held)) ? 0xe0 + Math.log2(held) : FOREIGN;
  // Left and right ones together do not fit in a code of the app.
  if (held & 0x0f && held & 0xf0) return FOREIGN;
  return (held & 0xf0 ? 0x1000 | ((held >> 4) << 8) : held << 8) | code;
}

/** Types that an action can have. Memory that is not keys has others. */
const TYPES = new Set([0, 1, 2, 3, 4, 7, 8, 9, 0x0d, 0x10]);

/** Four bytes for each key, the first one first. */
export const encodeActions = (actions) => actions.flatMap((action) => [action >>> 24, (action >>> 16) & 0xff, (action >>> 8) & 0xff, action & 0xff]);

/** The keys that an answer has, which can be only the first ones, or none if it is not about keys. */
export function decodeActions(bytes) {
  const actions = Array.from({ length: Math.floor(bytes.length / 4) }, (_, i) => bytes.slice(i * 4, i * 4 + 4).reduce((all, byte) => all * 256 + byte, 0));
  return actions.every((action) => TYPES.has(Math.floor(action / 0x1000000))) && actions.some((action) => action > 0) ? actions : [];
}
