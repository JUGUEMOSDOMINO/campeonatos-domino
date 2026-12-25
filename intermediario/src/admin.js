// Administración (el panel de la mesa de control, con token). Las claves de entrada llegan ya mezcladas con K_env y solo se guarda su huella.
import { LIMITES } from './limites.js';
import { rechazar, respuesta, leerJson, objeto } from './http.js';
import { esB64url16, huella } from './cripto.js';
import { autenticarAdmin, huellaDeRed, estaPausado } from './guardia.js';
import { recalcular, ESTADOS_DEL_ARBITRO } from './estados.js';
import { borrarTorneo } from './limpieza.js';

const GRUPO = /^[A-Z0-9]{1,4}$/, MESA = /^\d{1,3}$/, MOTIVO_DEL_SERVIDOR = 'lista_cambiada', VISTO_MAX = 1000000000;
const invalida = (extra) => rechazar(422, 'peticion_invalida', extra);

// El panel lleva sus propios contadores (clase 'a'): los fallos de los jugadores no lo bloquean, ni al revés.
export async function entrar(c) { await huellaDeRed(c, 'a'); await autenticarAdmin(c); }
export const cuerpo = (c, o, p) => leerJson(c.request, LIMITES.cuerpoAdminMax).then((v) => objeto(v, o, p));
export const asegurarTorneo = (c, t) => c.db.prepare('INSERT OR IGNORE INTO torneos (id, creado) VALUES (?1, ?2)').bind(t, c.ahora);
const ok = (c, extra = {}) => respuesta(c, 200, { ok: true, ...extra });

// ---------- lista de mesas ----------
function mesasDe(v) {
  const filas = [], vistos = new Set();
  if (!v.grupos || typeof v.grupos !== 'object' || Array.isArray(v.grupos)) invalida();
  for (const [g, ms] of Object.entries(v.grupos)) {
    if (!GRUPO.test(g) || !ms || typeof ms !== 'object' || Array.isArray(ms)) invalida();
    for (const [m, lados] of Object.entries(ms)) {
      if (!MESA.test(m) || !lados || typeof lados !== 'object' || Array.isArray(lados) || Object.keys(lados).sort().join() !== 'd,i') invalida();
      for (const l of ['i', 'd']) {
        const ss = lados[l];
        if (!Array.isArray(ss) || ss.length < 1 || ss.length > 2) invalida();
        for (const s of ss) {
          if (!esB64url16(s) || vistos.has(s)) invalida();
          vistos.add(s); filas.push({ g, m, l, s });
        }
      }
    }
  }
  if (!filas.length || filas.length > 1200) invalida();
  return filas;
}

export async function subirMesas(c, torneo, jornada) {
  return ponerMesas(c, torneo, jornada, mesasDe(await cuerpo(c, ['grupos'])));
}
// filas: [{ g, m, l, s, e }] (e = número de equipo, solo en el campeonato por equipos: ver equipos.js).
export async function ponerMesas(c, torneo, jornada, filas) {
  const j = await c.db.prepare('SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2').bind(torneo, jornada).first();
  if (j?.cerrada) rechazar(409, 'jornada_cerrada');
  const db = c.db, k = [torneo, jornada];
  const SIN_LISTA = 'NOT EXISTS (SELECT 1 FROM mesas m WHERE m.torneo = {t}.torneo AND m.jornada = {t}.jornada AND m.sello = {t}.sello AND m.grupo = {t}.grupo AND m.mesa = {t}.mesa)';
  await db.batch([
    asegurarTorneo(c, torneo),
    db.prepare('INSERT INTO jornadas (torneo, jornada, cerrada, actualizada) VALUES (?1, ?2, 0, ?3) ON CONFLICT (torneo, jornada) DO UPDATE SET actualizada = ?3').bind(...k, c.ahora),
    db.prepare('DELETE FROM mesas WHERE torneo = ?1 AND jornada = ?2').bind(...k),
    db.prepare(`INSERT INTO mesas (torneo, jornada, grupo, mesa, lado, sello, equipo)
      SELECT ?1, ?2, json_extract(value, '$.g'), json_extract(value, '$.m'), json_extract(value, '$.l'), json_extract(value, '$.s'), json_extract(value, '$.e') FROM json_each(?3)`).bind(...k, JSON.stringify(filas)),
    // Lo enviado desde una mesa que ya no existe se conserva, pero descartado. Lo ACEPTADO no se toca nunca (ni estado, ni lado): sigue siendo oficial,
    // y cualquier envío nuevo sobre ello va a reclamaciones, esté o no la lista restaurada.
    db.prepare(`UPDATE envios SET estado = 'descartado', motivo = 'lista_cambiada', version = version + 1 WHERE torneo = ?1 AND jornada = ?2 AND estado NOT IN ('descartado', 'aceptado') AND ${SIN_LISTA.replaceAll('{t}', 'envios')}`).bind(...k),
    db.prepare(`UPDATE reclamaciones SET estado = 'descartado', motivo = 'lista_cambiada' WHERE torneo = ?1 AND jornada = ?2 AND estado <> 'descartado' AND ${SIN_LISTA.replaceAll('{t}', 'reclamaciones')}`).bind(...k),
    // La versión sube en los dos casos para que un `visto` leído antes no valga (ver «Aceptar solo lo visto»). En el cambio de lado, solo si el lado cambia de verdad:
    // subir la misma lista no obliga a los jugadores a pedir «yo» otra vez.
    db.prepare(`UPDATE envios SET lado = (SELECT m.lado FROM mesas m WHERE m.torneo = envios.torneo AND m.jornada = envios.jornada AND m.sello = envios.sello), version = version + 1
      WHERE torneo = ?1 AND jornada = ?2 AND estado <> 'aceptado' AND NOT ${SIN_LISTA.replaceAll('{t}', 'envios')} AND lado IS NOT (SELECT m.lado FROM mesas m WHERE m.torneo = envios.torneo AND m.jornada = envios.jornada AND m.sello = envios.sello)`).bind(...k),
    recalcular(db, torneo, jornada),
  ]);
  return ok(c, { mesas: new Set(filas.map((f) => f.g + '|' + f.m)).size, sellos: filas.length });
}

