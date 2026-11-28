/* «¿Dónde está cada dato?»: cuando un PDF o un Excel parece una clasificación pero sus columnas no son las que conocemos (otro orden, otros títulos), no se
   rechaza: se le enseña a la mesa la tabla tal como viene y ella dice qué columna es cada dato. De ahí sale lo mismo que leen clasifpdf.js y clasifaccess.js
   (grupos A y B con una fila por pareja), para que siga el camino de siempre (assets/resumen.js, el bloque del ranking…).
   - tablaExcel(libro, XLSX): busca en el libro una hoja con una fila de títulos y filas debajo. El PDF trae su tabla en leerPdf(...).tabla (clasifpdf.js).
   - adivinar(tabla): lo que se puede saber por el título y por el contenido, para dejar los desplegables ya rellenos.
   - aplicar(tabla, asig, datos): lee las filas con esa asignación y comprueba que cuadran. Devuelve { r, fallos, muestra }: r es null si hay algún fallo.
   Una asignación es { puesto, num, jug, j1, j2, grupo, pg, pp, dif, pf, pc, lic1, lic2 }: el número de la columna (desde 0), -1 si «no hay» (solo donde se permite)
   o null si todavía no se ha elegido. Nada de esto se guarda: se pregunta cada vez. Sin dependencias del navegador: lo usan publicar.html y las pruebas. */
