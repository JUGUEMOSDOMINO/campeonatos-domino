// GitHub simulado en memoria para las pruebas de assets/mesa.js que no necesitan navegador. Tres repositorios (web, borradores y programas-domino), la web siempre cifrada con la clave de la prueba.
// Como GitHub de verdad: un PUT sin sha sobre un archivo que ya existe da 422; con un sha que no es el actual, 409; un DELETE con otro sha, 409.
// Ganchos para las carreras: `antesDeEscribir(metodo, repo, ruta)` se llama justo antes de procesar un PUT o un DELETE (aquí otra mesa puede escribir primero) y `trasLeer(repo, ruta)` justo después de un GET de un archivo.
// Todo inventado. Uso: const s = await simular(); (carga globalThis.Cifra, Mesa y fetch).
const crypto = require('crypto');
globalThis.Cifra = globalThis.Cifra || require('../assets/cifra.js');
globalThis.Contrato = globalThis.Contrato || require('../assets/contrato.js');
globalThis.Persona = globalThis.Persona || require('../assets/persona.js');
globalThis.Nombres = globalThis.Nombres || require('../assets/nombres.js');
globalThis.Archivos = globalThis.Archivos || require('../assets/archivos.js');
const M = require('../assets/mesa.js');

const WEB = 'campeonatos-domino', BORR = 'campeonatos-borradores', PROG = 'programas-domino';
const CONTRASENA = 'contraseña de la web de prueba';
const TOKEN = 'ghp_TOKEN_DE_PRUEBA';

async function simular() {
  const cj = await Cifra.crearClaveJson(CONTRASENA);
  const s = { repos: { [WEB]: new Map(), [BORR]: new Map(), [PROG]: new Map() }, llamadas: [], escrituras: [], cabeceras: [], fallar: null, sinShaDa: 422, antesDeEscribir: null, trasLeer: null, n: 0, clave: cj.clave, cj, enClaro: [] };
  s.poner = (repo, r, texto) => { s.repos[repo].set(r, { sha: crypto.createHash('sha1').update(String(++s.n)).digest('hex'), texto }); };
  s.ponerWeb = async (r, texto) => s.poner(WEB, r, JSON.stringify(await Cifra.cifrarTexto(s.clave, texto)) + '\n');
  s.web = async (r, k) => { const f = s.repos[WEB].get(r); return f ? JSON.parse(new TextDecoder().decode(await Cifra.descifrar(k || s.clave, JSON.parse(f.texto)))) : null; };
  s.poner(WEB, 'datos/clave.json', JSON.stringify(cj.json));
  globalThis.fetch = async (url, op = {}) => {
    const u = new URL(url), metodo = op.method || 'GET';
    s.cabeceras.push({ url: String(url), auth: op.headers && op.headers.Authorization });
    const m = /^\/repos\/JUGUEMOSDOMINO\/([^/]+)\/contents\/(.*)$/.exec(u.pathname);
    const res = (estado, o) => ({ ok: estado < 300, status: estado, json: async () => o });
    const mr = /^\/repos\/JUGUEMOSDOMINO\/([^/]+)$/.exec(u.pathname);
    if (mr && s.repos[mr[1]]) return res(200, { permissions: { push: true } });
    if (!m || !s.repos[m[1]]) return res(404, {});
    const repo = s.repos[m[1]], r = decodeURIComponent(m[2]);
    s.llamadas.push({ metodo, repo: m[1], ruta: r });
    const forzado = s.fallar && s.fallar(metodo, m[1], r);
    if (forzado) return res(forzado, {});
    if (metodo === 'GET') {
      const f = repo.get(r);
      if (f) { const salida = res(200, { sha: f.sha, content: Buffer.from(f.texto).toString('base64') }); if (s.trasLeer) await s.trasLeer(m[1], r); return salida; }
      const hijos = new Map();
      for (const k of repo.keys()) if (k.startsWith(r + '/')) { const resto = k.slice(r.length + 1), nombre = resto.split('/')[0]; hijos.set(nombre, { name: nombre, type: resto.includes('/') ? 'dir' : 'file' }); }
      return hijos.size ? res(200, [...hijos.values()]) : res(404, {});
    }
    if (s.antesDeEscribir) await s.antesDeEscribir(metodo, m[1], r);
    const c = JSON.parse(op.body), f = repo.get(r);
    if (metodo === 'PUT') {
      s.escrituras.push({ metodo, repo: m[1], ruta: r, sha: c.sha || null, existia: !!f });
      if (f && !c.sha) return res(s.sinShaDa, {});   // sinShaDa: 422 como GitHub; las pruebas pueden poner 409 para ver que también se maneja
      if (f && c.sha !== f.sha) return res(409, {});
      if (!f && c.sha) return res(422, {});
      const texto = Buffer.from(c.content, 'base64').toString('utf8');
      if (m[1] === WEB && r !== 'datos/clave.json' && !Cifra.esSobreTexto(texto)) s.enClaro.push(r);
      s.poner(m[1], r, texto);
      return res(201, {});
    }
    if (metodo === 'DELETE') { s.escrituras.push({ metodo, repo: m[1], ruta: r, sha: c.sha || null, existia: !!f }); if (!f) return res(404, {}); if (c.sha !== f.sha) return res(409, {}); repo.delete(r); return res(200, {}); }
    return res(405, {});
  };
  M.token.usar(TOKEN);
  await M.estadoClave();
  if (!(await M.abrirClave(CONTRASENA, false))) throw new Error('la contraseña de la prueba no abre la web simulada');
  return s;
}
module.exports = { simular, M, WEB, BORR, PROG, CONTRASENA, TOKEN };
