import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

describe('clave inexistente, retirada de la lista o de otro campeonato: mismo mensaje y mismo trabajo', () => {
  async function preparar() {
    const w = await mundo(); await w.escenario();
    // P2 sale de la lista de entradas (su licencia ya no está en los datos).
    const retirada = w.personas.P2.clave;
    w.entradas.delete('P2'); expect((await w.subirEntradas()).status).toBe(200);
    // Una clave válida de otro campeonato (misma PEPPER, otro torneo).
    const ajena = await w.clave4('7777');
    expect((await w.admin('PUT', '/licencias', { entradas: [{ sello: await w.sello('PX'), clave: ajena, pareja: 1, puesto: 1 }] }, { torneo: 'otro-campeonato' })).status).toBe(200);
    return { w, retirada, ajena };
  }
  // Mismo «torneo» en la URL; solo cambia la clave. Cada caso desde una red distinta y limpia.
  async function caso(w, clave, red) {
    w.sql.length = 0;
    const r = await w.yo('P1', { clave, ip: w.ip(red) });
    return { status: r.status, texto: r.texto, sql: [...w.sql] };
  }

  it('las tres respuestas son idénticas, byte a byte', async () => {
    const { w, retirada, ajena } = await preparar();
    const r1 = await caso(w, w.mala, 11);
    const r2 = await caso(w, retirada, 12);
    const r3 = await caso(w, ajena, 13);
    for (const r of [r1, r2, r3]) { expect(r.status).toBe(401); expect(JSON.parse(r.texto)).toEqual({ error: 'licencia_no_valida', mensaje: 'Licencia no válida' }); }
    expect(r2.texto).toBe(r1.texto); expect(r3.texto).toBe(r1.texto);
    expect(r2.sql).toEqual(r1.sql); expect(r3.sql).toEqual(r1.sql);
  });

  it('una clave buena de este mismo mundo pero de otro campeonato tampoco entra, y hace el mismo trabajo', async () => {
    const w = await mundo(); await w.escenario();
    const otro = 'otro-campeonato-2', clave = await w.clave4('7777');
    expect((await w.admin('PUT', '/licencias', { entradas: [{ sello: await w.sello('PX'), clave, pareja: 1, puesto: 1 }] }, { torneo: otro })).status).toBe(200);
    const bueno = await w.llamar('POST', `/v1/t/${otro}/j/1/yo`, { cuerpo: { clave }, ip: w.ip(20) });
    expect(bueno.status).toBe(200);
    w.sql.length = 0;
    const ajeno = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { cuerpo: { clave }, ip: w.ip(21) });
    const sqlAjeno = [...w.sql]; w.sql.length = 0;
    const nada = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { cuerpo: { clave: w.mala }, ip: w.ip(22) });
    expect(ajeno.status).toBe(401); expect(ajeno.texto).toBe(nada.texto); expect(sqlAjeno).toEqual(w.sql);
  });

  it('también con el envío, no solo con «yo»: mismo mensaje con clave inexistente o retirada', async () => {
    const { w, retirada } = await preparar();
    const a = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo: await w.cuerpoEnvio('P1', 'J|3-1', { clave: w.mala }), ip: w.ip(31) });
    const b = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo: await w.cuerpoEnvio('P1', 'J|3-1', { clave: retirada }), ip: w.ip(32) });
    expect(a.status).toBe(401); expect(b.texto).toBe(a.texto);
  });

  it('un cuerpo mal formado no cuenta como intento y no da pistas', async () => {
    const w = await mundo(); await w.escenario();
    for (const cuerpo of [{}, { clave: 5 }, { clave: 'x'.repeat(40) }, { clave: w.mala, sello: 'corto' }, { clave: w.mala, otro: 1 }, []]) {
      const r = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { cuerpo, ip: w.ip(50) });
      expect(r.status).toBe(400);
    }
    expect((await w.filas('fallos'))).toHaveLength(0);
  });
});
