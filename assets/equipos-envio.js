/* Envío de resultados del campeonato por equipos desde el móvil (resultado.html). La abre envios.js cuando el campeonato es de tipo «equipos».
   Quien la usa es el capitán, o a quien designe: gente de papel. Por eso se toca quién gana y solo se escriben los tantos del que pierde, todo se guarda según se escribe
   (borrador.js, cifrado y 24 horas) y, si falla la conexión, el envío se queda en cola y se repite solo.
   El intermediario devuelve siempre lo que este equipo puede ver (intermediario/API.md, «Campeonato por equipos»); que una mesa no coincide lo dice él, y nunca qué puso el rival. */
(function (raiz) {
  'use strict';
  if (!raiz.document) return;
  const MESAS = [1, 2, 3, 4, 5, 6, 7], LEER_MS = 30000;
  const LA_MESA = 'la Mesa de Control Informático';
  const T = {
    sinEnvios: `${LA_MESA[0].toUpperCase() + LA_MESA.slice(1)} todavía no ha abierto los envíos de este campeonato.`,
    sinRonda: `${LA_MESA[0].toUpperCase() + LA_MESA.slice(1)} todavía no ha abierto ninguna ronda. Cuando la abra, aparecerá aquí.`,
    cuatro: 'Escribe las 4 últimas cifras de tu licencia.',
    noEsta: `No hay nadie con esas cuatro cifras en las plantillas. Revísalas. Si están bien, avisa a ${LA_MESA}.`,
    noRegistrada: `Esas cifras son de una plantilla, pero no dejan entrar todavía. Avisa a ${LA_MESA}.`,
    intentos: 'Demasiados intentos. Espera un rato y prueba otra vez.',
    pausa: `La entrada está en pausa. Avisa a ${LA_MESA}.`,
    red: 'No hay conexión. Prueba otra vez dentro de un momento.',
    limite: `Hoy ya no puedes enviar más desde aquí. Dale el resultado a ${LA_MESA}.`,
    cola: 'No hay conexión. Lo que has escrito está guardado en el móvil y se vuelve a enviar solo. No cierres esta página.',
    cambio: 'Lo que había enviado tu equipo ha cambiado desde otro móvil. Mira cómo está ahora.',
    cerrada: `La ronda está cerrada y no ha entrado. Habla con ${LA_MESA}.`,
    alineacionCerrada: `Las dos alineaciones están entregadas y ya no se pueden cambiar desde aquí. Si hay un error, díselo a ${LA_MESA}.`,
    demasiados: `Esta mesa se ha cambiado demasiadas veces. Avisa a ${LA_MESA}.`,
  };
  const errorDe = (r) => (r.json && r.json.error) || '';
  // Un fallo de los que se arreglan esperando: sin conexión, el intermediario caído o demasiadas peticiones desde la misma red.
  const seRepite = (r) => r.status === 0 || r.status >= 500 && errorDe(r) !== 'entrada_en_pausa' || (r.status === 429 && errorDe(r) !== 'limite_diario');

  async function pantalla({ det, a, t }) {
    const { el, poner } = raiz.TuMesa, E = raiz.Envios, A = raiz.Acta, $ = (s) => raiz.document.querySelector(s), app = $('#app');
    $('.cab h1').textContent = 'Enviar resultados de mi equipo';
    poner($('#cab-resultado'), el('p', { class: 'linea' }, a.torneo.nombre), el('p', { class: 'linea' }, el('a', { href: raiz.TuMesa.url('torneo.html', { t }) }, 'Ver el campeonato')));
    const aviso = (txt) => poner(app, el('p', { class: 'aviso alerta', role: 'status' }, txt));
    const kEnv = await E.claveEnvios(det.leer, `${det.base}/${t}/envios.json`);
    if (!kEnv) return aviso(T.sinEnvios);
    const K = await E.claves(kEnv), guardado = raiz.Borrador.acceso(t), caja = raiz.Borrador.borrador(K, t);
    const equipos = new Map(a.equipos.map((e) => [e.id, e])), nombreEquipo = (id) => (equipos.get(id) || {}).nombre || 'Equipo ' + id;

    let acceso = null;            // { cuatro, clave, sello }
    let R = null;                 // lo último que ha dicho el intermediario
    let D = null;                 // el borrador: { de: sello, rondas: { 3: { mesas: { 1: {…} } } }, cola: { ronda, mesas: [1] } }
    let abierta = null;           // la mesa que se está rellenando
    let vista = null;             // «por actas»: lo que se ha pedido ver; null, lo que toque
    let miMesa = null;            // cuando envían los jugadores: la mesa en la que juega este
    let nota = null;              // { txt, mal }
    let enviando = false, fallos = 0, relojLeer = null, relojCola = null, leido = 0;

    /* ---------- pedir y guardar ---------- */
    const pedir = (ruta, cuerpo) => E.pedir(t, ruta, { clave: acceso.clave, ...(acceso.sello ? { sello: acceso.sello } : {}), ...cuerpo });
    const buena = (r) => r.status === 200 && r.json && typeof r.json === 'object' && (r.json.eleccion || r.json.puede === false || (r.json.puede === true && Array.isArray(r.json.rondas)));
    const deRonda = (n) => { const x = D.rondas[n] || (D.rondas[n] = { mesas: {} }); return x; };
    const guardar = () => caja.guardar(D);
    // La ronda que se mira: si aún hay algo que hacer en la que está en pantalla, se sigue en ella aunque se abra otra; si no, la que diga el intermediario.
    const pendienteAqui = () => { const d = R && R.detalle; return !!d && d.estado === 'abierta' && d.mesas.some((m) => !m.oficial && !(m.envio && m.envio.estado === 'provisional')); };

    async function leer(ronda) {
      const r = await pedir('equipo', ronda ? { ronda } : {});
      if (buena(r) && !r.json.eleccion) { R = r.json; leido = Date.now(); if (R.puede) await abrirSobres(); }
      return r;
    }
    // Lo que ha enviado este equipo y lo que ya es oficial, abierto: m.mio y m.dado = { tantos, incidencias }
    async function abrirSobres() {
      const d = R.detalle;
      if (!d) return;
      const base = { t, ronda: d.ronda, grupo: d.grupo };
      for (const m of d.mesas) {
        m.sello = await A.selloAsiento(K, t, R.equipo, m.mesa);
        m.mio = m.envio && await A.abrirMesa(K, { ...base, mesa: m.mesa, sello: m.sello, sobre: m.envio.sobre, marca: m.envio.marca });
        m.dado = m.oficial && await A.abrirMesa(K, { ...base, mesa: m.mesa, sello: m.oficial.sello, sobre: m.oficial.sobre });
      }
      d.nuestra = d.alineacion && await A.abrirAlineacion(K, { t, ronda: d.ronda, equipo: R.equipo }, d.alineacion.sobre);
      d.suya = d.rival_alineacion && await A.abrirAlineacion(K, { t, ronda: d.ronda, equipo: d.rival }, d.rival_alineacion.sobre);
    }

    /* ---------- entrar ---------- */
    const personas = () => a.equipos.flatMap((e) => e.jugadores.filter((p) => p.lic != null).map((p) => ({ ...p, equipo: e.id })));
    async function nombreDe(sello, cuatro) {
      for (const p of personas()) if ((!cuatro || E.cuatroCifras(p.lic) === cuatro) && await A.selloPersona(K, t, p.lic) === sello) return A.largo(p);
      return null;
    }
    function pedirLicencia(mensaje) {
      raiz.clearTimeout(relojLeer); raiz.clearTimeout(relojCola);
      acceso = null; R = null; guardado.quitar();
      const campo = el('input', { id: 'licencia', type: 'text', class: 'campo-codigo', maxlength: '4', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'go', 'aria-describedby': 'ayuda-licencia' });
      const msg = el('p', { id: 'licencia-msg', class: mensaje ? 'nota caja' : 'nota', role: 'status', 'aria-live': 'polite' }, mensaje || '');
      const boton = el('button', { type: 'submit', class: 'boton' }, 'Entrar');
      const di = (txt) => { msg.className = 'nota caja'; msg.textContent = txt; boton.disabled = false; campo.select(); };
      poner(app, el('section', { class: 'envio-bloque eq-envio' }, el('h2', null, 'Entra'), el('form', { id: 'form-licencia', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        const c = E.normalizar4(campo.value);
        if (!c) return di(T.cuatro);
        if (!personas().some((p) => E.cuatroCifras(p.lic) === c)) return di(T.noEsta);   // se mira aquí: una errata no gasta los intentos de toda la sala
        boton.disabled = true; msg.className = 'nota'; msg.textContent = 'Comprobando…';
        const mal = await entrar(c, null);
        if (mal) { acceso = null; di(mal); }
      } }, el('label', { for: 'licencia' }, 'Las 4 últimas cifras de tu licencia'), el('p', { id: 'ayuda-licencia', class: 'nota' }, 'La licencia de la FVD Jaume I.'), campo, el('div', { class: 'acciones' }, boton), msg)));
      campo.focus();
    }
    // Entra y pinta. Devuelve el texto del fallo, o nada si ha ido bien.
    async function entrar(cuatro, sello) {
      acceso = { cuatro, clave: await E.clave4(K, t, cuatro), sello };
      const r = await leer();
      if (r.status === 401) return T.noRegistrada;
      if (errorDe(r) === 'entrada_en_pausa') return T.pausa;
      if (r.status === 429) return T.intentos;
      if (!buena(r)) return T.red;
      if (r.json.eleccion) { await elegirPersona(r.json.eleccion); return null; }
      guardado.guardar(cuatro, sello);
      R.nombre = await nombreDe(R.sello, cuatro);
      D = await caja.leer();
      if (!D || D.de !== R.sello || !D.rondas) D = { de: R.sello, rondas: {}, cola: null };
      if (D.cola) intentar(); else pintar();
      esperar();
      return null;
    }
    async function elegirPersona(lista) {
      const { cuatro } = acceso, filas = [];
      for (const x of lista) filas.push([x, await nombreDe(x.sello, cuatro)]);
      poner(app, el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-quien' }, el('h2', { id: 't-quien' }, '¿Quién eres?'),
        el('ul', { class: 'lista-quien' }, filas.map(([x, n]) => el('li', null, el('button', { type: 'button', class: 'boton sec quien', onclick: async () => { const mal = await entrar(cuatro, x.sello); if (mal) pedirLicencia(mal); } }, `${n || 'Jugador'} · ${nombreEquipo(x.equipo)}`)))),
        el('button', { type: 'button', class: 'enlace-chico', onclick: () => pedirLicencia() }, 'No soy ninguno')));
    }
    function salir() { D = null; caja.quitar(); nota = null; abierta = null; vista = null; miMesa = null; fallos = 0; pedirLicencia(); }

    /* ---------- volver a mirar cada 30 s, solo con la página a la vista ---------- */
    function esperar() {
      raiz.clearTimeout(relojLeer);
      relojLeer = raiz.setTimeout(mirar, LEER_MS + Math.floor(Math.random() * 3000));
    }
    async function mirar() {
      if (!acceso || !R) return;
      if (raiz.document.hidden || enviando || (D && D.cola)) return esperar();
      const antes = JSON.stringify([R.puede, R.rondas, R.detalle, R.forma]), nombre = R.nombre, r = await leer(pendienteAqui() ? R.detalle.ronda : undefined);
      if (!acceso) return;                                                    // ha salido mientras tanto
      if (r.status === 401) return pedirLicencia(T.noRegistrada);
      if (buena(r) && !r.json.eleccion) { R.nombre = nombre; if (JSON.stringify([R.puede, R.rondas, R.detalle, R.forma]) !== antes) pintar(); }
      esperar();
    }
    raiz.document.addEventListener('visibilitychange', () => { if (!raiz.document.hidden && Date.now() - leido > 10000) mirar(); });

    /* ---------- enviar: a la cola, y de la cola al intermediario hasta que entre ---------- */
    // x: { g: 'n' ganamos | 'e' ellos, p: tantos del que pierde, t: por tiempo, c: tantos del que gana, f: sin rival, d: 'e' faltó su pareja | 'n' la nuestra }
    const yo = () => (R.detalle.lado === 'i' ? 0 : 1);
    const aTantos = (x) => (x.f ? (x.d ? A.mesaDe({ falta: x.d === 'n' ? yo() : 1 - yo() }) : { error: 'Toca qué pareja faltó.' })
      : A.mesaDe({ ganador: x.g ? (x.g === 'n' ? yo() : 1 - yo()) : null, pierde: x.p, tiempo: !!x.t, gana: x.c }));
    // Al revés: lo que ya se envió, puesto en el formulario para corregirlo.
    function deTantos(tt) {
      const g = A.gana(tt) === yo() ? 'n' : 'e';
      if (A.esAusencia(tt)) return { f: true, d: g === 'n' ? 'e' : 'n' };
      return { g, p: String(Math.min(...tt)), ...(A.porTiempo(tt) ? { t: true, c: String(Math.max(...tt)) } : {}) };
    }
    async function filas(q) {
      const d = R.detalle, b = deRonda(q.ronda);
      return Promise.all(q.mesas.map((n) => { const m = d.mesas[n - 1]; return A.fila(K, { t, ronda: d.ronda, grupo: d.grupo, mesa: n, sello: m.sello, version: m.envio ? m.envio.version : 0, tantos: aTantos(b.mesas[n]).tantos }); }));
    }
    async function repartir(q) {
      const d = R.detalle;
      if (q.alineacion) {
        const mia = deRonda(q.ronda).alin;
        if (fallos && d.nuestra && JSON.stringify(d.nuestra) === JSON.stringify(mia)) return { status: 200, yaEstaba: true };
        return pedir(`j/${q.ronda}/alineacion`, { version: d.alineacion ? d.alineacion.version : 0, sobre: await A.sobreAlineacion(K, { t, ronda: q.ronda, equipo: R.equipo }, mia) });
      }
      const fs = await filas(q), igual = (f) => { const e = R.detalle.mesas[f.mesa - 1].envio; return !!e && e.marca === f.marca && e.estado !== 'descartado'; };
      if (fallos && fs.every(igual)) return { status: 200, yaEstaba: true };                    // entró la otra vez y lo que se perdió fue la respuesta
      return pedir(`j/${q.ronda}/acta`, { grupo: R.detalle.grupo, filas: fs });
    }
    function encolar(q) { D.cola = q; fallos = 0; nota = null; guardar(); return intentar(); }
    async function intentar() {
      raiz.clearTimeout(relojCola);
      if (enviando || !D || !D.cola) return;
      const q = D.cola, nombre = R.nombre;
      enviando = true; pintar();
      let r = { status: 200 };
      // Tras un fallo (o al volver a abrir la página) no se sabe si llegó: primero se mira qué hay.
      if (fallos || !R.detalle || R.detalle.ronda !== q.ronda) r = await leer(q.ronda);
      if (r.status === 200 && R.detalle && R.detalle.ronda === q.ronda) r = await repartir(q);
      if (buena(r)) { R = r.json; leido = Date.now(); await abrirSobres(); }
      if (R) R.nombre = nombre;
      enviando = false;
      if (!acceso || !D) return;
      if (seRepite(r)) {
        fallos++;
        relojCola = raiz.setTimeout(intentar, Math.min(60000, 4000 * 2 ** (fallos - 1)) + Math.floor(Math.random() * 1000));
        return pintar();
      }
      D.cola = null; fallos = 0;
      if (r.status === 200) { hecho(q); guardar(); return pintar(); }
      guardar();                                                             // lo escrito se queda en el borrador
      if (r.status === 401) return pedirLicencia(T.noRegistrada);
      const e = errorDe(r), txt = { limite_diario: T.limite, jornada_cerrada: T.cerrada, jornada_no_abierta: T.cerrada, demasiados_cambios: T.demasiados, alineacion_cerrada: T.alineacionCerrada, no_envia: `En tu equipo envía otra persona. Si tienes que enviar tú, díselo a ${LA_MESA}.` }[e] || T.cambio;
      await leer(q.ronda); R.nombre = nombre;
      nota = { txt, mal: true }; pintar();
    }
    function hecho(q) {
      const b = deRonda(q.ronda);
      vista = null;
      if (q.alineacion) { delete b.alin; nota = { txt: 'Alineación entregada.' }; return; }
      const malas = q.mesas.filter((n) => { const e = R.detalle.mesas[n - 1].envio; return e && e.motivo === 'discrepancia'; });
      for (const n of q.mesas) delete b.mesas[n];
      abierta = null;
      nota = malas.length ? { txt: noCoinciden(malas), mal: true } : { txt: 'Enviado.' };
    }
    const lista = (ns) => (ns.length < 2 ? String(ns[0]) : ns.slice(0, -1).join(', ') + ' y ' + ns[ns.length - 1]);
    const noCoinciden = (ns) => (ns.length === 1 ? `La mesa ${ns[0]} no coincide` : `Las mesas ${lista(ns)} no coinciden`) + ' con lo que ha enviado el otro equipo. Habla con su capitán y corrige la que esté mal.';

    /* ---------- pintar ---------- */
    // Siempre desde nosotros: «Ganamos 350 a 210».
    function frase(tt) {
      const n = tt[yo()], e = tt[1 - yo()];
      if (A.esAusencia(tt)) return n > e ? '175 a 0: faltó su pareja' : '0 a 175: faltó la nuestra';
      return `${n > e ? 'Ganamos' : 'Perdimos'} ${n} a ${e}` + (A.porTiempo(tt) ? ', por tiempo' : '');
    }
    // Qué pasa con una mesa ya enviada: [texto, clase, se puede corregir]
    function comoEsta(m) {
      const cerrada = R.detalle.estado !== 'abierta', e = m.envio;
      if (m.oficial) return [m.mio && m.dado && String(m.mio.tantos) !== String(m.dado.tantos) ? `Resultado que ha puesto ${LA_MESA}.` : 'Aceptada.', 'bien', false];
      if (!e) return [cerrada ? 'No se envió.' : 'Sin enviar.', '', !cerrada];
      if (e.estado === 'provisional') return ['Coincide con el otro equipo.', 'bien', false];
      if (e.estado === 'descartado') return e.motivo === 'suplantado' || e.motivo === 'lista_cambiada' ? [`${LA_MESA[0].toUpperCase() + LA_MESA.slice(1)} la ha anulado. Envíala otra vez.`, 'mal', !cerrada] : [`${LA_MESA[0].toUpperCase() + LA_MESA.slice(1)} no la ha dado por buena. Habla con ella.`, 'mal', false];
      if (e.motivo === 'discrepancia') return ['No coincide con lo que ha enviado el otro equipo.', 'mal', !cerrada];
      return ['Enviada. Falta el otro equipo.', '', !cerrada];
    }

    function pintar() {
      if (!acceso || !R) return;
      const foco = raiz.document.activeElement, id = foco && app.contains(foco) ? foco.id : '', sel = id && foco.selectionStart != null ? foco.selectionStart : null;
      poner(app, el('div', { class: 'eq-yo' }, el('p', null, el('b', null, R.nombre || 'Hola'), ' · ', nombreEquipo(R.equipo)), el('button', { type: 'button', class: 'enlace-chico', onclick: salir }, 'No soy yo')),
        nota ? el('p', { class: nota.mal ? 'aviso alerta' : 'aviso', role: 'status', id: 'eq-nota' }, nota.txt) : null, avisoCola(), cuerpo());
      const otra = id && raiz.document.getElementById(id);
      if (otra) { otra.focus({ preventScroll: true }); if (sel != null) try { otra.setSelectionRange(sel, sel); } catch (e) { /* no es un campo de texto */ } }
    }
    function avisoCola() {
      if (!D || !D.cola) return null;
      if (!fallos) return el('p', { class: 'aviso', role: 'status', id: 'eq-cola' }, 'Enviando…');
      return el('div', { class: 'aviso alerta eq-espera', role: 'status', id: 'eq-cola' }, el('p', null, T.cola), el('button', { type: 'button', class: 'boton sec', disabled: enviando, onclick: intentar }, enviando ? 'Probando…' : 'Probar ahora'));
    }
    function cuerpo() {
      if (!R.puede) return el('section', { class: 'envio-bloque eq-envio' }, el('p', null, `En tu equipo envía los resultados otra persona. Si tienes que enviarlos tú, díselo a ${LA_MESA}.`));
      const d = R.detalle;
      if (!d) return el('p', { class: 'aviso' }, T.sinRonda);
      const nueva = R.rondas.filter((x) => x.estado === 'abierta' && x.ronda > d.ronda).pop();
      return [
        nueva ? el('p', { class: 'aviso' }, `Ya está abierta la ronda ${nueva.ronda}. `, el('button', { type: 'button', class: 'enlace-chico', onclick: () => irARonda(nueva.ronda) }, `Ir a la ronda ${nueva.ronda}`)) : null,
        R.rondas.length > 1 ? el('p', { class: 'eq-ronda' }, el('label', { for: 'ronda' }, 'Ronda'), selector(d.ronda)) : null,
        R.forma === 'mesas' ? porMesas(d) : porActas(d)];
    }
    function selector(actual) {
      const s = el('select', { id: 'ronda', onchange: (ev) => irARonda(+ev.target.value) }, R.rondas.map((x) => el('option', { value: String(x.ronda), selected: x.ronda === actual }, `Ronda ${x.ronda}${x.estado === 'abierta' ? '' : ' (cerrada)'}`)));
      return s;
    }
    async function irARonda(n) {
      const nombre = R.nombre, r = await leer(n);
      R.nombre = nombre; abierta = null; miMesa = null; vista = null; mesaAlin = null; nota = buena(r) ? null : { txt: T.red, mal: true };
      pintar();
    }
    const titulo = (d) => el('h2', { id: 't-ronda' }, `Ronda ${d.ronda}: contra ${nombreEquipo(d.rival)}`);

    /* ---------- «por mesas» ---------- */
    function porMesas(d) {
      const elegir = R.todos && !miMesa && d.estado === 'abierta';
      if (elegir) return el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, titulo(d), el('p', null, '¿En qué mesa juegas?'),
        el('ul', { class: 'eq-elige' }, MESAS.map((n) => el('li', null, el('button', { type: 'button', class: 'boton sec', id: 'mi-mesa-' + n, 'aria-label': 'Mesa ' + n, onclick: () => { miMesa = n; abierta = d.mesas[n - 1].envio ? null : n; nota = null; pintar(); } }, String(n))))));
      const ver = R.todos && miMesa ? [d.mesas[miMesa - 1]] : d.mesas;
      return el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, titulo(d), d.estado === 'abierta' ? null : el('p', { class: 'nota' }, 'Esta ronda está cerrada.'),
        el('ul', { class: 'eq-mesas' }, ver.map((m) => renglon(m))),
        R.todos && miMesa ? el('button', { type: 'button', class: 'enlace-chico', onclick: () => { miMesa = null; abierta = null; pintar(); } }, 'Juego en otra mesa') : null);
    }
    function renglon(m) {
      const n = +m.mesa, [txt, clase, puede] = comoEsta(m), tt = (m.dado || m.mio || {}).tantos;
      if (abierta === n && puede) return el('li', null, el('span', { class: 'eq-num', 'aria-hidden': 'true' }, m.mesa), formulario(n, m));
      return el('li', { class: clase }, el('span', { class: 'eq-num' }, el('span', { class: 'solo-lector' }, 'Mesa '), m.mesa), el('div', null,
        tt ? el('p', { class: 'eq-que' }, frase(tt)) : null, el('p', { class: 'eq-como' }, txt),
        puede ? el('button', { type: 'button', class: 'boton sec', id: 'abrir-' + n, disabled: enviando || !!(D && D.cola), onclick: () => { abierta = n; nota = null; pintar(); } }, m.envio ? 'Corregir' : 'Poner el resultado') : null));
    }
    function formulario(n, m) {
      const b = deRonda(R.detalle.ronda), x = b.mesas[n] || (b.mesas[n] = m.mio ? deTantos(m.mio.tantos) : {});
      const msg = el('p', { class: 'nota', role: 'status', 'aria-live': 'polite', id: 'msg-' + n }), boton = el('button', { type: 'submit', class: 'boton', disabled: enviando || !!D.cola });
      const rotulo = () => { const r = aTantos(x); boton.textContent = r.tantos ? 'Enviar: ' + frase(r.tantos).replace(/^[GP]/, (c) => c.toLowerCase()) : 'Enviar'; };
      rotulo();
      return el('form', { novalidate: true, id: 'form-mesa', onsubmit: (ev) => {
        ev.preventDefault();
        const r = aTantos(x);
        if (r.error) { msg.className = 'nota caja'; msg.textContent = r.error; return; }
        encolar({ ronda: R.detalle.ronda, mesas: [n] });
      } }, camposMesa(n, x, () => { msg.textContent = ''; msg.className = 'nota'; rotulo(); guardar(); }), el('div', { class: 'acciones' }, boton, el('button', { type: 'button', class: 'enlace-chico', onclick: () => { abierta = null; delete b.mesas[n]; guardar(); pintar(); } }, 'Dejarlo')), msg);
    }
    // Los campos de una mesa. `x` es su borrador y se cambia aquí mismo; `cambia` avisa a quien lo usa.
    function camposMesa(n, x, cambia) {
      const radio = (nombre, valor, texto, actual) => el('label', null, el('input', { type: 'radio', name: nombre + n, id: `${nombre}${n}${valor}`, value: valor, checked: actual === valor, onchange: () => { x[nombre] = valor; ver(); } }), texto);
      const campo = (k, id) => el('input', { id, type: 'text', inputmode: 'numeric', maxlength: '3', autocomplete: 'off', class: 'campo-tantos', value: x[k] || '', oninput: (ev) => { x[k] = ev.target.value.trim(); cambia(); } });
      const casilla = (k, texto) => el('p', { class: 'opcion-chica' }, el('input', { type: 'checkbox', id: `${k}${n}`, checked: !!x[k], onchange: (ev) => { x[k] = ev.target.checked; ver(); } }), el('label', { for: `${k}${n}` }, texto));
      const etPierde = el('label', { for: 'p' + n }), etGana = el('label', { for: 'c' + n });
      const quien = el('div', { class: 'eq-dos', role: 'radiogroup', 'aria-label': `Mesa ${n}: quién ha ganado` }, radio('g', 'n', 'Ganamos', x.g), radio('g', 'e', 'Perdimos', x.g));
      const cajaPierde = el('div', { class: 'eq-tantos' }, etPierde, campo('p', 'p' + n)), cajaGana = el('div', { class: 'eq-tantos' }, etGana, campo('c', 'c' + n)), tiempo = casilla('t', 'Acabó por tiempo');
      const falta = el('div', { class: 'eq-dos eq-falta', role: 'radiogroup', 'aria-label': `Mesa ${n}: qué pareja faltó` }, radio('d', 'e', 'Faltó su pareja', x.d), radio('d', 'n', 'Faltó la nuestra', x.d));
      function ver(primera) {
        etPierde.textContent = x.g === 'e' ? 'Tantos nuestros' : 'Tantos de ellos'; etGana.textContent = x.g === 'e' ? 'Tantos de ellos' : 'Tantos nuestros';
        quien.hidden = !!x.f; falta.hidden = !x.f; cajaPierde.hidden = !!x.f || !x.g; tiempo.hidden = !!x.f || !x.g; cajaGana.hidden = !!x.f || !x.g || !x.t;
        if (!primera) cambia();
      }
      const f = el('fieldset', { class: 'eq-form' }, el('legend', { class: 'solo-lector' }, 'Mesa ' + n), quien, cajaPierde, cajaGana, tiempo, falta, casilla('f', 'No se jugó: faltaba una pareja'));
      ver(true);
      return f;
    }

    /* ---------- «por actas»: la alineación ---------- */
    const plantillas = new Map();                            // de cada jornada; un cedido sale solo en el equipo con el que juega ese día
    function plantilla(d, equipo) {
      const j = a.encuentros.find((x) => x.ronda === d.ronda).jornada;
      if (!plantillas.has(j)) plantillas.set(j, A.plantillas(a, j));
      return plantillas.get(j).get(equipo) || [];
    }
    const nombres = (d, equipo, par) => (par ? par.map((l) => { const p = plantilla(d, equipo).find((x) => x.lic === l); return p ? A.largo(p) : '(no está en la plantilla)'; }) : null);
    const sePuedeAlinear = (d) => d.estado === 'abierta' && !(d.alineacion && (d.rival_alineada || d.alineacion.de_la_mesa));
    function porActas(d) {
      const b = deRonda(d.ronda), v = vista || (d.estado === 'abierta' && !d.alineacion ? 'alineacion' : 'acta');
      return v === 'alineacion' && sePuedeAlinear(d) ? alineacion(d, b) : entregada(d);
    }
    function entregada(d) {
      return el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, titulo(d), parejas(d),
        d.alineacion && sePuedeAlinear(d) ? el('button', { type: 'button', class: 'boton sec', id: 'cambiar-alineacion', disabled: !!D.cola, onclick: () => { vista = 'alineacion'; nota = null; pintar(); } }, 'Cambiar la alineación') : null);
    }
    // Quién juega en cada mesa. Lo del rival llega cuando los dos la han entregado: antes no sale del intermediario.
    function parejas(d) {
      return [d.suya ? null : el('p', { class: 'nota' }, d.rival_alineada ? 'El otro equipo ya ha entregado su alineación. La verás cuando entregues la tuya.' : 'El otro equipo todavía no ha entregado su alineación.'),
        el('ul', { class: 'eq-mesas' }, MESAS.map((n) => el('li', null, el('span', { class: 'eq-num' }, el('span', { class: 'solo-lector' }, 'Mesa '), String(n)), juegan(d, n))))];
    }
    function juegan(d, n) {
      const una = (al, equipo) => (al ? el('p', { class: 'eq-par' }, el('b', null, nombreEquipo(equipo)), (nombres(d, equipo, al[n - 1]) || ['Sin pareja']).map((x) => el('span', null, x))) : null);
      return el('div', { class: 'eq-parejas' }, una(d.nuestra, R.equipo), una(d.suya, d.rival));
    }
    // alin: 7 huecos; [] sin poner, [licencia, licencia] o null si no hay pareja. Las licencias no salen de aquí: en la pantalla solo van nombres.
    let mesaAlin = null;                                      // la mesa que se está llenando; 0, ninguna; null, por mirar (al abrir o al cambiar de ronda)
    const libre = (al) => { const i = al.findIndex((x) => x && x.length < 2); return i < 0 ? 0 : i + 1; };
    function alineacion(d, b) {
      const js = plantilla(d, R.equipo);
      if (!b.alin) { b.alin = d.nuestra ? d.nuestra.map((x) => x && [...x]) : MESAS.map(() => []); mesaAlin = null; }
      if (mesaAlin === null) mesaAlin = libre(b.alin);
      const al = b.alin, sigue = () => { nota = null; guardar(); pintar(); }, para = !!D.cola, anterior = R.rondas.filter((x) => x.ronda < d.ronda).pop();
      if (mesaAlin && !al[mesaAlin - 1]) mesaAlin = libre(al);
      const donde = (l) => al.findIndex((x) => x && x.includes(l)) + 1;
      const tocar = (l) => {
        const era = donde(l), aqui = al[mesaAlin - 1];
        if (era) al[era - 1] = al[era - 1].filter((x) => x !== l);
        if (era !== mesaAlin) { if (aqui.length === 2) aqui.pop(); aqui.push(l); if (aqui.length === 2) mesaAlin = libre(al); }
        sigue();
      };
      async function repetir() {
        const r = await pedir('equipo', { ronda: anterior.ronda }), x = r.json && r.json.detalle, vieja = r.status === 200 && x && x.alineacion && await A.abrirAlineacion(K, { t, ronda: anterior.ronda, equipo: R.equipo }, x.alineacion.sobre);
        if (!vieja) { nota = { txt: r.status === 200 ? `En la ronda ${anterior.ronda} no entregaste la alineación.` : T.red, mal: true }; return pintar(); }
        b.alin = vieja.map((p) => p && p.filter((l) => js.some((q) => q.lic === l)));                  // quien ya no está en la plantilla deja su hueco
        mesaAlin = libre(b.alin); sigue();
      }
      const elegir = (n) => el('div', { class: 'eq-elegir' }, el('p', null, `Toca a los dos que juegan en la mesa ${n}.`),
        el('ul', { class: 'eq-plantilla' }, js.map((p, i) => { const en = donde(p.lic); return el('li', null, el('button', { type: 'button', id: 'jug-' + i, class: 'boton sec' + (en ? ' puesto' : ''), 'aria-pressed': String(en === n), disabled: para, onclick: () => tocar(p.lic) }, A.largo(p), en ? el('small', null, en === n ? 'Puesto aquí' : 'Mesa ' + en) : null)); })),
        el('button', { type: 'button', class: 'enlace-chico', id: 'sin-pareja', disabled: para, onclick: () => { al[n - 1] = null; mesaAlin = libre(al); sigue(); } }, `No tenemos pareja en la mesa ${n}`));
      return el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, titulo(d), el('p', { class: 'eq-paso' }, '¿Quién juega en cada mesa?'),
        el('p', { class: 'nota' }, 'El otro equipo no ve tu alineación hasta que entrega la suya. Cuando estén las dos, ya no se pueden cambiar.'),
        anterior ? el('button', { type: 'button', class: 'boton sec', id: 'igual-que', disabled: para, onclick: repetir }, 'Igual que en la ronda anterior') : null,
        el('ul', { class: 'eq-mesas' }, MESAS.map((n) => { const p = al[n - 1], ahora = n === mesaAlin; return el('li', { class: ahora ? 'ahora' : '' }, el('span', { class: 'eq-num' }, el('span', { class: 'solo-lector' }, 'Mesa '), String(n)), el('div', null,
          p === null ? el('p', { class: 'eq-que' }, 'Sin pareja') : p.length ? el('p', { class: 'eq-par' }, nombres(d, R.equipo, p).map((x) => el('span', null, x))) : ahora ? null : el('p', { class: 'eq-como' }, 'Sin poner.'),
          ahora ? elegir(n) : el('button', { type: 'button', class: 'enlace-chico', id: 'mesa-' + n, disabled: para, onclick: () => { if (al[n - 1] === null) al[n - 1] = []; mesaAlin = n; sigue(); } }, p && p.length < 2 ? 'Poner' : 'Cambiar'))); })),
        el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'entregar', disabled: para, onclick: () => {
          const mal = A.fallosAlineacion(al, js);
          if (mal.length) { nota = { txt: mal[0], mal: true }; pintar(); return raiz.document.querySelector('#eq-nota').scrollIntoView({ block: 'center' }); }
          encolar({ ronda: d.ronda, alineacion: true });
        } }, 'Entregar la alineación'),
        d.alineacion ? el('button', { type: 'button', class: 'enlace-chico', disabled: para, onclick: () => { delete b.alin; vista = null; sigue(); } }, 'Dejarla como estaba') : null));
    }

    const g = guardado.leer();
    if (!g) return pedirLicencia();
    const mal = await entrar(g.c, g.p);
    if (mal === T.red || mal === T.intentos) return poner(app, el('p', { class: 'aviso alerta', role: 'status' }, mal), el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', onclick: () => pantalla({ det, a, t }) }, 'Probar otra vez')));
    if (mal) pedirLicencia(mal);
  }
  raiz.EquiposEnvio = { pantalla };
})(window);
