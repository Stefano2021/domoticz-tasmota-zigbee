/*
 * Schermate della parte Zigbee2MQTT.
 */

/** Pannello "Lettura e scrittura". */
function featuresPanel(device, m) {
  const F = modelFeatures(m);
  const dv = `data-d="${device.id}"`;
  const bz = !!app.featureBusy || !!app.configRun?.busy;
  const M = app.featureMessages?.[device.id] || {};
  const show = app.showCommands !== 0;
  if (!z2mData.db.expo) {
    return '<section class="panel"><p>I dati caricati sono di una versione precedente e non hanno i comandi di lettura e scrittura. Premi “Recupera dati aggiornati” nelle Impostazioni.</p></section>';
  }
  if (!F.length) {
    return `<section class="panel"><p>Per questo modello non ci sono comandi che si possano inviare con Tasmota.</p></section>`;
  }
  const line = (t, s) =>
    `<div class="zcm"><span class="mut">${t}</span><code>${s.map((q) => escapeHtml(stepCommand(toStep(device, q), device))).join('<br>')}</code></div>`;
  return `<section class="panel"><div class="row sp"><h2>Lettura e scrittura</h2><div class="row"><label class="c sm"><input type="checkbox" data-live="1" data-ch="zcmd" ${show ? 'checked' : ''}> Mostra i comandi Tasmota</label>${app.readingAll === device.id ? '<button class="btn" data-a="zallstop">Interrompi</button>' : `<button class="btn" data-a="zall" ${dv} ${bz ? 'disabled' : ''}>Leggi tutto</button>`}</div></div>${device.battery != null ? '<p class="sm mut">Dispositivo a batteria: premi un suo tasto subito prima di leggere o scrivere.</p>' : ''}
  <div class="zio">${F.map((e, i) => {
    const G = readSteps(e);
    const V = featureValues(e);
    const q = `${dv} data-i="${i}" ${bz ? 'disabled' : ''}`;
    const cur = e.x ? decodeFeature(device, e, rawFeatureValue(device, e)) : undefined;
    const ex = e.s?.n
      ? typeof cur === 'number' && writeSteps(e, cur)
        ? cur
        : e.r?.[0] != null && e.r?.[1] != null
          ? Math.round((e.r[0] + e.r[1]) / 2)
          : (e.r?.[0] ?? 1)
      : 0;
    const msg = M[i];
    const ctl = !e.s
      ? ''
      : e.s.n
        ? `<form class="row" data-f="zset" ${dv} data-i="${i}"><input type="number" name="v" aria-label="${escapeHtml(featureLabel(e))}" ${e.r?.[0] != null ? `min="${e.r[0]}"` : ''} ${e.r?.[1] != null ? `max="${e.r[1]}"` : ''} step="${e.r?.[2] || 'any'}" value="${typeof cur === 'number' ? cur : ''}" required><span class="mut">${escapeHtml(e.u || '')}</span><button class="btn" ${bz ? 'disabled' : ''}>Scrivi</button></form>`
        : V.length <= 4
          ? `<div class="row">${V.map((v) => `<button class="btn ${cur !== undefined && String(cur) === String(v) ? 'on' : ''}" data-a="zset" ${q} data-v="${escapeHtml(v)}">${escapeHtml(v)}</button>`).join('')}</div>`
          : `<form class="row" data-f="zset" ${dv} data-i="${i}"><select name="v" aria-label="${escapeHtml(featureLabel(e))}">${V.map((v) => `<option value="${escapeHtml(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('')}</select><button class="btn" ${bz ? 'disabled' : ''}>Scrivi</button></form>`;
    return `<div data-k="zf${i}"><div class="zh"><div><b>${escapeHtml(featureLabel(e))}</b> <span class="sm mut mono">${escapeHtml(e.n)}</span>${e.d ? `<br><span class="sm mut" lang="en">${escapeHtml(e.d)}</span>` : ''}</div><div>${e.x || G ? featureValueHtml(device, e) : '<span class="sm mut">Solo scrittura</span>'}</div><div class="row">${G ? `<button class="btn" data-a="zread" ${q}>Leggi</button>` : ''}${ctl}</div></div>${msg ? `<p class="sm ${msg[0]}" role="status">${escapeHtml(msg[1])}</p>` : ''}
    ${
      show && (G || e.s)
        ? `<div class="zcs">${G ? line('Lettura', G) : ''}${
            e.s?.n
              ? ((s) =>
                  s
                    ? line(`Scrittura, ${escapeHtml(formatNumber(ex))}${e.u ? ' ' + escapeHtml(e.u) : ''}`, s)
                    : '')(writeSteps(e, ex))
              : V.slice(0, 8)
                  .map((v) => line('Scrittura, ' + escapeHtml(v), writeSteps(e, v)))
                  .join('')
          }</div>`
        : ''
    }</div>`;
  }).join('')}</div>
  ${m.o?.length ? `<p class="sm mut">Previsti da Zigbee2MQTT ma non riproducibili qui: ${escapeHtml(m.o.join(', '))}.</p>` : ''}</section>`;
}

/** Scelta tra più modelli con lo stesso nome. */
const modelPicker = (device, L, m, bz) =>
  L.length > 1
    ? `<label class="f">Più modelli usano lo stesso nome: scegli il tuo<select data-ch="zpick" data-d="${device.id}" data-live="1" ${bz ? 'disabled' : ''}>${L.map((q, i) => `<option value="${i}" ${q === m ? 'selected' : ''}>${escapeHtml(q.v)} ${escapeHtml(q.m)} – ${escapeHtml(q.d)}</option>`).join('')}</select></label>`
    : '';

/** Riepilogo di ciò che fa Zigbee2MQTT. */
const configurationSummary = (X, m, d) => {
  const T = [
    ['b', 'binding', 'binding'],
    ['r', 'reporting', 'reporting'],
    ['w', 'scrittura', 'scritture'],
    ['c', 'comando', 'comandi'],
    ['q', 'lettura', 'letture'],
  ];
  const c = (p, g) => X.filter((x) => x.ph === p && x.s[0] === g).length;
  const say = (p) =>
    T.map(([g, a, b]) => [c(p, g), a, b])
      .filter((x) => x[0])
      .map((x) => `${x[0]} ${x[0] === 1 ? x[1] : x[2]}`)
      .join(', ') || 'nessun passo';
  return `<section class="panel"><h2>Cosa fa Zigbee2MQTT alla prima connessione</h2><dl>${Object.entries(
    PHASES,
  )
    .map(([p, [t, x]]) =>
      p === 'a' && !X.some((q) => q.ph === 'a')
        ? ''
        : `<dt>${t}</dt><dd>${say(p)}<br><span class="sm mut">${x}</span></dd>`,
    )
    .join(
      '',
    )}${isLegrand(d) ? `<dt>Verifica Legrand</dt><dd>1 risposta con un valore<br><span class="sm mut">Durante l’abbinamento il dispositivo può chiedere al bridge l’attributo <span class="mono">0000/F000</span>. Zigbee2MQTT risponde 23; senza risposta i modelli che la richiedono lasciano la rete. Tasmota non risponde: lo fa questa pagina, finché è aperta.</span><br><code class="mut">ZbSend ${escapeHtml(JSON.stringify(legrandReply(d)))}</code><br><span class="sm ${d.lgAt ? 'ok' : 'mut'}">${d.lgAt ? 'Richiesta ricevuta e risposta inviata ' + timeAgo(d.lgAt) : 'Nessuna richiesta ricevuta da quando la pagina è aperta'}</span></dd>` : ''}</dl>${m.h ? `<p class="sm">Codice originale: <a href="https://github.com/Koenkk/zigbee-herdsman-converters/blob/master/src/devices/${escapeHtml(m.h)}.ts" target="_blank" rel="noopener">${escapeHtml(m.h)}.ts</a>, <a href="https://github.com/Koenkk/zigbee-herdsman/blob/master/src/controller/model/device.ts" target="_blank" rel="noopener">device.ts</a></p>` : ''}</section>`;
};

/** Interruttore della configurazione automatica. */
const autoConfigSwitch = () =>
  `<label class="c sp"><span class="grow">Configura come Zigbee2MQTT all’abbinamento<br><span class="sm mut">Interroga e configura il dispositivo appena si collega, e risponde alla verifica dei Legrand/BTicino. La pagina deve restare aperta.</span></span><input type="checkbox" class="sw" role="switch" data-live="1" data-ch="zauto" ${isAutoConfigOn() ? 'checked' : ''}></label>`;

/** Esito della configurazione nella finestra di abbinamento. */
const joinStatus = (device, j) => {
  const model = currentModel(device);
  const run = isBusy(device.id) && app.configRun?.busy;
  return `${j.lg ? '<span class="sm ok">Verifica Legrand: risposta inviata.</span>' : ''}${run ? `<span class="sm mut" role="status">Configurazione: ${escapeHtml(app.configRun.msg)}</span>` : j.auto ? `<span class="sm ${j.auto[0]}" role="status">${escapeHtml(j.auto[1])}</span>` : isAutoConfigOn() && j.step > 1 ? '<span class="sm mut">Tra poco parte la configurazione…</span>' : ''}${model ? `<a class="sm" href="#/d/${j.id}/z2mconf">${j.auto ? 'Vedi i passi' : 'Configura come Zigbee2MQTT'}</a>` : ''}`;
};

/** Scheda Zigbee2MQTT del dispositivo. */
function z2mTab(device, conf) {
  if (!z2mData.db) {
    return emptyMessage(
      'Dati di Zigbee2MQTT non disponibili',
      z2mData.err || 'Caricamento…',
      z2mData.err ? '<button class="btn p" data-a="zget">Recupera dati aggiornati</button>' : '',
    );
  }
  const dv = `data-d="${device.id}"`;
  if (!device.model) {
    return emptyMessage(
      'Modello non ancora letto',
      'Serve il modello del dispositivo per trovare la sua configurazione.',
      `<button class="btn p" data-a="probe" ${dv}>Rileggi endpoint e modello</button>`,
    );
  }
  const L = findModels(device);
  const model = currentModel(device);
  if (!model) {
    return emptyMessage(
      'Modello non presente in Zigbee2MQTT',
      `“${escapeHtml(device.model)}”${device.manufacturer ? ' di “' + escapeHtml(device.manufacturer) + '”' : ''} non c’è nella versione ${escapeHtml(z2mVersion(z2mData.db))} dei dati.`,
      '<button class="btn" data-a="zget">Recupera dati aggiornati</button>',
    );
  }
  const X = configurationSteps(device, model);
  const off = app.skippedSteps?.[device.id] || {};
  const run = app.configRun?.id === device.id ? app.configRun : null;
  const bz = !!app.configRun?.busy;
  const n = X.filter((x) => !off[x.k] && !x.miss).length;
  const multi = usableEndpoints(device).length > 1;
  const seg = `<div class="row" role="group" aria-label="Vista"><a class="btn ${conf ? '' : 'on'}" ${conf ? '' : 'aria-current="true"'} href="#/d/${device.id}/z2m">Lettura e scrittura</a><a class="btn ${conf ? 'on' : ''}" ${conf ? 'aria-current="true"' : ''} href="#/d/${device.id}/z2mconf">Configurazione iniziale</a></div>`;
  if (!conf) {
    return `<section class="panel"><h2>${escapeHtml(model.v)} ${escapeHtml(model.m)}</h2><p class="mut">${escapeHtml(model.d)}</p>${modelPicker(device, L, model, bz)}${seg}</section>${featuresPanel(device, model)}${manufacturerPanel(device, model)}`;
  }
  return `<section class="panel"><h2>${escapeHtml(model.v)} ${escapeHtml(model.m)}</h2><p class="mut">${escapeHtml(model.d)}</p>${modelPicker(device, L, model, bz)}${seg}
  ${
    X.length
      ? `<p>Quando questo modello si collega, Zigbee2MQTT esegue ${X.length === 1 ? 'il passo elencato' : `i ${X.length} passi elencati`} qui sotto. Togli la spunta a quelli che non vuoi, poi premi il pulsante.</p>${model.x ? '<p class="note warn">Per questo modello l’elenco può essere incompleto: una parte della procedura dipende dal dispositivo reale o usa funzioni che Tasmota non ha.</p>' : ''}${needsClusters(device, model) ? '<p class="sm mut">Prima dell’invio leggo quali funzioni ha il dispositivo: l’elenco può cambiare di qualche passo.</p>' : ''}${device.battery != null ? '<p class="note">Dispositivo a batteria: premi un suo tasto subito prima di iniziare, e ancora ogni pochi secondi durante l’invio.</p>' : ''}
  <div class="row">${run?.busy ? `<button class="btn" data-a="zstop">Interrompi</button><span class="mut" role="status">${escapeHtml(run.msg)}</span>` : `<button class="btn p" data-a="zgo" ${dv} ${bz || !n ? 'disabled' : ''}>Configura come Zigbee2MQTT</button><span class="sm mut">${n === X.length ? `Invia ${n === 1 ? '1 passo' : `tutti e ${n} i passi`}` : `Invia ${n} ${n === 1 ? 'passo' : 'passi'} su ${X.length}`}</span>`}</div>
  ${run && !run.busy && run.sum ? `<p class="note ${run.dead || run.sum.bad || run.sum.none ? 'warn' : 'ok'}" role="status">${run.dead ? 'Il dispositivo non risponde: invio fermato.' : `${run.sum.ok} riusciti${run.sum.bad ? `, ${run.sum.bad} non accettati` : ''}${run.sum.none ? `, ${run.sum.none} senza risposta` : ''}.`}</p>` : ''}`
      : `<p>${model.x ? 'La procedura di questo modello non si può riprodurre con Tasmota.' : 'Zigbee2MQTT non esegue nessuna configurazione su questo modello.'}</p>`
  }</section>
  ${X.length ? configurationSummary(X, model, device) : ''}
  ${
    X.length
      ? `<section class="panel"><h2>${X.length === 1 ? 'Il passo previsto' : `I ${X.length} passi previsti`}</h2><div class="zst">${X.map(
          (x, i) => {
            const r = run?.res[x.k];
            const now = run?.busy && run.now === x.k;
            const [o, , c] = x.s;
            const det = stepDetails(x, device).split('<br>').slice(1).join('<br>');
            return `<label data-k="${escapeHtml(x.k)}"><input type="checkbox" data-live="1" data-ch="zoff" ${dv} data-k2="${escapeHtml(x.k)}" ${off[x.k] || x.miss ? '' : 'checked'} ${bz || x.miss ? 'disabled' : ''}><span><b>${i + 1}. ${escapeHtml(STEP_TITLES[o](clusterName(c, device)))}</b> <span class="sm mut">${STEP_TYPES[o][0]}, ${PHASES[x.ph][0].toLowerCase()}${multi && x.ep ? `, endpoint ${x.ep}` : ''}</span><br><span class="sm mut">${STEP_REASONS[o](c)}</span>${det ? '<br>' + det : ''}${x.miss ? `<br><span class="sm warn">Endpoint ${x.ep} assente su questo dispositivo</span>` : ''}<br><code class="mut">${escapeHtml(stepCommand(x, device))}</code></span><span class="sm ${now ? 'mut' : r ? STEP_STATUS[r[0]][0] : ''}">${now ? 'In corso…' : r ? `${STEP_STATUS[r[0]][1]}${r[1] ? ': ' + escapeHtml(r[1]) : ''}` : off[x.k] || x.miss ? '<span class="mut">Escluso</span>' : '<span class="mut">Da inviare</span>'}</span></label>`;
          },
        ).join('')}</div></section>`
      : ''
  }`;
}

/**
 * Parametri del produttore, valori grezzi.
 * attributi propri del produttore: lettura e scrittura diretta
 */
function manufacturerPanel(device, m) {
  const R = (m.k || [])
    .map((i) => z2mData.db.clusters[i])
    .filter(
      (c) =>
        c[4].length && (!device.clusters || Object.values(device.clusters).some((e) => e.i.includes(c[0]))),
    );
  if (!R.length) {
    return '';
  }
  return `<section class="panel"><div><h2>Tutti i parametri del produttore, valori grezzi</h2><p class="sm mut">Non tutti sono presenti su ogni dispositivo. Il significato dei valori è nella pagina del modello su Zigbee2MQTT.</p></div>${R.map(
    (c) =>
      `<details data-k="z${c[0]}${escapeHtml(c[1])}"><summary>${escapeHtml(c[1])} <span class="mut mono">0x${hex4(c[0])}</span> <span class="mut sm">${c[4].length}</span></summary><div class="tw" style="margin-top:10px"><table><tbody>${c[4]
        .map((a) => {
          const k = hex4(c[0]) + '/' + hex4(a[0]);
          const v = device.values[k];
          const mc = a[4] ?? c[3];
          const q = `data-d="${device.id}" data-c="${c[0]}" data-at="${a[0]}" data-mc="${mc}"`;
          return `<tr><td>${escapeHtml(a[1])}<br><span class="sm mut mono">${k} ${escapeHtml(typeName(a[2]))}</span></td><td>${v === undefined ? '<span class="mut">–</span>' : escapeHtml(typeof v === 'object' ? JSON.stringify(v) : v)}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap;gap:6px">${a[3] & 1 ? `<button class="btn" data-a="zard" ${q}>Leggi</button>` : ''}${a[3] & 2 && typeLength(a[2]) && typeLength(a[2]) <= 6 ? `<button class="btn" data-a="zawr" ${q} data-t="${a[2]}" data-n="${escapeHtml(a[1])}">Scrivi</button>` : ''}</div></td></tr>`;
        })
        .join('')}</tbody></table></div></details>`,
  ).join('')}</section>`;
}

