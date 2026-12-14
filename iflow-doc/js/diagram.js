/*
 * Diagramas SVG:
 *  - flowDiagram: reproduce el iFlow con las coordenadas guardadas en el .iflw
 *  - landscapeDiagram: mapa de sistemas de un paquete (emisores → iFlows → receptores)
 */
(function (IFD) {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const COLORS = {
    contentModifier: '#2f6fde', script: '#8a3ffc', mapping: '#0f7b6c', router: '#d2691e', multicast: '#d2691e',
    join: '#d2691e', gather: '#d2691e', requestReply: '#c0392b', send: '#c0392b', processCall: '#5b6b7a',
    idempotent: '#5b6b7a', dataStore: '#a0522d', splitter: '#b8860b', xmlModifier: '#2f6fde', filter: '#2f6fde',
    converter: '#2f6fde', default: '#5b6b7a'
  };

  function wrap(text, maxChars, maxLines) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 1) + '…'; }
    return lines;
  }

  function textBlock(lines, cx, cy, size, color, weight) {
    const lh = size + 2;
    const y0 = cy - ((lines.length - 1) * lh) / 2;
    return lines.map((l, i) => `<text x="${cx}" y="${y0 + i * lh}" font-size="${size}" fill="${color || '#1d2433'}" text-anchor="middle" dominant-baseline="middle"${weight ? ` font-weight="${weight}"` : ''}>${esc(l)}</text>`).join('');
  }

  function flowDiagram(art) {
    const { shapes, edges } = art.diagram;
    if (!Object.keys(shapes).length) return '';
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const grow = (x, y) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
    Object.values(shapes).forEach(s => { grow(s.x, s.y); grow(s.x + s.w, s.y + s.h); });
    edges.forEach(e => e.points.forEach(p => grow(p[0], p[1])));
    const pad = 24;
    const vb = [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2];

    const participants = Object.fromEntries(art.participants.map(p => [p.id, p]));
    const subIds = {};
    art.processes.forEach(p => p.subProcesses.forEach(s => (subIds[s.id] = s)));
    const flowsById = {};
    const collectFlows = p => { p.flows.forEach(f => (flowsById[f.id] = f)); p.subProcesses.forEach(collectFlows); };
    art.processes.forEach(collectFlows);
    const adaptersById = Object.fromEntries(art.adapters.map(a => [a.id, a]));

    const back = [];
    const front = [];
    // contenedores primero
    for (const [id, s] of Object.entries(shapes)) {
      const p = participants[id];
      if (p && p.type === 'IntegrationProcess') {
        const proc = art.processes.find(x => x.id === p.processRef);
        back.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="6" fill="#f7f9fc" stroke="#9aa7b8"/>` +
          `<text x="${s.x + 10}" y="${s.y + 16}" font-size="12" font-weight="600" fill="#45526a">${esc((proc && proc.name) || p.name)}</text>`);
      } else if (subIds[id]) {
        back.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="8" fill="#fff6f4" stroke="#d07a6a" stroke-dasharray="5 3"/>` +
          `<text x="${s.x + 10}" y="${s.y + 16}" font-size="11" font-weight="600" fill="#a24b3b">${esc(subIds[id].name)}</text>`);
      } else if (p) {
        front.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="4" fill="#eef1f6" stroke="#5b6b7a"/>` +
          textBlock(wrap(p.name, 14, 3), s.x + s.w / 2, s.y + s.h / 2, 12, '#1d2433', 600) +
          `<text x="${s.x + s.w / 2}" y="${s.y + s.h - 8}" font-size="9" fill="#5b6b7a" text-anchor="middle">${p.type === 'EndpointSender' ? 'Emisor' : 'Receptor'}</text>`);
      }
    }
    // aristas
    const edgeSvg = edges.map(e => {
      if (e.points.length < 2) return '';
      const pts = e.points.map(p => p.join(',')).join(' ');
      const mf = adaptersById[e.element];
      const sf = flowsById[e.element];
      let label = '';
      const mid = e.points[Math.floor((e.points.length - 1) / 2)];
      const mid2 = e.points[Math.floor((e.points.length - 1) / 2) + 1] || mid;
      const lx = (mid[0] + mid2[0]) / 2, ly = (mid[1] + mid2[1]) / 2;
      if (mf) label = `<rect x="${lx - 28}" y="${ly - 9}" width="56" height="16" rx="8" fill="#fff" stroke="#c0392b"/><text x="${lx}" y="${ly}" font-size="9" fill="#c0392b" text-anchor="middle" dominant-baseline="middle" font-weight="600">${esc(mf.type)}</text>`;
      else if (sf && sf.name) label = `<text x="${lx + 4}" y="${ly - 5}" font-size="9" fill="#7a4b12">${esc(sf.name)}</text>`;
      return `<polyline points="${pts}" fill="none" stroke="${mf ? '#c0392b' : '#6b778c'}" stroke-width="1.3"${mf ? ' stroke-dasharray="5 3"' : ''} marker-end="url(#arr)"/>` + label;
    }).join('');

    // pasos
    for (const [id, s] of Object.entries(shapes)) {
      const st = art.allSteps[id];
      if (!st) continue;
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      if (['start', 'end', 'timer', 'errorEnd', 'escalationEnd'].includes(st.kind)) {
        const r = Math.min(s.w, s.h) / 2;
        const stroke = st.kind === 'start' || st.kind === 'timer' ? '#2e8b57' : '#c0392b';
        front.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${stroke}" stroke-width="${st.kind === 'start' || st.kind === 'timer' ? 1.5 : 3}"/>` +
          `<text x="${cx}" y="${s.y + s.h + 11}" font-size="10" fill="#45526a" text-anchor="middle">${esc(st.name)}</text>`);
      } else if (['router', 'multicast', 'join', 'gather'].includes(st.tag === 'exclusiveGateway' || st.tag === 'parallelGateway' ? st.kind : '')) {
        const color = COLORS[st.kind];
        front.push(`<polygon points="${cx},${s.y} ${s.x + s.w},${cy} ${cx},${s.y + s.h} ${s.x},${cy}" fill="#fff8ef" stroke="${color}" stroke-width="1.5"/>` +
          `<text x="${cx}" y="${cy}" font-size="14" fill="${color}" text-anchor="middle" dominant-baseline="middle">${st.kind === 'router' ? '×' : '+'}</text>` +
          textBlock(wrap(st.name, 18, 2), cx, s.y + s.h + 12, 9, '#45526a'));
      } else {
        const color = COLORS[st.kind] || COLORS.default;
        front.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="6" fill="#fff" stroke="${color}" stroke-width="1.5"/>` +
          `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="4" rx="2" fill="${color}"/>` +
          `<text x="${cx}" y="${s.y + 13}" font-size="9" fill="${color}" text-anchor="middle" font-weight="600">${esc((st.desc && st.desc.label) || st.kind)}</text>` +
          textBlock(wrap(st.name, 14, 3), cx, cy + 7, 11) +
          (st.index ? `<circle cx="${s.x + s.w - 2}" cy="${s.y + 2}" r="8" fill="${color}"/><text x="${s.x + s.w - 2}" y="${s.y + 2}" font-size="8" fill="#fff" text-anchor="middle" dominant-baseline="middle">${st.index}</text>` : ''));
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="100%" style="max-width:${Math.round(vb[2])}px" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="Diagrama del iFlow">` +
      `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#6b778c"/></marker></defs>` +
      back.join('') + edgeSvg + front.join('') + '</svg>';
  }

  /** Mapa de sistemas de un paquete: emisores → iFlows → receptores. */
  function landscapeDiagram(flows) {
    const senders = [], receivers = [];
    const links = [];
    flows.forEach((f, i) => {
      f.analysis.senders.forEach(a => { if (!senders.includes(a.system)) senders.push(a.system); links.push([a.system, i, a.type, 's']); });
      f.analysis.receivers.forEach(a => { if (!receivers.includes(a.system)) receivers.push(a.system); links.push([a.system, i, a.type, 'r']); });
    });
    const rowH = 64, boxH = 44;
    const rows = Math.max(senders.length, receivers.length, flows.length, 1);
    const H = rows * rowH + 40;
    const W = 980;
    const colX = { s: 20, f: 360, r: 760 };
    const widths = { s: 200, f: 260, r: 200 };
    const yOf = (n, i) => 30 + (H - 40 - n * rowH) / 2 + i * rowH;
    const box = (x, y, w, label, fill, stroke, sub) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}"/>` +
      textBlock(wrap(label, Math.floor(w / 7), 2), x + w / 2, y + boxH / 2 - (sub ? 5 : 0), 11, '#1d2433', 600) +
      (sub ? `<text x="${x + w / 2}" y="${y + boxH - 8}" font-size="9" fill="#5b6b7a" text-anchor="middle">${esc(sub)}</text>` : '');

    let svg = '';
    const pos = { s: {}, r: {}, f: {} };
    senders.forEach((s, i) => { pos.s[s] = yOf(senders.length, i); });
    receivers.forEach((s, i) => { pos.r[s] = yOf(receivers.length, i); });
    flows.forEach((f, i) => { pos.f[i] = yOf(flows.length, i); });
    for (const [sys, fi, type, dir] of links) {
      const y1 = (dir === 's' ? pos.s[sys] : pos.f[fi]) + boxH / 2;
      const y2 = (dir === 's' ? pos.f[fi] : pos.r[sys]) + boxH / 2;
      const x1 = dir === 's' ? colX.s + widths.s : colX.f + widths.f;
      const x2 = dir === 's' ? colX.f : colX.r;
      const mx = (x1 + x2) / 2;
      svg += `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="#6b778c" stroke-width="1.3" marker-end="url(#arr2)"/>` +
        `<text x="${mx}" y="${(y1 + y2) / 2 - 4}" font-size="9" fill="#c0392b" text-anchor="middle" font-weight="600">${esc(type)}</text>`;
    }
    senders.forEach(s => { svg += box(colX.s, pos.s[s], widths.s, s || '(sin nombre)', '#eef1f6', '#5b6b7a', 'Emisor'); });
    receivers.forEach(s => { svg += box(colX.r, pos.r[s], widths.r, s || '(sin nombre)', '#eef1f6', '#5b6b7a', 'Receptor'); });
    flows.forEach((f, i) => { svg += box(colX.f, pos.f[i], widths.f, f.name, '#f3f0ff', '#8a3ffc', 'iFlow v' + f.version); });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="Mapa de sistemas del paquete">` +
      `<defs><marker id="arr2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#6b778c"/></marker></defs>` + svg + '</svg>';
  }

  IFD.diagram = { flowDiagram, landscapeDiagram, esc };
})(window.IFD = window.IFD || {});
