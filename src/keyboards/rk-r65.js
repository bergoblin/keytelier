/**
 * Royal Kludge R65, wireless version, US layout.
 *
 * Each key is [id, matrix row, matrix column, width in key units, factory code].
 * The factory code is what the printed legend promises; the app uses it to
 * show which keys do something else.
 */
const ROWS = [
  [
    ['Esc', 0, 0, 1, 0x29], ['1', 0, 1, 1, 0x1e], ['2', 0, 2, 1, 0x1f], ['3', 0, 3, 1, 0x20],
    ['4', 0, 4, 1, 0x21], ['5', 0, 5, 1, 0x22], ['6', 0, 6, 1, 0x23], ['7', 0, 7, 1, 0x24],
    ['8', 0, 8, 1, 0x25], ['9', 0, 9, 1, 0x26], ['0', 0, 10, 1, 0x27], ['-', 0, 11, 1, 0x2d],
    ['=', 0, 12, 1, 0x2e], ['Backspace', 0, 13, 2, 0x2a], ['Knob', 0, 15, 1, 0xa8],
  ],
  [
    ['Tab', 1, 0, 1.5, 0x2b], ['Q', 1, 1, 1, 0x14], ['W', 1, 2, 1, 0x1a], ['E', 1, 3, 1, 0x08],
    ['R', 1, 4, 1, 0x15], ['T', 1, 5, 1, 0x17], ['Y', 1, 6, 1, 0x1c], ['U', 1, 7, 1, 0x18],
    ['I', 1, 8, 1, 0x0c], ['O', 1, 9, 1, 0x12], ['P', 1, 10, 1, 0x13], ['[', 1, 11, 1, 0x2f],
    [']', 1, 12, 1, 0x30], ['\\', 1, 13, 1.5, 0x31], ['Del', 1, 14, 1, 0x4c],
  ],
  [
    ['Caps Lock', 2, 0, 1.75, 0x39], ['A', 2, 1, 1, 0x04], ['S', 2, 2, 1, 0x16], ['D', 2, 3, 1, 0x07],
    ['F', 2, 4, 1, 0x09], ['G', 2, 5, 1, 0x0a], ['H', 2, 6, 1, 0x0b], ['J', 2, 7, 1, 0x0d],
    ['K', 2, 8, 1, 0x0e], ['L', 2, 9, 1, 0x0f], [';', 2, 10, 1, 0x33], ["'", 2, 11, 1, 0x34],
    ['Enter', 2, 12, 2.25, 0x28], ['PgUp', 2, 14, 1, 0x4b],
  ],
  [
    ['Shift', 3, 0, 2.25, 0xe1], ['Z', 3, 1, 1, 0x1d], ['X', 3, 2, 1, 0x1b], ['C', 3, 3, 1, 0x06],
    ['V', 3, 4, 1, 0x19], ['B', 3, 5, 1, 0x05], ['N', 3, 6, 1, 0x11], ['M', 3, 7, 1, 0x10],
    [',', 3, 8, 1, 0x36], ['.', 3, 9, 1, 0x37], ['/', 3, 10, 1, 0x38], ['Right Shift', 3, 11, 1.75, 0xe5],
    ['Up', 3, 13, 1, 0x52], ['PgDn', 3, 14, 1, 0x4e],
  ],
  [
    ['Ctrl', 4, 0, 1.25, 0xe0], ['Win', 4, 1, 1.25, 0xe3], ['Alt', 4, 2, 1.25, 0xe2],
    ['Space', 4, 5, 6.25, 0x2c], ['Right Alt', 4, 9, 1.25, 0xe6], ['Fn', 4, 10, 1.25, 0x5221],
    ['Lights', null, null, 0.5, null],
    ['Left', 4, 11, 1, 0x50], ['Down', 4, 13, 1, 0x51], ['Right', 4, 14, 1, 0x4f],
  ],
];

/**
 * What the keyboard came with, read from a real one. One text per layer, rows
 * separated by a slash and codes in hexadecimal.
 */
const L0 = '29,1e,1f,20,21,22,23,24,25,26,27,2d,2e,2a,0,a8/2b,14,1a,8,15,17,1c,18,c,12,13,2f,30,31,4c,0/39,4,16,7,9,a,b,d,e,f,33,34,28,0,4b,0/e1,1d,1b,6,19,5,11,10,36,37,38,e5,0,52,4e,0/';
const F_ROW = '29,3a,3b,3c,3d,3e,3f,40,41,42,43,44,45,2a,0,a8/';
const FN_TOP = '1,7e00,7e01,7e02,1,1,1,1,1,5228,7e05,4a,47,7821,49,0/';
const FN_TOP_F = '1,7e00,7e01,7e02,1,7e06,1,1,1,5228,7e05,4a,47,7821,49,0/';
const FN_LOW = '1,1,1,1,1,7013,1,1,7823,1,1,5228,0,7827,4d,0/';
const WIN_END = '7e58,700b,1,0,0,7c03,0,0,0,1,1,782a,0,7828,7829,0';
const MAC_END = '7e58,1,1,0,0,7c03,0,0,0,1,1,782a,0,7828,7829,0';
const REST = '1,1,1,1,1,1,5228,1,46,7e07,0,48,0/';
const rest = L0.slice(L0.indexOf('/') + 1);

