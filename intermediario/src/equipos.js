// Campeonato por equipos. Un equipo envía o mesa a mesa («mesas») o el acta entera de la ronda («actas»); las dos formas guardan lo mismo: una fila de `envios`
// por mesa y equipo, con el sello del asiento. Por eso coincidir, aceptar, cerrar y borrar son los de siempre (estados.js, admin.js, limpieza.js).
// Entra cualquiera de la plantilla, pero solo envía quien tiene puesto 1 en `entradas` (ahí `pareja` es el número de equipo).
import { LIMITES } from './limites.js';
import { rechazar, respuesta, leerJson, objeto } from './http.js';
import { esB64url16 } from './cripto.js';
import { autenticar, huellaDeRed, limitarRed, registrarRed } from './guardia.js';
import { validarSobre } from './jugador.js';
import { cuerpo, asegurarTorneo, ponerMesas } from './admin.js';
import { recalcular } from './estados.js';

const GRUPO = /^E[1-9][0-9]?$/, MESA = /^[1-7]$/, N = 7;
const mala = () => rechazar(400, 'peticion_invalida');
const esEntero = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const esEquipo = (n) => esEntero(n, 1, 99), esVersion = (n) => esEntero(n, 0, 1000000);
const situacion = (j) => (!j ? 'sin_abrir' : j.cerrada ? 'cerrada' : 'abierta');
const abrir = (f) => ({ ...f, sobre: JSON.parse(f.sobre) });

// ---------- quién entra ----------
async function entrar(c, torneo, v) {
  if (!esB64url16(v.clave) || (v.sello !== undefined && !esB64url16(v.sello))) mala();
  const cand = await autenticar(c, torneo, v.clave, v.sello ?? null);
  if (cand.length > 1) return { eleccion: cand.map((x) => ({ sello: x.sello, equipo: x.pareja, puede: x.puesto === 1 })) };
  const { sello, pareja: equipo, puesto } = cand[0];
  // La pantalla pregunta cada 30 s: la red se apunta como mucho una vez por hora, no en cada lectura.
  const visto = await c.db.prepare('SELECT 1 AS hay FROM redes WHERE torneo = ?1 AND sello = ?2 AND red = ?3 AND hora > ?4').bind(torneo, sello, c.red, c.ahora - LIMITES.horaMs).first();
  if (!visto) await registrarRed(c, torneo, sello);
  return { sello, equipo, puede: puesto === 1 };
}
// Para escribir: una sola persona, y de las que envían.
async function quienEnvia(c, torneo, v) {
  const p = await entrar(c, torneo, v);
  if (p.eleccion) rechazar(409, 'elegir_persona');
  if (!p.puede) rechazar(403, 'no_envia');
  return p;
}

