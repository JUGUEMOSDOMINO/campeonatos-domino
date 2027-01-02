// publicar.html, «Archivos para descargar»: eliminar lo que se subió (assets/archivos.js y assets/mesa.js), en un navegador de verdad con GitHub simulado.
// Todo inventado. Nunca se llama a la red real.
// Uso: python3 -m http.server 8765 &   node pruebas/probar_archivos_eliminar.cjs
const assert = require('assert');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const A = require('../assets/archivos.js');
const base = process.argv[2] || 'http://localhost:8765';
const DIR = 'entregables/del_arbitro/';
const SE_PUEDE = ['torneos/Verano de prueba.pdf', 'ranking-fvd/Ranking_FVD_2025-26.xlsx'];
const NO_SE_PUEDE = ['ranking-fvd/Ranking_FVD_2026-27.xlsx', 'ranking-fvd/nombres_jugadores.json', 'ranking-fvd/datos_ranking_2026-27.json'];

function md() {
  let t = null;
  for (const r of [...SE_PUEDE, ...NO_SE_PUEDE]) t = A.conLinea(t, 'del_arbitro/' + r, 'Un archivo de prueba.', '2026-11-01', r.startsWith('torneos') ? 'Torneos' : 'Ranking FVD');
  return A.conLinea(t, 'guias/Guia de prueba.pdf', 'Una guía nuestra.', '2026-11-01', 'Manuales y guías');
}

