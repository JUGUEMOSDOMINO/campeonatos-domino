// F3.4 · envios.html: la jornada (abrir los envíos, actualizar la lista de mesas, cerrar y reabrir), la lectura de cada mesa, las incoherencias con sus acciones, el bloque para la hoja P.k,
// las jornadas anteriores (solo lectura) y cerrar el campeonato. Navegador de verdad, intermediario SIMULADO y datos inventados (pruebas/panel_comun.cjs). Nunca se llama a la red real.
// Uso: node pruebas/probar_jornadas.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { T, W, personas, abrir, elegir, selloDe, actualJornada, personasJornada, docJornada, enviar } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const X = 'J|2-1|640-590', Y = 'J|2-0|600-410', NO = 'NO-JUGADA';
// Jugadores (personas[i]): pareja n = personas[2n-2] y personas[2n-1]. Mesa 1 = parejas 1 y 2; mesa 2 = parejas 3 y 4; mesa 3 = parejas 5 y 6 (ya jugada, publicada).
const P = (pareja, puesto) => personas[2 * pareja - 2 + puesto - 1];
const opciones = () => ({ actual: actualJornada(3), pers: personasJornada(), jornadas: { 1: docJornada(1), 2: docJornada(2), 3: docJornada(3) } });
const M3 = '5\t2\t0\t640\t590\t3\n';   // la mesa 3 ya está publicada: sale siempre, con lo publicado
const estadosPOST = (w) => w.peticiones.filter((x) => x.metodo === 'POST' && /\/j\/\d+\/estado$/.test(x.ruta)).map((x) => JSON.parse(x.cuerpo));
const tarjeta = (pg, grupo, mesa) => pg.locator(`.mesa-card[data-mesa="${grupo}|${mesa}"]`);
const sinCortes320 = async (pg, donde) => { await pg.setViewportSize({ width: 320, height: 800 }); const m = await pg.evaluate(() => { const a = window.innerWidth; return [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return (r.width || r.height) && (r.right > a + 0.5 || r.left < -0.5); }).map((e) => e.tagName + '.' + e.className); }); await pg.setViewportSize({ width: 1000, height: 900 }); assert.deepStrictEqual(m, [], donde + ': a 320 px se corta algo'); };
const texto = (loc) => loc.evaluate((x) => { const d = x.querySelector(':scope > details'); if (d) d.open = true; return x.innerText.replace(/\s+/g, ' ').trim(); }); // la mesa resuelta sale plegada: se abre y se lee

