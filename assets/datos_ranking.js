// Copia de programas-domino/tools/ranking/datos_ranking.js: si cambia allí, se copia aquí (y al revés). Lo usa publicar.html (assets/ranking-sombra.js) para comparar con el Excel.
// Datos del Ranking FVD Jaume I (docs/ranking/Datos_ranking.md): importar(libro) lee las hojas de ENTRADA del Excel del ranking y
// validar(datos) da los mismos ✖ y ⚠ que el Excel. `libro` es un libro de SheetJS (XLSX.read); no lee la hoja WEB ni las calculadas.
// Sin dependencias (salvo motor_ranking.js), sin DOM y sin red: vale en Node y en el navegador.
(function (raiz) {
  'use strict';

  const M = typeof module !== 'undefined' && module.exports ? require('./motor_ranking.js') : raiz.MotorRanking;
  const FORMATO = 'ranking-fvd-datos';
  const HOJAS = ['INICIO', 'Jugadores', 'Licencias', 'Torneos', 'Resultados'];   // las que lee importar
  const JR1 = 3, JR2 = 602, LR1 = 3, LR2 = 2002, TR1 = 3, NT = 20, BL = 203, NP = 200, PL1 = 26;
  const COLS_BLOQUE = 'ABCDEFGHIJKL';
  const TIPOS = { sp: 'sp', 'federación': 'federacion', asociación: 'asociacion' };

  const vacio = (x) => x === null || x === undefined || x === '';
  const recorta = (x) => { if (vacio(x)) return null; const s = String(x).trim(); return s === '' ? null : s; };

  // Fecha de una celda (número de Excel, Date o texto dd/mm/aaaa o aaaa-mm-dd) → 'aaaa-mm-dd'.
  function fechaIso(x) {
    if (vacio(x)) return null;
    if (x instanceof Date && !isNaN(x)) return x.toISOString().slice(0, 10);
    if (typeof x === 'number') return new Date(Math.floor(x - 25569) * 864e5).toISOString().slice(0, 10);
    const s = String(x).trim(), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return s || null;
  }

  function importar(libro) {
    const H = (libro && libro.Sheets) || {};
    const v = (ws, a) => {
      const c = ws[a];
      if (!c || c.t === 'e' || c.v === undefined || c.v === null) return null;
      if (typeof c.v === 'string') return c.v.trim() === '' ? null : c.v.trim();
      return c.v;
    };
    if (HOJAS.some((h) => !H[h]) || v(H.Jugadores, 'A2') !== 'Código' || v(H.Jugadores, 'S2') === null || v(H.Torneos, 'B2') !== 'Nombre corto') {
      throw new Error('Este Excel no es el del ranking, o es de una versión antigua: faltan hojas o columnas.');
    }
    const I = H.INICIO;
    const datos = {
      formato: FORMATO,
      version: M.VERSION_DATOS,
      temporada: recorta(v(I, 'C4')),
      cerrada: String(v(I, 'C6') || '').toUpperCase() === 'SÍ',
      ajustes: {
        antes_alta: String(v(I, 'C5') || '').toUpperCase() === 'SÍ',
        n_mejores: v(I, 'C7'),
        plazas_ce: v(I, 'C8'),
        web_id: recorta(v(I, 'C9')),
        normativa_url: recorta(v(I, 'C10')),
        contacto: recorta(libro.Props && libro.Props.Author),
      },
      plazas_manual: {
        sp: [0, 1, 2, 3].map((i) => v(I, 'C' + (PL1 + i))).filter((x) => x !== null),
        open: [4, 5].map((i) => v(I, 'C' + (PL1 + i))).filter((x) => x !== null),
      },
      jugadores: [],
      licencias: [],
      torneos: [],
    };
    const J = H.Jugadores;
    for (let r = JR1; r <= JR2; r++) {
      const [codigo, nombre, apellido1, apellido2, x, notas, resp] = ['A', 'B', 'C', 'D', 'H', 'I', 'S'].map((c) => v(J, c + r));
      if ([codigo, nombre, apellido1, apellido2, x, notas, resp].every((y) => y === null)) continue;
      const s = String(resp || '').toUpperCase();
      datos.jugadores.push({
        fila: r, codigo: recorta(codigo), nombre: recorta(nombre), apellido1: recorta(apellido1), apellido2: recorta(apellido2),
        renuncia_ce: String(x || '').toUpperCase() === 'X', plaza_suelta: s === 'VA' ? 'va' : s === 'NO VA' ? 'no_va' : null, notas: recorta(notas),
      });
    }
    const L = H.Licencias;
    for (let r = LR1; r <= LR2; r++) {
      const [licencia, codigo, asociacion, desde, hasta, alta] = ['A', 'B', 'C', 'D', 'E', 'F'].map((c) => v(L, c + r));
      if ([licencia, codigo, asociacion, desde, hasta, alta].every((y) => y === null)) continue;
      datos.licencias.push({ fila: r, licencia, codigo: recorta(codigo), asociacion: recorta(asociacion), desde, hasta, alta: fechaIso(alta) });
    }
    const T = H.Torneos, R = H.Resultados;
    for (let k = 1; k <= NT; k++) {
      const r = TR1 + k - 1, d1 = 3 + (k - 1) * BL + 3;
      const [nombre, fecha, tipo, fLic, partidas, forzada] = ['B', 'C', 'D', 'E', 'F', 'J'].map((c) => v(T, c + r));
      const resultados = [];
      for (let i = 0; i < NP; i++) {
        const celdas = [...COLS_BLOQUE].map((c) => v(R, c + (d1 + i)));
        if (celdas.every((y) => y === null)) continue;
        const f = { fila: i + 1 };
        M.CAMPOS_FILA.forEach((campo, n) => { f[campo] = celdas[n]; });
        if (typeof f.caso === 'number') f.caso = String(f.caso);
        resultados.push(f);
      }
      if ([nombre, fecha, tipo, fLic, partidas, forzada].every((y) => y === null) && !resultados.length) continue;
      datos.torneos.push({
        col: k, nombre: recorta(nombre), fecha: fechaIso(fecha), tipo: tipo === null ? null : TIPOS[String(tipo).toLowerCase()] || String(tipo),
        fecha_licencias: fechaIso(fLic), partidas, categoria_forzada: forzada, web_id: null, resultados,
      });
    }
    return datos;
  }

  /* Los avisos de la columna «Avisos» del Excel (Jugadores J, Licencias G, Torneos M y Resultados V), con el mismo texto.
     Devuelve [{nivel: '✖'|'⚠', hoja, celda, texto, torneo}]. Vacío = sin avisos. */
  function validar(datos) {
    const out = [];
    const add = (hoja, celda, texto, torneo) => out.push({ nivel: texto[0], hoja, celda, texto, torneo: torneo === undefined ? null : torneo });
    if (!datos || datos.formato !== FORMATO || datos.version !== M.VERSION_DATOS) {
      add('Datos', '', '✖ Estos datos no son del ranking o son de otra versión.');
      return out;
    }
    const may = (x) => String(vacio(x) ? '' : x).toUpperCase();
    const jugadores = (datos.jugadores || []).map((j, i) => ({ j, r: j.fila || JR1 + i }));
    const cuantos = new Map();
    for (const { j } of jugadores) if (recorta(j.codigo)) cuantos.set(may(j.codigo).trim(), (cuantos.get(may(j.codigo).trim()) || 0) + 1);
    for (const { j, r } of jugadores) if (recorta(j.codigo) && cuantos.get(may(j.codigo).trim()) > 1) add('Jugadores', 'J' + r, '✖ Código repetido');

    const ix = M.indices(datos);
    const lics = (datos.licencias || []).map((l, i) => ({ l, r: l.fila || LR1 + i, n: M.lic(l.licencia),
      desde: typeof l.desde === 'number' ? l.desde : 0, hasta: vacio(l.hasta) ? 9999 : l.hasta }));
    const porNumero = new Map();
    for (const x of lics) if (x.n !== null) (porNumero.get(x.n) || porNumero.set(x.n, []).get(x.n)).push(x);
    for (const x of lics) {
      const { l, r } = x, num = typeof x.n === 'number';
      if (vacio(l.licencia)) continue;
      const texto = !recorta(l.codigo) ? '⚠ Sin código de jugador'
        : !cuantos.has(may(l.codigo).trim()) ? '✖ Ese código no está en Jugadores'
          : num && vacio(l.desde) ? '✖ Falta el año desde'
            : !vacio(l.hasta) && l.hasta < x.desde ? '⚠ El año hasta es anterior al año desde'
              : num && porNumero.get(x.n).filter((y) => y.desde <= x.hasta && y.hasta >= x.desde).length > 1 ? '✖ La misma licencia en años que se pisan' : null;
      if (texto) add('Licencias', 'G' + r, texto);
    }

    // El código que escribe el Excel en las columnas O, P y Q: como el del motor, salvo en un torneo sin fecha, donde a un NO/F
    // que luego se federa el Excel sí le pone código
    function codigoExcel(x, f) {
      x = M.lic(x);
      if (x === null) return { codigo: '', fuera: false };
      const fecha = f || '0000-00-00';
      if (typeof x === 'number') {
        if (!f) return { codigo: '', fuera: false };
        const l = (ix.porLic.get(x) || []).find((y) => y.desde <= Number(f.slice(0, 4)) && Number(f.slice(0, 4)) <= y.hasta);
        if (!l) return { codigo: '', fuera: true };
        return { codigo: (ix.antes || f >= l.desdeCuando) && l.codigo ? l.codigo : '', fuera: false };
      }
      const l = (ix.porLic.get(x) || [])[0];
      if (!ix.antes || !l || !l.codigo || !ix.jugadores.has(l.codigo)) return { codigo: '', fuera: false };
      const despues = (ix.porCodigo.get(l.codigo) || []).some((m) => typeof m.lic === 'number' && Number(m.desdeCuando.slice(0, 4)) <= ix.a2 && m.desdeCuando > fecha);
      return { codigo: despues ? l.codigo : '', fuera: false };
    }

    const torneos = (datos.torneos || []).slice().sort((a, b) => a.col - b.col);
    const firma = (t) => (recorta(t.nombre) && recorta(t.fecha) ? `${may(t.nombre).trim()}|${t.fecha}` : null);
    for (const t of torneos) {
      const filas = (t.resultados || []).map((f, i) => Object.assign(M.fila(f), { r: f.fila || i + 1 })).filter((f) => !M.filaVacia(f));
      const tipo = t.tipo === 'sp' || t.tipo === 'federacion' || t.tipo === 'asociacion' ? t.tipo : '';
      if (!filas.length) {
        if (recorta(t.nombre) && !tipo) add('Torneos', 'M' + (TR1 + t.col - 1), '✖ Elige el tipo', t.col);
        continue;
      }
      const P = typeof t.partidas === 'number' ? t.partidas : 0;
      const parejas = filas.filter(M.esPareja);
      const n = parejas.filter((f) => !(typeof f.retirada === 'number' && f.retirada <= 1)).length;
      const nA = parejas.reduce((a, f) => (f.grupo !== null && f.grupo === 'A' && typeof f.puesto === 'number' ? Math.max(a, f.puesto) : a), 0);
      const cat = !vacio(t.categoria_forzada) ? t.categoria_forzada : M.categoria({ tipo }, n);
      const f = recorta(t.fecha_licencias) || recorta(t.fecha);
      const hay = { puesto: false, licencia: false, repetido: false, retirada: false, caso: false };
      for (const x of filas) {
        x.pareja = M.esPareja(x);
        const c = [x.lic1, x.lic2, x.lic_sust].map((l) => codigoExcel(l, f));
        x.codigos = c.map((y) => y.codigo);
        x.fuera = c.some((y) => y.fuera);
      }
      const veces = new Map();
      for (const x of filas) for (const c of x.codigos) if (c) veces.set(c, (veces.get(c) || 0) + 1);
      for (const x of filas) {
        const puesto = typeof x.puesto === 'number' ? x.puesto : 0;
        const pf = x.grupo === 'B' ? nA + puesto : puesto;
        const sinPuntos = x.pareja && cat !== 0 && M.puntosPuesto(cat, pf) === null;
        const malaRetirada = x.pareja && x.retirada !== null && !(Number.isInteger(x.retirada) && x.retirada >= 1 && x.retirada <= P);
        const repetido = x.codigos.some((c) => c && veces.get(c) > 1);
        const sinCaso = x.sustituye_a !== null && x.caso === null;
        hay.puesto = hay.puesto || sinPuntos; hay.licencia = hay.licencia || x.fuera; hay.repetido = hay.repetido || repetido;
        hay.retirada = hay.retirada || malaRetirada; hay.caso = hay.caso || sinCaso;
        const texto = sinPuntos ? '✖ Este puesto no tiene puntos en la tabla'
          : malaRetirada ? `✖ Retirada: escribe la partida (de 1 a ${vacio(t.partidas) ? '' : t.partidas})`
            : x.fuera ? '✖ Licencia que no está en vigor en la fecha del torneo'
              : repetido ? '✖ Este jugador sale dos veces en el torneo'
                : sinCaso ? '✖ Falta el caso de la sustitución (E, 10 o 9)' : null;
        if (texto) add('Resultados', 'V' + (3 + (t.col - 1) * BL + 2 + x.r), texto, t.col);
      }
      const repite = firma(t) !== null && torneos.filter((u) => firma(u) === firma(t)).length > 1;
      const m = [
        !tipo && '✖ Elige el tipo. ',
        !recorta(t.fecha) && '✖ Falta la fecha. ',
        cat === 0 && '✖ Menos de 20 parejas. ',
        hay.puesto && '✖ Algún puesto no tiene puntos en la tabla. ',
        hay.licencia && '✖ Licencia fuera de su año. ',
        hay.repetido && '✖ Un jugador sale dos veces. ',
        hay.retirada && `✖ Retirada fuera de 1…${vacio(t.partidas) ? '' : t.partidas}. `,
        hay.caso && '✖ Falta el caso de una sustitución. ',
        repite && '✖ Este torneo ya está en otra columna (mismo nombre y fecha): no lo repitas, sustituye las filas de ese torneo. ',
        cat !== 0 && P < (cat === 400 ? 4 : 7) && '⚠ Menos partidas que el mínimo del art. 6. ',
      ].filter(Boolean).join('').trim();
      if (m) add('Torneos', 'M' + (TR1 + t.col - 1), m, t.col);
    }
    return out;
  }

  /* La cuenta de errores de la hoja WEB (la que bloquea publicar, VR6): torneos con ✖ en «Estado» más filas con ✖ en Jugadores y Licencias.
     «Elige el tipo» no cuenta en el Estado del Excel. */
  function contarErrores(avisos) {
    return avisos.filter((a) => (a.hoja === 'Torneos'
      ? a.texto.replace('✖ Elige el tipo', '').includes('✖')
      : a.hoja !== 'Resultados' && a.nivel === '✖')).length;
  }

  const API = { FORMATO, HOJAS, importar, validar, contarErrores, fechaIso };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.DatosRanking = API;
})(typeof window !== 'undefined' ? window : globalThis);
