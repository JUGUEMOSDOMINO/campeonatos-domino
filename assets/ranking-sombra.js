/* El ranking en sombra: con el Excel del ranking que elige la Mesa, calcula por su cuenta desde las hojas de entrada (datos_ranking.js y motor_ranking.js)
   y compara con la hoja WEB que se va a publicar. Solo avisa: no cambia lo que se publica. publicar.js lo arranca como Worker, para no parar la pantalla;
   en Node lo usan las pruebas (comparar y resumen). No envía nada a ningún sitio. */
(function (raiz) {
  'use strict';

  const nombreDe = (f) => [f.nombre, f.apellido1].filter(Boolean).join(' ');
  const clave = (f) => nombreDe(f).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const si = (x) => (x ? 'sí' : 'no');
  const plaza = (x) => (x === 0.5 ? '½' : String(x || 0));
  const reparto = (f) => (f.por_repartir ? `${f.por_repartir === 'sp' ? 'SP' : 'Open'}, pareja ${f.pareja_n}` : 'no');

  // [fila del Excel o null, fila del cálculo nuevo o null]: cada jugador se une por su licencia y, si no la tiene o no cuadra, por su nombre
  function unir(excel, nuevo) {
    const libres = nuevo.ranking.slice(), de = new Map();
    const tomar = (a, vale) => { const i = libres.findIndex(vale); if (i >= 0) de.set(a, libres.splice(i, 1)[0]); };
    for (const a of excel.ranking) if (a.licencia) tomar(a, (b) => b.licencia === a.licencia);
    for (const a of excel.ranking) if (!de.has(a)) tomar(a, (b) => clave(b) === clave(a));
    return excel.ranking.map((a) => [a, de.get(a) || null]).concat(libres.map((b) => [null, b]));
  }

  // Puntos y abandono de un jugador en cada torneo, por el número de su columna
  const porColumna = (doc, f) => new Map(doc.torneos.map((t, i) => [t.col, { puntos: f.puntos[i] || 0, abandono: (f.abandonos || []).includes(i) }]));

  // En qué no coincide un jugador: «total: cifra del Excel / cifra del cálculo nuevo»…
  function diferencias(excel, a, nuevo, b) {
    const out = [], mira = (que, x, y) => { if (x !== y) out.push(`${que}: ${x} / ${y}`); };
    mira('puesto', a.puesto, b.puesto);
    mira('total', a.total, b.total);
    const ca = porColumna(excel, a), cb = porColumna(nuevo, b), cero = { puntos: 0, abandono: false };
    for (const col of [...new Set([...ca.keys(), ...cb.keys()])].sort((x, y) => x - y)) {
      const x = ca.get(col) || cero, y = cb.get(col) || cero;
      mira(`torneo ${col}`, x.puntos, y.puntos);
      mira(`abandono en el torneo ${col}`, si(x.abandono), si(y.abandono));
    }
    mira('empate', si(a.empate), si(b.empate));
    const antes = out.length;
    mira('plaza SP', plaza(a.plaza_sp), plaza(b.plaza_sp));
    mira('plaza Open', plaza(a.plaza_open), plaza(b.plaza_open));
    mira('plaza del ranking', si(a.plaza_ranking), si(b.plaza_ranking));
    if (out.length === antes) mira('plaza para el Campeonato de España', si(a.plaza_ce), si(b.plaza_ce));
    mira('plaza por repartir', reparto(a), reparto(b));
    return out;
  }

  // Los jugadores que no coinciden: { puesto, nombre, texto }. `texto` no lleva nombres, licencias ni códigos.
  function comparar(excel, nuevo) {
    const out = [];
    for (const [a, b] of unir(excel, nuevo)) {
      const f = a || b;
      const texto = a && b ? diferencias(excel, a, nuevo, b).join(' · ') : `solo sale en ${a ? 'tu Excel' : 'el cálculo nuevo'}, con ${f.total} puntos`;
      if (texto) out.push({ puesto: f.puesto, nombre: nombreDe(f), texto });
    }
    return out;
  }

  const resumen = (lista) => [`Ranking: el cálculo nuevo no coincide en ${lista.length === 1 ? '1 jugador' : lista.length + ' jugadores'}. Cada par de cifras: Excel / cálculo nuevo.`,
    ...lista.map((j) => `Puesto ${j.puesto}: ${j.texto}`)].join('\n');

  const API = { comparar, resumen, unir };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  if (typeof raiz.importScripts !== 'function') { raiz.RankingSombra = API; return; }   // en la página (apartado «Ranking») solo se usa la comparación

  raiz.onmessage = (e) => {
    try {
      raiz.importScripts('xlsx.mini.min.js?v=20261128c', 'motor_ranking.js?v=20261231a', 'datos_ranking.js?v=20261231a');
      const D = raiz.DatosRanking;
      const libro = raiz.XLSX.read(e.data.bytes, { type: 'array', sheets: D.HOJAS, cellFormula: false, cellHTML: false, cellStyles: false, cellNF: false });
      const dif = comparar(e.data.excel, raiz.MotorRanking.calcular(D.importar(libro)).doc);
      raiz.postMessage({ jugadores: dif, resumen: resumen(dif) });
    } catch (x) { raiz.postMessage({ error: /no es el del ranking/.test(x.message) ? 'antiguo' : 'fallo' }); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
