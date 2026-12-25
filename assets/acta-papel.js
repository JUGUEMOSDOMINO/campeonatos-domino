/* El acta del encuentro para ver, guardar como imagen e imprimir (o guardar en PDF), con el mismo orden que la de papel. Sin red y sin licencias: solo nombres.
   doc: { campeonato, linea, local, visitante, mesas: [{ local: [nombres] | null | undefined, visitante, tantos }], incidencias: [[equipo, texto]], conforme: [texto, texto], validada }
        en local y visitante: null, «sin pareja»; sin dato, se deja en blanco. */
(function (raiz) {
  'use strict';
  const { el } = raiz.TuMesa || {}, A = raiz.Acta;
  const TITULO = 'ACTA DEL ENCUENTRO', SELLO = { si: 'VALIDADA', no: 'SIN VALIDAR' };
  const pareja = (p) => (p === null ? ['(sin pareja)'] : p || []);
  function totales(doc) {
    const r = A.resumen(doc.mesas.map((m) => m.tantos));
    return { r, filas: [0, 1].map((i) => [i ? doc.visitante : doc.local, r.partidas[i], r.partidas[1 - i], r.tantos[i], r.tantos[1 - i], r.completa ? (r.ganador === i ? '1' : '0') : '']) , ganador: r.completa ? (r.ganador ? doc.visitante : doc.local) : '' };
  }
  const CAB = ['Equipo', 'Ganadas', 'Perdidas', 'Tantos a favor', 'En contra', 'Puntos'];

  function nodo(doc) {
    const { filas, ganador } = totales(doc), g = (m, i) => (m.tantos ? (A.gana(m.tantos) === i ? '1' : '0') : '');
    const gente = (p) => el('td', { class: 'ap-gente' }, pareja(p).map((x) => el('span', null, x)));
    const cifra = (m, i) => el('td', { class: 'ap-tantos' + (g(m, i) === '1' ? ' gana' : '') }, m.tantos ? String(m.tantos[i]) : '');
    return el('article', { class: 'acta-papel', id: 'acta-papel', 'aria-label': 'Acta del encuentro' },
      el('p', { class: 'ap-camp' }, doc.campeonato), el('h2', null, TITULO), el('p', { class: 'ap-linea' }, doc.linea),
      el('p', { class: 'ap-sello' + (doc.validada ? ' si' : '') }, doc.validada ? SELLO.si : SELLO.no),
      el('table', { class: 'ap-mesas' }, el('thead', null, el('tr', null, el('th', { scope: 'col' }, 'Mesa'), el('th', { scope: 'col' }, el('small', null, 'Local'), doc.local), el('th', { scope: 'col', class: 'ap-gana' }, 'Gana'), el('th', { scope: 'col', colspan: '2' }, 'Tantos'), el('th', { scope: 'col', class: 'ap-gana' }, 'Gana'), el('th', { scope: 'col' }, el('small', null, 'Visitante'), doc.visitante))),
        el('tbody', null, doc.mesas.map((m, i) => el('tr', null, el('th', { scope: 'row' }, String(i + 1)), gente(m.local), el('td', { class: 'ap-gana' }, g(m, 0)), cifra(m, 0), cifra(m, 1), el('td', { class: 'ap-gana' }, g(m, 1)), gente(m.visitante))))),
      el('table', { class: 'ap-totales' }, el('thead', null, el('tr', null, CAB.map((c) => el('th', { scope: 'col' }, c)))), el('tbody', null, filas.map((f) => el('tr', null, f.map((x, i) => (i ? el('td', null, String(x)) : el('th', { scope: 'row' }, x))))))),
      el('p', { class: 'ap-ganador' }, 'Equipo ganador: ', el('b', null, ganador)),
      el('p', null, el('b', null, 'Incidencias: '), doc.incidencias.length ? null : 'ninguna.'), doc.incidencias.map(([q, txt]) => el('p', { class: 'ap-inc' }, el('b', null, q + ': '), txt)),
      el('div', { class: 'ap-firmas' }, doc.conforme.map((x) => el('p', null, x))));
  }

  // La misma acta en un lienzo A4 (1240 × 1754), con el alto que haga falta. Los textos largos parten en varias líneas.
  async function imagen(doc) {
    const W = 1240, M = 60, F = 'Inter, "Helvetica Neue", Arial, sans-serif', lienzo = raiz.document.createElement('canvas'), c = lienzo.getContext('2d');
    if (raiz.document.fonts) await Promise.all(['400 20px Inter', '700 20px Inter'].map((f) => raiz.document.fonts.load(f).catch(() => {})));
    const letra = (n, gorda) => { c.font = `${gorda ? 700 : 400} ${n}px ${F}`; };
    const partir = (txt, ancho) => {
      const r = []; let l = '';
      for (let p of String(txt).split(' ')) {
        while (c.measureText(p).width > ancho) { let i = p.length - 1; while (i > 1 && c.measureText(p.slice(0, i)).width > ancho) i--; if (l) { r.push(l); l = ''; } r.push(p.slice(0, i)); p = p.slice(i); }
        if (l && c.measureText(l + ' ' + p).width > ancho) { r.push(l); l = p; } else l = l ? l + ' ' + p : p;
      }
      return l || !r.length ? [...r, l] : r;
    };
    function dibuja() {
      c.fillStyle = '#fff'; c.fillRect(0, 0, W, lienzo.height); c.fillStyle = c.strokeStyle = '#111'; c.lineWidth = 2; c.textBaseline = 'middle';
      let y = M;
      const texto = (txt, n, gorda, centro, x = M, ancho = W - 2 * M) => { letra(n, gorda); c.textAlign = centro ? 'center' : 'left'; for (const l of partir(txt, ancho)) { c.fillText(l, centro ? x + ancho / 2 : x, y + n * 0.65); y += n * 1.3; } };
      // Una fila de casillas: [ancho, líneas o texto, { gorda, centro, fondo, n }]. El alto, el de la casilla más llena.
      const fila = (celdas, min) => {
        const h = celdas.map(([w, t, o]) => { letra(o.n, o.gorda); return (Array.isArray(t) ? t : [t]).flatMap((x) => partir(x, w - 16)); }), alto = Math.max(min, ...h.map((l, i) => l.length * celdas[i][2].n * 1.3 + 14));
        let x = M;
        celdas.forEach(([w, , o], i) => {
          if (o.fondo) { c.fillStyle = o.fondo; c.fillRect(x, y, w, alto); }
          c.fillStyle = '#111'; c.strokeRect(x, y, w, alto); letra(o.n, o.gorda); c.textAlign = o.centro ? 'center' : 'left';
          h[i].forEach((l, j) => c.fillText(l, o.centro ? x + w / 2 : x + 8, y + alto / 2 + (j - (h[i].length - 1) / 2) * o.n * 1.3)); x += w;
        });
        y += alto;
      };
      texto(doc.campeonato, 34, true, true); texto(TITULO, 28, true, true); texto(doc.linea, 24, false, true); y += 8;
      texto(doc.validada ? SELLO.si : SELLO.no, 26, true, true); y += 16;
      const K = { n: 20, gorda: true, centro: true, fondo: '#e6e9eb' }, N = { n: 22 }, D = { n: 30, gorda: true, centro: true }, w = [80, 350, 80, 100, 100, 80, 330], g = (m, i) => (m.tantos ? (A.gana(m.tantos) === i ? '1' : '0') : '');
      fila([[w[0], 'MESA', K], [w[1], ['LOCAL', doc.local], K], [w[2], 'GANA', K], [w[3], 'TANTOS LOCAL', K], [w[4], 'TANTOS VISIT.', K], [w[5], 'GANA', K], [w[6], ['VISITANTE', doc.visitante], K]], 50);
      doc.mesas.forEach((m, i) => fila([[w[0], String(i + 1), D], [w[1], pareja(m.local), N], [w[2], g(m, 0), D], [w[3], m.tantos ? String(m.tantos[0]) : '', D], [w[4], m.tantos ? String(m.tantos[1]) : '', D], [w[5], g(m, 1), D], [w[6], pareja(m.visitante), N]], 78));
      y += 24;
      const { filas, ganador } = totales(doc), t = [370, 150, 150, 160, 160, 130];
      fila(CAB.map((x, i) => [t[i], x.toUpperCase(), K]), 44); filas.forEach((f) => fila(f.map((x, i) => [t[i], String(x), i ? { ...D, n: 26 } : { n: 24, gorda: true }]), 52));
      y += 24; texto('EQUIPO GANADOR: ' + ganador, 28, true); y += 16;
      texto('Incidencias:' + (doc.incidencias.length ? '' : ' ninguna.'), 24, true); for (const [q, x] of doc.incidencias) { texto(`${q}: ${x}`, 22); y += 6; }
      y += 30;
      const arriba = y, medio = (W - 2 * M - 40) / 2; let fin = y;
      doc.conforme.forEach((x, i) => { y = arriba; texto(x, 22, false, false, M + i * (medio + 40), medio); fin = Math.max(fin, y); });
      return fin + M;
    }
    lienzo.width = W; lienzo.height = 10;
    lienzo.height = Math.max(1754, Math.ceil(dibuja()));      // primero se mide y luego se dibuja (cambiar el alto borra el lienzo)
    dibuja();
    return new Promise((si, no) => lienzo.toBlob((b) => (b ? si(b) : no(new Error('sin imagen'))), 'image/png'));
  }
  // En el móvil, el menú de compartir (de ahí se guarda en Fotos o se manda); si no lo hay, se descarga.
  async function guardar(doc, nombre) {
    const b = await imagen(doc), f = new raiz.File([b], nombre, { type: 'image/png' });
    if (raiz.navigator.canShare && raiz.matchMedia('(pointer: coarse)').matches && raiz.navigator.canShare({ files: [f] })) {
      try { await raiz.navigator.share({ files: [f] }); return 'compartida'; } catch (e) { if (e.name === 'AbortError') return 'nada'; /* no ha dejado: se descarga */ }
    }
    // el() solo deja enlaces https; este es un blob hecho aquí mismo.
    const u = raiz.URL.createObjectURL(b), a = raiz.document.createElement('a'); a.href = u; a.download = nombre; raiz.document.body.append(a); a.click(); a.remove(); raiz.setTimeout(() => raiz.URL.revokeObjectURL(u), 60000);
    return 'descargada';
  }
  raiz.ActaPapel = { nodo, imagen, guardar };
})(window);
