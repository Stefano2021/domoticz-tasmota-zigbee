/*
 * Mappa della rete: raccolta dei collegamenti, percorso stimato, disegno.
 */

/** Risposta di ZbMap: vicini di un nodo. */
function onMapData(message) {
  const map = app.map;
  const id = toShortAddress(message.Device);
  if (!id) {
    return;
  }
  (map.nodes[id] ??= {}).ans = 1;
  if (map.run) {
    map.done = Object.values(map.nodes).filter((node) => node.ans).length;
  }
  for (const neighbour of message.Map || []) {
    const other = toShortAddress(neighbour.Device);
    if (!other || other === id) {
      continue;
    }
    const node = (map.nodes[other] ??= {});
    if (neighbour.DeviceType && neighbour.DeviceType !== 'Unknown') {
      node.type = neighbour.DeviceType;
    }
    const edgeKey = [id, other].sort().join('|');
    const edge = (map.edges[edgeKey] ??= {
      a: id,
      b: other,
      q: {},
    });
    if (neighbour.LinkQuality != null) {
      edge.q[id] = neighbour.LinkQuality;
    }
    if (neighbour.Relationship === 'Child') {
      edge.par = id;
    } else if (neighbour.Relationship === 'Parent') {
      edge.par = other;
    }
  }
  clearTimeout(onMapData.t);
  onMapData.t = setTimeout(
    () =>
      storage.set('map.' + app.connection.topic, {
        nodes: app.map.nodes,
        edges: app.map.edges,
        at: app.map.at,
      }),
    1500,
  );
}

/**
 * Qualità di un collegamento: la peggiore delle due direzioni.
 * qualità di un collegamento: la peggiore delle due direzioni, quando si conoscono entrambe
 */
const edgeQuality = (edge) => {
  const qualities = Object.values(edge.q).filter((x) => x > 0);
  return qualities.length ? Math.min(...qualities) : 0;
};

/** Colore per la qualità. */
const qualityClass = (q) => (q >= 100 ? 'ok' : q >= 50 ? 'warn' : 'bad');

/** Vero per i dispositivi finali, che non fanno da ripetitore. */
const isEndDevice = (id, n) =>
  n.type === 'Device' || n.type === 'EndDevice' || (!n.type && app.devices.get(id)?.battery != null);

/**
 * Percorso stimato di ogni nodo (Dijkstra, i collegamenti deboli costano di più). I dispositivi finali usano il genitore reale.
 * percorso stimato: Dijkstra con costo più alto per i collegamenti deboli. I dispositivi finali usano il genitore reale
 */
function buildNetwork() {
  const map = app.map;
  const nodes = {
    '0x0000': {
      type: 'Coordinator',
    },
    ...map.nodes,
  };
  for (const id in nodes) {
    if (id !== '0x0000' && !app.devices.has(id)) {
      delete nodes[id];
    }
  }
  for (const device of deviceList()) {
    nodes[device.id] ??= {};
  }
  const neighbours = {};
  for (const e of Object.values(map.edges)) {
    if (!nodes[e.a] || !nodes[e.b]) {
      continue;
    }
    const q = edgeQuality(e);
    (neighbours[e.a] ??= []).push({
      to: e.b,
      q,
      e,
    });
    (neighbours[e.b] ??= []).push({
      to: e.a,
      q,
      e,
    });
  }
  const parentOf = {};
  const qualityOf = {};
  const cost = {
    '0x0000': 0,
  };
  const done = {};
  const linkCost = (q) => (q >= 200 ? 1 : q >= 150 ? 1.6 : q >= 100 ? 2.5 : q >= 50 ? 5 : 9);
  for (;;) {
    let nearest = null;
    for (const i in cost) {
      if (!done[i] && (nearest == null || cost[i] < cost[nearest])) {
        nearest = i;
      }
    }
    if (nearest == null) {
      break;
    }
    done[nearest] = 1;
    for (const link of neighbours[nearest] || []) {
      if (!link.q || isEndDevice(link.to, nodes[link.to])) {
        continue;
      }
      const newCost = cost[nearest] + linkCost(link.q);
      if (!(link.to in cost) || newCost < cost[link.to] - 1e-9) {
        cost[link.to] = newCost;
        parentOf[link.to] = nearest;
        qualityOf[link.to] = link.q;
      }
    }
  }
  for (const id in nodes) {
    if (id !== '0x0000' && isEndDevice(id, nodes[id])) {
      const parentLink = (neighbours[id] || [])
        .filter((link) => link.to in cost)
        .sort((newCost, y) => (y.e.par === y.to) - (newCost.e.par === newCost.to) || y.q - newCost.q)[0];
      if (parentLink) {
        parentOf[id] = parentLink.to;
        qualityOf[id] = parentLink.q;
      }
    }
  }
  const childrenOf = {};
  const unlinked = [];
  for (const id in nodes) {
    if (id !== '0x0000') {
      if (parentOf[id]) {
        (childrenOf[parentOf[id]] ??= []).push(id);
      } else {
        unlinked.push(id);
      }
    }
  }
  const size = (id) => 1 + (childrenOf[id] || []).reduce((s, k) => s + size(k), 0);
  for (const k in childrenOf) {
    childrenOf[k].sort(
      (newCost, y) => size(y) - size(newCost) || nodeName(newCost).localeCompare(nodeName(y)),
    );
  }
  return {
    N: nodes,
    adj: neighbours,
    next: parentOf,
    qual: qualityOf,
    kids: childrenOf,
    loose: unlinked,
  };
}

