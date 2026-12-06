// Petición #19, puntos B y C: lo oficial no se toca con la lista de mesas, y el panel no puede usar el motivo que solo pone el servidor.
import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

const R1 = 'J|3-1|180-120', R2 = 'J|3-2|180-150';
const ORIGINAL = { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } };
const CAMBIADA = { A: { 1: { i: ['P2'], d: ['P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } }, B: { 1: { i: ['P1'], d: ['P3'] } } };   // P1 y P3 se van a la mesa B1
const cambiar = (w, nombre, estado, extra = {}, mesa = '1') => w.admin('POST', '/j/1/estado', { grupo: 'A', mesa, sello: w.personas[nombre].sello, estado, ...extra });
const oficial = async (w) => {
  await w.enviar('P1', R1); await w.enviar('P3', R1);
  await cambiar(w, 'P1', 'aceptado'); await cambiar(w, 'P3', 'aceptado');
  return { envios: (await w.admin('GET', '/j/1/envios')).json.envios, publico: (await w.publico()).json };
};
const lectura = async (w) => ({ envios: (await w.admin('GET', '/j/1/envios')).json.envios, publico: (await w.publico()).json });

describe('B: cambiar la lista de mesas nunca toca los envíos aceptados', () => {
  it('aceptado → lista cambiada → lista restaurada → envío nuevo = reclamación, y lo aceptado queda intacto', async () => {
    const w = await mundo(); await w.escenario();
    const antes = await oficial(w);
    expect((await w.subirMesas(1, CAMBIADA)).status).toBe(200);
    expect(await lectura(w)).toEqual(antes);                         // ni estado, ni motivo, ni versión, ni lado
    expect((await w.subirMesas(1, ORIGINAL)).status).toBe(200);
    expect(await lectura(w)).toEqual(antes);
    const version = (await w.yo('P1')).json.envio.version;
    const r = await w.enviar('P1', R2, { version });
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ estado: 'revision', motivo: 'reclamacion' });
    const despues = await lectura(w);
    expect(despues.publico).toEqual(antes.publico);
    expect(despues.envios.find((x) => x.sello === w.personas.P1.sello)).toMatchObject({ estado: 'aceptado', motivo: null, marca: await w.marca(1, 'A', '1', R1) });
    const lista = (await w.admin('GET', '/j/1/envios')).json;
    expect(lista.reclamaciones).toHaveLength(1);
    expect(lista.reclamaciones[0]).toMatchObject({ estado: 'revision', motivo: 'reclamacion', marca: await w.marca(1, 'A', '1', R2) });
  });

  it('con la mesa sin restaurar: lo aceptado sigue oficial y público, la mesa vieja ya no es suya y enviar desde la nueva no lo sustituye', async () => {
    const w = await mundo(); await w.escenario();
    const antes = await oficial(w);
    expect((await w.subirMesas(1, CAMBIADA)).status).toBe(200);
    expect(await lectura(w)).toEqual(antes);
    const vieja = await w.enviar('P1', R2, { version: 1 });
    expect(vieja.status).toBe(403); expect(vieja.json.error).toBe('mesa_ajena');
    const nueva = await w.enviar('P1', R2, { grupo: 'B', mesa: '1', version: 0 });
    expect(nueva.status).toBe(200);
    const despues = await lectura(w);
    expect(despues.publico).toEqual(antes.publico);
    for (const p of ['P1', 'P3']) expect(despues.envios.find((x) => x.sello === w.personas[p].sello && x.grupo === 'A')).toEqual(antes.envios.find((x) => x.sello === w.personas[p].sello));
    expect((await w.admin('GET', '/j/1/envios')).json.reclamaciones).toHaveLength(0);
  });

  it('si la lista cambia a un jugador de lado dentro de la misma mesa, su envío aceptado conserva el lado con que se aceptó', async () => {
    const w = await mundo(); await w.escenario();
    const antes = await oficial(w);
    expect((await w.subirMesas(1, { A: { 1: { i: ['P3', 'P2'], d: ['P1', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } })).status).toBe(200);
    expect(await lectura(w)).toEqual(antes);
  });

  it('con el jugador fuera de la lista (sin mesa) tampoco cambia nada, ni se puede enviar', async () => {
    const w = await mundo(); await w.escenario();
    const antes = await oficial(w);
    expect((await w.subirMesas(1, { A: { 1: { i: ['P2'], d: ['P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } })).status).toBe(200);
    expect(await lectura(w)).toEqual(antes);
    expect((await w.enviar('P1', R2, { version: 1 })).status).toBe(403);
    expect(await lectura(w)).toEqual(antes);
  });

  it('lo que NO está aceptado sigue descartándose con «lista_cambiada» y el jugador lo sustituye (no hay decisión del árbitro)', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    await w.subirMesas(1, CAMBIADA); await w.subirMesas(1, ORIGINAL);
    const yo = (await w.yo('P1')).json.envio;
    expect(yo).toMatchObject({ estado: 'descartado', motivo: 'lista_cambiada' });
    expect((await w.enviar('P1', R2, { version: yo.version })).json).toMatchObject({ estado: 'revision', motivo: 'falta_pareja' });
    expect(await w.filas('reclamaciones')).toHaveLength(0);
  });
});

describe('C: el panel no puede poner el motivo «lista_cambiada»', () => {
  it('400 con descartado, aceptado o una reclamación, y no cambia nada', async () => {
    const w = await mundo(); await w.escenario();
    await oficial(w);
    await w.enviar('P1', R2, { version: (await w.yo('P1')).json.envio.version });          // hay una reclamación
    const antes = await w.volcado();
    for (const extra of [{ motivo: 'lista_cambiada', estado: 'descartado' }, { motivo: 'lista_cambiada', estado: 'aceptado' }, { motivo: 'lista_cambiada', estado: 'descartado', reclamacion: true }]) {
      const { estado, ...resto } = extra;
      const r = await cambiar(w, 'P1', estado, resto);
      expect(r.status, JSON.stringify(extra)).toBe(400); expect(r.json.error).toBe('peticion_invalida');
    }
    expect(await w.volcado()).toBe(antes);
  });

  it('un motivo normal del árbitro sigue valiendo, y entonces el envío descartado NO se sustituye (es una decisión)', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    expect((await cambiar(w, 'P1', 'descartado', { motivo: 'Resultado ilegible' })).status).toBe(200);
    const r = await w.enviar('P1', R2, { version: (await w.yo('P1')).json.envio.version });
    expect(r.json).toMatchObject({ estado: 'revision', motivo: 'reclamacion' });
  });
});
