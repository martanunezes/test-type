/*
 * Exportación a PowerPoint con el formato de ficha de interfaz:
 *   título · emisor → Integration Suite → receptor (protocolo en cada flecha)
 *   · Módulo responsable · descripción · Prueba
 * Si el usuario carga su plantilla .pptx/.potx se reutilizan su patrón, layouts y tema
 * (logo, fondo y fuentes corporativas); si no, se genera una presentación neutra.
 * Todo en local y sin librerías.
 */
(function (IFD) {
  'use strict';

  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const CT_SLIDE = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';
  const EMU = 914400; // por pulgada
  const x = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ======================================================================
  //  Dibujo (coordenadas en pulgadas sobre un lienzo de 13,333 × 7,5)
  // ======================================================================
  function canvas(cx, cy) {
    const sx = cx / (13.333 * EMU), sy = cy / (7.5 * EMU);
    let id = 2;
    const shapes = [];
    const X = v => Math.round(v * EMU * sx), Y = v => Math.round(v * EMU * sy);

    function runs(parts, base) {
      return parts.map(p => {
        const o = { ...base, ...(typeof p === 'string' ? {} : p) };
        const t = typeof p === 'string' ? p : p.t;
        return `<a:r><a:rPr lang="es-ES" sz="${Math.round((o.sz || 11) * 100)}"${o.b ? ' b="1"' : ''}${o.i ? ' i="1"' : ''} dirty="0">` +
          `<a:solidFill><a:srgbClr val="${o.color || '1D2433'}"/></a:solidFill>${o.mono ? '<a:latin typeface="Consolas"/><a:cs typeface="Consolas"/>' : ''}</a:rPr><a:t>${x(t)}</a:t></a:r>`;
      }).join('');
    }
    /** paras: [[parte, parte...], ...] o string */
    function text(l, t, w, h, paras, o) {
      o = o || {};
      const ps = (typeof paras === 'string' ? [[paras]] : paras).map(pr =>
        `<a:p><a:pPr algn="${o.align || 'l'}"${o.spaceAfter ? '' : ''}>${o.spaceAfter ? `<a:spcAft><a:spcPts val="${o.spaceAfter * 100}"/></a:spcAft>` : ''}</a:pPr>${runs(pr, o)}<a:endParaRPr lang="es-ES" sz="${Math.round((o.sz || 11) * 100)}" dirty="0"/></a:p>`).join('');
      const geom = o.box ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${o.radius || 12000}"/></a:avLst></a:prstGeom><a:solidFill><a:srgbClr val="${o.fill || 'F5F5F5'}"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="${o.line || '404040'}"/></a:solidFill></a:ln>`
        : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>';
      const ins = o.box ? 91440 : 0;
      shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${x(o.name || 'Texto')}"/><p:cNvSpPr${o.box ? '' : ' txBox="1"'}/><p:nvPr/></p:nvSpPr>` +
        `<p:spPr><a:xfrm><a:off x="${X(l)}" y="${Y(t)}"/><a:ext cx="${X(w)}" cy="${Y(h)}"/></a:xfrm>${geom}</p:spPr>` +
        `<p:txBody><a:bodyPr wrap="square" lIns="${ins}" tIns="${ins / 2}" rIns="${ins}" bIns="${ins / 2}" anchor="${o.anchor || 't'}" rtlCol="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>${ps}</p:txBody></p:sp>`);
    }
    /** flecha horizontal de x1 a x2 (x2 < x1 = hacia la izquierda) */
    function arrow(x1, x2, y, o) {
      o = o || {};
      const left = Math.min(x1, x2), flip = x2 < x1;
      shapes.push(`<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id++}" name="${x(o.name || 'Flecha')}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>` +
        `<p:spPr><a:xfrm${flip ? ' flipH="1"' : ''}><a:off x="${X(left)}" y="${Y(y)}"/><a:ext cx="${X(Math.abs(x2 - x1))}" cy="0"/></a:xfrm><a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom>` +
        `<a:ln w="${o.w || 12700}"><a:solidFill><a:srgbClr val="${o.color || '1D2433'}"/></a:solidFill>${o.dash ? '<a:prstDash val="dash"/>' : ''}<a:tailEnd type="triangle" w="med" len="med"/></a:ln></p:spPr></p:cxnSp>`);
    }
    function xml() {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
        shapes.join('') + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
    }
    return { text, arrow, xml };
  }

  // ======================================================================
  //  Contenido de las fichas
  // ======================================================================
  const PROTO = { SOAP: 'SOAP XML', IDOC: 'IDOC', HTTPS: 'HTTPS', HTTP: 'HTTP', OData: 'OData', ODATA: 'OData', RFC: 'RFC', JDBC: 'JDBC', SFTP: 'SFTP', FTP: 'FTP', Mail: 'Mail', ProcessDirect: 'ProcessDirect', JMS: 'JMS', AS2: 'AS2', AMQP: 'AMQP', SuccessFactors: 'SuccessFactors', XI: 'XI' };
  const proto = a => PROTO[a.type] || a.type || '';
  const isSync = (art, a) => a.direction === 'Sender'
    ? /RequestReply/i.test(a.props.messageExchangePattern || '') || a.type === 'HTTPS' || a.type === 'HTTP'
    : art.allSteps[a.stepId] && art.allSteps[a.stepId].kind === 'requestReply';

  function plain(t) { return String(t || '').replace(/\*\*|`/g, ''); }
  function clip(t, n) { t = plain(t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; }

  function flowSlide(c, art, ann, page, pages) {
    const a = art.analysis;
    const title = (art.name + (pages > 1 ? ' (' + page + '/' + pages + ')' : ''));
    c.text(0.6, 0.18, 10.4, 0.5, [[{ t: title, b: true }]], { sz: 20, align: 'ctr', name: 'Título' });

    const senders = a.senders.length ? a.senders : [{ system: Object.values(art.allSteps).some(s => s.kind === 'timer') ? 'Temporizador' : '—', type: '', props: {}, direction: 'Sender' }];
    const receivers = a.receivers.length ? a.receivers : [{ system: '—', type: '', props: {}, direction: 'Receiver' }];
    // una fila por receptor (máximo 2; el resto se agrupa en la segunda)
    const rows = receivers.length <= 2 ? receivers.map(r => [r]) : [[receivers[0]], receivers.slice(1)];
    const snd = senders[0];
    const L = { x: 0.6, w: 1.55 }, C = { x: 5.75, w: 1.0 }, R = { x: 9.85, w: 1.65 };
    rows.forEach((recv, i) => {
      const top = 1.0 + i * 1.75;
      const label = i === 0 ? (rows.length > 1 ? 'Hacia ' + recv.map(r => r.system).join(', ') : art.name) : 'Hacia ' + recv.map(r => r.system).join(', ');
      c.text(0.6, top, 9, 0.3, [[{ t: label, b: true, mono: true }]], { sz: 11, name: 'Flujo' });
      const by = top + 0.36, bh = 0.95, mid = by + bh / 2;
      c.text(L.x, by, L.w, bh, [[{ t: senders.map(s => s.system).join(', '), b: true }]], { box: true, align: 'ctr', anchor: 'ctr', sz: 11, name: 'Emisor' });
      c.text(C.x, by - 0.05, C.w, bh + 0.1, [[{ t: 'Integration Suite', b: true, color: '0A6ED1' }]], { box: true, align: 'ctr', anchor: 'ctr', sz: 9, name: 'Integration Suite' });
      c.text(R.x, by, R.w, bh, [[{ t: recv.map(r => r.system).join(', '), b: true }]], { box: true, align: 'ctr', anchor: 'ctr', sz: 11, name: 'Receptor' });
      const syncIn = isSync(art, snd), syncOut = recv.some(r => isSync(art, r));
      c.arrow(L.x + L.w, C.x, mid - 0.13);
      c.text(L.x + L.w + 0.35, mid - 0.45, 2.6, 0.28, [[proto(snd)]], { sz: 9, name: 'Protocolo entrada' });
      c.arrow(C.x + C.w, R.x, mid - 0.13);
      c.text(R.x - 1.6, mid - 0.45, 1.5, 0.28, [[recv.map(proto).filter(Boolean).filter((v, k, arr) => arr.indexOf(v) === k).join(' / ')]], { sz: 9, align: 'r', name: 'Protocolo salida' });
      if (syncOut) c.arrow(R.x, C.x + C.w, mid + 0.13, { dash: true, name: 'Respuesta' });
      if (syncIn) c.arrow(C.x, L.x + L.w, mid + 0.13, { dash: true, name: 'Respuesta' });
    });

    const by = rows.length > 1 ? 4.75 : 3.1;
    const mod = ann.module || ((art.name.match(/\s([A-Z]{2,4}(?:\/[A-Z]{2,4})?)$/) || [])[1]) || '—';
    c.text(0.6, by, 9.6, 0.3, [[{ t: 'Módulo responsable: ', b: true }, mod + (ann.gxp && ann.gxp !== 'No' ? '   ·   GxP: ' + ann.gxp : '') + (ann.volume ? '   ·   Volumetría: ' + clip(ann.volume, 60) : '')]], { sz: 10, name: 'Módulo' });
    const desc = [ann.purpose, ann.why].filter(x0 => x0 && x0.trim()).map(t => clip(t, 420));
    const paras = (desc.length ? desc : [clip(IFD.docgen.autoSummary(art, { endpoints: false }).join(' '), 520)]).map(t => [t]);
    c.text(0.6, by + 0.38, 9.6, 1.25, paras, { sz: 10, spaceAfter: 4, name: 'Descripción' });
    c.text(0.6, by + 1.8, 9.6, 0.35, [[{ t: 'Prueba: ', b: true }, clip(ann.test || '', 200) || '—']], { sz: 10, name: 'Prueba' });
    return c.xml();
  }

  function indexSlide(c, flows, annAll, pkgName) {
    c.text(0.6, 0.18, 10.4, 0.5, [[{ t: 'INTERFASES · ' + pkgName, b: true }]], { sz: 20, align: 'ctr', name: 'Título' });
    const paras = flows.map(f => {
      const ann = (annAll.flows || {})[f.id] || {};
      const s = f.analysis.senders.map(a => a.system).join(', ') || '—';
      const r = f.analysis.receivers.map(a => a.system).join(', ') || '—';
      return [{ t: f.name, b: true }, { t: '   ' + s + ' → ' + r + (ann.module ? '   ·   ' + ann.module : ''), color: '45526A' }];
    });
    const h = Math.min(5.6, 0.5 + flows.length * 0.42);
    c.text(0.9, 1.1, 9.4, h, paras, { box: true, fill: 'F7F7F7', line: '7F7F7F', radius: 8000, sz: flows.length > 10 ? 10 : 12, spaceAfter: 6, anchor: 'ctr', name: 'Índice' });
    return c.xml();
  }

  // ======================================================================
  //  Presentación base neutra (sin plantilla)
  // ======================================================================
  const THEME = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="iFlow Doc"><a:themeElements>
<a:clrScheme name="iFlow Doc"><a:dk1><a:srgbClr val="1D2433"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="0A4F96"/></a:dk2><a:lt2><a:srgbClr val="EEF1F6"/></a:lt2>
<a:accent1><a:srgbClr val="0A6ED1"/></a:accent1><a:accent2><a:srgbClr val="0F7B6C"/></a:accent2><a:accent3><a:srgbClr val="8A3FFC"/></a:accent3><a:accent4><a:srgbClr val="E67E22"/></a:accent4><a:accent5><a:srgbClr val="C0392B"/></a:accent5><a:accent6><a:srgbClr val="5B6B7A"/></a:accent6>
<a:hlink><a:srgbClr val="0A6ED1"/></a:hlink><a:folHlink><a:srgbClr val="8A3FFC"/></a:folHlink></a:clrScheme>
<a:fontScheme name="iFlow Doc"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
<a:fmtScheme name="iFlow Doc"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

  function basePackage() {
    const grp = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
    const files = {
      '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
        '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
        '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
        '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/></Types>',
      '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${RT}officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
      'ppt/presentation.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
      'ppt/_rels/presentation.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${RT}slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="${RT}theme" Target="theme/theme1.xml"/></Relationships>`,
      'ppt/slideMasters/slideMaster1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${grp}</p:spTree></p:cSld>` +
        '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
        '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>',
      'ppt/slideMasters/_rels/slideMaster1.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${RT}slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${RT}theme" Target="../theme/theme1.xml"/></Relationships>`,
      'ppt/slideLayouts/slideLayout1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="En blanco"><p:spTree>${grp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${RT}slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`,
      'ppt/theme/theme1.xml': THEME
    };
    return { files, layout: 'slideLayouts/slideLayout1.xml', cx: 12192000, cy: 6858000 };
  }

  // ======================================================================
  //  Plantilla del usuario: se conservan patrón, layouts, tema y medios; se quitan sus diapositivas
  // ======================================================================
  async function templatePackage(bytes) {
    const dec = new TextDecoder();
    const entries = await IFD.zip.readZip(bytes);
    const files = {};
    entries.forEach(e => { files[e.name] = /\.(xml|rels)$/i.test(e.name) ? dec.decode(e.bytes) : e.bytes; });
    if (!files['ppt/presentation.xml']) throw new Error('La plantilla no es una presentación de PowerPoint');

    // layout más usado por las diapositivas de la plantilla
    const count = {};
    Object.keys(files).filter(p => /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(p)).forEach(p => {
      const m = files[p].match(/Target="\.\.\/(slideLayouts\/slideLayout\d+\.xml)"/);
      if (m) count[m[1]] = (count[m[1]] || 0) + 1;
    });
    let layout = Object.entries(count).sort((a, b) => b[1] - a[1]).map(e => e[0])[0];
    if (!layout) {
      const lays = Object.keys(files).filter(p => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(p));
      layout = (lays.find(p => /type="(blank|titleOnly)"/.test(files[p])) || lays[0] || '').replace('ppt/', '');
    }
    if (!layout) throw new Error('La plantilla no tiene layouts');

    // quitar diapositivas y notas
    Object.keys(files).forEach(p => { if (/^ppt\/(slides|notesSlides)\//.test(p)) delete files[p]; });
    let pres = files['ppt/presentation.xml'];
    pres = pres.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>|<p:sldIdLst\/>/, '<p:sldIdLst></p:sldIdLst>');
    if (!/<p:sldIdLst>/.test(pres)) pres = pres.replace(/<p:sldSz/, '<p:sldIdLst></p:sldIdLst><p:sldSz');
    pres = pres.replace(/<p:custShowLst>[\s\S]*?<\/p:custShowLst>/, '')
      .replace(/<p:ext uri="\{521415D9-36F7-43E2-AB2F-B90AF26B5E84\}">[\s\S]*?<\/p:ext>/, '');
    files['ppt/presentation.xml'] = pres;
    files['ppt/_rels/presentation.xml.rels'] = files['ppt/_rels/presentation.xml.rels']
      .replace(/<Relationship [^>]*Type="[^"]*\/relationships\/slide"[^>]*\/>/g, '');
    // docProps/app.xml enumera las diapositivas antiguas: se elimina
    delete files['docProps/app.xml'];
    files['_rels/.rels'] = files['_rels/.rels'].replace(/<Relationship [^>]*Target="\/?docProps\/app\.xml"[^>]*\/>/g, '');
    let ct = files['[Content_Types].xml']
      .replace(/<Override PartName="\/ppt\/(slides|notesSlides)\/[^"]+"[^>]*\/>/g, '')
      .replace(/<Override PartName="\/docProps\/app\.xml"[^>]*\/>/g, '')
      .replace('presentationml.template.main+xml', 'presentationml.presentation.main+xml');

    // eliminar partes que solo usaban las diapositivas (imágenes, gráficos, objetos incrustados)
    const resolve = (relPath, target) => {
      if (target.startsWith('/')) return target.slice(1);
      const base = relPath.replace(/_rels\/[^/]+\.rels$/, '');
      const parts = (base + target).split('/');
      const out = [];
      parts.forEach(s => { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); });
      return out.join('/');
    };
    for (let pass = 0; pass < 4; pass++) {
      const used = new Set();
      Object.keys(files).filter(p => p.endsWith('.rels')).forEach(p => {
        for (const m of files[p].matchAll(/Target="([^"]+)"(?![^>]*TargetMode="External")/g)) used.add(resolve(p, m[1]));
      });
      let removed = false;
      Object.keys(files).forEach(p => {
        if (/^ppt\/(media|charts|embeddings|diagrams|tags|ink)\/[^/]+$/.test(p) && !used.has(p)) {
          delete files[p];
          const rel = p.replace(/([^/]+)$/, '_rels/$1.rels');
          delete files[rel];
          ct = ct.replace(new RegExp('<Override PartName="/' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*/>'), '');
          removed = true;
        }
      });
      if (!removed) break;
    }
    files['[Content_Types].xml'] = ct;
    const sz = pres.match(/<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
    return { files, layout, cx: sz ? +sz[1] : 12192000, cy: sz ? +sz[2] : 6858000 };
  }

  // ======================================================================
  //  Ensamblado
  // ======================================================================
  async function build({ flows, ann, pkgName, opts, template }) {
    const base = template ? await templatePackage(template) : basePackage();
    const mask = IFD.docgen.makeMasker(opts.maskHosts, opts.sensitive);
    const slides = [];
    const newCanvas = () => canvas(base.cx, base.cy);
    if (flows.length > 1) slides.push(indexSlide(newCanvas(), flows, ann, pkgName || 'Paquete'));
    flows.forEach(f => slides.push(flowSlide(newCanvas(), f, (ann.flows || {})[f.id] || {}, 1, 1)));

    const files = base.files;
    let presRels = files['ppt/_rels/presentation.xml.rels'];
    let ct = files['[Content_Types].xml'];
    const ids = [];
    let next = 1;
    while (files['ppt/slides/slide' + next + '.xml']) next++;
    slides.forEach((xml, i) => {
      const n = next + i;
      // el enmascarado se aplica solo al texto visible
      files[`ppt/slides/slide${n}.xml`] = xml.replace(/<a:t>([^<]*)<\/a:t>/g, (m0, t) => '<a:t>' + x(mask(t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'))) + '</a:t>');
      files[`ppt/slides/_rels/slide${n}.xml.rels`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${RT}slideLayout" Target="../${base.layout}"/></Relationships>`;
      presRels = presRels.replace('</Relationships>', `<Relationship Id="rIdIfd${n}" Type="${RT}slide" Target="slides/slide${n}.xml"/></Relationships>`);
      ct = ct.replace('</Types>', `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="${CT_SLIDE}"/></Types>`);
      ids.push(`<p:sldId id="${256 + i}" r:id="rIdIfd${n}"/>`);
    });
    files['ppt/_rels/presentation.xml.rels'] = presRels;
    files['[Content_Types].xml'] = ct;
    files['ppt/presentation.xml'] = files['ppt/presentation.xml'].replace('<p:sldIdLst></p:sldIdLst>', '<p:sldIdLst>' + ids.join('') + '</p:sldIdLst>');

    // [Content_Types].xml primero, como recomienda OPC
    const order = Object.keys(files).sort((a, b) => (b === '[Content_Types].xml') - (a === '[Content_Types].xml'));
    return IFD.docx.zipStore(order.map(name => ({ name, data: files[name] })));
  }

  IFD.pptx = { build };
})(window.IFD = window.IFD || {});
