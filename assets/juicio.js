/* El juicio de una mesa: qué dicen de verdad los envíos de los jugadores, a partir de lo que devuelve el Worker (GET /v1/admin/t/{t}/j/{j}/envios).
   Módulo puro (sin red, sin almacenamiento, sin HTML): lo usará el panel y lo prueba pruebas/probar_juicio.cjs.

   NUNCA SE FÍA DEL SERVIDOR. El Worker solo compara marcas (el contenido va cifrado), así que no puede saber si el sobre y la marca de un envío son del mismo resultado,
   ni si el sobre es de esta mesa, ni si los tantos valen. Aquí cada envío se abre siempre con Envios.abrir() (assets/envios.js): lo que no abre, no cuenta como resultado.
   Del estado que escribe el servidor solo se lee que un envío esté «descartado» (lo decidió el árbitro, o lo hizo el servidor al cambiar la lista de mesas: «lista_cambiada»),
   porque eso sí es una decisión y no un cálculo. «provisional», «aceptado» o «revisión» no cambian el veredicto: solo se avisa (servidorDifiere) de si el servidor opina otra cosa.

   juzgar({ k, t, j, mesa, envios, mesas }) → Promise de
     { grupo, mesa, veredicto, casos, avisos, envios, grupos, sinEnviar, servidorDifiere }
   - k: las claves de Envios.claves(K_env). t: campeonato. j: jornada (1 a 99). tipo: 'parejas' si cada encuentro es una sola partida (resultado «P|izq-dcha»); sin él, el SP.
   - mesa: { grupo, mesa, i: [sello…], d: [sello…] }: la lista de la jornada (un sello por jugador, 1 o 2 por lado). El lado de cada jugador sale de aquí, no del servidor.
   - envios: la lista de envíos de la jornada tal como la da el Worker ({ grupo, mesa, lado, sello, version, estado, motivo, sobre, marca… }); se quedan los de esta mesa.
   - mesas: opcional, [{ grupo, mesa }] de la jornada: sirve para decir de qué mesa es un sobre que no es de esta.
   - veredicto: el primero de `casos`, que van por orden de gravedad:
       sin_envios · sobre_de_otra_mesa · marca_de_otro_resultado · tantos_fuera_de_cota · envio_ilegible · misma_pareja_no_coincide · no_jugada_contra_resultado
       · orientacion_invertida · parejas_no_coinciden · solo_una_pareja · coinciden
     (con un envío ilegible no se dice nunca «coinciden»: la mesa no se puede dar por buena sin que alguien lo mire).
   - avisos: envios_anteriores (hay envíos descartados por «lista_cambiada»: de antes de cambiar la lista; no cuentan), jugador_fuera_de_la_lista (un envío de alguien que ya no está en la mesa; no cuenta),
     lado_distinto_del_servidor (el servidor tiene a alguien en el lado contrario al de la lista).
     misma_pareja_delegada (los dos envíos que coinciden son de la MISMA pareja y los dos marcaron «la otra pareja me ha pedido que lo envíe yo»: el resultado se da por bueno, pero la otra
     pareja no ha dicho nada; la mesa de control tiene que mirarlo antes de aceptar).
   - envios: una fila por jugador que cuenta (y por cada envío anterior): { sello, lado, ladoServidor, resultado, lectura, problema, deMesa?, delegado, anterior, servidor: { estado, motivo } }.
   - grupos: [{ resultado, sellos }]: lo que ha enviado cada grupo de jugadores que coinciden. sinEnviar: los sellos de la lista sin ningún envío que cuente. */
