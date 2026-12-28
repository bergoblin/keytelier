/**
 * Turns the numbers stored in the keyboard into words.
 *
 * `short` fits on a keycap. `long` explains it. Codes that a keyboard defines
 * for itself live in its own file and take priority.
 */
const TABLE = new Map();
/** Names for codes that go one after another. */
const add = (first, names) => names.forEach((name, index) => {
  const [short, long = short] = [name].flat();
  TABLE.set(first + index, { short, long });
});

add(0x04, [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']);
add(0x1e, [...'1234567890']);
add(0x28, ['Enter', 'Esc', ['Bksp', 'Backspace'], 'Tab', 'Space', '-', '=', '[', ']', '\\']);
add(0x33, [';', "'", '`', ',', '.', '/', ['Caps', 'Caps Lock']]);
add(0x3a, Array.from({ length: 12 }, (_, i) => `F${i + 1}`));
add(0x46, [
  ['PrtSc', 'Print Screen'], ['ScrLk', 'Scroll Lock'], 'Pause', ['Ins', 'Insert'], 'Home',
  ['PgUp', 'Page Up'], ['Del', 'Delete'], 'End', ['PgDn', 'Page Down'], 'Right', 'Left', 'Down', 'Up',
  ['NumLk', 'Num Lock'], 'Num /', 'Num *', 'Num -', 'Num +', ['Num Ent', 'Num Enter'],
  'Num 1', 'Num 2', 'Num 3', 'Num 4', 'Num 5', 'Num 6', 'Num 7', 'Num 8', 'Num 9', 'Num 0', 'Num .',
  ['< >', 'Extra key < >'], 'Menu',
]);
add(0x68, Array.from({ length: 12 }, (_, i) => `F${i + 13}`));
add(0xa5, [
  'Power', 'Sleep', 'Wake', 'Mute', ['Vol +', 'Volume up'], ['Vol -', 'Volume down'],
  ['Next', 'Next track'], ['Prev', 'Previous track'], ['Stop', 'Stop media'], ['Play', 'Play or pause'],
  ['Media', 'Media player'], 'Eject', 'Mail', ['Calc', 'Calculator'], ['Files', 'My computer'],
  ['Search', 'Web search'], ['Web', 'Web home'], ['Back', 'Web back'], ['Fwd', 'Web forward'],
  ['WStop', 'Web stop'], ['Refr', 'Web refresh'], ['Favs', 'Web favorites'],
  ['FFwd', 'Fast forward'], ['Rew', 'Rewind'],
  ['Scr +', 'Screen brightness up'], ['Scr -', 'Screen brightness down'],
]);
add(0xe0, [
  ['Ctrl', 'Left Ctrl'], ['Shift', 'Left Shift'], ['Alt', 'Left Alt'], ['Win', 'Left Win or Command'],
  ['Ctrl', 'Right Ctrl'], ['Shift', 'Right Shift'], ['Alt', 'Right Alt'], ['Win', 'Right Win or Command'],
]);
add(0x7009, [
  ['Win on', 'Win key on'], ['Win off', 'Win key off'], ['Win lk', 'Win key lock'],
]);
add(0x7011, [['NKRO on', 'N-key rollover on'], ['NKRO off', 'N-key rollover off'], ['NKRO', 'N-key rollover on or off']]);
add(0x7820, [
  ['Light', 'Lighting on or off'], ['Fx +', 'Next lighting effect'], ['Fx -', 'Previous lighting effect'],
  ['Hue +', 'Next light color'], ['Hue -', 'Previous light color'],
  ['Sat +', 'More color saturation'], ['Sat -', 'Less color saturation'],
  ['Lum +', 'Lighting brighter'], ['Lum -', 'Lighting dimmer'],
  ['Spd +', 'Lighting faster'], ['Spd -', 'Lighting slower'],
]);
add(0x7c00, [
  ['Boot', 'Firmware update mode'], ['Reboot', 'Restart the keyboard'],
  ['Debug', 'Debug mode'], ['Clear', 'Reset the keyboard (hold 3 s)'],
]);

const LAYER_ACTIONS = [
  [0x5200, 'Go', 'Go to layer {x}'],
  [0x5220, 'Fn', 'Layer while held: {x}'],
  [0x5240, 'Base', 'Base layer {x}'],
  [0x5260, 'Tgl', 'Turn on or off layer {x}'],
  [0x5280, 'Once', 'Next key on layer {x}'],
];

/** All the codes between two, both included. */
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

/**
 * Everything a key can be set to, in the order it is offered. `text` is a
 * translation key and `label` is a name that needs no translation.
 */
export const CHOICES = [
  { text: 'groupLetters', codes: range(0x04, 0x1d) },
  { text: 'groupSymbols', codes: [...range(0x1e, 0x27), ...range(0x2d, 0x31), ...range(0x33, 0x38), 0x64] },
  // F13-F24 exist in every system but have no key. They make good shortcuts.
  { label: 'F1-F12', codes: range(0x3a, 0x45), extra: { label: 'F13-F24', codes: range(0x68, 0x73) } },
  { text: 'groupNavigation', codes: [...range(0x28, 0x2c), 0x39, ...range(0x46, 0x52), 0x65] },
  { text: 'groupNumpad', codes: range(0x53, 0x63) },
  { label: 'Ctrl, Shift, Alt, Win', codes: range(0xe0, 0xe7) },
  { text: 'groupMedia', codes: [...range(0xa8, 0xaf), ...range(0xb1, 0xba), 0xbd, 0xbe] },
  { text: 'groupKeyboard', codes: [...range(0x7820, 0x782a), 0x700b, 0x7013] },
];

/** Bits that add Ctrl, Shift, Alt or Win to a key. */
export const MODIFIERS = [['Ctrl', 0x0100], ['Shift', 0x0200], ['Alt', 0x0400], ['Win', 0x0800]];

export const NOTHING = 0x0000;
export const TRANSPARENT = 0x0001;

/** Hexadecimal form, for codes without a name. */
export const hex = (code) => `0x${code.toString(16).toUpperCase().padStart(4, '0')}`;

/** The number pad has one rule for all its keys. */
function sayKey(name, say) {
  const [, pad] = /^Num (?!Lock)(.+)$/.exec(name) ?? [];
  return pad ? say('Num {x}').replace('{x}', say(pad)) : say(name);
}

const ARROWS = {
  Up: '\u2191', Down: '\u2193', Left: '\u2190', Right: '\u2192',
};

/** Name of a key of the keyboard: its legend, or what tells it apart when the legend is not enough. */
export const keyLabel = (id, say) => ARROWS[id] ?? (id === 'Space' || id.startsWith('Right ') ? say(id) : id);

/**
 * @param {number} code
 * @param {import('./keyboards/index.js').Keyboard} keyboard
 * @param {(name: string) => string} [say] Translates the names. `short` is like the legend of a keycap, so it is the same in every language.
 * @returns {{ kind: 'nothing'|'transparent'|'named'|'unknown', short: string, long: string }}
 */
export function describe(code, keyboard, say = (name) => name) {
  if (code === NOTHING) return { kind: 'nothing', short: '', long: '' };
  if (code === TRANSPARENT) return { kind: 'transparent', short: '', long: '' };
  const own = keyboard.codes[code];
  if (own) return { kind: 'named', short: own[0], long: say(own[1]) };
  const printed = keyboard.names?.[code];
  if (printed) return { kind: 'named', short: printed, long: printed };
  const known = TABLE.get(code);
  if (known) return { kind: 'named', short: known.short, long: sayKey(known.long, say) };
  if (code >= 0x0100 && code < 0x2000 && TABLE.has(code & 0xff)) {
    const sign = keyboard.names?.[code & 0xff];
    const base = sign ? { short: sign, long: sign } : TABLE.get(code & 0xff);
    const held = MODIFIERS.filter(([, bit]) => code & bit).map(([name]) => name);
    const names = code & 0x1000 ? held.map((name) => say(name === 'Win' ? 'Right Win or Command' : `Right ${name}`)) : held;
    return {
      kind: 'named',
      short: `${held.length === 1 ? held[0] : held.map((name) => name[0]).join('')}+${base.short}`,
      long: `${names.join(' + ')} + ${sayKey(base.long, say)}`,
    };
  }
  const action = LAYER_ACTIONS.find(([first]) => code >= first && code < first + 0x20);
  if (action) {
    const layer = code - action[0];
    return { kind: 'named', short: `${action[1]} ${layer}`, long: say(action[2]).replace('{x}', keyboard.layers[layer] ?? layer) };
  }
  return { kind: 'unknown', short: '?', long: hex(code) };
}

/** Does this key do what its printed legend says? */
export function matchesLegend(code, key, keyboard) {
  return code === key.factory || Boolean(keyboard.sameAsFactory[key.id]?.includes(code));
}
