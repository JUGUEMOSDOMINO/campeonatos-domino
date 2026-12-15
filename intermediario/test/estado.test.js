import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

// GET /v1/admin/t/{t}/estado: lo que el panel necesita saber (creado, abierto, cerrado) sin ningún dato de persona.
describe('GET /estado', () => {
  it('sin crear: 200 con creado:false, abierto:false, cerrado:false y sin tocar nada', async () => {
    const w = await mundo();
    const r = await w.admin('GET', '/estado');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ creado: false, abierto: false, cerrado: false, jornadas: 0, jornadas_cerradas: 0, licencias: 0 });
    expect(await w.filas('torneos')).toHaveLength(0);                      // preguntar no crea el campeonato
  });

  it('creado, cerrado y reabierto con {cerrado:false}: el estado lo dice y reabrir quita el cierre (sin borrado a los 60 días)', async () => {
    const w = await mundo(); await w.escenario();
    let r = await w.admin('GET', '/estado');
    expect(r.json).toMatchObject({ creado: true, abierto: true, cerrado: false });
    expect(r.json.licencias).toBeGreaterThan(0);
    await w.admin('POST', '/cierre', { cerrado: true });
    r = await w.admin('GET', '/estado');
    expect(r.json).toMatchObject({ creado: true, abierto: false, cerrado: true });
    expect(r.json.jornadas_cerradas).toBe(r.json.jornadas);
    await w.admin('POST', '/cierre', { cerrado: false });
    r = await w.admin('GET', '/estado');
    expect(r.json).toMatchObject({ creado: true, abierto: true, cerrado: false });
    expect((await w.filas('torneos')).find((f) => f.id === w.torneo).cerrado_en).toBeNull();   // ya no hay fecha de borrado
  });

  it('no lleva sellos, claves ni nada de personas, y pide el token como el resto del panel', async () => {
    const w = await mundo(); await w.escenario();
    const r = await w.admin('GET', '/estado');
    expect(Object.keys(r.json).sort()).toEqual(['abierto', 'cerrado', 'creado', 'jornadas', 'jornadas_cerradas', 'licencias']);
    expect((await w.admin('GET', '/estado', undefined, { token: null })).status).toBe(401);
  });
});
