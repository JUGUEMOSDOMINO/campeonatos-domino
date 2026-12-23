// El calendario llega cifrado (datos/extra-calendario.json): assets/web.js lo descifra con la contraseña y avisa con «extra-listo».
// La imagen ya viene comprobada (assets/extras.js: solo un JPG o un PNG en data:). La descarga se hace aquí, en el navegador.
document.addEventListener('extra-listo', function (ev) {
  const src = ev.detail.imagen, tipo = src.slice(src.indexOf('/') + 1, src.indexOf(';'));
  const nuevo = (etiqueta, atributos, texto) => {
    const e = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
    if (texto) e.textContent = texto;
    return e;
  };
  const visor = nuevo('div', { class: 'visor-calendario' }), imagen = nuevo('img', { src, alt: 'Calendario Dominó España 2027' });
  const ampliar = nuevo('button', { type: 'button', class: 'boton sec' }, '🔍 Ampliar');
  const alternar = () => { ampliar.textContent = visor.classList.toggle('ampliado') ? 'Ver entera' : '🔍 Ampliar'; };
  ampliar.addEventListener('click', alternar);
  imagen.addEventListener('click', alternar);
  const bytes = Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const bajar = nuevo('a', { class: 'boton sec', href: URL.createObjectURL(new Blob([bytes], { type: 'image/' + tipo })), download: 'Calendario-Domino-Espana-2027.' + (tipo === 'png' ? 'png' : 'jpg') }, '📥 Descargar imagen');
  visor.append(imagen);
  document.getElementById('extra').replaceChildren(visor);
  document.querySelector('.acciones-calendario').append(ampliar, bajar);
});
