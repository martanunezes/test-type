/*
 * Interfaz de iFlow Doc.
 * Estado en memoria; solo las notas manuales se guardan en el navegador (localStorage).
 */
(function (IFD) {
  'use strict';
  const { esc } = IFD.diagram;
  const STORE = 'iflowdoc.notes.v1';

  const state = {
    flows: [], collections: [], valueMappings: [], pkg: null, errors: [],
    selected: null, tab: 'form',
    template: null, // { name, bytes } plantilla PowerPoint del usuario
    opts: { maskHosts: false, code: true, allRules: false, technical: true, unusedDetail: false, classification: 'Uso interno' },
    ann: loadNotes()
  };

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  // ---------------- notas ----------------
  function loadNotes() {
    try { const n = JSON.parse(localStorage.getItem(STORE)); if (n && n.flows) return n; } catch (e) { /* vacío */ }
    return { package: {}, flows: {} };
  }
  let saveTimer;
  function saveNotes() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(state.ann)); } catch (e) { /* cuota */ } }, 300);
  }
  function flowAnn(id) { return (state.ann.flows[id] = state.ann.flows[id] || { stepNotes: {}, mappingNotes: {}, scriptNotes: {} }); }

  // ---------------- plantilla PowerPoint (IndexedDB, solo en este navegador) ----------------
  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('iflowdoc', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbSet(key, val) {
    try {
      const db = await idb();
      await new Promise((res, rej) => { const t = db.transaction('files', 'readwrite'); val === undefined ? t.objectStore('files').delete(key) : t.objectStore('files').put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
    } catch (e) { /* almacenamiento no disponible (p. ej. modo privado): la plantilla vale para esta sesión */ }
  }
  async function idbGet(key) {
    try {
      const db = await idb();
      return await new Promise((res, rej) => { const r = db.transaction('files').objectStore('files').get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    } catch (e) { return null; }
  }

  function toast(msg, isErr) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.className = 'toast'; }, isErr ? 6000 : 3000);
  }

  // ---------------- carga de ficheros ----------------
  async function handleFiles(list) {
    const files = Array.from(list).filter(f => /\.zip$/i.test(f.name));
    if (!files.length) return toast('Sólo se admiten ficheros .zip exportados de Integration Suite', true);
    $('#drop').classList.add('busy');
    let added = 0;
    for (const f of files) {
      try {
        const res = await IFD.parser.parseZipFile(new Uint8Array(await f.arrayBuffer()), f.name);
        if (res.pkg) state.pkg = res.pkg;
        for (const a of res.artifacts) {
          if (a.kind === 'iflow') {
            const i = state.flows.findIndex(x => x.id === a.id);
            if (i >= 0) state.flows[i] = a; else state.flows.push(a);
            added++;
          } else if (a.kind === 'scriptCollection') {
            state.collections = state.collections.filter(x => x.id !== a.id).concat(a);
          } else if (a.kind === 'valueMapping') {
            state.valueMappings = state.valueMappings.filter(x => x.id !== a.id).concat(a);
          } else if (a.kind === 'error') {
            state.errors.push(a.name + ': ' + a.error);
          }
        }
      } catch (err) {
        console.error(err);
        toast(f.name + ': ' + err.message, true);
      }
    }
    // (re)analizar todo: una Script Collection cargada después también resuelve scripts de iFlows previos
    for (const a of state.flows) {
      try { IFD.analysis.analyzeIflow(a, state.collections); } catch (err) { console.error(err); toast(a.name + ': ' + err.message, true); }
    }
    $('#drop').classList.remove('busy');
    if (added) toast(added + ' iFlow(s) cargado(s). Nada ha salido de este equipo.');
    if (!state.selected || (state.selected !== 'pkg' && !state.flows.some(f => f.id === state.selected))) {
      state.selected = state.flows.length > 1 ? 'pkg' : (state.flows[0] || {}).id || null;
    }
    render();
  }

  // ---------------- documento ----------------
  function docOpts() {
    // valores de usuarios técnicos: se enmascaran junto con los hosts
    const sensitive = state.flows.flatMap(f => f.params).filter(p => /(^|_)(user(name)?|usuario|login)$/i.test(p.key) && p.value).map(p => p.value);
    return { ...state.opts, valueMappings: state.valueMappings, sensitive };
  }
  function currentBlocks() {
    if (state.selected === 'pkg') return IFD.docgen.packageBlocks(state.flows, state.pkg, state.ann, docOpts());
    const f = state.flows.find(x => x.id === state.selected);
    return f ? IFD.docgen.flowBlocks(f, flowAnn(f.id), docOpts(), 1) : [];
  }
  function currentTitle() {
    if (state.selected === 'pkg') return 'Paquete ' + (state.ann.package.name || (state.pkg && state.pkg.name) || 'de integración');
    const f = state.flows.find(x => x.id === state.selected);
    return f ? f.name : 'Documentación';
  }
  function fileBase() {
    return currentTitle().replace(/[^\wáéíóúñÁÉÍÓÚÑ-]+/g, '_').replace(/_+/g, '_').slice(0, 80) + '_v' + new Date().toISOString().slice(0, 10);
  }

  function download(name, content, type) {
    const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function svgToPng(svg) {
    return new Promise(resolve => {
      const vb = (svg.match(/viewBox="([^"]+)"/) || [])[1];
      const [, , w, h] = vb ? vb.split(/\s+/).map(Number) : [0, 0, 800, 400];
      const scale = 2;
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = Math.round(w * scale); c.height = Math.round(h * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        try { resolve({ data: c.toDataURL('image/png'), w, h }); } catch (e) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/width="100%"[^>]*?style="[^"]*"/, `width="${w}" height="${h}"`));
    });
  }

  /** Word: .docx real con los diagramas incrustados como PNG. */
  async function exportWord(blocks, title) {
    const pngs = new Map();
    for (const b of blocks.filter(x => x.t === 'svg')) {
      if (pngs.has(b.svg)) continue;
      const p = await svgToPng(b.svg);
      if (p) pngs.set(b.svg, { bytes: Uint8Array.from(atob(p.data.split(',')[1]), c => c.charCodeAt(0)), w: p.w, h: p.h });
    }
    const blob = IFD.docx.build(blocks, title, docOpts(), pngs);
    download(fileBase() + '.docx', blob, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  async function doExport(kind) {
    const blocks = currentBlocks();
    if (!blocks.length) return;
    const title = 'Documentación · ' + currentTitle();
    if (kind === 'html') download(fileBase() + '.html', IFD.docgen.toHtml(blocks, title, docOpts()), 'text/html;charset=utf-8');
    if (kind === 'md') download(fileBase() + '.md', IFD.docgen.toMarkdown(blocks, title, docOpts()), 'text/markdown;charset=utf-8');
    if (kind === 'word') await exportWord(blocks, title);
    if (kind === 'pptx') {
      const flows = state.selected === 'pkg' ? state.flows : state.flows.filter(f => f.id === state.selected);
      try {
        const blob = await IFD.pptx.build({ flows, ann: state.ann, pkgName: state.ann.package.name || (state.pkg && state.pkg.name) || '', opts: docOpts(), template: state.template && state.template.bytes });
        download(fileBase() + '_ficha.pptx', blob, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
        if (!state.template) toast('Ficha generada con el estilo neutro. Carga tu plantilla .pptx para aplicar el formato corporativo.');
      } catch (err) { console.error(err); toast('No se pudo generar el PowerPoint: ' + err.message, true); }
    }
    if (kind === 'print') {
      state.tab = 'preview';
      renderMain();
      const fr = $('#preview');
      const go = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { toast('No se pudo abrir la impresión: exporta a HTML y usa Imprimir del navegador', true); } };
      if (fr.contentDocument && fr.contentDocument.readyState === 'complete' && fr.contentDocument.body && fr.contentDocument.body.childElementCount) go();
      else fr.addEventListener('load', go, { once: true });
    }
    if (state.opts.maskHosts === false && kind !== 'print') {
      const hasHosts = blocks.some(b => /https?:\/\/(?!www\.w3\.org)/.test(JSON.stringify(b.t === 'svg' ? '' : b)));
      if (hasHosts) toast('Exportado. Contiene URLs internas: activa «Enmascarar hosts» si lo vas a compartir fuera del equipo.');
    }
  }

  // ---------------- render ----------------
  function sevDots(findings) {
    const c = findings.reduce((m, f) => ((m[f.severity] = (m[f.severity] || 0) + 1), m), {});
    return '<span class="dots">' + ['alta', 'media', 'baja'].filter(k => c[k]).map(k => `<span class="dot ${k}" title="${c[k]} hallazgo(s) de severidad ${k}">${c[k]}</span>`).join('') + '</span>';
  }

  function renderNav() {
    const nav = $('#nav');
    if (!state.flows.length) { nav.innerHTML = ''; return; }
    let h = '';
    const pName = state.ann.package.name || (state.pkg && state.pkg.name) || 'Paquete (todos los iFlows)';
    h += '<div class="group">Paquete</div>';
    h += `<div class="item${state.selected === 'pkg' ? ' sel' : ''}" data-sel="pkg"><span class="pkgicon">P</span><div class="nm"><div>${esc(pName)}</div><div>${state.flows.length} iFlow(s) · documento conjunto</div></div></div>`;
    h += '<div class="group">iFlows</div>';
    for (const f of state.flows) {
      h += `<div class="item${state.selected === f.id ? ' sel' : ''}" data-sel="${esc(f.id)}"><span class="flowicon">iF</span>` +
        `<div class="nm"><div title="${esc(f.name)}">${esc(f.name)}</div><div>v${esc(f.version)}${sevDots(f.analysis.findings)}</div></div>` +
        `<button class="x" data-remove="${esc(f.id)}" title="Quitar de la sesión">×</button></div>`;
    }
    if (state.collections.length || state.valueMappings.length) {
      h += '<div class="group">Otros artefactos</div>';
      state.collections.forEach(c => { h += `<div class="other">Script Collection · ${esc(c.name)}</div>`; });
      state.valueMappings.forEach(v => { h += `<div class="other">Value Mapping · ${esc(v.name)} (${v.groups.length} valores)</div>`; });
    }
    if (state.errors.length) h += `<div class="other" style="color:var(--alta)">${state.errors.length} artefacto(s) no se pudieron leer</div>`;
    nav.innerHTML = h;
  }

  function emptyView() {
    return `<div class="empty">
      <h1>Documenta un iFlow en minutos</h1>
      <p class="lead">Carga el export de un iFlow o de un paquete completo. La herramienta extrae los pasos, los mapeos, los scripts y la configuración, y tú completas el contexto de negocio.</p>
      <div class="howto"><strong>Cómo exportar desde Integration Suite</strong><ol>
        <li><b>Un iFlow:</b> Design → paquete → iFlow → <i>Actions → Download</i>.</li>
        <li><b>Un paquete completo:</b> Design → paquete → <i>Export</i>. Incluye también Script Collections y Value Mappings, que se documentan con los iFlows.</li>
        <li>Arrastra uno o varios .zip al recuadro de la izquierda.</li></ol></div>
      <div class="cards">
        <div class="card"><h3>Automático</h3><ul><li>Pasos en orden, con rutas y condiciones</li><li>Mapeos traducidos a reglas legibles</li><li>Qué hace cada Groovy</li><li>Diagrama del flujo</li><li>Parámetros y dependencias</li></ul></div>
        <div class="card"><h3>Lo completas tú</h3><ul><li>Qué hace y por qué existe</li><li>Notas funcionales por paso, mapeo o script</li><li>Errores y reprocesos</li><li>Soporte e historial</li></ul></div>
        <div class="card"><h3>Seguridad</h3><ul><li>Todo se procesa en tu navegador: sin servidor, sin IA externa y sin conexión a Internet</li><li>Las contraseñas nunca aparecen en el documento</li><li>Opción de enmascarar hosts y URLs</li><li>Avisa de credenciales en texto plano</li></ul></div>
      </div></div>`;
  }

  function toolbar() {
    const o = state.opts;
    const chk = (k, label, title) => `<label class="chk" title="${esc(title)}"><input type="checkbox" data-opt="${k}"${o[k] ? ' checked' : ''}>${label}</label>`;
    return `<div class="toolbar">
      <span class="lbl">Exportar:</span>
      <button data-export="word" title="Documento de Word con diagramas">Word</button>
      <button data-export="html" class="ghost" title="Página HTML autocontenida">HTML</button>
      <button data-export="print" class="ghost" title="Imprimir o guardar como PDF">PDF</button>
      <button data-export="md" class="ghost" title="Markdown para Git, Confluence o wikis">Markdown</button>
      <button data-export="pptx" class="ghost" title="Ficha de interfaz en PowerPoint (formato resumen)">PowerPoint</button>
      <label class="tpl" title="Plantilla corporativa .pptx/.potx para las fichas. Se guarda solo en este navegador.">${state.template ? 'Plantilla: <b>' + esc(state.template.name) + '</b> <button class="x" data-tplclear title="Quitar plantilla">×</button>' : '<span class="link">Cargar plantilla PPT</span>'}<input type="file" accept=".pptx,.potx" data-tpl hidden></label>
      <span class="sep"></span>
      ${chk('maskHosts', 'Enmascarar hosts', 'Sustituye hosts, IPs y correos por marcadores. Recomendado si el documento sale del equipo.')}
      ${chk('code', 'Código fuente', 'Incluye el código de Groovy y XSLT')}
      ${chk('allRules', 'Todas las reglas', 'Incluye también las asignaciones directas 1:1 de los mapeos')}
      ${chk('technical', 'Detalle técnico', 'Incluye la configuración completa de adaptadores y pasos')}
      ${chk('unusedDetail', 'Recursos no usados', 'Detalla también los mapeos que no se usan en el flujo')}
      <select data-opt="classification" title="Clasificación del documento">
        ${['Uso interno', 'Confidencial', 'Restringido', 'Público'].map(c => `<option${o.classification === c ? ' selected' : ''}>${c}</option>`).join('')}
      </select>
    </div>`;
  }

  function tabs(findCount) {
    const t = (id, label, extra) => `<button data-tab="${id}" class="${state.tab === id ? 'on' : ''}">${label}${extra || ''}</button>`;
    return `<div class="tabs">${t('form', 'Documentar')}${t('preview', 'Vista previa')}${t('findings', 'Revisión', `<span class="count">${findCount}</span>`)}</div>`;
  }

  function field(key, label, value, opts) {
    const o = opts || {};
    const attrs = `data-ann="${esc(key)}"${o.scope ? ` data-scope="${o.scope}"` : ''} placeholder="${esc(o.ph || '')}"`;
    let ctrl;
    if (o.options) ctrl = `<select ${attrs}>` + o.options.map(([v, l]) => `<option value="${esc(v)}"${v === (value || '') ? ' selected' : ''}>${esc(l)}</option>`).join('') + '</select>';
    else if (o.input) ctrl = `<input ${attrs} value="${esc(value || '')}"${o.list ? ` list="${o.list}"` : ''}>`;
    else ctrl = `<textarea ${attrs} rows="${o.rows || 3}">${esc(value || '')}</textarea>`;
    return `<div class="field${o.full ? ' full' : ''}"><label>${esc(label)}${o.req ? '<span class="req">' + (o.req === true ? 'recomendado' : o.req) + '</span>' : ''}</label>${ctrl}` +
      (o.hint ? `<div class="fhint">${inlineMd(o.hint)}</div>` : '') + '</div>';
  }

  function inlineMd(t) { return esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); }

  function flowForm(f) {
    const ann = flowAnn(f.id);
    const auto = IFD.docgen.autoSummary(f).join(' ');
    let h = `<div class="section"><h2>Contexto funcional</h2><p class="hint">Lo que no está en el iFlow: el propósito y el contexto de negocio. Se guarda solo en este navegador.</p><div class="grid2">
      <div class="field full"><label>Qué hace<span class="req">recomendado</span></label>
        <textarea data-ann="purpose" rows="3" placeholder="Describe el flujo en lenguaje de negocio">${esc(ann.purpose || '')}</textarea>
        <div class="auto"><b>Resumen automático:</b> ${inlineMd(auto)}<br><button class="ghost use" data-useauto>Usar como punto de partida</button></div></div>
      ${field('why', 'Por qué existe (contexto de negocio)', ann.why, { full: true, req: true, ph: 'Proceso de negocio, normativa, sistema que sustituye, qué pasa si falla...' })}
      ${field('owner', 'Responsable funcional / técnico', ann.owner, { input: true, ph: 'Nombre o equipo' })}
      ${field('trigger', 'Disparador y frecuencia', ann.trigger, { input: true, ph: 'Ej.: en línea, cada factura emitida' })}
      ${field('support', 'Contactos y soporte', ann.support, { input: true, ph: 'Equipo, buzón, grupo de tickets' })}
      ${field('errorHandling', 'Errores y reprocesos', ann.errorHandling, { full: true, ph: '¿Qué hacer si falla? ¿Se puede reenviar? ¿Quién avisa al negocio?' })}
      ${field('history', 'Historial de cambios', ann.history, { full: true, ph: 'v1.0.5 · 12/2026 · descripción del cambio' })}
    </div></div>
    <div class="section"><h2>Guía de buenas prácticas</h2><p class="hint">Datos que pide la guía y que no están en el iFlow. Alimentan el checklist de la pestaña «Revisión» y la ficha PowerPoint.</p><div class="grid2">
      ${field('module', 'Módulo responsable', ann.module, { input: true, list: 'modules', req: 'guía §04', ph: 'MM, FI, PP, SD...' })}
      ${field('gxp', 'Afectación GxP', ann.gxp, { req: 'guía §02', options: [['', '— Sin indicar —'], ['No', 'No afecta'], ...Object.entries(IFD.guidelines.GXP).map(([k, v]) => [k, k + ' · ' + v])], hint: 'En caso de duda, preguntar siempre.' })}
      ${field('volume', 'Volumetría estimada (MPL/día)', ann.volume, { input: true, req: 'guía §04', ph: 'Ej.: 500, picos de 3.000 a fin de mes', hint: 'Si supera 1.000 MPL o tiene picos relevantes, avisar al SME.' })}
      ${field('errorNotify', 'Aviso de errores a', ann.errorNotify, { input: true, req: 'guía §04', ph: 'Responsables del proceso e interesados' })}
      ${field('approval', 'Aprobación de la subida (ticket JIRA)', ann.approval, { input: true, req: 'guía §05', ph: 'Ej.: INT-1234, aprobado por usuario / SME' })}
      ${field('test', 'Cómo probarlo', ann.test, { input: true, req: 'guía §07', ph: 'Ej.: relanzar un movimiento con el report Z...' })}
    </div><datalist id="modules">${IFD.guidelines.MODULES.map(m => `<option value="${m}">`).join('')}</datalist></div>`;

    h += `<div class="section"><h2>Pasos del flujo</h2><p class="hint">Descripción generada automáticamente. Añade una nota funcional donde aporte contexto (el porqué de una regla, una excepción de negocio...).</p><div class="steps">`;
    const procs = [];
    f.processes.forEach(p => { procs.push(p); p.subProcesses.forEach(s => procs.push(s)); });
    for (const p of procs) {
      const label = p.kind === 'exception' ? 'Tratamiento de errores' : p.kind === 'main' ? 'Proceso principal' : p.kind === 'local' ? 'Proceso local' : 'Subproceso';
      h += `<div class="proc">${esc(label)}: ${esc(p.name)}</div>`;
      for (const s of p.steps) {
        if (['start', 'end'].includes(s.kind) && !(s.adapters || []).length) continue;
        h += `<div class="step"><div class="n">${s.index}</div><div><span class="sname">${esc(s.name || '(sin nombre)')}</span><span class="kind">${esc(s.desc.label)}</span><div class="sum">${inlineMd(s.desc.summary)}</div></div>` +
          `<textarea data-ann="${esc(s.id)}" data-scope="stepNotes" placeholder="Nota funcional (opcional)">${esc((ann.stepNotes || {})[s.id] || '')}</textarea></div>`;
      }
    }
    h += '</div></div>';

    const res = f.analysis;
    const items = [
      ...Object.values(res.mappings).map(m => ({ scope: 'mappingNotes', key: m.file, name: m.name, kind: 'Message Mapping', sum: (m.source || '?') + ' → ' + (m.target || '?') + ' · ' + m.stats.total + ' reglas (' + m.stats.conditional + ' condicionales, ' + m.stats.valueMapping + ' value mapping)' })),
      ...Object.values(res.xslts).map(x => ({ scope: 'mappingNotes', key: x.file, name: x.name, kind: 'XSLT', sum: x.comments[0] || x.templates.length + ' plantillas' })),
      ...Object.values(res.scripts).map(g => ({ scope: 'scriptNotes', key: g.name, name: g.name, kind: 'Groovy' + (g.collection ? ' · ' + g.collection : ''), sum: g.summary.join(' ') }))
    ];
    if (items.length) {
      h += `<div class="section"><h2>Mapeos y scripts</h2><p class="hint">Explica el porqué de la lógica: la herramienta describe el qué, pero no la intención de negocio.</p><div class="steps">`;
      for (const it of items) {
        h += `<div class="step"><div class="n">${it.kind[0]}</div><div><span class="sname">${esc(it.name)}</span><span class="kind">${esc(it.kind)}</span><div class="sum">${inlineMd(it.sum)}</div></div>` +
          `<textarea data-ann="${esc(it.key)}" data-scope="${it.scope}" placeholder="Explicación funcional (opcional)">${esc((ann[it.scope] || {})[it.key] || '')}</textarea></div>`;
      }
      h += '</div></div>';
    }
    return h;
  }

  function pkgForm() {
    const a = state.ann.package;
    let h = `<div class="section"><h2>Datos del paquete</h2><p class="hint">Se usan en la portada del documento conjunto.</p><div class="grid2">
      ${field('name', 'Nombre del paquete', a.name || (state.pkg && state.pkg.name) || '', { input: true, scope: 'package' })}
      ${field('owner', 'Responsable', a.owner, { input: true, scope: 'package' })}
      ${field('description', 'Objetivo del paquete', a.description || (state.pkg && state.pkg.description) || '', { full: true, req: true, scope: 'package', ph: 'Qué proceso de negocio cubre el conjunto de iFlows' })}
      ${field('notes', 'Notas generales', a.notes, { full: true, scope: 'package' })}
    </div></div>`;
    h += `<div class="section"><h2>iFlows incluidos</h2><p class="hint">Pulsa uno para documentarlo. El documento del paquete incluye todos, en este orden.</p><table class="list"><thead><tr><th>iFlow</th><th>Versión</th><th>Origen → destino</th><th>Contexto</th><th>Hallazgos</th></tr></thead><tbody>`;
    for (const f of state.flows) {
      const fa = flowAnn(f.id);
      const done = ['purpose', 'why'].filter(k => fa[k] && fa[k].trim()).length;
      h += `<tr class="click" data-sel="${esc(f.id)}"><td><b>${esc(f.name)}</b></td><td>${esc(f.version)}</td>` +
        `<td>${esc(f.analysis.senders.map(x => x.system).join(', ') || '—')} → ${esc(f.analysis.receivers.map(x => x.system).join(', ') || '—')}</td>` +
        `<td>${done === 2 ? '✔ completo' : done ? 'parcial' : '<span style="color:var(--media)">pendiente</span>'}</td><td>${sevDots(f.analysis.findings) || '—'}</td></tr>`;
    }
    h += '</tbody></table></div>';
    return h;
  }

  function checklistView(flows) {
    const G = IFD.guidelines;
    const pill = st => `<span class="pill st-${st}">${G.ICON[st]} ${G.LABEL[st]}</span>`;
    let h = '<div class="section"><h2>Guía de buenas prácticas</h2><p class="hint">Criterios obligatorios de diseño y principios generales. Si un criterio no debe aplicar, consultar con el SME.</p>';
    if (flows.length > 1 || state.selected === 'pkg') {
      const pName = state.ann.package.name || (state.pkg && state.pkg.name) || '';
      const pc = G.packageCheck(pName);
      h += `<p>${pill(pc.estado)} <b>${esc(pc.criterio)}</b> · ${inlineMd(pc.detalle)}</p>`;
    }
    for (const f of flows) {
      const checks = G.flowChecks(f, flowAnn(f.id));
      if (flows.length > 1) h += `<h3 class="ckflow">${esc(f.name)}</h3>`;
      h += '<table class="list ck"><tbody>' + checks.map(c => `<tr><td class="ckc">${esc(c.criterio)}</td><td>${pill(c.estado)}</td><td>${inlineMd(c.detalle)}</td><td class="ref">§${esc(c.ref)}</td></tr>`).join('') + '</tbody></table>';
    }
    return h + '</div>';
  }

  function findingsView(list) {
    if (!list.length) return '<div class="section">No se han detectado incidencias automáticas.</div>';
    return '<div class="section"><h2>Hallazgos técnicos</h2><p class="hint">Revisión automática de seguridad, robustez y limpieza. Aparece también en el documento.</p>' + list.map(f =>
      `<div class="finding sev-${f.severity}"><span class="badge">${esc(f.severity.toUpperCase())}</span><span class="cat">${esc(f.category)}</span> ${inlineMd(f.text)}` +
      `${f.where || f.flow ? ` <span class="where">(${esc([f.flow, f.where].filter(Boolean).join(' · '))})</span>` : ''}</div>`).join('') + '</div>';
  }

  function renderMain() {
    const main = $('#main');
    if (!state.flows.length) { main.innerHTML = emptyView(); return; }
    const isPkg = state.selected === 'pkg';
    const f = state.flows.find(x => x.id === state.selected);
    const findings = isPkg ? state.flows.flatMap(x => x.analysis.findings.map(y => ({ ...y, flow: x.name }))) : f.analysis.findings;
    const head = isPkg
      ? `<div class="head"><div><h1>${esc(state.ann.package.name || (state.pkg && state.pkg.name) || 'Paquete de integración')}</h1><div class="meta">Documento conjunto de ${state.flows.length} iFlow(s)</div></div></div>`
      : `<div class="head"><div><h1>${esc(f.name)}</h1><div class="meta"><code>${esc(f.id)}</code> · versión ${esc(f.version)}${f.modified ? ' · modificado ' + esc(f.modified.toLocaleDateString('es-ES')) : ''}</div></div></div>`;
    let body = '';
    if (state.tab === 'form') body = isPkg ? pkgForm() : flowForm(f);
    else if (state.tab === 'findings') body = checklistView(isPkg ? state.flows : [f]) + findingsView(findings);
    else body = '<iframe id="preview" class="preview" sandbox="allow-same-origin allow-modals" title="Vista previa del documento"></iframe>';
    main.innerHTML = head + toolbar() + tabs(findings.length) + body;
    if (state.tab === 'preview') refreshPreview();
  }

  function refreshPreview() {
    const fr = $('#preview');
    if (!fr) return;
    const top = fr.contentWindow && fr.contentDocument && fr.contentDocument.scrollingElement ? fr.contentDocument.scrollingElement.scrollTop : 0;
    fr.srcdoc = IFD.docgen.toHtml(currentBlocks(), 'Vista previa', docOpts());
    fr.addEventListener('load', () => { if (fr.contentDocument && fr.contentDocument.scrollingElement) fr.contentDocument.scrollingElement.scrollTop = top; }, { once: true });
  }

  function render() { renderNav(); renderMain(); }

  // ---------------- eventos ----------------
  function bind() {
    const drop = $('#drop');
    $('#inpFiles').addEventListener('change', e => { handleFiles(e.target.files); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) drop.classList.remove('over'); }));
    document.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); });

    $('#nav').addEventListener('click', e => {
      const rm = e.target.closest('[data-remove]');
      if (rm) {
        state.flows = state.flows.filter(f => f.id !== rm.dataset.remove);
        if (state.selected === rm.dataset.remove) state.selected = state.flows.length > 1 ? 'pkg' : (state.flows[0] || {}).id || null;
        return render();
      }
      const it = e.target.closest('[data-sel]');
      if (it) { state.selected = it.dataset.sel; render(); $('#main').scrollTop = 0; }
    });

    const main = $('#main');
    main.addEventListener('click', e => {
      const t = e.target.closest('[data-tab],[data-export],[data-sel],[data-useauto],[data-tplclear]');
      if (!t) return;
      if (t.hasAttribute('data-tplclear')) { e.preventDefault(); state.template = null; idbSet('pptTemplate', undefined); renderMain(); return; }
      if (t.dataset.tab) { state.tab = t.dataset.tab; renderMain(); }
      else if (t.dataset.export) doExport(t.dataset.export);
      else if (t.dataset.sel) { state.selected = t.dataset.sel; render(); main.scrollTop = 0; }
      else if (t.hasAttribute('data-useauto')) {
        const f = state.flows.find(x => x.id === state.selected);
        const ta = main.querySelector('[data-ann="purpose"]');
        const txt = IFD.docgen.autoSummary(f).join(' ').replace(/\*\*|`/g, '');
        ta.value = ta.value.trim() ? ta.value + '\n' + txt : txt;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    main.addEventListener('input', e => {
      const el = e.target;
      if (el.dataset.ann !== undefined) {
        if (el.dataset.scope === 'package') state.ann.package[el.dataset.ann] = el.value;
        else {
          const ann = flowAnn(state.selected);
          if (el.dataset.scope) (ann[el.dataset.scope] = ann[el.dataset.scope] || {})[el.dataset.ann] = el.value;
          else ann[el.dataset.ann] = el.value;
        }
        saveNotes();
        if (el.dataset.scope === 'package' && el.dataset.ann === 'name') renderNav();
      }
    });
    main.addEventListener('change', async e => {
      const el = e.target;
      if (el.hasAttribute('data-tpl') && el.files[0]) {
        const file = el.files[0];
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!IFD.zip.isZip(bytes)) return toast('La plantilla debe ser un .pptx o .potx', true);
        state.template = { name: file.name, bytes };
        await idbSet('pptTemplate', state.template);
        renderMain();
        return toast('Plantilla cargada. Se queda en este navegador; no se sube a ningún sitio.');
      }
      if (el.dataset.opt) {
        state.opts[el.dataset.opt] = el.type === 'checkbox' ? el.checked : el.value;
        if (state.tab === 'preview') refreshPreview();
      }
    });

    $('#btnSaveNotes').addEventListener('click', () => {
      download('iflowdoc_notas_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(state.ann, null, 2), 'application/json');
      toast('Notas guardadas. El fichero solo contiene tus textos, no el contenido de los iFlows.');
    });
    $('#inpNotes').addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const n = JSON.parse(await file.text());
        if (!n || typeof n.flows !== 'object') throw new Error('Formato no reconocido');
        state.ann.package = { ...state.ann.package, ...(n.package || {}) };
        Object.entries(n.flows).forEach(([k, v]) => { state.ann.flows[k] = { ...flowAnn(k), ...v }; });
        saveNotes();
        render();
        toast('Notas cargadas');
      } catch (err) { toast('No se pudieron cargar las notas: ' + err.message, true); }
    });
    $('#btnClear').addEventListener('click', () => {
      if (!confirm('¿Quitar los iFlows cargados y borrar todas las notas guardadas en este navegador? Descarga antes las notas si las quieres conservar.')) return;
      localStorage.removeItem(STORE);
      idbSet('pptTemplate', undefined);
      Object.assign(state, { flows: [], collections: [], valueMappings: [], pkg: null, errors: [], selected: null, tab: 'form', template: null, ann: { package: {}, flows: {} } });
      render();
      toast('Todo borrado');
    });
  }

  if (!('DecompressionStream' in window)) {
    document.addEventListener('DOMContentLoaded', () => toast('Este navegador es demasiado antiguo. Usa Chrome, Edge, Firefox o Safari actualizados.', true));
  }
  bind();
  render();
  idbGet('pptTemplate').then(t => { if (t && t.bytes) { state.template = t; if (state.flows.length) renderMain(); } });
  IFD.app = { state, handleFiles, currentBlocks };
})(window.IFD = window.IFD || {});
