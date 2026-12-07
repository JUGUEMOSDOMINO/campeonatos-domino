// Aceptar solo lo visto: POST /estado con «aceptado» lleva `visto` (la versión del envío que el panel leyó) y el Worker la compara con la guardada
// en la MISMA sentencia que cambia el estado. Si no coincide: 409 «cambiado» y no se escribe nada. Ver API.md.
import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

const R1 = 'J|3-1|180-120', R2 = 'J|3-2|180-150', R3 = 'J|3-0|180-100';
const parEnviada = async (w) => { await w.escenario(); await w.enviar('P1', R1); await w.enviar('P3', R1); return w; };   // P1 y P3 coinciden (provisional)
const cuenta = (rs) => rs.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});

describe('visto: obligatorio para aceptar, opcional para lo demás', () => {
  it('aceptar sin `visto`: 400 «falta_visto» (con el aviso de recargar el panel) y no cambia nada', async () => {
    const w = await mundo(); await parEnviada(w);
    const antes = await w.volcado();
    const r = await w.decidir('P1', 'aceptado', {}, { visto: null });
    expect(r.status).toBe(400); expect(r.json.error).toBe('falta_visto'); expect(r.json.mensaje).toMatch(/recarga/i);
    expect(await w.volcado()).toBe(antes);
  });

  it('aceptar una reclamación sin `visto` también es 400 y la reclamación sigue ahí', async () => {
    const w = await mundo(); await parEnviada(w);
    await w.decidir('P1', 'aceptado'); await w.decidir('P3', 'aceptado');
    await w.enviar('P1', R2, { version: (await w.yo('P1')).json.envio.version });
    const antes = await w.volcado();
    const r = await w.decidir('P1', 'aceptado', { reclamacion: true }, { visto: null });
    expect(r.status).toBe(400); expect(r.json.error).toBe('falta_visto');
    expect(await w.volcado()).toBe(antes);
  });

  it('un `visto` que no es un entero de 0 a 1 000 000 000 es 400 «peticion_invalida», también al descartar', async () => {
    const w = await mundo(); await parEnviada(w);
    const antes = await w.volcado();
    for (const visto of ['1', -1, 1.5, null, true, [1], { n: 1 }, 1e10]) {
      for (const estado of ['aceptado', 'descartado', 'revision']) {
        const r = await w.admin('POST', '/j/1/estado', { grupo: 'A', mesa: '1', sello: w.personas.P1.sello, estado, visto });
        expect(r.status, JSON.stringify([visto, estado])).toBe(400); expect(r.json.error).toBe('peticion_invalida');
      }
    }
    expect(await w.volcado()).toBe(antes);
  });

  it('aceptar con el `visto` bueno funciona (200) y la versión sube', async () => {
    const w = await mundo(); await parEnviada(w);
    const v = await w.versionEnPanel('P1');
    expect((await w.decidir('P1', 'aceptado', {}, { visto: v })).status).toBe(200);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'aceptado', motivo: null });
    expect(await w.versionEnPanel('P1')).toBe(v + 1);
  });

  it('descartar y devolver a revisión siguen valiendo sin `visto`', async () => {
    const w = await mundo(); await parEnviada(w);
    expect((await w.decidir('P1', 'descartado', { motivo: 'Mal anotado' }, { visto: null })).status).toBe(200);
    expect((await w.decidir('P3', 'revision', {}, { visto: null })).status).toBe(200);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'descartado', motivo: 'Mal anotado' });
  });
});

