// Prueba: abrir una persona en un torneo con grupos A y B deja activo SU grupo (el B marcado) y la fila resaltada y a la vista.
// Datos inventados de datos/_prueba (sp-ejemplo-anterior: A = 3,5,2,8 · B = 1,6,4,7; parejas-ejemplo-2026-11-14: sin grupos).
// Uso: node pruebas/probar_grupo_enlace.cjs [url-base]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const { chromium } = require('playwright');
const { recordarPrueba } = require('./cripto_prueba.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba', CON = 'sp-ejemplo-anterior', SIN = 'parejas-ejemplo-2026-11-14';
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
(async () => {
  const b = await chromium.launch();
  for (const w of [320, 1280]) {
    console.log(`A ${w} px`);
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await recordarPrueba(ctx);
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    const activo = () => pg.evaluate(() => [...document.querySelectorAll('.grupos button')].filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent));
    const resaltada = () => pg.evaluate(() => [...document.querySelectorAll('table.clasi tr.resalte')].map((x) => x.id));
    const aLaVista = (id) => pg.evaluate((i) => { const r = document.getElementById(i).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, id);
    const abre = async (t, q) => { await pg.goto(`${base}/torneo.html?${D}&t=${t}&ver=clasificacion${q}`); await pg.waitForSelector('table.clasi'); };

    await abre(CON, '&p=6');
    assert.deepStrictEqual(await activo(), ['Grupo B']); assert.deepStrictEqual(await resaltada(), ['fila-6']); assert(await aLaVista('fila-6'));
    assert(/grupo B/.test(await pg.locator('table.clasi caption').innerText()));
    assert.strictEqual(new URL(pg.url()).searchParams.get('g'), 'B');
    bien('enlace en frío a una persona del B: grupo B activo, fila resaltada y a la vista, y la dirección lleva g=B');

    const copiada = pg.url(); await pg.goto(`${base}/index.html?${D}`); await pg.goto(copiada); await pg.waitForSelector('table.clasi');
    assert.deepStrictEqual(await activo(), ['Grupo B']); assert.deepStrictEqual(await resaltada(), ['fila-6']);
    bien('la dirección copiada y abierta de nuevo sigue en el B');

    await pg.click('.grupos button:has-text("Grupo A")'); await pg.waitForFunction(() => document.querySelector('table.clasi caption').textContent.includes('grupo A'));
    await pg.waitForTimeout(300);
    assert.deepStrictEqual(await activo(), ['Grupo A']);
    bien('si se cambia a mano al A, no vuelve al B');

    await abre(CON, '&p=3');
    assert.deepStrictEqual(await activo(), ['Grupo A']); assert.deepStrictEqual(await resaltada(), ['fila-3']);
    bien('persona del A: grupo A, fila resaltada');

    await abre(CON, '&p=6&g=A');
    assert.deepStrictEqual(await activo(), ['Grupo A']);
    bien('un g explícito manda sobre la persona');

    await abre(SIN, '&p=1');
    assert.strictEqual(await pg.locator('.grupos').count(), 0); assert.deepStrictEqual(await resaltada(), ['fila-1']);
    assert.strictEqual(new URL(pg.url()).searchParams.get('g'), null);
    bien('campeonato sin grupos: sin botones, fila resaltada, sin g en la dirección');

    // portada: el enlace de la tarjeta de persona lleva el grupo
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta');
    await pg.fill('#buscar', 'Lluís Mas'); await pg.waitForSelector('.persona:has-text("Lluís Mas")');
    const enl = pg.locator(`.persona a[href*="t=${CON}"]`).first();
    await pg.waitForFunction((s) => /g=B/.test(document.querySelector(s).getAttribute('href')), `.persona a[href*="t=${CON}"]`);
    await enl.click(); await pg.waitForSelector('table.clasi');
    assert.deepStrictEqual(await activo(), ['Grupo B']); assert.deepStrictEqual(await resaltada(), ['fila-6']);
    bien('buscador de la portada: tocar el campeonato abre el B con la fila resaltada');

    // «¿Quién eres?» dentro del torneo: «Ver en la clasificación»
    await pg.goto(`${base}/torneo.html?${D}&t=${CON}`); await pg.waitForSelector('#quien');
    await pg.fill('#quien', '6'); await pg.waitForSelector('#quien-res .ficha');
    assert(/g=B/.test(await pg.locator('#quien-res .ficha-enlaces a:has-text("clasificación")').getAttribute('href')));
    await pg.click('#quien-res .ficha-enlaces a:has-text("clasificación")'); await pg.waitForSelector('table.clasi');
    assert.deepStrictEqual(await activo(), ['Grupo B']); assert.deepStrictEqual(await resaltada(), ['fila-6']);
    bien('«¿Quién eres?»: «Ver en la clasificación» abre el B');
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda');
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA', e.message); process.exit(1); });
