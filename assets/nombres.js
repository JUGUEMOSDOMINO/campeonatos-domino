/* Nombres de los jugadores: lo que el panel recuerda de cómo se registró cada persona en cada campeonato y qué nombre sale en el ranking.
   Sin dependencias del navegador: lo usan publicar.html y las pruebas en Node. Aquí solo hay lógica; leer y escribir el archivo es cosa de assets/mesa.js.

   EL ARCHIVO (JSON, repositorio PRIVADO programas-domino, en RUTA; nunca en el público ni dentro de un JSON de campeonato):
     { "version": 1,
       "jugadores": {                                   // por código interno fijo del ranking (el de la hoja Jugadores del Excel)
         "J0008": {
           "formas": [                                  // cada vez que esa persona se registró en un campeonato
             { "t": "Matilde Ruiz Soler",               // la forma tal como venía en el archivo del campeonato
               "n": "Matilde", "a": "Ruiz",             // el nombre de pila y el primer apellido, como saldrían en la web
               "c": "4º Torneo de ejemplo",             // el campeonato donde se registró así
               "f": "2026-11-28",                       // la fecha de ese campeonato (ISO); decide cuál es «el último registro»
               "e": 1 }                                 // opcional: la identificó el árbitro a mano (no salió sola)
           ],
           "fijado": { "n": "Matilde", "a": "Ruiz" }    // opcional: nombre del ranking que el árbitro fijó a mano; manda sobre el último registro
         } },
       "no_federados": [ { "t": "Pepe Gil", "c": "…", "f": "2026-11-28", "e": 1 } ] }   // formas que el árbitro marcó como «no federado»
   Una forma es la misma si coincide sin tildes, mayúsculas ni espacios de más. Dentro del mismo campeonato (mismo c y f) solo vale la última decisión sobre una forma.
   No lleva licencias, teléfonos ni correos: solo nombres, y los nombres con cifras o «@» no se aceptan.
   Cambiar un nombre nunca cambia a quién pertenecen los puntos: el ranking sigue yendo por el código interno (y, en el JSON del ranking, por la licencia de cada fila).

   CÓMO SE MEZCLA: el panel no manda el archivo entero, manda una lista de OPERACIONES (forma, nofed, fijar, soltar). `aplicar` las pone sobre lo último que hay en GitHub.
   Si otra mesa guardó mientras tanto (el sha ya no vale), se vuelve a leer, se vuelven a aplicar las mismas operaciones y se reintenta una vez: no se pierde ningún nombre. */
