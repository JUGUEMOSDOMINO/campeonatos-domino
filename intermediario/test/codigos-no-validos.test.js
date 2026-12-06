import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';
import { nuevo } from '../src/codigo.js';

describe('código inexistente, revocado o de otro campeonato: mismo mensaje y mismo trabajo', () => {
  async function preparar() {
    const w = await mundo(); await w.escenario();
    // P2 con código revocado.
    const revocado = w.personas.P2.codigo;
    expect((await w.admin('POST', '/codigos/revocar', { sellos: [w.personas.P2.sello] })).status).toBe(200);
    // Un código válido de otro campeonato (misma PEPPER, otro torneo).
    const ajeno = nuevo();
    expect((await w.admin('POST', '/codigos', { codigos: [{ codigo: ajeno, sello: await w.sello('PX') }] }, { torneo: 'otro-campeonato' })).status).toBe(200);
    return { w, revocado, ajeno };
  }
  // Mismo «torneo» en la URL; solo cambia el código. Cada caso desde una red distinta y limpia.
  async function caso(w, codigo, red) {
    w.sql.length = 0;
    const r = await w.yo('P1', { codigo, ip: w.ip(red) });
    return { status: r.status, texto: r.texto, sql: [...w.sql] };
  }

  it('las tres respuestas son idénticas, byte a byte', async () => {
    const { w, revocado, ajeno } = await preparar();
    const inexistente = nuevo();
    const r1 = await caso(w, inexistente, 11);
    const r2 = await caso(w, revocado, 12);
    const r3 = await caso(w, ajeno, 13);
    for (const r of [r1, r2, r3]) { expect(r.status).toBe(401); expect(JSON.parse(r.texto)).toEqual({ error: 'codigo_no_valido', mensaje: 'Código no válido' }); }
    expect(r2.texto).toBe(r1.texto); expect(r3.texto).toBe(r1.texto);
    expect(r2.sql).toEqual(r1.sql); expect(r3.sql).toEqual(r1.sql);
  });

  it('un código bueno de este mismo mundo pero de otro campeonato tampoco entra, y hace el mismo trabajo', async () => {
    const w = await mundo(); await w.escenario();
    // Mismo mundo (misma PEPPER) con un segundo campeonato.
    const otro = 'otro-campeonato-2';
    const codigo = nuevo();
    expect((await w.admin('POST', '/codigos', { codigos: [{ codigo, sello: await w.sello('PX') }] }, { torneo: otro })).status).toBe(200);
    const bueno = await w.llamar('POST', `/v1/t/${otro}/j/1/yo`, { cuerpo: { codigo }, ip: w.ip(20) });
    expect(bueno.status).toBe(200);
    w.sql.length = 0;
    const ajeno = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { cuerpo: { codigo }, ip: w.ip(21) });
    const sqlAjeno = [...w.sql]; w.sql.length = 0;
    const nada = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { cuerpo: { codigo: nuevo() }, ip: w.ip(22) });
    expect(ajeno.status).toBe(401); expect(ajeno.texto).toBe(nada.texto); expect(sqlAjeno).toEqual(w.sql);
  });

  it('también con el envío, no solo con «yo»: mismo mensaje con código inexistente o revocado', async () => {
    const { w, revocado } = await preparar();
    const a = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo: await w.cuerpoEnvio('P1', 'J|3-1', { codigo: nuevo() }), ip: w.ip(31) });
    const b = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo: await w.cuerpoEnvio('P1', 'J|3-1', { codigo: revocado }), ip: w.ip(32) });
    expect(a.status).toBe(401); expect(b.texto).toBe(a.texto);
  });

  it('el código revocado sigue sin valer aunque se escriba con minúsculas, guiones o espacios', async () => {
    const { w, revocado } = await preparar();
    const raro = `${revocado.slice(0, 2).toLowerCase()} - ${revocado.slice(2)}`;
    expect((await w.yo('P2', { codigo: raro, ip: w.ip(41) })).status).toBe(401);
  });

  it('el mismo código en claro vale con minúsculas y guiones cuando está activo', async () => {
    const w = await mundo(); await w.escenario();
    const c = w.personas.P1.codigo;
    expect((await w.yo('P1', { codigo: `${c.slice(0, 2).toLowerCase()}-${c.slice(2)}`, ip: w.ip(42) })).status).toBe(200);
  });

  it('un cuerpo mal formado no cuenta como intento de código y no da pistas', async () => {
    const w = await mundo(); await w.escenario();
    for (const cuerpo of [{}, { codigo: 5 }, { codigo: 'x'.repeat(40) }, []]) {
      const r = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { cuerpo, ip: w.ip(50) });
      expect(r.status).toBe(400);
    }
    expect((await w.filas('fallos'))).toHaveLength(0);
  });
});
