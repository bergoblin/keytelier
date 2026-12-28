import { describe, keyLabel, matchesLegend } from '../keycodes.js';
import { codeAt } from '../setup.js';
import { Board, plainName } from './board.js';
import { h, icon, ICONS } from './dom.js';

const WIDE = '0 0 34 24';
const RETURN = ['M20 5v8H5M10 8l-5 5 5 5'];
/** Legends that carry a drawing, before or after the word: [path, view box]. */
const DRAWINGS = {
  Backspace: [['M31 12H4M12 4l-8 8 8 8', WIDE], null],
  ShiftRight: [['M12 2.5 2.5 12H7v9h10v-9h4.5z'], null],
  Tab: [['M4 4v16M32 12H10M17 5l-7 7 7 7', WIDE], ['M30 4v16M2 12h22M17 5l7 7-7 7', WIDE]],
  Enter: [null, RETURN],
  NumpadEnter: [null, RETURN],
  ArrowUp: [['M12 22V3M6 9l6-6 6 6'], null],
  ArrowDown: [['M12 2v19M6 15l6 6 6-6'], null],
  ArrowLeft: [['M22 12H3M9 6l-6 6 6 6'], null],
  ArrowRight: [['M2 12h19M15 6l6 6-6 6'], null],
};
const CORNERS = ['top-left', 'bottom-left', 'top-right', 'bottom-right'];
/** Points of the pictures of the lights that a key takes. */
const SCALE = 20;
/** The light goes a little further than the keys, up to the edge of the openings. */
const EDGE = 0.06;
const MARGIN = 0.1;

/** The openings of the case as one shape: the light is only seen through them. */
const outline = ({ openings, width, height }) => {
  const at = (x, y) => `${(((x + MARGIN) / (width + 2 * MARGIN)) * 100).toFixed(3)}% ${(((y + MARGIN) / (height + 2 * MARGIN)) * 100).toFixed(3)}%`;
  // Each one is drawn from the first corner and back to it, so nothing shows in between.
  return `polygon(${openings.map(([x, y, wide, tall]) => [
    at(-MARGIN, -MARGIN), at(x - EDGE, y - EDGE), at(x + wide + EDGE, y - EDGE), at(x + wide + EDGE, y + tall + EDGE), at(x - EDGE, y + tall + EDGE), at(x - EDGE, y - EDGE), at(-MARGIN, -MARGIN),
  ].join(', ')).join(', ')})`;
};

/** Where something goes, for the styles. */
const place = (x, y, width, height) => ({
  '--x': x, '--y': y, '--w': width, '--h': height,
});

/** What is printed on a key: signs in its corners, or a word with its drawing. */
function legend({ code, legend: text }) {
  if (Array.isArray(text)) return text.map((sign, i) => sign && h('span', { class: `s98-corner ${CORNERS[i]}` }, sign));
  const [before, after] = DRAWINGS[code] ?? [];
  const draw = (one) => one && icon(one[0], { box: one[1], stroke: one[1] ? 3.2 : 2.2, className: 's98-icon' });
  return [
    draw(before),
    text && h('span', { class: text.length === 1 ? 'sign' : 'word' }, text),
    draw(after),
    code === 'KeyE' && h('span', { class: 's98-corner bottom-right' }, '€'),
    ['KeyF', 'KeyJ', 'Numpad5'].includes(code) && h('span', { class: 's98-bump' }),
    code === 'Space' && h('span', { class: 's98-line' }),
  ];
}

/**
 * Drawing of the S98. It works like the other one, but every key has its own
 * place, and it has a screen, a knob without a light and lamps with names.
 */
