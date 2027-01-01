/* Campeonatos de dominó · web pública. Lee los JSON del contrato (datos/…), cifrados con la contraseña de la web (assets/cifra.js), y pinta todo como texto. */
(function () {
  'use strict';

  /* ---------- utilidades ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const Buscar = window.Buscar;
  // Un enlace con esquema (https://…) o de otro origen solo vale si es https; y entonces lleva rel="noopener noreferrer".
  const CON_ESQUEMA = /^([a-z][a-z0-9+.-]*:|\/\/)/i;
  const enlaceSeguro = (v) => !CON_ESQUEMA.test(String(v)) || /^https:\/\/[^\s/]/i.test(String(v));
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'href' && !enlaceSeguro(v)) continue;
      else e.setAttribute(k, v === true ? '' : v);
    }
    if (e.tagName === 'A' && CON_ESQUEMA.test(e.getAttribute('href') || '')) e.setAttribute('rel', 'noopener noreferrer');
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;
      e.append(k.nodeType ? k : document.createTextNode(String(k)));
    }
    return e;
  }
  const poner = (cont, ...kids) => cont.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const pad = (n) => String(n).padStart(2, '0');
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function partesFecha(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? { a: +m[1], m: +m[2], d: +m[3] } : null;
  }
  function fechaLarga(iso) {
    const f = partesFecha(iso);
    return f ? `${f.d} de ${MESES[f.m - 1]} de ${f.a}` : '';
  }
  const corta = (iso) => { const f = partesFecha(iso); return f ? `${pad(f.d)}/${pad(f.m)}` : ''; };
  function instante(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const signo = (n) => (n == null ? '' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');

  const TIPOS = {
    sp: { nombre: 'Super-Prestigio', jornada: 'Jornada', unidad: 'pareja', unidades: 'parejas', gan: 'Encuentros ganados' },
    parejas: { nombre: 'Parejas', jornada: 'Partida', unidad: 'pareja', unidades: 'parejas', gan: 'Partidas ganadas' },
    individual: { nombre: 'Individual', jornada: 'Partida', unidad: 'jugador', unidades: 'jugadores', gan: 'Partidas ganadas' },
    ranking: { nombre: 'Ranking', jornada: 'Torneos', unidad: 'jugador', unidades: 'jugadores', gan: 'Puntos' },
    equipos: { nombre: 'Equipos', jornada: 'Jornada', unidad: 'equipo', unidades: 'equipos', gan: 'Puntos' },
  };
  const tipoDe = (t) => TIPOS[t] || TIPOS.parejas;
  // Tipos de campeonato cuyos jugadores envían el resultado desde resultado.html. Para añadir otro, una palabra más aquí.
  // «parejas» también es el tipo de torneos que no usan envíos: el botón de la portada solo sale si el campeonato tiene sus envíos abiertos (existe datos/<id>/envios.json, ver hayEnvios). El SP no pasa por ahí.
  const TIPOS_CON_ENVIOS = ['sp', 'parejas', 'equipos'];
  // Tipos que van aparte: sus jugadores no entran en el buscador de la portada (ni en el de otros campeonatos), en la ficha del ranking ni en la revisión de nombres de la mesa. Se cambia aquí.
  const TIPOS_APARTE = ['equipos'];
  const conJugadores = (t) => t.tipo !== 'ranking' && !TIPOS_APARTE.includes(t.tipo);

  /* ---------- datos ---------- */
  const qs = new URLSearchParams(location.search);
  let BASE = 'datos';
  const d = qs.get('d');
  // torneo.html?t=<id>&borrador=1 lee de campeonatos-borradores por la API de GitHub, con el token de este navegador (assets/mesa.js).
  const BORRADOR = qs.get('borrador') === '1' && ['torneo', 'ranking'].includes(document.body.dataset.pagina);
  if (d && !BORRADOR && /^datos(\/[a-z0-9_-]+)+$/.test(d)) BASE = d;
  const ES_PRUEBA = BASE !== 'datos';

  function url(pagina, params) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params || {})) if (v != null && v !== '') p.set(k, v);
    if (ES_PRUEBA) p.set('d', BASE);
    if (BORRADOR && (pagina === 'torneo.html' || pagina === 'ranking.html')) p.set('borrador', '1');
    const s = p.toString();
    return pagina + (s ? '?' + s : '');
  }
  // Todo lo publicado es un sobre cifrado: sin la clave no se lee nada, y un archivo en claro no se acepta.
  let CLAVE = null;
  async function leerSobre(ruta, fresco) {
    const r = await fetch(ruta, fresco ? { cache: 'no-cache' } : undefined);
    if (!r.ok) throw new Error(ruta + ' ' + r.status);
    return Cifra.descifrar(CLAVE, await r.json());
  }
  async function leer(ruta, fresco) {
    if (BORRADOR) {
      const f = await window.Mesa.leer('borr', ruta.split('?')[0]);
      if (!f) throw new Error(ruta + ' 404');
      return f.json;
    }
    return JSON.parse(new TextDecoder().decode(await leerSobre(ruta, fresco)));
  }
  const rutaJornada = (id, n, v) => `${BASE}/${id}/jornada_${pad(n)}.json` + (v ? '?v=' + encodeURIComponent(v) : '');

  function bandaPrueba() {
    if (!ES_PRUEBA) return;
    document.body.prepend(el('div', { class: 'banda-prueba' }, 'Datos de prueba: ningún campeonato de esta página existe de verdad.'));
  }

  /* ---------- contraseña ---------- */
  // Mientras no hay clave, «main» enseña solo el candado; al abrir, vuelve lo que había.
  let tapado = null;
  function candado(...kids) {
    const main = $('main');
    if (!tapado) tapado = [...main.childNodes];
    const bus = $('.buscador'); if (bus) bus.hidden = true;
    poner(main, el('section', { id: 'candado', class: 'candado', 'aria-labelledby': 't-candado' }, kids));
  }
  function destapar() {
    if (tapado) $('main').replaceChildren(...tapado);
    tapado = null;
    const bus = $('.buscador'); if (bus) bus.hidden = false;
    const pie = $('.pie-in');
    if (pie && !$('#olvidar-clave')) {
      pie.append(el('p', null, el('button', { type: 'button', id: 'olvidar-clave', class: 'boton sec', onclick: () => { Cifra.olvidarClave(BASE); location.reload(); } }, 'Olvidar contraseña en este dispositivo')));
    }
  }
    function pantallaClave(cj, cambio, listo) {
    const campo = el('input', { id: 'clave', type: 'password', autocomplete: 'current-password', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', required: true });
    const btnOjo = el('button', {
      type: 'button',
      class: 'btn-ojo',
      'aria-label': 'Mostrar contraseña',
      'aria-pressed': 'false',
      onclick: () => {
        const ver = campo.type === 'password';
        campo.type = ver ? 'text' : 'password';
        btnOjo.setAttribute('aria-pressed', String(ver));
        btnOjo.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña');
        btnOjo.textContent = ver ? '🙈' : '👁️';
        campo.focus();
      }
    }, '👁️');
    const envoltorioClave = el('div', { class: 'campo-clave' }, campo, btnOjo);
    const recordar = el('input', { id: 'recordar', type: 'checkbox', checked: true });
    const msg = el('p', { id: 'clave-msg', class: 'nota', 'aria-live': 'polite' });
    const boton = el('button', { type: 'submit', class: 'boton' }, 'Entrar');
    const form = el('form', { id: 'form-clave' },
      el('label', { for: 'clave' }, 'Contraseña'), envoltorioClave,
      el('label', { class: 'opcion' }, recordar, el('span', null, 'Recordar en este dispositivo')),
      el('p', { class: 'nota sin-margen' }, 'Si este móvil u ordenador lo usa más gente, desmarca la casilla y la web te la volverá a pedir al cerrar la pestaña.'),
      el('div', { class: 'acciones' }, boton), msg);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      boton.disabled = true; msg.className = 'nota'; msg.textContent = 'Comprobando…';
      let k = null;
      try { k = await Cifra.abrir(campo.value.trim(), cj); } catch (e) { k = null; }
      if (!k) {
        msg.className = 'nota caja'; msg.textContent = 'Esa contraseña no es la correcta. Revísala y vuelve a probar.';
        boton.disabled = false; campo.select(); return;
      }
      await Cifra.guardarClave(BASE, k, recordar.checked);
      CLAVE = k; destapar(); listo(true);
    });
    candado(el('h2', { id: 't-candado' }, 'Esta web tiene contraseña'),
      el('p', null, cambio ? 'La contraseña de la web ha cambiado. Escribe la nueva.' : 'Los resultados solo los ven los jugadores. Escribe la contraseña que te ha dado la mesa de control.'),
      form);
    campo.focus();
  }
  /* Resuelve true cuando hay clave (guardada o recién escrita). Sin datos/clave.json, la web aún no está cifrada: no enseña nada. */
  async function desbloquear() {
    let cj = null;
    try {
      const r = await fetch(`${BASE}/clave.json?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-cache' }); // ?t= salta la caché de Pages tras un cambio de contraseña
      if (r.ok) cj = await r.json(); else if (r.status !== 404) throw new Error(String(r.status));
    } catch (e) {
      candado(el('p', { class: 'aviso alerta' }, 'No se ha podido abrir la web. Comprueba la conexión y prueba otra vez dentro de un minuto.'));
      return false;
    }
    if (!cj) { candado(el('h2', { id: 't-candado' }, 'Estamos preparando la web'), el('p', null, 'Vuelve a entrar dentro de un rato.')); return false; }
    const guardada = await Cifra.cargarClave(BASE);
    if (guardada && await Cifra.comprobar(guardada, cj)) { CLAVE = guardada; destapar(); return true; }
    if (guardada) Cifra.olvidarClave(BASE);
    return new Promise((listo) => pantallaClave(cj, !!guardada, listo));
  }

  /* ---------- nombres ---------- */
  // Cada persona sale entera, tal como se registró (contrato 1.1: con segundo apellido si lo puso). El nombre corto de la pareja («Pons-Mas») sigue con el primer apellido.
  const completoDe = (p, n) => [p['j' + n + '_nombre'], p['j' + n + '_apellido1'], p['j' + n + '_apellido2']].filter(Boolean).join(' ');
  const nombreLargo = (p) => (p.j2_nombre ? `${completoDe(p, 1)} y ${completoDe(p, 2)}` : completoDe(p, 1));

  /* =====================================================================
     PORTADA
     ===================================================================== */
  const ESTADOS = { en_juego: 'En juego', proximo: 'Próximo', terminado: 'Terminado' };

  function tarjeta(t) {
    const tp = tipoDe(t.tipo);
    // Una clasificación de organizador «en juego» (Access, PDF u hoja) trae el número de partida como total: el total real no se sabe, así que se dice solo «Partida N».
    const sinTotal = t.estado === 'en_juego' && t.tipo === 'parejas' && t.jornada_actual === t.n_jornadas;
    const partes = [sinTotal ? `${tp.jornada} ${t.jornada_actual}` : `${tp.jornada} ${t.jornada_actual} de ${t.n_jornadas}`, `${t.n_participantes} ${tp.unidades}`];
    if (t.estado === 'terminado' && t.ganador) partes.push(`ganó ${t.ganador.corto}`);
    const enviar = (t.estado === 'en_juego' || (t.tipo === 'equipos' && t.estado === 'proximo')) && TIPOS_CON_ENVIOS.includes(t.tipo);   // el botón va junto a la tarjeta, no dentro: un enlace dentro de otro no vale
    const boton = (texto = 'Enviar resultado', parte) => el('a', { class: 'boton sec boton-enviar', href: url('resultado.html', { t: t.id, parte }) }, texto);
    // Equipos: la alineación y el resultado, cada uno con su botón (los dos abren resultado.html en su parte)
    const botones = () => (t.tipo === 'equipos' ? el('div', { class: 'acciones' }, boton('Enviar alineación', 'alineacion'), boton('Enviar resultado', 'resultado')) : boton());
    const li = el('li', null, el('a', { class: 'tarjeta', href: url('torneo.html', { t: t.id }) },
      el('div', null,
        el('h3', null, t.nombre),
        el('div', { class: 'linea' },
          el('span', { class: 'etiqueta ' + (t.estado === 'en_juego' ? 'vivo' : t.estado === 'terminado' ? 'fin' : '') }, ESTADOS[t.estado] || t.estado),
          tp.nombre + (t.temporada ? ' ' + t.temporada : '') + ' · ' + partes.join(' · ')))),
      enviar && t.tipo === 'sp' ? boton() : null);
    if (enviar && t.tipo !== 'sp') hayEnvios(t.id).then((si) => { if (si) li.append(botones()); });   // parejas y equipos: el botón sale cuando la mesa abre los envíos de ese campeonato
    return li;
  }
  function tarjetaRanking(t) {
    const partes = [t.temporada && 'Temporada ' + t.temporada, `${t.jornada_actual} ${t.jornada_actual === 1 ? 'torneo completado' : 'torneos completados'}`, `${t.n_participantes} jugadores`].filter(Boolean);
    return el('li', null, el('a', { class: 'tarjeta', href: url('ranking.html', { r: t.id }) },
      el('div', null,
        el('h3', null, t.nombre),
        el('div', { class: 'linea' },
          el('span', { class: 'etiqueta ' + (t.estado === 'en_juego' ? 'vivo' : t.estado === 'terminado' ? 'fin' : '') }, ESTADOS[t.estado] || t.estado),
          partes.join(' · ')))));
  }
  async function portada() {
    const lista = $('#lista');
    let indice;
    try {
      indice = await leer(`${BASE}/indice.json`, true);
    } catch (e) {
      lista.replaceChildren(el('p', { class: 'aviso alerta' }, 'No se ha podido cargar la lista de campeonatos. Prueba otra vez dentro de un minuto.'));
      return;
    }
    const todos = indice.torneos || [];
    const rks = todos.filter((t) => t.tipo === 'ranking'), ts = todos.filter((t) => t.tipo !== 'ranking');
    const ranking = rks.length ? [el('h2', { class: 'seccion' }, 'Ranking'), el('ul', { class: 'tarjetas' }, rks.map(tarjetaRanking))] : [];
    if (!ts.length) {
      lista.replaceChildren(...ranking, el('p', { class: 'vacio' }, 'Todavía no hay campeonatos publicados.'));
    } else {
      const grupos = [['en_juego', 'En juego'], ['proximo', 'Próximos'], ['terminado', 'Terminados']];
      lista.replaceChildren(...ranking, ...grupos.flatMap(([est, tit]) => {
        const g = ts.filter((t) => t.estado === est);
        return g.length ? [el('h2', { class: 'seccion' }, tit), el('ul', { class: 'tarjetas' }, g.map(tarjeta))] : [];
      }));
    }
    iniciarBuscador(ts, rks);
    const TXT_VER_LIBRO = '+ Ver libro JUGUEMOS DOMINÓ';
    const libro = anuncioLibro();
    libro.hidden = true;

    const btnLibro = el('button', {
      type: 'button',
      class: 'boton',
      onclick: () => {
        libro.hidden = !libro.hidden;
        btnLibro.textContent = libro.hidden ? TXT_VER_LIBRO : '- Ocultar libro';
  }
}, TXT_VER_LIBRO);
   const bannerCal = $('.banner-cal');
lista.after(bannerCal, btnLibro, libro);

 }
  /* ---------- buscador de jugador ---------- */
  // La búsqueda (nombres sin tildes, a medias, con erratas; licencias) es la de assets/buscar.js, la misma que usa el ranking.
  const ESPERA_BUSCAR = 150;
  const resaltado = (texto, consulta) => Buscar.partes(texto, consulta).map((x) => (x.marca ? el('mark', null, x.texto) : x.texto));
  // Lo que comparten la portada y el torneo. El ranking publicado: se carga en segundo plano y, si no carga, es null (se busca como si no hubiera ranking, sin avisos).
  const leerRanking = (t) => leer(`${BASE}/${t.id}/actual.json`, true).then((a) => (a && Array.isArray(a.ranking) ? { t, a } : null)).catch(() => null);
  const rankingDe = (ix) => { const t = ((ix && ix.torneos) || []).find((x) => x.tipo === 'ranking'); return t ? leerRanking(t) : null; };
  const otrosNombres = (f) => (Array.isArray(f.otros_nombres) ? f.otros_nombres.map((x) => x && x.nombre).filter((n) => typeof n === 'string' && n) : []);
  // Las filas del ranking para unir personas y buscar: el nombre de licencia, sus otros nombres y sus licencias (esas solo sirven para buscar: no se enseñan nunca).
  // Los códigos de persona de la web (datos/personas.json, cifrado como todo lo demás). Si no está o no se entiende, la web sigue como si no hubiera códigos: se une por nombre.
  let PJ = null, cargadoPJ = null;
  const cargarPersonas = () => cargadoPJ || (cargadoPJ = leer(`${BASE}/personas.json`, true).then((d) => { const l = window.Persona ? window.Persona.leer(d) : { error: 1 }; return (PJ = l.error ? null : l.datos); }).catch(() => null));
  // El código vigente (siguiendo los alias de personas.json). Sin personas.json, o si no se entiende, vale el código tal cual (si es un código): la ficha del ranking sigue ofreciendo «Soy yo».
  const vigente = (c) => (window.Persona && c ? (PJ ? window.Persona.resolver(PJ, c) : window.Persona.normalizar(c)) : null);
  // El código de la persona que juega como jugador `k` (1 o 2) de la pareja o puesto `id` de un campeonato.
  const codigoDe = (torneo, id, k) => { const e = PJ && Object.hasOwn(PJ.torneos, torneo) ? PJ.torneos[torneo] : null; return e && e[String(id)] ? vigente(e[String(id)][k - 1]) : null; };
  // «Soy yo» de toda la web (assets/cifra.js): solo el código de persona, en este navegador. Se usa el vigente por si ese código se unió a otro.
  const miCodigo = () => { const c = window.Cifra.yoGuardado(); return c ? vigente(c) || c : null; };
  const BOTONES_YO = new Set();
  let alCambiarYo = null;                                                        // la página que enseña «tu ficha» se repinta cuando cambia
  function refrescarYo() { for (const x of [...BOTONES_YO]) { if (!x.b.isConnected) BOTONES_YO.delete(x); else x.pintar(); } if (alCambiarYo) alCambiarYo(); }
  // El botón junto al nombre de una persona con código: «Soy yo» guarda ese código, «No soy yo» lo borra. Todos los botones de la página se ponen al día a la vez.
  function botonYo(codigo) {
    const b = el('button', { type: 'button', class: 'boton sec soy-yo' }), x = { b, pintar: () => { b.textContent = miCodigo() === codigo ? 'No soy yo' : 'Soy yo'; } };
    b.addEventListener('click', () => { if (miCodigo() === codigo) window.Cifra.olvidarYo(); else window.Cifra.guardarYo(codigo); refrescarYo(); });
    BOTONES_YO.add(x); x.pintar();
    return b;
  }
  const filasDeRanking = (rk) => (rk ? rk.a.ranking.map((f, i) => ({ f, n: i + 1, codigo: vigente(f.codigo), nombres: [nombreRk(f), ...otrosNombres(f)],
    licencias: [{ texto: f.licencia, tipo: 'actual' }, { texto: f.licencia_ant, tipo: 'anterior' }] })) : []);
  // Los apartados 1 y 2 de la tarjeta de persona: «Ver ficha completa» (la misma ficha que sale al tocar su nombre en ranking.html: ranking.html?r=<id>&j=<fila>) y su línea de ranking.
  const apartadosRanking = ({ t, f, n }) => [
    el('a', { class: 'boton ver-ficha', href: url('ranking.html', { r: t.id, j: n }) }, 'Ver ficha completa'),
    el('div', { class: 'apartado apartado-ranking' }, el('h4', null, 'Ranking'),
      el('a', { class: 'caja-enlace', href: url('ranking.html', { r: t.id }) },        // un recuadro que lleva al ranking, como cada campeonato lleva a su torneo
        el('b', null, `Ranking FVD${t.temporada ? ' ' + t.temporada : ''}`.toUpperCase()),
        el('span', { class: 'puesto' }, [`Puesto ${f.puesto}`, typeof f.total === 'number' ? `${f.total} puntos` : null].filter(Boolean).join(' · '))))];
  // El índice de personas de todos los campeonatos y del ranking, y su tarjeta: lo usan la portada y, cuando alguien no está en el torneo abierto, torneo.html.
  function crearBuscadorGlobal(torneos, rankings) {
    torneos = torneos.filter(conJugadores);
    let cargado = null; // promesa con los actual.json
    const cargar = () => cargado || (cargado = Promise.all(torneos.map((t) =>
      leer(`${BASE}/${t.id}/actual.json`, true).catch(() => null))).then((x) => x.filter(Boolean)));
    // Los rankings se cargan en segundo plano al abrir la portada (para unir personas y para buscar por licencia). Si alguno falla, simplemente no está.
    const cargarRk = () => cargadoRk;
    const cargadoRk = Promise.all((rankings || []).slice(0, 1).map(leerRanking)).then((x) => x.filter(Boolean));

    // quién jugó dónde: una entrada por persona y torneo
    function personasDe(a) {
      const out = [];
      const subs = a.sustituciones || [];
      for (const p of a.participantes) {
        for (const n of [1, 2]) {
          const nombre = p['j' + n + '_nombre'], ap = p['j' + n + '_apellido1'];
          if (!nombre) continue;
          const sub = subs.find((s) => s.id === p.id && s.entra_nombre === nombre && s.entra_apellido1 === ap);
          out.push({ nombre, ap, n, completo: completoDe(p, n), p, nota: sub ? { tipo: 'entra', s: sub } : null });
        }
      }
      for (const s of subs) {
        const p = a.participantes.find((x) => x.id === s.id);
        if (p) out.push({ nombre: s.sale_nombre, ap: s.sale_apellido1, completo: [s.sale_nombre, s.sale_apellido1].filter(Boolean).join(' '), p, nota: { tipo: 'sale', s } });
      }
      return out;
    }

    async function puestoDe(a, id) {
      const js = a.jornadas || [];
      const ult = js.filter((j) => j.completa).map((j) => j.numero).sort((x, y) => y - x)[0];
      if (!ult) return null;
      let jd = a;
      if (!(a.jornada.numero === ult && a.jornada.completa)) {
        try { const meta = js.find((j) => j.numero === ult); jd = await leer(rutaJornada(a.torneo.id, ult, meta && meta.publicado)); } catch (e) { return null; }
      }
      const fila = jd.clasificacion.find((r) => r.id === id);
      return fila ? { puesto: fila.puesto, grupo: fila.grupo, hay_b: jd.clasificacion.some((r) => r.grupo === 'B'), jornada: ult, n: jd.clasificacion.filter((r) => r.grupo === fila.grupo).length } : null;
    }

    // Una persona por tarjeta: la del ranking (si el ranking la identifica) con todos sus campeonatos, o el nombre entero tal como se registró. El índice va por orden alfabético, para que a igualdad salgan así.
    let indice = null;
    async function indiceDe() {
      if (indice) return indice;
      const [as, rks] = await Promise.all([cargar(), cargarRk(), cargarPersonas()]);
      const rk = rks[0] || null;                                                         // sin ranking publicado o si no carga: [] y todo sigue como antes
      const registros = as.flatMap((a) => personasDe(a).map((per) => ({ nombre: per.completo, a, per, codigo: per.nota && per.nota.tipo === 'sale' ? null : codigoDe(a.torneo.id, per.p.id, per.n) })));
      const personas = Buscar.unirPersonas(filasDeRanking(rk), registros).map((x) => {
        const formas = [...new Set(x.registros.map((r) => r.nombre))];
        const nombres = [x.nombre, ...(x.fila ? x.fila.nombres.slice(1) : []), ...formas.filter((n) => norm(n) !== norm(x.nombre))];
        // la licencia solo sirve para encontrar a la persona; la tarjeta no la enseña. Quien está en el ranking va antes que quien solo está en campeonatos.
        return { nombre: x.nombre, nombres, items: x.registros, rk: x.fila ? { t: rk.t, f: x.fila.f, n: x.fila.n } : null, licencias: x.fila ? x.fila.licencias : [], prioridad: !!x.fila, codigo: x.codigo || null };
      });
      return (indice = Buscar.indexar(personas.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))));
    }
    function tarjetaGrupo(g, texto) {
      const ul = el('ul');
      g.items.sort((x, y) => (y.a.torneo.fecha || '').localeCompare(x.a.torneo.fecha || ''));
      for (const { a, per } of g.items) {
        const t = a.torneo, tp = tipoDe(t.tipo);
        const compa = a.participantes.length && per.p.j2_nombre
          ? [1, 2].filter((n) => completoDe(per.p, n) !== per.completo).map((n) => completoDe(per.p, n)).join('') : '';
        const detalle = el('span', null);
        const linea = [`${tp.unidad[0].toUpperCase() + tp.unidad.slice(1)} ${per.p.id}`];
        if (per.p.corto && t.tipo !== 'individual') linea.push(per.p.corto);
        if (compa && !per.nota) linea.push(`con ${compa}`);
        detalle.append(linea.join(' · '));
        if (norm(per.completo) !== norm(g.nombre)) detalle.append(el('span', { class: 'inscrito' }, `inscrito como «${per.completo}»`));
        if (per.nota) {
          const s = per.nota.s;
          detalle.append(el('span', null, per.nota.tipo === 'sale'
            ? `Jugó hasta la ${tp.jornada.toLowerCase()} ${s.desde - 1}; le sustituyó ${s.entra_nombre} ${s.entra_apellido1}.`
            : `Entró en la ${tp.jornada.toLowerCase()} ${s.desde} en lugar de ${s.sale_nombre} ${s.sale_apellido1}.`));
        }
        const pu = el('span', { class: 'puesto' }, '…');
        detalle.append(pu);
        const puesto = puestoDe(a, per.p.id);
        puesto.then((r) => {
          const campeon = r && r.puesto === 1 && r.grupo === 'A' && t.estado === 'terminado';
          pu.textContent = !r ? 'Aún sin clasificación' : (campeon ? 'Campeones · ' : '') + `${r.puesto}.º${r.hay_b ? ' del grupo ' + r.grupo : ''} de ${r.n} tras la ${tp.jornada.toLowerCase()} ${r.jornada}`;
        });
        const enlace = el('a', { href: url('torneo.html', { t: t.id, ver: 'clasificacion', p: per.p.id }) },
          el('b', null, t.nombre + (t.temporada ? ' · ' + t.temporada : '')), detalle);
        puesto.then((r) => { if (r && r.hay_b && r.grupo === 'B') enlace.href = url('torneo.html', { t: t.id, ver: 'clasificacion', g: 'B', p: per.p.id }); });
        ul.append(el('li', null, enlace));
      }
      // tres apartados, siempre en este orden: 1 Ver ficha completa, 2 Ranking, 3 Campeonatos (cada uno solo si la persona lo tiene)
      return el('div', { class: 'persona' }, el('div', { class: 'persona-cab' }, el('h3', null, resaltado(g.nombre, texto)), g.codigo ? botonYo(g.codigo) : null), g.rk ? apartadosRanking(g.rk) : null,
        g.items.length ? el('div', { class: 'apartado apartado-campeonatos' }, el('h4', null, 'Campeonatos'), ul) : null);
    }
    const masQue = (n) => (n > 0 ? el('p', { class: 'buscar-mas' }, `y ${n} más`) : null);

    return { cargar, indiceDe, tarjetaGrupo, masQue };
  }

  function iniciarBuscador(torneos, rankings) {
    const entrada = $('#buscar');
    const salida = $('#resultados');
    entrada.placeholder = Buscar.TEXTOS.ejemplo; $('.buscador .pista').textContent = Buscar.TEXTOS.ayuda;
    const { cargar, indiceDe, tarjetaGrupo, masQue } = crearBuscadorGlobal(torneos, rankings);
    async function buscar() {
      const texto = entrada.value;
      if (!Buscar.suficiente(texto)) { salida.replaceChildren(); return; }
      salida.replaceChildren(el('p', { class: 'aviso' }, 'Buscando…'));
      const dePrisa = norm(texto);
      // el nombre y la licencia se buscan igual: por el mismo índice, que ya une a cada persona del ranking con sus campeonatos
      const hechos = await (async () => {
        const ix = await indiceDe();
        const r = Buscar.consultar(ix, texto);
        if (!r.total) {
          const sug = r.sugerencia;
          return [el('p', { class: 'aviso' }, Buscar.TEXTOS.sinResultado(texto),
            sug ? [' ', el('button', { type: 'button', class: 'quizas', onclick: () => { entrada.value = sug.item.nombre; buscar(); } }, `¿Quizás ${sug.item.nombre}?`)] : null)];
        }
        return [...r.resultados.map((x) => tarjetaGrupo(x.item, texto)), masQue(r.mas)];
      })();
      if (norm(entrada.value) !== dePrisa) return; // el usuario ya escribió otra cosa
      salida.replaceChildren(...hechos.filter(Boolean));
    }
    let espera;
    entrada.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(buscar, ESPERA_BUSCAR); });
    entrada.addEventListener('focus', cargar, { once: true });
  }

  /* =====================================================================
     PÁGINA DE TORNEO
     ===================================================================== */
  const PESTANAS = [['resumen', 'Resumen'], ['clasificacion', 'Clasificación'], ['mesas', 'Partidas'], ['parejas', 'Parejas'], ['folleto', 'Calendario'], ['normativa', 'Bases del campeonato']];
  const ANTIGUAS = { emparejamientos: 'mesas', resultados: 'mesas', linea: 'folleto' }; // enlaces de antes del cambio de pestañas
  const E = { id: null, actual: null, cache: new Map(), ver: 'resumen', j: null, g: null, p: null, q: '', quien: '', tabs: PESTANAS };
  // Un campeonato publicado solo con su clasificación final (de la Hoja de resumen, el Excel o el PDF de Access de un organizador) no trae mesas: no tiene Partidas.
  // Lo demás se saca de la clasificación: Resumen (podio y ficha con el puesto final), Parejas, Calendario (la fecha del torneo) y Normativa si la hay.
  const soloClasificacion = (a) => Array.isArray(a.emparejamientos) && a.emparejamientos.length === 0;
  // ¿hay normativa? Se pregunta una vez (un 404 es lo normal: el campeonato no tiene)
  const hayNormativa = () => (E.normativa = E.normativa || (BORRADOR ? Promise.resolve(false) : fetch(`${BASE}/${E.id}/normativa.pdf.cifrado`, { method: 'HEAD', cache: 'no-cache' }).then((r) => r.ok, () => false)));
  // ¿tiene este campeonato los envíos abiertos? Existe datos/<id>/envios.json (lo crea el paso 7 de la mesa de control). Un 404 es lo normal: no los usa.
  const enviosAbiertos = {};
  const hayEnvios = (id) => (enviosAbiertos[id] = enviosAbiertos[id] || (BORRADOR ? Promise.resolve(false) : fetch(`${BASE}/${id}/envios.json`, { method: 'HEAD', cache: 'no-cache' }).then((r) => r.ok, () => false)));   // un borrador no pide nada a la web pública
  // Las pestañas con algo que enseñar. Se calcula antes de pintar porque Bases del campeonato necesita preguntar.
  const esEquipos = () => E.actual.torneo.tipo === 'equipos' && !!window.EquiposWeb;
  async function pestanasVisibles() {
    if (esEquipos()) return window.EquiposWeb.pestanas(await hayNormativa());
    if (!soloClasificacion(E.actual)) return PESTANAS;
    const hay = await hayNormativa(), conFecha = !!partesFecha(E.actual.torneo.fecha);
    return PESTANAS.filter(([k]) => k !== 'mesas' && (k !== 'normativa' || hay) && (k !== 'folleto' || conFecha));    // sin pestañas vacías
  }

  function leerUrl() {
    const x = new URLSearchParams(location.search);
    E.id = x.get('t');
    const v = ANTIGUAS[x.get('ver')] || x.get('ver');
    E.ver = PESTANAS.concat(window.EquiposWeb ? window.EquiposWeb.PESTANAS : []).some((t) => t[0] === v) ? v : 'resumen';   // las de equipos, en assets/equipos-web.js
    E.j = +x.get('j') || null;
    E.g = ['A', 'B'].includes(x.get('g')) ? x.get('g') : null;   // sin g: el grupo de la persona buscada (?p=), o el A
    E.p = +x.get('p') || null;
  }
  function irA(cambios, empujar) {
    Object.assign(E, cambios);
    const nueva = url('torneo.html', { t: E.id, ver: E.ver === 'resumen' ? '' : E.ver, j: E.j, g: E.g, p: E.p });
    if (empujar) history.pushState(null, '', nueva); else history.replaceState(null, '', nueva);
    pintar();
  }

  const jornadasDe = (a) => (a.jornadas && a.jornadas.length ? a.jornadas : [{ numero: a.jornada.numero, completa: a.jornada.completa, publicado: a.publicado }]).slice().sort((x, y) => x.numero - y.numero);
  const ultimaCompleta = (a) => { const c = jornadasDe(a).filter((j) => j.completa); return c.length ? c[c.length - 1].numero : null; };
  // En vivo (como el Excel): en cuanto la jornada publicada tiene un resultado, su clasificación es la que se ve,
  // con ⏳ en quien aún no ha jugado (`pendiente`, cifras de antes). Sin resultados, se ve la última cerrada.
  const conResultado = (jd) => !jd.jornada.completa && jd.emparejamientos.some((m) => ['jugada', 'incomparecencia', 'nd'].includes(m.estado));

  async function datosJornada(n) {
    const a = E.actual;
    if (n === a.jornada.numero) return a;
    if (E.cache.has(n)) return E.cache.get(n);
    const meta = jornadasDe(a).find((j) => j.numero === n);
    const jd = await leer(rutaJornada(E.id, n, meta && meta.publicado));
    E.cache.set(n, jd);
    return jd;
  }

  function cabecera() {
    const a = E.actual, t = a.torneo, tp = tipoDe(t.tipo);
    document.title = t.nombre;
    // Solo clasificación: cada partida es la clasificación acumulada hasta ella. Mientras está en juego el total no se sabe: «Partida N», la que se está viendo.
    const solo = soloClasificacion(a), lista = jornadasDe(a), vista = E.ver === 'clasificacion' && lista.some((x) => x.numero === E.j) ? E.j : ultimaCompleta(a) || a.jornada.numero;
    const partida = !solo ? `${tp.jornada} ${a.jornada.numero} de ${t.n_jornadas}`
      : t.estado === 'en_juego' ? `${tp.jornada} ${vista}`
        : `${t.n_jornadas} ${tp.jornada.toLowerCase()}s` + (lista.length > 1 ? ` · Viendo la ${tp.jornada.toLowerCase()} ${vista}` : '');
    const datos = [t.tipo === 'sp' ? null : fechaLarga(t.fecha), t.temporada && 'Temporada ' + t.temporada, t.lugar, `${t.n_participantes ?? t.n_equipos} ${tp.unidades}`, partida].filter(Boolean);
    $('#cab').replaceChildren(
      el('div', null, el('span', { class: 'etiqueta ' + (t.estado === 'en_juego' ? 'vivo' : t.estado === 'terminado' ? 'fin' : '') }, ESTADOS[t.estado] || t.estado), el('span', { class: 'etiqueta' }, tp.nombre)),
      el('h1', null, t.nombre),
      el('p', { class: 'linea' }, datos.join(' · ')),
      ...(sinNombres(a) ? [el('p', { class: 'nota', id: 'aviso-incompleto' }, 'Datos incompletos: faltan los nombres de algunas parejas.')] : []),
      el('p', { class: 'sello' }, `Datos publicados el ${instante(a.publicado)}.` + (t.estado === 'en_juego' ? ' Esta página se actualiza sola.' : '')));
  }

  function pestanas() {
    const ind = E.actual.torneo.tipo === 'individual';
    $('#pestanas').replaceChildren(...E.tabs.map(([k, txt]) => el('a', {
      href: url('torneo.html', { t: E.id, ver: k === 'resumen' ? '' : k, g: E.g, p: E.p }), 'aria-current': E.ver === k ? 'page' : null,
      onclick: (ev) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return; ev.preventDefault(); irA({ ver: k, j: null }, true); },
    }, k === 'parejas' && ind ? 'Jugadores' : txt)));
  }

  // "Jornada N · se juega del dd/mm al dd/mm"; nada si el JSON no trae el plazo
  function plazo(jd, tp) {
    const j = jd.jornada, d = corta(j.plazo_desde), h = corta(j.plazo_hasta);
    return d && h ? el('p', { class: 'plazo' }, `${tp.jornada} ${j.numero} · se juega del ${d} al ${h}`) : null;
  }

  function selectorJornada(lista, actualN, tp, alElegir) {
    return el('div', { class: 'jornadas', role: 'group', 'aria-label': tp.jornada }, el('span', { class: 'rot' }, tp.jornada),
      lista.map((j) => el('button', {
        type: 'button', 'aria-pressed': String(j.numero === actualN), class: j.completa ? '' : 'curso',
        title: j.completa ? null : 'En juego', onclick: () => alElegir(j.numero),
      }, j.numero)));
  }

  /* ----- resumen: podio y «¿Quién eres?» ----- */
  const ORD = (n) => n + '.º';
  const nombresDe = (p) => [1, 2].filter((n) => p['j' + n + '_nombre']).map((n) => completoDe(p, n));
  // Una pareja de la que no se conocen los nombres (torneo incompleto) sale como «Pareja N», que es su `corto`.
  const quienesDe = (p) => (p.j1_nombre ? nombresDe(p) : [p.corto]);
  const sinNombres = (a) => a.torneo.tipo !== 'sp' && (a.participantes || []).some((p) => !p.j1_nombre);
  // La misma jornada que enseña Clasificación: la que está en juego con algún resultado, o la última cerrada.
  const jornadaClasif = (a) => (conResultado(a) ? a.jornada.numero : ultimaCompleta(a));
  // De la clasificación final de un organizador no consta cuántas partidas jugó cada pareja (jug es null): se dicen las ganadas.
  const cifraCorta = (r, sp, tp) => (r.jug == null ? `${r.gan} ${sp ? 'encuentros ganados' : r.gan === 1 ? 'partida ganada' : 'partidas ganadas'} · ${signo(r.dt)} puntos`
    : `${r.gan} de ${r.jug} ${sp ? 'encuentros' : 'partidas'} · ${signo(r.dt)} puntos`);

  function tarjetaPodio(r, byId, tp, sp) {
    const p = byId.get(r.id) || { corto: '#' + r.id };
    return el('li', { class: 'podio-tarjeta', 'data-puesto': r.puesto, 'data-id': r.id },
      el('span', { class: 'podio-n', 'aria-label': `Puesto ${r.puesto}` }, r.puesto),
      el('span', { class: 'podio-par' }, `${cap(tp.unidad)} ${r.id}`, p.ret ? el('span', { class: 'etq alerta' }, 'Retirada') : null),
      el('span', { class: 'podio-nombres' }, p.j1_nombre ? nombresDe(p).map((x) => el('span', null, x)) : el('span', null, p.corto)),
      el('span', { class: 'podio-cifra' }, cifraCorta(r, sp, tp)));
  }
  const cap = (t) => t[0].toUpperCase() + t.slice(1);

  // Qué le toca a este participante en la jornada publicada, dicho en una frase.
  function lineaMesa(a, id, byId) {
    const sp = a.torneo.tipo === 'sp', tp = tipoDe(a.torneo.tipo);
    const m = a.emparejamientos.find((x) => x.izq.includes(id) || x.dcha.includes(id));
    if (!m) return null;
    const j = `${tp.jornada} ${a.jornada.numero}`;
    if (m.estado === 'descanso') return `${j}: descansa.`;
    if (m.estado === 'ausencia') return `${j}, mesa ${m.mesa}: falta alguien en la mesa.`;
    const izq = m.izq.includes(id), rivales = (izq ? m.dcha : m.izq).map((i) => (byId.get(i) || {}).corto || i).join(' y ');
    const base = `${j}, mesa ${m.mesa}${rivales ? ' contra ' + rivales : ''}`;
    if (m.estado === 'pendiente') return `${base}. Por jugar.`;
    if (m.estado === 'jugada' && m.p_izq != null) {
      const [pf, pc, tf, tc] = izq ? [m.p_izq, m.p_dcha, m.t_izq, m.t_dcha] : [m.p_dcha, m.p_izq, m.t_dcha, m.t_izq];
      const gana = sp ? pf > pc : tf > tc;
      return `${base}: ${gana ? 'ganada' : 'perdida'} ${sp ? `${pf}-${pc} (${tf}-${tc} en tantos)` : `${tf}-${tc}`}.`;
    }
    return `${base}: ${(ETIQUETAS[m.estado] || m.estado).toLowerCase()}.`;
  }

  // Una fila por jornada publicada: rival, resultado y puntos, con los nombres de esa jornada.
  function filaHistorial(jd, id, tp, sp, conNombres) {
    const m = jd.emparejamientos.find((x) => x.izq.includes(id) || x.dcha.includes(id));
    const byId = new Map(jd.participantes.map((x) => [x.id, x]));
    const cab = el('span', { class: 'hist-j' }, `${tp.jornada} ${jd.jornada.numero}`);
    const yo = byId.get(id);
    const quien = conNombres && yo ? el('small', { class: 'hist-quien' }, 'Jugaban: ' + nombresDe(yo).join(' y ')) : null;
    if (!m) return el('li', { class: 'hist' }, cab, el('span', { class: 'hist-res' }, 'Sin mesa en esta ' + tp.jornada.toLowerCase()), quien);
    const izq = m.izq.includes(id);
    const rivales = (izq ? m.dcha : m.izq).map((i) => (byId.get(i) || {}).corto || i).join(' y ');
    const [pf, pc, tf, tc] = izq ? [m.p_izq, m.p_dcha, m.t_izq, m.t_dcha] : [m.p_dcha, m.p_izq, m.t_dcha, m.t_izq];
    const marcador = tf != null ? `${tf}-${tc}` : '';
    let res, pts = marcador;
    if (m.estado === 'pendiente') { res = 'Por jugar'; pts = ''; }
    else if (m.estado === 'jugada' && pf != null) res = `${(sp ? pf > pc : tf > tc) ? 'Ganada' : 'Perdida'}${sp ? ` ${pf}-${pc}` : ''}`;
    else res = (ETIQUETAS[m.estado] || m.estado) + (tf != null && tf !== tc && m.estado !== 'descanso' ? (tf > tc ? ' · ganada' : ' · perdida') : '');
    return el('li', { class: 'hist' }, cab,
      el('span', { class: 'hist-rival' }, m.mesa ? `Mesa ${m.mesa}` : null, m.mesa && rivales ? ' · ' : null, rivales ? 'contra ' + rivales : null),
      el('span', { class: 'hist-res', title: TITULOS[m.estado] || null }, res),
      pts ? el('span', { class: 'hist-pts' }, pts, el('span', { class: 'solo-lector' }, ' tantos')) : null, quien);
  }
  async function cargarHistorial(a, id, cont) {
    const tp = tipoDe(a.torneo.tipo), sp = a.torneo.tipo === 'sp';
    const conNombres = (a.sustituciones || []).some((s) => s.id === id);
    const filas = [];
    for (const j of jornadasDe(a).filter((x) => x.numero <= a.jornada.numero)) {
      let jd = null;
      try { jd = await datosJornada(j.numero); } catch (e) { /* se avisa en su fila */ }
      filas.push(jd ? filaHistorial(jd, id, tp, sp, conNombres) : el('li', { class: 'hist' }, el('span', { class: 'hist-j' }, `${tp.jornada} ${j.numero}`), el('span', { class: 'hist-res' }, 'No se ha podido cargar')));
    }
    cont.replaceChildren(...(filas.length ? [el('h3', { class: 'hist-tit' }, `${tp.jornada} a ${tp.jornada.toLowerCase()}`), el('ol', { class: 'historial' }, filas)] : []));
  }

  // «Soy yo» en la ficha de un campeonato. Con código de persona: un jugador, «Soy yo»; una pareja, «Esta es mi pareja» y luego se pregunta cuál de las dos es (se guarda el código de esa persona).
  // Sin código (campeonatos de antes), como siempre: solo en este campeonato.
  function controlYo(a, p, mia, acc) {
    const cods = [1, 2].map((k) => (p['j' + k + '_nombre'] ? codigoDe(a.torneo.id, p.id, k) : null)), nombres = nombresDe(p);
    const boton = (txt, fn, clase) => el('button', { type: 'button', class: 'boton sec ' + (clase || 'soy-yo'), onclick: fn }, txt);
    if (mia) return { boton: boton('No soy yo', () => acc.olvidar(cods)) };
    if (!cods.some(Boolean)) return { boton: boton('Soy yo', () => acc.elegirId(p.id)) };
    if (nombres.length < 2) return { boton: boton('Soy yo', () => acc.elegirCod(cods[0])) };
    const pregunta = el('div', { class: 'pregunta-yo', id: 'pregunta-yo-' + p.id, hidden: true }, el('p', { class: 'nota sin-margen' }, '¿Cuál de las dos eres?'),
      el('div', { class: 'acciones sin-margen' }, nombres.map((n, i) => boton(n, () => (cods[i] ? acc.elegirCod(cods[i]) : acc.elegirId(p.id)), 'elige-yo'))));
    const abrir = boton('Esta es mi pareja', () => { pregunta.hidden = !pregunta.hidden; abrir.setAttribute('aria-expanded', String(!pregunta.hidden)); });
    abrir.setAttribute('aria-expanded', 'false'); abrir.setAttribute('aria-controls', pregunta.id);
    return { boton: abrir, pregunta };
  }
  function fichaPersona(a, p, fila, jn, byIdActual, mia, acc, rk) {
    const tp = tipoDe(a.torneo.tipo), sp = a.torneo.tipo === 'sp';
    const subs = (a.sustituciones || []).filter((s) => s.id === p.id), solo = soloClasificacion(a);
    const delGrupo = a.clasificacion.some((r) => r.grupo === 'B') && fila ? ' del grupo ' + fila.grupo : '';
    const puesto = fila
      ? (solo && a.torneo.estado !== 'en_juego' ? `Puesto final: ${ORD(fila.puesto)}${delGrupo}. ${cifraCorta(fila, sp, tp)}.` : `${ORD(fila.puesto)}${delGrupo} tras la ${tp.jornada.toLowerCase()} ${jn}. ${cifraCorta(fila, sp, tp)}.`)
      : 'Todavía no tiene clasificación.';
    const mesa = solo ? null : lineaMesa(a, p.id, byIdActual);
    const enlace = (ver, txt) => el('a', { href: url('torneo.html', { t: E.id, ver, g: ver === 'clasificacion' && fila && fila.grupo === 'B' ? 'B' : '', p: p.id }) }, txt);
    const hist = el('div', { class: 'ficha-hist' }, el('p', { class: 'nota sin-margen' }, solo ? (a.torneo.estado === 'en_juego' ? 'Este campeonato se publica solo con la clasificación de cada partida: no hay historial mesa a mesa.' : 'Este campeonato se ha publicado con la clasificación final: no hay historial partida a partida.') : 'Cargando el historial…'));
    if (!solo) cargarHistorial(a, p.id, hist);
    const yo = controlYo(a, p, mia, acc);
    return el('li', { class: 'ficha' + (mia ? ' mia' : ''), 'data-id': p.id },
      el('div', { class: 'ficha-cab' },
        el('span', { class: 'ficha-num' }, el('i', null, cap(tp.unidad)), el('b', null, p.id)),
        el('span', { class: 'ficha-quien' }, quienesDe(p).map((x) => el('span', { class: 'nom' }, x)),
          p.ret ? el('span', { class: 'etq alerta' }, 'Retirada') : null)),
      // si la búsqueda llegó a una persona del ranking: su nombre de licencia y los apartados 1 y 2 de la tarjeta de persona (los campeonatos son esta ficha)
      rk ? el('div', { class: 'persona-rk' }, el('p', { class: 'persona-rk-nombre' }, nombreRk(rk.f)), apartadosRanking(rk)) : null,
      el('p', null, puesto),
      mesa ? el('p', null, mesa) : null,
      hist,
      subs.map((s) => el('p', { class: 'nota sin-margen' }, `Cambio en la ${tp.jornada.toLowerCase()} ${s.desde}: entra ${s.entra_nombre} ${s.entra_apellido1} por ${s.sale_nombre} ${s.sale_apellido1}.`)),
      el('p', { class: 'ficha-enlaces' }, enlace('clasificacion', 'Ver en la clasificación'), solo ? null : enlace('mesas', 'Ver su mesa'),
        yo.boton), yo.pregunta || null);
  }

  const MAX_FICHAS = 6;
  function buscadorQuien(a, jd, n) {
    const tp = tipoDe(a.torneo.tipo);
    const byId = new Map(a.participantes.map((p) => [p.id, p]));
    const filas = new Map((jd ? jd.clasificacion : []).map((r) => [r.id, r]));
    const campo = el('input', { type: 'search', id: 'quien', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: Buscar.TEXTOS.ejemplo, value: E.quien });
    const salida = el('ul', { id: 'quien-res', class: 'fichas', 'aria-live': 'polite' });
    const mio = el('ul', { id: 'quien-mia', class: 'fichas' });
    // Quién eres aquí: por el código guardado para toda la web (si juega en este campeonato) o, si no, por el número que se guardó solo para este campeonato.
    const guardado = () => { const c = miCodigo(), id = window.Cifra.quienGuardado(E.id); return (c && a.participantes.find((x) => [1, 2].some((k) => x['j' + k + '_nombre'] && codigoDe(a.torneo.id, x.id, k) === c))) || a.participantes.find((x) => x.id === id) || null; };
    function pintarMia() {
      const p = guardado();
      mio.replaceChildren(...(p ? [fichaPersona(a, p, filas.get(p.id), n, byId, true, acciones)] : []));
    }
    const tras = () => { campo.value = ''; E.quien = ''; refrescarYo(); mio.scrollIntoView({ block: 'nearest' }); };
    const acciones = {
      elegirId: (id) => { window.Cifra.guardarQuien(E.id, id); tras(); },
      elegirCod: (cod) => { window.Cifra.olvidarQuien(E.id); window.Cifra.guardarYo(cod); tras(); },
      olvidar: (cods) => { window.Cifra.olvidarQuien(E.id); if (cods.includes(miCodigo())) window.Cifra.olvidarYo(); refrescarYo(); },
    };
    alCambiarYo = () => { pintarMia(); buscar(); };
    const aviso = el('p', { class: 'nota', 'aria-live': 'polite' });
    const otros = el('div', { id: 'quien-otros', 'aria-live': 'polite' });                 // quien no está en este torneo pero sí en otros: aparte de las fichas de este
    let global = null;                                                                     // el índice de todos los campeonatos: solo se carga si hace falta
    const enOtros = async (texto) => {
      const ts = ((await E.ix) || {}).torneos || [];
      global = global || crearBuscadorGlobal(ts.filter((t) => t.tipo !== 'ranking'), ts.filter((t) => t.tipo === 'ranking'));
      return { g: global, r: Buscar.consultar(await global.indiceDe(), texto) };
    };
    // El nombre, el apellido y la licencia se buscan con assets/buscar.js, igual que en la portada y en el ranking. La licencia se busca en el ranking publicado
    // (nombre de licencia y otros nombres), porque en el campeonato no consta. Un número corto es el de la pareja o jugador, exacto.
    let indice = null;
    async function indiceDe() {
      if (indice) return indice;
      const rk = await (E.rk || null);                                                   // sin ranking, o si no carga: null y se busca solo por el nombre del campeonato
      await cargarPersonas();
      const registros = a.participantes.flatMap((p) => [1, 2].filter((k) => p['j' + k + '_nombre']).map((k) => ({ nombre: completoDe(p, k), p, codigo: codigoDe(a.torneo.id, p.id, k) })));
      const fila = new Map();
      for (const x of Buscar.unirPersonas(filasDeRanking(rk), registros)) for (const r of x.registros) fila.set(r, x.fila);
      return (indice = Buscar.indexar(registros.map((r) => { const f = fila.get(r); return { p: r.p, nombres: [r.nombre, ...(f ? f.nombres : [])], licencias: f ? f.licencias : [],
        rk: f ? { t: rk.t, f: f.f, n: f.n } : null, prioridad: !!f }; })));
    }
    let ultima = 0;
    async function buscar() {
      E.quien = campo.value;
      const texto = campo.value, turno = ++ultima, q = norm(texto).split(/\s+/).filter(Boolean);
      aviso.textContent = ''; otros.replaceChildren();
      if (!q.length) { salida.replaceChildren(); return; }
      const num = q.length === 1 && /^\d+$/.test(q[0]), conSignos = !num && Buscar.esNumerica(texto.trim());
      if (!num && !Buscar.suficiente(texto)) { salida.replaceChildren(); aviso.textContent = conSignos ? 'Escribe al menos tres cifras de la licencia.' : 'Escribe al menos dos letras.'; return; }
      const hay = num ? a.participantes.filter((p) => p.id === +q[0]).map((p) => ({ p, rk: null })) : [];
      if (!num || Buscar.suficiente(texto)) {
        const r = Buscar.consultar(await indiceDe(), texto, { max: 100 });
        if (turno !== ultima) return;                                                      // ya escribió otra cosa
        for (const x of r.resultados) if (!hay.some((h) => h.p.id === x.item.p.id)) hay.push({ p: x.item.p, rk: x.item.rk });
      }
      if (!hay.length) {
        salida.replaceChildren();
        const f = Buscar.suficiente(texto) ? await enOtros(texto) : null;                  // ¿está en otros campeonatos o en el ranking?
        if (turno !== ultima) return;
        if (f && f.r.total) { otros.replaceChildren(...[el('p', { class: 'nota' }, Buscar.TEXTOS.noEstaAqui), ...f.r.resultados.map((x) => f.g.tarjetaGrupo(x.item, texto)), f.g.masQue(f.r.mas)].filter(Boolean)); return; }
        aviso.textContent = Buscar.TEXTOS.sinResultado(texto, tp.unidad); return;
      }
      const yo = guardado();
      salida.replaceChildren(...hay.slice(0, MAX_FICHAS).filter(({ p }) => !yo || p.id !== yo.id).map(({ p, rk }) => fichaPersona(a, p, filas.get(p.id), n, byId, false, acciones, rk)));
      if (yo && hay.length === 1 && hay[0].p.id === yo.id) aviso.textContent = 'Esa es tu ficha, la de arriba.';
      if (hay.length > MAX_FICHAS) aviso.textContent = `Hay ${hay.length} coincidencias y se enseñan ${MAX_FICHAS}. Escribe más letras para afinar.`;
    }
    campo.addEventListener('input', buscar);
    const bloque = el('section', { class: 'quien', 'aria-labelledby': 't-quien' },
      el('label', { for: 'quien', id: 't-quien' }, '¿Quién eres?'),
      el('p', { class: 'pista' }, Buscar.TEXTOS.ayudaTorneo(tp.unidad)),
      mio, campo, aviso, salida, otros);
    pintarMia();
    return { bloque, buscar };
  }

  async function pintarResumen(cont) {
    const a = E.actual, tp = tipoDe(a.torneo.tipo), sp = a.torneo.tipo === 'sp';
    const n = jornadaClasif(a);
    let jd = null;
    if (n) {
      try { jd = await datosJornada(n); } catch (e) { cont.replaceChildren(el('p', { class: 'aviso alerta' }, 'No se ha podido cargar el resumen. Prueba otra vez dentro de un minuto.')); return; }
      if (E.ver !== 'resumen') return;
    }
    const top = jd ? jd.clasificacion.filter((r) => r.grupo === 'A').slice(0, 3) : [];
    const byId = new Map((jd ? jd.participantes : []).map((p) => [p.id, p]));
    const podio = top.length
      ? el('section', { class: 'podio-seccion', 'aria-labelledby': 't-podio' },
        el('h2', { class: 'sub', id: 't-podio' }, a.torneo.estado === 'terminado' ? 'Podio final' : `Podio tras la ${tp.jornada.toLowerCase()} ${n}${jd.jornada.completa ? '' : ' (en juego)'}`),
        el('ol', { class: 'podio' }, top.map((r) => tarjetaPodio(r, byId, tp, sp))))
      : el('p', { class: 'vacio' }, `El podio aparecerá cuando haya resultados de la ${tp.jornada.toLowerCase()} 1.`);
    const { bloque, buscar } = buscadorQuien(a, jd, n);
    // El enlace a la página de envíos va siempre, haya empezado el torneo o no: es esa página la que dice si los envíos están abiertos.
    const envios = TIPOS_CON_ENVIOS.includes(a.torneo.tipo) && (a.torneo.tipo === 'sp' || await hayEnvios(a.torneo.id))
      ? el('p', { class: 'enlace-envios-torneo' }, el('a', { class: 'boton sec', href: url('resultado.html', { t: a.torneo.id }) }, 'Enviar el resultado de mi mesa'))
      : null;
    poner(cont, podio, bloque, envios);
    if (E.quien) buscar();
  }

  /* ----- clasificación ----- */
  // Caja desplazable en horizontal; la clase «mas» enciende la sombra del borde derecho mientras quede tabla por ver.
  function marco(tabla) {
    const caja = el('div', { class: 'tabla-caja' }, tabla), m = el('div', { class: 'tabla-marco' }, caja);
    const ver = () => m.classList.toggle('mas', caja.scrollLeft + caja.clientWidth < caja.scrollWidth - 1);
    caja.addEventListener('scroll', ver, { passive: true });
    new ResizeObserver(ver).observe(caja);
    return m;
  }
  async function pintarClasificacion(cont) {
    const a = E.actual, tp = tipoDe(a.torneo.tipo);
    const ult = ultimaCompleta(a);
    const vivo = conResultado(a) ? a.jornada.numero : null;
    if (!ult && !vivo) {
      cont.replaceChildren(el('p', { class: 'vacio' }, `La clasificación aparecerá cuando se cierre la ${tp.jornada.toLowerCase()} 1.` + (a.jornada.numero === 1 ? ' Mientras tanto, mira los emparejamientos y los resultados que van llegando.' : '')));
      return;
    }
    const completas = jornadasDe(a).filter((j) => j.completa || j.numero === vivo);
    const n = completas.some((j) => j.numero === E.j) ? E.j : (vivo || ult);
    let jd;
    try { jd = await datosJornada(n); } catch (e) { cont.replaceChildren(el('p', { class: 'aviso alerta' }, 'No se ha podido cargar esa clasificación. Prueba otra vez dentro de un minuto.')); return; }
    if (E.ver !== 'clasificacion') return;
    const byId = new Map(jd.participantes.map((p) => [p.id, p]));
    const sp = a.torneo.tipo === 'sp';
    const conB = jd.clasificacion.some((r) => r.grupo === 'B');
    // Abierto con ?p= y sin g: se va al grupo de esa persona ANTES de pintar la tabla y desplazar. Si luego se cambia a mano, E.g manda.
    const suya = !E.g && E.p && conB ? jd.clasificacion.find((r) => r.id === E.p) : null;
    if (suya && suya.grupo === 'B') { E.g = 'B'; history.replaceState(null, '', url('torneo.html', { t: E.id, ver: E.ver, j: E.j, g: 'B', p: E.p })); }
    const g = conB ? E.g || 'A' : 'A';
    const filas = jd.clasificacion.filter((r) => r.grupo === g);
    const subs = (jd.sustituciones || []);

    // Como en el Excel de cada programa. SP: CLAS., PAREJA, NOMBRE y las cifras. Parejas e individual: Puesto, Nº, Pareja o Jugador, Zona, P.G., P.F., P.C. y Dif.
    // El Desempate del Excel no se enseña (lo pidió el árbitro); sigue en el JSON.
    // Las tres primeras columnas quedan fijas al desplazar. Cada columna: [clave, rótulo, significado].
    const hayZona = jd.participantes.some((p) => p.zona); // sin ninguna zona (p. ej. un PDF de Access), la columna iría vacía: no se enseña
    const cols = sp
      ? [['jug', 'ENC.J', 'Encuentros jugados'], ['gan', 'ENC.G', tp.gan], ['dp', 'DIF. P.', 'Diferencia de partidas'], ['dt', 'DIF. PUNT.', 'Diferencia de puntos'], ['pg', 'P. G.', 'Partidas ganadas'], ['pp', 'P. P.', 'Partidas perdidas'], ['tf', 'PUNT. F.', 'Puntos a favor'], ['tc', 'PUNT. C.', 'Puntos en contra']]
      : [...(hayZona ? [['zona', 'Zona', 'Zona']] : []), ['gan', 'P.G.', tp.gan], ['tf', 'P.F.', 'Tantos a favor'], ['tc', 'P.C.', 'Tantos en contra'], ['dt', 'Dif.', 'Diferencia de tantos']];
    const TEXTO = new Set(['zona']);
    const cabeceras = sp ? ['CLAS.', tp.unidad.toUpperCase(), 'NOMBRE'] : ['Puesto', 'Nº', cap(tp.unidad)];

    const cuerpo = filas.map((r) => {
      const p = byId.get(r.id) || { corto: '#' + r.id };
      const sub = subs.find((s) => s.id === r.id);
      const sub2 = sp ? [p.zona, p.j1_nombre && nombreLargo(p)].filter(Boolean).join(' · ') : '';
      const nombre = sp || !p.j1_nombre ? p.corto : nombresDe(p).join(' - ');
      return el('tr', { class: (p.ret ? 'ret ' : '') + (E.p === r.id ? 'resalte' : ''), id: 'fila-' + r.id },
        el('td', null, el('span', { class: 'puesto' + (r.puesto <= 3 ? ' p' + r.puesto : '') }, r.puesto)),
        el('td', { class: 'num-par' }, r.id),
        el('td', { class: 'pareja' },
          el('span', { class: 'nom' }, nombre, p.ret ? el('span', { class: 'etq alerta' }, 'Retirada') : null,
            r.pendiente && !jd.jornada.completa ? el('span', { class: 'etq pend', title: `Todavía no ha jugado la ${tp.jornada.toLowerCase()} ${n}` }, '⏳') : null),
          sub2 ? el('span', { class: 'sub' }, sub2) : null,
          sub ? el('span', { class: 'sub' }, `Cambio en la ${tp.jornada.toLowerCase()} ${sub.desde}: entra ${sub.entra_nombre} ${sub.entra_apellido1} por ${sub.sale_nombre} ${sub.sale_apellido1}`) : null),
        cols.map(([k]) => el('td', { class: k === 'gan' ? 'gan' : TEXTO.has(k) ? 'txt' : null }, k === 'zona' ? p.zona : k === 'dp' || k === 'dt' ? signo(r[k]) : r[k])));
    });
    const tabla = el('table', { class: sp ? 'clasi' : 'clasi clasi-x' },
      el('caption', { class: 'solo-lector' }, `Clasificación del grupo ${g} tras la ${tp.jornada.toLowerCase()} ${n}`),
      el('thead', null, el('tr', null, el('th', { scope: 'col' }, el('abbr', { title: 'Clasificación' }, cabeceras[0])), el('th', { scope: 'col' }, el('abbr', { title: 'Número de ' + tp.unidad }, cabeceras[1])), el('th', { scope: 'col', class: 'izq' }, cabeceras[2]),
        cols.map(([k, t, ab]) => el('th', { scope: 'col', class: TEXTO.has(k) ? 'txt' : null }, el('abbr', { title: ab }, t))))),
      el('tbody', null, cuerpo));
    // Leyenda: en el SP, una por columna; en parejas e individual, la del Excel.
    const leyenda = sp ? cols.map(([, t, ab]) => `${t}: ${ab.toLowerCase()}`).join(' · ')
      : 'P.G. partidas ganadas · P.F./P.C. tantos a favor/en contra · Dif. diferencia de tantos';

    poner(cont,
      soloClasificacion(a) && completas.length < 2 ? null : selectorJornada(completas, n, tp, (x) => irA({ j: x }, false)),
      conB ? el('div', { class: 'grupos', role: 'group', 'aria-label': 'Grupo' }, ['A', 'B'].map((x) => el('button', { type: 'button', 'aria-pressed': String(g === x), onclick: () => irA({ g: x }, false) }, 'Grupo ' + x))) : null,
      plazo(jd, tp),
      n === vivo ? el('p', { class: 'nota caja' }, `${tp.jornada} ${n} en juego: la clasificación se actualiza con cada resultado. ⏳ = todavía no ha jugado esta ${tp.jornada.toLowerCase()} (lleva sus cifras de antes).`) : null,
      n !== vivo && n === ult && !a.jornada.completa && !vivo ? el('p', { class: 'nota caja' }, `Esta clasificación es la de la ${tp.jornada.toLowerCase()} ${ult}, la última cerrada. En cuanto llegue el primer resultado de la ${tp.jornada.toLowerCase()} ${a.jornada.numero}, la clasificación se verá en vivo.`) : null,
      filas.length ? marco(tabla) : el('p', { class: 'vacio' }, 'Este grupo todavía no tiene clasificación.'),
      el('p', { class: 'leyenda' }, leyenda));
    const f = E.p && $('#fila-' + E.p);
    if (f && !E.yaDesplazado) { E.yaDesplazado = true; f.scrollIntoView({ block: 'center' }); }
  }

  /* ----- mesas: una tarjeta por mesa, con resultado ----- */
  const ETIQUETAS = { incomparecencia: 'Incomparecencia', nd: 'ND', descanso: 'Descansa', retirada: 'Retirada', ausencia: 'Falta alguien', no_cuenta: 'No cuenta' };
  const TITULOS = { nd: 'No disputado', incomparecencia: 'Una pareja no se presentó', retirada: 'La pareja rival se ha retirado', descanso: 'Sin rival esta jornada', ausencia: 'Falta algún jugador en la mesa', no_cuenta: 'Esta mesa no cuenta' };

  function ladoEl(ids, byId, gana) {
    return el('div', { class: 'lado' + (gana ? ' gana' : '') }, ids.map((id) => {
      const p = byId.get(id);
      return el('div', { class: 'pa' }, el('span', { class: 'n' }, id),
        el('span', { class: 'quien' }, el('span', { class: 'nom' }, p ? p.corto : '?'),
          p && p.ret ? el('span', { class: 'etq alerta' }, 'Retirada') : null,
          p && p.j2_nombre ? el('small', null, nombreLargo(p)) : null),
        gana ? el('span', { class: 'gana-marca', title: 'Ganadora' }, '✓', el('span', { class: 'solo-lector' }, ' ganadora')) : null);
    }));
  }
  function qBusqueda(m, byId) {
    const ids = [...m.izq, ...m.dcha];
    return norm(ids.map((i) => { const p = byId.get(i); return i + ' ' + (p ? nombreLargo(p) + ' ' + p.corto : ''); }).join(' ') + ' mesa ' + (m.mesa || ''));
  }
  // Resultado: partidas (2-1) y tantos (600-472) en el SP; solo tantos en los demás. Un estado raro lleva su etiqueta en lugar de cifras.
  function resultado(m, sp) {
    if (m.estado === 'pendiente') return el('div', { class: 'res' }, el('span', { class: 'por', title: 'Por jugar' }, '⏳'), el('small', null, 'por jugar'));
    if (m.estado === 'jugada' && m.p_izq != null) {
      return el('div', { class: 'res' }, el('b', null, sp ? `${m.p_izq}-${m.p_dcha}` : `${m.t_izq}-${m.t_dcha}`), sp ? el('small', null, `${m.t_izq}-${m.t_dcha} tantos`) : null);
    }
    return el('div', { class: 'res' }, el('span', { class: 'etiq-estado ' + m.estado, title: TITULOS[m.estado] || null }, ETIQUETAS[m.estado] || m.estado));
  }
  function tarjetaMesa(m, byId, a) {
    const sp = a.torneo.tipo === 'sp';
    const jugada = m.estado === 'jugada' && m.p_izq != null;
    const gIzq = jugada && (sp ? m.p_izq > m.p_dcha : m.t_izq > m.t_dcha), gDcha = jugada && (sp ? m.p_dcha > m.p_izq : m.t_dcha > m.t_izq);
    const mia = E.p && [...m.izq, ...m.dcha].includes(E.p);
    const desc = m.estado === 'descanso';
    const aus = m.estado === 'ausencia' && m.ausentes.length ? el('small', { class: 'sub' }, 'Falta: ' + m.ausentes.map((i) => (byId.get(i) || {}).corto || i).join(', ')) : null;
    return el('li', { class: 'mesa' + (mia ? ' resalte' : '') + (desc ? ' descanso' : ''), 'data-q': qBusqueda(m, byId), id: mia ? 'mesa-mia' : null },
      el('div', { class: 'cab-mesa' },
        desc ? el('span', { class: 'num-mesa sin' }, 'Descanso') : el('span', { class: 'num-mesa' }, el('i', null, 'Mesa'), el('b', null, m.mesa)),
        resultado(m, sp)),
      el('div', { class: 'lados' }, ladoEl(m.izq, byId, gIzq), desc ? null : ladoEl(m.dcha, byId, gDcha), aus));
  }
  function aplicarFiltro() {
    const q = norm(E.q), cont = $('#contenido');
    const filas = [...cont.querySelectorAll('li.mesa')];
    let visibles = 0;
    for (const li of filas) {
      const ok = !q || (/^\d+$/.test(q) ? li.dataset.q.split(' ').includes(q) : li.dataset.q.includes(q));
      li.hidden = !ok;
      if (ok) visibles++;
    }
    const sin = $('#sin-coincidencias');
    if (sin) sin.hidden = visibles > 0 || !filas.length;
  }
  function filtro() {
    const campo = el('input', { type: 'search', id: 'filtro', autocomplete: 'off', placeholder: 'Busca tu nombre, tu apellido o tu número', value: E.q, 'aria-label': 'Buscar en esta jornada' });
    campo.addEventListener('input', () => { E.q = campo.value; aplicarFiltro(); });
    return el('div', { class: 'filtro' }, campo);
  }

  async function pintarMesas(cont) {
    const a = E.actual, tp = tipoDe(a.torneo.tipo);
    const lista = jornadasDe(a);
    const n = lista.some((j) => j.numero === E.j) ? E.j : a.jornada.numero;
    let jd;
    try { jd = await datosJornada(n); } catch (e) { cont.replaceChildren(el('p', { class: 'aviso alerta' }, 'No se ha podido cargar esa ' + tp.jornada.toLowerCase() + '. Prueba otra vez dentro de un minuto.')); return; }
    if (E.ver !== 'mesas') return;
    const byId = new Map(jd.participantes.map((p) => [p.id, p]));
    const ms = jd.emparejamientos;
    const grupos = [...new Set(ms.map((m) => m.grupo))];
    const pend = ms.filter((m) => m.estado === 'pendiente').length;
    const hechas = ms.filter((m) => m.estado !== 'pendiente' && m.estado !== 'descanso').length;
    const avisos = [];
    if (jd.jornada.sorteo && jd.jornada.sin_sortear) avisos.push('El sorteo todavía no se ha hecho: este orden es provisional.');
    else if (jd.jornada.emparejamiento === 'provisional' && !jd.jornada.completa) avisos.push('Estos emparejamientos todavía no están fijados y pueden cambiar.');
    if (!jd.jornada.completa && pend) avisos.push(`${hechas ? (hechas === 1 ? 'Hay 1 mesa con resultado' : `Hay ${hechas} mesas con resultado`) : 'Todavía no hay resultados'} y faltan ${pend}. ⏳ = por jugar.`);
    const secciones = ms.length ? grupos.flatMap((g) => [
      grupos.length > 1 ? el('h2', { class: 'grupo-tit' }, 'Grupo ' + g) : null,
      el('ul', { class: 'mesas' }, ms.filter((m) => m.grupo === g).map((m) => tarjetaMesa(m, byId, a)))]) : [el('p', { class: 'vacio' }, 'Todavía no hay emparejamientos publicados.')];
    poner(cont, selectorJornada(lista, n, tp, (x) => irA({ j: x }, false)), plazo(jd, tp), filtro(),
      avisos.map((t) => el('p', { class: 'nota caja' }, t)), secciones,
      el('p', { id: 'sin-coincidencias', class: 'vacio', hidden: true }, 'Nadie coincide con esa búsqueda en esta ' + tp.jornada.toLowerCase() + '.'));
    aplicarFiltro();
    const m = !E.yaDesplazado && $('#mesa-mia'); if (m) { E.yaDesplazado = true; m.scrollIntoView({ block: 'center' }); }
  }

  /* ----- parejas ----- */
  function pintarParejas(cont) {
    const a = E.actual, tp = tipoDe(a.torneo.tipo);
    const ps = a.participantes.slice().sort((x, y) => x.id - y.id);
    if (!ps.length) { cont.replaceChildren(el('p', { class: 'vacio' }, `Todavía no hay ${tp.unidades} publicadas.`)); return; }
    const hayB = ps.some((p) => p.grupo === 'B'), hayZona = ps.some((p) => p.zona);
    cont.replaceChildren(el('div', { class: 'tabla-caja' }, el('table', { class: 'lista-parejas' },
      el('caption', { class: 'solo-lector' }, `${tp.unidades[0].toUpperCase() + tp.unidades.slice(1)} ${tp.unidades === 'jugadores' ? 'inscritos' : 'inscritas'}`),
      el('thead', null, el('tr', null, el('th', { scope: 'col' }, 'Nº'), el('th', { scope: 'col' }, tp.unidades === 'jugadores' ? 'Jugador' : 'Jugadores'), hayZona ? el('th', { scope: 'col' }, 'Zona') : null)),
      el('tbody', null, ps.map((p) => el('tr', { class: p.ret ? 'ret' : null },
        el('td', { class: 'n' }, p.id),
        el('td', null, quienesDe(p).map((x) => el('span', { class: 'nom' }, x)),
          p.ret ? el('span', { class: 'etq alerta' }, 'Retirada') : null, hayB ? el('span', { class: 'etq' }, 'Grupo ' + p.grupo) : null),
        hayZona ? el('td', { class: 'zona' }, p.zona) : null))))));
  }

  /* ----- calendario ----- */
  const diaN = (iso) => { const f = partesFecha(iso); return Date.UTC(f.a, f.m - 1, f.d) / 864e5; };
  const dm = (iso) => { const f = partesFecha(iso); return `${f.d}/${f.m}`; };
  const dma = (iso) => `${dm(iso)}/${partesFecha(iso).a}`;
  // "13/10 – 26/10/2026"; si cruza de año, "15/12/2026 – 4/1/2027"
  const rango = (c) => (partesFecha(c.desde).a === partesFecha(c.hasta).a ? `${dm(c.desde)} – ${dma(c.hasta)}` : `${dma(c.desde)} – ${dma(c.hasta)}`);
  // "del 10 al 23 de noviembre de 2026" (para lectores de pantalla)
  function filasCalendario(a) {
    return (Array.isArray(a.calendario) ? a.calendario : [])
      .filter((c) => c && Number.isInteger(c.jornada) && partesFecha(c.desde) && partesFecha(c.hasta) && diaN(c.hasta) >= diaN(c.desde))
      .sort((x, y) => diaN(x.desde) - diaN(y.desde));
  }
  const cursoDe = (a) => (a.torneo.estado === 'terminado' ? null : a.jornada.numero);

  function calLista(a, filas) {
    const tp = tipoDe(a.torneo.tipo), curso = cursoDe(a);
    return el('section', { class: 'calendario' }, el('h2', null, 'Calendario'),
      el('ol', null, filas.map((c) => el('li', { class: c.jornada === curso ? 'curso' : null, 'aria-current': c.jornada === curso ? 'step' : null },
        el('span', { class: 'num' }, el('small', null, tp.jornada), c.jornada, c.jornada_b != null ? el('b', { class: 'b' }, 'B' + c.jornada_b) : null),
        el('span', { class: 'fechas' }, rango(c))))));
  }

  // La normativa (datos/<id>/normativa.pdf.cifrado) se descifra aquí y se descarga como archivo: sin iframe ni visor.
  async function descargarNormativa(boton, aviso) {
    boton.disabled = true; aviso.textContent = 'Preparando el PDF…';
    try {
      const bytes = await leerSobre(`${BASE}/${E.id}/normativa.pdf.cifrado`, true);
      const dir = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a'); // el() no acepta direcciones blob:
      a.href = dir; a.download = `normativa-${E.id}.pdf`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(dir), 60000);
      aviso.textContent = '';
    } catch (e) { aviso.textContent = 'No se ha podido descargar la normativa. Prueba otra vez dentro de un minuto.'; }
    boton.disabled = false;
  }
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  // Parejas e individual se juegan en un día: su calendario es la fecha del campeonato (torneo.fecha) y el lugar. Sin fecha, avisa de dónde ponerla.
  function calDia(t) {
    const f = partesFecha(t.fecha);
    if (!f) return el('p', { class: 'aviso' }, 'Este campeonato no tiene fecha. Quien lleve la mesa de control debe escribirla en la hoja INICIO del Excel, en la celda C37 («Web: fecha del campeonato»), y publicar otra vez.');
    const dia = DIAS[new Date(Date.UTC(f.a, f.m - 1, f.d)).getUTCDay()];
    return el('section', { class: 'calendario' }, el('h2', null, 'Calendario'),
      el('p', { class: 'dia-unico' }, el('b', null, `${cap(dia)} ${fechaLarga(t.fecha)}`), t.lugar ? el('span', null, t.lugar) : null));
  }
  function pintarFolleto(cont) {
    const a = E.actual, filas = filasCalendario(a);
    if (filas.length) poner(cont, calLista(a, filas));
    else if (a.torneo.tipo !== 'sp') poner(cont, calDia(a.torneo));
    else poner(cont, el('p', { class: 'vacio' }, 'Este campeonato no tiene calendario publicado.'));
  }

  /* ----- normativa y anuncio del libro ----- */
  const LIBRO = 'https://www.amazon.es/JUGUEMOS-DOMIN%C3%93-FORMACI%C3%93N-PRINCIPIANTES-PAREJAS/dp/B0DLCSRN4S';
  function anuncioLibro() {
    return el('section', { class: 'libro', 'aria-labelledby': 't-libro' },
      el('img', { class: 'libro-portada', src: 'assets/libro-portada.jpg', width: 520, height: 756, loading: 'lazy', alt: 'Portada del libro Juguemos dominó, de Jesús Eduardo Elián Campos: título en letras blancas sobre un bloque negro, grandes franjas negras a los lados y dos fichas de dominó abajo a la izquierda.' }),
      el('div', { class: 'libro-texto' },
        el('p', { class: 'libro-sello' }, 'Libro del creador de esta web'),
        el('h2', { id: 't-libro' }, 'Juguemos dominó'),
        el('p', { class: 'libro-sub' }, 'Formación para principiantes del dominó por parejas en España'),
        el('p', { class: 'libro-autor' }, 'Jesús Eduardo Elián Campos'),
        el('p', null, 'Muchos jugadores habituales no conocen las normas oficiales de este deporte. Publicada originalmente en septiembre de 2024, esta obra permite que los principiantes se formen desde el primer día con una base de conocimientos sólidos.'),
        el('ul', null, [
          'Las normas del dominó por parejas del Reglamento del Juego y Competiciones de la Federación Española de Dominó',
          'Historia, actualidad y curiosidades',
          'Sistemas, principios y estrategias para jugar con fundamentos y lógica',
          'Aspectos psicológicos y sugerencias para mejorar',
          'Una evaluación final con situaciones frecuentes de partida',
        ].map((t) => el('li', null, t))),
        el('p', { class: 'libro-quien' }, ''),
        el('blockquote', null, '«Juguemos dominó. ¡Que comience la partida!»'),
        el('a', { class: 'libro-enlace', href: LIBRO, target: '_blank', rel: 'noopener noreferrer' }, 'Ver en Amazon', el('span', { class: 'solo-lector' }, ' (se abre en una pestaña nueva)'))));
  }

  async function pintarNormativa(cont) {
    const hay = await hayNormativa();
    if (E.ver !== 'normativa') return;
    const aviso = el('p', { class: 'nota sin-margen', 'aria-live': 'polite' });
    const boton = hay ? el('button', { type: 'button', class: 'boton', onclick: () => descargarNormativa(boton, aviso) }, 'Descargar normativa (PDF)') : null;
    poner(cont, hay ? el('div', { class: 'acciones normativa' }, boton, aviso) : el('p', { class: 'vacio' }, 'Este campeonato no tiene normativa publicada.'));
  }

  /* ----- orquestación ----- */
  let pintando = 0;
  async function pintar() {
    const marca = ++pintando;
    E.tabs = await pestanasVisibles();
    if (marca !== pintando) return;
    if (!E.tabs.some(([k]) => k === E.ver)) E.ver = 'clasificacion';
    cabecera(); pestanas();
    const cont = $('#contenido');
    if (esEquipos() && E.ver !== 'normativa') {
      const envios = E.ver === 'resumen' && await hayEnvios(E.id);
      if (marca !== pintando) return;
      window.EquiposWeb.pintar(cont, { E, el, poner, url, irA, fechaLarga });
      const boton = (texto, parte) => el('a', { class: 'boton sec', href: url('resultado.html', { t: E.id, parte }) }, texto);
      if (envios) cont.append(el('p', { class: 'enlace-envios-torneo acciones' }, boton('Enviar alineación', 'alineacion'), boton('Enviar resultado', 'resultado')));
    }
    else if (E.ver === 'resumen') await pintarResumen(cont);
    else if (E.ver === 'clasificacion') await pintarClasificacion(cont);
    else if (E.ver === 'mesas') await pintarMesas(cont);
    else if (E.ver === 'parejas') pintarParejas(cont);
    else if (E.ver === 'normativa') await pintarNormativa(cont);
    else pintarFolleto(cont);
  }

  async function sondear() {
    try {
      const nuevo = await leer(`${BASE}/${E.id}/actual.json?t=${Math.floor(Date.now() / 60000)}`, true);
      if (nuevo.publicado !== E.actual.publicado) {
        const y = window.scrollY;
        E.actual = nuevo; E.cache.clear();
        await pintar();
        window.scrollTo(0, y);
      }
    } catch (e) { /* sin red: se reintenta en el siguiente minuto */ }
  }

  // Sin token, o si algo falla, un borrador dice solo que es privado: ni el nombre ni el motivo.
  const borradorPrivado = () => $('#contenido').replaceChildren(el('p', { class: 'aviso alerta' }, 'Este campeonato es un borrador privado. Solo se ve con el token de la mesa de control guardado en este navegador, y con acceso a campeonatos-borradores. '), el('a', { href: 'publicar.html' }, 'Ir a la mesa de control'));

  // El código de «Soy yo» al entrar en una página, solo si el enlace no trae ya destino (manda el enlace): ninguno de los parámetros `claves` ni un ancla. Lo usan el torneo y el ranking.
  const codigoAlEntrar = (...claves) => { const x = new URLSearchParams(location.search); return BORRADOR || location.hash || claves.some((k) => x.get(k)) ? null : miCodigo(); };

  // Si ya dijiste «Soy yo» y juegas en este campeonato, al entrar se abre la Clasificación de la última ronda y se baja a tu fila (solo al entrar: el desplazamiento es el de siempre, una vez).
  // Un enlace con pestaña o con pareja manda él, y un campeonato de borrador o donde no juegas se ve como siempre.
  function entrarComoYo() {
    const c = codigoAlEntrar('ver', 'p');
    if (!c) return;
    const a = E.actual, mia = a.participantes.find((p) => [1, 2].some((k) => p['j' + k + '_nombre'] && codigoDe(a.torneo.id, p.id, k) === c));
    if (!mia || !(ultimaCompleta(a) || conResultado(a))) return;                              // sin clasificación todavía no hay a dónde llevarle
    Object.assign(E, { ver: 'clasificacion', p: mia.id });
    history.replaceState(null, '', url('torneo.html', { t: E.id, ver: 'clasificacion', g: '', p: mia.id }));
  }

  async function torneo() {
    leerUrl();
    if (!E.id || !/^[a-z0-9][a-z0-9-]{2,59}$/.test(E.id)) { $('#contenido').replaceChildren(el('p', { class: 'aviso alerta' }, 'Falta el campeonato. Vuelve a la portada y elige uno.')); return; }
    if (BORRADOR) {
      document.body.prepend(el('div', { class: 'banda-prueba' }, 'Borrador privado: solo lo ves tú, con el token de este navegador. La web pública no lo enseña.'));
      if (!window.Mesa || !window.Mesa.token.obtener()) { borradorPrivado(); return; }
    }
    try { E.actual = await leer(`${BASE}/${E.id}/actual.json`, true); }
    catch (e) { if (BORRADOR) borradorPrivado(); else $('#contenido').replaceChildren(el('p', { class: 'aviso alerta' }, 'No se ha encontrado este campeonato. Puede que todavía no esté publicado.')); return; }
    if (E.actual.torneo && E.actual.torneo.tipo === 'ranking') { location.replace(url('ranking.html', { r: E.id })); return; }
    if (!esEquipos()) {                                          // equipos tiene su propio buscador y sus jugadores no llevan código de persona
      E.ix = BORRADOR ? Promise.resolve(null) : leer(`${BASE}/indice.json`, true).catch(() => null);   // el índice y el ranking, en segundo plano: el buscador los espera solo cuando se busca
      E.rk = E.ix.then(rankingDe);
      await cargarPersonas();
      entrarComoYo();
    }
    await pintar();
    window.addEventListener('popstate', () => { leerUrl(); pintar(); });
    if (E.actual.torneo.estado === 'en_juego' && !BORRADOR) {
      setInterval(() => { if (!document.hidden) sondear(); }, 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) sondear(); });
    }
  }

  /* =====================================================================
     RANKING FVD (ranking.html?r=<id>): puesto, jugador, licencia, puntos de cada torneo jugado, total y plaza CE.
     La asociación y el detalle, en la ficha del jugador.
     ===================================================================== */
  const RKE = { id: null, a: null };
  // La plaza pagada para el Campeonato de España de Parejas es una ficha: C arriba, E abajo, como la ficha de la marca de la web.
  const fichaCE = () => el('span', { class: 'plaza-ce', role: 'img', 'aria-label': 'Plaza para el Campeonato de España', title: 'Plaza para el Campeonato de España' },
    el('span', { 'aria-hidden': 'true' }, 'C'), el('span', { 'aria-hidden': 'true' }, 'E'));
  const nombreRk = (f) => [f.nombre, f.apellido1, f.apellido2].filter(Boolean).join(' ');
  /* Plazas del Campeonato de España por parejas (contrato 1.3): SP, Open y ranking. Cada una es una etiqueta con su texto y su forma de borde (lleno, doble, discontinuo):
     se distinguen sin depender del color. «½» delante: media plaza (la pareja que recibe una plaza suelta y en la que van los dos). Un ranking de antes sigue viéndose:
     el 1.2 trae plaza_sp y plaza_open como sí o no, sin «por repartir» ni plazas vacías del SP y el Open; el 1.1 solo trae plaza_ce y se enseña con la ficha CE de siempre. */
  const PLAZAS = { sp: ['Plaza SP', 'del Súper Prestigio'], open: ['Plaza Open', 'del Open de Valencia'], ranking: ['Plaza ranking', 'por su puesto en el ranking'] };
  const valorPlaza = (x) => (x === true ? 1 : x === false || x == null ? 0 : x);
  // [clave, valor] de cada plaza que tiene: valor 1 (entera) o 0.5 (media)
  const marcasDe = (f) => (f.plaza_sp === undefined ? (f.plaza_ce ? [['ce', 1]] : [])
    : [['sp', valorPlaza(f.plaza_sp)], ['open', valorPlaza(f.plaza_open)], ['ranking', f.plaza_ranking ? 1 : 0]].filter(([, v]) => v > 0));
  const nombrePlaza = (k, v) => (v === 0.5 ? '½ ' : '') + PLAZAS[k][0];
  const etiquetaPlaza = (k, prov, v) => (k === 'ce' ? fichaCE() : el('span', { class: 'plaza plaza-' + k, role: 'img', title: (v === 0.5 ? 'Media plaza: ' : '') + PLAZAS[k][0] + (prov && k === 'ranking' ? ' (provisional)' : ''),
    'aria-label': (v === 0.5 ? 'Media plaza: ' : '') + PLAZAS[k][0] + (prov && k === 'ranking' ? ', provisional' : '') }, nombrePlaza(k, v)));
  // La pareja que recibe una plaza suelta y todavía no ha dicho nada: sus dos jugadores llevan esta etiqueta y la frase de abajo.
  const fraseRepartir = (f) => `1 plaza para la pareja N.º ${f.pareja_n} (por repartir)`;
  const etiquetaRepartir = (f) => el('span', { class: 'plaza plaza-' + f.por_repartir + ' plaza-por-repartir', role: 'img', title: fraseRepartir(f) + ' del ' + (f.por_repartir === 'sp' ? 'Súper Prestigio' : 'Open de Valencia'),
    'aria-label': PLAZAS[f.por_repartir][0] + ' por repartir: ' + fraseRepartir(f) }, PLAZAS[f.por_repartir][0] + ' · por repartir');
  // Lo que cuenta la página debajo de la tabla: qué es cada plaza, si son provisionales y si alguna queda vacía.
  function notaPlazas(t) {
    if (t.plazas_ranking === undefined) return [el('p', { class: 'nota' }, fichaCE(), ` plaza pagada para el Campeonato de España de Parejas: los ${t.plazas_ce} primeros, o el siguiente si alguno renuncia.`)];
    const sin = [!t.sp_jugado && 'el Súper Prestigio', !t.open_jugado && 'el Open de Valencia'].filter(Boolean);
    const v13 = t.plazas_vacias_sp !== undefined;
    const vacia = (n, de, quien) => (n > 0 ? el('p', { class: 'nota caja', id: 'plazas-vacias-' + quien }, `${n === 1 ? 'Una plaza' : n + ' plazas'} del ${de} ${n === 1 ? 'queda vacía' : 'quedan vacías'}: ninguna pareja de ese torneo, hasta la 10.ª, la quiere.`) : null);
    return [
      el('p', { class: 'nota', id: 'plazas-leyenda' }, 'Plazas para el Campeonato de España de Parejas: ', etiquetaPlaza('sp'), ' los 4 jugadores de las 2 primeras parejas del Súper Prestigio; ', etiquetaPlaza('open'),
        ' los 2 de la pareja ganadora del Open de Valencia; ', etiquetaPlaza('ranking'), ` los ${t.plazas_ce} primeros del ranking que no tengan ya otra plaza (si renuncian o ya tienen otra, pasa al siguiente, como mucho hasta el puesto 20).`),
      v13 ? el('p', { class: 'nota', id: 'plazas-sueltas' }, 'Si un jugador renuncia a su plaza del SP o del Open, su pareja conserva la suya y la plaza suelta pasa a la siguiente pareja de ese torneo, de una en una y como mucho hasta la 10.ª; nunca va al ranking. ',
        'Si en esa pareja van los dos, cada uno tiene ½ plaza; si va uno solo, la plaza es entera. Quien gana el SP y el Open se queda con la del SP, y la del Open pasa a la siguiente pareja.') : null,
      t.plazas_provisionales ? el('p', { class: 'nota caja', id: 'plazas-provisionales' }, `Plazas provisionales: todavía no se ha jugado ${sin.join(' ni ')}. Hasta entonces no hay plazas ${[!t.sp_jugado && 'SP', !t.open_jugado && 'Open'].filter(Boolean).join(' ni ')} y el ranking marca sus ${t.plazas_ranking}.`) : null,
      t.plazas_vacias > 0 ? el('p', { class: 'nota caja', id: 'plazas-vacias' }, `${t.plazas_vacias === 1 ? 'Una plaza del ranking queda vacía' : t.plazas_vacias + ' plazas del ranking quedan vacías'}: no hay nadie sin plaza hasta el puesto 20.`) : null,
      v13 ? vacia(t.plazas_vacias_sp, 'SP', 'sp') : null, v13 ? vacia(t.plazas_vacias_open, 'Open', 'open') : null];
  }

  // Caso 9 del reglamento (1.4): el jugador que abandona o es expulsado no puntúa en ese torneo; su compañero, sí. Los rankings publicados antes no traen `abandonos`.
  const TEXTO_ABANDONO = 'Abandonó o fue expulsado: no puntuó en este torneo';
  const seFue = (f, k) => Array.isArray(f.abandonos) && f.abandonos.includes(k);

  let mapaTorneos = null, LISTA_INDICE = [];
  const EMPAREJOS = new Map();                                                   // por posición de la columna del ranking: con qué campeonato del índice se emparejó, por qué criterio y con cuántos candidatos (lo lee ?diag=1)
  // Los datos de un campeonato del índice que la ficha necesita: nombre, participantes, sustituciones y su clasificación (la de la última jornada completa si el actual.json no la trae).
  async function cargarInfo(id) {
    const act = await leer(`${BASE}/${id}/actual.json`, true).catch(() => null);
    let clasi = (act && act.clasificacion) || [];
    if (!clasi.length && act && Array.isArray(act.jornadas)) {
      const ult = act.jornadas.filter((j) => j.completa).sort((a, b) => b.numero - a.numero)[0];
      if (ult) {
        const jd = await leer(rutaJornada(id, ult.numero, ult.publicado), true).catch(() => null);
        if (jd && jd.clasificacion) clasi = jd.clasificacion;
      }
    }
    // Cuándo acabó: la última jornada publicada (el índice no lleva fecha de fin). Solo el día (AAAA-MM-DD); vacío si no consta.
    const fin = ((act && Array.isArray(act.jornadas) ? act.jornadas : []).map((j) => String(j.publicado || '').slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop()) || '';
    return { id, fin, estado: (act && act.torneo && act.torneo.estado) || '', nombre: (act && act.torneo && act.torneo.nombre) || '', parts: (act && act.participantes) || [], subs: (act && act.sustituciones) || [], clasi };
  }
  // Los códigos de persona (vigentes: siguiendo alias) que constan en un campeonato según personas.json.
  const codigosEn = (id) => new Set(PJ && Object.hasOwn(PJ.torneos, id) ? Object.values(PJ.torneos[id]).flat().map(vigente).filter(Boolean) : []);
  /* Emparejar por quién jugó: los códigos de las personas con puntos (> 0) en la columna k del ranking frente a los de cada campeonato libre del índice.
     Gana uno solo si (a) hay al menos 3 personas con puntos y código en la columna, (b) coinciden al menos 3 y al menos la mitad de ellas, (c) el segundo tiene como mucho dos tercios de sus coincidencias y
     (d) le saca al segundo 3 o más. Todos jugamos con los mismos de siempre: otro torneo de la temporada puede compartir la mitad de la gente, y por eso no basta con «el que más»; con (c) y (d) un
     torneo que comparte casi toda la lista (el mismo fin de semana, el mismo club) tampoco decide. Si no gana uno con claridad, no se decide y sigue la fecha o el lugar. */
  function porParticipantes(k, libres) {
    const pts = new Set((RKE.a.ranking || []).filter((r) => r.puntos[k] > 0).map((r) => vigente(r.codigo)).filter(Boolean));
    if (!PJ) return { t: null, motivo: 'sin personas.json' };
    if (pts.size < 3) return { t: null, motivo: `solo ${pts.size} con puntos y código en la columna (hacen falta 3)` };
    const c = libres.map((t) => ({ t, m: [...codigosEn(t.id)].filter((x) => pts.has(x)).length })).sort((a, b) => b.m - a.m), m1 = c[0] ? c[0].m : 0, m2 = c[1] ? c[1].m : 0;
    if (m1 >= 3 && m1 * 2 >= pts.size && m2 * 3 <= m1 * 2 && m1 - m2 >= 3) return { t: c[0].t, n: m1, de: pts.size };
    return { t: null, motivo: `sin ganador claro: el mejor coincide con ${m1} de ${pts.size} con puntos y el segundo con ${m2}` };
  }
  async function obtenerMapaTorneos() {
    if (mapaTorneos) return mapaTorneos;
    mapaTorneos = new Map();
    try {
      await cargarPersonas();
      const idx = await leer(`${BASE}/indice.json`, true);
      const lista = LISTA_INDICE = (idx.torneos || []).filter(conJugadores);
      // Qué campeonato del índice es cada torneo del ranking (el Excel no trae su id). Solo las columnas cargadas: una sin resultados no sale en ninguna ficha ni reclama campeonatos.
      // 1.º lo seguro: el id, o el que se llama igual. 2.º quién jugó (códigos de persona): el campeonato que coincide con claridad con quienes puntúan en la columna.
      // 3.º por fecha o por el lugar, solo entre los que ningún otro torneo ha reclamado y solo si encaja uno solo: con varios (otro torneo el mismo día, otra edición con el mismo nombre) no se adivina,
      // y la ficha enseña el torneo con duda.
      const rk = ((RKE.a && RKE.a.torneos) || []).map((x, k) => ({ x, k })).filter(({ x }) => x.cargado), hits = new Map(), usados = new Set(), dudaD = new Map();
      const reclama = (k, t, criterio, texto) => { hits.set(k, t); usados.add(t.id); EMPAREJOS.set(k, { id: t.id, criterio, texto }); };
      for (const { x, k } of rk) {
        const nx = norm(x.nombre), t = x.id ? { id: x.id } : lista.find((y) => norm(y.nombre) === nx && !usados.has(y.id));
        if (t) reclama(k, t, x.id ? 'id del ranking' : 'nombre igual', '1 candidato');
      }
      const pendientes = rk.filter(({ k }) => !hits.has(k)), gana = new Map(pendientes.map(({ k }) => [k, porParticipantes(k, lista.filter((t) => !usados.has(t.id)))]));
      for (const { k } of pendientes) {
        const r = gana.get(k);
        if (r.t && [...gana.values()].filter((y) => y.t && y.t.id === r.t.id).length === 1) reclama(k, r.t, 'quién juega (códigos)', `coinciden ${r.n} de ${r.de} con puntos`);
        else dudaD.set(k, r.t ? 'otra columna reclama el mismo campeonato por quién juega' : r.motivo);
      }
      for (const { x, k } of rk) {
        if (hits.has(k)) continue;
        const nx = norm(x.nombre), lugar = nx.replace(/^\d+[ºª°.]*\s*/, '').trim(), libres = lista.filter((t) => !usados.has(t.id));
        const porFecha = x.fecha ? libres.filter((t) => t.fecha === x.fecha) : [], porLugar = lugar.length >= 4 ? libres.filter((t) => norm(t.nombre).includes(lugar)) : [];
        const cs = [porFecha.filter((y) => porLugar.includes(y)), porFecha, porLugar], i = cs.findIndex((c) => c.length === 1), cand = `${porFecha.length} por fecha, ${porLugar.length} por lugar`;
        if (i >= 0) reclama(k, cs[i][0], ['fecha y lugar', 'fecha', 'lugar'][i], cand);
        else EMPAREJOS.set(k, { id: null, criterio: porFecha.length > 1 || porLugar.length > 1 ? 'varios candidatos: no se adivina' : 'ningún candidato por fecha ni lugar', texto: `${cand}; por quién juega: ${dudaD.get(k)}` });
      }
      for (const { x, k } of rk) {
        const hit = hits.get(k);
        if (hit) mapaTorneos.set(norm(x.nombre), await cargarInfo(hit.id));
      }
    } catch (e) { /* sin índice */ }
    return mapaTorneos;
  }
  function coincideJugador(pt, palabras) {
    const partesCorto = norm(pt.corto || '').split(/\s*[/\-]\s*/).filter(Boolean);
    const textos = [
      norm(`${pt.j1_nombre || ''} ${pt.j1_apellido1 || ''} ${pt.j1_apellido2 || ''}`),
      norm(`${pt.j2_nombre || ''} ${pt.j2_apellido1 || ''} ${pt.j2_apellido2 || ''}`),
      ...partesCorto
    ].filter(Boolean);

    // 1. Coincidencia de todas las palabras (nombre + apellido, sin tildes ni mayúsculas)
    if (textos.some((txt) => palabras.every((w) => txt.includes(w)))) return true;

    // 2. Si viene abreviado en el torneo (ej. "D. VALCARCEL"): apellido + inicial del nombre
    const nombre = palabras[0] || '';
    const ap = palabras.slice(1).join(' ');
    if (nombre && ap.length >= 4) {
      const escAp = ap.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reAp = new RegExp(`(^|[^a-z0-9])${escAp}([^a-z0-9]|$)`);
      const reIni = new RegExp(`(^|[^a-z0-9])${nombre.slice(0, 2)}|(^|[^a-z0-9])${nombre[0]}\\.?\\s`);
      return textos.some((txt) => reAp.test(txt) && reIni.test(txt));
    }
    return false;
  }

  // Contrato 1.5: las otras formas en que se registró el jugador, cada una con su campeonato. Un ranking sin el campo no enseña nada. Todo va como texto.
  function lineaOtrosNombres(f) {
    const o = Array.isArray(f.otros_nombres) ? f.otros_nombres.filter((x) => x && typeof x.nombre === 'string' && x.nombre) : [];
    if (!o.length) return null;
    return el('p', { class: 'otros-nombres' }, 'También aparece como: ' + o.map((x) => x.nombre + (Array.isArray(x.campeonatos) && x.campeonatos.length ? ` (${x.campeonatos.join(', ')})` : '')).join(', '));
  }

  // El título de un torneo largo ocupa como mucho dos líneas, partido entre palabras: si con el ancho de la hoja saliera en más, se ensancha su columna lo justo.
  function titulosEnDosLineas(tabla) {
    const lineas = (th) => { const r = document.createRange(); r.selectNodeContents(th); return new Set([...r.getClientRects()].filter((q) => q.width).map((q) => Math.round(q.top / 4))).size; };
    for (const th of tabla.querySelectorAll('th.tor')) {
      th.style.removeProperty('max-width');
      for (let ancho = th.getBoundingClientRect().width; lineas(th) > 2 && ancho < 2000; ancho += 8) { th.style.setProperty('max-width', ancho + 'px'); th.style.setProperty('min-width', ancho + 'px'); }
    }
  }

  /* ¿Está esta persona en este torneo? Solo se pregunta cuando se tienen los participantes del torneo. Devuelve { p: su pareja (o jugador) en el torneo, o null si no se sabe cuál } o null si no está.
     Por orden: 1) por código de persona (personas.json), que es definitivo; 2) por nombre: el del ranking y sus «otros nombres» de ese torneo (o sin torneo dicho), primero estricto y luego con la tolerancia del buscador.
     Si una pareja lleva los dos códigos de otras personas, no es ella aunque el nombre se parezca. */
  const ajena = (info, pt, cod) => {
    const cs = [1, 2].filter((n) => pt['j' + n + '_nombre']).map((n) => codigoDe(info.id, pt.id, n));
    return !!cod && cs.length > 0 && cs.every((c) => c && c !== cod);
  };
  const nombresEnTorneo = (f, x, info) => {
    const es = (c) => [x.nombre, info.nombre].some((n) => n && norm(n) === norm(c));
    const otros = (Array.isArray(f.otros_nombres) ? f.otros_nombres : []).filter((o) => o && typeof o.nombre === 'string' && o.nombre
      && (!Array.isArray(o.campeonatos) || !o.campeonatos.length || o.campeonatos.some(es))).map((o) => o.nombre);
    return [nombreRk(f), ...otros];
  };
  function buscarEnTorneo(f, x, info, cod) {
    const asientos = (pt) => [1, 2].filter((n) => pt['j' + n + '_nombre']).map((n) => ({ pt, p: pt, nombre: completoDe(pt, n) }));
    // quien salió por una sustitución sigue siendo de la pareja (no lleva código en personas.json: solo se busca por nombre)
    const salidos = info.subs.filter((s) => s.sale_nombre && info.parts.some((p) => p.id === s.id)).map((s) => ({ p: info.parts.find((p) => p.id === s.id),
      pt: { j1_nombre: s.sale_nombre, j1_apellido1: s.sale_apellido1, j1_apellido2: s.sale_apellido2 }, nombre: [s.sale_nombre, s.sale_apellido1, s.sale_apellido2].filter(Boolean).join(' ') }));
    const libres = info.parts.filter((pt) => !ajena(info, pt, cod));
    if (cod) { const u = info.parts.find((pt) => [1, 2].some((n) => codigoDe(info.id, pt.id, n) === cod)); if (u) return { p: u, via: 'código' }; }
    const nombres = nombresEnTorneo(f, x, info), estricto = (pt, palabras) => [norm(`${pt.j1_nombre || ''} ${pt.j1_apellido1 || ''}`), norm(`${pt.j2_nombre || ''} ${pt.j2_apellido1 || ''}`), norm(pt.corto || '')].some((txt) => palabras.every((w) => txt.includes(w)));
    const unidades = [...libres.map((pt) => ({ pt, p: pt })), ...salidos];
    for (const nombre of nombres) {
      const palabras = norm(nombre).split(/\s+/).filter(Boolean);
      const u = palabras.length && (unidades.find(({ pt }) => estricto(pt, palabras)) || unidades.find(({ pt }) => coincideJugador(pt, palabras)));
      if (u) return { p: u.p, via: 'nombre' };
    }
    if (!window.Buscar) return null;
    const indice = Buscar.indexar([...libres.flatMap(asientos), ...salidos].map((u) => ({ nombres: [u.nombre], p: u.p })));
    for (const nombre of nombres) {
      const r = Buscar.consultar(indice, nombre).resultados, mejores = r.filter((y) => y.nivel === r[0].nivel && y.d === r[0].d);
      if (r.length) { const ps = [...new Set(mejores.map((y) => y.item.p))]; return { p: ps.length === 1 ? ps[0] : null, via: 'búsqueda tolerante' }; }   // si varias parejas encajan igual, está pero no se sabe en cuál
    }
    return null;
  }
  // La fila del ranking de quien juega de jugador `n` en la pareja `pt`: por su código o, si no, por su nombre (solo si una sola encaja).
  function filaDeAsiento(info, pt, n, indiceRk) {
    const c = codigoDe(info.id, pt.id, n);
    if (c) { const fr = RKE.a.ranking.find((r) => vigente(r.codigo) === c); if (fr) return fr; }
    if (!window.Buscar || !pt['j' + n + '_nombre']) return null;
    const r = Buscar.consultar(indiceRk, completoDe(pt, n)).resultados;
    return r.length && !(r[1] && r[1].nivel === r[0].nivel && r[1].d === r[0].d) ? r[0].item.f : null;
  }
  // La nota de quien se retiró. El ranking manda sobre quién se fue (caso 9); si no lo dice, se usa la marca de retirada del propio torneo.
  function notaRetirada(f, k, par, info, indiceRk) {
    if (seFue(f, k)) return TEXTO_ABANDONO;
    if (!par || !par.ret) return null;
    if (!par.j2_nombre) return 'Se retiró del torneo';                              // torneo individual
    const otras = [1, 2].map((n) => filaDeAsiento(info, par, n, indiceRk)).filter((r) => r && r !== f);
    return otras.length === 1 && seFue(otras[0], k) ? 'Su compañero de pareja se retiró' : 'Su pareja se retiró del torneo';
  }

  /* ?diag=1 (solo lectura): debajo de la ficha, una fila por torneo del ranking y una por campeonato del índice que no tiene columna cargada. Cuenta qué emparejamiento se hizo y por qué, si personas.json
     lo conoce, si la persona consta y si la ficha lo enseña. Nunca lleva nombres de personas, códigos ni licencias: solo nombres de torneo, ids de campeonato y cuentas. */
  function tablaDiagnostico(a, f, cod, todos, sinColumna) {
    const si = (v) => (v ? 'sí' : 'no');
    const entrada = (id) => (!PJ ? 'no hay personas.json' : id ? si(Object.hasOwn(PJ.torneos, id)) : '—');
    const esAlias = (crudos) => !!cod && (crudos || []).some((c) => c && vigente(c) === cod && window.Persona.normalizar(c) !== cod) || (!!f.codigo && !!cod && window.Persona.normalizar(f.codigo) !== cod);
    const filas = a.torneos.map((x, k) => {
      const o = todos.find((q) => q.k === k), em = EMPAREJOS.get(k);
      if (!x.cargado) return [x.nombre, 'no está cargado en el ranking (sin cargar): no se empareja', '—', '—', f.puntos[k] == null ? '—' : f.puntos[k], 'oculta · columna sin resultados en el ranking'];
      const crudos = o.par && PJ && PJ.torneos[o.info.id] ? PJ.torneos[o.info.id][String(o.par.id)] : null;
      const aparece = (o.hallado ? `sí · ${o.hallado.via}${o.hallado.via === 'código' && esAlias(crudos) ? ' (por alias)' : ''}` : `no · ${o.datos ? 'no consta por código ni por nombre' : 'sin participantes a la vista, no se puede saber'}`)
        + (seFue(f, k) ? ' · se fue (lo dice el ranking)' : '') + (o.par && o.par.ret ? ' · su pareja o él se retiró (datos del torneo)' : '');
      return [x.nombre, em && em.id ? `${em.id} · por ${em.criterio} (${em.texto})` : `sin emparejar · ${em ? `${em.criterio} (${em.texto})` : 'sin índice'}`, o.info ? entrada(o.info.id) : '—', aparece, o.p == null ? '—' : o.p,
        `${o.sale ? 'enseña' : 'oculta'} · ${o.motivo}`];
    });
    for (const o of sinColumna) {
      filas.push([`${o.x.nombre} (campeonato del índice sin columna cargada en el ranking)`, `${o.t.id} · sin columna cargada (${o.t.estado === 'terminado' ? 'terminado' : 'en juego'})`, entrada(o.t.id),
        !cod ? 'no · la ficha no trae código de persona' : !PJ ? 'no · no hay personas.json' : o.consta ? `sí · código${esAlias(Object.values(PJ.torneos[o.t.id]).flat()) ? ' (por alias)' : ''}${o.par && o.par.ret ? ' · retirada (datos del torneo)' : ''}` : o.hayEntrada ? 'no · su código no consta en ese campeonato' : 'no · personas.json no tiene entrada para ese campeonato',
        '—', o.entra ? `enseña · consta por código y ninguna columna lo enseña (${o.extra === 'terminado' ? sinColumnaTerminado(o.t.tipo).toLowerCase() : 'en juego, aún no puntúa'})` : o.consta ? 'oculta · hay una columna cargada del mismo tipo sin emparejar, que puede ser este campeonato' : 'oculta · la persona no consta']);
    }
    const cab = ['Torneo del ranking', 'Emparejado con (índice)', 'Entrada en personas.json', '¿Consta la persona?', 'Puntos', 'La ficha lo…'];
    return el('div', { id: 'diag-ficha', class: 'diag-ficha' }, el('h3', { class: 'sub' }, 'Diagnóstico de la ficha (solo lectura)'),
      el('p', { class: 'pista' }, 'Sin nombres de personas, códigos ni licencias. Desplaza la tabla para verla entera.'),
      el('div', { class: 'tabla-caja', tabindex: '0', role: 'region', 'aria-label': 'Diagnóstico de la ficha' }, el('table', { class: 'tabla-diag' }, el('thead', null, el('tr', null, cab.map((c) => el('th', { scope: 'col' }, c)))),
        el('tbody', null, filas.map((r) => el('tr', null, r.map((c) => el('td', null, String(c)))))))));
  }

  // Un campeonato terminado que ninguna columna del ranking enseña: los de equipos no puntúan; parejas y Súper Prestigio se suman después; de individual no se ha dicho si puntúa.
  const sinColumnaTerminado = (tipo) => (tipo === 'equipos' ? 'No puntúa para el ranking' : tipo === 'individual' ? 'No está en el ranking' : 'Aún no está en el ranking');

  async function fichaJugador(f) {
    const a = RKE.a, t = a.torneo, caja = $('#ficha');
    const porNombre = await obtenerMapaTorneos();
    await cargarPersonas();
    const cod = vigente(f.codigo);                                                // su código de persona, si el ranking lo trae: para «Soy yo»
    const fila = (k, v) => (v == null || v === '' ? null : [el('dt', null, k), el('dd', null, v)]);
    const indiceRk = window.Buscar ? Buscar.indexar(a.ranking.map((r) => ({ f: r, nombres: [nombreRk(r), ...otrosNombres(r)] }))) : null;
    // Todos los torneos en los que está, aunque no sume (se enseña «0»). Solo se quita uno cuando hay datos de ese torneo a la vista y ni su código, ni su nombre, ni el ranking la sitúan en él.
    // Con duda (sin datos del torneo, o con código y sin personas.json que lo compruebe) se enseña: mejor uno de más que esconder uno donde juega.
    // Un 0 del ranking no prueba nada (también lo lleva quien no jugó), así que solo puntos mayores que 0, o haberse ido, la sitúan sin mirar los datos.
    const todos = a.torneos.map((x, k) => ({ x, p: f.puntos[k], k })).filter(({ x }) => x.cargado).map((o) => {
      const info = porNombre.get(norm(o.x.nombre)) || (o.x.id ? { id: o.x.id, nombre: '', parts: [], subs: [], clasi: [] } : null);
      const datos = !!(info && info.parts.length), hallado = datos ? buscarEnTorneo(f, o.x, info, cod) : null, par = hallado && hallado.p;
      const duda = !datos || (!!cod && !PJ && o.p != null);
      const sale = !!hallado || seFue(f, o.k) || o.p > 0 || duda;
      const motivo = hallado ? 'consta (' + hallado.via + ')' : seFue(f, o.k) ? 'se fue del torneo (lo dice el ranking)' : o.p > 0 ? 'tiene puntos en el ranking' : !datos ? 'duda: sin participantes a la vista' : duda ? 'duda: tiene código y no hay personas.json que lo compruebe' : 'hay datos del torneo y no consta';
      return { ...o, info, hallado, datos, par, sale, motivo, nota: sale && (par || seFue(f, o.k)) ? notaRetirada(f, o.k, par, info, indiceRk) : null };
    });
    const torneosDondeSale = todos.filter((o) => o.sale);
    // Campeonatos del índice donde consta (personas.json, por código, siguiendo alias) y que ninguna columna cargada del ranking enseña: el Súper Prestigio publicado «en juego» no tiene columna cargada
    // hasta que lo cargan en el Excel. Si hay una columna cargada del mismo tipo que no se pudo emparejar (con duda), esa fila ya puede ser este campeonato: no se repite.
    const idsDeColumnas = new Set([...EMPAREJOS.values()].map((e) => e.id).filter(Boolean)), gruposSinCasar = new Set(todos.filter((o) => !o.info).map((o) => (o.x.tipo === 'sp' ? 'sp' : 'otro')));
    const sinColumna = [];
    for (const t of LISTA_INDICE) {
      if (idsDeColumnas.has(t.id)) continue;
      const e = PJ && Object.hasOwn(PJ.torneos, t.id) ? PJ.torneos[t.id] : null, n = cod && e ? Object.keys(e).find((q) => e[q].some((c) => vigente(c) === cod)) : undefined;
      const grupo = t.tipo === 'sp' ? 'sp' : 'otro', entra = n !== undefined && !gruposSinCasar.has(grupo);
      const info = entra ? await cargarInfo(t.id) : null, par = info && info.parts.find((q) => String(q.id) === n) || null;
      sinColumna.push({ x: { nombre: t.nombre, fecha: t.fecha, tipo: t.tipo }, p: null, k: -1, extra: t.estado === 'terminado' ? 'terminado' : 'en_juego', t, hayEntrada: !!e, consta: n !== undefined, entra, info, par,
        nota: entra ? notaRetirada(f, -1, par, info, indiceRk) : null });
    }
    torneosDondeSale.push(...sinColumna.filter((q) => q.entra));
    // De más reciente a más antiguo, con un solo criterio para todos (con o sin columna del ranking): primero los que no han terminado, por su fecha de inicio; después los terminados, por su fin
    // (la última jornada publicada y, si no consta, la fecha del torneo). Sin fecha, al final de su grupo; con la misma fecha, por nombre. Una columna cargada sin datos del campeonato cuenta como terminada.
    const dia = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? d.slice(0, 10) : '');
    const claveOrden = (o) => { const terminado = ((o.t && o.t.estado) || (o.info && o.info.estado) || 'terminado') === 'terminado'; return { g: terminado ? 1 : 0, d: terminado ? dia(o.info && o.info.fin) || dia(o.x.fecha) : dia(o.x.fecha), n: o.x.nombre || '' }; };
    torneosDondeSale.sort((p, q) => { const a = claveOrden(p), b = claveOrden(q); return a.g - b.g || (a.d === b.d ? 0 : !a.d ? 1 : !b.d ? -1 : b.d.localeCompare(a.d)) || a.n.localeCompare(b.n, 'es'); });
    poner(caja,
      el('div', { class: 'ficha-titulo' }, el('h2', { id: 't-ficha' }, nombreRk(f)), cod ? botonYo(cod) : null),
      el('dl', { class: 'datos-ficha' },
        fila('Puesto', `${f.puesto}.º${f.empate ? ' (empatado)' : ''}`),
        fila('Licencia', f.licencia), fila('Licencia anterior', f.licencia_ant), fila('Asociación', f.asociacion),
        fila('Total', `${f.total} puntos (suman sus ${t.n_mejores} mejores puntuaciones)`),
        f.plaza_sp === undefined ? (f.plaza_ce ? fila('Campeonato de España', 'Tiene plaza pagada') : null)
          : !marcasDe(f).length && !f.por_repartir ? null                                // sin plaza no hay fila: no se dice «Sin plaza»
          : fila('Campeonato de España', el('span', { class: 'plazas-ficha' }, marcasDe(f).map(([k, v]) => el('span', null, etiquetaPlaza(k, t.plazas_provisionales, v), ' ',
            (v === 0.5 ? 'Media plaza ' + PLAZAS[k][1] + ': la comparte con su pareja, que también va' : PLAZAS[k][0] + (k === 'ranking' && t.plazas_provisionales ? ' provisional' : '') + ', ' + PLAZAS[k][1]) + '.')),
            f.por_repartir ? el('span', null, etiquetaRepartir(f), ' ', `Su pareja ha recibido una plaza ${f.por_repartir === 'sp' ? 'del Súper Prestigio' : 'del Open'} que quedó suelta: todavía no han dicho si van.`) : null))),
      lineaOtrosNombres(f),
      el('h3', { class: 'sub' }, 'Puntos por torneo'),
      torneosDondeSale.length ? el('ul', { class: 'puntos-ficha' }, torneosDondeSale.map(({ x, p, info, par, nota, extra, t: campeonato }) => {
        const filaClasi = par && info.clasi.find((r) => r.id === par.id);                // a su fila de la clasificación si se la encuentra; si no, al torneo
        const params = filaClasi ? { t: info.id, ver: 'clasificacion', g: filaClasi.grupo === 'B' ? 'B' : '', p: par.id } : (info ? { t: info.id } : null);
        const nombreEl = params ? el('a', { href: url('torneo.html', params) }, x.nombre) : x.nombre;
        return el('li', null,
          el('span', null, nombreEl, nota ? el('span', { class: 'sub' }, nota) : null),
          extra ? el('b', { class: 'sin-puntos' }, extra === 'terminado' ? sinColumnaTerminado(campeonato.tipo) : 'En juego · aún no puntúa') : el('b', null, p == null ? '—' : p));
      })) : el('p', { class: 'vacio' }, 'No aparece en ningún torneo de esta temporada.'),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'boton sec', onclick: () => { caja.hidden = true; poner(caja); document.dispatchEvent(new CustomEvent('ficha-cerrada')); } }, 'Cerrar la ficha')),
      new URLSearchParams(location.search).get('diag') === '1' ? tablaDiagnostico(a, f, cod, todos, sinColumna) : null);
    caja.hidden = false;
    caja.scrollIntoView({ block: 'start' });
  }
     
  /* Buscador del ranking (encima de la tabla): nombre, otros nombres y licencias, con assets/buscar.js. Tocar un resultado lleva a su fila, la resalta y abre su ficha.
     La búsqueda y la ficha abierta (?q=…&j=<fila>) quedan en la dirección: «atrás» y compartir funcionan. No se guarda nada en el navegador. */
  function buscadorRanking(a, tabla) {
    const filas = [...tabla.tBodies[0].rows];
    const otros = (f) => (Array.isArray(f.otros_nombres) ? f.otros_nombres.filter((x) => x && typeof x.nombre === 'string' && x.nombre).map((x) => x.nombre) : []);
    const indice = Buscar.indexar(a.ranking.map((f, i) => ({ i, f, nombres: [nombreRk(f), ...otros(f)], licencias: [{ texto: f.licencia, tipo: 'actual' }, { texto: f.licencia_ant, tipo: 'anterior' }] })));
    const entrada = el('input', { id: 'buscar-rk', type: 'search', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search',
      placeholder: Buscar.TEXTOS.ejemplo, 'aria-describedby': 'buscar-ayuda buscar-estado' });
    const borrar = el('button', { type: 'button', id: 'buscar-borrar', class: 'buscar-borrar', 'aria-label': 'Borrar la búsqueda', hidden: true }, '×');
    const estado = el('p', { id: 'buscar-estado', class: 'buscar-estado', role: 'status', 'aria-live': 'polite' });
    const lista = el('ul', { id: 'buscar-resultados', class: 'buscar-lista' });
    const extra = el('div', { class: 'buscar-extra' });
    const caja = el('section', { class: 'buscador-rk', role: 'search', 'aria-label': 'Buscar en el ranking' },
      el('label', { for: 'buscar-rk' }, 'Busca a un jugador'), el('div', { class: 'buscar-caja' }, entrada, borrar), el('p', { class: 'pista', id: 'buscar-ayuda' }, Buscar.TEXTOS.ayuda), estado, lista, extra);
    let ultimo = [];

    const ponerUrl = (cambios, empujar) => {
      const u = new URL(location.href);
      for (const [k, v] of Object.entries(cambios)) { if (v === '' || v == null) u.searchParams.delete(k); else u.searchParams.set(k, v); }
      if (u.href !== location.href) history[empujar ? 'pushState' : 'replaceState'](null, '', u);
    };
    const quitarMarca = () => filas.forEach((x) => x.classList.remove('encontrada'));
    function abrir(i, empujar) {
      quitarMarca();
      filas[i].classList.add('encontrada');
      filas[i].scrollIntoView({ block: 'center' });
      if (empujar) ponerUrl({ j: i + 1 }, true);
      fichaJugador(a.ranking[i]);
    }
    function cerrar() { const c = $('#ficha'); c.hidden = true; poner(c); quitarMarca(); }
    function pintar(r, texto) {
      ultimo = r.resultados;
      estado.textContent = r.tipo === 'corto' ? '' : r.total ? `${r.total} ${r.total === 1 ? 'resultado' : 'resultados'}` : 'Sin resultados.';
      lista.replaceChildren(...r.resultados.map((x) => {
        const motivo = x.via === 'licencia' ? `Licencia${x.licencia.tipo === 'anterior' ? ' anterior' : ''} ${x.licencia.texto}`
          : x.via === 'otro' ? ['También aparece como ', ...resaltado(x.nombre, texto)] : null;
        return el('li', null, el('button', { type: 'button', class: 'resultado-rk', onclick: () => abrir(x.item.i, true) },
          el('span', { class: 'rk-puesto' }, `${x.item.f.puesto}.º`),
          el('span', { class: 'rk-datos' }, el('span', { class: 'rk-nombre' }, resaltado(nombreRk(x.item.f), texto)), motivo ? el('span', { class: 'rk-motivo' }, motivo) : null)));
      }));
      const sug = r.sugerencia;
      extra.replaceChildren(...[
        r.tipo !== 'corto' && !r.total ? el('div', { class: 'buscar-vacio' }, el('p', null, Buscar.TEXTOS.sinResultado(texto)),
          sug ? el('p', null, el('button', { type: 'button', class: 'quizas', onclick: () => { entrada.value = nombreRk(sug.item.f); mostrar(true); entrada.focus(); } }, `¿Quizás ${nombreRk(sug.item.f)}?`)) : null) : null,
        r.mas ? el('p', { class: 'buscar-mas' }, `y ${r.mas} más`) : null].filter(Boolean));
    }
    // enUrl: apuntar la búsqueda en la dirección (sin añadir una entrada al historial: «atrás» no pasa por cada tecla)
    function mostrar(enUrl) {
      const texto = entrada.value;
      borrar.hidden = texto === '';
      pintar(Buscar.consultar(indice, texto), texto);
      if (enUrl) ponerUrl({ q: texto.trim() }, false);
    }
    const vaciar = () => { entrada.value = ''; clearTimeout(espera); mostrar(true); };
    let espera;
    entrada.addEventListener('input', () => { clearTimeout(espera); borrar.hidden = entrada.value === ''; espera = setTimeout(() => mostrar(true), ESPERA_BUSCAR); });
    entrada.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); vaciar(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(espera); mostrar(true); if (ultimo.length) abrir(ultimo[0].item.i, true); }
    });
    borrar.addEventListener('click', () => { vaciar(); entrada.focus(); });
    // «atrás» y «adelante»: la búsqueda y la ficha son las de la dirección
    const deLaDireccion = () => {
      const u = new URLSearchParams(location.search), j = Number(u.get('j'));
      entrada.value = u.get('q') || ''; mostrar(false);
      if (Number.isInteger(j) && j >= 1 && j <= filas.length) abrir(j - 1, false); else cerrar();
    };
    addEventListener('popstate', deLaDireccion);
    document.addEventListener('ficha-cerrada', () => { const e = $('tr.encontrada'); ponerUrl({ j: '' }, false); if (e) e.scrollIntoView({ block: 'center' }); });
    return { caja, iniciar: () => { if (new URLSearchParams(location.search).has('q') || new URLSearchParams(location.search).has('j')) deLaDireccion(); } };
  }

  function pintarRanking() {
    const a = RKE.a, t = a.torneo;
    document.title = t.nombre + (t.temporada ? ' ' + t.temporada : '');
        const datos = [t.temporada && 'Temporada ' + t.temporada, `${t.n_torneos} ${t.n_torneos === 1 ? 'torneo completado' : 'torneos completados'}`, t.fecha && 'Último: ' + fechaLarga(t.fecha)].filter(Boolean);
    $('#cab').replaceChildren(
      el('div', null, el('span', { class: 'etiqueta ' + (t.estado === 'en_juego' ? 'vivo' : t.estado === 'terminado' ? 'fin' : '') }, ESTADOS[t.estado] || t.estado), el('span', { class: 'etiqueta' }, 'Ranking')),
      el('h1', null, t.nombre), el('p', { class: 'linea' }, datos.join(' · ')));
    const jugados = a.torneos.map((x, k) => [x, k]).filter(([x]) => x.cargado);
    const porJugar = a.torneos.filter((x) => !x.cargado);
    const tabla = el('table', { class: 'clasi rk' },
      el('caption', { class: 'solo-lector' }, `${t.nombre}, temporada ${t.temporada || ''}`),
      el('thead', null, el('tr', null,
        el('th', { scope: 'col' }, 'Puesto'), el('th', { scope: 'col', class: 'izq' }, 'Jugador'), el('th', { scope: 'col', class: 'izq' }, 'Licencia'),
        jugados.map(([x]) => el('th', { scope: 'col', class: 'tor' }, x.nombre)),
        el('th', { scope: 'col' }, 'Total'), el('th', { scope: 'col' }, el('abbr', { title: 'Plaza para el Campeonato de España' }, t.plazas_ranking === undefined ? 'CE' : 'Plaza')))),
      el('tbody', null, a.ranking.map((f) => el('tr', { class: f.plaza_ce ? 'con-plaza' : null },
        el('td', null, el('span', { class: 'puesto' + (f.puesto <= 3 ? ' p' + f.puesto : '') }, f.puesto), f.empate ? el('abbr', { class: 'empate', title: 'Empatado' }, '=') : null),
        el('td', { class: 'jug' }, el('button', { type: 'button', class: 'nombre-rk', onclick: () => fichaJugador(f) }, nombreRk(f))),
        el('td', { class: 'lic' }, f.licencia || '', f.licencia_ant ? el('span', { class: 'sub' }, `(${f.licencia_ant})`) : null),
        jugados.map(([, k]) => (seFue(f, k)
          ? el('td', { class: 'cero abandono', title: TEXTO_ABANDONO }, f.puntos[k], el('span', { class: 'sub' }, 'abandono'))
          : el('td', { class: f.puntos[k] === 0 ? 'cero' : null }, f.puntos[k] == null ? '' : f.puntos[k]))),
        el('td', { class: 'gan' }, f.total), el('td', { class: 'ce' }, marcasDe(f).map(([k, v]) => etiquetaPlaza(k, t.plazas_provisionales, v)),
          f.por_repartir ? [etiquetaRepartir(f), el('span', { class: 'sub plaza-frase' }, fraseRepartir(f))] : null,
          t.plazas_provisionales && marcasDe(f).some(([k]) => k === 'ranking') ? el('span', { class: 'sub' }, 'provisional') : null)))));
    // Puesto y Licencia miden lo que su contenido; Jugador y Licencia se quedan fijos justo a continuación (--o1 y --o2, ver estilo.css)
    const fijas = () => { const [c1, c2] = tabla.rows[0].cells, x = c1.getBoundingClientRect().width; tabla.style.setProperty('--o1', x + 'px'); tabla.style.setProperty('--o2', (x + c2.getBoundingClientRect().width) + 'px'); };
    const medida = new ResizeObserver(fijas); medida.observe(tabla); [...tabla.rows[0].cells].slice(0, 3).forEach((c) => medida.observe(c));
        const pendientes = porJugar.filter((x) => !/cullera/i.test(x.nombre));
    const buscador = a.ranking.length ? buscadorRanking(a, tabla) : null;
    poner($('#contenido'),
      buscador && buscador.caja,
      el('p', { class: 'nota' }, `Suman las ${t.n_mejores} mejores puntuaciones de cada jugador. Pulsa un nombre para ver su ficha.`),
      a.ranking.length ? marco(tabla) : el('p', { class: 'vacio' }, 'El ranking aparecerá cuando haya resultados del primer torneo.'),
      pendientes.length ? el('p', { class: 'leyenda' }, 'Por jugar: ' + pendientes.map((x) => x.nombre + (x.fecha ? ` (${corta(x.fecha)})` : '')).join(' · ')) : null,
      a.ranking.some((f) => (f.abandonos || []).length) ? el('p', { class: 'nota', id: 'nota-abandono' }, '«abandono»: ese jugador abandonó o fue expulsado y no puntuó en ese torneo. Su compañero, que no abandonó, sí puntúa.') : null,
      notaPlazas(t));
    titulosEnDosLineas(tabla);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => titulosEnDosLineas(tabla));
    if (buscador) buscador.iniciar();
    return tabla;
  }

  // Si ya dijiste «Soy yo» y sales en el ranking, al entrar se baja a tu fila y se resalta (solo al entrar: esta función corre una vez por carga). Un enlace con búsqueda (?q), ficha (?j) o ancla manda él.
  async function entrarAlRankingComoYo(tabla) {
    if (!window.Cifra.yoGuardado()) return;
    await cargarPersonas();
    const c = codigoAlEntrar('q', 'j'), i = c ? RKE.a.ranking.findIndex((f) => vigente(f.codigo) === c) : -1;
    const fila = i >= 0 && tabla.tBodies[0].rows[i];
    if (!fila) return;
    fila.classList.add('encontrada');
    fila.scrollIntoView({ block: 'center' });
  }

  async function paginaRanking() {
    RKE.id = new URLSearchParams(location.search).get('r');
    if (!RKE.id || !/^[a-z0-9][a-z0-9-]{2,59}$/.test(RKE.id)) { $('#contenido').replaceChildren(el('p', { class: 'aviso alerta' }, 'Falta el ranking. Vuelve a la portada y elígelo.')); return; }
    if (BORRADOR) {
      document.body.prepend(el('div', { class: 'banda-prueba' }, 'Borrador privado: solo lo ves tú, con el token de este navegador. La web pública no lo enseña.'));
      if (!window.Mesa || !window.Mesa.token.obtener()) { borradorPrivado(); return; }
    }
    try { RKE.a = await leer(`${BASE}/${RKE.id}/actual.json`, true); }
    catch (e) { if (BORRADOR) borradorPrivado(); else $('#contenido').replaceChildren(el('p', { class: 'aviso alerta' }, 'No se ha encontrado este ranking. Puede que todavía no esté publicado.')); return; }
    if (!RKE.a.torneo || RKE.a.torneo.tipo !== 'ranking') { location.replace(url('torneo.html', { t: RKE.id })); return; }
    entrarAlRankingComoYo(pintarRanking());
  }

  /* =====================================================================
     PÁGINAS SUELTAS (retos, ejemplos del libro, federación): cáscaras cuyo contenido va cifrado en datos/extra-<página>.json (assets/extras.js)
     ===================================================================== */
  async function paginaExtra() {
    const cual = document.body.dataset.extra, X = window.Extras;
    let datos = null;
    try { datos = await leer(`${BASE}/${X.ruta(cual)}`, true); } catch (e) {
      if (!/ 404$/.test(e.message)) { poner($('main'), el('p', { class: 'aviso alerta' }, 'No se ha podido abrir esta página. Comprueba la conexión y prueba otra vez dentro de un minuto.')); return; }
    }
    const listo = datos && X.paraPintar(datos, cual, document);
    if (!listo) { poner($('main'), el('p', { class: 'vacio', id: 'preparando' }, 'Este contenido se está preparando.')); return; }
    if (listo.fragmento) { poner($('#extra'), listo.fragmento); const cab = $('#cabecera-cascara'); if (cab) cab.hidden = true; } // el contenido trae su propia cabecera
    document.dispatchEvent(new CustomEvent('extra-listo', { detail: listo }));
  }

  window.TuMesa = { el, poner, instante, fechaLarga, TIPOS, ESTADOS, TIPOS_CON_ENVIOS, url, conJugadores };

  document.addEventListener('DOMContentLoaded', async () => {
    bandaPrueba();
    const pagina = document.body.dataset.pagina;
    if ((pagina === 'portada' || pagina === 'torneo' || pagina === 'ranking' || pagina === 'extra' || pagina === 'resultado' || pagina === 'panel') && !BORRADOR && !(await desbloquear())) return;
    if (pagina === 'portada') portada();
    else if (pagina === 'torneo') torneo();
    else if (pagina === 'ranking') paginaRanking();
    else if (pagina === 'extra') paginaExtra();
    else if (pagina === 'panel') document.dispatchEvent(new CustomEvent('panel-listo', { detail: { leer, base: BASE, prueba: ES_PRUEBA } })); // assets/panel.js (envios.html)
    else if (pagina === 'resultado') document.dispatchEvent(new CustomEvent('resultado-listo', { detail: { leer, base: BASE } })); // assets/envios.js (no recibe la clave de la web: K_env sale de envios.json)
    document.querySelectorAll('a[data-conservar]').forEach((x) => { if (ES_PRUEBA) x.href = url(x.getAttribute('href')); });
  });
})();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js');
}
