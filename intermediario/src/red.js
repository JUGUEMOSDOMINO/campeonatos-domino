// La «red» de una petición, de dos tamaños:
//   - prefijoRed:    IPv4 entera (/32) o IPv6 por su /64.
//   - prefijoAmplio: IPv4 por su /24 o IPv6 por su /48 (la zona: un atacante con muchas redes pequeñas dentro de una misma).
// Lo ilegible cuenta como una sola red («sin red»: el caso más estricto).
const SIN_RED = 'sin-red';
const v4 = (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every((n) => +n <= 255) ? s.split('.').map(Number).join('.') : null;

// → { v: 4, octetos: [a, b, c, d] } | { v: 6, grupos: [8 grupos de 4 cifras hexadecimales] } | null
function leer(ip) {
  if (typeof ip !== 'string') return null;
  const s = ip.trim().toLowerCase();
  const directa = v4(s);
  if (directa) return { v: 4, octetos: directa.split('.') };
  const mapeada = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (mapeada && v4(mapeada[1])) return { v: 4, octetos: v4(mapeada[1]).split('.') };
  if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(':')) return null;
  const mitades = s.split('::');
  if (mitades.length > 2) return null;
  const trozos = (t) => (t === '' ? [] : t.split(':'));
  let izq = trozos(mitades[0]), der = mitades.length === 2 ? trozos(mitades[1]) : [];
  const ultimo = (mitades.length === 2 ? der : izq);
  if (ultimo.length && ultimo[ultimo.length - 1].includes('.')) {      // IPv4 al final
    const q = v4(ultimo.pop());
    if (!q) return null;
    const [a, b, c, d] = q.split('.').map(Number);
    ultimo.push(((a << 8) | b).toString(16), ((c << 8) | d).toString(16));
  }
  let grupos;
  if (mitades.length === 2) {
    const faltan = 8 - izq.length - der.length;
    if (faltan < 1) return null;
    grupos = [...izq, ...Array(faltan).fill('0'), ...der];
  } else grupos = izq;
  if (grupos.length !== 8 || !grupos.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return { v: 6, grupos: grupos.map((g) => g.padStart(4, '0')) };
}

export function prefijoRed(ip) {
  const p = leer(ip);
  return !p ? SIN_RED : p.v === 4 ? '4:' + p.octetos.join('.') : '6:' + p.grupos.slice(0, 4).join(':');
}

export function prefijoAmplio(ip) {
  const p = leer(ip);
  return !p ? SIN_RED : p.v === 4 ? '4:' + p.octetos.slice(0, 3).join('.') : '6:' + p.grupos.slice(0, 3).join(':');
}
