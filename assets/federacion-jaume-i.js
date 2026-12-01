// Los clubes llegan cifrados (datos/extra-federacion-jaume-i.json): assets/web.js los pinta en #extra con la contraseña y avisa con «extra-listo».
// La dirección de cada escudo ya viene limpia (assets/extras.js: solo de esta web o una imagen data:).
function openLightbox(src) {
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox').classList.add('open');
}
document.addEventListener('extra-listo', function () {
  document.querySelectorAll('#extra [data-ampliar]').forEach(function (el) {
    el.addEventListener('click', function () { openLightbox(el.getAttribute('data-ampliar')); });
  });
});
document.getElementById('lightbox').addEventListener('click', function () { this.classList.remove('open'); });
