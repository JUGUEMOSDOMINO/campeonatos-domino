// Copia de programas-domino/tools/ranking/motor_ranking.js: si cambia allí, se copia aquí (y al revés). Lo usa publicar.html (assets/ranking-sombra.js) para comparar con el Excel.
// Cálculo del Ranking FVD Jaume I sin Excel. Sigue a tools/ranking/ref_ranking.py (la referencia) y devuelve el mismo documento
// que la web lee de la hoja WEB del Excel (Ranking.leer en assets/ranking.js). Entrada: los datos de docs/ranking/Datos_ranking.md.
// Sin dependencias, sin DOM y sin red: vale en Node y en el navegador. Donde la referencia se caería (falta el número de partidas,
// un código que no está en Jugadores) hace lo que hace el Excel.
(function (raiz) {
  'use strict';

  const VERSION_DATOS = 1;                 // versión del formato de datos
  const VERSION_WEB = '1.4';               // versión del contrato del ranking en la web (la de b_ranking.py)

  // Anexo II del reglamento: puestos 1 a 50 (400: 1 a 39)
  const TABLA = {
    1000: [1000, 900, 850, 800, 750, 710, 670, 630, 600, 570, 540, 510, 480, 450, 430, 410, 390, 370, 350, 340,
      330, 320, 310, 300, 290, 280, 270, 260, 250, 240, 230, 220, 210, 200, 195, 190, 185, 180, 175, 170,
      165, 160, 155, 150, 145, 140, 135, 130, 125, 120],
    800: [800, 700, 650, 600, 560, 520, 500, 480, 460, 440, 420, 400, 380, 360, 340, 330, 320, 310, 300, 290,
      280, 270, 260, 250, 240, 230, 220, 210, 200, 195, 190, 185, 180, 175, 170, 165, 160, 155, 150, 145,
      140, 135, 130, 125, 120, 115, 110, 105, 100, 99],
    600: [600, 550, 525, 500, 480, 460, 440, 420, 400, 380, 365, 350, 335, 320, 305, 290, 275, 260, 250, 240,
      230, 220, 210, 200, 190, 180, 170, 160, 150, 145, 140, 135, 130, 125, 120, 115, 110, 105, 100, 98,
      96, 94, 92, 90, 88, 86, 84, 82, 80, 79],
    400: [400, 350, 325, 300, 280, 260, 250, 240, 230, 220, 210, 200, 190, 180, 170, 165, 160, 155, 150, 145,
      140, 135, 130, 125, 120, 115, 110, 105, 100, 98, 96, 94, 92, 90, 88, 86, 84, 82, 80],
  };
  const PASO = { 1000: 5, 800: 1, 600: 1 };            // «Resto»: de 5 en 5 o de 1 en 1, mínimo 10
  const MIN_PARTIDAS = { 1000: 7, 800: 7, 600: 7, 400: 4 };
  const MAX_PUESTO_PLAZA = 20, MAX_PAREJA = 10;
  const TITULARES = { sp: 2, federacion: 1 };
  const CAMPOS_PAREJA = ['lic1', 'nombre1', 'lic2', 'nombre2'];
  const CAMPOS_FILA = ['grupo', 'puesto', 'lic1', 'nombre1', 'lic2', 'nombre2', 'retirada', 'lic_sust', 'nombre_sust', 'sustituye_a', 'partidas_sust', 'caso'];

  // Motivo de cada 0, tal como lo leerá el árbitro
  const MOTIVOS = {
    no_jugo: 'No jugó este torneo.',
    pocas_parejas: 'Menos de 20 parejas: el torneo no da puntos.',
    puesto_sin_puntos: 'Ese puesto no tiene puntos en la tabla.',
    faltan_partidas: 'Falta el número de partidas del torneo.',
    falta_fecha: 'Falta la fecha del torneo: no se sabe qué licencias valían.',
    abandono: 'Abandonó o fue expulsado: no puntúa en este torneo.',
    retirada: 'Su pareja se retiró: no puntúa.',
    sustituto_eventual: 'Entró de sustituto un rato: los puntos son para el titular.',
    falta_caso: 'Falta decir qué clase de sustitución fue.',
    sin_partidas: 'No jugó ninguna partida de las que puntúan.',
    sustituido_entero: 'Otro jugador jugó en su lugar todas las partidas.',
    antes_del_alta: 'Jugó antes de darse de alta y no se cuentan los resultados anteriores.',
    licencia_no_vigente: 'La licencia no estaba en vigor en la fecha del torneo.',
    no_federado: 'Jugó como no federado.',
  };

  const vacio = (x) => x === null || x === undefined || x === '';
  const texto = (x) => (vacio(x) ? '' : String(x));
  const recorta = (x) => { const s = texto(x).trim(); return s === '' ? null : s; };
  const numero = (x) => (typeof x === 'number' && isFinite(x) ? x : 0);
  const esEntero = (x) => typeof x === 'number' && Number.isInteger(x);

  function puntosPuesto(cat, p) {
    const t = TABLA[cat];
    p = Math.trunc(p);
    if (!t || p < 1 || p > 200) return null;
    if (p <= t.length) return t[p - 1];
    if (!PASO[cat]) return null;
    return Math.max(10, t[t.length - 1] - PASO[cat] * (p - t.length));
  }

  // Licencia tal como se escribe: 9164, '9164' o '46/ 9164' → 9164; 'NO12', 'F3' → texto; 'NO' o vacío → null.
  function lic(x) {
    if (x === null || x === undefined) return null;
    let s = String(x).trim().toUpperCase();
    if (s.startsWith('46/')) s = s.slice(3).trim();
    if (/^\d+$/.test(s)) return Number(s);
    return s === '' || s === 'NO' ? null : s;
  }

  // '2026-27' → [2026, 2027]: los años de licencias de la temporada.
  function años(temporada) {
    const [a1, a2] = String(temporada || '').split('-');
    return [Number(a1), a2 && a2.length === 2 ? Number(a1.slice(0, 2) + a2) : Number(a2)];
  }

  const redondea = (num, den) => (den ? Math.floor((2 * num + den) / (2 * den)) : 0);   // ROUND de Excel; sin partidas, 0

  function fila(f) {
    const o = {};
    for (const k of CAMPOS_FILA) o[k] = vacio(f[k]) ? null : f[k];
    o.grupo = o.grupo === null ? null : String(o.grupo).toUpperCase();
    o.caso = o.caso === null ? null : String(o.caso).trim().toUpperCase() || null;
    if (o.sustituye_a === '1' || o.sustituye_a === '2') o.sustituye_a = Number(o.sustituye_a);
    return o;
  }
  const filaVacia = (f) => CAMPOS_FILA.every((k) => vacio(f[k]));
  const esPareja = (f) => CAMPOS_PAREJA.some((k) => !vacio(f[k]));

  // Licencias, jugadores y búsqueda del código que puntúa con una licencia en una fecha.
  function indices(datos) {
    const aj = datos.ajustes || {};
    const [a1, a2] = años(datos.temporada);
    const lics = (datos.licencias || []).filter((l) => !vacio(l.licencia)).map((l) => ({
      lic: lic(l.licencia), codigo: recorta(l.codigo), asociacion: recorta(l.asociacion),
      desde: numero(l.desde), hasta: numero(l.hasta) || 9999, alta: recorta(l.alta),
    }));
    for (const l of lics) l.desdeCuando = l.alta || (l.desde ? `${l.desde}-01-01` : '0000-00-00');
    const porLic = new Map(), porCodigo = new Map(), jugadores = new Map();
    for (const l of lics) {
      if (l.lic !== null) (porLic.get(l.lic) || porLic.set(l.lic, []).get(l.lic)).push(l);
      if (l.codigo) (porCodigo.get(l.codigo) || porCodigo.set(l.codigo, []).get(l.codigo)).push(l);
    }
    for (const j of datos.jugadores || []) if (recorta(j.codigo)) jugadores.set(recorta(j.codigo), j);
    const antes = !!aj.antes_alta;

    // {codigo, noVigente}: el que puntúa con x en la fecha f (ISO), y si la licencia de la FVD no vale ese año
    function codigo(x, f) {
      x = lic(x);
      if (f === null) return { codigo: null, noVigente: false };
      const anio = Number(f.slice(0, 4));
      if (typeof x === 'number') {
        const enAnio = (porLic.get(x) || []).filter((l) => l.desde <= anio && anio <= l.hasta);
        for (const l of enAnio) if (antes || f >= l.desdeCuando) return { codigo: l.codigo, noVigente: false };
        return { codigo: null, noVigente: !enAnio.length };
      }
      if (x === null || !antes) return { codigo: null, noVigente: false };
      for (const l of porLic.get(x) || []) {          // NO/F de alguien que se federa más tarde en la temporada
        if (!l.codigo) continue;
        for (const m of porCodigo.get(l.codigo) || []) {
          if (typeof m.lic === 'number' && m.desdeCuando > f && Number(m.desdeCuando.slice(0, 4)) <= a2) return { codigo: l.codigo, noVigente: false };
        }
      }
      return { codigo: null, noVigente: false };
    }

    // A quién podría pertenecer una fila que no dio puntos a nadie, y por qué
    function porQueNo(x, f) {
      x = lic(x);
      const todas = x === null ? [] : (porLic.get(x) || []).filter((l) => l.codigo);
      const out = new Map();
      for (const l of todas) {
        let motivo;
        if (f === null) motivo = 'falta_fecha';
        else if (typeof x !== 'number') motivo = 'no_federado';
        else {
          const anio = Number(f.slice(0, 4));
          motivo = todas.some((m) => m.codigo === l.codigo && m.desde <= anio && anio <= m.hasta) ? 'antes_del_alta' : 'licencia_no_vigente';
        }
        out.set(l.codigo, motivo);
      }
      return out;
    }

    function licenciasDe(c) {
      const fvd = (porCodigo.get(c) || []).filter((l) => typeof l.lic === 'number' && l.desde <= a2).sort((x, y) => x.desde - y.desde);
      if (!fvd.length) return { licencia: null, licencia_ant: null, asociacion: null };
      const vig = fvd[fvd.length - 1];
      const ant = fvd.slice(0, -1).filter((l) => l.hasta >= a1 && l.lic !== vig.lic);
      const fmt = (l) => '46/ ' + String(l.lic).padStart(4, '0');
      return { licencia: fmt(vig), licencia_ant: ant.length ? fmt(ant[ant.length - 1]) : null, asociacion: vig.asociacion };
    }

    return { lics, porLic, porCodigo, jugadores, codigo, porQueNo, licenciasDe, a1, a2, antes };
  }

  function categoria(t, n) {
    if (t.categoria_forzada) return t.categoria_forzada;
    if (t.tipo === 'sp' || t.tipo === 'federacion') return 1000;
    return n >= 60 ? 800 : n >= 40 ? 600 : n >= 20 ? 400 : 0;
  }

  // Un torneo: categoría, puntos de cada jugador (con el motivo de cada 0) y errores de sus filas.
  function torneo(t, ix) {
    const filas = (t.resultados || []).map(fila);
    const cargado = filas.some((f) => !filaVacia(f));
    const parejas = filas.filter(esPareja);
    const n = parejas.filter((f) => !esEntero(f.retirada) || f.retirada > 1).length;
    const nA = parejas.reduce((m, f) => (f.grupo === 'A' ? Math.max(m, numero(f.puesto)) : m), 0);
    const cat = cargado ? categoria(t, n) : null;
    const info = { col: t.col, nombre: t.nombre === undefined ? null : t.nombre, tipo: t.tipo || null, cargado, n_parejas: n, n_a: nA, categoria: cat };
    const errores = [], puntos = new Map(), abandono = new Set(), otros = new Map();
    const err = (nivel, tipo, i) => errores.push({ nivel, tipo, col: t.col, fila: i === undefined ? null : i });
    const res = { info, filas, errores, puntos, abandono, otros, P: numero(t.partidas), fLic: recorta(t.fecha_licencias) || recorta(t.fecha) };
    if (!cargado) return res;
    const P = res.P, f = res.fLic;
    if (cat === 0) err('✖', 'pocas_parejas');
    else if (P < MIN_PARTIDAS[cat]) err('⚠', 'pocas_partidas');
    const vistos = new Set();
    let fueraTabla = false;
    filas.forEach((x, i) => {
      if (!esPareja(x)) return;
      const ret = x.retirada, valida = esEntero(ret) && ret >= 1 && ret <= P;
      if (ret !== null && !valida) err('✖', 'retirada_fuera', i);
      const pf = x.grupo === 'A' ? numero(x.puesto) : nA + numero(x.puesto);
      let N = cat ? puntosPuesto(cat, pf) : 0;
      let motivoN = cat ? null : 'pocas_parejas';
      if (N === null) {                                                     // uno por torneo: la categoría no llega a ese puesto
        if (!fueraTabla) err('✖', 'puesto_fuera_tabla', i);
        fueraTabla = true; N = 0; motivoN = 'puesto_sin_puntos';
      }
      const subs = [];
      filas.forEach((g, r) => { if (g.grupo === x.grupo && g.puesto === x.puesto && (g.sustituye_a === 1 || g.sustituye_a === 2)) subs.push([r, g]); });
      const reparto = [];                                                   // [licencia, puntos, fila, abandono, motivo del 0]
      const casoF = x.caso, retirada = ret !== null && casoF !== '9J1' && casoF !== '9J2';
      for (const [hueco, campo] of [[1, 'lic1'], [2, 'lic2']]) {
        const sk = subs.filter(([, g]) => g.sustituye_a === hueco);
        const seVa = casoF === '9J' + hueco, sub9 = sk.some(([, g]) => g.caso === '9');
        const s10 = sk.reduce((a, [, g]) => a + (g.caso === '10' ? numero(g.partidas_sust) : 0), 0);
        let tit = seVa || sub9 ? 0 : redondea(N * (P - s10), P);
        if (retirada) tit = valida && casoF === '10' && !sk.length ? redondea(N * (ret - 1), P) : 0;   // retirada avisada: las partidas que jugó
        const noPuntua = seVa || (retirada && casoF === '9') || sub9;       // por el caso 9, para la marca de la web
        const motivo = noPuntua ? 'abandono' : retirada ? 'retirada' : motivoN || (!P ? 'faltan_partidas' : 'sustituido_entero');
        reparto.push([x[campo], tit, i, noPuntua, motivo]);
        for (const [r, g] of sk) {
          const caso = g.caso;
          if (caso === null) err('✖', 'falta_caso', r);
          const pts = retirada || seVa ? 0 : caso === '10' ? redondea(N * numero(g.partidas_sust), P) : 0;
          const ab = seVa || (retirada && casoF === '9') || caso === '9';
          const mot = ab ? 'abandono' : retirada ? 'retirada' : caso === null ? 'falta_caso' : caso === 'E' ? 'sustituto_eventual'
            : caso !== '10' ? 'falta_caso' : motivoN || (!P ? 'faltan_partidas' : 'sin_partidas');
          reparto.push([g.lic_sust, pts, r, ab, mot]);
        }
      }
      for (const [x2, p, r, ab, motivo] of reparto) {
        const { codigo, noVigente } = ix.codigo(x2, f);
        if (noVigente) err('✖', 'licencia_no_vigente', r);
        if (!codigo) {
          for (const [c, m] of ix.porQueNo(x2, f)) if (!otros.has(c)) otros.set(c, { motivo: m, fila: r });
          continue;
        }
        if (vistos.has(codigo)) err('✖', 'codigo_repetido', r);
        vistos.add(codigo);
        const previo = puntos.get(codigo);
        const dato = previo || { puntos: 0, motivo: null, grupo: filas[r].grupo, puesto: filas[r].puesto, puesto_final: pf };
        dato.puntos += p;
        if (!p && !previo) dato.motivo = motivo;
        if (dato.puntos) dato.motivo = null;
        puntos.set(codigo, dato);
        if (ab) abandono.add(codigo);
      }
    });
    return res;
  }

  // Reparte `n` plazas sueltas del SP o del Open entre las parejas que siguen a las que tienen plaza (ref_ranking.sueltas).
  function sueltas(pares, titulares, n, resp) {
    let ultima = 0;
    for (const [p, cs] of pares) if (cs.some((c) => c && titulares.has(c))) ultima = Math.max(ultima, p);
    const valor = new Map(), porRepartir = new Map();
    let dadas = 0;
    for (let p = ultima + 1; p <= MAX_PAREJA; p++) {
      const [c1, c2] = pares.get(p) || [null, null];
      if (!c1 && !c2) continue;
      const r1 = resp(c1), r2 = resp(c2);
      if (r1 === 'no_va' && r2 === 'no_va') continue;
      if (dadas >= n) break;
      dadas++;
      for (const [c, mia, otra] of [[c1, r1, r2], [c2, r2, r1]]) {
        if (!c) continue;
        valor.set(c, mia === 'va' ? (otra === 'no_va' ? 1 : 0.5) : 0);
        if (r1 !== 'va' && r2 !== 'va') porRepartir.set(c, p);
      }
    }
    return { valor, porRepartir, vacias: Math.max(0, n - dadas) };
  }

  const comparaClave = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  const porTexto = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  // El resultado completo, con la misma forma que ref_ranking.run: {torneos, ranking, plazas, errores}. `ts` guarda el detalle por torneo.
  function resultado(datos) {
    const ix = indices(datos);
    const aj = datos.ajustes || {};
    const nMejores = numero(aj.n_mejores), cuota = numero(aj.plazas_ce);
    const lista = (datos.torneos || []).slice().sort((a, b) => a.col - b.col);
    const ts = lista.map((t) => torneo(t, ix));
    const errores = [];
    // Un torneo con resultados no puede repetirse: mismo nombre y misma fecha que otra columna
    const firma = (t) => (t.nombre && t.fecha ? `${String(t.nombre).trim().toLowerCase()}|${t.fecha}` : null);
    lista.forEach((t, k) => {
      const r = ts[k];
      if (!r.info.cargado) return;
      const propios = r.errores.filter((e) => e.tipo === 'pocas_parejas' || e.tipo === 'pocas_partidas');
      errores.push(...propios);
      if (!t.fecha) errores.push({ nivel: '✖', tipo: 'falta_fecha', col: t.col, fila: null });
      else if (lista.filter((u) => firma(u) === firma(t) && firma(t) !== null).length > 1) errores.push({ nivel: '✖', tipo: 'torneo_repetido', col: t.col, fila: null });
      errores.push(...r.errores.filter((e) => !propios.includes(e)));
    });
    const pts = new Map(), abandonos = new Map();
    ts.forEach((r, k) => {
      for (const [c, d] of r.puntos) (pts.get(c) || pts.set(c, new Map()).get(c)).set(k, d.puntos);
      for (const c of r.abandono) (abandonos.get(c) || abandonos.set(c, new Set()).get(c)).add(k);
    });
    // La clasificación del grupo A del primer SP y del primer Open cargados: {puesto: [código, código]}
    const pares = { sp: new Map(), federacion: new Map() }, jugado = { sp: false, federacion: false };
    ts.forEach((r, k) => {
      const tipo = lista[k].tipo;
      if (!r.info.cargado || !pares[tipo] || jugado[tipo]) return;
      jugado[tipo] = true;
      for (const x of r.filas) {
        if (esPareja(x) && x.grupo === 'A' && esEntero(x.puesto) && x.puesto >= 1 && x.puesto <= MAX_PAREJA && !pares[tipo].has(x.puesto)) {
          pares[tipo].set(x.puesto, [ix.codigo(x.lic1, r.fLic).codigo, ix.codigo(x.lic2, r.fLic).codigo]);
        }
      }
    });
    // A mano: las licencias de quien tiene plaza sustituyen a las de los titulares de los resultados
    const man = datos.plazas_manual || {}, manual = {};
    for (const [clave, tipo] of [['sp', 'sp'], ['open', 'federacion']]) {
      const ls = (man[clave] || []).map(lic).filter((x) => x !== null);
      if (ls.length) {
        jugado[tipo] = true;
        manual[tipo] = new Set(ix.lics.filter((l) => ls.includes(l.lic) && l.codigo).map((l) => l.codigo));
      }
    }

    const fed = (k) => lista[k].tipo === 'sp' || lista[k].tipo === 'federacion';
    const filas = [];
    for (const [c, d] of pts) {
      if (!ix.jugadores.has(c)) continue;                                   // código que no está en Jugadores: como el Excel, no sale
      const v = [...d.values()].sort((a, b) => b - a);
      const total = v.slice(0, nMejores).reduce((a, b) => a + b, 0);
      if (total <= 0) continue;
      const suma = (cond) => [...d].reduce((a, [k, p]) => a + (cond(k) ? p : 0), 0);
      const clave = [total, suma(fed), suma(() => true), suma((k) => lista[k].tipo === 'sp')];
      filas.push({
        codigo: c, clave, total, fed: clave[1], todos: clave[2], sp: clave[3],
        puntos: ts.map((r, k) => (r.info.cargado ? d.get(k) || 0 : null)),
        abandonos: ts.map((_, k) => k).filter((k) => abandonos.has(c) && abandonos.get(c).has(k)),
      });
    }
    for (const f of filas) {
      f.puesto = 1 + filas.filter((g) => comparaClave(g.clave, f.clave) > 0).length;
      f.empate = filas.some((g) => g !== f && comparaClave(g.clave, f.clave) === 0);
    }

    // Plazas para el Campeonato de España (ver ref_ranking.ranking)
    const jug = (c) => ix.jugadores.get(c);
    const renuncia = (c) => !!(jug(c) && jug(c).renuncia_ce);
    const resp = (c) => (c && jug(c) ? jug(c).plaza_suelta || null : null);
    const titulares = (tipo) => manual[tipo] || new Set([...pares[tipo]].filter(([p]) => p <= TITULARES[tipo]).flatMap(([, cs]) => cs.filter(Boolean)));
    const titSp = titulares('sp'), titOpen = titulares('federacion');
    const valorSp = new Map([...titSp].filter((c) => !renuncia(c)).map((c) => [c, 1]));
    const sueltasSp = sueltas(pares.sp, titSp, [...titSp].filter(renuncia).length, resp);
    for (const [c, v] of sueltasSp.valor) valorSp.set(c, Math.max(valorSp.get(c) || 0, v));
    const libresOpen = new Set([...titOpen].filter((c) => renuncia(c) || (valorSp.get(c) || 0) > 0));   // quien tiene la del SP no usa la del Open
    const valorOpen = new Map([...titOpen].filter((c) => !libresOpen.has(c)).map((c) => [c, 1]));
    const sueltasOpen = sueltas(pares.federacion, titOpen, libresOpen.size, resp);
    for (const [c, v] of sueltasOpen.valor) valorOpen.set(c, Math.max(valorOpen.get(c) || 0, v));
    const libres = filas.filter((f) => !valorSp.get(f.codigo) && !valorOpen.get(f.codigo) && !renuncia(f.codigo));
    const esLibre = new Set(libres);
    for (const f of filas) {
      const c = f.codigo;
      f.plaza_sp = valorSp.get(c) || 0;
      f.plaza_open = valorOpen.get(c) || 0;
      f.plaza_ranking = esLibre.has(f) && 1 + libres.filter((g) => comparaClave(g.clave, f.clave) > 0).length <= cuota && f.puesto <= MAX_PUESTO_PLAZA;
      f.plaza_ce = f.plaza_sp > 0 || f.plaza_open > 0 || f.plaza_ranking;
      f.por_repartir = sueltasSp.porRepartir.has(c) ? 'sp' : sueltasOpen.porRepartir.has(c) ? 'open' : null;
      f.pareja_n = sueltasSp.porRepartir.get(c) || sueltasOpen.porRepartir.get(c) || null;
    }
    const plazas = {
      cuota, sp_jugado: jugado.sp, open_jugado: jugado.federacion, provisionales: !(jugado.sp && jugado.federacion),
      vacias: Math.max(0, cuota - filas.filter((f) => f.plaza_ranking).length), vacias_sp: sueltasSp.vacias, vacias_open: sueltasOpen.vacias,
    };
    for (const f of filas) {
      const j = jug(f.codigo);
      f.nombre = j.nombre === undefined ? null : j.nombre;
      f.apellido1 = j.apellido1 === undefined ? null : j.apellido1;
      Object.assign(f, ix.licenciasDe(f.codigo));
      delete f.clave;
    }
    filas.sort((a, b) => a.puesto - b.puesto || porTexto(a.codigo, b.codigo));
    return { torneos: ts.map((r) => r.info), ranking: filas, plazas, errores, ts, lista, ix };
  }

  // Puntos de cada jugador en cada torneo cargado, con el motivo de cada 0.
  function detalleDe(r) {
    const porCodigo = new Map(r.ranking.map((f) => [f.codigo, f]));
    return [...r.ix.jugadores.keys()].sort(porTexto).map((c) => {
      const f = porCodigo.get(c);
      const torneos = [];
      r.ts.forEach((t) => {
        if (!t.info.cargado) return;
        const d = t.puntos.get(c), o = t.otros.get(c);
        const clave = d ? d.motivo : o ? o.motivo : 'no_jugo';
        const x = { col: t.info.col, puntos: d ? d.puntos : 0, motivo: clave, texto: clave ? MOTIVOS[clave] : null };
        if (d) Object.assign(x, { grupo: d.grupo, puesto: d.puesto, puesto_final: d.puesto_final });
        torneos.push(x);
      });
      return { codigo: c, total: f ? f.total : 0, fed: f ? f.fed : 0, todos: f ? f.todos : 0, sp: f ? f.sp : 0, torneos };
    });
  }

  // El documento que hoy lee la web de la hoja WEB del Excel (Ranking.leer), sin la cuenta de errores.
  function documento(datos, r) {
    const aj = datos.ajustes || {};
    const porCol = new Map(r.lista.map((t, k) => [t.col, k]));
    const torneos = [], indice = [];
    for (let col = 1; porCol.has(col); col++) {                             // la hoja WEB acaba en el primer torneo sin nombre
      const k = porCol.get(col), t = r.lista[k], i = r.torneos[k];
      if (!recorta(t.nombre)) break;
      indice.push(k);
      torneos.push({ col, nombre: recorta(t.nombre), fecha: recorta(t.fecha), tipo: t.tipo === 'sp' || t.tipo === 'federacion' || t.tipo === 'asociacion' ? t.tipo : null,
        categoria: i.cargado ? i.categoria : null, parejas: i.cargado ? i.n_parejas : null, cargado: i.cargado });
    }
    const cargados = r.lista.filter((t, k) => r.torneos[k].cargado);
    const fechas = cargados.map((t) => recorta(t.fecha)).filter(Boolean).sort(porTexto);
    const torneo = {
      id: recorta(aj.web_id), nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: recorta(datos.temporada),
      estado: datos.cerrada ? 'terminado' : 'en_juego', fecha: fechas.length ? fechas[fechas.length - 1] : null,
      n_torneos: cargados.length, n_mejores: numero(aj.n_mejores), plazas_ce: numero(aj.plazas_ce), plazas_ranking: r.plazas.cuota,
      sp_jugado: r.plazas.sp_jugado, open_jugado: r.plazas.open_jugado, plazas_provisionales: r.plazas.provisionales,
      plazas_vacias: r.plazas.vacias, plazas_vacias_sp: r.plazas.vacias_sp, plazas_vacias_open: r.plazas.vacias_open,
      n_jugadores: r.ranking.length, contacto: recorta(aj.contacto), normativa_url: recorta(aj.normativa_url),
    };
    const ranking = r.ranking.map((f) => ({
      puesto: f.puesto, empate: f.empate, nombre: recorta(f.nombre), apellido1: recorta(f.apellido1),
      licencia: f.licencia, licencia_ant: f.licencia_ant, asociacion: f.asociacion, total: f.total,
      plaza_ce: f.plaza_ce, plaza_sp: f.plaza_sp, plaza_open: f.plaza_open, plaza_ranking: f.plaza_ranking,
      por_repartir: f.por_repartir, pareja_n: f.pareja_n,
      puntos: indice.map((k) => f.puntos[k]),
      abandonos: indice.map((k, i) => (f.abandonos.includes(k) ? i : null)).filter((i) => i !== null),
    }));
    return { version: VERSION_WEB, publicado: null, torneo, torneos, ranking };
  }

  /* calcular(datos) → { doc, detalle, codigos, errores }
       doc      el documento de la web (torneo, torneos y ranking, con plazas y abandonos)
       detalle  por jugador: puntos de cada torneo cargado y el motivo de cada 0
       codigos  el código de jugador de cada fila de doc.ranking, en el mismo orden
       errores  los de las cuentas ({nivel, tipo, col, fila}); los avisos del Excel los da DatosRanking.validar */
  function calcular(datos) {
    const r = resultado(datos);
    return { doc: documento(datos, r), detalle: detalleDe(r), codigos: r.ranking.map((f) => f.codigo), errores: r.errores };
  }

  /* Los puntos que daría un torneo sin acabar (su clasificación de ahora), sin sumarlos al ranking ni cambiar `datos`.
     `cual`: un torneo con la forma de datos.torneos, o el número (col) de uno de ellos. */
  function provisional(datos, cual) {
    const t = typeof cual === 'number' ? (datos.torneos || []).find((x) => x.col === cual) : cual;
    if (!t) throw new Error('No está ese torneo.');
    const ix = indices(datos), r = torneo(t, ix);
    const jugadores = [...r.puntos].filter(([c]) => ix.jugadores.has(c)).map(([c, d]) => {
      const j = ix.jugadores.get(c);
      return { codigo: c, nombre: recorta(j.nombre), apellido1: recorta(j.apellido1), licencia: ix.licenciasDe(c).licencia,
        puntos: d.puntos, motivo: d.motivo, texto: d.motivo ? MOTIVOS[d.motivo] : null, grupo: d.grupo, puesto: d.puesto, puesto_final: d.puesto_final };
    }).sort((a, b) => b.puntos - a.puntos || porTexto(a.codigo, b.codigo));
    const errores = r.errores.slice();
    if (r.info.cargado && !recorta(t.fecha)) errores.push({ nivel: '✖', tipo: 'falta_fecha', col: t.col, fila: null });
    return { provisional: true, torneo: r.info, jugadores, errores };
  }

  const API = {
    VERSION_DATOS, VERSION_WEB, MOTIVOS, CAMPOS_FILA, TABLA,
    calcular, provisional, resultado, puntosPuesto, lic, años, fila, filaVacia, esPareja, categoria, indices,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.MotorRanking = API;
})(typeof window !== 'undefined' ? window : globalThis);
