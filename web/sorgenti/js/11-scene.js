/*
 * Scene Zigbee.
 *
 * Una scena è un insieme di valori (acceso, intensità, colore, posizione) che ogni dispositivo conserva
 * nella propria memoria. Appartiene a un gruppo e si richiama con un solo comando, quindi tutti i
 * dispositivi cambiano insieme, anche se questa pagina è chiusa.
 * I dispositivi che non hanno il cluster delle scene (0x0005) ricevono gli stessi valori dalla pagina.
 *
 * app.scenes: { "<gruppo>-<ID>": { name, group, id, transition, members: { <IEEE>: { status, values } } } }
 *   status: una chiave di SCENE_STATUS     values: { Power, Dimmer, X, Y, CT, Position }, solo quelli presenti
 * I nomi non esistono nei dispositivi: l'elenco è salvato sul broker, nel topic .../scene con retain.
 */

/** Esito per ogni dispositivo: [colore, testo]. */
const SCENE_STATUS = {
  ok: ['ok', 'Salvata nel dispositivo'],
  unsupported: ['warn', 'Non ha le scene: i valori li invia la pagina'],
  full: ['warn', 'Memoria piena: i valori li invia la pagina'],
  silent: ['bad', 'Nessuna risposta: i valori li invia la pagina'],
  error: ['bad', 'Rifiutata: i valori li invia la pagina'],
};

/** Comandi del cluster 0x0005: [codice, nome che Tasmota usa nella risposta]. */
const SCENE_COMMANDS = {
  add: [0x00, 'AddScene'],
  view: [0x01, 'ViewScene'],
  remove: [0x02, 'RemoveScene'],
  store: [0x04, 'StoreScene'],
  list: [0x06, 'GetSceneMembership'],
};

/** Codici di errore Zigbee che interessano le scene. */
const ZCL_INVALID_FIELD = 133; // di solito: il dispositivo non fa parte del gruppo
const ZCL_NO_SPACE = 137;
const ZCL_NOT_FOUND = 139;

const sceneKey = (group, id) => `${group}-${id}`;

/** Scene in ordine di gruppo e di ID. */
const sceneList = () => Object.values(app.scenes).sort((a, b) => a.group - b.group || a.id - b.id);

const groupName = (group) => app.meta.groups[group]?.name || 'Gruppo ' + group;

/** Dispositivi di un gruppo che possono stare in una scena. */
const sceneCandidates = (group) =>
  deviceList()
    .filter((device) => groupsOfDevice(device).includes(+group) && hasSceneValues(device))
    .sort((a, b) => deviceLabel(a).localeCompare(deviceLabel(b)));

/** Vero se il dispositivo ha qualcosa da ricordare: un'uscita o una tapparella. */
function hasSceneValues(device) {
  const can = capabilities(device);
  return can.endpoints.length > 0 || can.shutter;
}

/** Endpoint che riceve i comandi: lo stesso con cui Tasmota aggiunge il dispositivo ai gruppi, cioè il primo. */
const sceneEndpoint = (device) => device.endpoints[0] || 1;

/** Primo ID libero in un gruppo (1-255). */
function freeSceneId(group) {
  let id = 1;
  while (app.scenes[sceneKey(group, id)]) {
    id++;
  }
  return id;
}

/* ---------- Dati ricevuti e salvati sul broker ---------- */

/** Elenco arrivato dal broker: si tengono solo le scene con una struttura valida. */
function onScenes(data) {
  app.scenes = {};
  for (const scene of Object.values(isObject(data) ? data : {})) {
    const group = Number(scene?.group);
    const id = Number(scene?.id);
    if (group > 0 && group <= 0xfff7 && id > 0 && id <= 255 && isObject(scene.members)) {
      app.scenes[sceneKey(group, id)] = {
        name: String(scene.name || 'Scena ' + id),
        group,
        id,
        transition: Number(scene.transition) || 0,
        members: scene.members,
      };
    }
  }
}

