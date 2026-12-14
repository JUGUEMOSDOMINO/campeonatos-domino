# Seguridad de campeonatos-domino

Este repositorio es público y lo sirve GitHub Pages. Aquí se explica qué se publica, cómo se cifra, qué protege la contraseña y qué no, y qué hacer con el token de publicación.

## Qué se publica

En `datos/` van los JSON de cada campeonato: nombre, organizador, temporada, fechas, y por cada pareja o jugador su nombre completo, tal como se registró en ese campeonato (nombre de pila, primer apellido y segundo apellido si lo puso: contrato 1.1, campos opcionales `j1_apellido2` y `j2_apellido2`; desde el contrato 1.2, también `j1_licencia` y `j2_licencia`, la licencia de cada jugador, que solo viaja dentro del JSON cifrado; los datos 1.0 y 1.1, sin los campos que les faltan, se siguen aceptando) y un nombre corto, que sigue con el primer apellido (por ejemplo «Fontan-Ródenas»). También van la zona, las mesas de cada jornada con su resultado, la clasificación y el calendario. Cada jornada queda guardada con los nombres que tenía ese día. Si la mesa la sube, va también la normativa del campeonato en PDF.

El Ranking FVD Jaume I va en su propio JSON (`datos/<id>/actual.json`, tipo `ranking`): por cada jugador, el puesto, el nombre de pila, el primer apellido, la licencia federativa (y la anterior, si cambió en enero), la asociación, los puntos de cada torneo, el total y si tiene plaza para el Campeonato de España. En el ranking, cada jugador sale con el nombre de las licencias de la Federación, tal como lo trae el Excel del ranking (nombre de pila y primer apellido). Desde el contrato 1.5 puede llevar también, por jugador con licencia, las otras formas del nombre con que se registró en cada campeonato, distintas del nombre del Excel del ranking y del de su licencia (`otros_nombres`: cada una tal como se registró, con segundo apellido si lo puso, porque lo eligió él al inscribirse; nunca van las marcadas «no federado»): se sacan del archivo de nombres del repositorio privado, que no sale de allí; al público solo llega esa lista, dentro del JSON cifrado. Las licencias salen en la web porque lo pidió el árbitro (decisión aprobada el 22/11/2026). Es el único JSON con licencias y solo puede ir cifrado.

Todo eso va cifrado con la contraseña de la web (ver «La contraseña de la web»). En el repositorio, en la web servida, en las cachés y en cualquier copia que hagan buscadores o archivos de internet solo hay sobres cifrados. Sin la contraseña no se lee ni un nombre.

Nunca entran en el repositorio:

- teléfonos, direcciones de correo ni cuentas bancarias (el segundo apellido sí puede ir, en los campeonatos y en `otros_nombres` del ranking, como se explica arriba);
- números de licencia en claro: desde el 08/12, `j1_licencia` y `j2_licencia` van dentro del JSON cifrado de cada campeonato (y en los borradores del repositorio privado), y las del ranking dentro de su JSON cifrado; nunca en claro en el repositorio público, ni en índices, ids, nombres de archivo o commits. El teléfono sigue prohibido en todo;
- ningún Excel (el `.gitignore` deja fuera `*.xlsx`, `*.xlsm` y `*.xls`);
- el token de GitHub.

Dos barreras lo impiden. `publicar.html` lee solo las hojas que se explican en «Qué hojas lee `publicar.html` y adónde va cada dato» (más abajo), en el ordenador de la mesa, y su validación V06 bloquea cualquier nombre con cifras o con arroba y cualquier texto libre que parezca un teléfono. De la Hoja de resumen de un organizador lee todas sus hojas (Campeonato, Grupo A, Grupo B y Sustituciones) en el ordenador de la mesa: a la web sube solo la clasificación (nombre completo, zona, puesto y cifras, sin licencias), y el bloque con licencias para el ranking se copia al portapapeles y no sale de ese ordenador. Del Excel del ranking lee solo su hoja WEB (`assets/ranking.js`, validaciones VR0 a VR6). Además, `pruebas/probar_contrato.cjs` comprueba esas validaciones y `pruebas/probar_licencias.cjs`, que ningún archivo sin cifrar lleva licencias (solo van dentro del JSON cifrado del ranking y de cada campeonato) y que en `datos/` no hay ninguna legible; V21 bloquea cualquier licencia que no sea un número de 1 a 999999 o la forma 99/9999. Si un dato personal llegara a publicarse por error, hay que borrarlo del repositorio y avisar a la persona afectada; el historial de Git conserva las versiones anteriores, así que quitar el archivo no basta.

### Qué hojas lee `publicar.html` y adónde va cada dato

Todo se lee en el navegador de la mesa; el Excel no se sube a ningún sitio salvo la copia opcional del original (ver más abajo). Se rechazan archivos de más de 25 MB; las hojas de una tabla de otra mesa, de más de 3000 filas o 40 columnas.

| Archivo | Hojas que lee | Hojas que ignora |
|---|---|---|
| Excel de un campeonato (formato de siempre) | `WEB` y las hojas de datos de las partidas (`_WEBC`, `_R1`… y `P.1`…, más la celda de cada semilla de sorteo) | `Licencias`, `JUGADORES`, `SUSTITUCIONES` y la `PAREJAS` de ese formato |
| Hoja de resumen de un organizador | `Campeonato`, `Grupo A`, `Grupo B` y `Sustituciones` | las demás |
| Excel del ranking | `WEB` (`assets/ranking.js`) | las demás |
| Excel de Access, una partida | `PX_05_Clasificacion_Exportar` (`assets/clasifaccess.js`) | las demás |
| Excel de Access con todas las rondas | `TORNEO_DETALLES` (una fila por pareja y partida, `assets/detalleaccess.js`) | `PX_05_Clasificacion_Exportar` si viene en el mismo libro (la pantalla lo dice) y las demás |
| Plantilla oficial para torneos externos | `TORNEO` (Dato / Valor), `PAREJAS` (parejas, nombres y apellidos, licencias y, si está, el puesto final) y `RESULTADOS` (una fila por mesa y ronda); se reconoce por el nombre de las hojas y de las columnas (`assets/libro.js`) | `INSTRUCCIONES` y cualquier otra hoja |
| Libro de otra mesa | La hoja de resultados (una fila por mesa, o por pareja y ronda) y las otras hojas en las que reconoce parejas, jugadores, licencias o un puesto final, por el título y la forma de las columnas (`assets/detector.js`, `assets/libro.js`) | Las demás; la pantalla nombra cada hoja y dice si se usa o no |

