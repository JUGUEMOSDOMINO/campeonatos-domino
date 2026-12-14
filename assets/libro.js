/* El LIBRO de varias hojas: entiende un Excel con más de una hoja y une lo que cada una sabe por el número de pareja.
   - La PLANTILLA OFICIAL para torneos externos (hojas INSTRUCCIONES, TORNEO, PAREJAS y RESULTADOS, cabecera en la fila 1) es un formato fijo: se reconoce por el nombre de las hojas y de las columnas
     y se lee sin preguntar nada (salvo un nombre de 4 palabras o más sin partículas, que se puede partir de varias maneras).
   - Un libro de otra mesa: la hoja de resultados (una fila por mesa o por pareja y ronda) y las otras hojas útiles (jugadores con sus licencias, una clasificación con el puesto final);
     las hojas que no son del torneo se nombran como ignoradas. Lo que una hoja no dice se completa con la otra; si dos hojas dicen cosas distintas, decide la mesa.
   analizar(libro, XLSX) dice qué es cada hoja; leer(analisis, opc) lee con assets/detector.js y devuelve lo mismo que él, más `hojas`; reconocer(libro, XLSX) devuelve { tipo: 'libro', an } o null
   (null = un libro de una sola tabla, que sigue por el detector de siempre). Sin dependencias del navegador. */
