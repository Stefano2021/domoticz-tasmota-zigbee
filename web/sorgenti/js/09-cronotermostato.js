/*
 * Cronotermostato.
 *
 * Programma: {on, by, t:[t1,t2,t3], d:[7 stringhe da 48 cifre, da lunedì, una ogni mezz'ora], away:'AAAA-MM-GG'
 */

/** Giorni, da lunedì. */
const DAY_NAMES = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

/** Nomi dei tre livelli di temperatura. */
const LEVEL_NAMES = ['Ridotta', 'Risparmio', 'Comfort'];

/** Chi può eseguire il programma: [titolo, spiegazione]. */
const EXECUTORS = {
  t: [
    'Nel bridge Tasmota',
    'Con i Timer e le Regole di Tasmota. Va bene per ogni termostato. Il bridge deve restare acceso.',
  ],
  z: [
    'Dentro il termostato',
    'Il termostato segue il programma da solo, anche a bridge spento. Solo per i modelli con programma settimanale Zigbee standard.',
  ],
  d: ['In Domoticz', 'Lo esegue il plugin Domoticz, versione 1.2.0 o successiva.'],
};

/** Controlla la struttura di un programma. */
const isValidSchedule = (o) =>
  isObject(o) &&
  Array.isArray(o.t) &&
  o.t.length === 3 &&
  o.t.every((x) => typeof x === 'number') &&
  Array.isArray(o.d) &&
  o.d.length === 7 &&
  o.d.every((x) => /^[123]{48}$/.test(x));

/** Copia pulita di un programma. */
const normalizeSchedule = (schedule) => ({
  on: !!schedule.on,
  by: EXECUTORS[schedule.by] ? schedule.by : 't',
  t: [...schedule.t],
  d: [...schedule.d],
  away: (schedule.by === 'd' && schedule.away) || null,
  hold: schedule.by === 't' && !!schedule.hold,
});