// ---------- lo que ve un equipo ----------
// Del rival solo sale: que ya ha entregado la alineación; la alineación, si este equipo ha entregado la suya; y sus incidencias, si las 7 mesas coinciden.
// Lo que envió en una mesa que no coincide no sale nunca: el `motivo` de la fila propia ya dice que no coincide.
async function detalle(c, torneo, equipo, ronda) {
  const db = c.db;
  const [j, asientos, filas, alin] = (await db.batch([
    db.prepare('SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2').bind(torneo, ronda),
    db.prepare(`SELECT m.mesa, m.grupo, m.lado, m.sello, m.equipo FROM mesas m WHERE m.torneo = ?1 AND m.jornada = ?2 AND m.equipo IS NOT NULL
      AND m.grupo = (SELECT grupo FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND equipo = ?3 LIMIT 1) ORDER BY m.mesa`).bind(torneo, ronda, equipo),
    db.prepare(`SELECT mesa, lado, sello, sobre, marca, version, estado, motivo, hora, quien FROM envios WHERE torneo = ?1 AND jornada = ?2
      AND grupo = (SELECT grupo FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND equipo = ?3 LIMIT 1)`).bind(torneo, ronda, equipo),
    db.prepare('SELECT equipo, sobre, version, quien, hora FROM alineaciones WHERE torneo = ?1 AND jornada = ?2').bind(torneo, ronda),
  ])).map((r) => r.results);
  const mios = asientos.filter((a) => a.equipo === equipo), rival = asientos.find((a) => a.equipo !== equipo);
  const de = (sello) => filas.find((f) => f.sello === sello), sellosRival = new Set(asientos.filter((a) => a.equipo !== equipo).map((a) => a.sello));
  const delRival = (mesa) => filas.find((f) => f.mesa === mesa && sellosRival.has(f.sello) && f.estado !== 'descartado');
  let iguales = 0;
  const mesas = mios.map((a) => {
    const e = de(a.sello), r = delRival(a.mesa);
    if (e && r && e.estado !== 'descartado' && e.marca === r.marca) iguales++;
    // Lo aceptado es oficial y lo ven los dos; si lo escribió la Mesa (sello que no es de ningún asiento), manda sobre lo demás.
    const oficiales = filas.filter((f) => f.mesa === a.mesa && f.estado === 'aceptado');
    const o = oficiales.find((f) => !asientos.some((x) => x.sello === f.sello)) || oficiales[0];
    return { mesa: a.mesa, envio: e ? { version: e.version, sobre: JSON.parse(e.sobre), marca: e.marca, estado: e.estado, motivo: e.motivo, hora: e.hora, quien: e.quien } : null,
      oficial: o ? { sello: o.sello, sobre: JSON.parse(o.sobre), hora: o.hora } : null };
  });
  const mia = alin.find((x) => x.equipo === equipo), suya = rival && alin.find((x) => x.equipo === rival.equipo), final = iguales === N && delRival('7');
  const ver = (x) => ({ sobre: JSON.parse(x.sobre), version: x.version, hora: x.hora, de_la_mesa: x.quien === null });
  return { ronda, estado: situacion(j[0]), grupo: mios[0].grupo, lado: mios[0].lado, rival: rival ? rival.equipo : null, mesas,
    alineacion: mia ? ver(mia) : null, rival_alineacion: mia && suya ? ver(suya) : null, rival_alineada: !!suya,
    rival_acta: final ? { sello: final.sello, sobre: JSON.parse(final.sobre), hora: final.hora, quien: final.quien } : null };
}
async function loDelEquipo(c, torneo, p, pedida) {
  const [t, otros, r] = (await c.db.batch([
    c.db.prepare('SELECT forma FROM torneos WHERE id = ?1').bind(torneo),
    c.db.prepare('SELECT COUNT(*) AS n FROM entradas WHERE torneo = ?1 AND pareja = ?2 AND puesto = 2').bind(torneo, p.equipo),
    c.db.prepare(`SELECT DISTINCT m.jornada AS ronda, j.cerrada FROM mesas m JOIN jornadas j ON j.torneo = m.torneo AND j.jornada = m.jornada
      WHERE m.torneo = ?1 AND m.equipo = ?2 ORDER BY m.jornada`).bind(torneo, p.equipo),
  ])).map((x) => x.results);
  // La pedida; si no, la abierta más alta; si no hay ninguna abierta, la última.
  const mia = r.find((x) => x.ronda === pedida) || r.findLast((x) => !x.cerrada) || r[r.length - 1];
  return { forma: t[0]?.forma ?? null, sello: p.sello, equipo: p.equipo, puede: true, todos: otros[0].n === 0,
    rondas: r.map((x) => ({ ronda: x.ronda, estado: situacion(x) })), detalle: mia ? await detalle(c, torneo, p.equipo, mia.ronda) : null };
}

