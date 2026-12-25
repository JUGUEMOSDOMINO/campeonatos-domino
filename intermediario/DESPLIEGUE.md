# Poner el intermediario en marcha (para Jeel)

Esto se hace una sola vez, con calma, desde un ordenador con Node 22 y este repositorio. **Nada de lo que aparece aquí es real**: donde dice `<…>` va un valor que se genera o se copia en ese momento. Contraseñas, token, PEPPER e identificadores de cuenta o de base de datos **no se escriben nunca** en el repositorio (es público), en un chat ni en un correo.

Qué es: un servicio pequeño en Cloudflare que recibe los resultados que envían los jugadores del Súper Prestigio, siempre cifrados. No ve resultados, nombres ni códigos de persona. Detalle de rutas en `API.md`.

## 1. Cuenta de Cloudflare

1. Entra en <https://dash.cloudflare.com/sign-up> y crea la cuenta con el **correo de la mesa de control**, no uno personal.
2. Activa el **segundo factor** (Perfil → Autenticación → autenticación en dos pasos) y apunta los códigos de recuperación en un sitio seguro.
3. Invita a Jeel y al árbitro como miembros (Cuenta → Miembros). Cada uno con su correo y su propio segundo factor.

## 2. Subdominio «mesa-domino»

1. En el panel: Compute (Workers) → **Subdominio de Workers** (Workers & Pages → «Account details» → «Change»).
2. Escribe `mesa-domino`. Si estuviera cogido, elige otro parecido y avisa: la dirección del servicio cambia y la web tendrá que apuntar a ella (en `resultado.html` hay que cambiarla en dos líneas seguidas: el `connect-src` de la CSP y `<meta name="intermediario">`; `pruebas/probar_seguridad.cjs` falla si no coinciden).
3. La dirección final será `https://resultados.mesa-domino.workers.dev` (el nombre `resultados` sale de `wrangler.toml`).

## 3. Preparar el ordenador

```
cd intermediario
npm ci --ignore-scripts
npx wrangler login
```

`npm ci --ignore-scripts` instala las versiones exactas de `package-lock.json` sin ejecutar scripts de instalación de terceros (hace falta Node 22; en `intermediario/` no hay `.npmrc`). `wrangler login` abre el navegador: entra con la cuenta de la mesa de control.

Haz una copia de la configuración para poner los valores reales **sin subirlos**:

```
cp wrangler.toml wrangler.local.toml
```

`wrangler.local.toml` está en `.gitignore`: no se sube. En lo que sigue, todos los comandos llevan `-c wrangler.local.toml`.

## 4. Crear la base de datos en la UE

```
npx wrangler d1 create resultados-domino --jurisdiction eu -c wrangler.local.toml
```

Wrangler escribe un `database_id`. Cópialo en `wrangler.local.toml`, sustituyendo el valor de `database_id` (el `0000…`). No lo pegues en ningún otro sitio.
Comprueba en el panel (Almacenamiento y bases de datos → D1) que la base figura con jurisdicción **UE**. La jurisdicción no se puede cambiar después.

## 5. Crear las tablas (migraciones)

```
npx wrangler d1 migrations apply resultados-domino --remote -c wrangler.local.toml
```

Responde `y`. Debe decir que aplica `0001_inicial.sql`. Cuando haya migraciones nuevas, se repite el mismo comando.

**Migración `0002_licencias.sql`** (la licencia como identificador): es solo aditiva. Crea la tabla `entradas` y añade `envios.delegado`; no toca nada de lo existente (la tabla `codigos` queda sin usar hasta una migración posterior que la borre). Se aplica **antes** de desplegar el Worker nuevo, con el mismo comando de arriba (debe decir que aplica `0002_licencias.sql`). El orden importa: el Worker nuevo ya no tiene las rutas `/codigos`, así que el panel y las pantallas antiguas dejan de funcionar con él (corte duro, sin modo doble): despliégalo fuera de las horas de juego y, justo después, pulsa «Registrar licencias» en `envios.html` en cada campeonato en marcha.

**Migración `0003_equipos.sql`** (campeonato por equipos): también es solo aditiva. Añade `mesas.equipo`, `torneos.forma` y `envios.quien`, y crea la tabla `alineaciones`. El orden es: primero la migración, después `wrangler deploy` y al final la web. El Worker nuevo sin la migración falla al abrir cualquier jornada, también las del Súper Prestigio y las de parejas. **Antes de volver a un Worker anterior**, cierra en el panel las rondas de los campeonatos por equipos o borra esos campeonatos (`DELETE /v1/admin/t/<id>`): el `/publico` de ese Worker no oculta sus mesas. Con la ronda cerrada nadie puede aprovecharlo para enviar, pero lo que ya coincide o está aceptado, incidencias incluidas, sigue saliendo cifrado hasta que se borra.

