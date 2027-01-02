// Copia de programas-domino/tools/ranking/excel_ranking.js: si cambia allí, se copia aquí (y al revés). Lo usa el apartado «Ranking» de publicar.html para descargar el Excel.
// rellenar(bytesDelExcel, datos): devuelve el Excel del ranking con los datos al día, para descargarlo.
// Cambia solo las celdas de entrada cuyo valor es distinto, editando el XML dentro del .xlsx, y pide a Excel que recalcule al abrir.
// El resto de partes del archivo queda idéntico byte a byte. Los resultados guardados de las fórmulas siguen siendo los de antes
// hasta que un programa de hojas de cálculo lo abra y lo guarde: para calcular hay que leer las hojas de entrada, no la hoja WEB.
// Sin dependencias (salvo datos_ranking.js), sin DOM y sin red: vale en Node (18 o más) y en el navegador.
(function (raiz) {
  'use strict';

  const D = typeof module !== 'undefined' && module.exports ? require('./datos_ranking.js') : raiz.DatosRanking;
  const M = typeof module !== 'undefined' && module.exports ? require('./motor_ranking.js') : raiz.MotorRanking;
  const NO_ES = 'Este Excel no es el del ranking, o es de una versión antigua: faltan hojas o columnas.';
  const TIPOS = { sp: 'SP', federacion: 'Federación', asociacion: 'Asociación' };
  const ENTRADA = {   // columnas que se escriben a mano en cada hoja
    INICIO: 'C', Jugadores: 'ABCDHIS', Licencias: 'ABCDEF', Torneos: 'BCDEFJ', Resultados: 'ABCDEFGHIJKL',
  };

  // ------------------------------------------------------------------------------------------ el archivo comprimido
  const TABLA_CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const pasar = async (bytes, T) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new T('deflate-raw'))).arrayBuffer());
  const vista = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (b, p) => vista(b).getUint16(p, true), u32 = (b, p) => vista(b).getUint32(p, true);
  const texto = (b) => new TextDecoder().decode(b);

  function leerZip(b) {
    let e = b.length - 22;
    while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
    if (e < 0) throw new Error(NO_ES);
    const n = u16(b, e + 10), dir = u32(b, e + 16), partes = [];
    for (let i = 0, p = dir; i < n; i++) {
      const largo = 46 + u16(b, p + 28) + u16(b, p + 30) + u16(b, p + 32);
      partes.push({ nombre: texto(b.subarray(p + 46, p + 46 + u16(b, p + 28))), central: b.slice(p, p + largo),
        metodo: u16(b, p + 10), comprimido: u32(b, p + 20), desde: u32(b, p + 42) });
      p += largo;
    }
    const orden = partes.slice().sort((x, y) => x.desde - y.desde);
    orden.forEach((x, i) => {   // cada parte, con todo lo suyo, tal como está guardada
      x.guardada = b.subarray(x.desde, i + 1 < orden.length ? orden[i + 1].desde : dir);
      x.cabecera = 30 + u16(x.guardada, 26) + u16(x.guardada, 28);
    });
    return { partes, orden };
  }

  async function abrir(parte) {
    const c = parte.guardada.subarray(parte.cabecera, parte.cabecera + parte.comprimido);
    return texto(parte.metodo === 0 ? c : await pasar(c, DecompressionStream));
  }

  async function cambiar(parte, contenido) {
    const plano = new TextEncoder().encode(contenido), comp = await pasar(plano, CompressionStream);
    const nueva = new Uint8Array(parte.cabecera + comp.length);
    nueva.set(parte.guardada.subarray(0, parte.cabecera));
    nueva.set(comp, parte.cabecera);
    const anotar = (b, p) => {   // p: dónde empiezan los campos «marcas, método, hora, fecha, crc, tamaños»
      const v = vista(b);
      v.setUint16(p, v.getUint16(p, true) & ~8, true);   // los tamaños van en la cabecera, no detrás de los datos
      v.setUint16(p + 2, 8, true);
      v.setUint32(p + 8, crc(plano), true); v.setUint32(p + 12, comp.length, true); v.setUint32(p + 16, plano.length, true);
    };
    anotar(nueva, 6);
    anotar(parte.central, 8);
    parte.guardada = nueva;
  }

  function escribirZip({ partes, orden }) {
    let pos = 0;
    for (const x of orden) { vista(x.central).setUint32(42, pos, true); pos += x.guardada.length; }
    const dir = partes.reduce((a, x) => a + x.central.length, 0);
    const out = new Uint8Array(pos + dir + 22);
    let p = 0;
    for (const trozo of [...orden.map((x) => x.guardada), ...partes.map((x) => x.central)]) { out.set(trozo, p); p += trozo.length; }
    const v = vista(out);
    v.setUint32(p, 0x06054b50, true); v.setUint16(p + 8, partes.length, true); v.setUint16(p + 10, partes.length, true);
    v.setUint32(p + 12, dir, true); v.setUint32(p + 16, pos, true);
    return out;
  }

  // ------------------------------------------------------------------------------------------ el XML de las hojas
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const leerXml = (s) => s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(parseInt(e.slice(e[1] === 'x' ? 2 : 1), e[1] === 'x' ? 16 : 10)) : ENT[e] || m))
    .replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  const escXml = (s) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r/g, '&#13;');
  const atributo = (etiqueta, a) => { const m = new RegExp(`\\s${a}="([^"]*)"`).exec(etiqueta); return m ? leerXml(m[1]) : null; };
  const textos = (xml) => leerXml((xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').match(/<t(?:\s[^>]*)?>[^<]*<\/t>/g) || [])
    .map((t) => t.slice(t.indexOf('>') + 1, -4)).join(''));
  const columna = (letras) => [...letras].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);
  const CELDA = /<c r="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;
  const FILA = /<row r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g;

  /* Las celdas de una hoja como las da SheetJS ({A1: {t, v}}), solo de las columnas que se escriben a mano. */
  function leerHoja(xml, columnas, compartidos) {
    const ws = {};
    for (const m of xml.matchAll(CELDA)) {
      if (m[1].length !== 1 || !columnas.includes(m[1])) continue;
      const celda = m[0], t = atributo(celda.slice(0, celda.indexOf('>') + 1), 't') || 'n';
      const v = /<v>([\s\S]*?)<\/v>/.exec(celda);
      if (t === 'inlineStr') ws[m[1] + m[2]] = { t: 's', v: textos(celda) };
      else if (v) {
        ws[m[1] + m[2]] = t === 's' ? { t: 's', v: compartidos[Number(v[1])] } : t === 'str' ? { t: 's', v: leerXml(v[1]) }
          : t === 'e' ? { t: 'e', v: v[1] } : t === 'b' ? { t: 'b', v: v[1] === '1' } : { t: 'n', v: Number(v[1]) };
      }
    }
    return ws;
  }

  /* Escribe `cambios` (Map referencia → valor, null = vaciar) en el XML de una hoja, conservando el estilo de cada celda. */
  function escribirHoja(xml, hoja, cambios) {
    const porFila = new Map();
    for (const [ref, v] of cambios) {
      const [, col, fila] = /^([A-Z]+)(\d+)$/.exec(ref);
      (porFila.get(+fila) || porFila.set(+fila, []).get(+fila)).push({ col, v, ref });
    }
    const estilosCol = (xml.match(/<col\s[^>]*>/g) || []).map((c) => [+atributo(c, 'min'), +atributo(c, 'max'), atributo(c, 'style')]);
    const celda = (ref, v, estilo) => {
      const ab = `<c r="${ref}"${estilo ? ` s="${estilo}"` : ''}`;
      return v === null ? ab + '/>' : typeof v === 'number' ? `${ab}><v>${v}</v></c>`
        : `${ab} t="inlineStr"><is><t xml:space="preserve">${escXml(v)}</t></is></c>`;
    };
    function fila(n, anterior) {
      const abre = anterior ? anterior.slice(0, anterior.indexOf('>') + 1).replace(/\/>$/, '>') : `<row r="${n}">`;
      const estiloFila = atributo(abre, 'customFormat') === '1' ? atributo(abre, 's') : null;
      const celdas = new Map();   // columna (número) → XML
      for (const m of (anterior || '').matchAll(CELDA)) celdas.set(columna(m[1]), m[0]);
      for (const { col, v, ref } of porFila.get(n)) {
        const k = columna(col), vieja = celdas.get(k);
        if (vieja && vieja.includes('<f')) {
          throw new Error(`La celda ${hoja}!${ref} tiene una fórmula. Para cambiarla desde aquí, escríbela antes en el Excel como un dato.`);
        }
        const c = estilosCol.find(([min, max]) => min <= k && k <= max);
        const estilo = vieja ? atributo(vieja.slice(0, vieja.indexOf('>') + 1), 's') : estiloFila || (c && c[2]);
        celdas.set(k, celda(ref, v, estilo));
      }
      porFila.delete(n);
      return abre.replace(/\sspans="[^"]*"/, '') + [...celdas].sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('') + '</row>';
    }
    const faltan = () => [...porFila.keys()].sort((a, b) => a - b);
    let pendientes = faltan(), i = 0;
    const antesDe = (n) => {   // las filas que no estaban y van antes de la fila n
      let s = '';
      while (i < pendientes.length && pendientes[i] < n) s += fila(pendientes[i++]);
      return s;
    };
    const a = xml.indexOf('<sheetData'), fin = xml.indexOf('</sheetData>');
    if (a < 0) throw new Error(NO_ES);
    if (fin < 0) return xml.replace(/<sheetData\s*\/>/, () => '<sheetData>' + antesDe(Infinity) + '</sheetData>');
    const datos = xml.slice(a, fin).replace(FILA, (m, r) => {
      const previas = antesDe(+r);
      if (pendientes[i] === +r) { i++; return previas + fila(+r, m); }
      return previas + m;
    });
    return xml.slice(0, a) + datos + antesDe(Infinity) + xml.slice(fin);
  }

  // ------------------------------------------------------------------------------------------ los datos en sus celdas
  // Fila de cada elemento: la suya si sigue en orden; si no, la siguiente libre. El orden de la lista no cambia.
  function filas(lista, primera, ultima, que) {
    if (lista.length > ultima - primera + 1) throw new Error(`El Excel admite ${ultima - primera + 1} ${que} y hay ${lista.length}.`);
    let previa = primera - 1;
    const out = lista.map((x) => (previa = Number.isInteger(x.fila) && x.fila > previa ? x.fila : previa + 1));
    return previa > ultima ? lista.map((_, i) => primera + i) : out;
  }

  const serie = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? Date.parse(iso) / 864e5 + 25569 : iso);
  const numero = (x) => (typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : x);
  const siNo = (x) => (x ? 'SÍ' : 'NO');

  /* Los datos como {hoja: Map(celda → valor)}; las celdas vacías no salen. */
  function celdas(d) {
    const out = {};
    for (const h of D.HOJAS) out[h] = new Map();
    const pon = (h, ref, v) => { if (v !== null && v !== undefined && v !== '') out[h].set(ref, v); };
    const linea = (h, cols, r, valores) => valores.forEach((v, n) => pon(h, cols[n] + r, v));
    const aj = d.ajustes;
    [d.temporada, siNo(aj.antes_alta), siNo(d.cerrada), aj.n_mejores, aj.plazas_ce, aj.web_id, aj.normativa_url]
      .forEach((v, n) => pon('INICIO', 'C' + (4 + n), v));
    const { sp, open } = d.plazas_manual;
    if (sp.length > 4 || open.length > 2) throw new Error('El Excel admite 4 plazas de Súper Prestigio y 2 de Open corregidas a mano.');
    sp.forEach((v, n) => pon('INICIO', 'C' + (26 + n), v));
    open.forEach((v, n) => pon('INICIO', 'C' + (30 + n), v));

    filas(d.jugadores, 3, 602, 'jugadores').forEach((r, i) => {
      const j = d.jugadores[i];
      linea('Jugadores', ENTRADA.Jugadores, r, [j.codigo, j.nombre, j.apellido1, j.apellido2, j.renuncia_ce ? 'X' : null, j.notas,
        { va: 'Va', no_va: 'No va' }[j.plaza_suelta]]);
    });
    filas(d.licencias, 3, 2002, 'licencias').forEach((r, i) => {
      const l = d.licencias[i];
      linea('Licencias', ENTRADA.Licencias, r, [l.licencia, l.codigo, l.asociacion, l.desde, l.hasta, serie(l.alta)]);
    });
    const usadas = new Set();
    for (const t of d.torneos) {
      if (!Number.isInteger(t.col) || t.col < 1 || t.col > 20 || usadas.has(t.col)) {
        throw new Error('El Excel admite 20 torneos, cada uno en una columna del 1 al 20.');
      }
      usadas.add(t.col);
      linea('Torneos', ENTRADA.Torneos, 2 + t.col,
        [t.nombre, serie(t.fecha), TIPOS[t.tipo] || t.tipo, serie(t.fecha_licencias), t.partidas, t.categoria_forzada]);
      const d1 = 6 + 203 * (t.col - 1);
      filas(t.resultados, 1, 200, 'filas de resultados por torneo').forEach((r, i) => {
        const f = t.resultados[i];
        linea('Resultados', ENTRADA.Resultados, d1 + r - 1,
          M.CAMPOS_FILA.map((k) => (k === 'sustituye_a' || k === 'caso' ? numero(f[k]) : f[k])));
      });
    }
    return out;
  }

  // ------------------------------------------------------------------------------------------ rellenar
  async function rellenar(bytes, datos) {
    if (!datos || datos.formato !== D.FORMATO || datos.version !== M.VERSION_DATOS) {
      throw new Error('Estos datos no son del ranking o son de otra versión.');
    }
    const zip = leerZip(new Uint8Array(bytes));
    const parte = (n) => zip.partes.find((x) => x.nombre === n);
    const abrirSi = async (n) => (parte(n) ? abrir(parte(n)) : '');
    const libro = await abrirSi('xl/workbook.xml');
    const rutas = new Map(((await abrirSi('xl/_rels/workbook.xml.rels')).match(/<Relationship\s[^>]*>/g) || [])
      .map((r) => [atributo(r, 'Id'), 'xl/' + atributo(r, 'Target').replace(/^\/?(xl\/)?/, '')]));
    const compartidos = ((await abrirSi('xl/sharedStrings.xml')).match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).map(textos);
    const hojas = {}, excel = { Sheets: {}, Props: {} };
    for (const s of libro.match(/<sheet\s[^>]*>/g) || []) {
      const nombre = atributo(s, 'name'), ruta = rutas.get(atributo(s, 'r:id'));
      if (!D.HOJAS.includes(nombre) || !parte(ruta)) continue;
      hojas[nombre] = { ruta, xml: await abrir(parte(ruta)) };
      excel.Sheets[nombre] = leerHoja(hojas[nombre].xml, ENTRADA[nombre], compartidos);
    }
    const autor = /<dc:creator>([\s\S]*?)<\/dc:creator>/.exec(await abrirSi('docProps/core.xml'));
    excel.Props.Author = autor ? leerXml(autor[1]) : null;
    const antes = D.importar(excel);
    const viejas = celdas(antes), nuevas = celdas(datos);
    for (const h of D.HOJAS) {
      const cambios = new Map();
      for (const ref of new Set([...viejas[h].keys(), ...nuevas[h].keys()])) {
        const v = nuevas[h].has(ref) ? nuevas[h].get(ref) : null;
        if (!viejas[h].has(ref) || viejas[h].get(ref) !== v) cambios.set(ref, v);
      }
      if (h === 'INICIO') {
        // las plazas a mano se leen juntando las casillas rellenas: si la lista cambia, se escriben todas sus casillas
        for (const [clave, primera, n] of [['sp', 26, 4], ['open', 30, 2]]) {
          if (JSON.stringify(antes.plazas_manual[clave]) === JSON.stringify(datos.plazas_manual[clave])) continue;
          for (let i = 0; i < n; i++) cambios.set('C' + (primera + i), nuevas[h].has('C' + (primera + i)) ? nuevas[h].get('C' + (primera + i)) : null);
        }
      }
      if (cambios.size) await cambiar(parte(hojas[h].ruta), escribirHoja(hojas[h].xml, h, cambios));
    }
    let recalcular = libro.replace(/<calcPr\b([^>]*?)\s*(\/?)>/, (m, a, barra) =>
      `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${barra}>`);
    if (recalcular === libro && !/fullCalcOnLoad="1"/.test(libro)) {   // sin calcPr: va detrás de los nombres o de las hojas
      recalcular = libro.replace(libro.includes('</definedNames>') ? '</definedNames>' : '</sheets>', '$&<calcPr fullCalcOnLoad="1"/>');
    }
    await cambiar(parte('xl/workbook.xml'), recalcular);
    return escribirZip(zip);
  }

  const API = { rellenar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.ExcelRanking = API;
})(typeof window !== 'undefined' ? window : globalThis);