export async function leer(c, torneo) {
  await huellaDeRed(c); await limitarRed(c);
  const v = objeto(await leerJson(c.request, LIMITES.cuerpoMax), ['clave'], ['sello', 'ronda']);
  if (v.ronda !== undefined && !esEntero(v.ronda, 1, 99)) mala();
  const p = await entrar(c, torneo, v);
  if (p.eleccion) return respuesta(c, 200, p);
  if (!p.puede) return respuesta(c, 200, p);           // un jugador que no envía: sabe quién es y nada más. No es un fallo
  return respuesta(c, 200, await loDelEquipo(c, torneo, p, v.ronda));
}

// ---------- escribir ----------
// El tope del día cuenta solo lo que se escribe (un acta entera es una); leer no gasta. Va dentro de la misma sentencia que escribe.
const CABE = (sello, ahora) => `(SELECT COUNT(*) FROM usos WHERE torneo = ?1 AND sello = ${sello} AND hora > ${ahora} - ${LIMITES.ventanaMs}) < ${LIMITES.equipoEnviosDia}`;
const ABIERTA = 'EXISTS (SELECT 1 FROM jornadas WHERE torneo = ?1 AND jornada = ?2 AND cerrada = 0)';
// Se apunta solo si lo escrito está de verdad ahí (el sobre es nuevo en cada envío).
const apuntarUso = (c, tabla, torneo, sello, sobre) => c.db.prepare(`INSERT INTO usos (torneo, sello, hora) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM ${tabla} WHERE torneo = ?1 AND quien = ?2 AND hora = ?3 AND sobre = ?4)`).bind(torneo, sello, c.ahora, sobre);
async function exigirAbierta(c, torneo, ronda) {
  const j = situacion(await c.db.prepare('SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2').bind(torneo, ronda).first());
  if (j !== 'abierta') rechazar(409, j === 'cerrada' ? 'jornada_cerrada' : 'jornada_no_abierta');
}
const exigirCupo = async (c, torneo, sello) => {
  const u = await c.db.prepare('SELECT COUNT(*) AS n FROM usos WHERE torneo = ?1 AND sello = ?2 AND hora > ?3').bind(torneo, sello, c.ahora - LIMITES.ventanaMs).first();
  if (u.n >= LIMITES.equipoEnviosDia) rechazar(429, 'limite_diario');
};

function filasDe(v, claves) {
  if (typeof v.grupo !== 'string' || !GRUPO.test(v.grupo) || !Array.isArray(v.filas) || v.filas.length < 1 || v.filas.length > N) mala();
  const vistas = new Set();
  return v.filas.map((x) => {
    objeto(x, claves);
    if (typeof x.mesa !== 'string' || !MESA.test(x.mesa) || vistas.has(x.mesa) || !esVersion(x.version)) mala();
    if (!esB64url16(x.marca)) rechazar(422, 'marca_mal_formada');
    vistas.add(x.mesa);
    return { ...x, sobre: validarSobre(x.sobre) };
  });
}

// Se puede cambiar una mesa mientras no coincida ni la haya aceptado la Mesa. Si ya coincide, solo lo que no toca el resultado (las incidencias: misma marca).
// Lo que la Mesa descarta se puede volver a enviar solo si fue por suplantación.
const CAMBIABLE = (e, marca) => `(${e}.estado = 'revision' OR (${e}.estado = 'provisional' AND ${e}.marca = ${marca}) OR (${e}.estado = 'descartado' AND ${e}.motivo IN ('suplantado', 'lista_cambiada')))`;