const FACTORY_LAYERS = [
  `${L0}e0,e3,e2,0,0,2c,0,0,0,e6,5221,50,0,51,4f,0`,
  `35,3a,3b,3c,3d,3e,3f,40,41,42,43,44,45,1,0,1/${FN_TOP}1,0,5202,${REST}${FN_LOW}${WIN_END}`,
  `${L0}e0,e2,e3,0,0,2c,0,0,0,e7,5223,50,0,51,4f,0`,
  `35,3a,3b,3c,3d,3e,3f,40,41,42,43,44,45,1,0,1/${FN_TOP}1,5200,0,${REST}${FN_LOW}${MAC_END}`,
  `${F_ROW}${rest}e0,e3,e2,0,0,2c,0,0,0,e6,5225,50,0,51,4f,0`,
  `35,b3,b5,b1,b2,af,ad,ac,ae,ab,a8,aa,a9,1,0,1/${FN_TOP_F}1,0,5206,${REST}${FN_LOW}${WIN_END}`,
  `${F_ROW}${rest}e0,e2,e3,0,0,2c,0,0,0,e7,5227,50,0,51,4f,0`,
  `35,be,bd,3c,3d,7828,7827,ac,ae,ab,a8,aa,a9,1,0,1/${FN_TOP_F}1,5204,0,${REST}${FN_LOW}${MAC_END}`,
  '7c00,1,1,1,1,1,1,1,1,1,1,1,1,1,0,1/1,1,7e55,1,1,1,1,1,1,7e54,1,1,1,1,1,0/1,1,1,1,1,1,1,1,1,7e54,1,1,1,0,1,0/1,1,1,1,1,1,1,1,1,1,1,1,0,1,1,0/1,1,1,0,0,1,0,0,0,1,1,1,0,1,1,0',
];

const FACTORY_KEYMAP = FACTORY_LAYERS.join('/').split(/[/,]/).map((code) => parseInt(code, 16));

export default {
  id: 'rk-r65-wireless-us',
  name: 'R65',
  usb: { vendorId: 0x342d, productId: 0xe453, usagePage: 0xff60, usage: 0x61 },
  matrix: { rows: 5, cols: 16 },
  rows: ROWS.map((row) => row.map(([id, matrixRow, col, width, factory]) => ({
    id, row: matrixRow, col, width, factory,
  }))),
  knob: { key: 'Knob', index: 0 },
  /** The Fn key opens a different layer on each base layer, hence its codes. */
  sameAsFactory: { Fn: [0x5221, 0x5223, 0x5225, 0x5227] },
  layers: [
    'Windows', 'Windows + Fn', 'Mac', 'Mac + Fn',
    'Windows, F1-F12', 'Windows, F1-F12 + Fn', 'Mac, F1-F12', 'Mac, F1-F12 + Fn', 'Fn 2',
  ],
  /** Layers always in sight. The rest are under "More". */
  mainLayers: [0, 1, 2, 3],
  /**
   * Layers that are the same except for the number row, which sends F1-F12 on
   * one of them. Editing a key they share edits both.
   */
  twins: { 0: 4, 4: 0, 1: 5, 5: 1, 2: 6, 6: 2, 3: 7, 7: 3 },
  /** Contains the firmware update mode, so it is never edited. */
  lockedLayers: [8],
  factory: {
    layers: FACTORY_LAYERS.length,
    keymap: FACTORY_KEYMAP,
    knob: FACTORY_LAYERS.map(() => [0xaa, 0xa9]),
    lighting: { brightness: 255, effect: 6, speed: 153, hue: 0, saturation: 255 },
  },
  lighting: { channel: 3, ids: { brightness: 1, effect: 2, speed: 3, color: 4 } },
  /** Codes that only this keyboard understands: [short label, meaning]. */
  codes: {
    0x7e00: ['BT 1', 'Bluetooth 1'],
    0x7e01: ['BT 2', 'Bluetooth 2'],
    0x7e02: ['BT 3', 'Bluetooth 3'],
    0x7e03: ['BT 4', 'Bluetooth 4'],
    0x7e04: ['BT 5', 'Bluetooth 5'],
    0x7e05: ['2.4G', '2.4 GHz receiver'],
    0x7e06: ['USB', 'USB'],
    0x7e07: ['Batt', 'Battery level'],
    0x7e58: ['F row', 'Number row sends F1-F12'],
  },
};
