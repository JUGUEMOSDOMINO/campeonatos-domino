// Ninguna persona real en los archivos públicos EN CLARO (HTML, JS, JSON, ejemplos y pruebas).
// Cada persona (licencia, nombre, apellidos, teléfono) tiene que cumplir es_ficticio. Si no, falla diciendo archivo y campo, NUNCA el valor.
// datos/ no se descifra (allí hay datos reales cifrados a propósito): solo se comprueba que cada archivo sigue siendo un sobre cifrado.
// No usa contraseña ni navegador. Uso: node pruebas/probar_sin_personas_reales.cjs
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const raiz = path.join(__dirname, '..');

// Personas de ejemplo anteriores al 08/12, inventadas (confirmado por Jeel). No añadir: las nuevas deben llevar la marca de ficticio.
// pruebas/personas_ejemplo_heredadas.json solo guarda huellas (sha256 de «nombre|apellido1|apellido2» en minúsculas, sin tildes ni espacios sobrantes).
// Una persona con huella en la lista queda exenta entera. La lista solo puede encoger: si tiene más huellas que MAX_HEREDADAS, la prueba falla.
const MAX_HEREDADAS = 177; // número de huellas el día que se congeló la lista
const norma = (x) => String(x == null ? '' : x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const huella = (n, a1, a2) => crypto.createHash('sha256').update([n, a1, a2].map(norma).join('|')).digest('hex');
const leerHeredadas = () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'personas_ejemplo_heredadas.json'), 'utf8')).huellas || []; } catch (e) { return []; } };
const listaCrece = (huellas) => huellas.length > MAX_HEREDADAS;
let heredadas = new Set(leerHeredadas());


// MANTENER IGUAL que tools/ficticios/ficticios.py del repositorio privado JUGUEMOSDOMINO/programas-domino.
// Ficticio = licencia vacía, de 90001 a 99999 o «46/ 9001» a «46/ 9999» (con o sin espacio tras la barra); nombre, 1er apellido y 2º apellido con la misma inicial (sin tildes);
// teléfono con la forma ^600000\d{3}$. Los no federados llevan licencia vacía y solo se les exige nombre y teléfono.
const inicial = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().charAt(0).toLowerCase();
const vacio = (v) => v === undefined || v === null || String(v).trim() === '';
// Devuelve la lista de campos que incumplen (vacía = ficticia). Un campo ausente no se inventa: solo se juzga lo que hay,
// salvo el nombre, que toda persona necesita.
function noFicticios(p) {
  const mal = [];
  if (vacio(p.nombre)) mal.push('nombre');
  const nombres = ['nombre', 'apellido1', 'apellido2'].filter((k) => !vacio(p[k]));
  if (new Set(nombres.map((k) => inicial(p[k]))).size > 1) for (const k of nombres) if (!mal.includes(k)) mal.push(k);
  if (!vacio(p.licencia)) {
    const l = String(p.licencia).trim();
    // 90001-99999, o la forma de la web «46/ 9001»-«46/ 9999» (con o sin espacio tras la barra)
    const bien = (/^\d{5}$/.test(l) && +l >= 90001 && +l <= 99999) || (/^46\/ ?9\d{3}$/.test(l) && +l.slice(-4) >= 9001);
    if (!bien) mal.push('licencia');
  }
  if (!vacio(p.telefono) && !/^600000\d{3}$/.test(String(p.telefono).trim())) mal.push('telefono');
  return mal;
}
const esFicticio = (p) => noFicticios(p).length === 0;

