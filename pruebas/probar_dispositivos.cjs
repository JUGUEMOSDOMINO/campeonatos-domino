// Prueba de que la web se ve entera en cualquier dispositivo: nada se oculta, nada se corta, la página no se desplaza en horizontal.
// Regla fija del plan (Anexo A, «Web en cualquier dispositivo»). Uso: node pruebas/probar_dispositivos.cjs [url-base] [carpeta-de-capturas]
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const TAMANOS = [[320, 640], [360, 780], [390, 844], [412, 915], [667, 375], [768, 1024], [1280, 800]];
// Qué trozo de TAMANOS se hace: TROZO_TAMANOS=«i/n» (1/3: el 1.º, el 4.º y el 7.º). Sin la variable, todos. Un valor que no valga, falla.
const trozo = process.env.TROZO_TAMANOS;
let tamanos = TAMANOS;
if (trozo !== undefined) {
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(trozo);
  if (!m || +m[1] > +m[2] || +m[2] > TAMANOS.length) { console.error(`TROZO_TAMANOS no vale: «${trozo}»`); process.exit(1); }
  tamanos = TAMANOS.filter((_, j) => j % m[2] === m[1] - 1);
}
// Para el trabajo «cobertura»: dice los tamaños del trozo y sale con 3, que no es verde (no comprueba nada).
if (process.env.LISTAR_TAMANOS) { console.log(tamanos.map((t) => t.join('x')).join('\n')); process.exit(3); }
const { chromium } = require('playwright');
const XLSXW = require('../assets/xlsx.mini.min.js');
// Excel con la clasificación en otro orden y con otros títulos (los de la fila 1 son largos a propósito: tienen que verse enteros)
const XLSX_COLUMNAS_TITULOS = ['Número de pareja en el torneo', 'Jugador A', 'Jugador B', 'Categoría', 'Partidas ganadas', 'Partidas perdidas', 'Tantos a favor', 'Tantos en contra', 'Saldo de tantos'];
function XLSXW_ESCRIBIR(filas) {
  const aoa = [XLSX_COLUMNAS_TITULOS, ...filas.map((f, i) => { const [a, b] = f[0].split(' - '); return [[5, 3, 7, 2, 9, 11][i], a, b, 'A', f[1], f[2], f[4], f[5], f[3]]; })];
  return Buffer.from(XLSXW.write({ SheetNames: ['Hoja1'], Sheets: { Hoja1: XLSXW.utils.aoa_to_sheet(aoa) } }, { type: 'buffer', bookType: 'xlsx' }));
}
// Cada título de columna de las tablas del paso «¿Dónde está cada dato?» va entero y en una sola línea
function titulosEnUnaLinea() {
  const f = [];
  for (const th of document.querySelectorAll('.cols-tabla th')) {
    const r = document.createRange(); r.selectNodeContents(th);
    const lineas = new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
    if (lineas.size > 1) f.push(`título de columna en varias líneas: «${th.textContent}»`);
    if (th.scrollWidth > th.clientWidth + 1) f.push(`título de columna cortado: «${th.textContent}»`);
  }
  return f;
}
const { instalar, sembrar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const FD = require('./formato_datos.cjs');
const { CONTRASENA_PRUEBA, recordarPrueba } = require('./cripto_prueba.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const capt = process.argv[3];
const raiz = path.join(__dirname, '..');
const D = 'd=datos/_prueba';
const PESTANAS = ['', 'clasificacion', 'mesas', 'parejas', 'folleto', 'normativa'];

// Se ejecuta en la página. Devuelve la lista de fallos (texto).
// Lo que se abre a petición no es información oculta. En las páginas de la web, solo [hidden]. En las páginas sueltas del árbitro (jugar, retos, federación y casos del libro)
// también las ventanas del juego (.hidden) y el aviso de «escribe tu razonamiento» de los casos (.aviso-escribir).
function revisar() {
  const fallos = [];
  const A_PETICION = ['portada', 'torneo', 'publicar'].includes(document.body.dataset.pagina) ? '[hidden]' : '[hidden], .hidden, .aviso-escribir';
  const nombre = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' «' + (e.textContent || '').trim().slice(0, 40) + '»';
  const iw = document.documentElement.clientWidth;
  // (a) la página no se desplaza en horizontal
  if (document.documentElement.scrollWidth > iw || document.body.scrollWidth > iw) fallos.push(`(a) la página se desplaza en horizontal: ${document.documentElement.scrollWidth} > ${iw}`);
  const todos = [...document.body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(e.tagName) && !e.closest('.solo-lector'));
  const scroller = (e) => /auto|scroll/.test(getComputedStyle(e).overflowX);
  for (const e of todos) {
    const s = getComputedStyle(e);
    const conTexto = (e.textContent || '').trim() !== '';
    // (b) datos ocultos
    // Las tablas del panel de envíos pasan a bloques en móvil: la cabecera deja de verse porque cada celda lleva su título delante (td::before). Se comprueba que es así.
    if (conTexto && e.tagName === 'THEAD' && s.display === 'none' && e.closest('table.tabla-panel')) {
      const fila = e.closest('table').tBodies[0] && e.closest('table').tBodies[0].rows[0];
      for (const [i, th] of [...e.querySelectorAll('th')].entries()) {
        const c = fila && fila.cells[i], t = c ? getComputedStyle(c, '::before') : null;
        if (!c) fallos.push('(b) cabecera oculta de una tabla sin filas: ' + th.textContent.trim());
        else if (t.content !== '"' + th.textContent.trim() + '"' || t.display === 'none') fallos.push(`(b) la cabecera «${th.textContent.trim()}» se oculta y la celda no la repite delante (${t.content})`);
      }
      continue;
    }
    if (conTexto && (s.display === 'none' || s.visibility === 'hidden') && !e.closest(A_PETICION)) fallos.push('(b) oculto con datos: ' + nombre(e).replace(/ «.*»$/, ''));
    if (s.display === 'none') continue;
    // (c) overflow hidden/clip que recorta. Un campo de contraseña no enseña datos (son puntos): lo largo se desplaza dentro, como en cualquier campo.
    if (/hidden|clip/.test(s.overflowX + s.overflowY) && !(e.tagName === 'INPUT' && e.type === 'password') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1))
      fallos.push(`(c) recorta (${e.scrollWidth}x${e.scrollHeight} en ${e.clientWidth}x${e.clientHeight}): ` + nombre(e));
    // (f) el contenido se sale de su caja sin que haya desplazamiento
    if (!scroller(e) && s.display !== 'inline' && s.display !== 'contents' && !/table-(row|column)/.test(s.display) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !/hidden|clip/.test(s.overflowX))
      fallos.push(`(f) se sale de su caja (${e.scrollWidth} > ${e.clientWidth}): ` + nombre(e));
  }
  // (e) texto visible fuera de la ventana (si lo tapa una caja desplazable, vale: se llega con el desplazamiento)
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = w.nextNode());) {
    const e = t.parentElement;
    if (!t.nodeValue.trim() || !e || e.closest('.solo-lector, [hidden], script, style')) continue;
    if (getComputedStyle(e).display === 'none' || getComputedStyle(e).visibility === 'hidden') continue;
    const r = document.createRange(); r.selectNodeContents(t);
    for (const q of r.getClientRects()) {
      if (!q.width) continue;
      let dentro = false; for (let a = e; a && a !== document.body; a = a.parentElement) if (scroller(a)) { dentro = true; break; }
      if (!dentro && (q.right > iw + 1 || q.left < -1)) { fallos.push(`(e) texto fuera de la ventana: «${t.nodeValue.trim().slice(0, 40)}» (${Math.round(q.left)}–${Math.round(q.right)} de ${iw})`); break; }
    }
  }
  return fallos;
}

