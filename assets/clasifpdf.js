/* Lector del PDF «Clasificación Partida N» que sacan los organizadores desde Access. Saca de él lo mismo que la Hoja de resumen (assets/resumen.js
   lo valida y lo convierte en el JSON de la web): nombre, fecha, partidas y, por cada grupo, una fila por pareja.
   Dos pasos, los dos sin tocar el navegador, para poder probarlos en Node:
   - lineas(paginas): junta los textos sueltos de cada página (con su posición) en líneas, de arriba abajo y de izquierda a derecha.
   - interpretar(lineas): reconoce cabecera, grupos y filas. Lo que no encaja no se descarta: queda en lineasMalas.
   Dos formatos de fila: «Posición Pareja …» con rótulos «Grupo A» / «Grupo B» entre grupos, y «Posición Grupo Pareja …», con la letra del grupo en cada fila.
   Si las columnas son otras (otro orden, otros títulos), no se reconoce ninguna fila: leerPdf deja en r.tabla las celdas partidas por su posición en la página
   (tabla(paginas)), para que el panel pregunte en qué columna está cada dato (assets/columnas.js).
   leerPdf(bytes, pdfjs) los une con pdf.js (assets/vendor, copia local; el módulo lo pasa quien llama). */
(function (raiz) {
  'use strict';

  const MAX_PAGINAS = 30;
  const MILES = '\\d{1,3}(?:\\.\\d{3})+|\\d+';
  // Posición, Nº de pareja, «Jugador 1 - Jugador 2», Ganadas, Perdidas, Dif. Puntos (puede ser negativa), P. Favor, P. Contra
  const FILA = new RegExp(`^(\\d{1,3})\\s+(\\d{1,3})\\s+(\\S.*?)\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+(-?(?:${MILES}))\\s+(${MILES})\\s+(${MILES})$`);
  // Con columna Grupo: Posición, Grupo (una letra), Nº de pareja, «Jugador 1 - Jugador 2», Ganadas, Perdidas, Dif. Puntos, P. Favor, P. Contra
  const FILA_G = new RegExp(`^(\\d{1,3})\\s+([A-Za-zÑñ])\\s+(\\d{1,3})\\s+(\\S.*?)\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+(-?(?:${MILES}))\\s+(${MILES})\\s+(${MILES})$`);
  const esFila = (t) => FILA.test(t) || FILA_G.test(t);
  const RELLENO = /^X{2,}\s+X{2,}\s*-\s*Z{2,}\s+Z{2,}$/i;
  const ENCABEZADO = /^Posici[oó]n\s+(?:Grupo\s+)?Pareja\b/i;
  const PARTIDA = /^Clasificaci[oó]n\s+Partida\s*:?\s*(\d+)\b/i;
  const GRUPO = /^Grupo\s+(\S+)$/i;
  const FECHA = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

  const cifra = (t) => parseInt(t.replace(/\./g, ''), 10);
  const limpia = (t) => String(t).replace(/\s+/g, ' ').trim();

  function fechaIso(t) {
    const m = FECHA.exec(t);
    if (!m) return null;
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return d.getUTCDate() === +m[1] && d.getUTCMonth() === +m[2] - 1 ? `${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}` : null;
  }

  /* paginas: una lista por página de { str, x, y, w } (x e y de la esquina inferior izquierda del texto, w su ancho; la y crece hacia arriba, como en pdf.js).
     Devuelve [{ t, pag, n, items }]: el texto de cada línea, la página (desde 1), el número de línea dentro de la página y sus textos sueltos de izquierda a derecha. */
  function lineasConTextos(paginas) {
    const out = [];
    paginas.forEach((items, i) => {
      const util = items.filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '');
      util.sort((a, b) => b.y - a.y || a.x - b.x);
      const filas = [];
      for (const it of util) {
        const f = filas[filas.length - 1];
        if (f && Math.abs(f.y - it.y) <= 3) f.items.push(it); else filas.push({ y: it.y, items: [it] });
      }
      filas.forEach((f, k) => {
        f.items.sort((a, b) => a.x - b.x);
        out.push({ t: limpia(unir(f.items)), pag: i + 1, n: k + 1, items: f.items });
      });
    });
    return out;
  }
  function unir(items) {
    let t = '', fin = null;
    for (const it of items) {
      if (fin !== null && it.x - fin > 1.5 && !/\s$/.test(t) && !/^\s/.test(it.str)) t += ' ';
      t += it.str;
      fin = it.x + it.w;
    }
    return t;
  }
  const lineas = (paginas) => lineasConTextos(paginas).map(({ t, pag, n }) => ({ t, pag, n }));

  function interpretar(ls) {
    const r = { origen: 'pdf', estructura: [], celdasError: [], largas: [], datos: { nombre: null, fecha: null, lugar: null, organizador: null, partidas: null },
      grupos: { A: [], B: [] }, sust: [], lineasMalas: [], rellenos: 0, paginas: ls.reduce((m, l) => Math.max(m, l.pag), 0) };
    const mala = (l, motivo) => r.lineasMalas.push({ pag: l.pag, n: l.n, t: l.t.slice(0, 70), motivo });
    let grupo = null, primera = true;
    const ficticias = [];
    for (const l of ls) {
      if (l.t === '') continue;
      const esPrimera = primera; primera = false;
      let m;
      if (ENCABEZADO.test(l.t)) continue;
      if ((m = PARTIDA.exec(l.t))) { if (r.datos.partidas === null) r.datos.partidas = parseInt(m[1], 10); continue; }
      if (FECHA.test(l.t)) { if (r.datos.fecha === null) r.datos.fecha = fechaIso(l.t) || l.t; continue; }
      if ((m = GRUPO.exec(l.t))) { grupo = m[1].toUpperCase(); continue; }
      if (esPrimera && !esFila(l.t)) { r.datos.nombre = l.t; continue; }
      let f = null;
      if ((m = FILA.exec(l.t))) f = { g: null, pos: m[1], num: m[2], par: m[3], gan: m[4], per: m[5], dif: m[6], pf: m[7], pc: m[8] };
      else if ((m = FILA_G.exec(l.t))) f = { g: m[2].toUpperCase(), pos: m[1], num: m[3], par: m[4], gan: m[5], per: m[6], dif: m[7], pf: m[8], pc: m[9] };
      if (f) {
        const g = f.g || grupo;                 // la columna Grupo de la fila manda; sin ella, el último rótulo «Grupo X»
        const fila = { _donde: `página ${l.pag}, línea ${l.n}`, _ref: l.n, _hoja: 'PDF', puesto: +f.pos, num: +f.num, pareja: limpia(f.par), zona: null, pg: +f.gan, pp: +f.per,
          dif: f.dif[0] === '-' ? -cifra(f.dif.slice(1)) : cifra(f.dif), pf: cifra(f.pf), pc: cifra(f.pc), lic1: null, lic2: null, ret: null, caso: null };
        if (RELLENO.test(fila.pareja)) {      // el descanso de una pareja: CUENTA, es una pareja más, la última del A (nunca pasa al B); sin licencias y sin puntos
          r.rellenos++;
          ficticias.push({ fila: Object.assign(fila, { ficticia: true }), deB: g === 'B' });
          continue;
        }
        if (g === null) { mala(l, 'es una fila de la clasificación, pero antes no sale ningún «Grupo»'); continue; }
        if (g !== 'A' && g !== 'B') { mala(l, `es del grupo ${g}: solo caben el grupo A y el B`); continue; }
        r.grupos[g].push(fila);
        continue;
      }
      mala(l, 'no es una fila de la clasificación ni una cabecera que conozcamos');
    }
    // El relleno va la última del A y el B empieza después. Si el PDF lo ponía en el B, su puesto era del B: los de detrás suben uno y el relleno toma el siguiente del A.
    let fin = Math.max(0, ...r.grupos.A.map((x) => x.puesto), ...ficticias.filter((x) => !x.deB).map((x) => x.fila.puesto));
    for (const { fila, deB } of ficticias) {
      if (deB) { for (const x of r.grupos.B) if (x.puesto > fila.puesto) x.puesto--; fila.puesto = ++fin; }
      r.grupos.A.push(fila);
    }
    return r;
  }

  /* Tabla sin interpretar, para cuando las columnas no son las que conocemos. Las filas son las líneas que empiezan por un número y acaban en una cifra (al menos 3, con
     6 textos sueltos o más). Las columnas salen de la posición de los textos: los que se solapan en horizontal en alguna fila son la misma columna (los nombres llevan espacios,
     así que no se parte por espacios). El título de cada columna es el de la cabecera que más se le acerca. Devuelve { titulos, filas: [{ celdas, pag, n }], datos } o null. */
  const HUECO = 3, ES_CIFRA = /^-?\d{1,3}(?:\.\d{3})+$|^-?\d+$/;
  function tabla(paginas, datos) {
    const todas = lineasConTextos(paginas);
    const filas = todas.filter((l) => /^\d{1,3}\s+\S.*\d$/.test(l.t) && l.items.length >= 6);
    if (filas.length < 3) return null;
    const iv = filas.flatMap((l) => l.items.map((it) => [it.x, it.x + it.w])).sort((a, b) => a[0] - b[0]);
    const bandas = [];
    for (const [a, b] of iv) { const u = bandas[bandas.length - 1]; if (u && a <= u[1] + HUECO) u[1] = Math.max(u[1], b); else bandas.push([a, b]); }
    if (bandas.length < 6 || bandas.length > 30) return null;
    const de = (it) => bandas.findIndex(([a, b]) => it.x >= a - 0.01 && it.x <= b + 0.01);
    const celdas = filas.map((l) => {
      const por = bandas.map(() => []);
      for (const it of l.items) por[de(it)].push(it);
      return { celdas: por.map((its) => limpia(unir(its))), pag: l.pag, n: l.n };
    });
    // al menos 5 columnas de cifras: si no, es otra cosa (una factura, una lista de números de teléfono…)
    const numericas = bandas.filter((_, j) => celdas.filter((c) => ES_CIFRA.test(c.celdas[j])).length >= 0.8 * celdas.length).length;
    if (numericas < 5) return null;
    // cabecera: la línea con varios textos justo encima de la primera fila de datos de la primera página que tenga
    const primera = filas[0], pos = todas.indexOf(primera);
    let cab = null;
    for (let k = pos - 1; k >= 0 && k >= pos - 4 && todas[k].pag === primera.pag; k--) if (todas[k].items.length >= 3) { cab = todas[k]; break; }
    const titulos = bandas.map(() => []);
    if (cab) {
      const tit = [];
      for (const it of cab.items) { const u = tit[tit.length - 1]; if (u && it.x - u.x1 <= 4) { u.t += (/\s$/.test(u.t) || /^\s/.test(it.str) ? '' : ' ') + it.str; u.x1 = it.x + it.w; } else tit.push({ t: it.str, x0: it.x, x1: it.x + it.w }); }
      for (const t of tit) {
        let mejor = 0, hueco = Infinity, solape = -1;
        bandas.forEach(([a, b], j) => {
          const h = Math.max(0, a - t.x1, t.x0 - b), o = Math.min(b, t.x1) - Math.max(a, t.x0);
          if (h < hueco || (h === hueco && o > solape)) { mejor = j; hueco = h; solape = o; }
        });
        titulos[mejor].push(limpia(t.t));
      }
    }
    return { origen: 'pdf', titulos: titulos.map((t) => t.join(' ')), filas: celdas, datos: { nombre: datos.nombre, fecha: datos.fecha, partidas: datos.partidas } };
  }

  // Lee el PDF entero. pdfjs: el módulo de assets/vendor/pdf.min.mjs, con su workerSrc ya puesto.
  async function leerPdf(bytes, pdfjs) {
    let doc;
    const tarea = pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, useWorkerFetch: false, enableXfa: false, verbosity: 0 });
    try {
      doc = await tarea.promise;
    } catch (e) {
      tarea.destroy();
      throw new Error('No se ha podido leer el PDF. ¿Está dañado, tiene contraseña o es de otro programa?');
    }
    try {
      if (doc.numPages > MAX_PAGINAS) throw new Error(`Este PDF tiene ${doc.numPages} páginas: demasiadas para ser una clasificación. ¿Es el PDF de «Clasificación Partida»?`);
      const paginas = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const pag = await doc.getPage(i);
        const tc = await pag.getTextContent();
        paginas.push(tc.items.map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width })));
        pag.cleanup();
      }
      const ls = lineas(paginas);
      if (!ls.some((l) => l.t)) throw new Error('Este PDF no tiene texto que se pueda leer (¿es una foto o un escaneo?). Pide al organizador el PDF que sale directamente de Access.');
      const r = interpretar(ls);
      if (!r.grupos.A.length && !r.grupos.B.length) { const t = tabla(paginas, r.datos); if (t) r.tabla = t; }   // no es el formato que conocemos: ¿parece una clasificación?
      return r;
    } finally {
      tarea.destroy();
    }
  }

  const API = { lineas, interpretar, tabla, leerPdf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.ClasifPdf = API;
})(typeof window !== 'undefined' ? window : globalThis);
