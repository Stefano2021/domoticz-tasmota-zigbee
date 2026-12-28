/*
 * Bridge simulato per la demo e per le prove: createSim(emit) riceve gli stessi comandi di Tasmota
 * e risponde con gli stessi messaggi. emit(canale, suffisso, oggetto), canale = 'stat' o 'tele'.
 * Per provare un caso nuovo si aggiunge un dispositivo con add(...) oppure un comando nello switch.
 */
/* Simulatore di un bridge Tasmota Zigbee: usato dalla modalità demo. Riproduce i formati JSON del firmware. */
function createSim(emit, opt = {}) {
  // emit(kind:'stat'|'tele', suffix, object)
  const find0 = (i) => dev.find((d) => d.Device === i);
  const now = () => Math.floor(Date.now() / 1000);
  const dev = [];
  const add = (Device, Name, IEEEAddr, ModelId, Manufacturer, Endpoints, Config, st, lqi, x = {}) =>
    dev.push({
      Device,
      Name,
      IEEEAddr,
      ModelId,
      Manufacturer,
      Endpoints,
      Config,
      st,
      lqi,
      seen: now() - (x.ago || 20),
      reach: x.reach !== false,
      batt: x.batt,
      role: x.role || (x.batt != null ? 'Device' : 'Router'),
      parent: x.parent || '0x0000',
      groups: x.groups || [],
      binds: x.binds || [],
    });
  add(
    '0xECD0',
    'Lampada studio',
    '0x90FD9FFFFE03B051',
    'TRADFRI bulb E27 WS opal 980lm',
    'IKEA of Sweden',
    [1],
    ['O01', 'L01.2'],
    {
      Power: 1,
      Dimmer: 160,
      CT: 350,
      ColorMode: 2,
    },
    142,
    {
      groups: [100],
    },
  );
  add(
    '0x5ADF',
    'Striscia LED cucina',
    '0x00158D0004A1B2C3',
    'LCX004',
    'Signify Netherlands B.V.',
    [11, 242],
    ['O0B', 'L0B.5'],
    {
      Power: 1,
      Dimmer: 210,
      Hue: 22,
      Sat: 180,
      X: 33000,
      Y: 24500,
      CT: 300,
      ColorMode: 0,
      RGB: 'FF8A3C',
    },
    98,
    {
      groups: [100],
      parent: '0xECD0',
    },
  );
  add(
    '0x8959',
    'Presa lavatrice',
    '0x7CB03EAA0A0292DD',
    'TS011F',
    '_TZ3000_g5xawfcq',
    [1],
    ['O01', 'P01'],
    {
      Power: 1,
      RMSVoltage: 231,
      ActivePower: 412,
      RMSCurrent: 1790,
    },
    176,
  );
  add(
    '0x2916',
    'Sensore camera',
    '0x00124B001F841E41',
    'TH01',
    'eWeLink',
    [1],
    ['T01'],
    {
      Temperature: 20.4,
      Humidity: 51.2,
    },
    88,
    {
      batt: 87,
      parent: '0x8959',
    },
  );
  add(
    '0x8F20',
    'Porta ingresso',
    '0x00158D00036B50AE',
    'SNZB-04',
    'eWeLink',
    [1],
    ['A01.2'],
    {
      ZoneType: 21,
      ZoneStatus: 0,
      Contact: 0,
    },
    61,
    {
      batt: 100,
    },
  );
  add(
    '0x128F',
    'Movimento corridoio',
    '0x00158D0002AB3177',
    'SNZB-03',
    'eWeLink',
    [1],
    ['A01.1', 'I01'],
    {
      Occupancy: 0,
      ZoneType: 13,
      Illuminance: 140,
    },
    120,
    {
      batt: 54,
      parent: '0xECD0',
    },
  );
  add(
    '0x3476',
    'Telecomando divano',
    '0x000D6FFFFE8A11C2',
    'TRADFRI on/off switch',
    'IKEA of Sweden',
    [1],
    [],
    {},
    75,
    {
      batt: 34,
      ago: 5400,
      binds: [
        {
          Cluster: '0x0006',
          Endpoint: 1,
          ToGroup: 100,
        },
      ],
    },
  );
  add(
    '0x4C21',
    'Tapparella salotto',
    '0xA4C138D2F0B1E8A4',
    'TS130F',
    '_TZ3000_vd43bbfq',
    [1],
    [],
    {
      CurrentPositionLiftPercentage: 35,
    },
    133,
  );
  add(
    '0x71AA',
    'Termostato bagno',
    '0xCC86ECFFFE10D511',
    'SPZB0001',
    'Eurotronic',
    [1],
    ['T01'],
    {
      LocalTemperature: 21.3,
      OccupiedHeatingSetpoint: 22,
      PIHeatingDemand: 40,
      SystemMode: 4,
      '0201/0029': 1,
      '0201/0021': 42,
      '0201/0022': 6,
      '0201/0025': 0,
    },
    54,
    {
      batt: 72,
      parent: '0x8959',
    },
  );
  add(
    '0x7D02',
    'Valvola camera',
    '0xA4C13852A6E17B90',
    'TS0601',
    '_TZE200_ckud7u2l',
    [1],
    [],
    {
      LocalTemperature: 19.5,
      TuyaTempTarget: 20,
      TuyaPreset: 2,
      TuyaValvePosition: 15,
      TuyaWindowDetection: 0,
    },
    70,
    {
      batt: 65,
    },
  );
  add(
    '0xB03E',
    'Interruttore scala',
    '0x60A423FFFE5F9D10',
    'TS0012',
    '_TZ3000_jl7qyupf',
    [1, 2],
    ['O01', 'O02'],
    {
      Power: 0,
    },
    151,
  );
  add(
    '0x6E07',
    'Perdita acqua',
    '0x00158D0007C2D3E4',
    'lumi.sensor_wleak.aq1',
    'LUMI',
    [1],
    ['A01.4'],
    {
      ZoneType: 42,
      ZoneStatus: 0,
      Water: 0,
    },
    0,
    {
      batt: 91,
      reach: false,
      ago: 93000,
    },
  );
  add(
    '0x5B31',
    'Termostato soggiorno',
    '0xF4CE36AABB112233',
    'WheelThermostat_v1.0',
    'Vimar',
    [10, 242],
    ['T0A'],
    {
      LocalTemperature: 18.2,
      OccupiedHeatingSetpoint: 19,
      OccupiedCoolingSetpoint: 26,
      SystemMode: 4,
      '0201/0029': 1,
    },
    74,
  );
  add(
    '0x1831',
    'Luce ingresso',
    '0x000474000A1B2C3D',
    'Light switch with neutral',
    'Legrand',
    [1],
    ['O01'],
    {
      Power: 0,
    },
    166,
  );
  add('0x2773', 'Telecomando ingresso', '0x000474000B2C3D4E', 'Remote switch', 'Legrand', [1], [], {}, 120, {
    batt: 90,
  });
  find0('0x8959').noScenes = true; // per provare un dispositivo senza cluster 0x0005
  find0('0x1831').cls = ['0x0000', '0x0003', '0x0006', '0x000F', '0xFC01'];
  find0('0x2773').cls = ['0x0000', '0x0001', '0x0003', '0x0020'];
  const so = {
    83: 0,
    89: 0,
    100: 0,
    101: 0,
    110: 0,
    112: 0,
    116: 0,
    118: 0,
    119: 0,
    120: 0,
    125: 0,
  };
  let join = null;
  let tOn = 0;
  let tz = opt.tz || 0;
  const RU = {
    1: {
      t: '',
      on: 0,
      once: 0,
    },
    2: {
      t: '',
      on: 0,
      once: 0,
    },
    3: {
      t: '',
      on: 0,
      once: 0,
    },
  };
  const TI = {};
  if (opt.rule1) {
    RU[1].t = opt.rule1;
    RU[1].on = 1;
  }
  if (opt.timer1) {
    TI[1] = opt.timer1;
  }
  const T = [];
  const later = (f, ms) => {
    const t = setTimeout(f, ms);
    T.push(t);
    if (T.length > 400) {
      T.splice(0, 200);
    }
  };
  const find = (s) => {
    s = String(s ?? '').trim();
    return dev.find((d) => d.Device.toLowerCase() === s.toLowerCase() || d.Name === s || d.IEEEAddr === s);
  };
  const rec = (d, a, k = 'ZbReceived') => {
    if (k === 'ZbReceived') {
      d.seen = now();
      d.reach = true;
    }
    emit('tele', 'SENSOR', {
      [k]: {
        [so[83] && d.Name ? d.Name : d.Device]: {
          Device: d.Device,
          ...(d.Name
            ? {
                Name: d.Name,
              }
            : {}),
          ...a,
          ...(k === 'ZbReceived'
            ? {
                Endpoint: a.Endpoint || d.Endpoints[0],
                LinkQuality: d.lqi,
              }
            : {}),
        },
      },
    });
  };
  const stat = (o) => emit('stat', 'RESULT', o);
  const done = (c) =>
    stat({
      [c]: 'Done',
    });
  const state = (o) =>
    emit('tele', 'RESULT', {
      ZbState: o,
    });
  const base = (d) => ({
    IEEEAddr: d.IEEEAddr,
    ...(d.ModelId
      ? {
          ModelId: d.ModelId,
        }
      : {}),
    ...(d.Manufacturer
      ? {
          Manufacturer: d.Manufacturer,
        }
      : {}),
    Endpoints: d.Endpoints,
    Config: d.Config,
  });
  // come nel firmware, ZbInfo riporta solo gli attributi memorizzati e con nomi propri
  const EXP =
    /^(Power|Dimmer|ThSetpoint|TempTarget|Hue|Sat|X|Y|RGB|CT|ColorMode|Illuminance|Temperature|Pressure|Humidity|Occupancy|CO2|ZoneType|ZoneStatus|RMSVoltage|ActivePower)$/;
  const REN = {
    LocalTemperature: 'Temperature',
    OccupiedHeatingSetpoint: 'TempTarget',
    TuyaTempTarget: 'TempTarget',
    PIHeatingDemand: 'ThSetpoint',
    TuyaValvePosition: 'ThSetpoint',
  };
  const kept = (s) =>
    Object.fromEntries(
      Object.entries(s)
        .map(([k, v]) => [REN[k] || k, v])
        .filter(([k]) => EXP.test(k)),
    );
  const info = (d) =>
    rec(
      d,
      {
        ...base(d),
        ...kept(d.st),
        Reachable: d.reach,
        ...(d.batt != null
          ? {
              BatteryPercentage: d.batt,
            }
          : {}),
        LastSeen: now() - d.seen,
        LastSeenEpoch: d.seen,
        LinkQuality: d.lqi,
      },
      'ZbInfo',
    );
  /* Scene, cluster 0x0005: comando con nome {"RecallScene":"100,1"} oppure grezzo "0005!05/640001" */
  function readSceneCommand(command) {
    const raw = /^0005!([0-9A-F]{2})\/?([0-9A-F]*)$/i.exec(typeof command === 'string' ? command : '');
    if (raw) {
      return { id: parseInt(raw[1], 16), bytes: (raw[2].match(/../g) || []).map((x) => parseInt(x, 16)) };
    }
    const names = { ViewScene: 1, RemoveScene: 2, StoreScene: 4, RecallScene: 5, GetSceneMembership: 6 };
    for (const name in names) {
      if (command?.[name] != null) {
        const [group, scene] = String(command[name]).split(',').map(Number);
        return { id: names[name], bytes: [group & 255, group >> 8, scene || 0] };
      }
    }
    return null;
  }
  /* d.scenes: { "<gruppo>,<scena>": byte che seguono gruppo e scena in AddScene } */
  function sceneCommand(d, { id, bytes }, isGroupcast) {
    const command = '0005!' + id.toString(16).toUpperCase().padStart(2, '0');
    if (d.noScenes) {
      if (!isGroupcast) {
        emit('tele', 'RESULT', {
          ZbResponse: {
            Device: d.Device,
            Command: command,
            Status: 129,
            StatusMessage: 'UNSUP_CLUSTER_COMMAND',
            Endpoint: 1,
          },
        });
      }
      return;
    }
    const hex = (list) => list.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join('');
    const group = bytes[0] | (bytes[1] << 8);
    const key = group + ',' + bytes[2];
    const scenes = (d.scenes ??= {});
    const s = d.st;
    const inGroup = d.groups.includes(group);
    const reply = (name, Status, extra) =>
      rec(d, {
        [name + 'Status']: Status,
        [name + 'StatusMsg']: Status ? 'ERROR' : 'SUCCESS',
        GroupId: group,
        ...(id === 6 ? {} : { SceneId: bytes[2] }),
        ...extra,
      });
    if (id === 5) {
      const data = scenes[key];
      for (let i = 3; data && i + 3 <= data.length; i += 3 + data[i + 2]) {
        const cluster = data[i] | (data[i + 1] << 8);
        const value = data[i + 3];
        if (cluster === 6) {
          s.Power = value;
        } else if (cluster === 8) {
          s.Dimmer = value;
        } else if (cluster === 0x102) {
          s.CurrentPositionLiftPercentage = value;
        } else if (cluster === 0x300) {
          s.X = value | (data[i + 4] << 8);
          s.Y = data[i + 5] | (data[i + 6] << 8);
        }
      }
    } else if (id === 0) {
      if (inGroup) {
        scenes[key] = bytes.slice(3);
      }
      reply('AddScene', inGroup ? 0 : 133);
    } else if (id === 4) {
      if (inGroup) {
        const data = [0, 0, 0];
        if (s.Power != null) {
          data.push(6, 0, 1, +s.Power);
        }
        if (s.Dimmer != null) {
          data.push(8, 0, 1, s.Dimmer);
        }
        if (s.X != null) {
          data.push(0, 3, 4, s.X & 255, s.X >> 8, s.Y & 255, s.Y >> 8);
        }
        if (s.CurrentPositionLiftPercentage != null) {
          data.push(2, 1, 1, s.CurrentPositionLiftPercentage);
        }
        scenes[key] = data;
      }
      reply('StoreScene', inGroup ? 0 : 133);
    } else if (id === 1) {
      reply('ViewScene', scenes[key] ? 0 : 139, { ScenePayload: hex(scenes[key] || []) });
    } else if (id === 2) {
      const existed = key in scenes;
      delete scenes[key];
      if (!isGroupcast) {
        reply('RemoveScene', existed ? 0 : 139);
      }
    } else if (id === 6) {
      const ids = Object.keys(scenes)
        .filter((k) => k.startsWith(group + ','))
        .map((k) => +k.split(',')[1]);
      reply('GetSceneMembership', 0, { Capacity: 16, ScenePayload: hex([ids.length, ...ids]) });
    }
  }
  function send(p) {
    const lc = {};
    for (const k in p) {
      lc[k.toLowerCase()] = p[k];
    }
    const g = lc.group;
    const t = g != null ? dev.filter((d) => d.groups.includes(+g)) : [find(lc.device)];
    if (!t[0] && g == null) {
      return stat({
        ZbSend: 'Unknown device',
      });
    }
    done('ZbSend');
    const sceneCall = readSceneCommand(lc.send);
    if (sceneCall) {
      return t.forEach((d) => later(() => d.reach && sceneCommand(d, sceneCall, g != null)));
    }
    const w = /^0201!(\d\d)\/?(.*)$/.exec(typeof lc.send === 'string' ? lc.send : '');
    if (w) {
      const d = t[0];
      later(() => {
        if (!d.reach) {
          return;
        }
        if (d.Device !== '0x71AA') {
          return emit('tele', 'SENSOR', {
            ZbResponse: {
              Device: d.Device,
              Command: '0201!' + w[1],
              Status: 129,
              StatusMessage: 'UNSUP_CLUSTER_COMMAND',
              Endpoint: 1,
            },
          });
        }
        d.wk = d.wk || {};
        if (w[1] === '01') {
          const m = parseInt(w[2].slice(2, 4), 16);
          for (let b = 0; b < 7; b++) {
            if ((m >> b) & 1) {
              d.wk[b] = w[2];
            }
          }
        }
        if (w[1] === '02') {
          const b = Math.log2(parseInt(w[2].slice(0, 2), 16));
          const x = d.wk[b];
          if (x) {
            rec(d, {
              '0201?00': x.slice(0, 2) + w[2].slice(0, 2) + x.slice(4),
            });
          }
        }
        if (w[1] === '03') {
          d.wk = {};
        }
      }, 200);
      return;
    }
    const gz = /^([0-9A-F]{4})([_!])([0-9A-F]{2})\/?([0-9A-F]*)$/i.exec(
      typeof lc.send === 'string' ? lc.send : '',
    );
    if (gz && t[0]) {
      const d = t[0];
      const H = gz[1].toUpperCase();
      const c = gz[3].toUpperCase();
      const b = gz[4].match(/../g)?.map((x) => parseInt(x, 16)) || [];
      const ep = lc.endpoint || d.Endpoints[0];
      const w = (i) => b[i] | (b[i + 1] << 8);
      const hx = (v) => v.toString(16).toUpperCase().padStart(4, '0');
      const NM = {
        '0006/0000': 'Power',
        '0008/0000': 'Dimmer',
        '0B04/050B': 'ActivePower',
        '0B04/0505': 'RMSVoltage',
        '0B04/0508': 'RMSCurrent',
        '0402/0000': 'Temperature',
        '0405/0000': 'Humidity',
        '0001/0021': 'BatteryPercentage',
        '0201/0000': 'LocalTemperature',
        '0201/0012': 'OccupiedHeatingSetpoint',
        '0201/0011': 'OccupiedCoolingSetpoint',
        '0201/001C': 'SystemMode',
        '0102/0008': 'CurrentPositionLiftPercentage',
      };
      const LN = (y) =>
        y === 0x10 || y === 0x30
          ? 1
          : y >= 0x18 && y < 0x28
            ? (y & 7) + 1
            : y >= 0x28 && y < 0x30
              ? (y & 7) + 1
              : y === 0x39 || y >= 0xe0
                ? 4
                : y === 0x09 || y === 0x31
                  ? 2
                  : 1;
      const AN = (y) => (y >= 0x20 && y < 0x30) || y === 0x39 || (y >= 0xe0 && y < 0xe3);
      later(() => {
        if (!d.reach) {
          return;
        }
        d.raw =
          d.raw ||
          (d.Device === '0x1831'
            ? {
                'FC01/0001': 0,
                'FC01/0002': 1,
              }
            : {});
        d.rr = d.rr || {};
        const rsp = (Command, Status = 0) =>
          emit('tele', 'RESULT', {
            ZbResponse: {
              Device: d.Device,
              Command,
              Status,
              StatusMessage: Status ? 'UNSUPPORTED_ATTRIBUTE' : 'SUCCESS',
              Endpoint: ep,
            },
          });
        if (gz[2] === '!') {
          const n = parseInt(c, 16);
          const t = d.st;
          if (H === '0006' && n < 3) {
            t.Power = n === 2 ? +!t.Power : n;
            rec(d, {
              Endpoint: ep,
              Power: t.Power,
            });
          }
          if (H === '0008') {
            t.Dimmer = b[0];
            t.Power = +(b[0] > 0);
          }
          if (H === '0102') {
            t.CurrentPositionLiftPercentage =
              n === 5 ? b[0] : n === 0 ? 0 : n === 1 ? 100 : t.CurrentPositionLiftPercentage;
          }
          return rsp(H + '!' + c);
        }
        if (c === '06') {
          for (let i = 0; i < b.length;) {
            const y = b[i + 3];
            d.rr[ep + H + '/' + hx(w(i + 1))] = {
              MinInterval: w(i + 4),
              MaxInterval: w(i + 6),
              ch: AN(y),
            };
            i += 8 + (AN(y) ? LN(y) : 0);
          }
          (d.sent = d.sent || []).push(gz[0]);
          if (H === '0102') {
            return rsp(H + '!06', 134);
          }
          return rec(d, {
            Endpoint: ep,
            ConfigResponse: {},
          });
        }
        if (c === '08') {
          const R = {};
          for (let i = 0; i < b.length; i += 3) {
            const k = H + '/' + hx(w(i + 1));
            const q = d.rr[ep + k];
            R[k] =
              q && H !== '0102'
                ? {
                    ...(NM[k]
                      ? {
                          [NM[k]]: true,
                        }
                      : {}),
                    MinInterval: q.MinInterval,
                    MaxInterval: q.MaxInterval === 65535 ? 4294967295 : q.MaxInterval,
                    ...(q.ch
                      ? {
                          ReportableChange: 1,
                        }
                      : {}),
                  }
                : {
                    Status: 139,
                    StatusMsg: 'NOT_FOUND',
                  };
          }
          return rec(d, {
            Endpoint: ep,
            ReadConfig: R,
          });
        }
        if (c === '02') {
          for (let i = 0; i < b.length;) {
            const y = b[i + 2];
            const n = LN(y);
            let v = 0;
            for (let q = n; q--;) {
              v = v * 256 + b[i + 3 + q];
            }
            const kk = H + '/' + hx(w(i));
            if (NM[kk] && d.st[NM[kk]] != null) {
              d.st[NM[kk]] = /Setpoint/.test(NM[kk]) ? v / 100 : v;
            } else {
              d.raw[kk] = v;
            }
            i += 3 + n;
          }
          (d.sent = d.sent || []).push([lc.manuf, gz[0]].join());
          return rsp(H + '_04');
        }
        if (c === '00') {
          const r = {};
          for (let i = 0; i < b.length; i += 2) {
            const k = H + '/' + hx(w(i));
            if (k === '0000/0005') {
              r.ModelId = d.ModelId;
            } else if (k === '0000/0004') {
              r.Manufacturer = d.Manufacturer;
            } else if (k === '0000/0006') {
              r.DateCode = '20240101';
            } else if (k === '0020/0000') {
              r[k] = 14400;
            } else if (k === '0001/0020' && d.batt != null) {
              r.BatteryVoltage = 2.9;
            } else if (k in d.raw) {
              r[k] = d.raw[k];
            } else if (d.st[NM[k]] != null) {
              r[NM[k]] = d.st[NM[k]];
            } else if (H === '0B04' && b[i + 1] === 6) {
              r[
                {
                  0: 'ACVoltageMultiplier',
                  1: 'ACVoltageDivisor',
                  2: 'ACCurrentMultiplier',
                  3: 'ACCurrentDivisor',
                  4: 'ACPowerMultiplier',
                  5: 'ACPowerDivisor',
                }[b[i]]
              ] = [1, 10, 1, 1000, 1, 10][b[i]];
            }
          }
          if (Object.keys(r).length) {
            rec(d, {
              Endpoint: ep,
              ...r,
            });
          }
          return;
        }
      }, 150);
      return;
    }
    for (const d of t) {
      later(() => {
        if (!d.reach) {
          return;
        }
        const s = lc.send;
        const r = {};
        if (s) {
          for (const k in s) {
            const v = s[k];
            if (k === 'Power') {
              if (lc.endpoint && d.Endpoints.length > 1 && d.Config.length > 1) {
                d.epw = d.epw || {};
                const n = v === 2 ? +!d.epw[lc.endpoint] : +!!v;
                d.epw[lc.endpoint] = n;
                r.Power = n;
                r.Endpoint = lc.endpoint;
                continue;
              }
              const n = v === 2 || v === 'toggle' ? +!d.st.Power : +!!v;
              d.st.Power = n;
              if ('ActivePower' in d.st) {
                d.st.ActivePower = n ? 405 : 0;
                r.ActivePower = d.st.ActivePower;
              }
              r.Power = n;
              if (lc.endpoint) {
                r.Endpoint = lc.endpoint;
              }
            } else if (k === 'Dimmer') {
              d.st.Dimmer = r.Dimmer = v;
              d.st.Power = r.Power = +(v > 0);
            } else if (k === 'CT') {
              d.st.CT = r.CT = v;
              d.st.ColorMode = r.ColorMode = 2;
            } else if (k === 'Color') {
              [d.st.X, d.st.Y] = v.split(',').map(Number);
              r.X = d.st.X;
              r.Y = d.st.Y;
              d.st.ColorMode = r.ColorMode = 1;
              delete d.st.RGB;
            } else if (/^Shutter/.test(k)) {
              const to =
                k === 'ShutterOpen'
                  ? 0
                  : k === 'ShutterClose'
                    ? 100
                    : k === 'ShutterLift'
                      ? v
                      : d.st.CurrentPositionLiftPercentage;
              d.st.CurrentPositionLiftPercentage = r.CurrentPositionLiftPercentage = to;
            } else if (k === 'AddGroup') {
              const dup = d.groups.includes(v);
              if (!dup) {
                d.groups.push(v);
              }
              Object.assign(r, {
                '0004<00': '006400',
                AddGroup: v,
                AddGroupStatus: dup ? 138 : 0,
                AddGroupStatusMsg: dup ? 'DUPLICATE_EXISTS' : 'SUCCESS',
              });
            } else if (k === 'RemoveGroup') {
              d.groups = d.groups.filter((x) => x !== v);
              Object.assign(r, {
                RemoveGroup: v,
                RemoveGroupStatus: 0,
                RemoveGroupStatusMsg: 'SUCCESS',
              });
            } else if (k === 'GetAllGroups') {
              Object.assign(r, {
                '0004<02': 'FF00',
                GetGroupCapacity: 255,
                GetGroupCount: d.groups.length,
                GetGroup: [...d.groups],
              });
            }
          }
        }
        if (lc.write && Object.keys(lc.write).some((k) => /^0201\//.test(k) && !(k.split('%')[0] in d.st))) {
          return emit('tele', 'RESULT', {
            ZbResponse: {
              Device: d.Device,
              Command: '0201_04',
              Status: 134,
              StatusMessage: 'UNSUPPORTED_ATTRIBUTE',
              Endpoint: d.Endpoints[0],
            },
          });
        }
        if (lc.write) {
          if ('SystemMode' in lc.write) {
            d.st['0201/0029'] = +(lc.write.SystemMode === 4);
          }
          Object.assign(d.st, lc.write);
          Object.assign(r, lc.write);
        }
        if (Array.isArray(lc.read)) {
          const N = {
            0: 'LocalTemperature',
            17: 'OccupiedCoolingSetpoint',
            18: 'OccupiedHeatingSetpoint',
            28: 'SystemMode',
            41: '0201/0029',
            33: '0201/0021',
            34: '0201/0022',
            37: '0201/0025',
          };
          if (+lc.cluster === 513) {
            for (const a of lc.read) {
              if (N[a] in d.st) {
                r[N[a]] = d.st[N[a]];
              }
            }
          }
        } else if (lc.read) {
          for (const k in lc.read) {
            if (k === 'Power' && lc.endpoint) {
              r.Power = (d.epw || {})[lc.endpoint] ?? 0;
              r.Endpoint = lc.endpoint;
            } else if (k in d.st) {
              r[k] = d.st[k];
            } else if (k === 'BatteryPercentage' && d.batt != null) {
              r[k] = d.batt;
            } else if ((k === 'ModelId' || k === 'Manufacturer') && d[k]) {
              r[k] = d[k];
            }
          }
        }
        if (lc.readconfig) {
          const AT = {
            Power: '0006/0000',
            Dimmer: '0008/0000',
            ActivePower: '0B04/050B',
            RMSVoltage: '0B04/0505',
            Temperature: '0402/0000',
            Humidity: '0405/0000',
            BatteryPercentage: '0001/0021',
            LocalTemperature: '0201/0000',
            OccupiedHeatingSetpoint: '0201/0012',
            SystemMode: '0201/001C',
            CurrentPositionLiftPercentage: '0102/0008',
            Occupancy: '0406/0000',
            CT: '0300/0007',
          };
          const ff = (v) => (v === 65535 ? 4294967295 : v);
          r.Endpoint = lc.endpoint || d.Endpoints[0];
          r.ReadConfig = Object.fromEntries(
            Object.keys(lc.readconfig).map((k) => {
              const c = (d.rc || {})[r.Endpoint + k];
              return [
                AT[k] || k,
                c === null
                  ? {
                      [k]: true,
                      Status: 139,
                      StatusMsg: 'NOT_FOUND',
                    }
                  : {
                      [k]: true,
                      MinInterval: ff(c ? c.MinInterval : 1),
                      MaxInterval: ff(c ? c.MaxInterval : 3600),
                      ...(/^(Power|Occupancy|SystemMode)$/.test(k)
                        ? {}
                        : {
                            ReportableChange: c ? c.ReportableChange || 0 : 1,
                          }),
                    },
              ];
            }),
          );
        }
        if (lc.config) {
          const e = lc.endpoint || d.Endpoints[0];
          for (const k in lc.config) {
            if (k === 'RMSVoltage') {
              return rec(d, {
                ConfigResponse: {
                  RMSVoltage: {
                    Status: 140,
                    StatusMsg: 'UNREPORTABLE_ATTRIBUTE',
                  },
                },
              });
            }
            d.rc = {
              ...d.rc,
              [e + k]: k === 'Dimmer' && lc.config[k].MaxInterval === 65535 ? null : lc.config[k],
            };
          }
          return rec(d, {
            ConfigResponse: {},
          });
        }
        if (Object.keys(r).length) {
          rec(d, r);
        }
      }, 350);
    }
  }
  function handle(cmd, p) {
    p = String(p ?? '').trim();
    let j = null;
    try {
      j = JSON.parse(p);
    } catch {}
    const c = cmd.toLowerCase();
    const so_ = c.match(/^setoption(\d+)$/);
    const d = find(p.split(',')[0]);
    const need = () => {
      if (!d) {
        stat({
          [cmd]: 'Unknown device',
        });
        return 1;
      }
    };
    // il simulatore si usa anche da solo nelle prove, quindi non legge OPTION_COMMANDS
    const synonyms = {
      zbnamekey: 83,
      zbdevicetopic: 89,
      zbnoprefix: 100,
      zbendpointsuffix: 101,
      zbnoautobind: 110,
      zbnametopic: 112,
      zbnoautoquery: 116,
      zbreceivedtopic: 118,
      zbomitdevice: 119,
      zbendpointtopic: 120,
    };
    if (synonyms[c]) {
      return handle('SetOption' + synonyms[c], p);
    }
    if (so_) {
      if (p !== '') {
        so[so_[1]] = /^(1|on)$/i.test(p) ? 1 : 0;
      }
      return stat({
        ['SetOption' + so_[1]]: so[so_[1]] ? 'ON' : 'OFF',
      });
    }
    const ru = c.match(/^rule([1-3])$/);
    const ti = c.match(/^timer(\d+)$/);
    const tj = (i) => ({
      Enable: 0,
      Mode: 0,
      Time: '00:00',
      Window: 0,
      Days: '0000000',
      Repeat: 0,
      Action: 0,
      ...TI[i],
    });
    if (ru) {
      const x = RU[ru[1]];
      if (/^\d+$/.test(p)) {
        const n = +p;
        if (n < 2) {
          x.on = n;
        } else if (n === 4 || n === 5) {
          x.once = n - 4;
        }
      } else if (p === '"') {
        x.t = '';
      } else if (p) {
        if (p.length >= 511 && !/^\+/.test(p)) {
          return stat({
            [cmd]: x.t,
          });
        }
        x.t = p;
      }
      return stat({
        [cmd]: {
          State: x.on ? 'ON' : 'OFF',
          Once: x.once ? 'ON' : 'OFF',
          StopOnError: 'OFF',
          Length: x.t.length,
          Free: 511 - x.t.length,
          Rules: x.t,
        },
      });
    }
    if (ti) {
      if (p === '0') {
        delete TI[ti[1]];
      } else if (j) {
        const e = {
          ...tj(ti[1]),
          ...j,
          Action: 3,
        };
        e.Days = [...String(e.Days)].map((x) => (x === '-' || x === '0' ? 0 : 1)).join('');
        TI[ti[1]] = e;
      }
      return stat({
        ['Timer' + ti[1]]: tj(ti[1]),
      });
    }
    if (c === 'timers') {
      if (p !== '') {
        tOn = +p;
      }
      return stat({
        Timers: tOn ? 'ON' : 'OFF',
        ...Object.fromEntries(
          Array.from(
            {
              length: 16,
            },
            (_, i) => ['Timer' + (i + 1), tj(i + 1)],
          ),
        ),
      });
    }
    switch (c) {
      case 'status': {
        const n = p;
        if (n === '7') {
          const d = new Date(Date.now() + tz * 6e4);
          const q = (x) => String(x).padStart(2, '0');
          return emit('stat', 'STATUS7', {
            StatusTIM: {
              UTC: '',
              Local: `${d.getFullYear()}-${q(d.getMonth() + 1)}-${q(d.getDate())}T${q(d.getHours())}:${q(d.getMinutes())}:${q(d.getSeconds())}`,
              Timezone: tz ? '+00:00' : 99,
            },
          });
        }
        if (n === '2') {
          emit('stat', 'STATUS2', {
            StatusFWR: {
              Version: '14.4.1(zbbridge)',
              Hardware: 'ESP8266EX',
            },
          });
        }
        if (n === '5') {
          emit('stat', 'STATUS5', {
            StatusNET: {
              Hostname: 'zbbridge-demo',
              IPAddress: '192.168.1.50',
            },
          });
        }
        if (n === '11') {
          emit('stat', 'STATUS11', {
            StatusSTS: {
              Uptime: '12T04:31:10',
              Wifi: {
                RSSI: 78,
                Signal: -61,
              },
            },
          });
        }
        return;
      }
      case 'zbstatus0':
        return stat({
          ZbStatus0: {
            Device: '0x0000',
            IEEEAddr: '0x00124B0026B684E4',
            TotalDevices: dev.length,
          },
        });
      case 'zbstatus':
      case 'zbstatus1':
        return stat({
          ZbStatus1: (p ? [d] : dev).map((d) => ({
            Device: d.Device,
            ...(d.Name
              ? {
                  Name: d.Name,
                }
              : {}),
          })),
        });
      case 'zbstatus2':
        if (need()) {
          return;
        }
        return stat({
          ZbStatus2: [
            {
              Device: d.Device,
              Name: d.Name,
              ...base(d),
            },
          ],
        });
      case 'zbinfo':
        if (p) {
          if (need()) {
            return;
          }
          info(d);
        } else {
          dev.forEach(info);
        }
        return done('ZbInfo');
      case 'zbconfig':
        return stat({
          ZbConfig: {
            Channel: 20,
            PanID: '0x1A63',
            ExtPanID: '0xCCCCCCCC1A63CCCC',
            KeyL: '0x1122334455667788',
            KeyH: '0x99AABBCCDDEEFF00',
            TxRadio: 20,
          },
        });
      case 'backlog0':
      case 'backlog':
        if (/Timezone 99/i.test(p)) {
          tz = 0;
        }
        return;
      case 'zbname':
        if (need()) {
          return;
        }
        d.Name = p.split(',')[1] || '';
        return stat({
          [d.Device]: {
            Name: d.Name,
          },
        });
      case 'zbsend':
        return j
          ? send(j)
          : stat({
              ZbSend: 'Invalid JSON',
            });
      case 'zbping':
        if (need()) {
          return;
        }
        done('ZbPing');
        if (d.reach) {
          later(
            () =>
              emit('tele', 'SENSOR', {
                ZbPing: {
                  Device: d.Device,
                  IEEEAddr: d.IEEEAddr,
                  Name: d.Name,
                },
              }),
            200,
          );
        }
        return;
      case 'zblight':
        if (need()) {
          return;
        }
        {
          const n = +p.split(',')[1];
          if (!isNaN(n)) {
            const e = d.Endpoints[0].toString(16).toUpperCase().padStart(2, '0');
            d.Config = d.Config.filter((x) => x[0] !== 'L');
            if (n >= 0) {
              d.Config.push(`L${e}.${n}`);
            }
          }
        }
        return done('ZbLight');
      case 'zbprobe':
        if (need()) {
          return;
        }
        done(cmd);
        d.Endpoints.forEach((e, i) =>
          later(
            () =>
              state({
                Status: 33,
                Device: d.Device,
                Endpoint: '0x' + e.toString(16).padStart(2, '0').toUpperCase(),
                ProfileId: '0x0104',
                InClusters:
                  e === 242 ? [] : d.cls || ['0x0000', '0x0003', '0x0006', '0x0201', '0x0B04', '0x0702'],
                OutClusters: d.Device === '0x2773' ? ['0x0006', '0x0008', '0x0019'] : ['0x0019'],
              }),
            200 + i * 150,
          ),
        );
        return;
      case 'zbleave':
      case 'zblisten1':
      case 'zbrestore':
      case 'zboccupancy':
        return done(cmd);
      case 'zbmodelid':
      case 'zbenroll':
      case 'zbcie':
      case 'zbemulation':
        return need() || done(cmd);
      case 'zbsave':
      case 'zbdata':
      case 'zbload':
      case 'zbunload':
      case 'zbloaddump':
      case 'zbscan':
      case 'zbreset':
        return done(cmd);
      case 'zbforget':
        if (need()) {
          return;
        }
        dev.splice(dev.indexOf(d), 1);
        return done('ZbForget');
      case 'zbbindstate':
        if (need()) {
          return;
        }
        done('ZbBindState');
        later(
          () =>
            emit('tele', 'RESULT', {
              ZbBindState: {
                Device: d.Device,
                Name: d.Name,
                Status: 0,
                StatusMessage: 'SUCCESS',
                Total: d.binds.length,
                Start: 1,
                Bindings: d.binds,
              },
            }),
          300,
        );
        return;
      case 'zbbind':
      case 'zbunbind': {
        const s = find(j && j.Device);
        if (!s) {
          return stat({
            [cmd]: 'Unknown source device',
          });
        }
        done(cmd);
        const cl = '0x' + (+j.Cluster).toString(16).toUpperCase().padStart(4, '0');
        const t = j.ToDevice && find(j.ToDevice);
        const e = {
          Cluster: cl,
          Endpoint: +j.Endpoint || 1,
          ...(j.ToGroup != null
            ? {
                ToGroup: +j.ToGroup,
              }
            : {
                ToDevice: t ? t.IEEEAddr : '0x00124B0026B684E4',
                ToEndpoint: +j.ToEndpoint || 1,
              }),
        };
        const K = JSON.stringify(e);
        s.binds = s.binds.filter((x) => JSON.stringify(x) !== K);
        if (c === 'zbbind') {
          s.binds.push(e);
        }
        later(
          () =>
            emit('tele', 'RESULT', {
              [cmd]: {
                Device: s.Device,
                Name: s.Name,
                Status: 0,
                StatusMessage: 'SUCCESS',
              },
            }),
          300,
        );
        return;
      }
      case 'zbmap':
        done('ZbMap');
        ['0x0000', ...dev.filter((d) => d.role === 'Router').map((d) => d.Device)].forEach((id, i) =>
          later(
            () => {
              const M = [];
              dev.forEach((d) => {
                if (d.reach && d.parent === id && d.Device !== id) {
                  M.push({
                    Device: d.Device,
                    Name: d.Name,
                    DeviceType: d.role,
                    RxOnWhenIdle: d.role === 'Router',
                    Relationship: d.role === 'Router' ? 'Sibling' : 'Child',
                    PermitJoin: false,
                    Depth: id === '0x0000' ? 1 : 2,
                    LinkQuality: d.lqi,
                  });
                }
              });
              if (id !== '0x0000') {
                M.push({
                  Device: '0x0000',
                  DeviceType: 'Coordinator',
                  Relationship: 'Parent',
                  Depth: 0,
                  LinkQuality: find(id).lqi,
                });
              }
              if (id === '0x8959') {
                M.push({
                  Device: '0xECD0',
                  DeviceType: 'Router',
                  Relationship: 'Sibling',
                  Depth: 1,
                  LinkQuality: 103,
                });
              }
              emit('tele', 'RESULT', {
                ZbMap: {
                  Device: id,
                  Status: 0,
                  StatusMessage: 'SUCCESS',
                  Total: M.length,
                  Start: 1,
                  Map: M,
                },
              });
            },
            400 * (i + 1),
          ),
        );
        return;
      case 'zbpermitjoin':
        done('ZbPermitJoin');
        clearTimeout(join);
        if (p === '0') {
          return state({
            Status: 20,
            Message: 'Pairing mode disabled',
          });
        }
        state({
          Status: 21,
          Message: 'Pairing mode enabled',
        });
        join = setTimeout(
          () =>
            state({
              Status: 20,
              Message: 'Pairing mode disabled',
            }),
          60000,
        );
        T.push(join);
        if (!find('0xD1E5')) {
          later(() => {
            add('0xD1E5', '', '0xA4C1386B29F0C7D2', '', '', [1], [], {}, 112, {
              ago: 0,
            });
            const n = find('0xD1E5');
            state({
              Status: 30,
              IEEEAddr: n.IEEEAddr,
              ShortAddr: n.Device,
              PowerSource: true,
              ReceiveWhenIdle: true,
              Security: false,
            });
            later(
              () =>
                state({
                  Status: 32,
                  ActiveEndpoints: ['0x01'],
                }),
              700,
            );
            later(() => {
              n.ModelId = 'TS011F';
              n.Manufacturer = '_TZ3000_gjnozsaz';
              n.Config = ['O01', 'P01'];
              n.st = {
                Power: 0,
                RMSVoltage: 230,
                ActivePower: 0,
              };
              rec(n, {
                ModelId: n.ModelId,
                Manufacturer: n.Manufacturer,
              });
            }, 1600);
            later(
              () =>
                state({
                  Status: 33,
                  Device: n.Device,
                  Endpoint: '0x01',
                  ProfileId: '0x0104',
                  DeviceId: '0x0051',
                  DeviceVersion: 1,
                  InClusters: ['0x0000', '0x0006', '0x0B04'],
                  OutClusters: ['0x0019'],
                }),
              2400,
            );
          }, 4000);
        }
        return;
      default:
        stat({
          Command: 'Unknown',
        });
    }
  }
  const tick = setInterval(() => {
    const r = Math.random();
    const pick = find(['0x2916', '0x8959', '0x128F', '0x8F20', '0x3476', '0x71AA'][Math.floor(r * 6)]);
    if (!pick) {
      return;
    }
    const s = pick.st;
    switch (pick.Device) {
      case '0x2916':
        s.Temperature = +(s.Temperature + (Math.random() - 0.5) * 0.4).toFixed(2);
        s.Humidity = +(s.Humidity + (Math.random() - 0.5)).toFixed(2);
        rec(pick, {
          Temperature: s.Temperature,
          Humidity: s.Humidity,
        });
        break;
      case '0x8959':
        if (s.Power) {
          s.ActivePower = Math.round(380 + Math.random() * 90);
          rec(pick, {
            ActivePower: s.ActivePower,
          });
        }
        break;
      case '0x128F':
        s.Occupancy = +!s.Occupancy;
        rec(pick, {
          Occupancy: s.Occupancy,
        });
        break;
      case '0x8F20':
        s.Contact = +!s.Contact;
        s.ZoneStatus = s.Contact;
        rec(pick, {
          '0500!00': '010000FF0000',
          ZoneStatusChange: s.Contact,
          Contact: s.Contact,
        });
        break;
      case '0x3476':
        rec(pick, {
          '0006!02': '',
          Power: 2,
          Group: 100,
        });
        break;
      case '0x71AA':
        s.LocalTemperature = +(21 + Math.random()).toFixed(1);
        rec(pick, {
          LocalTemperature: s.LocalTemperature,
        });
    }
  }, 4000);
  return {
    handle,
    state: {
      RU,
      TI,
      dev,
      get on() {
        return tOn;
      },
    },
    stop() {
      clearInterval(tick);
      T.forEach(clearTimeout);
    },
  };
}
if (typeof module !== 'undefined') {
  module.exports = createSim;
}
