import { SECONDS_PER_FRAME } from '../picture.js';
import { h, icon, ICONS } from './dom.js';

/**
 * Card of the screen of the keyboard.
 *
 * @param {{ busy: boolean, keep: boolean, last: string|null, confirmed: boolean }} state
 * @param {HTMLElement} picture See `pictureField`.
 */
export const clockPanel = (t, {
  busy, keep, last, confirmed,
}, { onSet, onKeep }, picture) => h('section', { class: 'card clock' },
  h('h2', {}, icon(ICONS.screen), t('screen')),
  h('div', { class: 'now' },
    h('div', {}, h('div', { class: 'clock-time', id: 'clock-time' }), h('p', {}, t('computerTime'))),
    h('button', { type: 'button', id: 'set-time', class: 'button', disabled: busy, onclick: onSet }, icon(ICONS.clock, { size: 18 }), t('setTime'))),
  h('label', { class: 'keep' },
    h('span', {}, h('strong', {}, t('keepTime')), h('small', {}, t('keepTimeText'))),
    h('input', {
      type: 'checkbox', id: 'keep-time', role: 'switch', class: 'switch', checked: keep, onchange: (e) => onKeep(e.target.checked),
    })),
  h('p', { class: `clock-state${confirmed ? ' good' : ''}`, id: 'clock-state', role: 'status' },
    last && confirmed && icon(ICONS.check, { size: 18 }), last && h('span', {}, t(confirmed ? 'timeConfirmed' : 'timeSent', { d: last }))),
  picture);

/**
 * The image of the screen: choose it, look at it and send it.
 *
 * @param {{ picture: object|null, busy: boolean, progress: number|null }} state
 *   `progress` goes from 0 to 1 while it is being sent.
 */
export function pictureField(t, { picture, busy, progress }, { onChoose, onSend, onStop }) {
  const seconds = (picture?.frames.length ?? 0) * SECONDS_PER_FRAME;
  const time = seconds < 90 ? t('seconds', { n: seconds }) : t('minutes', { n: Math.round(seconds / 60) });
  return h('div', { class: 'picture' },
    h('strong', {}, t('screenImage')),
    h('p', { class: 'tip' }, t('screenImageText')),
    picture?.preview,
    progress !== null && h('p', { id: 'picture-progress', role: 'status' }, t('sendingImage', { n: Math.round(progress * 100) })),
    h('div', { class: 'row-actions' }, progress !== null
      ? h('button', { type: 'button', id: 'picture-stop', class: 'button', onclick: onStop }, t('cancel'))
      : [
        h('button', { type: 'button', id: 'picture-choose', class: 'button', disabled: busy, onclick: onChoose }, t('chooseImage')),
        picture && h('button', { type: 'button', id: 'picture-send', class: 'button primary', disabled: busy, onclick: onSend }, t('sendImage', { d: time })),
      ]));
}

/** Half minutes to choose from. 0 is never. */
const SLEEP = [2, 6, 10, 20, 40, 60, 120, 0];
/** The two values the keyboard is made for. */
const FILTERS = [[1, 'filterLow'], [4, 'filterNormal']];

/**
 * Settings that belong to the keyboard and not to a profile.
 *
 * @param {{ facts: string, busy: boolean, options: object, changed: boolean }} state
 *   `changed` says that there is something to save.
 */
export function optionsPanel(t, {
  facts, busy, options, changed, slowPort,
}, { onChange, onSave }) {
  const list = (field, label, choices) => {
    const known = choices.some(([value]) => value === options[field]);
    return h('label', { class: 'setting' }, t(label), h('select', { id: `option-${field}`, disabled: busy, onchange: (e) => onChange({ [field]: Number(e.target.value) }) },
      (known ? choices : [...choices, [options[field], String(options[field])]]).map(([value, text]) => h('option', { value, selected: value === options[field] }, text))));
  };
  const minutes = (halves) => (halves === 0 ? t('never') : t('minutes', { n: halves / 2 }));
  const times = SLEEP.includes(options.sleep) ? SLEEP : [options.sleep, ...SLEEP];
  return h('section', { class: 'card options' },
    h('h2', {}, icon(ICONS.keyboard), facts),
    slowPort && h('p', { class: 'tip', id: 'slow-port' }, t('slowPort')),
    list('sleep', 'sleepAfter', times.map((value) => [value, minutes(value)])),
    list('filter', 'bounceFilter', FILTERS.map(([value, text]) => [value, t(text)])),
    changed && h('div', { class: 'row-actions' }, h('button', {
      type: 'button', id: 'save-options', class: 'button primary', disabled: busy, onclick: onSave,
    }, t('saveToKeyboard'))));
}
