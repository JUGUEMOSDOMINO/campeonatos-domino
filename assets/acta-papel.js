/* El acta del encuentro, con la forma de la de papel: para revisarla antes de enviar, verla, guardarla como imagen e imprimirla (o guardar en PDF). Sin red. Las licencias, solo en las casillas de los jugadores (Jeel, 31/12).
   doc: { campeonato, ronda, jornada, local, visitante, lugar, fecha, mesas: [{ local: [[licencia, nombre corto], [licencia, nombre corto]] | null | undefined, visitante, tantos }], incidencias: [[equipo, texto]],
          firmas: [{ quien, nota }, { quien, nota }] (local y visitante), validada }
        en local y visitante de una mesa: null, «sin pareja»; sin dato, las casillas en blanco. P. G., P. P., T. F. y T. C. son siempre las del equipo local. */
(function (raiz) {
  'use strict';
  const { el } = raiz.TuMesa || {}, A = raiz.Acta;
  const TITULO = 'ACTA DEL ENCUENTRO', SELLO = { si: 'VALIDADA', no: 'SIN VALIDAR' }, CAPITAN = ['Capitán Equipo Local', 'Capitán Equipo Visitante'];
  // Sin partir «P. G.» y las demás en dos líneas
  const CIFRAS = ['P.\u00a0G.', 'P.\u00a0P.', 'T.\u00a0F.', 'T.\u00a0C.'];
  const pareja = (p) => (p === null ? [['', '(sin pareja)'], ['', '']] : p || [['', ''], ['', '']]);
  const como = (t) => (!t ? '' : A.esAusencia(t) ? 'sin pareja' : A.porTiempo(t) ? 'por tiempo' : '');
  const cifras = (t) => (t ? [A.gana(t) === 0 ? 1 : 0, A.gana(t) === 1 ? 1 : 0, t[0], t[1]] : ['', '', '', '']);
  function totales(doc) {
    const r = A.resumen(doc.mesas.map((m) => m.tantos));
    return { suma: r.mesas ? [r.partidas[0], r.partidas[1], r.tantos[0], r.tantos[1]] : ['', '', '', ''], ganador: r.completa ? (r.ganador ? doc.visitante : doc.local) : '' };
  }
  const cuando = (doc) => [doc.lugar && `En ${doc.lugar}`, doc.fecha && `a ${doc.fecha}`].filter(Boolean).join(', ');
  const nota = (doc) => `Las cuatro columnas son de ${doc.local}: partidas ganadas (${CIFRAS[0]}) y perdidas (${CIFRAS[1]}), tantos a favor (${CIFRAS[2]}) y en contra (${CIFRAS[3]}). Las de ${doc.visitante} son al revés.`;

  function nodo(doc) {
    const { suma, ganador } = totales(doc), equipo = [['Local', doc.local], ['Visitante', doc.visitante]];
    // data-l: en el móvil la tabla se reordena y cada casilla dice de quién es
    const casillas = (p, de) => pareja(p).map(([lic, n]) => el('td', { class: 'ap-jug ap-' + de.toLowerCase(), 'data-l': de }, lic ? el('b', { class: 'ap-lic' }, lic) : null, n));
    const numeros = (v) => v.map((x, i) => el('td', { class: 'ap-n', 'data-l': CIFRAS[i] }, String(x)));
    return el('article', { class: 'acta-papel', id: 'acta-papel', 'aria-label': 'Acta del encuentro' },
      el('p', { class: 'ap-camp' }, doc.campeonato), el('h2', null, TITULO), el('p', { class: 'ap-linea' }, `Ronda ${doc.ronda} · JORNADA ${doc.jornada}`),
      el('p', { class: 'ap-sello' + (doc.validada ? ' si' : '') }, doc.validada ? SELLO.si : SELLO.no),
      el('table', { class: 'ap-mesas' },
        el('thead', null, el('tr', null, el('th', { scope: 'col', class: 'ap-num' }, 'MESAS'), equipo.map(([de, n]) => el('th', { scope: 'colgroup', colspan: '2', class: 'ap-eq' }, `EQUIPO ${de.toUpperCase()}`, el('span', null, n))), CIFRAS.map((c, i) => el('th', { scope: 'col', class: i < 2 ? 'ap-g' : 'ap-t' }, c)))),
        el('tbody', null, doc.mesas.map((m, i) => el('tr', null, el('th', { scope: 'row' }, `${i + 1}ª`, como(m.tantos) ? el('small', null, como(m.tantos)) : null), casillas(m.local, 'Local'), casillas(m.visitante, 'Visitante'), numeros(cifras(m.tantos))))),
        el('tfoot', null, el('tr', null, el('th', { scope: 'row', colspan: '5' }, 'TOTALES'), numeros(suma)))),
      el('p', { class: 'ap-nota' }, nota(doc)),
      el('p', { class: 'ap-ganador' }, el('span', null, 'EQUIPO GANADOR '), el('b', null, ganador)),
      el('p', { class: 'ap-rotulo' }, 'INCIDENCIAS'), el('div', { class: 'ap-renglones' }, doc.incidencias.map(([q, txt]) => el('p', null, el('b', null, q + ': '), txt))),
      el('p', { class: 'ap-lugar' }, cuando(doc)),
      el('div', { class: 'ap-firmas' }, doc.firmas.map((f, i) => el('div', null, el('p', null, el('b', null, CAPITAN[i])), el('p', null, equipo[i][1]), el('p', { class: 'ap-fdo' }, 'Fdo.: ', f.quien), f.nota ? el('p', null, f.nota) : null))));
  }

  // La misma acta en un A4 (1240 × 1754). Los textos largos parten en varias líneas y, si aun así no cabe en la hoja, se encoge entera.
  async function imagen(doc) {
    const W = 1240, H = 1754, M = 60, F = 'Inter, "Helvetica Neue", Arial, sans-serif', nuevo = () => raiz.document.createElement('canvas'), lienzo = nuevo(), c = lienzo.getContext('2d');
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
      const texto = (txt, n, gorda, centro, x = M, ancho = W - 2 * M, raya = false) => {
        letra(n, gorda); c.textAlign = centro ? 'center' : 'left';
        for (const l of partir(txt, ancho)) {
          const en = centro ? x + ancho / 2 : x, largo = c.measureText(l).width;
          c.fillText(l, en, y + n * 0.65);
          if (raya) c.fillRect(centro ? en - largo / 2 : en, y + n * 1.2, largo, 2);
          y += n * 1.3;
        }
      };
      // Una fila de casillas: [ancho, líneas o texto, { gorda, centro, fondo, n, primera: letra de la primera línea }]. El alto, el de la casilla más llena.
      const fila = (celdas, min) => {
        const h = celdas.map(([w, t, o]) => (Array.isArray(t) ? t : [t]).flatMap((x, j) => { const e = (!j && o.primera) || o; letra(e.n, e.gorda); return partir(x, w - 16).map((l) => [l, e]); }));
        const mide = (l) => l.reduce((s, [, e]) => s + e.n * 1.3, 0), alto = Math.max(min, ...h.map((l) => mide(l) + 14));
        let x = M;
        celdas.forEach(([w, , o], i) => {
          if (o.fondo) { c.fillStyle = o.fondo; c.fillRect(x, y, w, alto); }
          c.fillStyle = '#111'; c.strokeRect(x, y, w, alto); c.textAlign = o.centro ? 'center' : 'left';
          let yy = y + (alto - mide(h[i])) / 2;
          for (const [l, e] of h[i]) { letra(e.n, e.gorda); c.fillText(l, o.centro ? x + w / 2 : x + 8, yy + e.n * 0.65); yy += e.n * 1.3; }
          x += w;
        });
        y += alto;
      };
      texto(doc.campeonato, 34, true, true, M, W - 2 * M, true); y += 6; texto(TITULO, 30, true, true); texto(`Ronda ${doc.ronda} · JORNADA ${doc.jornada}`, 24, false, true); y += 8;
      texto(doc.validada ? SELLO.si : SELLO.no, 24, true, true); y += 14;
      const K = { n: 18, gorda: true, centro: true, fondo: '#e6e9eb' }, N = { n: 20 }, D = { n: 28, gorda: true, centro: true }, MESA = { n: 20, gorda: true, centro: true };
      const mesa = 96, jug = 180, anchos = [64, 64, 88, 88], { suma, ganador } = totales(doc), numeros = (v, o) => v.map((x, i) => [anchos[i], String(x), o]);
      fila([[mesa, 'MESAS', K], [2 * jug, ['EQUIPO LOCAL', doc.local], K], [2 * jug, ['EQUIPO VISITANTE', doc.visitante], K], ...numeros(CIFRAS, K)], 56);
      doc.mesas.forEach((m, i) => fila([[mesa, [`${i + 1}ª`, como(m.tantos)].filter(Boolean), MESA], ...[...pareja(m.local), ...pareja(m.visitante)].map(([lic, n]) => (lic ? [jug, [lic, n], { ...N, primera: { n: 24, gorda: true } }] : [jug, n, N])), ...numeros(cifras(m.tantos), D)], 80));
      fila([[mesa + 4 * jug, 'TOTALES', { n: 24, gorda: true, fondo: '#e6e9eb' }], ...numeros(suma, { ...D, n: 26 })], 56);     // más pequeña que en las mesas: cuatro cifras sin partirse
      y += 8; texto(nota(doc), 18); y += 16;
      fila([[W - 2 * M, 'EQUIPO GANADOR: ' + ganador, { n: 30, gorda: true, centro: true }]], 70);
      y += 24; texto('INCIDENCIAS', 24, true);
      // Los renglones: lo escrito encima de la raya y, como en papel, los que sobren en blanco (tres, al menos).
      letra(22); const escritas = doc.incidencias.flatMap(([q, x]) => partir(`${q}: ${x}`, W - 2 * M));
      for (let i = 0; i < Math.max(3, escritas.length); i++) { letra(22); c.textAlign = 'left'; if (escritas[i]) c.fillText(escritas[i], M, y + 20); c.fillRect(M, y + 36, W - 2 * M, 1); y += 38; }
      y += 30; texto(cuando(doc), 24); y += 24;
      const arriba = y, medio = (W - 2 * M - 40) / 2; let fin = y;
      doc.firmas.forEach((f, i) => {
        y = arriba; const x = M + i * (medio + 40), t = (txt, n, gorda) => texto(txt, n, gorda, false, x, medio);
        t(CAPITAN[i], 24, true); t(i ? doc.visitante : doc.local, 22); y += 18; t('Fdo.: ' + f.quien, 22); if (f.nota) t(f.nota, 22);
        fin = Math.max(fin, y);
      });
      return fin + M;
    }
    lienzo.width = W; lienzo.height = 10;
    const alto = Math.ceil(dibuja());                            // primero se mide y luego se dibuja (cambiar el alto borra el lienzo)
    lienzo.height = Math.max(H, alto); dibuja();
    let hoja = lienzo;
    if (alto > H) {
      hoja = nuevo(); hoja.width = W; hoja.height = H;
      const x = hoja.getContext('2d'), f = H / alto;
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(lienzo, (W - W * f) / 2, 0, W * f, alto * f);
    }
    return new Promise((si, no) => hoja.toBlob((b) => (b ? si(b) : no(new Error('sin imagen'))), 'image/png'));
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
