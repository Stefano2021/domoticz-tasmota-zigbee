# Tasmota Zigbee per Domoticz

Plugin Python che crea, aggiorna e comanda in Domoticz i dispositivi Zigbee collegati a un bridge Tasmota (Zigbee2Tasmota), attraverso MQTT.

Provato con Domoticz 2026.4 e Mosquitto usando un bridge Tasmota simulato, non ancora con dispositivi fisici.

## Requisiti

- Domoticz 2023.1 o successivo con i plugin Python attivi
- Un broker MQTT, per esempio Mosquitto
- Un bridge Tasmota con supporto Zigbee, collegato allo stesso broker

Non servono altre librerie Python.

## Installazione

Dalla cartella dei plugin di Domoticz:

```
cd ~/domoticz/plugins
git clone https://github.com/Stefano2021/domoticz-tasmota-zigbee.git TasmotaZigbee
sudo systemctl restart domoticz
```

Poi in Domoticz:

1. In **Impostazioni** attiva **Accetta nuovi dispositivi hardware**.
2. In **Hardware** aggiungi **Tasmota Zigbee (Zigbee2Tasmota)**.

| Campo | Valore |
|---|---|
| Indirizzo del broker MQTT | `127.0.0.1` se il broker è sullo stesso server |
| Porta | `1883`, oppure `8883` per il collegamento cifrato |
| Utente e password MQTT | Quelli del broker |
| Topic del bridge Tasmota | In Tasmota: Configurazione, MQTT |
| FullTopic di Tasmota | `%prefix%/%topic%/`, se non è stato cambiato |
| Posizione tapparelle | Invertita, se si muovono al contrario |

## Dispositivi creati

- Interruttori e prese, anche a più uscite
- Luci con intensità, bianco caldo/freddo e colore
- Tapparelle con posizione e stop
- Termostati: temperatura impostata, temperatura letta, valvola
- Sensori: temperatura, umidità, pressione, luminosità, CO₂, potenza, tensione
- Contatti, movimento, perdita d'acqua, fumo, monossido, vibrazione
- Telecomandi, come selettore da usare negli eventi

## Note

- Il nome viene letto da Tasmota solo quando il dispositivo è creato. Dopo si cambia in Domoticz.
- L'energia in kWh è calcolata da Domoticz sulla potenza ricevuta, quindi è una stima.
- I dispositivi non raggiungibili sono segnalati come scaduti.
