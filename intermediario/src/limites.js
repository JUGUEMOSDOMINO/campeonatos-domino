// Todos los topes en un sitio. Los de «por minuto» están en wrangler.toml (límite de Cloudflare, binding LIMITE_RED).
export const LIMITES = Object.freeze({
  origen: 'https://juguemosdomino.github.io',
  // Fallos de código (un código que no vale) o de token. Topes móviles: un intento se rechaza (429) si ya hay tantos fallos apuntados en la ventana.
  fallosHora: 10,                       // por red (/64 IPv6, /32 IPv4): 10 fallos en 1 h
  fallosDia: 30,                        // por red: 30 en 24 h
  fallosZonaDia: 40,                    // por zona (/48 IPv6, /24 IPv4): 40 en 24 h. Ninguna zona puede, sola, gastar ni la mitad del tope global
  globalDia: 100,                       // por campeonato: a los 100 fallos en 24 h se pausa la entrada con código (503)
  enviosDia: 20,                        // envíos aceptados al día por código válido
  redesPorCodigo: 3,                    // más de 3 redes en 24 h → aviso (no bloquea)
  horaMs: 3600000,
  ventanaMs: 86400000,
  cuerpoMax: 4096,                      // bytes de una petición de jugador
  cuerpoAdminMax: 262144,               // bytes de una petición del panel (lista de mesas, códigos…)
  sobreMax: 1024,                       // bytes del sobre cifrado (JSON)
  borradoTrasCierreMs: 60 * 86400000,   // un campeonato cerrado se borra a los 60 días
  borradoSinActividadMs: 365 * 86400000, // y uno sin actividad (sin cerrar) a los 365 días
  cacheSegundosPublico: 15,             // /publico: lo que dura la copia en la caché del Worker y en el navegador
});
