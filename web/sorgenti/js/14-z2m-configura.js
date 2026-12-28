/*
 * "Configura come Zigbee2MQTT": passi previsti per un modello, invio, verifica, esecuzione all'abbinamento.
 *
 * Un passo è ['b'
 */

/** Endpoint del dispositivo, escluso il 242 (Green Power). */
const usableEndpoints = (device) => device.endpoints.filter((e) => e !== 242);

/** Vero se non si conoscono ancora i cluster del dispositivo. */
const needsClusters = (device, m) => !device.clusters && !!m;

/**
 * Momenti in cui Zigbee2MQTT esegue i passi.
 * interrogazione iniziale di zigbee-herdsman, uguale per tutti i modelli: device.ts, interviewInternal
 */
const PHASES = {
  i: ['Interrogazione iniziale', 'Zigbee2MQTT la fa su ogni dispositivo nuovo.'],
  c: ['Funzione configure', 'Propria di questo modello.'],
  a: ['A ogni collegamento', 'Ripetuta ogni volta che il dispositivo si riaccende o rientra in rete.'],
};

/** Letture iniziali, uguali per tutti i modelli. */
function interviewSteps(device) {
  const E = usableEndpoints(device);
  const e = E[0] || 1;
  const P = E.filter((x) => device.clusters?.[x]?.i.includes(0x20));
  return [
    ['q', e, 0, 0, [5, 4, 7, 0, 1, 2]],
    ['q', e, 0, 0, [3, 6, 0x4000]],
    ...P.flatMap((x) => [
      ['b', x, 0x20],
      ['q', x, 0x20, 0, [0]],
    ]),
  ];
}

/** Tutti i passi per questo dispositivo, endpoint per endpoint. */
function configurationSteps(device, m) {
  const rows = [];
  if (!m) {
    return rows;
  }
  const E = usableEndpoints(device);
  const C = z2mData.db.configs;
  const L = [
    ...interviewSteps(device).map((s) => ['i', s]),
    ...(m.c != null ? C[m.c] : []).map((s) => ['c', s]),
    ...(m.a != null ? C[m.a] : []).map((s) => ['a', s]),
  ];
  for (const [ph, s] of L) {
    const has = (e) => {
      const c = device.clusters?.[e];
      return !c || c.i.includes(s[2]) || (s[0] === 'b' && c.o.includes(s[2]));
    };
    const T = s[1] ? [s[1]] : !device.clusters && E.length > 1 ? [0] : (E.length ? E : [1]).filter(has);
    for (const e of T) {
      rows.push({
        s,
        ph,
        ep: e,
        k: JSON.stringify([e, s]),
        miss: !!e && E.length > 0 && !E.includes(e),
      });
    }
  }
  return rows.filter((x, i) => rows.findIndex((y) => y.k === x.k) === i);
}

/** Tipi di passo: [nome, spiegazione]. */
const STEP_TYPES = {
  b: ['Binding', 'Il dispositivo invia questi dati al bridge.'],
  r: ['Reporting', 'Ogni quanto li invia da solo.'],
  w: ['Scrittura', 'Parametri salvati nel dispositivo.'],
  c: ['Comando', 'Richieste proprie del produttore.'],
  q: ['Lettura', 'Leggono valori, non cambiano nulla.'],
};

/** "cluster/attributo" -> [divisore, unità]. */
const VALUE_UNITS = {
  '1/32': [10, 'V'],
  '1/33': [2, '%'],
  '513/0': [100, '°C'],
  '513/17': [100, '°C'],
  '513/18': [100, '°C'],
  '513/20': [100, '°C'],
  '1026/0': [100, '°C'],
  '1029/0': [100, '%'],
};

/** Unità dei valori elettrici. */
const scaledUnit = (c) =>
  c[0] === 0x702
    ? 'kWh'
    : /^[59A]05$/.test(c[1])
      ? 'V'
      : /^[59A]0B$/.test(c[1])
        ? 'W'
        : /^[59A]08$/.test(c[1])
          ? 'A'
          : 'Hz';

