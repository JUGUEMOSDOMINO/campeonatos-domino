// F3.5 · envios.html: al cerrar la ÚLTIMA jornada, el panel ofrece cerrar también el campeonato con un solo «¿Sí?» (qué se cierra y que lo enviado se borra a los 60 días).
// Si dice que no, o no es la última, o el campeonato no dice cuántas jornadas tiene, todo sigue como siempre; el cierre a mano (escribir CERRAR) se mantiene.
// Navegador de verdad, intermediario SIMULADO y datos inventados (pruebas/panel_comun.cjs). Nunca se llama a la red real.
// Uso: node pruebas/probar_cierre_campeonato.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { T, W, abrir, elegir, actualJornada, personasJornada, docJornada } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

// La jornada actual es la `n`; el campeonato dice que tiene `total` (o nada, con total === undefined).
const datos = (n, total, ancho) => {
  const actual = actualJornada(n); if (total === undefined) delete actual.torneo.n_jornadas; else actual.torneo.n_jornadas = total;
  return { actual, pers: personasJornada(), jornadas: { [n]: docJornada(n) }, ...(ancho ? { ancho } : {}) };
};
const cierresJornada = (w) => w.peticiones.filter((x) => x.metodo === 'POST' && /\/j\/\d+\/cierre$/.test(x.ruta)).map((x) => [x.ruta.replace(/.*\/j\//, '/j/'), JSON.parse(x.cuerpo)]);
const cierresCampeonato = (w) => w.peticiones.filter((x) => x.metodo === 'POST' && /\/v1\/admin\/t\/[^/]+\/cierre$/.test(x.ruta)).map((x) => JSON.parse(x.cuerpo));
const pagina = async (b, n, total, extra = {}) => {
  const w = W.crear(), r = await abrir(b, { w, ...datos(n, total, extra.ancho), ...extra }), pg = r.pg;
  await elegir(pg); await pg.waitForSelector('#jornada-abrir'); await pg.click('#jornada-abrir'); await pg.waitForSelector(`#jornada-estado:has-text("jornada ${n} están abiertos")`);
  return { w, r, pg };
};
// Cerrar la jornada y cerrar el campeonato llevan SIEMPRE dos confirmaciones (la del campeonato, escribiendo CERRAR).
const jornadaDoble = async (pg) => { await pg.click('#confirmar-si'); await pg.waitForFunction(() => /Última comprobación/.test(document.querySelector('#confirmar-texto').textContent)); await pg.click('#confirmar-si'); };
const cerrarLaJornada = async (pg) => { await pg.click('#jornada-cerrar'); await pg.waitForSelector('#confirmar:not([hidden])'); await jornadaDoble(pg); };
const segundaYCerrar = async (pg) => { await pg.click('#confirmar-si'); await pg.waitForSelector('#confirmar-escribir:not([hidden])'); await pg.fill('#confirmar-escribir', 'CERRAR'); await pg.click('#confirmar-si'); };
const dialogo = (pg) => pg.waitForSelector('#confirmar:not([hidden])');

(async () => {
  const b = await chromium.launch();

  // ---- la última jornada: se ofrece y un solo «Sí» cierra el campeonato ----
  {
    const { w, r, pg } = await pagina(b, 14, 14);
    await pg.click('#jornada-cerrar'); await dialogo(pg);
    assert(/jugadores ya no podrán enviar ni cambiar/.test(await pg.textContent('#confirmar-texto')), 'la primera pregunta es la de siempre');
    await jornadaDoble(pg);
    await pg.waitForFunction(() => /última jornada/i.test(document.querySelector('#confirmar-texto').textContent));
    const t = await pg.textContent('#confirmar-texto');
    assert(/jornada 14 de 14|la 14 de 14/.test(t) && /campeonato/.test(t) && /60 días/.test(t) && /borra/.test(t) && /web y el ranking no se tocan/.test(t) && /Reabrir el campeonato/.test(t), t);
    assert(await pg.isHidden('#confirmar-escribir'), 'la primera no pide escribir; la segunda sí (CERRAR)');
    assert(!(await pg.isDisabled('#confirmar-si')) && /seguir/i.test(await pg.textContent('#confirmar-si')), await pg.textContent('#confirmar-si'));
    assert.deepStrictEqual(cierresCampeonato(w), [], 'hasta decir que sí no se ha cerrado el campeonato');
    assert.strictEqual(w.jornadas.get(14).cerrada, true, 'la jornada ya está cerrada');
    await segundaYCerrar(pg);
    await pg.waitForSelector('#cierre-estado:has-text("cerrado")');
    assert.deepStrictEqual(cierresJornada(w), [['/j/14/cierre', { cerrada: true }]]); assert.deepStrictEqual(cierresCampeonato(w), [{ cerrado: true }]);
    assert.strictEqual(w.cerradoCampeonato, true);
    assert(/Jornada 14 cerrada/.test(await pg.textContent('#jornada-mensaje')) && /campeonato/.test(await pg.textContent('#jornada-mensaje')), await pg.textContent('#jornada-mensaje'));
    assert(await pg.isHidden('#jornada-cerrar-campeonato'), 'no queda nada pendiente');
    await r.cerrar();
  }
  bien('última jornada (la 14 de 14): tras cerrarla pregunta una sola vez si cierra también el campeonato (qué se cierra y que lo enviado se borra a los 60 días); con «Sí» manda los dos cierres, en ese orden, una vez cada uno');

  // ---- no es la última ----
  {
    const { w, r, pg } = await pagina(b, 3, 14);
    await cerrarLaJornada(pg); await pg.waitForSelector('#jornada-estado:has-text("cerrada")');
    await pg.waitForTimeout(300);
    assert(await pg.isHidden('#confirmar'), 'no es la última: no se ofrece nada más');
    assert.deepStrictEqual(cierresCampeonato(w), []); assert.strictEqual(w.cerradoCampeonato, false); assert.strictEqual(w.jornadas.get(3).cerrada, true);
    assert(!/campeonato/i.test(await pg.textContent('#jornada-mensaje')), await pg.textContent('#jornada-mensaje'));
    await r.cerrar();
  }
  bien('una jornada que no es la última (la 3 de 14): se cierra como siempre y no se ofrece cerrar el campeonato');

  // ---- «No» ----
  {
    const { w, r, pg } = await pagina(b, 14, 14);
    await cerrarLaJornada(pg); await pg.waitForFunction(() => /última jornada/i.test(document.querySelector('#confirmar-texto').textContent));
    await pg.click('#confirmar-no'); await pg.waitForSelector('#confirmar', { state: 'hidden' });
    await pg.waitForSelector('#jornada-mensaje:has-text("Jornada 14 cerrada")');
    assert.deepStrictEqual(cierresCampeonato(w), [], '«No» no cierra el campeonato'); assert.strictEqual(w.cerradoCampeonato, false); assert.strictEqual(w.jornadas.get(14).cerrada, true, 'la jornada sí queda cerrada');
    assert(!/campeonato está cerrado/i.test(await pg.textContent('#cierre-estado')));
    assert(await pg.isHidden('#jornada-cerrar-campeonato'), 'decir que no no deja nada pendiente');
    // el cierre a mano (escribir CERRAR) sigue ahí
    await pg.click('#plegar-cierre > summary'); await pg.click('#cierre-abrir'); await dialogo(pg); await pg.click('#confirmar-si'); await pg.waitForSelector('#confirmar-escribir:visible');
    assert(await pg.isDisabled('#confirmar-si')); await pg.fill('#confirmar-escribir', 'CERRAR'); await pg.click('#confirmar-si');
    await pg.waitForSelector('#cierre-estado:has-text("cerrado")'); assert.deepStrictEqual(cierresCampeonato(w), [{ cerrado: true }]);
    await r.cerrar();
  }
  bien('responder «No» a la última jornada: no se cierra el campeonato, la jornada queda cerrada y el cierre a mano con CERRAR sigue funcionando');

  // ---- el campeonato no dice cuántas jornadas tiene ----
  for (const [nombre, total] of [['sin n_jornadas', undefined], ['n_jornadas null', null], ['n_jornadas 0', 0], ['n_jornadas en texto', '14'], ['n_jornadas con decimales', 14.5], ['la actual pasa del total', 13]]) {
    const { w, r, pg } = await pagina(b, 14, total);
    await cerrarLaJornada(pg); await pg.waitForSelector('#jornada-estado:has-text("cerrada")'); await pg.waitForTimeout(250);
    assert(await pg.isHidden('#confirmar'), nombre + ': no se ofrece'); assert.deepStrictEqual(cierresCampeonato(w), [], nombre); assert.strictEqual(w.jornadas.get(14).cerrada, true, nombre);
    await r.cerrar();
  }
  bien('sin dato fiable del número de jornadas (falta, null, 0, texto, decimales, o la actual pasa del total): no se ofrece nada y la jornada se cierra como siempre');
  {
    const { w, r, pg } = await pagina(b, 13, 14);        // una jornada anterior a la última, con 14 en total
    await cerrarLaJornada(pg); await pg.waitForSelector('#jornada-estado:has-text("cerrada")'); await pg.waitForTimeout(250);
    assert(await pg.isHidden('#confirmar')); assert.deepStrictEqual(cierresCampeonato(w), []); await r.cerrar();
  }
  bien('la jornada 13 de 14 tampoco la ofrece (solo la que coincide con el total)');

  // ---- corte a medias y reintento ----
  {
    const { w, r, pg } = await pagina(b, 14, 14);
    let fallos = 0; w.fallarEn = (m, ruta) => { if (m === 'POST' && /\/cierre$/.test(ruta) && !/\/j\//.test(ruta) && fallos < 1) { fallos++; return true; } return false; };
    await cerrarLaJornada(pg); await pg.waitForFunction(() => /última jornada/i.test(document.querySelector('#confirmar-texto').textContent));
    await segundaYCerrar(pg);
    await pg.waitForSelector('#jornada-mensaje.malo:has-text("todavía no")');
    const m = await pg.textContent('#jornada-mensaje'); assert(/La jornada 14 está cerrada/.test(m) && /campeonato/.test(m) && /Cerrar también el campeonato/.test(m), m);
    assert.strictEqual(w.jornadas.get(14).cerrada, true); assert.strictEqual(w.cerradoCampeonato, false);
    assert(!(await pg.isHidden('#jornada-cerrar-campeonato')), 'queda a la vista el botón para terminar');
    assert.deepStrictEqual(cierresJornada(w).length, 1);
    await pg.click('#jornada-cerrar-campeonato'); await dialogo(pg);
    assert(/60 días/.test(await pg.textContent('#confirmar-texto')), 'el reintento enseña lo mismo'); assert(await pg.isHidden('#confirmar-escribir'));
    await segundaYCerrar(pg); await pg.waitForSelector('#cierre-estado:has-text("cerrado")');
    assert.strictEqual(w.cerradoCampeonato, true); assert.strictEqual(cierresJornada(w).length, 1, 'la jornada no se vuelve a cerrar: ya lo estaba');
    assert.deepStrictEqual(cierresCampeonato(w), [{ cerrado: true }, { cerrado: true }], 'un intento fallido y uno bueno');
    assert(await pg.isHidden('#jornada-cerrar-campeonato'), 'hecho: el botón se va');
    await r.cerrar();
  }
  bien('corte a medias (el campeonato no se pudo cerrar): lo dice, la jornada queda cerrada, aparece «Cerrar también el campeonato» y al reintentar solo se manda el cierre que faltaba');
  {
    const { w, r, pg } = await pagina(b, 14, 14);
    w.fallarEn = (m, ruta) => m === 'POST' && /\/j\/14\/cierre$/.test(ruta);                 // se corta en el primer paso
    await pg.click('#jornada-cerrar'); await dialogo(pg); await jornadaDoble(pg);
    await pg.waitForSelector('#jornada-mensaje.malo'); await pg.waitForTimeout(250);
    assert(await pg.isHidden('#confirmar'), 'si la jornada no se cierra no se pregunta por el campeonato'); assert.deepStrictEqual(cierresCampeonato(w), []);
    assert(await pg.isHidden('#jornada-cerrar-campeonato'), 'y no queda nada pendiente');
    w.fallarEn = null;
    await cerrarLaJornada(pg); await pg.waitForFunction(() => /última jornada/i.test(document.querySelector('#confirmar-texto').textContent)); await segundaYCerrar(pg);
    await pg.waitForSelector('#cierre-estado:has-text("cerrado")'); assert.strictEqual(w.cerradoCampeonato, true);
    await r.cerrar();
  }
  bien('corte en el primer paso (la jornada no se cierra): no se pregunta por el campeonato; al repetirlo funciona entero');
  {
    // el cierre pendiente se olvida si se reabre la jornada, y solo vale para su jornada
    const { w, r, pg } = await pagina(b, 14, 14);
    w.fallarEn = (m, ruta) => m === 'POST' && /\/cierre$/.test(ruta) && !/\/j\//.test(ruta);
    await cerrarLaJornada(pg); await pg.waitForFunction(() => /última jornada/i.test(document.querySelector('#confirmar-texto').textContent)); await segundaYCerrar(pg);
    await pg.waitForSelector('#jornada-mensaje.malo:has-text("todavía no")'); assert(!(await pg.isHidden('#jornada-cerrar-campeonato')));
    await pg.click('#jornada-cerrar'); await pg.waitForSelector('#jornada-estado:has-text("jornada 14 están abiertos")');
    assert(await pg.isHidden('#jornada-cerrar-campeonato'), 'con la jornada reabierta no hay nada que terminar');
    await r.cerrar();
  }
  bien('si se reabre la jornada, el cierre pendiente del campeonato desaparece');

  // ---- 320 px: no se corta nada ----
  {
    const { w, r, pg } = await pagina(b, 14, 14, { ancho: 320 });
    await cerrarLaJornada(pg); await pg.waitForFunction(() => /última jornada/i.test(document.querySelector('#confirmar-texto').textContent));
    const med = () => pg.evaluate(() => { const c = document.querySelector('#confirmar').getBoundingClientRect(), bs = [...document.querySelectorAll('#confirmar button')].map((x) => x.getBoundingClientRect());
      return { ancho: document.documentElement.scrollWidth, izq: c.left, dcha: c.right, botones: bs.map((x) => [x.left, x.right]) }; });
    let m = await med(); assert(m.ancho <= 320 && m.izq >= 0 && m.dcha <= 320 && m.botones.every(([i, d]) => i >= 0 && d <= 320), JSON.stringify(m));
    w.fallarEn = (mm, ruta) => mm === 'POST' && /\/cierre$/.test(ruta) && !/\/j\//.test(ruta);
    await segundaYCerrar(pg); await pg.waitForSelector('#jornada-mensaje.malo:has-text("todavía no")');
    const caja = await pg.evaluate(() => { const bt = document.querySelector('#jornada-cerrar-campeonato').getBoundingClientRect(), mm = document.querySelector('#jornada-mensaje'); return { ancho: document.documentElement.scrollWidth, izq: bt.left, dcha: bt.right, msg: mm.scrollWidth <= mm.clientWidth + 1 }; });
    assert(caja.ancho <= 320 && caja.izq >= 0 && caja.dcha <= 320 && caja.msg, JSON.stringify(caja));
    await r.cerrar();
  }
  bien('320 px: la pregunta, sus botones, el aviso y el botón de reintento caben sin cortarse ni ensanchar la página');

  assert.deepStrictEqual([], []);
  await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
