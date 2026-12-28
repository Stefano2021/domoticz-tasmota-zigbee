/*
 * Pezzi di HTML riutilizzati nelle schermate.
 */

/** Qualità del segnale. */
const signalBadge = (v) => {
  if (v == null) {
    return '<span class="mut">n.d.</span>';
  }
  const n = v >= 150 ? 4 : v >= 100 ? 3 : v >= 50 ? 2 : v > 0 ? 1 : 0;
  return `<span class="nw num ${v < 50 ? 'bad' : ''}" title="Qualità segnale ${v} su 254"><span class="lqi">${[4, 7, 10, 14].map((h, i) => `<i class="${i < n ? 'x' : ''}" style="height:${h}px"></i>`).join('')}</span>${v}</span>`;
};

/** Batteria. */
const batteryBadge = (device) =>
  device.battery != null
    ? `<span class="nw num ${device.battery <= 15 ? 'bad' : ''}" title="Batteria">${formatNumber(device.battery, 0)} %</span>`
    : device.mains || /^(light|plug|switch|shutter)$/.test(deviceKind(device))
      ? '<span class="mut">Rete</span>'
      : '<span class="mut">n.d.</span>';

/** Ultimo contatto. */
const lastSeenBadge = (device) =>
  device.reachable === false
    ? `<span class="bad nw">Non raggiungibile</span><br><span class="sm mut nw">${timeAgo(device.lastSeen)}</span>`
    : `<span class="nw">${timeAgo(device.lastSeen)}</span>`;

/** Icona del dispositivo. */
const deviceIcon = (device) => {
  const can = capabilities(device);
  return `<span class="di ${can.endpoints.some((e) => isOn(device, e)) ? 'on' : ''}" title="${DEVICE_KINDS[deviceKind(device)]}">${icon(deviceKind(device))}</span>`;
};

/** Opzioni di un menu. */
const optionsHtml = (o, s) =>
  Object.entries(o)
    .map(
      ([k, v]) =>
        `<option value="${escapeHtml(k)}" ${String(s) === k ? 'selected' : ''}>${escapeHtml(v)}</option>`,
    )
    .join('');

/** Interruttore di accensione. */
const powerSwitch = (device, ep, lab) =>
  `<input type="checkbox" class="sw ${pendingChanges.has(device.id + '|Power') ? 'w' : ''}" role="switch" data-live="1" data-ch="power" data-d="${device.id}" data-ep="${ep || ''}" ${isOn(device, ep) ? 'checked' : ''} aria-label="${escapeHtml(lab)}">`;

/** Nome di un'uscita. */
const endpointName = (device, e) => device.names?.[e] || 'Uscita ' + (device.endpoints.indexOf(e) + 1 || e);

