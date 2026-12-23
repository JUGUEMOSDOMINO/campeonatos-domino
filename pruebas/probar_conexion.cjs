// F3.2 · el paso 1 de publicar.html (Conexión): los DOS tokens (GitHub y el del intermediario de resultados) en el mismo apartado, cada uno con su «Quitar», y el aviso en rojo justo debajo.
// El token del intermediario solo se guarda: publicar.html no habla con el Worker (su CSP no cambia). Todo inventado.
// Uso: node pruebas/probar_conexion.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const raiz = path.join(__dirname, '..');
const FALSO = 'TokenDelIntermediarioDePruebaQueNoEsReal0123456789=';
const AVISO = 'Quita los tokens al terminar la jornada, sobre todo si el ordenador no es tuyo.';
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

(async () => {
  // estático: el aviso está en el HTML, es una clase (sin style en línea) y la CSP de publicar.html sigue siendo solo GitHub
  const h = fs.readFileSync(path.join(raiz, 'publicar.html'), 'utf8');
  assert(h.includes(`<p class="aviso-rojo" id="aviso-tokens">${AVISO}</p>`), 'el aviso rojo no está tal cual en publicar.html');
  assert(/<h2 class="cat-nombre" id="t-token">1\. Conexión<\/h2>/.test(h) && !/id="paso-conexion|2\. Conexión|Conexión con el intermediario<\/h2>/.test(h), 'los dos tokens van en el mismo apartado, sin apartado nuevo');
  assert(/connect-src 'self' https:\/\/api\.github\.com;/.test(h) && !/workers\.dev/.test(h), 'la CSP de publicar.html no cambia');
  assert(/\.aviso-rojo\s*\{[^}]*color:\s*var\(--marca\)/.test(fs.readFileSync(path.join(raiz, 'assets/panel.css'), 'utf8')), 'la clase está en un .css');
  bien('el aviso en rojo es una clase CSS, está en el mismo apartado y la CSP de publicar.html no cambia');

  const b = await chromium.launch();
  const externas = [];
  async function pagina({ gh = true, env = false } = {}) {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 900 } });
    const api = await instalar(ctx); await recordarWeb(ctx);
    await ctx.addInitScript(([g, e, t, f]) => { if (!sessionStorage.getItem('ya')) { sessionStorage.setItem('ya', '1'); if (g) localStorage.setItem('tumesa.token', t); if (e) localStorage.setItem('tumesa.tokenenv', f); } }, [gh, env, TOKEN, FALSO]);
    ctx.on('request', (r) => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== 'https://api.github.com') externas.push(r.url()); });
    const pg = await ctx.newPage(); const errores = []; pg.on('pageerror', (e) => errores.push(e.message)); pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push(m.text()));
    await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#token-estado p'); await pg.waitForSelector('#token-env-estado p');
    return { ctx, pg, api, errores };
  }
  const ls = (pg, k) => pg.evaluate((x) => localStorage.getItem(x), k);

  {
    const { ctx, pg, api, errores } = await pagina({ gh: false, env: false });
    assert.deepStrictEqual(await pg.$$eval('section.paso h2', (l) => l.map((x) => x.textContent).slice(0, 2)), ['1. Conexión', '2. Contraseña de la web']);
    assert.strictEqual(await pg.locator('#paso-token #token-estado').count() + await pg.locator('#paso-token #token-env-estado').count(), 2, 'los dos en el mismo apartado');
    // el aviso rojo está justo debajo de ambos, también cuando todavía no hay ninguno
    const orden = await pg.$$eval('#paso-token > *, #plegar-token > *', (l) => l.map((x) => x.id || x.tagName));
    assert.deepStrictEqual(orden, ['plegar-token', 'SUMMARY', 'token-estado', 'token-env-estado', 'aviso-tokens']);
    assert.strictEqual((await pg.textContent('#aviso-tokens')).trim(), AVISO);
    const rojo = await pg.$eval('#aviso-tokens', (e) => { const c = getComputedStyle(e); const m = c.color.match(/\d+/g).map(Number); return { r: m[0], g: m[1], b: m[2], negrita: +c.fontWeight >= 600, estilo: e.hasAttribute('style') }; });
    assert(rojo.r > 150 && rojo.g < 120 && rojo.b < 120 && !rojo.estilo, JSON.stringify(rojo));
    bien('sin tokens: los dos campos están en el apartado 1 y el aviso rojo (color rojo, sin style) va debajo de ambos');
    // el del intermediario: validación, guardado y que no se llama a nada
    const texto = await pg.textContent('#token-env-estado');
    assert(/intermediario/i.test(texto) && /envios\.html|paso 9/.test(texto) && /ningún chat ni correo/.test(texto), texto);
    await pg.fill('#token-env', 'con espacios y cosas raras'); await pg.click('#token-env-guardar');
    assert(/no tiene la forma/.test(await pg.textContent('#token-env-estado')), 'avisa de un token que no vale');
    assert.strictEqual(await ls(pg, 'tumesa.tokenenv'), null);
    const antes = api.reqs.length;
    await pg.fill('#token-env', FALSO); await pg.click('#token-env-guardar');
    await pg.waitForSelector('#token-env-quitar');
    assert.strictEqual(await ls(pg, 'tumesa.tokenenv'), FALSO);
    assert.strictEqual(api.reqs.length, antes, 'guardarlo no llama a nada (ni a GitHub ni al Worker)');
    assert(!(await pg.content()).includes(FALSO), 'el token no queda escrito en la página');
    assert(!pg.url().includes(FALSO) && !(await pg.title()).includes(FALSO));
    assert.strictEqual(await ls(pg, 'tumesa.token'), null, 'el de GitHub sigue sin estar');
    assert.deepStrictEqual(await pg.$$eval('#paso-token > *, #plegar-token > *', (l) => l.map((x) => x.id || x.tagName)), ['plegar-token', 'SUMMARY', 'token-estado', 'token-env-estado', 'aviso-tokens']);
    bien('el token del intermediario se valida, se guarda solo en este navegador, no llama a nada y no se enseña en la página');
    await pg.reload(); await pg.waitForSelector('#token-env-quitar');
    assert.strictEqual(await ls(pg, 'tumesa.tokenenv'), FALSO);
    assert(!(await pg.content()).includes(FALSO));
    await pg.click('#token-env-quitar'); await pg.waitForSelector('#token-env');
    assert.strictEqual(await ls(pg, 'tumesa.tokenenv'), null);
    bien('«Quitar el token del intermediario» lo borra y vuelve el campo');
    assert.deepStrictEqual(errores, []);
    await ctx.close();
  }
  {
    const { ctx, pg, errores } = await pagina({ gh: true, env: true });
    assert.strictEqual(await pg.locator('#token-quitar').count() + await pg.locator('#token-env-quitar').count(), 2, 'cada uno con su botón «Quitar»');
    assert.deepStrictEqual(await pg.$$eval('#paso-token > *, #plegar-token > *', (l) => l.map((x) => x.id || x.tagName)), ['plegar-token', 'SUMMARY', 'token-estado', 'token-env-estado', 'aviso-tokens']);
    assert(await pg.isVisible('#aviso-tokens'));
    assert.deepStrictEqual(await pg.$$eval('#token-quitar, #token-env-quitar', (l) => l.map((x) => x.textContent)), ['Quitar el token de GitHub', 'Quitar el token del intermediario']);
    await pg.click('#token-quitar'); await pg.waitForSelector('#token');
    assert.strictEqual(await ls(pg, 'tumesa.token'), null); assert.strictEqual(await ls(pg, 'tumesa.tokenenv'), FALSO, 'quitar el de GitHub no toca el otro');
    assert(await pg.isVisible('#token-env-quitar') && await pg.isVisible('#aviso-tokens'));
    bien('con los dos puestos, cada «Quitar» borra solo el suyo y el aviso rojo sigue ahí');
    assert.deepStrictEqual(errores, []);
    await ctx.close();
  }
  {
    // el token de GitHub sigue funcionando como siempre y no se mezcla con el otro: nada sale hacia el Worker
    const { ctx, pg, api, errores } = await pagina({ gh: false, env: true });
    await pg.fill('#token', TOKEN); await pg.click('text=Guardar y comprobar');
    await pg.waitForSelector('#token-quitar');
    assert(api.reqs.length > 0 && api.reqs.every((r) => r.auth === 'Bearer ' + TOKEN), 'solo el token de GitHub sale hacia GitHub');
    assert.strictEqual(await ls(pg, 'tumesa.token'), TOKEN); assert.strictEqual(await ls(pg, 'tumesa.tokenenv'), FALSO);
    assert.deepStrictEqual(errores, []); assert.deepStrictEqual(externas, []);
    bien('guardar el de GitHub no toca el del intermediario y ninguna petición sale hacia otro sitio');
    await ctx.close();
  }
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
