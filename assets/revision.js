/* Revisión de una jornada en el panel de envíos (envios.html): qué dicen los envíos de cada mesa, qué se puede hacer con ella y el bloque para pegar en la hoja P.k del Excel.
   Módulo puro (sin DOM, sin red propia, sin almacenamiento): quien lo usa le da lo que devolvió el intermediario y un cliente (assets/buzon.js) para los cambios. Lo prueba pruebas/probar_revision.cjs.

   NUNCA SE FÍA DEL SERVIDOR: cada mesa se juzga con assets/juicio.js (que abre cada sobre con Envios.abrir). De lo que dice el servidor solo se lee «aceptado» y «descartado», porque son decisiones de la mesa de control;
   y un «aceptado» solo vale como resultado si su sobre abre y su marca cuadra.

   ESTADOS DE UNA MESA:
     sin_jugadores  un lado no tiene a nadie identificado (no hay quien envíe)        sin_envios  nadie ha enviado nada que cuente
     coinciden      todos los que han enviado dicen lo mismo y hay las dos parejas     aceptada    la mesa de control ha aceptado un resultado y no queda nada sin resolver
     a_medias       hay un resultado aceptado y queda algún envío sin aceptar ni descartar (una acción que se cortó: se termina con planTerminar)
     incoherente    todo lo demás: una sola pareja ha enviado, las parejas no coinciden, la misma pareja no coincide, un envío ilegible, dos aceptados distintos…

   ACCIONES: cada una es un plan { titulo, j, visto, pasos: [{ grupo, mesa, sello, estado, motivo?, ya, hecho }] } que `ejecutar` lleva al intermediario paso a paso, en orden y cada uno una vez.
   `j` es la jornada de la que se leyó la mesa (cada fila la lleva): un plan nunca va a otra jornada aunque la pantalla haya cambiado. `visto` es { grupo, mesa, resultado }: lo que la mesa de control tenía delante al aceptar
   (null si el plan no acepta nada). POST /estado identifica el envío por grupo, mesa y sello, así que un jugador puede reenviar entre la lectura y el clic. Primera capa: cada paso lleva `visto`, la versión del envío
   que se leyó, y el intermediario solo cambia el estado si sigue siendo esa (si no, 409 «cambiado» y no escribe nada: `ejecutar` para ahí y lo dice). Segunda capa: `cambiada` lo detecta al volver a leer, por si el
   intermediario aceptara algo distinto de lo visto. Única excepción: los descartes de «Escribir el mío» van sin `visto` (el resultado de la mesa de control manda sobre cualquier envío).
   Cada paso es idempotente: `ya` = el envío ya está en ese estado según la última lectura, `hecho` = ya se mandó. Si se corta a medias, la próxima lectura deja la mesa «a_medias» y repetir termina solo lo que falta.
   Los motivos van al intermediario (120 caracteres como mucho) y los verá quien envió. */
