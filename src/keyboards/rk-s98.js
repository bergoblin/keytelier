import { UNNAMED, toAction } from '../device/s98-actions.js';
import { S98_CHOICES, S98_MANY, S98_PAINT } from '../effects.js';

/**
 * Royal Kludge S98, Spanish layout.
 *
 * Every measure is in key units, from the top left corner. Each key is
 * [code the browser sends, x, y, width, tone, legend, height]. A legend is a
 * word, or the signs of the corners: top left, bottom left, top right, bottom right.
 */
const run = (codes, x, y, tone, legends) => codes.map((code, i) => [code, x + i, y, 1, tone, legends[i]]);
/** Keys with a letter each. */
const letters = (text, x, y) => run([...text].map((one) => `Key${one}`), x, y, 'light', [...text]);
/** Numbers of the right side. */
const pad = (text, y) => run([...text].map((one) => `Numpad${one}`), 16.5, y, 'light', [...text]);
/** Four of the keys from F1 to F12. */
const functions = (first, x, tone) => run([0, 1, 2, 3].map((i) => `F${first + i}`), x, 0, tone, [0, 1, 2, 3].map((i) => `F${first + i}`));

const KEYS = [
  ['Escape', 0, 0, 1, 'dark', 'Esc'],
  ...functions(1, 2, 'light'), ...functions(5, 6.5, 'violet'), ...functions(9, 11, 'light'),
  ['Delete', 15.25, 0, 1, 'violet', 'Supr'],

  ...run(
    ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'], 0, 1.25, 'light',
    [['º', '', 'ª', '\\'], ['!', '1', '', '|'], ['@', '2', '"'], ['#', '3', '·'], ['$', '4', '~'], ['%', '5'], ['&', '6', '', '¬'], ['/', '7'], ['(', '8'], [')', '9'], ['=', '0'], ["'", '?'], ['¡', '¿']],
  ),
  ['Backspace', 13, 1.25, 2, 'violet', 'Backspace'],
  ['Home', 15.25, 1.25, 1, 'violet', 'Inicio'],
  ...run(['NumLock', 'NumpadDivide', 'NumpadMultiply', 'NumpadSubtract'], 16.5, 1.25, 'violet', ['Bloq\nNum', '÷', '×', '-']),

  ['Tab', 0, 2.25, 1.5, 'violet', 'Tab'],
  ...letters('QWERTYUIOP', 1.5, 2.25),
  ['BracketLeft', 11.5, 2.25, 1, 'light', ['^', '[', '`']], ['BracketRight', 12.5, 2.25, 1, 'light', ['*', ']', '+']],
  ['Enter', 13.5, 2.25, 1.5, 'dark', 'Intro', 2],
  ['PageUp', 15.25, 2.25, 1, 'violet', 'RePág'],
  ...pad('789', 2.25),
  ['NumpadAdd', 19.5, 2.25, 1, 'violet', '+', 2],

  ['CapsLock', 0, 3.25, 1.75, 'violet', 'Bloq\nMayús'],
  ...letters('ASDFGHJKL', 1.75, 3.25),
  ['Semicolon', 10.75, 3.25, 1, 'light', 'Ñ'], ['Quote', 11.75, 3.25, 1, 'light', ['¨', '{', '´']], ['Backslash', 12.75, 3.25, 1, 'light', ['Ç', '}']],
  ['PageDown', 15.25, 3.25, 1, 'violet', 'AvPág'],
  ...pad('456', 3.25),

  ['ShiftLeft', 0, 4.25, 1.25, 'violet', 'Shift'],
  ['IntlBackslash', 1.25, 4.25, 1, 'light', ['<', '>']],
  ...letters('ZXCVBNM', 2.25, 4.25),
  ...run(['Comma', 'Period', 'Slash'], 9.25, 4.25, 'light', [[',', ';'], ['.', ':'], ['-', '_']]),
  ['ShiftRight', 12.25, 4.25, 1.75, 'violet', 'Shift'],
  ['ArrowUp', 14.25, 4.4, 1, 'dark', ''],
  ...pad('123', 4.25),
  ['NumpadEnter', 19.5, 4.25, 1, 'dark', 'Intro', 2],

  ['ControlLeft', 0, 5.25, 1.25, 'violet', 'Ctrl'], ['MetaLeft', 1.25, 5.25, 1.25, 'violet', 'Win'], ['AltLeft', 2.5, 5.25, 1.25, 'violet', 'Alt'],
  ['Space', 3.75, 5.25, 6.25, 'dark', ''],
  ['AltRight', 10, 5.25, 1, 'violet', 'AltGr'], ['Fn', 11, 5.25, 1, 'violet', 'Fn'], ['ControlRight', 12, 5.25, 1, 'violet', 'Ctrl'],
  ['ArrowLeft', 13.25, 5.4, 1, 'dark', ''], ['ArrowDown', 14.25, 5.4, 1, 'dark', ''], ['ArrowRight', 15.25, 5.4, 1, 'dark', ''],
  ['Numpad0', 16.5, 5.25, 2, 'light', '0'], ['NumpadDecimal', 18.5, 5.25, 1, 'light', '·'],
];

