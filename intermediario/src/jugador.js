// Rutas del jugador (con su clave de entrada en el cuerpo, nunca en la dirección): enviar y ver lo suyo.
// La clave la calcula el navegador con K_env a partir de las cuatro últimas cifras de la licencia: aquí nunca llegan esas cifras.
import { LIMITES } from './limites.js';
import { rechazar, respuesta, leerJson, objeto } from './http.js';
import { esB64url16 } from './cripto.js';
import { autenticar, huellaDeRed, limitarRed, registrarRed } from './guardia.js';
import { recalcular } from './estados.js';

const GRUPO = /^[A-Z0-9]{1,4}$/, MESA = /^\d{1,3}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

export function validarSobre(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) rechazar(422, 'sobre_mal_formado');
  const ks = Object.keys(s);
  if (ks.length !== 3 || !['v', 'iv', 'ct'].every((k) => ks.includes(k)) || s.v !== 1 || typeof s.iv !== 'string' || typeof s.ct !== 'string') rechazar(422, 'sobre_mal_formado');
  const texto = JSON.stringify({ v: 1, iv: s.iv, ct: s.ct });
  if (new TextEncoder().encode(texto).length > LIMITES.sobreMax) rechazar(413, 'sobre_grande');
  // AES-GCM: IV de 12 bytes (16 caracteres) y texto cifrado de al menos 17 bytes (etiqueta de 16 + 1).
  if (!/^[A-Za-z0-9+/]{16}$/.test(s.iv) || !B64.test(s.ct) || s.ct.length % 4 !== 0 || s.ct.length < 24) rechazar(422, 'sobre_mal_formado');
  return texto;
}

const entrada = (v) => {
  if (!esB64url16(v.clave) || (v.sello !== undefined && !esB64url16(v.sello))) rechazar(400, 'peticion_invalida');
  return { clave: v.clave, sello: v.sello ?? null };
};