(La migración `0001` se corrigió antes de desplegar nada: el grupo entró en las claves de `envios` y `reclamaciones`, y `fallos` lleva la zona ancha. Si alguna vez se hubiera aplicado una versión anterior, no basta con repetir el comando: hay que borrar la base y crearla de nuevo, pasos 12 y 4.)

## 6. Generar el token y el PEPPER

Los generas tú, en tu ordenador. No los pegues en ningún sitio que no sea lo que indica cada paso.

```
openssl rand -base64 32          # → este es el PEPPER
openssl rand -base64 32          # → este es el token del panel
```

(`openssl` solo lo escribe en pantalla: no queda en el historial de la shell. Cópialos de ahí directamente al gestor de contraseñas.)

- El **token** lo guarda el panel (`publicar.html`) en tu navegador, como el token de GitHub. Guárdalo también en el gestor de contraseñas de la mesa.
- El **PEPPER** solo lo conoce el Worker. Guárdalo en el gestor de contraseñas: si se pierde, hay que volver a registrar las licencias de cada campeonato desde el panel.
- Al Worker no se le da el token, sino su **huella** (SHA-256 en hexadecimal):

El token **no se escribe nunca en la línea de comandos** (se quedaría en el historial de la shell). Se pega cuando lo pide `read` y no se ve:

```
read -rs TOKEN
printf %s "$TOKEN" | sha256sum | cut -d' ' -f1
unset TOKEN
```

Eso da 64 caracteres: es el valor de `HUELLA_TOKEN_ADMIN`. (En un Mac, `sha256sum` se escribe `shasum -a 256`.) Haz lo mismo en el paso 10.

## 7. Desplegar

```
npx wrangler deploy -c wrangler.local.toml
```

Si pregunta por el nombre del Worker o por crear algo, deja `resultados`. Al final imprime la dirección (`https://resultados.…workers.dev`). Sin los secretos del paso siguiente, el servicio contesta «Error de configuración»: es lo esperado.

## 8. Poner los secretos

```
npx wrangler secret put PEPPER -c wrangler.local.toml
npx wrangler secret put HUELLA_TOKEN_ADMIN -c wrangler.local.toml
```

Cada comando pide el valor: pega el PEPPER en el primero y la huella (los 64 caracteres) en el segundo. No se ven al escribirlos.

## 9. Comprobar

1. `curl -s -X POST https://resultados.mesa-domino.workers.dev/v1/t/prueba-no-existe/j/1/yo -H 'Content-Type: application/json' -d '{"clave":"AAAAAAAAAAAAAAAAAAAAAA"}'` debe contestar `Licencia no válida` (401, siempre igual).
2. `curl -s https://resultados.mesa-domino.workers.dev/v1/admin/t/prueba-no-existe/avisos` debe contestar `Token no válido`.
3. Si alguna dice «Error de configuración», falta uno de los dos secretos (paso 8).

Una prueba con un token falso cuenta como fallo de tu red: 4 en una hora y te bloquea el panel una hora (10 al día). Los fallos del panel tienen su propio contador, aparte del de los jugadores: no se mezclan con los de la licencia, así que los fallos de los jugadores nunca te dejan fuera del panel ni los tuyos a ellos. No repitas la segunda más de unas pocas veces.

## 9 bis. Usarlo desde la web

1. En `publicar.html`, paso 1 «Conexión», pega también el token del intermediario (el del paso 6). Se guarda en este navegador; quítalo al terminar la jornada.
2. Paso 9, «Abrir los envíos de este campeonato»: crea la clave de envíos del campeonato (una sola vez).
3. En `envios.html`: «Registrar licencias» (las saca de la hoja WEB ya publicada; no hay nada que repartir), abre la jornada (manda la lista de mesas), mira lo que llega y copia el bloque para el Excel. Al terminar el último día, «Cerrar el campeonato».
4. Antes de usarlo con jugadores de verdad, comprueba con la dirección real (la de `<meta name="intermediario">`) que el navegador llega al Worker: CORS y CSP.

## 10. Cambiar el token

