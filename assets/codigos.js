/* Códigos de envío de los jugadores: el generador, el sello de una persona y qué sellos entran en cada alcance de una regeneración.
   Sin dependencias, sin red y sin almacenamiento: lo usará el panel y lo prueban pruebas/probar_codigos.cjs. Ningún código se guarda aquí:
   quien lo llama los muestra una sola vez y manda al Worker solo {codigo, sello} (y el Worker guarda la huella, nunca el código).

   EL CÓDIGO (el mismo que valida intermediario/src/codigo.js y assets/envios.js): 2 letras y 4 cifras, la última de control; sin I, L, O ni Ñ; valen las minúsculas.
   Control = (1·L1 + 2·L2 + 3·c1 + 4·c2 + 5·c3) módulo 11, con las letras valiendo su posición (A = 0) en el alfabeto de 23; los que darían 10 no se usan.
   Se saca con crypto.getRandomValues, descartando los bytes que no caben en un múltiplo (sin sesgo), y se repite hasta que no choca con el lote ni con los activos.

   EL SELLO (API.md): HMAC(K_env, "s|" + t + "|" + códigoPersona)[0..16] en base64url (22 caracteres). K_env son los 32 bytes de datos/<t>/envios.json y
   códigoPersona son los 9 caracteres de assets/persona.js, sin guiones y en mayúsculas (el que esté vigente, ya resuelto con los alias). Es el mismo en todas las jornadas.

   EL ALCANCE: dada la lista de mesas de la jornada y las parejas con sus jugadores, qué sellos entran al regenerar todo el campeonato, una mesa, una pareja o un jugador.
   Un jugador sin código de persona (o con uno que no vale) no entra en ninguno y se devuelve aparte como «sin identificar». */
