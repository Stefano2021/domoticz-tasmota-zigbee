/*
 * Funzioni di uso generale: testo, numeri, date, salvataggi nel browser, attese.
 */

/** Toglie spazi e caratteri nulli che alcuni dispositivi aggiungono ai nomi. */
const cleanText = (s) =>
  String(s ?? '')
    .replace(/\0/g, '')
    .trim();

/** Numero in 4 cifre esadecimali, senza 0x. */
const hex4 = (v) => (+v).toString(16).toUpperCase().padStart(4, '0');

/** Numero in 2 cifre esadecimali, senza 0x. */
const hex2 = (v) => (+v).toString(16).toUpperCase().padStart(2, '0');

/** Primo elemento della pagina che corrisponde al selettore CSS. */
const $ = (s) => document.querySelector(s);

/** Rende sicuro un testo da inserire nell'HTML. Va usata per ogni valore che arriva da fuori. */
const escapeHtml = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  );

/** Impostazioni salvate nel browser (localStorage), con prefisso "tzb.". */
const storage = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('tzb.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('tzb.' + k, JSON.stringify(v));
    } catch {}
  },
};

/** Numero in esadecimale con 0x, per esempio 0x1A2B. */
const toHex = (n, l = 4) => '0x' + (+n).toString(16).toUpperCase().padStart(l, '0');

/** Normalizza un indirizzo breve Zigbee (0x1A2B); null se non è valido. */
const toShortAddress = (v) => {
  const m = /^0x([0-9a-f]{1,4})$/i.exec(String(v));
  return m ? toHex(parseInt(m[1], 16)) : null;
};

/** Numero scritto all'italiana, con al massimo d decimali. */
const formatNumber = (v, d) =>
  typeof v === 'number'
    ? v.toLocaleString(locale(), {
        maximumFractionDigits: d ?? 2,
      })
    : v;

/** Vero per un oggetto che non è un array. */
const isObject = (o) => o && typeof o === 'object' && !Array.isArray(o);

/** Tempo trascorso in parole: "5 min fa". */
function timeAgo(ms) {
  if (!ms) {
    return 'mai';
  }
  const seconds = Math.max(0, (Date.now() - ms) / 1000);
  return seconds < 5
    ? 'adesso'
    : seconds < 60
      ? Math.floor(seconds) + ' s fa'
      : seconds < 3600
        ? Math.floor(seconds / 60) + ' min fa'
        : seconds < 86400
          ? Math.floor(seconds / 3600) + ' h fa'
          : Math.floor(seconds / 86400) + ' g fa';
}

/** Data di oggi come AAAA-MM-GG. */
const todayIso = (n = new Date()) =>
  `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;

/** Attende i millisecondi indicati. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Attende che la condizione diventi vera; restituisce false se scade il tempo. */
const waitUntil = async (condition, ms) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (condition()) {
      return true;
    }
    await sleep(60);
  }
  return !!condition();
};

/** Accorcia un testo a n caratteri. */
const truncate = (x, n) => (x.length > n ? x.slice(0, n - 1) + '…' : x);
