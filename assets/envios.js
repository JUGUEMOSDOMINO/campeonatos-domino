/* Pantalla del jugador (resultado.html): entra con las cuatro últimas cifras de su licencia, ve su partida de la jornada, envía el resultado y ve en qué estado está.
   Habla solo con el intermediario de resultados (intermediario/API.md), en la dirección de <meta name="intermediario"> (la CSP solo deja esa).
   Un envío solo nunca publica nada: el servidor lo da por provisional cuando coinciden dos personas distintas de la mesa (una de cada pareja, o las dos de la misma si la otra pareja lo ha delegado) y lo acepta el árbitro.
   Cada persona envía UNA vez por mesa y no puede corregir: su compañero o la otra pareja pueden enviar hasta que acabe la jornada.

   LO QUE VA AL SERVIDOR: la clave de entrada (en el cuerpo, nunca en la dirección; nunca las cuatro cifras, ver abajo), el grupo y la mesa, el sobre cifrado y la marca. El resultado nunca sale en claro.
     resultado canónico, orientado por lados (izquierda primero, nunca por quién envía):  J|<partidas izq>-<partidas dcha>|<tantos izq>-<tantos dcha>   (partidas: 2-0, 2-1, 1-2 o 0-2)
                o «no se ha jugado»:  NO-JUGADA  (el mismo texto para los dos lados, el que ya reconoce el intermediario en intermediario/test/estados.test.js)
                (la pantalla del jugador ya no lo ofrece, pero un envío antiguo así se sigue leyendo y mostrando; el panel de envíos sí puede escribirlo)
     K_env    = 32 bytes AL AZAR por campeonato, guardados en datos/<campeonato>/envios.json, que va cifrado con la clave de la web como el resto de datos.
                Descifrado, el archivo es { "version": 1, "k_env": "<32 bytes en base64url, 43 caracteres sin relleno>" }. Lo crea el panel (fase 3).
                Nada se deriva de la clave de la web: cambiar la contraseña solo obliga a recifrar ese archivo y K_env sigue siendo la misma, así que los sellos, sobres y listas del campeonato en curso siguen valiendo.
                Sin archivo, o dañado, la pantalla dice que los envíos aún no están abiertos y no deja enviar. Un solo sitio: `claveEnvios` lee y `claves` importa.
     marca    = HMAC(K_env, "m|t|j|grupo|mesa|resultado")[0..16] en base64url
     sobre    = AES-GCM(K_env, iv de 12 bytes, AAD "t|j|grupo|mesa|sello"): { v: 1, iv, ct } en base64
     clave de entrada = HMAC(K_env, "l|t|cuatro cifras")[0..16] en base64url: las cuatro últimas cifras de la licencia mezcladas con K_env. El Worker solo ve esto (y guarda su huella con el PEPPER).
   El sello (la persona, opaca) lo devuelve el servidor en /yo. Las cuatro cifras viven en una variable mientras la página está abierta. */
