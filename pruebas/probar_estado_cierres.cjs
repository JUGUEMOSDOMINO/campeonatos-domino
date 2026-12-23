// envios.html · apartado 6: el estado del campeonato en el intermediario (GET /estado), los botones en gris con su aviso, «Reabrir el campeonato» y la doble confirmación de TODO cierre,
// con lo que se puede reabrir dicho para ese cierre concreto. Navegador de verdad, intermediario SIMULADO, datos inventados. Nunca se llama a la red real.
// Uso: node pruebas/probar_estado_cierres.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { W, abrir, elegir, actualJornada, personasJornada, docJornada } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const datos = (n, total) => { const actual = actualJornada(n); actual.torneo.n_jornadas = total; return { actual, pers: personasJornada(), jornadas: { [n]: docJornada(n) } }; };
const cierresC = (w) => w.peticiones.filter((x) => x.metodo === 'POST' && /\/v1\/admin\/t\/[^/]+\/cierre$/.test(x.ruta)).map((x) => JSON.parse(x.cuerpo));
const cierresJ = (w) => w.peticiones.filter((x) => x.metodo === 'POST' && /\/j\/\d+\/cierre$/.test(x.ruta)).map((x) => JSON.parse(x.cuerpo));
const dialogo = async (pg) => { await pg.waitForSelector('#confirmar:not([hidden])'); return pg.textContent('#confirmar-texto'); };

(async () => {
  const b = await chromium.launch();
  const w = W.crear(), { pg } = await abrir(b, { w, ...datos(14, 14) });
  await elegir(pg); await pg.waitForSelector('#paso-cierre:not([hidden])'); await pg.click('#plegar-cierre > summary'); await pg.waitForSelector('#cierre-situacion');

  // sin crear: nada que cerrar ni reabrir
  await pg.waitForFunction(() => /todavía no existe/.test(document.querySelector('#cierre-situacion').textContent));
  assert(await pg.isDisabled('#cierre-abrir') && await pg.isDisabled('#cierre-reabrir'), 'sin crear: los dos en gris');
  bien('campeonato sin crear en el intermediario: «Cerrar» y «Reabrir» en gris con su aviso');

  await pg.click('#jornada-abrir'); await pg.waitForSelector('#jornada-estado:has-text("jornada 14 están abiertos")');
  await pg.waitForFunction(() => /está abierto/.test(document.querySelector('#cierre-situacion').textContent));
  assert(!(await pg.isDisabled('#cierre-abrir')) && await pg.isDisabled('#cierre-reabrir'), 'abierto: se puede cerrar, no reabrir');
  bien('abierto: «Cerrar el campeonato» activo y «Reabrir» en gris con aviso');

  // cerrar la jornada: DOBLE confirmación, cada una dice que se puede reabrir y cómo
  await pg.click('#jornada-cerrar'); let t = await dialogo(pg);
  assert(/Reabrir los envíos/.test(t) && /se puede reabrir|Podrás reabrirla/i.test(t), t);
  await pg.click('#confirmar-no'); assert.deepStrictEqual(cierresJ(w), [], 'no a la primera: nada sale');
  await pg.click('#jornada-cerrar'); await dialogo(pg); await pg.click('#confirmar-si'); t = await dialogo(pg);
  assert(/solo la jornada 14|no el campeonato/i.test(t) && /Reabrir los envíos/.test(t), t);
  await pg.click('#confirmar-no'); assert.deepStrictEqual(cierresJ(w), [], 'no a la segunda: nada sale');
  await pg.click('#jornada-cerrar'); await dialogo(pg); await pg.click('#confirmar-si'); await dialogo(pg); await pg.click('#confirmar-si');
  await pg.waitForSelector('#confirmar[hidden]', { state: 'attached' });
  await pg.waitForFunction(() => document.querySelector('#confirmar-texto').textContent.includes('última jornada'));
  assert.deepStrictEqual(cierresJ(w), [{ cerrada: true }]);
  bien('cerrar la jornada: dos confirmaciones, con «Reabrir» dicho; un «No» en cualquiera no manda nada');

  // la oferta de cerrar el campeonato tras la última jornada: también doble, la segunda escribiendo CERRAR
  t = await pg.textContent('#confirmar-texto'); assert(/Reabrir el campeonato/.test(t) && /60 días/.test(t) && /siguen cerradas/.test(t), t);
  await pg.click('#confirmar-si'); await pg.waitForSelector('#confirmar-escribir:not([hidden])');
  assert(await pg.isDisabled('#confirmar-si')); await pg.fill('#confirmar-escribir', 'CERRAR'); await pg.click('#confirmar-si');
  await pg.waitForFunction(() => /ya está cerrado/.test(document.querySelector('#cierre-situacion').textContent));
  assert.deepStrictEqual(cierresC(w), [{ cerrado: true }]);
  assert(await pg.isDisabled('#cierre-abrir') && !(await pg.isDisabled('#cierre-reabrir')), 'cerrado: «Cerrar» en gris, «Reabrir» activo');
  bien('cerrar el campeonato tras la última jornada: doble, con CERRAR; después «Cerrar» en gris con aviso');

  // reabrir el campeonato: doble, la segunda escribiendo REABRIR; cancela el borrado de los 60 días y las jornadas siguen cerradas
  await pg.click('#cierre-reabrir'); t = await dialogo(pg);
  assert(/60 días/.test(t) && /siguen cerradas/.test(t) && /Reabrir los envíos/.test(t), t);
  await pg.click('#confirmar-no'); assert.strictEqual(cierresC(w).length, 1, 'no: nada sale');
  await pg.click('#cierre-reabrir'); await dialogo(pg); await pg.click('#confirmar-si'); await pg.waitForSelector('#confirmar-escribir:not([hidden])');
  assert(await pg.isDisabled('#confirmar-si')); await pg.fill('#confirmar-escribir', 'REABRIR'); await pg.click('#confirmar-si');
  await pg.waitForFunction(() => /está abierto/.test(document.querySelector('#cierre-situacion').textContent));
  assert.deepStrictEqual(cierresC(w), [{ cerrado: true }, { cerrado: false }]);
  assert(await pg.isDisabled('#cierre-reabrir') && !(await pg.isDisabled('#cierre-abrir')));
  bien('reabrir el campeonato: doble (REABRIR), manda {cerrado:false} y vuelve al estado abierto');

  // cerrar a mano con el botón del apartado 6: doble, CERRAR, y dice cómo reabrir
  await pg.click('#cierre-abrir'); t = await dialogo(pg);
  assert(/Reabrir el campeonato/.test(t) && /60 días/.test(t), t); await pg.click('#confirmar-si'); t = await dialogo(pg);
  assert(/Reabrir el campeonato/.test(t), t); await pg.click('#confirmar-no'); assert.strictEqual(cierresC(w).length, 2);
  bien('«Cerrar el campeonato…»: las dos confirmaciones dicen cómo reabrir');

  // sin saber el estado (el intermediario falla al leerlo): se avisa y no se apaga nada que pueda hacer falta
  const w2 = W.crear(); w2.fallarEn = (m, ruta) => m === 'GET' && ruta === '/estado';
  const { pg: p2 } = await abrir(b, { w: w2, ...datos(14, 14) }); await elegir(p2);
  assert(!(await p2.isDisabled('#cierre-abrir')), 'sin saber el estado «Cerrar» sigue disponible'); await p2.waitForFunction(() => true); await p2.waitForFunction(() => /No he podido saber/.test(document.querySelector('#cierre-situacion').textContent));
  bien('si no se puede leer el estado: aviso claro');
  await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
