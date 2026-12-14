// Quien tiene una entrada válida no puede saltarse la pausa del campeonato usándola desde muchas zonas.
//  (1) En pausa, una red admitida falla como mucho `fallosRedEnPausa` veces contando desde que empezó la pausa.
//  (2) Tope duro por campeonato: `topeDuroDia` fallos en 24 h para todos, admitidas incluidas; al llegar, nadie entra hasta que baje, y queda aviso.
import { describe, it, expect } from 'vitest';
import { mundo, DIA, MIN } from './ayuda.js';
import { LIMITES as L } from '../src/limites.js';

const H = L.fallosHora, G = L.globalDia, K = L.fallosRedEnPausa, T = L.topeDuroDia, REDES = G / H;
const Z = 10;                                       // zonas admitidas del ataque: G + Z × K queda por debajo del tope duro
const malo = (w, ip) => w.yo('P1', { ip, clave: w.mala });
const PAUSA = 'La entrada con la licencia está en pausa. Avisa a la mesa de control.';
const zona = (z) => 100 + z;                        // ip(100 + z): una red y una zona IPv4 distintas por z
const llenar = async (w, desde = 1) => { for (let red = desde; red < desde + REDES; red++) for (let i = 0; i < H; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(red)); } };

// Z zonas admitidas (cada una ha usado la clave buena de P1) y después G fallos desde redes limpias: el campeonato queda en pausa.
async function enPausa(w, Z) {
  for (let z = 1; z <= Z; z++) expect((await w.yo('P1', { ip: w.ip(zona(z)) })).status).toBe(200);
  await llenar(w);
  expect((await w.yo('P1', { ip: w.ip(250) })).status).toBe(503);
  expect(await w.filas('fallos')).toHaveLength(G);
}

describe('A1: en pausa, una red admitida falla como mucho K veces desde que empezó la pausa', () => {
  it(`el ataque de ${Z} zonas admitidas no mira más de ${K} claves por zona (${G} + ${Z} × ${K} fallos en total)`, async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, Z);
    for (let z = 1; z <= Z; z++) {
      const estados = [];
      for (let i = 0; i < K + 3; i++) { w.reloj.avanzar(1000); const r = await malo(w, w.ip(zona(z))); estados.push(r.status); if (r.status === 503) expect(r.json.mensaje).toBe(PAUSA); }
      expect(estados, 'zona ' + z).toEqual([...Array(K).fill(401), ...Array(3).fill(503)]);
    }
    expect(await w.filas('fallos')).toHaveLength(G + Z * K);
  });

  it('lo mismo con todas las peticiones a la vez', async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, Z);
    const r = await Promise.all(Array.from({ length: 200 }, (_, i) => malo(w, w.ip(zona(1 + (i % Z))))));
    expect(r.filter((x) => x.status === 401)).toHaveLength(Z * K);
    expect(r.filter((x) => x.status === 503)).toHaveLength(200 - Z * K);
    expect(await w.filas('fallos')).toHaveLength(G + Z * K);
  });

  it(`los fallos que una red hizo ANTES de la pausa no gastan sus ${K} de la pausa, y una red que ha gastado los ${K} deja de entrar hasta que acabe la pausa`, async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(200);
    w.reloj.avanzar(1000); expect((await malo(w, w.ip(150))).status).toBe(401);                                  // 1 antes de la pausa (más los de la pausa caben en su tope por hora)
    await llenar(w);
    for (let i = 0; i < K; i++) expect((await malo(w, w.ip(150))).status).toBe(401);
    expect((await malo(w, w.ip(150))).status).toBe(503);
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(503);          // ya no es una red admitida mientras dure la pausa
    // Reanudar lo levanta todo.
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(251) })).status).toBe(200);
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(200);          // aún le caben sus topes por red
  });
});

describe('A2: tope duro de fallos en 24 h por campeonato, admitidas incluidas', () => {
  const ZONAS = Math.floor((T - G) / K) + 1;           // las zonas admitidas que hacen falta para gastar todo el margen entre la pausa y el tope duro
  const ataque = async (w, Z, intentos, juntos) => {
    const peticiones = [];
    for (let z = 1; z <= Z; z++) for (let i = 0; i < intentos; i++) peticiones.push(() => malo(w, w.ip(zona(z))));
    if (juntos) return Promise.all(peticiones.map((f) => f()));
    const out = []; for (const f of peticiones) { w.reloj.avanzar(10); out.push(await f()); } return out;
  };

  it(`con ${ZONAS} zonas admitidas (${ZONAS} × ${K} > ${T - G} de margen) se para en ${T} fallos exactos, y nadie entra, ni con una clave buena`, async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, ZONAS);
    await ataque(w, ZONAS, K + 1, false);
    expect(await w.filas('fallos')).toHaveLength(T);
    for (const z of [1, 15, ZONAS]) { const r = await w.yo('P1', { ip: w.ip(zona(z)) }); expect(r.status).toBe(503); expect(r.json.mensaje).toBe(PAUSA); }
    expect((await w.enviar('P1', 'J|3-1', { ip: w.ip(zona(2)) })).status).toBe(503);
    const av = (await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json;
    expect(av.pausada).toBe(true);
    expect(av.avisos.filter((a) => a.tipo === 'tope_fallos_dia')).toHaveLength(1);
    // Hasta que baje: pasadas las 24 h de los fallos, vuelve.
    w.reloj.avanzar(DIA + 10 * MIN);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(200);
  });

  it(`lo mismo con todas las peticiones a la vez: ni un fallo más de ${T}`, async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, ZONAS);
    await ataque(w, ZONAS, K + 1, true);
    expect(await w.filas('fallos')).toHaveLength(T);
    expect((await w.yo('P1', { ip: w.ip(zona(3)) })).status).toBe(503);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json.avisos.filter((a) => a.tipo === 'tope_fallos_dia')).toHaveLength(1);
  });

  it(`reanudar no levanta el tope duro: ${T - G} fallos más tras reanudar y vuelve a cerrar a todos`, async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, 2);
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(251) })).status).toBe(200);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(200);
    for (let red = REDES + 1; red < REDES + 1 + (T - G) / H; red++) for (let i = 0; i < H; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(red)); }
    expect(await w.filas('fallos')).toHaveLength(T);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(503);
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(251) })).status).toBe(200);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(503);        // el panel no puede saltarse el tope duro
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json.pausada).toBe(true);
  });

  it(`${T - 1} fallos no cierran; el ${T}.º sí`, async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, ZONAS + 5);
    const faltan = T - 1 - G;                                              // los que quedan hasta uno antes del tope
    for (let z = 1, n = 0; n < faltan; z++) for (let i = 0; i < K && n < faltan; i++, n++) await malo(w, w.ip(zona(z)));
    expect(await w.filas('fallos')).toHaveLength(T - 1);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json.avisos.filter((a) => a.tipo === 'tope_fallos_dia')).toHaveLength(0);
    expect((await malo(w, w.ip(zona(ZONAS + 5)))).status).toBe(401);      // el último se mira y se apunta
    expect((await malo(w, w.ip(zona(ZONAS + 5)))).status).toBe(503);
    expect(await w.filas('fallos')).toHaveLength(T);
  });
});