// (g) en toda tabla .clasi de la web (ranking y campeonatos): cada título de columna va entero en una sola línea, sin perder letras, y las columnas
// fijas (las tres primeras) tapan por completo lo que pasa por debajo al desplazar y quedan pegadas entre sí.
function cabecerasEnteras() {
  const f = [];
  const tablas = [...document.querySelectorAll('.tabla-caja table.clasi')].filter((t) => t.querySelector('thead') && !t.closest('#revision, [hidden]') && t.id !== 'bloque-ranking' && t.closest('main, #contenido, body') && t.offsetParent && document.body.dataset.pagina !== 'publicar');
  tablas.forEach((tabla, k) => {
    const caja = tabla.closest('.tabla-caja'), donde = `tabla ${k + 1}`;
    const ths = [...tabla.querySelectorAll('thead th')];
    for (const th of ths) {
      const t = th.textContent.trim();
      const r = document.createRange(); r.selectNodeContents(th);
      const lineas = new Set([...r.getClientRects()].filter((q) => q.width).map((q) => Math.round(q.top / 4)));
      // en el ranking, el título de un torneo puede ocupar dos líneas (decisión del árbitro, 29/11), partido entre palabras; los demás, una
      const tope = tabla.classList.contains('rk') && th.classList.contains('tor') ? 2 : 1;
      if (lineas.size > tope) f.push(`(g) ${donde}: el título «${t}» se parte en ${lineas.size} líneas (máximo ${tope})`);
      if (tope === 2) for (const m of t.matchAll(/\S+/g)) {                       // ninguna palabra partida: cada palabra ocupa un solo rectángulo
        const w = document.createRange(), nodo = th.firstChild; w.setStart(nodo, m.index); w.setEnd(nodo, m.index + m[0].length);
        if (new Set([...w.getClientRects()].filter((q) => q.width).map((q) => Math.round(q.top))).size > 1) f.push(`(g) ${donde}: la palabra «${m[0]}» del título «${t}» se parte a mitad`);
      }
      if (/…|\.\.\./.test(t) || getComputedStyle(th).textOverflow === 'ellipsis') f.push(`(g) ${donde}: el título «${t}» lleva puntos suspensivos`);
      if (th.scrollWidth > th.clientWidth) f.push(`(g) ${donde}: el título «${t}» se corta (${th.scrollWidth} > ${th.clientWidth})`);
    }
    const fijas = (tr) => [...tr.children].slice(0, 3);
    const filas = [...tabla.rows];
    const cb = caja.getBoundingClientRect();
    const hdr = fijas(tabla.rows[0]).map((c) => c.getBoundingClientRect());
    if (Math.abs(hdr[0].left - cb.left) > 2) f.push(`(g) ${donde}: la primera columna fija no está pegada al borde (${Math.round(hdr[0].left - cb.left)} px)`);
    for (let i = 0; i < 2; i++) if (hdr[i + 1].left > hdr[i].right + 0.5) f.push(`(g) ${donde}: queda un hueco de ${Math.round(hdr[i + 1].left - hdr[i].right)} px entre columnas fijas`);
    const max = caja.scrollWidth - caja.clientWidth;
    for (const x of [0, Math.round(max * 0.4), max]) {
      caja.scrollLeft = x;
      for (const tr of filas) {
        for (const c of fijas(tr)) {
          c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); caja.scrollLeft = x;
          const q = c.getBoundingClientRect();
          if (!q.width || q.bottom < 0 || q.top > innerHeight) continue;
          for (const [px, py] of [[q.left + 1, q.top + 1], [q.right - 1, q.top + 1], [q.left + 1, q.bottom - 1], [q.right - 1, q.bottom - 1], [q.left + q.width / 2, q.top + q.height / 2]]) {
            if (py < 0 || py >= innerHeight) continue;
            const e = document.elementFromPoint(px, py);
            if (e && e !== c && !c.contains(e) && e.closest('td, th') && caja.contains(e)) { f.push(`(g) ${donde}: bajo «${c.textContent.trim().slice(0, 20)}» (desplazado ${x}) asoma «${e.closest('td, th').textContent.trim().slice(0, 20)}»`); break; }
          }
        }
      }
    }
    caja.scrollLeft = 0;
  });
  return [...new Set(f)];
}

// (E) ranking: el título de un torneo largo ocupa dos líneas (ni una ni tres), uno corto una, y Puesto, Jugador, Licencia, Total y Plaza, una
function titulosTorneo() {
  const f = [], tabla = document.querySelector('table.rk'); if (!tabla) return ['(E) no hay tabla del ranking'];
  const lineas = (th) => { const r = document.createRange(); r.selectNodeContents(th); return new Set([...r.getClientRects()].filter((q) => q.width).map((q) => Math.round(q.top / 4))).size; };
  for (const th of tabla.querySelectorAll('thead th')) {
    const t = th.textContent.trim(), n = lineas(th);
    if (th.classList.contains('tor') ? t === '4º NAVIDAD - CLUB SEGLE XXI' && n !== 2 || t === 'Open' && n !== 1 || n > 2 : n !== 1) f.push(`(E) el título «${t}» ocupa ${n} líneas`);
  }
  return f;
}
// (F) la ficha enseña «También aparece como: …» si hay otras formas del nombre, y no cambia nada si no las hay; con 320 px no se corta (lo comprueba revisar)
function otrasFormas(esperado) {
  const p = document.querySelector('#ficha .otros-nombres'), f = [];
  if (esperado === null) { if (p) f.push(`(F) sale «${p.textContent}» y el jugador no tiene otras formas`); return f; }
  if (!p) return ['(F) falta la línea «También aparece como»'];
  if (p.textContent !== esperado) f.push(`(F) la línea dice «${p.textContent}» y tendría que decir «${esperado}»`);
  if (p.scrollWidth > p.clientWidth + 1) f.push('(F) la línea se corta');
  if (p.querySelector('[style], script')) f.push('(F) la línea lleva style o script');
  return f;
}

