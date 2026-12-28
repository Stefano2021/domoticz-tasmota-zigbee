/*
 * Pagina "Comandi": invia qualsiasi comando Zigbee di Tasmota con un modulo guidato.
 * L'elenco dei comandi è in 11-comandi-elenco.js.
 *
 * app.command: { id, values, sentAt, sentTo }
 *   id      comando scelto, chiave di TASMOTA_COMMANDS      values  { campo: testo }
 *   sentAt  numero della riga di log all'ultimo invio       sentTo  dispositivo a cui è stato inviato
 */

const ATTRIBUTES_HINT = 'Nome, oppure cluster/attributo: 0006/4003';

/** Oggetto di partenza di ZbSend: destinatario, endpoint e codice produttore. */
function sendTarget({ target, endpoint, manufacturer }) {
  const isGroup = target.startsWith('g:');
  return {
    ...(isGroup ? { Group: Number(target.slice(2)) } : { Device: target }),
    ...(!isGroup && endpoint ? { Endpoint: Number(endpoint) } : {}),
    ...(manufacturer ? { Manuf: Number(manufacturer) } : {}),
  };
}

const sendEndpointField = { ...endpointField, visible: ({ target }) => !target?.startsWith('g:') };
const manufacturerField = field('manufacturer', 'Codice produttore', 'integer', {
  max: 0xffff,
  hint: 'Di solito vuoto',
});

/** Comandi con nome, come {"Send":{"Power":1}}. */
function namedSendCommands() {
  return Object.entries(SEND_COMMANDS).flatMap(([cluster, commands]) =>
    commands.map(([sendName, text, parameters, danger]) => ({
      id: 'send-' + sendName,
      name: 'ZbSend',
      title: sendName,
      category: 'Invio: ' + SEND_CATEGORIES[cluster],
      text,
      danger,
      cluster: Number(cluster),
      fields: [targetField, sendEndpointField, ...parameters],
      build(values) {
        const list = parameters.map(({ key, type }) =>
          type === 'color' ? rgbToXy(values[key]).join() : Number(values[key]),
        );
        const value = list.length === 0 ? true : list.length === 1 ? list[0] : list.join();
        return JSON.stringify({ ...sendTarget(values), Send: { [sendName]: value } });
      },
    })),
  );
}

/** Nomi separati da virgole. */
const splitNames = (text) =>
  text
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);

/** Letture: nomi, oppure numeri "cluster/attributo", che Tasmota vuole in una forma diversa. */
function buildRead(action, values) {
  const names = splitNames(values.attributes);
  const ids = names.map((name) => /^(?:0x)?([0-9a-f]{1,4})\/(?:0x)?([0-9a-f]{1,4})$/i.exec(name));
  if (ids.every(Boolean)) {
    const clusters = new Set(ids.map((id) => parseInt(id[1], 16)));
    if (clusters.size > 1) {
      throw new Error('Gli attributi devono essere dello stesso cluster.');
    }
    return JSON.stringify({
      ...sendTarget(values),
      Cluster: [...clusters][0],
      [action]: ids.map((id) => parseInt(id[2], 16)),
    });
  }
  if (ids.some(Boolean)) {
    throw new Error('Usa solo nomi o solo numeri cluster/attributo.');
  }
  return JSON.stringify({
    ...sendTarget(values),
    [action]: Object.fromEntries(names.map((name) => [name, true])),
  });
}

/** Valore scritto dall'utente: numero o vero/falso se possibile, altrimenti testo. */
function parseAttributeValue(text) {
  if (/^0x[0-9a-f]+$/i.test(text)) {
    return Number(text);
  }
  return /^(-?\d+(\.\d+)?|true|false)$/.test(text) ? JSON.parse(text) : text;
}

const attributeField = field('attribute', 'Attributo', 'attribute', {
  required: true,
  hint: ATTRIBUTES_HINT,
});
const attributesField = field('attributes', 'Attributi', 'attribute', {
  required: true,
  hint: ATTRIBUTES_HINT + '. Più di uno: separati da virgola',
});
const sendFields = (...fields) => [targetField, sendEndpointField, ...fields, manufacturerField];

