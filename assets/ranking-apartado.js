/* publicar.html, apartado «8. Ranking»: el ranking se lleva desde el panel, sobre el archivo de datos de cada temporada (programas-domino, privado).
   Pasar el Excel al panel, jugadores y licencias, la lista de enero, corregir torneos, el Excel como segunda vía y las versiones guardadas.
   La lógica está en assets/ranking-cambios.js y assets/motor_ranking.js; lo que habla con GitHub, en assets/mesa.js. Los nombres y las licencias solo se
   enseñan en la pantalla: nunca van en la dirección, en la consola, en el almacenamiento del navegador ni en los mensajes de los commits. */
(function () {
  'use strict';
  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.dataset.pagina !== 'publicar' || !document.getElementById('paso-ranking')) return;
    const { el, poner, instante } = window.TuMesa;
    const M = window.Mesa, Espera = window.Espera, P = window.Publicar, C = window.RankingCambios, D = window.DatosRanking, RP = window.RankingPanel,
      RK = window.Ranking, NM = window.Nombres, AR = window.Archivos, SO = window.RankingSombra, XLSX = window.XLSX;
    const $ = (s) => document.querySelector(s);
    // temporadas: las que tienen datos; datos: los de la última; web: lo publicado de su ranking (o null).
    const S = { leido: false, temporadas: [], temporada: null, datos: null, nombres: null, sinNombres: '', web: null, indice: null, vista: null, jugador: null, torneo: null, subido: null };
    const salida = () => ({ pre: $('#rk8-registro'), acc: $('#rk8-reintento') });
    const limpiarSalida = () => { $('#rk8-registro').hidden = true; $('#rk8-reintento').hidden = true; poner($('#rk8-reintento')); };
    const nota = (t, mal) => el('p', { class: 'nota' + (mal ? ' caja' : '') }, t);
    const boton = (txt, fn, sec, id) => el('button', { type: 'button', class: 'boton' + (sec ? ' sec' : ''), id, onclick: fn }, txt);
    const acciones = (...hijos) => el('div', { class: 'acciones' }, hijos);
    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    const lista = (textos, clase, id) => el('ul', { class: 'vals', id }, textos.map((t) => el('li', { class: clase }, t)));
    // Una lista que puede ser larga: las primeras a la vista y el resto plegadas
    const listaLarga = (textos, clase, id) => (textos.length <= 8 ? lista(textos, clase, id)
      : el('div', { id }, lista(textos.slice(0, 8), clase), el('details', { class: 'sep-10' }, el('summary', null, `Ver los otros ${textos.length - 8}`), lista(textos.slice(8), clase))));
    const conError = (e) => { if (!P.siCaduco(e)) poner($('#rk8-caja'), nota(e.message, true), acciones(boton('Volver', () => cargar(), true))); };
    const tarea = (clave, frase, fn) => Espera.tarea(clave, frase, async () => { try { await fn(); } catch (e) { conError(e); } });

    /* ---------- cargar y cabecera ---------- */
    const cargar = () => Espera.tarea('ranking', 'Leyendo el ranking…', leerTodo);
    async function leerTodo() {
      poner($('#rk8-menu'));
      if (!M.token.obtener()) { poner($('#rk8-cab'), nota('Primero pega el token de GitHub en el paso 1.')); poner($('#rk8-caja')); return false; }
      try {
        const a = await M.acceso('prog');
        if (!a.ok) { poner($('#rk8-cab'), nota(a.msg, true)); poner($('#rk8-caja')); return false; }
        S.temporadas = await M.temporadasRanking();
        S.temporada = S.temporadas[0] || null; S.datos = null; S.web = null; S.indice = null; S.nombres = null; S.sinNombres = '';
        if (S.temporada) {
          const x = await M.leerDatosRanking(S.temporada);
          S.datos = x && x.datos;
          await leerNombres();
          S.web = await webDe(S.datos);
          const i = await M.leer('web', 'datos/indice.json');
          S.indice = i && i.json;
        }
        S.leido = true;
      } catch (e) { if (!P.siCaduco(e)) { poner($('#rk8-cab'), nota(e.message, true)); poner($('#rk8-caja'), acciones(boton('Volver a leer', cargar, true))); } return false; }
      pintar();
      return true;
    }
    async function leerNombres() {
      try { const n = await M.leerNombres(); S.nombres = n && n.datos; S.sinNombres = ''; } catch (e) { if (e.estado === 401) throw e; S.nombres = null; S.sinNombres = e.message; }
    }
    async function webDe(datos) {
      const id = datos && datos.ajustes.web_id;
      if (!id || !M.ID_OK.test(id)) return null;
      const f = await M.leer('web', `datos/${id}/actual.json`);
      return f ? f.json : null;
    }
    const documento = (datos) => RP.documento(datos, NM, S.nombres);
    // ¿La web enseña lo mismo que sale de estos datos? Sin mirar la hora de publicación, el orden de las claves ni las casillas vacías.
    const firma = (x) => JSON.stringify(x, (k, v) => (k === 'publicado' || v === null || v === '' ? undefined
      : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((c) => [c, v[c]])) : v));
    const alDia = (datos) => !!S.web && firma(documento(datos)) === firma(S.web);
    // Por qué no se podría publicar el ranking de estos datos; vacía si se puede
    const bloqueos = (datos) => M.bloqueosDelRanking(datos, documento(datos), S.indice);
    const cuentas = (datos) => `${plural(datos.jugadores.length, 'jugador', 'jugadores')}, ${plural(datos.licencias.length, 'licencia', 'licencias')} y ${plural(datos.torneos.length, 'torneo', 'torneos')}`;

    const VISTAS = [['jugadores', 'Jugadores y licencias', () => vistaJugadores()], ['enero', 'Lista de enero', () => vistaEnero()], ['torneos', 'Torneos', () => vistaTorneos()], ['excel', 'Descargar el Excel', () => vistaDescargar()], ['versiones', 'Versiones anteriores', () => vistaVersiones()]];
    function abrirVista(id) {
      S.vista = id; limpiarSalida();
      for (const x of $('#rk8-menu').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x.dataset.vista === id));
      const v = VISTAS.find((x) => x[0] === id);
      if (v) v[2](); else poner($('#rk8-caja'));
    }

    function pintar() {
      const situacion = (t) => window.Plegables.apartado('plegar-ranking', t);
      if (!S.datos) {
        situacion('sin pasar al panel');
        poner($('#rk8-cab'), nota('El ranking todavía se lleva con el Excel. Al pasarlo al panel, los jugadores, las licencias y las correcciones se hacen aquí.'));
        pintarPasar();
        return;
      }
      const mal = bloqueos(S.datos), dia = !mal.length && alDia(S.datos);
      situacion(mal.length ? 'con errores' : dia ? `temporada ${S.temporada}` : 'web sin actualizar');
      const h = (S.datos.historial || [])[0];
      poner($('#rk8-cab'),
        el('p', { class: 'nota sin-margen', id: 'rk8-resumen' }, `Temporada ${S.temporada}${S.datos.cerrada ? ' (cerrada)' : ''}: ${cuentas(S.datos)}.${h ? ` Último cambio: ${instante(h.fecha)}, ${h.que.toLowerCase()}.` : ''}`),
        S.sinNombres ? nota(`No he podido leer el archivo de nombres: ${S.sinNombres}`, true) : null,
        mal.length ? el('div', { id: 'rk8-bloqueos' }, nota('La web no puede cambiar hasta corregir esto:', true), listaLarga(bloqueosDichos(S.datos, mal), 'bloquea'))
          : dia ? el('p', { class: 'nota sin-margen', id: 'rk8-al-dia' }, 'La web está al día.')
          : el('div', { id: 'rk8-atrasada' }, nota('La web no tiene los últimos cambios.', true), acciones(boton('Publicar', publicar, false, 'rk8-publicar'))));
      poner($('#rk8-menu'), VISTAS.map(([id, txt]) => el('button', { type: 'button', class: 'boton sec', 'data-vista': id, 'aria-pressed': 'false', onclick: () => { S.jugador = null; S.torneo = null; abrirVista(id); } }, txt)));
      if (S.vista) abrirVista(S.vista); else poner($('#rk8-caja'));
    }
    // Los ✖, cada uno con su torneo y su puesto o su jugador; si lo que bloquea es otra cosa, la frase de la web
    function bloqueosDichos(datos, mal) {
      const equis = C.visibles(datos).filter((a) => a.nivel === '✖').map((a) => a.texto);
      return equis.length ? equis : mal;
    }

    /* ---------- D. cómo queda, guardar y publicar ---------- */
    const sinHistorial = (d) => JSON.stringify({ ...d, historial: undefined });
    const DISTINTOS = 'Los datos del ranking han cambiado desde que los viste (otra mesa u otro dispositivo). No guardo nada: vuelve a mirarlos.';
    function fraseCambio(c) {
      const a = c.antes, b = c.despues;
      if (!a) return `${c.nombre}: entra en el puesto ${b.puesto} con ${b.total} puntos.`;
      if (!b) return `${c.nombre}: sale del ranking (estaba ${a.puesto}.º con ${a.total} puntos).`;
      const t = [['puesto', 'puesto'], ['total', 'puntos'], ['licencia', 'licencia'], ['asociacion', 'asociación'], ['nombre', 'nombre']]
        .filter(([k]) => a[k] !== b[k]).map(([k, n]) => `${n} ${a[k] === null ? 'nada' : a[k]} → ${b[k] === null ? 'nada' : b[k]}`);
      return `${c.nombre}: ${t.join(', ')}.`;
    }
    // Lo que cambia entre dos versiones de los datos; lo que se pierde, lo primero y siempre
    function verDiferencias(dif) {
      const bloque = (titulo, x, clase, id) => {
        const t = [...x.torneos.map((v) => `Torneo ${v}`), ...x.jugadores.map((v) => `Jugador ${v}`), ...x.licencias.map((v) => `Licencia ${v}`)];
        return t.length ? [el('h4', null, titulo), listaLarga(t, clase, id)] : null;
      };
      return [bloque('SE PIERDE', dif.pierde, 'bloquea', 'rk8-pierde'), bloque('Se añade', dif.anade, 'ok', 'rk8-anade'), bloque('Cambia', dif.cambia, 'avisa', 'rk8-cambia'),
        dif.ajustes.length ? [el('h4', null, 'Otros datos'), lista(dif.ajustes, 'avisa')] : null];
    }
    /* Enseña cómo queda y pide la confirmación. cambiar(datos) → los datos nuevos (o lanza la frase que explica por qué no se puede). `que` queda en el historial, sin nombres. */
    function revisar(caja, que, cambiar, extra) {
      limpiarSalida();
      let nuevo;
      try { nuevo = cambiar(S.datos); } catch (e) { poner(caja, nota(e.message, true)); return; }
      if (sinHistorial(nuevo) === sinHistorial(S.datos)) { poner(caja, nota('No cambia nada.')); return; }
      const vista = S.datos, crea = C.nuevosErrores(vista, nuevo), mal = bloqueos(nuevo), cambios = C.cambiosEntre(vista, nuevo), publica = !mal.length;
      const guardarBoton = crea.length ? null : boton(publica ? 'Guardar y publicar' : 'Guardar', () => { poner(caja); guardar(vista, nuevo, que, cambiar, publica); }, false, 'rk8-guardar');
      poner(caja, el('div', { class: 'aviso-accion', id: 'rk8-como-queda' },
        extra, verDiferencias(C.diferencias(vista, nuevo)),
        el('h4', null, 'Cómo queda el ranking'),
        cambios.length ? listaLarga(cambios.map(fraseCambio), 'avisa', 'rk8-cambios') : el('p', null, 'Nadie cambia de puesto, puntos ni licencia.'),
        crea.length ? [nota('No se puede guardar: con este cambio salen errores nuevos.', true), lista(crea, 'bloquea')]
          : mal.length ? nota(`Se guarda, pero la web no cambiará hasta corregir los errores (✖).`, true) : null),
      acciones(guardarBoton, boton('Cancelar', () => poner(caja), true)));
      (guardarBoton || caja).scrollIntoView({ block: 'nearest' });
    }
    async function guardar(vista, nuevo, que, cambiar, publica, temporada = S.temporada, extra = []) {
      const visto = JSON.stringify(vista), quedara = sinHistorial(nuevo);
      const privado = (txt, fn) => ({ privado: true, txt, fn });
      const privados = [
        privado('Guardar los datos del ranking en programas-domino (privado)', () => M.guardarDatosRanking(temporada, (d) => {
          if (sinHistorial(d) === quedara) return null;   // ya entró (se repite tras un corte)
          if (JSON.stringify(d) !== visto) throw new Error(DISTINTOS);
          return C.anotar(d, cambiar(d), que, M.ahora());
        })),
        ...extra.map((p) => privado(p.txt, p.fn)),
        privado('Apuntarlo en DESCARGAS.md', () => M.anotarDatosRankingEnDescargas(temporada, AR.fechaHoy())),
      ];
      // Primero lo privado y después la web: si la web falla, queda el botón «Publicar»
      const pasos = publica ? [M.unCommit([...privados, P.pasoWebRanking(temporada, M.ahora())], `Ranking ${temporada}`)] : privados;
      await correrYRecargar(pasos, publica ? 'Guardado y publicado. La web lo mostrará en uno o dos minutos.' : 'Guardado. La web no ha cambiado.');
    }
    async function correrYRecargar(pasos, final) {
      const bien = await P.correr(pasos, salida(), final, despuesDeGuardar);
      if (bien === false) { P.alGuardar(); await leerTodo(); mostrarSalida(); }
    }
    // pintar() limpia el registro al cambiar de vista: tras un fallo hay que seguir viendo qué quedó hecho y «Reintentar»
    const mostrarSalida = () => { $('#rk8-registro').hidden = false; $('#rk8-reintento').hidden = !$('#rk8-reintento').childElementCount; };
    const publicar = () => correrYRecargar([M.unCommit([P.pasoWebRanking(S.temporada, M.ahora())], `Ranking ${S.temporada}`)], 'Publicado. La web lo mostrará en uno o dos minutos.');

    /* ---------- B. jugadores y licencias ---------- */
    const campo = (id, rotulo, atributos) => [el('label', { for: id, class: 'etiqueta-campo' }, rotulo), el('input', { id, type: 'text', autocomplete: 'off', ...atributos })];
    const valor = (id) => $('#' + id).value.trim();
    const hoyAnio = () => AR.fechaHoy().slice(0, 4);
    const numeroLicencia = (t) => { const x = t.replace(/^46\s*\/\s*/, ''); return x === '' ? '' : /^\d+$/.test(x) ? Number(x) : NaN; };
    const conCero = (n) => { const x = window.MotorRanking.lic(n); return typeof x === 'number' ? '46/ ' + String(x).padStart(4, '0') : String(n); };
    const nombreCompleto = (j) => [j.nombre, j.apellido1, j.apellido2].filter(Boolean).join(' ');
    const camposLicencia = (id, asociacion) => [
      campo(`${id}-lic`, 'Número de licencia (solo cifras)', { inputmode: 'numeric' }),
      campo(`${id}-anio`, 'Vale desde el año', { inputmode: 'numeric', value: hoyAnio() }),
      campo(`${id}-asoc`, 'Asociación', { value: asociacion || '' }),
      campo(`${id}-alta`, 'Día de alta (solo si se dio de alta a media temporada)', { type: 'date' })];
    const licenciaEscrita = (id) => ({ licencia: numeroLicencia(valor(`${id}-lic`)), desde: Number(valor(`${id}-anio`)), asociacion: valor(`${id}-asoc`), alta: valor(`${id}-alta`) || null });
    const formulario = (id, campos, alVer) => el('form', { id, class: 'destino', onsubmit: (e) => { e.preventDefault(); alVer(); } },
      campos, acciones(el('button', { type: 'submit', class: 'boton' }, 'Ver cómo queda')), el('div', { id: `${id}-prev`, 'aria-live': 'polite' }));

    function vistaJugadores() {
      const buscador = campo('rk8-buscar', 'Buscar por nombre o licencia', { type: 'search' });
      poner($('#rk8-caja'), el('h3', { class: 'subtitulo' }, 'Jugadores y licencias'), buscador,
        el('ul', { class: 'vals', id: 'rk8-hallados', 'aria-live': 'polite' }),
        acciones(boton('Añadir un jugador', () => { S.jugador = null; pintarNuevo(); }, true, 'rk8-nuevo')), el('div', { id: 'rk8-ficha' }));
      $('#rk8-buscar').addEventListener('input', buscar);
      if (S.jugador) pintarFicha(S.jugador);
    }
    function buscar() {
      const t = window.LeerPdf.norm(valor('rk8-buscar')), caja = $('#rk8-hallados');
      if (t.length < 2) { poner(caja); return; }
      const de = (j) => { const l = C.vigenteDe(S.datos, j.codigo); return { j, l, texto: `${nombreCompleto(j)}${l ? ` · ${conCero(l.licencia)}${l.asociacion ? ` · ${l.asociacion}` : ''}` : ' · sin licencia'}` }; };
      const todos = S.datos.jugadores.filter((j) => {
        const lics = S.datos.licencias.filter((l) => l.codigo === j.codigo).map((l) => conCero(l.licencia)).join(' ');
        return t.split(' ').every((p) => window.LeerPdf.norm(`${nombreCompleto(j)} ${lics}`).includes(p));
      }).map(de);
      poner(caja, todos.length ? todos.slice(0, 20).map((x) => el('li', null, el('button', { type: 'button', class: 'boton sec', onclick: () => { S.jugador = x.j.codigo; pintarFicha(x.j.codigo); } }, x.texto)))
        : el('li', null, 'No hay nadie con eso.'), todos.length > 20 ? el('li', null, `Y ${todos.length - 20} más: escribe algo más.`) : null);
    }
    function pintarFicha(codigo) {
      const j = S.datos.jugadores.find((x) => x.codigo === codigo), caja = $('#rk8-ficha');
      if (!j) { S.jugador = null; poner(caja); return; }
      const lics = S.datos.licencias.filter((l) => l.codigo === codigo), vig = C.vigenteDe(S.datos, codigo);
      const abrir = (nodo) => poner($('#rk8-editar'), nodo);
      poner(caja, el('div', { class: 'nom-tarjeta' },
        el('h4', null, `${nombreCompleto(j)} (${codigo})`),
        lics.length ? el('ul', { class: 'vals' }, lics.map((l) => el('li', null, [conCero(l.licencia), l.asociacion, l.desde ? `desde ${l.desde}` : null, l.hasta ? `hasta ${l.hasta}` : null].filter(Boolean).join(' · ')))) : el('p', { class: 'nota sin-margen' }, 'Sin licencia.'),
        acciones(
          boton('Corregir nombre o asociación', () => abrir(formulario('rk8-corregir', [
            campo('rk8-c-nombre', 'Nombre', { value: j.nombre || '' }), campo('rk8-c-ape1', 'Primer apellido', { value: j.apellido1 || '' }), campo('rk8-c-ape2', 'Segundo apellido', { value: j.apellido2 || '' }),
            lics.length ? campo('rk8-c-asoc', 'Asociación', { value: (vig || lics[lics.length - 1]).asociacion || '' }) : nota('La asociación se apunta con la licencia.')],
          () => revisar($('#rk8-corregir-prev'), 'Corregido un jugador', (d) => C.corregirJugador(d, codigo,
            { nombre: valor('rk8-c-nombre'), apellido1: valor('rk8-c-ape1'), apellido2: valor('rk8-c-ape2'), asociacion: lics.length ? valor('rk8-c-asoc') : undefined })))), true, 'rk8-b-corregir'),
          boton('Licencia nueva', () => abrir(formulario('rk8-licencia', camposLicencia('rk8-l', vig && vig.asociacion),
            () => revisar($('#rk8-licencia-prev'), 'Apuntada una licencia', (d) => C.nuevaLicencia(d, codigo, licenciaEscrita('rk8-l'))))), true, 'rk8-b-licencia')),
        el('div', { id: 'rk8-editar' })));
      caja.scrollIntoView({ block: 'nearest' });
    }
    function pintarNuevo() {
      const otra = el('input', { type: 'checkbox', id: 'rk8-n-otra' });
      poner($('#rk8-ficha'), el('h4', null, 'Añadir un jugador'), formulario('rk8-anadir', [
        campo('rk8-n-nombre', 'Nombre', {}), campo('rk8-n-ape1', 'Primer apellido', {}), campo('rk8-n-ape2', 'Segundo apellido', {}),
        nota('La licencia puede quedar vacía. La asociación y el año solo se guardan con licencia.'), camposLicencia('rk8-n'),
        el('div', { id: 'rk8-n-repetido' })],
      () => {
        const x = { nombre: valor('rk8-n-nombre'), apellido1: valor('rk8-n-ape1'), apellido2: valor('rk8-n-ape2'), ...licenciaEscrita('rk8-n') };
        const ya = C.repetidos(S.datos, x);
        if (ya.length && !otra.checked) {
          poner($('#rk8-n-repetido'), nota(`Ya hay ${plural(ya.length, 'jugador', 'jugadores')} con ese nombre y primer apellido (${ya.join(', ')}). Búscalo antes de añadirlo.`, true),
            el('label', { class: 'opcion' }, otra, 'Es otra persona'));
          return;
        }
        revisar($('#rk8-anadir-prev'), 'Añadido un jugador', (d) => C.nuevoJugador(d, x).datos);
      }));
      $('#rk8-n-nombre').focus();
    }

    /* ---------- B. la lista de enero ---------- */
    function vistaEnero() {
      const texto = el('textarea', { id: 'rk8-lista', rows: '8', spellcheck: 'false' });
      poner($('#rk8-caja'), el('h3', { class: 'subtitulo' }, 'Lista de enero'),
        nota('Pega una línea por jugador: licencia anterior, licencia nueva y nombre. Vale copiarlo desde Excel.'),
        el('label', { for: 'rk8-lista', class: 'etiqueta-campo' }, 'La lista'), texto, campo('rk8-desde', 'Las licencias nuevas valen desde el año', { inputmode: 'numeric', value: hoyAnio() }),
        acciones(boton('Ver qué se cambia', verLista, false, 'rk8-ver-lista')), el('div', { id: 'rk8-plan', 'aria-live': 'polite' }));
    }
    function verLista() {
      const caja = $('#rk8-plan'), desde = Number(valor('rk8-desde')), lineas = C.leerLista($('#rk8-lista').value);
      limpiarSalida();
      if (!lineas.length) { poner(caja, nota('Pega la lista en el recuadro.', true)); return; }
      if (!(desde >= 2000 && desde <= 2100)) { poner(caja, nota('Escribe el año con sus cuatro cifras.', true)); return; }
      const p = C.planEnero(S.datos, lineas, desde);
      const grupo = (titulo, xs, clase, id, frase) => [el('h4', null, `${titulo}: ${xs.length}`), xs.length ? listaLarga(xs.map(frase), clase, id) : null];
      const linea = (x) => `Línea ${x.n}: ${x.linea}`;
      poner(caja,
        grupo('Se cambia', p.cambia, 'ok', 'rk8-e-cambia', (x) => `${x.jugador} (${x.codigo}): ${x.anterior} → ${x.nueva}`),
        grupo('Ya estaba', p.yaEstaba, 'avisa', 'rk8-e-ya', (x) => `${x.jugador} (${x.codigo}): ${x.nueva}`),
        grupo('No se encuentra', p.noEncontrado, 'bloquea', 'rk8-e-no', linea),
        grupo('Repetido o dudoso', p.dudoso, 'confirma', 'rk8-e-dudoso', (x) => `${linea(x)}. ${x.motivo}`),
        p.cambia.length ? acciones(boton(`Ver cómo queda con ${plural(p.cambia.length, 'cambio', 'cambios')}`, () => revisar($('#rk8-e-prev'), `Lista de licencias desde ${desde}`, (d) => {
          const plan = C.planEnero(d, lineas, desde);
          return C.aplicarEnero(d, plan);
        }), false, 'rk8-e-ver')) : nota('No hay nada que cambiar.'),
        el('div', { id: 'rk8-e-prev', 'aria-live': 'polite' }));
    }

    /* ---------- A. pasar el ranking al panel ---------- */
    // En la página hay un solo campo para subir archivos («4. Subir archivo»): aquí se usa el guardado o el que se acaba de subir allí
    function pintarPasar() {
      const leer = (hacer) => () => tarea('rk-excel', 'Leyendo el Excel…', hacer);
      const guardado = boton('Usar el guardado en programas-domino', leer(async () => {
        const x = await M.rankingDelArbitro();
        if (!x) { poner($('#rk8-pasar'), nota('En programas-domino no hay ningún Excel del ranking guardado. Súbelo en «4. Subir archivo».', true)); return; }
        await revisarPasar(x.bytes, `Excel guardado en programas-domino: ${x.nombre}.`);
      }), true, 'rk8-guardado');
      const subido = S.subido ? boton(`Usar el que has subido: ${S.subido.nombre}`, leer(() => revisarPasar(S.subido.bytes, `El que has subido: ${S.subido.nombre}.`)), false, 'rk8-subido') : null;
      poner($('#rk8-caja'), el('h3', { class: 'subtitulo' }, 'Pasar el ranking al panel'),
        nota('Se lee el Excel del ranking de la Mesa, guardado y con sus cuentas hechas. No se publica nada. Si no es el que está en programas-domino, súbelo primero en «4. Subir archivo».'),
        acciones(subido, guardado), el('div', { id: 'rk8-pasar', 'aria-live': 'polite' }));
    }
    const LEER = { cellFormula: false, cellHTML: false, cellStyles: false, cellNF: false };
    // → { datos, web (documento de la hoja WEB), libro } o { error }
    function leerExcel(bytes) {
      let libro;
      try { libro = XLSX.read(bytes, { type: 'array', sheets: [...D.HOJAS, 'WEB'], ...LEER }); } catch (e) { return { error: 'No se ha podido leer ese archivo. ¿Es un Excel (.xlsx)?' }; }
      const ws = libro.Sheets && libro.Sheets.WEB;
      if (!ws || !RK.es(ws)) return { error: 'Ese Excel no es el del ranking: no tiene su hoja WEB.' };
      let datos;
      try { datos = D.importar(libro); } catch (e) { return { error: e.message }; }
      if (!/^\d{4}-\d{2}$/.test(datos.temporada || '') || !M.ID_OK.test(datos.ajustes.web_id || '')) return { error: 'Al Excel le falta la temporada (como 2026-27) o el identificador del ranking, en la hoja INICIO.' };
      return { datos, web: RK.leer(ws).doc, libro };
    }
    async function revisarPasar(bytes, cual) {
      const caja = $('#rk8-pasar');
      limpiarSalida(); poner(caja);
      const x = leerExcel(bytes);
      if (x.error) { poner(caja, nota(x.error, true)); return; }
      const { datos } = x, { temporada } = datos;
      if (S.temporadas.includes(temporada)) { poner(caja, nota(`La temporada ${temporada} ya está en el panel. Para traer cambios desde un Excel, súbelo en «4. Subir archivo».`, true)); return; }
      const dif = C.comprobar(x.web, datos);
      const cab = [cual ? nota(cual) : null,
        el('p', { class: 'nota' }, el('b', null, `Temporada ${temporada}: `), `${cuentas(datos)}.`)];
      if (dif.length) {
        poner(caja, cab, el('p', { class: 'nota caja', id: 'rk8-no-coincide' }, `No se puede pasar: el cálculo del panel no coincide con el Excel en ${plural(dif.length, 'sitio', 'sitios')}. Abre el Excel, guárdalo y vuelve a elegirlo. Si sigue igual, avisa a quien mantiene la web.`),
          listaLarga(dif.map((d) => `${d.puesto ? `Puesto ${d.puesto} · ` : ''}${d.nombre}: ${d.texto} (Excel / panel)`), 'bloquea', 'rk8-dif'));
        return;
      }
      await leerNombres();
      const web = await webDe(datos), enWeb = web ? SO.comparar(web, RP.documento(datos, NM, S.nombres)) : null;
      const avisos = C.visibles(datos), malos = avisos.filter((a) => a.nivel === '✖'), antiguas = C.correccionesDelApartado6(S.nombres);
      const excel = await M.estadoExcelRanking(temporada, bytes);
      const pasar = boton('Pasar el ranking al panel', () => {
        pasar.disabled = true;
        const no = boton('No', () => { pasar.disabled = false; poner($('#rk8-confirmar')); }, true);
        poner($('#rk8-confirmar'), el('div', { class: 'aviso-accion' },
          el('p', null, el('b', null, `¿Pasar la temporada ${temporada} al panel?`)),
          el('p', null, 'Desde ahora el ranking se cambia aquí. El Excel queda como segunda vía. La web no cambia.')),
        acciones(boton('Sí, pasarlo', () => { poner($('#rk8-confirmar')); pasarAlPanel(datos, bytes, excel); }, false, 'rk8-si'), no));
      }, false, 'rk8-pasar-boton');
      poner(caja, cab,
        el('p', { class: 'nota', id: 'rk8-coincide' }, 'El cálculo del panel coincide con el Excel.'),
        !web ? nota('Este ranking todavía no está en la web.') : !enWeb.length ? nota('La web enseña lo mismo.')
          : [nota(`La web enseña algo distinto en ${plural(enWeb.length, 'jugador', 'jugadores')}. Pasar no cambia la web.`, true),
            el('details', { class: 'sep-10' }, el('summary', null, 'Ver quién y en qué'), lista(enWeb.map((d) => `${d.nombre}: ${d.texto} (web / Excel)`), 'avisa', 'rk8-web'))],
        antiguas ? nota(`En «Nombres y jugadores» hay ${plural(antiguas, 'jugador', 'jugadores')} con la licencia o el nombre del ranking cambiados a mano. Con el ranking en el panel ya no se aplican: corrígelos aquí.`, true) : null,
        malos.length ? nota(`Hay ${plural(malos.length, 'error', 'errores')} (✖). Puedes pasarlo igual y corregirlos aquí. La web no cambiará hasta corregirlos.`, true) : null,
        avisos.length ? listaLarga(avisos.map((a) => `${a.nivel} ${a.texto}`), 'avisa', 'rk8-avisos') : null,
        excel === 'distinto' ? el('p', { class: 'nota caja', id: 'rk8-excel-distinto' }, `En programas-domino ya hay un Ranking_FVD_${temporada}.xlsx distinto: se sustituye por este. El anterior se puede recuperar del historial de GitHub.`) : null,
        acciones(pasar), el('div', { id: 'rk8-confirmar' }));
    }
    async function pasarAlPanel(datos, bytes, excel) {
      const { temporada } = datos, hoy = AR.fechaHoy();
      const conHistorial = { ...datos, historial: [{ fecha: M.ahora(), que: 'Ranking pasado al panel', cambios: [] }] };
      const pasos = [
        { txt: 'Crear los datos del ranking en programas-domino (privado)', fn: () => M.crearDatosRanking(temporada, conHistorial) },
        excel === 'igual' ? null : { txt: 'Guardar el Excel en programas-domino (privado)', fn: () => M.guardarExcelRanking(temporada, bytes) },
        { txt: 'Apuntarlo en la lista de archivos (DESCARGAS.md)', fn: async () => { await M.anotarExcelRankingEnDescargas(temporada, hoy); await M.anotarDatosRankingEnDescargas(temporada, hoy); } },
      ].filter(Boolean);
      await P.correr(pasos, salida(), 'Ranking pasado al panel. La web no ha cambiado.', despuesDeGuardar);
    }
    // Lo que el resto de la página había leído del ranking ya no vale
    async function despuesDeGuardar() {
      P.alGuardar();
      if (AR && AR.refrescar) AR.refrescar();
      await leerTodo();
      await P.cargarTorneos();
    }

    /* ---------- C. corregir un torneo ---------- */
    const TIPOS_TORNEO = [['sp', 'Súper Prestigio'], ['federacion', 'Open de la Federación'], ['asociacion', 'De una asociación']];
    const CATEGORIAS = [['', 'La que salga por el número de parejas'], ['1000', '1000'], ['800', '800'], ['600', '600'], ['400', '400']];
    const CASOS = [['', 'Ninguno'], ['E', 'E · sustituto un rato: los puntos son del titular'], ['10', '10 · puntos por partidas jugadas'], ['9', '9 · abandono: no puntúa'], ['9J1', '9J1 · solo abandonó el jugador 1'], ['9J2', '9J2 · solo abandonó el jugador 2']];
    const fechaCorta = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : 'sin fecha');
    const tituloDe = (t) => t.nombre || 'Torneo sin nombre';
    const vacia = (v) => v === null || v === undefined || v === '';
    const numeroOTexto = (t) => (t === '' ? null : /^\d+$/.test(t) ? Number(t) : t);
    const selector = (id, rotulo, opciones, elegido) => [el('label', { for: id, class: 'etiqueta-campo' }, rotulo),
      el('select', { id }, (opciones.some((o) => o[0] === String(elegido)) ? opciones : [...opciones, [String(elegido), String(elegido)]]).map(([v, t]) => el('option', { value: v, selected: v === String(elegido) }, t)))];
    const filaNum = (f, i) => f.fila || i + 1;
    const equisDe = (col, fila) => C.visibles(S.datos).filter((a) => a.col === col && (fila === undefined || a.fila === fila));

    function vistaTorneos() {
      const t = S.datos.torneos.find((x) => x.col === S.torneo);
      if (t) { pintarTorneo(t); return; }
      S.torneo = null;
      const equis = (col) => equisDe(col).filter((a) => a.nivel === '✖').length;
      const aparte = S.datos.apartados || [];
      poner($('#rk8-caja'), el('h3', { class: 'subtitulo' }, 'Torneos'),
        S.datos.torneos.length ? el('ul', { class: 'vals', id: 'rk8-torneos' }, S.datos.torneos.map((x) => el('li', { class: equis(x.col) ? 'bloquea' : null },
          el('button', { type: 'button', class: 'boton sec rk8-ancho', onclick: () => { S.torneo = x.col; limpiarSalida(); pintarTorneo(x); } },
            `${tituloDe(x)} · ${fechaCorta(x.fecha)} · ${plural(x.resultados.length, 'fila', 'filas')}${equis(x.col) ? ` · ${equis(x.col)} ✖` : ''}`))))
          : nota('Todavía no hay torneos en el ranking.'),
        aparte.length ? [el('h4', null, 'No puntúan'), el('ul', { class: 'vals', id: 'rk8-apartados' }, aparte.map((x, i) => el('li', null, `${tituloDe(x)} · ${fechaCorta(x.fecha)}`,
          acciones(boton('Volver a puntuar', () => revisar($('#rk8-rec-prev'), 'Un torneo vuelve a puntuar', (d) => C.recuperar(d, i)), true))))), el('div', { id: 'rk8-rec-prev', 'aria-live': 'polite' })] : null);
    }

    function pintarTorneo(t) {
      const { col } = t, prev = () => $('#rk8-t-prev');
      const malos = equisDe(col);
      const buscador = campo('rk8-t-buscar', 'Buscar en este torneo', { type: 'search' });
      poner($('#rk8-caja'),
        acciones(boton('← Todos los torneos', () => { S.torneo = null; limpiarSalida(); vistaTorneos(); }, true)),
        el('h3', { class: 'subtitulo' }, tituloDe(t)),
        malos.length ? listaLarga(malos.map((a) => `${a.nivel} ${a.texto}`), 'bloquea', 'rk8-t-avisos') : null,
        formulario('rk8-t', [
          campo('rk8-t-nombre', 'Nombre', { value: t.nombre || '' }), campo('rk8-t-fecha', 'Fecha', { type: 'date', value: t.fecha || '' }),
          selector('rk8-t-tipo', 'Tipo', TIPOS_TORNEO, t.tipo || ''), campo('rk8-t-partidas', 'Partidas', { inputmode: 'numeric', value: vacia(t.partidas) ? '' : t.partidas }),
          selector('rk8-t-cat', 'Categoría', CATEGORIAS, vacia(t.categoria_forzada) ? '' : t.categoria_forzada),
          campo('rk8-t-flic', 'Fecha para las licencias (solo si no es la del torneo)', { type: 'date', value: t.fecha_licencias || '' })],
        () => revisar($('#rk8-t-prev'), 'Corregido un torneo', (d) => C.corregirTorneo(d, col, { nombre: valor('rk8-t-nombre'), fecha: valor('rk8-t-fecha'), tipo: valor('rk8-t-tipo'),
          partidas: numeroOTexto(valor('rk8-t-partidas')), categoria_forzada: numeroOTexto(valor('rk8-t-cat')), fecha_licencias: valor('rk8-t-flic') }))),
        acciones(
          boton('No puntúa', () => revisar(prev(), 'Un torneo deja de puntuar', (d) => C.apartar(d, col, AR.fechaHoy()), nota('Se guarda aparte: lo puedes recuperar cuando quieras.')), true, 'rk8-t-apartar'),
          boton('Quitar del ranking', () => revisar(prev(), 'Quitado un torneo', (d) => C.quitar(d, col), nota('Quitarlo borra sus filas de los datos. Si solo no tiene que contar, usa «No puntúa».', true)), true, 'rk8-t-quitar')),
        el('h4', null, 'Filas'), buscador, el('div', { id: 'rk8-filas' }, t.resultados.map((f, i) => tarjetaFila(t, f, filaNum(f, i)))));
      $('#rk8-t-buscar').addEventListener('input', () => {
        const q = window.LeerPdf.norm(valor('rk8-t-buscar')).split(' ');
        for (const c of $('#rk8-filas').children) c.hidden = !q.every((p) => window.LeerPdf.norm(c.querySelector('h4').textContent + ' ' + c.querySelector('p').textContent).includes(p));
      });
      $('#rk8-caja').scrollIntoView({ block: 'nearest' });
    }
    function tarjetaFila(t, f, fila) {
      const quien = (lic, nombre) => (vacia(lic) && vacia(nombre) ? null : `${vacia(nombre) ? 'sin nombre' : nombre} (${vacia(lic) ? 'sin licencia' : window.MotorRanking.lic(lic) === null ? 'no federado' : conCero(lic)})`);
      const datos = [[quien(f.lic1, f.nombre1), quien(f.lic2, f.nombre2)].filter(Boolean).join(' y '),
        vacia(f.retirada) ? null : `retirada desde la partida ${f.retirada}`,
        quien(f.lic_sust, f.nombre_sust) ? `sustituto: ${quien(f.lic_sust, f.nombre_sust)}` : null,
        vacia(f.caso) ? null : `caso ${f.caso}`].filter(Boolean).join(' · ');
      const equis = equisDe(t.col, fila), editor = el('div', null);
      const corregir = boton('Corregir', () => {
        if (editor.childElementCount) { poner(editor); return; }
        for (const x of $('#rk8-filas').querySelectorAll('[data-editor]')) poner(x);   // una fila abierta cada vez
        poner(editor, formularioFila(t, f, fila));
      }, true);
      editor.dataset.editor = '1';
      return el('div', { class: 'nom-tarjeta', 'data-fila': fila },
        el('h4', null, `Grupo ${f.grupo || '—'} · puesto ${vacia(f.puesto) ? '—' : f.puesto}`), el('p', { class: 'nota sin-margen' }, datos),
        equis.length ? lista(equis.map((a) => `${a.nivel} ${a.texto.slice(a.donde.length + 2)}`), 'bloquea') : null,
        acciones(corregir), editor);
    }
    // Quién es: se busca entre los jugadores del ranking (pone su licencia en la fecha del torneo y su nombre) o se escribe a mano
    function huecoJugador(t, id, rotulo, lic, nombre) {
      const hallados = el('ul', { class: 'vals', 'aria-live': 'polite' });
      const inLic = el('input', { id: `${id}-lic`, type: 'text', autocomplete: 'off', value: vacia(lic) ? '' : lic });
      const inNombre = el('input', { id: `${id}-nombre`, type: 'text', autocomplete: 'off', value: nombre || '' });
      const buscar = el('input', { id: `${id}-buscar`, type: 'search', autocomplete: 'off' });
      buscar.addEventListener('input', () => {
        const q = window.LeerPdf.norm(buscar.value.trim());
        const hay = q.length < 2 ? [] : S.datos.jugadores.filter((j) => q.split(' ').every((p) => window.LeerPdf.norm(nombreCompleto(j)).includes(p)));
        poner(hallados, hay.slice(0, 8).map((j) => el('li', null, el('button', { type: 'button', class: 'boton sec rk8-ancho', onclick: () => {
          const v = C.paraFila(S.datos, j.codigo, t.fecha_licencias || t.fecha);
          inLic.value = v.lic; inNombre.value = v.nombre; buscar.value = ''; poner(hallados);
        } }, nombreCompleto(j)))), hay.length > 8 ? el('li', null, `Y ${hay.length - 8} más: escribe algo más.`) : null);
      });
      return el('fieldset', { class: 'destino' }, el('legend', null, rotulo),
        el('label', { for: `${id}-buscar`, class: 'etiqueta-campo' }, 'Cambiar por otro jugador (buscar por nombre)'), buscar, hallados,
        el('label', { for: `${id}-lic`, class: 'etiqueta-campo' }, 'Licencia (o NO si no está federado)'), inLic,
        el('label', { for: `${id}-nombre`, class: 'etiqueta-campo' }, 'Nombre en el torneo'), inNombre);
    }
    function formularioFila(t, f, fila) {
      const id = 'rk8-f', pareja = !vacia(f.lic2) || !vacia(f.nombre2);
      const licDe = (x) => { const v = valor(x); return v === '' ? null : /^no$/i.test(v) ? 'NO' : numeroOTexto(v.replace(/^46\s*\/\s*/, '')); };
      const conSust = !vacia(f.lic_sust) || !vacia(f.nombre_sust) || !vacia(f.sustituye_a);
      return formulario(id, [
        huecoJugador(t, `${id}-1`, 'Jugador 1', f.lic1, f.nombre1), pareja ? huecoJugador(t, `${id}-2`, 'Jugador 2', f.lic2, f.nombre2) : null,
        el('details', { class: 'sep-10', open: !vacia(f.retirada) || conSust || !vacia(f.caso) }, el('summary', null, 'Retirada o sustitución'),
          campo(`${id}-ret`, 'Retirada desde la partida', { inputmode: 'numeric', value: vacia(f.retirada) ? '' : f.retirada }),
          selector(`${id}-caso`, 'Caso', CASOS, f.caso || ''),
          selector(`${id}-sa`, 'El sustituto juega por', [['', 'No hay sustituto'], ['1', 'El jugador 1'], ['2', 'El jugador 2']], f.sustituye_a || ''),
          huecoJugador(t, `${id}-s`, 'Sustituto', f.lic_sust, f.nombre_sust),
          campo(`${id}-ps`, 'Partidas que jugó el sustituto', { inputmode: 'numeric', value: vacia(f.partidas_sust) ? '' : f.partidas_sust }))],
      () => revisar($('#rk8-f-prev'), 'Corregida una fila de un torneo', (d) => C.corregirFila(d, t.col, fila, {
        lic1: licDe(`${id}-1-lic`), nombre1: valor(`${id}-1-nombre`), ...(pareja ? { lic2: licDe(`${id}-2-lic`), nombre2: valor(`${id}-2-nombre`) } : {}),
        retirada: numeroOTexto(valor(`${id}-ret`)), caso: valor(`${id}-caso`), sustituye_a: numeroOTexto(valor(`${id}-sa`)),
        lic_sust: licDe(`${id}-s-lic`), nombre_sust: valor(`${id}-s-nombre`), partidas_sust: numeroOTexto(valor(`${id}-ps`)) })));
    }

    /* ---------- E. el Excel, segunda vía ---------- */
    function vistaDescargar() {
      poner($('#rk8-caja'), el('h3', { class: 'subtitulo' }, 'Descargar el Excel del ranking'),
        nota('Es el Excel de la Mesa relleno con los datos de ahora. Ábrelo y guárdalo en Excel para que haga sus cuentas.'),
        acciones(boton('Descargar el Excel del ranking', () => tarea('rk-bajar', 'Preparando el Excel…', descargar), false, 'rk8-descargar')), el('div', { id: 'rk8-bajado', 'aria-live': 'polite' }));
    }
    async function descargar() {
      const temporada = S.temporada, x = await M.leerDatosRanking(temporada), plantilla = await M.rankingExcel();
      const caja = $('#rk8-bajado');
      if (!x || !plantilla) { poner(caja, nota('No encuentro en programas-domino el Excel del ranking que hay que rellenar. Avisa a quien mantiene la web.', true)); return; }
      const bytes = await window.ExcelRanking.rellenar(plantilla.bytes, x.datos);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = el('a', { download: `Ranking_FVD_${temporada}.xlsx` });
      a.href = url;   // aquí y no en el(): este enlace es de un archivo hecho en este ordenador
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      poner(caja, nota(`Descargado: Ranking_FVD_${temporada}.xlsx. Lleva nombres y licencias: no lo envíes ni lo subas fuera.`));
    }
    const antesDe = (bytes, datos) => {
      let cuando = null;
      try { const p = XLSX.read(bytes, { type: 'array', bookProps: true }).Props; cuando = p && p.ModifiedDate ? new Date(p.ModifiedDate) : null; } catch (e) { cuando = null; }
      const ultimo = ((datos.historial || [])[0] || {}).fecha;
      return !!(cuando && ultimo && cuando < new Date(ultimo));
    };
    // Un Excel del ranking elegido en «4. Subir archivo». → la frase que se dice allí, o null si hay que seguir como siempre (el ranking no está en el panel)
    async function excelSubido(bytes, nombre) {
      const temporadas = await M.temporadasRanking(), x = leerExcel(bytes);
      if (!temporadas.length) {   // como siempre; y en «8. Ranking» queda a mano para pasarlo al panel
        if (x.error) return null;
        S.subido = { bytes, nombre };
        if (S.leido && !S.datos) pintarPasar();
        return null;
      }
      // Con el ranking en el panel, este Excel no se publica nunca por el camino de antes
      if (x.error) return `El ranking ya se lleva desde el panel y este Excel no se entiende: ${x.error} No he publicado ni guardado nada.`;
      const { temporada } = x.datos, ultima = temporadas[0];
      if (temporada < ultima) {
        const actual = await M.leerDatosRanking(ultima);
        const pisa = !actual || actual.datos.ajustes.web_id === x.datos.ajustes.web_id;
        if (pisa || !temporadas.includes(temporada)) return `Ese Excel es de la temporada ${temporada} y el panel ya lleva la ${ultima}. No lo publico${pisa ? ': pisaría el ranking de la web' : ''}.`;
      }
      S.vista = null; limpiarSalida();
      if (!(await leerTodo())) return 'El ranking ya se lleva desde el panel, pero no he podido leerlo. Mira «8. Ranking».';
      $('#plegar-ranking').open = true;
      if (temporadas.includes(temporada)) await verExcel(bytes, x.datos);
      else { poner($('#rk8-caja'), el('div', { id: 'rk8-pasar', 'aria-live': 'polite' })); await revisarPasar(bytes); }
      $('#paso-ranking').scrollIntoView();
      return `El ranking ya se lleva desde el panel: este Excel no se publica solo. Mira abajo, en «8. Ranking», ${temporadas.includes(temporada) ? 'lo que cambiaría' : `para pasar la temporada ${temporada} al panel`}.`;
    }
    async function verExcel(bytes, delExcel) {
      const { temporada } = delExcel, x = await M.leerDatosRanking(temporada);
      const vista = x.datos, nuevo = C.importarSobre(vista, delExcel), caja = $('#rk8-caja');
      const titulo = el('h3', { class: 'subtitulo' }, `El Excel de la temporada ${temporada}`);
      const dif = C.diferencias(vista, nuevo);
      if (dif.nada) { poner(caja, titulo, el('p', { class: 'nota', id: 'rk8-excel-igual' }, 'Dice lo mismo que el panel. No hay nada que cambiar.')); return; }
      const pierde = Object.values(dif.pierde).some((v) => v.length);
      const malos = C.visibles(nuevo).filter((a) => a.nivel === '✖'), mal = bloqueos(nuevo), publica = !mal.length, cambios = C.cambiosEntre(vista, nuevo);
      const viejo = antesDe(bytes, vista) ? el('p', { class: 'nota caja', id: 'rk8-excel-viejo' }, `⚠ Este Excel es de antes del último cambio hecho en el panel (${instante(vista.historial[0].fecha)}). Si lo traes, ese cambio se puede perder.`) : null;
      const sinNada = { torneos: [], jugadores: [], licencias: [] };
      const perdido = pierde ? el('div', null, verDiferencias({ pierde: dif.pierde, anade: sinNada, cambia: sinNada, ajustes: [] })) : el('p', { class: 'nota', id: 'rk8-nada-perdido' }, el('b', null, 'SE PIERDE: '), 'nada.');
      const traer = boton('Sustituir los datos del panel con este Excel', () => {
        traer.disabled = true;
        poner($('#rk8-confirmar'), el('div', { class: 'aviso-accion' }, el('p', null, el('b', null, pierde ? '¿Seguro? Lo de «SE PIERDE» desaparece del panel.' : '¿Sustituir los datos del panel?'))),
          acciones(boton('Sí, sustituir', () => { poner(caja); guardar(vista, nuevo, 'Traído un Excel del ranking', (d) => C.importarSobre(d, delExcel), publica, temporada,
            [{ txt: 'Guardar el Excel en programas-domino (privado)', fn: async () => { if (await M.estadoExcelRanking(temporada, bytes) !== 'igual') await M.guardarExcelRanking(temporada, bytes); await M.anotarExcelRankingEnDescargas(temporada, AR.fechaHoy()); } }]); }, false, 'rk8-si'),
          boton('No', () => { traer.disabled = false; poner($('#rk8-confirmar')); }, true)));
      }, false, 'rk8-traer');
      poner(caja, titulo, pierde ? [perdido, viejo] : [viejo, perdido],
        verDiferencias({ ...dif, pierde: sinNada }),
        el('h4', null, 'Cómo queda el ranking'),
        cambios.length ? listaLarga(cambios.map(fraseCambio), 'avisa', 'rk8-cambios') : el('p', null, 'Nadie cambia de puesto, puntos ni licencia.'),
        mal.length ? [nota('Los datos se guardan, pero la web no cambiará hasta corregir esto:', true), listaLarga(malos.length ? malos.map((a) => a.texto) : mal, 'bloquea', 'rk8-excel-equis')] : null,
        acciones(traer, boton('No traer nada', () => poner(caja), true)), el('div', { id: 'rk8-confirmar' }));
    }
    window.RankingApartado = { excelSubido };

    /* ---------- F. volver atrás y el historial ---------- */
    function vistaVersiones() {
      const caja = $('#rk8-caja'), nombre = (codigo) => { const j = S.datos.jugadores.find((x) => x.codigo === codigo); return j ? `${j.nombre} ${j.apellido1}` : codigo; };
      const lineaDe = ([codigo, pa, ta, pd, td]) => (pa === null ? `${nombre(codigo)}: entra ${pd}.º con ${td} puntos.` : pd === null ? `${nombre(codigo)}: sale del ranking.` : `${nombre(codigo)}: del ${pa}.º (${ta}) al ${pd}.º (${td}).`);
      const historial = S.datos.historial || [];
      poner(caja, el('h3', { class: 'subtitulo' }, 'Versiones anteriores'),
        nota('Se guardan los datos cada vez que cambian. Elige una para ver en qué se distingue de la de ahora.'),
        el('div', { id: 'rk8-versiones', 'aria-live': 'polite' }, el('p', { class: 'nota' }, 'Buscando las versiones…')),
        el('div', { id: 'rk8-version' }),
        historial.length ? [el('h4', null, 'Historial'), el('ul', { class: 'vals', id: 'rk8-historial' }, historial.map((h) => el('li', null, `${instante(h.fecha)} · ${h.que}`,
          h.cambios.length ? el('details', null, el('summary', null, `Cambian ${plural(h.cambios.length, 'jugador', 'jugadores')}`), el('ul', null, h.cambios.map((c) => el('li', null, lineaDe(c))))) : null)))] : null);
      tarea('rk-versiones', 'Buscando las versiones…', listarVersiones);
    }
    // Lo que se hizo, según el historial: el apunte de la misma hora que el guardado
    const queSeHizo = (fecha) => { const h = (S.datos.historial || []).find((x) => Math.abs(new Date(x.fecha) - new Date(fecha)) < 120000); return h ? h.que : null; };
    async function listarVersiones() {
      const temporada = S.temporada, v = (await M.versionesRanking(temporada)).slice(1), caja = $('#rk8-versiones');
      if (!caja) return;
      poner(caja, v.length ? el('ul', { class: 'vals' }, v.map((x) => el('li', null, el('button', { type: 'button', class: 'boton sec rk8-ancho',
        onclick: () => tarea('rk-version', 'Leyendo esa versión…', () => verVersion(temporada, x)) }, [x.fecha ? instante(x.fecha) : 'Sin fecha', queSeHizo(x.fecha)].filter(Boolean).join(' · ')))))
        : nota('Todavía no hay versiones anteriores.'));
    }
    async function verVersion(temporada, x) {
      const antigua = await M.leerVersionRanking(temporada, x.sha), caja = $('#rk8-version');
      const recuperar = (d) => ({ ...C.copia(antigua), historial: d.historial });
      const vista = S.datos, nuevo = recuperar(vista);
      const dif = C.diferencias(vista, nuevo);
      if (dif.nada) { poner(caja, nota('Esa versión tiene lo mismo que la de ahora.')); return; }
      const cambios = C.cambiosEntre(vista, nuevo), mal = bloqueos(nuevo), publica = !mal.length;
      const boton1 = boton('Recuperar esta versión', () => {
        boton1.disabled = true;
        poner($('#rk8-confirmar'), el('div', { class: 'aviso-accion' }, el('p', null, el('b', null, `¿Volver a como estaba el ${x.fecha ? instante(x.fecha) : ''}? Lo de «SE PIERDE» desaparece.`))),
          acciones(boton('Sí, recuperarla', () => { poner(caja); guardar(vista, nuevo, 'Recuperada una versión anterior', recuperar, publica); }, false, 'rk8-si'),
            boton('No', () => { boton1.disabled = false; poner($('#rk8-confirmar')); }, true)));
      }, false, 'rk8-recuperar');
      poner(caja, el('div', { class: 'aviso-accion', id: 'rk8-como-queda' }, el('p', null, el('b', null, `Al recuperar la del ${x.fecha ? instante(x.fecha) : 'día sin fecha'}:`)),
        verDiferencias(dif), el('h4', null, 'Cómo queda el ranking'),
        cambios.length ? listaLarga(cambios.map(fraseCambio), 'avisa', 'rk8-cambios') : el('p', null, 'Nadie cambia de puesto, puntos ni licencia.'),
        mal.length ? nota('Se guarda, pero la web no cambiará hasta corregir sus errores (✖).', true) : null),
        acciones(boton1, boton('Cancelar', () => poner(caja), true)), el('div', { id: 'rk8-confirmar' }));
      caja.scrollIntoView({ block: 'nearest' });
    }

    $('#plegar-ranking').addEventListener('toggle', () => { if ($('#plegar-ranking').open && !S.leido) cargar(); });
  });
})();
