import {
  EFFECTS, LEAST_SATURATION, S98_MANY, effectAt, hexOf, hsv, plainEffect, toHueSaturation,
} from '../effects.js';
import { describe, keyLabel } from '../keycodes.js';
import { keysOf } from '../keyboards/index.js';
import {
  PAINT_EFFECT, ZONES_EFFECT, codeAt, isLocked, paintEffect,
} from '../setup.js';
import { h, icon, ICONS } from './dom.js';
import { palette } from './palette.js';
import { picker } from './picker.js';

/** A panel with its icon and its title. */
const card = (picture, title, ...content) => h('section', { class: 'card' },
  h('h2', {}, icon(picture, { size: 22 }), title), ...content);

/* ---------- Keys ---------- */

/** One sentence about what a code does. */
function sentence(t, code, keyboard) {
  const { kind, long } = describe(code, keyboard, t.say);
  if (kind === 'nothing') return t('nothing');
  if (kind === 'transparent') return t('below');
  if (kind === 'unknown') return t('keyFunction', { x: long });
  return t('sends', { x: long });
}

/** A few words about a code, for lists. */
export function brief(t, code, keyboard) {
  const { kind, long } = describe(code, keyboard, t.say);
  if (kind === 'nothing') return t('actionNothing');
  return kind === 'transparent' ? t('below') : long;
}

const KNOB_PARTS = ['turnLeft', 'turnRight', 'press'];

/**
 * What the chosen key or the knob does, and how to change it.
 *
 * @param {{ part: number, group: number }} state `part` is the movement of the
 *   knob being edited: 0 left, 1 right, 2 press.
 */
export function keyPanel(t, {
  keyboard, setup, layer, selected, part, group, layers,
}, { onKey, onKnob, onPart, onGroup }) {
  const key = keysOf(keyboard).find((k) => k.id === selected);
  const pressed = codeAt(setup, keyboard, layer, key);
  const isKnob = selected === keyboard.knob?.key;
  const title = isKnob ? t('knob') : `${t('key')} ${keyLabel(key.id, t.say)}`;
  const codes = isKnob ? [...setup.knob[layer], pressed] : [pressed];

  if (isLocked(keyboard, layer, key)) {
    return card(ICONS.key, title, layers,
      isKnob
        ? h('dl', { class: 'facts' }, KNOB_PARTS.flatMap((name, i) => [h('dt', {}, t(name)), h('dd', {}, brief(t, codes[i], keyboard))]))
        : h('p', { class: 'strong' }, sentence(t, pressed, keyboard)),
      h('p', {}, t('locked')));
  }

  const turning = isKnob && part < 2;
  const code = isKnob ? codes[part] : pressed;
  const factory = turning ? keyboard.factory.knob[layer][part] : codeAt(keyboard.factory, keyboard, layer, key);
  return card(ICONS.key, title, layers,
    isKnob && h('div', { class: 'segments', role: 'group', 'aria-label': t('knob') }, KNOB_PARTS.map((name, i) => h('button', {
      type: 'button', id: `part-${i}`, class: 'segment', 'aria-pressed': String(i === part), onclick: () => onPart(i),
    }, t(name)))),
    palette(t, {
      code,
      restore: code === factory ? null : describe(factory, keyboard, t.say).long || '-',
      keyboard,
      group,
      now: sentence(t, code, keyboard),
      off: t(turning ? 'disableKnob' : 'disableKey'),
    }, {
      onPick: (value) => (turning ? onKnob(part, value) : onKey(value)), onGroup,
    }));
}