/** Salva l'elenco sul broker. */
function publishScenes() {
  if (mqttClient?.connected && app.connection.topic) {
    mqttClient.publish(uiTopic() + '/scene', JSON.stringify(app.scenes), { retain: true, qos: 1 });
  }
  draw();
}

/** Un dispositivo uscito dal gruppo perde anche le scene di quel gruppo. */
function forgetSceneMember(device, group) {
  let changed = false;
  for (const scene of sceneList()) {
    if (scene.group === +group && scene.members[deviceKey(device)]) {
      delete scene.members[deviceKey(device)];
      changed = true;
    }
  }
  if (changed) {
    publishScenes();
  }
}

/** Gruppo eliminato: le sue scene non esistono più. */
function forgetGroupScenes(group) {
  const scenes = sceneList().filter((scene) => scene.group === +group);
  scenes.forEach((scene) => delete app.scenes[sceneKey(scene.group, scene.id)]);
  if (scenes.length) {
    publishScenes();
  }
}

/* ---------- Valori di una scena e loro codifica ---------- */

/** Colore x/y (0-65535) di un bianco in mired: le scene Zigbee conservano il bianco come colore. */
function miredToXy(mired) {
  const t = 1e6 / mired;
  const x =
    t < 4000
      ? -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.17991
      : -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.24039;
  let y;
  if (t < 2222) {
    y = -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683;
  } else if (t < 4000) {
    y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867;
  } else {
    y = 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  }
  return [Math.round(x * 65535), Math.round(y * 65535)];
}

/** Valori che il dispositivo ha in questo momento. */
function currentSceneValues(device) {
  const can = capabilities(device);
  const { Dimmer, X, Y, CT, ColorMode, CurrentPositionLiftPercentage } = device.values;
  const values = {};
  if (can.endpoints.length) {
    values.Power = isOn(device, can.endpoints[0]) ? 1 : 0;
  }
  if (can.dim && Dimmer != null) {
    values.Dimmer = Dimmer;
  }
  const isWhite = can.ct && CT > 0 && (!can.color || ColorMode === 2);
  if (isWhite) {
    values.CT = CT;
  } else if (can.color && X != null && Y != null) {
    values.X = X;
    values.Y = Y;
  }
  if (can.shutter) {
    values.Position = CurrentPositionLiftPercentage ?? 0;
  }
  return values;
}

/** Valori nel formato di AddScene: per ogni cluster ID, lunghezza e dati. */
function encodeSceneValues(values) {
  const fields = [];
  const add = (cluster, data) =>
    fields.push(littleEndian(cluster, 2) + littleEndian(data.length / 2, 1) + data);
  if (values.Power != null) {
    add(0x0006, littleEndian(values.Power, 1));
  }
  if (values.Dimmer != null) {
    add(0x0008, littleEndian(values.Dimmer, 1));
  }
  const xy = values.CT != null ? miredToXy(values.CT) : values.X != null ? [values.X, values.Y] : null;
  if (xy) {
    add(0x0300, littleEndian(xy[0], 2) + littleEndian(xy[1], 2));
  }
  if (values.Position != null) {
    add(0x0102, littleEndian(values.Position, 1));
  }
  return fields.join('');
}

/** Contenuto di una scena letto con ViewScene: { transition, values }; null se i dati non sono completi. */
function decodeScene(hex) {
  const bytes = (String(hex).match(/../g) || []).map((x) => parseInt(x, 16));
  const word = (position) => bytes[position] | (bytes[position + 1] << 8);
  if (bytes.length < 3) {
    return null;
  }
  const values = {};
  let position = 3 + (bytes[2] === 0xff ? 0 : bytes[2]); // durata (2 byte), lunghezza del nome, nome
  while (position + 3 <= bytes.length) {
    const cluster = word(position);
    const length = bytes[position + 2];
    const start = position + 3;
    if (start + length > bytes.length) {
      return null;
    }
    if (cluster === 0x0006 && length) {
      values.Power = bytes[start] ? 1 : 0;
    } else if (cluster === 0x0008 && length) {
      values.Dimmer = bytes[start];
    } else if (cluster === 0x0102 && length) {
      values.Position = bytes[start];
    } else if (cluster === 0x0300 && length >= 4) {
      values.X = word(start);
      values.Y = word(start + 2);
    }
    position = start + length;
  }
  return { transition: word(0), values };
}

