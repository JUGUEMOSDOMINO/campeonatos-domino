// assets/juicio.js sin navegador: el juicio de una mesa a partir de lo que devuelve el Worker (GET /v1/admin/t/{t}/j/{j}/envios).
// Todo inventado: sellos al azar, resultados inventados, ninguna persona ni código reales. No se llama a ninguna red.
// El juicio recalcula SIEMPRE con Envios.abrir(): lo que el servidor dice (provisional, revisión…) no decide nada.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), path = require('path');
const E = require('../assets/envios.js');
const J = require('../assets/juicio.js');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

(async () => {
  const T = 'sp-prueba-abcd', JORNADA = 3, G = 'A', M = '1';
  const k = await E.claves(new Uint8Array(crypto.randomBytes(32))), otraK = await E.claves(new Uint8Array(crypto.randomBytes(32)));
  const sello = () => crypto.randomBytes(16).toString('base64url');
  const [a1, a2, b1, b2] = [sello(), sello(), sello(), sello()];
  const mesa = { grupo: G, mesa: M, i: [a1, a2], d: [b1, b2] };
  const otras = [{ grupo: G, mesa: M }, { grupo: G, mesa: '2' }, { grupo: 'B', mesa: '1' }];
  const X = 'J|2-1|640-590', Y = 'J|2-0|600-410', MIRROR_X = 'J|1-2|590-640', NO = E.NO_JUGADA;

  // Un envío tal como lo devuelve el Worker; `res` es lo que lleva el sobre y `marcaDe` el resultado con el que se calculó la marca (por defecto, el mismo).
  async function env(s, lado, res, o = {}) {
    const { grupo = G, mesaN = M, jornada = JORNADA, marcaDe = res, clave = k, estado = 'revision', motivo = null, version = 1, marcaMesa = mesaN, marcaGrupo = grupo } = o;
    return { grupo, mesa: mesaN, lado, sello: s, version, estado, motivo, hora: 1700000000000, sobre: await E.sobre(clave, T, jornada, grupo, mesaN, s, res), marca: await E.marca(clave, T, jornada, marcaGrupo, marcaMesa, marcaDe) };
  }
  const juzgar = (envios, extra = {}) => J.juzgar({ k, t: T, j: JORNADA, mesa, envios, mesas: otras, ...extra });
  const quien = (v, s) => v.envios.find((e) => e.sello === s);

  // --- 1. coinciden ---
  {
    const v = await juzgar([await env(a1, 'i', X), await env(a2, 'i', X), await env(b1, 'd', X), await env(b2, 'd', X)]);
    assert.strictEqual(v.veredicto, 'coinciden'); assert.deepStrictEqual(v.casos, ['coinciden']); assert.deepStrictEqual(v.avisos, []);
    assert.deepStrictEqual(v.grupos, [{ resultado: X, sellos: [a1, a2, b1, b2] }]); assert.deepStrictEqual(v.sinEnviar, []);
    assert.deepStrictEqual(quien(v, a1).lectura, { partidas: [2, 1], tantos: [640, 590] }); assert.strictEqual(quien(v, a1).lado, 'i'); assert.strictEqual(quien(v, b2).lado, 'd');
    const dos = await juzgar([await env(a2, 'i', X), await env(b1, 'd', X)]);
    assert.strictEqual(dos.veredicto, 'coinciden'); assert.deepStrictEqual(dos.sinEnviar, [a1, b2], 'quién falta, en el orden de la lista');
    const no = await juzgar([await env(a1, 'i', NO), await env(b1, 'd', NO)]);
    assert.strictEqual(no.veredicto, 'coinciden', 'dos «No se ha jugado» coinciden'); assert.deepStrictEqual(no.envios[0].lectura, { noJugada: true });
  }
  bien('coinciden: los cuatro, solo uno de cada pareja, y dos «No se ha jugado»; devuelve quién ha enviado qué, de qué lado y quién falta');

  // --- 2. solo ha enviado una pareja ---
  for (const [nombre, envios] of [['uno solo', [await env(a1, 'i', X)]], ['los dos de la pareja', [await env(a1, 'i', X), await env(a2, 'i', X)]], ['la pareja de la derecha', [await env(b2, 'd', Y)]]]) {
    const v = await juzgar(envios);
    assert.strictEqual(v.veredicto, 'solo_una_pareja', nombre); assert.deepStrictEqual(v.casos, ['solo_una_pareja']);
  }
  assert.strictEqual((await juzgar([])).veredicto, 'sin_envios'); assert.deepStrictEqual((await juzgar([])).sinEnviar, [a1, a2, b1, b2]);
  bien('solo ha enviado una pareja (uno o los dos jugadores, de cualquier lado); sin envíos, «sin_envios» y la lista de quién falta');

  // --- 3. las parejas no coinciden ---
  {
    const v = await juzgar([await env(a1, 'i', X), await env(b1, 'd', Y)]);
    assert.strictEqual(v.veredicto, 'parejas_no_coinciden'); assert.deepStrictEqual(v.casos, ['parejas_no_coinciden']);
    assert.deepStrictEqual(v.grupos.map((g) => g.resultado).sort(), [X, Y].sort()); assert.deepStrictEqual(v.grupos.flatMap((g) => g.sellos).sort(), [a1, b1].sort());
    const cuatro = await juzgar([await env(a1, 'i', X), await env(a2, 'i', X), await env(b1, 'd', Y), await env(b2, 'd', Y)]);
    assert.strictEqual(cuatro.veredicto, 'parejas_no_coinciden', 'cada pareja de acuerdo consigo misma, pero no entre sí');
    const tantos = await juzgar([await env(a1, 'i', 'J|2-1|640-590'), await env(b1, 'd', 'J|2-1|640-591')]);
    assert.strictEqual(tantos.veredicto, 'parejas_no_coinciden', 'un tanto de diferencia ya no coincide');
  }
  bien('las parejas no coinciden: con uno por pareja, con los cuatro (cada pareja de acuerdo consigo misma) y con un solo tanto de diferencia');

  // --- 4. dos jugadores de la misma pareja no coinciden ---
  {
    const v = await juzgar([await env(a1, 'i', X), await env(a2, 'i', Y), await env(b1, 'd', X)]);
    assert.strictEqual(v.veredicto, 'misma_pareja_no_coincide'); assert.strictEqual(v.casos[0], 'misma_pareja_no_coincide');
    const solos = await juzgar([await env(b1, 'd', X), await env(b2, 'd', Y)]);
    assert.strictEqual(solos.veredicto, 'misma_pareja_no_coincide', 'aunque la otra pareja no haya enviado nada');
  }
  bien('dos jugadores de la misma pareja no coinciden: se dice aunque la otra pareja coincida con uno de ellos o no haya enviado');

  // --- 5. envío ilegible ---
  {
    const bueno = await env(a1, 'i', X), roto = { ...bueno, sobre: { ...bueno.sobre, ct: bueno.sobre.ct.slice(0, -4) + 'AAAA' } };
    const ajeno = await env(a1, 'i', X, { clave: otraK }), deOtro = { ...(await env(b1, 'd', X)), sello: a1 };   // el sobre de b1 pegado en el envío de a1: el sello va en el AAD
    const raro = await env(a1, 'i', 'hola', { marcaDe: 'hola' }), otraJornada = await env(a1, 'i', X, { jornada: JORNADA + 1 });
    for (const [nombre, e] of [['sobre roto', roto], ['cifrado con otra clave', ajeno], ['el sobre de otro jugador', deOtro], ['texto que no es un resultado', raro], ['sobre de otra jornada', otraJornada]]) {
      const v = await juzgar([e, await env(b1, 'd', X)]);
      assert.strictEqual(v.veredicto, 'envio_ilegible', nombre); assert(v.casos.includes('envio_ilegible'), nombre);
      assert.strictEqual(quien(v, a1).resultado, null, nombre); assert.strictEqual(quien(v, a1).problema, 'envio_ilegible', nombre);
      assert.strictEqual(quien(v, b1).resultado, X); assert(!v.casos.includes('coinciden'), nombre + ': con un envío ilegible no se da por coincidente');
    }
  }
  bien('envío ilegible: sobre roto, de otra clave, copiado de otro jugador, con un texto que no es un resultado o de otra jornada; no cuenta como resultado y no deja dar la mesa por coincidente');

  // --- 6. «No se ha jugado» frente a un resultado ---
  {
    const v = await juzgar([await env(a1, 'i', NO), await env(b1, 'd', X)]);
    assert.strictEqual(v.veredicto, 'no_jugada_contra_resultado'); assert.deepStrictEqual(v.casos, ['no_jugada_contra_resultado']);
    const dentro = await juzgar([await env(a1, 'i', NO), await env(a2, 'i', X)]);
    assert.strictEqual(dentro.veredicto, 'misma_pareja_no_coincide'); assert(dentro.casos.includes('no_jugada_contra_resultado'), 'también se dice si es dentro de una pareja');
  }
  bien('«No se ha jugado» frente a un resultado: caso propio entre parejas y, dentro de una pareja, junto al de «la misma pareja no coincide»');

  // --- 7. la marca de un resultado con el sobre de otro (el Worker solo mira la marca; abrir() lo descarta) ---
  {
    const trucado = await env(a1, 'i', Y, { marcaDe: X, estado: 'provisional' }), honesto = await env(b1, 'd', X, { estado: 'provisional' });
    assert.strictEqual(trucado.marca, honesto.marca, 'el Worker las ve iguales y las da por coincidentes');
    const v = await juzgar([trucado, honesto]);
    assert.strictEqual(v.veredicto, 'marca_de_otro_resultado'); assert(v.casos.includes('marca_de_otro_resultado'));
    assert.strictEqual(quien(v, a1).resultado, null); assert.strictEqual(quien(v, a1).problema, 'marca_de_otro_resultado');
    assert.strictEqual(v.servidorDifiere, true, 'el servidor lo daba por provisional y aquí no se puede confirmar');
    const alReves = await env(a1, 'i', X, { marcaDe: NO });
    assert.strictEqual((await juzgar([alReves])).veredicto, 'marca_de_otro_resultado', 'también con la marca de «No se ha jugado»');
  }
  bien('la marca de un resultado con el sobre de otro: el servidor los daba por coincidentes (misma marca), aquí abrir() los descarta y se avisa de que el servidor difiere');

  // --- 8. sobre de otra mesa ---
  {
    const deLaDos = await env(a1, 'i', X, { mesaN: '2' }), enEstaMesa = { ...deLaDos, mesa: M };
    const v = await juzgar([enEstaMesa, await env(b1, 'd', X)]);
    assert.strictEqual(v.veredicto, 'sobre_de_otra_mesa'); assert(v.casos.includes('sobre_de_otra_mesa'));
    assert.strictEqual(quien(v, a1).problema, 'sobre_de_otra_mesa'); assert.strictEqual(quien(v, a1).deMesa, 'A|2'); assert.strictEqual(quien(v, a1).resultado, null);
    const deB = await env(a1, 'i', X, { grupo: 'B', mesaN: '1' });
    assert.strictEqual(quien(await juzgar([{ ...deB, grupo: G, mesa: M }]), a1).deMesa, 'B|1', 'también de otro grupo');
    const sinLista = await J.juzgar({ k, t: T, j: JORNADA, mesa, envios: [enEstaMesa] });
    assert.strictEqual(sinLista.veredicto, 'envio_ilegible', 'sin la lista de las demás mesas no se sabe de cuál es: ilegible');
  }
  bien('sobre de otra mesa (de otra mesa o de otro grupo): se reconoce y se dice de cuál; sin la lista de mesas de la jornada, queda como ilegible');

  // --- 9. tantos fuera de cota ---
  {
    for (const r of ['J|2-1|900-0', 'J|2-1|899-899', 'J|2-0|9999-0', 'J|1-2|0-900', 'J|0-2|899-0']) {
      const v = await juzgar([await env(a1, 'i', r), await env(b1, 'd', r)]);
      assert.strictEqual(v.veredicto, 'tantos_fuera_de_cota', r); assert(v.casos.includes('tantos_fuera_de_cota'), r);
      assert.strictEqual(quien(v, a1).resultado, null, 'aunque la marca y el sobre cuadren, no se lee: ' + r);
    }
    for (const r of ['J|2-1|899-898', 'J|2-0|899-0', 'J|1-2|898-899', 'J|0-2|0-899']) assert.strictEqual((await juzgar([await env(a1, 'i', r), await env(b1, 'd', r)])).veredicto, 'coinciden', r);
  }
  bien('tantos fuera de cota (900, 899 en la perdedora, 9999…): no se leen aunque cuadren sobre y marca; 899-898, 899-0 y los demás límites valen');

  // --- 10. orientación izquierda/derecha ---
  {
    const v = await juzgar([await env(a1, 'i', X), await env(b1, 'd', MIRROR_X)]);
    assert.strictEqual(v.veredicto, 'orientacion_invertida'); assert.deepStrictEqual(v.casos, ['orientacion_invertida']);
    assert.strictEqual(E.leerResultado(MIRROR_X).tantos[0], 590);
    const igual = await juzgar([await env(a1, 'i', 'J|2-1|640-590'), await env(b1, 'd', 'J|1-2|640-590')]);
    assert.strictEqual(igual.veredicto, 'parejas_no_coinciden', 'cambiar solo las partidas, o solo los tantos, no es un espejo');
    const lado = await juzgar([await env(a1, 'd', X), await env(b1, 'd', X)]);     // el Worker guardó a a1 en la derecha, pero la lista lo pone a la izquierda
    assert.strictEqual(lado.veredicto, 'coinciden', 'el lado de la lista manda: el resultado va orientado por lados, no por quién lo envía'); assert(lado.avisos.includes('lado_distinto_del_servidor'));
    assert.strictEqual(quien(lado, a1).lado, 'i'); assert.strictEqual(quien(lado, a1).ladoServidor, 'd');
    assert.strictEqual((await juzgar([await env(a1, 'i', NO), await env(b1, 'd', NO)])).veredicto, 'coinciden', 'NO-JUGADA es el mismo en los dos lados');
  }
  bien('orientación: un resultado y su espejo (el de la otra pareja visto desde el otro lado) se reconoce como «orientacion_invertida»; el lado lo da la lista, y si el servidor lo tiene al revés se avisa');

  // --- 11. sobrescritura de la jornada: envíos «anteriores» y «lista_cambiada» ---
  {
    const viejo = sello(), ant = (s, lado, res) => env(s, lado, res, { estado: 'descartado', motivo: 'lista_cambiada' });
    // todo lo enviado antes del cambio de lista: no cuenta, y se dice
    const solo = await juzgar([await ant(a1, 'i', X), await ant(b1, 'd', Y)]);
    assert.strictEqual(solo.veredicto, 'sin_envios'); assert(solo.avisos.includes('envios_anteriores')); assert.deepStrictEqual(solo.sinEnviar, [a1, a2, b1, b2]);
    assert.deepStrictEqual(solo.envios.map((e) => [e.sello, e.anterior, e.resultado]).sort(), [[a1, true, X], [b1, true, Y]].sort(), 'se leen para enseñarlos, pero no cuentan');
    // uno nuevo de la lista de ahora y uno anterior de un jugador que ya no está: solo cuenta el nuevo
    const mezcla = await juzgar([await env(a2, 'i', X), await env(viejo, 'd', Y, { estado: 'descartado', motivo: 'lista_cambiada' }), await env(b1, 'd', X)]);
    assert.strictEqual(mezcla.veredicto, 'coinciden'); assert(mezcla.avisos.includes('envios_anteriores')); assert.strictEqual(mezcla.grupos.length, 1);
    // un aceptado de alguien que ya no está en la mesa: el Worker no lo toca, pero aquí no cuenta (y se dice)
    const aceptado = await juzgar([await env(viejo, 'i', Y, { estado: 'aceptado' }), await env(a1, 'i', X), await env(b1, 'd', X)]);
    assert.strictEqual(aceptado.veredicto, 'coinciden'); assert(aceptado.avisos.includes('jugador_fuera_de_la_lista'));
    // lo descartado por la mesa de control no es «anterior» y no cuenta
    const decidido = await juzgar([await env(a1, 'i', Y, { estado: 'descartado', motivo: 'Mal anotado' }), await env(a2, 'i', X), await env(b1, 'd', X)]);
    assert.strictEqual(decidido.veredicto, 'coinciden'); assert(!decidido.avisos.includes('envios_anteriores'));
    // envíos de otras mesas, de otro grupo o repetidos del mismo jugador: se filtra y se queda el de más versión
    const ruido = await juzgar([await env(a1, 'i', X, { version: 1 }), await env(a1, 'i', Y, { version: 2 }), await env(b1, 'd', Y, { mesaN: '2' }), await env(b2, 'd', Y, { grupo: 'B' })]);
    assert.strictEqual(ruido.veredicto, 'solo_una_pareja'); assert.strictEqual(quien(ruido, a1).resultado, Y, 'de dos envíos del mismo jugador, el de la versión más alta');
    assert.strictEqual(ruido.envios.length, 1);
    // el envío vuelto a hacer tras el cambio de lista (versión nueva, sin descartar) sí cuenta
    const de_nuevo = await juzgar([await env(a1, 'i', X, { version: 2 }), await env(b1, 'd', X)]);
    assert.strictEqual(de_nuevo.veredicto, 'coinciden'); assert(!de_nuevo.avisos.includes('envios_anteriores'));
  }
  bien('lista de mesas sobrescrita: lo descartado con «lista_cambiada» (anteriores) no cuenta pero se lee y se dice; lo de quien ya no está en la mesa tampoco; lo descartado por la mesa de control tampoco; se ignoran otras mesas y se queda la versión más alta');

  // --- no se fía del servidor ---
  {
    const todo = await juzgar([await env(a1, 'i', X, { estado: 'revision', motivo: 'discrepancia' }), await env(b1, 'd', X, { estado: 'revision', motivo: 'falta_pareja' })]);
    assert.strictEqual(todo.veredicto, 'coinciden', 'lo que dice el servidor (revisión, discrepancia…) no cambia lo que se ve al abrir los sobres'); assert.strictEqual(todo.servidorDifiere, true);
    const bien2 = await juzgar([await env(a1, 'i', X, { estado: 'provisional' }), await env(b1, 'd', X, { estado: 'provisional' })]);
    assert.strictEqual(bien2.servidorDifiere, false);
    const mal = await juzgar([await env(a1, 'i', X, { estado: 'provisional' }), await env(b1, 'd', Y, { estado: 'provisional' })]);
    assert.strictEqual(mal.veredicto, 'parejas_no_coinciden'); assert.strictEqual(mal.servidorDifiere, true, 'aunque el servidor diga provisional');
    const aceptadoMalo = await juzgar([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', Y, { estado: 'aceptado' })]);
    assert.strictEqual(aceptadoMalo.veredicto, 'parejas_no_coinciden', 'ni siquiera lo aceptado se da por bueno sin abrirlo');
  }
  bien('nunca se fía del estado del servidor: provisional, aceptado o en revisión no cambian el veredicto (solo se avisa de si el servidor difiere)');

  // --- entradas rotas, sin tocar lo que se pasa, y sin red ---
  {
    const envios = [await env(a1, 'i', X), await env(b1, 'd', X)], copia = JSON.stringify({ mesa, envios, otras });
    await juzgar(envios);
    assert.strictEqual(JSON.stringify({ mesa, envios, otras }), copia, 'no cambia lo que se le pasa');
    for (const [nombre, cambio] of [['sin clave', { k: null }], ['clave sin AES', { k: { hmac: k.hmac } }], ['campeonato malo', { t: 'X' }], ['jornada 0', { j: 0 }], ['jornada 100', { j: 100 }], ['jornada en texto', { j: '3' }], ['sin mesa', { mesa: null }],
      ['mesa sin lados', { mesa: { grupo: G, mesa: M } }], ['lado con una sola lista', { mesa: { grupo: G, mesa: M, i: [a1], d: 'x' } }], ['sello repetido en la lista', { mesa: { grupo: G, mesa: M, i: [a1], d: [a1] } }],
      ['sello que no es un sello', { mesa: { grupo: G, mesa: M, i: ['x'], d: [b1] } }], ['envíos que no es una lista', { envios: {} }], ['envío sin sobre', { envios: [{ grupo: G, mesa: M, sello: a1, lado: 'i', marca: 'x' }] }],
      ['mesas que no es una lista', { mesas: 'x' }]]) await assert.rejects(() => juzgar(envios, cambio), TypeError, nombre);
    const fuente = fs.readFileSync(path.join(__dirname, '../assets/juicio.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert(!/\bfetch\(|localStorage|sessionStorage|document\.cookie|XMLHttpRequest|innerHTML|\beval\(|new Function/.test(fuente), 'sin red, sin almacenamiento y sin HTML dinámico');
    assert(/\.abrir\(/.test(fuente), 'recalcula con Envios.abrir()');
  }
  bien('entradas rotas (clave, campeonato, jornada, mesa, lista de envíos) se rechazan; no cambia lo que se le pasa; sin red ni almacenamiento');

  // --- (g) el Worker no valida los tantos (nunca ve el resultado): un envío antiguo fuera de cota que el servidor dio por provisional sigue marcado aquí ---
  {
    const fuera = 'J|2-1|950-100', v = await juzgar([await env(a1, 'i', fuera, { estado: 'provisional' }), await env(b1, 'd', fuera, { estado: 'provisional' })]);
    assert.strictEqual(v.veredicto, 'tantos_fuera_de_cota'); assert(v.servidorDifiere, 'el servidor lo dio por provisional y el panel no');
    assert.deepStrictEqual(v.grupos, [], 'y no cuenta como resultado');
  }
  bien('(g) tantos fuera de cota enviados antes de la regla: el servidor (que no ve el resultado) los dio por provisionales y el panel los marca igualmente y avisa de que no opina lo mismo');

  // --- delegación: dos envíos iguales de la MISMA pareja valen solo si los dos marcaron «delegado»; se da por coincidente con un aviso visible ---
  {
    const d = (e) => ({ ...e, delegado: 1 });
    const v = await juzgar([d(await env(a1, 'i', X)), d(await env(a2, 'i', X))]);
    assert.strictEqual(v.veredicto, 'coinciden'); assert.deepStrictEqual(v.avisos, ['misma_pareja_delegada']); assert(v.envios.every((e) => e.delegado === true));
    for (const [nombre, envios] of [['sin delegado', [await env(a1, 'i', X), await env(a2, 'i', X)]], ['solo uno delegado', [d(await env(a1, 'i', X)), await env(a2, 'i', X)]], ['uno solo delegado', [d(await env(a1, 'i', X))]]]) {
      const w = await juzgar(envios); assert.strictEqual(w.veredicto, 'solo_una_pareja', nombre); assert.deepStrictEqual(w.avisos, [], nombre);
    }
    const dos = await juzgar([d(await env(a1, 'i', X)), d(await env(a2, 'i', Y))]); assert.strictEqual(dos.veredicto, 'misma_pareja_no_coincide', 'delegados pero distintos: no coinciden');
    const normal = await juzgar([await env(a1, 'i', X), await env(b1, 'd', X)]); assert.deepStrictEqual(normal.avisos, [], 'una por pareja: sin aviso');
    const conTercera = await juzgar([d(await env(a1, 'i', X)), d(await env(a2, 'i', X)), await env(b1, 'd', Y)]); assert.strictEqual(conTercera.veredicto, 'parejas_no_coinciden', 'si la otra pareja habla y discrepa, es una discrepancia normal');
    assert.strictEqual((await juzgar([d(await env(a1, 'i', X, { estado: 'descartado', motivo: 'Mal' })), d(await env(a2, 'i', X))])).veredicto, 'solo_una_pareja', 'un envío descartado por la mesa no cuenta');
  }
  bien('delegación: dos envíos iguales de la misma pareja, los dos «delegado», coinciden con el aviso misma_pareja_delegada; sin delegado, con uno solo, distintos o descartado no; con la otra pareja en contra es una discrepancia normal');

  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.stack.split('\n').slice(0, 8).join('\n')); process.exit(1); });
