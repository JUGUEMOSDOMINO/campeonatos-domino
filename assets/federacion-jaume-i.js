// Los clubes llegan cifrados (datos/extra-federacion-jaume-i.json): assets/web.js los pinta en #extra con la contraseña y avisa con «extra-listo».
// La dirección de cada escudo ya viene limpia (assets/extras.js: solo de esta web o una imagen data:); los logos subidos desde el panel ya vienen puestos.
// La videoteca va en la misma página (#videoteca): los vídeos llegan como datos y solo se enlazan a YouTube, sin reproductor.
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const el = (etiqueta, atributos, ...hijos) => {
    const e = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos || {})) e.setAttribute(k, v);
    e.append(...hijos.filter((h) => h != null));
    return e;
  };

  /* ---------- escudo ampliado: al tocarlo o con el teclado ---------- */
  let abridor = null;
  function openLightbox(caja) {
    abridor = caja;
    $('#lightbox-img').src = caja.getAttribute('data-ampliar');
    $('#lightbox').classList.add('open');
    $('#lightbox').focus();
  }
  function cerrar() {
    $('#lightbox').classList.remove('open');
    if (abridor) abridor.focus();
  }
  const alTeclear = (e, hacer) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hacer(); } };
  function prepararEscudos() {
    for (const caja of document.querySelectorAll('#extra [data-ampliar]')) {
      caja.setAttribute('tabindex', '0'); caja.setAttribute('role', 'button');
      caja.addEventListener('click', () => openLightbox(caja));
      caja.addEventListener('keydown', (e) => alTeclear(e, () => openLightbox(caja)));
    }
  }
  const lightbox = $('#lightbox');
  lightbox.setAttribute('tabindex', '-1');
  lightbox.addEventListener('click', cerrar);
  lightbox.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); else alTeclear(e, cerrar); });

  /* ---------- videoteca ---------- */
  const fecha = (iso) => iso.split('-').reverse().join('/');
  const ficha = (v) => el('li', { class: 'video' },
    el('div', { class: 'video-info' }, el('h2', { class: 'video-titulo' }, v.titulo), el('p', { class: 'video-fecha' }, el('time', { datetime: v.fecha }, fecha(v.fecha)))),
    el('a', { class: 'boton-video', href: window.Extras.urlDeVideo(v.codigo), target: '_blank', rel: 'noopener noreferrer' }, 'Ver vídeo'));
  function prepararVideoteca(videos) {
    const extra = $('#extra'), barra = $('#cabecera-cascara');
    const banner = el('a', { class: 'banner-videoteca', href: '#videoteca' }, '🎬 Videoteca Oficial FVD →');
    const logos = extra.querySelector('.grid');
    if (logos) logos.before(banner); else extra.prepend(banner);
    const titulo = el('h1', { tabindex: '-1' }, 'Videoteca Oficial FVD');
    const seccion = el('section', { id: 'videoteca', class: 'videoteca' }, el('a', { class: 'back-btn', href: '#' }, '← Volver a la Federación'), titulo,
      videos.length ? el('ul', { class: 'videos' }, ...videos.map(ficha)) : el('p', { class: 'sin-videos' }, 'Todavía no hay vídeos'));
    extra.after(seccion);
    const segunLaDireccion = () => {
      const dentro = location.hash === '#videoteca';
      seccion.hidden = !dentro; extra.hidden = dentro;
      if (barra) barra.hidden = !dentro;      // la página trae su propia cabecera; la videoteca usa la de la web
      return dentro;
    };
    window.addEventListener('hashchange', () => { if (segunLaDireccion()) { window.scrollTo(0, 0); titulo.focus(); } else banner.focus(); });
    segunLaDireccion();
  }

  document.addEventListener('extra-listo', (ev) => { prepararVideoteca(ev.detail.videos || []); prepararEscudos(); });
})();
