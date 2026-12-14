/*
 * Exportación a Word (.docx real, Office Open XML) sin librerías externas.
 * Incluye un escritor ZIP mínimo (sin compresión) y la conversión de bloques a WordprocessingML.
 */
(function (IFD) {
  'use strict';

  // ---------------- ZIP (método "store") ----------------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zipStore(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)]);
  }

  // ---------------- WordprocessingML ----------------
  const x = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const SEV = { alta: ['C0392B', 'FDF0EE', 'ALTA'], media: ['E67E22', 'FEF6EC', 'MEDIA'], baja: ['2F6FDE', 'EEF4FD', 'BAJA'], info: ['5B6B7A', 'F3F4F6', 'INFO'] };

  function run(text, o) {
    o = o || {};
    const pr = [];
    if (o.font) pr.push(`<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}" w:cs="${o.font}"/>`);
    if (o.b) pr.push('<w:b/>');
    if (o.i) pr.push('<w:i/>');
    if (o.color) pr.push(`<w:color w:val="${o.color}"/>`);
    if (o.sz) pr.push(`<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>`);
    if (o.hl) pr.push(`<w:highlight w:val="${o.hl}"/>`);
    if (o.shd) pr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${o.shd}"/>`);
    const lines = String(text).split('\n');
    return lines.map((l, i) => `<w:r>${pr.length ? '<w:rPr>' + pr.join('') + '</w:rPr>' : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(l)}</w:t></w:r>`).join('');
  }

  /** Texto con `código`, **negrita** y _cursiva_ → runs */
  function inline(text, base) {
    const out = [];
    const re = /`([^`]+)`|\*\*([^*]+)\*\*|(^|\s)_([^_]+)_(?=\s|$|[.,;:])/g;
    let last = 0, m;
    const s = String(text == null ? '' : text);
    while ((m = re.exec(s))) {
      const pre = m[3] || '';
      if (m.index + pre.length > last) out.push(run(s.slice(last, m.index) + pre, base));
      if (m[1] !== undefined) out.push(run(m[1], { ...base, font: 'Consolas', shd: 'EEF1F6', sz: (base && base.sz) || 18 }));
      else if (m[2] !== undefined) out.push(run(m[2], { ...base, b: true }));
      else out.push(run(m[4], { ...base, i: true }));
      last = re.lastIndex;
    }
    if (last < s.length) out.push(run(s.slice(last), base));
    return out.join('');
  }

  const para = (content, pPr) => `<w:p>${pPr ? '<w:pPr>' + pPr + '</w:pPr>' : ''}${content}</w:p>`;

  function cell(content, o) {
    o = o || {};
    return `<w:tc><w:tcPr>${o.w ? `<w:tcW w:w="${o.w}" w:type="pct"/>` : ''}${o.shd ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shd}"/>` : ''}</w:tcPr>` +
      para(content, '<w:spacing w:before="20" w:after="20"/>') + '</w:tc>';
  }

  function table(rows, o) {
    o = o || {};
    const borders = o.noBorders
      ? '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>'
      : '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="D5DCE6"/>`).join('') + '</w:tblBorders>';
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${borders}<w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      rows.join('') + '</w:tbl>' + para('', '<w:spacing w:after="60"/>');
  }

  function blocksToXml(blocks, mask, images) {
    const out = [];
    const m = t => mask(t == null ? '' : String(t));
    const SZ = 19;
    for (const b of blocks) {
      switch (b.t) {
        case 'h': out.push(para(inline(m(b.text)), `<w:pStyle w:val="Heading${Math.min(b.level, 4)}"/>`)); break;
        case 'p': out.push(para(inline(m(b.text), { sz: SZ }))); break;
        case 'pending': out.push(para(run(b.text, { i: true, hl: 'yellow', color: '7A5B00', sz: SZ }))); break;
        case 'list': b.items.forEach(i => out.push(para(run('•  ', { sz: SZ }) + inline(m(i), { sz: SZ }), '<w:ind w:left="360" w:hanging="220"/><w:spacing w:after="40"/>'))); break;
        case 'kv':
          if (b.rows.length) out.push(table(b.rows.map(r => '<w:tr>' + cell(inline(r[0], { b: true, color: '5B6B7A', sz: 18 }), { w: 1500 }) +
            cell(r[1] === IFD.docgen.PENDING ? run(r[1], { i: true, hl: 'yellow', sz: 18 }) : inline(m(r[1]), { sz: 18 }), { w: 3500 }) + '</w:tr>'), { noBorders: true }));
          break;
        case 'table':
          if (b.title) out.push(para(inline(m(b.title), { b: true, color: '45526A', sz: 18 }), '<w:keepNext/><w:spacing w:before="120" w:after="40"/>'));
          out.push(table([
            '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + b.head.map(h => cell(run(h, { b: true, sz: 17 }), { shd: 'EEF3F9' })).join('') + '</w:tr>',
            ...b.rows.map(r => '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + r.map(c => cell(inline(m(c), { sz: 17 }))).join('') + '</w:tr>')
          ]));
          break;
        case 'code': {
          if (b.title) out.push(para(run(b.title, { b: true, color: '45526A', sz: 18 }), '<w:keepNext/><w:spacing w:before="120" w:after="40"/>'));
          const lines = m(b.text).replace(/\t/g, '    ').split(/\r?\n/);
          lines.forEach(l => out.push(para(run(l || ' ', { font: 'Consolas', sz: 15 }),
            '<w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/><w:spacing w:before="0" w:after="0" w:line="220" w:lineRule="auto"/>')));
          out.push(para('', '<w:spacing w:after="80"/>'));
          break;
        }
        case 'svg': {
          const img = images.get(b.svg);
          if (!img) { out.push(para(run('(Diagrama disponible en la exportación HTML)', { i: true, sz: SZ }))); break; }
          const maxW = 6120000; // 17 cm en EMU
          const cx = Math.min(maxW, Math.round(img.w * 9525));
          const cy = Math.round(cx * img.h / img.w);
          out.push(para(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${img.n}" name="Diagrama ${img.n}"/>` +
            '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
            `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${img.n}" name="diagrama${img.n}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
            `<pic:blipFill><a:blip r:embed="rIdImg${img.n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
            `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
            '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>', '<w:jc w:val="center"/>'));
          break;
        }
        case 'finding': {
          const [c, bg, label] = SEV[b.f.severity] || SEV.info;
          out.push(para(run(' ' + label + ' ', { b: true, color: 'FFFFFF', shd: c, sz: 16 }) + run('  ' + b.f.category + '  ', { b: true, sz: 18 }) +
            inline(m(b.f.text), { sz: 18 }) + (b.f.where ? run('  (' + m(b.f.where) + ')', { color: '5B6B7A', sz: 18 }) : ''),
          `<w:pBdr><w:left w:val="single" w:sz="24" w:space="6" w:color="${c}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${bg}"/><w:spacing w:before="60" w:after="60"/><w:ind w:left="120"/>`));
          break;
        }
        case 'pagebreak': out.push(para('<w:r><w:br w:type="page"/></w:r>')); break;
      }
    }
    return out.join('');
  }

  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="es-ES"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="2" w:color="0A6ED1"/></w:pBdr><w:spacing w:before="360" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="1D2433"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="300" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="0A4F96"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="223344"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:color w:val="334455"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:style>
</w:styles>`;

  /**
   * @param blocks bloques de docgen
   * @param opts opciones (maskHosts, sensitive, classification)
   * @param pngs Map svg → { bytes: Uint8Array, w, h }
   */
  function build(blocks, title, opts, pngs) {
    const mask = IFD.docgen.makeMasker(opts.maskHosts, opts.sensitive);
    const images = new Map();
    let n = 0;
    pngs.forEach((v, k) => images.set(k, { ...v, n: ++n }));
    const cover = para(run((opts.classification || 'Uso interno').toUpperCase(), { b: true, color: 'C0392B', sz: 18 }) +
      run('   Generado el ' + new Date().toLocaleString('es-ES') + ' con iFlow Doc (procesamiento local)' + (opts.maskHosts ? ' · hosts y usuarios enmascarados' : '') +
        '. Las secciones marcadas como pendientes deben completarse manualmente.', { color: '5B6B7A', sz: 17 }),
    '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="D5DCE6"/></w:pBdr>');
    const body = cover + blocksToXml(blocks, mask, images);
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1021" w:bottom="1134" w:left="1021" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';

    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      Array.from(images.values()).map(i => `<Relationship Id="rIdImg${i.n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/diagrama${i.n}.png"/>`).join('') +
      '</Relationships>';
    const files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        `<dc:title>${x(title)}</dc:title><dc:creator>iFlow Doc</dc:creator><cp:keywords>${x(opts.classification || '')}</cp:keywords>` +
        `<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>` },
      { name: 'word/document.xml', data: doc },
      { name: 'word/styles.xml', data: STYLES },
      { name: 'word/_rels/document.xml.rels', data: rels },
      ...Array.from(images.values()).map(i => ({ name: `word/media/diagrama${i.n}.png`, data: i.bytes }))
    ];
    return zipStore(files);
  }

  IFD.docx = { build, crc32, zipStore };
})(window.IFD = window.IFD || {});
