// GET /v1/admin/t/{t}/licencias: los sellos con entrada registrada. Sin huellas ni nada que permita deducir las cuatro cifras de nadie. Todo inventado.
import { describe, it, expect } from 'vitest';
import { mundo, azarTexto, MIN } from './ayuda.js';
import { LIMITES } from '../src/limites.js';

const sellosDe = (r) => r.json.entradas.map((s) => s.sello);

describe('lista de sellos con entrada', () => {
  it('devuelve cada sello con su hora de registro, y nada más', async () => {
    const w = await mundo();
    await w.registrar('P1'); w.reloj.avanzar(MIN);
    await w.registrar('P2'); w.reloj.avanzar(MIN);
    await w.registrar('P3');
    const r = await w.admin('GET', '/licencias');
    expect(r.status).toBe(200);
    expect(Object.keys(r.json)).toEqual(['entradas']);
    expect(r.json.entradas).toHaveLength(3);
    for (const s of r.json.entradas) expect(Object.keys(s).sort()).toEqual(['creado', 'sello']);
    expect(sellosDe(r).sort()).toEqual([w.personas.P1.sello, w.personas.P2.sello, w.personas.P3.sello].sort());
    expect(r.cabeceras.get('Cache-Control')).toBe('no-store');
  });

  it('un campeonato sin entradas (o que no existe) devuelve la lista vacía, no un error', async () => {
    const w = await mundo();
    expect((await w.admin('GET', '/licencias')).json).toEqual({ entradas: [] });
    expect((await w.admin('GET', '/licencias', undefined, { torneo: 'otro-campeonato-sin-nada' })).json).toEqual({ entradas: [] });
  });

  it('quien no está en la lista nueva deja de poder entrar y de salir en ella', async () => {
    const w = await mundo(); await w.escenario();
    w.entradas.delete('P2'); await w.subirEntradas();
    expect(sellosDe(await w.admin('GET', '/licencias'))).not.toContain(w.personas.P2.sello);
    expect((await w.yo('P2')).status).toBe(401);
    expect((await w.yo('P1')).status).toBe(200);
  });

  it('subir la lista otra vez con los mismos datos no cambia a quién deja entrar', async () => {
    const w = await mundo(); await w.escenario();
    await w.subirEntradas(); await w.subirEntradas();
    for (const n of ['P1', 'P4', 'P8']) expect((await w.yo(n)).status).toBe(200);
  });

  it('no sale nada de otro campeonato', async () => {
    const w = await mundo();
    await w.registrar('P1');
    const otro = 'otro-campeonato-' + azarTexto(3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const ajeno = azarTexto(16);
    const r = await w.admin('PUT', '/licencias', { entradas: [{ sello: ajeno, clave: w.mala, pareja: 1, puesto: 1 }] }, { torneo: otro });
    expect(r.status).toBe(200);
    expect(sellosDe(await w.admin('GET', '/licencias'))).toEqual([w.personas.P1.sello]);
    expect(sellosDe(await w.admin('GET', '/licencias', undefined, { torneo: otro }))).toEqual([ajeno]);
    expect((await w.yo('P1', { clave: w.mala })).status).toBe(401);       // una clave de otro campeonato no abre este
  });

  it('no se filtra ninguna huella, ninguna clave ni el PEPPER, ni en el cuerpo ni en las cabeceras', async () => {
    const w = await mundo();
    for (const n of ['P1', 'P2', 'P3', 'P4']) await w.registrar(n);
    const r = await w.admin('GET', '/licencias');
    const todo = r.texto + JSON.stringify([...r.cabeceras]);
    const filas = await w.filas('entradas');
    expect(filas.length).toBe(4);
    for (const f of filas) expect(todo).not.toContain(f.huella);
    for (const p of Object.values(w.personas)) { expect(todo).not.toContain(p.clave); expect(todo).not.toContain(p.cuatro); }
    expect(todo).not.toContain(w.pepper);
    expect(todo).not.toContain(w.token);
    expect(todo).not.toMatch(/huella|clave|pareja|puesto/i);
    expect(r.json.entradas.every((s) => /^[A-Za-z0-9_-]{22}$/.test(s.sello) && Number.isInteger(s.creado))).toBe(true);
  });

  it('en la base no queda ni la clave ni las cuatro cifras: solo su huella con el PEPPER', async () => {
    const w = await mundo();
    await w.registrar('P1', { cuatro: '2468' });
    const v = await w.volcado();
    expect(v).not.toContain(w.personas.P1.clave); expect(v).not.toContain('2468');
    expect((await w.filas('entradas'))[0].huella).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('ni con token malo ni sin token: 401 token_no_valido, siempre lo mismo, y sin lista', async () => {
    const w = await mundo();
    await w.registrar('P1');
    const a = await w.admin('GET', '/licencias', undefined, { token: azarTexto(32), ip: w.ip(1) });
    const b = await w.admin('GET', '/licencias', undefined, { token: null, ip: w.ip(2) });
    const c = await w.admin('GET', '/licencias', undefined, { token: w.token + 'x', ip: w.ip(3) });
    for (const r of [a, b, c]) { expect(r.status).toBe(401); expect(r.json.error).toBe('token_no_valido'); expect(r.texto).not.toContain(w.personas.P1.sello); }
    expect(new Set([a.texto, b.texto, c.texto]).size).toBe(1);
  });

  it(`los fallos de token cuentan como los del resto del panel: ${LIMITES.adminFallosHora} en una hora bloquean la red`, async () => {
    const w = await mundo();
    await w.registrar('P1');
    for (let i = 0; i < LIMITES.adminFallosHora; i++) expect((await w.admin('GET', '/licencias', undefined, { token: azarTexto(32), ip: w.ip(9) })).status).toBe(401);
    const r = await w.admin('GET', '/licencias', undefined, { ip: w.ip(9) });          // con el token bueno, pero desde la red bloqueada
    expect(r.status).toBe(429);
    expect(r.texto).not.toContain(w.personas.P1.sello);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(9) })).status).toBe(429);   // y el resto del panel, también
    expect((await w.admin('GET', '/licencias', undefined, { ip: w.ip(10) })).status).toBe(200); // otra red, no
  });

  it('los fallos de token no entran en la bolsa de fallos de entrada de los jugadores', async () => {
    const w = await mundo();
    await w.registrar('P1');
    await w.admin('GET', '/licencias', undefined, { token: azarTexto(32), ip: w.ip(1) });
    expect((await w.filas('fallos')).every((f) => f.torneo === '')).toBe(true);
  });

  it('otros métodos en la misma ruta siguen sin existir: 405', async () => {
    const w = await mundo();
    expect((await w.admin('DELETE', '/licencias')).status).toBe(405);
    expect((await w.admin('POST', '/licencias', {})).status).toBe(405);
  });
});
