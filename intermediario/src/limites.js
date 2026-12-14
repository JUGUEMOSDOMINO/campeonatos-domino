// Todos los topes en un sitio. Los de «por minuto» están en wrangler.toml (límites de Cloudflare: LIMITE_RED, 60 en las rutas de jugador, y LIMITE_PUBLICO, 300 en /publico).
export const LIMITES = Object.freeze({
  origen: 'https://juguemosdomino.github.io',
  // Fallos de entrada (cuatro cifras que no corresponden a nadie del campeonato) o de token. Topes móviles: un intento se rechaza (429) si ya hay tantos fallos apuntados en la ventana.
  fallosHora: 4,                        // por red (/64 IPv6, /32 IPv4): 4 fallos en 1 h
  fallosDia: 10,                        // por red: 10 en 24 h
  fallosZonaDia: 20,                    // por zona (/48 IPv6, /24 IPv4): 20 en 24 h. Ninguna zona puede, sola, gastar ni la mitad del tope global
  globalDia: 60,                        // por campeonato: a los 60 fallos en 24 h se pausa la entrada (503). Un día malo legítimo da ~25 (erratas, datos mal copiados)
  fallosRedEnPausa: 2,                  // en pausa, una red admitida (con entrada válida de las últimas 24 h) falla como mucho 2 veces desde que empezó la pausa
  topeDuroDia: 120,                     // por campeonato, para TODOS (admitidas incluidas): a los 120 fallos en 24 h nadie entra hasta que baje. Reanudar no lo levanta
  // Envíos aceptados al día por persona. Cada jugador envía UNA vez por ronda y no puede corregir; los campeonatos de parejas de los sábados juegan 7 u 8 rondas
  // en un día, así que 10 deja margen sin abrir la puerta a un abuso (un solo sitio: aquí).
  enviosDia: 10,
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
