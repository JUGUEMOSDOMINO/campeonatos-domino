// El panel del intermediario SIMULADO (Playwright page.route): hace lo que dice intermediario/API.md, apartado «Panel». Nunca se llama a la red real. Datos y licencias inventados.
// Guarda la clave de entrada tal cual porque es un doble de prueba (el de verdad solo guarda su huella). Lo usan las pruebas del panel de envíos (envios.html).
const assert = require('assert');
const E = require('../assets/envios.js');
const SELLO = /^[A-Za-z0-9_-]{22}$/, GRUPO = /^[A-Z0-9]{1,4}$/, MESA = /^\d{1,3}$/;

function crear({ token = 'TokenDeEjemploQueNoEsReal0123456789abcdef=', origen = 'http://localhost:8765', ahora = () => Date.UTC(2026, 11, 7, 10, 0, 0) } = {}) {
  const w = { token, entradas: new Map(), jornadas: new Map(), envios: new Map(), reclamaciones: new Map(), cerradoCampeonato: false, peticiones: [], caido: false, fallarEn: null, tarda: 0, n401: 0 };
  const cab = { 'access-control-allow-origin': origen, 'access-control-allow-headers': 'Content-Type, Authorization', 'access-control-allow-methods': 'GET, POST, PUT, DELETE', vary: 'Origin' };
  const jor = (j) => { if (!w.jornadas.has(j)) w.jornadas.set(j, { cerrada: false, abierta: false, mesas: new Map() }); return w.jornadas.get(j); };
  const lado = (j, g, m, s) => { const x = jor(j).mesas.get(g + '|' + m); return x ? (x.i.includes(s) ? 'i' : x.d.includes(s) ? 'd' : null) : null; };
  // Como estados.js del Worker: provisional si exactamente un grupo de marcas tiene dos envíos de sellos distintos con la misma marca y de lados distintos (dos delegados del mismo lado: revisión «delegado»);
  // varios grupos así, o un envío fuera del grupo bueno → revisión (discrepancia); una sola marca sin pareja válida → misma_pareja o falta_pareja.
  w.recalcular = (j, g, m) => {
    const fs = [...w.envios.values()].filter((e) => e.jornada === j && e.grupo === g && e.mesa === m && e.estado !== 'descartado');
    const porMarca = new Map(); for (const e of fs) porMarca.set(e.marca, [...(porMarca.get(e.marca) || []), e]);
    const buenos = [...porMarca.values()].filter((l) => l.some((x) => l.some((y) => x.sello !== y.sello && x.lado !== y.lado)));
    for (const e of fs) {
      if (e.estado !== 'revision' && e.estado !== 'provisional') continue;
      const dentro = buenos.length === 1 && buenos[0].includes(e);
      e.estado = dentro ? 'provisional' : 'revision';
      e.motivo = dentro ? null : buenos.length || porMarca.size > 1 ? 'discrepancia' : fs.some((x) => fs.some((y) => x.sello !== y.sello && x.marca === y.marca && x.lado === y.lado && x.delegado === 1 && y.delegado === 1)) ? 'delegado' : new Set(fs.map((x) => x.lado)).size === 1 && fs.length > 1 ? 'misma_pareja' : 'falta_pareja';
    }
  };
  // Un envío ya hecho por un jugador (lo que habría pasado por POST /envio): { j, grupo, mesa, sello, sobre, marca, delegado?, hora?, estado? }
  // Como el Worker: un reenvío sustituye al anterior y SUBE la versión; si el anterior era oficial (aceptado, o descartado por la mesa de control), el nuevo queda aparte como reclamación.
  w.sembrarEnvio = (e) => {
    const clave = `${e.j}|${e.grupo}|${e.mesa}|${e.sello}`, previo = w.envios.get(clave);
    if (previo && (previo.estado === 'aceptado' || (previo.estado === 'descartado' && !['lista_cambiada', 'suplantado'].includes(previo.motivo)))) {
      w.reclamaciones.set(clave, { jornada: e.j, grupo: e.grupo, mesa: e.mesa, sello: e.sello, estado: 'revision', motivo: 'reclamacion', hora: e.hora || ahora(), sobre: e.sobre, marca: e.marca });
      previo.version++;
      return previo;
    }
    const x = { jornada: e.j, grupo: e.grupo, mesa: e.mesa, lado: lado(e.j, e.grupo, e.mesa, e.sello), sello: e.sello, version: previo ? previo.version + 1 : 1, estado: 'revision', motivo: 'falta_pareja', hora: e.hora || ahora(), sobre: e.sobre, marca: e.marca, delegado: e.delegado ? 1 : 0 };
    w.envios.set(clave, x); w.recalcular(e.j, e.grupo, e.mesa); if (e.estado) Object.assign(x, { estado: e.estado, motivo: e.motivo ?? null });
    return x;
  };
  w.sellosActivos = () => [...w.entradas.keys()];
  w.atender = async (route) => {
    const r = route.request(), url = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cab });
    const json = (status, cuerpo) => route.fulfill({ status, headers: { ...cab, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify(cuerpo) });
    const err = (status, error, extra = {}) => json(status, { error, mensaje: error, ...extra });
    const h = await r.allHeaders(), crudo = r.postData();
    w.peticiones.push({ metodo: r.method(), ruta: url.pathname, cab: h, cuerpo: crudo });
    if (w.tarda) await new Promise((x) => setTimeout(x, w.tarda));
    if (w.caido === 'abortar') return route.abort('failed');
    if (w.caido) return err(w.caido, 'error_interno');
    const m = /^\/v1\/admin\/t\/([a-z0-9][a-z0-9-]{2,59})(\/.*)?$/.exec(url.pathname);
    assert(m, 'ruta inesperada: ' + url.pathname);
    assert(!h.cookie, 'cookies');
    if (h.authorization !== 'Bearer ' + w.token) { w.n401++; return err(401, 'token_no_valido'); }
    const ruta = m[2] || '', metodo = r.method();
    if (w.fallarEn && w.fallarEn(metodo, ruta, crudo)) return err(503, 'error_interno');
    let b = null;
    if (crudo !== null && crudo !== undefined) { assert(/^application\/json/.test(h['content-type']), 'Content-Type'); try { b = JSON.parse(crudo); } catch (e) { return err(400, 'peticion_invalida'); } }
    const ok = (extra = {}) => json(200, { ok: true, ...extra });
    if (metodo === 'GET' && ruta === '/estado') {   // como GET /estado del Worker: solo banderas y cuentas, sin crear nada
      const creado = w.entradas.size > 0 || w.jornadas.size > 0, js = [...w.jornadas.values()];
      return json(200, { creado, abierto: creado && !w.cerradoCampeonato, cerrado: creado && w.cerradoCampeonato, jornadas: js.length, jornadas_cerradas: js.filter((x) => x.cerrada).length, licencias: w.entradas.size });
    }
    if (metodo === 'GET' && ruta === '/avisos') return json(200, { pausada: false, avisos: [] });
    if (metodo === 'GET' && ruta === '/licencias') return json(200, { entradas: [...w.entradas.entries()].map(([sello, v]) => ({ sello, creado: v.creado })).sort((a, c) => a.creado - c.creado || (a.sello < c.sello ? -1 : 1)) });
    if (metodo === 'PUT' && ruta === '/licencias') {
      if (!b || !Array.isArray(b.entradas) || b.entradas.length < 1 || b.entradas.length > 1200 || Object.keys(b).join() !== 'entradas') return err(400, 'peticion_invalida');
      const nuevas = new Map();
      for (const x of b.entradas) {
        if (!x || !SELLO.test(x.sello) || !SELLO.test(x.clave) || !Number.isInteger(x.pareja) || (x.puesto !== 1 && x.puesto !== 2) || Object.keys(x).sort().join() !== 'clave,pareja,puesto,sello' || nuevas.has(x.sello)) return err(422, 'peticion_invalida');
        nuevas.set(x.sello, { clave: x.clave, pareja: x.pareja, puesto: x.puesto, creado: ahora() + nuevas.size });
      }
      w.entradas = nuevas;   // sustituye a la lista anterior, como el Worker
      return json(200, { registradas: nuevas.size });
    }
    let q;
    if (metodo === 'PUT' && (q = /^\/j\/(\d+)\/mesas$/.exec(ruta))) {
      const j = +q[1], J = jor(j);
      if (J.cerrada) return err(409, 'jornada_cerrada');
      const nuevas = new Map(), vistos = new Set();
      if (!b || !b.grupos || typeof b.grupos !== 'object') return err(422, 'peticion_invalida');
      for (const [g, ms] of Object.entries(b.grupos)) { if (!GRUPO.test(g)) return err(422, 'peticion_invalida'); for (const [mm, l] of Object.entries(ms)) {
        if (!MESA.test(mm) || Object.keys(l).sort().join() !== 'd,i') return err(422, 'peticion_invalida');
        for (const k of ['i', 'd']) { if (!Array.isArray(l[k]) || l[k].length < 1 || l[k].length > 2) return err(422, 'peticion_invalida'); for (const s of l[k]) { if (!SELLO.test(s) || vistos.has(s)) return err(422, 'peticion_invalida'); vistos.add(s); } }
        nuevas.set(g + '|' + mm, { i: l.i, d: l.d }); } }
      if (!nuevas.size) return err(422, 'peticion_invalida');
      J.mesas = nuevas; J.abierta = true;
      for (const e of w.envios.values()) if (e.jornada === j && e.estado !== 'aceptado') {
        const l = lado(j, e.grupo, e.mesa, e.sello);
        if (!l && e.estado !== 'descartado') { Object.assign(e, { estado: 'descartado', motivo: 'lista_cambiada' }); e.version++; } else if (l && l !== e.lado) { e.lado = l; e.version++; }   // como el Worker real: la versión sube si cambia el estado o el lado (H2)
      }
      for (const e of w.envios.values()) if (e.jornada === j) w.recalcular(j, e.grupo, e.mesa);
      return ok({ mesas: nuevas.size, sellos: vistos.size });
    }
    if (metodo === 'GET' && (q = /^\/j\/(\d+)\/envios$/.exec(ruta))) {
      const j = +q[1], J = w.jornadas.get(j);
      const lista = [...w.envios.values()].filter((e) => e.jornada === j).sort((a, c) => (a.grupo + String(1000 + +a.mesa) + a.lado + a.sello < c.grupo + String(1000 + +c.mesa) + c.lado + c.sello ? -1 : 1));
      return json(200, { jornada: !J || !J.abierta ? 'sin_abrir' : J.cerrada ? 'cerrada' : 'abierta', envios: lista.map(({ jornada, ...e }) => e), reclamaciones: [...w.reclamaciones.values()].filter((e) => e.jornada === j).map(({ jornada, lado, version, ...e }) => e) });
    }
    if (metodo === 'POST' && (q = /^\/j\/(\d+)\/estado$/.exec(ruta))) {
      const j = +q[1];
      if (!b || typeof b.grupo !== 'string' || !GRUPO.test(b.grupo) || typeof b.mesa !== 'string' || !MESA.test(b.mesa) || !SELLO.test(b.sello) || !['aceptado', 'descartado', 'revision'].includes(b.estado)) return err(400, 'peticion_invalida');
      if (b.motivo !== undefined && b.motivo !== null && (typeof b.motivo !== 'string' || b.motivo.length > 120 || b.motivo === 'lista_cambiada')) return err(400, 'peticion_invalida');
      // Lo visto (API.md): obligatorio para aceptar y comparado con la versión guardada. `sinComprobarVisto` = un Worker que no lo compara (solo para probar la segunda capa del panel).
      if (b.visto !== undefined && (!Number.isInteger(b.visto) || b.visto < 0 || b.visto > 1000000000)) return err(400, 'peticion_invalida');
      if (b.estado === 'aceptado' && b.visto === undefined) return err(400, 'falta_visto');
      const e = w.envios.get(`${j}|${b.grupo}|${b.mesa}|${b.sello}`);
      if (!e) return err(404, 'no_encontrado');
      if (b.visto !== undefined && !w.sinComprobarVisto && e.version !== b.visto) return err(409, 'cambiado');
      e.estado = b.estado; e.motivo = b.estado === 'revision' ? 'falta_pareja' : b.motivo ?? null; e.version++;
      w.recalcular(j, b.grupo, b.mesa);
      return ok();
    }
    if (metodo === 'POST' && (q = /^\/j\/(\d+)\/cierre$/.exec(ruta))) {
      const j = +q[1], J = w.jornadas.get(j);
      if (!J || typeof b.cerrada !== 'boolean') return err(J ? 400 : 404, J ? 'peticion_invalida' : 'no_encontrado');
      J.cerrada = b.cerrada; const reab = !b.cerrada && w.cerradoCampeonato; if (reab) w.cerradoCampeonato = false;
      return ok({ campeonato_reabierto: reab });
    }
    if (metodo === 'POST' && ruta === '/cierre') { if (typeof b.cerrado !== 'boolean') return err(400, 'peticion_invalida'); w.cerradoCampeonato = b.cerrado; if (b.cerrado) for (const J of w.jornadas.values()) J.cerrada = true; return ok(); }
    return err(404, 'no_encontrado');
  };
  return w;
}
module.exports = { crear };
