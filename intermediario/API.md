# API del intermediario

Todo bajo `/v1`. JSON en las dos direcciones (`Content-Type: application/json`), sin cookies. CORS solo para `https://juguemosdomino.github.io`: con cualquier otro `Origin`, `403 origen_no_permitido` y no se procesa nada.
Errores: `{ "error": "<código>", "mensaje": "<texto>" , …}`. Nombres: `t` = id del campeonato (`[a-z0-9][a-z0-9-]{2,59}`), `j` = jornada (1 a 99), `sello` y `marca` = 16 bytes en base64url (22 caracteres), `sobre` = `{ "v":1, "iv":"<base64 de 12 bytes>", "ct":"<base64>" }` (AES-GCM, ≤ 1 KB como JSON).

`K_env` es una clave **aleatoria de 32 bytes por campeonato**, no sale de la clave de la web. Vive en `datos/<t>/envios.json`, cifrado con la clave de la web como el resto de datos; una vez descifrado es `{ "version": 1, "k_env": "<32 bytes en base64url, 43 caracteres sin relleno>" }` (cualquier otra cosa, o que falte el archivo, cuenta como «envíos aún no abiertos»: la pantalla no deja enviar y nunca la deriva de otra cosa). **Si se cambia la contraseña de la web**, K_env no cambia: basta recifrar `envios.json` con la clave nueva, y los sellos, sobres y listas del campeonato en curso siguen valiendo. Lo crea el panel al abrir los envíos; el servidor no la ve nunca. Lo que debe hacer el navegador (el servidor no lo puede comprobar): `sello = HMAC(K_env, "s|"+t+"|"+códigoPersona)[0..16]`; `marca = HMAC(K_env, "m|"+t+"|"+j+"|"+grupo+"|"+mesa+"|"+resultadoCanónico)[0..16]` (el resultado, orientado por lados izquierda/derecha, nunca por quién envía; llevar en la marca el campeonato, jornada, grupo y mesa evita que dos mesas con el mismo resultado se reconozcan); sobre con AAD `t|j|grupo|mesa|sello`. El resultado canónico es `J|<partidas izq>-<partidas dcha>|<tantos izq>-<tantos dcha>` (partidas 2-0, 2-1, 1-2 o 0-2), o el texto `NO-JUGADA` cuando el jugador envía «No se ha jugado» (es el mismo para los dos lados, no se orienta: dos «NO-JUGADA» coinciden y uno no coincide con ningún resultado; lo compara el servidor por la marca, `test/estados.test.js`). La web descarta lo que no descifre o cuya marca no recalcule.

## Jugador (código en el cuerpo, nunca en la dirección)

| Ruta | Recibe | Devuelve | Errores |
|---|---|---|---|
| `POST /v1/t/{t}/j/{j}/envio` | `{ codigo, grupo, mesa, version, sobre, marca }` (esas seis claves, ninguna más). `version` = la última que vio (0 la primera vez) | `200 { version, estado, motivo, lado }` | 400 petición mal formada · 401 `codigo_no_valido` («Código no válido», siempre igual) · 403 `mesa_ajena` · 409 `jornada_no_abierta`, `jornada_cerrada`, `version_vieja` (+ `version_vigente`) · 413 `sobre_grande` (> 1 KB), `cuerpo_grande` (> 4 KB) · 415 · 422 `sobre_mal_formado`, `marca_mal_formada` · 429 `demasiados_intentos`, `limite_diario` · 503 `entrada_en_pausa` |
| `POST /v1/t/{t}/j/{j}/yo` | `{ codigo }` | `200 { jornada: "sin_abrir"\|"abierta"\|"cerrada", sello, grupo, mesa, lado, envio }`. `envio` es `null` o `{ version, sobre, marca, estado, motivo, hora, reclamacion }`; si hay reclamación, es esa | 400 · 401 · 415 · 429 · 503 |

`yo` es lo único que el jugador consulta (no hay otra ruta de «estado»): `grupo` (`A` o `B`), `mesa` y `lado` (`i` o `d`) salen de la lista de mesas de **esa jornada**, así que un mismo jugador puede estar en `A` una jornada y en `B` otra, y los tres son `null` si no está en la lista (o si la jornada está `sin_abrir`). Con ese grupo y esa mesa la web busca su partida en los emparejamientos publicados. Nunca lleva nada de otras personas. Lo cubre `test/yo-grupo.test.js`.

