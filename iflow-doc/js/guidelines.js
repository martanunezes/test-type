/*
 * Criterios de la guía de buenas prácticas de Integration Suite.
 * Combina lo que se detecta en el iFlow con lo que completa el usuario.
 * Estados: ok · ko (incumple) · warn (revisar) · pending (falta información) · info
 */
(function (IFD) {
  'use strict';

  const MODULE = '[A-Z]{2,4}(?:\\/[A-Z]{2,4})?';
  const FLOW_NAME = new RegExp('^(.+?)\\s+[Ff]rom\\s+(.+?)\\s+[Tt]o\\s+(.+?)\\s+(' + MODULE + ')$');
  const PKG_NAME = /^\S.*\s(to|-)\s\S.*$/i;
  const MODULES = ['FI', 'CO', 'MM', 'SD', 'PP', 'QM', 'WM', 'EWM', 'PM', 'PS', 'HR', 'TM', 'LE', 'CRM', 'BW', 'PP/QM', 'MM/WM', 'FI/CO'];
  const GXP = { GMP: 'Good Manufacturing Practices (fabricación)', GLP: 'Good Laboratory Practice (laboratorio)', GCP: 'Good Clinical Practices (clínicas)', GDP: 'Good Distribution Practices (distribución)' };

  const LABEL = { ok: 'Cumple', ko: 'No cumple', warn: 'Revisar', pending: 'Pendiente', info: 'Info' };
  const ICON = { ok: '✔', ko: '✖', warn: '⚠', pending: '…', info: 'ℹ' };

  function sysNames(list) { return Array.from(new Set(list.map(a => a.system).filter(Boolean))).join('/') || '?'; }

  /** ¿El subproceso de errores avisa a alguien (correo, envío a otro sistema o flujo de alertas)? */
  function errorNotification(art) {
    const ex = art.processes.flatMap(p => p.subProcesses).filter(s => s.kind === 'exception');
    if (!ex.length) return { hasSub: false, notifies: false, how: '' };
    for (const sp of ex) {
      for (const s of sp.steps) {
        const ad = (s.adapters || []).find(a => a.direction === 'Receiver');
        if (ad) return { hasSub: true, notifies: true, how: ad.type + ' hacia ' + ad.system + ' (paso «' + s.name + '»)' };
        if (s.kind === 'processCall') return { hasSub: true, notifies: true, how: 'Process Call «' + s.name + '» (verificar que envía el aviso)' };
      }
    }
    return { hasSub: true, notifies: false, how: '' };
  }

  function flowChecks(art, ann) {
    ann = ann || {};
    const out = [];
    const add = (id, criterio, estado, detalle, ref) => out.push({ id, criterio, estado, detalle, ref });
    const a = art.analysis;

    // 1. Nomenclatura
    const m = art.name.trim().match(FLOW_NAME);
    const suggestion = '`<Proceso> from ' + sysNames(a.senders) + ' to ' + sysNames(a.receivers) + ' ' + (ann.module || '<Módulo>') + '`';
    if (m) {
      const mod = m[4];
      if (ann.module && ann.module.toUpperCase() !== mod) add('name', 'Nomenclatura del iFlow', 'warn', 'El nombre termina en `' + mod + '` pero el módulo responsable indicado es `' + ann.module + '`.', '04');
      else add('name', 'Nomenclatura del iFlow', 'ok', 'Proceso «' + m[1] + '», de ' + m[2] + ' a ' + m[3] + ', módulo ' + mod + '.', '04');
    } else {
      const why = !/\s[Ff]rom\s/.test(art.name) ? 'falta «from <origen>»' : !/\s[Tt]o\s/.test(art.name) ? 'falta «to <destino>»' : 'falta el módulo funcional al final';
      add('name', 'Nomenclatura del iFlow', 'ko', 'No sigue el formato «Proceso from Origen to Destino Módulo» (' + why + '). Ejemplo de la guía: `Envio Lotes from R3 to LIMS MM`. Propuesta: ' + suggestion + '.', '04');
    }

    // 2. Módulo
    if (ann.module) add('module', 'Módulo funcional responsable', 'ok', ann.module, '04');
    else if (m) add('module', 'Módulo funcional responsable', 'ok', m[4] + ' (tomado del nombre)', '04');
    else add('module', 'Módulo funcional responsable', 'pending', 'Indicar el módulo (FI, MM, PP, SD...).', '04');

    // 3. GxP
    if (!ann.gxp) add('gxp', 'Afectación GxP', 'pending', 'Indicar si afecta a GMP, GLP, GCP o GDP. En caso de duda, preguntar siempre.', '02');
    else if (ann.gxp === 'No') add('gxp', 'Afectación GxP', 'ok', 'No afecta.', '02');
    else add('gxp', 'Afectación GxP', 'info', 'Afecta a ' + ann.gxp + (GXP[ann.gxp] ? ' — ' + GXP[ann.gxp] : '') + '. Aplicar los controles GxP correspondientes.', '02');

    // 4. Volumetría
    const vol = parseInt(String(ann.volume || '').replace(/[.\s]/g, ''), 10);
    if (!ann.volume) add('volume', 'Estimación de volumetría', 'pending', 'Indicar los mensajes (MPL) esperados al día y los picos.', '04');
    else if (vol > 1000 || /pico/i.test(ann.volume)) add('volume', 'Estimación de volumetría', 'warn', ann.volume + '. Supera los 1.000 MPL o tiene picos: avisar al SME y monitorizar las primeras semanas.', '04');
    else add('volume', 'Estimación de volumetría', 'ok', ann.volume + '. Monitorizar las primeras semanas para confirmar la estimación.', '04');

    // 5. Gestión de errores
    const en = errorNotification(art);
    if (!en.hasSub) add('errors', 'Gestión de errores con aviso', 'ko', 'No hay Exception Subprocess: los errores no se canalizan ni se avisa a los responsables.', '04');
    else if (en.notifies) add('errors', 'Gestión de errores con aviso', 'ok', 'El subproceso de errores avisa mediante ' + en.how + (ann.errorNotify ? '. Destinatarios: ' + ann.errorNotify : '') + '.', '04');
    else if (ann.errorNotify) add('errors', 'Gestión de errores con aviso', 'warn', 'El subproceso de errores solo registra el error en el log. Se indica aviso a: ' + ann.errorNotify + ' (verificar que existe una alerta externa al iFlow).', '04');
    else add('errors', 'Gestión de errores con aviso', 'ko', 'El subproceso de errores solo registra el error en el log: no avisa a los responsables del proceso.', '04');

    // 6. Trazabilidad
    const custom = Array.from(new Set(Object.values(a.scripts).flatMap(g => g.customHeaders)));
    const appId = Object.values(a.scripts).some(g => g.writesHeaders.includes('SAP_ApplicationID')) ||
      Object.values(art.allSteps).some(s => (s.headers || []).some(h => h.Name === 'SAP_ApplicationID'));
    const payloadLog = Object.values(a.scripts).some(g => g.attachments.length);
    if (custom.length || appId) add('trace', 'Trazabilidad extremo a extremo', 'ok', [custom.length ? 'Custom Header Properties: ' + custom.join(', ') : '', appId ? 'SAP_ApplicationID informado' : ''].filter(Boolean).join('; ') + '.', '03');
    else if (payloadLog) add('trace', 'Trazabilidad extremo a extremo', 'warn', 'Se guarda el payload en el log, pero sin un identificador de negocio buscable (Custom Header Property o SAP_ApplicationID).', '03');
    else add('trace', 'Trazabilidad extremo a extremo', 'ko', 'No se registra qué llegó ni qué salió.', '03');

    // 7. Seguridad
    const sec = a.findings.filter(f => f.category === 'Seguridad');
    if (sec.some(f => f.severity === 'alta')) add('security', 'Seguridad (credenciales y transporte)', 'ko', sec.filter(f => f.severity === 'alta').length + ' hallazgo(s) de severidad alta. Ver «Hallazgos».', '03');
    else if (sec.some(f => f.severity === 'media')) add('security', 'Seguridad (credenciales y transporte)', 'warn', sec.filter(f => f.severity === 'media').length + ' hallazgo(s) de severidad media. Ver «Hallazgos».', '03');
    else add('security', 'Seguridad (credenciales y transporte)', 'ok', 'Sin hallazgos relevantes.', '03');

    // 8. Desarrollo y aprobación
    if (ann.approval) add('approval', 'Desarrollo en DEV y aprobación de la subida', 'ok', ann.approval, '05');
    else add('approval', 'Desarrollo en DEV y aprobación de la subida', 'pending', 'Indicar el ticket JIRA de aprobación (usuario o SME).', '05');

    // 9. Prueba
    if (ann.test) add('test', 'Procedimiento de prueba', 'ok', ann.test, '07');
    else add('test', 'Procedimiento de prueba', 'pending', 'Describir cómo probarlo (también de forma inocua en productivo).', '07');

    // 10. Documento técnico-funcional
    const docOk = ['purpose', 'why'].filter(k => ann[k] && ann[k].trim()).length;
    add('kt', 'Documento técnico-funcional (KT)', docOk === 2 ? 'ok' : 'pending',
      docOk === 2 ? 'Qué hace y por qué están documentados.' : 'Completar «Qué hace» y «Por qué existe».', '07');
    return out;
  }

  function packageCheck(name) {
    if (!name) return { criterio: 'Nomenclatura del paquete', estado: 'pending', detalle: 'Sin nombre de paquete.' };
    return PKG_NAME.test(name.trim())
      ? { criterio: 'Nomenclatura del paquete', estado: 'ok', detalle: 'Sigue el formato «Interlocutor_1 to Interlocutor_2».' }
      : { criterio: 'Nomenclatura del paquete', estado: 'ko', detalle: 'No sigue el formato «Interlocutor_1 to Interlocutor_2» o «Interlocutor_1 - Interlocutor_2». Ejemplo: `DataLab to SAP`.' };
  }

  function score(checks) {
    const c = checks.reduce((acc, x) => ((acc[x.estado] = (acc[x.estado] || 0) + 1), acc), {});
    return { ok: c.ok || 0, ko: c.ko || 0, warn: c.warn || 0, pending: c.pending || 0, info: c.info || 0 };
  }

  IFD.guidelines = { flowChecks, packageCheck, score, LABEL, ICON, MODULES, GXP };
})(window.IFD = window.IFD || {});
