// Rutas del jugador (con su código en el cuerpo, nunca en la dirección): enviar y ver lo suyo.
import { LIMITES } from './limites.js';
import { rechazar, respuesta, leerJson, objeto } from './http.js';
import { esB64url16 } from './cripto.js';
import { autenticarCodigo, huellaDeRed, limitarRed, registrarRed } from './guardia.js';
import { recalcular } from './estados.js';

const GRUPO = /^[A-Z0-9]{1,4}$/, MESA = /^\d{1,3}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

function validarSobre(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) rechazar(422, 'sobre_mal_formado');
  const ks = Object.keys(s);
  if (ks.length !== 3 || !['v', 'iv', 'ct'].every((k) => ks.includes(k)) || s.v !== 1 || typeof s.iv !== 'string' || typeof s.ct !== 'string') rechazar(422, 'sobre_mal_formado');
  const texto = JSON.stringify({ v: 1, iv: s.iv, ct: s.ct });
  if (new TextEncoder().encode(texto).length > LIMITES.sobreMax) rechazar(413, 'sobre_grande');
  // AES-GCM: IV de 12 bytes (16 caracteres) y texto cifrado de al menos 17 bytes (etiqueta de 16 + 1).
  if (!/^[A-Za-z0-9+/]{16}$/.test(s.iv) || !B64.test(s.ct) || s.ct.length % 4 !== 0 || s.ct.length < 24) rechazar(422, 'sobre_mal_formado');
  return texto;
}

function validarEnvio(v) {
  objeto(v, ['codigo', 'grupo', 'mesa', 'version', 'sobre', 'marca']);
  if (typeof v.codigo !== 'string' || v.codigo.length < 1 || v.codigo.length > 20) rechazar(400, 'peticion_invalida');
  if (typeof v.grupo !== 'string' || !GRUPO.test(v.grupo) || typeof v.mesa !== 'string' || !MESA.test(v.mesa)) rechazar(400, 'peticion_invalida');
  if (!Number.isInteger(v.version) || v.version < 0 || v.version > 1000000) rechazar(400, 'peticion_invalida');
  const sobre = validarSobre(v.sobre);
  if (!esB64url16(v.marca)) rechazar(422, 'marca_mal_formada');
  return { codigo: v.codigo, grupo: v.grupo, mesa: v.mesa, version: v.version, sobre, marca: v.marca };
}

const estadoJornada = (j) => (!j ? 'sin_abrir' : j.cerrada ? 'cerrada' : 'abierta');

// Lo de este sello en esta jornada: la jornada, su mesa según la lista y su envío (y su reclamación) en esa mesa.
const SELECT_JORNADA = 'SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2';
const SELECT_MESA = 'SELECT grupo, mesa, lado FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND sello = ?3';
const EN_SU_MESA = 'JOIN mesas m ON m.torneo = x.torneo AND m.jornada = x.jornada AND m.sello = x.sello AND m.grupo = x.grupo AND m.mesa = x.mesa WHERE x.torneo = ?1 AND x.jornada = ?2 AND x.sello = ?3';
const SELECT_ENVIO = `SELECT x.version, x.sobre, x.marca, x.estado, x.motivo, x.hora FROM envios x ${EN_SU_MESA}`;
const SELECT_RECLAMACION = `SELECT x.sobre, x.marca, x.estado, x.motivo, x.hora FROM reclamaciones x ${EN_SU_MESA}`;

async function loSuyo(c, torneo, jornada, sello, conReclamacion) {
  const q = [c.db.prepare(SELECT_JORNADA).bind(torneo, jornada), c.db.prepare(SELECT_MESA).bind(torneo, jornada, sello), c.db.prepare(SELECT_ENVIO).bind(torneo, jornada, sello)];
  if (conReclamacion) q.push(c.db.prepare(SELECT_RECLAMACION).bind(torneo, jornada, sello));
  const r = await c.db.batch(q);
  return { j: r[0].results[0] ?? null, m: r[1].results[0] ?? null, e: r[2].results[0] ?? null, rec: conReclamacion ? r[3].results[0] ?? null : null };
}

export async function yo(c, torneo, jornada) {
  await huellaDeRed(c); await limitarRed(c);
  const { codigo } = objeto(await leerJson(c.request, LIMITES.cuerpoMax), ['codigo']);
  if (typeof codigo !== 'string' || codigo.length < 1 || codigo.length > 20) rechazar(400, 'peticion_invalida');
  const sello = await autenticarCodigo(c, torneo, codigo);
  await registrarRed(c, torneo, sello);
  const { j, m, e, rec } = await loSuyo(c, torneo, jornada, sello, true);
  const ver = rec ? { version: e.version, sobre: JSON.parse(rec.sobre), marca: rec.marca, estado: rec.estado, motivo: rec.motivo, hora: rec.hora, reclamacion: true }
    : e ? { version: e.version, sobre: JSON.parse(e.sobre), marca: e.marca, estado: e.estado, motivo: e.motivo, hora: e.hora, reclamacion: false } : null;
  return respuesta(c, 200, { jornada: estadoJornada(j), sello, grupo: m?.grupo ?? null, mesa: m?.mesa ?? null, lado: m?.lado ?? null, envio: ver });
}

// Un envío «oficial» no se pisa: si el árbitro lo aceptó, o lo descartó él (con su motivo), el nuevo envío del jugador va a reclamaciones y lo decide el árbitro.
// Descartado por «lista_cambiada» (lo hizo el servidor al cambiar la lista de mesas; solo a envíos aún no aceptados, y el panel no puede escribir ese motivo)
// no es una decisión: el nuevo envío lo sustituye.
const OFICIAL = "(estado = 'aceptado' OR (estado = 'descartado' AND COALESCE(motivo, '') <> 'lista_cambiada'))";
const esOficial = (e) => e.estado === 'aceptado' || (e.estado === 'descartado' && e.motivo !== 'lista_cambiada');

