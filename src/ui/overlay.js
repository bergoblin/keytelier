import { h } from './dom.js';

/** A panel over the page. It closes with Escape or with a click outside, and keeps the focus inside. */
export function overlay({ className, label, onClose }, ...content) {
  const panel = h('section', { class: className, role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, ...content);
  return h('div', {
    class: 'veil',
    onclick: (event) => { if (event.target === event.currentTarget) onClose(); },
    onkeydown: (event) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab') return;
      const fields = [...panel.querySelectorAll('select, input, button:not(:disabled)')];
      const edge = event.shiftKey ? fields[0] : fields.at(-1);
      if (document.activeElement === edge) {
        event.preventDefault();
        (event.shiftKey ? fields.at(-1) : fields[0]).focus();
      }
    },
  }, panel);
}

/**
 * Short list of actions next to the button that opens it. The browser closes
 * it with Escape or with a click anywhere else.
 *
 * @param {Element} anchor
 * @param {Array<{ id: string, text: string, picture: Node, run: () => void, danger?: boolean }>} items
 */
export function openMenu(anchor, items) {
  const menu = h('div', { class: 'menu', popover: 'auto', id: 'menu' }, items.map(({ id, text, picture, run, danger }) => h('button', {
    type: 'button', id: `menu-${id}`, class: danger ? 'danger' : null, onclick: () => { menu.hidePopover(); run(); },
  }, picture, text)));
  menu.addEventListener('toggle', (event) => { if (event.newState === 'closed') menu.remove(); });
  document.body.append(menu);
  menu.showPopover();
  const from = anchor.getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const left = document.documentElement.dir === 'rtl' ? from.left : from.right - width;
  const below = from.bottom + 4;
  menu.style.left = `${Math.max(8, Math.min(left, innerWidth - width - 8))}px`;
  menu.style.top = `${below + height > innerHeight - 8 ? Math.max(8, from.top - height - 4) : below}px`;
  menu.querySelector('button').focus();
}
