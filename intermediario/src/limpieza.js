// Borrados: todo un campeonato (a mano o a los 60 días de cerrarlo) y la limpieza diaria de contadores.
import { LIMITES } from './limites.js';

const TABLAS_POR_TORNEO = ['envios', 'reclamaciones', 'mesas', 'jornadas', 'codigos', 'usos', 'redes', 'avisos', 'fallos'];

export const borrarTorneo = (db, torneo) => db.batch([
  ...TABLAS_POR_TORNEO.map((t) => db.prepare(`DELETE FROM ${t} WHERE torneo = ?1`).bind(torneo)),
  db.prepare('DELETE FROM torneos WHERE id = ?1').bind(torneo),
]);

export async function limpiezaDiaria(db, ahora) {
  const hace24h = ahora - LIMITES.ventanaMs;
  await db.batch([
    db.prepare('DELETE FROM fallos WHERE hora <= ?1').bind(hace24h),
    db.prepare('DELETE FROM usos WHERE hora <= ?1').bind(hace24h),
    db.prepare('DELETE FROM redes WHERE hora <= ?1').bind(hace24h),
    db.prepare('DELETE FROM bloqueos WHERE hasta <= ?1').bind(ahora),
  ]);
  const viejos = await db.prepare('SELECT id FROM torneos WHERE cerrado_en IS NOT NULL AND cerrado_en <= ?1').bind(ahora - LIMITES.borradoTrasCierreMs).all();
  for (const { id } of viejos.results) await borrarTorneo(db, id);
}
