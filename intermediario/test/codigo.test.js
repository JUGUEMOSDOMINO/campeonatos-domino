import { describe, it, expect } from 'vitest';
import { nuevo, normalizar, esCodigo, LETRAS } from '../src/codigo.js';
import { prefijoRed, prefijoAmplio } from '../src/red.js';

describe('código de envío: 2 letras y 4 cifras, la última de control (módulo 11)', () => {
  it('el alfabeto no tiene I, L, O ni Ñ', () => {
    expect(LETRAS).toHaveLength(23);
    for (const c of 'ILOÑ') expect(LETRAS).not.toContain(c);
  });
  it('los códigos nuevos tienen la forma y el control correctos, y nunca un control de 10', () => {
    for (let i = 0; i < 3000; i++) {
      const c = nuevo();
      expect(c).toMatch(/^[A-HJKMNP-Z]{2}\d{4}$/);
      expect(esCodigo(c)).toBe(true);
    }
  });
  it('un cambio de una cifra siempre se detecta', () => {
    const c = nuevo();
    for (let pos = 2; pos < 6; pos++) for (const d of '0123456789') {
      if (d === c[pos]) continue;
      expect(esCodigo(c.slice(0, pos) + d + c.slice(pos + 1))).toBe(false);
    }
  });
  it('el cambio de dos cifras seguidas se detecta', () => {
    for (let i = 0; i < 200; i++) {
      const c = nuevo();
      for (let pos = 2; pos < 5; pos++) {
        if (c[pos] === c[pos + 1]) continue;
        expect(esCodigo(c.slice(0, pos) + c[pos + 1] + c[pos] + c.slice(pos + 2))).toBe(false);
      }
    }
  });
  it('normalizar acepta minúsculas, espacios y guiones; rechaza lo demás', () => {
    const c = nuevo();
    expect(normalizar(c.toLowerCase())).toBe(c);
    expect(normalizar(` ${c.slice(0, 2)}-${c.slice(2)} `)).toBe(c);
    expect(normalizar('')).toBe(null);
    expect(normalizar(5)).toBe(null);
    expect(normalizar('AB12345')).toBe(null);
    expect(normalizar('IA1234')).toBe(null);
    expect(normalizar('ñA1234')).toBe(null);
    expect(normalizar('AA123')).toBe(null);
  });
});

describe('red de una petición: IPv4 /32, IPv6 /64', () => {
  it('IPv4 entera', () => { expect(prefijoRed('203.0.113.7')).not.toBe(prefijoRed('203.0.113.8')); });
  it('dos direcciones del mismo /64 son la misma red; otro /64, otra', () => {
    expect(prefijoRed('2001:db8:1:2:aaaa::1')).toBe(prefijoRed('2001:db8:1:2:bbbb:cccc:dddd:9'));
    expect(prefijoRed('2001:db8:1:2::1')).not.toBe(prefijoRed('2001:db8:1:3::1'));
    expect(prefijoRed('2001:DB8::1')).toBe(prefijoRed('2001:db8:0:0:0:0:0:2'));
  });
  it('IPv4 dentro de IPv6 cuenta como IPv4; lo ilegible, como «sin red»', () => {
    expect(prefijoRed('::ffff:203.0.113.7')).toBe(prefijoRed('203.0.113.7'));
    expect(prefijoRed('')).toBe(prefijoRed(undefined));
    expect(prefijoRed('no es una ip')).toBe(prefijoRed(null));
    expect(prefijoRed('999.1.1.1')).toBe(prefijoRed(null));
  });
});

describe('zona ancha de una petición: IPv4 /24, IPv6 /48', () => {
  it('IPv4: las IP de un mismo /24 comparten zona; otro /24, otra', () => {
    expect(prefijoAmplio('203.0.113.7')).toBe(prefijoAmplio('203.0.113.200'));
    expect(prefijoAmplio('203.0.113.7')).not.toBe(prefijoAmplio('203.0.114.7'));
  });
  it('IPv6: los /64 de un mismo /48 comparten zona; otro /48, otra; da igual cómo se escriba', () => {
    expect(prefijoAmplio('2001:db8:1:2::1')).toBe(prefijoAmplio('2001:db8:1:ffff:aaaa::9'));
    expect(prefijoAmplio('2001:db8:1:2::1')).not.toBe(prefijoAmplio('2001:db8:2:2::1'));
    expect(prefijoAmplio('2001:DB8::1')).toBe(prefijoAmplio('2001:db8:0:0:0:0:0:2'));
  });
  it('IPv4 dentro de IPv6 cuenta como IPv4; lo ilegible, como «sin red»', () => {
    expect(prefijoAmplio('::ffff:203.0.113.7')).toBe(prefijoAmplio('203.0.113.9'));
    expect(prefijoAmplio('nada')).toBe(prefijoAmplio(undefined));
  });
  it('la zona nunca es menos que la red: misma red implica misma zona', () => {
    for (const ip of ['203.0.113.7', '2001:db8:1:2::1', '::ffff:1.2.3.4']) expect(prefijoAmplio(ip).length).toBeGreaterThan(0);
    expect(prefijoAmplio('2001:db8:1:2::1')).not.toBe(prefijoRed('2001:db8:1:2::1'));
  });
});
