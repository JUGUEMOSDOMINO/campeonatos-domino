// Consulta pública (la usa la web): solo las mesas en «provisional» o «aceptado», con lo justo para que la web descifre y compruebe.
// Cuesta lo que cuesta leer D1, así que se sirve de la caché del Worker (Cache API) unos segundos: lo que está en la caché no gasta ni el límite
// por minuto ni lecturas de D1 (un local con muchos móviles mirando la misma jornada cuenta como una sola lectura cada 15 s).
// OJO: en *.workers.dev la Cache API no hace nada (solo funciona con dominio propio), así que allí cada petición lee D1 y lo que protege es el límite
// por minuto propio de /publico (LIMITE_PUBLICO, 300 por red). Ver DESPLIEGUE.md.
// En la caché va solo el cuerpo (nunca las cabeceras CORS): cada respuesta lleva las de su propia petición. La copia lleva la hora de lectura
// (X-Leido-En, solo dentro de la caché): una copia más vieja nunca sustituye a la que ya está.
import { LIMITES } from './limites.js';
import { rechazar, respuesta } from './http.js';
import { huellaDeRed, limitarRed } from './guardia.js';

const EN_CACHE = `public, max-age=${LIMITES.cacheSegundosPublico}`;      // lo que dura la copia en la caché del Worker
const CONTROL = `public, max-age=${LIMITES.cacheSegundosNavegador}`;     // lo que la guarda el navegador
const LEIDO = 'X-Leido-En';

// Guarda la copia salvo que ya haya una igual o más nueva (hora de lectura = hora de la petición). Mirar y guardar no es atómico, pero la ventana es de
// milisegundos y la copia caduca a los 15 s: lo que se evita es que una lectura lenta deje una copia vieja fresca otros 15 s.
async function guardar(cache, llave, cuerpo, leido) {
  try {
    const hay = await cache.match(llave);
    if (hay && Number(hay.headers.get(LEIDO)) >= leido) return;
    await cache.put(llave, new Response(cuerpo, { headers: { 'Cache-Control': EN_CACHE, 'Content-Type': 'application/json', [LEIDO]: String(leido) } }));
  } catch (e) { /* sin caché no pasa nada */ }
}

export async function publico(c, torneo, jornada) {
  const cache = c.cache, llave = new Request(`https://cache.interno.invalid/publico/${torneo}/${jornada}`);
  try {
    const guardada = cache ? await cache.match(llave) : undefined;
    if (guardada) return respuesta(c, 200, await guardada.text(), { cache: CONTROL });
  } catch (e) { /* sin caché se lee de D1 */ }

  await huellaDeRed(c, 'p'); await limitarRed(c, 'LIMITE_PUBLICO');
  const [t, j, filas] = await c.db.batch([
    c.db.prepare('SELECT forma FROM torneos WHERE id = ?1').bind(torneo),
    c.db.prepare('SELECT cerrada FROM jornadas WHERE torneo = ?1 AND jornada = ?2').bind(torneo, jornada),
    c.db.prepare(`SELECT grupo, mesa, lado, sello, sobre, marca, estado FROM envios
      WHERE torneo = ?1 AND jornada = ?2 AND estado IN ('provisional', 'aceptado') ORDER BY grupo, CAST(mesa AS INTEGER), lado, sello`).bind(torneo, jornada),
  ]);
  if (!t.results.length) rechazar(404, 'no_encontrado');
  const mesas = new Map();
  // Por equipos no se enseña nada antes de que lo publique la Mesa: el rival no puede enterarse por aquí.
  for (const f of t.results[0].forma ? [] : filas.results) {
    const k = f.grupo + '|' + f.mesa;
    if (!mesas.has(k)) mesas.set(k, { grupo: f.grupo, mesa: f.mesa, estado: 'provisional', envios: [] });
    const m = mesas.get(k);
    if (f.estado === 'aceptado') m.estado = 'aceptado';
    m.envios.push({ lado: f.lado, sello: f.sello, sobre: JSON.parse(f.sobre), marca: f.marca });
  }
  const jr = j.results[0];
  const cuerpo = JSON.stringify({ jornada: !jr ? 'sin_abrir' : jr.cerrada ? 'cerrada' : 'abierta', mesas: [...mesas.values()] });
  if (cache && c.ctx?.waitUntil) c.ctx.waitUntil(guardar(cache, llave, cuerpo, c.ahora));
  return respuesta(c, 200, cuerpo, { cache: CONTROL });
}
