// envios.html en un campeonato por equipos: forma de envío y quién envía, abrir y cerrar rondas, aceptar, escribir, anular y copiar al Excel. Contra el intermediario de verdad (equipos_worker.cjs).
// Uso: node pruebas/probar_equipos_mesa.cjs [url-base, por defecto http://localhost:8765]
'use strict';
const assert = require('assert');
const { chromium } = require('playwright');
const { T, crear: crear0, abrir, A, X } = require('./equipos_worker.cjs');
const nuevo = () => X.campeonato({ n: 8, jugadas: 0, sinJugar: 0 }), crear = (op) => crear0({ J: nuevo(), ...op });   // sin nada publicado todavía
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const igual = assert.deepStrictEqual;
const siete = (r = [350, 100], c = {}) => ({ ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((m) => [m, r])), ...c });
const texto = (pg, s) => pg.innerText(s);
async function panel(b, w, op = {}) {
  const s = await abrir(b, w, 'envios.html', { token: true, ancho: 1000, ...op });
  await s.pg.waitForSelector(`#campeonato option[value="${T}"]`, { state: 'attached' }); await s.pg.selectOption('#campeonato', T); await s.pg.waitForSelector('#eqm-situacion');
  s.nota = (re) => s.pg.waitForFunction(([src]) => { const n = document.querySelector('#eqm-nota'); return n && new RegExp(src).test(n.innerText); }, [re.source], { timeout: 8000 }).catch(async () => { throw new Error(`no sale ${re}: ${await s.pg.evaluate(() => (document.querySelector('#eqm-nota') || {}).innerText)}`); });
  s.si = async () => { await s.pg.waitForSelector('#confirmar:not([hidden])'); const t = await texto(s.pg, '#confirmar-texto'); await s.pg.click('#confirmar-si'); return t; };
  s.portapapeles = () => s.pg.evaluate(() => navigator.clipboard.readText());
  return s;
}

