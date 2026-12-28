/*
 * Prova la pagina Comandi nella demo: elenco completo, moduli, comandi costruiti, conferme e risposte.
 *
 * Uso:  cd tools && npm run pagina && node test/prova-comandi.cjs
 */
const path = require('path');
const { chromium } = require('playwright');

const PAGE = 'file://' + path.resolve(__dirname, '../../web/tasmota-zigbee.html');
const IMAGES = path.join(__dirname, 'immagini');

/** kZbCommands di Tasmota, senza prefisso Zb. */
const TASMOTA_LIST =
  'NameKey DeviceTopic NoPrefix EndpointSuffix NoAutoBind NameTopic EndpointTopic NoAutoQuery ReceivedTopic OmitDevice ' +
  'ZNPSend ZNPReceive EZSPSend EZSPReceive Listen PermitJoin Status Reset Send Probe Info Forget Save Name Bind Unbind ' +
  'Ping ModelId Light Occupancy Restore BindState Map Leave Config Data Scan Enroll CIE Emulation Load Unload LoadDump AttrDump';

/** Valori scelti -> comando atteso. */
const EXAMPLES = [
  ['ZbStatus', { level: '0' }, 'ZbStatus0', ''],
  ['ZbStatus', { level: '3', device: '0xECD0' }, 'ZbStatus3', '0xECD0'],
  ['ZbName', { device: '0xECD0', action: 'read' }, 'ZbName', '0xECD0'],
  ['ZbName', { device: '0xECD0', action: 'set', text: 'Luce, sala' }, 'ZbName', '0xECD0,Luce  sala'],
  ['ZbName', { device: '0xECD0', action: 'clear', endpoint: '1' }, 'ZbName', '0xECD0,,1'],
  ['ZbLight', { device: '0xECD0', kind: '' }, 'ZbLight', '0xECD0'],
  ['ZbLight', { device: '0xECD0', kind: '-1' }, 'ZbLight', '0xECD0,-1'],
  ['ZbLight', { device: '0xECD0', kind: '2', endpoint: '1' }, 'ZbLight', '0xECD0,2,1'],
  ['ZbMap', { device: '0x0000', index: '4' }, 'ZbMap4', '0x0000'],
  ['ZbConfig', {}, 'ZbConfig', ''],
  ['ZbConfig', { Channel: '15', PanID: '0x1A63' }, 'ZbConfig', '{"PanID":"0x1A63","Channel":15}'],
  ['ZbListen', { slot: '2', group: '100' }, 'ZbListen2', '100'],
  [
    'ZbBind',
    { device: '0x3476', endpoint: '1', cluster: '0x0006', to: 'g:100' },
    'ZbBind',
    '{"Device":"0x3476","Cluster":6,"Endpoint":1,"ToGroup":100}',
  ],
  [
    'ZbUnbind',
    { device: '0x3476', cluster: '8', to: '0x5ADF', toEndpoint: '11' },
    'ZbUnbind',
    '{"Device":"0x3476","Cluster":8,"ToDevice":"0x5ADF","ToEndpoint":11}',
  ],
  ['ZbNoAutoBind', { state: '' }, 'ZbNoAutoBind', ''],
  ['send-Power', { target: '0xECD0', a: '2' }, 'ZbSend', '{"Device":"0xECD0","Send":{"Power":2}}'],
  [
    'send-Dimmer',
    { target: 'g:100', endpoint: '1', a: '128' },
    'ZbSend',
    '{"Group":100,"Send":{"Dimmer":128}}',
  ],
  [
    'send-RecallScene',
    { target: '0xECD0', a: '100', b: '1' },
    'ZbSend',
    '{"Device":"0xECD0","Send":{"RecallScene":"100,1"}}',
  ],
  ['send-ShutterStop', { target: '0x4C21' }, 'ZbSend', '{"Device":"0x4C21","Send":{"ShutterStop":true}}'],
  [
    'attribute-Read',
    { target: '0xECD0', attributes: 'Power, OnTime' },
    'ZbSend',
    '{"Device":"0xECD0","Read":{"Power":true,"OnTime":true}}',
  ],
  [
    'attribute-Read',
    { target: '0xECD0', attributes: '0006/0000,0006/4003' },
    'ZbSend',
    '{"Device":"0xECD0","Cluster":6,"Read":[0,16387]}',
  ],
  [
    'attribute-Write',
    { target: '0x71AA', attribute: 'OccupiedHeatingSetpoint', value: '21.5', manufacturer: '0x1021' },
    'ZbSend',
    '{"Device":"0x71AA","Manuf":4129,"Write":{"OccupiedHeatingSetpoint":21.5}}',
  ],
  [
    'attribute-Config',
    { target: '0x71AA', attribute: 'LocalTemperature', min: '30', max: '900', change: '0.5' },
    'ZbSend',
    '{"Device":"0x71AA","Config":{"LocalTemperature":{"MinInterval":30,"MaxInterval":900,"ReportableChange":0.5}}}',
  ],
  [
    'send-raw',
    { target: '0xECD0', endpoint: '1', cluster: '6', kind: '!', command: '2', hex: '' },
    'ZbSend',
    '{"Device":"0xECD0","Endpoint":1,"Send":"0006!02/"}',
  ],
  ['free', { command: 'Status', parameter: '5' }, 'Status', '5'],
];

