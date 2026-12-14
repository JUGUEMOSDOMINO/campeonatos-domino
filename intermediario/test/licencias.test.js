// Entrada por las cuatro últimas cifras de la licencia (todo inventado): lista de entradas, coincidencias, fallos, un solo envío por persona y delegación.
import { LIMITES as L } from '../src/limites.js';
import { describe, it, expect } from 'vitest';
import { mundo, azarTexto, HORA, DIA } from './ayuda.js';

const J = '/v1/t/';
const R = '2-0|600-450';
const resultado = (a = 300, b = 200) => `J|2-0|${a}-${b}`;

describe('lista de entradas (PUT /licencias)', () => {
  it('pide token, sustituye la lista entera y no guarda nada en claro', async () => {
    const w = await mundo();
    expect((await w.admin('PUT', '/licencias', { entradas: [] }, { token: null })).status).toBe(401);
    await w.registrar('P1', { cuatro: '4321' }); await w.registrar('P2', { cuatro: '0007' });
    const r = await w.admin('GET', '/licencias');
    expect(r.json.entradas.map((x) => x.sello).sort()).toEqual([w.personas.P1.sello, w.personas.P2.sello].sort());
    w.entradas.delete('P2');
    expect((await w.subirEntradas()).json.registradas).toBe(1);
    expect((await w.admin('GET', '/licencias')).json.entradas).toHaveLength(1);
    const v = await w.volcado();
    for (const x of ['4321', '0007', w.personas.P1.clave, JSON.stringify(w.kEnv)]) expect(v).not.toContain(x);
    expect(w.sql.join('\n')).not.toMatch(/4321/);
  });
  it('rechaza lo mal formado y repetido', async () => {
    const w = await mundo();
    const s = await w.sello('P1'), clave = await w.clave4('1111');
    const malas = [{}, { entradas: 'x' }, { entradas: [{ sello: s, clave, pareja: 1, puesto: 3 }] }, { entradas: [{ sello: s, clave, pareja: 0, puesto: 1 }] },
      { entradas: [{ sello: s, clave: 'corta', pareja: 1, puesto: 1 }] }, { entradas: [{ sello: s, clave, pareja: 1, puesto: 1 }, { sello: s, clave, pareja: 2, puesto: 1 }] },
      { entradas: [{ sello: s, clave, pareja: 1, puesto: 1, nombre: 'Ana' }] }];
    for (const b of malas) { const st = (await w.admin('PUT', '/licencias', b)).status; expect(st === 400 || st === 422).toBe(true); }
    expect((await w.admin('GET', '/licencias')).json.entradas).toHaveLength(0);
  });
  it('las rutas de códigos ya no existen', async () => {
    const w = await mundo();
    for (const [m, r] of [['POST', '/codigos'], ['GET', '/codigos'], ['POST', '/codigos/revocar']]) expect((await w.admin(m, r, m === 'GET' ? undefined : {})).status).toBe(404);
  });
});

describe('entrar con las cuatro cifras', () => {
  it('una coincidencia entra directamente; sin coincidencia es 401 y cuenta como fallo', async () => {
    const w = await w0();
    const r = await w.yo('P1');
    expect(r.status).toBe(200); expect(r.json.sello).toBe(w.personas.P1.sello); expect(r.json.grupo).toBe('A'); expect(r.json.mesa).toBe('1');
    expect((await w.filas('fallos')).length).toBe(0);
    const mal = await w.yo('P1', { clave: await w.claveAjena() });
    expect(mal.status).toBe(401); expect(mal.json.error).toBe('licencia_no_valida');
    expect((await w.filas('fallos')).length).toBe(1);
  });
  it('varias coincidencias: pregunta quién eres, sin contar fallo, y con el sello entra', async () => {
    const w = await mundo();
    await w.registrar('P1', { cuatro: '5555', pareja: 3, puesto: 1 }); await w.registrar('P3', { cuatro: '5555', pareja: 9, puesto: 2 }); await w.registrar('P2', { cuatro: '5555', pareja: 3, puesto: 2 });
    await w.subirMesas(1, { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] } } });
    const r = await w.yo('P1');
    expect(r.status).toBe(200); expect(r.json.sello).toBeUndefined();
    expect(r.json.eleccion.map((x) => [x.pareja, x.puesto, x.grupo, x.mesa]).sort()).toEqual([[3, 1, 'A', '1'], [3, 2, 'A', '1'], [9, 2, 'A', '1']]);
    expect(Object.keys(r.json.eleccion[0]).sort()).toEqual(['grupo', 'mesa', 'pareja', 'puesto', 'sello']);
    expect((await w.filas('fallos')).length).toBe(0);
    const e = await w.yo('P3', { elegir: true });
    expect(e.json.sello).toBe(w.personas.P3.sello);
    expect((await w.filas('fallos')).length).toBe(0);
  });
  it('un sello que no es de esa clave es un fallo; sin elegir, un envío se rechaza sin contar fallo', async () => {
    const w = await mundo();
    await w.registrar('P1', { cuatro: '5555' }); await w.registrar('P2', { cuatro: '5555' }); await w.registrar('P3', { cuatro: '1234' });
    await w.subirMesas(1, { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] } } });
    const otro = await w.yo('P1', { elegir: w.personas.P3.sello });
    expect(otro.status).toBe(401); expect((await w.filas('fallos')).length).toBe(1);
    const sin = await w.enviar('P1', resultado());
    expect(sin.status).toBe(409); expect(sin.json.error).toBe('elegir_persona'); expect((await w.filas('fallos')).length).toBe(1);
    expect((await w.enviar('P1', resultado(), { elegir: true })).status).toBe(200);
  });
  it('los topes de red: fallosHora fallos por red y hora', async () => {
    const w = await w0();
    const clave = await w.claveAjena();
    for (let i = 0; i < L.fallosHora; i++) expect((await w.yo('P1', { clave })).status).toBe(401);
    expect((await w.yo('P1', { clave })).status).toBe(429);
    expect((await w.yo('P1')).status).toBe(429);          // ni con la buena: el tope no dice nada de la clave
    w.reloj.avanzar(HORA + 1);
    expect((await w.yo('P1')).status).toBe(200);
  });
});

