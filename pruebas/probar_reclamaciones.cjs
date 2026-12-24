// F3.6 · envios.html: las reclamaciones (un jugador cambia su envío después de que la mesa de control lo resolviera) se ven, solo para leer: la mesa lleva un aviso y, al abrirlo, el resultado reclamado y la hora.
// No hay acciones nuevas y el bloque P.k no cambia: la mesa sigue con lo aceptado y, si la mesa de control quiere cambiarlo, usa «Escribir el mío».
// Navegador de verdad, intermediario SIMULADO y datos inventados (pruebas/panel_comun.cjs). Nunca se llama a la red real.
// Uso: node pruebas/probar_reclamaciones.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { T, W, personas, abrir, elegir, selloDe, actualJornada, personasJornada, docJornada, enviar } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const X = 'J|2-1|640-590', Y = 'J|2-0|600-410', Y2 = 'J|2-0|500-300';
const P = (pareja, puesto) => personas[2 * pareja - 2 + puesto - 1];
const HORA1 = Date.UTC(2026, 11, 7, 10, 5, 0), HORA2 = Date.UTC(2026, 11, 7, 12, 40, 0);     // en Madrid: 11:05 y 13:40 del 7/12
const opciones = (extra = {}) => ({ actual: actualJornada(3), pers: personasJornada(), jornadas: { 1: docJornada(1), 2: docJornada(2), 3: docJornada(3) }, ctxOp: { timezoneId: 'Europe/Madrid', locale: 'es-ES' }, ...extra });
const tarjeta = (pg, grupo, mesa) => pg.locator(`.mesa-card[data-mesa="${grupo}|${mesa}"]`);
const texto = (loc) => loc.innerText().then((x) => x.replace(/\s+/g, ' ').trim());
const pagina = async (b, extra = {}) => {
  const w = W.crear(), r = await abrir(b, { w, ...opciones(extra) }), pg = r.pg;
  await elegir(pg); await pg.waitForSelector('#jornada-abrir'); await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
  return { w, r, pg };
};
const leer = async (pg) => { await pg.click('#jornada-leer'); await pg.waitForFunction(() => !document.querySelector('#jornada-leer').disabled); await pg.waitForTimeout(150); };
// La mesa 1 aceptada con X por los dos lados; después P(1,1) cambia su envío.
const aceptadaYReclamada = async (b, res = Y, extra = {}) => {
  const c = await pagina(b, extra);
  await enviar(c.w, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(c.w, { mesaN: '1', persona: P(2, 1), res: X });
  await leer(c.pg); await tarjeta(c.pg, 'A', '1').locator('button:has-text("Aceptar")').first().click();
  await c.pg.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  await enviar(c.w, { mesaN: '1', persona: P(1, 1), res, hora: HORA1 });
  await leer(c.pg);
  return c;
};

const M3 = '5\t2\t0\t640\t590\t3\n';   // la mesa 3 ya está publicada: sale siempre, con lo publicado
(async () => {
  const b = await chromium.launch();

  // ---- sin reclamación: nada nuevo ----
  {
    const { w, r, pg } = await pagina(b);
    await enviar(w, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(w, { mesaN: '1', persona: P(2, 1), res: X });
    await leer(pg);
    assert.strictEqual(await pg.locator('.reclamacion').count(), 0, 'sin reclamaciones no hay aviso');
    assert(!/eclamaci/.test(await pg.textContent('#mesas-lista')), 'ni la palabra');
    await tarjeta(pg, 'A', '1').locator('button:has-text("Aceptar")').first().click(); await pg.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
    assert.strictEqual(await pg.locator('.reclamacion').count(), 0, 'una mesa aceptada normal tampoco');
    await r.cerrar();
  }
  bien('mesa sin reclamación (coinciden y aceptada): no hay aviso ni se nombra la reclamación');

  // ---- con reclamación: aviso, y al abrirlo el resultado reclamado y la hora; lo oficial no cambia ----
  {
    const { w, r, pg } = await aceptadaYReclamada(b);
    assert.strictEqual(await pg.locator('.reclamacion').count(), 1, 'una sola mesa con reclamación'); assert.strictEqual(await tarjeta(pg, 'A', '1').locator('.reclamacion').count(), 1);
    const resumen = tarjeta(pg, 'A', '1').locator('.reclamacion summary');
    assert(await resumen.isVisible(), 'el aviso se ve sin abrir nada'); const rt = (await texto(resumen));
    assert(/Reclamación/.test(rt), rt);
    const det = tarjeta(pg, 'A', '1').locator('details.reclamacion'); assert.strictEqual(await det.evaluate((e) => e.open), false, 'cerrada: solo el aviso');
    assert(!(await tarjeta(pg, 'A', '1').locator('.reclamacion .envio-que').first().isVisible()), 'el detalle no se ve hasta abrir');
    await resumen.click();
    const d = await texto(det);
    assert(/Ana Inventada \(Inventada-Imaginaria \(1\)\)/.test(d), 'dice qué jugador, como en los demás envíos: ' + d);
    assert(/gana 2-0 en partidas \(600-410 en tantos\)/.test(d), 'el resultado reclamado: ' + d);
    assert(/7\/12/.test(d) && /11:05/.test(d), 'la hora de la reclamación: ' + d);
    assert(/Escribir el mío/.test(d) && /no la acepta ni la descarta|solo la muestra/.test(d), 'dice qué se puede hacer: ' + d);
    assert.strictEqual(await det.locator('button, a, input').count(), 0, 'sin acciones nuevas dentro de la reclamación');
    // lo oficial no cambia: la mesa sigue aceptada con lo aceptado, el bloque P.k es el mismo
    const m = await texto(tarjeta(pg, 'A', '1')); assert(/Aceptada: .*2-1 en partidas \(640-590/.test(m), m);
    assert.strictEqual(await pg.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t1\t640\t590\t1\n' + M3, 'el bloque del Excel no cambia');
    const eva = w.envios.get(`3|A|1|${await selloDe(P(1, 1))}`); assert.strictEqual(eva.estado, 'aceptado'); assert.strictEqual(eva.marca, await Z.E.marca(await Z.llaves(), T, 3, 'A', '1', X), 'lo oficial sigue siendo lo aceptado');
    // la salida: «Escribir el mío» sigue disponible en una mesa aceptada con reclamación
    assert.strictEqual(await tarjeta(pg, 'A', '1').locator('button:has-text("Escribir el mío")').count(), 1);
    assert.deepStrictEqual(await tarjeta(pg, 'A', '1').locator('button').allInnerTexts(), ['Escribir el mío'], 'ninguna acción nueva: solo la de siempre');
    assert.strictEqual(await tarjeta(pg, 'A', '2').locator('.reclamacion').count(), 0, 'la otra mesa sigue sin aviso');
    await r.cerrar();
  }
  bien('mesa con reclamación: aviso visible con la tarjeta cerrada; al abrirlo, quién (como en los demás envíos), el resultado reclamado y la hora; ni acciones nuevas ni cambio en lo aceptado ni en el bloque P.k');

  // ---- una reclamación tras un cambio: vale la última ----
  {
    const { w, r, pg } = await aceptadaYReclamada(b);
    await enviar(w, { mesaN: '1', persona: P(1, 1), res: Y2, hora: HORA2 });          // el jugador vuelve a cambiar: sustituye a su reclamación
    await leer(pg);
    const det = tarjeta(pg, 'A', '1').locator('details.reclamacion'); await det.locator('summary').click();
    const d = await texto(det);
    assert(/500-300/.test(d) && !/600-410/.test(d), 'solo la última: ' + d); assert(/13:40/.test(d) && !/11:05/.test(d), d);
    assert.strictEqual(await det.locator('.envio-linea').count(), 1, 'una línea por jugador');
    // una segunda persona también reclama: dos líneas, la más antigua primero
    await enviar(w, { mesaN: '1', persona: P(2, 1), res: Y, hora: HORA1 });
    await leer(pg); await det.locator('summary').click().catch(() => {}); if (!(await det.evaluate((e) => e.open))) await det.locator('summary').click();
    assert.strictEqual(await det.locator('.envio-linea').count(), 2); const lineas = await det.locator('.envio-linea').allInnerTexts();
    assert(/11:05/.test(lineas[0]) && /13:40/.test(lineas[1]), 'por hora: ' + lineas.join(' | '));
    assert(/Reclamaciones/.test(await texto(det.locator('summary'))), 'en plural con más de una');
    await r.cerrar();
  }
  bien('reclamación tras un cambio: si el jugador vuelve a cambiar, se ve la última (una línea por jugador, por hora); con dos jugadores, el aviso va en plural');

  // ---- lo que no se avisa o no se entiende ----
  {
    const { w, r, pg } = await aceptadaYReclamada(b);
    const clave = [...w.reclamaciones.keys()][0]; w.reclamaciones.get(clave).estado = 'descartado'; w.reclamaciones.get(clave).motivo = 'No procede';
    await leer(pg); assert.strictEqual(await pg.locator('.reclamacion').count(), 0, 'una reclamación ya descartada no se avisa');
    Object.assign(w.reclamaciones.get(clave), { estado: 'revision', motivo: 'reclamacion', sobre: { v: 1, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } });
    await leer(pg); const det = tarjeta(pg, 'A', '1').locator('details.reclamacion'); assert.strictEqual(await det.count(), 1); await det.locator('summary').click();
    assert(/no se puede leer/i.test(await texto(det)), await texto(det));
    await r.cerrar();
  }
  bien('una reclamación ya descartada no avisa; una que no se puede leer se ve como «no se puede leer»');

  // ---- una mesa descartada por la mesa de control también puede recibir reclamaciones ----
  {
    const { w, r, pg } = await pagina(b);
    await enviar(w, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w, { mesaN: '2', persona: P(4, 1), res: Y }); await leer(pg);
    await tarjeta(pg, 'A', '2').locator('button:has-text("Escribir el mío")').click();
    await pg.selectOption('#mio-partidas', '2-0'); await pg.fill('#mio-izq', '600'); await pg.fill('#mio-dcha', '410'); await pg.click('#mio-guardar'); await pg.click('#confirmar-si');
    await pg.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|2"]').innerText));
    await enviar(w, { mesaN: '2', persona: P(3, 1), res: Y2, hora: HORA2 });         // tras el descarte de la mesa de control, el jugador manda otra cosa: va a reclamaciones
    await leer(pg);
    const det = tarjeta(pg, 'A', '2').locator('details.reclamacion'); assert.strictEqual(await det.count(), 1, 'también tras escribirlo a mano'); await det.locator('summary').click();
    assert(/500-300/.test(await texto(det)) && /13:40/.test(await texto(det)));
    assert.strictEqual(await pg.$eval('#excel-bloque', (e) => e.textContent), '3\t2\t0\t600\t410\t2\n' + M3, 'lo escrito a mano sigue siendo lo que va al bloque');
    await r.cerrar();
  }
  bien('tras «Escribir el mío», si el jugador manda otra cosa también se avisa y lo escrito a mano sigue yendo al bloque');

  // ---- «Escribir el mío» sobre una mesa aceptada con reclamación ----
  {
    const { w, r, pg } = await aceptadaYReclamada(b);
    await tarjeta(pg, 'A', '1').locator('button:has-text("Escribir el mío")').click();
    await pg.selectOption('#mio-partidas', '2-0'); await pg.fill('#mio-izq', '600'); await pg.fill('#mio-dcha', '410'); await pg.click('#mio-guardar'); await pg.click('#confirmar-si');
    await pg.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
    assert.strictEqual(await pg.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t0\t600\t410\t1\n' + M3, 'la mesa de control cambia lo oficial con lo suyo');
    assert.strictEqual(await tarjeta(pg, 'A', '1').locator('.reclamacion').count(), 1, 'la reclamación sigue a la vista: nadie la ha resuelto en el intermediario');
    await r.cerrar();
  }
  bien('la salida para cambiar lo oficial es «Escribir el mío»: funciona en una mesa aceptada con reclamación');

  // ---- 320 px ----
  for (const ancho of [320, 360]) {
    const { r, pg } = await aceptadaYReclamada(b, Y, { ancho });
    const det = tarjeta(pg, 'A', '1').locator('details.reclamacion'); await det.locator('summary').click();
    const m = await pg.evaluate(() => { const c = document.querySelector('.mesa-card[data-mesa="A|1"]'), d = c.querySelector('details.reclamacion'), s = d.querySelector('summary').getBoundingClientRect(), dc = d.getBoundingClientRect(), cc = c.getBoundingClientRect();
      const corta = [...d.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.className || e.tagName);
      return { pagina: document.documentElement.scrollWidth, s: [s.left, s.right], d: [dc.left, dc.right], c: [cc.left, cc.right], corta }; });
    assert(m.pagina <= ancho && m.s[0] >= 0 && m.s[1] <= ancho && m.d[1] <= ancho && m.d[1] <= m.c[1] + 1 && m.corta.length === 0, `${ancho}px: ` + JSON.stringify(m));
    await r.cerrar();
  }
  bien('320 y 360 px: el aviso y su detalle caben dentro de la tarjeta, sin cortar nada ni ensanchar la página');

  await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