/** Nome e ID di un cluster. */
const clusterHtml = (id, d) =>
  `${escapeHtml(CLUSTER_NAMES[id] || clusterTechName(id, d) || 'Cluster')} <span class="mut mono">0x${hex4(id)}</span>`;

/** Nome di un attributo. */
const attributeHtml = (id, a, d, mc) => escapeHtml(attributeInfo(id, a, d, mc)?.n || '0x' + hex4(a));

/** Significato dei segnaposto. */
const PLACEHOLDER_TEXT = {
  '{C}': 'indirizzo del coordinatore',
  '{U}': 'ora attuale',
  '{L}': 'ora attuale',
  '{X}': 'ora attuale',
  '{Y}': 'ora attuale',
  '{Z}': 'fuso orario',
  '{A}': 'inizio ora legale',
  '{B}': 'fine ora legale',
};

/** Valore leggibile da un dato esadecimale. */
function decodeHexValue(t, h) {
  const match = /\{\w\}/.exec(h);
  if (match) {
    return PLACEHOLDER_TEXT[match[0]];
  }
  const n = typeLength(t);
  if (t === 0x10) {
    return parseInt(h, 16) ? 'sì' : 'no';
  }
  if (!n || n > 6) {
    return '0x' + h;
  }
  let v = 0n;
  for (let i = n - 1; i >= 0; i--) {
    v = (v << 8n) | BigInt(parseInt(h.slice(i * 2, i * 2 + 2), 16));
  }
  if (t >= 0x28 && t <= 0x2f) {
    v = BigInt.asIntN(n * 8, v);
  }
  return String(v);
}

/** Dettagli di un passo. */
function stepDetails(x, d) {
  const s = x.s;
  const [o, , c, mc] = s;
  if (o === 'b') {
    return clusterHtml(c, d);
  }
  if (o === 'r') {
    return (
      clusterHtml(c, d) +
      '<br>' +
      s[4]
        .map((a) => {
          const u = VALUE_UNITS[c + '/' + a[0]];
          const off = a[3] === 65535;
          return `<span class="sm"><b>${attributeHtml(c, a[0], d, mc)}</b>: ${off ? 'nessun invio' : `da ${formatDuration(a[2])} a ${formatDuration(a[3])}${isAnalog(a[1]) && a[4] ? `, variazione ${a[5] ? formatNumber(a[4], 3) + ' ' + scaledUnit([c, a[0].toString(16).toUpperCase()]) : u ? formatNumber(a[4] / u[0], 2) + ' ' + u[1] : formatNumber(a[4], 6)}` : ', a ogni cambio'}`}</span>`;
        })
        .join('<br>')
    );
  }
  if (o === 'w') {
    return (
      clusterHtml(c, d) +
      '<br>' +
      s[4]
        .map(
          (a) =>
            `<span class="sm"><b>${attributeHtml(c, a[0], d, mc)}</b> = ${escapeHtml(decodeHexValue(a[1], a[2]))}</span>`,
        )
        .join('<br>')
    );
  }
  if (o === 'c') {
    return clusterHtml(c, d) + `<br><span class="sm"><b>${escapeHtml(s[6])}</b></span>`;
  }
  return (
    clusterHtml(c, d) +
    `<br><span class="sm">${s[4].map((a) => attributeHtml(c, a, d, mc)).join(', ')}</span>`
  );
}

/** Nome di un cluster, in italiano se c'è. */
const clusterName = (id, d) =>
  CLUSTER_NAMES[id] ||
  {
    0: 'Informazioni di base',
    10: 'Orologio',
    15: 'Ingresso binario',
    32: 'Risveglio periodico',
    0x204: 'Interfaccia del termostato',
    0xef00: 'Tuya',
    0xfc01: 'Parametri Legrand',
  }[id] ||
  clusterTechName(id, d) ||
  'Cluster';

