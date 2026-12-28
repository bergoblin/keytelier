/**
 * On-screen preview of the keyboard's lighting effects.
 *
 * Every effect is a function that gives the color of one light at a moment in
 * time. They imitate the look of the firmware's effects; the timing on the
 * real keyboard can differ a little.
 *
 * @typedef {object} Light
 * @property {number} x Center of the key, in key units from the left.
 * @property {number} y Center of the key, in key units from the back.
 * @property {boolean} letter Letter, number or symbol key.
 * @property {number} at Place in the list of painted colors.
 * @property {number} [struck] Time of its last press.
 * @property {number} [times] How many times it was pressed.
 *
 * @typedef {object} Moment
 * @property {number} time Seconds, faster or slower with the chosen speed.
 * @property {number} turn Trips around the color wheel, at the firmware's own pace.
 * @property {number} hue From 0 to 1.
 * @property {number} saturation From 0 to 1.
 * @property {number} speed From 0 to 1.
 * @property {number[]|null} paint Colors of the keys.
 * @property {Array<{ x: number, y: number, age: number }>} presses
 */

const WIDTH = 16;
const TURN = Math.PI * 2;
/** What is left after taking the whole part out. */
const fraction = (n) => n - Math.floor(n);
/** Keep it between 0 and 1. */
const limit = (n) => Math.max(0, Math.min(1, n));
/** Up and down between 0 and 1, once per unit. */
const swing = (n) => 0.5 - 0.5 * Math.cos(n * TURN);
/** Distance between two points of a circle that is 1 long. */
const apart = (a, b) => Math.abs(fraction(a - b + 0.5) - 0.5);
/** Multiples of this one never settle into a pattern. */
const GOLDEN = (Math.sqrt(5) - 1) / 2;
/** The same number between 0 and 1 for the same seed, and a far one for the next. */
const chance = (seed) => fraction((seed + 0.37) ** 2 * GOLDEN);

/** @returns {[number, number, number]} Red, green and blue, from 0 to 255. */
export function hsv(hue, saturation, value) {
  const channel = (offset) => {
    const k = (offset + fraction(hue) * 6) % 6;
    return Math.round(255 * value * (1 - saturation * limit(Math.min(k, 4 - k))));
  };
  return [channel(5), channel(3), channel(1)];
}

/** Text such as "#ff8800". */
export const hexOf = (channels) => `#${channels.map((n) => n.toString(16).padStart(2, '0')).join('')}`;

/**
 * Hue and saturation, from 0 to 255, of a color such as "#ff8800". The
 * brightness is left out because the keyboard has its own control for it.
 *
 * @returns {[number, number]}
 */
export function toHueSaturation(hex) {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const most = Math.max(red, green, blue);
  const range = most - Math.min(red, green, blue);
  if (range === 0) return [0, 0];
  let sector = (red - green) / range + 4;
  if (most === red) sector = (green - blue) / range;
  else if (most === green) sector = (blue - red) / range + 2;
  return [Math.round(fraction(sector / 6) * 255), Math.round((range / most) * 255)];
}

/** Direction and distance of a key from the center. */
const polar = (light) => {
  const dx = light.x - WIDTH / 2;
  const dy = (light.y - 2.5) * 1.6;
  return { angle: Math.atan2(dy, dx) / TURN, distance: Math.hypot(dx, dy) / 9 };
};

/** Light left by recent key presses. `reach` measures how it spreads. */
const reactive = (reach, life = 1.3) => (light, m) => {
  // One that is over must not count: two values below zero would make light again.
  const value = m.presses.filter(({ age }) => age < life).reduce((best, press) => {
    const dx = Math.abs(light.x - press.x);
    const dy = Math.abs(light.y - press.y);
    return Math.max(best, reach(dx, dy, press.age) * (1 - press.age / life));
  }, 0);
  return hsv(m.hue, m.saturation, 0.05 + 0.95 * limit(value));
};
/** How each reactive effect spreads. This one is only the key. */
const single = (dx, dy) => Number(dx < 0.6 && dy < 0.6);
/** The key and the ones around it. */
const wide = (dx, dy) => 1 - Math.hypot(dx, dy) / 2.6;
/** Its row and its column. */
const cross = (dx, dy) => (dy < 0.6 ? 1 - dx / 6 : Number(dx < 0.6) * (1 - dy / 6));
/** A dot that runs along its row and its column. */
const nexus = (dx, dy, age) => (dx < 0.6 || dy < 0.6 ? 1 - Math.abs(dx + dy - age * 9) / 2 : 0);
/** A ring that grows. */
const ring = (dx, dy, age) => 1 - Math.abs(Math.hypot(dx, dy) - age * 7) / 1.4;

