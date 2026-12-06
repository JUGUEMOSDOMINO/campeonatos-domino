// Todos los topes en un sitio. Los de «por minuto» están en wrangler.toml (límite de Cloudflare, binding LIMITE_RED).
export const LIMITES = Object.freeze({
  origen: 'https://juguemosdomino.github.io',
  fallosHora: 10,                       // 10 fallos en una hora → red bloqueada 1 h
  bloqueoHoraMs: 3600000,
  fallosDia: 30,                        // 30 fallos en 24 h → red bloqueada 24 h
  bloqueoDiaMs: 86400000,
  globalDia: 100,                       // más de 100 fallos en 24 h en un campeonato → pausa la entrada con código
  enviosDia: 20,                        // envíos al día por código válido
  redesPorCodigo: 3,                    // más de 3 redes en 24 h → aviso (no bloquea)
  ventanaMs: 86400000,
  cuerpoMax: 4096,                      // bytes de una petición de jugador
  cuerpoAdminMax: 262144,               // bytes de una petición del panel (lista de mesas, códigos…)
  sobreMax: 1024,                       // bytes del sobre cifrado (JSON)
  borradoTrasCierreMs: 60 * 86400000,   // un campeonato cerrado se borra a los 60 días
  cacheSegundosPublico: 15,
});