/** Titolo di un passo. */
const STEP_TITLES = {
  b: (n) => `Collega “${n}” al bridge`,
  r: (n) => `Imposta l’invio automatico di “${n}”`,
  w: (n) => `Scrive le impostazioni di “${n}”`,
  c: (n) => `Invia un comando speciale a “${n}”`,
  q: (n) => `Legge i valori di “${n}”`,
};

/** Perché si fa un passo. */
const STEP_REASONS = {
  b: (c) =>
    c === 3
      ? 'Serve a riconoscere il dispositivo, per esempio facendo lampeggiare il suo LED.'
      : c === 6
        ? 'Il dispositivo avvisa il bridge quando si accende o si spegne.'
        : c === 15
          ? 'Il dispositivo avvisa il bridge quando cambia il suo ingresso.'
          : 'Il dispositivo invia questi dati direttamente al bridge.',
  r: () => 'Il dispositivo invia i valori da solo, con questi tempi.',
  w: () => 'I valori restano salvati nel dispositivo.',
  c: () => 'Richiesta propria del produttore.',
  q: () => 'Non cambia nulla nel dispositivo.',
};

/** Comando Tasmota di un passo, come testo. */
function stepCommand(x, device) {
  const [o, , c, mc] = x.s;
  const s = x.s;
  const e = x.ep || usableEndpoints(device)[0] || 1;
  if (o === 'b') {
    return (
      'ZbBind ' +
      JSON.stringify({
        Device: device.id,
        Endpoint: e,
        Cluster: c,
      })
    );
  }
  const q = (sep, n, h) => hex4(c) + sep + hex2(n) + (h ? '/' + h : '');
  const t =
    o === 'r'
      ? q(
          '_',
          6,
          s[4]
            .map((a) =>
              reportConfigHex(
                a[0],
                a[1],
                a[2],
                a[3],
                a[1] === 0x39 || a[1] === 0x3a ? a[4] : a[4] ? Math.max(1, Math.round(a[4])) : 0,
              ),
            )
            .join(''),
        )
      : o === 'w'
        ? q('_', 2, s[4].map((a) => littleEndian(a[0], 2) + hex2(a[1]) + fillPlaceholders(a[2])).join(''))
        : o === 'c'
          ? q('!', s[4], fillPlaceholders(s[5]))
          : q('_', 0, s[4].map((a) => littleEndian(a, 2)).join(''));
  return (
    'ZbSend ' +
    JSON.stringify({
      Device: device.id,
      Endpoint: e,
      ...(mc
        ? {
            Manuf: mc,
          }
        : {}),
      Send: t,
    })
  );
}

/**
 * Risposta alla verifica dei Legrand.
 * I dispositivi Legrand/BTicino alimentati, quando si abbinano, chiedono a tutti l'attributo 0000/F000 (secondi dall'accensione).
 * Se nessuno risponde, o il valore è alto, lasciano la rete. Zigbee2MQTT risponde 23: Tasmota da solo non lo fa.
 */
const legrandReply = (device) => ({
  Device: device.id,
  Endpoint: device.lgEp || usableEndpoints(device)[0] || 1,
  Manuf: 0x1021,
  Send: '0000^01/00F0002317000000',
});

/** Vero per Legrand, BTicino e Netatmo. */
const isLegrand = (device) => /legrand|bticino|netatmo/i.test(cleanText(device.manufacturer));

/** Risponde se il messaggio chiede l'attributo 0000/F000. */
function answerLegrandCheck(device, data) {
  if (
    !isAutoConfigOn() ||
    Number(data.Cluster) !== 0 ||
    !Array.isArray(data.Read) ||
    !data.Read.map(Number).includes(0xf000)
  ) {
    return;
  }
  device.lgEp = data.Endpoint;
  if (Date.now() - (device.lgAt || 0) < 800) {
    return;
  }
  device.lgAt = Date.now();
  sendUserCommand('ZbSend', legrandReply(device));
  const joining = app.join.items[device.id];
  if (joining) {
    joining.lg = 1;
  }
}

