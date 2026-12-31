// resultado.html en un campeonato por equipos: entrar, enviar mesa a mesa, corregir, sin conexión y con el móvil de cada jugador. Contra el intermediario de verdad (equipos_worker.cjs).
// Uso: node pruebas/probar_equipos_envio.cjs [url-base, por defecto http://localhost:8765]
'use strict';
const assert = require('assert');
const { chromium } = require('playwright');
const { T, crear, abrir, A, X } = require('./equipos_worker.cjs');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const igual = assert.deepStrictEqual, URL_ = `resultado.html?t=${T}`;
const cifras = (equipo, n = 1) => X.campeonato({ n: 8 }).equipos[equipo - 1].jugadores[n - 1].lic.slice(-4);
async function entrar(pg, equipo, n = 1) { await pg.fill('#licencia', cifras(equipo, n)); await pg.click('#form-licencia button'); await pg.waitForSelector('.eq-yo'); }
const texto = (pg, s = '#app') => pg.innerText(s);
// La alineación propia ya entregada: los renglones de cada mesa, como se leen.
const conLicencia = (pg) => pg.$$eval('.eq-con-lic', (l) => l.map((x) => [...x.querySelectorAll('span')].map((y) => y.textContent)));
async function poner(pg, n, { g, p, t, c, d }) {
  await pg.click('#abrir-' + n);
  await rellenar(pg, n, { g, p, t, c, d });
  await pg.click('#form-mesa button[type=submit]');
}
async function rellenar(pg, n, { g, p, t, c, d }) {
  if (d) { await pg.check('#f' + n); return pg.check(`#d${n}${d}`); }
  await pg.check(`#g${n}${g}`); await pg.fill('#p' + n, String(p));
  if (t) { await pg.check('#t' + n); await pg.fill('#c' + n, String(c)); }
}

const poner2 = async (pg, n) => { await pg.check(`#g${n}n`); await pg.fill('#p' + n, String(10 * n)); };

// Pasan esos segundos. A trozos y con una pausa de verdad en cada uno: las peticiones van fuera del reloj simulado y, de golpe, caducarían.
const pasan = async (pg, s) => { for (; s > 0; s -= 5) { await pg.clock.runFor(Math.min(s, 5) * 1000); await pg.waitForTimeout(40); } };

