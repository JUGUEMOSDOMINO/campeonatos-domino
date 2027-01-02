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

// ---------- Libros de varias hojas (fase 4), todo inventado y en memoria ----------
const aoa = (filas) => XLSX.utils.aoa_to_sheet(filas);
const LIC = (n, j) => `46/ ${9001 + 2 * n - 2 + j}`;      // licencias ficticias 46/ 9001 en adelante, como texto
// La PLANTILLA OFICIAL para torneos externos: INSTRUCCIONES, TORNEO, PAREJAS y RESULTADOS (cabecera en la fila 1, sin fórmulas)
function plantilla(o = {}) {
  const { rondas = 3, total = 3, puestos = null, descanso = false, aMedias = false, nombre = (n, j) => E.nombres(n, 'n12')[j], sinPareja = null, torneo = {}, cabeceraPF = 'Puesto final (opcional)' } = o;
  const res = [];
  E.RES.slice(0, rondas).forEach((r, k) => r.forEach(([w, l, ws, ls], m) => {
    if (descanso && k === 1 && w === 11) { res.push([2, '', w, '', '', ''], [2, '', l, '', '', '']); return; }
    const medias = aMedias !== false && aMedias !== 0 || aMedias === 0 ? k === rondas - 1 && m >= (aMedias === true ? 4 : aMedias) : false;   // aMedias: true = desde la mesa 5; un número = desde esa mesa (0: toda la última ronda sin tantos)
    res.push([k + 1, m + 1, w, medias ? '' : ws, l, medias ? '' : ls]);
  }));
  const pareja = (n) => [n, LIC(n, 0), nombre(n, 0), LIC(n, 1), nombre(n, 1), ...(puestos ? [puestos[n]] : [])];
  const nums = Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => n !== sinPareja);
  const dato = { 'Nombre del torneo': 'Torneo de Ejemplo', 'Fecha (dd/mm/aaaa)': '12/10/2026', Lugar: 'Club de Ejemplo', Organizador: 'Organizador de Ejemplo', 'Número de rondas': total, ...torneo };
  return { SheetNames: ['INSTRUCCIONES', 'TORNEO', 'PAREJAS', 'RESULTADOS'], Sheets: {
    INSTRUCCIONES: aoa([['Cómo rellenar esta plantilla'], ['Una hoja por cosa.'], ['No cambies los nombres de las hojas.']]),
    TORNEO: aoa([['Dato', 'Valor'], ...Object.entries(dato)]),
    PAREJAS: aoa([['Pareja', 'Licencia jugador 1', 'Jugador 1 (nombre y apellidos)', 'Licencia jugador 2', 'Jugador 2 (nombre y apellidos)', ...(puestos ? [cabeceraPF] : [])], ...nums.map(pareja)]),
    RESULTADOS: aoa([['Ronda', 'Mesa', 'Pareja', 'Tantos', 'Pareja rival', 'Tantos rival'], ...res]) } };
}
// Un libro de torneo hecho a su manera: una hoja con el detalle (una fila por pareja y ronda), otra con las parejas y sus licencias y otra con cosas que no son del torneo
function libroVarios(o = {}) {
  const { puestos = null, cambia = null, conLic = true, hojaJug = 'Jugadores', formaJug = 'pareja', extra = true } = o;
  const det = XLSX.utils.aoa_to_sheet([['Dorsal', 'Ronda', 'Mesa', 'Tantos a favor', 'Tantos en contra'], ...filasPP().map((f) => f.slice(0, 5))]);
  const jug = [];
  for (let n = 1; n <= 12; n++) {
    const a = E.nombres(n, 'n12'), nm = (j) => (cambia && cambia[0] === n && cambia[1] === j ? cambia[2] : a[j]);
    if (formaJug === 'pareja') jug.push([n, nm(0), conLic ? LIC(n, 0) : '', nm(1), conLic ? LIC(n, 1) : '', ...(puestos ? [puestos[n]] : [])]);
    else for (let j = 0; j < 2; j++) jug.push([n, nm(j), conLic ? LIC(n, j) : '']);
  }
  const cab = formaJug === 'pareja' ? ['Pareja', 'Jugador 1', 'Licencia 1', 'Jugador 2', 'Licencia 2', ...(puestos ? ['Puesto final'] : [])] : ['Pareja', 'Jugador', 'Licencia'];
  const hojas = { Detalle: det, [hojaJug]: aoa([cab, ...jug]) };
  if (extra) hojas.Notas = aoa([['Solo un texto'], ['Nada más']]);
  return { SheetNames: Object.keys(hojas), Sheets: hojas };
}

