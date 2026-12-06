import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

describe('consulta pública por campeonato y jornada', () => {
  it('sin abrir: dice que no está abierta y no devuelve mesas; campeonato desconocido: 404', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.publico(2)).json).toEqual({ jornada: 'sin_abrir', mesas: [] });
    expect((await w.llamar('GET', '/v1/t/no-existe-este/j/1/publico')).status).toBe(404);
  });

  it('solo mesas provisionales o aceptadas, y de cada una solo esos envíos', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');       // mesa 1: provisional
    await w.enviar('P5', 'J|3-0', { mesa: '2' });                       // mesa 2: en revisión
    const pub = (await w.publico()).json;
    expect(pub.mesas.map((m) => m.mesa)).toEqual(['1']);
    const v = JSON.stringify(pub);
    expect(v).not.toContain('"revision"');
    expect(v).not.toContain(w.personas.P5.sello);
  });

  it('con la jornada cerrada sigue consultándose y lo dice', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');
    await w.admin('POST', '/j/1/cierre', { cerrada: true });
    const pub = (await w.publico()).json;
    expect(pub.jornada).toBe('cerrada'); expect(pub.mesas).toHaveLength(1);
  });

  it('no lleva ni nombres, ni códigos, ni horas, ni versiones', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');
    const t = (await w.publico()).texto;
    for (const p of Object.values(w.personas)) expect(t).not.toContain(p.codigo);
    expect(t).not.toMatch(/"hora"|"version"|CP-/);
  });

  it('se puede cachear unos segundos', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.publico()).cabeceras.get('Cache-Control')).toMatch(/max-age=\d+/);
    expect((await w.yo('P1')).cabeceras.get('Cache-Control')).toBe('no-store');
  });
});
