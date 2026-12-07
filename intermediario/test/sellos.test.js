// GET /v1/admin/t/{t}/codigos: los sellos con código ACTIVO. Sin huellas ni nada que permita deducir un código. Todo inventado.
import { describe, it, expect } from 'vitest';
import { mundo, azarTexto, HORA, MIN } from './ayuda.js';

const sellosDe = (r) => r.json.sellos.map((s) => s.sello);

describe('lista de sellos con código activo', () => {
  it('devuelve solo los sellos activos, cada uno con su hora de creación, y nada más', async () => {
    const w = await mundo();
    await w.registrar('P1'); w.reloj.avanzar(MIN);
    await w.registrar('P2'); w.reloj.avanzar(MIN);
    await w.registrar('P3');
    const r = await w.admin('GET', '/codigos');
    expect(r.status).toBe(200);
    expect(Object.keys(r.json)).toEqual(['sellos']);
    expect(r.json.sellos).toHaveLength(3);
    for (const s of r.json.sellos) expect(Object.keys(s).sort()).toEqual(['creado', 'sello']);
    expect(r.json.sellos.map((s) => s.sello).sort()).toEqual([w.personas.P1.sello, w.personas.P2.sello, w.personas.P3.sello].sort());
    expect(r.json.sellos.find((s) => s.sello === w.personas.P2.sello).creado).toBe(w.reloj.t - MIN);
    expect(r.cabeceras.get('Cache-Control')).toBe('no-store');
  });

  it('un torneo sin códigos (o que no existe) devuelve la lista vacía, no un error', async () => {
    const w = await mundo();
    const vacio = await w.admin('GET', '/codigos');
    expect(vacio.status).toBe(200);
    expect(vacio.json).toEqual({ sellos: [] });
    expect((await w.admin('GET', '/codigos', undefined, { torneo: 'otro-campeonato-sin-nada' })).json).toEqual({ sellos: [] });
  });

  it('un código revocado no sale como activo', async () => {
    const w = await mundo();
    for (const n of ['P1', 'P2', 'P3']) await w.registrar(n);
    expect((await w.admin('POST', '/codigos/revocar', { sellos: [w.personas.P2.sello] })).json.revocados).toBe(1);
    const r = await w.admin('GET', '/codigos');
    expect(sellosDe(r).sort()).toEqual([w.personas.P1.sello, w.personas.P3.sello].sort());
    expect(sellosDe(r)).not.toContain(w.personas.P2.sello);
  });

  it('un código regenerado sale una sola vez, con la hora del nuevo, y el viejo no cuenta', async () => {
    const w = await mundo();
    await w.registrar('P1'); await w.registrar('P2');
    const antes = (await w.admin('GET', '/codigos')).json.sellos.find((s) => s.sello === w.personas.P1.sello).creado;
    w.reloj.avanzar(HORA);
    await w.registrar('P1', { regenerar: true });
    const r = await w.admin('GET', '/codigos');
    const de1 = r.json.sellos.filter((s) => s.sello === w.personas.P1.sello);
    expect(r.json.sellos).toHaveLength(2);
    expect(de1).toHaveLength(1);
    expect(de1[0].creado).toBe(antes + HORA);
    expect((await w.filas('codigos')).filter((c) => c.sello === w.personas.P1.sello)).toHaveLength(2);   // el viejo sigue guardado, revocado
  });

  it('un sello que se revoca y se vuelve a registrar sin regenerar tampoco sale dos veces', async () => {
    const w = await mundo();
    await w.registrar('P1');
    await w.admin('POST', '/codigos/revocar', { sellos: [w.personas.P1.sello] });
    expect(sellosDe(await w.admin('GET', '/codigos'))).toEqual([]);
    await w.registrar('P1');
    expect(sellosDe(await w.admin('GET', '/codigos'))).toEqual([w.personas.P1.sello]);
  });

  it('no sale nada de otro campeonato', async () => {
    const w = await mundo();
    await w.registrar('P1');
    const otro = 'otro-campeonato-' + azarTexto(3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const ajeno = azarTexto(16);
    const r = await w.admin('POST', '/codigos', { codigos: [{ codigo: w.codigoAjeno(), sello: ajeno }] }, { torneo: otro });
    expect(r.status).toBe(200);
    expect(sellosDe(await w.admin('GET', '/codigos'))).toEqual([w.personas.P1.sello]);
    expect(sellosDe(await w.admin('GET', '/codigos', undefined, { torneo: otro }))).toEqual([ajeno]);
  });

  it('no se filtra ninguna huella, ningún código ni el PEPPER, ni en el cuerpo ni en las cabeceras', async () => {
    const w = await mundo();
    for (const n of ['P1', 'P2', 'P3', 'P4']) await w.registrar(n);
    await w.registrar('P4', { regenerar: true });
    await w.admin('POST', '/codigos/revocar', { sellos: [w.personas.P2.sello] });
    const r = await w.admin('GET', '/codigos');
    const todo = r.texto + JSON.stringify([...r.cabeceras]);
    const filas = await w.filas('codigos');
    expect(filas.length).toBe(5);
    for (const f of filas) expect(todo).not.toContain(f.huella);              // ni las de los activos ni las de los revocados
    for (const p of Object.values(w.personas)) expect(todo).not.toContain(p.codigo);
    expect(todo).not.toContain(w.pepper);
    expect(todo).not.toContain(w.token);
    expect(todo).not.toMatch(/huella|codigo|estado|activo|revocado/i);        // ni siquiera los nombres de lo que guarda el servidor
    expect(r.json.sellos.every((s) => /^[A-Za-z0-9_-]{22}$/.test(s.sello) && Number.isInteger(s.creado))).toBe(true);
  });

  it('ni con token malo ni sin token: 401 token_no_valido, siempre lo mismo, y sin lista', async () => {
    const w = await mundo();
    await w.registrar('P1');
    const a = await w.admin('GET', '/codigos', undefined, { token: azarTexto(32), ip: w.ip(1) });
    const b = await w.admin('GET', '/codigos', undefined, { token: null, ip: w.ip(2) });
    const c = await w.admin('GET', '/codigos', undefined, { token: w.token + 'x', ip: w.ip(3) });
    for (const r of [a, b, c]) { expect(r.status).toBe(401); expect(r.json.error).toBe('token_no_valido'); expect(r.texto).not.toContain(w.personas.P1.sello); }
    expect(new Set([a.texto, b.texto, c.texto]).size).toBe(1);
  });

  it('los fallos de token en esta ruta cuentan como los del resto del panel: 10 en una hora bloquean la red', async () => {
    const w = await mundo();
    await w.registrar('P1');
    for (let i = 0; i < 10; i++) expect((await w.admin('GET', '/codigos', undefined, { token: azarTexto(32), ip: w.ip(9) })).status).toBe(401);
    const r = await w.admin('GET', '/codigos', undefined, { ip: w.ip(9) });          // con el token bueno, pero desde la red bloqueada
    expect(r.status).toBe(429);
    expect(r.texto).not.toContain(w.personas.P1.sello);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(9) })).status).toBe(429);   // y el resto del panel, también
    expect((await w.admin('GET', '/codigos', undefined, { ip: w.ip(10) })).status).toBe(200); // otra red, no
  });

  it('los fallos de token no entran en la bolsa de fallos de códigos de los jugadores', async () => {
    const w = await mundo();
    await w.registrar('P1');
    await w.admin('GET', '/codigos', undefined, { token: azarTexto(32), ip: w.ip(1) });
    expect((await w.filas('fallos')).every((f) => f.torneo === '')).toBe(true);
  });

  it('otros métodos en la misma ruta siguen sin existir: 405', async () => {
    const w = await mundo();
    expect((await w.admin('DELETE', '/codigos')).status).toBe(405);
    expect((await w.admin('PUT', '/codigos', {})).status).toBe(405);
  });
});
