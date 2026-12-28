/* Estrae da zigbee-herdsman-converters e zigbee-herdsman (licenza MIT, Koen Kanters e altri):
     - tutti i cluster, gli attributi e i comandi, standard e dei produttori
     - per ogni modello, cosa fa Zigbee2MQTT al primo collegamento (binding, reporting, scritture, comandi, letture)
   Non legge il sorgente: carica le librerie vere, esegue la procedura "configure" di ogni modello su un dispositivo
   finto e registra le richieste, già convertite nei byte che viaggiano su Zigbee.

   Uso:  cd tools && npm install && npm run estrai

   Formato del file prodotto
     clusters: [ID, nome, 0 standard | 1 estensione | 2 produttore, codice produttore, attributi, comandi]
        attributi: [ID, nome, tipo, accesso (1 legge, 2 scrive, 4 invia), codice produttore?]    comandi: [ID, nome]
     configs: liste di passi, condivise tra i modelli. Endpoint 0 = tutti gli endpoint che hanno quel cluster
        ['b',ep,cluster]  ['r',ep,cluster,prod,[[attributo,tipo,min,max,variazione,1?]]]  ['w',ep,cluster,prod,[[attributo,tipo,hex]]]
          (con 1 finale la variazione è in W, A, V o kWh e va moltiplicata per divisore/moltiplicatore del dispositivo)
        ['c',ep,cluster,prod,comando,hex,nome]  ['q',ep,cluster,prod,[attributi]]
        Segnaposto negli hex: {C} IEEE del coordinatore, {U} ora UTC dal 2000, {L} ora locale dal 2000, {X} ora UTC dal 1970, {Y} locale,
        {Z} fuso orario, {A}/{B} inizio e fine dell'ora legale
     models: {v produttore, m modello, d descrizione, h file sorgente, z:[ModelId], f:[[ModelId, Manufacturer]], k:[indici in clusters], c indice in configs (configure), a indice in configs (a ogni collegamento), x:1 se incompleta} */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
process.env.TZ = 'Etc/GMT-1'; // ora locale = UTC+1 fissa: distingue nei dati l'ora locale da quella UTC

const outputFile = path.resolve(process.argv[2] || 'zigbee2mqtt.json');

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

const findPackage = (n) => {
  for (let d = process.env.Z2M_DIR || scriptDir; ; d = path.dirname(d)) {
    const p = path.join(d, 'node_modules', n);
    if (fs.existsSync(p)) {
      return p;
    }
    if (d === path.dirname(d)) {
      throw Error(`${n} non trovato: esegui prima npm install`);
    }
  }
};

const convertersDir = findPackage('zigbee-herdsman-converters');

const requireFromConverters = createRequire(path.join(convertersDir, 'package.json'));

const importFile = (f) => import(pathToFileURL(f));

const convertersPackage = JSON.parse(fs.readFileSync(path.join(convertersDir, 'package.json')));

const converters = await importFile(path.join(convertersDir, 'dist/index.js'));

const herdsmanFile = requireFromConverters.resolve('zigbee-herdsman');

const Zcl = ((m) => m.Zcl ?? m.default.Zcl)(await importFile(herdsmanFile));

let herdsmanDir = path.dirname(herdsmanFile);
while (!fs.existsSync(path.join(herdsmanDir, 'package.json'))) {
  herdsmanDir = path.dirname(herdsmanDir);
}

const herdsmanVersion = JSON.parse(fs.readFileSync(path.join(herdsmanDir, 'package.json'))).version;

/* orologio fermo e attese azzerate: il risultato non dipende da quando si esegue */

const FIXED_NOW = Date.UTC(2026, 0, 15, 9, 26, 51);

const RealDate = Date;

const UTC_SINCE_2000 = FIXED_NOW / 1000 - 946684800;

const UTC_SINCE_1970 = FIXED_NOW / 1000;

const LOCAL_OFFSET = 3600;

globalThis.Date = class extends RealDate {
  constructor(...a) {
    if (a.length) {
      super(...a);
    } else {
      super(FIXED_NOW);
    }
  }
  static now() {
    return FIXED_NOW;
  }
};

const realSetTimeout = globalThis.setTimeout;

let pendingTimers = 0;

globalThis.setTimeout = (f, t, ...a) => {
  if (t > 20000) {
    return {
      unref() {},
      ref() {},
      [Symbol.toPrimitive]: () => 0,
    };
  } /* attese lunghe = letture periodiche, non configurazione */
  pendingTimers++;
  return realSetTimeout(async () => {
    try {
      await f(...a);
    } finally {
      pendingTimers--;
    }
  }, 0);
};
Math.random = () => 0.5;

const realClearTimeout = globalThis.clearTimeout;

globalThis.clearTimeout = (x) => {
  if (x?.hasRef) {
    if (!x._destroyed && pendingTimers > 0) {
      pendingTimers--;
    }
    realClearTimeout(x);
  }
};

/** Aspetta che finiscano le attese avviate da un convertitore (tutte azzerate). */
const waitForTimers = async () => {
  for (let i = 0; i < 300; i++) {
    await new Promise((r) => setImmediate(r));
    if (!pendingTimers) {
      break;
    }
    await new Promise((r) => realSetTimeout(r, 1));
  }
  pendingTimers = 0;
};

globalThis.setInterval = () => ({
  unref() {},
  ref() {},
  [Symbol.toPrimitive]: () => 0,
});

for (const k of ['log', 'info', 'debug', 'warn', 'error']) {
  console[k] = k === 'log' ? console.log : () => {};
}

const print = console.log.bind(console);
console.log = () => {};

const COORDINATOR = '0x1122334455667788';

/** Intero in esadecimale, byte meno significativo per primo. */
const littleEndianHex = (v, n) => {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += (v & 255).toString(16).padStart(2, '0');
    v = Math.floor(v / 256);
  }
  return s.toUpperCase();
};

