// Código de persona (assets/persona.js): generador, control y lectura, con prueba exhaustiva, y el archivo público personas.json.
// Datos inventados. Uso: node pruebas/probar_persona.cjs
const assert = require('assert');
const P = require('../assets/persona.js');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const A = P.ALFABETO;

console.log('El alfabeto y el generador');
assert.strictEqual(A, '23456789ABCDEFGHJKMNPQRSTUVWXYZ'); assert.strictEqual(A.length, 31); assert(!/[01OIL]/.test(A));
bien('alfabeto de 31 caracteres, sin 0, O, 1, I ni L');
const vistos = new Set();
for (let i = 0; i < 20000; i++) { const c = P.nuevo(); assert.strictEqual(c.length, 9); assert([...c].every((x) => A.includes(x))); assert(P.esCodigo(c), c); vistos.add(c); }
assert.strictEqual(vistos.size, 20000, 'sin repetidos en 20 000 códigos');
bien('20 000 códigos generados: 9 caracteres del alfabeto, control correcto y ninguno repetido');
// el azar no se apoya en nada del nombre ni de la licencia: nuevo() no recibe datos de la persona. Sin sesgo: cada carácter de los 8 primeros sale con frecuencia parecida.
const cuenta = new Map(); for (const c of vistos) for (const x of c.slice(0, 8)) cuenta.set(x, (cuenta.get(x) || 0) + 1);
const medio = 20000 * 8 / 31; for (const x of A) assert(Math.abs(cuenta.get(x) - medio) < medio * 0.06, `${x}: ${cuenta.get(x)} frente a ${Math.round(medio)}`);
bien('los 8 caracteres al azar salen repartidos sin sesgo entre los 31 del alfabeto (±6 %)');
// no repite un código que ya existe (tampoco como alias): existe() decide
{ let n = 0; const primero = P.nuevo(); const c = P.nuevo((x) => { n++; return n < 4 || x === primero; }); assert(n >= 4 && c !== primero); }
bien('si el código ya existe (o es un alias), genera otro');

console.log('El control: prueba exhaustiva');
const valor = (c) => A.indexOf(c);
const suma = (s) => [...s].reduce((t, c, i) => t + (i + 1) * valor(c), 0);
// 1) Cualquier cambio de un carácter, en cada una de las 9 posiciones, para cada par de caracteres distintos: la suma ya no es múltiplo de 31.
//    La suma es lineal, así que lo que importa es la diferencia: probar todos los (posición, carácter, carácter) cubre los 31^8 códigos posibles.
let cambios = 0;
for (let i = 0; i < 9; i++) for (const a of A) for (const b of A) {
  if (a === b) continue;
  assert.notStrictEqual(((i + 1) * (valor(b) - valor(a))) % 31, 0, `cambio en ${i}: ${a}→${b}`); cambios++;
}
assert.strictEqual(cambios, 9 * 31 * 30);
bien(`cualquier cambio de un carácter se detecta: las ${cambios} combinaciones (posición, carácter, carácter) cambian la suma`);
// 2) Cualquier intercambio de dos seguidos (incluido el carácter 8 con el de control): para cada par de posiciones seguidas y cada par de caracteres distintos.
let trocas = 0;
for (let i = 0; i < 8; i++) for (const a of A) for (const b of A) {
  if (a === b) continue;
  const antes = (i + 1) * valor(a) + (i + 2) * valor(b), despues = (i + 1) * valor(b) + (i + 2) * valor(a);
  assert.notStrictEqual((despues - antes) % 31, 0, `intercambio en ${i}: ${a}${b}`); trocas++;
}
bien(`cualquier intercambio de dos seguidos se detecta: las ${trocas} combinaciones, incluidas las de las posiciones 8 y 9 (carácter 8 con el de control)`);
// 3) La misma comprobación, ahora con la función real sobre muchos códigos reales: cada cambio y cada intercambio posible de cada código se rechaza.
let probados = 0;
for (let k = 0; k < 400; k++) {
  const c = P.nuevo();
  for (let i = 0; i < 9; i++) for (const x of A) if (x !== c[i]) { assert(!P.esCodigo(c.slice(0, i) + x + c.slice(i + 1)), `cambio ${c} pos ${i} → ${x}`); probados++; }
  for (let i = 0; i < 8; i++) if (c[i] !== c[i + 1]) { assert(!P.esCodigo(c.slice(0, i) + c[i + 1] + c[i] + c.slice(i + 2)), `intercambio ${c} pos ${i}`); probados++; }
}
bien(`con la función real, 400 códigos y todos sus cambios e intercambios (${probados} variantes): ninguna pasa por válida`);
// 4) Todos los finales posibles: para las 31 × 31 = 961 combinaciones de los caracteres 7 y 8 hay exactamente un control, y es el que da control().
for (const a of A) for (const b of A) { const ocho = 'ABCDEFG'.slice(0, 6) + a + b, valida = [...A].filter((x) => P.esCodigo(ocho + x)); assert.deepStrictEqual(valida, [P.control(ocho)]); }
bien('para cada final posible hay exactamente un carácter de control válido');

