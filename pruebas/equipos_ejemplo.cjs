// Campeonato por equipos INVENTADO para las pruebas: el JSON que se tiene que publicar y la hoja WEB (contrato 2.0) de la que sale.
// Ningún nombre ni licencia es real: licencias 9EEKK (E equipo, K jugador) y nombre y apellidos con la misma inicial.
'use strict';

const NOMBRES = ['Alba Alcor Arce', 'Bruno Brezo Barca', 'Celia Cueva Cantil', 'Dario Duna Dehesa', 'Elsa Encina Era', 'Fabio Faro Fuente', 'Gala Grieta Gruta', 'Hugo Haya Hoz',
  'Iris Isla Ibon', 'Julio Junco Jara', 'Kira Kiosco Kayak', 'Lara Loma Lago', 'Mario Monte Mimbre', 'Nora Nieve Nido', 'Oriol Olmo Otero', 'Petra Pino Prado'];
const EQUIPOS = ['Peña Alerce', 'Peña Boj', 'Peña Ciprés', 'Peña Drago', 'Peña Enebro', 'Peña Fresno', 'Peña Granado', 'Peña Higuera', 'Peña Jara', 'Peña Kaki'];
// Calendarios de docs/equipos/Reglas.md (primera vuelta; la segunda, al revés).
const CAL = {
  4: ['1-4 2-3', '4-2 3-1', '3-4 1-2'],
  5: ['2-5 4-3', '3-1 5-4', '4-2 1-5', '5-3 2-1', '1-4 3-2'],
  7: ['1-2 3-4 5-6', '7-5 6-3 4-2', '7-1 5-3 6-4', '7-2 5-4 6-1', '7-6 1-3 5-2', '7-3 1-4 2-6', '7-4 5-1 2-3'],
  8: ['1-2 3-4 5-6 7-8', '7-5 4-1 6-3 8-2', '4-6 5-2 1-8 3-7', '6-1 8-5 2-3 7-4', '5-1 3-8 4-2 6-7', '1-7 8-4 5-3 2-6', '4-5 7-2 3-1 6-8'],
};
const FECHAS = ['2027-02-13', '2027-03-13', '2027-04-10'];
const lic = (e, k) => String(90000 + e * 100 + k);
const persona = (e, k) => { const [nombre, apellido1, apellido2] = NOMBRES[(k - 1) % NOMBRES.length].split(' '); return { lic: lic(e, k), nombre, apellido1, apellido2, cedido_de: null, desde_jornada: null }; };
const largo = (p) => [p.nombre, p.apellido1, p.apellido2].filter(Boolean).join(' ');

// Para 10 equipos no hay tabla fijada: método del círculo (el 10 quieto y los demás giran).
CAL[10] = Array.from({ length: 9 }, (_, r) => [[r + 1, 10], ...[1, 2, 3, 4].map((k) => [((r + k) % 9) + 1, ((r - k + 9) % 9) + 1])].map((x) => x.join('-')).join(' '));

// La 2.ª vuelta, con local y visitante cambiados; la 3.ª, como la 1.ª.
function calendario(n, vueltas = 2) {
  const ida = CAL[n].map((r) => r.split(' ').map((x) => x.split('-').map(Number)));
  return [...ida, ...ida.map((r) => r.map(([a, b]) => [b, a])), ...ida].slice(0, vueltas * ida.length);
}