const placeholders = [
  ['8877665544332211', '{C}'],
  [littleEndianHex(UTC_SINCE_2000, 4), '{U}'],
  [littleEndianHex(UTC_SINCE_2000 + LOCAL_OFFSET, 4), '{L}'],
  [littleEndianHex(UTC_SINCE_1970, 4), '{X}'],
  [littleEndianHex(UTC_SINCE_1970 + LOCAL_OFFSET, 4), '{Y}'],
  ...[-2, -1, 1, 2].flatMap((i) => [
    [littleEndianHex(UTC_SINCE_2000 + i, 4), '{U}'],
    [littleEndianHex(UTC_SINCE_2000 + LOCAL_OFFSET + i, 4), '{L}'],
    [littleEndianHex(UTC_SINCE_1970 + LOCAL_OFFSET + i, 4), '{Y}'],
  ]),
];

/** Sostituisce indirizzo del coordinatore e ore con i segnaposto {C}, {U}, {L}... */
const insertPlaceholders = (h) => {
  for (const [a, b] of placeholders) {
    let i = h.indexOf(a);
    if (i >= 0 && i % 2 === 0) {
      h = h.slice(0, i) + b + h.slice(i + a.length);
    }
  }
  return h;
};

/** Cluster dei produttori senza definizione: esistono comunque, così i convertitori non si fermano. */
const privateClusters = Array.from(
  {
    length: 1024,
  },
  (_, i) => ({
    name: '',
    ID: 0xfc00 + i,
  }),
).concat({
  name: '',
  ID: 0x6600,
});

/** Dispositivo finto: accetta ogni richiesta e la registra. divisor = valore restituito per gli attributi "divisore". */
function createFakeDevice(raw, div) {
  let log = [];
  let skippedCommands = 0;
  const endpoints = {};
  const customClusters = {};
  const addedClusters = [];
  let device;
  const findCluster = (c, mc) =>
    typeof c === 'object' ? c : Zcl.Utils.getCluster(c, mc ?? undefined, customClusters);
  const manufacturerOf = (c, keys, o) => {
    for (const k of keys) {
      const a = Zcl.Utils.getClusterAttribute(c, k, undefined);
      if (a?.manufacturerCode !== undefined) {
        return a.manufacturerCode ?? 0;
      }
    }
    if (o && 'manufacturerCode' in o) {
      return o.manufacturerCode ?? 0;
    }
    return c.manufacturerCode ?? 0;
  };
  const encodeFrame = (type, c, cmd, mc, pl, dir = 0) => {
    const b = Zcl.ZclFrame ? null : 0;
    const F = Zcl.Frame ?? Zcl.ZclFrame;
    const f = F.create(type, dir, false, mc || undefined, 1, cmd, c, pl, customClusters).toBuffer();
    return Buffer.from(f)
      .subarray(mc ? 5 : 3)
      .toString('hex')
      .toUpperCase();
  };
  const attributeType = (c, a) =>
    typeof a === 'object'
      ? [a.ID, a.type]
      : ((x) => {
          if (!x) {
            throw Error('attributo ignoto ' + a);
          }
          return [x.ID, x.type];
        })(Zcl.Utils.getClusterAttribute(c, a, undefined));
  const allClusters = () =>
    [...Object.entries(customClusters), ...Object.entries(Zcl.Clusters)]
      .map(([name, c]) => ({
        name,
        ID: c.ID,
      }))
      .concat(privateClusters);
  const fakeValue = (c, a) =>
    /cieaddr/i.test(String(a))
      ? COORDINATOR
      : /divisor/i.test(String(a)) ||
          (findCluster(c).ID === 0xb04 && [0x601, 0x603, 0x605].includes(a)) ||
          (findCluster(c).ID === 0x702 && a === 0x302)
        ? div
        : 1;
  const getEndpoint = (id) =>
    (endpoints[id] ??= {
      constructor: {
        name: 'Endpoint',
      },
      ID: id,
      deviceIeeeAddress: '0x0',
      deviceNetworkAddress: 1,
      inputClusters: [],
      outputClusters: [],
      binds: [],
      configuredReportings: [],
      meta: {},
      clusters: {},
      supportsInputCluster: () => true,
      supportsOutputCluster: () => true,
      getInputClusters: allClusters,
      getOutputClusters: allClusters,
      addBinding() {},
      getClusterAttributeValue: fakeValue,
      saveClusterAttributeKeyValue() {},
      hasPendingRequests: () => false,
      getDevice: () => device,
      save() {},
      async bind(c) {
        log.push(['b', id, findCluster(c).ID]);
      },
      async unbind() {},
      async addToGroup() {},
      async removeFromGroup() {},
      async defaultResponse() {},
      async configureReporting(c, items, o) {
        const k = findCluster(c, o?.manufacturerCode);
        const mc = manufacturerOf(
          k,
          items.map((i) => i.attribute).filter((a) => typeof a !== 'object'),
          o,
        );
        log.push([
          'r',
          id,
          k.ID,
          mc,
          items.map((i) => {
            const [a, t] = attributeType(k, i.attribute);
            const ch = i.reportableChange;
            return [
              a,
              t,
              i.minimumReportInterval,
              i.maximumReportInterval,
              ch == null ? 0 : Array.isArray(ch) ? ch[1] : Number(ch),
            ];
          }),
        ]);
      },
      async read(c, a, o) {
        const k = findCluster(c, o?.manufacturerCode);
        const mc = manufacturerOf(k, a, o);
        const ids = a.map((x) =>
          typeof x === 'object' ? x.ID : typeof x === 'number' ? x : attributeType(k, x)[0],
        );
        log.push(['q', id, k.ID, mc, ids]);
        return Object.fromEntries(a.map((x) => [typeof x === 'object' ? x.ID : x, fakeValue(c, x)]));
      },
      async write(c, v, o) {
        const k = findCluster(c, o?.manufacturerCode);
        const mc = manufacturerOf(k, Object.keys(v), o);
        const L = [];
        for (const n in v) {
          const a = Zcl.Utils.getClusterAttribute(k, n, o?.manufacturerCode ?? undefined);
          const raw = !a && !isNaN(Number(n));
          if (!a && !raw) {
            throw Error('attributo ignoto ' + n);
          }
          const i = a ? a.ID : +n;
          const t = a ? a.type : v[n].type;
          const d = a ? Zcl.Utils.processAttributeWrite(a, v[n]) : v[n].value;
          let h = encodeFrame(0, k, 'write', mc, [
            {
              attrId: i,
              attrData: d,
              dataType: t,
            },
          ]).slice(6);
          h = k.ID === 10 && i >= 2 && i <= 4 ? ['{Z}', '{A}', '{B}'][i - 2] : insertPlaceholders(h);
          L.push([i, t, h]);
        }
        log.push(['w', id, k.ID, mc, L]);
      },
      async writeUndiv(c, v, o) {
        return this.write(c, v, o);
      },
      async writeStructured() {
        throw Error('scrittura strutturata');
      },
      async command(c, n, p, o) {
        if (o?.srcEndpoint) {
          skippedCommands = 1;
          return {};
        }
        const k = findCluster(c, o?.manufacturerCode);
        const q = Zcl.Utils.getClusterCommand(k, n);
        const mc =
          o && 'manufacturerCode' in o
            ? (o.manufacturerCode ?? 0)
            : (q.manufacturerCode ?? k.manufacturerCode ?? 0);
        let h = insertPlaceholders(encodeFrame(1, k, q.name ?? n, mc, p ?? {}));
        if (k.ID === 0xef00 && q.name === 'dataRequest') {
          h = '0001' + h.slice(4);
        } /* Tuya: numero progressivo */
        log.push(['c', id, k.ID, mc, q.ID, h, q.name ?? String(n)]);
        return {};
      },
      async commandResponse(c, n, p, o) {
        const k = findCluster(c, o?.manufacturerCode);
        skippedCommands = 1;
      },
      async zclCommand(c, n, p, l, o) {
        return this.command(c, n, p, o);
      },
    });
  device = {
    constructor: {
      name: 'Device',
    },
    addCustomCluster(n, c) {
      addedClusters.push([n, c]);
      const b = customClusters[n] ?? Zcl.Clusters[n];
      customClusters[n] = b
        ? {
            name: c.name,
            ID: c.ID,
            manufacturerCode: c.manufacturerCode,
            attributes: {
              ...b.attributes,
              ...c.attributes,
            },
            commands: {
              ...b.commands,
              ...c.commands,
            },
            commandsResponse: {
              ...b.commandsResponse,
              ...c.commandsResponse,
            },
          }
        : c;
    },
    customClusters: customClusters,
    meta: {},
    getEndpoint: (i) => getEndpoint(i),
    getEndpointByDeviceType: () => getEndpoint(1),
    ieeeAddr: '0x0',
    networkAddress: 1,
    modelID:
      (typeof raw.zigbeeModel?.[0] === 'string' ? raw.zigbeeModel[0] : raw.fingerprint?.[0]?.modelID) ?? '',
    manufacturerName: raw.fingerprint?.[0]?.manufacturerName ?? '',
    manufacturerID: 0,
    save() {},
    async interview() {},
    async updateGenBasic() {},
    async ping() {},
    powerSource: 'Mains (single phase)',
    type: 'Router',
    softwareBuildID: '1',
    applicationVersion: 1,
    hardwareVersion: 1,
    dateCode: '20250101',
    interviewCompleted: true,
    interviewState: 'SUCCESSFUL',
    genBasic: {},
    get endpoints() {
      return [getEndpoint(0)];
    },
    checkinInterval: 0,
    pendingRequestTimeout: 0,
  };
  return {
    dev: device,
    own: addedClusters,
    cc: customClusters,
    take() {
      const l = log;
      log = [];
      return l;
    },
    get skip() {
      return skippedCommands;
    },
  };
}