(async () => {
  // Lo que se puede eliminar lo dice una sola función, y quitar una línea no toca las demás
  const M = require('../assets/mesa.js');
  const rutas = [...SE_PUEDE, ...NO_SE_PUEDE].map((r) => 'del_arbitro/' + r);
  for (const r of SE_PUEDE) assert.strictEqual(M.motivoNoEliminar('del_arbitro/' + r, rutas), '', r);
  for (const r of [...NO_SE_PUEDE.map((x) => 'del_arbitro/' + x), 'DESCARGAS.md', 'del_arbitro/DESCARGAS.md', 'del_arbitro/otros/DESCARGAS.md', 'guias/Guia de prueba.pdf', 'ranking/leer.html', 'del_arbitro/mantenimiento/x.txt', 'del_arbitro/torneos/..', 'del_arbitro/torneos/a/b.pdf', 'del_arbitro/torneos/../../x'])
    assert(M.motivoNoEliminar(r, rutas), 'no se debe poder eliminar ' + r);
  const t = md(), sin = A.sinLinea(t, 'del_arbitro/' + SE_PUEDE[0]);
  assert.strictEqual(A.leerDescargas(sin).length, A.leerDescargas(t).length - 1);
  assert(!sin.includes('Verano de prueba'));
  console.log('  ok  qué se puede eliminar y qué no');

  const b = await chromium.launch();
  let hechos = 1; const bien = (x) => { hechos++; console.log('  ok  ' + x); };
  async function escenario(ancho = 1000, opciones = {}) {
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    const api = await instalar(ctx, opciones);
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    api.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-11-01T00:00:00Z', torneos: [] }));
    api.poner('prog', 'entregables/DESCARGAS.md', Buffer.from(md()));
    for (const r of [...SE_PUEDE, ...NO_SE_PUEDE]) api.poner('prog', DIR + r, Buffer.from('contenido de ' + r));
    api.poner('prog', 'entregables/guias/Guia de prueba.pdf', Buffer.from('guía'));
    await ctx.addInitScript((k) => localStorage.setItem('tumesa.token', k), TOKEN);
    const pg = await ctx.newPage(), errores = [];
    pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push(m.text()));
    await pg.goto(base + '/publicar.html');
    await pg.waitForSelector('#archivos-lista li.archivo', { state: 'attached' });
    await quieto(pg);
    await pg.evaluate(() => document.querySelectorAll('#paso-archivos details').forEach((d) => { d.open = true; }));
    return { ctx, pg, api, errores };
  }
  const quieto = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });
  const boton = (x, nombre) => x.pg.locator(`#archivos-lista button[aria-label="Eliminar ${nombre}"]`);
  const descargas = (x) => A.leerDescargas(x.api.repos.prog.get('entregables/DESCARGAS.md').texto.toString('utf8')).map((f) => f.ruta);
  const borrados = (x) => x.api.dels.map((d) => d.ruta);
  const sinCortes = async (pg) => assert.deepStrictEqual(await pg.evaluate(() => [...(document.documentElement.scrollWidth > window.innerWidth ? ['página ancha'] : []),
    ...[...document.querySelectorAll('#paso-archivos *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => `${e.tagName}.${e.className}`)]), [], 'se corta algo');

  for (const ancho of [1000, 320]) {
    const x = await escenario(ancho);
    const con = await x.pg.$$eval('#archivos-lista button.eliminar', (l) => l.map((e) => e.getAttribute('aria-label').replace('Eliminar ', '')).sort());
    assert.deepStrictEqual(con, ['Ranking_FVD_2025-26.xlsx', 'Verano de prueba.pdf'], 'solo lo subido y no lo que usa el panel');
    await boton(x, 'Verano de prueba.pdf').click();
    const aviso = await x.pg.textContent('#archivos-lista .aviso-accion');
    assert(/¿Eliminar «Verano de prueba\.pdf»\?/.test(aviso) && /historial de GitHub, pero no desde el panel/.test(aviso), aviso);
    await sinCortes(x.pg);
    await x.pg.click('#archivos-lista .aviso-accion button:text("No")');
    assert.deepStrictEqual(borrados(x), []);
    await boton(x, 'Verano de prueba.pdf').click();
    await x.pg.click('#archivos-lista .aviso-accion button:text("Sí, eliminar")');
    await x.pg.waitForFunction(() => /Eliminado:/.test(document.querySelector('#archivos-estado').textContent)); await quieto(x.pg);
    assert.deepStrictEqual(borrados(x), [DIR + SE_PUEDE[0]]);
    assert(!descargas(x).includes('del_arbitro/' + SE_PUEDE[0]) && descargas(x).length === 5);
    assert.strictEqual(await boton(x, 'Verano de prueba.pdf').count(), 0);
    assert.deepStrictEqual([x.errores, x.api.violaciones], [[], []]);
    bien(`${ancho} px: confirma con el nombre, borra el archivo y su línea, y solo ofrece lo que se puede`);
    await x.ctx.close();
  }
  {
    // La línea falla: lo dice y «Reintentar» hace solo lo que falta
    const x = await escenario();
    x.api.fallar = (m, clave, ruta) => (m === 'PUT' && ruta === 'entregables/DESCARGAS.md' ? 500 : null);
    await boton(x, 'Verano de prueba.pdf').click(); await x.pg.click('#archivos-lista .aviso-accion button:text("Sí, eliminar")');
    await x.pg.waitForSelector('#archivos-reintento button'); await quieto(x.pg);
    assert(/se ha eliminado, pero su línea sigue en DESCARGAS\.md/.test(await x.pg.textContent('#archivos-estado')));
    assert(!x.api.repos.prog.has(DIR + SE_PUEDE[0]));
    x.api.fallar = null;
    await x.pg.click('#archivos-reintento button');
    await x.pg.waitForFunction(() => /Eliminado:/.test(document.querySelector('#archivos-estado').textContent)); await quieto(x.pg);
    assert.deepStrictEqual(borrados(x), [DIR + SE_PUEDE[0]], 'no se intenta borrar dos veces');
    assert(!descargas(x).includes('del_arbitro/' + SE_PUEDE[0]));
    bien('si falla la línea, lo dice y «Reintentar» termina');
    await x.ctx.close();
  }
  {
    // Otro dispositivo sube el mismo nombre después de abrir la lista: no se borra lo que no se ha visto
    const x = await escenario();
    x.api.poner('prog', DIR + SE_PUEDE[0], Buffer.from('otra versión'));
    await boton(x, 'Verano de prueba.pdf').click(); await x.pg.click('#archivos-lista .aviso-accion button:text("Sí, eliminar")');
    await x.pg.waitForSelector('#archivos-reintento button'); await quieto(x.pg);
    assert(/ha cambiado desde que lo viste/.test(await x.pg.textContent('#archivos-estado')));
    assert(x.api.repos.prog.has(DIR + SE_PUEDE[0]) && descargas(x).includes('del_arbitro/' + SE_PUEDE[0]));
    // Y mesa.js rechaza por su cuenta lo que no se puede, aunque se le pida a mano
    const r = await x.pg.evaluate(async (dir) => {
      const dice = (p) => p.then(() => 'se hizo', (e) => e.message);
      return [await dice(window.Mesa.eliminarSubido('del_arbitro/ranking-fvd/nombres_jugadores.json', 'x')),
        await dice(window.Mesa.llamar('prog', '/contents/' + dir + 'torneos/otro.pdf', { method: 'DELETE', body: '{}' })),
        await dice(window.Mesa.llamar('prog', '/contents/' + dir + 'torneos/otro.pdf', { method: 'DELETE', borrado: true, body: '{}' }))];
    }, DIR);
    assert(/lo necesita el panel/.test(r[0]) && /solo se escribe/.test(r[1]) && /solo se escribe/.test(r[2]), r.join(' | '));
    assert.deepStrictEqual(borrados(x), []);
    bien('no borra una versión que no se ha visto, y sin pasar por «eliminar» no sale ningún DELETE');
    await x.ctx.close();
  }
  // Un 404 pasajero del archivo no es «ya no está», y con la lista cortada no se sabe cuál usa el panel: no se toca nada
  for (const [que, romper, re] of [
    ['404 pasajero', (a) => { a.fallar = (m, c, r) => (m === 'GET' && r === DIR + SE_PUEDE[0] ? 404 : null); }, /No he podido comprobar ese archivo/],
    ['lista cortada', (a) => { a.truncado = true; }, /lista de archivos cortada/],
  ]) {
    const x = await escenario();
    romper(x.api);
    await boton(x, 'Verano de prueba.pdf').click(); await x.pg.click('#archivos-lista .aviso-accion button:text("Sí, eliminar")');
    await x.pg.waitForFunction(() => /No se ha eliminado|Eliminado:|se ha eliminado/.test(document.querySelector('#archivos-estado').textContent)); await quieto(x.pg);
    assert(re.test(await x.pg.textContent('#archivos-estado')), que + ': ' + await x.pg.textContent('#archivos-estado'));
    assert(x.api.repos.prog.has(DIR + SE_PUEDE[0]) && descargas(x).includes('del_arbitro/' + SE_PUEDE[0]), que);
    assert.deepStrictEqual(borrados(x), [], que);
    x.api.fallar = null; x.api.truncado = false;
    await x.pg.click('#archivos-reintento button');
    await x.pg.waitForFunction(() => /Eliminado:/.test(document.querySelector('#archivos-estado').textContent)); await quieto(x.pg);
    assert.deepStrictEqual(borrados(x), [DIR + SE_PUEDE[0]], que);
    bien(`${que}: no dice «Eliminado» ni quita la línea, y «Reintentar» termina`);
    await x.ctx.close();
  }
  {
    const x = await escenario(1000, {});
    x.api.soloLectura.prog = true;
    await x.pg.click('#archivos-actualizar'); await quieto(x.pg);
    assert.strictEqual(await x.pg.locator('#archivos-lista button.eliminar').count(), 0);
    bien('con un token de solo lectura no sale «Eliminar»');
    await x.ctx.close();
  }

  console.log(`\n${hechos} comprobaciones bien`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
