// envios.html · apartado 3: «Registrar licencias» se apaga (con aviso) si todo está registrado y coincide; se vuelve a encender si lo publicado cambia;
// «Modificar licencias» vuelve a registrar a la fuerza con doble confirmación (la segunda, escribiendo MODIFICAR). Intermediario SIMULADO, datos inventados.
// Uso: node pruebas/probar_licencias_gris.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { T, W, abrir, elegir, actualJornada, personasJornada, docJornada } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const puts = (w) => w.peticiones.filter((x) => x.metodo === 'PUT' && /\/licencias$/.test(x.ruta)).length;

(async () => {
  process.on('unhandledRejection', () => {});
  const b = await chromium.launch();
  const w = W.crear(), { pg } = await abrir(b, { w, actual: actualJornada(3), pers: personasJornada(), jornadas: { 3: docJornada(3) } });
  await elegir(pg); await pg.waitForSelector('#licencias-registrar');
  await pg.waitForFunction(() => /sin registrar/.test(document.querySelector('#licencias-resumen').textContent));
  assert(!(await pg.isDisabled('#licencias-registrar')), 'faltan licencias: el botón está encendido');
  await pg.click('#licencias-registrar'); await pg.waitForFunction(() => /oinciden con las publicadas/.test(document.querySelector('#licencias-resumen').textContent));
  assert(await pg.isDisabled('#licencias-registrar'), 'todo registrado: gris'); assert.strictEqual(puts(w), 1);
  assert(/Todas las licencias están registradas/.test(await pg.textContent('#licencias-resumen')));
  bien('con todo registrado y coincidente, «Registrar licencias» queda en gris con su aviso');

  // lo publicado cambia desde el último registro de este navegador → se enciende
  await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('tumesa.huella.')) localStorage.setItem(k, 'f'.repeat(64)); });
  await pg.selectOption('#campeonato', ''); await elegir(pg);
  await pg.waitForFunction(() => /han cambiado/.test(document.querySelector('#licencias-resumen').textContent));
  assert(!(await pg.isDisabled('#licencias-registrar')), 'licencias cambiadas: encendido');
  await pg.click('#licencias-registrar'); await pg.waitForFunction(() => /oinciden con las publicadas/.test(document.querySelector('#licencias-resumen').textContent));
  assert.strictEqual(puts(w), 2);
  bien('si lo publicado ha cambiado desde el último registro, el botón se enciende y avisa');

  // Modificar: doble confirmación, con lo que cambia para quien ya envió
  await pg.click('#licencias-modificar'); await pg.waitForSelector('#confirmar:not([hidden])');
  const t = await pg.textContent('#confirmar-texto'); assert(/ya han enviado|ya ha enviado|quien ya envió/i.test(t) && /sello no cambia|sellos no cambian/.test(t) && /4 últimas cifras/.test(t), t);
  await pg.click('#confirmar-no'); assert.strictEqual(puts(w), 2, 'no: nada sale');
  await pg.click('#licencias-modificar'); await pg.waitForSelector('#confirmar:not([hidden])'); await pg.click('#confirmar-si'); await pg.waitForSelector('#confirmar-escribir:not([hidden])');
  assert(await pg.isDisabled('#confirmar-si')); await pg.click('#confirmar-no'); assert.strictEqual(puts(w), 2);
  await pg.click('#licencias-modificar'); await pg.click('#confirmar-si'); await pg.fill('#confirmar-escribir', 'MODIFICAR'); await pg.click('#confirmar-si');
  await pg.waitForFunction(() => /Registradas/.test(document.querySelector('#licencias-estado').textContent)); assert.strictEqual(puts(w), 3);
  assert(await pg.isDisabled('#licencias-registrar'));
  bien('«Modificar licencias»: dos confirmaciones (MODIFICAR) y vuelve a registrar aunque ya estén');

  // el enlace/nota para corregir una licencia
  assert(/Excel/.test(await pg.textContent('#licencias-corregir')), 'nota de dónde se corrige');
  bien('hay una nota que dice dónde se corrige una licencia');
  await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
