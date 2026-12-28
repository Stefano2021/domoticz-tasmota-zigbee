/*
 * Reporting: ogni quanto un dispositivo invia un valore da solo.
 */

/** Valori proposti: [minimo, massimo, variazione]. */
const REPORT_DEFAULTS = {
  Power: [0, 3600, 0],
  Dimmer: [1, 3600, 5],
  Temperature: [30, 3600, 0.5],
  Humidity: [30, 3600, 1],
  Pressure: [30, 3600, 1],
  Illuminance: [10, 3600, 50],
  Occupancy: [0, 3600, 0],
  BatteryPercentage: [3600, 43200, 1],
  ActivePower: [5, 3600, 10],
  RMSVoltage: [30, 3600, 5],
  CurrentPositionLiftPercentage: [1, 3600, 1],
  LocalTemperature: [30, 3600, 0.5],
  OccupiedHeatingSetpoint: [1, 3600, 0.5],
  SystemMode: [1, 3600, 0],
  CT: [1, 3600, 5],
};

/** Intervallo massimo che, per Zigbee, disattiva il reporting. */
const REPORT_DISABLED = 65535;

/** Vero per i valori senza soglia di variazione (on/off). */
const isDiscrete = (k) => /^(Power|Occupancy|SystemMode)$/.test(k);

/** Nome dell'attributo. */
const reportName = (k) =>
  ({
    BatteryPercentage: 'Batteria',
    Dimmer: 'Intensità',
    OccupiedHeatingSetpoint: 'Temperatura impostata',
    SystemMode: 'Modo',
  })[k] ||
  ATTRIBUTES[k]?.[0] ||
  k ||
  'Attributo';

/** Secondi in parole. */
const formatDuration = (s) =>
  s < 60 || (s % 60 && s < 600)
    ? s + ' s'
    : s % 3600 === 0
      ? s / 3600 + ' h'
      : s % 60 === 0
        ? s / 60 + ' min'
        : s > 7200
          ? 'circa ' + Math.round(s / 3600) + ' h'
          : s + ' s';

/** Spiega un errore del dispositivo. */
const reportError = (v) =>
  ({
    UNSUPPORTED_ATTRIBUTE: 'Il dispositivo non ha questo attributo',
    UNREPORTABLE_ATTRIBUTE: 'Il dispositivo non può inviarlo da solo',
  })[v.StatusMsg] ||
  v.StatusMsg ||
  'Errore ' + v.Status;

/** Vero se il reporting è disattivato. */
const isReportOff = (v) => v.max === REPORT_DISABLED || v.StatusMsg === 'NOT_FOUND' || v.Status === 139;

/** Vero se il dispositivo ha quell'attributo. */
const hasAttribute = (device, k) =>
  k === 'BatteryPercentage'
    ? device.battery != null
    : k === 'OccupiedHeatingSetpoint'
      ? device.values.TempTarget != null && !isTuya(device)
      : k in device.values;

/** Attributi proponibili per il dispositivo. */
const reportableAttributes = (d) => {
  const items = Object.keys(REPORT_DEFAULTS).filter((k) => hasAttribute(d, k));
  return items.length ? items : Object.keys(REPORT_DEFAULTS);
};

/** Endpoint da interrogare. */
const reportEndpoints = (device, k) => {
  const e = k === 'Power' ? capabilities(device).endpoints.filter(Boolean) : [];
  return e.length ? e : [device.endpoints[0] || 0];
};

/**
 * Configurazione letta dal dispositivo.
 * risposta: {"0006/0000":{"Power":true,"MinInterval":1,"MaxInterval":3600}}; 65535 = invio disattivato
 */
function onReportConfig(device, o) {
  const ep = o.Endpoint || device.endpoints[0] || 0;
  const n = (v) => (v == null ? null : v === -1 || v >= 65535 ? REPORT_DISABLED : v);
  for (const k in o.ReadConfig) {
    const v = o.ReadConfig[k];
    if (!isObject(v) || v.DirectionReceived) {
      continue;
    }
    const name = Object.keys(v).find((x) => v[x] === true) || (k.includes('/') ? '' : k);
    (app.reporting[device.id] ??= {})[ep + '|' + (name || k)] = {
      ep,
      name: name || '',
      raw: k,
      min: n(v.MinInterval),
      max: n(v.MaxInterval),
      ch: v.ReportableChange,
      Status: v.Status || 0,
      StatusMsg: v.StatusMsg || '',
      at: Date.now(),
    };
  }
}

/**
 * Attributo che Tasmota non conosce, cercato nei dati di Zigbee2MQTT.
 * attributo noto solo ai dati di Zigbee2MQTT: si scrive in byte, con il tipo giusto
 */
function rawReportAttribute(k, d) {
  const r = parseRawKey(k || '');
  const a = r && attributeInfo(r[0], r[1], d);
  return a
    ? {
        c: r[0],
        a: r[1],
        ...a,
      }
    : null;
}

/** Scrive il reporting e lo rilegge. */
async function setReporting(device, name, endpoint, min, max, change) {
  const raw = name.includes('/') ? rawReportAttribute(name, device) : null; // invia, rilegge dal dispositivo e confronta
  if (app.repBusy) {
    return;
  }
  app.repBusy = device.id;
  device.repErr = '';
  draw();
  const key = (endpoint || device.endpoints[0] || 0) + '|' + name;
  const t = Date.now();
  const off = max === REPORT_DISABLED;
  try {
    if (raw) {
      sendRaw(
        device,
        endpoint || device.endpoints[0],
        raw.c,
        raw.mc,
        '_',
        6,
        reportConfigHex(raw.a, raw.t, min, max, raw.t === 0x39 ? change : Math.round(change)),
      );
    } else {
      zbSend(
        device,
        {
          Config: {
            [name]: {
              MinInterval: min,
              MaxInterval: max,
              ...(isDiscrete(name)
                ? {}
                : {
                    ReportableChange: change,
                  }),
            },
          },
        },
        endpoint,
      );
    }
    await sleep(1200);
    if (!device.repErr) {
      if (raw) {
        sendRaw(
          device,
          endpoint || device.endpoints[0],
          raw.c,
          raw.mc,
          '_',
          8,
          '00' + littleEndian(raw.a, 2),
        );
      } else {
        zbSend(
          device,
          {
            ReadConfig: {
              [name]: true,
            },
          },
          endpoint,
        );
      }
      await waitUntil(() => device.repErr || app.reporting[device.id]?.[key]?.at > t, 6000);
    }
    const v = app.reporting[device.id]?.[key];
    const n = raw ? raw.n : reportName(name);
    if (device.repErr) {
      toast(`${n}: ${device.repErr}`, 1);
    } else if (!(v?.at > t)) {
      toast(
        `${deviceLabel(device)} non ha confermato${device.battery != null ? ': sveglialo e riprova' : ''}. Premi “Leggi dal dispositivo” per controllare.`,
        1,
      );
    } else if (off) {
      if (isReportOff(v)) {
        toast(`${n}: invio automatico eliminato`);
      } else {
        toast(`${n}: il dispositivo ha mantenuto l’invio automatico`, 1);
      }
    } else if (v.Status) {
      toast(`${n}: ${reportError(v)}`, 1);
    } else if (v.min !== min || v.max !== max) {
      toast(
        `${n}: il dispositivo ha scelto valori diversi, da ${formatDuration(v.min)} a ${formatDuration(v.max)}`,
        1,
      );
    } else {
      toast(`${n}: reporting salvato e verificato`);
    }
  } finally {
    app.repBusy = '';
    draw();
  }
}
