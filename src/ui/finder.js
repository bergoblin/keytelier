import { describe, keyLabel } from '../keycodes.js';
import { h, icon, ICONS } from './dom.js';

const TURNS = ['turnLeft', 'turnRight'];

/** The keys to press, drawn as small keys. */
export const placeKeys = (t, { held, key, turn }, keyboard) => h('span', { class: 'combo', dir: 'ltr' },
  held && [h('kbd', {}, held), ' + '],
  h('kbd', {}, key === keyboard.knob?.key ? t('knob') : keyLabel(key, t.say)),
  turn !== null && h('span', { class: 'turn', dir: 'auto' }, ` ${t(TURNS[turn])}`));

/**
 * Search field that says where a key is and lights it up on the drawing. Only
 * the answer changes while typing, so the field is never rebuilt.
 *
 * @param {{ query: string, look: (query: string) => { places: Array<object>, missing: number|null } }} state
 * @param {{ onQuery: (query: string, places: Array<object>) => void, onGo: (place: object) => void }} events
 */
export function finder(t, { query, look, keyboard }, { onQuery, onGo }) {
  const answer = h('div', { class: 'answer', id: 'find-answer', 'aria-live': 'polite' });
  const update = (text) => {
    const { places, missing } = look(text);
    const nameOf = (code) => describe(code, keyboard, t.say).long;
    answer.replaceChildren(...(places.length
      ? places.map((place, i) => h('button', { type: 'button', id: `found-${i}`, class: 'place', onclick: () => onGo(place) },
        h('span', {}, nameOf(place.code)), placeKeys(t, place, keyboard)))
      : [text.trim() && h('p', {}, missing === null ? t('noResults') : t('findMissing', { k: nameOf(missing) }))].filter(Boolean)));
    onQuery(text, places);
  };
  const field = h('input', {
    type: 'search', id: 'find', class: 'input', value: query, placeholder: t('findKey'), 'aria-label': t('findKey'), autocomplete: 'off', spellcheck: 'false',
    oninput: () => update(field.value),
    onkeydown: (event) => { if (event.key === 'Escape') { field.value = ''; update(''); } },
  });
  update(query);
  return h('div', { class: 'finder' }, h('div', { class: 'find-field' }, icon(ICONS.search, { size: 18 }), field), answer);
}
