/*
 * Messaggi in arrivo da Tasmota. onMessage li riceve, handlePayload li smista, mergeDevice aggiorna il dispositivo.
 */

/** Punto di ingresso di ogni messaggio MQTT. */
function onMessage(topic, payload, retain) {
  if (topic.startsWith('tasmota/discovery/')) {
    return onDiscovery(payload);
  }
  if (app.status === 'choose') {
    for (const bridgeTopic in app.foundBridges) {
      if (topic === app.foundBridges[bridgeTopic].rx) {
        try {
          const o = JSON.parse(payload);
          if (o.ZbStatus0) {
            app.foundBridges[bridgeTopic].zb = o.ZbStatus0;
            draw();
          }
        } catch {}
      }
    }
    return;
  }
  if (topic === uiTopic()) {
    try {
      const meta = JSON.parse(payload);
      if (isObject(meta)) {
        app.meta = {
          groups: meta.groups || {},
          types: meta.types || {},
          members: meta.members || {},
        };
      }
    } catch {}
    return draw();
  }
  if (topic.startsWith(uiTopic() + '/')) {
    const subTopic = topic.slice(uiTopic().length + 1);
    let o = null;
    try {
      o = JSON.parse(payload);
    } catch {}
    if (subTopic === 'plugin') {
      app.domoticzPlugin = isObject(o) ? o : null;
    } else if (subTopic === 'scene') {
      if (!app.sceneJob) {
        onScenes(o);
      }
    } else {
      const meta = /^(sched|crono)\/(.+)$/.exec(subTopic);
      if (meta) {
        const deviceId = meta[2];
        const byDomoticz = meta[1] === 'sched';
        if (isValidSchedule(o)) {
          app.schedules[deviceId] = normalizeSchedule({
            ...o,
            by: byDomoticz ? 'd' : o.by,
          });
        } else if (app.schedules[deviceId] && (app.schedules[deviceId].by === 'd') === byDomoticz) {
          delete app.schedules[deviceId];
        }
      }
    }
    return draw();
  }
  addLog('←', topic, payload);
  if (topic === topicBase(2) + 'LWT') {
    app.lastWill = payload;
    return draw();
  }
  let o;
  try {
    o = JSON.parse(payload);
  } catch {
    return draw();
  }
  if (isObject(o)) {
    const lastSegment = topic.split('/').pop();
    try {
      handlePayload(o, topic.startsWith(topicBase(1)), retain, lastSegment);
    } catch (e) {
      console.error(e, topic, payload);
    }
  }
  draw();
}

/** Bridge trovati con la discovery di Tasmota. */
function onDiscovery(payload) {
  try {
    const info = JSON.parse(payload);
    if (!info.t || app.foundBridges[info.t]) {
      return;
    }
    const fullTopic = info.ft || '%prefix%/%topic%/';
    const makeTopic = (index) => {
      const topic = fullTopic.replace('%prefix%', info.tp[index]).replace('%topic%', info.t);
      return topic.endsWith('/') ? topic : topic + '/';
    };
    app.foundBridges[info.t] = {
      t: info.t,
      name: info.dn || info.fn?.[0] || info.t,
      ip: info.ip,
      md: info.md,
      ft: fullTopic,
      pf: info.tp.join(','),
      rx: makeTopic(1) + 'RESULT',
    };
    mqttClient.subscribe(app.foundBridges[info.t].rx, () =>
      mqttClient?.publish(makeTopic(0) + 'ZbStatus0', ''),
    );
    draw();
  } catch {}
}

