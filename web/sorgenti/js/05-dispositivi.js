/*
 * Cosa sappiamo dei dispositivi: tipo, funzioni disponibili, nomi e unità dei valori.
 */

/** Attributi da mostrare: [nome, unità, decimali]. */
const ATTRIBUTES = {
  Temperature: ['Temperatura', '°C', 1],
  Humidity: ['Umidità', '%', 1],
  Pressure: ['Pressione', 'hPa', 0],
  SeaPressure: ['Pressione al mare', 'hPa', 0],
  Illuminance: ['Luminosità', 'lx', 0],
  CO2: ['CO₂', 'ppm', 0],
  Occupancy: ['Movimento'],
  Movement: ['Vibrazione'],
  Contact: ['Contatto'],
  Water: ['Acqua'],
  Fire: ['Fumo'],
  CO: ['Monossido'],
  Panic: ['Panico'],
  GlassBreak: ['Rottura vetro'],
  PersonalAlarm: ['Allarme personale'],
  Power: ['Stato'],
  Dimmer: ['Intensità', '%'],
  CT: ['Temperatura colore', 'K'],
  RMSVoltage: ['Tensione', 'V', 0],
  ActivePower: ['Potenza', 'W', 1],
  RMSCurrent: ['Corrente (valore grezzo)', '', 2],
  CurrentSummationDelivered: ['Energia (valore grezzo)', '', 2],
  LocalTemperature: ['Temperatura', '°C', 1],
  OccupiedHeatingSetpoint: ['Impostata', '°C', 1],
  TempTarget: ['Impostata', '°C', 1],
  TuyaTempTarget: ['Impostata', '°C', 1],
  TuyaValvePosition: ['Apertura valvola', '%', 0],
  Heating: ['Riscaldamento'],
  WindowOpen: ['Finestra'],
  PIHeatingDemand: ['Apertura valvola', '%', 0],
  ThSetpoint: ['Apertura valvola', '%', 0],
  CurrentPositionLiftPercentage: ['Chiusura', '%', 0],
  CurrentPositionTiltPercentage: ['Inclinazione', '%', 0],
  BatteryVoltage: ['Tensione batteria', 'V', 2],
};

/** Testi per i valori sì/no: [falso, vero]. */
const BOOLEAN_TEXT = {
  Heating: ['Spento', 'Attivo'],
  WindowOpen: ['Chiusa', 'Aperta'],
  Contact: ['Chiuso', 'Aperto'],
  Occupancy: ['Nessuno', 'Rilevato'],
  Movement: ['Assente', 'Rilevata'],
  Water: ['Asciutto', 'Perdita!'],
  Fire: ['Nessuno', 'Fumo!'],
  CO: ['Assente', 'Rilevato!'],
  Panic: ['No', 'Allarme!'],
  GlassBreak: ['No', 'Allarme!'],
  PersonalAlarm: ['No', 'Allarme!'],
  Power: ['Spento', 'Acceso'],
};

/** Attributi che indicano un allarme (mostrati in rosso). */
const ALARM_ATTRIBUTES = /^(Water|Fire|CO|Panic|GlassBreak|PersonalAlarm)$/;

/** Codice "A" di ZbConfig -> attributo corrispondente. */
const ZONE_ATTRIBUTE = {
  1: 'Occupancy',
  2: 'Contact',
  3: 'Fire',
  4: 'Water',
  5: 'CO',
  6: 'PersonalAlarm',
  7: 'Movement',
  8: 'Panic',
  9: 'GlassBreak',
};

/** Tipo di zona IAS -> codice usato in ZONE_ATTRIBUTE. */
const ZONE_TYPE = {
  0x0d: 1,
  0x15: 2,
  0x28: 3,
  0x2a: 4,
  0x2b: 5,
  0x2c: 6,
  0x2d: 7,
  0x10f: 8,
  0x115: 8,
  0x21d: 8,
  0x226: 9,
};

/** Menu dei termostati: attributo -> [nome, valori]. */
const THERMOSTAT_MODES = {
  SystemMode: [
    'Modo',
    {
      0: 'Spento',
      1: 'Auto',
      4: 'Caldo',
      3: 'Freddo',
      7: 'Ventola',
    },
  ],
  TuyaPreset: [
    'Programma',
    {
      0: 'Assente',
      1: 'Orario',
      2: 'Manuale',
      3: 'Comfort',
      4: 'Eco',
      5: 'Boost',
      6: 'Complesso',
    },
  ],
  TuyaForceMode: [
    'Forzatura valvola',
    {
      0: 'Normale',
      1: 'Aperta',
      2: 'Chiusa',
    },
  ],
};

/** Modelli da trattare come contatti porta/finestra. */
const CONTACT_MODELS = /contact|door|magnet|ts0203|snzb-04|open.?clos/i;

/** Modelli da trattare come termostati. */
const THERMOSTAT_MODELS = /trv|thermostat|spzb|radiator|sthermo/i;

