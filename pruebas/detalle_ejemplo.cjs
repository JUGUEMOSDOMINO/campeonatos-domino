// El archivo INVENTADO de «una fila por pareja y partida» (12 parejas, 3 partidas), construido en memoria. Lo usan probar_detalle_access.cjs y probar_publicar.cjs.
// Nunca se guarda un Excel en el repositorio. Los resultados esperados están escritos a mano en las pruebas.
const assert = require('assert');
const XLSX = require('../assets/xlsx.mini.min.js');

const ALE = { 1: 5, 2: 3, 3: 9, 4: 1, 5: 12, 6: 7, 7: 2, 8: 11, 9: 4, 10: 8, 11: 6, 12: 10 };
// [ganadora, perdedora, tantos de la ganadora, tantos de la perdedora], en el orden de las mesas de cada partida
const RES = [
  [[2, 1, 300, 100], [3, 4, 300, 100], [5, 6, 300, 250], [7, 8, 300, 250], [9, 10, 300, 100], [11, 12, 300, 250]],
  [[2, 9, 300, 200], [7, 3, 240, 200], [11, 5, 300, 250], [6, 12, 300, 150], [4, 8, 300, 100], [10, 1, 300, 200]],
  [[11, 2, 300, 200], [7, 3, 300, 200], [9, 6, 300, 200], [5, 4, 300, 200], [12, 10, 300, 200], [1, 8, 300, 200]],
];
const SERIE = 46307;   // 12/10/2026
const CAB = ['DET_TORNEO', 'DET_PARTIDA', 'DET_PAREJA', 'DET_MESA', 'DET_PUNTOSF', 'DET_PUNTOSC', 'DET_DIFERENCIA', 'DET_GANADAS', 'DET_PERDIDAS', 'DET_ALEATORIO', 'DET_GRUPO', 'DET_POSICION'];
const CAB_NOM = ['TOR_NOMBRE', 'JUGADORES.JUG_LICENCIA', 'PT_JUGADOR1', 'JUGADORES_1.JUG_LICENCIA', 'PT_JUGADOR2'];
// Nombres inventados: nombre y apellido con la misma inicial (la regla de ficticios). Licencias de la 46/ 9001 en adelante.
const INI = 'ABCDEFGHIJKLMNOPQRSTUVWX';
const jug = (q) => `${INI[q]}ino ${INI[q]}omar`;
// Cómo se escribe cada jugador: por defecto «Nombre Apellido»; 'coma' = «Apellido1 Apellido2, Nombre»; 'a12n' = «Apellido1 Apellido2 Nombre»; 'n12' = «Nombre Apellido1 Apellido2».
const jugForma = (q, forma) => { const I = INI[q]; return forma === 'coma' ? `${I}omar ${I}orda, ${I}ino` : forma === 'a12n' ? `${I}omar ${I}orda ${I}ino` : forma === 'n12' ? `${I}ino ${I}omar ${I}orda` : jug(q); };
const nombres = (n, forma) => [jugForma(2 * n - 2, forma), jugForma(2 * n - 1, forma)];
const lic = (q) => `46/${9001 + q}`;

// Las filas, partida por partida; posiciones de salida calculadas aquí con una función propia y sencilla
function filas(opc = {}) {
  const S = {}; for (let n = 1; n <= 12; n++) S[n] = { g: 0, d: 0, pf: 0 };
  const orden = () => Object.keys(S).map(Number).sort((a, b) => S[b].g - S[a].g || S[b].d - S[a].d || S[b].pf - S[a].pf || ALE[a] - ALE[b]);
  const out = [];
  RES.forEach((res, k) => {
    const pos = k === 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : orden();
    res.forEach(([w, l, ws, ls], m) => {
      assert.deepStrictEqual([pos[2 * m], pos[2 * m + 1]].sort((a, b) => a - b), [w, l].sort((a, b) => a - b), `emparejamiento de la partida ${k + 1}, mesa ${m + 1}`);
      for (const [n, pf, pc, g] of [[pos[2 * m], null, null, null], [pos[2 * m + 1], null, null, null]].map(([n]) => (n === w ? [n, ws, ls, 1] : [n, ls, ws, 0]))) {
        out.push({ k: k + 1, n, mesa: m + 1, pf, pc, g, pos: pos.indexOf(n) + 1 });
        S[n].g += g; S[n].d += pf - pc; S[n].pf += pf;
      }
    });
  });
  return out;
}
// opc.nombres: 'ninguno' (sin las columnas) | 'todos' | 'medias' (sin nombre las parejas 4, 9 y 12; la 5 con nombres y sin licencia)
function libro(opc = {}, cambia) {
  const modo = opc.nombres || 'ninguno', conCol = modo !== 'ninguno';
  let f = filas().map((x) => ({ ...x }));
  if (cambia) f = cambia(f) || f;
  const cab = [...CAB, ...(conCol ? CAB_NOM : [])];
  const fila = (x) => {
    const base = [SERIE, x.k, x.n, x.mesa, x.pf, x.pc, x.dif === undefined ? x.pf - x.pc : x.dif, x.g, 1 - x.g, ALE[x.n], 'A', x.pos];
    if (!conCol) return base;
    const sin = modo === 'medias' && [4, 9, 12].includes(x.n), sinLic = modo === 'medias' && x.n === 5, [a, b] = nombres(x.n, opc.forma);
    const [na, nb] = x.nom || [a, b];
    return [...base, opc.sinTitulo ? null : 'Torneo de Ejemplo', sin || sinLic ? '' : x.lic1 || lic(2 * x.n - 2), sin ? '' : na, sin || sinLic ? '' : lic(2 * x.n - 1), sin ? '' : nb];
  };
  const ws = XLSX.utils.aoa_to_sheet([cab, ...f.map(fila)]);
  const hojas = { TORNEO_DETALLES: ws };
  if (opc.conResumen) hojas.PX_05_Clasificacion_Exportar = XLSX.utils.aoa_to_sheet([['DET_TORNEO', 'TOR_NOMBRE', 'DET_PAREJA'], [SERIE, 'Torneo de Ejemplo', 1]]);
  return { SheetNames: Object.keys(hojas), Sheets: hojas };
}

module.exports = { ALE, RES, SERIE, CAB, jug, jugForma, nombres, lic, filas, libro };
