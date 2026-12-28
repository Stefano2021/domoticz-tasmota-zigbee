/*
 * Lettura e scrittura delle funzioni ("exposes") previste da Zigbee2MQTT per ogni modello.
 */

/** Nomi italiani delle funzioni. */
const FEATURE_NAMES = {
  state: 'Stato',
  brightness: 'Intensità',
  color_temp: 'Temperatura colore',
  color_temp_startup: 'Temperatura colore all’accensione',
  position: 'Posizione',
  tilt: 'Inclinazione',
  identify: 'Identifica',
  led_in_dark: 'LED acceso al buio',
  led_if_on: 'LED acceso quando è attivo',
  device_mode: 'Modo del dispositivo',
  power_on_behavior: 'Stato al ritorno della corrente',
  power: 'Potenza',
  power_apparent: 'Potenza apparente',
  power_reactive: 'Potenza reattiva',
  power_factor: 'Fattore di potenza',
  voltage: 'Tensione',
  current: 'Corrente',
  energy: 'Energia',
  ac_frequency: 'Frequenza',
  battery: 'Batteria',
  battery_low: 'Batteria scarica',
  temperature: 'Temperatura',
  humidity: 'Umidità',
  pressure: 'Pressione',
  illuminance: 'Luminosità',
  occupancy: 'Movimento',
  presence: 'Presenza',
  contact: 'Contatto',
  water_leak: 'Perdita d’acqua',
  smoke: 'Fumo',
  gas: 'Gas',
  carbon_monoxide: 'Monossido di carbonio',
  co2: 'CO₂',
  tamper: 'Manomissione',
  vibration: 'Vibrazione',
  local_temperature: 'Temperatura misurata',
  occupied_heating_setpoint: 'Temperatura impostata (caldo)',
  unoccupied_heating_setpoint: 'Temperatura in assenza (caldo)',
  occupied_cooling_setpoint: 'Temperatura impostata (freddo)',
  unoccupied_cooling_setpoint: 'Temperatura in assenza (freddo)',
  current_heating_setpoint: 'Temperatura impostata',
  local_temperature_calibration: 'Correzione della temperatura',
  system_mode: 'Modo di funzionamento',
  running_state: 'Stato del riscaldamento',
  running_mode: 'Funzione in corso',
  pi_heating_demand: 'Richiesta di calore',
  preset: 'Programma',
  child_lock: 'Blocco tasti',
  keypad_lockout: 'Blocco tasti',
  window_detection: 'Rilevamento finestra',
  window_open: 'Finestra aperta',
  open_window: 'Finestra aperta',
  valve_detection: 'Rilevamento valvola',
  max_temperature: 'Temperatura massima',
  min_temperature: 'Temperatura minima',
  eco_temperature: 'Temperatura Eco',
  comfort_temperature: 'Temperatura Comfort',
  eco_mode: 'Modo Eco',
  boost_heating: 'Boost',
  boost_time: 'Durata del boost',
  away_mode: 'Assenza',
  calibration_mode: 'Tipo di calibrazione',
  calibration_time: 'Tempo di calibrazione',
  calibration: 'Calibrazione',
  motor_reversal: 'Inverti motore',
  backlight_mode: 'Retroilluminazione',
  indicator_mode: 'Spia',
  switch_type: 'Tipo di interruttore',
  countdown: 'Conto alla rovescia',
  effect: 'Effetto',
  sensitivity: 'Sensibilità',
  occupancy_timeout: 'Durata del movimento',
  ballast_minimum_level: 'Intensità minima',
  ballast_maximum_level: 'Intensità massima',
  operation_mode: 'Modo operativo',
  lock_state: 'Stato della serratura',
  fan_state: 'Ventola',
  fan_mode: 'Velocità ventola',
  alarm: 'Allarme',
  volume: 'Volume',
  duration: 'Durata',
  linkage_alarm: 'Allarme collegato',
  programming_operation_mode: 'Programma interno',
  valve_opening_degree: 'Apertura massima valvola',
  valve_closing_degree: 'Chiusura massima valvola',
  frost_protection_temperature: 'Temperatura antigelo',
  device_temperature: 'Temperatura interna',
};

