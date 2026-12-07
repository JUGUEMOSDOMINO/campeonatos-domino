// assets/jornada.js: qué mesas de una jornada reciben envíos (solo las pendientes con dos parejas distintas). Datos inventados.
const assert = require('assert');
const { mesasPendientes, mesasDeJornada, listaParaWorker } = require('../assets/jornada.js');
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

t('mesasDeJornada: todas las mesas con dos parejas (pendientes o ya jugadas), con su número de mesa del Excel y si siguen pendientes; sin descansos', () => {
  const r = mesasDeJornada([m('A', 7, [1], [2], 'pendiente', { mesa_grupo: 7 }), m('B', 14, [3], [4], 'jugada', { mesa_grupo: 2 }), m('A', 9, [5], [], 'descanso'), m('A', 10, [6], [7], 'retirada', { mesa_grupo: 10 })]);
  assert.deepStrictEqual(r, [{ grupo: 'A', mesa: '7', numero: 7, izq: ['1'], dcha: ['2'], pendiente: true }, { grupo: 'B', mesa: '2', numero: 14, izq: ['3'], dcha: ['4'], pendiente: false }, { grupo: 'A', mesa: '10', numero: 10, izq: ['6'], dcha: ['7'], pendiente: false }]);
});
t('listaParaWorker: el cuerpo de PUT /j/{j}/mesas con los sellos de cada pareja; una mesa sin nadie identificado en un lado no se manda y se dice', () => {
  const sellos = { 1: ['s1a', 's1b'], 2: ['s2'], 3: [], 4: ['s4'], 5: ['s5'] };
  const r = listaParaWorker([{ grupo: 'A', mesa: '1', numero: 1, izq: ['1'], dcha: ['2'], pendiente: true }, { grupo: 'A', mesa: '2', numero: 2, izq: ['3'], dcha: ['4'], pendiente: true },
    { grupo: 'B', mesa: '1', numero: 9, izq: ['5'], dcha: ['4'], pendiente: false }], sellos);
  assert.deepStrictEqual(r.grupos, { A: { 1: { i: ['s1a', 's1b'], d: ['s2'] } } });
  assert.deepStrictEqual(r.sinJugadores, [{ grupo: 'A', mesa: '2', lados: ['izq'] }]);
  assert.strictEqual(r.n, 1);
});
console.log('probar_jornada: bien');
