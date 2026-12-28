/* Acta de un encuentro por equipos: resultado de una mesa, sobres, sellos, plantillas, alineaciones, cruce de las dos actas y lo que se pega en el Excel.
   Sin pantalla y sin red: lo usan el móvil (equipos-envio.js), el panel (equipos-mesa.js) y las pruebas en Node.
   Un encuentro son 7 mesas, siempre en el orden «local, visitante», nunca por quién envía.
     resultado canónico de una mesa:  E|<tantos local>-<tantos visitante>   (la marca se calcula solo sobre esto)
     sobre de una mesa:               el resultado; en la mesa 7, además, un salto de línea y las incidencias. Con relleno fijo: por el tamaño no se sabe si hay incidencias
     sobre de una alineación:         las 7 parejas como licencias, [["…","…"], null, …]. AAD «t|ronda|L|número de equipo|equipo»
   Sellos: el asiento «e|t|equipo|mesa», la persona «p|t|licencia», lo que escribe la Mesa «c|t|ronda|grupo|mesa». El intermediario no puede deshacer ninguno.
   Ningún texto de aquí lleva una licencia. */
(function (raiz) {
  'use strict';
  const E = raiz.Envios || require('./envios.js');
  const MESAS = 7, META = 350, AUSENCIA = 175, MAX_INCIDENCIAS = 250;
  const sutil = raiz.crypto.subtle, enc = new TextEncoder();
  const deB64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

  /* ---------- el resultado de una mesa ---------- */
  const entre = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
  const vale = (l, v) => entre(l, 0, META) && entre(v, 0, META) && l !== v;
  const resultado = (tantos) => (tantos && vale(tantos[0], tantos[1]) ? `E|${tantos[0]}-${tantos[1]}` : null);
  function leerResultado(texto) {
    const m = /^E\|(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/.exec(texto || ''), t = m && [+m[1], +m[2]];
    return t && vale(t[0], t[1]) ? t : null;
  }
  const gana = (t) => (t[0] > t[1] ? 0 : 1);
  const esAusencia = (t) => Math.max(...t) === AUSENCIA && Math.min(...t) === 0;
  const porTiempo = (t) => Math.max(...t) < META && !esAusencia(t);
  // Lo que se toca en la pantalla → { tantos } o { error }. ganador: 0 local, 1 visitante. El que gana son 350 salvo que acabe por tiempo. falta: el lado que no tiene pareja.
  const NUMERO = /^\d{1,3}$/, num = (x) => (NUMERO.test(String(x ?? '').trim()) ? +x : NaN);
  function mesaDe({ ganador, pierde, tiempo = false, gana: conTiempo, falta = null }) {
    if (falta === 0 || falta === 1) return { tantos: falta === 0 ? [0, AUSENCIA] : [AUSENCIA, 0] };
    if (ganador !== 0 && ganador !== 1) return { error: 'Toca quién ha ganado.' };
    const g = tiempo ? num(conTiempo) : META, p = num(pierde);
    if (Number.isNaN(g)) return { error: 'Escribe los tantos de la pareja que gana.' };
    if (Number.isNaN(p)) return { error: 'Escribe los tantos de la pareja que pierde.' };
    if (g > META || p > META) return { error: `Nadie puede pasar de ${META} tantos.` };
    if (p === g) return { error: 'No puede haber empate.' };
    if (p > g) return { error: 'La pareja que pierde no puede tener más tantos que la que gana.' };
    return { tantos: ganador === 0 ? [g, p] : [p, g] };
  }
  // tantos: 7 huecos, [local, visitante] o null
  function resumen(tantos) {
    const r = { partidas: [0, 0], tantos: [0, 0], mesas: 0 };
    for (const t of tantos) if (t) { r.partidas[gana(t)]++; r.tantos[0] += t[0]; r.tantos[1] += t[1]; r.mesas++; }
    return { ...r, completa: r.mesas === MESAS, ganador: r.mesas === MESAS ? gana(r.partidas) : null };
  }

  /* ---------- sellos y sobres (k: lo que da Envios.claves) ---------- */
  const sello = async (k, texto) => btoa(String.fromCharCode(...new Uint8Array(await sutil.sign('HMAC', k.hmac, enc.encode(texto))).slice(0, 16))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const limpia = (lic) => String(lic).replace(/\s+/g, '');
  const selloAsiento = (k, t, equipo, mesa) => sello(k, `e|${t}|${equipo}|${mesa}`);
  const selloPersona = (k, t, lic) => sello(k, `p|${t}|${limpia(lic)}`);
  const selloMesa = (k, t, ronda, grupo, mesa) => sello(k, `c|${t}|${ronda}|${grupo}|${mesa}`);
  // Relleno en bytes (no en letras): una tilde ocupa dos.
  const rellena = (texto, n) => texto + ' '.repeat(Math.max(0, n - enc.encode(texto).length));
  const RELLENO_7 = 640, RELLENO_ALINEACION = 256;
  async function descifrar(k, s, aad) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(await sutil.decrypt({ name: 'AES-GCM', iv: deB64(s.iv), additionalData: enc.encode(aad) }, k.aes, deB64(s.ct))).replace(/ +$/, ''); } catch (e) { return null; }
  }
  // Una sola línea, sin caracteres de control, con el tope de letras. Más de dos bytes por letra (emojis) también se recorta: el sobre tiene un máximo.
  function incidencias(texto) {
    let t = [...String(texto || '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim()].slice(0, MAX_INCIDENCIAS);
    while (enc.encode(t.join('')).length > 600) t = t.slice(0, -1);
    return t.join('').trim();
  }
  // Una mesa lista para mandar: { mesa, version, sobre, marca }
  async function fila(k, { t, ronda, grupo, mesa, sello: s, version, tantos, texto = '' }) {
    const res = resultado(tantos);
    if (!res) throw new Error('El resultado de la mesa no vale');
    const cuerpo = String(mesa) === '7' ? rellena(res + '\n' + incidencias(texto), RELLENO_7) : res;
    return { mesa: String(mesa), version, sobre: await E.sobre(k, t, ronda, grupo, mesa, s, cuerpo), marca: await E.marca(k, t, ronda, grupo, mesa, res) };
  }
  // { tantos, incidencias } de un sobre, o null si no es de esta clave, no se entiende o (si se da) no cuadra con su marca
  async function abrirMesa(k, { t, ronda, grupo, mesa, sello: s, sobre, marca }) {
    const claro = await descifrar(k, sobre, `${t}|${ronda}|${grupo}|${mesa}|${s}`);
    if (claro === null) return null;
    const [res, ...resto] = claro.split('\n'), tantos = leerResultado(res);
    if (!tantos || (marca !== undefined && await E.marca(k, t, ronda, grupo, mesa, res) !== marca)) return null;
    return { tantos, incidencias: incidencias(resto.join(' ')) };
  }

  /* ---------- lo publicado ---------- */
  const largo = (p) => [p.nombre, p.apellido1, p.apellido2].filter(Boolean).join(' ');
  // Los encuentros de una ronda, en el orden del JSON (el mismo de los bloques de la hoja R.n): E1, E2… Quien descansa no cuenta.
  const encuentrosDe = (a, ronda) => a.encuentros.filter((x) => x.ronda === ronda && x.visitante != null).map((x, i) => ({ grupo: 'E' + (i + 1), local: x.local, visitante: x.visitante, jornada: x.jornada, fecha: x.fecha, estado: x.estado, mesas: x.mesas }));
  // Con quién juega cada uno en esa jornada: Map(equipo → jugadores con licencia). Un cedido juega con su equipo de siempre hasta la jornada de la cesión y con el nuevo desde ella.
  // Si la misma licencia sale en dos plantillas, manda la cesión que ya vale: cada persona queda en un solo equipo.
  function plantillas(a, jornada) {
    const por = new Map();
    for (const e of a.equipos) {
      if (e.anulado) continue;
      for (const p of e.jugadores) {
        if (p.lic == null || !E.cuatroCifras(limpia(p.lic))) continue;
        const cedido = p.cedido_de != null, vigente = cedido && (p.desde_jornada == null || p.desde_jornada <= jornada), lic = limpia(p.lic);
        if (!por.has(lic) || vigente) por.set(lic, { ...p, lic, equipo: cedido && !vigente ? p.cedido_de : e.id });
      }
    }
    const r = new Map(a.equipos.map((e) => [e.id, []]));
    for (const p of por.values()) if (r.has(p.equipo)) r.get(p.equipo).push(p);
    return r;
  }
  // La lista completa para PUT /licencias: en `pareja` va el equipo y en `puesto`, 1 si envía. envia(equipo, sello) → sí o no
  async function entradas(k, t, a, jornada, envia) {
    const r = [];
    for (const [equipo, js] of plantillas(a, jornada)) for (const p of js) {
      const s = await selloPersona(k, t, p.lic);
      r.push({ sello: s, clave: await E.clave4(k, t, E.cuatroCifras(p.lic)), pareja: equipo, puesto: envia(equipo, s) ? 1 : 2 });
    }
    return r;
  }

  /* ---------- alineaciones: 7 huecos, [licencia, licencia] o null si el equipo no tiene pareja en esa mesa ---------- */
  // Los fallos, en palabras. nombreDe(licencia) → para decir a quién se ha repetido.
  function fallosAlineacion(parejas, jugadores) {
    const nombre = new Map(jugadores.map((p) => [p.lic, largo(p)])), vistos = new Map(), r = [];
    if (!Array.isArray(parejas) || parejas.length !== MESAS) return ['La alineación tiene que llevar las 7 mesas.'];
    if (!parejas.some(Boolean)) r.push('Pon al menos una pareja.');
    parejas.forEach((p, i) => {
      if (p === null) return;
      const de = Array.isArray(p) ? p.filter(Boolean) : [];
      if (de.length > 2) r.push(`En la mesa ${i + 1} hay ${de.length} jugadores. Solo pueden ser dos.`);
      else if (de.length < 2) r.push(`En la mesa ${i + 1} falta un jugador. Pon dos, o deja la mesa sin pareja.`);
      for (const l of de) {
        if (!nombre.has(l)) r.push(`En la mesa ${i + 1} hay alguien que no está en la plantilla.`);
        else if (vistos.has(l)) r.push(vistos.get(l) === i + 1 ? `${nombre.get(l)} está dos veces en la mesa ${i + 1}.` : `${nombre.get(l)} está en la mesa ${vistos.get(l)} y en la ${i + 1}.`);
        else vistos.set(l, i + 1);
      }
    });
    return r;
  }
  const sobreAlineacion = (k, { t, ronda, equipo }, parejas) => E.sobre(k, t, ronda, 'L', equipo, 'equipo', rellena(JSON.stringify(parejas), RELLENO_ALINEACION));
  async function abrirAlineacion(k, { t, ronda, equipo }, sobre) {
    try {
      const p = JSON.parse(await descifrar(k, sobre, `${t}|${ronda}|L|${equipo}|equipo`));
      return Array.isArray(p) && p.length === MESAS && p.every((x) => x === null || (Array.isArray(x) && x.length === 2 && x.every((l) => typeof l === 'string' && l.length <= 12))) ? p : null;
    } catch (e) { return null; }
  }

  /* ---------- el cruce de las dos actas (el panel lo vuelve a juzgar aquí, abriendo los sobres: no se fía del estado del servidor) ---------- */
  // filas: [{ mesa, lado: 'i'|'d', asiento: bool, estado, tantos (null si el sobre no vale), ... }] de un encuentro. → 7 mesas
  function cruzar(filas) {
    return Array.from({ length: MESAS }, (_, i) => {
      const vivas = filas.filter((f) => f.mesa === String(i + 1) && f.estado !== 'descartado');
      const l = vivas.find((f) => f.asiento && f.lado === 'i') || null, v = vivas.find((f) => f.asiento && f.lado === 'd') || null;
      const escrita = vivas.find((f) => !f.asiento && f.estado === 'aceptado') || null, aceptada = [l, v].find((f) => f && f.estado === 'aceptado') || null;
      const base = { mesa: i + 1, local: l, visitante: v, escrita };
      const dice = (como, tantos) => ({ ...base, como, tantos: tantos || null });
      if (escrita) return dice(escrita.tantos ? 'escrita' : 'ilegible', escrita.tantos);
      if ([l, v].some((f) => f && !f.tantos)) return dice('ilegible');
      if (aceptada) return dice('aceptada', aceptada.tantos);
      if (l && v) return resultado(l.tantos) === resultado(v.tantos) ? dice('coincide', l.tantos) : dice('distinta');
      return dice(l || v ? 'falta' : 'nada');
    });
  }
  const decidida = (m) => m.como === 'aceptada' || m.como === 'escrita';

  /* ---------- lo que se pega en el Excel: los tantos en E:F de la hoja R.n (un bloque de 12 filas por encuentro) y las alineaciones en la hoja A.n ---------- */
  const filaDe = (grupo) => 8 + 12 * (+grupo.slice(1) - 1);
  // Trozos seguidos de mesas decididas. Un hueco en blanco borraría lo que ya hay en el Excel, así que no se pega nunca.
  function pegarTantos(grupo, tantos) {
    const r = [];
    tantos.forEach((t, i) => {
      if (!t) return;
      const ultimo = r[r.length - 1];
      if (ultimo && ultimo.hasta === i) { ultimo.lineas.push(t.join('\t')); ultimo.hasta = i + 1; } else r.push({ celda: 'E' + (filaDe(grupo) + i), desde: i + 1, hasta: i + 1, lineas: [t.join('\t')] });
    });
    return r.map((x) => ({ celda: x.celda, desde: x.desde, hasta: x.hasta, texto: x.lineas.join('\r\n') }));
  }
  // La alineación de un equipo, para la hoja A.n: 14 filas siempre, «licencia ⇥ mesa», por mesas y en blanco las que falten. Cada equipo en su página de 39 filas, el local antes: J9, J48, J87…
  function pegarAlineacion(grupo, lado, parejas) {
    const pagina = 2 * +grupo.slice(1) - (lado === 'local' ? 1 : 0), filas = parejas.flatMap((p, i) => (p || []).map((l) => `${l}\t${i + 1}`));
    while (filas.length < 2 * MESAS) filas.push('\t');
    return { celda: 'J' + (9 + 39 * (pagina - 1)), texto: filas.join('\r\n') };
  }

  const API = { MESAS, META, AUSENCIA, MAX_INCIDENCIAS, resultado, leerResultado, gana, esAusencia, porTiempo, mesaDe, resumen, selloAsiento, selloPersona, selloMesa, incidencias, fila, abrirMesa,
    largo, encuentrosDe, plantillas, entradas, fallosAlineacion, sobreAlineacion, abrirAlineacion, cruzar, decidida, pegarTantos, pegarAlineacion };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Acta = API;
})(typeof window !== 'undefined' ? window : globalThis);
