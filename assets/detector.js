/* El DETECTOR: entiende una tabla de un Excel aunque sus columnas se llamen de otra forma o vayan en otro orden, y la deja en el modelo común (assets/modelo.js).
   - tablas(libro, XLSX): las hojas que son una tabla (una fila de títulos y filas debajo).
   - detectar(tabla): la FORMA de las filas (mesa = una fila por mesa con las dos parejas; pareja-partida = una fila por pareja y partida; pareja = una fila por pareja con su clasificación;
     jugador = una fila por jugador) y qué columna es cada papel. Cada papel puntúa por el título (sinónimos, sin tildes) y por la forma de los valores. Decide solo si puntúa 0,8 o más y
     le saca 0,2 al segundo candidato; si no, queda sin decidir y la mesa elige. Solo por la forma de los valores un papel nunca pasa de 0,45.
   - asignacion(det): los papeles decididos { papel: columna }. La mesa puede cambiarla antes de leer.
   - leer(tabla, asig, opc): lee las filas con esa asignación y devuelve lo mismo que el Excel de Access con todas las rondas (assets/detalleaccess.js: partidas con su rs y sus avisos),
     más `modelo` y `lista` { hay, faltan, avisos, bloqueos, publica } (modelo.revisar) para que la mesa vea qué hay y qué falta antes de publicar. Nada se inventa: lo que no está queda vacío.
   La forma «pareja» (una fila por pareja) se lee con columnas.js («¿Dónde está cada dato?»), que ya existía; aquí solo se reconoce.
   Sin dependencias del navegador: lo usan publicar.html y las pruebas en Node. */
