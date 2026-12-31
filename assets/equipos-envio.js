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
    alineacionAceptada: `${LA_MESA[0].toUpperCase() + LA_MESA.slice(1)} ya ha aceptado vuestra alineación y no se puede cambiar desde aquí. Si hay un error, díselo.`,
    demasiados: `Esta mesa se ha cambiado demasiadas veces. Avisa a ${LA_MESA}.`,
  };
  const errorDe = (r) => (r.json && r.json.error) || '';
  // Un fallo de los que se arreglan esperando: sin conexión, el intermediario caído o demasiadas peticiones desde la misma red.
  const seRepite = (r) => r.status === 0 || r.status >= 500 && errorDe(r) !== 'entrada_en_pausa' || (r.status === 429 && errorDe(r) !== 'limite_diario');

  async function pantalla({ det, a, t }) {
    const { el, poner } = raiz.TuMesa, E = raiz.Envios, A = raiz.Acta, $ = (s) => raiz.document.querySelector(s), app = $('#app');
    raiz.Borrador.caducar(t);
    // El apartado: el que pide la dirección (?parte=) o el que se toque; si no, el que toque en cada momento.
    const pedida = ((p) => (p === 'alineacion' || p === 'resultado' ? p : null))(new URLSearchParams(raiz.location.search).get('parte'));
    let elegida = pedida, parte = pedida;
    const titula = () => { const x = parte === 'alineacion' ? 'Enviar alineación' : parte === 'resultado' ? 'Enviar resultado' : 'Enviar por mi equipo'; $('.cab h1').textContent = x; raiz.document.title = x; };
    titula();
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
    let vista = null;             // en «Resultado» y «por actas»: lo que se ha pedido ver; null, lo que toque
    let editando = false;         // en «Alineación»: cambiando una que ya está entregada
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
      const quien7 = d.rival_acta && await A.abrirMesa(K, { ...base, mesa: 7, sello: d.rival_acta.sello, sobre: d.rival_acta.sobre });
      d.rivalActa = quien7 || null;
      d.quienes = new Map();                                                    // sello de quien firma → nombre, para el acta
      for (const q of new Set([...d.mesas.map((m) => m.envio && m.envio.quien), d.rival_acta && d.rival_acta.quien])) if (q) d.quienes.set(q, await nombreDe(q) || 'Capitán');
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
    function salir() { D = null; caja.quitar(); nota = null; abierta = null; vista = null; editando = false; elegida = parte = pedida; titula(); miMesa = null; fallos = 0; pedirLicencia(); }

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
    // Las incidencias van en la mesa 7: al corregir solo el resultado, se quedan las que había.
    const textoDe = (b, m) => A.incidencias(b.inc !== undefined ? b.inc : m.mio ? m.mio.incidencias : '');
    async function filas(q) {
      const d = R.detalle, b = deRonda(q.ronda);
      return Promise.all(q.mesas.map((n) => { const m = d.mesas[n - 1], x = b.mesas[n], texto = n === 7 ? textoDe(b, m) : ''; return A.fila(K, { t, ronda: d.ronda, grupo: d.grupo, mesa: n, sello: m.sello, version: m.envio ? m.envio.version : 0, texto, tantos: x ? aTantos(x).tantos : m.mio.tantos }); }));
    }
    async function repartir(q) {
      const d = R.detalle;
      if (q.alineacion) {
        const mia = aEnviar(deRonda(q.ronda).alin);
        if (fallos && d.nuestra && JSON.stringify(d.nuestra) === JSON.stringify(mia)) return { status: 200, yaEstaba: true };
        return pedir(`j/${q.ronda}/alineacion`, { version: d.alineacion ? d.alineacion.version : 0, sobre: await A.sobreAlineacion(K, { t, ronda: q.ronda, equipo: R.equipo }, mia) });
      }
      const fs = await filas(q), igual = (f) => { const e = R.detalle.mesas[f.mesa - 1].envio; return !!e && e.marca === f.marca && e.estado !== 'descartado' && (f.mesa !== '7' || textoDe(deRonda(q.ronda), R.detalle.mesas[6]) === R.detalle.mesas[6].mio.incidencias); };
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
      const suya = e === 'alineacion_cerrada' && R.detalle && R.detalle.alineacion;
      nota = { txt: suya && suya.de_la_mesa ? T.alineacionAceptada : txt, mal: true }; pintar();
    }
    function hecho(q) {
      const b = deRonda(q.ronda);
      vista = null;
      if (q.alineacion) { delete b.alin; delete b.sin; editando = false; nota = { txt: 'Alineación entregada.' }; return; }
      const malas = q.mesas.filter((n) => { const e = R.detalle.mesas[n - 1].envio; return e && e.motivo === 'discrepancia'; });
      for (const n of q.mesas) delete b.mesas[n];
      if (q.mesas.includes(7)) delete b.inc;
      abierta = null;
      if (R.forma === 'actas' && !malas.length) { nota = { txt: validada(R.detalle) ? 'Enviada. Las dos actas coinciden.' : 'Enviada.' }; return; }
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
      // Sin haber pedido apartado: la alineación si todavía no hay nada de la ronda; si no, el resultado.
      const d = R.detalle;
      parte = elegida || (d && R.puede && R.forma === 'actas' && sePuedeAlinear(d) && !d.alineacion && !deRonda(d.ronda).sin && porEnviar(d).length && porEnviar(d).length === d.mesas.filter((m) => !m.oficial).length ? 'alineacion' : 'resultado');
      titula();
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
      if (!R.puede) return el('section', { class: 'envio-bloque eq-envio' }, el('p', null, parte === 'alineacion' ? `En tu equipo envía la alineación otra persona. Si tienes que enviarla tú, díselo a ${LA_MESA}.` : `En tu equipo envía los resultados otra persona. Si tienes que enviarlos tú, díselo a ${LA_MESA}.`));
      const d = R.detalle, sinWeb = parte === 'alineacion' && R.forma === 'mesas';
      const nueva = d && R.rondas.filter((x) => x.estado === 'abierta' && x.ronda > d.ronda).pop();
      return [
        apartados(d),
        nueva ? el('p', { class: 'aviso' }, `Ya está abierta la ronda ${nueva.ronda}. `, el('button', { type: 'button', class: 'enlace-chico', onclick: () => irARonda(nueva.ronda) }, `Ir a la ronda ${nueva.ronda}`)) : null,
        d && R.rondas.length > 1 ? el('p', { class: 'eq-ronda' }, el('label', { for: 'ronda' }, 'Ronda'), selector(d.ronda)) : null,
        sinWeb ? enLaSala() : !d ? el('p', { class: 'aviso' }, T.sinRonda) : parte === 'alineacion' ? suAlineacion(d) : R.forma === 'mesas' ? porMesas(d) : porActas(d)];
    }
    /* ---------- los dos apartados ---------- */
    function estadoAlineacion(d) {
      if (R.forma === 'mesas') return 'En la sala';
      return !d || !d.alineacion ? 'sin entregar' : d.alineacion.de_la_mesa ? 'aceptada' : 'entregada';
    }
    function estadoResultado(d) {
      if (!d) return 'sin enviar';
      if (validada(d)) return 'validado';
      if (!d.mesas.some((m) => m.envio && m.envio.estado !== 'descartado')) return 'sin enviar';
      const faltan = d.mesas.filter((m) => !m.oficial && (!m.envio || m.envio.estado === 'descartado')).length;
      return faltan ? `${MESAS.length - faltan} de ${MESAS.length} mesas` : 'enviado';
    }
    function apartados(d) {
      const uno = (id, txt, estado) => el('button', { type: 'button', class: 'eq-parte', id: 'parte-' + id, 'aria-current': parte === id ? 'page' : null, onclick: () => irParte(id) }, el('b', null, txt), el('span', null, estado));
      return el('nav', { class: 'eq-partes', 'aria-label': 'Alineación y resultado' }, uno('alineacion', 'Alineación', estadoAlineacion(d)), uno('resultado', 'Resultado', estadoResultado(d)));
    }
    // Cambiar de apartado no toca lo escrito. La dirección lo dice, para que al recargar se vuelva al mismo.
    function irParte(p) {
      elegida = p; nota = null;
      const u = new URL(raiz.location.href); u.searchParams.set('parte', p); raiz.history.replaceState(null, '', u);
      pintar(); raiz.scrollTo(0, 0);
    }
    const enLaSala = () => el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, el('h2', { id: 't-ronda' }, 'Alineación'),
      el('p', null, `En este campeonato la alineación no se entrega por la web. Dásela en la sala a ${LA_MESA}, en la hoja de alineaciones.`),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'ir-resultado', onclick: () => irParte('resultado') }, 'Ir a los resultados')));
    // «por actas»: la hoja si hay que rellenarla; si ya está entregada (o la ronda no la admite), cómo ha quedado.
    function suAlineacion(d) {
      if (sePuedeAlinear(d) && (!d.alineacion || editando)) return alineacion(d, deRonda(d.ronda));
      const txt = !d.alineacion ? 'La ronda está cerrada y vuestra alineación no se entregó.'
        : d.alineacion.de_la_mesa ? `Vuestra alineación está aceptada por ${LA_MESA}. Ya no se puede cambiar desde aquí; si hay un error, díselo.`
          : !sePuedeAlinear(d) ? (d.rival_alineada ? T.alineacionCerrada : 'Vuestra alineación está entregada. La ronda está cerrada.')
            : `Vuestra alineación está entregada. Puedes cambiarla hasta que el otro equipo entregue la suya o ${LA_MESA} la acepte.`;
      return el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, titulo(d), el('p', { class: d.alineacion ? 'eq-paso' : 'nota caja' }, txt),
        d.suya ? null : el('p', { class: 'nota' }, d.rival_alineada ? 'El otro equipo ya ha entregado su alineación. La verás cuando entregues la tuya.' : `Falta la alineación de ${nombreEquipo(d.rival)}.`),
        d.nuestra || d.suya ? el('ul', { class: 'eq-mesas' }, MESAS.map((n) => el('li', null, el('span', { class: 'eq-num' }, el('span', { class: 'solo-lector' }, 'Mesa '), String(n)), juegan(d, n, true)))) : null,
        el('div', { class: 'acciones' }, d.alineacion && sePuedeAlinear(d) ? el('button', { type: 'button', class: 'boton sec', id: 'cambiar-alineacion', disabled: !!D.cola, onclick: () => { editando = true; nota = null; pintar(); } }, 'Cambiar nuestra alineación') : null,
          el('button', { type: 'button', class: 'boton', id: 'ir-resultado', onclick: () => irParte('resultado') }, 'Ir al resultado')));
    }
    function selector(actual) {
      const s = el('select', { id: 'ronda', onchange: (ev) => irARonda(+ev.target.value) }, R.rondas.map((x) => el('option', { value: String(x.ronda), selected: x.ronda === actual }, `Ronda ${x.ronda}${x.estado === 'abierta' ? '' : ' (cerrada)'}`)));
      return s;
    }
    async function irARonda(n) {
      const nombre = R.nombre, r = await leer(n);
      R.nombre = nombre; abierta = null; miMesa = null; vista = null; editando = false; nota = buena(r) ? null : { txt: T.red, mal: true };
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
    const nombres = (d, equipo, par, nombre = A.largo) => (par ? par.map((l) => { const p = plantilla(d, equipo).find((x) => x.lic === l); return p ? nombre(p) : '(no está en la plantilla)'; }) : null);
    // En las casillas del acta: la primera palabra del nombre y el primer apellido entero.
    const corto = (p) => [String(p.nombre || '').trim().split(/\s+/)[0], p.apellido1].filter(Boolean).join(' ');
    const sePuedeAlinear = (d) => d.estado === 'abierta' && !(d.alineacion && (d.rival_alineada || d.alineacion.de_la_mesa));
    // Lo que falta por enviar de este equipo: ni decidido por la Mesa ni enviado ya (lo anulado se vuelve a enviar)
    const porEnviar = (d) => (d.estado === 'abierta' ? d.mesas.filter((m) => !m.oficial && (!m.envio || (m.envio.estado === 'descartado' && comoEsta(m)[2]))) : []);
    function porActas(d) {
      const b = deRonda(d.ronda), falta = porEnviar(d).length, v = vista || (falta ? 'acta' : 'enviada');
      if (v === 'papel') return papel(d);
      if (falta && v === 'revisar') return revisar(d, b);
      if (falta && v !== 'enviada') return acta(d, b);
      return enviada(d, b);
    }
    const ir = (v) => { vista = v; nota = null; pintar(); raiz.scrollTo(0, 0); };
    const enlace = (id, txt, fn) => el('button', { type: 'button', class: 'enlace-chico', id, disabled: !!D.cola, onclick: fn }, txt);
    function avisoAlineaciones(d) {
      const suya = d.rival_alineada ? 'El otro equipo ya ha entregado su alineación. La verás cuando entregues la tuya.' : `Falta la alineación de ${nombreEquipo(d.rival)}.`;
      return [d.alineacion ? d.alineacion.de_la_mesa ? el('p', { class: 'nota', id: 'alin-aceptada' }, `Vuestra alineación está aceptada por ${LA_MESA}.`) : null : el('p', { class: 'nota caja' }, 'Falta vuestra alineación. ', sePuedeAlinear(d) ? enlace('poner-alineacion', 'Ponerla', () => irParte('alineacion')) : null),
        d.suya ? null : el('p', { class: 'nota' }, suya),
        d.alineacion && sePuedeAlinear(d) ? enlace('cambiar-alineacion', 'Cambiar nuestra alineación', () => { editando = true; irParte('alineacion'); }) : null];
    }

    /* ---------- «por actas»: el acta ---------- */
    // Las 7 mesas según se van rellenando: lo escrito, lo enviado o lo que ha puesto la Mesa
    const deAhora = (d, b) => d.mesas.map((m, i) => (m.dado ? m.dado.tantos : b.mesas[i + 1] ? aTantos(b.mesas[i + 1]).tantos || null : m.mio && m.envio.estado !== 'descartado' ? m.mio.tantos : null));
    function marcador(tt) {
      const r = A.resumen(tt), n = r.partidas[yo()], e = r.partidas[1 - yo()];
      if (!r.mesas) return '';
      return (r.completa ? (n > e ? `Ganáis ${n} a ${e}.` : `Perdéis ${n} a ${e}.`) : n === e ? `Vais empatados a ${n}.` : `Vais ${n} a ${e}.`) + ` Tantos: ${r.tantos[yo()]} a ${r.tantos[1 - yo()]}.`;
    }
    function acta(d, b) {
      const pend = new Set(porEnviar(d).map((m) => +m.mesa)), para = enviando || !!D.cola;
      const va = el('p', { class: 'eq-paso', id: 'eq-va', 'aria-live': 'polite' }), cuenta = () => { va.textContent = marcador(deAhora(d, b)); };
      for (const n of pend) if (!Object.keys(b.mesas[n] || {}).length) {
        const faltan = d.nuestra && d.suya ? [!d.nuestra[n - 1], !d.suya[n - 1]] : [false, false];              // con las dos alineaciones se sabe qué mesa no tiene pareja
        b.mesas[n] = faltan[0] !== faltan[1] ? { f: true, d: faltan[0] ? 'n' : 'e' } : {};
      }
      cuenta();
      return el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, titulo(d), avisoAlineaciones(d), el('p', { class: 'nota' }, 'Lo que pones se guarda en el móvil. Puedes ir rellenando mientras jugáis.'),
        el('ul', { class: 'eq-mesas eq-acta' }, d.mesas.map((m, i) => el('li', { id: 'mesa-' + (i + 1) }, el('span', { class: 'eq-num' }, el('span', { class: 'solo-lector' }, 'Mesa '), String(i + 1)), el('div', null, juegan(d, i + 1),
          pend.has(i + 1) ? [camposMesa(i + 1, b.mesas[i + 1], () => { const x = raiz.document.querySelector('#msg-' + (i + 1)); if (x) x.textContent = ''; cuenta(); guardar(); }), el('p', { class: 'malo', id: 'msg-' + (i + 1), role: 'status' })]
            : [el('p', { class: 'eq-que' }, frase((m.dado || m.mio).tantos)), el('p', { class: 'eq-como' }, comoEsta(m)[0])])))),
        va, pend.has(7) ? campoIncidencias(b) : null,
        el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'revisar', disabled: para, onclick: () => {
          const mal = [...pend].map((n) => [n, aTantos(b.mesas[n]).error]).filter(([, e]) => e);
          for (const [n, e] of mal) raiz.document.querySelector('#msg-' + n).textContent = `Mesa ${n}: ${e}`;
          if (mal.length) return raiz.document.querySelector('#mesa-' + mal[0][0]).scrollIntoView({ block: 'center' });
          ir('revisar');
        } }, 'Revisar el acta')));
    }
    function campoIncidencias(b) {
      const queda = el('p', { class: 'nota', id: 'inc-queda' }), ver = () => { queda.textContent = `Quedan ${A.MAX_INCIDENCIAS - [...(b.inc || '')].length} letras.`; };
      ver();
      return el('div', { class: 'eq-inc' }, el('label', { for: 'incidencias' }, 'Incidencias (si las hay)'), el('p', { class: 'nota' }, 'Las verá el otro equipo cuando las dos actas coincidan.'),
        el('textarea', { id: 'incidencias', class: 'campo-panel', rows: '3', maxlength: String(A.MAX_INCIDENCIAS), oninput: (ev) => { b.inc = ev.target.value; ver(); guardar(); } }, b.inc || ''), queda);
    }
    function revisar(d, b) {
      const pend = porEnviar(d).map((m) => +m.mesa), tt = deAhora(d, b);
      if (pend.some((n) => !tt[n - 1])) return acta(d, b);
      const m7 = d.mesas[6], inc = pend.includes(7) ? textoDe(b, m7) : m7.mio ? m7.mio.incidencias : '';
      // Donde en papel firma quien envía, lo que vale como su firma; el otro, en blanco.
      const firmas = [0, 1].map((i) => (i === yo() ? { quien: R.nombre || '', nota: 'Enviar el acta vale como tu firma.' } : { quien: '', nota: '' }));
      return el('section', { class: 'eq-papel', 'aria-labelledby': 't-revisar' }, el('p', { class: 'eq-paso', id: 't-revisar' }, '¿Está todo bien?'), el('p', { class: 'eq-paso' }, marcador(tt)),
        raiz.ActaPapel.nodo(documento(d, tt, inc ? [[nombreEquipo(R.equipo), inc]] : [], firmas, false)),
        el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'enviar-acta', disabled: enviando || !!D.cola, onclick: () => encolar({ ronda: d.ronda, mesas: pend }) }, 'Enviar el acta'), el('button', { type: 'button', class: 'boton sec', disabled: enviando || !!D.cola, id: 'cambiar-algo', onclick: () => ir('acta') }, 'Cambiar algo')));
    }
    const validada = (d) => d.mesas.every((m) => m.oficial || (m.envio && m.envio.estado === 'provisional'));
    const comoVa = (d) => (validada(d) ? 'Encuentro validado.' : d.mesas.some((m) => m.envio && m.envio.motivo === 'discrepancia' && !m.oficial) ? 'Las dos actas no coinciden. Habla con el otro capitán y corregid la mesa que esté mal.' : d.mesas.some((m) => m.envio) ? `Falta el acta de ${nombreEquipo(d.rival)}.` : 'Esta acta no se envió.');
    function enviada(d, b) {
      const m7 = d.mesas[6], inc = m7.mio && m7.envio.estado !== 'descartado' ? m7.mio.incidencias : '', puede = d.estado === 'abierta' && !!m7.envio && !m7.oficial && m7.envio.estado !== 'descartado';
      return el('section', { class: 'envio-bloque eq-envio', 'aria-labelledby': 't-ronda' }, titulo(d), el('p', { class: 'eq-paso', id: 'eq-va' }, marcador(deAhora(d, { mesas: {} }))), el('p', { id: 'eq-como-va' }, comoVa(d)), d.estado === 'abierta' ? null : el('p', { class: 'nota' }, 'Esta ronda está cerrada.'),
        el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'ver-acta', onclick: () => ir('papel') }, 'Ver y guardar el acta')),
        d.estado === 'abierta' ? avisoAlineaciones(d) : null,
        el('ul', { class: 'eq-mesas' }, d.mesas.map((m) => renglon(m))),
        abierta === 'inc' && puede ? el('form', { id: 'form-inc', novalidate: true, onsubmit: (ev) => { ev.preventDefault(); if (A.incidencias(b.inc) === inc) { abierta = null; delete b.inc; guardar(); return pintar(); } encolar({ ronda: d.ronda, mesas: [7] }); } }, campoIncidencias(b), el('div', { class: 'acciones' }, el('button', { type: 'submit', class: 'boton', disabled: enviando || !!D.cola }, 'Enviar las incidencias'), enlace('dejar-inc', 'Dejarlo', () => { abierta = null; delete b.inc; guardar(); pintar(); })))
          : [inc ? el('p', { class: 'eq-texto' }, el('b', null, 'Vuestras incidencias: '), inc) : null, puede ? enlace('cambiar-inc', inc ? 'Cambiar las incidencias' : 'Añadir incidencias', () => { abierta = 'inc'; b.inc = inc; nota = null; pintar(); }) : null],
        d.rivalActa && d.rivalActa.incidencias ? el('p', { class: 'eq-texto' }, el('b', null, `Incidencias de ${nombreEquipo(d.rival)}: `), d.rivalActa.incidencias) : null);
    }

    /* ---------- el acta, como la de papel, con la licencia en cada casilla de jugador (Jeel, 31/12) ---------- */
    // Lo que sabe este equipo del encuentro, en el orden local, visitante. incidencias: [[equipo, texto]]
    function documento(d, tt, incidencias, firmas, ok) {
      const x = a.encuentros.find((y) => y.ronda === d.ronda && [y.local, y.visitante].includes(R.equipo)), deSuLado = (e) => {
        const al = e === R.equipo ? d.nuestra : d.suya;
        return al ? al.map((p) => p && nombres(d, e, p, corto).map((n, i) => [p[i], n])) : MESAS.map(() => undefined);       // cada casilla, [licencia, nombre corto]; sin alineación, en blanco
      }, pl = deSuLado(x.local), pv = deSuLado(x.visitante);
      return { campeonato: a.torneo.nombre, ronda: d.ronda, jornada: x.jornada, lugar: a.torneo.lugar, fecha: x.fecha && raiz.TuMesa.fechaLarga(x.fecha), local: nombreEquipo(x.local), visitante: nombreEquipo(x.visitante),
        mesas: tt.map((tantos, i) => ({ local: pl[i], visitante: pv[i], tantos })), incidencias, firmas, validada: ok };
    }
    function papel(d) {
      const mio = yo(), deLado = (nuestro, suyo) => (mio === 0 ? [nuestro, suyo] : [suyo, nuestro]), hora = (h) => raiz.TuMesa.instante(new Date(h).toISOString());
      const ultimo = d.mesas.filter((m) => m.envio && m.envio.estado !== 'descartado').sort((p, q) => q.envio.hora - p.envio.hora)[0], ra = d.rival_acta, ok = validada(d);
      const firma = (quien, h) => (h ? { quien: `Conforme, ${quien || 'Capitán'} · ${hora(h)}`, nota: '' } : { quien: '', nota: ok ? 'Resultado puesto por ' + LA_MESA + '.' : 'Sin acta que coincida.' });
      const firmas = deLado(firma(ultimo && d.quienes.get(ultimo.envio.quien), ultimo && ultimo.envio.hora), firma(ra && d.quienes.get(ra.quien), ra && ra.hora));
      const inc = deLado([nombreEquipo(R.equipo), ultimo && d.mesas[6].mio && d.mesas[6].mio.incidencias], [nombreEquipo(d.rival), d.rivalActa && d.rivalActa.incidencias]).filter(([, txt]) => txt);
      const tt = deAhora(d, { mesas: {} }), doc = documento(d, tt, inc, firmas, ok);
      const msg = el('p', { class: 'nota', role: 'status', id: 'papel-msg' });
      return el('section', { class: 'eq-papel' }, el('div', { class: 'eq-papel-botones' }, el('button', { type: 'button', class: 'boton', id: 'guardar-imagen', onclick: async (ev) => {
        const bt = ev.currentTarget; bt.disabled = true; msg.textContent = 'Preparando la imagen…';
        try { const r = await raiz.ActaPapel.guardar(doc, `acta-ronda-${d.ronda}.png`); msg.textContent = r === 'descargada' ? 'La imagen está en tus descargas.' : ''; } catch (e) { msg.textContent = 'No he podido hacer la imagen. Prueba a imprimirla.'; }
        bt.disabled = false;
      } }, 'Guardar como imagen'), el('button', { type: 'button', class: 'boton sec', id: 'imprimir-acta', onclick: () => raiz.print() }, 'Imprimir o guardar en PDF'), enlace('volver', 'Volver', () => ir(null)), msg, el('p', { class: 'eq-paso' }, marcador(tt))), raiz.ActaPapel.nodo(doc));
    }
    // Quién juega en cada mesa. Lo del rival llega cuando los dos la han entregado: antes no sale del intermediario.
    // conLic: solo en la alineación ya entregada; delante de los nuestros y, cuando ya se ve, de los del rival (Jeel, 31/12).
    function juegan(d, n, conLic) {
      const una = (al, equipo, lic) => {
        if (!al) return null;
        const quienes = nombres(d, equipo, al[n - 1]) || ['Sin pareja'];
        return el('p', { class: lic ? 'eq-par eq-con-lic' : 'eq-par' }, el('b', null, nombreEquipo(equipo)), quienes.map((x, i) => el('span', null, lic && al[n - 1] ? `${al[n - 1][i]} · ${x}` : x)));
      };
      return el('div', { class: 'eq-parejas' }, una(d.nuestra, R.equipo, conLic), una(d.suya, d.rival, conLic));
    }
    /* ---------- «por actas»: la hoja de alineaciones ---------- */
    // b.alin, el borrador: por mesa, las licencias puestas; [] o null, nadie (así lo guardaba también la pantalla de antes).
    // Las licencias solo se enseñan en esta hoja, en la alineación ya entregada (suAlineacion) y en el acta. Del rival, nada hasta que se ve su alineación.
    const aEnviar = (al) => al.map((p) => (p && p.length ? p : null));
    function alineacion(d, b) {
      const sitio = new Map(equipos.get(R.equipo).jugadores.map((p, i) => [String(p.lic).replace(/\s+/g, ''), i])), orden = (l) => sitio.get(l) ?? 99;
      const js = [...plantilla(d, R.equipo)].sort((x, y) => orden(x.lic) - orden(y.lic));                    // como en la hoja de papel
      const deLaPlantilla = (al) => MESAS.map((n) => al[n - 1] && al[n - 1].filter((l) => js.some((p) => p.lic === l)));    // quien ya no está deja su hueco
      b.alin = deLaPlantilla(b.alin || d.nuestra || []).map((p) => p || []);
      const x = a.encuentros.find((y) => y.ronda === d.ronda && [y.local, y.visitante].includes(R.equipo)), para = !!D.cola, anterior = R.rondas.filter((y) => y.ronda < d.ronda).pop();
      const donde = (l) => b.alin.findIndex((p) => p.includes(l)) + 1;
      const cuentas = el('ul', { class: 'eq-cuentas', id: 'cuentas', 'aria-label': 'Jugadores en cada mesa' }), voz = el('span', { class: 'solo-lector', 'aria-live': 'polite' });
      const msg = el('p', { id: 'alin-msg', role: 'status', 'aria-live': 'polite' }), confirmar = el('div', { id: 'confirmar-alin', class: 'eq-confirmar', hidden: true });
      const contar = () => poner(cuentas, MESAS.map((n) => { const c = b.alin[n - 1].length; return el('li', { id: 'cuenta-' + n, class: c === 2 ? 'bien' : c ? 'mal' : null }, el('span', null, `${n}ª`), el('b', null, String(c))); }));
      const limpiar = () => { msg.className = ''; msg.textContent = ''; confirmar.hidden = true; };
      function mover(lic, mesa) {
        const antes = donde(lic);
        b.alin = b.alin.map((p, i) => { const r = p.filter((l) => l !== lic); if (i === mesa - 1) r.push(lic); return r.sort((q, r2) => orden(q) - orden(r2)); });
        voz.textContent = [...new Set([antes, mesa])].filter(Boolean).map((n) => `Mesa ${n}: ${b.alin[n - 1].length}.`).join(' ');
        nota = null; limpiar(); contar(); guardar();
      }
      async function repetir() {
        const r = await pedir('equipo', { ronda: anterior.ronda }), y = r.json && r.json.detalle, vieja = r.status === 200 && y && y.alineacion && await A.abrirAlineacion(K, { t, ronda: anterior.ronda, equipo: R.equipo }, y.alineacion.sobre);
        if (!vieja) { nota = { txt: r.status === 200 ? `En la ronda ${anterior.ronda} no entregaste la alineación.` : T.red, mal: true }; return pintar(); }
        b.alin = deLaPlantilla(vieja).map((p) => p || []); nota = null; guardar(); pintar();
      }
      const enviarla = () => encolar({ ronda: d.ronda, alineacion: true });
      function entregar() {
        limpiar();
        const al = aEnviar(b.alin), mal = A.fallosAlineacion(al, js), libres = MESAS.filter((n) => !al[n - 1]);
        if (mal.length) { msg.className = 'nota caja'; msg.textContent = mal.join(' '); return; }
        if (!libres.length) return enviarla();
        poner(confirmar, el('p', null, `${libres.length === 1 ? `La mesa ${libres[0]} queda` : `Las mesas ${lista(libres)} quedan`} sin pareja. ¿La entregas así?`),
          el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'si-entregar', onclick: enviarla }, 'Sí, entregar'), el('button', { type: 'button', class: 'boton sec', id: 'no-entregar', onclick: limpiar }, 'No, seguir cambiando')));
        confirmar.hidden = false; raiz.document.querySelector('#si-entregar').focus();
      }
      contar();
      return el('section', { class: 'envio-bloque eq-envio', id: 'hoja-alineacion', 'aria-labelledby': 't-ronda' }, el('h2', { id: 't-ronda' }, 'Hoja de alineaciones'),
        el('dl', { class: 'eq-hoja-datos' }, el('dt', null, 'Ronda'), el('dd', null, `${d.ronda} · Jornada ${x.jornada}`), el('dt', null, 'Encuentro'), el('dd', null, `${nombreEquipo(x.local)} - ${nombreEquipo(x.visitante)}`), el('dt', null, 'Equipo'), el('dd', null, nombreEquipo(R.equipo))),
        el('p', { class: 'nota' }, 'Elige el número de mesa de cada uno que juegue. El otro equipo no ve tu alineación hasta que entrega la suya.'),
        anterior ? el('button', { type: 'button', class: 'boton sec', id: 'igual-que', disabled: para, onclick: repetir }, 'Igual que en la ronda anterior') : null,
        cuentas, voz,
        el('div', { class: 'eq-hoja-cab', 'aria-hidden': 'true' }, el('span', { class: 'h-num' }, 'Nº'), el('span', { class: 'h-nombre' }, 'Nombre y apellidos'), el('span', { class: 'h-lic' }, 'Nº licencia'), el('span', { class: 'h-mesa' }, 'Nº mesa')),
        el('ol', { class: 'eq-hoja' }, js.map((p, i) => el('li', null, el('span', { class: 'h-num' }, String(i + 1)), el('span', { class: 'h-nombre' }, A.largo(p)), el('span', { class: 'h-lic' }, p.lic),
          el('select', { id: 'mesa-de-' + i, class: 'h-mesa', 'aria-label': `Nº de mesa de ${A.largo(p)}`, disabled: para, onchange: (ev) => mover(p.lic, +ev.target.value) },
            el('option', { value: '' }, ''), MESAS.map((n) => el('option', { value: String(n), selected: donde(p.lic) === n }, String(n))))))),
        msg, confirmar,
        el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton', id: 'entregar', disabled: para, onclick: entregar }, 'Entregar la alineación'),
          d.alineacion ? el('button', { type: 'button', class: 'enlace-chico', id: 'dejar-alineacion', disabled: para, onclick: () => { delete b.alin; editando = false; nota = null; guardar(); pintar(); } }, 'Dejarla como estaba')
            : el('button', { type: 'button', class: 'enlace-chico', id: 'sin-alineacion', disabled: para, onclick: () => { b.sin = true; guardar(); irParte('resultado'); } }, 'Ir al acta sin poner la alineación')));
    }

    const g = guardado.leer();
    if (!g) return pedirLicencia();
    const mal = await entrar(g.c, g.p);
    if (mal === T.red || mal === T.intentos) return poner(app, el('p', { class: 'aviso alerta', role: 'status' }, mal), el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', onclick: () => pantalla({ det, a, t }) }, 'Probar otra vez')));
    if (mal) pedirLicencia(mal);
  }
  raiz.EquiposEnvio = { pantalla };
})(window);