Las columnas que no son de ningún papel reconocido (un teléfono, un correo, una nota…) no se leen ni se publican, estén en la hoja que estén. Lo que la mesa elige en las tarjetas («Así he entendido el archivo», «Así he entendido el libro», «Comprobar el formato») no se guarda en ningún sitio: la próxima vez se pregunta otra vez.

Adónde va cada dato:

- **Nombres** (nombre y apellidos): a la web y a los borradores, dentro del JSON cifrado de cada campeonato.
- **Licencias:** solo dentro del JSON cifrado (`j1_licencia` y `j2_licencia`, contrato 1.2; las del ranking, en su JSON cifrado). Nunca en claro en el repositorio público, ni en índices, ids, nombres de archivo o commits. Los lectores de tablas y libros aceptan un número de 1 a 999999 o la forma `NN/NNNN` (las de otra provincia o vacías cuentan como no federado); cualquier otra cosa bloquea (V21 y T09).
- **Nombre del torneo, fecha, lugar y organizador:** públicos. Si el archivo no trae el nombre del torneo, se usa el nombre del archivo, salvo que parezca un teléfono, un correo o un número largo: entonces bloquea (D13 en el Excel de Access y T27 en tablas y libros) y hay que escribir el nombre. La validación R09 sigue comprobando que no parezca un teléfono.
- **Teléfonos, correos, DNI y direcciones:** no se leen de ningún archivo ni se publican.
- **El original (el Excel o el PDF):** nunca va a `campeonatos-domino` ni a `campeonatos-borradores`. Solo se guarda, si la mesa lo deja marcado, una copia en `programas-domino` (`entregables/del_arbitro/<categoría>/`). `pruebas/probar_publicar.cjs` lo comprueba con el Excel de Access con todas las rondas y con la plantilla oficial.
- **Archivos de prueba:** `pruebas/probar_licencias.cjs` exige que toda licencia de `pruebas/oro/` y de `pruebas/tabla_ejemplo.cjs` lleve la marca de ficticio (vacía, de 90001 a 99999 o `46/ 9001` a `46/ 9999`, con o sin espacio), y `pruebas/probar_sin_personas_reales.cjs` juzga además los nombres.

## Cómo se publica

`publicar.html` es la mesa de control. Trabaja con tres repositorios: `campeonatos-domino` (público, la web), `campeonatos-borradores` (privado, con la misma estructura `datos/`) y `programas-domino` (privado: las copias de lo que se sube y la sección «Archivos», solo dentro de `entregables/`).

1. La mesa abre `publicar.html` y elige el Excel guardado. La página lo lee en el navegador; el Excel no se sube a ningún sitio. Rechaza archivos de más de 25 MB y hojas WEB con más de 300 filas o 80 columnas, y los textos de más de 300 caracteres.
2. La mesa elige el destino: borrador o web. Por defecto es la web si el torneo ya está en ella y borrador si es nuevo.
3. La página escribe con la API de contenidos de GitHub, con el token guardado en el navegador. Solo puede escribir en esos repositorios; en los dos de campeonatos, solo en `datos/indice.json`, `datos/clave.json`, `datos/<id>/jornada_NN.json`, `datos/<id>/actual.json` y `datos/<id>/normativa.pdf.cifrado`, y en la web además `datos/extra-retos.json`, `datos/extra-ejemplos-libro.json` y `datos/extra-federacion-jaume-i.json` (ver «Páginas sueltas con contraseña»). El `<id>` tiene que cumplir `[a-z0-9][a-z0-9-]{2,59}`, y la validación V20 bloquea un `<id>` que lleve el nombre o el apellido de un participante, porque los nombres de carpeta no se cifran. Cualquier otra ruta u otro repositorio se rechaza antes de llamar a GitHub. Para borrar rige la misma lista de rutas.
4. Lo que va a `campeonatos-domino` se cifra en el navegador antes de salir. La última comprobación antes de cada escritura rechaza, sin llamar a GitHub, cualquier archivo para la web que no sea un sobre cifrado (o un `clave.json` bien formado). Los borradores van en claro, porque su repositorio es privado.
5. Cada commit sale con autor y committer «Mesa de control» y el correo noreply de la cuenta (`356692983+JUGUEMOSDOMINO@users.noreply.github.com`), para que no se vea el correo real. Los mensajes llevan solo la acción y el id (por ejemplo «Ocultar sp-2026-27»), nunca nombres de personas.
6. El token solo se envía a `https://api.github.com`. Si GitHub responde 401, la página lo borra del navegador y lo avisa.
7. Los textos del Excel y de los JSON se pintan siempre como texto, nunca como HTML. Los enlaces externos solo se aceptan con `https://` y llevan `rel="noopener noreferrer"`.
8. Todo lo que borra o mueve pide confirmación: publicar un borrador, ocultar y eliminar. Eliminar exige escribir el id del campeonato.

### Orden de escritura

Cuando una acción toca varios archivos, la web pública no debe apuntar nunca a archivos que no existen:

- Subir o publicar: primero `jornada_NN.json`, luego `actual.json` y al final `indice.json`.
- Publicar un borrador: copia los archivos a la web (`jornada_NN.json` y `actual.json`), lo añade a `indice.json` de la web, lo quita de `indice.json` de borradores y solo al final borra sus archivos de borradores. La normativa de un borrador, si la hubiera, ni se copia ni se borra. La web nunca apunta a archivos que no existen.
- Ocultar: copia los archivos a borradores (descifrados) y apunta el borrador en su `indice.json`; después quita el torneo de `indice.json` de la web y solo al final borra sus archivos de la web, la normativa incluida. La normativa no pasa a borradores.
- Eliminar: quita el torneo de `indice.json` y luego borra sus archivos.
- Editar: primero `actual.json`, al final `indice.json`.
- Poner o cambiar la contraseña: primero los archivos de cada campeonato, después `indice.json` y al final `clave.json`. Ver «Cambiarla».

Si algo falla a medias, la página dice qué quedó hecho y ofrece «Reintentar» con los pasos que faltan. Si se cierra la página antes, las carpetas que queden en la web o en borradores sin entrada en su `indice.json` salen en la lista como restos, para eliminarlas.

## Borradores

`campeonatos-borradores` es privado. Una persona sin el token no ve nada de él.