/**
 * Browser code, name and code of every key in the order of the keyboard, which
 * goes column by column, six keys each. A dash is a place without a key.
 */
const ORDER = `
Escape:Esc:29 Backquote:\u00ba:35 Tab:Tab:2b CapsLock:Caps_Lock:39 ShiftLeft:Shift:e1 ControlLeft:Ctrl:e0
- Digit1:1:1e KeyQ:Q:14 KeyA:A:4 KeyZ:Z:1d MetaLeft:Win:e3
F1:F1:3a Digit2:2:1f KeyW:W:1a KeyS:S:16 KeyX:X:1b AltLeft:Alt:e2
F2:F2:3b Digit3:3:20 KeyE:E:8 KeyD:D:7 KeyC:C:6 -
F3:F3:3c Digit4:4:21 KeyR:R:15 KeyF:F:9 KeyV:V:19 -
F4:F4:3d Digit5:5:22 KeyT:T:17 KeyG:G:a KeyB:B:5 Space:Space:2c
F5:F5:3e Digit6:6:23 KeyY:Y:1c KeyH:H:b KeyN:N:11 -
F6:F6:3f Digit7:7:24 KeyU:U:18 KeyJ:J:d KeyM:M:10 -
F7:F7:40 Digit8:8:25 KeyI:I:c KeyK:K:e Comma:,:36 AltRight:Right_Alt:e6
F8:F8:41 Digit9:9:26 KeyO:O:12 KeyL:L:f Period:.:37 Fn:Fn:5221
F9:F9:42 Digit0:0:27 KeyP:P:13 Semicolon:\u00d1:33 Slash:-:38 ControlRight:Right_Ctrl:e4
F10:F10:43 Minus:':2d BracketLeft:\u0060:2f Quote:\u00b4:34 - -
F11:F11:44 Equal:\u00a1:2e BracketRight:+:30 Backslash:\u00c7:31 IntlBackslash:<:64 -
F12:F12:45 Backspace:Backspace:2a - Enter:Enter:28 ShiftRight:Right_Shift:e5 ArrowLeft:Left:50
Delete:Del:4c Home:Home:4a PageUp:PgUp:4b PageDown:PgDn:4e ArrowUp:Up:52 ArrowDown:Down:51
- NumLock:Num_Lock:53 Numpad7:Num_7:5f Numpad4:Num_4:5c Numpad1:Num_1:59 ArrowRight:Right:4f
- NumpadDivide:Num_/:54 Numpad8:Num_8:60 Numpad5:Num_5:5d Numpad2:Num_2:5a Numpad0:Num_0:62
- NumpadMultiply:Num_*:55 Numpad9:Num_9:61 Numpad6:Num_6:5e Numpad3:Num_3:5b NumpadDecimal:Num_.:63
- NumpadSubtract:Num_-:56 NumpadAdd:Num_+:57 - NumpadEnter:Num_Enter:58 -`;

const PLACES = new Map(ORDER.trim().split(/\s+/).map((text, col) => {
  const [code, id, factory] = text.split(':');
  return [code, { id: id?.replace('_', ' '), col, factory: parseInt(factory, 16) }];
}));