// ---- Recorrido de JSON: personas = objetos con nombre y apellido1 (o j1_/j2_/entra_/sale_ + _nombre/_apellido1) ----
const PREF = ['', 'j1_', 'j2_', 'entra_', 'sale_'];
const CAMPOS = ['nombre', 'apellido1', 'apellido2', 'licencia', 'telefono'];
function personasDeObjeto(o) {
  const r = [];
  for (const pf of PREF) {
    const p = {}; let hay = false;
    for (const k of CAMPOS) if (pf + k in o) { p[k] = o[pf + k]; p['_c_' + k] = pf + k; hay = true; }
    // Persona solo si hay apellido (distingue de torneo.nombre, grupos, etc.) o licencia/teléfono sueltos
    // un hueco (todo vacío, p. ej. el 2.º jugador de un campeonato individual) no es una persona
    if (hay && CAMPOS.some((k) => !vacio(p[k])) && (('apellido1' in p) || ('licencia' in p) || ('telefono' in p))) r.push({ pf, p });
  }
  return r;
}
function recorre(o, ruta, fallo) {
  if (Array.isArray(o)) { o.forEach((v, i) => recorre(v, ruta + '[' + i + ']', fallo)); return; }
  if (!o || typeof o !== 'object') return;
  for (const { p } of personasDeObjeto(o)) {
    const q = {}; for (const k of CAMPOS) if (k in p) q[k] = p[k];
    if (heredadas.has(huella(q.nombre, q.apellido1, q.apellido2))) continue;
    // los campos de nombre (sin apellido1, p. ej. «entra_nombre» solo) no cuentan; el nombre es obligatorio solo si hay apellido o licencia
    for (const c of noFicticios(q)) fallo(ruta + '.' + (p['_c_' + c] || c));
  }
  // «contacto» (cadena con nombre de persona): iniciales de todas las palabras iguales
  if (typeof o.contacto === 'string' && o.contacto.trim()) {
    const pal = o.contacto.trim().split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)); // solo palabras con mayúscula: «Mesa de control de ejemplo» no es una persona
    if (pal.length > 1 && new Set(pal.map(inicial)).size > 1 && !heredadas.has(huella(o.contacto, '', ''))) fallo(ruta + '.contacto');
  }
  for (const [k, v] of Object.entries(o)) recorre(v, ruta ? ruta + '.' + k : k, fallo);
}

