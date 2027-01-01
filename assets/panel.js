/* Panel de envíos de los jugadores (envios.html), para la mesa de control. Habla SOLO con el intermediario de resultados (assets/buzon.js, en la dirección de <meta name="intermediario">: la CSP no deja otra)
   y lee lo publicado en la web con la función `leer` de web.js (ya descifrada con la clave de la web). No escribe nada en la web ni en GitHub: K_env la crea publicar.html (paso 7).
   El token del intermediario lo guarda publicar.html (Conexión); aquí solo se lee, y se borra si el Worker lo rechaza (401) o si la persona pulsa «Quitar».

   LAS ENTRADAS DE LOS JUGADORES: el jugador entra con las 4 últimas cifras de su licencia. Aquí se registran (botón «Registrar licencias»): sale de la hoja WEB ya publicada y al intermediario solo llega la clave
   de entrada ya mezclada con K_env, el sello y la etiqueta pública (pareja y puesto). Ninguna licencia ni sus 4 cifras se guardan en el navegador ni salen de esta página; no hay nada que repartir ni imprimir. */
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
    sinAbrir: 'Los envíos de este campeonato todavía no están abiertos. Ábrelos en publicar.html (paso 7).',
    sinSp: 'No hay ningún campeonato de Super-Prestigio publicado. Solo ellos reciben envíos desde el móvil.',
    soloTerminados: 'No hay ningún campeonato sin terminar que reciba envíos. Para ver los terminados, marca «Ver también los terminados».',
    sinPersonas: 'Sin identificar: búscalo en el paso 6 de la mesa de control',
    sinLicencia: 'Sin licencia en los datos: no puede enviar (envía su compañero o la otra pareja)',
    noLeer: 'No he podido leer el campeonato publicado. Comprueba la conexión y prueba otra vez dentro de un minuto.',
    repetido: 'Consta como la misma persona que otro jugador: corrígelo en el paso 6 de la mesa de control',
    marco: 'Este panel no se abre dentro de otra página. Ábrelo directamente en el navegador.',
    prueba: 'Estás en modo de prueba (datos de mentira): el panel no habla con el intermediario, para que el token no salga hacia ellos.',
  };

  async function iniciar(det) {
    if (raiz.top !== raiz.self) {   // dentro de otra página (clickjacking): ni lee, ni pregunta, ni habla con el intermediario
      raiz.document.querySelector('#paso-campeonato').hidden = true;
      const e = raiz.document.querySelector('#conexion-estado'); e.textContent = T.marco; e.classList.add('malo');
      return;
    }
    const M = raiz.Mesa, R = raiz.Reparto, Pe = raiz.Persona, E = raiz.Envios, B = raiz.Buzon, J = raiz.Jornada;
    const meta = raiz.document.querySelector('meta[name="intermediario"]');
    // Con ?d=datos/… solo habla con el Worker si las pruebas lo piden con esta marca de la ventana (no se puede poner desde la dirección de la web).
    const conMarca = raiz.__panelDePrueba === true, sinWorker = !!det.prueba && !conMarca;
    let cliente = null, modelo = null, kEnv = null, actual = null, t = null;
    let ocupado = false;
    // Lo que comparte con assets/jornadas.js (la jornada): el campeonato elegido, el cliente del intermediario, la lista de jugadores con sus sellos y el cuadro de confirmación.
    const ctx = { det, get t() { return t; }, get actual() { return actual; }, set actual(v) { actual = v; }, get kEnv() { return kEnv; }, get cliente() { return cliente; }, modelo: () => modelo, confirmar };
    const avisar = (detalle) => raiz.document.dispatchEvent(new CustomEvent('panel-campeonato', { detail: detalle }));

    const estado = (id, txt, malo) => { const e = $(id); e.textContent = txt || ''; e.classList.toggle('malo', !!malo); };
    const conexion = (txt, malo) => estado('#conexion-estado', txt, malo);
    const pintarConexion = () => {
      const hay = !!M.tokenEnv.obtener();
      conexion(hay ? T.tokenOk : T.sinToken, !hay);
      poner($('#conexion-acciones'), el('a', { class: 'boton sec', href: 'publicar.html' }, 'Ir a publicar.html'),
        hay ? el('button', { type: 'button', class: 'boton sec', id: 'token-env-quitar', onclick: () => { M.tokenEnv.borrar(); cliente = null; ocultarTodo(); pintarConexion(); } }, 'Quitar el token del intermediario') : null);
    };
    const equipos = (detalle) => raiz.document.dispatchEvent(new CustomEvent('panel-equipos', { detail: detalle }));   // el campeonato por equipos tiene sus propios apartados (equipos-mesa.js)
    const ocultarTodo = () => { avisar(null); equipos(null); estado('#licencias-estado', ''); $('#paso-licencias').hidden = true; estado('#campeonato-estado', ''); $('#envio-enlace').hidden = true; };

    /* ---------- elegir campeonato ---------- */
    let indice = null;
    try { indice = await det.leer(`${det.base}/indice.json`, true); } catch (e) { indice = null; }
    const todos = ((indice && indice.torneos) || []).filter((x) => x && TIPOS_CON_ENVIOS.includes(x.tipo) && ID.test(x.id || ''));
    const terminado = (x) => x.estado === 'terminado';
    const vivos = todos.filter((x) => !terminado(x) && (x.tipo !== 'parejas' || x.estado === 'en_juego'));   // parejas: solo los que están en juego (los de los sábados)
    const hayTerminados = todos.some(terminado);
    const sel = $('#campeonato'), ver = $('#ver-terminados');
    // Los terminados (de cualquier tipo) solo salen con la casilla marcada. Si el elegido deja de estar, el desplegable se queda en «Elige un campeonato…».
    function rellenar() {
      const antes = sel.value;
      poner(sel, sel.options[0], todos.filter((x) => vivos.includes(x) || (ver.checked && terminado(x))).map((x) => el('option', { value: x.id }, (x.nombre || x.id) + (terminado(x) ? ' (terminado)' : ''))));
      sel.value = antes;
      if (sel.selectedIndex < 0) sel.value = '';
      return sel.value !== antes;
    }
    const avisoLista = () => {
      if (sel.value) return;
      const txt = !indice ? T.noLeer : vivos.length || (ver.checked && hayTerminados) ? '' : hayTerminados ? T.soloTerminados : T.sinSp;
      estado('#campeonato-estado', txt, !indice);
    };
    const alElegir = () => { elegir(sel.value).then(avisoLista).catch(() => { estado('#campeonato-estado', T.noLeer, true); }); };
    ver.checked = false; $('#terminados-caja').hidden = !hayTerminados;
    rellenar(); avisoLista();
    pintarConexion();

    sel.addEventListener('change', alElegir);
    ver.addEventListener('change', () => { if (rellenar()) alElegir(); else avisoLista(); });

    async function leerPersonas() {
      try { const l = Pe.leer(await det.leer(`${det.base}/personas.json`, true)); return l.error ? Pe.vacio() : l.datos; } catch (e) { return Pe.vacio(); }
    }
    /* Huella de lo que se registraría (sello, clave ya mezclada con K_env, pareja, puesto): el intermediario solo devuelve sellos, así que así se nota que una licencia ha cambiado con el mismo sello. Vive solo en este navegador (assets/huella.js). */
    let huella = null, cambiadas = false;
    async function huellaDe(lista) {
      const txt = lista.map((x) => [x.sello, x.clave, x.pareja, x.puesto].join('|')).sort().join('\n');
      const h = new Uint8Array(await raiz.crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)));
      return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
    }
    async function refrescar() {   // vuelve a mirar qué licencias hay registradas en el intermediario y recalcula quién falta
      const activos = await cliente.licencias();
      modelo = await R.preparar({ t, actual, personas: await leerPersonas(), kEnv, activos, mesas: J.mesasPendientes(actual.emparejamientos, actual.torneo && actual.torneo.tipo === 'parejas' ? 'parejas' : undefined) });
      huella = await huellaDe(await R.entradas(modelo, kEnv));
      const guardada = raiz.Huella.leer(t);   // la huella que este navegador guardó al registrar; si no hay (otro navegador, almacenamiento bloqueado), solo se comparan los sellos
      cambiadas = !!guardada && guardada !== huella;
      pintarLicencias();
    }
    async function elegir(id) {
      ocultarTodo(); t = null; cliente = null; modelo = null; kEnv = null; actual = null;
      if (!id) return;
      if (!ID.test(id)) return estado('#campeonato-estado', T.noLeer, true);
      if (sinWorker) return estado('#campeonato-estado', T.prueba, true);
      estado('#campeonato-estado', 'Leyendo el campeonato…');
      const leido = await det.leer(`${det.base}/${id}/actual.json`, true);
      if (sel.value !== id) return;
      actual = leido;
      if (!actual.torneo || !TIPOS_CON_ENVIOS.includes(actual.torneo.tipo)) return estado('#campeonato-estado', T.sinSp, true);
      const clave = await E.claveEnvios(det.leer, `${det.base}/${id}/envios.json`);
      if (sel.value !== id) return;
      kEnv = clave;
      if (!kEnv) { poner($('#campeonato-estado'), T.sinAbrir + ' ', el('a', { href: 'publicar.html' }, 'Ir a publicar.html')); $('#campeonato-estado').classList.remove('malo'); return; }
      t = id;
      $('#envio-enlace-url').textContent = new URL(raiz.TuMesa.url('resultado.html', { t: id }), raiz.document.baseURI).href; $('#envio-enlace').hidden = false;
      try {
        cliente = B.cliente({ base: meta && meta.content, t, token: () => M.tokenEnv.obtener(), alCaducar: () => M.tokenEnv.borrar() });
        if (actual.torneo.tipo === 'equipos') await cliente.estadoCampeonato(); else await refrescar();   // la primera petición: comprueba el token
        if (sel.value !== id) return;
      } catch (e) {
        if (sel.value !== id) return;
        cliente = null; t = null; ocultarTodo();
        if (e && e.estado === 401) pintarConexion();
        conexion(e && e.message ? e.message : T.noLeer, true);
        return estado('#campeonato-estado', 'No se ha podido hablar con el intermediario. Mira la conexión (paso 1).', true);
      }
      estado('#campeonato-estado', `${actual.torneo.nombre || id}`);
      conexion(T.funciona);
      if (actual.torneo.tipo === 'equipos') return equipos(ctx);
      $('#paso-licencias').hidden = false;
      avisar(ctx);
    }

    /* ---------- lista de parejas y jugadores ---------- */
    const nj = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    function pintarLicencias() {
      const m = modelo, quien = (j) => `${j.nombre || 'Jugador ' + j.puesto} (pareja ${j.pareja})`, ocupadoAhora = ocupado;
      const sinPersona = m.sinPersona.filter((j) => !j.repetido), repetidos = m.sinPersona.filter((j) => j.repetido);
      const todoBien = m.registrables.length > 0 && !m.faltan.length && !m.huerfanos.length && !cambiadas;
      estado('#licencias-resumen', [m.faltan.length ? `${nj(m.faltan.length, 'jugador sin registrar', 'jugadores sin registrar')}.` : (m.registrables.length ? 'Todas las licencias están registradas.' : 'No hay ninguna licencia que registrar.'),
        todoBien ? 'Coinciden con las publicadas, por eso «Registrar licencias» está en gris. Si publicas licencias distintas, se encenderá. Para registrarlas otra vez a la fuerza, usa «Modificar licencias».' : '',
        cambiadas && !m.faltan.length ? 'Las licencias publicadas han cambiado desde la última vez que las registraste desde este navegador: pulsa «Registrar licencias».' : '',
        m.sinLicencia.length ? `${nj(m.sinLicencia.length, 'jugador sin licencia en los datos', 'jugadores sin licencia en los datos')} (sin identificar): ${m.sinLicencia.map(quien).join(', ')}. No pueden enviar; envía su compañero o la otra pareja.` : '',
        sinPersona.length ? (sinPersona.length === 1 ? '1 jugador sin identificar: no se le puede registrar hasta identificarlo.' : `${sinPersona.length} jugadores sin identificar: no se les puede registrar hasta identificarlos.`) : '',
        repetidos.length ? `${repetidos.map(quien).join(' y ')} constan como la misma persona. No se registra a ninguno hasta que lo corrijas en el paso 6 de la mesa de control.` : '',
        m.compartidas.length ? `${nj(m.compartidas.length, 'grupo de jugadores comparte', 'grupos de jugadores comparten')} las 4 cifras (${m.compartidas.map((g) => g.map(quien).join(' y ')).join('; ')}): al entrar elegirán su nombre.` : '',
        m.huerfanos.length ? `Hay ${nj(m.huerfanos.length, 'entrada registrada que no es', 'entradas registradas que no son')} de nadie de esta lista (alguien de la lista ha pasado a ser otra persona al unir o separar). Vuelve a registrar las licencias.` : ''].filter(Boolean).join(' '));
      const falta = m.faltan.length, avisos = !!(m.sinLicencia.length || sinPersona.length || repetidos.length || m.compartidas.length || m.huerfanos.length || cambiadas);
      raiz.Plegables.apartado('plegar-licencias', (falta ? (falta === 1 ? 'falta 1' : `faltan ${falta}`) : nj(m.registrables.length, 'registrada', 'registradas')) + (avisos ? ' · con avisos' : ''), !!(falta || avisos || !m.registrables.length));
      $('#licencias-registrar').disabled = !m.registrables.length || ocupadoAhora || todoBien;
      $('#licencias-modificar').disabled = !m.registrables.length || ocupadoAhora;
      poner($('#licencias-tabla tbody'), m.parejas.map((p) => el('tr', null,
        el('td', { class: 'celda-pareja', 'data-etiqueta': 'Pareja' }, el('b', null, `${p.id} · ${p.corto}`)),
        el('td', { class: 'celda-jugadores', 'data-etiqueta': 'Jugadores' }, p.jugadores.map((j) => el('div', { class: 'jugador-fila' },
          el('span', { class: 'jugador-nombre' }, j.nombre || `Jugador ${j.puesto}`),
          !j.sello ? el('span', { class: 'jugador-estado malo' }, j.repetido ? T.repetido : T.sinPersonas)
            : !j.cuatro ? el('span', { class: 'jugador-estado malo' }, T.sinLicencia)
            : el('span', { class: 'jugador-estado' }, j.registrado ? 'Registrada' : 'Sin registrar')))))));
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

    /* ---------- registrar las licencias ---------- */
    async function registrar() {
      if (ocupado || !modelo) return;
      ocupado = true; pintarLicencias(); estado('#licencias-estado', 'Registrando las licencias en el intermediario…');
      let r;
      try { r = await R.enviar(cliente, await R.entradas(modelo, kEnv)); } finally { ocupado = false; pintarLicencias(); }
      if (r.error && r.error.estado === 401) pintarConexion();
      if (!r.error) raiz.Huella.guardar(t, await huellaDe(await R.entradas(modelo, kEnv)));
      estado('#licencias-estado', r.error ? `${r.error.message || 'No se ha podido registrar.'} Prueba otra vez antes de dar el enlace a los jugadores.` : `Registradas ${r.registradas} licencias.`, !!r.error);
      try { await refrescar(); } catch (e) { pintarLicencias(); }
    }
    $('#licencias-registrar').addEventListener('click', () => { registrar().catch(() => { ocupado = false; estado('#licencias-estado', 'No se ha podido registrar. Prueba otra vez.', true); }); });
    async function modificar() {
      if (ocupado || !modelo) return;
      if (!(await confirmar('Vas a volver a registrar las licencias de todos los jugadores, aunque ya estén registradas. Quien ya ha enviado conserva sus envíos y su sello no cambia. Lo que cambia: quien tenga ahora otra licencia tendrá que entrar con las 4 últimas cifras nuevas, y las antiguas dejan de valer; las entradas que ya no son de nadie de la lista se borran. Se puede deshacer volviendo a registrar las licencias anteriores.', '', 'Sí, seguir'))) return;
      if (!(await confirmar('Última comprobación: se sustituye la lista entera de entradas de este campeonato en el intermediario.', 'MODIFICAR', 'Sí, modificar las licencias'))) return;
      await registrar();
    }
    $('#licencias-modificar').addEventListener('click', () => { modificar().catch(() => { ocupado = false; estado('#licencias-estado', 'No se ha podido modificar. Prueba otra vez.', true); }); });
    $('#envio-enlace-copiar').addEventListener('click', async () => {
      try { await raiz.navigator.clipboard.writeText($('#envio-enlace-url').textContent); estado('#envio-enlace-estado', 'Enlace copiado.'); }
      catch (e) { estado('#envio-enlace-estado', 'No he podido copiarlo. Selecciónalo y cópialo a mano.', true); }
    });
  }

  raiz.document.addEventListener('panel-listo', (ev) => {
    iniciar(ev.detail).catch(() => { const e = raiz.document.querySelector('#conexion-estado'); if (e) e.textContent = 'No he podido abrir el panel. Recarga la página; si sigue igual, avisa a quien mantiene la web.'; });
  });
})(typeof window !== 'undefined' ? window : globalThis);
