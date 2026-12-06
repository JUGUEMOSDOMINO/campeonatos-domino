// Toda página .html de la raíz lleva los tres <link rel="icon"> y esos archivos responden; las cabeceras con logo no se cortan (320 y 390 px, claro y oscuro).
// Uso: node pruebas/probar_iconos.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8765';
const raiz = path.join(__dirname, '..');
const paginas = fs.readdirSync(raiz).filter((f) => f.endsWith('.html')).sort();
const CON_LOGO = ['index.html', 'torneo.html', 'ranking.html', 'ejemplos-libro.html', 'publicar.html'];
const hrefDe = (h, re) => { const m = h.match(re); return m && m[1].split('?')[0]; };
(async () => {
  assert(paginas.length >= 8, 'no se encuentran las páginas');
  const b = await chromium.launch();
  for (const f of paginas) {
    const h = fs.readFileSync(path.join(raiz, f), 'utf8');
    const iconos = [
      hrefDe(h, /<link rel="icon" type="image\/svg\+xml" href="(\.\/img\/favicon\.svg\?v=\w+)">/),
      hrefDe(h, /<link rel="icon" type="image\/png" sizes="32x32" href="(\.\/img\/favicon-32\.png\?v=\w+)">/),
      hrefDe(h, /<link rel="icon" type="image\/png" sizes="192x192" href="(\.\/img\/favicon-192\.png\?v=\w+)">/)];
    assert(iconos.every(Boolean), `${f}: faltan los tres <link rel="icon"> (svg, 32 y 192)`);
    assert(!/<link rel="icon" href="data:/.test(h), `${f}: queda un icono incrustado antiguo`);
    assert(!/ficha-icono/.test(h), `${f}: queda la ficha vieja`);
    for (const i of iconos) { const r = await fetch(new URL(i, base + '/' + f)); assert(r.ok && Number(r.headers.get('content-length')) > 100, `${f}: ${i} no responde`); }
    console.log('  ok  iconos en ' + f);
  }
  for (const f of CON_LOGO) {
    const h = fs.readFileSync(path.join(raiz, f), 'utf8');
    assert(/<picture><source media="\(prefers-color-scheme: dark\)" srcset="\.\/img\/logo-barra-oscuro\.svg\?v=\w+"><img class="logo-barra" src="\.\/img\/logo-barra\.svg\?v=\w+" alt="" width="38" height="34"><\/picture>/.test(h), `${f}: falta el logo del título`);
  }
  for (const esquema of ['light', 'dark']) for (const w of [320, 390]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 700 }, colorScheme: esquema });
    for (const f of CON_LOGO) {
      const pg = await ctx.newPage();
      await pg.goto(`${base}/${f}`); await pg.waitForSelector('.logo-barra');
      const r = await pg.evaluate(() => {
        const im = document.querySelector('.logo-barra'), q = im.getBoundingClientRect(), m = im.closest('.marca').getBoundingClientRect(), t = (im.currentSrc.match(/logo-barra[\w-]*\.svg/) || [''])[0];
        return { ok: im.complete && im.naturalWidth > 0, alto: Math.round(q.height), izq: q.left, der: q.right, marcaDer: m.right, ancho: document.documentElement.scrollWidth, v: innerWidth, t };
      });
      const quien = `${f} ${w}px ${esquema}`;
      assert(r.ok, quien + ': el logo no carga');
      assert.strictEqual(r.t, esquema === 'dark' ? 'logo-barra-oscuro.svg' : 'logo-barra.svg', quien + ': versión equivocada');
      assert(r.alto === 34 && r.izq >= 0 && r.der <= r.v, quien + ': logo cortado o fuera de la pantalla ' + JSON.stringify(r));
      assert(r.ancho <= r.v, quien + ': la página se desplaza en horizontal ' + JSON.stringify(r));
      await pg.close();
    }
    await ctx.close();
    console.log(`  ok  logo ${w}px ${esquema}`);
  }
  await b.close(); console.log('probar_iconos: todo bien');
})().catch((e) => { console.error('FALLA:', e.message); process.exit(1); });
