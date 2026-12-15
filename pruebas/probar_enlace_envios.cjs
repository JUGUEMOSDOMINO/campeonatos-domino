// El enlace a resultado.html (envíos de los jugadores): en el panel (envios.html) al elegir campeonato, con «Copiar», y en la portada (index.html) como botón «Enviar resultado»
// en cada campeonato EN JUEGO de un tipo con envíos, y en torneo.html (pestaña Resumen) debajo de «¿Quién eres?», siempre, en cualquier estado. Datos inventados, nada de red real. Uso: node pruebas/probar_enlace_envios.cjs [url-base]
const assert = require('assert');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const Z = require('./panel_comun.cjs');
const { base, T, W, abrir, elegir } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const cif = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(o))) });
const tor = (id, nombre, tipo, estado) => ({ id, nombre, tipo, estado, temporada: '2026-27', n_jornadas: 14, jornada_actual: 3, n_participantes: 12 });
const INDICE = { version: '1.0', publicado: '2026-12-07T10:00:00Z', torneos: [
  tor('sp-uno', 'SP UNO DE PRUEBA', 'sp', 'en_juego'), tor('sp-dos', 'SP DOS DE PRUEBA', 'sp', 'en_juego'), tor('sp-viejo', 'SP VIEJO', 'sp', 'terminado'),
  tor('sp-futuro', 'SP FUTURO', 'sp', 'proximo'), tor('parejas-uno', 'PAREJAS UNO', 'parejas', 'en_juego'), tor('parejas-dos', 'PAREJAS DOS', 'parejas', 'en_juego'), tor('indiv-uno', 'INDIVIDUAL UNO', 'individual', 'en_juego')] };