/** Valori in parole: "Acceso, 50 %". */
function sceneValuesText(values = {}) {
  const parts = [];
  if (values.Power != null) {
    parts.push(values.Power ? 'Acceso' : 'Spento');
  }
  if (values.Power !== 0) {
    if (values.Dimmer != null) {
      parts.push(formatAttribute('Dimmer', values.Dimmer));
    }
    if (values.CT != null) {
      parts.push('bianco ' + formatAttribute('CT', values.CT));
    } else if (values.X != null) {
      parts.push('colore');
    }
  }
  if (values.Position != null) {
    parts.push('posizione ' + values.Position + ' %');
  }
  return parts.join(', ') || 'Valori non letti';
}

/* ---------- Dialogo con i dispositivi ---------- */

/**
 * Invia un comando delle scene e aspetta la risposta, con un secondo tentativo.
 * Restituisce { status, data }: status è il codice Zigbee (0 = riuscito), null se non risponde.
 */
async function sceneRequest(device, command, hexData) {
  const [commandId, replyName] = SCENE_COMMANDS[command];
  const rawCommand = '0005!' + hex2(commandId);
  const word = (hex) => parseInt(hex.slice(2, 4) + hex.slice(0, 2), 16);
  const group = word(hexData);
  const scene = hexData.length > 4 ? parseInt(hexData.slice(4, 6), 16) : undefined;
  // una risposta in ritardo può riguardare un'altra scena: si controllano gruppo e ID
  const isSameScene = (reply) =>
    (reply.GroupId ?? group) === group && (scene === undefined || (reply.SceneId ?? scene) === scene);
  app.featureBusy = device.id; // da qui le risposte del dispositivo finiscono in app.replies
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      app.replies = [];
      const findReply = () =>
        app.replies.find((reply) => {
          if (reply.id !== device.id) {
            return false;
          }
          return reply.k === 'msg'
            ? replyName + 'Status' in reply.v && isSameScene(reply.v)
            : reply.k === 'resp' && String(reply.v.Command).toUpperCase() === rawCommand;
        });
      sendRaw(device, sceneEndpoint(device), 0x0005, 0, '!', commandId, hexData);
      await waitUntil(findReply, 5000);
      const reply = findReply();
      if (reply) {
        const status = reply.k === 'msg' ? reply.v[replyName + 'Status'] : reply.v.Status;
        return { status, data: reply.v.ScenePayload };
      }
    }
    return { status: null };
  } finally {
    app.featureBusy = '';
  }
}

/** Legge dal dispositivo i valori di una scena; null se non li fornisce. */
async function viewScene(device, group, id) {
  const reply = await sceneRequest(device, 'view', littleEndian(group, 2) + littleEndian(id, 1));
  const scene = reply.status === 0 ? decodeScene(reply.data) : null;
  return scene && Object.keys(scene.values).length ? scene : null;
}

/** Chiave di SCENE_STATUS per una risposta. */
function sceneStatus(status) {
  if (status === 0) {
    return 'ok';
  }
  if (status === null) {
    return 'silent';
  }
  if (status === ZCL_NO_SPACE) {
    return 'full';
  }
  return [129, 130, 195].includes(status) ? 'unsupported' : 'error';
}

/**
 * Scrive una scena in un dispositivo e la rilegge. Restituisce { status, values }.
 * Senza values il dispositivo memorizza il suo stato attuale.
 */