// ---- HTML y JS: literales de objeto y números sueltos de licencia/teléfono ----
function revisaTexto(txt, fallo) {
  const lit = /\{[^{}]*\bapellido1\b[^{}]*\}/g; let m;
  while ((m = lit.exec(txt))) {
    const o = {};
    for (const kv of m[0].matchAll(/["']?(\w+)["']?\s*:\s*(?:"([^"]*)"|'([^']*)'|(\d+))/g)) o[kv[1]] = kv[2] ?? kv[3] ?? kv[4];
    if (vacio(o.nombre)) continue; // el nombre no es un texto escrito (variable, función…): no se puede juzgar aquí
    recorre(o, 'literal', (c) => fallo('literal de persona, campo ' + c.replace(/^literal\./, '')));
  }
  if (/\blicencia\w*["']?\s*[:=]\s*["']?(?!9\d{4}\b)\d{5,6}\b/i.test(txt)) fallo('licencia con número que no es 90001-99999');
  if (/\b(?:tel[eé]fono|tlf|movil|móvil)\w*["']?\s*[:=]\s*["']?(?!600000\d{3}\b)[6-9]\d{8}\b/i.test(txt)) fallo('teléfono con forma que no es 600000xxx');
}

// ---- Archivos públicos en claro ----
const NO_RECORRER = /^(datos\/|node_modules\/|intermediario\/|\.github\/)|package-lock\.json$|\.min\.js$|probar_sin_personas_reales\.cjs$/;
function revisaArchivos() {
  const lista = execFileSync('git', ['ls-files', '-z'], { cwd: raiz }).toString().split('\0')
    .filter((f) => f && /\.(html|js|cjs|json)$/i.test(f) && !NO_RECORRER.test(f) && fs.existsSync(path.join(raiz, f)));
  const fallos = [];
  for (const f of lista) {
    const txt = fs.readFileSync(path.join(raiz, f), 'utf8');
    const ff = (c) => fallos.push(f + ' -> ' + c);
    if (/\.json$/i.test(f)) { try { recorre(JSON.parse(txt), '', (c) => ff(c)); } catch (e) { ff('JSON ilegible'); } }
    else revisaTexto(txt, ff);
  }
  return { n: lista.length, fallos };
}

// ---- datos/: solo sobres cifrados ----
function revisaDatos() {
  const mal = [];
  const lista = execFileSync('git', ['ls-files', '-z', 'datos'], { cwd: raiz }).toString().split('\0').filter(Boolean);
  for (const f of lista) {
    if (/(^|\/)clave\.json$/.test(f) || /(^|\/)\.gitkeep$/.test(f)) continue;
    const b = fs.readFileSync(path.join(raiz, f));
    const sobre = (t) => { try { const j = JSON.parse(t); return !!(j && j.v && typeof j.iv === 'string' && typeof j.ct === 'string' && Object.keys(j).every((k) => ['v', 'iv', 'ct'].includes(k))); } catch (e) { return false; } };
    if (/\.cifrado$/.test(f)) { if (!sobre(b.toString('utf8'))) mal.push(f + ' -> no es un sobre cifrado'); continue; }
    if (!/\.json$/.test(f)) { mal.push(f + ' -> tipo no permitido'); continue; }
    try { const j = JSON.parse(b.toString('utf8')); if (!(j && j.v && typeof j.iv === 'string' && typeof j.ct === 'string' && Object.keys(j).every((k) => ['v', 'iv', 'ct'].includes(k)))) mal.push(f + ' -> no es un sobre cifrado'); }
    catch (e) { mal.push(f + ' -> no es un sobre cifrado'); }
  }
  return { n: lista.length, mal };
}

// ---- Pruebas de la prueba (personas inventadas) ----
let ok = 0;
const caso = (nombre, cond) => { if (!cond) { console.error('FALLA la prueba de la prueba: ' + nombre); process.exit(1); } ok++; console.log('  ok  ' + nombre); };
caso('ficticia entera pasa', esFicticio({ licencia: '90001', nombre: 'Berta', apellido1: 'Bosque', apellido2: 'Brisa', telefono: '600000123' }));
caso('no federado (sin licencia) con nombre y teléfono pasa', esFicticio({ licencia: '', nombre: 'Carla', apellido1: 'Cuesta', telefono: '600000999' }));
caso('licencia 99999 pasa; inicial con tilde pasa', esFicticio({ licencia: '99999', nombre: 'Álvaro', apellido1: 'Alba', apellido2: 'Arce' }));
caso('de forma real falla (iniciales distintas)', !esFicticio({ nombre: 'Mario', apellido1: 'Pérez', apellido2: 'Gómez', licencia: '', telefono: '600000001' }));
caso('a medias falla (solo el teléfono con marca)', !esFicticio({ nombre: 'Mario', apellido1: 'Pérez', telefono: '600000001' }));
caso('a medias falla (teléfono con marca, sin nombre)', !esFicticio({ telefono: '600000001' }));
caso('licencia real falla', !esFicticio({ licencia: '12345', nombre: 'Berta', apellido1: 'Bosque', apellido2: 'Brisa', telefono: '600000123' }));
caso('licencia 46/ 9001 y 46/9999 pasan; 46/ 9000 y 46/ 0101 fallan', esFicticio({ licencia: '46/ 9001', nombre: 'Berta', apellido1: 'Bosque' }) && esFicticio({ licencia: '46/9999', nombre: 'Berta', apellido1: 'Bosque' }) && !esFicticio({ licencia: '46/ 9000', nombre: 'Berta', apellido1: 'Bosque' }) && !esFicticio({ licencia: '46/ 0101', nombre: 'Berta', apellido1: 'Bosque' }));
caso('licencia 90000 y 100000 fallan', !esFicticio({ licencia: '90000', nombre: 'Berta', apellido1: 'Bosque' }) && !esFicticio({ licencia: '100000', nombre: 'Berta', apellido1: 'Bosque' }));
caso('teléfono real falla', !esFicticio({ nombre: 'Berta', apellido1: 'Bosque', telefono: '612345678' }));
// El recorrido da archivo+campo y nunca el valor
{
  const out = []; recorre({ participantes: [{ nombre: 'Mario', apellido1: 'Pérez', licencia: '12345' }, { j1_nombre: 'Berta', j1_apellido1: 'Bosque', j2_nombre: 'Berta', j2_apellido1: 'Bosque' }] }, '', (c) => out.push(c));
  caso('el recorrido señala campos de JSON (nombre, apellido1, licencia) y nada del valor', out.join('|') === 'participantes[0].nombre|participantes[0].apellido1|participantes[0].licencia' && !/Mario|P[eé]rez|12345/.test(out.join('')));
  const t = []; revisaTexto('const x = {nombre:"Mario", apellido1:"Pérez", licencia:"12345"};', (c) => t.push(c));
  caso('el recorrido señala literales de HTML/JS sin dar valores', t.length >= 3 && !/Mario|P[eé]rez|12345/.test(t.join('')));
  const bien = []; revisaTexto('const x = {nombre:"Berta", apellido1:"Bosque", licencia:"90010"};', (c) => bien.push(c));
  caso('un literal ficticio de HTML/JS pasa', bien.length === 0);
}

// Lista congelada: pasa una persona heredada; falla una nueva sin marca aunque se parezca; falla si la lista crece
{
  const mal = (o) => { const out = []; recorre(o, '', (c) => out.push(c)); return out.length; };
  const antes = heredadas;
  heredadas = new Set([huella('Berta', 'Bosque', 'Ruiz')]);
  caso('una persona heredada (en la lista) pasa aunque no lleve la marca', mal({ nombre: 'Berta', apellido1: 'Bosque', apellido2: 'Ruiz' }) === 0);
  caso('la huella ignora tildes, mayúsculas y espacios sobrantes', mal({ nombre: ' BÉRTA ', apellido1: 'bosque', apellido2: ' Ruiz' }) === 0);
  caso('una persona nueva sin marca falla aunque se parezca a una heredada', mal({ nombre: 'Berta', apellido1: 'Bosque', apellido2: 'Ruiza' }) > 0 && mal({ nombre: 'Berto', apellido1: 'Bosque', apellido2: 'Ruiz' }) > 0);
  heredadas = antes;
  caso('la lista no crece: con una huella de más falla', listaCrece(new Array(MAX_HEREDADAS + 1).fill('x')) && !listaCrece(new Array(MAX_HEREDADAS).fill('x')));
  caso('la lista real no tiene más de ' + MAX_HEREDADAS + ' huellas (solo huellas, sin repetidas)', !listaCrece(leerHeredadas()) && leerHeredadas().every((x) => /^[0-9a-f]{64}$/.test(x)) && new Set(leerHeredadas()).size === leerHeredadas().length);
}

// ---- Recorrido real ----
const d = revisaDatos();
caso('datos/ (' + d.n + ' archivos): todos siguen siendo sobres cifrados' + (d.mal.length ? ' -> ' + d.mal.join('; ') : ''), d.mal.length === 0);
const r = revisaArchivos();
if (r.fallos.length) {
  console.error('\nPersonas que no son ficticias (' + r.fallos.length + ' campos; solo archivo y campo, nunca el valor):');
  const por = {}; for (const x of r.fallos) { const [f, c] = x.split(' -> '); (por[f] = por[f] || []).push(c); }
  Object.entries(por).slice(0, 40).forEach(([f, cs]) => console.error('  ' + f + ': ' + cs.length + ' campos, p. ej. ' + cs.slice(0, 2).join(', ')));
  if (Object.keys(por).length > 40) console.error('  ... y ' + (Object.keys(por).length - 40) + ' archivos más');
  console.error('FALLA: ' + new Set(r.fallos.map((x) => x.split(' -> ')[0])).size + ' archivos con personas que no cumplen es_ficticio.');
  process.exit(1);
}
caso('archivos públicos en claro recorridos (' + r.n + '): todas las personas son ficticias', true);
console.log(ok + ' comprobaciones OK');
