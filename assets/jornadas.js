/* La jornada en el panel de envíos (envios.html): abrir los envíos, actualizar la lista de mesas, cerrar y reabrir; leer lo que han enviado los jugadores mesa a mesa (assets/revision.js, que juzga con
   assets/juicio.js y nunca se fía del servidor); aceptar, descartar o escribir el resultado a mano; el bloque para pegar en la hoja P.k del Excel; las jornadas anteriores (solo lectura) y cerrar el campeonato.
   Habla solo con el intermediario (por el cliente que le da panel.js) y lee de la web lo ya publicado. No escribe nada en la web ni en GitHub: los resultados aceptados salen como texto para pegar.
   Lo que la mesa de control escribe a mano se guarda además en este navegador (assets/mano.js) hasta que la web lo publica igual, se quita a mano o se cierra el campeonato. Los textos hablan de «la mesa de control» cuando actúa el panel.

   Una sola cosa a la vez: mientras se trabaja (`ocupado`: aceptar, escribir, abrir, cerrar, leer y también con una confirmación abierta) el selector de jornada y todos los botones de acción están desactivados,
   y lo que se pulse a la fuerza se ignora. Cada plan lleva su jornada (la de la que se leyó, assets/revision.js) y las jornadas anteriores nunca reciben escrituras.
   Lo que se decide va con lo que la mesa de control vio: cada paso manda la versión del envío leído y el intermediario no acepta si ya es otra (409 «cambiado», sin escribir nada): la mesa se vuelve a leer,
   queda con el envío nuevo a la vista y fuera del bloque del Excel. Segunda capa, por si el intermediario aceptara algo distinto: lo aceptado se compara con lo que la mesa de control vio (`vistos`).
   Al cerrar la ÚLTIMA jornada (la actual es la que dice `torneo.n_jornadas` del campeonato publicado; sin ese dato, nunca) se ofrece cerrar también el campeonato con una sola pregunta. Son dos peticiones que se pueden
   repetir sin efecto doble (cerrar una jornada ya cerrada y cerrar un campeonato ya cerrado no hacen nada más); si la segunda se corta, queda el botón «Cerrar también el campeonato» (solo en la memoria de la página). */
