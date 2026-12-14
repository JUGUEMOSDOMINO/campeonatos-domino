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
   desde fuera, probar_oro.cjs. ordenar(a, b) es la regla de la clasificación acumulada, antes en detalleaccess.js. */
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
  const ordenar = (a, b) => b.g - a.g || b.dif - a.dif || b.pf - a.pf || a.ale - b.ale || a.num - b.num;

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
    for (const c of p.clasificacion) rs.grupos[c.grupo].push({ ...copia(t.parejas[c.pareja]), ...poner({}, c, CLASIF) });
    rs.sust = copia(t.sust);
    if (tiene(p, 'encuentros')) rs.encuentros = copia(p.encuentros);
    if (tiene(p, 'final')) rs.final = p.final;
    if (tiene(t, 'incompleto')) rs.incompleto = t.incompleto;
    if (tiene(t, 'conLic')) rs.conLic = t.conLic;
    return rs;
  }

  const API = { desdeRs, desdeDetalle, aRs, ordenar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Modelo = API;
})(typeof window !== 'undefined' ? window : globalThis);
