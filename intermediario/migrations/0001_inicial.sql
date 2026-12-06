-- Intermediario de resultados. Aquí nunca hay nombres, resultados en claro, códigos de persona ni códigos de envío en claro.
-- Tiempos: milisegundos desde 1970 (hora del servidor).

CREATE TABLE torneos (
  id           TEXT PRIMARY KEY,
  creado       INTEGER NOT NULL,
  cerrado_en   INTEGER,                 -- campeonato cerrado: 60 días después, la limpieza diaria lo borra todo
  reanudado_en INTEGER NOT NULL DEFAULT 0  -- los fallos anteriores no cuentan para la pausa global
);

CREATE TABLE jornadas (
  torneo      TEXT NOT NULL,
  jornada     INTEGER NOT NULL,
  cerrada     INTEGER NOT NULL DEFAULT 0,
  actualizada INTEGER NOT NULL,
  PRIMARY KEY (torneo, jornada)
);

-- Lista de mesas que sube el panel: qué sello (persona opaca) juega en qué mesa y de qué lado. Un sello, una mesa por jornada.
CREATE TABLE mesas (
  torneo  TEXT NOT NULL,
  jornada INTEGER NOT NULL,
  grupo   TEXT NOT NULL,
  mesa    TEXT NOT NULL,
  lado    TEXT NOT NULL CHECK (lado IN ('i', 'd')),
  sello   TEXT NOT NULL,
  PRIMARY KEY (torneo, jornada, sello)
);
CREATE INDEX mesas_por_mesa ON mesas (torneo, jornada, grupo, mesa);

-- Huella del código = HMAC(PEPPER, "c|torneo|código"). El código en claro no se guarda.
CREATE TABLE codigos (
  huella TEXT PRIMARY KEY,
  torneo TEXT NOT NULL,
  sello  TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('activo', 'revocado')),
  creado INTEGER NOT NULL
);
CREATE UNIQUE INDEX un_codigo_activo_por_sello ON codigos (torneo, sello) WHERE estado = 'activo';

-- Un envío por mesa y jugador; el nuevo sustituye al anterior. «sobre» es AES-GCM cifrado en el navegador; «marca», un HMAC opaco.
CREATE TABLE envios (
  torneo  TEXT NOT NULL,
  jornada INTEGER NOT NULL,
  mesa    TEXT NOT NULL,
  sello   TEXT NOT NULL,
  grupo   TEXT NOT NULL,
  lado    TEXT NOT NULL CHECK (lado IN ('i', 'd')),
  sobre   TEXT NOT NULL,
  marca   TEXT NOT NULL,
  version INTEGER NOT NULL,
  estado  TEXT NOT NULL CHECK (estado IN ('revision', 'provisional', 'aceptado', 'descartado')),
  motivo  TEXT,
  hora    INTEGER NOT NULL,
  PRIMARY KEY (torneo, jornada, grupo, mesa, sello)   -- el grupo forma parte de la clave: la mesa 1 del grupo A y la del B son mesas distintas
);
CREATE INDEX envios_por_mesa ON envios (torneo, jornada, grupo, mesa);

-- Cambio de un envío ya aceptado: queda aquí, en revisión, y nunca toca lo oficial (la fila de envios).
CREATE TABLE reclamaciones (
  torneo  TEXT NOT NULL,
  jornada INTEGER NOT NULL,
  mesa    TEXT NOT NULL,
  sello   TEXT NOT NULL,
  grupo   TEXT NOT NULL,
  sobre   TEXT NOT NULL,
  marca   TEXT NOT NULL,
  estado  TEXT NOT NULL CHECK (estado IN ('revision', 'descartado')),
  motivo  TEXT,
  hora    INTEGER NOT NULL,
  PRIMARY KEY (torneo, jornada, grupo, mesa, sello)
);

-- Fallos de código o de token (solo huellas con PEPPER, nunca la IP). Se borran a las 24 h de su hora; la limpieza diaria pasa una vez al día,
-- así que un registro puede quedar hasta 48 h.
--   red    = huella de la red /64 (IPv6) o /32 (IPv4). Jugadores y panel llevan huellas distintas ('r|…' y 'a|…'): no se bloquean entre sí.
--   zona   = huella de la zona ancha /48 (IPv6) o /24 (IPv4); solo jugadores (NULL en el panel).
--   torneo = '' para el token del panel.
-- Solo se apunta un intento que se ha mirado y ha fallado: un código bueno, o un intento rechazado por un tope, no dejan fila.
CREATE TABLE fallos (
  red    TEXT NOT NULL,
  zona   TEXT,
  torneo TEXT NOT NULL,
  hora   INTEGER NOT NULL
);
CREATE INDEX fallos_por_red ON fallos (red, hora);
CREATE INDEX fallos_por_zona ON fallos (zona, hora);
CREATE INDEX fallos_por_torneo ON fallos (torneo, hora);

-- Cada envío con código válido (para el tope de 20 al día; solo los envíos que se aceptan) y las redes desde las que se ha usado cada código (aviso si son más de 3 en 24 h).
CREATE TABLE usos (
  torneo TEXT NOT NULL,
  sello  TEXT NOT NULL,
  hora   INTEGER NOT NULL
);
CREATE INDEX usos_por_sello ON usos (torneo, sello, hora);

CREATE TABLE redes (
  torneo TEXT NOT NULL,
  sello  TEXT NOT NULL,
  red    TEXT NOT NULL,
  hora   INTEGER NOT NULL,
  PRIMARY KEY (torneo, sello, red)
);

-- Avisos para el panel: pausa_codigos (100 fallos en 24 h) y codigo_varias_redes (detalle = sello).
CREATE TABLE avisos (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  torneo  TEXT NOT NULL,
  tipo    TEXT NOT NULL,
  detalle TEXT NOT NULL DEFAULT '',
  hora    INTEGER NOT NULL
);
CREATE INDEX avisos_por_torneo ON avisos (torneo, hora);