(function (raiz) {
  'use strict';

  /* ---------- código de envío ---------- */
  const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ';            // sin I, L, O ni Ñ
  const FORMA = /^[A-HJKMNP-Z]{2}\d{4}$/;
  const control = (cinco) => { let s = 0; for (let i = 0; i < 5; i++) s += (i + 1) * (i < 2 ? LETRAS.indexOf(cinco[i]) : +cinco[i]); return s % 11; };
  const esCodigo = (c) => typeof c === 'string' && FORMA.test(c) && control(c.slice(0, 5)) === +c[5];
  // Lo que escribe una persona (o lee el programa) → el código en mayúsculas, o null. Mismas reglas que el servidor: sin espacios ni guiones, hasta 40 caracteres.
  const normalizar = (t) => { const c = typeof t === 'string' ? t.replace(/[\s-]+/g, '').toUpperCase() : ''; return typeof t === 'string' && t.length <= 40 && esCodigo(c) ? c : null; };

  // Enteros al azar en [0, n) sin sesgo. `relleno(u8)` llena un Uint8Array de bytes al azar (por defecto, crypto.getRandomValues; se cambia solo en las pruebas).
  const segura = (u) => raiz.crypto.getRandomValues(u);
  function azar(relleno = segura) {
    const buf = new Uint8Array(256);
    let i = buf.length;
    return (n) => {
      const tope = 256 - (256 % n);
      for (;;) {
        if (i === buf.length) { relleno(buf); i = 0; }
        const b = buf[i++];
        if (b < tope) return b % n;
      }
    };
  }

  // `cuantos` códigos distintos entre sí y distintos de los `activos` (en cualquier forma de escribirlos; lo que no es un código se ignora).
  const MAX_LOTE = 50000, MAX_INTENTOS = 100;   // 50 000 de unos 480 000 posibles; y 100 repeticiones seguidas por cada código es que la fuente de azar no varía
  function lote(cuantos, { activos = [], relleno } = {}) {
    if (!Number.isInteger(cuantos) || cuantos < 0 || cuantos > MAX_LOTE) throw new RangeError('La cantidad de códigos tiene que ser un entero de 0 a ' + MAX_LOTE);
    const usados = new Set();
    for (const a of activos) { const c = normalizar(a); if (c) usados.add(c); }
    const sacar = azar(relleno), salida = [];
    while (salida.length < cuantos) {
      let c = null;
      for (let intento = 0; !c; intento++) {
        if (intento === MAX_INTENTOS) throw new Error('La fuente de azar no varía: no se pueden sacar más códigos distintos');
        const cinco = LETRAS[sacar(23)] + LETRAS[sacar(23)] + sacar(10) + sacar(10) + sacar(10), k = control(cinco);
        if (k < 10 && !usados.has(cinco + k)) c = cinco + k;
      }
      usados.add(c); salida.push(c);
    }
    return salida;
  }

  /* ---------- sello de una persona ---------- */
  const PERSONA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', ID = /^[a-z0-9][a-z0-9-]{2,59}$/;
  // Código de persona (assets/persona.js): 9 caracteres de este alfabeto cuya suma de (posición + 1) × valor es múltiplo de 31.
  const esPersona = (s) => typeof s === 'string' && s.length === 9 && [...s].every((c) => PERSONA.includes(c)) && [...s].reduce((t, c, i) => t + (i + 1) * PERSONA.indexOf(c), 0) % 31 === 0;
  const normalizarPersona = (t) => { const s = typeof t === 'string' ? t.replace(/[\s-]+/g, '').toUpperCase() : ''; return esPersona(s) ? s : null; };

  const aB64url = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const enc = new TextEncoder();
  // La clave HMAC de los sellos a partir de K_env (32 bytes). Se puede pasar a sello() para calcular muchos seguidos sin importarla cada vez.
  async function claveSellos(kEnv) {
    if (!(kEnv instanceof Uint8Array) || kEnv.length !== 32) throw new Error('La clave de envíos son 32 bytes');
    return raiz.crypto.subtle.importKey('raw', kEnv, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }
  // El sello de una persona en un campeonato, o null si lo que se da no es un código de persona. `k`: K_env (32 bytes) o la clave ya importada con claveSellos.
  async function sello(k, t, persona) {
    if (typeof t !== 'string' || !ID.test(t)) throw new Error('El campeonato no es un identificador válido');
    const clave = k instanceof Uint8Array ? await claveSellos(k) : k;
    if (!clave || clave.type !== 'secret' || !clave.usages.includes('sign')) throw new Error('La clave de envíos no vale');
    const p = normalizarPersona(persona);
    return p ? aB64url(new Uint8Array(await raiz.crypto.subtle.sign('HMAC', clave, enc.encode(`s|${t}|${p}`))).slice(0, 16)) : null;
  }

  /* ---------- alcance de una regeneración ---------- */
  // mesas: [{ grupo, mesa, izq: [id de pareja…], dcha: [id de pareja…] }] (la lista de la jornada abierta, como la publica la web).
  // parejas: { '<id>': [código de persona | null, …] }: los jugadores de esa pareja, tantos como tenga (null = sin código de persona). Como el archivo personas.json.
  // selloDe(códigoPersona normalizado) → sello (síncrona: quien llama calcula antes los sellos con sello()).
  // Devuelve { campeonato: [sello…], mesas: { 'grupo|mesa': [sello…] }, parejas: { id: [sello…] }, jugadores: { códigoPersona: sello },
  //            sinIdentificar: [{ pareja, puesto, grupo, mesa }] } (puesto: 1, 2…, o null si la pareja no está en la lista de parejas; grupo y mesa, null si no juega en la jornada).
  function alcances(entrada, selloDe) {
    const lista = (x, que) => { if (!Array.isArray(x)) throw new TypeError(que + ' tiene que ser una lista'); return x; };
    if (!entrada || typeof entrada !== 'object' || !entrada.parejas || typeof entrada.parejas !== 'object' || Array.isArray(entrada.parejas)) throw new TypeError('Faltan las parejas');
    if (typeof selloDe !== 'function') throw new TypeError('Falta la función que da el sello de cada persona');
    const mesas = lista(entrada.mesas, 'Las mesas'), parejas = entrada.parejas;
    const ids = (x) => lista(x, 'Los lados de una mesa').map(String);
    const mesaDe = new Map(), porMesa = new Map();           // pareja → [grupo, mesa]; 'grupo|mesa' → [id de pareja…]
    for (const m of mesas) {
      if (!m || typeof m !== 'object' || typeof m.grupo !== 'string' || (typeof m.mesa !== 'string' && typeof m.mesa !== 'number')) throw new TypeError('Una mesa tiene que llevar grupo y mesa');
      const clave = m.grupo + '|' + m.mesa, lados = [...ids(m.izq), ...ids(m.dcha)];
      porMesa.set(clave, lados);
      for (const id of lados) mesaDe.set(id, [m.grupo, String(m.mesa)]);
    }
    const out = { campeonato: [], mesas: {}, parejas: {}, jugadores: {}, sinIdentificar: [] }, vistos = new Set();
    const sinIdent = (pareja, puesto) => { const [grupo, mesa] = mesaDe.get(pareja) || [null, null]; out.sinIdentificar.push({ pareja, puesto, grupo, mesa }); };
    for (const [id, js] of Object.entries(parejas)) {
      out.parejas[id] = [];
      lista(js, 'Los jugadores de la pareja ' + id).forEach((x, i) => {
        const persona = normalizarPersona(x), s = persona ? selloDe(persona) : null;
        if (typeof s !== 'string' || !s) return sinIdent(id, i + 1);
        out.jugadores[persona] = s;
        if (!out.parejas[id].includes(s)) out.parejas[id].push(s);
        if (!vistos.has(s)) { vistos.add(s); out.campeonato.push(s); }
      });
    }
    for (const [clave, lados] of porMesa) {
      const ss = [];
      for (const id of lados) for (const s of out.parejas[id] || []) if (!ss.includes(s)) ss.push(s);
      out.mesas[clave] = ss;
    }
    // Una pareja de la lista de mesas que no está en la lista de parejas: no se sabe quién juega, y se dice.
    for (const id of mesaDe.keys()) if (!Object.prototype.hasOwnProperty.call(parejas, id)) sinIdent(id, null);
    return out;
  }

  const API = { LETRAS, esCodigo, normalizar, azar, lote, esPersona, claveSellos, sello, alcances };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Codigos = API;
})(typeof window !== 'undefined' ? window : globalThis);
