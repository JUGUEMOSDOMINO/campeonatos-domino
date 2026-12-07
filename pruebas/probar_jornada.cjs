// assets/jornada.js: qué mesas de una jornada reciben envíos (solo las pendientes con dos parejas distintas). Datos inventados.
const assert = require('assert');
const { mesasPendientes } = require('../assets/jornada.js');
const t = (nombre, f) => { f(); console.log('  ok  ' + nombre); };
const m = (grupo, mesa, izq, dcha, estado = 'pendiente', extra = {}) => ({ grupo, mesa, izq, dcha, estado, ...extra });

t('solo las pendientes con dos parejas; ni jugadas ni descansos ni la misma pareja en los dos lados', () => {
  const r = mesasPendientes([m('A', 1, [1], [2]), m('A', 2, [3], [4], 'jugada'), m('A', 3, [5], [5]), m('A', 4, [6], []), m('A', 5, [7], [8], 'pendiente'), m('B', 1, [9], [10])]);
  assert.deepStrictEqual(r, [{ grupo: 'A', mesa: '1', izq: ['1'], dcha: ['2'] }, { grupo: 'A', mesa: '5', izq: ['7'], dcha: ['8'] }, { grupo: 'B', mesa: '1', izq: ['9'], dcha: ['10'] }]);
});
t('el número de mesa es el del grupo (mesa_grupo) y sin él, el de mesa, como en la pantalla del jugador', () => {
  assert.deepStrictEqual(mesasPendientes([m('B', 14, [1], [2], 'pendiente', { mesa_grupo: 2 })]), [{ grupo: 'B', mesa: '2', izq: ['1'], dcha: ['2'] }]);
});
t('una mesa repetida cuenta una sola vez; lo raro se salta sin romper', () => {
  assert.strictEqual(mesasPendientes([m('A', 1, [1], [2]), m('A', 1, [3], [4])]).length, 1);
  assert.deepStrictEqual(mesasPendientes([null, 5, m('a', 1, [1], [2]), m('A', 0, [1], [2]), m('A', 1000, [1], [2]), m('A', 'x', [1], [2]), m('A', 1, 1, 2)]), [{ grupo: 'A', mesa: '1', izq: ['1'], dcha: ['2'] }]);
  assert.deepStrictEqual(mesasPendientes(undefined), []);
});

console.log('probar_jornada: bien');