- Ver un borrador: `torneo.html?t=<id>&borrador=1` lee los datos de `campeonatos-borradores` con la API de GitHub y el token guardado en ese navegador. Sin token, con un token que no llega al repositorio o si algo falla, la página dice que es un borrador privado y no enseña nada, ni siquiera el nombre. El código de la página es público; los datos no.
- Publicar un borrador cifra sus archivos, los copia a `campeonatos-domino` y lo añade a `indice.json`. Después quita el borrador de `indice.json` de borradores y borra sus archivos de `campeonatos-borradores`: queda solo en la web. Solo borra los de ese campeonato (`datos/<id>/jornada_NN.json` y `actual.json`); lo borrado sigue en el historial de git del repositorio privado.
- Ocultar un campeonato lo copia a borradores y lo quita de la web. Sus archivos siguen en el historial de git de `campeonatos-domino`, que es público: quien sepa buscar en el historial puede verlos. Ocultar retira un campeonato de la portada. Un dato publicado por error sigue en el historial después de ocultarlo; para quitarlo hay que reescribir el historial, como se hizo el 15/11/2026.
- Nunca entra un Excel en `campeonatos-borradores`, igual que en el repositorio público. Los borradores pueden llevar el nombre completo (con segundo apellido), como la web; la validación V06 se aplica en los dos casos, también al segundo apellido (sin cifras ni «@», hasta 60 letras).

## La contraseña de la web

GitHub Pages es estático y el repositorio es público: cualquiera puede descargar los archivos de `datos/` sin pasar por la web. Una pantalla que tape la página no protegería nada, así que lo publicado va cifrado y la web lo descifra en el navegador de quien tiene la contraseña.

### Cómo funciona

- `assets/cifra.js` usa WebCrypto, sin librerías. La clave sale de la contraseña con PBKDF2-SHA-256, 600 000 iteraciones y una sal aleatoria de 16 bytes. Cada archivo se cifra con AES-256-GCM y un IV aleatorio de 12 bytes.
- `datos/clave.json` es público. Lleva la versión, el algoritmo, las iteraciones, la sal y un verificador: una frase fija cifrada con la clave. Con él la web sabe si una contraseña es la buena. No lleva la contraseña ni la clave.
- Cada JSON publicado, `indice.json` incluido, es un sobre `{"v":1,"iv":"…","ct":"…"}` en base64. La normativa va igual, en `datos/<id>/normativa.pdf.cifrado`.
- La web, sin clave en el dispositivo, enseña solo la pantalla de contraseña. Con «Recordar en este dispositivo» (marcada por defecto) guarda la clave derivada en `localStorage`; sin marcarla, en `sessionStorage`, que se borra al cerrar la pestaña. Nunca guarda la contraseña. El botón «Olvidar contraseña en este dispositivo» del pie la borra. En `localStorage` la web guarda también, si la persona pulsa «Soy yo» en Resumen, el número de su pareja o jugador, una clave por campeonato (`tumesa.quien:<id>`). Ningún nombre ni otro dato; «No soy yo» lo borra y, si el navegador lo impide, no pasa nada. Ese código vive en `assets/cifra.js`, igual que el de la clave.
- Si la clave guardada ya no abre `clave.json` (la mesa cambió la contraseña), la web la borra y pide la nueva.
- La web no lee un archivo en claro. Mientras `datos/clave.json` no exista, dice que se está preparando y no enseña nada.
- La normativa se descifra en el navegador y se descarga como archivo (un `blob`), sin iframe ni visor.

### Páginas sueltas con contraseña

`retos.html` (ejemplos y jugadas del libro), `ejemplos-libro.html` (casos prácticos de la normativa) y `federacion-jaume-i.html` (federación y clubes) son cáscaras: no llevan su contenido. Va cifrado, como lo demás, en `datos/extra-<página>.json`. Sin clave enseñan la misma pantalla de contraseña que la web; con clave, lo descifran y lo pintan; si el archivo no existe, dicen «Este contenido se está preparando.» y nada más.

- Formato antes de cifrar: `{ "tipo": "extra", "pagina": "ejemplos-libro" | "federacion-jaume-i", "html": "…" }` o `{ "tipo": "extra", "pagina": "retos", "anexos": [ … ] }` (la lista de ejemplos que antes iba dentro de `assets/retos.js`).
- `assets/extras.js` limpia el HTML con una lista cerrada de etiquetas y atributos: fuera `<script>`, `<style>`, `style="…"`, `on…=`, iframes, formularios, SVG y enlaces o imágenes de otras webs (solo direcciones de esta web o imágenes `data:`). Lo pinta con `createElement`, nunca como HTML, y lo vuelve a limpiar al pintarlo. La CSP no cambia.
- Se sube desde «Subir archivo» de `publicar.html`: la mesa reconoce por lo que lleva dentro el `.html` de una de esas páginas o el `retos.js` (lee su lista «anexos» sin ejecutarla), pide confirmar la página, rechaza el archivo si lleva código, estilos dentro o enlaces a otras webs, y lo sube cifrado en el navegador. Nunca en claro y sin copia en programas-domino.
- «Cambiar la contraseña» y «Cifrar lo publicado» vuelven a cifrar también estos tres archivos.
- Los escudos de `img/jaume-i/` siguen en claro: son imágenes públicas de la federación y de sus clubes. `jugar.html` no está cifrada: no lleva texto del libro.

### Qué protege

Sin la contraseña no se puede leer nada de lo publicado: ni en la web, ni en el repositorio, ni en la caché de GitHub, de un buscador o de un archivo de internet como la Wayback Machine. Todos ellos solo ven sobres cifrados. Los nombres de archivo y de carpeta son los ids de los campeonatos (`sp-2026-27`), que no nombran a nadie.

### Qué no protege

- La contraseña es compartida: la tienen todos los jugadores. Si alguien la reenvía, quien la reciba lo puede leer todo, y no hay forma de saber quién la pasó. Entonces la única defensa es cambiarla.
- Quien la tuvo puede haber guardado copias de lo que vio. Cambiarla protege lo que se publique después, no lo que ya se leyó.
- Una contraseña débil se puede adivinar probando, sin límite de intentos y sin conexión, porque `clave.json` es público. Por eso la mesa propone una frase de cinco palabras al azar de una lista de 2 444 (unos 56 bits) y no acepta menos de 14 caracteres. Las 600 000 iteraciones encarecen cada intento.
- «Soy yo» (toda la web) guarda en `localStorage`, con la clave `tumesa.yo`, solo el código de persona (9 caracteres del alfabeto de los códigos, comprobados antes de guardar): nunca un nombre ni una licencia, y no se usan cookies. Lo escribe un único sitio (`Cifra.guardarYo`, en `assets/cifra.js`); la web solo pide guardar, leer o borrar. El código no sale del navegador: se compara aquí con `datos/personas.json` y con la columna `codigo` del ranking, ya descifrados. Sin `datos/personas.json` (o si no se descifra), la ficha del ranking sigue ofreciendo «Soy yo» con el código de su fila, sin seguir alias. «No soy yo» lo borra; si el navegador no deja guardar o leer, la web sigue como si no hubiera nada guardado. En los campeonatos sin códigos de persona sigue guardándose solo el número, por campeonato (`tumesa.quien:<campeonato>`). `pruebas/probar_seguridad.cjs` comprueba que `cifra.js` solo guarda un código válido, que lo escribe un único sitio y que ninguna página usa `document.cookie`; `pruebas/probar_soy_yo.cjs` lo comprueba en el navegador.
- La búsqueda de la portada y del ranking (`assets/buscar.js`) corre en el navegador sobre lo ya descifrado: no guarda nada en `localStorage` ni `sessionStorage` y no sale a ningún servidor. Lo que se escribe queda en la dirección (`?q=…`), y por tanto en el historial de ese navegador y en el enlace si la persona lo comparte; si escribe una licencia, ahí queda. Con `no-referrer`, la dirección no se manda a otras webs. El resultado «Ranking: puesto N» de la portada lleva a la ficha por la fila (`?j=`), no por la licencia.
- Se ve lo que no va cifrado: que la web existe, cuántos campeonatos hay (una carpeta por id), cuántas jornadas tiene cada uno, el tamaño aproximado de cada archivo y cuándo se publica (el historial de git).
- Lo que se publicó en claro antes de la contraseña sigue en el historial de git y en las copias que alguien hiciera entonces. Hay que reescribir el historial y pedir la retirada de las copias que se encuentren.
- Quien tenga el token puede cambiar `assets/*.js` y robar la contraseña de quien la escriba después. Por eso el token no se comparte (ver «El token»).

