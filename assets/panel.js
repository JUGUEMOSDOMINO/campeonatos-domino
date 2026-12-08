/* Panel de envíos de los jugadores (envios.html), para la mesa de control. Habla SOLO con el intermediario de resultados (assets/buzon.js, en la dirección de <meta name="intermediario">: la CSP no deja otra)
   y lee lo publicado en la web con la función `leer` de web.js (ya descifrada con la clave de la web). No escribe nada en la web ni en GitHub: K_env la crea publicar.html (paso 9).
   El token del intermediario lo guarda publicar.html (Conexión); aquí solo se lee, y se borra si el Worker lo rechaza (401) o si la persona pulsa «Quitar».

   LOS CÓDIGOS DE LOS JUGADORES: se enseñan UNA vez, al generarlos, y solo viven en la memoria de esta página (`codigos`). Nunca se guardan en el navegador (ni almacenamiento local ni de sesión, ni cookies), ni van a direcciones, al título, a atributos data-* ni a la consola.
   Se vacían al pulsar «Ya los he guardado» y al salir de la página (pagehide); mientras haya alguno en pantalla, cerrar o recargar avisa. */
(function (raiz) {
  'use strict';
  if (!raiz.document) return;
  const { el, poner, TIPOS_CON_ENVIOS } = raiz.TuMesa || {};
  const $ = (s) => raiz.document.querySelector(s);
  const ID = /^[a-z0-9][a-z0-9-]{2,59}$/;
  const T = {
    sinToken: 'Falta el token del intermediario. Pégalo en publicar.html (paso 1, Conexión) y vuelve a esta página.',
    tokenOk: 'Hay un token del intermediario guardado en este navegador. Se comprueba al elegir el campeonato.',
    funciona: 'La conexión con el intermediario funciona.',
    sinAbrir: 'Los envíos de este campeonato todavía no están abiertos. Ábrelos en publicar.html (paso 9).',
    sinSp: 'No hay ningún campeonato de Super-Prestigio publicado. Solo ellos reciben envíos desde el móvil.',
    sinPersonas: 'Sin código de persona: identifícalo en el paso 6 de la mesa de control',
    noLeer: 'No he podido leer el campeonato publicado. Comprueba la conexión y prueba otra vez dentro de un minuto.',
    salir: 'Hay códigos en pantalla que no se podrán volver a ver.',
    repetido: 'Mismo código de persona que otro jugador: corrígelo en el paso 6 de la mesa de control',
    marco: 'Este panel no se abre dentro de otra página. Ábrelo directamente en el navegador.',
    prueba: 'Estás en modo de prueba (datos de mentira): el panel no habla con el intermediario, para que el token no salga hacia ellos.',
  };

  async function iniciar(det) {
    if (raiz.top !== raiz.self) {   // dentro de otra página (clickjacking): ni lee, ni pregunta, ni habla con el intermediario
      raiz.document.querySelector('#paso-campeonato').hidden = true;
      const e = raiz.document.querySelector('#conexion-estado'); e.textContent = T.marco; e.classList.add('malo');
      return;
    }
    const M = raiz.Mesa, R = raiz.Reparto, Co = raiz.Codigos, Pe = raiz.Persona, E = raiz.Envios, B = raiz.Buzon, J = raiz.Jornada;
    const meta = raiz.document.querySelector('meta[name="intermediario"]');
    // Con ?d=datos/… solo habla con el Worker si las pruebas lo piden con esta marca de la ventana (no se puede poner desde la dirección de la web).
    const conMarca = raiz.__panelDePrueba === true, sinWorker = !!det.prueba && !conMarca;
    let cliente = null, modelo = null, kEnv = null, actual = null, t = null;
    let codigos = [];   // [{ codigo, sello, jugador, registrado }] — la ÚNICA copia de los códigos en claro: memoria de esta página
    let ocupado = false;
    // Lo que comparte con assets/jornadas.js (la jornada): el campeonato elegido, el cliente del intermediario, la lista de jugadores con sus sellos y el cuadro de confirmación.
    const ctx = { det, get t() { return t; }, get actual() { return actual; }, get kEnv() { return kEnv; }, get cliente() { return cliente; }, modelo: () => modelo, confirmar };
    const avisar = (detalle) => raiz.document.dispatchEvent(new CustomEvent('panel-campeonato', { detail: detalle }));

    const estado = (id, txt, malo) => { const e = $(id); e.textContent = txt || ''; e.classList.toggle('malo', !!malo); };
    const conexion = (txt, malo) => estado('#conexion-estado', txt, malo);
    const pintarConexion = () => {
      const hay = !!M.tokenEnv.obtener();
      conexion(hay ? T.tokenOk : T.sinToken, !hay);
      poner($('#conexion-acciones'), el('a', { class: 'boton sec', href: 'publicar.html' }, 'Ir a publicar.html'),
        hay ? el('button', { type: 'button', class: 'boton sec', id: 'token-env-quitar', onclick: () => { M.tokenEnv.borrar(); cliente = null; ocultarTodo(); pintarConexion(); } }, 'Quitar el token del intermediario') : null);
    };
    const ocultarTodo = () => { avisar(null); vaciarTodo(); $('#paso-codigos').hidden = true; estado('#campeonato-estado', ''); $('#envio-enlace').hidden = true; };

    /* ---------- los códigos en memoria ---------- */
    const hayCodigos = () => codigos.length > 0;
    function vaciarTodo() { R.vaciar(codigos); poner($('#reparto-lista')); $('#reparto').hidden = true; $('#reparto-aviso-pdf').hidden = true; $('#reparto').classList.remove('desenfocado'); $('#campeonato').disabled = false; estado('#reparto-estado', ''); }
    const avisoSalir = (ev) => { if (hayCodigos()) { ev.preventDefault(); ev.returnValue = T.salir; return T.salir; } };
    raiz.addEventListener('beforeunload', avisoSalir);
    raiz.addEventListener('pagehide', vaciarTodo);

    /* ---------- elegir campeonato ---------- */
    let indice = null;
    try { indice = await det.leer(`${det.base}/indice.json`, true); } catch (e) { indice = null; }
    const sp = ((indice && indice.torneos) || []).filter((x) => x && TIPOS_CON_ENVIOS.includes(x.tipo) && ID.test(x.id || ''));
    const sel = $('#campeonato');
    for (const x of sp) sel.append(el('option', { value: x.id }, x.nombre || x.id));
    if (!sp.length) estado('#campeonato-estado', indice ? T.sinSp : T.noLeer, !indice);
    pintarConexion();

    sel.addEventListener('change', () => { elegir(sel.value).catch(() => { estado('#campeonato-estado', T.noLeer, true); }); });

    async function leerPersonas() {
      try { const l = Pe.leer(await det.leer(`${det.base}/personas.json`, true)); return l.error ? Pe.vacio() : l.datos; } catch (e) { return Pe.vacio(); }
    }
    async function refrescar() {   // vuelve a mirar qué códigos hay activos en el intermediario y recalcula quién falta
      const activos = await cliente.codigos();
      modelo = await R.preparar({ t, actual, personas: await leerPersonas(), kEnv, activos, mesas: J.mesasPendientes(actual.emparejamientos) });
      pintarCodigos();
    }
    async function elegir(id) {
      if (hayCodigos()) { sel.value = t || ''; return estado('#campeonato-estado', 'Antes de cambiar de campeonato, pulsa «Ya los he guardado» en los códigos de la pantalla.', true); }
      ocultarTodo(); t = null; cliente = null; modelo = null; kEnv = null; actual = null;
      if (!id) return;
      if (!ID.test(id)) return estado('#campeonato-estado', T.noLeer, true);
      if (sinWorker) return estado('#campeonato-estado', T.prueba, true);
      estado('#campeonato-estado', 'Leyendo el campeonato…');
      actual = await det.leer(`${det.base}/${id}/actual.json`, true);
      if (!actual.torneo || !TIPOS_CON_ENVIOS.includes(actual.torneo.tipo)) return estado('#campeonato-estado', T.sinSp, true);
      kEnv = await E.claveEnvios(det.leer, `${det.base}/${id}/envios.json`);
      if (!kEnv) { poner($('#campeonato-estado'), T.sinAbrir + ' ', el('a', { href: 'publicar.html' }, 'Ir a publicar.html')); $('#campeonato-estado').classList.remove('malo'); return; }
      t = id;
      $('#envio-enlace-url').textContent = new URL(raiz.TuMesa.url('resultado.html', { t: id }), raiz.document.baseURI).href; $('#envio-enlace').hidden = false;
      try {
        cliente = B.cliente({ base: meta && meta.content, t, token: () => M.tokenEnv.obtener(), alCaducar: () => M.tokenEnv.borrar() });
        await refrescar();
      } catch (e) {
        cliente = null; t = null; ocultarTodo();
        if (e && e.estado === 401) pintarConexion();
        conexion(e && e.message ? e.message : T.noLeer, true);
        return estado('#campeonato-estado', 'No se ha podido hablar con el intermediario. Mira la conexión (paso 1).', true);
      }
      estado('#campeonato-estado', `${actual.torneo.nombre || id}`);
      conexion(T.funciona);
      $('#paso-codigos').hidden = false;
      avisar(ctx);
    }

    /* ---------- lista de parejas y jugadores ---------- */
    const nj = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    function pintarCodigos() {
      const m = modelo, sinCodigo = m.faltan.length, repetidos = m.repetidos.flat(), sinPersona = m.sinIdentificar.length - repetidos.length;
      const quien = (j) => `${j.nombre || 'Jugador ' + j.puesto} (pareja ${j.pareja})`;
      estado('#codigos-resumen', [sinCodigo ? `${nj(sinCodigo, 'jugador sin código', 'jugadores sin código')} de envío.` : 'Todos tienen código de envío.',
        sinPersona ? `${nj(sinPersona, 'jugador sin código de persona', 'jugadores sin código de persona')}: no se les puede generar nada hasta identificarlos.` : '',
        m.repetidos.length ? `${m.repetidos.map((g) => g.map(quien).join(' y ')).join('; ')}: tienen el mismo código de persona. No se les genera código a ninguno hasta que lo corrijas en el paso 6 de la mesa de control.` : '',
        m.huerfanos.length ? `Hay ${nj(m.huerfanos.length, 'código activo que no es', 'códigos activos que no son')} de nadie de esta lista (alguien se ha cambiado de código de persona). Regenera el del jugador afectado.` : ''].filter(Boolean).join(' '));
      $('#codigos-generar').disabled = !sinCodigo || ocupado;
      const cuerpo = $('#codigos-tabla tbody');
      poner(cuerpo, m.parejas.map((p) => el('tr', null,
        el('td', { class: 'celda-pareja', 'data-etiqueta': 'Pareja' }, el('b', null, `${p.id} · ${p.corto}`),
          p.jugadores.filter((j) => j.sello).length > 1 ? el('div', null, el('button', { type: 'button', class: 'boton sec chico', disabled: ocupado, onclick: () => regenerar('pareja', p.jugadores, `la pareja ${p.id} (${p.corto})`) }, 'Regenerar los de la pareja')) : null),
        el('td', { class: 'celda-jugadores', 'data-etiqueta': 'Jugadores' }, p.jugadores.map((j) => el('div', { class: 'jugador-fila' },
          el('span', { class: 'jugador-nombre' }, j.nombre || `Jugador ${j.puesto}`),
          j.sello ? el('span', { class: 'jugador-estado' }, j.activo ? 'Tiene código' : 'Sin código') : el('span', { class: 'jugador-estado malo' }, j.repetido ? T.repetido : T.sinPersonas),
          j.sello ? el('button', { type: 'button', class: 'boton sec chico', disabled: ocupado, onclick: () => regenerar('jugador', [j], j.nombre || `el jugador ${j.puesto} de la pareja ${p.id}`) }, j.activo ? 'Regenerar' : 'Generar') : null))))));
      const mesas = J.mesasPendientes(actual.emparejamientos);
      poner($('#codigos-mesas'), mesas.length ? el('details', { class: 'mesas-det' }, el('summary', null, `Mesas de la jornada ${actual.jornada ? actual.jornada.numero : ''} (${mesas.length})`),
        mesas.map((x) => { const clave = `${x.grupo}|${x.mesa}`, ss = m.alcances.mesas[clave] || [], js = m.jugadores.filter((j) => j.sello && ss.includes(j.sello));
          return el('div', { class: 'jugador-fila' }, el('span', { class: 'jugador-nombre' }, `Grupo ${x.grupo}, mesa ${x.mesa}`),
            el('button', { type: 'button', class: 'boton sec chico', disabled: !js.length || ocupado, onclick: () => regenerar('mesa', js, `la mesa ${x.mesa} del grupo ${x.grupo}`) }, 'Regenerar los de la mesa')); })) : null);
      $('#regen-campeonato').disabled = !m.jugadores.some((j) => j.sello) || ocupado;
    }

    /* ---------- confirmar (cada alcance, la suya; cuanto más grande, más fuerte) ---------- */
    function confirmar(texto, palabra, boton) {
      return new Promise((fin) => {
        const caja = $('#confirmar'), campo = $('#confirmar-escribir'), si = $('#confirmar-si'), no = $('#confirmar-no');
        $('#confirmar-texto').textContent = texto; $('#confirmar-palabra').textContent = palabra || ''; campo.value = '';
        for (const x of [$('#confirmar-escribir-caja'), campo]) x.hidden = !palabra;
        si.textContent = boton; si.disabled = !!palabra; caja.hidden = false;
        const cerrar = (v) => { caja.hidden = true; campo.value = ''; si.onclick = no.onclick = campo.oninput = null; fin(v); };
        campo.oninput = () => { si.disabled = campo.value.trim() !== palabra; };
        si.onclick = () => cerrar(true); no.onclick = () => cerrar(false);
        if (caja.scrollIntoView) caja.scrollIntoView({ block: 'center' });
        (palabra ? campo : no).focus();
      });
    }

    /* ---------- generar y regenerar ---------- */
    async function lanzar(jugadores, regenerar) {
      const nuevos = R.crear(jugadores, { regenerar });
      if (!nuevos.length) return estado('#codigos-resumen', 'No hay ningún jugador al que se le pueda generar un código.', true);
      const sellos = new Set(nuevos.map((n) => n.sello));
      const quedan = codigos.filter((c) => !sellos.has(c.sello));
      codigos.length = 0; codigos.push(...quedan, ...nuevos);
      $('#campeonato').disabled = true;
      await enviarPendientes();
    }
    async function enviarPendientes() {
      ocupado = true; pintarCodigos(); estado('#reparto-estado', 'Registrando los códigos en el intermediario…');
      let r;
      try { r = await R.enviar(cliente, codigos); } finally { ocupado = false; }
      if (r.error && r.error.estado === 401) pintarConexion();
      const faltan = codigos.filter((c) => !c.registrado).length;
      estado('#reparto-estado', r.error ? `${r.error.message || 'No se ha podido registrar.'} Registrados: ${codigos.length - faltan} de ${codigos.length}. Los que faltan no valen todavía: no los entregues.` : `Registrados ${codigos.length} códigos.`, !!r.error);
      pintarReparto();
      $('#reparto-reintentar').hidden = !faltan;
      try { await refrescar(); } catch (e) { /* la lista se queda como estaba */ }
    }
    $('#codigos-generar').addEventListener('click', () => { lanzar(modelo.faltan, false).catch(() => estado('#reparto-estado', 'No se han podido generar los códigos. Prueba otra vez.', true)); });
    $('#reparto-reintentar').addEventListener('click', () => { enviarPendientes().catch(() => estado('#reparto-estado', 'No se ha podido registrar. Prueba otra vez.', true)); });
    async function regenerar(alcance, jugadores, quien) {
      if (ocupado) return;                      // ya se está registrando algo: nada nuevo hasta que acabe
      const con = jugadores.filter((j) => j.sello);
      if (!con.length) return;
      const texto = alcance === 'campeonato'
        ? `Vas a regenerar los códigos de TODOS los jugadores del campeonato (${con.length}). Todos los códigos que ya repartiste dejan de valer y tendrás que dar uno nuevo a cada jugador.`
        : `Vas a regenerar el código de ${quien} (${nj(con.length, 'jugador', 'jugadores')}). El código que tenían deja de valer y tendrás que dar el nuevo a cada uno.`;
      if (!(await confirmar(texto, alcance === 'campeonato' ? 'REGENERAR' : '', alcance === 'campeonato' ? 'Sí, regenerar todos' : 'Sí, regenerar'))) return;
      await lanzar(con, true).catch(() => estado('#reparto-estado', 'No se han podido regenerar los códigos. Prueba otra vez.', true));
    }
    $('#regen-campeonato').addEventListener('click', () => { regenerar('campeonato', modelo.jugadores, 'todo el campeonato').catch(() => {}); });

    /* ---------- el reparto en pantalla ---------- */
    function pintarReparto() {
      const caja = $('#reparto');
      if (!hayCodigos()) { caja.hidden = true; poner($('#reparto-lista')); return; }
      caja.hidden = false;
      $('#reparto-cabecera').textContent = modelo.nombre;
      const porSello = new Map(codigos.map((c) => [c.sello, c]));
      poner($('#reparto-lista'), modelo.parejas.map((p) => {
        const con = p.jugadores.filter((j) => j.sello && porSello.has(j.sello));
        return con.length ? el('section', { class: 'reparto-pareja' }, el('h3', null, `Pareja ${p.id} · ${p.corto}`),
          con.map((j) => { const c = porSello.get(j.sello); return el('div', { class: 'tira' + (c.registrado ? '' : ' sin-registrar') },
            el('span', { class: 'tira-campeonato' }, modelo.nombre), el('span', { class: 'tira-nombre' }, j.nombre || `Jugador ${j.puesto}`), el('span', { class: 'tira-codigo' }, c.codigo),
            c.registrado ? null : el('span', { class: 'tira-aviso' }, 'Sin registrar todavía: no lo entregues')); })) : null;
      }));
    }
    $('#envio-enlace-copiar').addEventListener('click', async () => {
      try { await raiz.navigator.clipboard.writeText($('#envio-enlace-url').textContent); estado('#envio-enlace-estado', 'Enlace copiado.'); }
      catch (e) { estado('#envio-enlace-estado', 'No he podido copiarlo. Selecciónalo y cópialo a mano.', true); }
    });
    $('#reparto-copiar').addEventListener('click', async () => {
      try { await raiz.navigator.clipboard.writeText(R.textoParaCopiar(modelo, codigos.filter((c) => c.registrado))); estado('#reparto-estado', 'Copiado. Pégalo en un sitio seguro y borra el portapapeles cuando termines.'); }
      catch (e) { estado('#reparto-estado', 'Este navegador no me deja copiar. Apúntalos de la pantalla o imprímelos.', true); }
    });
    $('#reparto-ocultar').addEventListener('click', (ev) => { const o = $('#reparto').classList.toggle('desenfocado'); ev.target.textContent = o ? 'Mostrar' : 'Ocultar'; });
    $('#reparto-imprimir').addEventListener('click', () => { $('#reparto-aviso-pdf').hidden = false; });
    $('#reparto-imprimir-no').addEventListener('click', () => { $('#reparto-aviso-pdf').hidden = true; });
    $('#reparto-imprimir-seguir').addEventListener('click', () => { $('#reparto-aviso-pdf').hidden = true; $('#reparto').classList.remove('desenfocado'); $('#reparto-ocultar').textContent = 'Ocultar'; raiz.print(); });
    $('#reparto-guardados').addEventListener('click', async () => {
      if (!(await confirmar('Al pulsar «Sí» se borran los códigos de esta pantalla y no se podrán volver a ver. Si alguno se pierde, habrá que regenerarlo. ¿Los has guardado todos?', '', 'Sí, ya los he guardado'))) return;
      vaciarTodo(); await refrescar().catch(() => {}); $('#codigos-resumen').textContent += ' Códigos borrados de la pantalla.';
    });
  }

  raiz.document.addEventListener('panel-listo', (ev) => {
    iniciar(ev.detail).catch(() => { const e = raiz.document.querySelector('#conexion-estado'); if (e) e.textContent = 'No he podido abrir el panel. Recarga la página; si sigue igual, avisa a quien mantiene la web.'; });
  });
})(typeof window !== 'undefined' ? window : globalThis);
