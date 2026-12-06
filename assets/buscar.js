/* Buscador de nombres y licencias. Un solo módulo, sin librerías de fuera, para el ranking (ranking.html), la portada (index.html) y dentro de un torneo (torneo.html).
   Sin dependencias del navegador: lo usan las páginas y las pruebas en Node (pruebas/probar_buscador.cjs).
   No guarda nada en el navegador ni lee ningún archivo: recibe una lista de elementos y devuelve resultados.

   UN ELEMENTO: { nombres: ['Matilde Ruiz', 'Maty Ruiz'], licencias: [{ texto: '46/ 1537', tipo: 'actual' }, …], … lo que quiera el que llama }
   El primer nombre es el principal; los demás son otras formas con las que aparece. Las licencias son opcionales (los campeonatos no las tienen).
   `prioridad: true` (opcional) pone al elemento delante de los demás cuando empatan, si coincide por su nombre principal o por su licencia.

   NOMBRES (sin distinguir mayúsculas, tildes, diéresis, ñ/n, ç/c, «l·l»/«ll», apóstrofos, guiones ni espacios de más):
   - Las palabras van en cualquier orden y pueden estar a medias: «rui mati» encuentra «Matilde Ruiz Soler».
   - Una errata se perdona: 1 en palabras de 4 a 7 letras, 2 desde 8, ninguna en palabras de 1 a 3 (letra cambiada, de más, de menos o dos intercambiadas).
   - Una palabra de más no impide encontrarlo si al menos dos coinciden (a partir de tres palabras escritas).
   - Orden: primero los exactos, luego los de palabra a medias, luego los que tienen errata y, al final, los de la palabra de más. Dentro de cada grupo, el orden en que vinieron.
   LICENCIAS: «46/1537», «461537», «46-1537», «46 1537» y «1537» son la misma; «273» y «0273» encuentran 46/0273 (y la de cualquier otra provincia con ese número). */
