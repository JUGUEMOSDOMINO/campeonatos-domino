// Quién puede pasar: límites por red, bloqueos, pausa del campeonato, código de envío y token de administración.
// Ningún fallo revela qué códigos existen: código inexistente, revocado o de otro campeonato hacen exactamente el mismo trabajo
// (una HMAC, una búsqueda y el mismo registro del fallo) y dan exactamente la misma respuesta.
import { LIMITES } from './limites.js';
import { Rechazo, rechazar } from './http.js';
import { huella, tokenValido } from './cripto.js';
import { forma } from './codigo.js';
import { prefijoRed } from './red.js';

const tope = () => new Rechazo(429, 'demasiados_intentos');

// La red de la petición, como huella (con PEPPER): la IP en claro no se guarda ni se registra.
export async function huellaDeRed(c) {
  c.red = await huella(c.env.PEPPER, 'r|' + prefijoRed(c.request.headers.get('CF-Connecting-IP')));
}

// 10 intentos por minuto y red (límite de Cloudflare).
export async function limitarRed(c) {
  const r = await c.env.LIMITE_RED.limit({ key: c.red });
  if (!r.success) throw tope();
}

async function comprobarBloqueo(c) {
  const b = await c.db.prepare('SELECT hasta FROM bloqueos WHERE red = ?1 AND hasta > ?2').bind(c.red, c.ahora).first();
  if (b) throw tope();
}

const FALLOS_DEL_CAMPEONATO = `SELECT COUNT(*) AS n FROM fallos WHERE torneo = ?1 AND hora > MAX(?2, COALESCE((SELECT reanudado_en FROM torneos WHERE id = ?1), 0))`;
export async function fallosDelCampeonato(c, torneo) {
  return (await c.db.prepare(FALLOS_DEL_CAMPEONATO).bind(torneo, c.ahora - LIMITES.ventanaMs).first()).n;
}
export const estaPausado = async (c, torneo) => (await fallosDelCampeonato(c, torneo)) > LIMITES.globalDia;

// Un fallo: se apunta y, si la red llega a un tope, se bloquea; si el campeonato pasa de 100 en 24 h, se deja un aviso (una sola vez).
// torneo '' = fallo del token de administración (cuenta para la red, no para la pausa de ningún campeonato).
async function registrarFallo(c, torneo) {
  const h = c.ahora - 3600000, d = c.ahora - LIMITES.ventanaMs;
  const [, porHora, porDia, delCampeonato] = await c.db.batch([
    c.db.prepare('INSERT INTO fallos (red, torneo, hora) VALUES (?1, ?2, ?3)').bind(c.red, torneo, c.ahora),
    c.db.prepare('SELECT COUNT(*) AS n FROM fallos WHERE red = ?1 AND hora > ?2').bind(c.red, h),
    c.db.prepare('SELECT COUNT(*) AS n FROM fallos WHERE red = ?1 AND hora > ?2').bind(c.red, d),
    c.db.prepare(FALLOS_DEL_CAMPEONATO).bind(torneo, d),
  ]);
  const extra = [];
  const hasta = porDia.results[0].n >= LIMITES.fallosDia ? c.ahora + LIMITES.bloqueoDiaMs : porHora.results[0].n >= LIMITES.fallosHora ? c.ahora + LIMITES.bloqueoHoraMs : 0;
  if (hasta) extra.push(c.db.prepare('INSERT INTO bloqueos (red, hasta) VALUES (?1, ?2) ON CONFLICT (red) DO UPDATE SET hasta = MAX(hasta, excluded.hasta)').bind(c.red, hasta));
  if (torneo !== '' && delCampeonato.results[0].n === LIMITES.globalDia + 1) extra.push(c.db.prepare("INSERT INTO avisos (torneo, tipo, detalle, hora) VALUES (?1, 'pausa_codigos', '', ?2)").bind(torneo, c.ahora));
  if (extra.length) await c.db.batch(extra);
}

// Código de envío → sello (o rechazo). Los pasos son siempre los mismos, sea cual sea el código.
export async function autenticarCodigo(c, torneo, texto) {
  await comprobarBloqueo(c);
  if (await estaPausado(c, torneo)) rechazar(503, 'entrada_en_pausa');
  const h = await huella(c.env.PEPPER, 'c|' + torneo + '|' + forma(texto));
  const fila = await c.db.prepare('SELECT sello, estado FROM codigos WHERE huella = ?1').bind(h).first();
  if (!fila || fila.estado !== 'activo') { await registrarFallo(c, torneo); rechazar(401, 'codigo_no_valido'); }
  return fila.sello;
}

export async function autenticarAdmin(c) {
  await comprobarBloqueo(c);
  const m = /^Bearer (\S{1,200})$/.exec(c.request.headers.get('Authorization') || '');
  const bueno = await tokenValido(m ? m[1] : '', c.env.HUELLA_TOKEN_ADMIN);     // siempre se calcula, haya o no cabecera
  if (!bueno || !m) { await registrarFallo(c, ''); rechazar(401, 'token_no_valido'); }
}

// Un uso con código válido: tope de envíos al día, redes desde las que se usa, y aviso si son más de 3 en 24 h.
export async function registrarUso(c, torneo, sello, esEnvio) {
  const d = c.ahora - LIMITES.ventanaMs;
  if (esEnvio) {
    const n = (await c.db.prepare('SELECT COUNT(*) AS n FROM usos WHERE torneo = ?1 AND sello = ?2 AND hora > ?3').bind(torneo, sello, d).first()).n;
    if (n >= LIMITES.enviosDia) rechazar(429, 'limite_diario');
  }
  const sentencias = [
    c.db.prepare('INSERT INTO redes (torneo, sello, red, hora) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (torneo, sello, red) DO UPDATE SET hora = excluded.hora').bind(torneo, sello, c.red, c.ahora),
    c.db.prepare(`INSERT INTO avisos (torneo, tipo, detalle, hora)
      SELECT ?1, 'codigo_varias_redes', ?2, ?3
      WHERE (SELECT COUNT(*) FROM redes WHERE torneo = ?1 AND sello = ?2 AND hora > ?4) > ?5
        AND NOT EXISTS (SELECT 1 FROM avisos WHERE torneo = ?1 AND tipo = 'codigo_varias_redes' AND detalle = ?2 AND hora > ?4)`).bind(torneo, sello, c.ahora, d, LIMITES.redesPorCodigo),
  ];
  if (esEnvio) sentencias.push(c.db.prepare('INSERT INTO usos (torneo, sello, hora) VALUES (?1, ?2, ?3)').bind(torneo, sello, c.ahora));
  await c.db.batch(sentencias);
}