/** Comandi del dispositivo. */
function controlsHtml(device, full) {
  const can = capabilities(device);
  const values = device.values;
  const rows = [];
  const addRow = (a, b, v) =>
    rows.push(`<div class="ctl"><span>${a}</span>${b}<span class="v num">${v ?? ''}</span></div>`);
  const dataAttributes = `data-d="${device.id}" data-live="1"`;
  if (can.endpoints.length && (full || can.endpoints.length > 1)) {
    can.endpoints.forEach((e) =>
      addRow(
        e ? escapeHtml(endpointName(device, e)) : 'Accensione',
        `<span class="mut">${isOn(device, e) ? 'Acceso' : (e ? (device.ep[e] ?? values.Power) : values.Power) == null ? 'Stato non ancora letto' : 'Spento'}</span>`,
        powerSwitch(device, e, deviceLabel(device) + ' ' + (e ? endpointName(device, e) : '')),
      ),
    );
  }
  if (can.dim) {
    addRow(
      'Intensità',
      `<input type="range" min="1" max="254" value="${values.Dimmer ?? 127}" ${dataAttributes} data-ch="dim" data-in="pct" aria-label="Intensità ${escapeHtml(deviceLabel(device))}">`,
      values.Dimmer != null ? formatAttribute('Dimmer', values.Dimmer) : '',
    );
  }
  if (can.ct) {
    addRow(
      'Bianco',
      `<input class="ct" type="range" min="153" max="500" value="${values.CT || 350}" ${dataAttributes} data-ch="ct" data-in="k" aria-label="Temperatura colore ${escapeHtml(deviceLabel(device))}">`,
      values.CT ? formatAttribute('CT', values.CT) : '',
    );
  }
  if (can.color) {
    addRow(
      'Colore',
      '<span></span>',
      `<input type="color" value="${stateToRgb(values)}" ${dataAttributes} data-ch="color" aria-label="Colore ${escapeHtml(deviceLabel(device))}">`,
    );
  }
  if (can.shutter) {
    const position = values.CurrentPositionLiftPercentage;
    rows.push(
      `<div class="row"><button class="btn" data-a="sh" data-v="ShutterOpen" data-d="${device.id}">Apri</button><button class="btn" data-a="sh" data-v="ShutterStop" data-d="${device.id}">Ferma</button><button class="btn" data-a="sh" data-v="ShutterClose" data-d="${device.id}">Chiudi</button></div>`,
    );
    addRow(
      'Chiusura',
      `<input type="range" min="0" max="100" value="${position ?? 0}" ${dataAttributes} data-ch="lift" data-in="p" aria-label="Chiusura ${escapeHtml(deviceLabel(device))}">`,
      position != null ? position + ' %' : '',
    );
  }
  if (can.heat) {
    const cooling = isCooling(device);
    const target = cooling ? values.OccupiedCoolingSetpoint : values.TempTarget;
    addRow(
      cooling ? 'Impostata (freddo)' : 'Impostata',
      `<input type="range" min="5" max="30" step="0.5" value="${target ?? 20}" ${dataAttributes} data-ch="heat" data-in="c" aria-label="Temperatura impostata ${escapeHtml(deviceLabel(device))}">`,
      target != null ? formatNumber(target, 1) + ' °C' : '',
    );
    for (const k in THERMOSTAT_MODES) {
      if (k in values) {
        addRow(
          THERMOSTAT_MODES[k][0],
          `<select ${dataAttributes} data-ch="mode" data-m="${k}" aria-label="${THERMOSTAT_MODES[k][0]} ${escapeHtml(deviceLabel(device))}">${thermostatModes(device, k)[values[k]] == null ? `<option selected value="">Valore ${escapeHtml(values[k])}</option>` : ''}${optionsHtml(thermostatModes(device, k), values[k])}</select>`,
        );
      }
    }
  }
  return rows.join('');
}

/** Valori già mostrati come comandi. */
const HIDDEN_VALUES =
  /^(Power|Dimmer|CT|X|Y|Hue|Sat|RGB|ColorMode|ZoneStatus|ZoneType|CurrentPositionLiftPercentage|OccupiedHeatingSetpoint|TempTarget|OccupiedCoolingSetpoint|SystemMode|TuyaPreset|TuyaForceMode)$/;

/** Valori misurati. */
function valuesHtml(device, all) {
  const rows = [];
  if (device.action) {
    rows.push(
      `<div><span class="mut">Ultimo comando</span><b>${escapeHtml(device.action.x)} <span class="mut sm">${timeAgo(device.action.at)}</span></b></div>`,
    );
  }
  for (const name in device.values) {
    if (!HIDDEN_VALUES.test(name) && (ATTRIBUTES[name] || (all && !/^[0-9A-F]{4}[_/]/i.test(name)))) {
      rows.push(
        `<div><span class="mut">${escapeHtml(ATTRIBUTES[name]?.[0] || name)}</span><b class="num ${ALARM_ATTRIBUTES.test(name) && device.values[name] ? 'bad' : ''}">${formatAttribute(name, device.values[name])}</b></div>`,
      );
    }
  }
  return rows.length ? `<div class="vals">${rows.join('')}</div>` : '';
}

/** Messaggio per una schermata vuota. */
const emptyMessage = (t, p, b = '') => `<div class="empty"><h2>${t}</h2><p>${p}</p>${b}</div>`;

/** Secondi rimasti per l'abbinamento. */
const joinSecondsLeft = () => Math.max(0, Math.ceil((app.join.until - Date.now()) / 1000));

/**
 * Pulsanti in fondo a una finestra.
 * Finestre
 */
const dialogFooter = (b) =>
  `<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-a="close">Annulla</button>${b}</div>`;

/** Menu per scegliere la lingua, con i nomi o, se compatto, con le sigle. */
const languageSelect = (isCompact) =>
  `<select class="language" data-live="1" data-ch="language" aria-label="Lingua" title="Lingua">${Object.entries(
    LANGUAGES,
  )
    .map(
      ([code, [name]]) =>
        `<option value="${code}" ${code === language ? 'selected' : ''}>${isCompact ? code.toUpperCase() : name}</option>`,
    )
    .join('')}</select>`;
