/* Campeonato por equipos, contrato de datos 2.0: lee la hoja WEB, comprueba (E01 a E16), construye el JSON y la línea del índice.
   Contrato: docs/equipos/W2_contrato_equipos.md (repositorio privado). Sin dependencias del navegador: lo usa publicar.html y las pruebas en Node.
   Las licencias van en el JSON (solo se publica cifrado), pero NINGÚN mensaje repite el valor de una celda que pueda llevarla: se dice la celda, o la ronda, el encuentro y la mesa.
   La web no calcula nada: aquí solo se comprueba que las cuentas de la hoja cuadran. */
(function (raiz) {
  'use strict';
  const contrato = () => raiz.Contrato || require('./contrato.js');

  const META = ['id', 'nombre', 'organizador', 'tipo', 'temporada', 'fecha', 'lugar', 'n_equipos', 'n_jornadas', 'n_rondas', 'tantos_meta', 'puntos_ausencia', 'criterio', 'estado', 'jornada',
    'jornada_completa', 'mesas_pendientes', 'n_avisos', 'contacto', 'normativa_url', 'criterio1', 'criterio2', 'criterio3', 'criterio4', 'criterio5', 'n_vueltas'];
  const META_ENTEROS = ['n_equipos', 'n_jornadas', 'n_rondas', 'tantos_meta', 'puntos_ausencia', 'jornada', 'mesas_pendientes', 'n_avisos', 'n_vueltas'];
  // bloques: columna inicial (A = 0), última fila, cabeceras (fila 3) y tipo de cada columna: i entero, t texto, l licencia, b 1/0
  const bloque = (col, hasta, cab, tipo) => ({ col, hasta, cab: cab.split(' '), tipo });
  const B = {
    EQUIPOS: bloque(3, 13, 'id nombre anulado', 'itb'),
    PLANTILLAS: bloque(7, 403, 'equipo lic nombre apellido1 apellido2 cedido_de desde_jornada', 'iltttii'),
    ENCUENTROS: bloque(15, 138, 'ronda jornada fecha local visitante estado partidas_local partidas_visitante tantos_local tantos_visitante puntos_local puntos_visitante', 'iitiitiiiiii'),
    MESAS: bloque(28, 948, 'ronda local mesa estado ganador tantos_local tantos_visitante local1_lic local1_nombre local2_lic local2_nombre visitante1_lic visitante1_nombre visitante2_lic visitante2_nombre', 'iiittiiltltltlt'),
    CLASIFICACION_EQUIPOS: bloque(44, 13, 'puesto equipo pj puntos pg pp dp tf tc dt', 'iiiiiiiiii'),
    CLASIFICACION_JUGADORES: bloque(55, 403, 'puesto lic nombre equipo pj gan per tf tc dt', 'iltiiiiiii'),
    AVISOS: bloque(66, 103, 'codigo ronda equipo mesa lic texto', 'tiiilt'),
  };
  const MAX_FILA = 3000, MAX_COLUMNA = 80, MAX_TEXTO = 300, MAX_PARTE = 60, MAX_NOMBRE = 3 * MAX_PARTE + 2, MAX_JUGADORES = 400;
  const RE_LIC = /^([1-9][0-9]{0,5}|[0-9]{2}\/[0-9]{4}|(NO|F)[0-9]{1,6})$/;
  const RE_TEL = /[6-9](?:[\s.\-]?\d){8}|\+\s?\d{2}/;
  const RE_ID = /^[a-z0-9][a-z0-9-]{2,59}$/;
  const ESTADOS_ENCUENTRO = ['pendiente', 'en_juego', 'completo', 'anulado', 'descanso'];
  const ESTADOS_MESA = ['pendiente', 'jugada', 'ausencia', 'incomparecencia', 'no_cuenta'];
  // Calendarios fijados por la organización (Reglas.md), primera vuelta; en la segunda se cambia local por visitante.
  const FIJADOS = {
    7: ['1-2 3-4 5-6', '7-5 6-3 4-2', '7-1 5-3 6-4', '7-2 5-4 6-1', '7-6 1-3 5-2', '7-3 1-4 2-6', '7-4 5-1 2-3'],
    8: ['1-2 3-4 5-6 7-8', '7-5 4-1 6-3 8-2', '4-6 5-2 1-8 3-7', '6-1 8-5 2-3 7-4', '5-1 3-8 4-2 6-7', '1-7 8-4 5-3 2-6', '4-5 7-2 3-1 6-8'],
  };

  const letra = (c) => contrato().letra(c);
  const sinTilde = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const fechaValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

  // ¿Es la hoja WEB de un campeonato por equipos? Versión 2, o tipo «equipos» (para decir en llano que la versión no vale).
  function es(hoja) {
    if (!hoja) return false;
    if (hoja.A1 && /^\s*2(\.|$)/.test(String(hoja.A1.v))) return true;
    for (let f = 4; f <= 35; f++) if (hoja['A' + f] && hoja['A' + f].v === 'tipo') return !!hoja['B' + f] && hoja['B' + f].v === 'equipos';
    return false;
  }

  /* ---------- lectura ---------- */
  function leer(hoja) {
    const r = { a1: null, meta: {}, ref: {}, estructura: [], conError: [], largas: [], grande: false };
    for (const k of Object.keys(B)) r[k] = [];
    let max = 0, maxCol = 0;
    for (const k of Object.keys(hoja)) {
      const m = /^([A-Z]+)(\d+)$/.exec(k);
      if (!m) continue;
      max = Math.max(max, +m[2]); maxCol = Math.max(maxCol, [...m[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0));
    }
    if (max > MAX_FILA || maxCol > MAX_COLUMNA) { r.grande = true; return r; }
    const valor = (c, f) => {
      const x = hoja[letra(c) + f];
      if (!x) return null;
      if (x.t === 'e') { r.conError.push(letra(c) + f); return null; }
      let v = x.v;
      if (typeof v === 'string') { v = v.trim(); if (v.length > MAX_TEXTO) { r.largas.push(letra(c) + f); v = v.slice(0, MAX_TEXTO); } }
      if (typeof v === 'boolean') v = v ? 1 : 0;
      return v === undefined || v === '' ? null : v;
    };
    const convertir = (v, tipo, donde) => {
      if (v == null) return null;
      if (tipo === 't') return String(v);
      if (tipo === 'l') return String(v).replace(/\s+/g, '') || null;
      if (Number.isInteger(v) && Math.abs(v) <= 99999 && (tipo === 'i' || v === 0 || v === 1)) return v;
      r.estructura.push(`la celda ${donde} no tiene un número que valga`);
      return null;
    };
    const esperado = (c, f, texto) => { if (String(valor(c, f) ?? '') !== texto) r.estructura.push(`la celda ${letra(c)}${f} debería decir «${texto}»`); };
    r.a1 = hoja.A1 && typeof hoja.A1.v === 'string' && hoja.A1.t !== 'e' ? hoja.A1.v.trim() : null;
    esperado(0, 2, 'META'); esperado(0, 3, 'clave'); esperado(1, 3, 'valor');
    META.forEach((k, i) => {
      esperado(0, 4 + i, k);
      r.ref[k] = 'B' + (4 + i);
      const tipo = META_ENTEROS.includes(k) ? 'i' : k === 'jornada_completa' ? 'b' : 't';
      r.meta[k] = convertir(valor(1, 4 + i), tipo, 'B' + (4 + i));
    });
    for (const [nombre, b] of Object.entries(B)) {
      esperado(b.col, 2, nombre);
      b.cab.forEach((k, i) => esperado(b.col + i, 3, k));
      for (let f = 4; f <= max; f++) {
        const crudos = b.cab.map((k, i) => valor(b.col + i, f));
        if (crudos.every((v) => v == null)) continue;
        if (f > b.hasta && nombre !== 'PLANTILLAS') { r.estructura.push(`hay datos debajo del bloque ${nombre}, en la fila ${f}`); break; }
        const fila = { _f: f };
        b.cab.forEach((k, i) => { fila[k] = convertir(crudos[i], b.tipo[i], letra(b.col + i) + f); });
        r[nombre].push(fila);
      }
    }
    return r;
  }

  /* ---------- construcción del JSON ---------- */
  const solo = (f, claves) => Object.fromEntries(claves.split(' ').map((k) => [k, f[k] ?? null]));
  const lado = (f, l) => [1, 2].map((n) => ({ lic: f[`${l}${n}_lic`], nombre: f[`${l}${n}_nombre`] })).filter((p) => p.lic != null || p.nombre != null);
  const mesaDe = (f) => ({ mesa: f.mesa, estado: f.estado, ganador: f.ganador, tantos: [f.tantos_local, f.tantos_visitante], local: lado(f, 'local'), visitante: lado(f, 'visitante') });
  const porEncuentro = (r) => {
    const m = new Map();
    for (const f of r.MESAS) { const k = f.ronda + '|' + f.local; if (!m.has(k)) m.set(k, []); m.get(k).push(f); }
    for (const l of m.values()) l.sort((x, y) => x.mesa - y.mesa);
    return m;
  };

  function construir(r, publicado) {
    const m = r.meta, mesas = porEncuentro(r);
    const torneo = solo(m, 'id nombre organizador tipo temporada fecha lugar n_equipos n_jornadas n_rondas tantos_meta puntos_ausencia criterio estado contacto normativa_url');
    torneo.criterios = [1, 2, 3, 4, 5].map((i) => m['criterio' + i]).filter((x) => x != null);
    torneo.n_vueltas = m.n_vueltas;                                       // la última, como en la hoja
    return {
      version: r.a1, publicado, torneo,
      jornada: { numero: m.jornada, completa: m.jornada_completa === 1, mesas_pendientes: m.mesas_pendientes },
      equipos: r.EQUIPOS.map((e) => ({ id: e.id, nombre: e.nombre, anulado: e.anulado === 1, jugadores: r.PLANTILLAS.filter((p) => p.equipo === e.id).map((p) => solo(p, 'lic nombre apellido1 apellido2 cedido_de desde_jornada')) })),
      encuentros: r.ENCUENTROS.map((x) => {
        const suyas = x.visitante == null ? [] : (mesas.get(x.ronda + '|' + x.local) || []).map(mesaDe);
        const sinNada = x.estado === 'pendiente' && !suyas.some((q) => q.local.length || q.visitante.length);
        return { ...solo(x, 'ronda jornada fecha local visitante estado'), partidas: [x.partidas_local, x.partidas_visitante], tantos: [x.tantos_local, x.tantos_visitante], puntos: [x.puntos_local, x.puntos_visitante], mesas: sinNada ? [] : suyas };
      }),
      clasificacion_equipos: r.CLASIFICACION_EQUIPOS.map((f) => solo(f, B.CLASIFICACION_EQUIPOS.cab.join(' '))),
      clasificacion_jugadores: r.CLASIFICACION_JUGADORES.map((f) => solo(f, B.CLASIFICACION_JUGADORES.cab.join(' '))),
    };
  }

  // Todas las licencias de la hoja: las de las plantillas y las de las mesas (quien no está en ninguna plantilla solo sale ahí).
  const licenciasDe = (r) => [...new Set([...r.PLANTILLAS.map((p) => p.lic), ...r.MESAS.flatMap((f) => ['local1', 'local2', 'visitante1', 'visitante2'].map((k) => f[k + '_lic']))].filter(Boolean))];
  const literal = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Los avisos de la hoja, solo para el panel: nunca se publican. Sin licencias, tampoco las escritas dentro del texto: las de la hoja, enteras (nunca un trozo de otro número),
  // lo que venga detrás de «licencia» y todo lo que tenga forma de licencia (4 a 6 cifras, NN/NNNN, NO o F y cifras).
  function sinLicencias(t, licencias) {
    const una = (l) => literal(l).replace(/^(no|f)(?=\d)/i, '$1[\\s-]?').replace('/', '/\\s?');
    const suyas = licencias.length ? new RegExp(`(?<![0-9A-Za-z/]|\\d[.,])(?:${[...licencias].sort((x, y) => y.length - x.length).map(una).join('|')})(?![0-9A-Za-z/]|[.,]\\d)`, 'gi') : null;
    return (suyas ? t.replace(suyas, '…') : t)
      .replace(/(licencias?\s+)(?:\d{2}\/\s?\d{4}|(?:NO|F)?\d+)/gi, '$1…').replace(/(?<![\w\/])(?:\d{2}\/\s?\d{4}|(?:NO|F)\d{1,6}|\d{4,6})(?![\w\/])/gi, '…');
  }
  function avisos(r) {
    const todas = licenciasDe(r);
    return r.AVISOS.map((a) => ({ ronda: a.ronda, equipo: a.equipo, mesa: a.mesa, texto: sinLicencias(String(a.texto ?? ''), a.lic ? [...todas, a.lic] : todas) }));
  }

  const decididas = (j) => j.encuentros.reduce((n, x) => n + x.mesas.filter((q) => q.ganador).length, 0);

  /* ---------- comprobaciones ---------- */
  // pub: { indices: [indice.json de la web, de borradores], actual: el actual.json publicado en el destino, o null }
  function comprobar(r, pub) {
    pub = pub || {};
    const v = [];
    const add = (cod, gravedad, msg) => v.push({ cod, gravedad, msg });
    const mal = (cod, lista, msg) => { if (lista.length) add(cod, 'bloquea', msg(lista[0]) + (lista.length > 1 ? ` (y ${cuantos(lista.length - 1, 'más', 'más')})` : '') + '.'); };
    const m = r.meta;

    // E01 versión y tipo
    if (r.grande) { add('E01', 'bloquea', 'La hoja WEB es mucho más grande de lo normal. ¿Es el Excel del campeonato por equipos?'); return v; }
    if (!/^2\.\d+$/.test(r.a1 || '')) { add('E01', 'bloquea', `Este Excel no es de la versión que lee esta página (la 2). Su celda A1 ${r.a1 ? `dice «${r.a1.slice(0, 8)}»` : 'no es un texto'}. Pide el Excel y la página actualizados.`); return v; }
    if (m.tipo !== 'equipos') { add('E01', 'bloquea', 'Este Excel no es de un campeonato por equipos (celda B7).'); return v; }
    // E02 formato
    const formato = [...r.estructura];
    if (!m.nombre) formato.push('falta el nombre del campeonato');
    if (!['diferencia', 'favor'].includes(m.criterio)) formato.push(`la celda ${r.ref.criterio} (criterio) no vale`);
    if (!['proximo', 'en_juego', 'terminado'].includes(m.estado)) formato.push(`la celda ${r.ref.estado} (estado) no vale`);
    if (!fechaValida(m.fecha)) formato.push(`la celda ${r.ref.fecha} (fecha) no es una fecha`);
    for (const k of META_ENTEROS) if (m[k] == null || m[k] < 0) formato.push(`falta un número en la celda ${r.ref[k]}`);
    if (!(m.jornada >= 1 && m.jornada <= m.n_jornadas)) formato.push('el número de jornada no está entre las del campeonato');
    if (m.n_vueltas != null && ![1, 2, 3].includes(m.n_vueltas)) formato.push(`la celda ${r.ref.n_vueltas} (vueltas) tiene que ser 1, 2 o 3`);
    if (m.normativa_url && !/^https:\/\/[^\s/]/i.test(m.normativa_url)) formato.push('el enlace de la normativa tiene que empezar por https://');
    for (const f of r.ENCUENTROS) if (!ESTADOS_ENCUENTRO.includes(f.estado)) formato.push(`el estado del encuentro de la fila ${f._f} no vale`);
    for (const f of r.MESAS) if (!ESTADOS_MESA.includes(f.estado) || ![null, 'l', 'v'].includes(f.ganador)) formato.push(`el estado o el ganador de la mesa de la fila ${f._f} no vale`);
    mal('E02', formato, (x) => 'La hoja WEB no tiene el formato esperado: ' + x);
    // E04 celdas con error
    mal('E04', r.conError, (x) => `Hay un error de Excel en la celda ${x} de la hoja WEB`);
    mal('E04', r.largas, (x) => `Hay un texto demasiado largo en la celda ${x}`);
    // E05 datos personales: se dice la celda, nunca el valor
    const malas = [];
    const ref = (nombre, f, k) => letra(B[nombre].col + B[nombre].cab.indexOf(k)) + f._f;
    const persona = (nombre, k, tope) => { for (const f of r[nombre]) if (f[k] != null && (/\d|@/.test(f[k]) || f[k].length > tope)) malas.push(ref(nombre, f, k)); };
    for (const k of ['nombre', 'apellido1', 'apellido2']) persona('PLANTILLAS', k, MAX_PARTE);
    for (const k of ['local1_nombre', 'local2_nombre', 'visitante1_nombre', 'visitante2_nombre']) persona('MESAS', k, MAX_NOMBRE);
    persona('CLASIFICACION_JUGADORES', 'nombre', MAX_NOMBRE);
    for (const nombre of Object.keys(B)) for (const [i, k] of B[nombre].cab.entries()) if (B[nombre].tipo[i] === 'l' && nombre !== 'AVISOS') for (const f of r[nombre]) if (f[k] != null && !RE_LIC.test(f[k])) malas.push(ref(nombre, f, k));
    for (const f of r.EQUIPOS) if (f.nombre != null && (RE_TEL.test(f.nombre) || f.nombre.includes('@'))) malas.push(ref('EQUIPOS', f, 'nombre'));
    for (const k of META) if (typeof m[k] === 'string' && !['id', 'fecha', 'normativa_url'].includes(k) && (RE_TEL.test(m[k]) || m[k].includes('@'))) malas.push(r.ref[k]);
    mal('E05', malas, (x) => `Hay algo que parece un teléfono, una licencia mal escrita o un dato personal en la celda ${x}. No se publica`);
    if (v.length) return v;   // con el formato o los datos mal, lo demás solo daría ruido (y podría repetir lo que no debe salir)

    // E03 identificador: va sin cifrar en la ruta datos/<id>/
    if (!RE_ID.test(m.id || '')) add('E03', 'bloquea', 'El identificador del campeonato no vale. Usa solo letras minúsculas, números y guiones (de 3 a 60).');
    else {
      const otro = (pub.indices || []).flatMap((ind) => (ind && ind.torneos) || []).find((t) => t.id === m.id && t.tipo === 'equipos' && t.nombre !== m.nombre);
      if (otro) add('E03b', 'confirma', `Ya hay un campeonato por equipos con este identificador y otro nombre («${otro.nombre}»). ¿Es el mismo?`);
      if ((pub.indices || []).some((ind) => ((ind && ind.torneos) || []).some((t) => t.id === m.id && t.tipo !== 'equipos'))) add('E03', 'bloquea', 'El identificador del campeonato ya lo usa otro de otro tipo. Cámbialo en el Excel.');
      const palabras = new Set(), numeros = new Set(), conLetras = [];
      for (const p of r.PLANTILLAS) for (const k of ['nombre', 'apellido1', 'apellido2']) for (const w of sinTilde(p[k]).split(/[^a-zñ]+/)) if (w.length >= 3) palabras.add(w);
      for (const lic of licenciasDe(r)) {
        for (const w of [lic.replace(/\D/g, ''), lic.split('/').pop()]) if (/^\d{4,}$/.test(w)) numeros.add(w);      // de 1 a 3 cifras se confundirían con una edición o una jornada
        const nof = /^(no|f)(\d+)$/.exec(lic.toLowerCase());
        if (nof) conLetras.push(new RegExp(`(^|-)${nof[1]}-?${nof[2]}(-|$)`));
      }
      const partes = m.id.split('-');
      // Un teléfono, junto o partido con guiones. Las fechas (2027-02-13) se quitan antes: no lo son.
      const sinFechas = m.id.replace(/(?<=^|-)(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?=-|$)/g, 'fecha');
      if (partes.some((x) => palabras.has(x))) add('E03', 'bloquea', 'El identificador del campeonato lleva el nombre o el apellido de un jugador, y las carpetas de la web no se cifran. Cámbialo en el Excel.');
      else if (RE_TEL.test(sinFechas)) add('E03', 'bloquea', 'El identificador del campeonato parece llevar un teléfono, y las carpetas de la web no se cifran. Cámbialo en el Excel.');
      else if (partes.some((x) => numeros.has(x)) || conLetras.some((re) => re.test(m.id))) add('E03', 'bloquea', 'El identificador del campeonato lleva una licencia, y las carpetas de la web no se cifran. Cámbialo en el Excel.');
    }
    // E12
    if (r.PLANTILLAS.length > MAX_JUGADORES) add('E12', 'bloquea', `Hay más de ${MAX_JUGADORES} jugadores en las plantillas.`);
    else if (r.PLANTILLAS.some((p) => p._f > B.PLANTILLAS.hasta)) add('E02', 'bloquea', 'La hoja WEB no tiene el formato esperado: hay datos debajo del bloque PLANTILLAS.');
    // E06 equipos
    const n = r.EQUIPOS.length, eq = new Map(r.EQUIPOS.map((e) => [e.id, e])), nombres = new Set(r.EQUIPOS.map((e) => sinTilde(e.nombre)));
    if (n < 4 || n > 10 || n !== m.n_equipos || r.EQUIPOS.some((e, i) => e.id !== i + 1 || e._f !== i + 4 || !e.nombre) || nombres.size !== n || r.PLANTILLAS.some((p) => !eq.has(p.equipo))) {
      add('E06', 'bloquea', 'Los equipos no están bien: tienen que ser de 4 a 10, numerados desde el 1 sin saltos, cada uno con su nombre, sin repetir, y cada jugador en uno de ellos.');
      return v;
    }
    const nom = (id) => eq.get(id).nombre;
    const cita = (x) => `la ronda ${x.ronda}, ${nom(x.local)} - ${nom(x.visitante)}`;

    // E07 calendario
    const cal = calendarioMal(r, n);
    if (cal) { add('E07', 'bloquea', `El calendario no cuadra: ${cal}.`); return v; }
    // E08 mesas y E09 encuentros
    const mesas = porEncuentro(r), malMesas = [], malEnc = [], jugados = r.ENCUENTROS.filter((x) => x.visitante != null);
    const claves = new Set(jugados.map((x) => x.ronda + '|' + x.local));
    if ([...mesas.keys()].some((k) => !claves.has(k))) malMesas.push('hay mesas de un encuentro que no está en el calendario');
    const puesta = m.puntos_ausencia, tope = m.tantos_meta;
    for (const x of jugados) {
      const suyas = mesas.get(x.ronda + '|' + x.local) || [];
      if (suyas.length !== 7 || suyas.some((f, i) => f.mesa !== i + 1)) { malMesas.push(`en ${cita(x)} no están las 7 mesas`); continue; }
      const anulado = eq.get(x.local).anulado === 1 || eq.get(x.visitante).anulado === 1;
      let nl = 0, nv = 0, tl = 0, tv = 0;
      for (const f of suyas) {
        const a = lado(f, 'local').length, b = lado(f, 'visitante').length, t = [f.tantos_local, f.tantos_visitante];
        const ganador = t[0] > t[1] ? 'l' : 'v';
        const cuentan = t[0] != null && t[1] != null && t[0] >= 0 && t[1] >= 0 && t[0] !== t[1] && f.ganador === ganador;
        const porDefecto = cuentan && Math.max(...t) === puesta && Math.min(...t) === 0;
        const sinMas = t[0] == null && t[1] == null && f.ganador == null;
        const presente = porDefecto && (ganador === 'l' ? a > 0 && b === 0 : b > 0 && a === 0);
        const bien = f.estado === 'jugada' ? cuentan && Math.max(...t) <= tope && !presente
          : f.estado === 'ausencia' ? presente
            : f.estado === 'incomparecencia' ? porDefecto
              : f.estado === 'no_cuenta' ? anulado && sinMas && !a && !b
                : sinMas;
        if (!bien || (anulado && f.estado !== 'no_cuenta')) malMesas.push(`los tantos, el ganador o los jugadores de ${cita(x)}, mesa ${f.mesa}, no corresponden a «${f.estado.replace('_', ' ')}»`);
        if (f.ganador === 'l') nl++; else if (f.ganador === 'v') nv++;
        tl += t[0] || 0; tv += t[1] || 0;
      }
      const siete = nl + nv === 7, puntos = siete ? (nl > nv ? [1, 0] : [0, 1]) : [0, 0];
      const estado = anulado ? 'anulado' : siete ? 'completo' : nl + nv ? 'en_juego' : 'pendiente';
      if (x.estado !== estado || x.partidas_local !== nl || x.partidas_visitante !== nv || x.tantos_local !== tl || x.tantos_visitante !== tv || x.puntos_local !== puntos[0] || x.puntos_visitante !== puntos[1]) malEnc.push(`${cita(x)}`);
    }
    mal('E08', malMesas, (x) => 'Mesas mal: ' + x);
    for (const x of r.ENCUENTROS) if (x.visitante == null && [x.partidas_local, x.partidas_visitante, x.tantos_local, x.tantos_visitante, x.puntos_local, x.puntos_visitante].some((k) => k !== 0)) malEnc.push(`la ronda ${x.ronda}, descanso de ${nom(x.local)}`);
    mal('E09', malEnc, (x) => `Las partidas, los tantos, el punto o el estado del encuentro no salen de sus mesas en ${x}`);
    if (v.some((x) => x.cod === 'E08' || x.cod === 'E09')) return v;

    // E10 clasificación de equipos
    const sumas = new Map(r.EQUIPOS.filter((e) => e.anulado !== 1).map((e) => [e.id, { pj: 0, puntos: 0, pg: 0, pp: 0, tf: 0, tc: 0 }]));
    for (const x of jugados) {
      if (x.estado === 'anulado') continue;
      for (const [id, a, b] of [[x.local, 'local', 'visitante'], [x.visitante, 'visitante', 'local']]) {
        const s = sumas.get(id);
        s.pj += x.estado === 'completo' ? 1 : 0; s.puntos += x['puntos_' + a]; s.pg += x['partidas_' + a]; s.pp += x['partidas_' + b]; s.tf += x['tantos_' + a]; s.tc += x['tantos_' + b];
      }
    }
    const tabla = r.CLASIFICACION_EQUIPOS, puestos = tabla.every((f, i) => (i === 0 ? f.puesto === 1 : f.puesto === tabla[i - 1].puesto || f.puesto === i + 1));
    const cuadra = (f) => { const s = sumas.get(f.equipo); return s && Object.entries(s).every(([k, x]) => f[k] === x) && f.dp === f.pg - f.pp && f.dt === f.tf - f.tc; };
    if (tabla.length !== sumas.size || new Set(tabla.map((f) => f.equipo)).size !== tabla.length || !puestos || !tabla.every(cuadra)) add('E10', 'bloquea', 'La clasificación de equipos no suma lo de los encuentros (o salen equipos anulados, faltan equipos o los puestos no van seguidos).');
    // E11 clasificación de jugadores
    const jug = new Map();
    for (const f of r.MESAS) {
      if (!f.ganador) continue;
      for (const [l, lista, a, b] of [['l', lado(f, 'local'), f.tantos_local, f.tantos_visitante], ['v', lado(f, 'visitante'), f.tantos_visitante, f.tantos_local]]) {
        const gana = f.ganador === l;
        if (f.estado === 'incomparecencia' && !gana) continue;
        for (const p of lista) {
          if (p.lic == null) continue;
          const s = jug.get(p.lic) || { pj: 0, gan: 0, per: 0, tf: 0, tc: 0 };
          s.pj++; s[gana ? 'gan' : 'per']++; s.tf += a; s.tc += b;
          jug.set(p.lic, s);
        }
      }
    }
    const filas = r.CLASIFICACION_JUGADORES;
    const sale = (f) => { const s = jug.get(f.lic); return s && Object.entries(s).every(([k, x]) => f[k] === x) && f.dt === f.tf - f.tc && f.puesto >= 1; };
    const primeraMal = filas.find((f) => !sale(f));
    if (primeraMal || filas.length !== jug.size || new Set(filas.map((f) => f.lic)).size !== filas.length) add('E11', 'bloquea', `La clasificación de jugadores no cuadra con las mesas${primeraMal ? ` (fila ${primeraMal._f} de la hoja WEB)` : ''}.`);

    // E13, E14, E15: piden confirmar
    const nAvisos = Math.max(m.n_avisos || 0, r.AVISOS.length);
    if (nAvisos) add('E13', 'confirma', `El Excel trae ${cuantos(nAvisos, 'aviso', 'avisos')}. Míralos abajo: solo se ven aquí, no se publican.`);
    const jornadaDe = new Map(jugados.map((x) => [x.ronda + '|' + x.local, x.jornada]));
    const atrasadas = r.MESAS.filter((f) => f.estado === 'pendiente' && jornadaDe.get(f.ronda + '|' + f.local) < m.jornada).length;
    if (atrasadas) add('E14', 'confirma', `Hay ${cuantos(atrasadas, 'mesa', 'mesas')} sin resultado en jornadas anteriores a la ${m.jornada}.`);
    const antes = pub.actual && pub.actual.torneo && pub.actual.torneo.id === m.id && pub.actual.torneo.tipo === 'equipos' ? decididas(pub.actual) : 0;
    const ahora = r.MESAS.filter((f) => f.ganador).length;
    if (antes > ahora) add('E15', 'confirma', `Este Excel tiene ${cuantos(antes - ahora, 'mesa decidida', 'mesas decididas')} menos que lo publicado (${ahora} frente a ${antes}). ¿Seguro que es el Excel más nuevo?`);
    // E16: quien no está en ninguna plantilla sale como «Jugador sin identificar»
    const sin = [];
    for (const f of r.MESAS) if (['local1', 'local2', 'visitante1', 'visitante2'].some((k) => f[k + '_lic'] != null && !f[k + '_nombre'])) sin.push(f);
    for (const f of sin.slice(0, 8)) {
      const x = jugados.find((y) => y.ronda === f.ronda && y.local === f.local);
      add('E16', 'avisa', `Jugador sin identificar en ${cita(x)}, mesa ${f.mesa}: no está en ninguna plantilla y saldrá así en la web.`);
    }
    if (sin.length > 8) add('E16', 'avisa', `Y en ${cuantos(sin.length - 8, 'mesa más', 'mesas más')} hay jugadores sin identificar.`);
    return v;
  }

  // E07 → null si el calendario está bien, o qué falla. Cada equipo juega o descansa una vez en cada ronda. En la 1.ª vuelta cada pareja de equipos se cruza una vez
  // (con 7 y 8, como en las tablas de las reglas); la 2.ª repite sus rondas con local y visitante cambiados, y la 3.ª es igual que la 1.ª.
  function calendarioMal(r, n) {
    const vueltas = r.meta.n_vueltas, ida = n % 2 ? n : n - 1, total = vueltas * ida, rondas = new Map(), vale = (id) => id >= 1 && id <= n;
    if (r.meta.n_rondas !== total) return `con ${n} equipos y ${cuantos(vueltas, 'vuelta', 'vueltas')} son ${total} rondas`;
    for (const x of r.ENCUENTROS) {
      if (!(x.ronda >= 1 && x.ronda <= total)) return `hay una ronda que no es de la 1 a la ${total}`;
      const descansa = x.estado === 'descanso';
      if (!vale(x.local) || (descansa ? x.visitante != null : !vale(x.visitante) || x.visitante === x.local)) return `en la ronda ${x.ronda} hay un encuentro mal puesto`;
      if (!fechaValida(x.fecha) || !(x.jornada >= 1 && x.jornada <= r.meta.n_jornadas)) return `la ronda ${x.ronda} no tiene jornada o fecha`;
      if (!rondas.has(x.ronda)) rondas.set(x.ronda, []);
      rondas.get(x.ronda).push(x);
    }
    const primera = [], cruces = new Set();                                   // primera[i]: los [local, visitante] de la ronda i+1
    const junto = (l) => l.map((x) => x.join('-')).sort().join();
    for (let k = 1; k <= total; k++) {
      const l = rondas.get(k) || [], juegan = l.flatMap((x) => (x.visitante == null ? [x.local] : [x.local, x.visitante]));
      if (juegan.length !== n || new Set(juegan).size !== n || l.filter((x) => x.visitante == null).length !== n % 2) return `en la ronda ${k} no juega (o descansa) cada equipo una vez`;
      if (l.some((x) => x.jornada !== l[0].jornada || x.fecha !== l[0].fecha)) return `la ronda ${k} tiene dos jornadas o dos fechas`;
      const puestos = l.filter((x) => x.visitante != null).map((x) => [x.local, x.visitante]), vuelta = Math.ceil(k / ida), i = (k - 1) % ida;
      if (vuelta === 1) {
        primera[i] = puestos;
        for (const [a, b] of puestos) cruces.add(a < b ? a + '-' + b : b + '-' + a);
        if (FIJADOS[n] && junto(puestos) !== junto(FIJADOS[n][i].split(' ').map((s) => s.split('-')))) return `la ronda ${k} no es la del calendario de las reglas para ${n} equipos`;
      } else if (junto(puestos) !== junto(vuelta === 2 ? primera[i].map(([a, b]) => [b, a]) : primera[i])) {
        return vuelta === 2 ? `la ronda ${k} no es la ronda ${i + 1} con local y visitante cambiados` : `la ronda ${k} no es igual que la ronda ${i + 1}`;
      }
    }
    if (cruces.size !== (n * (n - 1)) / 2) return 'en la primera vuelta falta algún encuentro o está repetido';
    return null;
  }

  /* ---------- la línea de indice.json ---------- */
  // Ganador: solo con el campeonato terminado y un único primer puesto.
  function indiceNuevo(ind, j) {
    const t = j.torneo, primeros = j.clasificacion_equipos.filter((f) => f.puesto === 1);
    const g = t.estado === 'terminado' && primeros.length === 1 ? j.equipos.find((e) => e.id === primeros[0].equipo) : null;
    return contrato().indiceCon(ind, { id: t.id, nombre: t.nombre, tipo: t.tipo, temporada: t.temporada, fecha: t.fecha, estado: t.estado, jornada_actual: j.jornada.numero,
      n_jornadas: t.n_jornadas, n_participantes: j.equipos.length, ganador: g ? { id: g.id, corto: g.nombre } : null }, j.publicado);
  }

  const API = { es, leer, comprobar, construir, avisos, indiceNuevo, decididas };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Equipos = API;
})(typeof window !== 'undefined' ? window : globalThis);
