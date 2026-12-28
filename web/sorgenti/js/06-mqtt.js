/*
 * Collegamento al broker e invio dei comandi al bridge Tasmota.
 */

/** Inizio del topic: 0 = cmnd, 1 = stat, 2 = tele. */
const topicBase = (index, topic = app.connection.topic) => {
  const prefix = (app.connection.pf || 'cmnd,stat,tele').split(',')[index].trim();
  let fullTopic = (app.connection.ft || '%prefix%/%topic%/')
    .replace('%prefix%', prefix)
    .replace('%topic%', topic);
  return fullTopic.endsWith('/') ? fullTopic : fullTopic + '/';
};

/** Topic in cui la pagina conserva i propri dati (gruppi, tipi, programmi). */
const uiTopic = () => 'tasmota-zigbee-ui/' + app.connection.topic;

/** Svuota lo stato quando si cambia bridge o ci si scollega. */
function resetState() {
  app.devices.clear();
  app.foundBridges = {};
  app.bridge = {};
  app.coordinator = app.config = app.lastWill = null;
  app.setOptions = {};
  app.bindings = {};
  app.reporting = {};
  app.meta = {
    groups: {},
    types: {},
    members: {},
  };
  app.schedules = {};
  app.scenes = {};
  app.command = { id: 'ZbStatus', values: { level: '1', device: '' }, sentAt: null, sentTo: '' };
  app.sceneJob = null;
  app.drafts = {};
  app.domoticzPlugin = null;
  app.bridgeSettings = null;
  app.thermostatPrograms = {};
  app.savingSchedule = '';
  app.configRun = null;
  app.replies = [];
  app.skippedSteps = {};
  app.modelChoice = {};
  app.featureBusy = '';
  app.featureMessages = {};
  app.readingAll = '';
  app.log = [];
  app.answered = false;
  app.error = '';
  app.join = {
    until: 0,
    items: {},
  };
  app.map = {
    nodes: {},
    edges: {},
    run: 0,
    done: 0,
    total: 0,
    at: 0,
  };
  commandQueue = [];
  pendingChanges.forEach((p) => p.t.forEach(clearTimeout));
  pendingChanges.clear();
  deviceListRequestedAt = 0;
}

/** Chiude il collegamento o la demo. */
function disconnect() {
  if (mqttClient) {
    const oldClient = mqttClient;
    mqttClient = null;
    oldClient.end(true);
  }
  if (simulator) {
    simulator.stop();
    simulator = null;
  }
  app.status = 'off';
  resetState();
}

/** Si collega al broker con i dati in app.connection. */
function connect(pass) {
  disconnect();
  const connection = app.connection;
  app.status = 'connecting';
  draw();
  if (
    location.protocol === 'https:' &&
    /^ws:/.test(connection.url) &&
    !/^wss?:\/\/(localhost|127\.)/.test(connection.url)
  ) {
    app.status = 'off';
    app.error =
      'Questa pagina è aperta in HTTPS: il browser blocca i collegamenti ws:// non cifrati. Aprila come file locale o in HTTP, oppure usa wss://.';
    return draw();
  }
  try {
    mqttClient = mqtt.connect(connection.url, {
      username: connection.user || undefined,
      password: pass || undefined,
      clientId: 'zbui-' + Math.random().toString(16).slice(2, 10),
      protocolVersion: 4,
      reconnectPeriod: 4000,
      connectTimeout: 8000,
      clean: true,
    });
  } catch (e) {
    app.status = 'off';
    app.error = 'Indirizzo del broker non valido: ' + e.message;
    return draw();
  }
  const thisClient = mqttClient;
  let everConnected = false;
  thisClient.on('connect', () => {
    if (thisClient !== mqttClient) {
      return;
    }
    everConnected = true;
    app.error = '';
    app.status = connection.topic ? 'on' : 'choose';
    app.since = Date.now();
    if (connection.topic) {
      thisClient.subscribe([topicBase(1) + '#', topicBase(2) + '#', uiTopic() + '/#'], (e) => {
        if (e && thisClient === mqttClient) {
          toast('Iscrizione ai topic non riuscita: ' + e.message, 1);
        }
      });
      requestInitialData();
    } else {
      thisClient.subscribe('tasmota/discovery/+/config');
    }
    draw();
  });
  thisClient.on('message', (topic, payload, packet) => {
    if (thisClient === mqttClient) {
      onMessage(topic, payload.toString(), packet.retain);
    }
  });
  thisClient.on('error', (e) => {
    if (thisClient !== mqttClient) {
      return;
    }
    const message = String(e.message || e);
    if (/not authorized|bad user|password/i.test(message)) {
      thisClient.end(true);
      mqttClient = null;
      app.status = 'off';
      app.error = 'Il broker ha rifiutato utente o password.';
    } else {
      app.error = message;
    }
    draw();
  });
  thisClient.on('close', () => {
    if (thisClient !== mqttClient) {
      return;
    }
    app.status = 'connecting';
    if (!app.error || !everConnected) {
      app.error = everConnected
        ? 'Collegamento perso, nuovo tentativo in corso.'
        : `Nessuna risposta da ${connection.url}. Controlla indirizzo e porta, e che il broker accetti connessioni WebSocket.`;
    }
    draw();
  });
}