1. Genera uno nuevo (`openssl rand -base64 32`) y su huella (paso 6, con `read -rs`).
2. `npx wrangler secret put HUELLA_TOKEN_ADMIN -c wrangler.local.toml` con la huella nueva. El token viejo deja de valer al instante.
3. Pon el token nuevo en el panel.

## 11. Cambiar el PEPPER

`npx wrangler secret put PEPPER -c wrangler.local.toml` con un valor nuevo.

**Ojo: cambiar el PEPPER invalida todas las entradas a la vez**, porque en la base solo está la huella de cada una, calculada con el PEPPER. Hay que pulsar «Registrar licencias» otra vez en el panel de cada campeonato en marcha (los envíos ya hechos se conservan). Las huellas de las redes también cambian: se pierden los contadores de fallos. Solo se cambia el PEPPER si se ha filtrado.

## 12. Borrarlo todo

- Un campeonato: desde el panel («Borrar campeonato», ruta `DELETE /v1/admin/t/<id>`). Si no se hace, el cron diario (`23 3 * * *` UTC) lo borra a los 60 días de cerrarlo (`POST /cierre`, desde «Cerrar el campeonato» del panel) o, sin cerrar, a los 365 días sin actividad. Esos plazos están en `intermediario/src/limites.js`: no se cambian sin volver a desplegar.
- Todo el servicio:

```
npx wrangler delete resultados -c wrangler.local.toml
npx wrangler d1 delete resultados-domino -c wrangler.local.toml
```

  Después puedes eliminar la cuenta desde el panel (Perfil → Eliminar cuenta), y borrar del gestor de contraseñas el token y el PEPPER.

## Un sábado de parejas (7 u 8 partidas)

Cada partida son tres pasos de la Mesa: publicar los emparejamientos de la partida (`publicar.html`), abrir sus envíos en `envios.html` (si está marcado «Abrir los envíos sola», el panel lo hace cuando ve publicada la partida nueva) y, cuando la Mesa lo decida, «Cerrar los envíos de la partida N» (un clic, se puede reabrir). El tiempo no cierra nada. Los envíos de un campeonato de parejas se abren una sola vez con el paso 9 de `publicar.html`.

El tope por red `LIMITE_RED` es de 300 por minuto (`wrangler.toml`, sección `[[ratelimits]]` con `name = "LIMITE_RED"`, clave `simple`): con 100 jugadores en la misma wifi salen unas 300 peticiones por partida y con 60 por minuto iba justo: 300 cubre una partida con los envíos repartidos en unos minutos y deja el doble de margen frente a agotar el cupo gratuito de Cloudflare que 600. **Hay que redesplegar el Worker para que valga, antes del primer sábado de parejas**, y tu `wrangler.local.toml` (que no está en el repositorio) tiene su propia copia: cambia ahí `simple = { limit = 60, period = 60 }` por `simple = { limit = 300, period = 60 }` en el bloque `LIMITE_RED` (el de `LIMITE_PUBLICO` no se toca). Después:

```
cd intermediario
npx wrangler deploy -c wrangler.local.toml
```

Para comprobar que vale 300: antes de desplegar, `grep -n -A3 LIMITE_RED intermediario/wrangler.local.toml` tiene que enseñar `limit = 300`. Después de desplegar, en un campeonato de prueba y con un código bueno, manda 100 veces seguidas `POST /v1/t/<campeonato>/j/1/yo` con `{ "clave": "<cuatro cifras>" }` desde el mismo ordenador (por ejemplo con un bucle de `curl` en un minuto): con 300 las 100 responden 200; con el 60 de antes, de la 61 en adelante responderían 429 «Demasiados intentos, prueba más tarde». El límite de Cloudflare es de mejor esfuerzo, así que la 61 que falla es la señal clara de que sigue la línea vieja.

## Mientras funciona

