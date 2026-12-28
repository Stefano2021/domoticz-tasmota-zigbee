/*
 * Dati di Zigbee2MQTT: cluster, attributi e procedure estratti con tools/estrai-z2m.mjs.
 * Una copia è dentro la pagina; quella aggiornata si scarica dal repository e resta nel browser (IndexedDB).
 */

/** Indirizzo dei dati aggiornati. */
const Z2M_DATA_URL =
  'https://raw.githubusercontent.com/Stefano2021/domoticz-tasmota-zigbee/main/dati/zigbee2mqtt.json';

/** Pacchetto da cui dipende la versione dei dati. */
const CONVERTERS_PACKAGE = 'zigbee-herdsman-converters';

/** Dati caricati e loro indici. */
const z2mData = {
  db: null,
  busy: '',
  err: '',
  latest: '',
  from: '',
};

/** Confronta due versioni: negativo, zero o positivo. */
const compareVersions = (a, b) => {
  const first = String(a).split('.').map(Number);
  const second = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((first[i] || 0) !== (second[i] || 0)) {
      return (first[i] || 0) - (second[i] || 0);
    }
  }
  return 0;
};

/** Controlla la struttura del file. */
const isValidZ2mData = (o) =>
  isObject(o) &&
  o.formato === 1 &&
  isObject(o.fonte) &&
  isObject(o.tipi) &&
  ['clusters', 'configs', 'models'].every((k) => Array.isArray(o[k]) && o[k].length > 100);

/** Versione dei dati. */
const z2mVersion = (o) => o?.fonte?.[CONVERTERS_PACKAGE] || '';

