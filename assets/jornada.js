/* Las mesas de una jornada tal como las publica la web (emparejamientos de actual.json o de datos/<id>/jornada_NN.json), en la forma que usan el panel (envios.html) y el intermediario.
   Solo cuentan las mesas pendientes con dos parejas distintas: una mesa ya jugada o un descanso no recibe envíos. Sin DOM ni red. */
(function (raiz) {
  'use strict';
  const MAX_MESA = 999;
  const ESTADOS = ['pendiente', 'jugada', 'nd', 'incomparecencia', 'retirada'];
  const ladoDe = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]).map(String);

  // → [{ grupo, mesa (texto: el número dentro del grupo, el que usa el intermediario), numero (el número de mesa del Excel), izq: [id de pareja], dcha: [id de pareja], pendiente }]:
  // todas las mesas con dos parejas distintas, pendientes o ya jugadas (un descanso no tiene rival), en el orden de la web. Con ellas se leen los envíos aunque la mesa ya esté publicada.
  // El número de mesa que usan el intermediario y el Excel. SP: el del grupo (mesa_grupo). Parejas (tipo 'parejas'): el global, porque la mesa de un grupo B sigue la numeración de las del A.
  const mesaDe = (m, tipo) => (tipo === 'parejas' ? m.mesa : Number.isInteger(m.mesa_grupo) ? m.mesa_grupo : m.mesa);
  function mesasDeJornada(emparejamientos, tipo) {
    const out = [], vistas = new Set();
    for (const m of Array.isArray(emparejamientos) ? emparejamientos : []) {
      if (!m || typeof m.grupo !== 'string' || !/^[A-Z0-9]{1,4}$/.test(m.grupo) || !ESTADOS.includes(m.estado)) continue;
      const n = mesaDe(m, tipo);
      if (!Number.isInteger(n) || n < 1 || n > MAX_MESA) continue;
      const izq = ladoDe(m.izq), dcha = ladoDe(m.dcha);
      if (!izq.length || !dcha.length || izq.some((i) => dcha.includes(i))) continue;
      const clave = m.grupo + '|' + n;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      out.push({ grupo: m.grupo, mesa: String(n), numero: Number.isInteger(m.mesa) ? m.mesa : n, izq, dcha, pendiente: m.estado === 'pendiente' });
    }
    return out;
  }
  // Las pendientes, sin más: lo que recibe un jugador para enviar su resultado.
  const mesasPendientes = (emparejamientos, tipo) => mesasDeJornada(emparejamientos, tipo).filter((m) => m.pendiente).map(({ grupo, mesa, izq, dcha }) => ({ grupo, mesa, izq, dcha }));

  /* El cuerpo de PUT /j/{j}/mesas: { grupos: { A: { '1': { i: [sello…], d: [sello…] } } } }. Solo las mesas pendientes, y solo las que tienen algún jugador identificado en cada lado.
     sellosDe: { '<id de pareja>': [sello…] } (los jugadores con código de persona de esa pareja). → { grupos, n, sinJugadores: [{ grupo, mesa, lados }], repetidos: [{ grupo, mesa }] }
     Un sello solo puede estar una vez en la lista: la mesa que lo repetiría se queda fuera y se dice. */
  function listaParaWorker(mesas, sellosDe) {
    const grupos = {}, sinJugadores = [], repetidos = [], usados = new Set();
    let n = 0;
    for (const m of mesas) {
      if (!m.pendiente) continue;
      const lado = (ids) => [...new Set(ids.flatMap((i) => (sellosDe && sellosDe[i]) || []))];
      const i = lado(m.izq), d = lado(m.dcha), faltan = [!i.length && 'izq', !d.length && 'dcha'].filter(Boolean);
      if (faltan.length) { sinJugadores.push({ grupo: m.grupo, mesa: m.mesa, lados: faltan }); continue; }
      if ([...i, ...d].some((x) => usados.has(x)) || new Set([...i, ...d]).size !== i.length + d.length) { repetidos.push({ grupo: m.grupo, mesa: m.mesa }); continue; }
      for (const x of [...i, ...d]) usados.add(x);
      (grupos[m.grupo] = grupos[m.grupo] || {})[m.mesa] = { i: i.slice(0, 2), d: d.slice(0, 2) };
      n++;
    }
    return { grupos, n, sinJugadores, repetidos };
  }

  const API = { mesaDe, mesasDeJornada, mesasPendientes, listaParaWorker };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Jornada = API;
})(typeof window !== 'undefined' ? window : globalThis);
