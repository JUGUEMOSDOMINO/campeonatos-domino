import { describe, it, expect } from 'vitest';
import { mundo, azarTexto } from './ayuda.js';

describe('enviar el resultado de la mesa', () => {
  it('un envío bueno queda en revisión («falta la pareja») y el jugador lo ve', async () => {
    const w = await mundo(); await w.escenario();
    const r = await w.enviar('P1', 'J|3-1|180-120');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ version: 1, estado: 'revision', motivo: 'falta_pareja', lado: 'i' });
    const yo = await w.yo('P1');
    expect(yo.status).toBe(200);
    expect(yo.json.jornada).toBe('abierta');
    expect(yo.json).toMatchObject({ sello: w.personas.P1.sello, grupo: 'A', mesa: '1', lado: 'i' });
    expect(yo.json.envio).toMatchObject({ version: 1, estado: 'revision', motivo: 'falta_pareja', reclamacion: false });
    expect(await w.abrir(yo.json.envio.sobre, 1, 'A', '1', w.personas.P1.sello)).toBe('J|3-1|180-120');
    expect(yo.json.envio.marca).toBe(await w.marca(1, 'A', '1', 'J|3-1|180-120'));
  });

  it('el servidor guarda solo el sobre cifrado y la marca: nunca el resultado en claro ni el código', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'RESULTADO-EN-CLARO-3-1');
    const v = await w.volcado();
    expect(v).not.toContain('RESULTADO-EN-CLARO');
    for (const p of Object.values(w.personas)) { expect(v).not.toContain(p.codigo); expect(v).not.toContain(p.codigo.toLowerCase()); }
    expect(v).not.toContain('CP-P1');
  });

  it('un envío nuevo sustituye al anterior (una fila por mesa y jugador) y sube la versión', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.enviar('P1', 'J|3-1')).json.version).toBe(1);
    expect((await w.enviar('P1', 'J|3-2')).json.version).toBe(2);
    expect((await w.filas('envios')).filter((f) => f.sello === w.personas.P1.sello)).toHaveLength(1);
  });

  it('envío repetido con la versión vieja: se rechaza, dice cuál es la vigente y no cambia nada', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1');                       // versión 1
    await w.enviar('P1', 'J|3-2');                       // versión 2
    const r = await w.enviar('P1', 'J|0-3', { version: 1 });
    expect(r.status).toBe(409); expect(r.json.error).toBe('version_vieja'); expect(r.json.version_vigente).toBe(2);
    const otra = await w.enviar('P1', 'J|0-3', { version: 0 });
    expect(otra.status).toBe(409);
    expect((await w.yo('P1')).json.envio.marca).toBe(await w.marca(1, 'A', '1', 'J|3-2'));
  });

  it('la primera vez hay que decir versión 0; mandar otra cosa se rechaza', async () => {
    const w = await mundo(); await w.escenario();
    const r = await w.enviar('P1', 'J|3-1', { version: 5 });
    expect(r.status).toBe(409); expect(r.json.version_vigente).toBe(0);
  });

  it('sobre de más de 1 KB: se rechaza', async () => {
    const w = await mundo(); await w.escenario();
    const cuerpo = await w.cuerpoEnvio('P1', 'J|3-1');
    cuerpo.sobre.ct = btoa('x'.repeat(1100));
    const r = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo });
    expect(r.status).toBe(413); expect(r.json.error).toBe('sobre_grande');
    expect(await w.filas('envios')).toHaveLength(0);
  });

  it('cuerpo enorme: se corta sin leerlo entero', async () => {
    const w = await mundo(); await w.escenario();
    const r = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { crudo: JSON.stringify({ codigo: 'AA0000', basura: 'x'.repeat(50000) }) });
    expect(r.status).toBe(413); expect(r.json.error).toBe('cuerpo_grande');
  });

  it('sobre o marca mal formados: se rechazan', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const malos = [
      (c) => { c.sobre = 'hola'; }, (c) => { c.sobre = { v: 1, iv: 'AAAA', ct: 'AAAA' }; },
      (c) => { c.sobre.v = 2; }, (c) => { c.sobre.extra = 1; }, (c) => { c.sobre.iv = '***'; }, (c) => { c.sobre.ct = ''; },
      (c) => { c.marca = 'corta'; }, (c) => { c.marca = 5; }, (c) => { delete c.marca; },
      (c) => { c.version = -1; }, (c) => { c.version = 1.5; }, (c) => { c.version = '0'; },
      (c) => { c.mesa = 3; }, (c) => { c.grupo = 'a b'; },
    ];
    for (const quitar of malos) {
      const c = await w.cuerpoEnvio('P1', 'J|3-1'); quitar(c);
      const r = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo: c });
      expect([400, 422], JSON.stringify(c)).toContain(r.status);
    }
    expect(await w.filas('envios')).toHaveLength(0);
  });

  it('exige application/json y JSON válido', async () => {
    const w = await mundo(); await w.escenario();
    const c = JSON.stringify(await w.cuerpoEnvio('P1', 'J|3-1'));
    expect((await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { crudo: c, tipo: 'text/plain' })).status).toBe(415);
    expect((await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { crudo: '{no es json' })).status).toBe(400);
    expect((await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { })).status).toBe(415);
  });
});