/** Smista le chiavi del JSON. Per gestire una risposta nuova di Tasmota si aggiunge un case qui. */
function handlePayload(payload, stat, retain, lastSegment) {
  for (const key in payload) {
    const value = payload[key];
    if (/^Zb(Received|Info|Light)$/.test(key) && isObject(value)) {
      forEachDevice(value, key, retain);
      continue;
    }
    if (/^ZbStatus[123]$/.test(key) && Array.isArray(value)) {
      const isFullList =
        (key === 'ZbStatus1' && deviceListRequestedAt && value.length !== 1) ||
        (key === 'ZbStatus1' && deviceListRequestedAt && app.coordinator?.TotalDevices === 1);
      if (isFullList) {
        deviceListRequestedAt = 0;
        app.answered = true;
        const ids = value.map((x) => toShortAddress(x.Device));
        for (const id of app.devices.keys()) {
          if (!ids.includes(id)) {
            app.devices.delete(id);
          }
        }
      }
      value.forEach((x) => {
        const id = toShortAddress(x.Device);
        if (id && x.Device !== '0x0000') {
          mergeDevice(getOrCreateDevice(id), x, 'ZbInfo', true);
          if (key === 'ZbStatus2' && backupJob) {
            onBackupData(x);
          }
        }
      });
      continue;
    }
    if (stat && /^Zb/i.test(key) && typeof value === 'string') {
      if (value !== 'Done') {
        toast(`${key}: ${translateError(value)}`, 1);
      }
      continue;
    }
    if (stat && toShortAddress(key) && isObject(value) && 'Name' in value && !value.Device) {
      const device = app.devices.get(toShortAddress(key));
      if (device) {
        device.name = value.Name;
        if (isObject(value.Names)) {
          device.names = value.Names;
        }
      }
      continue;
    }
    switch (key) {
      case 'ZbStatus0':
        app.coordinator = value;
        app.answered = true;
        if (!value.TotalDevices) {
          app.devices.clear();
          deviceListRequestedAt = 0;
        }
        break;
      case 'ZbConfig':
        app.config = value;
        break;
      case 'ZbState':
        onZigbeeState(value);
        break;
      case 'ZbMap':
        onMapData(value);
        break;
      case 'ZbBindState': {
        const id = toShortAddress(value.Device);
        if (!id) {
          break;
        }
        const previous = value.Start > 1 && app.bindings[id] ? app.bindings[id].list : [];
        app.bindings[id] = {
          at: Date.now(),
          list: previous.concat(value.Bindings || []),
          err: value.Status ? value.StatusMessage : '',
        };
        break;
      }
      case 'ZbBind':
      case 'ZbUnbind': {
        const device = app.devices.get(toShortAddress(value.Device));
        if (device && key === 'ZbBind' && isBusy(device.id)) {
          device.lastSeen = Date.now();
          device.reachable = true;
          recordReply(device.id, 'bind', value);
          break;
        }
        toast(
          value.Status === 0
            ? `${key === 'ZbBind' ? 'Binding creato' : 'Binding rimosso'} su ${deviceLabel(device) || value.Device}`
            : `Binding non riuscito: ${value.StatusMessage}`,
          value.Status !== 0,
        );
        if (device) {
          sendUserCommand('ZbBindState', device.id);
        }
        break;
      }
      case 'ZbPing': {
        const device = app.devices.get(toShortAddress(value.Device));
        if (device) {
          device.reachable = true;
          device.lastSeen = Date.now();
          device.ieee = value.IEEEAddr || device.ieee;
          if (device.ping) {
            device.ping = 0;
            toast(`${deviceLabel(device)} risponde`);
          }
        }
        break;
      }
      case 'ZbResponse': {
        const device = app.devices.get(toShortAddress(value.Device));
        if (device) {
          device.lastSeen = Date.now();
          device.reachable = true;
          if (isBusy(device.id)) {
            recordReply(device.id, 'resp', value);
            break;
          }
        }
        if (value.Status && device && /^0201!0[123]$/.test(value.Command || '')) {
          (app.thermostatPrograms[deviceKey(device)] ??= {
            got: {},
          }).err = value.StatusMessage || 'errore ' + value.Status;
        } else if (value.Status) {
          toast(
            `${deviceLabel(device) || value.Device}: ${value.Status === 134 && /_04$/.test(value.Command || '') ? 'non ha il parametro che si voleva cambiare' : value.StatusMessage || 'errore ' + value.Status}`,
            1,
          );
        } else if (device && value.Command === '0004!04') {
          app.meta.members[deviceKey(device)] = [];
          saveMeta();
        } else if (device && /_06$/.test(value.Command || '')) {
          toast(`${deviceLabel(device)}: reporting configurato`);
        }
        break;
      }
      case 'ZbConfirm':
        if (value.Status && !app.configRun?.busy) {
          toast(`Invio non riuscito: ${value.StatusMessage}`, 1);
        }
        break;
      case 'StatusFWR':
        app.bridge.ver = value.Version;
        app.bridge.hw = value.Hardware;
        break;
      case 'StatusNET':
        app.bridge.ip = value.IPAddress;
        app.bridge.host = value.Hostname;
        break;
      case 'StatusSTS':
        app.bridge.up = value.Uptime;
        app.bridge.wifi = value.Wifi?.RSSI;
        break;
      case 'Uptime':
        app.bridge.up = value;
        break;
      case 'Wifi':
        app.bridge.wifi = value?.RSSI;
        break;
      case 'Command':
        if (stat && value === 'Unknown' && !app.answered) {
          app.error = 'Il dispositivo Tasmota risponde, ma il suo firmware non riconosce i comandi Zigbee.';
        }
        break;
      case 'StatusTIM':
        if (app.bridgeSettings) {
          app.bridgeSettings.local = value.Local;
          app.bridgeSettings.lat = Date.now();
        }
        break;
      default:
        if (onBridgeSettings(key, value, payload)) {
          break;
        }
        if (/^SetOption\d+$/.test(key)) {
          app.setOptions[key.slice(9)] = value === 'ON' || value === 1;
        }
    }
  }
  /* formati senza prefisso: SetOption100, 118 e 119 */
  if (!stat) {
    const source = lastSegment === 'ZbInfo' ? 'ZbInfo' : 'ZbReceived';
    if (toShortAddress(payload.Device)) {
      mergeDevice(getOrCreateDevice(toShortAddress(payload.Device)), payload, source, retain);
    } else if (!Object.keys(payload).some((key) => key.startsWith('Zb'))) {
      forEachDevice(payload, source, retain);
    }
  }
}

