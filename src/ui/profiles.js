import { LONGEST_NAME } from '../profiles.js';
import { openMenu } from './overlay.js';
import { changeText } from './panels.js';
import { fold } from '../find.js';
import { h, icon, ICONS } from './dom.js';

/** What is on the keyboard, always first in the list. It can be changed without a profile. */
export const NOW = 'now';
/** How it came. It is not in the list: Reset brings it back, and profiles can be compared with it. */
export const FACTORY = 'factory';

/** Hide the profiles that do not match, without rebuilding the list. */
function filterList(list, query) {
  const wanted = fold(query.trim());
  let shown = 0;
  list.querySelectorAll('.profile').forEach((row) => {
    row.hidden = !fold(row.querySelector('.text')?.textContent ?? '').includes(wanted);
    shown += Number(!row.hidden);
  });
  list.querySelectorAll('.group').forEach((group) => {
    group.hidden = !group.querySelector('.profile:not([hidden])');
  });
  list.querySelector('.no-match').hidden = shown > 0;
}

/**
 * Side list with the keyboard itself and every profile. Names are edited and
 * profiles deleted right in their row.
 *
 * @param {{ profiles: import('../profiles.js').Profile[], chosen: string, onKeyboard: string|null, query: string, renaming: string|null, deleting: string|null, fresh: string|null, changed: boolean }} state
 *   `fresh` is a new profile that was not saved yet. `changed` is whether the
 *   keyboard itself has changes that were not applied.
 */
export function sidebar(t, {
  profiles, chosen, onKeyboard, query, renaming, deleting, fresh, changed,
}, on) {
  const row = (id, name, profile = null) => {
    const waiting = profile ? profile.draft : changed;
    const attributes = { class: 'profile', dataset: { chosen: String(id === chosen) } };
    if (profile && id === deleting) {
      return h('div', { ...attributes, class: 'profile asking', role: 'alert' },
        h('p', { class: 'text' }, t('deleteAsk', { p: name })),
        h('div', { class: 'row-actions' },
          h('button', { type: 'button', id: 'delete-no', class: 'button small', onclick: on.cancel }, t('cancel')),
          h('button', { type: 'button', id: 'delete-yes', class: 'button small danger', onclick: () => on.remove(id) }, t('delete'))));
    }
    if (profile && id === fresh) {
      return h('form', {
        ...attributes, class: 'profile asking',
        onsubmit: (e) => { e.preventDefault(); on.keep(); },
        onkeydown: (e) => { if (e.key === 'Escape') on.drop(); },
      }, h('input', {
        type: 'text', id: 'profile-name', class: 'input', maxlength: LONGEST_NAME, value: name,
        'aria-label': t('name'), autocomplete: 'off', spellcheck: 'false', oninput: (e) => on.rename(id, e.target.value),
      }), h('div', { class: 'row-actions' },
        h('button', { type: 'submit', id: 'fresh-save', class: 'button small primary' }, t('save')),
        h('button', { type: 'button', id: 'fresh-cancel', class: 'button small', onclick: on.drop }, t('cancel'))));
    }
    if (profile && id === renaming) {
      return h('div', attributes, h('input', {
        type: 'text', id: 'profile-name', class: 'input', maxlength: LONGEST_NAME, value: name,
        'aria-label': t('name'), autocomplete: 'off', spellcheck: 'false',
        oninput: (e) => on.rename(id, e.target.value),
        onblur: on.renamed,
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); },
      }));
    }
    return h('div', attributes,
      h('button', {
        type: 'button', id: `profile-${id}`, class: 'profile-name', title: name,
        'aria-current': id === chosen ? 'true' : null, onclick: () => on.choose(id),
      },
      icon(profile ? ICONS.keyboard : ICONS.plug),
      h('span', { class: 'label-lines' },
        h('span', { class: 'text' }, name),
        (id === onKeyboard || waiting) && h('span', { class: 'state' },
          id === onKeyboard && h('span', { class: 'active' }, t('active')),
          waiting && h('span', { class: 'pending' }, t('notApplied'))))),
      h('div', { class: 'tools' },
        h('button', {
          type: 'button', id: `more-${id}`, class: 'tool more', title: t('more'), 'aria-label': `${t('more')}: ${name}`, 'aria-haspopup': 'true',
          onclick: (e) => openMenu(e.currentTarget, [
            profile && { id: 'rename', text: t('rename'), picture: icon(ICONS.pencil, { size: 17 }), run: () => on.startRename(id) },
            { id: 'compare', text: t('compare'), picture: icon(ICONS.compare, { size: 17 }), run: () => on.compare(id) },
            { id: 'sheet', text: t('sheet'), picture: icon(ICONS.sheet, { size: 17 }), run: () => on.sheet(id) },
            profile && { id: 'delete', text: t('delete'), picture: icon(ICONS.trash, { size: 17 }), run: () => on.askDelete(id), danger: true },
          ].filter(Boolean)),
        }, icon(ICONS.more, { size: 18, stroke: 3 })),
        profile && h('button', {
          type: 'button', id: `pin-${id}`, class: 'tool pin', title: t(profile.pinned ? 'unpin' : 'pin'), 'aria-label': `${t(profile.pinned ? 'unpin' : 'pin')}: ${name}`,
          'aria-pressed': String(profile.pinned), onclick: () => on.pin(id),
        }, icon(ICONS.star, { size: 17 }))));
  };

  const group = (title, list) => list.length > 0 && h('div', { class: 'group' }, h('h3', {}, t(title)),
    list.map((p) => row(p.id, p.name, p)));
  const byName = [...profiles].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const list = h('div', { class: 'profile-list', id: 'profile-list' },
    h('p', { class: 'no-match', hidden: true }, t('noMatch')),
    h('div', { class: 'group' }, row(NOW, t('keyboardNow'))),
    group('pinned', byName.filter((p) => p.pinned)),
    group('allProfiles', byName.filter((p) => !p.pinned)));
  filterList(list, query);

  return h('nav', { class: 'side', 'aria-label': t('profiles') },
    h('div', { class: 'side-title' }, h('h2', {}, t('profiles')), h('span', {}, String(profiles.length))),
    h('input', {
      type: 'search', id: 'search', class: 'input', placeholder: t('searchProfiles'), 'aria-label': t('searchProfiles'), value: query,
      oninput: (e) => { on.search(e.target.value); filterList(list, e.target.value); },
    }),
    list,
    h('button', { type: 'button', id: 'new-profile', class: 'button soft', onclick: on.create }, icon(ICONS.plus, { size: 18, stroke: 2.2 }), t('newProfile')));
}