(function (raiz) {
  'use strict';
  const nodo = typeof module !== 'undefined' && module.exports;
  const E = () => (nodo ? require('./envios.js') : raiz.Envios), Ju = () => (nodo ? require('./juicio.js') : raiz.Juicio);
  const MOTIVO = { descartar: 'Descartado por la mesa de control', otro: 'Se aceptó otro envío de esta mesa', corregido: 'Lo ha corregido la mesa de control', suplantado: 'suplantado' };   // «suplantado» es exacto: el servidor deja reenviar a quien tiene un envío descartado con ese motivo
  const clave = (m) => m.grupo + '|' + m.mesa;
  const unicos = (l) => [...new Set(l)];

  /* leer({ k, t, j, mesas, sellosDe, envios }) → { filas }: una por mesa de `mesas` (assets/jornada.js, mesasDeJornada), en el mismo orden.
     fila: { mesa, j (la jornada leída), juicio (assets/juicio.js; null si no hay a quién juzgar), estado, resultado (el aceptado o el que coincide, o null), reclamaciones }. envios y reclamaciones: lo que da GET /j/{j}/envios.
   `reclamaciones`: [{ sello, hora, resultado (el reclamado, o null si no se puede leer) }] de esa mesa, solo las que siguen en revisión, por hora: un jugador cambió su envío después de que la mesa de control lo resolviera.
   Son solo para mirar: no cambian el estado de la mesa, ni su resultado, ni el bloque del Excel. */
  async function leer({ k, t, j, mesas, sellosDe, envios, reclamaciones, tipo }) {   // tipo: 'parejas' = una partida por encuentro (assets/envios.js); sin él, el SP
    const lado = (ids) => unicos(ids.flatMap((i) => (sellosDe && sellosDe[i]) || []));
    const con = mesas.map((m) => ({ m, i: lado(m.izq), d: lado(m.dcha) }));
    const lista = con.filter((x) => x.i.length && x.d.length).map((x) => ({ grupo: x.m.grupo, mesa: x.m.mesa }));
    const filas = [];
    for (const { m, i, d } of con) {
      if (!i.length || !d.length) { filas.push({ mesa: m, j, juicio: null, estado: 'sin_jugadores', resultado: null, reclamaciones: [] }); continue; }
      const juicio = await Ju().juzgar({ k, t, j, mesa: { grupo: m.grupo, mesa: m.mesa, i, d }, envios: envios || [], mesas: lista, tipo });
      versiones(juicio, m, envios || []);
      filas.push({ mesa: m, j, juicio, ...clasificar(juicio), reclamaciones: await reclamadas({ k, t, j, m, lista: reclamaciones, tipo }) });
    }
    return { filas };
  }
  // Las reclamaciones pendientes de una mesa, abiertas con la misma clave que los envíos (el resultado solo vale si el sobre abre y la marca cuadra). Una forma rara se ignora.
  async function reclamadas({ k, t, j, m, lista, tipo }) {
    const fuera = [];
    for (const x of Array.isArray(lista) ? lista : []) {
      if (!x || typeof x !== 'object' || x.estado !== 'revision' || x.grupo !== m.grupo || x.mesa !== m.mesa || typeof x.sello !== 'string' || typeof x.marca !== 'string' || !x.sobre || typeof x.sobre.iv !== 'string' || typeof x.sobre.ct !== 'string') continue;
      let resultado = null;
      try { resultado = await E().abrir(k, x.sobre, x.marca, t, j, x.grupo, x.mesa, x.sello, tipo); } catch (e) { resultado = null; }
      fuera.push({ sello: x.sello, hora: Number.isFinite(x.hora) ? x.hora : null, resultado: resultado || null });
    }
    return fuera.sort((a, c) => (a.hora ?? 0) - (c.hora ?? 0) || (a.sello < c.sello ? -1 : 1));
  }
  // La versión de cada envío tal como la dio el intermediario (la más alta por jugador, como hace assets/juicio.js): es lo que se manda como `visto` al decidir.
  function versiones(juicio, m, envios) {
    const v = new Map();
    for (const e of envios) if (e.grupo === m.grupo && e.mesa === m.mesa && Number.isInteger(e.version) && !(v.has(e.sello) && v.get(e.sello) >= e.version)) v.set(e.sello, e.version);
    for (const x of juicio.envios) x.version = v.has(x.sello) ? v.get(x.sello) : null;
  }
  const contados = (f) => (f.juicio ? f.juicio.envios.filter((e) => !e.anterior && e.lado) : []);
  function clasificar(juicio) {
    const cs = juicio.envios.filter((e) => !e.anterior && e.lado);
    const aceptados = cs.filter((e) => e.servidor.estado === 'aceptado' && e.resultado);
    if (aceptados.length) {
      const rs = unicos(aceptados.map((e) => e.resultado));
      if (rs.length > 1) return { estado: 'incoherente', resultado: null };
      return { estado: cs.some((e) => e.servidor.estado !== 'aceptado') ? 'a_medias' : 'aceptada', resultado: rs[0] };
    }
    if (!cs.length) return { estado: 'sin_envios', resultado: null };
    if (juicio.veredicto === 'coinciden' && juicio.grupos.length === 1) return { estado: 'coinciden', resultado: juicio.grupos[0].resultado };
    return { estado: 'incoherente', resultado: null };
  }

  /* ---------- planes ---------- */
  // `conVisto = false`: el paso no manda `visto` (el Worker lo admite al descartar): solo lo usa «Escribir el mío», donde el resultado de la mesa de control manda sobre cualquier envío.
  const paso = (f, e, estado, motivo, conVisto = true) => ({ grupo: f.mesa.grupo, mesa: f.mesa.mesa, sello: e.sello, estado, ...(motivo ? { motivo } : {}), ...(conVisto && Number.isInteger(e.version) ? { visto: e.version } : {}), ya: e.servidor.estado === estado, hecho: false });
  const elegir = (f, sello) => {
    const e = contados(f).find((x) => x.sello === sello);
    if (!e) throw new Error('Ese envío no está entre los de esta mesa.');
    return e;
  };
  const visto = (f, resultado) => ({ grupo: f.mesa.grupo, mesa: f.mesa.mesa, resultado });
  const nombre = (f) => `grupo ${f.mesa.grupo}, mesa ${f.mesa.numero != null ? f.mesa.numero : f.mesa.mesa}`;

  // Todos los envíos de una mesa donde todos coinciden.
  function planAceptarTodos(f) {
    if (f.estado !== 'coinciden') throw new Error('Solo se aceptan de una vez las mesas en las que todos coinciden.');
    return { titulo: `Aceptar el resultado de ${nombre(f)}`, j: f.j, visto: visto(f, f.resultado), pasos: contados(f).map((e) => paso(f, e, 'aceptado')) };
  }
  // Uno: primero se acepta el elegido y después se descartan los demás (si se corta entre medias, la mesa queda «a medias» y se ve).
  function planAceptarUno(f, sello) {
    const e = elegir(f, sello);
    if (!e.resultado) throw new Error('Ese envío no se puede leer, así que no se puede aceptar.');
    return { titulo: `Aceptar un envío de ${nombre(f)}`, j: f.j, visto: visto(f, e.resultado), pasos: [paso(f, e, 'aceptado'), ...contados(f).filter((x) => x !== e).map((x) => paso(f, x, 'descartado', MOTIVO.otro))] };
  }
  // `suplantado`: alguien envió en nombre de esa persona. El envío se descarta con el motivo exacto «suplantado» y esa persona puede volver a enviar el suyo.
  function planDescartar(f, sello, suplantado = false) {
    return { titulo: `${suplantado ? 'Descartar como suplantado' : 'Descartar'} un envío de ${nombre(f)}`, j: f.j, visto: null, pasos: [paso(f, elegir(f, sello), 'descartado', suplantado ? MOTIVO.suplantado : MOTIVO.descartar)] };
  }
  // La mesa de control escribe el resultado ella misma (va al bloque de la hoja P.k): todos los envíos de la mesa se descartan, SIN `visto`. Si el jugador reenviara sin parar, cada descarte con `visto`
  // daría 409 y no se podría apuntar el resultado; lo escrito a mano manda sobre cualquier envío, también sobre uno que la mesa de control no ha visto. Aceptar sí manda siempre `visto`.
  function planEscribirMio(f, resultado, tipo) {
    if (!E().leerResultado(resultado, tipo)) throw new Error('Ese resultado no vale.');
    return { titulo: `Escribir el resultado de ${nombre(f)}`, j: f.j, visto: null, resultado, pasos: contados(f).map((e) => paso(f, e, 'descartado', MOTIVO.corregido, false)) };
  }
  // Una mesa «a medias»: lo que coincide con lo aceptado se acepta y lo demás se descarta.
  function planTerminar(f) {
    if (f.estado !== 'a_medias') throw new Error('Esta mesa no está a medias.');
    return { titulo: `Terminar ${nombre(f)}`, j: f.j, visto: visto(f, f.resultado), pasos: contados(f).filter((e) => e.servidor.estado !== 'aceptado').map((e) => (e.resultado === f.resultado ? paso(f, e, 'aceptado') : paso(f, e, 'descartado', MOTIVO.otro))) };
  }

  /* ¿Lo que tiene ahora la mesa ya no es lo que vio la mesa de control? `vistos`: { 'grupo|mesa': resultado } de lo que se aceptó desde este panel. Sin nada visto, no hay nada que comparar.
     Vale tanto una mesa «aceptada» con otro resultado como una con dos aceptados distintos (resultado null). */
  const cambiada = (f, vistos) => { const v = vistos && vistos[clave(f.mesa)]; return v !== undefined && v !== f.resultado; };

  // Lleva un plan al intermediario, en la jornada del plan, en orden, un paso a la vez. → { hechos, error, cambiado, paso }: error es el del cliente (o null); `cambiado` es true si el intermediario paró el paso porque el envío ya
  // no era el que se leyó (409 «cambiado»): ese paso (`paso`) no escribió nada y los siguientes no se mandan. Lo que ya estaba como se pide o ya se mandó no se manda otra vez.
  async function ejecutar(cliente, plan) {
    const j = plan.j;
    let hechos = 0;
    for (const p of plan.pasos) {
      if (p.ya || p.hecho) { hechos++; continue; }
      try { await cliente.estado(j, { grupo: p.grupo, mesa: p.mesa, sello: p.sello, estado: p.estado, ...(p.motivo ? { motivo: p.motivo } : {}), ...(p.visto !== undefined ? { visto: p.visto } : {}) }); p.hecho = true; hechos++; }
      catch (e) { const cambiado = !!e && e.estado === 409 && e.error === 'cambiado'; return { hechos, error: e || new Error('fallo'), cambiado, paso: cambiado ? p : null }; }
    }
    return { hechos, error: null, cambiado: false, paso: null };
  }

  /* El bloque para pegar en la hoja P.k del Excel, una línea por mesa jugada: pareja de la izquierda, sus partidas, las del rival, sus tantos, los del rival y el número de mesa (columnas B a G).
     La columna H (NO DISPUTADO) no se toca: las mesas que van como «no se ha jugado» no llevan línea y se listan aparte para marcarlas a mano. Solo entran los resultados que la mesa de control ha aceptado
     (filas «aceptada» y cuyo resultado sigue siendo el que vio: `vistos`, ver `cambiada`) o ha escrito ella (`manuales`, { 'grupo|mesa': resultado }, que pisa lo demás). → { lineas, texto, noDisputados: [{ grupo, mesa, numero }], sinResultado }. */
  const PAREJA = /^\d{1,4}$/;
  /* Parejas (una partida por encuentro): una línea por mesa aceptada, «Mesa | Tantos izq | Tantos dcha», con el número de mesa global (la B sigue la numeración de la A), ordenada por mesa.
     Sin la «T» de por tiempo (el programa ya lo detecta) ni la pareja. «No se ha jugado» no lleva línea. `sinAceptar`: las mesas sin resultado, para completarlas desde las actas. */
  // Hoja P.n del Excel de parejas (confirmado por Jeel): títulos en la fila 6 (B MESA, C TANTOS PAREJA IZQUIERDA, D TANTOS PAREJA DERECHA) y datos desde la fila 7; igual para el grupo B (mesa global).
  // Este es el único sitio de la celda donde se pega el bloque que hace bloquePartida.
  const CELDA_PEGAR_PARTIDA = 'B7';
  const instruccionPartida = (n) => `Pega este bloque en la celda ${CELDA_PEGAR_PARTIDA} de la hoja P.${n} (Pegar valores).`;
  function bloquePartida(filas, manuales, vistos, publicados) {
    const lineas = [], noDisputados = [], sinAceptar = [], otra = otraCosa(manuales, publicados, 'parejas');
    for (const f of filas) {
      const mano = manuales && manuales[clave(f.mesa)];
      const r = mano || (f.estado === 'aceptada' && !cambiada(f, vistos) ? f.resultado : null), lec = r ? E().leerResultado(r, 'parejas') : null;
      const numero = f.mesa.numero != null ? f.mesa.numero : f.mesa.mesa;
      if (!lec) { sinAceptar.push({ grupo: f.mesa.grupo, mesa: f.mesa.mesa, numero }); continue; }
      if (otra.tomar(f, r, lineas)) continue;
      if (lec.noJugada) { noDisputados.push({ grupo: f.mesa.grupo, mesa: f.mesa.mesa, numero }); continue; }
      lineas.push([numero, lec.tantos[0], lec.tantos[1]]);
    }
    lineas.sort((a, b) => a[0] - b[0]);
    return { lineas, texto: lineas.map((l) => l.join('\t')).join('\n') + (lineas.length ? '\n' : ''), noDisputados, sinAceptar, sinResultado: sinAceptar.length, ...otra.fuera };
  }
  function bloque(filas, manuales, vistos, tipo, publicados) {
    if (tipo === 'parejas') return bloquePartida(filas, manuales, vistos, publicados);
    const lineas = [], noDisputados = [], otra = otraCosa(manuales, publicados);
    let sinResultado = 0;
    for (const f of filas) {
      const mano = manuales && manuales[clave(f.mesa)];
      if (!PAREJA.test(String(f.mesa.izq[0]))) { sinResultado++; continue; }   // el número se pega tal cual en el Excel: tiene que ser solo un número de pareja
      const r = mano || (f.estado === 'aceptada' && !cambiada(f, vistos) ? f.resultado : null), lec = r ? E().leerResultado(r) : null;
      if (!lec) { sinResultado++; continue; }
      if (otra.tomar(f, r, lineas)) continue;
      if (lec.noJugada) { noDisputados.push({ grupo: f.mesa.grupo, mesa: f.mesa.mesa, numero: f.mesa.numero }); continue; }
      lineas.push([f.mesa.izq[0], lec.partidas[0], lec.partidas[1], lec.tantos[0], lec.tantos[1], f.mesa.numero]);
    }
    return { lineas, texto: lineas.map((l) => l.join('\t')).join('\n') + (lineas.length ? '\n' : ''), noDisputados, sinResultado, ...otra.fuera };
  }

  /* ---------- lo publicado ---------- */
  // ¿Dice `res` otra cosa que la web (`p`, el emparejamiento publicado de esa mesa)? Un resultado ilegible no cuenta.
  function difiere(res, p, tipo) {
    const l = E().leerResultado(res, tipo);
    if (!l) return false;
    if (l.noJugada) return p.estado !== 'nd';
    return p.estado !== 'jugada' || l.tantos[0] !== p.t_izq || l.tantos[1] !== p.t_dcha || (tipo !== 'parejas' && (l.partidas[0] !== p.p_izq || l.partidas[1] !== p.p_dcha));
  }
  // La línea de una mesa con las cifras publicadas, o null si no la lleva (no jugada, sin cifras o sin número de pareja).
  function lineaPublicada(f, p, tipo) {
    const m = f.mesa, parejas = tipo === 'parejas', numero = m.numero != null ? m.numero : m.mesa, cifras = parejas ? [p.t_izq, p.t_dcha] : [p.p_izq, p.p_dcha, p.t_izq, p.t_dcha];
    if (p.estado !== 'jugada' || !cifras.every((x) => Number.isInteger(x)) || (!parejas && !PAREJA.test(String(m.izq[0])))) return null;
    return parejas ? [numero, ...cifras] : [m.izq[0], ...cifras, numero];
  }
  // En qué no coincide lo guardado de una mesa publicada: envíos (si hay aceptados, solo esos; los descartados por la mesa de control no cuentan, assets/juicio.js ya los quita) y lo escrito a mano.
  function contraste(f, p, manuales, tipo) {
    const cs = contados(f).concat(f.juicio ? f.juicio.envios.filter((e) => e.anterior) : []).filter((e) => e.resultado);
    const aceptados = cs.filter((e) => e.servidor.estado === 'aceptado'), m = manuales && manuales[clave(f.mesa)];
    return { mesa: f.mesa, publicado: p, envios: unicos((aceptados.length ? aceptados : cs).map((e) => e.resultado)).filter((r) => difiere(r, p, tipo)), mano: m && difiere(m, p, tipo) ? m : null };
  }
  // Para `bloque`: una mesa publicada cuyo resultado (`r`, el que iba a pegarse) no coincide con la web lleva lo PUBLICADO, nunca el antiguo, y queda marcada.
  function otraCosa(manuales, publicados, tipo) {
    const fuera = { distintas: [], aparte: [], marcadas: new Set() };
    return { fuera, tomar(f, r, lineas) {
      const p = publicados && !f.mesa.pendiente && publicados[clave(f.mesa)];
      if (!p || !difiere(r, p, tipo)) return false;
      fuera.distintas.push(contraste(f, p, manuales, tipo));
      const l = lineaPublicada(f, p, tipo);
      if (l) { lineas.push(l); fuera.marcadas.add(l); } else fuera.aparte.push({ mesa: f.mesa, estado: p.estado });
      return true;
    } };
  }

  /* «Ver todas»: el bloque con TODAS las mesas, también las ya publicadas, solo para comprobar (no cambia nada). De una publicada va lo que dice la web (`publicados`: { 'grupo|mesa': emparejamiento }),
     que puede llevar una corrección hecha en el Excel; de las demás, lo mismo que en `bloque`. `distinta`: ver `contraste`.
     → { lineas: [{ campos, publicada, distinta }], texto, publicadas, distintas, aparte: [{ mesa, estado }], sinResultado: [mesa] } */
  function bloqueCompleto(filas, publicados, manuales, vistos, tipo) {
    const parejas = tipo === 'parejas', lineas = [], publicadas = [], distintas = [], aparte = [], sinResultado = [];
    for (const f of filas) {
      const m = f.mesa;
      if (m.pendiente) {
        const b = bloque([f], manuales, vistos, tipo);
        if (b.lineas.length) lineas.push({ campos: b.lineas[0], publicada: false, distinta: false });
        else if (b.noDisputados.length) aparte.push({ mesa: m, estado: 'no_jugada' });
        else sinResultado.push(m);
        continue;
      }
      const p = publicados[clave(m)];
      if (!p) { sinResultado.push(m); continue; }
      publicadas.push(m);
      const d = contraste(f, p, manuales, tipo), distinta = !!(d.envios.length || d.mano), campos = lineaPublicada(f, p, tipo);
      if (distinta) distintas.push(d);
      if (p.estado !== 'jugada') aparte.push({ mesa: m, estado: p.estado });
      else if (!campos) sinResultado.push(m);
      else lineas.push({ campos, publicada: true, distinta });
    }
    if (parejas) lineas.sort((a, b) => a.campos[0] - b.campos[0]);
    return { lineas, texto: lineas.map((l) => l.campos.join('\t')).join('\n') + (lineas.length ? '\n' : ''), publicadas, distintas, aparte, sinResultado };
  }

  const API = { bloqueCompleto, difiere, MOTIVO, CELDA_PEGAR_PARTIDA, instruccionPartida, leer, planAceptarTodos, planAceptarUno, planDescartar, planEscribirMio, planTerminar, cambiada, ejecutar, bloque };
  if (nodo) module.exports = API; else raiz.Revision = API;
})(typeof window !== 'undefined' ? window : globalThis);
