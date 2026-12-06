// La «red» de una petición: IPv4 entera (/32) o IPv6 por su /64. Lo ilegible cuenta como una sola red («sin red»: el caso más estricto).
const SIN_RED = 'sin-red';
const v4 = (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every((n) => +n <= 255) ? s.split('.').map(Number).join('.') : null;

export function prefijoRed(ip) {
  if (typeof ip !== 'string') return SIN_RED;
  const s = ip.trim().toLowerCase();
  const directa = v4(s);
  if (directa) return '4:' + directa;
  const mapeada = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (mapeada && v4(mapeada[1])) return '4:' + v4(mapeada[1]);
  if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(':')) return SIN_RED;
  const mitades = s.split('::');
  if (mitades.length > 2) return SIN_RED;
  const trozos = (t) => (t === '' ? [] : t.split(':'));
  let izq = trozos(mitades[0]), der = mitades.length === 2 ? trozos(mitades[1]) : [];
  const ultimo = (mitades.length === 2 ? der : izq);
  if (ultimo.length && ultimo[ultimo.length - 1].includes('.')) {      // IPv4 al final
    const q = v4(ultimo.pop());
    if (!q) return SIN_RED;
    const [a, b, c, d] = q.split('.').map(Number);
    ultimo.push(((a << 8) | b).toString(16), ((c << 8) | d).toString(16));
  }
  let grupos;
  if (mitades.length === 2) {
    const faltan = 8 - izq.length - der.length;
    if (faltan < 1) return SIN_RED;
    grupos = [...izq, ...Array(faltan).fill('0'), ...der];
  } else grupos = izq;
  if (grupos.length !== 8 || !grupos.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return SIN_RED;
  return '6:' + grupos.slice(0, 4).map((g) => g.padStart(4, '0')).join(':');
}
