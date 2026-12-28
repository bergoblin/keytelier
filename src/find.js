import { CHOICES, NOTHING, TRANSPARENT, describe } from './keycodes.js';
import { keysOf } from './keyboards/index.js';
import { codeAt } from './setup.js';

/**
 * Answers "where is this key?", which matters on a small keyboard: which keys
 * to press, alone or together with Fn, to send something.
 *
 * @typedef {object} Place
 * @property {string|null} held Key to hold, such as "Fn", or null.
 * @property {number} layer
 * @property {string} key
 * @property {0|1|null} turn Direction when it is a turn of the knob.
 * @property {number} code
 */

/** What people call some keys, in the languages of the app. */
const WORDS = {
  0x28: 'return|intro|entrada|entrée|eingabe|ввод|回车|エンター|enter key',
  0x29: 'escape|escapar|échap|выход',
  0x2a: 'retroceso|retour arrière|rücktaste|apagar|borrar|退格|バックスペース',
  0x2b: 'tabulador|tabulation|tabulator',
  0x2c: 'spacebar|espacio|espaço|espace|leertaste|пробел|空格|スペース|مسافة',
  0x39: 'capslock|bloq mayús|bloqueo de mayúsculas|fixa|verr maj|feststelltaste|大写锁定',
  0x46: 'imprimir pantalla|impr pant|captura|imp écr|druck|screenshot|снимок экрана|截图',
  0x47: 'bloq despl|arrêt défil|rollen',
  0x48: 'break|pausa|пауза|暂停',
  0x49: 'insertar|inserir|insérer|einfg|вставка|插入',
  0x4a: 'inicio|início|accueil|début|pos1|домой|行首',
  0x4b: 'pageup|re pág|página arriba|subir página|page préc|bild auf|上一页',
  0x4c: 'supr|suprimir|eliminar|borrar|excluir|supprimer|entf|entfernen|удалить|删除|削除|حذف',
  0x4d: 'fin|fim|ende|конец|行尾',
  0x4e: 'pagedown|av pág|página abajo|bajar página|page suiv|bild ab|下一页',
  0x4f: 'flecha derecha|seta direita|flèche droite|pfeil rechts|arrow right',
  0x50: 'flecha izquierda|seta esquerda|flèche gauche|pfeil links|arrow left',
  0x51: 'flecha abajo|seta baixo|flèche bas|pfeil runter|arrow down',
  0x52: 'flecha arriba|seta cima|flèche haut|pfeil hoch|arrow up',
  0x65: 'menú|application',
  0xa8: 'silencio|silenciar|mudo|muet|stumm|без звука|静音|ミュート|كتم',
  0xa9: 'volumen|subir volumen|aumentar volume|lauter|lautstärke|громкость|音量|الصوت',
  0xaa: 'volumen|bajar volumen|diminuir volume|leiser|lautstärke|громкость|音量|الصوت',
  0xab: 'siguiente canción|próxima música|piste suivante|nächster titel|下一首',
  0xac: 'canción anterior|música anterior|piste précédente|vorheriger titel|上一首',
  0xae: 'pausa|reproducir|música|tocar|lecture|wiedergabe|播放',
  0xb2: 'calculadora|calculatrice|taschenrechner|калькулятор|计算器',
  0xb3: 'mi pc|archivos|explorador',
  0xbd: 'brillo de pantalla|brilho da tela|luminosité|helligkeit',
  0xbe: 'brillo de pantalla|brilho da tela|luminosité|helligkeit',
  0xe0: 'control|strg|контрол', 0xe4: 'control|strg',
  0xe1: 'mayús|maj|umschalt', 0xe5: 'mayús|maj|umschalt',
  0xe3: 'windows|command|cmd|super', 0xe7: 'windows|command|cmd|super',
  0x7c03: 'reset|restablecer|factory|fábrica|redefinir|réinitialiser|zurücksetzen|сброс',
  0x7820: 'luz|luces|luzes|lumière|licht|подсветка|灯',
  0x7821: 'efecto|efeito|effet|effekt|эффект', 0x7822: 'efecto|efeito|effet|effekt|эффект',
  0x7827: 'brillo|brilho|luminosité|helligkeit|яркость|亮度', 0x7828: 'brillo|brilho|luminosité|helligkeit|яркость|亮度',
  0x7e07: 'batería|bateria|batterie|akku|батарея|电池',
  0x7e05: 'receptor|dongle|receiver|récepteur|empfänger|приёмник|接收器',
};
const MOST = 6;

/** Text to search in: no accents and no capitals. */
export const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether it opens a layer while it is held. */
const isHold = (code) => code >= 0x5220 && code < 0x5240;

/** The layer in use before holding Fn, for a layer that is reached with it. */
export function baseOf(keyboard, layer) {
  if (keyboard.lockedLayers.includes(layer)) return 0;
  for (let base = 0; base < keyboard.layers.length; base += 1) {
    if (keyboard.lockedLayers.includes(base)) continue;
    if (keysOf(keyboard).some((key) => codeAt(keyboard.factory, keyboard, base, key) === 0x5220 + layer)) return base;
  }
  return layer;
}

