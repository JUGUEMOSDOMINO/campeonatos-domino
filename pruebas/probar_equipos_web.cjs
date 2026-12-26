// Campeonato por equipos en la web: portada y página del campeonato, con datos inventados que esta prueba sirve cifrados (no hay archivos en datos/).
// Uso: node pruebas/probar_equipos_web.cjs [url-base, por defecto http://localhost:8765]
'use strict';
const assert = require('assert');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const X = require('./equipos_ejemplo.cjs');
const base = process.argv[2] || 'http://localhost:8765';

const ID = 'equipos-inventado-2027', BASE = 'datos/_equipos';
const clave = K.claveJson('contraseña inventada de equipos');
const LIC = /(?<![0-9A-Za-z])9\d{4}(?![0-9A-Za-z])/;       // las licencias inventadas de equipos_ejemplo.cjs
const publicado = (J, hora = 10) => ({ ...J, publicado: `2027-02-13T${hora}:00:00Z` });
const entrada = (J) => ({ id: ID, nombre: J.torneo.nombre, tipo: 'equipos', temporada: J.torneo.temporada, fecha: J.torneo.fecha, estado: J.torneo.estado, jornada_actual: J.jornada.numero, n_jornadas: 3, n_participantes: J.equipos.length, ganador: null });

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  const fugas = [], errores = [], abiertos = [];

  // Una web con un solo campeonato: `web.J` se puede cambiar en marcha, como al publicar otra vez.
  async function abrir(J, ruta, op = {}) {
    const web = { J: publicado(J) };
    const ctx = await b.newContext({ viewport: { width: op.ancho || 320, height: 800 }, colorScheme: op.color || 'light', locale: 'es-ES' });
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), ['tumesa.clave:' + BASE, clave.clave.toString('base64')]);
    const sobre = (o) => ({ status: 200, contentType: 'application/json', body: K.sobreTexto(clave.clave, JSON.stringify(o)) });
    await ctx.route(`**/${BASE}/**`, (r) => {
      const f = new URL(r.request().url()).pathname.split(`/${BASE}/`)[1];
      if (f === 'clave.json') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(clave.json) });
      if (f === 'indice.json') return r.fulfill(sobre({ version: '1.0', publicado: web.J.publicado, torneos: [entrada(web.J)] }));
      if (f === `${ID}/actual.json`) return r.fulfill(sobre({ ...web.J, jornadas: [{ numero: web.J.jornada.numero, completa: web.J.jornada.completa, publicado: web.J.publicado }] }));
      return r.fulfill({ status: 404, body: '' });
    });
    const pg = await ctx.newPage(), s = { ctx, pg, web, consola: [], pedidas: [] };
    pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => { s.consola.push(m.text()); if (/Content Security Policy|Refused to/i.test(m.text())) errores.push(m.text()); });
    pg.on('request', (r) => s.pedidas.push(new URL(r.url()).pathname));
    await ir(s, ruta);
    abiertos.push(s);
    return s;
  }
  const ir = async (s, ruta) => { await s.pg.goto(`${base}/${ruta}${ruta.includes('?') ? '&' : '?'}d=${BASE}`); await s.pg.waitForSelector(ruta.startsWith('torneo') ? '#contenido > *:not(.vacio)' : '#lista li'); };
  // En cada pantalla que se mira: ni una licencia (texto, atributos, dirección, consola) y nada se sale a lo ancho.
  async function mirar(s, donde) {
    const r = await s.pg.evaluate(() => ({ todo: [location.href, document.title, document.documentElement.outerHTML, document.body.innerText].join('\n'), sobra: document.documentElement.scrollWidth - innerWidth,
      fuera: [...document.querySelectorAll('main *')].filter((e) => e.getClientRects().length && (e.getBoundingClientRect().right > innerWidth + 0.5 || e.getBoundingClientRect().left < -0.5)).slice(0, 3).map((e) => e.tagName + '.' + e.className) }));
    for (const x of [r.todo, s.consola.join('\n')]) { const m = LIC.exec(x); if (m) fugas.push(`${donde}: …${x.slice(Math.max(0, m.index - 60), m.index + 20)}…`); }
    assert.deepStrictEqual([r.sobra <= 0, r.fuera], [true, []], `${donde}: se sale a lo ancho`);
  }
  const texto = (s, sel = '#contenido') => s.pg.innerText(sel);
  const pestana = async (s, nombre) => { await s.pg.click(`#pestanas a:text-is("${nombre}")`); await s.pg.waitForSelector(`#pestanas a[aria-current="page"]:text-is("${nombre}")`); };
  const abrirTodo = (s) => s.pg.evaluate(() => document.querySelectorAll('#contenido details').forEach((d) => { d.open = true; }));

  // Las tarjetas del podio, en orden, y las parejas de tarjetas que se pisan.
  const podio = (s) => s.pg.$$eval('#contenido .podio-tarjeta', (l) => l.map((e) => ({ puesto: e.querySelector('.podio-n').textContent, nombre: e.querySelector('.podio-nombres').textContent, cifra: e.querySelector('.podio-cifra').textContent })));
  const esperado = (J) => J.clasificacion_equipos.slice(0, 3).map((f) => ({ puesto: String(f.puesto), nombre: J.equipos[f.equipo - 1].nombre,
    cifra: `${f.puntos} ${f.puntos === 1 ? 'punto' : 'puntos'}Partidas: ${f.pg} ganadas y ${f.pp} perdidas` }));
  const solapadas = (s) => s.pg.$$eval('#contenido .podio-tarjeta', (l) => l.flatMap((a, i) => l.slice(i + 1).filter((b) => {
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; }).map(() => i)));

  const enJuego = X.campeonato({ n: 8, jugadas: 3, sinJugar: 1 });

  /* 1. Portada */
  {
    const s = await abrir(enJuego, 'index.html');
    const t = await texto(s, '#lista');
    assert(/CAMPEONATO POR EQUIPOS INVENTADO/.test(t) && /Equipos 2026-27/.test(t) && /Jornada 1 de 3/.test(t) && /8 equipos/.test(t) && !/Enviar/.test(t), t);
    const buscador = s.pg.locator('input[type=search]').first();
    if (await buscador.count() && await buscador.isVisible()) {
      await buscador.fill('Alba Alcor'); await s.pg.waitForTimeout(600);
      assert(!/Peña Alerce/.test(await s.pg.innerText('main')), 'los jugadores de equipos no salen en el buscador de la portada');
    }
    assert(!s.pedidas.some((p) => p.endsWith(`${ID}/actual.json`)), 'la portada no descarga las plantillas');
    await mirar(s, 'portada');
    bien('la portada enseña el campeonato por equipos y su buscador no mete a sus jugadores');
  }

  /* 2. Durante la jornada */
  for (const color of ['light', 'dark']) {
    const s = await abrir(enJuego, `torneo.html?t=${ID}`, { color });
    let t = await texto(s, '#cab');
    assert(/8 equipos/.test(t) && /Jornada 1 de 3/.test(t) && /se actualiza sola/i.test(t), t);
    assert.deepStrictEqual(await s.pg.$$eval('#pestanas a', (l) => l.map((a) => a.textContent)), ['Resumen', 'Clasificación', 'Rondas', 'Calendario', 'Equipos', 'Jugadores']);
    t = await texto(s);
    const faltan = enJuego.jornada.mesas_pendientes;
    assert(t.includes(`Jornada 1: faltan ${faltan} mesas`) && /Busca un jugador o un equipo/.test(t), t);
    assert(t.indexOf('Ronda 4') > 0 && t.indexOf('Podio tras') > t.indexOf('Ronda 4'), 'el podio, debajo de la ronda: ' + t);
    await mirar(s, 'resumen ' + color);

    await pestana(s, 'Clasificación');
    t = await texto(s);
    for (const n of X.EQUIPOS.slice(0, 8)) assert(t.includes(n), n);
    assert(/Puntos/.test(t) && /Diferencia de partidas[\s\S]*Diferencia de tantos[\s\S]*Tantos a favor[\s\S]*Entre los empatados/.test(t), t);
    await mirar(s, 'clasificación ' + color);

    await pestana(s, 'Rondas');
    assert(await s.pg.getAttribute('.eq-rondas button:text-is("3")', 'aria-pressed') === 'false' && await s.pg.getAttribute('.eq-rondas button:text-is("4")', 'aria-pressed') === 'true', 'abre la ronda que se está jugando');
    await s.pg.click('.eq-rondas button:text-is("1")');
    const x = enJuego.encuentros[0], nom = (id) => enJuego.equipos[id - 1].nombre;
    assert.strictEqual((await s.pg.innerText('.encuentro >> nth=0 >> summary')).replace(/\s+/g, ' ').includes(`${nom(x.local)} ${x.partidas[0]} - ${x.partidas[1]} ${nom(x.visitante)}`), true, await s.pg.innerText('.encuentro >> nth=0 >> summary'));
    assert.strictEqual(await s.pg.isVisible('.encuentro >> nth=0 >> .mesa >> nth=0'), false);
    await s.pg.click('.encuentro >> nth=0 >> summary');
    assert.strictEqual(await s.pg.locator('.encuentro >> nth=0 >> .mesa').count(), 7);
    t = await s.pg.innerText('.encuentro >> nth=0 >> .mesa >> nth=0');
    for (const p of [...x.mesas[0].local, ...x.mesas[0].visitante]) assert(t.includes(p.nombre), p.nombre);
    assert(t.includes(String(x.mesas[0].tantos[0])) && t.includes(String(x.mesas[0].tantos[1])), t);
    assert.strictEqual(await s.pg.locator('.encuentro >> nth=0 >> .mesa >> nth=0 >> .lado.gana').count(), 1);
    await mirar(s, 'rondas ' + color);
    await s.pg.click('.eq-rondas button:text-is("4")');   // publicada sin jugar: quién juega en cada mesa
    await abrirTodo(s);
    t = await texto(s);
    const y = enJuego.encuentros.find((e) => e.ronda === 4);
    assert(/sin empezar/i.test(t) && t.includes(y.mesas[6].local[0].nombre) && !/350/.test(t), t.slice(0, 600));
    await s.pg.click('.eq-dias button:text-is("2")'); await s.pg.click('.eq-rondas button:text-is("9")'); await abrirTodo(s);
    assert(/todavía no están publicadas/i.test(await texto(s)));
    await mirar(s, 'ronda sin mesas ' + color);

    await pestana(s, 'Calendario');
    assert.deepStrictEqual(await s.pg.$$eval('details.eq-dia', (l) => l.map((d) => d.open)), [true, false, false], 'abierta solo la jornada que se juega');
    await abrirTodo(s);
    t = await texto(s);
    assert(/13 de febrero/.test(t) && /13 de marzo/.test(t) && /10 de abril/.test(t) && /Ronda 14/.test(t), t.slice(0, 500));
    await mirar(s, 'calendario ' + color);

    await pestana(s, 'Equipos'); await abrirTodo(s);
    t = await texto(s);
    assert(t.includes('Alba Alcor Arce') && /Plantilla/.test(t) && /Sus encuentros/.test(t));
    await mirar(s, 'equipos ' + color);

    await pestana(s, 'Jugadores');
    t = await texto(s);
    assert(/informativa/i.test(t) && /Alba Alcor Arce|Bruno Brezo Barca|Celia Cueva Cantil/.test(t) && /ganada/i.test(t), t.slice(0, 300));
    await mirar(s, 'jugadores ' + color);
  }
  bien('durante la jornada: resumen, clasificación con su desempate, rondas con sus 7 mesas, calendario, equipos y jugadores, a 320 px en claro y en oscuro');

  /* 2 bis. 1 y 3 vueltas */
  for (const [n, vueltas, color] of [[8, 3, 'light'], [7, 3, 'dark'], [8, 1, 'light']]) {
    const R = n % 2 ? n : n - 1, total = vueltas * R;
    const s = await abrir(X.campeonato({ n, vueltas, jugadas: 1 }), `torneo.html?t=${ID}&ver=mesas`, { color });
    const botones = (sel) => s.pg.$$eval(sel + ' button', (l) => l.map((b) => +b.textContent));
    assert.deepStrictEqual(await botones('.eq-dias'), [1, 2, 3]);
    assert((await botones('.eq-rondas')).length <= 9, 'de una vez, solo las rondas de una jornada');
    await s.pg.click('.eq-dias button:text-is("3")');
    const ultimas = await botones('.eq-rondas');
    assert.strictEqual(ultimas[ultimas.length - 1], total);
    await s.pg.click(`.eq-rondas button:text-is("${total}")`);
    assert.strictEqual(await s.pg.getAttribute('.eq-dias button:text-is("3")', 'aria-pressed'), 'true');
    assert((await texto(s)).includes('Ronda ' + total));
    const alto = await s.pg.evaluate(() => document.querySelector('#contenido .encuentro, #contenido .eq-descansa').getBoundingClientRect().top - document.querySelector('.eq-dias').getBoundingClientRect().top);
    assert(alto < 320, 'los botones no ocupan más de media pantalla: ' + alto);
    await mirar(s, `rondas ${n}x${vueltas}`);
    await pestana(s, 'Calendario');
    assert.strictEqual(await s.pg.locator('details.eq-dia').count(), 3);
    await mirar(s, `calendario ${n}x${vueltas}`);
    await abrirTodo(s);
    assert(new RegExp(`Ronda ${total}(?![0-9])`).test(await texto(s)));
    await mirar(s, `calendario abierto ${n}x${vueltas}`);
  }
  bien('con 1 y 3 vueltas, rondas y calendario van por jornadas y caben a 320 px');

  /* 3. Buscar un jugador o un equipo */
  {
    const s = await abrir(enJuego, `torneo.html?t=${ID}`);
    const y = enJuego.encuentros.find((e) => e.ronda === 4), mesa = y.mesas[2], quien = mesa.local[0].nombre.split(' ')[0];
    await s.pg.fill('#quien', `${quien} ${mesa.local[0].nombre.split(' ')[1]}`);
    await s.pg.waitForSelector('#encontrados a');
    let t = await s.pg.innerText('#encontrados');
    assert(t.includes('Ronda 4') && t.includes('Mesa 3'), t);
    await mirar(s, 'buscar jugador');
    await s.pg.locator('#encontrados a:text-is("Ver su mesa")').first().click();   // «Alba Alcor» hay en los 8 equipos: cualquiera va a una mesa 3 de la ronda 4
    await s.pg.waitForSelector('.mesa.resalte');
    assert((await s.pg.innerText('.mesa.resalte')).includes(mesa.local[0].nombre));
    assert.strictEqual(await s.pg.isVisible('.mesa.resalte'), true);
    await mirar(s, 'su mesa');
    await s.pg.reload(); await s.pg.waitForSelector('.encuentro[open] .mesa');
    await pestana(s, 'Resumen');
    await s.pg.fill('#quien', 'alerce');
    await s.pg.click('#encontrados a:has-text("Ver sus encuentros")');
    await s.pg.waitForSelector('#pestanas a[aria-current="page"]:text-is("Equipos")');
    await s.pg.waitForSelector('details.equipo[open]:has-text("Sus encuentros")');
    assert(/Peña Alerce/.test(await s.pg.innerText('details.equipo[open] summary')));
    await mirar(s, 'sus encuentros');
    bien('el buscador encuentra un jugador o un equipo y lleva a su mesa o a sus encuentros');
  }

  /* 4. Antes de empezar, con descanso (7 equipos) */
  {
    const s = await abrir(X.campeonato({ n: 7, jugadas: 0, sinJugar: 1 }), `torneo.html?t=${ID}`);
    let t = await texto(s);
    assert(/13 de febrero/.test(t) && /Descansa/.test(t) && !/faltan \d+ mesas/.test(t) && !/Puntos/.test(t), t.slice(0, 600));
    await abrirTodo(s);
    assert((await texto(s)).includes('Alba Alcor Arce'), 'las parejas de la primera ronda, si están puestas');
    await mirar(s, 'antes de empezar');
    await pestana(s, 'Clasificación');
    assert(/Todavía no hay clasificación/.test(await texto(s)));
    await pestana(s, 'Jugadores');
    assert(/Todavía no hay/.test(await texto(s)));
    await pestana(s, 'Calendario');
    assert(/Descansa/.test(await texto(s)));
    await mirar(s, 'calendario de 7');
    bien('antes de empezar: fecha, primera ronda y equipos, sin tablas a cero; con 7 equipos dice quién descansa');
  }

  /* 5. Jornada terminada, equipo anulado, ausencias y jugador sin identificar; nada del Excel se pinta como HTML */
  {
    const J = X.campeonato({ n: 8, jugadas: 5, sinJugar: 0, anulado: 3 });
    const x = J.encuentros.find((e) => e.visitante != null && e.estado === 'completo');
    x.mesas[0] = { mesa: 1, estado: 'ausencia', ganador: 'l', tantos: [175, 0], local: x.mesas[0].local, visitante: [] };
    x.mesas[1] = { ...x.mesas[1], estado: 'incomparecencia', ganador: 'l', tantos: [175, 0] };
    x.mesas[2].local[0] = { lic: '99999', nombre: null };
    X.sumar(J);
    const RARO = 'Peña <img src=x onerror=alert(1)>';
    J.equipos[x.local - 1].nombre = RARO;
    assert(J.jornada.completa);
    const s = await abrir(J, `torneo.html?t=${ID}`);
    let t = await texto(s);
    assert(t.indexOf('Podio tras la jornada 1') > 0 && t.indexOf('Podio tras la jornada 1') < t.indexOf('Última ronda') && !/en juego/i.test(t) && /Próxima jornada/.test(t) && /13 de marzo/.test(t), t.slice(0, 800));
    await mirar(s, 'jornada terminada');
    await pestana(s, 'Clasificación');
    t = await texto(s);
    assert(/anulado/i.test(t) && /Peña Ciprés/.test(t) && t.includes(RARO));
    await pestana(s, 'Rondas');
    await s.pg.click(`.eq-dias button:text-is("${x.jornada}")`); await s.pg.click(`.eq-rondas button:text-is("${x.ronda}")`); await abrirTodo(s);
    t = await texto(s);
    assert(/Ganada por ausencia/.test(t) && /Ganada por incomparecencia/.test(t) && /Jugador sin identificar/.test(t) && /No cuenta/.test(t) && /Sin pareja/.test(t), t.slice(0, 900));
    assert.strictEqual(await s.pg.locator('main img').count(), 0);
    await mirar(s, 'ausencias y anulado');
    await pestana(s, 'Equipos'); await abrirTodo(s);
    assert(/Peña Ciprés[\s\S]{0,40}anulado/i.test(await texto(s)));
    await mirar(s, 'equipo anulado');
    bien('jornada terminada: podio arriba y la próxima; anulado, ausencias y sin identificar se dicen; nada del Excel es HTML');
  }

  /* 6. Terminado con empate en el primer puesto */
  {
    const J = X.campeonato({ n: 4, jugadas: 6, sinJugar: 0 });
    const [a, c] = J.clasificacion_equipos; c.puesto = 1; a.puesto = 1;
    assert.strictEqual(J.torneo.estado, 'terminado');
    const s = await abrir(J, `torneo.html?t=${ID}`);
    const t = await texto(s);
    assert(/Primer puesto empatado/.test(t) && t.includes(J.equipos[a.equipo - 1].nombre) && t.includes(J.equipos[c.equipo - 1].nombre) && !/se actualiza sola/i.test(await texto(s, '#cab')), t.slice(0, 500));
    assert.strictEqual(await s.pg.locator('#contenido .podio-tarjeta[data-puesto="1"]').count(), 2);
    assert.deepStrictEqual(await solapadas(s), [], 'las tarjetas del empate no se pisan');
    await mirar(s, 'terminado con empate');
    await s.pg.setViewportSize({ width: 900, height: 800 });
    assert.deepStrictEqual(await solapadas(s), [], 'las tarjetas del empate no se pisan en ancho');
    bien('terminado con empate en el primer puesto: salen los dos como primeros');
  }

  /* 7. «Se actualiza sola», con lo que ya hace la página */
  {
    const s = await abrir(X.campeonato({ n: 4, jugadas: 1 }), `torneo.html?t=${ID}&ver=mesas&j=2`);
    await s.pg.click('.encuentro >> nth=0 >> summary');
    s.pedidas.length = 0;
    s.web.J = publicado(X.campeonato({ n: 4, jugadas: 2 }), 11);
    await s.pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await s.pg.waitForFunction(() => /11:|12:/.test(document.querySelector('#cab .sello').textContent) && /350/.test(document.querySelector('#contenido').textContent));
    assert.strictEqual(await s.pg.locator('.encuentro[open]').count(), 1, 'lo que estaba abierto sigue abierto');
    assert.deepStrictEqual(s.pedidas, [`/${BASE}/${ID}/actual.json`]);
    await mirar(s, 'actualizada');
    bien('se actualiza sola pidiendo solo actual.json, y no cierra lo que estaba abierto');
  }

  /* 8. Rondas apuntadas sin jugadores: se dice, y la clasificación de jugadores avisa de qué jornadas cuenta */
  {
    const vaciar = (J, jornada) => { for (const x of J.encuentros) if (x.jornada === jornada) for (const m of x.mesas) { m.local = []; m.visitante = []; } return X.sumar(J); };
    const jugadores = async (J, donde, color) => {
      const s = await abrir(J, `torneo.html?t=${ID}&ver=jugadores`, { color });
      await mirar(s, donde);
      return { s, t: await texto(s) };
    };
    const NADIE = /No se apuntó quién jugó/;

    // todas las jornadas jugadas con jugadores; la 3, con mesas puestas sin jugar y sin nombres: no cuenta como «sin apuntar»
    const todas = X.campeonato({ n: 4, jugadas: 4, sinJugar: 1 });
    for (const x of todas.encuentros) if (x.jornada === 3) for (const m of x.mesas) { m.local = []; m.visitante = []; }
    let { s, t } = await jugadores(todas, 'jugadores, todo apuntado');
    assert(!/Solo jornada/.test(t) && !NADIE.test(t), t.slice(0, 300));
    await pestana(s, 'Resumen'); await s.pg.fill('#quien', 'Oriol Olmo');   // el 15.º de cada plantilla no juega nunca
    assert((await s.pg.innerText('#encontrados')).includes('Todavía no está apuntado en ninguna mesa.'));

    ({ s, t } = await jugadores(vaciar(X.campeonato({ n: 4, jugadas: 4, sinJugar: 0 }), 2), 'jugadores sin la jornada 2', 'dark'));
    assert(t.includes('Solo jornada 1\n') && t.includes('En la jornada 2 no se apuntó quién jugó, así que sus partidas no cuentan en esta lista.'), t.slice(0, 300));
    assert(t.indexOf('Solo jornada 1') < t.indexOf('1.º'), 'el aviso, encima de la lista');

    ({ s, t } = await jugadores(vaciar(X.campeonato({ n: 4, jugadas: 6, sinJugar: 0 }), 2), 'jugadores, jornadas 1 y 3'));
    assert(t.includes('Solo jornadas 1 y 3\n') && t.includes('En la jornada 2 no se apuntó'), t.slice(0, 300));
    await pestana(s, 'Rondas'); await s.pg.click('.eq-dias button:text-is("2")'); await abrirTodo(s);
    let mesas = await s.pg.locator('.mesa').allInnerTexts();
    assert(mesas.length === 14 && mesas.every((m) => m.split('No se apuntó quién jugó').length === 2 && !/Sin pareja|Sin apuntar/.test(m)), mesas[0]);
    await mirar(s, 'mesas sin apuntar');
    await pestana(s, 'Resumen'); await s.pg.fill('#quien', 'Oriol Olmo');
    t = await s.pg.innerText('#encontrados');
    assert(t.includes('No sale en ninguna de las mesas con jugadores apuntados.') && !/Todavía/.test(t), t.slice(0, 300));
    await mirar(s, 'buscar sin mesa');

    ({ s, t } = await jugadores(vaciar(X.campeonato({ n: 4, jugadas: 2, sinJugar: 0 }), 1), 'ninguna jornada apuntada'));
    assert(!/Solo jornada|Todavía no hay/.test(t) && t.includes('En la jornada 1 no se apuntó quién jugó'), t);

    // ausencia (sigue «Sin pareja») y mesa jugada con un solo lado sin apuntar
    const J = X.campeonato({ n: 4, jugadas: 1, sinJugar: 0 }), x = J.encuentros[0];
    x.mesas[0] = { mesa: 1, estado: 'ausencia', ganador: 'l', tantos: [175, 0], local: x.mesas[0].local, visitante: [] };
    x.mesas[1].visitante = [];
    s = await abrir(X.sumar(J), `torneo.html?t=${ID}&ver=mesas&j=1`); await abrirTodo(s);
    mesas = await s.pg.locator('.encuentro >> nth=0 >> .mesa').allInnerTexts();
    assert(/Sin pareja/.test(mesas[0]) && !/Sin apuntar|No se apuntó/.test(mesas[0]), mesas[0]);
    assert(/Sin apuntar/.test(mesas[1]) && !/Sin pareja|No se apuntó/.test(mesas[1]), mesas[1]);
    await mirar(s, 'un lado sin apuntar');
    bien('sin jugadores apuntados: aviso en Jugadores, mesa y buscador lo dicen; las ausencias y lo que está sin jugar, como antes');
  }

  /* 9. Resumen: podio en lugar de la clasificación entera */
  {
    const titulo = (s) => s.pg.innerText('#t-podio');
    const sinCuarto = async (s, J) => {
      const cuarto = J.equipos[J.clasificacion_equipos[3].equipo - 1].nombre;
      assert.strictEqual(await s.pg.locator('#contenido .fichas .eq-puesto, #contenido .eq-criterios').count(), 0, 'sin la clasificación entera');
      assert(!(await texto(s, '.podio-seccion')).includes(cuarto), 'el cuarto no sale en el podio');
    };

    let s = await abrir(enJuego, `torneo.html?t=${ID}`);
    assert.strictEqual(await titulo(s), 'Podio tras la jornada 1 (en juego)');
    assert.deepStrictEqual(await podio(s), esperado(enJuego));
    await sinCuarto(s, enJuego);
    await mirar(s, 'podio a medias');
    await s.pg.click('#contenido a:text-is("Ver la clasificación completa")');
    await s.pg.waitForSelector('#pestanas a[aria-current="page"]:text-is("Clasificación")');
    assert.strictEqual(await s.pg.locator('#contenido .fichas .ficha').count(), 8);

    const fin = X.campeonato({ n: 8, jugadas: 14, sinJugar: 0 });
    assert.strictEqual(fin.torneo.estado, 'terminado');
    s = await abrir(fin, `torneo.html?t=${ID}`, { color: 'dark' });
    assert.strictEqual(await titulo(s), 'Podio final');
    assert.deepStrictEqual(await podio(s), esperado(fin));
    await sinCuarto(s, fin);
    const t = await texto(s);
    assert(t.indexOf('Podio final') < t.indexOf('Ver la clasificación completa') && t.indexOf('Ver la clasificación completa') < t.indexOf('Última ronda'), t.slice(0, 500));
    await mirar(s, 'podio final');

    s = await abrir(X.campeonato({ n: 4, jugadas: 0 }), `torneo.html?t=${ID}`);
    assert.strictEqual(await s.pg.locator('#contenido .podio, #contenido a:text-is("Ver la clasificación completa")').count(), 0);

    const largo = X.campeonato({ n: 4, jugadas: 6, sinJugar: 0 });
    const NOMBRE = 'Peña Inventada de la Asociacionrecreativaculturaldominoisticadelbarrio de Arriba y de Abajo';
    for (const f of largo.clasificacion_equipos.slice(0, 3)) largo.equipos[f.equipo - 1].nombre = `${NOMBRE} ${f.equipo}`;
    for (const ancho of [320, 900]) {
      s = await abrir(largo, `torneo.html?t=${ID}`, { ancho });
      assert.deepStrictEqual(await podio(s), esperado(largo));
      assert.deepStrictEqual(await s.pg.$$eval('.podio-tarjeta, .podio-nombres', (l) => l.filter((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight).map((e) => e.className)), [], 'el nombre largo se ve entero');
      await mirar(s, 'podio con nombre largo ' + ancho);
    }
    bien('resumen: podio de tres (terminado, a medias, empate, nombre largo), sin podio antes de empezar, y enlace a la clasificación');
  }

  assert.deepStrictEqual(errores, [], 'errores de página o CSP');
  assert.deepStrictEqual(fugas, []);
  bien('ninguna licencia en pantalla, HTML, dirección ni consola de la web');
  await b.close();
  console.log(`\n${ok} comprobaciones correctas`);
})().catch((e) => { console.error(e); process.exit(1); });
