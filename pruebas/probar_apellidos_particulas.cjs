// Prueba del reparto de apellidos con partículas (assets/formato.js: primerApellido y segundoApellido). Datos INVENTADOS.
// Uso: node pruebas/probar_apellidos_particulas.cjs
const assert = require('assert');
const F = require('../assets/formato.js');

const casos = [
  ['de la Fuente García', 'de la Fuente', 'García'],
  ['García de la Fuente', 'García', 'de la Fuente'],
  ['de los Santos Gil', 'de los Santos', 'Gil'],
  ['de las Heras Mas', 'de las Heras', 'Mas'],
  ['del Prado Soler', 'del Prado', 'Soler'],
  ['Pérez-Castellano Ruiz', 'Pérez-Castellano', 'Ruiz'],
  ['Ruiz Soler', 'Ruiz', 'Soler'],
  ['Roca Mas Pons', 'Roca', 'Mas Pons'],
  ['DE LA FUENTE García', 'DE LA FUENTE', 'García'],
  ['Pérez y Gil', 'Pérez', 'y Gil'],
  ['Martí i Pol', 'Martí', 'i Pol'],
  ['San Martín Gil', 'San Martín', 'Gil'],
  ['Santa Cruz Gil', 'Santa Cruz', 'Gil'],
  ['da Silva Gil', 'da Silva', 'Gil'],
  ['das Neves Gil', 'das Neves', 'Gil'],
  ['do Rosário Gil', 'do Rosário', 'Gil'],
  ['dos Santos Gil', 'dos Santos', 'Gil'],
  ['van der Berg Gil', 'van der Berg', 'Gil'],
  ['von Braun Gil', 'von Braun', 'Gil'],
  ['ben Ali Gil', 'ben Ali', 'Gil'],
  ['bin Laden Gil', 'bin Laden', 'Gil'],
  ['Mac Donald Gil', 'Mac Donald', 'Gil'],
  ['Mc Gregor Gil', 'Mc Gregor', 'Gil'],
  ['Dé La Fuente García', 'Dé La Fuente', 'García'],
  ['Vidal', 'Vidal', ''],
  ['de la Fuente', 'de la Fuente', ''],
  ['del Prado', 'del Prado', ''],
  ['', '', ''],
];
let mal = 0;
for (const [ap, p, s] of casos) {
  try {
    assert.strictEqual(F.primerApellido(ap), p);
    assert.strictEqual(F.segundoApellido(ap), s);
    console.log('  ok  ' + JSON.stringify(ap));
  } catch (e) { mal++; console.log('  FALLA ' + JSON.stringify(ap) + ': ' + e.message.split('\n').slice(0, 4).join(' | ')); }
}
console.log(`\n${casos.length - mal} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
