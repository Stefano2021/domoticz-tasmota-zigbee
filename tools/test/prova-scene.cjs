/*
 * Prova le scene nella demo: creazione dallo stato attuale e con valori scelti, richiamo, dispositivi
 * che non hanno le scene, lettura dai dispositivi, eliminazione.
 *
 * Uso:  cd tools && npm run pagina && node test/prova-scene.cjs
 */
const path = require('path');
const { chromium } = require('playwright');

const PAGE = 'file://' + path.resolve(__dirname, '../../web/tasmota-zigbee.html');
const IMAGES = path.join(__dirname, 'immagini');
const LAMP = '0xECD0'; // bianco regolabile
const STRIP = '0x5ADF'; // colore, endpoint 11
const PLUG = '0x8959'; // senza cluster delle scene
const SHUTTER = '0x4C21';
const SCENE_NAME = 'Sera <b>'; // con un tag, per controllare che resti testo

let failed = 0;
function check(name, passed, detail = '') {
  if (!passed) {
    failed++;
  }
  console.log(passed ? 'ok  ' : 'FAIL', name, passed ? '' : detail);
}

async function main() {
  require('fs').mkdirSync(IMAGES, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await browser.newPage({ locale: 'it-IT', viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));

  const wait = (ms) => page.waitForTimeout(ms);
  const open = async (hash) => {
    await page.evaluate((h) => (location.hash = h), hash);
    await wait(300);
  };
  const jobDone = async () => {
    await wait(200);
    await page.waitForFunction(() => !app.sceneJob, null, { timeout: 90000 });
    await wait(200);
  };
  const shot = (name) => page.screenshot({ path: path.join(IMAGES, `scene-${name}.png`), fullPage: true });
  const card = (name) => page.locator('article', { hasText: name });
  const values = (id) => page.evaluate((x) => ({ ...app.devices.get(x).values }), id);
  const setLamp = (dimmer) =>
    page.evaluate(([x, v]) => sendUserCommand('ZbSend', { Device: x, Send: { Dimmer: v } }), [LAMP, dimmer]);
  const sent = () =>
    page.evaluate(() => app.log.filter((x) => x.dir === '→' && /ZbSend/.test(x.t)).map((x) => x.p));
  const clearLog = () => page.evaluate(() => (app.log = []));

  await page.goto(PAGE);
  await page.click('text=Prova con dati simulati');
  await wait(2500);

  await open('#/scene');
  check('senza gruppi si viene guidati', /Serve un gruppo|Nessuna scena/.test(await page.innerText('main')));
  await open('#/gruppi');
  await page.click('text=Leggi i gruppi');
  await wait(2500);
  await page.locator('article select').first().selectOption(PLUG);
  await wait(500);
  await page.locator('article select').first().selectOption(SHUTTER);
  await wait(900);

  // scena dallo stato attuale
  await open('#/scene');
  await page.click('text=Nuova scena');
  await shot('nuova');
  await page.fill('dialog [name=sceneName]', SCENE_NAME);
  await page.click('dialog .btn.p');
  await jobDone();
  const evening = await page.evaluate(() => app.scenes['100-1']);
  check(
    'salvata in 3 dispositivi su 4',
    Object.values(evening.members).filter((m) => m.status === 'ok').length === 3,
    JSON.stringify(evening),
  );
  check(
    'presa riconosciuta senza scene',
    Object.values(evening.members).some((m) => m.status === 'unsupported'),
  );
  check('nome protetto', (await card(SCENE_NAME).count()) === 1);
  check('riletto dal dispositivo', evening.members['0x90FD9FFFFE03B051']?.values.Dimmer === 160);
  await shot('elenco');

  // si cambia lo stato, poi si richiama
  await setLamp(20);
  await page.evaluate((x) => sendUserCommand('ZbSend', { Device: x, Send: { Power: 0 } }), PLUG);
  await wait(1500);
  check('stato cambiato', (await values(LAMP)).Dimmer === 20);
  await clearLog();
  await card('Sera').locator('text=Richiama').click();
  await wait(700);
  const recall = await sent();
  check(
    'richiamo con un solo comando al gruppo',
    recall.some((p) => p === '{"Group":100,"Send":{"RecallScene":"100,1"}}'),
    recall.join('\n'),
  );
  check(
    'valori inviati alla presa',
    recall.some((p) => p.includes(PLUG) && p.includes('"Power":')),
    recall.join('\n'),
  );
  await page.waitForFunction((x) => app.devices.get(x).values.Dimmer === 160, LAMP, { timeout: 20000 });
  check('lampada tornata al valore della scena', true);

  // scena con valori scelti
  await page.click('text=Nuova scena');
  await page.fill('dialog [name=sceneName]', 'Cinema');
  await page.locator('dialog [data-n=source]').selectOption('manual');
  await wait(300);
  const row = (name) => page.locator('.scene-device', { hasText: name });
  await row('Presa lavatrice').locator('[data-n=include]').uncheck();
  await row('Tapparella').locator('[data-n=Position]').fill('80');
  await row('Lampada studio').locator('[data-n=Dimmer]').fill('30');
  await row('Lampada studio').locator('[data-n=CT]').fill('454');
  await row('Striscia').locator('[data-n=color]').fill('#0000ff');
  await page.locator('dialog [data-n=transition]').fill('2');
  await wait(300);
  await shot('valori');
  await clearLog();
  await page.click('dialog .btn.p');
  await jobDone();
  const add = (await sent()).filter((p) => p.includes('0005!00/'));
  // gruppo 100, scena 2, 2 secondi, senza nome, poi cluster + lunghezza + valori
  check(
    'comando lampada',
    add.some((p) => /"Endpoint":1,"Send":"0005!00\/6400020200000600010108000\w1E000304[0-9A-F]{8}"/.test(p)),
    add.join('\n'),
  );
  check(
    'comando striscia, endpoint 11',
    add.some((p) => p.includes('"Endpoint":11') && /000304[0-9A-F]{8}"/.test(p)),
    add.join('\n'),
  );
  check(
    'comando tapparella',
    add.some((p) => p.endsWith('02010150"}')),
    add.join('\n'),
  );
  const cinema = await page.evaluate(() => app.scenes['100-2']);
  check('presa esclusa', Object.keys(cinema.members).length === 3 && cinema.transition === 2);
  await card('Cinema').locator('text=Richiama').click();
  await page.waitForFunction((x) => app.devices.get(x).values.CurrentPositionLiftPercentage === 80, SHUTTER, {
    timeout: 40000,
  });
  check('valori scelti applicati', (await values(LAMP)).Dimmer === 30);

  // modifica: riparte dai valori salvati
  await card('Cinema').locator('[data-a=sceneEdit]').click();
  await wait(300);
  check(
    'valori salvati riproposti',
    (await row('Lampada studio').locator('[data-n=Dimmer]').inputValue()) === '30' &&
      !(await row('Presa lavatrice').locator('[data-n=include]').isChecked()),
  );
  await page.fill('dialog [name=sceneName]', 'Film');
  await row('Tapparella').locator('[data-n=include]').uncheck();
  await page.click('dialog .btn.p');
  await jobDone();
  check(
    'rinominata e tolto un dispositivo',
    await page.evaluate(
      () => app.scenes['100-2'].name === 'Film' && Object.keys(app.scenes['100-2'].members).length === 2,
    ),
  );

  // elenco perso: si ricostruisce leggendo i dispositivi
  await page.evaluate(() => {
    app.scenes = {};
    draw();
  });
  await page.click('text=Leggi le scene dai dispositivi');
  await jobDone();
  const found = await page.evaluate(() => app.scenes);
  check(
    'scene ritrovate nei dispositivi',
    Object.keys(found).join() === '100-1,100-2' &&
      found['100-2'].members['0x90FD9FFFFE03B051'].values.Dimmer === 30,
    JSON.stringify(found),
  );

  // eliminazione
  await clearLog();
  await card('scena 2').locator('[data-a=sceneDelete]').click();
  await page.click('dialog .btn.d');
  await wait(1200);
  check(
    'tolta dai dispositivi',
    (await sent()).filter((p) => p.includes('"RemoveScene":"100,2"')).length === 2,
  );
  check('tolta dall’elenco', await page.evaluate(() => !app.scenes['100-2']));
  await open('#/gruppi');
  await page
    .locator('[data-a=gdel][data-d="' + LAMP + '"]')
    .first()
    .click();
  await wait(1200);
  check(
    'uscita dal gruppo: via anche dalla scena',
    await page.evaluate(() => !app.scenes['100-1'].members['0x90FD9FFFFE03B051']),
  );

  // dati non validi dal broker
  await page.evaluate(() =>
    onScenes({
      a: null,
      b: { group: 'x' },
      c: { group: 5, id: 300, members: {} },
      d: { group: 5, id: 3, members: {} },
    }),
  );
  check('dati non validi scartati', await page.evaluate(() => Object.keys(app.scenes).join() === '5-3'));

  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate((s) => {
    app.scenes = s;
    draw();
  }, found);
  await open('#/scene');
  check('schermo stretto', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await shot('telefono');
  check('nessun errore nella pagina', !errors.length, errors.join('\n'));
  await browser.close();
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error('FAIL', error);
  process.exit(1);
});
