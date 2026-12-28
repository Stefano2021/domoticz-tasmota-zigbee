/*
 * Eventi della pagina, aggiornamenti periodici e avvio. Va lasciato per ultimo.
 */

deviceTabs.crono = (device) => {
  if (!app.bridgeSettings) {
    readBridge();
  }
  const key = deviceKey(device);
  const schedule = draftSchedule(device);
  const sv = app.schedules[key];
  const p = currentPlan(schedule);
  const df = hasUnsavedChanges(device);
  const bz = !!app.savingSchedule;
  const cq =
    app.bridgeSettings?.full && schedule.by === 't'
      ? compileSchedules({
          ...app.schedules,
          [key]: normalizeSchedule(schedule),
        })
      : null;
  const oth = deviceList().filter((x) => x !== device && deviceKind(x) === 'thermostat');
  const dv = `data-d="${device.id}"`;
  const w =
    device.values.SystemMode === 0
      ? 'Il termostato è spento: il programma cambia la temperatura impostata ma non lo accende. Metti il modo su Caldo.'
      : device.values.SystemMode === 3
        ? 'Il termostato è in modo Freddo: il programma regola solo il riscaldamento.'
        : device.values.SystemMode === 1 || device.values.TuyaPreset === 1
          ? 'Il termostato segue anche un proprio programma interno, che può cambiare la temperatura. Mettilo su Caldo o Manuale.'
          : '';
  const dsel = (n, x) =>
    `<select name="${n}">${DAY_NAMES.map((y, i) => `<option value="${i}">${y}</option>`).join('')}${x || ''}</select>`;
  const tsel = (n, v) =>
    `<select name="${n}">${Array.from(
      {
        length: 49,
      },
      (_, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${slotToTime(i)}</option>`,
    ).join('')}</select>`;
  return `<section class="panel"><div class="row sp"><label class="c"><input type="checkbox" class="sw" role="switch" data-live="1" data-ch="con" ${dv} ${schedule.on ? 'checked' : ''}><b>Programma ${schedule.on ? 'attivo' : 'spento'}</b></label><div class="row">${df && sv ? '<span class="warn sm">Modifiche non salvate</span>' : ''}${df && sv ? `<button class="btn" data-a="cundo" ${dv}>Annulla modifiche</button>` : ''}<button class="btn p" data-a="csave" ${dv} ${df && !bz ? '' : 'disabled'}>${bz ? 'Scrittura…' : 'Salva programma'}</button></div></div>
   <p>${escapeHtml(sv ? planText(sv) : 'Programma non ancora salvato.')}</p>${executionLine(device, sv || schedule)}${w ? `<p class="note warn">${w}</p>` : ''}</section>
  <section class="panel"><h2>Dove funziona il programma</h2><div class="where" role="radiogroup" aria-label="Dove funziona il programma">${Object.entries(
    EXECUTORS,
  )
    .map(([v, [t, x]]) => {
      const no = v === 'z' && hasNoWeeklyProgram(device);
      return `<label class="${schedule.by === v ? 'sel' : ''}"><input type="radio" name="by" value="${v}" data-live="1" data-ch="cby" ${dv} ${schedule.by === v ? 'checked' : ''} ${no ? 'disabled' : ''}><span><b>${t}</b><br><span class="sm mut">${no ? (isTuya(device) ? 'Non disponibile per i Tuya TS0601, che usano un formato proprio.' : 'Non disponibile: questo modello non ha un programma settimanale interno.') : x}</span></span></label>`;
    })
    .join('')}</div>
   ${cq ? `<p class="sm ${cq.err ? 'bad' : 'mut'}">${escapeHtml(cq.err || `Con questo programma il bridge userà ${cq.need} timer su 16.`)}</p>` : ''}${schedule.by === 'z' && !hasNoWeeklyProgram(device) ? `<div class="row"><p class="sm mut grow">${device.values['0201/0022'] != null ? `Il termostato dichiara fino a ${escapeHtml(device.values['0201/0022'])} fasce al giorno.` : 'Non è ancora noto se questo modello lo supporta.'}</p><button class="btn" data-a="czcheck" ${dv}>Verifica compatibilità</button></div>` : ''}</section>
  <section class="panel"><h2>Temperature</h2><div class="fg">${LEVEL_NAMES.map((n, i) => `<label class="f"><span class="row sm" style="gap:7px"><i class="key l${i + 1}"></i>${n} (°C)</span><input type="number" min="5" max="30" step="0.5" value="${schedule.t[i]}" data-live="1" data-ch="ct_" data-i="${i}" ${dv}></label>`).join('')}</div></section>
  <section class="panel"><div class="row sp"><h2>Settimana</h2><div class="row" role="group" aria-label="Livello da disegnare">${LEVEL_NAMES.map((n, i) => `<button class="btn ${app.brush === i ? 'on' : ''}" aria-pressed="${app.brush === i}" data-a="brush" data-v="${i}"><i class="key l${i + 1}"></i>${n}</button>`).join('')}</div></div>
   <p class="sm mut">Scegli un livello e trascina sulla griglia. Ogni casella vale mezz’ora. <span id="cinfo" class="num" data-keep="1"></span></p>
   <div class="crono" data-crono="${device.id}"><div class="ch"><span></span><div>${[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => `<span style="left:${(h / 24) * 100}%">${h}</span>`).join('')}</div></div>${schedule.d
     .map(
       (x, i) =>
         `<div class="cr"><span>${DAY_NAMES[i].slice(0, 3)}</span><div role="img" aria-label="${DAY_NAMES[i]}: ${daySegments(
           x,
         )
           .map((g) => `${LEVEL_NAMES[g.l]} ${slotToTime(g.a)}–${slotToTime(g.b)}`)
           .join(
             ', ',
           )}">${[...x].map((v, j) => `<i class="l${v}${i === p.day && j === p.i ? ' now' : ''}" data-c="${i},${j}"></i>`).join('')}</div></div>`,
     )
     .join('')}</div>
   <form class="fg" data-f="cband" ${dv}><label class="f">Giorni${dsel('g', '<option value="f">Lunedì–venerdì</option><option value="w">Sabato e domenica</option><option value="a">Tutti i giorni</option>')}</label><label class="f">Dalle${tsel('a', 13)}</label><label class="f">Alle${tsel('b', 17)}</label><label class="f">Livello<select name="l">${LEVEL_NAMES.map((n, i) => `<option value="${i + 1}" ${i === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button class="btn">Imposta fascia</button></form>
   <form class="fg" data-f="ccopy" ${dv}><label class="f">Copia${dsel('s')}</label><label class="f">Sui giorni<select name="g"><option value="f">Lunedì–venerdì</option><option value="w">Sabato e domenica</option><option value="a">Tutti i giorni</option></select></label><button class="btn">Copia giorno</button></form></section>
  <div class="two">${schedule.by === 't' && sv?.by === 't' ? `<section class="panel"><h2>Assenza</h2><p class="mut">Mantiene la temperatura Ridotta e ferma il programma finché non lo riprendi tu.</p><div><button class="btn" data-a="chold" ${dv} ${df || bz ? 'disabled' : ''}>${sv.hold ? 'Riprendi il programma' : 'Inizia assenza'}</button></div>${df ? '<p class="sm mut">Salva prima le modifiche.</p>' : ''}</section>` : ''}${schedule.by === 'd' ? `<section class="panel"><h2>Assenza</h2><p class="mut">Mantiene la temperatura Ridotta fino al giorno indicato, compreso. Poi riprende il programma.</p><div class="row"><div class="grow"><input type="date" aria-label="Assente fino al" min="${todayIso()}" value="${schedule.away || ''}" data-live="1" data-ch="caway" ${dv}></div>${schedule.away ? `<button class="btn" data-a="cback" ${dv}>Togli assenza</button>` : ''}</div></section>` : ''}
  <section class="panel"><h2>Altre operazioni</h2>${oth.length ? `<form class="row" data-f="cother" ${dv}><div class="grow"><select name="to" aria-label="Termostato di destinazione">${oth.map((x) => `<option value="${x.id}">${escapeHtml(deviceLabel(x))}</option>`).join('')}<option value="*">Tutti gli altri termostati</option></select></div><button class="btn" ${sv && !df && !bz ? '' : 'disabled'}>Copia il programma</button></form>${sv && !df ? '' : '<p class="sm mut">Salva prima il programma per poterlo copiare.</p>'}` : ''}<div><button class="btn d" data-a="cdel" ${dv} ${sv && !bz ? '' : 'disabled'}>Elimina programma</button></div><p class="sm mut">Se cambi la temperatura a mano, resta valida fino al prossimo cambio previsto dal programma.</p></section></div>`;
};

document.addEventListener('keydown', (event) => {
  const element = event.target.closest?.('g[data-a]');
  if (element && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    clickActions[element.dataset.a](element);
    draw();
  }
});

document.addEventListener('click', (event) => {
  const element = event.target.closest('[data-a]');
  if (element && !element.disabled) {
    if (element.getAttribute('href') === '#') {
      event.preventDefault();
    }
    clickActions[element.dataset.a](element);
    draw();
  }
});

document.addEventListener('change', (event) => {
  const k = event.target.dataset?.ch;
  if (k) {
    changeActions[k](event.target);
    draw();
  } else if (event.target.name === 'at') {
    const f = event.target.form;
    const r = REPORT_DEFAULTS[event.target.value];
    f.mi.value = r[0];
    f.ma.value = r[1];
    f.ch.value = r[2];
    $('#repch').hidden = isDiscrete(event.target.value);
  }
});

document.addEventListener('input', (event) => {
  const k = event.target.dataset?.in;
  if (k) {
    inputActions[k](event.target);
  }
});

document.addEventListener('submit', (event) => {
  const k = event.target.dataset.f;
  if (k) {
    event.preventDefault();
    submitActions[k](event.target);
    draw();
  }
});

$('#dlg').addEventListener('close', () => {
  if (app.modal) {
    app.modal = null;
    draw();
  }
});

addEventListener('hashchange', () => {
  app.modal = null;
  render();
});

addEventListener('resize', () => {
  draw();
});

if (app.theme) {
  document.documentElement.dataset.theme = app.theme;
}

setInterval(() => autoConfigure().catch((e) => console.error(e)), 1000);

setInterval(() => {
  if (app.join.until && !joinSecondsLeft()) {
    app.join.until = 0;
  }
  if (!document.hidden) {
    draw();
  }
}, 1000);

setInterval(() => {
  if ((mqttClient?.connected && app.status === 'on') || simulator) {
    sendCommand('ZbInfo');
  }
}, 300000);

loadZ2mData();

render();

if (app.connection.url && app.connection.topic && (!app.connection.user || storage.get('pass', ''))) {
  connect((clickActions.pass = storage.get('pass', '')));
}