export class S98Board extends Board {
  /** The whole drawing. */
  build() {
    const { keyboard } = this;
    this.size = { width: Math.round((keyboard.width + 2 * MARGIN) * SCALE), height: Math.round((keyboard.height + 2 * MARGIN) * SCALE) };
    this.buildLight();
    // It shows what the real one does, which is nothing until a key is pressed.
    this.imitates = false;
    this.sample = [];
    this.ids = new Map();
    this.angle = 0;
    // The effects are drawn as on a keyboard of 16 by 5 keys.
    const [across, down] = [16 / keyboard.width, 5 / keyboard.height];
    const keys = keyboard.rows.flat().map((key) => {
      this.ids.set(key.code, key.id);
      this.lamps.push({
        id: key.id, x: (key.x + key.width / 2) * across, y: (key.y + key.height / 2) * down, width: key.width, letter: key.id.length === 1, at: key.col, row: key.col % 6,
        box: [key.x + MARGIN - EDGE, key.y + MARGIN - EDGE, key.width + 2 * EDGE, key.height + 2 * EDGE].map((n) => Math.round(n * SCALE)),
      });
      const face = h('span', { class: 's98-face' });
      const button = this.buildButton(key.id, {
        class: `s98-key ${key.tone}${key.code === 'Enter' ? ' enter' : ''}`, dataset: { code: key.code }, style: place(key.x, key.y, key.width, key.height),
      }, face);
      this.parts.set(key.id, { key, button, face });
      return button;
    });
    const lamp = (name) => h('span', { class: 's98-lamp', role: 'img', 'aria-label': `${name} Lock`, title: `${name} Lock` }, name);
    const sign = (name, content) => h('span', { class: `s98-sign ${name}` }, content);
    this.system = h('span', { class: 's98-sign system on' }, 'WIN');
    this.signs = { winLock: sign('lock', icon(ICONS.lock, { size: 12 })), capsLock: sign('caps', 'A'), numLock: sign('num', '1') };
    this.smallLights = { numLock: lamp('Num'), capsLock: lamp('Caps'), winLock: lamp('Win') };
    this.date = h('span', { class: 's98-date' });
    this.time = h('span', { class: 's98-time' }, '--:--:--');
    this.ring = h('span', { class: 's98-knob' });
    return h('div', { class: 'board-scroll', dir: 'ltr' },
      h('div', { class: 'board-size' },
        h('div', { class: 's98' },
          h('div', { class: 's98-case' },
            h('div', { class: 's98-top', style: { '--h': keyboard.height } },
              h('div', { class: 's98-light', style: { 'clip-path': outline(keyboard) } }, this.glow),
              keyboard.openings.map((one) => h('div', { class: 's98-opening', style: place(...one) })),
              keys,
              h('div', { class: 's98-light over', style: { 'clip-path': outline(keyboard) } }, this.spill),
              h('div', { class: 's98-lamps', style: { '--x': keyboard.lampsAt } }, Object.values(this.smallLights)),
              h('div', { class: 's98-screen', style: place(...keyboard.screen) }, h('div', {},
                this.date, this.time,
                h('span', { class: 's98-signs', 'aria-hidden': 'true' },
                  this.system,
                  // The app only works by cable.
                  h('span', { class: 's98-sign cable on' }, icon(ICONS.cable, { size: 12 })),
                  h('span', { class: 's98-sign receiver' }, icon(ICONS.receiver, { size: 12 })),
                  Object.values(this.signs),
                  h('span', { class: 's98-sign sound on' }, icon(ICONS.sound, { size: 12 }))))),
              this.ring)))));
  }

  /** Show what every key does on a layer. `say` translates it for screen readers. */
  showLayer(setup, layer, say) {
    this.parts.forEach(({ key, button, face }) => {
      const code = codeAt(setup, this.keyboard, layer, key);
      const { short, long } = describe(code, this.keyboard, say);
      // Most keys have nothing with Fn. Their legend is enough, a little lighter.
      const empty = layer > 0 && code === 0;
      const custom = !empty && !matchesLegend(code, key, this.keyboard);
      const name = keyLabel(key.id, say);
      button.classList.toggle('custom', custom);
      button.classList.toggle('faded', empty);
      button.setAttribute('aria-label', custom ? `${name}: ${long || '-'}` : name);
      face.classList.toggle('mapped', custom);
      face.replaceChildren(...(custom
        ? [h('span', {}, plainName(key.id)), h('span', { class: short.length > 5 ? 'long' : '' }, short || '-')]
        : [legend(key)].flat(3).filter(Boolean)));
    });
  }

  /** Key of the drawing for a browser key event, or null. */
  keyOf(event) {
    return this.ids.get(event.code) ?? null;
  }

  /** The screen has the same three things as the lamps. */
  setSmallLights(lights) {
    super.setSmallLights(lights);
    Object.entries(lights).forEach(([name, on]) => this.signs[name]?.classList.toggle('on', on));
  }

  /** @param {{ winLock: boolean, mac: boolean }} status Both are changed on the keyboard. */
  showStatus({ winLock, mac }) {
    this.setSmallLights({ winLock });
    this.system.textContent = mac ? 'MAC' : 'WIN';
  }

  /** What the screen of the keyboard shows. Unknown until the app sets it. */
  showTime(date, time) {
    this.date.textContent = date;
    this.time.textContent = time;
  }

  /** @param {number} direction 1 for right, -1 for left. */
  turnKnob(direction) {
    this.angle += direction * 24;
    this.ring.style.setProperty('transform', `rotate(${this.angle}deg)`);
  }
}
