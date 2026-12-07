/* El reparto de códigos de envío del panel (envios.html): de lo ya publicado en la web (actual.json, personas.json, datos/<id>/envios.json) saca quién es cada jugador, su sello y si ya tiene código activo en el intermediario;
   genera los códigos, los manda al Worker (de 200 en 200, repetible con los mismos códigos) y arma el texto para copiar. Sin DOM, sin almacenamiento y sin red propia: quien lo usa le da un cliente (assets/buzon.js).
   Ningún código en claro sale de aquí más que hacia `cliente.subirCodigos` (una vez) y hacia el texto que quien usa el panel pide copiar. `vaciar` deja la lista sin ninguno.

   Los sellos salen SIEMPRE del código de persona ya resuelto con los alias de personas.json (assets/persona.js): un alias que cambie el código de alguien cambiaría su sello y dejaría sus envíos huérfanos,
   así que lo que cambia a mano queda a la vista (`huerfanos`: sellos activos en el intermediario que ya no son de nadie de la lista) y nunca se regenera nada por sí solo. */
(function (raiz) {
  'use strict';
  const nodo = typeof module !== 'undefined' && module.exports;
  const C = () => (nodo ? require('./codigos.js') : raiz.Codigos), P = () => (nodo ? require('./persona.js') : raiz.Persona);
  const MAX_ENVIO = 200, MAX_REPETIDOS = 5;
  const nombreDe = (p, k) => [p['j' + k + '_nombre'], p['j' + k + '_apellido1'], p['j' + k + '_apellido2']].filter(Boolean).join(' ');

  /* preparar({ t, actual, personas, kEnv, activos, mesas? }) → modelo:
       nombre (del campeonato), parejas: [{ id, corto, jugadores: [jugador] }], jugadores: [jugador] (todos), faltan: [jugador con sello y sin código activo],
       sinIdentificar: [{ pareja, puesto, grupo, mesa }] (sin código de persona, o con el mismo que otro jugador), repetidos: [[jugador, jugador…]] (los que comparten código de persona, y por tanto sello: no se les genera nada), huerfanos: [sello], alcances (codigos.js, con las mesas de la jornada abierta si se dan).
     jugador: { pareja, puesto (1 o 2), nombre, corto (de la pareja), persona (código ya resuelto o null), sello (o null), activo, repetido? }.
     Dos jugadores con el mismo sello (el mismo código de persona, por ejemplo con un alias que junta dos) no se pueden distinguir: se quedan sin persona ni sello (`repetido: true`), salen en sinIdentificar y no se les genera código.
     actual: el actual.json de la web. personas: lo que devuelve Persona.leer(...).datos. kEnv: los 32 bytes. activos: GET /codigos ([{ sello, creado }]). mesas: [{ grupo, mesa, izq, dcha }]. */
  async function preparar({ t, actual, personas, kEnv, activos, mesas }) {
    const Co = C(), Pe = P();
    const clave = await Co.claveSellos(kEnv);
    const entrada = (personas && personas.torneos && personas.torneos[t]) || {};
    const activo = new Set((activos || []).map((a) => a.sello));
    const jugadores = [], parejas = [], porPersona = new Map();
    for (const p of (actual && actual.participantes) || []) {
      const id = String(p.id), n = p.j2_nombre || p.j2_apellido1 ? 2 : 1, lista = Array.isArray(entrada[id]) ? entrada[id] : [];
      const js = [];
      for (let k = 1; k <= n; k++) {
        const crudo = lista[k - 1] || null, persona = crudo ? Pe.resolver(personas, crudo) : null;
        const j = { pareja: id, puesto: k, nombre: nombreDe(p, k), corto: p.corto || 'Pareja ' + id, persona: persona && Co.esPersona(persona) ? persona : null, sello: null, activo: false };
        if (j.persona) { if (!porPersona.has(j.persona)) porPersona.set(j.persona, await Co.sello(clave, t, j.persona)); j.sello = porPersona.get(j.persona); j.activo = activo.has(j.sello); }
        js.push(j); jugadores.push(j);
      }
      parejas.push({ id, corto: p.corto || 'Pareja ' + id, jugadores: js });
    }
    const porSello = new Map(), crudos = {};
    for (const j of jugadores) if (j.sello) porSello.set(j.sello, [...(porSello.get(j.sello) || []), j]);
    const repetidos = [...porSello.values()].filter((g) => g.length > 1);
    for (const g of repetidos) for (const j of g) Object.assign(j, { persona: null, sello: null, activo: false, repetido: true });
    for (const p of parejas) crudos[p.id] = p.jugadores.map((j) => j.persona);
    const al = Co.alcances({ mesas: mesas || [], parejas: crudos }, (persona) => porPersona.get(persona) || null);
    const mios = new Set(porSello.keys());           // también los repetidos: su código activo no es «de nadie»
    return { t, nombre: (actual && actual.torneo && actual.torneo.nombre) || t, parejas, jugadores, faltan: jugadores.filter((j) => j.sello && !j.activo),
      sinIdentificar: al.sinIdentificar, repetidos, huerfanos: [...activo].filter((s) => !mios.has(s)), alcances: al };
  }

  /* Un código nuevo para cada jugador (que tiene que tener sello). regenerar: true revoca antes el que tuviera. → [{ codigo, sello, jugador, regenerar? }] */
  function crear(jugadores, { regenerar = false } = {}) {
    const lista = jugadores.filter((j) => j && j.sello), codigos = C().lote(lista.length);
    return lista.map((j, i) => ({ codigo: codigos[i], sello: j.sello, jugador: j, ...(regenerar ? { regenerar: true } : {}) }));
  }

  /* Manda al intermediario los códigos aún no registrados, de 200 en 200 y con los mismos códigos si se repite. Marca `registrado = true` en cada uno que entra.
     Si el intermediario dice que un código ya estaba usado por otra persona (nada de ese trozo se ha escrito), saca otros para ese trozo y lo reintenta, hasta MAX_REPETIDOS veces.
     → { enviados, error }: error es el del cliente (estado y error) o null. */
  async function enviar(cliente, items) {
    const pendientes = items.filter((i) => !i.registrado);
    let enviados = 0;
    for (let a = 0; a < pendientes.length; a += MAX_ENVIO) {
      const trozo = pendientes.slice(a, a + MAX_ENVIO);
      for (let intento = 0; ; intento++) {
        try { await cliente.subirCodigos(trozo.map((i) => ({ codigo: i.codigo, sello: i.sello, ...(i.regenerar ? { regenerar: true } : {}) }))); break; }
        catch (e) {
          if (e && e.error === 'codigo_repetido' && intento < MAX_REPETIDOS) {
            const nuevos = C().lote(trozo.length, { activos: items.map((i) => i.codigo).filter(Boolean) });
            trozo.forEach((i, k) => { i.codigo = nuevos[k]; });
            continue;
          }
          return { enviados, error: e || new Error('fallo') };
        }
      }
      for (const i of trozo) i.registrado = true;
      enviados += trozo.length;
    }
    return { enviados, error: null };
  }

  // Deja la lista sin ningún código: borra cada propiedad (también el código en memoria) y la vacía.
  function vaciar(items) {
    for (const i of items) for (const k of Object.keys(i)) delete i[k];
    items.length = 0;
  }

  // El texto de «Copiar todo»: el campeonato primero, y por cada pareja una línea por jugador.
  function textoParaCopiar(modelo, items) {
    const porSello = new Map(items.map((i) => [i.sello, i.codigo]));
    const l = [modelo.nombre, ''];
    for (const p of modelo.parejas) {
      const con = p.jugadores.filter((j) => j.sello && porSello.has(j.sello));
      if (!con.length) continue;
      l.push(`Pareja ${p.id} · ${p.corto}`, ...con.map((j) => `${j.nombre}: ${porSello.get(j.sello)}`), '');
    }
    return l.join('\n').replace(/\n+$/, '\n');
  }

  const API = { MAX_ENVIO, preparar, crear, enviar, vaciar, textoParaCopiar };
  if (nodo) module.exports = API; else raiz.Reparto = API;
})(typeof window !== 'undefined' ? window : globalThis);
