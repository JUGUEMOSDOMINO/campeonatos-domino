/* Campeonato por equipos en la web (torneo.html): resumen, clasificación, rondas, calendario, equipos y jugadores.
   Lo llama assets/web.js, que pone la cabecera, las pestañas, las bases y la actualización sola. Aquí no se calcula ningún puesto ni punto: todo viene del JSON.
   Palabras: «jornada» es el día; «ronda», cada vuelta del calendario; «encuentro», equipo contra equipo; «partida», una mesa.
   Las licencias vienen en los datos y no se enseñan: ni en la pantalla, ni en la dirección, ni en el HTML. Todo lo del Excel se pinta como texto. */
(function () {
  'use strict';
  const PESTANAS = [['resumen', 'Resumen'], ['clasificacion', 'Clasificación'], ['mesas', 'Rondas'], ['folleto', 'Calendario'], ['equipos', 'Equipos'], ['jugadores', 'Jugadores'], ['normativa', 'Bases del campeonato']];
  const HECHO = ['completo', 'anulado', 'descanso'];
  const SIN_NOMBRE = 'Jugador sin identificar';
  const ORD = (n) => n + '.º';
  const signo = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
  const lista = (n) => (n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : String(n[0]));
  const apuntada = (m) => m.local.length || m.visitante.length;

  // Lo que el lector ha abierto o buscado se guarda aquí: la página se vuelve a pintar sola y no tiene que cerrarse nada.
  const abiertos = new Set();
  let ruta = null, marca = null, buscado = '';

  function pintar(cont, ctx) {
    const { E, el, poner, url, irA, fechaLarga } = ctx;
    const a = E.actual, t = a.torneo, jo = a.jornada;
    const equipo = new Map(a.equipos.map((e) => [e.id, e]));
    const nom = (id) => (equipo.get(id) || {}).nombre || 'Equipo ' + id;
    const largo = (p) => [p.nombre, p.apellido1, p.apellido2].filter(Boolean).join(' ') || SIN_NOMBRE;
    const rondas = [...new Set(a.encuentros.map((x) => x.ronda))].sort((x, y) => x - y);
    const deRonda = (r) => a.encuentros.filter((x) => x.ronda === r).sort((x, y) => (x.visitante == null) - (y.visitante == null));
    const conMesas = rondas.filter((r) => deRonda(r).some((x) => x.mesas.length));
    // La ronda que se está jugando (o la que viene ya puesta); si no, la última con mesas.
    const actual = conMesas.find((r) => deRonda(r).some((x) => !HECHO.includes(x.estado))) || conMesas[conMesas.length - 1] || rondas[0];
    const empezado = a.encuentros.some((x) => x.mesas.some((m) => m.ganador));
    const jornadaDe = (r) => deRonda(r)[0].jornada;
    const jornadas = [...new Set(rondas.map(jornadaDe))].sort((x, y) => x - y);
    // A veces la Mesa apunta los tantos y no quién jugó: jornadas con mesas jugadas y ninguna con nombres.
    const deJornada = (j) => a.encuentros.filter((x) => x.jornada === j).flatMap((x) => x.mesas);
    const sinNombres = jornadas.filter((j) => { const jugadas = deJornada(j).filter((m) => m.estado === 'jugada'); return jugadas.length && !jugadas.some(apuntada); });
    const faltanNombres = a.encuentros.some((x) => x.mesas.some((m) => m.estado === 'jugada' && !(m.local.length && m.visitante.length)));
    const encuentroDe = (r, id) => deRonda(r).find((x) => x.local === id || x.visitante === id);
    const enlace = (cambios, texto, clase) => el('a', {
      class: clase, href: url('torneo.html', { t: E.id, ver: cambios.ver, j: cambios.j, p: cambios.p }),
      onclick: (ev) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return; ev.preventDefault(); irA({ j: null, p: null, ...cambios }, true); },
    }, texto);

    // Al llegar a una pestaña con un equipo en la dirección (?p=), se abre lo suyo, una sola vez.
    const aqui = [E.ver, E.j, E.p].join('|');
    if (aqui !== ruta) {
      ruta = aqui;
      if (E.ver === 'folleto') abiertos.add('dia:' + jornadaDe(actual));
      if (E.p && equipo.has(E.p)) {
        if (E.ver === 'equipos') abiertos.add('eq:' + E.p);
        const x = E.ver === 'mesas' && encuentroDe(E.j || actual, E.p);
        if (x) abiertos.add(`enc:${x.ronda}:${x.local}`);
      }
    }
    const plegable = (clave, clase, cabeza, ...dentro) => el('details', { class: clase, open: abiertos.has(clave), ontoggle: (ev) => { if (ev.target.open) abiertos.add(clave); else abiertos.delete(clave); } }, el('summary', null, cabeza), ...dentro);

    /* ----- un encuentro y sus mesas ----- */
    const NOTA_MESA = { ausencia: 'Ganada por ausencia', incomparecencia: 'Ganada por incomparecencia', pendiente: 'Sin resultado' };
    function lado(m, cual, idEquipo) {
      const vacio = m.estado !== 'jugada' ? 'Sin pareja' : apuntada(m) ? 'Sin apuntar' : null;   // sin nadie en los dos lados lo dice la mesa, una vez
      const gana = m.ganador === (cual === 'local' ? 'l' : 'v'), tantos = m.tantos[cual === 'local' ? 0 : 1];
      return el('div', { class: 'lado' + (gana ? ' gana' : '') },
        el('div', { class: 'eq-quien' }, el('span', { class: 'eq-de' }, nom(idEquipo)),
          m[cual].length ? m[cual].map((p) => el('span', { class: 'eq-jugador' }, p.nombre || SIN_NOMBRE)) : vacio && el('span', { class: 'eq-jugador eq-nadie' }, vacio)),
        tantos == null ? null : el('div', { class: 'eq-tantos' }, gana ? el('span', { class: 'eq-gana' }, 'Gana') : null, el('b', null, tantos)));
    }
    const mesa = (x, m) => {
      const suya = marca && marca.ronda === x.ronda && marca.local === x.local && marca.mesa === m.mesa;
      return el('div', { class: 'mesa' + (suya ? ' resalte' : '') }, el('h4', null, 'Mesa ' + m.mesa),
        NOTA_MESA[m.estado] && !(m.estado === 'pendiente' && x.estado === 'pendiente') ? el('p', { class: 'eq-nota' }, NOTA_MESA[m.estado]) : null,   // «Sin empezar» ya lo dice el encuentro
        m.estado === 'jugada' && !apuntada(m) ? el('p', { class: 'eq-nota' }, 'No se apuntó quién jugó') : null,
        el('div', { class: 'lados' }, lado(m, 'local', x.local), lado(m, 'visitante', x.visitante)));
    };
    const ESTADO = { pendiente: 'Sin empezar', en_juego: 'En juego', completo: 'Terminado', anulado: 'No cuenta' };
    const marcador = (x) => (x.estado === 'pendiente' || x.estado === 'anulado' ? '–' : `${x.partidas[0]} - ${x.partidas[1]}`);
    function encuentro(x) {
      if (x.visitante == null) return el('p', { class: 'eq-descansa' }, 'Descansa ' + nom(x.local));
      return plegable(`enc:${x.ronda}:${x.local}`, 'encuentro',
        [el('span', { class: 'eq-local' }, nom(x.local)), ' ', el('b', { class: 'eq-marcador' }, marcador(x)), ' ', el('span', { class: 'eq-visitante' }, nom(x.visitante)), ' ',
          el('span', { class: 'eq-estado' + (x.estado === 'en_juego' ? ' vivo' : '') }, ESTADO[x.estado])],
        x.estado === 'anulado' ? el('p', { class: 'nota' }, 'No cuenta: en este encuentro hay un equipo anulado.')
          : x.mesas.length ? x.mesas.map((m) => mesa(x, m)) : el('p', { class: 'nota' }, 'Las mesas de este encuentro todavía no están publicadas.'));
    }
    const ronda = (r, titulo) => [el('h2', { class: 'eq-titulo' }, titulo || 'Ronda ' + r), el('div', { class: 'eq-lista' }, deRonda(r).map(encuentro))];

    /* ----- clasificación ----- */
    function clasificacion() {
      if (!empezado) return [el('p', { class: 'vacio' }, 'Todavía no hay clasificación: saldrá con el primer resultado.')];
      const anulados = a.equipos.filter((e) => e.anulado);
      return [el('ol', { class: 'fichas' }, a.clasificacion_equipos.map((f) => el('li', { class: 'ficha' + (f.puesto === 1 ? ' primero' : '') },
        el('div', { class: 'eq-cab' }, el('b', { class: 'eq-puesto' }, ORD(f.puesto)), el('span', { class: 'eq-nombre' }, nom(f.equipo)),
          el('span', { class: 'eq-puntos' }, el('b', null, f.puntos), f.puntos === 1 ? ' punto' : ' puntos')),
        el('p', null, `Partidas: ${f.pg} ganadas y ${f.pp} perdidas (${signo(f.dp)})`),
        el('p', null, `Tantos: ${f.tf} a favor y ${f.tc} en contra (${signo(f.dt)})`),
        el('p', { class: 'eq-menor' }, `Encuentros terminados: ${f.pj}`)))),
      anulados.map((e) => el('p', { class: 'nota' }, `Anulado: ${e.nombre}. Sus encuentros no cuentan.`)),
      t.criterios && t.criterios.length ? el('div', { class: 'eq-criterios' }, el('p', { class: 'nota' }, 'Cómo se ordena: si dos empatan en lo primero, se mira lo siguiente.'), el('ol', null, t.criterios.map((c) => el('li', null, c)))) : null];
    }

    // En Resumen, solo los tres primeros. Las formas son las del podio de parejas (estilo.css).
    function podio() {
      return [el('section', { class: 'podio-seccion', 'aria-labelledby': 't-podio' },
        el('h2', { class: 'sub', id: 't-podio' }, t.estado === 'terminado' ? 'Podio final' : `Podio tras la jornada ${jo.numero}${jo.completa ? '' : ' (en juego)'}`),
        el('ol', { class: 'podio eq-podio' }, a.clasificacion_equipos.slice(0, 3).map((f) => el('li', { class: 'podio-tarjeta', 'data-puesto': f.puesto },
          el('span', { class: 'podio-n', 'aria-label': `Puesto ${f.puesto}` }, f.puesto),
          el('span', { class: 'podio-nombres' }, nom(f.equipo)),
          el('span', { class: 'podio-cifra' }, el('b', null, f.puntos, f.puntos === 1 ? ' punto' : ' puntos'), el('br'), `Partidas: ${f.pg} ganadas y ${f.pp} perdidas`))))),
      el('p', null, enlace({ ver: 'clasificacion' }, 'Ver la clasificación completa', 'boton sec'))];
    }

    /* ----- buscador de jugadores y equipos ----- */
    function mesasDe(eq, p) {                       // sus mesas, de la ronda más reciente a la más antigua
      const out = [];
      for (const x of a.encuentros) for (const m of x.mesas) for (const cual of ['local', 'visitante']) {
        if (p.lic && m[cual].some((q) => q.lic === p.lic)) out.push({ x, m, equipo: x[cual], rival: x[cual === 'local' ? 'visitante' : 'local'] });
      }
      return out.sort((y, z) => z.x.ronda - y.x.ronda);
    }
    function tarjetaBuscada({ eq, p }) {
      if (!p) return el('div', { class: 'ficha' }, el('p', { class: 'eq-nombre' }, eq.nombre), el('p', null, 'Equipo' + (eq.anulado ? ' anulado' : '')), el('p', null, enlace({ ver: 'equipos', p: eq.id }, 'Ver sus encuentros')));
      const suyas = mesasDe(eq, p), u = suyas.find((y) => y.x.ronda === actual) || suyas[0];
      return el('div', { class: 'ficha' }, el('p', { class: 'eq-nombre' }, largo(p)), el('p', null, eq.nombre),
        u ? [el('p', null, `Ronda ${u.x.ronda} · Mesa ${u.m.mesa} · contra ${nom(u.rival)}`),
          el('p', null, el('a', {
            href: url('torneo.html', { t: E.id, ver: 'mesas', j: u.x.ronda, p: u.equipo }),
            onclick: (ev) => { ev.preventDefault(); marca = { ronda: u.x.ronda, local: u.x.local, mesa: u.m.mesa }; ruta = null; irA({ ver: 'mesas', j: u.x.ronda, p: u.equipo }, true); },
          }, 'Ver su mesa'))]
          : el('p', null, faltanNombres ? 'No sale en ninguna de las mesas con jugadores apuntados.' : 'Todavía no está apuntado en ninguna mesa.'));
    }
    function buscador() {
      const indice = window.Buscar.indexar([...a.equipos.map((eq) => ({ nombres: [eq.nombre], eq })), ...a.equipos.flatMap((eq) => eq.jugadores.map((p) => ({ nombres: [largo(p)], eq, p })))]);
      const salida = el('div', { id: 'encontrados', class: 'fichas', 'aria-live': 'polite' });
      const buscar = () => {
        if (!window.Buscar.suficiente(buscado)) { salida.replaceChildren(); return; }
        const r = window.Buscar.consultar(indice, buscado, { max: 12 });
        poner(salida, r.total ? r.resultados.map((y) => tarjetaBuscada(y.item)) : el('p', { class: 'aviso' }, `No encuentro «${buscado.trim()}» en este campeonato.`),
          r.mas ? el('p', { class: 'nota' }, 'Hay más: escribe el apellido para afinar.') : null);
      };
      const campo = el('input', { type: 'search', id: 'quien', autocomplete: 'off', spellcheck: 'false', value: buscado, oninput: () => { buscado = campo.value; buscar(); } });
      buscar();
      return el('div', { class: 'eq-buscar' }, el('label', { for: 'quien' }, 'Busca un jugador o un equipo'), campo, salida);
    }

    /* ----- las pestañas ----- */
    const fechaDe = (j) => (a.encuentros.find((x) => x.jornada === j) || {}).fecha;
    function resumen() {
      if (!empezado) {
        return [el('p', { class: 'nota caja' }, `Todavía no ha empezado. Primera jornada: ${fechaLarga(fechaDe(1))}.`), buscador(), ronda(rondas[0], 'Primera ronda'),
          el('h2', { class: 'eq-titulo' }, 'Equipos'), el('ul', { class: 'fichas' }, a.equipos.map((e) => el('li', { class: 'ficha' }, enlace({ ver: 'equipos', p: e.id }, e.nombre))))];
      }
      if (!jo.completa && t.estado !== 'terminado') {
        const n = jo.mesas_pendientes;
        return [el('p', { class: 'nota caja' }, `Jornada ${jo.numero}: ${n === 1 ? 'falta 1 mesa' : `faltan ${n} mesas`}.`), buscador(), ronda(actual, 'Ronda ' + actual), podio()];
      }
      const primeros = a.clasificacion_equipos.filter((f) => f.puesto === 1).map((f) => nom(f.equipo));
      const jugadas = rondas.filter((r) => deRonda(r).some((x) => x.mesas.some((m) => m.ganador)));
      const proxima = a.encuentros.find((x) => x.jornada > jo.numero);
      return [t.estado === 'terminado'
        ? el('p', { class: 'nota caja' }, primeros.length === 1 ? `Ganador del campeonato: ${primeros[0]}.` : `Primer puesto empatado: ${primeros.join(' y ')}.`)
        : el('p', { class: 'nota caja' }, `Jornada ${jo.numero} terminada.` + (proxima ? ` Próxima jornada: ${fechaLarga(proxima.fecha)}.` : '')),
      buscador(), podio(), ronda(jugadas[jugadas.length - 1], 'Última ronda: la ' + jugadas[jugadas.length - 1])];
    }
    function vistaRondas() {
      const r = rondas.includes(E.j) ? E.j : actual;
      const x = deRonda(r)[0];
      const fila = (clase, rotulo, numeros, puesto, ronda) => el('div', { class: 'jornadas ' + clase, role: 'group', 'aria-label': rotulo }, el('span', { class: 'rot' }, rotulo),
        numeros.map((n) => el('button', { type: 'button', 'aria-pressed': String(n === puesto), onclick: () => irA({ j: ronda(n), p: null }, false) }, n)));
      const suyas = (j) => rondas.filter((n) => jornadaDe(n) === j);
      return [fila('eq-dias', 'Jornada', jornadas, x.jornada, (j) => (suyas(j).includes(actual) ? actual : suyas(j)[0])),
      fila('eq-rondas', 'Ronda', suyas(x.jornada), r, (n) => n),
      el('p', { class: 'nota' }, `Jornada ${x.jornada} · ${fechaLarga(x.fecha)}. Toca un encuentro para ver sus mesas.`), ronda(r)];
    }
    function calendario() {
      return el('div', { class: 'eq-lista' }, jornadas.map((j) => {
        const suyas = rondas.filter((r) => jornadaDe(r) === j);
        return plegable('dia:' + j, 'eq-dia', [el('span', { class: 'eq-nombre' }, `Jornada ${j} · ${fechaLarga(fechaDe(j))}`), ' ', el('span', { class: 'eq-menor' }, `Rondas ${suyas[0]} a ${suyas[suyas.length - 1]}`)],
          suyas.map((r) => el('div', { class: 'ficha eq-calendario' }, el('h3', null, 'Ronda ' + r),
            el('ul', null, deRonda(r).map((x) => el('li', null, x.visitante == null ? 'Descansa ' + nom(x.local)
              : enlace({ ver: 'mesas', j: r, p: x.local }, `${nom(x.local)} ${marcador(x)} ${nom(x.visitante)}`)))))));
      }));
    }
    function equipos() {
      return el('div', { class: 'eq-lista' }, a.equipos.map((e) => plegable('eq:' + e.id, 'equipo',
        [el('span', { class: 'eq-nombre' }, e.nombre), e.anulado ? [' ', el('span', { class: 'etiqueta' }, 'Anulado')] : null],
        el('h3', null, 'Plantilla'),
        el('ul', null, e.jugadores.map((p) => el('li', null, largo(p), p.cedido_de ? el('span', { class: 'eq-menor' }, ` (cedido por ${nom(p.cedido_de)}${p.desde_jornada ? `, desde la jornada ${p.desde_jornada}` : ''})`) : null))),
        el('h3', null, 'Sus encuentros'),
        el('ul', null, rondas.map((r) => [r, encuentroDe(r, e.id)]).filter(([, x]) => x).map(([r, x]) => el('li', null, x.visitante == null ? `Ronda ${r}: descansa`
          : enlace({ ver: 'mesas', j: r, p: e.id }, `Ronda ${r}: ${nom(x.local)} ${marcador(x)} ${nom(x.visitante)}`)))))));
    }
    function avisoSinNombres() {
      if (!sinNombres.length) return null;
      const cuentan = jornadas.filter((j) => !sinNombres.includes(j) && deJornada(j).some((m) => m.ganador && apuntada(m)));
      const cuales = `En ${sinNombres.length > 1 ? 'las jornadas' : 'la jornada'} ${lista(sinNombres)} no se apuntó quién jugó`;
      return el('p', { class: 'nota caja' }, cuentan.length
        ? [el('b', null, `Solo ${cuentan.length > 1 ? 'jornadas' : 'jornada'} ${lista(cuentan)}`), el('br'), `${cuales}, así que sus partidas no cuentan en esta lista.`]
        : cuales + '.');
    }
    function jugadores() {
      if (!a.clasificacion_jugadores.length) return avisoSinNombres() || el('p', { class: 'vacio' }, 'Todavía no hay resultados de jugadores.');
      return [avisoSinNombres(), el('p', { class: 'nota' }, 'Clasificación informativa: no cuenta para la clasificación por equipos.'),
        el('ol', { class: 'eq-jugadores' }, a.clasificacion_jugadores.map((f) => el('li', null, el('b', { class: 'eq-puesto' }, ORD(f.puesto)),
          el('div', null, el('span', { class: 'eq-nombre' }, f.nombre || SIN_NOMBRE), f.equipo ? el('span', { class: 'eq-menor' }, nom(f.equipo)) : null,
            el('span', { class: 'eq-menor' }, `${f.gan} ${f.gan === 1 ? 'ganada' : 'ganadas'} de ${f.pj} · tantos ${signo(f.dt)}`)))))];
    }

    const VISTAS = { resumen, clasificacion, mesas: vistaRondas, folleto: calendario, equipos, jugadores };
    poner(cont, (VISTAS[E.ver] || resumen)());
    const suya = cont.querySelector('.mesa.resalte');
    if (suya && marca && !marca.vista) { marca.vista = true; suya.scrollIntoView({ block: 'center' }); }
    if (E.ver !== 'mesas') marca = null;
  }

  window.EquiposWeb = {
    PESTANAS,
    pestanas: (conBases) => PESTANAS.filter(([k]) => k !== 'normativa' || conBases),
    pintar,
  };
})();
