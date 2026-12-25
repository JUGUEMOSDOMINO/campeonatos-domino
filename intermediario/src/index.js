// Intermediario de resultados (Cloudflare Workers + D1). Ver API.md.
// Nunca ve resultados, nombres, licencias (ni sus cuatro cifras) ni la clave de envíos: solo sobres cifrados, marcas opacas y huellas.
import { LIMITES } from './limites.js';
import { Rechazo, enError, previa, respuesta } from './http.js';
import * as jugador from './jugador.js';
import * as admin from './admin.js';
import * as equipos from './equipos.js';
import { publico } from './publico.js';
import { limpiezaDiaria } from './limpieza.js';

const T = '([a-z0-9][a-z0-9-]{2,59})', J = '([1-9][0-9]?)';
const ruta = (re, metodo, f) => ({ re: new RegExp('^' + re + '$'), metodo, f });
const ADMIN = (metodo, re, f) => ruta('/v1/admin/t/' + T + re, metodo, async (c, ...a) => { await admin.entrar(c); return f(c, ...a); });
const num = (f) => (c, t, j) => f(c, t, +j);

const RUTAS = [
  ruta('/v1/t/' + T + '/j/' + J + '/envio', 'POST', (c, t, j) => jugador.enviar(c, t, +j)),
  ruta('/v1/t/' + T + '/j/' + J + '/yo', 'POST', (c, t, j) => jugador.yo(c, t, +j)),
  ruta('/v1/t/' + T + '/j/' + J + '/publico', 'GET', (c, t, j) => publico(c, t, +j)),
  ruta('/v1/t/' + T + '/equipo', 'POST', equipos.leer),
  ruta('/v1/t/' + T + '/j/' + J + '/acta', 'POST', num(equipos.enviar)),
  ruta('/v1/t/' + T + '/j/' + J + '/alineacion', 'POST', num(equipos.alinear)),
  ADMIN('GET', '/equipos', equipos.verForma),
  ADMIN('PUT', '/equipos', equipos.ponerForma),
  ADMIN('GET', '/j/' + J + '/encuentros', num(equipos.verRonda)),
  ADMIN('PUT', '/j/' + J + '/encuentros', num(equipos.subirEncuentros)),
  ADMIN('PUT', '/j/' + J + '/acta', num(equipos.escribir)),
  ADMIN('PUT', '/j/' + J + '/alineacion', num(equipos.escribirAlineacion)),
  ADMIN('PUT', '/j/' + J + '/mesas', num(admin.subirMesas)),
  ADMIN('GET', '/j/' + J + '/envios', num(admin.listarEnvios)),
  ADMIN('POST', '/j/' + J + '/estado', num(admin.cambiarEstado)),
  ADMIN('POST', '/j/' + J + '/cierre', num(admin.cerrarJornada)),
  ADMIN('GET', '/licencias', admin.listarEntradas),
  ADMIN('PUT', '/licencias', admin.subirEntradas),
  ADMIN('POST', '/cierre', admin.cerrarCampeonato),
  ADMIN('GET', '/estado', admin.estado),
  ADMIN('GET', '/avisos', admin.avisos),
  ADMIN('POST', '/reanudar', admin.reanudar),
  ADMIN('DELETE', '', admin.borrar),
];

// `ahora` y `cache` se pueden cambiar solo en las pruebas (cache: null = sin caché; por defecto, la Cache API del Worker).
export function crear({ ahora = Date.now, cache } = {}) {
  return {
    async fetch(request, env, ctx) {
      const origen = request.headers.get('Origin');
      const c = { request, env, ctx, db: env.DB, ahora: ahora(), red: null, zona: null, cache: cache === undefined ? globalThis.caches?.default : cache, origenOk: origen === LIMITES.origen };
      try {
        // Otro origen: no se procesa nada (ni se mira el código). Sin Origin (curl, el panel desde otro sitio) se atiende normal: no hay cookies.
        if (origen !== null && !c.origenOk) throw new Rechazo(403, 'origen_no_permitido');
        const url = new URL(request.url);
        if (request.method === 'OPTIONS') return previa(c);
        let existe = false;
        for (const r of RUTAS) {
          const m = r.re.exec(url.pathname);
          if (!m) continue;
          existe = true;
          if (r.metodo === request.method) return await r.f(c, ...m.slice(1));
        }
        throw new Rechazo(existe ? 405 : 404, existe ? 'metodo_no_permitido' : 'no_encontrado');
      } catch (e) {
        if (e instanceof Rechazo) return enError(c, e);
        // Nunca se copia el mensaje del error: podría llevar valores de la petición (código, token, IP).
        if (e?.message === 'configuracion') console.error('configuración incompleta: falta PEPPER o HUELLA_TOKEN_ADMIN');
        else console.error('error interno');
        return enError(c, new Rechazo(500, e?.message === 'configuracion' ? 'configuracion' : 'error_interno'));
      }
    },
    async scheduled(controlador, env) {
      await limpiezaDiaria(env.DB, ahora());
    },
  };
}

export default crear();
