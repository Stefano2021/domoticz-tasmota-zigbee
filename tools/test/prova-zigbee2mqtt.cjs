/*
 * Prova la parte Zigbee2MQTT nella demo: riconoscimento dei modelli, passi, lettura e scrittura,
 * configurazione all'abbinamento, aggiornamento dei dati, catalogo.
 *
 * Uso:  cd tools && npm run prova        (CHROME=/percorso/chrome per usare un Chrome già installato)
 * Ogni riga "ok" è un controllo riuscito, "FAIL" uno fallito. Le schermate vanno in tools/test/immagini.
 */
const PAGE = 'file://' + require('path').resolve(__dirname, '../../web/tasmota-zigbee.html');
const IMAGES = __dirname + '/immagini';
require('fs').mkdirSync(IMAGES, { recursive: true });
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
  });
  const pg = await b.newPage({
    locale: 'it-IT',
    viewport: {
      width: 1280,
      height: 900,
    },
  });
  const err = [];
  pg.on('pageerror', (e) => err.push(e.stack));
  pg.on('console', (m) => m.type() === 'error' && err.push(m.text()));
  const ok = (n, c) => console.log(c ? 'ok  ' : 'FAIL', n);
  const W = (ms) => pg.waitForTimeout(ms);
  const txt = (s) => pg.innerText(s || 'main');
  const shot = (n, f) =>
    pg.screenshot({
      path: `${IMAGES}/${n}.png`,
      fullPage: !!f,
    });
  const go = async (h) => {
    await pg.evaluate((h) => (location.hash = h), h);
    await W(300);
  };
  const sent = () =>
    pg.evaluate(() =>
      app.log
        .filter((l) => l.dir === '→' && /ZbSend|ZbBind|ZbProbe/.test(l.t))
        .map((l) => l.t.split('/').pop() + ' ' + l.p)
        .reverse(),
    );
  const run = async () => {
    await pg.evaluate(() => (app.log = []));
    await pg.click('[data-a=zgo]');
    await W(300);
    await pg.waitForFunction(() => !app.configRun.busy, null, {
      timeout: 120000,
    });
    await W(200);
    return sent();
  };
  await pg.goto(PAGE);
  await pg.click('text=Prova con dati simulati');
  await W(1500);
  ok('dati inclusi', await pg.evaluate(() => z2mData.db.models.length > 4800));
  // tutti i modelli: i passi si disegnano e si codificano senza errori
  const all = await pg.evaluate(() => {
    let n = 0;
    let e = [];
    const d = {
      ...app.devices.get('0x5B31'),
      endpoints: [1],
      clusters: null,
    };
    for (const m of z2mData.db.models) {
      try {
        for (const x of configurationSteps(d, m)) {
          n++;
          const t = stepDetails(x, d);
          if (/undefined|NaN/.test(t)) {
            e.push(m.m + t);
          }
          const s = x.s;
          if (s[0] === 'r') {
            for (const a of s[4]) {
              const h = reportConfigHex(
                a[0],
                a[1],
                a[2],
                a[3],
                a[1] === 0x39 ? a[4] : Math.max(1, Math.round(a[4])),
              );
              if (
                !/^([0-9A-F]{2})+$/.test(h) ||
                h.length !== 16 + (isAnalog(a[1]) ? typeLength(a[1]) * 2 || 8 : 0)
              ) {
                e.push(m.m + ' ' + h);
              }
            }
          }
          if (s[0] === 'w') {
            for (const a of s[4]) {
              if (!/^([0-9A-F]{2})*$/.test(fillPlaceholders(a[2]))) {
                e.push(m.m + ' ' + fillPlaceholders(a[2]));
              }
            }
          }
          if (s[0] === 'c' && !/^([0-9A-F]{2})*$/.test(fillPlaceholders(s[5]))) {
            e.push(m.m + ' ' + s[5]);
          }
        }
      } catch (q) {
        e.push(m.m + ' ' + q.message);
      }
    }
    return [n, e.length, e.slice(0, 6)];
  });
  console.log(JSON.stringify(all));
  ok('tutti i modelli', all[1] === 0);
  console.log(
    'tempo',
    await pg.evaluate(() => [
      fillPlaceholders('{C}'),
      fillPlaceholders('{Z}'),
      fillPlaceholders('{U}'),
      fillPlaceholders('{A}'),
    ]),
  );
  await go('#/d/0x5B31');
  await pg.click('main >> text=Configura come Zigbee2MQTT');
  await W(300);
  ok('vimar riconosciuto', /Vimar 02973\.B/.test(await txt()));
  await shot('vimar0');
  let r = await run();
  console.log(r.join('\n'));
  ok('vimar ok', /6 riusciti\./.test(await txt()));
  await shot('vimar');
  await go('#/d/0x1831/z2mconf');
  {
    const t = await txt();
    console.log(t.slice(t.indexOf('BTicino')));
    ok(
      'bticino: 3 passi numerati',
      /I 5 passi previsti/.test(t) && /3 binding/.test(t) && /3\. Collega/.test(t),
    );
  }
  await shot('passi');
  await pg.locator('.zst input').nth(2).uncheck();
  r = await run();
  console.log(r.join('\n'));
  ok('passo escluso', !r.some((x) => /ZbBind.*"Cluster":3[},]/.test(x)) && /4 riusciti/.test(await txt()));
  await go('#/d/0x1831/z2m');
  await pg
    .locator('summary', {
      hasText: 'manuSpecificLegrandDevices',
    })
    .first()
    .click();
  await pg
    .locator('tr', {
      hasText: 'ledInDark',
    })
    .locator('text=Scrivi')
    .click();
  await W(200);
  await pg.fill('dialog [name=v]', '1');
  await pg.click('dialog .btn.p');
  await W(2500);
  console.log((await sent()).slice(-2).join('\n'));
  ok('parametro scritto e riletto', /ledInDark[\s\S]{0,40}BOOLEAN\s+1/.test(await txt()));
  await shot('bt', 1);
  await go('#/d/0x1831/dati');
  ok('nome nei dati grezzi', /ledInDark/.test(await txt()));
  await go('#/d/0x1831/z2m');
  await pg.evaluate(() => (app.log = []));
  {
    const t = await txt();
    ok('funzioni bticino', /LED acceso al buio/.test(t) && /Scrittura, ON/.test(t) && /Lettura/.test(t));
  }
  const row = (n) =>
    pg.locator('.zio>div', {
      has: pg.locator('.mono', {
        hasText: new RegExp('^' + n + '$'),
      }),
    });
  const idle = () =>
    pg.waitForFunction(() => !app.featureBusy && !app.readingAll, null, {
      timeout: 60000,
    });
  await row('led_if_on').locator('text=Leggi').click();
  await W(100);
  await idle();
  await W(200);
  ok(
    'letto led_if_on: ' + (await row('led_if_on').innerText()).replace(/\s+/g, ' ').slice(0, 150),
    /ON/.test(await row('led_if_on').locator('.zh>div').nth(1).innerText()),
  );
  await row('led_if_on')
    .locator('button', {
      hasText: /^OFF$/,
    })
    .click();
  await W(100);
  await idle();
  await W(200);
  ok('scritto', /Scritto e riletto/.test(await row('led_if_on').innerText()));
  await row('state')
    .locator('button', {
      hasText: /^ON$/,
    })
    .click();
  await W(100);
  await idle();
  await W(200);
  ok('acceso', /Scritto e riletto/.test(await row('state').innerText()));
  await pg.click('[data-a=zall]');
  await W(200);
  await idle();
  await W(6000);
  await pg.evaluate(() => scrollTo(0, 0));
  await shot('io', 1);
  console.log((await sent()).join('\n'));
  await go('#/d/0x5B31/z2m');
  await W(200);
  await pg.evaluate(() => (app.log = []));
  await row('occupied_heating_setpoint').locator('input').fill('21.5');
  await row('occupied_heating_setpoint').locator('text=Scrivi').click();
  await W(100);
  await idle();
  await W(300);
  console.log((await row('occupied_heating_setpoint').innerText()).replace(/\n/g, ' | '));
  ok(
    'vimar scritto',
    /Scritto e riletto/.test(await row('occupied_heating_setpoint').innerText()) &&
      (await pg.evaluate(() => app.devices.get('0x5B31').values.TempTarget === 21.5)),
  );
  await row('system_mode')
    .locator('button', {
      hasText: 'off',
    })
    .click();
  await W(100);
  await idle();
  await W(300);
  ok('vimar modo', /Scritto e riletto/.test(await row('system_mode').innerText()));
  await shot('io2', 1);
  console.log((await sent()).join('\n'));
  // tutti i modelli: ogni riga si disegna, ogni valore si codifica e, riletto, torna uguale
  console.log(
    JSON.stringify(
      await pg.evaluate(() => {
        let n = 0;
        let w = 0;
        let rt = 0;
        let e = [];
        let m0 = [];
        const d = {
          ...app.devices.get('0x5B31'),
          endpoints: [1],
          clusters: null,
          values: {},
          ep: {},
          zraw: {},
          battery: null,
        };
        app.featureMessages = {};
        for (const m of z2mData.db.models) {
          try {
            const h = featuresPanel(d, m);
            if (/undefined|NaN|\{N\}/.test(h)) {
              e.push(m.m + ' ' + h.match(/.{60}(undefined|NaN|\{N\}).{30}/)?.[0]);
            }
          } catch (q) {
            e.push(m.m + ' ' + q.message);
          }
          for (const f of modelFeatures(m)) {
            n++;
            const V = f.s?.v
              ? f.s.v.map((x) => x[0])
              : f.s?.n
                ? [f.r?.[0], f.r?.[1]].filter((x) => x != null)
                : [];
            for (const v of V) {
              w++;
              const S0 = writeSteps(f, v);
              if (!S0) {
                m0.push(m.m + ' ' + f.n + ' ' + v);
                continue;
              }
              if (f.x && S0.length === 1 && S0[0][0] === 'w' && S0[0][4][0][0] === f.x[1] && !f.x[3]) {
                const q = S0[0][4][0];
                const L = q[2].length / 2;
                let r = 0;
                for (let i = L; i--;) {
                  r = r * 256 + parseInt(q[2].substr(i * 2, 2), 16);
                }
                if (q[1] >= 0x28 && q[1] <= 0x2f && r >= 2 ** (L * 8 - 1)) {
                  r -= 2 ** (L * 8);
                }
                if (q[1] === 0x39) {
                  continue;
                }
                const b = decodeFeature(d, f, r);
                if (
                  String(b) !== String(v) &&
                  !(typeof v === 'number' && Math.abs(b - v) <= Math.max(0.02, (f.r?.[2] || 1) * 0.6))
                ) {
                  m0.push('RT ' + m.m + ' ' + f.n + ' ' + v + '→' + b);
                } else {
                  rt++;
                }
              }
            }
          }
        }
        return [n, w, rt, e.length, e.slice(0, 4), m0.length, m0.slice(0, 25)];
      }),
    ),
  );
  await go('#/d/0x2773/z2mconf');
  {
    const t = await txt();
    ok(
      '067773',
      /Legrand 067773/.test(t) &&
        /batteryVoltage/.test(t) &&
        /stackVersion/.test(t) &&
        /Verifica Legrand/.test(t),
    );
  }
  await pg.evaluate(() => {
    app.log = [];
    onMessage(
      topicBase(2) + 'SENSOR',
      JSON.stringify({
        ZbReceived: {
          '0x2773': {
            Device: '0x2773',
            Name: 'Telecomando ingresso',
            Cluster: 0,
            Read: [61440],
            ReadNames: {},
            Endpoint: 1,
            LinkQuality: 80,
          },
        },
      }),
      false,
    );
  });
  await W(400);
  {
    const q = await sent();
    console.log(q.join('\n'));
    ok('risposta F000', q.length === 1 && /"Manuf":4129,"Send":"0000\^01\/00F0002317000000"/.test(q[0]));
    ok('nessun valore spurio', await pg.evaluate(() => !('Read' in app.devices.get('0x2773').values)));
  }
  r = await run();
  console.log(r.join('\n'), (await txt()).match(/\d+ riusciti[^\n]*/)?.[0]);
  ok(
    '067773 completo',
    r.some((x) => /"Cluster":32[},]/.test(x)) && r.some((x) => /4129.*0001_00\/2000/.test(x)),
  );
  await shot('leg', 1);
  await pg.evaluate(() => {
    app.log = [];
    onZigbeeState({
      Status: 30,
      ShortAddr: '0x2773',
      IEEEAddr: '0x000474000B2C3D4E',
    });
  });
  await W(2500);
  ok(
    'lettura alla riconnessione',
    (await sent()).some((x) => /0001_00\/2000/.test(x)),
  );
  await go('#/d/0x8959/z2mconf');
  console.log((await txt()).slice(0, 1500));
  r = await run();
  console.log(r.join('\n'));
  await shot('ts011f', 1);
  await pg.evaluate(() => {
    const d = app.devices.get('0x8959');
    d.model = 'Connected outlet';
    d.manufacturer = 'Legrand';
    d.values.ActivePower = 5;
  });
  await W(200);
  r = await run();
  console.log(r.join('\n'));
  await pg.evaluate(() => {
    const d = app.devices.get('0x8959');
    d.model = 'RD-250ZG';
  });
  await W(300);
  r = await run();
  console.log(r.join('\n'));
  await shot('rd', 1);
  await go('#/d/0x8959/reporting');
  await shot('rep2');
  console.log(await txt('table'));
  await pg.locator('[data-a=repedit]').last().click();
  await W(300);
  console.log(await txt('dialog'));
  await pg.click('dialog .btn.p');
  await W(3000);
  console.log((await sent()).slice(-2).join('\n'));
  await go('#/d/0xB03E/z2mconf');
  r = await run();
  console.log(r.join('\n'));
  await shot('ts0012');
  await go('#/d/0x4C21/z2mconf');
  console.log((await txt()).slice(0, 300));
  r = await run();
  console.log(r.slice(0, 14).join('\n'));
  await shot('shutter', 1);
  await go('#/d/0x6E07/z2mconf');
  if (await pg.$('[data-a=zgo]')) {
    r = await run();
    ok('non raggiungibile', /non risponde/.test(await txt()));
  } else {
    console.log((await txt()).slice(0, 300));
  }
  await go('#/d/0x71AA/z2mconf');
  console.log((await txt()).slice(0, 1200));
  r = await run();
  await shot('spzb', 1);
  await go('#/d/0x7D02/z2mconf');
  r = await run();
  console.log(r.join('\n'));
  await go('#/d/0x5B31/z2mconf');
  await pg.evaluate(() => {
    const o = simulator.handle;
    simulator.handle = (c, p) => (/ZbSend|ZbBind$/.test(c) ? 0 : o(c, p));
  });
  await run();
  ok('non risponde', /non risponde: invio fermato/.test(await txt()));
  await shot('dead');
  await pg.evaluate(() => {
    delete app.devices.get('0x5B31');
  });
  await pg.reload();
  await W(1200);
  await pg.click('text=Prova con dati simulati');
  await W(1500);
  await pg.evaluate(() => (app.log = []));
  await pg.click('[data-a=join]');
  await W(5500);
  await shot('join1');
  await pg.waitForFunction(
    () =>
      Object.values(app.join.items)[0]?.auto?.[0] &&
      !app.configRun?.busy &&
      /Configurato/.test(Object.values(app.join.items)[0].auto[1]),
    null,
    {
      timeout: 60000,
    },
  );
  await W(300);
  console.log(await txt('dialog'), (await sent()).join('\n'));
  ok('configure automatica', /Configurato come Zigbee2MQTT/.test(await txt('dialog')));
  await shot('join');
  await pg.click('dialog [data-a=close] >> nth=-1');
  await W(300);
  await go('#/impostazioni');
  await pg.route('**/raw.githubusercontent.com/**', (q) =>
    q.fulfill({
      body: JSON.stringify({
        ...JSON.parse(fs.readFileSync(__dirname + '/../../dati/zigbee2mqtt.json')),
        fonte: {
          'zigbee-herdsman-converters': '26.150.0',
        },
      }),
      headers: {
        'access-control-allow-origin': '*',
      },
    }),
  );
  await pg.route('**/registry.npmjs.org/**', (q) =>
    q.fulfill({
      body: '{"version":"26.151.0"}',
      headers: {
        'access-control-allow-origin': '*',
      },
    }),
  );
  await pg.click('[data-a=zget]');
  await W(1500);
  const t = await txt();
  ok('aggiornati', /26\.150\.0/.test(t) && /uscita la versione 26\.151\.0/.test(t));
  await pg.locator('text=Recupera dati aggiornati').first().scrollIntoViewIfNeeded();
  await shot('imp');
  await pg.reload();
  await W(1200);
  ok('conservati nel browser', await pg.evaluate(() => z2mVersion(z2mData.db) === '26.150.0'));
  await pg.click('text=Prova con dati simulati');
  await W(1200);
  await pg.unroute('**/raw.githubusercontent.com/**');
  await pg.route('**/raw.githubusercontent.com/**', (q) =>
    q.fulfill({
      body: '{"a":1}',
      headers: {
        'access-control-allow-origin': '*',
      },
    }),
  );
  await go('#/impostazioni');
  await pg.click('[data-a=zget]');
  await W(700);
  ok(
    'file errato rifiutato',
    /formato previsto/.test(await pg.innerText('body')) &&
      (await pg.evaluate(() => z2mVersion(z2mData.db) === '26.150.0')),
  );
  await go('#/catalogo');
  await pg.fill('[data-in=zq]', 'vimar');
  await W(400);
  await pg
    .locator('summary', {
      hasText: '02973.B',
    })
    .click();
  await shot('cat');
  await pg.fill('[data-in=zq]', '0xFC01');
  await W(400);
  ok('catalogo cluster', /manuSpecificLegrandDevices/.test(await txt()));
  await pg.setViewportSize({
    width: 390,
    height: 800,
  });
  for (const h of [
    '#/d/0x1831/z2m',
    '#/d/0x5B31/z2m',
    '#/catalogo',
    '#/d/0x5B31/z2mconf',
    '#/d/0x1831/z2m',
    '#/impostazioni',
    '#/d/0x8959',
  ]) {
    await go(h);
    const w = await pg.evaluate(() => document.documentElement.scrollWidth);
    ok('mobile ' + h + ' ' + w, w <= 390);
  }
  await go('#/d/0x5B31/z2mconf');
  await shot('mob');
  console.log('errori', err);
  await b.close();
  process.exit();
})();
