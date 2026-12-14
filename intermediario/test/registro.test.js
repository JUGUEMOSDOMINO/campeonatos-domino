// Lo que el servicio escribe (consola, registros de Cloudflare): ni licencias, ni claves, ni tokens, ni IP, ni cuerpos.
import { describe, it, expect, vi, afterEach } from 'vitest';
import wrangler from '../wrangler.toml?raw';
import { mundo, azarTexto } from './ayuda.js';

const fuentes = import.meta.glob('../src/*.js', { query: '?raw', import: 'default', eager: true });

describe('registros', () => {
  afterEach(() => vi.restoreAllMocks());

  it('wrangler.toml apaga observability: Cloudflare no guarda registros con IP ni cabeceras', () => {
    expect(wrangler).toMatch(/^\[observability\]\s*\nenabled\s*=\s*false\s*$/m);
    expect(wrangler).not.toMatch(/enabled\s*=\s*true/);
  });

  it('en src/ todo console.* lleva un texto fijo entre comillas y nada más (sin variables, sin concatenar)', () => {
    let llamadas = 0;
    for (const [fichero, codigo] of Object.entries(fuentes)) {
      for (const m of codigo.matchAll(/console\s*\.\s*\w+\s*\(([^)]*)\)/g)) {
        llamadas++;
        expect(m[1].trim(), fichero).toMatch(/^'[^'$`+\\]*'$/);
      }
      expect(codigo, fichero).not.toMatch(/\bconsole\b(?!\s*\.\s*error\s*\()/);
    }
    expect(llamadas).toBeGreaterThan(0);
  });

  it('con peticiones buenas, malas y rotas, nada de lo sensible sale por consola', async () => {
    const espias = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const w = await mundo(); await w.escenario();
    const ip = '203.0.113.99', ip6 = '2001:db8:abcd:1234::77', marcador = 'CUERPO-SECRETO-' + azarTexto(6);
    await w.yo('P1', { ip });
    await w.yo('P1', { ip: ip6, clave: w.mala });
    await w.enviar('P1', 'J|3-1', { ip });
    await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { crudo: '{' + marcador, ip });
    await w.llamar('POST', `/v1/t/${w.torneo}/j/1/envio`, { cuerpo: { clave: w.personas.P1.clave, basura: marcador }, ip });
    await w.admin('GET', '/avisos', undefined, { token: 'token-malo-' + marcador, ip: ip6 });
    await w.admin('GET', '/avisos', undefined, { ip });
    // Un error interno de verdad (sin PEPPER): la ruta que sí escribe en la consola.
    const sinPepper = { ...w.entorno, PEPPER: undefined };
    const r = await w.app.fetch(new Request(`https://x.invalid/v1/t/${w.torneo}/j/1/yo`, { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': ip, Origin: 'https://juguemosdomino.github.io' }, body: JSON.stringify({ codigo: w.personas.P1.cuatro, marcador }) }), sinPepper, { waitUntil() {} });
    expect(r.status).toBe(500);
    const todo = JSON.stringify(espias.flatMap((e) => e.mock.calls));
    for (const secreto of [w.personas.P1.cuatro, w.personas.P1.clave, w.token, w.pepper, ip, '2001:db8', marcador, w.personas.P1.sello]) expect(todo).not.toContain(secreto);
  });

  it('un error de la base de datos con valores dentro no se copia a la consola', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const w = await mundo(); await w.escenario();
    const secreto = 'SECRETO-' + azarTexto(6);
    const roto = { ...w.entorno, DB: { prepare: () => { throw new Error('fallo con ' + secreto + ' ' + w.personas.P1.cuatro); }, batch: () => { throw new Error(secreto); } } };
    const r = await w.app.fetch(new Request(`https://x.invalid/v1/t/${w.torneo}/j/1/yo`, { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '203.0.113.98' }, body: JSON.stringify({ clave: w.personas.P1.clave }) }), roto, { waitUntil() {} });
    expect(r.status).toBe(500);
    expect(JSON.stringify(espia.mock.calls)).not.toContain(secreto);
    expect(JSON.stringify(espia.mock.calls)).not.toContain(w.personas.P1.cuatro);
    expect(await r.text()).not.toContain(secreto);
  });
});