/** Funzioni del modello. */
const modelFeatures = (m) =>
  m?.e != null && z2mData.db.expo ? z2mData.db.funzioni[m.e].map((i) => z2mData.db.expo[i]) : [];

/** Nome di una funzione. */
const featureLabel = (e) => {
  const b = e.p && e.n.endsWith('_' + e.p) ? e.n.slice(0, -e.p.length - 1) : e.n;
  return (
    (FEATURE_NAMES[b] || (b[0].toUpperCase() + b.slice(1)).replace(/_/g, ' ')) +
    (e.p && b !== e.n
      ? ' ' +
        ({
          left: 'sinistra',
          right: 'destra',
          center: 'centro',
          top: 'sopra',
          bottom: 'sotto',
        }[e.p] || e.p.replace(/^l(\d+)$/, '$1'))
      : '')
  );
};

/** Riporta un valore di Tasmota al numero originale. */
const toRawValue = (v, m) => {
  v = +v;
  return m === undefined ? v : Math.round((m > 0 ? v / m : v * -m) * 1000) / 1000;
};

/**
 * Conserva i valori grezzi ricevuti, per endpoint.
 * valori grezzi, per endpoint: Tasmota converte quelli che conosce, qui si torna al numero originale
 */
function keepRawValues(device, o) {
  const ep = o.Endpoint || usableEndpoints(device)[0] || 1;
  for (const k in o) {
    const v = o[k];
    if (typeof v !== 'number' && typeof v !== 'boolean') {
      continue;
    }
    const t = TASMOTA_ATTRIBUTES[k];
    const r = t || parseRawKey(k);
    if (r) {
      (device.zraw ??= {})[ep + '|' + r[0] + '/' + r[1]] = toRawValue(v, t?.[2]);
    }
  }
}

/** Endpoint di una funzione. */
const featureEndpoint = (d, e) => {
  const s = [...(e.g || []), ...(e.s?.v?.[0]?.[1] || e.s?.n?.[0] || [])].find((s) => s[1]);
  return s ? s[1] : endpointWithCluster(d, e.x?.[0] ?? 0);
};

/** Ultimo valore grezzo di una funzione. */
function rawFeatureValue(device, e) {
  if (!e.x) {
    return;
  }
  const [c, a] = e.x;
  const ep = featureEndpoint(device, e);
  const R = device.zraw || {};
  if (c === 0xef00) {
    const items = Object.keys(R).find((k) => {
      const match = /\|61184\/(\d+)$/.exec(k);
      return match && (+match[1] & 255) === a;
    });
    return items && R[items];
  }
  const v = R[ep + '|' + c + '/' + a];
  if (v !== undefined) {
    return v;
  }
  if (c === 6 && a === 0 && device.ep[ep] !== undefined) {
    return +device.ep[ep];
  }
  const n = TASMOTA_NAME_BY_ID[c + '/' + a];
  if (!n || (e.p && usableEndpoints(device).length > 1)) {
    return;
  }
  const q =
    device.values[
      {
        OccupiedHeatingSetpoint: 'TempTarget',
        PIHeatingDemand: 'ThSetpoint',
        Temperature: 'Temperature',
      }[n] || n
    ] ?? (n === 'BatteryPercentage' ? device.battery : undefined);
  return typeof q === 'number' || typeof q === 'boolean'
    ? toRawValue(q, TASMOTA_ATTRIBUTES[n][2])
    : undefined;
}

/** Rapporto di scala già letto, o null. */
function knownScale(device, c, a) {
  const P = scaleAttributes(c, a);
  const g = (x) => {
    const v = device.values[SCALE_NAMES[x]] ?? device.values[hex4(c) + '/' + hex4(x)];
    return v == null ? null : Number(v);
  };
  return g(P[0]) > 0 && g(P[1]) > 0 ? g(P[1]) / g(P[0]) : null;
}