/** @returns {Place[]} Everything that can be sent from a layer, alone or with Fn. */
export function reachable(setup, keyboard, base) {
  const places = [];
  const collect = (layer, held) => {
    for (const key of keysOf(keyboard)) {
      const code = codeAt(setup, keyboard, layer, key);
      if (key.id !== held && code !== NOTHING && code !== TRANSPARENT && !isHold(code) && !keyboard.unnamed?.has(code)) {
        places.push({ held, layer, key: key.id, turn: null, code });
      }
    }
    for (const turn of keyboard.knob ? [0, 1] : []) {
      const code = setup.knob[layer][turn];
      // The same turn with and without Fn is only worth saying once.
      const again = held !== null && code === setup.knob[base][turn];
      if (code !== NOTHING && code !== TRANSPARENT && !again) places.push({ held, layer, key: keyboard.knob.key, turn, code });
    }
  };
  collect(base, null);
  for (const key of keysOf(keyboard)) {
    const layer = codeAt(setup, keyboard, base, key) - 0x5220;
    if (layer >= 0 && layer < setup.layers && !keyboard.lockedLayers.includes(layer)) collect(layer, key.id);
  }
  return places;
}

/** 0 when it is exactly that, more when it only looks like it, null when it does not. */
function likeness(code, wanted, keyboard, say) {
  const { kind, short, long } = describe(code, keyboard);
  if (kind !== 'named') return null;
  const names = [short, long, describe(code, keyboard, say).long, ...(WORDS[code]?.split('|') ?? [])].map(fold);
  if (names.includes(wanted)) return 0;
  // One letter is a key, not the beginning of a word.
  if ([...wanted].length === 1 && wanted.charCodeAt(0) < 0x250) return null;
  if (names.some((name) => name.split(/[\s+]+/).some((word) => word.startsWith(wanted)) || name.startsWith(wanted))) return 1;
  return names.some((name) => name.includes(wanted)) ? 2 : null;
}

/**
 * Look for a key by any of its names, in English or in the language of `say`.
 *
 * @returns {{ places: Place[], missing: number|null }} `missing` is the code of
 *   a key that exists but that nothing on this keyboard sends.
 */
export function find(query, setup, keyboard, base, say) {
  const wanted = fold(query.trim());
  if (!wanted) return { places: [], missing: null };
  const best = (list, codeOf) => {
    const rated = list.map((item) => [likeness(codeOf(item), wanted, keyboard, say), item]).filter(([rate]) => rate !== null);
    const least = Math.min(...rated.map(([rate]) => rate));
    return { least, items: rated.filter(([rate]) => rate === least).map(([, item]) => item) };
  };
  const here = best(reachable(setup, keyboard, base), ({ code }) => code);
  const all = best([...CHOICES.flatMap(({ codes, extra }) => [...codes, ...(extra?.codes ?? [])]), ...Object.keys(keyboard.codes).map(Number)].filter((code) => keyboard.accepts?.(code) ?? true), (code) => code);
  // "Home" must not answer with "Web home" when the real one is nowhere.
  if (all.least < here.least) return { places: [], missing: all.items[0] };
  return { places: here.items.slice(0, MOST), missing: null };
}

/** Left and right Ctrl, Shift, Alt and Win do the same job. */
const sameJob = (code) => (code >= 0xe4 && code <= 0xe7 ? code - 4 : code);

/**
 * Keys that came with the keyboard, work now and would be gone.
 *
 * @returns {number[]} Codes.
 */
export function lostKeys(before, after, keyboard) {
  const lost = new Set();
  const codes = (setup, base) => new Set(reachable(setup, keyboard, base).map(({ code }) => sameJob(code)));
  for (let base = 0; base < keyboard.layers.length; base += 1) {
    if (keyboard.lockedLayers.includes(base) || baseOf(keyboard, base) !== base) continue;
    const then = codes(after, base);
    const original = codes(keyboard.factory, base);
    codes(before, base).forEach((code) => { if (original.has(code) && !then.has(code)) lost.add(code); });
  }
  return [...lost];
}

/**
 * What to print on a sheet: everything done with Fn, and the keys that do
 * something else than their legend says.
 *
 * @returns {{ held: Place[], changed: Place[] }}
 */
export function shortcuts(setup, keyboard, base) {
  const { factory } = keyboard;
  const changed = keysOf(keyboard)
    .map((key) => ({ held: null, layer: base, key: key.id, turn: null, code: codeAt(setup, keyboard, base, key), original: codeAt(factory, keyboard, base, key) }))
    .concat((keyboard.knob ? [0, 1] : []).map((turn) => ({ held: null, layer: base, key: keyboard.knob.key, turn, code: setup.knob[base][turn], original: factory.knob[base][turn] })))
    .filter(({ code, original }) => code !== original)
    .map(({ original: _, ...place }) => place);
  return { held: reachable(setup, keyboard, base).filter(({ held }) => held !== null), changed };
}
