/*
 * Stato dell'applicazione. Tutto quello che la pagina mostra parte da qui: si cambia lo stato, poi si chiama draw().
 */

/** Stato completo; i campi sono descritti in docs/ARCHITETTURA.md. */
const app = {
  connection: {
    url: '',
    user: '',
    topic: '',
    ft: '%prefix%/%topic%/',
    pf: 'cmnd,stat,tele',
    ...storage.get('conn', {}),
  },
  status: 'off',
  error: '',
  lastWill: null,
  answered: false,
  since: 0,
  bridge: {},
  coordinator: null,
  config: null,
  setOptions: {},
  devices: new Map(),
  foundBridges: {},
  meta: {
    groups: {},
    types: {},
    members: {},
  },
  bindings: {},
  reporting: {},
  schedules: {},
  scenes: {},
  command: { id: 'ZbStatus', values: { level: '1', device: '' }, sentAt: null, sentTo: '' },
  commandSearch: '',
  sceneDraft: null,
  sceneJob: null,
  featureBusy: '',
  replies: [],
  drafts: {},
  domoticzPlugin: null,
  bridgeSettings: null,
  thermostatPrograms: {},
  savingSchedule: '',
  brush: 2,
  log: [],
  pause: false,
  join: {
    until: 0,
    items: {},
  },
  map: {
    nodes: {},
    edges: {},
    run: 0,
    done: 0,
    total: 0,
    at: 0,
  },
  modal: null,
  search: '',
  kind: '',
  sort: ['name', 1],
  logSearch: '',
  showKeys: false,
  theme: storage.get('theme', ''),
};

/** Collegamento MQTT attivo, o null. */
let mqttClient = null;

/** Bridge simulato della demo, o null. */
let simulator = null;

/** Comandi in attesa di invio: [comando, parametri]. */
let commandQueue = [];

/** Timer che distanzia i comandi in coda. */
let queueTimer = null;

/** Modifiche mostrate subito e non ancora confermate dal dispositivo. */
let pendingChanges = new Map();

/** Quando è stato chiesto l'elenco completo dei dispositivi; 0 se è già arrivato. */
let deviceListRequestedAt = 0;

/** Backup in corso, o null. */
let backupJob = null;
