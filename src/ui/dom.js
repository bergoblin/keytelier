/**
 * Create an element. Text always goes in as text, never as HTML, so names
 * from a keyboard or from a file cannot inject anything into the page.
 *
 * @param {string} tag
 * @param {Record<string, any>} [props] `on*` functions, `dataset`, `style`
 *   (custom properties allowed) and plain attributes. False and null are skipped.
 * @param {...(Node|string|number|null|false|Array)} children
 */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'dataset') Object.assign(element.dataset, value);
    else if (name === 'style') Object.entries(value).forEach(([k, v]) => element.style.setProperty(k, v));
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

const SVG = 'http://www.w3.org/2000/svg';

/** Line icon drawn with one path. It takes the color of the text around it. */
export function icon(path, { size = 20, stroke = 2, box = '0 0 24 24', className = '' } = {}) {
  const svg = document.createElementNS(SVG, 'svg');
  const attributes = {
    viewBox: box, width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true', class: `icon ${className}`.trim(),
  };
  Object.entries(attributes).forEach(([name, value]) => svg.setAttribute(name, value));
  const line = document.createElementNS(SVG, 'path');
  line.setAttribute('d', path);
  svg.append(line);
  return svg;
}

/** Drawn for this app on a grid of 24 by 24. */
export const ICONS = {
  cable: 'M4 15h4v5H4zM6 15V8a3 3 0 0 1 6 0v8a3 3 0 0 0 6 0V9M16 4h4v5h-4z',
  receiver: 'M8 5h8v8H8zM5 13h14v3a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z',
  sound: 'M4 9v6h4l5 4V5L8 9zM17 7l3-2M17 12h4M17 17l3 2',
  down: 'M6 9l6 6 6-6',
  several: 'M3 4h7v7H3zM14 4h7v7h-7zM3 14h7v7H3zM14 17.5l2.5 2.5 5-5',
  plug: 'M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4',
  gear: 'M10.6 2.8h2.8l.6 2.7 1.9.8 2.4-1.5 2 2-1.5 2.4.8 1.9 2.7.6v2.8l-2.7.6-.8 1.9 1.5 2.4-2 2-2.4-1.5-1.9.8-.6 2.7h-2.8l-.6-2.7-1.9-.8-2.4 1.5-2-2 1.5-2.4-.8-1.9-2.7-.6v-2.8l2.7-.6.8-1.9-1.5-2.4 2-2 2.4 1.5 1.9-.8zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  key: 'M4 4h16v16H4zM8 7h8v8H8z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.7c.8.7 1.3 1.5 1.3 2.3h5c0-.8.5-1.6 1.3-2.3A6 6 0 0 0 12 3z',
  backup: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5M12 8v4.5l3 1.8',
  reload: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v4.5h-4.5',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M18 10h.01M7 14h10',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  undo: 'M4 5v5h5M4.5 10a8 8 0 1 1-.5 5',
  off: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.7 5.7l12.6 12.6',
  brush: 'M15 4l5 5-8.5 8.5-5-5zM6.5 12.5C4 13.5 5 18 3 20c3 .5 7.5 0 8.5-2.5',
  pencil: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM14 6.5l3.5 3.5',
  back: 'M8.5 4.5 3.5 9.5l5 5M4 9.5h9.5a5 5 0 0 1 0 10H7',
  forward: 'M15.5 4.5l5 5-5 5M20 9.5h-9.5a5 5 0 0 0 0 10H17',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  compare: 'M4 7h13M13 3l4 4-4 4M20 17H7M11 13l-4 4 4 4',
  sheet: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  battery: 'M3 8h15v8H3zM21 11v2M11 9.5 8.5 12.5h4L10 15',
  close: 'M6 6l12 12M18 6 6 18',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  screen: 'M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6zM9 10v4h3',
  letter: 'M5 20 12 4l7 16M8 14h8',
  lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6z',
};