console.log('Leer y mostrar');
const c = P.nuevo();
assert.strictEqual(P.mostrar(c), `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`); assert(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]$/.test(P.mostrar(c)));
for (const t of [c, c.toLowerCase(), P.mostrar(c), P.mostrar(c).toLowerCase(), ` ${c.slice(0, 3)} ${c.slice(3, 6)}  ${c.slice(6)} `, c.slice(0, 4) + '-' + c.slice(4) + '\n']) assert.strictEqual(P.normalizar(t), c, JSON.stringify(t));
for (const t of ['', null, undefined, 5, c.slice(1), c + 'A', c.replace(/^./, '0'), c.replace(/^./, 'O'), 'ABCDEFGHJ', P.mostrar(c).replace(/-/g, '_')]) assert.strictEqual(P.normalizar(t), null, String(t));
assert.strictEqual(P.mostrar('no es'), '');
bien('se muestra «XXXX-XXXX-X»; al leerlo valen minúsculas, espacios y guiones; lo que no es un código (corto, largo, con 0, O, 1, I, L o con el control mal) da null');

console.log('datos/personas.json');
const [A1, B1, C1, D1] = [P.nuevo(), P.nuevo(), P.nuevo(), P.nuevo()];
let d = P.vacio();
d = P.conTorneo(d, 'torneo-uno-2026', { 1: [A1, B1], 2: [C1, null] });
d = P.conTorneo(d, 'torneo-dos-2026', { 7: [D1] });
assert.deepStrictEqual(d.torneos['torneo-uno-2026'], { 1: [A1, B1], 2: [C1, null] });
const d2 = P.conTorneo(d, 'torneo-uno-2026', { 1: [B1, A1] });                      // el mismo torneo con otros números: se sustituye entero, no se mezcla
assert.deepStrictEqual(d2.torneos['torneo-uno-2026'], { 1: [B1, A1] }); assert.deepStrictEqual(d2.torneos['torneo-dos-2026'], { 7: [D1] });
assert.deepStrictEqual(d.torneos['torneo-uno-2026'], { 1: [A1, B1], 2: [C1, null] }, 'no toca lo que recibe');
assert.strictEqual(P.conTorneo(d2, 'torneo-uno-2026', {}).torneos['torneo-uno-2026'], undefined);
assert.strictEqual(P.conTorneo(d2, 'torneo-uno-2026', { 1: [null, null] }).torneos['torneo-uno-2026'], undefined);
bien('una entrada de campeonato se sustituye entera, no se mezcla con la anterior; sin ningún código se quita; no toca lo que recibe ni las otras entradas');
let a = P.conAlias(d, { [A1]: B1 }); a = P.conAlias(a, { [B1]: C1 });
assert.deepStrictEqual(a.alias, { [A1]: C1, [B1]: C1 }, 'cadena A→B→C: los dos apuntan a C');
assert.strictEqual(P.resolver(a, A1), C1); assert.strictEqual(P.resolver(a, P.mostrar(A1).toLowerCase()), C1); assert.strictEqual(P.resolver(a, D1), D1); assert.strictEqual(P.resolver(a, 'no'), null);
assert.deepStrictEqual(P.conAlias(P.conAlias(d, { [A1]: B1 }), { [B1]: A1 }).alias, { [B1]: A1 }, 'un bucle se rompe: no queda ninguno que dé vueltas');
assert.deepStrictEqual(P.conAlias(d, { [A1]: A1 }).alias, {});
bien('los alias se aplanan (A→B→C queda A→C y B→C), un bucle o un alias a sí mismo no se guardan, y resolver acepta el código escrito de cualquier manera');
const viejo = P.conAlias(P.conAlias(d, { [A1]: B1 }), { [D1]: C1 });
assert.deepStrictEqual(P.conAlias(viejo, { [D1]: C1 }, true).alias, { [D1]: C1 }, 'con «reemplazar», el mapa del archivo de nombres sustituye al que había: un alias que se quitó (al separar) ya no resuelve');
assert.deepStrictEqual(P.conAlias(viejo, {}, true).alias, {}, 'y sin ninguno, queda vacío');
assert.deepStrictEqual(P.conAlias(viejo, { [A1]: C1 }, true).alias, { [A1]: C1 }, 'uno distinto sustituye al anterior');
assert.deepStrictEqual(P.conAlias(viejo, { [D1]: C1 }).alias, { [A1]: B1, [D1]: C1 }, 'sin «reemplazar» se suma, como siempre');
assert.deepStrictEqual(P.conAlias(P.conAlias(d, { [A1]: B1 }, true), { [B1]: A1 }, true).alias, { [B1]: A1 }, 'reemplazar no deja un bucle');
bien('conAlias con «reemplazar» reescribe el mapa entero');
const t = P.aTexto(a), l = P.leer(t);
assert(!l.error); assert.strictEqual(P.aTexto(l.datos), t);
assert(!/nombre|licencia|"t"/.test(t));
for (const x of ['', 'no', '[]', '{"v":2,"torneos":{},"alias":{}}', JSON.stringify({ v: 1, torneos: { 'Mal Id': { 1: [A1] } }, alias: {} }), JSON.stringify({ v: 1, torneos: { 'bien-id': { x: [A1] } }, alias: {} }),
  JSON.stringify({ v: 1, torneos: { 'bien-id': { 1: ['AAAAAAAAA'] } }, alias: {} }), JSON.stringify({ v: 1, torneos: { 'bien-id': { 1: [A1, A1, A1] } }, alias: {} }), JSON.stringify({ v: 1, torneos: {}, alias: { [A1]: 'xx' } })]) assert(P.leer(x).error, x);
bien('se escribe y se lee igual, ordenado, sin nombres ni licencias; lo que no tiene la forma esperada se rechaza');
console.log(`\n${ok} bien.`);