(function (raiz) {
  'use strict';

  /* ---------- licencia: las cuatro últimas cifras ---------- */
  // Lo que escribe la persona → exactamente cuatro cifras (se quitan los espacios de alrededor), o null (mal escrito: no sale ninguna petición).
  const normalizar4 = (t) => { if (typeof t !== 'string' || t.length > 30) return null; const c = t.trim(); return /^\d{4}$/.test(c) ? c : null; };
  // Las cuatro últimas cifras de una licencia que viene de los datos: un número entero (90001 → «0001», 123 → «0123») o NN/NNNN de la Federación (46/1234 → «1234»). null si no hay.
  const cuatroCifras = (lic) => { if (typeof lic === 'number' ? !Number.isInteger(lic) || lic < 1 : typeof lic !== 'string') return null; const d = String(lic).replace(/\D/g, ''); return d ? d.slice(-4).padStart(4, '0') : null; };

  /* ---------- resultado, marca y sobre ---------- */
  const sutil = raiz.crypto.subtle, enc = new TextEncoder();
  const aB64 = (u) => btoa(String.fromCharCode(...u));
  const aB64url = (u) => aB64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deB64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  const PARTIDAS = ['2-0', '2-1', '1-2', '0-2'];
  const CANONICO = /^J\|(2-0|2-1|1-2|0-2)\|(\d{1,4})-(\d{1,4})$/;
  const NO_JUGADA = 'NO-JUGADA';

  // Lo máximo posible en un 2-1 es 899 tantos para la pareja que gana y 898 para la que pierde. Esa cota vale para todos los resultados (en un 2-0 el máximo real es menor, pero no se discute aquí).
  // Al escribir un resultado (la pantalla del jugador y el panel) quien gana tiene al menos 300: 300 es el caso de no comparecencia (2-0). Quien pierde, de 0 a 898. Decisión de la Mesa de Control Informático.
  // Al LEER lo que ya hay en el servidor la cota de abajo es 0, como hasta ahora: un envío antiguo no deja de verse.
  const TOPE_GANA = 899, TOPE_PIERDE = 898, MINIMO_GANA = 300;
  const TEXTO_TANTOS = 'Resultado incorrecto. La pareja ganadora puede tener de 300 a 899 tantos y la que pierde de 0 a 898 tantos.';   // un solo texto, para la pantalla y para el panel
  function tantosValen(partidas, izq, dcha, minimoGana = 0) {   // la que gana es la que tiene las 2 partidas: la izquierda en 2-0 y 2-1, la derecha en 1-2 y 0-2
    const [gana, pierde] = partidas[0] === '2' ? [izq, dcha] : [dcha, izq];
    return Number.isInteger(gana) && gana >= minimoGana && gana <= TOPE_GANA && Number.isInteger(pierde) && pierde >= 0 && pierde <= TOPE_PIERDE;
  }
  // partidas: '2-1' (izquierda-derecha); tantos: [izquierda, derecha]. null si no vale.
  function resultado(partidas, izq, dcha) {
    return PARTIDAS.includes(partidas) && tantosValen(partidas, izq, dcha, MINIMO_GANA) ? `J|${partidas}|${izq}-${dcha}` : null;
  }

  /* Campeonatos de PAREJAS (los sábados): cada encuentro es UNA sola partida. Resultado canónico, por lados:  P|<tantos izq>-<tantos dcha>  (sin ceros delante).
     De 0 a 300 cada pareja y nunca un empate (si va igualada se juega otra vez y vale la que decide). La ganadora llega a 300, salvo que la partida acabe por tiempo: entonces gana con menos.
     «Por tiempo» no viaja en el sobre ni en la marca (dos envíos con los mismos tantos nunca discrepan por eso): se deduce, ganadora por debajo de 300.
     Un P| solo se lee diciendo que el campeonato es de parejas, y un J| solo en el SP: así nunca se mezclan. «No se ha jugado» vale en los dos. */
  const CANONICO_P = /^P\|(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/, TOPE_PARTIDA = 300;
  // PROVISIONAL (aprobado como provisional): si una partida acaba por tiempo y la ganadora no llega a este número de tantos, el panel avisa a la mesa de control para que mire el acta.
  // Es solo un aviso, nunca bloquea ni cambia lo que se acepta. Es el único sitio donde vive este valor.
  const AVISO_TIEMPO_BAJO = 250;
  const TEXTO_TANTOS_PARTIDA = 'Resultado incorrecto. Cada pareja puede tener de 0 a 300 tantos y no hay empates: si va igualada se juega otra vez, y vale el resultado de la partida que decide.';   // un solo texto, para la pantalla y para el panel
  const tantosPartidaValen = (izq, dcha) => Number.isInteger(izq) && Number.isInteger(dcha) && izq >= 0 && dcha >= 0 && izq <= TOPE_PARTIDA && dcha <= TOPE_PARTIDA && izq !== dcha;
  const resultadoPartida = (izq, dcha) => (tantosPartidaValen(izq, dcha) ? `P|${izq}-${dcha}` : null);
  function leerResultado(texto, tipo) {
    if (texto === NO_JUGADA) return { noJugada: true };
    if (tipo === 'parejas') {
      const p = typeof texto === 'string' ? CANONICO_P.exec(texto) : null, a = p && +p[1], b = p && +p[2];
      return p && tantosPartidaValen(a, b) ? { tantos: [a, b], gana: a > b ? 0 : 1, porTiempo: Math.max(a, b) < TOPE_PARTIDA } : null;
    }
    const m = CANONICO.exec(texto || '');
    return m && tantosValen(m[1], +m[2], +m[3]) ? { partidas: m[1].split('-').map(Number), tantos: [+m[2], +m[3]] } : null;
  }

  // K_env: la clave aleatoria del campeonato (los 32 bytes de envios.json). No se deriva de nada.
  async function claves(kEnv) {
    if (!(kEnv instanceof Uint8Array) || kEnv.length !== 32) throw new Error('K_env son 32 bytes');
    return { hmac: await sutil.importKey('raw', kEnv, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), aes: await sutil.importKey('raw', kEnv, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  // Lee y valida datos/<id>/envios.json con la función `leer` de la web (ya lo descifra con la clave de la web). Los 32 bytes de K_env, o null si no hay archivo o no vale.
  async function claveEnvios(leer, ruta) {
    try {
      const f = await leer(ruta, true);
      if (!f || typeof f !== 'object' || Array.isArray(f) || f.version !== 1 || typeof f.k_env !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(f.k_env)) return null;
      return deB64(f.k_env.replace(/-/g, '+').replace(/_/g, '/') + '=');   // 43 caracteres base64url son siempre 32 bytes
    } catch (e) { return null; }
  }
  const marca = async (k, t, j, grupo, mesa, res) => aB64url(new Uint8Array(await sutil.sign('HMAC', k.hmac, enc.encode(`m|${t}|${j}|${grupo}|${mesa}|${res}`))).slice(0, 16));
  // El texto se rellena con espacios hasta 32 bytes antes de cifrar: así todos los sobres miden igual y no se nota por el tamaño si es un resultado o «no se ha jugado». abrir() quita el relleno (y abre también los de antes, sin relleno).
  const RELLENO = 32;
  async function sobre(k, t, j, grupo, mesa, sello, res) {
    const iv = raiz.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await sutil.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${t}|${j}|${grupo}|${mesa}|${sello}`) }, k.aes, enc.encode(res.padEnd(RELLENO, ' '))));
    return { v: 1, iv: aB64(iv), ct: aB64(ct) };
  }
  // El resultado de un sobre, o null si no es de esta clave o no cuadra con su marca (la web descarta lo que no descifre o cuya marca no recalcule).
  async function abrir(k, s, marcaDada, t, j, grupo, mesa, sello, tipo) {
    try {
      const res = new TextDecoder('utf-8', { fatal: true }).decode(await sutil.decrypt({ name: 'AES-GCM', iv: deB64(s.iv), additionalData: enc.encode(`${t}|${j}|${grupo}|${mesa}|${sello}`) }, k.aes, deB64(s.ct))).replace(/ +$/, '');
      return leerResultado(res, tipo) && (await marca(k, t, j, grupo, mesa, res)) === marcaDada ? res : null;
    } catch (e) { return null; }
  }

  // La clave de entrada de unas cuatro cifras en un campeonato (k: lo que da `claves`). La misma que calcula el panel para subirla al Worker.
  async function clave4(k, t, cuatro) {
    if (typeof cuatro !== 'string' || !/^\d{4}$/.test(cuatro)) throw new Error('Son cuatro cifras');
    return aB64url(new Uint8Array(await sutil.sign('HMAC', k.hmac, enc.encode(`l|${t}|${cuatro}`))).slice(0, 16));
  }

  const Envios = { NO_JUGADA, AVISO_TIEMPO_BAJO, TEXTO_TANTOS, TEXTO_TANTOS_PARTIDA, normalizar4, cuatroCifras, clave4, resultado, resultadoPartida, leerResultado, claves, claveEnvios, marca, sobre, abrir };
  if (typeof module !== 'undefined' && module.exports) module.exports = Envios; else raiz.Envios = Envios;
  if (!raiz.document) return;

  /* =====================================================================
     LA PANTALLA
     ===================================================================== */
  const ID = /^[a-z0-9][a-z0-9-]{2,59}$/;
  const T = {
    licenciaMala: 'No encuentro esas cuatro cifras en este campeonato. Revísalas. Si sigue sin funcionar, o no tienes licencia, envía tu compañero o la otra pareja, o pregunta en la mesa de control.',
    yaEnviado: 'Ya has enviado el resultado y no se puede cambiar. Tu compañero o la otra pareja pueden enviar el resultado correcto antes de que acabe la jornada.',
    pausa: 'La entrada con la licencia está en pausa. Avisa a la mesa de control.',
    red: 'Ahora mismo no se puede enviar desde aquí. La web sigue funcionando. Avisa a la Mesa de Control Informático y dale el resultado, o prueba otra vez dentro de un rato.',
    intentos: 'Demasiados intentos. Espera un rato y prueba otra vez.',
    tantos: TEXTO_TANTOS,
    cuatro: 'Escribe las 4 últimas cifras de tu licencia (solo cifras, exactamente cuatro).',
    limite: 'Has enviado demasiadas veces hoy con esta licencia. Dale el resultado a la Mesa de Control Informático.',
    marco: 'Esta página no se puede abrir dentro de otra. Ábrela directamente desde el enlace de la mesa de control.',
    jornada: 'La jornada de este campeonato no está bien publicada. Dale el resultado a la Mesa de Control Informático.',
    // Lo que ve quien envía algo que no coincide con lo de otro jugador de su mesa (de su pareja o de la rival). No dice quién ni qué envió: el servidor no se lo da.
    noCoincide: 'Tu resultado no coincide con el de otro jugador de esta mesa. Avisad a la Mesa de Control Informático para resolverlo.',
    sinAbrir: (j) => `La mesa de control todavía no ha abierto los envíos de la jornada ${j}. Vuelve más tarde, o dale el resultado a la Mesa de Control Informático.`,
  };

  // Campeonatos de parejas (una sola partida por encuentro): siempre «partida», nunca «jornada» ni «ronda». TIEMPO no cierra nada: los envíos los cierra la mesa de control cuando decide.
  const TP = {
    Unidad: 'Partida',
    yaEnviado: (j) => `Ya has enviado el resultado y no se puede cambiar. Tu compañero o la otra pareja pueden enviar el resultado correcto mientras la mesa de control no cierre los envíos de la partida ${j}.`,
    sinAbrir: (j) => `La mesa de control todavía no ha abierto los envíos de la partida ${j}. Vuelve más tarde, o entrega el acta a la mesa de control.`,
    cerrada: (j) => `Los envíos de la partida ${j} están cerrados. Si algo no está bien, entrega el acta a la mesa de control.`,
    tarde: (j) => `Los envíos de la partida ${j} están cerrados y este resultado no ha entrado. Entrega el acta a la mesa de control.`,
    noAbierta: (j) => `Los envíos de la partida ${j} no están abiertos: este resultado no ha entrado. Entrega el acta a la mesa de control.`,
    sinEmparejar: (j) => `La mesa de control todavía no ha publicado los emparejamientos de la partida ${j}. Cuando los publique, podrás enviar aquí el resultado de tu mesa.`,
    sinMesa: (j) => `Tu licencia es correcta, pero no estás en ninguna mesa de la partida ${j}. Avisa a la Mesa de Control Informático.`,
    provisional: 'Los emparejamientos de esta partida todavía no están fijados y pueden cambiar.',
    espera: 'Cuando la mesa de control publique la siguiente partida, aparecerá aquí.',
    cifras: 'Escribe los tantos de las dos parejas (solo cifras).',
    pedirTiempo: 'Ninguna pareja ha llegado a 300. Si la partida ha terminado por tiempo, marca la casilla; si no, revisa los tantos.',
  };
  // El SP, con los textos de siempre.
  const TS = {
    Unidad: 'Jornada', yaEnviado: () => T.yaEnviado, sinAbrir: T.sinAbrir,
    cerrada: () => 'La Mesa de Control Informático ha cerrado esta jornada y ya no se puede cambiar nada desde aquí. Si algo no está bien, díselo.',
    tarde: () => 'La mesa de control ha cerrado la jornada: este envío no ha entrado.', noAbierta: () => 'La jornada no está abierta: este envío no ha entrado.',
    sinEmparejar: (j) => `La mesa de control todavía no ha publicado los emparejamientos de la jornada ${j}. Cuando los publique, podrás enviar aquí el resultado de tu mesa.`,
    sinMesa: (j) => `Tu licencia es correcta, pero no estás en ninguna mesa de la jornada ${j}. Avisa a la Mesa de Control Informático.`,
    provisional: 'Los emparejamientos de esta jornada todavía no están fijados y pueden cambiar.',
  };
  // Mientras la pantalla espera (parejas), mira de vez en cuando lo ya publicado (un archivo estático: nunca el intermediario, que tiene tope por red). Un solo reloj en toda la página.
  let vigila = null;
  const ESPERA_MS = () => 20000 + Math.floor(Math.random() * 10000);   // de 20 a 30 s, con azar: ni cien móviles a la vez ni un tope por red

  // La única petición al intermediario de todo el lado del jugador. Sin conexión o sin respuesta en 15 s: status 0.
  async function pedir(t, ruta, cuerpo) {
    const ctl = new AbortController(), reloj = setTimeout(() => ctl.abort(), 15000);
    try {
      const base = raiz.document.querySelector('meta[name=intermediario]').content;
      const r = await fetch(`${base}/v1/t/${t}/${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctl.signal });
      let json = null; try { json = await r.json(); } catch (e) { /* sin cuerpo */ }
      return { status: r.status, json };
    } catch (e) { return { status: 0, json: null }; } finally { clearTimeout(reloj); }
  }
  Envios.pedir = pedir;

  async function pantalla(det) {
    const { el, poner, instante } = raiz.TuMesa, $ = (s) => raiz.document.querySelector(s);
    raiz.clearTimeout(vigila);
    const qs = new URLSearchParams(raiz.location.search), t = qs.get('t'), app = $('#app');
    const aviso = (txt, clase) => poner(app, el('p', { class: clase || 'aviso alerta', role: 'status' }, txt));
    if (raiz.top !== raiz.self) return aviso(T.marco);   // dentro de otra página (clickjacking): ni formulario ni nada que enviar
    if (!ID.test(t || '')) return aviso('Falta el campeonato. Pide a la mesa de control el enlace de esta página.');

    let a;
    try { a = await det.leer(`${det.base}/${t}/actual.json`, true); } catch (e) {
      return aviso(/ 404$/.test(e.message) ? 'Este campeonato no está en la web.' : 'No se ha podido abrir el campeonato. Comprueba la conexión y prueba otra vez dentro de un minuto.');
    }
    if (!a.torneo || !raiz.TuMesa.TIPOS_CON_ENVIOS.includes(a.torneo.tipo)) return aviso('Este campeonato todavía no recibe resultados desde aquí. Dale el resultado a la Mesa de Control Informático.');
    if (a.torneo.tipo === 'equipos') return raiz.EquiposEnvio.pantalla({ det, a, t });   // siete mesas por encuentro: tiene su propia pantalla
    const j = a.jornada && a.jornada.numero;   // va a la ruta del intermediario: solo un entero de 1 a 99
    if (!Number.isInteger(j) || j < 1 || j > 99) return aviso(T.jornada);
    const parejas = a.torneo.tipo === 'parejas', tipo = parejas ? 'parejas' : undefined, X = parejas ? TP : TS;   // parejas: una sola partida por encuentro; si no, el SP de siempre
    const partidas = a.emparejamientos || [], porId = new Map((a.participantes || []).map((p) => [p.id, p]));
    const firma = (x) => `${x.jornada && x.jornada.numero}|${(x.emparejamientos || []).length}|${x.jornada && x.jornada.sin_sortear}`;
    // Esperar a que la mesa publique (parejas): cada 20-30 s se mira actual.json (y envios.json si aún no existe); si algo cambió, la pantalla se rehace entera.
    function esperarCambio(conClave) {
      raiz.clearTimeout(vigila);
      if (!parejas) return;
      vigila = raiz.setTimeout(async () => {
        try {
          const n = await det.leer(`${det.base}/${t}/actual.json`, true);
          if (firma(n) !== firma(a) || (conClave && await claveEnvios(det.leer, `${det.base}/${t}/envios.json`))) return pantalla(det).catch(() => {});
        } catch (e) { /* sin red: se vuelve a mirar */ }
        esperarCambio(conClave);
      }, ESPERA_MS());
    }
    const cab = $('#cab-resultado');
    poner(cab, el('p', { class: 'linea' }, `${a.torneo.nombre} · ${X.Unidad} ${j}`),
      el('p', { class: 'linea' }, el('a', { href: 'torneo.html?t=' + t + (det.base !== 'datos' ? '&d=' + det.base : '') }, 'Ver el campeonato')));

    if (!partidas.length || a.jornada.sin_sortear) {
      esperarCambio(false);
      return aviso(X.sinEmparejar(j));
    }
    const aviso0 = a.jornada.emparejamiento === 'provisional' ? el('p', { class: 'nota' }, X.provisional) : null;
    const kEnv = await claveEnvios(det.leer, `${det.base}/${t}/envios.json`);   // la clave aleatoria del campeonato; sin ella, nada se envía
    if (!kEnv) { esperarCambio(true); return aviso(X.sinAbrir(j)); }
    const K = await claves(kEnv);
    let acceso = null;                                   // { cuatro, clave, sello? }: lo que se manda al intermediario

    /* ---- lo único que se guarda en el móvil: las 4 cifras y, si hubo que elegir, el sello de la persona elegida (nunca el nombre ni ningún resultado) ---- */
    const LS = 'tumesa.licencia.' + t, SELLO = /^[A-Za-z0-9_-]{22}$/, VALE_MS = 24 * 3600 * 1000;
    // Lo guardado lleva la fecha en que se tecleó («f», en milisegundos): al leerlo, si tiene más de 24 horas (o la fecha no es creíble) se borra solo.
    function leerGuardado() {
      try {
        const o = JSON.parse(raiz.localStorage.getItem(LS));
        const claves = o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o) : [];
        if (!claves.length || claves.some((k) => k !== 'c' && k !== 'p' && k !== 'f') || typeof o.c !== 'string' || !/^\d{4}$/.test(o.c)) return null;
        if (o.p !== undefined && !(typeof o.p === 'string' && SELLO.test(o.p))) return null;
        if (!Number.isInteger(o.f)) return null;
        return o;
      } catch (e) { return null; }
    }
    function guardado() {
      const o = leerGuardado(), ahora = Date.now();
      if (!o || o.f > ahora + 60000 || ahora - o.f > VALE_MS) { olvidar(); return null; }
      return o;
    }
    // La fecha es la de cuando se tecleó: entrar con lo guardado no la renueva (a las 24 horas, otra vez a teclear).
    function guardar() {
      try {
        const antes = leerGuardado(), f = antes && antes.c === acceso.cuatro ? antes.f : Date.now();
        raiz.localStorage.setItem(LS, JSON.stringify(acceso.sello ? { c: acceso.cuatro, p: acceso.sello, f } : { c: acceso.cuatro, f }));
      } catch (e) { /* sin almacenamiento: se pide cada vez */ }
    }
    function olvidar() { try { raiz.localStorage.removeItem(LS); } catch (e) { /* nada que borrar */ } }

    /* ---- red ---- */
    const llamar = (ruta, cuerpo) => pedir(t, `j/${j}/${ruta}`, cuerpo);
    // El texto de un fallo que no es del envío en sí. Todos los fallos de la licencia dicen lo mismo.
    function textoFallo(r) {
      const e = r.json && r.json.error;
      if (r.status === 401) return T.licenciaMala;
      if (r.status === 503 && e === 'entrada_en_pausa') return T.pausa;
      if (r.status === 429) return e === 'limite_diario' ? T.limite : T.intentos;
      return T.red;
    }

    /* ---- pantalla 1: la licencia (cuatro últimas cifras) ---- */
    function pedirLicencia(mensaje) {
      acceso = null; olvidar();                           // «No soy yo» (o unas cifras que ya no valen): se olvida lo guardado
      const campo = el('input', { id: 'licencia', type: 'text', class: 'campo-codigo', maxlength: '12', inputmode: 'numeric', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-describedby': 'ayuda-licencia', required: true });
      const msg = el('p', { id: 'licencia-msg', class: 'nota', role: 'status', 'aria-live': 'polite' });
      const boton = el('button', { type: 'submit', class: 'boton' }, 'Entrar');
      const form = el('form', { id: 'form-licencia', novalidate: true },
        el('label', { for: 'licencia' }, 'Licencia de la FVD Jaume I'),
        el('p', { id: 'ayuda-licencia', class: 'nota' }, 'las 4 últimas cifras'),
        campo, el('div', { class: 'acciones' }, boton), msg);
      if (mensaje) { msg.className = 'nota caja'; msg.textContent = mensaje; }
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const c = normalizar4(campo.value);
        if (!c) { msg.className = 'nota caja'; msg.textContent = T.cuatro; campo.select(); return; }   // nada sale del navegador
        boton.disabled = true; msg.className = 'nota'; msg.textContent = 'Comprobando…';
        acceso = { cuatro: c, clave: await clave4(K, t, c), sello: null };
        const ok = await cargar();
        if (ok !== true) { acceso = null; msg.className = 'nota caja'; msg.textContent = ok; boton.disabled = false; campo.select(); }
      });
      poner(app, el('section', { class: 'envio-bloque' }, el('h2', null, 'Entra'), form));
      campo.focus();
    }

    // Varias personas comparten esas cuatro cifras: se elige quién eres. Solo se ve el nombre, la pareja y la mesa de cada una; los nombres salen de los datos del campeonato, no del servidor.
    function nombreDe(pareja, puesto) {
      const p = porId.get(pareja) || {}, k = 'j' + puesto + '_';
      return [p[k + 'nombre'], p[k + 'apellido1']].filter(Boolean).join(' ') || `Jugador ${puesto}`;
    }
    function elegirPersona(lista) {
      const botones = lista.map((x) => el('li', null, el('button', { type: 'button', class: 'boton sec quien', onclick: async () => {
        acceso.sello = x.sello;
        const ok = await cargar();
        if (ok !== true) pedirLicencia(ok);
      } }, `${nombreDe(x.pareja, x.puesto)} · Pareja ${x.pareja}${x.mesa ? ' · Mesa ' + x.mesa : ''}`)));
      poner(app, el('section', { class: 'envio-bloque', 'aria-labelledby': 't-quien' }, el('h2', { id: 't-quien' }, '¿Quién eres?'), el('ul', { class: 'lista-quien' }, botones),
        el('p', { class: 'nota' }, el('button', { type: 'button', class: 'enlace-chico', onclick: () => pedirLicencia() }, 'No soy yo'))));
    }

    /* ---- pantalla 2: mi partida, mi envío y el formulario ---- */
    // «Pareja 5 · Apellido-Apellido»: el número es el id de la pareja en los datos del campeonato
    const nombres = (ids) => ids.map((id) => { const c = (porId.get(id) || {}).corto; return c ? `Pareja ${id} · ${c}` : 'Pareja ' + id; }).join(' y ');
    const dosPartes = (n, m) => `tu pareja ${n}, la otra pareja ${m}`;
    function textoEstado(e) {
      const motivo = typeof e.motivo === 'string' && e.motivo && !['falta_pareja', 'misma_pareja', 'delegado', 'discrepancia', 'lista_cambiada', 'suplantado'].includes(e.motivo) ? e.motivo : null;
      const dice = motivo ? ` La Mesa de Control Informático dice: «${motivo}».` : '';
      if (e.estado === 'aceptado') return ['Aceptado', 'La mesa de control ha aceptado este resultado.'];
      if (e.estado === 'provisional') return ['Provisional', 'Coincide con otro envío de esta mesa. La mesa de control todavía tiene que confirmarlo.'];
      if (e.estado === 'descartado') return ['Descartado', e.motivo === 'lista_cambiada' ? 'La lista de mesas ha cambiado y este envío ya no vale. Si sigues en esta mesa, envíalo otra vez.'
        : e.motivo === 'suplantado' ? 'La mesa de control ha descartado este envío porque alguien lo mandó en tu nombre. Si sigues en esta mesa, envía tú el resultado.' : 'La mesa de control ha descartado este envío.' + dice];
      if (e.estado === 'revision') {
        if (e.motivo === 'discrepancia') return ['Enviado', T.noCoincide, true];
        if (e.motivo === 'delegado') return ['Enviado', 'Recibido. La mesa de control tiene que comprobarlo antes de darlo por bueno.'];
        if (e.motivo === 'falta_pareja' || e.motivo === 'misma_pareja') return ['Enviado', 'Recibido. Falta que alguien de la otra pareja envíe su resultado.'];
        // «En revisión» solo cuando alguien de la mesa de control lo está mirando de verdad (ha dejado una nota); si no, «Enviado»: el servidor no sabe si lo ha visto alguien.
        return motivo ? ['En revisión', 'La mesa de control lo está revisando.' + dice] : ['Enviado', 'Recibido. La mesa de control todavía no lo ha mirado.'];
      }
      return ['Sin estado', 'No se sabe en qué estado está. Pregunta a la Mesa de Control Informático.'];
    }

    // Pide a /yo lo mío y lo pinta. Devuelve true, o el texto del fallo (lo pinta quien llama).
    async function cargar(antes) {
      const r = await llamar('yo', { clave: acceso.clave, ...(acceso.sello ? { sello: acceso.sello } : {}) });
      if (r.status === 401) olvidar();                                  // esas cifras (o esa persona) ya no valen en este campeonato
      if (r.status !== 200 || !r.json || typeof r.json !== 'object' || Array.isArray(r.json)) return textoFallo(r.status === 200 ? { status: 0 } : r);
      if (r.json.eleccion !== undefined) {
        const l = r.json.eleccion;
        if (!Array.isArray(l) || !l.length || l.length > 20 || !l.every((x) => x && typeof x.sello === 'string' && Number.isInteger(x.pareja) && (x.puesto === 1 || x.puesto === 2))) return T.red;
        elegirPersona(l); return true;
      }
      guardar();                                                        // entró: la próxima vez no hace falta teclearlas
      try { await pintar(r.json, antes); } catch (err) { return T.red; }   // un Worker que devuelve algo que no se puede pintar: el aviso de siempre, nunca un «Comprobando…» eterno
      return true;
    }
    function pintarFallo(txt) { poner(app, el('p', { class: 'aviso alerta', role: 'status' }, txt), botones()); }
    function botones() {
      return el('div', { class: 'acciones' },
        el('button', { type: 'button', class: 'boton sec', onclick: () => cargar().then((ok) => { if (ok !== true) pintarFallo(ok); }) }, 'Actualizar'),
        el('button', { type: 'button', class: 'enlace-chico', onclick: () => pedirLicencia() }, 'No soy yo'));
    }

    let reintentado = false;   // parejas: si los envíos aún no están abiertos, un único reintento solo
    async function pintar(info, antes) {
      raiz.clearTimeout(vigila);
      const hecho = [antes ? el('p', { class: 'aviso', role: 'status' }, antes) : null, aviso0];
      const fin = (...kids) => poner(app, hecho, kids, botones());
      if (info.jornada === 'sin_abrir') {
        if (parejas && !reintentado) { reintentado = true; vigila = raiz.setTimeout(() => cargar().then((ok) => { if (ok !== true) pintarFallo(ok); }).catch(() => {}), ESPERA_MS()); }
        return fin(el('p', { class: 'aviso alerta' }, X.sinAbrir(j)));
      }
      if (info.mesa != null && !(typeof info.mesa === 'string' && typeof info.grupo === 'string' && typeof info.sello === 'string' && (info.lado === 'i' || info.lado === 'd'))) throw new Error('respuesta rara');
      if (!info.mesa) return fin(el('p', { class: 'aviso alerta' }, X.sinMesa(j)));
      // El número de mesa del intermediario: en parejas el global (la B sigue la numeración de la A); en el SP, el del grupo.
      const m = partidas.find((x) => x.grupo === info.grupo && String(parejas ? x.mesa : x.mesa_grupo != null ? x.mesa_grupo : x.mesa) === info.mesa);
      if (!m) return fin(el('p', { class: 'aviso alerta' }, `Tu mesa (grupo ${info.grupo}, mesa ${info.mesa}) no sale en los emparejamientos publicados. Avisa a la Mesa de Control Informático.`));
      const mios = info.lado === 'i' ? m.izq : m.dcha, otros = info.lado === 'i' ? m.dcha : m.izq;
      const tarjeta = el('section', { class: 'envio-bloque', 'aria-labelledby': 't-mesa' },
        el('h2', { id: 't-mesa' }, 'Encuentro'),
        el('dl', { class: 'envio-datos' },
          el('dt', null, X.Unidad), el('dd', null, String(j)),
          el('dt', null, 'Grupo y mesa'), el('dd', null, `${info.grupo}, mesa ${info.mesa}`),
          el('dt', null, 'Tu pareja'), el('dd', null, nombres(mios)),
          el('dt', null, 'Contra'), el('dd', null, nombres(otros))));
      const e = info.envio;
      let actual = null;
      const bloques = [tarjeta];
      if (e) {
        const res = await abrir(K, e.sobre, e.marca, t, j, info.grupo, info.mesa, info.sello, tipo);
        const lec = res && leerResultado(res, tipo);
        actual = lec;
        const [etq, txt, alerta] = textoEstado(e);
        const yo = info.lado === 'i' ? 0 : 1;
        bloques.push(el('section', { class: 'envio-bloque', 'aria-labelledby': 't-envio' },
          el('h2', { id: 't-envio' }, 'Lo que has enviado'),
          lec && lec.noJugada ? el('p', { class: 'envio-res' }, 'No se ha jugado.')
            : lec && parejas ? el('p', { class: 'envio-res' }, `Tantos: ${dosPartes(lec.tantos[yo], lec.tantos[1 - yo])}.`, lec.porTiempo ? ' La partida terminó por tiempo.' : null)
            : lec ? el('p', { class: 'envio-res' }, `Partidas: ${dosPartes(lec.partidas[yo], lec.partidas[1 - yo])}.`, el('br'), `Tantos: ${dosPartes(lec.tantos[yo], lec.tantos[1 - yo])}.`)
            : el('p', { class: 'nota' }, 'No se puede leer lo que enviaste desde este navegador. Puedes enviarlo otra vez.'),
          el('p', alerta ? { class: 'aviso alerta', role: 'status' } : null, el('span', { class: 'etq' + (e.estado === 'descartado' || alerta ? ' alerta' : '') }, etq), ' ', txt),
          Number.isFinite(e.hora) && e.hora >= 0 && e.hora < 8.64e15 ? el('p', { class: 'nota' }, `Enviado el ${instante(new Date(e.hora).toISOString())}.`) : null));
      } else if (m.estado === 'nd') {
        return fin(tarjeta, el('p', { class: 'aviso' }, 'La Mesa de Control Informático ha marcado este encuentro como no jugado. Si no es así, díselo.'));
      } else if (m.estado !== 'pendiente') {
        return fin(tarjeta, el('p', { class: 'aviso' }, 'Este encuentro ya tiene resultado en la web. Si no es correcto, díselo a la Mesa de Control Informático.'));
      }
      if (info.jornada === 'cerrada') {
        esperarCambio(false);   // parejas: al publicarse la siguiente partida, la pantalla pasa sola a ella
        return fin(...bloques, el('p', { class: 'aviso' }, X.cerrada(j)), parejas ? el('p', { class: 'nota' }, TP.espera) : null);
      }
      // Quien ya envió no corrige (salvo si la lista de mesas cambió y el servidor descartó su envío): su compañero o la otra pareja pueden enviar hasta que acabe la jornada.
      if (e && !(e.estado === 'descartado' && (e.motivo === 'lista_cambiada' || e.motivo === 'suplantado'))) return fin(...bloques, el('p', { class: 'aviso', role: 'status' }, X.yaEnviado(j)));
      bloques.push(parejas ? formularioPartida(info, e, actual) : formulario(info, e, actual));
      fin(...bloques);
    }

    // Parejas: una sola partida. Dos números (a favor y en contra, de 0 a 300, sin empate) y, si la ganadora no llega a 300, la casilla «por tiempo». «Por tiempo» no viaja: se deduce de los tantos.
    function formularioPartida(info, e, actual) {
      const yo = info.lado === 'i' ? 0 : 1;
      const num = (id) => el('input', { id, type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '3', autocomplete: 'off', class: 'campo-tantos', required: true });
      const tmio = num('tantos-mios'), totro = num('tantos-otros');
      const cuantos = el('div', { class: 'tantos' },
        el('div', null, el('label', { for: 'tantos-mios' }, 'Tantos a favor'), tmio),
        el('div', null, el('label', { for: 'tantos-otros' }, 'Tantos en contra'), totro));
      if (actual && !actual.noJugada && actual.tantos) { tmio.value = String(actual.tantos[yo]); totro.value = String(actual.tantos[1 - yo]); }
      const porTiempo = el('input', { type: 'checkbox', id: 'por-tiempo' });
      const cajaTiempo = el('p', { class: 'opcion-chica', hidden: true }, porTiempo, el('label', { for: 'por-tiempo' }, 'La partida ha terminado por tiempo: la pareja ganadora no ha llegado a 300.'));
      const msg = el('p', { class: 'nota', role: 'status', 'aria-live': 'polite' });
      const boton = el('button', { type: 'submit', class: 'boton' }, 'Enviar resultado');
      const delegado = el('input', { type: 'checkbox', id: 'delegado' });
      const cajaDelegado = el('p', { class: 'opcion-chica' }, delegado, el('label', { for: 'delegado' }, 'La otra pareja no puede enviar y me ha pedido que lo envíe yo.'));
      const form = el('form', { id: 'form-envio', novalidate: true },
        el('fieldset', null, el('legend', null, 'Tantos de la partida'), cuantos, el('p', { class: 'nota' }, 'De 0 a 300 tantos cada pareja. No hay empates: si va igualada se juega otra vez y vale la partida que decide.'), cajaTiempo),
        cajaDelegado,
        el('div', { class: 'acciones' }, boton), msg);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const vale = (c) => /^\d{1,4}$/.test(c.value.trim()), aviso1 = (txt) => { msg.className = 'nota caja'; msg.textContent = txt; };
        if (!vale(tmio) || !vale(totro)) return aviso1(TP.cifras);
        const [xm, xo] = [+tmio.value.trim(), +totro.value.trim()];
        const res = yo === 0 ? resultadoPartida(xm, xo) : resultadoPartida(xo, xm);
        if (!res) return aviso1(TEXTO_TANTOS_PARTIDA);
        cajaTiempo.hidden = Math.max(xm, xo) >= 300;
        if (cajaTiempo.hidden) porTiempo.checked = false; else if (!porTiempo.checked) return aviso1(TP.pedirTiempo);
        await mandar(info, e, res, delegado, boton, msg);
      });
      return el('section', { class: 'envio-bloque', 'aria-labelledby': 't-form' }, el('h2', { id: 't-form' }, 'Enviar el resultado'), form);
    }

    // El envío en sí, igual para el SP y para parejas: lo manda y, si algo cambió, lo vuelve a leer y lo explica.
    async function mandar(info, e, res, delegado, boton, msg) {
      boton.disabled = true; msg.className = 'nota'; msg.textContent = 'Enviando…';
      const r = await llamar('envio', { clave: acceso.clave, ...(acceso.sello ? { sello: acceso.sello } : {}), ...(delegado.checked ? { delegado: true } : {}), grupo: info.grupo, mesa: info.mesa, version: e ? e.version : 0, sobre: await sobre(K, t, j, info.grupo, info.mesa, info.sello, res), marca: await marca(K, t, j, info.grupo, info.mesa, res) });
      if (r.status === 200) { const ok = await cargar('Enviado.'); if (ok !== true) pintarFallo('Enviado, pero no se ha podido volver a leer. ' + ok); return; }
      const err = r.json && r.json.error;
      if (r.status === 409 && err === 'elegir_persona') { const ok = await cargar(); if (ok !== true) pedirLicencia(ok); return; }
      if (r.status === 409 || r.status === 403) {   // algo cambió: se vuelve a leer y se explica
        if (err === 'ya_enviado') { const ok = await cargar(X.yaEnviado(j)); if (ok !== true) pintarFallo(ok); return; }
        const txt = err === 'version_vieja' ? 'Tu envío había cambiado desde otro sitio. Mira lo que hay ahora y, si quieres cambiarlo, vuelve a enviarlo.'
          : err === 'jornada_cerrada' ? X.tarde(j) : err === 'jornada_no_abierta' ? X.noAbierta(j) : 'Tu mesa ha cambiado: este envío no ha entrado.';
        const ok = await cargar(txt); if (ok !== true) pintarFallo(ok); return;
      }
      if (r.status === 401) { pedirLicencia(T.licenciaMala); return; }
      boton.disabled = false; msg.className = 'nota caja'; msg.textContent = textoFallo(r);
    }

    function formulario(info, e, actual) {
      const yo = info.lado === 'i' ? 0 : 1;
      const radios = [['2-0', 'Ganamos 2 a 0'], ['2-1', 'Ganamos 2 a 1'], ['1-2', 'Perdimos 1 a 2'], ['0-2', 'Perdimos 0 a 2']].map(([v, txt], i) => {   // «No se ha jugado» ya no se ofrece aquí; un envío antiguo así se sigue leyendo y mostrando
        const r = el('input', { type: 'radio', name: 'partidas', id: 'p' + i, value: v });
        if (actual && !actual.noJugada && actual.partidas[yo] + '-' + actual.partidas[1 - yo] === v) r.checked = true;
        return el('label', { class: 'opcion', for: 'p' + i }, r, el('span', null, txt));
      });
      const num = (id) => el('input', { id, type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '4', autocomplete: 'off', class: 'campo-tantos', required: true });
      const tmio = num('tantos-mios'), totro = num('tantos-otros');
      const cuantos = el('div', { class: 'tantos' },
        el('div', null, el('label', { for: 'tantos-mios' }, 'Tantos a favor'), tmio),
        el('div', null, el('label', { for: 'tantos-otros' }, 'Tantos en contra'), totro));
      if (actual && !actual.noJugada) { tmio.value = String(actual.tantos[yo]); totro.value = String(actual.tantos[1 - yo]); }
      const msg = el('p', { class: 'nota', role: 'status', 'aria-live': 'polite' });
      const boton = el('button', { type: 'submit', class: 'boton' }, 'Enviar resultado');
      const delegado = el('input', { type: 'checkbox', id: 'delegado' });
      const cajaDelegado = el('p', { class: 'opcion-chica' }, delegado, el('label', { for: 'delegado' }, 'La otra pareja no puede enviar y me ha pedido que lo envíe yo.'));
      const form = el('form', { id: 'form-envio', novalidate: true },
        el('fieldset', null, el('legend', null, '¿Cómo ha acabado el encuentro?'), radios),
        cuantos, cajaDelegado,
        el('div', { class: 'acciones' }, boton), msg);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const p = form.querySelector('input[name=partidas]:checked'), vale = (c) => /^\d{1,4}$/.test(c.value.trim());
        if (!p || !vale(tmio) || !vale(totro)) { msg.className = 'nota caja'; msg.textContent = 'Marca cómo ha acabado el encuentro. Escribe los tantos de las dos parejas (solo cifras).'; return; }
        const [pm, po] = p.value.split('-').map(Number), [xm, xo] = [+tmio.value.trim(), +totro.value.trim()];
        const res = yo === 0 ? resultado(`${pm}-${po}`, xm, xo) : resultado(`${po}-${pm}`, xo, xm);
        if (!res) { msg.className = 'nota caja'; msg.textContent = T.tantos; return; }
        await mandar(info, e, res, delegado, boton, msg);
      });
      return el('section', { class: 'envio-bloque', 'aria-labelledby': 't-form' }, el('h2', { id: 't-form' }, 'Enviar el resultado'), form);
    }

    // Con las cifras guardadas se entra solo; si ya no valen, se vuelve a pedir. Un fallo de conexión no borra nada: se puede actualizar.
    const g = guardado();
    if (!g) return pedirLicencia();
    acceso = { cuatro: g.c, clave: await clave4(K, t, g.c), sello: g.p || null };
    const ok = await cargar();
    if (ok !== true) { if (acceso && guardado()) pintarFallo(ok); else pedirLicencia(ok); }
  }

  raiz.document.addEventListener('resultado-listo', (ev) => {
    pantalla(ev.detail).catch(() => { const app = raiz.document.querySelector('#app'); if (app) raiz.TuMesa.poner(app, raiz.TuMesa.el('p', { class: 'aviso alerta', role: 'status' }, T.red)); });
  });
})(typeof window !== 'undefined' ? window : globalThis);