(async () => {
  const b = await chromium.launch();
  // Cada apartado lleva su intermediario y su ventana: van a la vez.
  const apartados = [
    /* ---- entrar ---- */
    async () => {
      const w = await crear({ forma: 'mesas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_), { pg } = s;
      await pg.waitForSelector('#licencia'); await s.mirar('entrar');
      await pg.fill('#licencia', '12'); await pg.click('#form-licencia button');
      assert.match(await texto(pg, '#licencia-msg'), /4 últimas cifras/);
      await pg.fill('#licencia', '7777'); await pg.click('#form-licencia button');
      assert.match(await texto(pg, '#licencia-msg'), /en las plantillas/);
      igual(w.peticiones.length, 0);
      bien('unas cifras mal escritas o que no son de nadie se dicen sin preguntar al intermediario: no gastan intentos');
      await entrar(pg, 1);
      const t = await texto(pg);
      assert.match(t, /Alba Alcor Arce · Peña Alerce/); assert.match(t, /Ronda 1: contra Peña Boj/); igual((t.match(/Sin enviar\./g) || []).length, 7);
      await s.mirar('por mesas a 320 px');
      await pg.reload(); await pg.waitForSelector('.eq-mesas');
      bien('el capitán entra con 4 cifras y ve su encuentro y sus 7 mesas; al volver no las teclea otra vez');
      await pg.click('text=No soy yo'); await pg.waitForSelector('#licencia');
      igual(await pg.evaluate(() => Object.keys(localStorage).filter((k) => /licencia|borrador/.test(k))), []);
      await entrar(pg, 1, 3);
      assert.match(await texto(pg), /envía los resultados otra persona/); igual(w.db.crudo.prepare('SELECT COUNT(*) n FROM fallos').get().n, 0);
      await s.mirar('quien no envía');
      bien('«No soy yo» lo borra todo; un jugador que no envía ve quién tiene que hacerlo y no cuenta como fallo');
      await s.ctx.close();
    },
    /* ---- mesa a mesa ---- */
    async () => {
      const w = await crear({ forma: 'mesas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_), { pg } = s;
      await pg.waitForSelector('#licencia'); await entrar(pg, 2);                 // equipo 2: visitante del 1
      await pg.click('#abrir-3');
      await pg.click('#form-mesa button[type=submit]'); assert.match(await texto(pg, '#msg-3'), /quién ha ganado/);
      await pg.check('#g3n'); assert.match(await texto(pg, '#form-mesa'), /Tantos de ellos/); await s.mirar('formulario de una mesa');
      await pg.fill('#p3', '350'); await pg.click('#form-mesa button[type=submit]'); assert.match(await texto(pg, '#msg-3'), /empate/);
      await pg.fill('#p3', '210'); igual(await texto(pg, '#form-mesa button[type=submit]'), 'Enviar: ganamos 350 a 210');
      await pg.click('#form-mesa button[type=submit]'); await pg.waitForSelector('#eq-nota');
      assert.match(await texto(pg), /Ganamos 350 a 210\s+Enviada\. Falta el otro equipo/);
      igual((await A.abrirMesa(w.k, { t: T, ronda: 1, grupo: 'E1', mesa: 3, sello: await A.selloAsiento(w.k, T, 2, 3), sobre: JSON.parse(w.db.crudo.prepare('SELECT sobre FROM envios').get().sobre) })).tantos, [210, 350]);
      bien('se toca quién gana, se escriben solo los tantos del que pierde y el botón repite lo que se va a enviar; viaja como local-visitante');
      await poner(pg, 1, { g: 'e', p: 180, t: true, c: 240 }); await pg.waitForSelector('text=Perdimos 180 a 240, por tiempo');
      await poner(pg, 2, { d: 'e' }); await pg.waitForSelector('text=175 a 0: faltó su pareja');
      bien('«por tiempo» y «faltaba una pareja»');
      await w.enviar(1, { 3: [210, 350], 1: [240, 170] });
      await poner(pg, 4, { g: 'n', p: 5 }); await pg.waitForSelector('text=Coincide con el otro equipo.');
      const t = await texto(pg); assert.match(t, /Perdimos 180 a 240, por tiempo\s+No coincide/); assert(!/170/.test(t));
      igual([await pg.locator('#abrir-3').count(), await texto(pg, '#abrir-1')], [0, 'Corregir']);
      await pg.click('#abrir-1'); igual([await pg.inputValue('#p1'), await pg.inputValue('#c1'), await pg.isChecked('#t1')], ['180', '240', true]);
      await pg.fill('#p1', '170'); await pg.click('#form-mesa button[type=submit]'); await pg.waitForFunction(() => document.querySelectorAll('.eq-mesas .bien').length === 2);
      await s.mirar('mesas en todos los estados');
      bien('la que no coincide se corrige con lo enviado ya puesto, sin decir qué envió el otro; la que coincide ya no se toca');
      await poner(pg, 5, { g: 'n', p: 10 }); await pg.waitForSelector('#eq-nota'); await w.enviar(1, { 5: [20, 350] });
      await pg.reload(); await pg.waitForSelector('#abrir-5'); await poner(pg, 5, { g: 'n', p: 11 });
      await pg.waitForSelector('#eq-nota.alerta'); assert.match(await texto(pg, '#eq-nota'), /La mesa 5 no coincide con lo que ha enviado el otro equipo\. Habla con su capitán/);
      bien('el segundo en enviar sabe al momento que no coincide');
      await w.admin('POST', '/j/1/cierre', { cerrada: true });
      await poner(pg, 6, { g: 'n', p: 1 }); await pg.waitForSelector('#eq-nota.alerta'); assert.match(await texto(pg), /ronda está cerrada/); igual(await pg.locator('[id^=abrir-]').count(), 0);
      bien('con la ronda cerrada no entra nada y lo dice');
      await s.ctx.close();
    },
    /* ---- sin conexión ---- */
    async () => {
      const w = await crear({ forma: 'mesas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_, { reloj: true }), { pg } = s;
      await pg.waitForSelector('#licencia'); await entrar(pg, 1);
      w.falla = (r) => (/acta$/.test(r) ? 429 : null);
      await poner(pg, 1, { g: 'n', p: 100 }); await pg.waitForSelector('.eq-espera');
      assert.match(await texto(pg, '#eq-cola'), /guardado en el móvil y se vuelve a enviar solo/); await s.mirar('en cola');
      w.falla = () => 'corte'; await pasan(pg, 6); await pg.waitForSelector('.eq-espera');
      igual(w.db.crudo.prepare('SELECT COUNT(*) n FROM envios').get().n, 0);
      w.falla = null; await pasan(pg, 70); await pg.waitForSelector('text=Enviada. Falta el otro equipo.');
      bien('con 429 o sin conexión reintenta solo, y entra en cuanto se puede');
      w.falla = (r) => (/acta$/.test(r) ? 'pierde' : null);
      await poner(pg, 2, { g: 'n', p: 50 }); await pg.waitForSelector('.eq-espera'); w.falla = null; await pasan(pg, 8);
      await pg.waitForFunction(() => /Ganamos 350 a 50/.test(document.querySelector('#app').innerText) && !document.querySelector('.eq-espera'));
      igual(w.db.crudo.prepare("SELECT version FROM envios WHERE mesa = '2'").get().version, 1);
      bien('si llegó y lo que se perdió fue la respuesta, no lo manda dos veces');
      w.falla = () => 'corte'; await poner(pg, 3, { g: 'e', p: 77 }); await pg.waitForSelector('.eq-espera'); await pg.waitForTimeout(100);
      // Fecha, iv y texto cifrado, y nada más. No se busca «77»: en un cifrado al azar puede salir.
      const guardado = JSON.parse(await pg.evaluate(() => localStorage['tumesa.borrador.equipos-inventado-2027'])); igual([Object.keys(guardado).sort(), typeof guardado.f], [['ct', 'f', 'iv'], 'number']);
      assert.throws(() => JSON.parse(Buffer.from(guardado.ct, 'base64').toString()), 'el borrador no está cifrado');
      await pg.close(); w.falla = null;
      const s2 = await abrir(b, w, URL_, { ctx: s.ctx }); await s2.pg.waitForSelector('text=Perdimos 77 a 350');
      bien('si se cierra la página con algo en cola, al volver a abrirla lo envía; el borrador está cifrado');
      await s2.pg.click('#abrir-4'); await rellenar(s2.pg, 4, { g: 'n', p: 33 }); await s2.pg.waitForTimeout(100); await s2.pg.reload(); await s2.pg.waitForSelector('#abrir-4'); await s2.pg.click('#abrir-4');
      igual(await s2.pg.inputValue('#p4'), '33');
      await s2.pg.waitForTimeout(100);
      await s2.pg.evaluate(() => { const k = 'tumesa.borrador.equipos-inventado-2027', o = JSON.parse(localStorage[k]); o.f -= 24 * 3600 * 1000 + 1000; localStorage[k] = JSON.stringify(o); });
      await s2.pg.reload(); await s2.pg.waitForSelector('#abrir-4');
      igual(await s2.pg.evaluate(() => localStorage['tumesa.borrador.equipos-inventado-2027'] || null), null);
      // Caducados los dos: se borran al abrir la página, sin entrar, y también si los envíos ya no están abiertos. Lo que no ha caducado se queda.
      const claves = ['tumesa.borrador.equipos-inventado-2027', 'tumesa.licencia.equipos-inventado-2027'], quedan = () => s2.pg.evaluate((l) => l.filter((k) => localStorage[k]), claves);
      const envejecer = () => s2.pg.evaluate((l) => { for (const k of l) { const o = JSON.parse(localStorage[k]); o.f -= 24 * 3600 * 1000 + 1000; localStorage[k] = JSON.stringify(o); } }, claves);
      const escribir = async () => { await s2.pg.click('#abrir-4'); await s2.pg.check('#g4n'); await s2.pg.fill('#p4', '34'); await s2.pg.waitForTimeout(100); igual(await quedan(), claves); };
      await escribir(); await envejecer(); await s2.pg.reload(); await s2.pg.waitForSelector('#licencia'); igual(await quedan(), []);
      await entrar(s2.pg, 1); await escribir(); w.conEnvios = false; await s2.pg.reload(); await s2.pg.waitForSelector('text=todavía no ha abierto los envíos'); igual(await quedan(), claves);
      await envejecer(); await s2.pg.reload(); await s2.pg.waitForSelector('text=todavía no ha abierto los envíos'); igual(await quedan(), []);
      bien('lo que se estaba escribiendo sigue ahí al volver; pasadas 24 horas, al abrir la página se borran el borrador y las cifras antes de pedirlas');
      await s.ctx.close();
    },
    /* ---- la pantalla se pone al día sola ---- */
    async () => {
      const w = await crear({ forma: 'mesas' });
      const s = await abrir(b, w, URL_, { reloj: true }), { pg } = s;
      await pg.waitForSelector('#licencia'); await entrar(pg, 1); assert.match(await texto(pg), /ninguna ronda/);
      await w.abrirRonda(1); await pasan(pg, 34); await pg.waitForSelector('#abrir-1');
      await pg.click('#abrir-1'); await pg.check('#g1n'); await pg.fill('#p1', '12'); await pg.focus('#p1');
      await w.enviar(2, { 2: [350, 9] }); await w.abrirRonda(2); await pasan(pg, 34); await pg.waitForSelector('text=Ir a la ronda 2');
      igual([await pg.inputValue('#p1'), await pg.evaluate(() => document.activeElement.id), await pg.inputValue('#ronda')], ['12', 'p1', '1']);
      await s.mirar('ronda nueva');
      await pg.click('text=Ir a la ronda 2'); await pg.waitForSelector('text=Ronda 2: contra'); 
      const n = w.peticiones.length; await pasan(pg, 120); assert(w.peticiones.length - n >= 3 && w.peticiones.length - n <= 4, 'lecturas en 2 min: ' + (w.peticiones.length - n));
      bien('mira cada 30 s: aparece la ronda, no quita lo que se está escribiendo ni el cursor, y no salta de ronda con mesas sin acabar');
      await s.ctx.close();
    },
    /* ---- envían los jugadores ---- */
    async () => {
      const w = await crear({ forma: 'mesas' }); await w.registrar({ 1: 'todos' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_), { pg } = s;
      await pg.waitForSelector('#licencia'); await entrar(pg, 1, 9);
      assert.match(await texto(pg), /¿En qué mesa juegas\?/); await s.mirar('en qué mesa');
      await pg.click('#mi-mesa-5'); await rellenar(pg, 5, { g: 'n', p: 60 }); await pg.click('#form-mesa button[type=submit]'); await pg.waitForSelector('text=Ganamos 350 a 60');
      igual(await pg.locator('.eq-mesas > li').count(), 1);
      bien('si envían los jugadores, cada uno dice en qué mesa juega y ve solo la suya');
      await s.ctx.close();
    },
    /* ---- dos personas con las mismas cifras, y un cedido ---- */
    async () => {
      const J = X.campeonato({ n: 8 });
      J.equipos[1].jugadores[0].lic = '91101';                                    // mismas 4 últimas que otra inventada
      J.equipos[2].jugadores[4].lic = '81101';
      const ced = J.equipos[0].jugadores.splice(4, 1)[0]; J.equipos[3].jugadores.push({ ...ced, cedido_de: 1, desde_jornada: 2 });
      const w = await crear({ J, forma: 'mesas' }); await w.registrar({ 1: 'todos', 2: [1], 3: [5], 4: 'todos' }, 1); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_), { pg } = s;
      await pg.waitForSelector('#licencia'); await pg.fill('#licencia', '1101'); await pg.click('#form-licencia button'); await pg.waitForSelector('#t-quien');
      igual(await pg.locator('.quien').allInnerTexts(), ['Alba Alcor Arce · Peña Boj', 'Elsa Encina Era · Peña Ciprés']); await s.mirar('quién eres');
      await pg.click('text=Peña Ciprés'); await pg.waitForSelector('text=Ronda 1: contra Peña Drago');
      bien('con las mismas cuatro cifras: «¿Quién eres?» con nombre y equipo');
      await pg.click('text=No soy yo'); await pg.fill('#licencia', ced.lic.slice(-4)); await pg.click('#form-licencia button'); await pg.waitForSelector('text=Ronda 1: contra Peña Boj');
      await w.registrar({ 1: 'todos', 4: 'todos' }, 2);
      await pg.reload(); await pg.waitForSelector('text=Ronda 1: contra Peña Ciprés'); assert.match(await texto(pg), /Peña Drago/);
      bien('un cedido entra con su equipo de siempre y, desde la jornada de la cesión, con el nuevo');
      await s.ctx.close();
    },
    /* ---- «por actas»: la hoja de alineaciones ---- */
    async () => {
      const J = X.campeonato({ n: 8 }), js = J.equipos[0].jugadores;
      js[1].lic = '46/' + js[1].lic.slice(-4);                                       // con barra, como algunas de verdad
      const w = await crear({ J, forma: 'actas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_, { reloj: true }), { pg } = s, nom = (i) => A.largo(js[i]);
      await pg.waitForSelector('#licencia'); await entrar(pg, 1); await pg.waitForSelector('#hoja-alineacion');
      assert.match(await texto(pg), /Hoja de alineaciones[^]*Ronda\s+1 · Jornada 1[^]*Encuentro\s+Peña Alerce - Peña Boj[^]*Equipo\s+Peña Alerce/i);
      igual(await pg.$$eval('.eq-hoja li', (l) => l.map((x) => [...x.querySelectorAll('.h-num, .h-nombre, .h-lic')].map((y) => y.textContent))), js.map((p, i) => [String(i + 1), nom(i), p.lic]));
      igual(await pg.$$eval('#mesa-de-0 option', (l) => l.map((x) => x.textContent)), ['', '1', '2', '3', '4', '5', '6', '7']);
      await s.mirar('hoja vacía');
      bien('una sola lista con toda la plantilla en su orden: número, nombre, licencia y el desplegable de mesa, con ronda, jornada, encuentro y equipo arriba');

      // Las licencias: las del equipo propio y en la hoja; ninguna del rival, y ni en la dirección, el almacén, la consola ni lo que viaja.
      const licencias = () => pg.evaluate(() => { const trozos = [], w = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);   // texto a texto: pegados, un nombre taparía el número
        while (w.nextNode()) trozos.push(w.currentNode.textContent);
        for (const x of document.querySelectorAll('*')) trozos.push(x.value || '', ...[...x.attributes].map((y) => y.value));
        return [...new Set(trozos.join(' ').match(/(?<![0-9A-Za-z])(?:46\/\d{4}|9\d{4})(?![0-9A-Za-z])/g) || [])].sort(); });
      const suyas = js.map((p) => p.lic).sort();
      igual(await licencias(), suyas);
      const cuentas = () => pg.$$eval('#cuentas li b', (l) => l.map((x) => +x.textContent));
      const pon = async (i, m) => pg.selectOption('#mesa-de-' + i, m ? String(m) : '');
      await pon(0, 1); igual(await cuentas(), [1, 0, 0, 0, 0, 0, 0]);
      await pg.click('#entregar'); assert.match(await texto(pg, '#alin-msg'), /En la mesa 1 falta un jugador/);
      await pon(1, 1); await pon(2, 2); await pon(3, 2); await pon(4, 2); igual(await cuentas(), [2, 3, 0, 0, 0, 0, 0]);
      await pg.click('#entregar'); assert.match(await texto(pg, '#alin-msg'), /En la mesa 2 hay 3 jugadores\. Solo pueden ser dos/);
      await pon(4, 3); await pon(5, 3); await pon(2, 0); await pon(2, 2);
      igual(await cuentas(), [2, 2, 2, 0, 0, 0, 0]);
      bien('se ve cuántos hay en cada mesa; con uno solo o con tres no se entrega y dice en cuál');
      await pg.waitForTimeout(80); await pg.reload(); await pg.waitForSelector('#hoja-alineacion');
      igual(await pg.$$eval('.eq-hoja select', (l) => l.slice(0, 7).map((x) => x.value)), ['1', '1', '2', '2', '3', '3', '']);
      await pg.click('#entregar'); assert.match(await texto(pg, '#confirmar-alin'), /Las mesas 4, 5, 6 y 7 quedan sin pareja/);
      igual(w.db.crudo.prepare('SELECT COUNT(*) n FROM alineaciones').get().n, 0);
      await pg.click('#no-entregar'); assert(await pg.isHidden('#confirmar-alin'));
      for (const [i, m] of [[6, 4], [7, 4], [8, 5], [9, 5], [10, 6], [11, 6]]) await pon(i, m);
      await s.mirar('hoja llena');
      await pg.click('#entregar'); assert.match(await texto(pg, '#confirmar-alin'), /La mesa 7 queda sin pareja/);
      await pg.click('#si-entregar'); await pg.waitForSelector('text=Alineación entregada.');
      const d = (await w.ver(1)).detalle, al = await A.abrirAlineacion(w.k, { t: T, ronda: 1, equipo: 1 }, d.alineacion.sobre);
      igual(al, [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], null].map((x) => x && x.map((i) => js[i].lic)));
      igual(await pg.locator('#hoja-alineacion').count(), 0);
      await pg.click('#parte-alineacion'); await pg.waitForSelector('.eq-con-lic');
      igual(await licencias(), al.flatMap((p) => p || []).sort());                  // entregada: cada uno de los suyos, con su licencia
      igual(await conLicencia(pg), al.map((p) => (p ? p.map((l) => `${l} · ${A.largo(js.find((x) => x.lic === l))}`) : ['Sin pareja'])));
      // El otro equipo entrega: ahora sus jugadores llevan la licencia delante, como los propios. Antes no salía ni en el HTML (la comprobación de arriba).
      const otros = J.equipos[1].jugadores, suyaAl = w.parejas(2); await w.alinear(2, suyaAl); await pasan(pg, 35); await pg.waitForFunction(() => document.querySelectorAll('.eq-con-lic').length === 14);
      const delante = (lista, x) => x.map((l) => `${l} · ${A.largo(lista.find((p) => p.lic === l))}`);
      igual(await conLicencia(pg), al.flatMap((p, i) => [p ? delante(js, p) : ['Sin pareja'], delante(otros, suyaAl[i])]));
      igual(await licencias(), [...al.flatMap((p) => p || []), ...suyaAl.flat()].sort());
      // Al rellenar el acta no sale ninguna; al revisarla, verla y en la imagen, las de los dos equipos, y fuera de ahí ninguna.
      const enElActa = [...al.flatMap((p) => p || []), ...suyaAl.flat()].sort();
      await pg.click('#parte-resultado'); await pg.waitForSelector('#revisar'); igual(await licencias(), []);
      for (const n of [1, 2, 3, 4, 5, 6]) await poner2(pg, n);
      assert(await pg.isChecked('#f7') && await pg.isChecked('#d7n'));                        // la mesa sin pareja nuestra sale puesta
      await pg.click('#revisar'); await pg.waitForSelector('#enviar-acta'); igual(await licencias(), enElActa);
      await pg.click('#enviar-acta'); await pg.waitForSelector('#ver-acta'); igual(await licencias(), []);
      await pg.evaluate(() => { window.__pintado = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (x, ...r) { window.__pintado.push(String(x)); return f.call(this, x, ...r); }; });
      await pg.click('#ver-acta'); await pg.waitForSelector('#guardar-imagen'); igual(await licencias(), enElActa);
      const bajada = pg.waitForEvent('download'); await pg.click('#guardar-imagen'); assert.strictEqual((await bajada).suggestedFilename(), 'acta-ronda-1.png'); await pg.click('#imprimir-acta');
      const pintado = await pg.evaluate(() => window.__pintado); for (const l of enElActa) assert(pintado.includes(l), 'falta una licencia en la imagen del acta');
      const fuera = [await pg.evaluate(() => location.href + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)), s.consola.join('\n'), w.peticiones.map((p) => p.ruta + (p.cuerpo || '').replace(/"(ct|iv|clave|sello|marca)":"[^"]*"/g, '')).join('\n')].join('\n');
      assert(!/46\\?\/\d{4}|(?<![0-9A-Za-z])9\d{4}(?![0-9A-Za-z])/.test(fuera), 'una licencia sale fuera de la hoja');
      bien('una mesa sin nadie es «sin pareja» y se pide confirmación diciendo cuáles; lo marcado sigue al recargar; las licencias solo en la hoja, en las alineaciones entregadas (las del rival, cuando ya se ve la suya) y en el acta');
      await s.ctx.close();
    },
    /* ---- un borrador empezado con la pantalla anterior ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_), { pg } = s, lic = w.J.equipos[0].jugadores.map((p) => p.lic);
      await pg.waitForSelector('#licencia'); await entrar(pg, 1); await pg.waitForSelector('#hoja-alineacion');
      // Como lo guardaba la pantalla de tocar: huecos vacíos, a medias, «sin pareja» (null) y alguien que ya no está.
      const viejo = { de: await A.selloPersona(w.k, T, lic[0]), rondas: { 1: { mesas: {}, alin: [[lic[1], lic[0]], [lic[2]], null, [], ['90999', lic[5]], [], []] } }, cola: null };
      const iv = require('crypto').randomBytes(12), ct = Buffer.from(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: Buffer.from('borrador|' + T) }, w.k.aes, Buffer.from(JSON.stringify(viejo))));
      await pg.evaluate((o) => { localStorage['tumesa.borrador.equipos-inventado-2027'] = JSON.stringify(o); }, { f: Date.now(), iv: iv.toString('base64'), ct: ct.toString('base64') });
      await pg.reload(); await pg.waitForSelector('#hoja-alineacion');
      igual(await pg.$$eval('.eq-hoja select', (l) => l.slice(0, 6).map((x) => x.value)), ['1', '1', '2', '', '', '5']);
      await pg.selectOption('#mesa-de-3', '2'); await pg.selectOption('#mesa-de-4', '5'); await pg.click('#entregar'); await pg.click('#si-entregar'); await pg.waitForSelector('text=Alineación entregada.');
      igual(await A.abrirAlineacion(w.k, { t: T, ronda: 1, equipo: 1 }, (await w.ver(1)).detalle.alineacion.sobre), [[lic[0], lic[1]], [lic[2], lic[3]], null, null, [lic[4], lic[5]], null, null]);
      bien('un borrador empezado con la pantalla anterior se abre en la hoja, sin quien ya no está, y se entrega');
      await s.ctx.close();
    },
    async () => {
      const J = X.campeonato({ n: 8 });
      for (const e of J.equipos) { e.nombre += ' de los Amigos del Dominó Interminable'; for (let k = 16; k <= 40; k++) e.jugadores.push({ ...e.jugadores[(k - 1) % 15], lic: X.lic(e.id, k), apellido2: 'Supercalifragilisticoespialidoso' }); }
      const w = await crear({ J, forma: 'actas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_), { pg } = s; await pg.waitForSelector('#licencia'); await entrar(pg, 1); await pg.waitForSelector('#hoja-alineacion');
      igual(await pg.locator('.eq-hoja li').count(), 40);
      assert((await pg.$eval('#mesa-de-39', (x) => x.getBoundingClientRect().height)) >= 44);
      await pg.selectOption('#mesa-de-39', '7'); await pg.$eval('#mesa-de-39', (x) => x.scrollIntoView({ block: 'end' }));
      assert((await pg.$eval('#cuentas', (x) => x.getBoundingClientRect().top)) >= 0, 'las cuentas siguen a la vista');
      await s.mirar('40 jugadores a 320 px');
      await pg.selectOption('#mesa-de-38', '7'); await pg.click('#entregar'); await pg.click('#si-entregar'); await pg.waitForSelector('text=Alineación entregada.');
      await pg.click('#parte-alineacion'); await pg.waitForSelector('.eq-con-lic');
      assert.match((await conLicencia(pg))[6][1], /^9\d{4} · .*Supercalifragilisticoespialidoso$/); await s.mirar('entregada, con licencia, a 320 px');
      bien('con 40 jugadores y nombres larguísimos no se corta nada a 320 px, y las cuentas de cada mesa siguen a la vista al bajar');
      await s.ctx.close();
    },
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1); await w.alinear(2, w.parejas(2));
      const s = await abrir(b, w, URL_, { reloj: true }), { pg } = s;
      await pg.waitForSelector('#licencia'); await entrar(pg, 1); await pg.waitForSelector('#hoja-alineacion');
      const visto = w.peticiones.filter((x) => /equipo$/.test(x.ruta)).pop(); igual([JSON.parse(visto.respuesta).detalle.rival_alineacion, JSON.parse(visto.respuesta).detalle.rival_alineada], [null, true]);
      const sinRival = async (donde) => { const html = await pg.content(); for (const p of w.J.equipos[1].jugadores) assert(!html.includes(p.lic), 'sale una licencia del rival ' + donde); };
      await sinRival('en la hoja');
      for (let i = 0; i < 14; i++) await pg.selectOption('#mesa-de-' + i, String(1 + Math.floor(i / 2)));
      await sinRival('antes de entregar');
      w.falla = (r) => (/alineacion$/.test(r) ? 'pierde' : null); await pg.click('#entregar'); await pg.waitForSelector('.eq-espera'); w.falla = null; await pasan(pg, 8); await pg.waitForSelector('text=Alineación entregada.');
      igual(w.db.crudo.prepare('SELECT version FROM alineaciones WHERE equipo = 1').get().version, 1);
      assert.match(await texto(pg), /Peña Boj/); igual(await pg.locator('#cambiar-alineacion').count(), 0);
      // Con las dos entregadas, cada jugador de los dos equipos con su licencia delante: entregada, aceptada por la Mesa y con la ronda cerrada.
      const delante = (equipo) => w.parejas(equipo).map((p) => p.map((l) => `${l} · ${A.largo(w.J.equipos[equipo - 1].jugadores.find((x) => x.lic === l))}`)), mias = delante(1), suyas = delante(2);
      const lasDos = async () => { igual(await conLicencia(pg), mias.flatMap((p, i) => [p, suyas[i]])); await s.mirar('alineación entregada'); };
      await pg.click('#parte-alineacion'); await pg.waitForSelector('.eq-con-lic'); await lasDos();
      await w.admin('PUT', '/j/1/alineacion', { equipo: 1, version: 1, sobre: (await w.ver(1)).detalle.alineacion.sobre });
      await pg.reload(); await pg.click('#parte-alineacion'); await pg.waitForSelector('text=está aceptada por'); await lasDos();
      await w.admin('POST', '/j/1/cierre', { cerrada: true });
      await pg.reload(); await pg.click('#parte-alineacion'); await pg.waitForSelector('text=está aceptada por'); await lasDos();
      bien('la del rival no llega al móvil hasta entregar la propia; con las dos ya no se cambia; si se pierde la respuesta no se manda dos veces');
      await w.abrirRonda(2); await pg.reload(); await pg.waitForSelector('#igual-que'); await pg.click('#igual-que'); await pg.waitForFunction(() => document.querySelector('#mesa-de-0').value === '1');
      await pg.selectOption('#mesa-de-12', ''); await pg.selectOption('#mesa-de-14', '7'); await pg.click('#entregar'); await pg.waitForSelector('text=Alineación entregada.');
      const de2 = async () => A.abrirAlineacion(w.k, { t: T, ronda: 2, equipo: 1 }, JSON.parse(w.db.crudo.prepare('SELECT sobre FROM alineaciones WHERE equipo = 1 AND jornada = 2').get().sobre));
      const una = await de2(); igual([una[0], una[6]], [w.parejas(1)[0], [13, 14].map((i) => w.J.equipos[0].jugadores[i].lic)]);
      await pg.click('#cambiar-alineacion'); await pg.selectOption('#mesa-de-0', ''); await pg.click('#dejar-alineacion'); await pg.click('#cambiar-alineacion'); igual(await pg.inputValue('#mesa-de-0'), '1');
      await pg.selectOption('#mesa-de-0', ''); await pg.selectOption('#mesa-de-1', ''); await pg.click('#entregar'); await pg.click('#si-entregar'); await pg.waitForSelector('text=Alineación entregada.');
      igual([w.db.crudo.prepare('SELECT version FROM alineaciones WHERE equipo = 1 AND jornada = 2').get().version, (await de2())[0]], [2, null]);
      bien('desde la segunda ronda, «Igual que en la ronda anterior» y los cambios; «Dejarla como estaba»; se corrige mientras falte la del otro equipo');
      await s.ctx.close();
    },
    /* ---- cómo se llega ---- */
    async () => {
      const w = await crear({ forma: 'mesas' });
      const s = await abrir(b, w, 'index.html'), { pg } = s;
      const botones = (sel) => pg.$$eval(sel, (l) => l.map((x) => [x.textContent, x.getAttribute('href')]));
      const dos = [['Enviar alineación', `resultado.html?t=${T}&parte=alineacion&d=datos%2F_prueba`], ['Enviar resultado', `resultado.html?t=${T}&parte=resultado&d=datos%2F_prueba`]];
      await pg.waitForSelector('a.boton-enviar'); igual(await botones('a.boton-enviar'), dos); await s.mirar('portada a 320 px');
      await pg.goto(`${new URL(pg.url()).origin}/torneo.html?t=${T}&d=datos/_prueba`); await pg.waitForSelector('.enlace-envios-torneo a'); igual(await botones('.enlace-envios-torneo a'), dos); await s.mirar('resumen a 320 px');
      await pg.click('.enlace-envios-torneo a >> nth=1'); await pg.waitForSelector('#licencia'); igual([await pg.textContent('.cab h1'), await pg.title()], ['Enviar resultado', 'Enviar resultado']);
      const sin = await crear({ forma: null }); sin.conEnvios = false;
      const s2 = await abrir(b, sin, `torneo.html?t=${T}`); await s2.pg.waitForSelector('#contenido > *:not(.vacio)'); igual(await s2.pg.locator('.enlace-envios-torneo').count(), 0);
      bien('en la portada y en el Resumen, «Enviar alineación» y «Enviar resultado», solo si los envíos están abiertos; cada uno abre la misma página en su parte');
      await s.ctx.close(); await s2.ctx.close();
    },
    /* ---- alineación y resultado, dos apartados ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_ + '&parte=resultado'), { pg } = s;
      const partes = () => pg.$$eval('.eq-parte', (l) => l.map((x) => `${x.querySelector('b').textContent}: ${x.querySelector('span').textContent}${x.getAttribute('aria-current') ? ' *' : ''}`));
      const titulo = async () => [await pg.textContent('.cab h1'), await pg.title()], es = (t) => [t, t];
      await pg.waitForSelector('#licencia'); await entrar(pg, 1); await pg.waitForSelector('#revisar');
      igual(await partes(), ['Alineación: sin entregar', 'Resultado: sin enviar *']); igual(await titulo(), es('Enviar resultado'));
      await pg.check('#g1n'); await pg.fill('#p1', '120');
      await pg.click('#parte-alineacion'); await pg.waitForSelector('#hoja-alineacion');
      igual(await partes(), ['Alineación: sin entregar *', 'Resultado: sin enviar']); igual(await titulo(), es('Enviar alineación'));
      await pg.selectOption('#mesa-de-0', '1');
      await pg.click('#parte-resultado'); igual(await pg.inputValue('#p1'), '120');
      await pg.click('#parte-alineacion'); igual(await pg.inputValue('#mesa-de-0'), '1');
      await pg.waitForTimeout(80); await pg.reload(); await pg.waitForSelector('#hoja-alineacion'); igual(await pg.inputValue('#mesa-de-0'), '1');   // al recargar, el mismo apartado
      await s.mirar('dos apartados a 320 px');
      bien('las dos partes siempre a la vista, con su estado; se pasa de una a otra sin perder lo escrito y el título dice en cuál se está');
      await pg.selectOption('#mesa-de-1', '1'); await pg.click('#entregar'); await pg.click('#si-entregar'); await pg.waitForSelector('text=Alineación entregada.');
      igual(await partes(), ['Alineación: entregada *', 'Resultado: sin enviar']); igual(await pg.locator('#hoja-alineacion').count(), 0);
      assert.match(await texto(pg), /Puedes cambiarla hasta que/); assert.match(await texto(pg), /Alba Alcor Arce/);
      await w.admin('PUT', '/j/1/alineacion', { equipo: 1, version: 1, sobre: (await w.ver(1)).detalle.alineacion.sobre });
      await pg.reload(); await pg.waitForSelector('text=está aceptada por la Mesa de Control Informático'); igual(await partes(), ['Alineación: aceptada *', 'Resultado: sin enviar']); igual(await pg.locator('#cambiar-alineacion').count(), 0);
      await s.mirar('alineación aceptada');
      await pg.click('#ir-resultado'); await pg.waitForSelector('#revisar'); assert.match(await texto(pg, '#alin-aceptada'), /aceptada por la Mesa de Control Informático/);
      for (const n of [1, 2, 3, 4, 5, 6, 7]) await poner2(pg, n);
      await pg.click('#revisar'); await pg.click('#enviar-acta'); await pg.waitForSelector('text=Falta el acta de Peña Boj.'); igual(await partes(), ['Alineación: aceptada', 'Resultado: enviado *']);
      await w.enviar(2, Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((m) => [m, [350, 10 * m]]))); await pg.reload(); await pg.waitForSelector('text=Encuentro validado.'); igual(await partes(), ['Alineación: aceptada', 'Resultado: validado *']);
      bien('el estado pasa de sin entregar a entregada y aceptada, y de sin enviar a enviado y validado');
      await s.ctx.close();
    },
    /* ---- «por mesas»: la alineación no va por la web ---- */
    async () => {
      const w = await crear({ forma: 'mesas' }); await w.abrirRonda(1);
      const s = await abrir(b, w, URL_ + '&parte=alineacion'), { pg } = s;
      await pg.waitForSelector('#licencia'); igual(await pg.textContent('.cab h1'), 'Enviar alineación'); await entrar(pg, 1);
      await pg.waitForSelector('#ir-resultado');
      assert.match(await texto(pg), /En este campeonato la alineación no se entrega por la web\. Dásela en la sala a la Mesa de Control Informático, en la hoja de alineaciones\./);
      igual(await pg.locator('#hoja-alineacion, #entregar').count(), 0); await s.mirar('por mesas, alineación');
      await pg.click('#ir-resultado'); await pg.waitForSelector('#abrir-1'); igual(await pg.textContent('.cab h1'), 'Enviar resultado');
      bien('«por mesas»: quien entra a la alineación lee que no va por la web y qué hacer, y pasa a los resultados');
      await s.ctx.close();
    },
    /* ---- sin envíos abiertos ---- */
    async () => {
      const w = await crear({ forma: null }); w.conEnvios = false;
      const s = await abrir(b, w, URL_); await s.pg.waitForSelector('.aviso'); assert.match(await texto(s.pg), /todavía no ha abierto los envíos/); await s.ctx.close();
      bien('sin los envíos abiertos lo dice');
    },
  ];
  try { await Promise.all(apartados.map((f) => f())); } finally { await b.close(); }
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 60).join('\n'), (e.stack || '').split('\n').find((l) => /probar_equipos_envio/.test(l))); process.exit(1); });
