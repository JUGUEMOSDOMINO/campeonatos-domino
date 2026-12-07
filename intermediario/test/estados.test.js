import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

const R1 = 'J|3-1|180-120', R2 = 'J|3-2|180-150';

describe('provisional: un jugador de cada pareja envía lo mismo', () => {
  it('un código solo nunca publica nada', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'revision', motivo: 'falta_pareja' });
    expect((await w.publico()).json.mesas).toEqual([]);
  });

  it('un envío de cada lado con la misma marca → provisional, y sale en la consulta pública', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    const r = await w.enviar('P3', R1);
    expect(r.json).toMatchObject({ estado: 'provisional', motivo: null, lado: 'd' });
    expect(await w.estadoDe('P1')).toEqual({ estado: 'provisional', motivo: null });
    const pub = (await w.publico()).json;
    expect(pub.jornada).toBe('abierta');
    expect(pub.mesas).toHaveLength(1);
    expect(pub.mesas[0]).toMatchObject({ grupo: 'A', mesa: '1', estado: 'provisional' });
    expect(pub.mesas[0].envios.map((e) => e.lado).sort()).toEqual(['d', 'i']);
    const e = pub.mesas[0].envios.find((x) => x.lado === 'i');
    expect(Object.keys(e).sort()).toEqual(['lado', 'marca', 'sello', 'sobre']);       // «lo justo»
    expect(await w.abrir(e.sobre, 1, 'A', '1', e.sello)).toBe(R1);
    expect(e.marca).toBe(await w.marca(1, 'A', '1', R1));
  });

  it('dos envíos del MISMO lado, con la misma marca, nunca bastan', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    const r = await w.enviar('P2', R1);
    expect(r.json).toMatchObject({ estado: 'revision', motivo: 'falta_pareja' });
    expect(await w.estadoDe('P1')).toEqual({ estado: 'revision', motivo: 'falta_pareja' });
    expect((await w.publico()).json.mesas).toEqual([]);
  });

  it('marcas distintas de lados distintos → revisión por discrepancia', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    const r = await w.enviar('P3', R2);
    expect(r.json).toMatchObject({ estado: 'revision', motivo: 'discrepancia' });
    expect(await w.estadoDe('P1')).toEqual({ estado: 'revision', motivo: 'discrepancia' });
    expect((await w.publico()).json.mesas).toEqual([]);
  });

  it('un envío que cambia y deja de coincidir vuelve a revisión (también el del otro lado); si vuelve a coincidir, a provisional', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    expect((await w.publico()).json.mesas).toHaveLength(1);
    const r = await w.enviar('P1', R2);
    expect(r.json).toMatchObject({ estado: 'revision', motivo: 'discrepancia' });
    expect(await w.estadoDe('P3')).toEqual({ estado: 'revision', motivo: 'discrepancia' });
    expect((await w.publico()).json.mesas).toEqual([]);
    expect((await w.enviar('P1', R1)).json.estado).toBe('provisional');
    expect(await w.estadoDe('P3')).toEqual({ estado: 'provisional', motivo: null });
  });

  it('un tercer jugador que discrepa de lo que coinciden los otros dos deja la mesa en revisión', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    const r = await w.enviar('P2', R2);
    expect(r.json).toMatchObject({ estado: 'revision', motivo: 'discrepancia' });
    expect(await w.estadoDe('P1')).toEqual({ estado: 'revision', motivo: 'discrepancia' });
    expect((await w.publico()).json.mesas).toEqual([]);
  });

  it('un tercer jugador que coincide también queda provisional', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    expect((await w.enviar('P2', R1)).json.estado).toBe('provisional');
    expect((await w.publico()).json.mesas[0].envios).toHaveLength(3);
  });

  it('«no se ha jugado» de cada lado también coincide', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P5', 'NO-JUGADA', { mesa: '2' });
    expect((await w.enviar('P7', 'NO-JUGADA', { mesa: '2' })).json.estado).toBe('provisional');
    await w.enviar('P1', 'NO-JUGADA'); 
    expect((await w.enviar('P3', R1)).json.motivo).toBe('discrepancia');
  });

  it('las mesas no se mezclan: la misma marca en mesas distintas no cuenta', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    const r = await w.enviar('P7', R1, { mesa: '2' });
    expect(r.json).toMatchObject({ estado: 'revision', motivo: 'falta_pareja' });
  });
});