// De 1 a 7 mesas de una vez, todas o ninguna. En «actas» el equipo tiene que quedar con las 7 enviadas, salvo las que ya haya decidido la Mesa.
export async function enviar(c, torneo, ronda) {
  await huellaDeRed(c); await limitarRed(c);
  const v = objeto(await leerJson(c.request, LIMITES.cuerpoMax), ['clave', 'grupo', 'filas'], ['sello']);
  const filas = filasDe(v, ['mesa', 'version', 'sobre', 'marca']);
  const p = await quienEnvia(c, torneo, v), db = c.db;
  await exigirAbierta(c, torneo, ronda);
  const [asientos, previas, t, decididas] = (await db.batch([
    db.prepare('SELECT mesa, grupo, lado, sello FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND equipo = ?3').bind(torneo, ronda, p.equipo),
    db.prepare('SELECT e.mesa, e.version, e.estado, e.motivo, e.marca FROM envios e JOIN mesas m ON m.torneo = e.torneo AND m.jornada = e.jornada AND m.grupo = e.grupo AND m.sello = e.sello WHERE m.torneo = ?1 AND m.jornada = ?2 AND m.equipo = ?3').bind(torneo, ronda, p.equipo),
    db.prepare('SELECT forma FROM torneos WHERE id = ?1').bind(torneo),
    db.prepare("SELECT mesa FROM envios WHERE torneo = ?1 AND jornada = ?2 AND grupo = ?3 AND estado = 'aceptado'").bind(torneo, ronda, v.grupo),
  ])).map((x) => x.results);
  if (!asientos.length || asientos[0].grupo !== v.grupo) rechazar(403, 'mesa_ajena');
  if (t[0].forma === 'actas' && new Set([...filas, ...previas, ...decididas].map((x) => x.mesa)).size < N) rechazar(422, 'acta_incompleta');
  for (const f of filas) {
    const e = previas.find((x) => x.mesa === f.mesa);
    if (decididas.some((x) => x.mesa === f.mesa) || (e && !(e.estado === 'revision' || (e.estado === 'provisional' && e.marca === f.marca) || (e.estado === 'descartado' && ['suplantado', 'lista_cambiada'].includes(e.motivo))))) rechazar(409, 'mesa_decidida', { mesa: f.mesa });
    if (f.version !== (e ? e.version : 0)) rechazar(409, 'version_vieja', { mesa: f.mesa });
    if (e && e.version >= LIMITES.equipoVersionesMax) rechazar(409, 'demasiados_cambios', { mesa: f.mesa });
  }
  const datos = filas.map((f) => ({ m: f.mesa, s: asientos.find((a) => a.mesa === f.mesa).sello, l: asientos[0].lado, o: f.sobre, k: f.marca, v: f.version }));
  const MALAS = `SELECT 1 FROM json_each(?4) q LEFT JOIN envios e ON e.torneo = ?1 AND e.jornada = ?2 AND e.grupo = ?3 AND e.mesa = json_extract(q.value, '$.m') AND e.sello = json_extract(q.value, '$.s')
    WHERE COALESCE(e.version, 0) <> json_extract(q.value, '$.v') OR (e.version IS NOT NULL AND NOT ${CAMBIABLE('e', "json_extract(q.value, '$.k')")})
      OR EXISTS (SELECT 1 FROM envios o WHERE o.torneo = ?1 AND o.jornada = ?2 AND o.grupo = ?3 AND o.mesa = json_extract(q.value, '$.m') AND o.estado = 'aceptado')`;
  const r = await db.batch([
    db.prepare(`INSERT INTO envios (torneo, jornada, grupo, mesa, sello, lado, sobre, marca, version, estado, motivo, hora, quien)
      SELECT ?1, ?2, ?3, json_extract(f.value, '$.m'), json_extract(f.value, '$.s'), json_extract(f.value, '$.l'), json_extract(f.value, '$.o'), json_extract(f.value, '$.k'), 1, 'revision', 'falta_pareja', ?5, ?6
      FROM json_each(?4) f WHERE ${ABIERTA} AND ${CABE('?6', '?5')} AND NOT EXISTS (${MALAS})
      ON CONFLICT (torneo, jornada, grupo, mesa, sello) DO UPDATE SET sobre = excluded.sobre, marca = excluded.marca, lado = excluded.lado, version = version + 1, estado = 'revision', motivo = 'falta_pareja', hora = excluded.hora, quien = excluded.quien`)
      .bind(torneo, ronda, v.grupo, JSON.stringify(datos), c.ahora, p.sello),
    apuntarUso(c, 'envios', torneo, p.sello, filas[0].sobre),
    ...filas.map((f) => recalcular(db, torneo, ronda, v.grupo, f.mesa)),
  ]);
  if (!r[0].meta.changes) { await exigirCupo(c, torneo, p.sello); await exigirAbierta(c, torneo, ronda); rechazar(409, 'version_vieja'); }
  return respuesta(c, 200, await loDelEquipo(c, torneo, p, ronda));
}