describe('visto: lo que cambió desde la lectura no se acepta', () => {
  it('el jugador reenvía entre la lectura del árbitro y su clic: 409 «cambiado», nada se escribe y el envío nuevo sigue en revisión', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P1');                        // lo que vio el árbitro
    const reenvio = await w.enviar('P1', R2);                          // P1 cambia su envío (sustituye al anterior: la versión sube)
    expect(reenvio.status).toBe(200);
    const antes = await w.volcado();
    const r = await w.decidir('P1', 'aceptado', {}, { visto });
    expect(r.status).toBe(409); expect(r.json.error).toBe('cambiado'); expect(r.json.mensaje).toMatch(/cambi/i);
    expect(await w.volcado()).toBe(antes);                             // ni estado, ni versión, ni sobre, ni marca
    expect(await w.estadoDe('P1')).toEqual({ estado: 'revision', motivo: 'discrepancia' });
    expect((await w.publico()).json.mesas).toEqual([]);                // nada oficial ni publicado
    // Con lo nuevo a la vista (la versión de ahora) sí se puede aceptar.
    expect((await w.decidir('P1', 'aceptado')).status).toBe(200);
  });

  it('un reenvío con el MISMO resultado también cuenta como cambiado (la versión es la del envío exacto que se vio)', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P1');
    await w.enviar('P1', R1);
    expect((await w.decidir('P1', 'aceptado', {}, { visto })).status).toBe(409);
  });

  it('una decisión previa del árbitro sobre ese envío (otra pestaña del panel) también deja el `visto` viejo', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P1');
    expect((await w.decidir('P1', 'descartado', { motivo: 'Mal anotado' }, { visto })).status).toBe(200);
    const antes = await w.volcado();
    const r = await w.decidir('P1', 'aceptado', {}, { visto });
    expect(r.status).toBe(409); expect(r.json.error).toBe('cambiado');
    expect(await w.volcado()).toBe(antes);
  });

  it('dos aceptaciones a la vez con el mismo `visto`: una entra (200) y la otra recibe 409 «cambiado»', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P1');
    const rs = await Promise.all(Array.from({ length: 6 }, () => w.decidir('P1', 'aceptado', {}, { visto })));
    expect(cuenta(rs)).toEqual({ 200: 1, 409: 5 });
    for (const r of rs.filter((x) => x.status === 409)) expect(r.json.error).toBe('cambiado');
    expect(await w.versionEnPanel('P1')).toBe(visto + 1);              // se aplicó una sola vez
  });

  it('el jugador reenvía y el árbitro acepta A LA VEZ: nunca queda como oficial algo que el árbitro no vio', async () => {
    for (let i = 0; i < 8; i++) {
      const w = await mundo(); await parEnviada(w);
      const visto = await w.versionEnPanel('P1'), vigente = (await w.yo('P1')).json.envio.version;
      const [acepta, envia] = await Promise.all([w.decidir('P1', 'aceptado', {}, { visto }), w.enviar('P1', R2, { version: vigente })]);
      const fila = (await w.admin('GET', '/j/1/envios')).json.envios.find((e) => e.sello === w.personas.P1.sello);
      if (acepta.status === 200) {                                     // ganó el árbitro: lo oficial es R1 y lo nuevo es una reclamación
        expect(fila).toMatchObject({ estado: 'aceptado', marca: await w.marca(1, 'A', '1', R1) });
        expect(envia.status === 200 ? envia.json.motivo : envia.json.error).toBe(envia.status === 200 ? 'reclamacion' : 'version_vieja');   // la aceptación subió la versión: el reenvío va a reclamaciones o pide mirar otra vez
      } else {                                                         // ganó el jugador: no se aceptó nada
        expect(acepta.status).toBe(409); expect(acepta.json.error).toBe('cambiado');
        expect(fila.estado).not.toBe('aceptado'); expect(fila.marca).toBe(await w.marca(1, 'A', '1', R2));
      }
    }
  });

  it('descartar con un `visto` viejo (si se manda) no descarta nada; sin `visto` sigue descartando', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P3');
    await w.enviar('P3', R3);
    const antes = await w.volcado();
    const r = await w.decidir('P3', 'descartado', { motivo: 'Se aceptó otro envío de esta mesa' }, { visto });
    expect(r.status).toBe(409); expect(r.json.error).toBe('cambiado');
    expect(await w.volcado()).toBe(antes);
    expect((await w.decidir('P3', 'descartado', { motivo: 'x' }, { visto: null })).status).toBe(200);
  });

  it('devolver a revisión con un `visto` viejo tampoco cambia nada', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P3');
    await w.enviar('P3', R3);
    const antes = await w.volcado();
    expect((await w.decidir('P3', 'revision', {}, { visto })).status).toBe(409);
    expect(await w.volcado()).toBe(antes);
  });

  it('«aceptar uno»: si el elegido cambió, 409 y los demás no se tocan (el panel no manda los descartes)', async () => {
    const w = await mundo(); await parEnviada(w);
    const vistoP1 = await w.versionEnPanel('P1'), vistoP3 = await w.versionEnPanel('P3');
    await w.enviar('P1', R2);                                          // el elegido cambia
    const antes = await w.volcado();
    const a = await w.decidir('P1', 'aceptado', {}, { visto: vistoP1 });
    expect(a.status).toBe(409);
    expect(await w.volcado()).toBe(antes);
    // Si en cambio cambia el que se iba a descartar, el descarte con su `visto` falla y lo nuevo queda a la vista.
    const w2 = await mundo(); await parEnviada(w2);
    const v1 = await w2.versionEnPanel('P1'), v3 = await w2.versionEnPanel('P3');
    expect((await w2.decidir('P1', 'aceptado', {}, { visto: v1 })).status).toBe(200);
    await w2.enviar('P3', R2);
    const d = await w2.decidir('P3', 'descartado', { motivo: 'Se aceptó otro envío de esta mesa' }, { visto: v3 });
    expect(d.status).toBe(409);
    expect((await w2.admin('GET', '/j/1/envios')).json.envios.find((e) => e.sello === w2.personas.P3.sello)).toMatchObject({ estado: 'revision', marca: await w2.marca(1, 'A', '1', R2) });
    expect(vistoP3).toBeGreaterThan(0);
  });
});