describe('el árbitro y las reclamaciones', () => {
  const cambiar = (w, nombre, estado, extra = {}, mesa = '1') => w.decidir(nombre, estado, extra, { mesa });

  it('aceptar deja el envío como oficial y sigue en la consulta pública', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    expect((await cambiar(w, 'P1', 'aceptado')).status).toBe(200);
    expect((await cambiar(w, 'P3', 'aceptado')).status).toBe(200);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'aceptado', motivo: null });
    expect((await w.publico()).json.mesas[0].estado).toBe('aceptado');
  });

  it('descartar quita el envío de la web y se lo dice al jugador; si manda otro, va a reclamaciones y el descarte sigue', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    expect((await cambiar(w, 'P1', 'descartado', { motivo: 'Resultado erróneo' })).status).toBe(200);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'descartado', motivo: 'Resultado erróneo' });
    expect(await w.estadoDe('P3')).toEqual({ estado: 'revision', motivo: 'falta_pareja' });  // P3 se queda sin su pareja contraria
    expect((await w.publico()).json.mesas).toEqual([]);
    // La versión cambió con la decisión del árbitro: hay que ver antes de modificar.
    expect((await w.enviar('P1', R1, { version: 1 })).status).toBe(409);
    const yo = (await w.yo('P1')).json.envio;
    const r = await w.enviar('P1', R1, { version: yo.version });
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ estado: 'revision', motivo: 'reclamacion' });
    // El descarte del árbitro no se deshace solo: lo oficial sigue descartado y la web sigue sin la mesa.
    const lista = (await w.admin('GET', '/j/1/envios')).json;
    expect(lista.envios.find((e) => e.sello === w.personas.P1.sello)).toMatchObject({ estado: 'descartado', motivo: 'Resultado erróneo' });
    expect(lista.reclamaciones).toHaveLength(1);
    expect((await w.publico()).json.mesas).toEqual([]);
    expect((await w.yo('P1')).json.envio).toMatchObject({ estado: 'revision', motivo: 'reclamacion', reclamacion: true });
    // Solo el árbitro lo cambia: aceptar la reclamación la convierte en lo oficial.
    expect((await cambiar(w, 'P1', 'aceptado', { reclamacion: true })).status).toBe(200);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'aceptado', motivo: null });
  });

  it('un envío descartado porque cambió la lista de mesas no es una decisión del árbitro: el nuevo lo sustituye', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    const fuera = { A: { 1: { i: ['P2'], d: ['P3', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } }, B: { 1: { i: ['P1'], d: ['P9'] } } };
    await w.subirMesas(1, fuera);
    await w.subirMesas(1, { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } });
    const yo = (await w.yo('P1')).json.envio;
    expect(yo).toMatchObject({ estado: 'descartado', motivo: 'lista_cambiada' });
    const r = await w.enviar('P1', R2, { version: yo.version });
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ estado: 'revision', motivo: 'falta_pareja' });
    expect(await w.filas('reclamaciones')).toHaveLength(0);
  });

  it('el árbitro tiene que decir el grupo: una mesa con el mismo número en otro grupo no se confunde', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    const sello = w.personas.P1.sello;
    const visto = await w.versionEnPanel('P1');
    expect((await w.admin('POST', '/j/1/estado', { mesa: '1', sello, estado: 'aceptado', visto })).status).toBe(400);
    expect((await w.admin('POST', '/j/1/estado', { grupo: 'B', mesa: '1', sello, estado: 'aceptado', visto })).status).toBe(404);
    expect((await w.admin('POST', '/j/1/estado', { grupo: 'A', mesa: '1', sello, estado: 'aceptado', visto })).status).toBe(200);
  });

  it('un envío ya aceptado que se cambia queda como reclamación en revisión y NO toca lo oficial', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    await cambiar(w, 'P1', 'aceptado'); await cambiar(w, 'P3', 'aceptado');
    const antes = (await w.publico()).json;
    const r = await w.enviar('P1', R2, { version: (await w.yo('P1')).json.envio.version });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ estado: 'revision', motivo: 'reclamacion' });
    // Lo oficial, intacto.
    expect((await w.publico()).json).toEqual(antes);
    const e = (await w.publico()).json.mesas[0].envios.find((x) => x.sello === w.personas.P1.sello);
    expect(e.marca).toBe(await w.marca(1, 'A', '1', R1));
    // El jugador ve su reclamación, no lo oficial.
    const yo = (await w.yo('P1')).json.envio;
    expect(yo).toMatchObject({ estado: 'revision', motivo: 'reclamacion', reclamacion: true, marca: await w.marca(1, 'A', '1', R2) });
    // El árbitro ve las dos cosas.
    const lista = (await w.admin('GET', '/j/1/envios')).json;
    expect(lista.envios.find((x) => x.sello === w.personas.P1.sello)).toMatchObject({ estado: 'aceptado', marca: await w.marca(1, 'A', '1', R1) });
    expect(lista.reclamaciones).toHaveLength(1);
    expect(lista.reclamaciones[0]).toMatchObject({ estado: 'revision', marca: await w.marca(1, 'A', '1', R2) });
    // Otra modificación sustituye a la reclamación, no al oficial.
    await w.enviar('P1', R1 + 'x', { version: yo.version });
    expect((await w.admin('GET', '/j/1/envios')).json.reclamaciones).toHaveLength(1);
    expect((await w.publico()).json).toEqual(antes);
  });

  it('el árbitro puede descartar la reclamación (lo oficial sigue) o aceptarla (pasa a ser lo oficial)', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    await cambiar(w, 'P1', 'aceptado'); await cambiar(w, 'P3', 'aceptado');
    await w.enviar('P1', R2, { version: (await w.yo('P1')).json.envio.version });
    expect((await cambiar(w, 'P1', 'descartado', { reclamacion: true, motivo: 'No procede' })).status).toBe(200);
    expect((await w.yo('P1')).json.envio).toMatchObject({ estado: 'descartado', motivo: 'No procede', reclamacion: true });
    expect((await w.publico()).json.mesas[0].envios.find((x) => x.sello === w.personas.P1.sello).marca).toBe(await w.marca(1, 'A', '1', R1));
    // Una nueva reclamación y esta vez se acepta.
    await w.enviar('P1', R2, { version: (await w.yo('P1')).json.envio.version });
    expect((await cambiar(w, 'P1', 'aceptado', { reclamacion: true })).status).toBe(200);
    expect((await w.admin('GET', '/j/1/envios')).json.reclamaciones).toEqual([]);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'aceptado', motivo: null });
    expect((await w.publico()).json.mesas[0].envios.find((x) => x.sello === w.personas.P1.sello).marca).toBe(await w.marca(1, 'A', '1', R2));
  });

  it('estados que no existen, envíos que no existen y «revision» sobre una reclamación se rechazan', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    expect((await cambiar(w, 'P1', 'provisional')).status).toBe(400);
    expect((await cambiar(w, 'P1', 'inventado')).status).toBe(400);
    expect((await w.decidir('P2', 'aceptado', {}, { visto: 1 })).status).toBe(404);   // sin envío no hay versión que leer: el panel no puede mandar otra cosa que un número
    expect((await cambiar(w, 'P1', 'aceptado', { reclamacion: true })).status).toBe(404);
  });

  it('con la jornada cerrada el árbitro todavía puede decidir', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    await w.admin('POST', '/j/1/cierre', { cerrada: true });
    expect((await cambiar(w, 'P1', 'aceptado')).status).toBe(200);
  });

  it('cambiar la lista de mesas descarta los envíos que ya no corresponden', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    // P1 pasa a la mesa 2 (con P5 contra P7 y P8); P3 y P4 se quedan sin pareja en la 1.
    const r = await w.subirMesas(1, { A: { 1: { i: ['P2'], d: ['P3', 'P4'] }, 2: { i: ['P1', 'P5', 'P6'], d: ['P7', 'P8'] } } });
    expect(r.status).toBe(422);   // más de 2 por lado
    const ok = await w.subirMesas(1, { A: { 1: { i: ['P2'], d: ['P3', 'P4'] }, 2: { i: ['P1', 'P5'], d: ['P7', 'P8'] } } });
    expect(ok.status).toBe(200);
    const antiguo = (await w.admin('GET', '/j/1/envios')).json.envios.find((x) => x.sello === w.personas.P1.sello);
    expect(antiguo).toMatchObject({ mesa: '1', estado: 'descartado', motivo: 'lista_cambiada' });
    expect((await w.yo('P1')).json).toMatchObject({ mesa: '2', envio: null });        // en su mesa nueva empieza de cero
    expect(await w.estadoDe('P3')).toEqual({ estado: 'revision', motivo: 'falta_pareja' });
    expect((await w.publico()).json.mesas).toEqual([]);
  });
});