(function (raiz) {
  'use strict';

  const CA = typeof module !== 'undefined' && module.exports ? require('./clasifaccess.js') : raiz.ClasifAccess;
  const F = typeof module !== 'undefined' && module.exports ? require('./formato.js') : raiz.Formato;
  const RELLENO = /^X{2,}\s+X{2,}\s*-\s*Z{2,}\s+Z{2,}$/i;
  const ES_CIFRA = /^-?\d{1,3}(?:[.,]\d{3})+$|^-?\d+$/;      // con punto o con coma; el separador de miles de verdad se elige en «Comprobar el formato»
  const MAX_FILAS_HOJA = 1000, MAX_COLUMNAS_HOJA = 60, MAX_FALLOS_POR_TIPO = 3;

  // Los datos que se piden, en el orden en que salen. nada: lo que dice la opción «no hay» (sin ella, hay que elegir columna). excel: solo en Excel.
  const CAMPOS = [
    { k: 'puesto', rot: 'Puesto', nada: 'No hay: el orden de las filas' },
    { k: 'num', rot: 'Nº de pareja' },
    { k: 'jug', rot: 'Jugadores (los dos juntos)', jugadores: true },
    { k: 'j1', rot: 'Jugador 1 (si van separados)', jugadores: true },
    { k: 'j2', rot: 'Jugador 2 (si van separados)', jugadores: true },
    { k: 'grupo', rot: 'Grupo', nada: 'No hay: todos en el grupo A' },
    { k: 'pg', rot: 'Ganadas' },
    { k: 'pp', rot: 'Perdidas' },
    { k: 'dif', rot: 'Diferencia', nada: 'No hay: calcularla' },
    { k: 'pf', rot: 'A favor' },
    { k: 'pc', rot: 'En contra' },
    { k: 'lic1', rot: 'Licencia 1', nada: 'No hay', excel: true },
    { k: 'lic2', rot: 'Licencia 2', nada: 'No hay', excel: true },
  ];
  const ROT = Object.fromEntries(CAMPOS.map((c) => [c.k, c.rot.replace(/ \(.*\)$/, '')]));
  const limpia = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const sinTilde = (t) => limpia(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[._]+/g, ' ');
  const vacio = (v) => v === null || v === undefined || v === '';
  const entero = (v) => {
    if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
    const t = limpia(v).replace(/\s/g, '');
    return ES_CIFRA.test(t) ? parseInt(t.replace(/[.,]/g, ''), 10) : NaN;
  };
  const esCifra = (v) => !isNaN(entero(v)) && !vacio(v);
  const nombreCol = (tabla, j) => (limpia(tabla.titulos[j]) ? `«${limpia(tabla.titulos[j])}»` : `la columna ${j + 1}`);

  // Una fecha en aaaa-mm-dd, dd/mm/aaaa, de Excel (número) o Date; null si no es una fecha que exista (31/02) o es de otro siglo.
  function fechaValida(v) {
    let d = null, y, mo, da, m;
    if (v instanceof Date) d = v;
    else if (typeof v === 'number' && v > 20000 && v < 80000) d = new Date(Math.round((v - 25569) * 864e5));
    else if (typeof v === 'string') {
      if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim()))) [y, mo, da] = [+m[1], +m[2], +m[3]];
      else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim()))) [da, mo, y] = [+m[1], +m[2], +m[3]];
      if (m) { d = new Date(Date.UTC(y, mo - 1, da)); if (d.getUTCDate() !== da || d.getUTCMonth() !== mo - 1) d = null; }
    }
    if (typeof v === 'string' && (!d || isNaN(d))) return F.fechaAuto(v);      // mes/día/año o con puntos: el orden que dé una fecha que exista
    if (!d || isNaN(d)) return null;
    const año = d.getUTCFullYear();
    return año < 2000 || año > 2100 ? null : `${año}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }

  /* ---------- tabla de un Excel ---------- */
  function columnasDeCifras(filas, n) {
    let c = 0;
    for (let j = 0; j < n; j++) if (filas.filter((f) => esCifra(f[j])).length >= 0.8 * filas.length) c++;
    return c;
  }
  function tablaExcel(libro, XLSX) {
    for (const nombre of libro.SheetNames || []) {
      const ws = libro.Sheets && libro.Sheets[nombre];
      if (!ws || !ws['!ref']) continue;
      const rg = XLSX.utils.decode_range(ws['!ref']);
      if (rg.e.r - rg.s.r + 1 > MAX_FILAS_HOJA || rg.e.c - rg.s.c + 1 > MAX_COLUMNAS_HOJA) continue;
      const todas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
      const h = todas.slice(0, 10).findIndex((f) => f.filter((c) => typeof c === 'string' && limpia(c)).length >= 5);
      if (h < 0) continue;
      const n = Math.max(...todas.slice(h).map((f) => f.length));
      const filas = todas.slice(h + 1).map((f, i) => ({ celdas: Array.from({ length: n }, (_, j) => (vacio(f[j]) ? '' : typeof f[j] === 'string' ? limpia(f[j]) : f[j])), n: h + i + 2 }))
        .filter((f) => f.celdas.some((c) => c !== ''));
      if (filas.length < 3 || columnasDeCifras(filas.map((f) => f.celdas), n) < 5) continue;
      const titulos = Array.from({ length: n }, (_, j) => limpia(todas[h][j]));
      return { origen: 'excel', hoja: nombre, titulos, filas, datos: datosDeExcel(titulos, filas) };
    }
    return null;
  }
  // El nombre y la fecha del campeonato, si alguna columna los repite igual en todas las filas (como hace Access).
  function datosDeExcel(titulos, filas) {
    const d = { nombre: null, fecha: null, partidas: null };
    for (let j = 0; j < titulos.length; j++) {
      const vs = filas.map((f) => f.celdas[j]);
      if (vs.some((v) => v === '') || vs.some((v) => v !== vs[0])) continue;
      const v = vs[0], t = sinTilde(titulos[j]);
      if (d.fecha === null && fechaValida(v)) d.fecha = fechaValida(v);
      else if (d.nombre === null && typeof v === 'string' && v.length >= 4 && /nombre|torneo|campeonato|competicion/.test(t)) d.nombre = v;
    }
    return d;
  }

  /* ---------- lo que se puede adivinar ---------- */
  const TITULOS = [['puesto', /posicion|puesto|clasif|\bclas\b|lugar|^orden/], ['dif', /\bdif|saldo|balance|diferencia/], ['pf', /favor|puntosf|^pf$|\bpf\b/], ['pc', /contra|puntosc|^pc$|\bpc\b/],
    ['pp', /perd|^pp$|\bper\b|derrot/], ['pg', /gan|^pg$|\bpg\b|victor/], ['num', /^n$|^n[º°o]|\bnum|numero|^nro|pareja/]];
  function adivinar(tabla) {
    const a = Object.fromEntries(CAMPOS.map((c) => [c.k, null]));
    const n = tabla.titulos.length, usada = new Set();
    const cols = Array.from({ length: n }, (_, j) => tabla.filas.map((f) => f.celdas[j]));
    const todas = (j, fn) => cols[j].filter((v) => fn(v)).length >= 0.8 * cols[j].length;
    const poner = (k, j) => { if (a[k] === null && !usada.has(j)) { a[k] = j; usada.add(j); } };
    for (let j = 0; j < n; j++) {
      if (todas(j, (v) => typeof v === 'string' && / [-–—] /.test(v)) && new Set(cols[j]).size > 1) poner('jug', j);   // las parejas son distintas: el nombre del torneo, que se repite, no
      else if (todas(j, (v) => typeof v === 'string' && /^[A-Za-zÑñ]$/.test(v))) poner('grupo', j);
    }
    for (let j = 0; j < n; j++) {
      if (usada.has(j)) continue;
      const t = sinTilde(tabla.titulos[j]);
      if (/licencia|\blic\b/.test(t) && !todas(j, esCifra)) { poner(a.lic1 === null ? 'lic1' : 'lic2', j); continue; }
      if (/jugador ?(1|a|uno)\b|\bj ?1\b/.test(t)) { poner('j1', j); continue; }
      if (/jugador ?(2|b|dos)\b|\bj ?2\b/.test(t)) { poner('j2', j); continue; }
      if (!todas(j, esCifra)) continue;
      const hit = TITULOS.find(([k, re]) => a[k] === null && re.test(t));
      if (hit) poner(hit[0], j);
    }
    for (const k of ['lic1', 'lic2']) if (a[k] === null) a[k] = -1;      // las licencias son opcionales
    return a;
  }

  /* ---------- aplicar la asignación ---------- */
  const elegida = (v) => typeof v === 'number' && v >= 0;
  function aplicar(tabla, asig, edit, fmt) {
    const fallos = [];
    const fx = fmt ? F.completar(fmt) : null, ent = fx ? (v) => F.entero(v, fx) : entero;
    const datos = Object.assign({}, tabla.datos, edit || {});
    const a = Object.assign(Object.fromEntries(CAMPOS.map((c) => [c.k, null])), asig || {});
    const excel = tabla.origen === 'excel';
    // 1. ¿Está todo elegido, y cada columna para un solo dato?
    for (const c of CAMPOS) if (!c.jugadores && !c.excel && vacio(a[c.k])) fallos.push(c.nada ? `Falta decir qué columna es «${ROT[c.k]}», o elegir «${c.nada}».` : `Falta decir qué columna es «${ROT[c.k]}».`);
    if (!elegida(a.jug) && !(elegida(a.j1) && elegida(a.j2))) fallos.push('Falta decir dónde están los jugadores: en una columna («Jugadores») o en dos («Jugador 1» y «Jugador 2»).');
    const usos = new Map();
    for (const c of CAMPOS) if (elegida(a[c.k]) && !(elegida(a.jug) && (c.k === 'j1' || c.k === 'j2')) && (excel || !c.excel)) usos.set(a[c.k], [...(usos.get(a[c.k]) || []), ROT[c.k]]);
    for (const [j, ks] of usos) if (ks.length > 1) fallos.push(`La misma columna (${nombreCol(tabla, j)}) está elegida para dos datos: ${ks.join(' y ')}. Cada dato va en su columna.`);
    if (fallos.length) return { r: null, fallos, muestra: [] };

    // 2. Las filas
    const dePdf = tabla.origen === 'pdf';
    const donde = (f) => (dePdf ? `Página ${f.pag}, línea ${f.n}` : `Fila ${f.n}`);
    const cel = (f, k) => (elegida(a[k]) ? f.celdas[a[k]] : '');
    const malas = {}, aviso = (tipo, msg) => { (malas[tipo] = malas[tipo] || []).push(msg); };
    const reales = { A: [], B: [] }, ficticias = [], muestra = [];
    for (const f of tabla.filas) {
      const dados = ['puesto', 'num', 'pg', 'pp', 'dif', 'pf', 'pc', 'grupo', 'jug', 'j1', 'j2'].filter((k) => elegida(a[k]));
      if (dados.every((k) => limpia(cel(f, k)) === '')) continue;
      const dd = donde(f);
      const x = { _donde: dePdf ? `página ${f.pag}, línea ${f.n}` : `fila ${f.n}`, _ref: f.n, _hoja: dePdf ? 'PDF' : tabla.hoja };
      let bien = true;
      const numero = (k) => {
        const v = ent(cel(f, k));
        if (isNaN(v)) { aviso('cifra', `${dd}: ${ROT[k]} no es un número entero (pone «${limpia(cel(f, k))}»).`); bien = false; }
        return v;
      };
      const num = numero('num'), pg = numero('pg'), pp = numero('pp'), pf = numero('pf'), pc = numero('pc');
      const puesto = elegida(a.puesto) ? numero('puesto') : null;
      const dif = elegida(a.dif) ? numero('dif') : pf - pc;
      let nombres, jug = null, marcada = false, ficticia = false;
      if (fx) {
        let partes = elegida(a.jug) ? [limpia(cel(f, 'jug'))] : [limpia(cel(f, 'j1')), limpia(cel(f, 'j2'))];
        if (fx.retiradas.v !== 'no') { const q = partes.map((t) => F.quitarMarca(t, fx)); partes = q.map((y) => y.texto); marcada = q.some((y) => y.marcada); }
        ficticia = F.esDescanso(partes, fx);
        if (ficticia) nombres = ['XXX XXX', 'ZZZ ZZZ'];
        else {
          const p = F.pareja(elegida(a.jug) ? partes[0] : partes, fx);
          if (p.error) { aviso('jugadores', `${dd}: ${elegida(a.jug) ? `en ${nombreCol(tabla, a.jug)} ` : ''}${p.error} (pone «${partes.join(' | ')}»).`); bien = false; nombres = null; }
          else { nombres = p.nombres; jug = p.jug || null; }
        }
      } else if (elegida(a.jug)) {
        const t = limpia(cel(f, 'jug')), p = t.split(/\s+[-–—]\s+/);
        nombres = p.length === 2 && p[0] && p[1] ? p : null;
        if (!nombres) { aviso('jugadores', `${dd}: en ${nombreCol(tabla, a.jug)} no veo a los dos jugadores separados por « - » (pone «${t}»).`); bien = false; }
      } else {
        nombres = [limpia(cel(f, 'j1')), limpia(cel(f, 'j2'))];
        if (!nombres[0] || !nombres[1]) { aviso('jugadores', `${dd}: falta el nombre de un jugador.`); bien = false; }
      }
      const pareja = nombres ? nombres.join(' - ') : '';
      if (!fx) ficticia = !!nombres && RELLENO.test(pareja);
      let g = 'A';
      if (elegida(a.grupo)) {
        g = fx ? (fx.grupos.v === 'uno' ? 'A' : F.grupo(cel(f, 'grupo'), fx)) : limpia(cel(f, 'grupo')).toUpperCase();
        if (g !== 'A' && g !== 'B' && !ficticia) { aviso('grupo', `${dd}: el grupo es «${limpia(cel(f, 'grupo'))}»: solo caben el grupo A y el B.`); bien = false; }
      }
      let lic = [null, null], licOrig = ['', ''];
      if (excel) {
        lic = ['lic1', 'lic2'].map((k) => (ficticia || !elegida(a[k]) ? 'NO' : fx ? F.licencia(cel(f, k), fx) : CA.licencia(cel(f, k))));
        licOrig = ['lic1', 'lic2'].map((k) => limpia(cel(f, k)));
        if (!ficticia && lic.some((l) => l === null)) { aviso('licencia', `${dd}: la licencia «${licOrig[lic.findIndex((l) => l === null)]}» no tiene la forma ${fx ? ({ a: '46/0921', b: '460921', c: '921' }[fx.licencias.v] || `de tu ejemplo «${fx.licencias.txt}»`) : '46/0921'}.`); bien = false; }
      }
      if (muestra.length < 3) muestra.push({ puesto: puesto === null ? '' : isNaN(puesto) ? limpia(cel(f, 'puesto')) : puesto, grupo: elegida(a.grupo) ? limpia(cel(f, 'grupo')) : 'A', num: isNaN(num) ? limpia(cel(f, 'num')) : num,
        pareja: pareja || limpia(elegida(a.jug) ? cel(f, 'jug') : ''), pg: isNaN(pg) ? limpia(cel(f, 'pg')) : pg, pp: isNaN(pp) ? limpia(cel(f, 'pp')) : pp, dif: isNaN(dif) ? limpia(cel(f, 'dif')) : dif,
        pf: isNaN(pf) ? limpia(cel(f, 'pf')) : pf, pc: isNaN(pc) ? limpia(cel(f, 'pc')) : pc });
      if (!bien) continue;
      if (dif !== pf - pc) aviso('dif', `${dd} (pareja ${num}): la diferencia no cuadra. En el archivo pone ${dif}, pero «A favor» menos «En contra» da ${pf - pc}.`);
      Object.assign(x, { puesto, num, pareja, zona: null, pg, pp, dif, pf, pc, lic1: dePdf ? null : lic[0], lic2: dePdf ? null : lic[1], ret: null, caso: null });
      if (excel) Object.assign(x, { nombres, licOrig });
      if (jug) x.jug = jug;
      if (marcada && !ficticia) x.marcada = true;
      if (ficticia) { x.ficticia = true; if (excel) { x.lic1 = 'NO'; x.lic2 = 'NO'; } ficticias.push({ x, deB: g === 'B', f }); } else reales[g].push({ x, f });
    }
    // 3. Puestos: los del archivo o el orden de las filas. El relleno XXX es la última del A y el B empieza después (igual que al leer solo).
    const r = { origen: dePdf ? 'pdf' : 'access', estructura: [], celdasError: [], largas: [], datos: { nombre: limpia(datos.nombre) || null, fecha: null, lugar: null, organizador: null, partidas: null },
      grupos: { A: [], B: [] }, sust: [], lineasMalas: [], rellenos: ficticias.length };
    if (dePdf) r.paginas = tabla.filas.reduce((m, f) => Math.max(m, f.pag), 0); else r.partidasDeducidas = true;
    for (const g of ['A', 'B']) reales[g].forEach(({ x }, i) => { if (!elegida(a.puesto)) x.puesto = i + 1; r.grupos[g].push(x); });
    let fin = Math.max(0, ...r.grupos.A.map((x) => x.puesto), ...ficticias.filter((q) => !q.deB && elegida(a.puesto)).map((q) => q.x.puesto));
    for (const { x, deB } of ficticias) {
      if (deB && elegida(a.puesto)) for (const y of r.grupos.B) if (y.puesto > x.puesto) y.puesto--;
      if (deB || !elegida(a.puesto)) x.puesto = ++fin;
      r.grupos.A.push(x);
    }
    const iso = fx ? (/^\d{4}-\d{2}-\d{2}$/.test(limpia(datos.fecha)) ? F.fecha(limpia(datos.fecha), { fecha: { v: 'amd' } }) : F.fecha(datos.fecha, fx)) : fechaValida(datos.fecha);
    r.datos.fecha = iso;
    if (!r.datos.nombre) fallos.push('Falta el nombre del campeonato.');
    if (!iso) fallos.push(vacio(datos.fecha) ? 'Falta la fecha del campeonato.' : `La fecha «${limpia(datos.fecha)}» no es una fecha válida (escríbela como 12/03/2027).`);
    const np = vacio(datos.partidas) ? NaN : ent(datos.partidas);
    if (!isNaN(np)) r.datos.partidas = np;
    else {            // partidas: las que suman ganadas + perdidas en el grupo A (la cifra más repetida)
      const cuenta = new Map();
      for (const x of r.grupos.A) cuenta.set(x.pg + x.pp, (cuenta.get(x.pg + x.pp) || 0) + 1);
      if (cuenta.size) { r.datos.partidas = [...cuenta].sort((p, q) => q[1] - p[1] || q[0] - p[0])[0][0]; r.partidasDeducidas = true; }
    }

    // 4. Las comprobaciones: diferencia, nº de pareja repetido, puestos seguidos y partidas iguales en el grupo A
    if (!r.grupos.A.length && !Object.keys(malas).length) fallos.push('No hay ninguna pareja del grupo A con estas columnas.');
    const vistas = new Map();
    for (const x of [...r.grupos.A, ...r.grupos.B]) { if (vistas.has(x.num)) aviso('num', `El nº de pareja ${x.num} sale dos veces (${vistas.get(x.num)._donde} y ${x._donde}).`); else vistas.set(x.num, x); }
    for (const g of ['A', 'B']) {
      const ps = r.grupos[g].map((x) => x.puesto).sort((p, q) => p - q);
      const i = ps.findIndex((p, k) => p !== k + 1);
      if (i >= 0) aviso('puesto', `Grupo ${g}: los puestos tienen que ir seguidos, desde el 1. ${ps[i] === ps[i - 1] ? `El puesto ${ps[i]} sale dos veces` : `No hay puesto ${i + 1}`}.`);
    }
    if (r.grupos.A.length) {
      const cuenta = new Map();
      for (const x of r.grupos.A) cuenta.set(x.pg + x.pp, (cuenta.get(x.pg + x.pp) || 0) + 1);
      const comun = [...cuenta].sort((p, q) => q[1] - p[1] || q[0] - p[0])[0][0];
      for (const x of r.grupos.A) if (x.pg + x.pp !== comun) aviso('partidas', `${x._donde[0].toUpperCase() + x._donde.slice(1)} (pareja ${x.num}): tiene ${x.pg} ganadas y ${x.pp} perdidas, que son ${x.pg + x.pp} partidas, y la mayoría del grupo A tiene ${comun}.`);
    }
    for (const lista of Object.values(malas)) {
      fallos.push(...lista.slice(0, MAX_FALLOS_POR_TIPO));
      if (lista.length > MAX_FALLOS_POR_TIPO) fallos.push(`… y ${lista.length - MAX_FALLOS_POR_TIPO} filas más con el mismo fallo.`);
    }
    return { r: fallos.length ? null : r, fallos, muestra };
  }

  /* Lo que el paso «Comprobar el formato» necesita de una tabla con sus columnas ya asignadas: las filas tal como vienen (jugadores, grupo, licencias, cifras como texto)
     y la fecha escrita. leer(fmt) devuelve lo mismo que aplicar. */
  function origen(tabla, asig, datos) {
    const a = Object.assign(Object.fromEntries(CAMPOS.map((c) => [c.k, null])), asig || {});
    const dePdf = tabla.origen === 'pdf', excel = tabla.origen === 'excel';
    const cel = (f, k) => (elegida(a[k]) ? f.celdas[a[k]] : '');
    const texto = (v) => (v === null || v === undefined ? '' : String(v));
    const filas = tabla.filas.filter((f) => ['puesto', 'num', 'pg', 'pp', 'dif', 'pf', 'pc', 'grupo', 'jug', 'j1', 'j2'].some((k) => elegida(a[k]) && limpia(cel(f, k)) !== ''))
      .map((f) => ({ ref: dePdf ? `página ${f.pag}, línea ${f.n}` : `fila ${f.n}`, partes: elegida(a.jug) ? [limpia(cel(f, 'jug'))] : [limpia(cel(f, 'j1')), limpia(cel(f, 'j2'))],
        grupo: elegida(a.grupo) ? texto(cel(f, 'grupo')) : '', lics: excel ? ['lic1', 'lic2'].map((k) => limpia(cel(f, k))) : [],
        numeros: ['puesto', 'num', 'pg', 'pp', 'dif', 'pf', 'pc'].map((k) => cel(f, k)).filter((v) => typeof v === 'string'), celdas: f.celdas }));
    return { tipo: 'columnas', destino: dePdf ? 'pdf' : 'access', excel, porSeparado: !elegida(a.jug), hayGrupo: elegida(a.grupo), fechas: [datos && datos.fecha], titulosGrupo: [], filas, titulos: tabla.titulos,
      crudo: (n) => ({ titulos: tabla.titulos, filas: filas.slice(0, n).map((f) => f.celdas.map(texto)) }), leer: (fmt) => aplicar(tabla, asig, datos, fmt) };
  }

  const API = { CAMPOS, tablaExcel, adivinar, aplicar, fechaValida, origen };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Columnas = API;
})(typeof window !== 'undefined' ? window : globalThis);
