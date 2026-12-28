/*
 * Prova le lingue: apre tutte le pagine della demo in ogni lingua e cerca testi rimasti in italiano,
 * poi controlla la scelta della lingua e i numeri.
 *
 * Uso:  cd tools && npm run pagina && node test/prova-lingue.cjs
 */
const path = require('path');
const { chromium } = require('playwright');

const PAGE = 'file://' + path.resolve(__dirname, '../../web/tasmota-zigbee.html');
const IMAGES = path.join(__dirname, 'immagini');
const PAGES = [
  'dispositivi',
  'dashboard',
  'crono',
  'gruppi',
  'scene',
  'mappa',
  'comandi',
  'log',
  'impostazioni',
  'catalogo',
];
const DEVICES = ['0xECD0', '0x71AA', '0x2916', '0x1831', '0x2773'];

let failed = 0;
function check(name, passed, detail = '') {
  if (!passed) {
    failed++;
  }
  console.log(passed ? 'ok  ' : 'FAIL', name, passed ? '' : detail);
}

/** Eseguita nella pagina: testi visibili rimasti in italiano. */
function findItalian() {
  // parole che esistono solo nei testi italiani, non nelle loro traduzioni né nei nomi dei dispositivi
  const words = (texts) =>
    new Set(
      texts
        .join(' ')
        .toLowerCase()
        .match(/\p{L}{4,}/gu) || [],
    );
  const names = deviceList().map((device) => deviceLabel(device));
  const technical = ['dimmer', 'identify'];
  const foreign = words([...technical, ...Object.values(TRANSLATIONS[language]), ...names]);
  const italianWords = words(Object.keys(TRANSLATIONS[language])).difference(foreign);
  const common =
    /[àèéìòù]|\b(il|gli|della|dei|una|non|che|nel|sul|ogni|nessun|nessuna|dispositivo|dispositivi)\b/i;
  const found = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    const text = walker.currentNode.nodeValue.replace(/\s+/g, ' ').trim();
    if (!text || parent.closest('script, style, code, pre, textarea, .mono, .log, .language')) {
      continue;
    }
    const hasItalianWord = !words([text]).isDisjointFrom(italianWords);
    if (hasItalianWord || (language === 'en' && common.test(text))) {
      found.push(text);
    }
  }
  return [...new Set(found)];
}

async function main() {
  require('fs').mkdirSync(IMAGES, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const errors = [];

  /** Apre la demo con un browser in una certa lingua. */
  async function openDemo(locale) {
    const context = await browser.newContext({ locale, viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(PAGE);
    return page;
  }

  for (const [locale, expected, login] of [
    ['en-US', 'en', 'Connect'],
    ['fr-CA', 'fr', 'Connecter'],
    ['de-AT', 'de', 'Verbinden'],
    ['es-MX', 'es', 'Conectar'],
  ]) {
    const page = await openDemo(locale);
    check(`${expected}: lingua del browser`, (await page.evaluate(() => language)) === expected);
    check(`${expected}: accesso`, (await page.locator('form .btn.p').first().innerText()) === login);
    const leftovers = new Set(await page.evaluate(findItalian));
    await page.click('[data-a=demo]');
    await page.waitForTimeout(2500);
    const visit = async (hash) => {
      await page.evaluate((h) => (location.hash = h), hash);
      await page.waitForTimeout(250);
      (await page.evaluate(findItalian)).forEach((text) => leftovers.add(`${hash}: ${text}`));
    };
    for (const name of PAGES) {
      await visit('#/' + name);
      if (name === 'dispositivi' || name === 'scene' || name === 'impostazioni') {
        await page.screenshot({ path: path.join(IMAGES, `lingua-${expected}-${name}.png`) });
      }
    }
    const tabs = await page.evaluate(() => Object.keys(deviceTabs));
    for (const id of DEVICES) {
      for (const tab of tabs) {
        await visit(`#/d/${id}/${tab}`);
      }
    }
    // moduli di tutti i comandi
    await visit('#/comandi');
    for (const id of await page.evaluate(() => Object.keys(TASMOTA_COMMANDS))) {
      await page.evaluate((x) => {
        selectCommand(x);
        draw();
      }, id);
      await page.waitForTimeout(20);
      (await page.evaluate(findItalian)).forEach((text) => leftovers.add(`${id}: ${text}`));
    }
    check(`${expected}: nessun testo in italiano`, !leftovers.size, [...leftovers].join('\n'));
    await page.setViewportSize({ width: 390, height: 800 });
    const wide = [];
    for (const name of PAGES) {
      await visit('#/' + name);
      if ((await page.evaluate(() => document.documentElement.scrollWidth)) > 390) {
        wide.push(name);
      }
    }
    check(`${expected}: schermo stretto`, !wide.length, wide.join());
    await page.context().close();
  }

  const other = await openDemo('pl-PL');
  check('lingua non disponibile: inglese', (await other.evaluate(() => language)) === 'en');

  const page = await openDemo('it-IT');
  check('italiano', (await page.locator('form .btn.p').first().innerText()) === 'Collega');
  await page.click('[data-a=demo]');
  await page.waitForTimeout(2500);
  await page.selectOption('header .language, #top .language', 'de');
  await page.waitForTimeout(300);
  check(
    'cambio di lingua',
    /Geräte/.test(await page.innerText('#top')) &&
      (await page.evaluate(() => document.documentElement.lang)) === 'de',
  );
  check('nomi dei dispositivi intatti', /Lampada studio[^]*Perdita acqua/.test(await page.innerText('main')));
  await page.evaluate(() => toast('Lettura richiesta'));
  check('messaggi', /Lesen angefordert/.test(await page.innerText('#toasts')));
  await page.reload();
  check('lingua ricordata', (await page.evaluate(() => language)) === 'de');
  await page.evaluate(() => setLanguage('en'));
  check('numeri', (await page.evaluate(() => formatNumber(21.5))) === '21.5');
  await page.evaluate(() => setLanguage('it'));
  check('ritorno all’italiano', (await page.evaluate(() => formatNumber(21.5))) === '21,5');
  check(
    'parole riservate',
    (await page.evaluate(() => {
      setLanguage('en');
      return translate('constructor') + translate('toString');
    })) === 'constructortoString',
  );
  check('nessun errore nella pagina', !errors.length, errors.join('\n'));
  await browser.close();
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error('FAIL', error);
  process.exit(1);
});