- Avisos: el panel los lee con `GET /avisos` (pausa por demasiados fallos y tope duro de 120 al día; unas cifras usadas desde más de 3 redes).
- **Pausa de un campeonato.** A los 60 fallos de entrada en 24 h, la entrada con la licencia queda en pausa (`503`) y se deja un aviso. Durante la pausa siguen entrando solo las redes (/64 en IPv6, IP en IPv4) que hayan usado una licencia válida de ese campeonato en las últimas 24 h, y **cada una puede fallar como mucho 5 veces desde que empezó la pausa** (a la quinta queda como las demás hasta que acabe); las demás reciben el mismo mensaje de siempre. Se levanta con `POST /reanudar`. **Reanudar no borra contadores**: las redes que provocaron la pausa siguen bloqueadas por sus propios topes (20 fallos por hora y 40 al día por red; 40 al día por zona, /48 en IPv6 y /24 en IPv4), así que la pausa no se puede volver a provocar «gratis» justo después: hacen falta otros 100 fallos desde redes limpias.
- **Tope duro del campeonato.** Con independencia de la pausa, a los **120 fallos en 24 h** nadie entra con la licencia (ni las redes admitidas, ni con unas cifras buenas; mismo `503`) hasta que los fallos más antiguos salgan de las 24 h, y el panel recibe el aviso `tope_fallos_dia`. **Reanudar no lo levanta**: es lo que impide que alguien con un código válido, usándolo desde muchas zonas, mire cientos de códigos durante una pausa. Si la mesa de control se ve cerrada por este tope en pleno campeonato, la salida es esperar o recoger los resultados a mano.
  - Qué es una «red»: la dirección que ve Cloudflare (IPv4 entera o /64 de IPv6), no la persona. En el local casi todos comparten la misma wifi o los mismos datos móviles, así que cuentan como una sola red. Por eso un tope por red bajo dejaría sin entrada a todo el local por los fallos de unos pocos: los topes son 20 por hora y 40 al día por red (15 personas que fallan una vez no se notan) y 40 al día por zona, siempre menos que los 60 de la pausa (una red o zona sola no puede pausar el campeonato).
  - **Panel de la Mesa:** sus fallos de token tienen contador y topes propios (4 por hora y 10 al día por red, `adminFallosHora`/`adminFallosDia`). Los fallos de los jugadores, la pausa y el tope duro no lo bloquean nunca.
- **Límite por minuto.** El de Cloudflare (300 por minuto y red) es de **mejor esfuerzo**: cuenta por ubicación y no es exacto. La garantía contra quien prueba códigos son los contadores de D1 (fallos por hora, por día y por zona, la pausa del campeonato y su tope duro de 120 al día), que se aplican dentro de la misma operación que mira el código.
- **Consulta pública.** `GET /publico` lleva `Cache-Control: max-age=5` para el navegador y un **límite propio de 300 peticiones por minuto y red** (contador `LIMITE_PUBLICO` de `wrangler.toml`, aparte del de 60 de las rutas de jugador; sus rechazos no cuentan para ningún otro tope). **La caché del Worker (Cache API, 15 s) no funciona en `*.workers.dev`**: según la documentación de Cloudflare, en ese dominio las operaciones de la Cache API no tienen efecto y hace falta un dominio propio o una ruta (<https://developers.cloudflare.com/r2/examples/cache-api/>; ver también <https://developers.cloudflare.com/workers/runtime-apis/cache/>). Mientras el servicio esté en `workers.dev`, cada petición a `/publico` lee D1 y lo único que frena el gasto es ese límite y los 5 s del navegador; un local con muchos móviles sale por una sola IP, así que 300 por minuto son unos 5 por segundo entre todos. El código de la caché se queda para cuando haya dominio propio: entonces la lectura se comparte durante 15 s, y una copia más vieja nunca sustituye a una más nueva.
- **Coste y límites del plan gratuito.** Se queda el plan gratuito (sin tarjeta). Un campeonato normal usa una pequeña parte de las cuotas diarias de Workers (peticiones) y de D1 (filas leídas y escritas); los topes por red y la caché hacen más difícil gastarlas, no imposible: ningún límite impide que alguien mande peticiones, y cada petición gasta cupo aunque se rechace. **Si alguien agota el cupo diario, el servicio deja de contestar hasta las 00:00 UTC** (los envíos de los jugadores y el panel dejan de funcionar). La web sigue funcionando (no depende del intermediario) y el árbitro sube los resultados a mano, como siempre. Si pasa más de una vez, la salida es el plan de pago de Cloudflare. Las cifras exactas de las cuotas las pone Cloudflare y cambian: míralas en su documentación y en el panel de consumo.
- **Registros.** `wrangler.toml` deja `[observability]` apagado a propósito: los registros de Cloudflare guardarían la IP y las cabeceras de cada petición. No lo enciendas en el panel. El código solo escribe en la consola un texto fijo cuando hay un error interno (nunca códigos, tokens, IP ni cuerpos).
- **La IP.** No se guarda: solo su huella con el PEPPER, en los contadores de fallos y de redes. Esos contadores se borran a las 24 h, pero la limpieza pasa una vez al día, así que **pueden durar hasta 48 h**.
- Los cambios del código del servicio se despliegan con el paso 7; los de la base, con el paso 5.
