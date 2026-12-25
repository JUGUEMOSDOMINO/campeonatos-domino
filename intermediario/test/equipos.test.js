// Campeonato por equipos: dos formas de enviar, alineaciones y lo que cada equipo puede ver. Todo inventado: equipos con número, personas con letra, resultados como texto.
import { describe, it, expect } from 'vitest';
import { mundo, azar, DIA, HORA } from './ayuda.js';
import { LIMITES as L } from '../src/limites.js';

const MESAS = ['1', '2', '3', '4', '5', '6', '7'];
const b64url = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const opaco = () => b64url(azar(16));

// Cuatro equipos (1-2 en E1 y 3-4 en E2), ronda 1. Cada equipo: C<n> envía, J<n> no.
async function liga({ forma = 'actas', rondas = 1, ...op } = {}) {
  const w = await mundo(op);
  for (const n of [1, 2, 3, 4]) { await w.registrar('C' + n, { pareja: n, puesto: 1 }); await w.registrar('J' + n, { pareja: n, puesto: 2 }); }
  w.asiento = {};
  for (const n of [1, 2, 3, 4]) w.asiento[n] = MESAS.map(opaco);
  const enc = (g, a, b) => ({ grupo: g, local: a, visitante: b, i: w.asiento[a], d: w.asiento[b] });
  w.abrirRonda = (r, pares = [[1, 2], [3, 4]]) => w.admin('PUT', `/j/${r}/encuentros`, { encuentros: pares.map(([a, b], k) => enc('E' + (k + 1), a, b)) });
  if (forma) expect((await w.admin('PUT', '/equipos', { forma })).status).toBe(200);
  for (let r = 1; forma && r <= rondas; r++) expect((await w.abrirRonda(r)).status).toBe(200);
  w.ver = (quien, o = {}) => w.llamar('POST', `/v1/t/${w.torneo}/equipo`, { cuerpo: { ...w.auth(quien, o), ...(o.ronda ? { ronda: o.ronda } : {}) }, ip: o.ip });
  w.fila = async (n, ronda, grupo, mesa, resultado, version = 0) => ({ mesa, version, sobre: await w.sobre(ronda, grupo, mesa, w.asiento[n][mesa - 1], resultado), marca: await w.marca(ronda, grupo, mesa, resultado) });
  // resultados: { mesa: texto }. La versión sale de lo que ve el propio equipo.
  w.acta = async (quien, resultados, { ronda = 1, grupo, ip, versiones } = {}) => {
    const n = +quien[1], g = grupo || (n <= 2 ? 'E1' : 'E2'), d = versiones ? null : (await w.ver(quien, { ronda, ip })).json.detalle;
    const v = (m) => (versiones ? versiones[m] || 0 : d.mesas.find((x) => x.mesa === m)?.envio?.version || 0);
    const filas = await Promise.all(Object.entries(resultados).map(([m, r]) => w.fila(n, ronda, g, m, r, v(m))));
    return w.llamar('POST', `/v1/t/${w.torneo}/j/${ronda}/acta`, { cuerpo: { ...w.auth(quien), grupo: g, filas }, ip });
  };
  w.alinear = async (quien, texto, { ronda = 1, version = 0 } = {}) => w.llamar('POST', `/v1/t/${w.torneo}/j/${ronda}/alineacion`, { cuerpo: { ...w.auth(quien), version, sobre: await w.sobre(ronda, 'L', quien[1], w.personas[quien].sello, texto) } });
  w.alinearMesa = async (equipo, texto, { ronda = 1, version = 0 } = {}) => w.admin('PUT', `/j/${ronda}/alineacion`, { equipo, version, sobre: await w.sobre(ronda, 'L', equipo, opaco(), texto) });
  w.ronda = async (r = 1) => (await w.admin('GET', `/j/${r}/encuentros`)).json;
  return w;
}
const siete = (r = '350-100', cambios = {}) => ({ ...Object.fromEntries(MESAS.map((m) => [m, r])), ...cambios });
const estados = (r) => r.json.detalle.mesas.map((m) => (m.envio ? (m.envio.motivo || m.envio.estado) : '-')).join(' ');

