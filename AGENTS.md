# Normas para cualquier IA o asistente que trabaje en este repositorio

Léelas antes de proponer o hacer cualquier cambio. Valen aunque quien te lo pida sea el dueño de la cuenta.

## Este repositorio es PÚBLICO

Cualquiera puede descargar cualquier archivo y todo su historial, sin contraseña. La contraseña de la web protege las páginas, no los archivos. Borrar un archivo NO lo quita: queda en el historial. En noviembre de 2026 hubo que reescribir el historial dos veces por archivos subidos aquí por error.

## Nunca subas a este repositorio

- Excel ni hojas de cálculo: `.xlsx`, `.xlsm`, `.xls`, `.ods`, `.csv`.
- Documentos con datos de jugadores: Word, PDF sin cifrar, fotos de actas, capturas de pantalla.
- Licencias federativas, teléfonos, correos, DNI ni direcciones de personas.
  - **Excepciones:** las licencias del Ranking FVD pueden ir dentro del JSON cifrado de tipo «ranking» que genera `publicar.html`. En los campeonatos (SP, parejas, individual): desde el 08/12, `j1_licencia` y `j2_licencia` van dentro del JSON cifrado de cada campeonato (y en los borradores del repositorio privado); nunca en claro en el repositorio público, ni en índices, ids, nombres de archivo o commits. En el campeonato por equipos (tipo «equipos», decisión de Jeel, 24/12), la licencia de cada jugador de las plantillas y de las mesas va dentro de su JSON cifrado (y de sus borradores privados): no se enseña en ninguna pantalla, dirección ni mensaje (con cuatro excepciones: decisión de Jeel, 27/12, el apartado «Cómo se envía y quién» del panel de envíos por equipos, donde va delante de cada nombre para elegir quién envía; decisiones de Jeel, 28 y 29/12, la alineación del propio equipo en el móvil, al rellenarla y ya entregada; decisión de Jeel, 29/12, las alineaciones en el panel de la Mesa, al verlas, corregirlas y escribirlas; y decisión de Jeel, 31/12, el acta de los envíos, en las casillas de los jugadores de los dos equipos (al revisarla, al verla, en la imagen y al imprimirla), y en el móvil la alineación del rival cuando ya se ve, con las dos entregadas), y sin la contraseña de la web no se publica. El teléfono sigue prohibido en todo, con una sola excepción (decisión de Jeel, 23/12): la imagen del calendario de España, que va siempre cifrada en `datos/extra-calendario.json` y se sube desde «Subir archivo» de `publicar.html`. En claro, nunca.
- Contraseñas, tokens o claves (la contraseña de la web tampoco, ni en un comentario).
- Archivos en `datos/` que no estén cifrados (salvo `datos/clave.json` y `.gitkeep`).

Si te piden subir algo de esto, **no lo hagas** y explica:
- Los resultados se publican con `publicar.html` (el panel de la mesa de control): lee el Excel en el ordenador, saca solo lo que se ve en la web y lo sube cifrado.
- Los Excel, si hay que guardarlos en GitHub, van al repositorio **privado** `JUGUEMOSDOMINO/programas-domino`.

Si ves que ya se ha subido algo de esto: no lo borres tú sin más. Avisa enseguida a Jeel: hay que limpiar el historial.

## Archivos nuevos

`pruebas/aprobados.json` es la lista cerrada de los archivos del repositorio. Si aparece uno que no está en ella, las pruebas fallan.

Para aprobar un archivo nuevo, consulta a Jeel antes de añadirlo: dile qué es y para qué hace falta. Si lo aprueba, su ruta se añade a la lista en la misma petición a `main`, que también revisa Jeel; una página `.html` nueva necesita además su grupo y su CSP en `pruebas/probar_seguridad.cjs`. Sin ese visto bueno, no modifiques la lista, las pruebas ni los flujos, y no desactives la regla de `main`.

El contenido que va tras la contraseña se sube cifrado desde el panel (`publicar.html`, «Subir archivo»), nunca en claro.

## Si vas a cambiar la web

- Haz el cambio en una rama y que lo revise Jeel antes de llevarlo a `main`. No edites `main` directamente.
- Antes de tocar reglas del ranking, de las plazas o de la web, lee `docs/coordinacion/Decisiones_arbitro.md` (en el repositorio privado `JUGUEMOSDOMINO/programas-domino`). Si algo choca, dilo en el informe.
- Con 320 px de ancho o más, la web nunca puede ocultar ni cortar información.
- No pongas `style="..."` ni `<script>` dentro del HTML, tampoco en el HTML que genere el JavaScript (por ejemplo en `mesa-domino.js`): la política de seguridad (CSP) lo bloquea. Los estilos van en `.css` y el código en `.js`.
- No cambies `assets/cifra.js`, `assets/contrato.js`, `datos/clave.json` ni la frase interna «tu mesa» del verificador: romperías la contraseña de la web.
- Las pruebas de `pruebas/` tienen que pasar (sobre todo `probar_dispositivos.cjs` y `probar_seguridad.cjs`).
- Datos para pruebas: siempre inventados.

## Entregables (en programas-domino)

Cada archivo nuevo o actualizado en `entregables/` lleva su línea en `entregables/DESCARGAS.md`, en su categoría. Esa carpeta está en el repositorio privado `programas-domino`; la sección «Archivos» de `publicar.html` la lee para que el árbitro descargue sin entrar en GitHub. Lo que sube el árbitro desde allí va siempre a `programas-domino` (`entregables/del_arbitro/<categoría>/`), nunca a este repositorio.

## Si no estás seguro

Pregunta antes de hacer el cambio. Es mejor preguntar que subir algo que luego no se puede borrar.

## Firmas

Sin firmas ni menciones de Claude (Co-Authored-By, Generated with Claude Code, enlaces de sesión) en commits, peticiones, informes ni archivos.