/** Pannello nelle Impostazioni. */
function z2mDataPanel() {
  const o = z2mData.db;
  const old = z2mData.latest && o && compareVersions(z2mData.latest, z2mVersion(o)) > 0;
  return `<section class="panel"><h2>Zigbee2MQTT</h2>${autoConfigSwitch()}<p class="mut">Nomi di cluster e attributi, e configurazione al primo collegamento di ogni modello supportato da Zigbee2MQTT.</p>${o ? `<dl><dt>Versione</dt><dd>${escapeHtml(z2mVersion(o))} <span class="mut">(${z2mData.from})</span></dd><dt>Modelli</dt><dd>${formatNumber(o.models.length)}</dd><dt>Cluster</dt><dd>${formatNumber(o.clusters.length)}, con ${formatNumber(o.clusters.reduce((n, c) => n + c[4].length, 0))} attributi</dd></dl>` : `<p class="${z2mData.err ? 'bad' : 'mut'}">${escapeHtml(z2mData.err || 'Caricamento…')}</p>`}
  ${old ? `<p class="note">È uscita la versione ${escapeHtml(z2mData.latest)}. Il repository si aggiorna da solo una volta a settimana.</p>` : ''}<div class="row"><button class="btn p" data-a="zget" ${z2mData.busy ? 'disabled' : ''}>${z2mData.busy || 'Recupera dati aggiornati'}</button><label class="btn">Carica da file<input type="file" accept=".json,application/json" data-ch="zfile" hidden></label>${o ? '<button class="btn" data-a="zsave">Salva in un file</button><a class="btn" href="#/catalogo">Apri il catalogo</a>' : ''}</div><p class="sm mut">Fonte: <a href="https://github.com/Koenkk/zigbee-herdsman-converters" target="_blank" rel="noopener">zigbee-herdsman-converters</a> e <a href="https://github.com/Koenkk/zigbee-herdsman" target="_blank" rel="noopener">zigbee-herdsman</a>, licenza MIT.</p></section>`;
}