/**
 * Passi da ripetere quando un dispositivo rientra in rete.
 * passi "a ogni collegamento" dei dispositivi già abbinati
 */
function runReconnectSteps(device) {
  if (!isAutoConfigOn() || !z2mData.db || app.configRun?.busy || Date.now() - (device.anAt || 0) < 30000) {
    return;
  }
  const model = currentModel(device);
  if (model?.a == null) {
    return;
  }
  device.anAt = Date.now();
  for (const x of configurationSteps(device, model)) {
    if (x.ph === 'a' && !x.miss && x.ep && !app.skippedSteps?.[device.id]?.[x.k] && x.s[0] !== 'r') {
      const c = stepCommand(x, device);
      const i = c.indexOf(' ');
      sendCommand(c.slice(0, i), c.slice(i + 1));
    }
  }
}

/** Conserva una risposta, per i passi in attesa. */
const recordReply = (id, k, v) => {
  (app.replies ??= []).push({
    at: Date.now(),
    id,
    k,
    v,
  });
  if (app.replies.length > 80) {
    app.replies.shift();
  }
};

/** Vero se si sta configurando o leggendo quel dispositivo. */
const isBusy = (id) => (app.configRun?.busy && app.configRun.id === id) || app.featureBusy === id;

/** Spiega un codice di errore Zigbee. */
const zclError = (v) =>
  ({
    128: 'comando non valido per il dispositivo',
    129: 'comando non supportato',
    130: 'comando non supportato',
    134: 'attributo non presente',
    135: 'valore non accettato',
    136: 'sola lettura',
    139: 'non trovato',
    140: 'non può inviarlo da solo',
    141: 'tipo di dato diverso',
    195: 'cluster non presente',
    126: 'non autorizzato',
    137: 'memoria del dispositivo piena',
    148: 'tempo scaduto',
  })[v.Status] ||
  v.StatusMsg ||
  v.StatusMessage ||
  'errore ' + v.Status;

/** Nomi Tasmota di moltiplicatori e divisori. */
const SCALE_NAMES = {
  0x600: 'ACVoltageMultiplier',
  0x601: 'ACVoltageDivisor',
  0x602: 'ACCurrentMultiplier',
  0x603: 'ACCurrentDivisor',
  0x604: 'ACPowerMultiplier',
  0x605: 'ACPowerDivisor',
  0x400: 'ACFrequencyMultiplier',
  0x401: 'ACFrequencyDivisor',
};

/** Attributi [moltiplicatore, divisore] di una misura. */
const scaleAttributes = (c, at) =>
  c === 0x702
    ? [0x301, 0x302]
    : at === 0x300
      ? [0x400, 0x401]
      : (at & 15) === 5
        ? [0x600, 0x601]
        : (at & 15) === 8
          ? [0x602, 0x603]
          : [0x604, 0x605];

/** Legge dal dispositivo il rapporto tra valore grezzo e unità. */
async function readScale(device, ep, c, at) {
  // variazione in unità reali: servono moltiplicatore e divisore del dispositivo
  const P = scaleAttributes(c, at);
  const N = SCALE_NAMES;
  const g = (a) => {
    const v = device.values[N[a]] ?? device.values[hex4(c) + '/' + hex4(a)];
    return v == null ? null : Number(v);
  };
  const ok = () => P.every((a) => g(a) != null);
  const f = c + '|' + P[0];
  if (!ok() && !(device.zsk ??= {})[f]) {
    device.zsk[f] = 1;
    sendRaw(device, ep, c, 0, '_', 0, P.map((a) => littleEndian(a, 2)).join(''));
    await waitUntil(ok, 3000);
  }
  return ok() && g(P[0]) > 0 ? g(P[1]) / g(P[0]) : null;
}

