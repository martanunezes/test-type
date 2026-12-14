/*
 * Análisis automático: mapeos, scripts Groovy, XSLT, descripción de pasos y
 * hallazgos de calidad / seguridad. Todo se hace en local, sin IA ni red.
 */
(function (IFD) {
  'use strict';
  const { parseXml, kids, kid, all, KIND_LABEL } = IFD.parser;

  // ======================================================================
  //  Seguridad: detección de secretos
  // ======================================================================
  const SECRET_KEY = /(pass(word|wd)?|pwd|secret|token|api[-_]?key|private[-_]?key|client[-_]?secret|clave|contrase)/i;
  const NOT_SECRET_KEY = /(alias|credential[-_]?name|username|user[-_]?name|tokentype|usernametoken|logging)/i;

  function isSecretKey(key) { return SECRET_KEY.test(key) && !NOT_SECRET_KEY.test(key); }
  function isPlaceholder(v) { return /^\{\{[^}]+\}\}$/.test((v || '').trim()); }

  // ======================================================================
  //  Mapeos gráficos (.mmap)
  // ======================================================================
  function shortPath(p) {
    if (!p) return '';
    const parts = p.split('/').filter(Boolean).map(s => s.replace(/^[\w.-]+:/, ''));
    return parts.length > 1 ? parts.slice(1).join('/') : parts.join('/');
  }

  function bindings(brick) {
    const out = {};
    const b = kid(brick, 'bindings');
    for (const p of kids(b, 'param')) {
      const v = kid(p, 'value');
      if (!v) continue;
      const props = all(v, 'property');
      out[p.getAttribute('name')] = props.length
        ? props.map(x => [x.getAttribute('name'), x.textContent])
        : v.textContent;
    }
    return out;
  }

  function showConst(v) {
    if (v === '') return '""';
    if (!v.trim()) return '"' + '␣'.repeat(Math.min(v.length, 3)) + (v.length > 3 ? '×' + v.length : '') + '"';
    return '"' + v + '"';
  }

  const FN_LABEL = {
    concat: 'concatenar', substring: 'subcadena', toUpperCase: 'mayúsculas', toLowerCase: 'minúsculas',
    trim: 'quitar espacios', length: 'longitud', replaceString: 'reemplazar', add: 'sumar', sub: 'restar',
    mul: 'multiplicar', div: 'dividir', abs: 'valor absoluto', round: 'redondear', ceil: 'redondear arriba',
    floor: 'redondear abajo', FormatNum: 'formatear número', exists: 'existe', createIf: 'crear si',
    removeContexts: 'quitar contextos', splitByValue: 'separar por valor', collapseContexts: 'colapsar contextos',
    useOneAsMany: 'usar uno como muchos', sort: 'ordenar', sortByKey: 'ordenar por clave', mapWithDefault: 'con valor por defecto',
    currentDate: 'fecha actual', DateBefore: 'fecha anterior a', DateAfter: 'fecha posterior a', CompareDates: 'comparar fechas',
    formatByExample: 'formatear según ejemplo', index: 'índice', counter: 'contador', copyValue: 'copiar valor',
    getHeader: 'header', getProperty: 'property', and: 'Y', or: 'O', not: 'NO', stringEquals: '=', equalsA: '=',
    equalsS: '=', greater: '>', less: '<', ifWithoutElse: 'si', if: 'si', ifS: 'si', ifSWithoutElse: 'si',
    TransformDate: 'convertir fecha', valuemap: 'value mapping', FixValues: 'valores fijos'
  };

  function render(brick, ctx) {
    if (!brick) return '';
    const type = brick.getAttribute('type');
    if (type === 'Src') {
      const p = shortPath(brick.getAttribute('path'));
      ctx.sources.add(p);
      return p;
    }
    const fn = brick.getAttribute('fname') || '';
    const fns = brick.getAttribute('fns') || 'dflt';
    const args = kids(brick, 'arg').map(a => render(kid(a, 'brick'), ctx));
    const b = bindings(brick);
    ctx.functions.add(fn);

    switch (fn) {
      case 'const': ctx.consts++; return showConst(b.value || '');
      case 'getProperty': return 'property(' + (args[0] || '').replace(/"/g, '') + ')';
      case 'getHeader': return 'header(' + (args[0] || '').replace(/"/g, '') + ')';
      case 'stringEquals': case 'equalsA': case 'equalsS': return args[0] + ' = ' + args[1];
      case 'greater': return args[0] + ' > ' + args[1];
      case 'less': return args[0] + ' < ' + args[1];
      case 'not': return 'NO(' + args[0] + ')';
      case 'and': return '(' + args.join(' Y ') + ')';
      case 'or': return '(' + args.join(' O ') + ')';
      case 'ifWithoutElse': case 'ifSWithoutElse': return 'si [' + args[0] + '] → ' + args[1];
      case 'if': case 'ifS': return 'si [' + args[0] + '] → ' + args[1] + ' | si no → ' + args[2];
      case 'concat': return 'concat(' + args.join(', ') + (b.delimeter ? ', sep "' + b.delimeter + '"' : '') + ')';
      case 'substring': return 'substring(' + args[0] + ', ' + (b.start || 0) + ', ' + (b.count || '') + ')';
      case 'TransformDate': return 'fecha(' + args[0] + ': ' + (b.iform || '?') + ' → ' + (b.oform || '?') + ')';
      case 'mul': return args[0] + ' × ' + args[1];
      case 'add': return args[0] + ' + ' + args[1];
      case 'sub': return args[0] + ' − ' + args[1];
      case 'div': return args[0] + ' ÷ ' + args[1];
      case 'valuemap': {
        const vm = (b.agency1 || '?') + '.' + (b.schema1 || '?') + ' → ' + (b.agency2 || '?') + '.' + (b.schema2 || '?');
        ctx.valueMaps.add(vm);
        return 'VM[' + vm + '](' + args[0] + ')' + (b.vmdefault ? ' (def. "' + b.vmdefault + '")' : '');
      }
      case 'FixValues': {
        const table = Array.isArray(b.table) ? b.table : [];
        const id = 'Tabla ' + (ctx.fixTables.length + 1);
        ctx.fixTables.push({ id, rows: table, default: typeof b.vmdefault === 'string' ? b.vmdefault : '' });
        return 'valores fijos[' + id + '](' + args[0] + ')';
      }
      default: {
        const params = Object.entries(b).filter(([, v]) => typeof v === 'string' && v !== '')
          .map(([k, v]) => k + '=' + v);
        const label = fns !== 'dflt' ? 'UDF ' + fns + '.' + fn : fn;
        if (fns !== 'dflt') ctx.udfs.add(fns + '.' + fn);
        return label + '(' + args.concat(params).join(', ') + ')';
      }
    }
  }

  function classifyRule(expr, ctx) {
    if (ctx.functions.has('valuemap')) return 'Value mapping';
    if (ctx.functions.has('FixValues')) return 'Valores fijos';
    if (ctx.functions.has('ifWithoutElse') || ctx.functions.has('if') || ctx.functions.has('ifS')) return 'Condicional';
    if (ctx.functions.has('TransformDate')) return 'Fecha';
    if (ctx.functions.has('getProperty') || ctx.functions.has('getHeader')) return 'Property/Header';
    if (ctx.udfs.size) return 'UDF';
    if (ctx.sources.size === 0 && ctx.functions.has('const')) return 'Constante';
    if (ctx.sources.size === 1 && ctx.functions.size === 0) return 'Directo 1:1';
    return 'Transformación';
  }

  function analyzeMmap(text, fileName) {
    const doc = parseXml(text);
    const res = { file: fileName, name: fileName.split('/').pop().replace(/\.mmap$/, ''), source: '', target: '', funcLibs: [], rules: [], fixTables: [], valueMaps: [], udfs: [], stats: {} };
    for (const role of all(doc, 'lnkRole')) {
      const r = role.getAttribute('role');
      const elems = all(role, 'elem').map(e => e.textContent).filter(Boolean);
      if (r === 'SOURCE_IFR_MESS') res.source = elems[2] ? elems[2] + ' (' + elems[0] + ')' : elems[0] || '';
      if (r === 'TARGET_IFR_MESS') res.target = elems[2] ? elems[2] + ' (' + elems[0] + ')' : elems[0] || '';
      if (r === 'UsedFuncLib' && elems[0] && !res.funcLibs.includes(elems[0])) res.funcLibs.push(elems[0]);
    }
    const trafo = all(doc, 'transformation')[0];
    const fix = [];
    const vms = new Set();
    const udfs = new Set();
    for (const dst of kids(trafo, 'brick')) {
      if (dst.getAttribute('type') !== 'Dst') continue;
      const ctx = { sources: new Set(), functions: new Set(), valueMaps: vms, fixTables: fix, udfs, consts: 0 };
      const argBrick = kid(kid(dst, 'arg'), 'brick');
      const expr = argBrick ? render(argBrick, ctx) : '';
      ctx.functions.delete('const');
      if (ctx.consts) ctx.functions.add('const');
      res.rules.push({
        target: shortPath(dst.getAttribute('path')),
        expr: expr || '(sin asignar)',
        sources: Array.from(ctx.sources),
        type: argBrick ? classifyRule(expr, ctx) : 'Sin asignar'
      });
    }
    res.fixTables = fix;
    res.valueMaps = Array.from(vms);
    res.udfs = Array.from(udfs);
    const count = t => res.rules.filter(r => r.type === t).length;
    res.stats = {
      total: res.rules.length, direct: count('Directo 1:1'), constant: count('Constante'),
      conditional: count('Condicional'), valueMapping: count('Value mapping'), date: count('Fecha'),
      property: count('Property/Header'), other: count('Transformación') + count('UDF') + count('Valores fijos')
    };
    return res;
  }

  // ======================================================================
  //  XSLT
  // ======================================================================
  function analyzeXslt(text, fileName) {
    const res = { file: fileName, name: fileName.split('/').pop(), comments: [], templates: [], params: [], output: '' };
    res.comments = Array.from(text.matchAll(/<!--([\s\S]*?)-->/g)).map(m => m[1].replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    try {
      const doc = parseXml(text);
      for (const t of all(doc, 'template')) {
        let note = '';
        // comentario inmediatamente anterior a la plantilla
        let prev = t.previousSibling;
        while (prev && prev.nodeType === 3 && !prev.textContent.trim()) prev = prev.previousSibling;
        if (prev && prev.nodeType === 8) note = prev.textContent.replace(/\s*\n\s*/g, ' ').trim();
        const body = t.children.length === 0 ? 'elimina el nodo' : '';
        res.templates.push({ match: t.getAttribute('match') || '', name: t.getAttribute('name') || '', note: note || body });
      }
      const used = new Set(res.templates.map(t => t.note));
      res.comments = res.comments.filter(c => !used.has(c));
      res.params = all(doc, 'param').filter(p => p.parentNode === doc.documentElement).map(p => p.getAttribute('name'));
      const out = all(doc, 'output')[0];
      if (out) res.output = out.getAttribute('method') || '';
    } catch (e) { res.error = e.message; }
    return res;
  }

  // ======================================================================
  //  Groovy: análisis estático
  // ======================================================================
  function strArgs(code, re) {
    const out = new Set();
    for (const m of code.matchAll(re)) out.add(m[2] !== undefined ? m[2] : '(nombre dinámico)');
    return Array.from(out);
  }

  function analyzeGroovy(code, fileName) {
    const res = { file: fileName, name: fileName.split('/').pop(), lines: code.split('\n').length };
    // comentarios del autor
    const comments = [];
    for (const m of code.matchAll(/\/\*([\s\S]*?)\*\//g)) {
      m[1].split('\n').map(l => l.replace(/^\s*\*?\s?/, '').trim()).filter(Boolean).forEach(l => comments.push(l));
    }
    for (const line of code.split('\n')) {
      const m = line.match(/(?:^|[^:'"])\/\/\s?(.*)$/);
      if (m && m[1].trim() && !/^[-=*\/\s]+$/.test(m[1])) comments.push(m[1].trim());
    }
    res.comments = comments;

    const nm = '\\(\\s*(?:(["\'])((?:\\\\.|(?!\\1).)*?)\\1|[^)"\']+)';
    res.functions = Array.from(code.matchAll(/^\s*(?:def|public|private|static|String|Message|void|boolean|int|Map|List|Object)[\w<>,\s]*\s+(\w+)\s*\(([^)]*)\)\s*\{/gm))
      .map(m => m[1]).filter(n => !['if', 'for', 'while', 'switch', 'catch'].includes(n));
    res.readsProps = strArgs(code, new RegExp('\\.getProperty' + nm, 'g'));
    res.readsHeaders = strArgs(code, new RegExp('\\.getHeader' + nm, 'g'));
    res.writesProps = strArgs(code, new RegExp('\\.setProperty' + nm, 'g'));
    res.writesHeaders = strArgs(code, new RegExp('\\.setHeader' + nm, 'g'));
    res.readsBody = /getBody\s*\(/.test(code);
    res.writesBody = /setBody\s*\(/.test(code);
    res.readsAllProps = /getProperties\s*\(\s*\)/.test(code);
    res.readsAllHeaders = /getHeaders\s*\(\s*\)/.test(code);
    res.attachments = strArgs(code, new RegExp('addAttachmentAsString' + nm, 'g'));
    res.customHeaders = strArgs(code, new RegExp('addCustomHeaderProperty' + nm, 'g'));
    res.logs = /messageLogFactory|getMessageLog/.test(code);
    res.secureStore = /SecureStoreService|getUserCredential/.test(code);
    res.credentialAliases = strArgs(code, new RegExp('getUserCredential' + nm, 'g'));
    // alias definido como String credentialName = "X"
    for (const m of code.matchAll(/(?:credential\w*|alias\w*)\s*=\s*["']([^"']+)["']/gi)) {
      if (!res.credentialAliases.includes(m[1])) res.credentialAliases.push(m[1]);
    }
    res.credentialAliases = res.credentialAliases.filter(a => a !== '(nombre dinámico)' || res.credentialAliases.length === 1);
    res.valueMappingApi = /ValueMappingApi|getMappedValue/.test(code);
    res.parsers = ['XmlSlurper', 'XmlParser', 'JsonSlurper', 'JsonOutput', 'MarkupBuilder', 'StreamingMarkupBuilder', 'JsonBuilder', 'XmlUtil', 'DocumentBuilder']
      .filter(p => new RegExp('\\b' + p + '\\b').test(code));
    res.throws = Array.from(code.matchAll(/throw\s+new\s+(\w+)\s*\(\s*([^;]*?)\)\s*;?\s*$/gm))
      .map(m => m[1] + ': ' + m[2].replace(/\s+/g, ' ').trim());
    res.handlesException = /CamelExceptionCaught/.test(code);
    res.externalCalls = /HttpURLConnection|new\s+URL\s*\(|HttpClient|\.openConnection\(/.test(code);
    res.dataStore = /DataStoreService|getDataStore/.test(code);
    res.imports = Array.from(code.matchAll(/^\s*import\s+([\w.*]+)/gm)).map(m => m[1]);

    // ---- riesgos ----
    const risks = [];
    for (const m of code.matchAll(/["']?(password|passwd|pwd|secret|token|api[_-]?key|client[_-]?secret)["']?\s*[:=]\s*["']([^"'$]{3,})["']/gi)) {
      risks.push({ severity: 'alta', text: 'Posible credencial escrita en el código (' + m[1] + '). Debe moverse a Security Material.' });
    }
    if (/Authorization['"]?\s*,\s*['"](Basic|Bearer)\s+[A-Za-z0-9+/=._-]{8,}/.test(code)) {
      risks.push({ severity: 'alta', text: 'Cabecera Authorization con token literal en el código.' });
    }
    if (/-----BEGIN (RSA |EC )?PRIVATE KEY-----/.test(code)) {
      risks.push({ severity: 'alta', text: 'Clave privada incluida en el script.' });
    }
    const secretProps = res.writesProps.filter(isSecretKey);
    if (secretProps.length) {
      risks.push({ severity: 'media', text: 'Guarda credenciales en properties (' + secretProps.join(', ') + '). Cualquier paso que vuelque las properties al log (o un trace) las expondría.' });
    }
    if (res.logs && res.readsAllProps && res.attachments.length) {
      risks.push({ severity: 'media', text: 'Vuelca todas las properties al Message Processing Log. Si alguna contiene credenciales o datos personales, quedarán visibles en el monitor.' });
    }
    res.risks = risks;
    res.summary = summarizeGroovy(res);
    return res;
  }

  function list(arr) { return arr.map(x => '`' + x + '`').join(', '); }

  function summarizeGroovy(g) {
    const s = [];
    if (g.handlesException) s.push('Se ejecuta en el tratamiento de errores: recupera la excepción capturada (CamelExceptionCaught).');
    if (g.secureStore) s.push('Lee credenciales del Secure Store' + (g.credentialAliases.length ? ' (alias ' + list(g.credentialAliases) + ')' : '') + '.');
    if (g.readsBody) s.push('Lee el cuerpo del mensaje' + (g.parsers.length ? ' y lo procesa con ' + g.parsers.join(', ') : '') + '.');
    if (g.readsProps.length) s.push('Lee las properties ' + list(g.readsProps) + '.');
    if (g.readsHeaders.length) s.push('Lee los headers ' + list(g.readsHeaders) + '.');
    if (g.writesProps.length) s.push('Crea/modifica las properties ' + list(g.writesProps) + '.');
    if (g.writesHeaders.length) s.push('Crea/modifica los headers ' + list(g.writesHeaders) + '.');
    if (g.writesBody) s.push('Modifica el cuerpo del mensaje.');
    if (g.attachments.length) s.push('Añade adjuntos al log de monitorización: ' + list(g.attachments) + '.');
    if (g.customHeaders.length) s.push('Publica Custom Header Properties para búsqueda en el monitor: ' + list(g.customHeaders) + '.');
    if (g.valueMappingApi) s.push('Consulta Value Mappings mediante la API.');
    if (g.dataStore) s.push('Accede a un Data Store.');
    if (g.externalCalls) s.push('Realiza llamadas HTTP directas desde el script.');
    if (g.throws.length) s.push('Lanza excepción en caso de error: ' + g.throws.map(t => '«' + t + '»').join('; ') + '.');
    if (!s.length) s.push('Script sin operaciones reconocibles sobre el mensaje.');
    return s;
  }

  // ======================================================================
  //  Descripción de cada paso
  // ======================================================================
  function resolveParams(value, art) {
    if (!value) return value;
    return value.replace(/\{\{([^}]+)\}\}/g, (all0, k) => {
      const p = art.params.find(x => x.key === k);
      return p ? all0 + ' = ' + (isSecretKey(k) ? '••••••' : (p.value || '(vacío)')) : all0;
    });
  }

  const SOURCE_TYPE = { constant: 'Constante', expression: 'Expresión', header: 'Header', property: 'Property', xpath: 'XPath', global: 'Variable global', local: 'Variable local', externalParameter: 'Parámetro' };

  function describeStep(step, art) {
    const p = step.props;
    const d = { label: KIND_LABEL[step.kind] || p.activityType || step.tag, summary: '', details: [], tables: [] };
    const res = art.analysis;
    switch (step.kind) {
      case 'start':
        if (step.adapters && step.adapters.length) d.summary = 'Recibe el mensaje desde ' + step.adapters.map(a => a.system + ' (' + a.type + ')').join(', ') + '.';
        else if (step.process && step.process.kind === 'exception') d.summary = 'Se activa cuando falla cualquier paso del proceso principal.';
        else if (step.process && step.process.kind === 'local') d.summary = 'Inicio del proceso local (se invoca con un Process Call).';
        else d.summary = 'Inicio del proceso.';
        break;
      case 'timer':
        d.summary = 'Arranque planificado (temporizador).';
        if (p.scheduleKey) d.details.push(['Planificación', p.scheduleKey]);
        break;
      case 'end': d.summary = 'Fin del proceso' + (step.process && step.process.kind === 'exception' ? ' de error.' : '.'); break;
      case 'errorEnd': d.summary = 'Termina el proceso en error (el mensaje queda como Failed).'; break;
      case 'escalationEnd': d.summary = 'Termina el proceso con estado Escalated.'; break;
      case 'contentModifier': {
        const parts = [];
        if (step.headers.length) parts.push(step.headers.length + ' header(s)');
        if (step.properties.length) parts.push(step.properties.length + ' property(s)');
        if (p.wrapContent) parts.push('cuerpo del mensaje');
        d.summary = parts.length ? 'Define ' + parts.join(', ') + '.' : 'Content Modifier sin cambios definidos.';
        const mk = (rows, title) => rows.length && d.tables.push({
          title, head: ['Acción', 'Nombre', 'Tipo', 'Valor', 'Por defecto'],
          rows: rows.map(r => [r.Action || 'Create', r.Name || '', SOURCE_TYPE[r.Type] || r.Type || '',
            isSecretKey(r.Name || '') && !isPlaceholder(r.Value) && !/\$\{/.test(r.Value || '') ? '••••••' : resolveParams(r.Value || '', art),
            r.Default || ''])
        });
        mk(step.headers, 'Headers');
        mk(step.properties, 'Properties');
        if (p.wrapContent) d.body = { type: p.bodyType || 'expression', content: p.wrapContent };
        break;
      }
      case 'variables':
        d.summary = 'Escribe variables.';
        if (step.properties.length) d.tables.push({ title: 'Variables', head: ['Nombre', 'Tipo', 'Valor', 'Global'], rows: step.properties.map(r => [r.Name, SOURCE_TYPE[r.Type] || r.Type, r.Value, r.Global || '']) });
        break;
      case 'script': {
        const file = p.script || '';
        d.details.push(['Script', file + (p.scriptFunction ? ' → ' + p.scriptFunction + '()' : '')]);
        if (p.scriptBundleId) {
          d.details.push(['Script Collection', p.scriptBundleId]);
          const g = res.scripts[p.scriptBundleId + '/' + file];
          d.summary = g ? g.summary.join(' ')
            : 'Ejecuta `' + file + '` de la Script Collection `' + p.scriptBundleId + '` (no incluida en el export del iFlow; cárgala junto al iFlow para documentarla).';
          if (g) d.scriptRef = p.scriptBundleId + '/' + file;
        } else {
          const g = res.scripts[file];
          d.summary = g ? g.summary.join(' ') : 'Ejecuta el script `' + file + '` (no encontrado en el export).';
          d.scriptRef = file;
        }
        break;
      }
      case 'mapping': {
        const sub = p.subActivityType || p.mappingType || '';
        const name = p.mappingname || '';
        if (/XSLT/i.test(sub) || /\.xsl/.test(p.mappinguri || '')) {
          d.label = 'Mapeo XSLT';
          const x = Object.values(res.xslts).find(m => m.name.replace(/\.xslt?$/, '') === name);
          d.summary = 'Transforma el mensaje con la XSLT `' + name + '`.' + (x && x.comments[0] ? ' ' + x.comments[0] : '');
          d.mappingRef = x ? x.file : '';
        } else if (/Operation/i.test(sub)) {
          d.label = 'Operation Mapping';
          d.summary = 'Ejecuta el Operation Mapping `' + name + '`.';
        } else {
          d.label = 'Message Mapping';
          const m = Object.values(res.mappings).find(x => x.name === name);
          d.summary = 'Transforma el mensaje con el Message Mapping `' + name + '`' +
            (m ? ': ' + (m.source || '?') + ' → ' + (m.target || '?') + ' (' + m.stats.total + ' reglas)' : '') + '.';
          d.mappingRef = m ? m.file : '';
        }
        if (p.mappingReference === 'dynamic' || /\$\{/.test(p.mappinguri || '')) d.details.push(['Referencia', 'Dinámica: ' + (p.mappinguri || '')]);
        if (p.mappingoutputformat) d.details.push(['Formato de salida', p.mappingoutputformat]);
        break;
      }
      case 'router': {
        d.summary = 'Decide la ruta según ' + (step.next.length) + ' condición(es).';
        d.tables.push({
          title: 'Rutas', head: ['Ruta', 'Condición', 'Tipo', 'Va a'],
          rows: step.next.map(f => [f.name || '(sin nombre)', f.isDefault ? 'Ruta por defecto (si no se cumple ninguna otra)' : (f.condition || '(sin condición)'),
            f.isDefault ? '' : f.expressionType === 'XML' ? 'XPath' : f.expressionType === 'NonXML' ? 'Expresión' : f.expressionType,
            (art.allSteps[f.target] || {}).name || f.target])
        });
        if (p.throwException === 'true') d.details.push(['Sin coincidencia', 'Lanza excepción']);
        break;
      }
      case 'multicast':
        d.summary = (p.subActivityType === 'sequential' ? 'Multicast secuencial' : 'Multicast en paralelo') + ': envía una copia del mensaje a ' + step.next.length + ' ramas (' + step.next.map(f => f.name || (art.allSteps[f.target] || {}).name).join(', ') + ').';
        break;
      case 'join': d.summary = 'Une las ramas del multicast.'; break;
      case 'gather': d.summary = 'Agrupa los mensajes de las ramas/splits' + (p.aggregationAlgorithm ? ' (' + p.aggregationAlgorithm + ')' : '') + '.'; break;
      case 'requestReply': case 'send': {
        const a = (step.adapters || [])[0];
        d.summary = (step.kind === 'send' ? 'Envía el mensaje (sin esperar respuesta) a ' : 'Llama de forma síncrona a ') +
          (a ? a.system + ' mediante ' + a.type : 'un sistema receptor') + '.';
        break;
      }
      case 'processCall': d.summary = 'Llama al proceso local `' + (p.processId ? (art.processes.find(x => x.id === p.processId) || {}).name || p.processId : '?') + '`.'; break;
      case 'idempotent': d.summary = 'Control de duplicados: ejecuta el subproceso solo una vez por ID de mensaje' + (p.messageId ? ' (`' + p.messageId + '`)' : '') + '.'; break;
      case 'dataStore': {
        const op = { put: 'Guarda', get: 'Lee', delete: 'Borra', select: 'Selecciona' }[p.operation] || p.operation;
        d.summary = op + ' el mensaje en el Data Store `' + (p.storageName || '?') + '`.';
        if (p.storageName) d.details.push(['Data Store', p.storageName]);
        if (p.visibility) d.details.push(['Visibilidad', p.visibility === 'global' ? 'Global (compartido entre iFlows)' : 'Local del iFlow']);
        if (p.messageId) d.details.push(['Entry ID', p.messageId]);
        if (p.expire) d.details.push(['Caducidad', p.expire + ' días']);
        if (p.alert) d.details.push(['Alerta', p.alert + ' días']);
        if (p.encrypt) d.details.push(['Cifrado', p.encrypt === 'true' ? 'Sí' : 'No']);
        if (p.includeMessageHeaders) d.details.push(['Incluye headers', p.includeMessageHeaders === 'true' ? 'Sí' : 'No']);
        if (p.override) d.details.push(['Sobrescribir', p.override === 'true' ? 'Sí' : 'No']);
        break;
      }
      case 'splitter': d.summary = 'Divide el mensaje' + (p.splitExprValue ? ' por `' + p.splitExprValue + '`' : '') + (p.splitType ? ' (' + p.splitType + ')' : '') + '.'; break;
      case 'xmlModifier': {
        const ch = [];
        if (p.removeXmlDeclaration === '1') ch.push('quita la declaración XML');
        if (p.removeExternalDTDs === '1') ch.push('elimina DTDs externos');
        if (p.xmlCharacterHandling && p.xmlCharacterHandling !== 'none') ch.push('tratamiento de caracteres: ' + p.xmlCharacterHandling);
        d.summary = ch.length ? 'XML Modifier: ' + ch.join(', ') + '.' : 'XML Modifier sin cambios activos.';
        break;
      }
      case 'filter': d.summary = 'Filtra el mensaje con la expresión `' + (p.xpathExpression || '?') + '`.'; break;
      case 'converter': d.summary = 'Convierte el formato del mensaje (' + (p.activityType || '') + ').'; break;
      case 'encoder': case 'decoder': d.summary = (step.kind === 'encoder' ? 'Codifica' : 'Decodifica') + ' el mensaje' + (p.encoderType ? ' (' + p.encoderType + ')' : '') + '.'; break;
      case 'contentEnricher': d.summary = 'Enriquece el mensaje con la respuesta de otro sistema.'; break;
      case 'validator': d.summary = 'Valida el mensaje contra un esquema.'; break;
      case 'persist': d.summary = 'Guarda una copia del mensaje en el monitor (Persist).'; break;
      case 'security': d.summary = 'Paso de seguridad (' + (p.activityType || '') + ').'; break;
      default: d.summary = (p.activityType || step.tag) + '.';
    }
    // propiedades no tratadas: se muestran como detalle técnico
    const shown = new Set(['activityType', 'subActivityType', 'headerTable', 'propertyTable', 'wrapContent', 'bodyType', 'script',
      'scriptBundleId', 'scriptFunction', 'mappinguri', 'mappingname', 'mappingpath', 'mappingType', 'mappingReference', 'mappingSource',
      'mappingoutputformat', 'storageName', 'visibility', 'messageId', 'expire', 'alert', 'encrypt', 'includeMessageHeaders', 'override', 'operation',
      'throwException', 'removeXmlDeclaration', 'removeExternalDTDs', 'xmlCharacterHandling', 'variable']);
    d.extra = Object.entries(p).filter(([k]) => !shown.has(k)).map(([k, v]) => [k, resolveParams(v, art)]);
    return d;
  }

  // ======================================================================
  //  Hallazgos de calidad y seguridad
  // ======================================================================
  function findings(art) {
    const f = [];
    const add = (severity, category, text, where) => f.push({ severity, category, text, where: where || '' });
    const res = art.analysis;

    // parámetros con secretos en claro
    for (const p of art.params) {
      if (isSecretKey(p.key) && p.value && !isPlaceholder(p.value)) {
        add('alta', 'Seguridad', 'El parámetro externalizado `' + p.key + '` contiene una credencial en texto plano. Cualquiera con acceso de lectura al iFlow o a su export la ve. Usar un User Credential en Security Material y referenciar el alias.', 'parameters.prop');
      }
    }
    // scripts
    for (const g of Object.values(res.scripts)) g.risks.forEach(r => add(r.severity, 'Seguridad', r.text, g.name));

    // endpoints sin TLS
    for (const a of art.adapters) {
      for (const k of ['address', 'httpAddressWithoutQuery', 'url', 'Address']) {
        const v = resolveParams(a.props[k] || '', art);
        const m = v.match(/http:\/\/[^\s]+/);
        if (!m) continue;
        if (a.props.proxyType === 'sapcc' || a.props.proxyType === 'onPremise') {
          add('info', 'Seguridad', 'El adaptador ' + a.type + ' hacia ' + a.system + ' usa HTTP sin TLS, a través de Cloud Connector (tráfico interno).', a.stepName || a.name);
        } else {
          add('media', 'Seguridad', 'El adaptador ' + a.type + ' hacia ' + a.system + ' usa HTTP sin TLS y sin Cloud Connector (proxy "' + (a.props.proxyType || 'default') + '"). Comprobar si el tráfico sale por Internet sin cifrar.', a.stepName || a.name);
        }
      }
    }
    // Data stores sin cifrar
    Object.values(art.allSteps).filter(s => s.kind === 'dataStore' && s.props.encrypt === 'false')
      .forEach(s => add('media', 'Seguridad', 'El Data Store `' + s.props.storageName + '` guarda los mensajes sin cifrar.', s.name));

    // sender sin autenticación
    art.adapters.filter(a => a.direction === 'Sender' && /none/i.test(a.props.senderAuthType || ''))
      .forEach(a => add('alta', 'Seguridad', 'El adaptador sender ' + a.type + ' no exige autenticación.', a.name));

    // tratamiento de errores
    const main = art.processes.find(p => p.kind === 'main');
    if (main && !main.subProcesses.some(s => s.kind === 'exception')) {
      add('media', 'Robustez', 'El proceso principal no tiene Exception Subprocess: los errores no se registran ni se notifican de forma controlada.', main.name);
    }

    // recursos referenciados que faltan
    const fileNames = Object.keys(art.files).map(p => p.split('/').pop());
    for (const s of Object.values(art.allSteps)) {
      if (s.kind === 'script' && s.props.script) {
        if (s.props.scriptBundleId && res.scripts[s.props.scriptBundleId + '/' + s.props.script]) continue;
        if (s.props.scriptBundleId) add('info', 'Dependencias', 'Usa `' + s.props.script + '` de la Script Collection `' + s.props.scriptBundleId + '`, que debe estar desplegada. Carga el export de la colección (o del paquete) para documentar su código.', s.name);
        else if (!fileNames.includes(s.props.script)) add('alta', 'Dependencias', 'El script `' + s.props.script + '` no está en el export del iFlow.', s.name);
      }
    }
    const missingLibs = {};
    for (const m of Object.values(res.mappings)) {
      m.funcLibs.filter(l => !fileNames.includes(l)).forEach(l => (missingLibs[l] = missingLibs[l] || []).push(m.name));
    }
    Object.entries(missingLibs).forEach(([l, ms]) => add('media', 'Dependencias', 'La librería de funciones `' + l + '` no está en el export, y la declara' +
      (ms.length > 1 ? 'n los mapeos ' : ' el mapeo ') + ms.map(x => '`' + x + '`').join(', ') + '. Si alguna regla la usa, el mapeo fallará al desplegar.', ms.join(', ')));

    // recursos no usados
    const iflw = art.files[art.iflwPath] || '';
    const otherTexts = Object.entries(art.files).filter(([p]) => /\.(mmap|xsl|xslt|groovy|gsh)$/.test(p));
    for (const path of Object.keys(art.files)) {
      if (!/src\/main\/resources\/(mapping|script|xsd|wsdl|json|edmx)\//.test(path)) continue;
      const base = path.split('/').pop();
      const stem = base.replace(/\.[^.]+$/, '');
      const used = iflw.includes(base) || iflw.includes('/' + stem + '<') || iflw.includes(stem + '</value>') ||
        otherTexts.some(([p, t]) => p !== path && t.includes(base));
      if (!used) add('baja', 'Limpieza', 'El recurso `' + base + '` no se usa en ningún paso del iFlow. Valorar eliminarlo para no confundir.', path.replace('src/main/resources/', ''));
    }

    // nombres
    const DEFAULT_NAME = /^(content modifier|groovy script|script|message mapping|xslt mapping|mapping|router|xml modifier|request reply|filter|general splitter|iterating splitter|gather|join|parallel multicast|sequential multicast|process call|write variables|data store operations?)\s*\d*$/i;
    for (const s of Object.values(art.allSteps)) {
      if (DEFAULT_NAME.test(s.name)) add('baja', 'Nomenclatura', 'El paso `' + s.name + '` mantiene el nombre por defecto. Un nombre descriptivo facilita el soporte.', s.name);
      if (/\b(prueba|pruebas|test|tmp|borrar)\b/i.test(s.name)) add('baja', 'Nomenclatura', 'El paso `' + s.name + '` parece de pruebas. Confirmar si debe seguir en el flujo productivo.', s.name);
    }
    // parámetros vacíos
    const empty = art.params.filter(p => !p.value).map(p => p.key);
    if (empty.length) add('info', 'Configuración', 'Parámetros externalizados sin valor: ' + empty.map(k => '`' + k + '`').join(', ') + '.', 'parameters.prop');

    // agrupar hallazgos con el mismo texto (p. ej. el mismo riesgo en varios scripts)
    const merged = [];
    for (const x of f) {
      const same = merged.find(y => y.severity === x.severity && y.text === x.text);
      if (same) { if (x.where && !same.where.split(', ').includes(x.where)) same.where += (same.where ? ', ' : '') + x.where; }
      else merged.push({ ...x });
    }
    const order = { alta: 0, media: 1, baja: 2, info: 3 };
    return merged.sort((a, b) => order[a.severity] - order[b.severity]);
  }

  // ======================================================================
  //  Análisis completo de un iFlow
  // ======================================================================
  /**
   * @param art iFlow parseado
   * @param collections Script Collections cargadas ({ id, files }) para resolver scripts externos
   */
  function analyzeIflow(art, collections) {
    const res = { mappings: {}, xslts: {}, scripts: {}, errors: [] };
    art.analysis = res;
    for (const [path, text] of Object.entries(art.files)) {
      try {
        if (/\.mmap$/.test(path)) res.mappings[path] = analyzeMmap(text, path);
        else if (/\.xslt?$/.test(path)) res.xslts[path] = analyzeXslt(text, path);
        else if (/\.(groovy|gsh)$/.test(path)) res.scripts[path.split('/').pop()] = analyzeGroovy(text, path);
      } catch (e) { res.errors.push(path + ': ' + e.message); }
    }
    // scripts de Script Collections cargadas en la misma sesión
    for (const s of Object.values(art.allSteps)) {
      const bundle = s.props.scriptBundleId;
      if (!bundle || !s.props.script) continue;
      const col = (collections || []).find(c => c.id === bundle || c.name === bundle);
      if (!col) continue;
      const path = Object.keys(col.files).find(p => p.split('/').pop() === s.props.script);
      if (!path) continue;
      const key = bundle + '/' + s.props.script;
      if (!res.scripts[key]) {
        res.scripts[key] = analyzeGroovy(col.files[path], path);
        res.scripts[key].collection = bundle;
        res.scripts[key].code = col.files[path];
      }
    }
    Object.values(art.allSteps).forEach(s => { s.desc = describeStep(s, art); });

    // resumen para el paquete
    const senders = art.adapters.filter(a => a.direction === 'Sender');
    const receivers = art.adapters.filter(a => a.direction === 'Receiver');
    res.senders = senders;
    res.receivers = receivers;
    res.credentialAliases = Array.from(new Set([
      ...art.adapters.map(a => a.props.credentialName).filter(Boolean).map(v => resolveParams(v, art).replace(/^\{\{[^}]+\}\} = /, '')),
      ...Object.values(res.scripts).flatMap(g => g.credentialAliases)
    ].filter(v => v && !/^\{\{/.test(v))));
    res.scriptCollections = Array.from(new Set(Object.values(art.allSteps).map(s => s.props.scriptBundleId).filter(Boolean)));
    res.dataStores = Array.from(new Set(Object.values(art.allSteps).filter(s => s.kind === 'dataStore').map(s => s.props.storageName)));
    res.valueMaps = Array.from(new Set(Object.values(res.mappings).flatMap(m => m.valueMaps)));
    res.userRoles = Array.from(new Set(senders.map(a => a.props.userRole).filter(Boolean)));
    res.findings = findings(art);
    return art;
  }

  IFD.analysis = { analyzeIflow, analyzeGroovy, analyzeMmap, analyzeXslt, isSecretKey, isPlaceholder, resolveParams };
})(window.IFD = window.IFD || {});
