# Dispositivi Zigbee di un bridge Tasmota (Zigbee2Tasmota) in Domoticz, via MQTT.
# Richiede Domoticz 2023.1 o successivo con i plugin Python attivi. Nessuna libreria aggiuntiva.
"""
<plugin key="TasmotaZigbee" name="Tasmota Zigbee (Zigbee2Tasmota)" version="1.2.0">
    <description>
        <h2>Tasmota Zigbee</h2>
        <p>Crea e aggiorna in Domoticz i dispositivi Zigbee collegati a un bridge Tasmota.</p>
        <p>Il topic si trova in Tasmota, pagina Information, riga MQTT Full Topic. In Domoticz deve essere attiva l'opzione Accetta nuovi dispositivi hardware.</p>
    </description>
    <params>
        <param field="Address" label="Indirizzo del broker MQTT" width="300px" required="true" default="127.0.0.1"/>
        <param field="Port" label="Porta (8883 = cifrata)" width="100px" required="true" default="1883"/>
        <param field="Username" label="Utente MQTT" width="300px" required="false" default=""/>
        <param field="Password" label="Password MQTT" width="300px" required="false" default="" password="true"/>
        <param field="Mode1" label="Topic del bridge Tasmota" width="300px" required="true" default=""/>
        <param field="Mode2" label="FullTopic di Tasmota" width="300px" required="true" default="%prefix%/%topic%/"/>
        <param field="Mode3" label="Posizione tapparelle" width="200px">
            <options>
                <option label="Normale" value="0" default="true"/>
                <option label="Invertita" value="1"/>
            </options>
        </param>
        <param field="Mode6" label="Log dettagliato" width="100px">
            <options>
                <option label="No" value="0" default="true"/>
                <option label="Si" value="1"/>
            </options>
        </param>
    </params>
</plugin>
"""
import datetime
import json
import re
import time

import DomoticzEx as Domoticz

# ---------------------------------------------------------------------------------------------
# Come funziona: onMessage riceve il JSON di Tasmota -> update_device aggiorna un ZigbeeDevice
# -> sync_units crea e aggiorna le unità di Domoticz. onCommand fa il percorso inverso.
# Per un sensore nuovo di solito basta una riga in SENSORS o in BINARY.
# ---------------------------------------------------------------------------------------------

# numeri di unita' fissi: non cambiarli, altrimenti Domoticz crea dei doppioni
UNIT_MAIN, UNIT_SHUTTER, UNIT_SETPOINT, UNIT_REMOTE, UNIT_MODE, UNIT_PRESET, UNIT_FORCE = 1, 10, 11, 12, 13, 14, 15     # 1..8 = uscite dell'interruttore
# attributo: (unita', suffisso del nome, Type, SubType, Options)
SENSORS = {
    'Temperature': (20, 'Temperatura', 80, 5, {}),
    'LocalTemperature': (20, 'Temperatura', 80, 5, {}),
    'Humidity': (21, 'Umidita', 81, 1, {}),
    'Pressure': (22, 'Pressione', 243, 26, {}),
    'Illuminance': (23, 'Luminosita', 246, 1, {}),
    'CO2': (24, 'CO2', 249, 1, {}),
    'ActivePower': (25, 'Consumo', 243, 29, {'EnergyMeterMode': '1'}),
    'RMSVoltage': (26, 'Tensione', 243, 8, {}),
    'Valve': (27, 'Valvola', 243, 6, {}),
}
# attributo: (unita', suffisso, SwitchType, Image)
BINARY = {
    'Contact': (30, 'Contatto', 11, 0),
    'Occupancy': (31, 'Movimento', 8, 0),
    'Water': (32, 'Perdita acqua', 0, 11),
    'Fire': (33, 'Fumo', 5, 0),
    'CO': (34, 'Monossido', 5, 0),
    'Movement': (35, 'Vibrazione', 8, 0),
    'Panic': (36, 'Panico', 0, 13),
    'GlassBreak': (37, 'Rottura vetro', 0, 13),
    'Heating': (38, 'Riscaldamento attivo', 0, 15),
    'WindowOpen': (39, 'Finestra', 11, 0),
}
# selettori dei termostati. attributo: (unita', nome, [(livello, valore Zigbee, testo)])
MODES = {
    'SystemMode': (UNIT_MODE, 'Modo', [(10, 0, 'Spento'), (20, 1, 'Auto'), (30, 4, 'Caldo'), (40, 3, 'Freddo'), (50, 7, 'Ventola')]),
    'TuyaPreset': (UNIT_PRESET, 'Programma', [(10, 0, 'Assente'), (20, 1, 'Orario'), (30, 2, 'Manuale'), (40, 3, 'Comfort'),
                                           (50, 4, 'Eco'), (60, 5, 'Boost'), (70, 6, 'Complesso')]),
    'TuyaForceMode': (UNIT_FORCE, 'Forzatura valvola', [(10, 0, 'Normale'), (20, 1, 'Aperta'), (30, 2, 'Chiusa')]),
}
# ZbInfo e i messaggi in tempo reale usano nomi diversi per lo stesso valore
SETPOINT = ('OccupiedHeatingSetpoint', 'TuyaTempTarget', 'TempTarget')
VALVE = ('PIHeatingDemand', 'ThSetpoint', 'TuyaValvePosition')
THERMOSTAT_MODELS = re.compile(r'trv|thermostat|spzb|radiator|sthermo', re.I)
SHUTTER_MODELS = re.compile(r'ts130f|shutter|curtain|blind|roller', re.I)
CONTACT_MODELS = re.compile(r'contact|door|magnet|ts0203|snzb-04|open.?clos', re.I)
ZONE_ATTRIBUTE = {1: 'Occupancy', 2: 'Contact', 3: 'Fire', 4: 'Water', 5: 'CO', 7: 'Movement', 8: 'Panic', 9: 'GlassBreak'}
ZONE_TYPE = {0x0d: 1, 0x15: 2, 0x28: 3, 0x2a: 4, 0x2b: 5, 0x2d: 7, 0x10f: 8, 0x115: 8, 0x21d: 8, 0x226: 9}
REMOTE_NAMES = 'Nessuno|On|Off|Toggle|Su|Giu|Stop|Sinistra|Destra'
REMOTE_COMMAND = re.compile(r'^(0005|0006|0008|0300|0102)!', re.I)
SHORT_ADDRESS = re.compile(r'^0x[0-9a-f]{1,4}$', re.I)
MIRED_MIN, MIRED_MAX = 153, 500
VERSION = '1.2.0'


