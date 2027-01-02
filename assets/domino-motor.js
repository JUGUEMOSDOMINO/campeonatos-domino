/* El motor de los bots de jugar.html. Aquí no hay ninguna estrategia: solo los datos de la partida y un lector de fórmulas.
   La estrategia es un JSON que va cifrado en datos/extra-jugar.json (se sube desde publicar.html). No escribas reglas ni pesos en este archivo: el repositorio es público.
   No usa nada más de la web: se puede llevar solo a otra página, o a Node.

   DominoMotor.preparar(estrategia, { nivel, manos, azar }) → bot, o lanza un Error que dice qué le pasa a la estrategia. Antes de devolverlo juega `manos` manos de ensayo.
     `azar` (como Math.random) elige la duración de las pausas que son un intervalo: las pruebas y los simuladores le ponen una semilla.
     bot.decidir(state, asiento, jugadas) → { jugada (una de las que recibe), tiempo, ms, burbuja }; jugadas: [{ idx, tile: { a, b }, side }]. «tiempo» es bot.tiempoDe(ms / 1000).
     bot.tiempoDe(segundos) → el nombre de la pausa de una persona
     bot.anotar(state, { jugador, ficha, lado, corta, abre, tiempo }) apunta en state.memory una jugada y lo que la estrategia deduce de ella
   DominoMotor.memoria(mesa) → la memoria de una mano: vacía, o rehecha con las fichas de la mesa. DominoMotor.anotarPaso(state, jugador). DominoMotor.niveles(estrategia) → nombres.
   DominoMotor.sinNotas(estrategia) → la misma, sin notas ni códigos: lo que se sube.

   Estrategia: { version: 1, nivel, definiciones: [[nombre, fórmula]], niveles: { nombre: { reglas, pausa, tiempos, deduce } } }
     reglas [{ si, puntos }]: se suman los puntos de las que se cumplen y se juega la jugada con más (con empate, la primera).
     pausa [{ si, tipo, ms, burbuja }] y tiempos [{ si, tipo }]: vale la primera que se cumple; la última lleva «si» de condición, para que siempre haya una.
       «ms» es un número o un intervalo [mínimo, máximo], del que se elige uno en cada jugada.
     deduce [{ si, palo }]: si se cumple, el jugador se queda sin ese palo en la memoria.
   Fórmulas: números, 'textos', si, no, nada, + - * / %, == != < <= > >=, && || !, c ? x : y, lista[i], ficha.a y las funciones de SIMPLES y DE_LISTA; en las de lista, f es cada elemento. */