/** Coordinatore finto, destinazione dei binding. */
const coordinator = {
  constructor: {
    name: 'Endpoint',
  },
  ID: 1,
  deviceIeeeAddress: COORDINATOR,
  supportsInputCluster: () => true,
  bind() {},
  inputClusters: [],
  outputClusters: [],
  getDevice: () => ({
    ieeeAddr: COORDINATOR,
    endpoints: [coordinator],
    getEndpoint: () => coordinator,
  }),
};

const clusterTable = [];

const clusterIndex = new Map();

const standardIds = new Set(Object.values(Zcl.Clusters).map((c) => c.ID));

const standardNames = new Set(Object.keys(Zcl.Clusters));

/** Aggiunge un cluster alla tabella (senza doppioni) e ne restituisce la posizione. */
const addCluster = (n, c, k) => {
  const acc = (a) => (a.read !== false ? 1 : 0) | (a.write ? 2 : 0) | (a.report ? 4 : 0);
  const e = [
    c.ID,
    n,
    k,
    c.manufacturerCode ?? 0,
    Object.entries(c.attributes ?? {}).map(([an, a]) => [
      a.ID,
      an,
      a.type,
      acc(a),
      ...(a.manufacturerCode != null && a.manufacturerCode !== c.manufacturerCode
        ? [a.manufacturerCode]
        : []),
    ]),
    Object.entries(c.commands ?? {}).map(([cn, x]) => [x.ID, cn]),
  ];
  const s = JSON.stringify(e);
  if (!clusterIndex.has(s)) {
    clusterIndex.set(s, clusterTable.length);
    clusterTable.push(e);
  }
  return clusterIndex.get(s);
};

for (const [n, c] of Object.entries(Zcl.Clusters)) {
  addCluster(n, c, 0);
}

const stepLists = [];

const stepListIndex = new Map();

const addStepList = (s) => {
  const j = JSON.stringify(s);
  if (!stepListIndex.has(j)) {
    stepListIndex.set(j, stepLists.length);
    stepLists.push(s);
  }
  return stepListIndex.get(j);
};