/** The same for several keys at once. */
export function groupPanel(t, {
  keyboard, setup, layer, ids, group, layers,
}, { onKeys, onGroup, onClear }) {
  const keys = keysOf(keyboard).filter(({ id }) => ids.has(id));
  if (keys.length === 0) return card(ICONS.key, t('keysSelected', { n: 0 }), h('p', {}, t('severalHint')));
  const free = keys.filter((key) => !isLocked(keyboard, layer, key));
  const codes = free.map((key) => codeAt(setup, keyboard, layer, key));
  const same = codes.every((code) => code === codes[0]);
  const changed = free.some((key, i) => codes[i] !== codeAt(keyboard.factory, keyboard, layer, key));
  return card(ICONS.key, t('keysSelected', { n: keys.length }), layers,
    h('div', { class: 'now' },
      h('p', { class: 'tip', dir: 'ltr' }, keys.map(({ id }) => keyLabel(id, t.say)).join('  ')),
      h('button', { type: 'button', id: 'clear-selection', class: 'button small', onclick: onClear }, t('clearSelection'))),
    free.length < keys.length && h('p', {}, t(free.length ? 'lockedSome' : 'locked')),
    free.length > 0 && palette(t, {
      code: same ? codes[0] : -1,
      restore: changed ? t('factory') : null,
      keyboard,
      group,
      now: same ? sentence(t, codes[0], keyboard) : t('mixedKeys'),
      off: t('disableKeys'),
    }, { onPick: onKeys, onGroup }));
}

/* ---------- Lighting ---------- */

/** Name of an effect for the list. */
export const effectName = (t, number) => {
  const effect = effectAt(number);
  const name = effect.text ? t(effect.text) : effect.name;
  return effect.many ? `${name} (${t('manyColors')})` : name;
};

/** Hues offered at a glance. The last one is white. */
const SWATCHES = [[0, 255], [21, 255], [43, 255], [85, 255], [128, 255], [170, 255], [201, 255], [0, 0]];
/** A color for the page, from its hue and saturation. */
export const colorOf = (hue, saturation) => `rgb(${hsv(hue / 255, saturation / 255, 1).join(' ')})`;
/** The same as text such as "#ff8800". */
const toHex = (hue, saturation) => hexOf(hsv(hue / 255, saturation / 255, 1));

/** Colors as numbers, such as 0xff8800. */
const SWATCH_COLORS = [...SWATCHES.map(([hue, saturation]) => Number.parseInt(toHex(hue, saturation).slice(1), 16)), 0];
/** Text of a color such as 0xff8800. */
const hexColor = (color) => `#${color.toString(16).padStart(6, '0')}`;

/**
 * @param {{ canPaint: boolean, colors: number[] }} state `canPaint` is true with
 *   the project's firmware, which also has two real zones. `colors` are the ones
 *   of the chosen keys, and `onKnob` says that the knob is chosen. `unknown` is
 *   true when nobody can tell the colors that the keys have now.
 * @param {(values: object, final: boolean) => void} onChange `final` is false
 *   while a slider is still moving.
 */