/** Rainbow whose hue depends on the position of the key. */
const rainbow = (position) => (light, m) => hsv(position(light, m) - m.turn, m.saturation, 1);
/** Rainbow ring that grows from each key press. */
const splash = (light, m) => {
  const value = m.presses.filter(({ age }) => age < 1.8).reduce((best, p) => Math.max(
    best,
    ring(Math.abs(light.x - p.x), Math.abs(light.y - p.y), p.age) * (1 - p.age / 1.8),
  ), 0);
  return hsv(light.x / WIDTH + m.time * 0.2, m.saturation, 0.05 + 0.95 * limit(value));
};

/** No light. */
const off = () => [0, 0, 0];
/** All the keys with the same color. */
const solid = (_light, m) => hsv(m.hue, m.saturation, 1);
const reactiveSingle = reactive(single);
const reactiveWide = reactive(wide);
const reactiveCross = reactive(cross);
const reactiveNexus = reactive(nexus);
const solidSplash = reactive(ring, 1.8);
/** A bright band that goes around. `change` is what fades out of it. */
const band = (position, change, width = 3.6) => (light, m) => {
  const strength = limit(1 - apart(position(light), m.turn) * width);
  return change === 'saturation'
    ? hsv(m.hue, m.saturation * strength, 1)
    : hsv(m.hue, m.saturation, 0.05 + 0.95 * strength);
};
/** Place of a key from left to right, from 0 to 1. */
const across = (light) => light.x / WIDTH;
/** Direction of a key from the center, in turns. */
const around = (light) => polar(light).angle;
/** The same, further around the further it is. */
const spiral = (light) => polar(light).angle + polar(light).distance;
/** Every key is lit, and now and then one of them changes. */
const drops = (randomHue) => (light, m) => {
  const seed = Math.floor(m.time * 0.9 + chance(light.x * 7 + light.y * 31) * 9) + light.x * 3 + light.y * 17;
  return randomHue
    ? hsv(chance(seed), 0.5 + 0.5 * chance(seed + 5), 1)
    : hsv(m.hue - Math.floor(chance(seed) * 3) / 8, m.saturation, 1);
};
/** Keys that light up at random. With a `direction`, they move that way. */
const pixels = (direction, ownColor = true) => (light, m) => {
  const step = Math.floor(m.time * 2.5);
  const seed = Math.floor(light.x) - step * direction + Math.floor(light.y) * 41 + (direction ? 0 : step * 13);
  const lit = chance(seed + 9) > 0.45 ? 1 : 0;
  return ownColor ? hsv(chance(seed), 1, lit) : hsv(m.hue, m.saturation, lit);
};

/**
 * Trips around the color wheel per second. QMK, the base of this firmware,
 * advances its clock by (speed / 4 + 1) / 256 steps each millisecond, and a
 * whole trip has 256 steps.
 *
 * @param {number} speed From 0 to 255.
 */
export const turnsPerSecond = (speed) => ((Math.floor(speed / 4) + 1) * 1000) / 65536;

/** Effects that choose their own colors and ignore the chosen one. */
const OWN_COLORS = new Set([12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 28, 29, 31, 32, 41, 42]);
/** Effects where the speed does nothing. */
const ONE_SPEED = new Set([31, 32]);
/**
 * Effects made of different hues. White has none, so with it they would be
 * plain white.
 */
const NEEDS_HUE = new Set([3, 4, 6, 8, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 25, 26, 27, 31, 34, 41, 42]);
/** Effects where the speed is not a speed, but how far the second color is from the first. */
const SPREADS = new Set([2, 3, 4]);

