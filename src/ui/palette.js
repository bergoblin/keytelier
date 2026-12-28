import { CHOICES, MODIFIERS, describe } from '../keycodes.js';
import { isOrdinary } from '../setup.js';
import { h, icon, ICONS } from './dom.js';

/** Rows of letters as they are on the keyboard, which is where people look. */
const LETTERS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
  .map((row) => [...row].map((letter) => letter.charCodeAt(0) - 65 + 0x04));

/** Number pad: code and place, as [column, row, columns wide, rows tall]. */
const NUMPAD = [
  [0x53, 1, 1], [0x54, 2, 1], [0x55, 3, 1], [0x56, 4, 1],
  [0x5f, 1, 2], [0x60, 2, 2], [0x61, 3, 2], [0x57, 4, 2, 1, 2],
  [0x5c, 1, 3], [0x5d, 2, 3], [0x5e, 3, 3],
  [0x59, 1, 4], [0x5a, 2, 4], [0x5b, 3, 4], [0x58, 4, 4, 1, 2],
  [0x62, 1, 5, 2], [0x63, 3, 5],
];

/** Groups whose names are explained in full instead of as a keycap. */
const WORDY = new Set(['groupMedia', 'groupKeyboard', 'groupNavigation']);

/** Can Ctrl, Shift, Alt or Win be added to this code? */
const acceptsModifiers = (code) => code > 1 && code < 0x2000 && (code & 0xff) < 0xa5;

/** Group that is open when nothing was chosen yet. */
export const FIRST_GROUP = 0;
export const MEDIA_GROUP = CHOICES.findIndex(({ text }) => text === 'groupMedia');

/**
 * Everything a key can do, laid out as keys to click. The group stays open
 * when another key is chosen, so several keys can be set in a row.
 *
 * @param {{ code: number, restore: string|null, keyboard: object, group: number, now: string, off: string }} state
 *   `code` is -1 for several keys that do different things. `restore` says what
 *   the factory code does, or is null when it is already there.
 * @param {{ onPick: (code: number|null) => void, onGroup: (index: number) => void }} events
 *   `null` means the factory code.
 */
export function palette(t, {
  code, restore, keyboard, group, now, off,
}, { onPick, onGroup }) {
  const combined = acceptsModifiers(code);
  const base = combined ? code & 0xff : code;
  const held = combined ? code & 0x1f00 : 0;
  const { text, codes: every, extra } = CHOICES[group];
  const codes = every.filter((c) => keyboard.accepts?.(c) ?? true);
  const wordy = WORDY.has(text) || codes[0] === 0xe0;

  const option = (value, style = null) => {
    const { short, long } = describe(value, keyboard, t.say);
    return h('button', {
      type: 'button', id: `pick-${value}`, class: 'pick', style: style ?? {}, title: long, 'aria-label': long,
      'aria-pressed': String(value === base),
      // Keep Ctrl and the others while trying different keys.
      onclick: () => onPick(acceptsModifiers(value) && value < 0xa5 ? value | held : value),
    }, wordy ? long : short);
  };

  let keys;
  if (text === 'groupLetters') {
    keys = h('div', { class: 'picks letters', dir: 'ltr' }, LETTERS.map((row) => h('div', {}, row.map((c) => option(c)))));
  } else if (text === 'groupNumpad') {
    keys = h('div', { class: 'picks numpad', dir: 'ltr' }, NUMPAD.map(([value, column, row, wide = 1, tall = 1]) => option(value, {
      'grid-column': `${column} / span ${wide}`, 'grid-row': `${row} / span ${tall}`,
    })));
  } else {
    const all = text === 'groupKeyboard' ? [...codes, ...Object.keys(keyboard.codes).map(Number)] : codes;
    keys = h('div', { class: `picks ${wordy ? 'wordy' : ''}`, dir: 'ltr' }, all.map((c) => option(c)));
  }

  const extraKeys = extra && h('details', { class: 'extra', open: extra.codes.includes(base) },
    h('summary', {}, extra.label), h('div', { class: 'picks', dir: 'ltr' }, extra.codes.map((c) => option(c))));

  return h('div', { class: 'palette' },
    h('div', { class: 'now' },
      h('p', { class: 'strong', 'aria-live': 'polite' }, now),
      restore !== null && h('button', {
        type: 'button', id: 'pick-default', class: 'button small', onclick: () => onPick(null),
      }, icon(ICONS.undo, { size: 16 }), t('restoreKey', { x: restore }))),
    h('div', { class: 'tabs', role: 'group', 'aria-label': t('action') }, CHOICES.map((choice, index) => h('button', {
      type: 'button', id: `group-${index}`, class: 'tab', 'aria-pressed': String(index === group),
      onclick: () => onGroup(index),
    }, choice.text ? t(choice.text) : choice.label))),
    keys,
    extraKeys,
    combined && base < 0xa5 && isOrdinary(code, keyboard) && h('div', { class: 'with', role: 'group', 'aria-label': t('combine') },
      h('span', { class: 'label' }, t('combine')),
      h('div', { class: 'chips', dir: 'ltr' }, MODIFIERS.map(([name, bit]) => h('button', {
        type: 'button', id: `mod-${name}`, class: 'chip', 'aria-pressed': String((code & bit) !== 0),
        onclick: () => {
          const next = code ^ bit;
          // The right-hand bit means nothing without a modifier.
          onPick(next & 0x0f00 ? next : next & 0xff);
        },
      }, name)))),
    code !== 0 && h('button', {
      type: 'button', id: 'pick-nothing', class: 'turn-off', onclick: () => onPick(0),
    }, icon(ICONS.off, { size: 17 }), off));
}
