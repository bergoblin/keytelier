import {
  S98_CHOICES, S98_FIRST, S98_MANY, S98_PAINT, effectAt, hexOf, hsv, toHueSaturation,
} from '../effects.js';
import {
  HOLD_FN, decodeActions, encodeActions, fromAction, toAction,
} from './s98-actions.js';
import { WRITE } from './s98.js';
import { DeviceError } from './transport.js';

/** Sizes of the blocks, and where things are in the one of the settings. */
const SETTINGS = 128;
const POSITIONS = 126;
const LAYERS = 2;
/** Fewer keys than this on the first layer can only be a mistake. */
const LEAST_KEYS = 80;
const EFFECTS = 20;
/** Each effect has seven colors in the table, from the first byte of its part. */
const PART = 21;
const AT = {
  FILTER: 3, SHARED: 5, PAINTED: 9, EFFECT: 10, GROUP: 11, SWAP: 17, SLEEP: 24, WIN_LOCK: 31, MAC: 54, EACH: 56, END: 126,
};
/** With a color for each key, the settings have this effect and this group of colors. */
const PAINTED = 19;
/**
 * What a real one has there after Fn + Win, and 0 when the Win key works. It
 * only tells: writing it lights nothing and locks nothing.
 */
const LOCKED = 0xff;
const GROUP = 0x20;
const BRIGHTEST = 20;
const FASTEST = 4;

/** The colors the keyboard comes with. A setting points to one of them, or to all. */
const PALETTE = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0xff00ff, 0x00ffff, 0xffffff];
const OWN = 0;
const MANY = 7;
const WHITE = 0xffffff;

/** Red, green and blue of a color such as 0xff8800. */
const bytesOf = (color) => [color >> 16, (color >> 8) & 0xff, color & 0xff];
/** Hue and saturation of three channels. */
const hueOf = (channels) => toHueSaturation(hexOf(channels));
/** What a real one has after holding Fn + Space. */
const FACTORY_SETTINGS = {
  [AT.FILTER]: 4, [AT.SHARED]: 0, [AT.PAINTED]: 0, [AT.EFFECT]: 11, [AT.SWAP]: 0, [AT.SLEEP]: 20,
};
/** Second speed and many colors. */
const FACTORY_COLOR = 0x17;
const FACTORY_TABLE = Array.from({ length: EFFECTS }, () => PALETTE.flatMap(bytesOf)).flat();

/** The same settings with the lights and the options it comes with. */
function withFactory(settings) {
  const next = Object.assign([...settings], FACTORY_SETTINGS);
  for (let number = 1; number < EFFECTS; number += 1) next.splice(AT.EACH + number * 2, 2, BRIGHTEST, FACTORY_COLOR);
  return next;
}

/** Whether it is a list of that many whole numbers, none over `most`. */
const isList = (list, length, most) => Array.isArray(list) && list.length === length
  && list.every((n) => Number.isInteger(n) && n >= 0 && n <= most);
/** Whether two lists have the same numbers. */
const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

/** Whether the settings came complete. */
const isWhole = (settings) => settings.length === SETTINGS && settings[AT.END] === 0x5a && settings[AT.END + 1] === 0xa5;
/** What the lamps and the screen show with some settings. */
const statusOf = (settings) => ({ winLock: settings[AT.WIN_LOCK] === LOCKED, mac: settings[AT.MAC] === 1 });

/** Where the settings of an effect are: its own three values, or the shared ones. */
const places = (settings, number) => (settings[AT.SHARED] === 0
  ? { brightness: AT.EACH + number * 2, packed: AT.EACH + number * 2 + 1 }
  : { brightness: 6, speed: 7, color: 8 });

/** Fading Trail with one color looks like the solid one, and that is how it is shown. */
const TRAIL = S98_FIRST + 9;
const SOLID = S98_FIRST + 1;

/** What the settings say, in the numbers the rest of the app uses. */
function decodeLights(settings, table) {
  const painted = settings[AT.PAINTED] === 1 || S98_FIRST + settings[AT.EFFECT] >= S98_PAINT;
  const number = painted ? PAINTED : settings[AT.EFFECT];
  const at = places(settings, number);
  const speed = at.packed ? settings[at.packed] >> 4 : settings[at.speed];
  const color = at.packed ? settings[at.packed] & 15 : settings[at.color];
  const chosen = color === OWN ? table.slice(number * PART, number * PART + 3) : bytesOf(PALETTE[color] ?? WHITE);
  const [hue, saturation] = hueOf(chosen);
  let effect = painted ? S98_PAINT : S98_FIRST + number;
  if (effect === TRAIL && color !== MANY) effect = SOLID;
  const many = color === MANY && effectAt(effect).uses.includes('color');
  return {
    brightness: Math.round((Math.min(settings[at.brightness], BRIGHTEST) * 255) / BRIGHTEST),
    effect: effect + (many ? S98_MANY : 0),
    speed: Math.round((Math.min(speed, FASTEST) * 255) / FASTEST),
    hue,
    saturation,
  };
}