/** Comando di ZbSend che assegna un valore a un attributo. */
const valueCommand = (action, title, text, danger) => ({
  id: 'attribute-' + action,
  name: 'ZbSend',
  title,
  category: 'Attributi',
  text,
  danger,
  fields: sendFields(attributeField, field('value', 'Valore', 'text', { required: true })),
  build: (values) =>
    JSON.stringify({
      ...sendTarget(values),
      [action]: { [values.attribute.trim()]: parseAttributeValue(values.value.trim()) },
    }),
});

/** Letture, scritture e reporting degli attributi. */
const ATTRIBUTE_COMMANDS = [
  {
    id: 'attribute-Read',
    name: 'ZbSend',
    title: 'Read',
    category: 'Attributi',
    text: 'Legge uno o più attributi dello stesso cluster.',
    fields: sendFields(attributesField),
    build: (values) => buildRead('Read', values),
  },
  valueCommand('Write', 'Write', 'Scrive un attributo nel dispositivo.'),
  {
    id: 'attribute-ReadConfig',
    name: 'ZbSend',
    title: 'ReadConfig',
    category: 'Attributi',
    text: 'Legge ogni quanto il dispositivo invia un attributo (reporting).',
    fields: sendFields(attributesField),
    build: (values) => buildRead('ReadConfig', values),
  },
  {
    id: 'attribute-Config',
    name: 'ZbSend',
    title: 'Config',
    category: 'Attributi',
    text: 'Imposta ogni quanto il dispositivo invia un attributo (reporting).',
    fields: sendFields(
      attributeField,
      field('min', 'Intervallo minimo, secondi', 'integer', { required: true, max: 0xffff, value: '30' }),
      field('max', 'Intervallo massimo, secondi', 'integer', {
        required: true,
        max: 0xffff,
        value: '3600',
        hint: '65535: disattiva',
      }),
      field('change', 'Variazione minima', 'text', {
        pattern: /^\d+(\.\d+)?$/,
        hint: 'Solo per valori numerici',
      }),
    ),
    build: (values) =>
      JSON.stringify({
        ...sendTarget(values),
        Config: {
          [values.attribute.trim()]: {
            MinInterval: Number(values.min),
            MaxInterval: Number(values.max),
            ...(values.change ? { ReportableChange: Number(values.change) } : {}),
          },
        },
      }),
  },
  valueCommand('Report', 'Report', 'Invia al dispositivo un valore, come farebbe un sensore.'),
  valueCommand('Response', 'Response', 'Risponde a una lettura fatta dal dispositivo.'),
];

/** Messaggio Zigbee qualsiasi, come "0006!02/". */
const RAW_COMMAND = {
  id: 'send-raw',
  name: 'ZbSend',
  title: 'Messaggio grezzo',
  category: 'Comandi liberi',
  text: 'Invia un comando di qualsiasi cluster, anche se Tasmota non gli ha dato un nome.',
  fields: sendFields(
    field('cluster', 'Cluster', 'integer', { required: true, max: 0xffff, hint: 'Per esempio 0x0006' }),
    field('kind', 'Tipo', 'select', {
      options: {
        '!': 'Comando del cluster',
        _: 'Comando generale',
        '?': 'Comando del cluster, come risposta',
        '^': 'Comando generale, come risposta',
      },
      value: '!',
    }),
    field('command', 'Numero del comando', 'integer', { required: true, max: 255 }),
    field('hex', 'Dati esadecimali', 'text', { pattern: /^([0-9a-f]{2})*$/i }),
  ),
  build: (values) =>
    JSON.stringify({
      ...sendTarget(values),
      Send: `${hex4(Number(values.cluster))}${values.kind}${hex2(Number(values.command))}/${values.hex || ''}`,
    }),
};

