/* Un torneo en el ranking sin pasar por el Excel del ranking: con el archivo de datos (programas-domino, privado; formato de docs/ranking/Datos_ranking.md) y lo que se publica, prepara las
   filas del torneo (las mismas 12 columnas A:L que hoy se pegan en el Excel), las mete o sustituye en los datos y dice qué cambia. Las cuentas son de motor_ranking.js.
   Sin DOM y sin red: lo usa publicar.html y, en Node, las pruebas. */
(function (raiz) {
  'use strict';
  const nodo = typeof module !== 'undefined' && module.exports;
  const M = nodo ? require('./motor_ranking.js') : raiz.MotorRanking;
  const D = nodo ? require('./datos_ranking.js') : raiz.DatosRanking;
  const LP = nodo ? require('./leerpdf.js') : raiz.LeerPdf;

  const MAX_TORNEOS = 20;   // las columnas de torneo del Excel del ranking
  const vacio = (x) => x === null || x === undefined || x === '';
  const nombreDe = (p, q) => [p[`j${q}_nombre`], p[`j${q}_apellido1`], p[`j${q}_apellido2`]].filter(Boolean).join(' ');

  // La lista de jugadores para buscar y elegir, con la misma forma que la que sale del Excel del ranking (LeerPdf.leerJugadores).
  function jugadoresDe(datos) {
    const ix = M.indices(datos), jugadores = [];
    for (const [codigo, x] of ix.jugadores) {
      if (!x.nombre || !x.apellido1) continue;
      const j = { codigo, nombre: String(x.nombre), ap1: String(x.apellido1), ap2: x.apellido2 ? String(x.apellido2) : '', vigente: ix.licenciasDe(codigo).licencia,
        lics: (ix.porCodigo.get(codigo) || []).filter((l) => l.lic !== null).map((l) => ({ lic: l.lic, desde: l.desde || null, hasta: l.hasta === 9999 ? null : l.hasta })) };
      j.completo = LP.norm(`${j.nombre} ${j.ap1} ${j.ap2}`); j.corto = LP.norm(`${j.nombre} ${j.ap1}`); j.sinAp2 = LP.norm(j.ap2) === '';
      jugadores.push(j);
    }
    return { jugadores, errores: [], avisos: [] };
  }

  // Parejas (o jugadores) de la clasificación publicada, primero el grupo A y dentro de cada grupo por puesto.
  function enOrden(json) {
    const parts = new Map((json.participantes || []).map((p) => [p.id, p]));
    return (json.clasificacion || []).filter((c) => parts.has(c.id) && Number.isInteger(c.puesto))
      .map((c) => ({ p: parts.get(c.id), puesto: c.puesto, grupo: c.grupo === 'B' ? 'B' : 'A' }))
      .sort((x, y) => x.grupo.localeCompare(y.grupo) || x.puesto - y.puesto);
  }

  /* Las filas A:L a partir del JSON que publican nuestros programas: las licencias vienen en él (j1_licencia, j2_licencia) y, si no, se buscan por el nombre.
     Devuelve lo mismo que LeerPdf.armar: { filas, pendientes, resueltos, errores, avisos }. Las retiradas y sustituciones salen sin «caso»: se pregunta (incidencias).
     dec: las respuestas sobre quién es cada uno ('A:9:1' → código o 'NO'; 's:0' → el sustituto 0). */
  function filasDeJson(json, ix, dec) {
    dec = dec || {};
    const solo = json.torneo.tipo === 'individual', lista = enOrden(json);
    const conLic = (json.participantes || []).some((p) => 'j1_licencia' in p);
    const grupos = { A: [], B: [] };
    for (const { p, puesto, grupo } of lista) {
      const ns = solo ? [nombreDe(p, 1)] : [nombreDe(p, 1), nombreDe(p, 2)];
      const lic = (q) => (Number.isInteger(p[`j${q}_licencia`]) ? p[`j${q}_licencia`] : 'NO');
      grupos[grupo].push({ puesto, num: p.id, pareja: ns.join(' - '), nombres: solo ? [ns[0], ''] : ns, lic1: lic(1), lic2: solo ? 'NO' : lic(2) });
    }
    const rs = { datos: { fecha: json.torneo.fecha }, grupos };
    const b = conLic ? LP.armarAccess(rs, ix, dec) : LP.armar(rs, ix, dec);
    b.avisos = b.avisos.filter((t) => !/hubo retiradas/.test(t) && !(solo && /sin licencia/.test(t)));

    // Los sustitutos no están entre los participantes: se buscan por su nombre.
    const porCodigo = new Map(ix.jugadores.map((j) => [j.codigo, j]));
    const subs = (json.sustituciones || []).map((s, k) => {
      const en = lista.find((x) => x.p.id === s.id);
      if (!en) return null;
      const clave = `s:${k}`, d = dec[clave], entra = [s.entra_nombre, s.entra_apellido1].filter(Boolean).join(' ');
      const sale = LP.norm([s.sale_nombre, s.sale_apellido1].filter(Boolean).join(' '));
      const quienes = [1, 2].filter((q) => !solo && LP.norm([en.p[`j${q}_nombre`], en.p[`j${q}_apellido1`]].filter(Boolean).join(' ')) === sale);
      const np = json.torneo.n_jornadas;
      const sub = { s, en, quien: solo ? 1 : quienes.length === 1 ? quienes[0] : null, partidas: Number.isInteger(np) && Number.isInteger(s.desde) ? np - s.desde + 1 : null, lic: 'NO', nombre: entra };
      let jug = d && d !== '?' ? porCodigo.get(d) : null;
      if (!jug && d !== 'NO') {
        const r = LP.buscar(entra, ix);
        if (r.estado === 'unico' && d !== '?') jug = r.candidatos[0];
        else b.pendientes.push({ clave, grupo: en.grupo, puesto: en.puesto, num: s.id, quien: 'sustituto', texto: entra, estado: d === '?' ? 'revisar' : r.estado, candidatos: r.candidatos, sugerencias: r.sugerencias });
      }
      if (jug) {
        const l = LP.licenciaEn(jug, json.torneo.fecha);
        Object.assign(sub, { lic: l.lic === null ? 'NO' : l.lic, nombre: `${jug.nombre} ${jug.ap1}` });
        b.resueltos.push({ clave, num: s.id, texto: entra, como: d ? 'elegido' : 'solo', nombre: `${jug.nombre} ${jug.ap1} ${jug.ap2}`.trim(), lic: l.lic });
      } else if (d === 'NO') b.resueltos.push({ clave, num: s.id, texto: entra, como: 'NO' });
      return sub;
    }).filter(Boolean);

    if (b.pendientes.length || b.errores.length || !b.filas.length) { b.filas = []; b.tsv = ''; return b; }
    const filas = [];
    lista.forEach(({ p }, i) => {
      const f = b.filas[i].slice();
      if (solo) { f[4] = null; f[5] = null; }
      if (p.ret) f[6] = p.ret_desde;
      filas.push(f);
      let libre = !p.ret;   // la primera sustitución va en la fila de la pareja, salvo que además se retirara: el «caso» de esa fila es el de la retirada
      for (const x of subs.filter((y) => y.s.id === p.id)) {
        const celdas = [x.lic, x.nombre, x.quien, x.partidas, null];
        if (libre) f.splice(7, 5, ...celdas); else filas.push([f[0], f[1], null, null, null, null, null, ...celdas]);
        libre = false;
      }
    });
    b.filas = filas;
    return b;
  }

  /* Lo que falta preguntar sobre retiradas y sustituciones: una por fila sin «caso». resp: { <nº de fila>: { caso, quien, partidas } }. */
  const conSustituto = (f) => !vacio(f[7]) || !vacio(f[8]);
  function incidencias(filas) {
    const out = [];
    const parejaDe = (f) => filas.find((x) => x[0] === f[0] && x[1] === f[1] && (!vacio(x[3]) || !vacio(x[2]))) || f;
    filas.forEach((f, i) => {
      if (!vacio(f[11])) return;
      const sust = conSustituto(f);
      if (!sust && vacio(f[6])) return;
      const p = parejaDe(f), n1 = p[3] || 'el jugador 1', n2 = p[5] || '', pareja = [p[3], p[5]].filter(Boolean).join(' y ');
      if (sust) {
        out.push({ i, tipo: 'sust', texto: `${f[8] || 'Un sustituto'} jugó en la pareja de ${pareja} (puesto ${f[1]}, grupo ${f[0]}).`, quien: f[9] || null, partidas: f[10] || null, nombres: [n1, n2].filter(Boolean),
          opciones: [['E', 'Cubrió un rato: los puntos son del titular (caso E)'], ['10', 'Los puntos se reparten por partidas jugadas (caso 10)'], ['9', 'El titular abandonó: no puntúan (caso 9)']] });
      } else {
        out.push({ i, tipo: 'ret', texto: `${pareja} (puesto ${f[1]}, grupo ${f[0]}): retirada desde la partida ${f[6]}.`,
          opciones: [['10', 'Avisaron: puntúan las partidas que jugaron (caso 10)'], ['9', 'Abandonaron: no puntúan (caso 9)'], ...(n2 ? [['9J1', `Solo abandonó ${n1} (caso 9J1)`], ['9J2', `Solo abandonó ${n2} (caso 9J2)`]] : [])] });
      }
    });
    return out;
  }
  function completa(inc, r, partidas) {
    if (!r || !inc.opciones.some((o) => o[0] === r.caso)) return false;
    if (inc.tipo !== 'sust') return true;
    const k = r.partidas === undefined ? inc.partidas : r.partidas;
    return !!(inc.quien || r.quien) && Number.isInteger(k) && k >= 1 && k <= partidas;
  }
  function conRespuestas(filas, resp) {
    return filas.map((f, i) => {
      const r = resp && resp[i];
      if (!r) return f;
      const g = f.slice();
      if (r.caso) g[11] = r.caso;
      if (r.quien) g[9] = r.quien;
      if (r.partidas !== undefined) g[10] = r.partidas;
      return g;
    });
  }

  // Lo que se propone antes de preguntar. Los individuales no puntúan para el ranking.
  function porDefecto(json) {
    const t = json.torneo || {};
    return {
      tipo: t.tipo === 'sp' ? 'sp' : /\bopen\b/i.test(t.nombre || '') ? 'federacion' : 'asociacion',
      puntua: t.tipo === 'sp' || t.tipo === 'parejas',
      nombre: String(t.nombre || '').trim().slice(0, 60), fecha: /^\d{4}-\d{2}-\d{2}$/.test(t.fecha || '') ? t.fecha : '', partidas: Number.isInteger(t.n_jornadas) ? t.n_jornadas : null,
    };
  }

  // El torneo que ya está en los datos: por su identificador y, si no, por nombre y fecha (solo entre los que no tienen el identificador de otro).
  // Dos ediciones distintas («8º» y «9º») no son el mismo torneo aunque se llamen igual: sustituir uno por otro borraría sus puntos.
  const edicion = (nombre) => { const m = /(\d+)\s*[ºª°]/.exec(nombre || ''); return m ? +m[1] : null; };
  const mismaEdicion = (a, b) => edicion(a) === null || edicion(b) === null || edicion(a) === edicion(b);
  const buscarTorneo = (datos, t) => (datos.torneos || []).find((x) => t.web_id && x.web_id === t.web_id)
    || (datos.torneos || []).find((x) => !x.web_id && x.nombre && mismaEdicion(t.nombre, x.nombre) && LP.mismoTorneo({ nombre: t.nombre, fecha: t.fecha }, x)) || null;

  /* Mete el torneo { web_id, nombre, fecha, tipo, categoria_forzada, partidas, filas } en los datos, o sustituye el que ya estaba. No cambia `datos`. → { datos, col, antes } */
  function meter(datos, t) {
    const antes = buscarTorneo(datos, t);
    const usadas = new Set((datos.torneos || []).filter((x) => x.nombre || x.resultados.length).map((x) => x.col));
    let col = 1;
    while (usadas.has(col)) col++;
    if (antes) col = antes.col;
    // Si estaba apartado («No puntúa»), vuelve: fuera de los apartados, para que no pueda contar dos veces
    const aparte = buscarTorneo({ torneos: datos.apartados || [] }, t), de = antes || aparte;
    const resultados = t.filas.map((f, i) => {
      const o = { fila: i + 1 };
      M.CAMPOS_FILA.forEach((k, n) => { o[k] = vacio(f[n]) ? null : f[n]; });
      if (typeof o.caso === 'number') o.caso = String(o.caso);
      return o;
    });
    const nuevo = { col, nombre: t.nombre, fecha: t.fecha, tipo: t.tipo, fecha_licencias: de ? de.fecha_licencias : null, partidas: t.partidas, categoria_forzada: t.categoria_forzada || null, web_id: t.web_id || null, resultados };
    const d = { ...datos, torneos: [...(datos.torneos || []).filter((x) => x.col !== col), nuevo].sort((a, b) => a.col - b.col) };
    if (aparte) { d.apartados = datos.apartados.filter((x) => x !== aparte); if (!d.apartados.length) delete d.apartados; }
    return { datos: d, col, antes };
  }

  // Lo que impide sumar este torneo, en frases para la Mesa: los ✖ del Excel del ranking que no estaban antes. Y los ⚠ nuevos.
  function avisos(antes, despues, col) {
    const clave = (a) => `${a.hoja}|${a.celda}|${a.texto}`;
    const habia = new Set(D.validar(antes).map(clave));
    const t = despues.torneos.find((x) => x.col === col);
    const errores = [], dudas = [];
    for (const a of D.validar(despues)) {
      if (habia.has(clave(a))) continue;
      let texto = a.texto.replace(/[✖⚠]\s*/g, '').trim();
      if (a.hoja === 'Resultados') {
        const f = t && t.resultados[Number(a.celda.slice(1)) - (3 + (col - 1) * 203 + 2) - 1];
        if (f) texto = `Puesto ${f.puesto}, grupo ${f.grupo}: ${texto}`;
      }
      (a.texto.includes('✖') ? errores : dudas).push(texto);
    }
    if (!(despues.ajustes && despues.ajustes.web_id)) errores.push('Al archivo de datos le falta el identificador del ranking (hoja INICIO del Excel).');
    if (col > MAX_TORNEOS) errores.push(`El ranking ya tiene ${MAX_TORNEOS} torneos: no cabe otro.`);
    return { errores, dudas };
  }

  // Con el ranking en el panel, la licencia y el «nombre en el ranking» mandan desde los datos: lo que se corrigió en su día en «Nombres y jugadores» ya no los pisa.
  function sinCorreccionesDelRanking(nombres) {
    if (!nombres || !nombres.personas) return nombres || null;
    const personas = {};
    for (const [cod, p] of Object.entries(nombres.personas)) {
      const { lic, nom, ...resto } = p, { rk, ...otros } = nom || {};
      personas[cod] = Object.keys(otros).length ? { ...resto, nom: otros } : resto;
    }
    return { ...nombres, personas };
  }
  // El ranking que se publica: el mismo documento que hoy sale del Excel, con los nombres, las otras formas y los códigos del archivo de nombres (NM = assets/nombres.js).
  function documento(datos, NM, nombres) {
    const doc = NM.aplicarARanking(M.calcular(datos).doc, jugadoresDe(datos), sinCorreccionesDelRanking(nombres), null).doc;
    return { ...doc, version: doc.ranking.some((f) => f.codigo || f.apellido2) ? '1.6' : doc.ranking.some((f) => f.otros_nombres) ? '1.5' : doc.version };
  }

  // Qué cambia: los puntos que da el torneo de la columna `col` y quién sube, baja, entra o sale.
  function cambios(antes, despues, col) {
    const clave = (f) => f.licencia || `${f.nombre} ${f.apellido1}`, nombre = (f) => [f.nombre, f.apellido1].filter(Boolean).join(' ');
    const viejos = new Map(antes.ranking.map((f) => [clave(f), f])), nuevos = new Set(despues.ranking.map(clave));
    const k = despues.torneos.findIndex((t) => t.col === col);
    return {
      categoria: k >= 0 ? despues.torneos[k].categoria : null,
      puntos: despues.ranking.filter((f) => f.puntos[k] > 0).map((f) => ({ nombre: nombre(f), puntos: f.puntos[k] })).sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre, 'es')),
      puestos: despues.ranking.map((f) => ({ nombre: nombre(f), antes: viejos.has(clave(f)) ? viejos.get(clave(f)).puesto : null, despues: f.puesto, total: f.total }))
        .filter((x) => x.antes !== x.despues),
      salen: antes.ranking.filter((f) => !nuevos.has(clave(f))).map(nombre),
    };
  }

  const API = { jugadoresDe, filasDeJson, incidencias, completa, conRespuestas, porDefecto, buscarTorneo, meter, avisos, documento, cambios };
  if (nodo) module.exports = API; else raiz.RankingPanel = API;
})(typeof window !== 'undefined' ? window : globalThis);