/** Nome di un nodo. */
const nodeName = (id) => {
  if (id === '0x0000') {
    return 'Coordinatore';
  }
  const device = app.devices.get(id);
  return device?.name || device?.model || id;
};

/** Nodi attraversati fino al coordinatore. */
const pathToCoordinator = (network, id) => {
  const path = [id];
  while (network.next[id] && path.length < 20) {
    path.push((id = network.next[id]));
  }
  return path;
};

/**
 * Punti a distanza uguale lungo un'ellisse.
 * anelli: router all'interno, dispositivi finali fuori accanto al loro router; posizioni a distanza uguale lungo l'ellisse
 */
function ellipsePoints(rx, ry) {
  const steps = 720;
  const lengths = [0];
  for (let i = 1; i <= steps; i++) {
    const a = ((i - 1) / steps) * 2 * Math.PI;
    const b = (i / steps) * 2 * Math.PI;
    lengths.push(
      lengths[i - 1] + Math.hypot(rx * (Math.cos(b) - Math.cos(a)), ry * (Math.sin(b) - Math.sin(a))),
    );
  }
  return (fraction) => {
    const distance = (((fraction % 1) + 1) % 1) * lengths[steps];
    let i = 1;
    while (lengths[i] < distance) {
      i++;
    }
    const a =
      ((i - 1 + (distance - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1)) / steps) * 2 * Math.PI -
      Math.PI / 2;
    return [rx * Math.cos(a), ry * Math.sin(a)];
  };
}