export function lightingPanel(t, {
  keyboard, lighting, canPaint, colors: keyColors, onKnob, unknown = false,
}, {
  onChange, onColor, onSelect, onZone,
}) {
  const effect = effectAt(lighting.effect);
  const { needsHue, spreads } = effect;
  /** The same effect with one color, when this one has many at once. */
  const plain = plainEffect(lighting.effect);
  const uses = effect.many ? effectAt(plain).uses : effect.uses;
  const PAINT = paintEffect(keyboard);
  const zones = lighting.effect === ZONES_EFFECT && canPaint;
  const has = (name) => uses.includes(name) && !(lighting.effect === ZONES_EFFECT && name === 'speed');

  const steps = (name) => keyboard.lights?.steps[name] ?? 255;

  const slider = (name, least, text = name) => h('div', { class: 'field row' },
    h('label', { for: `light-${name}`, class: 'label' }, t(text)),
    h('input', {
      id: `light-${name}`, type: 'range', min: least, max: steps(name), value: Math.round((lighting[name] / 255) * steps(name)),
      oninput: (e) => onChange({ [name]: Math.round((Number(e.target.value) / steps(name)) * 255) }, false),
      onchange: (e) => onChange({ [name]: Math.round((Number(e.target.value) / steps(name)) * 255) }, true),
    }));

  // White is left out where it would erase the effect, and pale colors are not taken that far.
  const vivid = (hue, saturation) => [hue, needsHue ? Math.max(LEAST_SATURATION, saturation) : saturation];
  const colors = (id, text, hue, saturation, change, more = null) => h('div', { class: 'field', role: 'group', 'aria-label': t(text) },
    h('span', { class: 'label' }, t(text)),
    h('div', { class: 'colors' },
      SWATCHES.filter(([, amount]) => amount > 0 || !needsHue).map(([swatchHue, swatchSaturation], index) => h('button', {
        type: 'button', id: `${id}-${index}`, class: 'color', 'aria-label': toHex(swatchHue, swatchSaturation),
        'aria-pressed': String(!effect.many && saturation === swatchSaturation && (hue === swatchHue || saturation === 0)),
        style: { '--color': colorOf(swatchHue, swatchSaturation) },
        onclick: () => change(swatchHue, swatchSaturation, true),
      })),
      more,
      h('label', { class: 'color other', title: t('otherColor') }, h('input', {
        type: 'color', id: `${id}-other`, 'aria-label': t('otherColor'), value: toHex(hue, saturation),
        oninput: (e) => change(...vivid(...toHueSaturation(e.target.value)), false),
        onchange: (e) => change(...vivid(...toHueSaturation(e.target.value)), true),
      }))));

  const wrap = (n) => ((n % 256) + 256) % 256;
  const second = wrap(lighting.hue + lighting.speed);
  return card(ICONS.bulb, t('lighting'),
    h('div', { class: 'field row' },
      h('label', { for: 'light-effect', class: 'label' }, t('effect')),
      picker({
        id: 'light-effect',
        label: t('effect'),
        search: t('searchEffects'),
        none: t('noResults'),
        value: plain,
        options: keyboard.lights ? keyboard.lights.choices.map((number) => ({ value: number, text: effectName(t, number) })) : EFFECTS.map((one, number) => ({ one, number }))
          .filter(({ number }) => ![PAINT_EFFECT, ZONES_EFFECT].includes(number) || canPaint || number === lighting.effect)
          // There is a second "off" near the end. Show it only if it is in use.
          .filter(({ one, number }) => number === 0 || one.text !== 'effectOff' || number === lighting.effect)
          .map(({ number }) => ({ value: number, text: effectName(t, number) })),
      }, {
        onPick: (number) => onChange({ effect: number }, true),
        onPreview: (number) => onChange({ effect: number }, false),
      })),
    keyboard.lights && effect.reacts && h('p', { class: 'tip', id: 'reacts' }, t('reactsHint')),
    effect.fades && h('p', { class: 'tip', id: 'fades' }, t('fadesHint')),
    keyColors.length > 1 && canPaint && lighting.effect !== PAINT && h('button', {
      type: 'button', id: 'color-selected', class: 'button', onclick: () => onChange({ effect: PAINT }, true),
    }, icon(ICONS.brush, { size: 18 }), t('effectPaint')),
    lighting.effect === PAINT && [
      unknown && h('p', { class: 'tip', id: 'unknown-colors' }, t('unknownColors')),
      h('p', { class: 'tip' }, t(onKnob ? 'colorNoLight' : 'colorHint')),
      h('div', { class: 'field', role: 'group', 'aria-label': t('selectGroup') },
        h('span', { class: 'label' }, t('selectGroup')),
        h('div', { class: 'chips' }, [['all', 'paintAll'], ['letters', 'zoneLetters'], ['others', 'zoneOthers']].map(([id, text]) => h('button', {
          type: 'button', id: `fill-${id}`, class: 'chip', onclick: () => onSelect(id),
        }, t(text))))),
      keyColors.length > 0 && h('div', { class: 'field', role: 'group', 'aria-label': t('color') },
        h('span', { class: 'label' }, t('color')),
        h('div', { class: 'colors' },
          SWATCH_COLORS.map((color, index) => h('button', {
            type: 'button', id: `brush-${index}`, class: 'color', 'aria-label': color === 0 ? t('effectOff') : hexColor(color),
            title: color === 0 ? t('effectOff') : null, 'aria-pressed': String(keyColors.every((c) => c === color)),
            style: { '--color': hexColor(color) }, onclick: () => onColor(color, true),
          })),
          h('label', { class: 'color other', title: t('otherColor') }, h('input', {
            type: 'color', id: 'brush-other', 'aria-label': t('otherColor'), value: hexColor(keyColors[0]),
            oninput: (e) => onColor(Number.parseInt(e.target.value.slice(1), 16), false),
            onchange: (e) => onColor(Number.parseInt(e.target.value.slice(1), 16), true),
          })))),
    ],
    has('color') && !zones && colors('color', 'color', lighting.hue, lighting.saturation,
      (hue, saturation, final) => onChange({ hue, saturation, ...(effect.many ? { effect: plain } : {}) }, final),
      keyboard.lights && h('button', {
        type: 'button', id: 'color-many', class: 'color many', 'aria-label': t('manyColors'), title: t('manyColors'),
        'aria-pressed': String(effect.many === true), onclick: () => onChange({ effect: plain + S98_MANY }, true),
      })),
    zones && [
      colors('letters', 'zoneLetters', lighting.hue, lighting.saturation, (...color) => onZone('letters', ...color)),
      colors('others', 'zoneOthers', second, lighting.saturation, (...color) => onZone('others', ...color)),
    ],
    has('speed') && slider('speed', 0, spreads ? 'colorRange' : 'speed'),
    has('brightness') && slider('brightness', 0));
}