/** Name shown for each effect and how to draw it, by firmware number. */
export const EFFECTS = [
  { text: 'effectOff', draw: off, uses: [] },
  { text: 'effectSolid', draw: solid, uses: ['color', 'brightness'] },
  {
    text: 'effectZones',
    draw: (light, m) => hsv(light.letter ? m.hue : m.hue + m.speed, m.saturation, 1),
    uses: ['color', 'speed', 'brightness'],
  },
  { name: 'Gradient Up Down', draw: (light, m) => hsv(m.hue + (light.y / 5) * m.speed * 0.8, m.saturation, 1) },
  { name: 'Gradient Left Right', draw: (light, m) => hsv(m.hue + across(light) * m.speed * 0.8, m.saturation, 1) },
  { text: 'effectBreathing', draw: (_light, m) => hsv(m.hue, m.saturation, Math.abs(Math.sin(m.turn * Math.PI))) },
  { text: 'effectBand', draw: band(across, 'saturation', 8) },
  { name: 'Band Brightness', draw: band(across, 'value', 8) },
  { name: 'Band Pinwheel', draw: band(around, 'saturation') },
  { name: 'Band Pinwheel Brightness', draw: band(around, 'value') },
  { name: 'Band Spiral', draw: band(spiral, 'saturation') },
  { name: 'Band Spiral Brightness', draw: band(spiral, 'value') },
  { text: 'effectCycle', draw: (_light, m) => hsv(m.turn, m.saturation, 1) },
  { text: 'effectRainbow', draw: rainbow(across) },
  { name: 'Rainbow Up Down', draw: rainbow((light) => light.y / 5) },
  { name: 'Rainbow Chevron', draw: rainbow((light) => across(light) + Math.abs(light.y - 2.5) / 10) },
  { name: 'Rainbow Out In', draw: rainbow((light) => polar(light).distance) },
  { name: 'Rainbow Out In Dual', draw: rainbow((light) => Math.abs(Math.abs(light.x - 8) - 4) / 5 + Math.abs(light.y - 2.5) / 5) },
  { text: 'effectPinwheel', draw: rainbow(around) },
  { text: 'effectSpiral', draw: rainbow(spiral) },
  { name: 'Dual Beacon', draw: (light, m) => hsv(m.hue + 0.12 * Math.sin((around(light) * 2 - m.time * 0.3) * TURN), m.saturation, 1) },
  { name: 'Rainbow Beacon', draw: rainbow((light, m) => 0.5 * Math.sin((around(light) - m.turn) * TURN)) },
  { name: 'Rainbow Pinwheels', draw: rainbow((light) => around({ ...light, x: light.x < 8 ? light.x + 4 : light.x - 4 })) },
  { text: 'effectRain', draw: drops(false) },
  { name: 'Jellybean Raindrops', draw: drops(true) },
  { name: 'Hue Breathing', draw: (_light, m) => hsv(m.hue + 0.08 * swing(m.time * 0.3), m.saturation, 1) },
  { name: 'Hue Pendulum', draw: (light, m) => hsv(m.hue + 0.1 * apart(across(light), swing(m.time * 0.15)) * 2, m.saturation, 1) },
  { name: 'Hue Wave', draw: (light, m) => hsv(m.hue + 0.1 * swing(across(light) - m.time * 0.3), m.saturation, 1) },
  { name: 'Pixel Rain', draw: pixels(0) },
  { name: 'Pixel Flow', draw: pixels(1) },
  { name: 'Pixel Fractal', draw: (light, m) => pixels(1, false)({ ...light, x: Math.abs(light.x - 8) }, m) },
  {
    name: 'Typing Heatmap',
    draw: (light, m) => {
      const heat = limit(m.presses.reduce((sum, p) => sum
        + Math.max(0, 1 - Math.hypot(light.x - p.x, light.y - p.y) / 2.2) * (1 - p.age / 1.8), 0));
      return hsv(0.66 * (1 - heat), 1, 0.05 + 0.95 * heat);
    },
    reacts: true,
  },
  {
    text: 'effectDigitalRain',
    draw: (light, m) => {
      const column = Math.floor(light.x);
      const head = fraction(m.time * (0.3 + 0.3 * chance(column)) + chance(column + 40)) * 9 - 1;
      const tail = head - light.y;
      if (tail < 0 || tail > 4) return [0, 12, 4];
      return tail < 0.6 ? [190, 255, 205] : hsv(0.38, 0.8, 1 - tail / 4.3);
    },
  },
  { text: 'effectReactive', draw: reactiveSingle, reacts: true },
  { name: 'Reactive', draw: reactiveSingle, reacts: true },
  { name: 'Reactive Wide', draw: reactiveWide, reacts: true },
  { name: 'Reactive Multiwide', draw: reactiveWide, reacts: true },
  { name: 'Reactive Cross', draw: reactiveCross, reacts: true },
  { name: 'Reactive Multicross', draw: reactiveCross, reacts: true },
  { name: 'Reactive Nexus', draw: reactiveNexus, reacts: true },
  { name: 'Reactive Multinexus', draw: reactiveNexus, reacts: true },
  { name: 'Splash', draw: splash, reacts: true },
  { name: 'Multisplash', draw: splash, reacts: true },
  { text: 'effectRipple', draw: solidSplash, reacts: true },
  { name: 'Solid Multisplash', draw: solidSplash, reacts: true },
  { text: 'effectOff', draw: off, uses: [] },
  {
    text: 'effectPaint',
    draw: (light, m) => {
      const color = m.paint?.[light.at] ?? 0xffffff;
      return [color >> 16, (color >> 8) & 0xff, color & 0xff];
    },
    uses: ['brightness'],
  },
].map((effect, number) => ({
  uses: ['color', 'speed', 'brightness'].filter((field) => !(field === 'color' && OWN_COLORS.has(number)) && !(field === 'speed' && ONE_SPEED.has(number))),
  needsHue: NEEDS_HUE.has(number),
  spreads: SPREADS.has(number),
  reacts: false,
  ...effect,
}));

