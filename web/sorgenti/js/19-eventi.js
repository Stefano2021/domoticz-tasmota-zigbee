/*
 * Risposte alle azioni dell'utente. Nell'HTML: data-a = clic, data-ch = valore cambiato, data-in = valore in movimento,
 * data-f = modulo inviato. Il valore dell'attributo è il nome della funzione qui sotto.
 */

/** Dispositivo con quell'indirizzo. */
const deviceOf = (id) => app.devices.get(id);

/** Apre una finestra. */
const openDialog = (t, x = {}) => {
  app.modal = {
    t,
    ...x,
  };
  draw();
};

/** Chiude la finestra. */
const closeDialog = () => {
  app.modal = null;
  draw();
};

/** Clic: data-a="nome". */
const clickActions = {
  theme() {
    const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
    app.theme = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = app.theme;
    storage.set('theme', app.theme);
  },
  demo: startDemo,
  logout() {
    const t = app.demoTopic;
    disconnect();
    if (t != null) {
      app.connection.topic = t;
      app.demoTopic = null;
    }
    closeDialog();
  },
  close: closeDialog,
  pick(element) {
    const f = app.foundBridges[element.dataset.v];
    Object.assign(app.connection, {
      topic: f.t,
      ft: f.ft,
      pf: f.pf,
    });
    const { url, user, topic, ft: connection, pf } = app.connection;
    storage.set('conn', {
      url,
      user,
      topic,
      ft: connection,
      pf,
    });
    connect(clickActions.pass);
  },
  reload() {
    deviceListRequestedAt = Date.now();
    sendCommand('ZbStatus0');
    sendCommand('ZbStatus');
    sendCommand('ZbInfo');
    toast('Elenco richiesto al bridge');
  },
  sort(element) {
    const k = element.dataset.v;
    app.sort = [k, app.sort[0] === k ? -app.sort[1] : 1];
  },
  clear() {
    app.search = app.kind = '';
    const i = $('[data-in=q]');
    if (i) {
      i.value = '';
    }
  },
  join() {
    if (!joinSecondsLeft()) {
      sendUserCommand('ZbPermitJoin', '1');
    }
    openDialog('join');
  },
  joinoff() {
    sendUserCommand('ZbPermitJoin', '0');
    app.join.until = 0;
  },
  rename: (element) =>
    openDialog('rename', {
      d: element.dataset.d,
    }),
  remove: (element) =>
    openDialog('remove', {
      d: element.dataset.d,
    }),
  refresh: (element) => refreshDevice(deviceOf(element.dataset.d)),
  ping(element) {
    const device = deviceOf(element.dataset.d);
    device.ping = 1;
    sendUserCommand('ZbPing', device.id);
    setTimeout(() => {
      if (device.ping) {
        device.ping = 0;
        toast(`${deviceLabel(device)} non risponde${device.battery != null ? ': potrebbe dormire' : ''}`, 1);
      }
    }, 4000);
  },
  probe(element) {
    sendUserCommand('ZbProbe', element.dataset.d);
    setTimeout(() => sendCommand('ZbInfo', element.dataset.d), 5000);
    toast('Rilettura richiesta');
  },
  sh(element) {
    const device = deviceOf(element.dataset.d);
    zbSend(device, {
      Send: {
        [element.dataset.v]: true,
      },
    });
    clearTimeout(device.sh);
    device.sh = setTimeout(() => readAttributes(device, ['CurrentPositionLiftPercentage']), 12000);
  },
  brush(element) {
    app.brush = +element.dataset.v;
  },
  csave(element) {
    const device = deviceOf(element.dataset.d);
    saveSchedules({
      [deviceKey(device)]: normalizeSchedule(draftSchedule(device)),
    }).then((ok) => ok && toast('Programma salvato e verificato'));
  },
  ctimok() {
    const c = app.pendingSave;
    app.pendingSave = null;
    closeDialog();
    if (c) {
      saveSchedules(c, true).then((ok) => ok && toast('Programma salvato e verificato'));
    }
  },
  cread() {
    readBridge();
  },
  cresend() {
    resendToBridge();
  },
  czread(element) {
    toast('Lettura richiesta al termostato');
    readThermostatProgram(deviceOf(element.dataset.d));
  },
  czcheck(element) {
    const d = deviceOf(element.dataset.d);
    askWeeklyProgram(d);
    toast('Richiesta inviata. Se il termostato è a batteria, sveglialo.');
  },
  ctz() {
    sendUserCommand('Backlog0', 'Timezone 99; TimeStd 0,0,10,1,3,60; TimeDst 0,0,3,1,2,120');
    setTimeout(() => sendCommand('Status', '7'), 1500);
  },
  chold(element) {
    const key = deviceKey(deviceOf(element.dataset.d));
    const o = {
      ...app.schedules[key],
      hold: !app.schedules[key].hold,
    };
    saveSchedules({
      [key]: o,
    }).then((ok) => ok && toast(o.hold ? 'Assenza iniziata' : 'Programma ripreso'));
  },
  cundo(element) {
    delete app.drafts[deviceKey(deviceOf(element.dataset.d))];
  },
  cback(element) {
    draftSchedule(deviceOf(element.dataset.d)).away = null;
  },
  cdel: (element) =>
    openDialog('cdel', {
      d: element.dataset.d,
    }),
  cdel2(element) {
    const key = deviceKey(deviceOf(element.dataset.d));
    closeDialog();
    saveSchedules({
      [key]: null,
    }).then((ok) => ok && toast('Programma eliminato'));
  },
  binds(element) {
    sendUserCommand('ZbBindState', element.dataset.d);
    toast('Lettura richiesta');
  },
  unbind(element) {
    const device = deviceOf(element.dataset.d);
    const x = app.bindings[device.id].list[element.dataset.i];
    sendUserCommand('ZbUnbind', {
      Device: device.id,
      Endpoint: x.Endpoint,
      Cluster: parseInt(x.Cluster),
      ...(x.ToGroup != null
        ? {
            ToGroup: x.ToGroup,
          }
        : x.ToDevice === app.coordinator?.IEEEAddr
          ? {}
          : {
              ToDevice: x.ToDevice,
              ToEndpoint: x.ToEndpoint,
            }),
    });
  },
  readrep(element) {
    const device = deviceOf(element.dataset.d);
    reportableAttributes(device).forEach((k) =>
      reportEndpoints(device, k).forEach((p) =>
        sendCommand('ZbSend', {
          Device: device.id,
          ...(p
            ? {
                Endpoint: p,
              }
            : {}),
          ReadConfig: {
            [k]: true,
          },
        }),
      ),
    );
    toast('Lettura richiesta');
  },
  repnew: (element) =>
    openDialog('rep', {
      d: element.dataset.d,
    }),
  repedit: (element) =>
    openDialog('rep', {
      d: element.dataset.d,
      k: element.dataset.k2,
    }),
  repdel: (element) =>
    openDialog('repdel', {
      d: element.dataset.d,
      k: element.dataset.k2,
    }),
  repdel2(element) {
    const device = deviceOf(element.dataset.d);
    const v = app.reporting[device.id]?.[element.dataset.k2];
    closeDialog();
    if (v) {
      setReporting(device, v.name || v.raw, v.ep, 0, REPORT_DISABLED, 0);
    }
  },
  getg(element) {
    zbSend(deviceOf(element.dataset.d), {
      Send: {
        GetAllGroups: true,
      },
    });
    toast('Lettura richiesta');
  },
  scang() {
    const devices = deviceList().filter(
      (device) =>
        device.battery == null && !/^(remote|contact|motion|climate|water|alarm)$/.test(deviceKind(device)),
    );
    devices.forEach((device) =>
      sendCommand('ZbSend', {
        Device: device.id,
        Send: {
          GetAllGroups: true,
        },
      }),
    );
    toast(`Lettura richiesta a ${devices.length} dispositivi`);
  },
  commandSelect(element) {
    selectCommand(element.dataset.n);
    if (innerWidth < 900) {
      setTimeout(() => $('.command-main')?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  },
  commandConfirmed() {
    closeDialog();
    sendSelectedCommand(true);
  },
  sceneNew: () => openSceneEditor(null),
  sceneEdit: (element) => openSceneEditor(app.scenes[element.dataset.n]),
  sceneRead: () => readScenesFromDevices(),
  sceneRecall: (element) => recallScene(app.scenes[element.dataset.n]),
  sceneStore: (element) => openDialog('sceneStore', { key: element.dataset.n }),
  sceneStore2(element) {
    closeDialog();
    saveScene(app.scenes[element.dataset.n], null);
  },
  sceneDelete: (element) => openDialog('sceneDelete', { key: element.dataset.n }),
  sceneDelete2(element) {
    closeDialog();
    deleteScene(app.scenes[element.dataset.n]);
  },
  newg: () => openDialog('group'),
  reng: (element) =>
    openDialog('group', {
      g: element.dataset.g,
    }),
  delg: (element) =>
    openDialog('delg', {
      g: element.dataset.g,
    }),
  delg2(element) {
    const g = +element.dataset.g;
    for (const device of deviceList()) {
      if (groupsOfDevice(device).includes(g)) {
        zbSend(device, {
          Send: {
            RemoveGroup: g,
          },
        });
        app.meta.members[deviceKey(device)] = groupsOfDevice(device).filter((x) => x !== g);
      }
    }
    delete app.meta.groups[g];
    forgetGroupScenes(g);
    saveMeta();
    closeDialog();
  },
  gdel(element) {
    zbSend(deviceOf(element.dataset.d), {
      Send: {
        RemoveGroup: +element.dataset.g,
      },
    });
  },
  gp(element) {
    sendUserCommand('ZbSend', {
      Group: +element.dataset.g,
      Send: {
        Power: +element.dataset.v,
      },
    });
    readGroupLater(element.dataset.g, 'Power');
  },
  msel(element) {
    app.mapSelected = element.dataset.v === app.mapSelected ? '' : element.dataset.v;
  },
  mview(element) {
    app.mapView = element.dataset.v;
  },
  scanmap() {
    const T = (app.map.total = (app.devices.size + 4) * 2000);
    app.map = {
      nodes: {
        '0x0000': {
          type: 'Coordinator',
        },
      },
      edges: {},
      run: Date.now(),
      done: 0,
      total: simulator ? 6000 : T,
      at: Date.now(),
    };
    sendUserCommand('ZbMap');
    const m = app.map;
    setTimeout(() => {
      if (m === app.map) {
        m.run = 0;
        draw();
      }
    }, m.total);
  },
  zget() {
    downloadZ2mData();
  },
  zgo(element) {
    applyConfiguration(deviceOf(element.dataset.d));
  },
  zstop() {
    if (app.configRun) {
      app.configRun.stop = 1;
    }
  },
  zread(element) {
    readOrWriteFeature(deviceOf(element.dataset.d), +element.dataset.i);
  },
  zset(element) {
    readOrWriteFeature(deviceOf(element.dataset.d), +element.dataset.i, element.dataset.v);
  },
  zall(element) {
    readAllFeatures(deviceOf(element.dataset.d));
  },
  zallstop() {
    app.stopReading = 1;
  },
  zsave() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(z2mData.db)], {
        type: 'application/json',
      }),
    );
    a.download = `zigbee2mqtt-${z2mVersion(z2mData.db)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  zard(element) {
    const x = element.dataset;
    const device = deviceOf(x.d);
    sendRaw(device, endpointWithCluster(device, +x.c), +x.c, +x.mc, '_', 0, littleEndian(+x.at, 2));
    toast('Lettura richiesta');
  },
  zawr(element) {
    const x = element.dataset;
    openDialog('zawr', {
      d: x.d,
      c: +x.c,
      at: +x.at,
      mc: +x.mc,
      ty: x.t,
      n: x.n,
      k: x.c + x.at,
    });
  },
  pause() {
    app.pause = !app.pause;
  },
  clearlog() {
    app.log = [];
  },
  keys() {
    app.showKeys = true;
  },
  backup() {
    backupJob = {
      ids: deviceList().map((device) => device.id),
      got: {},
    };
    if (!backupJob.ids.length) {
      backupJob = null;
      return toast('Nessun dispositivo da salvare', 1);
    }
    backupJob.ids.forEach((i) => sendCommand('ZbStatus2', i));
    const b = backupJob;
    setTimeout(
      () => {
        if (backupJob === b) {
          finishBackup();
        }
      },
      backupJob.ids.length * 300 + 8000,
    );
  },
};

/** Dopo un comando a un gruppo, rilegge il valore dai dispositivi che ne fanno parte. */
function readGroupLater(g, k) {
  setTimeout(
    () =>
      deviceList()
        .filter((d) => groupsOfDevice(d).includes(+g))
        .forEach((device) =>
          sendCommand('ZbSend', {
            Device: device.id,
            Read: {
              [k]: true,
            },
          }),
        ),
    1800,
  );
}

/** Reinvia i programmi al bridge. */
async function resendToBridge() {
  if (app.savingSchedule) {
    return;
  }
  app.savingSchedule = 'x';
  draw();
  try {
    const e = await applyToBridge(app.schedules, true);
    toast(e || 'Programmi scritti sul bridge', !!e);
  } finally {
    app.savingSchedule = '';
    draw();
  }
}

/** Dati ricevuti per il backup. */
function onBackupData(x) {
  backupJob.got[toShortAddress(x.Device)] = x;
  if (Object.keys(backupJob.got).length >= backupJob.ids.length) {
    finishBackup();
  }
}

/** Conclude il backup. */
function finishBackup() {
  const items = Object.values(backupJob.got);
  const n = backupJob.ids.length;
  backupJob = null;
  if (!items.length) {
    return toast('Il bridge non ha risposto, nessuna copia salvata.', 1);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            topic: app.connection.topic,
            data: new Date().toISOString(),
            ZbStatus2: items,
            ui: app.meta,
            scene: app.scenes,
            cronotermostato: app.schedules,
          },
          null,
          2,
        ),
      ],
      {
        type: 'application/json',
      },
    ),
  );
  a.download = `zigbee-${app.connection.topic}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(
    items.length < n
      ? `Copia parziale: ${items.length} dispositivi su ${n}`
      : `Copia salvata: ${items.length} dispositivi`,
    items.length < n,
  );
  draw();
}

