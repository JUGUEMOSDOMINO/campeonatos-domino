/* El MODELO COMÚN DE TORNEO: lo que todos los lectores de archivos (hoja de resumen, PDF y Access de una partida, Access con todas las rondas, columnas
   que la mesa indica…) dejan antes de publicar, y lo que se traduce al «rs» que ya entienden assets/resumen.js (validar, construir, bloque) y el panel.
   Así publicar.html, el JSON de la web, actual.json, jornada_NN.json y el índice no cambian: solo cambia de dónde sale lo que se publica. No toca el contrato.
   Sin DOM, sin red y sin almacenamiento: lo usan publicar.html y las pruebas en Node.

   Torneo = { datos{nombre, fecha, lugar, organizador}, parejas[], partidas[], sust[], lectura{}, incompleto, conLic, resto{} }
   - parejas: lo que no cambia de una partida a otra (num, texto, jugadores, licencias, retirada, dónde se leyó), con los nombres de campo de los lectores.
   - partidas: [{ k, final?, encuentros[], clasificacion[{ pareja (posición en parejas), grupo, puesto, pg, pp, dif, pf, pc, descansos? }] }]. La clasificación va en
     el orden de la fila; el grupo (A/B) es de la clasificación, porque una pareja puede estar en otro grupo en otra partida.
   - lectura: lo que el lector no pudo entender (estructura, celdasError, largas, lineasMalas, rellenos, partidasDeducidas) y de dónde viene (origen).
   - resto: cualquier otro campo del lector que aún no tiene sitio propio: se conserva y vuelve igual.
   desdeRs(rs) y desdeDetalle(d) lo rellenan; aRs(t, k) devuelve el rs de esa partida (la última si no se dice), IGUAL al que dio el lector. Lo prueban probar_modelo.cjs y,
   desde fuera, probar_oro.cjs. ordenar(a, b) es la regla de la clasificación acumulada, antes en detalleaccess.js.
   Los lectores flexibles (assets/detector.js) rellenan encuentros y parejas, y aquí se calcula lo demás: clasificar(t) saca la clasificación tras cada partida de los encuentros,
   conPuestoFinal(t) deja mandar el «Puesto final» del organizador y revisar(t) dice qué hay, qué falta, qué avisa y qué bloquea (nada de esto cambia lo que ya se publica).
   Un encuentro: { mesa, izq, dcha|null (descansa), p_izq, p_dcha, t_izq, t_dcha, estado: 'jugada' | 'descanso' | 'pendiente' }. Una pareja puede traer `sorteo` y `puestoFinal`: solo viven en el modelo. */