/** Valori sbagliati, che vanno rifiutati. */
const REJECTED = [
  ['ZbPing', {}],
  ['ZbStatus', { level: '2', device: '' }],
  ['ZbConfig', { Channel: '40' }],
  ['ZbZNPSend', { hex: '123' }],
  ['send-Dimmer', { target: '0xECD0', a: '300' }],
  ['send-Dimmer', { target: '', a: '100' }],
  ['attribute-Read', { target: '0xECD0', attributes: '0006/0000,0008/0000' }],
  ['attribute-Read', { target: '0xECD0', attributes: 'Power,0008/0000' }],
];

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
  page.on('pageerror', (error) => errors.push(error.message));
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: path.join(IMAGES, `comandi-${name}.png`) });
  const choose = async (id) => {
    await page.click(`[data-a=commandSelect][data-n="${id}"]`);
    await wait(150);
  };
  const line = () => page.locator('.command-line').innerText();
  const sent = () =>
    page.evaluate(() => app.log.filter((x) => x.dir === '→').map((x) => x.t.split('/').pop() + ' ' + x.p));
  const send = async () => {
    await page.click('.command-main button.p');
    await wait(900);
  };

  await page.goto(PAGE);
  await page.click('text=Prova con dati simulati');
  await wait(2500);
  await page.evaluate(() => (location.hash = '#/comandi'));
  await wait(400);

  const names = await page.evaluate(() => Object.values(TASMOTA_COMMANDS).map((x) => x.name));
  const missing = TASMOTA_LIST.split(' ').filter((name) => !names.includes('Zb' + name));
  check('tutti i comandi Zb presenti', !missing.length, missing.join());
  console.log('     voci in elenco:', names.length);

  const results = await page.evaluate(
    (list) =>
      list.map(([id, values]) => {
        selectCommand(id);
        return buildCommand({ id, values: { ...app.command.values, target: '', device: '', ...values } });
      }),
    [...EXAMPLES, ...REJECTED],
  );
  EXAMPLES.forEach(([id, , command, parameter], i) =>
    check(
      'comando ' + id,
      results[i].command === command && results[i].parameter === parameter,
      JSON.stringify(results[i]),
    ),
  );
  REJECTED.forEach(([id], i) => check('rifiutato ' + id, !!results[EXAMPLES.length + i].error));

  // ogni modulo si apre; con un dispositivo scelto i comandi con parametri predefiniti sono subito validi
  const broken = await page.evaluate(() => {
    const bad = [];
    for (const id in TASMOTA_COMMANDS) {
      app.command.values = { target: '0xECD0' };
      selectCommand(id);
      const html = commandsPage();
      const { error, parameter } = buildCommand(app.command);
      const isSend = id.startsWith('send-') && id !== 'send-raw';
      if (
        /undefined|NaN|\[object/.test(html + (parameter ?? '')) ||
        (isSend && (error || !JSON.parse(parameter).Send))
      ) {
        bad.push(id + ': ' + (error || parameter));
      }
    }
    return bad;
  });
  check('tutti i moduli', !broken.length, broken.join('\n'));

  // uso reale
  await page.evaluate(() => {
    app.command.values = {};
    draw();
  });
  await page.fill('[data-in=commandSearch]', 'intensità');
  await wait(200);
  check('ricerca', (await page.locator('.command-list button').count()) < 20);
  await choose('send-Dimmer');
  await send();
  check('manca il destinatario', /Compila il campo “Destinatario”/.test(await line()));
  await page.selectOption('[data-n=target]', '0xECD0');
  await page.fill('[data-n=a]', '77');
  await wait(200);
  check('anteprima', (await line()) === 'ZbSend {"Device":"0xECD0","Send":{"Dimmer":77}}', await line());
  await send();
  check('inviato', (await sent()).includes('ZbSend {"Device":"0xECD0","Send":{"Dimmer":77}}'));
  await wait(1200);
  check('risposta mostrata', /"ZbSend":"Done"/.test(await page.innerText('.command-main .log')));
  check('ha funzionato', await page.evaluate(() => app.devices.get('0xECD0').values.Dimmer === 77));
  await shot('dimmer');

  await page.fill('[data-in=commandSearch]', '');
  await wait(200);
  await choose('ZbPing');
  check('il dispositivo resta scelto', (await line()) === 'ZbPing 0xECD0');
  await choose('send-Color');
  await page.selectOption('[data-n=target]', '0x2916');
  await page.fill('[data-n=a]', '#00ff00');
  await wait(200);
  check('colore', /"Color":"\d+,\d+"/.test(await line()), await line());

  // lettura di un attributo, dalla scelta del dispositivo alla risposta
  await choose('attribute-Read');
  await page.selectOption('[data-n=target]', '0xECD0');
  await page.selectOption('[data-n=endpoint]', '1');
  await page.locator('[data-n=attributes]').pressSequentially('ModelId');
  await wait(200);
  check(
    'anteprima lettura',
    (await line()) === 'ZbSend {"Device":"0xECD0","Endpoint":1,"Read":{"ModelId":true}}',
    await line(),
  );
  await send();
  await wait(1200);
  check(
    'valore letto',
    /"ModelId":"TRADFRI/.test(await page.innerText('.command-main .log')),
    await page.innerText('.command-main'),
  );

  // in ogni modulo si scrive in tutti i campi di testo e l'anteprima deve seguirli
  const deaf = [];
  for (const id of await page.evaluate(() => Object.keys(TASMOTA_COMMANDS))) {
    await page.evaluate((x) => {
      selectCommand(x);
      draw();
    }, id);
    await wait(30);
    for (const input of await page.locator('.command-main input[type=text]').all()) {
      const before = await line();
      const key = await input.getAttribute('data-n');
      await input.fill('7');
      await wait(30);
      const { state, expected } = await page.evaluate((k) => {
        const built = buildCommand(app.command);
        return {
          state: app.command.values[k],
          expected: built.error || `${built.command} ${built.parameter}`.trim(),
        };
      }, key);
      if (state !== '7' || (await line()).trim() !== expected) {
        deaf.push(`${id}.${key}: ${before} -> ${await line()}`);
      }
    }
  }
  check('i campi aggiornano l’anteprima', !deaf.length, deaf.join('\n'));

  // comandi pericolosi: servono due clic
  await choose('ZbReset');
  await page.selectOption('[data-n=mode]', '1');
  await send();
  check('avviso', /abbinati di nuovo/.test(await page.innerText('dialog')));
  check('non ancora inviato', !(await sent()).some((x) => x.startsWith('ZbReset')));
  await shot('conferma');
  await page.click('dialog >> text=Annulla');
  await wait(300);
  check('annullato', !(await sent()).some((x) => x.startsWith('ZbReset')));
  await send();
  await page.click('dialog .btn.d');
  await wait(800);
  check('inviato dopo la conferma', (await sent()).includes('ZbReset 1'));

  await choose('ZbNoAutoBind');
  await page.selectOption('[data-n=state]', '1');
  await send();
  await page.click('dialog .btn.d');
  await wait(900);
  check('opzione attivata', await page.evaluate(() => app.setOptions[110] === true));

  await choose('ZbAttrDump');
  await send();
  check('comando assente nel firmware', /non conosce il comando/.test(await page.innerText('.command-main')));

  check(
    'menu intero a 1280',
    await page.evaluate(() => {
      const menu = document.querySelector('header nav, #top nav');
      return menu.scrollWidth <= menu.clientWidth;
    }),
  );
  await page.setViewportSize({ width: 390, height: 800 });
  await wait(300);
  check('schermo stretto', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await choose('send-CT');
  await wait(700);
  await shot('telefono');
  check('nessun errore nella pagina', !errors.length, errors.join('\n'));
  await browser.close();
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error('FAIL', error);
  process.exit(1);
});
