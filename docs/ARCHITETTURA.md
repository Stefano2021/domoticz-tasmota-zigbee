# Come è fatto il progetto

| Cartella o file | Contenuto |
|---|---|
| `plugin.py` | Plugin per Domoticz. Domoticz richiede un file unico con questo nome |
| `web/sorgenti/` | Sorgenti della pagina web: **si modificano questi** |
| `web/tasmota-zigbee.html` | Pagina pronta all'uso. È generata: le modifiche fatte qui si perdono |
| `dati/zigbee2mqtt.json` | Dati estratti da Zigbee2MQTT. È generato |
| `tools/` | Costruzione della pagina, estrazione dei dati, controlli e prove |

## Pagina web

Non usa framework: è JavaScript semplice, diviso in file per argomento. `tools/costruisci-pagina.mjs` li unisce in ordine alfabetico, quindi il numero all'inizio del nome decide l'ordine. Tutti i file condividono gli stessi nomi globali.

| File | Argomento |
|---|---|
| `01-simulatore.js` | Bridge simulato per la demo e le prove |
| `02-utilita.js`, `03-dom.js` | Funzioni generali, aggiornamento della pagina |
| `04-stato.js` | Lo stato (`app`) |
| `05-dispositivi.js` | Riconoscimento dei dispositivi, nomi e unità dei valori |
| `06-mqtt.js`, `07-messaggi.js` | Collegamento, coda dei comandi, messaggi in arrivo |
| `08-azioni.js` | Letture e comandi verso i dispositivi |
| `09-cronotermostato.js`, `10-mappa.js`, `11-reporting.js`, `11-scene.js` | Una funzione per file |
| `11-comandi-elenco.js`, `11-comandi.js` | Tutti i comandi Zigbee di Tasmota (per aggiungerne uno basta una voce nell'elenco) e la pagina che li invia |
| `03-lingua.js`, `lingue/*.json` | Traduzione: i sorgenti sono in italiano, `updateHtml` sostituisce i testi con quelli della lingua scelta |
| `12-` … `16-z2m-*.js`, `13-zcl.js` | Dati e procedure di Zigbee2MQTT, codifica dei messaggi Zigbee |
| `17-componenti.js`, `18-viste.js` | HTML delle schermate |
| `19-eventi.js` | Risposte a clic, campi e moduli |
| `20-avvio.js` | Avvio e operazioni periodiche |

### Il giro completo

```
messaggio MQTT -> onMessage -> handlePayload -> mergeDevice -> app -> draw() -> render()
clic dell'utente -> clickActions -> sendCommand -> coda -> bridge Tasmota
```

Le schermate sono funzioni che leggono `app` e restituiscono HTML; `updateHtml` cambia nella pagina solo le parti diverse. Chi modifica lo stato chiama poi `draw()`.

Nell'HTML il collegamento con il codice è in questi attributi:

| Attributo | Quando | Funzione chiamata |
|---|---|---|
| `data-a="nome"` | clic | `clickActions.nome(elemento)` |
| `data-ch="nome"` | valore cambiato | `changeActions.nome(elemento)` |
| `data-in="nome"` | valore in movimento | `inputActions.nome(elemento)` |
| `data-f="nome"` | modulo inviato | `submitActions.nome(modulo)` |
| `data-d` | | indirizzo breve del dispositivo |
| `data-k` | | chiave che identifica l'elemento quando cambia posizione |
| `data-live` | | il valore del campo segue lo stato |

### Campi principali di `app`

| Campo | Contenuto |
|---|---|
| `connection` | Broker, utente, topic, FullTopic |
| `status` | `off`, `connecting`, `choose`, `on`, `demo` |
| `devices` | `Map`: indirizzo breve -> dispositivo |
| `meta` | Gruppi, tipi scelti a mano, appartenenze. Salvati sul broker |
| `schedules`, `drafts` | Programmi del cronotermostato salvati e in modifica |
| `scenes` | Scene, con chiave `<gruppo>-<ID>`. Salvate sul broker; la struttura è descritta in `11-scene.js` |
| `command`, `commandSearch` | Pagina Comandi: comando scelto, valori, ultimo invio, ricerca |
| `sceneDraft`, `sceneJob` | Scena in modifica; salvataggio o lettura in corso |
| `featureBusy` | Dispositivo di cui si aspetta la risposta: i suoi messaggi finiscono in `replies` |
| `bridgeSettings` | Timer e Regole letti dal bridge |
| `bindings`, `reporting` | Binding e reporting letti dai dispositivi |
| `join` | Abbinamento in corso |
| `map` | Nodi e collegamenti della rete |
| `configRun`, `replies` | Configurazione Zigbee2MQTT in corso e risposte ricevute |
| `modal` | Finestra aperta: `{t: nome in dialogs, ...}` |

### Un dispositivo

| Campo | Contenuto |
|---|---|
| `id`, `ieee` | Indirizzo breve (può cambiare) e IEEE (stabile) |
| `name`, `names` | Nome, nomi delle uscite |
| `model`, `manufacturer` | Modello e produttore dichiarati |
| `endpoints`, `clusters`, `config` | Endpoint, cluster per endpoint (`i` ingresso, `o` uscita), `ZbConfig` di Tasmota |
| `values`, `ep` | Ultimi valori; `ep` è lo stato acceso/spento per uscita |
| `battery`, `signal`, `reachable`, `lastSeen` | Batteria, qualità del segnale, raggiungibilità, ultimo contatto |

### Topic usati per conservare i dati (con retain)

`tasmota-zigbee-ui/<topic>` gruppi e tipi, `…/scene` scene, `…/crono/<IEEE>` programmi eseguiti dal bridge o dal termostato, `…/sched/<IEEE>` programmi eseguiti da Domoticz, `…/plugin` segnale di vita del plugin.

## Plugin Domoticz

`onMessage` riceve il JSON di Tasmota, `update_device` aggiorna un `ZigbeeDevice`, `sync_units` crea e aggiorna le unità di Domoticz. `onCommand` fa il percorso inverso. I numeri di unità non vanno cambiati: Domoticz creerebbe dei doppioni.
