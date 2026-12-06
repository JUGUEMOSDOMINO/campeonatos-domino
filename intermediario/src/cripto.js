// HMAC, SHA-256 y base64url con WebCrypto (lo que da Workers; sin dependencias).
const enc = new TextEncoder();

export function aB64url(u) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deB64url(t) {
  if (typeof t !== 'string' || !/^[A-Za-z0-9_-]*$/.test(t) || t.length % 4 === 1) return null;
  try {
    const s = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  } catch (e) { return null; }
}
// 16 bytes en su forma canónica (22 caracteres): un sello o una marca. Una sola escritura posible por valor.
export function esB64url16(t) {
  const u = deB64url(t);
  return !!u && u.length === 16 && aB64url(u) === t;
}

let ultima = { secreto: null, clave: null };
async function claveHmac(secreto) {
  if (typeof secreto !== 'string' || secreto.length < 16) throw new Error('configuracion');
  if (ultima.secreto !== secreto) ultima = { secreto, clave: await crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) };
  return ultima.clave;
}
// HMAC-SHA-256 completo en base64url (43 caracteres): huellas de códigos y de redes.
export async function huella(secreto, texto) {
  const clave = await claveHmac(secreto);
  return aB64url(new Uint8Array(await crypto.subtle.sign('HMAC', clave, enc.encode(texto))));
}

const sha256 = async (t) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t)));
function iguales(a, b) {            // tiempo constante para dos arreglos del mismo largo
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
// ¿Es este token el que tiene esa huella (SHA-256 en hexadecimal)? Se comparan las dos huellas, siempre del mismo largo.
export async function tokenValido(token, huellaHex) {
  if (typeof huellaHex !== 'string' || !/^[0-9a-f]{64}$/i.test(huellaHex)) throw new Error('configuracion');
  const esperada = Uint8Array.from(huellaHex.match(/../g), (h) => parseInt(h, 16));
  return iguales(await sha256(typeof token === 'string' ? token : ''), esperada);
}
