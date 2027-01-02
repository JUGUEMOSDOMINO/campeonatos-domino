/* publicar.html · mesa de control: contraseña de la web, lista de campeonatos (web y borradores), «Subir archivo» (reconoce el archivo por lo que lleva dentro,
   dice qué va a hacer y espera confirmación), publicar, ocultar, editar, eliminar y la normativa en PDF. Todo lo que toca GitHub pasa por assets/mesa.js, que cifra
   lo que va a la web. El original que sube el árbitro nunca va a la web: su copia va a programas-domino (privado). Los textos que vienen de un JSON se pintan siempre como texto. */
(function () {
  'use strict';
  const { el, poner, instante, TIPOS, ESTADOS, conJugadores } = window.TuMesa;
  const C = window.Contrato;
  const P = window.Partidas;
  const M = window.Mesa;
  const RK = window.Ranking;
  const RS = window.Resumen, CP = window.ClasifPdf, CA = window.ClasifAccess, DA = window.DetalleAccess, CC = window.Columnas, LP = window.LeerPdf, AR = window.Archivos, FM = window.Formato, MO = window.Modelo, DT = window.Detector, LB = window.Libro, NM = window.Nombres, RP = window.RankingPanel;
  // Límites al leer el Excel (el real pesa unos 7 MB; la hoja WEB cabe en 210 filas y 53 columnas).
  const MAX_BYTES_PDF = 10 * 1024 * 1024, MAX_BYTES = 25 * 1024 * 1024, MAX_FILAS = 300, MAX_COLUMNAS = 80;
  const $ = (s) => document.querySelector(s);
  const NOMBRE_REPO = { web: 'la web', borr: 'borradores' };
  const E = { modo: null, rk: null, rs: null, json: null, raw: null, partidas: [], sel: new Set(), aviso: null, omitidas: [], pub: null, vals: [], confirmadas: new Set(), dest: null, indices: { web: null, borr: null }, acceso: { web: null, borr: null }, archivo: '',
  orig: null, tipo: null, prog: null, copia: null, ix: null, ixNombre: '', ixDe: '', ixIntentado: false, dec: {}, titulo: '', cols: null, fmt: null, nom: null,
  items: null, lote: null, pubRs: null, destListo: null, finalLote: null };
  const tp = (t) => TIPOS[t] || TIPOS.parejas;

  /* ---------- paso 1: token ---------- */
  // El recuadro de un apartado plegado y, si hay que actuar, abrirlo (assets/plegables.js).
  const apartado = (id, texto, abrir) => window.Plegables.apartado(id, texto, abrir);
  function pintarToken(msg, malo) {
    const t = M.token.obtener();
    apartado('plegar-token', t ? 'conectado' : 'falta el token', !t || !!malo);
    if (t) {
      poner($('#token-estado'),
        el('p', null, 'Hay un token guardado en este navegador.'),
        msg ? el('p', { class: 'nota' + (malo ? ' caja' : '') }, msg) : null,
        el('div', { class: 'acciones' },
          el('button', { type: 'button', id: 'token-quitar', class: 'boton sec', onclick: () => { M.token.borrar(); pintarToken(); cargarTorneos(); if (AR && AR.cargar) AR.cargar(); } }, 'Quitar el token de GitHub')));
      return;
    }
    const campo = el('input', { type: 'password', id: 'token', autocomplete: 'off', 'aria-label': 'Token de GitHub', placeholder: 'Pega aquí el token de GitHub' });
    const nota = el('p', { class: 'nota' + (malo ? ' caja' : ''), 'aria-live': 'polite' }, msg || '');
    const boton = el('button', { type: 'button', class: 'boton' }, 'Guardar y comprobar');
    boton.addEventListener('click', () => Espera.tarea('token', 'Comprobando el token…', async () => {
      const v = campo.value.trim();
      if (!v) { nota.textContent = 'Pega primero el token.'; return; }
      boton.disabled = true; nota.textContent = 'Comprobando…';
      M.token.usar(v);
      try {
        const web = await M.acceso('web');
        if (!web.ok) { M.token.borrar(); boton.disabled = false; nota.textContent = web.msg; nota.className = 'nota caja'; return; }
        const borr = await M.acceso('borr'), prog = await M.acceso('prog');
        const guardado = M.token.guardar(v);
        const faltan = [borr.ok ? null : 'campeonatos-borradores', prog.ok ? null : 'programas-domino'].filter(Boolean);
        pintarToken((guardado ? 'Token comprobado y guardado.' : 'El navegador no deja guardar el token (¿ventana privada?). Se usará solo hasta que cierres esta pestaña.') + (faltan.length ? ` Ojo: este token no tiene acceso a ${faltan.join(' ni a ')}. En GitHub, edítalo y añádelo en «Repository access»; mientras tanto, la parte de la página que lo usa no funcionará.` : ''), !guardado || faltan.length > 0);
        cargarTorneos(); if (AR && AR.cargar) AR.cargar();
      } catch (e) { M.token.borrar(); boton.disabled = false; nota.textContent = e.message; nota.className = 'nota caja'; }
    }));
    poner($('#token-estado'),
      el('p', null, 'La primera vez hace falta un token de GitHub con acceso a tres repositorios: campeonatos-domino, campeonatos-borradores y programas-domino (las copias privadas y la sección «Archivos»). En los tres, el permiso «Contents: Read and write», y a nada más. Pégalo aquí. No lo escribas en ningún chat ni correo.'),
      campo, el('div', { class: 'acciones' }, boton), nota);
  }

  /* El token del intermediario de resultados, en el mismo paso 1. Aquí solo se guarda y se quita: esta página no habla con el Worker (su CSP no lo deja); se comprueba en envios.html. */
  function pintarTokenEnv(msg, malo) {
    const caja = $('#token-env-estado');
    if (M.tokenEnv.obtener()) {
      poner(caja,
        el('p', null, 'Hay un token del intermediario guardado en este navegador. Se comprueba en «Envíos de los jugadores» (paso 7).'),
        msg ? el('p', { class: 'nota' + (malo ? ' caja' : '') }, msg) : null,
        el('div', { class: 'acciones' }, el('button', { type: 'button', id: 'token-env-quitar', class: 'boton sec', onclick: () => { M.tokenEnv.borrar(); pintarTokenEnv(); } }, 'Quitar el token del intermediario')));
      return;
    }
    const campo = el('input', { type: 'password', id: 'token-env', autocomplete: 'off', 'aria-label': 'Token del intermediario', placeholder: 'Pega aquí el token del intermediario' });
    const nota = el('p', { class: 'nota' + (malo ? ' caja' : ''), 'aria-live': 'polite' }, msg || '');
    const boton = el('button', { type: 'button', id: 'token-env-guardar', class: 'boton' }, 'Guardar el token del intermediario');
    boton.addEventListener('click', () => {
      const v = campo.value.trim();
      if (!M.tokenEnv.valido(v)) { nota.textContent = v ? 'Eso no tiene la forma de un token del intermediario (entre 16 y 200 letras, cifras y signos, sin espacios). Cópialo otra vez entero.' : 'Pega primero el token.'; nota.className = 'nota caja'; return; }
      const guardado = M.tokenEnv.guardar(v);
      pintarTokenEnv(guardado ? 'Token guardado en este navegador.' : 'El navegador no deja guardar el token (¿ventana privada?). Se usará solo hasta que cierres esta pestaña.', !guardado);
    });
    poner(caja,
      el('p', null, 'Para recibir los resultados de los jugadores del Súper Prestigio hace falta, además, el token del intermediario (el servicio de resultados). Aquí solo se guarda: se comprueba en la página «Envíos de los jugadores» (paso 7, envios.html). No lo escribas en ningún chat ni correo.'),
      campo, el('div', { class: 'acciones' }, boton), nota);
  }

  /* Un fallo 401 ya ha borrado el token: se vuelve al paso 1. Devuelve true si era un 401. */
  function siCaduco(e) {
    if (e && e.estado === 401) { pintarToken(e.message, true); limpiarListas(); return true; }
    return false;
  }

  /* ---------- paso 2: contraseña de la web ---------- */
  const th = (t) => el('th', { scope: 'col' }, t);
  const btn = (txt, fn, principal) => el('button', { type: 'button', class: principal ? 'boton' : 'boton sec', onclick: fn }, txt);
  const salidaClave = () => ({ pre: $('#registro-clave'), acc: $('#reintento-clave') });
  async function pintarClave() {
    const caja = $('#clave-estado'), situacion = (texto, abrir) => apartado('plegar-clave', texto, abrir);
    if (!M.token.obtener()) { situacion('falta el token'); poner(caja, el('p', { class: 'nota' }, 'Pega primero el token en el paso 1.')); return; }
    let st;
    try { st = await M.estadoClave(); } catch (e) { situacion('no se pudo comprobar', true); if (!siCaduco(e)) poner(caja, el('p', { class: 'nota caja' }, e.message)); return; }
    situacion(st.pendiente ? 'cambio a medias' : !st.hay ? 'sin contraseña' : !st.abierta ? 'falta escribirla' : 'guardada', !!(st.pendiente || !st.hay || !st.abierta));
    if (st.pendiente) {
      poner(caja, el('p', { class: 'nota caja' }, 'Hay un cambio de contraseña a medias: parte de la web ya está cifrada con la contraseña nueva y parte con la de antes. Termínalo antes de hacer nada más.'),
        el('div', { class: 'acciones' }, btn('Terminar el cambio', terminarCambio, true)));
    } else if (!st.hay) {
      poner(caja, el('p', null, 'La web todavía no tiene contraseña. Mientras no la tenga, lo publicado va sin cifrar y cualquiera puede leerlo.'),
        el('div', { class: 'acciones' }, btn('Establecer la contraseña', () => panelContrasena(false), true)));
    } else if (!st.abierta) {
      const campo = el('input', { type: 'password', id: 'clave-web', autocomplete: 'current-password', autocapitalize: 'none', spellcheck: 'false', 'aria-label': 'Contraseña de la web' });
      const recordar = el('input', { type: 'checkbox', id: 'recordar-web', checked: true });
      const msg = el('p', { id: 'clave-web-msg', class: 'nota', 'aria-live': 'polite' });
      const abrir = btn('Abrir', async () => {
        abrir.disabled = true; msg.className = 'nota'; msg.textContent = 'Comprobando…';
        const abierta = await Espera.tarea('abrir-clave', 'Comprobando la contraseña…', () => M.abrirClave(campo.value.trim(), recordar.checked));
        if (abierta === undefined) return;
        if (abierta) { await cargarTorneos(); if (esEquipos() && E.json) actualizarBoton(); return; }
        abrir.disabled = false; msg.className = 'nota caja'; msg.textContent = 'Esa contraseña no es la correcta. Revísala y vuelve a probar.';
      }, true);
      campo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') abrir.click(); });
      poner(caja, el('p', null, st.cambio ? 'La contraseña de la web ha cambiado desde otro sitio. Escribe la nueva.' : 'Escribe la contraseña de la web. Sin ella, esta página no puede leer ni publicar nada en la web.'),
        campo, el('label', { class: 'opcion' }, recordar, el('span', null, 'Recordar en este dispositivo')), el('div', { class: 'acciones' }, abrir), msg);
    } else {
      poner(caja, el('p', null, 'La contraseña de la web está guardada en este navegador.'),
        el('div', { class: 'acciones' },
          btn('Cambiar la contraseña', () => panelContrasena(true)),
          btn('Cifrar lo publicado', cifrarPublicado),
          btn('Olvidar contraseña en este dispositivo', () => { M.olvidarClave(); poner($('#panel-clave')); cargarTorneos(); })));
    }
  }
  // Establecer (primera vez) o cambiar: propone una frase de 5 palabras; vale otra de 14 caracteres o más.
  function panelContrasena(cambio) {
    const panel = $('#panel-clave');
    const campo = el('textarea', { id: 'nueva-clave', class: 'frase', rows: 2, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }, Cifra.frase()); // textarea: la frase se lee entera en cualquier pantalla
    const apuntada = el('input', { type: 'checkbox', id: 'apuntada' });
    const nota = el('p', { class: 'nota', 'aria-live': 'polite' });
    const si = el('button', { type: 'button', class: 'boton', disabled: true }, 'Cifrar con esta contraseña');
    const revisar = () => {
      if (/\n/.test(campo.value)) campo.value = campo.value.replace(/\s*\n\s*/g, ' '); // una contraseña no lleva saltos de línea
      const valida = Cifra.contrasenaValida(campo.value);
      si.disabled = !valida || !apuntada.checked;
      nota.className = valida ? 'nota' : 'nota caja';
      nota.textContent = valida ? '' : 'Tiene que tener 14 caracteres o más, sin espacios al principio ni al final.';
    };
    campo.addEventListener('input', revisar); apuntada.addEventListener('change', revisar);
    si.addEventListener('click', async () => {
      si.disabled = true; nota.className = 'nota'; nota.textContent = 'Preparando la clave…';
      try {
        const plan = await Espera.tarea('clave-nueva', 'Preparando la contraseña…', async () => { const nueva = await Cifra.crearClaveJson(campo.value); await M.empezarCambio(nueva); return M.planRecifrar(nueva); });
        if (!plan) return;
        poner(panel);
        await correr(plan.pasos, salidaClave(), cambio ? 'Contraseña cambiada. Quien tenga guardada la de antes tendrá que escribir la nueva.' : 'Contraseña puesta. Todo lo publicado va cifrado: ya puedes dársela a los jugadores.', cargarTorneos);
      } catch (e) { if (!siCaduco(e)) { nota.className = 'nota caja'; nota.textContent = e.message; si.disabled = false; } }
    });
    poner(panel, el('div', { class: 'aviso-accion' },
      el('p', null, el('b', null, cambio ? 'Cambiar la contraseña de la web' : 'Establecer la contraseña de la web')),
      el('p', null, 'Es la contraseña que darás a los jugadores. Te propongo una frase de cinco palabras sacadas al azar, fácil de dictar y muy difícil de adivinar. Si prefieres otra, escríbela: tiene que tener 14 caracteres o más.'),
      cambio ? el('p', null, 'Al cambiarla se vuelve a cifrar todo lo publicado. Quien tenga guardada la de antes tendrá que escribir la nueva.') : el('p', null, 'Se cifra todo lo que hay ahora en la web. Hasta que termine, la web dice a los visitantes que se está preparando.'),
      el('p', null, 'Apúntala en un sitio seguro antes de seguir. La web no la guarda en ninguna parte y no se puede recuperar.')),
    el('div', { class: 'campo' }, el('label', { for: 'nueva-clave' }, 'Contraseña nueva'), campo),
    el('div', { class: 'acciones sin-margen' }, btn('Proponer otra', () => { campo.value = Cifra.frase(); revisar(); })),
    el('label', { class: 'opcion sep-10' }, apuntada, el('span', null, 'La he apuntado en un sitio seguro')),
    nota, el('div', { class: 'acciones' }, si, btn('Cancelar', () => poner(panel))));
  }
  async function terminarCambio() {
    const estreno = !M.claveJson;
    try {
      const plan = await M.planRecifrar(M.pendiente);
      await correr(plan.pasos, salidaClave(), estreno ? 'Contraseña puesta. Todo lo publicado va cifrado.' : 'Contraseña cambiada. Quien tenga guardada la de antes tendrá que escribir la nueva.', cargarTorneos);
    } catch (e) { if (!siCaduco(e)) { const s = salidaClave(); s.pre.hidden = false; s.pre.textContent = '✖ ' + e.message; } }
  }
  async function cifrarPublicado() {
    try { const plan = await M.planCifrarPublicado(); await correr(plan.pasos, salidaClave(), 'Todo lo publicado está cifrado.', cargarTorneos); }
    catch (e) { if (!siCaduco(e)) { const s = salidaClave(); s.pre.hidden = false; s.pre.textContent = '✖ ' + e.message; } }
  }

  /* ---------- paso 3: lista de campeonatos ---------- */
  const marcarListo = (id) => { $(id).dataset.listo = '1'; };
  // El recuadro de la derecha de cada lista plegable lleva el recuento en palabras, también plegada: «6 campeonatos», «1 borrador». n: número, '…' mientras carga, null sin token.
  const PALABRAS = { web: ['campeonato', 'campeonatos'], borr: ['borrador', 'borradores'] };
  const titular = (clave, n, falla) => { $('#recuento-' + clave).textContent = falla ? 'no se pudo cargar' : n == null ? 'sin token' : n === '…' ? '…' : `${n} ${PALABRAS[clave][n === 1 ? 0 : 1]}`; };
  const desplegar = (clave) => { $('#plegable-' + clave).open = true; }; // tras guardar o publicar: la lista se abre y se ve lo nuevo
  function limpiarListas() {
    for (const id of ['#lista-web', '#lista-borr']) { poner($(id), el('p', { class: 'nota' }, 'Pega el token en el paso 1 para ver la lista.')); marcarListo(id); }
    titular('web', null); titular('borr', null);
    $('#restos').hidden = true; pintarEnvios();
  }
  /* Paso 7: abrir los envíos de un campeonato de Super-Prestigio, de parejas o por equipos (crea datos/<id>/envios.json con la K_env, una sola vez: assets/mesa.js, abrirEnvios). */
  const YA_ABIERTOS = 'Los envíos de este campeonato ya están abiertos. No hace falta abrirlos otra vez: la clave no cambia. Para cerrarlos o reabrirlos, usa el apartado 6 del panel de envíos.';
  const ESTADO_ENVIOS = { creado: 'Envíos abiertos. Ya puedes abrir cada jornada o partida en el panel de envíos.', existente: YA_ABIERTOS, adoptado: 'Otra mesa de control los abrió a la vez: uso los suyos. No he cambiado nada.' };
  const SIN_SABER_ENVIOS = 'No sé si los envíos de este campeonato ya están abiertos, así que no dejo abrirlos. Comprueba el token (paso 1) y la conexión, y vuelve a elegir el campeonato.';
  function pintarEnvios() {
    const caja = $('#envios-caja');
    if (!M.token.obtener()) return poner(caja, el('p', { class: 'nota' }, 'Pega el token de GitHub en el paso 1 para abrir los envíos.'));
    const sp = (((E.indices && E.indices.web) || {}).torneos || []).filter((x) => x && x.estado !== 'terminado' && (x.tipo === 'sp' || x.tipo === 'equipos' || (x.tipo === 'parejas' && x.estado === 'en_juego')) && M.ID_OK.test(x.id || ''));
    if (!sp.length) return poner(caja, el('p', { class: 'nota' }, 'En la web no hay ningún campeonato al que abrir los envíos: ni de Super-Prestigio o por equipos sin terminar, ni de parejas en juego.'));
    const sel = el('select', { id: 'envios-campeonato', class: 'campo-panel', 'aria-label': 'Campeonato' }, el('option', { value: '' }, 'Elige un campeonato…'), sp.map((x) => el('option', { value: x.id }, x.nombre || x.id)));
    const estado = el('p', { id: 'envios-estado', role: 'status' }), boton = el('button', { type: 'button', id: 'envios-abrir', class: 'boton', disabled: true }, 'Abrir los envíos de este campeonato');
    // Con envios.json ya creado el botón se apaga: reabrir no cambia nada, y así no se puede confundir con crear otra clave. Solo se mira que el archivo exista (nunca se lee la K_env).
    sel.addEventListener('change', async () => {
      const id = sel.value; boton.disabled = true; estado.textContent = ''; estado.className = '';
      if (!id) return;
      let abiertos;
      try { const l = await M.listar('web', `datos/${id}`); abiertos = !!(l && l.some((f) => f.name === 'envios.json')); }
      catch (e) { if (sel.value !== id || siCaduco(e)) return; estado.className = 'malo'; estado.textContent = SIN_SABER_ENVIOS; return; }
      if (sel.value !== id) return;
      if (abiertos) estado.textContent = YA_ABIERTOS; else boton.disabled = false;
    });
    boton.addEventListener('click', () => Espera.tarea('abrir-envios', 'Abriendo los envíos…', async () => {
      const id = sel.value; if (!id) return;
      try { const r = await M.abrirEnvios(id); estado.className = ''; estado.textContent = ESTADO_ENVIOS[r.estado] || ESTADO_ENVIOS.creado; boton.disabled = true; }
      catch (e) { if (!siCaduco(e)) { estado.className = 'malo'; estado.textContent = e.message; } }
    }));
    poner(caja, el('label', { for: 'envios-campeonato' }, 'Campeonato (Super-Prestigio, parejas en juego o equipos)'), sel, el('div', { class: 'acciones' }, boton), estado);
  }
  async function cargarRepo(clave) {
    const ac = await M.acceso(clave);
    E.acceso[clave] = ac;
    if (!ac.ok) return { estado: 'sinAcceso', msg: ac.msg };
    let ind;
    try { ind = await M.leer(clave, 'datos/indice.json'); } catch (e) { if (e.estado === 401) throw e; return { estado: 'error', msg: e.message }; }
    E.indices[clave] = ind ? ind.json : null;
    let enClaro = !!(ind && ind.enClaro);
    const torneos = await Promise.all(((ind && ind.json.torneos) || []).map(async (entrada) => {
      let publicado = null, normativa = false;
      if (M.ID_OK.test(entrada.id || '')) {
        try { const a = await M.leer(clave, `datos/${entrada.id}/actual.json`); publicado = a && a.json.publicado; enClaro = enClaro || !!(a && a.enClaro); } catch (e) { if (e.estado === 401) throw e; }
        if (clave === 'web') { try { const d = await M.archivosDe('web', entrada.id); normativa = !!(d && d.normativa); } catch (e) { if (e.estado === 401) throw e; } }
      }
      return { entrada, publicado, normativa };
    }));
    return { estado: 'ok', torneos, soloLectura: !ac.push, enClaro };
  }
  const leerTorneos = async () => { await pintarClave(); await cargarListas(); await cargarFederacion(); };
  const cargarTorneos = () => Espera.tarea('lista', 'Cargando los campeonatos…', leerTorneos);
  const recargarTorneos = () => Espera.tarea('lista-otra-vez', 'Cargando los campeonatos…', leerTorneos); // desde dentro de una carga (cifrar lo que estaba en claro): otra clave, para que el cerrojo no la ignore
  async function cargarListas() {
    if (!M.token.obtener()) { limpiarListas(); return; }
    for (const id of ['#lista-web', '#lista-borr']) { delete $(id).dataset.listo; poner($(id), el('p', { class: 'nota' }, 'Cargando…')); }
    titular('web', '…'); titular('borr', '…');
    E.indices = { web: null, borr: null };
    let res;
    try { res = { web: await cargarRepo('web'), borr: await cargarRepo('borr') }; } catch (e) { if (!siCaduco(e)) { poner($('#estado-mesa'), e.message); } return; }
    if (res.web.estado !== 'ok') apartado('plegar-token', res.web.estado === 'sinAcceso' ? 'sin acceso' : 'no se pudo cargar', true);
    pintarLista('web', res.web); pintarLista('borr', res.borr);
    pintarRestos(res); pintarEnvios(); botonesRanking();
    if (res.web.estado === 'ok' && res.web.enClaro && !res.web.soloLectura && M.claveJson && M.claveAbierta && !M.pendiente && !E.cifradoSolo) await cifrarSolo();
  }
  /* Lo publicado que quedó sin cifrar (de antes de la contraseña, o subido por otro camino) se cifra solo en cuanto la mesa tiene la contraseña abierta.
     Un único intento por fallo: si falla, el registro dice qué falta y «Reintentar» lo termina (no se vuelve a probar en bucle). */
  async function cifrarSolo() {
    E.cifradoSolo = true;
    try {
      const plan = await M.planCifrarPublicado();
      if (await correr(plan.pasos, salidaClave(), 'Lo que estaba sin cifrar ya está cifrado.', recargarTorneos)) E.cifradoSolo = false;
    } catch (e) { if (!siCaduco(e)) { const s = salidaClave(); s.pre.hidden = false; s.pre.textContent = '✖ ' + e.message; } }
  }
  /* Con archivo de datos del ranking, cada campeonato terminado de la web se puede pasar al ranking desde su tarjeta. Si lo hay se sabe por la lista de archivos
     (assets/archivos.js), que ya se ha leído: sin él no se pide nada más. */
  async function botonesRanking() {
    const hay = AR && AR.rutas && AR.rutas().some((r) => /^del_arbitro\/ranking-fvd\/datos_ranking_\d{4}-\d{2}\.json$/.test(r));
    if (!hay || !E.indices || !E.indices.web || !E.acceso.web || !E.acceso.web.push) return;
    let sumados = null;
    try {
      for (const temporada of await M.temporadasRanking()) {
        const x = await M.leerDatosRanking(temporada);
        if (x && !x.datos.cerrada) { sumados = new Set(x.datos.torneos.map((t) => t.web_id)); break; }
      }
    } catch (e) { siCaduco(e); return; }
    if (!sumados) return;
    for (const e of E.indices.web.torneos) {
      if (e.estado !== 'terminado' || !['parejas', 'sp'].includes(e.tipo)) continue;
      const li = [...$('#lista-web').querySelectorAll('li.torneo')].find((x) => x.dataset.id === e.id);
      if (!li || li.querySelector('.al-ranking')) continue;
      li.querySelector('.acciones').append(el('button', { type: 'button', class: 'boton sec al-ranking', onclick: () => panelRanking(e, li.querySelector('.panel')) }, sumados.has(e.id) ? 'Volver a pasar al ranking' : 'Añadir al ranking'));
    }
  }
  function pintarLista(clave, r) {
    const caja = $(clave === 'web' ? '#lista-web' : '#lista-borr');
    titular(clave, r.estado === 'ok' ? r.torneos.length : null, r.estado !== 'ok');
    if (r.estado === 'sinAcceso') poner(caja, el('p', { class: 'nota caja' }, r.msg));
    else if (r.estado === 'error') poner(caja, el('p', { class: 'nota caja' }, r.msg));
    else {
      poner(caja,
        r.soloLectura ? el('p', { class: 'nota caja' }, 'Este token solo puede leer ' + M.REPOS[clave] + '. Para escribir hace falta el permiso «Contents: Read and write».') : null,
        r.enClaro ? el('p', { class: 'nota caja' }, M.claveJson ? (M.claveAbierta ? 'Hay archivos de la web sin cifrar. La mesa los cifra sola; si no lo consigue, pulsa «Cifrar lo publicado» en el paso 2.' : 'Hay archivos de la web sin cifrar. Escribe la contraseña en el paso 2 y se cifran solos.') : 'La web todavía no tiene contraseña y lo publicado está sin cifrar: cualquiera puede leerlo. Establece la contraseña en el paso 2.') : null,
        r.torneos.length ? el('ul', { class: 'torneos' }, r.torneos.map((t) => tarjeta(clave, t))) : el('p', { class: 'vacio' }, clave === 'web' ? 'Todavía no hay campeonatos en la web.' : 'No hay borradores.'));
    }
    marcarListo(clave === 'web' ? '#lista-web' : '#lista-borr');
  }
  async function pintarRestos(res) {
    const caja = $('#restos');
    caja.hidden = true;
    const grupos = [];
    for (const clave of ['web', 'borr']) {
      if (!res[clave] || res[clave].estado !== 'ok') continue;
      let ids = [];
      try { ids = await M.restos(clave, E.indices[clave]); } catch (e) { continue; }
      if (ids.length) grupos.push([clave, ids]);
    }
    if (!grupos.length) return;
    poner(caja, grupos.map(([clave, ids]) => [
      el('p', { class: 'nota caja' }, clave === 'web' ? 'Estas carpetas están en la web pero no salen en la portada. Suele pasar si un ocultar o un eliminar se cortó a medias. Elimínalas para terminar.'
        : 'Estas carpetas están en borradores pero no salen en la lista de borradores. Suele pasar si un publicar se cortó a medias: si el campeonato ya está en la web, no pierdes nada. Elimínalas para terminar.'),
      el('ul', { class: 'torneos' }, ids.map((id) => tarjetaResto(clave, id)))]));
    caja.hidden = false;
  }

  function tarjetaResto(clave, id) {
    const panel = el('div', { class: 'panel' });
    const li = el('li', { class: 'torneo resto', 'data-id': id, 'data-repo': clave },
      el('h4', { class: 'torneo-nombre' }, id), el('p', { class: 'torneo-info' }, `Sin entrada en indice.json (${clave === 'web' ? 'la web' : 'borradores'})`),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', onclick: () => panelEliminar(clave, { id, nombre: id }, panel) }, 'Eliminar')), panel);
    return li;
  }

  function tarjeta(clave, t) {
    const e = t.entrada, tipo = tp(e.tipo), id = e.id;
    const otra = clave === 'web' ? 'borr' : 'web';
    const tambien = (((E.indices[otra] || {}).torneos) || []).some((x) => x.id === id);
    const panel = el('div', { class: 'panel' });
    const ver = el('a', { class: 'boton sec', href: clave === 'web' ? `torneo.html?t=${encodeURIComponent(id)}` : `torneo.html?t=${encodeURIComponent(id)}&borrador=1`, target: '_blank', rel: 'noopener' }, 'Ver');
    const btn = (txt, fn) => el('button', { type: 'button', class: 'boton sec', onclick: fn }, txt);
    const acciones = clave === 'web'
      ? [ver, btn('Editar', () => panelEditar(clave, e, panel)), btn('Subir normativa (PDF)', () => panelNormativa(e, panel)), t.normativa ? btn('Quitar normativa', () => panelQuitarNormativa(e, panel)) : null, btn('Ocultar', () => panelOcultar(e, panel)), btn('Eliminar', () => panelEliminar(clave, e, panel))]
      : [ver, btn('Editar', () => panelEditar(clave, e, panel)), btn('Publicar', () => panelPublicar(e, panel)), btn('Eliminar', () => panelEliminar(clave, e, panel))];
    return el('li', { class: 'torneo', 'data-id': id },
      el('h4', { class: 'torneo-nombre' }, e.nombre || id),
      el('p', { class: 'torneo-info' }, [tipo.nombre, ESTADOS[e.estado] || e.estado, e.temporada && 'Temporada ' + e.temporada, `${tipo.jornada} ${e.jornada_actual} de ${e.n_jornadas}`].filter(Boolean).join(' · ')),
      el('p', { class: 'torneo-info' }, 'Última publicación: ' + (t.publicado ? instante(t.publicado) : 'sin datos'), tambien ? (clave === 'web' ? ' · También hay un borrador' : ' · También está en la web') : '', t.normativa ? ' · Con normativa (PDF)' : ''),
      el('p', { class: 'torneo-info id' }, 'id: ', el('code', null, id)),
      el('div', { class: 'acciones' }, acciones), panel);
  }

  /* ---------- acciones sobre un campeonato ---------- */
  const reg = () => ({ pre: $('#registro-mesa'), acc: $('#reintento-mesa') });
  const cancelar = (panel) => el('button', { type: 'button', class: 'boton sec', onclick: () => poner(panel) }, 'Cancelar');
  const avisoOtros = (otros) => (otros && otros.length ? el('p', { class: 'nota caja' }, `Hay archivos que esta página no copia ni borra (${otros.join(', ')}). Se quedan donde están; si los quieres mover, hazlo a mano.`) : null);

  /* Ejecuta un plan y cuenta qué quedó hecho. Si falla, ofrece repetir solo lo que falta. */
  // La frase de la ventana de espera, según lo que va a decir al terminar.
  const FRASES = [[/^Página subida/, 'Subiendo la página…'], [/elimin/i, 'Eliminando…'], [/ocult/i, 'Ocultando…'], [/quitad/i, 'Quitando la normativa…'], [/normativa/i, 'Subiendo la normativa…'], [/public/i, 'Publicando…'], [/borrador/i, 'Guardando el borrador…'],
    [/contraseña/i, 'Cambiando la contraseña…'], [/cifrad/i, 'Cifrando lo publicado…'], [/programas-domino/i, 'Guardando el archivo…'], [/guardad/i, 'Guardando los cambios…']];
  const fraseDe = (final) => (FRASES.find(([r]) => r.test(final || '')) || [0, 'Guardando…'])[1];
  const correr = (pasos, salida, final, alTerminar, repetido) => Espera.tarea('escribir', fraseDe(final), () => correrPasos(pasos, salida, final, alTerminar, repetido), { escribe: true });
  async function correrPasos(pasos, salida, final, alTerminar, repetido) {
    const { pre, acc } = salida;
    const sueltos = pasos.flatMap((p) => p.subpasos || [p]), n = sueltos.length, enPaso = (i) => Espera.paso(i < n ? (n > 1 ? `Paso ${i + 1} de ${n}: ` : '') + sueltos[i].txt : '');
    let hechosN = 0; enPaso(0);
    pre.hidden = false; acc.hidden = true; acc.replaceChildren();
    if (!repetido) pre.textContent = '';
    const anota = (txt) => { pre.textContent += txt + '\n'; };
    const r = await M.ejecutar(pasos, (t) => { anota('✔ ' + t); enPaso(++hechosN); });
    if (!r.error) { anota('✔ ' + final); if (alTerminar) await alTerminar(); return true; }
    anota('✖ ' + (r.error.message || 'Algo ha fallado.'));
    if (siCaduco(r.error)) { anota('Pega un token nuevo en el paso 1 y vuelve a intentarlo.'); return false; }
    anota(r.hechos.length ? `Quedó hecho: ${r.hechos.join('; ')}.` : 'No se llegó a cambiar nada.');
    anota(`Falta: ${r.pendientes.map((p) => p.txt).join('; ')}.`);
    anota('Pulsa «Reintentar» para hacer solo lo que falta. Si cierras esta página, la lista de campeonatos te enseña cómo quedó cada uno.');
    acc.hidden = false;
    acc.append(el('button', { type: 'button', class: 'boton', onclick: () => correr(r.pendientes, salida, final, alTerminar, true) }, 'Reintentar'));
    return false;
  }

  const conPlan = (panel, hacerPlan, mostrar) => Espera.tarea('plan', 'Leyendo los archivos…', async () => {
    poner(panel, el('p', { class: 'nota' }, 'Leyendo los archivos…'));
    try { mostrar(await hacerPlan()); } catch (e) { if (!siCaduco(e)) poner(panel, el('p', { class: 'nota caja' }, e.message), cancelar(panel)); }
  });
  const confirmar = (panel, plan, texto, rotulo, final, alTerminar, extra, casilla) => {
    const si = el('button', { type: 'button', class: 'boton', disabled: !!casilla, onclick: async () => { si.disabled = true; poner(panel); await correr(plan.pasos, reg(), final, alTerminar || cargarTorneos); } }, rotulo);
    if (casilla) casilla.addEventListener('change', () => { si.disabled = !casilla.checked; }); // lo que sustituye algo ya publicado pide marcar la casilla
    poner(panel, el('div', { class: 'aviso-accion' }, texto), avisoOtros(plan.otros), extra, el('div', { class: 'acciones' }, si, cancelar(panel)));
  };
  const nombreDe = (e) => e.nombre || e.id;

  /* mesa.js no conoce el campeonato por equipos: llama «partidas» a sus jornadas y actualiza los códigos de persona (datos/personas.json), que sus jugadores no tienen.
     Aquí se cambia el nombre en los rótulos y en los mensajes, y ese paso se quita: un campeonato por equipos no escribe nunca en personas.json. */
  async function paraEquipos(tipo, hacerPlan) {
    if (tipo !== 'equipos') return hacerPlan();
    const enJornadas = (x) => { if (x && x.message) x.message = x.message.replace(/partida/g, 'jornada'); throw x; };
    const plan = await hacerPlan().catch(enJornadas);
    return { ...plan, unidad: 'jornada', pasos: plan.pasos.filter((p) => !p.txt.includes('personas.json')).map((p) => ({ ...p, txt: p.txt.replace(/partida/g, 'jornada'), fn: () => p.fn().catch(enJornadas) })) };
  }
  function panelPublicar(e, panel) {
    // Lo de la web va en un solo commit; lo de borradores, después.
    const junto = (plan) => ({ ...plan, pasos: [M.unCommit(plan.pasos.filter((p) => !p.despues), `Publicar borrador ${e.id}`), ...plan.pasos.filter((p) => p.despues)] });
    conPlan(panel, async () => junto(await paraEquipos(e.tipo, () => M.planPublicarBorrador(e.id))), (plan) => {
      if (!plan.mezcla) {
        confirmar(panel, plan, [
          el('p', null, el('b', null, `Publicar «${nombreDe(e)}» en la web`)),
          el('p', null, `Se copian ${plan.archivos} archivos de campeonatos-borradores a campeonatos-domino y se añade a indice.json. Es un repositorio público: desde ese momento lo ve todo el mundo.`),
          el('p', null, 'Después se quita de borradores: deja de salir en esa lista y sus archivos se borran de campeonatos-borradores. Lo que se borró sigue en el historial del repositorio privado.'),
        ], 'Sí, publicar en la web', 'Publicado. La web lo mostrará en uno o dos minutos.');
        return;
      }
      // El campeonato ya está en la web: se hace lo mismo que al subir esas partidas directamente.
      const u = plan.unidad, lista = (a) => `${a.length === 1 ? 'la ' + u : 'las ' + u + 's'} ${enumerar(a)}`;
      const sustituye = plan.sustituye.length > 0;
      const casilla = sustituye ? el('input', { type: 'checkbox', id: 'sustituir-publicadas' }) : null;
      confirmar(panel, plan, [
        el('p', null, el('b', null, `Publicar «${nombreDe(e)}» en la web`)),
        el('p', null, `Este campeonato ya está en la web, con la ${u} ${plan.enWeb} como última publicada. El borrador llega hasta la ${plan.delBorrador}.`),
        el('p', null, plan.anade.length ? `Se añaden ${lista(plan.anade)}.` : 'No se añade ninguna: todas las del borrador ya estaban en la web.'),
        sustituye ? el('p', null, el('b', null, `Se sustituyen ${lista(plan.sustituye)}, que ya estaban publicadas: la web pasa a tener la versión del borrador.`)) : null,
        el('p', null, plan.reciente
          ? `La clasificación y el estado de la web pasan a ser los de la ${u} ${plan.delBorrador}.`
          : `Como el borrador es anterior a la ${u} ${plan.enWeb}, la clasificación, el estado, el ganador y la ${u} actual de la web no cambian.`),
        el('p', null, 'Después se quita de borradores: deja de salir en esa lista y sus archivos se borran de campeonatos-borradores, pero solo cuando todo esté ya en la web.'),
      ], 'Sí, publicar en la web',
      plan.reciente ? 'Publicado. La web lo mostrará en uno o dos minutos.' : `Publicado. ${plan.anade.length ? `Se ${plan.anade.length === 1 ? 'ha añadido' : 'han añadido'} ${lista(plan.anade)}` : 'No se ha añadido ninguna'}${sustituye ? ` y se ${plan.sustituye.length === 1 ? 'ha sustituido' : 'han sustituido'} ${lista(plan.sustituye)}` : ''}. La clasificación y el estado de la web siguen como estaban.`,
      null,
      casilla && el('label', { class: 'opcion sep-10' }, casilla, el('span', null, `Entiendo que se sustituye ${lista(plan.sustituye)}.`)),
      casilla);
    });
  }
  // Pasar al ranking un campeonato que ya está en la web («Ahora no» en su día, o publicado antes de haber datos).
  function panelRanking(e, panel) {
    conPlan(panel, async () => {
      const st = await cargarRanking(), a = await M.leer('web', `datos/${e.id}/actual.json`);
      if (st.estado !== 'listo' || !a) throw new M.ErrorGH(0, st.msg || 'No he podido leer el campeonato o los datos del ranking.');
      return { st, json: a.json };
    }, ({ st, json }) => {
      const caja = el('div'), nota = el('p', { class: 'nota', 'aria-live': 'polite' });
      const si = el('button', { type: 'button', class: 'boton' }, 'Sumar al ranking');
      const pintar = (foco) => {
        poner(caja, rankingUI(st, { json, repintar: pintar }));
        const falta = faltaRanking(st), no = !puntua(st, st.plan.d);
        si.disabled = no || !!falta; nota.textContent = no ? '' : falta;
        const x = foco && caja.querySelector(foco); if (x) x.focus();
      };
      si.addEventListener('click', async () => {
        const rk = pasosRanking(st, json, true);
        if (!rk) return;
        si.disabled = true; poner(panel);
        await correr([M.unCommit([...rk.privados, ...rk.web], `Ranking ${st.temporada}`)], reg(), 'Sumado al ranking. La web lo mostrará en uno o dos minutos.', cargarTorneos);
      });
      poner(panel, el('div', { class: 'aviso-accion' }, el('p', null, el('b', null, `«${nombreDe(e)}» en el ranking`)), caja), nota, el('div', { class: 'acciones' }, si, cancelar(panel)));
      pintar();
    });
  }
  function panelOcultar(e, panel) {
    conPlan(panel, () => paraEquipos(e.tipo, () => M.planOcultar(e.id)), (plan) => {
      confirmar(panel, plan, [
        el('p', null, el('b', null, `Ocultar «${nombreDe(e)}»`)),
        el('p', null, `Se copian ${plan.archivos} archivos a campeonatos-borradores, se quita de indice.json y se borran de campeonatos-domino. Deja de verse en la web.`),
        el('p', null, 'Ojo: lo que ya se publicó queda en el historial público de git. Quien sepa buscarlo lo puede ver. Si publicaste un dato por error, ocultar no lo borra del historial.'),
        plan.normativa ? el('p', null, 'La normativa (PDF) se quita de la web. Si vuelves a publicar este campeonato, súbela otra vez.') : null,
      ], 'Sí, ocultar', 'Ocultado. Ya está en borradores y fuera de la web.');
    });
  }
  function panelEliminar(clave, e, panel) {
    const id = e.id;
    conPlan(panel, () => paraEquipos(e.tipo, () => M.planEliminar(clave, id)), (plan) => {
      const campo = el('input', { type: 'text', 'aria-label': 'Escribe el id para confirmar', autocomplete: 'off', placeholder: id });
      const si = el('button', { type: 'button', class: 'boton', disabled: true }, 'Eliminar para siempre');
      campo.addEventListener('input', () => { si.disabled = campo.value !== id; });
      si.addEventListener('click', async () => { if (campo.value !== id) return; si.disabled = true; poner(panel); await correr(plan.pasos, reg(), 'Eliminado.', cargarTorneos); });
      poner(panel,
        el('div', { class: 'aviso-accion' },
          el('p', null, el('b', null, `Eliminar «${nombreDe(e)}» de ${NOMBRE_REPO[clave]}`)),
          el('p', null, `Se borran ${plan.archivos} archivos y se quita de indice.json. ` + (clave === 'web' ? 'Lo publicado queda en el historial público de git.' : 'Queda en el historial del repositorio privado.')),
          el('p', null, `Para confirmar, escribe el id: `, el('code', null, id))),
        avisoOtros(plan.otros), campo, el('div', { class: 'acciones' }, si, cancelar(panel)));
    });
  }
  function panelNormativa(e, panel) {
    const archivo = el('input', { type: 'file', accept: '.pdf,application/pdf', 'aria-label': 'PDF de la normativa' });
    const nota = el('p', { class: 'nota', 'aria-live': 'polite' });
    const si = el('button', { type: 'button', class: 'boton', disabled: true }, 'Cifrar y subir');
    let plan = null;
    archivo.addEventListener('change', async () => {
      plan = null; si.disabled = true; nota.className = 'nota'; nota.textContent = '';
      const f = archivo.files[0]; if (!f) return;
      try { plan = M.planNormativa(e.id, new Uint8Array(await f.arrayBuffer())); si.disabled = false; nota.textContent = `${f.name} · ${Math.max(1, Math.round(f.size / 1024))} KB`; }
      catch (x) { nota.className = 'nota caja'; nota.textContent = x.message; }
    });
    si.addEventListener('click', async () => { if (!plan) return; si.disabled = true; poner(panel); await correr(plan.pasos, reg(), 'Normativa subida. La web la ofrece en la pestaña «Bases del campeonato» en uno o dos minutos.', cargarTorneos); });
    poner(panel, el('div', { class: 'aviso-accion' },
      el('p', null, el('b', null, `Normativa de «${nombreDe(e)}»`)),
      el('p', null, `Elige el PDF original. Se cifra en este ordenador con la contraseña de la web y se sube como datos/${e.id}/normativa.pdf.cifrado; si ya había una, se sustituye. Los jugadores la descargan desde la pestaña «Bases del campeonato». Máximo ${M.MAX_PDF / 1048576} MB.`)),
    archivo, nota, el('div', { class: 'acciones' }, si, cancelar(panel)));
  }
  function panelQuitarNormativa(e, panel) {
    confirmar(panel, M.planQuitarNormativa(e.id), [el('p', null, el('b', null, `Quitar la normativa de «${nombreDe(e)}»`)), el('p', null, 'Se borra de la web. El PDF que tengas en tu ordenador no se toca.')],
      'Sí, quitar la normativa', 'Normativa quitada.');
  }
  function panelEditar(clave, e, panel) {
    const nombre = el('textarea', { id: 'ed-nombre', rows: 3, maxlength: 120 }, e.nombre || ''); // textarea: un nombre largo se parte en líneas y se ve entero
    const temporada = el('input', { type: 'text', id: 'ed-temporada', value: e.temporada || '', maxlength: 9, placeholder: '2026-2027' });
    const estado = el('select', { id: 'ed-estado' }, ['en_juego', 'proximo', 'terminado'].map((v) => el('option', { value: v, selected: v === e.estado }, ESTADOS[v])));
    const orden = el('input', { type: 'number', id: 'ed-orden', min: 1, max: 999, value: C.posicionEnGrupo(E.indices[clave], e.id) || 1 });
    const nota = el('p', { class: 'nota', 'aria-live': 'polite' });
    const guardar = el('button', { type: 'button', class: 'boton' }, 'Guardar cambios');
    guardar.addEventListener('click', async () => {
      const c = { nombre: nombre.value, temporada: temporada.value, estado: estado.value, orden: parseInt(orden.value, 10) };
      const fallo = M.validarEdicion(c);
      if (fallo) { nota.textContent = fallo; nota.className = 'nota caja'; return; }
      guardar.disabled = true; nota.textContent = 'Leyendo…';
      try { const plan = await M.planEditar(clave, e.id, c); poner(panel); await correr(plan.pasos, reg(), 'Guardado.', cargarTorneos); } catch (x) { guardar.disabled = false; if (!siCaduco(x)) { nota.textContent = x.message; nota.className = 'nota caja'; } }
    });
    const campo = (rotulo, input, id) => el('div', { class: 'campo' }, el('label', { for: id }, rotulo), input);
    poner(panel, el('div', { class: 'aviso-accion' },
      el('p', null, el('b', null, 'Editar los datos visibles')),
      el('p', null, 'Cambia el nombre, la temporada y el estado en actual.json y en indice.json, y el puesto en la portada (dentro de los campeonatos con el mismo estado). Las jornadas ya publicadas conservan el nombre que tenían.'),
      el('p', null, el('b', null, 'Ojo: '), `la próxima vez que publiques este campeonato desde el Excel, se sobrescriben el nombre, la temporada y el estado con lo que diga ${e.tipo === 'equipos' ? 'el Excel' : 'la hoja INICIO'}. Para que el cambio dure, cámbialo también allí. El puesto en la portada se conserva.`)),
    campo('Nombre', nombre, 'ed-nombre'), campo('Temporada', temporada, 'ed-temporada'), campo('Estado', estado, 'ed-estado'), campo('Puesto en la portada (1 es el primero)', orden, 'ed-orden'),
    nota, el('div', { class: 'acciones' }, guardar, cancelar(panel)));
  }

  /* ---------- paso 4: Subir archivo ---------- */
  const esZip = (u) => u.length > 4 && u[0] === 0x50 && u[1] === 0x4b && u[2] === 3 && u[3] === 4;        // un .xlsx es un zip
  const esPdfBytes = (u) => u.length > 4 && u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46;
  const LEER = { cellFormula: false, cellHTML: false, cellStyles: false, cellNF: false };
  const CARPETA_COPIA = { campeonato: 'Torneos', equipos: 'Torneos', hoja: 'Torneos', access: 'Torneos', pdf: 'Torneos', ranking: 'Ranking FVD' };
  const NOMBRE_TIPO = { campeonato: 'Excel del campeonato', equipos: 'Excel del campeonato por equipos', ranking: 'Excel del ranking', hoja: 'Hoja de resumen', access: 'Excel de Access', pdf: 'PDF de la clasificación' };
  const refrescarArchivos = () => { if (AR && AR.refrescar) AR.refrescar(); };

  // Vuelve al principio: nada leído, nada que confirmar. (Lo que hay en el campo de archivo lo limpia quien llama.)
  function reiniciar() {
    pararSombra();
    Object.assign(E, { modo: null, rk: null, rs: null, json: null, raw: null, partidas: [], sel: new Set(), aviso: null, omitidas: [], pub: null, vals: [], confirmadas: new Set(),
      dest: null, orig: null, tipo: null, copia: null, dec: {}, rkp: null, nomRk: null, titulo: '', cols: null, fmt: null, nom: null, items: null, lote: null, pubRs: null, destListo: null, finalLote: null, unaCopia: false, detalle: null, detalleLibro: null });
    for (const id of ['#paso-revision', '#paso-publicar', '#registro', '#reintento', '#resultado']) $(id).hidden = true;
    poner($('#copia')); poner($('#nombres-plan'));
  }

  // Qué es el archivo, por lo que lleva dentro y no por su nombre: { tipo: campeonato | ranking | hoja | access | pdf | columnas | otro | error, … }.
  // «columnas»: parece una clasificación (PDF o Excel) pero sus columnas no son las que conocemos; hay que preguntar dónde está cada dato.
  async function reconocer(bytes) {
    if (esPdfBytes(bytes)) {
      if (bytes.length > MAX_BYTES_PDF) return { tipo: 'otro', motivo: `Es un PDF de ${Math.round(bytes.length / 1048576)} MB: demasiado para ser una clasificación.` };
      let rs;
      try { rs = await CP.leerPdf(bytes.slice(), await cargarPdfjs()); } catch (e) { return { tipo: 'error', motivo: /PDF/.test(e.message) ? e.message : 'No se ha podido leer ese PDF.' }; }
      const o = rs.lineas && CP.origen(rs.lineas);                // ¿alguna línea es una fila de clasificación, con el separador de miles que sea?
      if (o) return { tipo: 'pdf', o };
      return rs.tabla ? { tipo: 'columnas', tabla: rs.tabla } : { tipo: 'otro' };      // sin filas de clasificación ni nada que lo parezca, es otro PDF
    }
    if (window.Extras.tipoImagen(bytes)) return { tipo: 'imagen' };                  // ¿el calendario? Se pregunta (pedirCalendario)
    if (!esZip(bytes)) {   // texto: ¿el contenido de una de las páginas sueltas (su .html o el retos.js)?
      let texto = null;
      try { texto = bytes.length <= 2000000 ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : null; } catch (e) { texto = null; }
      const pagina = texto && window.Extras.reconocer(texto);
      return pagina ? { tipo: 'extra', pagina, texto } : { tipo: 'otro' };
    }
    let hojas;
    try { hojas = XLSX.read(bytes, { type: 'array', bookSheets: true }).SheetNames; } catch (e) { return { tipo: 'otro' }; }
    E.hojas = hojas;
    try {
      if (DA.es({ SheetNames: hojas })) return { tipo: 'detalle', libro: XLSX.read(bytes, { type: 'array', ...LEER }) };      // una fila por pareja y partida: va antes que la clasificación de Access (el libro puede traer las dos hojas)
      if (CA.es({ SheetNames: hojas })) {
        const libro = XLSX.read(bytes, { type: 'array', ...LEER }), rs = CA.leer(libro, XLSX);
        const tabla = rs.estructura.length ? CC.tablaExcel(libro, XLSX) : null;      // la hoja de Access, pero con otras columnas
        return tabla ? { tipo: 'columnas', tabla } : { tipo: 'access', o: CA.origen(libro, XLSX) };
      }
      if (RS.es({ SheetNames: hojas })) return { tipo: 'hoja', wb: XLSX.read(bytes, { type: 'array', ...LEER }) };
      if (!hojas.includes('WEB')) {
        const libro = XLSX.read(bytes, { type: 'array', ...LEER }), lb = LB.reconocer(libro, XLSX);      // varias hojas: la plantilla oficial o un libro con el detalle y las parejas por separado (assets/libro.js)
        if (lb) return lb;
        const dt = DT.reconocer(libro, XLSX);      // una fila por mesa o por pareja y partida, con las columnas que sean (assets/detector.js)
        if (dt) return { tipo: 'tabla', ...dt };
        const tabla = CC.tablaExcel(libro, XLSX); return tabla ? { tipo: 'columnas', tabla } : { tipo: 'otro' };
      }
      const wb = XLSX.read(bytes, { type: 'array', sheets: 'WEB', ...LEER }), ws = wb.Sheets && wb.Sheets.WEB;
      if (!ws) return { tipo: 'otro' };
      if (window.Equipos.es(ws)) return { tipo: 'equipos', ws, wb };      // antes del tope de filas: su hoja WEB llega a la 633 (assets/equipos.js pone el suyo)
      const rg = XLSX.utils.decode_range(ws['!ref'] || 'A1'), esRanking = RK.es(ws);     // el del ranking tiene una fila por jugador: hasta la 603
      if (rg.e.r + 1 > (esRanking ? RK.FILA_MAX + 5 : MAX_FILAS) || rg.e.c + 1 > MAX_COLUMNAS) return { tipo: 'error', motivo: 'La hoja WEB es mucho más grande de lo normal. ¿Es el Excel del campeonato?' };
      return { tipo: esRanking ? 'ranking' : 'campeonato', ws, wb };
    } catch (e) { return { tipo: 'error', motivo: 'No se ha podido leer ese archivo. ¿Está dañado o es de otro programa?' }; }
  }

  const alElegirArchivo = (ev) => Espera.tarea('leer-archivo', ev.target.files.length > 1 ? 'Leyendo los archivos…' : 'Leyendo el archivo…', () => leerElegido(ev));
  async function leerElegido(ev) {
    const fs = [...ev.target.files], f = fs[0];
    ev.target.value = ''; // así se puede volver a elegir el mismo archivo tras guardarlo de nuevo
    reiniciar();
    if (!f) { poner($('#lectura')); return; }
    const aviso = (t) => poner($('#lectura'), el('p', { class: 'nota caja' }, t));
    if (fs.length > 1) { await leerLote(fs, aviso); return; }
    if (f.size > MAX_BYTES) { aviso(`Ese archivo pesa ${Math.round(f.size / 1048576)} MB y es demasiado grande (el máximo son ${MAX_BYTES / 1048576} MB).`); return; }
    if (!M.token.obtener()) { aviso('Primero pega el token de GitHub en el paso 1.'); return; }
    poner($('#lectura'), el('p', { class: 'nota' }, 'Mirando qué archivo es…'));
    const bytes = new Uint8Array(await f.arrayBuffer());
    E.archivo = f.name; E.orig = { nombre: f.name, bytes }; E.hojas = [];
    try { E.prog = await M.acceso('prog'); } catch (e) { if (siCaduco(e)) return; E.prog = { ok: false }; }
    const r = await reconocer(bytes);
    E.tipo = r.tipo;
    if (r.tipo === 'campeonato' || r.tipo === 'equipos') await revisar(r.ws, r.wb, bytes.buffer);
    else if (r.tipo === 'ranking') { if (!(await rankingEnElPanel(bytes))) await revisarRanking(r.ws); }
    else if (r.tipo === 'hoja') await revisarResumen(r.wb);
    else if (r.tipo === 'detalle') await revisarDetalle(r);
    else if (r.tipo === 'access' || r.tipo === 'pdf') await formatoDeUno(r);
    else if (r.tipo === 'columnas') pedirColumnas(r.tabla);
    else if (r.tipo === 'tabla') pedirTabla(r);
    else if (r.tipo === 'libro') pedirLibro(r);
    else if (r.tipo === 'extra') pedirExtra(r);
    else if (r.tipo === 'imagen') await pedirCalendario(bytes);
    else await ofrecerGuardar(r.tipo === 'error' ? `No he podido reconocerlo: ${r.motivo}` : r.motivo ? `No es un archivo que la mesa publique. ${r.motivo}` : 'No es un archivo que la mesa publique: no es un Excel de campeonato ni del ranking, ni una Hoja de resumen, ni lo que sale de Access, ni el PDF «Clasificación Partida».');
  }
  // Con el ranking en el panel, el Excel es la segunda vía: se enseña en «8. Ranking» qué cambiaría y no se publica tal cual.
  async function rankingEnElPanel(bytes) {
    const decir = (t) => { poner($('#lectura'), el('p', { class: 'nota caja', id: 'ranking-en-panel' }, t)); return true; };
    // Si no se puede saber, se para: publicar a ciegas pisaría el ranking del panel
    const noSe = (porque) => decir(`No puedo comprobar si el ranking ya está en el panel: ${porque} No he subido nada. Vuelve a elegir el Excel.`);
    if (!window.RankingApartado) return noSe('la página no ha cargado entera. Recárgala.');
    if (!E.prog.ok) return noSe(E.prog.msg || 'no he podido llegar a programas-domino.');
    try {
      const t = await window.RankingApartado.excelSubido(bytes, E.orig.nombre);
      return t ? decir(t) : false;
    } catch (e) { return siCaduco(e) || noSe(e.message); }
  }
  function cancelarSubida() {
    reiniciar();
    poner($('#lectura'), el('p', { class: 'nota' }, 'Cancelado. No se ha subido ni guardado nada.'));
    $('#archivo').focus();
  }

  /* ---------- «¿Dónde está cada dato?»: el archivo parece una clasificación pero sus columnas no son las conocidas (assets/columnas.js) ---------- */
  // La asignación no se guarda: se pregunta cada vez. Al aceptar, el archivo sigue el camino de siempre (revisarResumen), como si se hubiera reconocido solo.
  const aFechaEs = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : iso || '');
  function pedirColumnas(tabla) {
    E.modo = 'columnas';
    E.cols = { tabla, asig: CC.adivinar(tabla), datos: { nombre: tabla.datos.nombre || '', fecha: aFechaEs(tabla.datos.fecha) }, x: null };
    const t = tabla.titulos, cabeza = (j) => `${j + 1}. ${t[j] || '(sin título)'}`;
    const campos = CC.CAMPOS.filter((c) => tabla.origen === 'excel' || !c.excel);
    const opciones = (c) => [el('option', { value: '' }, c.jugadores ? 'Ninguna' : 'Elige una columna'), c.nada ? el('option', { value: '-1' }, c.nada) : null, ...t.map((_, j) => el('option', { value: String(j) }, cabeza(j)))];
    const selects = campos.map((c) => {
      const sel = el('select', { id: `col-${c.k}` }, opciones(c));
      const v = E.cols.asig[c.k];
      sel.value = v === null || v === undefined ? '' : String(v);
      sel.addEventListener('change', () => { E.cols.asig[c.k] = sel.value === '' ? null : parseInt(sel.value, 10); actualizarColumnas(); });
      return el('div', { class: 'campo' }, el('label', { for: `col-${c.k}` }, c.rot), sel);
    });
    const texto = (k, id, rotulo, ayuda) => {
      const inp = k === 'nombre' ? el('textarea', { id, rows: 2, maxlength: 120, autocomplete: 'off' }, E.cols.datos[k])      // textarea: un nombre largo se parte en líneas y se ve entero
        : el('input', { type: 'text', id, value: E.cols.datos[k], autocomplete: 'off', maxlength: 20 });
      inp.addEventListener('input', () => { E.cols.datos[k] = inp.value; actualizarColumnas(); });
      return el('div', { class: 'campo' }, el('label', { for: id }, rotulo), inp, ayuda ? el('span', { class: 'nota sin-margen' }, ayuda) : null);
    };
    const crudo = el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'cols-tabla' }, el('caption', { class: 'solo-lector' }, 'Los títulos de columna y las tres primeras filas del archivo, tal como vienen'),
      el('thead', null, el('tr', null, t.map((_, j) => th(cabeza(j))))),
      el('tbody', null, tabla.filas.slice(0, 3).map((f) => el('tr', null, f.celdas.map((c) => el('td', null, c === '' || c == null ? '' : String(c))))))));
    poner($('#lectura'), el('div', { class: 'columnas', id: 'columnas' },
      el('h3', { class: 'subtitulo' }, '¿Dónde está cada dato?'),
      el('p', { class: 'nota' }, 'Parece una clasificación, pero sus columnas no son las que conozco. Elige qué columna es cada dato. Esto no se guarda: la próxima vez se pregunta otra vez.'),
      el('p', { class: 'nota sin-margen' }, el('b', null, 'Así viene en el archivo'), ' (títulos y tres primeras filas):'), crudo,
      el('div', { class: 'asignar sep-12' }, selects, texto('nombre', 'col-nombre', 'Nombre del campeonato'), texto('fecha', 'col-fecha', 'Fecha del campeonato', 'Como 12/03/2027.')),
      el('div', { id: 'columnas-vista', 'aria-live': 'polite' }),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'columnas-seguir', disabled: true }, 'Seguir con estas columnas'),
        el('button', { type: 'button', class: 'boton sec', id: 'columnas-cancelar' }, 'Cancelar'))));
    $('#columnas-seguir').addEventListener('click', () => Espera.tarea('columnas', 'Preparando el formato…', aceptarColumnas));
    $('#columnas-cancelar').addEventListener('click', cancelarSubida);
    actualizarColumnas();
  }
  // Lee las filas con la asignación de ahora, enseña tres, y deja seguir solo si las cuentas cuadran.
  function actualizarColumnas() {
    const c = E.cols;
    if (!c) return;
    c.x = CC.aplicar(c.tabla, c.asig, c.datos);
    const x = c.x;
    const cab = ['Puesto', 'Grupo', 'Nº', 'Jugadores', 'Gan.', 'Per.', 'Dif.', 'A favor', 'En contra'];
    const muestra = x.muestra.length ? [el('p', { class: 'nota sin-margen' }, el('b', null, 'Así se leen las tres primeras filas'), ':'),
      el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'cols-tabla', id: 'columnas-muestra' }, el('caption', { class: 'solo-lector' }, 'Las tres primeras filas leídas con estas columnas'), el('thead', null, el('tr', null, cab.map(th))),
        el('tbody', null, x.muestra.map((m) => el('tr', null, [m.puesto === '' ? '—' : m.puesto, m.grupo, m.num, m.pareja, m.pg, m.pp, m.dif, m.pf, m.pc].map((v) => el('td', null, String(v))))))))] : [];
    const lista = x.fallos.length ? x.fallos.map((m) => el('li', { class: 'bloquea' }, m))
      : [el('li', { class: 'ok' }, `Las cuentas cuadran: ${x.r.grupos.A.length} ${x.r.grupos.A.length === 1 ? 'pareja' : 'parejas'} en el grupo A${x.r.grupos.B.length ? ` y ${x.r.grupos.B.length} en el B` : ''}.`)];
    poner($('#columnas-vista'), muestra, el('ul', { class: 'vals', id: 'columnas-fallos' }, lista));
    $('#columnas-seguir').disabled = !x.r;
  }
  async function aceptarColumnas() {
    const c = E.cols, x = c && c.x;
    if (!x || !x.r) return;
    E.tipo = x.r.origen === 'pdf' ? 'pdf' : 'access';      // desde aquí, igual que si el archivo se hubiera reconocido solo
    E.cols = null;
    await formatoDeUno({ tipo: E.tipo, o: CC.origen(c.tabla, c.asig, c.datos) });
  }

  /* ---------- una tabla de otra mesa: «Así he entendido el archivo» (assets/detector.js) ---------- */
  // Columnas con otros nombres o en otro orden, una fila por mesa o por pareja y ronda. Lo que el detector decide solo (0,8 de confianza y 0,2 de ventaja) sale ya marcado; lo demás, vacío,
  // y no se sigue hasta elegirlo. Antes de seguir se ve qué hay, qué falta, qué avisa y qué bloquea. Nada de esto se guarda: la próxima vez se pregunta otra vez.
  const FORMAS = [['mesa', 'Una fila por mesa, con las dos parejas'], ['pareja-partida', 'Una fila por pareja y ronda']];
  const ORDENES = [['', 'Como parezca (lo normal)'], ['n12', 'Nombre Apellido1 Apellido2'], ['apn', 'Apellidos, Nombre'], ['a12n', 'Apellido1 Apellido2 Nombre']];
  const aIsoEs = (es) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(es || '').trim()); if (!m) return ''; const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])); return d.getUTCDate() === +m[1] && d.getUTCMonth() === +m[2] - 1 ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  function pedirTabla(r) {
    E.modo = 'tabla';
    const x = E.tab = { tabla: r.tabla, forma: r.det.forma || 'mesa', asig: DT.asignacion(r.det), datos: { nombre: '', fecha: '' }, orden: '', d: null };
    const pre = DT.leer(x.tabla, x.asig, { forma: x.forma, archivo: E.orig.nombre });      // para dejar escritos el nombre y la fecha que el archivo ya trae
    if (x.asig.torneo >= 0) x.datos.nombre = pre.datos.nombre || '';
    if (x.asig.fecha >= 0) x.datos.fecha = aFechaEs(pre.datos.fecha);
    const t = x.tabla.titulos, cabeza = (j) => `${j + 1}. ${t[j] || '(sin título)'}`;
    const campo = (rotulo, hijo, id) => el('div', { class: 'campo' }, el('label', { for: id }, rotulo), hijo);
    const forma = el('select', { id: 'tabla-forma' }, FORMAS.map(([v, tx]) => el('option', { value: v }, tx)));
    forma.value = x.forma;
    forma.addEventListener('change', () => { x.forma = forma.value; pintarPapelesTabla(); actualizarTabla(); });
    const orden = el('select', { id: 'tabla-orden' }, ORDENES.map(([v, tx]) => el('option', { value: v }, tx)));
    orden.addEventListener('change', () => { x.orden = orden.value; actualizarTabla(); });
    const texto = (k, id, rotulo, ayuda, area) => {
      const inp = area ? el('textarea', { id, rows: 2, maxlength: 120, autocomplete: 'off' }, x.datos[k]) : el('input', { type: 'text', id, value: x.datos[k], autocomplete: 'off', maxlength: 20 });
      inp.addEventListener('input', () => { x.datos[k] = inp.value; actualizarTabla(); });
      return el('div', { class: 'campo' }, el('label', { for: id }, rotulo), inp, ayuda ? el('span', { class: 'nota sin-margen' }, ayuda) : null);
    };
    const crudo = el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'cols-tabla' }, el('caption', { class: 'solo-lector' }, 'Los títulos de columna y las tres primeras filas del archivo, tal como vienen'),
      el('thead', null, el('tr', null, t.map((_, j) => th(cabeza(j))))), el('tbody', null, x.tabla.filas.slice(0, 3).map((f) => el('tr', null, f.celdas.map((c) => el('td', null, c === '' || c == null ? '' : String(c))))))));
    poner($('#lectura'), el('div', { class: 'columnas', id: 'tabla' },
      el('h3', { class: 'subtitulo' }, 'Así he entendido el archivo'),
      el('p', { class: 'nota' }, r.det.seguro ? 'Lo he reconocido solo. Mira que es lo que esperas y sigue; si algo no es, cámbialo. Esto no se guarda: la próxima vez se pregunta otra vez.'
        : 'No estoy seguro de todo: lo que he reconocido ya está marcado y lo demás hay que elegirlo. Esto no se guarda: la próxima vez se pregunta otra vez.'),
      el('p', { class: 'nota sin-margen' }, el('b', null, 'Así viene en el archivo'), ` (hoja «${x.tabla.hoja}», títulos y tres primeras filas):`), crudo,
      el('div', { class: 'asignar sep-12' }, campo('Cómo son las filas', forma, 'tabla-forma'), el('div', { id: 'tabla-papeles', class: 'asignar' }), campo('Cómo están escritos los nombres', orden, 'tabla-orden'),
        texto('nombre', 'tabla-nombre', 'Nombre del torneo', 'Si el archivo no lo trae, se usa el nombre del archivo.', true), texto('fecha', 'tabla-fecha', 'Fecha del torneo', 'Como 12/03/2027. El archivo no la trae: hay que escribirla.')),
      el('div', { id: 'tabla-vista', 'aria-live': 'polite' }),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'tabla-seguir', disabled: true }, 'Seguir con esto'), el('button', { type: 'button', class: 'boton sec', id: 'tabla-cancelar' }, 'Cancelar'))));
    $('#tabla-seguir').addEventListener('click', () => Espera.tarea('tabla', 'Preparando la publicación…', aceptarTabla));
    $('#tabla-cancelar').addEventListener('click', cancelarSubida);
    pintarPapelesTabla();
    actualizarTabla();
  }
  function pintarPapelesTabla() {
    const x = E.tab, t = x.tabla.titulos, obl = DT.OBLIGATORIOS[x.forma] || [];
    poner($('#tabla-papeles'), DT.PAPELES[x.forma].map((rol) => {
      const sel = el('select', { id: `tabla-col-${rol}` }, [el('option', { value: '' }, obl.includes(rol) ? 'Elige una columna' : 'Ninguna'), ...t.map((_, j) => el('option', { value: String(j) }, `${j + 1}. ${t[j] || '(sin título)'}`))]);
      sel.value = typeof x.asig[rol] === 'number' && x.asig[rol] >= 0 ? String(x.asig[rol]) : '';
      sel.addEventListener('change', () => { if (sel.value === '') delete x.asig[rol]; else x.asig[rol] = parseInt(sel.value, 10); actualizarTabla(); });
      return el('div', { class: 'campo' }, el('label', { for: `tabla-col-${rol}` }, DT.ROTULO[rol].replace(/^./, (c) => c.toUpperCase())), sel);
    }));
  }
  // Lee con lo elegido ahora y enseña qué hay, qué falta, qué avisa y qué bloquea; deja seguir solo si no bloquea nada.
  function actualizarTabla() {
    const x = E.tab;
    if (!x) return;
    x.d = DT.leer(x.tabla, x.asig, { forma: x.forma, orden: x.orden || undefined, archivo: E.orig.nombre, datos: { nombre: x.datos.nombre, fecha: aIsoEs(x.datos.fecha) } });
    const l = x.d.lista, li = (c, t) => el('li', { class: c }, t);
    poner($('#tabla-vista'),
      el('p', { class: 'nota sin-margen' }, el('b', null, 'Hay: '), l.hay ? l.hay.replace(/^./, (c) => c.toUpperCase()) + '.' : 'nada que publicar todavía.'),
      el('ul', { class: 'vals', id: 'tabla-lista' }, [...l.bloqueos.map((b) => li('bloquea', b.msg)), ...l.avisos.map((a) => li('avisa', a.msg)),
        ...l.faltan.map((f) => li(f.gravedad === 'avisa' ? 'avisa' : 'ok', 'Falta: ' + f.texto.replace(/^./, (c) => c.toLowerCase()) + '.')), ...(l.bloqueos.length || l.avisos.length || l.faltan.length ? [] : [li('ok', 'Todo en orden: no falta nada.')])]),
      el('p', { class: 'nota', id: 'tabla-publicara' }, l.publica));
    $('#tabla-seguir').disabled = !!l.bloqueos.length || !x.d.partidas.length;
  }
  async function aceptarTabla() {
    const x = E.tab;
    if (!x || !x.d || !x.d.partidas.length || x.d.lista.bloqueos.length) return;
    E.tipo = 'access';      // desde aquí, igual que el Excel de Access con todas las rondas
    E.tab = null;
    await seguirDetalle(x.d);
  }

  /* ---------- Un libro de varias hojas (assets/libro.js): la plantilla oficial para torneos externos o un libro de otra mesa ---------- */
  // La plantilla oficial se lee sin preguntar columnas. Solo se pregunta lo que de verdad es dudoso: un nombre de 4 palabras o más sin partículas (¿cuál es el nombre y cuáles los apellidos?)
  // y lo que dos hojas dicen distinto. Nada de esto se guarda.
  const textoPartes = (o) => `Nombre: ${o.nombre} · Apellido 1: ${o.apellido1}${o.apellido2 ? ' · Apellido 2: ' + o.apellido2 : ''}`;
  // La plantilla antigua no tiene la columna Grupo: se pregunta si hubo grupo B (con «No» marcado) y, si lo hubo, desde qué ronda y quiénes son.
  function preguntaGrupoB(x) {
    const ronda = x.an.torneo.rondaB || '', g = x.grupoB = { hubo: !!ronda, ronda, nA: '', nums: '' };
    const campo = (k, id, rotulo, ayuda) => {
      const inp = el('input', { type: 'text', id, value: g[k], autocomplete: 'off', inputmode: k === 'nums' ? 'text' : 'numeric', maxlength: k === 'nums' ? 900 : 3 });
      inp.addEventListener('input', () => { g[k] = inp.value; actualizarLibro(); });
      return el('div', { class: 'campo' }, el('label', { for: id }, rotulo), inp, ayuda ? el('span', { class: 'nota sin-margen' }, ayuda) : null);
    };
    const mas = el('div', { id: 'libro-b-datos', class: 'asignar', hidden: !g.hubo }, campo('ronda', 'libro-b-ronda', 'Primera ronda del grupo B'),
      x.an.corrido ? campo('nA', 'libro-b-na', 'Cuántas parejas hay en el grupo A', 'El «Puesto final» está entero: las que van detrás de esa cifra son del B.')
        : campo('nums', 'libro-b-nums', 'Números de pareja del grupo B', 'Separados por comas, como 3, 7, 12.'));
    const radio = (v, t) => {
      const r = el('input', { type: 'radio', name: 'libro-b', id: 'libro-b-' + v, value: v, checked: (g.hubo ? 'si' : 'no') === v });
      r.addEventListener('change', () => { if (!r.checked) return; g.hubo = v === 'si'; mas.hidden = !g.hubo; actualizarLibro(); });
      return el('div', { class: 'op-f' }, el('label', { for: 'libro-b-' + v }, r, ' ', t));
    };
    return el('fieldset', { class: 'punto sep-12', id: 'libro-grupob' }, el('legend', null, '¿Hubo grupo B?'), el('p', { class: 'nota sin-margen' }, 'Esta plantilla no tiene la columna Grupo.'),
      el('div', { class: 'ops-f' }, radio('no', 'No'), radio('si', 'Sí')), mas);
  }
  // Las dos listas, antes de publicar: en el orden en que van si ya se ha jugado desde el corte; si no, por número de pareja.
  function listasGrupos(d) {
    const t = d.modelo;
    if (!t.corte || !t.parejas.some((p) => p.enB)) return null;
    const ult = t.partidas[t.partidas.length - 1], ya = ult.k >= t.corte;
    const de = (g) => (ya ? ult.clasificacion.filter((c) => c.grupo === g).map((c) => t.parejas[c.pareja]) : t.parejas.filter((p) => !!p.enB === (g === 'B')));
    return el('div', { id: 'libro-grupos' }, ['A', 'B'].map((g) => [el('h4', { class: 'subtitulo' }, `Grupo ${g}: ${de(g).length} parejas`),
      el(ya ? 'ol' : 'ul', { class: 'lista-grupo', id: `libro-grupo-${g}` }, de(g).map((p) => el('li', null, `Nº ${p.num} · ${p.pareja}`)))]),
      el('p', { class: 'nota sin-margen' }, ya ? 'En el orden en que van ahora.' : `Todavía no se ha jugado la ronda ${t.corte}: las dos listas van por número.`));
  }
  function pedirLibro(r) {
    E.modo = 'libro';
    const x = E.lib = { an: r.an, datos: { nombre: '', fecha: '', lugar: '', organizador: '' }, partes: {}, decisiones: {}, d: null };
    const pre = LB.leer(x.an, { archivo: E.orig.nombre });
    if (pre.error) { poner($('#lectura'), el('div', { class: 'columnas', id: 'libro' }, el('h3', { class: 'subtitulo' }, 'Así he entendido el libro'), el('p', { class: 'nota caja bloquea', id: 'libro-error' }, pre.error), el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', id: 'libro-cancelar' }, 'Cancelar')))); $('#libro-cancelar').addEventListener('click', cancelarSubida); return; }
    const dd = pre.modelo.datos;
    Object.assign(x.datos, { nombre: dd.nombre || '', fecha: aFechaEs(dd.fecha), lugar: dd.lugar || '', organizador: dd.organizador || '' });
    const campo = (k, id, rotulo, ayuda) => {
      const inp = el('input', { type: 'text', id, value: x.datos[k], autocomplete: 'off', maxlength: k === 'fecha' ? 20 : 120 });
      inp.addEventListener('input', () => { x.datos[k] = inp.value; actualizarLibro(); });
      return el('div', { class: 'campo' }, el('label', { for: id }, rotulo), inp, ayuda ? el('span', { class: 'nota sin-margen' }, ayuda) : null);
    };
    const hojas = el('ul', { class: 'vals', id: 'libro-hojas' }, x.an.hojas.map((h) => el('li', { class: h.papel === 'otra' || h.papel === 'instrucciones' ? 'avisa' : 'ok' }, `«${h.hoja}»: ${h.texto}.`)));
    // nombres dudosos: una sola lista, con «el resto igual»
    const dudosos = pre.dudosos.map((d) => {
      const sel = el('select', { id: `libro-nombre-${d.clave}` }, [el('option', { value: '' }, 'Elige cómo partirlo'), ...d.opciones.map((o, i) => el('option', { value: String(i) }, textoPartes(o)))]);
      sel.addEventListener('change', () => { if (sel.value === '') delete x.partes[d.clave]; else x.partes[d.clave] = d.opciones[+sel.value].valor; actualizarLibro(); });
      const igual = el('button', { type: 'button', class: 'boton sec', id: `libro-igual-${d.clave}` }, 'El resto igual');
      igual.addEventListener('click', () => {
        if (sel.value === '') return;
        x.partes = LB.restoIgual(pre.dudosos, x.partes, d.clave);
        for (const o of pre.dudosos) { const s2 = $(`#libro-nombre-${o.clave}`), i = x.partes[o.clave] ? o.opciones.findIndex((q) => String(q.valor) === String(x.partes[o.clave])) : -1; if (s2) s2.value = i >= 0 ? String(i) : ''; }
        actualizarLibro();
      });
      return el('div', { class: 'campo' }, el('label', { for: `libro-nombre-${d.clave}` }, `Pareja ${d.num}, jugador ${d.j}: «${d.texto}»`), sel, igual);
    });
    const difs = pre.diferencias.map((f) => {
      const sel = el('select', { id: `libro-dif-${f.clave.replace(':', '-')}` }, [el('option', { value: '' }, 'Elige cuál vale'), el('option', { value: 'a' }, `${f.a.fuente}: «${f.a.valor}»`), el('option', { value: 'b' }, `${f.b.fuente}: «${f.b.valor}»`)]);
      sel.addEventListener('change', () => { if (sel.value === '') delete x.decisiones[f.clave]; else x.decisiones[f.clave] = sel.value; actualizarLibro(); });
      return el('div', { class: 'campo' }, el('label', { for: sel.id }, `Pareja ${f.num}, ${f.rotulo}`), sel);
    });
    poner($('#lectura'), el('div', { class: 'columnas', id: 'libro' },
      el('h3', { class: 'subtitulo' }, 'Así he entendido el libro'),
      el('p', { class: 'nota' }, x.an.plantilla ? 'Es la plantilla oficial para torneos externos: está todo en su sitio. Mira que es lo que esperas y sigue. Esto no se guarda.'
        : 'Es un libro con varias hojas: he unido lo que dice cada una por el número de pareja. Mira que es lo que esperas y sigue; si dos hojas no dicen lo mismo, elige cuál vale. Esto no se guarda.'),
      hojas,
      el('div', { class: 'asignar sep-12' }, campo('nombre', 'libro-nombre', 'Nombre del torneo'), campo('fecha', 'libro-fecha', 'Fecha del torneo', 'Como 12/03/2027.'), campo('lugar', 'libro-lugar', 'Lugar (opcional)'), campo('organizador', 'libro-organizador', 'Organizador (opcional)')),
      dudosos.length ? el('div', { class: 'asignar sep-12', id: 'libro-dudosos' }, el('p', { class: 'nota sin-margen' }, el('b', null, 'Nombres que se pueden partir de varias maneras: '), 'di cuál es el nombre y cuáles los apellidos. Hasta entonces no se publica.'), dudosos) : null,
      difs.length ? el('div', { class: 'asignar sep-12', id: 'libro-difs' }, el('p', { class: 'nota sin-margen' }, el('b', null, 'Las hojas no dicen lo mismo: ')), difs) : null,
      x.an.sinGrupo ? preguntaGrupoB(x) : null,
      el('div', { id: 'libro-vista', 'aria-live': 'polite' }),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'libro-seguir', disabled: true }, 'Seguir con esto'), el('button', { type: 'button', class: 'boton sec', id: 'libro-cancelar' }, 'Cancelar'))));
    $('#libro-seguir').addEventListener('click', () => Espera.tarea('libro', 'Preparando la publicación…', aceptarLibro));
    $('#libro-cancelar').addEventListener('click', cancelarSubida);
    actualizarLibro();
  }
  function actualizarLibro() {
    const x = E.lib;
    if (!x) return;
    x.d = LB.leer(x.an, { archivo: E.orig.nombre, partes: x.partes, decisiones: x.decisiones, grupoB: x.grupoB, datos: { nombre: x.datos.nombre, fecha: aIsoEs(x.datos.fecha), lugar: x.datos.lugar, organizador: x.datos.organizador } });
    const l = x.d.lista, li = (c, t) => el('li', { class: c }, t);
    poner($('#libro-vista'),
      el('p', { class: 'nota sin-margen' }, el('b', null, 'Hay: '), l.hay ? l.hay.replace(/^./, (c) => c.toUpperCase()) + '.' : 'nada que publicar todavía.'),
      el('ul', { class: 'vals', id: 'libro-lista' }, [...l.bloqueos.map((b) => li('bloquea', b.msg)), ...l.avisos.map((a) => li('avisa', a.msg)),
        ...l.faltan.map((f) => li(f.gravedad === 'avisa' ? 'avisa' : 'ok', 'Falta: ' + f.texto.replace(/^./, (c) => c.toLowerCase()) + '.')), ...(l.bloqueos.length || l.avisos.length || l.faltan.length ? [] : [li('ok', 'Todo en orden: no falta nada.')])]),
      listasGrupos(x.d),
      el('p', { class: 'nota', id: 'libro-publicara' }, l.publica));
    $('#libro-seguir').disabled = !!l.bloqueos.length || !x.d.partidas.length;
  }
  async function aceptarLibro() {
    const x = E.lib;
    if (!x || !x.d || !x.d.partidas.length || x.d.lista.bloqueos.length) return;
    E.tipo = 'access';      // desde aquí, igual que el Excel de Access con todas las rondas
    E.lib = null;
    await seguirDetalle({ ...x.d, plantilla: x.an.plantilla });
  }

  /* ---------- «Comprobar el formato»: cómo ha entendido el panel el PDF o el Excel de Access (assets/formato.js) ---------- */
  // Va después de reconocer el archivo (y de «¿Dónde está cada dato?», si hizo falta) y antes de la revisión de siempre. Cada punto sale con lo detectado ya marcado, las
  // opciones frecuentes y «Otro», con una casilla para escribirlo a mano (siempre como texto). Nada de esto se guarda: la próxima subida se pregunta otra vez.
  const OP = (v, t) => ({ v, t });
  function puntosDe(o, ctx) {
    const txt = (id, et, leer, poner, extra) => Object.assign({ id, et, leer, poner, max: FM.MAX_OTRO }, extra);
    const P = [
      { id: 'miles', t: 'Separador de miles', ops: [OP('punto', 'Punto (1.994)'), OP('coma', 'Coma (1,994)'), OP('espacio', 'Espacio (1 994)'), OP('ninguno', 'Ninguno (1994)')], leer: (f) => f.miles.v, poner: (f, v) => { f.miles.v = v; },
        otros: [txt('txt', 'Otro separador de miles', (f) => f.miles.txt, (f, v) => { f.miles.txt = v; })] },
      { id: 'fecha', t: 'Fecha del torneo', ops: [OP('dma', 'Día/mes/año (28/11/2026)'), OP('mda', 'Mes/día/año (11/28/2026)'), OP('amd', 'Año-mes-día (2026-11-28)')], leer: (f) => f.fecha.v, poner: (f, v) => { f.fecha.v = v; },
        otros: [txt('txt', 'Otra forma de escribir la fecha', (f) => f.fecha.txt, (f, v) => { f.fecha.txt = v; }, { ph: 'dd.mm.aa' })] },
      o.hayGrupo ? { id: 'grupos', t: 'Grupos', ops: [OP('ab', 'A y B'), OP('12', '1 y 2')], leer: (f) => f.grupos.v, poner: (f, v) => { f.grupos.v = v; },
        otros: [txt('a', 'Valor del grupo A', (f) => f.grupos.a, (f, v) => { f.grupos.a = v; }, { ph: 'A' }), txt('b', 'Valor del grupo B', (f) => f.grupos.b, (f, v) => { f.grupos.b = v; }, { ph: 'B' })] }
        : { id: 'grupos', t: 'Grupos', ops: [OP('titulos', 'Títulos «Grupo A» y «Grupo B»'), OP('uno', 'Un solo grupo')], leer: (f) => f.grupos.v, poner: (f, v) => { f.grupos.v = v; }, otros: null },
    ];
    if (!o.porSeparado) P.push({ id: 'sep', t: 'Jugadores: lo que separa a los dos', n: 'jug', ops: [OP('guion', 'Guion « - »'), OP('barra', 'Barra « / »'), OP('y', 'La letra « y »')], leer: (f) => f.jugadores.sep, poner: (f, v) => { f.jugadores.sep = v; },
      otros: [txt('txt', 'Otro separador entre los dos jugadores', (f) => f.jugadores.sepTxt, (f, v) => { f.jugadores.sepTxt = v; })] });
    P.push({ id: 'orden', t: 'Jugadores: cómo está escrito el nombre', n: 'jug', ops: ctx && ctx.detalle ? [OP('n12', 'Nombre Apellido1 Apellido2'), OP('apn', 'Apellido1 Apellido2, Nombre'), OP('a12n', 'Apellido1 Apellido2 Nombre')] : [OP('nap', 'Nombre Apellidos'), OP('apn', 'Apellidos, Nombre')], leer: (f) => f.jugadores.orden,
      poner: (f, v) => { f.jugadores.orden = v; }, ayuda: 'Sirve para buscar al jugador en el ranking.', otros: [txt('txt', 'Un nombre tal como sale en el archivo', (f) => f.jugadores.ordenTxt, (f, v) => { f.jugadores.ordenTxt = v; }, { ph: 'PÉREZ GARCÍA Ana' })] });
    if (o.excel) P.push({ id: 'licencias', t: 'Licencias', ops: [OP('a', '46/0921'), OP('b', '460921'), OP('c', '921'), OP('no', 'No trae')], leer: (f) => f.licencias.v, poner: (f, v) => { f.licencias.v = v; },
      otros: [txt('txt', 'Una licencia tal como sale en el archivo', (f) => f.licencias.txt, (f, v) => { f.licencias.txt = v; }, { ph: '46/0921' })] });
    P.push({ id: 'descanso', t: 'Descanso', ops: [OP('xxx', 'XXX XXX - ZZZ ZZZ'), OP('descanso', 'DESCANSO'), OP('vacia', 'Fila vacía'), OP('ninguno', 'No hay descanso')], leer: (f) => f.descanso.v, poner: (f, v) => { f.descanso.v = v; },
      ayuda: 'Cuenta como una pareja más, es la última del grupo A y no puntúa.', otros: [txt('txt', 'Texto que marca el descanso', (f) => f.descanso.txt, (f, v) => { f.descanso.txt = v; }, { ph: 'Bye' })] });
    // Con varios archivos la pregunta va después, en la lista de partidas (una sola vez, y solo afecta a la más alta).
    if (!(ctx && ctx.lote)) P.push({ id: 'final', t: '¿Es la clasificación final?', ops: [OP('si', 'Sí, es la final'), OP('no', 'No, es intermedia')], leer: (f) => (f.final ? 'si' : 'no'), poner: (f, v) => { f.final = v === 'si'; },
      ayuda: ctx && ctx.k ? `El archivo llega hasta la partida ${ctx.k}.${ctx.ult > ctx.k ? ` Ya está publicada la partida ${ctx.ult}: esta se publica como intermedia, diga lo que diga esta casilla.` : ''}` : null, otros: null });
    P.push({ id: 'retiradas', t: 'Retiradas y abandonos', ops: [OP('no', 'El archivo no los marca'), OP('asterisco', 'Los marca con «*»'), OP('pr', 'Los marca con «(R)»'), OP('r', 'Los marca con «R»'), OP('ret', 'Los marca con «Ret.»')],
      leer: (f) => f.retiradas.v, poner: (f, v) => { f.retiradas.v = v; }, ayuda: 'Se busca junto al nombre de los jugadores.', otros: [txt('txt', 'Otra marca de retirada', (f) => f.retiradas.txt, (f, v) => { f.retiradas.txt = v; }, { ph: '[baja]' })], conLista: true });
    return ctx && ctx.detalle ? P.filter((p) => p.id === 'orden') : P;      // el Excel de detalles solo pregunta por los nombres: lo demás no hace falta
  }
  const CASOS_RET = [['10', 'Se retiró la pareja por causa mayor o avisando (caso 10)'], ['9', 'Abandonaron los dos, o se retiró la pareja entera sin avisar (caso 9)'], ['9J1', 'Abandonó o fue expulsado el jugador 1 (caso 9J1)'],
    ['9J2', 'Abandonó o fue expulsado el jugador 2 (caso 9J2)'], ['E', 'Jugó otra persona en su lugar y el titular sigue (caso E)']];
  function pedirFormato(o, ctx) {
    const f = FM.detectar(o);
    if (ctx && ctx.detalle && f.jugadores.orden === 'nap') f.jugadores.orden = 'n12';      // sin comas, lo más corriente: «Nombre Apellido1 Apellido2» (ya marcado, la mesa lo confirma o lo cambia)
    if (ctx && ctx.ult > ctx.k) f.final = false;      // ya hay publicada una partida posterior: viene marcada «No»
    E.modo = 'formato';
    E.fmt = { o, f, a: null, puntos: [], clave: '' };
    const puntos = puntosDe(o, ctx);
    let num = 0, numJug = 0;
    const campos = puntos.map((p) => {
      p.numero = p.n === 'jug' ? (numJug = numJug || ++num) : ++num;
      const nombre = `f-${p.id}`, otros = p.otros && p.otros.map((q) => {
        const inp = el('input', { type: 'text', id: `${nombre}-${q.id}`, maxlength: q.max, autocomplete: 'off', placeholder: q.ph || '', 'aria-label': q.et, value: q.leer(f) || '' });
        inp.addEventListener('input', () => { q.poner(f, inp.value); if (p.leer(f) !== 'otro') { p.poner(f, 'otro'); const r = $(`#${nombre}-otro`); if (r) r.checked = true; } actualizarFormato(); });
        return inp;
      });
      const radio = (v, t, hijos) => {
        const r = el('input', { type: 'radio', name: nombre, id: `${nombre}-${v}`, value: v });
        r.checked = p.leer(f) === v;
        r.addEventListener('change', () => { if (r.checked) { p.poner(f, v); actualizarFormato(); } });
        return el('div', { class: 'op-f' }, el('label', { for: `${nombre}-${v}` }, r, ' ', t), hijos || null);
      };
      const ops = p.ops.map((x) => radio(x.v, x.t)), aviso = el('p', { class: 'aviso-otro', id: `${nombre}-aviso`, 'aria-live': 'polite' });
      if (otros) ops.push(radio('otro', 'Otro', otros));
      const extra = p.id === 'fecha' ? el('p', { class: 'fecha-letra', id: 'f-fecha-letra', 'aria-live': 'polite' }) : null;
      const lista = p.conLista ? el('div', { class: 'retiradas', id: 'f-retiradas-lista' }) : null;
      return el('fieldset', { class: 'punto', id: nombre }, el('legend', null, `${p.numero}. ${p.t}`), p.ayuda ? el('p', { class: 'nota sin-margen' }, p.ayuda) : null, el('div', { class: 'ops-f' }, ops), aviso, extra, lista);
    });
    poner($('#lectura'), el('div', { class: 'formato', id: 'formato' },
      el('h3', { class: 'subtitulo' }, 'Comprobar el formato'),
      el('p', { class: 'nota' }, (ctx && ctx.lote ? `Así he entendido los ${ctx.n} archivos (me fijo en el de la partida ${ctx.k}, el más completo; el mismo formato vale para todos).` : (ctx && ctx.detalle ? 'No sé con seguridad cómo están escritos los nombres de los jugadores (no todos llevan coma). Elige cómo, mirando las filas de muestra: se aplica a todas las parejas.' : `Así he entendido ${o.tipo === 'pdf' ? 'el PDF' : 'el Excel'}.`))
        + ' Mira cada punto y cámbialo si no es así. Esto no se guarda: la próxima vez se pregunta otra vez.'),
      campos,
      el('h4', { class: 'subtitulo' }, 'Las tres primeras filas'),
      el('p', { class: 'nota sin-margen' }, el('b', null, 'Así vienen en el archivo'), ':'), el('div', { class: 'tabla-caja sep-12', id: 'formato-crudo' }),
      el('p', { class: 'nota sin-margen sep-12' }, el('b', null, 'Así se leerán'), ':'), el('div', { class: 'tabla-caja sep-12', id: 'formato-leida' }),
      el('p', { class: 'nota caja sep-12', id: 'formato-resumen', 'aria-live': 'polite' }),
      el('ul', { class: 'vals', id: 'formato-fallos', 'aria-live': 'polite' }),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'formato-seguir', disabled: true }, 'Está bien, seguir'))));
    E.fmt.puntos = puntos;
    $('#formato-seguir').addEventListener('click', () => Espera.tarea('formato', 'Comprobando lo que ya está publicado…', aceptarFormato));
    actualizarFormato();
  }
  const celda = (v) => el('td', null, v === '' || v === null || v === undefined ? '' : String(v));
  function actualizarFormato() {
    const c = E.fmt;
    if (!c) return;
    const a = c.a = FM.analizar(c.o, c.f);
    for (const p of c.puntos) {
      const t = a.otros[p.id], e = $(`#f-${p.id}-aviso`);
      if (e) { e.textContent = t || ''; e.className = 'aviso-otro' + (t && /^No encuentro|^Escribe|^No sé|^Falta/.test(t) ? ' mal' : ''); }
      for (const r of document.querySelectorAll(`input[name="f-${p.id}"]`)) r.checked = r.value === p.leer(c.f);
    }
    const fl = $('#f-fecha-letra'); if (fl) fl.textContent = a.fechaLetra ? `La fecha es el ${a.fechaLetra}.` : '';
    pintarRetiradas(a);
    // lo que trae el archivo y cómo se leerá
    poner($('#formato-crudo'), el('table', { class: 'cols-tabla', id: 'formato-crudo-tabla' }, el('caption', { class: 'solo-lector' }, 'Las tres primeras filas del archivo, tal como vienen'),
      a.crudo.titulos ? el('thead', null, el('tr', null, a.crudo.titulos.map(th))) : el('thead', null, el('tr', null, th('Línea del PDF'))),
      el('tbody', null, a.crudo.filas.map((f) => el('tr', null, f.map(celda))))));
    const excel = c.o.excel;
    const cols = ['Grupo', 'Nº', 'Jugador 1', 'Jugador 2', ...(excel ? ['Licencias'] : []), 'Gan.', 'Per.', 'Dif.', 'A favor', 'En contra', 'Nota'];
    const nota = (m) => (m.etiqueta === 'descanso' ? 'Descanso' : m.etiqueta === 'marcada' ? 'Retirada' : '');
    poner($('#formato-leida'), el('table', { class: 'cols-tabla', id: 'formato-leida-tabla' }, el('caption', { class: 'solo-lector' }, 'Las tres primeras filas leídas con este formato'), el('thead', null, el('tr', null, cols.map(th))),
      el('tbody', null, a.muestra.map((m) => (m.malo ? el('tr', { class: 'mala' }, el('td', { colspan: cols.length }, `No se ha podido leer (${m.ref}): ${m.malo}.`))
        : el('tr', null, [m.grupo, m.num, m.jugadores[0] || '', m.jugadores[1] || '', ...(excel ? [(m.lics || []).map((l) => (l === null || l === undefined ? '' : l)).join(' / ')] : []), m.pg, m.pp, m.dif, m.pf, m.pc, nota(m)].map(celda)))))));
    $('#formato-resumen').textContent = a.resumen ? `Resumen: ${a.resumen}.` : 'Todavía no he podido leer ninguna pareja con este formato.';
    poner($('#formato-fallos'), [...a.fallos.map((m) => el('li', { class: 'bloquea' }, m)), ...a.avisos.map((m) => el('li', { class: 'avisa' }, m)), a.fallos.length ? null : el('li', { class: 'ok' }, 'El archivo se lee bien con este formato.')]);
    $('#formato-seguir').disabled = a.fallos.length > 0 || !a.r;
  }
  // Lo que pasó con cada pareja marcada como retirada: se pregunta una vez por pareja y se repinta solo cuando cambia quiénes son.
  function pintarRetiradas(a) {
    if (!$('#f-retiradas-lista')) return;
    const c = E.fmt, cont = $('#f-retiradas-lista'), clave = a.marcadas.map((m) => m.num).join(',') + '|' + c.f.retiradas.v;
    if (clave === c.clave) return;
    c.clave = clave;
    const casos = c.f.retiradas.casos = c.f.retiradas.casos || {};
    if (!a.marcadas.length) { poner(cont, c.f.retiradas.v !== 'no' ? el('p', { class: 'nota sin-margen' }, 'No hay ninguna pareja con esa marca.') : null); return; }
    poner(cont, el('p', { class: 'nota sin-margen' }, el('b', null, a.marcadas.length === 1 ? 'Hay una pareja marcada.' : `Hay ${a.marcadas.length} parejas marcadas.`), ' Dime qué pasó con cada una.'), a.marcadas.map((m) => {
      const caso = casos[m.num] = casos[m.num] || { caso: '' }, id = `f-ret-${m.num}`, campos = el('div', { class: 'campos-ret' });
      const campo = (k, rotulo, extra) => { const inp = el('input', { type: 'text', id: `${id}-${k}`, maxlength: 60, autocomplete: 'off', value: caso[k] || '' }); inp.addEventListener('input', () => { caso[k] = inp.value; actualizarFormato(); }); return el('div', { class: 'campo' }, el('label', { for: `${id}-${k}` }, rotulo), inp, extra || null); };
      const pintarCampos = () => {
        if (caso.caso === '9' || caso.caso === '10') { if (!caso.desde && m.sugerida) caso.desde = String(m.sugerida); poner(campos, campo('desde', 'Desde qué partida ya no jugó', el('span', { class: 'nota sin-margen' }, `Ha jugado ${m.pg + m.pp}.`))); }
        else if (caso.caso === 'E') {
          const quien = el('select', { id: `${id}-quien`, 'aria-label': 'A quién sustituyó' }, el('option', { value: '' }, 'Elige…'), el('option', { value: '1' }, `Jugador 1 (${m.jugadores[0]})`), el('option', { value: '2' }, `Jugador 2 (${m.jugadores[1]})`));
          quien.value = caso.quien || '';
          quien.addEventListener('change', () => { caso.quien = quien.value; actualizarFormato(); });
          poner(campos, campo('nombre', 'Nombre de quien jugó en su lugar'), el('div', { class: 'campo' }, el('label', { for: `${id}-quien` }, 'A quién sustituyó'), quien), campo('partidas', 'Cuántas partidas jugó el sustituto'), campo('lic', 'Su licencia (un número o NO)'));
        } else poner(campos);
      };
      const sel = el('select', { id, 'aria-label': `Qué pasó con la pareja ${m.num}` }, el('option', { value: '' }, 'Elige qué pasó…'), CASOS_RET.map(([v, t]) => el('option', { value: v }, t)));
      sel.value = caso.caso || '';
      sel.addEventListener('change', () => { caso.caso = sel.value; pintarCampos(); actualizarFormato(); });
      pintarCampos();
      return el('div', { class: 'retirada' }, el('p', { class: 'nota sin-margen' }, el('b', null, `Pareja ${m.num}`), ` (grupo ${m.grupo}): ${m.jugadores.join(' - ')}.`), el('div', { class: 'campo' }, el('label', { for: id }, '¿Qué pasó?'), sel), campos);
    }));
  }
  async function aceptarFormato() {
    const c = E.fmt, a = c && c.a;
    if (!a || !a.r || a.fallos.length) return;
    if (E.lote) { await aceptarFormatoLote(c); return; }
    if (c.o.detalle) { E.fmt = null; E.tipo = 'access'; await seguirDetalle(DA.leer(E.detalleLibro, XLSX, { archivo: E.orig.nombre, fmt: c.f })); return; }
    E.tipo = c.o.destino;
    E.fmt = null;
    E.destListo = null;                                           // lo publicado se vuelve a leer al revisar: pasó tiempo desde que se preguntó el formato
    await revisarResumen(null, a.r);
  }

  /* ---------- las partidas de un torneo de organizador: lo que ya está publicado y varios archivos a la vez ---------- */
  // Cada archivo del organizador es la clasificación acumulada hasta una partida; el número no viene en el archivo: es el de ganadas + perdidas (r.datos.partidas).
  const numPartida = (rs) => { const n = Number(rs && rs.datos.partidas); return Number.isInteger(n) && n >= 1 ? n : null; };
  // Lectura con el formato que parece tener el archivo (sin preguntar): { rs, k, id }. rs null si no se lee.
  function lecturaPrevia(r) {
    let rs = null;
    try { rs = r.tipo === 'hoja' ? RS.leer(r.wb) : FM.analizar(r.o, FM.detectar(r.o)).r; } catch (e) { rs = null; }
    return { rs, k: rs ? numPartida(rs) : null, id: rs ? RS.identificador(rs.datos) : null };
  }
  // Índices, destino por defecto (la web si el torneo ya está en ella; si no, borradores) y lo que hay publicado de ese torneo en ese destino.
  async function cargarDestino(id, ks) {
    if (E.destListo !== id) {
      const web = await M.leer('web', 'datos/indice.json'); E.indices.web = web ? web.json : null;
      E.acceso.borr = await M.acceso('borr');
      if (E.acceso.borr.ok) { const b = await M.leer('borr', 'datos/indice.json'); E.indices.borr = b ? b.json : null; }
      E.dest = enWeb(id) ? 'web' : E.acceso.borr.ok ? 'borr' : null;
      E.destListo = id;
    }
    E.pubRs = E.dest ? await estadoPublicado(id, E.dest, ks) : sinPub0;
  }
  const ultimaPublicada = (id) => Math.max(0, ...publicadas(E.pubRs || sinPub0, id).keys());
  // Un solo archivo de Access o PDF: antes de preguntar el formato se mira qué hay publicado, para decir hasta qué partida llega y marcar «No» si ya hay una posterior.
  async function formatoDeUno(r) {
    const pre = lecturaPrevia(r);
    let ctx = null;
    if (pre.rs && pre.id && pre.k) {
      try { await cargarDestino(pre.id, [pre.k]); ctx = { k: pre.k, ult: ultimaPublicada(pre.id) }; }
      catch (e) { if (siCaduco(e)) return; E.destListo = null; ctx = { k: pre.k, ult: 0 }; }       // sin saber lo publicado: la revisión de después lo vuelve a intentar y lo dice
    }
    pedirFormato(r.o, ctx);
  }
  const MAX_LOTE = 16;
  const TXT_TIPO = { imagen: 'es una imagen (súbela sola)', detalle: 'es el Excel de Access con todas las partidas (súbelo solo: ya trae todas)', campeonato: 'es un Excel de campeonato', ranking: 'es el Excel del ranking', columnas: 'parece una clasificación, pero sus columnas no son las que conozco (súbela sola y di dónde está cada dato)', otro: 'no es un archivo que la mesa publique', error: 'no se ha podido leer' };
  const NOMBRE_VARIOS = { access: 'Excel de Access', pdf: 'PDF', hoja: 'Hoja de resumen' };
  function bloquearLote(razones) {
    Object.assign(E, { modo: null, lote: null, items: null, fmt: null });
    for (const id of ['#paso-revision', '#paso-publicar']) $(id).hidden = true;
    poner($('#lectura'), el('div', { id: 'lote-bloqueo' }, el('p', { class: 'nota caja' }, el('b', null, 'No se publica nada. '), razones.length > 1 ? 'Hay varios problemas:' : 'El problema:'),
      el('ul', { class: 'vals' }, razones.map((t) => el('li', { class: 'bloquea' }, t))), el('p', { class: 'nota' }, 'Elige otra vez los archivos, todos de una misma clasificación de un organizador.')));
  }
  // Lo que impide publicar el lote entero: torneos distintos o dos archivos de la misma partida.
  function comprobarLote(items) {
    const out = [], listos = items.filter((i) => i.rs);
    const ids = new Map();
    for (const i of listos) { const id = RS.identificador(i.rs.datos); if (!ids.has(id)) ids.set(id, []); ids.get(id).push(i); }
    if (ids.size > 1) out.push('Los archivos son de torneos distintos (el nombre o la fecha no coinciden): ' + [...ids.values()].map((g) => `«${g[0].rs.datos.nombre || 'sin nombre'}»${g[0].rs.datos.fecha ? ' del ' + aFechaEs(g[0].rs.datos.fecha) : ''} (${g.map((i) => i.nombre).join(', ')})`).join('; ') + '. Sube juntos solo los de un mismo torneo.');
    const ks = new Map();
    for (const i of listos) if (i.k) { if (!ks.has(i.k)) ks.set(i.k, []); ks.get(i.k).push(i); }
    for (const [k, g] of ks) if (g.length > 1) out.push(`${enumerar(g.map((i) => i.nombre))} son de la misma partida, la ${k}. Cada partida solo puede venir en un archivo.`);
    return out;
  }
  // Ordena por número de partida (no por el nombre ni por el orden en que se eligieron) y da a cada uno su clave.
  function ordenarLote(items) {
    items.sort((a, b) => (a.k || 1e9) - (b.k || 1e9) || a.nombre.localeCompare(b.nombre));
    items.forEach((i, n) => { i.key = i.k ? String(i.k) : 'x' + n; });
    return items;
  }
  const masAlto = (items) => items.filter((i) => i.rs && i.k).slice(-1)[0] || items[0];
  async function leerLote(fs, aviso) {
    if (fs.length > MAX_LOTE) { aviso(`Has elegido ${fs.length} archivos y el máximo son ${MAX_LOTE}: una partida por archivo.`); return; }
    for (const f of fs) if (f.size > MAX_BYTES) { aviso(`«${f.name}» pesa ${Math.round(f.size / 1048576)} MB y es demasiado grande (el máximo son ${MAX_BYTES / 1048576} MB).`); return; }
    if (!M.token.obtener()) { aviso('Primero pega el token de GitHub en el paso 1.'); return; }
    poner($('#lectura'), el('p', { class: 'nota' }, `Mirando qué son los ${fs.length} archivos…`));
    try { E.prog = await M.acceso('prog'); } catch (e) { if (siCaduco(e)) return; E.prog = { ok: false }; }
    const items = [];
    for (const f of fs) {
      const bytes = new Uint8Array(await f.arrayBuffer()), r = await reconocer(bytes);
      items.push({ nombre: f.name, bytes, tipo: r.tipo, o: r.o, wb: r.wb, motivo: r.motivo, fallos: [], rs: null, k: null });
    }
    const buenos = ['access', 'pdf', 'hoja'], tipos = [...new Set(items.map((i) => i.tipo))];
    const razones = items.filter((i) => !buenos.includes(i.tipo)).map((i) => `«${i.nombre}» ${TXT_TIPO[i.tipo] || TXT_TIPO.otro}${i.tipo === 'error' && i.motivo ? ': ' + i.motivo : ''}.`);
    if (!razones.length && tipos.length > 1) razones.push(`Hay archivos de distinto tipo (${tipos.map((t) => NOMBRE_VARIOS[t]).join(' y ')}). Sube juntos solo archivos del mismo tipo.`);
    if (razones.length) { bloquearLote(razones); return; }
    for (const i of items) {
      const p = lecturaPrevia(i);
      i.rs = p.rs; i.k = p.k;
      if (!p.rs) i.fallos.push('No se ha podido leer con el formato que parece tener.'); else if (!p.k) i.fallos.push('No he podido deducir el número de partida de este archivo.');
    }
    const globales = comprobarLote(items);
    if (globales.length) { bloquearLote(globales); return; }
    ordenarLote(items);
    E.lote = { items };
    E.tipo = items[0].tipo;
    const ref = masAlto(items);
    if (E.tipo === 'hoja') { await revisarResumen(null, ref.rs, items); return; }
    let ult = 0;
    try { await cargarDestino(RS.identificador(ref.rs.datos), items.map((i) => i.k).filter(Boolean)); ult = ultimaPublicada(RS.identificador(ref.rs.datos)); } catch (e) { if (siCaduco(e)) return; E.destListo = null; }
    pedirFormato(ref.o, { lote: true, n: items.length, k: ref.k, ult });
  }
  // «Está bien, seguir» del formato de un lote: se lee cada archivo con el formato confirmado y lo que no encaja se dice en su fila.
  async function aceptarFormatoLote(c) {
    const items = E.lote.items;
    E.tipo = c.o.destino; E.fmt = null;
    for (const it of items) {
      const a = FM.analizar(it.o, c.f);
      const vacia = !a.r || !(a.r.grupos && ((a.r.grupos.A || []).length + (a.r.grupos.B || []).length));      // ni una pareja leída: este archivo no encaja con el formato y no cuenta como un torneo aparte
      it.rs = vacia ? null : a.r; it.k = it.rs ? numPartida(a.r) : null; it.fallos = [...a.fallos];
      if (vacia && !it.fallos.length) it.fallos.push('No se ha podido leer con este formato.');
      else if (it.rs && !it.k) it.fallos.push('No he podido deducir el número de partida de este archivo.');
    }
    const globales = comprobarLote(items);
    if (globales.length) { bloquearLote(globales); return; }
    ordenarLote(items);
    await revisarResumen(null, masAlto(items).rs, items);
  }

  /* ---------- la copia del original en programas-domino ---------- */
  const motivoSinCopia = () => (!E.prog || !E.prog.ok ? 'el token no llega a programas-domino (hay que añadirlo en «Repository access»).'
    : !E.prog.push ? 'el token solo puede leer programas-domino (falta «Contents: Read and write»).'
      : !(copiasVarias() ? E.items.every((i) => AR.nombreValido(i.copia)) : AR.nombreValido(E.orig.nombre)) ? 'el nombre del archivo no vale (más de 100 letras, o lleva barras, dos puntos, comillas, «?», «#» o «%», o empieza por un punto).' : '');
  // Monta los campos de la copia. `guardar`: el archivo no se publica, solo se guarda, y hay que elegir categoría y escribir qué es.
  async function montarCopia(guardar, propuesta, sugerida) {
    const c = E.copia = { motivo: motivoSinCopia(), categoria: guardar ? (sugerida ? sugerida.categoria : '') : CARPETA_COPIA[E.tipo], existe: false, guardar };
    const nota = el('p', { class: 'nota sin-margen', id: 'copia-nota', 'aria-live': 'polite' });
    const desc = el('textarea', { id: 'subir-desc', rows: 2, maxlength: 200, autocomplete: 'off' }, AR.limpiarDescripcion(sugerida ? sugerida.descripcion : propuesta || '').slice(0, 200));
    const cat = el('select', { id: 'subir-cat' }, [el('option', { value: '' }, 'Elige una categoría'), ...AR.CATEGORIAS_SUBIR.map((x) => el('option', { value: x }, x))]);
    const pisar = el('input', { type: 'checkbox', id: 'subir-pisar' });
    const cajaPisar = el('label', { class: 'casilla-pisar', id: 'subir-pisar-caja', hidden: true }, pisar, el('span', null, 'Ya hay un archivo con ese nombre en esa categoría: sustituirlo'));
    const aviso = () => {
      const ruta = c.categoria ? M.rutaCopia(c.categoria, E.orig.nombre) : '';
      nota.className = 'nota sin-margen' + (c.motivo ? ' caja' : '');
      nota.textContent = c.motivo ? (guardar ? 'No se puede guardar: ' : 'No se guardará copia del original: ') + c.motivo
        : guardar ? (c.categoria ? `Se guarda en programas-domino (privado), en entregables/${ruta}.` : '')
          : copiasVarias() ? `Se guarda una copia de cada original en programas-domino (privado), en entregables/${ruta.replace(/[^/]+$/, '')}, con la partida en el nombre.`
            : `Se guarda una copia del original en programas-domino (privado), en entregables/${ruta}.` + (c.existe ? ' Sustituye a la que ya hay.' : '');
      cajaPisar.hidden = !(guardar && c.existe);
      actualizarBoton();
    };
    if (sugerida) cat.value = sugerida.categoria;
    c.aviso = aviso; c.campos = { desc, cat, pisar };
    const buscar = async () => {
      c.existe = false;
      if (c.categoria && !c.motivo) { try { c.existe = !!(await M.shaEntregable(M.rutaCopia(c.categoria, E.orig.nombre))); } catch (e) { if (siCaduco(e)) return; } }
      aviso();
    };
    desc.addEventListener('input', actualizarBoton); pisar.addEventListener('change', actualizarBoton);
    cat.addEventListener('change', () => { c.categoria = cat.value; c.existe = false; pisar.checked = false; aviso(); buscar(); });
    poner($('#copia'), nota,
      !c.motivo || guardar ? el('label', { for: 'subir-desc', class: 'etiqueta-campo' }, guardar ? 'Qué es (obligatorio)' : 'Descripción de la copia (se puede cambiar)') : null, !c.motivo || guardar ? desc : null,
      guardar && !c.motivo ? [el('label', { for: 'subir-cat', class: 'etiqueta-campo' }, 'Categoría (obligatoria)'), cat, cajaPisar] : null,
      guardar && !c.motivo && sugerida ? el('p', { class: 'nota sin-margen', id: 'sugerido' }, 'Categoría y descripción sugeridas por la mesa, a partir de lo que lleva el archivo. Cámbialas si no es así.') : null);
    await buscar();
  }
  // ¿Se puede hacer la copia (o el guardado) tal como está el formulario? Devuelve el motivo de que no, o ''.
  function faltaDeCopia() {
    const c = E.copia;
    if (!c) return '';
    if (c.guardar) {
      if (c.motivo) return c.motivo;
      if (!AR.CATEGORIAS_SUBIR.includes(c.categoria)) return 'Elige la categoría del archivo: es obligatoria.';
      if (!AR.descripcionValida(c.campos.desc.value)) return 'Escribe qué es el archivo: la descripción es obligatoria.';
      if (c.existe && !c.campos.pisar.checked) return 'Ya hay un archivo con ese nombre en esa categoría. Marca la casilla si quieres sustituirlo.';
      return '';
    }
    return !c.motivo && !AR.descripcionValida(c.campos.desc.value) ? 'Escribe una descripción para la copia del original.' : '';
  }
  // Con varios archivos del organizador: una copia por cada partida marcada, con la partida en el nombre (así una no sustituye a la de otra aunque se llamen igual).
  const copiasVarias = () => E.modo === 'resumen' && !!E.items && E.items.length > 1 && !E.unaCopia;
  const hayCopia = () => !!E.copia && !E.copia.motivo && !!E.copia.categoria;
  function pasosCopia() {
    if (!hayCopia()) return { pasos: [], ruta: '' };
    if (!copiasVarias()) return M.planCopia(E.orig.bytes, E.orig.nombre, E.copia.categoria, E.copia.campos.desc.value);
    const base = AR.limpiarDescripcion(E.copia.campos.desc.value).replace(/\.$/, '');
    const planes = itemsSel().map((i) => M.planCopia(i.bytes, i.copia, E.copia.categoria, `${base}, partida ${i.k}.`.slice(0, 200)));
    return { pasos: planes.flatMap((x) => x.pasos), ruta: planes.map((x) => x.ruta).join(', ') };
  }
  const conCopia = (final) => (!hayCopia() ? final : copiasVarias() ? `${final} Copia de cada original guardada en programas-domino (entregables/${M.rutaCopia(E.copia.categoria, 'x').replace(/[^/]+$/, '')}).`
    : `${final} Copia del original guardada en programas-domino (entregables/${M.rutaCopia(E.copia.categoria, E.orig.nombre)}).`);
  // El nombre de la copia lleva la partida: «clasificacion.xlsx» de la partida 3 → «clasificacion_partida-03.xlsx».
  function nombreCopia(nombre, k) {
    if (!Number.isInteger(k) || k < 1) return nombre;
    const m = /^(.*?)(\.[A-Za-z0-9]{1,5})?$/.exec(nombre), ext = m[2] || '', suf = `_partida-${String(k).padStart(2, '0')}`;
    return m[1].slice(0, Math.max(1, 100 - ext.length - suf.length)).replace(/\s+$/, '') + suf + ext;
  }
  const propuestaDe = (que) => `${que} de «${E.titulo || E.orig.nombre}».`;

  // La frase de antes de actuar: qué ha reconocido y qué va a hacer.
  const QUE = { equipos: () => 'un Excel del campeonato por equipos', campeonato: () => `un Excel de campeonato ${({ sp: 'del Súper Prestigio', parejas: 'de parejas', individual: 'individual' })[E.json.torneo.tipo] || ''}`.trim(), ranking: () => 'el Excel del ranking', hoja: () => 'la Hoja de resumen de un organizador',
    access: () => 'el Excel de Access (el que exporta la clasificación)', pdf: () => 'el PDF «Clasificación Partida»' };
  function frase() {
    const c = E.copia, bloque = ['hoja', 'access', 'pdf'].includes(E.tipo) && !(E.rkp && E.rkp.estado === 'listo'), hayCopia = c && !c.motivo && c.categoria;
    const que = copiasVarias() ? `${E.items.length} archivos: ${QUE[E.tipo]()} de «${E.titulo}», partidas ${enumerar(E.items.filter((i) => i.k).map((i) => i.k))}`
      : E.titulo ? `${QUE[E.tipo]()}: «${E.titulo}»` : QUE[E.tipo]();
    const hace = E.dest === 'web' ? 'Voy a publicarlo en la web, cifrado' : E.dest === 'borr' ? 'Voy a guardarlo como borrador (privado)' : 'Elige abajo dónde guardarlo';
    const dest = hayCopia ? M.rutaCopia(c.categoria, E.orig.nombre).replace(/[^/]+$/, '') : '';
    return `He reconocido ${que}. ${hace}${hayCopia ? ` y a guardar una copia del original en programas-domino (entregables/${dest})` : ''}${bloque ? ' y a dejar listo el bloque para copiar al ranking' : ''}.`
      + (c && c.motivo ? ` No guardaré copia del original: ${c.motivo}` : '');
  }
  const pintarFrase = (extra) => poner($('#lectura'), el('p', { class: 'nota' }, frase() + (extra ? ' ' + extra : '')));

  // Archivos de siempre (estandarizados): si se reconocen por lo que llevan dentro (o, en último caso, por su nombre), la categoría y la descripción salen puestas
  // como sugeridas. Siempre se pueden cambiar. Devuelve { categoria, descripcion } o null.
  function sugerir() {
    const nombre = E.orig.nombre, n = nombre.toLowerCase(), hojas = E.hojas || [], tiene = (...hs) => hs.every((h) => hojas.includes(h));
    const cabeza = esZip(E.orig.bytes) || esPdfBytes(E.orig.bytes) ? '' : new TextDecoder().decode(E.orig.bytes.subarray(0, 20000));
    if (CARPETA_COPIA[E.tipo]) {   // un archivo de un tipo conocido pero con errores
      const vacia = E.tipo === 'hoja' && E.rs && !E.rs.grupos.A.length && !E.rs.grupos.B.length;
      return vacia ? { categoria: 'Ranking FVD', descripcion: 'Hoja de resumen vacía, para los organizadores que no usan nuestro programa.' }
        : { categoria: CARPETA_COPIA[E.tipo], descripcion: `${NOMBRE_TIPO[E.tipo]}${E.titulo ? ` de «${E.titulo}»` : ''} con errores: no se publicó.` };
    }
    if (tiene('Jugadores', 'Licencias') && !tiene('WEB')) return { categoria: 'Ranking FVD', descripcion: 'Excel del ranking, sin la hoja para la web.' };
    if (tiene('INICIO', 'PAREJAS') && !tiene('WEB')) return { categoria: 'Programas de campeonato', descripcion: tiene('SUSTITUCIONES') ? 'Programa del Súper Prestigio, sin la hoja para la web.' : 'Programa de parejas, sin la hoja para la web.' };
    if (/Leer un campeonato para el ranking/.test(cabeza)) return { categoria: 'Ranking FVD', descripcion: 'Página que lee un campeonato y deja listo el bloque para el ranking.' };
    if (/^(manual|gu[ií]a)/.test(n)) return { categoria: 'Manuales y guías', descripcion: `Manual o guía: ${nombre.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')}.` };
    if (/normativa/.test(n)) return { categoria: 'Manuales y guías', descripcion: 'Normativa del campeonato.' };
    if (/ranking/.test(n) && /\.pdf$/.test(n)) return { categoria: 'Rankings publicados', descripcion: 'PDF del ranking.' };
    return null;
  }

  // Lo que no se publica (otro archivo, uno que no se reconoce o uno con errores): solo se guarda, con categoría y descripción obligatorias.
  async function ofrecerGuardar(motivo) {
    if (E.archivo && E.orig && E.items) E.orig = { ...E.orig, nombre: E.archivo };       // solo guardar: con el nombre que tenía, sin la partida
    E.modo = 'guardar'; E.tipo = E.tipo || 'otro';
    poner($('#lectura'), el('p', { class: 'nota' }, motivo + ' No se publica nada. Si quieres, puedo guardarlo en programas-domino (privado): elige su categoría y escribe qué es.'));
    $('#paso-revision').hidden = true;
    await montarCopia(true, '', sugerir());
    $('#paso-publicar').hidden = false;
    actualizarBoton();
  }

  /* Lo que ya hay publicado de este torneo en un repositorio: índice, actual.json y el archivo de cada una de las partidas dadas que ya estén publicadas. */
  async function estadoPublicado(id, clave, ks) {
    const pub = { indice: null, actual: null, existentes: {} };
    const i = await M.leer(clave, 'datos/indice.json'); if (i) pub.indice = i.json;
    if (M.ID_OK.test(id || '')) {
      const a = await M.leer(clave, `datos/${id}/actual.json`); if (a) pub.actual = a.json;
      await Promise.all([...publicadas(pub, id).keys()].filter((k) => ks.includes(k)).map(async (k) => {
        const x = await M.leer(clave, `datos/${id}/jornada_${String(k).padStart(2, '0')}.json`); if (x) pub.existentes[k] = x.json;
      }));
    }
    return pub;
  }
  // Las partidas que la web ya enseña de este torneo: número -> su entrada en la lista de jornadas de actual.json.
  function publicadas(pub, id) {
    const a = pub.actual, m = new Map();
    if (!a || !a.torneo || a.torneo.id !== id) return m;
    for (const x of a.jornadas || []) m.set(x.numero, x);
    if (!m.has(a.jornada.numero)) m.set(a.jornada.numero, { numero: a.jornada.numero, publicado: a.publicado });
    return m;
  }
  const yaPublicada = (k) => publicadas(E.pub, E.json.torneo.id).has(k) || !!E.pub.existentes[k];
  const enWeb = (id) => (((E.indices.web || {}).torneos) || []).some((x) => x.id === id);
  const sinPub0 = { indice: null, actual: null, existentes: {} };
  const esEquipos = () => E.tipo === 'equipos';
  // En el SP y en equipos se publica por jornadas; en el resto, por partidas (en equipos, «partida» es una mesa).
  const porJornadas = (tipo) => tipo === 'sp' || tipo === 'equipos';
  const unidad = () => (porJornadas(E.json.torneo.tipo) || esEquipos() ? 'jornada' : 'partida');

  async function revisar(ws, wb, bytes) {
    try {
      const lector = esEquipos() ? window.Equipos : C;      // el campeonato por equipos tiene su propio contrato (2.0)
      E.raw = lector.leer(ws);
      E.json = lector.construir(E.raw, null);
      E.partidas = [{ k: E.json.jornada.numero || 1, raw: E.raw, json: E.json }]; E.aviso = null; E.omitidas = [];
      if (!esEquipos() && wb && (wb.SheetNames || []).includes('_WEBC') && Number.isInteger(E.json.torneo.n_jornadas)) {
        poner($('#lectura'), el('p', { class: 'nota' }, `Leyendo las demás ${unidad()}s del Excel…`));
        await new Promise((r) => setTimeout(r, 30)); // deja pintar el aviso antes de la lectura, que tarda unos segundos
        try { const r = P.listar(E.raw, P.leerHojas(XLSX, bytes, wb, E.json.torneo.n_jornadas)); E.partidas = r.partidas; E.aviso = r.aviso; E.omitidas = r.omitidas || []; }
        catch (e) { E.aviso = `No se han podido sacar las demás ${unidad()}s del Excel. Solo se ofrece la que tiene la hoja WEB.`; }
      }
      poner($('#lectura'), el('p', { class: 'nota' }, 'Comprobando lo que ya está publicado…'));
      // el destino por defecto sale de lo que hay: Web si el torneo ya está en la web, Borrador si es nuevo
      const web = await M.leer('web', 'datos/indice.json'); E.indices.web = web ? web.json : null;
      E.acceso.borr = await M.acceso('borr');
      if (E.acceso.borr.ok) { const b = await M.leer('borr', 'datos/indice.json'); E.indices.borr = b ? b.json : null; }
      E.dest = enWeb(E.json.torneo.id) ? 'web' : E.acceso.borr.ok ? 'borr' : null;
      E.pub = E.dest ? await estadoPublicado(E.json.torneo.id, E.dest, E.partidas.map((p) => p.k)) : sinPub0;
      E.rkp = esEquipos() ? null : await cargarRanking();
    } catch (e) {
      if (e.estado === 401) { pintarToken(e.message, true); $('#paso-revision').hidden = true; $('#paso-publicar').hidden = true; }
      if (e instanceof M.ErrorGH) poner($('#lectura'), el('p', { class: 'nota caja' }, e.message));
      else await ofrecerGuardar('No he podido reconocerlo: esa hoja WEB no se puede leer. Comprueba que es la del campeonato y que el Excel está guardado.');
      return;
    }
    E.titulo = E.json.torneo.nombre || '';
    await montarCopia(false, propuestaDe(NOMBRE_TIPO[E.tipo]));
    leido();
    nuevaSeleccion();
    pintarRevision();
  }
  const leido = () => { const n = E.partidas.length; pintarFrase(n > 1 ? `Trae ${n} ${unidad()}s con datos.` : ''); };
  // Marcadas de entrada: las que aún no están publicadas y la más reciente.
  function nuevaSeleccion() {
    E.sel = new Set(E.partidas.filter((p) => !yaPublicada(p.k)).map((p) => p.k));
    E.sel.add(Math.max(...E.partidas.map((p) => p.k)));
    E.confirmadas = new Set();
  }
  // Las comprobaciones de cada partida contra lo publicado, contando con las otras que se suben a la vez.
  function validar() {
    const id = E.json.torneo.id;
    for (const p of E.partidas) p.vals = esEquipos()
      ? window.Equipos.comprobar(p.raw, { indices: [E.indices.web, E.indices.borr], actual: E.pub.actual })
      : C.validar(p.raw, p.json, { ...E.pub, tambien: [...E.sel].filter((k) => k !== p.k) });
    // avisos del campeonato entero (no de una partida)
    E.avisosTorneo = [];
    if (E.dest === 'borr' && enWeb(id)) E.avisosTorneo.push({ cod: 'M01', gravedad: 'avisa', msg: 'Este campeonato ya está en la web. El borrador es una copia aparte: la web no cambia hasta que lo publiques.' });
    if (E.dest === 'web' && !enWeb(id)) E.avisosTorneo.push({ cod: 'M02', gravedad: 'avisa', msg: 'Este campeonato todavía no está en la web: se publica ahora y lo ve todo el mundo.' });
  }

  /* ---------- paso 4.1: destino y revisión ---------- */
  function pintarDestino() {
    const sinBorr = !E.acceso.borr || !E.acceso.borr.ok;
    const opcion = (valor, rotulo, ayuda, desactivada) => {
      const r = el('input', { type: 'radio', name: 'destino', value: valor, checked: E.dest === valor, disabled: desactivada });
      r.addEventListener('change', () => cambiarDestino(valor));
      return el('label', { class: 'opcion' }, r, el('span', null, el('b', null, rotulo), ' ', ayuda));
    };
    poner($('#destino'), el('legend', null, 'Dónde guardarlo'),
      opcion('borr', 'Borrador (privado)', 'Solo se ve con el token, en este navegador. Se publica después, cuando quieras.', sinBorr),
      opcion('web', 'Web (pública)', 'Lo ve todo el mundo en la portada, en uno o dos minutos.', false),
      sinBorr ? el('p', { class: 'nota sin-margen' }, 'La opción Borrador no está disponible: ' + (E.acceso.borr && E.acceso.borr.msg)) : null);
  }
  async function cambiarDestino(d) {
    E.dest = d;
    if (E.modo === 'ranking') { pintarFrase(); pintarRanking(); return; }
    if (E.modo === 'resumen') {
      poner($('#lectura'), el('p', { class: 'nota' }, 'Comprobando lo que ya está publicado…'));
      try { E.pubRs = await estadoPublicado(RS.identificador(E.rs.datos), d, E.items.map((i) => i.k).filter(Boolean)); } catch (e) { if (!siCaduco(e)) poner($('#lectura'), el('p', { class: 'nota caja' }, e.message)); return; }
      E.sel = new Set(E.items.filter((i) => i.rs && i.k).map((i) => i.key)); E.confirmadasRs = new Set();
      pintarFrase(); pintarResumen(); return;
    }
    poner($('#lectura'), el('p', { class: 'nota' }, 'Comprobando lo que ya está publicado…'));
    try { E.pub = await estadoPublicado(E.json.torneo.id, d, E.partidas.map((p) => p.k)); } catch (e) { if (!siCaduco(e)) poner($('#lectura'), el('p', { class: 'nota caja' }, e.message)); return; }
    leido();
    nuevaSeleccion();
    pintarRevision();
  }

  const ETIQ = { bloquea: 'No se puede publicar', confirma: 'Confirma', avisa: 'Aviso' };
  const hayResultado = (m) => m.estado !== 'pendiente' && m.estado !== 'descanso';
  const marcadas = () => E.partidas.filter((p) => E.sel.has(p.k));
  // Lo que hay que avisar de una partida. Las que piden confirmación llevan su casilla (la clave incluye la partida, porque cada una se confirma por separado).
  function listaVals(p) {
    const lista = p.vals.map((x) => {
      if (x.gravedad === 'confirma') {
        const clave = p.k + ':' + x.cod;
        const c = el('input', { type: 'checkbox', checked: E.confirmadas.has(clave) });
        c.addEventListener('change', () => { c.checked ? E.confirmadas.add(clave) : E.confirmadas.delete(clave); actualizarBoton(); });
        return el('li', { class: 'confirma' }, el('label', null, c, el('span', null, el('span', { class: 'cod' }, x.cod), x.msg + ' ', el('b', null, 'Marca la casilla si quieres seguir.'))));
      }
      return el('li', { class: x.gravedad }, el('span', { class: 'cod' }, x.cod), el('b', null, ETIQ[x.gravedad] + ': '), x.msg);
    });
    if (!p.vals.length) lista.push(el('li', { class: 'ok' }, 'Todo en orden: no hay nada que avisar.'));
    return lista;
  }
  // Una casilla por partida con datos: marcarla la sube (o la actualiza si ya está publicada).
  function pintarPartidas() {
    const u = unidad(), U = u[0].toUpperCase() + u.slice(1);
    const filas = E.partidas.map((p) => {
      const marcada = E.sel.has(p.k);
      const c = el('input', { type: 'checkbox', 'data-k': p.k, checked: marcada });
      c.addEventListener('change', () => { c.checked ? E.sel.add(p.k) : E.sel.delete(p.k); repintar(`input[data-k="${p.k}"]`); });
      const conRes = p.json.emparejamientos.filter(hayResultado).length, total = p.json.emparejamientos.filter((m) => m.estado !== 'descanso').length;
      const info = [p.json.jornada.completa ? 'completa' : 'en juego', `${conRes} de ${total} mesas con resultado`].join(' · ');
      return el('li', { class: 'partida' },
        el('label', { class: 'opcion' }, c, el('span', null, el('b', null, `${U} ${p.k}`), ' · ' + info, yaPublicada(p.k) ? el('span', { class: 'ya-publicada' }, ' · ya publicada: se sobrescribirá') : null)),
        marcada ? el('ul', { class: 'vals' }, listaVals(p)) : null);
    });
    return el('fieldset', { class: 'destino', id: 'partidas' }, el('legend', null, `Qué ${u}s subir`), el('ul', { class: 'partidas' }, filas),
      E.aviso ? el('p', { class: 'nota caja sin-margen' }, E.aviso) : null,
      E.omitidas.length ? el('p', { class: 'nota caja sin-margen' }, textoOmitidas(u)) : null);
  }
  const enumerar = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : String(a[0]));
  function textoOmitidas(u) {
    const varias = E.omitidas.length > 1, lista = enumerar(E.omitidas);
    return (varias ? `No se ofrecen las ${u}s ${lista}: tienen` : `No se ofrece la ${u} ${lista}: tiene`) + ' datos que la hoja WEB no trae (una sustitución posterior o un sorteo sin comprobar). '
      + (varias ? 'Para subirlas, pon el número de cada una' : 'Para subirla, pon su número') + ' en WEB_J_MANUAL (hoja INICIO), guarda el Excel y vuelve a elegirlo.';
  }
  // Pinta la lista y la vista previa de la partida más reciente de las marcadas. No toca el registro de la última subida.
  function repintar(enfocar) {
    validar();
    if (esEquipos()) {
      poner($('#revision'), window.EquiposPanel.revision({ json: E.json, raw: E.raw, avisosTorneo: E.avisosTorneo, partida: E.partidas[0], el, cuadro, listaVals, ETIQ }));
      $('#paso-revision').hidden = false; $('#paso-publicar').hidden = false;
      actualizarBoton();
      return;
    }
    const sel = marcadas(), foco = sel.length ? sel[sel.length - 1] : E.partidas[E.partidas.length - 1];
    const j = foco.json, t = j.torneo, jo = j.jornada;
    const nombreJ = t.tipo === 'sp' ? 'Jornada' : 'Partida';
    const conRes = j.emparejamientos.filter(hayResultado).length;
    const resumen = el('div', { class: 'resumen' },
      cuadro(t.nombre || '—', 'Campeonato'), cuadro(`${jo.numero} de ${t.n_jornadas}`, nombreJ + (jo.completa ? ' (completa)' : ' (en juego)')),
      cuadro(`${conRes} / ${j.emparejamientos.filter((m) => m.estado !== 'descanso').length}`, 'mesas con resultado'), cuadro(t.n_participantes, t.tipo === 'individual' ? 'jugadores' : 'parejas'));
    const torneoVals = E.avisosTorneo;
    const gA = j.clasificacion.filter((r) => r.grupo === 'A').slice(0, 8);
    const byId = new Map(j.participantes.map((p) => [p.id, p]));
    const sp = t.tipo === 'sp';
    const tabla = el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'clasi' },
      el('caption', { class: 'solo-lector' }, 'Primeros puestos leídos del Excel'),
      el('thead', null, el('tr', null, el('th', null, '#'), el('th', { class: 'izq' }, 'Quién'), el('th', null, 'Gan'), el('th', null, 'Dif.T'))),
      el('tbody', null, gA.map((r) => el('tr', null, el('td', null, r.puesto), el('td', { class: 'pareja' }, el('span', { class: 'nom' }, (byId.get(r.id) || {}).corto || '#' + r.id)), el('td', { class: 'gan' }, r.gan), el('td', null, r.dt == null ? '' : r.dt))))));
    const mesas = el('details', { class: 'sep-10' }, el('summary', null, `Ver las ${j.emparejamientos.length} mesas leídas`),
      el('ul', { class: 'vals' }, j.emparejamientos.map((m) => el('li', null,
        `${m.mesa == null ? 'Descansa' : 'Mesa ' + m.mesa}: ${m.izq.map((i) => (byId.get(i) || {}).corto || i).join(' y ')}${m.dcha.length ? ' contra ' + m.dcha.map((i) => (byId.get(i) || {}).corto || i).join(' y ') : ''}` +
        ` · ${m.estado}${m.p_izq != null ? ' · ' + (sp ? m.p_izq + '-' + m.p_dcha + ' (' + m.t_izq + '-' + m.t_dcha + ')' : m.t_izq + '-' + m.t_dcha) : ''}`))));
    const bloquea = foco.vals.some((x) => x.gravedad === 'bloquea');
    const hayVista = sel.length > 0;
    const final = finalDelExcel();
    if (E.rkp) E.rkp.plan = null;
    poner($('#revision'), resumen, torneoVals.length ? el('ul', { class: 'vals' }, torneoVals.map((x) => el('li', { class: x.gravedad }, el('span', { class: 'cod' }, x.cod), el('b', null, ETIQ[x.gravedad] + ': '), x.msg))) : null,
      pintarPartidas(),
      hayVista && !bloquea ? [el('p', { class: 'nota sep-12' }, (E.partidas.length > 1 ? `${nombreJ} ${jo.numero}: ` : '') + (jo.completa ? 'Así leerá la web esta ' + (sp ? 'jornada' : 'partida') + ':' : 'Clasificación provisional leída del Excel. En cuanto haya un resultado, la web la enseña en vivo, con ⏳ en quien aún no ha jugado:')), tabla, mesas] : null,
      final && !bloquea ? rankingUI(E.rkp, { json: final, repintar: (foco2) => { repintar(foco2); } }) : null);
    $('#paso-revision').hidden = false;
    $('#paso-publicar').hidden = false;
    actualizarBoton();
    if (enfocar) { const x = document.querySelector(enfocar); if (x) x.focus(); }
  }
  function pintarRevision() {
    pintarDestino();
    repintar();
    $('#registro').hidden = true; $('#reintento').hidden = true; $('#resultado').hidden = true;
  }
  const cuadro = (b, s) => el('div', null, el('b', null, b), el('span', null, s));

  function actualizarBoton() {
    $('#guardar-solo').hidden = true;
    if (E.modo === 'guardar') { actualizarBotonGuardar(); return; }
    if (E.modo === 'ranking') { actualizarBotonRanking(); return; }
    if (E.modo === 'resumen') { actualizarBotonResumen(); return; }
    const sel = marcadas();
    const bloquea = sel.some((p) => p.vals.some((x) => x.gravedad === 'bloquea'));
    const falta = sel.some((p) => p.vals.filter((x) => x.gravedad === 'confirma').some((x) => !E.confirmadas.has(p.k + ':' + x.cod)));
    const n = sel.length, u = unidad();
    $('#publicar').textContent = (E.dest === 'borr' ? 'Guardar como borrador' : 'Publicar en la web') + (n > 1 ? ` (${n} ${u}s)` : '');
    $('#guardar-solo').hidden = !bloquea;
    const fc = faltaDeCopia() || (esEquipos() && E.dest === 'web' && !M.claveAbierta ? 'Falta la contraseña de la web (paso 2): un campeonato por equipos no se publica sin ella.' : '');
    const rk = faltaRanking();
    $('#publicar').disabled = !E.dest || !n || bloquea || falta || !!fc || !!rk;
    $('#pub-nota').textContent = !E.dest ? 'Elige dónde guardarlo.' : !n ? `Marca al menos una ${u}.` : bloquea ? 'Corrige lo que se marca en rojo, guarda el Excel y elígelo otra vez, desmarca esa ' + u + ' o guarda solo el archivo.' : falta ? 'Marca las casillas para poder publicar.' : fc || rk;
  }

  function actualizarBotonGuardar() {
    const falta = faltaDeCopia();
    $('#publicar').textContent = 'Guardar en programas-domino';
    $('#publicar').disabled = !!falta;
    $('#pub-nota').textContent = falta;
  }
  // Solo guardar el original (sin publicar): para lo que no se reconoce, lo que trae errores y lo que no es de ningún tipo que la mesa publique.
  async function guardarSolo() {
    const boton = $('#publicar');
    boton.disabled = true;
    let plan;
    try { plan = pasosCopia(); } catch (e) { $('#pub-nota').textContent = e.message; actualizarBotonGuardar(); return; }
    const ok = await correr(plan.pasos, { pre: $('#registro'), acc: $('#reintento') }, `Guardado en programas-domino (privado), en entregables/${plan.ruta}. Ya sale en la lista de archivos.`, async () => { refrescarArchivos(); });
    if (!ok) boton.disabled = !M.token.obtener();
  }

  /* ---------- paso 4.2: guardar ---------- */
  // js: las partidas marcadas, de menor a mayor. Cada una escribe su archivo; actual.json e indice.json se escriben una vez, al final.
  function planExcel(clave, js, esReciente) {
    const id = js[0].torneo.id, nn = (j) => String(j.jornada.numero).padStart(2, '0');
    const u = porJornadas(js[0].torneo.tipo) ? 'jornada' : 'partida';
    const msg = `${clave === 'web' ? 'Publicar' : 'Borrador'} ${id}: ${js.length > 1 ? u + 's ' : u + ' '}${js.map((j) => j.jornada.numero).join(', ')}`;
    const rActual = `datos/${id}/actual.json`, ultimo = js[js.length - 1];
    const pasos = js.map((j) => ({ txt: `Escribir jornada_${nn(j)}.json`, fn: () => M.poner(clave, `datos/${id}/jornada_${nn(j)}.json`, C.aTexto(j), msg) }));
    if (esReciente) {
      pasos.push({ txt: 'Escribir actual.json', fn: async () => { const a = await M.leer(clave, rActual); await M.poner(clave, rActual, C.aTexto(C.conJornadas(ultimo, C.jornadasNuevas(js, a && a.json))), msg); } });
      pasos.push({ txt: 'Escribir indice.json', fn: async () => { const i = await M.leer(clave, 'datos/indice.json'); await M.poner(clave, 'datos/indice.json', C.aTexto(C.indiceNuevo(i && i.json, ultimo)), msg); } });
    } else {
      // jornadas anteriores: actual.json sigue igual, pero su lista de jornadas tiene que incluirlas (si no, la web no las enseña)
      pasos.push({ txt: js.length > 1 ? 'Apuntar las jornadas en actual.json' : 'Apuntar la jornada en actual.json', fn: async () => { const a = await M.leer(clave, rActual); const { jornadas, ...resto } = a.json; await M.poner(clave, rActual, C.aTexto(C.conJornadas(resto, C.jornadasNuevas(js, a.json))), msg); } });
    }
    return pasos;
  }
  // Los códigos de persona de lo que se acaba de publicar en la web (datos/personas.json). Solo cuenta lo que cambia lo que ve la web: si la partida es anterior a la última publicada, sus participantes no cambian
  // y las asignaciones se quedan como están. Se calcula al ejecutar el paso, con el archivo de nombres tal como ha quedado.
  function pasosPersonas(clave, id, esReciente, js, antes) {
    if (clave !== 'web') return [];
    const ultimo = js[js.length - 1];
    return [M.pasoPersonas(id, () => (esReciente ? M.calcularPersonas(id, M.participantesDe(ultimo), antes) : undefined), `Publicar ${id}`)];
  }
  // Lo que va a la web, en un solo commit (mesa.js, unCommit). En borradores (repositorio privado), como siempre.
  const enUnCommit = (clave, id, pasos) => (clave === 'web' ? [M.unCommit(pasos, `Publicar ${id}`)] : pasos);
  async function publicar() {
    if (E.modo === 'guardar') { await guardarSolo(); return; }
    if (E.modo === 'ranking') { await publicarRanking(); return; }
    if (E.modo === 'resumen') { await publicarResumen(); return; }
    const boton = $('#publicar');
    const js = marcadas().map((p) => p.json).sort((x, y) => x.jornada.numero - y.jornada.numero);
    if (!js.length) return;
    const id = js[0].torneo.id, clave = E.dest, ultimo = js[js.length - 1];
    boton.disabled = true;
    const ahora = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    for (const j of js) j.publicado = ahora;
    const esReciente = !E.pub.actual || E.pub.actual.torneo.id !== id || ultimo.jornada.numero >= E.pub.actual.jornada.numero;
    const salida = { pre: $('#registro'), acc: $('#reintento') };
    const u = unidad(), varias = js.length > 1, lista = enumerar(js.map((j) => j.jornada.numero));
    const final = clave === 'web'
      ? (esReciente ? (varias ? `Publicadas las ${u}s ${lista}. La web las mostrará en uno o dos minutos.` : 'Publicado. La web lo mostrará en uno o dos minutos.')
        : (varias ? `Publicadas las ${u}s ${lista}. Eran anteriores a la última publicada: solo se han corregido sus archivos.` : 'Publicado. Era una jornada anterior: solo se ha corregido su archivo.'))
      : (varias ? `Guardadas las ${u}s ${lista} como borrador. Solo las ves tú, con el token de este navegador.` : 'Guardado como borrador. Solo lo ves tú, con el token de este navegador.');
    const rk = finalDelExcel() && pasosRanking(E.rkp, ultimo, true);
    const deWeb = [...(rk ? rk.privados : []), ...planExcel(clave, js, esReciente), ...(rk ? rk.web : [])];
    const ok = await correr([...enUnCommit(clave, id, deWeb), ...pasosCopia().pasos], salida, conCopia(rk ? `${final} Sumado al ranking.` : final), async () => {
      poner($('#resultado'), el('a', { href: clave === 'web' ? `torneo.html?t=${encodeURIComponent(id)}` : `torneo.html?t=${encodeURIComponent(id)}&borrador=1`, target: '_blank', rel: 'noopener' }, clave === 'web' ? 'Abrir el campeonato en la web' : 'Ver el borrador'));
      $('#resultado').hidden = false;
      E.pub = await estadoPublicado(id, clave, E.partidas.map((p) => p.k)).catch(() => E.pub);
      repintar(); boton.disabled = true; // la lista pasa a decir «ya publicada»; para subir otra vez, se cambia algo
      refrescarArchivos();
      desplegar(clave);
      await cargarTorneos();
    });
    if (!ok) boton.disabled = !M.token.obtener();
  }

  /* ---------- el Excel del ranking (contrato 1.3, assets/ranking.js) ---------- */
  // Solo su hoja WEB. Las licencias van en el JSON cifrado del ranking y de cada campeonato (contrato 1.2): a la web sube cifrado (mesa.js no deja subir nada en claro); en borradores, privado.
  async function revisarRanking(ws) {
    try {
      E.modo = 'ranking';
      E.rk = RK.leer(ws);
      poner($('#lectura'), el('p', { class: 'nota' }, 'Comprobando lo que ya está publicado…'));
      const web = await M.leer('web', 'datos/indice.json'); E.indices.web = web ? web.json : null;
      E.acceso.borr = await M.acceso('borr');
      if (E.acceso.borr.ok) { const b = await M.leer('borr', 'datos/indice.json'); E.indices.borr = b ? b.json : null; }
      E.dest = enWeb(E.rk.doc.torneo.id) ? 'web' : E.acceso.borr.ok ? 'borr' : null;
      await nombresDelRanking();
    } catch (e) {
      if (e.estado === 401) { pintarToken(e.message, true); $('#paso-revision').hidden = true; $('#paso-publicar').hidden = true; }
      if (e instanceof M.ErrorGH) poner($('#lectura'), el('p', { class: 'nota caja' }, e.message));
      else await ofrecerGuardar('No he podido reconocerlo: esa hoja WEB no se puede leer. Comprueba que es la del ranking y que el Excel está guardado.');
      return;
    }
    const t = E.rk.doc.torneo;
    E.titulo = (t.nombre || 'ranking sin nombre') + (t.temporada ? ', temporada ' + t.temporada : '');
    await montarCopia(false, propuestaDe(NOMBRE_TIPO.ranking));
    pintarFrase();
    pintarDestino();
    compararEnSombra();
    pintarRanking();
    $('#registro').hidden = true; $('#reintento').hidden = true; $('#resultado').hidden = true;
  }
  /* ---------- el ranking en sombra (assets/ranking-sombra.js): calcula por su cuenta y compara con la hoja WEB. Solo avisa: se publica lo del Excel ---------- */
  const SOMBRA_JS = 'assets/ranking-sombra.js?v=20270102a', SOMBRA_MAX_MS = 30000;
  const SOMBRA_ERROR = { antiguo: 'El cálculo nuevo no puede leer este Excel: es antiguo o le falta una hoja.', tarda: 'El cálculo nuevo tarda demasiado y se ha dejado.', fallo: 'No se ha podido hacer el cálculo nuevo.' };
  let sombraW = null;
  function pararSombra() { if (sombraW) { sombraW.terminate(); sombraW = null; } }
  function compararEnSombra() {
    pararSombra();
    const rk = E.rk;
    let reloj = null;
    const acabar = (r) => {
      clearTimeout(reloj);
      if (E.rk !== rk) return;      // ya se ha elegido otro archivo
      pararSombra();
      rk.sombra = r;
      const caja = $('#sombra');
      if (caja) poner(caja, sombraUI(r));
    };
    rk.sombra = null;
    try {
      sombraW = new Worker(SOMBRA_JS);
      sombraW.onmessage = (ev) => acabar(ev.data);
      sombraW.onerror = (ev) => { ev.preventDefault(); acabar({ error: 'fallo' }); };
      reloj = setTimeout(() => acabar({ error: 'tarda' }), SOMBRA_MAX_MS);
      sombraW.postMessage({ bytes: E.orig.bytes, excel: rk.docExcel });
    } catch (e) { acabar({ error: 'fallo' }); }
  }
  function sombraUI(r) {
    const linea = (clase, t) => el('p', { class: clase, id: 'sombra-aviso' }, t);
    if (!r) return linea('nota sep-12', 'Comprobando con el cálculo nuevo… Puedes publicar sin esperar.');
    if (r.error) return linea('nota caja sep-12', `${SOMBRA_ERROR[r.error]} Se publica lo de tu Excel.`);
    const n = r.jugadores.length;
    if (!n) return linea('nota sep-12', 'El cálculo nuevo coincide con tu Excel.');
    const hecho = el('div', { 'aria-live': 'polite' });
    const copiar = el('button', { type: 'button', class: 'boton sec', id: 'sombra-copiar' }, 'Copiar resumen sin nombres');
    copiar.addEventListener('click', () => {
      const ok = () => poner(hecho, el('p', { class: 'nota' }, 'Copiado. Ya puedes pegarlo.'));
      const mal = () => poner(hecho, el('p', { class: 'nota' }, 'No se ha podido copiar. Selecciona el texto de abajo y cópialo a mano.'), el('pre', { class: 'excel-bloque' }, r.resumen));
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(r.resumen).then(ok, mal); else mal();
    });
    return [linea('nota caja sep-12', `El cálculo nuevo no coincide en ${n === 1 ? '1 jugador' : n + ' jugadores'}. Se publica lo de tu Excel.`),
      el('details', { class: 'sep-10', id: 'sombra-detalle' }, el('summary', null, 'Ver quién y en qué'),
        el('p', { class: 'nota' }, 'En cada par de cifras, la primera es la de tu Excel y la segunda la del cálculo nuevo.'),
        el('ul', { class: 'vals' }, r.jugadores.map((j) => el('li', null, el('b', null, `Puesto ${j.puesto} · ${j.nombre}: `), j.texto)))),
      el('div', { class: 'acciones' }, copiar), hecho];
  }
  // En el JSON del ranking cada jugador sale con el nombre del Excel (el de las licencias de la Federación): el panel no lo cambia. Del archivo de nombres solo salen las otras formas en que
  // se registró (`otros_nombres`, contrato 1.5), para la ficha. Las filas se unen con su jugador por la licencia (los puntos van por el código interno, no por el nombre).
  async function nombresDelRanking() {
    E.rk.otros = 0; E.rk.ix = null; E.rk.docExcel = E.rk.doc;
    let wb = null;
    try { wb = librosRanking(E.orig.bytes); const ix = LP.leerJugadores(wb, XLSX); E.rk.ix = ix.errores.length ? null : ix; } catch (e) { E.rk.ix = null; }
    await cargarNombres({ wb });
    const n = E.nom;
    if (!E.rk.ix) return;
    if (n.estado !== 'ok') { E.rk.doc = conVersionRanking(NM.aplicarARanking(E.rk.docExcel, E.rk.ix, null).doc); return; }      // sin archivo de nombres: solo el segundo apellido
    // Las formas de cada jugador en cada torneo cargado (también los de sus propios programas, que traen licencia) se suman a las que ya había si faltan.
    n.opsExcel = NM.desdeExcel(wb, XLSX, LP, { faltan: true }).ops;
    n.opsCodigos = NM.opsRanking(E.rk.docExcel, E.rk.ix);           // cada jugador reconocido de este ranking tiene su código de persona
    n.datosRanking = NM.aplicar(n.datos, [...n.opsExcel, ...n.opsCodigos]);
    const r = NM.aplicarARanking(E.rk.docExcel, E.rk.ix, n.datosRanking);
    E.rk.otros = r.doc.ranking.filter((f) => f.otros_nombres).length;
    E.rk.conflictos = r.conflictos;           // el Excel trae otro nombre del que corrigió el árbitro: elige él (por defecto sale el del Excel)
    E.rk.doc = conVersionRanking(r.doc);
  }
  // 1.6 si alguna fila lleva segundo apellido o código; si no, 1.5 con otras formas del nombre, y si no, como lo trae el Excel.
  const conVersionRanking = (doc) => ({ ...doc, version: doc.ranking.some((f) => f.codigo || f.apellido2) ? '1.6' : doc.ranking.some((f) => f.otros_nombres) ? '1.5' : doc.version });
  // El ranking que se publica: con los códigos del archivo de nombres tal como ha quedado guardado (los de la vista previa eran provisionales).
  function rankingFinal() {
    const n = E.nom, base = E.rk.docExcel || E.rk.doc;
    if (!E.rk.ix) return E.rk.doc;
    return conVersionRanking(NM.aplicarARanking(base, E.rk.ix, n && n.estado === 'ok' ? n.datos : null, n && n.elegidosRk).doc);
  }
  // Los que el árbitro eligió dejar como los guardó: se anota qué trae ahora el Excel, para que la próxima vez coincida y se aplique sola.
  const opsRankingElegidos = () => ((E.rk && E.rk.conflictos) || []).filter((c) => E.nom.elegidosRk[c.cod] === 'corr').map((c) => ({ op: 'nombre', cod: c.cod, en: 'rk', de: c.excelN, a: c.a }));
  function conflictosRankingUI() {
    const lista = (E.rk.conflictos0 = E.rk.conflictos0 || E.rk.conflictos), n = E.nom;
    if (!lista.length) return null;
    return el('div', { id: 'nombres-ranking-conflictos' }, el('p', { class: 'nota caja' }, lista.length === 1 ? 'Un jugador viene en el Excel con otro nombre del que dejaste guardado para el ranking. Elige cuál sale; mientras no elijas, sale el del Excel y no se toca lo guardado.' : `${lista.length} jugadores vienen en el Excel con otro nombre del que dejaste guardado para el ranking. Elige cuál sale en cada uno; mientras no elijas, sale el del Excel y no se toca lo guardado.`),
      lista.map((c) => {
        const id = `rk-conf-${idDe(c.cod)}`, sel = el('select', { id, 'aria-label': `Cómo sale ${c.excel} en el ranking` }, el('option', { value: '' }, `${c.excel} · el del Excel`), el('option', { value: 'corr' }, `${textoN(c.a)} · el que guardaste`));
        sel.value = n.elegidosRk[c.cod] || '';
        sel.addEventListener('change', () => { if (sel.value) n.elegidosRk[c.cod] = 'corr'; else delete n.elegidosRk[c.cod]; E.rk.doc = rankingFinal(); pintarRanking(); const x = document.getElementById(id); if (x) x.focus(); });
        return el('div', { class: 'nom-tarjeta', 'data-cod': c.cod }, el('p', { class: 'nota sin-margen' }, `En el Excel: «${c.excel}». Guardado: «${textoN(c.a)}» (el Excel traía «${textoN(c.de)}»).`), el('div', { class: 'acciones sin-margen' }, sel));
      }));
  }
  function nombresRankingUI() {
    const n = E.nom, k = E.rk.otros || 0;
    if (!n) return null;
    if (n.estado !== 'ok') return el('p', { class: 'nota caja', id: 'nombres-ranking' }, `Los nombres del ranking salen como vienen en el Excel y sin otras formas del nombre: no he podido mirar el archivo de nombres (${n.msg})`);
    if (!E.rk.ix) return el('p', { class: 'nota caja', id: 'nombres-ranking' }, 'Los nombres del ranking salen como vienen en el Excel y sin otras formas del nombre: no he podido leer sus hojas Jugadores y Licencias para saber quién es cada uno.');
    return [el('p', { class: 'nota sep-12', id: 'nombres-ranking' }, 'Los nombres del ranking son los del Excel (los de las licencias de la Federación): no cambia ninguno. ' + (k ? `${k === 1 ? '1 jugador lleva' : k + ' jugadores llevan'} en su ficha otras formas de su nombre, con el campeonato donde salió cada una.` : 'Ningún jugador tiene otras formas de su nombre que enseñar en la ficha.')),
      conflictosRankingUI(), n.nota ? el('p', { class: 'nota caja', id: 'nombres-nota' }, n.nota) : null];
  }
  function valsRanking() {
    const id = E.rk.doc.torneo.id;
    const v = RK.validar(E.rk, { indice: E.indices[E.dest] || E.indices.web });
    if (E.dest === 'borr' && enWeb(id)) v.push({ cod: 'M01', gravedad: 'avisa', msg: 'Este ranking ya está en la web. El borrador es una copia aparte: la web no cambia hasta que lo publiques.' });
    if (E.dest === 'web' && !enWeb(id)) v.push({ cod: 'M02', gravedad: 'avisa', msg: 'Este ranking todavía no está en la web: se publica ahora y lo ven todos los que tengan la contraseña.' });
    return v;
  }
  function pintarRanking() {
    const d = E.rk.doc, t = d.torneo;
    E.valsRk = valsRanking();
    const resumen = el('div', { class: 'resumen' },
      cuadro(t.temporada || '—', 'Temporada'), cuadro(`${t.n_torneos} de ${d.torneos.length}`, 'torneos con resultados'),
      cuadro(t.n_jugadores, 'jugadores con puntos'), cuadro(d.ranking.filter((f) => f.plaza_ce).length, 'plazas para el Campeonato de España'));
    const vals = E.valsRk.length ? E.valsRk.map((x) => el('li', { class: x.gravedad }, el('span', { class: 'cod' }, x.cod), el('b', null, ETIQ[x.gravedad] + ': '), x.msg))
      : [el('li', { class: 'ok' }, 'Todo en orden: no hay nada que avisar.')];
    // Las plazas para el Campeonato de España: lo provisional y lo que queda vacío se dice antes de publicar (no bloquea)
    const sinJugar = [!t.sp_jugado && 'el SP', !t.open_jugado && 'el Open'].filter(Boolean);
    if (t.plazas_provisionales) vals.push(el('li', { class: 'avisa' }, el('span', { class: 'cod' }, 'ℹ'), `Plazas provisionales: aún no se ha jugado ${sinJugar.join(' ni ')}. Hasta entonces no hay plazas ${sinJugar.map((x) => x.slice(3)).join(' ni ')} y el ranking marca sus ${t.plazas_ranking}.`));
    if (t.plazas_vacias > 0) vals.push(el('li', { class: 'avisa' }, el('span', { class: 'cod' }, '⚠'), `${t.plazas_vacias === 1 ? 'Una plaza del ranking queda vacía' : t.plazas_vacias + ' plazas del ranking quedan vacías'}: no hay nadie sin plaza hasta el puesto 20.`));
    for (const [n, de] of [[t.plazas_vacias_sp, 'SP'], [t.plazas_vacias_open, 'Open']]) if (n > 0) vals.push(el('li', { class: 'avisa' }, el('span', { class: 'cod' }, '⚠'), `${n === 1 ? 'Una plaza del ' + de + ' queda vacía' : n + ' plazas del ' + de + ' quedan vacías'}: ninguna pareja de ese torneo, hasta la 10.ª, la quiere.`));
    // plazas sueltas que la pareja aún no ha aceptado ni rechazado (una línea por pareja)
    const pend = [...new Set(d.ranking.filter((f) => f.por_repartir).map((f) => `${f.por_repartir}|${f.pareja_n}`))];
    for (const x of pend) { const [k, n] = x.split('|'); vals.push(el('li', { class: 'avisa' }, el('span', { class: 'cod' }, 'ℹ'), `Plaza ${k === 'sp' ? 'SP' : 'Open'} por repartir: la pareja N.º ${n} la ha recibido y todavía no ha dicho si va. La web lo enseña así.`)); }
    if (vals.length > 1) { const i = vals.findIndex((x) => x.className === 'ok'); if (i >= 0) vals.splice(i, 1); }
    const marcas = (f) => [f.plaza_sp && (f.plaza_sp === 0.5 ? '½ ' : '') + 'SP', f.plaza_open && (f.plaza_open === 0.5 ? '½ ' : '') + 'Open', f.plaza_ranking && 'Ranking' + (t.plazas_provisionales ? ' (prov.)' : ''),
      f.por_repartir && `${f.por_repartir === 'sp' ? 'SP' : 'Open'} por repartir`].filter(Boolean).join(' · ');
    const tabla = el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'clasi' },
      el('caption', { class: 'solo-lector' }, 'Primeros puestos del ranking leídos del Excel'),
      el('thead', null, el('tr', null, el('th', null, '#'), el('th', null, 'Total'), el('th', { class: 'izq' }, 'Jugador'), el('th', null, 'Licencia'), el('th', null, 'Plaza CE'))),
      el('tbody', null, d.ranking.slice(0, 10).map((f) => el('tr', null, el('td', null, f.puesto), el('td', { class: 'gan' }, f.total),
        el('td', { class: 'pareja' }, el('span', { class: 'nom' }, `${f.nombre || ''} ${f.apellido1 || ''}`)), el('td', null, f.licencia || ''), el('td', null, marcas(f)))))));
    const bloquea = E.valsRk.some((x) => x.gravedad === 'bloquea');
    poner($('#revision'), resumen, el('div', { id: 'sombra', 'aria-live': 'polite' }, sombraUI(E.rk.sombra)), el('ul', { class: 'vals' }, vals),
      el('p', { class: 'nota sep-12' }, 'Este Excel es el del ranking. Lleva las licencias de los jugadores: a la web solo suben cifradas con la contraseña, y en borradores se quedan en el repositorio privado.'),
      nombresRankingUI(),
      bloquea ? null : [el('p', { class: 'nota sep-12' }, 'Así empieza el ranking que verá la web:'), tabla]);
    $('#paso-revision').hidden = false;
    $('#paso-publicar').hidden = false;
    pintarPlanNombres();
    actualizarBoton();
  }
  function actualizarBotonRanking() {
    const bloquea = (E.valsRk || []).some((x) => x.gravedad === 'bloquea');
    $('#publicar').textContent = E.dest === 'borr' ? 'Guardar como borrador' : 'Publicar en la web';
    $('#guardar-solo').hidden = !bloquea;
    const fc = faltaDeCopia();
    $('#publicar').disabled = !E.dest || bloquea || !!fc;
    $('#pub-nota').textContent = !E.dest ? 'Elige dónde guardarlo.' : bloquea ? 'Corrige lo que se marca en rojo en el Excel del ranking, guárdalo y elígelo otra vez, o guarda solo el archivo.' : fc;
  }
  async function publicarRanking() {
    const boton = $('#publicar');
    const clave = E.dest, ahora = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const id = E.rk.doc.torneo.id;
    const msg = `${clave === 'web' ? 'Publicar' : 'Borrador'} ${id}`;
    const plan = planNombres();
    boton.disabled = true;
    // Primero se guardan los nombres y los códigos; el ranking se escribe después, con los códigos tal como han quedado en el archivo.
    // Entre la revisión y ahora, otra mesa puede haber pasado el ranking al panel
    const sigueFuera = { txt: 'Comprobar que el ranking no está en el panel', fn: async () => {
      if ((await M.temporadasRanking()).length) throw new Error('El ranking se lleva desde el panel. No he publicado nada: vuelve a elegir el Excel y mira «8. Ranking».');
    } };
    const pasos = [
      { txt: 'Escribir actual.json', fn: () => M.poner(clave, `datos/${id}/actual.json`, RK.aTexto({ ...rankingFinal(), publicado: ahora }), msg) },
      { txt: 'Escribir indice.json', fn: async () => { const i = await M.leer(clave, 'datos/indice.json'); await M.poner(clave, 'datos/indice.json', C.aTexto(C.indiceCon(i && i.json, RK.entradaIndice(E.rk.doc), ahora)), msg); } },
    ];
    const final = clave === 'web' ? 'Ranking publicado. La web lo mostrará en uno o dos minutos.' : 'Ranking guardado como borrador. Solo lo ves tú, con el token de este navegador.';
    const ok = await correr([sigueFuera, ...enUnCommit(clave, id, [...pasosNombres(plan), ...pasos]), ...pasosCopia().pasos], { pre: $('#registro'), acc: $('#reintento') }, conCopia(conNombres(final, plan)), async () => {
      refrescarArchivos();
      if (E.copia && !E.copia.motivo && E.copia.categoria) { E.ix = null; E.ixBytes = null; }      // la copia nueva es ya el Excel del árbitro: la próxima subida lo vuelve a leer
      poner($('#resultado'), el('a', { href: clave === 'web' ? `ranking.html?r=${encodeURIComponent(id)}` : `ranking.html?r=${encodeURIComponent(id)}&borrador=1`, target: '_blank', rel: 'noopener' },
        clave === 'web' ? 'Abrir el ranking en la web' : 'Ver el borrador'));
      $('#resultado').hidden = false;
      desplegar(clave);
      await cargarTorneos();
    });
    if (!ok) boton.disabled = !M.token.obtener();
  }

  /* ---------- el PDF «Clasificación Partida N» de un organizador (assets/clasifpdf.js, con pdf.js en assets/vendor) ---------- */
  // pdf.js es un módulo: se carga la primera vez que hace falta, desde la propia web (la política de seguridad lo permite) y trabaja en un worker local.
  let pdfjs = null;
  async function cargarPdfjs() {
    if (!pdfjs) {
      pdfjs = await import(new URL('assets/vendor/pdf.min.mjs', document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdf.worker.min.mjs', document.baseURI).href;
    }
    return pdfjs;
  }
  /* ---------- el Excel de Access con una fila por pareja y partida (assets/detalleaccess.js): todas las partidas de una vez ---------- */
  // Cada partida pasa por el mismo modo que varios archivos del organizador: una clasificación acumulada y sus encuentros, la más alta como final. Una sola copia del original.
  async function revisarDetalle(r) {
    const d = DA.leer(r.libro, XLSX, { archivo: E.orig.nombre });
    if (!d.partidas.length) { await ofrecerGuardar(`No se puede publicar este Excel de Access: ${d.vals.filter(esBloqueo).map((x) => x.msg).join(' ') || 'no trae ninguna partida'}`); return; }
    E.detalleLibro = r.libro;
    // Si no todos los nombres llevan coma, el orden no es seguro: se pregunta antes de seguir (el paso «Comprobar el formato», solo con los nombres).
    if (d.preguntar) { pedirFormato(DA.origen(r.libro, XLSX, { archivo: E.orig.nombre }), { detalle: true }); return; }
    E.tipo = 'access';
    await seguirDetalle(d);
  }
  async function seguirDetalle(d) {
    const modelo = MO.desdeDetalle(d);      // el modelo común: de aquí sale el rs de cada partida
    const items = d.partidas.map((p) => ({ key: String(p.k), k: p.k, nombre: E.orig.nombre, bytes: E.orig.bytes, rs: MO.aRs(modelo, p.k), fallos: [], extra: p.vals }));
    await revisarResumen(null, items[items.length - 1].rs, items, { unaCopia: true, detalle: d, enModelo: true });
  }

  /* ---------- la Hoja de resumen de un organizador (assets/resumen.js) ---------- */
  // Del mismo archivo salen dos cosas. A la web va un campeonato de parejas con solo Clasificación, sin licencias. El bloque para el ranking lleva
  // licencias: se copia al portapapeles en este ordenador y no se sube a ningún sitio.
  // items: las partidas que se ofrecen (un solo archivo, o los de un lote ya ordenados). Cada una: { key, k, nombre, bytes, rs, fallos, finalElegido }.
  async function revisarResumen(wb, rs, items, opciones) {
    try {
      E.modo = 'resumen';
      E.unaCopia = !!(opciones && opciones.unaCopia);                                  // el Excel de detalles de Access: un solo archivo para todas las partidas, una sola copia
      E.detalle = (opciones && opciones.detalle) || null;
      // Todo lo que entra aquí pasa por el modelo común (assets/modelo.js): el mismo rs de antes, pero saliendo de él. Cada rs se traduce una sola vez, para que E.rs y el de su partida sigan siendo el mismo objeto.
      const pasado = new Map(), alModelo = (r) => (!r || (opciones && opciones.enModelo) ? r : pasado.get(r) || (pasado.set(r, MO.aRs(MO.desdeRs(r))), pasado.get(r)));
      E.rs = alModelo(rs || RS.leer(wb));
      pasado.set(E.rs, E.rs);
      E.items = items || [{ key: String(numPartida(E.rs) || 'x0'), k: numPartida(E.rs), nombre: E.orig.nombre, bytes: E.orig.bytes, rs: E.rs, fallos: [] }];
      for (const i of E.items) i.rs = alModelo(i.rs);
      for (const i of E.items) { i.copia = E.unaCopia ? i.nombre : nombreCopia(i.nombre, i.k); if (i.rs) i.finalElegido = i.rs.final !== false; }
      E.sel = new Set(E.items.filter((i) => i.rs && i.k).map((i) => i.key)); E.finalLote = null;
      E.confirmadasRs = new Set();
      poner($('#lectura'), el('p', { class: 'nota' }, 'Comprobando lo que ya está publicado…'));
      await cargarDestino(RS.identificador(E.rs.datos), E.items.map((i) => i.k).filter(Boolean));
      E.rkp = await cargarRanking();
      await asegurarRanking();
      if (E.rkp.estado === 'listo') Object.assign(E, { ix: E.rkp.ix, ixDe: 'datos', ixNombre: E.rkp.temporada });      // se busca a los jugadores en los datos, no en el Excel
      await cargarNombres();
    } catch (e) {
      if (e.estado === 401) { pintarToken(e.message, true); $('#paso-revision').hidden = true; $('#paso-publicar').hidden = true; }
      if (!(e instanceof M.ErrorGH)) { await ofrecerGuardar('No he podido reconocerlo: no se ha podido leer el archivo del organizador. Comprueba que está guardado y que es el que rellenó o sacó él.'); return; }
      poner($('#lectura'), el('p', { class: 'nota caja' }, e instanceof M.ErrorGH ? e.message : 'No se ha podido leer el archivo del organizador. Comprueba que está guardado y que es el que rellenó o sacó él.'));
      return;
    }
    E.titulo = E.rs.datos.nombre || '';
    const foco0 = E.items.find((i) => i.rs === E.rs) || E.items[0];
    E.orig = { nombre: foco0.copia, bytes: foco0.bytes };           // la copia del original lleva la partida en el nombre
    await montarCopia(false, propuestaDe(NOMBRE_TIPO[E.tipo]));
    pintarFrase();
    pintarDestino();
    pintarResumen();
    $('#registro').hidden = true; $('#reintento').hidden = true; $('#resultado').hidden = true;
  }
  // Lo que hay que avisar de una partida: lo que no encaja con el formato (F) y la validación de siempre, sabiendo qué partidas hay ya publicadas.
  function valsDe(it) {
    const f = [...it.fallos.map((msg) => ({ cod: 'F', gravedad: 'bloquea', msg })), ...(it.extra || [])];      // extra: lo que dice el lector del Excel de detalles de esa partida
    if (!it.rs) return f;
    const id = RS.identificador(it.rs.datos);
    return [...f, ...RS.validar(it.rs === E.rs ? rsConNombres() : it.rs, { indice: E.dest ? E.indices[E.dest] : E.indices.web, publicadas: [...publicadas(E.pubRs || sinPub0, id).keys(), ...Object.keys((E.pubRs || sinPub0).existentes).map(Number)] })];
  }
  const claveConf = (it, cod) => it.key + ':' + cod;
  const esBloqueo = (x) => x.gravedad === 'bloquea';
  const itemsSel = () => (E.items.length === 1 ? E.items.slice() : E.items.filter((i) => E.sel.has(i.key)).sort((a, b) => a.k - b.k));
  const yaEsta = (it) => it.k && (publicadas(E.pubRs || sinPub0, RS.identificador(E.rs.datos)).has(it.k) || !!(E.pubRs || sinPub0).existentes[it.k]);
  const ultPub = () => ultimaPublicada(RS.identificador(E.rs.datos));
  // La partida más alta de las marcadas es la que se enseña abajo (clasificación, bloque del ranking, nombres). La final solo puede ser la más alta del lote y nunca una anterior a la última publicada.
  function fijarFoco() {
    const sel = itemsSel().filter((i) => i.rs), foco = sel.length ? sel[sel.length - 1] : masAlto(E.items);
    E.rs = foco.rs;
    const ult = ultPub(), alto = masAlto(E.items).k;
    for (const i of E.items) if (i.rs) i.rs.final = (i.k < ult || (E.items.length > 1 && i.k !== alto)) ? false : E.items.length > 1 ? (E.finalLote === null ? !(ult > alto) : E.finalLote) : i.finalElegido;
    return foco;
  }
  function valsResumen() {
    const id = RS.identificador(E.rs.datos);
    const v = (E.items.find((i) => i.rs === E.rs) || { vals: valsDe({ rs: E.rs, fallos: [] }) }).vals.slice();
    if (E.items.length > 1) {
      const sel = new Set(itemsSel().map((i) => i.k)), pub = publicadas(E.pubRs || sinPub0, id), faltan = [];
      for (let n = 1; n < Math.max(0, ...sel); n++) if (!sel.has(n) && !pub.has(n) && !(E.pubRs || sinPub0).existentes[n]) faltan.push(n);
      if (faltan.length) v.push({ cod: 'L01', gravedad: 'avisa', msg: `${faltan.length === 1 ? 'Falta la partida' : 'Faltan las partidas'} ${enumerar(faltan)}: ni se ${faltan.length === 1 ? 'sube' : 'suben'} ahora ni ${faltan.length === 1 ? 'está publicada' : 'están publicadas'}. La web no ${faltan.length === 1 ? 'la' : 'las'} tendrá.` });
    }
    if (E.dest === 'borr' && enWeb(id)) v.push({ cod: 'M01', gravedad: 'avisa', msg: 'Este campeonato ya está en la web. El borrador es una copia aparte: la web no cambia hasta que lo publiques.' });
    if (E.dest === 'web' && !enWeb(id)) v.push({ cod: 'M02', gravedad: 'avisa', msg: 'Este campeonato todavía no está en la web: se publica ahora y lo ve todo el mundo.' });
    const ya = E.pubRs && E.pubRs.actual;
    if (E.detalle && E.detalle.plantilla && ya && ya.torneo.id === id && ya.torneo.hay_b && ya.jornada.numero <= E.rs.datos.partidas && !E.rs.grupos.B.length)
      v.push({ cod: 'M03', gravedad: 'avisa', msg: 'Lo que hay publicado de este torneo tiene grupo B y esto no. Si lo hubo, vuelve a elegir el archivo y contesta «Sí» en «¿Hubo grupo B?» (o rellena la columna Grupo).' });
    return v;
  }
  // Las partidas que conoce el panel (las del PDF, las que deduce del Excel de Access o las de la Hoja de resumen), para el aviso de la casilla «Nº de partidas» del Excel del ranking.
  const avisoPartidas = () => FM.avisoPartidas(parseInt(E.rs.datos.partidas, 10));
  function copiarBloque(b, aviso, ya) {
    // Sustituir las filas de un torneo que ya está: se copian también filas vacías hasta cubrir las que tenía, para que no sobre ninguna al pegar encima.
    const vacias = ya ? Math.max(0, ya.filas - b.filas.length) : 0;
    const texto = b.tsv + (vacias ? '\n' + Array.from({ length: vacias }, () => '\t'.repeat(11)).join('\n') : '');
    const ok = () => {
      aviso.textContent = ya ? `Copiado: ${b.filas.length} filas${vacias ? ` y ${vacias} vacías, para borrar las que sobraban` : ''}. En el Excel del ranking, pincha en «▸ Bloque t${String(ya.col).padStart(2, '0')}» (el de ese torneo, columna ${ya.col}), ponte en la primera celda amarilla y pega con «Pegar valores». No crees otro torneo. ${avisoPartidas()}`
        : `Copiado: ${b.filas.length} filas. En el Excel del ranking, pincha en «▸ Bloque» del torneo, ponte en la primera celda amarilla y pega con «Pegar valores». ${avisoPartidas()}`;
    };
    const mal = () => { aviso.textContent = 'No se ha podido copiar. Selecciona la tabla de abajo y cópiala a mano.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, mal); else mal();
  }

  /* ---------- los nombres de los jugadores (assets/nombres.js) ---------- */
  // El archivo de nombres vive en programas-domino (privado) y nunca va a la web. Se lee al reconocer el archivo, el plan lo cuenta en el paso 4.2 y se guarda al confirmar, con todo lo demás.
  // Lo que el árbitro escribe a mano se pinta siempre como texto (el() usa nodos de texto) y nunca se evalúa.
  const isoDe = (f) => (/^\d{4}-\d{2}-\d{2}/.test(String(f == null ? '' : f)) ? String(f).slice(0, 10) : '');
  const nombreCompleto = (n, a, a2) => [n, a, a2].filter(Boolean).join(' ');
  const talCual = (t) => String(t).replace(/\s+/g, ' ').trim().normalize('NFC');      // dos nombres son el mismo si se leen igual: las tildes, las mayúsculas y el segundo apellido cuentan
  // Lo que va detrás del nombre y el primer apellido de una forma registrada («Matilde Ruiz Soler», «Matilde», «Ruiz» → «Soler»): el segundo apellido (contrato 1.1). Vacío si no lo hay.
  const segundoApellidoDe = (t, n, a) => {
    const w = String(t == null ? '' : t).trim().split(/\s+/).filter(Boolean), base = nombreCompleto(n, a).split(/\s+/).filter(Boolean);
    return base.length < w.length && NM.norm(w.slice(0, base.length).join(' ')) === NM.norm(base.join(' ')) ? w.slice(base.length).join(' ') : '';
  };
  const jugadorDe = (cod) => (E.ix ? E.ix.jugadores.find((j) => j.codigo === cod) : null);
  const rsParaBloque = () => (E.rs.origen ? E.rs : comoAccess(E.rs));
  const MAX_NOM = 40;
  const AVISO_NOMBRE_MAL = 'Falta el nombre, o lleva cifras o «@». Mientras esté así, esa elección no se usa y no se puede publicar.';
  const escritoValido = (e) => !!e && String(e.n || '').trim() !== '' && String(e.n).length <= MAX_NOM && String(e.a || '').length <= MAX_NOM && String(e.a2 || '').length <= MAX_NOM && !/\d|@/.test(`${e.n} ${e.a || ''} ${e.a2 || ''}`);
  const fechaCorta = (iso) => (iso ? aFechaEs(iso) : '');
  const dondeForma = (x) => `«${x.c || 'otro campeonato'}»${x.f ? ' (' + fechaCorta(x.f) + ')' : ''}`;

  // Lee el archivo de nombres. Si aún no existe, lo prepara a partir de los torneos ya cargados en el Excel del ranking (el que llega en `origen.bytes` o, si no, el del árbitro en «Archivos»);
  // se crea al confirmar. Si algo falla, el panel sigue sin recordar nada y lo dice.
  // `donde`: 'nom' (la subida de un archivo) o 'nom6' (el apartado 6, «Nombres y jugadores»): cada uno tiene su estado, para que mirar o cambiar nombres no deshaga lo que se ha elegido en una subida a medias.
  async function cargarNombres(origen, donde = 'nom') {
    const n = E[donde] = { estado: 'ok', msg: '', nota: '', datos: NM.vacio(), nuevo: false, ops0: [], creado: null, puedeGuardar: true, elegidos: {}, quitadas: new Set(), elegidosRk: {}, vista: null };
    if (!E.prog || !E.prog.ok) { Object.assign(n, { estado: 'sin', msg: 'el token no llega a programas-domino (hay que añadirlo en «Repository access»).' }); return; }
    if (!E.prog.push) n.puedeGuardar = false;
    try {
      const f = await M.leerNombres();
      if (f) { n.datos = f.datos; return; }
      const wb = origen && origen.wb ? origen.wb : E.ixBytes ? librosRanking(E.ixBytes) : null;      // el mismo Excel del ranking que usa el panel para buscar jugadores
      let ops = [];
      if (wb) {
        const r = NM.desdeExcel(wb, XLSX, LP);
        ops = r.ops;
        if (r.errores.length) n.nota = 'No he podido leer los torneos del Excel del ranking, así que el archivo de nombres empieza vacío.';
      } else n.nota = 'No hay ningún Excel del ranking que leer, así que el archivo de nombres empieza vacío.';
      n.nuevo = true; n.ops0 = ops; n.datos = NM.aplicar(NM.vacio(), ops); n.creado = NM.contar(n.datos);
    } catch (e) { if (e.estado === 401) throw e; Object.assign(n, { estado: 'error', msg: e.message }); }
  }

  // Regla 1: lo que el panel recuerda de una forma pendiente. No se da por buena: sale marcada y con el campeonato, y el árbitro la confirma o la cambia.
  function propuestaPara(p, n = E.nom, ix = E.ix) {
    if (!n || n.estado !== 'ok' || !ix || ix.errores.length) return null;
    const codigos = new Set(ix.jugadores.map((j) => j.codigo)), cand = p.estado === 'doble' ? new Set(p.candidatos.map((j) => j.codigo)) : null;
    return NM.proponer(n.datos, p.texto, (cod) => codigos.has(cod) && (!cand || cand.has(cod)));
  }
  function textoPropuesta(pr, ix = E.ix) {
    if (pr.nota) return pr.nota;
    const como = pr.e ? 'Así lo elegiste en' : 'Así salía en', donde = `«${pr.c || 'otro campeonato'}»`;
    if (pr.que === 'nofed') return `${como} ${donde}: no federado.`;
    const j = ix && ix.jugadores.find((x) => x.codigo === pr.cod);
    return `${como} ${donde}: ${j ? etiquetaJ(j) : pr.cod}.`;
  }

  // Todos los nombres con que consta una persona (`j`: su código del ranking), uno por nombre distinto y con sus etiquetas: el de este archivo (el primero), el guardado para este torneo, el del ranking
  // (el que puso el árbitro o el de la licencia) y el de cada torneo en que jugó (el corregido en él, si lo hay).
  function opcionesNombre(despues, j, pagina, cam, corr) {
    const cod = NM.codigoDeJ(despues, j), p = (cod && despues.personas[cod]) || {}, ix = jugadorDe(j), por = new Map();
    const pon = (x, etiqueta) => {
      const k = talCual(textoN(x));
      if (!k) return {};
      const o = por.get(k) || por.set(k, { k, n: x.n, a: x.a || '', a2: x.a2 || '', etiquetas: new Set() }).get(k);
      o.etiquetas.add(etiqueta);
      return o;
    };
    pon({ n: pagina[0] || '', a: pagina[1] || '', a2: pagina[2] || '' }, 'este torneo').archivo = true;
    if (corr) pon(corr.a, 'el que guardaste para este torneo');
    const rk = p.nom && p.nom.rk ? p.nom.rk.a : ix && { n: ix.nombre, a: ix.ap1, a2: ix.ap2 };
    if (rk) pon(rk, 'Ranking').ranking = true;
    const formas = NM.formasDePersona(despues, cod).map((f) => f.x).filter((x) => !(x.c === cam.c && x.f === cam.f));
    for (const x of formas.sort((u, v) => (v.f || '').localeCompare(u.f || ''))) {
      const q = x.n === undefined ? NM.partir(x.t, ix) : x, k = NM.norm(x.t);
      const c = x.w && p.nom && p.nom.t && Object.hasOwn(p.nom.t, x.w) ? p.nom.t[x.w] : null;
      pon(c && (NM.norm(textoN(c.de)) === k || NM.norm(textoN(c.a)) === k) ? c.a : { n: q.n, a: q.a, a2: segundoApellidoDe(x.t, q.n, q.a) }, dondeForma(x));
    }
    return [...por.values()];
  }

  // Las tarjetas de los jugadores con más de una forma conocida (para elegir cómo sale en la página del campeonato), y las operaciones de esta subida. Todo sale de lo que hay en pantalla.
  function vistaNombres(b) {
    const n = E.nom;
    if (!n || n.estado !== 'ok' || !E.ix || E.ix.errores.length || !b || E.rs.final === false) return null;
    const ids = NM.identificar(rsParaBloque(), E.ix, E.dec, LP, new Set(b.pendientes.map((p) => p.clave)));
    const cam = { c: String(E.rs.datos.nombre || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120), f: isoDe(E.rs.datos.fecha), w: RS.identificador(E.rs.datos) };
    const ops = NM.registros(ids, E.ix, cam), despues = NM.aplicar(n.datos, ops);
    const base = RS.construir(E.rs, null), porId = new Map(base.participantes.map((p) => [p.id, p]));
    const cards = [], vistos = new Set();
    for (const s of ids) {
      if (s.cod === null || vistos.has(s.cod)) continue;
      vistos.add(s.cod);
      const corr = NM.correccionDe(n.datos, cam.w, Number(s.num), s.quien);
      const pj = porId.get(Number(s.num));
      const pagina = pj ? (s.quien === 1 ? [pj.j1_nombre, pj.j1_apellido1, pj.j1_apellido2] : [pj.j2_nombre, pj.j2_apellido1, pj.j2_apellido2]) : [s.texto, '', ''];
      const opciones = opcionesNombre(despues, s.cod, pagina, cam, corr);
      if (opciones.length < 2 && !corr) continue;
      cards.push({ cod: s.cod, s, opciones, pagina, corr, igual: !!corr && NM.norm(nombreCompleto(...pagina)) === NM.norm(textoN(corr.de)) });
    }
    // Lo que se guardó para este campeonato se aplica solo si el archivo trae lo mismo que traía entonces; si no, el árbitro elige (el del archivo es el que sale mientras no elija).
    for (const c of cards) if (c.igual && !n.elegidos[c.s.clave] && !n.quitadas.has(c.s.clave)) {
      const a = c.corr.a;
      n.elegidos[c.s.clave] = { cod: c.cod, n: a.n, a: a.a || '', a2: a.a2 || '', guardada: true };
    }
    // Jugadores del archivo sin nombre en el ranking (no federados o sin identificar): «Todos como en el ranking» no los toca.
    const sin = NM.cuantos(rsParaBloque()) - ids.filter((s) => s.cod !== null).length;
    const opsNombre = opsDeNombres(cards, despues, cam);
    return { ids, cam, ops: [...ops, ...opsNombre], despues, cards, sin };
  }
  // Lo que se guarda de lo elegido en esta subida: qué nombre sale en ESTE campeonato cuando no es el que trae el archivo (o se olvida lo guardado si se pide).
  function opsDeNombres(cards, despues, cam) {
    const n = E.nom, ops = [];
    for (const c of cards) {
      const cl = c.s.clave, ele = n.elegidos[cl], vale = ele && ele.cod === c.cod && escritoValido(ele), pg = soloN({ n: c.pagina[0] || '', a: c.pagina[1] || '', a2: c.pagina[2] || '' }), cod = NM.codigoDeJ(despues, c.cod);
      if (!cod || !cam.w) continue;
      const op = (a) => ops.push({ op: 'nombre', cod, j: c.cod, en: cam.w, de: pg, a });
      if (vale && ele.guardada) { if (!c.igual) op(aOp(ele)); }               // lo guardado se mantiene (si el archivo cambió, se anota qué traía ahora)
      else if (vale) op(aOp(ele));
      else if (c.corr && n.quitadas.has(cl)) op(null);
    }
    return ops;
  }
  // Regla 2: la página del campeonato lleva la forma del archivo, salvo que el árbitro elija otra (conocida o escrita). Solo vale si sigue siendo la misma persona.
  function rsConNombres() {
    const n = E.nom, v = n && n.vista, ele = n && n.elegidos;
    if (!v || !ele) return E.rs;
    const vale = (clave) => { const e = ele[clave]; return !!e && escritoValido(e) && v.ids.some((i) => i.clave === clave && i.cod === e.cod); };
    if (!Object.keys(ele).some(vale)) return E.rs;
    const grupos = { A: [], B: [] };
    for (const g of ['A', 'B']) grupos[g] = E.rs.grupos[g].map((x) => {
      const o = [1, 2].map((q) => { const k = `${g}:${x.num}:${q}`; return vale(k) ? ele[k] : null; });
      if (!o[0] && !o[1]) return x;
      const base = RS.parejaDe(x);
      if (!base) return x;
      return { ...x, jug: [0, 1].map((i) => (o[i] ? { nombre: o[i].n.trim(), apellido1: (o[i].a || '').trim() || null, ...((o[i].a2 || '').trim() ? { apellido2: o[i].a2.trim() } : {}), completo: nombreCompleto(o[i].n.trim(), (o[i].a || '').trim(), (o[i].a2 || '').trim()) } : base[i])) };
    });
    return { ...E.rs, grupos };
  }
  const nombresEscritosMal = () => { const n = E.nom; return !!n && Object.values(n.elegidos).some((e) => (e.otro ? !escritoValido(e) : false)); };

  // El plan del paso 4.2: qué se guarda en el archivo de nombres. { texto, guardar, ops }.
  function planNombres() {
    const n = E.nom;
    if (!n || (E.modo === 'resumen' && E.rs && (E.rs.final === false || E.rs.incompleto))) return null;      // en juego o incompleto: no se guardan nombres
    if (n.estado !== 'ok') return { texto: [`No se guardan nombres: ${n.msg}`], guardar: false, ops: [] };
    if (!n.puedeGuardar) return { texto: ['No se guardan nombres: el token solo puede leer programas-domino (falta «Contents: Read and write»).'], guardar: false, ops: [] };
    const nuevos = E.modo === 'resumen' && n.vista ? n.vista.ops : E.modo === 'ranking' ? [...(n.opsExcel || []), ...(n.opsCodigos || []), ...opsRankingElegidos()] : [];
    const antes = n.nuevo ? NM.aplicar(NM.vacio(), n.ops0) : n.datos, despues = NM.aplicar(antes, nuevos);
    const c = NM.resumenCambios(antes, despues), cambiaNom = NM.aTexto(despues) !== NM.aTexto(NM.aplicar(antes, nuevos.filter((o) => o.op !== 'nombre')));      // lo elegido para este campeonato
    const hay = (n.nuevo && n.ops0.length > 0) || c.nuevos > 0 || c.registros > 0 || c.codigos > 0 || cambiaNom;
    const texto = hay ? [...NM.textoPlan(c, n.nuevo && n.ops0.length ? n.creado : null, E.modo === 'ranking' ? 'formas' : undefined), ...(cambiaNom ? ['Se guarda cómo sale cada persona que has cambiado en este campeonato.'] : [])] : [n.nuevo ? 'Todavía no hay nada que guardar en el archivo de nombres.' : 'El archivo de nombres no cambia.'];
    return { texto, guardar: hay, ops: [...(n.nuevo ? n.ops0 : []), ...nuevos] };
  }
  function pintarPlanNombres() {
    const p = planNombres();
    poner($('#nombres-plan'), p ? el('p', { class: 'nota sin-margen', id: 'nombres-plan-texto' }, el('b', null, 'Nombres de los jugadores. '), p.texto.join(' ')) : null);
  }
  const pasosNombres = (p) => (p && p.guardar ? [{ privado: true, txt: 'Guardar los nombres de los jugadores en programas-domino (privado)', fn: async () => { const r = await M.guardarNombres(p.ops); Object.assign(E.nom, { datos: r.datos, nuevo: false, ops0: [] }); } }, { privado: true, txt: 'Añadir su línea a DESCARGAS.md (nombres de los jugadores)', fn: () => M.anotarNombresEnDescargas(AR.fechaHoy()) }] : []);
  const conNombres = (final, p) => (p && p.guardar ? `${final} Nombres de los jugadores guardados en programas-domino.` : final);

  // Las tarjetas: una por jugador con más de un nombre conocido. Cambiar una opción repinta la revisión y devuelve el foco a esa opción.
  const idDe = (t) => String(t).replace(/[^A-Za-z0-9:_-]+/g, '_');
  function grupoOpciones(nombre, leyenda, opciones, sel, alElegir, extra) {
    const hijos = opciones.map((o) => {
      const id = `${nombre}-${o.id || idDe(o.v || 'archivo')}`, r = el('input', { type: 'radio', name: nombre, id, value: o.v, checked: o.v === sel });
      r.addEventListener('change', () => { if (r.checked) { alElegir(o.v); repintarNombres(id); } });
      return el('div', { class: 'nom-op' }, r, el('div', { class: 'nom-op-texto' }, el('label', { for: id }, o.t), o.v === 'otro' && o.v === sel ? o.campos : null));
    });
    return el('fieldset', { class: 'nom-grupo' }, el('legend', null, leyenda), extra || null, hijos);
  }
  function camposEscritos(nombre, e, alCambiar) {
    const campo = (k, rot, ph) => {
      const id = `${nombre}-${k}`, inp = el('input', { type: 'text', id, maxlength: MAX_NOM, autocomplete: 'off', value: e[k] || '', placeholder: ph, 'aria-label': rot });
      inp.addEventListener('input', () => { e[k] = inp.value; alCambiar(); });
      return inp;
    };
    return el('div', { class: 'nom-otro' }, campo('n', 'Nombre', 'Nombre'), campo('a', 'Primer apellido', 'Primer apellido'), campo('a2', 'Segundo apellido', 'Segundo apellido (si lo tiene)'));
  }
  function repintarNombres(foco) {
    pintarResumen();
    const x = foco && document.getElementById(foco);
    if (x) x.focus();
  }
  function tarjetaNombre(c) {
    const n = E.nom, j = jugadorDe(c.cod), s = c.s;
    // en la página de este campeonato
    const ele = n.elegidos[s.clave], vale = ele && ele.cod === c.cod ? ele : null;
    const archivo = c.opciones[0], guardado = c.corr ? talCual(textoN(c.corr.a)) : null, conflicto = !!c.corr && !c.igual && guardado !== archivo.k;
    const selPag = !vale ? (n.quitadas.has(s.clave) && conflicto ? 'olvidar' : '') : vale.otro ? 'otro' : talCual(textoN(vale)) === archivo.k ? '' : 'f:' + talCual(textoN(vale));
    const rotulo = (o) => `${o.k} · ${[...o.etiquetas].join(', ')}`;
    const paginaOps = [{ v: '', t: rotulo(archivo) + (c.corr && c.igual ? ' (olvidar lo guardado)' : '') },
      ...(conflicto ? [{ v: 'olvidar', t: 'El del archivo, y olvidar lo guardado' }] : []),
      ...c.opciones.slice(1).map((o, i) => ({ v: 'f:' + o.k, id: 'f' + i, t: rotulo(o) })), { v: 'otro', t: 'Escribir otro', campos: vale && vale.otro ? camposEscritos(`nom-pag-${idDe(s.clave)}-otro`, vale, () => refrescarNombres()) : null }];
    const alPag = (v) => {
      if (v === 'olvidar') elegirNombre(c, archivo, true);
      else if (v === 'otro') { n.quitadas.delete(s.clave); n.elegidos[s.clave] = { cod: c.cod, otro: true, n: c.pagina[0] || '', a: c.pagina[1] || '', a2: c.pagina[2] || '' }; }
      else elegirNombre(c, c.opciones.find((o) => (v ? 'f:' + o.k === v : o.archivo)), c.igual);
    };
    return el('div', { class: 'nom-tarjeta', 'data-cod': c.cod },
      el('h4', null, j ? etiquetaJ(j) : c.cod), el('p', { class: 'nota sin-margen' }, `Pareja ${s.num} (grupo ${s.grupo}), jugador ${s.quien}: en el archivo viene como «${s.texto}».`),
      conflicto ? el('p', { class: 'nota caja', id: 'nom-conflicto-' + idDe(s.clave) }, `Ojo: para este campeonato tenías guardado que saliera como «${textoN(c.corr.a)}», pero el archivo ahora trae otro nombre (antes «${textoN(c.corr.de)}»). Elige cuál sale. Mientras no elijas, sale el del archivo y no se toca lo guardado.`) : null,
      grupoOpciones(`nom-pag-${idDe(s.clave)}`, 'En la página de este campeonato', paginaOps, selPag, alPag));
  }
  // Pone a una persona uno de sus nombres. El del archivo no lleva elección; `olvidar`: además se quita lo guardado para este torneo.
  function elegirNombre(c, o, olvidar) {
    const n = E.nom, cl = c.s.clave;
    n.quitadas.delete(cl);
    if (o.archivo) { delete n.elegidos[cl]; if (c.corr && olvidar) n.quitadas.add(cl); return; }
    n.elegidos[cl] = { cod: c.cod, n: o.n, a: o.a, a2: o.a2, ...(c.corr && talCual(textoN(c.corr.a)) === o.k ? { guardada: true } : {}) };
  }
  // Los dos botones para todos a la vez. Nada se guarda hasta confirmar la subida; «Deshacer» vuelve a lo de antes del último botón pulsado.
  function todosComo(cards, sin, como) {
    const n = E.nom, antes = { elegidos: Object.fromEntries(Object.entries(n.elegidos).map(([k, e]) => [k, { ...e }])), quitadas: new Set(n.quitadas) };
    const estado = (c) => { const e = n.elegidos[c.s.clave]; return `${e && e.cod === c.cod && escritoValido(e) ? talCual(textoN(e)) : c.opciones[0].k}|${n.quitadas.has(c.s.clave)}`; };
    let cambiadas = 0;
    for (const c of cards) {
      const previo = estado(c), o = como === 'ranking' ? c.opciones.find((x) => x.ranking) : c.opciones[0];
      if (o) elegirNombre(c, o, true);
      if (estado(c) !== previo) cambiadas++;
    }
    const hecho = !cambiadas ? 'No había nada que cambiar.' : cambiadas === 1 ? 'Cambiada 1 persona.' : `Cambiadas ${cambiadas} personas.`;
    const resto = como !== 'ranking' || !sin ? '' : sin === 1 ? ' 1 no tiene nombre en el ranking: se queda como estaba.' : ` ${sin} no tienen nombre en el ranking: se quedan como estaban.`;
    n.masivo = { texto: hecho + resto, antes: cambiadas ? antes : null };
  }
  function masivoUI(v) {
    const n = E.nom, m = n.masivo;
    const boton = (id, texto, fn, foco) => el('button', { type: 'button', id, class: 'boton sec', onclick: () => { fn(); repintarNombres(foco || id); } }, texto);
    return el('div', { id: 'nom-masivo' },
      el('div', { class: 'acciones' }, boton('nom-todos-torneo', 'Todos como en este torneo', () => todosComo(v.cards, v.sin, 'torneo')), boton('nom-todos-ranking', 'Todos como en el ranking', () => todosComo(v.cards, v.sin, 'ranking'))),
      m ? el('p', { class: 'nota caja', id: 'nom-masivo-aviso', role: 'status' }, m.texto) : null,
      m && m.antes ? el('div', { class: 'acciones sin-margen' }, boton('nom-deshacer', 'Deshacer', () => { Object.assign(n, { elegidos: m.antes.elegidos, quitadas: m.antes.quitadas, masivo: null }); }, 'nom-todos-torneo')) : null);
  }
  // Torneos publicados de los que el archivo de nombres no tiene anotado ningún jugador (el que se está subiendo no cuenta). Sale del índice y del archivo, ya leídos: no se abre ningún torneo.
  function avisoSinAnotar(datos, wActual) {
    const anotados = new Set([...Object.values(datos.jugadores).flatMap((j) => j.formas), ...datos.no_federados].map((x) => x.w));
    const k = (((E.indices && E.indices.web) || {}).torneos || []).filter((t) => t && conJugadores(t) && M.ID_OK.test(t.id || '') && t.id !== wActual && !anotados.has(t.id)).length;
    return k ? el('p', { class: 'nota caja', id: 'nombres-sin-anotar' }, `${k === 1 ? 'Hay 1 torneo publicado' : `Hay ${k} torneos publicados`} con los nombres sin anotar: aquí puede faltar algún nombre. Se anotan en el apartado 6, con «Revisar nombres de los campeonatos publicados».`) : null;
  }
  function refrescarNombres() {
    const n = E.nom;
    const aviso = $('#nombres-mal'), mal = nombresEscritosMal();
    if (aviso) { aviso.hidden = !mal; aviso.textContent = mal ? AVISO_NOMBRE_MAL : ''; }
    pintarPlanNombres();
    if (n) actualizarBotonResumen();
  }
  function nombresUI(b) {
    const n = E.nom;
    if (!n) return [];
    const t = el('h3', { class: 'subtitulo' }, 'Nombres de los jugadores');
    if (n.estado !== 'ok') return [t, el('p', { class: 'nota caja', id: 'nombres-aviso' }, `No recuerdo ni guardo nombres esta vez: ${n.msg}`)];
    if (!E.ix || E.ix.errores.length) return [t, el('p', { class: 'nota', id: 'nombres-aviso' }, 'Sin el Excel del ranking no sé quién es cada jugador, así que no propongo ni guardo nombres. Elígelo arriba, en «Para el ranking».')];
    const v = n.vista;
    const cards = v ? v.cards : [];
    return [t, n.nota ? el('p', { class: 'nota caja', id: 'nombres-nota' }, n.nota) : null,
      cards.length ? el('p', { class: 'nota' }, 'En la página de este campeonato, cada persona sale como se registró en él. Si consta con otro nombre en el ranking o en otro torneo, puedes elegir cuál sale. En el ranking sale siempre el nombre del Excel de la Federación; las otras formas salen en la ficha del jugador. Lo que cambies aquí se guarda al confirmar.')
        : el('p', { class: 'nota', id: 'nombres-aviso' }, 'Nadie tiene todavía más de un nombre conocido: no hay nada que elegir. Lo de este campeonato se anota al confirmar.'),
      v ? avisoSinAnotar(n.datos, v.cam.w) : null,
      el('p', { class: 'nota caja', id: 'nombres-mal', hidden: !nombresEscritosMal() }, nombresEscritosMal() ? AVISO_NOMBRE_MAL : ''),
      cards.length ? masivoUI(v) : null,
      cards.map(tarjetaNombre)];
  }

  /* ---------- apartado 6: revisar los nombres de los campeonatos ya publicados ---------- */
  // Los jugadores de un campeonato publicado como «sitios» (campeonato, nº de pareja o jugador, 1 o 2) para el mismo reconocimiento que usa la subida de un archivo.
  const nombreDeJson = (p, k) => [p['j' + k + '_nombre'], p['j' + k + '_apellido1'], p['j' + k + '_apellido2']].filter(Boolean).join(' ');
  function slotsDe(torneo, actual) {
    const c = String(torneo.nombre || torneo.id).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120), f = isoDe(torneo.fecha), out = [];
    for (const p of (actual && actual.participantes) || []) for (const q of [1, 2]) {
      const texto = nombreDeJson(p, q);
      if (texto) out.push({ clave: `${torneo.id}|${p.id}|${q}`, w: torneo.id, c, f, num: p.id, quien: q, texto, tipo: torneo.tipo });
    }
    return out;
  }
  E.rev = null;
  async function revisarPublicados() {
    const caja = $('#revision-nombres'), falla = (t, extra) => poner(caja, el('p', { class: 'nota caja', id: 'rev-aviso' }, t), extra || null);
    poner(caja, el('p', { class: 'nota' }, 'Leyendo lo publicado…'));
    try {
      if (!(await requisitosNombres(falla, () => Espera.tarea('revisar-nombres', 'Revisando los nombres…', revisarPublicados)))) return;
      const n = E.nom6;
      const web = await M.leer('web', 'datos/indice.json');
      const entradas = ((web && web.json.torneos) || []).filter((t) => M.ID_OK.test(t.id || ''));
      const torneos = [], rankings = [];
      for (const t of entradas) {
        const a = await M.leer('web', `datos/${t.id}/actual.json`);
        if (!a) continue;
        if (t.tipo === 'ranking') rankings.push({ t, actual: a.json }); else if (conJugadores(t)) torneos.push({ t, actual: a.json, slots: slotsDe(t, a.json) });
      }
      const base = n.nuevo ? NM.aplicar(NM.vacio(), n.ops0) : n.datos;
      E.rev = { torneos, rankings, slots: torneos.flatMap((x) => x.slots), dec: {}, mismos: {}, base, ops0: n.nuevo ? n.ops0 : [] };
      pintarRevisionNombres();
    } catch (e) { if (!siCaduco(e)) falla(e.message); }
  }
  // `conMismos`: con lo que el árbitro ha contestado de los nombres sin licencia repetidos (sí → se unen; no → distintas). Sin eso salen las preguntas, que siguen a la vista mientras se contesta.
  function opsDeRevision(conMismos = true) {
    const R = E.rev, r = R.r;
    const rk = R.rankings.flatMap((x) => NM.opsRanking(x.actual, E.ix));
    return [...R.ops0, ...NM.opsReconocidos(r.listos, E.ix), ...rk, ...(conMismos ? Object.entries(R.mismos).map(([t, si]) => ({ op: 'mismo', t, si })) : [])];
  }
  // El mismo nombre sin licencia en campeonatos distintos: el programa no los une solo. Cada pregunta dice dónde se vio, trae su respuesta propuesta (la misma persona) y no vale hasta que se contesta.
  function dudasNfUI(dudas) {
    const R = E.rev, sinContestar = dudas.filter((q) => R.mismos[q.k] === undefined);
    const contestar = (k, si) => { R.mismos[k] = si; pintarRevisionNombres(); };
    const resp = (q, si, txt) => { const marcado = R.mismos[q.k] === si; return el('button', { type: 'button', class: marcado ? 'boton' : 'boton sec', 'aria-pressed': String(marcado), 'data-resp': si ? 'si' : 'no', onclick: () => contestar(q.k, si) }, txt); };
    return [el('p', { class: 'nota sin-margen', id: 'rev-dudas' }, el('b', null, dudas.length === 1 ? 'Un nombre sin licencia sale en más de un campeonato.' : `${dudas.length} nombres sin licencia salen en más de un campeonato.`),
      ' El programa no los une por llamarse igual: dime si es la misma persona. Lo que contestes se guarda y no se vuelve a preguntar.'),
    sinContestar.length ? el('div', { class: 'acciones' }, btn(sinContestar.length === 1 ? 'Confirmar la propuesta: la misma persona' : `Confirmar las ${sinContestar.length} propuestas: la misma persona`, () => { for (const q of sinContestar) R.mismos[q.k] = true; pintarRevisionNombres(); })) : null,
    dudas.map((q) => {
      const r = R.mismos[q.k], donde = q.personas.flatMap((p) => p.campeonatos).map(dondeForma);
      return el('div', { class: 'dudas-nf', 'data-nombre': q.k },
        el('div', null, el('b', null, `«${q.t}»`), ` sin licencia, en ${donde.length === 2 ? donde.join(' y en ') : donde.join(', ')}.`),
        el('p', { class: 'nota sin-margen recordada' }, r === undefined ? 'Propuesta: es la misma persona.' : r ? 'Contestado: es la misma persona. Se une al guardar.' : 'Contestado: son personas distintas. Se anota al guardar.'),
        el('div', { class: 'acciones sin-margen' }, resp(q, true, 'Es la misma persona'), resp(q, false, 'Son personas distintas')));
    })];
  }
  function pintarRevisionNombres() {
    const R = E.rev, caja = $('#revision-nombres');
    R.r = NM.reconocer(R.slots, E.ix, R.base, LP, R.dec);
    const r = R.r, ops = opsDeRevision(), despues = NM.aplicar(R.base, ops), c = NM.resumenCambios(R.base, despues);
    const sin = r.pendientes.length, nT = R.torneos.length, nR = R.rankings.length;
    const resumen = [`He mirado ${nT === 1 ? '1 campeonato' : nT + ' campeonatos'}${nR ? ` y ${nR === 1 ? 'el ranking' : nR + ' rankings'}` : ''} de la web: ${R.slots.length} jugadores.`,
      sin ? `${sin === 1 ? 'Falta' : 'Faltan'} por identificar ${sin}.` : 'Todos los jugadores están identificados.'];
    const plan = NM.textoPlan(c, R.ops0.length ? NM.contar(NM.aplicar(NM.vacio(), R.ops0)) : null, 'formas');
    const dudas = NM.dudasNoFederados(NM.aplicar(R.base, opsDeRevision(false)));
    if (Object.keys(R.mismos).length) plan.push('Se guarda lo que has contestado de los nombres sin licencia repetidos.');
    const aplicarBtn = el('button', { type: 'button', class: 'boton', id: 'rev-aplicar', onclick: () => aplicarRevision() }, 'Guardar los nombres');
    poner(caja, el('p', { class: 'nota', id: 'rev-resumen' }, resumen.join(' ')),
      sin ? [el('p', { class: 'nota sin-margen' }, 'Los que dejes sin identificar no se tocan: puedes volver a revisar cuando quieras.'), pendientesUI({ pendientes: r.pendientes }, CTX_REVISION)] : null,
      dudas.length ? dudasNfUI(dudas) : null,
      el('p', { class: 'nota caja', id: 'rev-plan' }, plan.join(' ')), el('div', { class: 'acciones' }, aplicarBtn));
  }
  async function aplicarRevision() {
    const R = E.rev, msg = 'Códigos de persona de los campeonatos publicados';
    const ops = opsDeRevision(), boton = $('#rev-aplicar');
    boton.disabled = true;
    const pasos = [
      { txt: 'Guardar los nombres en programas-domino (privado)', fn: async () => {
        if (!R.ops0.length && NM.aTexto(NM.aplicar(R.base, ops)) === NM.aTexto(R.base)) return;                     // nada que anotar: el archivo no se toca
        const x = await M.guardarNombres(ops); Object.assign(E.nom6, { datos: x.datos, nuevo: false, ops0: [] });
      } },
      sinCodigos(M.pasoPersonasLote(R.torneos.map((x) => ({ id: x.t.id, participantes: M.participantesDe(x.actual) })), msg, { limpiar: true })),
      ...R.rankings.map((x) => ({ txt: `Poner al día el ranking «${x.t.nombre || x.t.id}»`, fn: async () => {
        const n = await M.leerNombres();
        if (!n) return;
        // Se escribe con el sha de lo que se acaba de leer; si otra mesa lo cambió entre medias, se vuelve a leer y a calcular (nunca se escribe lo calculado con una lectura vieja).
        await M.reescribir('web', `datos/${x.t.id}/actual.json`, (j) => {
          const doc = conVersionRanking(NM.aplicarARanking(j, E.ix, n.datos).doc);
          return RK.aTexto(doc) !== RK.aTexto(j) ? RK.aTexto(doc) : null;                                // `publicado` se queda como estaba
        }, msg);
      } })),
    ];
    const ok = await correr(pasos, { pre: $('#nombres-registro'), acc: $('#nombres-reintento') }, 'Nombres guardados. La web los usará en uno o dos minutos.', async () => { await Espera.tarea('revisar-nombres', 'Revisando los nombres…', revisarPublicados); });
    if (!ok && $('#rev-aplicar')) $('#rev-aplicar').disabled = false;
  }
  /* ---------- apartado 6: una persona (buscarla y cambiar cómo sale) ---------- */
  // Lo que hace falta antes de tocar nombres: token con permiso, contraseña abierta, el Excel del ranking y el archivo de nombres leído. `falla` pinta el motivo; devuelve true si se puede seguir.
  async function requisitosNombres(falla, reintentar) {
    if (!M.token.obtener()) { falla('Pega primero el token en el paso 1.'); return false; }
    if (!M.claveAbierta) { falla('Abre antes la contraseña de la web (paso 2): hace falta para leer lo que está publicado.'); return false; }
    E.prog = await M.acceso('prog');
    if (!E.prog.ok) { falla(`No puedo mirar los nombres: el token no llega a programas-domino (${E.prog.msg || 'falta «Repository access»'}).`); return false; }
    if (!E.prog.push) { falla('El token solo puede leer programas-domino. Para guardar los nombres le falta «Contents: Read and write».'); return false; }
    // Con el ranking en el panel, las licencias y el nombre en el ranking se cambian en «8. Ranking» y aquí se busca en sus datos
    try { E.enPanel = (await M.temporadasRanking()).length > 0; } catch (e) { if (!siCaduco(e)) falla(e.message); return false; }
    await asegurarRanking();
    if (!E.ix || E.ix.errores.length) {
      const campo = el('input', { type: 'file', id: 'rev-ranking-excel', accept: '.xlsx,.xlsm', 'aria-label': 'Elegir el Excel del ranking' });
      campo.addEventListener('change', async (ev) => { await alElegirRanking(ev); await reintentar(); });
      falla('Hace falta el Excel del ranking para saber quién es cada jugador, y no lo encuentro en programas-domino. Elígelo aquí.', el('div', { class: 'acciones' }, campo));
      return false;
    }
    await cargarNombres({}, 'nom6');
    if (E.nom6.estado !== 'ok') { falla(`No puedo leer el archivo de nombres: ${E.nom6.msg}`); return false; }
    return true;
  }
  // mesa.js habla de códigos en el rótulo y en el error de su paso; en «Nombres y jugadores» no se enseñan.
  const sinCodigos = (p) => ({ txt: 'Poner al día las personas de la web (personas.json)', fn: () => p.fn().catch((e) => { e.message = e.message.replace('dar los códigos a la web', 'poner al día las personas de la web'); throw e; }) });
  const parteNombre = (p, q) => (p && p[`j${q}_nombre`] ? { n: p[`j${q}_nombre`], a: p[`j${q}_apellido1`] || '', a2: p[`j${q}_apellido2`] || '' } : null);
  const publicadoComo = (json, u, q) => parteNombre(((json && json.participantes) || []).find((p) => p.id === u), q);
  const textoN = (x) => (x ? nombreCompleto(x.n, x.a, x.a2) : '');
  const mismoN = (x, y) => talCual(textoN(x)) === talCual(textoN(y));
  const soloN = (x) => ({ n: x.n, a: x.a || '', a2: x.a2 || '' });
  const aOp = (x) => ({ n: String(x.n || '').trim(), a: String(x.a || '').trim(), ...(String(x.a2 || '').trim() ? { a2: String(x.a2).trim() } : {}) });
  const etiquetaPersona = (x) => { const n = NM.torneosDe(E.nom6.datos, x.cod).length; return `${x.nombre || 'Sin nombre'} · ${x.lics.length ? 'licencia ' + String(x.lics[0]).padStart(4, '0') : 'sin licencia de la FVD'} · ${n === 1 ? '1 campeonato' : n + ' campeonatos'}`; };
  // En qué campeonatos juega: para distinguir a dos personas que se llaman igual.
  const dondeJuega = (x) => NM.torneosDe(E.nom6.datos, x.cod).map(dondeForma).join(', ') || 'en ningún campeonato de la web';
  const botonesPersona = (r, clase, pulsar) => el('ul', { class: 'personas-lista', id: clase }, r.map((x) => {
    const t = etiquetaPersona(x), repetida = r.filter((y) => etiquetaPersona(y) === t).length > 1;
    return el('li', null, el('button', { type: 'button', class: 'boton sec persona-op', 'data-cod': x.cod, onclick: () => pulsar(x) }, repetida ? `${t}: ${dondeJuega(x)}` : t));
  }));
  const cajaP = () => $('#persona-ficha');
  const avisoP = (t, id) => poner($('#persona-lista'), el('p', { class: 'nota caja', id: id || 'persona-aviso' }, t));
  E.per = null;

  async function buscarPersona() {
    const caja = $('#persona-lista'), q = $('#persona-buscar').value.trim();
    poner(cajaP());
    const falla = (t, extra) => poner(caja, el('p', { class: 'nota caja', id: 'persona-aviso' }, t), extra || null);
    if (!q) { poner(caja, el('p', { class: 'nota', id: 'persona-aviso' }, 'Escribe un nombre o una licencia.')); return; }
    poner(caja, el('p', { class: 'nota' }, 'Buscando…'));
    try {
      if (!(await requisitosNombres(falla, buscarPersona))) return;
      const r = NM.buscarPersonas(E.nom6.datos, E.ix, q, 20);
      if (!r.length) { poner(caja, el('p', { class: 'nota', id: 'persona-aviso' }, 'No encuentro a nadie con eso. Prueba con un apellido o con la licencia (por ejemplo 0921).')); return; }
      poner(caja, el('p', { class: 'nota sin-margen', id: 'persona-aviso' }, r.length === 1 ? 'He encontrado a 1 persona.' : `He encontrado ${r.length} personas.`),
        botonesPersona(r, 'persona-resultados', (x) => Espera.tarea('abrir-persona', 'Leyendo su ficha…', () => abrirPersona(x.cod))));
      if (r.length === 1) await abrirPersona(r[0].cod);
    } catch (e) { if (!siCaduco(e)) falla(e.message); }
  }
  // Los rankings publicados con la fila de esa persona: [{ t, fila }].
  async function rankingsDe(cod, d) {
    const web = await M.leer('web', 'datos/indice.json'), out = [];
    for (const t of ((web && web.json.torneos) || []).filter((x) => x.tipo === 'ranking' && M.ID_OK.test(x.id || ''))) {
      const a = await M.leer('web', `datos/${t.id}/actual.json`), fila = a && (a.json.ranking || []).find((f) => f.codigo && NM.codigoVigente(d, f.codigo) === cod);
      if (fila) out.push({ t, fila: { n: fila.nombre || '', a: fila.apellido1 || '', a2: fila.apellido2 || '' } });
    }
    return out;
  }
  async function abrirPersona(cod, aviso) {
    const caja = cajaP();
    poner(caja, el('p', { class: 'nota' }, 'Leyendo su ficha…'));
    try {
      const d = E.nom6.datos, x = NM.listaPersonas(d, E.ix).find((z) => z.cod === cod);
      if (!x) { poner(caja, el('p', { class: 'nota caja', id: 'persona-aviso' }, 'Esa persona ya no existe: se unió a otra. Búscala otra vez.')); return; }
      const torneos = NM.torneosDe(d, cod), pub = {};
      for (const t of torneos) { const a = await M.leer('web', `datos/${t.w}/actual.json`); pub[t.w] = a ? publicadoComo(a.json, t.u, t.q) : null; }
      const rk = await rankingsDe(cod, d);
      E.per = { cod, x, torneos, pub, rk, form: {}, unir: null, sep: new Set(), aviso: aviso || '' };
      pintarPersona();
    } catch (e) { if (!siCaduco(e)) poner(caja, el('p', { class: 'nota caja', id: 'persona-aviso' }, e.message)); }
  }
  // Cómo sale ahora en un campeonato, cómo se apuntó, cómo lo manda la Federación (si es de la lista) y qué eligió el árbitro antes.
  const federada = (S) => S.x.p.j !== undefined;
  const nombreFed = (S) => (S.x.j ? { n: S.x.j.nombre, a: S.x.j.ap1 || '', a2: S.x.j.ap2 || '' } : null);
  function formTorneo(S, t) {
    const hoy = S.pub[t.w], orig = t.corr ? soloN(t.corr.de) : hoy, fed = nombreFed(S);
    const sel0 = !t.corr || mismoN(t.corr.a, orig) ? 'orig' : fed && mismoN(t.corr.a, fed) ? 'fed' : 'otro';
    const f = S.form[t.w] || (S.form[t.w] = { sel: sel0, ...(sel0 === 'otro' ? soloN(t.corr.a) : soloN(hoy || { n: '', a: '', a2: '' })) });
    return { f, hoy, orig, fed };
  }
  const objetivoDe = (f, orig, fed) => (f.sel === 'orig' ? orig : f.sel === 'fed' ? fed : aOp(f));
  function cajaOtro(id, f, alCambiar) {
    const campo = (k, rot, ph) => { const inp = el('input', { type: 'text', id: `${id}-${k}`, maxlength: MAX_NOM, autocomplete: 'off', value: f[k] || '', placeholder: ph, 'aria-label': rot }); inp.addEventListener('input', () => { f[k] = inp.value; if (alCambiar) alCambiar(); }); return inp; };
    return el('div', { class: 'nom-otro' }, campo('n', 'Nombre', 'Nombre'), campo('a', 'Primer apellido', 'Primer apellido'), campo('a2', 'Segundo apellido', 'Segundo apellido (si lo tiene)'));
  }
  function filaElegir(id, titulo, actual, f, opciones, guardar) {
    const sel = el('select', { id: `${id}-sel`, 'aria-label': titulo }, opciones.map((o) => el('option', { value: o.v, selected: o.v === f.sel }, o.t)));
    sel.addEventListener('change', () => { f.sel = sel.value; pintarPersona(`${id}-sel`); });
    return el('div', { class: 'nom-tarjeta persona-fila', id, 'data-w': id }, el('h4', null, titulo), el('p', { class: 'nota sin-margen' }, `Ahora sale como: ${actual || 'no lo he podido leer'}.`),
      el('div', { class: 'acciones sin-margen' }, sel), f.sel === 'otro' ? cajaOtro(id + '-otro', f) : null, el('div', { class: 'acciones' }, btn('Guardar', guardar, true)));
  }
  function pintarPersona(foco) {
    const S = E.per, caja = cajaP(), d = E.nom6.datos, fed = nombreFed(S);
    const cab = el('div', { class: 'nom-tarjeta', id: 'persona-cabecera', 'data-cod': S.cod }, el('h4', null, S.x.nombre || 'Sin nombre'),
      el('p', { class: 'nota sin-margen' }, federada(S) ? 'Tiene licencia de la FVD: está en la lista del ranking.' : 'No tiene licencia de la FVD.'),
      S.aviso ? el('p', { class: 'nota caja', id: 'persona-hecho' }, S.aviso) : null);
    // licencias
    const l = S.x.p.lic || {}, inLic = (k, rot) => el('input', { type: 'text', inputmode: 'numeric', id: `persona-lic-${k}`, maxlength: 5, value: l[k] ? String(l[k]).padStart(4, '0') : '', 'aria-label': rot, placeholder: rot });
    const licA = inLic('actual', 'Licencia actual'), licB = inLic('anterior', 'Licencia anterior');
    const lics = E.enPanel ? el('p', { class: 'nota caja', id: 'persona-en-panel' }, `${S.x.lics.length ? `Licencias: ${S.x.lics.map((n) => String(n).padStart(4, '0')).join(', ')}. ` : ''}La licencia y el nombre en el ranking se cambian en «8. Ranking».`)
      : el('div', { class: 'nom-tarjeta', id: 'persona-lics' }, el('h4', null, 'Licencias'),
      el('p', { class: 'nota sin-margen' }, `${S.x.lics.length ? `Ahora tiene: ${S.x.lics.map((n) => String(n).padStart(4, '0')).join(', ')}.` : 'No hay ninguna licencia apuntada.'} Escribe aquí solo lo que haya que corregir (el número sin «46/»). Si lo dejas vacío, vale lo de la lista.`),
      el('div', { class: 'acciones sin-margen' }, licA, licB), el('div', { class: 'acciones' }, btn('Guardar las licencias', () => guardarLicencias(licA.value, licB.value), true)));
    // nombre en cada campeonato
    const filas = S.torneos.map((t) => {
      const { f, hoy, orig, fed: fd } = formTorneo(S, t), id = `persona-t-${idDe(t.w)}`;
      if (!hoy) return el('div', { class: 'nom-tarjeta persona-fila', id }, el('h4', null, dondeForma(t)), el('p', { class: 'nota sin-margen' }, 'Este campeonato ya no está en la web o no encuentro a esta persona en él.'));
      const ops = [{ v: 'orig', t: `Como se apuntó: ${textoN(orig)}` }, ...(fd && !mismoN(fd, orig) ? [{ v: 'fed', t: `Como lo manda la Federación: ${textoN(fd)}` }] : []), { v: 'otro', t: 'Escribir otro' }];
      return filaElegir(id, dondeForma(t), textoN(hoy), f, ops, () => guardarNombreTorneo(t));
    });
    // nombre en el ranking
    const rkIn = E.enPanel ? null : S.rk[0], rcorr = S.x.p.nom && S.x.p.nom.rk;
    let rkFila = null;
    if (rkIn) {
      const orig = rcorr ? soloN(rcorr.de) : rkIn.fila, f = S.form.rk || (S.form.rk = { sel: rcorr && !mismoN(rcorr.a, orig) ? 'otro' : 'orig', ...soloN(rcorr ? rcorr.a : rkIn.fila) });
      rkFila = filaElegir('persona-rk', 'En el ranking', textoN(rkIn.fila), f, [{ v: 'orig', t: `Como viene en el Excel: ${textoN(orig)}` }, { v: 'otro', t: 'Escribir otro' }], () => guardarNombreRanking(rkIn, orig));
    }
    const hijos = [cab, lics, el('h3', { class: 'subtitulo' }, 'Cómo sale su nombre'),
      el('p', { class: 'nota sin-margen' }, 'Cada campeonato y el ranking se cambian por separado. Cambiar uno no toca los otros ni los resultados.'),
      filas.length ? filas : el('p', { class: 'nota' }, 'Todavía no sale en ningún campeonato de la web.'), rkFila || (E.enPanel ? null : el('p', { class: 'nota', id: 'persona-sin-ranking' }, 'No sale en el ranking publicado.')),
      uiUnir(S), uiSeparar(S)];
    poner(caja, hijos);
    const x = foco && document.getElementById(foco);
    if (x) x.focus();
  }
  // Unir con otra persona
  function uiUnir(S) {
    const campo = el('input', { type: 'text', id: 'persona-unir-buscar', 'aria-label': 'Buscar a la otra persona', placeholder: 'Nombre o licencia de la otra persona', autocomplete: 'off', value: S.unirQ || '' });
    const lista = el('div', { id: 'persona-unir-lista' });
    const buscar = () => {
      S.unirQ = campo.value.trim();
      const r = NM.buscarPersonas(E.nom6.datos, E.ix, S.unirQ, 8).filter((x) => x.cod !== S.cod);
      poner(lista, !S.unirQ ? null : r.length ? botonesPersona(r, 'persona-unir-resultados', (x) => { S.unir = x.cod; pintarPersona('persona-unir-ok'); }) : el('p', { class: 'nota' }, 'No encuentro a nadie con eso.'));
    };
    campo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); buscar(); } });
    let confirmar = null;
    if (S.unir) {
      const o = NM.listaPersonas(E.nom6.datos, E.ix).find((x) => x.cod === S.unir);
      if (o) {
        const dos = federada(S) && o.p.j !== undefined, op = { op: 'unir', a: S.cod, b: o.cod };
        confirmar = el('div', { class: 'nom-tarjeta', id: 'persona-unir-confirmar' }, el('h4', null, 'Unir con ' + (o.nombre || 'otra persona')),
          dos ? el('p', { class: 'nota caja', id: 'persona-unir-no' }, 'Las dos tienen licencia de la FVD y están en la lista del ranking: son dos personas y no se pueden unir.')
            : [el('p', { class: 'nota sin-margen' }, `Esta ficha: ${etiquetaPersona(S.x)}: ${dondeJuega(S.x)}.`), el('p', { class: 'nota sin-margen' }, `La otra: ${etiquetaPersona(o)}: ${dondeJuega(o)}.`),
              el('p', { class: 'nota sin-margen' }, 'Quedará una sola persona, con los nombres y los campeonatos de las dos. Quien tenga guardada a cualquiera de las dos con «Soy yo» la seguirá encontrando.'),
              el('div', { class: 'acciones' }, btn('Unirlas', () => unirPersonas(op, o), true), btn('No unir', () => { S.unir = null; pintarPersona('persona-unir-buscar'); }))]);
      }
    }
    return el('div', { class: 'nom-tarjeta', id: 'persona-unir' }, el('h4', null, 'Unir con otra persona'),
      el('p', { class: 'nota sin-margen' }, 'Si es la misma persona y la web la tiene dos veces (por ejemplo, con el nombre mal escrito), búscala y únelas.'),
      el('div', { class: 'acciones sin-margen' }, campo, btn('Buscar', buscar)), lista, confirmar ? el('div', { id: 'persona-unir-ok', tabindex: -1 }, confirmar) : null);
  }
  // Separar lo que se unió por error
  function uiSeparar(S) {
    // Un nombre por casilla: «Pepe Gil» en tres campeonatos es una sola casilla.
    const por = new Map();
    for (const { x } of NM.formasDePersona(E.nom6.datos, S.cod)) { const k = NM.norm(x.t); (por.get(k) || por.set(k, { k, t: x.t, items: [] }).get(k)).items.push(x); }
    const grupos = [...por.values()];
    if (grupos.length < 2) return null;
    const lista = grupos.map((g, i) => {
      const id = `persona-sep-${i}`, c = el('input', { type: 'checkbox', id, checked: S.sep.has(g.k) });
      c.addEventListener('change', () => { c.checked ? S.sep.add(g.k) : S.sep.delete(g.k); pintarPersona(id); });
      return el('div', { class: 'nom-op' }, c, el('div', { class: 'nom-op-texto' }, el('label', { for: id }, `${g.t} · ${g.items.length === 1 ? dondeForma(g.items[0]) : g.items.length + ' veces: ' + g.items.map((x) => `«${x.c || 'otro campeonato'}»`).join(', ')}`)));
    });
    const marcados = grupos.filter((g) => S.sep.has(g.k)), todos = marcados.length === grupos.length;
    // Si aquí se unió a alguien, quien guardó a la última con «Soy yo» se va con la persona nueva (la opción por defecto de la orden «separar»).
    const viejos = S.x.p.alias || [];
    return el('div', { class: 'nom-tarjeta', id: 'persona-separar' }, el('h4', null, 'Separar'),
      el('p', { class: 'nota sin-margen' }, 'Si esta ficha mezcla a dos personas, marca los nombres que son de la otra. Pasarán a una persona nueva.'),
      viejos.length ? el('p', { class: 'nota sin-margen', id: 'persona-sep-soyyo' }, 'Quien tenga guardada con «Soy yo» a la última persona que uniste aquí pasará a la persona nueva.') : null,
      lista, todos ? el('p', { class: 'nota caja', id: 'persona-sep-aviso' }, 'Deja al menos uno sin marcar: esta persona tiene que quedarse con alguno.') : null,
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'persona-separar-boton', disabled: !marcados.length || todos, onclick: () => separarPersona(marcados.flatMap((g) => g.items), viejos.slice(-1)) }, marcados.length === 1 ? 'Separar el nombre marcado' : 'Separar los nombres marcados')));
  }

  // Lo que se hace al guardar: los pasos se pueden repetir, y al terminar se vuelve a leer la ficha.
  const MSG_PERSONA = 'Nombres y códigos de personas';
  function pasosPersona({ ops = [], torneo = null, torneos = [], ranking = false, rkNombre = null, alias = false }) {
    const pasos = [];
    if (ops.length) pasos.push({ txt: 'Guardar el cambio en el archivo de nombres (privado)', fn: async () => { const x = await M.guardarNombres(ops); Object.assign(E.nom6, { datos: x.datos, nuevo: false, ops0: [] }); } });
    // `de` es como sale al abrir la ficha: cada archivo del campeonato que ya salga como `a` no se toca, así que un reintento termina los que faltaban.
    if (torneo) pasos.push({ txt: `Cambiar el nombre en «${torneo.c || torneo.w}»`, fn: async () => {
      const pl = await M.planCambiarNombres(torneo.w, [{ u: torneo.u, q: torneo.q, de: textoN(torneo.de), a: torneo.a }], MSG_PERSONA);
      for (const p of pl.pasos) await p.fn();
    } });
    if (torneos.length || alias) pasos.push(sinCodigos(M.pasoPersonasLote(async () => {                // al unir o separar, también si no sale en ningún campeonato: los alias de personas.json se reescriben enteros
      const items = [];
      for (const w of torneos) { const a = await M.leer('web', `datos/${w}/actual.json`); if (a) items.push({ id: w, participantes: M.participantesDe(a.json) }); }
      return items;
    }, MSG_PERSONA)));
    if (ranking) pasos.push({ txt: 'Poner al día el ranking', fn: async () => {
      const n = await M.leerNombres(), web = await M.leer('web', 'datos/indice.json');
      if (!n) return;
      for (const t of ((web && web.json.torneos) || []).filter((x) => x.tipo === 'ranking' && M.ID_OK.test(x.id || ''))) {
        await M.reescribir('web', `datos/${t.id}/actual.json`, (doc) => {
          let r = NM.aplicarARanking(doc, E.ix, n.datos).doc;
          if (rkNombre) r = NM.conNombreEnRanking(r, n.datos, rkNombre.cod, rkNombre.a);
          r = conVersionRanking(r);
          return RK.aTexto(r) !== RK.aTexto(doc) ? RK.aTexto(r) : null;           // `publicado` se queda como estaba
        }, MSG_PERSONA);
      }
    } });
    return pasos;
  }
  async function correrPersona(cod, pasos, final) {
    return correr(pasos, { pre: $('#nombres-registro'), acc: $('#nombres-reintento') }, final, async () => {
      await cargarNombres({}, 'nom6');
      await abrirPersona(NM.codigoVigente(E.nom6.datos, cod) || cod, final);
    });
  }
  async function guardarNombreTorneo(t) {
    const S = E.per, { f, hoy, orig, fed } = formTorneo(S, t), a = objetivoDe(f, orig, fed);
    if (f.sel === 'otro' && !escritoValido(a)) { avisoP(AVISO_NOMBRE_MAL); return; }
    const op = { op: 'nombre', cod: S.cod, en: t.w, de: soloN(orig), a: mismoN(a, orig) ? null : aOp(a) };
    if (mismoN(a, hoy) && (!!t.corr === !!op.a)) { avisoP('Ya sale así: no hay nada que cambiar.'); return; }
    await correrPersona(S.cod, pasosPersona({ ops: [op], torneo: { w: t.w, c: t.c, u: t.u, q: t.q, de: hoy, a: aOp(a) } }), `Listo: en «${t.c || t.w}» sale como ${textoN(a)}. La web lo enseñará en uno o dos minutos.`);
  }
  async function guardarNombreRanking(rkIn, orig) {
    const S = E.per, f = S.form.rk, a = f.sel === 'orig' ? orig : aOp(f);
    if (f.sel === 'otro' && !escritoValido(a)) { avisoP(AVISO_NOMBRE_MAL); return; }
    const op = { op: 'nombre', cod: S.cod, en: 'rk', de: soloN(orig), a: mismoN(a, orig) ? null : aOp(a) };
    await correrPersona(S.cod, pasosPersona({ ops: [op], ranking: true, rkNombre: { cod: S.cod, a: aOp(a) } }), `Listo: en el ranking sale como ${textoN(a)}.`);
  }
  async function guardarLicencias(a, b) {
    const S = E.per, num = (v) => (String(v).trim() === '' ? { ok: true } : /^\d{1,5}$/.test(String(v).trim()) && Number(v) > 0 ? { ok: true, n: Number(v) } : { ok: false });
    const x = num(a), y = num(b);
    if (!x.ok || !y.ok) { avisoP('Una licencia son solo cifras (hasta cinco), sin «46/».'); return; }
    await correrPersona(S.cod, pasosPersona({ ops: [{ op: 'lic', cod: S.cod, ...(x.n ? { actual: x.n } : {}), ...(y.n ? { anterior: y.n } : {}) }], ranking: true }), 'Licencias guardadas.');
  }
  const campeonatosDe = (d, cods) => [...new Set(cods.flatMap((c) => (d.personas && d.personas[c] ? NM.torneosDe(d, c).map((t) => t.w) : [])))];
  async function unirPersonas(op, otra) {
    const S = E.per, ws = campeonatosDe(E.nom6.datos, [S.cod, otra.cod]);
    await correrPersona(S.cod, pasosPersona({ ops: [op], torneos: ws, ranking: true, alias: true }), 'Listo: ahora es una sola persona. Lo que había guardado con «Soy yo» sigue valiendo.');
  }
  async function separarPersona(formas, alias) {
    const S = E.per, ws = campeonatosDe(E.nom6.datos, [S.cod]);
    await correrPersona(S.cod, pasosPersona({ ops: [{ op: 'separar', cod: S.cod, formas: formas.map((x) => ({ t: x.t, c: x.c, f: x.f })), alias }], torneos: ws, ranking: true, alias: true }), 'Listo: los nombres marcados son ahora otra persona.');
  }

  // Al publicar un campeonato desde su Excel: lo que se reconoce solo se anota; lo dudoso se deja para el apartado 6 (no bloquea la publicación).
  function pasosReconocer(clave, esReciente, js) {
    if (clave !== 'web' || !esReciente) return [];
    const ultimo = js[js.length - 1];
    return [{ privado: true, txt: 'Anotar los nombres de los jugadores en programas-domino (privado)', fn: async () => {
      try {
        if (!E.prog || !E.prog.ok || !E.prog.push) return;
        await asegurarRanking();
        if (!E.ix || E.ix.errores.length) return;
        const n = await M.leerNombres();
        if (!n) return;
        const slots = slotsDe({ id: ultimo.torneo.id, nombre: ultimo.torneo.nombre, fecha: ultimo.torneo.fecha, tipo: ultimo.torneo.tipo }, ultimo);
        const ops = NM.opsReconocidos(NM.reconocer(slots, E.ix, n.datos, LP, {}).listos, E.ix);
        if (ops.length) await M.guardarNombres(ops);
      } catch (e) { if (e.estado === 401) throw e; }
    } }];
  }

  /* ---------- el bloque para el ranking: lo mismo que leer_torneo.html (assets/leerpdf.js) ---------- */
  const librosRanking = (bytes) => XLSX.read(bytes, { type: 'array', sheets: ['Jugadores', 'Licencias', 'Torneos', 'Resultados'], ...LEER });
  const indiceDe = (bytes) => {
    const wb = librosRanking(bytes), ix = LP.leerJugadores(wb, XLSX);
    ix.torneos = LP.leerTorneos(wb);              // los que ya están cargados: para no repetir uno
    return ix;
  };
  // El Excel del ranking sale de programas-domino: el del árbitro (entregables/del_arbitro/ranking-fvd/) y, solo si no existe, la copia antigua de entregables/ranking/ (M.rankingExcel, el único
  // sitio que decide cuál); si no hay ninguno, lo elige el árbitro. Se lee en este ordenador: nunca se publica. Sirve para buscar jugadores, para el primer relleno de los nombres y para todo lo demás.
  async function asegurarRanking() {
    if (E.ix && E.ixDe !== 'datos') return;            // ya hay uno (el de otra subida o el que eligió el árbitro)
    if (!E.prog || !E.prog.ok) return;
    try {
      const temporada = (await M.temporadasRanking())[0], x = temporada && await M.leerDatosRanking(temporada);
      if (x) { Object.assign(E, { ix: RP.jugadoresDe(x.datos), ixBytes: null, ixDe: 'datos', ixNombre: temporada }); return; }
      const r = await M.rankingExcel();
      if (r) { E.ix = indiceDe(r.bytes); E.ixBytes = r.bytes; E.ixNombre = r.nombre; E.ixDe = r.copiaAntigua ? 'entregables' : 'arbitro'; }
    } catch (e) { if (e.estado === 401) throw e; }
  }
  async function alElegirRanking(ev) {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    try { E.ixBytes = new Uint8Array(await f.arrayBuffer()); E.ix = indiceDe(E.ixBytes); } catch (e) { E.ixBytes = null; E.ix = { jugadores: [], errores: ['✖ No se ha podido leer el Excel del ranking. ¿Es un Excel (.xlsx)?'], avisos: [] }; }
    E.ixNombre = f.name; E.ixDe = 'archivo'; E.dec = {};
    pintarResumen();
  }
  // La Hoja de resumen con la forma que lee armarAccess: nombres sueltos y licencia FVD (número) o NO.
  const licNum = (l) => { const x = RS.licencia(l); return x.tipo === 'fvd' ? x.n : 'NO'; };
  function comoAccess(rs) {
    const g = { A: [], B: [] };
    for (const k of ['A', 'B']) for (const x of rs.grupos[k].slice().sort((a, z) => Number(a.puesto) - Number(z.puesto))) {
      const par = RS.parejaDe(x);
      g[k].push({ puesto: Number(x.puesto), num: Number(x.num), pareja: x.pareja, nombres: par ? [par[0].completo, par[1].completo] : [String(x.pareja), ''], lic1: licNum(x.lic1), lic2: licNum(x.lic2) });
    }
    return { datos: rs.datos, grupos: g };
  }
  const aTsv = (filas) => filas.map((f) => f.map((v) => (v === null || v === undefined ? '' : String(v))).join('\t')).join('\n');
  // El bloque A:L según el tipo de archivo, o null si todavía no se puede (el PDF necesita el Excel del ranking).
  // Las retiradas que contestó la mesa en «Comprobar el formato» (columnas G a L del bloque): el PDF y el Excel de Access no las traen.
  function conRetiradas(b, rs) {
    const hay = rs.sust.length || [...rs.grupos.A, ...rs.grupos.B].some((x) => x.ret != null || x.caso != null);
    if (!b || !hay || !b.filas.length) return b;
    const rb = RS.bloque(rs);
    let k = 0;
    b.filas = rb.filas.map((f) => (f[3] === '' ? f : b.filas[k++].slice(0, 6).concat(f.slice(6))));
    b.tsv = aTsv(b.filas);
    b.avisos = b.avisos.filter((t) => !/no dice si hubo retiradas/.test(t)).concat('ℹ Las retiradas (columnas G a L) salen de lo que contestaste en «Comprobar el formato»: míralas antes de pegar.');
    return b;
  }
  function calcularBloque() {
    const rs = E.rs, ix = E.ix && !E.ix.errores.length ? E.ix : null;
    if (rs.origen === 'pdf') return ix ? conRetiradas(LP.armar(rs, ix, E.dec), rs) : null;
    if (rs.origen === 'access') return conRetiradas(LP.armarAccess(rs, ix, E.dec), rs);
    const rb = RS.bloque(rs);
    if (!ix) return { filas: rb.filas, tsv: rb.tsv, pendientes: [], resueltos: [], errores: [], avisos: rb.avisos.concat('ℹ Falta el Excel del ranking: las licencias no se han comprobado.'), cuentas: { parejas: rb.parejas } };
    // Hoja de resumen: A a F salen de comprobar contra el ranking; G a L (retiradas y sustituciones) son de la hoja.
    const b = LP.armarAccess(comoAccess(rs), ix, E.dec);
    b.avisos = b.avisos.filter((t) => !/no dice si hubo retiradas/.test(t));
    if (b.filas.length) { let k = 0; b.filas = rb.filas.map((f) => (f[3] === '' ? f : b.filas[k++].slice(0, 6).concat(f.slice(6)))); b.tsv = aTsv(b.filas); }
    return b;
  }
  const ESTADOS_PEND = { doble: '⚠ En el archivo no trae licencia 46/ (vacía u otra provincia), pero en el ranking hay un jugador con ese nombre y licencia FVD vigente ese día. ¿Es él?', ninguno: 'No está en la lista.',
    varios: 'Hay varios con ese nombre en la lista.', repetido: 'Sale dos veces en el archivo y en la lista solo hay uno con ese nombre.', revisar: 'Lo estás cambiando.' };
  const etiquetaJ = (j) => `${j.ap1} ${j.ap2}, ${j.nombre}`.replace(/ ,/, ',') + (j.vigente ? ` (${j.vigente})` : '');
  const decidir = (clave, valor) => { E.dec[clave] = valor; pintarResumen(); };
  // La pantalla de identificación sirve a dos sitios: la subida de un archivo (decisiones en E.dec) y la revisión de los campeonatos ya publicados (decisiones en E.rev.dec; ahí cada pendiente dice en qué campeonato se vio).
  const CTX_SUBIDA = { dec: () => E.dec, repintar: () => pintarResumen(), revision: false };
  const CTX_REVISION = { dec: () => E.rev.dec, repintar: () => pintarRevisionNombres(), revision: true };
  const unidadDe = (tipo) => (tipo === 'individual' ? 'Jugador' : 'Pareja');
  const dondeVisto = (p) => `En «${p.c || 'otro campeonato'}»${p.f ? ' (' + fechaCorta(p.f) + ')' : ''}: ${unidadDe(p.tipo).toLowerCase()} ${p.num}, jugador ${p.quien}: `;
  // Lo que se propone para una pendiente de la revisión cuando el archivo no recuerda nada: el único candidato, el parecido que más se acerca o, si no hay nada, «no federado».
  function propuestaDeRevision(p) {
    const j = p.candidatos[0] || p.sugerencias[0];
    return j ? { que: 'jugador', cod: j.codigo, nota: p.candidatos.length ? `Encaja con ${etiquetaJ(j)}.` : `Se parece a ${etiquetaJ(j)}.` } : { que: 'nofed', nota: 'No está en la lista ni se parece a nadie: parece una persona sin licencia de la FVD.' };
  }
  function pendientesUI(b, ctx = CTX_SUBIDA) {
    const n = b.pendientes.length, masivo = [];
    const ix = ctx.ix ? ctx.ix() : E.ix;
    const propuesta = (p) => propuestaPara(p, ctx.nom ? ctx.nom() : ctx.revision ? E.nom6 : E.nom, ix) || (ctx.revision ? propuestaDeRevision(p) : null);
    const poner_ = (clave, v) => { ctx.dec()[clave] = v; };
    const una = ctx.revision ? [] : b.pendientes.filter((p) => p.estado === 'doble' && p.candidatos.length === 1);
    if (una.length) masivo.push(btn(una.length === 1 ? 'Confirmar la propuesta de un solo candidato (puntúa con su licencia de Valencia)' : `Confirmar las ${una.length} propuestas de un solo candidato (puntúan con su licencia de Valencia)`,
      () => { for (const p of una) poner_(p.clave, p.candidatos[0].codigo); ctx.repintar(); }));
    const sin = ctx.revision ? [] : b.pendientes.filter((p) => p.estado === 'ninguno' && !p.sugerencias.length);
    if (sin.length) masivo.push(btn(sin.length === 1 ? 'Marcar como no federado el que no está en la lista ni se parece a nadie' : `Marcar como no federados los ${sin.length} que no están en la lista ni se parecen a nadie`,
      () => { for (const p of sin) poner_(p.clave, 'NO'); ctx.repintar(); }));
    const recordadas = b.pendientes.map((p) => [p, propuesta(p)]).filter(([, pr]) => pr);
    if (recordadas.length) masivo.push(btn(ctx.revision ? (recordadas.length === 1 ? 'Confirmar la propuesta' : `Confirmar las ${recordadas.length} propuestas`) : recordadas.length === 1 ? 'Confirmar la propuesta recordada' : `Confirmar las ${recordadas.length} propuestas recordadas`,
      () => { for (const [p, pr] of recordadas) poner_(p.clave, pr.que === 'nofed' ? 'NO' : pr.cod); ctx.repintar(); }));
    const orden = ix.jugadores.slice().sort((a, z) => (a.ap1 + a.ap2 + a.nombre).localeCompare(z.ap1 + z.ap2 + z.nombre, 'es'));
    const grupo = (rotulo, js) => (js.length ? el('optgroup', { label: rotulo }, js.map((j) => el('option', { value: j.codigo }, etiquetaJ(j)))) : null);
    const filas = b.pendientes.slice().sort((a, z) => (z.candidatos.length + z.sugerencias.length > 0) - (a.candidatos.length + a.sugerencias.length > 0)).map((p) => {
      const sel = el('select', { 'aria-label': `Quién es «${p.texto}»` }, el('option', { value: '' }, 'Elige de la lista…'),
        grupo(['varios', 'repetido', 'revisar', 'doble'].includes(p.estado) ? 'Encajan' : 'Parecidos', p.candidatos.concat(p.sugerencias.filter((j) => !p.candidatos.includes(j)))), grupo('Toda la lista', orden));
      sel.addEventListener('change', () => { if (sel.value) { poner_(p.clave, sel.value); ctx.repintar(); } });
      const pr = propuesta(p);
      if (pr && pr.que === 'jugador') sel.value = pr.cod;                  // la propuesta sale ya marcada, pero no vale hasta que el árbitro la confirma
      return el('div', { class: 'pend', 'data-clave': p.clave },
        el('div', null, el('b', null, ctx.revision ? dondeVisto(p) : `Pareja ${p.num} (grupo ${p.grupo}, puesto ${p.puesto}), jugador ${p.quien}: `), `«${p.texto}». ${ESTADOS_PEND[p.estado]}${p.sugerencias.length ? ' Hay nombres parecidos.' : ''}`),
        pr ? el('div', { class: 'recordada' }, el('p', { class: 'nota sin-margen' }, textoPropuesta(pr, ix)), el('div', { class: 'acciones sin-margen' }, btn(pr.que === 'nofed' ? 'Confirmar: no federado' : 'Confirmar', () => { poner_(p.clave, pr.que === 'nofed' ? 'NO' : pr.cod); ctx.repintar(); }, true))) : null,
        el('div', { class: 'acciones sin-margen' }, sel, btn('No federado', () => { poner_(p.clave, 'NO'); ctx.repintar(); })));
    });
    return [el('p', { class: 'nota sin-margen' }, el('b', null, n === 1 ? 'Falta identificar a 1 jugador.' : `Faltan por identificar ${n} jugadores.`),
      ctx.revision ? ' Cada uno viene con una respuesta propuesta: confírmala, elige otra en la lista o pulsa «No federado» si no tiene licencia de la FVD.'
        : ' Elige quién es en la lista del ranking, o pulsa «No federado» si no tiene licencia de la FVD (irá con licencia NO y no puntuará). Hasta que no quede ninguno, no se puede ' + (ctx.que || 'copiar el bloque') + '.'), el('div', { class: 'acciones' }, masivo), filas];
  }
  function resueltosUI(b) {
    const COMO = { solo: 'por su nombre', cortado: 'nombre cortado en el PDF', elegido: 'elegido por ti', NO: 'no federado' };
    const th = (t) => el('th', { scope: 'col' }, t);
    return el('details', { class: 'sep-10' }, el('summary', null, `Ver a quién se ha encontrado (${b.resueltos.length})`),
      el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'clasi' }, el('caption', { class: 'solo-lector' }, 'Cada jugador del archivo y quién es en la lista del ranking'),
        el('thead', null, el('tr', null, ['Pareja', 'En el archivo', 'En la lista', 'Licencia', 'Cómo', ''].map(th))),
        el('tbody', null, b.resueltos.map((x) => el('tr', null, el('td', null, x.num), el('td', null, x.texto), el('td', null, x.nombre || ''), el('td', null, x.lic === undefined ? 'NO' : x.lic === null ? '' : x.lic),
          el('td', null, COMO[x.como] || ''), el('td', null, btn('Cambiar', () => decidir(x.clave, '?')))))))));
  }
  function paraElRanking(b, sinPendientes, sinBloque) {
    const aviso = el('p', { class: 'nota sin-margen', id: 'aviso-copiado', 'aria-live': 'polite' });
    const ix = E.ix;
    const fuente = !ix ? 'No hay ningún Excel del ranking en entregables/ de programas-domino. Elígelo para comprobar las licencias' + (E.rs.origen === 'pdf' ? ' y buscar a los jugadores del PDF por su nombre.' : '.')
      : ix.errores.length ? ix.errores.join(' ')
        : E.ixDe === 'datos' ? `Licencias comprobadas con los datos del ranking de la temporada ${E.ixNombre} (programas-domino). Se leen en este ordenador.`
        : `Licencias comprobadas con el Excel del ranking «${E.ixNombre}»${E.ixDe === 'entregables' ? ' (el que hay en entregables/ de programas-domino)' : E.ixDe === 'arbitro' ? ' (el del árbitro, en entregables/del_arbitro/ranking-fvd/ de programas-domino)' : ' (el que has elegido)'}. Se lee en este ordenador y no se publica.`;
    // ¿El torneo ya está en el Excel del ranking (mismo nombre y fecha)? Entonces no se añade otro: se sustituyen sus filas.
    const ya = ix && !ix.errores.length && b ? (ix.torneos || []).find((t) => LP.mismoTorneo({ nombre: E.rs.datos.nombre, fecha: E.rs.datos.fecha }, t)) : null;
    const campo = el('input', { type: 'file', id: 'ranking-excel', accept: '.xlsx,.xlsm', 'aria-label': 'Elegir otro Excel del ranking' });
    campo.addEventListener('change', alElegirRanking);
    const msgs = b ? [...b.errores, ...b.avisos.map((t) => t.replace('en el paso 1b', 'aquí abajo'))].map((t) => el('li', { class: t.startsWith('✖') ? 'bloquea' : t.startsWith('⚠') ? 'avisa' : 'ok' }, t)) : [];
    const cab = ['Grupo', 'Puesto', 'Licencia 1', 'Jugador 1', 'Licencia 2', 'Jugador 2', 'Retirada', 'Lic. sustituto', 'Sustituto', 'Quién', 'Partidas', 'Caso'];
    const fila = (f) => el('tr', null, f.map((x, i) => el('td', { class: i === 3 || i === 5 || i === 8 ? 'txt' : null }, x === '' || x === null ? '' : String(x))));
    const tabla = b && b.tsv && !sinBloque ? [
      el('p', { class: 'nota sin-margen' }, `El bloque tiene ${b.filas.length} filas (${b.cuentas.parejas} parejas). Lleva las licencias: se copia en este ordenador y no se sube a ningún sitio.`),
      el('div', { class: 'acciones' }, ya ? el('button', { class: 'boton', id: 'sustituir-bloque', type: 'button', onclick: () => copiarBloque(b, aviso, ya) }, 'Sustituir las filas de ese torneo')
        : el('button', { class: 'boton', id: 'copiar-bloque', type: 'button', onclick: () => copiarBloque(b, aviso) }, 'Copiar el bloque'), aviso),
      el('details', { class: 'sep-10' }, el('summary', null, 'Ver el bloque'), el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'clasi', id: 'bloque-ranking' },
        el('caption', { class: 'solo-lector' }, 'Bloque para pegar en el Excel del ranking'), el('thead', null, el('tr', null, cab.map((t) => el('th', { scope: 'col' }, t)))), el('tbody', null, b.filas.map(fila)))))] : null;
    return [el('h3', { class: 'subtitulo' }, 'Para el ranking'),
      el('p', { class: 'nota caja aviso-partidas', id: 'aviso-partidas' }, avisoPartidas()),
      el('p', { class: 'nota sin-margen', id: 'fuente-ranking' }, fuente),
      E.ixDe === 'entregables' && ix && !ix.errores.length ? el('p', { class: 'nota caja', id: 'ranking-copia-antigua' }, 'Ojo: es una copia antigua del Excel del ranking (entregables/ranking/) y puede no estar al día: puede faltar algún jugador. Para usar el bueno, sube el del árbitro en «Archivos» (se guarda en entregables/del_arbitro/ranking-fvd/).') : null,
      el('div', { class: 'acciones' }, campo),
      ya ? el('p', { class: 'nota caja', id: 'torneo-cargado' }, `⚠ Este torneo ya está en el Excel del ranking: columna ${ya.col}, «${ya.nombre}», ${ya.fecha.split('-').reverse().join('/')}, con ${ya.filas} ${ya.filas === 1 ? 'fila' : 'filas'}. No lo añadas como un torneo nuevo: se sustituyen las filas de ese torneo.`) : null,
      msgs.length ? el('ul', { class: 'vals' }, msgs) : null,
      b && b.pendientes.length && !sinPendientes ? pendientesUI(b) : null, b && b.resueltos.length ? resueltosUI(b) : null, tabla];
  }
  /* ---------- apartado «Ranking»: el torneo terminado se suma al archivo de datos del ranking (assets/ranking-panel.js) ---------- */
  // Sin archivo de datos no sale nada y todo sigue como siempre. E.rkp: { estado: 'no' | 'mal' | 'listo', temporada, datos, ix, sumar, campos, dec, resp, plan }.
  async function cargarRanking() {
    const st = { estado: 'no', dec: {}, resp: {}, campos: {}, sumar: undefined, plan: null, nom: null };
    if (!E.prog) E.prog = await M.acceso('prog');
    if (!E.prog.ok) return st;
    try {
      for (const temporada of await M.temporadasRanking()) {
        const x = await M.leerDatosRanking(temporada);
        if (x && !x.datos.cerrada) { Object.assign(st, { estado: 'listo', temporada, datos: x.datos, ix: RP.jugadoresDe(x.datos) }); break; }
      }
      if (st.estado !== 'listo') return st;
      await asegurarRanking();      // si aún no hay archivo de nombres, sale del Excel del ranking, como siempre
      await cargarNombres({}, 'nomRk');
      st.nom = E.nomRk;
    } catch (e) { if (e.estado === 401) throw e; Object.assign(st, { estado: 'mal', msg: e.message }); }
    return st;
  }
  // El JSON del torneo si lo que se va a publicar del Excel propio es la clasificación final: terminado y no anterior a lo publicado.
  function finalDelExcel() {
    if (E.dest !== 'web' || esEquipos()) return null;
    const sel = marcadas(), ult = sel[sel.length - 1], act = E.pub && E.pub.actual;
    if (!ult || ult.json.torneo.estado !== 'terminado') return null;
    return act && act.torneo.id === ult.json.torneo.id && ult.k < act.jornada.numero ? null : ult.json;
  }
  function rankingYBloque(j, bl) {
    const act = E.pubRs && E.pubRs.actual;
    const final = E.dest === 'web' && E.rs.final !== false && !(act && act.torneo.id === j.torneo.id && j.jornada.numero < act.jornada.numero);
    if (!E.rkp || E.rkp.estado !== 'listo') return [E.rkp && E.rkp.estado === 'mal' && final ? rankingUI(E.rkp, { json: j, repintar: repintarNombres }) : null, ...paraElRanking(bl)];
    // Con el ranking en el panel ya no hay que copiar nada al Excel: quedan las comprobaciones de las licencias
    if (!final) return paraElRanking(bl, false, true);
    const avisos = bl ? [...bl.errores, ...bl.avisos.map((t) => t.replace('en el paso 1b', 'aquí abajo'))] : [];
    return [rankingUI(E.rkp, { json: j, bloque: bl, repintar: repintarNombres }),
      avisos.length ? el('ul', { class: 'vals' }, avisos.map((t) => el('li', { class: t.startsWith('✖') ? 'bloquea' : t.startsWith('⚠') ? 'avisa' : 'ok' }, t))) : null];
  }
  const TIPOS_RK = [['sp', 'Súper Prestigio'], ['federacion', 'Federación (Open)'], ['asociacion', 'Asociación']];
  const puntua = (st, d) => (st.sumar === undefined ? d.puntua : st.sumar);
  // Lo que se va a guardar, con lo que aún falta contestar. bloque: el de la Hoja, Access o PDF; si no hay, sale del JSON publicado.
  function planRanking(st, json, bloque) {
    const d = RP.porDefecto(json), id = json.torneo.id;
    const ya = RP.buscarTorneo(st.datos, { web_id: id, nombre: d.nombre, fecha: d.fecha });
    // Apartado en «8. Ranking»: no se vuelve a sumar sin pedirlo
    const aparte = !ya && !!RP.buscarTorneo({ torneos: st.datos.apartados || [] }, { web_id: id, nombre: d.nombre, fecha: d.fecha });
    if (aparte) d.puntua = false;
    const c = { nombre: ya ? ya.nombre : d.nombre, tipo: ya && ya.tipo ? ya.tipo : d.tipo, categoria: ya && ya.categoria_forzada ? ya.categoria_forzada : null,
      partidas: ya && ya.partidas ? ya.partidas : d.partidas, fecha: d.fecha || (ya && ya.fecha) || '', ...st.campos };
    const b = bloque || RP.filasDeJson(json, st.ix, st.dec);
    const filas = b.filas.length ? RP.conRespuestas(b.filas, st.resp) : [];
    const inc = RP.incidencias(b.filas);
    const plan = { d, c, b, ya, aparte, inc, temporada: st.temporada, errores: [], dudas: [], falta: '' };
    if (b.pendientes.length) plan.falta = 'di quién es cada jugador';
    else if (!b.filas.length) plan.falta = b.errores[0] || 'no hay filas que sumar';
    else if (inc.some((x) => !RP.completa(x, st.resp[x.i], c.partidas))) plan.falta = 'contesta las retiradas y sustituciones';
    else if (!String(c.nombre).trim() || !c.fecha || !(c.partidas >= 1)) plan.falta = 'rellena nombre, fecha y partidas';
    if (plan.falta) return plan;
    plan.torneo = { web_id: id, nombre: String(c.nombre).trim(), fecha: c.fecha, tipo: c.tipo, categoria_forzada: c.categoria, partidas: c.partidas, filas };
    const r = RP.meter(st.datos, plan.torneo), av = RP.avisos(st.datos, r.datos, r.col);
    Object.assign(plan, { col: r.col, errores: av.errores, dudas: av.dudas });
    if (av.errores.length) { plan.falta = 'hay algo en rojo'; return plan; }
    const nombres = st.nom && st.nom.estado === 'ok' ? st.nom.datos : null, despues = RP.documento(r.datos, NM, nombres);
    // Lo mismo que se comprobará al escribir el ranking, dicho antes de guardar nada. El campeonato que se publica cuenta aunque aún no esté en el índice.
    const indice = { torneos: [...((E.indices.web && E.indices.web.torneos) || []), { id, tipo: json.torneo.tipo }] };
    plan.errores = M.bloqueosDelRanking(r.datos, despues, indice);
    if (plan.errores.length) { plan.falta = 'hay algo en rojo'; return plan; }
    plan.cambios = RP.cambios(RP.documento(st.datos, NM, nombres), despues, r.col);
    return plan;
  }
  // Por qué no se puede publicar todavía por culpa del apartado Ranking ('' si nada).
  function faltaRanking(st = E.rkp) {
    const p = st && st.plan;
    if (!p) return '';
    const s = puntua(st, p.d);
    if (s === null) return 'Di en «Ranking» si este torneo puntúa.';
    return s && p.falta ? `Ranking: ${p.falta}. O elige «Ahora no».` : '';
  }
  function comoQueda(p) {
    const c = p.cambios, li = (t) => el('li', null, t);
    const puesto = (x) => (x.antes === null ? `${x.nombre}: entra el ${x.despues}º con ${x.total} puntos` : `${x.nombre}: del ${x.antes}º al ${x.despues}º (${x.total} puntos)`);
    return el('div', { id: 'rk-como-queda' },
      p.ya ? el('p', { class: 'nota caja', id: 'rk-sustituye' }, `Este torneo ya está en el ranking («${p.ya.nombre}»): se sustituye, no se suma otra vez.`) : null,
      el('p', { class: 'nota sin-margen' }, el('b', null, 'Cómo queda. '), `Categoría ${c.categoria}: puntúan ${c.puntos.length} jugadores; cambian de puesto o entran ${c.puestos.length}.`),
      el('details', { class: 'sep-10', id: 'rk-puntos' }, el('summary', null, 'Puntos que da el torneo'), el('ul', { class: 'vals' }, c.puntos.map((x) => li(`${x.nombre}: ${x.puntos}`)))),
      el('details', { class: 'sep-10', id: 'rk-puestos' }, el('summary', null, 'Quién sube, baja o entra'), el('ul', { class: 'vals' }, c.puestos.map((x) => li(puesto(x))), c.salen.map((n) => li(`${n}: sale del ranking`)))));
  }
  // ctx: { json, bloque (Hoja, Access o PDF), repintar(selector o id) }
  function rankingUI(st, ctx) {
    if (!st || st.estado === 'no') return null;
    if (ctx.json.torneo.tipo === 'individual') { st.plan = null; return null; }   // los individuales no puntúan para el ranking
    const caja = (...hijos) => el('div', { id: 'apartado-ranking', class: 'sep-12' }, el('h3', { class: 'subtitulo' }, 'Ranking'), hijos);
    if (st.estado === 'mal') return caja(el('p', { class: 'nota caja' }, st.msg + ' El campeonato se puede publicar; el ranking no se toca.'));
    const p = st.plan = planRanking(st, ctx.json, ctx.bloque), s = puntua(st, p.d);
    const pintar = (id) => ctx.repintar(ctx.bloque ? id : '#' + id);
    const radio = (v, t) => {
      const id = 'rk-sumar-' + (v ? 'si' : 'no'), r = el('input', { type: 'radio', name: 'rk-sumar', id, checked: s === v });
      r.addEventListener('change', () => { st.sumar = v; pintar(id); });
      return el('label', { class: 'opcion', for: id }, r, el('span', null, t));
    };
    const elegir = el('fieldset', { class: 'destino' }, el('legend', null, `Ranking de la temporada ${st.temporada}`), radio(true, 'Sumar este torneo al ranking'), radio(false, 'Ahora no (se puede añadir después desde la lista de campeonatos)'));
    const apartado = p.aparte ? el('p', { class: 'nota caja', id: 'rk-apartado' }, 'Este torneo está apartado: se marcó «No puntúa». Si lo sumas, vuelve a puntuar.') : null;
    if (!s) return caja(apartado, elegir);
    const campo = (k, rotulo, control) => {
      control.id = 'rk-' + k;
      control.addEventListener('change', () => { st.campos[k] = k === 'partidas' ? Number(control.value) : k === 'categoria' ? Number(control.value) || null : control.value; pintar(control.id); });
      return el('p', { class: 'nota sin-margen' }, el('label', { for: control.id }, rotulo), ' ', control);
    };
    const opciones = (lista, v) => lista.map(([valor, t]) => el('option', { value: valor, selected: String(valor) === String(v) }, t));
    const campos = [
      campo('nombre', 'Nombre en el ranking', el('input', { type: 'text', maxlength: 60, value: p.c.nombre })),
      campo('tipo', 'Tipo', el('select', null, opciones(TIPOS_RK, p.c.tipo))),
      campo('categoria', 'Categoría', el('select', null, opciones([['', 'Automática'], [1000, '1000'], [800, '800'], [600, '600'], [400, '400']], p.c.categoria || ''))),
      campo('partidas', 'Partidas', el('input', { type: 'number', min: 1, max: 99, value: p.c.partidas || '' })),
      p.d.fecha ? null : campo('fecha', 'Fecha del torneo', el('input', { type: 'date', value: p.c.fecha })),
    ];
    const quien = ctx.bloque ? pendientesUI(ctx.bloque, { ...CTX_SUBIDA, que: 'sumar al ranking' }) : pendientesUI(p.b, { dec: () => st.dec, repintar: () => pintar('apartado-ranking'), ix: () => st.ix, nom: () => st.nom, que: 'sumar al ranking' });
    const pregunta = (x) => {
      const r = st.resp[x.i] || {}, pon = (k, v, id) => { st.resp[x.i] = { ...st.resp[x.i], [k]: v }; pintar(id); };
      const sel = (k, rotulo, lista, v, convertir) => {
        const id = `rk-${k}-${x.i}`, c = el('select', { id }, el('option', { value: '' }, 'Elige…'), opciones(lista, v));
        c.addEventListener('change', () => pon(k, convertir ? convertir(c.value) : c.value || undefined, id));
        return el('p', { class: 'nota sin-margen' }, el('label', { for: id }, rotulo), ' ', c);
      };
      let partidas = null;
      if (x.tipo === 'sust') {
        const id = `rk-partidas-${x.i}`, c = el('input', { type: 'number', id, min: 1, max: p.c.partidas || 99, value: r.partidas === undefined ? x.partidas || '' : r.partidas });
        c.addEventListener('change', () => pon('partidas', Number(c.value), id));
        partidas = el('p', { class: 'nota sin-margen' }, el('label', { for: id }, 'Partidas que jugó el sustituto'), ' ', c);
      }
      return el('div', { class: 'pend rk-incidencia' }, el('div', null, x.texto), sel('caso', 'Qué pasó', x.opciones, r.caso),
        x.tipo === 'sust' && !x.quien ? sel('quien', 'A quién sustituyó', x.nombres.map((n, i) => [i + 1, n]), r.quien, (v) => Number(v) || undefined) : null, partidas);
    };
    const vals = [...(ctx.bloque ? [] : [...p.b.errores.map((t) => ['bloquea', t.replace(/^✖\s*/, '')]), ...p.b.avisos.map((t) => ['avisa', t.replace(/^[⚠ℹ]\s*/, '')])]), ...p.errores.map((t) => ['bloquea', t]), ...p.dudas.map((t) => ['avisa', t])];
    return caja(apartado, elegir, campos, p.b.pendientes.length ? quien : null, p.inc.map(pregunta),
      vals.length ? el('ul', { class: 'vals', id: 'rk-avisos' }, vals.map(([k, t]) => el('li', { class: k }, t))) : null, p.cambios ? comoQueda(p) : null);
  }
  // Quién es quién, para la próxima vez: lo que se ha contestado en el apartado Ranking.
  function opsDeRanking(st, json) {
    const t = json.torneo;
    const listos = Object.entries(st.dec).map(([clave, v]) => {
      const m = /^[AB]:(\d+):([12])$/.exec(clave), p = m && json.participantes.find((x) => x.id === Number(m[1]));
      if (!p || v === '?') return null;
      return { c: String(t.nombre || '').slice(0, 120), f: isoDe(t.fecha), w: t.id, num: p.id, quien: Number(m[2]), texto: nombreDeJson(p, Number(m[2])), cod: v === 'NO' ? null : v, elegido: true };
    }).filter((x) => x && x.texto);
    return listos.length ? [...((st.nom && st.nom.nuevo && st.nom.ops0) || []), ...NM.opsReconocidos(listos, st.ix)] : [];
  }
  // Los pasos para sumar el torneo, o null si no se suma: lo privado (se hace primero) y lo de la web (va en el commit de la publicación).
  function pasosRanking(st, json, conNombresPropios) {
    const p = st && st.plan;
    if (!p || p.falta || !puntua(st, p.d)) return null;
    const ops = conNombresPropios && E.prog.push ? opsDeRanking(st, json) : [], { temporada } = p, torneo = p.torneo, ahora = M.ahora();
    const privado = (txt, fn) => ({ privado: true, txt, fn });
    return {
      privados: [
        ...(ops.length ? [privado('Guardar quién es quién en programas-domino (privado)', () => M.guardarNombres(ops))] : []),
        privado('Guardar el torneo en los datos del ranking (privado)', async () => { await M.guardarDatosRanking(temporada, (d) => {
          // d son los datos de ahora mismo (otra mesa puede haber guardado): se comprueba otra vez
          if (!p.aparte && RP.buscarTorneo({ torneos: d.apartados || [] }, torneo)) throw new Error('Mientras tanto se ha marcado «No puntúa» este torneo en «8. Ranking». No lo guardo en el ranking: vuelve a elegir el archivo si quieres sumarlo.');
          const r = RP.meter(d, torneo), errores = RP.avisos(d, r.datos, r.col).errores;
          if (errores.length) throw new Error(`Los datos del ranking han cambiado y ahora este torneo tiene algo en rojo: ${errores.join(' ')} No lo guardo en el ranking.`);
          return r.datos;
        }); }),
        privado('Añadir su línea a DESCARGAS.md (datos del ranking)', () => M.anotarDatosRankingEnDescargas(temporada, AR.fechaHoy())),
      ],
      web: [pasoWebRanking(temporada, ahora)],
    };
  }
  // El ranking de la web, sacado de los datos de ahora, y su línea en el índice.
  function pasoWebRanking(temporada, ahora) {
    return { txt: 'Escribir el ranking', fn: async () => {
      const doc = await M.publicarRankingDeDatos(temporada, (datos, nombres) => ({ ...RP.documento(datos, NM, nombres), publicado: ahora }), RK.aTexto, `Ranking ${temporada}`);
      const i = await M.leer('web', 'datos/indice.json');
      if (!i) throw new Error('No puedo leer datos/indice.json de la web, así que no publico el ranking. Vuelve a intentarlo en un momento.');   // como mesa.js: sin él se escribiría un índice solo con el ranking
      await M.poner('web', 'datos/indice.json', C.aTexto(C.indiceCon(i.json, RK.entradaIndice(doc), ahora)), `Ranking ${temporada}`);
    } };
  }

  // En la vista previa del PDF, los nombres como vienen (el PDF no separa nombre y apellidos); en la Hoja, el nombre corto.
  const nombreVista = (p, id, pdf) => (!p ? '#' + id : pdf ? [[p.j1_nombre, p.j1_apellido1], [p.j2_nombre, p.j2_apellido1]].map((x) => x.join(' ')).join(' - ') : p.corto || '#' + id);
  // Las avisos de una partida; los que piden confirmar llevan su casilla (la clave incluye la partida: cada una se confirma por separado).
  function listaValsRs(it, vals) {
    const lista = vals.map((x) => {
      if (x.gravedad === 'confirma') {
        const clave = claveConf(it, x.cod), c = el('input', { type: 'checkbox', checked: E.confirmadasRs.has(clave) });
        c.addEventListener('change', () => { c.checked ? E.confirmadasRs.add(clave) : E.confirmadasRs.delete(clave); actualizarBotonResumen(); });
        return el('li', { class: 'confirma' }, el('label', null, c, el('span', null, el('span', { class: 'cod' }, x.cod), x.msg + ' ', el('b', null, 'Marca la casilla si quieres seguir.'))));
      }
      return el('li', { class: x.gravedad }, el('span', { class: 'cod' }, x.cod), el('b', null, ETIQ[x.gravedad] + ': '), x.msg);
    });
    if (!lista.length) lista.push(el('li', { class: 'ok' }, 'Todo en orden: no hay nada que avisar.'));
    return lista;
  }
  // «Partidas N, M de «nombre». Ya publicadas: … Se añaden … Se sustituyen …»: lo que ha entendido el panel, antes de publicar.
  function entendidoUI() {
    const id = RS.identificador(E.rs.datos), pub = [...new Set([...publicadas(E.pubRs || sinPub0, id).keys(), ...Object.keys((E.pubRs || sinPub0).existentes).map(Number)])].sort((a, b) => a - b);
    const sel = itemsSel().filter((i) => i.k), ks = sel.map((i) => i.k), nuevas = ks.filter((k) => !pub.includes(k)), cambian = ks.filter((k) => pub.includes(k));
    const partes = [`${ks.length > 1 ? 'Partidas' : 'Partida'} ${ks.length ? enumerar(ks) : '—'} de «${E.rs.datos.nombre || 'sin nombre'}».`, `Ya publicadas: ${pub.length ? enumerar(pub) : 'ninguna'}.`];
    if (nuevas.length) partes.push(`${nuevas.length > 1 ? 'Se añaden las partidas' : 'Se añade la partida'} ${enumerar(nuevas)}.`);
    if (cambian.length) partes.push(`${cambian.length > 1 ? 'Se sustituyen las partidas' : 'Se sustituye la partida'} ${enumerar(cambian)}.`);
    if (!ks.length) partes.push('No hay ninguna partida marcada.');
    const ult = Math.max(0, ...pub);
    if (ks.length && ult > Math.max(...ks)) partes.push(`La web sigue enseñando la partida ${ult}, la más reciente: su clasificación no cambia.`);
    return el('p', { class: 'nota caja', id: 'entendido' }, partes.join(' '));
  }
  // Con varios archivos: una casilla por partida (archivo, número, si se añade o se sustituye y sus avisos) y la pregunta de la clasificación final, una sola vez.
  function loteUI() {
    if (E.items.length < 2) return null;
    const ult = ultPub(), alto = masAlto(E.items).k, defecto = !(ult > alto), si = E.finalLote === null ? defecto : E.finalLote;
    const filas = E.items.map((it) => {
      const bloq = it.vals.some(esBloqueo);
      const c = el('input', { type: 'checkbox', 'data-k': it.key, checked: E.sel.has(it.key) && !bloq, disabled: bloq });
      c.addEventListener('change', () => { c.checked ? E.sel.add(it.key) : E.sel.delete(it.key); pintarResumen(); const x = document.querySelector(`input[data-k="${it.key}"]`); if (x) x.focus(); });
      return el('li', { class: 'partida', 'data-k': it.key },
        el('label', { class: 'opcion' }, c, el('span', null, el('b', null, it.k ? `Partida ${it.k}` : 'Partida sin número'), ` · ${it.nombre} · `,
          el('span', { class: 'lote-que' }, bloq ? 'no se puede publicar' : yaEsta(it) ? 'se sustituye' : 'se añade'))),
        el('ul', { class: 'vals' }, listaValsRs(it, it.vals)));
    });
    const radio = (v, t, dis) => { const r = el('input', { type: 'radio', name: 'lote-final', id: 'lote-final-' + v, value: v, checked: (si ? 'si' : 'no') === v, disabled: !!dis });
      r.addEventListener('change', () => { if (r.checked) { E.finalLote = v === 'si'; pintarResumen(); const x = $('#lote-final-' + v); if (x) x.focus(); } });
      return el('div', { class: 'op-f' }, el('label', { for: 'lote-final-' + v }, r, ' ', t)); };
    return [el('fieldset', { class: 'destino', id: 'lote' }, el('legend', null, 'Qué partidas subir'), el('ul', { class: 'partidas' }, filas)),
      el('fieldset', { class: 'punto', id: 'lote-pregunta' }, el('legend', null, '¿Es la clasificación final?'),
        el('p', { class: 'nota sin-margen' }, `Los archivos llegan hasta la partida ${alto}. La respuesta solo vale para esa; las demás se publican como intermedias.`
          + (ult > alto ? ` Ya está publicada la partida ${ult}: esta tanda se publica como intermedia.` : '')),
        el('div', { class: 'ops-f' }, radio('si', 'Sí, es la final', ult > alto), radio('no', 'No, es intermedia')))];
  }
  // Lo que se ha entendido de un Excel de Access con todas las partidas, en claro: qué trae, qué se ignora y qué se va a publicar.
  function detalleUI() {
    const d = E.detalle;
    if (!d) return null;
    const t = DA.textos(d), avisos = d.vals.filter((x) => x.gravedad === 'avisa').map((x) => x.msg);
    return el('div', { class: 'nota caja sep-12', id: 'detalle-access' }, el('p', { class: 'sin-margen' }, el('b', null, t.resumen)), t.hoja ? el('p', { class: 'sin-margen', id: 'detalle-hoja' }, t.hoja) : null,
      t.notas.length || avisos.length ? el('ul', { class: 'vals', id: 'detalle-notas' }, [...avisos, ...t.notas.map((x) => x.replace(/^./, (c) => c.toUpperCase()) + '.')].map((x) => el('li', null, x))) : null,
      d.lista && d.lista.faltan.some((f) => f.gravedad !== 'avisa') ? el('ul', { class: 'vals', id: 'detalle-falta' }, d.lista.faltan.filter((f) => f.gravedad !== 'avisa').map((f) => el('li', { class: 'ok' }, 'Falta: ' + f.texto.replace(/^./, (c) => c.toLowerCase()) + '.'))) : null, el('p', { class: 'sin-margen', id: 'detalle-publicara' }, d.lista ? d.lista.publica : t.publicara));
  }
  function pintarResumen() {
    fijarFoco();
    for (const it of E.items) it.vals = valsDe(it);
    if (E.items.length > 1) for (const it of E.items) if (it.vals.some(esBloqueo)) E.sel.delete(it.key);      // lo que no se puede publicar queda desmarcado
    const d = E.rs.datos;
    E.valsRs = valsResumen();
    const varios = E.items.length > 1, generales = varios ? E.valsRs.filter((x) => ['M01', 'M02', 'M03', 'L01'].includes(x.cod)) : E.valsRs;      // con varios, los avisos de cada partida van en su fila
    const bloquea = generales.some(esBloqueo) || (varios && !itemsSel().length);
    if (E.rkp) E.rkp.plan = null;      // se rehace si el apartado Ranking sale
    const lista = generales.length || !varios ? listaValsRs(E.items.find((i) => i.rs === E.rs) || E.items[0], generales) : [];
    let vista = null;
    const pdf = E.rs.origen === 'pdf', deAccess = !!E.rs.origen;    // del informe de Access (PDF o Excel): el nombre sale como viene
    if (!bloquea) {
      const bl = E.rs.final === false || E.rs.incompleto ? null : calcularBloque();      // un torneo incompleto no lleva bloque del ranking ni nombres que preguntar
      if (E.nom) E.nom.vista = vistaNombres(bl);
      const j = RS.construir(rsConNombres(), null), byId = new Map(j.participantes.map((p) => [p.id, p]));
      const textos = new Map([...E.rs.grupos.A, ...E.rs.grupos.B].map((x) => [Number(x.num), x.pareja]));      // del informe de Access, el nombre completo como viene (con «Apellidos, Nombre» ya puesto en «Nombre Apellidos»)
      E.json = j;
      const tabla = (g) => el('div', { class: 'tabla-caja sep-12' }, el('table', { class: 'clasi clasi-previa' },
        el('caption', { class: 'solo-lector' }, pdf ? `Primeros puestos del grupo ${g} leídos del PDF` : deAccess ? `Primeros puestos del grupo ${g} leídos del Excel de Access` : `Primeros puestos del grupo ${g} leídos de la Hoja de resumen`),
        el('thead', null, el('tr', null, el('th', null, '#'), el('th', { class: 'izq' }, 'Pareja'), el('th', null, 'P.G.'), el('th', null, 'Dif.'))),
        el('tbody', null, j.clasificacion.filter((r) => r.grupo === g).slice(0, 8).map((r) => el('tr', null, el('td', null, r.puesto),
          el('td', { class: 'pareja' }, el('span', { class: 'nom' }, deAccess && textos.has(r.id) ? textos.get(r.id) : nombreVista(byId.get(r.id), r.id, deAccess))), el('td', { class: 'gan' }, r.gan), el('td', null, r.dt))))));
      const clas = j.torneo.hay_b ? ['A', 'B'].flatMap((g) => [el('h4', { class: 'subtitulo' }, 'Grupo ' + g), tabla(g)]) : [tabla('A')];
      const intro = el('p', { class: 'nota sep-12' }, E.rs.conLic ? 'Así empieza la clasificación que verá la web (las licencias van solo dentro del archivo cifrado):' : 'Así empieza la clasificación que verá la web (sin licencias):');
      vista = [intro, ...clas, ...(E.rs.incompleto ? [el('p', { class: 'nota caja', id: 'incompleto' }, 'Torneo incompleto: ' + (E.detalle && E.detalle.sinNombre.length ? `${E.detalle.sinNombre.length === 1 ? 'una pareja sale' : `${E.detalle.sinNombre.length} parejas salen`} como «Pareja N», porque el archivo no trae el nombre de todos sus jugadores. ` : '') + 'La web lo avisará. No se prepara el bloque para el ranking ni se guardan nombres.')] : []), ...(E.rs.final === false ? [el('p', { class: 'nota caja', id: 'no-final' }, 'Esta clasificación no es la final. Pásala al ranking cuando tengas la última. Se publica como «en juego», sin ganador.')] : E.rs.incompleto ? [] : [...rankingYBloque(j, bl), ...nombresUI(bl)])];
    } else { E.json = null; if (E.nom) E.nom.vista = null; }
    poner($('#revision'),
      el('div', { class: 'resumen' }, cuadro(d.nombre || '—', 'Campeonato'), cuadro(d.partidas == null ? '—' : d.partidas, 'partidas'),
        cuadro(E.rs.grupos.A.length + E.rs.grupos.B.length, 'parejas'), cuadro(E.rs.grupos.B.length ? 'Con grupo B' : 'Sin grupo B', 'grupos')),
      detalleUI(), entendidoUI(), loteUI(), lista.length ? el('ul', { class: 'vals' }, lista) : null,
      el('p', { class: 'nota sep-12' }, E.detalle ? (E.detalle.fuente === 'tabla' ? 'Es una tabla de resultados de un organizador. ' : 'Es el Excel de Access con todas las partidas. ') + 'A la web sube un campeonato de parejas con la clasificación y los encuentros de cada partida.' + (E.rs.conLic ? ' Las licencias van solo dentro del archivo cifrado.' : '') + (E.rs.incompleto ? '' : ' El bloque para el ranking sale abajo.')
        : (pdf ? 'Es el PDF de la clasificación de un organizador.' : deAccess ? 'Es el Excel exportado de Access por un organizador.' : 'Es la Hoja de resumen de un organizador.') + ' A la web sube un campeonato de parejas con solo la clasificación, sin licencias. El bloque para el ranking sale abajo.'), vista);
    $('#paso-revision').hidden = false;
    $('#paso-publicar').hidden = false;
    pintarPlanNombres();
    actualizarBotonResumen();
  }
  function actualizarBotonResumen() {
    const sel = itemsSel(), varios = E.items.length > 1;
    const bloquea = varios ? (E.valsRs || []).some(esBloqueo) || sel.some((i) => (i.vals || []).some(esBloqueo)) : (E.valsRs || []).some(esBloqueo);
    const falta = sel.some((i) => (i.vals || []).some((x) => x.gravedad === 'confirma' && !E.confirmadasRs.has(claveConf(i, x.cod))));
    $('#publicar').textContent = (E.dest === 'borr' ? 'Guardar como borrador' : 'Publicar en la web') + (varios && sel.length > 1 ? ` (${sel.length} partidas)` : '');
    $('#guardar-solo').hidden = !bloquea || varios;
    const fc = faltaDeCopia();
    const mal = nombresEscritosMal(), rk = faltaRanking();
    $('#publicar').disabled = !E.dest || bloquea || falta || !!fc || mal || (varios && !sel.length) || !!rk;
    $('#pub-nota').textContent = varios && !sel.length ? 'Marca al menos una partida.' : mal ? 'Corrige el nombre que has escrito en «Nombres de los jugadores».' : !E.dest ? 'Elige dónde guardarlo.' : bloquea ? (E.rs && E.rs.origen ? 'Hay algo en rojo en el archivo del organizador. Pide que lo corrija o que lo exporte otra vez y vuelve a elegirlo, o guarda solo el archivo.' : 'Corrige lo que se marca en rojo en la Hoja de resumen, guárdala y elígela otra vez, o guarda solo el archivo.') : falta ? 'Marca las casillas para poder publicar.' : fc || rk;
  }
  async function publicarResumen() {
    const boton = $('#publicar');
    const clave = E.dest, ahora = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const sel = itemsSel().filter((i) => i.rs && i.k);
    if (!sel.length) return;
    // Cada partida es un archivo propio; actual.json e indice.json se escriben una sola vez, al final (planExcel). Si la más alta es anterior a la última publicada, actual.json solo apunta las jornadas.
    const js = sel.map((i) => ({ ...RS.construir(i.rs === E.rs ? rsConNombres() : i.rs, null), publicado: ahora }));
    const id = js[0].torneo.id, ultimo = js[js.length - 1];
    const act = E.pubRs && E.pubRs.actual;
    const esReciente = !act || act.torneo.id !== id || ultimo.jornada.numero >= act.jornada.numero;
    const plan = planNombres();
    boton.disabled = true;
    const varias = js.length > 1, lista = enumerar(js.map((j) => j.jornada.numero));
    const final = clave === 'web'
      ? (esReciente ? (varias ? `Publicadas las partidas ${lista}. La web las mostrará en uno o dos minutos.` : 'Publicado. La web lo mostrará en uno o dos minutos.')
        : (varias ? `Publicadas las partidas ${lista}. Eran anteriores a la última publicada: la clasificación que ve la web no ha cambiado.` : 'Publicado. Era una partida anterior a la última publicada: la clasificación que ve la web no ha cambiado.'))
      : (varias ? `Guardadas las partidas ${lista} como borrador. Solo las ves tú, con el token de este navegador.` : 'Guardado como borrador. Solo lo ves tú, con el token de este navegador.');
    const rk = clave === 'web' && pasosRanking(E.rkp, ultimo, false), personas = pasosPersonas(clave, id, esReciente, js, act && act.torneo.id === id ? M.participantesDe(act) : undefined);
    // Con ranking, lo privado va antes que nada de la web; sin él, como siempre.
    const deWeb = rk ? [...pasosNombres(plan), ...rk.privados, ...pasosReconocer(clave, esReciente, js), ...planExcel(clave, js, esReciente), ...rk.web, ...personas]
      : [...planExcel(clave, js, esReciente), ...pasosNombres(plan), ...pasosReconocer(clave, esReciente, js), ...personas];
    const ok = await correr([...enUnCommit(clave, id, deWeb), ...pasosCopia().pasos], { pre: $('#registro'), acc: $('#reintento') }, conCopia(conNombres(rk ? `${final} Sumado al ranking.` : final, plan)), async () => {
      refrescarArchivos();
      poner($('#resultado'), el('a', { href: clave === 'web' ? `torneo.html?t=${encodeURIComponent(id)}` : `torneo.html?t=${encodeURIComponent(id)}&borrador=1`, target: '_blank', rel: 'noopener' }, clave === 'web' ? 'Abrir el campeonato en la web' : 'Ver el borrador'));
      $('#resultado').hidden = false;
      if (varias) { E.pubRs = await estadoPublicado(id, clave, E.items.map((i) => i.k).filter(Boolean)).catch(() => E.pubRs); pintarResumen(); boton.disabled = true; }      // la lista pasa a decir «se sustituye»
      desplegar(clave);
      await cargarTorneos();
    });
    if (!ok) boton.disabled = !M.token.obtener();
  }

  /* ---------- paso 4: contenido de las páginas sueltas (retos, ejemplos del libro y federación) ---------- */
  // «Subir archivo» lo reconoce por lo que lleva dentro (assets/extras.js), lo revisa y lo limpia; assets/mesa.js lo cifra con la contraseña de la web
  // y lo sube a datos/extra-<página>.json. Nunca va en claro ni se guarda copia: el original ya está en el historial del repositorio.
  function pedirExtra(r) {
    E.modo = 'extra';
    const X = window.Extras;
    const sel = el('select', { id: 'extra-pagina' }, Object.entries(X.PAGINAS).filter(([v]) => v !== 'calendario').map(([v, t]) => el('option', { value: v, selected: v === r.pagina }, t)));
    const estado = el('p', { id: 'extra-estado', class: 'nota sep-10', 'aria-live': 'polite' });
    const subir = el('button', { type: 'button', class: 'boton', id: 'extra-subir', disabled: true }, 'Cifrar y subir');
    const salida = { pre: el('pre', { class: 'registro', id: 'registro-extra', hidden: true }), acc: el('div', { class: 'acciones', id: 'reintento-extra', hidden: true }) };
    const decir = (t, mal) => { estado.className = 'nota sep-10' + (mal ? ' caja' : ''); estado.textContent = t; };
    let plan = null;
    const revisarExtra = () => {
      plan = null; subir.disabled = true;
      const d = X.deArchivo(sel.value, r.texto, document);
      if (d.problemas.length) { decir('No se puede subir. ' + d.problemas.join(' '), true); return; }
      const fed = sel.value === X.FEDERACION; // la de la Federación lleva además vídeos y logos (apartado 9): se leen al subir y se quedan
      try { plan = fed ? X.planSobreLoPublicado(M, sel.value, d.datos, (a) => X.conservar(d.datos, a && a.json)) : M.planExtra(sel.value, d.datos); } catch (e) { decir(e.message, true); return; }
      decir(`Lleva ${d.resumen} Al pulsar «Cifrar y subir» se cifra con la contraseña de la web y se sube a ${plan.ruta}. Si ya había contenido, se sustituye.${fed ? ' Los vídeos y los logos que ya hubiera se quedan.' : ''}`);
      subir.disabled = false;
    };
    sel.addEventListener('change', revisarExtra);
    subir.addEventListener('click', async () => {
      if (!plan) return;
      const p = plan; plan = null; subir.disabled = true; sel.disabled = true;
      await correr(p.pasos, salida, 'Página subida y cifrada. Se verá en la web en uno o dos minutos.', sel.value === X.FEDERACION ? () => cargarFederacion() : undefined);
    });
    poner($('#lectura'),
      el('p', { class: 'nota' }, `He reconocido el contenido de una página de la web: «${X.PAGINAS[r.pagina]}». Si no es esa, elige la buena.`),
      el('label', { for: 'extra-pagina', class: 'etiqueta-campo' }, 'Página'), sel, estado,
      el('div', { class: 'acciones' }, subir, el('button', { type: 'button', class: 'boton sec', onclick: cancelarSubida }, 'Cancelar')), salida.pre, salida.acc);
    revisarExtra();
  }

  // El calendario de España: una imagen con datos de personas. Se cifra en el navegador y sube a datos/extra-calendario.json; nunca en claro ni con copia en programas-domino.
  async function pedirCalendario(bytes) {
    E.modo = 'extra';
    const estado = el('p', { id: 'calendario-estado', class: 'nota sep-10', 'aria-live': 'polite' });
    const subir = el('button', { type: 'button', class: 'boton', id: 'calendario-subir', disabled: true }, 'Sí, cifrar y subir');
    const otra = el('button', { type: 'button', class: 'boton sec', id: 'calendario-no', onclick: () => { E.tipo = 'otro'; ofrecerGuardar('No es un archivo que la mesa publique.'); } }, 'No es el calendario');
    const salida = { pre: el('pre', { class: 'registro', id: 'registro-extra', hidden: true }), acc: el('div', { class: 'acciones', id: 'reintento-extra', hidden: true }) };
    const decir = (t, mal) => { estado.className = 'nota sep-10' + (mal ? ' caja' : ''); estado.textContent = t; };
    let plan = null;
    subir.addEventListener('click', async () => {
      if (!plan) return;
      const p = plan; plan = null; subir.disabled = true; otra.disabled = true;
      await correr(p.pasos, salida, 'Calendario subido y cifrado. Se verá en la web en uno o dos minutos.');
    });
    poner($('#lectura'), el('p', { class: 'nota' }, 'Es una imagen. ¿Es el calendario de España?'), estado,
      el('div', { class: 'acciones' }, subir, otra, el('button', { type: 'button', class: 'boton sec', onclick: cancelarSubida }, 'Cancelar')), salida.pre, salida.acc);
    const d = window.Extras.deImagen(bytes);
    if (d.datos) { try { (await createImageBitmap(new Blob([bytes]))).close(); } catch (e) { d.problemas = ['La imagen está dañada: no se puede abrir.']; } }
    if (d.problemas.length) { decir('No se puede subir como calendario. ' + d.problemas.join(' '), true); return; }
    try { plan = M.planExtra('calendario', d.datos); } catch (e) { decir(e.message, true); return; }
    decir('Si lo es, se cifra con la contraseña de la web y sustituye al calendario que hubiera.');
    subir.disabled = false;
  }

  /* ---------- paso 9: Federación: vídeos y logos (datos/extra-federacion-jaume-i.json) ---------- */
  // Nada se sube hasta «Guardar»: lo preparado vive en F. Guardar mira lo publicado dentro del mismo commit y, si ha cambiado desde que se leyó, no escribe.
  const CHOQUE = 'Alguien ha publicado esta página mientras la editabas. No he guardado nada. Pulsa «Volver a cargar» y repite tus cambios.';
  const F = { publicado: null, asociaciones: [], guardados: new Map(), videos: [], nuevos: new Map(), fuera: new Set(), editando: null, pidiendo: '', turno: 0 };
  const fechaEs = (iso) => iso.split('-').reverse().join('/');
  const ordenarVideos = () => F.videos.sort((a, b) => b.fecha.localeCompare(a.fecha));
  const corregido = (v) => ['titulo', 'fecha', 'codigo'].some((k) => v[k] !== v.antes[k]);
  const decirFed = (t, mal) => { const p = $('#fed-estado'); if (p) { p.className = mal ? 'nota caja' : 'nota'; p.textContent = t; } };
  // Deja F como está lo publicado (al cargar y después de guardar).
  function tomar(datos) {
    const X = window.Extras;
    F.publicado = datos;
    F.asociaciones = datos ? X.asociaciones(X.limpiar(datos.html, document).fragmento) : [];
    F.guardados = new Map(X.logosValidos(datos && datos.logos).map((l) => [l.asociacion, l.imagen]));
    F.videos = X.videosValidos(datos && datos.videos).map((v) => ({ ...v, antes: v }));
    F.nuevos = new Map(); F.fuera = new Set(); F.editando = null;
  }
  const logoDe = (a) => F.guardados.get(a.nombre) || a.imagen;
  const logosSueltos = () => [...F.guardados.keys()].filter((n) => !F.asociaciones.some((a) => a.nombre === n));
  function cambiosFed() {
    if (!F.publicado) return [];
    return [
      ...F.videos.map((v) => (!v.antes ? `Se añade el vídeo «${v.titulo}».` : v.fuera ? `Se quita el vídeo «${v.antes.titulo}».` : corregido(v) ? `Se corrige el vídeo «${v.titulo}».` : null)),
      ...F.asociaciones.map((a) => (!F.nuevos.has(a.nombre) ? null : logoDe(a) ? `Se cambia el logo de «${a.nombre}».` : `Logo nuevo para «${a.nombre}».`)),
      ...[...F.fuera].map((n) => `Se quita el logo guardado de «${n}».`),
    ].filter(Boolean);
  }
  const datosFed = () => ({
    ...F.publicado,
    videos: F.videos.filter((v) => !v.fuera).map(({ titulo, fecha, codigo }) => ({ titulo, fecha, codigo })),
    logos: [...F.guardados].filter(([n]) => !F.nuevos.has(n) && !F.fuera.has(n)).concat([...F.nuevos]).map(([asociacion, imagen]) => ({ asociacion, imagen })),
  });

  const CASILLAS_VIDEO = ['#fed-titulo', '#fed-fecha', '#fed-enlace'];
  const videoAMedias = () => CASILLAS_VIDEO.some((id) => $(id) && $(id).value);
  const fedAMedias = () => cambiosFed().length > 0 || videoAMedias();   // lo que se está preparando no se pierde al refrescarse solo
  async function cargarFederacion(forzar) {
    const caja = $('#fed-caja');
    if (!caja || !$('#plegar-federacion').open) return;
    const otraVez = () => el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', id: 'fed-recargar', onclick: () => cargarFederacion(true) }, 'Volver a cargar'));
    const solo = (...kids) => { tomar(null); poner(caja, ...kids); };
    if (!M.token.obtener() || !M.claveAbierta) { F.turno++; return solo(el('p', { class: 'nota' }, 'Para ver los vídeos y los logos, pega el token en el paso 1 y escribe la contraseña de la web en el paso 2.')); }
    if (!forzar && fedAMedias()) return;
    const turno = ++F.turno;
    let a;
    try { a = await M.leer('web', `datos/${window.Extras.ruta(window.Extras.FEDERACION)}`); }
    catch (e) { if (turno === F.turno && !siCaduco(e)) solo(el('p', { class: 'nota caja' }, e.message), otraVez()); return; }
    if (turno !== F.turno || (!forzar && fedAMedias())) return;
    if (!a || typeof a.json.html !== 'string') return solo(el('p', { class: 'nota' }, 'Todavía no está subida la página de la Federación. Súbela primero con «Subir archivo» (paso 4).'), otraVez());
    tomar(a.json);
    pintarFederacion();
  }

  function pintarFederacion() {
    const campo = (id, rotulo, atributos) => el('div', { class: 'campo' }, el('label', { for: id }, rotulo), el('input', { id, class: 'campo-panel', autocomplete: 'off', onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); anadirVideo(); } }, ...atributos }));
    const archivo = el('input', { type: 'file', id: 'fed-archivo', accept: 'image/jpeg,image/png', hidden: true });
    archivo.addEventListener('change', () => { const f = archivo.files[0]; archivo.value = ''; if (f) Espera.tarea('logo', 'Preparando el logo…', () => prepararLogo(F.pidiendo, f)); });
    poner($('#fed-caja'),
      el('h3', { class: 'subtitulo' }, 'Vídeos'),
      el('p', { class: 'nota' }, 'Sube el vídeo a YouTube en «Oculto», copia su enlace y ponlo aquí con su título.'),
      campo('fed-titulo', 'Título', { type: 'text', maxlength: 200 }), campo('fed-fecha', 'Fecha', { type: 'date' }), campo('fed-enlace', 'Enlace de YouTube', { type: 'text', inputmode: 'url' }),
      el('p', { id: 'fed-video-error', class: 'malo', 'aria-live': 'polite' }),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', id: 'fed-anadir', onclick: () => anadirVideo() }, 'Añadir vídeo'),
        el('button', { type: 'button', class: 'boton sec', id: 'fed-dejar', hidden: true, onclick: () => { vaciarVideo(); $('#fed-titulo').focus(); } }, 'Dejarlo como estaba')),
      el('ul', { id: 'fed-videos', class: 'fed-lista' }),
      el('h3', { class: 'subtitulo' }, 'Logos'),
      el('p', { class: 'nota' }, 'Vale una imagen JPG o PNG. Aquí se reduce sola y, si era transparente, se le pone fondo blanco.'),
      el('ul', { id: 'fed-logos', class: 'fed-lista' }), el('div', { id: 'fed-sueltos' }), archivo,
      el('h3', { class: 'subtitulo' }, 'Al guardar'),
      el('div', { 'aria-live': 'polite' }, el('ul', { id: 'fed-cambios', class: 'vals' })),
      el('p', { id: 'fed-estado', class: 'nota', 'aria-live': 'polite' }),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'fed-guardar', onclick: guardarFederacion }, 'Guardar'),
        el('button', { type: 'button', class: 'boton sec', id: 'fed-recargar', onclick: () => cargarFederacion(true) }, 'Volver a cargar')),
      el('pre', { class: 'registro', id: 'registro-fed', hidden: true }), el('div', { class: 'acciones', id: 'reintento-fed', hidden: true }));
    repintarFed();
  }

  // Las listas y el resumen. El formulario no se toca (no se pierde lo escrito) y el foco vuelve al mismo botón.
  function repintarFed() {
    const foco = document.activeElement && document.activeElement.dataset.f;
    const boton = (clase, f, texto, fn) => el('button', { type: 'button', class: 'boton sec ' + clase, 'data-f': f, onclick: () => { decirFed(''); fn(); } }, texto);
    poner($('#fed-videos'), F.videos.map((v, i) => el('li', { class: v.fuera ? 'fed-fuera' : null },
      el('b', { class: 'fed-video-titulo' }, v.titulo), el('p', { class: 'nota sin-margen' }, `${fechaEs(v.fecha)} · youtu.be/${v.codigo}${v.fuera ? ' · se quitará al guardar' : ''}`),
      el('div', { class: 'acciones' },
        v.fuera ? null : boton('fed-corregir', 'c' + i, 'Corregir', () => corregirVideo(v)),
        boton('fed-quitar', 'q' + i, v.fuera ? 'No quitar' : 'Quitar', () => { if (F.editando === v) vaciarVideo(); if (v.antes) v.fuera = !v.fuera; else F.videos.splice(i, 1); repintarFed(); })))));
    const figura = (src, pie, clase) => el('figure', null, el('img', { src, alt: '', class: clase }), el('figcaption', null, pie));
    poner($('#fed-logos'), F.asociaciones.length ? F.asociaciones.map((a, i) => {
      const actual = logoDe(a), nuevo = F.nuevos.get(a.nombre);
      return el('li', { 'data-asociacion': a.nombre },
        el('b', { class: 'fed-nombre' }, a.nombre), el('p', { class: 'nota sin-margen fed-situacion' }, actual ? 'Con logo' : 'Sin logo'),
        el('div', { class: 'fed-imagenes' }, actual ? figura(actual, 'Ahora') : null, nuevo ? figura(nuevo, `Nuevo, ${Math.ceil((nuevo.length - 23) * 3 / 4 / 1000)} KB`, 'fed-nuevo') : null),
        el('div', { class: 'acciones' }, boton('fed-subir', 's' + i, actual ? 'Cambiar logo' : 'Subir logo', () => { F.pidiendo = a.nombre; $('#fed-archivo').click(); }),
          nuevo ? boton('fed-descartar', 'd' + i, 'Descartar', () => { F.nuevos.delete(a.nombre); repintarFed(); $(`#fed-logos [data-f="s${i}"]`).focus(); }) : null));
    }) : el('li', null, 'No encuentro ninguna asociación en la página.'));
    const sueltos = logosSueltos();
    poner($('#fed-sueltos'), sueltos.length ? [el('p', { class: 'nota sin-margen' }, 'Logos guardados de asociaciones que ya no están en la página:'),
      el('ul', { class: 'fed-lista' }, sueltos.map((n, i) => el('li', { class: F.fuera.has(n) ? 'fed-fuera' : null }, el('b', { class: 'fed-nombre' }, n),
        el('div', { class: 'fed-imagenes' }, figura(F.guardados.get(n), 'Guardado')),
        el('div', { class: 'acciones' }, boton('fed-quitar', 'x' + i, F.fuera.has(n) ? 'No quitar' : 'Quitar', () => { if (!F.fuera.delete(n)) F.fuera.add(n); repintarFed(); })))))] : null);
    const cambios = cambiosFed();
    poner($('#fed-cambios'), cambios.length ? cambios.map((t) => el('li', { class: 'avisa' }, t)) : el('li', { class: 'ok' }, 'No hay nada que guardar.'));
    $('#fed-cambios').dataset.cambios = cambios.length;
    $('#fed-guardar').disabled = !cambios.length;
    $('#fed-recargar').textContent = cambios.length ? 'Descartar cambios y volver a cargar' : 'Volver a cargar';
    if (foco) { const b = $(`#paso-federacion [data-f="${foco}"]`); if (b) b.focus(); }
  }

  function vaciarVideo() {
    F.editando = null;
    for (const id of CASILLAS_VIDEO) $(id).value = '';
    $('#fed-video-error').textContent = '';
    $('#fed-anadir').textContent = 'Añadir vídeo'; $('#fed-dejar').hidden = true;
  }
  function corregirVideo(v) {
    vaciarVideo();
    F.editando = v;
    $('#fed-titulo').value = v.titulo; $('#fed-fecha').value = v.fecha; $('#fed-enlace').value = `https://youtu.be/${v.codigo}`;
    $('#fed-anadir').textContent = 'Aplicar corrección'; $('#fed-dejar').hidden = false;
    $('#fed-titulo').focus();
  }
  function anadirVideo() {
    const titulo = $('#fed-titulo').value.trim(), fecha = $('#fed-fecha').value, enlace = window.Extras.codigoDeEnlace($('#fed-enlace').value);
    const problema = !titulo ? 'Escribe el título del vídeo.' : !fecha ? 'Pon la fecha del vídeo.' : enlace.problema;
    if (problema) { $('#fed-video-error').textContent = problema; return; }
    const v = { titulo, fecha, codigo: enlace.codigo };
    if (F.editando) Object.assign(F.editando, v); else F.videos.push({ ...v, antes: null });
    ordenarVideos(); vaciarVideo(); decirFed(''); repintarFed();
    $('#fed-titulo').focus();
  }

  // Logo elegido → JPG de unos 400 px de lado como mucho, sobre blanco y de menos de Extras.MAX_LOGO bytes.
  async function reducirLogo(archivo) {
    const X = window.Extras;
    if (archivo.size > MAX_BYTES) throw new Error('es demasiado grande.');
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    if (!X.tipoImagen(bytes)) throw new Error('no es una imagen JPG ni PNG.');
    let img;
    try { img = await createImageBitmap(new Blob([bytes])); } catch (e) { throw new Error('está dañada y no se puede abrir.'); }
    const lienzo = document.createElement('canvas'), g = lienzo.getContext('2d');
    try {
      for (let lado = 400; lado >= 50; lado = Math.round(lado * 0.8)) {
        const escala = Math.min(1, lado / Math.max(img.width, img.height));
        lienzo.width = Math.max(1, Math.round(img.width * escala)); lienzo.height = Math.max(1, Math.round(img.height * escala));
        g.fillStyle = '#fff'; g.fillRect(0, 0, lienzo.width, lienzo.height);
        g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        for (const calidad of [0.92, 0.8, 0.65]) {
          const uri = lienzo.toDataURL('image/jpeg', calidad);
          if ((uri.length - 23) * 3 / 4 < X.MAX_LOGO) return uri;
        }
      }
    } finally { img.close(); }
    throw new Error('no se puede reducir lo suficiente.');
  }
  async function prepararLogo(nombre, archivo) {
    try {
      const uri = await reducirLogo(archivo);
      F.nuevos.set(nombre, uri);
      decirFed('');
      repintarFed();
    } catch (e) { decirFed(`No puedo usar «${archivo.name}»: ${e.message}`, true); }
  }

  async function guardarFederacion() {
    if (!cambiosFed().length) return;
    if (videoAMedias()) {
      decirFed(F.editando ? 'Tienes un vídeo a medio corregir: pulsa «Aplicar corrección» o «Dejarlo como estaba».' : 'Hay un vídeo escrito sin añadir: pulsa «Añadir vídeo» o vacía sus casillas.', true); return;
    }
    const nuevo = datosFed(), antes = JSON.stringify(F.publicado), despues = JSON.stringify(nuevo);
    const salida = { pre: $('#registro-fed'), acc: $('#reintento-fed') };
    let choque = false, plan;
    try {
      plan = window.Extras.planSobreLoPublicado(M, window.Extras.FEDERACION, nuevo, (a) => {
        const ahora = a && JSON.stringify(a.json);                                    // `despues`: ya había entrado y solo se perdió la respuesta
        if (ahora !== antes && ahora !== despues) { choque = true; throw new M.ErrorGH(0, CHOQUE, 'web'); }
      });
    } catch (e) { decirFed(e.message, true); return; }
    decirFed('');
    await correr(plan.pasos, salida, 'Guardado. Se verá en la web en uno o dos minutos.', () => { tomar(nuevo); repintarFed(); decirFed('Guardado. Se verá en la web en uno o dos minutos.'); });
    if (choque) { salida.pre.hidden = true; salida.pre.textContent = ''; salida.acc.hidden = true; decirFed(CHOQUE, true); }
  }

  // Lo que comparte el apartado «Ranking» (assets/ranking-apartado.js). alGuardar: lo leído del ranking anterior ya no vale.
  window.Publicar = { correr, siCaduco, cargarTorneos, pasoWebRanking, alGuardar: () => { E.ix = null; E.ixBytes = null; E.ixDe = ''; E.rkp = null; } };
  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.dataset.pagina !== 'publicar') return;
    pintarToken(); pintarTokenEnv();
    $('#archivo').addEventListener('change', alElegirArchivo);
    $('#publicar').addEventListener('click', () => Espera.tarea('publicar', E.modo === 'guardar' ? 'Guardando el archivo…' : E.dest === 'borr' ? 'Guardando el borrador…' : 'Publicando…', publicar, { escribe: true }));
    $('#cancelar').addEventListener('click', cancelarSubida);
    $('#guardar-solo').addEventListener('click', () => ofrecerGuardar('Lo guardo sin publicarlo.'));
    $('#actualizar').addEventListener('click', cargarTorneos);
    $('#persona-buscar-boton').addEventListener('click', () => Espera.tarea('buscar-persona', 'Buscando…', buscarPersona));
    $('#persona-buscar').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); Espera.tarea('buscar-persona', 'Buscando…', buscarPersona); } });
    $('#revisar-publicados').addEventListener('click', () => Espera.tarea('revisar-nombres', 'Revisando los nombres…', revisarPublicados));
    if (AR) AR.alLeer = botonesRanking;
    $('#plegar-federacion').addEventListener('toggle', () => cargarFederacion());
    cargarTorneos();
  });
})();