// Torneo de 7 rondas con grupo B desde la 5 (INVENTADO): 12 parejas; tras la 4.ª, las 5 últimas pasan al B. En el A (7) y en el B (5) descansa una por ronda.
// Cada mesa: [pareja, rival (null = descansa), tantos, tantos del rival]
const RONDAS_B = [
  [[8, 12, 312, 87], [1, 9, 312, 190], [6, 7, 320, 275], [4, 11, 300, 258], [5, 2, 312, 148], [10, 3, 301, 231]],
  [[12, 7, 312, 265], [3, 4, 300, 215], [8, 5, 301, 275], [11, 9, 312, 206], [10, 1, 320, 139], [6, 2, 305, 139]],
  [[6, 7, 300, 270], [3, 2, 305, 264], [10, 9, 320, 188], [12, 1, 320, 251], [5, 8, 301, 157], [4, 11, 305, 230]],
  [[10, 11, 305, 220], [3, 5, 305, 102], [4, 6, 312, 249], [2, 12, 320, 107], [1, 7, 301, 213], [9, 8, 312, 174]],
  [[6, 3, 315, 255], [5, 1, 303, 133], [10, 8, 303, 93], [4, null], [12, 2, 308, 207], [9, 7, 308, 258], [11, null]],
  [[3, 8, 303, 199], [6, 4, 300, 213], [10, 1, 308, 235], [5, null], [12, 9, 315, 181], [2, 11, 315, 178], [7, null]],
  [[4, 1, 303, 252], [3, 6, 303, 230], [8, 5, 303, 113], [10, null], [11, 9, 300, 94], [12, 2, 315, 93], [7, null]],
];
const PAREJAS_B = [2, 7, 9, 11, 12];
// «Puesto final»: corrido (el B detrás del A) o empezando en 1 en cada grupo
const FINAL_A = [10, 3, 6, 4, 5, 8, 1], FINAL_B = [12, 11, 7, 2, 9];
const puestosB = (modo) => Object.fromEntries([...FINAL_A.map((n, i) => [n, i + 1]), ...FINAL_B.map((n, i) => [n, i + 1 + (modo === 'corrido' ? 7 : 0)])]);
/* o: antigua (sin la columna Grupo ni la fila de la ronda), rondas (cuántas jugadas), ronda (la del B; '' = sin ella), grupo (n → lo que pone en la columna),
   puestos ({ n: puesto }), mesas (cambia las rondas), columnas (cabeceras de más en PAREJAS y RESULTADOS) */
function plantillaB(o = {}) {
  const { antigua = false, rondas = 7, ronda = 5, grupo = (n) => (PAREJAS_B.includes(n) ? 'B' : 'A'), puestos = null, mesas = RONDAS_B, columnas = {}, lic = LIC, torneo = {} } = o;
  const res = mesas.slice(0, rondas).flatMap((r, k) => r.map(([a, b, x, y], m) => (b === null ? [k + 1, '', a, '', '', ''] : [k + 1, m + 1, a, x, b, y])));
  const nums = Array.from({ length: 12 }, (_, i) => i + 1);
  const dato = { 'Nombre del torneo': 'Torneo de Ejemplo', 'Fecha (dd/mm/aaaa)': '12/10/2026', Lugar: 'Club de Ejemplo', Organizador: 'Organizador de Ejemplo', 'Número de rondas': 7,
    ...(antigua ? {} : { 'Primera ronda del grupo B (opcional)': ronda }), ...torneo };
  const extraP = columnas.parejas || [], extraR = columnas.resultados || [];
  return { SheetNames: ['INSTRUCCIONES', 'TORNEO', 'PAREJAS', 'RESULTADOS'], Sheets: {
    INSTRUCCIONES: aoa([['Cómo rellenar esta plantilla']]),
    TORNEO: aoa([['Dato', 'Valor'], ...Object.entries(dato)]),
    PAREJAS: aoa([['Pareja', 'Licencia jugador 1', 'Jugador 1 (nombre y apellidos)', 'Licencia jugador 2', 'Jugador 2 (nombre y apellidos)', ...(antigua ? [] : ['Grupo (A o B)']), ...(puestos ? ['Puesto final (opcional)'] : []), ...extraP],
      ...nums.map((n) => [n, lic(n, 0), E.nombres(n, 'n12')[0], lic(n, 1), E.nombres(n, 'n12')[1], ...(antigua ? [] : [grupo(n)]), ...(puestos ? [puestos[n]] : []), ...extraP.map(() => 'x')])]),
    RESULTADOS: aoa([['Ronda', 'Mesa', 'Pareja', 'Tantos', 'Pareja rival', 'Tantos rival', ...extraR], ...res.map((f) => [...f, ...extraR.map(() => 'x')])]) } };
}

module.exports = { plantillaB, puestosB, RONDAS_B, PAREJAS_B, plantilla, libroVarios, LIC, aoa, libro, mover, MESAS, CAB_MESA, CAB_PP, filasPP, SERIE, E };