(function (raiz) {
  'use strict';
  const VERSION = 1, MAX_TEXTO = 2000, MAX_LISTA = 300, MAX_MS = 19000;   // con 20 s en un turno, el juego juega solo
  const MAX_ANIDADAS = 3, MAX_NIVELES = 10;   // funciones de lista unas dentro de otras y niveles de juego
  const tiene = (o, k) => o !== null && o !== undefined && Object.prototype.hasOwnProperty.call(o, k);

  /* ---------- fórmulas: texto → función ---------- */
  const TROZO = /\s*(?:(\d+(?:\.\d+)?)|'([^']*)'|([A-Za-z_]\w*)|(\|\||&&|[=!<>]=|[?:<>+\-*/%!().,[\]]))/y;
  const FUERZA = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
  const CUENTA = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b,
    '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b };
  const FIJOS = { si: true, no: false, nada: null };
  const SIMPLES = { min: Math.min, max: Math.max, mayores: (l, n) => l.map((f) => f.a + f.b).sort((x, y) => y - x).slice(0, n).reduce((s, x) => s + x, 0) };   // mayores(fichas, n): puntos de las n más altas
  const DE_LISTA = { suma: (l, g) => l.reduce((s, f) => s + g(f), 0), cuenta: (l, g) => l.filter(g).length, filtra: (l, g) => l.filter(g), alguna: (l, g) => l.some(g), maximo: (l, g) => l.reduce((m, f) => Math.max(m, g(f)), 0) };
  const RESERVADOS = new Set(['f', ...Object.keys(FIJOS), ...Object.keys(SIMPLES), ...Object.keys(DE_LISTA)]);

  // Solo lo propio de cada dato: ni lo heredado ni lo que no existe
  const dato = (o, k) => { if (!tiene(o, k)) throw new Error('No existe ese dato: ' + String(k)); return o[k]; };

  function trocear(texto) {
    const r = []; let i = 0; const fin = texto.trimEnd().length;
    while (i < fin) {
      TROZO.lastIndex = i;
      const m = TROZO.exec(texto); if (!m) throw new Error(`No se entiende «${texto.slice(i, i + 20)}»`);
      i = TROZO.lastIndex;
      r.push(m[1] !== undefined ? { valor: +m[1] } : m[2] !== undefined ? { valor: m[2] } : m[3] !== undefined ? { nombre: m[3] } : { signo: m[4] });
    }
    return r;
  }

  /* Fórmula → función de un entorno (nombre → valor). `conoce`: los nombres que se pueden usar. */
  function compilar(texto, conoce) {
    if (typeof texto !== 'string' || texto.length > MAX_TEXTO) throw new Error('Hay una fórmula que no es un texto o es demasiado larga');
    try { return leer(trocear(texto), conoce); } catch (e) { throw new Error(`${e.message} (en la fórmula «${texto.slice(0, 80)}»)`); }
  }
  function leer(trozos, conoce) {
    let p = 0, enLista = 0, hondo = 0;
    const es = (s) => p < trozos.length && trozos[p].signo === s;
    const toma = (s) => { if (!es(s)) throw new Error(`Falta «${s}»`); p++; };
    function entera() {
      const c = binaria(1); if (!es('?')) return c;
      p++; const x = entera(); toma(':'); const y = entera();
      return (e) => (c(e) ? x(e) : y(e));
    }
    function binaria(minima) {
      let a = unaria();
      while (p < trozos.length && FUERZA[trozos[p].signo] >= minima) {
        const s = trozos[p++].signo, x = a, y = binaria(FUERZA[s] + 1), f = CUENTA[s];
        a = s === '&&' ? (e) => x(e) && y(e) : s === '||' ? (e) => x(e) || y(e) : (e) => f(x(e), y(e));
      }
      return a;
    }
    function unaria() {
      if (es('!')) { p++; const a = unaria(); return (e) => !a(e); }
      if (es('-')) { p++; const a = unaria(); return (e) => -a(e); }
      let a = simple();
      for (;;) {
        const x = a;
        if (es('[')) { p++; const i = entera(); toma(']'); a = (e) => dato(x(e), i(e)); } else if (es('.')) {
          p++; const k = p < trozos.length && trozos[p++].nombre; if (!k) throw new Error('Falta un nombre detrás del punto');
          a = (e) => dato(x(e), k);
        } else return a;
      }
    }
    function simple() {
      const t = trozos[p++]; if (!t) throw new Error('La fórmula está a medias');
      if (tiene(t, 'valor')) return () => t.valor;
      if (t.signo === '(') { const a = entera(); toma(')'); return a; }
      const n = t.nombre; if (!n) throw new Error(`«${t.signo}» no va ahí`);
      if (tiene(FIJOS, n)) return () => FIJOS[n];
      if (es('(')) return funcion(n);
      if (n === 'f' ? !enLista : !conoce.has(n)) throw new Error('Nombre desconocido: ' + n);
      return (e) => e(n);
    }
    function funcion(n) {
      p++;
      if (tiene(DE_LISTA, n)) {
        if (++hondo > MAX_ANIDADAS) throw new Error('Hay funciones de lista demasiado anidadas');
        const lista = entera(); toma(','); enLista++; const g = entera(); enLista--; toma(')'); hondo--;
        return (e) => DE_LISTA[n](lista(e), (f) => g((k) => (k === 'f' ? f : e(k))));
      }
      if (!tiene(SIMPLES, n)) throw new Error('Función desconocida: ' + n);
      const con = [entera()]; while (es(',')) { p++; con.push(entera()); } toma(')');
      return (e) => SIMPLES[n](...con.map((g) => g(e)));
    }
    const f = entera(); if (p < trozos.length) throw new Error('Sobra algo al final'); return f;
  }

  /* ---------- datos de la partida ---------- */
  const DEL_TURNO = 'mano mesa izq der yo sig comp ant fichas mias salidas fallos dobleSalido duenoIzq duenoDer tiempoIzq tiempoDer paloSalida salidor historia pasos sinVer puntosMesa jugadas puedeCerrar'.split(' ');
  const DE_LA_JUGADA = 'idx a b lado doble puntos corta abre nuevaIzq nuevaDer tras cierra'.split(' ');
  const DE_LO_JUGADO = 'jugador a b lado doble corta abre tiempo'.split(' ');
  const sietes = (v) => new Array(7).fill(v);
  const contar = (r, x, y) => { r[x]++; if (x !== y) r[y]++; return r; };
  const clave = (x, y) => Math.min(x, y) * 7 + Math.max(x, y);

  /* pasos[jugador][palo]: ha pasado con ese palo en una punta. Sale de la historia: entre dos jugadas seguidas pasaron los de en medio.
     Son solo los pases; «fallos» lleva además lo que se deduce. Sin la historia desde la salida no se sabe ninguno. */
  function pases(historia, yo) {
    const r = [0, 1, 2, 3].map(() => sietes(false)), salida = historia[0];
    if (!salida || salida.side !== 'center') return r;
    const puntas = [salida.tile.a, salida.tile.b];
    let antes = salida.player;
    const pasan = (hasta) => { for (let j = (antes + 1) % 4; j !== hasta; j = (j + 1) % 4) puntas.forEach((palo) => { r[j][palo] = true; }); };
    for (const x of historia.slice(1)) {
      pasan(x.player);
      puntas[puntas[0] === x.cutSuit ? 0 : 1] = x.openedSuit;
      antes = x.player;
    }
    pasan(yo);
    return r;
  }

  function datosTurno(st, yo, jugadas) {
    const m = st.memory, mano = st.hands[yo], vistas = new Set([...st.board.map((t) => clave(t.left, t.right)), ...mano.map((t) => clave(t.a, t.b))]), sinVer = [];
    for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) if (!vistas.has(clave(a, b))) sinVer.push({ a, b });
    return { mano, mesa: st.board.length, izq: st.leftEnd, der: st.rightEnd, yo, sig: (yo + 1) % 4, comp: (yo + 2) % 4, ant: (yo + 3) % 4, fichas: st.hands.map((h) => h.length),
      mias: mano.reduce((r, t) => contar(r, t.a, t.b), sietes(0)), salidas: m.playedCount, fallos: m.voids, dobleSalido: m.doublesPlayed, duenoIzq: m.leftOwner, duenoDer: m.rightOwner,
      tiempoIzq: m.leftThought, tiempoDer: m.rightThought, paloSalida: m.startingSuit, salidor: st.startingPlayer, historia: m.moves, pasos: pases(m.moves, yo), sinVer,
      puntosMesa: st.board.reduce((s, t) => s + t.left + t.right, 0), jugadas: jugadas.map((j) => ({ idx: j.idx, a: j.tile.a, b: j.tile.b, lado: j.side, cierra: datosJugada(st, j).cierra })) };
  }
  function datosJugada(st, { idx, tile: { a, b }, side: lado }) {
    const centro = lado === 'center', corta = centro ? a : lado === 'left' ? st.leftEnd : st.rightEnd, abre = centro ? Math.max(a, b) : a === corta ? b : a;
    const nuevaIzq = centro ? Math.min(a, b) : lado === 'left' ? abre : st.leftEnd, nuevaDer = centro ? Math.max(a, b) : lado === 'left' ? st.rightEnd : abre;
    const tras = contar(st.board.reduce((r, t) => contar(r, t.left, t.right), sietes(0)), a, b);   // cuántas fichas de cada palo habrá en la mesa
    return { idx, a, b, lado, doble: a === b, puntos: a + b, corta, abre, nuevaIzq, nuevaDer, tras, cierra: !centro && nuevaIzq === nuevaDer && tras[nuevaIzq] >= 7 };
  }

  /* ---------- memoria de la mano: la misma forma que guarda el juego en el navegador ---------- */
  function memoria(mesa = []) {
    const m = { voids: [0, 1, 2, 3].map(() => sietes(false)), playedCount: sietes(0), doublesPlayed: sietes(false), leftOwner: null, rightOwner: null, leftThought: null, rightThought: null, startingSuit: null, moves: [] };
    mesa.forEach((t) => salio(m, t.left, t.right));
    return m;
  }
  function salio(m, a, b) { contar(m.playedCount, a, b); if (a === b) m.doublesPlayed[a] = true; }
  function anotarPaso({ memory, leftEnd, rightEnd }, jugador) {
    for (const palo of [leftEnd, rightEnd]) if (palo !== null) memory.voids[jugador][palo] = true;
  }

  /* ---------- estrategia → bot ---------- */
  const dañada = (que) => new Error('La estrategia está dañada: ' + que);
  const lista = (l, que, minimo = 1) => {
    if (!Array.isArray(l) || l.length < minimo) throw dañada(`falta «${que}»`);
    if (l.length > MAX_LISTA) throw dañada(`«${que}» es demasiado larga`);
    return l;
  };
  const niveles = (E) => Object.keys((E && E.niveles) || {});

  function preparar(E, { nivel = E && E.nivel, manos = 3, azar = Math.random } = {}) {
    if (!E || typeof E !== 'object' || Array.isArray(E) || (!tiene(E, 'version') && !tiene(E, 'niveles'))) throw dañada('no se puede leer');
    if (E.version !== VERSION) throw new Error(`La estrategia es de otra versión: espero la ${VERSION}`);
    if (typeof nivel !== 'string' || !tiene(E.niveles, nivel) || !E.niveles[nivel]) throw dañada('falta el nivel que se pide');
    if (niveles(E).length > MAX_NIVELES) throw dañada(`hay más de ${MAX_NIVELES} niveles`);
    const N = E.niveles[nivel], conoce = new Set([...DEL_TURNO, ...DE_LA_JUGADA]), defs = new Map();
    for (const d of lista(E.definiciones, 'definiciones', 0)) {   // cada definición solo usa las anteriores: no puede haber vueltas sin fin
      const [k, texto] = Array.isArray(d) ? d : [];
      if (!/^[a-z]\w{0,39}$/i.test(k || '') || conoce.has(k) || RESERVADOS.has(k)) throw dañada('hay un nombre repetido o no válido: ' + k);
      defs.set(k, compilar(texto, conoce)); conoce.add(k);
    }
    const condicion = (r, nombres) => compilar(r && r.si, nombres);
    const tipo = (r) => { if (typeof r.tipo !== 'string' || !/^[a-z]{1,12}$/.test(r.tipo)) throw dañada('una pausa no tiene tipo'); return r.tipo; };
    const dura = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_MS;
    const conFinal = (l, que) => { const u = lista(l, que).at(-1); if (!u || u.si !== 'si') throw dañada(`la última de «${que}» tiene que llevar «si» de condición`); return l; };
    const segundos = new Set(['segundos']), jugado = new Set(DE_LO_JUGADO);
    const reglas = lista(N.reglas, 'reglas').map((r) => ({ si: condicion(r, conoce), puntos: compilar(r.puntos, conoce) }));
    const pausa = conFinal(N.pausa, 'pausa').map((r) => {
      const [min, max] = Array.isArray(r.ms) ? r.ms : [r.ms, r.ms];
      if (!dura(min) || !dura(max) || (Array.isArray(r.ms) && (r.ms.length !== 2 || min >= max))) throw dañada('una pausa no dura un número o un intervalo de milisegundos válido');
      tipo(r);
      return { si: condicion(r, conoce), min, max, burbuja: r.burbuja === true };
    });
    const tiempos = conFinal(N.tiempos, 'tiempos').map((r) => ({ si: condicion(r, segundos), tiempo: tipo(r) }));
    const deduce = lista(N.deduce, 'deduce', 0).map((r) => ({ si: condicion(r, jugado), palo: compilar(r.palo, jugado) }));

    // Los datos de una jugada más las definiciones, que se calculan la primera vez que se piden
    const entorno = (datos) => { const e = (k) => (tiene(datos, k) ? datos[k] : (datos[k] = defs.get(k)(e))); return e; };
    const bot = {
      decidir(st, yo, jugadas) {
        const cada = jugadas.map((j) => datosJugada(st, j)), turno = datosTurno(st, yo, jugadas);
        turno.puedeCerrar = turno.mano.length > 1 && cada.some((c) => c.cierra);
        let mejor = null;
        cada.forEach((c, i) => {
          const e = entorno({ ...turno, ...c }), puntos = reglas.reduce((s, r) => (r.si(e) ? s + r.puntos(e) : s), 0);
          if (!Number.isFinite(puntos)) throw dañada('una regla no da un número');
          if (!mejor || puntos > mejor.puntos) mejor = { jugada: jugadas[i], puntos, e };
        });
        const { min, max, burbuja } = pausa.find((r) => r.si(mejor.e));
        const ms = min < max ? min + Math.floor(azar() * (max - min + 1)) : min;
        return { jugada: mejor.jugada, tiempo: bot.tiempoDe(ms / 1000), ms, burbuja };
      },
      tiempoDe: (seg) => tiempos.find((r) => r.si(() => seg)).tiempo,
      anotar({ memory: m }, { jugador, ficha: { a, b }, lado, corta, abre, tiempo }) {
        if (lado !== 'right') { m.leftOwner = jugador; m.leftThought = tiempo; }
        if (lado !== 'left') { m.rightOwner = jugador; m.rightThought = tiempo; }
        if (lado === 'center') m.startingSuit = abre;
        salio(m, a, b);
        const datos = { jugador, a, b, lado, doble: a === b, corta, abre, tiempo };
        for (const r of deduce) {
          if (!r.si((k) => datos[k])) continue;
          const palo = r.palo((k) => datos[k]);
          if (!Number.isInteger(palo) || palo < 0 || palo > 6) throw dañada('se deduce un palo que no existe');
          m.voids[jugador][palo] = true;
        }
        m.moves.push({ player: jugador, tile: { a, b }, side: lado, cutSuit: corta, openedSuit: abre, thought: tiempo });
      },
    };
    for (let i = 0; i < manos; i++) ensayar(bot, i + 1);
    return bot;
  }

  /* Una mano con los cuatro asientos llevados por el bot, para que un fallo de la estrategia salga antes de la partida y no a mitad */
  function ensayar(bot, semilla) {
    const azar = (n) => { semilla = (semilla * 48271) % 2147483647; return semilla % n; };
    const todas = []; for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) todas.splice(azar(todas.length + 1), 0, { a, b });
    const st = { hands: [0, 1, 2, 3].map((j) => todas.slice(j * 7, j * 7 + 7)), board: [], leftEnd: null, rightEnd: null, startingPlayer: azar(4), memory: memoria() };
    for (let j = st.startingPlayer, pasos = 0; pasos < 4; j = (j + 1) % 4) {
      const entra = (t, palo) => t.a === palo || t.b === palo;
      const lados = (t) => (!st.board.length ? ['center'] : [entra(t, st.leftEnd) && 'left', entra(t, st.rightEnd) && 'right'].filter(Boolean));
      const jugadas = st.hands[j].flatMap((tile, idx) => lados(tile).map((side) => ({ idx, tile, side })));
      if (!jugadas.length) { anotarPaso(st, j); pasos++; continue; }
      pasos = 0;
      const d = bot.decidir(st, j, jugadas), t = d.jugada.tile, lado = d.jugada.side, { corta, abre, nuevaIzq, nuevaDer } = datosJugada(st, d.jugada);
      st.hands[j].splice(d.jugada.idx, 1);
      st.board.push({ left: t.a, right: t.b }); st.leftEnd = nuevaIzq; st.rightEnd = nuevaDer;
      bot.anotar(st, { jugador: j, ficha: t, lado, corta: lado === 'center' ? null : corta, abre: lado === 'center' ? Math.max(t.a, t.b) : abre, tiempo: azar(2) ? d.tiempo : bot.tiempoDe(azar(20)) });
      if (!st.hands[j].length) return;
    }
  }

  /* La estrategia con lo que usa el motor y nada más: sin notas, códigos ni campos de sobra («burbuja», solo si es true). Es lo que se cifra y se sube. */
  function sinNotas({ version, nivel, definiciones, niveles: N }) {
    const solo = (l, ...campos) => l.map((r) => Object.fromEntries(campos.filter((c) => tiene(r, c) && (c !== 'burbuja' || r[c] === true)).map((c) => [c, r[c]])));
    return { version, nivel, definiciones: definiciones.map(([k, texto]) => [k, texto]), niveles: Object.fromEntries(Object.entries(N).map(([n, x]) => [n,
      { reglas: solo(x.reglas, 'si', 'puntos'), pausa: solo(x.pausa, 'si', 'tipo', 'ms', 'burbuja'), tiempos: solo(x.tiempos, 'si', 'tipo'), deduce: solo(x.deduce, 'si', 'palo') }])) };
  }

  const DominoMotor = { preparar, niveles, sinNotas, memoria, anotarPaso };
  if (typeof module !== 'undefined' && module.exports) module.exports = DominoMotor; else raiz.DominoMotor = DominoMotor;
})(typeof window !== 'undefined' ? window : globalThis);