/** Esegue un passo e ne verifica l'esito: [stato, dettaglio]. */
async function runStep(device, step) {
  const [type, , cluster, manufacturer] = step.s;
  const definition = step.s;
  const startedAt = Date.now();
  const clusterHex = hex4(cluster);
  const findReply = (k, f) =>
    app.replies?.find((r) => r.at >= startedAt && r.id === device.id && r.k === k && (!f || f(r.v)));
  const findResponse = (...cc) =>
    findReply('resp', (v) => cc.some((q) => String(v.Command || '').toUpperCase() === q));
  if (type === 'b') {
    sendUserCommand('ZbBind', {
      Device: device.id,
      Endpoint: step.ep,
      Cluster: cluster,
    });
    await waitUntil(() => findReply('bind'), 7000);
    const r = findReply('bind');
    return !r
      ? ['none']
      : r.v.Status
        ? [
            'bad',
            r.v.Status === 140 || r.v.Status === 0x8c
              ? 'memoria dei binding piena'
              : /^NOT_SUPP/i.test(r.v.StatusMessage || '')
                ? 'il dispositivo non lo supporta'
                : r.v.StatusMessage || 'errore ' + r.v.Status,
          ]
        : ['ok'];
  }
  if (type === 'r') {
    const rows = [];
    for (const a of definition[4]) {
      let ch = a[4];
      if (a[5]) {
        const k = await readScale(device, step.ep, cluster, a[0]);
        ch = k ? a[4] * k : a[4];
      }
      if (a[1] !== 0x39 && a[1] !== 0x3a) {
        ch = ch ? Math.max(1, Math.round(ch)) : 0;
      }
      rows.push([a[0], a[1], a[2], a[3], ch]);
    }
    const t1 = Date.now();
    const g1 = (k, f) =>
      app.replies.find((r) => r.at >= t1 && r.id === device.id && r.k === k && (!f || f(r.v)));
    sendRaw(device, step.ep, cluster, manufacturer, '_', 6, rows.map((a) => reportConfigHex(...a)).join(''));
    const R = () =>
      g1('cfg') ||
      g1('resp', (v) =>
        [clusterHex + '!06', clusterHex + '_06', clusterHex + '_07'].includes(
          String(v.Command || '').toUpperCase(),
        ),
      );
    await waitUntil(R, 6000);
    const r = R();
    if (r?.k === 'resp' && r.v.Status) {
      return ['bad', zclError(r.v)];
    }
    const t2 = Date.now();
    const L = () =>
      app.replies
        .filter((q) => q.at >= t2 && q.id === device.id && q.k === 'rcfg')
        .flatMap((q) => Object.entries(q.v));
    const find = (a) => L().find(([k]) => k.toUpperCase().startsWith(clusterHex + '/' + hex4(a)))?.[1];
    sendRaw(
      device,
      step.ep,
      cluster,
      manufacturer,
      '_',
      8,
      rows.map((a) => '00' + littleEndian(a[0], 2)).join(''),
    );
    await waitUntil(() => rows.every((a) => find(a[0])), r ? 4500 : 2500);
    if (!r && !L().length) {
      return ['none'];
    }
    const bad = [];
    const n = (v) => (v == null ? null : v === -1 || v > 65535 ? 65535 : v);
    let seen = 0;
    for (const a of rows) {
      const v = find(a[0]);
      const nm = attributeInfo(cluster, a[0], device, manufacturer)?.n || '0x' + hex4(a[0]);
      if (!v) {
        continue;
      }
      seen++;
      if (v.Status && a[3] !== 65535) {
        bad.push(nm + ': ' + zclError(v));
      } else if (!v.Status && (n(v.MinInterval) !== a[2] || n(v.MaxInterval) !== a[3]) && a[3] !== 65535) {
        bad.push(
          `${nm}: il dispositivo ha scelto da ${formatDuration(n(v.MinInterval))} a ${formatDuration(n(v.MaxInterval))}`,
        );
      }
    }
    if (!bad.length && r?.k === 'cfg') {
      for (const [k, v] of Object.entries(r.v || {})) {
        if (v?.Status) {
          bad.push((rows[k] ? k : rawKeyName(k, device) || k) + ': ' + zclError(v));
        }
      }
    }
    return bad.length
      ? [
          (bad.length < rows.length && bad.every((b) => /ha scelto/.test(b))) ||
          bad.every((b) => /ha scelto/.test(b))
            ? 'warn'
            : 'bad',
          bad.join('; '),
        ]
      : seen === rows.length
        ? ['ok', 'verificato']
        : ['ok', 'accettato'];
  }
  if (type === 'w') {
    sendRaw(
      device,
      step.ep,
      cluster,
      manufacturer,
      '_',
      2,
      definition[4].map((a) => littleEndian(a[0], 2) + hex2(a[1]) + fillPlaceholders(a[2])).join(''),
    );
    const C = [clusterHex + '_04', clusterHex + '!02', clusterHex + '_02'];
    await waitUntil(() => findResponse(...C), 6000);
    const r = findResponse(...C);
    return !r ? ['none'] : r.v.Status ? ['bad', zclError(r.v)] : ['ok'];
  }
  if (type === 'c') {
    sendRaw(device, step.ep, cluster, manufacturer, '!', definition[4], fillPlaceholders(definition[5]));
    const C = clusterHex + '!' + hex2(definition[4]);
    await waitUntil(() => findResponse(C), 2500);
    const r = findResponse(C);
    return r?.v.Status ? ['bad', zclError(r.v)] : ['ok', r ? '' : 'inviato'];
  }
  sendRaw(
    device,
    step.ep,
    cluster,
    manufacturer,
    '_',
    0,
    definition[4].map((a) => littleEndian(a, 2)).join(''),
  );
  await waitUntil(() => findReply('msg'), cluster === 0 ? 4500 : 1500);
  return findReply('msg') ? ['ok'] : cluster === 0 ? ['none'] : ['sent', 'nessun valore ricevuto'];
}

