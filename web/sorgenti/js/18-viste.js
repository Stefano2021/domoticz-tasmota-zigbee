/*
 * Schermate. Ogni voce di pages è una pagina (#/nome), ogni voce di deviceTabs una scheda del dispositivo,
 * ogni voce di dialogs una finestra.
 */

/** Pagine. */
const pages = {
  dispositivi() {
    const all = deviceList();
    const q = app.search.toLowerCase();
    const ks = {};
    all.forEach((device) => (ks[deviceKind(device)] = (ks[deviceKind(device)] || 0) + 1));
    const f = {
      name: (device) => deviceLabel(device).toLowerCase(),
      model: (device) => (device.manufacturer + device.model).toLowerCase(),
      signal: (device) => device.signal ?? -1,
      lastSeen: (device) => device.lastSeen,
      battery: (device) => device.battery ?? 999,
    }[app.sort[0]];
    const r = all
      .filter(
        (device) =>
          (!app.kind || (app.kind === '!' ? device.reachable === false : deviceKind(device) === app.kind)) &&
          (!q ||
            [device.name, device.id, device.ieee, device.model, device.manufacturer]
              .join(' ')
              .toLowerCase()
              .includes(q)),
      )
      .sort((a, b) => {
        const x = f(a);
        const y = f(b);
        return (x > y ? 1 : x < y ? -1 : 0) * app.sort[1];
      });
    const th = (k, t) =>
      `<th aria-sort="${app.sort[0] === k ? (app.sort[1] > 0 ? 'ascending' : 'descending') : 'none'}"><button data-a="sort" data-v="${k}">${t}${app.sort[0] === k ? (app.sort[1] > 0 ? ' ↑' : ' ↓') : ''}</button></th>`;
    const off = all.filter((device) => device.reachable === false).length;
    return `<div class="row sp"><h1>Dispositivi <span class="mut num">${all.length}</span></h1><button class="btn" data-a="reload">${icon('refresh')} Aggiorna elenco</button></div>
  <div class="row"><div class="grow" style="min-width:200px"><input type="search" placeholder="Cerca nome, indirizzo o modello" aria-label="Cerca" data-in="q" value="${escapeHtml(app.search)}"></div><div style="width:210px"><select data-ch="kind" data-live="1" aria-label="Filtra per tipo"><option value="">Tutti i tipi</option>${off ? `<option value="!" ${app.kind === '!' ? 'selected' : ''}>Non raggiungibili (${off})</option>` : ''}${Object.entries(
    ks,
  )
    .map(
      ([k, n]) =>
        `<option value="${k}" ${app.kind === k ? 'selected' : ''}>${DEVICE_KINDS[k]} (${n})</option>`,
    )
    .join('')}</select></div></div>
  ${r.length ? `<div class="tw tdev"><table><thead><tr>${th('name', 'Nome')}<th>Indirizzo IEEE</th>${th('model', 'Produttore e modello')}${th('lqi', 'Segnale')}${th('batt', 'Alimentazione')}${th('seen', 'Ultimo contatto')}<th><span hidden>Azioni</span></th></tr></thead><tbody>${r.map((device) => `<tr class="l" data-k="${device.id}"><td><a class="dn" href="#/d/${device.id}">${deviceIcon(device)}<span><b>${escapeHtml(deviceLabel(device))}</b><br><span class="mono mut">${device.id}</span></span></a></td><td class="mono h">${escapeHtml(device.ieee) || '<span class="mut">n.d.</span>'}</td><td>${escapeHtml(device.model) || '<span class="mut">Modello non letto</span>'}<br><span class="sm mut">${escapeHtml(device.manufacturer)}</span></td><td>${signalBadge(device.signal)}</td><td>${batteryBadge(device)}</td><td>${lastSeenBadge(device)}</td><td class="a"><div class="row nw" style="flex-wrap:nowrap;gap:6px"><button class="btn ic" data-a="rename" data-d="${device.id}" title="Rinomina" aria-label="Rinomina ${escapeHtml(deviceLabel(device))}">${icon('edit')}</button><button class="btn ic d" data-a="remove" data-d="${device.id}" title="Rimuovi" aria-label="Rimuovi ${escapeHtml(deviceLabel(device))}">${icon('trash')}</button></div></td></tr>`).join('')}</tbody></table></div>` : all.length ? emptyMessage('Nessun risultato', 'Nessun dispositivo corrisponde ai filtri.', '<button class="btn" data-a="clear">Azzera filtri</button>') : emptyMessage('Nessun dispositivo', 'Il bridge non ha ancora dispositivi abbinati.', '<button class="btn p" data-a="join">Abbina un dispositivo</button>')}`;
  },
  dashboard() {
    const devices = deviceList().sort((a, b) => deviceLabel(a).localeCompare(deviceLabel(b)));
    return `<h1>Dashboard</h1>${
      devices.length
        ? `<div class="cards">${devices
            .map((device) => {
              const can = capabilities(device);
              return `<article class="card ${device.reachable === false ? 'off' : ''}" data-k="${device.id}"><div class="row" style="flex-wrap:nowrap"><a class="dn grow" href="#/d/${device.id}">${deviceIcon(device)}<b>${escapeHtml(deviceLabel(device))}</b></a>${can.endpoints.length === 1 ? powerSwitch(device, can.endpoints[0], 'Accendi o spegni ' + deviceLabel(device)) : ''}</div>${controlsHtml(device)}${valuesHtml(device)}<div class="row sp sm mut">${signalBadge(device.signal)}<span>${device.battery != null ? 'Batteria ' + formatNumber(device.battery, 0) + ' %' : ''}</span><span class="${device.reachable === false ? 'bad' : ''}">${device.reachable === false ? 'Non raggiungibile' : timeAgo(device.lastSeen)}</span></div></article>`;
            })
            .join('')}</div>`
        : emptyMessage('Nessun dispositivo', 'Abbina un dispositivo per vederlo qui.')
    }`;
  },
  d(id, tab = 'stato') {
    const device = app.devices.get(id);
    if (!device) {
      return emptyMessage(
        'Dispositivo non trovato',
        `${escapeHtml(id)} non è nell'elenco del bridge.`,
        '<a class="btn" href="#/dispositivi">Torna ai dispositivi</a>',
      );
    }
    const T = {
      stato: 'Controlli',
      ...(deviceKind(device) === 'thermostat'
        ? {
            crono: 'Cronotermostato',
          }
        : {}),
      info: 'Informazioni',
      bind: 'Binding',
      reporting: 'Reporting',
      z2m: 'Zigbee2MQTT',
      gruppi: 'Gruppi',
      dati: 'Dati grezzi',
      console: 'Comandi',
    };
    return `<div class="row sp"><div class="row grow" style="flex-wrap:nowrap">${deviceIcon(device)}<div class="grow"><h1>${escapeHtml(deviceLabel(device))}</h1><p class="mut">${escapeHtml([device.manufacturer, device.model].filter(Boolean).join(' · ') || 'Modello non letto')}</p></div></div><div class="row"><button class="btn" data-a="refresh" data-d="${id}">${icon('refresh')} Leggi stato</button>${tab === 'z2mconf' ? '' : `<a class="btn" href="#/d/${id}/z2mconf">Configura come Zigbee2MQTT</a>`}<button class="btn" data-a="rename" data-d="${id}">${icon('edit')} Rinomina</button><button class="btn d" data-a="remove" data-d="${id}">${icon('trash')} Rimuovi</button></div></div>
  <div class="tabs">${Object.entries(T)
    .map(
      ([k, v]) =>
        `<a href="#/d/${id}/${k}" ${k === tab || (k === 'z2m' && tab === 'z2mconf') ? 'aria-current="page"' : ''}>${v}</a>`,
    )
    .join(
      '',
    )}</div><div data-k="${id + tab}" style="display:grid;gap:16px">${(deviceTabs[tab] || deviceTabs.stato)(device)}</div>`;
  },
  crono() {
    const devices = deviceList()
      .filter((device) => deviceKind(device) === 'thermostat')
      .sort((a, b) => deviceLabel(a).localeCompare(deviceLabel(b)));
    if (devices.length && !app.bridgeSettings) {
      readBridge();
    }
    return `<h1>Cronotermostato</h1>${
      devices.length
        ? `<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))">${devices
            .map((device) => {
              const o = app.schedules[deviceKey(device)];
              return `<article class="card" data-k="${device.id}"><a class="dn" href="#/d/${device.id}/crono">${deviceIcon(device)}<b>${escapeHtml(deviceLabel(device))}</b></a><div class="vals"><div><span class="mut">Temperatura</span><b class="num">${device.values.LocalTemperature != null ? formatNumber(device.values.LocalTemperature, 1) + ' °C' : 'n.d.'}</b></div><div><span class="mut">Impostata</span><b class="num">${device.values.TempTarget != null ? formatNumber(device.values.TempTarget, 1) + ' °C' : 'n.d.'}</b></div></div><p>${escapeHtml(planText(o))}</p>${o ? executionLine(device, o) : ''}<a class="btn" href="#/d/${device.id}/crono">${o ? 'Modifica programma' : 'Crea programma'}</a></article>`;
            })
            .join('')}</div>`
        : emptyMessage(
            'Nessun termostato',
            'Se un termostato non è riconosciuto, impostane il tipo nella sua scheda Informazioni.',
            '<a class="btn" href="#/dispositivi">Vai ai dispositivi</a>',
          )
    }`;
  },
  gruppi() {
    const items = Object.keys(app.meta.groups).sort((a, b) => a - b);
    return `<div class="row sp"><h1>Gruppi</h1><div class="row"><button class="btn" data-a="scang">Leggi i gruppi dai dispositivi</button><button class="btn p" data-a="newg">Nuovo gruppo</button></div></div>
  ${
    items.length
      ? `<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr))">${items
          .map((g) => {
            const devices = deviceList().filter((d) => groupsOfDevice(d).includes(+g));
            const c = devices.map(capabilities);
            const o = deviceList()
              .filter((device) => !devices.includes(device) && device.battery == null)
              .sort((a, b) => deviceLabel(a).localeCompare(deviceLabel(b)));
            return `<article class="card" data-k="g${g}"><div class="row sp" style="flex-wrap:nowrap"><h2>${escapeHtml(app.meta.groups[g].name || 'Gruppo ' + g)} <span class="mut sm">ID ${g}</span></h2><div class="row" style="flex-wrap:nowrap;gap:6px"><button class="btn ic" data-a="reng" data-g="${g}" aria-label="Rinomina gruppo">${icon('edit')}</button><button class="btn ic d" data-a="delg" data-g="${g}" aria-label="Elimina gruppo">${icon('trash')}</button></div></div>
   <div class="row"><button class="btn" data-a="gp" data-g="${g}" data-v="1" ${devices.length ? '' : 'disabled'}>Accendi</button><button class="btn" data-a="gp" data-g="${g}" data-v="0" ${devices.length ? '' : 'disabled'}>Spegni</button></div>
   ${c.some((x) => x.dim) ? `<div class="ctl"><span>Intensità</span><input type="range" min="1" max="254" value="127" data-ch="gdim" data-in="pct" data-g="${g}" aria-label="Intensità gruppo"><span class="v num"></span></div>` : ''}${c.some((x) => x.ct) ? `<div class="ctl"><span>Bianco</span><input class="ct" type="range" min="153" max="500" value="350" data-ch="gct" data-in="k" data-g="${g}" aria-label="Temperatura colore gruppo"><span class="v num"></span></div>` : ''}
   <div class="vals">${devices.map((device) => `<div style="align-items:center"><a href="#/d/${device.id}">${escapeHtml(deviceLabel(device))}</a><button class="btn ic" data-a="gdel" data-g="${g}" data-d="${device.id}" aria-label="Togli ${escapeHtml(deviceLabel(device))} dal gruppo" title="Togli dal gruppo">${icon('x')}</button></div>`).join('') || '<p class="mut">Nessun membro.</p>'}</div>
   ${o.length ? `<select data-ch="gadd" data-g="${g}" aria-label="Aggiungi al gruppo"><option value="">Aggiungi un dispositivo…</option>${o.map((device) => `<option value="${device.id}">${escapeHtml(deviceLabel(device))}</option>`).join('')}</select>` : ''}</article>`;
          })
          .join('')}</div>`
      : emptyMessage(
          'Nessun gruppo',
          'I gruppi sono salvati nei dispositivi stessi. Leggili, oppure creane uno nuovo.',
        )
  }`;
  },
  scene: scenesPage,
  comandi: commandsPage,
  mappa() {
    app.mapView ??= innerWidth < 760 ? 'l' : '';
    let M = app.map;
    if (!M.at) {
      const c = storage.get('map.' + app.connection.topic);
      if (c?.nodes && c.edges) {
        M = Object.assign(app.map, c);
      }
    }
    const W = M.at ? buildNetwork() : null;
    const ids = W ? Object.keys(W.N).filter((i) => i !== '0x0000') : [];
    const weak = ids.filter((i) => W.next[i] && W.qual[i] < 50).sort((x, y) => W.qual[x] - W.qual[y]);
    const en = ids.filter((i) => isEndDevice(i, W.N[i])).length;
    return `<div class="row sp"><h1>Mappa della rete</h1><div class="row">${M.at && !M.run ? `<span class="sm mut">Scansione: ${timeAgo(M.at)}</span>` : ''}<button class="btn p" data-a="scanmap" ${M.run ? 'disabled' : ''}>${M.run ? 'Scansione in corso…' : M.at ? 'Ripeti scansione' : 'Avvia scansione'}</button></div></div>
  ${M.run ? `<div><div class="bar"><i style="width:${Math.min(100, ((Date.now() - M.run) / M.total) * 100)}%"></i></div><p class="sm mut" style="margin-top:6px">Il bridge interroga un nodo ogni 2 secondi. Risposte ricevute: ${M.done}. La mappa si completa man mano.</p></div>` : ''}
  ${
    W
      ? `<div class="row sp"><p>${ids.length - en} router, ${en} dispositivi finali${weak.length ? `, <b class="bad">${weak.length} con segnale debole</b>` : ''}</p><div class="row"><div class="row" role="group" aria-label="Vista" style="gap:4px"><button class="btn ${app.mapView !== 'l' ? 'on' : ''}" aria-pressed="${app.mapView !== 'l'}" data-a="mview" data-v="">Mappa</button><button class="btn ${app.mapView === 'l' ? 'on' : ''}" aria-pressed="${app.mapView === 'l'}" data-a="mview" data-v="l">Elenco</button></div>${app.mapView !== 'l' ? `<label class="c sm"><input type="checkbox" data-live="1" data-ch="mall" ${app.mapShowAll ? 'checked' : ''}> Mostra tutti i collegamenti</label>` : ''}</div></div>
  <div class="mgrid"><div style="min-width:0;display:grid;gap:10px;align-content:start">${app.mapView === 'l' ? mapTree(W) : mapSvg(W)}<div class="row sm mut" style="gap:6px 16px"><span><i class="lk ok"></i>Buono, da 100</span><span><i class="lk warn"></i>Medio, 50–99</span><span><i class="lk bad"></i>Debole, sotto 50</span>${app.mapView !== 'l' ? '<span><i class="nd r"></i>Router</span><span><i class="nd"></i>Dispositivo finale</span>' : ''}</div><p class="sm mut">Per i router è mostrato il percorso migliore stimato dalla qualità dei collegamenti: Zigbee può sceglierne un altro. Il segnale è il peggiore delle due direzioni.</p></div>${mapDetails(W)}</div>
  ${weak.length ? `<section class="panel"><h2>Segnale debole</h2><div class="mlist h">${weak.map((i) => nodeChip(i, W.qual[i])).join('')}</div></section>` : ''}
  ${W.loose.length && !M.run ? `<section class="panel"><h2>Senza collegamento noto (${W.loose.length})</h2><p class="sm mut">Nessun router li ha elencati. È normale per i dispositivi a batteria che dormono; per gli altri può voler dire che sono spenti.</p><div class="mlist h">${W.loose.map((i) => nodeChip(i)).join('')}</div></section>` : ''}`
      : emptyMessage(
          'Mappa non ancora letta',
          'La scansione chiede a ogni router quali nodi vede e con che segnale.',
        )
  }`;
  },
  catalogo: catalogPage,
  log() {
    const q = app.logSearch.toLowerCase();
    const L = app.log.filter((l) => !q || (l.t + ' ' + l.p).toLowerCase().includes(q)).slice(0, 200);
    return `<h1>Log e console</h1><form class="panel" data-f="console"><h2>Invia un comando Tasmota</h2><div class="fg" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))"><label class="f">Comando<input type="text" name="c" placeholder="ZbStatus2" autocomplete="off" required></label><label class="f">Parametri<input type="text" name="p" placeholder="0x1234" autocomplete="off"></label><button class="btn p">Invia</button></div></form>
  <div class="row"><div class="grow"><input type="search" placeholder="Filtra messaggi" aria-label="Filtra messaggi" data-in="logq" value="${escapeHtml(app.logSearch)}"></div><button class="btn ${app.pause ? 'on' : ''}" data-a="pause">${app.pause ? 'Riprendi' : 'Pausa'}</button><button class="btn" data-a="clearlog">Svuota</button></div>
  ${L.length ? `<div class="log">${L.map((l) => `<div data-k="l${l.n}"><span class="mut">${l.at.toLocaleTimeString(locale())}</span><span class="${l.dir === '→' ? 'warn' : 'ok'}" title="${l.dir === '→' ? 'Inviato' : 'Ricevuto'}">${l.dir}</span><span><span class="mut">${escapeHtml(l.t)}</span> ${escapeHtml(l.p)}</span></div>`).join('')}</div>` : emptyMessage('Nessun messaggio', 'I messaggi MQTT del bridge compaiono qui.')}`;
  },
  impostazioni() {
    const b = app.bridge;
    const c = app.config;
    const row = (a, v) => `<dt>${a}</dt><dd>${v || '<span class="mut">n.d.</span>'}</dd>`;
    const SO = {
      83: ['Usa il nome come chiave JSON', 'Nei messaggi il nome sostituisce l’indirizzo breve.'],
      89: ['Un topic per ogni dispositivo', 'Pubblica su topic separati invece che su uno solo.'],
      112: ['Usa il nome nel topic', 'Vale insieme all’opzione precedente.'],
      101: ['Aggiungi l’endpoint agli attributi', 'Per esempio Power2 invece di Power.'],
      110: [
        'Disattiva il binding automatico',
        'I nuovi dispositivi non vengono configurati all’abbinamento.',
      ],
      116: ['Disattiva la rilettura automatica', 'Tasmota non rilegge lo stato dopo un comando.'],
    };
    return `<h1>Impostazioni</h1><div class="two"><section class="panel"><h2>Bridge</h2><dl>${row('Stato', app.lastWill === 'Offline' ? '<span class="bad">Offline</span>' : app.answered ? '<span class="ok">Online</span>' : '')}${row('Topic', `<span class="mono">${escapeHtml(app.connection.topic)}</span>`)}${row('Firmware', escapeHtml(b.ver))}${row('Hardware', escapeHtml(b.hw))}${row('Indirizzo IP', b.ip && /^[\d.]+$/.test(b.ip) && !simulator ? `<a href="http://${b.ip}" target="_blank" rel="noopener">${b.ip}</a>` : escapeHtml(b.ip))}${row('Attivo da', escapeHtml(b.up))}${row('Segnale Wi-Fi', b.wifi != null ? b.wifi + ' %' : '')}</dl></section>
  <section class="panel"><h2>Rete Zigbee</h2><dl>${row('Dispositivi', app.devices.size + '')}${row('IEEE coordinatore', `<span class="mono">${escapeHtml(app.coordinator?.IEEEAddr)}</span>`)}${row('Canale', c?.Channel)}${row('PAN ID', `<span class="mono">${escapeHtml(c?.PanID)}</span>`)}${row('PAN ID esteso', `<span class="mono">${escapeHtml(c?.ExtPanID)}</span>`)}${row('Potenza radio', c?.TxRadio != null ? c.TxRadio + ' dBm' : '')}${row('Chiave di rete', c ? (app.showKeys ? `<span class="mono">${escapeHtml(c.KeyH)}<br>${escapeHtml(c.KeyL)}</span>` : '<button class="btn" data-a="keys">Mostra</button>') : '')}</dl><p class="sm mut">Canale, PAN ID e chiave sono in sola lettura: cambiarli obbliga ad abbinare di nuovo tutti i dispositivi.</p></section></div>
  <section class="panel"><h2>Opzioni dei messaggi</h2>${app.setOptions[125] && app.setOptions[89] ? '<p class="note">SetOption125 è attiva: il bridge non mette il proprio nome nei topic e questa pagina non riceve gli aggiornamenti in tempo reale. Disattivala dalla console con <code>SetOption125 0</code>.</p>' : ''}${Object.entries(
    SO,
  )
    .map(
      ([n, [t, x]]) =>
        `<label class="c sp"><span class="grow">${t} <span class="mono mut">SetOption${n}</span><br><span class="sm mut">${x}</span></span><input type="checkbox" class="sw" role="switch" data-live="1" data-ch="so" data-n="${n}" ${app.setOptions[n] ? 'checked' : ''}></label>`,
    )
    .join(
      '',
    )}<p class="sm mut">Queste opzioni cambiano i messaggi anche per Home Assistant, Node-RED e le altre integrazioni.</p></section>
  <section class="panel"><h2>Lingua</h2><div>${languageSelect()}</div></section>
  <section class="panel"><h2>Copia dei dispositivi</h2><p class="mut">Salva nomi, indirizzi, modelli, endpoint e programmi del cronotermostato. Il ripristino rimette i dispositivi nell’elenco del bridge, non li abbina di nuovo alla rete.</p><div class="row"><button class="btn" data-a="backup" ${backupJob ? 'disabled' : ''}>${backupJob ? `Lettura ${Object.keys(backupJob.got).length} di ${backupJob.ids.length}…` : 'Scarica copia'}</button><label class="btn">Ripristina da file<input type="file" accept=".json,application/json" data-ch="restore" hidden></label></div></section>
  ${z2mDataPanel()}`;
  },
};