(async () => {
  const b = await chromium.launch();
  const apartados = [
    /* ---- desde cero: elegir la forma, quién envía y abrir ---- */
    async () => {
      const w = await crear({ forma: null }), s = await panel(b, w), { pg } = s;
      igual(await pg.locator('#paso-licencias:visible, #paso-jornada:visible, #paso-cierre:visible').count(), 0);
      await pg.click('#eqm-abrir'); await s.nota(/Elige primero cómo se envía/);
      await pg.check('#forma-mesas'); await s.nota(/Se envía por mesas/);
      await pg.selectOption('#envia-1', { index: 3 }); await pg.check('#todos-2'); assert(await pg.isDisabled('#envia-2'));
      await pg.click('#eqm-guardar'); await s.nota(/Falta elegir quién envía en: Peña Ciprés, .*Peña Higuera/);
      const e = w.db.crudo.prepare('SELECT pareja, SUM(puesto = 1) n, COUNT(*) t FROM entradas GROUP BY pareja').all().map((x) => ({ ...x }));
      igual(e.slice(0, 3), [{ pareja: 1, n: 1, t: 15 }, { pareja: 2, n: 15, t: 15 }, { pareja: 3, n: 0, t: 15 }]);
      await s.mirar('quién envía');
      await pg.click('#eqm-abrir'); assert.match(await s.si(), /Esos equipos no podrán enviar/); await s.nota(/Ronda 1 abierta/);
      igual((await w.admin('GET', '/j/1/encuentros')).encuentros.length, 8);
      await pg.reload(); await pg.selectOption('#campeonato', T); await pg.waitForSelector('#eqm-cerrar');
      igual([await pg.isChecked('#forma-mesas'), await pg.isChecked('#todos-2'), await pg.$eval('#envia-1', (x) => x.selectedIndex)], [true, true, 3]);
      // Los sellos (sello, i, d) y las claves son 22 caracteres al azar («Alba» sale por casualidad): se quitan solo esos valores y se busca en todo lo demás.
      const azar = (x) => (/^[A-Za-z0-9_-]{22}$/.test(x) ? '' : x);
      const sinAzar = (k, v) => (k === 'sello' || k === 'clave' ? azar(v) : (k === 'i' || k === 'd') && Array.isArray(v) ? v.map(azar) : v);
      const viaja = w.peticiones.map((p) => (p.cuerpo ? JSON.stringify(JSON.parse(p.cuerpo), sinAzar) : '')).join('\n'); assert(!/Alba|Peña|"9\d{4}"/.test(viaja), 'un nombre o una licencia viaja al intermediario');
      bien('se elige la forma y quién envía en cada equipo; al abrir avisa de quién falta; al volver sigue igual; no viaja ni un nombre ni una licencia');
      await s.ctx.close();
    },
    /* ---- aceptar, decidir, escribir y copiar ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1);
      await w.enviar(1, siete()); await w.enviar(2, siete([350, 100], { 4: [350, 90], 6: [100, 350] }));
      await w.enviar(3, siete([200, 350])); await w.enviar(4, siete([200, 350])); await w.enviar(5, siete([350, 0]));
      const s = await panel(b, w), { pg } = s;
      igual(await texto(pg, '#eqm-aceptar'), 'Aceptar las 12 que coinciden');
      assert.match(await texto(pg, '#m-E1-4'), /≠\s+Peña Alerce: 350 – 100\. Peña Boj: 350 – 90\./); assert.match(await texto(pg, '#m-E3-1'), /350 – 0\s+Solo Peña Enebro\./); assert.match(await texto(pg, '#enc-E1'), /Peña Alerce: ha enviado Alba Alcor Arce/); assert.match(await texto(pg, '#m-E4-1'), /Nadie ha enviado/);
      assert.match(await texto(pg, '#eqm-excel'), /Todavía no hay nada que copiar/); await s.mirar('ronda con de todo');
      bien('cada mesa dice si coincide, si no (con lo que puso cada uno), si falta uno o si no hay nada; al Excel no llega nada sin aceptar');
      await pg.click('#aceptar-E2'); await s.nota(/Aceptadas/);
      igual(await texto(pg, '#enc-E2 h3'), 'Peña Ciprés 0 – 7 Peña Drago');
      await pg.click('#copiar-E20'); await s.nota(/hoja R\.1, celda E20/); igual(await s.portapapeles(), Array(7).fill('200\t350').join('\r\n'));
      bien('«Aceptar las 7» de un encuentro y el bloque para su sitio de la hoja');
      await pg.click('#eqm-aceptar'); await s.nota(/Aceptadas/);
      igual(await pg.$$eval('#excel-E1 .eqm-celda', (l) => l.map((x) => x.textContent)), ['E8', 'E12', 'E14']); assert.match(await texto(pg, '#excel-E1'), /Por aceptar: 2 mesas/);
      await pg.click('#decidir-E1-4'); await pg.click('text=Vale lo de Peña Boj: 350 – 90'); await s.nota(/Mesa 4 aceptada/);
      await pg.click('#decidir-E1-6'); await pg.fill('#t-6-0', '350'); await pg.fill('#t-6-1', '350'); await pg.click('#eqm-form button[type=submit]'); await s.nota(/Mesa 6: .*sin empate/); igual(await pg.inputValue('#t-6-0'), '350');
      await pg.fill('#t-6-1', '101'); await pg.click('#eqm-form button[type=submit]'); await s.nota(/Escrito y aceptado/); assert.match(await texto(pg, '#m-E1-6'), /350 – 101\s+Escrita por la Mesa\. Un equipo envió otra cosa/);
      await pg.click('#copiar-E8'); igual((await s.portapapeles()).split('\r\n'), ['350\t100', '350\t100', '350\t100', '350\t90', '350\t100', '350\t101', '350\t100']);
      bien('una mesa que no coincide: vale lo de uno, o se escribe; con las 7 sale un solo bloque');
      const d = (await w.ver(2)).detalle.mesas; assert(d.every((m) => m.oficial)); igual((await w.enviar(2, { 6: [1, 350] })).error, 'mesa_decidida');
      await pg.click('#decidir-E1-6'); await pg.click('text=Quitar lo escrito'); await s.nota(/Hecho/); assert.match(await texto(pg, '#m-E1-6'), /≠/);
      await pg.click('#decidir-E1-4'); await pg.click('text=Deshacer'); await s.nota(/Hecho/); assert.match(await texto(pg, '#m-E1-4'), /≠/);
      bien('lo aceptado y lo escrito se deshacen, y vuelve a verse lo que envió cada equipo');
      await pg.click('#escribir-E4'); await pg.fill('#t-1-0', '350'); await pg.fill('#t-1-1', '20'); await pg.fill('#t-7-0', '0'); await pg.fill('#t-7-1', '175'); await s.mirar('escribir el acta');
      await pg.click('#eqm-form button[type=submit]'); await s.nota(/Escrito y aceptado/); igual(await pg.$$eval('#excel-E4 .eqm-celda', (l) => l.map((x) => x.textContent)), ['E44', 'E50']);
      bien('la Mesa escribe un acta a mano, entera o solo unas mesas');
      await s.ctx.close();
    },
    /* ---- alineaciones ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1); await w.alinear(1, w.parejas(1));
      const s = await panel(b, w), { pg } = s, n1 = (i) => A.largo(w.J.equipos[0].jugadores[i]), n2 = (i) => A.largo(w.J.equipos[1].jugadores[i]);
      assert.match(await texto(pg, '#alin-1'), /entregada/); assert.match(await texto(pg, '#alin-2'), /falta/);
      await pg.click('#ver-alin-1'); igual(await pg.$$eval('.eqm-ver li', (l) => l.map((x) => x.textContent)).then((l) => [l[0], l.length]), [`${n1(0)} y ${n1(1)}`, 7]); assert.match(await texto(pg, '#alin-1'), /no se anula: escribe la buena/); await s.mirar('ver alineación');
      await pg.click('#alinear-2'); await pg.click('#eqm-alinear button[type=submit]'); await s.nota(/al menos una pareja/);
      await pg.selectOption('#al-1-0', { label: n2(4) }); await pg.selectOption('#al-1-1', { label: n2(5) }); await pg.selectOption('#al-3-0', { label: n2(5) }); await pg.click('#eqm-alinear button[type=submit]'); await s.nota(/mesa 3 falta un jugador.*está en la mesa 1 y en la 3/);
      await pg.selectOption('#al-3-0', { label: n2(0) }); await pg.selectOption('#al-3-1', { label: n2(1) }); await s.mirar('escribir alineación'); await pg.click('#eqm-alinear button[type=submit]'); await s.nota(/Alineación guardada/); assert.match(await texto(pg, '#alin-2'), /escrita por la Mesa/);
      bien('la Mesa ve las alineaciones y escribe la de un equipo que la mandó en papel; no deja repetir a nadie ni una pareja a medias');
      const d = (await w.ver(1)).detalle; igual((await A.abrirAlineacion(w.k, { t: T, ronda: 1, equipo: 2 }, d.rival_alineacion.sobre)).map((x) => !!x), [true, false, true, false, false, false, false]);
      igual((await w.alinear(2, w.parejas(2), { version: 1 })).error, 'alineacion_cerrada');
      const lic = (e, i) => w.J.equipos[e].jugadores[i].lic;
      await pg.click('#copiar-J8'); await s.nota(/celda J8/); const c = (await s.portapapeles()).split('\r\n'); igual([c.length, c[0], c[1]], [7, [lic(0, 0), lic(0, 1), lic(1, 4), lic(1, 5)].join('\t'), [lic(0, 2), lic(0, 3), '', ''].join('\t')]);
      await s.mirar('Excel con jugadores');
      bien('los jugadores se copian para el Excel; las licencias van al portapapeles y no salen en la pantalla');
      await w.alinear(3, [[lic(0, 0), lic(0, 1)], ...Array(6).fill(null)]); await pg.click('#eqm-leer'); await pg.waitForSelector('#alin-3 .malo'); assert.match(await texto(pg, '#alin-3'), /no está en la plantilla/); igual(await pg.locator('#excel-E2').count(), 0);
      bien('una alineación con alguien de otro equipo se señala y no se puede copiar');
      await s.ctx.close();
    },
    /* ---- otro cambia algo mientras se mira; suplantación; cerrar y reabrir ---- */
    async () => {
      const w = await crear({ forma: 'mesas' }); await w.abrirRonda(1); await w.enviar(1, { 1: [350, 7], 2: [350, 8] }); await w.enviar(2, { 1: [350, 9] });
      const s = await panel(b, w), { pg } = s;
      await pg.click('#decidir-E1-1'); await w.enviar(1, { 1: [350, 11] }); await pg.click('text=Vale lo de Peña Alerce: 350 – 7'); await s.nota(/Alguien ha cambiado algo/);
      assert.match(await texto(pg, '#m-E1-1'), /350 – 11/); assert.match(await texto(pg, '#eqm-excel'), /Todavía no hay nada/);
      bien('si un equipo cambia una mesa mientras la miras, no se acepta: se enseña lo nuevo');
      await pg.click('#anular-E1-i'); assert.match(await s.si(), /Peña Alerce \(2 mesas\).*podrá volver a enviarlo/); await s.nota(/Anulado/); assert.match(await texto(pg, '#enc-E1'), /Peña Alerce: no ha enviado nada/);
      igual((await w.enviar(1, { 1: [350, 9] })).status, 200); await pg.click('#eqm-leer'); await pg.waitForSelector('#aceptar-E1');
      bien('lo que mandó otro en nombre del capitán se anula, y él puede enviar lo suyo');
      await pg.click('#forma-actas'); await s.nota(/Hay una ronda abierta con envíos/); assert(await pg.isChecked('#forma-mesas'));
      await pg.click('#eqm-cerrar'); assert.match(await s.si(), /Quedan 28 mesas sin aceptar.*Se puede reabrir/); assert.match(await s.si(), /Última comprobación/); await s.nota(/Ronda 1 cerrada/);
      igual((await w.enviar(2, { 3: [1, 350] })).error, 'jornada_cerrada'); await pg.click('#aceptar-E1'); await s.nota(/Aceptadas/);
      await pg.click('#eqm-reabrir'); await s.nota(/abierta otra vez/); igual((await w.enviar(2, { 3: [1, 350] })).status, 200);
      bien('cerrar pide dos confirmaciones y dice que se puede reabrir; cerrada, la Mesa sigue aceptando; la forma no cambia con envíos');
      await pg.click('#eqm-cerrar-todo'); await s.si(); await pg.waitForSelector('#confirmar-escribir:visible'); assert(await pg.isDisabled('#confirmar-si')); await pg.fill('#confirmar-escribir', 'CERRAR'); await pg.click('#confirmar-si'); await s.nota(/Campeonato cerrado/);
      await pg.click('#eqm-reabrir-todo'); await s.si(); await s.nota(/abierto otra vez/);
      bien('cerrar el campeonato entero: dos confirmaciones, y se reabre');
      await s.ctx.close();
    },
    /* ---- se pone al día, no toca lo que se escribe, y lo publicado manda ---- */
    async () => {
      const J = X.campeonato({ n: 8, jugadas: 1 }), w = await crear({ J, forma: 'mesas' }); await w.abrirRonda(1); await w.abrirRonda(2);
      const s = await panel(b, w, { reloj: true }), { pg } = s;
      igual(await pg.inputValue('#eqm-ronda'), '2');
      await w.enviar(7, { 1: [350, 3] }, { ronda: 2 }); await pg.clock.runFor(21000); await pg.waitForFunction(() => /Solo Peña/.test(document.querySelector('#m-E1-1').innerText));
      await pg.click('#decidir-E1-1'); await pg.fill('#t-1-0', '12'); await w.enviar(5, { 1: [350, 3] }, { ronda: 2 }); await pg.clock.runFor(45000); await pg.waitForTimeout(100); igual(await pg.inputValue('#t-1-0'), '12');
      bien('se pone al día sola cada 20 s, salvo mientras se está escribiendo');
      await pg.selectOption('#eqm-ronda', '1'); await pg.waitForSelector('#m-E1-1');
      const web = J.encuentros[0].mesas[0].tantos, otra = web[0] === 350 ? [350, web[1] - 1] : [web[0] - 1, 350];
      await w.enviar(1, { 1: otra, 2: J.encuentros[0].mesas[1].tantos }); await w.enviar(2, { 1: otra, 2: J.encuentros[0].mesas[1].tantos }); await pg.click('#eqm-leer'); await pg.click('#aceptar-E1'); await s.nota(/Aceptadas/);
      const t = await texto(pg, '#excel-E1'); assert.match(t, /La web tiene otro resultado en la mesa 1/); assert.match(t, /Los tantos ya están en la web/); igual(await pg.locator('#excel-E1 button').count(), 0);
      bien('si la web ya tiene la mesa, manda la web y lo dice');
      await s.ctx.close();
    },
    /* ---- móvil, un sobre manipulado y el token ---- */
    async () => {
      const J = nuevo(); J.equipos[0].nombre = 'Peña de los Amigos del Dominó de la Avenida Interminable'; J.equipos[1].nombre = 'Supercalifragilisticoespialidosos';
      const w = await crear({ J, forma: 'actas' }); await w.abrirRonda(1); await w.enviar(1, siete()); await w.enviar(2, siete([350, 100], { 2: [100, 350] }));
      const e = w.db.crudo.prepare("SELECT sobre FROM envios WHERE mesa = '3' LIMIT 1").get().sobre; w.db.crudo.prepare("UPDATE envios SET sobre = ? WHERE mesa = '5'").run(e);
      const s = await panel(b, w, { ancho: 320 }), { pg } = s;
      assert.match(await texto(pg, '#m-E1-5'), /no se puede leer/); igual(await texto(pg, '#aceptar-E1'), 'Aceptar las 5 que coinciden');
      await s.mirar('320 px'); await pg.click('#decidir-E1-2'); await s.mirar('320 px, decidiendo'); await pg.click('#escribir-E1'); await s.mirar('320 px, acta');
      await pg.click('#eqm-aceptar'); await s.nota(/Aceptadas/); await s.mirar('320 px, Excel');
      bien('a 320 px y con nombres larguísimos no se corta nada; un sobre cambiado de mesa no cuenta aunque el servidor diga que coincide');
      w.entorno.HUELLA_TOKEN_ADMIN = '0'.repeat(64); await pg.click('#eqm-leer'); await s.nota(/no acepta el token/);
      await s.ctx.close();
    },
  ];
  try { await Promise.all(apartados.map((f) => f())); } finally { await b.close(); }
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 24).join('\n'), (e.stack || '').split('\n').filter((l) => /probar_equipos_mesa/.test(l)).slice(0, 2).join('\n')); process.exit(1); });
