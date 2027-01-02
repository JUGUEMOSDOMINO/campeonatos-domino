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


  // --- Federación: vídeos y logos (inventados), sin navegador ---
  const X = require('../assets/extras.js');
  const FED = 'federacion-jaume-i';
  const C1 = 'abcDEF123_-', C2 = 'ZZZzzz99900';
  for (const e of [`https://youtu.be/${C1}`, `youtu.be/${C1}?si=xx`, `https://www.youtube.com/watch?v=${C1}`, `https://m.youtube.com/watch?t=9&v=${C1}`, `https://youtube.com/shorts/${C1}`, `https://www.youtube.com/live/${C1}?feature=share`, `  https://youtu.be/${C1}  `]) {
    assert.deepStrictEqual(X.codigoDeEnlace(e), { codigo: C1 }, e);
  }
  for (const [e, motivo] of [['', /Pega el enlace/], ['https://vimeo.com/123', /no es de YouTube/], [`https://youtube.com.malo.example/watch?v=${C1}`, /no es de YouTube/], ['no es un enlace', /no es de YouTube/],
    [`javascript:alert(1)`, /no es de YouTube/], ['https://www.youtube.com/@canal', /no lleva a un vídeo/], ['https://www.youtube.com/playlist?list=PL1', /no lleva a un vídeo/],
    ['https://youtu.be/corto', /incompleto/], [`https://youtu.be/${C1}XX`, /incompleto/], ['https://www.youtube.com/watch?v=a"><script>', /incompleto/]]) {
    const r = X.codigoDeEnlace(e);
    assert(motivo.test(r.problema || ''), `${e}: ${JSON.stringify(r)}`);
    assert.strictEqual(r.codigo, undefined, e);
  }
  bien('enlaces de YouTube: youtu.be, watch?v=, /shorts/ y /live/ dejan solo el código; con otro enlace se dice qué falla');
  const V = (titulo, fecha, codigo) => ({ titulo, fecha, codigo });
  assert.deepStrictEqual(X.videosValidos([V('Viejo', '2026-01-05', C1), V('Nuevo', '2026-12-31', C2), V('', '2026-01-01', C1), V('Sin fecha', 'ayer', C1), V('Código raro', '2026-01-01', 'javascript:x'),
    V('Código largo', '2026-01-01', C1 + 'x'), { titulo: 'Con de más', fecha: '2026-06-01', codigo: C1, url: 'https://malo.example' }, null, 7]),
  [V('Nuevo', '2026-12-31', C2), V('Con de más', '2026-06-01', C1), V('Viejo', '2026-01-05', C1)]);
  assert.deepStrictEqual(X.videosValidos(undefined), []);
  assert.strictEqual(X.urlDeVideo(C1), `https://www.youtube.com/watch?v=${C1}`);
  for (const c of ['', 'corto', `${C1}&x=1`, '../../../x/', undefined]) assert.strictEqual(X.urlDeVideo(c), null, String(c));
  bien('vídeos: al pintar solo pasan los que tienen título, fecha y un código de 11 caracteres, lo más reciente primero; el enlace lo construye el código');
  const IMG = 'data:image/jpeg;base64,/9j/2Q==';
  assert.deepStrictEqual(X.logosValidos([{ asociacion: '  Club   Uno ', imagen: IMG }, { asociacion: 'Club Dos', imagen: 'https://malo.example/a.png' }, { asociacion: 'Club Tres', imagen: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { asociacion: '', imagen: IMG }, { asociacion: 'Enorme', imagen: 'data:image/png;base64,' + 'A'.repeat(90000) }, null]), [{ asociacion: 'Club Uno', imagen: IMG }]);
  bien('logos: solo imágenes data: JPG o PNG de menos de 60 KB, con el nombre de su asociación');
  {
    const nuevo = { tipo: 'extra', pagina: FED, html: '<p>nuevo</p>', videos: ['sobra'] };
    X.conservar(nuevo, { tipo: 'extra', pagina: FED, html: '<p>viejo</p>', videos: [V('A', '2026-01-01', C1)], logos: [{ asociacion: 'Club Uno', imagen: IMG }] });
    assert.deepStrictEqual(nuevo, { tipo: 'extra', pagina: FED, html: '<p>nuevo</p>', videos: [V('A', '2026-01-01', C1)], logos: [{ asociacion: 'Club Uno', imagen: IMG }] });
    const solo = { tipo: 'extra', pagina: FED, html: '<p>x</p>' };
    X.conservar(solo, null);
    assert.deepStrictEqual(solo, { tipo: 'extra', pagina: FED, html: '<p>x</p>' });
  }
  bien('volver a subir la página conserva los vídeos y los logos que ya había; un archivo sin ellos se queda como antes');
  {
    const { simular, WEB } = require('./github_memoria.cjs');
    const RUTA = `datos/extra-${FED}.json`;
    const preparar = async () => {
      const s = await simular();
      await s.ponerWeb(RUTA, JSON.stringify({ tipo: 'extra', pagina: FED, html: '<p>v1</p>' }));
      Mesa.token.usar('ghp_TOKEN_DE_PRUEBA');
      await Mesa.estadoClave();
      assert(await Mesa.abrirClave('contraseña de la web de prueba', false));
      return s;
    };
    const datos = { tipo: 'extra', pagina: FED, html: '<p>v2</p>' };
    const nadieMas = (publicado) => { if (publicado.json.html !== '<p>v1</p>') throw new Error('han publicado entre medias'); };
    let s = await preparar();
    let r = await Mesa.ejecutar(X.planSobreLoPublicado(Mesa, FED, datos, nadieMas).pasos);
    assert.strictEqual(r.error, null);
    assert.strictEqual(s.commits.length, 1); assert.deepStrictEqual(s.commits[0].rutas, [RUTA]);
    assert.deepStrictEqual(await s.web(RUTA), datos); assert.deepStrictEqual(s.enClaro, []);
    // otra mesa publica justo antes de mover main: se vuelve a mirar y no se pisa
    s = await preparar();
    const ajeno = { tipo: 'extra', pagina: FED, html: '<p>de otra mesa</p>' };
    let hecho = false;
    s.antesDeEscribir = async (m) => { if (m === 'PATCH' && !hecho) { hecho = true; await s.ponerWeb(RUTA, JSON.stringify(ajeno)); } };
    r = await Mesa.ejecutar(X.planSobreLoPublicado(Mesa, FED, datos, nadieMas).pasos);
    assert(r.error && /entre medias/.test(r.error.message), r.error && r.error.message);
    assert.strictEqual(s.commits.length, 0); assert.deepStrictEqual(await s.web(RUTA), ajeno);
    Mesa.olvidarClave(); Mesa.token.borrar();
  }
  bien('guardar sobre lo publicado: un solo commit; si otra mesa publica entre medias, no se pisa lo suyo');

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
        hrefs: [...ex.querySelectorAll('[href]:not(.banner-videoteca), [src]')].map((e) => e.getAttribute('href') || e.getAttribute('src')), texto: ex.innerText };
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

  // --- la página de la Federación: banner, videoteca y logos que llegan como datos ---
  {
    const portada = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
    assert(portada.includes('<div class="banner-fed-sub">Ver asociaciones y videoteca →</div>') && !portada.includes('Ver clubes y asociaciones federadas'), 'banner de la portada');
    bien('portada: el banner de la Federación dice «Ver asociaciones y videoteca →»');
  }
  const BASE_FED = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos/extra-federacion-jaume-i.json'), 'utf8'));
  const CLUB = 'Club Inventado de Prueba con un nombre muy largo para ver que cabe';
  const ABRE = `${'federacion-jaume-i'}.html?${D}`;
  const comprobarAncho = async (pg, donde) => {
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, donde + ': se desborda');
    const cortados = await pg.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5); }).map((e) => e.tagName + '.' + e.className));
    assert.deepStrictEqual(cortados, [], donde);
  };
  {
    await ctx.route('https://www.youtube.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>inventado</p>' }));
    // un archivo de antes (sin vídeos ni logos): como siempre, más el banner
    let pg = await pagina(ctx, ABRE);
    await pg.setViewportSize({ width: 320, height: 700 });
    await pg.waitForSelector('a.banner-videoteca');
    assert.strictEqual(await pg.textContent('a.banner-videoteca'), '🎬 Videoteca Oficial FVD →');
    assert(await pg.evaluate(() => !!(document.querySelector('.banner-videoteca').compareDocumentPosition(document.querySelector('.grid')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'va antes de los logos');
    assert.strictEqual(await pg.locator('#extra .logo-box img').count(), 2);
    assert(!(await pg.locator('#videoteca').isVisible()));
    await comprobarAncho(pg, 'federación a 320');
    await pg.focus('a.banner-videoteca'); await pg.keyboard.press('Enter');
    await pg.waitForSelector('#videoteca', { state: 'visible' });
    assert((await pg.textContent('#videoteca')).includes('Todavía no hay vídeos'));
    assert(!(await pg.locator('#extra').isVisible()));
    await comprobarAncho(pg, 'videoteca vacía a 320');
    assert((await pg.$eval('#videoteca .back-btn', (e) => e.getBoundingClientRect().height)) >= 44);
    await pg.click('#videoteca .back-btn'); await pg.waitForSelector('#extra', { state: 'visible' });
    assert(!(await pg.locator('#videoteca').isVisible()));
    await pg.goBack(); await pg.waitForSelector('#videoteca', { state: 'visible' }); // el «atrás» del móvil también vale
    await pg.limpia(); await pg.close();

    const largo = 'Final inventada de la liga de prueba con un título larguísimo para ver que cabe entero: Supercalifragilisticoespialidoso';
    const conVideos = { ...BASE_FED, videos: [{ titulo: 'El viejo', fecha: '2026-03-01', codigo: 'abcDEF123_-' }, { titulo: largo, fecha: '2027-01-02', codigo: 'ZZZzzz99900' }, { titulo: 'Con trampa', fecha: '2027-02-01', codigo: '" onclick="x' }] };
    pg = await pagina(ctx, ABRE, servir('federacion-jaume-i', conVideos));
    await pg.setViewportSize({ width: 320, height: 700 });
    await pg.click('a.banner-videoteca'); await pg.waitForSelector('#videoteca .video');
    assert.deepStrictEqual(await pg.locator('#videoteca .video-titulo').allTextContents(), [largo, 'El viejo']);
    assert.deepStrictEqual(await pg.locator('#videoteca time').allTextContents(), ['02/01/2027', '01/03/2026']);
    const enlaces = await pg.locator('#videoteca .video a').evaluateAll((l) => l.map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel, Math.round(a.getBoundingClientRect().height) >= 44]));
    assert.deepStrictEqual(enlaces, [['Ver vídeo', 'https://www.youtube.com/watch?v=ZZZzzz99900', '_blank', 'noopener noreferrer', true], ['Ver vídeo', 'https://www.youtube.com/watch?v=abcDEF123_-', '_blank', 'noopener noreferrer', true]]);
    assert.strictEqual(await pg.locator('iframe, video, embed, object').count(), 0);
    await comprobarAncho(pg, 'videoteca con vídeos a 320');
    await pg.focus('#videoteca .video a >> nth=0');
    const [otra] = await Promise.all([ctx.waitForEvent('page'), pg.keyboard.press('Enter')]);
    await otra.waitForLoadState(); assert.strictEqual(otra.url(), 'https://www.youtube.com/watch?v=ZZZzzz99900'); await otra.close();
    await pg.limpia(); await pg.close();
    bien('videoteca: banner antes de los logos; sin vídeos dice «Todavía no hay vídeos»; con vídeos, lo más reciente primero y «Ver vídeo» abre YouTube en otra pestaña; a 320 px y con teclado');

    // logos que llegan como datos: sustituyen al de la ficha o lo ponen donde no había; se ven enteros y se amplían
    const lienzo = await b.newPage();
    const [apaisado, ruido] = await lienzo.evaluate(() => [[400, 100, false], [400, 400, true]].map(([w, h, azar]) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, w, h);
      if (azar) { const d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 256; g.putImageData(d, 0, 0); }
      for (let q = 0.95; ; q -= 0.05) { const u = c.toDataURL('image/jpeg', q); if (u.length <= 80000) return u; }
    }));
    await lienzo.close();
    const sinLogo = '<article class="card"><div class="card-info"><h2 class="card-title">Asociación Sin Logo</h2></div></article>';
    const conLogos = { ...BASE_FED, html: BASE_FED.html.replace(/<\/div><\/div>$/, sinLogo + '</div></div>'), logos: [{ asociacion: CLUB, imagen: apaisado }, { asociacion: 'Asociación Sin Logo', imagen: apaisado }, { asociacion: 'Ya no está', imagen: apaisado }] };
    pg = await pagina(ctx, ABRE, servir('federacion-jaume-i', conLogos));
    await pg.setViewportSize({ width: 320, height: 700 });
    await pg.waitForSelector('#extra .logo-box');
    assert.deepStrictEqual(await pg.locator('.logo-box img').evaluateAll((l) => l.map((i) => i.getAttribute('src').slice(0, 5))), ['img/j', 'data:', 'data:']);
    await pg.waitForFunction(() => [...document.querySelectorAll('.logo-box img')].every((i) => i.complete && i.naturalWidth > 0));
    const dentro = await pg.locator('.logo-box img').evaluateAll((l) => l.map((i) => { const a = i.getBoundingClientRect(), c = i.parentElement.getBoundingClientRect(); return a.left >= c.left && a.right <= c.right && a.top >= c.top && a.bottom <= c.bottom && getComputedStyle(i).objectFit === 'contain'; }));
    assert.deepStrictEqual(dentro, [true, true, true], 'enteros, sin recortar');
    await comprobarAncho(pg, 'logos a 320');
    await pg.focus('.logo-box >> nth=2'); await pg.keyboard.press('Enter'); await pg.waitForSelector('#lightbox.open');
    assert.strictEqual(await pg.getAttribute('#lightbox-img', 'src'), apaisado);
    await pg.keyboard.press('Escape'); await pg.waitForSelector('#lightbox:not(.open)', { state: 'attached' });
    assert(await pg.evaluate(() => document.activeElement === document.querySelectorAll('.logo-box')[2]), 'el foco vuelve al logo');
    await pg.click('.logo-box >> nth=1'); await pg.waitForSelector('#lightbox.open'); await pg.click('#lightbox');
    await pg.limpia(); await pg.close();
    bien('logos: los subidos desde el panel sustituyen al de su ficha o lo ponen donde no había, se ven enteros y se amplían al tocarlos o con el teclado');

    // 60 asociaciones con el logo más grande que se admite: cabe, se abre y se ven
    const gordo = (() => { const b0 = Buffer.from(ruido.split(',')[1], 'base64'); return 'data:image/jpeg;base64,' + Buffer.concat([b0, Buffer.alloc(59999 - b0.length)]).toString('base64'); })(); // lo que sobra tras el final de la imagen se ignora
    const nombres = Array.from({ length: 60 }, (_, i) => `Asociación Inventada ${i + 1}`);
    const sesenta = { tipo: 'extra', pagina: 'federacion-jaume-i', html: `<div class="grid">${nombres.map((n) => `<article class="card"><div class="card-info"><h2 class="card-title">${n}</h2></div></article>`).join('')}</div>`, logos: nombres.map((n) => ({ asociacion: n, imagen: gordo })) };
    const sobre = K.sobreTexto(K.clavePrueba(), JSON.stringify(sesenta));
    pg = await pagina(ctx, ABRE, servir('federacion-jaume-i', sesenta));
    await pg.waitForSelector('#extra .logo-box');
    await pg.waitForFunction(() => [...document.querySelectorAll('.logo-box img')].filter((i) => i.naturalWidth > 0).length === 60, null, { timeout: 30000 });
    await pg.limpia(); await pg.close();
    bien(`60 asociaciones con logos de 60 KB: el archivo cifrado pesa ${(sobre.length / 1e6).toFixed(1)} MB, se abre y se ven los 60`);
  }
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
  // --- la mesa: «Federación: vídeos y logos» (todo inventado) ---
  {
    const RUTA = 'datos/extra-federacion-jaume-i.json';
    const BASE_FED = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos/extra-federacion-jaume-i.json'), 'utf8'));
    const CLUB = 'Club Inventado de Prueba con un nombre muy largo para ver que cabe', SOLA = 'Asociación Sin Logo', FEDE = 'Federación Inventada de Prueba';
    const HTML = BASE_FED.html.replace(/<\/div><\/div>$/, `<article class="card"><div class="card-info"><h2 class="card-title">${SOLA}</h2></div></article></div></div>`);
    const publicada = { tipo: 'extra', pagina: 'federacion-jaume-i', html: HTML };
    const poner = (d) => (a) => a.ponerCifrado(RUTA, Buffer.from(JSON.stringify(d)));
    const lienzo = await b.newPage();
    const [transparente, foto] = (await lienzo.evaluate(() => [[1600, 800, 'image/png'], [300, 900, 'image/jpeg']].map(([w, h, tipo]) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      if (tipo === 'image/jpeg') { const d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 256; g.putImageData(d, 0, 0); }
      else { g.fillStyle = '#00f'; g.fillRect(w / 4, h / 4, w / 2, h / 2); }
      return c.toDataURL(tipo, 1).split(',')[1];
    }))).map((x) => Buffer.from(x, 'base64'));
    const medir = (pg, uri) => pg.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [i.width, i.height, [...g.getImageData(1, 1, 1, 1).data]]; }, uri);
    await lienzo.close();
    const escogerLogo = async (pg, nombre, archivo, buffer) => {
      const [f] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(`#fed-logos li[data-asociacion="${nombre}"] button.fed-subir`)]);
      await f.setFiles({ name: archivo, mimeType: 'application/octet-stream', buffer });
    };
    const anadir = async (pg, titulo, fecha, enlace) => { await pg.fill('#fed-titulo', titulo); await pg.fill('#fed-fecha', fecha); await pg.fill('#fed-enlace', enlace); await pg.press('#fed-enlace', 'Enter'); };
    const cambios = (pg) => pg.locator('#fed-cambios li').allTextContents();
    const guardar = async (pg, api) => { const n = api.puts.length; await pg.click('#fed-guardar'); await pg.waitForSelector('#fed-estado:has-text("Guardado")'); return api.puts.slice(n).map((x) => x.ruta); };
    const htmlSinApartado = fs.readFileSync(path.join(raiz, 'publicar.html'), 'utf8');
    assert(/<details class="categoria plegable" id="plegar-federacion">\s*<summary><h2 class="cat-nombre" id="t-federacion">9\. Federación: vídeos y logos<\/h2>/.test(htmlSinApartado), 'apartado plegado como los demás');

    {
      const { c, pg, api } = await mesa();
      await pg.waitForSelector('#fed-caja:has-text("Subir archivo")');
      assert.strictEqual(await pg.locator('#fed-guardar').count(), 0);
      assert.deepStrictEqual(api.puts, []);
      await c.close();
      bien('panel: sin página de la Federación subida, dice que se suba primero con «Subir archivo»');
    }

    const { c, pg, api } = await mesa(poner(publicada));
    await pg.waitForSelector('#fed-logos li');
    assert.deepStrictEqual(await pg.locator('#fed-logos li').evaluateAll((l) => l.map((x) => [x.dataset.asociacion, x.querySelector('.fed-situacion').textContent, x.querySelector('button.fed-subir').textContent])),
      [[FEDE, 'Con logo', 'Cambiar logo'], [CLUB, 'Con logo', 'Cambiar logo'], [SOLA, 'Sin logo', 'Subir logo']]);
    assert(await pg.locator('#fed-guardar').isDisabled(), 'sin cambios no hay nada que guardar');
    for (const [t, f, e, motivo] of [['', '2026-05-01', 'https://youtu.be/abcDEF123_-', /título/], ['Uno', '', 'https://youtu.be/abcDEF123_-', /fecha/], ['Uno', '2026-05-01', 'https://vimeo.com/1', /no es de YouTube/]]) {
      await anadir(pg, t, f, e);
      assert(motivo.test(await pg.textContent('#fed-video-error')), `${motivo}: ${await pg.textContent('#fed-video-error')}`);
    }
    assert.strictEqual(await pg.locator('#fed-videos li').count(), 0);
    // lo escrito a medias no se pierde cuando el panel se refresca solo
    await pg.fill('#fed-titulo', 'A medio escribir');
    const leidas = () => api.reqs.filter((r) => r.ruta.endsWith('extra-federacion-jaume-i.json')).length, n0 = leidas();
    await pg.click('#actualizar'); await pg.waitForFunction(() => !document.body.dataset.espera);
    await pg.click('#plegar-federacion > summary'); await pg.click('#plegar-federacion > summary'); await pg.waitForTimeout(200);
    assert.strictEqual(await pg.inputValue('#fed-titulo'), 'A medio escribir');
    assert.strictEqual(leidas(), n0, 'no vuelve a leer mientras hay algo a medias');
    await anadir(pg, 'Vídeo inventado de marzo', '2026-03-01', 'https://youtu.be/abcDEF123_-?si=zz');
    await anadir(pg, 'Vídeo inventado de mayo', '2026-05-01', 'https://www.youtube.com/shorts/ZZZzzz99900');
    assert.strictEqual(await pg.inputValue('#fed-titulo') + await pg.inputValue('#fed-enlace') + await pg.textContent('#fed-video-error'), '', 'el formulario queda vacío');
    assert.deepStrictEqual(await pg.locator('#fed-videos .fed-video-titulo').allTextContents(), ['Vídeo inventado de mayo', 'Vídeo inventado de marzo']);
    await escogerLogo(pg, SOLA, 'logo.png', transparente);
    await pg.waitForSelector(`#fed-logos li[data-asociacion="${SOLA}"] img.fed-nuevo`);
    await escogerLogo(pg, CLUB, 'foto.jpg', foto);
    await pg.waitForSelector(`#fed-logos li[data-asociacion="${CLUB}"] img.fed-nuevo`);
    await escogerLogo(pg, FEDE, 'x.gif', Buffer.from('GIF89a-inventado'));
    await pg.waitForSelector('#fed-estado:has-text("JPG ni PNG")');
    await escogerLogo(pg, FEDE, 'rota.png', transparente.subarray(0, 40));
    await pg.waitForSelector('#fed-estado:has-text("dañada")');
    assert.deepStrictEqual(await cambios(pg), ['Se añade el vídeo «Vídeo inventado de mayo».', 'Se añade el vídeo «Vídeo inventado de marzo».', `Se cambia el logo de «${CLUB}».`, `Logo nuevo para «${SOLA}».`]);
    assert.deepStrictEqual(api.puts, [], 'nada se sube hasta «Guardar»');
    assert.strictEqual(await pg.locator('#paso-federacion button:text-is("Guardar")').count(), 1);
    await pg.setViewportSize({ width: 320, height: 700 });
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'panel a 320 px');
    assert.deepStrictEqual(await pg.locator('#paso-federacion button, #paso-federacion input:not([type=file]), #paso-federacion summary').evaluateAll((l) => l.filter((x) => x.offsetParent && x.getBoundingClientRect().height < 44).map((x) => x.id || x.textContent)), []);
    await pg.setViewportSize({ width: 1000, height: 900 });
    assert.deepStrictEqual(await guardar(pg, api), [RUTA]);
    let j = api.json('web', RUTA);
    assert.deepStrictEqual(j.videos, [{ titulo: 'Vídeo inventado de mayo', fecha: '2026-05-01', codigo: 'ZZZzzz99900' }, { titulo: 'Vídeo inventado de marzo', fecha: '2026-03-01', codigo: 'abcDEF123_-' }]);
    assert.strictEqual(j.html, HTML);
    assert.deepStrictEqual(j.logos.map((l) => l.asociacion).sort(), [CLUB, SOLA].sort());
    for (const l of j.logos) { assert(l.imagen.startsWith('data:image/jpeg;base64,')); assert(Buffer.from(l.imagen.split(',')[1], 'base64').length < 60000, l.asociacion + ': pesa de más'); }
    const deLogo = (d, n) => d.logos.find((l) => l.asociacion === n).imagen;
    const [an, al, blanco] = await medir(pg, deLogo(j, SOLA));
    assert.deepStrictEqual([an, al], [400, 200], 'reducido sin deformar'); assert(blanco.slice(0, 3).every((v) => v > 245), 'fondo blanco: ' + blanco);
    const [an2, al2] = await medir(pg, deLogo(j, CLUB));
    assert(al2 <= 400 && Math.abs(an2 / al2 - 1 / 3) < 0.02, `foto reducida: ${an2}x${al2}`);
    assert.deepStrictEqual(api.enClaro, []);
    await pg.waitForSelector('#fed-guardar:disabled');
    bien('panel: vídeos y logos (reducidos a 400 px, en JPG, con fondo blanco y menos de 60 KB) se preparan, se ve qué va a cambiar y «Guardar» los sube cifrados de una vez, sin tocar la página');

    // corregir y quitar un vídeo, y cambiar un logo
    await pg.click('#fed-videos li:has-text("de mayo") button.fed-corregir');
    assert.deepStrictEqual([await pg.inputValue('#fed-titulo'), await pg.inputValue('#fed-fecha'), await pg.inputValue('#fed-enlace')], ['Vídeo inventado de mayo', '2026-05-01', 'https://youtu.be/ZZZzzz99900']);
    await pg.fill('#fed-titulo', 'Vídeo de mayo corregido'); await pg.press('#fed-titulo', 'Enter');
    await pg.focus('#fed-videos li:has-text("de marzo") button.fed-quitar'); await pg.keyboard.press('Enter');
    assert.strictEqual(await pg.textContent('#fed-videos li:has-text("de marzo") button.fed-quitar'), 'No quitar');
    assert(await pg.evaluate(() => document.activeElement.classList.contains('fed-quitar')), 'el foco no se pierde');
    await escogerLogo(pg, SOLA, 'foto.jpg', foto);
    await pg.waitForSelector(`#fed-logos li[data-asociacion="${SOLA}"] img.fed-nuevo`);
    assert.deepStrictEqual(await cambios(pg), ['Se corrige el vídeo «Vídeo de mayo corregido».', 'Se quita el vídeo «Vídeo inventado de marzo».', `Se cambia el logo de «${SOLA}».`]);
    // un vídeo escrito y sin añadir no se pierde sin avisar
    await pg.fill('#fed-titulo', 'A medias'); await pg.click('#fed-guardar');
    await pg.waitForSelector('#fed-estado:has-text("sin añadir")');
    await pg.fill('#fed-titulo', '');
    assert.deepStrictEqual(await guardar(pg, api), [RUTA]);
    j = api.json('web', RUTA);
    assert.deepStrictEqual(j.videos, [{ titulo: 'Vídeo de mayo corregido', fecha: '2026-05-01', codigo: 'ZZZzzz99900' }]);
    assert.strictEqual(j.logos.length, 2);
    bien('panel: se corrige y se quita un vídeo y se cambia un logo, también con el teclado');

    // otra mesa publica entre medias: no se pisa lo suyo
    await anadir(pg, 'Mío', '2026-06-01', 'https://youtu.be/MIOmio12345');
    const suyo = { ...j, videos: [...j.videos, { titulo: 'De la otra mesa', fecha: '2026-07-01', codigo: 'OTRotr12345' }] };
    poner(suyo)(api);
    const antes = api.puts.length;
    await pg.click('#fed-guardar');
    await pg.waitForSelector('#fed-estado:has-text("No he guardado nada")');
    assert.strictEqual(api.puts.length, antes); assert.deepStrictEqual(api.json('web', RUTA), suyo);
    assert(!(await pg.locator('#reintento-fed').isVisible()));
    await pg.click('#fed-recargar');
    await pg.waitForSelector('#fed-videos li:has-text("De la otra mesa")');
    assert.strictEqual(await pg.locator('#fed-videos li:has-text("Mío")').count(), 0);
    bien('panel: si alguien ha publicado entre medias, no guarda nada y lo dice; «Volver a cargar» enseña lo suyo');

    // volver a subir la página no borra los vídeos ni los logos
    await elegir(pg, 'federacion-jaume-i', 'federacion-jaume-i.html', `<!DOCTYPE html><html><head><link rel="stylesheet" href="assets/federacion-jaume-i.css"></head><body>${HTML.replace('Clubes inventados de prueba', 'Clubes inventados, segunda versión').replace(`>${SOLA}<`, '>Asociación Rebautizada<')}</body></html>`);
    await pg.waitForSelector('#extra-subir:not([disabled])');
    assert(/vídeos y los logos/.test(await pg.textContent('#extra-estado')));
    await pg.click('#extra-subir');
    await pg.waitForSelector('#registro-extra:has-text("Página subida")');
    const k = api.json('web', RUTA);
    assert(k.html.includes('segunda versión'));
    assert.deepStrictEqual([k.videos, k.logos], [suyo.videos, suyo.logos]);
    bien('panel: volver a subir la página con «Subir archivo» conserva los vídeos y los logos');
    // el logo de una asociación que ya no está en la página: se dice y se puede quitar
    await pg.waitForSelector(`#fed-sueltos li:has-text("${SOLA}")`);
    await pg.click(`#fed-sueltos li:has-text("${SOLA}") button`);
    assert.deepStrictEqual(await cambios(pg), [`Se quita el logo guardado de «${SOLA}».`]);
    await guardar(pg, api);
    assert.deepStrictEqual(api.json('web', RUTA).logos.map((l) => l.asociacion), [CLUB]);
    assert.deepStrictEqual(api.enClaro, []);
    await pg.limpia(); await c.close();
    bien('panel: un logo que ya no casa con ninguna asociación se ve aparte y se puede quitar');

    // 60 logos: el archivo pasa de 1 MB y se sigue leyendo y guardando
    {
      const nombres = Array.from({ length: 60 }, (_, i) => `Asociación Inventada ${i + 1}`);
      const grande = 'data:image/jpeg;base64,' + Buffer.concat([foto.subarray(0, 59000), Buffer.alloc(999)]).toString('base64');
      const sesenta = { tipo: 'extra', pagina: 'federacion-jaume-i', html: `<div class="grid">${nombres.map((n) => `<article class="card"><div class="card-info"><h2 class="card-title">${n}</h2></div></article>`).join('')}</div>`, logos: nombres.map((n) => ({ asociacion: n, imagen: grande })) };
      const { c, pg, api } = await mesa(poner(sesenta));
      await pg.waitForSelector('#fed-logos li >> nth=59');
      await anadir(pg, 'Con sesenta logos', '2026-01-01', 'https://youtu.be/abcDEF123_-');
      assert.deepStrictEqual(await guardar(pg, api), [RUTA]);
      assert.deepStrictEqual(api.json('web', RUTA).logos, sesenta.logos);
      await pg.limpia(); await c.close();
      bien(`panel: con 60 logos el archivo pesa ${(api.repos.web.get(RUTA).texto.length / 1e6).toFixed(1)} MB y se lee y se guarda igual`);
    }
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
