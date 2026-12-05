/* Nombres de los jugadores: lo que el panel recuerda de cómo se registró cada persona en cada campeonato. En el ranking cada jugador sale con el nombre del Excel (el de las licencias de la Federación);
   las otras formas en que se registró van en su ficha («También aparece como»).
   Sin dependencias del navegador: lo usan publicar.html y las pruebas en Node. Aquí solo hay lógica; leer y escribir el archivo es cosa de assets/mesa.js.

   EL ARCHIVO (JSON, repositorio PRIVADO programas-domino, en RUTA; nunca en el público ni dentro de un JSON de campeonato):
     { "version": 1,
       "jugadores": {                                   // por código interno fijo del ranking (el de la hoja Jugadores del Excel)
         "J0008": {
           "formas": [                                  // cada vez que esa persona se registró en un campeonato
             { "t": "Matilde Ruiz Soler",               // la forma tal como venía en el archivo del campeonato
               "n": "Matilde", "a": "Ruiz",             // el nombre de pila y el primer apellido, como saldrían en la web
               "c": "4º Torneo de ejemplo",             // el campeonato donde se registró así
               "f": "2026-11-28",                       // la fecha de ese campeonato (ISO): ordena las formas, la más reciente primero
               "e": 1 }                                 // opcional: la identificó el árbitro a mano (no salió sola)
           ],
           "fijado": { "n": "Matilde", "a": "Ruiz" }    // YA NO SE USA (el nombre del ranking es el del Excel): los archivos que lo traen se leen y se conserva tal cual, sin hacerle caso
         } },
       "no_federados": [ { "t": "Pepe Gil", "c": "…", "f": "2026-11-28", "e": 1, "p": "<código de persona>" } ],   // formas que el árbitro marcó como «no federado»
       "personas": {                                    // opcional (lo escribe el panel): una por persona, con su CÓDIGO (assets/persona.js)
         "<código>": { "j": "J0008",                    // el jugador del ranking (si es federado)…
                       "nf": 1,                         // …o «no federado» (uno de los dos)
                       "alias": ["<código antiguo>"],   // códigos que se unieron a este: siguen valiendo y apuntan aquí
                       "lic": { "actual": 921, "anterior": null },        // licencias corregidas a mano (solo las que el panel ya maneja)
                       "nom": { "rk": { "de": N, "a": N }, "t": { "<id del campeonato>": { "de": N, "a": N } } } } } }   // N = { n, a, a2 }: nombre corregido «a» sobre lo que traía «de»
   Cada forma puede llevar además su sitio en un campeonato de la web: w (id), u (nº de pareja o jugador) y q (1 o 2). De ahí sale datos/personas.json (assets/persona.js).
   El código de persona se asigna al crear la persona y no cambia nunca: ni por el nombre ni por la licencia. Unir deja un código y el otro pasa a alias; separar da un código nuevo.
   Una forma es la misma si coincide sin tildes, mayúsculas ni espacios de más. Dentro del mismo campeonato (mismo c y f) solo vale la última decisión sobre una forma.
   No lleva licencias, teléfonos ni correos: solo nombres, y los nombres con cifras o «@» no se aceptan.
   Cambiar un nombre nunca cambia a quién pertenecen los puntos: el ranking sigue yendo por el código interno (y, en el JSON del ranking, por la licencia de cada fila).

   CÓMO SE MEZCLA: el panel no manda el archivo entero, manda una lista de OPERACIONES (forma, nofed). `aplicar` las pone sobre lo último que hay en GitHub.
   Si otra mesa guardó mientras tanto (el sha ya no vale), se vuelve a leer, se vuelven a aplicar las mismas operaciones y se reintenta una vez: no se pierde ningún nombre. */
