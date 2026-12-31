// resultado.html en un campeonato por equipos «por actas»: rellenar el acta, enviarla, corregir lo que no coincide, incidencias, y el acta para guardar (imagen, impresión y PDF).
// Contra el intermediario de verdad (equipos_worker.cjs). Uso: node pruebas/probar_equipos_acta.cjs [url-base, por defecto http://localhost:8765]
'use strict';
const assert = require('assert');
const fs = require('fs');
const { chromium } = require('playwright');
const { T, crear, abrir, A, X } = require('./equipos_worker.cjs');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const igual = assert.deepStrictEqual, URL_ = 'resultado.html?t=' + T;
const siete = (r = [350, 100], c = {}) => ({ ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((m) => [m, r])), ...c });
const texto = (pg, s = '#app') => pg.innerText(s);
const entrar = async (pg, equipo) => { await pg.waitForSelector('#licencia'); await pg.fill('#licencia', String(equipo).padStart(2, '0') + '01'); await pg.click('#form-licencia button'); };
const hay = (pg, t) => pg.waitForFunction((x) => document.querySelector('#app').innerText.includes(x), t);
// El acta: las cabeceras, las mesas y los totales, como se leen
const forma = (pg) => pg.$$eval('.ap-mesas thead th', (l) => l.map((x) => [...x.childNodes].map((y) => y.textContent).join(' ').replace(/\s+/g, ' ')));
const filas = (pg) => pg.$$eval('.ap-mesas tbody tr', (l) => l.map((r) => [...r.children].map((x) => [...x.childNodes].map((y) => y.textContent).join(' '))));
const totales = (pg) => pg.$$eval('.ap-mesas tfoot tr > *', (l) => l.map((x) => x.textContent));
const poner = async (pg, n, g, p) => { await pg.check(`#g${n}${g}`); await pg.fill('#p' + n, String(p)); };
const pasan = async (pg, s) => { for (; s > 0; s -= 5) { await pg.clock.runFor(Math.min(s, 5) * 1000); await pg.waitForTimeout(40); } };

