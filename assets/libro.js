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
      else if (/grupo b$|grupo b /.test(k)) d.rondaB = limpia(v);      // «Primera ronda del grupo B»
      else if (/rondas/.test(k)) { const n = entero(typeof v === 'string' ? v.trim() : v); d.rondas = n >= 1 && n <= 16 ? n : null; }
    }
    return d;
  }

  // Las parejas de la plantilla (columnas fijas) o de una hoja de jugadores / clasificación (columnas detectadas): [{ num, n1, n2, l1, l2, pf, fila, hoja }]
  // Las columnas de PAREJAS a partir de la sexta se reconocen por su nombre (y las que la plantilla no conoce se dicen)
  function columnas(tabla, desde) {
    const c = { pf: -1, grupo: -1, otras: [] };
    tabla.titulos.forEach((t, i) => {
      const k = norm(t);
      if (i < desde || !k) return;
      if (desde === CABECERAS.parejas.length && c.pf < 0 && /^(puesto|posicion|clasificacion)/.test(k)) c.pf = i;
      else if (desde === CABECERAS.parejas.length && c.grupo < 0 && /^grupo/.test(k)) c.grupo = i;
      else c.otras.push(t);
    });
    return c;
  }
  function parejasFijas(tabla) {
    const c = columnas(tabla, CABECERAS.parejas.length), v = (f, i) => (i < 0 ? '' : f.celdas[i]);
    return tabla.filas.map((f) => ({ num: entero(f.celdas[0]), l1: f.celdas[1], n1: limpia(f.celdas[2]), l2: f.celdas[3], n2: limpia(f.celdas[4]), pf: v(f, c.pf), grupo: v(f, c.grupo), fila: f.n, hoja: tabla.hoja })).filter((e) => !isNaN(e.num));
  }

  /* ---------- grupo B en la plantilla ---------- */
  const y = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : String(a[0]));
  const lasParejas = (a) => (a.length === 1 ? 'la pareja ' + a[0] : 'las parejas ' + (a.length > 8 ? a.slice(0, 8).join(', ') + '…' : y(a)));
  // Quién es del B y desde qué ronda. De la plantilla nueva sale de sus columnas; de la antigua (sin columna Grupo), de lo que contesta la mesa en «¿Hubo grupo B?»:
  // resp = { hubo, ronda, nA (cuántas parejas hay en el A, si el «Puesto final» está entero y corrido) | nums (los números de pareja del B) }
  function grupos(an, parejas, resp, total) {
    const problemas = [], mal = (cod, msg, gravedad) => problemas.push({ cod, gravedad: gravedad || 'bloquea', msg });
    const jugadas = Math.max(0, ...an.fuentes.resultados.filas.map((f) => entero(f.celdas[0]) || 0));
    for (const [hoja, otras] of [['PAREJAS', columnas(an.fuentes.parejas, CABECERAS.parejas.length).otras], ['RESULTADOS', columnas(an.fuentes.resultados, CABECERAS.resultados.length).otras]])
      if (otras.length) mal('T36', `La hoja ${hoja} tiene ${otras.length === 1 ? 'una columna que la plantilla no conoce' : 'columnas que la plantilla no conoce'} (${y(otras.map((t) => `«${t}»`))}): no se ${otras.length === 1 ? 'lee' : 'leen'}.`, 'avisa');
    // la primera ronda del B: de 2 en adelante y dentro del torneo
    const ronda = (texto) => {
      const n = entero(limpia(texto));
      if (n >= 2 && n <= 16 && !(total && n > total)) return n;
      mal('T37', `La primera ronda del grupo B tiene que ser un número de 2 a ${total || 16}, y pone «${limpia(texto)}».`);
      return null;
    };
    let corte = null, enB = [];
    if (an.sinGrupo) {
      const r = resp || (an.torneo.rondaB ? { hubo: true, ronda: an.torneo.rondaB } : { hubo: false });
      if (!r.hubo) return { problemas, buscarB: true };
      const falta = [], nums = parejas.map((p) => p.num);
      if (vacia(r.ronda)) falta.push('la primera ronda del grupo B'); else corte = ronda(r.ronda);
      if (an.corrido && vacia(r.nums)) {
        const nA = entero(limpia(r.nA));
        if (nA >= 1 && nA < nums.length) enB = parejas.filter((p) => entero(p.pf) > nA).map((p) => p.num);
        else falta.push(`cuántas parejas hay en el grupo A (de 1 a ${nums.length - 1})`);
      } else {
        const escritos = limpia(r.nums).split(/[^0-9]+/).filter(Boolean).map(Number), noEstan = escritos.filter((n) => !nums.includes(n));
        if (noEstan.length) falta.push(`revisar los números del grupo B: ${lasParejas(noEstan)} no ${noEstan.length === 1 ? 'está' : 'están'} en la hoja PAREJAS`);
        else if (!escritos.length || new Set(escritos).size === nums.length) falta.push('los números de pareja del grupo B');
        else enB = [...new Set(escritos)];
      }
      if (falta.length) mal('T38', `Para publicar con grupo B falta ${falta.join(' y ')}.`);
    } else {
      const raros = [], vacias = [], deA = [];
      for (const p of parejas) {
        const g = norm(p.grupo).replace(/^grupo /, '');
        if (!g) vacias.push(p.num); else if (g === 'b') enB.push(p.num); else if (g === 'a') deA.push(p.num); else raros.push(`la pareja ${p.num} («${limpia(p.grupo)}»)`);
      }
      if (raros.length) mal('T31', `El grupo solo puede ser A o B: ${y(raros.slice(0, 8))}.`);
      if (vacias.length && enB.length) mal('T32', `Falta el grupo de ${lasParejas(vacias)}: como hay grupo B, sin él no se sabe en qué clasificación ${vacias.length === 1 ? 'va' : 'van'}.`);
      else if (vacias.length && deA.length) mal('T32', `Falta el grupo de ${lasParejas(vacias)}. No hay ninguna del B, así que ${vacias.length === 1 ? 'va' : 'van'} en el A.`, 'avisa');
      const puesta = !vacia(an.torneo.rondaB);
      if (puesta) corte = ronda(an.torneo.rondaB);
      if (enB.length && !puesta) mal('T33', 'Hay parejas en el grupo B y falta decir en qué ronda empieza: rellena «Primera ronda del grupo B» en la hoja TORNEO.');
      if (!enB.length && corte && jugadas >= corte && !raros.length) mal('T34', `La hoja TORNEO dice que el grupo B empieza en la ronda ${corte} y ninguna pareja tiene B en la columna Grupo.`);
      if (!enB.length && !puesta) return { problemas, buscarB: true };
    }
    return { problemas, grupos: corte && enB.length ? { corte, enB } : null };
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
      // la cabecera puede llevar una aclaración entre paréntesis: «Licencia jugador 1 (4 últimas cifras)»
      const cabOk = (t, n) => !t || CABECERAS[n].every((c, i) => [t.titulos[i] || '', String(t.titulos[i] || '').replace(/\(.*?\)/g, '')].some((x) => norm(x) === c));
      if (cabOk(t0, 'resultados') && cabOk(t1, 'parejas')) {
        const hojas = nombres.map((h) => { const n = norm(h), papel = n === 'instrucciones' ? 'instrucciones' : HOJAS.includes(n) ? n : 'otra'; return { hoja: h, papel, texto: TEXTO[papel] }; });
        const error = !t0 ? 'La hoja RESULTADOS no tiene ninguna fila.' : !t1 ? 'La hoja PAREJAS no tiene ninguna fila.' : null;
        // sinGrupo: la plantilla antigua, sin columna Grupo. corrido: el «Puesto final» está en todas las parejas y va de 1 al número de ellas, sin repetir
        const ps = t1 ? parejasFijas(t1) : [], pfs = ps.map((e) => entero(e.pf)).sort((a, b) => a - b);
        return { plantilla: true, hojas, torneo: leerTorneo(libro, XLSX, porNorm.torneo), fuentes: { resultados: t0, parejas: t1 }, error,
          sinGrupo: !!t1 && columnas(t1, CABECERAS.parejas.length).grupo < 0, corrido: !!ps.length && pfs.every((n, i) => n === i + 1) };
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
      const g = grupos(an, parejas, opc.grupoB, opc.rondas || an.torneo.rondas);
      r = DT.leer(an.fuentes.resultados, ASIG_RESULTADOS, { forma: 'mesa', orden: 'n12', plantilla: true, completas: true, parejas, grupos: g.grupos, buscarB: g.buscarB, problemas: g.problemas, rondas: opc.rondas || an.torneo.rondas, archivo: opc.archivo, partes: opc.partes, decisiones: opc.decisiones,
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