/** Schede del dispositivo. */
const deviceTabs = {
  stato(device) {
    const c = controlsHtml(device, 1);
    const v = valuesHtml(device, 1);
    return (
      (c ? `<section class="panel big" style="gap:0">${c}</section>` : '') +
        (v ? `<section class="panel"><h2>Valori</h2>${v}</section>` : '') ||
      emptyMessage(
        'Nessun valore ricevuto',
        device.battery != null
          ? 'Il dispositivo invia i dati quando si sveglia. Premi il suo tasto per forzare un invio.'
          : 'Usa “Leggi stato” oppure scegli il tipo corretto nella scheda Informazioni.',
      )
    );
  },
  info(device) {
    const r = (a, v) => `<dt>${a}</dt><dd>${v || '<span class="mut">n.d.</span>'}</dd>`;
    const L = lightChannels(device);
    return `<div class="two"><section class="panel"><h2>Dispositivo</h2><dl>${r('Produttore', escapeHtml(device.manufacturer))}${r('Modello', escapeHtml(device.model))}${r('Indirizzo IEEE', `<span class="mono">${escapeHtml(device.ieee)}</span>`)}${r('Indirizzo breve', `<span class="mono">${device.id}</span>`)}${r('Endpoint', escapeHtml(device.endpoints.join(', ')))}${r('Alimentazione', device.battery != null ? 'Batteria, ' + formatNumber(device.battery, 0) + ' %' : batteryBadge(device))}${r('Segnale', signalBadge(device.signal))}${r('Ultimo contatto', lastSeenBadge(device))}</dl><div class="row"><button class="btn" data-a="ping" data-d="${device.id}">Verifica raggiungibilità</button><button class="btn" data-a="probe" data-d="${device.id}">Rileggi endpoint e modello</button></div></section>
  <section class="panel"><h2>Comportamento</h2><label class="f">Tipo mostrato in questa pagina<select data-ch="type" data-d="${device.id}" data-live="1"><option value="">Automatico</option>${optionsHtml(DEVICE_KINDS, app.meta.types[deviceKey(device)])}</select></label>
  ${
    deviceKind(device) === 'light'
      ? `<label class="f">Canali della luce, salvati nel bridge<select data-ch="zblight" data-d="${device.id}" data-live="1"><option value="" ${L == null ? 'selected' : ''}>Non impostati</option>${optionsHtml(
          {
            '-1': 'Rimuovi impostazione',
            0: 'Solo acceso/spento',
            1: 'Dimmer',
            2: 'Dimmer e bianco caldo/freddo',
            3: 'RGB',
            4: 'RGBW',
            5: 'RGB e bianco caldo/freddo',
          },
          L,
        )}</select></label><p class="sm mut">Impostando i canali la luce diventa anche visibile ad Alexa, se l’emulazione Hue è attiva.</p>`
      : ''
  }
  ${
    deviceKind(device) === 'motion'
      ? `<form class="row" data-f="occ" data-d="${device.id}"><label class="f grow">Torna a “Nessuno” dopo<select name="s">${optionsHtml(
          {
            0: 'Lo segnala il sensore',
            15: '15 s',
            30: '30 s',
            45: '45 s',
            60: '60 s',
            75: '75 s',
            90: '90 s (predefinito)',
            105: '105 s',
            120: '120 s',
          },
          90,
        )}</select></label><button class="btn" style="align-self:end">Applica</button></form>`
      : ''
  }</section></div>`;
  },
  bind(device) {
    const b = app.bindings[device.id];
    const who = (x) => {
      if (x.ToGroup != null) {
        return 'Gruppo ' + escapeHtml(app.meta.groups[x.ToGroup]?.name || x.ToGroup);
      }
      if (x.ToDevice === app.coordinator?.IEEEAddr) {
        return 'Coordinatore';
      }
      const devices = deviceList().find((y) => y.ieee === x.ToDevice);
      return (
        (devices ? escapeHtml(deviceLabel(devices)) : `<span class="mono">${escapeHtml(x.ToDevice)}</span>`) +
        ` <span class="mut">endpoint ${x.ToEndpoint}</span>`
      );
    };
    return `<form class="panel" data-f="bind" data-d="${device.id}"><h2>Nuovo binding</h2><p class="mut">Il dispositivo invia i comandi direttamente alla destinazione, anche a bridge spento.</p><div class="fg"><label class="f">Endpoint<select name="ep">${(device.endpoints.length ? device.endpoints : [1]).map((e) => `<option>${e}</option>`).join('')}</select></label><label class="f">Funzione<select name="cl">${Object.entries(
      CLUSTER_NAMES,
    )
      .filter(([k]) => k !== '3' && k !== '4')
      .map(([k, v]) => `<option value="${k}" ${k === '6' ? 'selected' : ''}>${v}</option>`)
      .join(
        '',
      )}</select></label><label class="f">Destinazione<select name="to"><option value="c">Coordinatore</option>${
      Object.keys(app.meta.groups).length
        ? `<optgroup label="Gruppi">${Object.entries(app.meta.groups)
            .map(([g, x]) => `<option value="g${g}">${escapeHtml(x.name || 'Gruppo ' + g)}</option>`)
            .join('')}</optgroup>`
        : ''
    }<optgroup label="Dispositivi">${deviceList()
      .filter((x) => x !== device && x.battery == null)
      .map((x) => `<option value="${x.id}">${escapeHtml(deviceLabel(x))}</option>`)
      .join(
        '',
      )}</optgroup></select></label><label class="f">Endpoint destinazione<input type="number" name="te" min="1" max="254" placeholder="Automatico"></label><button class="btn p">Crea binding</button></div>${device.battery != null ? '<p class="sm mut">Dispositivo a batteria: premi un suo tasto subito prima di inviare.</p>' : ''}</form>
  <section class="panel"><div class="row sp"><h2>Binding attivi</h2><button class="btn" data-a="binds" data-d="${device.id}">Leggi dal dispositivo</button></div>${!b ? '<p class="mut">Non ancora letti.</p>' : b.err ? `<p class="bad">Il dispositivo non ha fornito l’elenco: ${escapeHtml(b.err)}</p>` : b.list.length ? `<div class="tw"><table><thead><tr><th>Endpoint</th><th>Funzione</th><th>Destinazione</th><th></th></tr></thead><tbody>${b.list.map((x, i) => `<tr><td>${x.Endpoint}</td><td>${clusterLabel(x.Cluster, device)}</td><td>${who(x)}</td><td style="text-align:right"><button class="btn d" data-a="unbind" data-d="${device.id}" data-i="${i}">Rimuovi</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mut">Nessun binding.</p>'}</section>`;
  },
  reporting(device) {
    const R = app.reporting[device.id] || {};
    const f = (v) => (v === REPORT_DISABLED ? '–' : v == null ? 'n.d.' : formatDuration(v));
    const bz = app.repBusy === device.id;
    const items = Object.keys(R).sort((a, b) => R[a].ep - R[b].ep || a.localeCompare(b));
    const dv = `data-d="${device.id}"`;
    return `<section class="panel"><div class="row sp"><h2>Configurazione attuale</h2><div class="row"><button class="btn" data-a="readrep" ${dv}>Leggi dal dispositivo</button><button class="btn p" data-a="repnew" ${dv} ${bz ? 'disabled' : ''}>Aggiungi reporting</button></div></div><p class="mut">Ogni quanto il dispositivo invia un valore da solo, e di quanto deve cambiare per inviarlo prima.</p>
  ${
    items.length
      ? `<div class="tw"><table><thead><tr><th>Attributo</th>${device.endpoints.length > 1 ? '<th>Endpoint</th>' : ''}<th>Minimo</th><th>Massimo</th><th>Variazione</th><th></th></tr></thead><tbody>${items
          .map((k) => {
            const v = R[k];
            const off = isReportOff(v);
            const bad = v.Status && !off;
            const kd = `${dv} data-k2="${escapeHtml(k)}"`;
            return `<tr data-k="${escapeHtml(k)}"><td>${escapeHtml(v.name ? reportName(v.name) : rawKeyName(v.raw, device) || 'Attributo')}${v.name ? '' : `<br><span class="sm mut mono">${escapeHtml(v.raw)}</span>`}</td>${device.endpoints.length > 1 ? `<td>${v.ep || ''}</td>` : ''}${off ? '<td colspan="3" class="mut">Nessun invio automatico</td>' : bad ? `<td colspan="3" class="mut">${escapeHtml(reportError(v))}</td>` : `<td>${f(v.min)}</td><td>${f(v.max)}</td><td>${(v.name ? isDiscrete(v.name) : v.ch == null) ? '<span class="mut">a ogni cambio</span>' : escapeHtml(formatNumber(v.ch) ?? 'n.d.') + (ATTRIBUTES[v.name]?.[1] ? ' ' + ATTRIBUTES[v.name][1] : v.name === 'BatteryPercentage' ? ' %' : '')}</td>`}<td>${(v.name || rawReportAttribute(v.raw, device)) && !bad ? `<div class="row" style="justify-content:flex-end;flex-wrap:nowrap;gap:6px"><button class="btn" data-a="repedit" ${kd} ${bz ? 'disabled' : ''}>${off ? 'Attiva' : 'Modifica'}</button>${off ? '' : `<button class="btn d" data-a="repdel" ${kd} ${bz ? 'disabled' : ''}>Elimina</button>`}</div>` : ''}</td></tr>`;
          })
          .join('')}</tbody></table></div>`
      : '<p class="mut">Non ancora letta. Premi “Leggi dal dispositivo”.</p>'
  }
  ${bz ? '<p class="sm mut">Invio e verifica in corso…</p>' : device.battery != null ? '<p class="sm mut">Dispositivo a batteria: premi un suo tasto subito prima di leggere o modificare.</p>' : ''}</section>`;
  },
  gruppi(device) {
    const g = groupsOfDevice(device);
    const items = Object.keys(app.meta.groups).filter((x) => !g.includes(+x));
    return `<section class="panel"><div class="row sp"><h2>Gruppi del dispositivo</h2><button class="btn" data-a="getg" data-d="${device.id}">Leggi dal dispositivo</button></div>${g.length ? `<div class="vals">${g.map((x) => `<div style="align-items:center"><span>${escapeHtml(app.meta.groups[x]?.name || 'Gruppo ' + x)} <span class="mut sm">ID ${x}</span></span><button class="btn d" data-a="gdel" data-g="${x}" data-d="${device.id}">Togli</button></div>`).join('')}</div>` : '<p class="mut">Nessun gruppo noto.</p>'}${items.length ? `<select data-ch="gadd2" data-d="${device.id}" aria-label="Aggiungi a un gruppo"><option value="">Aggiungi a un gruppo…</option>${items.map((x) => `<option value="${x}">${escapeHtml(app.meta.groups[x].name || 'Gruppo ' + x)}</option>`).join('')}</select>` : '<p class="sm mut">Crea nuovi gruppi dalla pagina <a href="#/gruppi">Gruppi</a>.</p>'}</section>`;
  },
  z2m: (d) => z2mTab(d, 0),
  z2mconf: (d) => z2mTab(d, 1),
  dati(device) {
    const items = Object.keys(device.values)
      .map((k) => [k, rawKeyName(k, device)])
      .filter((x) => x[1]);
    return `${items.length ? `<section class="panel"><h2>Attributi riconosciuti con i dati di Zigbee2MQTT</h2><div class="vals">${items.map(([k, n]) => `<div><span>${escapeHtml(n)} <span class="mut mono sm">${escapeHtml(k)}</span></span><b>${escapeHtml(typeof device.values[k] === 'object' ? JSON.stringify(device.values[k]) : device.values[k])}</b></div>`).join('')}</div></section>` : ''}<section class="panel"><pre>${escapeHtml(
      JSON.stringify(
        {
          Device: device.id,
          Name: device.name,
          IEEEAddr: device.ieee,
          ModelId: device.model,
          Manufacturer: device.manufacturer,
          Endpoints: device.endpoints,
          Config: device.config,
          LinkQuality: device.signal,
          BatteryPercentage: device.battery ?? undefined,
          Reachable: device.reachable,
          ...device.values,
          ...(Object.keys(device.ep).length > 1
            ? {
                PowerByEndpoint: device.ep,
              }
            : {}),
        },
        null,
        2,
      ),
    )}</pre></section>`;
  },
  console(device) {
    const L = app.log
      .filter((l) => l.p.includes(device.id) || (device.name && l.p.includes('"' + device.name + '"')))
      .slice(0, 25);
    return `<form class="panel" data-f="zbsend" data-d="${device.id}"><h2>Invia al dispositivo</h2><div class="fg"><label class="f">Azione<select name="op"><option value="Send">Comando (Send)</option><option value="Read">Lettura (Read)</option><option value="Write">Scrittura (Write)</option></select></label><label class="f">Endpoint<select name="ep"><option value="">Automatico</option>${device.endpoints.map((e) => `<option>${e}</option>`).join('')}</select></label></div><label class="f">Contenuto JSON<textarea name="j" class="mono" rows="3" spellcheck="false">{"Power":"toggle"}</textarea></label><div><button class="btn p">Invia</button></div><p class="sm mut">Esempi: Send <code>{"Dimmer":128}</code>, Read <code>{"Power":true}</code>, Write <code>{"OccupiedHeatingSetpoint":21}</code>, comando grezzo <code>"0006!02"</code>.</p></form>${L.length ? `<div class="log">${L.map((l) => `<div data-k="c${l.n}"><span class="mut">${l.at.toLocaleTimeString(locale())}</span><span class="${l.dir === '→' ? 'warn' : 'ok'}">${l.dir}</span><span>${escapeHtml(l.p)}</span></div>`).join('')}</div>` : ''}`;
  },
};

/** Finestre. */
const dialogs = {
  rename(m) {
    const device = app.devices.get(m.d);
    return `<form data-f="rename" data-d="${m.d}" style="display:grid;gap:16px"><h2>Rinomina ${escapeHtml(deviceLabel(device))}</h2><label class="f">Nome<input type="text" name="n" maxlength="32" value="${escapeHtml(device?.name)}" autocomplete="off" autofocus></label><p class="sm mut">Massimo 32 caratteri. Lascia vuoto per usare l’indirizzo.${app.setOptions[83] || app.setOptions[112] ? ' Con le opzioni attuali cambieranno anche topic o chiavi JSON usati dalle altre integrazioni.' : ''}</p>${dialogFooter('<button class="btn p">Salva nome</button>')}</form>`;
  },
  rep(m) {
    const device = app.devices.get(m.d);
    const v = app.reporting[m.d]?.[m.k];
    const L = reportableAttributes(device);
    const k = v ? v.name || v.raw : L[0];
    const rw = v && !v.name ? rawReportAttribute(v.raw, device) : null;
    const D0 = REPORT_DEFAULTS[k] || [1, 3600, 1];
    const on = v && !v.Status && v.max !== REPORT_DISABLED;
    return `<form data-f="rep" data-d="${m.d}" style="display:grid;gap:16px"><h2>${v ? `${on ? 'Modifica' : 'Attiva'} reporting: ${escapeHtml(rw ? rw.n : reportName(k))}` : 'Aggiungi reporting'}</h2>
  ${v ? `<input type="hidden" name="at" value="${escapeHtml(k)}"><input type="hidden" name="ep" value="${v.ep || ''}">` : `<div class="fg"><label class="f">Attributo<select name="at">${L.map((x) => `<option value="${x}">${escapeHtml(reportName(x))}</option>`).join('')}</select></label><label class="f">Endpoint<select name="ep">${(device.endpoints.length ? device.endpoints : ['']).map((e) => `<option>${e}</option>`).join('')}</select></label></div>`}
  <div class="fg"><label class="f">Minimo (secondi)<input type="number" name="mi" min="0" max="65534" value="${on ? v.min : D0[0]}" required></label><label class="f">Massimo (secondi)<input type="number" name="ma" min="1" max="65534" value="${on ? v.max : D0[1]}" required></label><label class="f" id="repch" ${(rw ? !isAnalog(rw.t) : isDiscrete(k)) ? 'hidden' : ''}>Variazione minima<input type="number" name="ch" min="0" step="any" value="${on && v.ch != null ? v.ch : D0[2]}"></label></div>
  <p class="sm mut">Minimo: tempo da attendere tra due invii. Massimo: invia comunque entro questo tempo, anche se nulla cambia.</p>${dialogFooter('<button class="btn p">Salva</button>')}</form>`;
  },
  zawr(m) {
    const v = app.devices.get(m.d)?.values[hex4(m.c) + '/' + hex4(m.at)];
    return `<form data-f="zawr" data-d="${m.d}" data-c="${m.c}" data-at="${m.at}" data-mc="${m.mc}" data-t="${m.ty}" style="display:grid;gap:16px"><h2>Scrivi ${escapeHtml(m.n)}</h2><label class="f">Valore numerico<input type="number" name="v" step="${+m.ty === 57 ? 'any' : 1}" value="${typeof v === 'number' ? v : typeof v === 'boolean' ? +v : ''}" required autofocus></label><p class="sm mut">Tipo ${escapeHtml(typeName(+m.ty))}. Per sì/no usa 1 e 0. Il valore viene salvato nel dispositivo: usalo solo se ne conosci il significato.</p>${dialogFooter('<button class="btn p">Scrivi</button>')}</form>`;
  },
  repdel(m) {
    const v = app.reporting[m.d]?.[m.k];
    return `<h2>Eliminare il reporting di ${escapeHtml(v?.name ? reportName(v.name) : rawKeyName(v?.raw, app.devices.get(m.d)) || v?.raw)}?</h2><p>Il dispositivo smetterà di inviare questo valore da solo. La pagina, Domoticz e le altre integrazioni lo vedranno cambiare solo quando qualcuno lo legge.</p><p class="sm mut">Potrai riattivarlo in qualsiasi momento.</p>${dialogFooter(`<button class="btn d" data-a="repdel2" data-d="${m.d}" data-k2="${escapeHtml(m.k)}">Elimina reporting</button>`)}`;
  },
  ctim() {
    return `<h2>Attivare i timer del bridge?</h2><p>I Timer di Tasmota ora sono spenti, e sul bridge ce ne sono altri già impostati, non creati da questa pagina. Attivandoli ripartirebbero anche quelli.</p>${dialogFooter('<button class="btn p" data-a="ctimok">Attiva tutti i timer</button>')}`;
  },
  cdel(m) {
    const device = app.devices.get(m.d);
    return `<h2>Eliminare il programma di ${escapeHtml(deviceLabel(device))}?</h2><p>Il termostato resterà alla temperatura attuale.</p>${dialogFooter(`<button class="btn d" data-a="cdel2" data-d="${m.d}">Elimina programma</button>`)}`;
  },
  remove(m) {
    const device = app.devices.get(m.d);
    return `<form data-f="remove" data-d="${m.d}" style="display:grid;gap:16px"><h2>Rimuovere ${escapeHtml(deviceLabel(device))}?</h2><p>Per usarlo ancora dovrai abbinarlo di nuovo.</p><label class="c"><input type="checkbox" name="only"> Togli solo dall’elenco, senza chiedere al dispositivo di lasciare la rete</label>${device?.battery != null ? '<p class="note">Dispositivo a batteria: sveglialo premendo il suo tasto, altrimenti non riceve la richiesta e ricomparirà.</p>' : ''}${dialogFooter('<button class="btn d">Rimuovi</button>')}</form>`;
  },
  group(m) {
    const g = m.g;
    let n = 1;
    while (app.meta.groups[n]) {
      n++;
    }
    return `<form data-f="group" data-g="${g ?? ''}" style="display:grid;gap:16px"><h2>${g ? 'Rinomina gruppo' : 'Nuovo gruppo'}</h2><label class="f">Nome<input type="text" name="n" maxlength="40" value="${escapeHtml(g ? app.meta.groups[g].name : '')}" required autofocus></label>${g ? '' : `<label class="f">ID (1–65527)<input type="number" name="id_" min="1" max="65527" value="${n}" required></label>`}${dialogFooter(`<button class="btn p">${g ? 'Salva nome' : 'Crea gruppo'}</button>`)}</form>`;
  },
  scene: sceneDialog,
  commandConfirm: (m) =>
    `<h2>Inviare questo comando?</h2><p>${escapeHtml(m.text)}</p><code>${escapeHtml(m.line)}</code>${dialogFooter('<button class="btn d" data-a="commandConfirmed">Invia comando</button>')}`,
  sceneStore(m) {
    const scene = app.scenes[m.key];
    return `<h2>Sostituire i valori di “${escapeHtml(scene?.name)}”?</h2><p>La scena prenderà lo stato attuale di tutti i dispositivi del gruppo.</p>${dialogFooter(`<button class="btn p" data-a="sceneStore2" data-n="${m.key}">Sostituisci valori</button>`)}`;
  },
  sceneDelete(m) {
    const scene = app.scenes[m.key];
    return `<h2>Eliminare la scena “${escapeHtml(scene?.name)}”?</h2><p>Verrà tolta anche dalla memoria dei dispositivi.</p>${dialogFooter(`<button class="btn d" data-a="sceneDelete2" data-n="${m.key}">Elimina scena</button>`)}`;
  },
  delg(m) {
    const devices = deviceList().filter((d) => groupsOfDevice(d).includes(+m.g)).length;
    return `<h2>Eliminare ${escapeHtml(app.meta.groups[m.g]?.name || 'il gruppo ' + m.g)}?</h2><p>${devices ? `${devices > 1 ? `A ${devices} dispositivi` : 'A 1 dispositivo'} verrà chiesto di uscire dal gruppo.` : 'Il gruppo non ha membri noti.'}</p>${dialogFooter(`<button class="btn d" data-a="delg2" data-g="${m.g}">Elimina gruppo</button>`)}`;
  },
  join() {
    const n = joinSecondsLeft();
    const items = Object.values(app.join.items);
    return `<div class="row sp"><h2>${n ? 'In ascolto di nuovi dispositivi' : 'Abbinamento chiuso'}</h2><span class="num mut">${n ? n + ' s' : ''}</span></div><div class="bar"><i style="width:${(n / 60) * 100}%"></i></div><p class="mut">${n ? 'Metti il dispositivo in modalità abbinamento: di solito si tiene premuto il suo tasto per circa 5 secondi.' : 'La rete non accetta nuovi dispositivi.'}</p>${autoConfigSwitch()}
  ${items
    .map((j) => {
      const device = app.devices.get(j.id);
      return device
        ? `<div class="note" data-k="${j.id}" style="display:grid;gap:10px"><div class="row" style="flex-wrap:nowrap">${deviceIcon(device)}<div class="grow"><b>${escapeHtml(device.model || device.name || 'Dispositivo in arrivo')}</b><br><span class="sm mut">${escapeHtml(device.manufacturer)} <span class="mono">${j.id}</span></span></div><span class="sm ${j.model || j.step > 1 ? 'ok' : 'mut'}">${j.model || j.step > 1 ? (j.nu ? 'Abbinato' : 'Ricollegato') : 'Lettura dati…'}</span></div><form class="row" data-f="rename" data-d="${j.id}" data-stay="1" style="flex-wrap:nowrap"><input type="text" name="n" maxlength="32" placeholder="Dai un nome" aria-label="Nome" value="${escapeHtml(device.name)}" autocomplete="off"><button class="btn">Salva</button></form>${joinStatus(device, j)}</div>`
        : '';
    })
    .join('')}
  <div class="row" style="justify-content:flex-end">${n ? '<button class="btn" data-a="joinoff">Ferma abbinamento</button>' : '<button class="btn" data-a="join">Riapri per 60 s</button>'}<button class="btn p" data-a="close">Chiudi</button></div>`;
  },
};

/** Pagina di collegamento al broker. */
function loginPage() {
  const connection = app.connection;
  const h = location.protocol.startsWith('http') && location.hostname;
  if (app.status === 'choose') {
    const items = Object.values(app.foundBridges).sort((a, b) => !!b.zb - !!a.zb);
    const wait = Date.now() - app.since < 5000;
    return `<div class="panel" style="max-width:640px;margin:4vh auto;width:100%"><h1>Scegli il bridge Zigbee</h1>${items.length ? `<div class="vals">${items.map((f) => `<div style="align-items:center"><span><b style="text-align:left">${escapeHtml(f.name)}</b><br><span class="sm mut"><span class="mono">${escapeHtml(f.t)}</span> · ${escapeHtml(f.md)} · ${escapeHtml(f.ip)}</span></span>${f.zb ? `<button class="btn p" data-a="pick" data-v="${escapeHtml(f.t)}">Apri (${+f.zb.TotalDevices} dispositivi)</button>` : '<span class="sm mut">Nessuna risposta Zigbee</span>'}</div>`).join('')}</div>` : `<p class="mut">${wait ? 'Ricerca dei dispositivi Tasmota…' : 'Nessun dispositivo Tasmota annunciato sul broker. Torna indietro e scrivi il topic a mano.'}</p>`}<div><button class="btn" data-a="logout">Indietro</button></div></div>`;
  }
  const busy = app.status === 'connecting';
  return `<form class="panel" data-f="login" style="max-width:640px;margin:4vh auto;width:100%"><div><h1>Collega il bridge Zigbee</h1><p class="mut">La pagina parla con Tasmota attraverso il tuo broker MQTT.</p></div>${app.error ? `<p class="note bad" role="alert">${escapeHtml(app.error)}</p>` : ''}
  <label class="f">Indirizzo WebSocket del broker<input type="text" name="url" required placeholder="ws://192.168.1.10:9001" value="${escapeHtml(connection.url || (h ? `ws://${h}:9001` : ''))}" autocomplete="off" spellcheck="false"></label>
  <div class="fg"><label class="f">Utente<input type="text" name="user" value="${escapeHtml(connection.user)}" autocomplete="username"></label><label class="f">Password<input type="password" name="pass" value="${escapeHtml(storage.get('pass', ''))}" autocomplete="current-password"></label></div><label class="c"><input type="checkbox" name="keep" ${storage.get('pass', '') ? 'checked' : ''}> Ricorda la password in questo browser</label>
  <label class="f">Topic del bridge Tasmota<input type="text" name="topic" placeholder="Vuoto: lo cerco sul broker" value="${escapeHtml(connection.topic)}" autocomplete="off" spellcheck="false"></label>
  <details><summary>Topic personalizzati</summary><div class="fg" style="margin-top:12px"><label class="f">FullTopic<input type="text" name="ft" value="${escapeHtml(connection.ft)}"></label><label class="f">Prefissi<input type="text" name="pf" value="${escapeHtml(connection.pf)}"></label></div></details>
  <div class="row"><button class="btn p" ${busy ? 'disabled' : ''}>${busy ? 'Collegamento…' : 'Collega'}</button>${busy ? '<button type="button" class="btn" data-a="logout">Annulla</button>' : '<button type="button" class="btn" data-a="demo">Prova con dati simulati</button>'}</div>
  <details><summary>Il broker non accetta WebSocket?</summary><div style="display:grid;gap:10px;margin-top:12px"><p>I browser non possono usare la porta 1883. In Mosquitto aggiungi queste righe a <code>mosquitto.conf</code> e riavvia:</p><pre class="note">listener 9001
protocol websockets</pre><p class="sm mut">Se nel file non c’è già una riga <code>listener 1883</code>, aggiungi anche quella: definire un listener disattiva quello predefinito e gli altri dispositivi perderebbero il collegamento. Utenti e password restano quelli già configurati. Nel componente aggiuntivo Mosquitto di Home Assistant la porta WebSocket è 1884.</p></div></details></form>`;
}

/** Evita di ridisegnare più volte nello stesso istante. */
let drawRequested = 0;

/** Schermata mostrata. */
let currentView = '';

/** Chiede di ridisegnare la pagina: va chiamata dopo ogni cambio di stato. */
function draw() {
  if (!drawRequested) {
    drawRequested = requestAnimationFrame(() => {
      drawRequested = 0;
      render();
    });
  }
}

/** Disegna la pagina a partire dallo stato. */
function render() {
  const [, p = 'dispositivi', a, b] = location.hash.split('/').map(decodeURIComponent);
  const on =
    app.status === 'on' || app.status === 'demo' || (app.status === 'connecting' && app.devices.size > 0);
  const n = joinSecondsLeft();
  const route = on ? (pages[p] ? p : 'dispositivi') : 'login';
  const N = {
    dispositivi: 'Dispositivi',
    dashboard: 'Dashboard',
    ...(deviceList().some((device) => deviceKind(device) === 'thermostat')
      ? {
          crono: 'Cronotermostato',
        }
      : {}),
    gruppi: 'Gruppi',
    scene: 'Scene',
    mappa: 'Mappa',
    comandi: 'Comandi',
    log: 'Log',
    impostazioni: 'Impostazioni',
  };
  updateHtml(
    $('#top'),
    `<div><a class="brand" href="#/dispositivi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500l9.100 5.250v10.500L12 22.500l-9.100-5.250V6.750z" fill="var(--acc)"/><path d="M8 8h8l-8 8h8" fill="none" stroke="var(--onacc)" stroke-width="2.200" stroke-linejoin="round" stroke-linecap="round"/></svg>Tasmota Zigbee</a>${
      on
        ? `<nav aria-label="Principale">${Object.entries(N)
            .map(
              ([k, v]) =>
                `<a href="#/${k}" ${k === route || (k === 'dispositivi' && route === 'd') || (k === 'impostazioni' && route === 'catalogo') ? 'aria-current="page"' : ''}>${v}</a>`,
            )
            .join('')}</nav>`
        : '<span class="grow"></span>'
    }<div class="tools">${on ? `<button class="btn p" data-a="join">${n ? `<span class="num"><span class="lbl">Abbinamento </span>${n} s</span>` : '<span>Abbina<span class="lbl"> dispositivo</span></span>'}</button><button class="btn" data-a="logout" aria-label="${simulator ? 'Esci dalla demo' : 'Scollega'}" title="${simulator ? 'Esci dalla demo' : 'Scollega da ' + escapeHtml(app.connection.url)}"><span class="dot ${app.status === 'connecting' ? 'y' : app.lastWill === 'Offline' ? 'r' : 'g'}"></span><span class="lbl">${simulator ? 'Esci dalla demo' : 'Scollega'}</span></button>` : ''}${languageSelect(true)}<button class="btn ic" data-a="theme" aria-label="Cambia tema chiaro o scuro" title="Tema">${icon('theme')}</button></div></div>`,
  );
  let w = '';
  if (on) {
    if (app.status === 'connecting') {
      w = app.error;
    } else if (app.lastWill === 'Offline') {
      w = 'Il bridge Tasmota risulta offline: i comandi non arriveranno finché non si ricollega.';
    } else if (!app.answered && Date.now() - app.since > 6000) {
      w =
        app.error ||
        `Broker collegato, ma nessuna risposta dal topic “${app.connection.topic}”. Controlla che il nome del topic sia giusto e che il bridge sia acceso.`;
    }
  }
  updateHtml(
    $('#main'),
    (w ? `<p class="note warn" role="status">${escapeHtml(w)}</p>` : '') +
      `<div data-k="v${route + (route === 'd' ? a : '')}" style="display:grid;gap:18px;min-width:0">${on ? (!app.answered && !app.devices.size && !w ? emptyMessage('Lettura dei dispositivi…', 'Attendo la risposta del bridge.') : pages[route](a, b)) : loginPage()}</div>`,
  );
  const v = route + a + b;
  if (v !== currentView) {
    currentView = v;
    scrollTo(0, 0);
  }
  const dl = $('#dlg');
  if (app.modal && dialogs[app.modal.t]) {
    const key = app.modal.t + (app.modal.d || '') + (app.modal.g || '') + (app.modal.k || '');
    updateHtml(dl, `<div data-k="${key}">${dialogs[app.modal.t](app.modal)}</div>`);
    if (!dl.open) {
      dl.showModal();
      dl.querySelector('[autofocus]')?.focus();
    }
  } else if (dl.open) {
    dl.close();
  }
}