const cleanText = (s) =>
  String(s ?? '')
    .replace(/\0/g, '')
    .trim();

const uniqueItems = (a) => [...new Map(a.map((x) => [JSON.stringify(x), x])).values()];
/* unisce i passi ripetuti: un binding una volta sola, per ogni attributo vale l'ultimo reporting */

/** Toglie i passi ripetuti e raggruppa reporting e letture dello stesso cluster. */
function mergeSteps(steps) {
  const seen = new Map();
  const merged = [];
  for (const step of steps) {
    if (step[0] === 'r') {
      for (const item of step[4]) {
        const key = ['r', step[1], step[2], step[3], item[0]].join();
        if (seen.has(key)) {
          seen.get(key).splice(0, 6, ...item);
        } else {
          let group = merged.find(
            (x) =>
              x[0] === 'r' && x[1] === step[1] && x[2] === step[2] && x[3] === step[3] && x[4].length < 4,
          );
          if (!group) {
            group = ['r', step[1], step[2], step[3], []];
            merged.push(group);
          }
          const n = [...item];
          group[4].push(n);
          seen.set(key, n);
        }
      }
    } else if (step[0] === 'q') {
      const n = step[4].filter((item) => {
        const key = ['q', step[1], step[2], step[3], item].join();
        return seen.has(key) ? false : (seen.set(key, 1), true);
      });
      for (const item of n) {
        let group = merged.find(
          (x) => x[0] === 'q' && x[1] === step[1] && x[2] === step[2] && x[3] === step[3] && x[4].length < 6,
        );
        if (!group) {
          group = ['q', step[1], step[2], step[3], []];
          merged.push(group);
        }
        group[4].push(item);
      }
    } else {
      const key = JSON.stringify(step);
      if (!seen.has(key)) {
        seen.set(key, 1);
        merged.push(step);
      }
    }
  }
  const auto = new Set(merged.filter((step) => step[0] === 'b' && !step[1]).map((step) => step[2]));
  return merged.filter(
    (step) => !(step[0] === 'b' && step[1] === 1 && auto.has(step[2]) && !merged.some((x) => x[1] > 1)),
  );
}
/* --- Funzioni di ogni modello ("exposes"): per ogni valore si chiama il convertitore vero e si registrano i byte ---
   expo: {n nome, p endpoint con nome, t tipo b|n|e, a accesso (1 stato, 2 scrive, 4 legge), u unità, d descrizione, r [min,max,passo],
     g passi di lettura, s scrittura: {v:[[valore,passi]]} oppure {n:[passi con {N}, byte, 1 se big endian, 1 se con segno, k, q]} (grezzo = k*valore+q),
     x lettura: [cluster, attributo, {m:[[grezzo,valore]]} | {k:[k,q]} (valore = k*grezzo+q) | {l:1} lux, 1 se dipende dal divisore]; per Tuya l'attributo è il datapoint} */

const features = [];

const featureIndex = new Map();

const addFeature = (e) => {
  const j = JSON.stringify(e);
  if (!featureIndex.has(j)) {
    featureIndex.set(j, features.length);
    features.push(e);
  }
  return featureIndex.get(j);
};

const featureLists = [];

const featureListIndex = new Map();

const addFeatureList = (l) => {
  const j = JSON.stringify(l);
  if (!featureListIndex.has(j)) {
    featureListIndex.set(j, featureLists.length);
    featureLists.push(l);
  }
  return featureListIndex.get(j);
};

/** Interrompe un convertitore che non termina. */
const withTimeout = (p) =>
  Promise.race([p, new Promise((_, r) => realSetTimeout(() => r(Error('troppo lunga')), 400))]);

const roundNumber = (v) => +(+v).toPrecision(9);

/** Mette sullo stesso livello le funzioni raggruppate (luce, tapparella, termostato...). */
const flattenExposes = (l) =>
  l.flatMap((e) =>
    e.features && !['composite', 'list'].includes(e.type) ? flattenExposes(e.features) : [e],
  );
/* cerca nell'hex il numero che cresce in modo lineare con il valore */

/** Dai messaggi generati per più valori trova dove sta il numero e con quale formula: grezzo = k * valore + q. */
function findNumberSlot(inputs, frames) {
  const length = frames[0].length / 2;
  if (frames.some((h) => h.length !== length * 2)) {
    return null;
  }
  let firstDifferent = 0;
  while (
    firstDifferent < length &&
    frames.every((h) => h.substr(firstDifferent * 2, 2) === frames[0].substr(firstDifferent * 2, 2))
  ) {
    firstDifferent++;
  }
  if (firstDifferent === length) {
    return null;
  }
  let lastDifferent = length;
  while (
    frames.every((h) => h.substr(lastDifferent * 2 - 2, 2) === frames[0].substr(lastDifferent * 2 - 2, 2))
  ) {
    lastDifferent--;
  }
  const readNumber = (h, o, size, bigEndian, signed) => {
    let v = 0n;
    for (let i = 0; i < size; i++) {
      v = (v << 8n) | BigInt(parseInt(h.substr((bigEndian ? o + i : o + size - 1 - i) * 2, 2), 16));
    }
    return Number(signed ? BigInt.asIntN(size * 8, v) : v);
  };
  for (const size of [1, 2, 4, 3]) {
    for (const bigEndian of [0, 1]) {
      if (size === 1 && bigEndian) {
        continue;
      }
      for (const signed of [0, 1]) {
        for (let o = Math.max(0, lastDifferent - size); o <= firstDifferent && o + size <= length; o++) {
          const numbers = frames.map((h) => readNumber(h, o, size, bigEndian, signed));
          const a = inputs.length - 1;
          const factor = (numbers[a] - numbers[0]) / (inputs[a] - inputs[0]);
          const roundedFactor = Math.abs(factor) >= 1 ? Math.round(factor * 100) / 100 : roundNumber(factor);
          const offset = Math.round(numbers[0] - roundedFactor * inputs[0]);
          if (
            !roundedFactor ||
            !numbers.every((v, i) => Math.abs(roundedFactor * inputs[i] + offset - v) <= 1.01)
          ) {
            continue;
          }
          if (
            frames.some(
              (h) =>
                h.slice(0, o * 2) !== frames[0].slice(0, o * 2) ||
                h.slice((o + size) * 2) !== frames[0].slice((o + size) * 2),
            )
          ) {
            continue;
          }
          return {
            o,
            n: size,
            be: bigEndian,
            sg: signed,
            k: roundedFactor,
            q: offset,
          };
        }
      }
    }
  }
  return null;
}

