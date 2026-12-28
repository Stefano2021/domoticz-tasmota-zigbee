/*
 * Elenco dei comandi Zigbee di Tasmota, ricavato dai suoi sorgenti:
 *   kZbCommands in xdrv_23_zigbee_A_impl.ino     -> BRIDGE_COMMANDS e OPTION_COMMANDS
 *   Z_Commands in xdrv_23_zigbee_6_0_commands.ino -> SEND_COMMANDS
 *
 * Per aggiungere un comando basta una voce qui: modulo, controllo dei campi e invio si adattano da soli.
 * La logica è in 11-comandi.js.
 *
 * Una voce di BRIDGE_COMMANDS:
 *   name      nome del comando Tasmota
 *   category  gruppo in cui compare nell'elenco
 *   text      a cosa serve
 *   fields    campi del modulo, vedi field()
 *   build     (facoltativa) valori del modulo -> parametro; senza, i valori vengono uniti da virgole
 *   suffix    (facoltativo) campo il cui valore si aggiunge al nome, come ZbStatus3
 *   danger    (facoltativo) avviso da confermare; testo, oppure funzione dei valori
 *   note      (facoltativa) limite da conoscere
 */

/**
 * Un campo del modulo. type:
 *   device     dispositivo           target    dispositivo o gruppo       endpoint  uscita del dispositivo scelto
 *   integer    numero, anche 0x...   text      testo libero               select    una delle options
 *   attribute  nome di attributo     color     colore, inviato come x,y
 */
const field = (key, label, type, extra = {}) => ({ key, label, type, ...extra });

const deviceField = field('device', 'Dispositivo', 'device', { required: true });
const optionalDeviceField = field('device', 'Dispositivo', 'device', { emptyLabel: 'Tutti' });
const endpointField = field('endpoint', 'Endpoint', 'endpoint');
const targetField = field('target', 'Destinatario', 'target', { required: true });
const startIndexField = field('index', 'Riga iniziale', 'integer', { min: 1, max: 255, hint: 'Vuoto: 1' });
const hexField = field('hex', 'Messaggio esadecimale', 'text', {
  required: true,
  pattern: /^([0-9a-f]{2})+$/i,
});
const fileField = field('file', 'File', 'text', { required: true, hint: 'Per esempio: sensore.zb' });

/** Toglie i valori vuoti in fondo e unisce gli altri con la virgola. */
function commaList(...values) {
  while (values.length && (values.at(-1) ?? '') === '') {
    values.pop();
  }
  return values.map((value) => value ?? '').join(',');
}

/** Campi "Azione" e valore, per i comandi che leggono, impostano o cancellano un testo. */
const readSetClearFields = (label) => [
  field('action', 'Azione', 'select', { options: { read: 'Leggi', set: 'Imposta', clear: 'Cancella' } }),
  field('text', label, 'text', {
    visible: (values) => values.action === 'set',
    required: true,
    maxLength: 32,
  }),
];

const ONLY_CC2530 = 'Solo per bridge con chip CC2530 e simili (ZNP).';
const ONLY_EZSP = 'Solo per bridge con chip Silicon Labs (EZSP), come Sonoff ZbBridge.';
const PAIR_AGAIN = 'Tutti i dispositivi Zigbee andranno abbinati di nuovo.';

/** Parametro JSON di ZbBind e ZbUnbind. */
function buildBinding({ device, endpoint, cluster, to, toEndpoint }) {
  const command = { Device: device, Cluster: Number(cluster) };
  if (endpoint) {
    command.Endpoint = Number(endpoint);
  }
  if (to?.startsWith('g:')) {
    command.ToGroup = Number(to.slice(2));
  } else if (to) {
    command.ToDevice = to;
    if (toEndpoint) {
      command.ToEndpoint = Number(toEndpoint);
    }
  }
  return JSON.stringify(command);
}

const bindingFields = [
  deviceField,
  endpointField,
  field('cluster', 'Cluster', 'integer', { required: true, max: 0xffff, hint: 'Per esempio 6 o 0x0006' }),
  field('to', 'Destinazione', 'target', { emptyLabel: 'Il bridge' }),
  field('toEndpoint', 'Endpoint di destinazione', 'integer', { max: 255, hint: 'Vuoto: 1' }),
];