/* ---------- S98 ---------- */

/**
 * The effects of the S98 have the numbers from 100 on, so that a profile never
 * takes them for the ones above. The same effect with many colors at once,
 * instead of the chosen one, is 20 further.
 */
export const S98_FIRST = 100;
export const S98_MANY = 20;
export const S98_PAINT = 118;

/** Part of its round during which Snake keeps a key lit, and when it is dark again. */
const LIT = 0.24;
const FADED = 0.34;
/**
 * It goes along the rows, one to the right and the next one to the left, and
 * comes back to the first. Measured on a real one, like the pace of the stream.
 */
const trail = (light, m) => {
  const row = light.row ?? Math.floor(light.y);
  const along = light.x / WIDTH;
  const age = m.time * 0.42 - (row + (row % 2 ? 1 - along : along)) / 6;
  const value = limit((FADED - fraction(age)) / (FADED - LIT));
  return hsv(m.many ? chance((light.at + 1) * 13 + Math.floor(age) * 7) : m.hue, m.saturation, value);
};
/**
 * It moves right. With many colors it is a rainbow. With one, that color gets
 * darker and lighter in waves. Both measured on videos of a real one.
 */
const stream = (light, m) => (m.many
  ? hsv(across(light) * 0.85 - m.turn * 0.82, 1, 1)
  : hsv(m.hue, m.saturation, 0.3 + 0.7 * swing(across(light) * 1.8 - m.turn * 1.39)));
/** How long Fading Trail keeps a pressed key dark, and how long it takes to return. */
const DARK = 0.6;
const RETURN = 0.15;
/**
 * Every key keeps a color of its own. A pressed one goes dark for about a
 * second, at the speed the keyboard comes with, and returns in another color.
 */