(async () => {
  const b = await chromium.launch();
  const w = W.crear(), r = await abrir(b, { w, ...opciones() }), pg = r.pg;
  await elegir(pg); await pg.waitForSelector('#paso-jornada:not([hidden])');

  // ---- la jornada: sin abrir → abrir (la lista de mesas sale de jornada_03.json de la web) ----
  assert.deepStrictEqual(await pg.$$eval('#jornada-num option', (o) => o.map((x) => x.value)), ['3', '2', '1'], 'la actual primero y después las anteriores');
  await pg.waitForSelector('#jornada-estado:has-text("todavía no están abiertos")');
  assert(!(await pg.isHidden('#jornada-abrir')) && await pg.isHidden('#jornada-cerrar'), 'sin abrir solo se puede abrir');
  await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
  const put = w.peticiones.filter((x) => x.metodo === 'PUT'); assert.strictEqual(put.length, 1); assert(put[0].ruta.endsWith('/j/3/mesas'));
  const cuerpo = JSON.parse(put[0].cuerpo), s = async (pareja, puesto) => selloDe(P(pareja, puesto));
  assert.deepStrictEqual(Object.keys(cuerpo.grupos.A).sort(), ['1', '2'], 'solo las pendientes con dos parejas: ni la ya jugada ni el descanso');
  assert.deepStrictEqual(cuerpo.grupos.A['1'], { i: [await s(1, 1), await s(1, 2)], d: [await s(2, 1), await s(2, 2)] }, 'cada lado lleva los sellos de su pareja');
  assert.strictEqual(Object.keys(cuerpo).join(), 'grupos');
  bien('abrir la jornada: manda al intermediario solo las mesas pendientes con dos parejas (no la ya jugada ni el descanso), con los sellos de cada pareja, y lo dice');

  // ---- lectura: coinciden / incoherente / sin envíos / ya jugada ----
  await enviar(w, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(w, { mesaN: '1', persona: P(2, 2), res: X });
  await enviar(w, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w, { mesaN: '2', persona: P(4, 1), res: Y });
  await pg.click('#jornada-leer'); await pg.waitForFunction(() => /Coinciden/.test((document.querySelector('.mesa-card[data-mesa="A|1"]') || {}).innerText || ''));
  assert.strictEqual(await pg.locator('.mesa-card').count(), 3, 'las tres mesas con dos parejas');
  assert(/Coinciden/.test(await texto(tarjeta(pg, 'A', '1'))) && /2-1/.test(await texto(tarjeta(pg, 'A', '1'))) && /640/.test(await texto(tarjeta(pg, 'A', '1'))));
  const m2 = await texto(tarjeta(pg, 'A', '2'));
  assert(/Las dos parejas no están de acuerdo/.test(m2) && /Pérez-Gil|Soto-Mir/.test(m2) && /Eva Soto-Mir|Eva/.test(m2) && /Gema/.test(m2), m2);
  assert(/ya está publicada/i.test(await texto(tarjeta(pg, 'A', '3'))));
  assert.strictEqual(await tarjeta(pg, 'A', '2').locator('button:has-text("Aceptar este envío")').count(), 2, 'una acción de aceptar por envío');
  assert.strictEqual(await tarjeta(pg, 'A', '2').locator('button:has-text("Descartar este envío")').count(), 2);
  for (const t of ['Escribir el mío', 'Dejar pendiente']) assert.strictEqual(await tarjeta(pg, 'A', '2').locator(`button:has-text("${t}")`).count(), 1, t);
  assert.strictEqual(await tarjeta(pg, 'A', '1').locator('button:has-text("Aceptar")').count(), 1, 'las que coinciden se aceptan de una vez');
  bien('lectura: cada mesa con lo que dice cada jugador (nombre, pareja y resultado); coinciden se aceptan de una vez, las incoherentes ofrecen aceptar uno, descartar, escribir el mío y dejar pendiente; la ya jugada dice que está publicada');

  // ---- aceptar las que coinciden ----
  await tarjeta(pg, 'A', '1').locator('button:has-text("Aceptar")').first().click();
  await pg.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  assert.deepStrictEqual(estadosPOST(w).map((x) => x.estado), ['aceptado', 'aceptado']); assert(estadosPOST(w).every((x) => x.grupo === 'A' && x.mesa === '1'));
  assert.strictEqual(await tarjeta(pg, 'A', '1').locator('button:has-text("Aceptar")').count(), 0, 'una vez aceptada no se acepta otra vez');
  bien('«Aceptar» en una mesa que coincide: acepta los envíos (uno por jugador) y la mesa pasa a «Aceptada»');

  // ---- bloque para el Excel: solo lo aceptado; sin texto en la columna H ----
  await pg.waitForSelector('#excel-bloque');
  assert.strictEqual(await pg.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t1\t640\t590\t1\n' + M3, 'una línea por mesa jugada: pareja de la izquierda, sus partidas, las del rival, sus tantos, los del rival y la mesa');
  assert(!(await pg.textContent('#paso-excel')).includes('NO DISPUTADO') || /márcalo a mano/.test(await pg.textContent('#paso-excel')) === false, 'sin NO DISPUTADO no hay nada que marcar');
  await pg.click('#excel-copiar'); assert.strictEqual(await pg.evaluate(() => navigator.clipboard.readText()), '1\t2\t1\t640\t590\t1\n' + M3);
  assert(/hoja P\.3/.test(await pg.textContent('#paso-excel')) && /columna H/.test(await pg.textContent('#paso-excel')), 'dice en qué hoja y que la columna H no se toca');
  bien('bloque P.k: la línea de la mesa aceptada separada por tabuladores, «Copiar» la deja en el portapapeles y dice en qué hoja va y que la columna H no se toca');

  // ---- aceptar uno de una incoherencia: primero ese, después se descartan los demás; si se corta se ve «a medias» ----
  const antes = estadosPOST(w).length; let n = 0;
  w.fallarEn = (m, ruta) => { if (m === 'POST' && /\/estado$/.test(ruta)) { n++; return n === 2; } return false; };
  await tarjeta(pg, 'A', '2').locator('.envio-linea', { hasText: 'Eva' }).locator('button:has-text("Aceptar este envío")').click();
  await pg.waitForSelector('#jornada-mensaje:has-text("a medias")');
  w.fallarEn = null;
  assert(/A medias/.test(await texto(tarjeta(pg, 'A', '2'))), 'la mesa se ve «a medias» tras releer'); assert(/Terminar/.test(await texto(tarjeta(pg, 'A', '2'))));
  const hechos = estadosPOST(w).slice(antes); assert.strictEqual(hechos[0].estado, 'aceptado'); assert.strictEqual(hechos[0].sello, await s(3, 1), 'primero se acepta el elegido');
  await tarjeta(pg, 'A', '2').locator('button:has-text("Terminar")').click();
  await pg.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|2"]').innerText));
  const todos = estadosPOST(w).slice(antes);
  assert.deepStrictEqual([...new Set(todos.filter((x) => x.estado === 'descartado').map((x) => x.sello))], [await s(4, 1)], 'se descarta el otro envío (el intento que falló también consta en el registro)');
  assert(todos.filter((x) => x.estado === 'descartado').every((x) => x.motivo && x.motivo.length <= 120 && !/lista_cambiada/.test(x.motivo)));
  const eva = await s(3, 1); assert.strictEqual(todos.filter((x) => x.estado === 'aceptado' && x.sello === eva).length, 1, 'el aceptado no se repite al terminar');
  assert.strictEqual(await pg.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t1\t640\t590\t1\n3\t2\t1\t640\t590\t2\n' + M3);
  bien('aceptar uno: primero el elegido y luego se descarta el otro con su motivo; si se corta queda «A medias» con «Terminar», que no repite lo hecho; el bloque suma la mesa');

  // ---- descartar un envío; escribir el mío; no se ha jugado ----
  await enviar(w, { j: 3, mesaN: '1', persona: P(1, 2), res: Y });   // un tercer envío en una mesa ya aceptada
  await pg.click('#jornada-leer'); await pg.waitForFunction(() => /A medias/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  await tarjeta(pg, 'A', '1').locator('.envio-linea', { hasText: 'Berta' }).locator('button:has-text("Descartar este envío")').click();
  await pg.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  const d = estadosPOST(w).at(-1); assert.deepStrictEqual([d.estado, d.sello, d.motivo], ['descartado', await s(1, 2), 'Descartado por la mesa de control']);
  bien('descartar un envío: lo descarta con su motivo y la mesa vuelve a estar resuelta');
  // ---- «suplantado»: alguien envió en nombre de otro; el motivo exacto «suplantado» es el que deja volver a enviar ----
  Object.assign(w.envios.get(`3|A|1|${await s(1, 2)}`), { estado: 'revision', motivo: 'falta_pareja' });   // como si esa persona hubiera enviado otra vez (o alguien en su nombre)
  await pg.click('#jornada-leer'); await pg.waitForFunction(() => /A medias/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  assert.strictEqual(await tarjeta(pg, 'A', '1').locator('button:has-text("Descartar: lo envió otra persona")').count() > 0, true, 'el panel ofrece descartar como suplantado');
  await tarjeta(pg, 'A', '1').locator('.envio-linea', { hasText: 'Berta' }).locator('button:has-text("Descartar: lo envió otra persona")').click();
  await pg.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  const sup = estadosPOST(w).at(-1); assert.deepStrictEqual([sup.estado, sup.sello, sup.motivo], ['descartado', await s(1, 2), 'suplantado']);
  bien('suplantado: el panel descarta con el motivo exacto «suplantado»');

  const w2 = W.crear(), r2 = await abrir(b, { w: w2, ...opciones() }), q = r2.pg;
  await elegir(q); await q.waitForSelector('#jornada-abrir'); await q.click('#jornada-abrir'); await q.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
  await enviar(w2, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(w2, { mesaN: '1', persona: P(2, 1), res: Y });
  await enviar(w2, { mesaN: '2', persona: P(3, 1), res: NO }); await enviar(w2, { mesaN: '2', persona: P(4, 1), res: NO });
  await q.click('#jornada-leer'); await q.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|1"]') || {}).innerText || ''));
  await tarjeta(q, 'A', '1').locator('button:has-text("Escribir el mío")').click();
  await q.selectOption('#mio-partidas', '2-0'); await q.fill('#mio-izq', '600'); await q.fill('#mio-dcha', '410');
  const MAL = 'Resultado incorrecto. La pareja ganadora puede tener de 300 a 899 tantos y la que pierde de 0 a 898 tantos.';
  await q.fill('#mio-dcha', '900'); await q.click('#mio-guardar'); assert.strictEqual(await q.textContent('#jornada-mensaje'), MAL, 'tantos que no valen no se aceptan');
  await q.fill('#mio-izq', '299'); await q.fill('#mio-dcha', '10'); await q.click('#mio-guardar'); assert.strictEqual(await q.textContent('#jornada-mensaje'), MAL, 'quien gana, menos de 300: tampoco en el panel');
  await q.selectOption('#mio-partidas', '1-2'); await q.fill('#mio-izq', '10'); await q.fill('#mio-dcha', '299'); await q.click('#mio-guardar'); assert.strictEqual(await q.textContent('#jornada-mensaje'), MAL, 'ni desde el lado derecho');
  await q.selectOption('#mio-partidas', '2-0'); await q.fill('#mio-izq', '600');
  assert.strictEqual(estadosPOST(w2).length, 0, 'sin hacer nada en el intermediario');
  await q.fill('#mio-dcha', '410'); await q.click('#mio-guardar'); await q.waitForSelector('#confirmar:not([hidden])'); await q.click('#confirmar-si');
  await q.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  const mios = estadosPOST(w2); assert.strictEqual(mios.length, 2); assert(mios.every((x) => x.estado === 'descartado' && x.motivo === 'Lo ha corregido la mesa de control'), JSON.stringify(mios));
  assert.strictEqual(w2.peticiones.filter((x) => x.metodo === 'POST' && /\/estado$/.test(x.ruta) && JSON.parse(x.cuerpo).estado === 'aceptado').length, 0, 'lo escrito a mano no se acepta en el intermediario: va al Excel');
  await tarjeta(q, 'A', '2').locator('button:has-text("Aceptar")').first().click();
  await q.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|2"]').innerText));
  assert.strictEqual(await q.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t0\t600\t410\t1\n' + M3, 'lo escrito a mano va al bloque; la mesa «no se ha jugado» no lleva línea');
  const nota = await q.textContent('#paso-excel'); assert(/Mesa 2 \(grupo A\): no se ha jugado, no lleva línea\. Márcalo a mano en la columna H\./.test(nota), nota);
  assert(!(await q.$eval('#excel-bloque', (e) => e.textContent)).includes('NO DISPUTADO'));
  bien('escribir el mío: valida los tantos, pide confirmación, descarta los envíos con «Lo ha corregido la mesa de control» sin aceptar nada en el intermediario y va al bloque; «no se ha jugado» no inventa texto: avisa de marcar NO DISPUTADO a mano');
  await r2.cerrar();

  // ---- dejar pendiente no toca nada ----
  await enviar(w, { mesaN: '1', persona: P(2, 1), res: NO }); await pg.click('#jornada-leer'); await pg.waitForFunction(() => /A medias/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
  assert.strictEqual(await tarjeta(pg, 'A', '1').locator('button:has-text("Dejar pendiente")').count(), 1);
  { const c = w.peticiones.length; await tarjeta(pg, 'A', '1').locator('button:has-text("Dejar pendiente")').click(); assert.strictEqual(w.peticiones.length, c, 'dejar pendiente no manda nada'); assert(/Pendiente/.test(await texto(tarjeta(pg, 'A', '1')))); }
  bien('dejar pendiente: no manda nada al intermediario y la mesa queda marcada');

  // ---- cerrar y reabrir la jornada; actualizar la lista ----
  assert(/Actualizar la lista de mesas/.test(await pg.textContent('#jornada-abrir')), 'abierta: el botón actualiza la lista');
  const putAntes = w.peticiones.filter((x) => x.metodo === 'PUT').length; await pg.click('#jornada-abrir');
  await pg.waitForTimeout(300); assert.strictEqual(w.peticiones.filter((x) => x.metodo === 'PUT').length, putAntes + 1, 'actualizar la lista vuelve a mandar las mesas');
  await pg.click('#jornada-cerrar'); await pg.waitForSelector('#confirmar:not([hidden])'); assert(/jugadores ya no podrán enviar/i.test(await pg.textContent('#confirmar-texto')) && /Reabrir los envíos/.test(await pg.textContent('#confirmar-texto')), await pg.textContent('#confirmar-texto'));
  await pg.click('#confirmar-si'); await pg.waitForFunction(() => /Última comprobación/.test(document.querySelector('#confirmar-texto').textContent)); await pg.click('#confirmar-si'); await pg.waitForSelector('#jornada-estado:has-text("cerrada")');
  assert.strictEqual(w.jornadas.get(3).cerrada, true); assert(/Reabrir/.test(await pg.textContent('#jornada-cerrar')), 'cerrada: se puede reabrir'); assert(await pg.isHidden('#jornada-abrir'), 'cerrada no se cambia la lista');
  await pg.click('#jornada-cerrar'); await pg.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")'); assert.strictEqual(w.jornadas.get(3).cerrada, false);
  bien('jornada: actualizar la lista de mesas, cerrar (avisa de que los jugadores ya no podrán enviar) y reabrir');

  // ---- anteriores: solo lectura ----
  await pg.selectOption('#jornada-num', '2'); await pg.waitForSelector('#jornada-estado:has-text("jornada 2")');
  assert(await pg.isHidden('#jornada-abrir') && await pg.isHidden('#jornada-cerrar'), 'una anterior no se abre ni se cierra');
  assert(/anterior/i.test(await pg.textContent('#jornada-estado')) && /solo/i.test(await pg.textContent('#jornada-estado')), await pg.textContent('#jornada-estado'));
  assert(/no se abrieron|no hay envíos/i.test(await pg.textContent('#jornada-estado') + await pg.textContent('#mesas-lista')));
  const inicial = w.peticiones.filter((x) => x.metodo !== 'GET').length;
  await pg.selectOption('#jornada-num', '3'); await pg.selectOption('#jornada-num', '2');
  assert.strictEqual(w.peticiones.filter((x) => x.metodo !== 'GET').length, inicial, 'ver una anterior solo lee');
  assert.strictEqual(await pg.locator('#mesas-lista button').count(), 0, 'una anterior no ofrece ninguna acción');
  bien('«Anteriores»: la jornada 2 se ve solo para leer: ni abrir, ni cerrar ni acciones, y verla no manda nada');

  // ---- cerrar el campeonato: doble confirmación ----
  await pg.selectOption('#jornada-num', '3');
  const cierres = () => w.peticiones.filter((x) => x.metodo === 'POST' && x.ruta.endsWith('/cierre') && !/\/j\//.test(x.ruta));
  await pg.click('#plegar-cierre > summary'); await pg.click('#cierre-abrir'); await pg.waitForSelector('#confirmar:not([hidden])'); await pg.click('#confirmar-no'); assert.strictEqual(cierres().length, 0);
  await pg.click('#cierre-abrir'); await pg.click('#confirmar-si');
  await pg.waitForSelector('#confirmar-escribir:visible'); assert(await pg.isDisabled('#confirmar-si'), 'la segunda confirmación pide escribir una palabra'); assert.strictEqual(cierres().length, 0);
  await pg.click('#confirmar-no'); assert.strictEqual(cierres().length, 0, 'decir que no en la segunda tampoco cierra');
  await pg.click('#cierre-abrir'); await pg.click('#confirmar-si'); await pg.fill('#confirmar-escribir', 'CERRAR'); await pg.click('#confirmar-si');
  await pg.waitForSelector('#cierre-estado:has-text("cerrado")'); assert.strictEqual(cierres().length, 1); assert.deepStrictEqual(JSON.parse(cierres()[0].cuerpo), { cerrado: true }); assert.strictEqual(w.cerradoCampeonato, true);
  assert(/borra|60 días/.test(await pg.textContent('#cierre-aviso')), 'el texto de antes de cerrar dice qué pasa');
  bien('cerrar el campeonato: doble confirmación (la segunda pide escribir CERRAR), «No» en cualquiera de las dos no manda nada y el aviso dice qué pasa');

  // ---- M1: el jugador reenvía entre la lectura y el clic ----
  const pagina = async (extra = {}) => {
    const w = W.crear(), r = await abrir(b, { w, ...opciones(), ...extra }), pg = r.pg;
    await elegir(pg); await pg.waitForSelector('#jornada-abrir'); await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
    return { w, r, pg };
  };
  const Y2 = 'J|2-0|500-300';
  const hayEnTarjeta = (pg, g, m, re) => pg.waitForFunction(([x, src]) => new RegExp(src).test((document.querySelector(`.mesa-card[data-mesa="${x}"]`) || {}).innerText || ''), [`${g}|${m}`, re.source]);
  const leerOtraVez = async (pg) => { await pg.click('#jornada-leer'); await pg.waitForTimeout(300); };
  {
    const { w: w5, r: r5, pg: p5 } = await pagina();
    await enviar(w5, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w5, { mesaN: '2', persona: P(4, 1), res: Y });
    await p5.click('#jornada-leer'); await p5.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|2"]') || {}).innerText || ''));
    await enviar(w5, { mesaN: '2', persona: P(3, 1), res: Y2 });      // Eva cambia su envío después de que la mesa de control lo leyera
    const antes = estadosPOST(w5).length;
    await tarjeta(p5, 'A', '2').locator('.envio-linea', { hasText: 'Eva' }).locator('button:has-text("Aceptar este envío")').click();
    await p5.waitForSelector('#jornada-mensaje.malo:has-text("no es lo que viste")');
    assert(/no se ha aceptado lo nuevo/.test(await p5.textContent('#jornada-mensaje')), await p5.textContent('#jornada-mensaje'));
    const m = await texto(tarjeta(p5, 'A', '2'));
    assert(/Viste/.test(m) && /no se ha aceptado lo nuevo/.test(m) && /no entra en el bloque del Excel/.test(m) && /Escribir el mío/.test(m) && /desaparece/.test(m), m);
    assert(/500-300/.test(m), 'el envío nuevo de Eva está a la vista: ' + m);
    assert(await p5.$eval('.mesa-card[data-mesa="A|2"] .aviso-cambio', (e) => e.classList.contains('malo')), 'el aviso va en rojo');
    assert.strictEqual(await p5.$eval('#excel-bloque', (e) => e.textContent), M3, 'la mesa cuyo resultado cambió no entra en el bloque');
    assert(/Sin resultado: mesa 1 \(grupo A\), mesa 2 \(grupo A\)\./.test(await p5.textContent('#excel-notas')), await p5.textContent('#excel-notas'));
    const eva = await selloDe(P(3, 1)), gema = await selloDe(P(4, 1));
    assert.notStrictEqual(w5.envios.get(`3|A|2|${eva}`).estado, 'aceptado', 'el intermediario NO acepta el envío nuevo de Eva');
    assert.notStrictEqual(w5.envios.get(`3|A|2|${gema}`).estado, 'descartado', 'ni descarta el otro');
    const intentos = estadosPOST(w5).slice(antes); assert.deepStrictEqual(intentos.map((x) => x.estado), ['aceptado'], 'se intentó aceptar y, al decir «cambiado», no se manda nada más (ningún descarte)');
    assert(Number.isInteger(intentos[0].visto), 'la aceptación lleva lo que se vio: ' + JSON.stringify(intentos[0]));
    await leerOtraVez(p5);
    assert(/no se ha aceptado lo nuevo/.test(await texto(tarjeta(p5, 'A', '2'))), 'al volver a leer el aviso sigue (está en la memoria de la página)');
    assert.strictEqual(await p5.$eval('#excel-bloque', (e) => e.textContent), M3);
    // Recargar la página (una página nueva sobre el mismo intermediario: el aviso, que vivía en la memoria, se va): la mesa NO está aceptada y no entra en el bloque (antes entraba con el resultado nuevo).
    await r5.cerrar();
    const r5b = await abrir(b, { w: w5, ...opciones() }), q5 = r5b.pg; await elegir(q5); await q5.waitForSelector('.mesa-card[data-mesa="A|2"]');
    const tras = await texto(tarjeta(q5, 'A', '2'));
    assert(!/Aceptada/.test(tras) && /500-300/.test(tras) && /no están de acuerdo/.test(tras), 'tras recargar la mesa sigue sin aceptar y con el envío nuevo a la vista: ' + tras);
    assert.strictEqual(await q5.$eval('#excel-bloque', (e) => e.textContent), M3, 'tras recargar tampoco entra en el bloque');
    assert.strictEqual(await q5.locator('.aviso-cambio').count(), 0, 'el aviso era de la memoria de la página');
    await tarjeta(q5, 'A', '2').locator('button:has-text("Escribir el mío")').click();   // una salida: escribirlo la mesa de control
    await q5.selectOption('#mio-partidas', '2-0'); await q5.fill('#mio-izq', '500'); await q5.fill('#mio-dcha', '300'); await q5.click('#mio-guardar'); await q5.click('#confirmar-si');
    await q5.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|2"]').innerText));
    assert.strictEqual(await q5.$eval('#excel-bloque', (e) => e.textContent), '3\t2\t0\t500\t300\t2\n' + M3, 'escrito a mano vale aunque lo aceptado hubiera cambiado');
    assert.strictEqual(await q5.locator('.aviso-cambio').count(), 0);
    await r5b.cerrar();
  }
  bien('M1 · aceptar un envío que el jugador cambió después de leerlo: el intermediario no lo acepta (409 «cambiado») y el panel no manda nada más; aviso en rojo; la mesa queda con el envío nuevo a la vista; tras recargar sigue sin aceptar y fuera del bloque P.k; «Escribir el mío» lo resuelve');
  {
    // Otra vez, pero con la reclamación posterior: el aceptado ya NO se pisa. Segunda capa (PR #24): con un intermediario que NO compara lo visto, se acepta lo nuevo y el panel lo detecta al releer.
    const { w: w5, r: r5, pg: p5 } = await pagina();
    w5.sinComprobarVisto = true;
    await enviar(w5, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w5, { mesaN: '2', persona: P(4, 1), res: Y });
    await p5.click('#jornada-leer'); await p5.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|2"]') || {}).innerText || ''));
    await enviar(w5, { mesaN: '2', persona: P(3, 1), res: Y2 });
    await tarjeta(p5, 'A', '2').locator('.envio-linea', { hasText: 'Eva' }).locator('button:has-text("Aceptar este envío")').click();
    await p5.waitForSelector('#jornada-mensaje.malo:has-text("no es lo que viste")');
    const m = await texto(tarjeta(p5, 'A', '2'));
    assert(/Viste/.test(m) && /Ahora la mesa tiene/.test(m) && /no entra en el bloque del Excel/.test(m) && /Escribir el mío/.test(m) && /desaparece/.test(m), m);
    assert.strictEqual(await p5.$eval('#excel-bloque', (e) => e.textContent), M3, 'la mesa cuyo resultado cambió no entra en el bloque');
    const eva = await selloDe(P(3, 1)); assert.strictEqual(w5.envios.get(`3|A|2|${eva}`).estado, 'aceptado', 'con un intermediario que no compara, queda aceptado el envío nuevo');
    await leerOtraVez(p5); assert(/Ahora la mesa tiene/.test(await texto(tarjeta(p5, 'A', '2'))), 'al volver a leer el aviso sigue');
    await r5.cerrar();
  }
  bien('M1 · segunda capa (PR #24) intacta: si el intermediario aceptara algo distinto de lo visto, el panel lo detecta al releer, avisa en rojo y la mesa no entra en el bloque P.k');
  {
    const { w: w6, r: r6, pg: p6 } = await pagina();
    for (const [mesaN, a, c] of [['1', P(1, 1), P(2, 1)], ['2', P(3, 1), P(4, 1)]]) { await enviar(w6, { mesaN, persona: a, res: X }); await enviar(w6, { mesaN, persona: c, res: X }); }
    await p6.click('#jornada-leer'); await p6.waitForFunction(() => /\(2\)/.test(document.querySelector('#aceptar-coinciden').textContent));
    await enviar(w6, { mesaN: '1', persona: P(1, 1), res: Y });      // en la mesa 1, un jugador cambia su envío antes del clic
    const antes = estadosPOST(w6).length;
    await p6.click('#aceptar-coinciden');
    await p6.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|2"]').innerText));
    await p6.waitForSelector('#jornada-mensaje.malo:has-text("no es lo que viste")');
    assert(/grupo A, mesa 1/.test(await p6.textContent('#jornada-mensaje')) && !/mesa 2/.test(await p6.textContent('#jornada-mensaje')), await p6.textContent('#jornada-mensaje'));
    assert.strictEqual(await p6.$eval('#excel-bloque', (e) => e.textContent), '3\t2\t1\t640\t590\t2\n' + M3, 'solo entra la mesa que no cambió');
    assert.strictEqual(await p6.locator('.mesa-card[data-mesa="A|1"] .aviso-cambio').count(), 1); assert.strictEqual(await p6.locator('.mesa-card[data-mesa="A|2"] .aviso-cambio').count(), 0);
    const mesa1 = estadosPOST(w6).slice(antes).filter((x) => x.mesa === '1'); assert.strictEqual(mesa1.length, 1, 'en la mesa que cambió solo se intenta el primer paso: ' + JSON.stringify(mesa1));
    assert(!/Aceptada/.test(await texto(tarjeta(p6, 'A', '1'))), 'la mesa que cambió no queda aceptada'); assert(/Los jugadores|no están de acuerdo|Las dos parejas/.test(await texto(tarjeta(p6, 'A', '1'))));
    for (const [mesaN, per] of [['1', P(1, 1)], ['1', P(2, 1)]]) assert.notStrictEqual(w6.envios.get(`3|A|${mesaN}|${await selloDe(per)}`).estado, 'aceptado', 'ningún envío de la mesa 1 queda aceptado');
    await r6.cerrar();
  }
  bien('M1 · «Aceptar todas las que coinciden»: si una mesa cambió entre la lectura y el clic, solo falla esa (no se acepta ni uno de sus envíos, aviso en rojo, fuera del bloque); las demás se aceptan y entran');
  {
    // el descarte que acompaña a «aceptar uno» también comprueba lo visto: si el OTRO jugador cambia, el aceptado queda y el cambio se ve; nada más se toca
    const { w: w7, r: r7, pg: p7 } = await pagina();
    await enviar(w7, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w7, { mesaN: '2', persona: P(4, 1), res: Y });
    await p7.click('#jornada-leer'); await p7.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|2"]') || {}).innerText || ''));
    await enviar(w7, { mesaN: '2', persona: P(4, 1), res: Y2 });      // Gema, la que se iba a descartar, cambia
    await tarjeta(p7, 'A', '2').locator('.envio-linea', { hasText: 'Eva' }).locator('button:has-text("Aceptar este envío")').click();
    await p7.waitForSelector('#jornada-mensaje.malo:has-text("mientras tanto")');
    assert(/1 de 2/.test(await p7.textContent('#jornada-mensaje')), await p7.textContent('#jornada-mensaje'));
    const eva = await selloDe(P(3, 1)), gema = await selloDe(P(4, 1));
    assert.strictEqual(w7.envios.get(`3|A|2|${eva}`).estado, 'aceptado', 'lo que se vio de Eva sí se aceptó');
    assert.notStrictEqual(w7.envios.get(`3|A|2|${gema}`).estado, 'descartado', 'lo nuevo de Gema no se descartó sin verlo');
    const m = await texto(tarjeta(p7, 'A', '2')); assert(/A medias/.test(m) && /500-300/.test(m), m);
    assert.strictEqual(await p7.$eval('#excel-bloque', (e) => e.textContent), M3, 'una mesa a medias no entra en el bloque');
    await r7.cerrar();
  }
  bien('M1 · «aceptar uno» con el otro jugador cambiado: el aceptado queda, lo nuevo del otro no se descarta, la mesa se ve «a medias» con el envío nuevo y no entra en el bloque');
  {
    const { w: w7, r: r7, pg: p7 } = await pagina();
    await enviar(w7, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(w7, { mesaN: '1', persona: P(2, 1), res: Y });
    await p7.click('#jornada-leer'); await p7.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|1"]') || {}).innerText || ''));
    await tarjeta(p7, 'A', '1').locator('button:has-text("Escribir el mío")').click();
    await p7.selectOption('#mio-partidas', '2-0'); await p7.fill('#mio-izq', '600'); await p7.fill('#mio-dcha', '410'); await p7.click('#mio-guardar'); await p7.waitForSelector('#confirmar:not([hidden])');
    for (const res of [Y2, Y, Y2]) await enviar(w7, { mesaN: '1', persona: P(2, 1), res });   // mientras se confirma, un jugador reenvía sin parar
    await enviar(w7, { mesaN: '1', persona: P(1, 1), res: Y2 });
    const antesMio = estadosPOST(w7).length;
    await p7.click('#confirmar-si');
    await p7.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
    const mio7 = estadosPOST(w7).slice(antesMio);
    assert.strictEqual(mio7.length, 2, 'un descarte por cada envío leído: ' + JSON.stringify(mio7)); assert(mio7.every((x) => x.estado === 'descartado' && !('visto' in x)), 'H3: los descartes de «Escribir el mío» van sin «visto»: ' + JSON.stringify(mio7));
    assert(!/mientras tanto|no es lo que viste/.test(await p7.textContent('#jornada-mensaje')), 'ningún aviso de «cambiado»: ' + await p7.textContent('#jornada-mensaje'));
    assert.strictEqual(await p7.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t0\t600\t410\t1\n' + M3, 'lo escrito a mano manda y va al bloque');
    for (const per of [P(1, 1), P(2, 1)]) assert.strictEqual(w7.envios.get(`3|A|1|${await selloDe(per)}`).estado, 'descartado', 'también se descarta lo que el jugador reenvió después de la lectura');
    assert.strictEqual(w7.peticiones.filter((x) => x.metodo === 'POST' && /\/estado$/.test(x.ruta) && JSON.parse(x.cuerpo).estado === 'aceptado').length, 0, 'no se acepta nada');
    await r7.cerrar();
  }
  bien('H3 · «Escribir el mío» con reenvíos sin parar: los descartes van sin «visto», no dan «cambiado», lo escrito a mano entra en el bloque y todos los envíos quedan descartados (aceptar sigue parándose con 409, ver las pruebas M1 de arriba)');
  {
    // dos pestañas: la primera acepta, la segunda (con la lectura vieja) recibe «cambiado», relee y ve la mesa aceptada con lo mismo que vio: no hay nada que avisar y entra en el bloque
    const w = W.crear(), r1 = await abrir(b, { w, ...opciones() }), r2 = await abrir(b, { w, ...opciones() });
    await elegir(r1.pg); await r1.pg.waitForSelector('#jornada-abrir'); await r1.pg.click('#jornada-abrir'); await r1.pg.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
    await enviar(w, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(w, { mesaN: '1', persona: P(2, 1), res: X });
    await elegir(r2.pg); await r2.pg.waitForSelector('#jornada-leer'); await r2.pg.click('#jornada-leer'); await hayEnTarjeta(r2.pg, 'A', 1, /Coinciden/);
    await r1.pg.click('#jornada-leer'); await hayEnTarjeta(r1.pg, 'A', 1, /Coinciden/);
    await tarjeta(r1.pg, 'A', '1').locator('button:has-text("Aceptar")').first().click(); await hayEnTarjeta(r1.pg, 'A', 1, /Aceptada/);
    await tarjeta(r2.pg, 'A', '1').locator('button:has-text("Aceptar")').first().click();
    await r2.pg.waitForSelector('#jornada-mensaje:has-text("Hecho")'); await hayEnTarjeta(r2.pg, 'A', 1, /Aceptada/);
    assert.strictEqual(await r2.pg.locator('.aviso-cambio').count(), 0, 'nada que avisar: es lo que vio');
    assert.strictEqual(await r2.pg.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t1\t640\t590\t1\n' + M3);
    await r1.cerrar(); await r2.cerrar();
  }
  bien('M1 · dos pestañas: si la otra ya aceptó lo mismo que se vio, el «cambiado» no asusta: la mesa sale aceptada, sin aviso y en el bloque');

  // ---- M2: la jornada va dentro del plan y mientras se trabaja nada se puede tocar ----
  const bloqueados = (p) => p.evaluate(() => [...document.querySelectorAll('#jornada-num, #jornada-abrir, #jornada-cerrar, #jornada-leer, #aceptar-coinciden, #cierre-abrir, #mesas-lista button')].filter((x) => !x.disabled).map((x) => x.id || x.textContent.trim()));
  const cambiarJornada = (p, n) => p.evaluate((v) => { const sel = document.querySelector('#jornada-num'); sel.value = v; sel.dispatchEvent(new Event('change')); }, n);
  const sinTrabajo = (p) => p.waitForFunction(() => !document.querySelector('#jornada-num').disabled);
  {
    const { w: w7, r: r7, pg: p7 } = await pagina();
    for (const [mesaN, a, c] of [['1', P(1, 1), P(2, 1)], ['2', P(3, 1), P(4, 1)]]) { await enviar(w7, { mesaN, persona: a, res: X }); await enviar(w7, { mesaN, persona: c, res: X }); }
    await p7.click('#jornada-leer'); await p7.waitForFunction(() => /\(2\)/.test(document.querySelector('#aceptar-coinciden').textContent));
    w7.tarda = 250; const antes = w7.peticiones.length;
    await p7.click('#aceptar-coinciden'); await p7.waitForFunction(() => document.querySelector('#jornada-num').disabled);
    assert.deepStrictEqual(await bloqueados(p7), [], 'mientras trabaja: el selector de jornada y todos los botones, desactivados');
    await cambiarJornada(p7, '2');                                       // a la fuerza, como si el selector no estuviera desactivado
    await sinTrabajo(p7); w7.tarda = 0;
    const rutas = w7.peticiones.slice(antes).filter((x) => x.metodo === 'POST').map((x) => x.ruta);
    assert.strictEqual(rutas.length, 4, rutas.join()); assert(rutas.every((x) => /\/j\/3\/estado$/.test(x)), 'todo a la jornada 3, ni una a la 2: ' + rutas.join());
    assert.strictEqual(await p7.$eval('#jornada-num', (e) => e.value), '3', 'el selector sigue en la jornada que se está viendo');
    assert.strictEqual(await p7.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t1\t640\t590\t1\n3\t2\t1\t640\t590\t2\n' + M3);
    await r7.cerrar();
  }
  bien('M2 · cambiar de jornada a mitad de «Aceptar todas»: el selector y los botones están desactivados mientras se trabaja, un cambio a la fuerza se ignora y todo va a la jornada del plan');
  {
    const { w: w8, r: r8, pg: p8 } = await pagina();
    await enviar(w8, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(w8, { mesaN: '1', persona: P(2, 1), res: Y });
    await p8.click('#jornada-leer'); await p8.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|1"]') || {}).innerText || ''));
    await tarjeta(p8, 'A', '1').locator('button:has-text("Escribir el mío")').click();
    await p8.selectOption('#mio-partidas', '2-0'); await p8.fill('#mio-izq', '600'); await p8.fill('#mio-dcha', '410'); await p8.click('#mio-guardar');
    await p8.waitForSelector('#confirmar:not([hidden])');
    assert.deepStrictEqual(await bloqueados(p8), [], 'con el cuadro de confirmación abierto también está todo desactivado');
    await cambiarJornada(p8, '2'); assert.strictEqual(await p8.$eval('#jornada-num', (e) => e.value), '3', 'un cambio a la fuerza se deshace');
    await p8.click('#confirmar-si'); await sinTrabajo(p8);
    await p8.waitForFunction(() => /Escrito a mano/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
    assert.strictEqual(await p8.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t0\t600\t410\t1\n' + M3, 'lo escrito a mano va a la jornada 3');
    assert(estadosPOST(w8).every((x) => x.estado === 'descartado') && w8.peticiones.filter((x) => x.metodo === 'POST').every((x) => /\/j\/3\/estado$/.test(x.ruta)));
    await p8.selectOption('#jornada-num', '2'); await p8.waitForSelector('#jornada-estado:has-text("jornada 2")');
    assert.strictEqual(await p8.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t1\t600\t500\t1\n3\t2\t1\t600\t500\t2\n' + M3, 'la jornada 2 lleva lo suyo publicado, no lo escrito en la 3'); await p8.selectOption('#jornada-num', '3');
    await p8.waitForSelector('#excel-bloque:not([hidden])'); assert.strictEqual(await p8.$eval('#excel-bloque', (e) => e.textContent), '1\t2\t0\t600\t410\t1\n' + M3);
    await r8.cerrar();
  }
  bien('M2 · «Escribir el mío» con otra jornada elegida a media acción: el selector está desactivado también con la confirmación abierta, y lo escrito queda en la jornada del plan');
  {
    const { w: w9, r: r9, pg: p9 } = await pagina();
    await enviar(w9, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w9, { mesaN: '2', persona: P(4, 1), res: Y });
    await p9.click('#jornada-leer'); await p9.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|2"]') || {}).innerText || ''));
    w9.tarda = 250; const antes = w9.peticiones.length;
    await p9.evaluate(() => { const bs = [...document.querySelectorAll('.mesa-card[data-mesa="A|2"] button')].filter((x) => /Aceptar este envío/.test(x.textContent)); bs[0].click(); bs[1].click(); });
    await p9.evaluate(() => { const b2 = [...document.querySelectorAll('.mesa-card[data-mesa="A|2"] button')].filter((x) => /Aceptar este envío/.test(x.textContent))[1]; b2.disabled = false; b2.click(); });   // aunque alguien lo active a la fuerza
    await sinTrabajo(p9); w9.tarda = 0;
    const nuevos = w9.peticiones.slice(antes).filter((x) => x.metodo === 'POST').map((x) => JSON.parse(x.cuerpo));
    assert.deepStrictEqual(nuevos.map((x) => x.estado), ['aceptado', 'descartado'], 'un solo plan: se acepta uno y se descarta el otro, no se aceptan los dos');
    const gema = await selloDe(P(4, 1)); assert.strictEqual(w9.envios.get(`3|A|2|${gema}`).estado, 'descartado');
    await r9.cerrar();
  }
  bien('M2 · dos clics seguidos en «Aceptar este envío» de dos jugadores: solo corre el primero (el segundo botón está desactivado y, aunque se active a la fuerza, no hace nada)');
  {
    // la jornada 2 de esta prueba tiene mesas pendientes con dos parejas: si se pudiera abrir, habría una lista que mandar
    const pendiente2 = { ...docJornada(3), jornada: { ...docJornada(3).jornada, numero: 2 } };
    const { w: w10, r: r10, pg: p10 } = await pagina({ jornadas: { 1: docJornada(1), 2: pendiente2, 3: docJornada(3) } });
    await enviar(w10, { j: 2, mesaN: '1', persona: P(1, 1), res: X }); await enviar(w10, { j: 2, mesaN: '1', persona: P(2, 1), res: X });
    await p10.selectOption('#jornada-num', '2'); await p10.waitForSelector('#jornada-estado:has-text("jornada 2")');
    assert(await p10.isHidden('#aceptar-coinciden'), 'una anterior no ofrece aceptar'); const antes = w10.peticiones.length;
    for (const id of ['#aceptar-coinciden', '#jornada-abrir', '#jornada-cerrar']) {   // botones ocultos, pulsados a la fuerza y de uno en uno
      await p10.evaluate((x) => document.querySelector(x).click(), id); await p10.waitForTimeout(300);
      assert.deepStrictEqual(w10.peticiones.slice(antes).filter((x) => x.metodo !== 'GET'), [], 'una jornada anterior no recibe nunca escrituras (' + id + ')');
      assert(await p10.isHidden('#confirmar'), 'ni siquiera pide confirmar (' + id + ')');
    }
    await r10.cerrar();
  }
  bien('M2 · una jornada anterior (solo lectura) no recibe nunca escrituras, ni pulsando a la fuerza los botones ocultos');

  // ---- delegación: dos envíos iguales de la MISMA pareja (los dos «delegado») coinciden con un aviso visible y no entran en «Aceptar todas» ----
  {
    const { w: w8, r: r8, pg: p8 } = await pagina();
    await enviar(w8, { mesaN: '1', persona: P(1, 1), res: X, delegado: true }); await enviar(w8, { mesaN: '1', persona: P(1, 2), res: X, delegado: true });   // la pareja 1 envía por las dos
    await enviar(w8, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w8, { mesaN: '2', persona: P(4, 1), res: X });                                      // la mesa 2, una por pareja
    await p8.click('#jornada-leer'); await p8.waitForFunction(() => /\(1\)/.test(document.querySelector('#aceptar-coinciden').textContent));
    const t1 = await texto(tarjeta(p8, 'A', '1'));
    assert(/Coinciden/.test(t1) && /los dos envíos son de la misma pareja/.test(t1) && /confírmalo con ellos antes de aceptar/.test(t1), t1);
    assert.strictEqual(await tarjeta(p8, 'A', '1').locator('.aviso-delegado.malo').count(), 1, 'el aviso se ve como aviso');
    assert.strictEqual(await tarjeta(p8, 'A', '2').locator('.aviso-delegado').count(), 0, 'una mesa normal no lo lleva');
    assert(/\(1\)/.test(await p8.textContent('#aceptar-coinciden')), 'solo la mesa normal entra en «Aceptar todas las que coinciden»');
    // sin la casilla, dos envíos iguales de la misma pareja no coinciden: falta la otra pareja
    await enviar(w8, { mesaN: '1', persona: P(1, 1), res: X, delegado: false }); await enviar(w8, { mesaN: '1', persona: P(1, 2), res: X, delegado: false });
    await p8.click('#jornada-leer'); await p8.waitForFunction(() => !/los dos envíos son de la misma pareja/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
    assert(/Solo una pareja ha enviado el resultado/.test(await texto(tarjeta(p8, 'A', '1'))), await texto(tarjeta(p8, 'A', '1')));
    await sinCortes320(p8, 'aviso de delegación'); await r8.cerrar();
  }
  bien('delegación: dos envíos iguales de la misma pareja con «delegado» coinciden con un aviso visible (confirmarlo con ellos) y no entran en «Aceptar todas»; sin «delegado», solo ha enviado una pareja; a 320 px sin cortes');

  // ---- una sola tabla, con todo, ordenada por número de mesa (A y B juntos): publicado, si no escrito a mano, si no aceptado ----
  {
    const emp = Z.empJornada(), pubA1 = { ...emp[0], estado: 'jugada', p_izq: 2, p_dcha: 1, t_izq: 640, t_dcha: 590 }, pend3 = { ...emp[2], grupo: 'B', mesa_grupo: 1, estado: 'pendiente', p_izq: null, p_dcha: null, t_izq: null, t_dcha: null };
    const doc3 = { ...docJornada(3), emparejamientos: [pend3, emp[1], pubA1, emp[3]] };   // la web las trae desordenadas: 3 (grupo B), 2 y 1
    const w9 = W.crear(), r9 = await abrir(b, { w: w9, ...opciones(), jornadas: { 1: docJornada(1), 2: docJornada(2), 3: doc3 } }), p9 = r9.pg;
    for (const [g, n, a_, b_, res] of [['B', '1', P(5, 1), P(6, 1), X], ['A', '2', P(3, 1), P(4, 1), X], ['A', '1', P(1, 1), P(2, 1), Y]])
      for (const persona of [a_, b_]) await enviar(w9, { grupo: g, mesaN: n, persona, res, estado: 'aceptado' });
    await elegir(p9); await p9.waitForSelector('.mesa-card[data-mesa="B|1"]:has-text("Aceptada")');
    const peticiones = w9.peticiones.length, bloque = () => p9.locator('#excel-bloque').textContent();
    assert.strictEqual(await bloque(), '1\t2\t1\t640\t590\t1\n3\t2\t1\t640\t590\t2\n5\t2\t1\t640\t590\t3\n', 'por número de mesa; la publicada lleva lo publicado, las demás lo aceptado');
    assert.strictEqual(await p9.getByRole('button', { name: /Ver todas|tabla de siempre/ }).count(), 0, 'no hay dos tablas');
    assert.deepStrictEqual(await p9.$$eval('#excel-bloque span', (s) => s.map((x) => x.className)), ['linea-publicada linea-distinta']);
    const notas = await texto(p9.locator('#excel-notas'));
    assert(/Mesa 1 \(grupo A\): ya publicada y NO coincide/.test(notas) && /Publicado: «Inventada-Imaginaria \(1\) gana 2-1/.test(notas) && /En los envíos: «Inventada-Imaginaria \(1\) gana 2-0/.test(notas), notas);
    assert(/Ya publicadas en la web: mesa 1 \(grupo A\)\./.test(notas), notas);
    const intro = await texto(p9.locator('#excel-intro'));
    assert(/desde la celda B7, encima de lo que haya/.test(intro) && !/primera fila libre\. Cada/.test(intro), intro);
    const aviso = await texto(p9.locator('#excel-aviso'));
    assert(/todavía no están en la web/.test(aviso) && /NO DISPUTADO marcado en la columna H/.test(aviso) && /cambiar de fila/.test(aviso), aviso);
    assert(await p9.evaluate(() => !!(document.querySelector('#excel-aviso').compareDocumentPosition(document.querySelector('#excel-copiar')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'el aviso va antes del botón');
    await p9.click('#excel-copiar'); assert.strictEqual(await p9.evaluate(() => navigator.clipboard.readText()), await bloque(), 'se copia lo que se ve');
    await sinCortes320(p9, 'la tabla');
    assert.deepStrictEqual(w9.peticiones.slice(peticiones).filter((x) => x.metodo !== 'GET'), [], 'solo lectura: nada que no sea GET');
    await r9.cerrar();
  }
  bien('una sola tabla, por número de mesa (A y B): publicado antes que aceptado, con la marca y los dos valores, B7, el aviso antes de «Copiar», se copia lo que se ve y no sale nada que no sea GET');

  // ---- «Escribir el mío» guardado en este navegador (localStorage), por campeonato y jornada ----
  {
    const LS = `tumesa.mano.${T}.3`, OTRA = 'tumesa.mano.sp-otro-campeonato.3', linea2 = '3\t2\t1\t640\t590\t2\n';
    const w10 = W.crear(), r10 = await abrir(b, { w: w10, ...opciones(), ctxOp: { serviceWorkers: 'block' } }), p10 = r10.pg;
    const guardado = () => p10.evaluate((k) => localStorage.getItem(k), LS), poner = (k, v) => p10.evaluate(([a, c]) => localStorage.setItem(a, c), [k, v]);
    const bloque = () => p10.locator('#excel-bloque').textContent(), t2 = () => tarjeta(p10, 'A', '2');
    const recargar = async () => { await p10.reload(); await elegir(p10); await p10.waitForSelector('.mesa-card[data-mesa="A|2"]'); };
    const publicar = async (o) => { const emp = Z.empJornada(), doc = { ...docJornada(3), emparejamientos: [emp[0], { ...emp[1], estado: 'jugada', ...o }, emp[2], emp[3]] };
      await p10.route(`**/datos/_prueba/${T}/jornada_03.json*`, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Z.K.cifrar(Z.K.clavePrueba(), JSON.stringify(doc))) })); };
    await elegir(p10); await p10.waitForSelector('.mesa-card[data-mesa="A|2"]');
    await p10.click('#jornada-abrir'); await p10.waitForSelector('#jornada-estado:has-text("están abiertos")');
    await t2().getByRole('button', { name: 'Escribir el mío' }).click();
    await p10.selectOption('#mio-partidas', '2-1'); await p10.fill('#mio-izq', '640'); await p10.fill('#mio-dcha', '590'); await p10.click('#mio-guardar'); await p10.click('#confirmar-si');
    await p10.waitForSelector('.mesa-card[data-mesa="A|2"]:has-text("Escrito a mano")');
    assert.deepStrictEqual(JSON.parse(await guardado()), { 'A|2': 'J|2-1|640-590' }, 'solo grupo, mesa y resultado');
    await poner(OTRA, JSON.stringify({ 'A|1': 'J|2-0|600-410' }));
    await recargar();
    assert(/Escrito a mano: Soto-Mir \(3\) gana 2-1/.test(await texto(t2())), await texto(t2()));
    assert.strictEqual(await bloque(), linea2 + M3, 'al recargar vuelve a las líneas, y lo de otro campeonato no sale');
    assert(!/Escrito a mano/.test(await texto(tarjeta(p10, 'A', '1'))));
    bien('«Escribir el mío» se guarda (solo grupo, mesa y resultado) y al recargar vuelve a su mesa y a las líneas; lo de otro campeonato no se mezcla');

    for (const malo of ['{basura', '[1,2]', 'null', '"texto"']) { await poner(LS, malo); await recargar(); assert(!/Escrito a mano/.test(await texto(t2())), malo); }
    await poner(LS, JSON.stringify({ 'A|1': '<img src=x>', 'A|2': 'J|2-1|640-590', 'mesa rara': 'NO-JUGADA', 'A|3': 7 })); await recargar();
    assert(/Escrito a mano/.test(await texto(t2())) && !/Escrito a mano/.test(await texto(tarjeta(p10, 'A', '1'))) && !/Escrito a mano/.test(await texto(tarjeta(p10, 'A', '3'))));
    bien('dato dañado en el navegador: se ignora sin romper la página; de una mezcla solo vale lo bien formado');

    await publicar({ p_izq: 2, p_dcha: 0, t_izq: 600, t_dcha: 410 }); await recargar();
    assert(/Escrito a mano: Soto-Mir \(3\) gana 2-1/.test(await texto(t2())) && /Publicado en la web: «Soto-Mir \(3\) gana 2-0/.test(await texto(t2())), await texto(t2()));
    assert.strictEqual(await bloque(), '3\t2\t0\t600\t410\t2\n' + M3, 'distinto: en la línea va lo publicado');
    assert.strictEqual(await p10.locator('#excel-bloque span.linea-distinta').count(), 1);
    assert(/Escrito a mano en esta página: «Soto-Mir \(3\) gana 2-1/.test(await texto(p10.locator('#excel-notas'))));
    assert(await guardado(), 'publicado distinto: se conserva');
    await sinCortes320(p10, 'escrito a mano distinto de lo publicado');
    await t2().getByRole('button', { name: 'Quitar lo escrito a mano' }).click(); await p10.click('#confirmar-no'); assert(await guardado(), 'sin confirmar no se quita');
    await t2().getByRole('button', { name: 'Quitar lo escrito a mano' }).click(); await p10.click('#confirmar-si');
    await p10.waitForFunction((k) => !localStorage.getItem(k), LS); assert(!/Escrito a mano/.test(await texto(t2())));
    bien('publicado distinto: se conserva, se enseñan los dos valores, la línea lleva lo publicado y se puede quitar a mano');

    await poner(LS, JSON.stringify({ 'A|2': 'J|2-1|640-590' }));
    await publicar({ p_izq: 2, p_dcha: 1, t_izq: 640, t_dcha: 590 }); await recargar();
    assert.strictEqual(await guardado(), null, 'publicado igual: se borra'); assert(!/Escrito a mano/.test(await texto(t2())));
    assert.strictEqual(await p10.evaluate((k) => localStorage.getItem(k), OTRA), JSON.stringify({ 'A|1': 'J|2-0|600-410' }), 'lo del otro campeonato no se toca');
    bien('publicado igual que lo escrito: se borra esa mesa del navegador y lo de otros campeonatos sigue');

    // cerrar el campeonato: la confirmación dice lo que queda sin publicar y solo se borra después de confirmar
    await publicar({ estado: 'pendiente' });
    await poner(LS, JSON.stringify({ 'A|2': 'J|2-1|640-590' })); await recargar();
    await p10.click('#plegar-cierre > summary'); await p10.click('#cierre-abrir'); await p10.waitForSelector('#confirmar:not([hidden])');
    assert(/1 resultado escrito a mano en este navegador sin publicar: jornada 3, mesa 2 \(grupo A\)/.test(await texto(p10.locator('#confirmar-texto'))), await texto(p10.locator('#confirmar-texto')));
    await p10.click('#confirmar-no'); assert(await guardado(), 'sin confirmar no se borra');
    w10.fallarEn = (m, ruta) => m === 'POST' && /\/cierre$/.test(ruta);
    const cerrar = async () => { await p10.click('#cierre-abrir'); await p10.click('#confirmar-si'); await p10.fill('#confirmar-escribir', 'CERRAR'); await p10.click('#confirmar-si'); };
    await cerrar(); await p10.waitForFunction(() => document.querySelector('#cierre-estado').textContent); assert(await guardado(), 'si el cierre falla no se borra');
    w10.fallarEn = null; await p10.waitForSelector('#cierre-abrir:not([disabled])'); await cerrar(); await p10.waitForSelector('#cierre-estado:has-text("está cerrado")');
    assert.strictEqual(await guardado(), null); assert(await p10.evaluate((k) => localStorage.getItem(k), OTRA), 'solo lo de este campeonato');
    bien('cerrar el campeonato: la confirmación dice lo que queda sin publicar, y lo guardado se borra solo si se confirma y el cierre sale bien');
    await r10.cerrar();
  }
  {
    const bloqueado = () => { const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('tumesa.mano.')) throw new Error('bloqueado'); return s.call(this, k, v); }; };
    const w11 = W.crear(), r11 = await abrir(b, { w: w11, ...opciones(), alIniciar: bloqueado }), p11 = r11.pg;
    await elegir(p11); await p11.waitForSelector('.mesa-card[data-mesa="A|2"]');
    await tarjeta(p11, 'A', '2').getByRole('button', { name: 'Escribir el mío' }).click();
    await p11.selectOption('#mio-partidas', '2-1'); await p11.fill('#mio-izq', '640'); await p11.fill('#mio-dcha', '590'); await p11.click('#mio-guardar'); await p11.click('#confirmar-si');
    await p11.waitForSelector('.mesa-card[data-mesa="A|2"]:has-text("Este navegador no lo guarda: cópialo al Excel antes de recargar.")');
    assert.strictEqual(await p11.locator('#excel-bloque').textContent(), '3\t2\t1\t640\t590\t2\n' + M3);
    await r11.cerrar();
  }
  bien('almacenamiento bloqueado: se avisa junto al resultado y la línea sigue saliendo');

  // ---- número de pareja en los textos y quien gana siempre primero (también sus tantos); lo guardado y lo de copiar, igual ----
  {
    const w = W.crear(), r12 = await abrir(b, { w, ...opciones() }), pg = r12.pg; await elegir(pg); await pg.waitForSelector('#paso-jornada:not([hidden])');
    await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
    await enviar(w, { mesaN: '1', persona: P(1, 1), res: 'J|1-2|590-640' }); await enviar(w, { mesaN: '1', persona: P(2, 1), res: 'J|1-2|700-650' });
    await enviar(w, { mesaN: '2', persona: P(3, 1), res: 'J|0-2|400-600' }); await enviar(w, { mesaN: '2', persona: P(4, 1), res: X });
    await pg.click('#jornada-leer'); await pg.waitForFunction(() => /no están de acuerdo/.test((document.querySelector('.mesa-card[data-mesa="A|2"]') || {}).innerText || ''));
    const m1 = await texto(tarjeta(pg, 'A', '1')), m2 = await texto(tarjeta(pg, 'A', '2'));
    assert(m1.includes('Inventada-Imaginaria (1) contra Pérez-Gil (2)'), m1);
    assert(m1.includes('Pérez-Gil (2) gana 2-1 en partidas (640-590 en tantos)'), 'gana la derecha 1-2: ' + m1);
    assert(m1.includes('Pérez-Gil (2) gana 2-1 en partidas (650-700 en tantos)'), 'gana la derecha con menos tantos: ' + m1);
    assert(m2.includes('Ríos-Lara (4) gana 2-0 en partidas (600-400 en tantos)'), 'gana la derecha 0-2: ' + m2);
    assert(m2.includes('Soto-Mir (3) gana 2-1 en partidas (640-590 en tantos)'), 'gana la izquierda: ' + m2);
    assert(m1.includes('(Inventada-Imaginaria (1))') && m1.includes('(Pérez-Gil (2))'), 'quién ha enviado: ' + m1);
    await tarjeta(pg, 'A', '1').locator('button:has-text("Aceptar este envío")').first().click();
    await pg.waitForFunction(() => /Aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|1"]').innerText));
    assert((await tarjeta(pg, 'A', '1').locator('.mesa-corto').textContent()).startsWith('aceptada · 1-2, 590-640'), 'la línea corta sigue el orden de las parejas');
    assert.strictEqual(await pg.$eval('#excel-bloque', (e) => e.textContent), '1\t1\t2\t590\t640\t1\n' + M3, 'las líneas para copiar no cambian');
    await r12.cerrar();
    bien('número de pareja en la mesa, en las frases y en quién envía; quien gana va primero con sus tantos; la línea corta y lo de copiar al Excel no cambian');
  }
  // ---- nombres largos con número, y pareja sin nombre corto (el número no se repite), a 320 px en claro y en oscuro ----
  {
    const w = W.crear(), o = opciones();
    o.actual.participantes[0].corto = 'Fernández-Villaverde-Inventada-Etxeberriagaray'; o.actual.participantes[1].corto = 'Pareja 2';
    const r13 = await abrir(b, { w, ...o }), pg = r13.pg; await elegir(pg); await pg.waitForSelector('#paso-jornada:not([hidden])');
    await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("jornada 3 están abiertos")');
    await enviar(w, { mesaN: '1', persona: P(1, 1), res: 'J|1-2|590-640' }); await enviar(w, { mesaN: '1', persona: P(2, 1), res: 'J|1-2|590-640' });
    await pg.click('#jornada-leer'); await pg.waitForFunction(() => /Coinciden/.test((document.querySelector('.mesa-card[data-mesa="A|1"]') || {}).innerText || ''));
    const m1 = await texto(tarjeta(pg, 'A', '1'));
    assert(m1.includes('Etxeberriagaray (1) contra Pareja 2 ·') && m1.includes('Pareja 2 gana 2-1') && !m1.includes('Pareja 2 (2)'), m1);
    for (const colorScheme of ['light', 'dark']) { await pg.emulateMedia({ colorScheme }); await sinCortes320(pg, 'mesas con número, ' + colorScheme); }
    await r13.cerrar();
    bien('nombres largos con número a 320 px sin cortes, en claro y en oscuro; «Pareja 2» no repite el número');
  }

  assert(w.peticiones.every((x) => x.cab.authorization === 'Bearer ' + Z.TOKEN && !x.cab.cookie), 'solo con el token, sin cookies');
  await r.cerrar(); await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
