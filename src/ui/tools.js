import { effectAt } from '../effects.js';
import { describe, keyLabel } from '../keycodes.js';
import { compare, withoutTwins } from '../setup.js';
import { h, icon, ICONS } from './dom.js';
import { placeKeys } from './finder.js';
import { overlay } from './overlay.js';
import { brief, colorOf, effectName } from './panels.js';

/** Title of a panel, with the button that closes it. */
const heading = (t, title, onClose) => h('div', { class: 'sheet-title' }, h('h2', {}, title),
  h('button', { type: 'button', id: 'close', class: 'square', 'aria-label': t('close'), title: t('close'), onclick: onClose }, icon(ICONS.close)));

/* ---------- Compare ---------- */

/** Rows of [what, value on one side, value on the other], ready to show. */
function rows(t, one, other, keyboard) {
  const changes = withoutTwins(compare(one, other, keyboard), keyboard);
  const lighting = [one.lighting, other.lighting];
  const uses = (field) => lighting.some(({ effect }) => effectAt(effect).uses.includes(field));
  const percent = (value) => `${Math.round((value / 255) * 100)}%`;
  const list = [];
  const colored = changes.some(({ type, field }) => type === 'lighting' && ['hue', 'saturation'].includes(field));
  for (const { type, layer, key, turn, field, from, to, count } of changes) {
    if (type === 'key' || type === 'knob') {
      list.push([[
        placeKeys(t, { held: null, key: key ?? keyboard.knob.key, turn: turn ?? null }, keyboard),
        layer > 0 && h('small', {}, keyboard.layers[layer] ?? layer),
      ], brief(t, from, keyboard), brief(t, to, keyboard)]);
    } else if (type === 'paint') list.push([[t('paintChanged', { n: count })], '', '']);
    else if (field === 'effect') list.push([[t('effect')], effectName(t, from), effectName(t, to)]);
    else if (['speed', 'brightness'].includes(field) && uses(field)) list.push([[t(field === 'speed' && lighting.every(({ effect }) => effectAt(effect).spreads) ? 'colorRange' : field)], percent(from), percent(to)]);
  }
  if (colored && uses('color')) {
    list.push([[t('color')], ...lighting.map(({ hue, saturation }) => h('span', { class: 'swatch', style: { background: colorOf(hue, saturation) } }))]);
  }
  return list;
}

/**
 * Two setups side by side.
 *
 * @param {{ options: Array<[string, string]>, one: string, other: string, setupOf: (id: string) => object }} state
 */
export function comparePanel(t, {
  options, one, other, setupOf, keyboard,
}, { onChange, onClose }) {
  const chooser = (field, value) => h('select', { id: `compare-${field}`, 'aria-label': t('compareProfiles'), onchange: (e) => onChange(field, e.target.value) },
    options.map(([id, name]) => h('option', { value: id, selected: id === value }, name)));
  const list = rows(t, setupOf(one), setupOf(other), keyboard);
  return overlay({ className: 'sheet', label: t('compareProfiles'), onClose },
    heading(t, t('compareProfiles'), onClose),
    h('table', { class: 'compare' },
      h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, chooser('one', one)), h('th', { scope: 'col' }, chooser('other', other)))),
      h('tbody', {}, list.map(([what, a, b]) => h('tr', {}, h('th', { scope: 'row' }, ...what), h('td', {}, a), h('td', {}, b))))),
    list.length === 0 && h('p', { class: 'same' }, t('compareSame')));
}

/* ---------- Shortcut sheet ---------- */

/** Where a shortcut is, in words. */
const plainPlace = (t, { held, key, turn }, keyboard) => [
  held && `${held} + `, key === keyboard.knob?.key ? t('knob') : keyLabel(key, t.say), turn !== null && ` ${t(turn === 0 ? 'turnLeft' : 'turnRight')}`,
].filter(Boolean).join('');

/** The sheet as a picture, for the phone or for the wall. */
function drawSheet(t, { name, groups, keyboard }) {
  const [width, line, margin, scale] = [1000, 34, 48, 2];
  const heights = groups.map(({ places }) => 58 + Math.ceil(places.length / 2) * line);
  const canvas = h('canvas', { width: width * scale, height: (margin * 2 + 64 + heights.reduce((a, b) => a + b, 0)) * scale });
  const c = canvas.getContext('2d');
  const rightToLeft = document.documentElement.dir === 'rtl';
  const write = (text, x, y, font, color, end = false, most = undefined) => {
    Object.assign(c, { font: `${font} Inter, system-ui, sans-serif`, fillStyle: color, direction: rightToLeft ? 'rtl' : 'ltr', textAlign: end !== rightToLeft ? 'right' : 'left' });
    c.fillText(text, rightToLeft ? width - x : x, y, most);
  };
  c.scale(scale, scale);
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, width, canvas.height);
  write(name, margin, margin + 26, '700 30px', '#1f2a31', false, width - margin * 2);
  let y = margin + 64;
  groups.forEach(({ title, places }, i) => {
    write(title, margin, y + 28, '600 19px', '#2c6178');
    const half = Math.ceil(places.length / 2);
    const column = (width - margin * 2 - 40) / 2;
    places.forEach((place, n) => {
      const x = margin + (n < half ? 0 : column + 40);
      const at = y + 62 + (n % half) * line;
      write(plainPlace(t, place, keyboard), x, at, '600 16px', '#1f2a31', false, column * 0.42);
      write(brief(t, place.code, keyboard), x + column, at, '400 16px', '#4a5862', true, column * 0.55);
      c.fillStyle = '#ccd6dc';
      c.fillRect(rightToLeft ? width - x - column : x, at + 11, column, 1);
    });
    y += heights[i];
  });
  return canvas;
}

/**
 * Every shortcut with Fn and every changed key, to print or keep as a picture.
 *
 * @param {{ name: string, sheet: ReturnType<typeof import('../find.js').shortcuts> }} state
 */
export function sheetPanel(t, { name, sheet, keyboard }, { onClose, onImage }) {
  const groups = [
    { title: t('sheetChanged'), places: sheet.changed },
    { title: t('sheetWithFn'), places: sheet.held },
  ].filter(({ places }) => places.length > 0);
  return overlay({ className: 'sheet', label: t('sheet'), onClose },
    heading(t, name, onClose),
    groups.map(({ title, places }) => h('section', {}, h('h3', {}, title),
      h('ul', { class: 'shortcuts' }, places.map((place) => h('li', {}, placeKeys(t, place, keyboard), h('span', {}, brief(t, place.code, keyboard))))))),
    h('div', { class: 'row-actions end no-print' },
      h('button', { type: 'button', id: 'sheet-image', class: 'button', onclick: () => onImage(drawSheet(t, { name, groups, keyboard })) }, t('saveImage')),
      h('button', { type: 'button', id: 'sheet-print', class: 'button primary', onclick: () => print() }, t('print'))));
}

/** Ctrl, Shift, Alt and Win. They are only gone when both sides are. */
const SIDES = new Set([0xe0, 0xe1, 0xe2, 0xe3]);

/** Names of the keys that would be gone. */
export const lostText = (t, codes, keyboard) => t('lostKeys', { k: codes.map((code) => (SIDES.has(code) ? describe(code, keyboard).short : describe(code, keyboard, t.say).long)).join(', ') });
