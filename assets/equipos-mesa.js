/* Los apartados del campeonato por equipos en el panel de envíos (envios.html): cómo se envía y quién, la ronda y sus encuentros, lo que se pega en el Excel y el cierre.
   Lo abre panel.js con el suceso «panel-equipos» y habla solo por su cliente (buzon.js). No se fía del intermediario: abre cada sobre, comprueba su marca y su asiento y cruza las dos actas aquí
   (acta.js). Nada llega al Excel sin que la Mesa lo acepte o lo escriba, y nada se publica desde aquí. Las licencias solo se enseñan en «quién envía» y en las alineaciones (al verlas y al escribirlas). */
(function (raiz) {
  'use strict';
  if (!raiz.document) return;
  const { el, poner, instante } = raiz.TuMesa || {}, A = raiz.Acta, E = raiz.Envios, B = raiz.Buscar;
  const MESAS = [1, 2, 3, 4, 5, 6, 7], LEER_MS = 20000;
  const FORMAS = { mesas: ['Por mesas', 'En la sala. El capitán envía cada mesa cuando acaba, o la envían sus jugadores.'], actas: ['Por actas', 'A distancia. Cada capitán envía el acta de la ronda con las 7 mesas y quién jugó en cada una.'] };
  const caja = () => raiz.document.querySelector('#equipos-panel');
  const licencia = (p) => String(p.lic).replace(/\s+/g, ''), ficha = (p) => `${licencia(p)} · ${A.largo(p)}`;
  // El buscador de la plantilla. Solo cifras (con o sin espacios, barra o guion): en la licencia o en sus 4 últimas. Si no, cada palabra en el nombre o la licencia, en cualquier orden.
  function casa(p, texto) {
    const q = B.normalizar(texto), junto = q.replace(/ /g, ''), lic = B.normalizar(p.lic).replace(/ /g, '');
    if (/^\d+$/.test(junto)) return lic.includes(junto) || E.cuatroCifras(licencia(p)).includes(junto);
    const nombre = B.normalizar(A.largo(p));
    return q.split(' ').every((w) => nombre.includes(w) || lic.includes(w));
  }
  let P = null;                   // el campeonato abierto; null si no hay ninguno por equipos

  async function abrir(ctx) {
    const a = ctx.actual, t = ctx.t, yo = P = { ctx };
    const k = await E.claves(ctx.kEnv), cliente = ctx.cliente;
    const nombre = new Map(a.equipos.map((e) => [e.id, e.nombre])), rondas = [...new Set(a.encuentros.map((x) => x.ronda))].sort((x, y) => x - y);
    const HECHO = ['completo', 'anulado', 'descanso'];
    let n = rondas.find((r) => a.encuentros.some((x) => x.ronda === r && !HECHO.includes(x.estado))) || rondas[rondas.length - 1];   // la ronda que se mira: la primera sin acabar
    let conf = null, quien = null, situacion = null;     // la forma y las entradas registradas; quién envía en cada equipo; el estado del campeonato
    const buscado = new Map(), desplegado = new Set();   // del buscador de cada equipo: lo escrito y si está abierto
    let ronda = null;                                     // { estado, encuentros: [{ grupo, local, visitante, mesas, filas, ... }] }
    let abierto = null;                                   // lo que se está escribiendo: { que, grupo, ... }
    let ocupado = false, nota = null, reloj = null;
    const personas = new Map();                           // sello de persona → jugador publicado
    for (const e of a.equipos) for (const p of e.jugadores) if (p.lic != null) personas.set(await A.selloPersona(k, t, p.lic), p);
    const jornadaDe = (r) => a.encuentros.find((x) => x.ronda === r).jornada;
    const sellos = new Map();
    const asiento = async (equipo, mesa) => { const c = `${equipo}|${mesa}`; if (!sellos.has(c)) sellos.set(c, await A.selloAsiento(k, t, equipo, mesa)); return sellos.get(c); };

    /* ---------- leer ---------- */
    // quien: Map(equipo → { todos, sellos }). Se rehace con lo registrado. «todos» es la casilla de «Por mesas»: el intermediario solo guarda quién puede, así que sale marcada si pueden todos.
    async function leerConf() {
      conf = await cliente.equipos();
      quien = new Map(a.equipos.filter((e) => !e.anulado).map((e) => {
        const suyos = conf.entradas.filter((x) => x.equipo === e.id), envian = suyos.filter((x) => x.envia);
        return [e.id, { todos: suyos.length > 1 && envian.length === suyos.length, sellos: new Set(envian.map((x) => x.sello)) }];
      }));
    }
    async function leerRonda() {
      const pedida = n, r = await cliente.ronda(pedida), lista = [];
      for (const x of A.encuentrosDe(a, pedida)) {
        if (x.estado === 'anulado') continue;
        const filas = [];
        for (const f of r.envios.filter((y) => y.grupo === x.grupo)) {
          const deEquipo = f.lado === 'i' ? x.local : x.visitante, suyo = f.sello === await asiento(deEquipo, f.mesa);
          if (!suyo && f.sello !== await A.selloMesa(k, t, pedida, x.grupo, f.mesa)) continue;                  // ni de un asiento de este encuentro ni de la Mesa: no cuenta
          const c = await A.abrirMesa(k, { t, ronda: pedida, grupo: x.grupo, mesa: f.mesa, sello: f.sello, sobre: f.sobre, marca: f.marca });
          filas.push({ ...f, asiento: suyo, tantos: c && c.tantos, incidencias: c ? c.incidencias : '' });
        }
        const web = MESAS.map((m) => { const y = x.mesas.find((z) => z.mesa === m); return y && y.ganador && A.resultado(y.tantos) ? y.tantos : null; });
        lista.push({ ...x, filas, mesas: A.cruzar(filas), web });
      }
      // Las alineaciones de la ronda, abiertas: equipo → { parejas (null si el sobre no vale), version, hora, quien }
      const alin = new Map(), js = A.plantillas(a, jornadaDe(pedida));
      for (const y of r.alineaciones) { const p = await A.abrirAlineacion(k, { t, ronda: pedida, equipo: y.equipo }, y.sobre); alin.set(y.equipo, { parejas: p, sobre: y.sobre, version: y.version, hora: y.hora, quien: y.quien, fallos: p ? A.fallosAlineacion(p, js.get(y.equipo) || []) : ['No se puede leer.'] }); }
      if (P !== yo || pedida !== n) return;
      ronda = { estado: r.estado, encuentros: lista, alineaciones: [...alin] };
    }
    const leerSituacion = async () => { try { situacion = await cliente.estadoCampeonato(); } catch (e) { situacion = null; } };

    // Una cosa a la vez. Lo que falle se dice; si alguien cambió algo mientras tanto, se vuelve a leer.
    async function hacer(fn, bien, donde = 'ronda') {
      if (ocupado || P !== yo) return;
      ocupado = true; nota = null; pintar();
      try { const r = await fn(); if (r !== false && bien) nota = { txt: typeof bien === 'function' ? bien(r) : bien, donde }; } catch (e) {
        nota = { txt: e.estado === 409 && e.error === 'cambiado' ? 'Alguien ha cambiado algo mientras lo mirabas. No se ha tocado nada: mira cómo está ahora.' : e.message, mal: true, donde };
        try { await leerRonda(); } catch (x) { /* se queda lo que había */ }
      }
      ocupado = false;
      if (P === yo) pintar();
    }
    function vigilar() {
      raiz.clearTimeout(reloj);
      reloj = raiz.setTimeout(async () => {
        if (P !== yo) return;
        if (!ocupado && !abierto && !raiz.document.hidden && ronda && ronda.estado === 'abierta') { try { const antes = JSON.stringify(ronda); await leerRonda(); if (P === yo && !ocupado && !abierto && JSON.stringify(ronda) !== antes) pintar(); } catch (e) { /* a la siguiente */ } }
        if (P === yo) vigilar();
      }, LEER_MS);
    }

    /* ---------- quién envía ---------- */
    const forma = () => conf.forma;
    const todos = (q) => q.todos && forma() === 'mesas';
    const envia = (equipo, sello) => { const q = quien.get(equipo); return !!q && (todos(q) || q.sellos.has(sello)); };
    const sinNadie = (js) => [...quien].filter(([id, q]) => !todos(q) && !js.some((x) => x.pareja === id && x.puesto === 1)).map(([id]) => nombre.get(id));
    // Los elegidos que en la jornada de esta ronda ya no están en la plantilla de su equipo: [[equipo, sello]]
    const fuera = () => [...quien].flatMap(([id, q]) => (todos(q) ? [] : [...q.sellos].filter((s) => !delEquipo(id).some((p) => p.sello === s)).map((s) => [id, s])));
    const quienEs = (sello) => (personas.has(sello) ? A.largo(personas.get(sello)) : 'alguien que ya no está en ninguna plantilla');
    const losDeFuera = () => fuera().map(([id, s]) => `${quienEs(s)} (${nombre.get(id)})`).join(', ');
    const lista = () => A.entradas(k, t, a, jornadaDe(n), envia);
    // Las plantillas pueden cambiar de una jornada a otra (cedidos): al abrir una ronda se registra lo que toca en su jornada.
    const distinta = (js) => js.length !== conf.entradas.length || js.some((x) => !conf.entradas.some((y) => y.sello === x.sello && y.equipo === x.pareja && y.envia === (x.puesto === 1)));
    async function registrar() { const js = await lista(); await cliente.subirLicencias(js); await leerConf(); return js; }

    async function abrirRonda() {
      if (!forma()) throw new Error('Elige primero cómo se envía, en el apartado 3.');
      const js = await lista(), falta = sinNadie(js), idos = losDeFuera();
      const avisos = [idos && `Ya no están en la plantilla de su equipo en la jornada ${jornadaDe(n)} y no podrán enviar por él: ${idos}.`,
        falta.length && `Todavía no has elegido quién envía en: ${falta.join(', ')}. Esos equipos no podrán enviar.`].filter(Boolean);
      if (avisos.length && !(await ctx.confirmar(`${avisos.join(' ')} ¿Abro la ronda ${n} de todas formas?`, '', 'Sí, abrir'))) return false;
      if (distinta(js)) await registrar();
      const encuentros = [];
      for (const x of A.encuentrosDe(a, n)) if (x.estado !== 'anulado') encuentros.push({ grupo: x.grupo, local: x.local, visitante: x.visitante, i: await Promise.all(MESAS.map((m) => asiento(x.local, m))), d: await Promise.all(MESAS.map((m) => asiento(x.visitante, m))) });
      if (!encuentros.length) throw new Error('En esta ronda no hay ningún encuentro que jugar.');
      await cliente.abrirRonda(n, encuentros); await leerRonda(); await leerSituacion();
    }
    async function cerrar(si) {
      if (si) {
        const mesas = ronda.encuentros.flatMap((x) => x.mesas), quedan = mesas.filter((m) => !A.decidida(m)).length;
        if (!(await ctx.confirmar(`Vas a cerrar la ronda ${n}: los equipos ya no podrán enviar ni corregir nada.${quedan ? ` Quedan ${quedan} mesas sin aceptar; podrás seguir aceptándolas y escribiéndolas tú.` : ''} Se puede reabrir después con «Reabrir la ronda».`, '', 'Sí, seguir'))) return false;
        if (!(await ctx.confirmar(`Última comprobación: se cierra la ronda ${n}. Podrás reabrirla.`, '', 'Sí, cerrar la ronda'))) return false;
      }
      await cliente.cerrarJornada(n, si); await leerRonda(); await leerSituacion();
    }

    /* ---------- decidir ---------- */
    const poner1 = (x, f, estado, motivo) => cliente.estado(n, { grupo: x.grupo, mesa: f.mesa, sello: f.sello, estado, visto: f.version, ...(motivo ? { motivo } : {}) });
    // Las que coinciden: se aceptan los dos envíos, cada uno con la versión que se ha visto.
    async function aceptar(encuentros) {
      const pasos = encuentros.flatMap((x) => x.mesas.filter((m) => m.como === 'coincide').flatMap((m) => [m.local, m.visitante].map((f) => [x, f])));
      // De cuatro en cuatro. Si una falla, las demás ya están hechas: se vuelve a leer y se ve.
      const cola = pasos.slice(), malas = [];
      await Promise.all([1, 2, 3, 4].map(async () => { while (cola.length) { const [x, f] = cola.shift(); try { await poner1(x, f, 'aceptado'); } catch (e) { malas.push(e); } } }));
      await leerRonda();
      if (malas.length) throw malas[0];
    }
    const vale = async (x, f) => { await poner1(x, f, 'aceptado'); abierto = null; await leerRonda(); };
    const suelta = async (x, m) => {      // deshacer: lo escrito por la Mesa se quita; lo aceptado vuelve a como estaba
      if (m.escrita) await poner1(x, m.escrita, 'descartado');
      else for (const f of [m.local, m.visitante]) if (f && f.estado === 'aceptado') await poner1(x, f, 'revision');
      abierto = null; await leerRonda();
    };
    async function escribir(x, valores) {   // valores: { mesa: [local, visitante] en texto }
      const filas = [];
      for (const m of MESAS) {
        const v = valores[m] || ['', ''], [l, d] = v.map((s) => String(s).trim());
        if (!l && !d) continue;
        const tantos = /^\d{1,3}$/.test(l) && /^\d{1,3}$/.test(d) ? [+l, +d] : null;
        if (!A.resultado(tantos)) throw new Error(`Mesa ${m}: escribe los tantos de los dos, de 0 a ${A.META} y sin empate.`);
        const s = await A.selloMesa(k, t, n, x.grupo, m), previa = x.filas.find((f) => f.sello === s);
        filas.push({ ...await A.fila(k, { t, ronda: n, grupo: x.grupo, mesa: m, sello: s, version: previa ? previa.version : 0, tantos }), sello: s });
      }
      if (!filas.length) throw new Error('No has escrito ninguna mesa.');
      await cliente.escribirActa(n, x.grupo, filas); abierto = null; await leerRonda();
    }
    // La alineación de un equipo, escrita aquí (el capitán la ha mandado en papel o por foto). valores: 7 × [jugador, jugador], por su número en la plantilla
    async function alinear(equipo, valores) {
      const js = delEquipo(equipo), parejas = valores.map((p) => { const l = p.filter((i) => i !== '').map((i) => js[+i].lic); return l.length ? l : null; }), mal = A.fallosAlineacion(parejas, js);
      if (mal.length) throw new Error(mal.join(' '));
      const previa = alineacionDe(equipo);
      await cliente.escribirAlineacion(n, equipo, previa ? previa.version : 0, await A.sobreAlineacion(k, { t, ronda: n, equipo }, parejas));
      abierto = null; await leerRonda();
    }
    // Aceptar es guardar como de la Mesa la misma alineación que se está viendo (con su versión): así el equipo ya no la puede cambiar. Si la ha cambiado entretanto, no se acepta.
    async function aceptarAlineacion(equipo, al) {
      try { await cliente.escribirAlineacion(n, equipo, al.version, al.sobre); } catch (e) {
        if (e.estado === 409 && e.error === 'cambiado') throw new Error(`${nombre.get(equipo)} ha cambiado su alineación mientras la mirabas. No se ha aceptado: mira la nueva.`);
        throw e;
      }
      await leerRonda();
    }
    // La que vale para el Excel: aceptada (o escrita) por la Mesa y sin fallos
    const aceptada = (al) => !!al && al.quien === null && !al.fallos.length;
    function copiarAlineacion(x, equipo, id, donde) {
      const c = A.pegarAlineacion(x.grupo, equipo === x.local ? 'local' : 'visitante', alineacionDe(equipo).parejas);
      return [el('p', null, `Alineación de ${nombre.get(equipo)}: hoja A.${n}, celda `, el('span', { class: 'eqm-celda' }, c.celda), '. Pegar valores.'),
        el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', id, disabled: ocupado, 'aria-label': `Copiar la alineación de ${nombre.get(equipo)}`, onclick: () => copiar(c.texto, `pégalo en la hoja A.${n}, celda ${c.celda}, con «Pegar valores».`, donde) }, 'Copiar'))];
    }
    async function anular(x, lado) {
      const equipo = nombre.get(lado === 'i' ? x.local : x.visitante), suyas = x.filas.filter((f) => f.asiento && f.lado === lado && f.estado !== 'descartado');
      if (!(await ctx.confirmar(`Vas a anular lo que ha enviado ${equipo} (${suyas.length === 1 ? '1 mesa' : suyas.length + ' mesas'}), porque lo mandó otra persona en su nombre. ${equipo} podrá volver a enviarlo.`, '', 'Sí, anular'))) return false;
      for (const f of suyas) await poner1(x, f, 'descartado', 'suplantado');
      await leerRonda();
    }

    /* ---------- pintar ---------- */
    const boton = (txt, fn, op = {}) => el('button', { type: 'button', class: op.clase || 'boton sec', id: op.id, disabled: ocupado || op.off, onclick: fn }, txt);
    const enlace = (txt, fn, id) => boton(txt, fn, { clase: 'enlace-chico', id });
    const paso = (id, titulo, ...dentro) => el('section', { class: 'paso', id, 'aria-labelledby': id + '-t' }, el('h2', { id: id + '-t' }, titulo), ...dentro);
    const mesasDe = (c) => `${c} ${c === 1 ? 'mesa' : 'mesas'}`;
    function pintar() {
      if (P !== yo) return;
      caja().hidden = false;
      const foco = raiz.document.activeElement, id = foco && caja().contains(foco) ? foco.id : '', sel = id && foco.selectionStart;
      poner(caja(), pasoForma(), pasoRonda(), pasoExcel(), pasoCierre());
      const otra = id && raiz.document.getElementById(id);
      if (!otra) return;
      otra.focus({ preventScroll: true });
      if (typeof sel === 'number') otra.setSelectionRange(sel, sel);
    }

    // Quién envía en un equipo: los elegidos con «Quitar» y, plegada, su plantilla con buscador. Marcar no repinta el panel: el foco no se mueve.
    function quienDe(id, jugadores) {
      const q = quien.get(id), equipo = nombre.get(id), casilla = todos(q), para = ocupado || casilla;
      const elegidos = el('ul', { class: 'eqm-elegidos', id: 'elegidos-' + id, 'aria-label': 'Envían en ' + equipo }), resumen = el('p', { class: 'nota', id: 'resumen-' + id, role: 'status' });
      const marcas = jugadores.map((p, i) => el('input', { type: 'checkbox', id: `envia-${id}-${i}`, checked: casilla || q.sellos.has(p.sello), disabled: para, onchange: (ev) => cambiar(p.sello, ev.target.checked) }));
      const renglones = jugadores.map((p, i) => el('li', null, marcas[i], el('label', { for: `envia-${id}-${i}` }, ficha(p))));
      function cambiar(sello, si) {
        if (si) q.sellos.add(sello); else q.sellos.delete(sello);
        q.todos = false; repasar();
      }
      function quitar(sello, k) {
        const i = jugadores.findIndex((p) => p.sello === sello);
        if (i >= 0) marcas[i].checked = false;
        cambiar(sello, false);
        const botones = elegidos.querySelectorAll('button');
        (botones[Math.min(k, botones.length - 1)] || raiz.document.querySelector(`#plantilla-${id} > summary`)).focus();
      }
      function repasar() {
        const enPlantilla = jugadores.filter((p) => q.sellos.has(p.sello)), idos = [...q.sellos].filter((s) => !jugadores.some((p) => p.sello === s));
        let k = 0;
        const uno = (sello, texto, mal) => { const i = k++; return el('li', { class: mal ? 'malo' : null }, el('span', null, texto), el('button', { type: 'button', class: 'enlace-chico', id: `quitar-${id}-${i}`, disabled: ocupado, 'aria-label': `Quitar a ${texto} de ${equipo}`, onclick: () => quitar(sello, i) }, 'Quitar')); };
        poner(elegidos, casilla ? [] : [enPlantilla.map((p) => uno(p.sello, ficha(p))),
          idos.map((s) => uno(s, `${personas.has(s) ? ficha(personas.get(s)) : quienEs(s)}: no está en la plantilla de la jornada ${jornadaDe(n)} y no podrá enviar`, true))]);
        resumen.textContent = casilla ? `Pueden enviar los ${jugadores.length} de la plantilla.` : !q.sellos.size ? 'Todavía no has elegido a nadie.'
          : forma() === 'mesas' && jugadores.length > 1 && enPlantilla.length === jugadores.length ? 'Has elegido a toda la plantilla. Al guardar quedará marcada la casilla de abajo: a cada uno se le preguntará en qué mesa juega, y también podrá enviar quien se añada después.' : '';
      }
      const nada = el('p', { class: 'nota', id: 'nada-' + id, role: 'status' });
      function filtrar(texto) {
        buscado.set(id, texto);
        renglones.forEach((li, i) => { li.hidden = !!texto.trim() && !casa(jugadores[i], texto); });
        nada.textContent = renglones.every((li) => li.hidden) ? `No encuentro a nadie con «${texto.trim()}».` : '';
      }
      repasar();
      filtrar(buscado.get(id) || '');
      return el('li', { id: 'quien-' + id }, el('fieldset', { class: 'eqm-quien' }, el('legend', null, equipo), elegidos, resumen,
        el('details', { id: 'plantilla-' + id, open: desplegado.has(id), ontoggle: (ev) => { desplegado[ev.target.open ? 'add' : 'delete'](id); } },
          el('summary', { id: 'abrir-plantilla-' + id }, `Buscar y elegir (${jugadores.length} en la plantilla)`),
          el('label', { for: 'busca-' + id }, 'Licencia o nombre', el('span', { class: 'solo-lector' }, ' en ' + equipo)),
          el('input', { type: 'search', id: 'busca-' + id, class: 'campo-panel', autocomplete: 'off', value: buscado.get(id) || '', disabled: casilla, oninput: (ev) => filtrar(ev.target.value) }),
          nada, el('ul', { class: 'eqm-plantilla', id: 'lista-' + id }, renglones)),
        forma() === 'mesas' ? el('p', { class: 'opcion-chica' }, el('input', { type: 'checkbox', id: 'todos-' + id, checked: q.todos, disabled: ocupado, onchange: (ev) => {
          q.todos = ev.target.checked;
          // Venía de «pueden todos»: al desmarcar no quedan elegidos uno a uno, se empieza de cero.
          if (!q.todos && jugadores.every((p) => q.sellos.has(p.sello))) q.sellos.clear();
          pintar();
        } }), el('label', { for: 'todos-' + id }, 'En este equipo envían los jugadores de cada mesa')) : null));
    }

    function pasoForma() {
      const js = [...A.plantillas(a, jornadaDe(n))].filter(([id]) => quien.has(id));
      return paso('eqm-forma', '3. Cómo se envía y quién',
        el('fieldset', { class: 'eqm-opciones' }, el('legend', { class: 'solo-lector' }, 'Forma de envío'), Object.entries(FORMAS).map(([f, [titulo, txt]]) => el('label', { for: 'forma-' + f },
          el('input', { type: 'radio', name: 'forma', id: 'forma-' + f, checked: forma() === f, disabled: ocupado, onchange: () => hacer(async () => { conf.forma = (await cliente.ponerForma(f)).forma; }, `Se envía ${titulo.toLowerCase()}.`, 'forma') }), el('b', null, titulo), el('span', null, txt)))),
        !forma() ? null : [el('p', { class: 'nota' }, 'Puedes elegir a una o a varias personas de cada equipo: el capitán o quien él diga. Tienen que estar en la plantilla con su licencia y entran con las 4 últimas cifras. Si envían dos del mismo equipo, de cada mesa cuenta lo último que ha llegado. Cuando una mesa ya coincide con la del otro equipo, o la has aceptado o escrito tú, el resultado ya no se cambia desde el móvil.'),
          el('ul', { class: 'eqm-equipos' }, js.map(([id, jugadores]) => quienDe(id, jugadores))),
          el('div', { class: 'acciones' }, boton('Guardar quién envía', () => {
            const idos = losDeFuera();
            return hacer(registrar, (l) => { const f = sinNadie(l); return `Guardado.${idos ? ` Se ha quitado a quien ya no está en la plantilla: ${idos}.` : ''} ${f.length ? `Falta elegir quién envía en: ${f.join(', ')}.` : 'Ya pueden entrar con las 4 últimas cifras de su licencia.'}`; }, 'forma');
          }, { clase: 'boton', id: 'eqm-guardar' }))],
        aviso('forma'));
    }
    const aviso = (donde) => nota && nota.donde === donde && el('p', { class: nota.mal ? 'malo' : 'nota caja', role: 'status', id: 'eqm-nota' }, nota.txt);

    const SITUACION = { sin_abrir: 'Todavía no está abierta.', abierta: 'Abierta: los equipos pueden enviar. Esto se actualiza solo.', cerrada: 'Cerrada: los equipos ya no pueden enviar.' };
    function pasoRonda() {
      const sel = el('select', { id: 'eqm-ronda', class: 'campo-panel', disabled: ocupado, onchange: (ev) => { n = +ev.target.value; abierto = null; ronda = null; hacer(leerRonda); } }, rondas.map((r) => el('option', { value: String(r), selected: r === n }, `Ronda ${r} · jornada ${jornadaDe(r)}`)));
      const cab = [el('label', { for: 'eqm-ronda' }, 'Ronda'), sel];
      if (!ronda) return paso('eqm-rondas', '4. La ronda', cab, el('p', { role: 'status' }, 'Leyendo…'), aviso('ronda'));
      const coinciden = ronda.encuentros.reduce((s, x) => s + x.mesas.filter((m) => m.como === 'coincide').length, 0), e = ronda.estado;
      return paso('eqm-rondas', '4. La ronda', cab, el('p', { id: 'eqm-situacion' }, SITUACION[e]), aviso('ronda'),
        el('div', { class: 'acciones' },
          e === 'sin_abrir' ? boton(`Abrir la ronda ${n}`, () => hacer(abrirRonda, `Ronda ${n} abierta.`), { clase: 'boton', id: 'eqm-abrir' }) : null,
          coinciden ? boton(`Aceptar las ${coinciden} que coinciden`, () => hacer(() => aceptar(ronda.encuentros), 'Aceptadas.'), { clase: 'boton', id: 'eqm-aceptar' }) : null,
          e === 'abierta' ? boton('Cerrar la ronda', () => hacer(() => cerrar(true), `Ronda ${n} cerrada.`), { id: 'eqm-cerrar' }) : null,
          e === 'cerrada' ? boton('Reabrir la ronda', () => hacer(() => cerrar(false), `Ronda ${n} abierta otra vez.`), { id: 'eqm-reabrir' }) : null,
          e === 'sin_abrir' ? null : boton('Actualizar', () => hacer(leerRonda), { id: 'eqm-leer' })),
        e === 'sin_abrir' ? null : ronda.encuentros.map(encuentro));
    }

    const delEquipo = (id) => A.plantillas(a, jornadaDe(n)).get(id) || [];
    const alineacionDe = (id) => (ronda.alineaciones.find(([e]) => e === id) || [])[1] || null;
    function alineaciones(x, mio) {
      if (forma() !== 'actas') return null;
      return [x.local, x.visitante].map((id) => {
        const al = alineacionDe(id), abierta = mio && mio.equipo === id ? mio.que : null, js = delEquipo(id);
        const nombreDe = (l) => { const p = js.find((y) => y.lic === l); return p ? ficha(p) : '(no está en la plantilla)'; };
        const abre = (que) => () => { abierto = { que, grupo: x.grupo, equipo: id, valores: MESAS.map((m) => [0, 1].map((i) => { const l = al && al.parejas && al.parejas[m - 1] && al.parejas[m - 1][i], s = l ? js.findIndex((y) => y.lic === l) : -1; return s < 0 ? '' : String(s); })) }; nota = null; pintar(); };
        return el('div', { class: 'eqm-alin', id: `alin-${id}` }, el('p', { class: 'nota' }, `Alineación de ${nombre.get(id)}: `, !al ? 'falta. ' : `${al.quien ? 'entregada' : 'aceptada por la Mesa de Control Informático'}, ${instante(new Date(al.hora).toISOString())}. `,
          al && !abierta ? enlace('Ver', abre('ver'), 'ver-alin-' + id) : null, ' ', abierta === 'alinear' ? null : enlace(al ? 'Corregir' : 'Escribir', abre('alinear'), 'alinear-' + id)),
          al && al.fallos.length ? el('p', { class: 'malo' }, al.fallos.join(' ')) : null,
          al && al.quien !== null && !al.fallos.length ? el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', id: 'aceptar-alin-' + id, disabled: ocupado, 'aria-label': 'Aceptar la alineación de ' + nombre.get(id), onclick: () => hacer(() => aceptarAlineacion(id, al), `Alineación de ${nombre.get(id)} aceptada: el equipo ya no la puede cambiar.`) }, 'Aceptar')) : null,
          aceptada(al) ? copiarAlineacion(x, id, 'copiar-alin-' + id, 'ronda') : null,
          al && (abierta || al.fallos.length) ? el('p', { class: 'nota' }, 'Una alineación falsa o que no se puede leer no se anula: escribe la buena con «Corregir» y la sustituye. Antes, habla con los dos capitanes.') : null,
          abierta === 'ver' && al && al.parejas ? el('ol', { class: 'eqm-ver' }, al.parejas.map((p) => el('li', null, p ? p.map(nombreDe).join(' y ') : 'Sin pareja'))) : null,
          abierta === 'alinear' ? el('form', { id: 'eqm-alinear', novalidate: true, onsubmit: (ev) => { ev.preventDefault(); const v = abierto.valores; hacer(() => alinear(id, v), 'Alineación guardada.'); } },
            MESAS.map((m) => el('div', { class: 'eqm-dos eqm-par' }, el('span', { class: 'eqm-num' }, String(m)), el('div', null, [0, 1].map((i) => elector(m, i, mio.valores[m - 1], js))))),
            el('p', { class: 'nota' }, 'Si no hay pareja, deja la mesa en blanco. Lo que guardes aquí ya no lo cambia el capitán.'),
            el('div', { class: 'acciones' }, el('button', { type: 'submit', class: 'boton', disabled: ocupado }, 'Guardar la alineación'), boton('Dejarlo', () => { abierto = null; nota = null; pintar(); }))) : null);
      });
    }
    // Un jugador de una mesa. El desplegable cerrado recorta un nombre largo: en el móvil, el elegido va entero debajo.
    function elector(m, i, valores, js) {
      const entero = () => (valores[i] === '' ? '' : ficha(js[+valores[i]]));
      const debajo = el('span', { class: 'eqm-elegido', id: `al-${m}-${i}-elegido` }, entero());
      return [el('select', { class: 'campo-panel', id: `al-${m}-${i}`, 'aria-label': `Mesa ${m}, jugador ${i + 1}`, disabled: ocupado, onchange: (ev) => { valores[i] = ev.target.value; debajo.textContent = entero(); } },
        el('option', { value: '' }, '—'), js.map((p, j) => el('option', { value: String(j), selected: valores[i] === String(j) }, ficha(p)))), debajo];
    }
    const guion = (tt) => (tt ? tt.join(' – ') : '');
    function encuentro(x) {
      const L = nombre.get(x.local), V = nombre.get(x.visitante), r = A.resumen(x.mesas.map((m) => m.tantos)), coinciden = x.mesas.filter((m) => m.como === 'coincide').length;
      const de = (lado) => x.filas.filter((f) => f.asiento && f.lado === lado && f.estado !== 'descartado').sort((p, q) => q.hora - p.hora)[0];
      const envio = (lado, eq) => { const f = de(lado); return f ? el('p', { class: 'nota' }, `${eq}: ha enviado ${personas.has(f.quien) ? A.largo(personas.get(f.quien)) : 'alguien que ya no está en la plantilla'}, ${instante(new Date(f.hora).toISOString())}. `, enlace('Anular', () => hacer(() => anular(x, lado), 'Anulado.'), `anular-${x.grupo}-${lado}`)) : el('p', { class: 'nota' }, `${eq}: no ha enviado nada.`); };
      const inc = [['i', L], ['d', V]].map(([lado, eq]) => { const f = x.filas.find((y) => y.asiento && y.lado === lado && y.mesa === '7' && y.estado !== 'descartado'); return f && f.incidencias ? el('p', { class: 'nota caja' }, el('b', null, `Incidencias de ${eq}: `), f.incidencias) : null; });
      const mio = abierto && abierto.grupo === x.grupo ? abierto : null;
      return el('article', { class: 'eqm-enc', id: 'enc-' + x.grupo }, el('h3', null, `${L} ${r.mesas ? r.partidas[0] + ' – ' + r.partidas[1] : '–'} ${V}`), alineaciones(x, mio), envio('i', L), envio('d', V), inc,
        el('ol', { class: 'eqm-mesas' }, x.mesas.map((m) => fila(x, m, L, V, mio))),
        el('div', { class: 'acciones' }, coinciden ? boton(coinciden === 7 ? 'Aceptar las 7' : `Aceptar las ${coinciden} que coinciden`, () => hacer(() => aceptar([x]), 'Aceptadas.'), { id: 'aceptar-' + x.grupo }) : null,
          mio && mio.que === 'acta' ? null : boton('Escribir el acta', () => { abierto = { que: 'acta', grupo: x.grupo, valores: Object.fromEntries(x.mesas.map((m) => [m.mesa, m.tantos ? m.tantos.map(String) : ['', '']])) }; nota = null; pintar(); }, { id: 'escribir-' + x.grupo })),
        mio && mio.que === 'acta' ? formulario(x, MESAS, L, V) : null);
    }
    const COMO = { nada: 'Nadie ha enviado.', coincide: 'Coinciden.', aceptada: 'Aceptada.', escrita: 'Escrita por la Mesa.', ilegible: 'Hay un envío que no se puede leer.' };
    function fila(x, m, L, V, mio) {
      const uno = m.local || m.visitante, clase = { coincide: 'bien', aceptada: 'bien', escrita: 'bien', distinta: 'mal', ilegible: 'mal' }[m.como] || '';
      const txt = m.como === 'distinta' ? `${L}: ${guion(m.local.tantos)}. ${V}: ${guion(m.visitante.tantos)}.` : m.como === 'falta' ? `Solo ${m.local ? L : V}.` : COMO[m.como];
      const tantos = m.tantos || (m.como === 'falta' ? uno.tantos : null), abierta = mio && mio.que === 'mesa' && mio.mesa === m.mesa;
      const otra = m.tantos && [m.local, m.visitante].some((f) => f && f.tantos && A.decidida(m) && String(f.tantos) !== String(m.tantos));
      return el('li', { class: clase, id: `m-${x.grupo}-${m.mesa}` }, el('span', { class: 'eqm-num' }, String(m.mesa)), el('span', { class: 'eqm-tantos' }, m.como === 'distinta' ? '≠' : guion(tantos) || '—'),
        el('span', { class: 'eqm-como' }, el('span', null, txt + (otra ? ' Un equipo envió otra cosa.' : '')), abierta ? null : enlace(A.decidida(m) || m.como === 'coincide' ? 'Cambiar' : 'Decidir', () => { abierto = { que: 'mesa', grupo: x.grupo, mesa: m.mesa, valores: { [m.mesa]: tantos ? tantos.map(String) : ['', ''] } }; nota = null; pintar(); }, `decidir-${x.grupo}-${m.mesa}`)),
        abierta ? el('div', { class: 'eqm-decidir' },
          el('div', { class: 'acciones' },
            [[m.local, L], [m.visitante, V]].map(([f, eq]) => (f && f.tantos && f.estado !== 'aceptado' && !m.escrita && m.como !== 'coincide' ? boton(`Vale lo de ${eq}: ${guion(f.tantos)}`, () => hacer(() => vale(x, f), `Mesa ${m.mesa} aceptada.`)) : null)),
            A.decidida(m) ? boton(m.escrita ? 'Quitar lo escrito' : 'Deshacer', () => hacer(() => suelta(x, m), 'Hecho.')) : null),
          formulario(x, [m.mesa], L, V)) : null);
    }
    // Escribir una mesa, o las 7: tantos del local y del visitante, como en el acta de papel
    function formulario(x, cuales, L, V) {
      const v = abierto.valores;
      return el('form', { novalidate: true, id: 'eqm-form', onsubmit: (ev) => { ev.preventDefault(); hacer(() => escribir(x, v), 'Escrito y aceptado.'); } },
        el('div', { class: 'eqm-dos' }, el('span', null), el('span', { class: 'eqm-cab' }, L), el('span', { class: 'eqm-cab' }, V)),
        cuales.map((m) => el('div', { class: 'eqm-dos' }, el('span', { class: 'eqm-num' }, String(m)), [0, 1].map((i) => el('input', { type: 'text', inputmode: 'numeric', maxlength: '3', autocomplete: 'off', class: 'campo-panel', id: `t-${m}-${i}`, 'aria-label': `Mesa ${m}, tantos de ${i ? V : L}`, value: (v[m] || ['', ''])[i], disabled: ocupado, oninput: (ev) => { v[m] = v[m] || ['', '']; v[m][i] = ev.target.value; } })))),
        el('p', { class: 'nota' }, `Si faltó una pareja: ${A.AUSENCIA} para la que está y 0 para la otra.`),
        el('div', { class: 'acciones' }, el('button', { type: 'submit', class: 'boton', disabled: ocupado }, 'Guardar como bueno'), boton('Dejarlo', () => { abierto = null; nota = null; pintar(); })));
    }

    /* ---------- Excel ---------- */
    async function copiar(texto, que, donde = 'excel') {
      try { await raiz.navigator.clipboard.writeText(texto); nota = { txt: `Copiado: ${que}`, donde }; } catch (e) { nota = { txt: 'Este navegador no me deja copiar.', mal: true, donde }; }
      pintar();
    }
    function pasoExcel() {
      const items = (ronda ? ronda.encuentros : []).map((x) => {
        const suyos = x.mesas.map((m) => (A.decidida(m) ? m.tantos : null)), L = nombre.get(x.local), V = nombre.get(x.visitante);
        // Lo que ya está en la web salió del Excel: manda, para no pisar una corrección hecha allí.
        const pega = suyos.map((s, i) => x.web[i] || s), choca = MESAS.filter((m) => suyos[m - 1] && x.web[m - 1] && String(suyos[m - 1]) !== String(x.web[m - 1]));
        const nuevas = suyos.filter((s, i) => s && !x.web[i]).length, trozos = nuevas ? A.pegarTantos(x.grupo, pega) : [];
        // Las alineaciones aceptadas. Las licencias van al portapapeles; en la pantalla no salen.
        const alineadas = forma() === 'actas' ? [x.local, x.visitante].filter((id) => aceptada(alineacionDe(id))) : [];
        if (!suyos.some(Boolean) && !alineadas.length) return null;
        return el('li', { id: 'excel-' + x.grupo }, el('p', null, el('b', null, `${L} – ${V}`)),
          choca.length ? el('p', { class: 'malo' }, `La web tiene otro resultado en ${choca.length === 1 ? 'la mesa ' + choca[0] : 'las mesas ' + choca.join(', ')}. Se copia el de la web. Si está mal, corrígelo en el Excel.`) : null,
          trozos.map((z) => { const que = z.desde === z.hasta ? `la mesa ${z.desde}` : `las mesas ${z.desde} a ${z.hasta}`; return el('div', null, el('p', null, `Tantos de ${que}, en la celda `, el('span', { class: 'eqm-celda' }, z.celda)), el('div', { class: 'acciones' }, boton('Copiar los tantos', () => copiar(z.texto, `pégalo en la hoja R.${n}, celda ${z.celda}.`), { id: 'copiar-' + z.celda }))); }),
          [[0, V], [1, L]].map(([g, eq]) => (suyos.every((y) => y && y[g] === A.AUSENCIA && y[1 - g] === 0) ? el('p', { class: 'nota caja' }, `7 a 0 sin jugar. Si ${eq} no llegaba a 4 parejas, marca SÍ en su «no presentado», en la cabecera del encuentro.`) : null)),
          alineadas.map((id) => el('div', null, copiarAlineacion(x, id, 'excel-alin-' + id, 'excel'))),
          nuevas || !suyos.some(Boolean) ? null : el('p', { class: 'nota' }, 'Los tantos ya están en la web.'),
          suyos.filter(Boolean).length < 7 && nuevas ? el('p', { class: 'nota' }, `Por aceptar: ${mesasDe(7 - suyos.filter(Boolean).length)}.`) : null);
      }).filter(Boolean);
      return paso('eqm-excel', '5. Para el Excel', el('p', { class: 'nota' }, `Los tantos van a la hoja R.${n}${forma() === 'actas' ? ` y cada alineación aceptada, a la hoja A.${n} (hace falta el Excel de equipos del 28/12 o posterior)` : ''}. Copia, haz clic en la celda que se dice y pega solo los valores. De los tantos, aquí solo sale lo que has aceptado o escrito tú.`),
        items.length ? el('ul', { class: 'eqm-excel' }, items) : el('p', null, 'Todavía no hay nada que copiar en esta ronda.'), aviso('excel'));
    }

    /* ---------- cerrar el campeonato ---------- */
    function pasoCierre() {
      const s = situacion, txt = !s ? 'No sé si el campeonato está abierto o cerrado en el intermediario.' : !s.creado ? 'Este campeonato todavía no existe en el intermediario.' : s.cerrado ? 'El campeonato está cerrado. Lo enviado se borra a los 60 días del cierre.' : 'El campeonato está abierto.';
      return paso('eqm-cierre', '6. Cerrar el campeonato', el('p', { id: 'eqm-campeonato' }, txt), el('p', { class: 'nota' }, 'Es lo último que se hace. A los 60 días se borra lo que enviaron los equipos. La web no cambia.'),
        el('div', { class: 'acciones' },
          !s || (s.creado && !s.cerrado) ? boton('Cerrar el campeonato…', () => hacer(async () => {
            if (!(await ctx.confirmar('Vas a cerrar el campeonato entero: nadie podrá enviar en ninguna ronda y, a los 60 días, se borra lo enviado. Se puede reabrir antes de esos 60 días.', '', 'Sí, seguir'))) return false;
            if (!(await ctx.confirmar('Última comprobación: se cierra el campeonato entero, no solo la ronda.', 'CERRAR', 'Sí, cerrar el campeonato'))) return false;
            await cliente.cerrarCampeonato(true); await leerSituacion(); await leerRonda();
          }, 'Campeonato cerrado.', 'cierre'), { id: 'eqm-cerrar-todo' }) : null,
          !s || s.cerrado ? boton('Reabrir el campeonato…', () => hacer(async () => {
            if (!(await ctx.confirmar('Vas a reabrir el campeonato: lo enviado ya no se borra. Las rondas siguen cerradas; reabre la que haga falta.', '', 'Sí, reabrir'))) return false;
            await cliente.cerrarCampeonato(false); await leerSituacion();
          }, 'Campeonato abierto otra vez.', 'cierre'), { id: 'eqm-reabrir-todo' }) : null), aviso('cierre'));
    }

    // Los jugadores de la lista de «quién envía» necesitan su sello; se calcula una vez.
    for (const e of a.equipos) for (const p of e.jugadores) if (p.lic != null) p.sello = await A.selloPersona(k, t, p.lic);
    try { await leerConf(); } catch (e) { if (P === yo) { caja().hidden = false; poner(caja(), el('p', { class: 'aviso alerta', role: 'alert' }, e.message)); } return; }
    if (P !== yo) return;
    pintar();
    await hacer(async () => { await leerRonda(); await leerSituacion(); });
    vigilar();
  }

  raiz.document.addEventListener('panel-equipos', (ev) => {
    P = null; const c = caja(); c.hidden = true; poner(c);
    if (ev.detail) abrir(ev.detail).catch(() => { c.hidden = false; poner(c, el('p', { class: 'aviso alerta', role: 'alert' }, 'No he podido abrir este campeonato. Recarga la página.')); });
  });
})(window);