// jugadas: rondas enteras ya jugadas; sinJugar: las siguientes, con las parejas apuntadas y sin tantos. anulado: número del equipo anulado.
function campeonato({ n = 4, vueltas = 2, jugadas = 1, sinJugar = 1, anulado = 0, id = 'equipos-inventado-2027', estado } = {}) {
  const equipos = Array.from({ length: n }, (_, i) => ({ id: i + 1, nombre: EQUIPOS[i], anulado: anulado === i + 1, jugadores: Array.from({ length: 15 }, (_, k) => persona(i + 1, k + 1)) }));
  const rondas = calendario(n, vueltas), porJornada = Math.ceil(rondas.length / 3);
  const juega = (e, k) => ({ lic: lic(e, k), nombre: largo(equipos[e - 1].jugadores[k - 1]) });
  const encuentros = [];
  rondas.forEach((partidos, i) => {
    const ronda = i + 1, jornada = Math.floor(i / porJornada) + 1, base = { ronda, jornada, fecha: FECHAS[jornada - 1] };
    for (const [local, visitante] of partidos) {
      const x = { ...base, local, visitante, estado: 'pendiente', partidas: [0, 0], tantos: [0, 0], puntos: [0, 0], mesas: [] };
      const fuera = equipos[local - 1].anulado || equipos[visitante - 1].anulado, jugada = ronda <= jugadas, apuntada = jugada || ronda <= jugadas + sinJugar;
      for (let m = 1; m <= 7 && (apuntada || fuera); m++) {
        if (fuera) { x.mesas.push({ mesa: m, estado: 'no_cuenta', ganador: null, tantos: [null, null], local: [], visitante: [] }); continue; }
        const lado = (e) => [juega(e, 2 * m - 1), juega(e, 2 * m)];
        const mesa = { mesa: m, estado: 'pendiente', ganador: null, tantos: [null, null], local: lado(local), visitante: lado(visitante) };
        if (jugada) {
          const g = (ronda + m + local) % 3 === 0 ? 'v' : 'l', perdedor = 90 + 10 * m;
          Object.assign(mesa, { estado: 'jugada', ganador: g, tantos: g === 'l' ? [350, perdedor] : [perdedor, 350] });
        }
        x.mesas.push(mesa);
      }
      encuentros.push(x);
    }
    if (n % 2) {
      const juegan = new Set(partidos.flat());
      encuentros.push({ ...base, local: equipos.find((e) => !juegan.has(e.id)).id, visitante: null, estado: 'descanso', partidas: [0, 0], tantos: [0, 0], puntos: [0, 0], mesas: [] });
    }
  });
  const J = { version: '2.0', publicado: null,
    torneo: { id, nombre: 'CAMPEONATO POR EQUIPOS INVENTADO', organizador: 'Organizador inventado', tipo: 'equipos', temporada: '2026-27', fecha: FECHAS[0], lugar: 'Sala inventada',
      n_equipos: n, n_jornadas: 3, n_rondas: rondas.length, tantos_meta: 350, puntos_ausencia: 175, criterio: 'diferencia', estado: 'proximo', contacto: 'Jesús Eduardo Elián C.',
      normativa_url: null, criterios: ['Puntos', 'Diferencia de partidas', 'Diferencia de tantos', 'Tantos a favor', 'Entre los empatados'], n_vueltas: vueltas },
    jornada: { numero: 1, completa: false, mesas_pendientes: 0 }, equipos, encuentros, clasificacion_equipos: [], clasificacion_jugadores: [] };
  sumar(J);
  if (estado) J.torneo.estado = estado;
  return J;
}

