import { effectAt, turnsPerSecond } from '../effects.js';
import { describe, matchesLegend } from '../keycodes.js';
import { codeAt } from '../setup.js';
import { h, icon, ICONS } from './dom.js';

const SYMBOLS = {
  1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')', '-': '_', '=': '+',
  '[': '{', ']': '}', '\\': '|', ';': ':', "'": '"', ',': '<', '.': '>', '/': '?',
};
const ICE = new Set(['Esc', 'Enter', 'Space', 'Up', 'Left', 'Down', 'Right']);
const WIDE = '0 0 34 24';
/** Legends that carry a drawing: [path, view box, class], or a word. */
const LEGENDS = {
  Tab: [['M4 4v16M32 12H10M17 5l-7 7 7 7', WIDE, 'thin'], 'Tab', ['M30 4v16M2 12h22M17 5l7 7-7 7', WIDE, 'thin']],
  Backspace: [['M31 12H4M12 4l-8 8 8 8', WIDE, 'wide'], 'Backspace'],
  Enter: [['M31 4v11H4M11 8l-7 7 7 7', WIDE, 'wide'], 'Enter'],
  Shift: [['M12 2.5 2.5 12H7v9h10v-9h4.5z', undefined, 'tall'], 'Shift'],
  'Right Shift': [['M12 2.5 2.5 12H7v9h10v-9h4.5z', undefined, 'tall'], 'Shift'],
  'Right Alt': ['Alt'],
  Space: [],
  Up: [['M12 22V3M6 9l6-6 6 6', undefined, 'arrow']],
  Down: [['M12 2v19M6 15l6 6 6-6', undefined, 'arrow']],
  Left: [['M22 12H3M9 6l-6 6 6 6', undefined, 'arrow']],
  Right: [['M2 12h19M15 6l6 6-6 6', undefined, 'arrow']],
};
const CODES = {
  Escape: 'Esc', Minus: '-', Equal: '=', Backspace: 'Backspace', Tab: 'Tab', BracketLeft: '[',
  BracketRight: ']', Backslash: '\\', Delete: 'Del', CapsLock: 'Caps Lock', Semicolon: ';', Quote: "'",
  Enter: 'Enter', PageUp: 'PgUp', PageDown: 'PgDn', ShiftLeft: 'Shift', ShiftRight: 'Right Shift',
  Comma: ',', Period: '.', Slash: '/', ControlLeft: 'Ctrl', MetaLeft: 'Win', AltLeft: 'Alt',
  AltRight: 'Right Alt', Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left',
  ArrowRight: 'Right', AudioVolumeMute: 'Knob',
};

/** Media keys can arrive without a `code`, so their `key` is used instead. */
const nameOf = (event) => event.code || event.key;

/** Key of the drawing for a browser key event, or null. */
const keyFromEvent = (event) => CODES[nameOf(event)]
  ?? /^(?:Key|Digit)(.)$/.exec(event.code)?.[1] ?? null;

/** Which way the knob turned: 1 for right, -1 for left, 0 for another key. */
export const turnFromEvent = (event) => ({ AudioVolumeUp: 1, AudioVolumeDown: -1 })[nameOf(event)] ?? 0;

/** A quick tap lasts less than one frame. Keep it on screen long enough to see. */
const SHORTEST_PRESS = 130;

/** Shift works everywhere. Ctrl and Cmd are what people know from other apps. */
const addsToGroup = (event) => event.shiftKey || event.ctrlKey || event.metaKey;

/** Letters and signs have one character. The others have a name. */
const isLetter = (id) => id.length === 1;
/** What is printed on the key. */
export const plainName = (id) => id.replace('Right ', '');

/** What is drawn on a key. */
function legend(id) {
  if (LEGENDS[id]) {
    return LEGENDS[id].map((part) => (typeof part === 'string'
      ? h('span', {}, part)
      : icon(part[0], { box: part[1], stroke: part[1] ? 3.4 : 2.4, className: `legend-${part[2]}` })));
  }
  return SYMBOLS[id] ? [h('span', {}, SYMBOLS[id]), h('span', {}, id)] : [h('span', {}, id)];
}