/** Riga di comando scritta a mano. */
const FREE_COMMAND = {
  id: 'free',
  name: '',
  title: 'Comando a mano',
  category: 'Comandi liberi',
  text: 'Invia un comando Tasmota scritto da te, come nella console.',
  fields: [
    field('command', 'Comando', 'text', { required: true, pattern: /^\w+$/, hint: 'Per esempio ZbStatus2' }),
    field('parameter', 'Parametro', 'text'),
  ],
  commandName: ({ command }) => command,
  build: ({ parameter }) => parameter || '',
};

/** Opzioni 0/1 dei messaggi. */
const optionCommands = () =>
  OPTION_COMMANDS.map(([name, option, text]) => ({
    name,
    option,
    category: 'Opzioni dei messaggi',
    text: `${text} Corrisponde a SetOption${option}.`,
    fields: [
      field('state', 'Valore', 'select', { options: { '': 'Leggi', 1: '1 – attiva', 0: '0 – disattiva' } }),
    ],
    danger: ({ state }) =>
      state && 'Cambia i messaggi anche per Domoticz, Home Assistant e le altre integrazioni.',
  }));

/** Tutti i comandi, per id. */
const TASMOTA_COMMANDS = Object.fromEntries(
  [
    ...BRIDGE_COMMANDS,
    ...namedSendCommands(),
    ...ATTRIBUTE_COMMANDS,
    ...optionCommands(),
    RAW_COMMAND,
    FREE_COMMAND,
  ].map((command) => [command.id || command.name, { title: command.name, ...command }]),
);

/* ---------- Dal modulo al comando ---------- */

/** Campi che si vedono con i valori attuali. */
const visibleFields = (definition, values) =>
  definition.fields.filter((item) => !item.visible || item.visible(values));

/** Sceglie un comando e prepara i valori iniziali; il dispositivo già scelto resta. */
function selectCommand(id) {
  const previous = app.command.values;
  const values = {};
  for (const item of TASMOTA_COMMANDS[id].fields) {
    values[item.key] = item.value ?? (item.type === 'select' ? firstOption(item.options) : '');
  }
  const lastTarget = previous.target || previous.device || '';
  if ('target' in values) {
    values.target = lastTarget;
  }
  if ('device' in values && !lastTarget.startsWith('g:')) {
    values.device = lastTarget;
  }
  app.command = { ...app.command, id, values };
}

/** Prima voce di un menu; '' ha la precedenza perché JavaScript mette per primi i numeri. */
const firstOption = (options) => ('' in options ? '' : Object.keys(options)[0]);

/** Errore in un campo, oppure ''. */
function fieldError(item, values) {
  const text = String(values[item.key] ?? '').trim();
  if (!text) {
    return item.required || item.requiredIf?.(values) ? `Compila il campo “${item.label}”.` : '';
  }
  if (item.type === 'integer') {
    const number = Number(text);
    const min = item.min ?? 0;
    if (!Number.isInteger(number) || number < min || number > item.max) {
      return `“${item.label}”: numero da ${min} a ${item.max}.`;
    }
  }
  if (item.pattern && !item.pattern.test(text)) {
    return `“${item.label}”: formato non valido.`;
  }
  return '';
}

/** Comando pronto: { command, parameter, danger }, oppure { error }. */
function buildCommand({ id, values }) {
  const definition = TASMOTA_COMMANDS[id];
  const fields = visibleFields(definition, values);
  const error = fields.map((item) => fieldError(item, values)).find(Boolean);
  if (error) {
    return { error };
  }
  const used = Object.fromEntries(fields.map((item) => [item.key, String(values[item.key] ?? '').trim()]));
  try {
    const parameter = definition.build
      ? definition.build(used)
      : commaList(...fields.map((item) => used[item.key]));
    const command = definition.commandName?.(used) ?? definition.name + (used[definition.suffix] || '');
    const { danger } = definition;
    return { command, parameter, danger: typeof danger === 'function' ? danger(used) : danger };
  } catch (exception) {
    return { error: exception.message };
  }
}

