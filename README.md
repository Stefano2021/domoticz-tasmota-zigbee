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
| Topic del bridge Tasmota | Quello in **MQTT Full Topic**, senza `cmnd/` e senza `/` finale |
| FullTopic di Tasmota | `%prefix%/%topic%/`, se non è stato cambiato |
| Posizione tapparelle | Invertita, se si muovono al contrario |

### Esempio di configurazione

I dati nelle immagini sono inventati: usa quelli del tuo impianto.

**1. In Tasmota** apri **Information** e leggi i valori evidenziati (immagine illustrativa). Se *MQTT Topic* contiene `%06X`, non usarlo: è solo un modello. Il topic vero è in *MQTT Full Topic*.

![Valori MQTT da leggere nella pagina Information di Tasmota](img/tasmota-mqtt.png)

**2. In Domoticz** riportali in **Hardware**. `%prefix%/%topic%/` va scritto così com'è.

![Modulo del plugin compilato nella pagina Hardware di Domoticz](img/domoticz-hardware.png)

## Dispositivi creati

- Interruttori e prese, anche a più uscite
- Luci con intensità, bianco caldo/freddo e colore
- Tapparelle con posizione e stop
- Termostati: temperatura impostata, temperatura letta, valvola, modo di funzionamento, riscaldamento attivo, finestra aperta
- Sensori: temperatura, umidità, pressione, luminosità, CO₂, potenza, tensione
- Contatti, movimento, perdita d'acqua, fumo, monossido, vibrazione
- Telecomandi, come selettore da usare negli eventi

## Note

