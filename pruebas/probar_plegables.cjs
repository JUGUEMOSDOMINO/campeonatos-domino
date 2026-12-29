// Apartados desplegables de envios.html y publicar.html (details/summary) en un navegador de verdad, con GitHub y el intermediario SIMULADOS y datos inventados.
// Reglas: el código solo abre (salvo «Cerrar todas», que lo pide la persona); lo que exige actuar no queda escondido; repintar no cierra, no borra lo escrito ni mueve la pantalla.
// Uso: node pruebas/probar_plegables.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { instalar, sembrar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const { T, W, personas, abrir, elegir, actualJornada, personasJornada, docJornada, enviar } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const X = 'J|2-1|640-590', Y = 'J|2-0|600-410';
const P = (pareja, puesto) => personas[2 * pareja - 2 + puesto - 1];
const opciones = () => ({ actual: actualJornada(3), pers: personasJornada(), jornadas: { 1: docJornada(1), 2: docJornada(2), 3: docJornada(3) } });

const abierto = (pg, sel) => pg.$eval(sel, (d) => d.open);
const texto = (pg, sel) => pg.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
const mesa = (n) => `.mesa-card[data-mesa="A|${n}"]`;
const corto = (pg, n) => texto(pg, `${mesa(n)} summary`);
const abiertas = (pg) => pg.$$eval('.mesa-card > details', (l) => l.map((d) => d.open));
const sinCortes = async (pg, donde) => {
  for (const scheme of ['light', 'dark']) {
    await pg.emulateMedia({ colorScheme: scheme }); await pg.setViewportSize({ width: 320, height: 800 });
    const m = await pg.evaluate(() => { const a = window.innerWidth; return [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return (r.width || r.height) && (r.right > a + 0.5 || r.left < -0.5); }).map((e) => e.tagName + '.' + e.className); });
    await pg.setViewportSize({ width: 1000, height: 900 }); await pg.emulateMedia({ colorScheme: 'light' });
    assert.deepStrictEqual(m, [], `${donde} (${scheme}): a 320 px se corta algo`);
  }
};
// La cabecera de un desplegable se toca con el dedo (44 px) y se maneja con el teclado.
const tocable = async (pg, sel) => assert((await pg.$eval(sel, (s) => s.getBoundingClientRect().height)) >= 44, sel + ': menos de 44 px');