`estado`: `revision` · `provisional` · `aceptado` · `descartado`. `motivo` (en revisión): `falta_pareja`, `discrepancia`, `reclamacion`; si decidió el árbitro, su texto (≤ 120 caracteres) o `lista_cambiada`.
Un envío por mesa (grupo y número) y jugador: el nuevo sustituye al anterior. Si el anterior estaba `aceptado`, o lo descartó el árbitro (con su motivo), el nuevo queda aparte como reclamación (`revision` / `reclamacion`) y lo oficial no cambia: un descarte del árbitro no se deshace enviando otra vez; lo decide él. Lo que descartó el servidor al cambiar la lista de mesas (`lista_cambiada`) no es una decisión: el envío nuevo sí lo sustituye. Pero **cambiar la lista nunca toca un envío `aceptado`** (ni su estado ni su lado): sigue siendo oficial aunque la lista cambie o se restaure, y cualquier envío nuevo sobre él va a reclamaciones. Solo se descartan con `lista_cambiada` los envíos aún no aceptados de una mesa que ya no es la del jugador. Con la jornada cerrada solo vale `yo`.

## El sello es fijo en todo el campeonato

El `sello` sale solo del campeonato y del código de la persona (`"s|"+t+"|"+códigoPersona`), no de la jornada: es el mismo en todas las jornadas. Y el sello va en el AAD del sobre, así que no se puede cambiar por jornada sin que la web deje de poder abrirlo. Consecuencia, inevitable mientras el AAD lleve el sello: quien mire `/publico` puede **enlazar las jornadas de una misma persona** (el sello X de la jornada 3 es el sello X de la jornada 4) aunque no sepa quién es. No hay nombres ni resultados en claro, pero sí un seudónimo estable durante todo el campeonato (hasta que se borra).

## Web (sin código)

| Ruta | Devuelve | Errores |
|---|---|---|
| `GET /v1/t/{t}/j/{j}/publico` | `200 { jornada, mesas: [ { grupo, mesa, estado: "provisional"\|"aceptado", envios: [ { lado, sello, sobre, marca } ] } ] }`. Solo mesas con envíos `provisional` o `aceptado`, y solo esos envíos. `Cache-Control: public, max-age=5` (el navegador). Con dominio propio, el Worker guarda además la respuesta 15 s en su caché (Cache API) y no lee D1 mientras tanto: la web puede ver una copia de hasta 20 s (15 + 5); la copia lleva su hora de lectura y una más vieja nunca sustituye a una más nueva. **En `*.workers.dev` la Cache API no hace nada**: allí cada petición lee D1 y la copia más vieja que se ve es la de 5 s del navegador. Límite propio: 300 peticiones por minuto y red (aparte del de 60 de las rutas de jugador); un rechazo no cuenta para ningún otro tope | 404 campeonato desconocido · 429 `demasiados_intentos` |

## Panel (cabecera `Authorization: Bearer <token>`)

Token incorrecto o ausente: `401 token_no_valido`, y cuenta como fallo del panel de esa red (10 en una hora o 30 en 24 h la dejan en `429`; contadores propios: no bloquean a los jugadores de esa red ni al revés). Todas empiezan por `/v1/admin/t/{t}`.

| Ruta | Recibe | Devuelve | Errores propios |
|---|---|---|---|
| `PUT /j/{j}/mesas` | `{ grupos: { "A": { "1": { "i": [sello, sello?], "d": [sello, sello?] } } } }` (grupo `[A-Z0-9]{1,4}`, mesa 1 a 3 cifras, 1 o 2 sellos por lado, un sello solo una vez). Sustituye la lista y abre la jornada | `{ ok, mesas, sellos }` | 409 `jornada_cerrada` · 422 lista no válida |
| `POST /codigos` | `{ codigos: [ { codigo, sello, regenerar? } ] }` (hasta 200; cada código llega una vez y solo se guarda su huella). `regenerar: true` revoca antes los activos de ese sello | `{ registrados, ya_estaban }` | 409 `codigo_repetido` (ya usado por otro sello o revocado), `sello_con_codigo` (ya tiene uno activo y no se pidió regenerar) · 422 código o sello mal formado |
| `POST /codigos/revocar` | `{ sellos: [sello] }` (hasta 500). Deja de valer al momento; los envíos se conservan | `{ revocados }` | 422 |
| `GET /j/{j}/envios` | — | `{ jornada, envios: [ { grupo, mesa, lado, sello, version, estado, motivo, hora, sobre, marca } ], reclamaciones: [ { grupo, mesa, sello, estado, motivo, hora, sobre, marca } ] }` | |
| `POST /j/{j}/estado` | `{ grupo, mesa, sello, estado: "aceptado"\|"descartado"\|"revision", motivo?, reclamacion? }`. El motivo `lista_cambiada` lo pone solo el servidor: si llega del panel, `400`. `revision` devuelve el envío a la evaluación automática. Con `reclamacion: true`: `aceptado` la convierte en lo oficial, `descartado` la deja descartada | `{ ok }` | 400 · 404 |
| `POST /j/{j}/cierre` | `{ cerrada: true\|false }`: cerrar (o reabrir) los envíos de la jornada. **Reabrir una jornada de un campeonato cerrado deja el campeonato abierto** (le quita el cierre: ya no se borra a los 60 días) | `{ ok, campeonato_reabierto }`: `true` solo si con esa petición el campeonato estaba cerrado y ha vuelto a estar abierto | 404 |
| `POST /cierre` | `{ cerrado: true\|false }`: cierra el campeonato (y sus jornadas). A los 60 días la limpieza lo borra todo. `false` frena ese borrado (un campeonato sin cerrar y sin ninguna actividad en 365 días también se borra) | `{ ok }` | 404 |
| `GET /avisos` | — | `{ pausada, avisos: [ { id, tipo, detalle, hora } ] }`; `tipo`: `pausa_codigos` (100 fallos de códigos desde la última reanudación), `tope_fallos_dia` (200 fallos en 24 h: tope duro), `codigo_varias_redes` (`detalle` = sello, usado desde más de 3 redes) | |
| `POST /reanudar` | `{}`: levanta la pausa. Los fallos anteriores dejan de contar solo para la pausa de 100; **no se borra ningún contador** y **no levanta el tope duro de 200**: las redes y zonas que la provocaron siguen con sus topes | `{ ok }` | |
| `DELETE /` (`DELETE /v1/admin/t/{t}`) | — | `{ ok }`: borra todo del campeonato, códigos incluidos | |

