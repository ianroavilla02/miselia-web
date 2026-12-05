/* umleitung.js · redirección de las páginas españolas antiguas (dokumente/<formato>/es/) a la ruta española nueva (documentos/<ruta>/).
   GitHub Pages no tiene servidor: la página trae el destino en data-ziel y este script (externo, sin código en línea) lo abre conservando el query (?id=…) y el hash (#s2).
   Sin JavaScript, la página trae un <meta http-equiv="refresh"> dentro de <noscript> y un enlace. */
(function () {
  'use strict';
  var s = document.currentScript, z = s && s.getAttribute('data-ziel');
  if (!z) return;
  location.replace(z + location.search + location.hash);
})();