- Il nome viene letto da Tasmota solo quando il dispositivo è creato. Dopo si cambia in Domoticz.
- L'energia in kWh è calcolata da Domoticz sulla potenza ricevuta, quindi è una stima.
- I dispositivi non raggiungibili sono segnalati come scaduti.
- Modo di funzionamento e stato del riscaldamento compaiono dopo la prima risposta del termostato. Se è a batteria, sveglialo premendo un suo tasto.
- I termostati Tuya `TS0601` richiedono in Tasmota un file `.zb` che dia un nome ai loro valori, per esempio [`legacy_tuya.zb`](https://github.com/arendst/Tasmota/blob/development/tasmota/zigbee/legacy_tuya.zb).

## Pagina web per gestire la rete Zigbee

[`web/tasmota-zigbee.html`](web/tasmota-zigbee.html) è una pagina indipendente dal plugin, in stile Zigbee2MQTT. Serve ad abbinare, rinominare e rimuovere i dispositivi, comandarli, e gestire gruppi, scene, binding, reporting e mappa della rete.

1. Scarica il file e aprilo nel browser. **Prova con dati simulati** la mostra senza broker.
2. Il broker deve accettare connessioni WebSocket. In Mosquitto:

   ```
   listener 9001
   protocol websockets
   ```

   Se nella configurazione non c'è già `listener 1883`, va aggiunto anche quello.
3. Collegati a `ws://IP-del-broker:9001`. Da una pagina aperta in HTTPS serve `wss://`.

`ws://` non è cifrato: usalo solo nella rete locale.

### Lingue

La pagina è in italiano, inglese, francese, tedesco e spagnolo. Al primo avvio usa la lingua del browser; si cambia dal menu in alto o da **Impostazioni**. Nomi dei dispositivi, comandi e topic non vengono tradotti.

*The web page is available in Italian, English, French, German and Spanish.*

### Cronotermostato

Nella pagina **Cronotermostato** si crea un programma settimanale per ogni termostato: tre temperature (Ridotta, Risparmio, Comfort) su fasce di mezz'ora, periodo di assenza e copia su altri termostati.

![Programma settimanale nella pagina web, con dati di esempio](img/cronotermostato.png)

Per ogni programma si sceglie dove funziona. Una volta salvato, la pagina può restare chiusa.

| Dove | Come | Limiti |
|---|---|---|
| **Nel bridge Tasmota** (predefinito) | Timer e Regole di Tasmota | 16 timer in tutto, condivisi tra i termostati |
| **Dentro il termostato** | Programma settimanale Zigbee standard (cluster `0x0201`) | Solo modelli che lo supportano, non i Tuya `TS0601` né i Vimar `WheelThermostat_v1.0` |
| **In Domoticz** | Plugin dalla versione 1.2.0 | Domoticz deve restare acceso |

- La pagina usa solo Timer e Regole liberi e non tocca quelli già presenti. Dopo ogni salvataggio rilegge il bridge e verifica.
- Nel bridge conta l'ora di Tasmota: la pagina avvisa se è sbagliata e può impostare l'ora italiana.
- Se il bridge è spento all'ora di un cambio, quel cambio viene saltato.
- Il termostato va messo su *Caldo* o *Manuale*, altrimenti il suo programma interno può interferire.
- Una temperatura cambiata a mano resta valida fino alla fascia successiva.
- Una copia dei programmi resta sul broker, in `tasmota-zigbee-ui/<topic>/`.

### Scene

Una scena riporta le luci, le prese e le tapparelle di un gruppo ai valori salvati, con un solo comando. I valori restano nella memoria dei dispositivi, quindi la scena funziona anche a pagina chiusa.

![Una scena nella pagina web, con dati di esempio](img/scene.png)

1. In **Gruppi** crea un gruppo e aggiungi i dispositivi.
2. In **Scene** premi **Nuova scena**. Puoi memorizzare lo stato attuale dei dispositivi o scegliere tu i valori di ognuno.
3. Premi **Richiama** per attivarla. Per farlo da Domoticz, da una Regola o da un altro programma usa il comando indicato nella scheda, per esempio `ZbSend {"Group":100,"Send":{"RecallScene":"100,1"}}`.

- Non tutti i dispositivi hanno le scene (cluster `0x0005`) o memoria libera. In quel caso i valori li invia la pagina, quando la scena si richiama da qui; il comando Tasmota da solo non agisce su di loro.
- **Leggi le scene dai dispositivi** trova anche le scene create da altri programmi. I nomi non sono salvati nei dispositivi ma sul broker, in `tasmota-zigbee-ui/<topic>/scene`.
- Il bianco è salvato come colore, perché le scene Zigbee non hanno la temperatura di colore.
- I dispositivi con più uscite salvano solo la prima. I termostati sono esclusi.

### Comandi

La pagina **Comandi** elenca tutti i comandi Zigbee di Tasmota, ognuno con la sua spiegazione e un modulo da compilare. Prima dell'invio mostra la riga di comando, da copiare anche in una Regola o in Domoticz; dopo l'invio mostra le risposte.

![Invio di un comando, con dati di esempio](img/comandi.png)

- Ci sono i comandi del bridge (`ZbStatus`, `ZbName`, `ZbBind`…), quelli che `ZbSend` invia ai dispositivi (`Power`, `Color`, `ShutterLift`…), lettura e scrittura degli attributi, reporting, opzioni dei messaggi e messaggi grezzi.
- I comandi che cancellano dati, riavviano il bridge o obbligano ad abbinare di nuovo i dispositivi chiedono conferma.
- Alcuni comandi esistono solo per certi chip o firmware: la pagina lo indica e segnala se il bridge non li conosce.

### Lettura e scrittura come Zigbee2MQTT

La scheda **Zigbee2MQTT** di un dispositivo elenca le funzioni che Zigbee2MQTT prevede per quel modello, con i pulsanti per leggerle e scriverle e il comando Tasmota corrispondente. Dopo una scrittura il valore viene riletto dal dispositivo.

![Lettura e scrittura di un interruttore, con dati di esempio](img/lettura-scrittura.png)

Alcune funzioni composte, come colore e programmi settimanali, non sono riproducibili da qui: la pagina le elenca in fondo.

### Configura come Zigbee2MQTT

Al primo collegamento Zigbee2MQTT interroga il dispositivo, poi esegue la funzione `configure` del modello: binding, reporting, scritture e comandi del produttore. Tasmota ne fa solo una parte. In **Configurazione iniziale**, nella stessa scheda, la pagina mostra tutti i passi previsti e, con **Configura come Zigbee2MQTT**, li invia tramite Tasmota e ne controlla l'esito.

![Configurazione di un telecomando Legrand, con dati di esempio](img/configura-zigbee2mqtt.png)

- **Automatica all'abbinamento**: la pagina esegue la funzione `configure` del modello appena un nuovo dispositivo si collega, se è aperta. Si disattiva nella finestra di abbinamento o nelle Impostazioni.
- **Legrand e BTicino**: durante l'abbinamento possono chiedere al bridge l'attributo `0000/F000` e lasciare la rete se nessuno risponde. Tasmota non risponde; la pagina invia 23 come Zigbee2MQTT, se è aperta: `ZbSend {"Device":"0x1234","Endpoint":1,"Manuf":4129,"Send":"0000^01/00F0002317000000"}`.
- Prima dell'invio si possono togliere i passi che non servono.
- I dispositivi a batteria vanno svegliati premendo un loro tasto prima e durante l'invio.
- I Tuya `TS0601` usano *datapoint* diversi per ogni modello: qui c'è solo la loro procedura iniziale.

I dati (oltre 4800 modelli, con tutti i cluster e gli attributi) sono estratti da [zigbee-herdsman-converters](https://github.com/Koenkk/zigbee-herdsman-converters) e [zigbee-herdsman](https://github.com/Koenkk/zigbee-herdsman). Una copia è dentro la pagina. **Impostazioni → Recupera dati aggiornati** scarica quella nuova da [`dati/zigbee2mqtt.json`](dati/zigbee2mqtt.json), che GitHub Actions rigenera ogni lunedì se è uscita una versione nuova. Per rigenerarla a mano:

```
cd tools
npm install
npm run estrai
```

## Per chi modifica il codice

I sorgenti della pagina sono in [`web/sorgenti`](web/sorgenti), divisi per argomento e commentati; `web/tasmota-zigbee.html` è il file generato. Si parte da [CONTRIBUIRE.md](CONTRIBUIRE.md); la struttura è descritta in [docs/ARCHITETTURA.md](docs/ARCHITETTURA.md).

## Licenza

Il codice di questo progetto ha licenza [MIT](LICENSE).

Le parti di altri progetti mantengono la loro licenza:

- Dati di zigbee-herdsman-converters e zigbee-herdsman: MIT ([testo](dati/LICENSE-zigbee-herdsman.md))
- [MQTT.js](https://github.com/mqttjs/MQTT.js), incluso nella pagina: MIT ([testo](web/LICENSE-MQTT.js.md))
- I nomi e i numeri degli attributi in `web/sorgenti/tasmota-attributi.json` sono ricavati dai sorgenti di [Tasmota](https://github.com/arendst/Tasmota), che ha licenza GPL-3.0