async function writeSceneToDevice(device, scene, values) {
  const target = littleEndian(scene.group, 2) + littleEndian(scene.id, 1);
  const write = async () => {
    if (!values) {
      return sceneRequest(device, 'store', target);
    }
    // si toglie prima quella vecchia: alcuni dispositivi altrimenti mescolano i valori
    const removed = await sceneRequest(device, 'remove', target);
    if (![0, ZCL_NOT_FOUND, ZCL_INVALID_FIELD].includes(removed.status)) {
      return removed;
    }
    const noName = '00';
    const data = target + littleEndian(scene.transition, 2) + noName + encodeSceneValues(values);
    return sceneRequest(device, 'add', data);
  };
  let reply = await write();
  if (reply.status === ZCL_INVALID_FIELD) {
    zbSend(device, { Send: { AddGroup: scene.group } });
    await sleep(1000);
    reply = await write();
  }
  const member = { status: sceneStatus(reply.status), values: values || currentSceneValues(device) };
  if (member.status === 'ok' && !values) {
    const stored = await viewScene(device, scene.group, scene.id);
    if (stored) {
      const { CT } = member.values; // il dispositivo restituisce il bianco come colore: si tiene la forma leggibile
      member.values = CT != null ? { ...stored.values, X: undefined, Y: undefined, CT } : stored.values;
    }
  }
  return member;
}

/** Vero se un'altra operazione sta usando le risposte dei dispositivi; in quel caso avvisa. */
function isSceneBlocked() {
  if (app.sceneJob || app.featureBusy || app.configRun?.busy) {
    toast('Attendi la fine dell’operazione in corso.', 1);
    return true;
  }
  if (!simulator && !mqttClient?.connected) {
    toast('Non collegato al broker: comando non inviato.', 1);
    return true;
  }
  return false;
}

/**
 * Salva una scena nei dispositivi.
 * chosenValues: { <IEEE>: valori }, oppure null per memorizzare lo stato attuale di tutto il gruppo.
 */
async function saveScene(scene, chosenValues) {
  if (isSceneBlocked()) {
    return;
  }
  const key = sceneKey(scene.group, scene.id);
  const previous = app.scenes[key]?.members || {};
  const candidates = sceneCandidates(scene.group);
  const members = {};
  app.sceneJob = { key, text: 'Salvataggio…' };
  draw();
  try {
    for (const [index, device] of candidates.entries()) {
      const ieee = deviceKey(device);
      app.sceneJob.text = `${deviceLabel(device)} (${index + 1} di ${candidates.length})`;
      draw();
      if (chosenValues && !chosenValues[ieee]) {
        if (previous[ieee]?.status === 'ok') {
          await sceneRequest(device, 'remove', littleEndian(scene.group, 2) + littleEndian(scene.id, 1));
        }
        continue;
      }
      members[ieee] = await writeSceneToDevice(device, scene, chosenValues?.[ieee]);
    }
    app.scenes[key] = { ...scene, members };
    publishScenes();
    const saved = Object.values(members).filter((member) => member.status === 'ok').length;
    const total = Object.keys(members).length;
    toast(
      saved === total
        ? `Scena “${scene.name}” salvata in ${total === 1 ? '1 dispositivo' : total + ' dispositivi'}`
        : `Scena “${scene.name}”: salvata in ${saved} dispositivi su ${total}, agli altri invierà i valori la pagina`,
      saved === 0,
    );
  } finally {
    app.sceneJob = null;
    draw();
  }
}

/** Valori inviati uno per uno, per i dispositivi che non hanno la scena in memoria. */
function sendSceneValues(device, values) {
  const send = (command) => zbSend(device, { Send: command }, sceneEndpoint(device));
  if (values.Power != null) {
    send({ Power: values.Power });
  }
  if (values.Power !== 0) {
    if (values.Dimmer != null) {
      send({ Dimmer: values.Dimmer });
    }
    if (values.CT != null) {
      send({ CT: values.CT });
    } else if (values.X != null) {
      send({ Color: `${values.X},${values.Y}` });
    }
  }
  if (values.Position != null) {
    send({ ShutterLift: values.Position });
  }
}

/** Parametri di ZbSend che richiamano la scena in tutto il gruppo. */
const recallParams = (scene) => ({
  Group: scene.group,
  Send: { RecallScene: `${scene.group},${scene.id}` },
});

