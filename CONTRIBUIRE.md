# Modificare il codice

Prima lettura consigliata: [docs/ARCHITETTURA.md](docs/ARCHITETTURA.md).

## Preparazione

Serve Node.js 22 o successivo; Python 3 per il plugin.

```
cd tools
npm install
npx playwright install chromium
```

## Ciclo di lavoro

| Comando (in `tools/`) | Cosa fa |
|---|---|
| `npm run pagina` | Costruisce `web/tasmota-zigbee.html` dai sorgenti |
| `npm run formatta` | Impagina il codice in modo uniforme |
| `npm run controlla` | Cerca nomi inesistenti e variabili inutilizzate |
| `npm run prova` | Prova la pagina in un browser vero, con un bridge simulato |
| `python3 test/prova_plugin.py` | Prova il plugin senza Domoticz |
| `npm run estrai` | Rigenera i dati di Zigbee2MQTT |

Per una prova veloce a mano: apri la pagina e premi **Prova con dati simulati**.

## Dove mettere le mani

| Voglio… | File |
|---|---|
| Mostrare un attributo nuovo | `05-dispositivi.js`, `ATTRIBUTES` |
| Far riconoscere un modello | `05-dispositivi.js`, `deviceKind`; nel plugin `ZigbeeDevice.kind` |
| Gestire una risposta nuova di Tasmota | `07-messaggi.js`, `handlePayload` |
| Aggiungere un pulsante | HTML in `18-viste.js` con `data-a="nome"`, funzione in `clickActions` (`19-eventi.js`) |
| Aggiungere una pagina o una scheda | `18-viste.js`, `pages` o `deviceTabs` |
| Tradurre una funzione di Zigbee2MQTT | `15-z2m-funzioni.js`, `FEATURE_NAMES` |
| Correggere o aggiungere una traduzione | `web/sorgenti/lingue/<lingua>.json` |
| Aggiungere una lingua | Un nuovo file in `web/sorgenti/lingue` e una riga in `LANGUAGES` (`03-lingua.js`) |
| Aggiungere un sensore in Domoticz | `plugin.py`, `SENSORS` o `BINARY` |
| Simulare un dispositivo | `01-simulatore.js`, `add(...)` |

## Regole per ogni nuova versione

1. Si modificano i sorgenti, mai i file generati (`web/tasmota-zigbee.html`, `dati/zigbee2mqtt.json`).
2. Nomi per esteso, in inglese (`deviceLabel`, non `dl`). Una lettera sola va bene solo in espressioni di una riga.
3. Commenti e testi in italiano. Ogni funzione ha una riga che dice cosa fa; il corpo si commenta solo dove il *perché* non è evidente.
   Ogni testo nuovo della pagina va tradotto nei file di `web/sorgenti/lingue`: `npm run lingue` elenca quelli che mancano.
4. Una istruzione per riga e un argomento per file.
5. I valori che arrivano da fuori passano da `escapeHtml` prima di entrare nell'HTML.
6. Una funzione nuova ha il suo controllo in `tools/test/`.
7. Prima di pubblicare: `npm run formatta`, `npm run controlla`, `npm run prova` e `prova_plugin.py` senza errori.
8. Se cambiano struttura o campi dello stato si aggiorna `docs/ARCHITETTURA.md`.
9. Nessun dato personale (indirizzi, topic, password) nei file o negli esempi.