describe('mesa y sello', () => {
  it('mesa que no es la del sello según la lista: se rechaza', async () => {
    const w = await mundo(); await w.escenario();
    const r = await w.enviar('P1', 'J|3-1', { mesa: '2' });          // P1 juega en la mesa 1
    expect(r.status).toBe(403); expect(r.json.error).toBe('mesa_ajena');
    expect((await w.enviar('P1', 'J|3-1', { grupo: 'B' })).status).toBe(403);
    expect((await w.enviar('P1', 'J|3-1', { mesa: '99' })).status).toBe(403);
    expect(await w.filas('envios')).toHaveLength(0);
  });

  it('sello ajeno con código válido: el código de uno no sirve para la mesa de otro', async () => {
    const w = await mundo(); await w.escenario();
    // P5 (mesa 2) con su código válido intenta mandar a la mesa 1, y con el sobre y marca de la mesa 1.
    const r = await w.enviar('P5', 'J|3-1', { mesa: '1' });
    expect(r.status).toBe(403); expect(r.json.error).toBe('mesa_ajena');
    // Y con un sobre que dice ser del sello de P1: el servidor no usa el sello del cuerpo, usa el del código.
    const c = await w.cuerpoEnvio('P5', 'J|3-1', { mesa: '2' });
    c.sobre = await w.sobre(1, 'A', '2', w.personas.P1.sello, 'J|3-1');
    c.sello = w.personas.P1.sello;
    expect((await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo: c })).status).toBe(400);   // campo desconocido
    expect(await w.filas('envios')).toHaveLength(0);
  });

  it('un código válido cuyo sello no está en la lista de esa jornada: se rechaza', async () => {
    const w = await mundo(); await w.escenario();
    await w.registrar('P9');                                         // con código, pero sin mesa
    const r = await w.enviar('P9', 'J|3-1', { mesa: '1' });
    expect(r.status).toBe(403); expect(r.json.error).toBe('mesa_ajena');
    const yo = await w.yo('P9');
    expect(yo.json).toMatchObject({ jornada: 'abierta', grupo: null, mesa: null, lado: null, envio: null });
  });
});

describe('jornada abierta, cerrada o sin abrir', () => {
  it('sin abrir (sin lista de mesas): se rechaza', async () => {
    const w = await mundo(); await w.escenario();
    const r = await w.enviar('P1', 'J|3-1', { jornada: 2 });
    expect(r.status).toBe(409); expect(r.json.error).toBe('jornada_no_abierta');
    expect((await w.yo('P1', { jornada: 2 })).json.jornada).toBe('sin_abrir');
  });

  it('cerrada: se rechaza el envío y el jugador sigue viendo lo suyo, en solo lectura', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1');
    expect((await w.admin('POST', '/j/1/cierre', { cerrada: true })).status).toBe(200);
    const r = await w.enviar('P1', 'J|3-2');
    expect(r.status).toBe(409); expect(r.json.error).toBe('jornada_cerrada');
    const yo = await w.yo('P1');
    expect(yo.json.jornada).toBe('cerrada'); expect(yo.json.envio.marca).toBe(await w.marca(1, 'A', '1', 'J|3-1'));
    expect((await w.admin('POST', '/j/1/cierre', { cerrada: false })).status).toBe(200);
    expect((await w.enviar('P1', 'J|3-2')).status).toBe(200);
  });

  it('no se puede cambiar la lista de mesas de una jornada cerrada', async () => {
    const w = await mundo(); await w.escenario();
    await w.admin('POST', '/j/1/cierre', { cerrada: true });
    const r = await w.subirMesas(1, { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] } } });
    expect(r.status).toBe(409); expect(r.json.error).toBe('jornada_cerrada');
  });
});