/** Dispositivi di una scena: [dispositivo, { status, values }]. Quelli non più in rete sono esclusi. */
const sceneMembers = (scene) =>
  Object.entries(scene.members)
    .map(([ieee, member]) => [findByKey(ieee), member])
    .filter(([device]) => device);

/** Richiama una scena, poi rilegge lo stato dei dispositivi. */
function recallScene(scene) {
  const members = sceneMembers(scene);
  if (members.some(([, member]) => member.status === 'ok')) {
    sendUserCommand('ZbSend', recallParams(scene));
  }
  members
    .filter(([, member]) => member.status !== 'ok')
    .forEach(([device, member]) => sendSceneValues(device, member.values));
  toast(`Scena “${scene.name}” richiamata`);
  const topic = app.connection.topic;
  const hasShutter = members.some(([, member]) => member.values.Position != null);
  setTimeout(
    () => {
      if (topic === app.connection.topic) {
        members.forEach(([device]) => readSceneState(device));
      }
    },
    scene.transition * 1000 + (hasShutter ? 12000 : 2500),
  );
}

/** Rilegge i valori che una scena può aver cambiato. */
function readSceneState(device) {
  const can = capabilities(device);
  const names = [
    ...(can.endpoints.length ? ['Power'] : []),
    ...(can.dim ? ['Dimmer'] : []),
    ...(can.color ? ['X', 'Y', 'CT', 'ColorMode'] : can.ct ? ['CT'] : []),
    ...(can.shutter ? ['CurrentPositionLiftPercentage'] : []),
  ];
  // una lettura per cluster: Tasmota non accetta attributi di cluster diversi nello stesso comando
  const byCluster = [['Power'], ['Dimmer'], ['X', 'Y', 'CT', 'ColorMode'], ['CurrentPositionLiftPercentage']];
  for (const cluster of byCluster) {
    const wanted = cluster.filter((name) => names.includes(name));
    if (wanted.length) {
      sendCommand('ZbSend', { Device: device.id, Read: Object.fromEntries(wanted.map((n) => [n, true])) });
    }
  }
}

/** Elimina una scena dai dispositivi e dall'elenco. */
function deleteScene(scene) {
  for (const [device, member] of sceneMembers(scene)) {
    if (member.status === 'ok') {
      zbSend(device, { Send: { RemoveScene: `${scene.group},${scene.id}` } }, sceneEndpoint(device));
    }
  }
  delete app.scenes[sceneKey(scene.group, scene.id)];
  publishScenes();
}

/** Cerca nei dispositivi le scene esistenti, anche quelle create da altri programmi. */
async function readScenesFromDevices() {
  if (isSceneBlocked()) {
    return;
  }
  const pairs = Object.keys(app.meta.groups).flatMap((group) =>
    sceneCandidates(group).map((device) => [+group, device]),
  );
  if (!pairs.length) {
    return toast('Nessun dispositivo nei gruppi: crea prima un gruppo.', 1);
  }
  const found = new Set();
  let silent = 0;
  try {
    for (const [index, [group, device]] of pairs.entries()) {
      app.sceneJob = { key: '', text: `${deviceLabel(device)} (${index + 1} di ${pairs.length})` };
      draw();
      const reply = await sceneRequest(device, 'list', littleEndian(group, 2));
      if (reply.status === null) {
        silent++;
      }
      if (reply.status !== 0) {
        continue;
      }
      const [count = 0, ...ids] = (String(reply.data || '').match(/../g) || []).map((x) => parseInt(x, 16));
      const present = ids.slice(0, count === 0xff ? 0 : count).filter((id) => id > 0);
      const ieee = deviceKey(device);
      for (const scene of sceneList()) {
        if (scene.group === group && scene.members[ieee]?.status === 'ok' && !present.includes(scene.id)) {
          delete scene.members[ieee]; // cancellata da qualcun altro
        }
      }
      for (const id of present) {
        const content = await viewScene(device, group, id);
        const scene = (app.scenes[sceneKey(group, id)] ??= {
          name: 'Scena ' + id,
          group,
          id,
          transition: content?.transition || 0,
          members: {},
        });
        const known = scene.members[ieee];
        scene.members[ieee] = {
          status: 'ok',
          values: known?.values.CT != null ? known.values : content?.values || known?.values || {},
        };
        found.add(sceneKey(group, id));
      }
    }
    publishScenes();
    toast(
      `Lettura completata: ${found.size === 1 ? '1 scena trovata' : found.size + ' scene trovate'} nei dispositivi${silent ? `, ${silent} senza risposta` : ''}`,
      silent === pairs.length,
    );
  } finally {
    app.sceneJob = null;
    draw();
  }
}