/* ---------- Key test ---------- */

/** Progress of the test, and what is left to press. */
export function testPanel(t, {
  total, missing, bouncing, fn, seesFn, hint = 'testHint',
}, { onRestart, onFinish }) {
  const nameOf = (id) => (['turnLeft', 'turnRight'].includes(id) ? `${t('knob')}: ${t(id)}` : keyLabel(id, t.say));
  const done = total - missing.length;
  return card(ICONS.keyboard, t('testTitle'),
    h('p', { class: 'strong', id: 'test-count', 'aria-live': 'polite' }, missing.length === 0 ? t('testAll') : t('testCount', { n: done, total })),
    h('progress', { max: total, value: done, 'aria-label': t('testTitle') }),
    missing.length > 0 && h('p', {}, t(hint)),
    missing.includes(fn) && !seesFn && h('p', { class: 'tip' }, t('testFn')),
    missing.length > 0 && missing.length <= 20 && h('div', { class: 'field' },
      h('span', { class: 'label' }, t('testMissing')),
      h('p', { id: 'test-missing', class: 'left', dir: 'ltr' }, missing.map((id) => h('kbd', {}, nameOf(id))))),
    bouncing.length > 0 && h('p', { class: 'warn', id: 'test-double' }, t('testDouble', { k: bouncing.map((id) => keyLabel(id, t.say)).join(', ') })),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', id: 'test-restart', class: 'button', onclick: onRestart }, t('testRestart')),
      h('button', { type: 'button', id: 'test-finish', class: 'button primary', onclick: onFinish }, t('testFinish'))));
}

/* ---------- Differences ---------- */

/** Turn one difference into a line of text. */
export function changeText(t, change, keyboard) {
  const { type, layer, key, turn, field, from, to } = change;
  if (type === 'paint') return t('paintChanged', { n: change.count });
  if (type === 'lighting') {
    const show = field === 'effect' ? (n) => effectName(t, n) : (n) => String(n);
    const label = { hue: `${t('color')} (H)`, saturation: `${t('color')} (S)` }[field] ?? t(field);
    return t('changeLine', { k: label, a: show(from), b: show(to) });
  }
  const where = type === 'knob' ? t(turn === 0 ? 'turnLeft' : 'turnRight') : keyLabel(key, t.say);
  return t('changeLine', {
    k: `${where} (${keyboard.layers[layer] ?? layer})`,
    a: brief(t, from, keyboard),
    b: brief(t, to, keyboard),
  });
}

/* ---------- Fixed entries ---------- */


/** What the keyboard has now, and the button that keeps it. */
export const nowPanel = (t, onBackup, canBackUp = true) => card(ICONS.plug, t('keyboardNow'),
  h('p', {}, t(canBackUp ? 'keyboardNowText' : 'unknownBackup')),
  canBackUp && h('div', { class: 'row-actions' }, h('button', {
    type: 'button', id: 'backup', class: 'button primary', onclick: onBackup,
  }, icon(ICONS.backup, { size: 18 }), t('createBackup'))));
