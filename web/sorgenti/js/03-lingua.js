/*
 * Traduzione della pagina.
 *
 * Nei sorgenti si scrive solo in italiano. Le altre lingue sono in web/sorgenti/lingue/<lingua>.json, dove la
 * chiave è il testo italiano così come appare nella pagina, e {0}, {1}... stanno al posto delle parti variabili:
 *   "Lettura {0} di {1}…": "Reading {0} of {1}…"
 * La traduzione avviene in updateHtml, sull'HTML già costruito. Un testo senza traduzione resta in italiano.
 * Il comando "npm run lingue" elenca i testi che mancano.
 */

/** Lingue disponibili: [nome, formato di numeri e ore]. */
const LANGUAGES = {
  it: ['Italiano', 'it-IT'],
  en: ['English', 'en-GB'],
  fr: ['Français', 'fr-FR'],
  de: ['Deutsch', 'de-DE'],
  es: ['Español', 'es-ES'],
};

/** Attributi HTML che contengono testo. */
const TEXT_ATTRIBUTES = ['title', 'placeholder', 'aria-label', 'alt', 'label'];

/** Parti della pagina da non tradurre: comandi, indirizzi, nomi tecnici. */
const NOT_TRANSLATED = 'code, pre, textarea, .mono';

const MAX_CACHED_TEXTS = 5000;

/** Lingua in uso; la prima volta quella del browser, oppure l'inglese. */
let language = storage.get('language', '') || navigator.language.slice(0, 2);
if (!LANGUAGES[language]) {
  language = 'en';
}

/** Traduzioni già trovate: testo -> traduzione. */
const translationCache = new Map();

/** Testi con parti variabili della lingua in uso, dal più preciso al più generico. */
let translationPatterns = [];

/** Nomi dati dall'utente: non si traducono, anche se coincidono con un testo della pagina. */
let userNames = new Set();

/** Raccoglie i nomi di dispositivi, uscite, gruppi e scene. */
function collectUserNames() {
  const devices = [...app.devices.values()];
  userNames = new Set([
    ...devices.flatMap((device) => [device.name, ...Object.values(device.names || {})]),
    ...Object.values(app.meta.groups).map((group) => group.name),
    ...Object.values(app.scenes).map((scene) => scene.name),
  ]);
}

/** Formato di numeri e ore della lingua in uso. */
const locale = () => LANGUAGES[language][1];

/** Prepara le traduzioni della lingua in uso. */
function loadLanguage() {
  const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fixedLength = (key) => key.replace(/\{\d\}/g, '').length;
  translationCache.clear();
  translationPatterns = Object.entries(TRANSLATIONS[language] || {})
    .filter(([key]) => key.includes('{0}'))
    .sort(([a], [b]) => fixedLength(b) - fixedLength(a))
    .map(([key, translation]) => ({
      regExp: new RegExp(
        '^' +
          key
            .split(/\{\d\}/)
            .map(escapeRegExp)
            .join('(.*?)') +
          '$',
      ),
      translation,
    }));
  document.documentElement.lang = language;
}

/** Cambia lingua e ridisegna tutta la pagina. */
function setLanguage(newLanguage) {
  language = newLanguage;
  storage.set('language', language);
  loadLanguage();
  $('#top').replaceChildren();
  $('#main').replaceChildren();
  draw();
}

/** Traduce un testo; gli spazi iniziali e finali restano. */
function translate(text) {
  if (
    language === 'it' ||
    userNames.has(text) ||
    !/\p{L}{2}/u.test(text) ||
    text.trimStart().startsWith('{')
  ) {
    return text;
  }
  let result = translationCache.get(text);
  if (result === undefined) {
    const [, before, content, after] = /^(\s*)([^]*?)(\s*)$/.exec(text);
    result = before + translateContent(content.replace(/\s+/g, ' ')) + after;
    if (translationCache.size > MAX_CACHED_TEXTS) {
      translationCache.clear();
    }
    translationCache.set(text, result);
  }
  return result;
}

/** Cerca il testo intero, poi tra quelli con parti variabili, infine pezzo per pezzo negli elenchi. */
function translateContent(text) {
  if (Object.hasOwn(TRANSLATIONS[language], text)) {
    return TRANSLATIONS[language][text];
  }
  for (const { regExp, translation } of translationPatterns) {
    const match = regExp.exec(text);
    if (match) {
      return translation.replace(/\{(\d)\}/g, (_, index) => translate(match[Number(index) + 1]));
    }
  }
  const parts = text.split(/(, | · |: )/);
  return parts.length > 1 ? parts.map((part) => translate(part)).join('') : text;
}

/** Traduce testi e attributi di un pezzo di pagina non ancora mostrato. */
function translateTree(root) {
  if (language === 'it') {
    return;
  }
  collectUserNames();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) =>
    node.nodeType === 1 && node.matches(NOT_TRANSLATED) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  );
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === 3) {
      node.nodeValue = translate(node.nodeValue);
      continue;
    }
    for (const name of TEXT_ATTRIBUTES) {
      if (node.hasAttribute(name)) {
        node.setAttribute(name, translate(node.getAttribute(name)));
      }
    }
  }
}

loadLanguage();