### Cambiarla

Conviene cambiarla si se sospecha que ha llegado a quien no debía, al empezar una temporada nueva o si cambian los jugadores.

1. En `publicar.html`, paso 2, pulsa «Cambiar la contraseña».
2. La página propone una frase de cinco palabras sacadas al azar con `crypto.getRandomValues`. «Proponer otra» saca otra. Se puede escribir otra contraseña, de 14 caracteres o más.
3. Apúntala, marca «La he apuntado en un sitio seguro» y pulsa «Cifrar con esta contraseña».
4. La página guarda la clave nueva en ese navegador como cambio pendiente y vuelve a cifrar todo lo publicado: primero los archivos de cada campeonato, después `indice.json` y al final `clave.json`. Hasta ese último paso la web sigue funcionando con la contraseña de antes para casi todo; cuando sube `clave.json`, pide la nueva.
5. Si algo falla a medias, la página dice qué quedó hecho y ofrece «Reintentar». Si se cierra antes, al volver a abrirla en el mismo navegador sale «Hay un cambio de contraseña a medias» y el botón «Terminar el cambio». Cada paso mira el archivo antes de tocarlo: lo que ya está con la clave nueva no se vuelve a escribir.
6. Pasa la contraseña nueva a los jugadores. Quien tenga guardada la de antes verá «La contraseña de la web ha cambiado. Escribe la nueva.»

«Cifrar lo publicado» cifra con la contraseña de ahora los JSON que haya en claro en la web, por ejemplo los de antes de tener contraseña. Lo que ya va cifrado no lo toca.

Si la contraseña se pierde y ningún navegador de la mesa la tiene guardada, lo publicado no se puede descifrar. Hay que eliminar los campeonatos de la web, poner una contraseña nueva y volver a publicarlos desde los Excel.

## Qué protege el sitio

GitHub Pages no deja poner cabeceras HTTP, así que cada página lleva `<meta>`:

- `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://api.github.com; object-src 'none'; base-uri 'none'; form-action 'none'`. No hay scripts ni estilos en línea. El cifrado no ha necesitado cambiarla: WebCrypto no depende de la CSP y la descarga de la normativa (un enlace `blob:` con `download`) no es una navegación. La pantalla de contraseña es un `<form>` que no se envía (se cancela en JavaScript), así que `form-action 'none'` no le afecta. `pruebas/probar_seguridad.cjs` lo comprueba sin violaciones.
- **Dos páginas cambian la CSP: `resultado.html` (la de los jugadores) y `envios.html` (el panel de envíos de la mesa de control)**, las únicas que hablan con el intermediario de resultados. `envios.html` lleva exactamente la misma CSP y la misma `<meta name="intermediario">` que `resultado.html` (nada de GitHub: el token de GitHub no puede salir de esa página aunque `assets/mesa.js` esté cargado). `publicar.html` no cambia su CSP. Cada una lleva el mismo texto con `connect-src 'self' https://resultados.mesa-domino.workers.dev` (sin `https://api.github.com`, que no usa) y, en la línea de al lado, `<meta name="intermediario">` con esa misma dirección: son las dos únicas líneas que cambiar si cambia el subdominio de la cuenta de Cloudflare. `pruebas/probar_seguridad.cjs` falla si la dirección no es `<nombre del Worker de intermediario/wrangler.toml>.<subdominio>.workers.dev`, si las dos líneas no coinciden, si cualquier otra página la lleva, si alguna CSP lleva un comodín o `unsafe-*`, y si alguna página tiene script o estilo en línea.
- `referrer` con `no-referrer`.
- `robots` con `noindex, nofollow`, `googlebot` con `noarchive, nosnippet` y un `robots.txt` con `Disallow: /`.

Límites que conviene conocer:

- `frame-ancestors` no funciona en un `<meta>`, así que no se puede impedir que otra web enmarque estas páginas. Hace falta una cabecera HTTP, que GitHub Pages no ofrece.
- El `robots.txt` de un sitio de proyecto vive en `/campeonatos-domino/robots.txt`, no en la raíz del dominio, y los buscadores solo leen la raíz. Lo que de verdad pide que no se indexe es el `<meta name="robots">`. Ninguna de las dos cosas oculta el sitio: cualquiera con el enlace lo ve, y el repositorio es público.
- La CSP no protege de un token robado. Con permiso de escritura en el repositorio se pueden cambiar también `assets/*.js`, y esos scripts son de origen `'self'`.
- `noindex`, `noarchive` y `robots.txt` son peticiones que los buscadores serios respetan y otros no. Lo que protege los datos es el cifrado.

## El token

Es un token fine-grained de GitHub con este alcance:

- los tres repositorios `JUGUEMOSDOMINO/campeonatos-domino`, `JUGUEMOSDOMINO/campeonatos-borradores` y `JUGUEMOSDOMINO/programas-domino` (este, para las copias privadas y la sección «Archivos»), y ningún otro, en «Repository access» (Only select repositories);
- permiso «Contents: Read and write» y ningún otro;
- caduca en noviembre de 2027.

Se pega una vez en `publicar.html`, en el equipo de la mesa, y se queda en el `localStorage` de ese navegador. No se manda por WhatsApp ni por correo, ni se escribe en el Excel o en el repositorio. Con el token se ven los borradores desde ese navegador. El token y la contraseña de la web son cosas distintas: la contraseña se reparte a los jugadores, el token no sale nunca del equipo de la mesa.