(function (raiz) {
  'use strict';

  const nodo = typeof module !== 'undefined' && module.exports;
  const MO = nodo ? require('./modelo.js') : raiz.Modelo;
  const F = nodo ? require('./formato.js') : raiz.Formato;
  const CC = nodo ? require('./columnas.js') : raiz.Columnas;

  const MAX_FILAS = 3000, MAX_COLUMNAS = 40, MAX_PARTIDAS = 16, MIN_FILAS = 3;
  const sinTilde = F.sinTilde;
  const limpia = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const norm = (t) => limpia(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ºª°]+/g, ' ').trim();
  const vacia = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const entero = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? v : NaN) : typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? parseInt(v, 10) : NaN);
  const lista = (a) => (a.length <= 6 ? a.join('; ') : a.slice(0, 6).join('; ') + '…');

  /* ---------- las tablas de un libro ---------- */
  function tablas(libro, XLSX, min) {
    const out = [];
    for (const hoja of libro.SheetNames || []) {
      const ws = libro.Sheets && libro.Sheets[hoja];
      if (!ws || !ws['!ref']) continue;
      const rg = XLSX.utils.decode_range(ws['!ref']);
      if (rg.e.r - rg.s.r + 1 > MAX_FILAS || rg.e.c - rg.s.c + 1 > MAX_COLUMNAS) continue;
      const todas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
      const h = todas.slice(0, 10).findIndex((f) => f.filter((c) => typeof c === 'string' && limpia(c)).length >= 3);
      if (h < 0) continue;
      const n = Math.max(...todas.slice(h).map((f) => f.length));
      const filas = todas.slice(h + 1).map((f, i) => ({ celdas: Array.from({ length: n }, (_, j) => (vacia(f[j]) ? '' : typeof f[j] === 'string' ? limpia(f[j]) : f[j])), n: h + i + 2 })).filter((f) => f.celdas.some((c) => c !== ''));
      if (filas.length < (min || MIN_FILAS)) continue;
      out.push({ origen: 'excel', hoja, titulos: Array.from({ length: n }, (_, j) => limpia(todas[h][j])), filas });
    }
    return out;
  }

  /* ---------- los papeles: título (sinónimos) y forma de los valores ---------- */
  const RIVAL = /rival|contrincante|contrario|oponente|adversari/, TANTOS = /tantos|puntos|\bpts\b/;
  const int = (lo, hi) => (v) => { const n = entero(v); return n >= lo && n <= hi; };
  const LICENCIA = (v) => { const t = limpia(v); return int(1, 999999)(v) || /^\d{2}\s*\/\s*\d{1,4}$/.test(t) || /^(no|f\w*)$/i.test(t); };
  const LICENCIA_SOLA = (v) => /^\d{2}\s*\/\s*\d{1,4}$/.test(limpia(v)) || int(1000, 999999)(v);      // solo por su forma: NN/NNNN o un entero largo (una cifra pequeña puede ser cualquier cosa)
  const NOMBRE = (v) => typeof v === 'string' && /[A-Za-zÀ-ÿ]{2}/.test(v) && !/^\d+$/.test(v.trim()) && v.trim().length >= 3;
  const FECHA = (v) => !!CC.fechaValida(v);
  const ROLES = {
    partida: { t: (s) => /^(ronda|partida|jornada|turno|rd|r|part)$/.test(s) || /\b(ronda|partida|jornada)\b/.test(s), v: int(1, MAX_PARTIDAS) },
    mesa: { t: (s) => /\b(mesa|tablero)\b/.test(s), v: int(1, 999) },
    pareja: { t: (s) => !RIVAL.test(s) && !/jugador|nombre|lic/.test(s) && /pareja|equipo|dorsal|^n$|^n[º°o]$|^nro|^num|numero|^id$/.test(s), v: int(1, 999) },
    rival: { t: (s) => RIVAL.test(s) && !TANTOS.test(s), v: int(1, 999) },
    tantos: { t: (s) => !RIVAL.test(s) && !/contra|recibid|encajad|total|dif/.test(s) && (TANTOS.test(s) || /favor|\bpf\b/.test(s)), v: int(0, 99999) },
    tantosContra: { t: (s) => !RIVAL.test(s) && (/contra|recibid|encajad/.test(s) || /^pc$/.test(s)) && (TANTOS.test(s) || /^pc$/.test(s) || /contra/.test(s)), v: int(0, 99999) },
    tantosRival: { t: (s) => RIVAL.test(s) && TANTOS.test(s), v: int(0, 99999) },
    ganadas: { t: (s) => /\bgan|victor|^pg$/.test(s), v: int(0, 99) },
    perdidas: { t: (s) => /perd|derrot|^pp$/.test(s), v: int(0, 99) },
    dif: { t: (s) => /(^|\s)(dif|diferencia|saldo|balance)/.test(s), v: (v) => Number.isInteger(entero(v)) },
    puestoFinal: { t: (s) => /(puesto|posicion|clasificacion|lugar) (final|definitiv)/.test(s) || /^final$/.test(s), v: int(1, 999) },
    puesto: { t: (s) => /^(puesto|posicion|clasificacion|lugar|orden|pos|clas)$/.test(s), v: int(1, 999) },
    grupo: { t: (s) => /^(grupo|zona|cat|categoria|grp)$/.test(s), v: (v) => /^[A-Za-zÑñ]$/.test(String(v).trim()), solo: (v) => /^[A-Za-zÑñ]$/.test(String(v).trim()) },
    sorteo: { t: (s) => /aleatori|sorteo|azar|random|desempate/.test(s), v: (v) => typeof v === 'number' || /^-?\d+([.,]\d+)?$/.test(String(v).trim()) },
    jugador1: { t: (s) => /^(?:jugador|jugadora|nombre|jug)(?: ?1| (?:a|uno|primer))(?: nombre y apellidos| nombre)?$/.test(s) || /^j ?1$/.test(s) || /primer jugador/.test(s), v: NOMBRE, solo: NOMBRE },
    jugador2: { t: (s) => /^(?:jugador|jugadora|nombre|jug)(?: ?2| (?:b|dos|segundo|segunda))(?: nombre y apellidos| nombre)?$/.test(s) || /^j ?2$/.test(s) || /segundo jugador/.test(s), v: NOMBRE, solo: NOMBRE },
    jugador: { t: (s) => /^(jugador|jugadora|nombre|nombre y apellidos|jugador nombre y apellidos)$/.test(s), v: NOMBRE, solo: NOMBRE },
    licencia1: { t: (s) => /^lic(?:encia)?(?: federativa)?(?: de)?(?: jugador| j)? ?(?:1|a|uno|primer)$/.test(s) || /^lic(?:encia)?(?: federativa)? (?:del )?(?:jugador|j) ?1$/.test(s), v: LICENCIA, solo: LICENCIA_SOLA },
    licencia2: { t: (s) => /^lic(?:encia)?(?: federativa)?(?: de)?(?: jugador| j)? ?(?:2|b|dos|segund[oa])$/.test(s) || /^lic(?:encia)?(?: federativa)? (?:del )?(?:jugador|j) ?2$/.test(s), v: LICENCIA, solo: LICENCIA_SOLA },
    licencia: { t: (s) => /^lic(encia)?s?$/.test(s) || /^licencia federativa$/.test(s), v: LICENCIA, solo: LICENCIA_SOLA },
    torneo: { t: (s) => /torneo|campeonato|competicion/.test(s), v: (v) => typeof v === 'string' && v.length >= 4 },
    fecha: { t: (s) => /fecha|^dia$/.test(s), v: FECHA, solo: FECHA },
  };
  // Qué papeles hacen falta para publicar cada forma (el resto es opcional)
  const OBLIGATORIOS = { mesa: ['partida', 'pareja', 'tantos', 'rival', 'tantosRival'], 'pareja-partida': ['partida', 'pareja', 'mesa', 'tantos'], pareja: ['pareja'], jugador: ['pareja'] };
  // Los papeles que se enseñan en el panel para cada forma, en orden
  const PAPELES = { mesa: ['partida', 'mesa', 'pareja', 'tantos', 'rival', 'tantosRival', 'jugador1', 'licencia1', 'jugador2', 'licencia2', 'sorteo', 'puestoFinal', 'torneo', 'fecha'],
    'pareja-partida': ['partida', 'mesa', 'pareja', 'tantos', 'tantosContra', 'jugador1', 'licencia1', 'jugador2', 'licencia2', 'sorteo', 'puestoFinal', 'torneo', 'fecha'] };
  const ROTULO = { partida: 'la ronda', mesa: 'la mesa', pareja: 'el número de pareja', rival: 'la pareja rival', tantos: 'los tantos', tantosContra: 'los tantos en contra', tantosRival: 'los tantos de la pareja rival', ganadas: 'las ganadas',
    perdidas: 'las perdidas', dif: 'la diferencia', puestoFinal: 'el puesto final', puesto: 'el puesto', grupo: 'el grupo', sorteo: 'el sorteo', jugador1: 'el jugador 1', jugador2: 'el jugador 2', jugador: 'el jugador', licencia1: 'la licencia del jugador 1',
    licencia2: 'la licencia del jugador 2', licencia: 'la licencia', torneo: 'el nombre del torneo', fecha: 'la fecha' };

  // Puntuación de una columna para un papel: 0,55 por el título y 0,45 si 4 de cada 5 valores tienen su forma. Solo por los valores, los papeles con una forma muy propia (solo: true) llegan a 0,45.
  function puntua(rol, titulo, celdas) {
    const R = ROLES[rol], porTitulo = R.t(norm(titulo)), llenas = celdas.filter((c) => !vacia(c));
    const fraccion = (fn) => llenas.length > 0 && llenas.filter((c) => fn(c)).length >= 0.8 * llenas.length;
    const porValor = fraccion(R.v);
    if (!porTitulo && !(R.solo && fraccion(R.solo))) return 0;
    return (porTitulo ? 0.55 : 0) + (porValor ? 0.45 : 0);
  }

  function detectar(tabla) {
    const n = tabla.titulos.length, cols = Array.from({ length: n }, (_, j) => tabla.filas.map((f) => f.celdas[j]));
    const cand = [];
    for (const rol of Object.keys(ROLES)) for (let j = 0; j < n; j++) { if (!tabla.titulos[j] && !ROLES[rol].solo) continue; const s = puntua(rol, tabla.titulos[j], cols[j]); if (s > 0) cand.push({ rol, col: j, s }); }
    cand.sort((a, b) => b.s - a.s || a.col - b.col);
    const elegido = {}, usada = new Set();
    for (const c of cand) if (!elegido[c.rol] && !usada.has(c.col)) { elegido[c.rol] = c; usada.add(c.col); }
    const roles = {};
    for (const [rol, c] of Object.entries(elegido)) {
      const otros = cand.filter((x) => x.rol === rol && x.col !== c.col && !usada.has(x.col)).map((x) => x.s), margen = c.s - Math.max(0, ...otros);
      roles[rol] = { col: c.col, titulo: tabla.titulos[c.col], conf: c.s, margen, decidido: c.s >= 0.8 && margen >= 0.2 };
    }
    const hay = (r) => !!roles[r], nombre = hay('jugador1') || hay('jugador2') || hay('jugador');
    const forma = hay('rival') || hay('tantosRival') ? 'mesa' : hay('partida') && hay('pareja') && (hay('tantos') || hay('mesa')) ? 'pareja-partida'
      : hay('pareja') && (hay('ganadas') || hay('perdidas') || hay('dif') || hay('tantos') || hay('puesto')) && !hay('partida') ? 'pareja' : hay('pareja') && nombre && !hay('tantos') && !hay('partida') ? 'jugador' : null;
    const pendientes = forma ? OBLIGATORIOS[forma].filter((r) => !(roles[r] && roles[r].decidido)) : [];
    return { forma, roles, pendientes, seguro: !!forma && !pendientes.length };
  }
  // Los papeles decididos (con 0,8 o más y 0,2 de ventaja): { papel: columna }
  const asignacion = (det) => Object.fromEntries(Object.entries(det.roles).filter(([, r]) => r.decidido).map(([k, r]) => [k, r.col]));
  // La sugerencia completa, para dejar marcados los desplegables aunque no se decidan solos: { papel: columna }
  const sugerencia = (det) => Object.fromEntries(Object.entries(det.roles).map(([k, r]) => [k, r.col]));

  // Para el panel: el primer libro con una tabla que se entienda. La forma «pareja» (una fila por pareja) sigue por columnas.js.
  function reconocer(libro, XLSX) {
    for (const tabla of tablas(libro, XLSX)) { const det = detectar(tabla); if (det.forma && det.forma !== 'pareja') return { tabla, det }; }
    return null;
  }

  /* ---------- leer ---------- */
  // Licencia: un entero de 1 a 999999 o NN/NNNN (V21 de contrato.js). Vacía, de otra provincia, NO o F = no federado FVD ('NO'). null = ilegible.
  function licencia(v) {
    const t = limpia(v);
    if (t === '' || /^(no|f\w*)$/i.test(t)) return 'NO';
    if (/^\d{1,6}$/.test(t)) return +t >= 1 ? +t : null;
    const m = /^(\d{2})\s*\/\s*(\d{1,4})$/.exec(t);
    if (!m) return null;
    return m[1] !== '46' ? 'NO' : +m[2] >= 1 ? +m[2] : null;
  }

  function leer(tabla, asig, opc) {
    opc = opc || {};
    asig = asig || {};
    const col = (r) => (typeof asig[r] === 'number' && asig[r] >= 0 ? asig[r] : -1), v = (f, r) => (col(r) < 0 ? '' : f.celdas[col(r)]);
    const forma = opc.forma || (asig.rival >= 0 || asig.tantosRival >= 0 ? 'mesa' : 'pareja-partida');
    const problemas = [...(opc.problemas || []).map((p) => ({ desde: 1, ...p }))], mal = [], t = { datos: {}, parejas: [], partidas: [], sust: [], lectura: {}, resto: {}, problemas };
    const bloquea = (cod, msg, desde) => problemas.push({ cod, gravedad: 'bloquea', msg, desde: desde || 1 }), avisa = (cod, msg, desde) => problemas.push({ cod, gravedad: 'avisa', msg, desde: desde || 1 });
    const num = (f, r) => { const x = v(f, r); if (vacia(x)) return null; const n = entero(x); if (isNaN(n)) mal.push(`fila ${f.n}: ${ROTULO[r]} no es un número`); return isNaN(n) ? undefined : n; };
    const faltan = (OBLIGATORIOS[forma] || []).filter((r) => col(r) < 0);
    if (faltan.length) bloquea('T11', `Falta decir qué columna es ${faltan.map((r) => ROTULO[r]).join(', ')}.`);
    const porPareja = new Map(), partidas = new Map();
    const pareja = (f, num_) => {
      if (num_ == null) return;
      let p = porPareja.get(num_);
      const datos = { n1: limpia(v(f, 'jugador1')), n2: limpia(v(f, 'jugador2')), l1: v(f, 'licencia1'), l2: v(f, 'licencia2'), sorteo: v(f, 'sorteo'), pf: v(f, 'puestoFinal'), fila: f.n };
      if (!p) { porPareja.set(num_, (p = { num: num_, ...datos, cambia: false })); return p; }
      for (const k of ['n1', 'n2']) if (datos[k] && p[k] && datos[k] !== p[k]) p.cambia = true; else if (datos[k] && !p[k]) p[k] = datos[k];
      for (const k of ['l1', 'l2', 'sorteo', 'pf']) if (vacia(p[k]) && !vacia(datos[k])) p[k] = datos[k];
      return p;
    };
    const dePartida = (k) => { if (!partidas.has(k)) partidas.set(k, { k, filas: [] }); return partidas.get(k); };
    let torneo0 = null, fecha0 = null;

    for (const f of faltan.length ? [] : tabla.filas) {
      const k = num(f, 'partida'), a = num(f, 'pareja'), b = forma === 'mesa' ? num(f, 'rival') : null, mesa = num(f, 'mesa');
      const ta = num(f, 'tantos'), tb = forma === 'mesa' ? num(f, 'tantosRival') : num(f, 'tantosContra');
      if (k === undefined || a === undefined || b === undefined || mesa === undefined || ta === undefined || tb === undefined) continue;
      if (k == null || a == null) { mal.push(`fila ${f.n}: falta ${k == null ? ROTULO.partida : ROTULO.pareja}`); continue; }
      if (k < 1 || k > MAX_PARTIDAS) { mal.push(`fila ${f.n}: la ronda tiene que estar entre 1 y ${MAX_PARTIDAS}`); continue; }
      if (torneo0 === null && col('torneo') >= 0 && !vacia(v(f, 'torneo'))) torneo0 = limpia(v(f, 'torneo'));
      if (fecha0 === null && col('fecha') >= 0 && CC.fechaValida(v(f, 'fecha'))) fecha0 = CC.fechaValida(v(f, 'fecha'));
      const pa = pareja(f, a); if (pa) pa.grupo = pa.grupo || limpia(v(f, 'grupo'));
      if (b != null) pareja({ celdas: [], n: f.n }, b);
      dePartida(k).filas.push({ f, a, b, mesa, ta, tb });
    }
    if (mal.length) bloquea('T01', `Hay filas que no se han podido leer, y no se publica sin ellas: ${lista(mal)}.`);
    if (!partidas.size) { if (!problemas.length) bloquea('T08', 'No he encontrado ninguna fila con ronda y pareja.'); }
    const cambian = [...porPareja.values()].filter((p) => p.cambia).map((p) => p.num);
    if (cambian.length) bloquea('T04', `Los nombres de ${cambian.length > 1 ? 'las parejas' : 'la pareja'} ${lista(cambian)} son distintos en sus filas.`);

    // otras hojas del mismo libro (opc.parejas: lista de { num, n1, n2, l1, l2, pf, grupo, fila, hoja }): se une por número de pareja. Lo que una dice y la otra no se completa; si dicen cosas distintas, decide la mesa (opc.decisiones['num:campo'] = 'a' | 'b'); sin decidir, no se publica.
    const diferencias = [], dec = opc.decisiones || {}, SEPARADOS = { n1: 'el jugador 1', n2: 'el jugador 2', l1: 'la licencia del jugador 1', l2: 'la licencia del jugador 2' };
    if (opc.parejas) {
      const otras = new Set(opc.parejas.map((e) => e.num)), sinPareja = [...porPareja.keys()].filter((q) => !otras.has(q)).sort((a, b) => a - b);
      if (opc.completas && sinPareja.length) bloquea('T13', `${sinPareja.length > 1 ? 'Las parejas' : 'La pareja'} ${lista(sinPareja)} ${sinPareja.length > 1 ? 'salen' : 'sale'} en los resultados y no ${sinPareja.length > 1 ? 'están' : 'está'} en la hoja de parejas.`);
      for (const e of opc.parejas) {
        let p = porPareja.get(e.num);
        if (!p) { porPareja.set(e.num, (p = { num: e.num, n1: '', n2: '', l1: '', l2: '', sorteo: '', pf: '', fila: e.fila, hoja: e.hoja, cambia: false })); }
        const fuente = p.hoja || tabla.hoja;
        for (const k of Object.keys(SEPARADOS)) {
          if (vacia(e[k])) continue;
          if (vacia(p[k])) { p[k] = e[k]; if (!p.hoja) { p.fila = e.fila; p.hoja = e.hoja; } continue; }
          const igual = k[0] === 'n' ? sinTilde(p[k]) === sinTilde(e[k]) : licencia(p[k]) === licencia(e[k]);
          if (igual) continue;
          const clave = `${e.num}:${k}`;
          if (dec[clave] === 'b') p[k] = e[k];
          else if (dec[clave] !== 'a') diferencias.push({ clave, num: e.num, campo: k, rotulo: SEPARADOS[k], a: { fuente, valor: limpia(p[k]) }, b: { fuente: e.hoja, valor: limpia(e[k]) } });
        }
        for (const k of ['pf', 'grupo']) if (vacia(p[k]) && !vacia(e[k])) p[k] = e[k];
      }
      if (diferencias.length) bloquea('T30', `Las hojas no dicen lo mismo en ${diferencias.length} sitio${diferencias.length > 1 ? 's' : ''} (${lista(diferencias.map((d) => `pareja ${d.num}, ${d.rotulo}`))}). Elige cuál vale.`);
    }

    // encuentros de cada ronda
    for (const [k, p] of partidas) {
      const enc = [];
      if (forma === 'mesa') {
        let sig = 0;
        for (const { a, b, mesa, ta, tb } of p.filas) {
          const m = mesa == null ? ++sig : mesa;
          if (b == null) enc.push({ mesa: m, izq: a, dcha: null, p_izq: null, p_dcha: null, t_izq: ta, t_dcha: null, estado: 'descanso' });
          else if (ta == null || tb == null) enc.push({ mesa: m, izq: a, dcha: b, p_izq: null, p_dcha: null, t_izq: null, t_dcha: null, estado: 'pendiente' });
          else enc.push({ mesa: m, izq: a, dcha: b, p_izq: ta > tb ? 1 : 0, p_dcha: tb > ta ? 1 : 0, t_izq: ta, t_dcha: tb, estado: 'jugada' });
        }
      } else {
        const porMesa = new Map();
        for (const x of p.filas) { const m = x.mesa == null ? 'sin' + x.f.n : x.mesa; if (!porMesa.has(m)) porMesa.set(m, []); porMesa.get(m).push(x); }
        for (const [m, xs] of [...porMesa].sort((a, b) => (typeof a[0] === 'number' ? a[0] : 1e9) - (typeof b[0] === 'number' ? b[0] : 1e9))) {
          const mesa = typeof m === 'number' ? m : null;
          if (xs.length > 2) { bloquea('T05', `La mesa ${mesa} de la ronda ${k} tiene ${xs.length} parejas (${xs.map((x) => x.a).join(', ')}) y tiene que haber dos.`, k); continue; }
          if (xs.length === 1) { enc.push({ mesa: null, izq: xs[0].a, dcha: null, p_izq: null, p_dcha: null, t_izq: xs[0].ta, t_dcha: null, estado: 'descanso' }); continue; }
          const [x, y] = xs;
          if (x.a === y.a) { enc.push({ mesa, izq: x.a, dcha: y.a, p_izq: null, p_dcha: null, t_izq: null, t_dcha: null, estado: 'pendiente' }); continue; }        // la misma pareja dos veces en la mesa: lo dice revisar() (T02)
          if (x.tb != null && y.ta != null && x.tb !== y.ta || y.tb != null && x.ta != null && y.tb !== x.ta) avisa('T21', `Ronda ${k}, mesa ${mesa}: los tantos de las dos parejas no se cruzan (lo que una hace, la otra lo recibe).`, k);
          if (x.ta == null || y.ta == null) enc.push({ mesa, izq: x.a, dcha: y.a, p_izq: null, p_dcha: null, t_izq: null, t_dcha: null, estado: 'pendiente' });
          else enc.push({ mesa, izq: x.a, dcha: y.a, p_izq: x.ta > y.ta ? 1 : 0, p_dcha: y.ta > x.ta ? 1 : 0, t_izq: x.ta, t_dcha: y.ta, estado: 'jugada' });
        }
      }
      t.partidas.push({ k, encuentros: enc });
    }
    t.partidas.sort((a, b) => a.k - b.k);

    // grupo B (opc.grupos = { corte, enB: números de pareja }): desde el corte, sus mesas son del grupo B y van detrás de las del A
    const enB = new Set(opc.grupos ? opc.grupos.enB : []);
    if (opc.grupos) {
      t.corte = opc.grupos.corte;
      for (const p of t.partidas) if (p.k >= t.corte) { for (const e of p.encuentros) if (enB.has(e.izq)) e.grupo = 'B'; p.encuentros.sort((a, b) => (a.grupo === 'B') - (b.grupo === 'B')); }
    }
    t.buscarB = !!opc.buscarB;

    // parejas: nombres y licencias (de la fila de la pareja)
    const nums = [...porPareja.keys()].sort((a, b) => a - b);
    const conNombre = nums.map((q) => porPareja.get(q)).filter((p) => p.n1 && p.n2), textos = conNombre.flatMap((p) => [p.n1, p.n2]);
    const orden = opc.orden || (textos.length && textos.every((x) => x.includes(',')) ? 'apn' : 'n12');
    const fmt = F.completar(opc.fmt || { jugadores: { orden } });
    const malNombre = [], malLic = [], dudosos = [], partes = opc.partes || {};
    let hayLic = false;
    for (const q of nums) {
      const p = porPareja.get(q), con = !!p.n1 && !!p.n2, r = con ? F.pareja([p.n1, p.n2], fmt) : null;
      if (r && r.error) malNombre.push(`fila ${p.fila}: ${r.error}`);
      if (r && !r.error && opc.plantilla) {      // plantilla oficial: un nombre de 4 palabras o más sin partículas no se parte solo
        [p.n1, p.n2].forEach((texto, j) => {
          const clave = `${q}-${j + 1}`;
          if (partes[clave]) { r.jug = r.jug || []; r.jug[j] = F.partirN12(texto, partes[clave]); r.nombres[j] = r.jug[j].completo; }
          else if (F.dudosoN12(texto)) dudosos.push({ clave, num: q, j: j + 1, texto: limpia(texto), opciones: F.opcionesN12(texto).map((o) => ({ valor: o, ...F.partirN12(texto, o) })) });
        });
      }
      const nombres = con && r && !r.error ? r.nombres : null, ls = [licencia(p.l1), licencia(p.l2)];
      if (ls.some((l) => l === null)) malLic.push(`fila ${p.fila}`);
      const lic = (i) => (nombres && typeof ls[i] === 'number' ? ls[i] : 'NO');
      if (nombres && (typeof ls[0] === 'number' || typeof ls[1] === 'number')) hayLic = true;
      t.parejas.push({ _donde: `fila ${p.fila}`, _ref: p.fila, _hoja: p.hoja || tabla.hoja, num: q, pareja: nombres ? nombres.join(' - ') : `Pareja ${q}`, nombres, ...(nombres && r.jug ? { jug: r.jug } : {}), ...(nombres ? {} : { sinNombre: true }), zona: null,
        ...(enB.has(q) ? { enB: true } : {}), lic1: lic(0), lic2: lic(1), licOrig: nombres ? [vacia(p.l1) ? '' : typeof ls[0] === 'number' ? '' : limpia(p.l1), vacia(p.l2) ? '' : typeof ls[1] === 'number' ? '' : limpia(p.l2)] : ['', ''], ret: null, caso: null,
        ...(vacia(p.sorteo) ? {} : { sorteo: Number(String(p.sorteo).replace(',', '.')) }), ...(vacia(p.pf) || isNaN(entero(p.pf)) ? {} : { puestoFinal: entero(p.pf) }) });
    }
    if (malLic.length) bloquea('T09', `Hay licencias que no se pueden leer (tiene que ser un número de 1 a 999999 o la forma 46/9999): ${lista(malLic)}.`);
    if (dudosos.length) bloquea('T12', `Hay ${dudosos.length} nombre${dudosos.length > 1 ? 's' : ''} que se puede${dudosos.length > 1 ? 'n' : ''} partir de varias maneras (pareja ${lista([...new Set(dudosos.map((d) => d.num))])}): di cuál es el nombre y cuáles los apellidos.`);
    if (malNombre.length) bloquea('T07', `No se pueden partir los nombres con ese orden: ${lista(malNombre)}.`);

    // datos del torneo: lo que escribe la mesa manda; si no, lo que repite el archivo; la fecha no se inventa
    const ed = opc.datos || {};
    let nombre = limpia(ed.nombre) || torneo0 || null;
    const fecha = limpia(ed.fecha) || fecha0 || null;
    if (!nombre) {
      nombre = limpia(String(opc.archivo || '').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[_\-]+/g, ' ')) || null;
      if (nombre && F.datoPersonal(nombre)) { nombre = null; bloquea('T27', 'El archivo no trae el nombre del torneo y el nombre del archivo parece llevar un teléfono, un correo o un número largo, y el nombre del torneo es público. Escribe el nombre del torneo.'); }
      if (nombre) avisa('T26', `El archivo no trae el nombre del torneo: se usa el nombre del archivo, «${nombre}».`);
    }
    if (!fecha) bloquea('T10', 'Falta la fecha del torneo: el archivo no la trae. Escríbela para poder publicar.');
    t.datos = { nombre, fecha, lugar: limpia(ed.lugar) || null, organizador: limpia(ed.organizador) || null };
    if (opc.rondas) t.nRondas = opc.rondas;
    t.lectura = { origen: 'access', estructura: [], celdasError: [], largas: [], lineasMalas: malNombre.map((m) => ({ pag: null, n: Number((/^fila (\d+)/.exec(m) || [])[1]), t: '', motivo: m.replace(/^fila \d+: /, '') })), rellenos: 0, partidasDeducidas: false };
    t.resto = { deDetalle: true, licAncha: true, ...(enB.size ? { jornadaB: t.corte } : {}) };
    t.conLic = hayLic;
    t.incompleto = t.parejas.some((p) => p.sinNombre);

    MO.clasificar(t);
    for (const a of MO.conPuestoFinal(t)) problemas.push({ cod: a.cod, gravedad: 'avisa', msg: a.msg, desde: 1 });      // el «Puesto final» del organizador manda; se anota una sola vez
    const ult = t.partidas[t.partidas.length - 1];
    if (ult) { const aMedias = ult.encuentros.some((e) => e.estado === 'pendiente'), sinRondas = t.nRondas && ult.k < t.nRondas; if (aMedias || sinRondas) ult.final = false; }
    const lista_ = MO.revisar(t);
    return Object.assign({ forma, modelo: t, lista: lista_, dudosos, diferencias }, paraElPanel(t, lista_, tabla));
  }

  // Lo mismo que deja el Excel de Access con todas las rondas (assets/detalleaccess.js), para que el panel lo trate igual
  function paraElPanel(t, lista_, tabla) {
    const vals = [...lista_.bloqueos.map((x) => ({ cod: x.cod, gravedad: 'bloquea', msg: x.msg, desde: x.desde || 1 })), ...lista_.avisos.map((x) => ({ cod: x.cod, gravedad: 'avisa', msg: x.msg, desde: 1 })),
      ...lista_.faltan.filter((x) => x.gravedad === 'avisa').map((x) => ({ cod: x.cod, gravedad: 'avisa', msg: x.texto + '.', desde: 1 }))];
    const descansos = [];
    for (const p of t.partidas) for (const e of p.encuentros) if (e.estado === 'descanso') descansos.push({ k: p.k, num: e.izq });
    // lo que bloquea desde una ronda bloquea también las siguientes (la clasificación se acumula)
    const partidas = t.partidas.map((p) => ({ k: p.k, rs: MO.aRs(t, p.k), vals: vals.filter((x) => x.gravedad === 'bloquea' && x.desde <= p.k) }));
    const sinNombre = t.parejas.filter((p) => p.sinNombre).map((p) => p.num).sort((a, b) => a - b);
    return { estructura: [], vals, partidas, datos: { nombre: t.datos.nombre, fecha: t.datos.fecha }, nParejas: t.parejas.length, nNombres: t.parejas.length - sinNombre.length, hayLicencias: !!t.conLic, incompleto: t.incompleto, sinNombre, preguntar: false,
      malNombre: t.lectura.lineasMalas.map((x) => x.motivo), descansos, porTiempo: [], repetidos: [], ignoraResumen: false, fuente: 'tabla', hoja: tabla.hoja };
  }

  const API = { tablas, detectar, asignacion, sugerencia, reconocer, leer, licencia, ROTULO, OBLIGATORIOS, PAPELES };
  if (nodo) module.exports = API; else raiz.Detector = API;
})(typeof window !== 'undefined' ? window : globalThis);