// La alineación de la ronda. La puede cambiar su equipo hasta que está también la del rival (antes nadie ha visto la del otro) y siempre que no la haya puesto la Mesa.
export async function alinear(c, torneo, ronda) {
  await huellaDeRed(c); await limitarRed(c);
  const v = objeto(await leerJson(c.request, LIMITES.cuerpoMax), ['clave', 'version', 'sobre'], ['sello']);
  if (!esVersion(v.version)) mala();
  const sobre = validarSobre(v.sobre), p = await quienEnvia(c, torneo, v), db = c.db;
  await exigirAbierta(c, torneo, ronda);
  const antes = await loDelEquipo(c, torneo, p, ronda);
  if (antes.forma !== 'actas') rechazar(409, 'sin_alineaciones');
  if (antes.detalle?.ronda !== ronda) rechazar(403, 'mesa_ajena');
  const DOS = `(SELECT COUNT(*) FROM alineaciones a WHERE a.torneo = ?1 AND a.jornada = ?2 AND a.equipo IN (?3, ?8)) = 2`;
  const r = await db.batch([
    db.prepare(`INSERT INTO alineaciones (torneo, jornada, equipo, sobre, version, quien, hora) SELECT ?1, ?2, ?3, ?4, 1, ?5, ?6
      WHERE ${ABIERTA} AND ${CABE('?5', '?6')} AND NOT ${DOS} AND ?7 = COALESCE((SELECT version FROM alineaciones WHERE torneo = ?1 AND jornada = ?2 AND equipo = ?3), 0)
      ON CONFLICT (torneo, jornada, equipo) DO UPDATE SET sobre = excluded.sobre, version = version + 1, quien = excluded.quien, hora = excluded.hora WHERE quien IS NOT NULL`)
      .bind(torneo, ronda, p.equipo, sobre, p.sello, c.ahora, v.version, antes.detalle.rival),
    apuntarUso(c, 'alineaciones', torneo, p.sello, sobre),
  ]);
  const d = await loDelEquipo(c, torneo, p, ronda);
  if (!r[0].meta.changes) {
    await exigirCupo(c, torneo, p.sello); await exigirAbierta(c, torneo, ronda);
    rechazar(409, d.detalle.alineacion && (d.detalle.rival_alineada || d.detalle.alineacion.de_la_mesa) ? 'alineacion_cerrada' : 'version_vieja');
  }
  return respuesta(c, 200, d);
}

// ---------- panel ----------
export async function verForma(c, torneo) {
  const [t, e] = (await c.db.batch([
    c.db.prepare('SELECT forma FROM torneos WHERE id = ?1').bind(torneo),
    c.db.prepare('SELECT sello, pareja AS equipo, puesto FROM entradas WHERE torneo = ?1 ORDER BY pareja, sello').bind(torneo),
  ])).map((x) => x.results);
  return respuesta(c, 200, { forma: t[0]?.forma ?? null, entradas: e.map((x) => ({ sello: x.sello, equipo: x.equipo, envia: x.puesto === 1 })) });
}
// La forma no cambia mientras haya una ronda abierta con algo enviado: mezclaría actas y mesas sueltas en la misma ronda.
export async function ponerForma(c, torneo) {
  const { forma } = await cuerpo(c, ['forma']);
  if (forma !== 'mesas' && forma !== 'actas') mala();
  const [, r] = await c.db.batch([
    asegurarTorneo(c, torneo),
    c.db.prepare(`UPDATE torneos SET forma = ?2 WHERE id = ?1 AND (forma IS NULL OR forma = ?2 OR NOT EXISTS (SELECT 1 FROM jornadas j WHERE j.torneo = ?1 AND j.cerrada = 0
      AND (EXISTS (SELECT 1 FROM envios e WHERE e.torneo = ?1 AND e.jornada = j.jornada) OR EXISTS (SELECT 1 FROM alineaciones a WHERE a.torneo = ?1 AND a.jornada = j.jornada))))`).bind(torneo, forma),
  ]);
  if (!r.meta.changes) rechazar(409, 'forma_en_uso');
  return respuesta(c, 200, { ok: true, forma });
}