/** Traduce gli errori di Tasmota. */
const translateError = (s) =>
  ({
    'Unknown device': 'dispositivo sconosciuto',
    'Unknown source device': 'dispositivo di origine sconosciuto',
    'Invalid JSON': 'JSON non valido',
    'Zigbee not started': 'la rete Zigbee non è ancora avviata',
    'Missing endpoint': 'endpoint mancante',
    'Unknown dest device': 'destinazione sconosciuta',
    'Unknown source IEEE address': 'indirizzo IEEE di origine sconosciuto',
    'Unknown dest IEEE address': 'indirizzo IEEE di destinazione sconosciuto',
  })[s] || s;

/** Applica mergeDevice a ogni dispositivo contenuto nel messaggio. */
function forEachDevice(payload, source, retain) {
  if (toShortAddress(payload.Device)) {
    return mergeDevice(getOrCreateDevice(toShortAddress(payload.Device)), payload, source, retain);
  }
  for (const key in payload) {
    if (isObject(payload[key]) && toShortAddress(payload[key].Device || key)) {
      mergeDevice(
        getOrCreateDevice(toShortAddress(payload[key].Device || key)),
        payload[key],
        source,
        retain,
      );
    }
  }
}

/** Comandi tipici dei telecomandi. */
const REMOTE_COMMAND = /^(0005|0006|0008|0300|0102|F021|FCCC)!/i;

/** Chiavi che non sono valori da mostrare. */
const IGNORED_KEYS =
  /^(Device|Cluster|Read|ReadNames|Endpoint|Group|Endpoints|Config|Names?|IEEEAddr|ModelId|Manufacturer|Reachable|LastSeen|LastSeenEpoch|BatteryLastSeenEpoch|LinkQuality|HueEmulation|Matter|Light|ReadConfig|ConfigResponse|(Get|Add|Remove)Group.*|(Add|View|Remove|Store)Scene.*|RemoveAllScenes.*|GetSceneMembership.*|GroupId|SceneId|ScenePayload|Capacity|ZoneStatusChange|TRVWindowOpen|TuyaWindowDetection|EurotronicHostFlags|ThermostatRunningMode|ThermostatRunningState|RGBb|PressureUnit)$/;

