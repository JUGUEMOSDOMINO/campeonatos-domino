/* Lo que la mesa de control escribe con «Escribir el mío» (envios.html), guardado en este navegador para que no se pierda al recargar: localStorage, una clave por campeonato y jornada o partida,
   «tumesa.mano.<campeonato>.<n>», con { 'grupo|mesa': resultado } y nada más (ni nombres, ni licencias, ni códigos). Sin red; se valida al leer y al escribir. */
(function (raiz) {
  'use strict';
  const ID = /^[a-z0-9][a-z0-9-]{2,59}$/, MESA = /^[A-Z0-9]{1,4}\|\d{1,3}$/, RES = /^(NO-JUGADA|J\|(2-0|2-1|1-2|0-2)\|\d{1,4}-\d{1,4}|P\|\d{1,4}-\d{1,4})$/;
  const clave = (t, j) => (ID.test(t) && Number.isInteger(j) && j >= 1 && j <= 99 ? `tumesa.mano.${t}.${j}` : null);
  const validas = (o) => Object.fromEntries(o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o).filter(([k, v]) => MESA.test(k) && typeof v === 'string' && RES.test(v)) : []);
  function leer(t, j) {
    const k = clave(t, j);
    try { return k ? validas(JSON.parse(raiz.localStorage.getItem(k))) : {}; } catch (e) { return {}; }
  }
  // Sustituye lo guardado de esa jornada (sin mesas, quita la clave). → false si el navegador no deja.
  function guardar(t, j, mesas) {
    const k = clave(t, j), o = validas(mesas);
    if (!k) return false;
    try { if (Object.keys(o).length) raiz.localStorage.setItem(k, JSON.stringify(o)); else raiz.localStorage.removeItem(k); return true; } catch (e) { return false; }
  }
  const API = { leer, guardar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Mano = API;
})(typeof window !== 'undefined' ? window : globalThis);