/** Mezz'ora (0-47) -> "HH:MM". */
const slotToTime = (i) => String(Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00');

/** Programma iniziale proposto. */
const newSchedule = () => {
  const workday = '1'.repeat(13) + '3'.repeat(4) + '2'.repeat(17) + '3'.repeat(11) + '1'.repeat(3);
  const holiday = '1'.repeat(16) + '3'.repeat(30) + '11';
  return normalizeSchedule({
    on: true,
    by: 't',
    t: [16, 18, 20.5],
    d: [workday, workday, workday, workday, workday, holiday, holiday],
  });
};

/** Programma in modifica, non ancora salvato. */
const draftSchedule = (device) => {
  const key = deviceKey(device);
  return (app.drafts[key] ??= normalizeSchedule(app.schedules[key] || newSchedule()));
};

/** Vero se ci sono modifiche non salvate. */
const hasUnsavedChanges = (device) => {
  const key = deviceKey(device);
  return (
    !app.schedules[key] ||
    (app.drafts[key] &&
      JSON.stringify(normalizeSchedule(app.drafts[key])) !== JSON.stringify(app.schedules[key]))
  );
};

/** Fascia in corso e prossimo cambio. */
function currentPlan(schedule) {
  const now = new Date();
  const day = (now.getDay() + 6) % 7;
  const slot = now.getHours() * 2 + (now.getMinutes() >= 30 ? 1 : 0);
  if (schedule.hold || (schedule.away && todayIso() <= schedule.away)) {
    return {
      day,
      i: slot,
      t: schedule.t[0],
      away: 1,
    };
  }
  const week = schedule.d.join('');
  const position = day * 48 + slot;
  const level = week[position];
  let distance = 1;
  while (distance < 336 && week[(position + distance) % 336] === level) {
    distance++;
  }
  const nextPosition = (position + distance) % 336;
  return {
    day,
    i: slot,
    l: +level - 1,
    t: schedule.t[level - 1],
    next:
      distance < 336
        ? {
            day: Math.floor(nextPosition / 48),
            i: nextPosition % 48,
            t: schedule.t[week[nextPosition] - 1],
          }
        : null,
  };
}

/** Fascia in corso, in parole. */
function planText(schedule) {
  if (!schedule) {
    return 'Nessun programma';
  }
  if (!schedule.on) {
    return 'Programma spento';
  }
  const plan = currentPlan(schedule);
  if (plan.away) {
    return `Assenza${schedule.away ? ' fino al ' + schedule.away.split('-').reverse().join('/') : ''}: ${formatNumber(plan.t, 1)} °C`;
  }
  return (
    `${LEVEL_NAMES[plan.l]}, ${formatNumber(plan.t, 1)} °C` +
    (plan.next
      ? ` fino alle ${slotToTime(plan.next.i)}${plan.next.day !== plan.day ? ' di ' + DAY_NAMES[plan.next.day].toLowerCase() : ''}, poi ${formatNumber(plan.next.t, 1)} °C`
      : '')
  );
}

/** Attributo con cui si imposta la temperatura. */
const setpointAttribute = (device) => (isTuya(device) ? 'TuyaTempTarget' : 'OccupiedHeatingSetpoint');

/** Regole scritte da questa pagina: parte dei timer. */
const TIMER_RULE = /ON Clock#Timer=(\d+) DO Backlog Event CT\d+=[^ ]*(?:;Event CT\d+=[^ ;]*)* ENDON/gi;

/** Regole scritte da questa pagina: parte degli eventi. */
const EVENT_RULE = /ON Event#CT\d+ DO ZbSend \{.*?\}\} ENDON/gi;

/** Vero se la regola è vuota o scritta da questa pagina: le altre non si toccano mai. */
const isOwnRule = (t) => !!t && t.replace(TIMER_RULE, '').replace(EVENT_RULE, '').trim() === '';

/** Risposte di Rule e Timers. */
function onBridgeSettings(key, value, payload) {
  const ruleMatch = /^Rule([1-3])$/i.exec(key);
  const settings = app.bridgeSettings;
  if (!settings) {
    return false;
  }
  if (ruleMatch) {
    settings.rules[ruleMatch[1]] = isObject(value)
      ? {
          on: value.State === 'ON',
          once: value.Once === 'ON',
          t: value.Rules ?? '',
        }
      : {
          on: value === 'ON',
          once: payload.Once === 'ON',
          t: payload.Rules ?? '',
        };
    return true;
  }
  if (/^Timer\d+$/.test(key) && isObject(value)) {
    settings.timers[key.slice(5)] = value;
    return true;
  }
  if (/^Timers\d$/.test(key) && isObject(value)) {
    for (const x in value) {
      onBridgeSettings(x, value[x], payload);
    }
    return true;
  }
  if (key === 'Timers') {
    settings.tOn = value === 'ON' || value === 1;
    return true;
  }
  return false;
}

/** Vero quando sono arrivati tutti i Timer e le Regole. */
const isBridgeRead = (b) =>
  [1, 2, 3].every((i) => b.rules[i]) && Object.keys(b.timers).length >= 16 && b.tOn != null;

/** Lettura del bridge in corso, o null. */
let bridgeReadInProgress = null;

/** Legge Timer e Regole dal bridge. */
function readBridge() {
  return (bridgeReadInProgress ??= (async () => {
    const previous = app.bridgeSettings;
    app.bridgeSettings = {
      rules: {},
      timers: {},
      tOn: null,
      local: previous?.local,
      lat: previous?.lat,
    };
    for (const c of ['Rule1', 'Rule2', 'Rule3', 'Timers']) {
      sendCommand(c);
    }
    sendCommand('Status', '7');
    const settings = app.bridgeSettings;
    const ok = await waitUntil(() => isBridgeRead(settings), 9000);
    settings.full = ok;
    if (!ok) {
      settings.err =
        Object.keys(settings.rules).length || Object.keys(settings.timers).length
          ? 'Lettura di Timer e Regole incompleta.'
          : 'Il bridge non risponde ai comandi Rule e Timers.';
    }
    bridgeReadInProgress = null;
    draw();
    return ok;
  })());
}

/** Traduce i programmi in Timer e Regole Tasmota (limiti: 16 timer, 3 regole da 511 caratteri). */
function compileSchedules(schedules) {
  const settings = app.bridgeSettings;
  const ownRules = [1, 2, 3].filter((i) => isOwnRule(settings.rules[i].t));
  const usedTimers = new Set();
  ownRules.forEach((i) => {
    for (const dayMask of settings.rules[i].t.matchAll(TIMER_RULE)) {
      usedTimers.add(+dayMask[1]);
    }
  });
  const isIdle = (x) => !x.Enable && !x.Arm && /^0?0:00$/.test(x.Time) && !/[^0-]/.test(x.Days);
  const freeRules = [1, 2, 3].filter((i) => !settings.rules[i].t || ownRules.includes(i));
  const freeTimers = Array.from(
    {
      length: 16,
    },
    (_, i) => i + 1,
  ).filter((i) => usedTimers.has(i) || isIdle(settings.timers[i]));
  const programs = Object.keys(schedules)
    .sort()
    .filter((k) => schedules[k].by === 't' && schedules[k].on && !schedules[k].hold && findByKey(k))
    .map((k, i) => ({
      k,
      o: schedules[k],
      d: findByKey(k),
      n: i + 1,
      all: schedules[k].d.join(''),
    }));
  const timers = [];
  for (let i = 0; i < 48; i++) {
    const byEvent = {};
    for (let day = 0; day < 7; day++) {
      const position = day * 48 + i;
      const event = programs
        .map((p) => {
          const temperature = p.o.t[p.all[position] - 1];
          const previousTemperature = p.o.t[p.all[(position + 335) % 336] - 1];
          return temperature !== previousTemperature ? `Event CT${p.n}=${temperature}` : '';
        })
        .filter(Boolean)
        .join(';');
      if (event) {
        (byEvent[event] ??= []).push(day);
      }
    }
    for (const event in byEvent) {
      const dayMask = [0, 0, 0, 0, 0, 0, 0];
      byEvent[event].forEach((day) => (dayMask[(day + 1) % 7] = 1));
      timers.push({
        Time: slotToTime(i),
        Days: dayMask.join(''),
        ev: event,
      });
    }
  }
  const activePrograms = programs.filter((p) =>
    timers.some((t) => t.ev.split(';').some((e) => e.startsWith(`Event CT${p.n}=`))),
  );
  const parts = [
    ...activePrograms.map(
      (p) =>
        `ON Event#CT${p.n} DO ZbSend {"Device":"${p.k}","Write":{"${setpointAttribute(p.d)}":%value%}} ENDON`,
    ),
    ...timers.map((t, i) => `ON Clock#Timer=${freeTimers[i] ?? 0} DO Backlog ${t.ev} ENDON`),
  ];
  const ruleTexts = [''];
  for (const x of parts) {
    const last = ruleTexts.length - 1;
    if ((ruleTexts[last] + ' ' + x).length <= 505) {
      ruleTexts[last] = (ruleTexts[last] + ' ' + x).trim();
    } else {
      ruleTexts.push(x);
    }
  }
  const texts = ruleTexts.filter(Boolean);
  let error = '';
  if (timers.length > freeTimers.length) {
    error = `Servono ${timers.length} timer, sul bridge ne sono liberi ${freeTimers.length} su 16. Riduci le fasce, usa giorni uguali tra loro o orari comuni tra i termostati.`;
  } else if (texts.length > freeRules.length) {
    error = `Servono ${texts.length} regole, sul bridge ne ${freeRules.length === 1 ? 'è libera' : 'sono libere'} ${freeRules.length} su 3.`;
  }
  return {
    err: error,
    need: timers.length,
    free: freeTimers.length,
    ours: ownRules,
    used: [...usedTimers],
    T: timers.map((t, i) => ({
      n: freeTimers[i],
      ...t,
    })),
    R: texts.map((t, i) => ({
      n: freeRules[i],
      t,
    })),
    foreign: Object.entries(settings.timers).some(([n, x]) => !usedTimers.has(+n) && (x.Enable || x.Arm)),
  };
}

/** Vero se il bridge contiene già i Timer e le Regole calcolati. */
function bridgeMatches(compiled) {
  const settings = app.bridgeSettings;
  return (
    compiled.T.every((timer) => {
      const current = settings.timers[timer.n];
      return (
        current &&
        (current.Enable ?? current.Arm) &&
        current.Time.replace(/^(\d):/, '0$1:') === timer.Time &&
        [...current.Days].map((q) => (q === '-' || q === '0' ? 0 : 1)).join('') === timer.Days &&
        current.Repeat &&
        current.Action === 3 &&
        !current.Mode &&
        !current.Window
      );
    }) &&
    compiled.R.every(
      (rule) =>
        settings.rules[rule.n].t.trim() === rule.t &&
        settings.rules[rule.n].on &&
        !settings.rules[rule.n].once,
    ) &&
    (!compiled.T.length || settings.tOn) &&
    compiled.ours.every((n) => compiled.R.some((rule) => rule.n === n)) &&
    compiled.used.every((n) => compiled.T.some((timer) => timer.n === n))
  );
}

/** Scrive Timer e Regole e li rilegge. Restituisce '' se è andata bene, altrimenti l'errore. */
async function applyToBridge(schedules, mayEnableTimers) {
  if (!(await readBridge())) {
    return app.bridgeSettings.err;
  }
  let compiled = compileSchedules(schedules);
  if (compiled.err) {
    return compiled.err;
  }
  if (bridgeMatches(compiled)) {
    return '';
  }
  if (compiled.T.length && !app.bridgeSettings.tOn && compiled.foreign && !mayEnableTimers) {
    return 'TIMERS';
  }
  compiled.ours.forEach((number) => sendCommand('Rule' + number, '0'));
  compiled.used
    .filter((number) => !compiled.T.some((timer) => timer.n === number))
    .forEach((number) => sendCommand('Timer' + number, '0'));
  compiled.T.forEach((timer) =>
    sendCommand('Timer' + timer.n, {
      Enable: 1,
      Mode: 0,
      Time: timer.Time,
      Window: 0,
      Days: timer.Days,
      Repeat: 1,
      Output: 1,
      Action: 3,
    }),
  );
  compiled.ours
    .filter((number) => !compiled.R.some((rule) => rule.n === number))
    .forEach((number) => sendCommand('Rule' + number, '"'));
  compiled.R.forEach((rule) => {
    sendCommand('Rule' + rule.n, rule.t);
    sendCommand('Rule' + rule.n, '4');
    sendCommand('Rule' + rule.n, '1');
  });
  if (compiled.T.length && !app.bridgeSettings.tOn) {
    sendCommand('Timers', '1');
  }
  await waitUntil(() => !commandQueue.length && !queueTimer, 30000);
  await sleep(400);
  if (!(await readBridge())) {
    return app.bridgeSettings.err;
  }
  compiled = compileSchedules(schedules);
  return bridgeMatches(compiled) ? '' : 'Il bridge non ha memorizzato il programma come previsto. Riprova.';
}

/** Ora del bridge, e se è giusta. */
function bridgeClock() {
  const settings = app.bridgeSettings;
  if (!settings?.local) {
    return null;
  }
  const match = /^(\d+)-(\d+)-(\d+)T(\d+):(\d+)/.exec(settings.local);
  if (!match) {
    return null;
  }
  const bridgeTime = new Date(+match[1], match[2] - 1, +match[3], +match[4], +match[5]);
  return {
    ok: Math.abs(bridgeTime - settings.lat) < 240000,
    txt: match[4] + ':' + match[5],
  };
}

/** Un byte in esadecimale. */
const byteHex = (v) => v.toString(16).toUpperCase().padStart(2, '0');

/** Due byte in esadecimale, il meno significativo per primo. */
const wordHex = (v) => byteHex(v & 255) + byteHex((v >> 8) & 255);

/** Cambi di temperatura di un giorno: [[minuti, centesimi di grado]]. */
const dayTransitions = (schedule, day) => {
  const transitions = [];
  daySegments(schedule.d[day]).forEach((segment) => {
    const centidegrees = Math.round(schedule.t[segment.l] * 100);
    if (!transitions.length || transitions[transitions.length - 1][1] !== centidegrees) {
      transitions.push([segment.a * 30, centidegrees]);
    }
  });
  return transitions;
};

/** Programma settimanale ricevuto dal termostato. */
function onWeeklySchedule(device, hex) {
  const program = (app.thermostatPrograms[deviceKey(device)] ??= {
    got: {},
  });
  const bytes = (hex.match(/../g) || []).map((x) => parseInt(x, 16));
  const count = bytes[0];
  const transitions = [];
  if (bytes.length < 3 + count * 4) {
    return;
  }
  for (let i = 0; i < count; i++) {
    const offset = 3 + i * 4;
    transitions.push([
      bytes[offset] | (bytes[offset + 1] << 8),
      ((bytes[offset + 2] | (bytes[offset + 3] << 8)) << 16) >> 16,
    ]);
  }
  for (let i = 0; i < 7; i++) {
    if ((bytes[1] >> ((i + 1) % 7)) & 1) {
      program.got[i] = transitions;
    }
  }
  program.err = '';
}

/** Giorni confermati dal termostato. */
const confirmedDays = (k, o) =>
  [0, 1, 2, 3, 4, 5, 6].filter(
    (y) => JSON.stringify(app.thermostatPrograms[k]?.got[y]) === JSON.stringify(dayTransitions(o, y)),
  ).length;

/** Legge il programma dal termostato. */
async function readThermostatProgram(device) {
  const key = deviceKey(device);
  app.thermostatPrograms[key] = {
    got: {},
  };
  for (let day = 0; day < 7; day++) {
    zbSend(device, {
      Send: '0201!02/' + byteHex(1 << ((day + 1) % 7)) + '01',
    });
    await waitUntil(() => app.thermostatPrograms[key].got[day] || app.thermostatPrograms[key].err, 2500);
    if (
      app.thermostatPrograms[key].err ||
      (day === 1 && !Object.keys(app.thermostatPrograms[key].got).length)
    ) {
      break;
    }
  }
  app.thermostatPrograms[key].at = Date.now();
  draw();
}

/** Chiede se esiste un programma interno. */
const askWeeklyProgram = (device) => {
  device.wkAsk = Date.now();
  zbSend(device, WEEKLY_PROGRAM_READ);
};

/** Attiva o spegne il programma interno. */
const enableWeeklyProgram = (device, v) => {
  if (device.values['0201/0025'] != null) {
    zbSend(device, {
      Write: {
        '0201/0025%18': v,
      },
    });
  }
};

/** Scrive il programma nel termostato e lo verifica. Restituisce '' oppure l'errore. */
async function applyToThermostat(device, schedule) {
  const key = deviceKey(device);
  const maxPerDay = Math.min(10, Number(device.values['0201/0022']) || 10);
  const notSupported =
    'Questo termostato non ha un programma settimanale interno. Scegli “Nel bridge Tasmota”.';
  if (hasNoWeeklyProgram(device)) {
    return notSupported;
  }
  if (!schedule.on) {
    enableWeeklyProgram(device, 0);
    return '';
  }
  if (device.values['0201/0022'] == null) {
    askWeeklyProgram(device);
    await waitUntil(() => !device.wkAsk, 4000);
    if (hasNoWeeklyProgram(device)) {
      return notSupported;
    }
  }
  const daysByProgram = {};
  for (let day = 0; day < 7; day++) {
    const transitions = dayTransitions(schedule, day);
    if (transitions.length > maxPerDay) {
      return `${DAY_NAMES[day]} ha ${transitions.length} fasce, il termostato ne accetta ${maxPerDay} al giorno.`;
    }
    const j = JSON.stringify(transitions);
    (daysByProgram[j] ??= []).push(day);
  }
  app.thermostatPrograms[key] = {
    got: {},
  };
  for (const j in daysByProgram) {
    const transitions = JSON.parse(j);
    zbSend(device, {
      Send:
        '0201!01/' +
        byteHex(transitions.length) +
        byteHex(daysByProgram[j].reduce((m, day) => m | (1 << ((day + 1) % 7)), 0)) +
        '01' +
        transitions.map((x) => wordHex(x[0]) + wordHex(x[1])).join(''),
    });
    await sleep(900);
    if (app.thermostatPrograms[key].err) {
      break;
    }
  }
  if (!app.thermostatPrograms[key].err) {
    enableWeeklyProgram(device, 1);
    await sleep(600);
  }
  if (app.thermostatPrograms[key].err) {
    return `Il termostato non accetta il programma settimanale standard (${app.thermostatPrograms[key].err}). Usa “Nel bridge Tasmota”.`;
  }
  await readThermostatProgram(device);
  const confirmed = confirmedDays(key, schedule);
  return confirmed === 7
    ? ''
    : confirmed || Object.keys(app.thermostatPrograms[key].got).length
      ? `Il termostato ha confermato solo ${confirmed} giorni su 7. Riprova.`
      : 'Il termostato non ha confermato il programma. Se è a batteria sveglialo e riprova; se non risponde mai, usa “Nel bridge Tasmota”.';
}

/** Salva il programma sul broker. */
function publishSchedule(key, schedule) {
  if (schedule) {
    app.schedules[key] = schedule;
  } else {
    delete app.schedules[key];
  }
  if (simulator) {
    return;
  }
  const publish = (path, value) =>
    mqttClient?.publish(uiTopic() + path + key, value ? JSON.stringify(value) : '', {
      retain: true,
      qos: 1,
    });
  const byDomoticz = schedule?.by === 'd';
  publish('/sched/', byDomoticz ? schedule : null);
  publish('/crono/', schedule && !byDomoticz ? schedule : null);
}

/** Salva uno o più programmi: prima li scrive a destinazione e verifica, poi aggiorna la copia sul broker. */
async function saveSchedules(changes, mayEnableTimers) {
  // {ieee: programma|null}
  if (app.savingSchedule) {
    return false;
  }
  if (!simulator && !mqttClient?.connected) {
    toast('Non collegato al broker: programma non salvato.', 1);
    return false;
  }
  app.savingSchedule = Object.keys(changes)[0];
  draw();
  const fail = (message) => {
    toast(message, 1);
    return false;
  };
  try {
    const keys = Object.keys(changes);
    const schedules = {
      ...app.schedules,
    };
    keys.forEach((key) => (changes[key] ? (schedules[key] = changes[key]) : delete schedules[key]));
    if (keys.some((key) => app.schedules[key]?.by === 't' || changes[key]?.by === 't')) {
      const error = await applyToBridge(schedules, mayEnableTimers);
      if (error === 'TIMERS') {
        app.pendingSave = changes;
        app.modal = {
          t: 'ctim',
        };
        return false;
      }
      if (error) {
        return fail(error);
      }
    }
    for (const key of keys) {
      const device = findByKey(key);
      const schedule = changes[key];
      const previous = app.schedules[key];
      if (schedule?.by === 'z') {
        if (!device) {
          continue;
        }
        const error = await applyToThermostat(device, schedule);
        if (error) {
          if (previous?.by === 't') {
            await applyToBridge(app.schedules, true);
          }
          return fail(error);
        }
      } else if (previous?.by === 'z' && device && !hasNoWeeklyProgram(device)) {
        enableWeeklyProgram(device, 0);
      }
      publishSchedule(key, schedule);
      delete app.drafts[key];
      if (schedule?.by === 't' && schedule.on && device) {
        const temperature = currentPlan(schedule).t;
        device.values.TempTarget = temperature;
        zbSend(device, {
          Write: {
            [setpointAttribute(device)]: temperature,
          },
        });
        if (!isTuya(device)) {
          setTimeout(() => readAttributes(device, ['OccupiedHeatingSetpoint']), 2500);
        }
      }
    }
    return true;
  } catch (error) {
    console.error(error);
    return fail('Salvataggio non riuscito: ' + error.message);
  } finally {
    app.savingSchedule = '';
    draw();
  }
}

/** Chi esegue il programma e se funziona: [colore, testo, azione]. */
function executionStatus(device, schedule) {
  // [colore, testo, azione]
  if (schedule.by === 't') {
    const settings = app.bridgeSettings;
    const clock = bridgeClock();
    if (!settings || bridgeReadInProgress) {
      return ['mut', 'Lettura di Timer e Regole dal bridge…'];
    }
    if (!settings.full) {
      return ['bad', settings.err || 'Bridge non letto.', 'cread'];
    }
    if (clock && !clock.ok) {
      return ['bad', `Il bridge segna le ${clock.txt}: i cambi avverrebbero all’ora sbagliata.`, 'ctz'];
    }
    if (!app.schedules[deviceKey(device)]) {
      return ['mut', 'Il programma non è ancora sul bridge.'];
    }
    const compiled = compileSchedules(app.schedules);
    return compiled.err
      ? ['bad', compiled.err]
      : bridgeMatches(compiled)
        ? [
            'ok',
            schedule.on
              ? `Attivo sul bridge. I programmi usano ${compiled.need} timer su 16${compiled.R.length ? ` e ${compiled.R.length === 1 ? 'la regola' : 'le regole'} ${compiled.R.map((r) => r.n).join(', ')}` : ''}.`
              : 'Il bridge non esegue questo programma.',
          ]
        : ['bad', 'I Timer o le Regole sul bridge non corrispondono ai programmi salvati.', 'cresend'];
  }
  if (schedule.by === 'z' && hasNoWeeklyProgram(device)) {
    return [
      'bad',
      'Questo termostato non ha un programma settimanale interno: scegli “Nel bridge Tasmota” e salva.',
    ];
  }
  if (schedule.by === 'z') {
    const program = app.thermostatPrograms[deviceKey(device)];
    if (!program?.at) {
      return ['mut', 'Programma memorizzato nel termostato.', 'czread'];
    }
    const now = confirmedDays(deviceKey(device), app.schedules[deviceKey(device)] || schedule);
    return now === 7
      ? ['ok', 'Confermato dal termostato: 7 giorni su 7.']
      : [
          'bad',
          program.err
            ? 'Il termostato non supporta il programma settimanale standard.'
            : Object.keys(program.got).length
              ? `Il programma nel termostato è diverso da quello salvato (${now} giorni uguali su 7).`
              : 'Il termostato non ha risposto.',
          'czread',
        ];
  }
  if (simulator) {
    return ['mut', 'Nella demo il plugin Domoticz non c’è.'];
  }
  const plugin = app.domoticzPlugin;
  if (!plugin) {
    return [
      'warn',
      'Nessuno sta eseguendo il programma. Serve il plugin Domoticz “Tasmota Zigbee”, versione 1.2.0 o successiva, collegato a questo broker.',
    ];
  }
  if (Math.abs(Date.now() / 1000 - plugin.ts) > 240) {
    return [
      'bad',
      `Il plugin Domoticz non risponde da ${timeAgo(plugin.ts * 1000).replace(' fa', '')}: i programmi sono fermi.`,
    ];
  }
  const now = new Date();
  const minuteOfWeek = ((now.getDay() + 6) % 7) * 1440 + now.getHours() * 60 + now.getMinutes();
  const age = Math.round((Date.now() / 1000 - plugin.ts) / 60);
  let drift = Math.abs(minuteOfWeek - (plugin.min + age));
  drift = Math.min(drift, 10080 - drift);
  if (drift > 5) {
    return [
      'bad',
      `L’orologio del server Domoticz segna un’ora diversa dalla tua (${Math.floor((plugin.min % 1440) / 60)}:${String(plugin.min % 60).padStart(2, '0')}): i cambi avverrebbero all’ora sbagliata. Correggi il fuso orario del server.`,
    ];
  }
  return ['ok', `Eseguito da Domoticz, plugin ${plugin.v}.`];
}

/** Testi dei pulsanti proposti da executionStatus. */
const EXECUTION_ACTIONS = {
  cread: 'Rileggi il bridge',
  ctz: 'Imposta ora italiana',
  cresend: 'Invia di nuovo',
  czread: 'Leggi dal termostato',
};

/** Riga di stato in HTML. */
const executionLine = (device, o) => {
  const [color, text, action] = executionStatus(device, o);
  return `<div class="row"><p class="sm ${color} grow">${escapeHtml(text)}</p>${action ? `<button class="btn" data-a="${action}" data-d="${device.id}" ${app.savingSchedule ? 'disabled' : ''}>${EXECUTION_ACTIONS[action]}</button>` : ''}</div>`;
};

/** Testo di una casella della griglia. */
const cellLabel = (d, i) => `${DAY_NAMES[d]} ${slotToTime(i)}–${slotToTime(i + 1)}`;

/** Colora le caselle mentre si trascina. */
function paintCell(event) {
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-c]');
  if (!cell || cell.closest('[data-crono]').dataset.crono !== paintCell.id) {
    return;
  }
  const [day, slot] = cell.dataset.c.split(',').map(Number);
  const draft = draftSchedule(app.devices.get(paintCell.id));
  const level = String(app.brush + 1);
  if (draft.d[day][slot] !== level) {
    draft.d[day] = draft.d[day].slice(0, slot) + level + draft.d[day].slice(slot + 1);
    cell.className = 'l' + level;
    draw();
  }
}

