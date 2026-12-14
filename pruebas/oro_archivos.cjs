// Los archivos INVENTADOS de las pruebas de oro (probar_oro.cjs) y del modelo común (probar_modelo.cjs), construidos en memoria: nunca se guarda un Excel ni un PDF.
// Licencias ficticias (46/9001… o 9001…). Cada caso: { nombre, titulo, rs() } o, para el Excel de Access con todas las rondas, { nombre, titulo, detalle() }.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const assert = require('assert');
const XLSX = require('../assets/xlsx.mini.min.js');
const R = require('../assets/resumen.js');
const A = require('../assets/clasifaccess.js');
const P = require('../assets/clasifpdf.js');
const C = require('../assets/columnas.js');
const D = require('../assets/detalleaccess.js');
const F = require('../assets/formato.js');
const E = require('./detalle_ejemplo.cjs');

// ---------- los archivos inventados ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oro-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const hojaResumen = (extra = []) => { const f = path.join(tmp, 'r' + extra.join('') + '.xlsx'); execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_organizador.py'), f, ...extra]); return XLSX.read(fs.readFileSync(f), { type: 'buffer' }); };

const num = (n) => (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const filaPdf = (pos, n, pareja, g, p, dif, pf, pc) => `${pos} ${n} ${pareja} ${g} ${p} ${num(dif)} ${num(pf)} ${num(pc)}`;
const lineasPdf = (textos) => textos.map((t, i) => ({ t, pag: 1, n: i + 1 }));
const PDF = ['Campeonato de Ejemplo - Villa Inventada', '12/03/2027', 'Clasificación Partida: 7 PDF', 'Posición Pareja Ganadas Perdidas Dif. Puntos P. Favor P. Contra',
  'Grupo A', filaPdf(1, 5, 'Aino Aomar Aorda - Bino Bomar Borda', 6, 1, 1500, 2100, 600), filaPdf(2, 3, 'Cino Comar - Dino Domar Dorda', 5, 2, -2100, 1994, 4094),
  filaPdf(3, 7, 'Eino Eomar Eorda - Fino Fomar Forda', 4, 3, 12, 1200, 1188), 'Grupo B', filaPdf(1, 12, 'Gino Gomar - Hino Homar', 3, 0, 480, 900, 420),
  filaPdf(2, 14, 'Iino Iomar - Jino Jomar Jorda', 2, 1, -5, 700, 705)];

const SERIE = 46307;      // 12/10/2026 como número de Excel
const CAB = ['DET_TORNEO', 'TOR_NOMBRE', 'TOR_LOGO1', 'TOR_LOGO2', 'DET_GRUPO', 'SumaDeDET_GANADAS', 'SumaDeDET_PERDIDAS', 'SumaDeDET_DIFERENCIA', 'SumaDeDET_PUNTOSF',
  'SumaDeDET_PUNTOSC', 'PrimeroDeDET_ALEATORIO', 'DET_PAREJA', 'JUGADORES.JUG_LICENCIA', 'PT_JUGADOR1', 'JUGADORES_1.JUG_LICENCIA', 'PT_JUGADOR2'];
const f = (g, gan, per, dif, pf, pc, n, l1, n1, l2, n2) => [SERIE, 'Torneo de Ejemplo - Villa Inventada', 'EJE', null, g, gan, per, dif, pf, pc, 1712289161, n, l1, n1, l2, n2];
const FILAS = [f('A', 6, 1, 1500, 2100, 600, 5, '46/9001', 'Aino Aomar Aorda', '46/9002', 'Bino Bomar Borda'), f('A', 5, 2, -2100, 1994, 4094, 3, '46/9003', 'Cino Comar', '', 'Dino Domar Dorda'),
  f('A', 4, 3, 12, 1200, 1188, 7, '02/9999', 'Eino Eomar Eorda', '46/9005', 'Fino Fomar Forda'), f('B', 3, 0, 480, 900, 420, 12, '46/9006', 'Gino Gomar', '46/9007', 'Hino Homar'),
  f('B', 2, 1, -5, 700, 705, 14, null, 'Iino Iomar', '30/9999', 'Jino Jomar Jorda'), f('A', 0, 7, -2100, 0, 2100, 43, '46/9999', 'XXX XXX', '46/9999', 'ZZZ ZZZ')];
const libro = (filas, cab = CAB, hoja = 'PX_05_Clasificacion_Exportar') => ({ SheetNames: [hoja], Sheets: { [hoja]: XLSX.utils.aoa_to_sheet([cab, ...filas]) } });
// las mismas columnas con otros títulos y en otro orden
const ORDEN = [11, 13, 12, 15, 14, 4, 5, 6, 8, 9, 7, 1, 0];
const CAB2 = ['Equipo', 'Jugador A', 'Lic. A', 'Jugador B', 'Lic. B', 'Cat', 'Victorias', 'Derrotas', 'Tantos a favor', 'Tantos en contra', 'Saldo', 'Torneo', 'Fecha'];
const ASIG = { puesto: -1, num: 0, jug: null, j1: 1, j2: 3, grupo: 5, pg: 6, pp: 7, dif: 10, pf: 8, pc: 9, lic1: 2, lic2: 4 };

const formatoDe = (o) => F.analizar(o, F.detectar(o)).r;      // el camino de publicar.html para el PDF y el Access de una partida
const detalle = (opc) => D.leer(E.libro(opc), XLSX, { archivo: 'torneo_ejemplo.xlsx' });


const CASOS = [
  { nombre: 'resumen', titulo: 'hoja de resumen del organizador (completa)', rs: () => R.leer(hojaResumen()) },
  { nombre: 'resumen-sin-b', titulo: 'hoja de resumen, partidas distintas y sin grupo B', rs: () => R.leer(hojaResumen(['--sin-b', '--partidas', '5'])) },
  { nombre: 'pdf', titulo: 'PDF «Clasificación Partida»: las líneas, tal cual las lee el lector', rs: () => P.interpretar(lineasPdf(PDF)) },
  { nombre: 'pdf-formato', titulo: 'PDF por el paso «Comprobar el formato» (el camino de publicar.html)', rs: () => formatoDe(P.origen(lineasPdf(PDF))) },
  { nombre: 'access', titulo: 'Access, clasificación de una partida (lector directo)', rs: () => A.leer(libro(FILAS), XLSX) },
  { nombre: 'access-formato', titulo: 'Access, clasificación de una partida por «Comprobar el formato»', rs: () => formatoDe(A.origen(libro(FILAS), XLSX)) },
  { nombre: 'columnas', titulo: 'Access con otras columnas, en otro orden: «¿Dónde está cada dato?»', rs: () => {
    const t = C.tablaExcel(libro(FILAS.map((x) => ORDEN.map((i) => x[i])), CAB2, 'Clasificacion'), XLSX), a = C.aplicar(t, ASIG);
    assert.ok(a.r && !a.fallos.length, 'la asignación tiene que leer sin fallos');
    return a.r;
  } },
  { nombre: 'detalle-completo', titulo: 'Access con todas las rondas, con nombres y licencias', detalle: () => detalle({ nombres: 'todos' }) },
  { nombre: 'detalle-incompleto', titulo: 'Access con todas las rondas, con nombres a medias', detalle: () => detalle({ nombres: 'medias' }) },
  { nombre: 'detalle-sin-nombres', titulo: 'Access con todas las rondas, sin nombres', detalle: () => detalle({}) },
];

module.exports = { CASOS };