const BRIDGE_COMMANDS = [
  /* Rete */
  {
    name: 'ZbPermitJoin',
    category: 'Rete',
    text: 'Apre o chiude l’abbinamento di nuovi dispositivi.',
    fields: [
      field('time', 'Abbinamento', 'select', {
        options: { 1: 'Aperto per 60 secondi', 0: 'Chiuso', 99: 'Aperto fino al riavvio (solo CC2530)' },
      }),
    ],
    danger: ({ time }) =>
      time === '99' &&
      'La rete resta aperta fino al riavvio del bridge: qualsiasi dispositivo vicino può entrare e ottenere la chiave di rete.',
  },
  {
    name: 'ZbStatus',
    category: 'Rete',
    text: 'Elenca i dispositivi conosciuti dal bridge.',
    suffix: 'level',
    fields: [
      field('level', 'Dettaglio', 'select', {
        options: { 0: '0 – coordinatore', 1: '1 – nomi', 2: '2 – produttore e modello', 3: '3 – cluster' },
        value: '1',
      }),
      field('device', 'Dispositivo', 'device', {
        emptyLabel: 'Tutti (solo livello 1)',
        visible: ({ level }) => level !== '0',
        requiredIf: ({ level }) => level >= '2',
      }),
    ],
    build: ({ level, device }) => (level === '0' ? '' : device),
  },
  {
    name: 'ZbInfo',
    category: 'Rete',
    text: 'Mostra tutto ciò che il bridge sa di un dispositivo, compresi gli ultimi valori.',
    fields: [optionalDeviceField],
  },
  {
    name: 'ZbMap',
    category: 'Rete',
    text: 'Chiede a un dispositivo quali altri dispositivi vede, per disegnare la mappa.',
    suffix: 'index',
    fields: [
      field('device', 'Dispositivo', 'device', { emptyLabel: 'Tutti', withCoordinator: true }),
      { ...startIndexField, visible: ({ device }) => !!device },
    ],
    build: ({ device }) => device,
  },
  {
    name: 'ZbScan',
    category: 'Rete',
    text: 'Misura i disturbi radio su ogni canale.',
    fields: [],
    note: ONLY_EZSP,
  },
  {
    name: 'ZbListen',
    category: 'Rete',
    text: 'Fa ricevere al bridge i messaggi inviati a un gruppo.',
    suffix: 'slot',
    fields: [
      field('slot', 'Posizione', 'integer', { required: true, min: 1, max: 15, value: '1' }),
      field('group', 'Gruppo', 'integer', { required: true, max: 0xffff }),
    ],
    build: ({ group }) => String(Number(group)),
    note: ONLY_EZSP,
  },
  {
    name: 'ZbConfig',
    category: 'Rete',
    text: 'Mostra la configurazione della rete. Se compili dei campi, la cambia e riavvia il bridge.',
    fields: [
      field('Channel', 'Canale', 'integer', { min: 11, max: 26 }),
      field('PanID', 'PAN ID', 'text', { pattern: /^0x[0-9a-f]{1,4}$/i, hint: 'Per esempio 0x1A63' }),
      field('ExtPanID', 'PAN ID esteso', 'text', { pattern: /^0x[0-9a-f]{1,16}$/i }),
      field('KeyL', 'Chiave di rete, parte bassa', 'text', { pattern: /^0x[0-9a-f]{1,16}$/i }),
      field('KeyH', 'Chiave di rete, parte alta', 'text', { pattern: /^0x[0-9a-f]{1,16}$/i }),
      field('TxRadio', 'Potenza radio, dBm', 'integer', { min: 1, max: 20 }),
    ],
    build({ Channel, TxRadio, ...texts }) {
      const config = Object.fromEntries(Object.entries(texts).filter(([, value]) => value));
      if (Channel) {
        config.Channel = Number(Channel);
      }
      if (TxRadio) {
        config.TxRadio = Number(TxRadio);
      }
      return Object.keys(config).length ? JSON.stringify(config) : '';
    },
    danger(values) {
      const changed = Object.keys(values).filter((key) => values[key]);
      if (!changed.length) {
        return '';
      }
      return changed.join() === 'TxRadio'
        ? 'Il bridge si riavvia per cambiare la potenza radio.'
        : `Il bridge si riavvia con una rete diversa. ${PAIR_AGAIN}`;
    },
  },
  {
    name: 'ZbReset',
    category: 'Rete',
    text: 'Riavvia la radio Zigbee, con o senza cancellazione dei dispositivi.',
    fields: [
      field('mode', 'Tipo', 'select', {
        options: { 2: '2 – riconfigura e riavvia', 1: '1 – cancella tutto e riavvia' },
        value: '2',
      }),
    ],
    danger: ({ mode }) =>
      mode === '1'
        ? `Cancella la rete e l’elenco dei dispositivi. ${PAIR_AGAIN}`
        : 'Il bridge si riavvia e riconfigura la radio Zigbee.',
  },

  /* Dispositivi */
  {
    name: 'ZbName',
    category: 'Dispositivi',
    text: 'Legge, imposta o cancella il nome di un dispositivo o di una sua uscita.',
    fields: [
      deviceField,
      ...readSetClearFields('Nome'),
      field('endpoint', 'Uscita', 'endpoint', {
        emptyLabel: 'Tutto il dispositivo',
        visible: ({ action }) => action !== 'read',
      }),
    ],
    build({ device, action, text, endpoint }) {
      if (action === 'read') {
        return device;
      }
      const name = action === 'set' ? text.replaceAll(',', ' ') : '';
      return `${device},${name}${endpoint ? ',' + endpoint : ''}`;
    },
  },
  {
    name: 'ZbPing',
    category: 'Dispositivi',
    text: 'Controlla se un dispositivo risponde. Quelli a batteria di solito dormono.',
    fields: [deviceField],
  },
  {
    name: 'ZbProbe',
    category: 'Dispositivi',
    text: 'Chiede di nuovo modello, endpoint e cluster.',
    fields: [deviceField],
  },
  {
    name: 'ZbBind',
    category: 'Dispositivi',
    text: 'Collega un dispositivo a un altro o a un gruppo, senza passare dal bridge.',
    fields: bindingFields,
    build: buildBinding,
  },
  {
    name: 'ZbUnbind',
    category: 'Dispositivi',
    text: 'Toglie un collegamento creato con ZbBind.',
    fields: bindingFields,
    build: buildBinding,
  },
  {
    name: 'ZbBindState',
    category: 'Dispositivi',
    text: 'Legge i collegamenti salvati in un dispositivo.',
    suffix: 'index',
    fields: [deviceField, startIndexField],
    build: ({ device }) => device,
  },
  {
    name: 'ZbLeave',
    category: 'Dispositivi',
    text: 'Chiede a un dispositivo di uscire dalla rete.',
    fields: [deviceField],
    danger: 'Il dispositivo esce dalla rete: per usarlo di nuovo bisogna abbinarlo.',
  },
  {
    name: 'ZbForget',
    category: 'Dispositivi',
    text: 'Toglie un dispositivo dalla memoria del bridge, senza farlo uscire dalla rete.',
    fields: [deviceField],
    danger: 'Nome, modello e valori del dispositivo vengono cancellati dal bridge.',
  },
  {
    name: 'ZbLight',
    category: 'Dispositivi',
    text: 'Legge o imposta il tipo di luce, usato anche da Alexa con l’emulazione Hue.',
    fields: [
      deviceField,
      field('kind', 'Tipo di luce', 'select', {
        options: {
          '': 'Leggi',
          0: '0 – acceso/spento',
          1: '1 – intensità',
          2: '2 – bianco regolabile',
          3: '3 – RGB',
          4: '4 – RGBW',
          5: '5 – RGB e bianco regolabile',
          '-1': '-1 – non è una luce',
        },
      }),
      { ...endpointField, visible: ({ kind }) => kind !== '' },
    ],
  },
  {
    name: 'ZbOccupancy',
    category: 'Dispositivi',
    text: 'Dopo quanto tempo un sensore di movimento torna a riposo.',
    fields: [
      deviceField,
      field('time', 'Tempo', 'select', {
        options: {
          '': 'Leggi',
          0: 'Mai, lo segnala il sensore',
          15: '15 secondi',
          30: '30 secondi',
          45: '45 secondi',
          60: '60 secondi',
          75: '75 secondi',
          90: '90 secondi',
          105: '105 secondi',
          120: '120 secondi',
          '-1': 'Predefinito (90 secondi)',
        },
      }),
    ],
  },
  {
    name: 'ZbEmulation',
    category: 'Dispositivi',
    text: 'Sceglie se mostrare il dispositivo ad Alexa (Hue) e a Matter.',
    fields: [
      deviceField,
      field('mode', 'Emulazione', 'select', {
        options: {
          255: 'Tutte',
          0: 'Nessuna',
          1: 'Attiva Hue',
          '-1': 'Disattiva Hue',
          2: 'Attiva Matter',
          '-2': 'Disattiva Matter',
        },
        value: '255',
      }),
    ],
    note: 'Richiede un firmware recente.',
  },
  {
    name: 'ZbEnroll',
    category: 'Dispositivi',
    text: 'Registra un sensore di allarme sul bridge (cluster IAS 0x0500).',
    fields: [deviceField, { ...endpointField, required: true }],
  },
  {
    name: 'ZbCIE',
    category: 'Dispositivi',
    text: 'Scrive in un sensore di allarme l’indirizzo del bridge (cluster IAS 0x0500).',
    fields: [deviceField, { ...endpointField, required: true }],
  },

  /* Memoria e file */
  {
    name: 'ZbSave',
    category: 'Memoria e file',
    text: 'Salva subito i dispositivi nella memoria del bridge. Di norma avviene da solo.',
    fields: [
      field('mode', 'Cosa salvare', 'select', {
        options: { '': 'Dispositivi', 2: 'Solo gli ultimi valori' },
      }),
    ],
  },
  {
    name: 'ZbData',
    category: 'Memoria e file',
    text: 'Esporta gli ultimi valori salvati, oppure li ripristina.',
    fields: [
      optionalDeviceField,
      field('hex', 'Dati da ripristinare', 'text', {
        visible: ({ device }) => !!device,
        pattern: hexField.pattern,
        hint: 'Vuoto: esporta',
      }),
    ],
  },
  {
    name: 'ZbRestore',
    category: 'Memoria e file',
    text: 'Rimette in memoria un dispositivo esportato con ZbStatus3 o ZbInfo. Non lo abbina di nuovo.',
    fields: [
      field('data', 'JSON o dati esadecimali', 'text', { hint: 'Vuoto: esporta tutti i dispositivi' }),
    ],
  },
  {
    name: 'ZbLoad',
    category: 'Memoria e file',
    text: 'Carica un file .zb con la definizione di un dispositivo.',
    fields: [{ ...fileField, hint: 'Per esempio sensore.zb; * li carica tutti' }],
  },
  {
    name: 'ZbUnload',
    category: 'Memoria e file',
    text: 'Scarica dalla memoria un file .zb.',
    fields: [fileField],
  },
  {
    name: 'ZbLoadDump',
    category: 'Memoria e file',
    text: 'Scrive nella console di Tasmota le definizioni caricate.',
    fields: [],
    note: 'Il risultato si vede solo nella console web di Tasmota.',
  },

  /* Diagnostica */
  {
    name: 'ZbModelId',
    category: 'Diagnostica',
    text: 'Legge, forza o cancella il modello di un dispositivo.',
    fields: [deviceField, ...readSetClearFields('Modello')],
    build: ({ device, action, text }) =>
      action === 'read' ? device : `${device},${action === 'set' ? text : ''}`,
  },
  {
    name: 'ZbEZSPSend',
    category: 'Diagnostica',
    text: 'Invia un messaggio grezzo alla radio.',
    suffix: 'level',
    fields: [
      field('level', 'Livello', 'select', {
        options: { 1: '1 – comando EZSP', 2: '2 – frame EZSP', 3: '3 – frame ASH' },
      }),
      hexField,
    ],
    build: ({ hex }) => hex,
    note: ONLY_EZSP,
    danger: 'Un messaggio sbagliato può bloccare la radio fino al riavvio.',
  },
  {
    name: 'ZbEZSPReceive',
    category: 'Diagnostica',
    text: 'Simula un messaggio ricevuto dalla radio.',
    suffix: 'level',
    fields: [
      field('level', 'Livello', 'select', {
        options: { 1: '1 – comando EZSP', 2: '2 – frame EZSP', 3: '3 – frame ASH' },
      }),
      hexField,
    ],
    build: ({ hex }) => hex,
    note: ONLY_EZSP,
  },
  {
    name: 'ZbZNPSend',
    category: 'Diagnostica',
    text: 'Invia un messaggio grezzo alla radio.',
    fields: [hexField],
    note: ONLY_CC2530,
    danger: 'Un messaggio sbagliato può bloccare la radio fino al riavvio.',
  },
  {
    name: 'ZbZNPReceive',
    category: 'Diagnostica',
    text: 'Simula un messaggio ricevuto dalla radio.',
    fields: [hexField],
    note: ONLY_CC2530,
  },
  {
    name: 'ZbAttrDump',
    category: 'Diagnostica',
    text: 'Elenca nella console gli attributi conosciuti.',
    fields: [],
    note: 'Esiste solo nei firmware compilati con ZIGBEE_DOC.',
  },
];