/** Valore grezzo -> valore di Zigbee2MQTT. */
function decodeFeature(device, feature, raw) {
  if (raw === undefined || !feature.x) {
    return;
  }
  const [c, a, m, sc] = feature.x;
  if (m.l) {
    return raw ? Math.round(10 ** ((raw - 1) / 10000)) : 0;
  }
  if (m.k) {
    let v = raw * m.k[0] + m.k[1];
    if (sc) {
      const q = knownScale(device, c, a);
      if (q == null) {
        return;
      }
      v /= q;
    }
    return Math.round(v * 100) / 100;
  }
  const f = m.m.find((x) => x[0] === raw);
  return f ? f[1] : m.f;
}

/** Valore attuale in HTML. */
function featureValueHtml(d, e) {
  const r = rawFeatureValue(d, e);
  if (r === undefined) {
    return '<span class="mut">Non letto</span>';
  }
  const v = decodeFeature(d, e, r);
  return v === undefined
    ? `${escapeHtml(formatNumber(r))} <span class="sm mut">valore grezzo</span>`
    : `<b>${escapeHtml(typeof v === 'number' ? formatNumber(v) : String(v))}${e.u ? ' ' + escapeHtml(e.u) : ''}</b>`;
}

/** Passi per leggere una funzione, o null. */
const readSteps = (e) =>
  e.g || (e.x && e.x[0] !== 0xef00 && !(e.s && !(e.a & 5)) ? [['q', 0, e.x[0], 0, [e.x[1]]]] : null);

/**
 * Passi per scrivere un valore; null se è fuori dai limiti.
 * passi di scrittura per un valore; null se fuori dai limiti
 */
function writeSteps(feature, value) {
  if (feature.s.v) {
    return feature.s.v.find((x) => String(x[0]) === String(value))?.[1] || null;
  }
  const [T, n, be, sg, k, q] = feature.s.n;
  const x = Math.round(k * value + q);
  const lo = sg ? -(2 ** (n * 8 - 1)) : 0;
  const hi = sg ? 2 ** (n * 8 - 1) - 1 : 2 ** (n * 8) - 1;
  if (!isFinite(x) || x < lo || x > hi) {
    return null;
  }
  let h = littleEndian(x, n);
  if (be) {
    h = h.match(/../g).reverse().join('');
  }
  return JSON.parse(JSON.stringify(T).replace('{N}', h));
}

/** Valori ammessi. */
const featureValues = (e) =>
  e.s?.v
    ? e.s.v
        .filter(
          ([v, s]) =>
            v !== 'TOGGLE' || !e.s.v.some(([w, t]) => w !== v && JSON.stringify(t) === JSON.stringify(s)),
        )
        .map((x) => x[0])
    : [];

/** Passo pronto per runStep. */
const toStep = (d, s) => ({
  s,
  ep: s[1] || endpointWithCluster(d, s[2]),
});