/** Modelli da trattare come tapparelle. */
const SHUTTER_MODELS = /ts130f|shutter|curtain|blind|roller/i;

/** Tipi di dispositivo e loro nome. */
const DEVICE_KINDS = {
  light: 'Luce',
  plug: 'Presa',
  switch: 'Interruttore',
  shutter: 'Tapparella',
  thermostat: 'Termostato',
  climate: 'Clima',
  contact: 'Porta/finestra',
  motion: 'Movimento',
  water: 'Perdita acqua',
  alarm: 'Allarme',
  remote: 'Telecomando',
  other: 'Altro',
};

/** Nomi italiani dei cluster più comuni. */
const CLUSTER_NAMES = {
  1: 'Batteria',
  3: 'Identify',
  4: 'Gruppi',
  5: 'Scene',
  6: 'On/Off',
  8: 'Dimmer',
  0x102: 'Tapparella',
  0x201: 'Termostato',
  0x300: 'Colore',
  0x400: 'Luminosità',
  0x402: 'Temperatura',
  0x403: 'Pressione',
  0x405: 'Umidità',
  0x406: 'Movimento',
  0x500: 'Allarme (IAS)',
  0x702: 'Contatore energia',
  0xb04: 'Misure elettriche',
};

/** Nome e codice di un cluster, in HTML. */
const clusterLabel = (c, d) => {
  const n = CLUSTER_NAMES[parseInt(c)] || clusterTechName(parseInt(c), d);
  return n
    ? `${escapeHtml(n)} <span class="mut mono">${escapeHtml(c)}</span>`
    : `<span class="mono">${escapeHtml(c)}</span>`;
};

/** Tutti i dispositivi come array. */
const deviceList = () => [...app.devices.values()];

/** Nome del dispositivo, o il suo indirizzo se non ne ha. */
const deviceLabel = (device) => device?.name || device?.id || '';

/** Chiave stabile del dispositivo: l'indirizzo IEEE, perché quello breve può cambiare. */
const deviceKey = (device) => (device.ieee && !/^0x0*$/.test(device.ieee) ? device.ieee : device.id);

/** Gruppi a cui appartiene il dispositivo. */
const groupsOfDevice = (device) => app.meta.members[deviceKey(device)] || [];

/** Dispositivo con quell'indirizzo breve; lo crea se è nuovo. */
function getOrCreateDevice(id) {
  let device = app.devices.get(id);
  if (!device) {
    device = {
      id,
      name: '',
      ieee: '',
      model: '',
      manufacturer: '',
      endpoints: [],
      config: [],
      values: {},
      ep: {},
      signal: null,
      lastSeen: 0,
      reachable: null,
      battery: null,
    };
    app.devices.set(id, device);
  }
  return device;
}

/** Numero di canali di una luce dichiarato in ZbConfig (0 solo on/off ... 5), o null. */
function lightChannels(device) {
  for (const code of device.config) {
    const match = /^L[0-9A-F]{2}\.([0-5])$/i.exec(code);
    if (match) {
      return +match[1];
    }
  }
  return null;
}

/** Tipo di dispositivo, dedotto da scelta dell'utente, attributi e modello. Per un modello nuovo si parte da qui. */
function deviceKind(device) {
  const userChoice = app.meta.types[deviceKey(device)];
  if (userChoice) {
    return userChoice;
  }
  const values = device.values;
  const model = (device.model || '').toLowerCase();
  const channels = lightChannels(device);
  const has = (...names) => names.some((name) => name in values);
  if (
    has('CurrentPositionLiftPercentage', 'CurrentPositionLift', 'ShutterLift') ||
    SHUTTER_MODELS.test(model)
  ) {
    return 'shutter';
  }
  if (
    has(
      'OccupiedHeatingSetpoint',
      'TempTarget',
      'ThSetpoint',
      'TuyaTempTarget',
      'Heating',
      ...Object.keys(THERMOSTAT_MODES),
    ) ||
    THERMOSTAT_MODELS.test(model)
  ) {
    return 'thermostat';
  }
  if (device.remote) {
    return 'remote';
  }
  if (
    channels > 0 ||
    (has('Dimmer') &&
      (has('CT', 'ColorMode', 'RGB', 'Hue') || /bulb|light|lamp|led|gu10|e27|e14/.test(model)))
  ) {
    return 'light';
  }
  if (has('Contact')) {
    return 'contact';
  }
  if (has('Water')) {
    return 'water';
  }
  if (has('Fire', 'CO', 'Panic', 'GlassBreak')) {
    return 'alarm';
  }
  if (has('Occupancy', 'Movement')) {
    return 'motion';
  }
  if (has('ActivePower', 'RMSVoltage') || device.config.some((code) => code[0] === 'P')) {
    return 'plug';
  }
  if (device.battery != null && /remote|button|wireless|on\/off switch|ts004/.test(model)) {
    return 'remote';
  }
  if (has('Temperature', 'Humidity', 'Pressure', 'CO2')) {
    return 'climate';
  }
  if (channels === 0) {
    return 'light';
  }
  if (has('Dimmer')) {
    return 'light';
  }
  if (has('Power') || device.config.some((code) => code[0] === 'O')) {
    return device.battery != null ? 'other' : 'switch';
  }
  return 'other';
}