(function (raiz) {
  'use strict';
  if (!raiz.document) return;
  const { el, poner } = raiz.TuMesa || {};
  const $ = (s) => raiz.document.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const VEREDICTOS = {
    sin_envios: 'Nadie ha enviado nada de esta mesa.',
    sobre_de_otra_mesa: 'Un envío es de otra mesa.',
    marca_de_otro_resultado: 'Un envío no es de fiar: su resultado y su marca no cuadran.',
    tantos_fuera_de_cota: 'Un envío trae unos tantos que no pueden ser.',
    envio_ilegible: 'Un envío no se puede leer.',
    misma_pareja_no_coincide: 'Los dos jugadores de una misma pareja han enviado cosas distintas.',
    no_jugada_contra_resultado: 'Una pareja dice que no se jugó y la otra envía un resultado.',
    orientacion_invertida: 'Parece que un jugador ha puesto el resultado al revés.',
    parejas_no_coinciden: 'Las dos parejas no están de acuerdo.',
    solo_una_pareja: 'Solo una pareja ha enviado el resultado.',
    coinciden: 'Los jugadores coinciden.',
  };
  const AVISOS = { envios_anteriores: 'Hay envíos de antes de cambiar la lista de mesas: no cuentan.', jugador_fuera_de_la_lista: 'Alguien que ya no está en esta mesa ha enviado algo: no cuenta.', lado_distinto_del_servidor: 'El intermediario tiene a algún jugador en el lado contrario al de la lista.',
    misma_pareja_delegada: 'Atención: los dos envíos son de la misma pareja («la otra pareja me ha pedido que lo envíe yo»). La otra pareja no ha enviado nada: confírmalo con ellos antes de aceptar.' };
  const delegada = (f) => !!(f.juicio && f.juicio.avisos.includes('misma_pareja_delegada'));   // los dos envíos son de la misma pareja: se acepta mesa a mesa, mirándolo, no con «Aceptar todas»
  const PARTIDAS = ['2-0', '2-1', '1-2', '0-2'];

  let ctx = null, cierrePendiente = null, ronda = 0, j = null, mesas = [], filas = [], envioW = 'sin_abrir', sinLeer = false, soloLectura = false, ocupado = false, turno = 0;
  const manuales = {}, vistos = {}, rechazos = {}, dejadas = new Set();   // { 'grupo|mesa': resultado } de cada jornada: lo escrito a mano (además se guarda en este navegador, assets/mano.js); y, solo en memoria, lo que se vio al aceptar, lo que se vio cuando el intermediario paró la aceptación y las mesas que se dejan para después
  const sinGuardar = new Set();                     // jornadas cuyo «escrito a mano» el navegador no ha dejado guardar
  const memoria = (jj) => `${ctx.t}/${jj}`;
  const mioDe = (jj) => (manuales[memoria(jj)] = manuales[memoria(jj)] || {}), vistosDe = (jj) => (vistos[jj] = vistos[jj] || {}), rechazosDe = (jj) => (rechazos[jj] = rechazos[jj] || {});
  const guardarMano = (jj) => { if (raiz.Mano.guardar(ctx.t, jj, mioDe(jj))) sinGuardar.delete(memoria(jj)); else sinGuardar.add(memoria(jj)); };
  // Lo guardado vuelve a memoria, y de ahí sale cada mesa que la web ya publica igual. Si publica otra cosa, se queda.
  function recuperarMano(jj, pub) {
    const guardado = raiz.Mano.leer(ctx.t, jj), m = manuales[memoria(jj)] = sinGuardar.has(memoria(jj)) ? { ...guardado, ...mioDe(jj) } : guardado;
    const iguales = Object.keys(m).filter((k) => pub[k] && pub[k].estado !== 'pendiente' && raiz.Envios.leerResultado(m[k], tipoP()) && !raiz.Revision.difiere(m[k], pub[k], tipoP()));
    for (const k of iguales) delete m[k];
    if (iguales.length) guardarMano(jj);
  }
  const publicadosDe = (doc) => {
    const pub = {};
    for (const e of doc.emparejamientos) { const n = e && raiz.Jornada.mesaDe(e, tipoP()), k = Number.isInteger(n) ? `${e.grupo}|${n}` : null; if (k && !pub[k]) pub[k] = e; }
    return pub;
  };
  const mio = () => mioDe(j);
  const anterior = (jj) => jj !== ctx.actual.jornada.numero;       // las jornadas anteriores son solo de lectura
  const CONTROLES = '#jornada-num, #jornada-abrir, #jornada-cerrar, #jornada-cerrar-campeonato, #jornada-leer, #aceptar-coinciden, #cierre-abrir, #cierre-reabrir, #mesas-lista button';
  const grises = new Set();                         // botones apagados por el estado del campeonato en el intermediario (no por estar ocupado)
  const aplicarOcupado = () => { for (const x of raiz.document.querySelectorAll(CONTROLES)) x.disabled = ocupado || grises.has(x.id); };
  let estadoW = null;                               // GET /estado del intermediario, o null si no se sabe
  function pintarCierre() {
    const e = estadoW; grises.clear(); let txt;
    if (!e) txt = 'No he podido saber si el campeonato está abierto o cerrado en el intermediario. Los botones siguen disponibles: repetir un cierre no estropea nada.';
    else if (!e.creado) { grises.add('cierre-abrir'); grises.add('cierre-reabrir'); txt = 'Este campeonato todavía no existe en el intermediario (no hay licencias registradas ni jornadas abiertas): no hay nada que cerrar ni que reabrir.'; }
    else if (e.cerrado) { grises.add('cierre-abrir'); txt = 'El campeonato ya está cerrado en el intermediario, por eso «Cerrar» está en gris. Para que los jugadores puedan enviar otra vez, usa «Reabrir el campeonato».'; }
    else { grises.add('cierre-reabrir'); txt = 'El campeonato está abierto en el intermediario: no hay nada que reabrir.'; }
    $('#cierre-situacion').textContent = u(txt); aplicarOcupado();
    raiz.Plegables.apartado('plegar-cierre', !e ? 'no se sabe' : !e.creado ? 'aún no existe' : e.cerrado ? 'cerrado' : 'abierto', !e);
  }
  // Lo que ha pasado al cerrar o reabrir el campeonato: su apartado se abre para que se lea.
  function decirCierre(txt) { $('#cierre-estado').textContent = txt; raiz.Plegables.apartado('plegar-cierre', null, true); }
  async function leerEstado() { try { estadoW = await ctx.cliente.estadoCampeonato(); } catch (e) { estadoW = null; } pintarCierre(); }
  async function trabajar(fn) {                     // una sola cosa a la vez: si ya se está trabajando, no hace nada
    if (ocupado) return;
    const mio = ++turno;
    ocupado = true; aplicarOcupado();
    try { return await fn(); } finally { if (turno === mio) { ocupado = false; aplicarOcupado(); } }
  }
  // Parejas: cada encuentro es una partida, y se dice «partida» (nunca «jornada» ni «ronda»). El SP sigue con «jornada».
  const u = (t) => (tipoP() === 'parejas' ? String(t).replace(/\bjornada(s?)\b/g, 'partida$1').replace(/\bJornada(s?)\b/g, 'Partida$1') : t);
  const confirmar = (txt, ...resto) => ctx.confirmar(u(txt), ...resto);
  const mensaje = (txt, malo) => { const e = $('#jornada-mensaje'); e.textContent = u(txt || ''); e.classList.toggle('malo', !!malo); };

  const jugadorDe = (sello) => (ctx.modelo().jugadores || []).find((x) => x.sello === sello);
  // La pareja en pantalla: «Gil-Ruiz (5)»; sin nombre corto, «Pareja 5» (sin repetir el número).
  const nombrePareja = (id) => { const c = (((ctx.modelo().parejas || []).find((p) => p.id === id) || {}).corto) || 'Pareja ' + id; return /^Pareja \d+$/.test(c) ? c : `${c} (${id})`; };
  const nombreLado = (ids) => ids.map(nombrePareja).join(' / ');
  const quienEs = (sello) => { const jg = jugadorDe(sello); return jg ? `${jg.nombre || 'Jugador ' + jg.puesto} (${nombrePareja(jg.pareja)})` : 'Un jugador'; };   // lo mismo que se enseña de cada envío
  const horaDe = (ms) => (Number.isFinite(ms) ? 'el ' + new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'sin hora');
  // 'parejas' si el campeonato es de parejas (cada encuentro es una sola partida, resultado «P|izq-dcha»); undefined en el SP.
  const tipoP = () => (ctx && ctx.actual && ctx.actual.torneo && ctx.actual.torneo.tipo === 'parejas' ? 'parejas' : undefined);
  function leible(res, mesa) {                     // SP: «Ríos-Lara gana 2-1 en partidas (640-590 en tantos)». Parejas: «Pareja 12 gana 300-287» o «… gana 278-260 · por tiempo». Y «No se ha jugado»
    const lec = res ? raiz.Envios.leerResultado(res, tipoP()) : null;
    if (!lec) return 'ilegible';
    if (lec.noJugada) return 'No se ha jugado';
    if (lec.tantos && lec.gana !== undefined) return `${nombreLado(lec.gana === 0 ? mesa.izq : mesa.dcha)} gana ${Math.max(...lec.tantos)}-${Math.min(...lec.tantos)}${lec.porTiempo ? ' · por tiempo' : ''}`;
    const g = lec.partidas[0] === 2 ? 0 : 1;   // quien gana va primero, con sus partidas y sus tantos (aunque sean menos)
    return `${nombreLado(g ? mesa.dcha : mesa.izq)} gana ${lec.partidas[g]}-${lec.partidas[1 - g]} en partidas (${lec.tantos[g]}-${lec.tantos[1 - g]} en tantos)`;
  }

  /* ---------- cargar: la lista de mesas de la web y lo que hay en el intermediario ---------- */
  async function cargar(limpiar = true, jornada) {
    const mia = ++ronda;
    if (limpiar) { mensaje(''); guardarVistas(); $('#mesas-cab').hidden = true; poner($('#mesas-lista')); mesas = []; filas = []; $('#aceptar-coinciden').hidden = true; }   // lo que hay en pantalla es de otra jornada: fuera
    j = jornada || +$('#jornada-num').value; soloLectura = anterior(j);
    let doc;
    try { doc = await ctx.det.leer(`${ctx.det.base}/${ctx.t}/jornada_${pad(j)}.json`, true); } catch (e) { if (mia === ronda) { mesas = []; filas = []; sinLeer = true; pintar(); mensaje(`No encuentro la jornada ${j} publicada en la web.`, true); } return; }
    try {
      const r = await ctx.cliente.envios(j), mm = raiz.Jornada.mesasDeJornada(doc.emparejamientos, tipoP());
      const { filas: f } = await raiz.Revision.leer({ k: await raiz.Envios.claves(ctx.kEnv), t: ctx.t, j, mesas: mm, sellosDe: ctx.modelo().alcances.parejas, envios: r.envios, reclamaciones: r.reclamaciones, tipo: tipoP() });
      if (mia !== ronda) return;
      publicados = publicadosDe(doc); recuperarMano(j, publicados);
      mesas = mm; filas = f; envioW = r.jornada; sinLeer = false;
    } catch (e) { if (mia === ronda) { mesas = []; filas = []; sinLeer = true; pintar(); mensaje(e && e.message ? e.message : 'No he podido leer los envíos.', true); } return; }
    pintar();
  }

  /* ---------- pintar ---------- */
  function pintar() {
    const hay = !sinLeer, parejas = tipoP() === 'parejas', previa = soloLectura ? `Jornada ${j}, anterior (solo lectura). ` : '';
    $('#jornada-estado').textContent = u(!hay ? previa : envioW === 'sin_abrir' ? previa + (soloLectura ? `Los envíos de esta jornada no se abrieron: no hay envíos que ver.` : `Los envíos de la jornada ${j} todavía no están abiertos.`)
      : envioW === 'cerrada' ? previa + (parejas ? `Los envíos de la jornada ${j} están cerrados: los jugadores ya no pueden enviar.` : `La jornada ${j} está cerrada: los jugadores ya no pueden enviar.`) : previa + `Los envíos de la jornada ${j} están abiertos.`);
    const abrir = $('#jornada-abrir'), cerrar = $('#jornada-cerrar');
    abrir.hidden = soloLectura || !hay || envioW === 'cerrada'; abrir.textContent = u(envioW === 'abierta' ? 'Actualizar la lista de mesas' : `Abrir los envíos de la jornada ${j}`);
    cerrar.hidden = soloLectura || !hay || envioW === 'sin_abrir'; cerrar.textContent = parejas ? (envioW === 'cerrada' ? `Reabrir los envíos de la partida ${j}` : `Cerrar los envíos de la partida ${j}`) : envioW === 'cerrada' ? 'Reabrir los envíos' : 'Cerrar la jornada';
    $('#jornada-cerrar-campeonato').hidden = soloLectura || !hay || envioW !== 'cerrada' || !cierrePendiente || cierrePendiente.t !== ctx.t || cierrePendiente.j !== j;
    $('#jornada-leer').hidden = !hay || (soloLectura && envioW === 'sin_abrir');
    const coinciden = filas.filter((f) => f.estado === 'coinciden' && !delegada(f) && !dejadas.has(clave(f)));
    const todas = $('#aceptar-coinciden'); todas.hidden = soloLectura || !coinciden.length; todas.textContent = `Aceptar todas las que coinciden (${coinciden.length})`;
    // Parejas: «solo las que acabaron por tiempo» (la ganadora por debajo de 300) para comprobarlas con las actas.
    const tiempo = parejas ? filas.filter(porTiempo) : [], soloT = parejas && $('#solo-tiempo').checked;
    if (parejas) $('label[for=solo-tiempo]').textContent = `Ver solo las que han acabado por tiempo (${tiempo.length})`;
    const ver = hay && !(soloLectura && envioW === 'sin_abrir') ? (soloT ? tiempo : filas) : [];
    // Lo publicado que no coincide con lo que hay aquí también abre su mesa.
    const distintas = new Set(ver.length ? raiz.Revision.bloque(filas, mio(), vistosDe(j), tipoP(), publicados).distintas.map((d) => `${d.mesa.grupo}|${d.mesa.mesa}`) : []);
    const sitioAntes = dondeEstoy(), formulario = guardarFormulario();
    guardarVistas();
    poner($('#mesas-lista'), ver.map((f) => tarjeta(f, distintas.has(clave(f)))));
    pintarResumen(ver.length, soloT ? tiempo.length : null);
    pintarExcel();
    reponerFormulario(formulario);
    volver(sitioAntes);
    aplicarOcupado();
  }

  /* ---------- las mesas plegadas: cada una en su sitio; repintar respeta lo abierto, lo escrito y la pantalla ---------- */
  const vistas = new Map();   // 'campeonato/jornada|grupo|mesa' → { abierta, firma }
  function guardarVistas() {
    for (const a of raiz.document.querySelectorAll('#mesas-lista .mesa-card')) a.vista.abierta = a.querySelector('details').open;
  }
  const resuelta = (f) => !!mio()[clave(f)] || (!dejadas.has(clave(f)) && (f.estado === 'aceptada' || (f.estado === 'sin_envios' && !f.mesa.pendiente)));
  function pintarResumen(n, soloTiempo) {
    $('#mesas-cab').hidden = !n && soloTiempo === null;
    const falta = filas.filter((f) => !resuelta(f)).length;
    $('#mesas-resumen').textContent = `Mesas · ${filas.length}, ${!falta ? 'ninguna pendiente' : falta === 1 ? 'falta 1' : `faltan ${falta}`}`
      + (soloTiempo === null ? '' : ` (se ven ${soloTiempo}: solo las acabadas por tiempo)`);
  }
  // El resultado en corto, para la línea de la mesa plegada: «2-0, 640-590».
  const breve = (res) => {
    const l = res && raiz.Envios.leerResultado(res, tipoP());
    if (!l) return null;
    if (l.noJugada) return 'no se ha jugado';
    return l.partidas ? `${l.partidas.join('-')}, ${l.tantos.join('-')}` : l.tantos.join('-') + (l.porTiempo ? ' por tiempo' : '');
  };
  const brevePublicado = (p) => (p.estado !== 'jugada' ? ESTADO_PUBLICADO[p.estado] : tipoP() === 'parejas' ? `${p.t_izq}-${p.t_dcha}` : `${p.p_izq}-${p.p_dcha}, ${p.t_izq}-${p.t_dcha}`);
  function lineaDe(f, pub) {
    const manual = mio()[clave(f)];
    if (manual) return ['escrita a mano', breve(manual)];
    if (dejadas.has(clave(f))) return ['pendiente, para más tarde'];
    if (pub && (f.estado === 'sin_envios' || f.estado === 'aceptada')) return ['publicada', brevePublicado(pub)];
    if (f.estado === 'sin_jugadores') return ['faltan jugadores por identificar'];
    if (f.estado === 'sin_envios') return [f.mesa.pendiente ? 'sin envíos' : 'publicada'];
    if (f.estado === 'coinciden') return ['coinciden, falta aceptar', breve(f.resultado)];
    if (f.estado === 'aceptada') return ['aceptada', breve(f.resultado)];
    if (f.estado === 'a_medias') return ['a medias', breve(f.resultado)];
    return ['por revisar'];
  }
  // Lo que se está viendo se queda donde está aunque cambie el alto de lo de arriba.
  function dondeEstoy() {
    const e = [...raiz.document.querySelectorAll('#mesas-lista .mesa-card, #paso-excel, #paso-cierre')].find((x) => { const r = x.getBoundingClientRect(); return r.height && r.bottom > 0 && r.top < raiz.innerHeight; });
    const foco = raiz.document.activeElement;
    return { mesa: e && e.dataset.mesa, id: e && e.id, top: e && e.getBoundingClientRect().top, foco: foco && foco.tagName === 'SUMMARY' && foco.closest('#mesas-lista') ? foco.closest('.mesa-card').dataset.mesa : null };
  }
  function volver(antes) {
    if (antes.foco) { const s = $(`.mesa-card[data-mesa="${antes.foco}"] summary`); if (s) s.focus({ preventScroll: true }); }
    const e = antes.mesa ? $(`.mesa-card[data-mesa="${antes.mesa}"]`) : antes.id ? $(`#${antes.id}`) : null;
    if (e) raiz.scrollBy(0, e.getBoundingClientRect().top - antes.top);
  }
  // «Escribir el mío» a medias: se vuelve a montar en su mesa con lo que había escrito.
  const CAMPOS = '#mio-partidas, #mio-izq, #mio-dcha';
  let enEspera = null;   // si su mesa no está a la vista (fallo de red, filtro), se guarda hasta que vuelva
  function guardarFormulario() {
    const form = $('#mesas-lista .mio-form');
    if (!form) return enEspera;
    return { k: form.closest('.mesa-card').k, valores: [...form.querySelectorAll(CAMPOS)].map((x) => x.value), foco: form.contains(raiz.document.activeElement) ? raiz.document.activeElement.id : '' };
  }
  function reponerFormulario(antes) {
    enEspera = antes;
    if (!antes || soloLectura) return;
    const card = [...raiz.document.querySelectorAll('#mesas-lista .mesa-card')].find((a) => a.k === antes.k);
    if (!card) return;
    enEspera = null;
    card.querySelector('details').open = true;
    formularioMio(filas.find((f) => clave(f) === card.dataset.mesa));
    [...card.querySelectorAll(CAMPOS)].forEach((x, i) => { x.value = antes.valores[i]; });
    card.querySelector('#mio-partidas').dispatchEvent(new raiz.Event('change'));
    if (antes.foco) { const x = card.querySelector(`#${antes.foco}`); if (x) x.focus({ preventScroll: true }); }
  }
  const clave = (f) => `${f.mesa.grupo}|${f.mesa.mesa}`;
  // ¿acabó por tiempo? Lo escrito a mano, o el resultado de la mesa, o cualquiera de los envíos que se leen (la ganadora no llegó a 300).
  const porTiempo = (f) => {
    const r = mio()[clave(f)] || f.resultado, l = r && raiz.Envios.leerResultado(r, 'parejas');
    return !!(l && l.porTiempo) || !!(f.juicio && f.juicio.envios.some((e) => e.lectura && e.lectura.porTiempo));
  };
  // Aviso suave (nunca bloquea): acabó por tiempo y la ganadora no llega a Envios.AVISO_TIEMPO_BAJO. Mira lo mismo que porTiempo: lo escrito a mano, el resultado de la mesa y cada envío.
  const tiempoBajo = (f) => {
    const bajo = (r) => { const l = r && raiz.Envios.leerResultado(r, 'parejas'); return !!(l && l.porTiempo && Math.max(...l.tantos) < raiz.Envios.AVISO_TIEMPO_BAJO); };
    return bajo(mio()[clave(f)] || f.resultado) || !!(f.juicio && f.juicio.envios.some((e) => bajo(e.resultado)));
  };
  function tarjeta(f, distinta) {
    const manual = mio()[clave(f)];
    const acciones = [], cambio = !manual && raiz.Revision.cambiada(f, vistosDe(j));
    const boton = (txt, fn, clase) => el('button', { type: 'button', class: 'boton ' + (clase || 'sec') + ' chico', onclick: fn }, txt);
    let estado;
    if (manual) estado = `Escrito a mano: ${leible(manual, f.mesa)}.`;
    else if (dejadas.has(clave(f))) estado = 'Pendiente: la mesa de control la mira más tarde.';
    else if (f.estado === 'sin_jugadores') estado = 'Falta identificar a los jugadores de una pareja (paso 6 de la mesa de control): no pueden enviar.';
    else if (f.estado === 'sin_envios') estado = f.mesa.pendiente ? VEREDICTOS.sin_envios : 'Ya está publicada en la web.';
    else if (f.estado === 'coinciden') estado = `Coinciden: ${leible(f.resultado, f.mesa)}.`;
    else if (f.estado === 'aceptada') estado = `Aceptada: ${leible(f.resultado, f.mesa)}.`;
    else if (f.estado === 'a_medias') estado = `A medias: se aceptó ${leible(f.resultado, f.mesa)} y quedan envíos sin resolver.`;
    else estado = VEREDICTOS[f.juicio.veredicto] || 'Hay algo que mirar en esta mesa.';
    const lineas = (f.juicio ? f.juicio.envios.filter((e) => !e.anterior && e.lado) : []).map((e) => {
      const quien = quienEs(e.sello);
      const que = e.resultado ? leible(e.resultado, f.mesa) : e.problema ? (VEREDICTOS[e.problema] || 'No se puede leer.') : 'No se puede leer.';
      const hecho = e.servidor.estado === 'aceptado' ? ' · aceptado' : '';
      const botones = [];
      if (!soloLectura && !manual && !dejadas.has(clave(f))) {
        if (f.estado === 'incoherente' && e.resultado) botones.push(boton('Aceptar este envío', () => hacer(() => raiz.Revision.planAceptarUno(f, e.sello)), 'principal'));
        if ((f.estado === 'incoherente' || f.estado === 'a_medias') && e.servidor.estado !== 'aceptado') botones.push(boton('Descartar este envío', () => hacer(() => raiz.Revision.planDescartar(f, e.sello))));
        // «Suplantado»: este envío no lo hizo esa persona. Se descarta y ella puede enviar el suyo (con otro motivo no podría).
        if (['coinciden', 'incoherente', 'a_medias'].includes(f.estado) && e.servidor.estado !== 'aceptado') botones.push(boton('Descartar: lo envió otra persona', () => hacer(() => raiz.Revision.planDescartar(f, e.sello, true))));
      }
      return el('div', { class: 'envio-linea' }, el('span', { class: 'envio-quien' }, quien), el('span', { class: 'envio-que' }, que + hecho), botones.length ? el('div', { class: 'acciones' }, botones) : null);
    });
    if (!soloLectura && !manual && !dejadas.has(clave(f))) {
      if (f.estado === 'coinciden') acciones.push(boton('Aceptar', () => hacer(() => raiz.Revision.planAceptarTodos(f)), 'principal'));
      if (f.estado === 'a_medias') acciones.push(boton('Terminar', () => hacer(() => raiz.Revision.planTerminar(f)), 'principal'));
      if (f.estado !== 'sin_jugadores' && !(f.estado === 'sin_envios' && !f.mesa.pendiente) && (f.estado !== 'aceptada' || cambio || (f.reclamaciones || []).length)) acciones.push(boton('Escribir el mío', () => formularioMio(f)));
      if (f.estado === 'coinciden' || f.estado === 'incoherente' || f.estado === 'a_medias') acciones.push(boton('Dejar pendiente', () => { dejadas.add(clave(f)); pintar(); }));
    }
    if (dejadas.has(clave(f)) && !soloLectura) acciones.push(boton('Volver a mirarla', () => { dejadas.delete(clave(f)); pintar(); }));
    const avisos = f.juicio ? f.juicio.avisos.map((a) => el('p', { class: a === 'misma_pareja_delegada' ? 'nota malo aviso-delegado' : 'nota' }, AVISOS[a])) : [];
    const reclamadas = reclamacionesDe(f), pub = !f.mesa.pendiente && publicados[clave(f)];
    if (manual && pub && raiz.Revision.difiere(manual, pub, tipoP())) avisos.push(el('p', { class: 'nota malo' }, `Publicado en la web: «${leiblePublicado(pub, f.mesa)}». No coincide con lo escrito a mano: en las líneas para copiar va lo publicado.`));
    if (manual && sinGuardar.has(memoria(j))) avisos.push(el('p', { class: 'nota malo' }, 'Este navegador no lo guarda: cópialo al Excel antes de recargar.'));
    if (manual) acciones.push(boton('Quitar lo escrito a mano', () => trabajar(() => quitarMano(f))));
    if (tipoP() === 'parejas' && tiempoBajo(f)) avisos.push(el('p', { class: 'nota aviso-tiempo-bajo' }, `Acabó por tiempo y la pareja ganadora está por debajo de ${raiz.Envios.AVISO_TIEMPO_BAJO} tantos. Comprueba el acta. Es solo un aviso: puedes aceptarla igualmente.`));
    if (cambio) avisos.push(el('p', { class: 'nota malo aviso-cambio' }, avisoCambio(f)));
    else if (!manual && f.estado !== 'aceptada' && rechazosDe(j)[clave(f)] !== undefined) avisos.push(el('p', { class: 'nota malo aviso-cambio' }, avisoRechazo(f)));
    const marcas = [reclamadas ? 'con reclamación' : null, avisos.length ? 'con aviso' : null, distinta ? 'no coincide con la web' : null];
    const det = el('details', null,
      el('summary', null, el('h3', null, `Grupo ${f.mesa.grupo} · mesa ${f.mesa.numero}`), ' · ', el('span', { class: 'mesa-parejas' }, `${nombreLado(f.mesa.izq)} contra ${nombreLado(f.mesa.dcha)}`), ' · ',
        el('span', { class: 'mesa-corto' }, [...lineaDe(f, pub), ...marcas].filter(Boolean).join(' · '))),
      el('p', { class: 'mesa-estado' }, estado), avisos, reclamadas, lineas, acciones.length ? el('div', { class: 'acciones' }, acciones) : null, el('div', { class: 'mio-hueco' }));
    const card = el('article', { class: 'mesa-card estado-' + f.estado, 'data-mesa': clave(f) }, det);
    card.k = `${ctx.t}/${j}|${clave(f)}`;
    // Se abre sola la que pide algo (sin resolver, con reclamación, aviso o sin cuadrar con la web). La que ya se ha visto se queda como estaba, salvo que cambie y pida algo.
    const previa = vistas.get(card.k), firma = det.textContent, pide = !resuelta(f) || !!(avisos.length || reclamadas || distinta);
    det.open = previa && previa.firma === firma ? previa.abierta : pide || !!(previa && previa.abierta);
    card.vista = { firma, abierta: det.open };
    vistas.set(card.k, card.vista);
    return card;
  }

  // La mesa con reclamación: un aviso que se ve siempre y, al abrirlo, quién (como en los demás envíos), el resultado reclamado y la hora. Solo para mirar: sin botones, y lo aceptado no cambia.
  function reclamacionesDe(f) {
    const rs = f.reclamaciones || [];
    if (!rs.length) return null;
    return el('details', { class: 'reclamacion' },
      el('summary', null, rs.length === 1 ? 'Reclamación: un jugador ha cambiado su envío' : `Reclamaciones: ${rs.length} jugadores han cambiado su envío`),
      el('p', { class: 'nota' }, 'El envío se cambió después de que la mesa de control resolviera esta mesa. El resultado de la mesa no cambia: esta pantalla solo la muestra, no la acepta ni la descarta. Si quieres cambiar el resultado, usa «Escribir el mío».'),
      rs.map((x) => el('div', { class: 'envio-linea' }, el('span', { class: 'envio-quien' }, quienEs(x.sello)), el('span', { class: 'envio-que' }, `Reclama: ${x.resultado ? leible(x.resultado, f.mesa) : 'no se puede leer'} · ${horaDe(x.hora)}`))));
  }

  async function quitarMano(f) {
    const c = ctx, jj = f.j, k = clave(f);
    if (!(await confirmar(`Vas a quitar «${leible(mioDe(jj)[k], f.mesa)}» de esta mesa: sale de este navegador y de las líneas para copiar. En el intermediario no cambia nada: los envíos descartados siguen descartados.`, '', 'Sí, quitarlo')) || ctx !== c) return;
    delete mioDe(jj)[k]; guardarMano(jj); pintar();
  }

  /* ---------- hacer: un plan de revision.js, paso a paso, y volver a leer ---------- */
  const sitio = (f) => `grupo ${f.mesa.grupo}, mesa ${f.mesa.numero != null ? f.mesa.numero : f.mesa.mesa}`;
  const avisoCambio = (f) => {
    const antes = leible(vistosDe(f.j)[clave(f)], f.mesa);
    return `Viste «${antes}». ${f.resultado ? `Ahora la mesa tiene «${leible(f.resultado, f.mesa)}».` : 'Ahora los envíos aceptados de la mesa no coinciden.'} Esta mesa no entra en el bloque del Excel. Mira qué envió cada jugador y, si hace falta, usa «Escribir el mío». Si recargas la página, este aviso desaparece.`;
  };
  const textoCambio = (fs) => `En ${fs.length === 1 ? 'el ' : 'estas mesas: '}${fs.map(sitio).join('; ')}: lo que has aceptado no es lo que viste. Un jugador cambió su envío antes de que lo aceptaras. ${fs.length === 1 ? 'Esa mesa no entra' : 'Esas mesas no entran'} en el bloque del Excel.`;
  // El intermediario paró la aceptación porque el envío ya no era el que se leyó: no se aceptó lo nuevo.
  const avisoRechazo = (f) => `Viste «${leible(rechazosDe(f.j)[clave(f)], f.mesa)}». Un jugador cambió su envío antes de que lo aceptaras, así que no se ha aceptado lo nuevo. Esta mesa no entra en el bloque del Excel hasta que se acepte. Mira qué envió cada jugador y acepta otra vez o usa «Escribir el mío». Si recargas la página, este aviso desaparece, pero la mesa sigue sin aceptar.`;
  const textoRechazo = (fs) => `En ${fs.length === 1 ? 'el ' : 'estas mesas: '}${fs.map(sitio).join('; ')}: lo que hay ahora no es lo que viste. Un jugador cambió su envío antes de que lo aceptaras, así que no se ha aceptado lo nuevo. ${fs.length === 1 ? 'Esa mesa no entra' : 'Esas mesas no entran'} en el bloque del Excel mientras no se acepte.`;
  const textoCortadoPorCambio = (plan, r, f) => `En el ${sitio(f)}: un jugador cambió su envío mientras tanto y el intermediario no ha dejado tocarlo sin que lo veas${r.hechos ? ` (se hicieron ${r.hechos} de ${plan.pasos.length} pasos)` : ' (no se ha cambiado nada)'}. Mira la mesa otra vez: el envío nuevo está a la vista y lo que quedaba por hacer no se ha hecho.`;
  const hacer = (crearPlan, despues) => trabajar(() => hacerPlan(crearPlan, despues));
  // → { cambiada, rechazada }: la mesa que se ha tocado, si lo aceptado ya no es lo que vio la mesa de control (`cambiada`, segunda capa) o si el intermediario paró la aceptación porque el envío cambió
  // (`rechazada`); si no, null. Solo se llama dentro de `trabajar`.
  async function hacerPlan(crearPlan, despues) {
    const c = ctx;
    let plan;
    try { plan = crearPlan(); } catch (e) { mensaje(e.message, true); return { cambiada: null, rechazada: null }; }
    if (anterior(plan.j)) { mensaje('Esa jornada es anterior: solo se puede mirar. No se ha cambiado nada.', true); return { cambiada: null, rechazada: null }; }
    mensaje('Haciéndolo…');
    const r = await raiz.Revision.ejecutar(c.cliente, plan);
    if (ctx !== c) return { cambiada: null, rechazada: null };           // mientras tanto se ha cambiado de campeonato
    if (!r.error && despues) despues(plan);
    const visto = plan.visto && plan.visto.resultado ? plan.visto : null, k = visto && `${visto.grupo}|${visto.mesa}`, p0 = plan.pasos[0] || null;
    const alAceptar = r.cambiado && !!r.paso && r.paso.estado === 'aceptado';        // el intermediario paró una ACEPTACIÓN porque el envío ya no era el visto
    if (visto && r.hechos > 0) vistosDe(plan.j)[k] = visto.resultado;
    if (visto && alAceptar) rechazosDe(plan.j)[k] = visto.resultado;
    else if (!r.error && p0) delete rechazosDe(plan.j)[`${p0.grupo}|${p0.mesa}`];     // se pudo hacer: el aviso de antes ya no hace falta
    await cargar(false, plan.j);
    const delPlan = p0 ? filas.find((f) => f.j === plan.j && f.mesa.grupo === p0.grupo && f.mesa.mesa === p0.mesa) || null : null;
    const cambiada = visto ? filas.find((f) => f.j === plan.j && f.mesa.grupo === visto.grupo && f.mesa.mesa === visto.mesa && raiz.Revision.cambiada(f, vistosDe(plan.j))) || null : null;
    // Si la mesa ha acabado aceptada con lo que se vio (otra pestaña la aceptó antes), no hay nada que avisar.
    const yaEsLoVisto = !!visto && !!delPlan && delPlan.estado === 'aceptada' && delPlan.resultado === visto.resultado;
    const rechazada = r.cambiado && !cambiada && !yaEsLoVisto ? delPlan : null;
    if (r.cambiado && !rechazada && k) delete rechazosDe(plan.j)[k];
    if (rechazada) mensaje(alAceptar ? textoRechazo([rechazada]) : textoCortadoPorCambio(plan, r, rechazada), true);
    else if (r.error && !r.cambiado && r.hechos > 0) mensaje(`Se ha cortado a medias (${r.hechos} de ${plan.pasos.length}): ${r.error.message} La mesa queda «a medias»: pulsa «Terminar» para acabar.`, true);
    else if (r.error && !r.cambiado) mensaje(`No se ha hecho nada: ${r.error.message}`, true);
    else if (cambiada) mensaje(textoCambio([cambiada]), true);
    else mensaje(`Hecho: ${plan.titulo.charAt(0).toLowerCase() + plan.titulo.slice(1)}.`);
    return { cambiada, rechazada };
  }

  function formularioMio(f) {
    const hueco = $(`.mesa-card[data-mesa="${clave(f)}"] .mio-hueco`);
    for (const x of raiz.document.querySelectorAll('.mio-form')) x.remove();
    const parejas = tipoP() === 'parejas', tope = parejas ? 300 : 899;
    const sel = el('select', { id: 'mio-partidas', class: 'campo-panel', 'aria-label': parejas ? 'Resultado de la partida' : 'Partidas' },
      parejas ? [el('option', { value: 'P' }, 'Se ha jugado (tantos de la pareja de la izquierda primero)')] : PARTIDAS.map((p) => el('option', { value: p }, `${p} en partidas (pareja de la izquierda primero)`)), el('option', { value: 'NO-JUGADA' }, 'No se ha jugado'));
    const izq = el('input', { type: 'number', id: 'mio-izq', class: 'campo-panel', min: 0, max: tope, inputmode: 'numeric', 'aria-label': 'Tantos de la pareja de la izquierda' });
    const dcha = el('input', { type: 'number', id: 'mio-dcha', class: 'campo-panel', min: 0, max: tope, inputmode: 'numeric', 'aria-label': 'Tantos de la pareja de la derecha' });
    const tantos = el('div', { class: 'mio-tantos' }, el('label', { for: 'mio-izq' }, 'Tantos de la izquierda'), izq, el('label', { for: 'mio-dcha' }, 'Tantos de la derecha'), dcha);
    sel.addEventListener('change', () => { tantos.hidden = sel.value === 'NO-JUGADA'; });
    const guardar = el('button', { type: 'button', id: 'mio-guardar', class: 'boton principal chico' }, 'Guardar mi resultado');
    guardar.addEventListener('click', () => trabajar(async () => {
      const a = izq.value === '' ? NaN : +izq.value, b = dcha.value === '' ? NaN : +dcha.value;
      const res = sel.value === 'NO-JUGADA' ? 'NO-JUGADA' : parejas ? raiz.Envios.resultadoPartida(a, b) : raiz.Envios.resultado(sel.value, a, b);
      if (!res) return mensaje(parejas ? raiz.Envios.TEXTO_TANTOS_PARTIDA : raiz.Envios.TEXTO_TANTOS, true);
      const hay = f.juicio ? f.juicio.envios.filter((e) => !e.anterior && e.lado).length : 0;
      const si = await confirmar(`Vas a escribir tú el resultado de esta mesa: ${leible(res, f.mesa)}.${hay ? ` Los ${hay} envíos de los jugadores se descartan (verán «Lo ha corregido la mesa de control»).` : ''} El resultado va al bloque para pegar en el Excel.`, '', 'Sí, escribirlo');
      if (si) await hacerPlan(() => raiz.Revision.planEscribirMio(f, res, tipoP()), (plan) => { mioDe(plan.j)[clave(f)] = res; guardarMano(plan.j); for (const x of raiz.document.querySelectorAll('.mio-form')) x.remove(); });
    }).catch(() => mensaje('No se ha podido hacer. Prueba otra vez.', true)));
    hueco.append(el('div', { class: 'mio-form' }, el('label', { for: 'mio-partidas' }, 'Resultado de la mesa'), sel, tantos, el('div', { class: 'acciones' }, guardar, el('button', { type: 'button', class: 'boton sec chico', onclick: () => hueco.replaceChildren() }, 'Cancelar'))));
  }

  /* ---------- el bloque para la hoja P.k ---------- */
  let publicados = {};
  const ESTADO_PUBLICADO = { nd: 'no disputada', incomparecencia: 'incomparecencia', retirada: 'retirada' };
  const leiblePublicado = (p, m) => (p.estado !== 'jugada' ? ESTADO_PUBLICADO[p.estado] : leible(tipoP() === 'parejas' ? `P|${p.t_izq}-${p.t_dcha}` : `J|${p.p_izq}-${p.p_dcha}|${p.t_izq}-${p.t_dcha}`, m));
  const nombreMesa = (m) => `mesa ${m.numero != null ? m.numero : m.mesa} (grupo ${m.grupo})`;
  const Mesa = (m) => nombreMesa(m).replace('mesa', 'Mesa');
  const listaMesas = (ms) => ms.map(nombreMesa).join(', ');
  const nota = (txt, clase) => el('p', { class: 'nota' + (clase || '') }, txt);
  const notaDistinta = (d) => nota(`${Mesa(d.mesa)}: ya publicada y NO coincide con lo guardado aquí. Publicado: «${leiblePublicado(d.publicado, d.mesa)}».`
    + (d.envios.length ? ` En los envíos: ${d.envios.map((r) => `«${leible(r, d.mesa)}»`).join(' y ')}.` : '') + (d.mano ? ` Escrito a mano en esta página: «${leible(d.mano, d.mesa)}».` : '')
    + ' En la tabla va lo publicado.', ' malo');
  function pintarExcel() {
    const parejas = tipoP() === 'parejas', b = raiz.Revision.bloque(filas, mio(), vistosDe(j), tipoP(), publicados);
    const marcar = parejas ? '' : ' Márcalo a mano en la columna H.';
    $('#paso-excel').hidden = false;
    $('#excel-intro').textContent = parejas
      ? `${raiz.Revision.instruccionPartida(j)} Pégalo encima de lo que haya: la tabla lleva todas las mesas, así que más abajo saldrían repetidas. Cada línea es un acta, ordenada por mesa (el grupo A y el B juntos): mesa, tantos de la pareja de la izquierda y tantos de la pareja de la derecha, en las columnas B, C y D bajo los títulos de la fila 6. No hace falta marcar «por tiempo»: el programa lo detecta.`
      : `Pega estas líneas en la hoja P.${j} del Excel del campeonato, desde la celda ${raiz.Revision.CELDA_PEGAR_PARTIDA}, encima de lo que haya (Pegar valores). La tabla lleva todas las mesas, así que en la primera fila libre saldrían repetidas. Cada línea es una mesa, por número: pareja de la izquierda, sus partidas, las del rival, sus tantos, los del rival y el número de mesa. La columna H no se toca: no pegues encima.`;
    const aviso = $('#excel-aviso'); aviso.hidden = !b.texto;
    aviso.textContent = `Antes de pegar: si en el Excel hay mesas tecleadas o corregidas que todavía no están en la web${parejas ? '' : ', o un NO DISPUTADO marcado en la columna H'}, revísalas después de pegar: las líneas pueden cambiar de fila, así que alguna puede quedar pisada o repetida debajo.`;
    const bloque = $('#excel-bloque'); bloque.hidden = !b.texto; $('#excel-copiar').hidden = !b.texto;
    poner(bloque, b.lineas.map((l) => [b.marcadas.publicada.has(l) ? el('span', { class: 'linea-publicada' + (b.marcadas.distinta.has(l) ? ' linea-distinta' : '') }, l.join('\t')) : l.join('\t'), '\n']));
    $('#excel-vacio').hidden = !!b.texto; $('#excel-vacio').textContent = u('Todavía no hay ninguna mesa con resultado en esta jornada.');
    poner($('#excel-notas'), b.distintas.map(notaDistinta),
      b.publicadas.length ? nota(`Ya publicadas en la web: ${listaMesas(b.publicadas)}. Sus líneas salen con fondo de color; las que no coinciden, además subrayadas.`) : null,
      b.aparte.map((a) => nota(`${Mesa(a.mesa)}: publicada como ${ESTADO_PUBLICADO[a.estado] || a.estado}; no lleva línea.${a.estado === 'nd' ? marcar : ''}`)),
      b.noDisputados.map((m) => nota(`${Mesa(m)}: no se ha jugado, no lleva línea.${marcar}`)),
      b.sinAceptar.length ? nota(`Sin resultado: ${listaMesas(b.sinAceptar)}.${parejas ? ' Complétalas desde las actas.' : ''}`) : null);
  }

  /* ---------- abrir, actualizar, cerrar, reabrir ---------- */
  async function abrirLista() {
    const jj = j;
    if (anterior(jj)) return mensaje('Esa jornada es anterior: solo se puede mirar. No se ha cambiado nada.', true);
    const l = raiz.Jornada.listaParaWorker(mesas, ctx.modelo().alcances.parejas);
    if (!l.n) return mensaje('No hay ninguna mesa pendiente con jugadores identificados en las dos parejas: no hay lista que mandar.', true);
    mensaje('Mandando la lista de mesas…');
    try { await ctx.cliente.mesas(jj, l.grupos); } catch (e) { return mensaje(e.message, true); }
    await cargar(false, jj); await leerEstado();
    const aparte = [l.sinJugadores.length ? `${l.sinJugadores.length} sin mandar porque en una pareja no hay nadie con código de persona (${l.sinJugadores.map((m) => `grupo ${m.grupo}, mesa ${m.mesa}`).join('; ')})` : '',
      l.repetidos.length ? `${l.repetidos.length} sin mandar porque repiten a un jugador de otra mesa (${l.repetidos.map((m) => `grupo ${m.grupo}, mesa ${m.mesa}`).join('; ')})` : ''].filter(Boolean);
    mensaje(`Lista mandada: ${l.n} ${l.n === 1 ? 'mesa' : 'mesas'}.${aparte.length ? ' Quedan ' + aparte.join('; ') + '.' : ''} Los envíos de las mesas que ya no están en la lista, si no están aceptados, se descartan solos.`);
  }
  // ¿Es esta la última jornada? Solo si el campeonato publicado dice cuántas tiene (un entero de 1 a 99) y la actual es esa. Sin ese dato no se ofrece nada.
  const esUltima = (jj) => { const n = ctx.actual && ctx.actual.torneo && ctx.actual.torneo.n_jornadas; return Number.isInteger(n) && n >= 1 && n <= 99 && jj === n; };
  async function cerrarOReabrir() {
    const jj = j;
    if (anterior(jj)) return mensaje('Esa jornada es anterior: solo se puede mirar. No se ha cambiado nada.', true);
    const cerrada = envioW === 'cerrada';
    if (!cerrada) {
      const reab = tipoP() === 'parejas' ? `«Reabrir los envíos de la partida ${jj}»` : '«Reabrir los envíos»';
      if (!(await confirmar(`Vas a cerrar la jornada ${jj}: los jugadores ya no podrán enviar ni cambiar su resultado. Se puede reabrir: podrás hacerlo con el botón ${reab} de este mismo apartado, cuando quieras.`, '', 'Sí, seguir'))) return;
      if (!(await confirmar(`Última comprobación: se cierra solo la jornada ${jj}, no el campeonato. Podrás reabrirla con el botón ${reab} de este apartado.`, '', 'Sí, cerrar la jornada'))) return;
    }
    let r;
    try { r = await ctx.cliente.cerrarJornada(jj, !cerrada); } catch (e) { return mensaje(e.message, true); }
    cierrePendiente = null;
    await cargar(false, jj); await leerEstado();
    if (cerrada) return mensaje(`${tipoP() === 'parejas' ? `Envíos de la partida ${jj} reabiertos.` : `Jornada ${jj} reabierta.`}${r && r.campeonato_reabierto ? ' El campeonato también se ha reabierto en el intermediario.' : ''}`);
    mensaje(tipoP() === 'parejas' ? `Envíos de la partida ${jj} cerrados.` : `Jornada ${jj} cerrada.`);
    if (esUltima(jj)) await ofrecerCierreDelCampeonato(jj);
  }
  // Cerrar el campeonato lleva SIEMPRE dos confirmaciones (la segunda, escribiendo CERRAR) y cada una dice que se puede reabrir y cómo.
  const SE_REABRE = 'Se puede reabrir: con el botón «Reabrir el campeonato» de este apartado, antes de que pasen los 60 días (al reabrirlo se cancela el borrado). Las jornadas siguen cerradas hasta que reabras cada una con su botón «Reabrir los envíos».';
  const PERDER = 'Los jugadores ya no podrán enviar nada y, pasados unos 60 días, el intermediario borra por su cuenta lo que enviaron y sus códigos. La web y el ranking no se tocan.';
  // Lo escrito a mano de este campeonato que la web todavía no publica igual (se mira jornada a jornada; si una no se puede leer, cuenta como sin publicar).
  async function sinPublicar() {
    const c = ctx, lista = [];
    for (let jj = 1; jj <= 99; jj++) {
      if (!Object.keys(raiz.Mano.leer(c.t, jj)).length && !Object.keys(mioDe(jj)).length) continue;
      let pub = {};
      try { pub = publicadosDe(await c.det.leer(`${c.det.base}/${c.t}/jornada_${pad(jj)}.json`, true)); } catch (e) { /* sin leer: no se quita nada */ }
      if (ctx !== c) return '';
      recuperarMano(jj, pub);
      for (const k of Object.keys(mioDe(jj))) { const [grupo, n] = k.split('|'); lista.push(`jornada ${jj}, mesa ${n} (grupo ${grupo})`); }
    }
    if (!lista.length) return '';
    return ` OJO: hay ${lista.length === 1 ? '1 resultado escrito' : `${lista.length} resultados escritos`} a mano en este navegador sin publicar: ${lista.join('; ')}. Al cerrar el campeonato se ${lista.length === 1 ? 'borra' : 'borran'}: cópialo${lista.length === 1 ? '' : 's'} antes al Excel.`;
  }
  // Solo después de que el cierre haya salido bien.
  function borrarMano() {
    for (let jj = 1; jj <= 99; jj++) { delete manuales[memoria(jj)]; sinGuardar.delete(memoria(jj)); raiz.Mano.guardar(ctx.t, jj, {}); }
  }
  async function confirmarCierreCampeonato(intro) {
    intro = intro || '';
    const queda = await sinPublicar();
    if (!(await confirmar(`${intro}Vas a cerrar el campeonato en el intermediario. ${PERDER} ${SE_REABRE}${queda}`, '', 'Sí, seguir'))) return false;
    return confirmar(`Última comprobación: esto es lo que se hace al final del campeonato, no al final de una jornada. ${SE_REABRE}${queda}`, 'CERRAR', 'Sí, cerrar el campeonato');
  }
  const introUltima = (jj, n) => (n ? `Era la última jornada del campeonato (la ${jj} de ${n}). ` : '');
  async function ofrecerCierreDelCampeonato(jj) {
    if (!(await confirmarCierreCampeonato(introUltima(jj, ctx.actual.torneo.n_jornadas)))) return;
    await cerrarElCampeonato(jj);
  }
  // El segundo paso: el campeonato (el intermediario cierra con él todas sus jornadas). Si se corta, la jornada ya está cerrada y se puede terminar con el botón.
  async function cerrarElCampeonato(jj) {
    try { await ctx.cliente.cerrarCampeonato(true); } catch (e) {
      cierrePendiente = { t: ctx.t, j: jj }; pintar();
      return mensaje(`La jornada ${jj} está cerrada, pero el campeonato todavía no: ${e.message} Puedes volver a intentarlo con «Cerrar también el campeonato».`, true);
    }
    cierrePendiente = null; borrarMano(); pintar(); await leerEstado();
    decirCierre('El campeonato está cerrado en el intermediario.');
    mensaje(`Jornada ${jj} cerrada. El campeonato también está cerrado en el intermediario: los jugadores ya no pueden enviar.`);
  }
  async function terminarElCierre() {
    const p = cierrePendiente;
    if (!p || p.t !== ctx.t || p.j !== j || envioW !== 'cerrada' || anterior(j)) return;
    if (!(await confirmarCierreCampeonato(introUltima(j, ctx.actual.torneo.n_jornadas)))) return;
    await cerrarElCampeonato(j);
  }

  /* ---------- cerrar el campeonato ---------- */
  async function cerrarCampeonato() {
    if (!(await confirmarCierreCampeonato(''))) return;
    try { await ctx.cliente.cerrarCampeonato(true); } catch (e) { return decirCierre(e.message); }
    cierrePendiente = null; borrarMano(); pintar(); await leerEstado();
    decirCierre('El campeonato está cerrado en el intermediario.');
  }
  // Reabrir el campeonato ({cerrado:false}): quita el cierre, así que ya no se borra a los 60 días. NO reabre las jornadas: eso lo hace cada «Reabrir los envíos». También con doble confirmación (la segunda, escribiendo REABRIR).
  async function reabrirCampeonato() {
    if (!(await confirmar('Vas a reabrir el campeonato en el intermediario: se cancela el borrado de los 60 días. Las jornadas siguen cerradas: para que los jugadores puedan enviar, reabre después la jornada con su botón «Reabrir los envíos». Lo que ya enviaron se conserva y sus sellos no cambian. Si hace falta, se puede volver a cerrar con «Cerrar el campeonato».', '', 'Sí, seguir'))) return;
    if (!(await confirmar('Última comprobación: vas a reabrir el campeonato entero. Se puede volver a cerrar con «Cerrar el campeonato» de este apartado.', 'REABRIR', 'Sí, reabrir el campeonato'))) return;
    try { await ctx.cliente.cerrarCampeonato(false); } catch (e) { return decirCierre(e.message); }
    pintar(); await leerEstado();
    decirCierre('El campeonato está reabierto en el intermediario. Las jornadas siguen como estaban: reabre la que haga falta.');
  }

  // El selector de partida o jornada, con sus palabras (parejas: «Partida»), y lo que solo existe en parejas (abrir sola, solo por tiempo).
  function pintarSelector(n) {
    const sel = $('#jornada-num'), p = tipoP() === 'parejas', U = p ? 'Partida' : 'Jornada';
    poner(sel, el('option', { value: String(n) }, `${U} ${n} (la actual)`), Array.from({ length: n - 1 }, (_, i) => n - 1 - i).map((k) => el('option', { value: String(k) }, `${U} ${k} (anterior, solo lectura)`)));
    $('#t-jornada').textContent = `4. ${U}`; $('label[for=jornada-num]').textContent = U;
    for (const id of ['#cierre-aviso', '#excel-intro']) { const e = $(id); e.dataset.orig = e.dataset.orig || e.textContent; if (id === '#cierre-aviso') e.textContent = u(e.dataset.orig); }
    for (const id of ['#abrir-sola-caja', '#solo-tiempo-caja']) $(id).hidden = !p;
  }
  function mostrar() {
    const n = ctx.actual.jornada && ctx.actual.jornada.numero;
    if (!Number.isInteger(n) || n < 1 || n > 99) { $('#paso-jornada').hidden = true; return; }
    pintarSelector(n);
    for (const id of ['#paso-jornada', '#paso-cierre']) $(id).hidden = false;
    $('#cierre-estado').textContent = '';
    trabajar(async () => { await cargar(); await leerEstado(); }).catch(() => {});
    vigilar();
  }
  /* Parejas: cada 15 s se mira lo publicado (un archivo estático: actual.json, nunca el intermediario). Si la mesa de control ha publicado una partida más alta, el panel la pone en el selector y,
     con «Abrir sola» marcada, manda su lista de mesas: no hay que esperar ni pulsar nada. Solo abre la nueva (nunca cierra ni toca la anterior) y solo si aún no estaba abierta. */
  let vigilante = null;
  function vigilar() {
    raiz.clearTimeout(vigilante);
    const c = ctx;
    if (!c || tipoP() !== 'parejas') return;
    vigilante = raiz.setTimeout(async () => {
      try {
        const n = await c.det.leer(`${c.det.base}/${c.t}/actual.json`, true), num = n && n.jornada && n.jornada.numero;
        if (c === ctx && Number.isInteger(num) && num > c.actual.jornada.numero && num <= 99 && n.torneo && n.torneo.tipo === 'parejas') await partidaNueva(c, n, num);
      } catch (e) { /* sin red: se vuelve a mirar */ }
      if (c === ctx) vigilar();
    }, 15000);
  }
  async function partidaNueva(c, n, num) {
    await trabajar(async () => {
      if (c !== ctx) return;
      c.actual = n; pintarSelector(num);
      await cargar(true, num);
      if ($('#abrir-sola').checked && !sinLeer && envioW === 'sin_abrir' && mesas.some((m) => m.pendiente)) {
        await abrirLista();
        if (envioW === 'abierta') mensaje(`Abierta sola al publicarse la partida ${num}. ${$('#jornada-mensaje').textContent}`);
      }
    });
  }
  function ocultar() { raiz.clearTimeout(vigilante); ronda++; turno++; ocupado = false; ctx = null; cierrePendiente = null; filas = []; mesas = []; for (const id of ['#paso-jornada', '#paso-excel', '#paso-cierre']) $(id).hidden = true; }

  raiz.document.addEventListener('panel-campeonato', (ev) => { ctx = ev.detail; if (!ctx) return ocultar(); mostrar(); });
  raiz.document.addEventListener('DOMContentLoaded', () => {
    $('#jornada-num').addEventListener('change', (ev) => { if (ocupado) { ev.target.value = String(j); return; } trabajar(() => cargar()).catch(() => {}); });
    for (const [id, abrir] of [['#mesas-abrir', true], ['#mesas-cerrar', false]]) $(id).addEventListener('click', () => { for (const d of raiz.document.querySelectorAll('#mesas-lista .mesa-card > details')) d.open = abrir; });
    $('#jornada-leer').addEventListener('click', () => { trabajar(() => cargar(false).then(() => mensaje(''))).catch(() => {}); });
    $('#jornada-abrir').addEventListener('click', () => { trabajar(abrirLista).catch(() => mensaje('No se ha podido mandar la lista. Prueba otra vez.', true)); });
    $('#jornada-cerrar').addEventListener('click', () => { trabajar(cerrarOReabrir).catch(() => mensaje('No se ha podido hacer. Prueba otra vez.', true)); });
    $('#aceptar-coinciden').addEventListener('click', () => trabajar(async () => {
      const cambiadas = [], rechazadas = [];
      for (const f of filas.filter((x) => x.estado === 'coinciden' && !delegada(x) && !dejadas.has(clave(x)))) { const r = await hacerPlan(() => raiz.Revision.planAceptarTodos(f)); if (r.cambiada) cambiadas.push(r.cambiada); if (r.rechazada) rechazadas.push(r.rechazada); }
      if (rechazadas.length || cambiadas.length) mensaje([rechazadas.length ? textoRechazo(rechazadas) : '', cambiadas.length ? textoCambio(cambiadas) : ''].filter(Boolean).join(' '), true);
    }).catch(() => mensaje('No se ha podido hacer. Prueba otra vez.', true)));
    $('#jornada-cerrar-campeonato').addEventListener('click', () => { trabajar(terminarElCierre).catch(() => mensaje('No se ha podido hacer. Prueba otra vez.', true)); });
    $('#cierre-abrir').addEventListener('click', () => { trabajar(cerrarCampeonato).catch(() => decirCierre('No se ha podido cerrar. Prueba otra vez.')); });
    $('#cierre-reabrir').addEventListener('click', () => { trabajar(reabrirCampeonato).catch(() => decirCierre('No se ha podido reabrir. Prueba otra vez.')); });
    $('#solo-tiempo').addEventListener('change', () => pintar());
    $('#excel-copiar').addEventListener('click', async () => {
      try { await raiz.navigator.clipboard.writeText($('#excel-bloque').textContent); mensaje('Copiado. Pégalo en la hoja del Excel.'); } catch (e) { mensaje('Este navegador no me deja copiar. Selecciona el texto y cópialo a mano.', true); }
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