// ---------- entradas (las cuatro últimas cifras de la licencia) ----------
// El panel manda la lista COMPLETA del campeonato: [{ sello, clave, pareja, puesto }]. `clave` = HMAC(K_env, "l|t|cuatro cifras")[0..16], calculada en el navegador:
// aquí no llegan ni la licencia ni sus cuatro cifras, y solo se guarda su huella con el PEPPER. Dos personas pueden compartir clave (las cuatro cifras).
// Sustituye todo lo anterior de ese campeonato en un solo lote; quien no está en la lista deja de poder entrar.
export async function subirEntradas(c, torneo) {
  const { entradas } = await cuerpo(c, ['entradas']);
  if (!Array.isArray(entradas) || entradas.length < 1 || entradas.length > 1200) invalida();
  const filas = [], vistos = new Set();
  for (const [i, x] of entradas.entries()) {
    objeto(x, ['sello', 'clave', 'pareja', 'puesto']);
    if (!esB64url16(x.sello) || !esB64url16(x.clave) || !Number.isInteger(x.pareja) || x.pareja < 1 || x.pareja > 9999 || (x.puesto !== 1 && x.puesto !== 2) || vistos.has(x.sello)) invalida({ posicion: i });
    vistos.add(x.sello);
    filas.push({ s: x.sello, h: await huella(c.env.PEPPER, 'l|' + torneo + '|' + x.clave), p: x.pareja, u: x.puesto });
  }
  await c.db.batch([
    asegurarTorneo(c, torneo),
    c.db.prepare('DELETE FROM entradas WHERE torneo = ?1').bind(torneo),
    c.db.prepare(`INSERT INTO entradas (torneo, sello, huella, pareja, puesto, creado)
      SELECT ?1, json_extract(value, '$.s'), json_extract(value, '$.h'), json_extract(value, '$.p'), json_extract(value, '$.u'), ?2 FROM json_each(?3)`).bind(torneo, c.ahora, JSON.stringify(filas)),
  ]);
  return respuesta(c, 200, { registradas: filas.length });
}

// Solo los sellos con entrada y cuándo se registró. Ni huellas ni nada que sirva para deducir las cifras de nadie.
export async function listarEntradas(c, torneo) {
  const r = await c.db.prepare('SELECT sello, creado FROM entradas WHERE torneo = ?1 ORDER BY pareja, puesto, sello').bind(torneo).all();
  return respuesta(c, 200, { entradas: r.results.map((f) => ({ sello: f.sello, creado: f.creado })) });
}

// ---------- envíos ----------
export async function listarEnvios(c, torneo, jornada) {
  const [j, e, r] = await c.db.batch([
    c.db.prepare('SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2').bind(torneo, jornada),
    c.db.prepare('SELECT grupo, mesa, lado, sello, version, estado, motivo, hora, sobre, marca, delegado FROM envios WHERE torneo = ?1 AND jornada = ?2 ORDER BY grupo, CAST(mesa AS INTEGER), lado, sello').bind(torneo, jornada),
    c.db.prepare('SELECT grupo, mesa, sello, estado, motivo, hora, sobre, marca FROM reclamaciones WHERE torneo = ?1 AND jornada = ?2 ORDER BY grupo, CAST(mesa AS INTEGER), sello').bind(torneo, jornada),
  ]);
  const abre = (f) => ({ ...f, sobre: JSON.parse(f.sobre) });
  const jr = j.results[0];
  return respuesta(c, 200, { jornada: !jr ? 'sin_abrir' : jr.cerrada ? 'cerrada' : 'abierta', envios: e.results.map(abre), reclamaciones: r.results.map(abre) });
}