/* ---------- Modifica: finestra "scene" ---------- */

/** Prepara la finestra per una scena nuova, o per modificarne una. */
function openSceneEditor(scene, group = Object.keys(app.meta.groups)[0]) {
  app.sceneDraft = scene
    ? { ...scene, isNew: false, manual: true, chosen: {} }
    : {
        name: '',
        group: +group,
        id: freeSceneId(group),
        transition: 0,
        isNew: true,
        manual: false,
        chosen: {},
      };
  fillSceneDraft(scene);
  openDialog('scene');
}

/** Valori di partenza per ogni dispositivo del gruppo: quelli della scena, o quelli attuali. */
function fillSceneDraft(scene) {
  const draft = app.sceneDraft;
  draft.chosen = {};
  for (const device of sceneCandidates(draft.group)) {
    const ieee = deviceKey(device);
    const saved = scene?.members[ieee];
    const values = { ...currentSceneValues(device), ...saved?.values };
    if (saved?.values.X != null) {
      delete values.CT;
    }
    draft.chosen[ieee] = { include: !scene || !!saved, values };
  }
}

/** Cambia un campo della scena in modifica; ieee è vuoto per i campi generali. */
function changeSceneDraft(field, value, ieee) {
  const draft = app.sceneDraft;
  if (!ieee) {
    if (field === 'source') {
      draft.manual = value === 'manual';
    } else {
      draft[field] = value;
    }
    if (field === 'group') {
      draft.id = freeSceneId(value);
      fillSceneDraft(null);
    }
  } else if (field === 'include') {
    draft.chosen[ieee].include = value;
  } else {
    const { values } = draft.chosen[ieee];
    if (field === 'color') {
      [values.X, values.Y] = rgbToXy(value);
      delete values.CT;
    } else {
      values[field] = value;
      if (field === 'CT') {
        delete values.X;
        delete values.Y;
      }
    }
  }
  draw();
}

/** Conferma della finestra: controlla i dati e salva. */
function submitSceneDraft() {
  const { name, group, id, transition, manual, chosen } = app.sceneDraft;
  if (!name.trim()) {
    return toast('Scrivi il nome della scena.', 1);
  }
  if (id > 255) {
    return toast('Questo gruppo ha già 255 scene.', 1);
  }
  const included = Object.entries(chosen).filter(([, member]) => member.include);
  if (!included.length) {
    return toast('Scegli almeno un dispositivo.', 1);
  }
  const values = manual ? Object.fromEntries(included.map(([ieee, member]) => [ieee, member.values])) : null;
  closeDialog();
  saveScene({ name: name.trim(), group, id, transition: manual ? transition : 0 }, values);
}

