// assets/buzon.js (el cliente del panel para el intermediario) sin red: una `peticion` falsa recibe lo que saldría. Todo inventado.
// Comprueba las rutas y el cuerpo de intermediario/API.md, que el token solo va en la cabecera Authorization hacia su dirección, el borrado del token con un 401 y los errores en lenguaje llano.
// Uso: node pruebas/probar_buzon.cjs
const assert = require('assert');
const B = require('../assets/buzon.js');
let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 6).join('\n       ')); } };

const BASE = 'https://resultados.ejemplo.workers.dev', T = 'sp-de-ejemplo-2026-27', TOK = 'TokenDeEjemploQueNoEsReal0123456789abcdef=';
const SELLO = (c) => c.repeat(22), r = (estado, cuerpo) => ({ status: estado, json: async () => cuerpo });
function montar(respuesta = () => r(200, { ok: true }), { token = () => TOK } = {}) {
  const x = { llamadas: [], caducado: 0 };
  x.c = B.cliente({ base: BASE, t: T, token, alCaducar: () => { x.caducado++; }, peticion: async (url, op) => { x.llamadas.push({ url, op }); const v = await respuesta(url, op); if (v instanceof Error) throw v; return v; } });
  return x;
}

(async () => {
  await ok('B5: el campo «error» del Worker solo se usa si son de 1 a 40 letras minúsculas y guiones bajos: lo demás ni se guarda ni se pinta', async () => {
    for (const raro of ['<img src=x onerror=alert(1)>', 'Mensaje con espacios', 'a'.repeat(41), 'CODIGO_MAYUS', 'con-guion', 'tilde_é', '', 42, null, ['a']]) {
      for (const estado of [400, 409, 422]) {
        const x = montar(() => r(estado, { error: raro, mensaje: 'x' }));
        const e = await x.c.mesas(3, { A: { 1: { i: [SELLO('a')], d: [SELLO('b')] } } }).then(() => null, (z) => z);
        assert(e instanceof B.ErrorBuzon && e.estado === estado && e.error === null, JSON.stringify(raro) + ' → ' + e.error);
        assert(typeof raro !== 'string' || raro.length < 5 || !e.message.includes(raro), 'el mensaje no lleva lo que mandó el Worker: ' + e.message);
        assert(!/null|undefined|\[object/.test(e.message), 'el mensaje no lleva «null»: ' + e.message);
      }
    }
    const bueno = await montar(() => r(409, { error: 'codigo_repetido' })).c.subirCodigos([{ codigo: 'AB1231', sello: SELLO('a') }]).then(() => null, (z) => z);
    assert.strictEqual(bueno.error, 'codigo_repetido'); const lleno = await montar(() => r(400, { error: 'a'.repeat(40) })).c.avisos().then(() => null, (z) => z); assert.strictEqual(lleno.error, 'a'.repeat(40));
    const raroSin = await montar(() => r(409, { error: '<b>x</b>' })).c.cerrarCampeonato(true).then(() => null, (z) => z); assert(!/<b>/.test(raroSin.message));
  });
  console.log('Lo que sale hacia el intermediario');
  await ok('cada llamada va a su ruta, con su método y su cuerpo, solo con la cabecera Authorization y sin cookies ni caché', async () => {
    const x = montar((u) => r(200, /codigos$/.test(u) && !/revocar/.test(u) ? { sellos: [], registrados: 1, ya_estaban: 0 } : { ok: true, revocados: 0 }));
    const cod = { codigo: 'AB1231', sello: SELLO('a') };
    await x.c.codigos(); await x.c.subirCodigos([cod]); await x.c.revocar([SELLO('b')]);
    await x.c.mesas(3, { A: { 1: { i: [SELLO('a')], d: [SELLO('b'), SELLO('c')] } } }); await x.c.envios(3);
    await x.c.estado(3, { grupo: 'A', mesa: '1', sello: SELLO('a'), estado: 'descartado', motivo: 'Lo ha corregido la mesa de control' });
    await x.c.estado(3, { grupo: 'A', mesa: '1', sello: SELLO('a'), estado: 'aceptado', visto: 4 });
    await x.c.cerrarJornada(3, true); await x.c.cerrarJornada(3, false); await x.c.cerrarCampeonato(true); await x.c.avisos();
    const vistas = x.llamadas.map((l) => `${l.op.method} ${l.url.replace(BASE + '/v1/admin/t/' + T, '')}`);
    assert.deepStrictEqual(vistas, ['GET /codigos', 'POST /codigos', 'POST /codigos/revocar', 'PUT /j/3/mesas', 'GET /j/3/envios', 'POST /j/3/estado', 'POST /j/3/estado', 'POST /j/3/cierre', 'POST /j/3/cierre', 'POST /cierre', 'GET /avisos']);
    assert.deepStrictEqual(JSON.parse(x.llamadas[5].op.body), { grupo: 'A', mesa: '1', sello: SELLO('a'), estado: 'descartado', motivo: 'Lo ha corregido la mesa de control' }, 'descartar sin lo visto sale como antes');
    assert.deepStrictEqual(JSON.parse(x.llamadas[6].op.body), { grupo: 'A', mesa: '1', sello: SELLO('a'), estado: 'aceptado', visto: 4 }, 'aceptar manda lo que se vio');
    assert.deepStrictEqual(JSON.parse(x.llamadas[1].op.body), { codigos: [cod] });
    assert.deepStrictEqual(JSON.parse(x.llamadas[7].op.body), { cerrada: true }); assert.deepStrictEqual(JSON.parse(x.llamadas[8].op.body), { cerrada: false }); assert.deepStrictEqual(JSON.parse(x.llamadas[9].op.body), { cerrado: true });
    for (const l of x.llamadas) {
      assert.strictEqual(l.op.headers.Authorization, 'Bearer ' + TOK);
      assert.strictEqual(l.op.credentials, 'omit'); assert.strictEqual(l.op.cache, 'no-store'); assert.strictEqual(l.op.referrerPolicy, 'no-referrer'); assert(l.op.signal);
      assert.strictEqual(!!l.op.body, !!l.op.headers['Content-Type'], 'Content-Type solo con cuerpo');
      assert(!JSON.stringify(l).includes('cookie') && l.url.startsWith(BASE + '/v1/admin/t/' + T), l.url);
      assert(!l.url.includes(TOK), 'el token nunca va en la dirección');
    }
  });
  await ok('el token solo va a la dirección del intermediario: una base rara, un campeonato raro o un token raro no salen', async () => {
    for (const base of ['http://resultados.ejemplo.workers.dev', 'https://evil.example.com', BASE + '/', BASE + '/v1', 'https://resultados.ejemplo.workers.dev.evil.com', 'https://user@resultados.ejemplo.workers.dev', '', undefined]) {
      assert.throws(() => B.cliente({ base, t: T, token: () => TOK, alCaducar() {}, peticion: async () => { throw new Error('no debía llamar'); } }), /dirección/, String(base));
    }
    for (const t of ['../x', 'AB', 'a/b', 'sp x', '']) assert.throws(() => B.cliente({ base: BASE, t, token: () => TOK, alCaducar() {}, peticion: async () => {} }), /campeonato/, t);
    for (const tok of ['con espacios', 'línea\nnueva', 'x', 'x'.repeat(300)]) { const x = montar(undefined, { token: () => tok }); await assert.rejects(() => x.c.avisos(), (e) => e instanceof B.ErrorBuzon && /token/i.test(e.message)); assert.strictEqual(x.llamadas.length, 0, 'no sale nada'); }
  });
  await ok('sin token no sale ninguna petición', async () => { const x = montar(undefined, { token: () => null }); await assert.rejects(() => x.c.avisos(), (e) => e.estado === 0 && /token/i.test(e.message)); assert.strictEqual(x.llamadas.length, 0); });
  await ok('los datos de cada llamada se validan antes de salir (jornada, 200 códigos, motivo de 120, estado, «lista_cambiada», sellos)', async () => {
    const x = montar();
    const mal = async (f, re) => { await assert.rejects(f, (e) => e instanceof B.ErrorBuzon && re.test(e.message)); };
    await mal(() => x.c.envios(0), /jornada/); await mal(() => x.c.envios(100), /jornada/); await mal(() => x.c.envios(1.5), /jornada/);
    await mal(() => x.c.subirCodigos(Array.from({ length: 201 }, () => ({ codigo: 'AB1231', sello: SELLO('a') }))), /200/); await mal(() => x.c.subirCodigos([]), /códigos/);
    await mal(() => x.c.subirCodigos([{ codigo: 'AB1231', sello: 'corto' }]), /sello/);
    const e = { grupo: 'A', mesa: '1', sello: SELLO('a') };
    await mal(() => x.c.estado(1, { ...e, estado: 'otro' }), /estado/); await mal(() => x.c.estado(1, { ...e, estado: 'descartado', motivo: 'x'.repeat(121) }), /120/);
    await mal(() => x.c.estado(1, { ...e, estado: 'descartado', motivo: 'lista_cambiada' }), /motivo/); await mal(() => x.c.estado(1, { ...e, estado: 'aceptado', sello: 'corto' }), /sello/);
    await mal(() => x.c.estado(1, { ...e, estado: 'aceptado', grupo: 'a b', visto: 1 }), /grupo/);
    await mal(() => x.c.estado(1, { ...e, estado: 'aceptado' }), /versión se vio/);                              // aceptar sin decir qué se vio no sale
    for (const visto of ['3', -1, 1.5, null, 2e9, NaN]) await mal(() => x.c.estado(1, { ...e, estado: visto === null ? 'descartado' : 'aceptado', visto }), /vio/);
    await mal(() => x.c.revocar([]), /sellos/); await mal(() => x.c.revocar(Array.from({ length: 501 }, () => SELLO('a'))), /500/);
    await x.c.estado(1, { ...e, estado: 'descartado', motivo: 'x'.repeat(120) });
    assert.strictEqual(x.llamadas.length, 1, 'solo salió la buena');
    await x.c.estado(1, { ...e, estado: 'aceptado', visto: 0 }); assert.strictEqual(x.llamadas.length, 2, 'con lo visto, aceptar sale');
  });
  console.log('Lo que vuelve');
  await ok('un 401 borra el token (alCaducar) y lo dice; ningún otro error lo borra', async () => {
    const x = montar(() => r(401, { error: 'token_no_valido' }));
    await assert.rejects(() => x.c.avisos(), (e) => e.estado === 401 && e.error === 'token_no_valido' && /borrado de este navegador/.test(e.message) && /publicar\.html/.test(e.message));
    assert.strictEqual(x.caducado, 1);
    for (const [estado, error, re] of [[429, 'demasiados_intentos', /demasiados intentos/i], [503, 'error_interno', /ha fallado|no responde/i], [500, 'error_interno', /ha fallado|no responde/i], [404, 'no_encontrado', /no conoce|no existe/i], [409, 'jornada_cerrada', /cerrada/i], [403, 'origen_no_permitido', /origen/i], [422, 'peticion_invalida', /rechazado|no vale/i], [409, 'cambiado', /cambió su envío.*no se ha cambiado nada/i], [400, 'falta_visto', /versión antigua.*recarga/i]]) {
      const y = montar(() => r(estado, { error })); await assert.rejects(() => y.c.avisos(), (e) => e.estado === estado && e.error === error && re.test(e.message), `${estado} ${error}`); assert.strictEqual(y.caducado, 0, `${estado} no borra el token`);
    }
  });
  await ok('sin conexión, con un cuerpo que no es JSON o con un JSON raro: error claro y el token se queda', async () => {
    for (const falla of [() => new Error('red caída'), () => ({ status: 200, json: async () => { throw new Error('no json'); } }), () => r(200, null), () => r(200, [1])]) {
      const x = montar(falla); await assert.rejects(() => x.c.avisos(), (e) => e instanceof B.ErrorBuzon && e.estado === 0 && /conexión|no entiendo/i.test(e.message)); assert.strictEqual(x.caducado, 0);
    }
  });
  await ok('el cuerpo del error trae el código del Worker y los datos extra (version_vigente…) sin copiar nada más', async () => {
    const x = montar(() => r(409, { error: 'sello_con_codigo', mensaje: 'Ese sello ya tiene un código activo', extra: 1 }));
    await assert.rejects(() => x.c.subirCodigos([{ codigo: 'AB1231', sello: SELLO('a') }]), (e) => e.error === 'sello_con_codigo' && e.estado === 409 && e.datos && e.datos.extra === 1);
  });
  await ok('un plazo: si el intermediario no contesta, aborta', async () => {
    const x = { llamadas: [] };
    const c = B.cliente({ base: BASE, t: T, token: () => TOK, alCaducar() {}, plazo: 30, peticion: (url, op) => new Promise((res, rej) => { op.signal.addEventListener('abort', () => rej(new Error('abortada'))); }) });
    await assert.rejects(() => c.avisos(), (e) => e.estado === 0 && /conexión|no responde/i.test(e.message));
  });

  console.log(`\n${hechos} bien, ${fallos} mal.`);
  process.exit(fallos ? 1 : 0);
})();
