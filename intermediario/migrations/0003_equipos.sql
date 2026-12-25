-- Campeonato por equipos. Solo aditiva: lo del Súper Prestigio y las parejas no cambia, y un Worker anterior sigue funcionando con ella puesta.
-- (La tabla `codigos`, sin usar desde la 0002, se queda: quitarla no es cosa de esta migración.)
-- En «jornada» va el número de RONDA. En `mesas` y `envios`, el sello es el del ASIENTO (equipo y mesa); la persona que envía va en `quien`, con el suyo.
ALTER TABLE mesas ADD COLUMN equipo INTEGER;                                            -- de qué equipo es ese asiento; NULL en los demás campeonatos
ALTER TABLE torneos ADD COLUMN forma TEXT CHECK (forma IN ('mesas', 'actas'));          -- cómo envían los equipos; NULL en los demás campeonatos
ALTER TABLE envios ADD COLUMN quien TEXT;                                               -- sello de la persona que envió; NULL = la Mesa, o un campeonato que no es por equipos

-- Quién juega en cada mesa, una fila por equipo y ronda. Va cifrado como los resultados: aquí no hay nombres ni licencias.
CREATE TABLE alineaciones (
  torneo  TEXT NOT NULL,
  jornada INTEGER NOT NULL,
  equipo  INTEGER NOT NULL,
  sobre   TEXT NOT NULL,
  version INTEGER NOT NULL,
  quien   TEXT,                          -- NULL = la escribió la Mesa
  hora    INTEGER NOT NULL,
  PRIMARY KEY (torneo, jornada, equipo)
);