describe('un solo envío por persona', () => {
  it('no se corrige: el segundo envío es 409 ya_enviado, también si el árbitro lo descartó', async () => {
    const w = await w0();
    expect((await w.enviar('P1', resultado())).status).toBe(200);
    const otra = await w.enviar('P1', resultado(310, 200), { version: 1 });
    expect(otra.status).toBe(409); expect(otra.json.error).toBe('ya_enviado');
    expect((await w.decidir('P1', 'descartado', { motivo: 'no cuadra' })).status).toBe(200);
    const d = await w.enviar('P1', resultado(), { version: 2 });
    expect(d.status).toBe(409); expect(d.json.error).toBe('ya_enviado');
    expect((await w.filas('reclamaciones')).length).toBe(0);
  });
  it('si la Mesa descarta con el motivo «suplantado», esa persona SÍ puede volver a enviar en esa mesa; con otro motivo, no', async () => {
    const w = await w0();
    await w.enviar('P1', resultado(310, 100));                                          // alguien envió en nombre de P1
    expect((await w.decidir('P1', 'descartado', { motivo: 'suplantado' })).status).toBe(200);
    const r = await w.enviar('P1', resultado(), { version: await w.versionEnPanel('P1') });
    expect(r.status).toBe(200);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'revision', motivo: 'falta_pareja' });
    const otra = await w.enviar('P1', resultado(320, 100), { version: r.json.version });
    expect(otra.status).toBe(409); expect(otra.json.error).toBe('ya_enviado');         // ya no: lo que vale es el nuevo
    // Cualquier otro motivo (también uno parecido) sigue sin dejar reenviar.
    for (const [n, motivo] of [['P3', 'Suplantado'], ['P4', 'suplantado '], ['P5', 'suplantadoX'], ['P6', 'no cuadra']]) {
      await w.enviar(n, resultado(), { mesa: n === 'P3' || n === 'P4' ? '1' : '2' });
      expect((await w.decidir(n, 'descartado', { motivo }, { mesa: n === 'P3' || n === 'P4' ? '1' : '2' })).status).toBe(200);
      const x = await w.enviar(n, resultado(), { version: await w.versionEnPanel(n, { mesa: n === 'P3' || n === 'P4' ? '1' : '2' }), mesa: n === 'P3' || n === 'P4' ? '1' : '2' });
      expect(x.status, motivo).toBe(409); expect(x.json.error).toBe('ya_enviado');
    }
  });
  it('si la mesa desaparece de la lista, su envío descartado por el servidor sí se puede sustituir', async () => {
    const w = await w0();
    await w.enviar('P1', resultado());
    await w.subirMesas(1, { A: { 7: { i: ['P2'], d: ['P4'] } } });                   // P1 sale de la lista: su envío queda descartado «lista_cambiada»
    await w.subirMesas(1, { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] } } });        // y vuelve
    const r = await w.enviar('P1', resultado(320, 100), { version: (await w.versionEnPanel('P1')) });
    expect(r.status).toBe(200);
  });
  it('tope de 10 envíos al día por persona', async () => {
    const w = await mundo();
    await w.registrar('P1'); await w.registrar('P2');
    for (let r = 1; r <= 11; r++) await w.subirMesas(r, { A: { 1: { i: ['P1'], d: ['P2'] } } });
    for (let r = 1; r <= 10; r++) expect((await w.enviar('P1', resultado(), { jornada: r, version: 0 })).status).toBe(200);
    const x = await w.enviar('P1', resultado(), { jornada: 11, version: 0 });
    expect(x.status).toBe(429); expect(x.json.error).toBe('limite_diario');
    w.reloj.avanzar(DIA + 1);
    expect((await w.enviar('P1', resultado(), { jornada: 11, version: 0 })).status).toBe(200);
  });
});

