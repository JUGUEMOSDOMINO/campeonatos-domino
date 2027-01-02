// El motor de los bots (assets/domino-motor.js), primero sin navegador y después en el panel que sube la estrategia y en el juego. Con una estrategia inventada (pruebas/datos/extra-jugar.json): la de verdad va cifrada en datos/extra-jugar.json y no entra aquí.
// Uso: node pruebas/probar_motor.cjs [http://localhost:8765]
const assert = require('assert'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const M = require('../assets/domino-motor.js');
const base = process.argv[2] || 'http://localhost:8765';
const INVENTADA = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos/extra-jugar.json'), 'utf8')).estrategia;
const copia = (cambio) => { const e = JSON.parse(JSON.stringify(INVENTADA)); if (cambio) cambio(e, e.niveles.inventado); return e; };
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const T = (a, b) => ({ a, b });
const SUBIDA = copia((e, v) => { for (const r of v.pausa) if (!r.burbuja) delete r.burbuja; });   // lo que se sube: «burbuja», solo si es true

// Una mesa a medias: 2-6, 6-6, 6-4 puestas; juega el asiento 1
function mesa(cambios = {}) {
  const board = [{ left: 2, right: 6 }, { left: 6, right: 6 }, { left: 6, right: 4 }];
  return { hands: [[T(0, 0)], [T(4, 5), T(2, 2), T(1, 3)], [T(0, 1), T(0, 2)], [T(3, 3), T(3, 4)]], board, leftEnd: 2, rightEnd: 4, startingPlayer: 0, memory: M.memoria(board), ...cambios };
}
const JUGADAS = [{ idx: 0, tile: T(4, 5), side: 'right' }, { idx: 1, tile: T(2, 2), side: 'left' }];
// Cuánto vale una fórmula para la ficha 4-5: se compara con la otra ficha, que vale `n`, buscando de qué lado cae
const valeMasQue = (formula, n) => M.preparar(copia((e, v) => { v.reglas = [{ si: 'a == 4', puntos: formula }, { si: 'a != 4', puntos: n }]; }), { manos: 0 }).decidir(mesa(), 1, JUGADAS).jugada === JUGADAS[0];
const vale = (formula, n) => { assert(valeMasQue(formula, `${n} - 0.001`) && !valeMasQue(formula, `${n} + 0.001`), `«${formula}» no vale ${n}`); };

// --- fórmulas ---
for (const [f, n] of [['1 + 2 * 3', 7], ['(1 + 2) * 3', 9], ['10 - 2 - 3', 5], ['12 / 3 / 2', 2], ['-2 + 7 % 4', 1], ['1 < 2 ? 5 : 6', 5], ['1 == 2 ? 5 : 2 != 2 ? 6 : 8', 8], ['si && !no ? 1 : 0', 1],
  ['no || 3 >= 3 && 2 <= 1 ? 1 : 4', 4], ["lado == 'right' ? 1 : 2", 1], ['min(3, 1, 2) + max(3, 9)', 10], ['duenoIzq == nada ? 3 : 4', 3]]) vale(f, n);
bien('fórmulas: precedencia, comparaciones, «si/no/nada», textos, min y max');
for (const [f, n] of [['a * 10 + b', 45], ['puntos', 9], ['corta * 10 + abre', 45], ['nuevaIzq * 10 + nuevaDer', 25], ['doble ? 1 : 2', 2], ['mesa', 3], ['izq * 10 + der', 24], ['yo * 1000 + sig * 100 + comp * 10 + ant', 1230],
  ['fichas[sig]', 2], ['mias[2]', 1], ['salidas[6]', 3], ['tras[4]', 2], ['tras[5]', 1], ['puntosMesa', 30], ['cuenta(sinVer, si)', 22], ['cuenta(filtra(mano, f.a == f.b), si)', 1], ['suma(mano, f.a)', 7],
  ['maximo(mano, f.b)', 5], ['alguna(jugadas, f.lado == \'left\') ? 1 : 2', 1], ['mayores(mano, 2)', 13], ['dobleSalido[6] && !dobleSalido[2] ? 1 : 2', 1], ['cierra || puedeCerrar ? 1 : 2', 2]]) vale(f, n);
bien('datos de la partida: mano, mesa, extremos, asientos, palos y lo que deja cada jugada');

// --- decidir ---
{
  const bot = M.preparar(INVENTADA);
  assert.deepStrictEqual(bot.decidir(mesa(), 1, JUGADAS), { jugada: JUGADAS[1], tiempo: 'corta', ms: 2100, burbuja: true });
  assert.deepStrictEqual(bot.decidir(mesa(), 1, [JUGADAS[0]]), { jugada: JUGADAS[0], tiempo: 'corta', ms: 1500, burbuja: false });
  const igual = M.preparar(copia((e, v) => { v.reglas = [{ si: 'si', puntos: '1' }]; }));
  assert.strictEqual(igual.decidir(mesa(), 1, JUGADAS).jugada, JUGADAS[0], 'con empate, la primera');
  bien('decide la jugada con más puntos (con empate, la primera), con su pausa');
  // cierre: la séptima ficha del 4 con un 4 en la otra punta
  const board = [[4, 1], [1, 1], [1, 4], [4, 4], [4, 0], [0, 2], [2, 4], [4, 3], [3, 3]].map(([left, right]) => ({ left, right }));
  const st = mesa({ board, leftEnd: 4, rightEnd: 3, memory: M.memoria(board) }); st.hands[1] = [T(5, 5), T(5, 3)]; st.hands[1].push(T(3, 4));
  const con = (que) => M.preparar(copia((e, v) => { v.reglas = [{ si: que, puntos: '1' }]; }), { manos: 0 });
  assert.strictEqual(con('cierra').decidir({ ...st, board: board.concat([{ left: 4, right: 5 }]) }, 1, [{ idx: 1, tile: T(5, 3), side: 'right' }, { idx: 2, tile: T(3, 4), side: 'right' }]).jugada.idx, 2);
  assert.strictEqual(con('puedeCerrar && a == 3').decidir({ ...st, board: board.concat([{ left: 4, right: 5 }]) }, 1, [{ idx: 1, tile: T(5, 3), side: 'right' }, { idx: 2, tile: T(3, 4), side: 'right' }]).jugada.idx, 2);
  assert.strictEqual(con('alguna(jugadas, f.idx != idx && f.cierra)').decidir({ ...st, board: board.concat([{ left: 4, right: 5 }]) }, 1, [{ idx: 1, tile: T(5, 3), side: 'right' }, { idx: 2, tile: T(3, 4), side: 'right' }]).jugada.idx, 1);
  bien('sabe cuándo una jugada cierra la mano, la que mira y las demás');
  // salida con ficha de dos números: lo que «abre» es el alto, como luego queda apuntado
  const salida = { hands: [[], [T(2, 5), T(0, 0)], [], []], board: [], leftEnd: null, rightEnd: null, startingPlayer: 1, memory: M.memoria() };
  assert.strictEqual(M.preparar(copia((e, v) => { v.pausa.unshift({ si: 'abre == 5', tipo: 'rara', ms: 700 }); }), { manos: 0 }).decidir(salida, 1, [{ idx: 0, tile: T(2, 5), side: 'center' }]).ms, 700);
  bien('al salir, el palo que se abre es el número alto');
}

// --- lo que se apunta de la mano ---
{
  const bot = M.preparar(INVENTADA);
  assert.deepStrictEqual([0, 6.9, 7, 30].map(bot.tiempoDe), ['corta', 'corta', 'larga', 'larga']);
  bien('la pausa de la persona se clasifica con los tiempos de la estrategia');
  const st = { memory: M.memoria(), leftEnd: null, rightEnd: null };
  bot.anotar(st, { jugador: 2, ficha: T(6, 6), lado: 'center', corta: null, abre: 6, tiempo: 'corta' });
  assert.deepStrictEqual(st.memory, { voids: [0, 1, 2, 3].map(() => new Array(7).fill(false)), playedCount: [0, 0, 0, 0, 0, 0, 1], doublesPlayed: [false, false, false, false, false, false, true],
    leftOwner: 2, rightOwner: 2, leftThought: 'corta', rightThought: 'corta', startingSuit: 6, moves: [{ player: 2, tile: T(6, 6), side: 'center', cutSuit: null, openedSuit: 6, thought: 'corta' }] });
  bot.anotar(st, { jugador: 3, ficha: T(6, 1), lado: 'left', corta: 6, abre: 1, tiempo: 'larga' });
  assert.deepStrictEqual([st.memory.leftOwner, st.memory.rightOwner, st.memory.leftThought, st.memory.playedCount[1], st.memory.voids[3][1], st.memory.voids.flat().filter(Boolean).length], [3, 2, 'larga', 1, true, 1]);
  M.anotarPaso({ memory: st.memory, leftEnd: 1, rightEnd: 6 }, 0);
  assert.deepStrictEqual(st.memory.voids[0], [false, true, false, false, false, false, true]);
  assert.deepStrictEqual(M.memoria([{ left: 2, right: 6 }, { left: 6, right: 6 }]).playedCount, [0, 0, 1, 0, 0, 0, 2]);
  bien('apunta cada jugada, lo que la estrategia deduce de ella y los pasos; se rehace desde la mesa');
}

// --- estrategia dañada, de otra versión o con errores: no hay bot ---
const falla = (e, que) => assert.throws(() => M.preparar(e), que, String(JSON.stringify(e)).slice(0, 200));
for (const x of [undefined, null, 'texto', [], {}]) falla(x, /dañada/);
falla({ version: 1, nivel: 'x', niveles: null, definiciones: [] }, /nivel/);
falla(copia((e) => { e.version = 2; }), /otra versión/); falla(copia((e) => { delete e.version; }), /otra versión/);
for (const k of ['reglas', 'pausa', 'tiempos', 'deduce']) falla(copia((e, v) => { delete v[k]; }), /dañada/);
for (const k of ['reglas', 'pausa', 'tiempos']) falla(copia((e, v) => { v[k] = []; }), /dañada/);
falla(copia((e) => { delete e.definiciones; }), /dañada/); falla(copia((e) => { e.nivel = 'otro'; }), /nivel/i); falla(copia((e) => { e.nivel = 'constructor'; }), /nivel/i);
falla(copia((e, v) => { v.pausa.pop(); }), /«si»/); falla(copia((e, v) => { v.tiempos.pop(); }), /«si»/);
for (const ms of [-1, 1.5, '5', 60000, null]) falla(copia((e, v) => { v.pausa[1].ms = ms; }), /pausa/);
falla(copia((e, v) => { v.pausa[1].tipo = ''; }), /tipo/);
falla(copia((e, v) => { v.reglas = new Array(301).fill({ si: 'si', puntos: '1' }); }), /demasiad/i);
bien('dañada, de otra versión, sin su nivel o sin caso final: lo dice y no hay bot');
const conRegla = (f) => copia((e, v) => { v.reglas.push({ si: 'si', puntos: f }); });
for (const f of ['', '1 +', '(1', '1 2', 'a b', '$', '1 ? 2', 'puntoss', 'alert(1)', 'min(1', 'f', 'suma(mano)', 'suma(mano, f.a, 1)', '"a"', 'a = 1', 'a.', '`x`', 'a => 1', '1 === 1', '1'.padEnd(2001, ' '), 5, null]) falla(conRegla(f));
for (const f of ['mano.constructor', "mano['constructor']", "mano['__proto__']", 'mano.__proto__', 'constructor', '__proto__', 'mano[9].a', 'fallos[7]', 'suma(yo, 1)', 'nada.a', '1 / 0', '0 / 0', "'x'"]) falla(conRegla(f));
for (const k of ['mano', 'si', 'f', 'min', 'total', '__proto__', 'a b', '']) falla(copia((e) => { e.definiciones.push([k, '1']); }), /nombre/i);
falla(copia((e) => { e.definiciones.unshift(['antes', 'total + 1']); }), /desconocido: total/);
bien('una fórmula mal escrita, un nombre desconocido o un dato que no existe se detectan al prepararla, antes de empezar');
assert(!/\beval\b|new Function|innerHTML|setTimeout|document\b|fetch/.test(fs.readFileSync(path.join(__dirname, '../assets/domino-motor.js'), 'utf8').replace(/^\/\*[\s\S]*?\*\//, '')));
bien('sin eval, sin new Function y sin tocar la página');

// --- límites ---
{
  const anidada = (n) => Array.from({ length: n }).reduce((f) => `suma(mano, ${f})`, '1');
  M.preparar(conRegla(anidada(3)));
  falla(conRegla(anidada(4)), /demasiado anidad/);
  falla(conRegla('cuenta(filtra(filtra(filtra(mano, si), si), si), alguna(mano, cuenta(mano, suma(mano, 1) > 0) > 0))'), /demasiado anidad/);
  const niveles = (n) => copia((e, v) => { for (let i = 1; i < n; i++) e.niveles['n' + i] = JSON.parse(JSON.stringify(v)); });
  M.preparar(niveles(10)); falla(niveles(11), /niveles/);
  for (const t of [['larga'], 5, null, { toString: () => 'x' }]) falla(copia((e, v) => { v.pausa[1].tipo = t; }), /tipo/);
  for (const t of [['corta'], 7]) falla(copia((e, v) => { v.tiempos[0].tipo = t; }), /tipo/);
  assert.deepStrictEqual(M.sinNotas(copia((e, v) => { v.pausa[0].burbuja = 'sí, con notas'; })).niveles.inventado.pausa[0], { si: 'cuenta(jugadas, si) == 1', tipo: 'corta', ms: 1500 });
  for (const p of ["'length'", '7', '0 - 1', '1.5', 'nada', "'3'"]) falla(copia((e, v) => { v.deduce = [{ si: 'si', palo: p }]; }), /palo|No existe/);
  bien('sin fórmulas anidadas sin fin, como mucho diez niveles, y cada dato con su tipo');
}

// --- cuánto dura una pausa: un número o un intervalo ---
{
  let semilla = 0; const azar = () => { semilla = (semilla * 48271 + 1) % 2147483647; return semilla / 2147483647; };
  const conIntervalo = copia((e, v) => { v.pausa[1].ms = [5000, 12000]; });
  const bot = M.preparar(conIntervalo, { azar, manos: 0 });
  const serie = (desde) => { semilla = desde; return Array.from({ length: 200 }, () => bot.decidir(mesa(), 1, JUGADAS).ms); };
  const a = serie(7);
  assert(a.every((ms) => Number.isInteger(ms) && ms >= 5000 && ms <= 12000) && new Set(a).size > 100, 'con intervalo, un tiempo distinto en cada jugada, dentro de él');
  assert.deepStrictEqual(serie(7), a, 'con la misma semilla, los mismos tiempos');
  assert.strictEqual(M.preparar(INVENTADA, { manos: 0 }).decidir(mesa(), 1, JUGADAS).ms, 2100, 'un número sigue valiendo');
  assert.deepStrictEqual(M.sinNotas(conIntervalo).niveles.inventado.pausa[1].ms, [5000, 12000]);
  for (const ms of [[1], [1, 2, 3], [5, 5], [9, 4], [-1, 5], [1.5, 7], ['1', 7], [0, 19001], []]) falla(copia((e, v) => { v.pausa[1].ms = ms; }), /pausa/);
  // el nombre con el que se ve la pausa sale de lo que dura, con los mismos tiempos que la de una persona, no del que le ponga la regla
  assert.strictEqual(M.preparar(INVENTADA, { manos: 0 }).decidir(mesa(), 1, JUGADAS).tiempo, 'corta');
  assert.strictEqual(bot.decidir(mesa(), 1, JUGADAS).tiempo, bot.tiempoDe(serie(7)[0] / 1000));
  bien('la pausa puede ser un intervalo, se elige al azar (con semilla en las pruebas) y se nombra por lo que dura');
}

// --- niveles ---
{
  const dos = copia((e) => { e.niveles.otro = JSON.parse(JSON.stringify(e.niveles.inventado)); e.niveles.otro.reglas = [{ si: 'a == 4', puntos: 'total' }]; });
  assert.strictEqual(M.preparar(dos).decidir(mesa(), 1, JUGADAS).jugada, JUGADAS[1]);
  assert.strictEqual(M.preparar(dos, { nivel: 'otro' }).decidir(mesa(), 1, JUGADAS).jugada, JUGADAS[0]);
  assert.deepStrictEqual(M.niveles(dos), ['inventado', 'otro']);
  dos.niveles.otro.reglas[0].si = 'roto'; M.preparar(dos); falla({ ...dos, nivel: 'otro' }, /roto/);
  bien('admite varios niveles: se juega el que se pide o, si no, el que marca la estrategia');
}

// --- lo que se sube ---
{
  const conNotas = copia((e, v) => { e.nota = 'X'; e.definiciones[0].push('X'); v.nota = 'X'; for (const k of ['reglas', 'pausa', 'tiempos', 'deduce']) v[k] = v[k].map((r) => ({ id: 'X', nota: 'X', ...r })); });
  assert.deepStrictEqual(M.sinNotas(conNotas), SUBIDA);
  bien('al subirla se quitan las notas y los códigos, y nada más');
}

// --- manos enteras con semilla ---
function jugarMano(bot, semilla) {
  const azar = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };
  const fichas = []; for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) fichas.push(T(a, b));
  for (let i = 27; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [fichas[i], fichas[j]] = [fichas[j], fichas[i]]; }
  const st = { hands: [0, 1, 2, 3].map((p) => fichas.slice(p * 7, p * 7 + 7)), board: [], leftEnd: null, rightEnd: null, startingPlayer: semilla % 4, memory: M.memoria() };
  const acta = [], pausas = [];
  for (let p = st.startingPlayer, pasos = 0; pasos < 4; p = (p + 1) % 4) {
    const posibles = st.hands[p].flatMap((tile, idx) => (!st.board.length ? [{ idx, tile, side: 'center' }] : [['left', st.leftEnd], ['right', st.rightEnd]].filter(([, v]) => tile.a === v || tile.b === v).map(([side]) => ({ idx, tile, side }))));
    if (!posibles.length) { M.anotarPaso(st, p); pasos++; acta.push('-'); continue; }
    pasos = 0;
    const d = bot.decidir(st, p, posibles), { tile, side } = d.jugada; assert(posibles.includes(d.jugada));
    st.hands[p].splice(d.jugada.idx, 1);
    const corta = side === 'center' ? null : side === 'left' ? st.leftEnd : st.rightEnd, abre = side === 'center' ? tile.b : tile.a === corta ? tile.b : tile.a;
    if (side === 'right') { st.board.push({ left: corta, right: abre }); st.rightEnd = abre; } else if (side === 'left') { st.board.unshift({ left: abre, right: corta }); st.leftEnd = abre; } else { st.board.push({ left: tile.a, right: tile.b }); st.leftEnd = tile.a; st.rightEnd = tile.b; }
    bot.anotar(st, { jugador: p, ficha: tile, lado: side, corta, abre, tiempo: d.tiempo });
    acta.push(`${tile.a}${tile.b}${side[0]}`); pausas.push(d.tiempo, d.ms, d.burbuja);
    if (!st.hands[p].length) break;
  }
  return { acta: acta.join(' '), pausas: pausas.join(' ') };
}
// La estrategia inventada, escrita directamente en JavaScript: el motor tiene que decidir lo mismo
const aMano = {
  decidir(st, p, posibles) {
    const mano = st.hands[p], total = mano.reduce((s, t) => s + t.a + t.b, 0), iguales = posibles.filter((j) => j.tile.a === j.tile.b).length;
    const valor = ({ tile: { a, b }, side }) => {
      let s = 0;
      if (a === b) s += 3;
      if (side === 'left') s += 0.5;
      if ((a + b) % 2 === 1) s += iguales + 1;
      if (total > 30 && a !== b) s += -(a + b) / 10;
      return s + Math.min(a, b) * 0.01;
    };
    const valores = posibles.map(valor), jugada = posibles[valores.indexOf(Math.max(...valores))];
    return posibles.length === 1 ? { jugada, tiempo: 'corta', ms: 1500, burbuja: false } : { jugada, tiempo: 'corta', ms: 2100, burbuja: true };   // 1,5 y 2,1 s son pausas cortas
  },
  anotar() {},
};
{
  const bot = M.preparar(INVENTADA);
  for (let i = 1; i <= 300; i++) assert.deepStrictEqual(jugarMano(bot, i), jugarMano(aMano, i), 'mano ' + i);
  assert.strictEqual(jugarMano(bot, 7).acta, '45c 44l 24l 12l 56r 11l 01l 66r 04l 14l 36r 16l 06l 05l 33r 25l 02l 13r 00l - 15r 55r 03l 34l 35r');
  bien('300 manos con semilla: las mismas jugadas y pausas que la estrategia inventada escrita a mano');
}
// --- en el navegador ---
(async () => {
  const b = await chromium.launch();
  {   // «Subir archivo» reconoce la estrategia, no deja subir una rota y sube la buena cifrada y sin notas
    const ctx = await b.newContext({ serviceWorkers: 'block' });
    const api = await instalar(ctx); await recordarWeb(ctx); await ctx.addInitScript((t) => localStorage.setItem('tumesa.token', t), TOKEN);
    const pg = await ctx.newPage(), errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(`${base}/publicar.html`); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForFunction(() => !document.body.dataset.espera);
    const elegir = async (estrategia) => {
      await pg.evaluate(() => { const e = document.getElementById('extra-estado'); if (e) e.textContent = ''; });
      await pg.setInputFiles('#archivo', { name: 'estrategia_bots.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ tipo: 'extra', pagina: 'jugar', nota: 'NOTA-PRIVADA', estrategia })) });
      await pg.waitForSelector('#extra-estado:not(:empty)');
      return { aviso: await pg.textContent('#extra-estado'), pagina: await pg.inputValue('#extra-pagina'), apagado: await pg.locator('#extra-subir').isDisabled() };
    };
    const rota = copia((e, v) => { e.niveles.otro = { ...v, reglas: [{ si: 'si', puntos: 'puntoss' }] }; });   // el fallo está en un nivel que no es el que se juega
    for (const [e, que] of [[rota, /Nombre desconocido: puntoss/], [copia((x) => { x.version = 9; }), /otra versión/], [copia((x, v) => { v.reglas[0].puntos = 'historia[40].tile.a'; }), /No existe ese dato/]]) {
      const r = await elegir(e); assert(que.test(r.aviso), r.aviso); assert.deepStrictEqual([r.pagina, r.apagado], ['jugar', true]);
    }
    const r = await elegir(copia((e, v) => { v.reglas[0].nota = 'NOTA-PRIVADA'; v.reglas[0].id = 'X-000'; e.definiciones[0].push('NOTA-PRIVADA'); }));
    assert(/inventado, 5 reglas/.test(r.aviso) && !r.apagado, r.aviso);
    await pg.click('#extra-subir'); await pg.waitForSelector('#registro-extra:has-text("Página subida")');
    assert.deepStrictEqual(api.puts.map((x) => x.ruta), ['datos/extra-jugar.json']);
    assert(K.esSobre(api.repos.web.get('datos/extra-jugar.json').texto)); assert.strictEqual(api.enClaro.length, 0);
    assert.deepStrictEqual(api.json('web', 'datos/extra-jugar.json'), { tipo: 'extra', pagina: 'jugar', estrategia: SUBIDA });
    assert.deepStrictEqual(errores, []);
    await ctx.close();
    bien('el panel la reconoce, rechaza la que tiene un fallo en cualquier nivel y sube la buena cifrada, sin notas ni códigos');
  }
  // jugar.html con la clave guardada y, en vez de la estrategia de prueba, la que se diga (o un 404)
  const jugar = async (viewport, estrategia) => {
    const ctx = await b.newContext({ viewport, serviceWorkers: 'block' }); await K.recordarPrueba(ctx);
    const pg = await ctx.newPage(), errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    if (estrategia !== undefined) await ctx.route('**/datos/_prueba/extra-jugar.json*', (r) => (estrategia === 404 ? r.fulfill({ status: 404 })
      : r.fulfill({ contentType: 'application/json', body: K.sobreTexto(K.clavePrueba(), JSON.stringify({ tipo: 'extra', pagina: 'jugar', estrategia })) })));
    await pg.goto(`${base}/jugar.html?d=datos/_prueba`);
    return { ctx, pg, errores };
  };
  const seVe = (pg) => pg.evaluate(() => [...document.querySelectorAll('#login-modal, .controls, .board-area, .bottom-zone, .team')].filter((e) => e.getClientRects().length).map((e) => e.id || e.className));
  for (const [que, e] of [['otra versión', copia((x) => { x.version = 2; })], ['sin estrategia', null], ['una fórmula rota', copia((x, v) => { v.reglas[0].si = '1 +'; })], ['un dato que no existe', copia((x, v) => { v.reglas[0].puntos = 'mano[9].a'; })]]) {
    const { ctx, pg, errores } = await jugar({ width: 320, height: 568 }, e);
    await pg.waitForSelector('#sin-bots'); assert(/dañados o son de otra versión/.test(await pg.textContent('#sin-bots')));
    assert.deepStrictEqual([await seVe(pg), errores], [[], []], que); assert(await pg.locator('.btn-back').isVisible());
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await ctx.close();
  }
  {
    const { ctx, pg } = await jugar({ width: 320, height: 568 }, 404);
    await pg.waitForSelector('#preparando'); assert.deepStrictEqual(await seVe(pg), []); await ctx.close();
  }
  bien('con la estrategia dañada o de otra versión el juego lo dice y no empieza; si aún no se ha subido, «se está preparando»');
  for (const [width, height] of [[320, 568], [568, 320], [667, 375], [1280, 800]]) {   // la contraseña, escrita: con el móvil tumbado también se llega a «Entrar»
    const ctx = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' }), pg = await ctx.newPage();
    await pg.goto(`${base}/jugar.html?d=datos/_prueba`); await pg.waitForSelector('#clave'); assert.deepStrictEqual(await seVe(pg), []);
    await pg.fill('#clave', K.CONTRASENA_PRUEBA); await pg.mouse.move(width / 2, height / 2); await pg.mouse.wheel(0, 2000); await pg.waitForTimeout(150);   // como con el dedo: desplazando la página
    const r = await pg.evaluate(() => { const q = document.querySelector('#form-clave button[type=submit]').getBoundingClientRect(); return q.top >= 0 && q.bottom <= innerHeight ? [q.x + q.width / 2, q.y + q.height / 2] : null; });
    assert(r, `${width}x${height}: no se llega a «Entrar»`); await pg.mouse.click(...r);
    await pg.waitForSelector('#login-modal:not(.hidden)'); assert.strictEqual((await seVe(pg)).length, 6); await ctx.close();
  }
  {   // una mano empezada: los bots juegan
    const { ctx, pg, errores } = await jugar({ width: 390, height: 844 });
    await pg.fill('#player-alias', 'Prueba'); await pg.click('#btn-start-game');
    await pg.waitForFunction(() => {   // si sale la persona, juega: así no se espera a que se le acabe el tiempo
      const lado = document.querySelector('#side-selector:not(.hidden) button'), mia = document.querySelector('#hand-p0 .domino-tile.playable');
      if (lado) lado.click(); else if (mia) mia.click();
      return /\((Der|Izq|Compañero)\) jugó \d\|\d/.test(document.getElementById('game-log').textContent);
    }, null, { timeout: 60000, polling: 500 });
    assert.deepStrictEqual(errores, []); await ctx.close();
  }
  bien('con la contraseña se entra (también con el móvil tumbado) y los bots juegan');
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 12).join('\n')); process.exit(1); });