// Los encuentros de una ronda: [{ grupo, local, visitante, i: [7 sellos], d: [7 sellos] }]. Abre la ronda (o corrige su lista si ya estaba).
export async function subirEncuentros(c, torneo, ronda) {
  const { encuentros } = await cuerpo(c, ['encuentros']);
  if (!Array.isArray(encuentros) || encuentros.length < 1 || encuentros.length > 49) mala();
  const filas = [], grupos = new Set(), equipos = new Set(), sellos = new Set();
  const nuevo = (s, x) => { if (s.has(x)) mala(); s.add(x); };
  for (const x of encuentros) {
    objeto(x, ['grupo', 'local', 'visitante', 'i', 'd']);
    if (typeof x.grupo !== 'string' || !GRUPO.test(x.grupo)) mala();
    nuevo(grupos, x.grupo);
    for (const [l, e] of [['i', x.local], ['d', x.visitante]]) {
      if (!esEquipo(e) || !Array.isArray(x[l]) || x[l].length !== N || !x[l].every(esB64url16)) mala();
      nuevo(equipos, e);
      x[l].forEach((s, k) => { nuevo(sellos, s); filas.push({ g: x.grupo, m: String(k + 1), l, s, e }); });
    }
  }
  const t = await c.db.prepare('SELECT forma FROM torneos WHERE id = ?1').bind(torneo).first();
  if (!t?.forma) rechazar(409, 'sin_forma');
  return ponerMesas(c, torneo, ronda, filas);
}

// Todo lo de una ronda de una vez, para el panel.
export async function verRonda(c, torneo, ronda) {
  const [j, m, e, a] = (await c.db.batch([
    c.db.prepare('SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2').bind(torneo, ronda),
    c.db.prepare('SELECT DISTINCT grupo, lado, equipo FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND equipo IS NOT NULL ORDER BY grupo, lado').bind(torneo, ronda),
    c.db.prepare('SELECT grupo, mesa, lado, sello, version, estado, motivo, hora, sobre, marca, quien FROM envios WHERE torneo = ?1 AND jornada = ?2 ORDER BY grupo, mesa, lado').bind(torneo, ronda),
    c.db.prepare('SELECT equipo, sobre, version, quien, hora FROM alineaciones WHERE torneo = ?1 AND jornada = ?2 ORDER BY equipo').bind(torneo, ronda),
  ])).map((x) => x.results);
  return respuesta(c, 200, { estado: situacion(j[0]), encuentros: m, envios: e.map(abrir), alineaciones: a.map(abrir) });
}

