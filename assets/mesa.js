/* Mesa de control: el único código que habla con la API de GitHub. Lo cargan publicar.html y torneo.html (para ver borradores).
   Reglas (SECURITY.md): el token solo viaja al servidor de la API de GitHub; solo se toca campeonatos-domino, campeonatos-borradores y, para la sección
   «Archivos», programas-domino (privado) en entregables/. En campeonatos-domino y borradores solo se escribe en datos/indice.json, datos/clave.json y
   datos/<id>/(jornada_NN|actual).json o normativa.pdf.cifrado, con id validado, más datos/personas.json (los códigos de persona de cada campeonato, cifrado: siempre se lee y se escribe con el sha de lo leído, sin
   pisar entradas de otros campeonatos) y datos/extra-<página>.json (contenido cifrado de retos, ejemplos-libro y federacion-jaume-i: assets/extras.js), y solo se borra en ellos lo de un campeonato (datos/<id>/jornada_NN.json, actual.json o la normativa):
   al ocultar (de la web), al eliminar y al publicar un borrador (de borradores, después de copiarlo a la web). En programas-domino solo se lee entregables/ y solo se escribe
   entregables/del_arbitro/<archivo> y entregables/DESCARGAS.md; no se borra nada. Además, y solo con las funciones guardarNombres y anotarNombresEnDescargas, el archivo de nombres de los
   jugadores (entregables/del_arbitro/ranking-fvd/nombres_jugadores.json, ruta exacta): solo en programas-domino, solo en main, con el sha de lo que se leyó (si otra mesa guardó mientras tanto,
   se relee, se vuelven a aplicar las mismas operaciones y se reintenta una vez; si vuelve a chocar, se avisa), nunca a campeonatos-domino ni a borradores, ni entero ni a trozos ni dentro de un JSON
   de campeonato, y «Subir archivo» no puede sustituirlo. Con las mismas cautelas, los datos del ranking de cada temporada (datos_ranking_AAAA-AA.json en esa carpeta, ruta exacta: guardarDatosRanking),
   que solo se crean una vez, al pasar el ranking al panel (crearDatosRanking, sin sha);
   publicarRankingDeDatos saca de ellos el ranking que va cifrado a la web, y de ese archivo se pueden leer las versiones anteriores (versionesRanking). Única consulta GraphQL: las fechas de los commits de entregables/ (fechasEntregables).
   Lo que una publicación deja en la web va en un solo commit (unCommit) con la API de datos de git, solo en campeonatos-domino: leer main y su commit, crear un árbol sobre el de main (base_tree), el
   commit y mover main sin forzar (gitPermitido); si main no deja moverlo así, se escribe archivo a archivo. Mientras se juntan, un 404 se confirma en el árbol de esa main: si el archivo está,
   o no se puede saber, no se publica nada.
   Además, en la web (nunca en borradores), datos/<id>/envios.json: la clave K_env de los envíos de los jugadores de un campeonato del Súper Prestigio (abrirEnvios). Se crea una sola vez, SIN sha, y si ya existe se
   adopta; si existe y está dañado, se para sin tocarlo. Cambiar la contraseña la conserva (planRecifrar), eliminar el campeonato la borra y ocultarlo la deja donde está. mesa.js nunca devuelve K_env.
   Guarda además un segundo token, el del intermediario de resultados (tokenEnv): solo lo guarda y lo quita; mesa.js nunca se lo manda a nadie (lo usa assets/buzon.js, que habla con su Worker).
   Todo lo que va a campeonatos-domino (público) sale cifrado con la contraseña de la web (assets/cifra.js); los borradores, en claro. */