/** Discard and Apply. They are only there when there is something to apply. */
export function applyButtons(t, { changes, hasDraft, progress }, on) {
  const busy = progress !== null;
  if (!busy && changes.length === 0) return null;
  return [
    hasDraft && h('button', { type: 'button', id: 'discard', class: 'button', disabled: busy, onclick: on.discard }, t('discard')),
    h('button', { type: 'button', id: 'apply', class: 'button primary', disabled: busy, title: t('hintReady'), onclick: on.apply },
      icon(ICONS.check, { size: 18, stroke: 2.4 }),
      busy ? t('applying', { n: Math.round(progress * 100) }) : t('apply')),
  ];
}

/** What Apply would change, folded until it is asked for. */
export function differences(t, {
  name, changes, keyboard, open, unsaved, lost,
}, { onToggle, onBackup }) {
  return h('div', { class: 'differences' },
    h('p', { id: 'status', 'aria-live': 'polite' }, name && h('strong', {}, t('statusReady', { p: name })), `${name ? ' ' : ''}${t('hintReady')}`),
    lost && h('p', { class: 'warn', id: 'lost', role: 'status' }, lost),
    h('details', { open, ontoggle: (e) => onToggle(e.target.open) },
      h('summary', { id: 'differences' }, t('differences', { n: changes.length })),
      h('ul', { class: 'changes' }, changes.map((change) => h('li', {}, changeText(t, change, keyboard))))),
    unsaved && h('p', { class: 'unsaved' }, t('unsaved'), ' ', h('button', {
      type: 'button', id: 'backup-first', class: 'link', onclick: onBackup,
    }, t('createBackup'))));
}
