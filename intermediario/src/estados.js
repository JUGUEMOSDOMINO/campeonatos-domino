// Estados de un envío: revision, provisional, aceptado, descartado.
//   - provisional lo pone el servidor, solo: la mesa (sin contar descartados) tiene DOS envíos de personas distintas con la MISMA marca y de lados distintos
//     (uno de cada pareja). Dos del mismo lado NUNCA valen, aunque los dos digan que la otra pareja les delegó el envío: quedan en revisión («delegado») y no se
//     publican hasta que la Mesa los acepte. Un envío solo nunca publica nada.
//     Si coinciden dos grupos con marcas distintas, no hay ganador: discrepancia para todos. Los envíos que no están en el grupo que coincide quedan en revisión.
//   - revision: lo demás. Motivos: «discrepancia» (marcas distintas), «delegado» (coinciden dos del mismo lado, los dos con la casilla de delegación), «misma_pareja» (coinciden dos del mismo lado sin delegación completa) y «falta_pareja».
//   - aceptado y descartado los pone el árbitro y el servidor nunca los toca. Cada persona envía una sola vez: ya no hay cambios que reclamar.
// Una sola sentencia SQL: se ejecuta dentro del mismo lote que la escritura, así que no se cruza con otro envío de la misma mesa.
const MESA = (t) => `${t}.torneo = envios.torneo AND ${t}.jornada = envios.jornada AND ${t}.grupo = envios.grupo AND ${t}.mesa = envios.mesa AND ${t}.estado <> 'descartado'`;
// Dos envíos de la misma mesa, de personas distintas, con la misma marca, que juntos valen.
const PAREJA = `FROM envios a JOIN envios b ON b.torneo = a.torneo AND b.jornada = a.jornada AND b.grupo = a.grupo AND b.mesa = a.mesa AND b.sello > a.sello AND b.marca = a.marca AND b.estado <> 'descartado'
  WHERE a.torneo = envios.torneo AND a.jornada = envios.jornada AND a.grupo = envios.grupo AND a.mesa = envios.mesa AND a.estado <> 'descartado'
    AND a.lado <> b.lado`;
// Dos envíos del mismo lado, con la misma marca y los dos «delegado»: la Mesa tiene que mirarlos (no son provisionales).
const DELEGADOS = `(SELECT COUNT(*) FROM envios a JOIN envios b ON b.torneo = a.torneo AND b.jornada = a.jornada AND b.grupo = a.grupo AND b.mesa = a.mesa AND b.sello > a.sello AND b.marca = a.marca AND b.estado <> 'descartado'
  WHERE a.torneo = envios.torneo AND a.jornada = envios.jornada AND a.grupo = envios.grupo AND a.mesa = envios.mesa AND a.estado <> 'descartado'
    AND a.lado = b.lado AND a.delegado = 1 AND b.delegado = 1) > 0`;
const GRUPOS = `(SELECT COUNT(DISTINCT a.marca) ${PAREJA})`;
const VALE = `(SELECT COUNT(*) ${PAREJA} AND a.marca = envios.marca) > 0 AND ${GRUPOS} = 1`;
const MARCAS = `(SELECT COUNT(DISTINCT e2.marca) FROM envios e2 WHERE ${MESA('e2')})`;
const IGUALES = `(SELECT COUNT(*) FROM envios e2 WHERE ${MESA('e2')})`;

const RECALCULAR = `UPDATE envios SET
    estado = CASE WHEN ${VALE} THEN 'provisional' ELSE 'revision' END,
    motivo = CASE WHEN ${VALE} THEN NULL
                  WHEN ${MARCAS} > 1 THEN 'discrepancia'
                  WHEN ${DELEGADOS} THEN 'delegado'
                  WHEN ${IGUALES} > 1 THEN 'misma_pareja'
                  ELSE 'falta_pareja' END
  WHERE torneo = ?1 AND jornada = ?2 AND (?3 IS NULL OR (grupo = ?3 AND mesa = ?4)) AND estado IN ('revision', 'provisional')`;

// Sentencia para añadir a un lote. Sin grupo ni mesa: toda la jornada.
export const recalcular = (db, torneo, jornada, grupo = null, mesa = null) => db.prepare(RECALCULAR).bind(torneo, jornada, grupo, mesa);

export const ESTADOS_DEL_ARBITRO = ['aceptado', 'descartado', 'revision'];
