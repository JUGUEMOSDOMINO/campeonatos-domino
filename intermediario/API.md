# API del intermediario

Todo bajo `/v1`. JSON en las dos direcciones (`Content-Type: application/json`), sin cookies. CORS solo para `https://juguemosdomino.github.io`: con cualquier otro `Origin`, `403 origen_no_permitido` y no se procesa nada.
Errores: `{ "error": "<código>", "mensaje": "<texto>" , …}`. Nombres: `t` = id del campeonato (`[a-z0-9][a-z0-9-]{2,59}`), `j` = jornada (1 a 99), `sello` y `marca` = 16 bytes en base64url (22 caracteres), `sobre` = `{ "v":1, "iv":"<base64 de 12 bytes>", "ct":"<base64>" }` (AES-GCM, ≤ 1 KB como JSON).

Lo que debe hacer el navegador (el servidor no lo puede comprobar): `sello = HMAC(K_env, "s|"+t+"|"+códigoPersona)[0..16]`; `marca = HMAC(K_env, "m|"+t+"|"+j+"|"+grupo+"|"+mesa+"|"+resultadoCanónico)[0..16]` (el resultado, orientado por lados izquierda/derecha, nunca por quién envía; llevar en la marca el campeonato, jornada, grupo y mesa evita que dos mesas con el mismo resultado se reconozcan); sobre con AAD `t|j|grupo|mesa|sello`. La web descarta lo que no descifre o cuya marca no recalcule.

## Jugador (código en el cuerpo, nunca en la dirección)

| Ruta | Recibe | Devuelve | Errores |
|---|---|---|---|
| `POST /v1/t/{t}/j/{j}/envio` | `{ codigo, grupo, mesa, version, sobre, marca }` (esas seis claves, ninguna más). `version` = la última que vio (0 la primera vez) | `200 { version, estado, motivo, lado }` | 400 petición mal formada · 401 `codigo_no_valido` («Código no válido», siempre igual) · 403 `mesa_ajena` · 409 `jornada_no_abierta`, `jornada_cerrada`, `version_vieja` (+ `version_vigente`) · 413 `sobre_grande` (> 1 KB), `cuerpo_grande` (> 4 KB) · 415 · 422 `sobre_mal_formado`, `marca_mal_formada` · 429 `demasiados_intentos`, `limite_diario` · 503 `entrada_en_pausa` |
| `POST /v1/t/{t}/j/{j}/yo` | `{ codigo }` | `200 { jornada: "sin_abrir"\|"abierta"\|"cerrada", sello, grupo, mesa, lado, envio }`. `envio` es `null` o `{ version, sobre, marca, estado, motivo, hora, reclamacion }`; si hay reclamación, es esa | 400 · 401 · 415 · 429 · 503 |

`estado`: `revision` · `provisional` · `aceptado` · `descartado`. `motivo` (en revisión): `falta_pareja`, `discrepancia`, `reclamacion`; si decidió el árbitro, su texto (≤ 120 caracteres) o `lista_cambiada`.
Un envío por mesa y jugador: el nuevo sustituye al anterior. Si el anterior estaba `aceptado`, el nuevo queda aparte como reclamación (`revision` / `reclamacion`) y lo oficial no cambia. Con la jornada cerrada solo vale `yo`.

## Web (sin código)

| Ruta | Devuelve | Errores |
|---|---|---|
| `GET /v1/t/{t}/j/{j}/publico` | `200 { jornada, mesas: [ { grupo, mesa, estado: "provisional"\|"aceptado", envios: [ { lado, sello, sobre, marca } ] } ] }`. Solo mesas con envíos `provisional` o `aceptado`, y solo esos envíos. `Cache-Control: public, max-age=15` | 404 campeonato desconocido |

## Panel (cabecera `Authorization: Bearer <token>`)

Token incorrecto o ausente: `401 token_no_valido`, y cuenta como fallo de la red (10 en una hora bloquean 1 h). Todas empiezan por `/v1/admin/t/{t}`.

| Ruta | Recibe | Devuelve | Errores propios |
|---|---|---|---|
| `PUT /j/{j}/mesas` | `{ grupos: { "A": { "1": { "i": [sello, sello?], "d": [sello, sello?] } } } }` (grupo `[A-Z0-9]{1,4}`, mesa 1 a 3 cifras, 1 o 2 sellos por lado, un sello solo una vez). Sustituye la lista y abre la jornada | `{ ok, mesas, sellos }` | 409 `jornada_cerrada` · 422 lista no válida |
| `POST /codigos` | `{ codigos: [ { codigo, sello, regenerar? } ] }` (hasta 200; cada código llega una vez y solo se guarda su huella). `regenerar: true` revoca antes los activos de ese sello | `{ registrados, ya_estaban }` | 409 `codigo_repetido` (ya usado por otro sello o revocado), `sello_con_codigo` (ya tiene uno activo y no se pidió regenerar) · 422 código o sello mal formado |
| `POST /codigos/revocar` | `{ sellos: [sello] }` (hasta 500). Deja de valer al momento; los envíos se conservan | `{ revocados }` | 422 |
| `GET /j/{j}/envios` | — | `{ jornada, envios: [ { grupo, mesa, lado, sello, version, estado, motivo, hora, sobre, marca } ], reclamaciones: [ { grupo, mesa, sello, estado, motivo, hora, sobre, marca } ] }` | |
| `POST /j/{j}/estado` | `{ mesa, sello, estado: "aceptado"\|"descartado"\|"revision", motivo?, reclamacion? }`. `revision` devuelve el envío a la evaluación automática. Con `reclamacion: true`: `aceptado` la convierte en lo oficial, `descartado` la deja descartada | `{ ok }` | 400 · 404 |
| `POST /j/{j}/cierre` | `{ cerrada: true\|false }`: cerrar (o reabrir) los envíos de la jornada | `{ ok }` | 404 |
| `POST /cierre` | `{ cerrado: true\|false }`: cierra el campeonato (y sus jornadas). A los 60 días la limpieza lo borra todo. `false` frena ese borrado | `{ ok }` | 404 |
| `GET /avisos` | — | `{ pausada, avisos: [ { id, tipo, detalle, hora } ] }`; `tipo`: `pausa_codigos` (más de 100 fallos en 24 h), `codigo_varias_redes` (`detalle` = sello, usado desde más de 3 redes) | |
| `POST /reanudar` | `{}`: levanta la pausa (los fallos anteriores dejan de contar) | `{ ok }` | |
| `DELETE /` (`DELETE /v1/admin/t/{t}`) | — | `{ ok }`: borra todo del campeonato, códigos incluidos | |

## Límites

Por red (huella de la IP; IPv4 /32, IPv6 /64): 10 intentos por minuto en las rutas de jugador; 10 fallos en una hora → bloqueo de 1 h; 30 en 24 h → 24 h. Un bloqueo contesta `429 demasiados_intentos` («Demasiados intentos, prueba más tarde») también con un código bueno. Por campeonato: más de 100 fallos en 24 h → `503 entrada_en_pausa` para jugadores hasta que el panel reanude. Por código válido: 20 envíos al día. Cron diario: borra contadores de más de 24 h y los campeonatos cerrados hace más de 60 días.
