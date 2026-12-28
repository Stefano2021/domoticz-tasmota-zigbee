/*
 * Letture e comandi verso i dispositivi.
 */

/**
 * Valori del termostato che ZbInfo non contiene.
 * modo, stato e posizione non sono in ZbInfo: si chiedono al dispositivo, che a batteria risponde solo da sveglio
 */
const THERMOSTAT_READ = {
  Cluster: 0x201,
  Read: [0, 17, 18, 28, 41],
};

/**
 * Lettura che rivela se il termostato ha un programma settimanale interno.
 * il termostato ha un programma settimanale interno? Vimar no; per gli altri lo dice la risposta a WK
 */
const WEEKLY_PROGRAM_READ = {
  Cluster: 0x201,
  Read: [0, 18, 33, 34, 37],
};

/** Vero se il termostato non ha un programma settimanale interno. */
const hasNoWeeklyProgram = (device) =>
  isTuya(device) || /^(Wheel)?Thermostat_v\d/i.test(device.model) || !!device.noWeek;

/** Chiede una volta i valori che mancano in ZbInfo (modo del termostato, posizione della tapparella). */
function readMissingValues(device) {
  const kind = deviceKind(device);
  const now = Date.now();
  if ((device.pn || 0) >= 5 || now - (device.pt || 0) < 60000) {
    return;
  }
  let query;
  if (
    kind === 'thermostat' &&
    !isTuya(device) &&
    (!('SystemMode' in device.values) || device.values.TempTarget == null)
  ) {
    query = THERMOSTAT_READ;
  } else if (kind === 'shutter' && !('CurrentPositionLiftPercentage' in device.values)) {
    query = {
      Read: {
        CurrentPositionLiftPercentage: true,
      },
    };
  }
  if (query) {
    device.pn = (device.pn || 0) + 1;
    device.pt = now;
    sendCommand('ZbSend', {
      Device: device.id,
      ...query,
    });
  }
}

/** Invia ZbSend al dispositivo. */
const zbSend = (device, x, ep) =>
  sendUserCommand('ZbSend', {
    Device: device.id,
    ...(ep
      ? {
          Endpoint: ep,
        }
      : {}),
    ...x,
  });

/** Legge gli attributi indicati. */
const readAttributes = (device, a, ep) =>
  zbSend(
    device,
    {
      Read: Object.fromEntries(a.map((k) => [k, true])),
    },
    ep,
  );

/** Mostra subito il valore nuovo, invia il comando, poi verifica; se non è confermato torna al precedente. */
function setAttribute(device, name, value, send, ep) {
  // aggiorna subito, poi verifica che il dispositivo confermi
  const key = device.id + '|' + name;
  const earlier = pendingChanges.get(key);
  earlier?.t.forEach(clearTimeout);
  const oldValue = earlier ? earlier.old : ep ? device.ep[ep] : device.values[name];
  if (ep) {
    device.ep[ep] = value;
    if (ep === device.endpoints[0]) {
      device.values[name] = value;
    }
  } else {
    device.values[name] = value;
  }
  zbSend(
    device,
    {
      Send: send,
    },
    ep,
  );
  const isSlow = name === 'CurrentPositionLiftPercentage';
  pendingChanges.set(key, {
    old: oldValue,
    ep,
    t: [
      setTimeout(() => readAttributes(device, [name], ep), isSlow ? 12000 : 2500),
      setTimeout(
        () => {
          pendingChanges.delete(key);
          if (ep) {
            device.ep[ep] = oldValue;
            if (ep === device.endpoints[0]) {
              device.values[name] = oldValue;
            }
          } else if (oldValue === undefined) {
            delete device.values[name];
          } else {
            device.values[name] = oldValue;
          }
          toast(`${deviceLabel(device)} non ha confermato il comando`, 1);
          draw();
        },
        isSlow ? 20000 : 7000,
      ),
    ],
  });
  draw();
}

/** Rilegge tutti i valori del dispositivo. */
function refreshDevice(device) {
  const can = capabilities(device);
  const values = device.values;
  const reads = [];
  if (can.endpoints.length) {
    can.endpoints.forEach((endpoint) => reads.push([['Power'], endpoint]));
  }
  if (can.dim) {
    reads.push([['Dimmer']]);
  }
  if (can.color) {
    reads.push([['Hue', 'Sat', 'X', 'Y', 'CT', 'ColorMode']]);
  } else if (can.ct) {
    reads.push([['CT', 'ColorMode']]);
  }
  if (can.shutter) {
    reads.push([['CurrentPositionLiftPercentage']]);
  }
  if (can.heat && !isTuya(device)) {
    sendCommand('ZbSend', {
      Device: device.id,
      ...THERMOSTAT_READ,
    });
  }
  for (const k of ['Temperature', 'Humidity', 'Pressure', 'Illuminance']) {
    if (k in values) {
      reads.push([[k]]);
    }
  }
  if ('ActivePower' in values) {
    reads.push([['ActivePower', 'RMSVoltage']]);
  }
  if (device.battery != null) {
    reads.push([['BatteryPercentage']]);
  }
  for (const [names, endpoint] of reads) {
    sendCommand('ZbSend', {
      Device: device.id,
      ...(endpoint
        ? {
            Endpoint: endpoint,
          }
        : {}),
      Read: Object.fromEntries(names.map((k) => [k, true])),
    });
  }
  sendCommand('ZbInfo', device.id);
  toast(
    device.battery != null
      ? 'Lettura richiesta. Se il dispositivo dorme, sveglialo premendo il suo tasto.'
      : 'Lettura richiesta',
  );
}

/** Avviso temporaneo in basso; bad = true per gli errori. */
function toast(message, isError) {
  const element = document.createElement('div');
  if (isError) {
    element.className = 'bad';
  }
  element.textContent = translate(message);
  const container = $('#toasts');
  container.append(element);
  if (container.children.length > 4) {
    container.firstChild.remove();
  }
  if (container.showPopover) {
    try {
      container.hidePopover();
    } catch {}
    try {
      container.showPopover();
    } catch {}
  }
  setTimeout(() => element.remove(), isError ? 7000 : 3500);
}