// (d') en el ranking se llega desplazando hasta la última columna (CE) y puesto, jugador y licencia siguen fijos y a la vista
function llegaACE() {
  const caja = document.querySelector('.tabla-caja'); const tabla = caja && caja.querySelector('table.rk');
  if (!tabla) return ["(d') no hay tabla del ranking"];
  const f = [];
  const cab = [...tabla.querySelectorAll('thead th')];
  if (cab.slice(0, 3).map((t) => t.textContent.trim()).join('|') !== 'Puesto|Jugador|Licencia') f.push("(d') las tres primeras columnas no son Puesto, Jugador y Licencia");
  caja.scrollLeft = 1e6;
  const b = caja.getBoundingClientRect();
  const ce = cab[cab.length - 1].getBoundingClientRect();
  if (ce.right > b.right + 1 || ce.left < b.left) f.push("(d') la columna CE no se ve al desplazar hasta el final");
  for (const th of cab.slice(0, 3)) { const r = th.getBoundingClientRect(); if (r.left < b.left - 1 || r.right > b.right + 1) f.push(`(d') ${th.textContent.trim()} no queda fija`); }
  caja.scrollLeft = 0;
  return f;
}
// (d'') ranking: Puesto y Licencia ocupan lo mínimo (su contenido más largo + sus márgenes) sin partirse ni cortarse; la letra de la tabla baja un poco en
// el móvil (nunca menos de 12 px) y no cambia en escritorio; la fila de títulos es más alta que antes (35 px) y los títulos siguen en una línea.
function rankingAjustado() {
  const tabla = document.querySelector('table.rk'); if (!tabla) return ["(d'') no hay tabla del ranking"];
  const f = [], movil = innerWidth < 720;
  for (const i of [1, 3]) {
    const celdas = [...tabla.rows].map((tr) => tr.children[i - 1]).filter(Boolean);
    let ancho = 0;
    for (const c of celdas) {
      const r = document.createRange(); r.selectNodeContents(c);
      const q = [...r.getClientRects()].filter((x) => x.width);
      const cy = q.map((x) => (x.top + x.bottom) / 2).sort((m, n) => m - n); // líneas = grupos de centros separados más de 8 px
      if (1 + cy.filter((y, k) => k && y - cy[k - 1] > 8).length > (c.querySelector('.sub') ? 2 : 1)) f.push(`(d'') «${c.textContent.trim()}» de la columna ${i} se parte en varias líneas`);
      if (c.scrollWidth > c.clientWidth) f.push(`(d'') «${c.textContent.trim()}» de la columna ${i} se corta`);
      const cs = getComputedStyle(c);
      for (const x of q) ancho = Math.max(ancho, x.width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight));
    }
    const real = tabla.rows[0].children[i - 1].getBoundingClientRect().width;
    if (real > ancho + 2) f.push(`(d'') la columna ${i} mide ${Math.round(real)} px y su contenido más largo con márgenes ${Math.round(ancho)} px`);
  }
  const td = parseFloat(getComputedStyle(tabla.querySelector('tbody td.gan')).fontSize);
  if (movil && !(td >= 12 && td < 14.7)) f.push(`(d'') letra de la tabla en el móvil: ${td} px (tiene que ser menor que 14,7 y no bajar de 12)`);
  if (!movil && Math.abs(td - 14.72) > 0.05) f.push(`(d'') letra de la tabla en escritorio: ${td} px (no debe cambiar: 14,72)`);
  for (const c of tabla.querySelectorAll('tbody td')) if (parseFloat(getComputedStyle(c).fontSize) < 12) { f.push(`(d'') letra de menos de 12 px en «${c.textContent.trim()}»`); break; }
  const alto = tabla.rows[0].children[0].getBoundingClientRect().height;
  if (alto < 44) f.push(`(d'') la fila de títulos mide ${Math.round(alto)} px (tiene que ser más alta que los 35 de antes: 44 o más)`);
  return f;
}
// (d) en la clasificación se llega hasta la última columna (SP: PUNT. C.; parejas e individual: Dif., sin Desempate)
function llegaAPuntC() {
  const caja = document.querySelector('.tabla-caja'); const tabla = caja && caja.querySelector('table.clasi');
  if (!tabla) return ['(d) no hay tabla de clasificación'];
  const f = [];
  const cab = [...tabla.querySelectorAll('thead th')].map((t) => t.textContent.trim());
  const sp = cab.includes('ENC.J');
  const sinZona = !!window.__sinZona;                // el PDF de Access no trae zona: la columna vacía no se enseña
  const esperadas = sp ? ['ENC.J', 'P. G.', 'P. P.', 'PUNT. C.'] : sinZona ? ['Puesto', 'Nº', 'P.G.', 'P.F.', 'P.C.', 'Dif.'] : ['Puesto', 'Nº', 'Zona', 'P.G.', 'P.F.', 'P.C.', 'Dif.'];
  if (sinZona && cab.includes('Zona')) f.push('(d) la columna Zona no tiene que salir si ninguna pareja la tiene');
  if (!sp && cab.includes('Desempate')) f.push('(d) la columna Desempate no tiene que salir');
  for (const c of esperadas) if (!cab.includes(c)) f.push('(d) falta la columna ' + c);
  const ultima = sp ? 'PUNT. C.' : 'Dif.';
  caja.scrollLeft = 1e6;
  const tc = [...tabla.querySelectorAll('thead th')].find((t) => t.textContent.trim() === ultima);
  if (!tc) return f;
  const a = tc.getBoundingClientRect(), b = caja.getBoundingClientRect();
  if (getComputedStyle(tc).display === 'none' || a.width === 0) f.push(`(d) ${ultima} oculta`);
  else if (a.right > b.right + 1 || a.left < b.left - 1) f.push(`(d) no se llega a ${ultima}: ${Math.round(a.left)}–${Math.round(a.right)} fuera de ${Math.round(b.left)}–${Math.round(b.right)}`);
  caja.scrollLeft = 0;
  return f;
}

