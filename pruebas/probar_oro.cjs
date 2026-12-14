// PRUEBAS DE ORO: lo que publica HOY cada formato de archivo, guardado tal cual en pruebas/oro/*.json. Si un cambio de código altera una sola
// cifra, un nombre, un aviso o una línea del bloque del ranking de cualquiera de estos formatos, esta prueba falla. No se editan al hacer cambios
// por dentro: solo se regeneran (node pruebas/probar_oro.cjs --escribir) cuando Jeel decide que lo publicado tiene que cambiar.
// Todo INVENTADO y construido en memoria (nunca se guarda un Excel ni un PDF). Licencias ficticias (46/9001… o 9001…), escritas tal cual.
// Cada formato pasa por su lector, por la validación y por el JSON de la web (assets/resumen.js) con la fecha de publicación fija.
// Formatos: hoja de resumen, PDF de clasificación, Access (clasificación de una partida), Access con otras columnas (columnas.js),
// Access con todas las rondas (completo e incompleto). La hoja WEB no entra: va por contrato.js, que estos cambios no tocan.
// Uso: node pruebas/probar_oro.cjs [--escribir]
const assert = require('assert');
const fs = require('fs'), path = require('path');
const R = require('../assets/resumen.js');
const D = require('../assets/detalleaccess.js');

const ORO = path.join(__dirname, 'oro'), ESCRIBIR = process.argv.includes('--escribir');
const PUBLICADO = '2027-01-01T00:00:00Z';
let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };

const ordenado = (x) => (Array.isArray(x) ? x.map(ordenado) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordenado(x[k])])) : x);
const texto = (x) => JSON.stringify(ordenado(x), null, 1) + '\n';
const vistas = (v) => v.map((x) => [x.cod, x.gravedad, x.msg]);
// Lo que sale de un rs: sus avisos, el JSON de la web y el bloque del ranking
// Las licencias de estos formatos salen del lector como enteros de 1 a 9999 (46/9001 → 9001). En un archivo público solo valen las ficticias de la forma «46/ 9001» o 90001 a 99999
// (probar_sin_personas_reales.cjs), así que aquí se guardan con esa forma: 9001 → «46/ 9001». Es la misma cifra, sin perder nada.
const ficticias = (x) => (Array.isArray(x) ? x.map(ficticias) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, /^j[12]_licencia$/.test(k) && Number.isInteger(v) && v <= 9999 ? `46/ ${v}` : ficticias(v)])) : x);
const publica = (rs, extra) => ({ vals: vistas([...(extra || []), ...R.validar(rs, {})]), json: ficticias(R.construir(rs, PUBLICADO)), bloque: R.bloque(rs).tsv });
const contra = (nombre, obtenido) => {
  const f = path.join(ORO, nombre + '.json'), t = texto(obtenido);
  if (ESCRIBIR) { fs.mkdirSync(ORO, { recursive: true }); fs.writeFileSync(f, t); return; }
  assert.ok(fs.existsSync(f), `falta pruebas/oro/${nombre}.json (se crea con --escribir)`);
  const antes = fs.readFileSync(f, 'utf8');
  if (antes !== t) { const a = antes.split('\n'), b = t.split('\n'); let i = 0; while (a[i] === b[i]) i++; assert.fail(`${nombre}: distinto desde la línea ${i + 1}\n  guardado: ${a[i]}\n  ahora:    ${b[i]}`); }
};

const { CASOS } = require('./oro_archivos.cjs');

console.log('Lo que publica hoy cada formato');
for (const c of CASOS) {
  ok(c.titulo, () => {
    if (c.rs) return contra(c.nombre, publica(c.rs()));
    const d = c.detalle();
    contra(c.nombre, { vals: vistas(d.vals), partidas: d.partidas.map((p) => ({ k: p.k, ...publica(p.rs, p.vals) })), textos: D.textos(d) });
  });
}

console.log(`\n${hechos} bien, ${fallos} mal${ESCRIBIR ? ' (guardados en pruebas/oro/)' : ''}`);
process.exit(fallos ? 1 : 0);