Si el token no tiene acceso a `campeonatos-borradores` o a `programas-domino`, al guardarlo la página avisa de cuál falta («Repository access»); la lista de borradores y la sección «Archivos» lo repiten y el resto de la página sigue funcionando: se puede subir a la web, ver, editar y eliminar lo que ya está en ella. Ocultar necesita los dos repositorios y se detiene en el primer paso, sin cambiar nada. Si solo puede leer, avisa de que falta «Contents: Read and write».

### La sección «Archivos» (programas-domino)

Sirve para descargar lo que hay en `programas-domino/entregables/` sin entrar en GitHub. Lo que sube el árbitro se hace con «Subir archivo» (paso 4 de `publicar.html`). `programas-domino` es privado y lo lleva el mismo token, en el navegador, con la API de GitHub. Lo hace `assets/archivos.js`; todo lo que sale hacia GitHub pasa por `Mesa.llamar` (`assets/mesa.js`), que solo manda el token a `api.github.com`.

- Lee `entregables/DESCARGAS.md` (una línea por archivo: ruta, frase y fecha, bajo su categoría) y enseña por categorías los archivos que tienen línea. Descarga con la API (`/git/blobs/<sha>`): nada sale a otro dominio.
- Solo se lee dentro de `entregables/` (sin `..`) y solo se escribe `entregables/del_arbitro/<categoría>/<archivo>` (la carpeta es una de seis fijas; «Mantenimiento» no se puede elegir) y `entregables/DESCARGAS.md`. No se borra nada. Dentro de esas rutas, el archivo de nombres de los jugadores (ver más abajo) lo escribe solo su función, no «Subir archivo». `probar_archivos.cjs` lo prueba.
- «Subir archivo» (un solo campo para todo) reconoce el archivo por lo que lleva dentro, dice qué va a hacer y espera confirmación. El original del árbitro (Excel, PDF…) nunca va a `campeonatos-domino`: a la web solo llegan datos cifrados (lo de siempre). Su copia va siempre a `programas-domino`, a `entregables/del_arbitro/<categoría>/`, con su línea en `DESCARGAS.md` en esa categoría (los campeonatos, a `torneos/`; el ranking, a `ranking-fvd/`). Lo que no se publica (otro archivo, uno no reconocido o con errores) solo se guarda, con categoría y descripción (sugeridas si es un archivo de los de siempre). `probar_publicar.cjs` comprueba que a la web y a borradores solo van datos. Ahí sí pueden ir Excel con datos de jugadores, porque el repositorio es privado.
- La fecha y hora de cada archivo (último commit que lo tocó) se pide con una sola consulta GraphQL (`POST https://api.github.com/graphql`, `Mesa.fechasEntregables`), con un alias por ruta y las rutas como variables, en lotes de 50. Solo se lee, solo en `programas-domino` y solo de rutas de `entregables/`; lo cubre el mismo permiso «Contents: Read». Si falla, la lista sale con «Fecha no disponible».
- Si el token no tiene `programas-domino`, la sección lo dice y explica cómo añadirlo (edita el token, «Repository access», y «Contents: Read and write»). La página no pide ni guarda ningún otro token.

### El archivo de nombres de los jugadores (programas-domino)

El panel recuerda cómo se registró cada jugador en cada campeonato (por ejemplo «Matilde Ruiz Soler» en uno y «Maty Ruiz» en otro), lo que el árbitro decidió al identificar a quien no encontraba en la lista del ranking (o marcó como no federado). Lo guarda en un solo archivo, `entregables/del_arbitro/ranking-fvd/nombres_jugadores.json` de `programas-domino`. Lleva nombres reales (nombre de pila, apellidos tal como venían en cada archivo, el nombre del campeonato y su fecha) y el código interno de cada jugador; no lleva licencias, teléfonos ni correos, y el panel rechaza un archivo con cifras o «@» en un nombre. El formato está documentado en la cabecera de `assets/nombres.js`. En cuanto lleva códigos de persona, el archivo es de la versión 2: un panel anterior a los códigos (que solo lee la 1) lo rechaza en lugar de guardarlo sin ellos. Se leen la 1 y la 2, y los campos de primer nivel que el programa no conoce se conservan al escribir.

- Solo se escribe ese archivo, con su ruta exacta, en `programas-domino` y en la rama `main` (`Mesa.guardarNombres`, en `assets/mesa.js`). No es una ruta nueva que se abra a otras: `campeonatos-domino` (público) y `campeonatos-borradores` rechazan esa ruta y cualquier otra fuera de las de siempre, y en `programas-domino` sigue valiendo solo `entregables/del_arbitro/<categoría>/<archivo>` y `entregables/DESCARGAS.md`. «Subir archivo» no puede sustituirlo con otro del mismo nombre.
- Nunca va al repositorio público: ni entero, ni a trozos, ni dentro de un JSON de campeonato. A la web solo llega lo de siempre (el campeonato con el nombre que eligió el árbitro y, desde el contrato 1.2, las licencias de sus participantes, y el ranking, todo cifrado). En el ranking cada jugador sale con el nombre que trae el Excel del ranking (el de las licencias de la Federación): el panel no lo cambia. En la página de cada campeonato sale cada persona entera, con el segundo apellido que se registró (o con el que el árbitro elija en esa tarjeta). Del archivo de nombres solo sale, dentro del ranking cifrado, la lista de otras formas de cada jugador con licencia (`otros_nombres`, contrato 1.5: las distintas de ese nombre, cada una con su campeonato), que la ficha enseña como «También aparece como».
- Cada guardado lleva el sha de lo que se leyó. Si otra mesa guardó entre medias, la página relee el archivo, vuelve a aplicar las mismas operaciones (sumar formas, marcar no federados) y lo intenta una vez más; si vuelve a chocar, lo dice y deja «Reintentar». Un archivo dañado no se toca.
- El commit sale con autor «Mesa de control» y el mensaje «Nombres de los jugadores», sin nombres. El historial del repositorio privado conserva las versiones anteriores.
- El Excel del ranking que el panel lee en el ordenador (para buscar jugadores, para el primer relleno y para las formas de cada torneo) es el del árbitro, `entregables/del_arbitro/ranking-fvd/Ranking_FVD_AAAA-AA.xlsx`; solo si no existe usa la copia antigua de `entregables/ranking/` y lo avisa en pantalla (`Mesa.rankingExcel` es el único sitio que lo decide). Al publicar el ranking, el panel toma de ese Excel las formas del nombre de cada jugador en cada torneo cargado (también los de sus propios programas, que traen licencia), añade al archivo de nombres las que faltan (con su campeonato y fecha) y con todas saca las otras formas de cada jugador para su ficha. Nada de esto cambia a quién pertenecen los puntos ni el nombre de nadie en el ranking. Los archivos antiguos que traen un «nombre fijado» se leen igual y se conserva ese campo, pero ya no se usa.
- Se guarda dentro del mismo paso «Confirmar» de la subida de un campeonato y de la publicación del ranking, y el plan dice antes qué va a pasar («Se guardan 3 nombres nuevos»). Si no existe, la página lo crea la primera vez a partir de los torneos que ya están cargados en el Excel del ranking del árbitro (`entregables/del_arbitro/ranking-fvd/`), en el navegador, y anota su línea en `DESCARGAS.md`, en «Ranking FVD».
- Lo que el árbitro escribe a mano (un nombre elegido) se pinta siempre como texto y nunca se evalúa. `pruebas/probar_nombres_mesa.cjs` comprueba las rutas, el sha y que nada de esto llegue al público ni a borradores.