/** How the legend is laid out. */
const legendClass = (id) => {
  if (id === 'Tab') return 'stack';
  if (SYMBOLS[id]) return 'pair';
  return isLetter(id) ? 'single' : 'word';
};

/**
 * Drawing of the keyboard: keys, knob, indicator lights and animated lighting.
 * It is built once per connection and then only updated.
 */
export class Board {
  /**
   * @param {import('../keyboards/index.js').Keyboard} keyboard
   * @param {{ onSelect: (id: string) => void, onToggle: (id: string) => void, onGroup: (ids: string[]) => void }} events
   *   `onToggle` is a click with Shift, Ctrl or Cmd, and `onGroup` a drag over several keys.
   */
  constructor(keyboard, {
    onSelect, onToggle, onGroup,
  }) {
    this.keyboard = keyboard;
    this.onSelect = onSelect;
    this.onToggle = onToggle;
    this.onGroup = onGroup;
    /** Keys passed over while dragging to select, or null. */
    this.reached = null;
    this.parts = new Map();
    this.lamps = [];
    this.presses = [];
    this.clock = 0;
    this.turns = 0;
    this.pressedAt = new Map();
    this.lastFrame = 0;
    this.scene = null;
    /** Size of the pictures of the lights, and how many points a key takes. */
    this.size = { width: 161, height: 51 };
    /** Without keys being pressed, does the drawing press some to show the effect? */
    this.imitates = true;
    /** Where the presses of a drawing that does not move are. */
    this.sample = [{ x: 5.25, y: 2.5, age: 0.4 }, { x: 11, y: 1.5, age: 0.2 }];
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.element = this.build();
    this.frame = requestAnimationFrame((now) => this.#tick(now));
  }

  /** Stop the animation. */
  destroy() {
    cancelAnimationFrame(this.frame);
  }

  /** The lights under the keys, and what they leave on them. */
  buildLight() {
    const canvas = (className) => h('canvas', { class: className, ...this.size, 'aria-hidden': 'true' });
    this.glow = canvas('glow');
    this.spill = canvas('spill');
  }

  /** The whole drawing. The one of the S98 has its own. */
  build() {
    this.buildLight();
    const rows = this.keyboard.rows.map((row, y) => {
      let x = 0;
      return h('div', { class: 'row' }, row.map((key) => {
        const center = { id: key.id, x: x + key.width / 2, y: y + 0.5, width: key.width, letter: isLetter(key.id), at: (key.row ?? 0) * this.keyboard.matrix.cols + (key.col ?? 0) };
        center.box = [Math.round(x * 10), y * 10, Math.ceil(key.width * 10) + 1, 11];
        x += key.width;
        if (key.id === 'Lights') return this.#buildLights(key);
        if (key.id === this.keyboard.knob?.key) return this.#buildKnob(key);
        this.lamps.push(center);
        return this.#buildKey(key);
      }));
    });
    const well = h('div', { class: 'well' }, this.glow, rows, this.spill);
    return h('div', { class: 'board-scroll', dir: 'ltr' },
      h('div', { class: 'board-size' },
        h('div', { class: 'rim' }, h('div', { class: 'bezel' }, well))));
  }

  /** One key. */
  #buildKey(key) {
    const face = h('span', { class: 'face' });
    const tone = ICE.has(key.id) ? 'ice' : isLetter(key.id) ? 'cream' : 'slate';
    const button = this.buildButton(key.id, { class: 'key', dataset: { tone } }, face);
    this.parts.set(key.id, { key, button, face });
    return h('div', { class: 'cell', style: { '--w': key.width } }, button);
  }

  /** What a key does when it is clicked, or passed over while dragging. */
  buildButton(id, attributes, ...content) {
    return h('button', {
      type: 'button',
      ...attributes,
      onclick: (event) => {
        if (this.reached?.size > 1) return; // End of a drag that came back to this key.
        if (addsToGroup(event)) this.onToggle(id);
        else this.#pick(id);
      },
      onpointerdown: (event) => {
        if (event.button === 0 && !addsToGroup(event) && event.pointerType === 'mouse') this.#startDrag(id);
      },
      onpointerenter: (event) => {
        if (event.buttons === 1 && this.reached) this.select(this.reached.add(id));
      },
    }, ...content);
  }