// Rehace las cuentas de encuentros y clasificaciones a partir de las mesas (para cambiar resultados en una prueba).
function sumar(J) {
  const eq = new Map(J.equipos.filter((e) => !e.anulado).map((e) => [e.id, { equipo: e.id, pj: 0, puntos: 0, pg: 0, pp: 0, dp: 0, tf: 0, tc: 0, dt: 0 }]));
  const jug = new Map();
  for (const x of J.encuentros) {
    if (x.visitante == null) continue;
    const anulado = !eq.has(x.local) || !eq.has(x.visitante), ganadas = x.mesas.filter((m) => m.ganador);
    x.partidas = [0, 0]; x.tantos = [0, 0]; x.puntos = [0, 0];
    for (const m of ganadas) { x.partidas[m.ganador === 'l' ? 0 : 1]++; x.tantos[0] += m.tantos[0]; x.tantos[1] += m.tantos[1]; }
    x.estado = anulado ? 'anulado' : ganadas.length === 7 ? 'completo' : ganadas.length ? 'en_juego' : 'pendiente';
    if (x.estado === 'completo') x.puntos = x.partidas[0] > x.partidas[1] ? [1, 0] : [0, 1];
    if (anulado) continue;
    [x.local, x.visitante].forEach((e, i) => {
      const f = eq.get(e);
      f.pj += x.estado === 'completo' ? 1 : 0; f.puntos += x.puntos[i]; f.pg += x.partidas[i]; f.pp += x.partidas[1 - i]; f.tf += x.tantos[i]; f.tc += x.tantos[1 - i];
    });
    for (const m of ganadas) ['local', 'visitante'].forEach((lado, i) => {
      const gana = m.ganador === 'lv'[i];
      if (m.estado === 'incomparecencia' && !gana) return;
      for (const p of m[lado]) {
        const e = J.equipos.find((q) => q.jugadores.some((r) => r.lic === p.lic));
        const f = jug.get(p.lic) || { lic: p.lic, nombre: p.nombre, equipo: e ? e.id : null, pj: 0, gan: 0, per: 0, tf: 0, tc: 0, dt: 0 };
        f.pj++; f[gana ? 'gan' : 'per']++; f.tf += m.tantos[i]; f.tc += m.tantos[1 - i];
        jug.set(p.lic, f);
      }
    });
  }
  const puestos = (filas, clave) => filas.sort(clave).reduce((t, f, i) => [...t, { puesto: i && !clave(t[i - 1], f) ? t[i - 1].puesto : i + 1, ...f, dt: f.tf - f.tc }], []);
  for (const f of eq.values()) { f.dp = f.pg - f.pp; f.dt = f.tf - f.tc; }
  J.clasificacion_equipos = puestos([...eq.values()], (a, b) => b.puntos - a.puntos || b.dp - a.dp || b.dt - a.dt || b.tf - a.tf);
  J.clasificacion_jugadores = puestos([...jug.values()], (a, b) => b.gan - a.gan || (b.tf - b.tc) - (a.tf - a.tc) || b.tf - a.tf);
  const decididas = J.encuentros.filter((x) => x.mesas.some((m) => m.ganador));
  J.jornada.numero = decididas.length ? decididas[decididas.length - 1].jornada : 1;
  const dia = J.encuentros.filter((x) => x.jornada === J.jornada.numero && x.visitante != null && x.estado !== 'anulado');
  J.jornada.completa = dia.every((x) => x.estado === 'completo');
  J.jornada.mesas_pendientes = dia.reduce((s, x) => s + 7 - x.mesas.filter((m) => m.ganador).length, 0);
  J.torneo.estado = J.encuentros.every((x) => ['completo', 'anulado', 'descanso'].includes(x.estado)) ? 'terminado' : decididas.length ? 'en_juego' : 'proximo';
  return J;
}

/* ---------- la hoja WEB, como la escribe el Excel (sección 2 del contrato) ---------- */
const META = ['id', 'nombre', 'organizador', 'tipo', 'temporada', 'fecha', 'lugar', 'n_equipos', 'n_jornadas', 'n_rondas', 'tantos_meta', 'puntos_ausencia', 'criterio', 'estado', 'jornada',
  'jornada_completa', 'mesas_pendientes', 'n_avisos', 'contacto', 'normativa_url', 'criterio1', 'criterio2', 'criterio3', 'criterio4', 'criterio5', 'n_vueltas'];