/** Valore cambiato: data-ch="nome". */
const changeActions = {
  language: (element) => setLanguage(element.value),
  commandField(element) {
    app.command.values[element.dataset.n] = element.value;
  },
  sceneField(element) {
    const isNumber = ['group', 'transition'].includes(element.dataset.n);
    changeSceneDraft(element.dataset.n, isNumber ? +element.value : element.value);
  },
  sceneValue(element) {
    const { n: field, d: ieee } = element.dataset;
    const value =
      element.type === 'checkbox' ? element.checked : field === 'color' ? element.value : +element.value;
    changeSceneDraft(field, field === 'Power' ? +value : value, ieee);
  },
  zoff(element) {
    const o = ((app.skippedSteps ??= {})[element.dataset.d] ??= {});
    if (element.checked) {
      delete o[element.dataset.k2];
    } else {
      o[element.dataset.k2] = 1;
    }
  },
  zpick(element) {
    (app.modelChoice ??= {})[deviceKey(deviceOf(element.dataset.d))] = +element.value;
    app.skippedSteps = {};
    app.configRun = null;
    app.featureMessages = {};
  },
  zcmd(element) {
    app.showCommands = +element.checked;
  },
  zauto(element) {
    storage.set('zauto', element.checked);
  },
  async zfile(element) {
    const f = element.files[0];
    element.value = '';
    if (!f) {
      return;
    }
    try {
      const o = JSON.parse(await f.text());
      if (!isValidZ2mData(o)) {
        throw 0;
      }
      z2mData.err = '';
      await saveZ2mData(o, 'caricati da file');
      toast(`Dati caricati, versione ${z2mVersion(o)}`);
    } catch {
      toast('Il file non contiene i dati di Zigbee2MQTT nel formato di questa pagina.', 1);
    }
  },
  mall(element) {
    app.mapShowAll = element.checked;
    if (element.checked) {
      app.mapSelected = '';
    }
  },
  power(element) {
    const d = deviceOf(element.dataset.d);
    const v = +element.checked;
    setAttribute(
      d,
      'Power',
      v,
      {
        Power: v,
      },
      +element.dataset.ep || 0,
    );
  },
  dim(element) {
    const device = deviceOf(element.dataset.d);
    setAttribute(device, 'Dimmer', +element.value, {
      Dimmer: +element.value,
    });
    device.values.Power = 1;
  },
  ct(element) {
    setAttribute(deviceOf(element.dataset.d), 'CT', +element.value, {
      CT: +element.value,
    });
  },
  color(element) {
    const device = deviceOf(element.dataset.d);
    const [x, y] = rgbToXy(element.value);
    device.values.RGB = element.value.slice(1);
    zbSend(device, {
      Send: {
        Color: x + ',' + y,
      },
    });
  },
  cby(element) {
    draftSchedule(deviceOf(element.dataset.d)).by = element.value;
  },
  con(element) {
    draftSchedule(deviceOf(element.dataset.d)).on = element.checked;
  },
  ct_(element) {
    const v = Math.round(+element.value * 2) / 2;
    const schedule = draftSchedule(deviceOf(element.dataset.d));
    if (v >= 5 && v <= 30) {
      schedule.t[+element.dataset.i] = v;
    } else {
      toast('La temperatura deve essere tra 5 e 30 °C.', 1);
    }
    element.value = schedule.t[+element.dataset.i];
  },
  caway(element) {
    draftSchedule(deviceOf(element.dataset.d)).away = element.value || null;
  },
  lift(element) {
    setAttribute(deviceOf(element.dataset.d), 'CurrentPositionLiftPercentage', +element.value, {
      ShutterLift: +element.value,
    });
  },
  heat(element) {
    const device = deviceOf(element.dataset.d);
    const v = +element.value;
    const a = isCooling(device) ? 'OccupiedCoolingSetpoint' : setpointAttribute(device);
    device.values[isCooling(device) ? a : 'TempTarget'] = v;
    zbSend(device, {
      Write: {
        [a]: v,
      },
    });
    if (!isTuya(device)) {
      setTimeout(() => readAttributes(device, [a]), 2000);
    }
  },
  mode(element) {
    const device = deviceOf(element.dataset.d);
    const k = element.dataset.m;
    if (element.value === '') {
      return;
    }
    device.values[k] = +element.value;
    zbSend(device, {
      Write: {
        [k]: +element.value,
      },
    });
    if (k === 'SystemMode') {
      setTimeout(() => zbSend(device, THERMOSTAT_READ), 2000);
    }
    element.blur();
  },
  gdim(element) {
    sendUserCommand('ZbSend', {
      Group: +element.dataset.g,
      Send: {
        Dimmer: +element.value,
      },
    });
    readGroupLater(element.dataset.g, 'Dimmer');
  },
  gct(element) {
    sendUserCommand('ZbSend', {
      Group: +element.dataset.g,
      Send: {
        CT: +element.value,
      },
    });
    readGroupLater(element.dataset.g, 'CT');
  },
  gadd(element) {
    if (element.value) {
      zbSend(deviceOf(element.value), {
        Send: {
          AddGroup: +element.dataset.g,
        },
      });
    }
    element.value = '';
    element.blur();
  },
  gadd2(element) {
    if (element.value) {
      zbSend(deviceOf(element.dataset.d), {
        Send: {
          AddGroup: +element.value,
        },
      });
    }
    element.value = '';
    element.blur();
  },
  kind(e) {
    app.kind = e.value;
    e.blur();
  },
  type(element) {
    const key = deviceKey(deviceOf(element.dataset.d));
    if (element.value) {
      app.meta.types[key] = element.value;
    } else {
      delete app.meta.types[key];
    }
    element.blur();
    saveMeta();
  },
  zblight(element) {
    if (element.value !== '') {
      sendUserCommand('ZbLight', element.dataset.d + ',' + element.value);
      setTimeout(() => sendCommand('ZbInfo', element.dataset.d), 600);
    }
    element.blur();
  },
  so(element) {
    sendUserCommand('SetOption' + element.dataset.n, element.checked ? '1' : '0');
  },
  async restore(element) {
    const f = element.files[0];
    element.value = '';
    if (!f) {
      return;
    }
    try {
      const j = JSON.parse(await f.text());
      const L = j.ZbStatus2;
      if (!Array.isArray(L) || !L.every((x) => toShortAddress(x.Device))) {
        throw 0;
      }
      L.forEach((x) => sendCommand('ZbRestore', x));
      if (isObject(j.ui)) {
        app.meta = {
          groups: {},
          types: {},
          members: {},
          ...j.ui,
        };
        saveMeta();
      }
      if (isObject(j.scene)) {
        onScenes(j.scene);
        publishScenes();
      }
      if (isObject(j.cronotermostato)) {
        const c = {};
        for (const k in j.cronotermostato) {
          if (/^0x[0-9a-f]+$/i.test(k) && isValidSchedule(j.cronotermostato[k])) {
            c[k] = normalizeSchedule(j.cronotermostato[k]);
          }
        }
        if (Object.keys(c).length) {
          setTimeout(() => saveSchedules(c), L.length * 150 + 6000);
        }
      }
      setTimeout(clickActions.reload, L.length * 150 + 1500);
      toast(`Ripristino di ${L.length} dispositivi inviato`);
    } catch {
      toast('Il file non è una copia valida di questa pagina.', 1);
    }
  },
};