/** Comandi da mostrare per il dispositivo: uscite, intensità, colore, tapparella, termostato. */
function capabilities(device) {
  const kind = deviceKind(device);
  const values = device.values;
  const channels = lightChannels(device);
  const result = {
    endpoints: [],
    dim: 0,
    ct: 0,
    color: 0,
    shutter: kind === 'shutter',
    heat: kind === 'thermostat',
  };
  if (/^(light|plug|switch)$/.test(kind)) {
    const outputs = device.config
      .map((x) => /^O([0-9A-F]{2})/i.exec(x))
      .filter(Boolean)
      .map((x) => parseInt(x[1], 16))
      .filter((x, i, a) => x && a.indexOf(x) === i);
    result.endpoints = outputs.length > 1 ? outputs : [0];
  }
  if (kind === 'light') {
    const hasValue = (x) => x in values;
    result.dim = channels != null ? channels > 0 : hasValue('Dimmer');
    result.ct = channels != null ? channels === 2 || channels === 5 : hasValue('CT');
    result.color = channels != null ? channels >= 3 : hasValue('RGB') || hasValue('X') || hasValue('Hue');
  }
  return result;
}

/** Vero se il dispositivo, o la sua uscita ep, è acceso. */
function isOn(device, ep) {
  const value = ep
    ? (device.ep[ep] ?? (ep === (device.endpoints[0] || 1) ? device.values.Power : undefined))
    : device.values.Power;
  return value === true || value === 1;
}

/** Colore attuale come #rrggbb. */
function stateToRgb(values) {
  if (/^[0-9A-F]{6}$/i.test(values.RGB || '')) {
    return '#' + values.RGB;
  }
  if (values.X && values.Y) {
    const x = values.X / 65536;
    const y = values.Y / 65536;
    const X = x / y;
    const Z = (1 - x - y) / y;
    let r = [
      X * 3.2406 - 1.5372 - Z * 0.4986,
      -X * 0.9689 + 1.8758 + Z * 0.0415,
      X * 0.0557 - 0.204 + Z * 1.057,
    ].map((v) => Math.max(0, v));
    const max = Math.max(...r) || 1;
    return (
      '#' +
      r
        .map((v) => {
          v /= max;
          v = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
          return Math.round(Math.min(1, v) * 255)
            .toString(16)
            .padStart(2, '0');
        })
        .join('')
    );
  }
  return '#ffffff';
}

/** Converte #rrggbb nelle coordinate X/Y di Zigbee. */
function rgbToXy(hexColor) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hexColor.slice(i, i + 2), 16) / 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  });
  const X = r * 0.4124 + g * 0.3576 + b * 0.1805;
  const Y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const Z = r * 0.0193 + g * 0.1192 + b * 0.9505;
  const total = X + Y + Z;
  return total ? [Math.round((X / total) * 65535), Math.round((Y / total) * 65535)] : [20493, 21562];
}

/** Valore di un attributo pronto da mostrare, con unità. */
function formatAttribute(name, value) {
  if (name === 'Dimmer') {
    return Math.round((value / 254) * 100) + ' %';
  }
  if (name === 'CT') {
    return value ? Math.round(1e6 / value) + ' K' : 'n.d.';
  }
  if (BOOLEAN_TEXT[name] && (typeof value === 'boolean' || typeof value === 'number')) {
    return BOOLEAN_TEXT[name][+!!value];
  }
  const attribute = ATTRIBUTES[name];
  return (
    escapeHtml(typeof value === 'object' ? JSON.stringify(value) : formatNumber(value, attribute?.[2])) +
    (attribute?.[1] ? ' ' + attribute[1] : '')
  );
}

/** Vero per i dispositivi Tuya a datapoint (TS0601). */
const isTuya = (device) => device.tuya || /^ts0601$/i.test(device.model);

/** Vero se il termostato sta usando la temperatura per il freddo. */
const isCooling = (device) => device.values.SystemMode === 3 && device.values.OccupiedCoolingSetpoint != null;

/** Modi disponibili per quel termostato. */
const thermostatModes = (device, k) =>
  k === 'SystemMode' && /^vimar$/i.test(device.manufacturer)
    ? {
        0: 'Spento',
        4: 'Caldo',
        3: 'Freddo',
      }
    : THERMOSTAT_MODES[k][1];

/** Dispositivo con quella chiave stabile. */
const findByKey = (k) => deviceList().find((device) => deviceKey(device) === k);
