/*
 * Aggiornamento della pagina: confronta l'HTML nuovo con quello presente e cambia solo le differenze,
 * senza perdere fuoco, testo in digitazione e cursori in uso.
 */

/** Disegni SVG delle icone. */
const ICON_PATHS = {
  light:
    '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5.9 1 .9 1.7h5.4c0-.7.3-1.2.9-1.7A6 6 0 0 0 12 3z"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  switch: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 12h16M12 6v3"/>',
  climate: '<path d="M14 14.5V5a2.5 2.5 0 0 0-5 0v9.500a4.500 4.500 0 1 0 5 0zM11.500 9v8"/>',
  contact: '<path d="M5 21V4a1 1 0 0 1 1-1h9v18M3 21h18M15 6l4 2v13M12 12h.01"/>',
  motion:
    '<circle cx="13" cy="4.500" r="1.500"/><path d="M8 11l3-3 3 1 1 3 3 1M11 8l-1 6 3 2 1 5M10 14l-3 6"/>',
  water: '<path d="M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z"/>',
  alarm: '<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>',
  remote:
    '<rect x="7" y="2" width="10" height="20" rx="3"/><circle cx="12" cy="8" r="2"/><path d="M10.500 14h3M10.500 17h3"/>',
  shutter: '<path d="M4 4h16M5 4v16M19 4v16M5 8h14M5 12h14M5 16h14"/>',
  thermostat: '<circle cx="12" cy="12" r="9"/><path d="M12 12l3.500-3.500M7 16a6.500 6.500 0 1 1 10 0"/>',
  other:
    '<path d="M12 2.500l8.200 4.750v9.500L12 21.500l-8.200-4.750v-9.500z"/><circle cx="12" cy="12" r="2.500"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.300 6.300M20 4v7h-7"/>',
  theme: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
};

/** Icona SVG per nome. */
const icon = (n) =>
  `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[n] || ICON_PATHS.other}</svg>`;

/**
 * Vero mentre l'utente tiene premuto il mouse o il dito: non si spostano i cursori che sta usando.
 * Aggiornamento del DOM senza perdere fuoco, testo in digitazione e cursori in uso
 */
let pointerDown = false;

addEventListener('pointerdown', () => (pointerDown = true), true);

for (const e of ['pointerup', 'pointercancel']) {
  addEventListener(e, () => setTimeout(() => (pointerDown = false), 0), true);
}

/** Porta il contenuto dell'elemento all'HTML indicato. */
function updateHtml(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  translateTree(t.content);
  syncChildren(el, t.content);
}

/** Allinea i figli di un elemento; data-k identifica quelli che possono cambiare posizione. */
function syncChildren(target, source) {
  const keyed = {};
  for (const child of target.children) {
    if (child.dataset.k) {
      keyed[child.dataset.k] = child;
    }
  }
  let current = target.firstChild;
  for (const wanted of [...source.childNodes]) {
    const key = wanted.dataset?.k;
    let match = null;
    if (key) {
      match = keyed[key];
      if (match && match.nodeName !== wanted.nodeName) {
        match = null;
      }
    } else if (current && !current.dataset?.k && current.nodeName === wanted.nodeName) {
      match = current;
    }
    if (!match) {
      target.insertBefore(wanted, current);
      continue;
    }
    if (match === current) {
      current = current.nextSibling;
    } else {
      target.insertBefore(match, current);
    }
    syncElement(match, wanted);
  }
  while (current) {
    const next = current.nextSibling;
    current.remove();
    current = next;
  }
}

/** Allinea attributi e valore di un singolo elemento. data-live = il valore segue lo stato; data-keep = non toccare. */
function syncElement(target, source) {
  if (target.nodeType !== 1) {
    if (target.nodeValue !== source.nodeValue) {
      target.nodeValue = source.nodeValue;
    }
    return;
  }
  if (target.dataset.keep) {
    return;
  }
  for (const attribute of [...target.attributes]) {
    if (!source.hasAttribute(attribute.name) && attribute.name !== 'open') {
      target.removeAttribute(attribute.name);
    }
  }
  for (const attribute of source.attributes) {
    if (target.getAttribute(attribute.name) !== attribute.value) {
      target.setAttribute(attribute.name, attribute.value);
    }
  }
  const focused = target === document.activeElement;
  if (target.nodeName === 'INPUT') {
    const inputType = target.type;
    if (inputType === 'checkbox' || inputType === 'radio') {
      if (target.dataset.live) {
        target.checked = source.hasAttribute('checked');
      }
    } else if (
      source.hasAttribute('value') &&
      target.dataset.live &&
      !(focused && (pointerDown || !/range|color/.test(inputType)))
    ) {
      target.value = source.getAttribute('value');
    }
    return;
  }
  if (target.nodeName === 'TEXTAREA') {
    return;
  }
  syncChildren(target, source);
  if (target.nodeName === 'SELECT' && target.dataset.live && !focused) {
    const selected = source.querySelector('option[selected]');
    if (selected) {
      target.value = selected.value;
    }
  }
}