### Código de persona y `datos/personas.json`

Cada persona (federada o no) tiene un código interno de 8 caracteres al azar más uno de control (`assets/persona.js`). Sale de `crypto.getRandomValues`, nunca del nombre ni de la licencia. Se guarda en el archivo privado de nombres, junto a las formas de su nombre y el campeonato donde salió cada una; allí también viven, como hasta ahora, las licencias que el panel ya manejaba.

- A la web llega solo en dos sitios, siempre cifrado con la contraseña de la web: `datos/personas.json` (por campeonato y número de pareja o jugador, solo códigos y alias; ni nombres ni licencias) y la columna `codigo` del ranking (contrato 1.6, junto a `apellido2`, que es el segundo apellido tal como viene en el Excel). Los campeonatos están en contrato 1.2: no llevan códigos. Nunca hay un código al lado de un nombre en un archivo en claro.
- `datos/personas.json` solo lo escribe el panel (`Mesa.actualizarPersonas`): lee, calcula con lo último que haya y escribe con el sha de lo leído; si otra mesa escribió entre medias, vuelve a leer (hasta cuatro veces). La entrada de un campeonato se sustituye entera cada vez que cambian sus parejas, y se quita al ocultar o eliminar el campeonato; la revisión también quita los campeonatos que ya no están en el índice de la web; el mapa de alias se reescribe entero desde el archivo de nombres. Si el archivo de nombres no se puede leer (un 403, un error de GitHub, un archivo dañado), el paso falla y sale «Reintentar», sin tocar la entrada. Si el token no llega a programas-domino, la entrada solo se deja cuando los participantes son los mismos que había; si no, se quita, para que ningún código señale a otra persona. Cambiar la contraseña lo vuelve a cifrar. No se puede borrar desde el panel.
- En la web, el buscador une por código a quien sale con dos grafías (una sola tarjeta). Dos códigos distintos nunca se unen por el nombre; solo lo que aún no tiene código se une como antes, por nombre.
- La revisión de los campeonatos ya publicados (apartado 6 de `publicar.html`) descifra en el navegador, usa el mismo reconocimiento que la subida y pregunta solo lo no seguro, siempre con una respuesta propuesta. Todo se calcula en el navegador de la mesa; nada sube sin cifrar.
- El apartado 6 también deja buscar a una persona (por nombre, licencia o código), ver y copiar su código, cambiar cómo sale su nombre en cada campeonato y en el ranking por separado, corregir una licencia, unir dos personas y separar lo que se unió por error. Todo se guarda en el archivo privado de nombres (`nom`, `lic`, alias) y, de ahí, solo lo de siempre llega a la web, cifrado: los archivos de ESE campeonato con el nombre cambiado (sin tocar resultados, lista `jornadas` ni fechas `publicado`), la fila del ranking y `datos/personas.json` (códigos y alias, nunca nombres). Cada paso se hace con el sha de lo leído y se puede repetir: «Reintentar» termina solo lo que faltaba. Dos personas de la lista del ranking no se unen nunca; dos no federados con el mismo nombre en campeonatos distintos tampoco se unen solos: la revisión pregunta, dice en qué campeonato se vio cada uno y propone «la misma persona»; lo que conteste el árbitro se guarda (se unen, o queda anotado que son distintas) y no se vuelve a preguntar; al unir, el código que deja de usarse pasa a alias y sigue resolviendo; al separar, el árbitro elige qué códigos de esos se lleva la persona nueva (por defecto, el último que se unió), para que un «Soy yo» guardado con uno de ellos marque a quien le toca.
- Lo corregido se aplica solo cuando un archivo nuevo trae lo mismo que traía entonces. Si trae otro nombre, la página avisa, enseña los dos y deja elegir; mientras no se elija, sale el del archivo y lo guardado no se toca (nunca se pisa en silencio).
- `pruebas/probar_persona.cjs` comprueba el código (cualquier cambio de un carácter y cualquier intercambio de dos seguidos se detectan), `probar_personas_mesa.cjs` las escrituras con sha, `probar_personas.cjs` la revisión de punta a punta y `probar_personas_apartado.cjs` el buscador, los cambios de nombre, la licencia, unir y separar, y los archivos que no coinciden con lo guardado.

### Rotarlo

Conviene hacerlo antes de que caduque, o si cambia el equipo de la mesa.

1. En GitHub: Settings, Developer settings, Personal access tokens, Fine-grained tokens. Crea uno nuevo con el alcance de arriba (los tres repositorios) y una caducidad nueva, o usa «Regenerate token» en el existente.
2. En `publicar.html`, pulsa «Quitar el token», pega el nuevo y pulsa «Guardar y comprobar». La página comprueba los tres repositorios.
3. Borra el token antiguo en la misma pantalla de GitHub.
4. Anota la nueva fecha de caducidad en esta página y en la guía.

Si el token caduca o se pierde sin avisar, la página lo dice («GitHub no acepta el token…») y lo borra del navegador. No se pierde nada: se crea uno nuevo y se repite la acción.

### Si se filtra

Un token filtrado da acceso de escritura a la web y a los borradores privados. No da la contraseña de la web, pero quien lo tenga puede cambiar `assets/*.js` para robarla.