/** Tabella [grezzo, valore] più corta: il valore più frequente diventa quello predefinito. */
const compactMap = (f) => {
  const n = new Map();
  f.forEach((x) => n.set(x[1], (n.get(x[1]) ?? 0) + 1));
  const [v, c] = [...n].sort((a, b) => b[1] - a[1])[0];
  return c > 8
    ? {
        m: f.filter((x) => x[1] !== v),
        f: v,
      }
    : {
        m: f,
      };
};
/* se manca il convertitore di lettura, il significato si ricava dalla scrittura dello stesso attributo o datapoint */

/** Se manca il convertitore di lettura, ricava il significato dalla scrittura. */
function decodeFromWrite(feature) {
  const toNumber = (h, be) => {
    let v = 0;
    const n = h.length / 2;
    for (let i = 0; i < n; i++) {
      v = v * 256 + parseInt(h.substr((be ? i : n - 1 - i) * 2, 2), 16);
    }
    return v;
  };
  const onlyStep = (S) => (S.length === 1 ? S[0] : null);
  const target = (s) =>
    s?.[0] === 'w' && s[4].length === 1
      ? [s[2], s[4][0][0]]
      : s?.[0] === 'c' && s[2] === 0xef00 && s[6] === 'dataRequest'
        ? [0xef00, parseInt(s[5].slice(4, 6), 16)]
        : null;
  if (feature.s?.v) {
    const choices = feature.s.v
      .map(([v, S]) => [target(onlyStep(S)), v, onlyStep(S)])
      .filter((x) => String(x[1]) !== 'TOGGLE');
    if (!choices.length || choices.some((x) => !x[0] || x[0].join() !== choices[0][0].join())) {
      return;
    }
    const m = choices.map(([a, v, s]) => [
      s[0] === 'w' ? toNumber(s[4][0][2]) : toNumber(s[5].slice(12), 1),
      v,
    ]);
    if (new Set(m.map((x) => x[0])).size === m.length) {
      return [
        ...choices[0][0],
        {
          m,
        },
      ];
    }
  }
  if (feature.s?.n) {
    const [T, , , , k, q] = feature.s.n;
    const a = target(onlyStep(T));
    if (a) {
      return [
        ...a,
        {
          k: [roundNumber((1 / k).toPrecision(6)), roundNumber((-q / k).toPrecision(6))],
        },
      ];
    }
  }
}

const stepHex = (s) => (s[0] === 'w' ? (s[4].length === 1 ? s[4][0][2] : null) : s[0] === 'c' ? s[5] : null);

const withStepHex = (s, h) => {
  const c = JSON.parse(JSON.stringify(s));
  if (c[0] === 'w') {
    c[4][0][2] = h;
  } else {
    c[5] = h;
  }
  return c;
};