describe('topes por código válido', () => {
  it('20 envíos al día; el 21.º espera, y a las 24 h vuelve', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    for (let i = 0; i < 20; i++) expect((await w.enviar('P1', 'J|3-' + (i % 3))).status).toBe(200);
    const r = await w.enviar('P1', 'J|1-3');
    expect(r.status).toBe(429); expect(r.json.error).toBe('limite_diario');
    expect((await w.enviar('P2', 'J|3-0')).status).toBe(200);        // otro código, otro cupo
    w.reloj.avanzar(24 * 3600000 + 1);
    expect((await w.enviar('P1', 'J|1-3')).status).toBe(200);
  });

  it('usado desde más de 3 redes en 24 h: aviso, sin bloquear', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    for (let red = 1; red <= 3; red++) expect((await w.yo('P1', { ip: w.ip(red) })).status).toBe(200);
    expect((await w.admin('GET', '/avisos')).json.avisos).toHaveLength(0);
    expect((await w.yo('P1', { ip: w.ip(4) })).status).toBe(200);    // cuarta red: sigue valiendo
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
    const av = (await w.admin('GET', '/avisos')).json.avisos;
    expect(av).toHaveLength(1);                                       // un solo aviso, no uno por petición
    expect(av[0]).toMatchObject({ tipo: 'codigo_varias_redes', detalle: w.personas.P1.sello });
    expect((await w.enviar('P1', 'J|3-1', { ip: w.ip(6) })).status).toBe(200);
  });
});

describe('un sello que cambia de grupo con el mismo número de mesa', () => {
  const lista = (extra = {}) => ({ A: { 1: { i: ['P2'], d: ['P3', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } }, B: { 1: { i: ['P1'], d: ['P9'] } }, ...extra });

  it('pasa de A/1 a B/1: el envío viejo queda descartado y puede enviar el nuevo sin atascarse en version_vieja', async () => {
    const w = await mundo(); await w.escenario(); await w.registrar('P9');
    expect((await w.enviar('P1', 'J|3-1')).json.version).toBe(1);
    expect((await w.subirMesas(1, lista())).status).toBe(200);
    const yo = await w.yo('P1');
    expect(yo.json).toMatchObject({ grupo: 'B', mesa: '1', lado: 'i', envio: null });
    const r = await w.enviar('P1', 'J|3-1', { grupo: 'B', mesa: '1', version: 0 });
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ version: 1, estado: 'revision', motivo: 'falta_pareja', lado: 'i' });
    const filas = (await w.filas('envios')).filter((f) => f.sello === w.personas.P1.sello).map((f) => `${f.grupo}/${f.mesa}:${f.estado}`).sort();
    expect(filas).toEqual(['A/1:descartado', 'B/1:revision']);
    // Y con el pareja de la mesa nueva se publica.
    expect((await w.enviar('P9', 'J|3-1', { grupo: 'B', mesa: '1', version: 0 })).json.estado).toBe('provisional');
    expect((await w.publico()).json.mesas.map((m) => `${m.grupo}/${m.mesa}`)).toEqual(['B/1']);
  });

  it('las reclamaciones también son por grupo: una en A/1 y otra en B/1 del mismo sello no chocan', async () => {
    const w = await mundo(); await w.escenario(); await w.registrar('P9');
    const aceptar = (grupo, nombre) => w.admin('POST', '/j/1/estado', { grupo, mesa: '1', sello: w.personas[nombre].sello, estado: 'aceptado' });
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');
    await aceptar('A', 'P1');
    expect((await w.enviar('P1', 'J|3-2', { version: (await w.yo('P1')).json.envio.version })).json.motivo).toBe('reclamacion');
    await w.subirMesas(1, lista());
    await w.enviar('P1', 'J|3-1', { grupo: 'B', mesa: '1', version: 0 }); await w.enviar('P9', 'J|3-1', { grupo: 'B', mesa: '1', version: 0 });
    await aceptar('B', 'P1');
    const r = await w.enviar('P1', 'J|1-3', { grupo: 'B', mesa: '1', version: (await w.yo('P1')).json.envio.version });
    expect(r.status).toBe(200); expect(r.json.motivo).toBe('reclamacion');
    expect((await w.filas('reclamaciones')).map((f) => f.grupo).sort()).toEqual(['A', 'B']);
  });
});