1. Revócalo ya: GitHub, Settings, Developer settings, Fine-grained tokens, Delete. Es lo único urgente.
2. Mira los commits recientes de los dos repositorios. Los de la mesa llevan autor «Mesa de control» y mensajes como «Publicar <id>: jornada N», «Borrador <id>: jornada N», «Publicar borrador <id>», «Ocultar <id>», «Editar <id>», «Eliminar <id>», «Normativa <id>», «Quitar normativa <id>», «Poner contraseña a la web», «Cambiar la contraseña de la web» o «Cifrar lo publicado». Cualquier otro commit, o uno que toque algo fuera de `datos/`, hay que revisarlo.
3. Si hay cambios que no son nuestros, restáuralos con `git revert` o repón los archivos desde el último commit bueno. Presta atención a `assets/` y a las páginas HTML.
4. Lee los borradores por si alguien los ha copiado: contienen lo mismo que la web, pero aún sin publicar.
5. Crea un token nuevo como se explica arriba.
6. Mira el registro de seguridad de la cuenta (Settings, Security log) por si se ha usado en algo más.
7. Si alguien tocó `assets/` o las páginas, da la contraseña de la web por perdida: cámbiala cuando todo esté restaurado.

**`intermediario/`** es el código de un servicio aparte (Cloudflare Workers y D1 en la UE) para que los jugadores del Súper Prestigio envíen el resultado de su mesa; aún no está desplegado y solo lo usa `resultado.html` (ver «La pantalla del jugador»), no ve resultados, nombres ni códigos de persona (solo sobres cifrados y marcas opacas), de la IP solo guarda una huella con clave secreta (se borra a las 24 h y puede durar hasta 48 h) y ningún secreto entra aquí nunca (ver `intermediario/DESPLIEGUE.md`).

### La pantalla del jugador (`resultado.html`, `assets/envios.js`)

Es la única página que habla con el intermediario, y por eso la única con otra CSP (ver «Qué protege el sitio»). Está detrás de la contraseña de la web, como las demás, y no está enlazada desde ninguna otra: la mesa da el enlace `resultado.html?t=<id del campeonato>`.

- El jugador entra con su código personal de envío (2 letras y 4 cifras, la última de control; distinto del código de persona). El navegador comprueba la cifra antes de enviar: un código mal escrito no sale. Con un código que no existe, el servidor y la pantalla dicen lo mismo que con uno mal escrito.
- Lo que sale hacia el intermediario, siempre por `POST` y con el código solo en el cuerpo (nunca en la dirección): el código, el grupo y la mesa, un sobre cifrado y una marca. El resultado no sale en claro. El sobre y la marca los calcula el navegador con una clave de envíos (`K_env`): 32 bytes aleatorios por campeonato, guardados en `datos/<id>/envios.json`, que va cifrado con la clave de la web como el resto de datos (descifrado: `{ "version": 1, "k_env": "<base64url>" }`). El intermediario no la ve y quien no tiene la contraseña de la web no puede leer ese archivo ni, por tanto, abrir un sobre. `assets/envios.js` no deriva nada de la clave de la web: si el archivo falta o está dañado, la pantalla dice que los envíos aún no están abiertos y no deja enviar. Si se cambia la contraseña de la web, `K_env` no cambia: solo hay que recifrar `envios.json` con la clave nueva (lo hace el panel al cambiar la contraseña, como con el resto de archivos de `datos/`), y los sellos, sobres y listas del campeonato en curso siguen valiendo. Quien conozca `K_env` puede abrir los sobres de ese campeonato: se pierde con el campeonato (no se reutiliza entre campeonatos).
- Además de un resultado, el jugador puede enviar «No se ha jugado» (el texto `NO-JUGADA`, cifrado igual que un resultado; si las dos parejas lo envían, coincide como cualquier otro). Si el árbitro ya marcó la partida como no jugada, la pantalla lo dice y no pide nada.
- La pantalla no se pinta dentro de otra página (marco o iframe: sería un clic engañoso) y no se fía de lo que contesta el intermediario: lo que no es texto, un número razonable o una jornada de 1 a 99 no se pinta ni va a ninguna ruta, y si algo no se puede pintar sale el aviso de error de siempre, nunca un «Comprobando…» eterno. El texto del sobre se rellena hasta 32 bytes para que todos midan igual, y los tantos van de 0 a 899 (pareja ganadora) y de 0 a 898 (perdedora).
- La pantalla no guarda nada: ni el código, ni el resultado, ni un nombre; no usa `localStorage`, `sessionStorage`, cookies ni la caché. El código vive en una variable mientras la página está abierta y se borra al pulsar «Usar otro código».
- Solo enseña la mesa de ese jugador (su pareja y la contraria, con el nombre corto que ya sale en la web) y su propio envío. Nada de otras mesas, de los envíos de la otra pareja ni de sus códigos.
- Cuando lo que envía no coincide con lo de otro jugador de su mesa, sea de su pareja o de la rival, lo dice en el acto («Tu resultado no coincide con el de otro jugador de esta mesa. Habladlo entre vosotros y, si hace falta, avisad al árbitro.»). Sale del `motivo` `discrepancia` que `/yo` ya daba a todos los envíos de la mesa en cuanto hay dos marcas distintas (`intermediario/test/aviso.test.js`): no hay ninguna petición nueva ni dato nuevo, y la pantalla no recibe ni enseña el resultado, la marca, el sello ni la identidad del otro. Lo único que se puede sondear con ello es «lo que he enviado, ¿coincide con lo de todos los demás?», y lo frenan los 20 envíos aceptados al día por código (y 60 peticiones por minuto y red); antes ya se podía ver con el estado «provisional».
- Si el intermediario no responde o está en pausa, dice que se avise al árbitro y la web sigue igual; el árbitro sube el resultado como siempre.
- `pruebas/probar_resultado.cjs` la prueba en un navegador contra un intermediario simulado en la propia prueba (nunca la red real), a 320 px y a 1000 px, `probar_envios.cjs` comprueba el código de control contra el del servidor y el formato del sobre y de la marca, y `probar_seguridad.cjs` lo de la CSP, el único `fetch` y que no se guarda nada.

### Códigos de envío de los jugadores (`assets/codigos.js`)

Módulo sin dependencias, red ni almacenamiento que usa el panel de envíos (`envios.html`) para generar los códigos de envío, calcular el sello de una persona (`HMAC(K_env, "s|"+t+"|"+códigoPersona)[0..16]`, el que ya describe `intermediario/API.md`) y saber qué sellos entran al regenerar todo el campeonato, una mesa, una pareja o un jugador. Los códigos salen de `crypto.getRandomValues` sin sesgo, se muestran una sola vez al generarlos y no se guardan en ningún sitio (el Worker solo guarda su huella). Un jugador sin código de persona no entra en ningún alcance y se devuelve aparte como «sin identificar». `pruebas/probar_codigos.cjs` lo comprueba, también contra el validador del Worker.

### El juicio de una mesa (`assets/juicio.js`)