/** Legge o scrive una funzione, poi la rilegge. */
async function readOrWriteFeature(device, index, value) {
  const feature = modelFeatures(currentModel(device))[index];
  if (!feature || app.featureBusy || app.configRun?.busy) {
    return;
  }
  if (!simulator && !mqttClient?.connected) {
    return toast('Non collegato al broker: comando non inviato.', 1);
  }
  const isWrite = value !== undefined;
  const stepsToWrite = isWrite ? writeSteps(feature, value) : null;
  if (isWrite && !stepsToWrite) {
    return toast('Valore fuori dai limiti.', 1);
  }
  app.featureBusy = device.id;
  app.replies = [];
  const messages = ((app.featureMessages ??= {})[device.id] ??= {});
  messages[index] = ['mut', isWrite ? 'Scrittura…' : 'Lettura…'];
  draw();
  try {
    let result = ['ok'];
    if (isWrite) {
      for (const s of stepsToWrite) {
        result = await runStep(device, toStep(device, s));
        if (result[0] === 'bad' || result[0] === 'none') {
          break;
        }
        await sleep(120);
      }
    }
    if (result[0] === 'bad') {
      messages[index] = ['bad', 'Non accettato: ' + result[1]];
    } else if (result[0] === 'none') {
      messages[index] = [
        'bad',
        `Nessuna risposta${device.battery != null ? ': sveglia il dispositivo e riprova' : ''}`,
      ];
    } else {
      const stepsToRead = readSteps(feature);
      if (!stepsToRead) {
        messages[index] = ['ok', 'Inviato'];
      } else {
        if (isWrite) {
          await sleep(feature.x?.[0] === 0x102 ? 1500 : 500);
        }
        if (feature.x?.[3]) {
          await readScale(device, featureEndpoint(device, feature), feature.x[0], feature.x[1]);
        }
        const t = Date.now();
        const ep = featureEndpoint(device, feature);
        if (device.zraw && feature.x) {
          delete device.zraw[ep + '|' + feature.x[0] + '/' + feature.x[1]];
        }
        for (const s of stepsToRead) {
          await runStep(device, toStep(device, s));
        }
        await waitUntil(
          () => device.zraw?.[ep + '|' + feature.x?.[0] + '/' + feature.x?.[1]] !== undefined,
          1500,
        );
        const r = feature.x ? device.zraw?.[ep + '|' + feature.x[0] + '/' + feature.x[1]] : undefined;
        const n = decodeFeature(device, feature, r);
        const ans = app.replies.some((q) => q.at >= t && q.id === device.id);
        messages[index] = !ans
          ? [
              isWrite ? 'warn' : 'bad',
              isWrite
                ? 'Inviato, ma il dispositivo non ha risposto alla lettura'
                : `Nessuna risposta${device.battery != null ? ': sveglia il dispositivo e riprova' : ''}`,
            ]
          : r === undefined && feature.x
            ? [
                'warn',
                isWrite
                  ? 'Inviato. Il dispositivo non fornisce questo valore'
                  : 'Il dispositivo non fornisce questo valore',
              ]
            : !isWrite
              ? ['ok', 'Letto ora']
              : value === 'TOGGLE' ||
                  n === undefined ||
                  String(n) === String(value) ||
                  (typeof n === 'number' && Math.abs(n - value) <= (feature.r?.[2] || 1))
                ? ['ok', 'Scritto e riletto']
                : feature.x?.[0] === 0x102 || feature.x?.[0] === 8
                  ? ['ok', 'Inviato']
                  : ['warn', 'Inviato, ma il valore letto è diverso'];
      }
    }
  } catch (q) {
    console.error(q);
    messages[index] = ['bad', q.message];
  } finally {
    app.featureBusy = '';
    draw();
  }
}

/** Legge tutte le funzioni. */
async function readAllFeatures(device) {
  const F = modelFeatures(currentModel(device));
  const L = F.map((e, i) => i).filter((i) => readSteps(F[i]));
  app.readingAll = device.id;
  app.stopReading = 0;
  for (const i of L) {
    if (app.stopReading || !app.devices.has(device.id)) {
      break;
    }
    await readOrWriteFeature(device, i);
    const M = app.featureMessages?.[device.id] || {};
    if (L.indexOf(i) === 1 && L.slice(0, 2).every((j) => M[j]?.[0] === 'bad' && /Nessuna/.test(M[j][1]))) {
      toast(`${deviceLabel(device)} non risponde`, 1);
      break;
    }
  }
  app.readingAll = '';
  draw();
}

/** Endpoint che ha quel cluster. */
const endpointWithCluster = (device, c) =>
  device.endpoints.find((e) => device.clusters?.[e]?.i.includes(c)) || device.endpoints[0] || 1;