def short_id(v):
    """Normalizza un indirizzo breve Zigbee (0x1A2B); None se non è valido."""
    return '0x%04X' % int(v, 16) if isinstance(v, str) and SHORT_ADDRESS.match(v) else None


def clamp(v, a, b):
    """Riporta v tra a e b."""
    return max(a, min(b, v))


def rgb_to_xy(r, g, b):
    """Colore RGB (0-255) nelle coordinate X/Y di Zigbee."""
    r, g, b = [((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92 for v in (r, g, b)]
    x, y, device = r * .4124 + g * .3576 + b * .1805, r * .2126 + g * .7152 + b * .0722, r * .0193 + g * .1192 + b * .9505
    t = x + y + device
    return (round(x / t * 65535), round(y / t * 65535)) if t else (20493, 21562)


def xy_to_rgb(x, y):
    """Coordinate X/Y di Zigbee in RGB (0-255)."""
    x, y = x / 65536, max(y / 65536, 0.0001)
    X, Z = x / y, (1 - x - y) / y
    c = [max(0, v) for v in (X * 3.2406 - 1.5372 - Z * .4986, -X * .9689 + 1.8758 + Z * .0415, X * .0557 - .204 + Z * 1.057)]
    m = max(c) or 1
    return [round(255 * (12.92 * v if v <= .0031308 else 1.055 * v ** (1 / 2.4) - .055)) for v in (i / m for i in c)]


def valid_schedule(data):
    """Controlla la struttura di un programma del cronotermostato."""
    return (isinstance(data, dict) and isinstance(data.get('t'), list) and len(data['t']) == 3
            and all(isinstance(x, (int, float)) and 5 <= x <= 30 for x in data['t'])
            and isinstance(data.get('d'), list) and len(data['d']) == 7
            and all(isinstance(x, str) and re.match(r'^[123]{48}$', x) for x in data['d']))


def schedule_now(data, now):
    """Temperatura prevista e identificativo della fascia in corso: cambia solo quando inizia una fascia nuova."""
    if data.get('away') and now.strftime('%Y-%m-%d') <= str(data['away']):
        return data['t'][0], 'assenza %s %s' % (data['away'], data['t'][0])
    week = ''.join(data['d'])
    here = now.weekday() * 48 + now.hour * 2 + now.minute // 30
    back = 0
    while back < 335 and week[(here - back - 1) % 336] == week[here]:
        back += 1
    temp = data['t'][int(week[here]) - 1]
    if back == 335:
        return temp, 'sempre %s' % temp
    start = now.replace(minute=now.minute // 30 * 30, second=0, microsecond=0) - datetime.timedelta(minutes=30 * back)
    return temp, '%s %s' % (start.strftime('%Y-%m-%d %H:%M'), temp)


class ZigbeeDevice:
    """Un dispositivo Zigbee, come lo descrive Tasmota."""
    def __init__(self, short):
        self.short, self.ieee, self.name, self.model = short, '', '', ''
        self.endpoints, self.config, self.values, self.endpoint_values = [], [], {}, {}
        self.battery = self.signal = self.reachable = None
        self.handle_remote = False
        self.zone_seen = self.probes = self.probe_time = 0

    def light_channels(self):
        """Canali della luce dichiarati in ZbConfig (0 = solo acceso/spento), o None."""
        for c in self.config:
            m = re.match(r'^L[0-9A-F]{2}\.([0-5])$', c, re.I)
            if m:
                return int(m.group(1))
        return None

    def outputs(self):
        """Endpoint delle uscite comandabili; [0] se l'uscita è una sola."""
        r = []
        for c in self.config:
            m = re.match(r'^O([0-9A-F]{2})', c, re.I)
            if m and int(m.group(1), 16) and int(m.group(1), 16) not in r:
                r.append(int(m.group(1), 16))
        return r[:8] if len(r) > 1 else [0]

    def kind(self, forced=None):
        """Tipo di dispositivo. Per riconoscere un modello nuovo si parte da qui."""
        if forced:
            return forced
        s, m, ch = self.values, self.model.lower(), self.light_channels()
        if 'CurrentPositionLiftPercentage' in s or SHUTTER_MODELS.search(m):
            return 'shutter'
        if {'Setpoint', 'Valve', 'Heating', 'SystemMode', 'TuyaPreset', 'TuyaForceMode'} & s.keys() or THERMOSTAT_MODELS.search(m):
            return 'thermostat'
        if self.handle_remote:
            return 'remote'
        if ch or ('Dimmer' in s and ({'CT', 'ColorMode', 'RGB', 'Hue'} & s.keys() or re.search(r'bulb|light|lamp|led|gu10|e27|e14', m))):
            return 'light'
        if self.battery is not None and re.search(r'remote|button|wireless|on/off switch|ts004', m):
            return 'remote'
        if self.battery is not None or BINARY.keys() & s.keys():
            return 'sensor'
        if 'Dimmer' in s and 'ActivePower' not in s:
            return 'light'
        if 'Power' in s or any(c[:1] == 'O' for c in self.config):
            return 'switch'
        return 'sensor'


class Plugin:
    def __init__(self):
        self.conn, self.ready, self.devices, self.types = None, False, {}, {}
        self.asked, self.later = {}, []
        self.sched, self.applied, self.pending = {}, {}, {}      # cronotermostato
        self.last_alive = 0
        self.last_ping = self.last_rx = self.last_info = self.next_try = 0

    # ---- avvio e collegamento ----
    def onStart(self):
        if Parameters['Mode6'] == '1':
            Domoticz.Debugging(2)
        self.topic = Parameters['Mode1'].strip().strip('/')
        full = Parameters['Mode2'].strip() or '%prefix%/%topic%/'
        self.base = {p: full.replace('%prefix%', p).replace('%topic%', self.topic).rstrip('/') + '/' for p in ('cmnd', 'stat', 'tele')}
        self.ui_topic = 'tasmota-zigbee-ui/' + self.topic
        Domoticz.Heartbeat(5)
        saved = Domoticz.Configuration()
        self.applied = dict(saved.get('crono', {})) if isinstance(saved, dict) else {}
        if not self.topic:
            Domoticz.Error('Manca il topic del bridge Tasmota: inseriscilo nella pagina Hardware.')
            return
        self.connect()

    def connect(self):
        """Si collega al broker MQTT."""
        self.ready = False
        self.next_try = time.time() + 30
        port = Parameters['Port'].strip()
        self.conn = Domoticz.Connection(Name='MQTT', Transport='TCP/IP', Protocol='MQTTS' if port == '8883' else 'MQTT',
                                        Address=Parameters['Address'].strip(), Port=port)
        self.conn.Connect()

    def onStop(self):
        self.topic = ''

    def onConnect(self, Connection, Status, Description):
        if Status == 0:
            Connection.Send({'Verb': 'CONNECT', 'ID': 'domoticz-zigbee-%s-%d' % (Parameters['HardwareID'], int(time.time()) % 100000)})
        else:
            Domoticz.Error('Broker MQTT %s:%s non raggiungibile: %s' % (Parameters['Address'], Parameters['Port'], Description))
            self.conn = None

    def onDisconnect(self, Connection):
        if self.topic:
            Domoticz.Error('Collegamento al broker MQTT chiuso, riprovo tra poco.')
        self.conn, self.ready = None, False

    def publish(self, cmd, payload=''):
        """Invia un comando al bridge Tasmota."""
        if not self.ready:
            Domoticz.Error('Comando non inviato: broker MQTT non collegato.')
            return False
        if isinstance(payload, dict):
            payload = json.dumps(payload, separators=(',', ':'))
        Domoticz.Debug('-> %s %s' % (cmd, payload))
        self.conn.Send({'Verb': 'PUBLISH', 'Topic': self.base['cmnd'] + cmd, 'Payload': bytearray(payload, 'utf-8')})
        return True

    def onHeartbeat(self):
        """Chiamata da Domoticz ogni 5 secondi: collegamento, comandi rimandati, programmi."""
        if not self.topic:
            return
        now = time.time()
        if self.conn is None:
            if now >= self.next_try:
                self.connect()
            return
        if not self.ready:
            if now > self.next_try + 30:
                self.conn = None
            return
        if now - self.last_rx > 100:
            Domoticz.Error('Il broker MQTT non risponde, mi ricollego.')
            self.conn.Disconnect()
            self.conn, self.ready = None, False
            return
        if now - self.last_ping > 30:
            self.last_ping = now
            self.conn.Send({'Verb': 'PING'})
        if now - self.last_info > 3600:
            self.last_info = now
            self.publish('ZbInfo')
        due = [x for x in self.later if x[0] <= now]
        self.later = [x for x in self.later if x[0] > now]
        for x in due:
            self.publish(x[1], x[2])
        self.run_schedules(now)

    # ---- cronotermostato: i programmi si creano nella pagina web e arrivano dal broker ----
    def run_schedules(self, now):
        """Cronotermostato: imposta la temperatura quando inizia una fascia nuova e verifica che sia stata accettata."""
        local = datetime.datetime.now()
        if now - self.last_alive > 60:          # la pagina web mostra se i programmi sono in esecuzione e con che ora
            self.last_alive = now
            self.conn.Send({'Verb': 'PUBLISH', 'Topic': self.ui_topic + '/plugin', 'Retain': 1, 'Payload': bytearray(json.dumps(
                {'v': VERSION, 'ts': int(now), 'min': local.weekday() * 1440 + local.hour * 60 + local.minute}), 'utf-8')})
        for ieee, data in self.sched.items():
            device = next((x for x in self.devices.values() if x.ieee == ieee), None)
            if device is None:
                continue
            if not data.get('on'):
                self.pending.pop(ieee, None)
                continue
            temp, key = schedule_now(data, local)
            if self.applied.get(ieee) != key:
                self.applied[ieee] = key
                Domoticz.Configuration({'crono': self.applied})
                Domoticz.Log('Cronotermostato, "%s": imposto %s gradi' % (device.name or device.short, temp))
                self.pending[ieee] = [temp, 0, 0]
                device.values.pop('Setpoint', None)      # la conferma deve arrivare dal termostato
            p = self.pending.get(ieee)
            if p is None:
                continue
            if device.values.get('Setpoint') is not None and abs(device.values['Setpoint'] - p[0]) < 0.3:
                del self.pending[ieee]
            elif now >= p[2]:
                if p[1] >= 6:
                    Domoticz.Error('Cronotermostato, "%s" non ha confermato %s gradi.' % (device.name or device.short, p[0]))
                    del self.pending[ieee]
                else:
                    p[1], p[2] = p[1] + 1, now + 60
                    self.write_setpoint(device, p[0])

    def write_setpoint(self, device, temp):
        """Imposta la temperatura del termostato."""
        tuya = 'TuyaTempTarget' in device.values or device.model.upper() == 'TS0601'
        a = 'TuyaTempTarget' if tuya else 'OccupiedHeatingSetpoint'
        self.publish('ZbSend', {'Device': device.short, 'Write': {a: float(temp)}})
        if not tuya:                # i dispositivi Tuya TS0601 non rispondono alle letture, comunicano da soli
            self.run_later(3, 'ZbSend', {'Device': device.short, 'Read': {a: True}})

    def run_later(self, seconds, cmd, payload=''):
        """Invia un comando tra qualche secondo."""
        item = (cmd, payload)
        self.later = [x for x in self.later if x[1:] != item or x[0] > time.time() + seconds + 5]
        self.later.append((time.time() + seconds,) + item)

    # ---- messaggi MQTT ----
    def onMessage(self, Connection, Data):
        """Messaggi MQTT: li smista tra stato del bridge, programmi e dati dei dispositivi."""
        self.last_rx = time.time()
        verb = Data.get('Verb')
        if verb == 'CONNACK':
            if Data.get('Status', 0):
                Domoticz.Error('Il broker MQTT ha rifiutato il collegamento: controlla utente e password.')
                return
            self.ready = True
            Domoticz.Log('Collegato al broker, bridge "%s"' % self.topic)
            Connection.Send({'Verb': 'SUBSCRIBE', 'Topics': [{'Topic': self.base['tele'] + '#', 'QoS': 0},
                                                             {'Topic': self.base['stat'] + 'RESULT', 'QoS': 0},
                                                             {'Topic': self.ui_topic + '/#', 'QoS': 0}]})
            self.last_alive = 0
            self.last_ping = self.last_info = time.time()
            self.publish('ZbInfo')
            return
        if verb != 'PUBLISH':
            return
        topic, raw = Data.get('Topic', ''), Data.get('Payload', b'')
        text = raw.decode('utf-8', 'replace') if isinstance(raw, (bytes, bytearray)) else str(raw)
        if topic == self.base['tele'] + 'LWT':
            self.bridge_state(text)
            return
        if topic.startswith(self.ui_topic + '/'):
            if topic.startswith(self.ui_topic + '/sched/'):
                self.set_schedule(topic.rsplit('/', 1)[1], text)
            return
        try:
            data = json.loads(text)
        except ValueError:
            return
        if not isinstance(data, dict):
            return
        if topic == self.ui_topic:
            self.types = data.get('types') if isinstance(data.get('types'), dict) else {}
            for device in list(self.devices.values()):
                self.sync_units(device, {}, False)
            return
        if topic.startswith(self.base['stat']):
            for k in ('ZbSend', 'ZbInfo'):
                if isinstance(data.get(k), str) and data[k] != 'Done':
                    Domoticz.Error('Tasmota, %s: %s' % (k, data[k]))
            return
        info = topic.endswith('/ZbInfo')
        found = False
        for k, v in data.items():
            if k in ('ZbReceived', 'ZbInfo') and isinstance(v, dict):
                found = True
                self.update_many(v, k == 'ZbInfo')
            elif k == 'ZbState' and isinstance(v, dict):
                found = True
                s = short_id(v.get('ShortAddr') or v.get('Device'))
                if s and s != '0x0000' and v.get('Status') in (30, 33):
                    self.run_later(8, 'ZbInfo', s)      # nuovo dispositivo: aspetta la fine dell'abbinamento
        if not found and not any(k.startswith('Zb') for k in data):    # SetOption100, 118 e 119
            self.update_many(data, info)

    def set_schedule(self, ieee, text):
        """Programma ricevuto dalla pagina web; testo vuoto = cancellato."""
        try:
            data = json.loads(text) if text.strip() else None
        except ValueError:
            data = None
        if valid_schedule(data):
            self.sched[ieee] = data
            return
        if text.strip():
            Domoticz.Error('Cronotermostato: programma non valido per %s, ignorato.' % ieee)
        self.sched.pop(ieee, None)
        self.pending.pop(ieee, None)
        if self.applied.pop(ieee, None):
            Domoticz.Configuration({'crono': self.applied})

    def update_many(self, v, info):
        """Aggiorna ogni dispositivo contenuto nel messaggio. info = True se arriva da ZbInfo."""
        if short_id(v.get('Device')):
            self.update_device(short_id(v['Device']), v, info)
            return
        for k, x in v.items():
            if isinstance(x, dict):
                s = short_id(x.get('Device') or k)
                if s:
                    self.update_device(s, x, info)

    def bridge_state(self, text):
        """Il bridge è andato online o offline."""
        if text == 'Online':
            self.last_info = time.time()
            self.publish('ZbInfo')
        elif text == 'Offline':
            Domoticz.Error('Il bridge Tasmota "%s" e\' offline.' % self.topic)
            for d in Devices:
                Devices[d].TimedOut = 1

    def update_device(self, short, data, info):
        """Aggiorna la descrizione del dispositivo, poi le sue unità in Domoticz."""
        if short == '0x0000':
            return
        device = self.devices.get(short)
        if device is None:
            device = self.devices[short] = ZigbeeDevice(short)
        if data.get('IEEEAddr') and int(data['IEEEAddr'], 16):
            device.ieee = data['IEEEAddr']
            for k in [k for k, x in self.devices.items() if x is not device and x.ieee == device.ieee]:
                del self.devices[k]         # stesso dispositivo riabbinato con un nuovo indirizzo breve
        if info or not device.name:
            device.name = data.get('Name') or device.name
        device.model = data.get('ModelId') or device.model
        if isinstance(data.get('Endpoints'), list):
            device.endpoints = [int(str(e), 0) for e in data['Endpoints']]
        if isinstance(data.get('Config'), list):
            device.config = data['Config']
        if data.get('BatteryPercentage') is not None:
            device.battery = clamp(int(data['BatteryPercentage']), 0, 100)
        if data.get('LinkQuality') is not None:
            device.signal = int(data['LinkQuality'])
        device.reachable = data['Reachable'] if 'Reachable' in data else True if not info else device.reachable
        contact = bool(CONTACT_MODELS.search(device.model))
        if any(REMOTE_COMMAND.match(k) for k in data) and not contact:         # comando inviato da un telecomando, non e' uno stato
            device.remote = True
            if self.is_known(device):
                self.sync_units(device, {}, False)
                self.handle_remote(device, data)
            return
        ch = {}
        for k, v in data.items():
            m = re.match(r'^Power(\d+)$', k)
            if m:
                device.endpoint_values[int(m.group(1))] = v
                ch['Power'] = v
                device.values.setdefault('Power', v)
            elif k == 'Power':
                if data.get('Endpoint') and not info:
                    device.endpoint_values[int(data['Endpoint'])] = v
                device.values['Power'] = ch['Power'] = v
            elif not isinstance(v, (dict, list)):
                device.values[k] = ch[k] = v
        # nomi unici per i valori dei termostati
        for new, names in (('Setpoint', SETPOINT), ('Valve', VALVE)):
            v = next((data[k] for k in names if isinstance(data.get(k), (int, float))), None)
            if v is not None:
                device.values[new] = ch[new] = v
        run = next((data[k] for k in ('0201/0029', 'ThermostatRunningState') if k in data), None)
        if isinstance(run, (int, str)) and str(run) != '':
            device.values['Heating'] = ch['Heating'] = int(str(run), 0) & 1
        elif data.get('ThermostatRunningMode') is not None:
            device.values['Heating'] = ch['Heating'] = int(data['ThermostatRunningMode'] == 4)
        for k in ('TRVWindowOpen', 'TuyaWindowDetection'):
            if k in data:
                device.values['WindowOpen'] = ch['WindowOpen'] = int(bool(data[k]))
        if 'EurotronicHostFlags' in data and 'TRVWindowOpen' not in data:     # Tasmota segnala solo i flag attivi
            device.values['WindowOpen'] = ch['WindowOpen'] = 0
        if contact and 'Power' in ch and 'Contact' not in data:
            device.values['Contact'] = ch['Contact'] = int(bool(ch.pop('Power')))
            device.values.pop('Power', None)
        if 'RGB' not in data and ('X' in data or 'Hue' in data):
            device.values.pop('RGB', None)
        zone = data.get('ZoneStatus', data.get('ZoneStatusChange'))
        if isinstance(zone, int):
            n = next((int(m.group(1), 16) for m in (re.match(r'^A[0-9A-F]{2}\.([0-9A-F])$', c, re.I) for c in device.config) if m), None)
            a = ZONE_ATTRIBUTE.get(n if n else ZONE_TYPE.get(device.values.get('ZoneType')))
            if not a and not any(k in device.values for k in BINARY):
                # tipo di sensore non ancora letto: lo chiede, e nel frattempo si affida al modello
                if contact:
                    a = 'Contact'
                elif not info:
                    device.zone_seen += 1
                    if device.zone_seen <= 3:
                        self.publish('ZbSend', {'Device': device.short, 'Read': {'ZoneType': True}})
            if a and a not in data:
                device.values[a] = ch[a] = zone & 1
        if self.is_known(device):
            self.sync_units(device, ch, not info)

    def read_missing_values(self, device, kind):
        """ZbInfo non riporta modo, stato e posizione: vanno chiesti al dispositivo, che se e' a batteria risponde solo da sveglio."""
        if kind == 'thermostat' and device.model.upper() != 'TS0601':
            missing = 'SystemMode' not in device.values or 'Setpoint' not in device.values
            req = {'Device': device.short, 'Cluster': 0x0201, 'Read': [0x0000, 0x0012, 0x001C, 0x0029]}
        elif kind == 'shutter':
            missing, req = 'CurrentPositionLiftPercentage' not in device.values, {'Device': device.short, 'Read': {'CurrentPositionLiftPercentage': True}}
        else:
            return
        now = time.time()
        if missing and device.probes < 5 and now - device.probe_time > 60:
            device.probes, device.probe_time = device.probes + 1, now
            self.publish('ZbSend', req)

    def is_known(self, device):
        """Senza indirizzo IEEE non si crea nulla: quello breve cambia a ogni abbinamento."""
        if device.ieee:
            return True
        if time.time() - self.asked.get(device.short, 0) > 60:
            self.asked[device.short] = time.time()
            self.publish('ZbInfo', device.short)
        return False

    # ---- Domoticz ----
    def get_or_create_unit(self, device, unit, suffix, **kw):
        """Unità di Domoticz; la crea se manca. None se Domoticz non accetta nuovi dispositivi."""
        if device.ieee in Devices and unit in Devices[device.ieee].Units:
            return Devices[device.ieee].Units[unit]
        name = (device.name or device.model or device.short) + (' - ' + suffix if suffix else '')
        Domoticz.Unit(Name=name, DeviceID=device.ieee, Unit=unit, Used=1, **kw).Create()
        if device.ieee in Devices and unit in Devices[device.ieee].Units:
            Domoticz.Log('Creato "%s"' % name)
            return Devices[device.ieee].Units[unit]
        if not self.asked.get('hw'):
            self.asked['hw'] = 1
            Domoticz.Error('Dispositivi non creati: in Impostazioni attiva "Accetta nuovi dispositivi hardware", poi riavvia questo hardware.')
        return None

    def set_unit_value(self, device, u, n, s, force=False, color=None):
        """Scrive il valore solo se cambia, o se force (sensore che ha appena trasmesso)."""
        if u is None:
            return
        batt = device.battery if device.battery is not None else 255
        sig = clamp(round(device.signal * 11 / 254), 0, 11) if device.signal is not None else 12
        same = u.nValue == n and u.sValue == s and (color is None or self.same_color(u.Color, color))
        if same and not force and u.BatteryLevel == batt:
            return
        u.nValue, u.sValue, u.BatteryLevel, u.SignalLevel = n, s, batt, sig
        if color is not None:
            u.Color = json.dumps(color)
        u.Update(Log=not same, UpdateProperties=True)

    @staticmethod
    def same_color(a, b):
        """Confronta due colori di Domoticz, ignorando le differenze di formato."""
        try:
            a = json.loads(a) if a else {}
        except ValueError:
            return False
        return all(a.get(k) == v for k, v in b.items())

    def sync_units(self, device, ch, live):
        """Crea le unita' mancanti e aggiorna quelle toccate da ch."""
        if not device.ieee:
            return
        s, kind = device.values, device.kind(self.types.get(device.ieee))
        self.read_missing_values(device, kind)
        if kind in ('plug', 'switch', 'light'):
            outs = device.outputs()
            chan = (device.light_channels() if kind == 'light' else 0)
            if chan is None:
                has_color, has_ct = bool({'RGB', 'X', 'Hue'} & s.keys()), 'CT' in s
                chan = 5 if has_color and has_ct else 3 if has_color else 2 if has_ct else 1 if 'Dimmer' in s else 0
            for i, ep in enumerate(outs):
                p = device.endpoint_values.get(ep) if ep else s.get('Power')      # ZbInfo non dice a quale uscita si riferisce Power
                t = dict(Type=244, Subtype=73, Switchtype=7 if chan == 1 else 0) if chan < 2 else \
                    dict(Type=241, Subtype={2: 8, 3: 2, 4: 2, 5: 4}[chan], Switchtype=7)
                if kind == 'plug' and chan == 0:
                    t['Image'] = 1
                u = self.get_or_create_unit(device, UNIT_MAIN + i, 'Uscita %d' % (i + 1) if len(outs) > 1 else '', **t)
                if p is None and device.reachable is not False and (device.short, ep) not in self.asked:
                    self.asked[(device.short, ep)] = 1       # stato mai letto: lo chiede una volta
                    self.run_later(1, 'ZbSend', dict({'Device': device.short, 'Read': {'Power': True}}, **({'Endpoint': ep} if ep else {})))
                if p is None or not (ch.keys() & {'Power', 'Dimmer', 'CT', 'RGB', 'X', 'Y', 'Hue', 'Sat', 'ColorMode'}):
                    continue
                on = p is True or p == 1
                if chan == 0:
                    self.set_unit_value(device, u, int(on), 'On' if on else 'Off')
                    continue
                lvl = clamp(round(s.get('Dimmer', 254) / 254 * 100), 1, 100)
                self.set_unit_value(device, u, int(on), str(lvl), color=self.color_value(s, chan) if chan > 1 else None)
        if kind == 'shutter':
            u = self.get_or_create_unit(device, UNIT_SHUTTER, '', Type=244, Subtype=73, Switchtype=21)
            v = ch.get('CurrentPositionLiftPercentage')
            if v is not None:
                lvl = clamp(int(v), 0, 100) if Parameters['Mode3'] == '1' else 100 - clamp(int(v), 0, 100)
                self.set_unit_value(device, u, 0 if lvl == 0 else 1 if lvl == 100 else 2, str(lvl))
        if kind == 'thermostat':
            u = self.get_or_create_unit(device, UNIT_SETPOINT, 'Impostata', Type=242, Subtype=1)
            if ch.get('Setpoint') is not None:
                self.set_unit_value(device, u, 0, str(ch['Setpoint']))
            for a, (n, suffix, levels) in MODES.items():
                if not isinstance(ch.get(a), int):
                    continue
                u = self.get_or_create_unit(device, n, suffix, Type=244, Subtype=62, Switchtype=18,
                              Options={'LevelActions': '|' * len(levels), 'LevelNames': '|'.join(['-'] + [x[2] for x in levels]),
                                       'LevelOffHidden': 'true', 'SelectorStyle': '0'})
                lv = next((x[0] for x in levels if x[1] == ch[a]), 0)
                self.set_unit_value(device, u, 2 if lv else 0, str(lv))
        if kind == 'remote':
            self.get_or_create_unit(device, UNIT_REMOTE, 'Tasti', Type=244, Subtype=62, Switchtype=18,
                      Options={'LevelActions': '|' * 8, 'LevelNames': REMOTE_NAMES, 'LevelOffHidden': 'true', 'SelectorStyle': '1'})
        for a, (n, suffix, ty, sub, opt) in SENSORS.items():
            v = ch.get(a)
            if not isinstance(v, (int, float)) or isinstance(v, bool):
                continue
            u = self.get_or_create_unit(device, n, suffix, Type=ty, Subtype=sub, Options=opt)
            if a == 'Humidity':
                self.set_unit_value(device, u, round(v), str(2 if v < 30 else 0 if v < 40 else 1 if v <= 70 else 3), live)
            elif a == 'CO2':
                self.set_unit_value(device, u, round(v), '', live)
            elif a == 'Pressure':
                self.set_unit_value(device, u, 0, '%s;0' % v, live)
            elif a == 'ActivePower':
                if u is not None:       # l'energia la calcola Domoticz dalla potenza (EnergyMeterMode 1)
                    old = (u.sValue or '0;0').split(';')
                    if live or old[0] != str(v):
                        self.set_unit_value(device, u, 0, '%s;%s' % (v, old[1] if len(old) > 1 else 0), True)
            else:
                self.set_unit_value(device, u, 0, str(v), live)
        for a, (n, suffix, sw, img) in BINARY.items():
            v = ch.get(a)
            if isinstance(v, (int, bool)):
                u = self.get_or_create_unit(device, n, suffix, Type=244, Subtype=73, Switchtype=sw, Image=img)
                self.set_unit_value(device, u, int(bool(v)), 'On' if v else 'Off')
        if device.ieee in Devices and device.reachable is not None:
            t = 0 if device.reachable else 1
            if Devices[device.ieee].TimedOut != t:
                Devices[device.ieee].TimedOut = t

    @staticmethod
    def color_value(s, chan):
        """Colore attuale nel formato di Domoticz."""
        if chan == 2 or (chan == 5 and s.get('ColorMode') == 2):
            t = clamp(round((s.get('CT', 350) - MIRED_MIN) * 255 / (MIRED_MAX - MIRED_MIN)), 0, 255)
            return {'m': 2, 't': t}
        if re.match(r'^[0-9A-F]{6}$', str(s.get('RGB', '')), re.I):
            r, g, b = [int(s['RGB'][i:i + 2], 16) for i in (0, 2, 4)]
        elif s.get('X') and s.get('Y'):
            r, g, b = xy_to_rgb(s['X'], s['Y'])
        else:
            return None
        return {'m': 3, 'r': r, 'g': g, 'b': b}

    def handle_remote(self, device, data):
        """Tasto premuto su un telecomando."""
        lv = 0
        if 'Power' in data:
            lv = {0: 20, 1: 10, 2: 30}.get(int(data['Power']), 0)
        elif 'DimmerStop' in data or 'ShutterStop' in data:
            lv = 60
        elif {'DimmerUp', 'DimmerStepUp', 'ShutterOpen'} & data.keys() or 0 in (data.get('DimmerMove'), data.get('DimmerStep')):
            lv = 40
        elif {'DimmerDown', 'DimmerStepDown', 'ShutterClose'} & data.keys() or 1 in (data.get('DimmerMove'), data.get('DimmerStep')):
            lv = 50
        elif 'ArrowClick' in data:
            lv = 70 if data['ArrowClick'] == 1 else 80
        if lv and device.ieee in Devices and UNIT_REMOTE in Devices[device.ieee].Units:
            u = Devices[device.ieee].Units[UNIT_REMOTE]
            u.nValue, u.sValue = 2, str(lv)
            if device.battery is not None:
                u.BatteryLevel = device.battery
            u.Update(Log=True)          # ogni pressione fa scattare gli eventi, anche se uguale alla precedente

    # ---- comandi da Domoticz ----
    def onCommand(self, DeviceID, Unit, Command, Level, Color=''):
        """Comando dato dall'utente in Domoticz."""
        device = next((x for x in self.devices.values() if x.ieee == DeviceID), None)
        if device is None:
            Domoticz.Error('Comando non inviato: il bridge Tasmota non ha questo dispositivo (%s).' % DeviceID)
            return
        c = Command.strip().lower()

        def send(what, body, ep=0):
            p = {'Device': device.short}
            if ep:
                p['Endpoint'] = ep
            p[what] = body
            return p

        def go(body, ep=0):
            self.publish('ZbSend', send('Send', body, ep))

        def check(sec, attrs, ep=0):     # rilettura, per i dispositivi che non comunicano da soli il nuovo stato
            self.run_later(sec, 'ZbSend', send('Read', {a: True for a in attrs}, ep))

        if UNIT_MAIN <= Unit < UNIT_MAIN + 8:
            outs = device.outputs()
            ep = outs[Unit - UNIT_MAIN] if Unit - UNIT_MAIN < len(outs) else 0
            if c in ('on', 'off', 'toggle'):
                go({'Power': {'off': 0, 'on': 1, 'toggle': 2}[c]}, ep)
            elif c == 'set level':
                go({'Dimmer': clamp(round(float(Level) * 254 / 100), 1, 254)} if float(Level) > 0 else {'Power': 0}, ep)
                check(3, ['Dimmer'], ep)
            elif c == 'set color':
                k = json.loads(Color)
                if k.get('m') in (1, 2):
                    go({'CT': round(MIRED_MIN + k.get('t', 128) * (MIRED_MAX - MIRED_MIN) / 255)}, ep)
                else:
                    go({'Color': '%d,%d' % rgb_to_xy(k.get('r', 0), k.get('g', 0), k.get('b', 0))}, ep)
                if float(Level) > 0:
                    go({'Dimmer': clamp(round(float(Level) * 254 / 100), 1, 254)}, ep)
                check(3, ['X', 'Y', 'CT', 'ColorMode'], ep)
            else:
                return
            check(2, ['Power'], ep)
        elif Unit == UNIT_SHUTTER:
            if c in ('open', 'on'):
                go({'ShutterOpen': True})
            elif c in ('close', 'off'):
                go({'ShutterClose': True})
            elif c == 'stop':
                go({'ShutterStop': True})
            elif c == 'set level':
                v = clamp(round(float(Level)), 0, 100)
                go({'ShutterLift': v if Parameters['Mode3'] == '1' else 100 - v})
            else:
                return
            for t in (2, 15, 35):
                check(t, ['CurrentPositionLiftPercentage'])
        elif Unit == UNIT_SETPOINT and c == 'set level':
            self.pending.pop(device.ieee, None)      # la scelta a mano vale fino alla fascia successiva
            self.write_setpoint(device, Level)
        elif Unit in (UNIT_MODE, UNIT_PRESET, UNIT_FORCE) and c == 'set level':
            for a, (n, _, levels) in MODES.items():
                v = next((x[1] for x in levels if x[0] == int(Level)), None)
                if n == Unit and v is not None:
                    self.publish('ZbSend', send('Write', {a: v}))
                    if a == 'SystemMode':
                        self.run_later(3, 'ZbSend', {'Device': device.short, 'Cluster': 0x0201, 'Read': [0x001C, 0x0029]})


_plugin = Plugin()


def onStart():
    _plugin.onStart()


def onStop():
    _plugin.onStop()


def onConnect(Connection, Status, Description):
    _plugin.onConnect(Connection, Status, Description)


def onDisconnect(Connection):
    _plugin.onDisconnect(Connection)


def onMessage(Connection, Data):
    _plugin.onMessage(Connection, Data)


def onHeartbeat():
    _plugin.onHeartbeat()


def onCommand(DeviceID, Unit, Command, Level, Color):
    _plugin.onCommand(DeviceID, Unit, Command, Level, Color)
