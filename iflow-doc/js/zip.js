/*
 * Lector ZIP mínimo, sin dependencias externas.
 * Usa DecompressionStream('deflate-raw') del propio navegador, así que el
 * contenido nunca pasa por librerías de terceros ni sale del equipo.
 */
(function (IFD) {
  'use strict';

  const utf8 = new TextDecoder('utf-8');

  function isZip(bytes) {
    return bytes && bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b &&
      bytes[2] === 0x03 && bytes[3] === 0x04;
  }

  async function inflateRaw(data) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([data]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Devuelve [{ name, bytes, text() }] con todos los ficheros del zip. */
  async function readZip(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Buscar el "End of central directory" desde el final.
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('No es un fichero ZIP válido');

    const count = view.getUint16(eocd + 10, true);
    let ptr = view.getUint32(eocd + 16, true);
    const entries = [];

    for (let n = 0; n < count; n++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) throw new Error('Directorio ZIP corrupto');
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOffset = view.getUint32(ptr + 42, true);
      const name = utf8.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;
      if (name.endsWith('/')) continue;

      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const raw = bytes.subarray(start, start + compSize);

      let data;
      if (method === 0) data = raw.slice();
      else if (method === 8) data = await inflateRaw(raw);
      else throw new Error('Método de compresión no soportado en ' + name);

      entries.push({
        name,
        bytes: data,
        text() { return utf8.decode(data).replace(/^﻿/, ''); }
      });
    }
    return entries;
  }

  IFD.zip = { readZip, isZip };
})(window.IFD = window.IFD || {});
