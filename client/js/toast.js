import { h, ICONS } from './format.js';

function getRegion() {
  let region = document.getElementById('toast-region');
  if (!region) {
    region = h('div', { id: 'toast-region', class: 'toast-region', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(region);
  }
  return region;
}

export function showToast(message, type = 'success') {
  const region = getRegion();
  const toast = h(
    'div',
    { class: `toast${type === 'error' ? ' toast--error' : ''}` },
    h('span', { html: type === 'error' ? ICONS.alert : ICONS.check }),
    h('span', {}, message),
  );
  region.appendChild(toast);
  if (region.children.length > 3) region.firstElementChild.remove();
  setTimeout(() => {
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 260);
  }, 3200);
}
