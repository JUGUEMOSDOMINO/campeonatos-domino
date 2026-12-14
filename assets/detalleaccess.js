/* Lector del Excel de Access con UNA FILA POR PAREJA Y PARTIDA (hoja «TORNEO_DETALLES»): todas las rondas de un torneo en un archivo.
   Columnas (se buscan por su nombre en la fila 1): DET_TORNEO, DET_PARTIDA, DET_PAREJA, DET_MESA, DET_PUNTOSF, DET_PUNTOSC, DET_DIFERENCIA, DET_GANADAS,
   DET_PERDIDAS, DET_ALEATORIO, DET_POSICION; y, si vienen, DET_GRUPO, TOR_NOMBRE y, por pareja, JUGADORES.JUG_LICENCIA, PT_JUGADOR1, JUGADORES_1.JUG_LICENCIA, PT_JUGADOR2.
   - Cada (partida, mesa) tiene dos filas con los tantos cruzados. Una mesa con una sola fila es un descanso (número impar de parejas): se acepta y no se empareja.
   - La clasificación tras cada partida es la acumulada: ganadas, diferencia, tantos a favor y, al final, DET_ALEATORIO (más bajo primero).
   - DET_POSICION es el puesto con que se emparejó esa partida: se compara con la clasificación calculada tras la anterior, y si no coincide se avisa.
   - Nombres y licencias: se toman por pareja, y han de ser los mismos en todas sus filas. Si falta el NOMBRE de algún jugador, la pareja sale como «Pareja N»
     y el torneo queda incompleto. Una licencia que falta es no federado (como en la clasificación de Access). Nunca se cruza con otra hoja: la de resumen se ignora.
   Devuelve una partida por cada DET_PARTIDA, con la misma forma que deja assets/clasifaccess.js (más `encuentros`), para que resumen.js la valide y la convierta en el JSON de la web.
   Sin dependencias del navegador: lo usan publicar.html y las pruebas. */