/** Esegue un'operazione su IndexedDB. */
function withDatabase(mode, f) {
  return new Promise((ok, no) => {
    const q = indexedDB.open('tasmota-zigbee', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('dati');
    q.onerror = () => no(q.error);
    q.onsuccess = () => {
      try {
        const t = q.result.transaction('dati', mode);
        const r = f(t.objectStore('dati'));
        t.oncomplete = () => {
          ok(r.result);
          q.result.close();
        };
        t.onerror = () => {
          no(t.error);
          q.result.close();
        };
      } catch (e) {
        no(e);
      }
    };
  });
}

/** Attiva i dati e prepara gli indici di ricerca. */
function useZ2mData(o, from) {
  z2mData.db = o;
  z2mData.from = from;
  z2mData.byId = {};
  o.clusters.forEach((c, i) => (z2mData.byId[c[0]] ??= []).push(i));
  z2mData.fp = new Map();
  z2mData.zm = new Map();
  const add = (m, k, i) => {
    const a = m.get(k);
    if (a) {
      if (!a.includes(i)) {
        a.push(i);
      }
    } else {
      m.set(k, [i]);
    }
  };
  o.models.forEach((m, i) => {
    (m.f || []).forEach(([a, b]) => add(z2mData.fp, a + '|' + b, i));
    (m.z || []).forEach((z) => add(z2mData.zm, z, i));
  });
  draw();
}

/** Legge la copia inclusa nella pagina (gzip in base64). */
async function readEmbeddedData() {
  const b = Uint8Array.from(atob($('#z2mdb').textContent.trim()), (c) => c.charCodeAt(0));
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

/** All'avvio: usa la copia più recente tra quella inclusa e quella nel browser. */
async function loadZ2mData() {
  let a = null;
  let b = null;
  try {
    b = await withDatabase('readonly', (s) => s.get('z2m'));
  } catch {}
  try {
    a = await readEmbeddedData();
  } catch (e) {
    z2mData.err =
      'Questo browser non riesce ad aprire i dati inclusi nella pagina. Aggiornalo, oppure premi “Recupera dati aggiornati”.';
  }
  if (isValidZ2mData(b) && (!a || compareVersions(z2mVersion(b), z2mVersion(a)) > 0)) {
    useZ2mData(b, 'scaricati dal repository');
  } else if (a) {
    useZ2mData(a, 'inclusi nella pagina');
  } else {
    draw();
  }
}

/** Attiva i dati e li conserva nel browser. */
async function saveZ2mData(o, from) {
  useZ2mData(o, from);
  try {
    await withDatabase('readwrite', (s) => s.put(o, 'z2m'));
  } catch {
    toast(
      'Dati caricati, ma il browser non permette di conservarli: alla prossima apertura userò quelli inclusi.',
      1,
    );
  }
}

/** Scarica i dati aggiornati da GitHub. */
async function downloadZ2mData() {
  if (z2mData.busy) {
    return;
  }
  z2mData.busy = 'Scarico i dati…';
  z2mData.err = '';
  draw();
  try {
    let o;
    try {
      const r = await fetch(Z2M_DATA_URL, {
        cache: 'no-store',
      });
      if (!r.ok) {
        throw Error('risposta ' + r.status);
      }
      o = await r.json();
    } catch (e) {
      throw Error('Dati non scaricati da GitHub (' + e.message + '). Controlla la connessione Internet.');
    }
    if (!isValidZ2mData(o)) {
      throw Error('Il file scaricato non è nel formato previsto: restano validi i dati attuali.');
    }
    const old = z2mVersion(z2mData.db);
    const c = z2mData.db ? compareVersions(z2mVersion(o), old) : 1;
    if (c >= 0) {
      await saveZ2mData(o, 'scaricati dal repository');
    }
    try {
      z2mData.latest =
        (await (await fetch('https://registry.npmjs.org/' + CONVERTERS_PACKAGE + '/latest')).json())
          .version || '';
    } catch {
      z2mData.latest = '';
    }
    toast(
      c > 0 && old
        ? `Dati aggiornati dalla versione ${old} alla ${z2mVersion(o)}`
        : c < 0
          ? 'I dati che hai sono già più recenti di quelli nel repository'
          : `Dati già aggiornati, versione ${z2mVersion(o)}`,
    );
  } catch (e) {
    z2mData.err = e.message;
    toast(e.message, 1);
  } finally {
    z2mData.busy = '';
    draw();
  }
}

/** Modelli di Zigbee2MQTT che corrispondono al dispositivo. */
function findModels(device) {
  if (!z2mData.db || !device.model) {
    return [];
  }
  const m = cleanText(device.model);
  const f = cleanText(device.manufacturer);
  const a =
    z2mData.fp.get(m + '|' + f) ||
    z2mData.fp.get('|' + f) ||
    z2mData.fp.get(m + '|') ||
    z2mData.zm.get(m) ||
    [];
  return a.map((i) => z2mData.db.models[i]);
}

/** Modello scelto, o il primo trovato. */
const currentModel = (device) => {
  const L = findModels(device);
  return L[app.modelChoice?.[deviceKey(device)] || 0] || L[0];
};

/** Cluster con quell'ID, prima quelli propri del modello. */
function clustersById(id, device) {
  if (!z2mData.db) {
    return [];
  }
  const own = ((device && currentModel(device)?.k) || [])
    .map((i) => z2mData.db.clusters[i])
    .filter((c) => c[0] === id);
  const st = (z2mData.byId[id] || []).map((i) => z2mData.db.clusters[i]).filter((c) => c[2] === 0);
  if (own.length || st.length) {
    return [...own, ...st];
  }
  const o = (z2mData.byId[id] || []).map((i) => z2mData.db.clusters[i]);
  return new Set(o.map((c) => c[1])).size === 1 ? o : [];
}

/** Nome tecnico di un cluster. */
const clusterTechName = (id, d) => clustersById(+id, d)[0]?.[1] || '';

/** Nome, tipo, accesso e produttore di un attributo. */
function attributeInfo(id, a, d, mc) {
  let r = null;
  for (const c of clustersById(id, d)) {
    for (const x of c[4]) {
      if (x[0] === a) {
        const m = x[4] ?? c[3];
        if (mc === undefined || mc === m) {
          return {
            n: x[1],
            t: x[2],
            acc: x[3],
            mc: m,
          };
        }
        r ??= {
          n: x[1],
          t: x[2],
          acc: x[3],
          mc: m,
        };
      }
    }
  }
  return r;
}

/** "0201/0012" -> [cluster, attributo]. */
const parseRawKey = (k) => {
  const match = /^([0-9A-F]{4})\/([0-9A-F]{4})/i.exec(k);
  return match ? [parseInt(match[1], 16), parseInt(match[2], 16)] : null;
};

/** Nome tecnico di "0201/0012". */
const rawKeyName = (k, d) => {
  const r = parseRawKey(k);
  return (r && attributeInfo(r[0], r[1], d)?.n) || '';
};

/** Nome di un tipo di dato Zigbee. */
const typeName = (t) => z2mData.db?.tipi[t] || '0x' + hex2(t);

/** "cluster/attributo" -> nome usato da Tasmota. */
const TASMOTA_NAME_BY_ID = {};

for (const n in TASMOTA_ATTRIBUTES) {
  TASMOTA_NAME_BY_ID[TASMOTA_ATTRIBUTES[n][0] + '/' + TASMOTA_ATTRIBUTES[n][1]] ??= n;
}
