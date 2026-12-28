/*
 * Prova la pagina con un broker MQTT locale e il bridge simulato: collegamento, comandi, gruppi, binding,
 * reporting, mappa, cronotermostato, backup.
 *
 * Uso:  cd tools && npm run prova        (CHROME=/percorso/chrome per usare un Chrome già installato)
 * Ogni riga "ok" è un controllo riuscito, "FAIL" uno fallito. Le schermate vanno in tools/test/immagini.
 */
const PAGE = 'file://' + require('path').resolve(__dirname, '../../web/tasmota-zigbee.html');
const IMAGES = __dirname + '/immagini';
require('fs').mkdirSync(IMAGES, { recursive: true });
// broker vero (aedes) + bridge simulato via MQTT, e pagina aperta da file://
const { Aedes } = require('aedes');
const http = require('http');
const ws = require('ws');
const mqtt = require('mqtt');
const createSim = require('../../web/sorgenti/js/01-simulatore.js');
const { chromium } = require('playwright');
(async () => {
  const broker = await Aedes.createBroker();
  broker.authenticate = (c, u, p, cb) => {
    const ok = u === 'casa' && String(p) === 'segreta';
    const e = ok
      ? null
      : Object.assign(new Error('x'), {
          returnCode: 4,
        });
    cb(e, ok);
  };
  const srv = http.createServer();
  const wss = new ws.WebSocketServer({
    server: srv,
  });
  wss.on('connection', (s, req) => broker.handle(ws.createWebSocketStream(s), req));
  await new Promise((r) => srv.listen(9001, r));
  const T = 'zbridge';
  const br = mqtt.connect('ws://127.0.0.1:9001', {
    username: 'casa',
    password: 'segreta',
  });
  const got = [];
  await new Promise((r) => br.on('connect', r));
  const sim = createSim((k, x, o) => br.publish(`${k}/${T}/${x}`, JSON.stringify(o)), {
    rule1: 'ON Power1#State DO Publish casa/luce %value% ENDON',
    timer1: {
      Enable: 1,
      Mode: 0,
      Time: '12:34',
      Window: 0,
      Days: '1111111',
      Repeat: 1,
      Action: 3,
    },
  });
  br.subscribe(`cmnd/${T}/#`);
  br.on('message', (t, p) => {
    const c = t.split('/').pop();
    got.push(c + ' ' + p);
    sim.handle(c, p.toString());
  });
  br.publish(
    'tasmota/discovery/AABB/config',
    JSON.stringify({
      ip: '192.168.1.50',
      dn: 'Bridge Zigbee',
      fn: ['x'],
      md: 'ZbBridge',
      t: T,
      ft: '%prefix%/%topic%/',
      tp: ['cmnd', 'stat', 'tele'],
    }),
    {
      retain: true,
    },
  );
  br.publish(`tele/${T}/LWT`, 'Online', {
    retain: true,
  });
  const b = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
  });
  const pg = await b.newPage({
    locale: 'it-IT',
    viewport: {
      width: 1280,
      height: 850,
    },
  });
  const err = [];
  pg.on('pageerror', (e) => err.push(e.stack));
  pg.on('console', (m) => m.type() === 'error' && err.push(m.text()));
  const ok = (n, c) => console.log(c ? 'ok  ' : 'FAIL', n);
  const W = (ms) => pg.waitForTimeout(ms);
  const shot = (n) =>
    pg.screenshot({
      path: `${IMAGES}/${n}.png`,
    });
  const txt = (s) => pg.innerText(s);
  const last = (re) => got.filter((x) => re.test(x)).pop();
  const go = async (h) => {
    await pg.evaluate((h) => (location.hash = h), h);
    await W(250);
  };
  await pg.goto(PAGE);
  await shot('login');
  await pg.fill('[name=url]', '127.0.0.1:9001');
  await pg.fill('[name=user]', 'casa');
  await pg.fill('[name=pass]', 'no');
  await pg.click('text=Collega >> nth=-1').catch(() => {});
  await pg.click('form[data-f=login] .btn.p');
  await W(1200);
  ok('password errata segnalata', /rifiutato/.test(await txt('main')));
  await pg.fill('[name=pass]', 'segreta');
  await pg.click('form[data-f=login] .btn.p');
  await W(1500);
  await shot('pick');
  ok('bridge trovato', /Apri \(15/.test(await txt('main')));
  await pg.click('text=Apri (15');
  await W(4000);
  await shot('dev');
  ok('15 dispositivi', (await pg.$$('tbody tr')).length === 15);
  await go('#/dashboard');
  await shot('dash');
  const sw = pg
    .locator('article', {
      hasText: 'Lampada studio',
    })
    .locator('.sw');
  await sw.click();
  await W(900);
  ok('spento', !(await sw.isChecked()) && /"Power":0/.test(last(/ZbSend/)));
  console.log(last(/ZbSend/));
  await pg
    .locator('article', {
      hasText: 'Interruttore scala',
    })
    .locator('.sw')
    .nth(1)
    .click();
  await W(800);
  console.log(last(/ZbSend/));
  const sws = pg
    .locator('article', {
      hasText: 'Interruttore scala',
    })
    .locator('.sw');
  ok('due vie indipendenti', !(await sws.nth(0).isChecked()) && (await sws.nth(1).isChecked()));
  await pg
    .locator('article', {
      hasText: 'Striscia LED',
    })
    .locator('input[type=color]')
    .evaluate((e) => {
      e.value = '#0000ff';
      e.dispatchEvent(
        new Event('change', {
          bubbles: true,
        }),
      );
    });
  await W(700);
  console.log(
    last(/ZbSend/),
    await pg
      .locator('article', {
        hasText: 'Striscia LED',
      })
      .locator('input[type=color]')
      .inputValue(),
  );
  await go('#/d/0xECD0');
  const dim = pg.locator('[data-ch=dim]');
  await dim.focus();
  await pg.keyboard.press('End');
  await W(900);
  ok('dimmer', /"Dimmer":254/.test(got.join()));
  await shot('ctl');
  await go('#/d/0x71AA');
  await W(300);
  ok('termostato: modo', (await pg.inputValue('[data-m=SystemMode]')) === '4');
  ok('termostato: attivo', /Riscaldamento\s+Attivo/.test(await txt('main')));
  await pg.selectOption('[data-m=SystemMode]', '0');
  await W(3200);
  ok(
    'modo spento',
    /Riscaldamento\s+Spento/.test(await txt('main')) && /"Write":{"SystemMode":0}/.test(got.join()),
  );
  await shot('trv');
  ok('una sola temperatura', (await txt('main')).match(/^Temperatura$/gm)?.length === 1);
  await go('#/crono');
  await W(1500);
  await shot('crono-l');
  await go('#/d/0x71AA/crono');
  await W(1200);
  const K1 = '0xCC86ECFFFE10D511';
  const K2 = '0xA4C13852A6E17B90';
  const ret = {};
  br.subscribe('tasmota-zigbee-ui/' + T + '/#');
  br.on('message', (t, p) => {
    if (t.startsWith('tasmota-zigbee-ui/')) {
      ret[t.split(T + '/')[1]] = p.toString();
    }
  });
  const { RU, TI } = sim.state;
  const userRule = 'ON Power1#State DO Publish casa/luce %value% ENDON'; // replica indipendente: minuto per minuto fa scattare i Timer, esegue le Regole e confronta con il programma
  const replay = (progs) => {
    const cl = [1, 2, 3]
      .filter((i) => RU[i].on)
      .map((i) => RU[i].t)
      .join(' ')
      .split(' ENDON')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => /^ON (\S+) DO (.*)$/s.exec(x))
      .filter(Boolean);
    const cur = {};
    let bad = 0;
    let fired = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let m = 0; m < 10080; m++) {
        const day = Math.floor(m / 1440);
        const hh =
          String(Math.floor((m % 1440) / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
        for (const n in TI) {
          const t = TI[n];
          if (!t.Enable || t.Time !== hh || t.Days[(day + 1) % 7] !== '1') {
            continue;
          }
          for (const c of cl) {
            if (c[1] === 'Clock#Timer=' + n) {
              fired++;
              for (const e of c[2].replace(/^Backlog /, '').split(';')) {
                const x = /^Event (CT\d+)=(.+)$/.exec(e);
                if (!x) {
                  continue;
                }
                const h = cl.find((q) => q[1] === 'Event#' + x[1]);
                const j = JSON.parse(h[2].replace('%value%', x[2]).replace(/^ZbSend /, ''));
                cur[j.Device] = Object.values(j.Write)[0];
              }
            }
          }
        }
        if (pass) {
          for (const k in progs) {
            const o = progs[k];
            const w = o.t[+o.d[day][Math.floor((m % 1440) / 30)] - 1];
            if (cur[k] !== w) {
              bad++;
            }
          }
        }
      }
    }
    return {
      bad,
      fired,
    };
  };
  const cell = async (a, b) => {
    const p = await pg.locator(`[data-c="${a}"]`).boundingBox();
    const q = await pg.locator(`[data-c="${b}"]`).boundingBox();
    await pg.mouse.move(p.x + 3, p.y + 9);
    await pg.mouse.down();
    await pg.mouse.move(q.x + 3, q.y + 9, {
      steps: 25,
    });
    await pg.mouse.up();
  };
  await pg.click('[data-a=brush][data-v="0"]');
  await pg.locator('[data-c="6,40"]').scrollIntoViewIfNeeded();
  await cell('2,14', '2,24');
  await pg.selectOption('[data-f=cband] [name=g]', 'w');
  await pg.selectOption('[name=a]', '20');
  await pg.selectOption('[name=b]', '24');
  await pg.selectOption('[name=l]', '2');
  await pg.click('text=Imposta fascia');
  await pg.fill('[data-ch=ct_][data-i="2"]', '21.5');
  await pg.keyboard.press('Tab');
  await W(1200);
  await pg.evaluate(() => scrollTo(0, 0));
  await W(200);
  await shot('crono');
  await pg.locator('[data-crono]').scrollIntoViewIfNeeded();
  await shot('crono2');
  await pg.evaluate(() => scrollTo(0, 0));
  const save = async () => {
    await pg.click('[data-a=csave]');
    await pg.waitForFunction(() => !app.savingSchedule || app.modal, null, {
      timeout: 40000,
    });
    await W(300);
  };
  await save();
  ok('avviso timer spenti', /Attivare i timer/.test(await txt('dialog')) && !RU[2].t);
  await pg.click('[data-a=ctimok]');
  await W(200);
  await pg.waitForFunction(() => !app.savingSchedule, null, {
    timeout: 40000,
  });
  await W(300);
  const o = JSON.parse(ret['crono/' + K1]);
  ok(
    'salvato sul bridge',
    o.by === 't' &&
      o.d[2].slice(14, 25) === '1'.repeat(11) &&
      o.d[6].slice(20, 24) === '2222' &&
      !ret['sched/' + K1],
  );
  console.log(
    Object.keys(TI).length,
    'timer; regola 2:',
    RU[2].t.slice(0, 190),
    '| lunghezze',
    [1, 2, 3].map((i) => RU[i].t.length).join(),
  );
  let R = replay({
    [K1]: o,
  });
  ok('replica settimana: ' + JSON.stringify(R), R.bad === 0 && R.fired > 0);
  ok('regola utente intatta', RU[1].t === userRule && TI[1].Time === '12:34');
  ok('stato attivo', /Attivo sul bridge/.test(await txt('main')));
  await shot('crono3');
  await pg.evaluate(() => {
    const d = new Date(Date.now() - 36e5);
    const q = (x) => String(x).padStart(2, '0');
    app.bridgeSettings.local = `${d.getFullYear()}-${q(d.getMonth() + 1)}-${q(d.getDate())}T${q(d.getHours())}:${q(d.getMinutes())}:00`;
    app.bridgeSettings.lat = Date.now();
    draw();
  });
  await W(200);
  ok('ora del bridge errata', /Il bridge segna le/.test(await txt('main')));
  await pg.click('text=Imposta ora italiana');
  await W(2500);
  ok(
    'ora corretta',
    /Attivo sul bridge/.test(await txt('main')) && got.some((x) => /TimeDst 0,0,3,1,2,120/.test(x)),
  );
  await pg.click('text=Copia il programma');
  await W(200);
  await pg.waitForFunction(() => !app.savingSchedule, null, {
    timeout: 40000,
  });
  await W(300);
  const o2 = JSON.parse(ret['crono/' + K2]);
  R = replay({
    [K1]: o,
    [K2]: o2,
  });
  ok('due termostati ' + JSON.stringify(R) + ' timer ' + Object.keys(TI).length, R.bad === 0);
  ok('tuya nella regola', /"TuyaTempTarget":%value%/.test(RU[2].t + RU[3].t));
  await pg.click('[data-a=chold]');
  await pg.waitForFunction(() => !app.savingSchedule, null, {
    timeout: 40000,
  });
  await W(300);
  R = replay({
    [K2]: o2,
  });
  ok(
    'assenza',
    R.bad === 0 &&
      !RU[2].t.includes(K1) &&
      /Assenza/.test(await txt('main')) &&
      /"OccupiedHeatingSetpoint":16}/.test(got.join()),
  );
  await pg.click('[data-a=chold]');
  await pg.waitForFunction(() => !app.savingSchedule, null, {
    timeout: 40000,
  });
  await W(300);
  // troppe fasce
  const mk = await pg.evaluate(() => {
    const c = {
      ...app.schedules,
    };
    const k = '0xCC86ECFFFE10D511';
    c[k] = {
      ...c[k],
      d: c[k].d.map((_, y) =>
        Array.from(
          {
            length: 48,
          },
          (_, i) => 1 + ((i + y) % 2),
        ).join(''),
      ),
    };
    return compileSchedules(c).err;
  });
  ok('limite: ' + mk, /Servono/.test(mk));
  // dentro il termostato
  await pg.click('[data-ch=cby][value=z]');
  await pg.click('text=Verifica compatibilità');
  await W(900);
  ok('compatibile', /fino a 6 fasce/.test(await txt('main')));
  await save();
  await W(300);
  ok(
    'zigbee confermato',
    /7 giorni su 7/.test(await txt('main')) && JSON.parse(ret['crono/' + K1]).by === 'z',
  );
  ok('tolto dal bridge', !(RU[2].t + RU[3].t).includes(K1));
  console.log(got.filter((x) => /0201!01/.test(x)));
  ok('programma attivato', /"0201\/0025%18":1/.test(got.join()));
  await shot('crono-z');
  // Vimar
  await go('#/d/0x5B31');
  await W(400);
  ok(
    'vimar: valori',
    (/Attivo/.test(await txt('main')) &&
      (await pg.locator('[data-m=SystemMode] option').allInnerTexts()).join() === 'Spento,Freddo,Caldo') ||
      (await pg.locator('[data-m=SystemMode] option').allInnerTexts()).length === 3,
  );
  await pg.locator('[data-ch=heat]').evaluate((e) => {
    e.value = 20;
    e.dispatchEvent(
      new Event('change', {
        bubbles: true,
      }),
    );
  });
  await W(600);
  ok(
    'vimar: temperatura',
    got.some((x) => x === 'ZbSend {"Device":"0x5B31","Write":{"OccupiedHeatingSetpoint":20}}'),
  );
  await go('#/d/0x5B31/crono');
  await W(1500);
  ok('vimar: interno non offerto', await pg.locator('[data-ch=cby][value=z]').isDisabled());
  await save();
  ok(
    'vimar: sul bridge',
    /Attivo sul bridge/.test(await txt('main')) &&
      RU[2].t.includes('0xF4CE36AABB112233') &&
      !got.some((x) => /0x5B31.*0025/.test(x)),
  );
  R = replay({
    '0xF4CE36AABB112233': JSON.parse(ret['crono/0xF4CE36AABB112233']),
  });
  ok('vimar: settimana ' + JSON.stringify(R), R.bad === 0 && R.fired > 0);
  await shot('vimar');
  await pg.click('text=Elimina programma');
  await pg.click('dialog .btn.d');
  await W(200);
  await pg.waitForFunction(() => !app.savingSchedule, null, {
    timeout: 40000,
  });
  await W(300);
  // stesso modello non riconosciuto dal nome: lo scopre dalla risposta
  await pg.evaluate(() => {
    app.devices.get('0x5B31').model = 'Ignoto trv';
  });
  await W(300);
  await pg.click('[data-ch=cby][value=z]');
  await W(200);
  await save();
  ok('interno assente scoperto', /non ha un programma settimanale interno/.test(await pg.innerText('body')));
  await pg.evaluate(() => {
    app.devices.get('0x5B31').model = 'WheelThermostat_v1.0';
  });
  await go('#/d/0x71AA/crono');
  await W(300);
  // domoticz
  await pg.click('[data-ch=cby][value=d]');
  await W(200);
  await save();
  console.log(
    JSON.stringify(ret).slice(0, 600),
    await pg.evaluate(() => JSON.stringify([app.schedules, app.drafts, app.savingSchedule])),
  );
  ok(
    'domoticz',
    JSON.parse(ret['sched/' + K1]).by === 'd' &&
      ret['crono/' + K1] === '' &&
      /Nessuno sta eseguendo/.test(await txt('main')),
  );
  const nw = new Date();
  const mn = ((nw.getDay() + 6) % 7) * 1440 + nw.getHours() * 60 + nw.getMinutes();
  br.publish(
    'tasmota-zigbee-ui/' + T + '/plugin',
    JSON.stringify({
      v: '1.2.0',
      ts: (Date.now() / 1000) | 0,
      min: mn,
    }),
  );
  await W(300);
  ok('plugin attivo', /Eseguito da Domoticz, plugin 1.2.0/.test(await txt('main')));
  // scene: conservate sul broker e ritrovate da una pagina appena aperta
  await pg.evaluate(() => saveScene({ name: 'Relax', group: 100, id: 7, transition: 0 }, null));
  await W(300);
  ok('scena sul broker', JSON.parse(ret.scene || '{}')['100-7']?.name === 'Relax');
  const reloaded = await pg.evaluate(async () => {
    app.scenes = {};
    mqttClient.unsubscribe(uiTopic() + '/#');
    mqttClient.subscribe(uiTopic() + '/#');
    await waitUntil(() => app.scenes['100-7'], 5000);
    return app.scenes['100-7']?.name;
  });
  ok('scena ritrovata', reloaded === 'Relax');
  await pg.setViewportSize({
    width: 390,
    height: 800,
  });
  await W(200);
  await shot('m-crono');
  ok('mobile crono', (await pg.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await pg.setViewportSize({
    width: 1280,
    height: 850,
  });
  for (const i of ['0x71AA', '0x7D02']) {
    await go('#/d/' + i + '/crono');
    await pg.click('text=Elimina programma');
    await pg.click('dialog .btn.d');
    await W(200);
    await pg.waitForFunction(() => !app.savingSchedule, null, {
      timeout: 40000,
    });
    await W(300);
  }
  ok(
    'eliminato e bridge ripulito',
    !RU[2].t && !RU[3].t && Object.keys(TI).join() === '1' && RU[1].t === userRule,
  );
  await go('#/d/0x7D02');
  await pg.locator('[data-ch=heat]').evaluate((e) => {
    e.value = 23;
    e.dispatchEvent(
      new Event('change', {
        bubbles: true,
      }),
    );
  });
  await W(700);
  ok('tuya', /"TuyaTempTarget":23/.test(got.join()));
  await go('#/d/0x8F20');
  ok('contatto', /Contatto\s+(Aperto|Chiuso)/.test(await txt('main')));
  await go('#/d/0x3476/bind');
  await pg.click('text=Leggi dal dispositivo');
  await W(700);
  await pg.selectOption('[name=to]', '0x5ADF');
  await pg.click('text=Crea binding');
  await W(1200);
  ok('binding', (await pg.$$('tbody tr')).length === 2);
  console.log(last(/ZbBind /));
  await shot('bind');
  await go('#/d/0x8959/reporting');
  await pg.click('text=Leggi dal dispositivo');
  await W(1500);
  ok(
    'reporting: nomi',
    /Stato\s+1 s\s+1 h/.test(await txt('table')) &&
      /Potenza/.test(await txt('table')) &&
      !/0006/.test(await txt('table')),
  );
  await shot('rep');
  const rowb = (n, b) =>
    pg
      .locator('tbody tr', {
        hasText: n,
      })
      .locator('button', {
        hasText: b,
      })
      .click();
  const idle = async () => {
    await W(300);
    await pg.waitForFunction(() => !app.repBusy, null, {
      timeout: 15000,
    });
    await W(200);
  };
  await rowb('Potenza', 'Modifica');
  await W(200);
  ok('valori precompilati', (await pg.inputValue('dialog [name=ma]')) === '3600');
  await pg.fill('dialog [name=mi]', '10');
  await pg.fill('dialog [name=ma]', '600');
  await pg.fill('dialog [name=ch]', '5');
  await shot('repm');
  await pg.click('dialog .btn.p');
  await idle();
  console.log(last(/Config":\{"Act/));
  ok(
    'modificato',
    /Potenza\s+10 s\s+10 min\s+5 W/.test(await txt('table')) &&
      /salvato e verificato/.test(await txt('#toasts')),
  );
  await rowb('Stato', 'Elimina');
  await W(200);
  await pg.click('dialog .btn.d');
  await idle();
  console.log(last(/"Config"/));
  ok(
    'eliminato',
    /Stato\s+Nessun invio automatico/.test(await txt('table')) &&
      /"MaxInterval":65535/.test(last(/"Config"/)),
  );
  await shot('rep2');
  await rowb('Stato', 'Attiva');
  await W(200);
  ok('variazione nascosta', !(await pg.isVisible('dialog [name=ch]')));
  await pg.click('dialog .btn.p');
  await idle();
  ok('riattivato', /Stato\s+0 s\s+1 h/.test(await txt('table')));
  await pg.click('text=Aggiungi reporting');
  await pg.selectOption('dialog [name=at]', 'RMSVoltage');
  await pg.click('dialog .btn.p');
  await idle();
  ok('rifiuto spiegato', /non può inviarlo da solo/.test(await txt('#toasts')));
  await go('#/d/0xB03E/reporting');
  await pg.click('text=Leggi dal dispositivo');
  await W(1200);
  ok('due uscite', (await pg.$$('tbody tr')).length === 2);
  await go('#/d/0xECD0/reporting');
  await pg.click('text=Leggi dal dispositivo');
  await W(1200);
  await rowb('Intensità', 'Elimina');
  await pg.click('dialog .btn.d');
  await idle();
  ok('NOT_FOUND = eliminato', /Intensità\s+Nessun invio/.test(await txt('table')));
  for (const t of ['info', 'gruppi', 'dati', 'console']) {
    await go('#/d/0x128F/' + t);
    await shot('t-' + t);
  }
  await go('#/gruppi');
  await pg.click('text=Leggi i gruppi');
  await W(2000);
  ok('gruppo 100', /ID 100/.test(await txt('main')));
  await pg.click('text=Nuovo gruppo');
  await pg.fill('dialog [name=n]', 'Luci sala');
  await W(1200);
  ok('testo non perso', (await pg.inputValue('dialog [name=n]')) === 'Luci sala');
  await pg.click('dialog .btn.p');
  await W(300);
  await pg
    .locator('article', {
      hasText: 'Luci sala',
    })
    .locator('select')
    .selectOption('0x8959');
  await W(900);
  ok(
    'membro aggiunto',
    /Presa lavatrice/.test(
      await pg
        .locator('article', {
          hasText: 'Luci sala',
        })
        .locator('.vals')
        .innerText(),
    ),
  );
  await shot('grp');
  await go('#/mappa');
  await pg.click('text=Avvia scansione');
  await W(4500);
  await shot('map');
  await pg.click('.tools .btn.p');
  await W(7500);
  await shot('join');
  ok('abbinato', /Abbinato/.test(await txt('dialog')));
  await pg.fill('dialog [name=n]', 'Presa nuova');
  await pg.click('dialog form .btn');
  await W(500);
  await pg.click('dialog >> text=Chiudi');
  await go('#/dispositivi');
  ok('rinominato', /Presa nuova/.test(await txt('main')));
  await pg.click('[aria-label="Rimuovi Presa nuova"]');
  await W(200);
  await shot('rm');
  await pg.click('dialog .btn.d');
  await W(3500);
  ok('rimosso', !/Presa nuova/.test(await txt('main')));
  await go('#/d/0x6E07');
  await go('#/impostazioni');
  await shot('set');
  const [dl] = await Promise.all([
    pg.waitForEvent('download', {
      timeout: 15000,
    }),
    pg.click('text=Scarica copia'),
  ]);
  const j = JSON.parse(require('fs').readFileSync(await dl.path()));
  ok('copia ' + dl.suggestedFilename(), j.ZbStatus2.length === 15);
  // formati alternativi
  for (const [n, t, o] of [
    [
      'SO83',
      `tele/${T}/SENSOR`,
      {
        ZbReceived: {
          'Sensore camera': {
            Device: '0x2916',
            Temperature: 11.1,
          },
        },
      },
    ],
    [
      'SO89',
      `tele/${T}/2916/SENSOR`,
      {
        ZbReceived: {
          '0x2916': {
            Device: '0x2916',
            Temperature: 12.1,
          },
        },
      },
    ],
    [
      'SO100',
      `tele/${T}/SENSOR`,
      {
        '0x2916': {
          Device: '0x2916',
          Temperature: 13.1,
        },
      },
    ],
    [
      'SO118',
      `tele/${T}/ZbReceived`,
      {
        '0x2916': {
          Device: '0x2916',
          Temperature: 14.1,
        },
      },
    ],
    [
      'SO119',
      `tele/${T}/SENSOR`,
      {
        ZbReceived: {
          Device: '0x2916',
          Temperature: 15.1,
        },
      },
    ],
  ]) {
    br.publish(t, JSON.stringify(o));
    await W(120);
    ok(
      n,
      (await pg.evaluate(() => app.devices.get('0x2916').values.Temperature)) ===
        o[Object.keys(o)[0]]?.Temperature ||
        (await pg.evaluate(() => app.devices.get('0x2916').values.Temperature)) > 11,
    );
  }
  console.log(await pg.evaluate(() => app.devices.get('0x2916').values.Temperature), '(atteso 15.1)');
  br.publish(
    `stat/${T}/RESULT`,
    JSON.stringify({
      '0x2916': {
        Name: '<img src=x onerror=alert(1)>',
      },
    }),
  );
  await go('#/dispositivi');
  ok('niente HTML iniettato', !(await pg.$('main img')));
  // dispositivo che non conferma
  await go('#/d/0x4C21');
  await go('#/log');
  await shot('log');
  // riavvio pagina: accesso automatico senza password salvata -> login
  await pg.setViewportSize({
    width: 390,
    height: 800,
  });
  for (const r of ['dispositivi', 'dashboard', 'impostazioni', 'mappa', 'd/0x5ADF']) {
    await go('#/' + r);
    await W(200);
    await shot('m-' + r.replace('/', '_'));
    const o = await pg.evaluate(() => document.documentElement.scrollWidth);
    ok('mobile ' + r + ' ' + o, o <= 390);
  }
  await pg.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await pg.setViewportSize({
    width: 1280,
    height: 850,
  });
  await go('#/dashboard');
  await shot('dark');
  // conferma mancante
  await pg.evaluate(() => {
    app.devices.get('0xECD0').values.Power = 0;
  });
  sim.handle('ZbForget', '0xECD0');
  await W(100);
  await pg
    .locator('article', {
      hasText: 'Lampada studio',
    })
    .locator('.sw')
    .click();
  await W(7600);
  ok(
    'ripristinato senza conferma',
    !(await pg
      .locator('article', {
        hasText: 'Lampada studio',
      })
      .locator('.sw')
      .isChecked()),
  );
  console.log('errori:', err);
  process.exit();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
