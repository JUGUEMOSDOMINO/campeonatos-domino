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
    const S = { leido: false, temporadas: [], temporada: null, datos: null, nombres: null, sinNombres: '', web: null };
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
        S.temporada = S.temporadas[0] || null; S.datos = null; S.web = null; S.nombres = null; S.sinNombres = '';
        if (S.temporada) {
          const x = await M.leerDatosRanking(S.temporada);
          S.datos = x && x.datos;
          await leerNombres();
          S.web = await webDe(S.datos);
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
    // ¿La web enseña exactamente lo que sale de estos datos? (sin mirar la hora de publicación)
    const alDia = (datos) => !!S.web && JSON.stringify({ ...documento(datos), publicado: S.web.publicado }) === JSON.stringify(S.web);
    const cuentas = (datos) => `${plural(datos.jugadores.length, 'jugador', 'jugadores')}, ${plural(datos.licencias.length, 'licencia', 'licencias')} y ${plural(datos.torneos.length, 'torneo', 'torneos')}`;

    function pintar() {
      const situacion = (t) => window.Plegables.apartado('plegar-ranking', t);
      if (!S.datos) {
        situacion('sin pasar al panel');
        poner($('#rk8-cab'), nota('El ranking todavía se lleva con el Excel. Al pasarlo al panel, los jugadores, las licencias y las correcciones se hacen aquí.'));
        pintarPasar();
        return;
      }
      situacion(`temporada ${S.temporada}`);
      const h = (S.datos.historial || [])[0];
      poner($('#rk8-cab'),
        el('p', { class: 'nota sin-margen', id: 'rk8-resumen' }, `Temporada ${S.temporada}${S.datos.cerrada ? ' (cerrada)' : ''}: ${cuentas(S.datos)}.${h ? ` Último cambio: ${instante(h.fecha)}, ${h.que.toLowerCase()}.` : ''}`),
        S.sinNombres ? nota(`No he podido leer el archivo de nombres: ${S.sinNombres}`, true) : null);
      poner($('#rk8-caja'));
    }

    /* ---------- A. pasar el ranking al panel ---------- */
    function pintarPasar() {
      const campo = el('input', { type: 'file', id: 'rk8-excel', accept: '.xlsx' });
      campo.addEventListener('change', () => {
        const f = campo.files[0];
        campo.value = '';
        if (f) tarea('rk-excel', 'Leyendo el Excel…', async () => revisarPasar(new Uint8Array(await f.arrayBuffer())));
      });
      const guardado = boton('Usar el guardado en programas-domino', () => tarea('rk-excel', 'Leyendo el Excel…', async () => {
        const x = await M.rankingDelArbitro();
        if (!x) { poner($('#rk8-pasar'), nota('En programas-domino no hay ningún Excel del ranking guardado. Elige el tuyo.', true)); return; }
        await revisarPasar(x.bytes, x.nombre);
      }), true, 'rk8-guardado');
      poner($('#rk8-caja'), el('h3', { class: 'subtitulo' }, 'Pasar el ranking al panel'),
        nota('Elige el Excel del ranking de la Mesa, guardado y con sus cuentas hechas. Se lee en este ordenador y no se publica nada.'),
        el('label', { for: 'rk8-excel', class: 'etiqueta-campo' }, 'El Excel del ranking'), campo, acciones(guardado), el('div', { id: 'rk8-pasar', 'aria-live': 'polite' }));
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
    async function revisarPasar(bytes, nombreGuardado) {
      const caja = $('#rk8-pasar');
      limpiarSalida(); poner(caja);
      const x = leerExcel(bytes);
      if (x.error) { poner(caja, nota(x.error, true)); return; }
      const { datos } = x, { temporada } = datos;
      if (S.temporadas.includes(temporada)) { poner(caja, nota(`La temporada ${temporada} ya está en el panel. Para traer cambios desde un Excel, súbelo en «4. Subir archivo».`, true)); return; }
      const dif = C.comprobar(x.web, datos);
      const cab = [nombreGuardado ? nota(`Excel guardado en programas-domino: ${nombreGuardado}.`) : null,
        el('p', { class: 'nota' }, el('b', null, `Temporada ${temporada}: `), `${cuentas(datos)}.`)];
      if (dif.length) {
        poner(caja, cab, el('p', { class: 'nota caja', id: 'rk8-no-coincide' }, `No se puede pasar: el cálculo del panel no coincide con el Excel en ${plural(dif.length, 'sitio', 'sitios')}. Abre el Excel, guárdalo y vuelve a elegirlo. Si sigue igual, avisa a quien mantiene la web.`),
          listaLarga(dif.map((d) => `${d.puesto ? `Puesto ${d.puesto} · ` : ''}${d.nombre}: ${d.texto} (Excel / panel)`), 'bloquea', 'rk8-dif'));
        return;
      }
      await leerNombres();
      const web = await webDe(datos), enWeb = web ? SO.comparar(web, RP.documento(datos, NM, S.nombres)) : null;
      const avisos = C.avisos(datos), malos = avisos.filter((a) => a.nivel === '✖'), antiguas = C.correccionesDelApartado6(S.nombres);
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

    $('#plegar-ranking').addEventListener('toggle', () => { if ($('#plegar-ranking').open && !S.leido) cargar(); });
  });
})();