(function (raiz) {
  'use strict';

  const CLASIF = ['puesto', 'pg', 'pp', 'dif', 'pf', 'pc', 'descansos'];            // lo que de una fila cambia de una partida a otra
  const LECTURA = ['origen', 'estructura', 'celdasError', 'largas', 'lineasMalas', 'rellenos', 'partidasDeducidas'];
  const PROPIOS = new Set([...LECTURA, 'datos', 'grupos', 'sust', 'encuentros', 'final', 'incompleto', 'conLic']);
  const GRUPOS = ['A', 'B'];

  const copia = (x) => (Array.isArray(x) ? x.map(copia) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).map((k) => [k, copia(x[k])])) : x);
  const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const quitar = (o, ks) => Object.fromEntries(Object.keys(o).filter((k) => !ks.includes(k)).map((k) => [k, o[k]]));
  const poner = (dst, src, ks) => { for (const k of ks) if (tiene(src, k)) dst[k] = copia(src[k]); return dst; };

  // La clasificación acumulada de Access: ganadas, diferencia, tantos a favor y, al final, el aleatorio (más bajo primero) y el número de pareja. a y b: { g, dif, pf, ale, num }.
  // Regla del árbitro: ganadas, diferencia, tantos a favor; si el archivo trae un sorteo (aleatorio), ese; después el puesto de la clasificación anterior (estable: en la primera ronda, el número de pareja).
  const ordenar = (a, b) => b.g - a.g || b.dif - a.dif || b.pf - a.pf || a.ale - b.ale || (a.prev == null ? a.num : a.prev) - (b.prev == null ? b.num : b.prev) || a.num - b.num;
  const SOLO_MODELO = ['sorteo', 'puestoFinal'];

  // Una partida de un rs: su clasificación en el orden de las filas, con el índice de cada pareja en `parejas`.
  function partidaDe(rs, indice) {
    const clasificacion = [];
    for (const g of GRUPOS) for (const x of rs.grupos[g] || []) clasificacion.push({ pareja: indice(g, x), grupo: g, ...poner({}, x, CLASIF) });
    const p = { k: rs.datos.partidas, clasificacion };
    if (tiene(rs, 'final')) p.final = rs.final;
    if (tiene(rs, 'encuentros')) p.encuentros = copia(rs.encuentros);
    return p;
  }

  function desdeRs(rs) {
    const parejas = [], filas = new Map();
    const t = { datos: quitar(copia(rs.datos), ['partidas']), parejas, partidas: [], sust: copia(rs.sust || []), lectura: poner({}, rs, LECTURA), resto: {} };
    for (const g of GRUPOS) for (const x of rs.grupos[g] || []) { filas.set(x, parejas.length); parejas.push(copia(quitar(x, CLASIF))); }
    for (const k of Object.keys(rs)) if (!PROPIOS.has(k)) t.resto[k] = copia(rs[k]);
    if (tiene(rs, 'incompleto')) t.incompleto = rs.incompleto;
    if (tiene(rs, 'conLic')) t.conLic = rs.conLic;
    if (!tiene(rs.datos, 'partidas')) t.sinPartidas = true;
    t.partidas.push(partidaDe(rs, (g, x) => filas.get(x)));
    return t;
  }

  // El Excel de Access con todas las rondas: las parejas son las mismas en todas; cada partida trae su clasificación y sus encuentros.
  function desdeDetalle(d) {
    const ps = d.partidas;
    if (!ps.length) return { datos: {}, parejas: [], partidas: [], sust: [], lectura: {}, resto: {} };
    const t = desdeRs(ps[0].rs), porNum = new Map(t.parejas.map((p, i) => [p.num, i]));
    for (const p of ps.slice(1)) t.partidas.push(partidaDe(p.rs, (g, x) => porNum.get(x.num)));
    return t;
  }

  function aRs(t, k) {
    const p = arguments.length < 2 ? t.partidas[t.partidas.length - 1] : t.partidas.find((x) => x.k === k);
    if (!p) throw new Error('El torneo no tiene esa partida.');
    const rs = copia(t.resto);
    poner(rs, t.lectura, LECTURA);
    rs.datos = copia(t.datos);
    if (!t.sinPartidas) rs.datos.partidas = p.k;
    rs.grupos = { A: [], B: [] };
    for (const c of p.clasificacion) rs.grupos[c.grupo].push({ ...copia(quitar(t.parejas[c.pareja], SOLO_MODELO)), ...poner({}, c, CLASIF) });
    rs.sust = copia(t.sust);
    if (tiene(p, 'encuentros')) rs.encuentros = copia(p.encuentros);
    if (tiene(p, 'final')) rs.final = p.final;
    if (tiene(t, 'incompleto')) rs.incompleto = t.incompleto;
    if (tiene(t, 'conLic')) rs.conLic = t.conLic;
    return rs;
  }

  
  /* ---------- clasificación a partir de los encuentros ---------- */
  // Rellena la clasificación de cada partida (acumulada). Gana quien hace más tantos; un descanso cuenta como ganada y no inventa tantos; una mesa sin resultado no cuenta.
  function clasificar(t) {
    const idx = new Map(t.parejas.map((p, i) => [p.num, i])), S = new Map();
    let previa = new Map();
    for (const p of t.partidas.slice().sort((a, b) => a.k - b.k)) {
      const ya = (n) => { if (!S.has(n)) S.set(n, { num: n, g: 0, p: 0, pf: 0, pc: 0, dif: 0, ale: Number(t.parejas[idx.get(n)].sorteo) || 0 }); return S.get(n); };
      for (const e of p.encuentros) {
        const a = ya(e.izq), b = e.dcha == null ? null : ya(e.dcha);
        if (e.estado === 'descanso') { a.g += 1; a.pf += e.t_izq || 0; a.dif += e.t_izq || 0; continue; }
        if (e.estado !== 'jugada') continue;
        a.pf += e.t_izq; a.pc += e.t_dcha; a.dif += e.t_izq - e.t_dcha; b.pf += e.t_dcha; b.pc += e.t_izq; b.dif += e.t_dcha - e.t_izq;
        if (e.t_izq > e.t_dcha) { a.g++; b.p++; } else if (e.t_dcha > e.t_izq) { b.g++; a.p++; }
      }
      for (const s of S.values()) s.prev = previa.get(s.num);
      const orden = [...S.values()].sort(ordenar);
      p.clasificacion = orden.map((s, i) => ({ pareja: idx.get(s.num), grupo: 'A', puesto: i + 1, pg: s.g, pp: s.p, dif: s.dif, pf: s.pf, pc: s.pc, descansos: Math.max(0, p.k - s.g - s.p) }));
      previa = new Map(orden.map((s, i) => [s.num, i + 1]));
    }
    return t;
  }

  const lista = (a) => (a.length <= 6 ? a.join(', ') : a.slice(0, 6).join(', ') + '…');
  const y = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : String(a[0]));

  // El «Puesto final» del organizador manda sobre lo calculado (solo en la última partida). Devuelve los avisos: puestos que no coinciden, repetidos o con huecos, o solo en algunas parejas.
  function conPuestoFinal(t) {
    const av = [], con = t.parejas.filter((p) => p.puestoFinal != null), ult = t.partidas[t.partidas.length - 1];
    if (!con.length || !ult) return av;
    if (con.length < t.parejas.length) { av.push({ cod: 'T25', msg: `El «Puesto final» está en ${con.length} de ${t.parejas.length} parejas: se ignora y se usa la clasificación calculada.` }); return av; }
    const filas = ult.clasificacion, num = (c) => t.parejas[c.pareja].num, pf = (c) => t.parejas[c.pareja].puestoFinal;
    const calculado = filas.map((c) => num(c)), ps = filas.map(pf).slice().sort((a, b) => a - b);
    const perm = ps.every((v, i) => v === i + 1);
    const orden = filas.map((c, i) => ({ c, i })).sort((a, b) => pf(a.c) - pf(b.c) || a.i - b.i).map((x) => x.c);
    if (!perm) av.push({ cod: 'T24', msg: `El «Puesto final» tiene puestos repetidos o con huecos (${lista([...new Set(ps)].map(String))}): se ordena por ese puesto y, a igualdad, por la clasificación calculada.` });
    const distintas = orden.map((c, i) => [num(c), calculado[i]]).filter(([a, b]) => a !== b).map(([a]) => a);
    if (distintas.length) { const afectadas = [...new Set(orden.map((c, i) => (num(c) !== calculado[i] ? [num(c), calculado[i]] : []).flat()).flat())].sort((a, b) => a - b); av.push({ cod: 'T23', msg: `El «Puesto final» del archivo no coincide con la clasificación calculada en ${afectadas.length > 1 ? 'las parejas' : 'la pareja'} ${y(afectadas)}. Se publica el puesto del archivo.` }); }
    ult.clasificacion = orden.map((c, i) => ({ ...c, puesto: i + 1 }));
    return av;
  }

  // Qué hay, qué falta, qué avisa y qué bloquea (frases sin jerga). Para el Torneo que dejan los lectores flexibles.
  function revisar(t) {
    const bloqueos = [...(t.problemas || []).filter((x) => x.gravedad === 'bloquea')], avisos = [...(t.problemas || []).filter((x) => x.gravedad === 'avisa')], faltan = [];
    const aviso = (cod, msg) => avisos.push({ cod, msg }), bloquea = (cod, msg) => bloqueos.push({ cod, msg });
    const ps = t.partidas.slice().sort((a, b) => a.k - b.k), ks = ps.map((p) => p.k), n = t.parejas.length;
    // rondas que faltan en medio
    const falta = []; for (let k = 1; k < ks[ks.length - 1]; k++) if (!ks.includes(k)) falta.push(k);
    if (falta.length) bloquea('T03', `Falta la ronda ${falta[0]}${falta.length > 1 ? ` (y ${lista(falta.slice(1))})` : ''}: sin ella la clasificación de las siguientes no es la de verdad.`);
    let sinResultado = 0, empates = [];
    for (const p of ps) {
      const veces = new Map();
      for (const e of p.encuentros) {
        for (const q of [e.izq, e.dcha]) if (q != null) { const m = veces.get(q) || []; m.push(e.mesa); veces.set(q, m); }
        if (e.estado === 'pendiente') sinResultado++;
        if (e.estado === 'jugada' && e.t_izq === e.t_dcha) empates.push(`ronda ${p.k}, mesa ${e.mesa}`);
      }
      for (const [q, m] of veces) if (m.length > 1) bloqueos.push({ cod: 'T02', desde: p.k, msg: `La pareja ${q} sale ${m.length === 2 ? 'dos veces' : m.length + ' veces'} en la ronda ${p.k}${m.every((x) => x != null) ? ` (mesas ${y(m)})` : ''}. Cada pareja juega una vez por ronda.` });
    }
    if (empates.length) aviso('T22', `Los tantos son iguales en ${lista(empates)}: no hay ganadora, y ninguna pareja suma la ganada.`);
    // nombres y licencias
    const sinNombre = t.parejas.filter((p) => p.sinNombre).map((p) => p.num).sort((a, b) => a - b);
    if (sinNombre.length) faltan.push({ gravedad: 'info', texto: `los nombres de ${sinNombre.length === n ? `las ${n} parejas` : sinNombre.length === 1 ? 'la pareja ' + sinNombre[0] : `${sinNombre.length} parejas`} (saldr${sinNombre.length === 1 ? 'á' : 'án'} como «Pareja N»)` });
    const conNombre = t.parejas.filter((p) => !p.sinNombre), vacia = (p) => (p.licOrig || ['', '']).map((o, i) => o === '' && p['lic' + (i + 1)] === 'NO');
    const unaVacia = conNombre.filter((p) => vacia(p).filter(Boolean).length === 1).map((p) => p.num).sort((a, b) => a - b);
    const hayLic = conNombre.some((p) => typeof p.lic1 === 'number' || typeof p.lic2 === 'number');
    if (conNombre.length && !hayLic) faltan.push({ gravedad: 'info', texto: 'las licencias (no se publican)' });
    if (unaVacia.length) faltan.push({ gravedad: 'avisa', cod: 'T20', texto: `${unaVacia.length === 1 ? 'La pareja ' + unaVacia[0] + ' no tiene' : 'Las parejas ' + y(unaVacia) + ' no tienen'} la licencia de un jugador: ${unaVacia.length === 1 ? 'sale' : 'salen'} como no federado` });
    if (sinResultado) faltan.push({ gravedad: 'info', texto: `${sinResultado === 1 ? 'una mesa' : sinResultado + ' mesas'} sin resultado en la última ronda (la clasificación se publica «en juego»)` });
    const nombres = n - sinNombre.length, ult = ks[ks.length - 1], mesas = ps.some((p) => p.encuentros.length);
    const hay = [`${n} parejas`, ks.length ? `${ks.length} ${ks.length === 1 ? 'ronda' : 'rondas'}${mesas ? ' con mesas y tantos' : ''}` : 'ninguna ronda', ks.length ? 'la clasificación tras cada ronda' : null, nombres ? `nombres de ${nombres === n ? 'todas las parejas' : nombres + ' parejas'}` : null, hayLic ? 'licencias' : null].filter(Boolean);
    const final = t.final === false || sinResultado > 0 ? 'en juego' : 'final';
    const publica = bloqueos.length ? 'No se puede publicar mientras haya algo que bloquea.' : !ks.length ? 'No hay resultados que publicar.'
      : `Se publicará ${sinNombre.length ? `INCOMPLETO: ${sinNombre.length === 1 ? 'una pareja saldrá' : `${sinNombre.length} parejas saldrán`} como «Pareja N», sin códigos de persona ni bloque para el ranking` : 'completo'}, con la ronda ${ult} como clasificación ${final === 'final' ? 'final (si el torneo sigue, márcalo «en juego»)' : 'en juego, sin ganador y sin bloque del ranking'}.`;
    return { hay: hay.join(', '), faltan, avisos, bloqueos, publica };
  }

  const API = { desdeRs, desdeDetalle, aRs, ordenar, clasificar, conPuestoFinal, revisar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Modelo = API;
})(typeof window !== 'undefined' ? window : globalThis);