function validarEnvio(v) {
  objeto(v, ['clave', 'grupo', 'mesa', 'version', 'sobre', 'marca'], ['sello', 'delegado']);
  const e = entrada(v);
  if (typeof v.grupo !== 'string' || !GRUPO.test(v.grupo) || typeof v.mesa !== 'string' || !MESA.test(v.mesa)) rechazar(400, 'peticion_invalida');
  if (!Number.isInteger(v.version) || v.version < 0 || v.version > 1000000) rechazar(400, 'peticion_invalida');
  if (v.delegado !== undefined && typeof v.delegado !== 'boolean') rechazar(400, 'peticion_invalida');
  const sobre = validarSobre(v.sobre);
  if (!esB64url16(v.marca)) rechazar(422, 'marca_mal_formada');
  return { ...e, grupo: v.grupo, mesa: v.mesa, version: v.version, sobre, marca: v.marca, delegado: v.delegado === true ? 1 : 0 };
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

// Quién es: una persona (entra) o varias que comparten las cuatro cifras (la pantalla pregunta). Elegir no autentica nada: el sello elegido tiene que ser de esa clave.
async function quien(c, torneo, e) {
  const cand = await autenticar(c, torneo, e.clave, e.sello);
  return cand.length === 1 ? { sello: cand[0].sello } : { eleccion: cand };
}

export async function yo(c, torneo, jornada) {
  await huellaDeRed(c); await limitarRed(c);
  const e0 = entrada(objeto(await leerJson(c.request, LIMITES.cuerpoMax), ['clave'], ['sello']));
  const q = await quien(c, torneo, e0);
  if (q.eleccion) {      // sin sello elegido y con varias coincidencias: su mesa de esta jornada (si juegan) y nada más. No es un fallo ni un uso.
    const mesas = await c.db.prepare('SELECT sello, grupo, mesa FROM mesas WHERE torneo = ?1 AND jornada = ?2 AND sello IN (SELECT value FROM json_each(?3))')
      .bind(torneo, jornada, JSON.stringify(q.eleccion.map((x) => x.sello))).all();
    const donde = new Map(mesas.results.map((f) => [f.sello, f]));
    return respuesta(c, 200, { eleccion: q.eleccion.map((x) => ({ sello: x.sello, pareja: x.pareja, puesto: x.puesto, grupo: donde.get(x.sello)?.grupo ?? null, mesa: donde.get(x.sello)?.mesa ?? null })) });
  }
  const sello = q.sello;
  await registrarRed(c, torneo, sello);
  const { j, m, e } = await loSuyo(c, torneo, jornada, sello, false);
  const ver = e ? { version: e.version, sobre: JSON.parse(e.sobre), marca: e.marca, estado: e.estado, motivo: e.motivo, hora: e.hora } : null;
  return respuesta(c, 200, { jornada: estadoJornada(j), sello, grupo: m?.grupo ?? null, mesa: m?.mesa ?? null, lado: m?.lado ?? null, envio: ver });
}

// Cada persona envía UNA vez por mesa y no corrige: su compañero o la otra pareja pueden enviar hasta que se cierre la jornada. Lo único que se sustituye es un envío
// descartado por «lista_cambiada» (lo hizo el servidor al cambiar la lista de mesas; no es una decisión) o por «suplantado» (la Mesa descartó un envío hecho en
// nombre de otro: quien ha sido suplantado tiene que poder enviar el suyo). Con cualquier otro motivo, un envío descartado por el árbitro tampoco se repite.
// Las reclamaciones que ya había quedan en su tabla para que el panel las resuelva, pero ya no se crean.
const SE_PUEDE_SUSTITUIR = (e) => e.estado === 'descartado' && (e.motivo === 'lista_cambiada' || e.motivo === 'suplantado');

export async function enviar(c, torneo, jornada) {
  await huellaDeRed(c); await limitarRed(c);
  const p = validarEnvio(await leerJson(c.request, LIMITES.cuerpoMax));
  const q = await quien(c, torneo, p);
  if (q.eleccion) rechazar(409, 'elegir_persona');       // varias comparten las cuatro cifras y no ha elegido: no es un fallo
  const sello = q.sello;
  await registrarRed(c, torneo, sello);

  const { j, m, e } = await loSuyo(c, torneo, jornada, sello, false);
  if (!j) rechazar(409, 'jornada_no_abierta');
  if (j.cerrada) rechazar(409, 'jornada_cerrada');
  if (!m || m.grupo !== p.grupo || m.mesa !== p.mesa) rechazar(403, 'mesa_ajena');
  if (e && !SE_PUEDE_SUSTITUIR(e)) rechazar(409, 'ya_enviado');
  const vigente = e ? e.version : 0;
  if (p.version !== vigente) rechazar(409, 'version_vieja', { version_vigente: vigente });

  // Una sola escritura por lote (la primera sentencia), con el tope de envíos al día DENTRO: si no cabe, no se escribe nada. El uso se apunta solo si lo
  // escrito está de verdad ahí (el sobre es nuevo en cada envío): un envío rechazado después de entrar no cuenta.
  const db = c.db, ahora = c.ahora;
  const clave = [torneo, jornada, m.grupo, p.mesa, sello];                       // ?1 a ?5
  const DONDE = 'torneo = ?1 AND jornada = ?2 AND grupo = ?3 AND mesa = ?4 AND sello = ?5';
  const CUPO = `(SELECT COUNT(*) FROM usos WHERE torneo = ?1 AND sello = ?5 AND hora > ?9 - ${LIMITES.ventanaMs}) < ${LIMITES.enviosDia}`;
  const args = [...clave, m.lado, p.sobre, p.marca, ahora, vigente, p.delegado];  // ?6 lado, ?7 sobre, ?8 marca, ?9 ahora, ?10 versión vigente, ?11 delegado
  const hasta9 = args.slice(0, 9);                                              // las sentencias que no usan ?10 ni ?11 no pueden recibirlos
  const apunta = db.prepare(`INSERT INTO usos (torneo, sello, hora) SELECT ?1, ?5, ?9 WHERE EXISTS (SELECT 1 FROM envios WHERE ${DONDE} AND sobre = ?7 AND hora = ?9)`).bind(...hasta9);
  const leer = db.prepare(`SELECT version, estado, motivo FROM envios WHERE ${DONDE}`).bind(...clave);
  const usos = db.prepare('SELECT COUNT(*) AS n FROM usos WHERE torneo = ?1 AND sello = ?2 AND hora > ?3').bind(torneo, sello, ahora - LIMITES.ventanaMs);
  const escribir = e
    ? db.prepare(`UPDATE envios SET sobre = ?7, marca = ?8, version = version + 1, hora = ?9, lado = ?6, delegado = ?11, estado = 'revision', motivo = 'falta_pareja'
        WHERE ${DONDE} AND version = ?10 AND estado = 'descartado' AND motivo IN ('lista_cambiada', 'suplantado') AND ${CUPO}`).bind(...args)
    : db.prepare(`INSERT INTO envios (torneo, jornada, grupo, mesa, sello, lado, sobre, marca, version, estado, motivo, hora, delegado)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, 'revision', 'falta_pareja', ?9, ?11 WHERE ${CUPO} ON CONFLICT DO NOTHING`).bind(...args);
  const r = await db.batch([escribir, apunta, recalcular(db, torneo, jornada, m.grupo, m.mesa), leer, usos]);
  if (r[0].meta.changes !== 1) {            // otro envío de la misma persona se coló entre la lectura y la escritura, o ya no cabe en el día
    if (r[r.length - 1].results[0].n >= LIMITES.enviosDia) rechazar(429, 'limite_diario');
    rechazar(409, r[r.length - 2].results[0] ? 'ya_enviado' : 'version_vieja', { version_vigente: r[r.length - 2].results[0]?.version ?? 0 });
  }
  const f = r[r.length - 2].results[0];
  return respuesta(c, 200, { version: f.version, estado: f.estado, motivo: f.motivo, lado: m.lado });
}
