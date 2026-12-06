// Estados de un envío: revision, provisional, aceptado, descartado.
//   - provisional lo pone el servidor, solo: la mesa (sin contar descartados) tiene la MISMA marca en todos sus envíos y hay al menos
//     uno de cada lado. Un código solo nunca publica nada; dos del mismo lado tampoco.
//   - revision: lo demás («falta_pareja» si todos coinciden pero falta un lado; «discrepancia» si hay marcas distintas).
//   - aceptado y descartado los pone el árbitro y el servidor nunca los toca. Un envío aceptado que el jugador cambia no se modifica:
//     el cambio va a la tabla reclamaciones, en revisión.
// Una sola sentencia SQL: se ejecuta dentro del mismo lote que la escritura, así que no se cruza con otro envío de la misma mesa.
const MESA = `e2.torneo = envios.torneo AND e2.jornada = envios.jornada AND e2.grupo = envios.grupo AND e2.mesa = envios.mesa AND e2.estado <> 'descartado'`;
const COINCIDEN = `(SELECT COUNT(DISTINCT e2.marca) FROM envios e2 WHERE ${MESA}) = 1 AND (SELECT COUNT(DISTINCT e2.lado) FROM envios e2 WHERE ${MESA}) = 2`;

const RECALCULAR = `UPDATE envios SET
    estado = CASE WHEN ${COINCIDEN} THEN 'provisional' ELSE 'revision' END,
    motivo = CASE WHEN ${COINCIDEN} THEN NULL
                  WHEN (SELECT COUNT(DISTINCT e2.marca) FROM envios e2 WHERE ${MESA}) > 1 THEN 'discrepancia'
                  ELSE 'falta_pareja' END
  WHERE torneo = ?1 AND jornada = ?2 AND (?3 IS NULL OR (grupo = ?3 AND mesa = ?4)) AND estado IN ('revision', 'provisional')`;

// Sentencia para añadir a un lote. Sin grupo ni mesa: toda la jornada.
export const recalcular = (db, torneo, jornada, grupo = null, mesa = null) => db.prepare(RECALCULAR).bind(torneo, jornada, grupo, mesa);

export const ESTADOS_DEL_ARBITRO = ['aceptado', 'descartado', 'revision'];