/** Aggiorna un dispositivo con i dati ricevuti. source: ZbReceived (dal vivo) oppure ZbInfo (memoria del bridge). */
function mergeDevice(device, data, source, retain) {
  if (device.id === '0x0000') {
    app.devices.delete(device.id);
    return;
  }
  const live = source === 'ZbReceived';
  if (
    live &&
    device.wkAsk &&
    'LocalTemperature' in data &&
    'OccupiedHeatingSetpoint' in data &&
    !('SystemMode' in data) &&
    Date.now() - device.wkAsk < 15000
  ) {
    device.wkAsk = 0;
    device.noWeek = !('0201/0021' in data || '0201/0022' in data || '0201/0025' in data);
  }
  for (const k of ['0201?00', '0201!00']) {
    if (typeof data[k] === 'string') {
      onWeeklySchedule(device, data[k]);
    }
  }
  if (live) {
    if (!retain) {
      device.lastSeen = Date.now();
      device.reachable = true;
    }
    if (data.Name && !device.name && !data.Endpoint) {
      device.name = data.Name;
    } else if (data.Name && !device.name) {
      device.name = data.Name;
    }
  } else if (source === 'ZbInfo') {
    if ('Name' in data) {
      device.name = data.Name;
    }
    if (data.Names) {
      device.names = data.Names;
    }
  }
  if (data.IEEEAddr) {
    for (const x of app.devices.values()) {
      if (x !== device && x.ieee === data.IEEEAddr && !/^0x0*$/.test(x.ieee)) {
        app.devices.delete(x.id);
      }
    }
    device.ieee = data.IEEEAddr;
  }
  if (data.ModelId) {
    device.model = data.ModelId;
  }
  if (data.Manufacturer) {
    device.manufacturer = data.Manufacturer;
  }
  if (Array.isArray(data.Endpoints)) {
    device.endpoints = data.Endpoints.map(Number);
  }
  if (Array.isArray(data.Config)) {
    device.config = data.Config;
  }
  if ('Reachable' in data) {
    device.reachable = data.Reachable;
  }
  if (data.LastSeenEpoch) {
    device.lastSeen = Math.max(device.lastSeen, data.LastSeenEpoch * 1000);
  }
  if (data.LinkQuality != null) {
    device.signal = data.LinkQuality;
  }
  if (data.BatteryPercentage != null) {
    device.battery = data.BatteryPercentage;
  }
  if (live && isBusy(device.id)) {
    recordReply(device.id, 'msg', data);
    if (isObject(data.ConfigResponse)) {
      recordReply(device.id, 'cfg', data.ConfigResponse);
    }
    if (isObject(data.ReadConfig)) {
      recordReply(device.id, 'rcfg', data.ReadConfig);
    }
  }
  if (live) {
    keepRawValues(device, data);
    if (!retain) {
      answerLegrandCheck(device, data);
    }
  }
  if (isObject(data.ReadConfig)) {
    onReportConfig(device, data);
  }
  if (isObject(data.ConfigResponse)) {
    for (const value of Object.values(data.ConfigResponse)) {
      if (value?.Status) {
        device.repErr = reportError(value);
      }
    }
  }
  const joining = app.join.items[device.id];
  if (joining && data.ModelId) {
    joining.model = 1;
  }
  /* gruppi */
  let groups = null;
  const currentGroups = groupsOfDevice(device);
  const okStatus = [0, 138, 139];
  if ('GetGroup' in data) {
    let parts = data.GetGroup;
    if (typeof parts === 'string') {
      try {
        parts = JSON.parse(parts);
      } catch {
        parts = [];
      }
    }
    groups = Array.isArray(parts) ? parts.map(Number) : data.GetGroupCount ? [+parts] : [];
  }
  if ('AddGroupStatus' in data) {
    if (okStatus.includes(data.AddGroupStatus)) {
      groups = [...new Set([...currentGroups, data.AddGroup])];
    } else {
      toast(`${deviceLabel(device)}: ${data.AddGroupStatusMsg}`, 1);
    }
  }
  if ('RemoveGroupStatus' in data && okStatus.includes(data.RemoveGroupStatus)) {
    groups = currentGroups.filter((x) => x !== data.RemoveGroup);
    forgetSceneMember(device, data.RemoveGroup);
  }
  if (groups) {
    app.meta.members[deviceKey(device)] = groups;
    for (const x of groups) {
      app.meta.groups[x] ??= {
        name: '',
      };
    }
    saveMeta();
  }
  /* comandi inviati da un telecomando: non sono lo stato del dispositivo */
  const isContact = CONTACT_MODELS.test(device.model);
  if (Object.keys(data).some((k) => REMOTE_COMMAND.test(k)) && !isContact) {
    device.remote = true;
    const parts = Object.keys(data)
      .filter((k) => !IGNORED_KEYS.test(k) && !/[!<_?]/.test(k) && k !== 'BatteryPercentage')
      .map((k) =>
        k === 'Power'
          ? (['Off', 'On', 'Toggle'][+data[k]] ?? k)
          : k + (data[k] === true ? '' : ' ' + data[k]),
      );
    device.action = {
      x: parts.join(', ') || 'Comando',
      at: Date.now(),
      ep: data.Endpoint,
    };
    return;
  }
  for (const k in data) {
    if (IGNORED_KEYS.test(k) || k === 'BatteryPercentage' || /[!<?]/.test(k)) {
      continue;
    }
    let value = data[k];
    const key = device.id + '|' + k;
    if (pendingChanges.has(key)) {
      if (!live) {
        continue;
      }
      const change = pendingChanges.get(key);
      if (!change.ep || change.ep === data.Endpoint) {
        change.t.forEach(clearTimeout);
        pendingChanges.delete(key);
      }
    }
    const match = /^Power(\d+)$/.exec(k);
    if (match) {
      device.ep[+match[1]] = value;
      if (+match[1] === (device.endpoints[0] || 1)) {
        device.values.Power = value;
      }
      continue;
    }
    if (k === 'Power' && live && data.Endpoint) {
      device.ep[data.Endpoint] = value;
      if (
        device.endpoints.length > 1 &&
        data.Endpoint !== device.endpoints[0] &&
        device.config.filter((zoneCode) => zoneCode[0] === 'O').length > 1
      ) {
        continue;
      }
    }
    device.values[k] = value;
  }
  mergeThermostat(device, data);
  if (isContact && 'Power' in data && !('Contact' in data)) {
    device.values.Contact = +!!data.Power;
    delete device.values.Power;
  }
  if (('X' in data || 'Hue' in data) && !('RGB' in data)) {
    delete device.values.RGB;
  }
  const zoneStatus = data.ZoneStatus ?? data.ZoneStatusChange;
  if (typeof zoneStatus === 'number') {
    const zoneCode = device.config.map((x) => /^A[0-9A-F]{2}\.([0-9A-F])$/i.exec(x)).find(Boolean);
    const zone =
      (zoneCode && parseInt(zoneCode[1], 16)) || ZONE_TYPE[device.values.ZoneType] || (isContact ? 2 : 0);
    if (ZONE_ATTRIBUTE[zone]) {
      if (!(ZONE_ATTRIBUTE[zone] in data)) {
        device.values[ZONE_ATTRIBUTE[zone]] = zoneStatus & 1;
      }
    } else if (
      live &&
      !retain &&
      !Object.values(ZONE_ATTRIBUTE).some((k) => k in device.values) &&
      (device.zq = (device.zq || 0) + 1) < 4
    ) {
      sendCommand('ZbSend', {
        Device: device.id,
        Read: {
          ZoneType: true,
        },
      });
    }
  }
  if (
    'Temperature' in device.values &&
    ('LocalTemperature' in device.values || deviceKind(device) === 'thermostat')
  ) {
    if (!('LocalTemperature' in data)) {
      device.values.LocalTemperature = device.values.Temperature;
    }
    delete device.values.Temperature;
  }
  readMissingValues(device);
}

