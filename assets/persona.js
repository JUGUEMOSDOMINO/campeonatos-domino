/* Código de persona y el archivo público de correspondencias (datos/personas.json, siempre cifrado).
   Sin dependencias del navegador ni almacenamiento: lo usan publicar.html, las páginas de la web y las pruebas en Node.

   EL CÓDIGO: 8 caracteres al azar (crypto.getRandomValues) del alfabeto de 31 «23456789ABCDEFGHJKMNPQRSTUVWXYZ» (sin 0, O, 1, I, L) más 1 de control.
   El control hace que la suma de (posición + 1) × valor de los 9 caracteres sea múltiplo de 31. Como 31 es primo y los pesos 1 a 9 son distintos y no nulos:
   cualquier cambio de un carácter cambia la suma, y cualquier intercambio de dos seguidos también (la diferencia es (peso − peso vecino) × (a − b), distinta de 0).
   Nunca se deriva del nombre ni de la licencia. Se guarda sin guiones («XXXXXXXXX») y se muestra «XXXX-XXXX-X». Al leerlo se aceptan minúsculas, espacios y guiones.

   EL ARCHIVO PÚBLICO (datos/personas.json, cifrado como todo lo de datos/; sin nombres ni licencias):
     { "v": 1,
       "torneos": { "<id del campeonato>": { "<nº de pareja o jugador>": ["<código del jugador 1>", "<código del jugador 2>" | null] } },
       "alias": { "<código antiguo>": "<código que lo sustituye>" } }
   Una entrada de torneo se sustituye entera (nunca se mezcla con la anterior): así un número de pareja que ya no es el mismo no apunta a nadie por error. */
(function (raiz) {
  'use strict';

  const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', N = 31, LARGO = 9;
  const valor = (c) => ALFABETO.indexOf(c);
  const suma = (s) => { let t = 0; for (let i = 0; i < s.length; i++) t += (i + 1) * valor(s[i]); return t; };

  // El carácter de control de 8 caracteres: el que deja la suma de los 9 en múltiplo de 31 (el peso 9 tiene inverso 7 módulo 31).
  const control = (ocho) => ALFABETO[((N - (suma(ocho) % N)) % N) * 7 % N];
  const formaOk = (s) => typeof s === 'string' && s.length === LARGO && [...s].every((c) => valor(c) >= 0);
  const esCodigo = (s) => formaOk(s) && suma(s) % N === 0;

  // Lo que escribe una persona o lee el programa → los 9 caracteres, o null si no es un código. Acepta minúsculas, espacios y guiones.
  function normalizar(texto) {
    if (typeof texto !== 'string') return null;
    const s = texto.replace(/[\s-]+/g, '').toUpperCase();
    return esCodigo(s) ? s : null;
  }
  const mostrar = (c) => (esCodigo(c) ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` : '');

  // Un carácter al azar sin sesgo (se descarta lo que no cabe en un múltiplo de 31).
  function alAzar() {
    const u = new Uint8Array(1), tope = 256 - (256 % N);
    do raiz.crypto.getRandomValues(u); while (u[0] >= tope);
    return ALFABETO[u[0] % N];
  }
  // Un código nuevo que `existe` (función: código → ¿ya está, también como alias?) no conoce.
  function nuevo(existe) {
    for (;;) {
      let s = '';
      for (let i = 0; i < LARGO - 1; i++) s += alAzar();
      s += control(s);
      if (!existe || !existe(s)) return s;
    }
  }

  /* ---------- datos/personas.json ---------- */
  const ID = /^[a-z0-9][a-z0-9-]{2,59}$/;
  const vacio = () => ({ v: 1, torneos: {}, alias: {} });
  const clon = (o) => JSON.parse(JSON.stringify(o));
  const entradaOk = (e) => !!e && typeof e === 'object' && !Array.isArray(e)
    && Object.entries(e).every(([k, v]) => /^\d{1,3}$/.test(k) && Array.isArray(v) && v.length >= 1 && v.length <= 2 && v.every((c) => c === null || esCodigo(c)));
  function leer(texto) {
    let d;
    try { d = typeof texto === 'string' ? JSON.parse(texto) : texto; } catch (e) { return { error: 'personas.json no es un JSON válido.' }; }
    if (!d || typeof d !== 'object' || d.v !== 1 || !d.torneos || typeof d.torneos !== 'object' || Array.isArray(d.torneos) || !d.alias || typeof d.alias !== 'object' || Array.isArray(d.alias)) return { error: 'personas.json no tiene la forma esperada.' };
    if (!Object.entries(d.torneos).every(([k, e]) => ID.test(k) && entradaOk(e))) return { error: 'personas.json tiene un campeonato que no vale.' };
    if (!Object.entries(d.alias).every(([k, v]) => esCodigo(k) && esCodigo(v) && k !== v)) return { error: 'personas.json tiene un alias que no vale.' };
    return { datos: d };
  }
  const aTexto = (d) => JSON.stringify({ v: 1, torneos: Object.fromEntries(Object.keys(d.torneos).sort().map((k) => [k, d.torneos[k]])), alias: Object.fromEntries(Object.keys(d.alias).sort().map((k) => [k, d.alias[k]])) }, null, 1) + '\n';

  // El código vigente de uno (siguiendo los alias; sin bucles). null si no es un código.
  function resolver(d, cod) {
    let c = normalizar(cod);
    if (!c) return null;
    const vistos = new Set();
    while (d && d.alias && Object.prototype.hasOwnProperty.call(d.alias, c) && !vistos.has(c)) { vistos.add(c); c = d.alias[c]; }
    return c;
  }
  // Un campeonato entero: la entrada anterior se sustituye (no se mezcla). mapa: { '<nº>': [cod1, cod2] }; sin mapa o vacío, se quita.
  function conTorneo(d, id, mapa) {
    const r = clon(d || vacio());
    const e = {};
    for (const [k, v] of Object.entries(mapa || {})) { const cs = (v || []).map((c) => (esCodigo(c) ? c : null)); if (cs.some(Boolean)) e[k] = cs; }
    if (Object.keys(e).length) r.torneos[id] = e; else delete r.torneos[id];
    return r;
  }
  // Suma alias (código antiguo → vigente). Una cadena A→B→C queda como A→C y B→C; un alias que cierra un bucle o apunta a sí mismo no se guarda.
  // Con `reemplazar`, el mapa que llega (el del archivo de nombres, que es el que manda) sustituye al que había: un alias que se quitó al separar a dos personas deja de resolver.
  function conAlias(d, alias, reemplazar) {
    const r = clon(d || vacio());
    if (reemplazar) r.alias = {};
    for (const [k, v] of Object.entries(alias || {})) if (esCodigo(k) && esCodigo(v) && k !== v) r.alias[k] = v;
    for (const k of Object.keys(r.alias)) { const f = resolver(r, k); if (f === k || !f) delete r.alias[k]; else r.alias[k] = f; }
    return r;
  }

  const API = { ALFABETO, LARGO, control, esCodigo, normalizar, mostrar, nuevo, vacio, leer, aTexto, resolver, conTorneo, conAlias };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Persona = API;
})(typeof window !== 'undefined' ? window : globalThis);
