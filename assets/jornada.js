/* Las mesas de una jornada tal como las publica la web (emparejamientos de actual.json o de datos/<id>/jornada_NN.json), en la forma que usan el panel (envios.html) y el intermediario.
   Solo cuentan las mesas pendientes con dos parejas distintas: una mesa ya jugada o un descanso no recibe envíos. Sin DOM ni red. */
(function (raiz) {
  'use strict';
  const MAX_MESA = 999;
  const ladoDe = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]).map(String);

  // → [{ grupo, mesa (texto), izq: [id de pareja], dcha: [id de pareja] }], en el orden de la web.
  function mesasPendientes(emparejamientos) {
    const out = [], vistas = new Set();
    for (const m of Array.isArray(emparejamientos) ? emparejamientos : []) {
      if (!m || m.estado !== 'pendiente' || typeof m.grupo !== 'string' || !/^[A-Z0-9]{1,4}$/.test(m.grupo)) continue;
      const n = Number.isInteger(m.mesa_grupo) ? m.mesa_grupo : m.mesa;
      if (!Number.isInteger(n) || n < 1 || n > MAX_MESA) continue;
      const izq = ladoDe(m.izq), dcha = ladoDe(m.dcha);
      if (!izq.length || !dcha.length || izq.some((i) => dcha.includes(i))) continue;
      const clave = m.grupo + '|' + n;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      out.push({ grupo: m.grupo, mesa: String(n), izq, dcha });
    }
    return out;
  }

  const API = { mesasPendientes };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Jornada = API;
})(typeof window !== 'undefined' ? window : globalThis);