/**
 * I messaggi dal vivo e ZbInfo usano nomi diversi per gli stessi valori del termostato: qui si unificano.
 * i messaggi in tempo reale e ZbInfo usano nomi diversi per la stessa temperatura impostata
 */
function mergeThermostat(device, data) {
  const values = device.values;
  for (const name of ['OccupiedHeatingSetpoint', 'TuyaTempTarget', 'TempTarget']) {
    if (typeof data[name] === 'number') {
      values.TempTarget = data[name];
      if (name === 'TuyaTempTarget') {
        device.tuya = true;
      }
      if (name !== 'TempTarget') {
        delete values[name];
      }
      break;
    }
  }
  for (const name of ['PIHeatingDemand', 'ThSetpoint', 'TuyaValvePosition']) {
    if (name in data) {
      if (name !== 'ThSetpoint') {
        delete values[name];
      }
      values.ThSetpoint = data[name];
      break;
    }
  }
  const running = data['0201/0029'] ?? data.ThermostatRunningState;
  if (running != null && !isNaN(Number(running))) {
    values.Heating = Number(running) & 1;
  } else if (data.ThermostatRunningMode != null) {
    values.Heating = +(data.ThermostatRunningMode === 4);
  }
  delete values['0201/0029'];
  for (const name of ['TRVWindowOpen', 'TuyaWindowDetection']) {
    if (name in data) {
      values.WindowOpen = +!!data[name];
    }
  }
  if ('EurotronicHostFlags' in data && !('TRVWindowOpen' in data)) {
    values.WindowOpen = 0;
  }
}