(function (raiz) {
  'use strict';
  const API = 'https://api.github.com';
  const DUENO = 'JUGUEMOSDOMINO';
  const REPOS = { web: 'campeonatos-domino', borr: 'campeonatos-borradores', prog: 'programas-domino' };
  const RAMA = 'main';
  const CLAVE = 'tumesa.token', CLAVE_ENV = 'tumesa.tokenenv';
  // Correo noreply de la cuenta (id de /users/JUGUEMOSDOMINO): así los commits no enseñan el correo real.
  const AUTOR = { name: 'Mesa de control', email: '356692983+JUGUEMOSDOMINO@users.noreply.github.com' };
  const ID = '[a-z0-9][a-z0-9-]{2,59}';
  const ID_OK = new RegExp('^' + ID + '$');
  const EXTRA = /^extra-(retos|ejemplos-libro|federacion-jaume-i|calendario|jugar)\.json$/; // contenido de las páginas sueltas con contraseña: solo en la web, siempre cifrado
  const RUTA_OK = new RegExp('^datos/(indice\\.json|clave\\.json|personas\\.json|extra-(retos|ejemplos-libro|federacion-jaume-i|calendario|jugar)\\.json|' + ID + '/((jornada_\\d{2}|actual)\\.json|normativa\\.pdf\\.cifrado|envios\\.json))$');
  const ENVIOS_RUTA = new RegExp('^datos/' + ID + '/envios\\.json$');   // K_env de un campeonato: solo en la web, siempre cifrado, y NO es una de las ARCHIVO_DATOS (leerTorneo exige torneo.id a todas ellas)
  const ENVIOS_NOMBRE = 'envios.json', K_ENV = /^[A-Za-z0-9_-]{43}$/;
  const DIR_OK = new RegExp('^datos(/' + ID + ')?$');
  // programas-domino: leer cualquier ruta de entregables/ (sin «.» ni «..» ni barras invertidas, «?», «#» o «%»); escribir solo del_arbitro/<categoría>/ y DESCARGAS.md
  const PROG_LEER = /^entregables(\/(?!\.{1,2}(\/|$))[^/\\?#%]+)*$/;
  // Las carpetas de categoría son las de Archivos.carpetaDe(CATEGORIAS_SUBIR) (assets/archivos.js); «mantenimiento» no está: no se sube ahí. probar_archivos.cjs vigila que coincidan.
  const PROG_ESCRIBIR = /^entregables\/(del_arbitro\/(programas-de-campeonato|ranking-fvd|rankings-publicados|torneos|manuales-y-guias|otros)\/(?!\.{1,2}$)[^/\\?#%]+|DESCARGAS\.md)$/;
  const ARBOL_OK = '/git/trees/main?recursive=1';
  // Lo que «Archivos» puede eliminar: solo lo guardado con «Subir archivo». BORRADO es la marca que pone eliminarSubido: sin ella no sale ningún DELETE a programas-domino.
  const SUBIDO = /^del_arbitro\/(programas-de-campeonato|ranking-fvd|rankings-publicados|torneos|manuales-y-guias|otros)\/(?!\.{1,2}$)[^/\\?#%]+$/;
  const BORRADO = Symbol('borrado');
  // Las versiones guardadas de los datos del ranking (para volver atrás): solo leer los commits de ese archivo.
  const VERSIONES_OK = /^\/commits\?path=entregables\/del_arbitro\/ranking-fvd\/datos_ranking_\d{4}-\d{2}\.json&sha=main&per_page=10$/;
  // Los datos del ranking, uno por temporada: datos_ranking_AAAA-AA.json en esa carpeta de programas-domino.
  const RANKING_DIR = 'entregables/del_arbitro/ranking-fvd';
  const DATOS_RANKING = /^datos_ranking_(\d{4}-\d{2})\.json$/;
  // El archivo de nombres de los jugadores (formato en assets/nombres.js): ruta exacta, solo en programas-domino. Lleva nombres reales y no sale nunca de ese repositorio privado.
  const NOMBRES_RUTA = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
  const NOMBRES_DESCARGA = 'Nombres de los jugadores: cómo se registró cada uno en cada campeonato y qué nombre sale en el ranking. Lo escribe la mesa de control. Lleva nombres reales: no lo subas a ninguna web pública.';
  const GIT = Symbol('git');        // marca privada: las llamadas a la API de Git de unCommit (un commit por publicación, solo en la web)
  const SHA = /^[0-9a-f]{40}$/;
  const GRAFQL = Symbol('graphql'); // marca privada (no sale de este archivo): la única consulta GraphQL permitida (fechas de los archivos de programas-domino), por POST a /graphql
  const POR_CONSULTA = 50;   // rutas por consulta GraphQL
  const BLOB_OK = /^\/git\/blobs\/[0-9a-f]{40}$/; // archivos de más de 1 MB: la API de contenidos no trae el contenido
  const ARCHIVO_DATOS = /^(jornada_\d{2}|actual)\.json$/;
  const NORMATIVA = 'normativa.pdf.cifrado', CLAVE_JSON = 'datos/clave.json', PERSONAS = 'datos/personas.json';
  const MAX_PDF = 10 * 1024 * 1024;

  /* ---------- token ---------- */
  // Un almacén de token por nombre. Si el navegador no deja guardar, el token vive solo en esta pestaña.
  const almacenToken = (nombre) => {
    let memoria = null;
    return {
      usar(v) { memoria = v; }, // para comprobar un token antes de guardarlo
      obtener() { try { return localStorage.getItem(nombre) || memoria; } catch (e) { return memoria; } },
      guardar(v) { memoria = v; try { localStorage.setItem(nombre, v); return true; } catch (e) { return false; } },
      borrar() { memoria = null; try { localStorage.removeItem(nombre); } catch (e) { /* nada */ } },
    };
  };
  const token = almacenToken(CLAVE);                       // el de GitHub: solo viaja a api.github.com (llamar)
  // El del intermediario de resultados: aquí solo se guarda, se lee y se quita. Esta página no habla con el Worker: lo hace envios.html (assets/buzon.js).
  const tokenEnv = { ...almacenToken(CLAVE_ENV), valido: (v) => typeof v === 'string' && /^[A-Za-z0-9+/=_.~-]{16,200}$/.test(v) };

  /* ---------- GitHub ---------- */
  class ErrorGH extends Error { constructor(estado, msg, repo) { super(msg); this.estado = estado; this.repo = repo; } }
  const quitarQuery = (r) => r.split('?')[0];
  const SIN_ACCESO = {
    web: 'Con este token no se puede usar el repositorio campeonatos-domino. Comprueba que el token tiene ese repositorio en «Repository access» y el permiso «Contents: Read and write».',
    prog: 'Con este token no se puede usar el repositorio programas-domino. En GitHub, edita el token y, en «Repository access», añade programas-domino; en «Permissions», deja «Contents: Read and write». Esta página no pide ni guarda ningún otro token.',
    borr: 'Con este token no se puede usar el repositorio campeonatos-borradores. En GitHub, edita el token y, en «Repository access», añade campeonatos-borradores; en «Permissions», deja «Contents: Read and write».',
  };
  // La consulta de fechas, siempre igual: solo lee history(first:1, path:$pN){nodes{committedDate}} de la rama main de programas-domino. N es el número de rutas.
  const consultaFechas = (n) => { const k = Array.from({ length: n }, (_, i) => i); return `query(${k.map((i) => `$p${i}:String!`).join(',')}){repository(owner:"${DUENO}",name:"${REPOS.prog}"){ref(qualifiedName:"refs/heads/${RAMA}"){target{...on Commit{${k.map((i) => `f${i}:history(first:1,path:$p${i}){nodes{committedDate}}`).join(' ')}}}}}}`; };
  // ¿Es este cuerpo exactamente la consulta de fechas, con solo rutas de entregables/ como variables? Nada de mutaciones ni de otra consulta.
  function graphqlPermitido(cuerpo) {
    let c; try { c = typeof cuerpo === 'string' ? JSON.parse(cuerpo) : cuerpo; } catch (e) { return false; }
    if (!c || typeof c !== 'object' || Object.keys(c).sort().join() !== 'query,variables' || typeof c.query !== 'string' || !c.variables || typeof c.variables !== 'object') return false;
    const n = Object.keys(c.variables).length;
    if (n < 1 || n > POR_CONSULTA || /mutation|subscription/i.test(c.query) || !c.query.startsWith('query(') || c.query !== consultaFechas(n)) return false;
    return Array.from({ length: n }, (_, i) => c.variables['p' + i]).every((v) => typeof v === 'string' && v.startsWith('entregables/') && PROG_LEER.test(v) && v !== 'entregables/');
  }
  // Único punto por el que sale el token. `sufijo` es '' (el repositorio) o '/contents/<ruta>' con ruta permitida.
  async function llamar(clave, sufijo, opciones) {
    const nombre = Object.prototype.hasOwnProperty.call(REPOS, clave) ? REPOS[clave] : null; // «__proto__» o «constructor» no son repositorios
    if (!nombre) throw new ErrorGH(0, 'Repositorio no permitido: ' + clave);
    const metodo = (opciones && opciones.method) || 'GET';
    const deGit = !!opciones && opciones.git === GIT;
    if (deGit && (clave !== 'web' || !gitPermitido(metodo, sufijo, opciones.body, permiso))) throw new ErrorGH(0, 'Operación no permitida: ' + metodo + ' ' + sufijo);
    if ((typeof sufijo !== 'string' && sufijo !== GRAFQL) || sufijo === '@graphql' || (sufijo === GRAFQL && (clave !== 'prog' || metodo !== 'POST' || !graphqlPermitido(opciones && opciones.body)))) throw new ErrorGH(0, 'Operación no permitida: GraphQL');
    if (!deGit && sufijo && sufijo !== GRAFQL && !BLOB_OK.test(sufijo) && !(clave === 'prog' && sufijo === ARBOL_OK) && !(clave === 'prog' && metodo === 'GET' && VERSIONES_OK.test(sufijo))) {
      const ruta = sufijo.replace(/^\/contents\//, '');
      const limpia = quitarQuery(ruta);
      const decodificada = (() => { try { return decodeURIComponent(limpia); } catch (e) { return '%'; } })();
      const permitida = clave === 'prog' ? !/%2f|%5c/i.test(limpia) && PROG_LEER.test(decodificada) : RUTA_OK.test(limpia) || DIR_OK.test(limpia);
      if (!sufijo.startsWith('/contents/') || !permitida || (clave !== 'prog' && clave !== 'web' && ENVIOS_RUTA.test(limpia))) throw new ErrorGH(0, 'Ruta no permitida: ' + sufijo);
      const borrado = metodo === 'DELETE' && !!opciones && opciones.borrado === BORRADO && SUBIDO.test(decodificada.replace(/^entregables\//, ''));
      if (clave === 'prog' && metodo !== 'GET' && !borrado && (metodo !== 'PUT' || !PROG_ESCRIBIR.test(decodificada))) throw new ErrorGH(0, 'En programas-domino solo se escribe en entregables/del_arbitro/<categoría>/ y entregables/DESCARGAS.md: ' + sufijo);
    }
    if (clave === 'prog' && metodo !== 'GET' && sufijo !== GRAFQL && !(sufijo || '').startsWith('/contents/')) throw new ErrorGH(0, 'Operación no permitida en programas-domino.');
    const t = token.obtener();
    if (!t) throw new ErrorGH(401, 'Falta el token de GitHub. Pégalo en el paso 1.', clave);
    const ruta = sufijo === GRAFQL ? '/graphql' : `/repos/${DUENO}/${nombre}${sufijo}`;
    const destino = API + ruta;
    let ok = false;
    try { ok = new URL(destino).origin === API && (ruta === '/graphql' || ruta.startsWith(`/repos/${DUENO}/${nombre}`)); } catch (e) { /* ok sigue en false */ }
    if (!ok) throw new ErrorGH(0, 'Dirección no permitida: el token solo se envía a GitHub.', clave);
    let r;
    try {
      r = await fetch(destino, {
        ...opciones, redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
        headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opciones && opciones.headers) },
      });
    } catch (e) { throw new ErrorGH(0, 'No hay conexión con GitHub. Comprueba que el ordenador tiene internet y prueba otra vez.', clave); }
    if (r.ok) return r.status === 204 ? null : r.json();
    if (r.status === 401) {
      token.borrar();
      throw new ErrorGH(401, 'GitHub no acepta el token: es incorrecto o ha caducado. Lo he borrado de este navegador. Crea uno nuevo, pégalo en el paso 1 y vuelve a intentarlo.', clave);
    }
    if (r.status === 429 || (r.status === 403 && (await porLimite(r)))) throw new ErrorGH(429, 'GitHub pide esperar: se han hecho muchas peticiones seguidas. Espera unos minutos y vuelve a intentarlo.', clave);
    if (r.status === 403 || r.status === 404) throw new ErrorGH(r.status, SIN_ACCESO[clave], clave);
    if (r.status === 409 || r.status === 422) throw new ErrorGH(r.status, 'Alguien ha cambiado el archivo a la vez. Vuelve a intentarlo.', clave);
    throw new ErrorGH(r.status, `GitHub ha respondido con un error (${r.status}). Prueba otra vez dentro de un minuto.`, clave);
  }

  // GitHub contesta 403 también cuando se pasa su límite de peticiones: se sabe por sus cabeceras o por su mensaje
  async function porLimite(r) {
    const cabecera = (n) => (r.headers ? r.headers.get(n) : null);
    if (cabecera('x-ratelimit-remaining') === '0' || cabecera('retry-after')) return true;
    try { return /rate limit/i.test((await r.json()).message || ''); } catch (e) { return false; }
  }
  function bytesDe(b64) { const bin = atob(b64.replace(/\s/g, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function aBase64(txt) { const u = new TextEncoder().encode(txt); let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); }
  const noEncontrado = (e) => e.estado === 404;

  /* Qué puede hacer el token con un repositorio: { ok, push } o { ok: false, estado, msg }. */
  async function acceso(clave) {
    try { const r = await llamar(clave, ''); return { ok: true, push: !(r && r.permissions && r.permissions.push === false) }; }
    catch (e) { if (e.estado === 401) throw e; return { ok: false, estado: e.estado, msg: e.message }; }
  }
  /* Archivo tal cual está en el repositorio → { sha, texto } o null si no existe. En la web, `texto` es el sobre cifrado. */
  async function leerArchivo(clave, ruta) {
    const enLote = !!lote && clave === 'web', cabeza = enLote ? lote.cabeza : null;
    try {
      if (enLote && lote.cambios.has(ruta)) { const t = lote.cambios.get(ruta); return t === null ? null : { sha: lote.cabeza, texto: t }; }   // lo que ya ha apuntado otro paso de este commit
      let r = await llamar(clave, `/contents/${ruta}?ref=${cabeza || RAMA}`);
      if (r && r.content === '' && r.encoding === 'none' && /^[0-9a-f]{40}$/.test(r.sha || '')) r = await llamar(clave, `/git/blobs/${r.sha}`); // más de 1 MB
      if (!r || typeof r.content !== 'string') throw new ErrorGH(0, 'GitHub no ha devuelto el contenido de ' + ruta, clave);
      return { sha: r.sha, texto: new TextDecoder().decode(bytesDe(r.content)) };
    } catch (e) {
      if (!noEncontrado(e)) throw e;   // 404 de un archivo = no existe; el del repositorio entero se distingue antes con acceso()
      if (enLote) await confirmarQueNoEsta(cabeza, ruta);
      return null;
    }
  }

  /* Fecha del último commit que tocó cada archivo de programas-domino/entregables/: Map(ruta relativa a entregables/ → fecha ISO en UTC).
     Una consulta GraphQL por cada 50 rutas, con un alias por ruta (history(first:1, path:…)); las rutas van como variables, nunca pegadas en el texto.
     Si una consulta falla, esas rutas quedan fuera del Map (quien llama enseña «fecha no disponible»); no lanza nada salvo el 401 (token malo). */
  async function fechasEntregables(rutas) {
    const out = new Map();
    const validas = [...new Set(rutas)].filter((r) => typeof r === 'string' && PROG_LEER.test('entregables/' + r));
    for (let i = 0; i < validas.length; i += POR_CONSULTA) {
      const lote = validas.slice(i, i + POR_CONSULTA);
      const consulta = consultaFechas(lote.length);
      const variables = Object.fromEntries(lote.map((r, k) => ['p' + k, 'entregables/' + r]));
      try {
        const r = await llamar('prog', GRAFQL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: consulta, variables }) });
        const t = r && r.data && r.data.repository && r.data.repository.ref && r.data.repository.ref.target;
        if (!t) continue;
        lote.forEach((ruta, k) => { const n = t['f' + k] && t['f' + k].nodes && t['f' + k].nodes[0]; if (n && /^\d{4}-\d{2}-\d{2}T/.test(n.committedDate || '')) out.set(ruta, n.committedDate); });
      } catch (e) { if (e.estado === 401) throw e; }
    }
    return out;
  }

  /* ---------- contraseña de la web ---------- */
  // cj: datos/clave.json publicado (null si la web aún no tiene contraseña); clave: la de este navegador, comprobada; pendiente: un cambio a medias.
  const CL = { cj: null, clave: null, pendiente: null };
  async function estadoClave() {
    const f = await leerArchivo('web', CLAVE_JSON);
    try { CL.cj = f ? JSON.parse(f.texto) : null; } catch (e) { CL.cj = null; }
    if (CL.cj && !Cifra.claveJsonValido(CL.cj)) throw new ErrorGH(0, 'El archivo datos/clave.json de la web está dañado. No toques nada y avisa a quien mantiene la web.', 'web');
    CL.pendiente = await Cifra.cargarPendiente();
    const g = await Cifra.cargarClave('datos');
    CL.clave = g && CL.cj && await Cifra.comprobar(g, CL.cj) ? g : null;
    if (!CL.clave && CL.pendiente && CL.cj && await Cifra.comprobar(CL.pendiente.clave, CL.cj)) { // el cambio llegó a subir clave.json: solo faltaba guardarla aquí
      CL.clave = CL.pendiente.clave; await Cifra.guardarClave('datos', CL.clave, true); Cifra.olvidarPendiente(); CL.pendiente = null;
    }
    if (g && !CL.clave && CL.cj) Cifra.olvidarClave('datos');
    return { hay: !!CL.cj, abierta: !!CL.clave, pendiente: !!CL.pendiente, cambio: !!g && !CL.clave && !!CL.cj };
  }
  async function abrirClave(contrasena, recordar) {
    const k = CL.cj && await Cifra.abrir(contrasena, CL.cj);
    if (!k) return false;
    await Cifra.guardarClave('datos', k, recordar);
    CL.clave = k;
    return true;
  }
  function olvidarClave() { Cifra.olvidarClave('datos'); CL.clave = null; }
  const sinClave = () => new ErrorGH(0, CL.cj ? 'Para leer y escribir la web hace falta su contraseña: escríbela en el paso 2.' : 'La web todavía no tiene contraseña. Establécela en el paso 2 antes de publicar nada.', 'web');
  // Sobre → bytes, con la clave de ahora o con la de un cambio a medias.
  async function abrirSobre(s, ruta) {
    for (const k of [CL.clave, CL.pendiente && CL.pendiente.clave]) if (k) { try { return await Cifra.descifrar(k, s); } catch (e) { /* la otra */ } }
    if (!CL.clave) throw sinClave();
    throw new ErrorGH(0, `No puedo abrir ${ruta} con la contraseña de este navegador. Puede que alguien la haya cambiado desde otro sitio: pulsa «Olvidar contraseña en este dispositivo» y escribe la nueva.`, 'web');
  }
  // Un archivo de la web en texto: descifrado si es un sobre; tal cual si aún está en claro (antes de cifrar lo publicado).
  async function textoDe(clave, ruta, texto) {
    if (clave !== 'web' || ruta === CLAVE_JSON || !Cifra.esSobreTexto(texto)) return { texto, enClaro: clave === 'web' && ruta !== CLAVE_JSON };
    return { texto: new TextDecoder().decode(await abrirSobre(JSON.parse(texto), ruta)), enClaro: false };
  }
  // Última barrera: a la web no sube nada que no sea un sobre cifrado (o un clave.json bien formado).
  function exigirCifrado(clave, ruta, texto) {
    if (clave !== 'web') return;
    let ok;
    if (ruta === CLAVE_JSON) { try { ok = Cifra.claveJsonValido(JSON.parse(texto)); } catch (e) { ok = false; } } else ok = Cifra.esSobreTexto(texto);
    if (!ok) throw new ErrorGH(0, 'No se sube nada sin cifrar a la web (' + ruta + ').', 'web');
  }
  async function cifrarPara(clave, ruta, texto) {
    if (clave !== 'web' || ruta === CLAVE_JSON) return texto;
    if (!CL.clave) throw sinClave();
    return JSON.stringify(await Cifra.cifrarTexto(CL.clave, texto)) + '\n';
  }

  async function leer(clave, ruta) {
    const f = await leerArchivo(clave, ruta);
    if (!f) return null;
    const t = await textoDe(clave, ruta, f.texto);
    try { return { sha: f.sha, texto: t.texto, json: JSON.parse(t.texto), enClaro: t.enClaro }; } catch (e) { throw new ErrorGH(0, `El archivo ${ruta} no es un JSON válido.`, clave); }
  }
  /* Carpeta → lista de { name, type } o null si no existe. */
  async function listar(clave, dir) {
    try {
      const r = await llamar(clave, `/contents/${dir}?ref=${lote && clave === 'web' ? lote.cabeza : RAMA}`);
      return Array.isArray(r) ? r : null;
    } catch (e) {
      if (!noEncontrado(e)) throw e;
      if (lote && clave === 'web') await confirmarQueNoEsta(lote.cabeza, dir);   // como en leerArchivo
      return null;
    }
  }
  const soloWeb = (clave, ruta) => (EXTRA.test(ruta.replace(/^datos\//, '')) || ENVIOS_RUTA.test(ruta)) && clave !== 'web';   // datos/extra-*.json y datos/<id>/envios.json: solo en la web, cifrados
  async function escribir(clave, ruta, texto, sha, mensaje) {
    if (!RUTA_OK.test(ruta) || soloWeb(clave, ruta)) throw new ErrorGH(0, 'Ruta no permitida: ' + ruta + '. Solo se escribe en datos/indice.json, datos/clave.json y datos/<id>/jornada_NN.json, actual.json o normativa.pdf.cifrado.');
    exigirCifrado(clave, ruta, texto);
    if (lote && clave === 'web') { lote.cambios.set(ruta, texto); return null; }   // se sube todo junto (unCommit)
    const cuerpo = { message: mensaje, content: aBase64(texto), branch: RAMA, author: AUTOR, committer: AUTOR };
    if (sha) cuerpo.sha = sha;
    return llamar(clave, `/contents/${ruta}`, { method: 'PUT', body: JSON.stringify(cuerpo) });
  }
  async function borrar(clave, ruta, sha, mensaje) {
    if (!RUTA_OK.test(ruta) || EXTRA.test(ruta.replace(/^datos\//, '')) || ruta === PERSONAS || soloWeb(clave, ruta)) throw new ErrorGH(0, 'Ruta no permitida: ' + ruta + '. Solo se borra datos/<id>/jornada_NN.json, actual.json, normativa.pdf.cifrado o (en la web) envios.json.');
    if (lote && clave === 'web') { lote.cambios.set(ruta, null); return null; }
    return llamar(clave, `/contents/${ruta}`, { method: 'DELETE', body: JSON.stringify({ message: mensaje, sha, branch: RAMA, author: AUTOR, committer: AUTOR }) });
  }
  const choque = (e) => e.estado === 409 || e.estado === 422;
  /* Escribe un archivo se haya o no escrito antes: busca su sha al momento y, si alguien lo cambió entre medias, lo busca otra vez.
     `texto` va en claro: si el destino es la web, se cifra aquí. */
  async function poner(clave, ruta, texto, mensaje) { return ponerTal(clave, ruta, await cifrarPara(clave, ruta, texto), mensaje); }
  async function ponerTal(clave, ruta, texto, mensaje) {
    for (let intento = 0; ; intento++) {
      const f = await leerArchivo(clave, ruta);
      try { return await escribir(clave, ruta, texto, f && f.sha, mensaje); } catch (e) { if (!choque(e) || intento) throw e; }
    }
  }
  /* Borra un archivo si existe. Devuelve false si ya no estaba. */
  async function quitar(clave, ruta, mensaje) {
    for (let intento = 0; ; intento++) {
      const f = await leerArchivo(clave, ruta);
      if (!f) return false;
      try { await borrar(clave, ruta, f.sha, mensaje); return true; } catch (e) { if (!choque(e) || intento) throw e; }
    }
  }

  /* ---------- programas-domino: copia del original y Excel del ranking ---------- */
  // El Excel o PDF que sube el árbitro nunca va a la web: a campeonatos-domino solo llegan datos cifrados. Su copia va aquí, al repositorio privado.
  const AR = () => raiz.Archivos;
  const aBase64Bytes = (u) => { let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); };
  const urlRuta = (r) => r.split('/').map(encodeURIComponent).join('/');
  const rutaCopia = (categoria, nombre) => `del_arbitro/${AR().carpetaDe(categoria)}/${nombre}`;
  const pasajero = (e) => e.estado === 0 || e.estado >= 500 || choque(e);
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  // sha del archivo de entregables/ (o null si no existe), sin bajar su contenido más que lo que GitHub trae solo
  async function shaEntregable(ruta) {
    try { const r = await llamar('prog', `/contents/entregables/${urlRuta(ruta)}?ref=${RAMA}`); return (r && r.sha) || null; } catch (e) { if (noEncontrado(e)) return null; throw e; }
  }
  // Un fallo de conexión o de GitHub no deja nada a medias: cada escritura se intenta hasta tres veces. El permiso o el token no se arreglan repitiendo.
  async function conReintentos(fn) {
    for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (!pasajero(e) || i >= 2) throw e; await espera(choque(e) ? 0 : 400 * (i + 1)); } }
  }
  async function guardarCopia(ruta, bytes, mensaje) {
    const contenido = aBase64Bytes(bytes);
    return conReintentos(async () => {
      const sha = await shaEntregable(ruta);
      const cuerpo = { message: mensaje, content: contenido, branch: RAMA, author: AUTOR, committer: AUTOR };
      if (sha) cuerpo.sha = sha;
      return llamar('prog', `/contents/entregables/${urlRuta(ruta)}`, { method: 'PUT', body: JSON.stringify(cuerpo) });
    });
  }
  /* ---------- «Archivos»: eliminar lo que se subió ---------- */
  const RANKING_EXCEL = /^del_arbitro\/ranking-fvd\/Ranking_FVD_\d{4}-\d{2}\.xlsx$/;
  // → '' si se puede eliminar, o la frase que explica por qué no. `rutas`: lo que hay en entregables/ (relativas), para saber cuál es el Excel del ranking que usa el panel.
  function motivoNoEliminar(ruta, rutas) {
    if (typeof ruta !== 'string' || !SUBIDO.test(ruta)) return 'Solo se puede eliminar lo que se guardó con «Subir archivo».';
    const nombre = ruta.split('/').pop();
    if (/^(nombres_jugadores\.json|descargas\.md)$/i.test(nombre) || /^datos_ranking_.*\.json$/i.test(nombre)) return 'Ese archivo lo necesita el panel: no se puede eliminar.';
    const enUso = [...rutas].filter((r) => RANKING_EXCEL.test(r)).sort().pop();
    return ruta === enUso ? 'Es el Excel del ranking que usa el panel: no se puede eliminar.' : '';
  }
  // Borra la versión que se vio (su sha). Si ya no está, no es un error: se puede repetir.
  async function eliminarSubido(ruta, visto) {
    const arbol = await llamar('prog', ARBOL_OK);
    if (arbol.truncated) throw new ErrorGH(0, 'GitHub ha dado la lista de archivos cortada y no puedo saber cuál usa el panel. No he eliminado nada.', 'prog');
    const rutas = (arbol.tree || []).filter((t) => t.type === 'blob' && t.path.startsWith('entregables/')).map((t) => t.path.slice('entregables/'.length));
    const mal = motivoNoEliminar(ruta, rutas);
    if (mal) throw new ErrorGH(0, mal, 'prog');
    await conReintentos(async () => {
      const sha = await shaEntregable(ruta);
      if (!sha && rutas.includes(ruta)) throw new ErrorGH(0, 'No he podido comprobar ese archivo. No he eliminado nada: vuelve a intentarlo en un momento.', 'prog');   // un 404 pasajero no es «ya no está»
      if (!sha) return;
      if (sha !== visto) throw new ErrorGH(0, 'Ese archivo ha cambiado desde que lo viste. No lo elimino: actualiza la lista.', 'prog');
      await llamar('prog', `/contents/entregables/${urlRuta(ruta)}`, { method: 'DELETE', borrado: BORRADO, body: JSON.stringify({ message: 'Eliminar un archivo subido, desde el panel', sha, branch: RAMA, author: AUTOR, committer: AUTOR }) });
    });
  }
  // Su línea de DESCARGAS.md, con el sha de lo que se acaba de leer
  async function quitarDeDescargas(ruta) {
    await conReintentos(async () => {
      const d = await leerArchivo('prog', 'entregables/DESCARGAS.md');
      const texto = d && AR().sinLinea(d.texto, ruta);
      if (!d || texto === d.texto) return;
      await llamar('prog', '/contents/entregables/DESCARGAS.md', { method: 'PUT', body: JSON.stringify({ message: 'Descargas: quitar la línea de un archivo eliminado', content: aBase64(texto), sha: d.sha, branch: RAMA, author: AUTOR, committer: AUTOR }) });
    });
  }
  async function anotarLinea(l) {
    return conReintentos(async () => {
      const d = await leerArchivo('prog', 'entregables/DESCARGAS.md');
      const texto = AR().conLinea(d && d.texto, l.ruta, l.descripcion, l.fecha, l.categoria);
      const cuerpo = { message: `Descargas: línea de ${l.ruta}`, content: aBase64(texto), branch: RAMA, author: AUTOR, committer: AUTOR };
      if (d) cuerpo.sha = d.sha;
      return llamar('prog', '/contents/entregables/DESCARGAS.md', { method: 'PUT', body: JSON.stringify(cuerpo) });
    });
  }
  /* ---------- el archivo de nombres de los jugadores (programas-domino, privado) ---------- */
  const NM = () => raiz.Nombres;
  const dañado = () => new ErrorGH(0, 'El archivo de nombres de los jugadores de programas-domino está dañado o no es el que espero. No lo toco: avisa a quien mantiene la web.', 'prog');
  /* → { sha, datos } o null si aún no existe. */
  async function leerNombres() {
    const f = await leerArchivo('prog', NOMBRES_RUTA);
    if (!f) return null;
    const l = NM().leer(f.texto);
    if (l.error) throw dañado();
    return { sha: f.sha, datos: l.datos };
  }
  /* Aplica `ops` (assets/nombres.js) sobre lo último que haya y lo escribe con el sha de lo que leyó. Si otra mesa guardó entre medias (409 o 422), relee, vuelve a aplicar las mismas operaciones
     y lo intenta una vez más; si vuelve a chocar, lanza el error («Alguien ha cambiado el archivo a la vez…») y no deja nada a medias. → { datos, creado, reintentado }. */
  async function guardarNombres(ops) {
    for (let intento = 0; ; intento++) {
      const f = await leerArchivo('prog', NOMBRES_RUTA);
      let base = NM().vacio();
      if (f) { const l = NM().leer(f.texto); if (l.error) throw dañado(); base = l.datos; }
      const datos = NM().aplicar(base, ops);
      const cuerpo = { message: 'Nombres de los jugadores', content: aBase64(NM().aTexto(datos)), branch: RAMA, author: AUTOR, committer: AUTOR };
      if (f) cuerpo.sha = f.sha;
      try { await llamar('prog', `/contents/${NOMBRES_RUTA}`, { method: 'PUT', body: JSON.stringify(cuerpo) }); return { datos, creado: !f, reintentado: intento > 0 }; }
      catch (e) { if (!choque(e) || intento) throw e; }
    }
  }
  /* Su línea en entregables/DESCARGAS.md, en «Ranking FVD», con la fecha de hoy. Si ya está con esa fecha, no escribe. */
  async function anotarEnDescargas(rutaEntera, descripcion, fecha) {
    return conReintentos(async () => {
      const d = await leerArchivo('prog', 'entregables/DESCARGAS.md');
      const ruta = rutaEntera.replace(/^entregables\//, '');
      if (d && AR().leerDescargas(d.texto).some((x) => x.ruta === ruta && x.fecha === fecha)) return false;
      const cuerpo = { message: `Descargas: línea de ${ruta}`, content: aBase64(AR().conLinea(d && d.texto, ruta, descripcion, fecha, 'Ranking FVD')), branch: RAMA, author: AUTOR, committer: AUTOR };
      if (d) cuerpo.sha = d.sha;
      await llamar('prog', '/contents/entregables/DESCARGAS.md', { method: 'PUT', body: JSON.stringify(cuerpo) });
      return true;
    });
  }
  const anotarNombresEnDescargas = (fecha) => anotarEnDescargas(NOMBRES_RUTA, NOMBRES_DESCARGA, fecha);

  /* ---------- los datos del ranking (programas-domino, privado; formato en docs/ranking/Datos_ranking.md) ---------- */
  // Uno por temporada. Mientras no exista, la web funciona como siempre: solo lo crea «Pasar el ranking al panel».
  function rutaDatosRanking(temporada) {
    if (!/^\d{4}-\d{2}$/.test(temporada || '')) throw new ErrorGH(0, 'Temporada no válida: ' + temporada, 'prog');
    return `${RANKING_DIR}/datos_ranking_${temporada}.json`;
  }
  const dañadoRanking = () => new ErrorGH(0, 'El archivo de datos del ranking de programas-domino está dañado o no es el que espero. No lo toco: avisa a quien mantiene la web.', 'prog');
  const esObjeto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  function datosDeRanking(texto, temporada) {
    let d = null;
    try { d = JSON.parse(texto); } catch (e) { /* d sigue en null */ }
    const vale = esObjeto(d) && d.formato === 'ranking-fvd-datos' && d.version === 1 && d.temporada === temporada && esObjeto(d.ajustes)
      && ['jugadores', 'licencias', 'torneos'].every((k) => Array.isArray(d[k]) && d[k].every(esObjeto))
      && d.torneos.every((t) => Number.isInteger(t.col) && Array.isArray(t.resultados) && t.resultados.every(esObjeto));
    if (!vale) throw dañadoRanking();
    return d;
  }
  /* Las temporadas que tienen archivo de datos, la última primero; [] si ninguna. Si el token no llega a programas-domino no se puede saber: lanza. */
  async function temporadasRanking() {
    const l = await listar('prog', RANKING_DIR);
    if (!l) {
      const a = await acceso('prog'); if (!a.ok) throw new ErrorGH(a.estado, a.msg, 'prog');
      // Un 404 pasajero no es «no hay ranking en el panel»: se confirma con la lista de archivos
      const arbol = await llamar('prog', ARBOL_OK), esta = (x) => x.path.startsWith(RANKING_DIR + '/') && DATOS_RANKING.test(x.path.slice(RANKING_DIR.length + 1));
      if (arbol.truncated || (arbol.tree || []).some(esta)) throw new ErrorGH(0, 'No he podido leer la carpeta del ranking de programas-domino. Vuelve a intentarlo en un momento.', 'prog');
      return [];
    }
    return l.map((x) => x.type === 'file' && DATOS_RANKING.exec(x.name)).filter(Boolean).map((m) => m[1]).sort().reverse();
  }
  /* → { sha, datos } o null si no existe. */
  async function leerDatosRanking(temporada) {
    const f = await leerArchivo('prog', rutaDatosRanking(temporada));
    return f ? { sha: f.sha, datos: datosDeRanking(f.texto, temporada) } : null;
  }
  /* El archivo de datos se crea una sola vez (al pasar el ranking al panel): SIN sha, así que nunca pisa uno que ya exista. Repetirlo con lo mismo no es un error. */
  async function crearDatosRanking(temporada, datos) {
    const ruta = rutaDatosRanking(temporada), texto = JSON.stringify(datos, null, 1) + '\n';
    datosDeRanking(texto, temporada);
    const yaEsta = async () => { const f = await leerArchivo('prog', ruta); if (!f) return false; if (f.texto === texto) return true; throw new ErrorGH(409, `Ya hay datos del ranking ${temporada} en programas-domino (quizá de otra mesa). No los toco.`, 'prog'); };
    if (await yaEsta()) return;
    const cuerpo = { message: `Datos del ranking ${temporada}`, content: aBase64(texto), branch: RAMA, author: AUTOR, committer: AUTOR };
    try { await llamar('prog', `/contents/${ruta}`, { method: 'PUT', body: JSON.stringify(cuerpo) }); } catch (e) { if (!choque(e) || !(await yaEsta())) throw e; }
  }
  /* El Excel del ranking que usa el panel, el de la temporada: 'no' si no hay, 'igual' o 'distinto'. Y guardarlo. */
  const excelDeTemporada = (temporada) => { rutaDatosRanking(temporada); return `del_arbitro/ranking-fvd/Ranking_FVD_${temporada}.xlsx`; };
  async function estadoExcelRanking(temporada, bytes) {
    const sha = await shaEntregable(excelDeTemporada(temporada));
    if (!sha) return 'no';
    const r = await llamar('prog', `/git/blobs/${sha}`);
    return String((r && r.content) || '').replace(/\s/g, '') === aBase64Bytes(bytes) ? 'igual' : 'distinto';
  }
  const guardarExcelRanking = (temporada, bytes) => guardarCopia(excelDeTemporada(temporada), bytes, `Excel del ranking ${temporada}`);
  const anotarExcelRankingEnDescargas = (temporada, fecha) => anotarEnDescargas(`entregables/${excelDeTemporada(temporada)}`,
    `Excel del ranking ${temporada}: el de la Mesa, el que usa el panel. Lleva nombres y licencias: no lo subas a ninguna web pública.`, fecha);
  // Las últimas versiones guardadas del archivo de datos: [{ sha, fecha }], la de ahora la primera
  async function versionesRanking(temporada) {
    const r = await llamar('prog', `/commits?path=${rutaDatosRanking(temporada)}&sha=${RAMA}&per_page=10`);
    return (Array.isArray(r) ? r : []).filter((c) => c && /^[0-9a-f]{40}$/.test(c.sha || '')).map((c) => ({ sha: c.sha, fecha: (c.commit && c.commit.committer && c.commit.committer.date) || null }));
  }
  async function leerVersionRanking(temporada, sha) {
    if (!/^[0-9a-f]{40}$/.test(sha || '')) throw new ErrorGH(0, 'Versión no válida.', 'prog');
    let r = await llamar('prog', `/contents/${rutaDatosRanking(temporada)}?ref=${sha}`);
    if (r && r.content === '' && r.encoding === 'none' && /^[0-9a-f]{40}$/.test(r.sha || '')) r = await llamar('prog', `/git/blobs/${r.sha}`);
    return datosDeRanking(new TextDecoder().decode(bytesDe((r && r.content) || '')), temporada);
  }
  /* Lee los datos, deja que `transformar` (datos → datos nuevos, o null) los cambie y los escribe con el sha de lo leído. Si otra mesa guardó entre medias, relee, vuelve a aplicar y lo intenta
     una vez más. No escribe si no cambia nada. → los datos que quedan guardados. */
  async function guardarDatosRanking(temporada, transformar) {
    const ruta = rutaDatosRanking(temporada);
    for (let intento = 0; ; intento++) {
      const f = await leerArchivo('prog', ruta);
      if (!f) throw new ErrorGH(0, 'El archivo de datos del ranking ya no está en programas-domino. No escribo nada del ranking.', 'prog');
      const antes = JSON.stringify(datosDeRanking(f.texto, temporada));
      const datos = transformar(JSON.parse(antes));
      if (!datos || JSON.stringify(datos) === antes) return JSON.parse(antes);
      const texto = JSON.stringify(datos, null, 1) + '\n';
      datosDeRanking(texto, temporada);   // no se guarda nada que luego no se pueda leer
      const cuerpo = { message: `Datos del ranking ${temporada}`, content: aBase64(texto), sha: f.sha, branch: RAMA, author: AUTOR, committer: AUTOR };
      try { await llamar('prog', `/contents/${ruta}`, { method: 'PUT', body: JSON.stringify(cuerpo) }); return datos; }
      catch (e) { if (!choque(e) || intento) throw e; }
    }
  }
  /* El ranking sacado de los datos pasa las mismas comprobaciones que el del Excel (assets/ranking.js, validar). → lo que impide publicarlo, en frases */
  function bloqueosDelRanking(datos, doc, indice) {
    const D = raiz.DatosRanking, errores = D.contarErrores(D.validar(datos));
    const mal = raiz.Ranking.validar({ doc, estructura: [], celdasError: [], errores }, { indice }).filter((x) => x.gravedad === 'bloquea')
      .map((x) => (x.cod === 'VR6' ? `Los datos del ranking tienen ${errores} error${errores === 1 ? '' : 'es'} (✖) y hay que corregirlo antes de publicar el ranking.`
        : x.msg.replace(/(en|de) la hoja INICIO/g, 'en los datos del ranking').replace(/^Esta hoja WEB no es la del Excel del ranking.*$/, 'El ranking calculado no tiene una versión que la web admita. Avisa a quien mantiene la web.')
          .replace('¿Se guardó el Excel después de calcular?', 'Avisa a quien mantiene la web.')));
    // El identificador tampoco puede llevar el nombre de un jugador que aún no sale en el ranking (las carpetas de la web no se cifran)
    const palabrasDe = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-zñ]+/);
    const nombres = new Set(datos.jugadores.flatMap((j) => [j.nombre, j.apellido1, j.apellido2].flatMap(palabrasDe)).filter((p) => p.length >= 3));
    const delata = String((datos.ajustes && datos.ajustes.web_id) || '').split('-').find((p) => nombres.has(p));
    if (delata && !mal.some((m) => m.includes(`«${delata}»`))) mal.push(`El identificador del ranking lleva «${delata}», que es el nombre o el apellido de un jugador. Las carpetas de la web no se cifran: avisa a quien mantiene la web para cambiarlo.`);
    return mal.length > 3 ? [...mal.slice(0, 3), `Y ${mal.length - 3} fallos más como estos.`] : mal;
  }
  /* El ranking que se publica sale siempre de los datos de ahora: primero se mira lo publicado (su sha) y después los datos, para que no se quede fuera lo que sumó otra mesa.
     construir(datos, nombres) → documento; aTexto: el de assets/ranking.js. → el documento escrito. */
  async function publicarRankingDeDatos(temporada, construir, aTexto, mensaje) {
    for (let intento = 0; ; intento++) {
      const uno = await leerDatosRanking(temporada);
      if (!uno) throw new ErrorGH(0, 'El archivo de datos del ranking ya no está en programas-domino. No escribo nada del ranking.', 'prog');
      const id = uno.datos.ajustes.web_id;
      exigirId(id);
      const ruta = `datos/${id}/actual.json`, viejo = await leerArchivo('web', ruta);
      const n = await leerNombres(), d = await leerDatosRanking(temporada);
      const doc = construir(d.datos, n && n.datos);
      const indice = await leer('web', 'datos/indice.json');
      if (!indice) throw new ErrorGH(0, 'No puedo leer datos/indice.json de la web, así que no publico el ranking. Vuelve a intentarlo en un momento.', 'web');
      const mal = bloqueosDelRanking(d.datos, doc, indice.json);
      if (mal.length) throw new ErrorGH(0, `No publico el ranking. ${mal.join(' ')} El ranking de la web no se ha cambiado. Si este torneo ya se guardó en los datos del ranking (programas-domino), sigue guardado. Para publicar el campeonato sin el ranking, elige «Ahora no» en «Ranking».`, 'web');
      try { await escribir('web', ruta, await cifrarPara('web', ruta, aTexto(doc)), viejo && viejo.sha, mensaje); return doc; }
      catch (e) { if (!choque(e) || intento >= 3) throw e; }
    }
  }
  const anotarDatosRankingEnDescargas = (temporada, fecha) => anotarEnDescargas(rutaDatosRanking(temporada),
    `Datos del ranking ${temporada}: jugadores, licencias y torneos. Lo escribe la mesa de control. Lleva nombres reales: no lo subas a ninguna web pública.`, fecha);
  /* ---------- datos/personas.json: los códigos de persona de cada campeonato (web, cifrado) ---------- */
  const PE = () => raiz.Persona;
  /* Lee personas.json de la web, deja que `transformar` (código → archivo nuevo) lo cambie y lo escribe con el sha de lo que acaba de leer; si otro dispositivo escribió entre medias, vuelve a leer
     y a transformar (hasta cuatro veces). Nunca se escribe lo calculado con una lectura vieja: no se pisan entradas de otros campeonatos. No escribe si no cambia nada (ni crea el archivo vacío). */
  async function actualizarPersonas(transformar, mensaje) {
    for (let intento = 0; ; intento++) {
      const f = await leer('web', PERSONAS);
      let actual = PE().vacio();
      if (f) { const l = PE().leer(f.json); if (l.error) throw new ErrorGH(0, 'El archivo datos/personas.json de la web está dañado. No lo toco: avisa a quien mantiene la web.', 'web'); actual = l.datos; }
      const nuevo = transformar(actual);
      if (!nuevo || PE().aTexto(nuevo) === PE().aTexto(actual)) return false;
      try { await escribir('web', PERSONAS, await cifrarPara('web', PERSONAS, PE().aTexto(nuevo)), f && f.sha, mensaje); return true; }
      catch (e) { if (!choque(e) || intento >= 3) throw e; }
    }
  }
  const nombreDe = (p, k) => [p['j' + k + '_nombre'], p['j' + k + '_apellido1'], p['j' + k + '_apellido2']].filter(Boolean).join(' ');
  // Quién juega en cada pareja o puesto de un JSON publicado (actual.json), con el nombre tal como sale en la web.
  const participantesDe = (actual) => ((actual && actual.participantes) || []).map((p) => ({ id: p.id, nombres: [nombreDe(p, 1), nombreDe(p, 2)] }));
  // ¿Son los mismos participantes (mismas parejas o puestos, con los mismos nombres, sin mirar tildes ni mayúsculas)?
  const clavesDe = (ps) => JSON.stringify([...(ps || [])].map((p) => [p.id, (p.nombres || []).map((x) => NM().norm(x))]).sort((a, b) => a[0] - b[0]));
  const mismosParticipantes = (a, b) => !!a && !!b && clavesDe(a) === clavesDe(b);
  /* Lo que va a personas.json para un campeonato, según el archivo de nombres (programas-domino): { mapa, alias }; null para quitar la entrada; undefined para no tocarla.
     Un error (403, 5xx, un archivo dañado, un token caducado) se lanza: el paso falla, sale «Reintentar» y la entrada se queda como estaba. Si el archivo no existe, no hay códigos que dar: se quita la entrada.
     Si el token no llega a programas-domino (GitHub contesta 404, como a quien no existe), no se puede saber quién es quién: la entrada solo se deja si los participantes son los mismos que había (`antes`);
     si cambiaron o no se sabe cómo estaban, se quita, para que ningún código señale a otra persona. */
  async function calcularPersonas(id, participantes, antes) {
    const n = await leerNombres();
    if (n) return { mapa: NM().asignaciones(n.datos, id, participantes).mapa, alias: NM().aliasMapa(n.datos) };
    const a = await acceso('prog');
    if (a.ok) return null;
    if (a.estado !== 403 && a.estado !== 404) throw new ErrorGH(a.estado || 0, a.msg, 'prog');
    return mismosParticipantes(participantes, antes) ? undefined : null;
  }
  /* El paso de un plan que deja personas.json coherente con un campeonato. `calcular`: async () → { mapa, alias } (lo nuevo), null (quitar la entrada) o undefined (no tocar). Se calcula al ejecutar el paso,
     no al montar el plan, y se repite sin duplicar nada: la entrada del campeonato se sustituye entera y los alias se suman. */
  const pasoPersonas = (id, calcular, mensaje) => paso('Actualizar los códigos de personas (personas.json)', async () => {
    const r = await calcular();
    if (r === undefined) return;
    await actualizarPersonas((d) => { const x = PE().conTorneo(d, id, r && r.mapa); return r && r.alias ? PE().conAlias(x, r.alias, true) : x; }, mensaje);
  });
  /* Lo mismo para varios campeonatos a la vez (la revisión de los ya publicados): se lee el archivo de nombres una vez y personas.json se escribe una vez, con todas las entradas. items: [{ id, participantes }].
     Con `opciones.limpiar` (la revisión), salen de personas.json los campeonatos que ya no están en el índice de la web (si el índice no se puede leer, no se quita nada). */
  const pasoPersonasLote = (items, mensaje, opciones) => paso('Actualizar los códigos de personas (personas.json)', async () => {
    const lista = typeof items === 'function' ? await items() : items;               // una función: se calcula al ejecutar, con lo publicado en ese momento
    const n = await leerNombres();                                                      // un error se lanza tal cual: «Reintentar»
    if (!n) throw new ErrorGH(0, 'No he podido leer el archivo de nombres para dar los códigos a la web: no existe o el token no llega a programas-domino.', 'prog');
    const alias = NM().aliasMapa(n.datos);
    let vivos = null;
    if (opciones && opciones.limpiar) { const i = await leer('web', 'datos/indice.json'); if (i && i.json && Array.isArray(i.json.torneos)) vivos = new Set([...i.json.torneos.map((t) => t && t.id), ...lista.map((it) => it.id)]); }
    await actualizarPersonas((d) => {
      let x = d;
      for (const it of lista) x = PE().conTorneo(x, it.id, NM().asignaciones(n.datos, it.id, it.participantes).mapa);
      if (vivos) for (const id of Object.keys(x.torneos)) if (!vivos.has(id)) x = PE().conTorneo(x, id, null);
      return PE().conAlias(x, alias, true);
    }, mensaje);
  });
  /* Lee un JSON de la web, deja que `transformar` (json → texto nuevo, o null si no hay nada que cambiar) lo cambie y lo escribe con el sha de lo que acaba de leer. Si otra mesa lo cambió entre medias,
     vuelve a leer y a transformar (hasta cuatro veces): nunca se escribe lo calculado con una lectura vieja. → true si escribió. */
  async function reescribir(clave, ruta, transformar, mensaje) {
    for (let intento = 0; ; intento++) {
      const f = await leer(clave, ruta);
      if (!f) return false;
      const texto = transformar(f.json);
      if (!texto) return false;
      try { await escribir(clave, ruta, await cifrarPara(clave, ruta, texto), f.sha, mensaje); return true; }
      catch (e) { if (!choque(e) || intento >= 3) throw e; }
    }
  }
  /* Cambia cómo salen unas personas en un campeonato YA publicado: reescribe los archivos de ESE campeonato (jornada_NN.json y actual.json) cambiando solo su nombre (nombres.js, conNombresEnJson). Los resultados,
     la lista «jornadas» y las fechas «publicado» quedan como estaban. cambios: [{ u, q, de (como sale ahora), a: { n, a, a2 } }]. Cada paso se puede repetir: lo que ya está cambiado no se toca. */
  async function planCambiarNombres(w, cambios, mensaje) {
    exigirId(w);
    const dir = await archivosDe('web', w);
    if (!dir || !dir.nombres.includes('actual.json')) throw new ErrorGH(0, 'Ese campeonato no está en la web.', 'web');
    const nombres = dir.nombres.filter((n) => /^(jornada_\d{2}|actual)\.json$/.test(n));
    const pasos = nombres.map((nombre) => paso(`Cambiar los nombres en ${nombre}`, () => reescribir('web', `datos/${w}/${nombre}`, (j) => { const r = NM().conNombresEnJson(j, cambios); return r.cambio ? C().aTexto(r.json) : null; }, mensaje)));
    pasos.push(paso('Actualizar el nombre corto del ganador en indice.json', async () => {
      const a = await leer('web', `datos/${w}/actual.json`);
      if (!a) return;
      await reescribir('web', 'datos/indice.json', (i) => {
        const e = ((i && i.torneos) || []).find((t) => t.id === w), p = e && e.ganador && (a.json.participantes || []).find((x) => x.id === e.ganador.id);
        if (!p || p.corto === e.ganador.corto) return null;
        return C().aTexto({ ...i, torneos: i.torneos.map((t) => (t === e ? { ...t, ganador: { ...t.ganador, corto: p.corto } } : t)) });
      }, mensaje);
    }));
    return { pasos, archivos: nombres.length };
  }
  // Al eliminar un campeonato, sus sitios salen también del archivo de nombres (si se puede: es una limpieza, no bloquea).
  const pasoLimpiarSitios = (id) => paso('Quitar el campeonato del archivo de nombres', async () => {
    try {
      const n = await leerNombres();
      if (!n || !JSON.stringify(n.datos).includes(`"w":"${id}"`)) return;
      await guardarNombres([{ op: 'torneo', w: id }]);
    } catch (e) { if (e.estado === 401) throw e; }
  });

  /* Plan para guardar el original en entregables/del_arbitro/<categoría>/ y añadir su línea a DESCARGAS.md, en su categoría. */
  function planCopia(bytes, nombre, categoria, descripcion) {
    const A = AR();
    if (!A.nombreValido(nombre)) throw new ErrorGH(0, 'El nombre del archivo no vale: sin barras, dos puntos, comillas, «?», «#» ni «%», y sin empezar por un punto.', 'prog');
    if (!bytes.length || bytes.length > A.MAX_SUBIDA) throw new ErrorGH(0, 'Ese archivo está vacío o es demasiado grande.', 'prog');
    if (!A.CATEGORIAS_SUBIR.includes(categoria)) throw new ErrorGH(0, 'Elige la categoría del archivo: es obligatoria.', 'prog');
    if (rutaCopia(categoria, nombre) === NOMBRES_RUTA.replace(/^entregables\//, '')) throw new ErrorGH(0, 'Ese nombre es el del archivo de nombres de los jugadores, que escribe la mesa de control sola. Cambia el nombre del archivo para guardarlo.', 'prog');
    if (DATOS_RANKING.test(nombre) && rutaCopia(categoria, nombre) === `${RANKING_DIR.replace(/^entregables\//, '')}/${nombre}`) throw new ErrorGH(0, 'Ese nombre es el de los datos del ranking, que escribe la mesa de control sola. Cambia el nombre del archivo para guardarlo.', 'prog');
    if (!A.descripcionValida(descripcion)) throw new ErrorGH(0, 'Escribe qué es el archivo: la descripción es obligatoria.', 'prog');
    const ruta = rutaCopia(categoria, nombre), linea = { ruta, descripcion, fecha: A.fechaHoy(), categoria };
    return { ruta, pasos: [
      paso(`Guardar ${nombre} en programas-domino (privado)`, () => guardarCopia(ruta, bytes, `Subir ${nombre} (del árbitro)`)),
      paso('Añadir su línea a DESCARGAS.md', () => anotarLinea(linea)),
    ] };
  }
  /* El Excel del ranking de la temporada más reciente que case con `re` en el árbol de entregables/ → { nombre, bytes } o null. Solo lee. */
  async function excelMasReciente(arbol, re) {
    const cand = ((arbol && arbol.tree) || []).filter((t) => t.type === 'blob').map((t) => ({ t, m: re.exec(t.path) }))
      .filter((x) => x.m).sort((a, b) => (b.m[1] + b.m[2]).localeCompare(a.m[1] + a.m[2]));
    if (!cand.length) return null;
    const r = await llamar('prog', `/git/blobs/${cand[0].t.sha}`);
    return { nombre: cand[0].t.path.split('/').pop(), bytes: bytesDe((r && r.content) || '') };
  }
  const RANKING_ARBITRO = /^entregables\/del_arbitro\/ranking-fvd\/Ranking_FVD_(\d{4})-(\d{2})\.xlsx$/, RANKING_COPIA = /^entregables\/ranking\/Ranking_FVD_(\d{4})-(\d{2})\.xlsx$/;
  const rankingDelArbitro = async () => excelMasReciente(await llamar('prog', ARBOL_OK), RANKING_ARBITRO);       // el bueno: el que sube y mantiene el árbitro
  const rankingDeEntregables = async () => excelMasReciente(await llamar('prog', ARBOL_OK), RANKING_COPIA);       // una copia antigua del programa
  /* Un único sitio decide qué Excel del ranking usa el panel (buscar jugadores, primer relleno, formas de cada torneo): el del árbitro y, solo si no existe, la copia de entregables/ranking/,
     marcada con copiaAntigua para avisar en pantalla de que puede no estar al día. → { nombre, bytes, copiaAntigua } o null. Una sola consulta del árbol. */
  async function rankingExcel() {
    const arbol = await llamar('prog', ARBOL_OK);
    const a = await excelMasReciente(arbol, RANKING_ARBITRO);
    if (a) return { ...a, copiaAntigua: false };
    const b = await excelMasReciente(arbol, RANKING_COPIA);
    return b ? { ...b, copiaAntigua: true } : null;
  }

  /* ---------- torneos ---------- */
  const C = () => raiz.Contrato;
  const ahora = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const ordenArchivos = (a, b) => (a === 'actual.json') - (b === 'actual.json') || (a < b ? -1 : a > b ? 1 : 0); // jornadas primero, actual.json al final
  const idValido = (id) => ID_OK.test(id || '');
  function exigirId(id) { if (!idValido(id)) throw new ErrorGH(0, 'Identificador no permitido: ' + id); }

  /* Los archivos de datos de un torneo en un repositorio, y si tiene normativa. Lo que no es de datos (un folleto.pdf, por ejemplo) queda en `otros`. */
  async function archivosDe(clave, id) {
    exigirId(id);
    const lista = await listar(clave, `datos/${id}`);
    if (!lista) return null;
    const nombres = lista.filter((x) => x.type === 'file' && ARCHIVO_DATOS.test(x.name)).map((x) => x.name).sort(ordenArchivos);
    const normativa = lista.some((x) => x.type === 'file' && x.name === NORMATIVA);
    const envios = clave === 'web' && lista.some((x) => x.type === 'file' && x.name === ENVIOS_NOMBRE);   // el K_env del campeonato no es un archivo de datos ni «otro»: tiene su sitio
    return { nombres, normativa, envios, otros: lista.filter((x) => !nombres.includes(x.name) && x.name !== NORMATIVA && !(envios && x.name === ENVIOS_NOMBRE)).map((x) => x.name) };
  }
  /* Además los lee y comprueba que son JSON del torneo pedido. */
  async function leerTorneo(clave, id) {
    const dir = await archivosDe(clave, id);
    if (!dir) return null;
    if (!dir.nombres.includes('actual.json')) throw new ErrorGH(0, `La carpeta datos/${id} no tiene actual.json.`, clave);
    const archivos = [];
    for (const nombre of dir.nombres) {
      const f = await leer(clave, `datos/${id}/${nombre}`);
      if (!f || !f.json.torneo || f.json.torneo.id !== id) throw new ErrorGH(0, `${nombre} no es del torneo ${id}.`, clave);
      archivos.push({ nombre, ruta: `datos/${id}/${nombre}`, texto: f.texto, json: f.json });
    }
    return { archivos, otros: dir.otros, normativa: dir.normativa, envios: dir.envios, actual: archivos[archivos.length - 1].json };
  }
  const entradaDe = (ind, id) => ((ind && ind.torneos) || []).find((x) => x.id === id) || null;

  /* Cada operación devuelve un plan: pasos en orden seguro que se pueden repetir (cada uno vuelve a leer lo que necesita). */
  const paso = (txt, fn) => ({ txt, fn });
  const pasoIndice = (clave, mensaje, nuevo) => paso(`Actualizar indice.json (${clave === 'web' ? 'web' : 'borradores'})`, async () => {
    const i = await leer(clave, 'datos/indice.json');
    await poner(clave, 'datos/indice.json', C().aTexto(nuevo(i && i.json)), mensaje);
  });
  const pasosCopiar = (a, archivos, mensaje) => archivos.map((x) => paso(`Copiar ${x.nombre} a ${a === 'web' ? 'la web' : 'borradores'}`, () => poner(a, x.ruta, x.texto, mensaje)));
  const pasosBorrar = (clave, id, nombres, mensaje) => nombres.slice().sort((x, y) => ordenArchivos(y, x)) // actual.json primero: si queda algo a medias, nadie ve datos sueltos
    .map((n) => paso(`Borrar ${n} de ${clave === 'web' ? 'la web' : 'borradores'}`, () => quitar(clave, `datos/${id}/${n}`, mensaje)));

  /* Borrador → web: el borrador pasa a la web y deja de estar en borradores. Orden, el mismo de «Ocultar» al revés: 1) copia los archivos a la web; 2) lo añade al índice de la web;
     3) lo quita del índice de borradores; 4) borra sus archivos de borradores (actual.json primero). Así la portada pública nunca apunta a archivos que no existen. Solo se borra
     lo de ese campeonato (datos/<id>/jornada_NN.json y actual.json, con las rutas permitidas de siempre). Si se corta a medias, la web queda bien y lo que falte se ve como «Falta» y,
     si se cierra la página, como resto en borradores. Una normativa que hubiera en borradores no se copia ni se borra: sale en el aviso de «archivos que esta página no copia ni borra».
     Si el campeonato ya está en la web (con partidas), no se copia encima: se hace lo mismo que al subir esas partidas directamente (planExcel de publicar.js). Cada partida del borrador
     se escribe en la web; la lista «jornadas» de actual.json conserva las de la web y suma las del borrador (Contrato.jornadasNuevas/conJornadas); y solo si la más alta del borrador
     no es anterior a la más alta de la web, actual.json (clasificación, estado) y el índice pasan a ser los del borrador. Si es anterior, ni el actual ni el índice cambian.
     Cada paso lee lo que hay en ese momento y no suma dos veces: repetir los pasos que faltan termina sin perder ni duplicar nada. Lo de borradores se borra al final, con todo ya en la web.
     Antes de escribir nada se comprueba que cada número de partida del borrador es un entero de 1 a n_jornadas (como mucho 99), y que la web no tiene partidas sin un actual.json con su número entero
     (si no, se para: los datos de la web retrocederían). Antes de cada copia se vuelve a leer la web: si esa partida ya existe, no estaba en «sustituye» y no la ha escrito este plan, para con «La web ha cambiado». */
  const sinLista = (j) => { const { jornadas, ...resto } = j; return resto; };
  const numeroDe = (j) => (j && j.jornada && Number.isInteger(j.jornada.numero) ? j.jornada.numero : null);
  const archivoDe = (n) => `jornada_${String(n).padStart(2, '0')}.json`;
  const CAMBIADA = 'La web ha cambiado: vuelve a abrir Publicar.';
  const enteroDe = (v) => (Number.isInteger(v) ? v : typeof v === 'string' && /^\d{1,2}$/.test(v) ? +v : null);
  /* La lista «jornadas» de un actual.json de la web, con los números como enteros (alguna vez llegó «5» como texto). Otra cosa, se rechaza. */
  function listaDe(j) {
    if (j.jornadas == null) return [];
    const mal = () => new ErrorGH(0, 'La lista de partidas del actual.json de la web trae un número que no es un entero. No publico el borrador: arréglalo antes en la web.', 'web');
    if (!Array.isArray(j.jornadas)) throw mal();
    return j.jornadas.map((x) => { const n = x && enteroDe(x.numero); if (n == null) throw mal(); return { ...x, numero: n }; });
  }
  async function planPublicarBorrador(id) {
    const t = await leerTorneo('borr', id);
    if (!t) throw new ErrorGH(0, 'Ese borrador no tiene archivos en campeonatos-borradores.', 'borr');
    const ind = await leer('borr', 'datos/indice.json');
    const entrada = entradaDe(ind && ind.json, id);
    if (!entrada) throw new ErrorGH(0, 'Ese borrador no está en el índice de borradores, así que no sé cómo apuntarlo en la web.', 'borr');
    const msg = `Publicar borrador ${id}`;
    const otros = t.normativa ? [...t.otros, NORMATIVA] : t.otros;
    const cola = [   // «despues»: lo de borradores va después de que todo esté en la web (publicar.js junta lo demás en un commit)
      pasoIndice('borr', msg, (i) => C().indiceSin(i, id, ahora())),
      ...pasosBorrar('borr', id, t.archivos.map((x) => x.nombre), msg),
    ].map((p) => ({ ...p, despues: true }));
    const rActual = `datos/${id}/actual.json`;
    const partidas = t.archivos.filter((x) => x.nombre !== 'actual.json' || (x.json && x.json.jornada !== undefined));
    if (!partidas.length) return publicarTalCual(); // el ranking no tiene partidas: se publica como siempre
    // Cada partida del borrador: un entero de 1 a n_jornadas (como mucho 99) y en el archivo que le toca.
    const nj = t.actual.torneo.n_jornadas, tope = Number.isInteger(nj) && nj >= 1 ? Math.min(nj, 99) : 0, unid = t.actual.torneo.tipo === 'sp' ? 'jornada' : 'partida';
    if (!tope) throw new ErrorGH(0, 'El borrador no trae cuántas jornadas tiene el campeonato (n_jornadas). Arréglalo en borradores antes de publicar.', 'borr');
    for (const x of t.archivos) {
      const n = numeroDe(x.json);
      if (n == null) throw new ErrorGH(0, `${x.nombre} no trae el número de la ${unid} como un número entero. Arréglalo en borradores antes de publicar.`, 'borr');
      if (n < 1 || n > tope) throw new ErrorGH(0, `La ${unid} ${n} (${x.nombre}) no está entre 1 y ${tope}. Arréglalo en borradores antes de publicar.`, 'borr');
      if (x.nombre !== 'actual.json' && x.nombre !== archivoDe(n)) throw new ErrorGH(0, `${x.nombre} dice que es la partida ${n}. Arréglalo en borradores antes de publicar.`, 'borr');
    }
    // Qué hay ya en la web de este campeonato.
    const dirWeb = await archivosDe('web', id);
    const archivosWeb = dirWeb ? dirWeb.nombres.filter((n) => n !== 'actual.json') : [];
    const web = await leer('web', rActual);
    const sinNumero = 'La web tiene partidas de este campeonato, pero el número de la partida de su actual.json no es un entero. No publico el borrador para que los datos de la web no retrocedan: arréglalo antes en la web.';
    /* Lo que hay ahora en la web: su actual.json (con la lista de partidas ya en enteros) y el número de su partida más alta. Si ya no está, o no vale, para con un mensaje claro. */
    const webAhora = async () => {
      const a = await leer('web', rActual);
      if (!a) throw new ErrorGH(0, 'Este campeonato ya no está en la web (¿lo han eliminado?). Vuelve a abrir Publicar.', 'web');
      if (!a.json.torneo || a.json.torneo.id !== id) throw new ErrorGH(0, `${rActual} no es del torneo ${id}.`, 'web');
      const numero = numeroDe(a.json);
      if (numero == null) throw new ErrorGH(0, sinNumero, 'web');
      return { ...a, numero, lista: listaDe(a.json) };
    };
    if (!web) {
      if (archivosWeb.length) throw new ErrorGH(0, 'La web tiene partidas de este campeonato pero no su actual.json. No publico el borrador para que los datos de la web no retrocedan: arréglalo antes en la web.', 'web');
      return publicarTalCual(); // un torneo que no estaba en la web
    }
    if (!web.json.torneo || web.json.torneo.id !== id) throw new ErrorGH(0, `${rActual} no es del torneo ${id}.`, 'web');
    const listaWeb = listaDe(web.json);
    if (numeroDe(web.json) == null) {
      if (archivosWeb.length || listaWeb.length) throw new ErrorGH(0, sinNumero, 'web');
      return publicarTalCual(web.json);
    }
    function publicarTalCual(webAntes) {                       // webAntes: el actual.json que había en la web (si había), para saber si los participantes cambian
      return { otros, archivos: t.archivos.length, entrada, mezcla: false, pasos: [
        ...pasosCopiar('web', t.archivos, msg),
        pasoIndice('web', msg, (i) => C().indiceCon(i, entrada, ahora())),
        pasoPersonas(id, () => calcularPersonas(id, participantesDe(t.actual), webAntes && participantesDe(webAntes)), msg),
        ...cola,
      ] };
    }
    // Las partidas del borrador: sus jornada_NN.json y, si su actual.json es de otra (un borrador antiguo sin archivo de esa partida), el propio actual.json.
    const js = t.archivos.filter((x) => x.nombre !== 'actual.json').map((x) => x.json);
    const delActual = !js.some((j) => numeroDe(j) === numeroDe(t.actual));
    if (delActual) js.push(sinLista(t.actual));
    js.sort((x, y) => numeroDe(x) - numeroDe(y));
    const ahoraTxt = ahora();
    const pub = js.map((j) => ({ ...j, publicado: ahoraTxt })); // como al subirlas directamente: se publican ahora
    const ultimo = pub[pub.length - 1];
    // Qué había ya en la web: sus archivos de partida, su lista y su partida más alta.
    const hay = new Set([...archivosWeb.map((n) => +/\d+/.exec(n)[0]), ...listaWeb.map((x) => x.numero), numeroDe(web.json)]);
    const nums = pub.map(numeroDe);
    const enWeb = numeroDe(web.json), delBorrador = numeroDe(ultimo);
    let reciente = delBorrador >= enWeb;
    const base = () => (numeroDe(t.actual) === delBorrador ? { ...sinLista(t.actual), publicado: ahoraTxt } : sinLista(ultimo)); // el actual.json del borrador (con sus ediciones) si es de la partida más alta
    /* La web puede cambiar entre este plan y cada paso. Antes de cada copia se lee lo que hay: si esa partida ya existe en la web, no estaba entre las que el plan dijo que sustituye
       (las de la casilla) y no es la que este mismo plan acaba de escribir (mismo texto, ya intentada), alguien la ha publicado después y no se pisa. */
    const sustituye = new Set(nums.filter((n) => hay.has(n))), intentadas = new Set();
    const pasoCopiar = (j) => { const n = numeroDe(j), r = `datos/${id}/${archivoDe(n)}`, texto = C().aTexto(j); return paso(`Copiar ${archivoDe(n)} a la web`, async () => {
      const w = await webAhora();
      const f = await leer('web', r);
      const existe = !!f || w.lista.some((x) => x.numero === n) || w.numero === n;
      if (existe && !sustituye.has(n) && !(f && intentadas.has(n) && f.texto === texto)) throw new ErrorGH(0, CAMBIADA, 'web');
      intentadas.add(n);
      await poner('web', r, texto, msg);
    }); };
    const pasos = [
      ...pub.map(pasoCopiar),
      paso('Apuntar las partidas en actual.json (web)', async () => {
        const a = await webAhora();
        reciente = delBorrador >= a.numero;
        await poner('web', rActual, C().aTexto(C().conJornadas(reciente ? base() : sinLista(a.json), C().jornadasNuevas(pub, { ...a.json, jornadas: a.lista }))), msg);
      }),
      paso('Actualizar indice.json (web)', async () => {
        const i = await leer('web', 'datos/indice.json');
        if (!reciente && entradaDe(i && i.json, id)) return; // partidas anteriores a la última publicada: el índice sigue como estaba
        const a = reciente ? base() : (await webAhora()).json;
        await poner('web', 'datos/indice.json', C().aTexto(C().indiceNuevo(i && i.json, a)), msg);
      }),
      // Solo si la partida más alta es la del borrador cambia el campeonato que ve la web (y con él, sus participantes): entonces se recalcula entero. Si el borrador es anterior, las asignaciones de la web se quedan como están.
      pasoPersonas(id, () => (reciente ? calcularPersonas(id, participantesDe(base()), participantesDe(web.json)) : undefined), msg),
      ...cola,
    ];
    return { otros, archivos: t.archivos.length, entrada, mezcla: true, unidad: t.actual.torneo.tipo === 'sp' ? 'jornada' : 'partida', reciente, enWeb, delBorrador,
      anade: nums.filter((n) => !hay.has(n)), sustituye: nums.filter((n) => hay.has(n)), pasos };
  }

  /* Web → borradores. Orden: 1) copia a borradores (datos, luego su índice); 2) quita la entrada del índice de la web;
     3) borra los archivos de la web. Así la portada pública nunca apunta a archivos que no existen. */
  async function planOcultar(id) {
    const t = await leerTorneo('web', id);
    if (!t) throw new ErrorGH(0, 'Ese torneo no tiene archivos en la web.', 'web');
    const ind = await leer('web', 'datos/indice.json');
    const entrada = entradaDe(ind && ind.json, id);
    if (!entrada) throw new ErrorGH(0, 'Ese torneo no está en el índice de la web.', 'web');
    const msg = `Ocultar ${id}`;
    return { otros: t.otros, normativa: t.normativa, archivos: t.archivos.length, pasos: [
      ...pasosCopiar('borr', t.archivos, msg),
      pasoIndice('borr', msg, (i) => C().indiceCon(i, entrada, ahora())),
      pasoIndice('web', msg, (i) => C().indiceSin(i, id, ahora())),
      pasoPersonas(id, async () => null, msg),
      ...pasoQuitarNormativa('web', id, t.normativa, msg),
      ...pasosBorrar('web', id, t.archivos.map((x) => x.nombre), msg),
    ] };
  }

  /* Borra un torneo de un repositorio: primero lo quita del índice, luego borra sus archivos. */
  async function planEliminar(clave, id) {
    const dir = await archivosDe(clave, id);
    const msg = `Eliminar ${id}`;
    return { otros: dir ? dir.otros : [], normativa: !!(dir && dir.normativa), archivos: dir ? dir.nombres.length : 0, pasos: [
      pasoIndice(clave, msg, (i) => C().indiceSin(i, id, ahora())),
      ...(clave === 'web' ? [pasoPersonas(id, async () => null, msg), pasoLimpiarSitios(id)] : []),
      ...pasoQuitarNormativa(clave, id, dir && dir.normativa, msg),
      ...(dir && dir.envios ? [paso('Borrar envios.json de la web', () => quitar('web', rutaEnvios(id), msg))] : []),   // la clave de los envíos de ese campeonato: sin ella los envíos ya no se pueden leer
      ...pasosBorrar(clave, id, dir ? dir.nombres : [], msg),
    ] };
  }

  /* Cambia nombre, temporada y estado (en actual.json y en indice.json) y el orden en la portada (solo indice.json). Primero los datos, al final el índice. */
  const TEMPORADA_OK = /^\d{4}(-\d{2}(\d{2})?)?$/;
  function validarEdicion(c) {
    const nombre = String(c.nombre == null ? '' : c.nombre).trim();
    if (nombre.length < 3 || nombre.length > 120 || /[\u0000-\u001f]/.test(nombre)) return 'El nombre tiene que tener entre 3 y 120 caracteres.';
    const temp = String(c.temporada == null ? '' : c.temporada).trim();
    if (temp && !TEMPORADA_OK.test(temp)) return 'La temporada se escribe como 2026-2027 o 2026-27 (o se deja vacía).';
    if (!['en_juego', 'proximo', 'terminado'].includes(c.estado)) return 'El estado tiene que ser en juego, próximo o terminado.';
    if (!Number.isInteger(c.orden) || c.orden < 1 || c.orden > 999) return 'El puesto en la portada es un número entero desde 1.';
    return null;
  }
  async function planEditar(clave, id, c) {
    exigirId(id);
    const fallo = validarEdicion(c);
    if (fallo) throw new ErrorGH(0, fallo, clave);
    const a = await leer(clave, `datos/${id}/actual.json`);
    if (!a || !a.json.torneo) throw new ErrorGH(0, `No encuentro datos/${id}/actual.json.`, clave);
    const nuevo = { nombre: String(c.nombre).trim(), temporada: String(c.temporada || '').trim() || null, estado: c.estado, orden: c.orden };
    const primero = (a.json.clasificacion || []).find((x) => x.grupo === 'A' && x.puesto === 1);
    const p = primero && (a.json.participantes || []).find((x) => x.id === primero.id);
    nuevo.ganador = p ? { id: p.id, corto: p.corto } : null;
    const act = JSON.parse(a.texto);
    Object.assign(act.torneo, { nombre: nuevo.nombre, temporada: nuevo.temporada, estado: nuevo.estado });
    const msg = `Editar ${id}`;
    return { otros: [], archivos: 1, pasos: [
      paso('Guardar actual.json', () => poner(clave, `datos/${id}/actual.json`, C().aTexto(act), msg)),
      pasoIndice(clave, msg, (i) => C().indiceEditado(i, id, nuevo, ahora())),
    ] };
  }

  /* ---------- normativa (PDF cifrado) ---------- */
  const pasoQuitarNormativa = (clave, id, hay, msg) => (hay ? [paso(`Borrar ${NORMATIVA} de ${clave === 'web' ? 'la web' : 'borradores'}`, () => quitar(clave, `datos/${id}/${NORMATIVA}`, msg))] : []);
  const esPdf = (u) => u.length > 4 && u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46; // %PDF
  function planNormativa(id, bytes) {
    exigirId(id);
    if (!esPdf(bytes)) throw new ErrorGH(0, 'Ese archivo no es un PDF. Elige el PDF de la normativa.', 'web');
    if (bytes.length > MAX_PDF) throw new ErrorGH(0, `Ese PDF pesa ${Math.round(bytes.length / 1048576)} MB; el máximo son ${MAX_PDF / 1048576} MB.`, 'web');
    if (!CL.clave) throw sinClave();
    return { pasos: [paso(`Cifrar y subir ${NORMATIVA}`, async () => ponerTal('web', `datos/${id}/${NORMATIVA}`, JSON.stringify(await Cifra.cifrar(CL.clave, bytes)) + '\n', `Normativa ${id}`))] };
  }
  /* ---------- páginas sueltas con contraseña ---------- */
  // `datos` ya validado y limpio (Extras.deArchivo). Se cifra aquí con la clave de la web (poner → cifrarPara) y la última barrera (exigirCifrado) lo comprueba.
  function planExtra(pagina, datos) {
    const nombre = `extra-${pagina}.json`;
    if (!EXTRA.test(nombre) || !datos || datos.tipo !== 'extra' || datos.pagina !== pagina) throw new ErrorGH(0, 'Página no permitida: ' + pagina, 'web');
    if (!CL.clave) throw sinClave();
    return { ruta: 'datos/' + nombre, pasos: [paso(`Cifrar y subir datos/${nombre}`, () => poner('web', 'datos/' + nombre, JSON.stringify(datos) + '\n', `Contenido de ${pagina}.html`))] };
  }
  const planQuitarNormativa = (id) => { exigirId(id); return { pasos: pasoQuitarNormativa('web', id, true, `Quitar normativa ${id}`) }; };

  /* ---------- cifrar lo publicado ---------- */
  /* Vuelve a cifrar todo lo publicado con `nueva` ({ json, clave }): para estrenar contraseña (los archivos están en claro), para cambiarla
     y para «Cifrar lo publicado» (nueva = la de ahora). Orden: los datos de cada torneo, después indice.json y al final clave.json,
     así la web cambia de contraseña de golpe. Cada paso mira el archivo al momento: si ya va con la clave nueva, no lo toca; por eso se puede repetir. */
  async function planRecifrar(nueva) {
    const cambia = !CL.cj || CL.cj.sal !== nueva.json.sal;
    if (!cambia && !CL.clave) throw sinClave();
    const raizDatos = (await listar('web', 'datos')) || [];
    const rutas = [];
    for (const d of raizDatos.filter((x) => x.type === 'dir' && ID_OK.test(x.name))) {
      for (const f of (await listar('web', `datos/${d.name}`)) || []) if (f.type === 'file' && (ARCHIVO_DATOS.test(f.name) || f.name === NORMATIVA || f.name === ENVIOS_NOMBRE)) rutas.push(`datos/${d.name}/${f.name}`); // envios.json también: la contraseña cambia, K_env no
    }
    for (const x of raizDatos) if (x.type === 'file' && EXTRA.test(x.name)) rutas.push('datos/' + x.name);
    if (raizDatos.some((x) => x.type === 'file' && x.name === 'personas.json')) rutas.push(PERSONAS);
    if (raizDatos.some((x) => x.type === 'file' && x.name === 'indice.json')) rutas.push('datos/indice.json');
    const msg = !CL.cj ? 'Poner contraseña a la web' : cambia ? 'Cambiar la contraseña de la web' : 'Cifrar lo publicado';
    const pasos = rutas.map((r) => paso(`Cifrar ${r.slice(6)}`, () => recifrar(r, nueva.clave, msg)));
    if (cambia) {
      pasos.push(paso('Subir clave.json (la web cambia de contraseña)', () => ponerTal('web', CLAVE_JSON, JSON.stringify(nueva.json, null, 1) + '\n', msg)));
      pasos.push(paso('Guardar la clave nueva en este navegador', async () => { await Cifra.guardarClave('datos', nueva.clave, true); Cifra.olvidarPendiente(); Object.assign(CL, { cj: nueva.json, clave: nueva.clave, pendiente: null }); }));
    }
    return { pasos, archivos: rutas.length, cambia };
  }
  async function recifrar(ruta, k, msg) {
    for (let intento = 0; ; intento++) {
      const f = await leerArchivo('web', ruta);
      if (!f) return;
      let bytes;
      if (Cifra.esSobreTexto(f.texto)) {
        const s = JSON.parse(f.texto);
        try { await Cifra.descifrar(k, s); return; } catch (e) { /* aún con la clave de antes */ }
        bytes = await abrirSobre(s, ruta);
      } else if (ruta.endsWith('.json') && !ENVIOS_RUTA.test(ruta)) bytes = new TextEncoder().encode(f.texto); // JSON en claro de antes de la contraseña
      else throw new ErrorGH(0, `${ruta} no es un archivo cifrado.`, 'web');
      try { return await escribir('web', ruta, JSON.stringify(await Cifra.cifrar(k, bytes)) + '\n', f.sha, msg); } catch (e) { if (!choque(e) || intento) throw e; }
    }
  }
  /* Un cambio de contraseña empieza guardando la clave nueva en este navegador: si la página se cierra a medias, se puede terminar. */
  async function planCifrarPublicado() { if (!CL.cj || !CL.clave) throw sinClave(); return planRecifrar({ json: CL.cj, clave: CL.clave }); }
  async function empezarCambio(nueva) { CL.pendiente = nueva; await Cifra.guardarPendiente(nueva); }

  /* ---------- datos/<id>/envios.json: K_env de los envíos de los jugadores ---------- */
  const rutaEnvios = (id) => { exigirId(id); return `datos/${id}/${ENVIOS_NOMBRE}`; };
  const aB64url = (u) => aBase64Bytes(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const enviosDañado = (ruta, por) => new ErrorGH(0, `El archivo ${ruta} está dañado (${por}). No lo toco: si lo cambiara, se perderían los envíos de los jugadores. Avisa a quien mantiene la web.`, 'web');
  /* ¿Existe y vale? true si sí, false si no existe; si existe y no vale (sin cifrar, otro JSON, otra forma), lanza sin tocar nada. Si no se puede abrir con la contraseña de este navegador, lanza el aviso de siempre. */
  async function enviosValidos(ruta) {
    const f = await leerArchivo('web', ruta);
    if (!f) return false;
    if (!Cifra.esSobreTexto(f.texto)) throw enviosDañado(ruta, 'no está cifrado');
    let j;
    try { j = JSON.parse(new TextDecoder().decode(await abrirSobre(JSON.parse(f.texto), ruta))); } catch (e) { if (e instanceof ErrorGH) throw e; throw enviosDañado(ruta, 'no es un JSON'); }
    if (!j || typeof j !== 'object' || Array.isArray(j) || j.version !== 1 || typeof j.k_env !== 'string' || !K_ENV.test(j.k_env)) throw enviosDañado(ruta, 'no tiene la forma esperada');
    return true;
  }
  /* Deja listo el K_env de un campeonato y dice cómo: { estado: 'existente' | 'creado' | 'adoptado' }. Sin carreras: lee; si existe y vale, lo usa; si existe y está dañado, para; si no existe, lo crea con 32 bytes
     al azar y lo escribe SIN sha (GitHub contesta 422 si ya existía, y entonces no se pisa nada). Ante ese choque adopta el del otro y lo relee para comprobar que vale. Nunca usa poner ni ponerTal (buscan el sha y sobrescribirían). */
  async function abrirEnvios(id) {
    if (CL.pendiente) throw new ErrorGH(0, 'Termina antes el cambio de contraseña (paso 2) y vuelve a abrir los envíos.', 'web');   // con un cambio a medias, envios.json se cifraría con una clave que ya no vale
    const ruta = rutaEnvios(id);
    if (await enviosValidos(ruta)) return { estado: 'existente' };
    const k = new Uint8Array(32);
    raiz.crypto.getRandomValues(k);
    const cifrado = await cifrarPara('web', ruta, JSON.stringify({ version: 1, k_env: aB64url(k) }));
    k.fill(0);
    try { await escribir('web', ruta, cifrado, undefined, `Abrir los envíos de ${id}`); return { estado: 'creado' }; } catch (e) { if (!choque(e)) throw e; }
    if (!(await enviosValidos(ruta))) throw new ErrorGH(0, 'Alguien ha cambiado envios.json a la vez y ahora no lo encuentro. Vuelve a intentarlo.', 'web');
    return { estado: 'adoptado' };
  }

  /* ---------- una publicación, un commit ---------- */
  /* GitHub Pages admite pocas publicaciones por hora: en vez de un commit por archivo, los pasos de la web se juntan en uno (API de Git: árbol, commit y mover main sin forzar).
     Mientras se juntan (`lote`), leer lee la web en el commit de partida y escribir y borrar solo apuntan. Lo que va a los repositorios privados se escribe al momento, en su sitio.
     Si main se mueve, se recalcula sobre lo nuevo; si GitHub rechaza esta forma (una regla de main, permisos), se publica como siempre, archivo a archivo. */
  let lote = null;      // { cabeza, cambios: Map(ruta → texto, o null si se borra) }
  let permiso = null;   // lo único que gitPermitido deja enviar: { cabeza, base (su árbol), arbol (el creado), commit (el creado) }
  let enCabeza = null;  // { cabeza, rutas }: los archivos de la main de partida (un commit no cambia)
  async function archivosDeLaCabeza(cabeza) {
    if (!enCabeza || enCabeza.cabeza !== cabeza) {
      permiso = { cabeza };
      const t = await git(`/git/trees/${cabeza}?recursive=1`, 'GET');   // GitHub admite el commit en lugar de su árbol
      if (!t || t.truncated || !Array.isArray(t.tree)) throw new ErrorGH(0, 'GitHub no ha dado la lista completa de archivos.', 'web');
      enCabeza = { cabeza, rutas: new Set(t.tree.map((x) => x.path)) };
    }
    return enCabeza.rutas;
  }
  // Mientras se juntan los cambios, un 404 no basta para dar un archivo por inexistente: se escribiría encima un índice o unas personas vacíos.
  async function confirmarQueNoEsta(cabeza, ruta) {
    let esta = true;
    try { const rutas = await archivosDeLaCabeza(cabeza); esta = rutas.has(ruta) || [...rutas].some((r) => r.startsWith(ruta + '/')); } catch (e) { if (e.estado === 401) throw e; }   // `ruta` puede ser una carpeta
    if (esta) throw Object.assign(new ErrorGH(0, `No he podido leer ${ruta} de la web. No publico nada: pulsa «Reintentar» dentro de un momento.`, 'web'), { sinSaber: true });
  }
  const claves = (o) => (o && typeof o === 'object' ? Object.keys(o).sort().join() : '');
  const autorDeSiempre = (a) => claves(a) === 'email,name' && a.name === AUTOR.name && a.email === AUTOR.email;
  function entradaPermitida(e) {
    if (!e || e.mode !== '100644' || e.type !== 'blob' || typeof e.path !== 'string' || !RUTA_OK.test(e.path)) return false;
    if (claves(e) === 'mode,path,sha,type') return e.sha === null && !EXTRA.test(e.path.replace(/^datos\//, '')) && e.path !== PERSONAS;   // borrar: como borrar()
    if (claves(e) !== 'content,mode,path,type' || typeof e.content !== 'string') return false;
    try { exigirCifrado('web', e.path, e.content); return true; } catch (x) { return false; }
  }
  function gitPermitido(metodo, sufijo, cuerpo, permiso) {
    if (metodo === 'GET') return cuerpo === undefined && (sufijo === '/git/ref/heads/main' || (!!permiso && (sufijo === '/git/commits/' + permiso.cabeza || sufijo === `/git/trees/${permiso.cabeza}?recursive=1`)));
    let c; try { c = JSON.parse(cuerpo); } catch (e) { return false; }
    if (!permiso) return false;
    if (metodo === 'POST' && sufijo === '/git/trees') return claves(c) === 'base_tree,tree' && !!permiso.base && c.base_tree === permiso.base && Array.isArray(c.tree) && c.tree.length > 0 && c.tree.every(entradaPermitida);   // sin base_tree el commit borraría el resto de la web
    if (metodo === 'POST' && sufijo === '/git/commits') return claves(c) === 'author,committer,message,parents,tree' && typeof c.message === 'string' && !!permiso.arbol && c.tree === permiso.arbol
      && Array.isArray(c.parents) && c.parents.length === 1 && c.parents[0] === permiso.cabeza && autorDeSiempre(c.author) && autorDeSiempre(c.committer);
    return metodo === 'PATCH' && sufijo === '/git/refs/heads/main' && claves(c) === 'force,sha' && c.force === false && !!permiso.commit && c.sha === permiso.commit;
  }
  const git = (sufijo, method, cuerpo) => llamar('web', sufijo, { git: GIT, method, ...(cuerpo ? { body: JSON.stringify(cuerpo), headers: { 'Content-Type': 'application/json' } } : {}) });
  const shaDe = (x) => { if (!x || !SHA.test(x.sha || '')) throw new ErrorGH(0, 'GitHub no ha contestado lo que esperaba. Prueba otra vez.', 'web'); return x.sha; };
  const leerCabeza = async () => { const r = await git('/git/ref/heads/main', 'GET'); return shaDe(r && r.object); };
  async function crearCommit(cabeza, cambios, mensaje) {
    permiso = { cabeza };
    const c = await git('/git/commits/' + cabeza, 'GET');
    permiso.base = shaDe(c && c.tree);
    const tree = [...cambios].map(([path, texto]) => ({ path, mode: '100644', type: 'blob', ...(texto === null ? { sha: null } : { content: texto }) }));
    permiso.arbol = shaDe(await git('/git/trees', 'POST', { base_tree: permiso.base, tree }));
    permiso.commit = shaDe(await git('/git/commits', 'POST', { message: mensaje, tree: permiso.arbol, parents: [cabeza], author: AUTOR, committer: AUTOR }));
    return permiso.commit;
  }
  const moverMain = (sha) => git('/git/refs/heads/main', 'PATCH', { sha, force: false });
  // Lo que no cambia no se sube: repetir una publicación que ya entró no hace un segundo commit. Los sobres se comparan descifrados (cada cifrado es distinto).
  async function sinLoQueYaEsta(cabeza, cambios) {
    for (const [ruta, texto] of [...cambios]) {
      lote = { cabeza, cambios: new Map() };
      let antes;
      try { antes = await leerArchivo('web', ruta); } finally { lote = null; }
      if (texto === null ? !antes : antes && (texto === antes.texto || (Cifra.esSobreTexto(antes.texto) && (await textoDe('web', ruta, antes.texto)).texto === (await textoDe('web', ruta, texto)).texto))) cambios.delete(ruta);
    }
    return cambios;
  }
  // Ejecuta los pasos apuntando lo de la web. Los privados («privado: true») se hacen una sola vez, aunque haya que recalcular.
  async function juntar(cabeza, subpasos, hechos) {
    if (lote) throw new ErrorGH(0, 'Hay otra publicación en marcha. Espera a que termine.', 'web');
    const cambios = new Map();
    try {
      for (const p of subpasos) {
        if (p.privado && hechos.has(p)) continue;
        lote = { cabeza, cambios };
        await p.fn();
        if (p.privado) hechos.add(p);
      }
    } catch (e) { e.dePaso = true; throw e; } finally { lote = null; }
    return sinLoQueYaEsta(cabeza, cambios);
  }
  const rechazo = (e) => [403, 404, 409, 422].includes(e.estado);
  // → null si ha entrado todo en un commit (o no había nada que subir); 'archivo a archivo' si GitHub rechaza esta forma.
  async function enUnCommit(subpasos, mensaje, hechos) {
    enCabeza = null;
    for (let movidas = 0, cortes = 0; ;) {
      let cabeza = null, nuevo = null;
      try {
        cabeza = await leerCabeza();
        const cambios = await juntar(cabeza, subpasos, hechos);
        if (cambios.size) { nuevo = await crearCommit(cabeza, cambios, mensaje); await moverMain(nuevo); }
        return null;
      } catch (e) {
        if (e.sinSaber) { if (++cortes > 2) throw e; await espera(400 * cortes); continue; }   // no se sabe si un archivo está: se vuelve a leer, sin publicar nada
        if (e.dePaso || e.estado === 401) throw e;
        // No se decide por el número del error (una regla de main puede contestar 409 o 422, como un choque): se mira dónde ha quedado main.
        let ahora = null;
        if (cabeza) try { ahora = await leerCabeza(); } catch (x) { throw e; }
        if (nuevo && ahora === nuevo) return null;                                  // entró: solo se perdió la respuesta
        if (ahora !== cabeza) { if (++movidas > 3) throw new ErrorGH(0, 'Se está publicando a la vez desde otro sitio. Espera un momento y pulsa «Reintentar».', 'web'); }
        else if (rechazo(e)) return 'archivo a archivo';
        else if (++cortes > 2) throw e;                                             // corte de red o error de GitHub
        else await espera(400 * cortes);
      } finally { permiso = null; }
    }
  }
  /* Junta varios pasos en uno que ejecutar entiende: todo lo de la web en un commit o, si GitHub no deja, paso a paso como siempre. */
  function unCommit(subpasos, mensaje) {
    const fn = async (anotar) => {
      const hechos = new Set(), dichos = new Set();
      const decir = (p) => { if (!dichos.has(p)) { dichos.add(p); anotar(p.txt); } };
      let aparte = false;
      try {
        aparte = (await enUnCommit(subpasos, mensaje, hechos)) !== null;
        if (!aparte) { subpasos.forEach(decir); return; }
        for (const p of subpasos) { if (!hechos.has(p)) { await p.fn(); hechos.add(p); } decir(p); }   // empieza de cero: nada de lo apuntado se ha subido
      } catch (e) {
        subpasos.filter((p) => hechos.has(p)).forEach(decir);
        const quedan = subpasos.filter((p) => !hechos.has(p));
        e.pendientes = aparte ? quedan : [unCommit(quedan, mensaje)];
        throw e;
      }
    };
    return { txt: subpasos.map((p) => p.txt).join('; '), subpasos, fn };
  }

  /* Ejecuta los pasos en orden. Si uno falla, devuelve lo hecho y lo que queda para poder repetirlo. */
  let ejecutando = false;
  async function ejecutar(pasos, alAnotar) {
    // Las escrituras de la web se juntan en una variable común (`lote`): dos publicaciones a la vez se mezclarían
    if (ejecutando) return { hechos: [], pendientes: pasos, error: new ErrorGH(0, 'Hay otra publicación en marcha. Espera a que termine y vuelve a intentarlo.', 'web') };
    ejecutando = true;
    try { return await enOrden(pasos, alAnotar); } finally { ejecutando = false; }
  }
  async function enOrden(pasos, alAnotar) {
    const hechos = [];
    const anotar = (t) => { hechos.push(t); if (alAnotar) alAnotar(t); };
    for (let i = 0; i < pasos.length; i++) {
      try { await pasos[i].fn(anotar); } catch (error) { return { hechos, pendientes: [...(error.pendientes || [pasos[i]]), ...pasos.slice(i + 1)], error }; }
      if (!pasos[i].subpasos) anotar(pasos[i].txt);
    }
    return { hechos, pendientes: [], error: null };
  }

  /* Carpetas de datos/ de la web (o de borradores) que no salen en su índice: restos de un ocultar, un eliminar o un publicar a medias. */
  async function restos(clave, indice) {
    const dirs = await listar(clave, 'datos');
    const sueltas = (dirs || []).filter((x) => x.type === 'dir' && ID_OK.test(x.name) && !entradaDe(indice, x.name)).map((x) => x.name);
    if (clave !== 'web') return sueltas;
    const ids = [];
    for (const id of sueltas) {   // un campeonato oculto deja ahí su envios.json (a propósito): una carpeta con solo eso no es un resto
      const l = await listar('web', `datos/${id}`);
      if (!(l && l.length && l.every((x) => x.type === 'file' && x.name === ENVIOS_NOMBRE))) ids.push(id);
    }
    return ids;
  }
  const restosWeb = (indice) => restos('web', indice);

  const Mesa = { REPOS, AUTOR, ID_OK, RUTA_OK, MAX_PDF, token, tokenEnv, abrirEnvios, ErrorGH, llamar, graphqlPermitido, fechasEntregables, acceso, leer, listar, escribir, borrar, poner, quitar, archivosDe, leerTorneo, entradaDe,
    rutaCopia, shaEntregable, planCopia, rankingExcel, rankingDeEntregables, rankingDelArbitro, RUTA_NOMBRES: NOMBRES_RUTA, leerNombres, guardarNombres, anotarNombresEnDescargas, rutaDatosRanking, temporadasRanking, leerDatosRanking, guardarDatosRanking, publicarRankingDeDatos, bloqueosDelRanking, anotarDatosRankingEnDescargas, crearDatosRanking, motivoNoEliminar, eliminarSubido, quitarDeDescargas, versionesRanking, leerVersionRanking, estadoExcelRanking, guardarExcelRanking, anotarExcelRankingEnDescargas, actualizarPersonas, pasoPersonas, pasoPersonasLote, reescribir, planCambiarNombres, calcularPersonas, participantesDe, RUTA_PERSONAS: PERSONAS, planPublicarBorrador, planOcultar, planEliminar, planEditar, validarEdicion, ejecutar, unCommit, gitPermitido, restos, restosWeb, ahora,
    estadoClave, abrirClave, olvidarClave, planRecifrar, planCifrarPublicado, empezarCambio, planNormativa, planQuitarNormativa, planExtra, get pendiente() { return CL.pendiente; }, get claveAbierta() { return !!CL.clave; }, get claveJson() { return CL.cj; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = Mesa; else raiz.Mesa = Mesa;
})(typeof window !== 'undefined' ? window : globalThis);
