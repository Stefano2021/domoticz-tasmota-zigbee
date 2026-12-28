/*
 * Unisce i sorgenti di web/sorgenti in un solo file, web/tasmota-zigbee.html, che funziona anche senza server.
 *
 * Uso:  cd tools && npm install && npm run pagina
 *
 * I file JavaScript vengono uniti in ordine alfabetico: per questo il nome inizia con un numero.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const toolsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(toolsDir, '..');
const sources = path.join(root, 'web/sorgenti');
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');

/** Traduzioni di web/sorgenti/lingue: { lingua: { testo italiano: traduzione } }. */
function readTranslations() {
  const folder = path.join(sources, 'lingue');
  return Object.fromEntries(
    fs.readdirSync(folder).map((name) => [path.basename(name, '.json'), JSON.parse(read(folder, name))]),
  );
}

/** I file JavaScript, uno dopo l'altro, con il nome del file come intestazione. */
function buildProgram() {
  const folder = path.join(sources, 'js');
  const files = fs
    .readdirSync(folder)
    .filter((name) => name.endsWith('.js'))
    .sort();
  const tasmotaNames = read(sources, 'tasmota-attributi.json').trim();
  return [
    "'use strict';",
    '/* Nomi degli attributi in Tasmota: nome -> [cluster, attributo, moltiplicatore] */',
    `const TASMOTA_ATTRIBUTES = ${tasmotaNames};`,
    '/* Traduzioni, da web/sorgenti/lingue */',
    `const TRANSLATIONS = ${JSON.stringify(readTranslations()).replaceAll('</', '<\\/')};`,
    ...files.map((name) => `\n/* ########## ${name} ########## */\n${read(folder, name)}`),
  ].join('\n');
}

/** Libreria MQTT, senza sequenze che chiuderebbero il tag script. */
function buildMqttLibrary() {
  return read(toolsDir, 'node_modules/mqtt/dist/mqtt.min.js')
    .replace(/<\/script/gi, '<\\/script')
    .replace(/\/\/# sourceMappingURL.*/, '');
}

const parts = {
  STILE: read(sources, 'stile.css').trim(),
  MQTT: buildMqttLibrary(),
  DATI_Z2M: zlib.gzipSync(read(root, 'dati/zigbee2mqtt.json'), { level: 9 }).toString('base64'),
  PROGRAMMA: buildProgram(),
};
const page = read(sources, 'pagina.html').replace(/\{\{(\w+)\}\}/g, (_, name) => parts[name]);

// copia del solo programma, per il controllo con ESLint (npm run controlla)
fs.mkdirSync(path.join(toolsDir, '.controllo'), { recursive: true });
fs.writeFileSync(path.join(toolsDir, '.controllo/pagina.js'), parts.PROGRAMMA);

const output = path.join(root, 'web/tasmota-zigbee.html');
fs.writeFileSync(output, page);
console.log(`${output}: ${(page.length / 1024).toFixed(0)} kB`);
