// envios.html con un campeonato de PAREJAS de los sábados (una sola partida por encuentro, grupos A y B con numeración global de mesas): textos con «partida», abrir los envíos (también sola
// al publicarse la siguiente), «Cerrar los envíos de la partida N» en un clic y sin confirmación, «por tiempo», el bloque para la hoja P.n y las mesas sin aceptar.
// Navegador de verdad, intermediario SIMULADO y datos inventados (pruebas/panel_comun.cjs). Nunca se llama a la red real. Uso: node pruebas/probar_partidas_panel.cjs [url-base]
const assert = require('assert');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { T, W, P, personas, part, base_, abrir, elegir, selloDe, enviar } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const X = 'P|300-287', TIEMPO = 'P|278-260';
const pers = (pareja, puesto) => personas[2 * pareja - 2 + puesto - 1];
// 8 parejas: 1-4 en el grupo A, 5-8 en el B. La B sigue la numeración de la A: sus mesas son la 3 y la 4 (mesa_grupo 1 y 2).
const mesa = (grupo, n, ng, izq, dcha, estado = 'pendiente') => ({ grupo, mesa: n, mesa_grupo: ng, izq: [izq], dcha: [dcha], estado, ausentes: [], p_izq: null, p_dcha: null, t_izq: null, t_dcha: null });
const EMP = { 5: [mesa('A', 1, 1, 1, 2), mesa('A', 2, 2, 3, 4), mesa('B', 3, 1, 5, 6), mesa('B', 4, 2, 7, 8)], 6: [mesa('A', 1, 1, 2, 5), mesa('A', 2, 2, 1, 6), mesa('B', 3, 1, 3, 8), mesa('B', 4, 2, 4, 7)] };
const parejas8 = () => [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ ...part(i, 'Nom' + i, 'Otro' + i, 'Par' + i + '-Inv'), grupo: i >= 5 ? 'B' : 'A' }));
const doc = (n) => base_({ participantes: parejas8(), emparejamientos: EMP[n] || EMP[5].map((m) => ({ ...m, estado: 'jugada', p_izq: 1, p_dcha: 0, t_izq: 300, t_dcha: 100 })),
  torneo: { ...base_().torneo, tipo: 'parejas', n_jornadas: 8, hay_b: true, nombre: 'PAREJAS DE PRUEBA' }, jornada: { numero: n, completa: false, mesas_pendientes: 4, sorteo: null, sin_sortear: false, emparejamiento: null } });
const personas8 = () => P.conTorneo(P.vacio(), T, Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [String(i), [pers(i, 1), pers(i, 2)]])));
const opciones = () => ({ actual: doc(5), pers: personas8(), jornadas: { 1: doc(1), 2: doc(2), 3: doc(3), 4: doc(4), 5: doc(5), 6: doc(6) } });
const texto = (loc) => loc.innerText().then((x) => x.replace(/\s+/g, ' ').trim());
const tarjeta = (pg, grupo, m) => pg.locator(`.mesa-card[data-mesa="${grupo}|${m}"]`);
const sinCortes320 = async (pg, donde) => { await pg.setViewportSize({ width: 320, height: 800 }); const m = await pg.evaluate(() => { const a = window.innerWidth; return [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return (r.width || r.height) && (r.right > a + 0.5 || r.left < -0.5); }).map((e) => e.tagName + '.' + e.className); }); assert.deepStrictEqual(m, [], donde + ': se corta algo a 320 px'); assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, donde + ': desborda a 320 px'); };

