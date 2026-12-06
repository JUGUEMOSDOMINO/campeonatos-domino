// Rutas del jugador (con su código en el cuerpo, nunca en la dirección): enviar y ver lo suyo.
import { LIMITES } from './limites.js';
import { rechazar, respuesta, leerJson, objeto } from './http.js';
import { esB64url16 } from './cripto.js';
import { autenticarCodigo, huellaDeRed, limitarRed, registrarUso } from './guardia.js';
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
  await registrarUso(c, torneo, sello, false);
  const { j, m, e, rec } = await loSuyo(c, torneo, jornada, sello, true);
  const ver = rec ? { version: e.version, sobre: JSON.parse(rec.sobre), marca: rec.marca, estado: rec.estado, motivo: rec.motivo, hora: rec.hora, reclamacion: true }
    : e ? { version: e.version, sobre: JSON.parse(e.sobre), marca: e.marca, estado: e.estado, motivo: e.motivo, hora: e.hora, reclamacion: false } : null;
  return respuesta(c, 200, { jornada: estadoJornada(j), sello, grupo: m?.grupo ?? null, mesa: m?.mesa ?? null, lado: m?.lado ?? null, envio: ver });
}

export async function enviar(c, torneo, jornada) {
  await huellaDeRed(c); await limitarRed(c);
  const p = validarEnvio(await leerJson(c.request, LIMITES.cuerpoMax));
  const sello = await autenticarCodigo(c, torneo, p.codigo);
  await registrarUso(c, torneo, sello, true);

  const { j, m, e } = await loSuyo(c, torneo, jornada, sello, false);
  if (!j) rechazar(409, 'jornada_no_abierta');
  if (j.cerrada) rechazar(409, 'jornada_cerrada');
  if (!m || m.grupo !== p.grupo || m.mesa !== p.mesa) rechazar(403, 'mesa_ajena');
  const vigente = e ? e.version : 0;
  if (p.version !== vigente) rechazar(409, 'version_vieja', { version_vigente: vigente });

  const ahora = c.ahora, db = c.db;
  const clave = [torneo, jornada, p.mesa, sello];
  const leer = db.prepare('SELECT version, estado, motivo FROM envios WHERE torneo = ?1 AND jornada = ?2 AND mesa = ?3 AND sello = ?4').bind(...clave);
  let lote, cambio = 0;
  if (!e) {          // primer envío: la fila no existe
    lote = [db.prepare(`INSERT INTO envios (torneo, jornada, mesa, sello, grupo, lado, sobre, marca, version, estado, motivo, hora)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, 'revision', 'falta_pareja', ?9) ON CONFLICT DO NOTHING`).bind(...clave, m.grupo, m.lado, p.sobre, p.marca, ahora),
      recalcular(db, torneo, jornada, m.grupo, m.mesa), leer];
  } else if (e.estado !== 'aceptado') {     // el nuevo sustituye al anterior
    lote = [db.prepare(`UPDATE envios SET sobre = ?5, marca = ?6, version = version + 1, hora = ?7, lado = ?8, estado = 'revision', motivo = 'falta_pareja'
      WHERE torneo = ?1 AND jornada = ?2 AND mesa = ?3 AND sello = ?4 AND version = ?9 AND estado <> 'aceptado'`).bind(...clave, p.sobre, p.marca, ahora, m.lado, vigente),
      recalcular(db, torneo, jornada, m.grupo, m.mesa), leer];
  } else {           // ya aceptado: el cambio es una reclamación en revisión; lo oficial no se toca
    lote = [db.prepare(`INSERT INTO reclamaciones (torneo, jornada, mesa, sello, grupo, sobre, marca, estado, motivo, hora)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 'revision', 'reclamacion', ?8
      WHERE EXISTS (SELECT 1 FROM envios WHERE torneo = ?1 AND jornada = ?2 AND mesa = ?3 AND sello = ?4 AND version = ?9 AND estado = 'aceptado')
      ON CONFLICT (torneo, jornada, mesa, sello) DO UPDATE SET sobre = excluded.sobre, marca = excluded.marca, estado = 'revision', motivo = 'reclamacion', hora = excluded.hora`)
      .bind(...clave, m.grupo, p.sobre, p.marca, ahora, vigente),
      db.prepare("UPDATE envios SET version = version + 1 WHERE torneo = ?1 AND jornada = ?2 AND mesa = ?3 AND sello = ?4 AND version = ?5 AND estado = 'aceptado'").bind(...clave, vigente), leer];
    cambio = 1;
  }
  const r = await db.batch(lote);
  if (r[0].meta.changes !== 1) {            // otro envío del mismo jugador se coló entre la lectura y la escritura
    const otra = await leer.first();
    rechazar(409, 'version_vieja', { version_vigente: otra ? otra.version : 0 });
  }
  const f = r[r.length - 1].results[0];
  return respuesta(c, 200, { version: f.version, estado: cambio ? 'revision' : f.estado, motivo: cambio ? 'reclamacion' : f.motivo, lado: m.lado });
}
