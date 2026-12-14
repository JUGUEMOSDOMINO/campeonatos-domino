// Tablas INVENTADAS de torneos (las mismas 12 parejas y 3 rondas de detalle_ejemplo.cjs) escritas de varias formas, en memoria. Las usan probar_detector.cjs y, en la fase 4, las del libro de varias hojas.
// Nunca se guarda un Excel. Nombres con la misma inicial (ficticios) y licencias 46/9001 en adelante.
const XLSX = require('../assets/xlsx.mini.min.js');
const E = require('./detalle_ejemplo.cjs');

const SERIE = E.SERIE;
const libro = (cab, filas, hoja = 'Hoja1') => ({ SheetNames: [hoja], Sheets: { [hoja]: XLSX.utils.aoa_to_sheet([cab, ...filas]) } });
const mover = (cab, filas, orden) => [orden.map((i) => cab[i]), filas.map((f) => orden.map((i) => f[i]))];
// [ronda, mesa, pareja, tantos, rival, tantos del rival]: una fila por mesa (la ganadora primero)
const MESAS = E.RES.flatMap((res, k) => res.map(([w, l, ws, ls], m) => [k + 1, m + 1, w, ws, l, ls]));
const CAB_MESA = ['Ronda', 'Mesa', 'Pareja', 'Tantos', 'Pareja rival', 'Tantos rival'];
// Una fila por pareja y partida: [dorsal, ronda, mesa, a favor, en contra, jugador 1, licencia 1, jugador 2, licencia 2, sorteo, torneo, fecha, puesto final]
const CAB_PP = ['Dorsal', 'Ronda', 'Mesa', 'Tantos a favor', 'Tantos en contra', 'Jugador 1', 'Licencia 1', 'Jugador 2', 'Licencia 2', 'Sorteo', 'Torneo', 'Fecha', 'Puesto final'];
function filasPP(cambia = {}) {
  const out = [];
  for (const [k, m, w, ws, l, ls] of MESAS) for (const [n, pf, pc] of [[w, ws, ls], [l, ls, ws]]) {
    const [a, b] = E.nombres(n, 'n12');
    const f = [n, k, m, pf, pc, a, 90001 + 2 * n - 2, b, 90001 + 2 * n - 1, E.ALE[n], 'Torneo de Ejemplo', SERIE, null];
    out.push(cambia.fila ? cambia.fila(f, { k, m, n }) || f : f);
  }
  return out;
}
module.exports = { libro, mover, MESAS, CAB_MESA, CAB_PP, filasPP, SERIE, E };
