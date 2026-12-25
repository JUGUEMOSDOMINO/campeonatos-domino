/* El cliente del panel (envios.html) para el intermediario de resultados: intermediario/API.md, apartado «Panel».
   Es el único sitio del panel que habla con el Worker (junto con assets/envios.js, que es la pantalla del jugador). Va con el token del intermediario en la cabecera Authorization, solo hacia la dirección que lleva
   <meta name="intermediario"> (la CSP de envios.html no deja otra) y sin cookies, sin caché y sin referer. El token no se guarda aquí: lo da `token()` en cada llamada (lo guarda assets/mesa.js)
   y, si el Worker contesta 401, `alCaducar()` lo borra. Nada de lo que pasa por aquí lleva una licencia ni sus cuatro cifras: solo la clave ya mezclada con K_env que se sube con PUT /licencias.
   Se prueba sin red con una `peticion` falsa (pruebas/probar_buzon.cjs). */
(function (raiz) {
  'use strict';
  const ID = /^[a-z0-9][a-z0-9-]{2,59}$/, SELLO = /^[A-Za-z0-9_-]{22}$/, GRUPO = /^[A-Z0-9]{1,4}$/, MESA = /^\d{1,3}$/;
  const BASE = /^https:\/\/[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*\.workers\.dev$/;   // «<Worker>.<subdominio>.workers.dev», sin ruta, sin puerto ni usuario
  const TOKEN = /^[A-Za-z0-9+/=_.~-]{16,200}$/;
  const CODIGO_ERROR = /^[a-z_]{1,40}$/;   // lo único del campo «error» del Worker que se guarda y se pinta (sus códigos son así); lo demás es texto ajeno
  const PLAZO = 15000;

  class ErrorBuzon extends Error {
    constructor(estado, error, mensaje, datos) { super(mensaje); this.estado = estado; this.error = error; this.datos = datos || null; }
  }
  const mal = (txt) => new ErrorBuzon(0, 'peticion_local', txt);

  // Lo que se le cuenta a quien usa el panel. Nunca se copia el mensaje del Worker tal cual: solo estos textos.
  function texto(estado, error) {
    if (estado === 401) return 'El intermediario no acepta el token: es incorrecto o lo han cambiado. Lo he borrado de este navegador. Pega el bueno en publicar.html (paso 1) y vuelve a esta página.';
    if (estado === 429) return 'Demasiados intentos seguidos con el intermediario. Espera un rato antes de volver a probar.';
    if (estado === 403) return 'El intermediario no deja entrar desde esta dirección (origen no permitido). Abre el panel desde la dirección de siempre de la web.';
    if (estado === 404) return 'El intermediario no conoce ese campeonato o esa jornada todavía.';
    if (estado === 400 && error === 'falta_visto') return 'Esta página del panel es de una versión antigua y no puede aceptar envíos. Recarga la página (Ctrl+F5) y vuelve a intentarlo.';
    if (estado === 409 && error === 'cambiado') return 'Un jugador cambió su envío antes de que lo decidieras. No se ha cambiado nada: mira el envío nuevo.';
    if (estado === 409 && error === 'forma_en_uso') return 'Hay una ronda abierta con envíos. Ciérrala antes de cambiar la forma de envío.';
    if (estado === 409) return error === 'jornada_cerrada' ? 'La jornada está cerrada. Reábrela para cambiar su lista de mesas.' : 'El intermediario no puede hacer eso ahora (' + (error || estado) + ').';
    if (estado >= 500) return 'El intermediario ha fallado (' + estado + '). Prueba otra vez dentro de un minuto. La web sigue funcionando.';
    return 'El intermediario ha rechazado la petición (' + (error || estado) + '): algo de lo que se le ha mandado no vale.';
  }

  /* cliente({ base, t, token, alCaducar, peticion, plazo }): `base` la dirección del Worker, `t` el campeonato, `token()` → el token o null, `alCaducar()` al recibir un 401,
     `peticion(url, opciones)` → como fetch (por defecto, el del navegador; se cambia solo en las pruebas), `plazo` en ms. */
  function cliente({ base, t, token, alCaducar, peticion, plazo }) {
    if (typeof base !== 'string' || !BASE.test(base)) throw mal('La dirección del intermediario no es la de un Worker de Cloudflare (https://<nombre>.<cuenta>.workers.dev).');
    if (typeof t !== 'string' || !ID.test(t)) throw mal('El campeonato no es un identificador válido.');
    const red = peticion || ((url, op) => fetch(url, op));
    const raizUrl = `${base}/v1/admin/t/${t}`;

    async function llamar(metodo, ruta, cuerpo) {
      const tok = typeof token === 'function' ? token() : null;
      if (!tok) throw new ErrorBuzon(0, 'sin_token', 'Falta el token del intermediario. Pégalo en publicar.html (paso 1).');
      if (!TOKEN.test(tok)) throw new ErrorBuzon(0, 'token_raro', 'El token del intermediario guardado no tiene la forma de un token. Quítalo en publicar.html (paso 1) y pega el bueno.');
      const ctl = new AbortController(), reloj = setTimeout(() => ctl.abort(), plazo || PLAZO);
      let r;
      try {
        r = await red(raizUrl + ruta, { method: metodo, headers: { Authorization: 'Bearer ' + tok, ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
          credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctl.signal });
      } catch (e) { throw new ErrorBuzon(0, 'sin_conexion', 'No hay conexión con el intermediario o no responde. Comprueba internet y prueba otra vez dentro de un minuto. La web sigue funcionando.'); } finally { clearTimeout(reloj); }
      let json = null;
      try { json = await r.json(); } catch (e) { /* sin cuerpo */ }
      if (r.status === 200) {
        if (!json || typeof json !== 'object' || Array.isArray(json)) throw new ErrorBuzon(0, 'respuesta_rara', 'El intermediario ha contestado algo que no entiendo. Prueba otra vez; si sigue igual, avisa a quien mantiene la web.');
        return json;
      }
      const error = json && typeof json.error === 'string' && CODIGO_ERROR.test(json.error) ? json.error : null;
      if (r.status === 401 && typeof alCaducar === 'function') alCaducar();
      const { error: _e, mensaje: _m, ...datos } = json && typeof json === 'object' && !Array.isArray(json) ? json : {};
      throw new ErrorBuzon(r.status, error, texto(r.status, error), datos);
    }

    const jornada = (j) => { if (!Number.isInteger(j) || j < 1 || j > 99) throw mal('La jornada tiene que ser un número de 1 a 99.'); return j; };
    const sello = (s) => { if (typeof s !== 'string' || !SELLO.test(s)) throw mal('Un sello no tiene la forma esperada.'); return s; };
    const ESTADOS = ['aceptado', 'descartado', 'revision'];
    return {
      avisos: async () => llamar('GET', '/avisos'),
      estadoCampeonato: async () => llamar('GET', '/estado'),   // { creado, abierto, cerrado, jornadas, jornadas_cerradas, licencias }: solo cuentas y banderas
      // → [{ sello, creado }]: los sellos con entrada registrada
      licencias: async () => { const r = await llamar('GET', '/licencias'); if (!Array.isArray(r.entradas)) throw new ErrorBuzon(0, 'respuesta_rara', 'El intermediario ha contestado algo que no entiendo.'); return r.entradas; },
      // entradas: [{ sello, clave, pareja, puesto }], de 1 a 1200: la lista COMPLETA del campeonato (sustituye a la anterior). `clave` ya viene mezclada con K_env (22 caracteres): ni la licencia ni sus cuatro cifras salen del navegador. → { registradas }
      subirLicencias: async (entradas) => {
        if (!Array.isArray(entradas) || !entradas.length) throw mal('No hay licencias que registrar.');
        if (entradas.length > 1200) throw mal('No se pueden registrar más de 1200 jugadores de una vez.');
        for (const x of entradas) { sello(x && x.sello); if (!SELLO.test(x.clave) || !Number.isInteger(x.pareja) || x.pareja < 1 || x.pareja > 9999 || (x.puesto !== 1 && x.puesto !== 2)) throw mal('Una entrada no tiene la forma esperada.'); }
        return llamar('PUT', '/licencias', { entradas: entradas.map((x) => ({ sello: x.sello, clave: x.clave, pareja: x.pareja, puesto: x.puesto })) });
      },
      // grupos: { A: { 1: { i: [sello…], d: [sello…] } } }
      mesas: async (j, grupos) => llamar('PUT', `/j/${jornada(j)}/mesas`, { grupos }),
      envios: async (j) => llamar('GET', `/j/${jornada(j)}/envios`),
      // { grupo, mesa, sello, estado, motivo?, reclamacion?, visto? }. `visto` = la `version` del envío tal como la leyó el panel (GET /envios): para aceptar es obligatoria (el Worker aceptará
      // solo si el envío sigue siendo ese; si no, 409 «cambiado» y no escribe nada); para lo demás se manda si se tiene, y entonces también se comprueba.
      estado: async (j, e) => {
        jornada(j);
        if (!e || typeof e.grupo !== 'string' || !GRUPO.test(e.grupo)) throw mal('El grupo de la mesa no vale.');
        if (typeof e.mesa !== 'string' || !MESA.test(e.mesa)) throw mal('El número de mesa no vale.');
        sello(e.sello);
        if (!ESTADOS.includes(e.estado)) throw mal('El estado no vale.');
        if (e.motivo != null && (typeof e.motivo !== 'string' || e.motivo.length > 120)) throw mal('El motivo tiene que ser un texto de 120 caracteres como mucho.');
        if (e.motivo === 'lista_cambiada') throw mal('Ese motivo lo pone solo el intermediario.');
        if (e.visto !== undefined && (!Number.isInteger(e.visto) || e.visto < 0 || e.visto > 1000000000)) throw mal('Lo que se vio del envío no tiene la forma esperada.');
        if (e.estado === 'aceptado' && e.visto === undefined) throw mal('Para aceptar un envío hay que decir qué versión se vio.');
        const cuerpo = { grupo: e.grupo, mesa: e.mesa, sello: e.sello, estado: e.estado };
        if (e.visto !== undefined) cuerpo.visto = e.visto;
        if (e.motivo != null) cuerpo.motivo = e.motivo;
        if (e.reclamacion === true) cuerpo.reclamacion = true;
        return llamar('POST', `/j/${j}/estado`, cuerpo);
      },
      // Campeonato por equipos (API.md): los cuerpos los arma equipos-mesa.js con assets/acta.js; aquí no pasa ni un nombre ni un resultado en claro.
      equipos: async () => llamar('GET', '/equipos'),
      ponerForma: async (forma) => llamar('PUT', '/equipos', { forma }),
      ronda: async (j) => llamar('GET', `/j/${jornada(j)}/encuentros`),
      abrirRonda: async (j, encuentros) => llamar('PUT', `/j/${jornada(j)}/encuentros`, { encuentros }),
      escribirActa: async (j, grupo, filas) => llamar('PUT', `/j/${jornada(j)}/acta`, { grupo, filas }),
      escribirAlineacion: async (j, equipo, version, sobre) => llamar('PUT', `/j/${jornada(j)}/alineacion`, { equipo, version, sobre }),
      cerrarJornada: async (j, cerrada) => llamar('POST', `/j/${jornada(j)}/cierre`, { cerrada: cerrada === true }),
      cerrarCampeonato: async (cerrado) => llamar('POST', '/cierre', { cerrado: cerrado === true }),
    };
  }

  const API = { ErrorBuzon, cliente, texto };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Buzon = API;
})(typeof window !== 'undefined' ? window : globalThis);
