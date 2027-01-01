/* La lógica del apartado «Ranking» del panel (assets/ranking-apartado.js), sobre el archivo de datos del ranking (programas-domino, privado; formato en
   docs/ranking/Datos_ranking.md): comprobar el Excel antes de pasarlo, jugadores y licencias, la lista de enero, corregir torneos, comparar dos versiones
   y apuntar quién sale distinto. Nunca cambia lo que recibe: devuelve datos nuevos. Las cuentas son de motor_ranking.js.
   Sin DOM y sin red: lo usa publicar.html y, en Node, las pruebas. */
(function (raiz) {
  'use strict';
  const nodo = typeof module !== 'undefined' && module.exports;
  const M = nodo ? require('./motor_ranking.js') : raiz.MotorRanking;
  const D = nodo ? require('./datos_ranking.js') : raiz.DatosRanking;
  const SO = nodo ? require('./ranking-sombra.js') : raiz.RankingSombra;
  const LP = nodo ? require('./leerpdf.js') : raiz.LeerPdf;

  const vacio = (x) => x === null || x === undefined || x === '';
  const nombreDe = (f) => [f.nombre, f.apellido1].filter(Boolean).join(' ');
  const como = (x) => (vacio(x) ? 'nada' : x === true ? 'sí' : x === false ? 'no' : String(x));

  /* ---------- pasar al panel: el cálculo tiene que coincidir con la hoja WEB del Excel ---------- */
  const DE_FILA = [['nombre', 'nombre'], ['apellido1', 'primer apellido'], ['licencia', 'licencia'], ['licencia_ant', 'licencia anterior'], ['asociacion', 'asociación']];
  const DE_TORNEO = [['nombre', 'nombre'], ['fecha', 'fecha'], ['tipo', 'tipo'], ['categoria', 'categoría'], ['parejas', 'parejas'], ['cargado', 'con resultados']];
  const DE_RANKING = [['id', 'identificador'], ['temporada', 'temporada'], ['estado', 'estado'], ['n_torneos', 'torneos con resultados'], ['n_mejores', 'mejores que suman'],
    ['plazas_ce', 'plazas'], ['plazas_ranking', 'plazas del ranking'], ['sp_jugado', 'Súper Prestigio jugado'], ['open_jugado', 'Open jugado'], ['plazas_provisionales', 'plazas provisionales'],
    ['plazas_vacias', 'plazas vacías'], ['plazas_vacias_sp', 'plazas SP vacías'], ['plazas_vacias_open', 'plazas Open vacías'], ['n_jugadores', 'jugadores'], ['normativa_url', 'enlace de la normativa']];
  const distintos = (campos, a, b) => campos.filter(([k]) => (vacio(a[k]) ? '' : String(a[k])) !== (vacio(b[k]) ? '' : String(b[k]))).map(([k, n]) => `${n}: ${como(a[k])} / ${como(b[k])}`);

  /* excel: el documento de la hoja WEB (Ranking.leer). → [{ puesto (null si no es de un jugador), nombre, texto: «qué: Excel / panel» }]; vacía si coincide. */
  function comprobar(excel, datos) {
    const nuevo = M.calcular(datos).doc, porNombre = new Map();
    const pon = (puesto, nombre, textos) => { if (!textos.length) return; const k = `${puesto}|${nombre}`, x = porNombre.get(k) || porNombre.set(k, { puesto, nombre, textos: [] }).get(k); x.textos.push(...textos); };
    pon(null, 'Datos generales', distintos(DE_RANKING, excel.torneo, nuevo.torneo));
    for (let i = 0; i < Math.max(excel.torneos.length, nuevo.torneos.length); i++) {
      const a = excel.torneos[i], b = nuevo.torneos[i];
      if (a && b) pon(null, a.nombre || b.nombre, distintos(DE_TORNEO, a, b));
      else pon(null, (a || b).nombre, [`el torneo solo sale en ${a ? 'el Excel' : 'el panel'}`]);
    }
    for (const j of SO.comparar(excel, nuevo)) pon(j.puesto, j.nombre, [j.texto]);
    for (const [a, b] of SO.unir(excel, nuevo)) if (a && b) pon(a.puesto, nombreDe(a), distintos(DE_FILA, a, b));
    return [...porNombre.values()].map((x) => ({ puesto: x.puesto, nombre: x.nombre, texto: x.textos.join(' · ') }));
  }

  /* ---------- jugadores y licencias ---------- */
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const texto = (x) => String(x === null || x === undefined ? '' : x).trim();
  const MAX_LICENCIA = 9999;   // la web solo admite «46/ 0000» (Ranking.validar)
  const LARGA = `La web solo admite licencias de hasta 4 cifras. No la guardo: avisa a quien mantiene la web.`;
  // → '' si el número vale, o la frase que explica por qué no
  function malaLicencia(n) {
    if (!Number.isInteger(n) || n < 1) return 'La licencia son solo cifras, sin «46/».';
    return n > MAX_LICENCIA ? LARGA : '';
  }
  const anioVale = (a) => Number.isInteger(a) && a >= 2000 && a <= 2100;
  const exigir = (vale, frase) => { if (!vale) throw new Error(frase); };
  const filaNueva = (lista) => (lista.some((x) => x.fila) ? { fila: Math.max(...lista.map((x) => x.fila || 0)) + 1 } : {});
  const jugadorDe = (datos, codigo) => { const j = datos.jugadores.find((x) => x.codigo === codigo); exigir(j, 'Ese jugador ya no está en los datos del ranking.'); return j; };
  const licenciasDe = (datos, codigo) => datos.licencias.filter((l) => l.codigo === codigo);
  const numerosDe = (datos, codigo) => licenciasDe(datos, codigo).filter((l) => typeof M.lic(l.licencia) === 'number');
  const ultima = (ls) => ls.slice().sort((a, b) => (a.desde || 0) - (b.desde || 0))[ls.length - 1] || null;
  // La licencia de la FVD que vale hoy (la del año más reciente) y el año desde el que sigue valiendo `n` para alguien
  const vigenteDe = (datos, codigo) => ultima(numerosDe(datos, codigo));
  const valeDesde = (l, anio) => !l.hasta || l.hasta >= anio;
  const otrosCon = (datos, n, desde, codigo) => datos.licencias.filter((l) => l.codigo !== codigo && M.lic(l.licencia) === n && valeDesde(l, desde));

  function nombreLimpio(x) {
    const n = { nombre: texto(x.nombre), apellido1: texto(x.apellido1), apellido2: texto(x.apellido2) || null };
    exigir(n.nombre && n.apellido1, 'Escribe el nombre y el primer apellido.');
    for (const v of Object.values(n)) exigir(v === null || (!/[\d@]/.test(v) && v.length <= 60), 'El nombre no puede llevar cifras ni «@», ni pasar de 60 letras.');
    return n;
  }
  function asociacionLimpia(x) {
    const a = texto(x) || null;
    exigir(a === null || (!/[\d@]/.test(a) && a.length <= 60), 'La asociación no puede llevar cifras ni «@», ni pasar de 60 letras.');
    return a;
  }

  // El código del jugador no cambia nunca ni se reutiliza: el siguiente al mayor que haya salido (también en el historial)
  function nuevoCodigo(datos) {
    const usados = [...datos.jugadores.map((j) => j.codigo), ...datos.licencias.map((l) => l.codigo), ...(datos.historial || []).flatMap((h) => h.cambios.map((c) => c[0]))];
    const n = usados.reduce((m, c) => { const x = /^J(\d+)$/.exec(texto(c)); return x ? Math.max(m, Number(x[1])) : m; }, 0);
    return 'J' + String(n + 1).padStart(4, '0');
  }

  function ponerLicencia(datos, codigo, { licencia, desde, asociacion, alta }) {
    const mala = malaLicencia(licencia);
    exigir(!mala, mala);
    exigir(anioVale(desde), 'Escribe el año desde el que vale, con sus cuatro cifras.');
    const mias = numerosDe(datos, codigo);
    exigir(!mias.some((l) => M.lic(l.licencia) === licencia && valeDesde(l, desde)), `Ya tiene la licencia ${licencia}.`);
    exigir(!otrosCon(datos, licencia, desde, codigo).length, `La licencia ${licencia} ya es de otro jugador.`);
    exigir(!mias.some((l) => (l.desde || 0) > desde), 'Ya tiene otra licencia que empieza más tarde. Revisa el año.');
    const antes = vigenteDe(datos, codigo);
    for (const l of mias) if (valeDesde(l, desde)) l.hasta = Math.max(desde - 1, l.desde || desde - 1);
    datos.licencias.push({ ...filaNueva(datos.licencias), licencia, codigo, asociacion: asociacion === undefined ? (antes ? antes.asociacion : null) : asociacionLimpia(asociacion), desde, hasta: null, alta: alta || null });
    return datos;
  }
  function nuevaLicencia(datos, codigo, x) {
    const d = copia(datos);
    jugadorDe(d, codigo);
    return ponerLicencia(d, codigo, x);
  }
  // Los códigos de quienes ya se llaman igual (nombre y primer apellido, sin mirar tildes ni mayúsculas)
  const repetidos = (datos, x) => datos.jugadores.filter((j) => LP.norm(`${j.nombre} ${j.apellido1}`) === LP.norm(`${x.nombre} ${x.apellido1}`)).map((j) => j.codigo);
  function nuevoJugador(datos, x) {
    const d = copia(datos), codigo = nuevoCodigo(d);
    d.jugadores.push({ ...filaNueva(d.jugadores), codigo, ...nombreLimpio(x), renuncia_ce: false, plaza_suelta: null, notas: null });
    if (!vacio(x.licencia)) ponerLicencia(d, codigo, x);
    return { datos: d, codigo };
  }
  function corregirJugador(datos, codigo, x) {
    const d = copia(datos);
    Object.assign(jugadorDe(d, codigo), nombreLimpio(x));
    const l = vigenteDe(d, codigo) || ultima(licenciasDe(d, codigo));
    if (l && x.asociacion !== undefined) l.asociacion = asociacionLimpia(x.asociacion);
    return d;
  }

  /* ---------- la lista de enero: licencia anterior, licencia nueva y nombre ---------- */
  const numeroDe = (x) => { const s = texto(x).replace(/^46\s*\/\s*/, ''); return /^\d+$/.test(s) ? Number(s) : null; };
  function leerLista(pegado) {
    const out = [];
    String(pegado || '').split(/\r?\n/).forEach((linea, i) => {
      const l = linea.replace(/46\s*\/\s*/g, '').trim();
      if (!l) return;
      const partes = /[\t;,]/.test(l) ? l.split(/[\t;,]/) : (/^(\S+)\s+(\S+)\s+(.*)$/.exec(l) || [l, l]).slice(1);
      const [a, b, ...resto] = partes.map((x) => x.trim());
      if (!out.length && !/\d/.test(`${a}${b || ''}`)) return;                    // la fila de títulos
      out.push({ n: i + 1, anterior: numeroDe(a), nueva: numeroDe(b), nombre: resto.filter(Boolean).join(' '), linea: linea.trim() });
    });
    return out;
  }
  // ¿El nombre de la lista es el de este jugador? Tienen que salir su nombre y su primer apellido, en cualquier orden.
  function cuadra(j, nombre) {
    const t = LP.norm(nombre).split(' ');
    return !!nombre && LP.norm(`${j.nombre} ${j.apellido1}`).split(' ').every((w) => t.includes(w));
  }
  // Qué pasaría con cada línea. → { desde, cambia, yaEstaba, noEncontrado, dudoso }; cada una, la línea con `codigo`, `jugador` y, en las dudosas, `motivo`.
  function planEnero(datos, lineas, desde) {
    const p = { desde, cambia: [], yaEstaba: [], noEncontrado: [], dudoso: [] };
    const con = (n) => [...new Set(datos.licencias.filter((l) => l.codigo && M.lic(l.licencia) === n).map((l) => l.codigo))].map((c) => datos.jugadores.find((j) => j.codigo === c)).filter(Boolean);
    const tiene = (codigo, n) => numerosDe(datos, codigo).some((l) => M.lic(l.licencia) === n && valeDesde(l, desde));
    const firma = (x) => `${x.anterior}|${x.nueva}|${LP.norm(x.nombre)}`;
    // Las que dicen cosas distintas de la misma licencia no se tocan; de dos iguales, vale una
    const choca = (x) => lineas.some((y) => firma(y) !== firma(x) && ((x.anterior !== null && y.anterior === x.anterior) || (x.nueva !== null && y.nueva === x.nueva)));
    const vistas = new Set(), codigos = new Set();
    for (const x of lineas) {
      const dudar = (motivo) => p.dudoso.push({ ...x, motivo });
      if (x.anterior === null || x.nueva === null) { dudar('No entiendo la línea: licencia anterior, licencia nueva y nombre.'); continue; }
      if (choca(x)) { dudar('Repetida: la lista dice dos cosas distintas de esa licencia.'); continue; }
      if (vistas.has(firma(x))) { dudar('Línea repetida.'); continue; }
      vistas.add(firma(x));
      const mala = malaLicencia(x.nueva);
      if (mala) { dudar(mala); continue; }
      const todos = con(x.anterior), iguales = todos.filter((j) => cuadra(j, x.nombre));
      if (!todos.length) {
        const ya = con(x.nueva).find((j) => cuadra(j, x.nombre) && tiene(j.codigo, x.nueva));
        if (ya) p.yaEstaba.push({ ...x, codigo: ya.codigo, jugador: nombreDe(ya) }); else p.noEncontrado.push(x);
        continue;
      }
      if (iguales.length !== 1) { dudar(iguales.length ? 'Hay varios jugadores con esa licencia y ese nombre.' : `El nombre no cuadra: la licencia ${x.anterior} es de ${todos.map(nombreDe).join(' y de ')}.`); continue; }
      const j = iguales[0], y = { ...x, codigo: j.codigo, jugador: nombreDe(j) };
      if (codigos.has(j.codigo)) { dudar('Repetida: ese jugador ya sale en otra línea.'); continue; }
      codigos.add(j.codigo);
      if (tiene(j.codigo, x.nueva)) p.yaEstaba.push(y);
      else if (otrosCon(datos, x.nueva, desde, j.codigo).length) p.dudoso.push({ ...y, motivo: `La licencia ${x.nueva} ya es de otro jugador.` });
      else if (numerosDe(datos, j.codigo).some((l) => (l.desde || 0) > desde)) p.dudoso.push({ ...y, motivo: 'Ya tiene otra licencia que empieza más tarde. Revisa el año.' });
      else p.cambia.push(y);
    }
    return p;
  }
  // Solo lo que «se cambia»; la asociación se queda
  function aplicarEnero(datos, plan) {
    const d = copia(datos);
    for (const x of plan.cambia) ponerLicencia(d, x.codigo, { licencia: x.nueva, desde: plan.desde });
    return d;
  }

  /* ---------- corregir un torneo ---------- */
  const torneoDe = (datos, col) => { const t = datos.torneos.find((x) => x.col === col); exigir(t, 'Ese torneo ya no está en el ranking.'); return t; };
  // Lo que se escribe en la fila de un torneo por un jugador: su licencia en la fecha del torneo (o «NO» si no tiene) y su nombre
  function paraFila(datos, codigo, fecha) {
    const j = jugadorDe(datos, codigo), nombre = [j.nombre, j.apellido1].filter(Boolean).join(' ');
    const lics = licenciasDe(datos, codigo).map((l) => ({ lic: M.lic(l.licencia), desde: l.desde || null, hasta: l.hasta || null })).filter((l) => l.lic !== null);
    const r = LP.licenciaEn({ lics }, fecha);
    return { lic: r.lic === null ? 'NO' : r.lic, nombre };
  }
  // fila: el número de fila dentro del torneo (f.fila). cambios: campos de la fila (motor_ranking.CAMPOS_FILA); null vacía la casilla
  function corregirFila(datos, col, fila, cambios) {
    const d = copia(datos), t = torneoDe(d, col), f = t.resultados.find((x, i) => (x.fila || i + 1) === fila);
    exigir(f, 'Esa fila ya no está en el torneo.');
    for (const k of M.CAMPOS_FILA) if (k in cambios) f[k] = vacio(cambios[k]) ? null : cambios[k];
    return d;
  }
  const CAMPOS_TORNEO = ['nombre', 'fecha', 'tipo', 'partidas', 'categoria_forzada', 'fecha_licencias'];
  function corregirTorneo(datos, col, cambios) {
    const d = copia(datos), t = torneoDe(d, col);
    for (const k of CAMPOS_TORNEO) if (k in cambios) t[k] = vacio(cambios[k]) ? null : cambios[k];
    return d;
  }
  // La web enseña los torneos hasta el primer hueco: al sacar uno, los de detrás se corren un sitio
  function sacar(d, col) {
    const t = torneoDe(d, col);
    d.torneos = d.torneos.filter((x) => x !== t);
    for (const x of d.torneos) if (x.col > col) x.col -= 1;
    d.torneos.sort((a, b) => a.col - b.col);
    return t;
  }
  function quitar(datos, col) { const d = copia(datos); sacar(d, col); return d; }
  // «No puntúa»: el torneo se guarda aparte, en `apartados`, y no cuenta hasta que se recupere
  function apartar(datos, col, cuando) {
    const d = copia(datos), t = sacar(d, col);
    d.apartados = [...(d.apartados || []), { ...t, apartado: cuando }];
    return d;
  }
  function recuperar(datos, i) {
    const d = copia(datos), x = (d.apartados || [])[i];
    exigir(x, 'Ese torneo ya no está apartado.');
    exigir(d.torneos.length < 20, 'El ranking ya tiene 20 torneos: no cabe otro.');
    const { apartado, ...t } = x, col = Math.min(t.col, d.torneos.length + 1);
    for (const y of d.torneos) if (y.col >= col) y.col += 1;
    d.torneos = [...d.torneos, { ...t, col }].sort((a, b) => a.col - b.col);
    d.apartados.splice(i, 1);
    if (!d.apartados.length) delete d.apartados;
    return d;
  }

  /* ---------- los ✖ y ⚠ dichos en claro: con el torneo y el puesto, o con el jugador ---------- */
  const quien = (datos, codigo) => { const j = datos.jugadores.find((x) => x.codigo === codigo); return j ? `${[j.nombre, j.apellido1].filter(Boolean).join(' ')} (${codigo})` : codigo || 'sin código'; };
  // Cada aviso de DatosRanking.validar señala una celda del Excel: se busca a qué corresponde. → [{ nivel, donde, texto, col, fila }]
  function avisos(datos) {
    const out = [];
    for (const a of D.validar(datos)) {
      const n = Number(a.celda.slice(1));
      let donde = '', col = a.torneo, fila = null;
      const t = datos.torneos.find((x) => x.col === (a.hoja === 'Torneos' ? n - 2 : col));
      const en = t ? `«${t.nombre || 'Torneo sin nombre'}»` : '';
      if (a.hoja === 'Torneos') { donde = en; col = n - 2; }
      else if (a.hoja === 'Resultados') {
        fila = n - (3 + (col - 1) * 203 + 2);
        const f = t && t.resultados.find((x, i) => (x.fila || i + 1) === fila);
        donde = f ? `${en}, grupo ${f.grupo || '—'}, puesto ${f.puesto === null || f.puesto === undefined ? '—' : f.puesto}` : en;
      } else if (a.hoja === 'Licencias') { const l = datos.licencias.find((x, i) => (x.fila || 3 + i) === n); donde = l ? `Licencia ${l.licencia} de ${quien(datos, l.codigo)}` : 'Licencias'; }
      else if (a.hoja === 'Jugadores') { const j = datos.jugadores.find((x, i) => (x.fila || 3 + i) === n); donde = j ? quien(datos, j.codigo) : 'Jugadores'; }
      for (const parte of a.texto.split(/(?=[✖⚠])/)) {
        const msg = parte.replace(/^[✖⚠]\s*/, '').trim();
        if (msg) out.push({ nivel: parte[0], donde, texto: donde ? `${donde}: ${msg}` : msg, col, fila });
      }
    }
    return out;
  }
  // Para enseñarlos: sin el resumen del torneo cuando ya sale la fila que lo causa (el Excel dice las dos cosas)
  const RESUMEN = [[/^Algún puesto no tiene/, /Este puesto no tiene/], [/^Licencia fuera/, /Licencia que no está/], [/^Un jugador sale dos/, /sale dos veces en el torneo/],
    [/^Retirada fuera/, /Retirada: escribe/], [/^Falta el caso de una/, /Falta el caso de la/]];
  function visibles(datos) {
    const todos = avisos(datos);
    return todos.filter((a) => a.fila !== null || !RESUMEN.some(([resumen, fila]) => resumen.test(a.texto.slice(a.donde ? a.donde.length + 2 : 0))
      && todos.some((b) => b.col === a.col && b.fila !== null && fila.test(b.texto))));
  }
  /* Los ✖ que un cambio crea y antes no estaban. El Excel dice un solo error por fila: si la fila ya estaba en rojo y al arreglarlo asoma otro,
     no es nuevo (los que de verdad se crean salen también en el aviso del torneo). */
  function nuevosErrores(antes, despues) {
    const clave = (a) => (a.fila === null ? a.texto : a.donde), habia = new Map();
    for (const a of avisos(antes)) if (a.nivel === '✖') habia.set(clave(a), (habia.get(clave(a)) || 0) + 1);
    return avisos(despues).filter((a) => a.nivel === '✖').filter((a) => { const n = habia.get(clave(a)) || 0; if (n) habia.set(clave(a), n - 1); return !n; }).map((a) => a.texto);
  }

  /* ---------- quién sale distinto, y apuntarlo ---------- */
  function ranking(datos) {
    const r = M.calcular(datos);
    return new Map(r.doc.ranking.map((f, i) => [r.codigos[i], f]));
  }
  // → [{ codigo, nombre, antes: { puesto, total, licencia, asociacion } o null, despues: igual o null }] de quien cambia en algo de lo que se ve
  function cambiosEntre(antes, despues) {
    const a = ranking(antes), b = ranking(despues), out = [];
    const visto = (f) => (f ? { puesto: f.puesto, total: f.total, licencia: f.licencia, asociacion: f.asociacion, nombre: nombreDe(f) } : null);
    for (const codigo of new Set([...b.keys(), ...a.keys()])) {
      const x = visto(a.get(codigo)), y = visto(b.get(codigo));
      if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ codigo, nombre: (y || x).nombre, antes: x, despues: y });
    }
    return out;
  }
  const MAX_HISTORIAL = 50;
  // En el historial van códigos de jugador, nunca nombres: el nombre se busca al enseñarlo
  function anotar(antes, despues, que, fecha) {
    const d = copia(despues);
    const cambios = cambiosEntre(antes, despues).map((c) => [c.codigo, c.antes && c.antes.puesto, c.antes && c.antes.total, c.despues && c.despues.puesto, c.despues && c.despues.total]);
    d.historial = [{ fecha, que, cambios }, ...(d.historial || [])].slice(0, MAX_HISTORIAL);
    return d;
  }

  /* ---------- comparar dos versiones de los datos (un Excel que llega, o una guardada antes) ---------- */
  const aFecha = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : iso || 'sin fecha');
  const igual = (a, b) => (vacio(a) ? '' : String(a)) === (vacio(b) ? '' : String(b));
  const edicion = (n) => { const m = /(\d+)\s*[ºª°]/.exec(n || ''); return m ? +m[1] : null; };
  // Cada torneo de `b` con el suyo de `a`: primero mismo nombre y fecha, después el que se le parece (misma fecha y edición)
  function parejasDeTorneos(a, b) {
    const libres = a.slice(), de = new Map();
    const tomar = (t, vale) => { const i = libres.findIndex(vale); if (i >= 0) de.set(t, libres.splice(i, 1)[0]); };
    for (const t of b) tomar(t, (x) => x.fecha === t.fecha && LP.norm(x.nombre) === LP.norm(t.nombre));
    for (const t of b) if (!de.has(t)) tomar(t, (x) => (edicion(x.nombre) === null || edicion(t.nombre) === null || edicion(x.nombre) === edicion(t.nombre)) && LP.mismoTorneo(t, x));
    return { de, sobran: libres };
  }
  const celda = (k, v) => (vacio(v) ? '' : /^lic/.test(k) ? String(M.lic(v) === null ? 'NO' : M.lic(v)) : String(v));
  const filaDe = (f) => JSON.stringify(M.CAMPOS_FILA.map((k) => celda(k, f[k])));
  function filasQueCambian(a, b) {
    const quedan = a.resultados.map(filaDe), out = [];
    for (const f of b.resultados) { const i = quedan.indexOf(filaDe(f)); if (i >= 0) quedan.splice(i, 1); else out.push(f); }
    const n = Math.max(out.length, quedan.length);
    return n ? (n === 1 ? 'cambia 1 fila' : `cambian ${n} filas`) : '';
  }
  const DE_TORNEOS = [['nombre', 'nombre'], ['fecha', 'fecha'], ['tipo', 'tipo'], ['partidas', 'partidas'], ['categoria_forzada', 'categoría'], ['fecha_licencias', 'fecha de las licencias'], ['col', 'posición']];
  const DE_JUGADOR = [['nombre', 'nombre'], ['apellido1', 'primer apellido'], ['apellido2', 'segundo apellido'], ['renuncia_ce', 'renuncia'], ['plaza_suelta', 'plaza suelta'], ['notas', 'notas']];
  const DE_LICENCIA = [['asociacion', 'asociación'], ['desde', 'año desde'], ['hasta', 'año hasta'], ['alta', 'día de alta']];
  const DE_AJUSTES = [['antes_alta', 'contar antes del alta'], ['n_mejores', 'mejores que suman'], ['plazas_ce', 'plazas'], ['web_id', 'identificador'], ['normativa_url', 'enlace de la normativa']];
  const cambiosDe = (campos, a, b) => campos.filter(([k]) => !igual(a[k], b[k])).map(([k, n]) => `${n}: ${como(a[k])} → ${como(b[k])}`);
  // Empareja dos listas por la primera clave que coincida. → { pares: [[a, b]], pierde: [a], anade: [b] }
  function emparejar(a, b, claves) {
    const libres = a.slice(), de = new Map();
    for (const clave of claves) for (const y of b) {
      if (de.has(y)) continue;
      const i = libres.findIndex((x) => clave(x) === clave(y));
      if (i >= 0) de.set(y, libres.splice(i, 1)[0]);
    }
    return { pares: [...de].map(([y, x]) => [x, y]), pierde: libres, anade: b.filter((y) => !de.has(y)) };
  }
  /* Qué pasa al cambiar `antes` por `despues`. → { pierde, anade, cambia: { torneos, jugadores, licencias }, ajustes: [frases], nada } */
  function diferencias(antes, despues) {
    const out = { pierde: {}, anade: {}, cambia: {}, ajustes: cambiosDe(DE_AJUSTES, antes.ajustes, despues.ajustes) };
    const tor = (t) => `«${t.nombre || 'Torneo sin nombre'}» (${aFecha(t.fecha)})`;
    const { de, sobran } = parejasDeTorneos(antes.torneos, despues.torneos);
    // Un torneo que pasa a «no puntúa» no se pierde: se guarda aparte
    const yaApartados = new Set((antes.apartados || []).map((t) => JSON.stringify(t))), recienApartados = (despues.apartados || []).filter((t) => !yaApartados.has(JSON.stringify(t)));
    const aparte = new Set(parejasDeTorneos(sobran, recienApartados).de.values());
    out.pierde.torneos = sobran.filter((t) => !aparte.has(t)).map(tor);
    out.anade.torneos = despues.torneos.filter((t) => !de.has(t)).map(tor);
    out.cambia.torneos = despues.torneos.filter((t) => de.has(t)).map((t) => {
      const filas = filasQueCambian(de.get(t), t), c = [...cambiosDe(DE_TORNEOS, de.get(t), t), ...(filas ? [filas] : [])];
      return c.length ? `${tor(t)}: ${c.join(' · ')}` : null;
    }).filter(Boolean);
    out.cambia.torneos.unshift(...[...aparte].map((t) => `${tor(t)}: deja de puntuar (se guarda aparte)`));
    const clavesJ = [(j) => j.codigo || LP.norm(`${j.nombre} ${j.apellido1}`)];
    const J = emparejar(antes.jugadores, despues.jugadores, clavesJ);
    const nombreJ = (j) => `${[j.nombre, j.apellido1].filter(Boolean).join(' ')} (${j.codigo || 'sin código'})`;
    out.pierde.jugadores = J.pierde.map(nombreJ); out.anade.jugadores = J.anade.map(nombreJ);
    out.cambia.jugadores = J.pares.map(([a, b]) => { const c = cambiosDe(DE_JUGADOR, a, b); return c.length ? `${nombreJ(a)}: ${c.join(' · ')}` : null; }).filter(Boolean);
    const L = emparejar(antes.licencias, despues.licencias, [(l) => `${l.codigo}|${M.lic(l.licencia)}|${l.desde}`, (l) => `${l.codigo}|${M.lic(l.licencia)}`]);
    const nombreL = (datos, l) => { const n = M.lic(l.licencia); return `${typeof n === 'number' ? '46/ ' + String(n).padStart(4, '0') : l.licencia} de ${quien(datos, l.codigo)}`; };
    out.pierde.licencias = L.pierde.map((l) => nombreL(antes, l)); out.anade.licencias = L.anade.map((l) => nombreL(despues, l));
    out.cambia.licencias = L.pares.map(([a, b]) => { const c = cambiosDe(DE_LICENCIA, a, b); return c.length ? `${nombreL(despues, b)}: ${c.join(' · ')}` : null; }).filter(Boolean);
    if (antes.temporada !== despues.temporada) out.ajustes.push(`temporada: ${antes.temporada} → ${despues.temporada}`);
    if (!!antes.cerrada !== !!despues.cerrada) out.ajustes.push(`temporada cerrada: ${como(!!antes.cerrada)} → ${como(!!despues.cerrada)}`);
    if (JSON.stringify(antes.plazas_manual) !== JSON.stringify(despues.plazas_manual)) out.ajustes.push('cambian las plazas puestas a mano');
    out.nada = !out.ajustes.length && ['pierde', 'anade', 'cambia'].every((k) => Object.values(out[k]).every((x) => !x.length));
    return out;
  }
  /* Los datos que quedan al traer un Excel (`delExcel`, de DatosRanking.importar) sobre los del panel: lo que el Excel no guarda se conserva
     (historial, torneos apartados, el identificador del campeonato de cada torneo y cualquier campo nuevo). */
  function importarSobre(actual, delExcel) {
    const d = { ...copia(actual), ...copia(delExcel) };
    d.ajustes = { ...actual.ajustes, ...delExcel.ajustes, contacto: delExcel.ajustes.contacto || actual.ajustes.contacto || null };
    const { de } = parejasDeTorneos(actual.torneos, d.torneos);
    for (const t of d.torneos) if (de.get(t) && de.get(t).web_id) t.web_id = de.get(t).web_id;
    if (actual.apartados) {
      const vuelven = parejasDeTorneos(actual.apartados, d.torneos).de, ya = new Set([...vuelven.values()]);
      d.apartados = copia(actual.apartados.filter((x) => !ya.has(x)));
      if (!d.apartados.length) delete d.apartados;
    }
    return d;
  }

  // Cuántos jugadores tienen una licencia o un «nombre en el ranking» corregidos en «Nombres y jugadores»: con los datos en el panel ya no se aplican.
  const correccionesDelApartado6 = (nombres) => Object.values((nombres && nombres.personas) || {}).filter((p) => p.lic || (p.nom && p.nom.rk)).length;

  const API = { correccionesDelApartado6, copia, avisos, visibles, nuevosErrores, cambiosEntre, anotar, MAX_HISTORIAL, diferencias, importarSobre, paraFila, corregirFila, corregirTorneo, quitar, apartar, recuperar, comprobar, malaLicencia, nuevoCodigo, repetidos, nuevaLicencia, nuevoJugador, corregirJugador, vigenteDe, leerLista, planEnero, aplicarEnero };
  if (nodo) module.exports = API; else raiz.RankingCambios = API;
})(typeof window !== 'undefined' ? window : globalThis);