/** Disegno: router sull'anello interno, dispositivi finali fuori, accanto al loro router. */
function mapSvg(network) {
  const { N, adj, next, qual, kids } = network;
  const selected = app.mapSelected in N ? app.mapSelected : null;
  const routers = [];
  const endDevicesOf = (id) => (kids[id] || []).filter((scale) => isEndDevice(scale, N[scale]));
  (function walk(id) {
    for (const scale of kids[id] || []) {
      if (!isEndDevice(scale, N[scale])) {
        routers.push(scale);
        walk(scale);
      }
    }
  })('0x0000');
  const ringNodes = [...routers];
  if (endDevicesOf('0x0000').length) {
    ringNodes.push('0x0000');
  }
  const weight = (id) => Math.max(id === '0x0000' ? 0 : 1, endDevicesOf(id).length * 0.68);
  const totalWeight = ringNodes.reduce((x, i) => x + weight(i), 0) || 1;
  const scale = Math.max(1, Math.sqrt(totalWeight / 26));
  const width = Math.round(1240 * Math.min(scale, 1.35));
  const height = Math.round(840 * Math.min(scale, 1.35));
  const cx = width / 2;
  const cy = height / 2 - 8;
  const hasOuterRing = ringNodes.some((g) => endDevicesOf(g).length);
  const innerRing = ellipsePoints(
    (width / 2 - 70) * (hasOuterRing ? 0.66 : 0.95),
    (height / 2 - 50) * (hasOuterRing ? 0.62 : 0.92),
  );
  const outerRing = ellipsePoints(width / 2 - 62, height / 2 - 40);
  const positions = {
    '0x0000': [cx, cy],
  };
  let f = 0;
  for (const g of ringNodes) {
    const c = f + weight(g) / 2;
    if (g !== '0x0000') {
      const q = innerRing(c / totalWeight);
      positions[g] = [cx + q[0], cy + q[1]];
    }
    const children = endDevicesOf(g);
    children.forEach((e, i) => {
      const q = outerRing((c + (i - (children.length - 1) / 2) * 0.68) / totalWeight);
      positions[e] = [cx + q[0], cy + q[1]];
    });
    f += weight(g);
  }
  const related = selected
    ? new Set([
        selected,
        ...pathToCoordinator(network, selected),
        ...(adj[selected] || []).filter((l) => l.q).map((l) => l.to),
        ...(kids[selected] || []),
      ])
    : null;
  const onPath = new Set();
  if (selected) {
    const p = pathToCoordinator(network, selected);
    for (let i = 0; i < p.length - 1; i++) {
      onPath.add(p[i]);
    }
  }
  const line = (a, b, c, x = '') =>
    positions[a] && positions[b]
      ? `<line x1="${positions[a][0].toFixed(1)}" y1="${positions[a][1].toFixed(1)}" x2="${positions[b][0].toFixed(1)}" y2="${positions[b][1].toFixed(1)}" class="${c}" ${x}/>`
      : '';
  let linesHtml = '';
  let labelsHtml = '';
  if (app.mapShowAll && !selected) {
    for (const e of Object.values(app.map.edges)) {
      if (edgeQuality(e) && next[e.a] !== e.b && next[e.b] !== e.a) {
        linesHtml += line(e.a, e.b, 'm ' + qualityClass(edgeQuality(e)));
      }
    }
  }
  for (const id in next) {
    linesHtml += line(
      id,
      next[id],
      `t ${qualityClass(qual[id])}${selected ? (onPath.has(id) ? ' hi' : ' dim') : ''}`,
    );
  }
  if (selected) {
    for (const l of adj[selected] || []) {
      if (l.q && positions[l.to]) {
        if (next[selected] !== l.to && next[l.to] !== selected) {
          linesHtml += line(selected, l.to, 'v ' + qualityClass(l.q));
        } else if (!onPath.has(selected) || next[selected] !== l.to) {
          linesHtml += line(selected, l.to, 't hi ' + qualityClass(l.q));
        }
        const t = 0.72;
        const x = positions[selected][0] + (positions[l.to][0] - positions[selected][0]) * t;
        const y = positions[selected][1] + (positions[l.to][1] - positions[selected][1]) * t;
        labelsHtml += `<text class="q ${qualityClass(l.q)}" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${l.q}</text>`;
      }
    }
  }
  const node = (id) => {
    const p = positions[id];
    if (!p) {
      return '';
    }
    const co = id === '0x0000';
    const en = !co && isEndDevice(id, N[id]);
    const device = app.devices.get(id);
    const nm = nodeName(id);
    const off = device?.reachable === false;
    const two = !co && nm !== id;
    const y = co ? 40 : en ? 24 : 28;
    const dx = (p[0] - cx) / (width / 2);
    const side = !co && !en && Math.abs(dx) > (hasOuterRing ? 0.4 : 0.62) ? Math.sign(dx) : 0;
    const tx = side ? `x="${side * 18}" style="text-anchor:${side < 0 ? 'end' : 'start'}"` : '';
    return `<g class="n${selected === id ? ' sel' : related && !related.has(id) ? ' dim' : ''}" transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})" data-a="msel" data-v="${id}" role="button" tabindex="0" aria-label="${escapeHtml(nm)}${co ? '' : ', ' + (en ? 'dispositivo finale' : 'router') + ', segnale ' + (qual[id] || 'n.d.')}"><title>${escapeHtml(nm)} ${id}</title><circle r="26" fill="transparent"/>${co ? '<path d="M0-23L20-11.5V11.5L0 23-20 11.5V-11.5z" class="co"/>' : `<circle r="${en ? 8 : 12}" class="${en ? 'en' : 'ro'} ${qualityClass(qual[id])}"/>${off ? '<path d="M-5-5L5 5M5-5L-5 5" class="x"/>' : ''}`}<text ${tx} y="${side ? (two ? -2 : 5) : y}">${escapeHtml(truncate(nm, 14))}</text>${two ? `<text ${tx} y="${side ? 12 : y + 13}" class="s">${id}</text>` : ''}</g>`;
  };
  return `<div class="mapw"><svg id="map" viewBox="0 0 ${width} ${height}" role="group" aria-label="Mappa della rete Zigbee">${linesHtml}${Object.keys(positions).map(node).join('')}${labelsHtml}</svg></div>`;
}