/** Messaggi ZbState: avvio della rete e fasi dell'abbinamento. */
function onZigbeeState(message) {
  const id = toShortAddress(message.ShortAddr || message.Device);
  if (message.Status === 20) {
    app.join.until = 0;
  }
  if (message.Status === 21 || message.Status === 22) {
    if (app.join.until < Date.now()) {
      app.join.items = {};
    }
    app.join.until = Date.now() + 60000;
  }
  if (message.Status === 23) {
    toast('Abbinamento non avviato: ' + message.Message, 1);
  }
  if (message.Status === 0) {
    toast('Rete Zigbee avviata');
  }
  if (message.Status >= 98) {
    toast('Errore Zigbee: ' + (message.Message || message.Status), 1);
  }
  if (id && id !== '0x0000' && [30, 33, 34].includes(message.Status)) {
    const isNew = !app.devices.has(id);
    const device = getOrCreateDevice(id);
    if (message.IEEEAddr) {
      mergeDevice(
        device,
        {
          IEEEAddr: message.IEEEAddr,
        },
        'x',
        true,
      );
    }
    device.lastSeen = Date.now();
    device.reachable = true;
    if (message.Status === 30 && message.PowerSource) {
      device.mains = true;
    }
    if (message.Status === 33 && message.InClusters) {
      (device.clusters ??= {})[parseInt(message.Endpoint)] = {
        i: message.InClusters.map(Number),
        o: (message.OutClusters || []).map(Number),
      };
    }
    if (message.Status === 30 && !(app.join.until > Date.now())) {
      setTimeout(() => runReconnectSteps(device), 1500);
    }
    if (app.join.until > Date.now()) {
      const joining = (app.join.items[id] ??= {
        id,
        nu: isNew,
        step: 0,
      });
      joining.step = Math.max(joining.step, message.Status === 33 ? 2 : 1);
      if (
        message.Status === 30 &&
        Date.now() - (joining.done || 0) > 30000 &&
        !(app.configRun?.busy && app.configRun.id === id)
      ) {
        delete joining.auto;
      }
      if (message.Status === 33 && !joining.auto) {
        joining.done = Date.now();
      }
      if (message.Status === 33) {
        clearTimeout(joining.t);
        joining.t = setTimeout(() => sendCommand('ZbInfo', id), 1500);
      }
    }
  }
}
