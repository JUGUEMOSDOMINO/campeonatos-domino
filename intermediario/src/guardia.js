// Quién puede pasar: límites por red, pausa del campeonato, clave de entrada (cuatro cifras de la licencia) y token de administración.
//
// Regla de oro: cada tope se aplica DENTRO del mismo lote de D1 (batch) que mira el código o el token. Un lote no se mezcla con otro, así que
// no hay hueco entre «comprobar el tope» y «apuntar el fallo»: con N peticiones a la vez no se miran más códigos que el tope.
//   - Si hay sitio (menos fallos apuntados que el tope), el intento se mira y, si la clave no vale, se apunta como fallo en ese mismo lote.
//     Contado con el propio intento, equivale a «se pasa del tope si, con él, hay más de N».
//   - Si no hay sitio, la clave ni se consulta (la consulta lleva el mismo «no hay sitio» dentro) y la respuesta (429 o 503) no dice nada de él.
//   - Una clave buena no deja fila; un intento rechazado por un tope tampoco (castigarlo más no sirve y alargaría el castigo de quien comparte red).
//   - Pausa del campeonato (60 fallos desde la última reanudación): solo pasan las redes admitidas (entrada válida en las últimas 24 h), y cada una puede
//     fallar 5 veces desde que empezó la pausa. Tope duro (120 fallos en 24 h, reanudar no lo levanta): no pasa nadie, ni con una clave buena.
// Ningún fallo revela qué claves existen: clave inexistente o de otro campeonato hacen exactamente el mismo trabajo
// (una HMAC y el mismo lote) y dan exactamente la misma respuesta.
import { LIMITES as L } from './limites.js';
import { Rechazo, rechazar } from './http.js';
import { huella, tokenValido } from './cripto.js';
import { prefijoRed, prefijoAmplio } from './red.js';

const tope = () => new Rechazo(429, 'demasiados_intentos');

// La red de la petición, como huella (con PEPPER): la IP en claro no se guarda ni se registra. Solo se usa CF-Connecting-IP (lo pone Cloudflare;
// X-Forwarded-For y similares los puede escribir cualquiera). La clase separa los contadores: 'r' jugadores, 'a' panel, 'p' consulta pública.
// Los jugadores llevan además su zona ancha (/48 IPv6, /24 IPv4).
export async function huellaDeRed(c, clase = 'r') {
  const ip = c.request.headers.get('CF-Connecting-IP');
  c.red = await huella(c.env.PEPPER, clase + '|' + prefijoRed(ip));
  c.zona = clase === 'r' ? await huella(c.env.PEPPER, 'z|' + prefijoAmplio(ip)) : null;
}

// Límite por minuto de Cloudflare: 600 por red en las rutas de jugador (LIMITE_RED) y 300 en /publico (LIMITE_PUBLICO, aparte). Es de MEJOR ESFUERZO: cuenta
// por ubicación y no es exacto. La garantía son los contadores de D1. Un rechazo de /publico no apunta nada en D1: no cuenta para ningún otro tope.
export async function limitarRed(c, limite = 'LIMITE_RED') {
  const r = await c.env[limite].limit({ key: c.red });
  if (!r.success) throw tope();
}

