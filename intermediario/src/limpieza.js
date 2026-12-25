// Borrados: todo un campeonato (a mano, a los 60 días de cerrarlo o a los 365 días sin actividad) y la limpieza diaria de contadores.
import { LIMITES } from './limites.js';

const TABLAS_POR_TORNEO = ['envios', 'reclamaciones', 'mesas', 'alineaciones', 'jornadas', 'codigos', 'entradas', 'usos', 'redes', 'avisos', 'fallos'];

export const borrarTorneo = (db, torneo) => db.batch([
  ...TABLAS_POR_TORNEO.map((t) => db.prepare(`DELETE FROM ${t} WHERE torneo = ?1`).bind(torneo)),
  db.prepare('DELETE FROM torneos WHERE id = ?1').bind(torneo),
]);

// Última señal de vida de un campeonato: cuando se creó, la última lista de mesas o cierre de jornada, el último envío o reclamación,
// la última entrada o código dado de alta o la última reanudación.
const ULTIMA_ACTIVIDAD = `MAX(t.creado, t.reanudado_en,
  COALESCE((SELECT MAX(actualizada) FROM jornadas WHERE torneo = t.id), 0),
  COALESCE((SELECT MAX(hora) FROM envios WHERE torneo = t.id), 0),
  COALESCE((SELECT MAX(hora) FROM alineaciones WHERE torneo = t.id), 0),
  COALESCE((SELECT MAX(hora) FROM reclamaciones WHERE torneo = t.id), 0),
  COALESCE((SELECT MAX(creado) FROM codigos WHERE torneo = t.id), 0),
  COALESCE((SELECT MAX(creado) FROM entradas WHERE torneo = t.id), 0))`;

// Los contadores se borran a las 24 h de su hora, pero esto solo corre una vez al día: un registro puede durar hasta 48 h.
export async function limpiezaDiaria(db, ahora) {
  const hace24h = ahora - LIMITES.ventanaMs;
  await db.batch([
    db.prepare('DELETE FROM fallos WHERE hora <= ?1').bind(hace24h),
    db.prepare('DELETE FROM usos WHERE hora <= ?1').bind(hace24h),
    db.prepare('DELETE FROM redes WHERE hora <= ?1').bind(hace24h),
    // Avisos de campeonatos que no existen (borrados, o nunca creados).
    db.prepare('DELETE FROM avisos WHERE torneo NOT IN (SELECT id FROM torneos)'),
  ]);
  const viejos = await db.prepare(`SELECT t.id FROM torneos t
    WHERE (t.cerrado_en IS NOT NULL AND t.cerrado_en <= ?1) OR (t.cerrado_en IS NULL AND ${ULTIMA_ACTIVIDAD} <= ?2)`)
    .bind(ahora - LIMITES.borradoTrasCierreMs, ahora - LIMITES.borradoSinActividadMs).all();
  for (const { id } of viejos.results) await borrarTorneo(db, id);
}
