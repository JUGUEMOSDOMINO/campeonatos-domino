// F3.3 · el paso 7 de publicar.html: «Abrir los envíos de este campeonato» (sp y parejas en juego). Crea datos/<id>/envios.json (K_env) una vez, cifrado, y no pisa nunca uno que ya existe. GitHub SIMULADO. Todo inventado.
// Uso: node pruebas/probar_abrir.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const { instalar, sembrar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const base = process.argv[2] || 'http://localhost:8765';
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const RUTA = 'datos/sp-ejemplo/envios.json';

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1000, height: 900 } });
  const api = await instalar(ctx); await recordarWeb(ctx);
  await ctx.addInitScript((t) => { if (!sessionStorage.getItem('ya')) { sessionStorage.setItem('ya', '1'); localStorage.setItem('tumesa.token', t); } }, TOKEN);
  sembrar(api, 'web', 'sp-ejemplo'); sembrar(api, 'web', 'parejas-ejemplo-2026-11-14');
  const pg = await ctx.newPage(); const malos = [];
  pg.on('pageerror', (e) => malos.push(e.message)); pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && malos.push(m.text()));
  await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' });
  await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });

  assert.deepStrictEqual(await pg.$$eval('section.paso h2', (l) => l.map((x) => x.textContent).slice(-3, -1)), ['7. Envíos de los jugadores', '8. Ranking'], 'es el paso 7, antes del apartado Ranking');
  await pg.waitForSelector('#envios-campeonato option[value="sp-ejemplo"]', { state: 'attached' });
  assert.deepStrictEqual(await pg.$$eval('#envios-campeonato option', (o) => o.map((x) => x.value).filter(Boolean)).then((l) => l.sort()), ['sp-ejemplo', 'sp-ejemplo-anterior', 'parejas-ejemplo-2026-11-14'].filter((x) => api.json('web', 'datos/indice.json').torneos.some((y) => y.id === x && y.estado !== 'terminado')).sort(), 'los sp y las parejas en juego, sin los terminados');
  assert.strictEqual(await pg.locator('#envios-enlace[href="envios.html"]').count(), 1, 'enlace a envios.html');
  bien('paso 7: solo se pueden elegir campeonatos de tipo sp y enlaza a envios.html');

  assert(!api.repos.web.has(RUTA)); assert(await pg.isDisabled('#envios-abrir'), 'sin campeonato elegido no se puede abrir');
  await pg.selectOption('#envios-campeonato', 'sp-ejemplo'); await pg.click('#envios-abrir');
  await pg.waitForSelector('#envios-estado:has-text("Envíos abiertos")');
  const f = api.repos.web.get(RUTA); assert(f && !/k_env|version/.test(f.texto), 'cifrado, nunca en claro');
  const k = api.json('web', RUTA); assert.deepStrictEqual(Object.keys(k).sort(), ['k_env', 'version']); assert.strictEqual(k.version, 1); assert(/^[A-Za-z0-9_-]{43}$/.test(k.k_env));
  assert(!(await pg.content()).includes(k.k_env) && !JSON.stringify(api.reqs).includes(k.k_env), 'K_env no se enseña ni viaja en claro');
  bien('«Abrir los envíos» crea envios.json cifrado con una K_env de 32 bytes al azar y no la enseña');

  // ya abiertos: el botón se apaga con su aviso (también al volver a elegir el campeonato) y no se puede pulsar
  assert(await pg.isDisabled('#envios-abrir'), 'tras abrir, el botón se apaga');
  await pg.selectOption('#envios-campeonato', ''); assert(await pg.isDisabled('#envios-abrir'));
  const antes = api.reqs.filter((r) => r.method === 'PUT').length;
  await pg.selectOption('#envios-campeonato', 'sp-ejemplo'); await pg.waitForSelector('#envios-estado:has-text("ya están abiertos")');
  assert(/la clave no cambia/i.test(await pg.textContent('#envios-estado')) && /apartado 6/.test(await pg.textContent('#envios-estado')), 'aviso completo');
  assert(await pg.isDisabled('#envios-abrir'), 'al volver a elegirlo sigue apagado');
  await pg.click('#envios-abrir', { force: true, timeout: 1500 }).catch(() => {});
  assert.strictEqual(api.reqs.filter((r) => r.method === 'PUT').length, antes, 'no escribe nada'); assert.deepStrictEqual(api.json('web', RUTA), k, 'la K_env sigue siendo la misma');
  bien('con los envíos abiertos el botón está en gris con aviso y la K_env no cambia');

  // otro campeonato sin abrir sigue pudiéndose abrir
  await pg.selectOption('#envios-campeonato', 'parejas-ejemplo-2026-11-14'); await pg.waitForFunction(() => !document.querySelector('#envios-abrir').disabled);
  assert(!/ya están abiertos/i.test(await pg.textContent('#envios-estado')));
  bien('un campeonato sin abrir deja el botón encendido');

  // dañado: existe, así que el botón está apagado y no se pisa nunca
  await pg.selectOption('#envios-campeonato', 'sp-ejemplo');
  api.poner('web', RUTA, 'esto no es un sobre cifrado'); const raro = api.repos.web.get(RUTA).texto;
  await pg.selectOption('#envios-campeonato', ''); await pg.selectOption('#envios-campeonato', 'sp-ejemplo'); await pg.waitForSelector('#envios-estado:has-text("ya están abiertos")');
  await pg.click('#envios-abrir', { force: true, timeout: 1500 }).catch(() => {});
  assert.strictEqual(api.repos.web.get(RUTA).texto, raro, 'un envios.json dañado no se sobrescribe');
  bien('si envios.json está dañado, el botón sigue apagado: no lo sobrescribe');

  // los terminados no salen, y aquí no hay casilla
  const fin = (id, tipo) => ({ id, nombre: id.toUpperCase(), tipo, estado: 'terminado', n_jornadas: 7, jornada_actual: 7 });
  const indice = async (torneos) => {
    api.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-01-01T00:00:00Z', torneos }) + '\n');
    await pg.reload(); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });
  };
  const terminados = [fin('sp-fin', 'sp'), fin('parejas-fin', 'parejas'), fin('equipos-fin', 'equipos')];
  await indice([{ ...fin('sp-vivo', 'sp'), estado: 'en_juego' }, ...terminados]);
  await pg.waitForSelector('#envios-campeonato', { state: 'attached' });
  assert.deepStrictEqual(await pg.$$eval('#envios-campeonato option', (o) => o.map((x) => x.value).filter(Boolean)), ['sp-vivo']);
  await indice(terminados);
  await pg.waitForFunction(() => /sin terminar/.test(document.querySelector('#envios-caja').textContent));
  assert.strictEqual(await pg.locator('#envios-campeonato, #envios-caja input').count(), 0);
  bien('los terminados no salen; con solo terminados lo dice');
  assert.deepStrictEqual(malos, []);
  await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