describe('por actas', () => {
  it('dos actas iguales validan las 7 mesas; el segundo lo sabe al enviar', async () => {
    const w = await liga();
    const a = await w.acta('C1', siete());
    expect(a.status).toBe(200); expect(estados(a)).toBe(Array(7).fill('falta_pareja').join(' '));
    expect(estados(await w.acta('C2', siete()))).toBe(Array(7).fill('provisional').join(' '));
    expect(estados(await w.ver('C1'))).toBe(Array(7).fill('provisional').join(' '));
  });

  it('si no coinciden, cada uno sabe en qué mesas, y nada de lo que envió el otro', async () => {
    const w = await liga();
    await w.acta('C1', siete());
    const b = await w.acta('C2', siete('350-100', { 4: '350-90', 6: '100-350' }));
    expect(estados(b)).toBe('provisional provisional provisional discrepancia provisional discrepancia provisional');
    const deC1 = (await w.ronda()).envios.filter((e) => w.asiento[1].includes(e.sello));
    expect(deC1).toHaveLength(7);
    for (const e of deC1) expect(b.texto).not.toContain(e.sobre.ct);
    for (const m of ['4', '6']) expect(b.texto).not.toContain(deC1.find((e) => e.mesa === m).marca);
    expect(b.json.detalle.rival_acta).toBeNull();
  });

  it('se corrige solo la mesa que no coincide; la que coincide no cambia de resultado', async () => {
    const w = await liga();
    await w.acta('C1', siete()); await w.acta('C2', siete('350-100', { 4: '350-90' }));
    const mal = await w.acta('C2', { 1: '100-350' });
    expect([mal.status, mal.json.error, mal.json.mesa]).toEqual([409, 'mesa_decidida', '1']);
    const bien = await w.acta('C2', { 4: '350-100' });
    expect(estados(bien)).toBe(Array(7).fill('provisional').join(' '));
  });

  it('todas o ninguna: si una mesa no se puede cambiar no se escribe ninguna', async () => {
    const w = await liga();
    await w.acta('C1', siete()); await w.acta('C2', siete('350-100', { 4: '350-90' }));
    const antes = JSON.stringify(await w.filas('envios'));
    expect((await w.acta('C2', { 4: '350-100', 5: '350-1' })).status).toBe(409);
    expect((await w.acta('C2', { 4: '350-100' }, { versiones: { 4: 7 } })).json.error).toBe('version_vieja');
    expect(JSON.stringify(await w.filas('envios'))).toBe(antes);
  });

  it('dos envíos a la vez de la misma acta: entra uno', async () => {
    const w = await liga();
    const r = await Promise.all([1, 2, 3].map(() => w.acta('C1', siete(), { versiones: {} })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    expect((await w.filas('envios')).every((e) => e.version === 1)).toBe(true);
    expect((await w.filas('usos'))).toHaveLength(1);
  });

  it('la primera acta lleva las 7 mesas', async () => {
    const w = await liga();
    expect((await w.acta('C1', { 1: '350-100', 2: '350-100' })).json.error).toBe('acta_incompleta');
  });

  it('si la Mesa ya ha escrito una mesa, el acta entra con las otras seis', async () => {
    const w = await liga(), sello = opaco();
    const f = { mesa: '3', sello, version: 0, sobre: await w.sobre(1, 'E1', '3', sello, '350-1'), marca: await w.marca(1, 'E1', '3', '350-1') };
    expect((await w.admin('PUT', '/j/1/acta', { grupo: 'E1', filas: [f] })).status).toBe(200);
    const r = Object.fromEntries([1, 2, 4, 5, 6, 7].map((m) => [m, '350-100']));
    expect((await w.acta('C1', { ...r, 3: '350-100' })).json.error).toBe('mesa_decidida');
    expect((await w.acta('C1', r)).status).toBe(200);
  });

  it('las incidencias (misma marca) se cambian aunque ya coincida, y el rival las ve solo con las 7 iguales', async () => {
    const w = await liga();
    await w.acta('C1', siete());
    const antes = await w.acta('C2', siete('350-100', { 2: '350-7' }));
    expect(antes.json.detalle.rival_acta).toBeNull();
    const ya = await w.acta('C2', { 2: '350-100' });
    expect(ya.json.detalle.rival_acta.sello).toBe(w.asiento[1][6]);
    const v1 = ya.json.detalle.rival_acta.sobre.ct;
    expect((await w.acta('C1', { 7: '350-100' })).status).toBe(200);            // mismo resultado, otro sobre
    const otra = (await w.ver('C2')).json.detalle;
    expect(otra.rival_acta.sobre.ct).not.toBe(v1);
    expect(otra.mesas.every((m) => m.envio.estado === 'provisional')).toBe(true);
  });

  it('con demasiados cambios de una mesa se para: no se puede ir probando el resultado del rival', async () => {
    const w = await liga();
    await w.acta('C1', siete('350-100', { 4: '350-5' }));
    await w.acta('C2', siete('350-100', { 4: '350-300' }));
    let ultimo;
    for (let i = 0; i < L.equipoVersionesMax; i++) ultimo = await w.acta('C2', { 4: '350-' + (290 - i) });
    expect([ultimo.status, ultimo.json.error]).toEqual([409, 'demasiados_cambios']);
  });
});

describe('por mesas', () => {
  it('se envía cada mesa por separado y coincide por separado', async () => {
    const w = await liga({ forma: 'mesas' });
    expect((await w.acta('C1', { 3: '350-100' })).status).toBe(200);
    expect(estados(await w.acta('C2', { 3: '350-100' }))).toBe('- - provisional - - - -');
    expect(estados(await w.acta('C2', { 5: '100-350' }))).toBe('- - provisional - falta_pareja - -');
  });
  it('no hay alineaciones', async () => {
    const w = await liga({ forma: 'mesas' });
    expect((await w.alinear('C1', 'x')).json.error).toBe('sin_alineaciones');
  });
  it('«todos» dice si en ese equipo envían los jugadores', async () => {
    const w = await liga({ forma: 'mesas' });
    expect((await w.ver('C1')).json.todos).toBe(false);
    await w.registrar('J1', { pareja: 1, puesto: 1 });
    expect((await w.ver('C1')).json.todos).toBe(true);
  });
});

describe('alineaciones', () => {
  it('nadie ve la del rival hasta entregar la suya: el servidor no la manda, solo dice que está', async () => {
    const w = await liga();
    expect((await w.alinear('C1', 'secreta')).status).toBe(200);
    const ct = JSON.parse((await w.filas('alineaciones'))[0].sobre).ct;
    const antes = await w.ver('C2');
    expect(antes.texto).not.toContain(ct);
    expect([antes.json.detalle.rival_alineada, antes.json.detalle.rival_alineacion]).toEqual([true, null]);
    expect((await w.acta('C2', siete())).texto).not.toContain(ct);              // enviar el acta tampoco la destapa
    expect((await w.publico()).texto).not.toContain(ct);
    const ya = await w.alinear('C2', 'la mía');
    expect(ya.json.detalle.rival_alineacion.sobre.ct).toBe(ct);
    expect((await w.ver('C1')).json.detalle.rival_alineacion).not.toBeNull();
  });
  it('se puede cambiar hasta que están las dos; después, solo la Mesa', async () => {
    const w = await liga();
    await w.alinear('C1', 'una');
    expect((await w.alinear('C1', 'otra', { version: 1 })).json.detalle.alineacion.version).toBe(2);
    expect((await w.alinear('C1', 'vieja', { version: 1 })).json.error).toBe('version_vieja');
    await w.alinear('C2', 'rival');
    for (const [q, v] of [['C1', 2], ['C2', 1]]) expect((await w.alinear(q, 'tarde', { version: v })).json.error).toBe('alineacion_cerrada');
    expect((await w.alinearMesa(1, 'corregida', { version: 2 })).status).toBe(200);
    expect((await w.ver('C1')).json.detalle.alineacion).toMatchObject({ version: 3, de_la_mesa: true });
  });
  it('la que pone la Mesa no la cambia el capitán, y destapa la del rival como cualquier otra', async () => {
    const w = await liga();
    await w.alinearMesa(1, 'foto del capitán');
    expect((await w.alinear('C1', 'x', { version: 1 })).json.error).toBe('alineacion_cerrada');
    await w.alinear('C2', 'rival');
    expect((await w.ver('C1')).json.detalle.rival_alineacion).not.toBeNull();
    expect((await w.alinearMesa(1, 'y', { version: 0 })).json.error).toBe('cambiado');
    expect((await w.alinearMesa(9, 'y')).status).toBe(404);
  });
  it('un equipo de otro encuentro no ve ninguna', async () => {
    const w = await liga();
    await w.alinear('C1', 'a'); await w.alinear('C2', 'b'); await w.alinear('C3', 'c');
    const d = (await w.ver('C3')).json.detalle;
    expect([d.rival, d.rival_alineada, d.rival_alineacion]).toEqual([4, false, null]);
  });
  it('sin alineación el acta se envía igual', async () => {
    const w = await liga();
    expect((await w.acta('C1', siete())).status).toBe(200);
  });
});

describe('quién entra y quién envía', () => {
  it('quien no envía sabe su equipo y nada más, y no cuenta como fallo', async () => {
    const w = await liga();
    const r = await w.ver('J1');
    expect(r.json).toEqual({ sello: w.personas.J1.sello, equipo: 1, puede: false });
    expect((await w.acta('J1', siete(), { versiones: {} })).json.error).toBe('no_envia');
    expect((await w.alinear('J1', 'x')).json.error).toBe('no_envia');
    expect(await w.filas('fallos')).toHaveLength(0);
  });
  it('con las mismas cuatro cifras que otro, se elige; elegir a quien no es de esas cifras no vale', async () => {
    const w = await liga();
    await w.registrar('C2', { pareja: 2, puesto: 1, cuatro: w.personas.C1.cuatro });
    const r = await w.ver('C1');
    expect(r.json.eleccion.map((x) => [x.equipo, x.puede])).toEqual([[1, true], [2, true]]);
    expect((await w.ver('C1', { elegir: true })).json.equipo).toBe(1);
    expect((await w.ver('C1', { elegir: w.personas.C3.sello })).status).toBe(401);
  });
  it('un equipo no puede enviar en el encuentro de otro', async () => {
    const w = await liga();
    expect((await w.acta('C1', siete(), { grupo: 'E2', versiones: {} })).json.error).toBe('mesa_ajena');
  });
  it('un jugador cedido entra con el equipo en el que se le registra, y deja de ver al de antes', async () => {
    const w = await liga({ rondas: 2 });
    await w.registrar('J1', { pareja: 1, puesto: 1 });
    expect((await w.ver('J1')).json.equipo).toBe(1);
    await w.registrar('J1', { pareja: 3, puesto: 1, cuatro: w.personas.J1.cuatro });
    const r = (await w.ver('J1')).json;
    expect([r.equipo, r.detalle.grupo, r.detalle.rival]).toEqual([3, 'E2', 4]);
    expect(await w.filas('fallos')).toHaveLength(0);
  });
});

describe('la Mesa', () => {
  it('escribe una mesa: queda oficial para los dos, conserva lo enviado y ya no se corrige desde el móvil', async () => {
    const w = await liga();
    await w.acta('C1', siete()); await w.acta('C2', siete('350-100', { 4: '350-90' }));
    const sello = opaco(), f = async (v, r) => ({ mesa: '4', sello, version: v, sobre: await w.sobre(1, 'E1', '4', sello, r), marca: await w.marca(1, 'E1', '4', r) });
    expect((await w.admin('PUT', '/j/1/acta', { grupo: 'E1', filas: [await f(0, '350-95')] })).status).toBe(200);
    for (const q of ['C1', 'C2']) {
      const m = (await w.ver(q)).json.detalle.mesas[3];
      expect(await w.abrir(m.oficial.sobre, 1, 'E1', '4', sello)).toBe('350-95');
      expect((await w.acta(q, { 4: '350-1' })).json.error).toBe('mesa_decidida');
    }
    expect((await w.ronda()).envios.filter((e) => e.mesa === '4')).toHaveLength(3);
    expect((await w.admin('PUT', '/j/1/acta', { grupo: 'E1', filas: [await f(0, '350-96')] })).json.error).toBe('cambiado');
    expect((await w.admin('PUT', '/j/1/acta', { grupo: 'E1', filas: [await f(1, '350-96')] })).status).toBe(200);
    // y se puede quitar: vuelve a valer lo de los equipos
    expect((await w.admin('POST', '/j/1/estado', { grupo: 'E1', mesa: '4', sello, estado: 'descartado', visto: 2 })).status).toBe(200);
    expect((await w.acta('C2', { 4: '350-100' })).status).toBe(200);
  });
  it('si había aceptado lo de un equipo, lo que escribe después lo sustituye', async () => {
    const w = await liga();
    await w.acta('C1', siete());
    const e = (await w.ronda()).envios[0];
    await w.admin('POST', '/j/1/estado', { grupo: 'E1', mesa: '1', sello: e.sello, estado: 'aceptado', visto: e.version });
    const sello = opaco();
    await w.admin('PUT', '/j/1/acta', { grupo: 'E1', filas: [{ mesa: '1', sello, version: 0, sobre: await w.sobre(1, 'E1', '1', sello, '1-350'), marca: await w.marca(1, 'E1', '1', '1-350') }] });
    const m = (await w.ronda()).envios.filter((x) => x.mesa === '1');
    expect(m.filter((x) => x.estado === 'aceptado').map((x) => x.sello)).toEqual([sello]);
  });
  it('no puede escribir encima del asiento de un equipo', async () => {
    const w = await liga(), sello = w.asiento[1][0];
    expect((await w.admin('PUT', '/j/1/acta', { grupo: 'E1', filas: [{ mesa: '1', sello, version: 0, sobre: await w.sobre(1, 'E1', '1', sello, 'x'), marca: await w.marca(1, 'E1', '1', 'x') }] })).status).toBe(400);
  });
  it('una acta suplantada se descarta y el equipo puede enviar la suya', async () => {
    const w = await liga();
    await w.acta('C1', siete());
    for (const e of (await w.ronda()).envios) await w.admin('POST', '/j/1/estado', { grupo: 'E1', mesa: e.mesa, sello: e.sello, estado: 'descartado', motivo: 'suplantado', visto: e.version });
    expect(estados(await w.acta('C1', siete('350-50')))).toBe(Array(7).fill('falta_pareja').join(' '));
  });
  it('la forma no cambia con una ronda abierta que ya tiene envíos', async () => {
    const w = await liga();
    expect((await w.admin('PUT', '/equipos', { forma: 'mesas' })).status).toBe(200);
    await w.acta('C1', { 1: '350-1' });
    expect((await w.admin('PUT', '/equipos', { forma: 'actas' })).json.error).toBe('forma_en_uso');
    await w.admin('POST', '/j/1/cierre', { cerrada: true });
    expect((await w.admin('PUT', '/equipos', { forma: 'actas' })).status).toBe(200);
    expect((await w.admin('PUT', '/equipos', { forma: 'fotos' })).status).toBe(400);
  });
  it('sin forma elegida no se abre una ronda, y sin token no se toca nada', async () => {
    const w = await liga({ forma: null });
    expect((await w.abrirRonda(1)).json.error).toBe('sin_forma');
    for (const [m, r] of [['GET', '/equipos'], ['PUT', '/equipos'], ['GET', '/j/1/encuentros'], ['PUT', '/j/1/encuentros'], ['PUT', '/j/1/acta'], ['PUT', '/j/1/alineacion']]) expect((await w.admin(m, r, m === 'PUT' ? {} : undefined, { token: null, ip: w.ip(m.length + r.length * 7) })).status).toBe(401);
  });
  it('un encuentro mal formado no abre nada', async () => {
    const w = await liga({ rondas: 0 }), x = { grupo: 'E1', local: 1, visitante: 2, i: w.asiento[1], d: w.asiento[2] };
    for (const mal of [{ ...x, visitante: 1 }, { ...x, d: w.asiento[1] }, { ...x, i: w.asiento[1].slice(1) }, { ...x, grupo: 'A' }]) expect((await w.admin('PUT', '/j/1/encuentros', { encuentros: [mal] })).status).toBe(400);
    expect(await w.filas('mesas')).toHaveLength(0);
  });
  it('cerrada la ronda no se envía ni se alinea; reabierta, sí', async () => {
    const w = await liga();
    await w.admin('POST', '/j/1/cierre', { cerrada: true });
    expect((await w.acta('C1', siete())).json.error).toBe('jornada_cerrada');
    expect((await w.alinear('C1', 'x')).json.error).toBe('jornada_cerrada');
    expect((await w.ver('C1')).json.detalle.estado).toBe('cerrada');
    await w.admin('POST', '/j/1/cierre', { cerrada: false });
    expect((await w.acta('C1', siete())).status).toBe(200);
  });
});

describe('lo que guarda y lo que enseña', () => {
  it('/publico no enseña nada de un campeonato por equipos', async () => {
    const w = await liga();
    await w.acta('C1', siete()); await w.acta('C2', siete());
    expect((await w.publico()).json).toEqual({ jornada: 'abierta', mesas: [] });
  });
  it('se borra todo, alineaciones incluidas, a los 60 días del cierre', async () => {
    const w = await liga();
    await w.alinear('C1', 'x'); await w.acta('C1', siete()); await w.admin('POST', '/cierre', { cerrado: true });
    w.reloj.avanzar(59 * DIA); await w.cron(); expect(await w.filas('alineaciones')).toHaveLength(1);
    w.reloj.avanzar(DIA); await w.cron();
    for (const t of ['alineaciones', 'envios', 'mesas', 'torneos', 'entradas']) expect(await w.filas(t)).toHaveLength(0);
  });
});

describe('los topes dejan jugar', () => {
  it('7 rondas en un día con la pantalla abierta (una lectura cada 30 s durante 7 h), 49 mesas y correcciones', async () => {
    const w = await liga({ forma: 'mesas', rondas: 7 });
    let lecturas = 0;
    for (let r = 1; r <= 7; r++) {
      for (let i = 0; i < 120; i++) { w.reloj.avanzar(30000); const v = await w.ver('C1', { ronda: r }); if (v.status !== 200) throw new Error('lectura ' + lecturas + ': ' + v.texto); lecturas++; }
      for (const m of MESAS) expect((await w.acta('C1', { [m]: '350-100' }, { ronda: r })).status).toBe(200);
      expect((await w.acta('C1', { 2: '350-90' }, { ronda: r })).status).toBe(200);
    }
    expect(lecturas).toBe(840);
    expect((await w.filas('usos')).length).toBe(56);
    expect((await w.filas('avisos'))).toHaveLength(0);
  }, 60000);
  it('el tope de escrituras existe y no lo gastan las lecturas ni los rechazos', async () => {
    const w = await liga({ forma: 'mesas' });
    const { env } = await import('cloudflare:workers');
    for (let i = 0; i < L.equipoEnviosDia - 1; i++) await env.DB.prepare('INSERT INTO usos VALUES (?1, ?2, ?3)').bind(w.torneo, w.personas.C1.sello, w.reloj.t).run();
    expect((await w.acta('C1', { 1: 'x' }, { versiones: { 1: 5 } })).status).toBe(409);
    expect((await w.acta('C1', { 1: 'x' })).status).toBe(200);
    expect((await w.acta('C1', { 2: 'x' })).json.error).toBe('limite_diario');
    expect((await w.ver('C1')).status).toBe(200);
    w.reloj.avanzar(DIA + HORA);
    expect((await w.acta('C1', { 2: 'x' })).status).toBe(200);
  });
  it('10 equipos en la misma wifi, en el peor minuto (cada mesa la envía un jugador): cabe en 300', async () => {
    const equipos = 10, envia = equipos * 7, porMinuto = envia /* entran */ + envia /* envían */ + envia * 2 /* esperan, una lectura cada 30 s */;
    expect(porMinuto).toBe(280);
    const w = await liga({ forma: 'mesas', limiteMinuto: 300 });
    const r = await Promise.all(Array.from({ length: porMinuto }, () => w.ver('C1', { ip: w.ip(3) })));
    expect(r.every((x) => x.status === 200)).toBe(true);
    await Promise.all(Array.from({ length: 20 }, () => w.ver('C2', { ip: w.ip(3) })));
    expect((await w.ver('C2', { ip: w.ip(3) })).status).toBe(429);               // pasado el tope, el móvil reintenta (pruebas/probar_equipos_envio.cjs)
    w.reloj.avanzar(61000);
    expect((await w.ver('C2', { ip: w.ip(3) })).status).toBe(200);
  }, 60000);
});
