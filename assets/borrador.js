/* Lo único que la pantalla de equipos (equipos-envio.js) guarda en el móvil, y solo 24 horas. Dos claves de localStorage por campeonato:
     tumesa.licencia.<campeonato>  { c: 4 cifras, p?: sello elegido, f: fecha }   la misma que la pantalla de siempre (envios.js)
     tumesa.borrador.<campeonato>  { f: fecha, iv, ct }                           lo que se está escribiendo, cifrado con la clave de envíos del campeonato
   Se comprueban al leer y, las dos, al abrir la página (caducar): si no valen o han caducado, se borran. Sin red. */
(function (raiz) {
  'use strict';
  const VALE_MS = 24 * 3600 * 1000, SELLO = /^[A-Za-z0-9_-]{22}$/, enc = new TextEncoder();
  const caja = {
    leer: (k) => { try { return JSON.parse(raiz.localStorage.getItem(k)); } catch (e) { return null; } },
    poner: (k, v) => { try { raiz.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    quitar: (k) => { try { raiz.localStorage.removeItem(k); } catch (e) { /* nada que borrar */ } },
  };
  const deB64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), aB64 = (u) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
  const vigente = (o) => !!o && Number.isInteger(o.f) && o.f <= Date.now() + 60000 && Date.now() - o.f <= VALE_MS;

  const LICENCIA = 'tumesa.licencia.', BORRADOR = 'tumesa.borrador.';
  // Al abrir la página, antes de pedir las cifras: lo caducado se borra aunque luego no entre nadie.
  const caducar = (t) => { for (const k of [LICENCIA + t, BORRADOR + t]) if (!vigente(caja.leer(k))) caja.quitar(k); };

  function acceso(t) {
    const LS = LICENCIA + t;
    const quitar = () => caja.quitar(LS);
    return {
      leer() {
        const o = caja.leer(LS);
        if (vigente(o) && /^\d{4}$/.test(o.c) && (o.p === undefined || SELLO.test(o.p))) return { c: o.c, p: o.p || null };
        quitar(); return null;
      },
      // La fecha es la de cuando se teclearon: volver a entrar no la renueva.
      guardar(c, p) { const antes = caja.leer(LS), f = antes && antes.c === c && vigente(antes) ? antes.f : Date.now(); caja.poner(LS, p ? { c, p, f } : { c, f }); },
      quitar,
    };
  }
  // k: lo que da Envios.claves. El texto va atado al campeonato: el borrador de uno no se abre en otro.
  function borrador(k, t) {
    const LS = BORRADOR + t, aad = enc.encode('borrador|' + t), sutil = raiz.crypto.subtle;
    let cola = Promise.resolve();
    const quitar = () => { cola = cola.then(() => caja.quitar(LS)); return cola; };
    return {
      async leer() {
        const o = caja.leer(LS);
        try { if (vigente(o)) return JSON.parse(new TextDecoder().decode(await sutil.decrypt({ name: 'AES-GCM', iv: deB64(o.iv), additionalData: aad }, k.aes, deB64(o.ct)))); } catch (e) { /* dañado: se borra */ }
        caja.quitar(LS); return null;
      },
      // En cola: aunque se teclee deprisa, lo que queda guardado es lo último.
      guardar(datos) {
        const texto = JSON.stringify(datos), f = Date.now();
        cola = cola.then(async () => {
          const iv = raiz.crypto.getRandomValues(new Uint8Array(12));
          caja.poner(LS, { f, iv: aB64(iv), ct: aB64(new Uint8Array(await sutil.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, k.aes, enc.encode(texto)))) });
        }).catch(() => {});
        return cola;
      },
      quitar,
    };
  }
  raiz.Borrador = { caducar, acceso, borrador };
})(window);