// ---- fragmentos de SQL (parámetros: ?1 red, ?2 zona, ?3 torneo, ?4 ahora, ?5 huella del código) ----
const n = (donde, ventana) => `(SELECT COUNT(*) FROM fallos WHERE ${donde} AND hora > ?4 - ${ventana})`;
// La red (o su zona) ya no tiene sitio.
const SIN_SITIO_RED = `(${n('red = ?1', L.horaMs)} >= ${L.fallosHora} OR ${n('red = ?1', L.ventanaMs)} >= ${L.fallosDia} OR ${n('zona = ?2', L.ventanaMs)} >= ${L.fallosZonaDia})`;
// Lo mismo para el token del panel, con sus topes propios y solo sus filas (red 'a|…'): los fallos de los jugadores no llegan aquí ni al revés.
const SIN_SITIO_ADMIN = `(${n('red = ?1', L.horaMs)} >= ${L.adminFallosHora} OR ${n('red = ?1', L.ventanaMs)} >= ${L.adminFallosDia})`;
// Fallos del campeonato desde que se reanudó por última vez (reanudar no borra nada: solo marca desde cuándo se cuenta la pausa).
const FALLOS_PAUSA_DONDE = `torneo = ?3 AND hora > MAX(?4 - ${L.ventanaMs}, COALESCE((SELECT reanudado_en FROM torneos WHERE id = ?3), 0))`;
const FALLOS_PAUSA = `(SELECT COUNT(*) FROM fallos WHERE ${FALLOS_PAUSA_DONDE})`;
// Tope duro: los fallos de las últimas 24 h, pase lo que pase con la reanudación. Vale para todos, también para las redes admitidas.
const TOPE_DURO = `((SELECT COUNT(*) FROM fallos WHERE torneo = ?3 AND hora > ?4 - ${L.ventanaMs}) >= ${L.topeDuroDia})`;
// La pausa empezó con el fallo número «globalDia» de los que cuentan para ella (orden de apuntado). Los fallos de esta red apuntados DESPUÉS de ese son
// los que ha hecho durante la pausa; los de antes no cuentan (ya pasaron por los topes por red).
const FALLOS_DE_MI_RED_EN_PAUSA = `(SELECT COUNT(*) FROM fallos WHERE ${FALLOS_PAUSA_DONDE} AND red = ?1
  AND rowid > COALESCE((SELECT rowid FROM fallos WHERE ${FALLOS_PAUSA_DONDE} ORDER BY rowid LIMIT 1 OFFSET ${L.globalDia - 1}), 0))`;
// En pausa (o en el tope duro) no se mira ningún código. Excepción de la pausa: una red que usó un código válido de este campeonato en las últimas 24 h,
// mientras no haya fallado ya «fallosRedEnPausa» veces desde que empezó la pausa.
const EN_PAUSA = `(${TOPE_DURO} OR (${FALLOS_PAUSA} >= ${L.globalDia} AND (
  NOT EXISTS (SELECT 1 FROM redes WHERE torneo = ?3 AND red = ?1 AND hora > ?4 - ${L.ventanaMs}) OR ${FALLOS_DE_MI_RED_EN_PAUSA} >= ${L.fallosRedEnPausa})))`;
// Entradas de este campeonato con esa huella (y, si el jugador eligió, ese sello). ?5 huella de la clave, ?6 sello elegido o NULL.
const ENTRADA = `entradas WHERE torneo = ?3 AND huella = ?5 AND (?6 IS NULL OR sello = ?6)`;
const HAY_ENTRADA = `EXISTS (SELECT 1 FROM ${ENTRADA})`;

// Lo que dice el panel: pausa por 60 fallos (desde la última reanudación) o tope duro de 120 en 24 h.
export async function estaPausado(c, torneo) {
  return (await c.db.prepare(`SELECT (${FALLOS_PAUSA} >= ${L.globalDia} OR ${TOPE_DURO}) AS p`).bind(null, null, torneo, c.ahora).first()).p === 1;
}