const BLOQUES = {
  EQUIPOS: [3, ['id', 'nombre', 'anulado']],
  PLANTILLAS: [7, ['equipo', 'lic', 'nombre', 'apellido1', 'apellido2', 'cedido_de', 'desde_jornada']],
  ENCUENTROS: [15, ['ronda', 'jornada', 'fecha', 'local', 'visitante', 'estado', 'partidas_local', 'partidas_visitante', 'tantos_local', 'tantos_visitante', 'puntos_local', 'puntos_visitante']],
  MESAS: [28, ['ronda', 'local', 'mesa', 'estado', 'ganador', 'tantos_local', 'tantos_visitante', 'local1_lic', 'local1_nombre', 'local2_lic', 'local2_nombre', 'visitante1_lic', 'visitante1_nombre', 'visitante2_lic', 'visitante2_nombre']],
  CLASIFICACION_EQUIPOS: [44, ['puesto', 'equipo', 'pj', 'puntos', 'pg', 'pp', 'dp', 'tf', 'tc', 'dt']],
  CLASIFICACION_JUGADORES: [55, ['puesto', 'lic', 'nombre', 'equipo', 'pj', 'gan', 'per', 'tf', 'tc', 'dt']],
  AVISOS: [66, ['codigo', 'ronda', 'equipo', 'mesa', 'lic', 'texto']],
};
const letra = (c) => (c >= 26 ? letra(Math.floor(c / 26) - 1) : '') + String.fromCharCode(65 + (c % 26));
const celdaDe = (bloque, columna, fila) => letra(BLOQUES[bloque][0] + BLOQUES[bloque][1].indexOf(columna)) + fila;

function hoja(J, { avisos = [], meta = {} } = {}) {
  const h = {};
  const poner = (c, f, v) => { if (v != null && v !== '') h[letra(c) + f] = { t: typeof v === 'number' ? 'n' : 's', v }; };
  poner(0, 1, '2.0'); poner(0, 2, 'META'); poner(0, 3, 'clave'); poner(1, 3, 'valor');
  const t = J.torneo, m = { ...t, jornada: J.jornada.numero, jornada_completa: J.jornada.completa ? 1 : 0, mesas_pendientes: J.jornada.mesas_pendientes, n_avisos: avisos.length, ...Object.fromEntries(t.criterios.map((c, i) => [`criterio${i + 1}`, c])), ...meta };
  META.forEach((k, i) => { poner(0, 4 + i, k); poner(1, 4 + i, m[k]); });
  for (const [nombre, [col, cab]] of Object.entries(BLOQUES)) { poner(col, 2, nombre); cab.forEach((k, i) => poner(col + i, 3, k)); }
  const filas = (bloque, lista) => lista.forEach((f, i) => BLOQUES[bloque][1].forEach((k, j) => poner(BLOQUES[bloque][0] + j, 4 + i, f[k])));
  filas('EQUIPOS', J.equipos.map((e) => ({ ...e, anulado: e.anulado ? 1 : 0 })));
  filas('PLANTILLAS', J.equipos.flatMap((e) => e.jugadores.map((p) => ({ equipo: e.id, ...p }))));
  filas('ENCUENTROS', J.encuentros.map((x) => ({ ...x, partidas_local: x.partidas[0], partidas_visitante: x.partidas[1], tantos_local: x.tantos[0], tantos_visitante: x.tantos[1], puntos_local: x.puntos[0], puntos_visitante: x.puntos[1] })));
  // siete filas por encuentro (los descansos no), aunque en el JSON la lista vaya vacía
  filas('MESAS', J.encuentros.filter((x) => x.visitante != null).flatMap((x) => Array.from({ length: 7 }, (_, i) => {
    const me = x.mesas[i] || { mesa: i + 1, estado: 'pendiente', ganador: null, tantos: [null, null], local: [], visitante: [] };
    const f = { ronda: x.ronda, local: x.local, mesa: me.mesa, estado: me.estado, ganador: me.ganador, tantos_local: me.tantos[0], tantos_visitante: me.tantos[1] };
    for (const lado of ['local', 'visitante']) me[lado].forEach((p, k) => { f[`${lado}${k + 1}_lic`] = p.lic; f[`${lado}${k + 1}_nombre`] = p.nombre; });
    return f;
  })));
  filas('CLASIFICACION_EQUIPOS', J.clasificacion_equipos);
  filas('CLASIFICACION_JUGADORES', J.clasificacion_jugadores);
  filas('AVISOS', avisos);
  return h;
}
// Lo que hace falta para escribirla en un .xlsx (pruebas/hacer_xlsx_equipos.py).
const valores = (h) => Object.fromEntries(Object.entries(h).map(([k, x]) => [k, x.v]));

module.exports = { campeonato, sumar, hoja, valores, celdaDe, lic, largo, EQUIPOS };
