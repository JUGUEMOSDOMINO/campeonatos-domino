// Todos los topes en un sitio. Los de «por minuto» están en wrangler.toml (límites de Cloudflare: LIMITE_RED, 300 en las rutas de jugador, y LIMITE_PUBLICO, 300 en /publico).
export const LIMITES = Object.freeze({
  origen: 'https://juguemosdomino.github.io',
  // Fallos de entrada de JUGADORES (cuatro cifras que no corresponden a nadie del campeonato). Topes móviles: un intento se rechaza (429) si ya hay tantos fallos apuntados en la ventana.
  // «Red» = la dirección que ve Cloudflare (IPv4 entera, o el /64 de IPv6): en el local casi todos comparten la misma wifi o los mismos datos móviles, así que son UNA red.
  // Por eso estos topes son holgados (una ronda con 15 personas fallando una vez no se nota) y siempre menores que el global: una red sola no puede pausar el campeonato.
  fallosHora: 20,                       // por red: 20 fallos en 1 h
  fallosDia: 40,                        // por red: 40 en 24 h
  fallosZonaDia: 40,                    // por zona (/48 IPv6, /24 IPv4): 40 en 24 h, menos que el global (una zona sola no pausa)
  globalDia: 60,                        // por campeonato: a los 60 fallos en 24 h se pausa la entrada (503). Un día malo legítimo da ~25 (erratas, datos mal copiados)
  fallosRedEnPausa: 5,                  // en pausa, una red admitida (con entrada válida de las últimas 24 h) falla como mucho 5 veces desde que empezó la pausa (el local entero es una red)
  topeDuroDia: 120,                     // por campeonato, para TODOS (admitidas incluidas): a los 120 fallos en 24 h nadie entra hasta que baje. Reanudar no lo levanta
  // Fallos del token del panel: contador PROPIO (red de clase 'a', sin zona, sin campeonato). No comparte nada con los de los jugadores, y al revés.
  adminFallosHora: 4,                   // por red: 4 fallos de token en 1 h
  adminFallosDia: 10,                   // por red: 10 en 24 h
  // Envíos aceptados al día por persona. Cada jugador envía UNA vez por ronda y no puede corregir; los campeonatos de parejas de los sábados juegan 7 u 8 rondas
  // en un día, así que 10 deja margen sin abrir la puerta a un abuso (un solo sitio: aquí).
  enviosDia: 10,
  // Por equipos escribe una sola persona por su equipo: 7 rondas × 7 mesas = 49, más las alineaciones y las correcciones. Solo cuenta lo que se escribe; leer (cada 30 s) no gasta.
  equipoEnviosDia: 100,
  equipoVersionesMax: 10,               // cambios de una misma mesa: con más se podría ir probando hasta dar con lo que ha puesto el rival
  redesPorCodigo: 3,                    // más de 3 redes en 24 h con la misma licencia → aviso (no bloquea)
  horaMs: 3600000,
  ventanaMs: 86400000,
  cuerpoMax: 4096,                      // bytes de una petición de jugador
  cuerpoAdminMax: 262144,               // bytes de una petición del panel (lista de mesas, códigos…)
  sobreMax: 1024,                       // bytes del sobre cifrado (JSON)
  borradoTrasCierreMs: 60 * 86400000,   // un campeonato cerrado se borra a los 60 días
  borradoSinActividadMs: 365 * 86400000, // y uno sin actividad (sin cerrar) a los 365 días
  cacheSegundosPublico: 15,             // /publico: lo que dura la copia en la caché del Worker (Cache API; en *.workers.dev no hace nada, ver DESPLIEGUE.md)
  cacheSegundosNavegador: 5,            // /publico: lo que la guarda el navegador (Cache-Control: max-age)
});