(async () => {
  const b = await chromium.launch();

  /* ============ envios.html ============ */
  {
    const w = W.crear(), r = await abrir(b, { w, ...opciones() }), pg = r.pg;
    await elegir(pg); await pg.waitForSelector(`${mesa(1)}`);

    // licencias: sin registrar → abierto y lo dice; cerrar campeonato: plegado con su situación; el Excel nunca se pliega
    await pg.waitForFunction(() => /faltan 12/.test(document.querySelector('#plegar-licencias > summary').textContent));
    assert.strictEqual(await abierto(pg, '#plegar-licencias'), true, 'faltan licencias: abierto');
    assert.strictEqual(await texto(pg, '#t-licencias'), '3. Licencias de los jugadores');
    await pg.click('#licencias-registrar');
    await pg.waitForFunction(() => /12 registradas/.test(document.querySelector('#plegar-licencias > summary').textContent));
    assert.strictEqual(await abierto(pg, '#plegar-licencias'), true, 'ya estaba abierto: el código no lo cierra');
    await pg.waitForFunction(() => /abierto|aún no existe|cerrado/.test(document.querySelector('#plegar-cierre > summary').textContent));
    assert.strictEqual(await abierto(pg, '#plegar-cierre'), false);
    assert.strictEqual(await pg.locator('#paso-excel details').count(), 0, 'el apartado 5 se ve siempre entero');
    for (const s of ['#plegar-licencias > summary', '#plegar-cierre > summary', `${mesa(3)} summary`]) await tocable(pg, s);
    await pg.focus('#plegar-cierre > summary'); await pg.keyboard.press('Enter'); assert.strictEqual(await abierto(pg, '#plegar-cierre'), true);
    await pg.keyboard.press('Space'); assert.strictEqual(await abierto(pg, '#plegar-cierre'), false);
    bien('licencias: «faltan 12» abierto y «12 registradas» al registrar; cerrar campeonato plegado; el Excel entero; cabeceras de 44 px que van con el teclado');

    // mesas: cada una en su sitio; la publicada, plegada con una línea; las que piden algo, abiertas
    await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("están abiertos")');
    await enviar(w, { mesaN: '1', persona: P(1, 1), res: X }); await enviar(w, { mesaN: '1', persona: P(2, 1), res: X });
    await enviar(w, { mesaN: '2', persona: P(3, 1), res: X }); await enviar(w, { mesaN: '2', persona: P(4, 1), res: Y });
    await pg.click('#jornada-leer'); await pg.waitForFunction(() => /coinciden/i.test(document.querySelector('.mesa-card[data-mesa="A|1"]').textContent));
    assert.deepStrictEqual(await pg.$$eval('.mesa-card', (l) => l.map((x) => x.dataset.mesa)), ['A|1', 'A|2', 'A|3'], 'en su orden de mesa');
    assert.deepStrictEqual(await abiertas(pg), [true, true, false]);
    assert(/mesa 3 .*Gil-Ruiz \(5\) contra Mora-Pons \(6\) .*publicada · 2-0, 640-590/.test(await corto(pg, 3)), await corto(pg, 3));
    assert(/coinciden, falta aceptar · 2-1, 640-590/.test(await corto(pg, 1)), await corto(pg, 1));
    assert(/por revisar/.test(await corto(pg, 2)), await corto(pg, 2));
    assert.strictEqual(await texto(pg, '#mesas-resumen'), 'Mesas · 3, faltan 2');
    bien('mesas: en su orden, la publicada plegada en una línea (mesa, parejas, estado y resultado), las que piden algo abiertas, y arriba «Mesas · 3, faltan 2»');

    // Abrir todas / Cerrar todas; repintar no reabre lo que la persona cerró ni cierra lo que abrió
    await pg.click('#mesas-abrir'); assert.deepStrictEqual(await abiertas(pg), [true, true, true]);
    await pg.click('#jornada-leer'); await pg.waitForFunction(() => !document.querySelector('#jornada-leer').disabled);
    assert.deepStrictEqual(await abiertas(pg), [true, true, true], 'actualizar no cierra la que se abrió a mano');
    await pg.click('#mesas-cerrar'); assert.deepStrictEqual(await abiertas(pg), [false, false, false]);
    await pg.click('#jornada-leer'); await pg.waitForFunction(() => !document.querySelector('#jornada-leer').disabled);
    assert.deepStrictEqual(await abiertas(pg), [false, false, false], 'sin nada nuevo, lo cerrado sigue cerrado');
    await enviar(w, { mesaN: '2', persona: P(4, 2), res: Y });
    await pg.click('#jornada-leer'); await pg.waitForFunction(() => document.querySelector('.mesa-card[data-mesa="A|2"] > details').open);
    assert.deepStrictEqual(await abiertas(pg), [false, true, false], 'llega algo nuevo en la mesa 2: se abre sola');
    bien('«Abrir todas / Cerrar todas»; actualizar respeta lo abierto y lo cerrado; si llega algo nuevo en una mesa que lo pide, se abre sola');

    // lo que se está escribiendo sobrevive al repintado, sin mover la pantalla
    await pg.locator(`${mesa(2)} button:has-text("Escribir el mío")`).click();
    await pg.selectOption('#mio-partidas', '2-1'); await pg.fill('#mio-izq', '640'); await pg.fill('#mio-dcha', '59');
    await pg.locator('#jornada-leer').evaluate((x) => x.scrollIntoView({ block: 'start' }));
    const antes = await pg.evaluate(() => window.scrollY);
    await pg.evaluate(() => document.querySelector('#jornada-leer').click());
    await pg.waitForFunction(() => !document.querySelector('#jornada-leer').disabled);
    assert.deepStrictEqual(await pg.evaluate(() => ['#mio-partidas', '#mio-izq', '#mio-dcha'].map((s) => (document.querySelector(s) || {}).value)), ['2-1', '640', '59']);
    assert(Math.abs((await pg.evaluate(() => window.scrollY)) - antes) <= 2, 'la pantalla no se mueve');
    // una lectura que falla vacía la lista: lo escrito vuelve con la siguiente que va bien
    w.caido = 'abortar'; await pg.click('#jornada-leer'); await pg.waitForFunction(() => !document.querySelector('.mesa-card'));
    w.caido = false; await pg.selectOption('#jornada-num', '2'); await pg.waitForSelector('#jornada-estado:has-text("anterior")'); await pg.waitForFunction(() => !document.querySelector('#jornada-num').disabled); await pg.selectOption('#jornada-num', '3'); await pg.waitForSelector('.mio-form');
    assert.strictEqual(await pg.inputValue('#mio-izq'), '640', 'tras un fallo de red, lo escrito sigue');
    await pg.fill('#mio-dcha', '590'); await pg.click('#mio-guardar'); await pg.click('#confirmar-si');
    await pg.waitForFunction(() => /escrita a mano/.test(document.querySelector('.mesa-card[data-mesa="A|2"] summary').textContent));
    assert.strictEqual(await pg.locator('.mio-form').count(), 0, 'ya guardado: el formulario se va');
    bien('lo escrito en «Escribir el mío» sigue ahí tras actualizar y la pantalla no se mueve; al guardarlo, el formulario se cierra');

    await pg.click(`${mesa(1)} summary`); await pg.click(`${mesa(1)} button:has-text("Aceptar")`);
    await pg.waitForFunction(() => /aceptada/.test(document.querySelector('.mesa-card[data-mesa="A|1"] summary').textContent));
    assert.strictEqual(await texto(pg, '#mesas-resumen'), 'Mesas · 3, ninguna pendiente');
    await sinCortes(pg, 'envíos, mesas');

    // al volver a entrar: todo lo resuelto plegado; una reclamación en una mesa aceptada la abre
    await r.cerrar();
    const r2 = await abrir(b, { w, ...opciones() }), p2 = r2.pg;
    await elegir(p2); await p2.waitForSelector(mesa(1));
    await p2.waitForFunction(() => /12 registradas/.test(document.querySelector('#plegar-licencias > summary').textContent));
    assert.strictEqual(await abierto(p2, '#plegar-licencias'), false, 'todo registrado y sin avisos: plegado');
    assert.strictEqual(await abiertas(p2).then((l) => l[0]), false, 'aceptada y sin avisos: plegada');
    await enviar(w, { mesaN: '1', persona: P(1, 1), res: Y });
    await p2.click('#jornada-leer'); await p2.waitForFunction(() => document.querySelector('.mesa-card[data-mesa="A|1"] > details').open);
    assert(/reclamación/.test(await corto(p2, 1)), await corto(p2, 1));
    bien('al volver a entrar, lo resuelto sale plegado; una reclamación abre su mesa y se lee en la línea');

    // enlaces a un apartado
    await p2.evaluate(() => { location.hash = '#paso-cierre'; });
    await p2.waitForFunction(() => document.querySelector('#plegar-cierre').open);
    await sinCortes(p2, 'envíos, todo abierto');
    bien('#paso-cierre abre su apartado; a 320 px nada se corta, en claro y en oscuro');
    await r2.cerrar();
  }

  /* ============ publicar.html ============ */
  const panel = async ({ token = true, acceso } = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 900 } });
    const api = await instalar(ctx, { acceso, plegado: true });
    api.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-01-01T00:00:00Z', torneos: [] }) + '\n'); sembrar(api, 'web', 'sp-ejemplo');
    api.poner('prog', 'entregables/DESCARGAS.md', '## Manuales y guías\n\n| Archivo | Para qué sirve | Fecha |\n|---|---|---|\n| `guia.pdf` | Guía inventada | 2026-12-01 |\n');
    api.poner('prog', 'entregables/guia.pdf', 'x');
    await recordarWeb(ctx);
    if (token) await ctx.addInitScript((t) => localStorage.setItem('tumesa.token', t), TOKEN);
    const pg = await ctx.newPage(), errores = [];
    pg.on('pageerror', (e) => errores.push(e.message)); pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push(m.text()));
    await pg.goto(Z.base + '/publicar.html');
    return { pg, cerrar: async () => { assert.deepStrictEqual(errores, []); await ctx.close(); } };
  };
  const recuento = (pg, id) => texto(pg, `#${id} > summary .cat-n`);
  {
    const { pg, cerrar } = await panel({ token: false });
    await pg.waitForSelector('#token');
    assert.strictEqual(await abierto(pg, '#plegar-token'), true, 'sin token: el paso 1 abierto');
    assert.strictEqual(await recuento(pg, 'plegar-token'), 'falta el token');
    await cerrar();
    bien('publicar sin token: «1. Conexión · falta el token», abierto');
  }
  {
    const { pg, cerrar } = await panel();
    await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForSelector('#archivos-lista li.archivo', { state: 'attached' });
    await pg.waitForSelector('#envios-campeonato', { state: 'attached' });
    assert.strictEqual(await recuento(pg, 'plegar-token'), 'conectado');
    assert.strictEqual(await recuento(pg, 'plegar-clave'), 'guardada');
    assert.strictEqual(await recuento(pg, 'plegar-archivos'), '1 archivo');
    for (const id of ['ayuda-subir', 'plegar-token', 'plegar-clave', 'plegar-archivos', 'plegar-nombres', 'plegar-envios']) { assert.strictEqual(await abierto(pg, '#' + id), false, id + ' plegado'); await tocable(pg, `#${id} > summary`); }
    assert.strictEqual(await pg.locator('#paso-torneos > details.plegable, #paso-excel details, #paso-revision details.plegable, #paso-publicar details.plegable').count(), 0, '3, 4, 4.1 y 4.2 no se pliegan');
    assert(await pg.isVisible('#aviso-tokens') && await pg.isVisible('#envios-enlace') && await pg.isVisible('#archivo'), 'el aviso de los tokens, el enlace al panel y «Subir archivo» a la vista');
    bien('publicar: ayuda y apartados 1, 2, 5, 6 y 7 plegados con su situación; 3, 4, 4.1 y 4.2 sin plegar; el aviso de los tokens y el enlace al panel a la vista');
    await sinCortes(pg, 'publicar, plegado');

    await pg.click('#plegar-archivos > summary'); await pg.click('#archivos-actualizar'); await pg.waitForFunction(() => !document.body.dataset.espera);
    await pg.click('#plegar-nombres > summary'); await pg.fill('#persona-buscar', 'Ana'); await pg.click('#actualizar'); await pg.waitForFunction(() => !document.body.dataset.espera);
    assert.deepStrictEqual([await abierto(pg, '#plegar-archivos'), await abierto(pg, '#plegar-nombres'), await pg.inputValue('#persona-buscar')], [true, true, 'Ana'], 'actualizar no cierra ni borra');
    bien('actualizar las listas no cierra lo que se había abierto ni borra lo escrito');

    await pg.click('#plegar-nombres > summary');
    const antes = await pg.$$eval('main details', (l) => l.map((d) => d.open));
    await pg.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    assert((await pg.$$eval('main details', (l) => l.map((d) => d.open))).every(Boolean), 'al imprimir sale todo');
    await pg.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert.deepStrictEqual(await pg.$$eval('main details', (l) => l.map((d) => d.open)), antes, 'después vuelve como estaba');
    await pg.evaluate(() => { location.hash = '#paso-envios'; });
    await pg.waitForFunction(() => document.querySelector('#plegar-envios').open);
    await pg.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true; }));
    await sinCortes(pg, 'publicar, abierto');
    bien('al imprimir sale todo y luego vuelve; #paso-envios abre su apartado; a 320 px nada se corta, en claro y en oscuro');
    await cerrar();
  }
  {
    const { pg, cerrar } = await panel({ acceso: { prog: false } });
    await pg.waitForFunction(() => document.querySelector('#plegar-archivos').open);
    assert.strictEqual(await recuento(pg, 'plegar-archivos'), 'no se pudo cargar');
    await cerrar();
    bien('si la lista de archivos falla, el apartado 5 se abre solo y lo dice en el título');
  }

  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
