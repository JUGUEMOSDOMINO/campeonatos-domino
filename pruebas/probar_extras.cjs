// Páginas sueltas con contraseña (retos.html, ejemplos-libro.html y federacion-jaume-i.html): su contenido va cifrado en datos/extra-<página>.json.
// Sin clave no enseñan nada; con la clave de prueba enseñan el contenido inventado de datos/_prueba; sin contenido dicen que se está preparando;
// lo que traiga código, estilos o enlaces a otras webs no se pinta. La mesa (publicar.html) valida, cifra y sube ese contenido; nunca en claro.
// Ningún archivo del repositorio lleva el contenido real en claro: se buscan frases de 4 palabras del original por su huella (SHA-256), sin copiarlas aquí.
// Uso: node pruebas/probar_extras.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const raiz = path.join(__dirname, '..');
const D = 'd=datos/_prueba';
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

const PAGINAS = ['retos', 'ejemplos-libro', 'federacion-jaume-i'];
// Una frase inventada de cada página de prueba (pruebas/datos/extra-*.json)
const INVENTADO = { retos: 'Ejemplo inventado A', 'ejemplos-libro': 'Casos inventados de prueba', 'federacion-jaume-i': 'Club Inventado de Prueba' };
const ESPERA = { retos: '#selector-anexos button', 'ejemplos-libro': '.caso-item', 'federacion-jaume-i': '.logo-box' };
// Huellas de frases de 4 palabras del contenido real (sin tildes, en minúsculas). Ninguna puede aparecer en claro en ningún archivo.
const HUELLAS = ['4c84f321f049f3395486', '4b56da656164596eb9ea', '7d0d4b0deef8898bf86b', 'c19d835a02f6bd0c5db2', '6f47134d50008664f35f', '6fe603cb3abb03c6d363',
  'f6a419d5a524cb022640', '189ade18b7a4151bf15e', 'd1730d5935da0dedc025', '82de023b650fdcb01ba0'];
const palabras = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const huella = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 20);