addEventListener('pointerdown', (event) => {
  const element = event.target.closest?.('[data-crono]');
  if (!element || !event.target.closest('[data-c]') || event.button) {
    return;
  }
  paintCell.id = element.dataset.crono;
  if (event.pointerType !== 'touch') {
    event.preventDefault();
  } else {
    event.target.releasePointerCapture?.(event.pointerId);
  }
  paintCell(event);
  const up = () => {
    removeEventListener('pointermove', paintCell);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
  };
  addEventListener('pointermove', paintCell);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});

addEventListener('pointerover', (event) => {
  const element = event.target.closest?.('[data-c]');
  const x = $('#cinfo');
  if (element && x) {
    const [d, i] = element.dataset.c.split(',').map(Number);
    x.textContent = translate(cellLabel(d, i));
  }
});

/** Fasce uguali consecutive di un giorno. */
const daySegments = (x) => {
  const rows = [];
  for (let i = 0; i < 48;) {
    let j = i;
    while (j < 48 && x[j] === x[i]) {
      j++;
    }
    rows.push({
      l: x[i] - 1,
      a: i,
      b: j,
    });
    i = j;
  }
  return rows;
};

/** Griglia settimanale in HTML. */
const scheduleGrid = (v) =>
  v === 'f' ? [0, 1, 2, 3, 4] : v === 'w' ? [5, 6] : v === 'a' ? [0, 1, 2, 3, 4, 5, 6] : [+v];
