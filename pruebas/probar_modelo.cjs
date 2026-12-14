// Prueba del MODELO COMÚN DE TORNEO (assets/modelo.js) con los mismos archivos inventados de las pruebas de oro (pruebas/oro_archivos.cjs):
// lo que los lectores dejan en el modelo vuelve IGUAL al «rs» de siempre, y publicar desde el modelo da lo mismo que publicar desde el lector.
// Uso: node pruebas/probar_modelo.cjs
const assert = require('assert');
const R = require('../assets/resumen.js');
const M = require('../assets/modelo.js');
const { CASOS } = require('./oro_archivos.cjs');

let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };
const rsDe = (c) => (c.rs ? [c.rs()] : c.detalle().partidas.map((p) => p.rs));
const publica = (rs) => JSON.stringify([R.validar(rs, {}), R.construir(rs, 'x'), R.bloque(rs).tsv]);

console.log('Del lector al modelo y vuelta');
for (const c of CASOS) {
  ok(c.titulo + ': el rs vuelve idéntico y publica lo mismo', () => {
    for (const rs of rsDe(c)) {
      const t = c.rs ? M.desdeRs(rs) : null;
      if (t) { const v = M.aRs(t); assert.deepStrictEqual(v, rs); assert.strictEqual(publica(v), publica(rs)); assert.notStrictEqual(v, rs); }
    }
    if (c.detalle) {
      const d = c.detalle(), t = M.desdeDetalle(d);
      assert.strictEqual(t.partidas.length, d.partidas.length);
      for (const p of d.partidas) { const v = M.aRs(t, p.k); assert.deepStrictEqual(v, p.rs, 'partida ' + p.k); assert.strictEqual(publica(v), publica(p.rs)); }
      assert.deepStrictEqual(M.aRs(t), d.partidas[d.partidas.length - 1].rs, 'sin decir la partida, la última');
    }
  });
}

console.log('El modelo');
ok('lo que no cambia de una partida a otra está una sola vez: 12 parejas y 3 partidas', () => {
  const t = M.desdeDetalle(CASOS.find((c) => c.nombre === 'detalle-completo').detalle());
  assert.strictEqual(t.parejas.length, 12); assert.deepStrictEqual(t.partidas.map((p) => p.k), [1, 2, 3]);
  assert.ok(t.partidas.every((p) => p.clasificacion.length === 12 && p.encuentros.length === 6));
  assert.ok(t.parejas.every((p) => typeof p.num === 'number' && !('puesto' in p) && !('pg' in p)), 'ni puesto ni ganadas en la pareja');
});
ok('el modelo no comparte objetos con el lector: cambiar uno no cambia el otro', () => {
  const rs = CASOS.find((c) => c.nombre === 'access').rs(), t = M.desdeRs(rs), antes = JSON.stringify(rs);
  M.aRs(t).grupos.A[0].pareja = 'otra'; t.parejas[0].nombres.push('x'); t.datos.nombre = 'otro';
  assert.strictEqual(JSON.stringify(rs), antes);
  assert.notStrictEqual(M.aRs(t).datos.nombre, rs.datos.nombre);
});
ok('un campo que el modelo no conoce no se pierde', () => {
  const rs = CASOS.find((c) => c.nombre === 'access').rs(); rs.cosaNueva = { a: [1, 2] }; rs.grupos.A[0].otraCosa = 7;
  assert.deepStrictEqual(M.aRs(M.desdeRs(rs)), rs);
});
ok('pedir una partida que no hay da un error claro', () => {
  assert.throws(() => M.aRs(M.desdeRs(CASOS[0].rs()), 99), /no tiene esa partida/);
});
ok('ordenar: ganadas, diferencia, tantos a favor, aleatorio y número (la regla de Access de hoy)', () => {
  const x = (g, dif, pf, ale, num) => ({ g, dif, pf, ale, num });
  const l = [x(2, 0, 0, 9, 4), x(3, 0, 0, 9, 5), x(2, 50, 0, 9, 6), x(2, 50, 10, 9, 7), x(2, 50, 10, 1, 8), x(2, 50, 10, 1, 3)];
  assert.deepStrictEqual(l.slice().sort(M.ordenar).map((p) => p.num), [5, 3, 8, 7, 6, 4]);
});

ok('ordenar con empate total: primero el sorteo del archivo, después el orden de la ronda anterior (estable) y, en la primera ronda, el número de pareja', () => {
  const x = (num, ale, prev) => ({ g: 1, dif: 0, pf: 100, ale, prev, num });
  assert.deepStrictEqual([x(4, 0, 1), x(2, 0, 3), x(3, 0, 2)].sort(M.ordenar).map((p) => p.num), [4, 3, 2], 'sin sorteo manda la clasificación anterior, no el número');
  assert.deepStrictEqual([x(4, 5, 1), x(2, 9, 3), x(3, 7, 2)].sort(M.ordenar).map((p) => p.num), [4, 3, 2], 'con sorteo, el sorteo (más bajo primero) va antes');
  assert.deepStrictEqual([x(4, 9, 1), x(2, 1, 3), x(3, 5, 2)].sort(M.ordenar).map((p) => p.num), [2, 3, 4]);
  assert.deepStrictEqual([x(4, 0), x(2, 0), x(3, 0)].sort(M.ordenar).map((p) => p.num), [2, 3, 4], 'primera ronda: el número');
});

console.log(`\n${hechos} bien, ${fallos} mal`);
process.exit(fallos ? 1 : 0);