(async () => {
  // --- estático ---
  const archivos = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: raiz }).toString().split('\0')
    .filter((f) => f && fs.existsSync(path.join(raiz, f)) && !/\.(png|jpe?g|gif|webp|ico|pdf|cifrado|xlsx)$/i.test(f) && !/^node_modules\//.test(f));
  const prohibidas = new Set(HUELLAS);
  for (const f of archivos) {
    const w = palabras(fs.readFileSync(path.join(raiz, f), 'utf8'));
    for (let i = 0; i + 4 <= w.length; i++) assert(!prohibidas.has(huella(w.slice(i, i + 4).join(' '))), `${f}: lleva en claro texto de una página sin cifrar`);
  }
  bien(`ningún archivo del repositorio (${archivos.length}) lleva en claro el contenido real de retos, ejemplos del libro ni federación`);
  for (const p of PAGINAS) {
    const h = fs.readFileSync(path.join(raiz, p + '.html'), 'utf8');
    assert(new RegExp(`<body[^>]* data-pagina="extra"[^>]* data-extra="${p}"`).test(h), p + ': no es una cáscara (data-pagina="extra")');
    for (const s of ['cifra.js', 'extras.js', 'web.js']) assert(new RegExp(`<script src="assets/${s.replace('.', '\\.')}\\?v=[^"]+" defer></script>`).test(h), p + ': falta ' + s);
    assert(!/<style|\sstyle\s*=|<script(?![^>]*\ssrc=)|\son[a-z]+\s*=/i.test(h), p + ': estilo, script u on* en línea');
  }
  bien('las tres páginas son cáscaras: data-pagina="extra", cargan cifra.js, extras.js y web.js, sin estilos ni scripts en línea');
  const Mesa = require('../assets/mesa.js');
  for (const p of [...PAGINAS, 'calendario']) assert(Mesa.RUTA_OK.test(`datos/extra-${p}.json`), p);
  for (const r of ['datos/extra-otra.json', 'datos/extra-retos.json/x', 'datos/extra-.json', 'datos/extras/retos.json', 'datos/extra-retos.html']) assert(!Mesa.RUTA_OK.test(r), r);
  // las rutas extra-*.json solo valen en la web: ni borradores (van en claro) ni borrar
  for (const c of ['borr', 'prog']) for (const f of ['escribir', 'borrar']) {
    const args = f === 'escribir' ? [c, 'datos/extra-retos.json', '{}', null, 'm'] : [c, 'datos/extra-retos.json', 'sha', 'm'];
    await assert.rejects(Mesa[f](...args), (e) => e instanceof Mesa.ErrorGH && /no permitida/i.test(e.message), `${f} en ${c}`);
  }
  await assert.rejects(Mesa.borrar('web', 'datos/extra-retos.json', 'sha', 'm'), (e) => e instanceof Mesa.ErrorGH && /no permitida/i.test(e.message), 'borrar en web');
  bien('extra-*.json: ni escribir en borradores ni borrar en ninguna parte');
  bien('mesa.js solo deja escribir datos/extra-retos.json, datos/extra-ejemplos-libro.json y datos/extra-federacion-jaume-i.json');

  // --- navegador ---
  const b = await chromium.launch();
  async function pagina(ctx, url, rutas) {
    const pg = await ctx.newPage();
    const malos = [], externas = [];
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && malos.push(m.text()));
    pg.on('pageerror', (e) => malos.push(e.message));
    pg.on('request', (r) => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && !(url === 'publicar.html' && u.origin === 'https://api.github.com')) externas.push(r.url()); });
    await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    if (rutas) await rutas(pg);
    await pg.goto(`${base}/${url}`);
    pg.limpia = async () => assert.deepStrictEqual([await pg.evaluate(() => window.__csp), malos, externas], [[], [], []], url);
    return pg;
  }
  const texto = (pg) => pg.evaluate(() => document.body.innerText);

  // sin clave: solo la pantalla de contraseña (con los datos de prueba y con los reales)
  {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, serviceWorkers: 'block' });
    for (const p of PAGINAS) for (const q of ['?' + D, '']) {
      const pg = await pagina(ctx, `${p}.html${q}`);
      await pg.waitForSelector('#candado #clave');
      const t = await texto(pg);
      assert(!t.includes(INVENTADO[p]) && !/Respuesta|Siguiente|Anterior|escudo|Vuelta/i.test(t), `${p}${q}: sin clave enseña algo: ${t.slice(0, 200)}`);
      assert.strictEqual(await pg.locator('#extra, #mesa-juego, .caso-item, .logo-box').count(), 0, p + ': sin clave quedan piezas del contenido en la página');
      await pg.limpia(); await pg.close();
    }
    await ctx.close();
  }
  bien('sin clave, las tres páginas solo enseñan la pantalla de contraseña (con datos de prueba y con los reales)');

  // con la contraseña de prueba escrita a mano: entra y pinta
  {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, serviceWorkers: 'block' });
    const pg = await pagina(ctx, `retos.html?${D}`);
    await pg.fill('#clave', K.CONTRASENA_PRUEBA); await pg.click('#form-clave button[type=submit]');
    await pg.waitForSelector('#selector-anexos button');
    assert((await texto(pg)).includes(INVENTADO.retos));
    await pg.limpia(); await ctx.close();
  }
  bien('con la contraseña (la de prueba) escrita en la pantalla estándar, la página se abre');

  // con clave guardada: el contenido inventado y su uso
  const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, serviceWorkers: 'block' });
  await K.recordarPrueba(ctx);
  {
    const pg = await pagina(ctx, `retos.html?${D}`);
    await pg.waitForSelector(ESPERA.retos);
    assert.deepStrictEqual(await pg.locator('#selector-anexos button').allInnerTexts(), ['Ejemplo inventado A\nPrueba de salida', 'Ejemplo inventado B\nSegunda prueba']);
    assert.strictEqual(await pg.textContent('#titulo-ejemplo'), 'Ejemplo inventado A · Prueba de salida');
    assert.strictEqual(await pg.locator('#panel-manos .fila-jugador').count(), 4);
    await pg.click('#btn-siguiente'); await pg.waitForSelector('.carro-continuo .ficha');
    assert.strictEqual(await pg.locator('#descripcion-paso strong').count(), 2, 'las negritas del texto se pintan como negritas');
    await pg.click('#btn-siguiente');
    assert((await pg.textContent('#caja-resumen')).includes('Resultado inventado'));
    assert(await pg.locator('#caja-resumen').isVisible());
    await pg.click('#btn-anterior'); assert(!(await pg.locator('#caja-resumen').isVisible()));
    await pg.click('#selector-anexos button >> nth=1');
    assert.strictEqual(await pg.textContent('#titulo-ejemplo'), 'Ejemplo inventado B · Segunda prueba');
    assert.deepStrictEqual(await pg.locator('#selector-anexos button').evaluateAll((bs) => bs.map((x) => x.classList.contains('activo'))), [false, true]);
    await pg.click('#btn-distribucion'); assert(!(await pg.locator('#panel-manos').evaluate((e) => e.classList.contains('visible'))));
    await pg.limpia(); await pg.close();
  }
  {
    const pg = await pagina(ctx, `ejemplos-libro.html?${D}`);
    await pg.waitForSelector(ESPERA['ejemplos-libro']);
    assert((await texto(pg)).includes(INVENTADO['ejemplos-libro']));
    await pg.click('.caso-item summary >> nth=0'); await pg.waitForSelector('.aviso-escribir >> nth=0');
    assert(await pg.locator('.aviso-escribir').first().isVisible(), 'sin escribir no se abre la respuesta');
    assert(!(await pg.locator('.caso-item details').first().evaluate((d) => d.open)));
    await pg.fill('.caso-item textarea >> nth=0', 'mi razonamiento'); await pg.click('.caso-item summary >> nth=0');
    assert(await pg.locator('.caso-item details').first().evaluate((d) => d.open));
    await pg.limpia(); await pg.close();
  }
  {
    const pg = await pagina(ctx, `federacion-jaume-i.html?${D}`);
    await pg.waitForSelector(ESPERA['federacion-jaume-i']);
    assert((await texto(pg)).includes(INVENTADO['federacion-jaume-i']));
    await pg.click('.logo-box >> nth=1'); await pg.waitForSelector('#lightbox.open');
    assert(/img\/jaume-i\/logo-federacion\.jpg$/.test(await pg.getAttribute('#lightbox-img', 'src')));
    await pg.click('#lightbox'); await pg.waitForSelector('#lightbox:not(.open)', { state: 'attached' });
    await pg.limpia(); await pg.close();
  }
  bien('con la clave de prueba, las tres páginas pintan su contenido inventado y se usan (pestañas y pasos, respuestas tras escribir, escudo ampliado)');

  // sin contenido subido: «Este contenido se está preparando» y nada más
  for (const p of PAGINAS) {
    const pg = await pagina(ctx, `${p}.html?${D}`, (x) => x.route('**/datos/_prueba/extra-*.json*', (r) => r.fulfill({ status: 404, body: 'no' })));
    await pg.waitForSelector('#preparando');
    assert.strictEqual((await pg.locator('main').innerText()).trim(), 'Este contenido se está preparando.', p);
    assert.strictEqual(await pg.locator('#extra, #mesa-juego, .caso-item, .logo-box').count(), 0, p);
    await pg.limpia(); await pg.close();
  }
  bien('sin el archivo cifrado, cada página dice «Este contenido se está preparando.» y nada más');

  // contenido con código, estilos, eventos y enlaces de fuera: no se pinta nada de eso (aunque viniera cifrado con la clave buena)
  const MALO = '<p class="ok">Texto inventado sano</p><script>window.__x = 1</script><img src="x.png" onerror="window.__x = 2" alt="a"><p style="color:red">rojo</p>'
    + '<a href="https://malo.example/x">fuera</a><a href="javascript:alert(1)">js</a><iframe src="https://malo.example"></iframe><style>body{display:none}</style>'
    + '<svg><script>window.__x = 3</script></svg><div onclick="window.__x = 4" id="raro" data-x="1">pulsa</div><img src="//malo.example/a.png" alt="b"><form action="https://malo.example"><input name="q"></form>'
    // entradas hostiles inventadas: ninguna debe llegar al resultado
    + '<a href="/\\sitio-inventado.example/">a1</a><a href="\\\\sitio-inventado.example">a2</a><a href="//sitio-inventado.example/">a3</a><a href="/&#92;sitio-inventado.example/">a3b</a>'
    + '<a href="JaVaScRiPt:alert(1)">a4</a><a href="  javascript:alert(1)">a5</a><a href="java&#x09;script:alert(1)">a6</a><a href="&#106;avascript:alert(1)">a7</a><a href="&Tab;javascript&colon;alert(1)">a8</a>'
    + '<a href="data:text/html;base64,PHA+">a9</a><a href="vbscript:x">a10</a><a href="/\t/sitio-inventado.example/">a11</a><a href="/&#10;/sitio-inventado.example/">a12</a>'
    + '<img src="/\\sitio-inventado.example/i.png" alt="i1"><img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" alt="i2"><img src="JAVASCRIPT:x" alt="i3"><img src="x.png" data-ampliar="/\\sitio-inventado.example/g.png" alt="i4">'
    + '<img src="y.png" data-ampliar="//sitio-inventado.example/g.png" alt="i5"><img src="z.png" data-ampliar="javascript:x" alt="i6">'
    + '<svg onload="window.__x = 8"><circle/></svg><math><mi xlink:href="javascript:x">m</mi></math><p onmouseover="window.__x = 9">on1</p><p ONCLICK = "window.__x = 10">on2</p><p/onfocus=window.__x=11>on3</p>';
  const servir = (p, datos) => (x) => x.route(`**/datos/_prueba/extra-${p}.json*`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: K.sobreTexto(K.clavePrueba(), JSON.stringify(datos)) }));
  for (const p of ['ejemplos-libro', 'federacion-jaume-i']) {
    const pg = await pagina(ctx, `${p}.html?${D}`, servir(p, { tipo: 'extra', pagina: p, html: MALO }));
    await pg.waitForSelector('#extra .ok');
    const r = await pg.evaluate(() => {
      const ex = document.getElementById('extra');
      return { x: window.__x, peligro: ex.querySelectorAll('script, iframe, style, svg, form, input, [style], [id]').length,
        on: [...ex.querySelectorAll('*')].some((e) => [...e.attributes].some((a) => /^on/i.test(a.name))),
        ampliar: [...ex.querySelectorAll('[data-ampliar]')].map((e) => e.getAttribute('data-ampliar')),
        hrefs: [...ex.querySelectorAll('[href], [src]')].map((e) => e.getAttribute('href') || e.getAttribute('src')), texto: ex.innerText };
    });
    assert.strictEqual(r.x, undefined, p + ': se ejecutó código');
    assert.strictEqual(r.peligro, 0, p); assert.strictEqual(r.on, false, p);
    assert.deepStrictEqual(r.hrefs, ['x.png', 'x.png', 'y.png', 'z.png'], p + ': ' + r.hrefs);
    assert.deepStrictEqual(r.ampliar, [], p + ': data-ampliar de otra web: ' + r.ampliar);
    assert(r.texto.includes('Texto inventado sano'), p);
    await pg.waitForTimeout(300); await pg.limpia(); await pg.close();
  }
  {
    const malo = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos/extra-retos.json'), 'utf8'));
    malo.anexos[0].textos[1] = '<strong>bien</strong><img src="x" onerror="window.__x = 5"><script>window.__x = 6</script><a href="https://malo.example">fuera</a>';
    const pg = await pagina(ctx, `retos.html?${D}`, servir('retos', malo));
    await pg.waitForSelector(ESPERA.retos); await pg.click('#btn-siguiente');
    const r = await pg.evaluate(() => ({ x: window.__x, n: document.querySelectorAll('#descripcion-paso script, #descripcion-paso [onerror], #descripcion-paso [href]').length, b: document.querySelectorAll('#descripcion-paso strong').length }));
    assert.deepStrictEqual(r, { x: undefined, n: 0, b: 1 });
    await pg.limpia(); await pg.close();
    malo.anexos[0].manos[0].nombre = 'J1 <img src=x onerror="window.__x=7">';
    const pg2 = await pagina(ctx, `retos.html?${D}`, servir('retos', malo));
    await pg2.waitForSelector('#preparando'); assert.strictEqual(await pg2.evaluate(() => window.__x), undefined);
    await pg2.limpia(); await pg2.close();
  }
  bien('lo que viene cifrado se limpia al pintarlo: sin scripts, estilos, on*, iframes, formularios ni enlaces a otras webs; unos ejemplos con nombres raros no se pintan');
  await ctx.close();

  // --- la mesa: valida, cifra y sube ---
  async function mesa(semilla) {
    const c = await b.newContext({ viewport: { width: 1000, height: 900 }, serviceWorkers: 'block' });
    const api = await instalar(c);
    await recordarWeb(c);
    if (semilla) semilla(api);
    await c.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    const pg = await pagina(c, 'publicar.html');
    await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' });
    await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
    return { c, pg, api };
  }
  // Todo entra por «Subir archivo» (un solo campo en la página): si es de una de las tres páginas, sale el paso de cifrar y subir, con la página ya elegida.
  const elegir = async (pg, pagina_, nombre, texto_) => {
    await pg.setInputFiles('#archivo', { name: nombre, mimeType: 'text/plain', buffer: Buffer.from(texto_, 'utf8') });
    await pg.waitForSelector('#extra-pagina, #paso-publicar:not([hidden])');
    if (await pg.locator('#extra-pagina').count()) await pg.selectOption('#extra-pagina', pagina_);
  };
  const PAGINA_EJ = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Prueba</title><link rel="stylesheet" href="assets/ejemplos-libro.css"></head><body>'
    + '<header class="portada"><h1>Casos inventados para subir</h1></header><main class="ev3"><article class="caso-item ev7"><p class="ev8">1) Caso inventado.</p>'
    + '<textarea class="ev9" rows="2" placeholder="Escribe"></textarea><details><summary class="ev11">Respuesta</summary><div class="ev12">Respuesta inventada.</div></details></article></main>'
    + '<!-- comentario --><a href="./" class="boton">Volver</a><script src="assets/ejemplos-libro.js?v=1"></script></body></html>';
  {
    const { c, pg, api } = await mesa();
    // lo que no se acepta
    for (const [nombre, t, motivo] of [
      ['a.html', PAGINA_EJ.replace('</main>', '<script>alert(1)</script></main>'), /código/],
      ['a.html', PAGINA_EJ.replace('<p class="ev8">', '<p class="ev8" style="color:red">'), /estilo/],
      ['a.html', PAGINA_EJ.replace('</main>', '<style>p{}</style></main>'), /estilo/],
      ['a.html', PAGINA_EJ.replace('<textarea', '<textarea onfocus="x()"'), /on/],
      ['a.html', PAGINA_EJ.replace('href="./"', 'href="https://otra.example/"'), /otras webs/],
      ['a.html', PAGINA_EJ.replace('</main>', '<script src="https://otra.example/x.js"></script></main>'), /código/],
      ['a.html', PAGINA_EJ.replace('</main>', '<iframe src="x.html"></iframe></main>'), /iframe/],
    ]) {
      await elegir(pg, 'ejemplos-libro', nombre, t);
      await pg.waitForSelector('#extra-estado.caja');
      assert(motivo.test(await pg.textContent('#extra-estado')), `${motivo}: ${await pg.textContent('#extra-estado')}`);
      assert(await pg.locator('#extra-subir').isDisabled());
    }
    await elegir(pg, 'retos', 'retos.js', 'var anexos = [{ titulo: "x", manos: [], vueltas: [], textos: [], jugadasMesa: [], resumen: "" }].map(alert);'); await pg.waitForSelector('#extra-estado.caja');
    assert(/Detrás de la lista/.test(await pg.textContent('#extra-estado')));
    assert(await pg.locator('#extra-subir').isDisabled());
    await elegir(pg, 'retos', 'ejemplos-libro.html', PAGINA_EJ); await pg.waitForSelector('#extra-estado.caja');
    assert(/retos\.js/.test(await pg.textContent('#extra-estado')));
    // lo que no es de estas páginas sigue el camino de siempre (no se publica; se puede guardar en programas-domino)
    for (const [n, t] of [['a.txt', 'solo texto sin etiquetas'], ['b.js', 'var nada = 1;'], ['c.html', '<!DOCTYPE html><html><body><p>Otra página cualquiera</p></body></html>']]) {
      await pg.setInputFiles('#archivo', { name: n, mimeType: 'text/plain', buffer: Buffer.from(t, 'utf8') });
      await pg.waitForSelector('#paso-publicar:not([hidden])');
      assert.strictEqual(await pg.locator('#extra-pagina').count(), 0, n);
      assert(/No es un archivo que la mesa publique/.test(await pg.textContent('#lectura')), n);
    }
    assert.deepStrictEqual(api.puts, [], 'no se ha subido nada');
    bien('la mesa rechaza, sin subir nada, el contenido con código, estilos, on*, iframes, enlaces a otras webs o unos ejemplos que no entiende; lo que no es de estas páginas sigue el camino de siempre');

    // una página buena: se limpia, se cifra y se sube
    await elegir(pg, 'ejemplos-libro', 'ejemplos-libro.html', PAGINA_EJ);
    await pg.waitForSelector('#extra-subir:not([disabled])');
    assert(/ejemplos/i.test(await pg.textContent('#extra-estado')));
    await pg.click('#extra-subir');
    await pg.waitForSelector('#registro-extra:has-text("Página subida")');
    assert.deepStrictEqual(api.puts.map((x) => x.ruta), ['datos/extra-ejemplos-libro.json']);
    assert.deepStrictEqual(api.enClaro, []);
    assert(K.esSobre(api.repos.web.get('datos/extra-ejemplos-libro.json').texto), 'va cifrado');
    const j = api.json('web', 'datos/extra-ejemplos-libro.json');
    assert.deepStrictEqual(Object.keys(j).sort(), ['html', 'pagina', 'tipo']);
    assert.strictEqual(j.tipo, 'extra'); assert.strictEqual(j.pagina, 'ejemplos-libro');
    assert(j.html.includes('Casos inventados para subir') && j.html.includes('Respuesta inventada.'));
    assert(!/script|<link|<title|<!--|<main|<head[ >]/i.test(j.html), j.html);
    assert(j.html.includes('<a href="./" class="boton">Volver</a>') || j.html.includes('<a class="boton" href="./">Volver</a>'), j.html);
    bien('la mesa limpia la página (sin cabecera, comentarios ni el script de la página), la cifra en el navegador y la sube a datos/extra-ejemplos-libro.json');

    // retos: el retos.js de antes (lista «anexos» en JavaScript, sin ejecutarlo)
    const viejo = fs.readFileSync(path.join(__dirname, 'datos/extra-retos.json'), 'utf8');
    const anexos = JSON.parse(viejo).anexos;
    const js = `    var anexoActual = 0;\n    // comentario\n    var anexos = [\n${anexos.map((a) => `        {\n            titulo: ${JSON.stringify(a.titulo)},\n            manos: [${a.manos.map((m) => `{ nombre: '${m.nombre}', pareja: "${m.pareja}", gana: ${m.gana}, fichas: ${JSON.stringify(m.fichas)} },`).join('\n')}\n            ],\n            vueltas: ${JSON.stringify(a.vueltas)},\n            textos: ${JSON.stringify(a.textos)},\n            jugadasMesa: ${JSON.stringify(a.jugadasMesa)},\n            /* fin */ resumen: ${JSON.stringify(a.resumen)}\n        }`).join(',\n')}\n    ];\n    function obtenerPatron(num) { return "000"; }\n`;
    await elegir(pg, 'retos', 'retos.js', js);
    await pg.waitForSelector('#extra-subir:not([disabled])');
    assert(/2 ejemplos/.test(await pg.textContent('#extra-estado')), await pg.textContent('#extra-estado'));
    await pg.click('#extra-subir');
    await pg.waitForSelector('#registro-extra:has-text("Página subida")');
    const r = api.json('web', 'datos/extra-retos.json');
    assert.deepStrictEqual(r, JSON.parse(viejo));
    assert.deepStrictEqual(api.enClaro, []);
    bien('retos: la mesa lee la lista de ejemplos del retos.js antiguo sin ejecutarlo y la sube cifrada a datos/extra-retos.json');

    // la página del otro tipo no vale para retos, ni retos para las otras
    await elegir(pg, 'retos', 'ejemplos-libro.html', PAGINA_EJ); await pg.waitForSelector('#extra-estado.caja');
    await elegir(pg, 'federacion-jaume-i', 'retos.js', js); await pg.waitForSelector('#extra-estado.caja');
    assert(/retos/i.test(await pg.textContent('#extra-estado')));
    await pg.limpia(); await c.close();
    bien('cada página solo acepta su tipo de archivo');
  }
  {
    // cambiar la contraseña vuelve a cifrar también el contenido de las páginas sueltas
    const NUEVA = 'otra contraseña para la web de prueba';
    const { c, pg, api } = await mesa((a) => { for (const p of PAGINAS) a.ponerCifrado(`datos/extra-${p}.json`, fs.readFileSync(path.join(__dirname, `datos/extra-${p}.json`))); });
    await pg.click('#clave-estado button:text-is("Cambiar la contraseña")');
    api.conocer(NUEVA);
    await pg.fill('#nueva-clave', NUEVA); await pg.check('#apuntada');
    await pg.click('#panel-clave button:text-is("Cifrar con esta contraseña")');
    await pg.waitForSelector('#registro-clave:has-text("Contraseña cambiada")');
    for (const p of PAGINAS) assert.strictEqual(api.cifradoCon(`datos/extra-${p}.json`), 1, p);
    assert.deepStrictEqual(api.json('web', 'datos/extra-retos.json'), JSON.parse(fs.readFileSync(path.join(__dirname, 'datos/extra-retos.json'), 'utf8')));
    assert.deepStrictEqual(api.enClaro, []);
    await c.close();
    bien('al cambiar la contraseña, el contenido de las tres páginas se cifra de nuevo con la nueva');
  }
  // --- calendario: la imagen se sube cifrada desde el panel y la página pide la contraseña. Imágenes inventadas, hechas aquí ---
  {
    const lienzo = await b.newPage({ viewport: { width: 900, height: 1600 } });
    await lienzo.setContent('<h1>Calendario inventado</h1><p>Ciudad de Prueba, 1 de enero</p>');
    const png = await lienzo.screenshot(), jpg = await lienzo.screenshot({ type: 'jpeg' });
    await lienzo.close();
    const uri = (buf, t) => `data:image/${t};base64,${buf.toString('base64')}`;
    const CAL = 'calendario-domino-espa%C3%B1a-2027.html', RUTA = 'datos/extra-calendario.json';
    // una imagen grande pero dentro del límite: relleno entre el principio y el final (los visores lo ignoran; sirve para probar el tamaño)
    const gorda = (n) => Buffer.concat([png.subarray(0, -12), trozo(n), png.subarray(-12)]);
    function trozo(n) {
      const datos = Buffer.concat([Buffer.from('teSt'), Buffer.alloc(n)]), largo = Buffer.alloc(4), crc = Buffer.alloc(4);
      largo.writeUInt32BE(n); crc.writeUInt32BE(require('zlib').crc32(datos));
      return Buffer.concat([largo, datos, crc]);
    }
    const subirImagen = async (pg, nombre, buffer) => {
      await pg.setInputFiles('#archivo', { name: nombre, mimeType: 'application/octet-stream', buffer });
      await pg.waitForSelector('#calendario-estado, #paso-publicar:not([hidden])');
    };

    const { c, pg, api } = await mesa();
    for (const [nombre, buf, motivo] of [
      ['cortada.jpg', jpg.subarray(0, jpg.length / 2), /dañada/],
      ['cortada.png', png.subarray(0, png.length / 2), /dañada/],
      ['basura.jpg', Buffer.concat([jpg.subarray(0, 3), Buffer.alloc(500, 7), Buffer.from([0xff, 0xd9])]), /dañada/],
      ['enorme.png', gorda(3 * 1024 * 1024), /máximo son 3 MB/],
    ]) {
      await subirImagen(pg, nombre, buf);
      await pg.waitForSelector('#calendario-estado.caja');
      assert(motivo.test(await pg.textContent('#calendario-estado')), `${nombre}: ${await pg.textContent('#calendario-estado')}`);
      assert(await pg.locator('#calendario-subir').isDisabled(), nombre);
    }
    await subirImagen(pg, 'foto.png', png);
    assert(/¿Es el calendario de España\?/.test(await pg.textContent('#lectura')));
    await pg.click('#calendario-no'); // otra imagen: el camino de siempre
    await pg.waitForSelector('#paso-publicar:not([hidden])');
    assert(/No es un archivo que la mesa publique/.test(await pg.textContent('#lectura')));
    assert.deepStrictEqual(api.puts, [], 'no se ha subido nada');
    bien('calendario: una imagen dañada o de más de 3 MB no se sube; si no es el calendario, sigue el camino de siempre');

    for (const [nombre, buf, t] of [['calendario.jpg', jpg, 'jpeg'], ['otro-nombre.PNG', png, 'png']]) { // la segunda sustituye a la primera
      await subirImagen(pg, nombre, buf);
      await pg.waitForSelector('#calendario-subir:not([disabled])');
      await pg.click('#calendario-subir');
      await pg.waitForSelector('#registro-extra:has-text("Calendario subido")');
      assert(K.esSobre(api.repos.web.get(RUTA).texto), 'va cifrado');
      assert(!api.repos.web.get(RUTA).texto.includes(buf.toString('base64').slice(100, 160)), 'sin trozos en claro');
      const j = api.json('web', RUTA);
      assert.deepStrictEqual(j, { tipo: 'extra', pagina: 'calendario', html: `<img src="${uri(buf, t)}" alt="Calendario Dominó España 2027">` });
    }
    assert.deepStrictEqual(api.puts.map((x) => `${x.clave || ''}${x.ruta}`).filter((r) => !r.endsWith(RUTA)), [], 'nada más, ni copia en programas-domino');
    assert.strictEqual(api.puts.length, 2); assert.deepStrictEqual(api.putsProg, []);
    assert.deepStrictEqual(api.enClaro, []);
    await pg.limpia(); await c.close();
    bien('calendario: .jpg y .png se suben cifradas a datos/extra-calendario.json, sin copia; subir otra sustituye a la anterior');

    // cambiar la contraseña: también el calendario, aunque pase de 1 MB
    const grande = gorda(2900000), datos = { tipo: 'extra', pagina: 'calendario', html: `<img src="${uri(grande, 'png')}" alt="Calendario Dominó España 2027">` };
    {
      const { c, pg, api } = await mesa();
      await subirImagen(pg, 'grande.png', grande);
      await pg.waitForSelector('#calendario-subir:not([disabled])');
      await pg.click('#calendario-subir');
      await pg.waitForSelector('#registro-extra:has-text("Calendario subido")');
      await pg.click('#clave-estado button:text-is("Cambiar la contraseña")');
      const NUEVA = 'otra contraseña para la web de prueba';
      api.conocer(NUEVA);
      await pg.fill('#nueva-clave', NUEVA); await pg.check('#apuntada');
      await pg.click('#panel-clave button:text-is("Cifrar con esta contraseña")');
      await pg.waitForSelector('#registro-clave:has-text("Contraseña cambiada")');
      assert.strictEqual(api.cifradoCon(RUTA), 1);
      assert.deepStrictEqual(api.json('web', RUTA), datos);
      assert.deepStrictEqual(api.enClaro, []);
      await c.close();
      bien('calendario: al cambiar la contraseña se cifra de nuevo, también con casi 3 MB');
    }

    // la página
    const ctx = await b.newContext({ viewport: { width: 320, height: 700 }, serviceWorkers: 'block', acceptDownloads: true });
    const servir = (d) => (p) => p.route('**/datos/_prueba/extra-calendario.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), Buffer.from(JSON.stringify(d)))) }));
    {
      const pg = await pagina(ctx, `${CAL}?${D}`, servir(datos));
      await pg.waitForSelector('#candado #clave');
      assert.strictEqual(await pg.locator('#extra, main img, a[download]').count(), 0, 'sin contraseña no enseña nada');
      await pg.close();
    }
    await K.recordarPrueba(ctx);
    for (const [buf, t, ext] of [[grande, 'png', 'png'], [jpg, 'jpeg', 'jpg']]) {
      const d = { tipo: 'extra', pagina: 'calendario', html: `<img src="${uri(buf, t)}" alt="Calendario Dominó España 2027">` };
      const pg = await pagina(ctx, `${CAL}?${D}`, servir(d));
      await pg.waitForSelector('.visor-calendario img');
      await pg.waitForFunction(() => document.querySelector('.visor-calendario img').naturalWidth > 0);
      const ancho = () => pg.evaluate(() => [document.querySelector('.visor-calendario img').getBoundingClientRect().width, document.documentElement.scrollWidth - innerWidth]);
      const [w0, sobra0] = await ancho();
      assert(w0 <= 320 && sobra0 <= 0, `entera: ${w0}, ${sobra0}`);
      await pg.click('button:text-is("🔍 Ampliar")');
      const [w1, sobra1] = await ancho();
      assert(w1 >= 2 * w0 - 1 && sobra1 <= 0, `ampliada dentro de su caja: ${w1}, ${sobra1}`);
      await pg.click('button:text-is("Ver entera")');
      assert.strictEqual((await ancho())[0], w0);
      const [bajada] = await Promise.all([pg.waitForEvent('download'), pg.click('a:text-is("📥 Descargar imagen")')]);
      assert.strictEqual(bajada.suggestedFilename(), `Calendario-Domino-Espana-2027.${ext}`);
      assert(fs.readFileSync(await bajada.path()).equals(buf), 'se descarga la imagen tal cual');
      assert.strictEqual(await pg.locator('a:text-is("← Volver a campeonatos")').count(), 1);
      await pg.limpia(); await pg.close();
    }
    for (const html of ['<img src="x.png" alt="a">', `<img src="${uri(png, 'png')}" alt="a"><p>más</p>`, '<p>texto</p>']) {
      const pg = await pagina(ctx, `${CAL}?${D}`, servir({ tipo: 'extra', pagina: 'calendario', html }));
      await pg.waitForSelector('#preparando');
      await pg.close();
    }
    const vacia = await pagina(ctx, `${CAL}?${D}`);
    await vacia.waitForSelector('#preparando');
    await ctx.close();
    bien('calendario: sin contraseña no se ve; con ella, entera a 320 px, se amplía y se descarga; sin archivo o con otra cosa dentro, «se está preparando»');
  }
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