/** Pagina del catalogo. */
function catalogPage() {
  const o = z2mData.db;
  if (!o) {
    return emptyMessage('Dati non disponibili', z2mData.err || 'Caricamento…');
  }
  const q = (app.catalogSearch || '').trim().toLowerCase();
  const hex = /^(0x)?[0-9a-f]{4}$/.test(q) ? parseInt(q.replace('0x', ''), 16) : -1;
  const W = q.split(/\s+/);
  const N = 40;
  const M =
    q.length > 1
      ? o.models.filter((m) => {
          const t = (
            m.v +
            ' ' +
            m.m +
            ' ' +
            m.d +
            ' ' +
            (m.z || []).join(' ') +
            ' ' +
            (m.f || []).flat().join(' ')
          ).toLowerCase();
          return W.every((w) => t.includes(w));
        })
      : [];
  const C =
    q.length > 1
      ? o.clusters.filter(
          (c) =>
            c[0] === hex ||
            c[1].toLowerCase().includes(q) ||
            c[4].some((a) => a[1].toLowerCase().includes(q)),
        )
      : [];
  const fd = {
    values: {},
    endpoints: [],
    id: '',
    model: '',
  };
  const P = (m) => {
    const c = m.c == null ? [] : o.configs[m.c];
    return c.length
      ? `<div class="zst">${c
          .map(
            (s) =>
              `<div><span class="mut sm">${STEP_TYPES[s[0]][0]}</span><span>${stepDetails(
                {
                  s,
                  ep: s[1],
                },
                fd,
              )} <span class="sm mut">${s[1] ? 'endpoint ' + s[1] : 'ogni endpoint che lo ha'}</span></span></div>`,
          )
          .join('')}</div>`
      : '<p class="mut">Nessuna configurazione.</p>';
  };
  return `<div class="row sp"><h1>Catalogo Zigbee2MQTT</h1><span class="sm mut">Versione ${escapeHtml(z2mVersion(o))}</span></div><input type="search" placeholder="Modello, produttore, cluster, attributo o ID (es. 0xFC01)" aria-label="Cerca nel catalogo" data-in="zq" value="${escapeHtml(app.catalogSearch || '')}">
  ${q.length < 2 ? `<p class="mut">Cerca tra ${formatNumber(o.models.length)} modelli e ${formatNumber(o.clusters.length)} cluster.</p>` : !M.length && !C.length ? emptyMessage('Nessun risultato', 'Prova con una sola parola, o con l’ID del cluster in esadecimale.') : ''}
  ${
    C.length
      ? `<section class="panel"><h2>Cluster (${C.length})</h2>${C.slice(0, N)
          .map(
            (c) =>
              `<details data-k="c${o.clusters.indexOf(c)}"><summary>${escapeHtml(c[1])} <span class="mut mono">0x${hex4(c[0])}</span> <span class="sm mut">${['standard', 'estensione', 'produttore'][c[2]]}${c[3] ? ', ' + escapeHtml(o.produttori[c[3]] || '0x' + hex4(c[3])) : ''}, ${c[4].length} attributi</span></summary><div class="tw" style="margin-top:10px"><table><tbody>${c[4].map((a) => `<tr><td class="mono">${hex4(a[0])}</td><td>${escapeHtml(a[1])}</td><td>${escapeHtml(typeName(a[2]))}</td><td class="sm mut">${[a[3] & 1 && 'legge', a[3] & 2 && 'scrive', a[3] & 4 && 'invia'].filter(Boolean).join(', ')}</td></tr>`).join('') || '<tr><td class="mut">Nessun attributo</td></tr>'}</tbody></table></div></details>`,
          )
          .join('')}${C.length > N ? `<p class="sm mut">Mostrati i primi ${N}.</p>` : ''}</section>`
      : ''
  }
  ${
    M.length
      ? `<section class="panel"><h2>Modelli (${formatNumber(M.length)})</h2>${M.slice(0, N)
          .map(
            (m) =>
              `<details data-k="m${o.models.indexOf(m)}"><summary>${escapeHtml(m.v)} ${escapeHtml(m.m)} <span class="sm mut">${escapeHtml(m.d)}</span></summary><div style="margin-top:10px">${P(m)}</div></details>`,
          )
          .join(
            '',
          )}${M.length > N ? `<p class="sm mut">Mostrati i primi ${N}: aggiungi una parola per restringere.</p>` : ''}</section>`
      : ''
  }`;
}
