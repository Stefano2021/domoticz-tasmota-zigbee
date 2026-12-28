"""
Prova il plugin senza Domoticz: un modulo finto registra le unità create e i comandi inviati.

Uso:  python3 tools/test/prova_plugin.py
"""
import importlib.util
import json
import os
import sys
import types

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
TOPIC = 'tele/zigbee_prova/SENSOR'


class FakeUnit:
    """Unità di Domoticz: ricorda solo i valori scritti dal plugin."""
    def __init__(self, registry, log, Name='', DeviceID='', Unit=0, **options):
        self.registry, self.log = registry, log
        self.Name, self.DeviceID, self.Unit, self.options = Name, DeviceID, Unit, options
        self.nValue, self.sValue, self.Color, self.LastLevel = 0, '', '', 0

    def Create(self):
        device = self.registry.setdefault(self.DeviceID, types.SimpleNamespace(Units={}, TimedOut=0))
        device.Units[self.Unit] = self
        self.log.append(('crea', self.DeviceID, self.Unit, self.Name, sorted(self.options.items(), key=str)))

    def Update(self, **_):
        self.log.append(('valore', self.DeviceID, self.Unit, self.nValue, self.sValue, self.Color))


class FakeConnection:
    def __init__(self, log):
        self.log = log

    def Connect(self):
        pass

    def Disconnect(self):
        pass

    def Connected(self):
        return True

    def Send(self, message):
        self.log.append(('mqtt', message.get('Verb'), message.get('Topic'), str(message.get('Payload'))))


def load_plugin(path):
    """Carica un file plugin con il modulo DomoticzEx finto. Restituisce (modulo, registro delle chiamate)."""
    log, registry = [], {}
    fake = types.ModuleType('DomoticzEx')
    for name in ('Log', 'Debug', 'Error', 'Status'):
        setattr(fake, name, lambda text, name=name: log.append((name, text)))
    fake.Debugging = fake.Heartbeat = lambda value: None
    fake.Configuration = lambda value=None: {}
    fake.Connection = lambda **options: FakeConnection(log)
    fake.Unit = lambda **options: FakeUnit(registry, log, **options)
    sys.modules['DomoticzEx'] = fake
    spec = importlib.util.spec_from_file_location('plugin_in_prova', path)
    module = importlib.util.module_from_spec(spec)
    module.Devices = registry
    module.Settings = {'AcceptNewHardware': '1'}
    module.Parameters = {'Address': '127.0.0.1', 'Port': '1883', 'Username': '', 'Password': '', 'Mode1': 'zigbee_prova',
                         'Mode2': '%prefix%/%topic%/', 'Mode3': '0', 'Mode6': '0', 'HardwareID': 1, 'Name': 'Prova'}
    sys.dont_write_bytecode = True
    spec.loader.exec_module(module)
    return module, log


