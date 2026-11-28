// Archivos INVENTADOS para probar el paso «Comprobar el formato»: un torneo pequeño escrito de varias maneras (PDF y Excel de Access). Lo usan probar_formato.cjs y probar_dispositivos.cjs.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const XLSX = require('../assets/xlsx.mini.min.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'formato-datos-'));

/* ---------- un torneo inventado, escrito de varias maneras ---------- */
// [grupo, puesto, nº, jugador 1 [nombre, apellidos], jugador 2, ganadas, perdidas, dif, a favor, en contra]
const TORNEO = [
  ['A', 1, 5, ['Ana', 'Roig Mas'], ['Pau', 'Vidal Soler'], 6, 1, 1500, 2100, 600],
  ['A', 2, 3, ['Marta', 'Puig'], ['Toni', 'Serra Vila'], 5, 2, -2100, 1994, 4094],
  ['A', 3, 7, ['Rosa', 'Mas Gil'], ['Vicent', 'Vila Pons'], 4, 3, 12, 1200, 1188],
  ['A', 4, 2, ['Lola', 'Soler Ruiz'], ['Joan', 'Ferrer Bosch'], 3, 4, -5, 900, 905],
  ['A', 5, 9, null, null, 0, 7, -2100, 0, 2100],                       // el descanso
  ['B', 1, 12, ['Nuria', 'Pons'], ['Albert', 'Mora'], 3, 0, 480, 1900, 1420],
  ['B', 2, 14, ['Elena', 'Roca'], ['Hugo', 'Sanz Vila'], 2, 1, -5, 700, 705],
];
const NOMBRE = 'Campeonato de Ejemplo - Villa Inventada';
const sinGeo = (r) => r.map((x) => { const { _donde, _ref, _hoja, ...resto } = x; return resto; });
const estilo = (o = {}) => Object.assign({ miles: '.', fecha: '12/03/2027', g: 'letra', sep: ' - ', apn: false, descanso: 'XXX XXX - ZZZ ZZZ', marca: null, partida: 7 }, o);
// la pareja como la escribe cada organizador
const textoPareja = (t, st) => {
  if (!t[3]) return st.descanso;
  const j = (x) => (st.apn ? `${x[1]}, ${x[0]}` : `${x[0]} ${x[1]}`);
  let s = `${j(t[3])}${st.sep}${j(t[4])}`;
  if (st.marca && st.retirada === t[2]) s = st.marca.antes ? `${st.marca.txt} ${s}` : `${s} ${st.marca.txt}`;
  return s;
};
function pdfDe(st, filas = TORNEO) {
  const cols = [{ k: 'pos', t: 'Posición', x: 42, al: 'r' }, { k: 'g', t: 'Grupo', x: 62, al: 'l' }, { k: 'num', t: 'Pareja', x: 125, al: 'r' }, { k: 'jug', t: null, x: 140, al: 'l' },
    { k: 'gan', t: 'GAN', x: 395, al: 'r' }, { k: 'per', t: 'PER', x: 425, al: 'r' }, { k: 'dif', t: 'Dif. Puntos', x: 482, al: 'r', miles: true, partido: true },
    { k: 'pf', t: 'P. Favor', x: 530, al: 'r', miles: true }, { k: 'pc', t: 'P. Contra', x: 575, al: 'r', miles: true }];
  const e = { formato: 'libre', titulo: NOMBRE, fecha: st.fecha, partidas: st.partida, filas_por_pagina: 30, separador_miles: st.miles, cols,
    filas: filas.map((t) => ({ pos: t[1], g: st.g === 'num' ? (t[0] === 'A' ? '1' : '2') : t[0], num: t[2], jug: textoPareja(t, st), gan: t[5], per: t[6], dif: t[7], pf: t[8], pc: t[9] })) };
  const j = path.join(tmp, 'e' + Math.random().toString(36).slice(2) + '.json'), f = j.replace('.json', '.pdf');
  fs.writeFileSync(j, JSON.stringify(e));
  execFileSync('python3', ['-I', path.join(__dirname, 'hacer_pdf.py'), j, f]);
  return new Uint8Array(fs.readFileSync(f));
}
const pdfjs = async () => {
  const m = await import('../assets/vendor/pdf.min.mjs');
  m.GlobalWorkerOptions.workerSrc = require('url').pathToFileURL(path.join(__dirname, '../assets/vendor/pdf.worker.min.mjs')).href;
  return m;
};
const CAB = ['DET_TORNEO', 'TOR_NOMBRE', 'TOR_LOGO1', 'TOR_LOGO2', 'DET_GRUPO', 'SumaDeDET_GANADAS', 'SumaDeDET_PERDIDAS', 'SumaDeDET_DIFERENCIA', 'SumaDeDET_PUNTOSF', 'SumaDeDET_PUNTOSC',
  'PrimeroDeDET_ALEATORIO', 'DET_PAREJA', 'JUGADORES.JUG_LICENCIA', 'PT_JUGADOR1', 'JUGADORES_1.JUG_LICENCIA', 'PT_JUGADOR2'];
