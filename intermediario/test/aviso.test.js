// Lo que el jugador puede saber por /yo cuando lo que envía no coincide con lo de otro jugador de su mesa (pantalla del jugador, assets/envios.js).
// Todo inventado. No cambia el Worker: fija que ya da lo suficiente (motivo «discrepancia» para TODOS los envíos vivos de la mesa en cuanto hay dos marcas distintas,
// sea de su pareja o de la rival) y que no da nada más: ni el resultado, ni la marca, ni el sello de nadie más.
import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

const R1 = 'J|2-1|640-590', R2 = 'J|2-0|600-410', R3 = 'J|1-2|500-600';
const DISC = { estado: 'revision', motivo: 'discrepancia' };

describe('«no coincide con otro jugador de mi mesa»: lo que da /yo', () => {
  it('un compañero de pareja que envía otra cosa: los dos ven «discrepancia», aunque la otra pareja aún no haya enviado', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'revision', motivo: 'falta_pareja' });
    const r = await w.enviar('P2', R2);                                   // P1 y P2 son de la misma pareja (lado izquierdo)
    expect(r.json).toMatchObject(DISC);
    expect(await w.estadoDe('P1')).toEqual(DISC);
    expect(await w.estadoDe('P2')).toEqual(DISC);
  });

  it('uno de la pareja rival que envía otra cosa: los dos ven «discrepancia»', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    expect((await w.enviar('P3', R2)).json).toMatchObject(DISC);
    expect(await w.estadoDe('P1')).toEqual(DISC);
    expect(await w.estadoDe('P3')).toEqual(DISC);
  });

  it('si uno solo discrepa, solo él ve «discrepancia»: los dos que coinciden siguen como provisionales', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    expect((await w.estadoDe('P1'))).toEqual({ estado: 'provisional', motivo: null });
    await w.enviar('P2', R2);                                              // el compañero de P1 discrepa de P1 y de P3
    expect(await w.estadoDe('P2')).toEqual(DISC);
    for (const n of ['P1', 'P3']) expect(await w.estadoDe(n), n).toEqual({ estado: 'provisional', motivo: null });
    await w.enviar('P4', R3);                                              // y uno más de la otra pareja, con otra cosa distinta
    for (const n of ['P2', 'P4']) expect(await w.estadoDe(n), n).toEqual(DISC);
  });

  it('sin ninguna diferencia no hay aviso: dos de la misma pareja que coinciden solo esperan a la otra', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P2', R1);
    for (const n of ['P1', 'P2']) expect(await w.estadoDe(n)).toEqual({ estado: 'revision', motivo: 'misma_pareja' });
    await w.enviar('P3', R1);
    for (const n of ['P1', 'P2', 'P3']) expect(await w.estadoDe(n)).toEqual({ estado: 'provisional', motivo: null });
  });

  it('el aviso se quita cuando la mesa de control descarta el envío que discrepaba', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1); await w.enviar('P2', R2);
    expect(await w.estadoDe('P2')).toEqual(DISC);
    expect((await w.enviar('P2', R1, { version: 1 })).json.error).toBe('ya_enviado');   // no puede corregirse
    expect((await w.admin('POST', '/j/1/estado', { grupo: 'A', mesa: '1', sello: w.personas.P2.sello, estado: 'descartado', motivo: 'Mal anotado' })).status).toBe(200);
    expect((await w.estadoDe('P2')).estado).toBe('descartado');
    expect(await w.estadoDe('P1')).toEqual({ estado: 'provisional', motivo: null });
  });

  it('lo que /yo da al jugador no lleva nada de los demás: ni su resultado, ni su marca, ni su sello, ni cuántos son ni de qué lado', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P2', R2); await w.enviar('P3', R3); await w.enviar('P4', R3);
    await w.enviar('P1', R1);
    const r = await w.yo('P1');
    expect(r.json.envio).toMatchObject(DISC);
    expect(Object.keys(r.json).sort()).toEqual(['envio', 'grupo', 'jornada', 'lado', 'mesa', 'sello']);
    expect(Object.keys(r.json.envio).sort()).toEqual(['estado', 'hora', 'marca', 'motivo', 'sobre', 'version']);
    for (const n of ['P2', 'P3', 'P4']) {
      const e = w.personas[n];
      expect(r.texto).not.toContain(e.sello);
      expect(r.texto).not.toContain(e.clave);
    }
    const suyos = await Promise.all([R2, R3].map((x) => w.marca(1, 'A', '1', x)));
    for (const m of suyos) expect(r.texto).not.toContain(m);
    const suyo = await w.marca(1, 'A', '1', R1);
    expect(r.json.envio.marca).toBe(suyo);                                 // solo la marca de su propio envío
    expect(r.texto).not.toContain(w.personas.P2.sello);
    // y es igual de poco con o sin diferencia: quien no discrepa recibe lo mismo, con otro estado
    const w2 = await mundo(); await w2.escenario(); await w2.enviar('P1', R1); await w2.enviar('P3', R1);
    expect(Object.keys((await w2.yo('P1')).json.envio).sort()).toEqual(Object.keys(r.json.envio).sort());
  });

  it('no se puede sondear: cada persona envía una sola vez, así que no hay segundo intento para adivinar lo de la otra pareja', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P3', R1);                                              // la otra pareja ya envió algo que P1 no conoce
    expect((await w.enviar('P1', `J|2-1|600-590`)).json.estado).toBe('revision');
    for (let i = 1; i < 5; i++) {
      const r = await w.enviar('P1', `J|2-1|${600 + i}-590`, { version: 1 });
      expect(r.status).toBe(409); expect(r.json.error).toBe('ya_enviado');
    }
  });
});
