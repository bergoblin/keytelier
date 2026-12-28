import { h, icon, ICONS } from './dom.js';

/** Static drawings of this file only. They never contain outside text. */
const drawing = (markup, height = 130) => {
  const template = document.createElement('template');
  template.innerHTML = `<svg viewBox="0 0 280 ${height}" fill="none" aria-hidden="true">${markup}</svg>`;
  return template.content.firstElementChild;
};

/** The small port. Marked, it is the one to look at. */
const port = (x, y, stroke = 'var(--mark)') => `
  <rect x="${x - 15}" y="${y - 7}" width="30" height="14" rx="7" fill="#15181c" stroke="${stroke}" stroke-width="2.5"/>
  <path d="M${x - 8} ${y}h16" stroke="#8b929a" stroke-width="2.5" stroke-linecap="round"/>`;
/** The end of the cable, about to go in. */
const plug = (x, y) => `
  <path d="M${x} ${y + 34}v-9" stroke="var(--primary)" stroke-width="5" stroke-linecap="round"/>
  <rect x="${x - 9}" y="${y + 11}" width="18" height="17" rx="4" fill="var(--primary)"/>
  <path d="M${x - 5} ${y + 11}v-4h10v4" fill="var(--primary)"/>`;
/** Name of the keyboard, over its drawing. */
const name = (text, y) => `<text x="4" y="${y}" font-size="12" font-weight="600" fill="var(--muted)">${text}</text>`;

/**
 * The back of the R65: receiver, switch and port, at the same distance from
 * each other and on one line.
 *
 * @param {string} stroke Color around the port.
 */
const backOfR65 = (stroke) => `
  ${name('R65', 11)}
  <rect x="4" y="17" width="272" height="42" rx="9" fill="#efe9dc" stroke="var(--line)"/>
  <rect x="14" y="21" width="252" height="34" rx="7" fill="#3d525f"/>
  <rect x="25" y="25" width="50" height="26" rx="4" fill="#1b2329"/>
  <rect x="28" y="28" width="44" height="20" rx="3" fill="#efe9dc"/>
  <text x="50" y="42" font-size="11" font-weight="700" text-anchor="middle" fill="#3b4a55">2.4G</text>
  <rect x="110" y="25" width="60" height="26" rx="5" fill="#2a3a45"/>
  <rect x="119" y="29" width="42" height="18" rx="4" fill="#d9d2c2"/>
  <rect x="129" y="27" width="22" height="22" rx="4" fill="var(--mark)"/>
  <path d="M135 32v12M140 32v12M145 32v12" stroke="#12291f" stroke-width="2"/>
  ${port(230, 38, stroke)}`;

/** The back of each one, with the cable about to go in. */
const cableDrawing = () => drawing(`
  ${backOfR65('var(--mark)')}${plug(230, 38)}
  ${name('S98', 91)}
  <path d="M4 97h268a4 4 0 0 1 4 4v8H4z" fill="#4a3f78"/>
  <path d="M4 109h272v18a8 8 0 0 1-8 8H74c-12 0-12-4-20-4H4z" fill="#efe9dc" stroke="var(--line)"/>
  <rect x="88" y="113" width="34" height="17" rx="1.5" fill="#15181c" stroke="#a9afb3" stroke-width="1.5"/>
  <path d="M93 124h24" stroke="#5a6570" stroke-width="4"/>
  <rect x="199" y="112" width="46" height="19" rx="9.5" fill="#fbf7ec"/><rect x="210" y="115.5" width="22" height="12" rx="6" fill="#2c2545"/><circle cx="216" cy="121.5" r="5.5" fill="#5b4f92"/>
  <text x="188" y="125" font-size="8" text-anchor="middle" fill="#7d7a86">OFF</text><text x="256" y="125" font-size="8" text-anchor="middle" fill="#7d7a86">ON</text>
  ${port(156, 121.5)}${plug(156, 121.5)}`, 158);