// `visto` = la `version` del envío tal como la leyó el panel (GET /envios). Para ACEPTAR es obligatoria; para lo demás es opcional, pero si llega se comprueba igual.
// La comprobación va DENTRO de la sentencia que cambia el estado (`version = ?visto` en su WHERE), no en una lectura aparte: entre la lectura y la escritura
// no cabe otro envío del jugador. Si no coincide, la sentencia no toca nada y la respuesta es 409 «cambiado». La versión sube con cada cambio del envío
// (el jugador reenvía, cambia el árbitro, se sustituye una reclamación), así que no hay vuelta atrás que se pueda confundir con «no ha cambiado».
export async function cambiarEstado(c, torneo, jornada) {
  const v = await cuerpo(c, ['grupo', 'mesa', 'sello', 'estado'], ['motivo', 'reclamacion', 'visto']);
  if (typeof v.grupo !== 'string' || !GRUPO.test(v.grupo) || typeof v.mesa !== 'string' || !MESA.test(v.mesa) || !esB64url16(v.sello) || !ESTADOS_DEL_ARBITRO.includes(v.estado)) rechazar(400, 'peticion_invalida');
  if (v.motivo !== undefined && v.motivo !== null && (typeof v.motivo !== 'string' || v.motivo.length > 120)) rechazar(400, 'peticion_invalida');
  // «lista_cambiada» lo pone solo el servidor y significa «esto no es una decisión»: si el panel lo pudiera escribir, un descarte del árbitro se podría sustituir.
  if (v.motivo === MOTIVO_DEL_SERVIDOR) rechazar(400, 'peticion_invalida');
  if (v.reclamacion !== undefined && typeof v.reclamacion !== 'boolean') rechazar(400, 'peticion_invalida');
  if (v.visto !== undefined && (!Number.isInteger(v.visto) || v.visto < 0 || v.visto > VISTO_MAX)) rechazar(400, 'peticion_invalida');
  if (v.estado === 'aceptado' && v.visto === undefined) rechazar(400, 'falta_visto');
  const motivo = v.estado === 'revision' ? 'falta_pareja' : v.motivo ?? null, db = c.db, k = [torneo, jornada, v.grupo, v.mesa, v.sello], visto = v.visto ?? null;
  const mismaFila = 'torneo = ?1 AND jornada = ?2 AND grupo = ?3 AND mesa = ?4 AND sello = ?5';
  if (!await db.prepare('SELECT 1 AS hay FROM envios WHERE ' + mismaFila).bind(...k).first()) rechazar(404, 'no_encontrado');
  let lote, cas;       // cas: qué sentencia del lote lleva la comprobación de lo visto (su `meta.changes` dice si entró)
  if (v.reclamacion) {
    if (!await db.prepare('SELECT 1 AS hay FROM reclamaciones WHERE ' + mismaFila).bind(...k).first()) rechazar(404, 'no_encontrado');
    if (v.estado === 'aceptado') {          // la reclamación pasa a ser lo oficial
      const de = (col) => `(SELECT r.${col} FROM reclamaciones r WHERE r.torneo = envios.torneo AND r.jornada = envios.jornada AND r.grupo = envios.grupo AND r.mesa = envios.mesa AND r.sello = envios.sello)`;
      // La reclamación solo se borra si el envío ya lleva su contenido: si la comprobación de arriba no dejó entrar el cambio, la reclamación (que puede ser otra, más nueva) se queda.
      const YA_ES_OFICIAL = `EXISTS (SELECT 1 FROM envios e WHERE e.torneo = reclamaciones.torneo AND e.jornada = reclamaciones.jornada AND e.grupo = reclamaciones.grupo AND e.mesa = reclamaciones.mesa AND e.sello = reclamaciones.sello
        AND e.estado = 'aceptado' AND e.sobre = reclamaciones.sobre AND e.marca = reclamaciones.marca AND e.hora = reclamaciones.hora)`;
      lote = [db.prepare(`UPDATE envios SET sobre = ${de('sobre')}, marca = ${de('marca')}, hora = ${de('hora')}, estado = 'aceptado', motivo = ?6, version = version + 1 WHERE ${mismaFila} AND (?7 IS NULL OR version = ?7)`).bind(...k, motivo, visto),
        db.prepare(`DELETE FROM reclamaciones WHERE ${mismaFila} AND ${YA_ES_OFICIAL}`).bind(...k), recalcular(db, torneo, jornada, v.grupo, v.mesa)];
      cas = 0;
    } else if (v.estado === 'descartado') {
      const IGUAL = `EXISTS (SELECT 1 FROM envios e WHERE e.torneo = reclamaciones.torneo AND e.jornada = reclamaciones.jornada AND e.grupo = reclamaciones.grupo AND e.mesa = reclamaciones.mesa AND e.sello = reclamaciones.sello AND e.version = ?7)`;
      lote = [db.prepare(`UPDATE reclamaciones SET estado = 'descartado', motivo = ?6 WHERE ${mismaFila} AND (?7 IS NULL OR ${IGUAL})`).bind(...k, motivo, visto),
        db.prepare(`UPDATE envios SET version = version + 1 WHERE ${mismaFila} AND (?6 IS NULL OR version = ?6)`).bind(...k, visto)];
      cas = 1;
    } else rechazar(400, 'peticion_invalida');
  } else {
    lote = [db.prepare(`UPDATE envios SET estado = ?6, motivo = ?7, version = version + 1 WHERE ${mismaFila} AND (?8 IS NULL OR version = ?8)`).bind(...k, v.estado, motivo, visto), recalcular(db, torneo, jornada, v.grupo, v.mesa)];
    cas = 0;
  }
  const r = await db.batch(lote);
  if (v.visto !== undefined && r[cas].meta.changes !== 1) rechazar(409, 'cambiado');
  return ok(c);
}