// La Mesa escribe de 1 a 7 mesas: quedan aceptadas en filas propias (un sello que no es de ningún asiento) y lo que enviaron los equipos se conserva, sin aceptar.
export async function escribir(c, torneo, ronda) {
  const v = await cuerpo(c, ['grupo', 'filas']);
  const filas = filasDe(v, ['mesa', 'version', 'sobre', 'marca', 'sello']), db = c.db, k = [torneo, ronda, v.grupo];
  if (!filas.every((f) => esB64url16(f.sello))) mala();
  const [existe, ajeno] = (await db.batch([
    db.prepare('SELECT COUNT(DISTINCT mesa) AS n FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND grupo = ?3').bind(...k),
    db.prepare('SELECT 1 FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND sello IN (SELECT value FROM json_each(?3))').bind(torneo, ronda, JSON.stringify(filas.map((f) => f.sello))),
  ])).map((x) => x.results);
  if (!existe[0].n) rechazar(404, 'no_encontrado');
  if (ajeno.length) mala();
  const datos = JSON.stringify(filas.map((f) => ({ m: f.mesa, s: f.sello, o: f.sobre, k: f.marca, v: f.version })));
  const VIEJA = `SELECT 1 FROM json_each(?4) q LEFT JOIN envios e ON e.torneo = ?1 AND e.jornada = ?2 AND e.grupo = ?3 AND e.mesa = json_extract(q.value, '$.m') AND e.sello = json_extract(q.value, '$.s')
    WHERE COALESCE(e.version, 0) <> json_extract(q.value, '$.v')`;
  const r = await db.batch([
    db.prepare(`INSERT INTO envios (torneo, jornada, grupo, mesa, sello, lado, sobre, marca, version, estado, motivo, hora)
      SELECT ?1, ?2, ?3, json_extract(f.value, '$.m'), json_extract(f.value, '$.s'), 'i', json_extract(f.value, '$.o'), json_extract(f.value, '$.k'), 1, 'aceptado', 'escrito_mesa', ?5
      FROM json_each(?4) f WHERE NOT EXISTS (${VIEJA})
      ON CONFLICT (torneo, jornada, grupo, mesa, sello) DO UPDATE SET sobre = excluded.sobre, marca = excluded.marca, version = version + 1, estado = 'aceptado', motivo = 'escrito_mesa', hora = excluded.hora`)
      .bind(...k, datos, c.ahora),
    db.prepare(`UPDATE envios SET estado = 'revision', motivo = 'falta_pareja', version = version + 1 WHERE torneo = ?1 AND jornada = ?2 AND grupo = ?3 AND estado = 'aceptado'
      AND EXISTS (SELECT 1 FROM envios w WHERE w.torneo = ?1 AND w.jornada = ?2 AND w.grupo = ?3 AND w.sello = ?5 AND w.sobre = ?6)
      AND mesa IN (SELECT json_extract(value, '$.m') FROM json_each(?4)) AND sello NOT IN (SELECT json_extract(value, '$.s') FROM json_each(?4))`).bind(...k, datos, filas[0].sello, filas[0].sobre),
    ...filas.map((f) => recalcular(db, torneo, ronda, v.grupo, f.mesa)),
  ]);
  if (!r[0].meta.changes) rechazar(409, 'cambiado');
  return respuesta(c, 200, { ok: true });
}

// La Mesa pone o corrige la alineación de un equipo, haya o no la del rival y aunque la ronda esté cerrada.
export async function escribirAlineacion(c, torneo, ronda) {
  const v = await cuerpo(c, ['equipo', 'version', 'sobre']);
  if (!esEquipo(v.equipo) || !esVersion(v.version)) mala();
  const sobre = validarSobre(v.sobre), k = [torneo, ronda, v.equipo];
  if (!await c.db.prepare('SELECT 1 AS hay FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND equipo = ?3').bind(...k).first()) rechazar(404, 'no_encontrado');
  const r = await c.db.prepare(`INSERT INTO alineaciones (torneo, jornada, equipo, sobre, version, quien, hora) SELECT ?1, ?2, ?3, ?4, 1, NULL, ?5
      WHERE ?6 = COALESCE((SELECT version FROM alineaciones WHERE torneo = ?1 AND jornada = ?2 AND equipo = ?3), 0)
      ON CONFLICT (torneo, jornada, equipo) DO UPDATE SET sobre = excluded.sobre, version = version + 1, quien = NULL, hora = excluded.hora`).bind(...k, sobre, c.ahora, v.version).run();
  if (!r.meta.changes) rechazar(409, 'cambiado');
  return respuesta(c, 200, { ok: true });
}