// Clave de entrada (las cuatro cifras de la licencia, ya mezcladas con K_env en el navegador) → las personas que le corresponden (o rechazo).
// Un solo lote: tope, consulta, fallo y aviso de pausa. Solo cuenta como fallo una clave que no es de nadie del campeonato (o un sello que no es de esa clave):
// acertar, aunque coincida con varias personas, no deja fila. Devuelve [{ sello, pareja, puesto }] (1 si entró, varias si hay que elegir).
export async function autenticar(c, torneo, clave, sello = null) {
  const h = await huella(c.env.PEPPER, 'l|' + torneo + '|' + clave);
  const p = [c.red, c.zona, torneo, c.ahora, h, sello];
  const [r] = await c.db.batch([
    c.db.prepare(`SELECT ${SIN_SITIO_RED} AS rojo, ${EN_PAUSA} AS pausa,
      (SELECT json_group_array(json_object('sello', sello, 'pareja', pareja, 'puesto', puesto)) FROM
        (SELECT sello, pareja, puesto FROM ${ENTRADA} AND NOT ${SIN_SITIO_RED} AND NOT ${EN_PAUSA} ORDER BY pareja, puesto, sello LIMIT 20)) AS candidatos`).bind(...p),
    c.db.prepare(`INSERT INTO fallos (red, zona, torneo, hora) SELECT ?1, ?2, ?3, ?4
      WHERE NOT ${HAY_ENTRADA} AND NOT ${SIN_SITIO_RED} AND NOT ${EN_PAUSA}`).bind(...p),
    // Aviso de pausa, una sola vez por pausa (desde la última reanudación).
    c.db.prepare(`INSERT INTO avisos (torneo, tipo, detalle, hora) SELECT ?3, 'pausa_codigos', '', ?4
      WHERE NOT ${HAY_ENTRADA} AND EXISTS (SELECT 1 FROM torneos WHERE id = ?3) AND ${FALLOS_PAUSA} >= ${L.globalDia}
        AND NOT EXISTS (SELECT 1 FROM avisos WHERE torneo = ?3 AND tipo = 'pausa_codigos'
          AND hora > MAX(?4 - ${L.ventanaMs}, COALESCE((SELECT reanudado_en FROM torneos WHERE id = ?3), 0)))`).bind(...p),
    // Aviso del tope duro, una vez cada 24 h.
    c.db.prepare(`INSERT INTO avisos (torneo, tipo, detalle, hora) SELECT ?3, 'tope_fallos_dia', '', ?4
      WHERE NOT ${HAY_ENTRADA} AND EXISTS (SELECT 1 FROM torneos WHERE id = ?3) AND ${TOPE_DURO}
        AND NOT EXISTS (SELECT 1 FROM avisos WHERE torneo = ?3 AND tipo = 'tope_fallos_dia' AND hora > ?4 - ${L.ventanaMs})`).bind(...p),
  ]);
  const f = r.results[0];
  if (f.rojo) throw tope();
  if (f.pausa) rechazar(503, 'entrada_en_pausa');
  const candidatos = JSON.parse(f.candidatos);
  if (!candidatos.length) rechazar(401, 'licencia_no_valida');
  return candidatos;
}

// Token del panel: contador propio (red 'a|…', sin zona, torneo '') y topes propios (adminFallosHora/Dia). La comparación del token se hace antes, sin tocar la base de datos.
export async function autenticarAdmin(c) {
  const m = /^Bearer (\S{1,200})$/.exec(c.request.headers.get('Authorization') || '');
  const bueno = (await tokenValido(m ? m[1] : '', c.env.HUELLA_TOKEN_ADMIN)) && !!m;     // siempre se calcula, haya o no cabecera
  const p = [c.red, null, '', c.ahora];
  const [r] = await c.db.batch([
    c.db.prepare(`SELECT ${SIN_SITIO_ADMIN} AS rojo`).bind(...p),
    c.db.prepare(`INSERT INTO fallos (red, zona, torneo, hora) SELECT ?1, NULL, '', ?4 WHERE ?5 = 0 AND NOT ${SIN_SITIO_ADMIN}`).bind(...p, bueno ? 1 : 0),
  ]);
  if (r.results[0].rojo) throw tope();
  if (!bueno) rechazar(401, 'token_no_valido');
}

// Un uso con código válido: desde qué redes se usa, y aviso si son más de 3 en 24 h. (Los envíos aceptados se apuntan en jugador.js, junto con la escritura.)
export async function registrarRed(c, torneo, sello) {
  const d = c.ahora - L.ventanaMs;
  await c.db.batch([
    c.db.prepare('INSERT INTO redes (torneo, sello, red, hora) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (torneo, sello, red) DO UPDATE SET hora = excluded.hora').bind(torneo, sello, c.red, c.ahora),
    c.db.prepare(`INSERT INTO avisos (torneo, tipo, detalle, hora)
      SELECT ?1, 'codigo_varias_redes', ?2, ?3
      WHERE (SELECT COUNT(*) FROM redes WHERE torneo = ?1 AND sello = ?2 AND hora > ?4) > ?5
        AND NOT EXISTS (SELECT 1 FROM avisos WHERE torneo = ?1 AND tipo = 'codigo_varias_redes' AND detalle = ?2 AND hora > ?4)`).bind(torneo, sello, c.ahora, d, L.redesPorCodigo),
  ]);
}