// ---------- cierres, avisos, pausa y borrado ----------
// Reabrir una jornada de un campeonato cerrado deja el campeonato abierto (sin cerrado_en: ya no se borra a los 60 días) y la respuesta lo dice.
export async function cerrarJornada(c, torneo, jornada) {
  const { cerrada } = await cuerpo(c, ['cerrada']);
  if (typeof cerrada !== 'boolean') rechazar(400, 'peticion_invalida');
  const [r, t] = await c.db.batch([
    c.db.prepare('UPDATE jornadas SET cerrada = ?3, actualizada = ?4 WHERE torneo = ?1 AND jornada = ?2').bind(torneo, jornada, cerrada ? 1 : 0, c.ahora),
    c.db.prepare('UPDATE torneos SET cerrado_en = NULL WHERE id = ?1 AND cerrado_en IS NOT NULL AND ?3 = 0 AND EXISTS (SELECT 1 FROM jornadas WHERE torneo = ?1 AND jornada = ?2)').bind(torneo, jornada, cerrada ? 1 : 0),
  ]);
  if (!r.meta.changes) rechazar(404, 'no_encontrado');
  return ok(c, { campeonato_reabierto: t.meta.changes === 1 });
}

export async function cerrarCampeonato(c, torneo) {
  const { cerrado } = await cuerpo(c, ['cerrado']);
  if (typeof cerrado !== 'boolean') rechazar(400, 'peticion_invalida');
  const [r] = await c.db.batch([
    c.db.prepare('UPDATE torneos SET cerrado_en = ?2 WHERE id = ?1').bind(torneo, cerrado ? c.ahora : null),
    ...(cerrado ? [c.db.prepare('UPDATE jornadas SET cerrada = 1 WHERE torneo = ?1').bind(torneo)] : []),
  ]);
  if (!r.meta.changes) rechazar(404, 'no_encontrado');
  return ok(c);
}

// Estado del campeonato para el panel: solo cuentas y banderas, nada de personas. No crea nada.
export async function estado(c, torneo) {
  const [t, j, e] = await c.db.batch([
    c.db.prepare('SELECT cerrado_en FROM torneos WHERE id = ?1').bind(torneo),
    c.db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(cerrada), 0) AS c FROM jornadas WHERE torneo = ?1').bind(torneo),
    c.db.prepare('SELECT COUNT(*) AS n FROM entradas WHERE torneo = ?1').bind(torneo),
  ]);
  const fila = t.results[0], creado = !!fila, cerrado = creado && fila.cerrado_en !== null;
  return respuesta(c, 200, { creado, abierto: creado && !cerrado, cerrado, jornadas: j.results[0].n, jornadas_cerradas: j.results[0].c, licencias: e.results[0].n });
}

export async function avisos(c, torneo) {
  const r = await c.db.prepare('SELECT id, tipo, detalle, hora FROM avisos WHERE torneo = ?1 ORDER BY id DESC LIMIT 200').bind(torneo).all();
  return respuesta(c, 200, { pausada: await estaPausado(c, torneo), avisos: r.results });
}

export async function reanudar(c, torneo) {
  await cuerpo(c, []);
  await c.db.batch([asegurarTorneo(c, torneo), c.db.prepare('UPDATE torneos SET reanudado_en = ?2 WHERE id = ?1').bind(torneo, c.ahora)]);
  return ok(c);
}

export async function borrar(c, torneo) {
  await borrarTorneo(c.db, torneo);
  return ok(c);
}
