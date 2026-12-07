/* Códigos de envío de los jugadores: el generador y el sello de una persona.
   Sin dependencias, sin red y sin almacenamiento: lo usará el panel y lo prueban pruebas/probar_codigos.cjs. Ningún código se guarda aquí:
   quien lo llama los muestra una sola vez y manda al Worker solo {codigo, sello} (y el Worker guarda la huella, nunca el código).

   EL CÓDIGO (el mismo que valida intermediario/src/codigo.js y assets/envios.js): 2 letras y 4 cifras, la última de control; sin I, L, O ni Ñ; valen las minúsculas.
   Control = (1·L1 + 2·L2 + 3·c1 + 4·c2 + 5·c3) módulo 11, con las letras valiendo su posición (A = 0) en el alfabeto de 23; los que darían 10 no se usan.
   Se saca con crypto.getRandomValues, descartando los bytes que no caben en un múltiplo (sin sesgo), y se repite hasta que no choca con el lote ni con los activos.

   EL SELLO (API.md): HMAC(K_env, "s|" + t + "|" + códigoPersona)[0..16] en base64url (22 caracteres). K_env son los 32 bytes de datos/<t>/envios.json y
   códigoPersona son los 9 caracteres de assets/persona.js, sin guiones y en mayúsculas (el que esté vigente, ya resuelto con los alias). Es el mismo en todas las jornadas.

   */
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

  const API = { LETRAS, esCodigo, normalizar, azar, lote, esPersona, claveSellos, sello };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Codigos = API;
})(typeof window !== 'undefined' ? window : globalThis);