/** Funzioni di un modello, con i byte per leggerle e scriverle e la formula per interpretarle. */
async function extractFeatures(raw, definition, configureSteps) {
  const fakeDevice = createFakeDevice(raw, 1);
  const fakeDevice1000 = createFakeDevice(raw, 1000);
  const device = fakeDevice.dev;
  for (const q of [fakeDevice, fakeDevice1000]) {
    try {
      await definition.onEvent?.({
        type: 'start',
        data: {
          device: q.dev,
          options: {},
          state: {},
          deviceExposesChanged() {},
        },
      });
    } catch {}
  }
  await waitForTimers();
  fakeDevice.take();
  let exposes = definition.exposes;
  try {
    if (typeof exposes === 'function') {
      exposes = exposes(device, {});
    }
  } catch {
    return null;
  }
  let endpointNames = {};
  try {
    endpointNames = definition.endpoint?.(device) ?? {};
  } catch {}
  const all = flattenExposes(exposes ?? []);
  const found = [];
  const unsupported = [];
  const properties = new Set(all.map((e) => e.property));
  const decoders = {};
  const writeConverter = (e) => {
    const c = (definition.toZigbee ?? []).find(
      (c) =>
        (!c.key || c.key.includes(e.name) || c.key.includes(e.property)) &&
        (!c.endpoints || (e.endpoint && c.endpoints.includes(e.endpoint))),
    );
    return [c, c?.key && !c.key.includes(e.name) ? e.property : e.name];
  };
  const endpointOf = (e) =>
    device.getEndpoint(
      e.endpoint != null && endpointNames[e.endpoint] != null
        ? endpointNames[e.endpoint]
        : (endpointNames.default ?? 0),
    );
  const converterMeta = (e, K, v) => ({
    message: {
      [K]: v,
    },
    device: device,
    mapped: definition,
    options: {},
    state: {},
    endpoint_name: e.endpoint,
    publish() {},
    logger: {},
    deviceExposesChanged() {},
    converterOptions: {},
  });
  const readSteps = new Map();
  const preferredAttributes = new Set(['2820/1291', '2820/1285', '2820/1288', '1794/0', '1/33', '1/32']);
  for (const x of configureSteps) {
    if (x[0] === 'r') {
      x[4].forEach((a) => preferredAttributes.add(x[2] + '/' + a[0]));
    }
  }
  for (const e of all) {
    const [c, K] = writeConverter(e);
    if (!c?.convertGet || !(e.access & 4)) {
      continue;
    }
    fakeDevice.take();
    try {
      await withTimeout(Promise.resolve(c.convertGet(endpointOf(e), K, converterMeta(e, K, ''))));
    } catch {}
    const G = mergeSteps(fakeDevice.take().filter((s) => s[0] === 'q' || s[0] === 'c'));
    if (G.length) {
      readSteps.set(e, G);
      G.forEach((g) => g[0] === 'q' && g[4].forEach((a) => preferredAttributes.add(g[2] + '/' + a)));
    }
  }
  /* lettura: quale attributo produce quale valore */
  const readConverters = (definition.fromZigbee ?? []).filter((c) =>
    [].concat(c.type).some((t) => t === 'attributeReport' || t === 'readResponse'),
  );
  const convertReading = (q, c, ep, key, v) => {
    let r;
    const pub = (feature) => {
      r = {
        ...r,
        ...feature,
      };
    };
    try {
      const feature = c.convert(
        definition,
        {
          data: {
            [key]: v,
          },
          endpoint: q.dev.getEndpoint(ep),
          device: q.dev,
          meta: {
            rawData: Buffer.alloc(8),
            frameControl: {},
          },
          groupID: 0,
          type: [].concat(c.type).find((t) => t === 'attributeReport' || t === 'readResponse'),
          cluster: c.cluster,
          linkquality: 1,
        },
        pub,
        {},
        {
          state: {},
          device: q.dev,
          deviceExposesChanged() {},
        },
      );
      if (feature && typeof feature.then !== 'function') {
        r = {
          ...r,
          ...feature,
        };
      } else {
        feature?.catch?.(() => {});
      }
    } catch {}
    return r;
  };
  const endpointIds = [...new Set([0, ...Object.values(endpointNames)])];
  const exposeByProperty = new Map(all.map((e) => [e.property, e]));
  for (const c of readConverters) {
    let cl;
    try {
      cl = fakeDevice.cc[c.cluster] ?? Zcl.Utils.getCluster(c.cluster, undefined, fakeDevice.cc);
    } catch {
      continue;
    }
    const A = Object.entries(cl.attributes ?? {})
      .map(([n, a]) => [n, a.ID, a.type])
      .filter((a) => a[2] < 0x41 || a[2] > 0x50);
    for (const x of preferredAttributes) {
      const [c1, a1] = x.split('/').map(Number);
      if (c1 === cl.ID && !A.some((a) => a[1] === a1)) {
        A.push([a1, a1, 0x21]);
      }
    }
    if (typeof c.cluster === 'string' || typeof c.cluster === 'number') {
      for (const i of [0, 1, 2, 3, 4, 5, 16]) {
        if (!A.some((a) => a[1] === i)) {
          A.push([i, i, 0x21]);
        }
      }
    }
    A.sort(
      (x, y) => preferredAttributes.has(cl.ID + '/' + y[1]) - preferredAttributes.has(cl.ID + '/' + x[1]),
    );
    for (const ep of endpointIds) {
      for (const [an, ai] of A) {
        const hit = new Set();
        for (const v of [1, 0, 100]) {
          for (const p in convertReading(fakeDevice, c, ep, an, v) ?? {}) {
            if (properties.has(p) && !decoders[p]) {
              hit.add(p);
            }
          }
        }
        for (const p of hit) {
          const e = exposeByProperty.get(p);
          if (e.type === 'numeric') {
            const X = [1, 2, 10, 50, 100, 200, 1000, 2500];
            const V = X.map((v) => convertReading(fakeDevice, c, ep, an, v)?.[p]);
            const ok = X.map((x, i) => [x, V[i]]).filter((q) => typeof q[1] === 'number' && isFinite(q[1]));
            if (/^illuminance/.test(p) && cl.ID === 0x400 && ai === 0 && V[7] <= 2) {
              decoders[p] = [
                cl.ID,
                ai,
                {
                  l: 1,
                },
              ];
              continue;
            }
            if (ok.length < 3) {
              continue;
            }
            const a = ok[0];
            const b = ok[ok.length - 1];
            const kk = roundNumber(((b[1] - a[1]) / (b[0] - a[0])).toPrecision(3));
            const q = roundNumber((b[1] - kk * b[0]).toFixed(2));
            if (!kk || !ok.every(([x, y]) => Math.abs(kk * x + q - y) <= 0.51 + Math.abs(kk) * 0.5)) {
              continue;
            }
            const v2 = convertReading(fakeDevice1000, c, ep, an, 2500)?.[p];
            decoders[p] = [
              cl.ID,
              ai,
              {
                k: [kk, Math.abs(q) < 0.51 ? 0 : q],
              },
              ...(typeof v2 === 'number' && Math.abs(v2 - V[7]) > Math.abs(V[7]) * 0.5 ? [1] : []),
            ];
          } else {
            const m = [];
            for (const v of [...Array(33).keys(), 255]) {
              const y = convertReading(fakeDevice, c, ep, an, v)?.[p];
              if (y !== undefined && y !== null && typeof y !== 'object') {
                m.push([v, y]);
              }
            }
            if (m.length && new Set(m.map((x) => x[1])).size > 1) {
              /* solo i valori previsti, il primo grezzo per ognuno e gli ambigui */
              const vals = e.type === 'enum' ? e.values : [e.value_on, e.value_off];
              const f = m.filter((x) => vals.map(String).includes(String(x[1])));
              if (f.length) {
                decoders[p] = [cl.ID, ai, compactMap(f)];
              }
            }
          }
        }
      }
    }
  }
  /* datapoint Tuya */
  for (const t of definition.meta?.tuyaDatapoints ?? []) {
    const [dp, name, cv] = t;
    if (!properties.has(name) || decoders[name] || !cv?.from) {
      continue;
    }
    const e = exposeByProperty.get(name);
    const f = (v) => {
      try {
        return cv.from(
          v,
          {
            state: {},
            device: device,
            options: {},
          },
          {},
          () => {},
          {
            data: {
              dpValues: [],
            },
            device: device,
            endpoint: device.getEndpoint(1),
          },
        );
      } catch {}
    };
    if (e.type === 'numeric') {
      const V = [1, 100, 1000].map(f);
      if (V.every((v) => typeof v === 'number' && isFinite(v))) {
        const kk = roundNumber((V[2] - V[1]) / 900);
        const q = roundNumber((V[1] - kk * 100).toFixed(2));
        if (kk && Math.abs(kk + q - V[0]) < 1.01) {
          decoders[name] = [
            0xef00,
            dp,
            {
              k: [kk, q],
            },
          ];
        }
      }
    } else {
      const vals = e.type === 'enum' ? e.values : [e.value_on, e.value_off];
      const m = [];
      for (const v of [true, false, ...Array(12).keys()]) {
        const y = f(typeof v === 'number' ? v : v);
        const n = +v;
        if (
          y != null &&
          typeof y !== 'object' &&
          vals.map(String).includes(String(y)) &&
          !m.some((x) => x[0] === n)
        ) {
          m.push([n, y]);
        }
      }
      if (m.length) {
        decoders[name] = [
          0xef00,
          dp,
          {
            m,
          },
        ];
      }
    }
  }
  for (const e of all) {
    if (['linkquality', 'action', 'update', 'last_seen'].includes(e.name)) {
      continue;
    }
    if (!['binary', 'numeric', 'enum'].includes(e.type)) {
      unsupported.push(e.property ?? e.name);
      continue;
    }
    const en = e.endpoint;
    const ent = endpointOf(e);
    const [c, K] = writeConverter(e);
    const meta = (v) => converterMeta(e, K, v);
    const feature = {
      n: e.property ?? e.name,
      ...(en
        ? {
            p: String(en),
          }
        : {}),
      t: e.type[0],
      a: e.access,
      ...(e.unit
        ? {
            u: e.unit,
          }
        : {}),
      ...(e.description
        ? {
            d: e.description,
          }
        : {}),
    };
    if (e.type === 'numeric' && (e.value_min != null || e.value_max != null || e.value_step != null)) {
      feature.r = [e.value_min ?? null, e.value_max ?? null, e.value_step ?? null];
    }
    const set = async (v) => {
      const b = fakeDevice.skip;
      fakeDevice.take();
      try {
        await withTimeout(Promise.resolve(c.convertSet(ent, K, v, meta(v))));
      } catch {
        fakeDevice.take();
        return null;
      }
      const S = fakeDevice.take();
      return S.length && fakeDevice.skip === b ? S.filter((s) => s[0] !== 'q' && s[0] !== 'b') : null;
    };
    if (readSteps.has(e)) {
      feature.g = readSteps.get(e);
    }
    if (c?.convertSet && e.access & 2) {
      if (e.type === 'numeric') {
        const lo = e.value_min ?? 1;
        const hi = e.value_max ?? Math.max(lo + 1, 200);
        const st = e.value_step || 1;
        const steps = [...new Set([hi - lo >= 4 ? 1 : st, st])];
        for (const sp of steps) {
          if (feature.s) {
            break;
          }
          const X = [
            ...new Set(
              [0, 0.13, 0.29, 0.5, 0.71, 0.9, 1].map((f) =>
                roundNumber((sp === 1 ? Math.ceil(lo) : lo) + Math.round(((hi - lo) * f) / sp) * sp),
              ),
            ),
          ]
            .filter((x) => x >= lo && x <= hi)
            .sort((a, b) => a - b);
          const R = [];
          for (const x of X) {
            R.push(await set(x));
          }
          const good = X.map((x, i) => [x, R[i]]).filter((q) => q[1]?.length);
          if (good.length >= 2) {
            /* zero può avere un significato a parte (spegnere): se rompe la forma lo si esclude */ for (const G of [
              good,
              good.slice(1),
            ]) {
              if (G.length < 2) {
                break;
              }
              const n = G[0][1].length;
              if (G.some((q) => q[1].length !== n)) {
                continue;
              }
              let j = -1;
              let okk = 1;
              for (let i = 0; i < n; i++) {
                const u = new Set(G.map((q) => JSON.stringify(q[1][i])));
                if (u.size > 1) {
                  if (j >= 0) {
                    okk = 0;
                  }
                  j = i;
                }
              }
              if (j < 0 || !okk) {
                continue;
              }
              const H = G.map((q) => stepHex(q[1][j]));
              if (H.some((h) => h == null || /\{/.test(h))) {
                break;
              }
              const z = findNumberSlot(
                G.map((q) => q[0]),
                H,
              );
              if (!z) {
                continue;
              }
              const T = G[0][1].map((s, i) =>
                i === j ? withStepHex(s, H[0].slice(0, z.o * 2) + '{N}' + H[0].slice((z.o + z.n) * 2)) : s,
              );
              feature.s = {
                n: [T, z.n, z.be, z.sg, z.k, z.q],
              };
              break;
            }
          }
        }
      } else {
        const vals =
          e.type === 'enum'
            ? e.values
            : [e.value_on, e.value_off, ...(e.value_toggle != null ? [e.value_toggle] : [])];
        const V = [];
        for (const v of vals.slice(0, 64)) {
          const S = await set(v);
          if (S?.length) {
            V.push([v, S]);
          }
        }
        if (V.length) {
          feature.s = {
            v: V,
          };
        }
      }
    }
    const iv = decoders[feature.n] ?? decodeFromWrite(feature);
    if (iv) {
      feature.x = iv;
    }
    if (feature.g || feature.s || feature.x) {
      found.push(addFeature(feature));
    } else {
      unsupported.push(feature.n);
    }
  }
  try {
    await definition.onEvent?.({
      type: 'stop',
      data: {
        ieeeAddr: '0x0',
      },
    });
  } catch {}
  return {
    out: found,
    lost: unsupported,
  };
}

let withoutExposes = 0;

const models = [];

const failures = [];

for (const f of fs
  .readdirSync(path.join(convertersDir, 'dist/devices'))
  .filter((f) => f.endsWith('.js') && f !== 'index.js')
  .sort()) {
  for (const raw of (await importFile(path.join(convertersDir, 'dist/devices', f))).definitions ?? []) {
    let d;
    try {
      d = converters.prepareDefinition(raw);
    } catch (e) {
      failures.push([raw.model, e.message]);
      continue;
    }
    let err;
    const run = async (div) => {
      const k = createFakeDevice(raw, div);
      const data = {
        device: k.dev,
        options: {},
        state: {},
        deviceExposesChanged() {},
      };
      let L = [];
      try {
        await d.onEvent?.({
          type: 'start',
          data,
        });
      } catch {}
      await waitForTimers();
      k.take(); // letture periodiche: non sono configurazione
      if (d.configure) {
        try {
          await Promise.race([
            d.configure(k.dev, coordinator, d),
            new Promise((_, r) => realSetTimeout(() => r(Error('troppo lunga')), 3000)),
          ]);
        } catch (e) {
          if (!err) {
            failures.push([d.vendor + ' ' + d.model, e.message]);
          }
          err = 1;
        }
      }
      await waitForTimers();
      L = k.take();
      for (const t of ['deviceJoined', 'deviceInterview']) {
        try {
          await d.onEvent?.({
            type: t,
            data: {
              ...data,
              status: 'successful',
            },
          });
        } catch {}
        await waitForTimers();
        L.push(...k.take().filter((s) => s[0] === 'w' || s[0] === 'c'));
      }
      let N = [];
      try {
        await d.onEvent?.({
          type: 'deviceAnnounce',
          data,
        });
      } catch {}
      await waitForTimers();
      N = k.take();
      try {
        await d.onEvent?.({
          type: 'stop',
          data: {
            ieeeAddr: '0x0',
          },
        });
      } catch {}
      return {
        k,
        L,
        N,
      };
    };
    const { k, L, N } = await run(1);
    /* seconda esecuzione con divisore 1000: le variazioni che cambiano sono in unità reali */
    if (L.some((s) => s[0] === 'r' && (s[2] === 0xb04 || s[2] === 0x702))) {
      const r = (l) => l.filter((s) => s[0] === 'r');
      const A = r(L);
      const B = r((await run(1000)).L);
      if (A.length === B.length) {
        A.forEach((s, i) =>
          s[4].forEach((a, j) => {
            if (B[i][4][j]?.[0] === a[0] && B[i][4][j][4] !== a[4]) {
              a[5] = 1;
            }
          }),
        );
      }
    }
    const S = mergeSteps(L);
    const cs = [
      ...new Set(
        k.own.map(([n, c]) => addCluster(n, c, standardNames.has(n) || standardIds.has(c.ID) ? 1 : 2)),
      ),
    ];
    const z = uniqueItems((raw.zigbeeModel ?? []).filter((x) => typeof x === 'string').map(cleanText));
    const fp = uniqueItems(
      (raw.fingerprint ?? [])
        .filter((x) => x.modelID || x.manufacturerName)
        .map((x) => [cleanText(x.modelID), cleanText(x.manufacturerName)]),
    );
    if (!z.length && !fp.length) {
      continue;
    }
    const fn = await extractFeatures(raw, d, S);
    if (!fn) {
      withoutExposes++;
    }
    models.push({
      v: d.vendor,
      m: d.model,
      d: d.description,
      h: f.slice(0, -3),
      ...(z.length
        ? {
            z,
          }
        : {}),
      ...(fp.length
        ? {
            f: fp,
          }
        : {}),
      ...(cs.length
        ? {
            k: cs,
          }
        : {}),
      ...(S.length
        ? {
            c: addStepList(S),
          }
        : {}),
      ...(N.length
        ? {
            a: addStepList(mergeSteps(N)),
          }
        : {}),
      ...(err || k.skip
        ? {
            x: 1,
          }
        : {}),
      ...(fn?.out.length
        ? {
            e: addFeatureList(fn.out),
          }
        : {}),
      ...(fn?.lost.length
        ? {
            o: [...new Set(fn.lost)],
          }
        : {}),
    });
  }
}

const typeNames = Object.fromEntries(
  Object.entries(Zcl.DataType)
    .filter(([k]) => isNaN(k))
    .map(([k, v]) => [v, k]),
);

const usedManufacturers = new Set(
  clusterTable
    .flatMap((c) => [c[3], ...c[4].map((a) => a[4] ?? 0)])
    .concat(stepLists.flat().map((s) => (s[0] === 'b' ? 0 : s[3]))),
);

const manufacturerNames = Object.fromEntries(
  Object.entries(Zcl.ManufacturerCode)
    .filter(([k, v]) => isNaN(k) && usedManufacturers.has(v))
    .map(([k, v]) => [v, k]),
);
if (models.length < 3000 || clusterTable.length < 200 || stepLists.length < 200) {
  throw Error(
    `Estrazione incompleta: ${models.length} modelli, ${clusterTable.length} cluster, ${stepLists.length} configurazioni`,
  );
}

const result = {
  formato: 1,
  fonte: {
    'zigbee-herdsman-converters': convertersPackage.version,
    'zigbee-herdsman': herdsmanVersion,
    licenza: 'MIT, Koen Kanters e altri',
  },
  tipi: typeNames,
  produttori: manufacturerNames,
  clusters: clusterTable,
  configs: stepLists,
  expo: features,
  funzioni: featureLists,
  models,
};
fs.mkdirSync(path.dirname(outputFile), {
  recursive: true,
});
fs.writeFileSync(outputFile, JSON.stringify(result));
print(
  `${outputFile}: ${models.length} modelli, ${clusterTable.length} cluster, ${stepLists.length} configurazioni diverse, ${features.length} funzioni diverse, ${(fs.statSync(outputFile).size / 1024).toFixed(0)} kB (converters ${convertersPackage.version}, herdsman ${herdsmanVersion})`,
);
if (failures.length) {
  print(`Procedure incomplete: ${failures.map((b) => b.join(': ')).join(' | ')}`);
}
process.exit(0);
