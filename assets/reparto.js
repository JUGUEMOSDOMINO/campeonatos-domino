/* Las entradas de los jugadores en el panel (envios.html): de lo ya publicado en la web (actual.json, personas.json, datos/<id>/envios.json) saca quién es cada jugador, su sello,
   las cuatro últimas cifras de su licencia (j1_licencia y j2_licencia del JSON cifrado del campeonato) y si ya está registrado en el intermediario; y arma la lista que se sube.
   Sin DOM, sin almacenamiento y sin red propia: quien lo usa le da un cliente (assets/buzon.js). Ni la licencia ni sus cuatro cifras salen de aquí: solo la clave de entrada, que ya viene
   mezclada con K_env (assets/envios.js, `clave4`), junto con el sello y la etiqueta pública (pareja y puesto).

   Los sellos salen SIEMPRE del código de persona ya resuelto con los alias de personas.json (assets/persona.js): un alias que cambie el código de alguien cambiaría su sello y dejaría sus envíos huérfanos,
   así que lo que cambia a mano queda a la vista (`huerfanos`: sellos registrados en el intermediario que ya no son de nadie de la lista). */
(function (raiz) {
  'use strict';
  const nodo = typeof module !== 'undefined' && module.exports;
  const C = () => (nodo ? require('./codigos.js') : raiz.Codigos), P = () => (nodo ? require('./persona.js') : raiz.Persona), V = () => (nodo ? require('./envios.js') : raiz.Envios);
  const nombreDe = (p, k) => [p['j' + k + '_nombre'], p['j' + k + '_apellido1'], p['j' + k + '_apellido2']].filter(Boolean).join(' ');

  /* preparar({ t, actual, personas, kEnv, activos }) → modelo:
       nombre (del campeonato), parejas: [{ id, corto, jugadores }], jugadores (todos),
       registrables: con sello y con cuatro cifras; sinLicencia: con sello y sin licencia en los datos («sin identificar»: no pueden enviar, envía su compañero o la otra pareja);
       sinPersona: sin código de persona (o con el mismo que otro: `repetido`), no se les puede registrar nada hasta identificarlos en el paso 6 de la mesa de control;
       faltan: registrables que aún no están en el intermediario; compartidas: [[jugador, jugador…]] que comparten las cuatro cifras (al entrar eligen su nombre);
       huerfanos: sellos registrados que no son de nadie de la lista.
     jugador: { pareja (id como texto), puesto (1 o 2), nombre, corto, persona, sello, cuatro, registrado, repetido? }.
     Dos jugadores con el mismo sello (el mismo código de persona, por ejemplo con un alias que junta dos) no se pueden distinguir: se quedan sin persona ni sello (`repetido: true`).
     actual: el actual.json de la web. personas: lo que devuelve Persona.leer(...).datos. kEnv: los 32 bytes. activos: GET /licencias ([{ sello, creado }]). */
  async function preparar({ t, actual, personas, kEnv, activos, mesas }) {
    const Co = C(), Pe = P(), E = V();
    const clave = await Co.claveSellos(kEnv);
    const entrada = (personas && personas.torneos && personas.torneos[t]) || {};
    const registrados = new Set((activos || []).map((a) => a.sello));
    const jugadores = [], parejas = [], porPersona = new Map();
    for (const p of (actual && actual.participantes) || []) {
      const id = String(p.id), n = p.j2_nombre || p.j2_apellido1 ? 2 : 1, lista = Array.isArray(entrada[id]) ? entrada[id] : [];
      const js = [];
      for (let k = 1; k <= n; k++) {
        const crudo = lista[k - 1] || null, persona = crudo ? Pe.resolver(personas, crudo) : null;
        const j = { pareja: id, puesto: k, nombre: nombreDe(p, k), corto: p.corto || 'Pareja ' + id, persona: persona && Co.esPersona(persona) ? persona : null, sello: null,
          cuatro: E.cuatroCifras(p['j' + k + '_licencia']), registrado: false };
        if (j.persona) { if (!porPersona.has(j.persona)) porPersona.set(j.persona, await Co.sello(clave, t, j.persona)); j.sello = porPersona.get(j.persona); j.registrado = registrados.has(j.sello); }
        js.push(j); jugadores.push(j);
      }
      parejas.push({ id, corto: p.corto || 'Pareja ' + id, jugadores: js });
    }
    const porSello = new Map();
    for (const j of jugadores) if (j.sello) porSello.set(j.sello, [...(porSello.get(j.sello) || []), j]);
    const repetidos = [...porSello.values()].filter((g) => g.length > 1);
    for (const g of repetidos) for (const j of g) Object.assign(j, { persona: null, sello: null, registrado: false, repetido: true });
    const registrables = jugadores.filter((j) => j.sello && j.cuatro), porCuatro = new Map();
    for (const j of registrables) porCuatro.set(j.cuatro, [...(porCuatro.get(j.cuatro) || []), j]);
    const crudos = {};
    for (const p of parejas) crudos[p.id] = p.jugadores.map((j) => j.persona);
    const al = Co.alcances({ mesas: mesas || [], parejas: crudos }, (persona) => porPersona.get(persona) || null);   // quién envía en cada pareja y mesa (lo usa jornadas.js)
    return { t, alcances: al, nombre: (actual && actual.torneo && actual.torneo.nombre) || t, parejas, jugadores, registrables,
      sinLicencia: jugadores.filter((j) => j.sello && !j.cuatro), sinPersona: jugadores.filter((j) => !j.sello), faltan: registrables.filter((j) => !j.registrado),
      compartidas: [...porCuatro.values()].filter((g) => g.length > 1), huerfanos: [...registrados].filter((s) => !porSello.has(s)) };
  }

  /* La lista que se sube (PUT /licencias): una entrada por jugador registrable → [{ sello, clave, pareja, puesto }]. Siempre la lista completa: sustituye a la anterior. */
  async function entradas(modelo, kEnv) {
    const E = V(), k = await E.claves(kEnv), out = [];
    for (const j of modelo.registrables) {
      const pareja = Number(j.pareja);
      if (Number.isInteger(pareja) && pareja >= 1 && pareja <= 9999) out.push({ sello: j.sello, clave: await E.clave4(k, modelo.t, j.cuatro), pareja, puesto: j.puesto });
    }
    return out;
  }

  /* Sube la lista. → { registradas, error }: error es el del cliente (estado y error) o null. */
  async function enviar(cliente, lista) {
    if (!lista.length) return { registradas: 0, error: null };
    try { const r = await cliente.subirLicencias(lista); return { registradas: r.registradas, error: null }; }
    catch (e) { return { registradas: 0, error: e || new Error('fallo') }; }
  }

  const API = { preparar, entradas, enviar };
  if (nodo) module.exports = API; else raiz.Reparto = API;
})(typeof window !== 'undefined' ? window : globalThis);