/** Esegue tutti i passi scelti. */
async function applyConfiguration(device) {
  const model = currentModel(device);
  if (app.configRun?.busy || !model) {
    return;
  }
  if (!simulator && !mqttClient?.connected) {
    return toast('Non collegato al broker: configurazione non inviata.', 1);
  }
  const skipped = ((app.skippedSteps ??= {})[device.id] ??= {});
  const run = (app.configRun = {
    id: device.id,
    busy: 1,
    res: {},
    msg: '',
  });
  app.replies = [];
  device.zsk = {};
  draw();
  try {
    if (needsClusters(device, model)) {
      run.msg = 'Leggo gli endpoint del dispositivo…';
      draw();
      const old = configurationSteps(device, model)
        .filter((x) => skipped[x.k])
        .map((x) => JSON.stringify(x.s));
      sendUserCommand('ZbProbe', device.id);
      await waitUntil(
        () => device.clusters && usableEndpoints(device).every((e) => device.clusters[e]),
        9000,
      );
      if (!device.clusters) {
        run.noCls = 1;
      } else {
        configurationSteps(device, model).forEach((x) => {
          if (old.includes(JSON.stringify(x.s))) {
            skipped[x.k] = 1;
          }
        });
      }
    }
    if (device.clusters) {
      delete run.noCls;
    }
    let steps = configurationSteps(device, model);
    if (run.noCls) {
      steps = steps.flatMap((x) =>
        x.ep
          ? [x]
          : usableEndpoints(device).map((e) => ({
              ...x,
              ep: e,
              k: x.k,
            })),
      );
    }
    steps = steps.filter((x) => !skipped[x.k] && !x.miss);
    let count = 0;
    let unanswered = 0;
    const total = steps.length;
    for (const x of steps) {
      if (app.configRun !== run || run.stop) {
        break;
      }
      run.msg = `Passo ${++count} di ${total}`;
      run.now = x.k;
      draw();
      const result = await runStep(device, x);
      if (app.configRun !== run) {
        return;
      }
      const o = run.res[x.k];
      if (!o || o[0] !== 'bad') {
        run.res[x.k] = result;
      }
      if (result[0] === 'none') {
        if (
          ++unanswered >= Math.min(3, total) &&
          !Object.values(run.res).some((q) => q[0] === 'ok' && q[1] !== 'inviato')
        ) {
          run.dead = 1;
          break;
        }
      } else {
        unanswered = 0;
      }
      draw();
      await sleep(150);
    }
    const results = Object.values(run.res);
    const c = (k) => results.filter((q) => q[0] === k).length;
    run.sum = {
      ok: c('ok') + c('warn') + c('sent'),
      bad: c('bad'),
      none: c('none'),
    };
    if (!run.dead) {
      sendCommand('ZbBindState', device.id);
      sendCommand('ZbInfo', device.id);
    }
    toast(
      run.dead
        ? `${deviceLabel(device)} non risponde${device.battery != null ? ': sveglialo premendo il suo tasto e riprova' : ''}`
        : run.stop
          ? 'Configurazione interrotta'
          : run.sum.bad || run.sum.none
            ? `${deviceLabel(device)}: ${run.sum.ok} passi riusciti, ${run.sum.bad + run.sum.none} no`
            : `${deviceLabel(device)}: configurazione completata`,
      run.dead || run.sum.bad || run.sum.none,
    );
  } catch (e) {
    console.error(e);
    toast('Configurazione interrotta: ' + e.message, 1);
  } finally {
    run.busy = 0;
    run.now = '';
    run.msg = '';
    draw();
  }
}