/** Campi per scegliere i valori di un dispositivo. */
function sceneValueFields(device, values) {
  const can = capabilities(device);
  const attributes = (field) =>
    `data-live="1" data-ch="sceneValue" data-d="${deviceKey(device)}" data-n="${field}" aria-label="${escapeHtml(deviceLabel(device))}"`;
  const labelUpdater = { Dimmer: 'pct', CT: 'k', Position: 'p' }; // nomi in inputActions
  const slider = (title, field, min, max, value, sliderClass = '') =>
    `<div class="ctl"><span>${title}</span>
      <input type="range" class="${sliderClass}" min="${min}" max="${max}" value="${value}" data-in="${labelUpdater[field]}" ${attributes(field)}>
      <span class="v num">${escapeHtml(field === 'Position' ? value + ' %' : formatAttribute(field, value))}</span></div>`;
  const rows = [];
  if (can.endpoints.length) {
    rows.push(
      `<label class="c"><input type="checkbox" class="sw" role="switch" ${values.Power ? 'checked' : ''} ${attributes('Power')}> ${values.Power ? 'Acceso' : 'Spento'}${can.endpoints.length > 1 ? ' <span class="sm mut">solo la prima uscita</span>' : ''}</label>`,
    );
  }
  if (values.Power !== 0) {
    if (can.dim) {
      rows.push(slider('Intensità', 'Dimmer', 1, 254, values.Dimmer || 254));
    }
    if (can.ct) {
      rows.push(slider('Bianco', 'CT', 153, 500, values.CT ?? 350, 'ct'));
    }
    if (can.color) {
      const color = values.X != null ? stateToRgb(values) : '#ffffff';
      rows.push(
        `<div class="ctl"><span>Colore</span><input type="color" value="${color}" ${attributes('color')}><span class="sm mut">${values.CT != null ? 'usa il bianco' : ''}</span></div>`,
      );
    }
  }
  if (can.shutter) {
    rows.push(slider('Posizione', 'Position', 0, 100, values.Position ?? 0));
  }
  return rows.join('');
}

/** Quadratino del colore di una scena; vuoto se la luce è spenta, bianca o senza colore. */
const sceneSwatch = ({ Power, X, Y, CT } = {}) =>
  Power === 0 || X == null || CT != null
    ? ''
    : ` <span class="swatch" style="background:${escapeHtml(stateToRgb({ X, Y }))}"></span>`;

/** Finestra per creare o modificare una scena. */
function sceneDialog() {
  const draft = app.sceneDraft;
  const devices = sceneCandidates(draft.group);
  const groups = Object.fromEntries(Object.keys(app.meta.groups).map((group) => [group, groupName(group)]));
  const sources = { state: 'Memorizza lo stato attuale dei dispositivi', manual: 'Li scelgo io' };
  const field = (name) => `data-live="1" data-ch="sceneField" data-n="${name}"`;
  const deviceRows = devices.map((device) => {
    const { include, values } = draft.chosen[deviceKey(device)] || { include: false, values: {} };
    return `<div class="scene-device" data-k="${device.id}">
      <label class="c"><input type="checkbox" data-live="1" data-ch="sceneValue" data-n="include" data-d="${deviceKey(device)}" ${include ? 'checked' : ''}> <b>${escapeHtml(deviceLabel(device))}</b></label>
      ${include ? sceneValueFields(device, values) : ''}</div>`;
  });
  return `<form data-f="scene" style="display:grid;gap:16px">
    <h2>${draft.isNew ? 'Nuova scena' : 'Modifica scena'}</h2>
    <label class="f">Nome<input type="text" name="sceneName" maxlength="40" value="${escapeHtml(draft.name)}" ${field('name')} required autofocus></label>
    ${
      draft.isNew
        ? `<label class="f">Gruppo<select ${field('group')}>${optionsHtml(groups, draft.group)}</select></label>
           <label class="f">Valori<select ${field('source')}>${optionsHtml(sources, draft.manual ? 'manual' : 'state')}</select></label>`
        : `<p class="mut">${escapeHtml(groupName(draft.group))}</p>`
    }
    ${
      !devices.length
        ? '<p class="note warn">Il gruppo non ha luci, prese o tapparelle. Aggiungile dalla pagina Gruppi.</p>'
        : draft.manual
          ? `<label class="f">Durata del passaggio, in secondi<input type="number" min="0" max="600" value="${draft.transition}" ${field('transition')}></label>${deviceRows.join('')}`
          : `<p class="sm mut">Prima regola le luci come le vuoi, poi salva. La scena comprenderà: ${escapeHtml(devices.map(deviceLabel).join(', '))}.</p>`
    }
    ${dialogFooter(`<button class="btn p" ${devices.length ? '' : 'disabled'}>Salva scena</button>`)}</form>`;
}

/* ---------- Pagina ---------- */

