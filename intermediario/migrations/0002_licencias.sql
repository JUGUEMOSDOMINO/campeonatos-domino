-- Entrada de los jugadores por las cuatro últimas cifras de la licencia. Solo aditiva: la tabla `codigos` (código personal) se queda sin usar y la quita una 0003 posterior.
-- Aquí nunca hay licencias, ni sus cuatro cifras, ni nombres. El panel calcula clave = HMAC(K_env, "l|torneo|cuatro cifras")[0..16] y el Worker guarda su huella con el PEPPER.
-- Una fila por persona (el sello, que no cambia). `huella` NO es única: dos personas del mismo campeonato pueden compartir las cuatro cifras.
-- pareja y puesto (1 o 2) son la etiqueta pública con la que la pantalla pone el nombre; no son datos de la persona.
CREATE TABLE entradas (
  torneo TEXT NOT NULL,
  sello  TEXT NOT NULL,
  huella TEXT NOT NULL,
  pareja INTEGER NOT NULL CHECK (pareja BETWEEN 1 AND 9999),
  puesto INTEGER NOT NULL CHECK (puesto IN (1, 2)),
  creado INTEGER NOT NULL,
  PRIMARY KEY (torneo, sello)
);
CREATE INDEX entradas_por_huella ON entradas (torneo, huella);

-- El jugador declara, al enviar, que la otra pareja le ha pedido que envíe él su resultado (dos envíos del mismo lado solo valen si los dos lo declaran).
ALTER TABLE envios ADD COLUMN delegado INTEGER NOT NULL DEFAULT 0 CHECK (delegado IN (0, 1));