/** Opzioni dei messaggi: [nome, SetOption corrispondente, descrizione]. */
const OPTION_COMMANDS = [
  ['ZbNameKey', 83, 'Usa il nome al posto dell’indirizzo nei messaggi.'],
  ['ZbDeviceTopic', 89, 'Un topic per ogni dispositivo.'],
  ['ZbNoPrefix', 100, 'Toglie ZbReceived dai messaggi.'],
  ['ZbEndpointSuffix', 101, 'Aggiunge l’endpoint al nome degli attributi, per esempio Power2.'],
  ['ZbNoAutoBind', 110, 'Non configura da solo i dispositivi appena abbinati.'],
  ['ZbNameTopic', 112, 'Usa il nome nel topic, insieme a ZbDeviceTopic.'],
  ['ZbEndpointTopic', 120, 'Aggiunge l’endpoint al topic, insieme a ZbDeviceTopic.'],
  ['ZbNoAutoQuery', 116, 'Non rilegge lo stato dopo un comando.'],
  ['ZbReceivedTopic', 118, 'Mette ZbReceived nel topic al posto di SENSOR.'],
  ['ZbOmitDevice', 119, 'Toglie l’indirizzo del dispositivo dai messaggi.'],
];

/* ---------- Comandi che ZbSend invia ai dispositivi ---------- */