/** Avvia la demo con il bridge simulato. */
function startDemo() {
  disconnect();
  app.status = 'demo';
  app.lastWill = 'Online';
  app.demoTopic = app.connection.topic;
  app.connection = {
    ...app.connection,
    topic: 'zigbee_demo',
  };
  app.since = Date.now();
  simulator = createSim((channel, suffix, payload) =>
    setTimeout(
      () =>
        simulator &&
        onMessage(topicBase(channel === 'stat' ? 1 : 2) + suffix, JSON.stringify(payload), false),
      15,
    ),
  );
  requestInitialData();
  draw();
}

/** Chiede al bridge elenco dispositivi, configurazione e opzioni. */
function requestInitialData() {
  for (const [command, params] of [
    ['ZbStatus0', ''],
    ['ZbStatus', ''],
    ['ZbInfo', ''],
    ['ZbConfig', ''],
    ['Status', '2'],
    ['Status', '5'],
    ['Status', '11'],
    ...[83, 89, 100, 101, 110, 112, 116, 118, 119, 120, 125].map((option) => ['SetOption' + option, '']),
  ]) {
    sendCommand(command, params);
  }
  deviceListRequestedAt = Date.now();
  setTimeout(draw, 6500);
}

/** Mette in coda un comando Tasmota. Con first = true passa davanti agli altri. */
function sendCommand(command, params = '', first) {
  const entry = [command, isObject(params) ? JSON.stringify(params) : String(params)];
  if (first) {
    commandQueue.unshift(entry);
  } else {
    commandQueue.push(entry);
  }
  if (!queueTimer) {
    processQueue();
  }
}

/** Invia il prossimo comando della coda, uno ogni 110 ms per non sovraccaricare il bridge. */
function processQueue() {
  const entry = commandQueue.shift();
  if (!entry) {
    queueTimer = null;
    return;
  }
  const topic = topicBase(0) + entry[0];
  if (simulator) {
    simulator.handle(entry[0], entry[1]);
  } else if (mqttClient?.connected) {
    mqttClient.publish(topic, entry[1]);
  } else {
    commandQueue = [];
    queueTimer = null;
    toast('Non collegato al broker: comando non inviato.', 1);
    return;
  }
  addLog('→', topic, entry[1]);
  queueTimer = setTimeout(processQueue, 110);
}

/** Comando richiesto dall'utente: ha la precedenza sulle letture automatiche. */
const sendUserCommand = (command, params) => sendCommand(command, params, 1);

/** Timer che raggruppa i salvataggi ravvicinati. */
let saveMetaTimer;

/** Salva sul broker gruppi, tipi e appartenenze. */
function saveMeta() {
  clearTimeout(saveMetaTimer);
  saveMetaTimer = setTimeout(() => {
    if (mqttClient?.connected && app.connection.topic) {
      mqttClient.publish(uiTopic(), JSON.stringify(app.meta), {
        retain: true,
      });
    }
  }, 300);
  draw();
}

/** Aggiunge una riga al log; le chiavi di rete vengono nascoste. */
function addLog(dir, topic, payload) {
  if (app.pause) {
    return;
  }
  app.log.unshift({
    n: ++addLog.n,
    at: new Date(),
    dir,
    t: topic,
    p: payload.replace(/("Key[LH]":")[^"]*/g, '$1••••'),
  });
  if (app.log.length > 500) {
    app.log.length = 500;
  }
}

addLog.n = 0;