/** Where each one chooses the cable: a switch, or its own screen. */
function switchDrawing(center) {
  const svg = drawing(`
    ${backOfR65('#8b929a')}
    <g font-weight="600" text-anchor="middle">
      <text x="92.5" y="43.5" font-size="15" fill="#f1f5f7">G</text><text x="187.5" y="43.5" font-size="15" fill="#f1f5f7">B</text>
      <text x="140" y="76" font-size="13" fill="var(--text)" data-text></text>
    </g>
    ${name('S98', 91)}
    <rect x="4" y="97" width="272" height="56" rx="28" fill="#4a3f78"/>
    <rect x="9" y="102" width="262" height="46" rx="23" fill="#15131b"/>
    <circle cx="246" cy="125" r="23" fill="#574c8c"/><circle cx="246" cy="125" r="17" fill="#4a3f78"/>
    <g fill="none" stroke-width="2" transform="translate(-5)">
      <rect x="48" y="111" width="40" height="28" rx="6" stroke="#35d0e6" opacity="0.4"/>
      <rect x="98" y="107" width="46" height="36" rx="7" stroke="var(--mark)" stroke-width="3"/>
      <rect x="154" y="111" width="40" height="28" rx="6" stroke="#8be36a" opacity="0.4"/>
      <path d="M112 118h6v6h-6zM115 124v5a4 4 0 0 0 8 0v-7a4 4 0 0 1 8 0v4M128 126h6v6h-6z" stroke="var(--mark)"/>
    </g>
    <g font-size="12" font-weight="700" text-anchor="middle" opacity="0.5" transform="translate(-5)"><text x="68" y="129.5" fill="#35d0e6">BT</text><text x="174" y="129.5" fill="#8be36a">2.4G</text></g>`, 158);
  svg.querySelector('[data-text]').textContent = center;
  return svg;
}

/** The list of the browser, with the button that has to be pressed. */
function pickerDrawing(button) {
  const svg = drawing(`
    <rect x="40" y="12" width="200" height="106" rx="12" stroke-width="2" fill="var(--soft)" stroke="var(--line)"/>
    <rect x="56" y="30" width="168" height="34" rx="8" stroke-width="2.5" fill="var(--surface)" stroke="var(--primary)"/>
    <path d="M70 47l5 5 9-10" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" stroke="var(--primary)"/>
    <text x="126" y="53" font-size="16" font-weight="600" text-anchor="middle" fill="var(--text)">R65, S98</text>
    <rect x="118" y="78" width="106" height="26" rx="13" fill="var(--primary)"/>
    <text x="171" y="95" font-size="13" font-weight="600" text-anchor="middle" fill="var(--on-primary)" data-text></text>`);
  svg.querySelector('[data-text]').textContent = button;
  return svg;
}

/**
 * First screen: how to plug the keyboard in, and the button that starts it.
 *
 * @param {(key: string, values?: object) => string} t
 * @param {{ progress: number|null, onConnect: () => void }} options
 *   `progress` goes from 0 to 1 while reading and is null the rest of the time.
 */
export function connectScreen(t, { progress, onConnect }) {
  const step = (number, picture) => h('section', { class: 'step' }, picture,
    h('h3', {}, `${number}. ${t(`step${number}Title`)}`), h('p', {}, t(`step${number}Text`)));
  const percent = Math.round((progress ?? 0) * 100);

  return h('main', { class: 'hero' },
    h('div', { class: 'hero-text' }, h('h2', {}, t('connectTitle')), h('p', {}, t('connectSub'))),
    h('div', { class: 'steps' },
      step(1, cableDrawing()), step(2, switchDrawing(t('switchCenter'))), step(3, pickerDrawing(t('pickerButton')))),
    h('div', { class: 'actions' }, progress === null
      ? h('button', { type: 'button', class: 'button primary large', onclick: onConnect },
        icon(ICONS.plug, { size: 24 }), t('connectButton'))
      : h('div', { class: 'progress' },
        h('span', { id: 'progress-text' }, t('reading', { n: percent })),
        h('div', {
          class: 'bar', role: 'progressbar', 'aria-labelledby': 'progress-text',
          'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
        }, h('span', { style: { width: `${percent}%` } })))),
    h('details', { class: 'help' }, h('summary', {}, t('helpTitle')), h('p', {}, t('helpText'))));
}