(function (raiz) {
  'use strict';

  const nodo = typeof module !== 'undefined' && module.exports;
  const DT = nodo ? require('./detector.js') : raiz.Detector;
  const CC = nodo ? require('./columnas.js') : raiz.Columnas;
  const F = nodo ? require('./formato.js') : raiz.Formato;

  const limpia = F.limpia, norm = (t) => limpia(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const vacia = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const entero = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? v : NaN) : typeof v === 'string' && /^\d+$/.test(v.trim()) ? parseInt(v, 10) : NaN);

  // La plantilla oficial: nombres de hoja y cabeceras, normalizados (sin tildes, mayúsculas ni signos)
  const HOJAS = ['torneo', 'parejas', 'resultados'];
  const CABECERAS = { resultados: ['ronda', 'mesa', 'pareja', 'tantos', 'pareja rival', 'tantos rival'],
    parejas: ['pareja', 'licencia jugador 1', 'jugador 1 nombre y apellidos', 'licencia jugador 2', 'jugador 2 nombre y apellidos'] };
  const ASIG_RESULTADOS = { partida: 0, mesa: 1, pareja: 2, tantos: 3, rival: 4, tantosRival: 5 };
  const TEXTO = { instrucciones: 'Instrucciones (no se lee)', torneo: 'Datos del torneo', parejas: 'Las parejas, sus jugadores y sus licencias', resultados: 'Resultados de cada ronda (una fila por mesa)',
    detalles: 'Resultados de cada ronda (una fila por pareja y ronda)', jugadores: 'Las parejas y sus jugadores', clasificacion: 'Las parejas con su puesto final', otra: 'No la uso: no es una tabla del torneo' };

  const tablaDe = (libro, XLSX, hoja, min) => DT.tablas(libro, XLSX, min).find((t) => t.hoja === hoja) || null;
  const mismas = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // Los datos de la hoja TORNEO: filas «Dato | Valor»
  function leerTorneo(libro, XLSX, hoja) {
    const filas = XLSX.utils.sheet_to_json(libro.Sheets[hoja], { header: 1, raw: true, defval: null }), d = { nombre: null, fecha: null, lugar: null, organizador: null, rondas: null };
    for (const f of filas) {
      const k = norm(f[0]), v = f[1];
      if (vacia(v)) continue;
      if (/^nombre/.test(k)) d.nombre = limpia(v);
      else if (/^fecha/.test(k)) d.fecha = CC.fechaValida(v);
      else if (/^lugar/.test(k)) d.lugar = limpia(v);
      else if (/^organizador/.test(k)) d.organizador = limpia(v);
      else if (/rondas/.test(k)) { const n = entero(typeof v === 'string' ? v.trim() : v); d.rondas = n >= 1 && n <= 16 ? n : null; }
    }
    return d;
  }

  // Las parejas de la plantilla (columnas fijas) o de una hoja de jugadores / clasificación (columnas detectadas): [{ num, n1, n2, l1, l2, pf, fila, hoja }]
  function parejasFijas(tabla) {
    return tabla.filas.map((f) => ({ num: entero(f.celdas[0]), l1: f.celdas[1], n1: limpia(f.celdas[2]), l2: f.celdas[3], n2: limpia(f.celdas[4]), pf: f.celdas[5], fila: f.n, hoja: tabla.hoja })).filter((e) => !isNaN(e.num));
  }
  function parejasDe(tabla, det) {
    const a = DT.asignacion(det), v = (f, r) => (a[r] == null ? '' : f.celdas[a[r]]), por = new Map();
    for (const f of tabla.filas) {
      const num = entero(v(f, 'pareja'));
      if (isNaN(num)) continue;
      const e = por.get(num) || { num, n1: '', n2: '', l1: '', l2: '', pf: '', fila: f.n, hoja: tabla.hoja };
      por.set(num, e);
      if (a.jugador1 != null || a.jugador2 != null) Object.assign(e, { n1: limpia(v(f, 'jugador1')), n2: limpia(v(f, 'jugador2')), l1: v(f, 'licencia1'), l2: v(f, 'licencia2') });
      else if (a.jugador != null) { const s = e.n1 ? 'n2' : 'n1', l = s === 'n1' ? 'l1' : 'l2'; if (!e[s] || !e[l]) { e[s] = limpia(v(f, 'jugador')); e[l] = v(f, 'licencia'); } }
      const pf = !vacia(v(f, 'puestoFinal')) ? v(f, 'puestoFinal') : v(f, 'puesto');
      if (!vacia(pf)) e.pf = pf;
    }
    return [...por.values()];
  }

  function analizar(libro, XLSX) {
    const nombres = libro.SheetNames || [], porNorm = Object.fromEntries(nombres.map((h) => [norm(h), h]));
    if (HOJAS.every((n) => porNorm[n])) {
      const [t0, t1] = [tablaDe(libro, XLSX, porNorm.resultados, 1), tablaDe(libro, XLSX, porNorm.parejas, 1)];
      const cabOk = (t, n) => !t || mismas(t.titulos.slice(0, CABECERAS[n].length).map(norm), CABECERAS[n]) && (n !== 'parejas' || !t.titulos[5] || /^puesto final/.test(norm(t.titulos[5])));
      if (cabOk(t0, 'resultados') && cabOk(t1, 'parejas')) {
        const hojas = nombres.map((h) => { const n = norm(h), papel = n === 'instrucciones' ? 'instrucciones' : HOJAS.includes(n) ? n : 'otra'; return { hoja: h, papel, texto: TEXTO[papel] }; });
        const error = !t0 ? 'La hoja RESULTADOS no tiene ninguna fila.' : !t1 ? 'La hoja PAREJAS no tiene ninguna fila.' : null;
        return { plantilla: true, hojas, torneo: leerTorneo(libro, XLSX, porNorm.torneo), fuentes: { resultados: t0, parejas: t1 }, error };
      }
    }
    const info = DT.tablas(libro, XLSX).map((t) => ({ t, det: DT.detectar(t) }));
    const principal = info.find((x) => (x.det.forma === 'mesa' || x.det.forma === 'pareja-partida') && x.det.seguro) || null;
    const extras = info.filter((x) => x !== principal && ['pareja', 'jugador'].includes(x.det.forma) && x.det.roles.pareja && x.det.roles.pareja.decidido
      && ['jugador1', 'jugador2', 'jugador', 'licencia1', 'licencia2', 'licencia', 'puestoFinal', 'puesto'].some((r) => x.det.roles[r] && x.det.roles[r].decidido));
    const hojas = nombres.map((h) => {
      const x = info.find((y) => y.t.hoja === h);
      const papel = !x ? 'otra' : x === principal ? (x.det.forma === 'mesa' ? 'resultados' : 'detalles') : extras.includes(x) ? (x.det.forma === 'pareja' || (x.det.roles.puestoFinal || x.det.roles.puesto) ? 'clasificacion' : 'jugadores') : 'otra';
      return { hoja: h, papel, texto: TEXTO[papel] };
    });
    return { plantilla: false, hojas, torneo: null, fuentes: { principal, extras }, error: null };
  }

  // Lee el libro: lo que mande la mesa en opc (datos, partes, decisiones, rondas, archivo) se pasa al detector
  function leer(an, opc) {
    opc = opc || {};
    if (an.error) return { error: an.error, hojas: an.hojas };
    let r;
    if (an.plantilla) {
      const parejas = parejasFijas(an.fuentes.parejas), vistas = new Set(), repetidas = [];
      for (const e of parejas) { if (vistas.has(e.num)) repetidas.push(e.num); vistas.add(e.num); }
      const dato = (k) => limpia(opc.datos && opc.datos[k]) || an.torneo[k] || '';
      r = DT.leer(an.fuentes.resultados, ASIG_RESULTADOS, { forma: 'mesa', orden: 'n12', plantilla: true, completas: true, parejas, rondas: opc.rondas || an.torneo.rondas, archivo: opc.archivo, partes: opc.partes, decisiones: opc.decisiones,
        datos: { nombre: dato('nombre'), fecha: dato('fecha'), lugar: dato('lugar'), organizador: dato('organizador') } });
      if (repetidas.length) { r.lista.bloqueos.push({ cod: 'T14', msg: `La hoja PAREJAS repite ${repetidas.length > 1 ? 'las parejas' : 'la pareja'} ${repetidas.join(', ')}.`, desde: 1 }); r.lista.publica = false; r.partidas.forEach((p) => p.vals.push({ cod: 'T14', gravedad: 'bloquea', msg: 'Pareja repetida en PAREJAS.', desde: 1 })); }
    } else {
      const { principal, extras } = an.fuentes;
      r = DT.leer(principal.t, opc.asig || DT.asignacion(principal.det), { forma: principal.det.forma, parejas: extras.flatMap((x) => parejasDe(x.t, x.det)), ...opc });
    }
    r.hojas = an.hojas;
    return r;
  }

  // «El resto igual»: la elección de `clave` se copia a los otros nombres dudosos con las mismas palabras que aún no tienen elección
  function restoIgual(dudosos, partes, clave) {
    const palabras = (t) => limpia(t).split(' ').length, base = dudosos.find((d) => d.clave === clave), out = { ...partes };
    if (base && out[clave]) for (const d of dudosos) if (!out[d.clave] && palabras(d.texto) === palabras(base.texto)) out[d.clave] = out[clave];
    return out;
  }

  function reconocer(libro, XLSX) {
    const an = analizar(libro, XLSX);
    if (an.plantilla) return { tipo: 'libro', an };
    return an.fuentes.principal && an.fuentes.extras.length ? { tipo: 'libro', an } : null;
  }

  const API = { analizar, leer, reconocer, restoIgual, TEXTO };
  if (nodo) module.exports = API; else raiz.Libro = API;
})(typeof window !== 'undefined' ? window : globalThis);
