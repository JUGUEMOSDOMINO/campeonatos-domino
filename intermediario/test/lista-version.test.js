// Revisión H2: PUT /mesas cambia envíos (los descarta con «lista_cambiada», o les cambia el lado) y la `version` tiene que subir en esos mismos casos.
// Si no sube, el `visto` que el panel leyó antes sigue valiendo y se puede aceptar un envío que ya no es el que se vio. Ver API.md, «Aceptar solo lo visto».
import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

const R1 = 'J|3-1|180-120';
const ORIGINAL = { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } };
const SIN_P1 = { A: { 1: { i: ['P2'], d: ['P3', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } };     // P1 se queda sin mesa: su envío se descarta
const P1_AL_OTRO_LADO = { A: { 1: { i: ['P2'], d: ['P1', 'P3'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } };   // P1 pasa de «i» a «d» y P4 sale
const envioDe = async (w, nombre) => (await w.admin('GET', '/j/1/envios')).json.envios.find((e) => e.sello === w.personas[nombre].sello);

describe('H2: PUT /mesas sube la versión de lo que cambia', () => {
  it('descartar con «lista_cambiada» sube la versión, y un `visto` anterior da 409 «cambiado» sin escribir nada', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    const visto = await w.versionEnPanel('P1');                         // el árbitro lee con P1 coincidiendo con P3 (provisional)
    expect((await w.subirMesas(1, SIN_P1)).status).toBe(200);           // la lista nueva deja a P1 sin mesa entre la lectura y el clic
    expect(await envioDe(w, 'P1')).toMatchObject({ estado: 'descartado', motivo: 'lista_cambiada', version: visto + 1 });
    const antes = await w.volcado();
    const r = await w.decidir('P1', 'aceptado', {}, { visto });
    expect(r.status).toBe(409); expect(r.json.error).toBe('cambiado');
    expect(await w.volcado()).toBe(antes);
    // Lo mismo si el árbitro, con lo viejo a la vista, solo quería descartar: no escribe sobre lo que cambió el servidor.
    expect((await w.decidir('P1', 'descartado', { motivo: 'Mal anotado' }, { visto })).status).toBe(409);
    expect(await w.volcado()).toBe(antes);
  });

  it('el jugador sustituye lo descartado por la lista: el envío vuelve a su sitio con la versión siguiente', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    await w.subirMesas(1, SIN_P1); await w.subirMesas(1, ORIGINAL);
    const yo = (await w.yo('P1')).json.envio;
    expect(yo).toMatchObject({ estado: 'descartado', motivo: 'lista_cambiada', version: 2 });
    expect((await w.enviar('P1', R1, { version: yo.version })).json).toMatchObject({ version: 3, estado: 'revision' });
  });

  it('un cambio de lado de verdad sube la versión (un `visto` anterior da 409) y el jugador ve el lado nuevo', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1);
    const visto = await w.versionEnPanel('P1');
    expect(await envioDe(w, 'P1')).toMatchObject({ lado: 'i' });
    expect((await w.subirMesas(1, P1_AL_OTRO_LADO)).status).toBe(200);
    expect(await envioDe(w, 'P1')).toMatchObject({ lado: 'd', estado: 'revision', version: visto + 1 });
    const antes = await w.volcado();
    const r = await w.decidir('P1', 'aceptado', {}, { visto });
    expect(r.status).toBe(409); expect(r.json.error).toBe('cambiado');
    expect(await w.volcado()).toBe(antes);
    expect((await w.yo('P1')).json).toMatchObject({ lado: 'd', envio: { version: visto + 1 } });
  });

  it('si el lado no cambia, la versión no se mueve: subir la misma lista (o una con otros cambios) no obliga a nadie a pedir «yo» de nuevo', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1); await w.enviar('P5', R1, { mesa: '2' });
    const antes = (await w.admin('GET', '/j/1/envios')).json.envios.map((e) => [e.sello, e.version]);
    expect((await w.subirMesas(1, ORIGINAL)).status).toBe(200);                     // la misma lista otra vez
    expect((await w.subirMesas(1, SIN_P1)).status).toBe(200);                       // P1 fuera: los demás no cambian de lado ni de mesa
    const despues = (await w.admin('GET', '/j/1/envios')).json.envios;
    for (const [sello, version] of antes) {
      const e = despues.find((x) => x.sello === sello);
      if (sello !== w.personas.P1.sello) expect(e.version, sello).toBe(version);
    }
    // P3 sigue pudiendo reenviar con la versión que ya tenía, sin pasar por «yo».
    expect((await w.enviar('P3', R1, { version: w.personas.P3.version })).status).toBe(200);
  });

  it('lo aceptado sigue sin tocarse: ni estado, ni lado, ni versión', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', R1); await w.enviar('P3', R1);
    await w.decidir('P1', 'aceptado'); await w.decidir('P3', 'aceptado');
    const antes = await envioDe(w, 'P1');
    await w.subirMesas(1, P1_AL_OTRO_LADO); await w.subirMesas(1, SIN_P1);
    expect(await envioDe(w, 'P1')).toEqual(antes);
  });
});
