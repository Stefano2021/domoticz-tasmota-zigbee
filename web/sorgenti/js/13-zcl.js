/*
 * Codifica dei messaggi Zigbee (ZCL) in esadecimale, per ZbSend con "Send":"CCCC_AA/dati".
 */

/** Vero per i tipi numerici, che hanno una soglia di variazione. */
const isAnalog = (t) => (t >= 0x20 && t <= 0x2f) || (t >= 0x38 && t <= 0x3a) || (t >= 0xe0 && t <= 0xe2);

/** Lunghezza in byte di un tipo; 0 se variabile. */
const typeLength = (t) =>
  t === 0x10 || t === 0x30
    ? 1
    : t === 0x31
      ? 2
      : t >= 0x08 && t <= 0x0f
        ? t - 7
        : t >= 0x18 && t <= 0x1f
          ? t - 0x17
          : t >= 0x20 && t <= 0x27
            ? t - 0x1f
            : t >= 0x28 && t <= 0x2f
              ? t - 0x27
              : t >= 0xe0 && t <= 0xe2
                ? 4
                : t === 0xe8 || t === 0xe9
                  ? 2
                  : 0;

/** Intero in esadecimale, byte meno significativo per primo. */
const littleEndian = (v, n) => {
  let b = BigInt.asUintN(n * 8, BigInt(Math.round(v)));
  let s = '';
  for (let i = 0; i < n; i++) {
    s += hex2(Number(b & 255n));
    b >>= 8n;
  }
  return s;
};

/** Valore codificato secondo il tipo. */
function encodeValue(t, v) {
  if (t === 0x39 || t === 0x3a) {
    const n = t === 0x39 ? 4 : 8;
    const b = new DataView(new ArrayBuffer(n));
    if (n === 4) {
      b.setFloat32(0, v, true);
    } else {
      b.setFloat64(0, v, true);
    }
    return [...new Uint8Array(b.buffer)].map(hex2).join('');
  }
  if (t === 0x38) {
    return littleEndian(v ? 0x1400 : 0, 2);
  }
  return littleEndian(v, typeLength(t) || 1);
}

/** Dati di "Configure Reporting" per un attributo. */
const reportConfigHex = (a, t, mi, ma, ch) =>
  '00' +
  littleEndian(a, 2) +
  hex2(t) +
  littleEndian(mi, 2) +
  littleEndian(ma, 2) +
  (isAnalog(t) ? encodeValue(t, ch) : '');

/** Invia un messaggio grezzo. sep: '_' comando generale, '!' comando del cluster. */
const sendRaw = (device, endpoint, cluster, manufacturer, sep, commandId, hex) =>
  zbSend(
    device,
    {
      ...(manufacturer
        ? {
            Manuf: manufacturer,
          }
        : {}),
      Send: hex4(cluster) + sep + hex2(commandId) + (hex ? '/' + hex : ''),
    },
    endpoint,
  );

/** Sostituisce {C}, {U}, {L}... con indirizzo del coordinatore e ore attuali. */
function fillPlaceholders(h) {
  const now = new Date();
  const x = Math.floor(now / 1000);
  const u = x - 946684800;
  const off = -now.getTimezoneOffset() * 60;
  const y = now.getUTCFullYear();
  const sun = (m, s) => {
    const q = new Date(Date.UTC(y, m, 31, 1));
    q.setUTCDate(31 - q.getUTCDay());
    return q / 1000 - 946684800 - s;
  };
  return h.replace(/\{(\w)\}/g, (_, k) =>
    k === 'C'
      ? String(app.coordinator?.IEEEAddr || '')
          .replace(/^0x/, '')
          .padStart(16, '0')
          .match(/../g)
          .reverse()
          .join('')
          .toUpperCase()
      : k === 'Z'
        ? littleEndian(-new Date(y, 0, 1).getTimezoneOffset() * 60, 4)
        : littleEndian(
            {
              U: u,
              L: u + off,
              X: x,
              Y: x + off,
              A: sun(2, 0),
              B: sun(9, 1),
            }[k],
            4,
          ),
  );
}
