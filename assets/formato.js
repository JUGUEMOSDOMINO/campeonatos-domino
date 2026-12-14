/* «Comprobar el formato»: antes de leer un PDF «Clasificación Partida» o un Excel de Access, el panel enseña cómo ha entendido el archivo (miles, fecha, grupos,
   jugadores, licencias, descanso, final o intermedia, retiradas), con lo detectado ya marcado, y la mesa confirma o corrige. Este archivo tiene las piezas, todas
   sin tocar el navegador (las usan publicar.html y las pruebas en Node):
   - un formato es un objeto fmt (ver defecto()); lo escrito a mano en «Otro» es siempre TEXTO: ni se evalúa ni entra en una expresión regular sin escapar;
   - entero, fecha, grupo, pareja, licencia, esDescanso y quitarMarca convierten un texto del archivo según el formato;
   - detectar(muestras) propone el formato mirando el archivo; analizar(origen, fmt) lo lee con el formato elegido y dice qué ha entendido (muestra, resumen, avisos);
   - finalizar(r, fmt) aplica a lo leído lo que pide el paso: clasificación final o no, y qué pasó con cada pareja marcada como retirada.
   Los lectores (clasifpdf.js, clasifaccess.js, columnas.js) reciben el fmt y usan estas piezas; sin fmt leen como siempre. Nada de esto se guarda entre subidas. */
