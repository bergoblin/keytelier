import { APP } from '../config.js';
import { LANGUAGES, LOCALES } from '../i18n.js';
import { h } from './dom.js';
import { overlay } from './overlay.js';

/**
 * Settings panel, opened from the gear.
 *
 * @param {(key: string) => string} t
 * @param {object} settings
 * @param {{ connected: boolean, busy: boolean, askingReset: boolean, hasProfiles: boolean, folder: { available: boolean, state: 'off'|'paused'|'on', name: string }, savedAt: string|null }} state
 * @param {Record<string, Function>} events
 */
export function settingsPanel(t, settings, state, {
  onChange, onClose, onImport, onExport, onReport, onAskReset, onCancelReset, onReset, onFolder, onForgetFolder, onResume,
}) {
  const list = (field, label, options) => h('label', { class: 'setting' }, t(label),
    h('select', { id: `setting-${field}`, onchange: (e) => onChange(field, e.target.value) },
      options.map(([value, text]) => h('option', {
        value, selected: settings[field] === value, lang: field === 'language' ? value : null,
      }, text))));
  const toggle = (field, label) => h('label', { class: 'setting' }, t(label),
    h('input', {
      id: `setting-${field}`, type: 'checkbox', role: 'switch', class: 'switch', checked: settings[field],
      onchange: (e) => onChange(field, e.target.checked),
    }));

  const small = (id, text, onclick) => h('button', { type: 'button', id, class: 'button small', onclick }, t(text));
  const { folder } = state;
  const backup = () => h('div', { class: 'setting wrap backup' }, t('autoBackup'),
    folder.state === 'off'
      ? [h('p', { class: 'tip' }, t('autoBackupText')), small('folder-choose', 'chooseFolder', onFolder)]
      : [
        h('p', { class: 'tip', id: 'folder-state' }, h('strong', {}, folder.name), h('br'),
          folder.state === 'paused' ? t('backupPausedText') : state.savedAt && t('backupSaved', { d: state.savedAt })),
        h('span', { class: 'row-actions' },
          folder.state === 'paused' && small('folder-resume', 'resume', onResume),
          small('folder-choose', 'changeFolder', onFolder),
          small('folder-forget', 'turnOff', onForgetFolder)),
      ]);

  return overlay({ className: 'settings', label: t('settings'), onClose },
    list('theme', 'theme', [['system', t('themeSystem')], ['light', t('themeLight')], ['dark', t('themeDark')]]),
    list('language', 'language', LANGUAGES.map((id) => [id, LOCALES[id].languageName])),
    toggle('autoConnect', 'connectAutomatically'),
    toggle('animate', 'animateLighting'),
    state.connected && h('div', { class: 'setting wrap' }, t('profileFiles'), h('span', { class: 'row-actions' },
      h('button', { type: 'button', id: 'import', class: 'button small', onclick: onImport }, t('import')),
      h('button', { type: 'button', id: 'export', class: 'button small', disabled: !state.hasProfiles, onclick: onExport }, t('export')))),
    state.connected && folder.available && backup(),
    state.reports && h('div', { class: 'setting wrap' }, t('report'), h('button', { type: 'button', id: 'report', class: 'button small', disabled: state.busy, onclick: onReport }, t('save'))),
    state.connected && h('div', { class: 'reset' }, state.askingReset
      ? [
        h('p', {}, t('resetText')),
        h('div', { class: 'row-actions end' },
          h('button', { type: 'button', id: 'reset-no', class: 'button small', onclick: onCancelReset }, t('cancel')),
          h('button', { type: 'button', class: 'button small danger', id: 'reset-yes', onclick: onReset }, t('resetYes'))),
      ]
      : h('button', { type: 'button', id: 'reset', class: 'reset-button', disabled: state.busy, onclick: onAskReset }, t('reset'))),
    h('p', { class: 'tip about', dir: 'ltr' }, h('a', { href: APP.home, target: '_blank', rel: 'noreferrer' }, `${APP.name} ${APP.version}`), ` - ${APP.author}`));
}
