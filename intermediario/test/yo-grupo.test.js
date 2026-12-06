// Lo que la pantalla del jugador (resultado.html) necesita de /yo: en qué grupo, mesa y lado juega en cada jornada, y nada de otras personas.
import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

describe('/yo lleva el grupo de la mesa de cada jornada', () => {
  it('el grupo (A o B) sale de la lista de ESA jornada: el mismo jugador puede cambiar de A a B', async () => {
    const w = await mundo();
    for (const n of ['P1', 'P2', 'P3', 'P4']) await w.registrar(n);
    expect((await w.subirMesas(1, { A: { 1: { i: ['P1'], d: ['P2'] }, 2: { i: ['P3'], d: ['P4'] } } })).status).toBe(200);
    expect((await w.subirMesas(2, { A: { 1: { i: ['P2'], d: ['P3'] } }, B: { 1: { i: ['P1'], d: ['P4'] } } })).status).toBe(200);
    const visto = async (n, jornada) => { const r = await w.yo(n, { jornada }); return { status: r.status, grupo: r.json.grupo, mesa: r.json.mesa, lado: r.json.lado }; };
    expect(await visto('P1', 1)).toEqual({ status: 200, grupo: 'A', mesa: '1', lado: 'i' });
    expect(await visto('P1', 2)).toEqual({ status: 200, grupo: 'B', mesa: '1', lado: 'i' });
    expect(await visto('P4', 1)).toEqual({ status: 200, grupo: 'A', mesa: '2', lado: 'd' });
    expect(await visto('P4', 2)).toEqual({ status: 200, grupo: 'B', mesa: '1', lado: 'd' });
  });

  it('sin mesa en la jornada (o sin lista), grupo, mesa y lado son null', async () => {
    const w = await mundo(); await w.escenario();
    const sin = await w.registrar('P9');
    const r = await w.yo('P9'); expect(r.status).toBe(200);
    expect(r.json).toEqual({ jornada: 'abierta', sello: sin.sello, grupo: null, mesa: null, lado: null, envio: null });
    const otra = await w.yo('P1', { jornada: 7 });
    expect(otra.json).toMatchObject({ jornada: 'sin_abrir', grupo: null, mesa: null, lado: null, envio: null });
  });

  it('no lleva nada de otras personas: ni sus sellos ni lo que enviaron ni los nombres de su mesa', async () => {
    const w = await mundo(); await w.escenario();
    // Los otros envían ANTES que P1 (la contraria de su mesa, P3, y alguien de otra mesa, P5): si /yo cogiera «el primer envío de la mesa o de la jornada» (por ejemplo ordenando por hora), saldría el de ellos.
    await w.enviar('P3', 'J|2-0|600-500'); await w.enviar('P5', 'J|2-1|700-650', { mesa: '2' }); await w.enviar('P1', 'J|2-0|600-500');
    const r = await w.yo('P1');
    expect(Object.keys(r.json).sort()).toEqual(['envio', 'grupo', 'jornada', 'lado', 'mesa', 'sello']);
    expect(Object.keys(r.json.envio).sort()).toEqual(['estado', 'hora', 'marca', 'motivo', 'reclamacion', 'sobre', 'version']);
    expect(r.json.sello).toBe(w.personas.P1.sello);
    for (const otro of ['P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']) expect(r.texto).not.toContain(w.personas[otro].sello);
    expect(await w.abrir(r.json.envio.sobre, 1, 'A', '1', r.json.sello)).toBe('J|2-0|600-500');   // se abre con el sello de P1 (va en el AAD): el envío es el de P1 y no el de P3 ni el de P5
    // los que no han enviado no ven el de nadie: ni el de su compañero de pareja (P2), ni el de la pareja contraria (P4) ni el de otra mesa (P6)
    for (const n of ['P2', 'P4', 'P6']) { const x = await w.yo(n); expect(x.status).toBe(200); expect(x.json.envio, n).toBeNull(); expect(x.json.sello).toBe(w.personas[n].sello); }
    // y los que sí enviaron ven el suyo
    expect(await w.abrir((await w.yo('P3')).json.envio.sobre, 1, 'A', '1', w.personas.P3.sello)).toBe('J|2-0|600-500');
    expect(await w.abrir((await w.yo('P5')).json.envio.sobre, 1, 'A', '2', w.personas.P5.sello)).toBe('J|2-1|700-650');
  });
});