export async function enviar(c, torneo, jornada) {
  await huellaDeRed(c); await limitarRed(c);
  const p = validarEnvio(await leerJson(c.request, LIMITES.cuerpoMax));
  const sello = await autenticarCodigo(c, torneo, p.codigo);
  await registrarRed(c, torneo, sello);

  const { j, m, e } = await loSuyo(c, torneo, jornada, sello, false);
  if (!j) rechazar(409, 'jornada_no_abierta');
  if (j.cerrada) rechazar(409, 'jornada_cerrada');
  if (!m || m.grupo !== p.grupo || m.mesa !== p.mesa) rechazar(403, 'mesa_ajena');
  const vigente = e ? e.version : 0;
  if (p.version !== vigente) rechazar(409, 'version_vieja', { version_vigente: vigente });

  // Una sola escritura por lote (la primera sentencia), con el tope de 20 al día DENTRO: si no cabe, no se escribe nada. El uso se apunta solo si lo
  // escrito está de verdad ahí (el sobre es nuevo en cada envío): un envío rechazado después de entrar no cuenta.
  const db = c.db, ahora = c.ahora;
  const clave = [torneo, jornada, m.grupo, p.mesa, sello];                       // ?1 a ?5
  const DONDE = 'torneo = ?1 AND jornada = ?2 AND grupo = ?3 AND mesa = ?4 AND sello = ?5';
  const CUPO = `(SELECT COUNT(*) FROM usos WHERE torneo = ?1 AND sello = ?5 AND hora > ?9 - ${LIMITES.ventanaMs}) < ${LIMITES.enviosDia}`;
  const args = [...clave, m.lado, p.sobre, p.marca, ahora, vigente];             // ?6 lado, ?7 sobre, ?8 marca, ?9 ahora, ?10 versión vigente
  const hasta9 = args.slice(0, 9);                                              // las sentencias que no usan ?10 no pueden recibirlo
  const apunta = (tabla) => db.prepare(`INSERT INTO usos (torneo, sello, hora) SELECT ?1, ?5, ?9 WHERE EXISTS (SELECT 1 FROM ${tabla} WHERE ${DONDE} AND sobre = ?7 AND hora = ?9)`).bind(...hasta9);
  const leer = db.prepare(`SELECT version, estado, motivo FROM envios WHERE ${DONDE}`).bind(...clave);
  const usos = db.prepare('SELECT COUNT(*) AS n FROM usos WHERE torneo = ?1 AND sello = ?2 AND hora > ?3').bind(torneo, sello, ahora - LIMITES.ventanaMs);
  let lote, cambio = false;
  if (!e) {          // primer envío: la fila no existe
    lote = [db.prepare(`INSERT INTO envios (torneo, jornada, grupo, mesa, sello, lado, sobre, marca, version, estado, motivo, hora)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, 'revision', 'falta_pareja', ?9 WHERE ${CUPO} ON CONFLICT DO NOTHING`).bind(...hasta9),
      apunta('envios'), recalcular(db, torneo, jornada, m.grupo, m.mesa)];
  } else if (!esOficial(e)) {     // el nuevo sustituye al anterior
    lote = [db.prepare(`UPDATE envios SET sobre = ?7, marca = ?8, version = version + 1, hora = ?9, lado = ?6, estado = 'revision', motivo = 'falta_pareja'
      WHERE ${DONDE} AND version = ?10 AND NOT ${OFICIAL} AND ${CUPO}`).bind(...args),
      apunta('envios'), recalcular(db, torneo, jornada, m.grupo, m.mesa)];
  } else {           // oficial (aceptado o descartado por el árbitro): el cambio es una reclamación en revisión; lo oficial no se toca
    const SIGUE = `EXISTS (SELECT 1 FROM envios WHERE ${DONDE} AND version = ?10 AND ${OFICIAL}) AND ${CUPO}`;
    lote = [db.prepare(`INSERT INTO reclamaciones (torneo, jornada, grupo, mesa, sello, sobre, marca, estado, motivo, hora)
      SELECT ?1, ?2, ?3, ?4, ?5, ?7, ?8, 'revision', 'reclamacion', ?9 WHERE ${SIGUE}
      ON CONFLICT (torneo, jornada, grupo, mesa, sello) DO UPDATE SET sobre = excluded.sobre, marca = excluded.marca, estado = 'revision', motivo = 'reclamacion', hora = excluded.hora`).bind(...args),
      db.prepare(`UPDATE envios SET version = version + 1 WHERE ${DONDE} AND version = ?10 AND ${OFICIAL} AND ${CUPO}`).bind(...args),
      apunta('reclamaciones')];
    cambio = true;
  }
  const r = await db.batch([...lote, leer, usos]);
  if (r[0].meta.changes !== 1) {            // otro envío del mismo jugador se coló entre la lectura y la escritura, o ya no cabe en el día
    if (r[r.length - 1].results[0].n >= LIMITES.enviosDia) rechazar(429, 'limite_diario');
    const otra = r[r.length - 2].results[0];
    rechazar(409, 'version_vieja', { version_vigente: otra ? otra.version : 0 });
  }
  const f = r[r.length - 2].results[0];
  return respuesta(c, 200, { version: f.version, estado: cambio ? 'revision' : f.estado, motivo: cambio ? 'reclamacion' : f.motivo, lado: m.lado });
}