const trace = (light, m) => {
  const age = m.time - (light.struck ?? -Infinity);
  return hsv(chance((light.at + 1) * 13 + (light.times ?? 0) * 7), 1, age < 0 ? 1 : limit((age - DARK) / RETURN));
};
/** Every effect of the S98, in the order of the keyboard. */
const S98_LIST = [
  { text: 'effectOff', draw: off, uses: [] },
  { text: 'effectSolid', draw: solid, uses: ['color', 'brightness'] },
  { text: 'effectBreathing', draw: EFFECTS[5].draw },
  // The whole keyboard at once, from one hue to the next. Measured on a video of a real one.
  { text: 'effectRainbow', draw: (_light, m) => hsv(-m.turn * 0.6, 1, 1), uses: ['speed', 'brightness'] },
  { name: 'Flash Away', draw: reactiveCross, reacts: true },
  { name: 'Raindrops', draw: (light, m) => hsv(m.hue, m.saturation, limit(1 - fraction(m.time * 0.7 + chance(light.x * 7 + light.y * 31)) * 1.6)) },
  { name: 'Rainbow Wheel', draw: band(around, 'value', 2) },
  { text: 'effectRipple', draw: solidSplash, reacts: true },
  { name: 'Twinkling Stars', draw: (light, m) => hsv(m.hue, m.saturation, swing(m.time * 0.5 + chance(light.x * 13 + light.y * 5)) ** 3) },
  // The keyboard takes a single color for it too, but it looks like the solid one, so it is not offered.
  { name: 'Fading Trail', draw: trace, uses: ['speed', 'brightness'], fades: true },
  { name: 'Snake', draw: trail },
  { name: 'Neon Stream', draw: stream },
  { name: 'Reaction', draw: reactiveWide, reacts: true },
  { name: 'Sine Wave', draw: (light, m) => hsv(m.hue, m.saturation, limit(1.2 - Math.abs(light.y - 2.5 - 1.8 * Math.sin((across(light) - m.turn) * TURN * 1.5)))) },
  { name: 'Side Scan', draw: (light, m) => hsv(m.hue, m.saturation, limit(1 - Math.abs(across(light) - swing(m.time * 0.25)) * 6)) },
  { name: 'Windmill', draw: rainbow(around), uses: ['speed', 'brightness'] },
  { name: 'Waterfall', draw: rainbow((light) => light.y / 5), uses: ['speed', 'brightness'] },
  { name: 'Blossoming', draw: rainbow((light) => polar(light).distance), uses: ['speed', 'brightness'] },
  { text: 'effectPaint', draw: EFFECTS[46].draw, uses: ['brightness'] },
].map((effect) => ({
  uses: ['color', 'speed', 'brightness'], needsHue: false, spreads: false, reacts: false, ...effect,
})).map((effect) => (effect.uses.includes('speed') && !effect.uses.includes('color')
  // These choose their own colors, whatever color was in use before.
  ? { ...effect, draw: (light, m) => effect.draw(light, { ...m, saturation: 1 }) }
  : effect));
const S98_EFFECTS = new Map(S98_LIST.flatMap((effect, number) => [
  [S98_FIRST + number, effect],
  ...(effect.uses.includes('color') ? [[S98_FIRST + S98_MANY + number, {
    ...effect,
    many: true,
    uses: effect.uses.filter((field) => field !== 'color'),
    draw: (light, m) => effect.draw(light, { ...m, hue: across(light) + m.turn, saturation: 1, many: true }),
  }]] : []),
]));
/** The effect with one chosen color, for the same with many at once, and the other way around. */
export const plainEffect = (number) => (effectAt(number).many ? number - S98_MANY : number);

/**
 * Profiles from earlier versions may have the number of many colors in effects
 * that no longer have a choice of color.
 */
export const currentEffect = (number) => (S98_EFFECTS.has(number) || !S98_EFFECTS.has(number - S98_MANY) ? number : number - S98_MANY);

/** Numbers of the effects to choose from. */
export const S98_CHOICES = S98_LIST.map((_, number) => S98_FIRST + number);

/** Definition of an effect; unknown numbers are drawn as a solid color. */
export const effectAt = (number) => EFFECTS[number] ?? S98_EFFECTS.get(number)
  ?? { name: `#${number}`, draw: solid, uses: ['color', 'speed', 'brightness'], reacts: false, needsHue: false, spreads: false };

/** Least saturation with which hues can still be told apart. */
export const LEAST_SATURATION = 64;
const MIDDLE = 128;

/**
 * Lighting after choosing another effect. All of them share the same numbers,
 * so a value that made sense in one can leave the next one white, dark or with
 * the second color taken for a speed.
 */
export function withEffect(lighting, number) {
  const next = { ...lighting, effect: number };
  const effect = effectAt(number);
  if ((effect.needsHue || effect.spreads) && next.saturation < LEAST_SATURATION) next.saturation = 255;
  if (effect.spreads !== effectAt(lighting.effect).spreads || (effect.spreads && next.speed === 0)) next.speed = MIDDLE;
  if (effect.uses.includes('brightness') && next.brightness === 0) next.brightness = MIDDLE;
  return next;
}
