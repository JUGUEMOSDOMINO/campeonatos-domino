/* La huella de las licencias que este navegador registró por última vez en el intermediario (apartado 3 de envios.html).
   Es un SHA-256 de lo que se manda (sello, clave ya mezclada con K_env, pareja, puesto): 64 caracteres hexadecimales, sin licencias, cifras, nombres ni códigos.
   Sirve solo para notar que lo publicado ha cambiado. Una sola clave de localStorage por campeonato, «tumesa.huella.<campeonato>»; se valida al leerla. Sin red. */
(function (raiz) {
  'use strict';
  const HEX = /^[0-9a-f]{64}$/, ID = /^[a-z0-9][a-z0-9-]{2,59}$/;
  const clave = (t) => (ID.test(t) ? 'tumesa.huella.' + t : null);
  function leer(t) {
    const k = clave(t); if (!k) return null;
    try { const v = raiz.localStorage.getItem(k); return typeof v === 'string' && HEX.test(v) ? v : null; } catch (e) { return null; }
  }
  function guardar(t, h) {
    const k = clave(t); if (!k || !HEX.test(h)) return false;
    try { raiz.localStorage.setItem(k, h); return true; } catch (e) { return false; }
  }
  const Huella = { leer, guardar };
  if (typeof module !== 'undefined' && module.exports) module.exports = Huella; else raiz.Huella = Huella;
})(typeof window !== 'undefined' ? window : globalThis);