(async () => {
  const b = await chromium.launch();
  // ---- panel ----
  {
    const r = await abrir(b), pg = r.pg;
    assert(await pg.isHidden('#envio-enlace'), 'sin campeonato elegido no hay enlace');
    await elegir(pg); await pg.waitForSelector('#envio-enlace:not([hidden])');
    const esperado = new URL(`resultado.html?t=${T}&d=datos%2F_prueba`, base + '/envios.html').href;
    assert.strictEqual(await pg.textContent('#envio-enlace-url'), esperado);
    assert(!(await pg.textContent('#envio-enlace-url')).includes('undefined'));
    await pg.click('#envio-enlace-copiar');
    assert.strictEqual(await pg.evaluate(() => navigator.clipboard.readText()), esperado);
    bien('panel: al elegir el campeonato sale su enlace de envíos y «Copiar» lo deja en el portapapeles');
    await pg.setViewportSize({ width: 320, height: 700 });
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda a 320 px');
    for (const s of ['#envio-enlace-url', '#envio-enlace-copiar']) { const c = await pg.locator(s).boundingBox(); assert(c.x >= 0 && c.x + c.width <= 320, s + ' se corta a 320 px'); }
    assert.strictEqual(await pg.evaluate(() => document.querySelectorAll('#envio-enlace [style]').length), 0);
    bien('panel: a 320 px no se corta ni desborda, sin style en línea');
    // aviso del retraso, siempre visible junto al selector (con o sin campeonato elegido)
    const av = pg.locator('#campeonato-aviso'), tx = (await av.innerText()).replace(/\s+/g, ' ');
    assert(await av.isVisible() && /par de minutos/.test(tx) && /recarga/i.test(tx) && /(publica|abre|cierra)/.test(tx), 'aviso de que los cambios tardan: ' + tx);
    assert(await pg.evaluate(() => document.querySelector('#campeonato').nextElementSibling === document.querySelector('#campeonato-aviso')), 'el aviso va justo debajo del selector');
    const ca = await av.boundingBox(); assert(ca.x >= 0 && ca.x + ca.width <= 320 && await pg.evaluate(() => document.querySelectorAll('#campeonato-aviso [style]').length === 0), 'aviso cortado a 320 px');
    bien('panel: aviso visible junto al selector de que los cambios pueden tardar un par de minutos y qué hacer, sin cortarse a 320 px');
    await pg.selectOption('#campeonato', ''); assert(await pg.isHidden('#envio-enlace'), 'al quitar el campeonato desaparece');
    assert(await pg.locator('#campeonato-aviso').isVisible(), 'sin campeonato elegido el aviso sigue');
    bien('panel: sin campeonato elegido, el enlace se esconde');
    await r.cerrar();
  }
  // ---- portada ----
  for (const ancho of [320, 1280]) {
    const ctx = await b.newContext({ viewport: { width: ancho, height: 800 } }); await K.recordarPrueba(ctx);
    const pg = await ctx.newPage(), malos = [];
    pg.on('pageerror', (e) => malos.push(e.message)); pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && malos.push(m.text()));
    await pg.route('**/datos/_prueba/indice.json*', (rt) => rt.fulfill(cif(INDICE)));
    await pg.route('**/datos/_prueba/**/actual.json*', (rt) => rt.fulfill({ status: 404, body: 'no' }));
    // parejas: el botón solo sale si el campeonato tiene sus envíos abiertos (existe envios.json). parejas-dos los tiene; parejas-uno no.
    await pg.route('**/datos/_prueba/parejas-dos/envios.json*', (rt) => rt.fulfill({ status: 200, body: 'x' }));
    await pg.route('**/datos/_prueba/parejas-uno/envios.json*', (rt) => rt.fulfill({ status: 404, body: 'no' }));
    await pg.goto(`${base}/index.html?d=datos/_prueba`); await pg.waitForSelector('.tarjeta');
    await pg.waitForFunction(() => document.querySelectorAll('#lista li .boton-enviar').length === 3);
    const botones = await pg.locator('#lista li .boton-enviar').evaluateAll((l) => l.map((e) => ({ href: e.getAttribute('href'), txt: e.textContent.trim(), titulo: e.closest('li').querySelector('h3').textContent, dentro: !!e.closest('a.tarjeta'), anidado: e.closest('a') !== e })));
    assert.deepStrictEqual(botones.map((x) => x.titulo), ['SP UNO DE PRUEBA', 'SP DOS DE PRUEBA', 'PAREJAS DOS'], 'los SP en juego y las parejas en juego con los envíos abiertos');
    assert.deepStrictEqual(botones.map((x) => x.href), ['resultado.html?t=sp-uno&d=datos%2F_prueba', 'resultado.html?t=sp-dos&d=datos%2F_prueba', 'resultado.html?t=parejas-dos&d=datos%2F_prueba']);
    assert(botones.every((x) => x.txt === 'Enviar resultado' && !x.dentro && !x.anidado), 'sin enlaces anidados');
    assert.strictEqual(await pg.locator('.tarjeta').count(), 7, 'las tarjetas siguen igual');
    assert.strictEqual(await pg.locator('a.tarjeta a, a a').count(), 0);
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda a ' + ancho);
    assert.strictEqual(await pg.evaluate(() => document.querySelectorAll('#lista [style]').length), 0);
    assert.deepStrictEqual(malos, []);
    bien(`portada a ${ancho} px: «Enviar resultado» en los SP en juego y en las parejas en juego con envíos abiertos (no en las que no los tienen), fuera del enlace de la tarjeta, sin desbordar`);
    await ctx.close();
  }
  // ---- torneo.html: pestaña Resumen, justo debajo de «¿Quién eres?», siempre visible en los tipos con envíos ----
  for (const ancho of [320, 1280]) {
    const ctx = await b.newContext({ viewport: { width: ancho, height: 800 } }); await K.recordarPrueba(ctx);
    const pg = await ctx.newPage(), malos = [];
    pg.on('pageerror', (e) => malos.push(e.message)); pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && malos.push(m.text()));
    const enlace = async (id) => { await pg.goto(`${base}/torneo.html?t=${id}&d=datos/_prueba`); await pg.waitForSelector('.quien'); return pg.locator('.enlace-envios-torneo'); };
    for (const [id, estado] of [['sp-ejemplo', 'en juego'], ['sp-ejemplo-anterior', 'terminado'], ['sp-sin-resultados', 'sin empezar']]) {
      const e = await enlace(id);
      assert.strictEqual(await e.count(), 1, `${id} (${estado}): un enlace de envíos`);
      const a = e.locator('a');
      assert.strictEqual(await a.getAttribute('href'), `resultado.html?t=${id}&d=datos%2F_prueba`, id);
      assert((await a.innerText()).trim().length > 0 && (await a.boundingBox()).width > 0, 'visible y con texto');
      const sigue = await pg.evaluate(() => document.querySelector('.quien').nextElementSibling === document.querySelector('.enlace-envios-torneo'));
      assert(sigue, `${id}: el enlace va justo debajo de «¿Quién eres?»`);
      assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${id}: desborda a ${ancho}`);
      const c = await e.boundingBox(); assert(c.x >= 0 && c.x + c.width <= ancho, `${id}: se corta a ${ancho} px`);
    }
    for (const id of ['parejas-ejemplo-2026-11-14', 'individual-ejemplo-2026-11-14']) assert.strictEqual(await (await enlace(id)).count(), 0, `${id}: sin envíos, sin enlace`);
    {   // contexto nuevo: sin service worker del anterior, que se salta las rutas de la prueba
      const c2 = await b.newContext({ viewport: { width: ancho, height: 800 }, serviceWorkers: 'block' }); await K.recordarPrueba(c2);
      const p2 = await c2.newPage();
      await p2.route('**/datos/_prueba/parejas-ejemplo-2026-11-14/envios.json*', (rt) => rt.fulfill({ status: 200, body: 'x' }));
      await p2.goto(`${base}/torneo.html?t=parejas-ejemplo-2026-11-14&d=datos/_prueba`); await p2.waitForSelector('.enlace-envios-torneo', { timeout: 5000 });
      assert.strictEqual(await p2.locator('.enlace-envios-torneo a').getAttribute('href'), 'resultado.html?t=parejas-ejemplo-2026-11-14&d=datos%2F_prueba', 'parejas con los envíos abiertos: un enlace');
      await c2.close();
    }
    assert.strictEqual(await pg.evaluate(() => document.querySelectorAll('#contenido [style]').length), 0);
    assert.deepStrictEqual(malos, []);
    bien(`torneo.html a ${ancho} px: enlace de envíos bajo «¿Quién eres?» en SP (en juego, terminado, sin empezar) y en parejas solo con los envíos abiertos (nunca en individual)`);
    await ctx.close();
  }
  // ---- un solo sitio decide qué tipos reciben envíos: ni panel.js ni envios.js llevan ya un 'sp' fijo ----
  const fs = require('fs'), path = require('path');
  for (const f of ['panel.js', 'envios.js']) assert(!/tipo\s*[!=]==\s*'sp'/.test(fs.readFileSync(path.join(__dirname, '../assets', f), 'utf8')), f + ' aún compara con \'sp\'');
  bien('panel.js y envios.js usan TIPOS_CON_ENVIOS, no un \'sp\' fijo');
  await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