/** Pulsante di un nodo con la qualità. */
const nodeChip = (id, q) =>
  `<button class="mchip" data-a="msel" data-v="${id}"><span>${escapeHtml(truncate(nodeName(id), 26))}${nodeName(id) !== id && id !== '0x0000' ? ` <span class="mono mut">${id}</span>` : ''}</span>${q != null ? `<b class="num ${qualityClass(q)}">${q}</b>` : ''}</button>`;

/** Mappa come elenco ad albero. */
function mapTree(W) {
  const row = (id, q) =>
    `<div class="mrow">${q != null ? signalBadge(q) : ''}<a href="#" data-a="msel" data-v="${id}">${escapeHtml(nodeName(id))}</a>${nodeName(id) !== id && id !== '0x0000' ? `<span class="mono mut">${id}</span>` : ''}${id !== '0x0000' && !isEndDevice(id, W.N[id]) ? '<span class="tag">router</span>' : ''}</div>`;
  const br = (id) =>
    `<li>${row(id, W.qual[id])}${W.kids[id] ? `<ul>${W.kids[id].map(br).join('')}</ul>` : ''}</li>`;
  return `<div class="mtree">${(W.kids['0x0000'] || []).map((id) => `<ul class="panel">${br(id)}</ul>`).join('')}</div>`;
}

/** Dettagli del nodo scelto. */
function mapDetails(network) {
  const id = app.mapSelected;
  if (!(id in network.N)) {
    return `<aside class="panel minfo"><h2>Dettagli</h2><p class="mut">Tocca un dispositivo per vedere da dove passa e quali nodi sente.</p></aside>`;
  }
  const device = app.devices.get(id);
  const isCoordinator = id === '0x0000';
  const path = pathToCoordinator(network, id);
  const weakest = isCoordinator ? null : Math.min(...path.slice(0, -1).map((x) => network.qual[x]));
  const neighbours = (network.adj[id] || []).filter((l) => l.q).sort((x, y) => y.q - x.q);
  return `<aside class="panel minfo"><div class="row sp" style="flex-wrap:nowrap"><h2 style="overflow-wrap:anywhere">${escapeHtml(nodeName(id))}</h2><button class="btn ic" data-a="msel" data-v="" aria-label="Chiudi dettagli">${icon('x')}</button></div>
   ${
     isCoordinator
       ? ''
       : `<p class="mut">${escapeHtml([device?.manufacturer, device?.name ? device.model : ''].filter(Boolean).join(' · '))} <span class="mono">${id}</span><br>${isEndDevice(id, network.N[id]) ? 'Dispositivo finale' : 'Router, fa da ripetitore'}${device?.reachable === false ? ' · <span class="bad">non raggiungibile</span>' : ''}</p>
   ${path.length > 1 ? `<div><h3>Percorso ${isEndDevice(id, network.N[id]) ? '' : 'stimato '}verso il coordinatore</h3><ol class="mpath">${path.map((x, i) => `<li>${i ? `<span class="sm ${qualityClass(network.qual[path[i - 1]])} num">↓ ${network.qual[path[i - 1]]}</span>` : ''}<span>${escapeHtml(nodeName(x))}</span></li>`).join('')}</ol>${weakest < 50 ? '<p class="sm bad">C’è un tratto debole: un ripetitore a metà strada aiuterebbe.</p>' : ''}</div>` : '<p class="warn">Nessun nodo lo ha elencato durante la scansione.</p>'}`
   }
   ${neighbours.length ? `<div><h3>Nodi che sente (${neighbours.length})</h3><div class="mlist">${neighbours.map((l) => nodeChip(l.to, l.q)).join('')}</div></div>` : ''}${isCoordinator ? '' : `<a class="btn" href="#/d/${id}">Apri dispositivo</a>`}</aside>`;
}
