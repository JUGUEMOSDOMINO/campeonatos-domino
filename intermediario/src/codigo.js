// Código personal de envío: 2 letras y 4 cifras, la última de control. Sin I, L, O ni Ñ; las minúsculas valen.
// Control = (1·L1 + 2·L2 + 3·c1 + 4·c2 + 5·c3) módulo 11, con las letras valiendo su posición (A = 0) en el alfabeto de 23.
// Los que darían 10 no se usan. Detecta cualquier cambio de una cifra y el cambio de dos cifras distintas seguidas;
// en las letras, un cambio entre dos letras que distan 11 o 22 posiciones no se detecta (11 es primo y hay 23 letras: no se puede evitar).
export const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const FORMA = /^[A-HJKMNP-Z]{2}\d{4}$/;

const control = (cinco) => { let s = 0; for (let i = 0; i < 5; i++) s += (i + 1) * (i < 2 ? LETRAS.indexOf(cinco[i]) : +cinco[i]); return s % 11; };
export const esCodigo = (c) => typeof c === 'string' && FORMA.test(c) && control(c.slice(0, 5)) === +c[5];

// Lo que escribe una persona → mayúsculas, sin espacios ni guiones. No comprueba nada: el servidor hace el mismo trabajo con todo.
export const forma = (t) => (typeof t === 'string' ? t.replace(/[\s-]+/g, '').toUpperCase() : '');
export function normalizar(t) { const c = forma(t); return typeof t === 'string' && t.length <= 40 && esCodigo(c) ? c : null; }

function alAzar(n) {   // entero uniforme en [0, n) sin sesgo
  const tope = 256 - (256 % n), u = new Uint8Array(1);
  do crypto.getRandomValues(u); while (u[0] >= tope);
  return u[0] % n;
}
export function nuevo() {
  for (;;) {
    const cinco = LETRAS[alAzar(23)] + LETRAS[alAzar(23)] + alAzar(10) + alAzar(10) + alAzar(10);
    const k = control(cinco);
    if (k < 10) return cinco + k;
  }
}