(function (raiz) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./envios.js') : raiz.Envios;

  const ID = /^[a-z0-9][a-z0-9-]{2,59}$/, SELLO = /^[A-Za-z0-9_-]{22}$/, GRUPO = /^[A-Z0-9]{1,4}$/, MESA = /^\d{1,3}$/;
  const CASOS = ['sin_envios', 'sobre_de_otra_mesa', 'marca_de_otro_resultado', 'tantos_fuera_de_cota', 'envio_ilegible', 'misma_pareja_no_coincide', 'no_jugada_contra_resultado',
    'orientacion_invertida', 'parejas_no_coinciden', 'solo_una_pareja', 'coinciden'];
  const AVISOS = ['envios_anteriores', 'jugador_fuera_de_la_lista', 'lado_distinto_del_servidor', 'misma_pareja_delegada'];
  const MAL = (txt) => { throw new TypeError(txt); };

  // El mismo resultado visto desde el otro lado: cambian las partidas y los tantos de sitio. «No se ha jugado» es igual para los dos.
  const espejo = (r) => {
    const p = /^P\|(\d+)-(\d+)$/.exec(r);   // una partida (parejas)
    if (p) return `P|${p[2]}-${p[1]}`;
    const m = /^J\|(\d)-(\d)\|(\d+)-(\d+)$/.exec(r); return m ? `J|${m[2]}-${m[1]}|${m[4]}-${m[3]}` : r;
  };

  // Solo para explicar por qué un sobre no abre; jamás para aceptar un resultado. Texto del sobre sin su relleno, o null si no descifra con ese AAD.
  const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  async function descifrar(k, s, aad) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(await raiz.crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(s.iv), additionalData: new TextEncoder().encode(aad) }, k.aes, bytes(s.ct))).replace(/ +$/, ''); } catch (e) { return null; }
  }
  async function problemaDe(k, e, t, j, grupo, mesa, mesas, tipo) {
    const claro = await descifrar(k, e.sobre, `${t}|${j}|${grupo}|${mesa}|${e.sello}`);
    if (claro !== null) {
      if (E.leerResultado(claro, tipo)) return { problema: 'marca_de_otro_resultado' };   // se abre y es un resultado que vale, pero la marca es de otro
      return { problema: (tipo === 'parejas' ? /^P\|\d{1,4}-\d{1,4}$/ : /^J\|(2-0|2-1|1-2|0-2)\|\d{1,4}-\d{1,4}$/).test(claro) ? 'tantos_fuera_de_cota' : 'envio_ilegible' };
    }
    for (const m of mesas) {
      if (m.grupo === grupo && String(m.mesa) === mesa) continue;
      if (await descifrar(k, e.sobre, `${t}|${j}|${m.grupo}|${m.mesa}|${e.sello}`) !== null) return { problema: 'sobre_de_otra_mesa', deMesa: m.grupo + '|' + m.mesa };
    }
    return { problema: 'envio_ilegible' };
  }

  function comprobar({ k, t, j, mesa, envios, mesas }) {
    if (!k || !k.aes || !k.hmac) MAL('Falta la clave de envíos (Envios.claves)');
    if (typeof t !== 'string' || !ID.test(t)) MAL('El campeonato no es un identificador válido');
    if (!Number.isInteger(j) || j < 1 || j > 99) MAL('La jornada tiene que ser un entero de 1 a 99');
    if (!mesa || typeof mesa !== 'object' || typeof mesa.grupo !== 'string' || !GRUPO.test(mesa.grupo) || typeof mesa.mesa !== 'string' || !MESA.test(mesa.mesa)) MAL('La mesa necesita grupo y número');
    if (!Array.isArray(mesa.i) || !Array.isArray(mesa.d)) MAL('La mesa necesita la lista de sellos de cada lado');
    const vistos = new Set();
    for (const s of [...mesa.i, ...mesa.d]) { if (typeof s !== 'string' || !SELLO.test(s) || vistos.has(s)) MAL('Un sello de la lista de la mesa no vale o está repetido'); vistos.add(s); }
    if (!Array.isArray(envios)) MAL('Los envíos tienen que ser una lista');
    for (const e of envios) if (!e || typeof e !== 'object' || typeof e.grupo !== 'string' || typeof e.mesa !== 'string' || typeof e.sello !== 'string' || typeof e.marca !== 'string'
      || !e.sobre || typeof e.sobre !== 'object' || typeof e.sobre.iv !== 'string' || typeof e.sobre.ct !== 'string') MAL('Un envío no tiene la forma que da el Worker');
    if (mesas !== undefined && !Array.isArray(mesas)) MAL('Las mesas de la jornada tienen que ser una lista');
    for (const m of mesas || []) if (!m || typeof m.grupo !== 'string' || (typeof m.mesa !== 'string' && typeof m.mesa !== 'number')) MAL('Una mesa de la jornada necesita grupo y número');
  }

  async function juzgar(entrada) {
    comprobar(entrada || MAL('Falta lo que juzgar'));
    const { k, t, j, mesa, envios } = entrada, mesas = entrada.mesas || [], tipo = entrada.tipo === 'parejas' ? 'parejas' : undefined;   // tipo: 'parejas' = una partida por encuentro; sin él, el SP
    const ladoDe = new Map([...mesa.i.map((s) => [s, 'i']), ...mesa.d.map((s) => [s, 'd'])]);
    // Los envíos de esta mesa; de un mismo jugador, el de la versión más alta.
    const suyos = new Map();
    for (const e of envios) if (e.grupo === mesa.grupo && e.mesa === mesa.mesa && !(suyos.has(e.sello) && (suyos.get(e.sello).version || 0) > (e.version || 0))) suyos.set(e.sello, e);
    const avisos = new Set(), filas = [], contados = [];
    for (const e of suyos.values()) {
      const descartado = e.estado === 'descartado', anterior = descartado && e.motivo === 'lista_cambiada';
      if (descartado && !anterior) continue;                                    // lo descartó la mesa de control: no cuenta y no hace falta enseñarlo
      const lado = ladoDe.get(e.sello) || null;
      if (anterior) avisos.add('envios_anteriores');
      else if (!lado) { avisos.add('jugador_fuera_de_la_lista'); continue; }
      const abierto = await E.abrir(k, e.sobre, e.marca, t, j, e.grupo, e.mesa, e.sello, tipo);   // lo único que da un resultado por bueno
      const fila = { sello: e.sello, lado, ladoServidor: e.lado === 'i' || e.lado === 'd' ? e.lado : null, resultado: abierto, lectura: abierto ? E.leerResultado(abierto, tipo) : null, problema: null, delegado: e.delegado === 1 || e.delegado === true, anterior,
        servidor: { estado: e.estado ?? null, motivo: e.motivo ?? null } };
      if (!abierto) Object.assign(fila, await problemaDe(k, e, t, j, e.grupo, e.mesa, mesas, tipo));
      if (!anterior && lado && fila.ladoServidor && fila.ladoServidor !== lado) avisos.add('lado_distinto_del_servidor');
      filas.push(fila);
      if (!anterior && lado) contados.push(fila);
    }
    const orden = (a, b) => (ladoDe.has(a.sello) ? [...ladoDe.keys()].indexOf(a.sello) : 1e9) - (ladoDe.has(b.sello) ? [...ladoDe.keys()].indexOf(b.sello) : 1e9);
    filas.sort(orden); contados.sort(orden);

    const casos = new Set(), legibles = contados.filter((f) => f.resultado);
    for (const f of contados) if (f.problema) casos.add(f.problema);
    // Cada par de jugadores que han enviado cosas distintas: por qué no coinciden.
    for (let x = 0; x < legibles.length; x++) for (let y = x + 1; y < legibles.length; y++) {
      const u = legibles[x], v = legibles[y];
      if (u.resultado === v.resultado) continue;
      const mismaPareja = u.lado === v.lado;
      if (mismaPareja) casos.add('misma_pareja_no_coincide');
      if (espejo(u.resultado) === v.resultado) casos.add('orientacion_invertida');
      else if (u.resultado === E.NO_JUGADA || v.resultado === E.NO_JUGADA) casos.add('no_jugada_contra_resultado');
      else if (!mismaPareja) casos.add('parejas_no_coinciden');
    }
    if (!contados.length) casos.add('sin_envios');
    else if (![...casos].length && legibles.length) {
      const lados = new Set(legibles.map((f) => f.lado)).size;
      // Dos envíos de la misma pareja valen solo si los dos dicen que la otra pareja pidió delegar: se da por coincidente, con aviso visible.
      const delegada = lados === 1 && legibles.length >= 2 && legibles.every((f) => f.delegado);
      if (delegada) avisos.add('misma_pareja_delegada');
      casos.add(lados === 2 || delegada ? 'coinciden' : 'solo_una_pareja');
    }
    const lista = CASOS.filter((c) => casos.has(c));
    const veredicto = lista[0];

    const grupos = [];
    for (const f of legibles) { const g = grupos.find((x) => x.resultado === f.resultado); if (g) g.sellos.push(f.sello); else grupos.push({ resultado: f.resultado, sellos: [f.sello] }); }
    const conEnvio = new Set(contados.map((f) => f.sello));
    // ¿Opina el servidor otra cosa? Dio por provisional lo que aquí no coincide, o lo dejó en revisión estando todo de acuerdo.
    const servidorDifiere = veredicto === 'coinciden' ? contados.some((f) => f.servidor.estado === 'revision') : contados.some((f) => f.servidor.estado === 'provisional');
    return { grupo: mesa.grupo, mesa: mesa.mesa, veredicto, casos: lista, avisos: AVISOS.filter((a) => avisos.has(a)), envios: filas, grupos, sinEnviar: [...ladoDe.keys()].filter((s) => !conEnvio.has(s)), servidorDifiere };
  }

  const API = { CASOS, AVISOS, espejo, juzgar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.Juicio = API;
})(typeof window !== 'undefined' ? window : globalThis);