describe('estado según quién envía', () => {
  const dos = async (a, b, oa = {}, ob = {}, ra = resultado(), rb = resultado()) => {
    const w = await w0();
    await w.enviar(a, ra, oa); const r = await w.enviar(b, rb, ob);
    return { w, estado: async (n) => (await w.estadoDe(n)) , r };
  };
  it('uno de cada pareja y la misma marca: provisional', async () => {
    const { estado } = await dos('P1', 'P3');
    expect(await estado('P1')).toEqual({ estado: 'provisional', motivo: null });
  });
  it('dos de la misma pareja sin delegación: revisión, misma_pareja', async () => {
    const { estado } = await dos('P1', 'P2');
    expect(await estado('P1')).toEqual({ estado: 'revision', motivo: 'misma_pareja' });
  });
  it('dos de la misma pareja, solo uno delegado: sigue en revisión', async () => {
    const { estado } = await dos('P1', 'P2', { delegado: true });
    expect(await estado('P2')).toEqual({ estado: 'revision', motivo: 'misma_pareja' });
  });
  it('dos de la misma pareja, los dos delegados: NO son provisionales, quedan en revisión «delegado» y /publico no los muestra hasta que la Mesa acepta', async () => {
    const { w, estado } = await dos('P1', 'P2', { delegado: true }, { delegado: true });
    expect(await estado('P1')).toEqual({ estado: 'revision', motivo: 'delegado' });
    expect(await estado('P2')).toEqual({ estado: 'revision', motivo: 'delegado' });
    expect((await w.publico(1)).json.mesas).toHaveLength(0);
    for (const n of ['P1', 'P2']) expect((await w.decidir(n, 'aceptado')).status).toBe(200);
    expect((await w.publico(1)).json.mesas).toHaveLength(1);
  });
  it('dos delegados del mismo lado y uno del otro lado con la misma marca: los dos lados que coinciden valen, el delegado extra no cambia nada', async () => {
    const w = await w0();
    await w.enviar('P1', resultado(), { delegado: true }); await w.enviar('P2', resultado(), { delegado: true }); await w.enviar('P3', resultado());
    expect((await w.estadoDe('P3')).estado).toBe('provisional');
    expect((await w.publico(1)).json.mesas).toHaveLength(1);
  });
  it('dos delegados del mismo lado con marcas distintas: discrepancia, no «delegado»', async () => {
    const { estado } = await dos('P1', 'P2', { delegado: true }, { delegado: true }, resultado(), resultado(310, 100));
    expect(await estado('P1')).toEqual({ estado: 'revision', motivo: 'discrepancia' });
  });
  it('tres envíos: valen los dos que coinciden y el que no, queda en discrepancia', async () => {
    const w = await w0();
    await w.enviar('P1', resultado()); await w.enviar('P3', resultado()); await w.enviar('P4', resultado(350, 100));
    expect(await w.estadoDe('P1')).toEqual({ estado: 'provisional', motivo: null });
    expect(await w.estadoDe('P3')).toEqual({ estado: 'provisional', motivo: null });
    expect(await w.estadoDe('P4')).toEqual({ estado: 'revision', motivo: 'discrepancia' });
  });
  it('dos grupos que coinciden con marcas distintas: todo en discrepancia', async () => {
    const w = await w0();
    await w.enviar('P1', resultado()); await w.enviar('P3', resultado()); await w.enviar('P2', resultado(350, 100)); await w.enviar('P4', resultado(350, 100));
    for (const n of ['P1', 'P2', 'P3', 'P4']) expect(await w.estadoDe(n)).toEqual({ estado: 'revision', motivo: 'discrepancia' });
  });
  it('la casilla de delegación es un booleano', async () => {
    const w = await w0();
    const r = await w.llamar('POST', `${J}${w.torneo}/j/1/envio`, { cuerpo: { ...(await w.cuerpoEnvio('P1', resultado())), delegado: 'si' } });
    expect(r.status).toBe(400);
  });
  it('el panel ve la casilla en cada envío', async () => {
    const w = await w0();
    await w.enviar('P1', resultado(), { delegado: true }); await w.enviar('P3', resultado());
    const e = (await w.admin('GET', '/j/1/envios')).json.envios;
    expect(e.find((x) => x.sello === w.personas.P1.sello).delegado).toBe(1);
    expect(e.find((x) => x.sello === w.personas.P3.sello).delegado).toBe(0);
  });
});

async function w0() { const w = await mundo(); return w.escenario(); }