/** Invia il comando scelto; confirmed = l'utente ha già accettato l'avviso. */
function sendSelectedCommand(confirmed) {
  const { command, parameter, danger, error } = buildCommand(app.command);
  if (error) {
    return toast(error, 1);
  }
  if (danger && !confirmed) {
    return openDialog('commandConfirm', { text: danger, line: `${command} ${parameter}`.trim() });
  }
  if (!simulator && !mqttClient?.connected) {
    return toast('Non collegato al broker: comando non inviato.', 1);
  }
  const { target, device } = app.command.values;
  app.command.sentAt = addLog.n;
  app.command.sentTo = target || device || '';
  sendUserCommand(command, parameter);
  const { option } = TASMOTA_COMMANDS[app.command.id];
  if (option) {
    sendCommand('SetOption' + option); // aggiorna anche la pagina Impostazioni
  }
}

/** Righe di log dall'ultimo invio, senza i messaggi degli altri dispositivi. */
function commandReplies() {
  const { sentAt, sentTo } = app.command;
  if (sentAt == null) {
    return [];
  }
  const isOther = (line) => /ZbReceived/.test(line.p) && /^0x/.test(sentTo) && !line.p.includes(sentTo);
  return app.log
    .filter((line) => line.n > sentAt && !isOther(line))
    .reverse()
    .slice(0, 40);
}

/* ---------- Pagina ---------- */