(async () => {
  const b = await chromium.launch();
  const w = W.crear(), A = doc(5), r = await abrir(b, { w, ...opciones(), actual: A }), pg = r.pg;   // A es lo publicado como «actual»: se cambia más abajo, como al publicar la partida 6
  await pg.clock.install();
  await elegir(pg); await pg.waitForSelector('#paso-jornada:not([hidden])');

  // ---- textos con «partida» y la lista de mesas (A y B, número global) ----
  assert.deepStrictEqual(await pg.$$eval('#jornada-num option', (o) => o.map((x) => x.textContent)), ['Partida 5 (la actual)', 'Partida 4 (anterior, solo lectura)', 'Partida 3 (anterior, solo lectura)', 'Partida 2 (anterior, solo lectura)', 'Partida 1 (anterior, solo lectura)']);
  await pg.waitForSelector('#jornada-estado:has-text("todavía no están abiertos")');
  const todo = await texto(pg.locator('#paso-jornada'));
  assert(!/jornada|ronda/i.test(todo.replace(/#paso-jornada/g, '')), 'el paso dice «partida», no «jornada» ni «ronda»: ' + todo.slice(0, 300));
  assert(/Los envíos de la partida 5 todavía no están abiertos/.test(todo) && /4\. Partida/.test(todo), todo.slice(0, 300));
  assert.strictEqual(await pg.locator('#jornada-abrir').innerText(), 'Abrir los envíos de la partida 5');
  assert(await pg.locator('#abrir-sola').isChecked() && await pg.locator('#abrir-sola').isVisible(), 'en parejas, «abrir sola» está marcada por defecto');
  await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("partida 5 están abiertos")');
  const put = w.peticiones.filter((x) => x.metodo === 'PUT'); assert.strictEqual(put.length, 1); assert(put[0].ruta.endsWith('/j/5/mesas'));
  const cuerpo = JSON.parse(put[0].cuerpo), s = (pareja, puesto) => selloDe(pers(pareja, puesto));
  assert.deepStrictEqual(Object.keys(cuerpo.grupos).sort(), ['A', 'B']); assert.deepStrictEqual(Object.keys(cuerpo.grupos.B).sort(), ['3', '4'], 'la B lleva el número global (3 y 4), no el del grupo (1 y 2)');
  assert.deepStrictEqual(cuerpo.grupos.B['3'], { i: [await s(5, 1), await s(5, 2)], d: [await s(6, 1), await s(6, 2)] });
  assert.strictEqual(await pg.locator('.mesa-card').count(), 4);
  assert.strictEqual(await texto(tarjeta(pg, 'B', '3').locator('h3')), 'Grupo B · mesa 3', 'la mesa global');
  bien('abrir los envíos de la partida 5: textos con «partida», A y B, la B con su número global (3 y 4) en la lista que se manda');

  // ---- lectura, por tiempo, aceptar y el bloque para el Excel ----
  await enviar(w, { j: 5, grupo: 'A', mesaN: '1', persona: pers(1, 1), res: X }); await enviar(w, { j: 5, grupo: 'A', mesaN: '1', persona: pers(2, 2), res: X });
  await enviar(w, { j: 5, grupo: 'B', mesaN: '3', persona: pers(5, 1), res: TIEMPO }); await enviar(w, { j: 5, grupo: 'B', mesaN: '3', persona: pers(6, 2), res: TIEMPO });
  await enviar(w, { j: 5, grupo: 'A', mesaN: '2', persona: pers(3, 1), res: X });
  await enviar(w, { j: 5, grupo: 'B', mesaN: '4', persona: pers(7, 1), res: 'P|240-200' });   // por tiempo y la ganadora por debajo de 250: aviso suave
  await pg.click('#jornada-leer'); await pg.waitForFunction(() => /Coinciden/.test((document.querySelector('.mesa-card[data-mesa="B|3"]') || {}).innerText || ''));
  assert(/Coinciden: Par5-Inv \(5\) gana 278-260 · por tiempo/.test(await texto(tarjeta(pg, 'B', '3'))), await texto(tarjeta(pg, 'B', '3')));
  assert(/Coinciden: Par1-Inv \(1\) gana 300-287\./.test(await texto(tarjeta(pg, 'A', '1'))) && !/por tiempo/.test(await texto(tarjeta(pg, 'A', '1'))));
  assert(/Solo una pareja ha enviado/.test(await texto(tarjeta(pg, 'A', '2'))));
  // aviso suave por tiempo con la ganadora por debajo de 250: solo avisa (la mesa sigue con sus botones, nunca se bloquea); 278 y 300 no lo llevan
  const baja = tarjeta(pg, 'B', '4');
  assert(/por debajo de 250/.test(await texto(baja.locator('.aviso-tiempo-bajo'))), await texto(baja));
  assert.strictEqual(await tarjeta(pg, 'B', '3').locator('.aviso-tiempo-bajo').count(), 0, '278 no avisa'); assert.strictEqual(await tarjeta(pg, 'A', '1').locator('.aviso-tiempo-bajo').count(), 0);
  assert(await baja.getByRole('button', { name: 'Escribir el mío' }).isEnabled(), 'el aviso no quita ninguna acción');
  await pg.check('#solo-tiempo');
  assert.deepStrictEqual(await pg.$$eval('.mesa-card', (c) => c.map((x) => x.dataset.mesa)), ['B|3', 'B|4'], 'solo las que acabaron por tiempo');
  assert(/\(2\)/.test(await texto(pg.locator('label[for=solo-tiempo]'))), 'dice cuántas son');
  await pg.uncheck('#solo-tiempo'); assert.strictEqual(await pg.locator('.mesa-card').count(), 4);
  await pg.click('#aceptar-coinciden'); await pg.waitForFunction(() => /Aceptada/.test((document.querySelector('.mesa-card[data-mesa="B|3"]') || {}).innerText || ''));
  const bloque = await pg.locator('#excel-bloque').textContent();
  assert.strictEqual(bloque, '1\t300\t287\n3\t278\t260\n', 'mesa | tantos izq | tantos dcha, por mesa, sin «T»');
  const intro = await texto(pg.locator('#excel-intro'));
  assert(/hoja P\.5/.test(intro) && /por tiempo/.test(intro) && !/jornada|columna H/i.test(intro), intro);
  assert(intro.startsWith('Pega este bloque en la celda B7 de la hoja P.5 (Pegar valores).'), 'la instrucción exacta, con la celda B7: ' + intro);
  assert(/columnas B, C y D/.test(intro) && /fila 6/.test(intro) && /A y el B juntos/.test(intro), intro);
  assert(/Sin resultado: mesa 2 \(grupo A\), mesa 4 \(grupo B\)\. Complétalas desde las actas/.test(await texto(pg.locator('#excel-notas'))), await texto(pg.locator('#excel-notas')));
  bien('lectura: «gana 278-260 · por tiempo», filtro «solo por tiempo» con su cuenta, aceptar, bloque «mesa, tantos izq, tantos dcha» por mesa sin «T» y las mesas que faltan por número');

  // ---- cerrar los envíos: doble confirmación (desde el 15/12); reabrir: un clic ----
  assert.strictEqual(await pg.locator('#jornada-cerrar').innerText(), 'Cerrar los envíos de la partida 5');
  await pg.click('#jornada-cerrar'); await pg.waitForSelector('#confirmar:not([hidden])');
  assert(/partida 5/.test(await pg.textContent('#confirmar-texto')) && /Reabrir los envíos de la partida 5/.test(await pg.textContent('#confirmar-texto')), 'la primera dice que se reabre y cómo');
  await pg.click('#confirmar-no'); assert.strictEqual(w.peticiones.filter((x) => /\/j\/5\/cierre$/.test(x.ruta)).length, 0, 'un No no manda nada');
  await pg.click('#jornada-cerrar'); await pg.click('#confirmar-si'); await pg.waitForFunction(() => /Última comprobación/.test(document.querySelector('#confirmar-texto').textContent)); await pg.click('#confirmar-si'); await pg.waitForSelector('#jornada-estado:has-text("cerrados")');
  assert.deepStrictEqual(r.dialogos, [], 'sin diálogos del navegador (las confirmaciones son las de la página)');
  const cierres = w.peticiones.filter((x) => /\/j\/5\/cierre$/.test(x.ruta)); assert.strictEqual(cierres.length, 1); assert.deepStrictEqual(JSON.parse(cierres[0].cuerpo), { cerrada: true });
  assert.strictEqual(await pg.locator('#jornada-cerrar').innerText(), 'Reabrir los envíos de la partida 5');
  assert(/Los envíos de la partida 5 están cerrados/.test(await texto(pg.locator('#jornada-estado'))));
  await pg.click('#jornada-cerrar'); await pg.waitForSelector('#jornada-estado:has-text("están abiertos")');
  assert.deepStrictEqual(JSON.parse(w.peticiones.filter((x) => /\/j\/5\/cierre$/.test(x.ruta)).pop().cuerpo), { cerrada: false });
  await pg.click('#jornada-cerrar'); await pg.waitForSelector('#confirmar:not([hidden])'); await pg.click('#confirmar-si'); await pg.waitForFunction(() => /Última comprobación/.test(document.querySelector('#confirmar-texto').textContent)); await pg.click('#confirmar-si'); await pg.waitForSelector('#jornada-estado:has-text("cerrados")');
  bien('«Cerrar los envíos de la partida 5»: doble confirmación (cada una dice cómo reabrir), sin diálogos del navegador; reabrir con «Reabrir los envíos de la partida 5» sigue siendo un clic');
  await sinCortes320(pg, 'panel de parejas');

  // ---- la partida siguiente: se abre sola al publicarse (mirando solo lo publicado) ----
  await pg.clock.runFor(14000);
  assert.strictEqual(w.peticiones.filter((x) => /\/j\/6\//.test(x.ruta)).length, 0, 'antes de publicar no se toca la partida 6');
  Object.assign(A, doc(6));   // la mesa de control publica la partida 6
  for (let i = 0; i < 6 && !/Partida 6 \(la actual\)/.test(await pg.locator('#jornada-num').textContent()); i++) { await pg.clock.runFor(15000); await pg.waitForTimeout(400); }   // cada 15 s mira lo publicado
  await pg.waitForFunction(() => /Partida 6 \(la actual\)/.test(document.querySelector('#jornada-num').textContent), null, { timeout: 5000 });
  await pg.waitForSelector('#jornada-estado:has-text("partida 6 están abiertos")');
  const put6 = w.peticiones.filter((x) => x.metodo === 'PUT' && /\/j\/6\/mesas$/.test(x.ruta)); assert.strictEqual(put6.length, 1, 'la lista de la partida 6 se mandó sola, una vez');
  assert(/Abierta sola al publicarse la partida 6/.test(await texto(pg.locator('#jornada-mensaje'))), await texto(pg.locator('#jornada-mensaje')));
  assert.strictEqual(w.peticiones.filter((x) => /\/j\/5\/cierre$/.test(x.ruta)).length, 3, 'no cierra ni abre la 5 por su cuenta');
  bien('al publicarse la partida 6 el panel la ve (mira solo lo publicado, cada 15 s) y abre sus envíos sola, una vez, sin tocar la partida 5');

  // ---- una sola tabla en parejas: por mesa, publicadas y sin publicar mezcladas, grupos A y B ----
  {
    const d5 = doc(5), jugada = (m, o) => ({ ...m, estado: 'jugada', p_izq: 1, p_dcha: 0, t_izq: 300, t_dcha: 100, ...o });
    const emp = [EMP[5][3], jugada(EMP[5][2], { estado: 'nd', p_izq: null, p_dcha: null, t_izq: null, t_dcha: null }), EMP[5][1], jugada(EMP[5][0])];   // desordenadas: 4, 3, 2, 1
    const w2 = W.crear(), r2 = await abrir(b, { w: w2, ...opciones(), jornadas: { ...opciones().jornadas, 5: { ...d5, emparejamientos: emp } } }), p2 = r2.pg;
    await enviar(w2, { j: 5, grupo: 'A', mesaN: '1', persona: pers(1, 1), res: X, estado: 'aceptado' });
    for (const persona of [pers(7, 1), pers(8, 1)]) await enviar(w2, { j: 5, grupo: 'B', mesaN: '4', persona, res: TIEMPO, estado: 'aceptado' });
    await elegir(p2); await p2.waitForSelector('.mesa-card[data-mesa="B|4"]:has-text("Aceptada")');
    const antes = w2.peticiones.length;
    assert.strictEqual(await p2.locator('#excel-bloque').textContent(), '1\t300\t100\n4\t278\t260\n', 'por mesa: la publicada con lo publicado y la aceptada');
    assert.strictEqual(await p2.locator('#excel-bloque span.linea-distinta').count(), 1);
    const notas = await texto(p2.locator('#excel-notas'));
    assert(/Mesa 1 \(grupo A\): ya publicada y NO coincide/.test(notas) && /En los envíos: «Par1-Inv \(1\) gana 300-287»/.test(notas), notas);
    assert(/Mesa 3 \(grupo B\): publicada como no disputada/.test(notas) && /Sin resultado: mesa 2 \(grupo A\)\./.test(notas), notas);
    assert(/todavía no están en la web/.test(await texto(p2.locator('#excel-aviso'))) && !/columna H/.test(await texto(p2.locator('#paso-excel'))));
    await p2.click('#excel-copiar'); assert.strictEqual(await p2.evaluate(() => navigator.clipboard.readText()), '1\t300\t100\n4\t278\t260\n');
    assert.deepStrictEqual(w2.peticiones.slice(antes).filter((x) => x.metodo !== 'GET'), []);
    await r2.cerrar();
  }
  bien('parejas: una sola tabla por mesa, publicadas y aceptadas mezcladas, A y B; no disputada y sin resultado debajo');
  await r.cerrar(); await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 12).join('\n')); process.exit(1); });