(function (raiz) {
  'use strict';

  const MAX_RESULTADOS = 10, MIN_LETRAS = 2, MIN_CIFRAS = 3;
  // Los textos de los buscadores (portada, ranking y dentro de un torneo): se definen aquí y solo aquí, para que no vuelvan a diferir.
  // `unidad` es 'pareja' o 'jugador' (torneo individual). Un número de menos de MIN_CIFRAS cifras es de pareja; de MIN_CIFRAS o más, una licencia (así lo entiende `consultar`).
  const TEXTOS = {
    ayuda: 'Puedes buscar por nombre, apellido o número de licencia.',                                // portada y ranking: no hay números de pareja que buscar
    ayudaTorneo: (unidad) => `Puedes buscar por nombre, apellido, número de ${unidad === 'jugador' ? 'jugador' : 'pareja'} (1 o ${MIN_CIFRAS - 1} cifras) o número de licencia.`,
    ejemplo: 'Nombre, apellido o licencia',
    noEstaAqui: 'No aparece en este torneo, pero sí en otros:',
    // Sin resultado: el texto sigue a lo que se entendió (número de pareja, licencia o texto).
    sinResultado(texto, unidad) {
      const t = String(texto == null ? '' : texto).trim();
      if (!esNumerica(t)) return `No encuentro a nadie con «${t}».`;
      return cifras(t) < MIN_CIFRAS ? `No encuentro ${unidad === 'jugador' ? 'al jugador' : 'a la pareja'} ${t}.` : `No encuentro la licencia ${t}.`;
    },
  };
  const APOSTROFOS = /[’‘`´ʼ′ʹ]/g, PUNTO_VOLADO = /(?<=l)[·•⋅∙.](?=l)/g;

  // Minúsculas, sin tildes ni diéresis (ñ→n, ç→c), «l·l» como «ll» y todos los apóstrofos como «'».
  const limpiar = (s) => String(s == null ? '' : s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(APOSTROFOS, "'").replace(PUNTO_VOLADO, '');
  const normalizar = (s) => limpiar(s).replace(/'/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // Las palabras de un nombre (con las formas alternativas de «d'Arcy» → darcy, arcy, y «Fernández-Villaverde» → fernandez, villaverde, fernandezvillaverde).
  function palabrasDeNombre(s) {
    const out = new Set();
    for (const trozo of limpiar(s).split(/[^a-z0-9'-]+/)) {
      const partes = trozo.split(/-+/).filter(Boolean);
      for (const p of partes) {
        const sin = p.replace(/'/g, '');
        if (sin) out.add(sin);
        const frags = p.split("'").filter(Boolean);
        if (frags.length > 1) for (const f of frags) if (f.length >= 2) out.add(f);
      }
      if (partes.length > 1) out.add(partes.join('').replace(/'/g, ''));
    }
    return [...out];
  }
  // Las palabras que escribe quien busca (cada trozo con guion cuenta como dos palabras; los apóstrofos se quitan).
  const palabrasDeConsulta = (s) => limpiar(s).replace(/'/g, '').split(/[^a-z0-9]+/).filter(Boolean);

  const maxErrores = (n) => (n <= 3 ? 0 : n <= 7 ? 1 : 2);

  // Distancia entre dos palabras: letra cambiada, de más, de menos o dos seguidas intercambiadas cuentan 1.
  function distancia(a, b, tope) {
    const n = a.length, m = b.length;
    if (Math.abs(n - m) > (tope == null ? Infinity : tope)) return Infinity;
    let ant2 = null, ant = Array.from({ length: m + 1 }, (_, j) => j);
    for (let i = 1; i <= n; i++) {
      const fila = [i];
      for (let j = 1; j <= m; j++) {
        let v = Math.min(ant[j] + 1, fila[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, ant2[j - 2] + 1);
        fila.push(v);
      }
      ant2 = ant; ant = fila;
    }
    return ant[m];
  }

  // Cómo encaja una palabra escrita (w) con una palabra del nombre (t): { g, d } con g 0 = igual, 1 = a medias, 2 = con errata; o null.
  function encaje(w, t, k) {
    if (t === w) return { g: 0, d: 0 };
    if (t.startsWith(w)) return { g: 1, d: 0 };
    if (!k) return null;
    let mejor = Infinity;
    for (let l = Math.max(1, w.length - k); l <= Math.min(t.length, w.length + k); l++) mejor = Math.min(mejor, distancia(w, t.slice(0, l), k));
    return mejor <= k ? { g: 2, d: mejor } : null;
  }
  // Lo mejor de una palabra escrita entre todas las de una forma del nombre.
  function mejorEncaje(w, tokens, k) {
    let m = null;
    for (const t of tokens) { const e = encaje(w, t, k); if (e && (!m || e.g < m.g || (e.g === m.g && e.d < m.d))) { m = e; if (m.g === 0) break; } }
    return m;
  }

  /* ---------- licencias ---------- */
  const sinCeros = (s) => String(s).replace(/^0+/, '');
  const esNumerica = (q) => /^[\d\s/.\-]+$/.test(q) && /\d/.test(q);
  const cifras = (q) => (String(q).match(/\d/g) || []).length;
  // «46/ 1537» → { prov: '46', num: '1537' } (la provincia puede faltar)
  function partirLicencia(t) {
    const m = /^\s*(?:(\d+)\s*[/\-\s]\s*)?(\d+)\s*$/.exec(String(t == null ? '' : t));
    return m ? { prov: m[1] ? sinCeros(m[1]) : '', num: sinCeros(m[2]) } : null;
  }
  function encajeLicencia(q, lic) {
    const l = partirLicencia(lic);
    if (!l) return null;
    const grupos = q.match(/\d+/g);
    if (grupos.length === 1) {
      const d = sinCeros(grupos[0]);
      if (!d) return null;
      if (l.num === d || sinCeros(l.prov + l.num.padStart(4, '0')) === d || (l.prov + l.num) === d) return { g: 0, d: 0 };
      return d.length >= 2 && l.num.startsWith(d) ? { g: 1, d: 0 } : null;
    }
    const prov = sinCeros(grupos[0]), d = sinCeros(grupos.slice(1).join(''));
    if (!d || (l.prov && l.prov !== prov)) return null;
    if (l.num === d) return { g: 0, d: 0 };
    return l.num.startsWith(d) ? { g: 1, d: 0 } : null;                                              // con la provincia delante («46/15»), vale desde la primera cifra
  }

  /* ---------- índice y búsqueda ---------- */
  // Prepara la lista una vez (las palabras de cada nombre): `consultar` la usa en cada tecla.
  function indexar(items) {
    return (items || []).map((item, orden) => ({ item, orden, formas: (item.nombres || []).filter(Boolean).map((texto) => ({ texto, tokens: palabrasDeNombre(texto) })) }));
  }

  // ¿Hay bastante escrito para buscar? 2 letras o 3 cifras.
  function suficiente(texto) {
    const q = String(texto == null ? '' : texto).trim();
    if (esNumerica(q)) return cifras(q) >= MIN_CIFRAS;
    return (limpiar(q).match(/[a-z]/g) || []).length >= MIN_LETRAS;
  }

  // Todas las palabras (o todas menos una, si se escribieron tres o más y al menos dos coinciden) contra una forma del nombre.
  function puntuarForma(palabras, ks, forma) {
    const encajes = palabras.map((w, i) => mejorEncaje(w, forma.tokens, ks[i]));
    const hay = encajes.filter(Boolean);
    const faltan = palabras.length - hay.length;
    if (faltan > 1 || (faltan === 1 && (palabras.length < 3 || hay.length < 2))) return null;
    const g = hay.reduce((m, e) => Math.max(m, e.g), 0), d = hay.reduce((s, e) => s + e.d, 0);
    return { nivel: (faltan ? 3 : 0) + g, d };
  }

  function porNombre(indice, texto) {
    const palabras = palabrasDeConsulta(texto), ks = palabras.map((w) => maxErrores(w.length));
    const out = [];
    for (const x of indice) {
      let mejor = null;
      x.formas.forEach((f, i) => {
        const p = puntuarForma(palabras, ks, f);
        if (p && (!mejor || p.nivel < mejor.nivel || (p.nivel === mejor.nivel && p.d < mejor.d))) mejor = { ...p, forma: i };
      });
      if (mejor) out.push({ item: x.item, orden: x.orden, nivel: mejor.nivel, d: mejor.d, via: mejor.forma === 0 ? 'nombre' : 'otro', nombre: x.formas[mejor.forma].texto });
    }
    return out;
  }
  function porLicencia(indice, texto) {
    const q = String(texto).trim(), out = [];
    for (const x of indice) {
      let mejor = null;
      for (const l of x.item.licencias || []) {
        const e = l && l.texto ? encajeLicencia(q, l.texto) : null;
        if (e && (!mejor || e.g < mejor.nivel)) mejor = { nivel: e.g, licencia: l };
      }
      if (mejor) out.push({ item: x.item, orden: x.orden, nivel: mejor.nivel, d: 0, via: 'licencia', licencia: mejor.licencia, nombre: (x.formas[0] || {}).texto || '' });
    }
    return out;
  }
  // A igualdad de coincidencia, va antes el elemento marcado con `prioridad` (la persona del ranking) si coincide por su nombre principal o su licencia, no por otro nombre. No toca la tolerancia.
  const rango = (r) => (r.item.prioridad && r.via !== 'otro' ? 0 : 1);
  const ordenar = (r) => r.sort((a, b) => a.nivel - b.nivel || a.d - b.d || rango(a) - rango(b) || a.orden - b.orden);

  // La sugerencia de «¿Quizás …?»: el nombre que más se parece (hasta 2 errores en total entre todas las palabras, de 3 letras o más), o null.
  function sugerir(indice, texto) {
    const palabras = palabrasDeConsulta(texto);
    if (!palabras.length || palabras.some((w) => w.length < 3) || palabras.length > 4) return null;
    let mejor = null;
    for (const x of indice) {
      const f = x.formas[0];
      if (!f) continue;
      let total = 0, bien = true;
      for (const w of palabras) {
        const e = mejorEncaje(w, f.tokens, 2);
        if (!e) { bien = false; break; }
        total += e.d;
      }
      if (bien && total <= 2 && (!mejor || total < mejor.total)) mejor = { total, item: x.item, nombre: f.texto };
    }
    return mejor ? { item: mejor.item, nombre: mejor.nombre } : null;
  }

  /* El resultado de una búsqueda:
     { tipo: 'corto' (hay poco escrito) | 'nombre' | 'licencia', resultados: [primeros `max`], total, mas (los que no caben), sugerencia: { item, nombre } | null (solo sin resultados) }
     Cada resultado: { item, via: 'nombre' | 'otro' | 'licencia', nombre (la forma que coincidió), licencia ({ texto, tipo }, si via es 'licencia'), nivel } */
  function consultar(indice, texto, opciones) {
    const max = (opciones && opciones.max) || MAX_RESULTADOS;
    if (!suficiente(texto)) return { tipo: 'corto', resultados: [], total: 0, mas: 0, sugerencia: null };
    const licencia = esNumerica(String(texto).trim());
    const todos = ordenar(licencia ? porLicencia(indice, texto) : porNombre(indice, texto));
    return { tipo: licencia ? 'licencia' : 'nombre', resultados: todos.slice(0, max), total: todos.length, mas: Math.max(0, todos.length - max), sugerencia: !todos.length && !licencia ? sugerir(indice, texto) : null };
  }
  const buscar = (items, texto, opciones) => consultar(indexar(items), texto, opciones);

  /* Un texto en trozos para resaltar lo que coincide con lo escrito: [{ texto, marca }] (las tildes y las mayúsculas se conservan).
     Una palabra a medias se marca solo hasta donde se ha escrito; una igual o con errata, entera. */
  function partes(texto, consulta) {
    const orig = String(texto == null ? '' : texto), palabras = palabrasDeConsulta(consulta);
    if (!orig || !palabras.length) return [{ texto: orig, marca: false }];
    const out = [], re = /[\p{L}\p{N}'’‘`´ʼ·•⋅∙]+/gu;
    let ultimo = 0, m;
    const sumar = (t, marca) => { if (!t) return; const u = out[out.length - 1]; if (u && u.marca === marca) u.texto += t; else out.push({ texto: t, marca }); };
    while ((m = re.exec(orig))) {
      sumar(orig.slice(ultimo, m.index), false);
      ultimo = m.index + m[0].length;
      const w = m[0], trozos = palabrasDeNombre(w);
      let hasta = 0;
      for (const q of palabras) {
        const e = mejorEncaje(q, trozos, maxErrores(q.length));
        if (!e) continue;
        if (e.g !== 1) { hasta = w.length; break; }
        let largo = 0, gastado = 0;
        for (const c of w) { gastado += limpiar(c).replace(/'/g, '').length; largo += c.length; if (gastado >= q.length) break; }
        hasta = Math.max(hasta, largo);
      }
      sumar(w.slice(0, hasta), true); sumar(w.slice(hasta), false);
    }
    sumar(orig.slice(ultimo), false);
    return out;
  }

  /* Unir a cada persona del ranking con los resultados de campeonato cuyo nombre es uno de los suyos (el de las licencias o cualquiera de sus otros nombres),
     comparando sin tildes, mayúsculas ni espacios de más y con el nombre entero (el segundo apellido cuenta: «Ruiz Vidal» no es «Ruiz Soler»). Solo une lo que el ranking identifica; nunca por parecido.
     filas: [{ nombres: [principal, otros…], codigo?, … }]. registros: [{ nombre, codigo?, … }] (un resultado de campeonato por elemento). El código de persona manda: dos grafías con el mismo código son una tarjeta,
     y dos códigos distintos nunca se unen por el nombre. Sin código (campeonatos aún sin repartir) se une por nombre, como antes.
     Devuelve [{ fila (la de filas, o null si no está en el ranking), nombre (el principal, o el registrado), registros }]: todas las filas del ranking, aunque no jueguen en ningún campeonato,
     y luego una por cada nombre registrado que el ranking no identifica. Una forma que sirve a dos personas del ranking no se une a ninguna (no se adivina). */
  function unirPersonas(filas, registros) {
    const dueno = new Map();
    (filas || []).forEach((f, i) => { for (const k of new Set((f.nombres || []).map(normalizar).filter(Boolean))) dueno.set(k, dueno.has(k) && dueno.get(k) !== i ? -1 : i); });
    const personas = (filas || []).map((fila) => ({ fila, nombre: (fila.nombres || [])[0] || '', codigo: fila.codigo || null, registros: [] }));
    const porCodigo = new Map();                                                        // código de persona → su tarjeta (una fila del ranking o una persona que solo está en campeonatos)
    personas.forEach((p, i) => { if (p.codigo && !porCodigo.has(p.codigo)) porCodigo.set(p.codigo, i); });
    const sueltos = new Map(), unidoPorNombre = new Map();                              // por código (c:…) o por nombre (n:…) / fila sin código → el código que se le unió por nombre
    // 1.º los que traen código: el código manda. Se unen por nombre solo a una fila que aún no tiene código (nunca a otra con un código distinto).
    for (const r of registros || []) {
      if (!r.codigo) continue;
      if (porCodigo.has(r.codigo)) { personas[porCodigo.get(r.codigo)].registros.push(r); continue; }
      const i = dueno.has(normalizar(r.nombre)) ? dueno.get(normalizar(r.nombre)) : -1;
      if (i >= 0 && !personas[i].codigo && (!unidoPorNombre.has(i) || unidoPorNombre.get(i) === r.codigo)) { unidoPorNombre.set(i, r.codigo); personas[i].registros.push(r); continue; }
      if (!sueltos.has('c:' + r.codigo)) sueltos.set('c:' + r.codigo, { fila: null, nombre: r.nombre, codigo: r.codigo, registros: [] });
      sueltos.get('c:' + r.codigo).registros.push(r);
    }
    // 2.º los que no traen código (el campeonato aún no los tiene): por nombre, como siempre. Si el nombre es de una sola persona con código que solo está en campeonatos, se une a ella.
    const conCodigo = new Map();
    for (const [k, x] of sueltos) for (const n of new Set(x.registros.map((r) => normalizar(r.nombre)))) conCodigo.set(n, conCodigo.has(n) && conCodigo.get(n) !== k ? null : k);
    for (const r of registros || []) {
      if (r.codigo) continue;
      const k = normalizar(r.nombre), i = dueno.has(k) ? dueno.get(k) : -1;
      if (i >= 0) { personas[i].registros.push(r); continue; }
      if (conCodigo.get(k)) { sueltos.get(conCodigo.get(k)).registros.push(r); continue; }
      if (!sueltos.has('n:' + k)) sueltos.set('n:' + k, { fila: null, nombre: r.nombre, codigo: null, registros: [] });
      sueltos.get('n:' + k).registros.push(r);
    }
    return [...personas, ...sueltos.values()];
  }

  const API = { MAX_RESULTADOS, TEXTOS, unirPersonas, normalizar, palabrasDeNombre, palabrasDeConsulta, maxErrores, distancia, esNumerica, suficiente, indexar, consultar, buscar, partes, sugerir };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Buscar = API;
})(typeof window !== 'undefined' ? window : globalThis);
