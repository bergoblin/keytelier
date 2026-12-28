import { fold } from '../find.js';
import { h, icon, ICONS } from './dom.js';

/**
 * A long list to choose from, with a search field. It works with the pointer
 * and with the keyboard: arrows, Enter and Escape.
 *
 * @param {object} state
 * @param {string} state.id
 * @param {string} state.label
 * @param {string} state.search Text of the empty search field.
 * @param {string} state.none Text for a search without results.
 * @param {number} state.value
 * @param {Array<{ value: number, text: string }>} state.options
 * @param {object} events
 * @param {(value: number) => void} events.onPick
 * @param {(value: number) => void} events.onPreview The option under the pointer,
 *   and the value in use when the list closes without a choice.
 */
export function picker({
  id, label, search, none, value, options,
}, { onPick, onPreview }) {
  const current = options.find((option) => option.value === value);
  let active = null;

  const rows = options.map((option) => h('li', {
    id: `${id}-${option.value}`, class: 'option', role: 'option', 'aria-selected': String(option.value === value),
    onpointermove: () => mark(option.value, false),
    onclick: () => choose(option.value),
  }, h('span', {}, option.text), option.value === value && icon(ICONS.check, { size: 17, stroke: 2.4 })));
  const visible = () => rows.filter((row) => !row.hidden);
  const rowOf = (wanted) => rows[options.findIndex((option) => option.value === wanted)];

  /** Point at an option, and show it on the keyboard. */
  function mark(wanted, scroll = true) {
    if (wanted === active) return;
    rowOf(active)?.classList.remove('marked');
    active = wanted;
    const row = rowOf(active);
    field.setAttribute('aria-activedescendant', row?.id ?? '');
    if (!row) return;
    row.classList.add('marked');
    if (scroll) row.scrollIntoView({ block: 'nearest' });
    onPreview(active);
  }

  /** Leave only the options that match the search. */
  function filter() {
    const wanted = fold(field.value.trim());
    rows.forEach((row, i) => { row.hidden = !fold(options[i].text).includes(wanted); });
    const left = visible();
    empty.hidden = left.length > 0;
    if (!left.includes(rowOf(active))) mark(left.length ? options[rows.indexOf(left[0])].value : null);
  }

  /** Go up or down, around the ends. */
  function move(step) {
    const left = visible();
    if (left.length === 0) return;
    const at = (left.indexOf(rowOf(active)) + step + left.length) % left.length;
    mark(options[rows.indexOf(left[at])].value);
  }

  /** Take an option. */
  function choose(wanted) {
    close();
    if (wanted !== value) onPick(wanted);
  }

  /** Show the list. */
  function open() {
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    field.value = '';
    filter();
    field.focus();
    mark(value);
    addEventListener('pointerdown', closeOutside);
  }

  /** Hide it, and leave the keyboard as it was if nothing was chosen. */
  function close() {
    if (panel.hidden) return;
    removeEventListener('pointerdown', closeOutside);
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (active !== value) onPreview(value);
    mark(null);
    if (button.isConnected) button.focus({ preventScroll: true });
  }

  /** Also true once the page was rebuilt without this list. */
  const closeOutside = (event) => { if (!box.contains(event.target)) close(); };

  const button = h('button', {
    type: 'button', id, class: 'picker-button', value, 'aria-label': `${label}: ${current?.text ?? ''}`,
    'aria-haspopup': 'listbox', 'aria-expanded': 'false', onclick: () => (panel.hidden ? open() : close()),
  }, h('span', {}, current?.text ?? ''), icon(ICONS.down, { size: 18 }));
  const field = h('input', {
    type: 'search', id: `${id}-search`, class: 'input', placeholder: search, autocomplete: 'off', spellcheck: 'false',
    role: 'combobox', 'aria-label': search, 'aria-expanded': 'true', 'aria-controls': `${id}-list`,
    oninput: filter,
    onkeydown: (event) => {
      if (event.isComposing) return;
      const action = {
        ArrowDown: () => move(1), ArrowUp: () => move(-1), Escape: close, Tab: close,
        Enter: () => active !== null && choose(active),
      }[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    },
  });
  const empty = h('p', { class: 'tip', hidden: true }, none);
  const panel = h('div', { class: 'picker-panel', hidden: true }, field, empty,
    h('ul', { id: `${id}-list`, role: 'listbox', 'aria-label': label }, rows));
  const box = h('div', { class: 'picker' }, button, panel);
  return box;
}
