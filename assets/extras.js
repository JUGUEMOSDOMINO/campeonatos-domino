/* Páginas sueltas con contraseña: retos.html, ejemplos-libro.html y federacion-jaume-i.html. Son cáscaras: su contenido va cifrado (assets/cifra.js) en
   datos/extra-<página>.json y la web lo pinta tras pedir la contraseña (assets/web.js). Sin ese archivo dicen que se está preparando.
   Formato (antes de cifrar): { tipo: 'extra', pagina, html } para ejemplos-libro y federacion-jaume-i; { tipo: 'extra', pagina: 'retos', anexos: [...] } para retos;
   la federación puede llevar además videos y logos (más abajo);
   { tipo: 'extra', pagina: 'jugar', estrategia } para el juego: el formato de la estrategia está en assets/domino-motor.js, que es quien la comprueba.
   El HTML pasa por limpiar(): lista cerrada de etiquetas y atributos, sin scripts, estilos, on* ni enlaces a otras webs, y se pinta con createElement, nunca como HTML.
   Lo usan la web (al pintar) y la mesa (publicar.html: valida, cifra en el navegador y sube; nunca en claro). */
(function (raiz) {
  'use strict';
  const PAGINAS = { retos: 'Ejemplos y jugadas del libro (retos.html)', 'ejemplos-libro': 'Casos prácticos de la normativa (ejemplos-libro.html)', 'federacion-jaume-i': 'Federación y clubes (federacion-jaume-i.html)', jugar: 'Bots del juego (jugar.html)', calendario: 'Calendario Dominó España (calendario-domino-españa-2027.html)' };
  const DE_TEXTO = Object.keys(PAGINAS).filter((p) => p !== 'calendario'); // las que se suben como texto; el calendario es una imagen
  const ruta = (p) => `extra-${p}.json`;
  const MAX_TEXTO = 2000000;

  /* ---------- HTML ---------- */
  const ETIQUETAS = new Set('a article aside b blockquote br caption details div em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img li ol p section small span strong sub summary sup table tbody td textarea tfoot th thead tr u ul'.split(' '));
  const COMO_DIV = new Set(['main', 'nav']);                                         // una sola <main> por página: la de la cáscara
  const CALLADAS = new Set(['head', 'title', 'meta', 'link', 'noscript', 'template']); // lo de fuera del contenido: se quita sin más
  const PROHIBIDAS = { 'style': 'estilos en línea (<style>)', iframe: 'otra página metida dentro (<iframe>)', frame: 'otra página metida dentro (<frame>)', frameset: 'otra página metida dentro (<frameset>)',
    object: 'un objeto incrustado (<object>)', embed: 'un objeto incrustado (<embed>)', applet: 'un objeto incrustado (<applet>)', form: 'un formulario (<form>)', base: 'una etiqueta <base>',
    portal: 'otra página metida dentro (<portal>)', audio: 'sonido (<audio>)', video: 'vídeo (<video>)', canvas: 'un dibujo programado (<canvas>)' };
  const ATRIBUTOS = new Set(['class', 'alt', 'title', 'rows', 'cols', 'placeholder', 'loading', 'open', 'colspan', 'rowspan', 'lang', 'aria-label', 'aria-hidden', 'maxlength', 'href', 'src', 'data-ampliar']);
  const SCRIPT_PROPIO = /^(\.\/)?assets\/[a-z0-9-]+\.js(\?[a-z0-9=._-]*)?$/i;          // el código de la propia página (no es contenido): se quita sin avisar
  const CON_ESQUEMA = /^\s*([a-z][a-z0-9+.-]*:|\/\/|\\)/i;
  const IMAGEN_DATOS = /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i;
  // Solo valen direcciones de esta web: sin «\», sin esquema y que, resuelta como la resuelve el navegador, caiga en el mismo origen.
  const enlaceLocal = (v) => {
    if (CON_ESQUEMA.test(v) || /[\u0000-\u001f\\]/.test(v)) return false;
    try { return new URL(v, raiz.location.href).origin === raiz.location.origin; } catch (e) { return false; }
  };
  const NUMERO = /^\d{1,4}$/, CLASE = /^[a-z0-9_-]{1,60}$/i;

  // Antes de leer el HTML, «onclick=» pasa a «x-onclick=»: así el navegador ni intenta preparar esas órdenes (la CSP las bloquearía, pero lo apuntaría como intento).
  function sinOn(h) {
    let a = String(h), b;
    for (let i = 0; i < 50 && (b = a.replace(/(<[a-z][^>]*?[\s/])(on[a-z]+\s*=)/gi, '$1x-$2')) !== a; i++) a = b;
    return a;
  }
  /* HTML (una página entera o un trozo) → { fragmento (en el documento `destino`), problemas: [texto] }. Lo peligroso nunca pasa; los problemas dicen qué se quitó. */
  function limpiar(html, destino) {
    const doc = new DOMParser().parseFromString(sinOn(html), 'text/html');   // documento inerte: aquí no se ejecuta ni se carga nada
    const problemas = new Set();
    const fragmento = destino.createDocumentFragment();
    const copiar = (de, a) => {
      for (const n of de.childNodes) {
        if (n.nodeType === 3) { a.append(destino.createTextNode(n.nodeValue)); continue; }
        if (n.nodeType !== 1) continue;                                          // comentarios y demás
        const t = n.localName;
        if (n.namespaceURI !== 'http://www.w3.org/1999/xhtml') { problemas.add('dibujos o fórmulas (<svg>, <math>)'); continue; }
        if (t === 'script') { if (!SCRIPT_PROPIO.test(n.getAttribute('src') || '') || n.textContent.trim()) problemas.add('código (<script>)'); continue; }
        if (PROHIBIDAS[t]) { problemas.add(PROHIBIDAS[t]); continue; }
        if (CALLADAS.has(t)) continue;
        if (!ETIQUETAS.has(t) && !COMO_DIV.has(t)) { copiar(n, a); continue; }  // etiqueta desconocida: se queda su texto
        const e = destino.createElement(COMO_DIV.has(t) ? 'div' : t);
        for (const at of n.attributes) {
          const k = at.name.toLowerCase(), v = at.value;
          if (k.startsWith('on') || k.startsWith('x-on')) { problemas.add('órdenes al pulsar o al cargar (atributos on…)'); continue; }
          if (k === 'style') { problemas.add('estilos en línea (atributo style)'); continue; }
          if (!ATRIBUTOS.has(k)) continue;                                       // id, data-* y demás: fuera, sin avisar
          if (k === 'href') { if (t !== 'a') continue; if (!enlaceLocal(v)) { problemas.add('enlaces a otras webs'); continue; } }
          if (k === 'src' || k === 'data-ampliar') {
            if (k === 'src' && t !== 'img') continue;
            if (!v.trim()) continue;
            if (!enlaceLocal(v) && !IMAGEN_DATOS.test(v)) { problemas.add('imágenes o enlaces de otras webs'); continue; }
          }
          if (k === 'class') { const c = v.split(/\s+/).filter((x) => CLASE.test(x)).join(' '); if (c) e.setAttribute('class', c); continue; }
          if (['rows', 'cols', 'colspan', 'rowspan', 'maxlength'].includes(k) && !NUMERO.test(v)) continue;
          if (k === 'loading' && !['lazy', 'eager'].includes(v)) continue;
          e.setAttribute(k, v);
        }
        if (t === 'img' && !e.hasAttribute('src')) continue;                    // una imagen vacía (src="") no aporta nada
        copiar(n, e);
        a.append(e);
      }
    };
    copiar(doc.body, fragmento);
    return { fragmento, problemas: [...problemas] };
  }
  // Nodo → HTML (para guardarlo). Solo hace falta para lo que ya ha pasado por limpiar().
  const ESC = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
  const SIN_CIERRE = new Set(['br', 'hr', 'img']);
  function aTexto(n) {
    let s = '';
    for (const c of n.childNodes) {
      if (c.nodeType === 3) s += ESC(c.nodeValue);
      else if (c.nodeType === 1) {
        const t = c.localName;
        s += '<' + t + [...c.attributes].map((a) => ` ${a.name}="${ESC(a.value).replace(/"/g, '&quot;')}"`).join('') + '>';
        if (!SIN_CIERRE.has(t)) s += aTexto(c) + '</' + t + '>';
      }
    }
    return s;
  }
  const pintar = (elemento, html) => elemento.replaceChildren(limpiar(html, elemento.ownerDocument).fragmento);

  /* ---------- retos: la lista de ejemplos («anexos») ---------- */
  const FICHA = /^[0-6]-[0-6]$/;
  const plano = (v, max) => typeof v === 'string' && v.length <= max && !/[<>]/.test(v);
  const fichas = (v, max) => Array.isArray(v) && v.length <= max && v.every((f) => typeof f === 'string' && FICHA.test(f));
  /* anexos → { anexos (con los textos ya limpios; null si la lista no vale), problemas: [texto], sucio: [lo que se quitó de los textos] }. `doc`: un documento para limpiar el HTML. */
  function validarAnexos(anexos, doc) {
    const problemas = [], sucio = [];
    if (!Array.isArray(anexos) || !anexos.length || anexos.length > 20) return { anexos: null, problemas: ['No hay una lista de ejemplos (entre 1 y 20).'], sucio: [] };
    const limpio = (html, donde) => {
      if (typeof html !== 'string' || html.length > 5000) { problemas.push(`${donde}: falta el texto o es demasiado largo.`); return ''; }
      const r = limpiar(html, doc);
      for (const p of r.problemas) sucio.push(`${donde}: lleva ${p}.`);
      return aTexto(r.fragmento);
    };
    const salida = anexos.map((a, i) => {
      const n = `Ejemplo ${i + 1}`;
      if (!a || typeof a !== 'object' || Array.isArray(a)) { problemas.push(`${n}: no se entiende.`); return null; }
      if (!plano(a.titulo, 200) || !a.titulo.trim()) problemas.push(`${n}: falta el título o lleva < o >.`);
      if (!Array.isArray(a.manos) || !a.manos.length || a.manos.length > 4) problemas.push(`${n}: las manos tienen que ser de 1 a 4 jugadores.`);
      else a.manos.forEach((m, j) => {
        if (!m || !plano(m.nombre, 40) || !plano(m.pareja, 40) || typeof m.gana !== 'boolean' || !fichas(m.fichas, 10)) problemas.push(`${n}, jugador ${j + 1}: nombre, pareja, «gana» o fichas no válidos.`);
      });
      const v = a.vueltas;
      if (!Array.isArray(v) || !v.length || v.length > 60 || !v.every((x) => plano(x, 120))) problemas.push(`${n}: las vueltas no son válidas.`);
      const largo = Array.isArray(v) ? v.length : 0;
      if (!Array.isArray(a.textos) || a.textos.length !== largo) problemas.push(`${n}: tiene que haber un texto por vuelta.`);
      if (!Array.isArray(a.jugadasMesa) || a.jugadasMesa.length !== largo || !a.jugadasMesa.every((j) => fichas(j, 28))) problemas.push(`${n}: tiene que haber una mesa por vuelta, con fichas como «0-6».`);
      return {
        titulo: a.titulo, manos: (a.manos || []).map((m) => ({ nombre: m && m.nombre, pareja: m && m.pareja, gana: m && m.gana, fichas: m && m.fichas })), vueltas: v,
        textos: (Array.isArray(a.textos) ? a.textos : []).map((t, j) => limpio(t, `${n}, vuelta ${j + 1}`)), jugadasMesa: a.jugadasMesa, resumen: limpio(a.resumen, `${n}, resumen`),
      };
    });
    return { anexos: problemas.length ? null : salida, problemas, sucio };
  }

  /* Literal de JavaScript (solo listas, objetos, textos, números, true, false y null) → { json, fin }. Lee desde t[i] (un «[») hasta su cierre. No ejecuta nada. */
  function literalAJson(t, i) {
    let out = '', prof = 0;
    const mal = () => { throw new Error('La lista de ejemplos lleva algo que no es una lista de datos (cerca del carácter ' + i + ').'); };
    const ID = /[A-Za-z_$][\w$]*/y, NUM = /-?\d+(\.\d+)?([eE][+-]?\d+)?/y;
    while (i < t.length) {
      const c = t[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && t[i + 1] === '/') { const f = t.indexOf('\n', i); if (f < 0) mal(); i = f; continue; }
      if (c === '/' && t[i + 1] === '*') { const f = t.indexOf('*/', i + 2); if (f < 0) mal(); i = f + 2; continue; }
      if (c === '[' || c === '{') { prof++; out += c; i++; continue; }
      if (c === ']' || c === '}') { out = out.replace(/,$/, '') + c; i++; if (--prof === 0) return { json: out, fin: i }; continue; }
      if (c === ',' || c === ':') { if (!prof) mal(); out += c; i++; continue; }
      if (c === '"' || c === "'") {
        let s = '', j = i + 1;
        for (; j < t.length && t[j] !== c; j++) {
          if (t[j] === '\n') mal();
          if (t[j] === '\\') { j++; s += t[j] === "'" ? "'" : '\\' + t[j]; } else s += t[j] === '"' ? '\\"' : t[j];
        }
        if (j >= t.length) mal();
        try { out += JSON.stringify(JSON.parse('"' + s + '"')); } catch (e) { mal(); }
        i = j + 1; continue;
      }
      ID.lastIndex = i; const w = ID.exec(t);
      if (w) {
        i += w[0].length;
        if (['true', 'false', 'null'].includes(w[0])) { out += w[0]; continue; }
        if (!/^\s*:/.test(t.slice(i, i + 50))) mal();
        out += JSON.stringify(w[0]); continue;
      }
      NUM.lastIndex = i; const m = NUM.exec(t);
      if (m) { out += m[0]; i += m[0].length; continue; }
      mal();
    }
    return mal();
  }
  // El archivo de retos: el retos.js de antes (con «var anexos = [ … ];»), un JSON con { anexos } o la lista sola.
  function leerAnexos(texto) {
    const t = texto.replace(/^\uFEFF/, '');
    try { const j = JSON.parse(t); return Array.isArray(j) ? j : j && j.anexos; } catch (e) { /* no es JSON: el retos.js */ }
    const m = /\banexos\s*=\s*\[/.exec(t);
    if (!m) throw new Error('No encuentro la lista de ejemplos («anexos») en ese archivo. Para esta página vale el retos.js de antes o un JSON con los anexos.');
    const r = literalAJson(t, m.index + m[0].length - 1);
    if (!/^\s*(;|$|\n)/.test(t.slice(r.fin))) throw new Error('Detrás de la lista de ejemplos hay algo que no es parte de ella. Elige el retos.js de antes, sin cambios.');
    return JSON.parse(r.json);
  }

  /* ---------- lo que sube la mesa ---------- */
  /* ¿Es el contenido de una de las páginas? Por lo que lleva dentro: la lista «anexos» (retos), el JSON de los bots (jugar) o una página que usa el CSS o el JS de una de ellas. Devuelve la página o null. */
  function reconocer(texto) {
    if (/\banexos\s*=\s*\[/.test(texto)) return 'retos';
    try { const j = JSON.parse(texto); if (j && Array.isArray(j.anexos)) return 'retos'; if (j && j.pagina === 'jugar') return 'jugar'; } catch (e) { /* no es JSON */ }
    if (!/<(!doctype|html|body)\b/i.test(texto)) return null;
    for (const p of DE_TEXTO) if (new RegExp(`assets/${p}\\.(css|js)\\b`).test(texto)) return p;
    return null;
  }
  // La estrategia de los bots: se comprueba cada nivel jugando manos de ensayo, y se sube sin notas ni códigos. El motor solo lo carga publicar.html.
  function deEstrategia(texto) {
    const Motor = raiz.DominoMotor;
    let E = null;
    try { const j = JSON.parse(texto); E = j && j.pagina === 'jugar' ? j.estrategia : null; } catch (e) { /* no es JSON: E sigue en null */ }
    if (!E) return { datos: null, problemas: ['No es el archivo de la estrategia de los bots (estrategia_bots.json).'] };
    try { Motor.preparar(E, { manos: 0 }); for (const nivel of Motor.niveles(E)) Motor.preparar(E, { nivel, manos: 200 }); } catch (e) { return { datos: null, problemas: [e.message + '.'] }; }
    const estrategia = Motor.sinNotas(E), cuantas = Motor.niveles(E).map((n) => `${n}, ${E.niveles[n].reglas.length} reglas`);
    return { datos: { tipo: 'extra', pagina: 'jugar', estrategia }, problemas: [], resumen: `la estrategia de los bots (${cuantas.join('; ')}).` };
  }
  /* Archivo elegido → { datos (listo para cifrar), problemas: [texto], resumen: texto }. Si hay problemas, no se sube nada. */
  function deArchivo(pagina, texto, doc) {
    if (!DE_TEXTO.includes(pagina)) return { datos: null, problemas: ['Elige para qué página es.'] };
    if (typeof texto !== 'string' || !texto.trim()) return { datos: null, problemas: ['El archivo está vacío.'] };
    if (texto.length > MAX_TEXTO) return { datos: null, problemas: [`El archivo es demasiado grande (más de ${MAX_TEXTO / 1000000} MB).`] };
    if (pagina === 'retos') {
      let anexos;
      try { anexos = leerAnexos(texto); } catch (e) { return { datos: null, problemas: [e.message] }; }
      const r = validarAnexos(anexos, doc);
      if (!r.anexos || r.sucio.length) return { datos: null, problemas: r.problemas.concat(r.sucio) };
      return { datos: { tipo: 'extra', pagina, anexos: r.anexos }, problemas: [], resumen: `${r.anexos.length} ejemplos (${r.anexos.map((a) => '«' + a.titulo + '»').join(', ')}).` };
    }
    if (pagina === 'jugar') return deEstrategia(texto);
    if (/\banexos\s*=\s*\[/.test(texto)) return { datos: null, problemas: ['Ese archivo parece el de los ejemplos y jugadas del libro (retos.js). Elige esa página o el .html de esta.'] };
    if (/^\s*[[{]/.test(texto) || !/<[a-z!]/i.test(texto)) return { datos: null, problemas: ['No es una página web (HTML). Elige el archivo .html de la página.'] };
    const r = limpiar(texto, doc);
    if (r.problemas.length) return { datos: null, problemas: r.problemas.map((p) => `Lleva ${p}. Quítalo y vuelve a elegirlo.`) };
    const html = aTexto(r.fragmento).trim();
    const letras = (r.fragmento.textContent || '').replace(/\s+/g, ' ').trim();
    if (!letras) return { datos: null, problemas: ['La página no tiene texto.'] };
    return { datos: { tipo: 'extra', pagina, html }, problemas: [], resumen: `una página con ${letras.split(' ').length} palabras.` };
  }

  /* ---------- el calendario: una imagen JPG o PNG, entera, como data: ---------- */
  const MAX_IMAGEN = 3 * 1024 * 1024;
  const CALENDARIO = /^<img src="(data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2})" alt="[^"<>]*">$/;
  // 'jpeg' | 'png' | null, por los primeros bytes (no por el nombre).
  const tipoImagen = (u) => (u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff ? 'jpeg' : [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => u[i] === b) ? 'png' : null);
  /* Bytes de la imagen → { datos (listo para cifrar), problemas }. Una imagen cortada no lleva su marca de final; que además se vea lo comprueba la mesa. */
  function deImagen(u) {
    const tipo = tipoImagen(u);
    if (!tipo) return { datos: null, problemas: ['No es una imagen JPG ni PNG.'] };
    if (u.length > MAX_IMAGEN) return { datos: null, problemas: [`La imagen pesa ${(u.length / 1048576).toFixed(1).replace('.', ',')} MB y el máximo son ${MAX_IMAGEN / 1048576} MB. Guárdala más pequeña o con menos calidad y vuelve a elegirla.`] };
    let bin = '';
    for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    const cola = bin.slice(-4096);
    if (!cola.includes(tipo === 'jpeg' ? '\xff\xd9' : 'IEND')) return { datos: null, problemas: ['La imagen está dañada o cortada. Vuelve a guardarla y elígela otra vez.'] };
    return { datos: { tipo: 'extra', pagina: 'calendario', html: `<img src="data:image/${tipo};base64,${btoa(bin)}" alt="Calendario Dominó España 2027">` }, problemas: [] };
  }

  /* ---------- Federación: vídeos y logos. Van en el mismo extra-federacion-jaume-i.json, como datos, junto al html ----------
     { …, videos: [{ titulo, fecha: 'aaaa-mm-dd', codigo }], logos: [{ asociacion, imagen: 'data:image/jpeg|png;base64,…' }] }. Un archivo sin ellos se ve como siempre.
     El vídeo es solo el código de YouTube (11 caracteres): el enlace lo construye urlDeVideo. La asociación es el título de su ficha (.card-title). */
  const FEDERACION = 'federacion-jaume-i';
  const CODIGO_VIDEO = /^[A-Za-z0-9_-]{11}$/;
  const FECHA_VIDEO = /^\d{4}-\d{2}-\d{2}$/;
  const MAX_LOGO = 60000;                                              // bytes de cada logo, ya reducido
  const LOGO = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;
  const urlDeVideo = (codigo) => (typeof codigo === 'string' && CODIGO_VIDEO.test(codigo) ? `https://www.youtube.com/watch?v=${codigo}` : null);
  // Enlace que da YouTube → { codigo } o { problema: una frase }.
  function codigoDeEnlace(enlace) {
    const t = String(enlace || '').trim();
    if (!t) return { problema: 'Pega el enlace del vídeo.' };
    const noEs = { problema: 'Ese enlace no es de YouTube: tiene que empezar por youtu.be o youtube.com.' };
    let u;
    try { u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); } catch (e) { return noEs; }
    const sitio = u.hostname.replace(/^(www|m)\./, ''), ruta = u.pathname.replace(/\/$/, '');
    let codigo = null;
    if (sitio === 'youtu.be') codigo = ruta.slice(1);
    else if (sitio === 'youtube.com') codigo = ruta === '/watch' ? u.searchParams.get('v') : (/^\/(?:shorts|live)\/([^/]+)$/.exec(ruta) || [])[1];
    else return noEs;
    if (!codigo) return { problema: 'Ese enlace de YouTube no lleva a un vídeo: usa el que da el botón «Compartir» del vídeo.' };
    return CODIGO_VIDEO.test(codigo) ? { codigo } : { problema: 'El enlace está incompleto o tiene algo de más: cópialo entero otra vez.' };
  }
  const nombreLimpio = (t) => String(t || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  // Lo que vale de la lista, lo más reciente primero.
  const videosValidos = (v) => (Array.isArray(v) ? v : [])
    .filter((x) => x && typeof x.titulo === 'string' && x.titulo.trim() && x.titulo.length <= 200 && FECHA_VIDEO.test(x.fecha) && urlDeVideo(x.codigo))
    .map(({ titulo, fecha, codigo }) => ({ titulo, fecha, codigo }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const logosValidos = (l) => (Array.isArray(l) ? l : [])
    .filter((x) => x && nombreLimpio(x.asociacion) && typeof x.imagen === 'string' && x.imagen.length <= 23 + Math.ceil(MAX_LOGO / 3) * 4 && LOGO.test(x.imagen))
    .map((x) => ({ asociacion: nombreLimpio(x.asociacion), imagen: x.imagen }));
  // Las asociaciones de la página (ya limpia): [{ nombre, imagen (la que trae el html, o '') }].
  function asociaciones(raizPagina) {
    const vistas = new Map();
    for (const ficha of raizPagina.querySelectorAll('.card')) {
      const titulo = ficha.querySelector('.card-title'), nombre = titulo && nombreLimpio(titulo.textContent), img = ficha.querySelector('.logo-box img');
      if (nombre && !vistas.has(nombre)) vistas.set(nombre, { nombre, imagen: img ? img.getAttribute('src') : '' });
    }
    return [...vistas.values()];
  }
  function ponerLogos(fragmento, logos, doc) {
    const de = new Map(logos.map((x) => [x.asociacion, x.imagen]));
    for (const ficha of fragmento.querySelectorAll('.card')) {
      const titulo = ficha.querySelector('.card-title'), nombre = titulo && nombreLimpio(titulo.textContent), imagen = de.get(nombre);
      if (!imagen) continue;
      let caja = ficha.querySelector('.logo-box');
      if (!caja) { caja = doc.createElement('div'); caja.setAttribute('class', 'logo-box'); ficha.prepend(caja); }
      const img = doc.createElement('img');
      img.setAttribute('src', imagen); img.setAttribute('alt', `Logo de ${nombre}`);
      caja.replaceChildren(img); caja.setAttribute('data-ampliar', imagen);
    }
  }
  // Al volver a subir el html, los vídeos y los logos publicados pasan al archivo nuevo tal cual.
  function conservar(nuevo, publicado) {
    for (const k of ['videos', 'logos']) { if (publicado && publicado[k] !== undefined) nuevo[k] = publicado[k]; else delete nuevo[k]; }
  }
  /* Plan para escribir una página mirando antes lo publicado: `preparar(publicado)` (lo que da Mesa.leer, o null) completa `datos` o lanza para no escribir.
     Va en un solo commit: si otra mesa publica entre medias, GitHub no deja mover main y Mesa lo repite todo desde mirar. */
  function planSobreLoPublicado(Mesa, pagina, datos, preparar) {
    const plan = Mesa.planExtra(pagina, datos);
    const mirar = { txt: 'Mirar lo que hay publicado', fn: async () => preparar(await Mesa.leer('web', plan.ruta)) };
    return { ruta: plan.ruta, pasos: [Mesa.unCommit([mirar, ...plan.pasos], `Contenido de ${pagina}.html`)] };
  }

  /* ---------- lo que pinta la web ---------- */
  /* Datos descifrados → lo que se pinta: { fragmento } (ejemplos-libro, federacion-jaume-i), { anexos } (retos), { imagen } (calendario) o { estrategia } (jugar: la comprueba el juego al prepararla), o null si no valen (entonces: «se está preparando»). */
  function paraPintar(datos, pagina, doc) {
    if (!datos || datos.tipo !== 'extra' || datos.pagina !== pagina || !PAGINAS[pagina]) return null;
    if (pagina === 'jugar') return { estrategia: datos.estrategia };
    if (pagina === 'retos') { const r = validarAnexos(datos.anexos, doc); return r.anexos ? { anexos: r.anexos } : null; }
    if (pagina === 'calendario') { const m = typeof datos.html === 'string' && CALENDARIO.exec(datos.html); return m ? { imagen: m[1] } : null; } // solo esa imagen, nada más
    if (typeof datos.html !== 'string' || datos.html.length > MAX_TEXTO) return null;
    const { fragmento } = limpiar(datos.html, doc);
    if (pagina !== FEDERACION) return { fragmento };
    ponerLogos(fragmento, logosValidos(datos.logos), doc);
    return { fragmento, videos: videosValidos(datos.videos) };
  }

  const Extras = { PAGINAS, FEDERACION, MAX_LOGO, codigoDeEnlace, urlDeVideo, nombreLimpio, videosValidos, logosValidos, asociaciones, conservar, planSobreLoPublicado, tipoImagen, deImagen, ruta, reconocer, limpiar, aTexto, pintar, validarAnexos, literalAJson, leerAnexos, deArchivo, paraPintar };
  if (typeof module !== 'undefined' && module.exports) module.exports = Extras; else raiz.Extras = Extras;
})(typeof window !== 'undefined' ? window : globalThis);