(function (raiz) {
  'use strict';

  const CA = typeof module !== 'undefined' && module.exports ? require('./clasifaccess.js') : raiz.ClasifAccess;
  const F = typeof module !== 'undefined' && module.exports ? require('./formato.js') : raiz.Formato;
  const MO = typeof module !== 'undefined' && module.exports ? require('./modelo.js') : raiz.Modelo;
  const HOJA = 'TORNEO_DETALLES', HOJA_RESUMEN = 'PX_05_Clasificacion_Exportar', MAX_PARTIDAS = 16;
  const OBLIG = { fecha: 'DET_TORNEO', k: 'DET_PARTIDA', num: 'DET_PAREJA', mesa: 'DET_MESA', pf: 'DET_PUNTOSF', pc: 'DET_PUNTOSC', dif: 'DET_DIFERENCIA', g: 'DET_GANADAS',
    p: 'DET_PERDIDAS', ale: 'DET_ALEATORIO', pos: 'DET_POSICION' };
  const OPC = { grupo: 'DET_GRUPO', nombre: 'TOR_NOMBRE', lic1: 'JUGADORES.JUG_LICENCIA', n1: 'PT_JUGADOR1', lic2: 'JUGADORES_1.JUG_LICENCIA', n2: 'PT_JUGADOR2' };
  const limpia = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const entero = (v) => (typeof v === 'number' && Number.isInteger(v) ? v : typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? parseInt(v, 10) : NaN);
  const numero = (v) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ? Number(v) : NaN);
  const lista = (a) => (a.length <= 6 ? a.join(', ') : a.slice(0, 6).join(', ') + '…');
  const mesasTxt = (k, m) => `Partida ${k}, ${m.length > 1 ? 'mesas' : 'mesa'} ${lista(m)}`;

  // El libro es de este formato si trae la hoja de detalles; las columnas se comprueban al leer.
  const es = (libro) => !!libro && Array.isArray(libro.SheetNames) && libro.SheetNames.includes(HOJA);
  const nombreDeArchivo = (a) => limpia(String(a || '').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[_\-]+/g, ' '));

  function leer(libro, XLSX, opc) {
    opc = opc || {};
    const res = { estructura: [], vals: [], partidas: [], datos: { nombre: null, fecha: null }, nParejas: 0, nNombres: 0, hayLicencias: false, incompleto: false,
      sinNombre: [], preguntar: false, malNombre: [], descansos: [], porTiempo: [], repetidos: [], ignoraResumen: !!(libro.SheetNames || []).includes(HOJA_RESUMEN) };
    const bloquea = (cod, msg, desde) => res.vals.push({ cod, gravedad: 'bloquea', msg, desde: desde || 1 });
    const ws = libro.Sheets && libro.Sheets[HOJA];
    if (!ws) { res.estructura.push(`falta la hoja ${HOJA}`); bloquea('D00', `Falta la hoja ${HOJA}.`); return res; }
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    const cab = (filas[0] || []).map(limpia), col = {};
    for (const [k, nombre] of Object.entries({ ...OBLIG, ...OPC })) col[k] = cab.indexOf(nombre);
    const faltan = Object.entries(OBLIG).filter(([k]) => col[k] < 0).map(([, n]) => n);
    if (faltan.length) { res.estructura.push(`falta la columna ${faltan[0]}`); bloquea('D00', `Este Excel no es el de una fila por pareja y partida que esperamos: falta ${faltan.length === 1 ? 'la columna' : 'las columnas'} ${faltan.join(', ')}.`); return res; }

    /* ---- filas ---- */
    const rows = [], vistos = new Map(), dups = [], malas = [], parejas = new Map();
    let fecha0 = null, nombre0 = null, grupoRaro = false, cambia = [];
    for (let i = 1; i < filas.length; i++) {
      const f = filas[i], n = i + 1, v = (k) => (col[k] < 0 ? null : f[col[k]]);
      if (f.every((x) => x === null || x === '')) continue;
      const x = { n }, no = [];
      for (const k of ['k', 'num', 'mesa', 'pf', 'pc', 'dif', 'g', 'p', 'pos']) { x[k] = entero(v(k)); if (isNaN(x[k])) no.push(OBLIG[k]); }
      x.ale = numero(v('ale')); if (isNaN(x.ale)) no.push(OBLIG.ale);
      if (no.length) { malas.push(`fila ${n}: ${no.join(', ')} no es un número`); continue; }
      if (x.k < 1 || x.k > MAX_PARTIDAS) { malas.push(`fila ${n}: la partida tiene que estar entre 1 y ${MAX_PARTIDAS}`); continue; }
      const iso = CA.fechaIso(v('fecha')), nom = limpia(v('nombre'));
      if (fecha0 === null) { fecha0 = iso; nombre0 = nom; res.datos.fecha = iso; res.datos.nombre = nom || null; }
      else if (iso !== fecha0 || nom !== nombre0) { malas.push(`fila ${n}: la fecha o el nombre del torneo no es el de las otras filas`); continue; }
      if (col.grupo >= 0 && limpia(v('grupo')) && limpia(v('grupo')).toUpperCase() !== 'A') grupoRaro = true;
      const l1 = CA.licencia(v('lic1')), l2 = CA.licencia(v('lic2'));
      if (l1 === null || l2 === null) { malas.push(`fila ${n}: licencia ilegible`); continue; }
      x.n1 = limpia(v('n1')); x.n2 = limpia(v('n2')); x.l1 = l1; x.l2 = l2;
      const clave = x.k + '|' + x.num;
      if (vistos.has(clave)) dups.push(`la pareja ${x.num} sale dos veces en la partida ${x.k} (filas ${vistos.get(clave)} y ${n})`); else vistos.set(clave, n);
      rows.push(x);
      const p = parejas.get(x.num), firma = JSON.stringify([x.n1, x.n2, x.l1, x.l2]);
      if (!p) parejas.set(x.num, { num: x.num, n1: x.n1, n2: x.n2, l1, l2, firma, filas: [n] });
      else if (p.firma !== firma) cambia.push(x.num);
    }
    if (malas.length) bloquea('D01', `Hay filas que no se han podido leer, y no se publica sin ellas: ${lista(malas)}.`);
    if (dups.length) bloquea('D02', `${dups[0].replace(/^./, (c) => c.toUpperCase())}${dups.length > 1 ? ` (y ${dups.length - 1} más)` : ''}. Cada pareja juega una vez por partida.`);
    if (cambia.length) bloquea('D04', `Los nombres o las licencias de ${cambia.length > 1 ? 'las parejas' : 'la pareja'} ${lista([...new Set(cambia)])} son distintos en sus filas.`);
    if (!rows.length) { if (!res.vals.length) bloquea('D00', 'La hoja no tiene ninguna fila de datos.'); return res; }
    if (grupoRaro) res.vals.push({ cod: 'D12', gravedad: 'avisa', msg: 'DET_GRUPO trae grupos que no son el A: se ignora y todas las parejas se tratan como un solo grupo.', desde: 1 });
    if (!res.datos.nombre) {
      res.datos.nombre = nombreDeArchivo(opc.archivo) || null;
      if (res.datos.nombre && F.datoPersonal(res.datos.nombre)) { res.datos.nombre = null; res.vals.push({ cod: 'D13', gravedad: 'bloquea', msg: 'El archivo no trae el nombre del torneo (TOR_NOMBRE) y el nombre del archivo parece llevar un teléfono, un correo o un número largo, y el nombre del torneo es público. Pon el nombre del torneo en TOR_NOMBRE o cambia el nombre del archivo.', desde: 1 }); }
      if (res.datos.nombre) res.vals.push({ cod: 'D11', gravedad: 'avisa', msg: `El archivo no trae el nombre del torneo (TOR_NOMBRE): se usa el nombre del archivo, «${res.datos.nombre}».`, desde: 1 });
    }

    /* ---- parejas: nombres y licencias ---- */
    // Cómo se parte cada nombre: si TODOS llevan coma («Apellidos, Nombre») es inequívoco y no se pregunta; si no, hace falta que la mesa elija (res.preguntar) y se lee con su respuesta (opc.fmt).
    const conNombre = [...parejas.values()].filter((p) => p.n1 && p.n2), textos = conNombre.flatMap((p) => [p.n1, p.n2]);
    res.preguntar = textos.length > 0 && !textos.every((t) => t.includes(','));
    const fmt = F.completar(opc.fmt || { jugadores: { orden: res.preguntar ? 'n12' : 'apn' } });
    res.fmt = fmt;
    const info = new Map(), malNombre = [];
    for (const p of parejas.values()) {
      const con = !!p.n1 && !!p.n2, q = con ? F.pareja([p.n1, p.n2], fmt) : null;
      if (q && q.error) { malNombre.push(`fila ${p.filas[0]}: ${q.error}`); }
      const nombres = con && q && !q.error ? q.nombres : null;
      info.set(p.num, { num: p.num, fila: p.filas[0], sinNombre: !con || !nombres, texto: nombres ? nombres.join(' - ') : `Pareja ${p.num}`, nombres, jug: nombres && q.jug ? q.jug : null,
        lic1: con && typeof p.l1 === 'number' ? p.l1 : 'NO', lic2: con && typeof p.l2 === 'number' ? p.l2 : 'NO', licOrig: ['', ''] });
    }
    if (malNombre.length) bloquea('D05', `No se pueden partir los nombres con ese orden: ${lista(malNombre)}.`);
    res.malNombre = malNombre;
    res.nParejas = info.size;
    res.nNombres = [...info.values()].filter((p) => !p.sinNombre).length;
    res.sinNombre = [...info.values()].filter((p) => p.sinNombre).map((p) => p.num).sort((a, b) => a - b);
    res.incompleto = res.sinNombre.length > 0;
    res.hayLicencias = [...info.values()].some((p) => typeof p.lic1 === 'number' || typeof p.lic2 === 'number');
    if (dups.length) return res;       // sin una fila por pareja y partida no hay clasificación que calcular

    /* ---- partidas ---- */
    const porK = new Map();
    for (const x of rows) { if (!porK.has(x.k)) porK.set(x.k, []); porK.get(x.k).push(x); }
    const ks = [...porK.keys()].sort((a, b) => a - b), ultima = ks[ks.length - 1];
    const sinPartida = []; for (let k = 1; k <= ultima; k++) if (!porK.has(k)) sinPartida.push(k);
    if (sinPartida.length) bloquea('D03', `Falta la partida ${sinPartida[0]}${sinPartida.length > 1 ? ` (y ${lista(sinPartida.slice(1))})` : ''}: sin ella la clasificación de las siguientes no es la de verdad.`, sinPartida[0]);
    const S = new Map();      // acumulado por pareja
    const jugadas = new Map();
    const enfrentadas = new Set();
    const ordenar = () => [...S.values()].sort(MO.ordenar);
    for (const k of ks) {
      if (k > ultima) break;
      const vals = [], aviso = (cod, msg) => vals.push({ cod, gravedad: 'avisa', msg }), bloqueo = (cod, msg) => vals.push({ cod, gravedad: 'bloquea', msg });
      const delK = porK.get(k), mesas = new Map();
      for (const x of delK) { if (!mesas.has(x.mesa)) mesas.set(x.mesa, []); mesas.get(x.mesa).push(x); }
      // la clasificación de salida: la de antes de sumar esta partida
      const antes = ordenar(), puestoAntes = new Map(antes.map((s, i) => [s.num, i + 1]));
      const encuentros = [], cruz = [], dif = [], gan = [];
      for (const m of [...mesas.keys()].sort((a, b) => a - b)) {
        const r = mesas.get(m).slice().sort((a, b) => a.pos - b.pos || a.num - b.num);
        if (r.length >= 3) { bloqueo('D06', `La mesa ${m} de la partida ${k} tiene ${r.length} parejas (${r.map((x) => x.num).join(', ')}) y tiene que haber dos.`); continue; }
        if (r.length === 1) { res.descansos.push({ k, num: r[0].num }); encuentros.push({ mesa: null, izq: r[0].num, dcha: null, p_izq: null, p_dcha: null, t_izq: null, t_dcha: null, estado: 'descanso' }); continue; }
        const [a, b] = r;
        if (a.pf !== b.pc || a.pc !== b.pf) cruz.push(m);
        if (r.some((x) => x.dif !== x.pf - x.pc)) dif.push(m);
        if (a.g + a.p !== 1 || b.g + b.p !== 1 || a.g + b.g !== 1 || (a.g === 1 ? a.pf <= a.pc : b.pf <= b.pc)) gan.push(m);
        const gana = a.pf > b.pf ? a : b.pf > a.pf ? b : null;
        if (gana && gana.pf < 300) res.porTiempo.push({ k, mesa: m });
        const par = Math.min(a.num, b.num) + '-' + Math.max(a.num, b.num);
        if (enfrentadas.has(par) && !res.repetidos.some((q) => q[0] === Math.min(a.num, b.num) && q[1] === Math.max(a.num, b.num))) res.repetidos.push([Math.min(a.num, b.num), Math.max(a.num, b.num)]);
        enfrentadas.add(par);
        encuentros.push({ mesa: m, izq: a.num, dcha: b.num, p_izq: a.g, p_dcha: b.g, t_izq: a.pf, t_dcha: b.pf, estado: 'jugada' });
      }
      if (cruz.length) aviso('D07', `${mesasTxt(k, cruz)}: los tantos de las dos parejas no se cruzan (lo que una hace, la otra lo recibe).`);
      if (dif.length) aviso('D08', `${mesasTxt(k, dif)}: la diferencia no es tantos a favor menos tantos en contra. Se usa la resta.`);
      if (gan.length) aviso('D09', `${mesasTxt(k, gan)}: las ganadas y perdidas no cuadran con los tantos (tiene que ganar una pareja y perder la otra).`);
      if (k > 1) {
        const mal = delK.filter((x) => puestoAntes.has(x.num) && puestoAntes.get(x.num) !== x.pos);
        if (mal.length) aviso('D10', `En la partida ${k}, ${mal.length === 1 ? 'una pareja sale' : `${mal.length} parejas salen`} con un puesto que no es el de la clasificación tras la partida ${k - 1} (por ejemplo la pareja ${mal[0].num}: puesto ${mal[0].pos} en el archivo y ${puestoAntes.get(mal[0].num)} calculado). Se usa la calculada.`);
      }
      // sumar la partida
      for (const x of delK) {
        const s = S.get(x.num) || { num: x.num, g: 0, p: 0, pf: 0, pc: 0, dif: 0, ale: x.ale };
        const descansa = (mesas.get(x.mesa) || []).length === 1;
        // En Access el descanso cuenta como GANADA; los tantos son los de la fila (no se inventa ninguno). Si el archivo no se la cuenta, se avisa.
        s.g += descansa ? 1 : x.g; s.p += descansa ? 0 : x.p; s.pf += x.pf; s.pc += x.pc; s.dif += x.pf - x.pc;
        if (descansa && (x.g !== 1 || x.p !== 0)) aviso('D13', `Partida ${k}: la pareja ${x.num} descansa y el archivo no le cuenta la ganada (trae ganadas ${x.g} y perdidas ${x.p}). Se cuenta como ganada.`);
        s.prev = puestoAntes.get(x.num);      // el orden de la clasificación anterior decide los empates que quedan
        S.set(x.num, s);
        if ((mesas.get(x.mesa) || []).length === 2) jugadas.set(x.num, (jugadas.get(x.num) || 0) + 1);
      }
      const ordenada = ordenar();
      const A = ordenada.map((s, i) => {
        const p = info.get(s.num);
        return { _donde: `fila ${p.fila}`, _ref: p.fila, _hoja: HOJA, puesto: i + 1, num: s.num, pareja: p.texto, nombres: p.nombres || [], ...(p.jug ? { jug: p.jug } : {}), ...(p.sinNombre ? { sinNombre: true } : {}), zona: null,
          pg: s.g, pp: s.p, dif: s.dif, pf: s.pf, pc: s.pc, lic1: p.lic1, lic2: p.lic2, licOrig: ['', ''], ret: null, caso: null, descansos: k - (jugadas.get(s.num) || 0) };
      });
      const rs = { origen: 'access', estructura: [], celdasError: [], largas: [], datos: { nombre: res.datos.nombre, fecha: res.datos.fecha, lugar: null, organizador: null, partidas: k },
        grupos: { A, B: [] }, sust: [], lineasMalas: malNombre.map((t) => ({ pag: null, n: Number((/^fila (\d+)/.exec(t) || [])[1]), t: '', motivo: t.replace(/^fila \d+: /, '') })), rellenos: 0, partidasDeducidas: false, encuentros, incompleto: res.incompleto, conLic: res.hayLicencias, deDetalle: true };
      res.partidas.push({ k, rs, vals });
    }
    // lo que bloquea desde una partida bloquea también las siguientes (la clasificación se acumula)
    for (const p of res.partidas) for (const v of res.vals) if (v.gravedad === 'bloquea' && v.desde <= p.k && !p.vals.includes(v)) p.vals.push(v);
    return res;
  }

  // Los textos de la vista previa: qué se ha leído, qué se ignora y qué se va a publicar. Sin jerga.
  function textos(r) {
    const ks = r.partidas.map((p) => p.k), n = r.nParejas, nombre = r.datos.nombre || 'sin nombre';
    const rango = !ks.length ? 'Ninguna partida' : ks.length === 1 ? `Partida ${ks[0]}` : `Partidas ${ks[0]} a ${ks[ks.length - 1]}`;
    const quien = r.nNombres === 0 ? 'sin nombres ni licencias' : r.nNombres === n ? (r.hayLicencias ? 'con nombres y licencias' : 'con nombres, sin licencias') : `con nombres en ${r.nNombres} de ${n} parejas`;
    const m = r.sinNombre.length;
    const publicara = `Se publicará ${r.incompleto ? `INCOMPLETO: ${m === 1 ? 'una pareja saldrá' : `${m} parejas saldrán`} como «Pareja N», sin códigos de persona ni bloque para el ranking` : 'completo'}`
      + (ks.length ? `, con la partida ${ks[ks.length - 1]} como final (si el torneo sigue, marca «sigue en juego»).` : '.');
    const notas = [];
    for (const d of r.descansos) notas.push(`descansa la pareja ${d.num} en la partida ${d.k}`);
    if (r.porTiempo.length) notas.push(`${r.porTiempo.length === 1 ? '1 encuentro acabó' : `${r.porTiempo.length} encuentros acabaron`} por tiempo (la ganadora no llega a 300)`);
    if (r.repetidos.length) notas.push(`${r.repetidos.length === 1 ? 'Hay una pareja de rivales que se repite' : `Hay ${r.repetidos.length} parejas de rivales que se repiten`}, y es correcto`);
    return { resumen: `${rango} de «${nombre}», ${n} parejas, ${quien}.`, publicara, hoja: r.ignoraResumen ? `La hoja ${HOJA_RESUMEN} del libro se ignora: se usa solo ${HOJA}.` : '', descansos: notas.filter((t) => /^descansa/.test(t)), notas };
  }

  /* Lo que el paso «Comprobar el formato» (assets/formato.js) necesita para preguntar cómo están escritos los nombres: una fila por pareja con nombre (como vienen en el archivo) y
     cómo se leerá con cada respuesta (la partida más alta, que lleva la clasificación final). Es el mismo paso de los demás archivos de Access; aquí solo pregunta por los nombres. */
  function origen(libro, XLSX, opc) {
    const base = leer(libro, XLSX, opc || {});
    const ws = libro.Sheets && libro.Sheets[HOJA], filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    const cab = (filas[0] || []).map(limpia), ix = (n) => cab.indexOf(n), vistas = new Set(), vista = [];
    for (let i = 1; i < filas.length && vista.length < 50; i++) {
      const f = filas[i], num = f[ix(OBLIG.num)], n1 = limpia(f[ix(OPC.n1)]), n2 = limpia(f[ix(OPC.n2)]);
      if (!n1 || !n2 || vistas.has(num)) continue;
      vistas.add(num); vista.push({ ref: `fila ${i + 1}`, partes: [n1, n2], grupo: '', lics: [], numeros: [] });
    }
    return { tipo: 'access', destino: 'access', excel: false, porSeparado: true, hayGrupo: false, fechas: [], titulosGrupo: [], filas: vista, titulos: ['Jugador 1', 'Jugador 2'], detalle: true,
      crudo: (n) => ({ titulos: ['Jugador 1', 'Jugador 2'], filas: vista.slice(0, n).map((x) => x.partes) }),
      leer: (fmt) => { const d = leer(libro, XLSX, { ...(opc || {}), fmt }); return { r: d.partidas.length ? d.partidas[d.partidas.length - 1].rs : null, fallos: [] }; } };
  }

  const API = { HOJA, HOJA_RESUMEN, es, leer, textos, origen };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.DetalleAccess = API;
})(typeof window !== 'undefined' ? window : globalThis);