(function (raiz) {
  'use strict';

  const P = typeof module !== 'undefined' && module.exports ? require('./persona.js') : raiz.Persona;
  const VERSION = 1;
  const RUTA = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
  const MAX_TXT = 80, MAX_C = 120;
  const norm = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();
  const COD = /^[A-Za-z0-9_-]{1,20}$/;
  const IDW = /^[a-z0-9][a-z0-9-]{2,59}$/;
  const FECHA = /^\d{4}-\d{2}-\d{2}$/;
  const vacio = () => ({ version: VERSION, jugadores: {}, no_federados: [] });
  const clon = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- leer y escribir ---------- */
  const textoOk = (x, max) => typeof x === 'string' && x.length <= max && !/[\u0000-\u001f]/.test(x);
  const personaOk = (x) => textoOk(x, MAX_TXT) && !/\d|@/.test(x);                       // nombres: sin cifras ni arroba (lo mismo que pide la web, VR2)
  const sitioOk = (x) => (x.w === undefined && x.u === undefined && x.q === undefined) || (typeof x.w === 'string' && IDW.test(x.w) && Number.isInteger(x.u) && x.u >= 1 && x.u <= 200 && (x.q === 1 || x.q === 2));
  const nombreOk = (x) => !!x && typeof x === 'object' && personaOk(x.n) && x.n.trim() !== '' && personaOk(x.a) && personaOk(x.a2 || '');
  const correccionOk = (x) => !!x && typeof x === 'object' && nombreOk(x.de) && nombreOk(x.a);
  function personaRegOk(cod, p) {
    if (!P.esCodigo(cod) || !p || typeof p !== 'object' || Array.isArray(p)) return false;
    if ((p.j === undefined) === (p.nf === undefined) || (p.j !== undefined && !COD.test(p.j)) || (p.nf !== undefined && p.nf !== 1)) return false;
    if (p.alias !== undefined && !(Array.isArray(p.alias) && p.alias.every((a) => P.esCodigo(a) && a !== cod))) return false;
    if (p.lic !== undefined && !(p.lic && ['actual', 'anterior'].every((k) => p.lic[k] === null || p.lic[k] === undefined || (Number.isInteger(p.lic[k]) && p.lic[k] > 0 && p.lic[k] < 100000)))) return false;
    if (p.nom !== undefined) {
      if (!p.nom || typeof p.nom !== 'object') return false;
      if (p.nom.rk !== undefined && !correccionOk(p.nom.rk)) return false;
      if (p.nom.t !== undefined && !(p.nom.t && typeof p.nom.t === 'object' && Object.entries(p.nom.t).every(([w, c]) => IDW.test(w) && correccionOk(c)))) return false;
    }
    return true;
  }
  const registroOk = (x, conNombre) => !!x && typeof x === 'object' && personaOk(x.t) && x.t.trim() !== '' && textoOk(x.c, MAX_C) && (x.f === '' || FECHA.test(x.f))
    && (!conNombre || (personaOk(x.n) && x.n.trim() !== '' && personaOk(x.a))) && (x.e === undefined || x.e === 1) && sitioOk(x) && (x.p === undefined || P.esCodigo(x.p));
  function leer(texto) {
    let d;
    try { d = JSON.parse(texto); } catch (e) { return { error: 'El archivo de nombres no es un JSON válido.' }; }
    if (!d || typeof d !== 'object' || d.version !== VERSION) return { error: 'El archivo de nombres no es de la versión que conozco.' };
    if (!d.jugadores || typeof d.jugadores !== 'object' || Array.isArray(d.jugadores) || !Array.isArray(d.no_federados)) return { error: 'El archivo de nombres no tiene la forma esperada.' };
    for (const [cod, j] of Object.entries(d.jugadores)) {
      if (!COD.test(cod) || !j || !Array.isArray(j.formas) || !j.formas.every((x) => registroOk(x, true))) return { error: `El archivo de nombres tiene algo raro en el jugador ${cod}.` };
      if (j.fijado !== undefined && !(j.fijado && personaOk(j.fijado.n) && j.fijado.n.trim() !== '' && personaOk(j.fijado.a))) return { error: `El archivo de nombres tiene un nombre fijado que no vale (${cod}).` };
    }
    if (!d.no_federados.every((x) => registroOk(x, false))) return { error: 'El archivo de nombres tiene algo raro en los no federados.' };
    if (d.personas !== undefined) {
      if (!d.personas || typeof d.personas !== 'object' || Array.isArray(d.personas)) return { error: 'El archivo de nombres tiene algo raro en las personas.' };
      const mal = Object.entries(d.personas).find(([cod, p]) => !personaRegOk(cod, p));
      if (mal) return { error: 'El archivo de nombres tiene algo raro en una persona.' };
      const vistos = new Set();
      for (const [cod, p] of Object.entries(d.personas)) for (const c of [cod, ...(p.alias || [])]) { if (vistos.has(c)) return { error: 'El archivo de nombres tiene un código repetido.' }; vistos.add(c); }
    }
    return { datos: d };
  }
  const aTexto = (d) => JSON.stringify({ version: d.version, jugadores: Object.fromEntries(Object.keys(d.jugadores).sort().map((k) => [k, d.jugadores[k]])), no_federados: d.no_federados,
    ...(d.personas && Object.keys(d.personas).length ? { personas: Object.fromEntries(Object.keys(d.personas).sort().map((k) => [k, d.personas[k]])) } : {}) }, null, 1) + '\n';

  /* ---------- personas y códigos ---------- */
  const personas = (d) => d.personas || {};
  const existeCodigo = (d, c) => Object.entries(personas(d)).some(([k, p]) => k === c || (p.alias || []).includes(c));
  const generar = (d, gen) => (gen ? gen() : P.nuevo((c) => existeCodigo(d, c)));
  // El código de persona de un jugador del ranking (J0008), o null si aún no tiene.
  const codigoDeJ = (d, j) => Object.keys(personas(d)).find((c) => personas(d)[c].j === j) || null;
  function asegurarJ(d, j, gen) {
    let c = codigoDeJ(d, j);
    if (!c) { c = generar(d, gen); (d.personas = d.personas || {})[c] = { j }; }
    return c;
  }
  // La persona no federada de una forma: la de ese mismo registro, o la única que ya tiene ese nombre; si no hay o hay varias, una nueva (nunca se une por parecido).
  function asegurarNf(d, t, c, f, gen) {
    const vale = (x) => x.p && personas(d)[x.p] && personas(d)[x.p].nf;
    const mismo = d.no_federados.find((x) => vale(x) && norm(x.t) === norm(t) && x.c === c && x.f === f);
    if (mismo) return mismo.p;
    const ps = [...new Set(d.no_federados.filter((x) => vale(x) && norm(x.t) === norm(t)).map((x) => x.p))];
    if (ps.length === 1) return ps[0];
    const n = generar(d, gen);
    (d.personas = d.personas || {})[n] = { nf: 1 };
    return n;
  }
  // Un archivo de antes de los códigos: da código a cada jugador con formas y a cada nombre no federado. Repetirlo no cambia nada.
  function asegurarCodigos(d, gen) {
    for (const [j, x] of Object.entries(d.jugadores)) if (x.formas.length) asegurarJ(d, j, gen);
    for (const x of d.no_federados) if (!(x.p && personas(d)[x.p] && personas(d)[x.p].nf)) x.p = asegurarNf(d, x.t, x.c, x.f, gen);
  }
  // Los sitios de un campeonato de la web (w) se borran de las formas: cuando se vuelve a subir con otros números, o al eliminarlo, nada antiguo puede señalar a otra persona.
  function limpiarSitios(d, w) {
    const sin = (x) => { if (x.w === w) { delete x.w; delete x.u; delete x.q; } };
    for (const j of Object.values(d.jugadores)) j.formas.forEach(sin);
    d.no_federados.forEach(sin);
  }
  const sitioDe = (op) => (op.w ? { w: op.w, u: op.u, q: op.q } : {});
  // Un sitio (campeonato, pareja o jugador, 1 o 2) es de una sola forma: quien lo ocupaba antes lo pierde.
  function liberarSitio(d, op) {
    if (!op.w) return;
    const libre = (x) => { if (x.w === op.w && x.u === op.u && x.q === op.q) { delete x.w; delete x.u; delete x.q; } };
    for (const j of Object.values(d.jugadores)) j.formas.forEach(libre);
    d.no_federados.forEach(libre);
  }

  /* ---------- operaciones ---------- */
  const mismaClave = (x, t, c, f) => norm(x.t) === norm(t) && x.c === c && x.f === f;
  const sanear = (op) => ({ ...op, f: op.f && FECHA.test(op.f) ? op.f : '' });
  // Devuelve un archivo nuevo (no toca el que recibe). Mismas operaciones sobre la misma base = mismo resultado salvo los códigos nuevos (al azar; `gen` los da en las pruebas),
  // y repetirlas no duplica nada: una persona que ya tiene código lo conserva.
  function aplicar(datos, ops, gen) {
    const d = clon(datos);
    const quitar = (t, c, f) => {
      for (const [cod, j] of Object.entries(d.jugadores)) { j.formas = j.formas.filter((x) => !mismaClave(x, t, c, f)); if (!j.formas.length && !j.fijado) delete d.jugadores[cod]; }
      d.no_federados = d.no_federados.filter((x) => !mismaClave(x, t, c, f));
    };
    for (const o of ops || []) {
      const op = sanear(o);
      if (op.op === 'forma') {
        if (!COD.test(op.cod || '') || !registroOk({ t: op.t, n: op.n, a: op.a || '', c: op.c, f: op.f, e: op.e, ...sitioDe(op) }, true)) continue;
        // «falta»: viene del Excel del ranking; solo se añade si ese jugador no tiene ya esa forma con esa fecha (el campeonato puede llamarse de otra manera) y no pisa nada.
        if (op.falta && d.jugadores[op.cod] && d.jugadores[op.cod].formas.some((x) => norm(x.t) === norm(op.t) && x.f === op.f)) continue;
        quitar(op.t, op.c, op.f);
        liberarSitio(d, op);
        const j = d.jugadores[op.cod] || (d.jugadores[op.cod] = { formas: [] });
        j.formas.push({ t: op.t.trim(), n: op.n.trim(), a: (op.a || '').trim(), c: op.c, f: op.f, ...(op.e ? { e: 1 } : {}), ...sitioDe(op) });
        asegurarJ(d, op.cod, gen);
      } else if (op.op === 'nofed') {
        if (!registroOk({ t: op.t, c: op.c, f: op.f, e: op.e, ...sitioDe(op) }, false)) continue;
        const p = asegurarNf(d, op.t, op.c, op.f, gen);
        quitar(op.t, op.c, op.f);
        liberarSitio(d, op);
        d.no_federados.push({ t: op.t.trim(), c: op.c, f: op.f, ...(op.e ? { e: 1 } : {}), p, ...sitioDe(op) });
      } else if (op.op === 'persona') {
        if (COD.test(op.j || '')) asegurarJ(d, op.j, gen);
      } else if (op.op === 'torneo') {
        if (IDW.test(op.w || '')) limpiarSitios(d, op.w);
      } else if (OPS_PERSONA[op.op]) {
        OPS_PERSONA[op.op](d, op, gen);
      }
    }
    asegurarCodigos(d, gen);
    return d;
  }
  const OPS_PERSONA = {};   // unir, separar, nombre y licencia (apartado «Nombres y jugadores»): más abajo

  /* ---------- consultas ---------- */
  // Las formas de un jugador, una por forma distinta, con su registro más reciente; la más reciente primero.
  function formasDe(d, cod) {
    const j = d.jugadores[cod];
    if (!j) return [];
    const por = new Map();
    for (const x of j.formas) { const k = norm(x.t), p = por.get(k); if (!p || (x.f || '') >= (p.f || '')) por.set(k, x); }
    return [...por.values()].map((x, i) => ({ x, i })).sort((p, q) => (q.x.f || '').localeCompare(p.x.f || '') || q.i - p.i).map((p) => p.x);
  }
  // Lo que se recuerda de una forma: { que: 'jugador', cod, c, f, e } | { que: 'nofed', c, f, e } | null. `vale(cod)` descarta jugadores que ya no están en la lista.
  function proponer(d, texto, vale) {
    const k = norm(texto);
    if (!k) return null;
    const c = [];
    for (const cod of Object.keys(d.jugadores).sort()) if (!vale || vale(cod)) for (const x of d.jugadores[cod].formas) if (norm(x.t) === k) c.push({ que: 'jugador', cod, c: x.c, f: x.f, e: x.e ? 1 : 0 });
    for (const x of d.no_federados) if (norm(x.t) === k) c.push({ que: 'nofed', c: x.c, f: x.f, e: x.e ? 1 : 0 });
    if (!c.length) return null;
    return c.reduce((m, x) => ((x.f || '') > (m.f || '') ? x : m), c[0]);              // a igual fecha, la primera (un jugador antes que un no federado)
  }

  /* ---------- de lo que sube el árbitro a operaciones ---------- */
  // «Matilde Ruiz Soler» con la ficha del jugador (1er apellido «Ruiz») → { n: 'Matilde', a: 'Ruiz' }. Sin ficha, la última palabra es el apellido.
  function partir(texto, j) {
    const w = String(texto == null ? '' : texto).trim().split(/\s+/).filter(Boolean);
    if (!w.length) return { n: '', a: '' };
    if (j && j.ap1) {
      const ap = norm(j.ap1).split(' ').filter(Boolean), nw = w.map(norm);
      for (let i = w.length - ap.length; i >= 1; i--) if (ap.every((x, k) => nw[i + k] === x)) return { n: w.slice(0, i).join(' '), a: w.slice(i, i + ap.length).join(' ') };
    }
    return w.length > 1 ? { n: w.slice(0, -1).join(' '), a: w[w.length - 1] } : { n: w[0], a: '' };
  }
  const FICTICIA = /^X{2,}\s+X{2,}\s*-\s*Z{2,}\s+Z{2,}$/i;
  const esFicticia = (x) => !!x.ficticia || FICTICIA.test(String(x.pareja == null ? '' : x.pareja).trim());
  const dividir = (pareja) => String(pareja).split(/\s+[-–—]\s+/).map((x) => x.trim());

  /* Quién es cada jugador del campeonato, solo de los que ya están identificados (los pendientes no salen). r: lo que lee leerpdf.js (el PDF, con r.origen 'pdf') o lo que lee
     armarAccess (el Excel de Access o la Hoja de resumen puesta con esa forma). dec: las decisiones del árbitro (clave → código | 'NO'). pend: las claves que siguen pendientes.
     Cada uno: { clave, grupo, num, quien, texto, cod (null = no federado), elegido (lo decidió el árbitro) }. Los «NO» que ya traía el archivo sin que nadie los decidiera no se recuerdan. */
  function identificar(r, ix, dec, LP, pend) {
    const out = [];
    if (!ix || !r || !r.grupos) return out;
    dec = dec || {}; pend = pend || new Set();
    const porCodigo = new Map(ix.jugadores.map((j) => [j.codigo, j]));
    const porLic = new Map();
    for (const j of ix.jugadores) for (const l of j.lics) if (typeof l.lic === 'number') (porLic.get(l.lic) || porLic.set(l.lic, []).get(l.lic)).push(j);
    for (const g of ['A', 'B']) {
      for (const x of r.grupos[g] || []) {
        if (esFicticia(x)) continue;
        const textos = r.origen === 'pdf' ? dividir(x.pareja) : x.nombres;
        textos.forEach((texto, i) => {
          const clave = `${g}:${x.num}:${i + 1}`, d = dec[clave], s = { clave, grupo: g, num: x.num, quien: i + 1, texto };
          if (pend.has(clave) || !texto) return;
          if (d === 'NO') { out.push({ ...s, cod: null, elegido: true }); return; }
          if (d && d !== '?' && porCodigo.has(d)) { out.push({ ...s, cod: d, elegido: true }); return; }
          if (r.origen === 'pdf') { const b = LP.buscar(texto, ix); if (b.estado === 'unico') out.push({ ...s, cod: b.candidatos[0].codigo, elegido: false }); return; }
          const lic = i === 0 ? x.lic1 : x.lic2;
          if (lic === 'NO' || lic == null) return;
          const dueños = (porLic.get(lic) || []).filter((j) => LP.buscar(texto, { jugadores: [j] }).estado === 'unico');
          if (dueños.length === 1) out.push({ ...s, cod: dueños[0].codigo, elegido: false });
        });
      }
    }
    return out;
  }
  // Las operaciones que dejan anotado el campeonato { c, f }: una por jugador identificado. Con cam.w (el id del campeonato en la web), cada una lleva su sitio en él
  // (nº de pareja o jugador y cuál de los dos) y delante va la orden de borrar los sitios antiguos de ese campeonato: así lo subido de nuevo con otros números no deja nada viejo.
  function registros(ids, ix, cam) {
    const porCodigo = new Map((ix ? ix.jugadores : []).map((j) => [j.codigo, j]));
    const ops = cam.w ? [{ op: 'torneo', w: cam.w }] : [];
    for (const s of ids) {
      const sitio = cam.w && Number.isInteger(Number(s.num)) && (s.quien === 1 || s.quien === 2) ? { w: cam.w, u: Number(s.num), q: s.quien } : {};
      if (s.cod === null) ops.push({ op: 'nofed', t: s.texto, c: cam.c, f: cam.f, ...(s.elegido ? { e: 1 } : {}), ...sitio });
      else { const p = partir(s.texto, porCodigo.get(s.cod)); ops.push({ op: 'forma', cod: s.cod, t: s.texto, n: p.n, a: p.a, c: cam.c, f: cam.f, ...(s.elegido ? { e: 1 } : {}), ...sitio }); }
    }
    return ops;
  }

  /* Reconoce a los jugadores de campeonatos ya publicados con el mismo criterio que el panel usa al subir uno: lo que el árbitro ya decidió (dec) o ya está en el archivo de nombres con ese mismo texto,
     y si no, el nombre que encaja con UN solo jugador de la lista del ranking (LP.buscar). Lo demás queda pendiente, con sus candidatos y parecidos, para que el árbitro lo confirme.
     slots: [{ clave, w, c, f, num, quien, texto }] (num = nº de pareja o jugador; quien = 1 o 2). dec: { clave: código del ranking | 'NO' | '?' }.
     → { listos: [{ ...slot, cod (código del ranking, o null si no es federado), elegido, ya (ya estaba anotado en ese sitio) }], pendientes: [{ ...slot, estado, candidatos, sugerencias }] } */
  function reconocer(slots, ix, datos, LP, dec) {
    dec = dec || {};
    const porCodigo = new Map(((ix && ix.jugadores) || []).map((j) => [j.codigo, j]));
    const listos = [], pend = [];
    const sitios = new Map();                                                                  // lo que el archivo ya sabe de cada sitio
    for (const [j, x] of Object.entries(datos.jugadores)) for (const f of x.formas) if (f.w) sitios.set(`${f.w}|${f.u}|${f.q}`, { cod: j, t: f.t, e: f.e });
    for (const x of datos.no_federados) if (x.w) sitios.set(`${x.w}|${x.u}|${x.q}`, { cod: null, t: x.t, e: x.e });
    const sabidos = new Map();                                                                 // forma → a quién se la apuntó el árbitro (si es siempre el mismo)
    const sabe = (k, v) => { const a = sabidos.get(k); sabidos.set(k, a === undefined || a === v ? v : false); };
    for (const [j, x] of Object.entries(datos.jugadores)) for (const f of x.formas) sabe(norm(f.t), j);
    for (const x of datos.no_federados) sabe(norm(x.t), 'NO');
    for (const s of slots) {
      const d = dec[s.clave], ya = sitios.get(`${s.w}|${s.num}|${s.quien}`);
      if (d === 'NO') { listos.push({ ...s, cod: null, elegido: true }); continue; }
      if (d && d !== '?' && porCodigo.has(d)) { listos.push({ ...s, cod: d, elegido: true }); continue; }
      if (d !== '?' && ya && norm(ya.t) === norm(s.texto)) { listos.push({ ...s, cod: ya.cod, elegido: !!ya.e, ya: true }); continue; }
      const sab = d === '?' ? undefined : sabidos.get(norm(s.texto));
      if (sab !== undefined && sab !== false && (sab === 'NO' || porCodigo.has(sab))) { listos.push({ ...s, cod: sab === 'NO' ? null : sab, elegido: false }); continue; }
      const b = d === '?' ? { estado: 'revisar', candidatos: [], sugerencias: [] } : LP.buscar(s.texto, ix);
      if (b.estado === 'unico') { listos.push({ ...s, cod: b.candidatos[0].codigo, elegido: false, solo: true }); continue; }
      pend.push({ ...s, estado: d === '?' ? 'revisar' : b.estado, candidatos: b.candidatos, sugerencias: b.sugerencias });
    }
    // Una persona no juega dos veces en el mismo campeonato: si dos nombres encajaron solos con el mismo jugador, los dos quedan pendientes.
    const veces = new Map();
    for (const l of listos) if (l.solo && l.cod) { const k = `${l.w}|${l.cod}`; veces.set(k, (veces.get(k) || 0) + 1); }
    const fuera = new Set();
    for (const l of listos) if (l.solo && l.cod && (veces.get(`${l.w}|${l.cod}`) > 1 || listos.some((o) => o !== l && !o.solo && o.w === l.w && o.cod === l.cod))) fuera.add(l);
    for (const l of fuera) { const { cod, elegido, solo, ...s } = l; pend.push({ ...s, estado: 'repetido', candidatos: [porCodigo.get(cod)], sugerencias: [] }); }
    return { listos: listos.filter((l) => !fuera.has(l)), pendientes: pend };
  }
  // Las órdenes que anotan lo reconocido (lo que ya estaba anotado en su sitio no hace falta repetirlo).
  function opsReconocidos(listos, ix) {
    const porCodigo = new Map(((ix && ix.jugadores) || []).map((j) => [j.codigo, j]));
    const ops = [];
    for (const s of listos) {
      if (s.ya) continue;
      const base = { c: s.c, f: s.f, w: s.w, u: Number(s.num), q: s.quien, ...(s.elegido ? { e: 1 } : {}) };
      if (s.cod === null) ops.push({ op: 'nofed', t: s.texto, ...base });
      else { const p = partir(s.texto, porCodigo.get(s.cod)); ops.push({ op: 'forma', cod: s.cod, t: s.texto, n: p.n, a: p.a, ...base }); }
    }
    return ops;
  }

  /* ---------- el ranking ---------- */
  const licNum = (l) => { const m = /(\d{1,4})\s*$/.exec(String(l == null ? '' : l)); return m ? +m[1] : null; };
  // Las otras formas del nombre de un jugador: las distintas del nombre que sale en el ranking (el del Excel) y del nombre completo de su licencia en la Federación, cada una con los
  // campeonatos donde salió así, la más reciente primero. Cada forma se publica tal como se registró el jugador (con segundo apellido si lo puso: lo eligió él al inscribirse; excepción de Jeel,
  // solo para este campo dentro del JSON cifrado del ranking). Las que solo difieren en tildes, mayúsculas o espacios son una. Los «no federados» no están en `jugadores`: nunca entran.
  function otrosNombres(d, cod, propios) {
    const j = d.jugadores[cod], por = new Map(), excluir = new Set(propios.map(norm));
    for (const x of (j && j.formas) || []) {
      const nombre = x.t.trim().replace(/\s+/g, ' '), k = norm(nombre);
      if (!k || excluir.has(k)) continue;
      const p = por.get(k) || por.set(k, { nombre, f: '', cs: [] }).get(k);
      p.cs.push({ c: x.c, f: x.f || '' }); if ((x.f || '') >= p.f) { p.f = x.f || ''; p.nombre = nombre; }
    }
    return [...por.values()].sort((p, q) => q.f.localeCompare(p.f)).map((p) => ({ nombre: p.nombre,
      campeonatos: [...new Set(p.cs.sort((u, v) => v.f.localeCompare(u.f)).map((u) => u.c))] }));
  }
  // El JSON del ranking con, en cada fila que se reconoce, el segundo apellido tal como viene en la hoja Jugadores del Excel (`apellido2`), el código de persona (`codigo`) y las otras formas del nombre
  // (`otros_nombres`). El nombre y el primer apellido de cada fila NO cambian: son los del Excel del ranking (el de las licencias de la Federación). `datos` puede ser null (sin archivo de nombres: solo el segundo apellido).
  // Cada fila se une con su jugador por la licencia (la fila lleva «46/ 0101»); si la licencia no está en la lista o es de dos personas, o el archivo no sabe nada de ese jugador, la fila se queda como viene.
  function filaDeJugador(ix) {
    const porLic = new Map(), porCodigo = new Map();
    for (const j of (ix && ix.jugadores) || []) { porCodigo.set(j.codigo, j); for (const l of j.lics) if (typeof l.lic === 'number') (porLic.get(l.lic) || porLic.set(l.lic, []).get(l.lic)).push(j.codigo); }
    return (f) => {
      const cods = new Set([...(porLic.get(licNum(f.licencia)) || []), ...(f.licencia_ant == null ? [] : porLic.get(licNum(f.licencia_ant)) || [])]);
      return cods.size === 1 ? porCodigo.get([...cods][0]) : null;
    };
  }
  function aplicarARanking(doc, ix, datos) {
    const jugadorDe = filaDeJugador(ix);
    const ranking = (doc.ranking || []).map((f) => {
      const j = jugadorDe(f);
      if (!j) return f;
      let r = j.ap2 && f.apellido2 === undefined ? { ...f, apellido2: j.ap2 } : f;
      if (datos) {
        const cod = codigoDeJ(datos, j.codigo);
        if (cod) r = { ...r, codigo: cod };
        const otros = otrosNombres(datos, j.codigo, [[f.nombre, f.apellido1].filter(Boolean).join(' '), [j.nombre, j.ap1, j.ap2].filter(Boolean).join(' ')]);
        if (otros.length) r = { ...r, otros_nombres: otros };
      }
      return r;
    });
    return { doc: { ...doc, ranking } };
  }
  // Las órdenes que dan código de persona a los jugadores del ranking que salen en esta subida (uno por jugador reconocido).
  function opsRanking(doc, ix) {
    const jugadorDe = filaDeJugador(ix), js = new Set();
    for (const f of doc.ranking || []) { const j = jugadorDe(f); if (j) js.add(j.codigo); }
    return [...js].sort().map((j) => ({ op: 'persona', j }));
  }

  /* ---------- lo que va a datos/personas.json ---------- */
  // Los códigos vigentes de cada pareja o jugador de un campeonato de la web: solo de quien tiene en el archivo un sitio (w, u, q) cuyo nombre coincide con el publicado (o con el que el árbitro
  // le puso en ese campeonato). `participantes`: [{ id, nombres: [texto del jugador 1, texto del jugador 2] }] tal como están en el JSON publicado. Lo que no coincide queda sin código: nunca se adivina.
  // → { mapa: { '<id>': [cod1, cod2] }, sin: nº de nombres sin código }
  function asignaciones(d, w, participantes) {
    const sitios = new Map();
    const dueno = (x, cod) => { if (x.w === w) sitios.set(`${x.u}|${x.q}`, { cod, t: x.t }); };
    for (const [j, x] of Object.entries(d.jugadores)) { const cod = codigoDeJ(d, j); if (cod) for (const f of x.formas) dueno(f, cod); }
    for (const x of d.no_federados) if (x.p && personas(d)[x.p]) dueno(x, x.p);
    const mapa = {}; let sin = 0;
    for (const p of participantes || []) {
      const par = [];
      (p.nombres || []).forEach((texto, i) => {
        if (!texto) { par.push(null); return; }
        const s = sitios.get(`${p.id}|${i + 1}`);
        const corr = s && personas(d)[s.cod].nom && personas(d)[s.cod].nom.t && personas(d)[s.cod].nom.t[w];
        const valen = s ? [s.t, ...(corr ? [nombreCompleto(corr.a)] : [])] : [];
        if (s && valen.some((v) => norm(v) === norm(texto))) par.push(s.cod); else { par.push(null); sin++; }
      });
      if (par.some(Boolean)) mapa[p.id] = par;
    }
    return { mapa, sin };
  }
  const nombreCompleto = (x) => [x.n, x.a, x.a2].filter(Boolean).join(' ');
  // Los códigos que se unieron a otro: { antiguo: vigente } para datos/personas.json.
  function aliasMapa(d) {
    const m = {};
    for (const [cod, p] of Object.entries(personas(d))) for (const a of p.alias || []) m[a] = cod;
    return m;
  }

  /* ---------- lo que se dice en el plan ---------- */
  const claves = (d) => {
    const formas = new Set(), regs = new Set(), nofed = new Set();
    const sitio = (x) => (x.w ? `|${x.w}|${x.u}|${x.q}` : '');
    for (const [cod, j] of Object.entries(d.jugadores)) { for (const x of j.formas) { formas.add(cod + '|' + norm(x.t)); regs.add(`${cod}|${norm(x.t)}|${x.c}|${x.f}${sitio(x)}`); } }
    for (const x of d.no_federados) { nofed.add(norm(x.t)); regs.add(`nf|${norm(x.t)}|${x.c}|${x.f}${sitio(x)}`); }
    return { formas, regs, nofed };
  };
  // Qué cambia al pasar de `antes` a `despues`: nombres nuevos (formas de un jugador o no federados que no estaban), y campeonatos nuevos de nombres que ya estaban.
  function resumenCambios(antes, despues) {
    const a = claves(antes), b = claves(despues);
    const nuevasFormas = [...b.formas].filter((k) => !a.formas.has(k)).length, nuevosNo = [...b.nofed].filter((k) => !a.nofed.has(k)).length;
    const regsNuevos = [...b.regs].filter((k) => !a.regs.has(k)).length;
    const nuevos = nuevasFormas + nuevosNo;
    return { nuevos, registros: Math.max(0, regsNuevos - nuevos), codigos: Math.max(0, Object.keys(personas(despues)).length - Object.keys(personas(antes)).length) };
  }
  const plural = (n, uno, varios) => (n === 1 ? uno : varios.replace('%', n));
  // Las frases del plan de lo que se va a hacer. `creado`: { jugadores, nombres } si el archivo no existía y se crea ahora.
  // `palabra` 'formas': el plan dice «formas nuevas» (lo que se saca de los torneos del Excel del ranking) en lugar de «nombres nuevos».
  function textoPlan(c, creado, palabra) {
    const out = [];
    if (creado) out.push(`Se crea el archivo de nombres con ${plural(creado.jugadores, '1 jugador', '% jugadores')} y ${plural(creado.nombres, '1 nombre', '% nombres')}, leídos de los torneos que ya estaban en el Excel del ranking.`);
    const [uno, varios, nada] = palabra === 'formas' ? ['Se guarda 1 forma nueva.', 'Se guardan % formas nuevas.', 'No hay formas nuevas que guardar.'] : ['Se guarda 1 nombre nuevo.', 'Se guardan % nombres nuevos.', 'No hay nombres nuevos que guardar.'];
    if (c.nuevos || (!creado && !c.codigos)) out.push(c.nuevos ? plural(c.nuevos, uno, varios) : nada);
    if (c.registros) out.push(plural(c.registros, 'Se anota el campeonato de 1 nombre que ya estaba.', 'Se anota el campeonato de % nombres que ya estaban.'));
    if (c.codigos) out.push(plural(c.codigos, 'Se da código a 1 persona.', 'Se da código a % personas.'));
    return out;
  }
  const contar = (d) => ({ jugadores: Object.keys(d.jugadores).length, nombres: Object.values(d.jugadores).reduce((a, j) => a + new Set(j.formas.map((x) => norm(x.t))).size, 0) + new Set(d.no_federados.map((x) => norm(x.t))).size });

  /* ---------- primer relleno ---------- */
  // De los torneos que ya están cargados en el Excel del ranking (hoja Resultados, A:L; el bloque del torneo k empieza en la fila 6 + 203·(k − 1), 200 filas) saca una forma por
  // jugador y torneo: las licencias numéricas se unen con su jugador por la hoja Licencias; los «NO» quedan como no federados; la pareja de relleno «XXX XXX» no es nadie.
  // Devuelve { ops, jugadores, torneos, errores }. Solo lee: no manda nada a ningún sitio.
  const BL = 203, NP = 200;
  // opciones.faltan: solo las formas de jugadores con licencia (también las de los torneos de sus propios programas), marcadas «falta» para añadirlas si no están.
  function desdeExcel(wb, XLSX, LP, opciones) {
    const faltan = !!(opciones && opciones.faltan);
    const out = { ops: [], jugadores: 0, torneos: 0, errores: [] };
    const ix = LP.leerJugadores(wb, XLSX);
    if (ix.errores.length) { out.errores = ix.errores; return out; }
    const R = wb.Sheets && wb.Sheets.Resultados;
    if (!R) { out.errores.push('✖ Este Excel no tiene la hoja Resultados.'); return out; }
    const v = (a) => { const c = R[a]; if (!c || c.v === undefined || c.v === null || (typeof c.v === 'string' && c.v.trim() === '')) return null; return typeof c.v === 'string' ? c.v.trim() : c.v; };
    const porLic = new Map(), porCodigo = new Map(ix.jugadores.map((j) => [j.codigo, j]));
    for (const j of ix.jugadores) for (const l of j.lics) if (typeof l.lic === 'number') (porLic.get(l.lic) || porLic.set(l.lic, []).get(l.lic)).push(j);
    const conCod = new Set();
    for (const t of LP.leerTorneos(wb)) {
      if (!t.fecha) continue;
      const d1 = 3 + (t.col - 1) * BL + 3;
      let hubo = false;
      for (let i = 0; i < NP; i++) {
        for (const [cl, ct] of [['C', 'D'], ['E', 'F'], ['H', 'I']]) {
          const lic = v(cl + (d1 + i)), texto = v(ct + (d1 + i));
          if (texto === null || lic === null || FICTICIA.test(`${texto}`) || /^X{2,}\s+X{2,}$|^Z{2,}\s+Z{2,}$/i.test(String(texto))) continue;
          const t0 = String(texto), c = t.nombre, f = t.fecha;
          const n = typeof lic === 'number' ? lic : /^(?:46\/\s*)?(\d{1,4})$/.test(String(lic)) ? +/(\d{1,4})$/.exec(String(lic))[1] : null;
          if (n !== null) {
            const js = porLic.get(n) || [];
            if (js.length !== 1) continue;
            const p = partir(t0, js[0]);
            out.ops.push({ op: 'forma', ...(faltan ? { falta: 1 } : {}), cod: js[0].codigo, t: t0, n: p.n, a: p.a, c, f }); conCod.add(js[0].codigo); hubo = true;
          } else if (!faltan && /^NO$/i.test(String(lic))) { out.ops.push({ op: 'nofed', t: t0, c, f }); hubo = true; }
        }
      }
      if (hubo) out.torneos++;
    }
    out.jugadores = conCod.size;
    return out;
  }

  const API = { VERSION, RUTA, norm, vacio, leer, aTexto, aplicar, formasDe, proponer, partir, identificar, registros, aplicarARanking, opsRanking, asignaciones, aliasMapa, reconocer, opsReconocidos, codigoDeJ, resumenCambios, textoPlan, contar, desdeExcel };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Nombres = API;
})(typeof window !== 'undefined' ? window : globalThis);
