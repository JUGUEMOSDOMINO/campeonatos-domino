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
  s.plantilla = async (equipo) => { if (!await s.pg.$eval('#plantilla-' + equipo, (d) => d.open)) await s.pg.click(`#plantilla-${equipo} > summary`); };
  s.elegidos = (equipo) => s.pg.$$eval(`#elegidos-${equipo} li > span`, (l) => l.map((x) => x.textContent));
  return s;
}
// «licencia · nombre y apellidos» del jugador n (desde 1) de un equipo, y quién puede enviar según el intermediario
const ficha = (w, equipo, n) => { const p = w.J.equipos[equipo - 1].jugadores[n - 1]; return `${p.lic} · ${A.largo(p)}`; };
const casilla = (equipo, n) => `#envia-${equipo}-${n - 1}`;
const envian = (w, equipo) => w.db.crudo.prepare('SELECT COUNT(*) n FROM entradas WHERE pareja = ? AND puesto = 1').get(equipo).n;

(async () => {
  const b = await chromium.launch();
  const apartados = [
    /* ---- el buscador de la plantilla ---- */
    async () => {
      const J = nuevo(), js = J.equipos[0].jugadores;
      Object.assign(js[1], { lic: '46/9273', nombre: 'Íñigo', apellido1: 'Íscar', apellido2: 'Ibáñez' }); Object.assign(js[2], { lic: null });
      const w = await crear({ J, forma: 'mesas' }), s = await panel(b, w), { pg } = s;
      await s.plantilla(1);
      igual(await pg.locator('#lista-1 li').count(), 14);                            // quien no tiene licencia no puede enviar
      const salen = async (texto) => { await pg.fill('#busca-1', texto); return pg.$$eval('#lista-1 li:not([hidden]) label', (l) => l.map((x) => x.textContent)); };
      const inigo = ['46/9273 · Íñigo Íscar Ibáñez'];
      for (const t of ['46/9273', '469273', '46 9273', ' 46 / 9273 ', '6/92', '46/', '9273', 'inigo', 'IBAÑEZ', 'ibanez inigo', 'íñi isc', 'iscar 9273']) igual(await salen(t), inigo, t);
      igual(await salen('90104'), [ficha(w, 1, 4)]); igual(await salen('0104'), [ficha(w, 1, 4)]);      // entera y las 4 últimas cifras
      igual((await salen('011')).length, 6); igual(await salen('arce alba'), [ficha(w, 1, 1)]);
      igual(await salen('zzz'), []); igual(await pg.textContent('#nada-1'), 'No encuentro a nadie con «zzz».');
      igual(await salen('99999'), []); igual(await pg.isVisible('#nada-1'), true);
      igual(await s.elegidos(1), [ficha(w, 1, 1)]);                                  // buscar no borra lo elegido
      await salen('inigo'); await pg.check(casilla(1, 2)); igual((await salen('')).length, 14); igual(await pg.textContent('#nada-1'), '');
      igual(await s.elegidos(1), [ficha(w, 1, 1), '46/9273 · Íñigo Íscar Ibáñez']);
      // Con teclado: se escribe, se tabula hasta la casilla, se marca con la barra y se quita con Intro. Lo escrito sigue aunque el panel se repinte.
      await pg.focus('#busca-1'); await pg.keyboard.type('dario'); igual(await pg.locator('#lista-1 li:visible').count(), 1); await pg.focus('#busca-1'); await pg.keyboard.press('Tab'); await pg.keyboard.press('Space');
      igual((await s.elegidos(1)).length, 3); igual(await pg.getByRole('checkbox', { name: ficha(w, 1, 4) }).isChecked(), true);
      await pg.focus(`[aria-label="Quitar a ${ficha(w, 1, 4)} de ${J.equipos[0].nombre}"]`); await pg.keyboard.press('Enter');
      igual((await s.elegidos(1)).length, 2); assert.match(await pg.evaluate(() => document.activeElement.getAttribute('aria-label')), /^Quitar a 46\/9273/);
      await pg.check('#todos-2'); igual([await pg.inputValue('#busca-1'), await pg.$eval('#plantilla-1', (d) => d.open)], ['dario', true]);
      await pg.click('#eqm-guardar'); await s.nota(/Guardado/); igual(envian(w, 1), 2);
      const viaja = w.peticiones.map((p) => (p.cuerpo || '') + p.ruta).join('\n'), queda = await pg.evaluate(() => location.href + JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
      for (const x of [viaja, queda, s.consola.join('\n')]) assert(!/46\\?\/9273|469273|Íñigo|Ibáñez|\b901\d\d\b|inigo|dario/.test(x), 'sale una licencia, un nombre o lo buscado');
      await s.mirar('buscador');
      bien('busca por licencia entera, en parte o las 4 últimas cifras, y por nombre sin tildes en cualquier orden; si no hay nadie lo dice; se maneja con el teclado y nada de eso sale del panel');
      await s.ctx.close();
    },
    /* ---- dos del mismo equipo, y una tercera sin permiso ---- */
    async () => {
      for (const forma of ['mesas', 'actas']) {
        const w = await crear({ forma }); await w.registrar({ 1: [1, 2] }); await w.abrirRonda(1);
        const todas = forma === 'actas' ? siete() : { 1: [350, 100] };
        igual((await w.enviar(1, todas, { n: 1 })).status, 200);
        const r = await w.enviar(1, { 1: [350, 222] }, { n: 2 });                     // la segunda corrige lo de la primera
        igual([r.status, r.detalle.mesas[0].envio.version], [200, 2]);
        igual((await w.ver(1)).detalle.mesas[0].envio.version, 2);
        await assert.rejects(w.enviar(1, { 1: [350, 1] }, { n: 3 }));                  // sin permiso no ve las mesas: no llega ni a enviar
        const t = await w.jugador(1, 3, 'j/1/acta', { grupo: 'E1', filas: [await w.fila(1, 1, [350, 1], 2)] });
        igual([t.status, t.error], [403, 'no_envia']);
        const s = await panel(b, w);
        assert.match(await texto(s.pg, '#m-E1-1'), /350 – 222/); assert.match(await texto(s.pg, '#enc-E1'), /ha enviado Bruno Brezo Barca/);
        await s.ctx.close();
      }
      bien('dos del mismo equipo envían, «por mesas» y «por actas», y la segunda corrige a la primera; una tercera sin permiso no puede');
    },
    /* ---- todos elegidos uno a uno ---- */
    async () => {
      for (const forma of ['mesas', 'actas']) {
        const w = await crear({ forma }), s = await panel(b, w), { pg } = s;
        await s.plantilla(1); for (let n = 2; n <= 15; n++) await pg.check(casilla(1, n));
        if (forma === 'mesas') assert.match(await texto(pg, '#quien-1'), /Has elegido a toda la plantilla.*en qué mesa juega/);
        else assert.doesNotMatch(await texto(pg, '#quien-1'), /toda la plantilla/);
        await pg.click('#eqm-guardar'); await s.nota(/Guardado/); igual(envian(w, 1), 15);
        await pg.reload(); await pg.selectOption('#campeonato', T); await pg.waitForSelector('#eqm-situacion');
        if (forma === 'mesas') {
          igual([await pg.isChecked('#todos-1'), await s.elegidos(1)], [true, []]); assert.match(await texto(pg, '#quien-1'), /Pueden enviar los 15 de la plantilla/);
          await s.plantilla(1); igual([await pg.isChecked(casilla(1, 7)), await pg.isDisabled(casilla(1, 7))], [true, true]);
          await pg.uncheck('#todos-1'); igual([await s.elegidos(1), await pg.isChecked(casilla(1, 7))], [[], false]);
          await pg.check('#todos-1');
        } else {
          igual(await s.elegidos(1), Array.from({ length: 15 }, (_, i) => ficha(w, 1, i + 1)));
        }
        await pg.click('#eqm-guardar'); await s.nota(/Guardado/); igual(envian(w, 1), 15);      // volver a guardar no quita a nadie
        await pg.click('#eqm-abrir'); await s.nota(/Ronda 1 abierta/);
        const j = await abrir(b, w, `resultado.html?t=${T}`); await j.pg.fill('#licencia', w.J.equipos[0].jugadores[3].lic.slice(-4)); await j.pg.click('#form-licencia button'); await j.pg.waitForSelector('#t-ronda');
        if (forma === 'mesas') { await j.pg.click('#mi-mesa-2'); await j.pg.waitForSelector('#form-mesa'); } else igual(await j.pg.locator('#mi-mesa-1').count(), 0);
        await j.mirar(forma + ': pantalla del jugador'); await j.ctx.close(); await s.ctx.close();
      }
      bien('todos elegidos uno a uno: «por mesas» queda como la casilla (cada jugador dice su mesa); «por actas» salen los quince; la pantalla del jugador va bien');
    },
    /* ---- un elegido que ya no está en la plantilla de la jornada ---- */
    async () => {
      const J = nuevo(), cedido = J.equipos[0].jugadores[1];
      J.equipos[1].jugadores.push({ ...cedido, cedido_de: 1, desde_jornada: 2 });
      const w = await crear({ J, forma: 'mesas' }); await w.registrar({ 1: [1, 2] });
      const s = await panel(b, w), { pg } = s, ronda = String(J.encuentros.find((x) => x.jornada === 2).ronda);
      await pg.selectOption('#eqm-ronda', ronda); await pg.waitForSelector('#eqm-abrir');
      assert.match((await s.elegidos(1))[1], /Bruno Brezo Barca: no está en la plantilla de la jornada 2 y no podrá enviar/);
      await pg.click('#eqm-abrir'); await pg.waitForSelector('#confirmar:not([hidden])');
      const t = await texto(pg, '#confirmar-texto'); assert.match(t, /Ya no están en la plantilla de su equipo en la jornada 2 y no podrán enviar por él: Bruno Brezo Barca \(Peña Alerce\)\./); assert.doesNotMatch(t, /9\d{4}|quién envía en: Peña Alerce/);
      await pg.click('#confirmar-no'); await pg.click('#eqm-guardar'); await s.nota(/Se ha quitado a quien ya no está en la plantilla: Bruno Brezo Barca/);
      igual([envian(w, 1), await s.elegidos(1)], [1, [ficha(w, 1, 1)]]);
      bien('si alguien elegido ya no está en la plantilla de esa jornada, se dice en el panel, al abrir la ronda y al guardar');
      await s.ctx.close();
    },
    /* ---- diez equipos de cuarenta, a 320 px ---- */
    async () => {
      const J = X.campeonato({ n: 10, jugadas: 0, sinJugar: 0 });
      for (const e of J.equipos) { e.nombre += ' de los Amigos del Dominó Interminable'; for (let k = 16; k <= 40; k++) e.jugadores.push({ ...e.jugadores[(k - 1) % 15], lic: X.lic(e.id, k), apellido2: 'Supercalifragilisticoespialidoso' }); }
      const w = await crear({ J, forma: 'mesas' }); await w.registrar(Object.fromEntries(J.equipos.map((e) => [e.id, [1, 16, 40]])));
      const s = await panel(b, w, { ancho: 320 }), { pg } = s;
      for (const e of J.equipos) await s.plantilla(e.id);
      igual([await pg.locator('.eqm-plantilla li').count(), await pg.locator('.eqm-elegidos li').count()], [400, 30]);
      await s.mirar('320 px, diez plantillas abiertas');
      await pg.fill('#busca-10', 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'); await s.mirar('320 px, sin resultados');
      bien('con diez equipos de cuarenta y nombres larguísimos no se corta nada a 320 px');
      await s.ctx.close();
    },
    /* ---- varias personas por equipo ---- */
    async () => {
      const w = await crear({ forma: 'mesas' }), s = await panel(b, w), { pg } = s;
      igual(await s.elegidos(1), [ficha(w, 1, 1)]);                                  // lo guardado hasta ahora, con una sola persona
      await s.plantilla(1);
      igual(await pg.textContent('#lista-1 li:first-child label'), ficha(w, 1, 1));
      await pg.check(casilla(1, 5)); await pg.check(casilla(1, 3));
      igual(await s.elegidos(1), [1, 3, 5].map((n) => ficha(w, 1, n)));
      await s.mirar('tres elegidos'); await pg.click('#eqm-guardar'); await s.nota(/Guardado/); igual(envian(w, 1), 3);
      await pg.reload(); await pg.selectOption('#campeonato', T); await pg.waitForSelector('#eqm-situacion');
      igual(await s.elegidos(1), [1, 3, 5].map((n) => ficha(w, 1, n)));
      await s.plantilla(1); igual([await pg.isChecked(casilla(1, 3)), await pg.isChecked(casilla(1, 2)), await pg.isChecked('#todos-1')], [true, false, false]);
      await pg.click(`[aria-label="Quitar a ${ficha(w, 1, 3)} de ${w.J.equipos[0].nombre}"]`);
      igual([await s.elegidos(1), await pg.isChecked(casilla(1, 3))], [[ficha(w, 1, 1), ficha(w, 1, 5)], false]);
      await pg.click('#eqm-guardar'); await s.nota(/Guardado/); igual(envian(w, 1), 2);
      bien('se elige a tres de un equipo, con la licencia delante; al volver salen los tres; se quita a uno y se guarda');
      await s.ctx.close();
    },
    /* ---- desde cero: elegir la forma, quién envía y abrir ---- */
    async () => {
      const w = await crear({ forma: null }), s = await panel(b, w), { pg } = s;
      igual(await pg.locator('#paso-licencias:visible, #paso-jornada:visible, #paso-cierre:visible').count(), 0);
      await pg.click('#eqm-abrir'); await s.nota(/Elige primero cómo se envía/);
      await pg.check('#forma-mesas'); await s.nota(/Se envía por mesas/);
      await s.plantilla(1); await pg.check(casilla(1, 3)); await s.plantilla(2); await pg.check('#todos-2'); assert(await pg.isDisabled(casilla(2, 1)));
      await pg.click('#eqm-guardar'); await s.nota(/Falta elegir quién envía en: Peña Ciprés, .*Peña Higuera/);
      const e = w.db.crudo.prepare('SELECT pareja, SUM(puesto = 1) n, COUNT(*) t FROM entradas GROUP BY pareja').all().map((x) => ({ ...x }));
      igual(e.slice(0, 3), [{ pareja: 1, n: 1, t: 15 }, { pareja: 2, n: 15, t: 15 }, { pareja: 3, n: 0, t: 15 }]);
      await s.mirar('quién envía');
      await pg.click('#eqm-abrir'); assert.match(await s.si(), /Esos equipos no podrán enviar/); await s.nota(/Ronda 1 abierta/);
      igual((await w.admin('GET', '/j/1/encuentros')).encuentros.length, 8);
      await pg.reload(); await pg.selectOption('#campeonato', T); await pg.waitForSelector('#eqm-cerrar');
      igual([await pg.isChecked('#forma-mesas'), await pg.isChecked('#todos-2'), await s.elegidos(1)], [true, true, [ficha(w, 1, 3)]]);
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
      const s = await panel(b, w), { pg } = s;
      assert.match(await texto(pg, '#alin-1'), /entregada/); assert.match(await texto(pg, '#alin-2'), /falta/);
      await pg.click('#ver-alin-1'); igual(await pg.$$eval('.eqm-ver li', (l) => l.map((x) => x.textContent)).then((l) => [l[0], l.length]), [`${ficha(w, 1, 1)} y ${ficha(w, 1, 2)}`, 7]); assert.match(await texto(pg, '#alin-1'), /no se anula: escribe la buena/); await s.mirar('ver alineación');
      igual(await pg.locator('#copiar-alin-1, #excel-alin-1').count(), 0);                                          // sin aceptar no se copia
      // Al corregir, los desplegables llevan la licencia delante; al cerrar, no queda ninguna fuera de «quién envía».
      const opciones = (id) => pg.$$eval(id + ' option', (l) => l.map((x) => x.textContent));
      const fuera = async () => { const t = await pg.evaluate(() => { const c = document.documentElement.cloneNode(true); for (const x of c.querySelectorAll('#eqm-forma')) x.remove(); return c.textContent + location.href + JSON.stringify(localStorage) + JSON.stringify(sessionStorage); }); assert(!/(?<![0-9A-Za-z])9\d{4}(?![0-9A-Za-z])/.test(t + s.consola.join('\n')), 'una licencia fuera de las alineaciones'); };
      await pg.click('#alinear-1'); igual(await opciones('#al-1-0'), ['—', ...w.J.equipos[0].jugadores.map((_, i) => ficha(w, 1, i + 1))]);
      igual(await pg.$eval('#al-1-1', (x) => x.selectedOptions[0].textContent), ficha(w, 1, 2)); await s.mirar('corregir alineación');
      await pg.click('#eqm-alinear >> text=Dejarlo'); await fuera();
      bien('la Mesa ve las alineaciones recibidas, con la licencia delante de cada nombre al verlas y al corregirlas; sin aceptar no hay nada que copiar');

      // Aceptar lo que se está viendo: si el equipo la cambia entretanto, no se acepta.
      const lic = (e, i) => w.J.equipos[e].jugadores[i].lic;
      await w.alinear(1, w.parejas(1, 2), { version: 1 }); await pg.click('#aceptar-alin-1'); await s.nota(/Peña Alerce ha cambiado su alineación mientras la mirabas\. No se ha aceptado/);
      igual({ ...w.db.crudo.prepare('SELECT version, quien IS NULL AS mesa FROM alineaciones WHERE equipo = 1').get() }, { version: 2, mesa: 0 });
      await pg.click('#aceptar-alin-1'); await s.nota(/Alineación de Peña Alerce aceptada/);
      assert.match(await texto(pg, '#alin-1'), /aceptada por la Mesa de Control Informático/); igual(await pg.locator('#aceptar-alin-1').count(), 0);
      igual(await A.abrirAlineacion(w.k, { t: T, ronda: 1, equipo: 1 }, (await w.ver(1)).detalle.alineacion.sobre), w.parejas(1, 2));        // la misma que envió
      bien('«Aceptar» guarda como buena la que la Mesa está viendo; si el equipo la ha cambiado, avisa y no la acepta');

      igual((await w.alinear(1, w.parejas(1), { version: 3 })).error, 'alineacion_cerrada');
      const rival = (await w.ver(2)).detalle; igual([rival.rival_alineacion, rival.rival_alineada], [null, true]);                 // aceptar no enseña nada antes de tiempo
      bien('aceptada, el equipo ya no la cambia; y el rival sigue sin verla mientras no entregue la suya');

      await pg.click('#alinear-2'); igual(await pg.$$eval('#al-1-0 option', (l) => l[1].textContent), ficha(w, 2, 1)); await pg.click('#eqm-alinear button[type=submit]'); await s.nota(/al menos una pareja/);
      await pg.selectOption('#al-1-0', { label: ficha(w, 2, 4 + 1) }); await pg.selectOption('#al-1-1', { label: ficha(w, 2, 5 + 1) }); await pg.selectOption('#al-3-0', { label: ficha(w, 2, 5 + 1) }); await pg.click('#eqm-alinear button[type=submit]'); await s.nota(/mesa 3 falta un jugador.*está en la mesa 1 y en la 3/);
      await pg.selectOption('#al-3-0', { label: ficha(w, 2, 0 + 1) }); await pg.selectOption('#al-3-1', { label: ficha(w, 2, 1 + 1) });
      for (const [m, a, c] of [[4, 2, 3], [5, 6, 7], [6, 8, 9]]) { await pg.selectOption(`#al-${m}-0`, { label: ficha(w, 2, a + 1) }); await pg.selectOption(`#al-${m}-1`, { label: ficha(w, 2, c + 1) }); }
      await s.mirar('escribir alineación'); await pg.click('#eqm-alinear button[type=submit]'); await s.nota(/Alineación guardada/); assert.match(await texto(pg, '#alin-2'), /aceptada por la Mesa de Control Informático/);
      const d = (await w.ver(1)).detalle; igual((await A.abrirAlineacion(w.k, { t: T, ronda: 1, equipo: 2 }, d.rival_alineacion.sobre)).map((x) => !!x), [true, false, true, true, true, true, false]);
      igual((await w.alinear(2, w.parejas(2), { version: 1 })).error, 'alineacion_cerrada');
      bien('la Mesa escribe la de un equipo que la mandó en papel; no deja repetir a nadie ni una pareja a medias');

      // Copiar para la hoja A.n: al lado de cada una y en «Para el Excel». 7 parejas el local (J9), 5 el visitante (J48).
      assert.match(await texto(pg, '#alin-1'), /hoja A\.1, celda J9\. Pegar valores/); assert.match(await texto(pg, '#alin-2'), /hoja A\.1, celda J48\. Pegar valores/);
      const hoja = async (boton, celda) => { await pg.click(boton); await s.nota(new RegExp(`hoja A\\.1, celda ${celda}, con «Pegar valores»`)); return (await s.portapapeles()).split('\r\n'); };
      const siete7 = w.parejas(1, 2).flatMap((p, i) => p.map((l) => `${l}\t${i + 1}`));
      igual(await hoja('#copiar-alin-1', 'J9'), siete7); igual(siete7.length, 14);
      const cinco = [[4, 5], null, [0, 1], [2, 3], [6, 7], [8, 9]].flatMap((p, i) => (p ? p.map((j) => `${lic(1, j)}\t${i + 1}`) : [])).concat(Array(4).fill('\t'));
      igual(await hoja('#copiar-alin-2', 'J48'), cinco);
      assert.match(await texto(pg, '#eqm-excel'), /del 28\/12 o posterior/);
      assert.match(await texto(pg, '#excel-E1'), /Alineación de Peña Alerce: hoja A\.1, celda J9\. Pegar valores[^]*Alineación de Peña Boj: hoja A\.1, celda J48\. Pegar valores/);
      await pg.evaluate(() => navigator.clipboard.writeText('')); igual(await hoja('#excel-alin-1', 'J9'), siete7); igual(await hoja('#excel-alin-2', 'J48'), cinco);
      igual(await pg.locator('text=Copiar los jugadores').count(), 0);
      await s.mirar('Excel con alineaciones');
      await fuera(); assert(!/9\d{4}/.test(await texto(pg, '#eqm-nota')));
      bien('cada alineación aceptada se copia para la hoja A.n, con su celda; las licencias van al portapapeles y no salen en esa parte de la pantalla');
      await w.alinear(3, [[lic(0, 0), lic(0, 1)], ...Array(6).fill(null)]); await pg.click('#eqm-leer'); await pg.waitForSelector('#alin-3 .malo'); assert.match(await texto(pg, '#alin-3'), /no está en la plantilla/);
      igual(await pg.locator('#aceptar-alin-3, #copiar-alin-3, #excel-E2').count(), 0);
      bien('una alineación con alguien de otro equipo se señala y no se puede aceptar ni copiar');
      await s.ctx.close();
    },
    /* ---- aceptar con el móvil del equipo delante, y el quinto encuentro ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1); await w.alinear(1, w.parejas(1));
      const m = await abrir(b, w, `resultado.html?t=${T}`); await m.pg.fill('#licencia', w.J.equipos[0].jugadores[0].lic.slice(-4)); await m.pg.click('#form-licencia button');
      await m.pg.click('#cambiar-alineacion'); await m.pg.waitForSelector('#hoja-alineacion');
      const s = await panel(b, w), { pg } = s; await pg.click('#aceptar-alin-1'); await s.nota(/aceptada/);
      await m.pg.selectOption('#mesa-de-0', ''); await m.pg.selectOption('#mesa-de-1', ''); await m.pg.click('#entregar'); await m.pg.click('#si-entregar');
      await m.pg.waitForFunction(() => /ya ha aceptado vuestra alineación/.test(document.querySelector('#app').innerText));
      assert.match(await texto(m.pg, '#app'), /aceptada por la Mesa de Control Informático/); igual(await m.pg.locator('#hoja-alineacion, #cambiar-alineacion').count(), 0);
      igual(w.db.crudo.prepare('SELECT version FROM alineaciones WHERE equipo = 1').get().version, 2);
      await m.mirar('aceptada, en el móvil'); await m.ctx.close(); await s.ctx.close();
      bien('si la Mesa la acepta mientras el equipo la está cambiando, el cambio no entra y el móvil dice que está aceptada');
    },
    async () => {
      const J = X.campeonato({ n: 10, jugadas: 0, sinJugar: 0 }), w = await crear({ J, forma: 'actas' }); await w.abrirRonda(1);
      const x = A.encuentrosDe(J, 1)[4]; await w.alinear(x.local, w.parejas(x.local)); await w.alinear(x.visitante, w.parejas(x.visitante));
      const s = await panel(b, w), { pg } = s;
      for (const [id, celda] of [[x.local, 'J321'], [x.visitante, 'J360']]) {
        await pg.click('#aceptar-alin-' + id); await s.nota(/aceptada/); await pg.click('#copiar-alin-' + id); await s.nota(new RegExp('celda ' + celda));
        igual((await s.portapapeles()).split('\r\n'), w.parejas(id).flatMap((p, i) => p.map((l) => `${l}\t${i + 1}`)));
      }
      bien('en el quinto encuentro de la ronda, las celdas son J321 y J360');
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
      for (const e of w.J.equipos) for (const p of e.jugadores) p.apellido2 = 'Supercalifragilisticoespialidoso';
      await w.alinear(1, w.parejas(1)); await pg.reload(); await pg.selectOption('#campeonato', T); await pg.waitForSelector('#ver-alin-1');
      await pg.click('#ver-alin-1'); await s.mirar('320 px, viendo la alineación'); await pg.click('#alinear-1');
      // El desplegable cerrado recorta un nombre largo: debajo va entero.
      igual(await pg.$eval('#al-1-0-elegido', (x) => [x.textContent, x.getClientRects().length > 0, x.scrollWidth <= x.clientWidth]), [ficha(w, 1, 1), true, true]);
      await pg.selectOption('#al-1-0', ''); igual(await pg.textContent('#al-1-0-elegido'), ''); await pg.selectOption('#al-1-0', { label: ficha(w, 1, 3) }); igual(await pg.textContent('#al-1-0-elegido'), ficha(w, 1, 3));
      await s.mirar('320 px, corrigiendo la alineación');
      w.entorno.HUELLA_TOKEN_ADMIN = '0'.repeat(64); await pg.click('#eqm-leer'); await s.nota(/no acepta el token/);
      await s.ctx.close();
    },
  ];
  try { await Promise.all(apartados.map((f) => f())); } finally { await b.close(); }
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 24).join('\n'), (e.stack || '').split('\n').filter((l) => /probar_equipos_mesa/.test(l)).slice(0, 2).join('\n')); process.exit(1); });