  /** The page is not rebuilt until the pointer is let go, or the drag would be lost. */
  #startDrag(id) {
    this.reached = new Set([id]);
    addEventListener('pointerup', () => setTimeout(() => {
      const ids = [...this.reached];
      this.reached = null;
      if (ids.length > 1) this.onGroup(ids);
    }), { once: true });
  }

  /** The knob, which can be pressed like a key. */
  #buildKnob(key) {
    this.ring = h('span', { class: 'knob-ring' });
    const button = h('button', { type: 'button', class: 'knob', onclick: () => this.#pick(key.id) },
      this.ring, h('span', { class: 'knob-bevel' }), h('span', { class: 'knob-cap' }),
      h('span', { class: 'knob-side left' }), h('span', { class: 'knob-side right' }));
    this.parts.set(key.id, { key, button });
    this.angle = 0;
    return h('div', { class: 'cell solid corner', style: { '--w': key.width } }, button);
  }

  /** The browser only tells about Caps Lock. The project's firmware tells about all three. */
  #buildLights(key) {
    const lamp = (path, name) => h('div', { class: 'lamp', role: 'img', title: name, 'aria-label': name },
      h('span', { class: 'lamp-bar' }), icon(path, { stroke: 2.4 }));
    this.smallLights = {
      capsLock: lamp(ICONS.letter, 'Caps Lock'), winLock: lamp(ICONS.lock, 'Win Lock'), cable: lamp(ICONS.bolt, 'Charging'),
    };
    return h('div', { class: 'cell solid lamps', style: { '--w': key.width } }, Object.values(this.smallLights));
  }

  /** A plain click: it also shows the effect from there. */
  #pick(id) {
    this.strike(id);
    this.onSelect(id);
  }

  /** Key of the drawing for a browser key event, or null. */
  keyOf(event) {
    return keyFromEvent(event);
  }

  /** Show what every key does on a layer. `say` translates it for screen readers. */
  showLayer(setup, layer, say) {
    this.parts.forEach(({ key, button, face }) => {
      const code = codeAt(setup, this.keyboard, layer, key);
      const { kind, short, long } = describe(code, this.keyboard, say);
      const custom = kind !== 'transparent' && !matchesLegend(code, key, this.keyboard);
      button.classList.toggle('custom', custom);
      button.classList.toggle('faded', kind === 'transparent');
      button.setAttribute('aria-label', custom ? `${key.id}: ${long || '-'}` : key.id);
      if (!face) return;
      face.className = `face ${custom ? 'mapped' : legendClass(key.id)}`;
      face.replaceChildren(...(custom
        ? [h('span', {}, plainName(key.id)), h('span', { class: short.length > 5 ? 'long' : '' }, short || '-')]
        : legend(key.id)));
      if (key.id === 'F' || key.id === 'J') face.append(h('span', { class: 'bump', 'aria-hidden': 'true' }));
      if (key.id === 'Space' && !custom) face.append(h('span', { class: 'space-line', 'aria-hidden': 'true' }));
    });
  }

  /** @param {Set<string>} ids */
  select(ids) {
    this.parts.forEach(({ button }, key) => button.setAttribute('aria-pressed', String(ids.has(key))));
  }

  /** Light up the keys that were searched for. */
  markFound(ids) {
    this.element.classList.toggle('searching', ids.size > 0);
    this.parts.forEach(({ button }, key) => button.classList.toggle('found', ids.has(key)));
  }

  /** Move a key down or up, following the real one. */
  press(id, down) {
    const button = this.parts.get(id)?.button;
    if (!button) return;
    if (down) {
      this.pressedAt.set(id, performance.now());
      button.classList.add('down');
      this.strike(id);
      return;
    }
    const started = this.pressedAt.get(id);
    const release = () => {
      // Pressed again in the meantime: that press releases itself.
      if (this.pressedAt.get(id) === started) button.classList.remove('down');
    };
    setTimeout(release, Math.max(0, SHORTEST_PRESS - (performance.now() - (started ?? 0))));
  }

  /** Let go of every key, when the page stops hearing them. */
  releaseAll() {
    this.parts.forEach(({ button }) => button.classList.remove('down'));
  }

  /** @param {number} direction 1 for right, -1 for left. */
  turnKnob(direction) {
    if (!this.ring) return;
    this.angle += direction * 24;
    const { button } = this.parts.get(this.keyboard.knob.key);
    button.classList.add('turning');
    clearTimeout(this.turnTimer);
    this.turnTimer = setTimeout(() => button.classList.remove('turning'), 350);
    this.ring.style.setProperty('transform', `rotate(${this.angle}deg)`);
  }

  /** @param {{ capsLock?: boolean, winLock?: boolean, cable?: boolean }} lights The ones left out stay as they are. */
  setSmallLights(lights) {
    Object.entries(lights).forEach(([name, on]) => this.smallLights?.[name]?.classList.toggle('on', on));
  }

  /** Show which movements of the knob answered: 'turnLeft', 'turnRight' and 'press'. */
  markKnob(done) {
    const button = this.parts.get(this.keyboard.knob?.key)?.button;
    if (button) button.dataset.done = [...done].join(' ');
  }

  /** Start a reactive effect from a key. */
  strike(id) {
    const lamp = this.lamps.find((l) => l.id === id);
    if (!lamp) return;
    this.presses = [...this.presses.slice(-7), { x: lamp.x, y: lamp.y, at: this.clock }];
    lamp.struck = this.clock;
    lamp.times = (lamp.times ?? 0) + 1;
  }

  /** @param {{ lighting: object, paint: number[]|null, animate: boolean, dark: boolean }} scene */
  setScene(scene) {
    this.scene = scene;
  }

  /** Move the effect, about 30 times a second. */
  #tick(now) {
    this.frame = requestAnimationFrame((next) => this.#tick(next));
    if (!this.scene || now - this.lastFrame < 32) return;
    const elapsed = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const moving = this.scene.animate && !this.calm.matches;
    if (moving) {
      this.clock += elapsed * (0.2 + (this.scene.lighting.speed / 255) * 2);
      this.turns += elapsed * turnsPerSecond(this.scene.lighting.speed);
    }
    this.#paint(moving);
  }

  /** Draw the light of every key. */
  #paint(moving) {
    const { lighting, dark } = this.scene;
    const effect = effectAt(lighting.effect);
    const time = moving ? this.clock : 1.4;
    if (effect.reacts && moving && this.imitates) this.#keepAlive();
    const moment = {
      time,
      turn: moving ? this.turns : 0.3,
      hue: lighting.hue / 255,
      saturation: lighting.saturation / 255,
      speed: lighting.speed / 255,
      paint: this.scene.paint,
      presses: moving
        ? this.presses.map((p) => ({ x: p.x, y: p.y, age: time - p.at }))
        : this.sample,
    };
    const base = dark ? [26, 37, 44] : [42, 58, 68];
    const power = effect.uses.length ? (lighting.brightness / 255) * (dark ? 0.85 : 1) : 0;
    const context = this.glow.getContext('2d');
    context.fillStyle = `rgb(${base})`;
    context.fillRect(0, 0, this.size.width, this.size.height);
    for (const lamp of power ? this.lamps : []) {
      const color = effect.draw(lamp, moment);
      const strength = power * (Math.max(...color) / 255);
      const peak = Math.max(...color, 1);
      const mixed = base.map((v, i) => Math.round(v + ((color[i] / peak) * 255 - v) * strength));
      context.fillStyle = `rgb(${mixed})`;
      context.fillRect(...lamp.box);
    }
    this.spill.getContext('2d').drawImage(this.glow, 0, 0);
    this.spill.hidden = power === 0;
  }

  /** Reactive effects would look off in a preview, so add a press now and then. */
  #keepAlive() {
    this.presses = this.presses.filter((p) => this.clock - p.at < 1.8);
    const last = this.presses.at(-1);
    if (!last || this.clock - last.at > 1.4) {
      const lamp = this.lamps[Math.floor(Math.random() * this.lamps.length)];
      this.presses.push({ x: lamp.x, y: lamp.y, at: this.clock });
    }
  }
}