/** Esiti: [colore, testo]. */
const STEP_STATUS = {
  sent: ['mut', 'Inviato'],
  ok: ['ok', 'Riuscito'],
  warn: ['warn', 'Accettato con valori diversi'],
  bad: ['bad', 'Non accettato'],
  none: ['bad', 'Nessuna risposta'],
};

/**
 * Vero se la configurazione automatica è attiva.
 * come Zigbee2MQTT: la procedura parte da sola quando un dispositivo si abbina. Si aspetta che Tasmota finisca il suo binding automatico
 */
const isAutoConfigOn = () => storage.get('zauto', true);

/** Configura i dispositivi appena abbinati. Chiamata ogni secondo. */
async function autoConfigure() {
  if (!isAutoConfigOn() || app.configRun?.busy || app.featureBusy || !z2mData.db) {
    return;
  }
  for (const joining of Object.values(app.join.items)) {
    const device = app.devices.get(joining.id);
    if (!device || joining.auto || !joining.done || Date.now() - joining.done < (simulator ? 1500 : 7000)) {
      continue;
    }
    if (!device.model) {
      if (Date.now() - joining.done > 40000) {
        joining.auto = ['bad', 'Modello non letto: configurazione non eseguita.'];
      }
      continue;
    }
    const model = currentModel(device);
    if (!model) {
      joining.auto = ['mut', 'Modello non presente in Zigbee2MQTT: nessuna configurazione.'];
      continue;
    }
    joining.auto = ['mut', 'Configurazione…'];
    await applyConfiguration(device);
    const run = app.configRun?.id === device.id && app.configRun.sum;
    const Z = app.configRun;
    joining.auto = !run
      ? ['bad', 'Configurazione non completata.']
      : Z.dead
        ? ['bad', 'Non risponde: sveglialo e premi “Configura come Zigbee2MQTT”.']
        : run.bad || run.none
          ? ['warn', `Configurato: ${run.ok} passi riusciti, ${run.bad + run.none} no.`]
          : [
              'ok',
              `Configurato come Zigbee2MQTT: ${run.ok} ${run.ok === 1 ? 'passo riuscito' : 'passi riusciti'}.`,
            ];
    draw();
    return;
  }
}
