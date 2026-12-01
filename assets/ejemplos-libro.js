// Los casos llegan cifrados (datos/extra-ejemplos-libro.json): assets/web.js los pinta en #extra con la contraseña y avisa con «extra-listo».
document.addEventListener('extra-listo', function () {
  document.querySelectorAll('#extra .caso-item').forEach(function (item) {
    var summary = item.querySelector('summary');
    var textarea = item.querySelector('textarea');
    var aviso = item.querySelector('.aviso-escribir');
    if (!summary || !textarea || !aviso) return;

    summary.addEventListener('click', function (e) {
      if (textarea.value.trim().length < 5) {
        e.preventDefault();
        aviso.textContent = '⚠️ Escribe al menos 5 letras para ver la respuesta.';
        aviso.style.display = 'block';
        textarea.focus();
      } else {
        aviso.style.display = 'none';
      }
    });

    textarea.addEventListener('input', function () {
      if (textarea.value.trim().length >= 5) {
        aviso.style.display = 'none';
      }
    });
  });
});