Módulo puro, sin red ni almacenamiento (lo usa `assets/revision.js`, del panel de envíos), para que el panel diga qué han enviado de verdad los jugadores de una mesa: coinciden, solo ha enviado una pareja, las parejas no coinciden, dos jugadores de la misma pareja no coinciden, envío ilegible, «No se ha jugado» frente a un resultado, marca de un resultado con el sobre de otro, sobre de otra mesa, tantos fuera de cota y orientación izquierda/derecha invertida. **Nunca se fía del servidor**: el Worker solo compara marcas (el contenido va cifrado), así que cada envío se abre con `Envios.abrir()` y solo cuenta lo que se abre; de lo que escribe el servidor solo se lee que un envío esté descartado (decisión del árbitro o `lista_cambiada`) y se avisa cuando el servidor opina otra cosa. `pruebas/probar_juicio.cjs` lo comprueba caso por caso.

### El panel de envíos (`envios.html`)

Es la página de la mesa de control para los envíos de los jugadores del Súper Prestigio: reparte los códigos, lee lo que llega y prepara los resultados para el Excel. Está detrás de la contraseña de la web, no está enlazada desde la portada (se llega desde `publicar.html`, paso 9) y solo habla con el intermediario.

- **Dos tokens, un apartado.** El token de GitHub y el del intermediario se guardan en el mismo apartado «1. Conexión» de `publicar.html`, cada uno con su «Quitar», y justo debajo un aviso en rojo: «Quita los tokens al terminar la jornada, sobre todo si el ordenador no es tuyo.» `publicar.html` solo guarda el del intermediario (no habla con el Worker); `envios.html` lo lee, lo manda solo en la cabecera `Authorization` a la dirección de su `<meta>` (`assets/buzon.js`, único `fetch`, sin cookies, sin caché y sin referer) y, si el intermediario contesta `401`, lo borra del navegador. `assets/mesa.js` nunca lo lee para mandarlo.
- **`envios.json` (K_env).** Lo crea `publicar.html`, paso 9, «Abrir los envíos de este campeonato» (`Mesa.abrirEnvios`): lee; si existe y vale, lo usa; si está dañado, se para y avisa sin sobrescribir; si no existe, escribe 32 bytes al azar cifrados con la clave de la web **sin `sha`**, de modo que GitHub rechaza (422) la escritura si otra mesa de control lo creó a la vez, y entonces se adopta el de la otra. Un campeonato, una K_env: no hay botón para regenerarla. Al cambiar la contraseña se recifra (misma K_env); al eliminar un campeonato se borra; al ocultarlo se deja.
- **Los códigos de los jugadores** se generan en el navegador, se mandan al intermediario (de 200 en 200, repetible con los mismos códigos si se corta) y **se enseñan una sola vez**. Solo viven en la memoria de la página: ni almacenamiento del navegador, ni cookies, ni dirección, ni título, ni atributos `data-*`, ni consola. Se vacían con «Ya los he guardado» (con confirmación) y al salir de la página (`pagehide`); mientras haya alguno en pantalla, cerrar o recargar avisa. «Imprimir tiras» imprime en la misma página (sin ventana nueva) y avisa antes: «Si eliges Guardar como PDF, ese archivo contiene los códigos.» Regenerar un código (un jugador, una pareja, una mesa o todo el campeonato) tiene su confirmación, más fuerte cuanto más grande (todo el campeonato pide escribir `REGENERAR`). Un jugador sin código de persona no recibe código hasta que se identifique en el paso 6 de `publicar.html`.
- **Nunca se fía del servidor.** Cada mesa se vuelve a juzgar en el navegador con `assets/juicio.js` (vía `assets/revision.js`): un «aceptado» del servidor solo vale como resultado si su sobre abre y su marca cuadra. Los sellos salen siempre del código de persona ya resuelto con los alias de `personas.json`.
- **No escribe nada en la web.** Los resultados aceptados salen como un bloque de texto (una línea por mesa, columnas B a G de la hoja P.k) para pegarlo en el Excel; «No se ha jugado» no lleva línea y se avisa de marcar NO DISPUTADO a mano (la columna H no se toca). Lo que la mesa de control escribe a mano solo vive en la memoria de la página. Las acciones sobre los envíos (aceptar, descartar) van al intermediario paso a paso, cada una idempotente, y cada una lleva la versión del envío que se leyó (`visto`; solo «Escribir el mío» descarta sin ella, porque lo que escribe la mesa de control manda sobre cualquier envío): si el jugador lo cambió entre la lectura y el clic, el intermediario no escribe nada (409 `cambiado`) y el panel avisa y para; si se corta, la mesa queda «a medias» a la vista y se termina con un botón.
- **Reclamaciones.** Si un jugador cambia su envío después de que la mesa de control lo resolviera, queda aparte (nunca toca lo oficial) y el panel la enseña solo para leer: aviso en la mesa y, al abrirlo, el resultado reclamado, la hora y quién es, con el mismo detalle que se da de los demás envíos. No hay acciones nuevas ni cambia el bloque del Excel. Lo cubre `probar_reclamaciones.cjs`.
- **Cerrar el campeonato** (`POST /cierre`) pide doble confirmación (la segunda, escribir `CERRAR`); al cerrar la última jornada el panel lo ofrece con una sola pregunta (solo si el campeonato publicado dice cuántas jornadas tiene): a los 60 días el intermediario borra solo los envíos, las reclamaciones, las listas de mesas y las huellas de los códigos de ese campeonato; la web y el ranking no se tocan (viven en GitHub, el intermediario no llega a ellos).
- Lo cubren `probar_panel.cjs`, `probar_jornadas.cjs`, `probar_revision.cjs`, `probar_reparto.cjs`, `probar_buzon.cjs`, `probar_cierre_campeonato.cjs`, `probar_reclamaciones.cjs`, `probar_kenv.cjs`, `probar_abrir.cjs`, `probar_conexion.cjs` y `probar_seguridad.cjs` (CSP, único `fetch` del cliente, que el token solo va en la cabecera y que ningún código de panel usa almacenamiento ni consola).

## Revisar cuando cambie algo

Si se añade una página, tiene que llevar las cuatro etiquetas `<meta>` (CSP, referrer, robots y googlebot) y ningún script ni estilo en línea. `pruebas/probar_seguridad.cjs` lo comprueba, y también que el token y la dirección de la API de GitHub solo aparecen en `assets/mesa.js` y que solo `mesa.js` (token) y `cifra.js` (clave) guardan algo en el navegador. `pruebas/probar_contrasena.cjs` falla si, existiendo `datos/clave.json`, queda en `datos/` algún archivo sin cifrar.

## Avisos de seguridad

Si ves algo raro en la web, escribe a la mesa de control. No lo publiques en un issue si incluye datos de personas.