const LICS = { 5: ['46/0921', '46/0922'], 3: ['46/0923', ''], 7: ['02/0111', '46/0925'], 2: ['', '46/0924'], 12: ['46/0926', '46/0927'], 14: ['', '30/0222'] };
const SERIE = 46354;                                            // 28/11/2026
// st: miles (',' o '.' o null = números), fecha (texto o null = número de Excel), g ('letra' | 'num'), apn, descanso, marca {txt}, retirada, lic ('a' | 'b' | 'c' | 'no' | 'otro')
const licDe = (l, st) => { if (!l) return ''; if (st.lic === 'no') return ''; const m = /^(\d\d)\/(\d+)$/.exec(l); if (!m) return l; return st.lic === 'b' ? m[1] + m[2] : st.lic === 'c' ? (m[1] === '46' ? String(+m[2]) : '') : st.lic === 'otro' ? `${m[1]}-${m[2]}` : l; };
const cifra = (n, st) => (st.miles ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, st.miles) : n);
function hojaAccess(st = {}, tor = TORNEO) {
  const nom = (x) => (st.apn ? `${x[1]}, ${x[0]}` : `${x[0]} ${x[1]}`);
  const filas = tor.map((t) => {
    const lic = LICS[t[2]] || ['', ''];
    let n1 = t[3] ? nom(t[3]) : st.descanso || 'XXX XXX', n2 = t[3] ? nom(t[4]) : st.descanso ? '' : 'ZZZ ZZZ';
    if (st.marca && st.retirada === t[2]) n2 = `${n2} ${st.marca.txt}`;
    return [st.fecha || SERIE, NOMBRE, 'EJE', null, st.g === 'num' ? (t[0] === 'A' ? 1 : 2) : t[0], t[5], t[6], cifra(t[7], st), cifra(t[8], st), cifra(t[9], st), 1712289161, t[2],
      t[3] ? licDe(lic[0], st) : '', n1, t[3] ? licDe(lic[1], st) : '', n2];
  });
  return { SheetNames: ['PX_05_Clasificacion_Exportar'], Sheets: { PX_05_Clasificacion_Exportar: XLSX.utils.aoa_to_sheet([CAB, ...filas]) } };
}
const TIT = ['Equipo', 'Pareja', 'Lic. A', 'Lic. B', 'Cat', 'Gan', 'Per', 'Saldo', 'A favor', 'En contra', 'Fecha', 'Torneo'];
function columnasXl(st = {}) {
  const nom = (x) => `${x[1]}, ${x[0]}`;
  const filas = TORNEO.map((t) => {
    const lic = LICS[t[2]] || ['', ''];
    let jug = t[3] ? `${nom(t[3])}${st.sep || ' / '}${nom(t[4])}` : st.descanso || 'Bye';
    if (st.retirada === t[2]) jug += ' (R)';
    return [t[2], jug, t[3] ? lic[0] : '', t[3] ? lic[1] : '', t[0] === 'A' ? 1 : 2, t[5], t[6], cifra(t[7], { miles: ',' }), cifra(t[8], { miles: ',' }), cifra(t[9], { miles: ',' }), '11/28/2026', NOMBRE];
  });
  return { SheetNames: ['Clasificacion'], Sheets: { Clasificacion: XLSX.utils.aoa_to_sheet([TIT, ...filas]) } };
}

module.exports = { TORNEO, NOMBRE, estilo, pdfDe, pdfjs, CAB, LICS, SERIE, hojaAccess, columnasXl, TIT, cifra };
