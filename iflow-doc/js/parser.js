/*
 * Parser de artefactos de SAP Integration Suite.
 * Entrada: el zip exportado de un iFlow o de un paquete completo.
 * Salida: un modelo JS con pasos, rutas, adaptadores, recursos y parámetros.
 */
(function (IFD) {
  'use strict';

  const SKIP_PROPS = new Set(['componentVersion', 'cmdVariantUri', 'ComponentNS', 'ComponentSWCVName',
    'ComponentSWCVId', 'TransportProtocolVersion', 'MessageProtocolVersion', 'ifl:type']);

  // ---------- utilidades XML ----------
  function parseXml(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const err = doc.getElementsByTagName('parsererror')[0];
    if (err) throw new Error('XML no válido: ' + err.textContent.slice(0, 200));
    return doc;
  }
  function kids(el, local) {
    return Array.from(el ? el.children : []).filter(c => !local || c.localName === local);
  }
  function kid(el, local) { return kids(el, local)[0] || null; }
  function all(el, local) { return Array.from(el.getElementsByTagNameNS('*', local)); }

  /** Lee las <ifl:property> de un elemento como objeto plano. */
  function iflProps(el, keepAll) {
    const out = {};
    const ext = kid(el, 'extensionElements');
    for (const p of kids(ext, 'property')) {
      const k = (kid(p, 'key') || {}).textContent;
      const vEl = kid(p, 'value');
      const v = vEl ? vEl.textContent : '';
      if (!k) continue;
      if (!keepAll && (SKIP_PROPS.has(k) || v === '')) continue;
      out[k] = v;
    }
    return out;
  }

  /** Tablas de Content Modifier / Write Variables: "<row><cell id='Name'>..." */
  function parseTable(markup) {
    if (!markup || !markup.trim()) return [];
    try {
      const doc = parseXml('<t>' + markup + '</t>');
      return kids(doc.documentElement, 'row').map(r => {
        const o = {};
        for (const c of kids(r, 'cell')) o[c.getAttribute('id')] = c.textContent;
        return o;
      });
    } catch (e) { return [{ Name: '(no se pudo leer la tabla)', Value: markup.slice(0, 200) }]; }
  }

  // ---------- ficheros .properties ----------
  function parseProperties(text) {
    const out = [];
    const lines = text.replace(/\\\r?\n\s*/g, '').split(/\r?\n/);
    for (const line of lines) {
      const l = line.trim();
      if (!l || l.startsWith('#') || l.startsWith('!')) continue;
      const m = l.match(/^((?:\\.|[^=:\s\\])+)\s*[=:]?\s*(.*)$/);
      if (!m) continue;
      const unesc = s => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t', r: '\r' }[c] || c));
      out.push({ key: unesc(m[1]), value: unesc(m[2]) });
    }
    return out;
  }

  function parseManifest(text) {
    const out = {};
    const joined = text.replace(/\r?\n /g, '');
    for (const line of joined.split(/\r?\n/)) {
      const i = line.indexOf(':');
      if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    return out;
  }

  // ---------- clasificación de pasos ----------
  const KIND_BY_ACTIVITY = {
    Enricher: 'contentModifier', Script: 'script', Mapping: 'mapping', ExclusiveGateway: 'router',
    Multicast: 'multicast', Join: 'join', Gather: 'gather', ExternalCall: 'requestReply', Send: 'send',
    ProcessCallElement: 'processCall', DBstorage: 'dataStore', Splitter: 'splitter', XmlModifier: 'xmlModifier',
    Filter: 'filter', Encoder: 'encoder', Decoder: 'decoder', Variables: 'variables', ContentEnricher: 'contentEnricher',
    XmlValidator: 'validator', Persist: 'persist', IdempotentProcessCall: 'idempotent', Aggregator: 'aggregator',
    XmlToJsonConverter: 'converter', JsonToXmlConverter: 'converter', XmlToCsvConverter: 'converter',
    CsvToXmlConverter: 'converter', EDIToXMLConverter: 'converter', XMLToEDIConverter: 'converter',
    ErrorEventSubProcessTemplate: 'exceptionSubprocess', EndEvent: 'end', StartEvent: 'start',
    StartTimerEvent: 'timer', ErrorEndEvent: 'errorEnd', EscalationEndEvent: 'escalationEnd',
    TerminateEndEvent: 'end', PollEnrich: 'pollEnrich', Signer: 'security', Verifier: 'security',
    Encryptor: 'security', Decryptor: 'security', MessageDigest: 'security', XSLTMapping: 'mapping',
    WriteVariables: 'variables', Router: 'router', ParallelGateway: 'multicast', ScriptCollection: 'script'
  };

  const KIND_LABEL = {
    start: 'Inicio', end: 'Fin', timer: 'Temporizador', errorEnd: 'Fin con error', escalationEnd: 'Fin con escalado',
    contentModifier: 'Content Modifier', script: 'Script', mapping: 'Mapeo', router: 'Router',
    multicast: 'Multicast', join: 'Join', gather: 'Gather', requestReply: 'Request-Reply', send: 'Send',
    processCall: 'Process Call', dataStore: 'Data Store', splitter: 'Splitter', xmlModifier: 'XML Modifier',
    filter: 'Filter', encoder: 'Encoder', decoder: 'Decoder', variables: 'Write Variables',
    contentEnricher: 'Content Enricher', validator: 'Validador', persist: 'Persist', idempotent: 'Idempotent Process Call',
    aggregator: 'Aggregator', converter: 'Converter', exceptionSubprocess: 'Exception Subprocess',
    pollEnrich: 'Poll Enrich', security: 'Seguridad', other: 'Paso'
  };

  function classify(tag, props) {
    const at = props.activityType || '';
    if (tag === 'startEvent') {
      if (at === 'StartTimerEvent' || props.scheduleKey) return 'timer';
      return 'start';
    }
    if (tag === 'endEvent') {
      if (at === 'ErrorEndEvent') return 'errorEnd';
      if (at === 'EscalationEndEvent') return 'escalationEnd';
      return 'end';
    }
    if (tag === 'exclusiveGateway') return 'router';
    if (tag === 'parallelGateway') return at === 'Join' ? 'join' : 'multicast';
    if (at === 'ProcessCallElement' && /Idempotent/i.test(props.subActivityType || '')) return 'idempotent';
    if (KIND_BY_ACTIVITY[at]) return KIND_BY_ACTIVITY[at];
    if (tag === 'serviceTask') return 'requestReply';
    if (tag === 'subProcess') return 'subprocess';
    return 'other';
  }

  // ---------- proceso (main / local / exception) ----------
  function parseProcessLike(el, kind) {
    const elements = {};
    const flows = [];
    const subProcesses = [];

    for (const c of kids(el)) {
      const tag = c.localName;
      if (tag === 'extensionElements' || tag === 'incoming' || tag === 'outgoing') continue;
      if (tag === 'sequenceFlow') {
        const cond = kid(c, 'conditionExpression');
        const fp = iflProps(c);
        flows.push({
          id: c.getAttribute('id'), name: (c.getAttribute('name') || '').trim(),
          source: c.getAttribute('sourceRef'), target: c.getAttribute('targetRef'),
          condition: cond ? cond.textContent.trim() : '', expressionType: fp.expressionType || ''
        });
        continue;
      }
      const props = iflProps(c);
      if (tag === 'subProcess') {
        const sp = parseProcessLike(c, props.activityType === 'ErrorEventSubProcessTemplate' ? 'exception' : 'sub');
        sp.id = c.getAttribute('id');
        sp.name = (c.getAttribute('name') || '').trim();
        subProcesses.push(sp);
        continue;
      }
      const step = {
        id: c.getAttribute('id'), name: (c.getAttribute('name') || '').trim(), tag, props,
        kind: classify(tag, props), defaultFlow: c.getAttribute('default') || ''
      };
      if (step.kind === 'contentModifier' || step.kind === 'variables') {
        step.headers = parseTable(props.headerTable);
        step.properties = parseTable(props.propertyTable || props.variable);
      }
      elements[step.id] = step;
    }

    // orden: recorrido en profundidad desde los inicios
    const out = {};
    flows.forEach(f => (out[f.source] = out[f.source] || []).push(f));
    const starts = Object.values(elements).filter(s => ['start', 'timer'].includes(s.kind));
    const visited = new Set();
    const order = [];
    const walk = id => {
      if (visited.has(id) || !elements[id]) return;
      visited.add(id);
      order.push(elements[id]);
      const outs = (out[id] || []).slice();
      // el camino por defecto al final, para que las rutas con condición salgan antes
      const def = elements[id].defaultFlow;
      outs.sort((a, b) => (a.id === def) - (b.id === def));
      outs.forEach(f => walk(f.target));
    };
    starts.forEach(s => walk(s.id));
    Object.values(elements).forEach(s => { if (!visited.has(s.id)) { visited.add(s.id); order.push(s); } });

    order.forEach((s, i) => {
      s.index = i + 1;
      s.next = (out[s.id] || []).map(f => ({ ...f, isDefault: f.id === s.defaultFlow }));
    });

    return { kind, elements, steps: order, flows, subProcesses };
  }

  // ---------- diagrama ----------
  function parseDiagram(doc) {
    const shapes = {};
    const edges = [];
    for (const s of all(doc, 'BPMNShape')) {
      const b = kid(s, 'Bounds');
      if (!b) continue;
      shapes[s.getAttribute('bpmnElement')] = {
        x: +b.getAttribute('x'), y: +b.getAttribute('y'), w: +b.getAttribute('width'), h: +b.getAttribute('height')
      };
    }
    for (const e of all(doc, 'BPMNEdge')) {
      const pts = kids(e, 'waypoint').map(w => [+w.getAttribute('x'), +w.getAttribute('y')]);
      edges.push({ element: e.getAttribute('bpmnElement'), points: pts });
    }
    return { shapes, edges };
  }

  // ---------- iFlow ----------
  function parseIflow(files) {
    const iflwPath = Object.keys(files).find(p => p.endsWith('.iflw'));
    const doc = parseXml(files[iflwPath]);
    const manifest = files['META-INF/MANIFEST.MF'] ? parseManifest(files['META-INF/MANIFEST.MF']) : {};
    const meta = files['metainfo.prop'] ? parseProperties(files['metainfo.prop']) : [];
    const desc = (meta.find(m => m.key === 'description') || {}).value || '';

    const collab = all(doc, 'collaboration')[0];
    const participants = {};
    for (const p of all(doc, 'participant')) {
      participants[p.getAttribute('id')] = {
        id: p.getAttribute('id'), name: (p.getAttribute('name') || '').trim(),
        type: p.getAttribute('ifl:type') || iflProps(p, true)['ifl:type'] || '',
        processRef: p.getAttribute('processRef') || ''
      };
    }

    const processes = all(doc, 'process').map(pr => {
      const p = parseProcessLike(pr, 'main');
      p.id = pr.getAttribute('id');
      p.name = (pr.getAttribute('name') || '').trim();
      p.props = iflProps(pr);
      return p;
    });
    // el proceso principal es el que tiene un inicio enlazado a un adaptador sender, o el primero
    const allSteps = {};
    const addSteps = proc => {
      Object.values(proc.elements).forEach(s => { allSteps[s.id] = s; s.process = proc; });
      proc.subProcesses.forEach(addSteps);
    };
    processes.forEach(addSteps);

    const adapters = all(doc, 'messageFlow').map(m => {
      const props = iflProps(m);
      const src = m.getAttribute('sourceRef');
      const tgt = m.getAttribute('targetRef');
      const direction = props.direction || (participants[src] ? 'Sender' : 'Receiver');
      const partner = participants[direction === 'Sender' ? src : tgt];
      const step = allSteps[direction === 'Sender' ? tgt : src];
      const a = {
        id: m.getAttribute('id'), name: (m.getAttribute('name') || '').trim(),
        type: props.ComponentType || props.Name || m.getAttribute('name') || '?',
        direction, system: (partner && partner.name) || props.system || '', props,
        stepId: step ? step.id : '', stepName: step ? step.name : ''
      };
      if (step) (step.adapters = step.adapters || []).push(a);
      return a;
    });

    if (processes.length > 1) {
      // principal: el que no es "directCall" y tiene un inicio con adaptador o temporizador
      let mainIdx = processes.findIndex(p => p.props.processType !== 'directCall' &&
        p.steps.some(s => (s.kind === 'start' && s.adapters && s.adapters.length) || s.kind === 'timer'));
      if (mainIdx < 0) mainIdx = processes.findIndex(p => p.props.processType !== 'directCall');
      processes.forEach((p, i) => { p.kind = i === (mainIdx < 0 ? 0 : mainIdx) ? 'main' : 'local'; });
      processes.sort((a, b) => (a.kind !== 'main') - (b.kind !== 'main'));
    } else if (processes[0]) processes[0].kind = 'main';

    // parámetros externalizados
    const params = files['src/main/resources/parameters.prop']
      ? parseProperties(files['src/main/resources/parameters.prop']) : [];
    const paramDefs = {};
    if (files['src/main/resources/parameters.propdef']) {
      try {
        const pd = parseXml(files['src/main/resources/parameters.propdef']);
        for (const p of all(pd, 'parameter')) {
          const n = (kid(p, 'name') || {}).textContent;
          if (n) paramDefs[n] = { description: ((kid(p, 'description') || {}).textContent || '').trim(), type: ((kid(p, 'type') || {}).textContent || '') };
        }
      } catch (e) { /* propdef opcional */ }
    }
    const decode = v => v.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const paramList = params.map(p => ({ ...p, value: decode(p.value), ...(paramDefs[p.key] || {}) }));
    // parámetros declarados pero sin valor en .prop
    Object.keys(paramDefs).forEach(k => { if (!params.some(p => p.key === k)) paramList.push({ key: k, value: '', ...paramDefs[k] }); });

    const collabProps = collab ? iflProps(collab) : {};

    return {
      kind: 'iflow',
      id: manifest['Bundle-SymbolicName'] ? manifest['Bundle-SymbolicName'].split(';')[0].trim() : iflwPath.split('/').pop().replace('.iflw', ''),
      name: manifest['Bundle-Name'] || iflwPath.split('/').pop().replace('.iflw', ''),
      version: manifest['Bundle-Version'] || '',
      modified: manifest['Origin-ModifiedDate'] ? new Date(+manifest['Origin-ModifiedDate']) : null,
      description: desc,
      iflwPath,
      collabProps,
      participants: Object.values(participants),
      processes,
      allSteps,
      adapters,
      params: paramList,
      diagram: parseDiagram(doc),
      files
    };
  }

  // ---------- value mappings / script collections ----------
  function parseValueMapping(files, manifest) {
    const path = Object.keys(files).find(p => /value_mapping\.xml$/.test(p));
    const groups = [];
    if (path) {
      const doc = parseXml(files[path]);
      for (const g of all(doc, 'group')) {
        groups.push(all(g, 'entry').map(e => ({
          agency: ((kid(e, 'agency') || {}).textContent || '').trim(),
          schema: ((kid(e, 'schema') || {}).textContent || '').trim(),
          value: ((kid(e, 'value') || {}).textContent || '').trim()
        })));
      }
    }
    return { kind: 'valueMapping', id: manifest['Bundle-SymbolicName'] || path, name: manifest['Bundle-Name'] || 'Value Mapping', version: manifest['Bundle-Version'] || '', groups, files };
  }

  function parseScriptCollection(files, manifest) {
    return { kind: 'scriptCollection', id: (manifest['Bundle-SymbolicName'] || '').split(';')[0], name: manifest['Bundle-Name'] || 'Script Collection', version: manifest['Bundle-Version'] || '', files };
  }

  // ---------- metadatos de paquete (resources.cnt) ----------
  function tryJson(text) {
    const t = text.trim();
    try { return JSON.parse(t); } catch (e) { /* puede venir en base64 */ }
    try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s+/g, '')), c => c.charCodeAt(0)))); } catch (e) { return null; }
  }

  function readPackageMeta(entries) {
    const meta = { name: '', description: '', version: '', vendor: '', resources: {} };
    for (const e of entries) {
      if (!/(resources\.cnt|contentmetadata\.md)$/i.test(e.name)) continue;
      const json = tryJson(e.text());
      if (!json) continue;
      const walk = o => {
        if (Array.isArray(o)) return o.forEach(walk);
        if (!o || typeof o !== 'object') return;
        const rt = o.resourceType || o.ResourceType || '';
        if (/ContentPackage/i.test(rt) || ((o.TechnicalName || o.technicalName) && (o.ShortText || o.shortText))) {
          meta.name = meta.name || o.displayName || o.DisplayName || o.name || o.Name || o.TechnicalName || '';
          meta.description = meta.description || o.description || o.Description || o.ShortText || o.shortText || '';
          meta.version = meta.version || o.version || o.Version || '';
          meta.vendor = meta.vendor || o.vendor || o.Vendor || '';
        } else if (o.id && rt) {
          meta.resources[o.id] = { name: o.displayName || o.name || o.id, type: rt };
        }
        Object.values(o).forEach(v => typeof v === 'object' && walk(v));
      };
      walk(json);
      if (!meta.name && typeof json === 'object' && !Array.isArray(json)) {
        meta.name = json.displayName || json.name || json.technicalName || '';
        meta.description = meta.description || json.description || json.shortText || '';
      }
    }
    return meta;
  }

  // ---------- punto de entrada ----------
  async function parseZipFile(bytes, sourceName) {
    const entries = await IFD.zip.readZip(bytes);
    const textFiles = {};
    const nested = [];
    for (const e of entries) {
      if (IFD.zip.isZip(e.bytes)) nested.push(e);
      else if (!/\.(jar|png|jpg|gif|class)$/i.test(e.name)) textFiles[e.name] = e.text();
    }
    const manifest = textFiles['META-INF/MANIFEST.MF'] ? parseManifest(textFiles['META-INF/MANIFEST.MF']) : {};
    const bundleType = manifest['SAP-BundleType'] || '';

    if (Object.keys(textFiles).some(p => p.endsWith('.iflw'))) {
      return { artifacts: [parseIflow(textFiles)], pkg: null };
    }
    if (/ValueMapping/i.test(bundleType) || Object.keys(textFiles).some(p => /value_mapping\.xml$/.test(p))) {
      return { artifacts: [parseValueMapping(textFiles, manifest)], pkg: null };
    }
    if (/ScriptCollection/i.test(bundleType)) {
      return { artifacts: [parseScriptCollection(textFiles, manifest)], pkg: null };
    }
    if (nested.length) {
      // export de paquete: cada artefacto viene como zip anidado
      const pkg = readPackageMeta(entries);
      if (!pkg.name) pkg.name = sourceName.replace(/\.zip$/i, '');
      const artifacts = [];
      for (const n of nested) {
        try {
          const r = await parseZipFile(n.bytes, n.name);
          artifacts.push(...r.artifacts);
        } catch (err) {
          artifacts.push({ kind: 'error', name: n.name, error: err.message });
        }
      }
      return { artifacts, pkg };
    }
    throw new Error('No se encontró ningún iFlow (.iflw), Value Mapping ni paquete en ' + sourceName);
  }

  IFD.parser = { parseZipFile, parseXml, parseTable, parseProperties, kids, kid, all, iflProps, KIND_LABEL };
})(window.IFD = window.IFD || {});