/** Scheda di una scena. */
function sceneCard(scene) {
  const key = sceneKey(scene.group, scene.id);
  const members = sceneMembers(scene);
  const job = app.sceneJob?.key === key ? app.sceneJob : null;
  const disabled = app.sceneJob ? 'disabled' : '';
  const missing = sceneCandidates(scene.group).filter((device) => !scene.members[deviceKey(device)]);
  const rows = members.map(([device, member]) => {
    const [color, text] = SCENE_STATUS[member.status] || SCENE_STATUS.error;
    return `<div><span><a href="#/d/${device.id}">${escapeHtml(deviceLabel(device))}</a><br>
      <span class="sm ${color}">${text}</span></span><b class="sm">${escapeHtml(sceneValuesText(member.values))}${sceneSwatch(member.values)}</b></div>`;
  });
  return `<article class="card" data-k="s${key}">
    <div class="row sp" style="flex-wrap:nowrap">
      <h2>${escapeHtml(scene.name)} <span class="mut sm">${escapeHtml(groupName(scene.group))}, scena ${scene.id}</span></h2>
      <div class="row" style="flex-wrap:nowrap;gap:6px">
        <button class="btn ic" data-a="sceneEdit" data-n="${key}" aria-label="Modifica scena" title="Modifica" ${disabled}>${icon('edit')}</button>
        <button class="btn ic d" data-a="sceneDelete" data-n="${key}" aria-label="Elimina scena" title="Elimina" ${disabled}>${icon('trash')}</button>
      </div>
    </div>
    <div class="row">
      <button class="btn p" data-a="sceneRecall" data-n="${key}" ${members.length ? disabled : 'disabled'}>Richiama</button>
      <button class="btn" data-a="sceneStore" data-n="${key}" ${disabled}>Salva lo stato attuale</button>
    </div>
    ${job ? `<p class="sm mut" role="status">${escapeHtml(job.text)}</p>` : ''}
    <div class="vals">${rows.join('') || '<p class="mut">Nessun dispositivo ha questa scena.</p>'}</div>
    ${missing.length ? `<p class="sm mut">Nel gruppo ma non nella scena: ${escapeHtml(missing.map(deviceLabel).join(', '))}</p>` : ''}
    <details data-k="cmd"><summary>Comando Tasmota</summary><code>ZbSend ${escapeHtml(JSON.stringify(recallParams(scene)))}</code>
      ${members.some(([, member]) => member.status !== 'ok') ? '<p class="sm mut">Non agisce sui dispositivi che non hanno la scena in memoria.</p>' : ''}</details>
  </article>`;
}

/** Pagina "Scene". */
function scenesPage() {
  const scenes = sceneList();
  const hasGroups = Object.keys(app.meta.groups).length > 0;
  const disabled = app.sceneJob ? 'disabled' : '';
  const intro = `<div class="row sp"><h1>Scene</h1><div class="row">
      <button class="btn" data-a="sceneRead" ${hasGroups ? disabled : 'disabled'}>Leggi le scene dai dispositivi</button>
      <button class="btn p" data-a="sceneNew" ${hasGroups ? disabled : 'disabled'}>Nuova scena</button></div></div>
    ${app.sceneJob && !scenes.some((s) => sceneKey(s.group, s.id) === app.sceneJob.key) ? `<p class="note" role="status">${escapeHtml(app.sceneJob.text)}</p>` : ''}`;
  if (!hasGroups) {
    return (
      intro +
      emptyMessage(
        'Serve un gruppo',
        'Una scena vale per i dispositivi di un gruppo. Crea il gruppo, aggiungi le luci, poi torna qui.',
        '<a class="btn p" href="#/gruppi">Vai ai gruppi</a>',
      )
    );
  }
  if (!scenes.length) {
    return (
      intro +
      emptyMessage(
        'Nessuna scena',
        'Regola le luci come le vuoi e salva lo stato in una scena, oppure leggi quelle già presenti nei dispositivi.',
      )
    );
  }
  return `${intro}<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr))">${scenes.map(sceneCard).join('')}</div>`;
}