/** Aggiorna il numero accanto al cursore mentre si muove. */
const setSliderLabel = (e, t) => {
  const v = e.parentNode.querySelector('.v');
  if (v) {
    v.textContent = translate(t);
  }
};

/** Valore in movimento: data-in="nome". */
const inputActions = {
  commandField(element) {
    app.command.values[element.dataset.n] = element.value;
    draw();
  },
  commandSearch(element) {
    app.commandSearch = element.value;
    draw();
  },
  q(e) {
    app.search = e.value;
    draw();
  },
  logq(e) {
    app.logSearch = e.value;
    draw();
  },
  zq(e) {
    app.catalogSearch = e.value;
    draw();
  },
  pct: (e) => setSliderLabel(e, formatAttribute('Dimmer', +e.value)),
  k: (e) => setSliderLabel(e, formatAttribute('CT', +e.value)),
  p: (e) => setSliderLabel(e, e.value + ' %'),
  c: (e) => setSliderLabel(e, formatNumber(+e.value, 1) + ' °C'),
};

/** Modulo inviato: data-f="nome". */
const submitActions = {
  command: () => sendSelectedCommand(false),
  scene(form) {
    app.sceneDraft.name = form.sceneName.value;
    submitSceneDraft();
  },
  login(f) {
    const d = Object.fromEntries(new FormData(f));
    let u = d.url.trim();
    if (!/^wss?:\/\//.test(u)) {
      u = 'ws://' + u.replace(/^\w+:\/\//, '');
    }
    app.connection = {
      url: u,
      user: d.user.trim(),
      topic: d.topic.trim(),
      ft: d.ft.trim() || '%prefix%/%topic%/',
      pf: d.pf.split(',').length === 3 ? d.pf : 'cmnd,stat,tele',
    };
    storage.set('conn', app.connection);
    storage.set('pass', d.keep ? d.pass : '');
    clickActions.pass = d.pass;
    connect(d.pass);
  },
  rename(element) {
    const device = deviceOf(element.dataset.d);
    const n = element.n.value.trim();
    if (/[,"\\]/.test(n)) {
      return toast('Il nome non può contenere virgole, virgolette o barre rovesciate.', 1);
    }
    if (/^(0x|\d+$)/i.test(n)) {
      return toast(
        'Il nome non può essere un numero o iniziare con 0x: Tasmota lo leggerebbe come indirizzo.',
        1,
      );
    }
    if (n && deviceList().some((x) => x !== device && x.name === n)) {
      return toast('Esiste già un dispositivo con questo nome.', 1);
    }
    sendUserCommand('ZbName', device.id + ',' + n);
    if (element.dataset.stay) {
      toast('Nome inviato');
    } else {
      closeDialog();
    }
  },
  remove(element) {
    const device = deviceOf(element.dataset.d);
    const only = element.only.checked;
    closeDialog();
    if (!only) {
      sendUserCommand('ZbLeave', device.id);
    }
    setTimeout(
      () => {
        sendUserCommand('ZbForget', device.id);
        setTimeout(() => {
          deviceListRequestedAt = Date.now();
          sendCommand('ZbStatus0');
          sendCommand('ZbStatus');
        }, 700);
      },
      only ? 0 : 1500,
    );
    toast(`Rimozione di ${deviceLabel(device)} richiesta`);
    if (location.hash.includes(device.id)) {
      location.hash = '#/dispositivi';
    }
  },
  group(element) {
    const g = element.dataset.g || +element.id_.value;
    if (!element.dataset.g && app.meta.groups[g]) {
      return toast('Questo ID è già usato.', 1);
    }
    app.meta.groups[g] = {
      name: element.n.value.trim(),
    };
    saveMeta();
    closeDialog();
  },
  console(f) {
    sendUserCommand(f.c.value.trim(), f.p.value);
    f.p.value = '';
  },
  zbsend(element) {
    let j;
    try {
      j = JSON.parse(element.j.value);
    } catch {
      return toast('Il contenuto non è JSON valido.', 1);
    }
    zbSend(
      deviceOf(element.dataset.d),
      {
        [element.op.value]: j,
      },
      +element.ep.value || 0,
    );
  },
  occ(element) {
    sendUserCommand('ZbOccupancy', element.dataset.d + ',' + element.s.value);
    toast('Impostazione inviata');
  },
  rep(element) {
    const d = deviceOf(element.dataset.d);
    const k = element.at.value;
    const mi = +element.mi.value;
    const ma = +element.ma.value;
    if (ma < mi) {
      return toast('Il massimo non può essere minore del minimo.', 1);
    }
    closeDialog();
    setReporting(d, k, +element.ep.value || 0, mi, ma, +element.ch.value || 0);
  },
  cband(element) {
    const schedule = draftSchedule(deviceOf(element.dataset.d));
    const a = +element.a.value;
    const b = +element.b.value;
    const l = element.l.value;
    const set = (i, x, y) => {
      schedule.d[i] = schedule.d[i].slice(0, x) + l.repeat(y - x) + schedule.d[i].slice(y);
    };
    if (a === b) {
      return toast('L’ora di inizio e quella di fine coincidono.', 1);
    }
    if (b < a) {
      return toast('L’ora di fine deve venire dopo quella di inizio. Per la notte usa due fasce.', 1);
    }
    scheduleGrid(element.g.value).forEach((i) => set(i, a, b));
  },
  ccopy(element) {
    const schedule = draftSchedule(deviceOf(element.dataset.d));
    const x = schedule.d[+element.s.value];
    scheduleGrid(element.g.value).forEach((i) => (schedule.d[i] = x));
  },
  cother(element) {
    const o = app.schedules[deviceKey(deviceOf(element.dataset.d))];
    const devices = deviceList().filter(
      (x) =>
        x.id !== element.dataset.d &&
        deviceKind(x) === 'thermostat' &&
        (element.to.value === '*' || x.id === element.to.value),
    );
    saveSchedules(
      Object.fromEntries(
        devices.map((x) => [
          deviceKey(x),
          normalizeSchedule({
            ...o,
            by: o.by === 'z' && hasNoWeeklyProgram(x) ? 't' : o.by,
          }),
        ]),
      ),
    ).then(
      (ok) =>
        ok &&
        toast(`Programma copiato su ${devices.length > 1 ? `${devices.length} termostati` : '1 termostato'}`),
    );
  },
  bind(element) {
    const device = deviceOf(element.dataset.d);
    const t = element.to.value;
    const p = {
      Device: device.id,
      Endpoint: +element.ep.value,
      Cluster: +element.cl.value,
    };
    if (t[0] === 'g') {
      p.ToGroup = +t.slice(1);
    } else if (t !== 'c') {
      p.ToDevice = t;
      p.ToEndpoint = +element.te.value || deviceOf(t)?.endpoints[0] || 1;
    }
    sendUserCommand('ZbBind', p);
    toast('Binding inviato');
  },
  zset(element) {
    readOrWriteFeature(
      deviceOf(element.dataset.d),
      +element.dataset.i,
      element.v.type === 'number' ? +element.v.value : element.v.value,
    );
  },
  zawr(element) {
    const x = element.dataset;
    const device = deviceOf(x.d);
    const c = +x.c;
    const a = +x.at;
    const ep = endpointWithCluster(device, c);
    sendRaw(
      device,
      ep,
      c,
      +x.mc,
      '_',
      2,
      littleEndian(a, 2) + hex2(+x.t) + encodeValue(+x.t, +element.v.value),
    );
    setTimeout(() => sendRaw(device, ep, c, +x.mc, '_', 0, littleEndian(a, 2)), 1200);
    closeDialog();
    toast('Valore inviato, lo rileggo');
  },
};