## Límites

Dos capas. **La garantía son los contadores de D1**: se aplican dentro del mismo lote de D1 que mira el código o el token, así que con muchas peticiones a la vez no se miran más códigos que el tope. El límite por minuto de Cloudflare es de **mejor esfuerzo** (cuenta por ubicación y no es exacto: puede cortar o dejar pasar algo de más); sirve para frenar ráfagas y nada se apoya en él.

- **Por minuto (mejor esfuerzo):** 60 peticiones por red en las rutas de jugador (`envio` y `yo` comparten cuenta) y 300 en `/publico` (cuenta aparte, con su propio contador de Cloudflare; sus rechazos no cuentan para nada más).
- **Fallos de código (D1), topes móviles:** por red (/64 IPv6, /32 IPv4), 10 en 1 h y 30 en 24 h; por zona (/48 IPv6, /24 IPv4), 40 en 24 h. Pasado el tope: `429 demasiados_intentos` («Demasiados intentos, prueba más tarde») también con un código bueno, hasta que los fallos más antiguos salgan de la ventana. Solo cuentan los intentos que se han mirado y han fallado: un código bueno no deja fila, y un intento rechazado por un tope tampoco.
- **Por campeonato, pausa:** a los 100 fallos en 24 h (contados desde la última reanudación), `503 entrada_en_pausa`. En pausa entran solo las redes (/64 o /32) que hayan usado un código válido de ese campeonato en las últimas 24 h, y **cada una puede fallar como mucho 3 veces contando desde que empezó la pausa** (la pausa empieza con el fallo número 100; los fallos que la red hizo antes no cuentan para sus 3). Al tercer fallo esa red queda como las demás (503, también con un código bueno) hasta que acabe la pausa. El resto recibe el mismo 503. El panel reanuda con `POST /reanudar`, que no borra contadores: las redes y zonas que la provocaron siguen bloqueadas por sus topes, y volver a pausar exige otros 100 fallos nuevos.
- **Por campeonato, tope duro:** 200 fallos en 24 h, para todos (admitidas incluidas) y con independencia de las reanudaciones. Al llegar, nadie entra con código (mismo `503 entrada_en_pausa`, también con un código bueno) hasta que los fallos más antiguos salgan de la ventana, y queda el aviso `tope_fallos_dia` (uno cada 24 h) y `pausada: true`. `POST /reanudar` no lo levanta. Así, aunque alguien use su código válido desde muchas zonas, no se miran más de 200 códigos al día por campeonato.
- **Panel (token):** 10 fallos en 1 h o 30 en 24 h por red, con contadores propios.
- **Por código válido:** 20 envíos aceptados al día (`429 limite_diario`). Un envío rechazado (mesa ajena, versión vieja, jornada cerrada, tope) no cuenta.
- Cron diario: borra los contadores de más de 24 h, los avisos de campeonatos que no existen, los campeonatos cerrados hace más de 60 días y los que llevan 365 días sin actividad (sin lista de mesas, envíos, reclamaciones ni códigos nuevos). Como el cron pasa una vez al día, **un contador (con la huella de la IP) puede durar hasta 48 h**.

La red es siempre la que pone Cloudflare en `CF-Connecting-IP`; `X-Forwarded-For` y similares se ignoran. La IP no se guarda ni se escribe en ningún registro: solo su huella con el PEPPER.

## Reglas del cliente (la web)

- **Antes de enviar, comprobar la cifra de control del código** (2 letras y 4 cifras, la última de control; ver `src/codigo.js`) y no mandar lo que no cuadra: así un error de tecleo no gasta ningún fallo de los topes de arriba. El servidor no la comprueba a propósito (un código inexistente, revocado o mal escrito tiene que dar exactamente lo mismo).
- Mandar siempre la `version` que devolvió `yo` (o el último envío), y volver a llamar a `yo` si llega `409 version_vieja`.
