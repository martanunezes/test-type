/*
 * Generación del documento.
 * Se construye una lista de bloques neutra y se exporta a HTML, Word o Markdown.
 */
(function (IFD) {
  'use strict';
  const { esc } = IFD.diagram;
  const { isSecretKey, isPlaceholder, resolveParams } = IFD.analysis;
  const { KIND_LABEL } = IFD.parser;

  const PENDING = '⚠ Pendiente de completar';
  const SEV_LABEL = { alta: 'Alta', media: 'Media', baja: 'Baja', info: 'Info' };

  // ---------------- bloques ----------------
  const B = {
    h: (level, text, id) => ({ t: 'h', level, text, id }),
    p: text => ({ t: 'p', text }),
    pending: text => ({ t: 'pending', text: text || PENDING }),
    list: items => ({ t: 'list', items }),
    kv: rows => ({ t: 'kv', rows: rows.filter(r => r[1] !== undefined && r[1] !== null && r[1] !== '') }),
    table: (head, rows, title) => ({ t: 'table', head, rows, title }),
    code: (text, lang, title) => ({ t: 'code', text, lang, title }),
    svg: svg => ({ t: 'svg', svg }),
    finding: f => ({ t: 'finding', f }),
    pagebreak: () => ({ t: 'pagebreak' })
  };

  function manual(text) { return text && text.trim() ? B.p(text.trim()) : B.pending(); }

  // ---------------- adaptadores ----------------
  const ENDPOINT_KEYS = ['address', 'urlPath', 'httpAddressWithoutQuery', 'url', 'Address', 'QueueName', 'queueName', 'QueueName_inbound', 'topic',
    'directory', 'host', 'path', 'processDirectAddress', 'odataResourcePath', 'resourcePath', 'fileName'];
  const AUTH_KEYS = ['senderAuthType', 'userRole', 'authenticationMethod', 'authentication', 'credentialName', 'privateKeyAlias', 'clientCertificates'];
  const LABELS = {
    address: 'Dirección', urlPath: 'Ruta', httpAddressWithoutQuery: 'URL', url: 'URL', senderAuthType: 'Autorización',
    userRole: 'Rol de usuario', authenticationMethod: 'Autenticación', authentication: 'Autenticación', credentialName: 'Credencial (alias)',
    privateKeyAlias: 'Clave privada (alias)', httpMethod: 'Método HTTP', requestTimeout: 'Timeout (ms)', httpRequestTimeout: 'Timeout (ms)',
    proxyType: 'Tipo de proxy', locationID: 'Location ID (Cloud Connector)', messageExchangePattern: 'Patrón', soapWsdlURL: 'WSDL',
    soapServiceName: 'Servicio', soapWsdlPortName: 'Puerto', IDocContentType: 'Content-Type IDoc', MessageProtocol: 'Protocolo de mensaje',
    TransportProtocol: 'Protocolo de transporte', maximumBodySize: 'Tamaño máx. cuerpo (MB)', xsrfProtection: 'Protección XSRF',
    WSSecurity: 'WS-Security', retryOnConnectionFailure: 'Reintento si falla la conexión', retryIteration: 'Nº reintentos', retryInterval: 'Intervalo reintento (s)',
    throwExceptionOnFailure: 'Excepción si falla', allowedRequestHeaders: 'Headers permitidos (petición)', allowedResponseHeaders: 'Headers permitidos (respuesta)',
    QueueName: 'Cola', queueName: 'Cola', processDirectAddress: 'Dirección ProcessDirect'
  };
  const ADAPTER_SHOW = ['address', 'urlPath', 'httpAddressWithoutQuery', 'url', 'Address', 'QueueName', 'queueName', 'processDirectAddress', 'httpMethod', 'MessageProtocol',
    'messageExchangePattern', 'soapWsdlURL', 'soapServiceName', 'soapWsdlPortName', 'IDocContentType', 'senderAuthType', 'userRole', 'authenticationMethod',
    'authentication', 'credentialName', 'privateKeyAlias', 'WSSecurity', 'proxyType', 'locationID', 'requestTimeout', 'httpRequestTimeout',
    'retryOnConnectionFailure', 'retryIteration', 'retryInterval', 'throwExceptionOnFailure', 'maximumBodySize', 'xsrfProtection',
    'allowedRequestHeaders', 'allowedResponseHeaders'];

  function adapterEndpoint(a, art) {
    const k = ENDPOINT_KEYS.find(x => a.props[x]);
    return k ? resolveParams(a.props[k], art) : '';
  }
  function adapterAuth(a, art) {
    const parts = [];
    const p = a.props;
    if (p.senderAuthType) parts.push(p.senderAuthType === 'RoleBased' ? 'Por rol' : p.senderAuthType);
    if (p.userRole) parts.push('rol `' + p.userRole + '`');
    if (p.authenticationMethod || p.authentication) parts.push(p.authenticationMethod || p.authentication);
    if (p.credentialName) parts.push('credencial `' + resolveParams(p.credentialName, art) + '`');
    if (p.privateKeyAlias) parts.push('clave `' + p.privateKeyAlias + '`');
    return parts.join(', ');
  }

  // ---------------- resumen automático ----------------
  function autoSummary(art, o) {
    const a = art.analysis;
    const s = [];
    const ep = x => (o && o.endpoints === false) ? '' : adapterEndpoint(x, art).replace(/^\{\{[^}]+\}\} = /, '');
    const sysList = arr => arr.map(x => '**' + (x.system || '?') + '** (' + x.type + (ep(x) ? ', `' + ep(x) + '`' : '') + ')').join(', ');
    const timer = Object.values(art.allSteps).some(x => x.kind === 'timer');
    if (a.senders.length) s.push('El iFlow recibe mensajes de ' + sysList(a.senders) + '.');
    else if (timer) s.push('El iFlow se ejecuta de forma planificada (temporizador).');
    const main = art.processes.find(p => p.kind === 'main') || art.processes[0];
    const steps = main ? main.steps : [];
    const count = k => steps.filter(x => x.kind === k).length;
    const ops = [];
    if (count('contentModifier')) ops.push(count('contentModifier') + ' Content Modifier');
    if (count('mapping')) ops.push(count('mapping') + ' mapeo(s)');
    if (count('script')) ops.push(count('script') + ' script(s)');
    if (count('router')) ops.push(count('router') + ' router(s) (' + steps.filter(x => x.kind === 'router').map(x => '«' + x.name + '»').join(', ') + ')');
    if (count('multicast')) ops.push(count('multicast') + ' multicast');
    if (count('dataStore')) ops.push('Data Store ' + steps.filter(x => x.kind === 'dataStore').map(x => '`' + x.props.storageName + '`').join(', '));
    if (count('splitter')) ops.push(count('splitter') + ' splitter(s)');
    if (ops.length) s.push('Por el camino usa ' + ops.join(', ') + '.');
    if (a.receivers.length) s.push('Entrega el resultado a ' + sysList(a.receivers) + '.');
    const ex = art.processes.flatMap(p => p.subProcesses).filter(x => x.kind === 'exception');
    if (ex.length) s.push('Los errores se tratan en «' + ex.map(x => x.name).join('», «') + '».');
    return s;
  }

  /** "AG1.SC1 → AG2.SC2" → [[valor1, valor2], ...] buscando en los Value Mappings cargados */
  function valueMapPairs(key, vms) {
    const m = key.match(/^(.*)\.([^.]*) → (.*)\.([^.]*)$/);
    if (!m) return [];
    const [, a1, s1, a2, s2] = m;
    const rows = [];
    for (const vm of vms) {
      for (const g of vm.groups) {
        const src = g.find(e => e.agency === a1 && e.schema === s1);
        const dst = g.find(e => e.agency === a2 && e.schema === s2);
        if (src && dst) rows.push([src.value, dst.value]);
      }
    }
    return rows;
  }

  // ---------------- documento de un iFlow ----------------
  function flowBlocks(art, ann, opts, base) {
    const h = base || 1; // nivel de título base
    const a = art.analysis;
    const out = [];
    const anchor = 'f-' + art.id.replace(/[^\w-]/g, '_');
    out.push(B.h(h, art.name, anchor));
    out.push(B.kv([
      ['ID técnico', '`' + art.id + '`'],
      ['Versión', art.version],
      ['Última modificación', art.modified ? art.modified.toLocaleString('es-ES') : ''],
      ['Responsable', ann.owner || PENDING],
      ['Módulo responsable', ann.module || PENDING],
      ['Afectación GxP', ann.gxp || PENDING],
      ['Volumetría estimada', ann.volume || PENDING],
      ['Descripción en CPI', art.description]
    ]));

    // 1. Qué hace / por qué
    out.push(B.h(h + 1, '1. Qué hace'));
    if (ann.purpose && ann.purpose.trim()) out.push(B.p(ann.purpose.trim()));
    out.push(B.p('**Resumen generado a partir del iFlow:** ' + autoSummary(art).join(' ')));
    out.push(B.h(h + 1, '2. Por qué existe (contexto de negocio)'));
    out.push(manual(ann.why));
    if (ann.trigger) out.push(B.kv([['Disparador / frecuencia', ann.trigger]]));

    // 3. Sistemas
    out.push(B.h(h + 1, '3. Sistemas y conectividad'));
    if (art.adapters.length) {
      out.push(B.table(['Dirección', 'Sistema', 'Adaptador', 'Endpoint', 'Seguridad', 'Paso'],
        art.adapters.map(x => [x.direction === 'Sender' ? 'Entrada' : 'Salida', x.system, x.type + (x.props.MessageProtocol && x.props.MessageProtocol !== 'None' ? ' / ' + x.props.MessageProtocol : ''),
          adapterEndpoint(x, art), adapterAuth(x, art), x.stepName || ''])));
      if (opts.technical) {
        for (const x of art.adapters) {
          out.push(B.h(h + 2, 'Adaptador ' + x.type + ' — ' + (x.direction === 'Sender' ? 'entrada desde ' : 'salida hacia ') + x.system));
          out.push(B.kv(ADAPTER_SHOW.filter(k => x.props[k]).map(k => [LABELS[k] || k, resolveParams(x.props[k], art)])));
        }
      }
    } else out.push(B.p('El iFlow no tiene adaptadores (p. ej. sólo se invoca por ProcessDirect o temporizador).'));

    // 4. Diagrama
    const svg = IFD.diagram.flowDiagram(art);
    if (svg) { out.push(B.h(h + 1, '4. Diagrama del flujo')); out.push(B.svg(svg)); }

    // 5. Pasos
    out.push(B.h(h + 1, '5. Detalle paso a paso'));
    const stepBlocks = (proc, title) => {
      out.push(B.h(h + 2, title));
      for (const s of proc.steps) {
        const d = s.desc;
        out.push(B.h(h + 3, s.index + '. ' + (s.name || '(sin nombre)') + ' — ' + d.label));
        out.push(B.p(d.summary));
        const note = (ann.stepNotes || {})[s.id];
        if (note && note.trim()) out.push(B.p('**Nota funcional:** ' + note.trim()));
        if (d.details.length) out.push(B.kv(d.details));
        d.tables.forEach(t => out.push(B.table(t.head, t.rows, t.title)));
        if (d.body) out.push(B.code(d.body.content, 'xml', 'Cuerpo del mensaje (' + d.body.type + ')'));
        if (opts.technical && d.extra.length) out.push(B.kv(d.extra.map(([k, v]) => [k, v])));
        if (s.next.length && !['router'].includes(s.kind)) {
          const nx = s.next.map(f => (art.allSteps[f.target] || {}).name || f.target).filter(Boolean);
          if (nx.length) out.push(B.p('_Siguiente:_ ' + nx.join(', ')));
        }
      }
      proc.subProcesses.forEach(sp => stepBlocks(sp, (sp.kind === 'exception' ? 'Tratamiento de errores: ' : 'Subproceso: ') + sp.name));
    };
    art.processes.forEach(p => stepBlocks(p, (p.kind === 'main' ? 'Proceso principal: ' : 'Proceso local: ') + p.name));

    // 6. Mapeos
    const mappings = Object.values(a.mappings);
    const xslts = Object.values(a.xslts);
    if (mappings.length || xslts.length) {
      out.push(B.h(h + 1, '6. Lógica de los mapeos'));
      const usedIn = file => Object.values(art.allSteps).filter(s => s.kind === 'mapping' && s.desc.mappingRef === file).map(s => s.name);
      for (const m of mappings) {
        const used = usedIn(m.file);
        out.push(B.h(h + 2, 'Message Mapping: ' + m.name + (used.length ? '' : ' (no usado)')));
        out.push(B.kv([
          ['Origen', m.source], ['Destino', m.target],
          ['Usado en', used.join(', ') || 'Ningún paso del iFlow'],
          ['Reglas', m.stats.total + ' (directas ' + m.stats.direct + ', constantes ' + m.stats.constant + ', condicionales ' + m.stats.conditional +
            ', value mapping ' + m.stats.valueMapping + ', fechas ' + m.stats.date + ', property/header ' + m.stats.property + ', otras ' + m.stats.other + ')'],
          ['Value Mappings usados', m.valueMaps.join('; ')],
          ['Librerías de funciones', m.funcLibs.join(', ')], ['UDF', m.udfs.join(', ')]
        ]));
        const note = (ann.mappingNotes || {})[m.file];
        if (note && note.trim()) out.push(B.p('**Nota funcional:** ' + note.trim()));
        if (!used.length && !opts.unusedDetail) { out.push(B.p('_Detalle omitido: el mapeo no se usa en el flujo._')); continue; }
        const rules = opts.allRules ? m.rules : m.rules.filter(r => r.type !== 'Directo 1:1' && r.type !== 'Constante');
        out.push(B.table(['Campo destino', 'Regla', 'Tipo'], rules.map(r => [r.target, r.expr, r.type]),
          opts.allRules ? 'Reglas de mapeo' : 'Reglas con lógica (se omiten ' + (m.rules.length - rules.length) + ' asignaciones directas y constantes)'));
        if (!opts.allRules) {
          const consts = m.rules.filter(r => r.type === 'Constante');
          if (consts.length) out.push(B.table(['Campo destino', 'Valor fijo'], consts.map(r => [r.target, r.expr]), 'Constantes'));
        }
        for (const t of m.fixTables) out.push(B.table(['Valor origen', 'Valor destino'], t.rows, t.id + ' (Fix Values' + (t.default ? ', por defecto "' + t.default + '"' : '') + ')'));
        // contenido de los Value Mappings si se han cargado en la sesión
        for (const vm of m.valueMaps) {
          const pairs = valueMapPairs(vm, opts.valueMappings || []);
          if (pairs.length) out.push(B.table(['Valor origen', 'Valor destino'], pairs, 'Value Mapping ' + vm));
        }
      }
      for (const x of xslts) {
        const used = usedIn(x.file);
        out.push(B.h(h + 2, 'XSLT: ' + x.name + (used.length ? '' : ' (no usado)')));
        out.push(B.kv([['Usado en', used.join(', ') || 'Ningún paso del iFlow'], ['Salida', x.output], ['Parámetros', x.params.join(', ')]]));
        if (x.comments.length) out.push(B.p('**Comentarios del autor:** ' + x.comments.join(' ')));
        if (x.templates.length) out.push(B.table(['Plantilla (match)', 'Qué hace'], x.templates.map(t => [t.match || 'name=' + t.name, t.note || ''])));
        const note = (ann.mappingNotes || {})[x.file];
        if (note && note.trim()) out.push(B.p('**Nota funcional:** ' + note.trim()));
        if (opts.code) out.push(B.code(art.files[x.file], 'xml', x.name));
      }
    }

    // 7. Scripts
    const scripts = Object.values(a.scripts);
    const external = Array.from(new Set(Object.values(art.allSteps)
      .filter(s => s.kind === 'script' && s.props.scriptBundleId && !a.scripts[s.props.scriptBundleId + '/' + s.props.script])
      .map(s => s.props.script + ' (' + s.props.scriptBundleId + ')')));
    if (scripts.length || external.length) {
      out.push(B.h(h + 1, '7. Scripts Groovy'));
      for (const g of scripts) {
        const used = Object.values(art.allSteps).filter(s => s.kind === 'script' && s.props.script === g.name &&
          (g.collection ? s.props.scriptBundleId === g.collection : !s.props.scriptBundleId)).map(s => s.name);
        const libUse = Object.values(a.mappings).filter(m => m.funcLibs.includes(g.name)).map(m => m.name);
        out.push(B.h(h + 2, g.name + (g.collection ? ' (Script Collection ' + g.collection + ')' : '') + (used.length || libUse.length ? '' : ' (no usado)')));
        out.push(B.kv([['Usado en', used.concat(libUse.map(x => 'mapeo ' + x)).join(', ') || 'Ningún paso del iFlow'], ['Líneas', String(g.lines)], ['Funciones', g.functions.join(', ')]]));
        const note = (ann.scriptNotes || {})[g.name];
        if (note && note.trim()) out.push(B.p('**Explicación funcional:** ' + note.trim()));
        out.push(B.list(g.summary));
        if (g.comments.length) out.push(B.p('**Comentarios del autor en el código:** ' + g.comments.slice(0, 12).join(' · ')));
        const io = [];
        if (g.readsProps.length || g.readsHeaders.length) io.push(['Entrada', [...g.readsProps.map(x => 'property `' + x + '`'), ...g.readsHeaders.map(x => 'header `' + x + '`')].join(', ')]);
        if (g.writesProps.length || g.writesHeaders.length) io.push(['Salida', [...g.writesProps.map(x => 'property `' + x + '`'), ...g.writesHeaders.map(x => 'header `' + x + '`')].join(', ')]);
        if (io.length) out.push(B.kv(io));
        g.risks.forEach(r => out.push(B.finding({ severity: r.severity, category: 'Seguridad', text: r.text, where: g.name })));
        if (opts.code) out.push(B.code(g.code || art.files[g.file], 'groovy', g.name));
      }
      if (external.length) out.push(B.p('Scripts de Script Collections externas (su código no viene en el export): ' + external.map(x => '`' + x + '`').join(', ') + '.'));
    }

    // 8. Parámetros
    if (art.params.length) {
      out.push(B.h(h + 1, '8. Parámetros externalizados'));
      out.push(B.table(['Parámetro', 'Valor actual', 'Descripción'], art.params.map(p => [
        '`' + p.key + '`',
        isSecretKey(p.key) && p.value ? '•••••• (oculto)' : (p.value || '(vacío)'),
        p.description || ''])));
      out.push(B.p('_Los valores corresponden al momento del export y pueden variar por entorno (DEV/QA/PRD)._'));
    }

    // 9. Errores
    out.push(B.h(h + 1, '9. Gestión de errores y monitorización'));
    const ex = art.processes.flatMap(p => p.subProcesses).filter(x => x.kind === 'exception');
    out.push(B.kv([
      ['Exception Subprocess', ex.length ? ex.map(x => x.name + ' (' + x.steps.map(s => s.name).filter(Boolean).join(' → ') + ')').join('; ') : 'No tiene'],
      ['Devolver excepción al emisor', art.collabProps.returnExceptionToSender === 'true' ? 'Sí' : art.collabProps.returnExceptionToSender === 'false' ? 'No' : ''],
      ['Nivel de log', art.collabProps.log],
      ['Custom Header Properties', Array.from(new Set(Object.values(a.scripts).flatMap(g => g.customHeaders))).join(', ')],
      ['Adjuntos en el log', Array.from(new Set(Object.values(a.scripts).flatMap(g => g.attachments))).join(', ')]
    ]));
    out.push(B.kv([['Aviso de errores a', ann.errorNotify || PENDING]]));
    out.push(B.p('**Reprocesos y actuación ante errores:**'));
    out.push(manual(ann.errorHandling));

    // 10. Seguridad y dependencias
    out.push(B.h(h + 1, '10. Seguridad y dependencias'));
    out.push(B.kv([
      ['Roles de entrada', a.userRoles.join(', ')],
      ['Credenciales (alias en Security Material)', a.credentialAliases.join(', ')],
      ['Script Collections', a.scriptCollections.join(', ')],
      ['Value Mappings', a.valueMaps.join('; ')],
      ['Data Stores', a.dataStores.join(', ')]
    ]));

    // 11. Guía de buenas prácticas
    out.push(B.h(h + 1, '11. Cumplimiento de la guía de buenas prácticas'));
    const checks = IFD.guidelines.flowChecks(art, ann);
    const sc = IFD.guidelines.score(checks);
    out.push(B.p('**' + sc.ok + '** criterios cumplidos, **' + sc.ko + '** no cumplidos, **' + sc.warn + '** a revisar y **' + sc.pending + '** pendientes de información. Si un criterio no debe aplicar, consultar con el SME.'));
    out.push(B.table(['Criterio', 'Estado', 'Detalle', 'Guía'], checks.map(c => [c.criterio, IFD.guidelines.ICON[c.estado] + ' ' + IFD.guidelines.LABEL[c.estado], c.detalle, '§' + c.ref])));

    // 12. Hallazgos
    out.push(B.h(h + 1, '12. Hallazgos y recomendaciones'));
    if (a.findings.length) a.findings.forEach(f => out.push(B.finding(f)));
    else out.push(B.p('No se han detectado incidencias automáticas.'));

    // 13. Soporte
    out.push(B.h(h + 1, '13. Soporte, pruebas e historial'));
    out.push(B.kv([['Contactos / soporte', ann.support || PENDING], ['Cómo probarlo', ann.test || PENDING], ['Aprobación (JIRA)', ann.approval || PENDING]]));
    out.push(B.p('**Historial de cambios:**'));
    out.push(manual(ann.history));
    return out;
  }

  function short(t) { t = String(t || ''); return t.length > 220 ? t.slice(0, 217).replace(/\s+\S*$/, '') + '…' : t; }

  // ---------------- documento de paquete ----------------
  function packageBlocks(flows, pkg, ann, opts) {
    const out = [];
    const pAnn = ann.package || {};
    const name = pAnn.name || (pkg && pkg.name) || 'Paquete de integración';
    out.push(B.h(1, 'Paquete: ' + name, 'pkg'));
    out.push(B.kv([
      ['Nº de iFlows', String(flows.length)],
      ['Versión del paquete', pkg && pkg.version],
      ['Responsable', pAnn.owner || PENDING],
      ['Generado', new Date().toLocaleString('es-ES')]
    ]));
    const pc = IFD.guidelines.packageCheck(name);
    if (pc.estado !== 'ok') out.push(B.finding({ severity: pc.estado === 'ko' ? 'media' : 'info', category: 'Buenas prácticas', text: pc.criterio + ': ' + pc.detalle, where: '' }));
    out.push(B.h(2, 'Objetivo del paquete'));
    out.push(manual(pAnn.description || (pkg && pkg.description)));

    out.push(B.h(2, 'iFlows del paquete'));
    out.push(B.table(['iFlow', 'Versión', 'Origen', 'Destino', 'Qué hace', 'Hallazgos'],
      flows.map(f => {
        const fa = (ann.flows || {})[f.id] || {};
        const sev = f.analysis.findings.reduce((m, x) => ((m[x.severity] = (m[x.severity] || 0) + 1), m), {});
        return [f.name, f.version,
          f.analysis.senders.map(x => x.system + ' (' + x.type + ')').join(', ') || '—',
          f.analysis.receivers.map(x => x.system + ' (' + x.type + ')').join(', ') || '—',
          short((fa.purpose || '').split('\n')[0] || autoSummary(f)[0] || ''),
          ['alta', 'media', 'baja'].filter(k => sev[k]).map(k => sev[k] + ' ' + k).join(', ') || '—'];
      })));

    out.push(B.h(2, 'Mapa de sistemas'));
    out.push(B.svg(IFD.diagram.landscapeDiagram(flows)));

    // dependencias compartidas
    const matrix = (label, getter) => {
      const m = {};
      flows.forEach(f => new Set(getter(f)).forEach(v => { (m[v] = m[v] || []).push(f.name); }));
      return Object.entries(m).map(([k, v]) => [label, '`' + k + '`', v.join(', '), v.length > 1 ? 'Sí' : '']);
    };
    const deps = [
      ...matrix('Credencial', f => f.analysis.credentialAliases),
      ...matrix('Script Collection', f => f.analysis.scriptCollections),
      ...matrix('Value Mapping', f => f.analysis.valueMaps.map(v => v.split(' → ')[0].split('.')[0] + ' → ' + (v.split(' → ')[1] || '').split('.')[0])),
      ...matrix('Data Store', f => f.analysis.dataStores),
      ...matrix('Rol de entrada', f => f.analysis.userRoles)
    ];
    out.push(B.h(2, 'Dependencias'));
    if (deps.length) out.push(B.table(['Tipo', 'Elemento', 'Usado por', 'Compartido'], deps));
    else out.push(B.p('Sin dependencias externas detectadas.'));

    out.push(B.h(2, 'Cumplimiento de la guía de buenas prácticas'));
    const G = IFD.guidelines;
    const perFlow = flows.map(f => G.flowChecks(f, (ann.flows || {})[f.id] || {}));
    if (perFlow.length) {
      const crit = perFlow[0].map(c => c.criterio);
      out.push(B.table(['Criterio', ...flows.map(f => f.name)], crit.map((c, i) => [c, ...perFlow.map(ch => G.ICON[ch[i].estado] + ' ' + G.LABEL[ch[i].estado])])));
      out.push(B.p('_' + pc.criterio + ': ' + G.LABEL[pc.estado].toLowerCase() + '. El detalle de cada criterio está en la sección de cada iFlow._'));
    }

    out.push(B.h(2, 'Hallazgos del paquete'));
    const all = flows.flatMap(f => f.analysis.findings.map(x => ({ ...x, flow: f.name })));
    const bySev = s => all.filter(x => x.severity === s).length;
    out.push(B.kv([['Alta', String(bySev('alta'))], ['Media', String(bySev('media'))], ['Baja', String(bySev('baja'))], ['Info', String(bySev('info'))]]));
    const important = all.filter(x => x.severity === 'alta' || x.severity === 'media');
    if (important.length) out.push(B.table(['Severidad', 'iFlow', 'Hallazgo'], important.map(x => [SEV_LABEL[x.severity], x.flow, x.text])));

    if (pAnn.notes) { out.push(B.h(2, 'Notas')); out.push(B.p(pAnn.notes)); }

    flows.forEach(f => {
      out.push(B.pagebreak());
      out.push(...flowBlocks(f, (ann.flows || {})[f.id] || {}, opts, 2));
    });
    return out;
  }

  // ---------------- enmascarado ----------------
  const SAFE_HOSTS = /(^|\.)(w3\.org|sap\.com|xmlsoap\.org|oasis-open\.org|apache\.org|openxmlformats\.org|microsoft\.com)$/i;
  function makeMasker(enabled, literals) {
    const map = new Map();
    const lits = (literals || []).filter(l => l && l.length >= 3).sort((a, b) => b.length - a.length);
    const fn = text => {
      if (!enabled || !text) return text;
      let t = String(text);
      lits.forEach(l => { t = t.split(l).join('<usuario>'); });
      return t
        .replace(/\b(https?|sftp|ftp|amqp|jdbc:\w+):\/\/([^\/\s:?"'<>#\\]+)/gi, (m0, scheme, host) => {
          if (SAFE_HOSTS.test(host)) return m0;
          if (!map.has(host)) map.set(host, '<host-' + (map.size + 1) + '>');
          return scheme + '://' + map.get(host);
        })
        .replace(/\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b/g, '<email>')
        .replace(/\b(\d{1,3}\.){3}\d{1,3}\b/g, '<ip>');
    };
    fn.map = map;
    return fn;
  }

  // ---------------- render HTML ----------------
  function inlineHtml(text) {
    return esc(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:])/g, '$1<em>$2</em>')
      .replace(/\n/g, '<br>');
  }

  function toHtmlBody(blocks, mask) {
    const m = t => mask(t == null ? '' : String(t));
    return blocks.map(b => {
      switch (b.t) {
        case 'h': return `<h${b.level}${b.id ? ` id="${esc(b.id)}"` : ''}>${inlineHtml(m(b.text))}</h${b.level}>`;
        case 'p': return `<p>${inlineHtml(m(b.text))}</p>`;
        case 'pending': return `<p class="pending">${inlineHtml(b.text)}</p>`;
        case 'list': return '<ul>' + b.items.map(i => `<li>${inlineHtml(m(i))}</li>`).join('') + '</ul>';
        case 'kv': return b.rows.length ? '<table class="kv">' + b.rows.map(r => `<tr><th>${inlineHtml(r[0])}</th><td>${r[1] === PENDING ? `<span class="pending">${PENDING}</span>` : inlineHtml(m(r[1]))}</td></tr>`).join('') + '</table>' : '';
        case 'table': return (b.title ? `<div class="tcap">${inlineHtml(m(b.title))}</div>` : '') +
          '<table class="grid"><thead><tr>' + b.head.map(x => `<th>${esc(x)}</th>`).join('') + '</tr></thead><tbody>' +
          b.rows.map(r => '<tr>' + r.map(c => `<td>${inlineHtml(m(c))}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
        case 'code': return (b.title ? `<div class="tcap">${esc(b.title)}</div>` : '') + `<pre><code>${esc(m(b.text))}</code></pre>`;
        case 'svg': return `<div class="diagram">${b.svg.replace(/>([^<]+)</g, (x, t) => '>' + esc(m(t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))) + '<')}</div>`;
        case 'finding': return `<div class="finding sev-${b.f.severity}"><span class="badge">${SEV_LABEL[b.f.severity]}</span><span class="cat">${esc(b.f.category)}</span> ${inlineHtml(m(b.f.text))}${b.f.where ? ` <span class="where">(${inlineHtml(m(b.f.where))})</span>` : ''}</div>`;
        case 'pagebreak': return '<div class="pagebreak"></div>';
        default: return '';
      }
    }).join('\n');
  }

  const DOC_CSS = `
  body{font-family:"Segoe UI",Arial,sans-serif;color:#1d2433;line-height:1.5;max-width:1000px;margin:0 auto;padding:32px;font-size:14px}
  h1{font-size:26px;border-bottom:3px solid #0a6ed1;padding-bottom:6px;margin-top:32px}
  h2{font-size:20px;color:#0a4f96;margin-top:28px;border-bottom:1px solid #d5dce6;padding-bottom:4px}
  h3{font-size:16px;margin-top:22px;color:#223}
  h4{font-size:14px;margin:16px 0 4px;color:#334}
  code{background:#f1f3f7;border-radius:3px;padding:1px 4px;font-family:Consolas,Menlo,monospace;font-size:12px}
  pre{background:#f6f8fa;border:1px solid #d5dce6;border-radius:6px;padding:12px;overflow:auto;font-size:12px;white-space:pre-wrap;word-break:break-word}
  pre code{background:none;padding:0}
  table{border-collapse:collapse;margin:8px 0 14px;width:100%;font-size:12.5px}
  table.grid th,table.grid td{border:1px solid #d5dce6;padding:5px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
  table.grid th{white-space:nowrap}
  table.grid th{background:#eef3f9}
  table.kv{width:auto;min-width:50%}
  table.kv th{text-align:left;padding:3px 14px 3px 0;color:#5b6b7a;font-weight:600;vertical-align:top;white-space:nowrap}
  table.kv td{padding:3px 0;overflow-wrap:anywhere}
  .tcap{font-weight:600;font-size:12.5px;margin-top:10px;color:#45526a}
  .pending{background:#fff4ce;color:#7a5b00;padding:2px 6px;border-radius:3px;font-style:italic}
  .finding{border-left:4px solid #999;background:#f7f7f7;padding:6px 10px;margin:6px 0;font-size:13px}
  .finding .badge{display:inline-block;font-size:11px;font-weight:700;padding:1px 6px;border-radius:3px;color:#fff;background:#888;margin-right:6px}
  .finding .cat{font-weight:600;margin-right:4px}.finding .where{color:#5b6b7a}
  .sev-alta{border-color:#c0392b;background:#fdf0ee}.sev-alta .badge{background:#c0392b}
  .sev-media{border-color:#e67e22;background:#fef6ec}.sev-media .badge{background:#e67e22}
  .sev-baja{border-color:#2f6fde;background:#eef4fd}.sev-baja .badge{background:#2f6fde}
  .sev-info .badge{background:#5b6b7a}
  .diagram{overflow-x:auto;border:1px solid #d5dce6;border-radius:6px;padding:8px;background:#fff;margin:8px 0}
  .cover{border:1px solid #d5dce6;border-radius:8px;padding:12px 16px;background:#f7f9fc;font-size:12px;color:#45526a}
  .classif{float:right;font-weight:700;color:#c0392b;border:1px solid #c0392b;padding:1px 8px;border-radius:3px}
  @media print{body{max-width:none;padding:0}.pagebreak{page-break-after:always}pre{white-space:pre-wrap}h2,h3,h4{page-break-after:avoid}table,.finding{page-break-inside:avoid}}
  `;

  function coverHtml(opts, mask) {
    const masked = mask.map && mask.map.size ? ' · URLs y hosts enmascarados' : '';
    return `<div class="cover"><span class="classif">${esc(opts.classification || 'Uso interno')}</span>` +
      `Documento técnico-funcional generado el ${esc(new Date().toLocaleString('es-ES'))} con iFlow Doc (procesamiento local)${masked}.` +
      ` Las secciones marcadas como <span class="pending">pendiente</span> deben completarse manualmente.</div>`;
  }

  function toHtml(blocks, title, opts) {
    const mask = makeMasker(opts.maskHosts, opts.sensitive);
    const body = toHtmlBody(blocks, mask);
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(title)}</title>` +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">` +
      `<style>${DOC_CSS}</style></head><body>${coverHtml(opts, mask)}${body}</body></html>`;
  }

  // ---------------- render Markdown ----------------
  function mdCell(t) { return String(t == null ? '' : t).replace(/\|/g, '\\|').replace(/\n/g, '<br>'); }
  function toMarkdown(blocks, title, opts) {
    const m = makeMasker(opts.maskHosts, opts.sensitive);
    const lines = ['> ' + (opts.classification || 'Uso interno') + ' · Generado el ' + new Date().toLocaleString('es-ES') + ' con iFlow Doc (procesamiento local).', ''];
    for (const b of blocks) {
      switch (b.t) {
        case 'h': lines.push('#'.repeat(Math.min(b.level, 6)) + ' ' + m(b.text), ''); break;
        case 'p': lines.push(m(b.text), ''); break;
        case 'pending': lines.push('> **' + b.text + '**', ''); break;
        case 'list': b.items.forEach(i => lines.push('- ' + m(i))); lines.push(''); break;
        case 'kv': if (b.rows.length) { lines.push('| | |', '|---|---|'); b.rows.forEach(r => lines.push('| **' + mdCell(r[0]) + '** | ' + mdCell(m(r[1])) + ' |')); lines.push(''); } break;
        case 'table':
          if (b.title) lines.push('**' + m(b.title) + '**', '');
          lines.push('| ' + b.head.join(' | ') + ' |', '|' + b.head.map(() => '---').join('|') + '|');
          b.rows.forEach(r => lines.push('| ' + r.map(c => mdCell(m(c))).join(' | ') + ' |'));
          lines.push(''); break;
        case 'code': if (b.title) lines.push('**' + b.title + '**', ''); lines.push('```' + (b.lang || ''), m(b.text), '```', ''); break;
        case 'svg': lines.push('_(Diagrama disponible en la exportación HTML/Word)_', ''); break;
        case 'finding': lines.push('- **[' + SEV_LABEL[b.f.severity] + ' · ' + b.f.category + ']** ' + m(b.f.text) + (b.f.where ? ' _(' + m(b.f.where) + ')_' : '')); break;
        case 'pagebreak': lines.push('', '---', ''); break;
      }
    }
    return lines.join('\n');
  }

  IFD.docgen = { flowBlocks, packageBlocks, toHtml, toHtmlBody, toMarkdown, makeMasker, autoSummary, DOC_CSS, coverHtml, PENDING };
})(window.IFD = window.IFD || {});