(async () => {
  const b = await chromium.launch();
  const fallos = []; let n = 0;
  const xl = fs.mkdtempSync(path.join(os.tmpdir(), 'tumesa-disp-'));
  const excel = path.join(xl, 'largos.xlsx');
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx.py'), path.join(__dirname, 'datos/nombres-largos/actual.json'), excel]);
  const variasPartidas = path.join(xl, 'partidas.xlsx'); // parejas con las partidas 1 y 2 en las hojas de datos
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_partidas.py'), path.join(__dirname, 'datos/parejas-ejemplo-2026-11-14'), '2', variasPartidas]);
  const resumenOrg = path.join(xl, 'organizador.xlsx'); // Hoja de resumen de un organizador (datos inventados)
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_organizador.py'), resumenOrg]);
  // Clasificaciones inventadas con las columnas en otro orden y con otros títulos: el panel pregunta dónde está cada dato (PDF y Excel)
  const filasCol = [['Ana Roig Mas - Pau Vidal Soler', 6, 1, 1500, 2100, 600], ['Marta Puig Fernández-Villaverde - Toni Serra Vila', 5, 2, -2100, 1994, 4094], ['Rosa Mas Gil - Vicent Vila Pons', 4, 3, 12, 1200, 1188],
    ['Lola Soler Ruiz - Joan Ferrer Bosch', 3, 4, -5, 900, 905], ['Nuria Pons - Albert Mora', 2, 5, 0, 800, 800], ['XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100]];
  const pdfColumnas = path.join(xl, 'otras-columnas.pdf');
  const espColumnas = { formato: 'libre', titulo: 'Torneo de Ejemplo con otras columnas', fecha: '12/03/2027', partidas: 7, filas_por_pagina: 30,
    cols: [{ k: 'num', t: 'Núm.', x: 30, al: 'l' }, { k: 'jug', t: 'Jugadores', x: 70, al: 'l' }, { k: 'pos', t: 'Clas.', x: 340, al: 'r' }, { k: 'g', t: 'Cat.', x: 360, al: 'l' }, { k: 'gan', t: 'PG', x: 410, al: 'r' },
      { k: 'per', t: 'PP', x: 445, al: 'r' }, { k: 'pf', t: 'A favor', x: 495, al: 'r', miles: true }, { k: 'pc', t: 'En contra', x: 545, al: 'r', miles: true }, { k: 'dif', t: 'Saldo', x: 585, al: 'r', miles: true }],
    filas: filasCol.map((f, i) => ({ num: [5, 3, 7, 2, 9, 11][i], jug: f[0], pos: i + 1, g: 'A', gan: f[1], per: f[2], pf: f[4], pc: f[5], dif: f[3] })) };
  fs.writeFileSync(pdfColumnas + '.json', JSON.stringify(espColumnas));
  execFileSync('python3', ['-I', path.join(__dirname, 'hacer_pdf.py'), pdfColumnas + '.json', pdfColumnas]);
  const excelColumnas = XLSXW_ESCRIBIR(filasCol);
  // Clasificaciones inventadas para «Comprobar el formato»: miles con coma, fecha mes/día/año, grupos 1/2, « / », «Apellidos, Nombre», «Bye» y una pareja retirada
  const pdfFormato = path.join(xl, 'formato.pdf');
  fs.writeFileSync(pdfFormato, Buffer.from(FD.pdfDe(FD.estilo({ miles: ',', fecha: '03/25/2027', g: 'num', sep: ' / ', apn: true, descanso: 'Bye', marca: { txt: '(R)' }, retirada: 3 }))));
  const excelFormato = Buffer.from(XLSXW.write(FD.hojaAccess({ miles: ',', fecha: '11/28/2026', g: 'num', apn: true, descanso: 'Bye', lic: 'b', marca: { txt: '(R)' }, retirada: 3 }), { type: 'buffer', bookType: 'xlsx' }));

  for (const [w, h] of tamanos) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    const pg = await ctx.newPage();
    const mira = async (donde, extra) => {
      n++;
      const f = [...await pg.evaluate(revisar), ...await pg.evaluate(cabecerasEnteras), ...(await Promise.all([].concat(extra || []).map((e) => (Array.isArray(e) ? pg.evaluate(e[0], e[1]) : pg.evaluate(e))))).flat()];
      for (const x of f) fallos.push(`${w}x${h} · ${donde} · ${x}`);
    };

    // pantalla de contraseña, sin clave en el dispositivo: vacía, con el error y en un campeonato; después se escribe la buena
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('#form-clave');
    await mira('contraseña · portada');
    await pg.fill('#clave', 'una contraseña que no es la buena y además muy larga'); await pg.click('#form-clave button[type=submit]');
    await pg.waitForSelector('#clave-msg.caja'); await mira('contraseña · errónea');
    await pg.goto(`${base}/torneo.html?t=nombres-largos&${D}`); await pg.waitForSelector('#form-clave');
    await mira('contraseña · campeonato');
    await pg.goto(`${base}/index.html`); await pg.waitForSelector('#candado'); await mira('web real · candado o «preparando»');
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('#form-clave');
    await pg.fill('#clave', CONTRASENA_PRUEBA); await pg.click('#form-clave button[type=submit]');
    await pg.waitForSelector('.tarjeta');
    await mira('portada');
    await mira('portada · botón «Olvidar contraseña»', () => (document.querySelector('#olvidar-clave') && document.querySelector('#olvidar-clave').offsetParent ? [] : ['falta el botón «Olvidar contraseña en este dispositivo»']));
    await pg.fill('#buscar', 'pons'); await pg.waitForSelector('.persona .puesto:not(:text("…"))'); await pg.waitForTimeout(200);
    await mira('portada · buscador');
    await pg.fill('#buscar', 'zzzz'); await pg.waitForSelector('text=No encuentro a nadie'); await mira('portada · sin resultados');

    // ranking FVD: la tabla (puesto, jugador y licencia fijos; hasta la columna CE) y la ficha de un jugador con nombre y asociación largos
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-ejemplo`); await pg.waitForSelector('table.rk');
    await mira('ranking', [llegaACE, rankingAjustado]);
    await pg.click('.nombre-rk:text("Fernández-Villaverde")'); await pg.waitForSelector('#ficha:not([hidden])');
    await mira('ranking · ficha', [[otrasFormas, null]]);                          // un ranking publicado antes, sin el campo, se ve igual
    // contrato 1.5: otras formas del nombre en la ficha, y un torneo de nombre largo en dos líneas
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-otros-nombres`); await pg.waitForSelector('table.rk');
    await mira('ranking con títulos de torneo largos', [llegaACE, rankingAjustado, titulosTorneo]);
    await pg.click('table.rk .nombre-rk:text-is("Ana Roig")'); await pg.waitForSelector('#ficha:not([hidden])');
    await mira('ranking · ficha con otras formas', [[otrasFormas, 'También aparece como: Anabel Roig Soler (2º TORNEO DE PRUEBA, 1º EJEMPLO DE VERANO), Ana R. (CAMPEONATO DE INVIERNO CON UN NOMBRE MUY LARGO PARA PANTALLAS ESTRECHAS)']]);
    if (capt) { fs.mkdirSync(capt, { recursive: true }); await pg.locator('#ficha').screenshot({ path: `${capt}/ranking_ficha_otras_formas_${w}.png` }); }
    await pg.click('table.rk .nombre-rk:text-is("María de los Ángeles Fernández-Villaverde")'); await pg.waitForSelector('#ficha:not([hidden])');
    await mira('ranking · ficha de otra jugadora con otra forma', [[otrasFormas, 'También aparece como: María Ángeles Fernández-Villaverde Castelló (4º NAVIDAD - CLUB SEGLE XXI)']]);
    await pg.click('table.rk .nombre-rk:text-is("Joan Ferrer")'); await pg.waitForSelector('#ficha:not([hidden])');
    await mira('ranking · ficha sin otras formas', [[otrasFormas, null]]);
    if (capt) { await pg.evaluate(() => { document.querySelector('#ficha').hidden = true; scrollTo(0, 0); }); await pg.screenshot({ path: `${capt}/ranking_titulos_dos_lineas_${w}.png` }); }
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-ejemplo`); await pg.waitForSelector('table.rk');
    await mira('ranking · torneo de nombre larguísimo', [titulosTorneo]);
    // las tres plazas (SP, Open y ranking), el ranking provisional y el de las plazas vacías, con la ficha de quien tiene SP u Open
    await pg.click('table.rk .nombre-rk:text-is("Ana Roig")'); await pg.waitForSelector('#ficha:not([hidden])'); await mira('ranking · ficha con plaza SP');
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-provisional`); await pg.waitForSelector('#plazas-provisionales'); await mira('ranking provisional · frase y plazas', llegaACE);
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-vacias`); await pg.waitForSelector('#plazas-vacias'); await mira('ranking con plazas vacías', llegaACE);
    // plaza suelta por repartir (con su frase), ½ plaza y plazas SP y Open vacías: nada cortado desde 320 px
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-repartir`); await pg.waitForSelector('.plaza-por-repartir'); await mira('ranking con plaza por repartir', llegaACE);
    await pg.click('table.rk .nombre-rk:text-is("Marta Puig")'); await pg.waitForSelector('#ficha:not([hidden])'); await mira('ranking · ficha con plaza por repartir');
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-medias`); await pg.waitForSelector('.plaza-sp'); await mira('ranking con ½ plaza', llegaACE);
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-vacias-sp-open`); await pg.waitForSelector('#plazas-vacias-sp'); await mira('ranking con plazas SP y Open vacías', llegaACE);
    await pg.goto(`${base}/ranking.html?${D}&r=ranking-abandono`); await pg.waitForSelector('td.abandono'); await mira('ranking con un abandono (caso 9 por jugador)', [llegaACE, rankingAjustado]);
    await pg.click('table.rk .nombre-rk:text-is("Marta Puig")'); await pg.waitForSelector('#ficha:not([hidden])'); await mira('ranking · ficha de quien abandonó');

    // páginas sueltas del árbitro: federación, casos del libro, retos y plataforma de juego
    // (retos, casos y federación son cáscaras: su contenido va cifrado y aquí se ve el inventado de datos/_prueba; con los datos reales y sin su clave, la pantalla de contraseña)
    for (const f of ['federacion-jaume-i', 'ejemplos-libro', 'retos']) {
      await pg.goto(`${base}/${f}.html?${D}`); await pg.waitForSelector('#extra > *:not(.vacio), #selector-anexos button');
      await mira(f);
      await pg.goto(`${base}/${f}.html`); await pg.waitForSelector('#candado #clave'); await mira(f + ' · contraseña');
    }
    await pg.goto(`${base}/jugar.html`); await pg.waitForTimeout(400); await mira('jugar');
    await pg.goto(`${base}/retos.html?${D}`); await pg.waitForSelector('#selector-anexos button'); await pg.click('#btn-siguiente'); await pg.click('#btn-siguiente'); await pg.waitForSelector('.carro-continuo .ficha'); await mira('retos · paso 3');
    await pg.goto(`${base}/jugar.html`); await pg.fill('#player-alias', 'Prueba'); await pg.click('#btn-start-game'); await pg.waitForTimeout(800); await mira('jugar · mesa');

    for (const [t, q] of [['sp-grande', D + '&'], ['nombres-largos', D + '&'], ['sp-ejemplo', D + '&'], ['parejas-ejemplo-2026-11-14', D + '&'], ['individual-ejemplo-2026-11-14', D + '&'], ['parejas-largos', D + '&'], ['parejas-sin-fecha', D + '&']]) {
      for (const ver of PESTANAS) {
        await pg.goto(`${base}/torneo.html?${q}t=${t}${ver ? '&ver=' + ver : ''}`);
        await pg.waitForSelector(!ver ? '.podio' : ver === 'normativa' ? '.normativa button, .vacio' : ver === 'folleto' ? '.calendario, .vacio, .aviso' : ver === 'parejas' ? '.lista-parejas' : ver === 'mesas' ? '.mesa' : 'table.clasi');
        await mira(`${t} · ${ver || 'resumen'}`, ver === 'clasificacion' ? llegaAPuntC : null);
        if (!ver) { await pg.fill('#quien', 'a'); await mira(`${t} · resumen · una letra`); await pg.fill('#quien', '1'); await pg.waitForSelector('.ficha'); await mira(`${t} · resumen · ficha`); }
        if (capt && t === 'sp-grande' && ver === 'clasificacion' && (w === 360 || w === 390)) {
          fs.mkdirSync(capt, { recursive: true });
          await pg.evaluate(() => document.querySelector('.tabla-marco').scrollIntoView());
          await pg.screenshot({ path: `${capt}/clasificacion_24_${w}_inicio.png` });
          await pg.evaluate(() => { document.querySelector('.tabla-caja').scrollLeft = 1e6; });
          await pg.waitForTimeout(150);
          await pg.screenshot({ path: `${capt}/clasificacion_24_${w}_final.png` });
        }
      }
    }

    // campeonato publicado desde la Hoja de resumen de un organizador: solo Clasificación, con sus dos grupos
    await pg.goto(`${base}/torneo.html?${D}&t=1-campeonato-de-ejemplo-de-parejas-2027-02-06&ver=clasificacion`); await pg.waitForSelector('table.clasi');
    await mira('organizador · clasificación grupo A', llegaAPuntC);
    await pg.click('.grupos button:has-text("Grupo B")'); await pg.waitForFunction(() => document.querySelectorAll('table.clasi tbody tr').length === 2);
    await mira('organizador · clasificación grupo B');
    // y lo demás que se saca de la clasificación final: Resumen (podio y ficha), Parejas y Calendario
    const OD = `${base}/torneo.html?${D}&t=1-campeonato-de-ejemplo-de-parejas-2027-02-06`;
    await pg.goto(OD + '&ver=resumen'); await pg.waitForSelector('.podio-tarjeta'); await mira('organizador · resumen con el podio');
    await pg.fill('#quien', 'Vicent'); await pg.waitForSelector('#quien-res .ficha'); await mira('organizador · ficha con el puesto final y sin historial');
    await pg.goto(OD + '&ver=parejas'); await pg.waitForSelector('table.lista-parejas'); await mira('organizador · parejas');
    await pg.goto(OD + '&ver=folleto'); await pg.waitForSelector('.dia-unico'); await mira('organizador · calendario con la fecha del torneo');

    // campeonato publicado desde el PDF de Access: sin zona (la columna no se enseña), con nombres cortados por Access y el grupo B con 3 partidas
    await pg.goto(`${base}/torneo.html?${D}&t=torneo-de-ejemplo-villa-inventada-2027-03-12&ver=clasificacion`); await pg.waitForSelector('table.clasi');
    assert.deepStrictEqual(await pg.locator('table.clasi thead th').allInnerTexts(), ['Puesto', 'Nº', 'Pareja', 'P.G.', 'P.F.', 'P.C.', 'Dif.']);
    await pg.evaluate(() => { window.__sinZona = true; });
    await mira('pdf · clasificación grupo A', llegaAPuntC);
    await pg.click('.grupos button:has-text("Grupo B")'); await pg.waitForFunction(() => document.querySelectorAll('table.clasi tbody tr').length === 3);
    await mira('pdf · clasificación grupo B');
    await pg.evaluate(() => { window.__sinZona = false; });

    // mesa de control: listas de la web y de borradores (con nombres largos), cada panel de acción, el Excel con destino, un fallo a mitad y un borrador
    const api = await instalar(ctx);
    await recordarWeb(ctx);
    api.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-01-01T00:00:00Z', torneos: [] }));
    sembrar(api, 'web', 'sp-ejemplo', { normativa: true }); sembrar(api, 'web', 'nombres-largos');
    sembrar(api, 'borr', 'parejas-ejemplo-2026-11-14'); sembrar(api, 'borr', 'individual-ejemplo-2026-11-14');
    const XLSXW = require('../assets/xlsx.mini.min.js');
    const NL = 'Ranking_FVD_2026-27_con_un_nombre_muy_largo_que_no_cabe_en_una_pantalla_de_telefono_copia_final.xlsx';
    api.poner('prog', 'entregables/DESCARGAS.md', ['# Descargas', '', '## Programas de campeonato', '', '| Archivo | Qué es | Fecha |', '|---|---|---|',
      `| \`del_arbitro/programas-de-campeonato/${NL}\` | Una descripción bastante larga para comprobar que en una pantalla de 320 píxeles no se corta ni se esconde nada, ni siquiera con palabras larguísimas como ${'x'.repeat(60)}. | 2026-11-22 |`, '',
      '## Ranking FVD', '', '| Archivo | Qué es | Fecha |', '|---|---|---|', '| `ranking/leer_torneo.html` | Página que se abre con doble clic. | 2026-11-22 |', '',
      '## Mantenimiento', '', '| Archivo | Qué es | Fecha |', '|---|---|---|', '| `web/hacer_capturas_mesa.cjs` | Programa que hace las capturas de la mesa de control para el manual. Solo lo usa quien mantiene la web. | 2026-11-22 |', ''].join('\n'));
    api.poner('prog', `entregables/del_arbitro/programas-de-campeonato/${NL}`, Buffer.from('x')); api.poner('prog', 'entregables/ranking/leer_torneo.html', '<html></html>'); api.poner('prog', 'entregables/web/hacer_capturas_mesa.cjs', 'x');
    await pg.goto(`${base}/publicar.html`);
    await pg.waitForSelector('#lista-web', { state: 'attached' });
    await mira('mesa · sin token');
    await pg.fill('#token', TOKEN); await pg.click('text=Guardar y comprobar'); await pg.waitForSelector('text=Hay un token guardado');
    await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForSelector('#lista-borr[data-listo]', { state: 'attached' });
    {
      // la ventana de espera, con una carga lenta: se ve entera en todos los tamaños y el resto de la página no responde
      await ctx.route('https://api.github.com/repos/JUGUEMOSDOMINO/campeonatos-borradores/contents/datos/indice.json*', async (r) => { await new Promise((x) => setTimeout(x, 2500)); await r.fallback(); });
      await pg.click('#actualizar');
      await pg.waitForFunction(() => { const v = document.querySelector('.espera'); return v && !v.hidden; });
      const dato = await pg.evaluate(() => { const iw = document.documentElement.clientWidth, ih = document.documentElement.clientHeight, c = document.querySelector('.espera-caja').getBoundingClientRect(), f = document.querySelector('.ficha-espera').getBoundingClientRect(), t = document.querySelector('#espera-frase');
        return { dentro: c.left >= 0 && c.right <= iw && c.top >= 0 && c.bottom <= ih && f.left >= c.left - 1 && f.right <= c.right + 1, texto: t.scrollWidth <= t.clientWidth + 1 && t.getBoundingClientRect().right <= iw, bloqueado: document.querySelector('main').hasAttribute('inert') }; });
      if (!dato.dentro || !dato.texto || !dato.bloqueado) throw new Error('mesa · ventana de espera no se ve entera o no bloquea: ' + JSON.stringify(dato));
      await mira('mesa · ventana de espera');
      await pg.waitForFunction(() => !document.body.dataset.espera);
    }
    await mira('mesa · listas plegadas');
    // Los apartados desplegables, plegados (aquí arrancan abiertos para medir lo de dentro).
    await pg.evaluate(() => document.querySelectorAll('details.plegable').forEach((d) => { d.open = false; }));
    await mira('mesa · apartados plegados');
    await pg.evaluate(() => document.querySelectorAll('details.plegable').forEach((d) => { d.open = true; }));
    {
      const t = await pg.$$eval('#plegable-web > summary, #plegable-borr > summary', (l) => l.map((x) => ({ t: x.querySelector('.cat-nombre').textContent + ' | ' + x.querySelector('.cat-n').textContent, ok: x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().height >= 40 && x.getBoundingClientRect().right <= document.documentElement.clientWidth })));
      if (t.length !== 2 || t.some((x) => !/^(En la web \| \d+ campeonatos?|Borradores \| \d+ borradores?)$/.test(x.t) || !x.ok)) throw new Error('mesa · listas plegadas: los títulos no se leen enteros o son pequeños para el dedo: ' + JSON.stringify(t));
    }
    await pg.evaluate(() => document.querySelectorAll('#plegable-web, #plegable-borr').forEach((d) => { d.open = true; }));
    await mira('mesa · listas');
    await pg.waitForSelector('#archivos-lista li.archivo', { state: 'attached' });
    if ((await pg.$$eval('#archivos-lista details.categoria', (l) => l.filter((d) => d.open).length)) !== 0) throw new Error('mesa · archivos: tras «Ver los archivos» alguna categoría sale abierta');
    await mira('mesa · archivos plegadas');
    // El separador del recuento queda a la misma x en todas las filas (categorías de Archivos y plegables del paso 3), plegadas y abiertas, en pantallas de 768 px o más; en móvil, nada cortado (lo vigila mira).
    for (const abierta of [false, true]) {
      await pg.evaluate((o) => document.querySelectorAll('#plegable-web, #plegable-borr, #archivos-lista details.categoria').forEach((d) => { d.open = o; }), abierta);
      const xs = await pg.$$eval('#plegable-web > summary .cat-n, #plegable-borr > summary .cat-n, #archivos-lista summary .cat-n', (l) => l.map((x) => Math.round(x.getBoundingClientRect().left * 10) / 10));
      if (w >= 768 && (xs.length < 5 || new Set(xs).size !== 1)) throw new Error(`mesa: el separador del recuento no está alineado (${abierta ? 'abiertas' : 'plegadas'}): ${xs.join(', ')}`);
      await mira('mesa · recuentos ' + (abierta ? 'con todo abierto' : 'con todo plegado'));
    }
    await pg.evaluate(() => document.querySelectorAll('#plegable-web, #plegable-borr').forEach((d) => { d.open = true; }));
    await pg.evaluate(() => document.querySelectorAll('#archivos-lista details.categoria').forEach((d) => { d.open = d.dataset.categoria !== 'Mantenimiento'; }));
    await mira('mesa · archivos');
    {
      const f = await pg.$$eval('#archivos-lista li.archivo .archivo-fecha', (l) => l.map((x) => ({ t: x.textContent, ok: x.getBoundingClientRect().width > 0 && x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().right <= document.documentElement.clientWidth })));
      if (!f.length || f.some((x) => !/^Actualizado: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/.test(x.t) || !x.ok)) throw new Error('mesa · archivos: la fecha no se lee entera: ' + JSON.stringify(f));
    }
    await pg.click('#archivos-lista summary:has-text("Mantenimiento")'); await mira('mesa · archivos con Mantenimiento abierta');
    await pg.click('#archivos-lista summary:has-text("Ranking FVD")'); await mira('mesa · archivos con una categoría cerrada');
    await pg.setInputFiles('#archivo', { name: NL, mimeType: 'application/octet-stream', buffer: Buffer.from('y') });     // un archivo de ningún tipo conocido, con un nombre larguísimo
    await pg.waitForSelector('#subir-cat');
    await mira('mesa · subir archivo: no reconocido, sin sugerencia');
    await pg.fill('#subir-desc', 'Una frase que explica qué es el archivo que se va a subir a programas-domino'); await pg.selectOption('#subir-cat', 'Programas de campeonato');
    await pg.waitForSelector('#subir-pisar', { state: 'visible' }); await pg.check('#subir-pisar');
    await mira('mesa · subir archivo: categoría, descripción y sustituir');
    await pg.click('#clave-estado button:text-is("Cambiar la contraseña")'); await pg.waitForSelector('#nueva-clave');
    await mira('mesa · cambiar la contraseña');
    await pg.fill('#nueva-clave', 'corta'); await mira('mesa · contraseña demasiado corta');
    await pg.click('#panel-clave button:text-is("Cancelar")');
    await pg.locator('#lista-web li.torneo[data-id="nombres-largos"] .acciones button:text-is("Subir normativa (PDF)")').click();
    await pg.waitForSelector('#lista-web li.torneo[data-id="nombres-largos"] .panel input[type=file]'); await mira('mesa · subir normativa');
    await pg.locator('#lista-web li.torneo[data-id="sp-ejemplo"] .acciones button:text-is("Quitar normativa")').click();
    await pg.waitForSelector('#lista-web li.torneo[data-id="sp-ejemplo"] .aviso-accion'); await mira('mesa · quitar normativa');
    const abre = async (lista, id, accion, espera) => { await pg.locator(`#lista-${lista} li.torneo[data-id="${id}"] .acciones button:text-is("${accion}")`).click(); await pg.waitForSelector(`#lista-${lista} li.torneo[data-id="${id}"] ${espera}`); };
    await abre('web', 'nombres-largos', 'Editar', '#ed-nombre'); await mira('mesa · editar');
    await pg.fill('#ed-nombre', 'ab'); await pg.click('#lista-web .panel button:text-is("Guardar cambios")'); await mira('mesa · editar con error');
    await abre('web', 'nombres-largos', 'Ocultar', '.aviso-accion'); await mira('mesa · confirmar ocultar');
    await abre('web', 'nombres-largos', 'Eliminar', '.panel input'); await mira('mesa · eliminar (escribir el id)');
    await abre('borr', 'individual-ejemplo-2026-11-14', 'Publicar', '.aviso-accion'); await mira('mesa · confirmar publicar borrador');
    api.fallar = (m, clave, ruta) => (m === 'PUT' && clave === 'web' && ruta === 'datos/indice.json' ? 500 : null);
    await pg.click('#lista-borr .panel button:text-is("Sí, publicar en la web")');
    await pg.waitForSelector('#reintento-mesa button'); await mira('mesa · registro con fallo y Reintentar');
    api.fallar = null;
    await pg.setInputFiles('#archivo', excel);
    await pg.waitForSelector('#paso-revision:not([hidden]) .resumen');
    await pg.click('#revision summary');
    await mira('publicar · revisión con destino');
    await pg.click('input[name=destino][value=web]'); await pg.waitForFunction(() => document.querySelector('#publicar').textContent === 'Publicar en la web');
    await mira('publicar · destino web');
    await pg.setInputFiles('#archivo', variasPartidas); await pg.waitForSelector('#partidas input[data-k="2"]');
    await pg.check('#partidas input[data-k="1"]'); await pg.waitForSelector('.vals li.confirma, .vals li.avisa');
    await mira('publicar · varias partidas: casillas, avisos y botón');
    await pg.setInputFiles('#archivo', resumenOrg); await pg.waitForSelector('#copiar-bloque');
    await mira('publicar · Hoja de resumen: clasificación y botón del bloque');
    // con el Excel del ranking en entregables/: dudas de doble licencia y la frase de confirmar
    api.poner('prog', 'entregables/ranking/Ranking_FVD_2026-27.xlsx', Buffer.from(XLSXW.write({ SheetNames: ['Jugadores', 'Licencias'], Sheets: {
      Jugadores: XLSXW.utils.aoa_to_sheet([[], ['Código', 'Nombre', '1er apellido', '2º apellido', 'Licencia vigente'], ['J1', 'Joan', 'Ferrer', 'Pla con un segundo apellido bastante largo', '7001'], ['J2', 'Joan', 'Ferrer', 'Roca', '7002'], ['J3', 'Vicent', 'Vila', 'Pons', '925']]),
      Licencias: XLSXW.utils.aoa_to_sheet([[], ['Licencia', 'Código de jugador', 'Asociación', 'Año desde', 'Año hasta'], [7001, 'J1', 'Asociación de ejemplo', 2026, null], [7002, 'J2', 'Asociación de ejemplo', 2026, null], [925, 'J3', 'Asociación de ejemplo', 2020, null]]) } }, { type: 'buffer', bookType: 'xlsx' })));
    await pg.setInputFiles('#archivo', resumenOrg); await pg.waitForSelector('.pend');
    await mira('publicar · Hoja de resumen: dudas de licencia con el Excel del ranking');
    await pg.selectOption('.pend select >> nth=0', { index: 1 });
    await mira('publicar · Hoja de resumen: una duda resuelta');
    await pg.click('button:has-text("No federado") >> nth=0'); await pg.waitForSelector('#copiar-bloque');
    await pg.click('#revision summary'); await pg.waitForSelector('#bloque-ranking');
    await mira('publicar · Hoja de resumen: bloque del ranking abierto');
    // columnas en otro orden: el panel pregunta dónde está cada dato (PDF y Excel), con y sin errores, y sigue el camino de siempre al aceptar
    {
      let lecturas = 0;
      await ctx.route('https://api.github.com/repos/JUGUEMOSDOMINO/campeonatos-domino/contents/datos/indice.json*', async (r) => { lecturas++; await r.fallback(); });
      await pg.setInputFiles('#archivo', pdfColumnas); await pg.waitForSelector('#columnas-muestra');
      await mira('publicar · ¿Dónde está cada dato? (PDF)', titulosEnUnaLinea);
      if (await pg.$('#paso-revision:not([hidden])')) throw new Error('publicar · ¿Dónde está cada dato?: la revisión salió antes de aceptar las columnas');
      await pg.selectOption('#col-pf', { label: '8. En contra' }); await pg.waitForSelector('#columnas-fallos li.bloquea');
      if (!(await pg.isDisabled('#columnas-seguir'))) throw new Error('publicar · ¿Dónde está cada dato?: deja seguir con las cuentas mal');
      await mira('publicar · ¿Dónde está cada dato? (PDF) con cuentas que no cuadran', titulosEnUnaLinea);
      await pg.selectOption('#col-pf', { label: '7. A favor' }); await pg.waitForSelector('#columnas-fallos li.ok');
      await pg.click('#columnas-seguir'); await pg.waitForSelector('#formato-seguir:not([disabled])');
      if (await pg.$('#paso-revision:not([hidden])')) throw new Error('publicar · Comprobar el formato: la revisión salió antes de aceptar el formato');
      await mira('publicar · Comprobar el formato (PDF, tras ¿Dónde está cada dato?)', titulosEnUnaLinea);
      lecturas = 0;
      await pg.evaluate(() => { const b = document.querySelector('#formato-seguir'); b.click(); b.click(); });     // dos pulsaciones seguidas: una sola lectura
      await pg.waitForSelector('#paso-revision:not([hidden]) .resumen'); await pg.waitForSelector('#copiar-bloque, .pend, #fuente-ranking');
      if (lecturas !== 1) throw new Error(`publicar · ¿Dónde está cada dato?: ${lecturas} lecturas de indice.json tras dos pulsaciones (tiene que ser 1)`);
      await mira('publicar · ¿Dónde está cada dato? (PDF): revisión de siempre');
      await pg.setInputFiles('#archivo', { name: 'otras-columnas.xlsx', mimeType: 'application/octet-stream', buffer: excelColumnas }); await pg.waitForSelector('#columnas-fallos li.bloquea');
      await mira('publicar · ¿Dónde está cada dato? (Excel): falta elegir el puesto', titulosEnUnaLinea);
      await pg.selectOption('#col-puesto', '-1'); await pg.waitForSelector('#columnas-muestra');
      await mira('publicar · ¿Dónde está cada dato? (Excel)', titulosEnUnaLinea);
      await pg.click('#columnas-cancelar'); await pg.waitForSelector('text=Cancelado');
      await mira('publicar · ¿Dónde está cada dato? cancelado');
    }
    // Comprobar el formato: PDF y Excel de Access con otro formato (miles con coma, mes/día/año, 1/2, « / », «Apellidos, Nombre», «Bye», una retirada), con y sin «Otro» escrito
    {
      await pg.setInputFiles('#archivo', pdfFormato); await pg.waitForSelector('#formato-seguir');
      await mira('publicar · Comprobar el formato (PDF): lo detectado', titulosEnUnaLinea);
      if (!(await pg.isDisabled('#formato-seguir'))) throw new Error('publicar · Comprobar el formato: deja seguir con una pareja marcada sin contestar');
      await pg.selectOption('#f-ret-3', '9'); await pg.fill('#f-ret-3-desde', '5');
      await pg.check('#f-descanso-otro'); await pg.fill('#f-descanso-txt', 'Libre'); await pg.waitForSelector('#f-descanso-aviso.mal');
      await mira('publicar · Comprobar el formato (PDF): «Otro» escrito y «No encuentro»', titulosEnUnaLinea);
      await pg.fill('#f-descanso-txt', 'Bye'); await pg.waitForSelector('#formato-fallos li.ok');
      await mira('publicar · Comprobar el formato (PDF): «Otro» escrito y «He encontrado»', titulosEnUnaLinea);
      await pg.check('#f-final-no');
      await pg.click('#formato-seguir'); await pg.waitForSelector('#paso-revision:not([hidden]) .resumen'); await pg.waitForSelector('#no-final');
      await mira('publicar · revisión de un PDF intermedio y con una retirada (columna Pareja entera)');
      await pg.setInputFiles('#archivo', { name: 'formato.xlsx', mimeType: 'application/octet-stream', buffer: excelFormato }); await pg.waitForSelector('#formato-seguir');
      await pg.selectOption('#f-ret-3', 'E'); await pg.fill('#f-ret-3-nombre', 'Berta Mir'); await pg.selectOption('#f-ret-3-quien', '2'); await pg.fill('#f-ret-3-partidas', '3');
      await pg.waitForSelector('#formato-fallos li.ok');
      await mira('publicar · Comprobar el formato (Excel): licencias, retirada con sustituto', titulosEnUnaLinea);
      await pg.click('#formato-seguir'); await pg.waitForSelector('#paso-revision:not([hidden]) .resumen');
      await mira('publicar · revisión de un Excel de Access con otro formato');
    }
    // borrador visto por torneo.html: con token, sin token y con token de otro
    await pg.goto(`${base}/torneo.html?t=parejas-ejemplo-2026-11-14&borrador=1&ver=clasificacion`); await pg.waitForSelector('table.clasi');
    await mira('borrador · clasificación');
    await pg.goto(`${base}/torneo.html?t=parejas-ejemplo-2026-11-14&borrador=1&ver=mesas`); await pg.waitForSelector('.mesa');
    await mira('borrador · mesas');
    await pg.evaluate(() => localStorage.removeItem('tumesa.token'));
    await pg.goto(`${base}/torneo.html?t=parejas-ejemplo-2026-11-14&borrador=1`); await pg.waitForSelector('#contenido .aviso');
    await mira('borrador · privado');
    await ctx.close();

    // envios.html (panel de envíos del árbitro): cada pantalla nueva con nombres larguísimos y una palabra sin espacios; nada se corta, la página no se desplaza y los botones ocupan todo el ancho
    {
      const Z = require('./panel_comun.cjs');
      const LARGA = 'Pseudonimoinventadoextraordinariamentelargoparaprobar';
      const parejasL = () => [Z.part(1, 'María de los Ángeles Inventadísima', 'Berta Imaginaria de la Torre', 'Fernández-de-la-Vega-Inventada'), Z.part(2, 'Carla', 'Dora', LARGA), ...Z.actualJornada(3).participantes.slice(2)];
      const largos = (o) => ({ ...o, participantes: parejasL() });
      const q = await Z.abrir(b, { w: Z.W.crear(), actual: largos(Z.actualJornada(3)), pers: Z.personasJornada(), ancho: w, alto: h, jornadas: { 1: largos(Z.docJornada(1)), 2: largos(Z.docJornada(2)), 3: largos(Z.docJornada(3)) } });
      const qp = q.pg, X = 'J|2-1|640-590', Y = 'J|2-0|600-410', NO = 'NO-JUGADA';
      const P = (pareja, puesto) => Z.personas[2 * pareja - 2 + puesto - 1];
      // los botones de las acciones ocupan todo el ancho de su caja en móvil, y ningún texto de botón se corta
      const botonesAnchos = () => {
        const f = [], iw = document.documentElement.clientWidth;
        for (const bt of document.querySelectorAll('.paso .acciones .boton, .confirmar .acciones .boton, .mio-form .acciones button')) {
          const r = bt.getBoundingClientRect(); if (!r.width || bt.closest('[hidden]')) continue;
          const caja = bt.parentElement.getBoundingClientRect();
          if (iw <= 600 && r.width < caja.width - 2) f.push(`botón que no ocupa el ancho (${Math.round(r.width)} de ${Math.round(caja.width)}): «${bt.textContent.trim().slice(0, 40)}»`);
          if (bt.scrollWidth > bt.clientWidth + 1 || r.height < 40) f.push(`botón cortado o pequeño: «${bt.textContent.trim().slice(0, 40)}»`);
        }
        return f;
      };
      const miraQ = async (donde, extra) => {
        n++;
        const f = [...await qp.evaluate(revisar), ...await qp.evaluate(botonesAnchos), ...(await Promise.all([].concat(extra || []).map((e) => qp.evaluate(e)))).flat()];
        for (const x of f) fallos.push(`${w}x${h} · envíos · ${donde} · ${x}`);
      };
      await Z.elegir(qp); await qp.waitForSelector('#paso-licencias:not([hidden])');
      await miraQ('campeonato elegido');
      await qp.click('#licencias-registrar'); await qp.waitForFunction(() => /Registradas \d+ licencias/.test(document.querySelector('#licencias-estado').textContent));
      await miraQ('licencias registradas');
      if (!(await qp.textContent('#licencias-tabla')).includes(LARGA)) throw new Error('envíos · falta el nombre largo en la pantalla');
      await qp.waitForSelector('#paso-jornada:not([hidden])'); await qp.waitForSelector('#jornada-estado:has-text("todavía no están abiertos")');
      await miraQ('jornada sin abrir');
      await qp.click('#jornada-abrir'); await qp.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
      await Z.enviar(q.w, { mesaN: '1', persona: P(1, 1), res: X }); await Z.enviar(q.w, { mesaN: '1', persona: P(2, 1), res: Y });
      await Z.enviar(q.w, { mesaN: '2', persona: P(3, 1), res: NO }); await Z.enviar(q.w, { mesaN: '2', persona: P(4, 1), res: NO });
      await qp.click('#jornada-leer'); await qp.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|1"]') || {}).innerText || ''));
      await miraQ('mesas leídas: una incoherente, una que coincide y una ya jugada');
      await qp.click('#mesas-cerrar'); await miraQ('mesas plegadas');
      await qp.click('#mesas-abrir'); await miraQ('mesas abiertas');
      await qp.locator('.mesa-card[data-mesa="A|1"] button:has-text("Escribir el mío")').click(); await qp.waitForSelector('#mio-partidas');
      await miraQ('«Escribir el mío»');
      await qp.selectOption('#mio-partidas', '2-0'); await qp.fill('#mio-izq', '600'); await qp.fill('#mio-dcha', '900'); await qp.click('#mio-guardar');
      await miraQ('«Escribir el mío» con tantos que no valen');
      await qp.fill('#mio-dcha', '410'); await qp.click('#mio-guardar'); await qp.waitForSelector('#confirmar:not([hidden])'); await miraQ('confirmar lo escrito a mano');
      await qp.click('#confirmar-si'); await qp.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
      await Z.enviar(q.w, { mesaN: '2', persona: P(3, 1), res: X });   // un jugador cambia su envío justo antes de que se acepte
      await qp.locator('.mesa-card[data-mesa="A|2"] button:has-text("Aceptar")').first().click();
      await qp.waitForSelector('.mesa-card[data-mesa="A|2"] .aviso-cambio'); await qp.waitForSelector('#jornada-mensaje.malo:has-text("no es lo que viste")');
      await miraQ('aviso en rojo: lo aceptado no es lo que se vio');
      await qp.locator('.mesa-card[data-mesa="A|2"] button:has-text("Escribir el mío")').click(); await qp.selectOption('#mio-partidas', 'NO-JUGADA'); await qp.click('#mio-guardar');
      await qp.waitForSelector('#confirmar:not([hidden])'); await qp.click('#confirmar-si');
      await qp.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|2"]').innerText));
      await qp.waitForSelector('#excel-bloque');
      await miraQ('bloque para el Excel y mesa que va como NO DISPUTADO');
      await qp.selectOption('#jornada-num', '2'); await qp.waitForSelector('#jornada-estado:has-text("jornada 2")');
      await miraQ('jornada anterior (solo lectura)');
      await qp.selectOption('#jornada-num', '3'); await qp.waitForSelector('#jornada-estado:has-text("jornada 3")');
      await qp.click('#jornada-cerrar'); await qp.waitForSelector('#confirmar:not([hidden])'); await miraQ('confirmar cerrar la jornada');
      await qp.click('#confirmar-no');
      await miraQ('cerrar el campeonato · plegado'); await qp.click('#plegar-cierre > summary');
      await qp.click('#cierre-abrir'); await qp.waitForSelector('#confirmar:not([hidden])'); await miraQ('cerrar el campeonato · primera confirmación');
      await qp.click('#confirmar-si'); await qp.waitForSelector('#confirmar-escribir:not([hidden])'); await miraQ('cerrar el campeonato · escribir la palabra');
      await qp.click('#confirmar-no');
      await qp.emulateMedia({ media: 'print' });
      {
        const visibles = await qp.evaluate(() => [...document.querySelectorAll('#paso-jornada, #paso-excel, #paso-cierre, #mesas-lista, .mesa-card, #confirmar')].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0).map((e) => e.id || e.className));
        if (visibles.length) throw new Error(`${w}x${h} · envíos · al imprimir se ven partes del panel: ${visibles.join(', ')}`);
      }
      await qp.emulateMedia({ media: 'screen' });
      await q.cerrar();
    }
  }
  await b.close();
  const unicos = [...new Set(fallos)];
  console.log(`${n} comprobaciones en ${tamanos.length} tamaños`);
  assert(n > 0, 'no se ha comprobado nada');
  if (unicos.length) { console.log(unicos.slice(0, 60).join('\n')); if (unicos.length > 60) console.log(`… y ${unicos.length - 60} más`); console.log(`FALLA: ${unicos.length} fallos`); process.exit(1); }
  console.log('Todo en verde.');
})().catch((e) => { console.error(e); process.exit(1); });