(async () => {
  const b = await chromium.launch();
  const apartados = [
    /* ---- rellenar, enviar, corregir ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1); await w.alinear(1, [...w.parejas(1).slice(0, 6), null]);
      const s = await abrir(b, w, URL_, { reloj: true }), { pg } = s;
      await entrar(pg, 1); await pg.waitForSelector('#revisar'); assert.match(await texto(pg), /Falta la alineación de Peña Boj\./); assert.match(await texto(pg, '#mesa-1'), /Alba Alcor Arce/);
      await w.alinear(2, w.parejas(2, 3)); await pasan(pg, 35); await hay(pg, A.largo(w.J.equipos[1].jugadores[2]));
      assert(await pg.isChecked('#f7') && await pg.isChecked('#d7n')); assert.doesNotMatch(await texto(pg), /Falta la alineación/); await s.mirar('acta vacía');
      bien('el acta se abre con los nombres de los dos equipos; si falta una alineación dice cuál y se puede rellenar igual; la mesa sin pareja sale ya puesta');
      await pg.click('#revisar'); assert.match(await texto(pg, '#msg-1'), /Mesa 1: Toca quién ha ganado/);
      for (const n of [1, 2, 3, 4]) await poner(pg, n, 'n', 100 + n); await poner(pg, 5, 'e', 200);
      igual(await texto(pg, '#eq-va'), 'Vais 4 a 2. Tantos: 1600 a 935.');
      await pg.fill('#incidencias', 'La mesa 3 empezó tarde.\nNada más.'); await pg.waitForTimeout(80); await pg.reload(); await pg.waitForSelector('#revisar'); igual([await pg.inputValue('#p2'), await pg.inputValue('#incidencias')], ['102', 'La mesa 3 empezó tarde.\nNada más.']);
      await poner(pg, 6, 'n', 30); await s.mirar('acta llena');
      await pg.click('#revisar'); assert.match(await texto(pg), /¿Está todo bien\?[^]*Ganáis 5 a 2\. Tantos:[^]*La mesa 3 empezó tarde\. Nada más\.[^]*vale como tu firma/); await s.mirar('revisar');
      igual(await forma(pg), ['MESAS', 'EQUIPO LOCAL Peña Alerce', 'EQUIPO VISITANTE Peña Boj', 'P. G.', 'P. P.', 'T. F.', 'T. C.']);
      igual((await filas(pg))[0], ['1ª', '90101 Alba Alcor', '90102 Bruno Brezo', '90203 Celia Cueva', '90204 Dario Duna', '1', '0', '350', '101']);
      igual((await filas(pg)).slice(4, 7).map((f) => [f[0], f[1], f[2], ...f.slice(5)]), [['5ª', '90109 Iris Isla', '90110 Julio Junco', '0', '1', '200', '350'], ['6ª', '90111 Kira Kiosco', '90112 Lara Loma', '1', '0', '350', '30'], ['7ª sin pareja', '(sin pareja)', '', '0', '1', '0', '175']]);
      igual(await totales(pg), ['TOTALES', '5', '2', '1950', '965']);
      assert.match(await texto(pg, '#acta-papel'), /SIN VALIDAR[^]*Las cuatro columnas son de Peña Alerce: partidas ganadas \(P\.\sG\.\) y perdidas \(P\.\sP\.\), tantos a favor \(T\.\sF\.\) y en contra \(T\.\sC\.\)\. Las de Peña Boj son al revés\.[^]*Capitán Equipo Local[^]*Fdo\.: Alba Alcor Arce\s+Enviar el acta vale como tu firma\.[^]*Capitán Equipo Visitante[^]*Fdo\.:/i);
      await pg.click('#cambiar-algo'); await pg.fill('#p6', '31'); await pg.click('#revisar');
      w.falla = (r) => (/acta$/.test(r) ? 'pierde' : null); await pg.click('#enviar-acta'); await pg.waitForSelector('.eq-espera'); w.falla = null; await pasan(pg, 10); await hay(pg, 'Falta el acta de Peña Boj.');
      igual(w.db.crudo.prepare('SELECT COUNT(*) n, MAX(version) v FROM envios').get().v, 1); igual(w.db.crudo.prepare('SELECT COUNT(*) n FROM usos WHERE torneo = ?').get(T).n, 3);
      bien('se rellena sobre la marcha y no se pierde al recargar; dice cómo vais; se revisa y se envía entera; si se corta la respuesta no se manda dos veces');
      await w.enviar(2, { ...siete(), 1: [350, 101], 2: [350, 102], 3: [350, 103], 4: [350, 94], 5: [200, 350], 6: [350, 31], 7: [0, 175] }, { texto: 'La silla de la mesa 6 estaba rota.' }); await pasan(pg, 35); await hay(pg, 'Las dos actas no coinciden');
      assert.match(await texto(pg), /Ganamos 350 a 104\s+No coincide/); assert.doesNotMatch(await texto(pg), /silla|350 a 94/); assert.doesNotMatch(w.peticiones.pop().respuesta.replace(/"(ct|iv)":"[^"]*"/g, ''), /silla/); await s.mirar('no coincide');
      await pg.click('#abrir-4'); await pg.fill('#p4', '94'); await pg.click('#form-mesa button[type=submit]'); await hay(pg, 'Encuentro validado.'); await hay(pg, 'Incidencias de Peña Boj: La silla de la mesa 6 estaba rota.');
      bien('si una mesa no coincide se dice cuál y se corrige sola; las incidencias del otro equipo solo se ven con el encuentro validado');
      await pg.click('#cambiar-inc'); await pg.fill('#incidencias', 'Todo bien al final.'); await pg.click('#form-inc button[type=submit]'); await hay(pg, 'Vuestras incidencias: Todo bien al final.'); assert.match(await texto(pg), /Encuentro validado/);
      const d = (await w.ver(2)).detalle; igual((await A.abrirMesa(w.k, { t: T, ronda: 1, grupo: 'E1', mesa: 7, sello: d.rival_acta.sello, sobre: d.rival_acta.sobre })).incidencias, 'Todo bien al final.');
      await s.mirar('validado');
      bien('las incidencias se cambian después, sin tocar el resultado');
      /* ---- el acta para guardar ---- */
      await pg.click('#ver-acta'); const p = await texto(pg, '#acta-papel');
      for (const x of ['CAMPEONATO POR EQUIPOS INVENTADO', 'ACTA DEL ENCUENTRO', /^VALIDADA$/m, 'Ronda 1 · JORNADA 1', '(sin pareja)', /EQUIPO GANADOR\s+Peña Alerce/i, 'INCIDENCIAS', 'Peña Boj: La silla', 'En Sala inventada, a 13 de febrero de 2027', /Fdo\.: Conforme, Alba Alcor Arce · [^\n]*\d{1,2}:\d{2}[^]*Capitán Equipo Visitante[^]*Fdo\.: Conforme, Alba Alcor Arce · /i]) assert(x instanceof RegExp ? x.test(p) : p.includes(x), `falta ${x}: ${p}`);
      igual([await pg.$eval('.ap-camp', (x) => [getComputedStyle(x).textAlign, getComputedStyle(x).textDecorationLine]), await pg.$$eval('.ap-renglones', (l) => l.length)], [['center', 'underline'], 1]);
      await s.mirar('acta para guardar a 320 px');
      const [baja] = await Promise.all([pg.waitForEvent('download'), pg.click('#guardar-imagen')]), png = fs.readFileSync(await baja.path());
      igual([baja.suggestedFilename(), png.subarray(1, 4).toString(), png.readUInt32BE(16), png.readUInt32BE(20)], ['acta-ronda-1.png', 'PNG', 1240, 1754]); if (process.env.FOTO) fs.writeFileSync(process.env.FOTO + '/acta.png', png);
      await pg.click('#imprimir-acta'); igual(await pg.evaluate(() => window.__impreso), 1);
      await pg.emulateMedia({ media: 'print' }); const pdf = await pg.pdf({ preferCSSPageSize: true, printBackground: true }); if (process.env.FOTO) fs.writeFileSync(process.env.FOTO + '/acta.pdf', pdf);
      igual((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1); assert(/MediaBox \[0 0 59[45]\S* 84[12]/.test(pdf.toString('latin1')), 'A4'); igual(await pg.evaluate(() => [...document.querySelectorAll('header.barra, .pie, .cab, .eq-yo, .eq-papel-botones')].filter((e) => e.getClientRects().length).length), 0);
      bien('el acta se ve, se guarda como imagen y se imprime en una sola hoja A4, sin nada más de la página');
      await s.ctx.close();
    },
    /* ---- sin alineaciones, la Mesa y la suplantación ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1);
      const sello = await A.selloMesa(w.k, T, 1, 'E1', 3), f = { ...await A.fila(w.k, { t: T, ronda: 1, grupo: 'E1', mesa: 3, sello, version: 0, tantos: [20, 350] }), sello };
      await w.admin('PUT', '/j/1/acta', { grupo: 'E1', filas: [f] });
      const s = await abrir(b, w, URL_), { pg } = s; await entrar(pg, 2); await pg.click('#sin-alineacion'); await pg.waitForSelector('#revisar');
      assert.match(await texto(pg), /Falta vuestra alineación/); assert.match(await texto(pg, '#mesa-3'), /Ganamos 350 a 20\s+Aceptada/); igual(await pg.locator('#g3n').count(), 0);
      for (const n of [1, 2, 4, 5, 6, 7]) await poner(pg, n, 'n', n); await pg.click('#revisar'); await pg.click('#enviar-acta'); await hay(pg, 'Falta el acta de Peña Alerce');
      await pg.click('#ver-acta'); assert.match(await texto(pg, '#acta-papel'), /SIN VALIDAR[^]*EQUIPO GANADOR\s+Peña Boj/i); assert.match(await texto(pg), /Ganáis 7 a 0\./);
      igual((await filas(pg))[0], ['1ª', '', '', '', '', '0', '1', '1', '350']);                                  // sin alineaciones, las casillas en blanco
      await pg.click('#volver');
      bien('sin alineación se puede enviar el acta; una mesa que ya ha puesto la Mesa sale hecha; hasta que coincide, el acta dice SIN VALIDAR');
      await w.admin('POST', '/j/1/cierre', { cerrada: true }); await pg.reload(); await hay(pg, 'Esta ronda está cerrada.'); igual(await pg.locator('[id^=abrir-], #cambiar-inc').count(), 0); await s.mirar('ronda cerrada');
      bien('con la ronda cerrada se ve el acta y no se cambia');
      await s.ctx.close();
    },
    /* ---- nombres larguísimos, incidencias al máximo y texto raro ---- */
    async () => {
      const J = X.campeonato({ n: 4, jugadas: 0, sinJugar: 0 }); J.equipos[0].nombre = 'Peña de los Amigos del Dominó de la Avenida Interminable'; J.equipos[3].nombre = 'Supercalifragilisticoespialidosos'; for (const e of J.equipos) for (const p of e.jugadores) p.apellido2 = 'Etxeberriagoikoetxeagarai';
      const w = await crear({ J, forma: 'actas' }); await w.abrirRonda(1); await w.alinear(1, w.parejas(1)); await w.alinear(4, w.parejas(4));
      const largo = ('<b>ñandú</b> & "comillas" 🁣 ' + 'x'.repeat(60) + ' palabra'.repeat(30)).slice(0, 250); await w.enviar(1, siete([350, 349]), { texto: largo }); await w.enviar(4, siete([350, 349]), { texto: largo });
      const s = await abrir(b, w, URL_), { pg } = s; await entrar(pg, 1); await pg.waitForSelector('#ver-acta'); await s.mirar('enviada, larga'); await pg.click('#ver-acta'); assert((await texto(pg, '#acta-papel')).includes('<b>ñandú</b> & "comillas"')); await s.mirar('acta larga'); assert.match(await texto(pg, '#acta-papel'), /VALIDADA/);
      for (const ancho of [320, 1000]) { await pg.setViewportSize({ width: ancho, height: 800 }); igual(await pg.$$eval('.acta-papel td, .acta-papel th', (l) => l.filter((x) => x.getClientRects().length && x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent)), [], 'cabe a ' + ancho); }
      const [baja] = await Promise.all([pg.waitForEvent('download'), pg.click('#guardar-imagen')]); const png = fs.readFileSync(await baja.path()); igual([png.readUInt32BE(16), png.readUInt32BE(20)], [1240, 1754]); if (process.env.FOTO) fs.writeFileSync(process.env.FOTO + '/larga.png', png);
      await pg.emulateMedia({ media: 'print' }); igual(((await pg.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1);
      bien('con los nombres y las incidencias más largos no se corta nada, ni en la pantalla ni en la imagen; el texto nunca se toma por HTML');
      await s.ctx.close();
    },
    /* ---- las licencias en las casillas ---- */
    async () => {
      const J = X.campeonato({ n: 4, jugadas: 0, sinJugar: 0 });
      J.equipos[0].nombre = 'Peña de los Amigos del Dominó de la Avenida Interminable'; J.equipos[3].nombre = 'Supercalifragilisticoespialidosos';
      for (const e of [J.equipos[0], J.equipos[3]]) for (const p of e.jugadores.slice(1)) Object.assign(p, { nombre: 'Fabián Francisco', apellido1: 'Fernández de Fuentes y Figueroagoikoetxea', apellido2: 'Ferrer' });
      const [, uno, dos] = J.equipos[0].jugadores;
      Object.assign(uno, { lic: '912345', nombre: 'Rafael Ramón', apellido1: 'Ruiz de la Rosa', apellido2: 'Rebollo' });
      Object.assign(dos, { lic: '46/9123', nombre: 'Rafael Román', apellido1: 'Ruiz de la Rosa', apellido2: 'Ríos' });
      const w = await crear({ J, forma: 'actas' }); await w.abrirRonda(1); await w.alinear(1, w.parejas(1)); await w.alinear(4, w.parejas(4));
      const incidencias = 'palabra '.repeat(40).slice(0, 250); await w.enviar(4, siete([350, 349]), { texto: incidencias });
      const s = await abrir(b, w, URL_), { pg } = s; await entrar(pg, 1); await pg.waitForSelector('#revisar');
      for (const n of [1, 2, 3, 4, 5, 6, 7]) await poner(pg, n, 'n', 349);
      await pg.fill('#incidencias', incidencias);
      const casillas = () => pg.$$eval('.ap-mesas tbody tr:first-child .ap-jug', (l) => l.map((x) => [...x.childNodes].map((y) => y.textContent)));
      const esperado = [['90101', 'Alba Alcor'], ['912345', 'Rafael Ruiz de la Rosa'], ['90401', 'Alba Alcor'], [w.J.equipos[3].jugadores[1].lic, 'Fabián Fernández de Fuentes y Figueroagoikoetxea']];
      const mirarActa = async (donde) => {
        igual(await casillas(), esperado, donde);
        igual((await filas(pg))[1].slice(1, 3), ['46/9123 Rafael Ruiz de la Rosa', '90104 Fabián Fernández de Fuentes y Figueroagoikoetxea'], donde);
        for (const ancho of [320, 1000]) {
          await pg.setViewportSize({ width: ancho, height: 800 });
          igual(await pg.$$eval('.acta-papel td, .acta-papel th', (l) => l.filter((x) => x.getClientRects().length && x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent)), [], donde + ' cabe a ' + ancho);
          igual(await pg.$$eval('.ap-lic', (l) => [l.length, l.filter((x) => x.getClientRects().length !== 1 || x.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(x).fontSize)).length]), [28, 0], donde + ' licencias enteras en un renglón a ' + ancho);
        }
        await pg.setViewportSize({ width: 320, height: 800 }); await s.mirar(donde);
      };
      await pg.click('#revisar'); await pg.waitForSelector('#enviar-acta'); await mirarActa('revisar');
      assert.match(await texto(pg, '#acta-papel'), /Fdo\.: Alba Alcor Arce/);                                  // en las firmas, el nombre entero
      await pg.click('#enviar-acta'); await hay(pg, 'Encuentro validado.');
      await pg.evaluate(() => { window.__pintado = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (x, ...r) { window.__pintado.push([String(x), this.font]); return f.call(this, x, ...r); }; });
      await pg.click('#ver-acta'); await mirarActa('ver');
      const [baja] = await Promise.all([pg.waitForEvent('download'), pg.click('#guardar-imagen')]), png = fs.readFileSync(await baja.path());
      igual([baja.suggestedFilename(), png.readUInt32BE(16), png.readUInt32BE(20)], ['acta-ronda-1.png', 1240, 1754]); if (process.env.FOTO) fs.writeFileSync(process.env.FOTO + '/lic.png', png);
      const pintado = await pg.evaluate(() => window.__pintado), letra = (t) => pintado.filter(([x]) => x === t).map(([, f]) => [/^(700|bold) /.test(f), parseInt(f.split(' ')[1], 10)]);
      igual([letra('912345')[0], letra('46/9123')[0]], [[true, 24], [true, 24]]);
      const todo = pintado.map(([x]) => x).join(' ');
      for (const x of ['2450', '2443', 'Rafael Ruiz de', 'Las cuatro columnas son de', 'son al revés.']) assert(todo.includes(x), 'en la imagen falta ' + x);
      assert(!/Ramón|Román|Rebollo|Ríos|Ferrer/.test(todo), 'en la imagen, solo el nombre corto');
      await pg.emulateMedia({ media: 'print' });
      igual(await casillas(), esperado, 'al imprimir'); assert.match(await texto(pg, '.ap-nota'), /Las de Supercalifragilisticoespialidosos son al revés\./);
      const pdf = await pg.pdf({ preferCSSPageSize: true, printBackground: true }); if (process.env.FOTO) fs.writeFileSync(process.env.FOTO + '/lic.pdf', pdf);
      igual((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1); assert(/MediaBox \[0 0 59[45]\S* 84[12]/.test(pdf.toString('latin1')), 'A4');
      const fuera = [await pg.evaluate(() => location.href + document.title + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)), s.consola.join('\n'), w.peticiones.map((p) => p.ruta + (p.cuerpo || '').replace(/"(ct|iv|clave|sello|marca)":"[^"]*"/g, '')).join('\n')].join('\n');
      assert(!/912345|46\\?\/9123|(?<![0-9A-Za-z])9\d{4}(?![0-9A-Za-z])/.test(fuera), 'una licencia sale del acta');
      bien('cada casilla del acta lleva la licencia arriba y el nombre corto debajo (revisar, ver, imagen e impresión), en una hoja A4 y sin cortes a 320 px; las firmas, con el nombre entero');
      await s.ctx.close();
    },
    /* ---- lo enviado con la pantalla anterior, y por tiempo ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1); await w.alinear(1, w.parejas(1)); await w.alinear(2, w.parejas(2));
      const todas = siete([350, 100], { 2: [240, 180] }); await w.enviar(1, todas); await w.enviar(2, todas, { texto: 'Sin más.' });
      const s = await abrir(b, w, URL_), { pg } = s; await entrar(pg, 2); await hay(pg, 'Encuentro validado.'); await pg.click('#ver-acta');
      assert.match(await texto(pg), /Perdéis 0 a 7\./); igual((await filas(pg))[1].slice(0, 2), ['2ª por tiempo', '90103 Celia Cueva']); igual(await totales(pg), ['TOTALES', '7', '0', '2340', '780']);
      assert.match(await texto(pg, '#acta-papel'), /VALIDADA[^]*Peña Boj: Sin más\./);
      bien('las alineaciones y actas ya enviadas se ven en el acta nueva, con las mesas acabadas por tiempo señaladas y el resultado visto por quien mira');
      await s.ctx.close();
    },
    /* ---- compartir en el móvil ---- */
    async () => {
      const w = await crear({ forma: 'actas' }); await w.abrirRonda(1); await w.enviar(1, siete());
      const s = await abrir(b, w, URL_, { movil: true, ancho: 375 }), { pg } = s; await entrar(pg, 1); await pg.waitForSelector('#ver-acta');
      await pg.evaluate(() => { navigator.canShare = () => true; navigator.share = async (x) => { window.__comparte = [x.files.length, x.files[0].name, x.files[0].type, Object.keys(x).join()]; }; });
      await pg.click('#ver-acta'); await pg.click('#guardar-imagen'); await pg.waitForFunction(() => window.__comparte); igual(await pg.evaluate(() => window.__comparte), [1, 'acta-ronda-1.png', 'image/png', 'files']);
      bien('en el móvil abre el menú de compartir con la imagen');
      await s.ctx.close();
    },
  ];
  try { await Promise.all(apartados.map((f) => f())); } finally { await b.close(); }
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 24).join('\n'), (e.stack || '').split('\n').filter((l) => /probar_equipos_acta/.test(l)).slice(0, 2).join('\n')); process.exit(1); });