(function (raiz) {
  'use strict';

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const RELLENO = /^X{2,}\s+X{2,}\s*-\s*Z{2,}\s+Z{2,}$/i;
  const RELLENO_TXT = 'XXX XXX - ZZZ ZZZ';
  const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'i', 'san', 'santa', 'da', 'das', 'do', 'dos', 'van', 'von', 'der', 'ben', 'bin', 'mac', 'mc']);
  const MAX_OTRO = 40;
  const limpia = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
  const sinTilde = (t) => limpia(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const vacio = (v) => v === null || v === undefined || v === '';
  const esLetra = (c) => /\p{L}/u.test(c || '');

  // El formato de siempre: lo que leían los lectores antes de este paso.
  const defecto = () => ({
    miles: { v: 'punto', txt: '' },
    fecha: { v: 'dma', txt: '' },
    grupos: { col: false, v: 'titulos', a: '', b: '' },
    jugadores: { sep: 'guion', sepTxt: '', orden: 'nap', ordenTxt: '' },
    licencias: { v: 'a', txt: '' },
    descanso: { v: 'xxx', txt: '' },
    final: true,
    retiradas: { v: 'no', txt: '', casos: {} },
  });
  const completar = (f) => {
    const d = defecto(), o = Object.assign({}, d, f || {});
    for (const k of Object.keys(d)) if (d[k] && typeof d[k] === 'object') o[k] = Object.assign({}, d[k], (f && f[k]) || {});
    return o;
  };

  /* ---------- miles y números ---------- */
  const SEP_MILES = { punto: '.', coma: ',', espacio: ' ', ninguno: '' };
  const sepMiles = (f) => { const m = completar(f).miles; return m.v === 'otro' ? limpia(m.txt).length === 0 || /\d/.test(m.txt) || m.txt.length > 3 ? '' : m.txt.trim() === '' ? ' ' : m.txt.trim() : SEP_MILES[m.v] || ''; };
  // Trozo de expresión regular de un número sin signo, con el separador de miles del formato (escapado).
  const milesSrc = (f) => { const s = sepMiles(f); return s === '' ? '\\d+' : `\\d{1,3}(?:${esc(s)}\\d{3})+|\\d+`; };
  function entero(v, f) {
    if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
    const t = limpia(v);
    if (!new RegExp(`^-?(?:${milesSrc(f)})$`).test(t)) return NaN;
    const s = sepMiles(f);
    return parseInt(s === '' ? t : t.split(s).join(''), 10);
  }

  /* ---------- fecha ---------- */
  const SEPS = '[/.-]';
  const FECHAS = {
    dma: { re: new RegExp(`^(\\d{1,2})(${SEPS})(\\d{1,2})\\2(\\d{4})$`), d: 1, m: 3, a: 4 },
    mda: { re: new RegExp(`^(\\d{1,2})(${SEPS})(\\d{1,2})\\2(\\d{4})$`), d: 3, m: 1, a: 4 },
    amd: { re: new RegExp(`^(\\d{4})(${SEPS})(\\d{1,2})\\2(\\d{1,2})$`), d: 4, m: 3, a: 1 },
  };
  // «dd.mm.aa»: dd día, mm mes, aaaa o aa año; lo demás, tal cual. null si no tiene día, mes y año una sola vez.
  function patronFecha(txt) {
    const t = limpia(txt);
    if (!t || t.length > 20) return null;
    const trozos = t.split(/(aaaa|yyyy|aa|yy|dd|mm)/i).filter((x) => x !== '');
    let src = '^', n = 0;
    const pos = {};
    for (const x of trozos) {
      const k = x.toLowerCase();
      if (/^(aaaa|yyyy|aa|yy)$/.test(k)) { if (pos.a) return null; pos.a = ++n; pos.dos = k.length === 2; src += k.length === 4 ? '(\\d{4})' : '(\\d{2})'; }
      else if (k === 'dd') { if (pos.d) return null; pos.d = ++n; src += '(\\d{1,2})'; }
      else if (k === 'mm') { if (pos.m) return null; pos.m = ++n; src += '(\\d{1,2})'; }
      else src += esc(x);
    }
    return pos.d && pos.m && pos.a ? Object.assign({ re: new RegExp(src + '$') }, pos) : null;
  }
  const patronDe = (f) => { const x = completar(f).fecha; return x.v === 'otro' ? patronFecha(x.txt) : FECHAS[x.v] || FECHAS.dma; };
  const isoDe = (a, m, d) => {
    const t = new Date(Date.UTC(a, m - 1, d));
    if (isNaN(t) || t.getUTCDate() !== d || t.getUTCMonth() !== m - 1 || a < 2000 || a > 2100) return null;
    return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  function fecha(v, f) {
    if (v instanceof Date) return isNaN(v) ? null : isoDe(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
    if (typeof v === 'number') { if (!(v > 20000 && v < 80000)) return null; const d = new Date(Math.round((v - 25569) * 864e5)); return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
    const p = patronDe(f), t = limpia(v), m = p && p.re.exec(t);
    if (!m) return null;
    return isoDe(p.dos ? 2000 + +m[p.a] : +m[p.a], +m[p.m], +m[p.d]);
  }
  const coincideFecha = (v, f) => { const p = patronDe(f); return !!p && typeof v === 'string' && p.re.test(limpia(v)); };
  // Sin formato elegido (el paso de «¿Dónde está cada dato?»): el orden que dé una fecha que exista; si caben dos, día/mes/año.
  const fechaAuto = (v) => { for (const k of ['amd', 'dma', 'mda']) { const r = fecha(v, { fecha: { v: k } }); if (r) return r; } return null; };
  const fechaLetra = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} de ${MESES[+m[2] - 1]} de ${m[1]}` : ''; };

  /* ---------- grupos ---------- */
  function valoresGrupo(f) {
    const g = completar(f).grupos;
    return g.v === '12' ? ['1', '2'] : g.v === 'otro' ? [limpia(g.a), limpia(g.b)] : ['A', 'B'];
  }
  // El valor de la columna Grupo (o del título «Grupo X») como A o B; null si no es ninguno de los dos.
  function grupo(v, f) {
    const t = limpia(v).toUpperCase(), [a, b] = valoresGrupo(f).map((x) => x.toUpperCase());
    return t !== '' && t === a ? 'A' : t !== '' && t === b ? 'B' : null;
  }

  /* ---------- jugadores ---------- */
  // Primer apellido = la primera unidad: las partículas seguidas se pegan a la palabra que las sigue («de la Fuente», «van der Berg»).
  const primerApellido = (ap) => {
    const w = limpia(ap).split(' ');
    let u = w.shift() || '', r = u;
    while (PARTICULAS.has(sinTilde(u)) && w.length) { u = w.shift(); r += ' ' + u; }
    return r;
  };
  // Lo que va detrás del primer apellido es el segundo (contrato 1.1): «Ruiz Soler» → «Soler»; «del Prado Gil» → «Gil». Vacío si no hay.
  const segundoApellido = (ap) => limpia(ap).slice(primerApellido(ap).length).trim();
  const MAYUS = (w) => /\p{L}/u.test(w) && w === w.toUpperCase() && w !== w.toLowerCase();
  // Cómo se ha entendido un nombre escrito de otra manera, con un ejemplo: «PÉREZ GARCÍA Ana», «Ana PÉREZ» o «Pérez García, Ana».
  function ordenOtro(ejemplo) {
    const t = limpia(ejemplo);
    if (!t) return { ok: false, motivo: 'Escribe un nombre tal como sale en el archivo.' };
    if (t.includes(',')) {
      const [ap, ...n] = t.split(','), nombre = limpia(n.join(','));
      return limpia(ap) && nombre ? { ok: true, regla: 'coma', entendido: `Entendido: apellidos «${limpia(ap)}», nombre «${nombre}».` } : { ok: false, motivo: 'Falta el apellido o el nombre junto a la coma.' };
    }
    const w = t.split(' '), may = w.map(MAYUS);
    const antes = may.findIndex((x) => !x), despues = may.lastIndexOf(false);
    if (w.length >= 2 && may[0] && antes > 0) return { ok: true, regla: 'antes', entendido: `Entendido: apellidos «${w.slice(0, antes).join(' ')}», nombre «${w.slice(antes).join(' ')}».` };
    if (w.length >= 2 && may[w.length - 1] && despues >= 0 && despues < w.length - 1) return { ok: true, regla: 'despues', entendido: `Entendido: nombre «${w.slice(0, despues + 1).join(' ')}», apellidos «${w.slice(despues + 1).join(' ')}».` };
    return { ok: false, motivo: 'No sé qué parte es el nombre. Pon una coma entre los apellidos y el nombre («Pérez García, Ana») o los apellidos en MAYÚSCULAS («PÉREZ GARCÍA Ana»).' };
  }
  // Un jugador según el orden elegido: { nombre, apellidos, completo: «Nombre Apellidos» } o null si no encaja.
  function nombreSegun(txt, orden, ordenTxt) {
    const t = limpia(txt);
    if (!t) return null;
    // «Nombre Apellido1 Apellido2»: los dos últimos apellidos (con sus partículas) y todo lo anterior es el nombre; con una sola palabra tras el nombre, un solo apellido.
    if (orden === 'n12') {
      const w = t.split(' ');
      if (w.length < 2) return null;
      let fin = w.length;
      for (let q = 0; q < 2 && fin > 1; q++) { let i = fin - 1; while (i > 1 && PARTICULAS.has(sinTilde(w[i - 1]))) i--; fin = i; }
      return { nombre: w.slice(0, fin).join(' '), apellidos: w.slice(fin).join(' '), completo: t };
    }
    // «Apellido1 Apellido2 Nombre»: los dos primeros apellidos (con sus partículas) y el resto es el nombre; con solo dos palabras, un apellido y el nombre.
    if (orden === 'a12n') {
      const a1 = primerApellido(t), r1 = limpia(t.slice(a1.length)), a2 = r1 ? primerApellido(r1) : '', nombre2 = limpia(r1.slice(a2.length));
      if (!a1 || !r1) return null;
      const ap = nombre2 ? `${a1} ${a2}` : a1, nombre = nombre2 || r1;
      return { nombre, apellidos: ap, completo: `${nombre} ${ap}` };
    }
    let regla = orden === 'apn' ? 'coma' : null;
    if (orden === 'otro') { const o = ordenOtro(ordenTxt); if (!o.ok) return null; regla = o.regla; }
    let ap, nombre;
    if (regla === 'coma') { const i = t.indexOf(','); if (i < 0) return null; ap = limpia(t.slice(0, i)); nombre = limpia(t.slice(i + 1)); }
    else {
      const w = t.split(' '), may = w.map(MAYUS);
      if (regla === 'antes') { const k = may.findIndex((x) => !x); if (k <= 0) return null; ap = w.slice(0, k).join(' '); nombre = w.slice(k).join(' '); }
      else { const k = may.lastIndexOf(false); if (k < 0 || k === w.length - 1) return null; nombre = w.slice(0, k + 1).join(' '); ap = w.slice(k + 1).join(' '); }
    }
    return ap && nombre ? { nombre, apellidos: ap, completo: `${nombre} ${ap}` } : null;
  }
  // El separador entre los dos jugadores, como expresión regular, o null si lo escrito no vale.
  function reSeparador(f) {
    const j = completar(f).jugadores;
    if (j.sep === 'guion') return /\s+[-–—]\s+/;
    if (j.sep === 'barra') return /\s*\/\s*/;
    if (j.sep === 'y') return /\s+y\s+/i;
    const t = limpia(j.sepTxt);
    if (!t || t.length > 10) return null;
    return new RegExp(esLetra(t[0]) || esLetra(t[t.length - 1]) ? `\\s+${esc(t)}\\s+` : `\\s*${esc(t)}\\s*`, 'i');
  }
  const esLegado = (f) => { const j = completar(f).jugadores; return j.sep === 'guion' && j.orden === 'nap'; };
  /* Los dos jugadores de una pareja. texto: «Jugador 1 - Jugador 2» (o con otro separador) o, si vienen en dos columnas, [jugador1, jugador2].
     Devuelve { nombres: [«Nombre Apellidos», …], jug } (jug: nombre, primer apellido y, si lo hay, segundo apellido de cada uno, solo si el orden no es el de siempre) o { error }. */
  function pareja(texto, f) {
    const c = completar(f), j = c.jugadores;
    let partes;
    if (Array.isArray(texto)) partes = texto.map(limpia);
    else {
      const re = reSeparador(c);
      if (!re) return { error: 'el separador entre los dos jugadores está vacío o es demasiado largo' };
      partes = limpia(texto).split(re).map(limpia);
    }
    if (partes.length !== 2 || !partes[0] || !partes[1]) return { error: 'no veo a los dos jugadores separados por el separador elegido' };
    if (j.orden === 'nap') return { nombres: partes };
    const ns = partes.map((p) => nombreSegun(p, j.orden, j.ordenTxt));
    if (ns.some((x) => !x)) return { error: `no encuentro el apellido y el nombre en «${partes[ns.findIndex((x) => !x)]}»` };
    return { nombres: ns.map((x) => x.completo), jug: ns.map((x) => ({ nombre: x.nombre, apellido1: primerApellido(x.apellidos), ...(segundoApellido(x.apellidos) ? { apellido2: segundoApellido(x.apellidos) } : {}), completo: x.completo })) };
  }

  /* ---------- licencias ---------- */
  // Escribe una licencia tal como sale; devuelve cómo la entiende: { ok, entendido, re, prov } (prov: posición del grupo de la provincia, o 0).
  function licenciaOtro(ejemplo) {
    const t = limpia(ejemplo);
    const runs = t.match(/\d+/g) || [];
    if (!t || t.length > 20 || !runs.length) return { ok: false, motivo: 'Escribe una licencia tal como sale en el archivo, con sus cifras (por ejemplo 46/0921).' };
    const trozos = t.split(/(\d+)/), prov = runs.length >= 2;
    let src = '^', k = 0;
    for (const x of trozos) { if (/^\d+$/.test(x)) { k++; src += '(\\d+)'; } else src += esc(x); }
    const numero = parseInt(runs[runs.length - 1], 10);
    return { ok: true, re: new RegExp(src + '$'), prov, n: k, entendido: prov ? `Entendido: provincia ${parseInt(runs[0], 10)}, número ${numero}.` : `Entendido: número ${numero} (sin provincia).` };
  }
  // «46/0921» → 921. Vacía o de otra provincia → 'NO'. Algo que no encaja con la forma elegida → null.
  function licencia(v, f) {
    const l = completar(f).licencias;
    const t = limpia(v);
    if (l.v === 'no') return 'NO';
    if (t === '') return 'NO';
    const num = (s) => (/^\d{1,4}$/.test(s) && +s >= 1 ? +s : null);
    let m;
    if (l.v === 'a') { if (!(m = /^(\d{2})\s*\/\s*(.*)$/.exec(t))) return null; return m[1] !== '46' ? 'NO' : num(m[2]); }
    if (l.v === 'b') { if (!(m = /^(\d{2})(\d{4})$/.exec(t))) return null; return m[1] !== '46' ? 'NO' : num(m[2]); }
    if (l.v === 'c') return num(t);
    const o = licenciaOtro(l.txt);
    if (!o.ok || !(m = o.re.exec(t))) return null;
    if (o.prov && +m[1] !== 46) return 'NO';
    return num(m[o.n]);
  }

  /* ---------- descanso y retiradas ---------- */
  // partes: los textos de los jugadores (uno si vienen juntos, dos si van en columnas).
  function esDescanso(partes, f) {
    const d = completar(f).descanso, ps = partes.map(limpia), junto = ps.filter((x) => x !== '').join(' - ');
    if (d.v === 'xxx') return RELLENO.test(junto);
    if (d.v === 'descanso') return /^descanso$/i.test(junto);
    if (d.v === 'vacia') return junto === '';
    if (d.v === 'otro') { const t = limpia(d.txt).toLowerCase(); return t !== '' && ps.some((x) => x.toLowerCase().includes(t)); }
    return false;
  }
  const MARCAS = { asterisco: '*', pr: '(R)', r: 'R', ret: 'Ret.' };
  const marcaDe = (f) => { const r = completar(f).retiradas; return r.v === 'otro' ? limpia(r.txt) : MARCAS[r.v] || ''; };
  // Quita la marca de retirada del texto de los jugadores. Una marca de letras solo vale suelta: la R de «Rosa» no cuenta.
  function quitarMarca(texto, f) {
    const t = limpia(texto), m = marcaDe(f);
    if (!m) return { texto: t, marcada: false };
    const antes = esLetra(m[0]) ? '(?<![\\p{L}\\p{N}])' : '', despues = esLetra(m[m.length - 1]) ? '(?![\\p{L}\\p{N}])' : '';
    const re = new RegExp(antes + esc(m) + despues, m.length === 1 && esLetra(m) ? 'u' : 'iu');
    if (!re.test(t)) return { texto: t, marcada: false };
    return { texto: limpia(t.replace(re, ' ').replace(/\s+([-–—/])\s*$/, '').replace(/^\s*[-–—/]\s+/, '')), marcada: true };
  }

  /* ---------- lo escrito a mano que no vale ---------- */
  function problema(f) {
    const c = completar(f), p = {};
    if (c.miles.v === 'otro' && (!limpia(c.miles.txt) || /\d/.test(c.miles.txt) || c.miles.txt.length > 3)) p.miles = 'Escribe el separador de miles: uno o dos signos que no sean cifras.';
    if (c.fecha.v === 'otro' && !patronFecha(c.fecha.txt)) p.fecha = 'Escribe la fecha como el ejemplo dd.mm.aa (dd día, mm mes, aa o aaaa año).';
    if (c.grupos.col && c.grupos.v === 'otro' && (!limpia(c.grupos.a) || !limpia(c.grupos.b) || limpia(c.grupos.a).toUpperCase() === limpia(c.grupos.b).toUpperCase())) p.grupos = 'Escribe el valor del grupo A y el del B, distintos.';
    if (c.jugadores.sep === 'otro' && !reSeparador(c)) p.sep = 'Escribe el separador que hay entre los dos jugadores (hasta 10 signos o letras).';
    if (c.jugadores.orden === 'otro') { const o = ordenOtro(c.jugadores.ordenTxt); if (!o.ok) p.orden = o.motivo; }
    if (c.licencias.v === 'otro') { const o = licenciaOtro(c.licencias.txt); if (!o.ok) p.licencias = o.motivo; }
    if (c.descanso.v === 'otro' && !limpia(c.descanso.txt)) p.descanso = 'Escribe el texto que marca el descanso (por ejemplo Bye).';
    if (c.retiradas.v === 'otro' && !limpia(c.retiradas.txt)) p.retiradas = 'Escribe la marca de las retiradas (un texto o un signo).';
    for (const [k, t] of [['miles', c.miles.txt], ['fecha', c.fecha.txt], ['sep', c.jugadores.sepTxt], ['orden', c.jugadores.ordenTxt], ['licencias', c.licencias.txt], ['descanso', c.descanso.txt], ['retiradas', c.retiradas.txt]])
      if (String(t || '').length > MAX_OTRO) p[k] = 'Está escrito demasiado largo.';
    return p;
  }

  /* ---------- detectar: el formato que parece tener el archivo ---------- */
  // origen: { filas: [{ partes, grupo, lics, numeros }], fechas, titulosGrupo, hayGrupo, excel, porSeparado, miles? }
  const unicos = (a) => [...new Set(a)];
  const pareceFecha = (t) => /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/.test(limpia(t));
  const junto = (x) => x.partes.map(limpia).filter((t) => t !== '').join(' - ');
  function detectarMiles(nums) {
    const t = nums.filter((x) => typeof x === 'string').map((x) => limpia(x).replace(/^-/, ''));
    if (t.some((x) => /^\d{1,3}(\.\d{3})+$/.test(x))) return 'punto';
    if (t.some((x) => /^\d{1,3}(,\d{3})+$/.test(x))) return 'coma';
    if (t.some((x) => /^\d{1,3}( \d{3})+$/.test(x))) return 'espacio';
    return t.some((x) => /^\d{4,}$/.test(x)) ? 'ninguno' : 'punto';
  }
  function detectar(o) {
    const f = defecto(), filas = o.filas || [];
    f.miles.v = o.miles || detectarMiles(filas.flatMap((x) => x.numeros || []));
    // fecha: el orden que deja fechas que existan (si caben dos, día/mes/año)
    const fs = (o.fechas || []).filter((x) => typeof x === 'string');
    if (fs.length) {
      let mejor = 0;
      for (const k of ['amd', 'dma', 'mda']) { const n = fs.filter((x) => fecha(x, { fecha: { v: k } })).length; if (n > mejor) { mejor = n; f.fecha.v = k; } }
      const m = !mejor && /^(\d{1,2})(\D)(\d{1,2})\2(\d{2})$/.exec(limpia(fs[0]));
      if (m) { f.fecha.v = 'otro'; f.fecha.txt = +m[1] > 12 || +m[3] <= 12 ? `dd${m[2]}mm${m[2]}aa` : `mm${m[2]}dd${m[2]}aa`; }
    }
    // grupos
    f.grupos.col = !!o.hayGrupo;
    if (f.grupos.col) {
      const vs = unicos(filas.map((x) => limpia(x.grupo).toUpperCase()).filter(Boolean)).sort();
      if (vs.every((v) => /^[AB]$/.test(v)) || vs.length > 2) f.grupos.v = 'ab';
      else if (vs.every((v) => /^[12]$/.test(v))) f.grupos.v = '12';
      else { f.grupos.v = 'otro'; f.grupos.a = vs[0] || ''; f.grupos.b = vs[1] || ''; }
    } else f.grupos.v = (o.titulosGrupo || []).length ? 'titulos' : 'uno';
    // jugadores
    const reales = filas.filter((x) => x.partes.length === 1 && limpia(x.partes[0]) !== '');
    if (!o.porSeparado && reales.length) {
      let mejor = 0;
      for (const k of ['guion', 'barra', 'y']) {
        const re = reSeparador({ jugadores: { sep: k } }), n = reales.filter((x) => limpia(x.partes[0]).split(re).length === 2).length;
        if (n > mejor) { mejor = n; f.jugadores.sep = k; }
      }
    }
    const re = reSeparador(f), textos = o.porSeparado ? filas.flatMap((x) => x.partes.map(limpia)).filter(Boolean) : reales.flatMap((x) => { const p = limpia(x.partes[0]).split(re); return p.length === 2 ? p : []; });
    f.jugadores.orden = textos.length && textos.filter((t) => t.includes(',')).length * 2 > textos.length ? 'apn' : 'nap';
    // descanso: la pareja de relleno, o un texto que no son dos jugadores, o una fila sin jugadores
    if (filas.some((x) => esDescanso(x.partes, f))) f.descanso.v = 'xxx';
    else {
      const raros = filas.filter((x) => { const t = x.partes.map(limpia); return t.filter(Boolean).length === 1 && (x.partes.length > 1 || limpia(x.partes[0]).split(re).length !== 2) || (!t.some(Boolean)); });
      const ts = unicos(raros.map((x) => limpia(junto(x))));
      if (ts.length === 1 && ts[0] === '') f.descanso.v = 'vacia';
      else if (ts.length === 1 && /^descanso$/i.test(ts[0])) f.descanso.v = 'descanso';
      else if (ts.length === 1) { f.descanso.v = 'otro'; f.descanso.txt = ts[0]; }
      else f.descanso.v = 'ninguno';
    }
    // retiradas: la marca que más sale junto a los jugadores
    let mejorR = 0;
    for (const k of ['pr', 'asterisco', 'ret', 'r']) {
      const n = filas.filter((x) => (k === 'r' ? /(^|\s)R$|^R\s/.test(junto(x)) : quitarMarca(junto(x), { retiradas: { v: k } }).marcada)).length;
      if (n > mejorR) { mejorR = n; f.retiradas.v = k; }
    }
    // licencias (solo en Excel)
    const ls = filas.flatMap((x) => x.lics || []).map(limpia).filter(Boolean);
    if (o.excel) {
      if (!ls.length) f.licencias.v = 'no';
      else if (ls.some((x) => /^\d{2}\s*\/\s*\S/.test(x))) f.licencias.v = 'a';
      else if (ls.every((x) => /^\d{6}$/.test(x))) f.licencias.v = 'b';
      else if (ls.every((x) => /^\d{1,4}$/.test(x))) f.licencias.v = 'c';
      else { f.licencias.v = 'otro'; f.licencias.txt = ls[0]; }
    }
    return f;
  }

  /* ---------- finalizar: lo que pide el paso y no sale del archivo ---------- */
  const marcadasDe = (r) => [...r.grupos.A.map((x) => ['A', x]), ...r.grupos.B.map((x) => ['B', x])].filter(([, x]) => x.marcada && !x.ficticia);
  // Clasificación final o no, y qué pasó con cada pareja marcada como retirada (casos 9, 9J1, 9J2, 10 y E de Decisiones_arbitro.md).
  // casos: { [nº de pareja]: { caso, desde, nombre, quien, partidas, lic } }, todo texto. Devuelve { marcadas, pendientes: [{ num, msg }] }.
  function finalizar(r, f) {
    const c = completar(f), np = r.datos.partidas, out = { marcadas: [], pendientes: [] };
    r.final = c.final !== false;
    r.sust = [];
    for (const [g, x] of marcadasDe(r)) {
      x.ret = null; x.caso = null;
      const jugs = (x.jug ? x.jug.map((j) => j.completo) : x.nombres) || String(x.pareja).split(/\s+[-–—]\s+/);
      out.marcadas.push({ num: x.num, grupo: g, pareja: x.pareja, jugadores: jugs, pg: x.pg, pp: x.pp, ref: x._donde, sugerida: np && x.pg + x.pp < np ? x.pg + x.pp + 1 : '' });
      const a = (c.retiradas.casos || {})[x.num], pend = (msg) => out.pendientes.push({ num: x.num, msg: `Pareja ${x.num}: ${msg}` });
      if (!a || !a.caso) { pend('dime qué pasó.'); continue; }
      if (a.caso === '9' || a.caso === '10') {
        const d = entero(limpia(a.desde), c);
        if (!(d >= 1 && d <= np)) { pend(`escribe desde qué partida se retiró (de 1 a ${np}).`); continue; }
        x.ret = d; x.caso = a.caso;
      } else if (a.caso === '9J1' || a.caso === '9J2') x.caso = a.caso;
      else if (a.caso === 'E') {
        const nombre = limpia(a.nombre), quien = limpia(a.quien), partidas = entero(limpia(a.partidas), c), lic = limpia(a.lic).toUpperCase() || 'NO';
        if (!nombre || /\d|@/.test(nombre) || nombre.length > 60) { pend('escribe el nombre de quien jugó en su lugar.'); continue; }
        if (quien !== '1' && quien !== '2') { pend('di a quién sustituyó, al jugador 1 o al 2.'); continue; }
        if (!(partidas >= 1 && partidas <= np - 1)) { pend(`escribe cuántas partidas jugó el sustituto (de 1 a ${np - 1}).`); continue; }
        if (lic !== 'NO' && !/^\d{1,4}$/.test(lic)) { pend('la licencia del sustituto es un número o NO.'); continue; }
        r.sust.push({ _ref: x._ref, _hoja: x._hoja, grupo: g, num: x.num, nombre, lic: lic === 'NO' ? 'NO' : +lic, quien: +quien, partidas, caso: 'E' });
      } else pend('dime qué pasó.');
    }
    return out;
  }

  /* ---------- analizar: leer con el formato elegido y decir qué se ha entendido ---------- */
  const filasTxt = (n) => `${n} ${n === 1 ? 'fila' : 'filas'}`;
  const hallazgo = (t, n) => (n ? `He encontrado "${t}" en ${filasTxt(n)}` : `No encuentro "${t}" en el archivo`);
  const contiene = (t, x) => limpia(t).toLowerCase().includes(limpia(x).toLowerCase());
  function avisosOtro(o, c, r) {
    const fs = o.filas, out = {};
    if (c.miles.v === 'otro' && !problema(c).miles) out.miles = hallazgo(sepMiles(c), fs.filter((x) => (x.numeros || []).some((t) => String(t).includes(sepMiles(c)))).length);
    if (c.fecha.v === 'otro' && !problema(c).fecha) {
      const hay = (o.fechas || []).filter((x) => typeof x === 'string' && coincideFecha(x, c)).length, iso = hay && r && /^\d{4}-/.test(r.datos.fecha || '') ? r.datos.fecha : null;
      out.fecha = iso ? `Con «${limpia(c.fecha.txt)}» leo ${fechaLetra(iso)}` : `No encuentro una fecha con la forma «${limpia(c.fecha.txt)}» en el archivo`;
    }
    if (c.grupos.col && c.grupos.v === 'otro' && !problema(c).grupos) {
      const n = (t) => fs.filter((x) => limpia(x.grupo).toUpperCase() === limpia(t).toUpperCase()).length;
      out.grupos = `${hallazgo(limpia(c.grupos.a), n(c.grupos.a))}; ${hallazgo(limpia(c.grupos.b), n(c.grupos.b)).replace(/^He encontrado/, 'he encontrado').replace(/^No encuentro/, 'no encuentro')}`;
    }
    if (c.jugadores.sep === 'otro' && !problema(c).sep) out.sep = hallazgo(limpia(c.jugadores.sepTxt), fs.filter((x) => x.partes.some((p) => contiene(p, c.jugadores.sepTxt))).length);
    if (c.jugadores.orden === 'otro') {
      const e = ordenOtro(c.jugadores.ordenTxt);
      const bien = fs.filter((x) => !pareja(x.partes.length === 1 ? x.partes[0] : x.partes, c).error && !esDescanso(x.partes, c)).length;
      out.orden = e.ok ? `${e.entendido} Lo leo bien en ${filasTxt(bien)}.` : e.motivo;
    }
    if (c.licencias.v === 'otro') {
      const e = licenciaOtro(c.licencias.txt), ls = fs.flatMap((x) => x.lics || []).map(limpia).filter(Boolean), bien = e.ok ? ls.filter((t) => licencia(t, c) !== null).length : 0;
      out.licencias = e.ok ? `${e.entendido} La leo bien en ${bien} de ${ls.length} licencias.` : e.motivo;
    }
    if (c.descanso.v === 'otro' && limpia(c.descanso.txt)) out.descanso = hallazgo(limpia(c.descanso.txt), fs.filter((x) => esDescanso(x.partes, c)).length);
    if (c.retiradas.v === 'otro' && limpia(c.retiradas.txt)) out.retiradas = hallazgo(limpia(c.retiradas.txt), fs.filter((x) => quitarMarca(junto(x), c).marcada).length);
    return out;
  }
  function resumen(r, f) {
    const A = r.grupos.A.length, B = r.grupos.B.length, n = A + B, np = r.datos.partidas, m = marcadasDe(r).length;
    return `${n} ${n === 1 ? 'pareja' : 'parejas'}${B ? `: ${A} en el grupo A y ${B} en el B` : n === 1 ? ', en el grupo A' : ', todas en el grupo A'}. Descanso: ${r.rellenos ? (r.rellenos === 1 ? 'una pareja' : `${r.rellenos} parejas`) : 'ninguno'}.${m ? ` Retiradas: ${m}.` : ''} ${np ? `Partida ${np}` : 'Partidas sin dato'}, ${completar(f).final === false ? 'intermedia' : 'final'}`;
  }
  // El aviso de la casilla «Nº de partidas» de la hoja Torneos del Excel del ranking, que la mesa rellena a mano: vacía, el torneo no da puntos a nadie (artículo 6).
  const avisoPartidas = (n) => (Number.isInteger(n) && n >= 1
    ? `En tu Excel del ranking, hoja Torneos, escribe ${n} en "Nº de partidas" de este torneo. Si la dejas vacía, nadie puntúa.`
    : 'No sé cuántas partidas se jugaron. Mira el número en el acta y escríbelo en tu Excel del ranking, hoja Torneos, en "Nº de partidas" de este torneo. Si la dejas vacía, nadie puntúa.');
  const FILAS_LEIDAS = 3;
  function leida(r, ref) {
    for (const g of ['A', 'B']) for (const x of r.grupos[g]) if (x._donde === ref) return { puesto: x.puesto, grupo: g, num: x.num, jugadores: x.nombres || (x.jug ? x.jug.map((j) => j.completo) : String(x.pareja).split(/\s+[-–—]\s+/)), lics: [x.lic1, x.lic2], pg: x.pg, pp: x.pp, dif: x.dif, pf: x.pf, pc: x.pc,
      etiqueta: x.ficticia ? 'descanso' : x.marcada ? 'marcada' : '' };
    const m = r.lineasMalas.find((y) => (y.pag ? `página ${y.pag}, línea ${y.n}` : `fila ${y.n}`) === ref);
    return { malo: m ? m.motivo : 'no se ha podido leer' };
  }
  /* o: el origen (clasifpdf.origen, clasifaccess.origen o columnas.origen). Devuelve { fmt, r, fallos, avisos, otros, fechaLetra, resumen, crudo, muestra, marcadas, pendientes }.
     fallos: lo que no deja seguir; avisos: lo que se enseña pero deja seguir (la revisión de siempre lo vuelve a decir). */
  function analizar(o, fmt) {
    const c = completar(fmt), x = o.leer(c), fallos = [], avisos = [];
    const res = { fmt: c, r: x.r || null, fallos, avisos, otros: {}, fechaLetra: '', resumen: '', crudo: o.crudo(FILAS_LEIDAS), muestra: [], marcadas: [], pendientes: [] };
    const p = problema(c);
    for (const k of Object.keys(p)) fallos.push(p[k]);
    fallos.push(...(x.fallos || []).filter((t) => !fallos.includes(t)));
    const r = x.r;
    res.otros = avisosOtro(o, c, r);
    if (!r) { res.muestra = x.muestra ? x.muestra.map((m) => ({ puesto: m.puesto, grupo: m.grupo, num: m.num, jugadores: String(m.pareja).split(/\s+[-–—]\s+/), pg: m.pg, pp: m.pp, dif: m.dif, pf: m.pf, pc: m.pc, lics: [], etiqueta: '' })) : []; return res; }
    const fin = finalizar(r, c);
    res.marcadas = fin.marcadas; res.pendientes = fin.pendientes;
    const total = r.grupos.A.length + r.grupos.B.length;
    if (!total) fallos.push('Con este formato no he podido leer ninguna pareja. Mira los puntos de arriba: el separador de miles, el de los jugadores y el descanso son los que más fallan.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.datos.fecha || '')) {
      const cruda = (o.fechas || []).find((v) => v !== undefined && v !== null && v !== '');
      fallos.push(cruda === undefined ? 'No encuentro la fecha del campeonato en el archivo.' : `No puedo leer la fecha «${limpia(cruda)}» con ese formato. Elige otro orden o escríbelo como el ejemplo.`);
    } else res.fechaLetra = fechaLetra(r.datos.fecha);
    const malas = r.lineasMalas.length;
    if (malas) {
      const t = `${malas === 1 ? 'Una fila no se ha podido leer' : `${malas} filas no se han podido leer`} con este formato: ${r.lineasMalas.slice(0, 3).map((m) => `${m.pag ? `página ${m.pag}, línea ${m.n}` : `fila ${m.n}`} (${m.motivo})`).join('; ')}${malas > 3 ? '…' : ''}.`;
      (malas * 2 >= o.filas.length ? fallos : avisos).push(t);
    }
    const hayRelleno = o.filas.filter((q) => esDescanso(q.partes, { descanso: { v: 'xxx' } })).length;
    if (hayRelleno && c.descanso.v === 'ninguno') fallos.push(`Hay ${filasTxt(hayRelleno)} con «${RELLENO_TXT}», que es el descanso, y has dicho que no hay descanso.`);
    else if (hayRelleno && c.descanso.v !== 'xxx') avisos.push(`También hay ${filasTxt(hayRelleno)} con «${RELLENO_TXT}»: con este formato se leen como una pareja más.`);
    if (!c.final) avisos.push('Esta clasificación no es la final. Pásala al ranking cuando tengas la última.');
    res.fallos.push(...res.pendientes.map((q) => q.msg));
    res.resumen = resumen(r, c);
    res.muestra = o.filas.slice(0, FILAS_LEIDAS).map((q) => Object.assign({ ref: q.ref }, leida(r, q.ref)));
    return res;
  }

  // «Nombre Apellido1 Apellido2» con 4 o más palabras y sin partículas puede ser un nombre compuesto o un apellido compuesto: no se parte solo (plantilla oficial)
  const dudosoN12 = (t) => { const w = limpia(t).split(' ').filter(Boolean); return w.length >= 4 && !w.some((x) => PARTICULAS.has(sinTilde(x))); };
  // Las maneras de partir un nombre de n palabras: [palabras del nombre, palabras del primer apellido]; lo que sobra es el segundo apellido
  const opcionesN12 = (t) => { const n = limpia(t).split(' ').filter(Boolean).length, o = []; for (let a = 1; a < n; a++) for (let b = 1; a + b <= n; b++) o.push([a, b]); return o; };
  const partirN12 = (t, [a, b]) => { const w = limpia(t).split(' ').filter(Boolean), ap2 = w.slice(a + b).join(' '); return { nombre: w.slice(0, a).join(' '), apellido1: w.slice(a, a + b).join(' '), ...(ap2 ? { apellido2: ap2 } : {}), completo: w.join(' ') }; };
  // El nombre de un archivo puede acabar en la web (si el Excel no trae el nombre del torneo): no se usa si parece un correo, un teléfono o una cifra larga
  const datoPersonal = (t) => /@|[6-9](?:[\s.\-]?\d){8}|\+\s?\d{2}|\d{9,}/.test(String(t == null ? '' : t));
  const API = { datoPersonal, dudosoN12, opcionesN12, partirN12, analizar, finalizar, resumen, avisoPartidas, marcadasDe, MESES, RELLENO, RELLENO_TXT, MAX_OTRO, limpia, esc, sinTilde, defecto, completar, sepMiles, milesSrc, entero, patronFecha, fecha, coincideFecha, pareceFecha, detectar, detectarMiles, fechaAuto, fechaLetra, valoresGrupo, grupo,
    primerApellido, segundoApellido, ordenOtro, nombreSegun, reSeparador, esLegado, pareja, licenciaOtro, licencia, esDescanso, marcaDe, quitarMarca, problema };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Formato = API;
})(typeof window !== 'undefined' ? window : globalThis);
