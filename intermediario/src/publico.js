// Consulta pública (la usa la web): solo las mesas en «provisional» o «aceptado», con lo justo para que la web descifre y compruebe.
import { LIMITES } from './limites.js';
import { rechazar, respuesta } from './http.js';

export async function publico(c, torneo, jornada) {
  const [t, j, filas] = await c.db.batch([
    c.db.prepare('SELECT 1 AS hay FROM torneos WHERE id = ?1').bind(torneo),
    c.db.prepare('SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2').bind(torneo, jornada),
    c.db.prepare(`SELECT grupo, mesa, lado, sello, sobre, marca, estado FROM envios
      WHERE torneo = ?1 AND jornada = ?2 AND estado IN ('provisional', 'aceptado') ORDER BY grupo, CAST(mesa AS INTEGER), lado, sello`).bind(torneo, jornada),
  ]);
  if (!t.results.length) rechazar(404, 'no_encontrado');
  const mesas = new Map();
  for (const f of filas.results) {
    const k = f.grupo + '|' + f.mesa;
    if (!mesas.has(k)) mesas.set(k, { grupo: f.grupo, mesa: f.mesa, estado: 'provisional', envios: [] });
    const m = mesas.get(k);
    if (f.estado === 'aceptado') m.estado = 'aceptado';
    m.envios.push({ lado: f.lado, sello: f.sello, sobre: JSON.parse(f.sobre), marca: f.marca });
  }
  const jr = j.results[0];
  return respuesta(c, 200, { jornada: !jr ? 'sin_abrir' : jr.cerrada ? 'cerrada' : 'abierta', mesas: [...mesas.values()] }, { cache: `public, max-age=${LIMITES.cacheSegundosPublico}` });
}