/**
 * The blocks to send for some lighting. Everything that is not lighting stays
 * exactly as the keyboard had it.
 */
function encodeLights(before, lighting, table) {
  const settings = [...before];
  const colors = [...table];
  const { many = false, uses } = effectAt(lighting.effect);
  const painted = lighting.effect === S98_PAINT;
  const number = painted ? PAINTED : lighting.effect - S98_FIRST - (many ? S98_MANY : 0);
  settings[AT.EFFECT] = number;
  settings[AT.PAINTED] = Number(painted);
  if (painted) settings[AT.GROUP] = GROUP;
  if (uses.length === 0) return { settings, table: colors, own: false };

  const at = places(before, number);
  // The effects that choose their own colors come with this value.
  let color = MANY;
  if (!many && uses.includes('color')) {
    // Always the first color of the effect, even for one that the table has in
    // another place: a real one stayed dark with the white of the last place.
    color = OWN;
    colors.splice(number * PART, 3, ...hsv(lighting.hue / 255, lighting.saturation / 255, 1));
  }
  const speed = uses.includes('speed') ? Math.round((lighting.speed / 255) * FASTEST) : (at.packed ? before[at.packed] >> 4 : before[at.speed]);
  settings[at.brightness] = Math.round((lighting.brightness / 255) * BRIGHTEST);
  if (at.packed) settings[at.packed] = (speed << 4) | color;
  else Object.assign(settings, { [at.speed]: speed, [at.color]: color });
  return { settings, table: colors, own: color === OWN };
}

/** Three blocks one after another: all the reds, all the greens, all the blues. */
const encodePaint = (paint) => [0, 1, 2].flatMap((part) => paint.map((color) => bytesOf(color)[part]));

/**
 * Reads and changes an S98. It tells its settings and the first part of what the
 * keys do. The colors are never asked for, see `READ`: they are the last ones sent.
 */
export class S98Driver {
  /**
   * @param {import('./s98.js').S98} link
   * @param {{ read: (key: string) => string|null, write: (key: string, value: string) => boolean }} memory
   */
  constructor(link, memory, keyboard) {
    Object.assign(this, { link, memory, keyboard, key: `sent:${keyboard.id}`, firmware: null, last: [], changes: [] });
    let sent = {};
    try {
      sent = JSON.parse(memory.read(this.key) ?? '{}') ?? {};
    } catch {
      // Damaged: the same as not having sent anything.
    }
    /** The colors of each effect, as they were sent. The keyboard is never asked for them. */
    this.table = isList(sent.table, FACTORY_TABLE.length, 0xff) ? sent.table : FACTORY_TABLE;
    /** The color of each key, or null while nobody knows it. */
    this.sentPaint = isList(sent.colors, POSITIONS, 0xffffff) ? sent.colors : null;
    /** Whether Fn + Space was held since the last whole reading. */
    this.wasReset = false;
    /** What the keys of each layer do, as numbers of the keyboard. */
    this.sentKeys = Array.isArray(sent.keys) && sent.keys.length === LAYERS && sent.keys.every((layer) => isList(layer, POSITIONS, 0xffffffff)) ? sent.keys : null;
    this.fnAt = keyboard.factory.keymap.indexOf(HOLD_FN);
    this.factoryKeys = this.#actions(keyboard.factory.keymap);
    /** How many keys of the real ones could be read. */
    this.seenKeys = [0, 0];
    /** Layers written since the last whole reading: nobody has to wonder what they have. */
    this.sure = [false, false];
  }