const percentParameter = (label) => field('a', label, 'integer', { required: true, max: 100, value: '50' });
const levelParameter = (label, value = '128') =>
  field('a', label, 'integer', { required: true, max: 254, value, hint: 'Da 0 a 254' });
const byteParameter = (key, label, value = '') =>
  field(key, label, 'integer', { required: true, max: 255, value });
const wordParameter = (key, label, value = '') =>
  field(key, label, 'integer', { required: true, max: 0xffff, value });
const choiceParameter = (label, options) => field('a', label, 'select', { options });
const groupParameter = wordParameter('a', 'Gruppo', '100');
const sceneParameters = [groupParameter, byteParameter('b', 'Scena', '1')];
const upDown = { 0: 'Su', 1: 'Giù' };
const moveDirections = { 1: 'Su', 3: 'Giù', 0: 'Ferma' };
const stepDirections = { 1: 'Su', 3: 'Giù' };

/** Per ogni cluster: [nome, comando, descrizione, parametri]. I parametri diventano "a,b,c". */
const SEND_COMMANDS = {
  0x0003: [
    ['Identify', 'Fa lampeggiare il dispositivo per riconoscerlo.', [wordParameter('a', 'Secondi', '10')]],
    ['IdentifyQuery', 'Chiede se si sta facendo riconoscere.', []],
  ],
  0x0004: [
    ['AddGroup', 'Aggiunge il dispositivo a un gruppo.', [groupParameter]],
    ['ViewGroup', 'Chiede il nome di un gruppo.', [groupParameter]],
    ['GetGroup', 'Chiede se fa parte di un gruppo.', [groupParameter]],
    ['GetAllGroups', 'Elenca i gruppi del dispositivo.', []],
    ['RemoveGroup', 'Toglie il dispositivo da un gruppo.', [groupParameter]],
    [
      'RemoveAllGroups',
      'Toglie il dispositivo da tutti i gruppi.',
      [],
      'Il dispositivo esce da tutti i gruppi e perde le loro scene.',
    ],
  ],
  0x0005: [
    ['ViewScene', 'Legge i valori di una scena.', sceneParameters],
    ['RemoveScene', 'Cancella una scena dal dispositivo.', sceneParameters],
    [
      'RemoveAllScenes',
      'Cancella tutte le scene di un gruppo.',
      [groupParameter],
      'Tutte le scene di quel gruppo vengono cancellate dal dispositivo.',
    ],
    ['RecallScene', 'Richiama una scena.', sceneParameters],
    ['GetSceneMembership', 'Elenca le scene di un gruppo.', [groupParameter]],
    [
      'ArrowClick',
      'Freccia premuta, come dal telecomando IKEA.',
      [choiceParameter('Freccia', { 0: 'Destra', 1: 'Sinistra' })],
    ],
    [
      'ArrowHold',
      'Freccia tenuta premuta, come dal telecomando IKEA.',
      [choiceParameter('Freccia', { 0: 'Destra', 1: 'Sinistra' })],
    ],
    ['ArrowRelease', 'Freccia rilasciata, come dal telecomando IKEA.', []],
  ],
  0x0006: [
    [
      'Power',
      'Accende, spegne o inverte.',
      [choiceParameter('Stato', { 1: 'Accendi', 0: 'Spegni', 2: 'Inverti' })],
    ],
    [
      'PowerOffEffect',
      'Spegne con un effetto.',
      [
        choiceParameter('Effetto', { 0: 'Dissolvenza', 1: 'Luce morente' }),
        byteParameter('b', 'Variante', '0'),
      ],
    ],
    ['PowerOnRecall', 'Accende con l’ultima scena globale.', []],
    [
      'PowerOnTimer',
      'Accende per un tempo stabilito.',
      [
        choiceParameter('Quando', { 0: 'Sempre', 1: 'Solo se è già acceso' }),
        wordParameter('b', 'Tempo acceso, decimi di secondo', '600'),
        wordParameter('c', 'Attesa dopo lo spegnimento, decimi di secondo', '0'),
      ],
    ],
    ['LidlPower', 'Comando dei prodotti Lidl.', [byteParameter('a', 'Valore', '0')]],
  ],
  0x0008: [
    ['Dimmer', 'Imposta l’intensità e accende la luce.', [levelParameter('Intensità')]],
    ['DimmerUp', 'Aumenta l’intensità del 10 %.', []],
    ['DimmerDown', 'Diminuisce l’intensità del 10 %.', []],
    ['DimmerStop', 'Ferma il cambio di intensità.', []],
    [
      'DimmerMove',
      'Cambia l’intensità finché non arriva DimmerStop.',
      [choiceParameter('Direzione', upDown)],
    ],
    ['DimmerStepUp', 'Aumenta l’intensità di un passo.', [levelParameter('Passo', '25')]],
    ['DimmerStepDown', 'Diminuisce l’intensità di un passo.', [levelParameter('Passo', '25')]],
    ['DimmerStep', 'Cambia l’intensità del 10 %.', [choiceParameter('Direzione', upDown)]],
  ],
  0x0009: [
    [
      'ResetAlarm',
      'Azzera un allarme.',
      [byteParameter('a', 'Codice allarme', '0'), wordParameter('b', 'Cluster', '0')],
    ],
    ['ResetAllAlarms', 'Azzera tutti gli allarmi.', []],
  ],
  0x0102: [
    ['ShutterOpen', 'Apre la tapparella.', []],
    ['ShutterClose', 'Chiude la tapparella.', []],
    ['ShutterStop', 'Ferma la tapparella.', []],
    ['ShutterLift', 'Porta la tapparella a una posizione.', [percentParameter('Posizione, %')]],
    ['ShutterTilt', 'Inclina le lamelle.', [percentParameter('Inclinazione, %')]],
    ['Shutter', 'Apre, chiude o ferma.', [choiceParameter('Azione', { 0: 'Apri', 1: 'Chiudi', 2: 'Ferma' })]],
  ],
  0x0300: [
    ['Hue', 'Imposta la tinta.', [levelParameter('Tinta', '0')]],
    ['Sat', 'Imposta la saturazione.', [levelParameter('Saturazione', '254')]],
    [
      'HueSat',
      'Imposta tinta e saturazione.',
      [levelParameter('Tinta', '0'), byteParameter('b', 'Saturazione', '254')],
    ],
    ['Color', 'Imposta il colore.', [field('a', 'Colore', 'color', { value: '#ff8800' })]],
    [
      'CT',
      'Imposta la temperatura del bianco.',
      [
        field('a', 'Bianco, mired', 'integer', {
          required: true,
          min: 1,
          max: 0xffff,
          value: '300',
          hint: '153 freddo, 500 caldo',
        }),
      ],
    ],
    ['HueMove', 'Cambia la tinta in continuo.', [choiceParameter('Direzione', moveDirections)]],
    ['HueStepUp', 'Aumenta la tinta di un passo.', [levelParameter('Passo', '25')]],
    ['HueStepDown', 'Diminuisce la tinta di un passo.', [levelParameter('Passo', '25')]],
    ['HueStep', 'Cambia la tinta del 10 %.', [choiceParameter('Direzione', stepDirections)]],
    ['SatMove', 'Cambia la saturazione in continuo.', [choiceParameter('Direzione', moveDirections)]],
    ['SatStep', 'Cambia la saturazione del 10 %.', [choiceParameter('Direzione', stepDirections)]],
    [
      'ColorMove',
      'Sposta il colore in continuo.',
      [wordParameter('a', 'Velocità X', '1000'), wordParameter('b', 'Velocità Y', '0')],
    ],
    [
      'ColorStep',
      'Sposta il colore di un passo.',
      [wordParameter('a', 'Passo X', '1000'), wordParameter('b', 'Passo Y', '0')],
    ],
    [
      'ColorTempMoveUp',
      'Rende il bianco più caldo, in continuo.',
      [wordParameter('a', 'Velocità, mired al secondo', '30')],
    ],
    [
      'ColorTempMoveDown',
      'Rende il bianco più freddo, in continuo.',
      [wordParameter('a', 'Velocità, mired al secondo', '30')],
    ],
    ['ColorTempMoveStop', 'Ferma il cambio del bianco.', [wordParameter('a', 'Velocità', '0')]],
    [
      'ColorTempMove',
      'Cambia il bianco in continuo.',
      [
        choiceParameter('Direzione', { 1: 'Più caldo', 3: 'Più freddo', 0: 'Ferma' }),
        wordParameter('b', 'Velocità, mired al secondo', '30'),
      ],
    ],
    ['ColorTempStepUp', 'Rende il bianco più caldo di un passo.', [wordParameter('a', 'Passo, mired', '30')]],
    [
      'ColorTempStepDown',
      'Rende il bianco più freddo di un passo.',
      [wordParameter('a', 'Passo, mired', '30')],
    ],
    [
      'ColorTempStep',
      'Cambia il bianco di un passo.',
      [
        choiceParameter('Direzione', { 1: 'Più caldo', 3: 'Più freddo' }),
        wordParameter('b', 'Passo, mired', '30'),
      ],
    ],
  ],
  0xef00: [
    ['TuyaQuery', 'Chiede a un dispositivo Tuya tutti i suoi valori.', []],
    ['TuyaMCUVersion', 'Chiede a un dispositivo Tuya la versione interna.', []],
  ],
  0xfc40: [['LegrandMode', 'Modalità dei prodotti Legrand.', [byteParameter('a', 'Modalità', '0')]]],
};

/** Titoli dei gruppi di SEND_COMMANDS. */
const SEND_CATEGORIES = {
  0x0003: 'Identificazione',
  0x0004: 'Gruppi',
  0x0005: 'Scene',
  0x0006: 'Accensione',
  0x0008: 'Intensità',
  0x0009: 'Allarmi',
  0x0102: 'Tapparelle',
  0x0300: 'Colore',
  0xef00: 'Tuya',
  0xfc40: 'Legrand',
};