(function (raiz) {
  'use strict';

  const VERSION = 1;
  const RUTA = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
  const MAX_TXT = 80, MAX_C = 120;
  const norm = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();
  const COD = /^[A-Za-z0-9_-]{1,20}$/;
  const FECHA = /^\d{4}-\d{2}-\d{2}$/;
  const vacio = () => ({ version: VERSION, jugadores: {}, no_federados: [] });
  const clon = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- leer y escribir ---------- */
  const textoOk = (x, max) => typeof x === 'string' && x.length <= max && !/[\u0000-\u001f]/.test(x);
  const personaOk = (x) => textoOk(x, MAX_TXT) && !/\d|@/.test(x);                       // nombres: sin cifras ni arroba (lo mismo que pide la web, VR2)
  const registroOk = (x, conNombre) => !!x && typeof x === 'object' && personaOk(x.t) && x.t.trim() !== '' && textoOk(x.c, MAX_C) && (x.f === '' || FECHA.test(x.f))
    && (!conNombre || (personaOk(x.n) && x.n.trim() !== '' && personaOk(x.a))) && (x.e === undefined || x.e === 1);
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
    return { datos: d };
  }
  const aTexto = (d) => JSON.stringify({ version: d.version, jugadores: Object.fromEntries(Object.keys(d.jugadores).sort().map((k) => [k, d.jugadores[k]])), no_federados: d.no_federados }, null, 1) + '\n';

  /* ---------- operaciones ---------- */
  const mismaClave = (x, t, c, f) => norm(x.t) === norm(t) && x.c === c && x.f === f;
  const sanear = (op) => ({ ...op, f: op.f && FECHA.test(op.f) ? op.f : '' });
  // Devuelve un archivo nuevo (no toca el que recibe). Mismas operaciones sobre la misma base = mismo resultado, y repetirlas no duplica nada.
  function aplicar(datos, ops) {
    const d = clon(datos);
    const quitar = (t, c, f) => {
      for (const [cod, j] of Object.entries(d.jugadores)) { j.formas = j.formas.filter((x) => !mismaClave(x, t, c, f)); if (!j.formas.length && !j.fijado) delete d.jugadores[cod]; }
      d.no_federados = d.no_federados.filter((x) => !mismaClave(x, t, c, f));
    };
    for (const o of ops || []) {
      const op = sanear(o);
      if (op.op === 'forma') {
        if (!COD.test(op.cod || '') || !registroOk({ t: op.t, n: op.n, a: op.a || '', c: op.c, f: op.f, e: op.e }, true)) continue;
        // «falta»: viene del Excel del ranking; solo se añade si ese jugador no tiene ya esa forma con esa fecha (el campeonato puede llamarse de otra manera) y no pisa nada.
        if (op.falta && d.jugadores[op.cod] && d.jugadores[op.cod].formas.some((x) => norm(x.t) === norm(op.t) && x.f === op.f)) continue;
        quitar(op.t, op.c, op.f);
        const j = d.jugadores[op.cod] || (d.jugadores[op.cod] = { formas: [] });
        j.formas.push({ t: op.t.trim(), n: op.n.trim(), a: (op.a || '').trim(), c: op.c, f: op.f, ...(op.e ? { e: 1 } : {}) });
      } else if (op.op === 'nofed') {
        if (!registroOk({ t: op.t, c: op.c, f: op.f, e: op.e }, false)) continue;
        quitar(op.t, op.c, op.f);
        d.no_federados.push({ t: op.t.trim(), c: op.c, f: op.f, ...(op.e ? { e: 1 } : {}) });
      } else if (op.op === 'fijar') {
        if (!COD.test(op.cod || '') || !personaOk(op.n) || !op.n.trim() || !personaOk(op.a || '')) continue;
        const j = d.jugadores[op.cod] || (d.jugadores[op.cod] = { formas: [] });
        j.fijado = { n: op.n.trim(), a: (op.a || '').trim() };
      } else if (op.op === 'soltar') {
        const j = d.jugadores[op.cod];
        if (j) { delete j.fijado; if (!j.formas.length) delete d.jugadores[op.cod]; }
      }
    }
    return d;
  }

  /* ---------- consultas ---------- */
  // El más reciente por fecha; a igual fecha, el que está más abajo en el archivo.
  const masReciente = (xs) => xs.reduce((m, x) => (m === null || (x.f || '') >= (m.f || '') ? x : m), null);
  // Las formas de un jugador, una por forma distinta, con su registro más reciente; la más reciente primero.
  function formasDe(d, cod) {
    const j = d.jugadores[cod];
    if (!j) return [];
    const por = new Map();
    for (const x of j.formas) { const k = norm(x.t), p = por.get(k); if (!p || (x.f || '') >= (p.f || '')) por.set(k, x); }
    return [...por.values()].map((x, i) => ({ x, i })).sort((p, q) => (q.x.f || '').localeCompare(p.x.f || '') || q.i - p.i).map((p) => p.x);
  }
  // El nombre del ranking: el fijado a mano o, si no, el del último registro.
  function nombreRanking(d, cod) {
    const j = d.jugadores[cod];
    if (!j) return null;
    if (j.fijado) return { n: j.fijado.n, a: j.fijado.a, fijado: true };
    const u = masReciente(j.formas);
    return u ? { n: u.n, a: u.a, fijado: false, c: u.c, f: u.f } : null;
  }
  // ¿Se pregunta qué nombre usar en el ranking? Si hay uno fijado y la forma que llega no se conocía.
  function preguntaFijado(d, cod, texto) {
    const j = d.jugadores[cod];
    return !!(j && j.fijado && !j.formas.some((x) => norm(x.t) === norm(texto)));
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
  // Las operaciones que dejan anotado el campeonato { c, f }: una por jugador identificado.
  function registros(ids, ix, cam) {
    const porCodigo = new Map((ix ? ix.jugadores : []).map((j) => [j.codigo, j]));
    const ops = [];
    for (const s of ids) {
      if (s.cod === null) ops.push({ op: 'nofed', t: s.texto, c: cam.c, f: cam.f, ...(s.elegido ? { e: 1 } : {}) });
      else { const p = partir(s.texto, porCodigo.get(s.cod)); ops.push({ op: 'forma', cod: s.cod, t: s.texto, n: p.n, a: p.a, c: cam.c, f: cam.f, ...(s.elegido ? { e: 1 } : {}) }); }
    }
    return ops;
  }

  /* ---------- el ranking ---------- */
  const licNum = (l) => { const m = /(\d{1,4})\s*$/.exec(String(l == null ? '' : l)); return m ? +m[1] : null; };
  // Las otras formas del nombre de un jugador: las que se ven distintas del nombre que sale en el ranking, cada una con los campeonatos donde salió así, la más reciente primero.
  // Cada forma se publica tal como se registró el jugador (con segundo apellido si lo puso: lo eligió él al inscribirse; excepción de Jeel, solo para este campo dentro del JSON cifrado del ranking).
  // Las que solo difieren en tildes, mayúsculas o espacios son una. Los «no federados» no están en `jugadores`, así que nunca entran.
  function otrosNombres(d, cod, n, a) {
    const j = d.jugadores[cod], propio = norm(`${n} ${a || ''}`), por = new Map();
    for (const x of (j && j.formas) || []) {
      const nombre = x.t.trim().replace(/\s+/g, ' '), k = norm(nombre);
      if (!k || k === propio) continue;
      const p = por.get(k) || por.set(k, { nombre, f: '', cs: [] }).get(k);
      p.cs.push({ c: x.c, f: x.f || '' }); if ((x.f || '') >= p.f) { p.f = x.f || ''; p.nombre = nombre; }
    }
    return [...por.values()].sort((p, q) => q.f.localeCompare(p.f)).map((p) => ({ nombre: p.nombre,
      campeonatos: [...new Set(p.cs.sort((u, v) => v.f.localeCompare(u.f)).map((u) => u.c))] }));
  }
  // El JSON del ranking con el nombre de cada jugador sacado del archivo de nombres, y sus otras formas (`otros_nombres`, opcional). Cada fila se une con su jugador por la licencia
  // (la fila lleva «46/ 0101»); si la licencia no está en la lista o es de dos personas, o el archivo no sabe nada de ese jugador, la fila se queda como viene. No cambia ninguna otra cosa.
  function aplicarARanking(doc, ix, datos) {
    const porLic = new Map();
    for (const j of (ix && ix.jugadores) || []) for (const l of j.lics) if (typeof l.lic === 'number') (porLic.get(l.lic) || porLic.set(l.lic, []).get(l.lic)).push(j.codigo);
    const cambios = [];
    const ranking = (doc.ranking || []).map((f) => {
      const cods = new Set([...(porLic.get(licNum(f.licencia)) || []), ...(f.licencia_ant == null ? [] : porLic.get(licNum(f.licencia_ant)) || [])]);
      if (cods.size !== 1) return f;
      const cod = [...cods][0], nr = nombreRanking(datos, cod);
      if (!nr) return f;
      const g = nr.n === f.nombre && (nr.a || null) === (f.apellido1 || null) ? f : { ...f, nombre: nr.n, apellido1: nr.a || null };
      if (g !== f) cambios.push({ puesto: f.puesto, antes: [f.nombre, f.apellido1].filter(Boolean).join(' '), despues: [nr.n, nr.a].filter(Boolean).join(' ') });
      const otros = otrosNombres(datos, cod, nr.n, nr.a);
      return otros.length ? { ...g, otros_nombres: otros } : g;
    });
    return { doc: { ...doc, ranking }, cambios };
  }

  /* ---------- lo que se dice en el plan ---------- */
  const claves = (d) => {
    const formas = new Set(), regs = new Set(), nofed = new Set(), fijados = new Map();
    for (const [cod, j] of Object.entries(d.jugadores)) { for (const x of j.formas) { formas.add(cod + '|' + norm(x.t)); regs.add(`${cod}|${norm(x.t)}|${x.c}|${x.f}`); } if (j.fijado) fijados.set(cod, j.fijado.n + '|' + j.fijado.a); }
    for (const x of d.no_federados) { nofed.add(norm(x.t)); regs.add(`nf|${norm(x.t)}|${x.c}|${x.f}`); }
    return { formas, regs, nofed, fijados };
  };
  // Qué cambia al pasar de `antes` a `despues`: nombres nuevos (formas de un jugador o no federados que no estaban), campeonatos nuevos de nombres que ya estaban, y nombres fijados.
  function resumenCambios(antes, despues) {
    const a = claves(antes), b = claves(despues);
    const nuevasFormas = [...b.formas].filter((k) => !a.formas.has(k)).length, nuevosNo = [...b.nofed].filter((k) => !a.nofed.has(k)).length;
    const regsNuevos = [...b.regs].filter((k) => !a.regs.has(k)).length;
    const fijados = [...b.fijados].filter(([cod, v]) => a.fijados.get(cod) !== v).length + [...a.fijados.keys()].filter((cod) => !b.fijados.has(cod)).length;
    const nuevos = nuevasFormas + nuevosNo;
    return { nuevos, registros: Math.max(0, regsNuevos - nuevos), fijados };
  }
  const plural = (n, uno, varios) => (n === 1 ? uno : varios.replace('%', n));
  // Las frases del plan de lo que se va a hacer. `creado`: { jugadores, nombres } si el archivo no existía y se crea ahora.
  // `palabra` 'formas': el plan dice «formas nuevas» (lo que se saca de los torneos del Excel del ranking) en lugar de «nombres nuevos».
  function textoPlan(c, creado, palabra) {
    const out = [];
    if (creado) out.push(`Se crea el archivo de nombres con ${plural(creado.jugadores, '1 jugador', '% jugadores')} y ${plural(creado.nombres, '1 nombre', '% nombres')}, leídos de los torneos que ya estaban en el Excel del ranking.`);
    const [uno, varios, nada] = palabra === 'formas' ? ['Se guarda 1 forma nueva.', 'Se guardan % formas nuevas.', 'No hay formas nuevas que guardar.'] : ['Se guarda 1 nombre nuevo.', 'Se guardan % nombres nuevos.', 'No hay nombres nuevos que guardar.'];
    if (c.nuevos || !creado) out.push(c.nuevos ? plural(c.nuevos, uno, varios) : nada);
    if (c.registros) out.push(plural(c.registros, 'Se anota el campeonato de 1 nombre que ya estaba.', 'Se anota el campeonato de % nombres que ya estaban.'));
    if (c.fijados) out.push(plural(c.fijados, 'Se fija el nombre del ranking de 1 jugador.', 'Se fija el nombre del ranking de % jugadores.'));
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

  const API = { VERSION, RUTA, norm, vacio, leer, aTexto, aplicar, formasDe, nombreRanking, preguntaFijado, proponer, partir, identificar, registros, aplicarARanking, resumenCambios, textoPlan, contar, desdeExcel };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Nombres = API;
})(typeof window !== 'undefined' ? window : globalThis);