  /** Keep what was sent, here and for the next time. */
  #remember(values) {
    Object.assign(this, values);
    this.memory.write(this.key, JSON.stringify({ table: this.table, colors: this.sentPaint, keys: this.sentKeys }));
  }

  /** Keep which settings changed, and when. */
  #note(now) {
    const bytes = Object.fromEntries(now.flatMap((byte, at) => (this.last.length && byte !== this.last[at] ? [[at, [this.last[at], byte]]] : [])));
    if (Object.keys(bytes).length) this.changes = [...this.changes.slice(-99), { at: new Date().toISOString(), bytes }];
  }

  /** What helps to find out how the keyboard works. It has nothing of what is typed. */
  async report() {
    const settings = await this.#settings();
    return {
      firmware: this.firmware, settings, slowPort: this.link.slowPort, fastest: Math.round(this.link.fastest), changes: this.changes, slow: this.link.slow, applied: this.applied,
    };
  }

  /** Two equal readings with the right ending. Anything less is not a base to write on. `last` is one just made. */
  async #settings(last = []) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const now = [...await this.link.settings()];
      if (isWhole(now) && same(now, last)) {
        this.#note(now);
        this.last = now;
        return now;
      }
      last = now;
    }
    throw new DeviceError('errorUnstable');
  }

  /**
   * Settings that belong to the keyboard and not to a profile. `filter` is the
   * one for keys that bounce, and `sleep` goes in half minutes, 0 for never.
   */
  get options() {
    return { sleep: this.last[AT.SLEEP], filter: this.last[AT.FILTER] };
  }

  /** What the lamps and the screen show, as of the last reading. */
  get status() {
    return statusOf(this.last);
  }

  /** Something that not every version lets us read: empty when it does not. */
  #maybe(reading) {
    return reading.then((data) => [...data], (error) => {
      if (error.code !== 'errorUnexpected') throw error;
      return [];
    });
  }

  /** The keymap of the app as one list of numbers for each layer. */
  #actions(keymap, now = null) {
    return Array.from({ length: LAYERS }, (_, layer) => Array.from({ length: POSITIONS }, (_unused, at) => {
      const code = keymap[layer * POSITIONS + at];
      const action = toAction(code, layer);
      if (action !== null) return action;
      // Not one of ours: it stays as the keyboard has it.
      const there = now?.[layer][at] ?? null;
      if (there === null || fromAction(there) !== code) throw new DeviceError('errorBlocked', `${layer}/${at}`);
      return there;
    }));
  }

  /** What one layer has, as far as the keyboard tells. Nothing through a slow port. */
  async #layer(layer) {
    if (this.link.slowPort) return [];
    return decodeActions(await this.#maybe(this.link.keys(layer))).slice(0, POSITIONS);
  }

  /** What the keys do now. After a reset made with Fn + Space, what was sent before is of no use. */
  async #keys() {
    const read = [];
    for (let layer = 0; layer < LAYERS; layer += 1) read.push(await this.#layer(layer));
    this.seenKeys = read.map((layer) => layer.length);
    this.sure = [false, false];
    const trusted = this.sentKeys && read.every((layer, i) => same(layer, this.sentKeys[i].slice(0, layer.length)));
    const rest = trusted ? this.sentKeys : this.factoryKeys;
    /** Nothing was read or remembered: the keys it comes with are only a guess. */
    this.guessed = this.sentKeys === null && read.every((layer) => layer.length === 0);
    this.keys = read.map((layer, i) => [...layer, ...rest[i].slice(layer.length)]);
    return this.keys;
  }

  /** The keyboard as the rest of the app sees it. */
  async #snapshot(settings) {
    return {
      protocol: 0, firmware: this.firmware, layers: LAYERS, knob: [],
      keymap: this.keys.flatMap((layer, i) => layer.map((action, at) => (i > 0 && at === this.fnAt ? HOLD_FN : fromAction(action)))),
      lighting: decodeLights(settings, this.table),
      // Nobody knows them, so the ones it comes with are the best guess.
      paint: this.sentPaint ?? this.keyboard.factoryPaint,
      unknownPaint: this.sentPaint === null,
    };
  }

  /** @returns {Promise<import('./reader.js').Snapshot>} */
  async read(onProgress = () => {}) {
    this.wasReset = false;
    // Nothing else is asked before it has answered as an S98.
    this.firmware ??= await this.link.firmware();
    onProgress(0.3);
    const settings = await this.#settings();
    onProgress(0.7);
    await this.#keys();
    const snapshot = await this.#snapshot(settings);
    onProgress(1);
    return snapshot;
  }

  /**
   * Called all the time, so when nothing changed it takes a single message.
   *
   * @param {(status: object) => void} [onStatus] Gets the lamps from the first
   *   message, as they must not wait for the one that confirms the rest.
   */
  async readLighting(onStatus = () => {}) {
    const first = [...await this.link.settings()];
    if (same(first, this.last)) return decodeLights(this.last, this.table);
    if (isWhole(first)) onStatus(statusOf(first));
    const before = this.last;
    const now = await this.#settings(first);
    // The keys only change one thing at a time. A reset leaves all as it came.
    const changed = now.filter((byte, at) => at !== AT.EFFECT && byte !== before[at]).length;
    if (changed > 1 && same(now, withFactory(now))) {
      this.wasReset = true;
      this.#remember({ table: FACTORY_TABLE, sentPaint: this.keyboard.factoryPaint, sentKeys: this.factoryKeys });
    }
    return decodeLights(now, this.table);
  }

  /** Keep the settings as they were before the first change ever made from here. */
  #keepOriginal(settings) {
    if (this.memory.read(`${this.key}:original`) === null) this.memory.write(`${this.key}:original`, JSON.stringify(settings));
  }

  /** Write the settings and make sure they stayed. */
  async #write(next, before) {
    if (same(next, before)) return;
    await this.link.write(WRITE.SETTINGS, next);
    if (!same(await this.#settings(), next)) throw new DeviceError('errorVerify');
  }

  /** Change the settings that are not about lights. See `options`. */
  async setOptions({ sleep, filter }) {
    const before = await this.#settings();
    this.#keepOriginal(before);
    const next = [...before];
    Object.assign(next, { [AT.SLEEP]: sleep, [AT.FILTER]: filter });
    if (![sleep, filter].every((n) => Number.isInteger(n) && n >= 0 && n <= 0xff)) throw new DeviceError('errorBlocked', 'option');
    await this.#write(next, before);
  }

  /** Write what the keys do, when it is not already there, and look at it again. */
  async #writeKeys(wanted, now) {
    for (let layer = 0; layer < LAYERS; layer += 1) {
      const next = wanted[layer];
      const seen = this.seenKeys[layer];
      // The part that cannot be read is only sure when nobody ever changed it.
      const unsure = this.guessed || [next, now[layer]].some((actions) => !same(actions.slice(seen), this.factoryKeys[layer].slice(seen)));
      if (!same(next, now[layer]) || (unsure && !this.sure[layer])) {
        if (layer === 0 && (next.filter((action) => action > 0).length < LEAST_KEYS || next[this.fnAt] !== this.factoryKeys[0][this.fnAt])) throw new DeviceError('errorBlocked', 'too few keys');
        await this.link.write(WRITE.KEYS, encodeActions(next), layer);
        this.#remember({ sentKeys: this.keys.map((actions, i) => (i === layer ? next : actions)) });
        const read = await this.#layer(layer);
        if (!same(read, next.slice(0, read.length))) throw new DeviceError('errorVerify');
        this.keys = this.sentKeys;
        this.sure[layer] = true;
      }
    }
  }

  /**
   * Back to how it left the factory. The keyboard has an order for this, but it
   * ignores it, so everything is written and looked at again.
   */
  async reset(onProgress = () => {}) {
    const before = await this.#settings();
    this.#keepOriginal(before);
    onProgress(0.2);
    // Everything that is not sure is written, even if it looks the same.
    const now = (this.keys ?? await this.#keys()).map((layer) => layer.map(() => 0));
    await this.#writeKeys(this.factoryKeys, now);
    onProgress(0.6);
    await this.link.write(WRITE.COLORS, FACTORY_TABLE);
    this.#remember({ table: FACTORY_TABLE });
    await this.link.write(WRITE.PAINT, encodePaint(this.keyboard.factoryPaint));
    this.#remember({ sentPaint: this.keyboard.factoryPaint });
    onProgress(0.8);
    await this.#write(withFactory(before), before);
    this.wasReset = false;
    onProgress(1);
    return this.#snapshot(this.last);
  }

  /**
   * Make the keyboard match a setup. The keys go first, then the colors and the settings that
   * show them last. These are read again to make sure they stayed.
   */
  async apply(setup, onProgress = () => {}) {
    const start = performance.now();
    const snapshot = await this.#apply(setup, onProgress);
    /** Milliseconds that the last one took, for the report. */
    this.applied = Math.round(performance.now() - start);
    return snapshot;
  }

  /** The steps of `apply`. */
  async #apply({ keymap, lighting, paint }, onProgress) {
    if (!S98_CHOICES.includes(lighting.effect) && !effectAt(lighting.effect).many) throw new DeviceError('errorBlocked', `effect ${lighting.effect}`);
    const before = await this.#settings();
    const table = this.table;
    const next = encodeLights(before, lighting, table);
    // Reading the keys is the slowest part, so only when they are going to change.
    let now = this.keys ?? await this.#keys();
    let keys = this.#actions(keymap, now);
    if (!keys.every((layer, i) => same(layer, now[i]))) {
      now = await this.#keys();
      keys = this.#actions(keymap, now);
    }
    this.#keepOriginal(before);
    onProgress(0.2);
    await this.#writeKeys(keys, now);
    onProgress(0.4);
    // Nobody can tell if it still has the last ones, so they are always sent.
    if (lighting.effect === S98_PAINT && paint) {
      await this.link.write(WRITE.PAINT, encodePaint(paint));
      this.#remember({ sentPaint: [...paint] });
    }
    onProgress(0.5);
    // And for the colors of an effect: this also brings them back if they were lost.
    if (next.own) {
      await this.link.write(WRITE.COLORS, next.table);
      this.#remember({ table: next.table });
    }
    onProgress(0.7);
    await this.#write(next.settings, before);
    onProgress(1);
    return this.#snapshot(next.settings);
  }
}