const DRAWN = KEYS.map(([code, x, y, width, tone, legend, height = 1]) => ({
  code, x, y, width, height, tone, legend, row: 0, ...PLACES.get(code),
}));

/** What it does with Fn: [place, code]. The same that its own program has for this model. */
const WITH_FN = new Map(`
7:7e12 8:7e00 9:7e10 11:700b 12:b3 14:7e01 15:7e11 18:b5 20:7e02
24:b1 30:b2 32:7e23 33:7e24 35:7e13 36:af 42:ad 48:ac 52:7823
54:ae 56:7e21 57:7e22 59:5221 60:ab 62:7e20 66:a8 72:aa 74:49
75:7821 78:a9 79:7e25 83:782a 84:47 85:46 86:48 87:4d 88:7827
89:7828 95:7829`.trim().split(/\s+/).map((text) => [Number(text.split(':')[0]), parseInt(text.split(':')[1], 16)]));

/** The color of each key that a reset leaves: only these are lit, in white. */
const LIT = ['Esc', 'W', 'A', 'S', 'D'];
const POSITIONS = Array.from({ length: 126 }, (_, at) => at);
const FACTORY_KEYMAP = [
  ...POSITIONS.map((at) => DRAWN.find(({ col }) => col === at)?.factory ?? 0),
  ...POSITIONS.map((at) => WITH_FN.get(at) ?? 0),
];

export default {
  id: 'rk-s98-es',
  name: 'RK S98',
  width: 20.5,
  height: 6.45,
  /** One long row: the place of each key is its number in the keyboard. */
  matrix: { rows: 1, cols: 126 },
  rows: [DRAWN],
  knob: null,
  /** Steps of its settings. Its lights are not the ones of the other keyboards. */
  lights: { paint: S98_PAINT, choices: S98_CHOICES, steps: { brightness: 5, speed: 4 } },
  /** Can the keyboard do this at all? */
  accepts: (code) => toAction(code) !== null,
  unnamed: UNNAMED,
  sameAsFactory: {},
  layers: ['Windows', 'Windows + Fn'],
  mainLayers: [0, 1],
  twins: {},
  lockedLayers: [],
  /** The printed signs, where they are not the ones of the English layout. */
  names: {
    0x2d: "'", 0x2e: '\u00a1', 0x2f: '\u0060', 0x30: '+', 0x31: '\u00c7', 0x33: '\u00d1', 0x34: '\u00b4', 0x35: '\u00ba', 0x38: '-', 0x64: '<',
  },
  codes: {
    0x7e00: ['BT 1', 'Bluetooth 1'],
    0x7e01: ['BT 2', 'Bluetooth 2'],
    0x7e02: ['BT 3', 'Bluetooth 3'],
    0x7e10: ['Win', 'Windows mode'],
    0x7e11: ['Mac', 'Mac mode'],
    0x7e12: ['Colors', 'Lights with a color for each key'],
    0x7e13: ['Reset', 'Reset the keyboard (hold 5 s)'],
    0x7e14: ['WASD', 'Swap WASD and arrows'],
  },
  factory: {
    layers: 2,
    keymap: FACTORY_KEYMAP,
    knob: [],
    lighting: { brightness: 255, effect: 111 + S98_MANY, speed: 64, hue: 0, saturation: 0 },
  },
  factoryPaint: POSITIONS.map((at) => (LIT.includes(DRAWN.find(({ col }) => col === at)?.id) ? 0xffffff : 0)),
  /** Openings of the case that the keys come out of: x, y, width, height. */
  openings: [
    [0, 0, 1, 1], [2, 0, 4, 1], [6.5, 0, 4, 1], [11, 0, 4, 1], [15.25, 0, 1, 1], [0, 1.25, 15, 3], [0, 4.25, 14, 1],
    [0, 5.25, 13, 1], [15.25, 1.25, 1, 3], [14.25, 4.4, 1, 1], [13.25, 5.4, 3, 1], [16.5, 1.25, 4, 5],
  ],
  screen: [16.5, 0, 4, 1],
  lampsAt: 1.16,
};