def run_scenario(path):
    """Fa vivere al plugin una giornata tipo; restituisce tutto quello che ha fatto."""
    plugin, log = load_plugin(path)
    connection = FakeConnection(log)

    def receive(topic, payload):
        text = payload if isinstance(payload, str) else json.dumps(payload)
        plugin.onMessage(connection, {'Verb': 'PUBLISH', 'Topic': topic, 'Payload': text.encode()})

    def info(**device):
        receive('tele/zigbee_prova/SENSOR', {'ZbInfo': {device['Device']: device}})

    def live(**device):
        receive(TOPIC, {'ZbReceived': {device['Device']: device}})

    plugin.onStart()
    plugin.onConnect(connection, 0, '')
    plugin.onMessage(connection, {'Verb': 'CONNACK', 'Status': 0})
    plugin.onMessage(connection, {'Verb': 'SUBACK'})
    receive('tele/zigbee_prova/LWT', 'Online')

    info(Device='0x0001', Name='Luce', IEEEAddr='0x0000000000000001', ModelId='TRADFRI bulb E27', Endpoints=[1],
         Config=['L01.5', 'O01'], Power=1, Dimmer=127, X=30000, Y=20000, Reachable=True, LinkQuality=120)
    info(Device='0x0002', Name='Doppio', IEEEAddr='0x0000000000000002', ModelId='TS0012', Endpoints=[1, 2],
         Config=['O01', 'O02'], Power=0, Reachable=True)
    info(Device='0x0003', Name='Vimar', IEEEAddr='0x0000000000000003', ModelId='WheelThermostat_v1.0', Manufacturer='Vimar',
         Endpoints=[10], Config=['T01'], Temperature=19.5, TempTarget=20, Reachable=True)
    info(Device='0x0004', Name='Porta', IEEEAddr='0x0000000000000004', ModelId='SNZB-04', Endpoints=[1], Config=['A01.2'],
         ZoneStatus=0, BatteryPercentage=80, Reachable=True)
    info(Device='0x0005', Name='Tapparella', IEEEAddr='0x0000000000000005', ModelId='TS130F', Endpoints=[1], Config=['S01'],
         Reachable=True)
    live(Device='0x0002', Power=1, Endpoint=2, LinkQuality=90)
    live(Device='0x0003', LocalTemperature=19.8, OccupiedHeatingSetpoint=21, SystemMode=4, Endpoint=10, LinkQuality=70)
    live(Device='0x0004', ZoneStatusChange=1, ZoneStatus=1, Endpoint=1, LinkQuality=60)
    live(Device='0x0005', CurrentPositionLiftPercentage=40, Endpoint=1, LinkQuality=60)
    live(Device='0x0001', Power=0, Endpoint=1, LinkQuality=110)
    info(Device='0x0006', Name='Telecomando', IEEEAddr='0x0000000000000006', ModelId='Remote switch', Endpoints=[1], Config=[],
         BatteryPercentage=90)
    live(**{'Device': '0x0006', '0006!01': '', 'Power': 1, 'Endpoint': 1, 'LinkQuality': 50})
    receive('tasmota-zigbee-ui/zigbee_prova', {'types': {'0x0000000000000002': 'light'}})
    receive('tasmota-zigbee-ui/zigbee_prova/sched/0x0000000000000003',
            {'on': True, 'by': 'd', 't': [16, 18, 20.5], 'd': ['3' * 48] * 7, 'away': None})
    receive('tele/zigbee_prova/ZbState', {'ZbState': {'Status': 30, 'ShortAddr': '0x0007', 'IEEEAddr': '0x0000000000000007'}})
    receive('stat/zigbee_prova/RESULT', {'ZbSend': 'Unknown device'})
    receive(TOPIC, 'testo non JSON')
    plugin.onHeartbeat()

    for ieee, device in list(plugin.Devices.items()):
        for unit in list(device.Units):
            for command, level in (('On', 0), ('Off', 0), ('Set Level', 50), ('Open', 0), ('Close', 0), ('Stop', 0), ('Toggle', 0)):
                plugin.onCommand(ieee, unit, command, level, '')
            plugin.onCommand(ieee, unit, 'Set Color', 60, json.dumps({'m': 3, 'r': 255, 'g': 80, 'b': 0, 't': 0}))
            plugin.onCommand(ieee, unit, 'Set Color', 60, json.dumps({'m': 2, 'r': 0, 'g': 0, 'b': 0, 't': 128}))
    plugin.onHeartbeat()
    receive('tele/zigbee_prova/LWT', 'Offline')
    plugin.onDisconnect(connection)
    plugin.onStop()
    return log


def main():
    log = run_scenario(os.path.join(ROOT, 'plugin.py'))
    created = {(entry[1][-1], entry[2]) for entry in log if entry[0] == 'crea'}
    sent = [entry[3] for entry in log if entry[0] == 'mqtt' and entry[1] == 'PUBLISH']
    # (nome del controllo, esito). I numeri di unità sono all'inizio di plugin.py
    checks = [
        ('luce creata', ('1', 1) in created),
        ('interruttore doppio: due unità', {('2', 1), ('2', 2)} <= created),
        ('termostato: temperatura, impostata, modo', {('3', 20), ('3', 11), ('3', 13)} <= created),
        ('contatto creato', ('4', 30) in created),
        ('tapparella creata', ('5', 10) in created),
        ('telecomando creato', ('6', 12) in created),
        ('comando alla seconda uscita', any('"0x0002"' in s and '"Endpoint":2' in s and '"Send"' in s for s in sent)),
        ('temperatura inviata al termostato', any('"0x0003"' in s and 'OccupiedHeatingSetpoint' in s for s in sent)),
    ]
    for name, passed in checks:
        print('ok  ' if passed else 'FAIL', name)
    return 0 if all(passed for _, passed in checks) else 1


if __name__ == '__main__':
    sys.exit(main())
