// Apartados desplegables (<details>) de publicar.html y envios.html. Aquí solo se ABRE: nunca se cierra lo que la persona tiene abierto.
(function (raiz) {
  'use strict';
  const doc = raiz.document;
  if (!doc) return;
  // El texto del recuadro de la derecha de un apartado y, si hay que actuar, abrirlo.
  function apartado(id, recuento, abrir) {
    const d = doc.getElementById(id);
    if (!d) return;
    const n = d.querySelector(':scope > summary > .cat-n');
    if (n && recuento != null) n.textContent = recuento;
    if (abrir) d.open = true;
  }
  const abrirHasta = (nodo) => { for (let e = nodo; e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; };
  // Un enlace a un apartado (#paso-cierre) lo abre.
  function porAncla() {
    const n = raiz.location.hash && doc.getElementById(raiz.location.hash.slice(1));
    if (!n) return;
    const dentro = n.querySelector(':scope > details.plegable');
    abrirHasta(dentro || n);
    n.scrollIntoView();
  }
  // Un error o un registro que aparece dentro de un apartado plegado lo abre. Solo cuando cambia: si la persona lo cierra, no se le vuelve a abrir por lo mismo.
  const GRAVE = '.malo, .nota.caja, .registro:not([hidden])';
  function vigilar(d) {
    let antes = '';
    const mirar = () => {
      const ahora = [...d.querySelectorAll(GRAVE)].filter((e) => !e.closest('[hidden]')).map((e) => e.textContent.trim()).filter(Boolean).join('|');
      if (ahora && ahora !== antes) d.open = true;
      antes = ahora;
    };
    new raiz.MutationObserver(mirar).observe(d, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    mirar();
  }
  // Al imprimir sale todo; después cada uno vuelve como estaba.
  let cerrados = [];
  raiz.addEventListener('beforeprint', () => { cerrados = [...doc.querySelectorAll('main details:not([open])')]; for (const d of cerrados) d.open = true; });
  raiz.addEventListener('afterprint', () => { for (const d of cerrados) d.open = false; cerrados = []; });
  raiz.addEventListener('hashchange', porAncla);
  doc.addEventListener('DOMContentLoaded', () => { for (const d of doc.querySelectorAll('details.plegable')) vigilar(d); porAncla(); });
  raiz.Plegables = { apartado };
})(typeof window !== 'undefined' ? window : globalThis);
