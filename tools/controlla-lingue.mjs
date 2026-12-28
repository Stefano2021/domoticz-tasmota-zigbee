/*
 * Controlla le traduzioni di web/sorgenti/lingue:
 *   - ogni lingua ha gli stessi testi e le stesse parti variabili {0}, {1}...
 *   - i testi italiani dei sorgenti hanno una traduzione
 *
 * Uso:  cd tools && npm run lingue
 * Un testo si riconosce come italiano da accenti e parole comuni: una parola sola può sfuggire.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'espree';

const sources = path.join(path.dirname(fileURLToPath(import.meta.url)), '../web/sorgenti');
const ITALIAN =
  /[àèéìòù]|(^|\s)(il|lo|la|i|gli|le|di|del|della|dei|un|una|non|per|con|che|al|nel|sul|dal|da|si|su|ogni|nessun|nessuna|dispositivo|dispositivi|programma)(\s|$)/i;

/** Pezzi di frasi composte nel codice: la frase intera è già tra le traduzioni. */
const COMPOSED = [
  'di',
  'i',
  'di “',
  'dispositivi',
  'Scollega da',
  'A 1 dispositivo',
  '7 verrà chiesto di uscire dal gruppo.',
  '. Più di uno: separati da virgola',
];

const languages = Object.fromEntries(
  fs
    .readdirSync(path.join(sources, 'lingue'))
    .map((name) => [
      path.basename(name, '.json'),
      JSON.parse(fs.readFileSync(path.join(sources, 'lingue', name))),
    ]),
);
const placeholders = (text) => [...new Set(text.match(/\{\d\}/g) || [])].sort().join();
const allTexts = new Set(Object.values(languages).flatMap((texts) => Object.keys(texts)));
const problems = [];

for (const [code, texts] of Object.entries(languages)) {
  for (const text of allTexts) {
    if (!(text in texts)) {
      problems.push(`${code}: manca "${text}"`);
    } else if (placeholders(text) !== placeholders(texts[text])) {
      problems.push(`${code}: parti variabili diverse in "${text}"`);
    }
  }
}

/** Testi con parti variabili, come espressioni regolari. */
const patterns = [...allTexts]
  .filter((text) => text.includes('{0}') && text.replace(/\{\d\}|\W/g, '').length > 1)
  .map(
    (text) =>
      new RegExp(
        '^' +
          text
            .split(/\{\d\}/)
            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('(.*?)') +
          '$',
      ),
  );

/** Frammenti di testo contenuti in una stringa o in un modello HTML. */
function textsOf(html) {
  const attributes = [...html.matchAll(/(?:title|placeholder|aria-label|label)="([^"]*)"/g)].map(
    (match) => match[1],
  );
  const withoutCode = html.replace(/<code[^>]*>[^]*?<\/code>/g, '<x>').replace(/^[^<]*="[^<>]*>/, '');
  const texts = /<\w|\w>/.test(html) ? withoutCode.split(/<[^>]*>/) : [html];
  return [...texts, ...attributes].map((text) => text.replace(/\s+/g, ' ').trim());
}

/** Visita il codice e controlla ogni stringa. */
function visit(node, file) {
  if (!node || typeof node !== 'object') {
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((child) => visit(child, file));
    return;
  }
  let content = '';
  if (node.type === 'Literal' && typeof node.value === 'string') {
    content = node.value;
  } else if (node.type === 'TemplateLiteral') {
    content = node.quasis.map((part) => part.value.cooked).join('7'); // 7 al posto delle parti variabili
  }
  for (const text of textsOf(content)) {
    const translated =
      allTexts.has(text) || COMPOSED.includes(text) || patterns.some((pattern) => pattern.test(text));
    if (!translated && ITALIAN.test(text) && !/[<>=;{]/.test(text)) {
      problems.push(`${file}: senza traduzione "${text}"`);
    }
  }
  Object.values(node).forEach((child) => visit(child, file));
}

for (const file of fs.readdirSync(path.join(sources, 'js'))) {
  if (!file.startsWith('01-')) {
    visit(parse(fs.readFileSync(path.join(sources, 'js', file), 'utf8'), { ecmaVersion: 'latest' }), file);
  }
}

console.log(
  [...new Set(problems)].join('\n') ||
    `Traduzioni complete: ${allTexts.size} testi, ${Object.keys(languages).join(', ')}`,
);
process.exit(problems.length ? 1 : 0);