/** Menu dei dispositivi, con i gruppi quando il campo li accetta. */
function targetSelect(item, value, attributes) {
  const option = (key, label) =>
    `<option value="${escapeHtml(key)}" ${key === value ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  const devices = deviceList()
    .sort((a, b) => deviceLabel(a).localeCompare(deviceLabel(b)))
    .map((device) => option(device.id, deviceLabel(device)));
  const groups =
    item.type === 'target'
      ? Object.keys(app.meta.groups).map((group) => option('g:' + group, `${groupName(group)} (${group})`))
      : [];
  return `<select ${attributes}>${option('', item.emptyLabel || 'Scegli…')}
    ${item.withCoordinator ? option('0x0000', 'Il bridge') : ''}
    <optgroup label="Dispositivi">${devices.join('')}</optgroup>
    ${groups.length ? `<optgroup label="Gruppi">${groups.join('')}</optgroup>` : ''}</select>`;
}

/** Un campo del modulo. */
function commandField(item, values) {
  const value = String(values[item.key] ?? '');
  // niente name="...": un campo chiamato "attributes" nasconderebbe form.attributes e bloccherebbe updateHtml
  const attributes = `data-live="1" data-n="${item.key}"`;
  const onChange = `${attributes} data-ch="commandField"`;
  let control;
  if (item.type === 'device' || item.type === 'target') {
    control = targetSelect(item, value, onChange);
  } else if (item.type === 'endpoint') {
    const endpoints = app.devices.get(values.target || values.device)?.endpoints || [];
    const options = Object.fromEntries(endpoints.map((endpoint) => [endpoint, endpoint]));
    control = `<select ${onChange}><option value="">${item.emptyLabel || (item.required ? 'Scegli…' : 'Automatico')}</option>${optionsHtml(options, value)}</select>`;
  } else if (item.type === 'select') {
    // la voce vuota va scritta per prima: optionsHtml metterebbe prima le chiavi numeriche
    const { '': empty = '', ...others } = item.options;
    control = `<select ${onChange}>${empty && `<option value="">${escapeHtml(empty)}</option>`}${optionsHtml(others, value)}</select>`;
  } else {
    const type = item.type === 'color' ? 'color' : 'text';
    const list = item.type === 'attribute' ? 'list="attribute-names"' : '';
    control = `<input type="${type}" value="${escapeHtml(value)}" data-in="commandField" ${attributes} ${list} ${item.maxLength ? `maxlength="${item.maxLength}"` : ''} autocomplete="off" autocapitalize="off" spellcheck="false">`;
  }
  return `<label class="f" data-k="${item.key}">${item.label}${control}${item.hint ? `<span class="hint">${escapeHtml(item.hint)}</span>` : ''}</label>`;
}

/** Avviso quando il dispositivo non dichiara il cluster del comando. */
function missingClusterNote(definition, { target }) {
  const inputs = Object.values(app.devices.get(target)?.clusters || {}).flatMap((cluster) => cluster.i || []);
  return definition.cluster != null && inputs.length && !inputs.map(Number).includes(definition.cluster)
    ? `<p class="note">Questo dispositivo non dichiara il cluster 0x${hex4(definition.cluster)}: probabilmente ignorerà il comando.</p>`
    : '';
}

/** Modulo del comando scelto, con anteprima e risposte. */
function commandPanel() {
  const { id, values, sentAt } = app.command;
  const definition = TASMOTA_COMMANDS[id];
  const built = buildCommand(app.command);
  const replies = commandReplies();
  const names = definition.fields.some((item) => item.type === 'attribute')
    ? `<datalist id="attribute-names">${Object.keys(TASMOTA_ATTRIBUTES)
        .map((name) => `<option value="${name}"></option>`)
        .join('')}</datalist>`
    : '';
  return `<div class="command-main" data-k="main">
    <form class="panel" data-f="command" data-k="form-${id}">
      <div><h2>${escapeHtml(definition.title)}</h2><p class="mut">${escapeHtml(definition.text)}</p></div>
      ${definition.note ? `<p class="note">${escapeHtml(definition.note)}</p>` : ''}
      <div class="fg" style="align-items:start">${visibleFields(definition, values)
        .map((item) => commandField(item, values))
        .join('')}</div>${names}
      ${missingClusterNote(definition, values)}
      <div class="command-line">${built.error ? `<span class="mut">${escapeHtml(built.error)}</span>` : `<code>${escapeHtml(`${built.command} ${built.parameter}`)}</code>`}</div>
      <div><button class="btn p">Invia</button></div>
    </form>
    ${
      sentAt == null
        ? ''
        : `<section data-k="replies" style="display:grid;gap:8px"><h2>Risposte</h2>${
            app.pause
              ? '<p class="note">Il log è in pausa: riprendilo dalla pagina Log per vedere le risposte.</p>'
              : `<div class="log">${replies
                  .map(
                    (line) =>
                      `<div data-k="r${line.n}"><span class="mut">${line.at.toLocaleTimeString(locale())}</span><span class="${line.dir === '→' ? 'warn' : 'ok'}">${line.dir}</span><span>${escapeHtml(line.dir === '→' ? line.t.split('/').pop() + ' ' + line.p : line.p)}${line.p === '{"Command":"Unknown"}' ? '<br><span class="bad">Questo firmware non conosce il comando.</span>' : ''}</span></div>`,
                  )
                  .join('')}</div>`
          }</section>`
    }</div>`;
}

/** Elenco dei comandi, filtrato dalla ricerca. */
function commandMenu() {
  const search = app.commandSearch.trim().toLowerCase();
  const categories = {};
  for (const [id, definition] of Object.entries(TASMOTA_COMMANDS)) {
    const text = `${definition.name} ${definition.title} ${definition.category} ${definition.text}`;
    if (text.toLowerCase().includes(search)) {
      (categories[definition.category] ??= []).push([id, definition]);
    }
  }
  const groups = Object.entries(categories).map(
    ([category, commands]) =>
      `<div data-k="${escapeHtml(category)}"><h3>${escapeHtml(category)}</h3>${commands
        .map(
          ([id, definition]) =>
            `<button type="button" data-k="${id}" data-a="commandSelect" data-n="${id}" ${id === app.command.id ? 'aria-current="true"' : ''}><b>${escapeHtml(definition.title)}</b><span class="sm mut">${escapeHtml(definition.text)}</span></button>`,
        )
        .join('')}</div>`,
  );
  return `<div class="command-menu" data-k="menu"><input type="search" placeholder="Cerca un comando" aria-label="Cerca un comando" data-in="commandSearch" value="${escapeHtml(app.commandSearch)}">
    <div class="command-list">${groups.join('') || '<p class="mut">Nessun comando trovato.</p>'}</div></div>`;
}

/** Pagina "Comandi". */
function commandsPage() {
  return `<h1>Comandi</h1><div class="command-page">${commandMenu()}${commandPanel()}</div>`;
}