describe('visto con reclamaciones', () => {
  const conReclamacion = async () => {
    const w = await mundo(); await parEnviada(w);
    await w.decidir('P1', 'aceptado'); await w.decidir('P3', 'aceptado');
    await w.enviar('P1', R2, { version: (await w.yo('P1')).json.envio.version });     // reclamación de P1
    return w;
  };

  it('aceptar la reclamación con el `visto` bueno la convierte en lo oficial', async () => {
    const w = await conReclamacion();
    expect((await w.decidir('P1', 'aceptado', { reclamacion: true })).status).toBe(200);
    expect((await w.admin('GET', '/j/1/envios')).json.reclamaciones).toEqual([]);
    expect((await w.admin('GET', '/j/1/envios')).json.envios.find((e) => e.sello === w.personas.P1.sello)).toMatchObject({ estado: 'aceptado', marca: await w.marca(1, 'A', '1', R2) });
  });

  it('la reclamación cambia (el jugador manda otra) entre la lectura y el clic: 409, la reclamación nueva NO se borra y lo oficial no cambia', async () => {
    const w = await conReclamacion();
    const visto = await w.versionEnPanel('P1');
    await w.enviar('P1', R3, { version: (await w.yo('P1')).json.envio.version });     // la reclamación se sustituye por R3
    const antes = await w.volcado();
    const r = await w.decidir('P1', 'aceptado', { reclamacion: true }, { visto });
    expect(r.status).toBe(409); expect(r.json.error).toBe('cambiado');
    expect(await w.volcado()).toBe(antes);
    const lista = (await w.admin('GET', '/j/1/envios')).json;
    expect(lista.reclamaciones).toHaveLength(1);
    expect(lista.reclamaciones[0]).toMatchObject({ estado: 'revision', marca: await w.marca(1, 'A', '1', R3) });
    expect(lista.envios.find((e) => e.sello === w.personas.P1.sello)).toMatchObject({ estado: 'aceptado', marca: await w.marca(1, 'A', '1', R1) });
  });

  it('descartar la reclamación con un `visto` viejo no la descarta', async () => {
    const w = await conReclamacion();
    const visto = await w.versionEnPanel('P1');
    await w.enviar('P1', R3, { version: (await w.yo('P1')).json.envio.version });
    const antes = await w.volcado();
    expect((await w.decidir('P1', 'descartado', { reclamacion: true, motivo: 'No procede' }, { visto })).status).toBe(409);
    expect(await w.volcado()).toBe(antes);
    expect((await w.decidir('P1', 'descartado', { reclamacion: true, motivo: 'No procede' })).status).toBe(200);
  });

  it('dos aceptaciones simultáneas de la misma reclamación: una entra y la otra es 409', async () => {
    const w = await conReclamacion();
    const visto = await w.versionEnPanel('P1');
    const rs = await Promise.all(Array.from({ length: 4 }, () => w.decidir('P1', 'aceptado', { reclamacion: true }, { visto })));
    expect(cuenta(rs)).toEqual({ 200: 1, 409: 3 });
  });
});

describe('visto: lo demás de POST /estado sigue igual', () => {
  it('token malo: 401, aunque el `visto` sea bueno, y no cambia nada', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P1'), antes = JSON.stringify([await w.filas('envios'), await w.filas('reclamaciones')]);
    const r = await w.admin('POST', '/j/1/estado', { grupo: 'A', mesa: '1', sello: w.personas.P1.sello, estado: 'aceptado', visto }, { token: 'x'.repeat(43), ip: w.ip(77) });
    expect(r.status).toBe(401);
    const sin = await w.admin('POST', '/j/1/estado', { grupo: 'A', mesa: '1', sello: w.personas.P1.sello, estado: 'aceptado', visto }, { token: null, ip: w.ip(78) });
    expect(sin.status).toBe(401);
    expect(JSON.stringify([await w.filas('envios'), await w.filas('reclamaciones')])).toBe(antes);
    expect(await w.estadoDe('P1')).toEqual({ estado: 'provisional', motivo: null });
  });

  it('mesa o grupo ajenos: 404 (aunque el `visto` valga para otro envío) y no cambia nada', async () => {
    const w = await mundo(); await parEnviada(w);
    const visto = await w.versionEnPanel('P1'), antes = await w.volcado();
    for (const [grupo, mesa] of [['B', '1'], ['A', '2'], ['A', '9']]) {
      const r = await w.decidir('P1', 'aceptado', {}, { grupo, mesa, visto });
      expect(r.status, grupo + mesa).toBe(404);
    }
    expect(await w.volcado()).toBe(antes);
  });

  it('el `visto` de otro envío de la misma mesa no vale para este (es el de cada fila)', async () => {
    const w = await mundo(); await parEnviada(w);
    await w.enviar('P1', R2);                                           // la versión de P1 sube a 2; la de P3 sigue en 1
    const vP1 = await w.versionEnPanel('P1'), vP3 = await w.versionEnPanel('P3');
    expect(vP1).not.toBe(vP3);
    expect((await w.decidir('P1', 'aceptado', {}, { visto: vP3 })).status).toBe(409);
    expect((await w.decidir('P1', 'aceptado', {}, { visto: vP1 })).status).toBe(200);
  });
});
