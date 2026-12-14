/* formular.js · formulario + documento en vivo de cada formato (Offerte, Rechnung, Geschäftsvorschlag) y utilidades que comparte la biblioteca.
   El formulario se GENERA desde el registro de slots (recursos/slots/*.js) y los rótulos de texte.<idioma>.js: un slot sin campo no existe.
   Idiomas (los de Nucleo.PUBLICADOS): cada idioma tiene su página (dokumente/offerte/, documentos/oferta/, etc.; la tabla RUTAS de abajo es la única fuente de rutas) con su plantilla; la página dice su idioma con <body data-lang="es">
   (sin el atributo = alemán); la biblioteca también lo declara. El idioma elegido se recuerda en miselia.sprache. Cambiar de idioma guarda el documento y abre la página del otro idioma con el mismo ?id=.
   Todo lo que escribe el usuario entra al documento por textContent o por propiedades del DOM (nunca innerHTML).
   Sin dependencias, sin red. Necesita: nucleo.js, daten.js, texte.<idioma>.js, slots/<formato>.js, speicher.js. */
(function (root) {
  'use strict';
  var N = root.Nucleo, D = root.Daten;
  // Rutas por idioma: la carpeta de la biblioteca y la de cada formato. El alemán vive en /dokumente/, el español en /documentos/; los recursos son los de /dokumente/recursos/.
  // TABLA ÚNICA DE RUTAS (decisión D-M2 del COO pendiente: cambiar una ruta es renombrar aquí y la carpeta). `raiz` puede tener varios niveles («en/documents»): la profundidad sale de ahí.
  var RUTAS = {
    de: { raiz: 'dokumente', verz: { offerte: 'offerte', rechnung: 'rechnung', vorschlag: 'geschaeftsvorschlag' } },
    es: { raiz: 'documentos', verz: { offerte: 'oferta', rechnung: 'cuenta-de-cobro', vorschlag: 'propuesta' } },
    fr: { raiz: 'documents', verz: { offerte: 'devis', rechnung: 'facture', vorschlag: 'proposition' } },
    it: { raiz: 'documenti', verz: { offerte: 'preventivo', rechnung: 'fattura', vorschlag: 'proposta' } },
    en: { raiz: 'en/documents', verz: { offerte: 'quotation', rechnung: 'invoice', vorschlag: 'proposal' } },
    bcms: { raiz: 'dokumenti', verz: { offerte: 'ponuda', rechnung: 'racun', vorschlag: 'poslovna-ponuda' } }
  };
  function publicado(l) { return typeof l === 'string' && N.PUBLICADOS.indexOf(l) >= 0 && !!root.TEXTE && !!root.TEXTE[l]; }
  var VERZ = RUTAS.de.verz;
  // Página de formato (declara data-formato) o biblioteca: las dos están a distinta profundidad de la raíz del sitio.
  var FORMATSEITE = !!(document.body && document.body.getAttribute('data-formato'));
  // Idioma de esta página: una página de formato lo declara con data-lang (sin atributo = de); la biblioteca también declara data-lang.
  function spracheStart() {
    var b = document.body, l = b && b.getAttribute('data-lang');
    if (publicado(l)) return l;
    if (b && b.getAttribute('data-formato')) return 'de';
    var g = root.Speicher && root.Speicher.lokal && root.Speicher.lokal.spracheLesen();
    return publicado(g) ? g : 'de';
  }
  var LANG = spracheStart(), T = root.TEXTE[LANG] || root.TEXTE.de;
  if (!root.TEXTE[LANG]) LANG = 'de';
  N.setSprache(LANG);
  function setzeSprache(l) { if (!root.TEXTE[l]) return false; LANG = l; T = root.TEXTE[l]; N.setSprache(l); return true; }
  function tiefe(l) { return RUTAS[l].raiz.split('/').length; }              // niveles de carpeta de la biblioteca de un idioma (dokumente = 1, en/documents = 2)
  function wurzel() { var n = tiefe(LANG) + (FORMATSEITE ? 1 : 0), s = ''; while (n--) s += '../'; return s; }   // de esta página a la raíz del sitio
  function bib() { return FORMATSEITE ? '../' : ''; }                         // biblioteca del idioma de esta página
  function rec() { return LANG === 'de' ? bib() : wurzel() + 'dokumente/'; }  // carpeta dokumente/ (recursos, vorlagen)
  // biblioteca de un idioma y página de un formato en un idioma, relativas a la página actual
  function bibliothek(lang) { return wurzel() + RUTAS[lang].raiz + '/'; }
  function seite(fmt, lang) { return bibliothek(lang) + RUTAS[lang].verz[fmt] + '/'; }
  var MAXBILDPX = 1600;

  /* =================================================================
     Utilidades DOM
     ================================================================= */
  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v === true ? '' : String(v));
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function fmtT(str, vars) { return String(str || '').replace(/\{(\w+)\}/g, function (_, k) { return vars && vars[k] !== undefined ? vars[k] : ''; }); }
  function phText(p) { return p === '@datum' ? N.datumPlatzhalter() : (p || ''); }
  function hhmm(d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function istChromium() { var u = navigator.userAgent || ''; return /Chrome|Chromium|CriOS|Edg\//.test(u) && !/OPR\//.test(u); }

  /* ---------- diálogo propio (accesible, sin window.confirm) ---------- */
  // opts: {titel, text, liste:[...], knoepfe:[{label, wert, primaer}]} -> Promise<wert | null (Esc)>
  function dialog(opts) {
    return new Promise(function (res) {
      var vorher = document.activeElement, id = 'dlg-' + Math.random().toString(36).slice(2, 8);
      var knoepfe = (opts.knoepfe || [{ label: T.akt.ok, wert: 'ok', primaer: true }]).map(function (k) {
        return h('button', { type: 'button', class: 'fm-btn' + (k.primaer ? ' primaer' : ''), 'data-wert': k.wert === null ? '__null' : k.wert, text: k.label });
      });
      var box = h('div', { class: 'fm-modal-box', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': id + '-t', 'aria-describedby': id + '-d' }, [
        h('p', { class: 'fm-modal-titel', id: id + '-t', text: opts.titel || '' }),
        h('p', { class: 'fm-modal-text', id: id + '-d', text: opts.text || '' }),
        opts.liste && opts.liste.length ? h('ul', { class: 'fm-modal-liste' }, opts.liste.map(function (l) { return h('li', { text: l }); })) : null,
        h('div', { class: 'fm-modal-knoepfe' }, knoepfe)
      ]);
      var back = h('div', { class: 'fm-modal', 'data-dialog': '1' }, [box]);
      function zu(w) { document.removeEventListener('keydown', taste, true); back.remove(); if (vorher && vorher.focus) vorher.focus(); res(w); }
      function taste(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zu(null); }
        else if (e.key === 'Tab') {
          var f = $$('button', box), i = f.indexOf(document.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
          else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
        }
      }
      box.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button[data-wert]'); if (b) { var w = b.getAttribute('data-wert'); zu(w === '__null' ? null : w); } });
      document.addEventListener('keydown', taste, true);
      document.body.appendChild(back);
      var erst = knoepfe.filter(function (b) { return /primaer/.test(b.className); })[0] || knoepfe[0];
      erst.focus();
    });
  }

  /* ---------- imágenes: solo jpeg / png / webp, reescaladas al tamaño que pide su marco ---------- */
  var ALFA_MIN = 0.005;                    // fracción de píxeles transparentes desde la cual la imagen conserva su transparencia
  function bildLaden(src) { return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { rej(new Error('bild')); }; i.src = src; }); }
  // lado largo máximo que se guarda: el doble del lado largo impreso del marco a 300 dpi (margen para el zoom)
  function bildMax(slot) { var r = slot && slot.rahmen; return r ? N.bild.maxSeite(r.w, r.h, 2, 600, 3600) : MAXBILDPX; }
  function leinwand(w, hh) { var c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, hh); return c; }
  function bildHatAlfa(img, w, hh) {
    try {
      var k = Math.min(1, 256 / Math.max(w, hh)), c = leinwand(Math.round(w * k), Math.round(hh * k)), x = c.getContext('2d');
      x.drawImage(img, 0, 0, c.width, c.height);
      return N.bild.alfaAnteil(x.getImageData(0, 0, c.width, c.height).data) >= ALFA_MIN;
    } catch (e) { return false; }
  }
  // reduce por mitades hasta el tamaño final (mejor nitidez que un solo salto) y sin tocar nunca más pixeles de los necesarios
  function bildVerkleinern(img, w, hh, k, alfa) {
    var zw = Math.max(1, Math.round(w * k)), zh = Math.max(1, Math.round(hh * k)), q = img, qw = w, qh = hh;
    while (qw / 2 >= zw && qh / 2 >= zh) {
      var nw = Math.ceil(qw / 2), nh = Math.ceil(qh / 2), c = leinwand(nw, nh), cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high'; cx.drawImage(q, 0, 0, nw, nh);
      if (q !== img) { q.width = 0; q.height = 0; }
      q = c; qw = nw; qh = nh;
    }
    var out = leinwand(zw, zh), ox = out.getContext('2d');
    if (!alfa) { ox.fillStyle = '#ffffff'; ox.fillRect(0, 0, zw, zh); }
    ox.imageSmoothingQuality = 'high'; ox.drawImage(q, 0, 0, zw, zh);
    if (q !== img) { q.width = 0; q.height = 0; }
    return out;
  }
  // -> {url, w, h, alfa}. Con transparencia real se guarda WebP/PNG (sin caja blanca ni negra); si no, JPEG. Si pesa de más, baja el tamaño un 20 % y repite.
  function bildKodieren(img, mime, max) {
    var w = img.naturalWidth, hh = img.naturalHeight;
    if (!w || !hh) throw new Error('bild');
    var alfa = /^image\/(png|webp)$/.test(mime) && bildHatAlfa(img, w, hh), k = N.bild.skala(w, hh, max), url = '', cv = null;
    for (var i = 0; i < 7; i++) {
      if (cv) { cv.width = 0; cv.height = 0; }
      cv = bildVerkleinern(img, w, hh, k, alfa);
      if (alfa) { url = cv.toDataURL('image/webp', 0.88); if (!/^data:image\/webp/.test(url)) url = cv.toDataURL('image/png'); }
      else url = cv.toDataURL('image/jpeg', 0.85);
      if (url.length <= D.MAXBILD * 0.92) break;
      k *= 0.8;
    }
    var res = { url: url, w: cv.width, h: cv.height, alfa: alfa };
    cv.width = 0; cv.height = 0;
    return res;
  }
  // -> Promise<{url, w, h, alfa}>. Se lee con un enlace temporal (sin cargar el archivo entero como texto) para que una foto de 15 MB no cuelgue la pestaña.
  function bildAusDatei(file, max) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) { rej(new Error('typ')); return; }
      var u = URL.createObjectURL(file);
      bildLaden(u).then(function (img) {
        var w = img.naturalWidth, hh = img.naturalHeight;
        if (file.type === 'image/jpeg' && file.size <= 1.5 * 1048576 && Math.max(w, hh) <= max) {      // JPEG liviano y dentro del límite: se conserva tal cual
          var fr = new FileReader();
          fr.onerror = function () { rej(new Error('lesen')); };
          fr.onload = function () { res({ url: String(fr.result), w: w, h: hh, alfa: false }); };
          fr.readAsDataURL(file); return;
        }
        res(bildKodieren(img, file.type, max));
      }).catch(function () { rej(new Error('lesen')); }).then(function () { URL.revokeObjectURL(u); });
    });
  }
  // una imagen ya guardada (documento importado): solo se reduce si pasa del tamaño que pide su marco
  function bildNormalisieren(src, max) {
    return bildLaden(src).then(function (img) {
      if (!img.naturalWidth || !img.naturalHeight) throw new Error('bild');
      if (Math.max(img.naturalWidth, img.naturalHeight) <= max) return src;
      return bildKodieren(img, (/^data:(image\/[a-z]+)/.exec(src) || [])[1] || 'image/jpeg', max).url;
    });
  }
  function dokumentBilder(R, doc) {
    var tareas = [];
    R.slots.forEach(function (s) {
      if (s.typ !== 'i' || !doc.daten[s.id]) return;
      tareas.push(bildNormalisieren(doc.daten[s.id], bildMax(s)).then(function (u) { doc.daten[s.id] = u; }));
    });
    return Promise.all(tareas).then(function () { return doc; });
  }

  /* ---------- exportar / backup ---------- */
  function herunterladen(name, text) {
    var blob = new Blob([text], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function sicherungsHinweis(store) {           // -> Promise<'alt'|'nie'|null>
    return Promise.all([store.meta('letzterExport'), store.liste()]).then(function (r) {
      var letzter = r[0], docs = r[1];
      if (!docs.length) return null;
      var jetzt = Date.now(), SIEBEN = 7 * 86400000;
      if (letzter) return (jetzt - Date.parse(letzter) > SIEBEN) ? 'alt' : null;
      var aelteste = docs.reduce(function (m, d) { return d.erstellt < m ? d.erstellt : m; }, docs[0].erstellt);
      return (jetzt - Date.parse(aelteste) > SIEBEN) ? 'nie' : null;
    });
  }
  function exportDatei(R, doc) {
    var S = D.anwenden(R, doc.daten);
    var t = D.titel(R, S, '').replace(/^ /, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    return 'miselia-' + R.formato + '-' + (t || doc.id.slice(0, 8)) + '.json';
  }
  function lesen(file) {
    return new Promise(function (res, rej) {
      if (file.size > D.MAXDATEI) { rej(new Error('zu-gross')); return; }
      var fr = new FileReader(); fr.onerror = function () { rej(new Error('kein-text')); }; fr.onload = function () { res(String(fr.result)); }; fr.readAsText(file);
    });
  }
  function importMeldung(n, uebersprungen) {
    var t = n === 0 ? '' : (n === 1 ? T.bib.importOk1 : fmtT(T.bib.importOkN, { n: n }));
    if (uebersprungen) t += (t ? ' ' : '') + fmtT(T.bib.importUebersprungen, { n: uebersprungen });
    return t;
  }
  function importGrund(res) { return fmtT(T.import[res.fehler] || T.import.json, { detail: res.detail || '' }); }

  /* =================================================================
     Página de un formato
     ================================================================= */
  function startFormat() {
    var fmt = document.body.getAttribute('data-formato'), R = D.fuerSprache(root.Dokumente.slots[fmt], LANG), TF = T.formate[fmt];
    var params = new URLSearchParams(location.search);
    var modusLeer = params.get('leer') === '1';
    var nurLesen = params.get('modus') === 'lesen';                                  // vista previa de la biblioteca: la hoja sola, de solo lectura (nada se guarda, no se gasta ningún número)
    var autoDruck = !nurLesen && !modusLeer && params.get('drucken') === '1';        // «Descargar PDF» de la biblioteca: el mismo flujo de «PDF erstellen», al abrir
    var zurueckLang = N.PUBLICADOS.indexOf(params.get('zurueck')) >= 0 ? params.get('zurueck') : LANG;                // la biblioteca de origen (el documento puede estar en otro idioma)
    var druckZurueck = false;                                                        // tras imprimir desde la biblioteca, se vuelve a ella
    var themaStart = (params.get('ansicht') === 'hell' && R.hell) ? 'hell' : 'original';       // la versión clara solo existe en los idiomas que la traen (de)
    var persistieren = !modusLeer && !nurLesen;
    if (nurLesen) document.body.classList.add('fm-lesen');
    var form, doc = $('#doc'), vorschau = $('#vorschau'), aside = $('#formular');
    var statusEl, hinweisEl, bannerEl, ueberEl, offenEl, letzteFelder = [], pruefTimer = null;
    var offen = {};                              // campos sin resolver (ambiguos o con error): no entran al documento, y por eso no se imprime hasta resolverlos
    var titelOriginal = TF.docTitel || (T.app.name + ' · ' + TF.titel);
    var S = {}, typen = {}, store = null, recId = null, erstellt = null;
    var auto = { worten: true }, posSichtbar = R.grundPos || 0;
    var lokal = root.Speicher.lokal, REGS = {};
    Object.keys(root.Dokumente.slots).forEach(function (k) { REGS[k] = D.fuerSprache(root.Dokumente.slots[k], LANG); });
    var steuerOffen = false;                     // M15: el documento cambió de emisor y la tasa quedó vacía: el aviso sigue hasta que la persona la toque
    var spracheGewechselt = false;               // el documento abierto se llenó en el otro idioma: se pasa a este y se guarda así
    var serienStand = {}, kunden = [], nrVerbraucht = false;      // consecutivo, lista de clientes, ¿el número de este documento ya salió de la serie?
    // formulario guiado: pasos (secciones), bloques plegables, paso actual
    var kundeZuletzt = null, schr = R.schritte, secs = [], falten = {}, schrittIx = 0, besucht = {}, startSchritt = 0, posZeigen = 1;
    var indikatorEl = null, ansageEl = null, navZurueck = null, navWeiter = null, navVorschau = null, mehrBtn = null, mehrPanel = null, avisenEl = null, aktivNode = null;
    var chips = [], summeRows = [];
    var anzeigen = {};                           // cache de elementos del documento
    var timer = null, speichernLaeuft = Promise.resolve(), schmutzig = false, speicherFehler = false, aenderung = 0;

    D.felder(R).forEach(function (f) { typen[f.key] = f.typ; });
    document.title = titelOriginal;
    doc.setAttribute('aria-label', TF.docLabel);
    vorschau.setAttribute('aria-label', TF.vorschauLabel);

    /* ---------- textos de un slot ---------- */
    function ets(id) { return (TF.felder[id] && TF.felder[id].etikett) || id; }
    function phForm(id) { return phText(TF.felder[id] && TF.felder[id].platzhalter); }
    function phDoc(el) {
      var id = el.getAttribute('data-slot') || el.getAttribute('data-calc'), teil = el.getAttribute('data-teil');
      if (teil && TF.pos) return phText(TF.pos[teil].platzhalter);
      var e = TF.felder[id]; if (!e) return '';
      return phText(e.dok !== undefined ? e.dok : e.platzhalter);
    }

    /* ---------- cuentas y vista ---------- */
    function rechnen() { return R.rechnen(N, S); }
    function anzeige(key, typ, slot) {
      var v = S[key];
      if (v === undefined || v === null) v = '';
      switch (typ) {
        case 'd': return N.formatDatum(v);
        case 'p': return v ? v + N.pctSuf() : '';
        case 'r': case 'i': return '';
        default:
          if (slot && slot.regel && slot.regel.handle && v) return '@' + String(v).replace(/^@/, '');
          if (slot && slot.regel && slot.regel.gleichWie && !String(v).trim()) return S[slot.regel.gleichWie] || '';
          return String(v);
      }
    }
    function vorschlagWorten(calc) {
      var c = calc.total ? N.cents(calc.total) : null;
      return c === null ? '' : N.inWorten(c, S.waehrung);
    }

    var slotKnoten = $$('[data-slot]', doc), calcKnoten = $$('[data-calc]', doc), origSrc = new Map();
    slotKnoten.concat(calcKnoten).forEach(function (el) { el.setAttribute('data-ph', phDoc(el)); });
    slotKnoten.forEach(function (el) {
      var id = el.getAttribute('data-slot'), s = D.slotPorId(R, id);
      if (s && s.typ === 'a' && !/\b(ml|w|multi)\b/.test(el.className)) el.style.whiteSpace = 'pre-line';
      if (el.getAttribute('data-art') === 'foto') origSrc.set(el, el.getAttribute('src'));
    });

    function keyVon(el) { var id = el.getAttribute('data-slot'), teil = el.getAttribute('data-teil'); return teil ? id + '.' + teil : id; }
    function webHref(v) {
      var w = String(v || '').replace(/\s+/g, '').replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^www\./i, '');
      if (!w || /["'<>\\]/.test(w)) return '';
      return 'https://www.' + encodeURI(w);
    }
    /* ---------- imágenes dentro de su marco: «llenar» o «completa», con enfoque y zoom ----------
       El documento solo recibe capas con CSS (cover / contain y porcentajes): no depende del zoom de la hoja ni del papel.
       El fondo suave de «completa» es una versión pequeña y desenfocada de la propia imagen (hecha una vez, sin filtros CSS que el PDF no respeta). */
    var bildInfos = {}, bildOffen = {}, bzFrame = {}, bzMass = {}, RAND_STD = 10;      // RAND_STD: desviación máxima del borde para llamarlo «de un solo tono»
    // Fondo suave de «imagen completa»: la imagen entera dentro de un lienzo con la forma del marco, con sus filas/columnas de borde prolongadas
    // hasta el marco y desenfocado. Así el color de arriba y abajo continúa el borde de la foto (sin corte). -> {url, rand}
    // rand = true si el borde de la foto es de un solo tono (fondo blanco, negro o de estudio): entonces la foto y su fondo son una sola pieza lisa.
    function bildFon(img, w, hh, rd) {
      try {
        var bw = rd ? rd.w : 1, bh = rd ? rd.h : 1;
        var cw = bw >= bh ? 128 : Math.max(8, Math.round(128 * bw / bh)), chh = bw >= bh ? Math.max(8, Math.round(128 * bh / bw)) : 128;
        var k = Math.min(cw / w, chh / hh), iw = Math.max(1, Math.round(w * k)), ih = Math.max(1, Math.round(hh * k));
        var mini = leinwand(iw, ih), mx = mini.getContext('2d'); mx.drawImage(img, 0, 0, iw, ih);
        var c = leinwand(cw, chh), x = c.getContext('2d'), ox = Math.round((cw - iw) / 2), oy = Math.round((chh - ih) / 2);
        x.drawImage(mini, ox, oy);
        if (oy > 0) { x.drawImage(mini, 0, 0, iw, 1, ox, 0, iw, oy); x.drawImage(mini, 0, ih - 1, iw, 1, ox, oy + ih, iw, chh - oy - ih); }
        if (ox > 0) { x.drawImage(c, ox, 0, 1, chh, 0, 0, ox, chh); x.drawImage(c, ox + iw - 1, 0, 1, chh, ox + iw, 0, cw - ox - iw, chh); }
        var md = mx.getImageData(0, 0, iw, ih).data, n = 0, su = [0, 0, 0], sq = [0, 0, 0];
        function pix(px, py) { var o = (py * iw + px) * 4; for (var q = 0; q < 3; q++) { su[q] += md[o + q]; sq[q] += md[o + q] * md[o + q]; } n++; }
        for (var i = 0; i < iw; i++) { pix(i, 0); pix(i, ih - 1); }
        for (var j = 1; j < ih - 1; j++) { pix(0, j); pix(iw - 1, j); }
        var sd = 0; for (var q = 0; q < 3; q++) sd = Math.max(sd, Math.sqrt(Math.max(0, sq[q] / n - Math.pow(su[q] / n, 2))));
        if (sd < RAND_STD) {                  // fondo liso: un color PLANO, el promedio del borde de la foto (sin foto desenfocada detrás)
          var col = 'rgb(' + [0, 1, 2].map(function (q) { return Math.round(su[q] / n); }).join(',') + ')';
          return { url: '', rand: true, color: col, asp: bw / bh };
        }
        var dd = x.getImageData(0, 0, cw, chh);
        N.bild.weichzeichnen(dd.data, cw, chh, Math.max(4, Math.round(Math.max(cw, chh) / 9)));
        x.putImageData(dd, 0, 0);
        return { url: c.toDataURL('image/jpeg', 0.82), rand: false, color: '', asp: bw / bh };
      } catch (e) { return { url: '', rand: false, color: '', asp: 0 }; }
    }
    // medidas y fondo suave de la imagen guardada; al llegar redibuja (una vez) la hoja y el control
    function bildInfoHolen(key) {
      var src = S[key];
      if (!src) return Promise.resolve(null);
      var alt = bildInfos[key];
      if (alt && alt.src === src) return Promise.resolve(alt);
      if (bildOffen[key] && bildOffen[key].src === src) return bildOffen[key].p;
      var sl = D.slotPorId(R, key), p = bildLaden(src).then(function (img) {
        var w = img.naturalWidth, hh = img.naturalHeight, alfa = /^data:image\/(png|webp)/.test(src), f = alfa ? { url: '', rand: false, color: '', asp: 0 } : bildFon(img, w, hh, bzEff(key, sl && sl.rahmen));
        return { src: src, w: w, h: hh, alfa: alfa, fon: f.url, rand: f.rand, color: f.color, fonAsp: f.asp, img: img };
      }, function () { return { src: src, w: 0, h: 0, alfa: false, fon: '', rand: false, color: '', fonAsp: 0, img: null }; }).then(function (info) {
        bildInfos[key] = info;
        if (bildOffen[key] && bildOffen[key].p === p) delete bildOffen[key];
        if (S[key] === src) { rendern(); bzUi(key); }
        return info;
      });
      bildOffen[key] = { src: src, p: p };
      return p;
    }
    function bildBereit() { return Promise.all(Object.keys(bildOffen).map(function (k) { return bildOffen[k].p; })); }
    // Medida del marco: el ancho impreso es el del registro; el alto sale de la caja real de la hoja (el marco de la Offerte se estira con el texto
    // de la lista y es más bajo en la versión «hell»). Con la vista previa cerrada (celular) la hoja se muestra fuera de pantalla solo para medirla; si aun así no hay caja, se usa la del registro.
    function bzEff(key, rd) {
      var m = bzMass[key];
      return rd ? { w: rd.w, h: m ? m.h : rd.h, form: rd.form, modus: rd.modus, fx: rd.fx, fy: rd.fy, zoom: rd.zoom } : null;
    }
    // Se mide con la hoja a tamaño real (--zoom 1, como al imprimir): a la escala de la vista previa del celular (~0,47) el texto se acomoda distinto
    // y el alto del marco cambia hasta un 5 %. Con la vista previa cerrada (celular) la hoja se muestra fuera de pantalla solo durante la medida.
    function bzMessen(key, rd, inn) {
      var zoom = doc.style.getPropertyValue('--zoom'), cerrada = false, b;
      doc.style.setProperty('--zoom', '1');
      b = inn.getBoundingClientRect();
      if (!(b.width > 0 && b.height > 0)) { cerrada = true; document.body.classList.add('bz-mess'); b = inn.getBoundingClientRect(); }
      if (b.width > 0 && b.height > 0) bzMass[key] = { h: rd.w * b.height / b.width };
      if (cerrada) document.body.classList.remove('bz-mess');
      if (zoom) doc.style.setProperty('--zoom', zoom); else doc.style.removeProperty('--zoom');
    }
    function bzWerte(eff, info) {
      return N.bild.rahmen(info.w, info.h, eff.w, eff.h, { modus: S[eff.modus], fx: S[eff.fx], fy: S[eff.fy], zoom: S[eff.zoom], alfa: info.alfa, form: eff.form });
    }
    function bzKind(host) { for (var i = 0; i < host.children.length; i++) if (host.children[i].classList.contains('bz-in')) return host.children[i]; return null; }
    function bzSicher(host) {
      var inn = bzKind(host);
      if (!inn) {
        inn = h('div', { class: 'bz-in' }, [h('span', { class: 'bz-fon' }), h('span', { class: 'bz-velo' }), h('span', { class: 'bz-img' })]);
        host.insertBefore(inn, host.firstChild);
      }
      return inn;
    }
    function bzEbenen(host, key, rd, info, alt, medir) {
      var inn = bzSicher(host);
      if (medir) bzMessen(key, rd, inn);
      var eff = bzEff(key, rd);
      if (!info.alfa && info.img && Math.abs((info.fonAsp || 0) - eff.w / eff.h) > 0.015) {          // el marco cambió de proporción: se rehace el fondo
        var f = bildFon(info.img, info.w, info.h, eff);
        info.fon = f.url; info.rand = f.rand; info.color = f.color; info.fonAsp = f.asp;
      }
      var r = bzWerte(eff, info), fon = inn.children[0], bi = inn.children[2], st = bi.style, comp = r.modus === 'completa';
      if (inn.getAttribute('data-modus') !== r.modus) inn.setAttribute('data-modus', r.modus);
      if (inn._src !== info.src) { st.backgroundImage = 'url("' + info.src + '")'; inn._src = info.src; }
      var fonUrl = comp && info.fon ? info.fon : '';
      if (inn._fon !== fonUrl) { fon.style.backgroundImage = fonUrl ? 'url("' + fonUrl + '")' : ''; inn._fon = fonUrl; if (fonUrl) inn.setAttribute('data-fon', '1'); else inn.removeAttribute('data-fon'); }
      var plano = comp && info.rand ? info.color : '';                      // fondo liso: la foto y su fondo son un solo color plano
      if (inn._plano !== plano) { inn.style.backgroundColor = plano; inn._plano = plano; }
      var ma = '', vb = '';
      if (r.modus === 'llenar') {            // la capa mide z % del marco y se corre para que el punto elegido quede donde está en el marco
        st.width = r.zoom + '%'; st.height = r.zoom + '%';
        st.left = ((100 - r.zoom) * r.fx / 100) + '%'; st.top = ((100 - r.zoom) * r.fy / 100) + '%';
        st.backgroundSize = 'cover'; st.backgroundPosition = r.fx + '% ' + r.fy + '%';
      } else {                               // completa: la capa mide lo que mide la imagen entera; su borde se funde con el fondo (sin corte duro)
        var cw = Math.min(100, r.breite), ch = Math.min(100, r.hoehe), eje = ch < 99.5 ? 'to bottom' : (cw < 99.5 ? 'to right' : '');
        if (!info.alfa && info.fon && eje) {      // el velo del fondo crece desde el borde de la foto hacia el borde del marco: sin escalón de color
          var q1 = eje === 'to bottom' ? (100 - ch) / 2 : (100 - cw) / 2;
          vb = 'linear-gradient(' + eje + ',var(--bz-velo) 0,transparent ' + q1 + '%,transparent ' + (100 - q1) + '%,var(--bz-velo) 100%)';
        }
        if (!info.alfa && (info.fon || info.rand) && eje) ma = 'linear-gradient(' + eje + ',transparent 0,#000 7%,#000 93%,transparent 100%)';
        st.width = cw + '%'; st.height = ch + '%'; st.left = ((100 - cw) / 2) + '%'; st.top = ((100 - ch) / 2) + '%';
        st.backgroundSize = 'contain'; st.backgroundPosition = 'center';
      }
      var vl = inn.children[1];
      if (vl._bg !== vb) { vl.style.background = vb; vl._bg = vb; }
      if (bi._ma !== ma) { st.setProperty('-webkit-mask-image', ma || 'none'); st.setProperty('mask-image', ma || 'none'); bi._ma = ma; }
      if (alt !== undefined) { inn.setAttribute('role', 'img'); inn.setAttribute('aria-label', alt); }
      return r;
    }
    function bildZeichnen(host, key, slot, alt, medir) {
      var rd = slot.rahmen, inn = bzKind(host);
      if (!S[key]) { host.classList.remove('has'); if (inn) inn.remove(); return; }
      host.classList.add('has');
      inn = bzSicher(host);
      if (medir || !bzMass[key]) bzMessen(key, rd, inn);          // en cada tecla no se mide: lo hace bzNach al terminar
      var info = bildInfos[key];
      if (!info || info.src !== S[key]) { bildInfoHolen(key); return; }
      bzEbenen(host, key, rd, info, alt, false);
    }
    // vuelve a dibujar todas las imágenes con la caja real del momento (cambio de tema «hell», vista previa que se abre)
    function bzAlle() {
      slotKnoten.forEach(function (el) {
        var art = el.getAttribute('data-art'); if (art !== 'bild' && art !== 'foto') return;
        var id = el.getAttribute('data-slot'), sl = D.slotPorId(R, id); if (!sl || !sl.rahmen || !S[id]) return;
        bildZeichnen(art === 'bild' ? el : el.parentNode, id, sl, art === 'foto' ? el.getAttribute('alt') : undefined, true);
        bzUi(id);
      });
    }
    // al final de cada redibujo: si el texto de la hoja estiró o encogió el marco, la imagen se vuelve a encuadrar con la caja de ahora
    function bzNach() {
      slotKnoten.forEach(function (el) {
        var art = el.getAttribute('data-art'); if (art !== 'bild' && art !== 'foto') return;
        var id = el.getAttribute('data-slot'), sl = D.slotPorId(R, id); if (!sl || !sl.rahmen || !S[id]) return;
        var host = art === 'bild' ? el : el.parentNode, inn = bzKind(host); if (!inn) return;
        var m = bzMass[id], vor = m ? m.h : 0;
        bzMessen(id, sl.rahmen, inn);
        if (m && bzMass[id] && Math.abs(bzMass[id].h - vor) < 0.3) return;
        if (!bzMass[id]) return;
        bildZeichnen(host, id, sl, art === 'foto' ? el.getAttribute('alt') : undefined, false);
        bzUi(id);
      });
    }
    var bzNachT = 0;                       // mientras se escribe, una sola medida al terminar (medir obliga a recomponer la hoja)
    function bzNachPlan() { if (bzNachT) clearTimeout(bzNachT); bzNachT = setTimeout(function () { bzNachT = 0; bzNach(); }, 150); }
    function bzSetzen(key, w) {            // w: {modus, fx, fy, zoom} -> estado (texto)
      var slot = D.slotPorId(R, key), rd = slot && slot.rahmen; if (!rd) return;
      ['modus', 'fx', 'fy', 'zoom'].forEach(function (n) { if (w[n] !== undefined) S[rd[n]] = String(w[n]); });
    }
    function bzRuecksetzen(key) { bzSetzen(key, { modus: '', fx: 50, fy: 50, zoom: 100 }); }
    function bzAnwenden(key) { nachAenderung(key); bzUi(key); }
    function bzPlan(key) {                 // mientras se arrastra, un redibujo por cuadro
      if (bzFrame[key]) return;
      bzFrame[key] = requestAnimationFrame(function () { bzFrame[key] = 0; bzAnwenden(key); });
    }
    function bzBlock(key, slot) {
      var rd = slot.rahmen, bid = 'bz-' + key;
      var modos = ['auto', 'llenar', 'completa'].map(function (m) {
        return h('button', { type: 'button', class: 'fm-btn klein bz-modo', 'data-aktion': 'bz-modus', 'data-key': key, 'data-m': m, 'aria-pressed': 'false', text: T.bz[m] });
      });
      var pick = h('div', { class: 'bz-pick bz-' + rd.form, id: bid + '-pick', tabindex: '0', role: 'group', 'data-key': key, 'aria-label': T.bz.vista, 'aria-describedby': bid + '-mover ' + bid + '-pt' }, [h('span', { class: 'bz-punkt', 'aria-hidden': 'true' })]);
      pick.style.aspectRatio = rd.w + ' / ' + rd.h;                        // se corrige con la caja real en cuanto hay imagen (bzUi)
      var zoom = h('input', { type: 'range', min: String(N.bild.ZMIN), max: String(N.bild.ZMAX), step: '5', value: String(N.bild.ZMIN), id: bid + '-zoom', 'data-bz-zoom': key });
      return h('div', { class: 'bz', id: bid, hidden: true }, [
        h('p', { class: 'bz-hint', id: bid + '-hint', role: 'status', 'aria-live': 'polite' }),
        h('p', { class: 'bz-warn', id: bid + '-warn', role: 'status', 'aria-live': 'polite', hidden: true }),
        h('details', { class: 'bz-det' }, [
          h('summary', { text: T.bz.titel }),
          h('div', { class: 'bz-cuerpo' }, [
            h('div', { class: 'bz-modos', role: 'group', 'aria-label': T.bz.modo }, modos),
            pick,
            h('p', { class: 'bz-mover', id: bid + '-mover', text: T.bz.mover }),
            h('span', { class: 'bz-vh', id: bid + '-pt', 'aria-live': 'polite' }),
            h('label', { class: 'bz-zoom', for: bid + '-zoom' }, [h('span', { text: T.bz.zoom }), zoom, h('output', { id: bid + '-zv', 'aria-hidden': 'true' })])
          ])
        ])
      ]);
    }
    // estado del control: botones, enfoque, zoom, texto de ayuda y aviso de resolución
    function bzUi(key) {
      var blk = $('#bz-' + key, form); if (!blk) return;
      var slot = D.slotPorId(R, key), rd = slot && slot.rahmen, src = S[key];
      blk.hidden = !src || !rd; if (blk.hidden) return;
      var info = bildInfos[key];
      if (!info || info.src !== src) { bildInfoHolen(key); return; }
      var pick = $('.bz-pick', blk), eff = bzEff(key, rd), r = bzEbenen(pick, key, rd, info), llena = r.modus === 'llenar';
      var asp = eff.w + ' / ' + eff.h; if (pick._asp !== asp) { pick.style.aspectRatio = asp; pick._asp = asp; }
      $$('.bz-modo', blk).forEach(function (b) {
        var m = b.getAttribute('data-m'), an = m === 'auto' ? r.auto : (!r.auto && r.modus === m);
        b.setAttribute('aria-pressed', an ? 'true' : 'false'); b.classList.toggle('an', an);
      });
      pick.classList.toggle('aus', !llena); pick.setAttribute('aria-disabled', llena ? 'false' : 'true');
      var pt = $('.bz-punkt', pick); pt.style.left = r.fx + '%'; pt.style.top = r.fy + '%';
      var ptTxt = llena ? fmtT(T.bz.punto, { x: Math.round(r.fx), y: Math.round(r.fy) }) : '';
      var vh = $('#bz-' + key + '-pt', blk); if (vh.textContent !== ptTxt) vh.textContent = ptTxt;
      var zi = $('[data-bz-zoom]', blk); zi.disabled = !llena; if (zi.value !== String(r.zoom)) zi.value = String(r.zoom);
      $('#bz-' + key + '-zv', blk).textContent = fmtT(T.bz.zoomValor, { n: Math.round(r.zoom) });
      var hint;
      if (r.alfa && !llena) hint = T.bz.hintAlfa;
      else if (r.auto) hint = llena ? T.bz.hintAutoLlena : fmtT(T.bz.hintAutoCompleta, { foto: T.bz.fotoDe[N.bild.formaBild(info.w, info.h)], marco: T.bz.marcoDe[rd.form] });
      else hint = llena ? T.bz.hintLlena : T.bz.hintCompleta;
      var hi = $('#bz-' + key + '-hint', blk); if (hi.textContent !== hint) hi.textContent = hint;
      var dpi = N.bild.dpi(info.w, info.h, eff.w, eff.h, r.modus, r.zoom), baja = info.w > 0 && dpi > 0 && dpi < N.bild.DPI_MIN;
      var wa = $('#bz-' + key + '-warn', blk), wt = baja ? fmtT(T.bz.baja, { n: N.bild.breiteNoetig(info.w, info.h, eff.w, eff.h, r.modus, r.zoom) }) : '';
      wa.hidden = !baja; if (wa.textContent !== wt) wa.textContent = wt;
    }
    function bzZiehen(p, e) {
      var b = p.getBoundingClientRect(); if (!b.width || !b.height) return;
      var fx = Math.round(N.bild.zahl((e.clientX - b.left) / b.width * 100, 0, 100, 50)), fy = Math.round(N.bild.zahl((e.clientY - b.top) / b.height * 100, 0, 100, 50));
      bzSetzen(p.getAttribute('data-key'), { fx: fx, fy: fy }); bzPlan(p.getAttribute('data-key'));
    }

    // Texto de un campo del documento. El número de empresa suizo («CHE-483.014.160») va siempre dentro de un <span> con white-space:nowrap: no se parte entre líneas
    // (el estilo se pone por CSSOM, no como atributo, para que la CSP de la página lo admita; el texto sigue entrando por textContent / nodos de texto).
    var UID = /CHE-\d{3}\.\d{3}\.\d{3}/;
    function textoEn(el, t) {
      var m = UID.exec(t), tiene = !!el.querySelector('span[data-uid]');
      if (!m) { if (el.textContent !== t || tiene) el.textContent = t; return; }
      if (el.textContent === t && tiene) return;
      el.textContent = '';
      if (m.index) el.appendChild(document.createTextNode(t.slice(0, m.index)));
      var sp = document.createElement('span'); sp.setAttribute('data-uid', '1'); sp.style.whiteSpace = 'nowrap'; sp.textContent = m[0]; el.appendChild(sp);
      if (m.index + m[0].length < t.length) el.appendChild(document.createTextNode(t.slice(m.index + m[0].length)));
    }

    function rendern() {
      var calc = rechnen();
      slotKnoten.forEach(function (el) {
        var id = el.getAttribute('data-slot'), s = D.slotPorId(R, id), art = el.getAttribute('data-art'), link = el.getAttribute('data-link'), key = keyVon(el), typ = typen[key];
        if (art === 'radio') { $$('.chk[data-chk]', el).forEach(function (c) { c.classList.toggle('on', S[id] === c.getAttribute('data-chk')); }); return; }
        if (art === 'bild') {
          if (s && s.rahmen) bildZeichnen(el, id, s);
          else if (S[id]) { el.style.backgroundImage = 'url("' + S[id] + '")'; el.classList.add('has'); }
          else { el.style.backgroundImage = ''; el.classList.remove('has'); }
          return;
        }
        if (art === 'foto') {
          var neu = S[id] || origSrc.get(el);
          if (el.getAttribute('src') !== neu) el.setAttribute('src', neu);
          var nm = S.meister_name || ''; el.setAttribute('alt', (nm ? nm : '') + (el.getAttribute('data-alt-nach') || ''));
          if (s && s.rahmen) bildZeichnen(el.parentNode, id, s, el.getAttribute('alt'));
          return;
        }
        var t = anzeige(key, typ, s);
        textoEn(el, t);
        el.classList.toggle('ok', t.trim() !== '');
        if (link) {
          var v = S[id] || '', href = '';
          if (link === 'web') href = webHref(v);
          else if (link === 'mail') { var m = String(v).replace(/\s+/g, ''); href = m && !/["'<>\\]/.test(m) ? 'mailto:' + encodeURI(m) : ''; }
          else if (link === 'ig') { var u = String(v).replace(/^@/, '').trim(); href = /^[A-Za-z0-9._]{1,30}$/.test(u) ? 'https://www.instagram.com/' + u : ''; }
          if (href) el.setAttribute('href', href); else el.removeAttribute('href');
        }
      });
      calcKnoten.forEach(function (el) { var t = calc[el.getAttribute('data-calc')] || ''; if (el.textContent !== t) el.textContent = t; el.classList.toggle('ok', t !== ''); });
      $$('[data-calc-out]', form).forEach(function (el) { var t = calc[el.getAttribute('data-calc-out')] || ''; if (el.textContent !== t) el.textContent = t; });
      $$('[data-gleich]', form).forEach(function (el) { el.placeholder = S[el.getAttribute('data-gleich')] || phForm(el.getAttribute('data-feld')); });
      if (R.ohneSteuer) {                                                             // M13: «no responsable de IVA» → sin línea de impuestos en el formulario ni en el documento
        var ohne = S[R.ohneSteuer.flag] === R.ohneSteuer.wert;
        $$('[data-ohne-steuer]', doc).forEach(function (el) { el.hidden = ohne; });
        $$('[data-mit-ohne-steuer]', doc).forEach(function (el) { el.hidden = !ohne; });                 // la línea «No responsable de IVA.» bajo el total
        $$('[data-slot-feld="steuer_satz"],[data-calc-feld="steuer"],[data-calc-feld="zwischensumme"]', form).forEach(function (el) { el.hidden = ohne; });
      }
      var el5 = $$('tr.extra', doc);
      el5.forEach(function (tr) { var n = +(/pos(\d)/.exec(tr.querySelector('[data-slot]').getAttribute('data-slot')) || [0, 0])[1]; tr.hidden = n > posSichtbar; });
      if (fmt === 'rechnung') doc.classList.toggle('dicht', posSichtbar > (R.grundPos || 0));
      faltenAktualisieren(); chipsAktualisieren(); summeAktualisieren(); avisenAktualisieren();
      bzNachPlan();
      pruefenSpaeter();
      return calc;
    }

    /* ---------- propuestas automáticas ---------- */
    // Lo automático (fechas, pago, Menge, «total in Worten») se recalcula mientras la persona no lo corrija a mano. phase 'input': el campo
    // que se está escribiendo no se pisa. Vaciar un campo automático devuelve su valor automático (al salir del campo).
    function feldSetzen(key) {
      var el = $('[data-feld="' + key + '"]', form); if (!el) return;
      var typ = typen[key], v = S[key] === undefined ? '' : S[key], t = typ === 'd' ? N.formatDatum(v) : v;
      if (el.value !== t) el.value = t;
    }
    function nummerVorschlagen() {
      if (!R.serie) return;
      var neu = D.serieNaechste(R, lokal.serienLesen(), andereNummern, D.jahrVon(S[R.serie.datumSlot]));
      if (S[R.nummerSlot] !== neu) { S[R.nummerSlot] = neu; feldSetzen(R.nummerSlot); }
    }
    // El número sale de la serie con el primer cambio real o al imprimir (nunca al abrir en vacío). Borrar un documento no lo devuelve.
    function nummerVerbrauchen() {
      if (!R.serie || !persistieren || nrVerbraucht) return;
      nrVerbraucht = true;
      if (!D.istManuell(R, S, R.nummerSlot)) nummerVorschlagen();          // otra pestaña pudo haberlo usado entretanto
      lokal.serieVerbrauchen(R, S[R.nummerSlot]);
    }
    function autoAktualisieren(gesetzt, phase) {
      if (gesetzt) D.bearbeitet(R, S, gesetzt);
      if (R.serie && gesetzt === R.nummerSlot && phase !== 'input' && String(S[gesetzt] || '').trim() === '') nummerVorschlagen();   // vacío: vuelve la propuesta
      if (R.serie && !nrVerbraucht && gesetzt === R.serie.datumSlot && !D.istManuell(R, S, R.nummerSlot)) nummerVorschlagen();         // el año del número es el de la fecha
      // el campo que se está escribiendo, o que tiene un valor pendiente de resolver, no se pisa con el valor automático
      D.abgleichen(R, S, { ohne: (phase === 'input' || (gesetzt && offen[gesetzt])) ? gesetzt : null }).forEach(feldSetzen);
      if (fmt !== 'rechnung') return;
      var calc = rechnen(), w = vorschlagWorten(calc);
      if (gesetzt === 'total_worten') auto.worten = S.total_worten.trim() === '';
      if (auto.worten) { S.total_worten = w; var ew = $('[data-feld="total_worten"]', form); if (ew && ew.value !== w) ew.value = w; }
    }

    /* ---------- generación del formulario ---------- */
    function id_(key) { return 'f-' + key.replace(/\./g, '-'); }
    function nachricht(key) { return h('p', { class: 'fm-meld', id: 'm-' + id_(key).slice(2), role: 'status', 'aria-live': 'polite', hidden: true }); }
    function beschreibt(el, key) { el.setAttribute('aria-describedby', 'm-' + id_(key).slice(2)); }

    function eingabe(key, typ, opts) {
      opts = opts || {};
      var phv = opts.ph !== undefined ? opts.ph : phForm(key);
      var el;
      if (typ === 'a') el = h('textarea', { id: id_(key), 'data-feld': key, placeholder: phv, rows: opts.rows || 3 });
      else {
        el = h('input', { type: 'text', id: id_(key), 'data-feld': key, placeholder: phv, autocomplete: 'off' });
        if (typ === 'm' || typ === 'p') el.setAttribute('inputmode', 'decimal');
        if (typ === 'n') el.setAttribute('inputmode', 'numeric');
        if (opts.liste) el.setAttribute('list', opts.liste);
        if (opts.gleich) el.setAttribute('data-gleich', opts.gleich);
        if (typ === 'm' || typ === 'p' || typ === 'n') el.classList.add('rechts');
      }
      if (opts.max) el.setAttribute('maxlength', String(opts.max));
      beschreibt(el, key);
      return el;
    }
    function feldBlock(slot) {
      var key = slot.id, typ = slot.typ, E = TF.felder[key] || {}, wrap = h('div', { class: 'fm-f', 'data-slot-feld': key });
      var lab = h('label', { for: id_(key), text: E.etikett });
      if (typ === 'r') {
        var gid = 'l-' + key;
        wrap = h('div', { class: 'fm-f', role: 'radiogroup', 'aria-labelledby': gid, 'data-slot-feld': key });
        wrap.appendChild(h('span', { class: 'fm-lab', id: gid, text: E.etikett }));
        var rs = h('div', { class: 'fm-radios' });
        [['ja', T.akt.ja], ['nein', T.akt.nein], ['', T.akt.offenLassen]].filter(function (o) { return !(slot.zweiWege && o[0] === ''); }).forEach(function (o) {
          rs.appendChild(h('label', { class: 'fm-radio' }, [h('input', { type: 'radio', name: 'r-' + key, value: o[0], 'data-feld': key }), h('span', { text: o[1] })]));
        });
        wrap.appendChild(rs); return wrap;
      }
      if (typ === 'i') {
        var lid = 'l-' + key;
        wrap.appendChild(h('span', { class: 'fm-lab', id: lid, text: E.etikett }));
        var d = h('div', { class: 'fm-datei' }, [
          h('label', { class: 'fm-btn klein', for: id_(key) }, [T.akt.bildWaehlen, h('input', { type: 'file', id: id_(key), accept: 'image/jpeg,image/png,image/webp', 'data-bild': key, 'aria-describedby': lid })]),
          h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'bild-weg', 'data-key': key, id: 'bw-' + key, hidden: true, text: slot.standard ? T.akt.bildStandard : T.akt.bildEntfernen }),
          h('img', { class: 'fm-thumb', id: 'th-' + key, alt: '' })
        ]);
        wrap.appendChild(d);
        if (slot.rahmen) wrap.appendChild(bzBlock(key, slot));
        if (TF.notizen && TF.notizen[key]) wrap.appendChild(h('p', { class: 'fm-note', text: TF.notizen[key] }));
        wrap.appendChild(h('p', { class: 'fm-meld', id: 'm-' + key, role: 'alert', hidden: true }));
        return wrap;
      }
      wrap.appendChild(lab);
      var kundenListe = R.kunde && key === R.kunde.name && persistieren;
      var inp = eingabe(key, typ, { liste: typ === 's' ? 'dl-' + key : (kundenListe ? 'dl-kunden' : null), gleich: slot.regel && slot.regel.gleichWie, rows: typ === 'a' ? 3 : 0, max: slot.weich ? 0 : slot.max });
      if (R.serie && key === R.nummerSlot && persistieren) {            // el número lo da la serie: bloqueado hasta «korrigieren»
        inp.setAttribute('readonly', ''); inp.setAttribute('title', T.app.nummerSperre);
        wrap.appendChild(h('div', { class: 'fm-datum' }, [inp, h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'nr-korrigieren', 'aria-label': T.akt.nrKorrigierenFuer, text: T.akt.nrKorrigieren })]));
      } else if (typ === 'd') {
        var kal = h('input', { type: 'date', class: 'fm-kal-in', tabindex: '-1', 'aria-hidden': 'true', 'data-kal': key });
        wrap.appendChild(h('div', { class: 'fm-datum' }, [inp, h('button', { type: 'button', class: 'fm-kal', 'data-aktion': 'kalender', 'data-key': key, 'aria-label': fmtT(T.app.kalenderFuer, { feld: E.etikett }), title: T.app.kalender, text: '▦' }), kal]));
      } else wrap.appendChild(inp);
      if (typ === 's') {
        var opts = (slot.regel && slot.regel.vorschlag) || [];
        wrap.appendChild(h('datalist', { id: 'dl-' + key }, opts.map(function (o) { return h('option', { value: o }); })));
      }
      wrap.appendChild(nachricht(key));
      if (slot.max) wrap.appendChild(h('p', { class: 'fm-zaehler', id: 'z-' + id_(key).slice(2), 'data-max': slot.max, 'data-key': key, 'aria-hidden': 'true' }));
      if (key === 'total_worten') {
        wrap.appendChild(h('button', { type: 'button', class: 'fm-btn klein fm-btn-lose', 'data-aktion': 'worten-neu', text: T.akt.vorschlagNeu }));
        wrap.appendChild(h('p', { class: 'fm-note', text: TF.notizen.total_worten }));
      }
      return wrap;
    }
    function betragZeile(slot) {       // Offerte, Seite 3: 01 … 08
      var key = slot.id, E = TF.felder[key];
      var inp = eingabe(key, 'm', {});
      var row = h('div', { class: 'fm-m', 'data-slot-feld': key }, [
        h('span', { class: 'fm-n', 'aria-hidden': 'true', text: slot.zeile }),
        h('label', { for: id_(key) }, [E.etikett, h('span', { class: 'fm-sr', text: ' (CHF)' })]),
        inp, h('span', { class: 'fm-cur', 'aria-hidden': 'true', text: 'CHF' })
      ]);
      var out = h('div', { class: 'fm-m-block' }, [row, nachricht(key)]);
      return out;
    }
    function calcZeile(slot) {
      var id = slot.id, E = TF.felder[id];
      return h('div', { class: 'fm-calc' + (slot.gross ? ' total' : ''), 'data-calc-feld': id }, [h('span', { id: 'l-' + id, text: E.etikett }), h('output', { 'data-calc-out': id, 'aria-labelledby': 'l-' + id })]);
    }
    function posBlock(slot, calcSlot) {
      var n = slot.nr, key = slot.id, P = TF.pos;
      var blk = h('div', { class: 'fm-pos', 'data-pos': n, 'data-slot-feld': key });
      blk.appendChild(h('span', { class: 'fm-lab', text: fmtT(TF.position, { n: n }) }));
      var zl = h('div', { class: 'fm-pos-zeile' }, [
        h('div', { class: 'fm-f gross' }, [h('label', { for: id_(key + '.leistung'), text: P.leistung.etikett }), eingabe(key + '.leistung', 't', { liste: 'leistungen', ph: P.leistung.platzhalter })]),
        h('div', { class: 'fm-f' }, [h('label', { for: id_(key + '.menge'), text: P.menge.etikett }), eingabe(key + '.menge', 'n', { ph: P.menge.platzhalter }), nachricht(key + '.menge')]),
        h('div', { class: 'fm-f' }, [h('label', { for: id_(key + '.preis'), text: P.preis.etikett }), eingabe(key + '.preis', 'm', { ph: P.preis.platzhalter }), nachricht(key + '.preis')]),
        h('div', { class: 'fm-f fm-pos-total', 'data-calc-feld': calcSlot.id }, [h('span', { class: 'fm-lab', id: 'l-' + calcSlot.id, text: TF.zeileTotal }), h('output', { 'data-calc-out': calcSlot.id, 'aria-labelledby': 'l-' + calcSlot.id })])
      ]);
      blk.appendChild(zl);
      if (n > 1) blk.appendChild(h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'zeile-weg', 'data-nr': n, text: T.akt.zeileWeg }));
      return blk;
    }

    /* =================================================================
       Formulario guiado: los pasos salen del registro (R.schritte); cada campo del formulario vive en un solo paso
       y TODOS los campos existen en el DOM (en otro paso o plegados) para que ningún dato ni validación se pierda.
       ================================================================= */
    function slotBauen(s, parent) {
      if (!s) return;
      if (s.typ === 'pos') {
        var cs = R.slots.filter(function (x) { return x.zu === s.id; })[0];
        parent.appendChild(posBlock(s, cs));
        if (s.nr === (R.maxPos || 0)) parent.appendChild(h('button', { type: 'button', class: 'fm-btn klein', id: 'zeile-hinzu', 'data-aktion': 'zeile-hinzu', text: T.akt.zeileHinzu }));
      } else if (s.typ === 'c') parent.appendChild(calcZeile(s));
      else if (s.typ === 'm' && s.zeile) parent.appendChild(betragZeile(s));
      else parent.appendChild(feldBlock(s));
    }
    function falteKnopf(id, kind) {
      return h('button', { type: 'button', class: 'fm-falte-btn' + (kind ? ' ' + kind : ''), 'data-aktion': 'falte', 'data-falte': id, 'aria-expanded': 'false', 'aria-controls': 'fa-' + id }, [h('span', { class: 'fm-falte-t' }), h('span', { class: 'fm-falte-pfeil', 'aria-hidden': 'true', text: '▾' })]);
    }
    function falteBauen(it, parent) {
      var id = it.falte, btn = falteKnopf(id), panel = h('div', { class: 'fm-falte-panel', id: 'fa-' + id, 'data-falte': id, hidden: true });
      var wrap = h('div', { class: 'fm-falte', 'data-falte-wrap': id }, [btn, panel]);
      it.items.forEach(function (sub) { itemBauen(sub, panel); });
      if (it.standard && persistieren) panel.appendChild(h('button', { type: 'button', class: 'fm-btn klein fm-btn-lose', 'data-aktion': 'standard', text: T.akt.standard }));
      falten[id] = { def: it, btn: btn, panel: panel, auf: false };
      parent.appendChild(wrap);
    }
    // «Automatisch ausgefüllt»: chips con lo que el formulario puso solo + «ändern», que abre los campos reales
    function chipsBauen(it, parent) {
      var btn = falteKnopf('auto', 'fm-auto-btn'), panel = h('div', { class: 'fm-falte-panel', id: 'fa-auto', 'data-falte': 'auto', hidden: true });
      var liste = h('ul', { class: 'fm-chips', 'aria-labelledby': 'auto-titel' }, it.chips.map(function (id) {
        var li = h('li', { class: 'fm-chip', 'data-chip': id }); chips.push({ id: id, el: li }); return li;
      }));
      var wrap = h('div', { class: 'fm-auto fm-falte', 'data-falte-wrap': 'auto' }, [h('div', { class: 'fm-auto-kopf' }, [h('p', { class: 'fm-auto-titel', id: 'auto-titel', text: T.app.automatisch }), btn]), liste, panel]);
      it.items.forEach(function (sub) { itemBauen(sub, panel); });
      falten.auto = { def: it, btn: btn, panel: panel, auf: false };
      parent.appendChild(wrap);
    }
    function summeBauen(it, parent) {
      var dl = h('dl', { class: 'fm-summe' });
      it.zusammenfassung.forEach(function (row) {
        var dd = h('dd', { 'data-summe': row.id }), name = TF.summe[row.id] || row.id;
        dl.appendChild(h('div', { class: 'fm-summe-z' }, [h('dt', { text: name }), dd,
          h('button', { type: 'button', class: 'fm-link', 'data-aktion': 'zeige', 'data-key': row.ziel, 'aria-label': T.akt.aendern + ': ' + name, text: T.akt.aendern })]));
        summeRows.push({ row: row, dd: dd });
      });
      parent.appendChild(h('div', { class: 'fm-summe-box' }, [h('h3', { class: 'fm-h3', text: T.app.zusammenfassung }), dl]));
    }
    function avisenBauen(parent) {
      avisenEl = h('div', { class: 'fm-avisen' }, [h('h3', { class: 'fm-h3', text: T.app.avisenTitel }), h('ul', { class: 'fm-avisen-liste', 'aria-live': 'polite' })]);
      parent.appendChild(avisenEl);
    }
    function aktionenBauen(parent) {
      var box = h('div', { class: 'fm-pruef-akt' });
      if (R.hell) box.appendChild(h('button', { type: 'button', class: 'fm-btn', 'data-aktion': 'druck-hell', text: T.akt.druckHell }));
      if (fmt === 'offerte' && persistieren) box.appendChild(h('button', { type: 'button', class: 'fm-btn', 'data-aktion': 'rechnung-aus-offerte', text: T.akt.rechnungAusOfferte }));
      parent.appendChild(box);
      parent.appendChild(h('p', { class: 'fm-note', id: 'druckhinweis', text: istChromium() ? T.app.druckHinweis : T.app.druckHinweisAnderer }));
      parent.appendChild(h('p', { class: 'fm-note', text: T.app.privat }));
    }
    function itemBauen(it, parent) {
      if (typeof it === 'string') { slotBauen(D.slotPorId(R, it), parent); return; }
      if (it.zwei) { var p = h('div', { class: 'fm-zwei' }); it.zwei.forEach(function (id) { slotBauen(D.slotPorId(R, id), p); }); parent.appendChild(p); }
      else if (it.gruppe) {
        var g = h('fieldset', { class: 'fm-gruppe' }, [h('legend', { text: TF.gruppen[it.gruppe] })]);
        it.items.forEach(function (sub) { itemBauen(sub, g); }); parent.appendChild(g);
      }
      else if (it.falte) falteBauen(it, parent);
      else if (it.chips) chipsBauen(it, parent);
      else if (it.zusammenfassung) summeBauen(it, parent);
      else if (it.avisen) avisenBauen(parent);
      else if (it.aktionen) aktionenBauen(parent);
      else if (it.note) { if (TF.notizen && TF.notizen[it.note]) parent.appendChild(h('p', { class: 'fm-note', text: TF.notizen[it.note] })); }
    }

    function baueFormular() {
      // barra mínima: «‹ Alle Dokumente», «PDF erstellen» (pequeño) y «Mehr ▾». El estado va en la primera línea de abajo.
      var bar = h('div', { class: 'fm-bar' });
      bar.appendChild(h('a', { class: 'fm-btn klein fm-alle', href: bib() }, [h('span', { 'aria-hidden': 'true', text: '‹ ' }), T.app.zurBibliothek]));
      bar.appendChild(sprachSchalter(LANG, function (l) { spracheWechseln(l); }));
      bar.appendChild(h('button', { type: 'button', class: 'fm-btn klein primaer fm-pdf-klein', 'data-aktion': 'druck-original', text: T.akt.pdfErstellen }));
      mehrBtn = h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'mehr', id: 'mehr-btn', 'aria-expanded': 'false', 'aria-controls': 'mehr-panel' }, [T.app.mehr + ' ', h('span', { 'aria-hidden': 'true', text: '▾' })]);
      var pi = [];
      pi.push(h('button', { type: 'button', class: 'fm-mehr-pt', 'data-aktion': 'neu', text: T.akt.neu }));
      if (persistieren) {
        pi.push(h('button', { type: 'button', class: 'fm-mehr-pt', 'data-aktion': 'duplizieren', text: T.akt.duplizieren }));
        pi.push(h('button', { type: 'button', class: 'fm-mehr-pt', 'data-aktion': 'export', text: T.akt.exportieren }));
        if (R.serie) pi.push(h('p', { class: 'fm-mehr-note', text: T.app.exportNote }));
        pi.push(h('button', { type: 'button', class: 'fm-mehr-pt', 'data-aktion': 'import', text: T.akt.importieren }));
        pi.push(h('input', { type: 'file', id: 'importdatei', accept: '.json,application/json', hidden: true, 'aria-label': T.akt.importieren }));
      }
      if (R.vorlage) pi.push(h('a', { class: 'fm-mehr-pt', href: rec() + 'vorlagen/' + encodeURIComponent(R.vorlage), target: '_blank', rel: 'noopener', text: T.akt.vorlage }));
      if (persistieren) pi.push(h('button', { type: 'button', class: 'fm-mehr-pt loeschen', 'data-aktion': 'loeschen', text: T.akt.loeschen }));
      mehrPanel = h('div', { class: 'fm-mehr-panel', id: 'mehr-panel', role: 'group', 'aria-label': T.app.mehrMenue, hidden: true }, pi);
      bar.appendChild(h('div', { class: 'fm-mehr' }, [mehrBtn, mehrPanel]));

      // primera línea de contenido: estado de guardado y avisos globales
      var kopf = h('div', { class: 'fm-kopf' });
      statusEl = h('p', { class: 'fm-status', id: 'status', role: 'status', 'aria-live': 'polite' });
      hinweisEl = h('p', { class: 'fm-note fm-status warn links', id: 'hinweis', role: 'alert', hidden: true });
      bannerEl = h('p', { class: 'fm-banner', id: 'banner', role: 'status', hidden: true });
      ueberEl = h('p', { class: 'fm-banner ueberlauf', id: 'ueberlauf', role: 'status', hidden: true });
      offenEl = h('p', { class: 'fm-banner offen', id: 'offen', role: 'status', hidden: true });
      [statusEl, hinweisEl, bannerEl, ueberEl, offenEl].forEach(function (e) { kopf.appendChild(e); });

      // indicador de pasos
      ansageEl = h('p', { class: 'fm-sr', id: 'schritt-ansage', role: 'status', 'aria-live': 'polite' });
      indikatorEl = h('nav', { class: 'fm-schritte', 'aria-label': T.app.schritteLabel }, [h('ol', {}, schr.map(function (st, i) {
        return h('li', { class: 'fm-st', 'data-st': i }, [h('button', { type: 'button', class: 'fm-st-btn', 'data-aktion': 'schritt', 'data-nr': i }, [h('span', { class: 'fm-st-n', 'aria-hidden': 'true', text: ('0' + (i + 1)).slice(-2) }), h('span', { class: 'fm-st-t', text: TF.schritte[st.id].titel })])]);
      }))]);

      form = h('form', { class: 'fm-body', id: 'form', novalidate: true, autocomplete: 'off' });
      if (R.kunde && persistieren) form.appendChild(h('datalist', { id: 'dl-kunden' }, kunden.map(function (k) { return h('option', { value: k.name }); })));
      if (fmt === 'rechnung') form.appendChild(h('datalist', { id: 'leistungen' }, TF.leistungen.map(function (o) { return h('option', { value: o }); })));

      schr.forEach(function (st) {
        var sec = h('fieldset', { class: 'fm-seite fm-schritt', 'data-schritt': st.id, hidden: true }, [
          h('legend', {}, [h('h2', { class: 'fm-schritt-titel', id: 'h-' + st.id, tabindex: '-1', text: TF.schritte[st.id].titel })]),
          h('p', { class: 'fm-hilfe', text: TF.schritte[st.id].hilfe })
        ]);
        st.items.forEach(function (it) { itemBauen(it, sec); });
        form.appendChild(sec); secs.push(sec);
      });

      // navegación: Zurück · (Vorschau en celular) · Weiter / PDF erstellen
      navZurueck = h('button', { type: 'button', class: 'fm-btn', 'data-aktion': 'schritt-zurueck', text: T.akt.zurueck });
      navVorschau = h('button', { type: 'button', class: 'fm-btn fm-vorschau-btn', 'data-aktion': 'vorschau', text: T.app.vorschau });
      navWeiter = h('button', { type: 'button', class: 'fm-btn akzent fm-weiter', 'data-aktion': 'schritt-weiter', text: T.akt.weiter });
      var nav = h('div', { class: 'fm-nav' }, [navZurueck, navVorschau, navWeiter]);

      aside.appendChild(bar); aside.appendChild(kopf); aside.appendChild(ansageEl); aside.appendChild(indikatorEl); aside.appendChild(form); aside.appendChild(nav);
      var zur = h('button', { type: 'button', class: 'zurueck', 'data-aktion': 'zurueck', text: T.app.zurueck });
      vorschau.insertBefore(zur, vorschau.firstChild);
    }

    /* ---------- bloques plegables ---------- */
    function falteVollstaendig(f) {
      var ids = f.def.pruefe; if (!ids) return true;
      return ids.every(function (id) { return String(S[id] === undefined ? '' : S[id]).trim() !== ''; });
    }
    function falteBeschriften(id) {
      var f = falten[id], tt = T.falten[id] || {}; if (!f) return;
      var voll = falteVollstaendig(f);
      var t = f.auf ? tt.auf : ((!voll && tt.zuFehlt) ? tt.zuFehlt : tt.zu);
      var el = $('.fm-falte-t', f.btn); if (el.textContent !== t) el.textContent = t;
      f.btn.setAttribute('aria-expanded', f.auf ? 'true' : 'false');
      f.btn.classList.toggle('offen', !!f.auf); f.btn.classList.toggle('fehlt', !voll && !f.auf);
      f.panel.hidden = !f.auf;
    }
    function falteSetzen(id, auf) { var f = falten[id]; if (!f) return; f.auf = !!auf; falteBeschriften(id); }
    function faltenAktualisieren() { Object.keys(falten).forEach(falteBeschriften); }
    // al cargar y al entrar a un paso: lo que falta se abre; lo que ya tiene valores propios de la pieza también
    function faltenOeffnen(nurSchritt) {
      Object.keys(falten).forEach(function (id) {
        var f = falten[id], sec = f.panel.closest('.fm-schritt');
        if (nurSchritt !== undefined && secs.indexOf(sec) !== nurSchritt) return;
        if (f.def.pruefe && !f.def.keinAuto && !falteVollstaendig(f)) f.auf = true;
        if (f.def.oeffnetBei && f.def.oeffnetBei.some(function (k) { return String(S[k] || '').trim() !== ''; })) f.auf = true;
        falteBeschriften(id);
      });
    }

    /* ---------- chips «Automatisch ausgefüllt», resumen y avisos de la revisión ---------- */
    function chipsAktualisieren() {
      chips.forEach(function (c) {
        var s = D.slotPorId(R, c.id), v = String(anzeige(c.id, s ? s.typ : 't', s) || '').trim(), t;
        if (c.id === 'frist' && !v) { c.el.hidden = true; return; }
        c.el.hidden = false;
        t = v ? fmtT((TF.chips && TF.chips[c.id]) || '{v}', { v: v }) : (T.app.leerChip ? fmtT(T.app.leerChip, { label: ets(c.id), wert: T.app.leerWert }) : ets(c.id) + ': ' + T.app.leerWert);       // fr: espacio duro antes de los dos puntos
        if (c.el.textContent !== t) c.el.textContent = t;
        c.el.classList.toggle('leer', !v);
      });
    }
    function summeAktualisieren() {
      if (!summeRows.length) return;
      var calc = rechnen();
      summeRows.forEach(function (r) {
        var teile = [];
        r.row.felder.forEach(function (id) {
          var s = D.slotPorId(R, id), v = (s && s.typ === 'c') ? (calc[id] || '') : anzeige(id, s ? s.typ : (typen[id] || 't'), s);
          v = String(v || '').trim(); if (!v) return;
          var f = TF.summeFmt && TF.summeFmt[id]; teile.push(f ? fmtT(f, { v: v, w: S.waehrung || 'CHF' }) : v);
        });
        var t = teile.join(' · ') || T.app.leerWert;
        if (r.dd.textContent !== t) r.dd.textContent = t;
        r.dd.classList.toggle('leer', !teile.length);
      });
    }
    var letzteProbleme = false;
    function avisenAktualisieren() {
      if (!avisenEl || schrittIx !== schr.length - 1) return;
      var ul = $('ul', avisenEl), calc = rechnen(), ws = D.warnungen(R, S, calc, ctxWarn()), items = [];
      ws.filter(function (w) { return w.art === 'fehler'; }).forEach(function (w) { items.push({ hart: true, text: fmtT(T.warn[w.code], {}), key: w.slot }); });
      Object.keys(offen).forEach(function (k) { items.push({ hart: true, text: fmtT(T.warn.ungeloest, { feld: feldName(k) }), key: k }); });
      if (letzteProbleme) items.push({ hart: true, text: ueberText(), key: letzteFelder[0] });
      ws.filter(function (w) { return w.art !== 'fehler'; }).forEach(function (w) { items.push({ hart: false, text: warnTexte([w])[0], key: w.slot }); });
      var sig = JSON.stringify(items);
      if (ul.getAttribute('data-sig') === sig) return;
      ul.setAttribute('data-sig', sig);
      while (ul.firstChild) ul.removeChild(ul.firstChild);
      if (!items.length) { ul.appendChild(h('li', { class: 'ok', text: T.app.avisenOk })); return; }
      items.forEach(function (it) {
        var li = h('li', { class: it.hart ? 'hart' : 'weich' }, [h('span', { class: 'fm-avis-tag', text: it.hart ? T.app.avisHart : T.app.avisWeich }), h('span', { class: 'fm-avis-t', text: ' ' + it.text })]);
        var ziel = zielFuer(it.key);
        if (ziel) li.appendChild(h('button', { type: 'button', class: 'fm-link', 'data-aktion': 'zeige', 'data-key': ziel, text: T.akt.korrigieren }));
        ul.appendChild(li);
      });
    }
    function zielFuer(key) {
      if (!key) return '';
      if ($('[data-feld="' + key + '"]', form) || $('[data-bild="' + key + '"]', form)) return key;
      return (R.ziele && R.ziele[key]) || '';
    }

    /* ---------- navegación entre pasos ---------- */
    function istDesktop() { return !window.matchMedia || window.matchMedia('(min-width: 761px)').matches; }
    function sanft() { return (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth'; }
    // desplaza la vista previa para que `el` quede arriba (modo 'top') o en el centro
    function vorschauScroll(el, modo, sofort) {
      if (!el) return;
      var cr = vorschau.getBoundingClientRect(), r = el.getBoundingClientRect();
      var ziel = modo === 'top' ? vorschau.scrollTop + (r.top - cr.top) - 16 : vorschau.scrollTop + (r.top - cr.top) - (cr.height / 2 - r.height / 2);
      vorschau.scrollTo({ top: Math.max(0, ziel), behavior: sofort ? 'auto' : sanft() });
    }
    function docKnoten(key) {
      var p = String(key).split('.'), id = p[0], teil = p[1];
      return doc.querySelector('[data-slot="' + id + '"]' + (teil ? '[data-teil="' + teil + '"]' : ''));
    }
    function vorschauSeite(ix, sofort) {
      var st = schr[ix], seiten = $$(R.seitenSel, doc), pg = seiten[(st.seite || 1) - 1];
      vorschauScroll(pg, 'top', sofort);
    }
    function aktivMarkieren(key) {
      if (aktivNode) { aktivNode.removeAttribute('data-aktiv'); aktivNode = null; }
      if (!key) return;
      var n = docKnoten(key);
      if (n && n.offsetParent !== null) { n.setAttribute('data-aktiv', ''); aktivNode = n; }
    }
    function vorschauFolgt(key) {
      aktivMarkieren(key);
      if (!istDesktop() || !aktivNode) return;
      var cr = vorschau.getBoundingClientRect(), r = aktivNode.getBoundingClientRect();
      if (r.top < cr.top + 48 || r.bottom > cr.bottom - 48) vorschauScroll(aktivNode, 'mitte');
    }
    function indikatorAktualisieren() {
      $$('.fm-st', indikatorEl).forEach(function (li, i) {
        var b = $('button', li), aktiv = i === schrittIx;
        li.classList.toggle('aktiv', aktiv);
        li.classList.toggle('besucht', !aktiv && !!besucht[i]);
        if (aktiv) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
        b.disabled = !besucht[i] && !aktiv; b.tabIndex = aktiv ? -1 : 0;
      });
    }
    function navAktualisieren() {
      var letzter = schrittIx === schr.length - 1;
      navZurueck.hidden = schrittIx === 0;
      navWeiter.classList.toggle('primaer', letzter); navWeiter.classList.toggle('akzent', !letzter);
      if (letzter) { navWeiter.textContent = T.akt.pdfErstellen; navWeiter.setAttribute('data-aktion', 'druck-original'); }
      else { navWeiter.textContent = T.akt.weiter; navWeiter.setAttribute('data-aktion', 'schritt-weiter'); }
    }
    function hashSchritt() { return schrittIx > 0 ? '#s' + (schrittIx + 1) : ''; }
    function urlAktualisieren() { try { history.replaceState(null, '', location.pathname + location.search + hashSchritt()); } catch (x) { /* nada */ } }
    function ersteEingabe(sec) {
      var l = $$('input[data-feld]:not([type=radio]):not([type=file]), textarea[data-feld]', sec).filter(function (e) { return e.offsetParent !== null && !e.readOnly; });
      return l[0] || null;
    }
    function gehe(ix, opts) {
      opts = opts || {};
      ix = Math.max(0, Math.min(schr.length - 1, ix));
      var ae = document.activeElement; if (ae && form.contains(ae) && ae.blur && ae.type !== 'file') ae.blur();        // procesa el campo en edición
      var wechsel = ix !== schrittIx;
      schrittIx = ix; besucht[ix] = true;
      secs.forEach(function (sec, i) { sec.hidden = i !== ix; });
      faltenOeffnen(ix);
      indikatorAktualisieren(); navAktualisieren(); chipsAktualisieren(); summeAktualisieren(); avisenAktualisieren();
      ansageEl.textContent = fmtT(T.app.schrittAnsage, { n: ix + 1, m: schr.length, titel: TF.schritte[schr[ix].id].titel });
      if (wechsel || opts.hash) urlAktualisieren();
      if (opts.scroll !== false) { aside.scrollTop = 0; if (!istDesktop()) window.scrollTo(0, 0); }
      if (istDesktop() && opts.vorschau !== false) vorschauSeite(ix, opts.sofort);
      if (opts.fokus !== false) {
        var f = ersteEingabe(secs[ix]) || $('.fm-schritt-titel', secs[ix]);
        if (f) { try { f.focus({ preventScroll: true }); } catch (x) { f.focus(); } }
      }
    }
    function weiter() { gehe(schrittIx + 1); }
    // muestra un campo (en su paso, con sus bloques plegados abiertos) sin darle el foco
    function zeige(keyOrEl) {
      var el = typeof keyOrEl === 'string' ? ($('[data-feld="' + keyOrEl + '"]', form) || $('[data-bild="' + keyOrEl + '"]', form)) : keyOrEl;
      if (!el) return null;
      var key = el.getAttribute('data-feld') || el.getAttribute('data-bild') || '', pm = /^pos(\d)\./.exec(key);
      if (pm && +pm[1] > zeigeAnzahl()) { posZeigen = +pm[1]; zeilenUi(); }
      var pan = el.closest('.fm-falte-panel');
      while (pan) { falteSetzen(pan.getAttribute('data-falte'), true); pan = pan.parentElement && pan.parentElement.closest('.fm-falte-panel'); }
      var ix = secs.indexOf(el.closest('.fm-schritt'));
      if (ix >= 0 && ix !== schrittIx) gehe(ix, { fokus: false });
      return el;
    }
    function zeigeUndFokus(key) { var el = zeige(key); if (el) { try { el.focus(); } catch (x) { /* nada */ } if (el.scrollIntoView) el.scrollIntoView({ block: 'center' }); } }
    // Enter pasa al campo siguiente del paso; en el último campo, al paso siguiente
    function enterWeiter(el) {
      var sec = el.closest('.fm-schritt');
      var l = $$('input[data-feld]:not([type=radio]):not([type=file]), textarea[data-feld]', sec).filter(function (e) { return e.offsetParent !== null && !e.readOnly; });
      var i = l.indexOf(el), next = l[i + 1];
      if (next) next.focus(); else if (schrittIx < schr.length - 1) weiter();
    }
    function mehrZu(fokus) {
      if (!mehrPanel || mehrPanel.hidden) return;
      mehrPanel.hidden = true; mehrBtn.setAttribute('aria-expanded', 'false');
      if (fokus) mehrBtn.focus();
    }
    function mehrUmschalten() {
      var auf = mehrPanel.hidden;
      mehrPanel.hidden = !auf; mehrBtn.setAttribute('aria-expanded', auf ? 'true' : 'false');
      if (auf) { var erst = $('button, a', mehrPanel); if (erst) erst.focus(); }
    }

    /* ---------- formulario <-> estado ---------- */
    function steuerElemente() { return $$('[data-feld]', form); }
    function fuellen() {
      offen = {};
      steuerElemente().forEach(function (el) {
        var k = el.getAttribute('data-feld'), typ = typen[k], v = S[k] === undefined ? '' : S[k];
        if (el.type === 'radio') el.checked = (v || '') === el.value;
        else el.value = typ === 'd' ? N.formatDatum(v) : (typ === 'm' || typ === 'p' || typ === 'n' ? v : v);
        el.removeAttribute('aria-invalid');
      });
      $$('.fm-meld', form).forEach(function (m) { m.hidden = true; m.textContent = ''; m.className = 'fm-meld'; });
      $$('.fm-wahl', form).forEach(function (w) { w.remove(); });
      posZeigen = Math.max(posZeigen, zeilenInhalt());
      bildUi(); zeilenUi();
      Object.keys(typen).forEach(zaehler);
      offenAnzeigen();
      faltenAktualisieren(); chipsAktualisieren(); summeAktualisieren();
    }
    function bildUi() {
      $$('.fm-thumb', form).forEach(function (th) {
        var key = th.id.slice(3), slot = D.slotPorId(R, key), v = S[key] || (slot && slot.standard ? rec() + slot.standard : ''), weg = $('#bw-' + key);
        if (v) { th.src = v; th.classList.add('da'); } else { th.removeAttribute('src'); th.classList.remove('da'); }
        if (weg) weg.hidden = !S[key];
      });
      $$('.bz', form).forEach(function (b) { bzUi(b.id.slice(3)); });
    }
    // Líneas visibles en el formulario: arranca con una; «Zeile hinzufügen» suma de a una (las líneas con contenido siempre se ven).
    // El documento imprimido sigue teniendo sus 4 líneas del diseño aprobado (posSichtbar solo cuenta las extra).
    function zeilenInhalt() {
      var n = 1;
      for (var i = 1; i <= (R.maxPos || 0); i++) if (S['pos' + i + '.leistung'] || S['pos' + i + '.menge'] || S['pos' + i + '.preis']) n = i;
      return n;
    }
    function zeigeAnzahl() { return Math.max(posZeigen, posSichtbar > (R.grundPos || 0) ? posSichtbar : 0); }
    function zeilenUi() {
      if (fmt !== 'rechnung') return;
      var n = zeigeAnzahl();
      $$('.fm-pos', form).forEach(function (b) { b.hidden = +b.getAttribute('data-pos') > n; });
      var plus = $('#zeile-hinzu'); if (plus) plus.hidden = n >= R.maxPos;
      $$('[data-aktion="zeile-weg"]', form).forEach(function (b) { b.hidden = +b.getAttribute('data-nr') !== n; });
    }
    function zaehler(key) {
      var z = $('#z-' + id_(key).slice(2), form); if (!z) return;
      var n = String(S[key] || '').length, mx = +z.getAttribute('data-max');
      // si la revisión de la hoja dice que este texto no cabe en su caja, el contador no puede decir «32 / 32» como si todo estuviera bien
      var zuLang = letzteFelder.indexOf(key) >= 0 && n > 0;
      z.textContent = zuLang ? T.app.zuLang : fmtT(T.app.zaehler, { n: n, max: mx });
      z.classList.toggle('voll', zuLang || n >= mx - 3);
      z.classList.toggle('zu-lang', zuLang);
      z.setAttribute('aria-hidden', zuLang ? 'false' : 'true'); z.setAttribute('role', zuLang ? 'alert' : 'presentation');
    }
    function zaehlerAlle() { Array.prototype.forEach.call(form.querySelectorAll('.fm-zaehler[data-key]'), function (z) { zaehler(z.getAttribute('data-key')); }); }
    function offenAnzeigen() {
      var n = Object.keys(offen).length;
      if (offenEl) { offenEl.hidden = !n; offenEl.textContent = n ? (n === 1 ? T.app.offeneAngaben1 : fmtT(T.app.offeneAngabenN, { n: n })) : ''; }
      avisenAktualisieren();
    }
    function feldName(key) {
      var k = key.split('.'), id = k[0], teil = k[1];
      if (!teil && /^pos\d+$/.test(id) && TF.position) return fmtT(TF.position, { n: id.slice(3) });
      if (teil && TF.pos && TF.pos[teil]) return fmtT(TF.position, { n: id.replace(/\D/g, '') }) + ' · ' + TF.pos[teil].etikett;
      return ets(id);
    }
    function meld(key, text, fehler) {
      var m = $('#m-' + id_(key).slice(2), form), el = $('[data-feld="' + key + '"]', form);
      if (!m) return;
      m.textContent = text || ''; m.hidden = !text; m.className = 'fm-meld' + (fehler ? ' fehler' : '');
      if (el && el.type !== 'radio') { if (fehler) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); }
    }
    function wahlLoeschen(key) { delete offen[key]; var w = $('#w-' + id_(key).slice(2)); if (w) w.remove(); offenAnzeigen(); }
    function wahl(key, a, roh, textKey) {
      wahlLoeschen(key); offen[key] = 'mehrdeutig'; offenAnzeigen();
      var m = $('#m-' + id_(key).slice(2), form); if (!m) return;
      m.hidden = true; m.textContent = '';
      var el = $('[data-feld="' + key + '"]', form);
      var box = h('div', { class: 'fm-wahl', id: 'w-' + id_(key).slice(2), role: 'group', 'aria-label': fmtT(T.fehler[textKey || 'mehrdeutig'], { text: roh }) }, [
        h('p', { class: 'fm-meld', text: fmtT(T.fehler[textKey || 'mehrdeutig'], { text: roh.trim() }) })
      ]);
      var zeile = h('div', { class: 'fm-wahl-knoepfe' });
      a.optionen.forEach(function (o) { zeile.appendChild(h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'wahl', 'data-key': key, 'data-wert': o.anzeige, text: o.anzeige })); });
      box.appendChild(zeile);
      m.parentNode.insertBefore(box, m);
      if (el) el.setAttribute('aria-invalid', 'true');
    }

    function setS(key, v) { S[key] = v; }
    function nachAenderung(key, phase) {
      zaehler(key);
      autoAktualisieren(key, phase);
      rendern(); warnungenInline(); planSpeichern();
    }
    // Elegir un cliente conocido llena sus datos (solo la Rechnung los tiene); todo queda editable
    function kundeWaehlen(key) {
      if (!R.kunde || key !== R.kunde.name) return;
      var k = D.kundeFinden(kunden, S[key]), vor = kundeZuletzt;
      kundeZuletzt = k;
      var ch = D.kundeFuellen(R, S, k, vor);
      if (!ch.length) return;
      ch.forEach(feldSetzen); rendern(); warnungenInline();
    }
    // texto del campo -> estado, con las reglas de entrada de-CH
    function uebernehmen(el, phase) {
      var key = el.getAttribute('data-feld'), typ = typen[key], t = el.value;
      if (typ === 'm' || typ === 'p' || typ === 'n') {
        var a = N.analysieren(t, typ);
        if (a.status === 'leer') { setS(key, ''); meld(key, ''); wahlLoeschen(key); }
        else if (a.status === 'ok') { setS(key, a.anzeige); meld(key, ''); wahlLoeschen(key); if (phase === 'blur') el.value = a.anzeige; }
        else if (a.status === 'mehrdeutig') { setS(key, ''); wahl(key, a, t); }
        else { setS(key, ''); wahlLoeschen(key); offen[key] = 'fehler'; offenAnzeigen(); if (phase === 'blur') meld(key, T.fehler[a.code] || T.fehler.format, true); }
      } else if (typ === 'd') {
        if (phase === 'input') return false;
        var p = N.parseDatum(t);
        if (!t.trim()) { setS(key, ''); meld(key, ''); wahlLoeschen(key); }
        else if (p.ok) { setS(key, p.iso); meld(key, ''); wahlLoeschen(key); el.value = N.formatDatum(p.iso); }
        else if (p.code === 'jahr2') {                                   // año de 2 cifras: se pregunta, no se adivina el siglo
          setS(key, ''); meld(key, '');
          wahl(key, { optionen: p.optionen.map(function (iso) { return { anzeige: N.formatDatum(iso) }; }) }, t, 'jahr2');
        }
        else { setS(key, ''); wahlLoeschen(key); offen[key] = 'fehler'; offenAnzeigen(); meld(key, p.code === 'ungueltig' ? T.fehler.datumUngueltig : T.fehler.datumFormat, true); }
      } else if (typ === 'r') {
        setS(key, el.value);
      } else {
        var v = t;
        if (phase === 'blur') {
          var slot = D.slotPorId(R, key);
          if (slot && slot.regel && slot.regel.iban && N.ibanPruefen(v).iban) { v = N.ibanAnzeige(v); el.value = v; }
          if (slot && slot.regel && slot.regel.waehrung && /^[A-Za-z]{3}$/.test(v.trim())) { v = v.trim().toUpperCase(); el.value = v; }
        }
        setS(key, v);
      }
      return true;
    }

    var getippt = {};
    function onEvent(e) {
      var el = e.target, key = el.getAttribute && el.getAttribute('data-feld');
      if (!key || el.type === 'file') return;
      var phase = e.type === 'input' ? 'input' : 'blur';
      if (e.type === 'input' && el.type === 'radio') return;
      if (e.type === 'focusout' && el.type === 'radio') return;
      if (e.type === 'change' && el.type !== 'radio' && typen[key] !== 'd') { /* 'change' ya lo cubre focusout; evita doble paso */ }
      var vorher = S[key], umschalten = !!R.ohneSteuer && key === R.ohneSteuer.flag, totalVorher = null;
      if (umschalten) { var c0 = rechnen().total; totalVorher = c0 ? N.cents(c0) : null; }       // M13: lo que se cobraba antes de cambiar el selector
      if (uebernehmen(el, phase) === false) return;
      if (steuerOffen && S[key] !== vorher && (key === R.satzSlot || umschalten)) { steuerOffen = false; hinweis(hinweisBasis()); }       // M15: ya la revisó
      if (umschalten && S[key] !== vorher && D.ohneSteuerUmschalten(R, S, totalVorher)) feldSetzen('pos1.preis');       // una cuenta que nació de una Oferta sigue cobrando lo mismo
      if (phase === 'input') getippt[key] = true;                     // se escribió algo en este campo desde que recibió el foco
      if (phase === 'blur') {
        var warGetippt = !!getippt[key]; delete getippt[key];
        if (S[key] === vorher && !warGetippt) { warnungenInline(); return; }   // pasar por el campo sin escribir nada no es un cambio: no guarda ni gasta un número
      }
      nachAenderung(key, phase);
      if (phase === 'blur') kundeWaehlen(key);
    }

    /* ---------- avisos blandos ---------- */
    function ctxWarn() { return { nummern: andereNummern }; }
    var andereNummern = [];
    function warnTexte(list) {
      return list.map(function (w) { return fmtT(T.warn[w.code], { feld: (T.warnName && T.warnName[w.slot]) || feldName(w.slot), bezug: w.bezug ? ets(w.bezug) : '' }); });
    }
    function warnungenInline() {
      var calc = rechnen(), ws = D.warnungen(R, S, calc, ctxWarn());
      $$('.fm-meld.hinweis', form).forEach(function (m) { if (!m.querySelector) return; });
      R.slots.forEach(function (s) {
        var m = $('#m-' + id_(s.typ === 'pos' ? s.id + '.preis' : s.id).slice(2), form); if (!m) return;
        if (m.classList.contains('fehler') && !m.hidden) return;
        var w = ws.filter(function (x) { return x.slot === s.id && x.code !== 'fehlt' && x.code !== 'meisterLeer'; })[0];
        if (w) { m.textContent = warnTexte([w])[0]; m.hidden = false; m.className = 'fm-meld hinweis'; }
        else if (m.classList.contains('hinweis')) { m.textContent = ''; m.hidden = true; m.className = 'fm-meld'; }
      });
      return ws;
    }

    /* ---------- persistencia ---------- */
    function meldungStatus(text, warn) { if (statusEl) { statusEl.textContent = text; statusEl.classList.toggle('warn', !!warn); } }
    function hinweis(text) { if (!hinweisEl) return; hinweisEl.textContent = text; hinweisEl.hidden = !text; }
    function steuerText() { return (fmt === 'offerte' && T.app.steuerPruefenOfferte) || T.app.steuerPruefen; }       // M18: el aviso de la Offerte, si el idioma nombra distinto el campo de la tasa
    function hinweisBasis() { return [store && store.fluechtig ? T.app.speicherNichtVerfuegbar : '', steuerOffen ? steuerText() : ''].filter(Boolean).join(' '); }
    // Copia de rescate síncrona (localStorage, sin imágenes): si la página se cierra antes de que IndexedDB termine, el cambio se recupera al volver a abrir.
    function rettungSchreiben() {
      try {
        if (!recId) { recId = D.neuId(function () { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }); erstellt = new Date().toISOString(); }
        var S2 = JSON.parse(JSON.stringify(S));
        R.slots.forEach(function (sl) { if (sl.typ === 'i') S2[sl.id] = ''; });
        localStorage.setItem('miselia.rettung.' + fmt, JSON.stringify(D.dokument(R, recId, S2, erstellt, new Date().toISOString())));
      } catch (e) { /* sin localStorage: queda el guardado normal */ }
    }
    function planSpeichern() {
      schmutzig = true; aenderung++;
      if (!persistieren) return;
      nummerVerbrauchen();
      rettungSchreiben();
      clearTimeout(timer); timer = setTimeout(function () { speichernJetzt(); }, 250);
    }
    function speichernJetzt() {
      if (!persistieren || !store) return Promise.resolve(true);
      clearTimeout(timer);
      speichernLaeuft = speichernLaeuft.then(function () {
        if (!schmutzig) return true;                                     // nada cambió (también en un documento nuevo y vacío: no se guarda)
        var jetzt = new Date().toISOString();
        if (!recId) { recId = D.neuId(function () { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }); erstellt = jetzt; }
        var rec = D.dokument(R, recId, S, erstellt, jetzt), v0 = aenderung;
        return store.setze(rec).then(function () {
          if (v0 === aenderung) { schmutzig = false; try { localStorage.removeItem('miselia.rettung.' + fmt); } catch (x) { /* nada */ } }
          speicherFehler = false;
          erinnern();
          meldungStatus(fmtT(store.fluechtig ? T.app.status.nurSpeicher : T.app.status.gespeichert, { zeit: hhmm(new Date(jetzt)) }), false); hinweis(hinweisBasis());
          try { history.replaceState(null, '', '?id=' + encodeURIComponent(recId) + hashSchritt()); } catch (x) { /* nada */ }
          if (!store.persistentAnfrage) { store.persistentAnfrage = true; store.persistent(); }
          return true;
        }, function (err) {
          speicherFehler = true;
          meldungStatus(T.app.status.speicherFehler, true); hinweis(T.app.speicherVoll);
          void err; return false;
        });
      });
      return speichernLaeuft;
    }

    // Lo habitual (merken) y el cliente quedan en este navegador para los documentos nuevos. Las imágenes van a IndexedDB, no a localStorage.
    function erinnern() {
      try {
        lokal.merkenSchreiben(REGS, fmt, D.merkenSammeln(R, S));
        D.merkenSlots(R).forEach(function (sl) {
          if (sl.typ === 'i' && S[sl.id] && D.RE_BILD.test(S[sl.id])) store.setzeMeta('merken.bild.' + fmt + '.' + sl.id, S[sl.id]).catch(function () { /* nada */ });
        });
        var k = D.kundeAusDokument(R, S); if (k) lokal.kundenEintragen(k);
      } catch (e) { /* sin localStorage: sigue funcionando sin memoria */ }
    }

    /* ---------- impresión ---------- */
    function setThema(t) { var hell = t === 'hell'; document.body.classList.toggle('hell', hell); document.documentElement.classList.toggle('hell', hell); if (S) bzAlle(); }
    var druckLaeuft = false;
    function doPrint(thema) {
      druckLaeuft = true; setThema(thema);
      document.title = fmt === 'vorschlag' ? titelOriginal : D.titel(R, S, TF.wort);
      window.print();
    }
    function drucken(thema) {
      var ae = document.activeElement; if (ae && form && form.contains(ae) && ae.blur) ae.blur();   // procesa el campo en edición
      return speichernJetzt().then(function () {
        var ws = D.warnungen(R, S, rechnen(), ctxWarn()), ue = pruefenSichtbar();
        var weich = warnTexte(ws.filter(function (w) { return w.art !== 'fehler'; })), hart = [];
        ws.filter(function (w) { return w.art === 'fehler'; }).forEach(function (w) { hart.push(fmtT(T.warn[w.code], {})); });
        Object.keys(offen).forEach(function (k) { hart.push(fmtT(T.warn.ungeloest, { feld: feldName(k) })); });
        if (ue.length) hart.push(ueberText());
        if (hart.length) {
          return dialog({ titel: T.dialog.blockTitel, text: T.dialog.blockText, liste: hart, knoepfe: [{ label: T.akt.zurueckFormular, wert: 'zurueck', primaer: true }] }).then(function () { return 'blockiert'; });
        }
        if (!weich.length) return druckenJetzt(thema);
        return dialog({
          titel: T.dialog.warnTitel, text: T.dialog.warnText, liste: weich,
          knoepfe: [{ label: T.akt.zurueckFormular, wert: 'zurueck', primaer: true }, { label: T.akt.trotzdemDrucken, wert: 'drucken' }]
        }).then(function (w) { if (w === 'drucken') return druckenJetzt(thema); return 'abgebrochen'; });
      });
    }
    // Lo que se imprime existe: queda guardado y su número sale de la serie (también si no cambió nada desde que se abrió).
    function druckenJetzt(thema) {
      var vorher = !persistieren || recId ? Promise.resolve(true) : (function () { schmutzig = true; aenderung++; nummerVerbrauchen(); rettungSchreiben(); return speichernJetzt(); })();
      return vorher.then(bildBereit).then(function () { doPrint(thema); return 'gedruckt'; });
    }
    window.addEventListener('afterprint', function () {
      if (!druckLaeuft) return;
      druckLaeuft = false; setThema(themaStart); document.title = titelOriginal;
      if (druckZurueck) location.href = bibliothek(zurueckLang);
    });

    /* ---------- vista previa: escala (celular) ---------- */
    function skalieren() {
      var w = vorschau.clientWidth || window.innerWidth, cs = getComputedStyle(vorschau);
      var pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      var breite = fmt === 'vorschlag' ? 1280 : 793.7;
      doc.style.setProperty('--zoom', Math.min(1, Math.max(.2, (w - pad) / breite)).toFixed(4));
    }
    if (window.ResizeObserver) new ResizeObserver(skalieren).observe(vorschau);
    window.addEventListener('resize', skalieren);

    /* ---------- comprobación del documento: nada se corta ni invade otra zona ---------- */
    function pruefen() {
      var alt = doc.style.getPropertyValue('--zoom');
      doc.style.setProperty('--zoom', '1');
      var probleme = [], felder = [], tol = 1.5, seiten = $$(R.seitenSel, doc);
      function pp(i, was, nom) { probleme.push('Seite ' + (i + 1) + ': ' + was + ' · ' + nom); var k = String(nom).split('.')[0]; if (felder.indexOf(k) < 0) felder.push(k); }
      seiten.forEach(function (p, i) {
        var r = p.getBoundingClientRect(), foot = $('.foot', p), fr = foot ? foot.getBoundingClientRect() : null;
        var slots = $$('[data-slot],[data-calc]', p).filter(function (e) { return e.offsetParent !== null || getComputedStyle(e).position === 'fixed'; });
        slots.forEach(function (e) {
          var b = e.getBoundingClientRect(); if (!b.width && !b.height) return;
          var nom = (e.getAttribute('data-slot') || e.getAttribute('data-calc')) + (e.getAttribute('data-teil') ? '.' + e.getAttribute('data-teil') : '');
          if (b.bottom > r.bottom + tol || b.right > r.right + tol || b.left < r.left - tol || b.top < r.top - tol) pp(i, 'fuera de la hoja', nom);
          if (fr && b.bottom > fr.top + tol && b.top < fr.bottom - tol && !(foot.contains(e))) pp(i, 'pisa el pie', nom);
          // cortado por un contenedor con overflow
          for (var a = e.parentElement; a && a !== p; a = a.parentElement) {
            var cs = getComputedStyle(a);
            if (/(hidden|clip|auto|scroll)/.test(cs.overflow + cs.overflowX + cs.overflowY)) {
              var ab = a.getBoundingClientRect();
              if (b.bottom > ab.bottom + tol || b.right > ab.right + tol) { pp(i, 'cortado por ' + (a.className || a.tagName), nom); break; }
            }
          }
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') pp(i, 'texto más ancho que su caja', nom);
        });
        // un hueco no puede pisar a otro hueco ni a un texto fijo de la hoja
        var hojas = [];
        $$('*', p).forEach(function (e) {
          if (e.closest('.foot') || e.children.length) return;
          if (!e.textContent.trim() || (e.offsetParent === null)) return;
          if (e.closest('[data-slot],[data-calc]')) return;
          var b = e.getBoundingClientRect(); if (b.width < 2 || b.height < 2) return;
          hojas.push({ e: e, b: b });
        });
        hojas.forEach(function (o) {
          var b = o.b, was = b.bottom > r.bottom - 2 ? 'sale de la hoja' : (fr && b.bottom > fr.top + tol && b.top < fr.bottom - tol ? 'pisa el pie' : '');
          if (!was) return;
          probleme.push('Seite ' + (i + 1) + ': texto fijo «' + o.e.textContent.trim().slice(0, 24) + '» ' + was);
          slots.forEach(function (e) { var sl = D.slotPorId(R, e.getAttribute('data-slot') || ''); if (sl && (sl.typ === 'a' || sl.max) && felder.indexOf(sl.id) < 0) felder.push(sl.id); });
        });
        slots.forEach(function (e) {
          if (e.getAttribute('data-art') === 'bild' || e.getAttribute('data-art') === 'foto') return;
          var b = e.getBoundingClientRect(); if (b.width < 2 || b.height < 2) return;
          var nom = e.getAttribute('data-slot') || e.getAttribute('data-calc');
          hojas.forEach(function (o) {
            if (e.contains(o.e) || o.e.contains(e)) return;
            var ox = Math.min(b.right, o.b.right) - Math.max(b.left, o.b.left), oy = Math.min(b.bottom, o.b.bottom) - Math.max(b.top, o.b.top);
            if (ox > 3 && oy > 3) { probleme.push('Seite ' + (i + 1) + ': ' + nom + ' pisa «' + o.e.textContent.trim().slice(0, 24) + '»'); if (felder.indexOf(nom) < 0) felder.push(nom); }
          });
        });
      });
      if (alt) doc.style.setProperty('--zoom', alt); else doc.style.removeProperty('--zoom');
      var felderAlt = letzteFelder.join();
      letzteFelder = felder; letzteProbleme = probleme.length > 0;
      if (form && felderAlt !== felder.join()) zaehlerAlle();
      if (ueberEl) { ueberEl.hidden = !probleme.length; ueberEl.textContent = probleme.length ? ueberText() : ''; }
      document.documentElement.setAttribute('data-seiten', String(seiten.length));
      document.documentElement.setAttribute('data-pruefung', probleme.length ? 'ueberlauf' : 'ok');
      document.documentElement.setAttribute('data-pruefung-info', probleme.slice(0, 12).join(' | '));
      return probleme;
    }

    function ueberText() { var n = []; letzteFelder.forEach(function (k) { var e = ets(k); if (n.indexOf(e) < 0) n.push(e); }); return fmtT(T.app.ueberlauf, { felder: n.slice(0, 4).join(', ') + (n.length > 4 ? ' …' : '') }); }
    // la vista previa puede estar oculta (celular): se abre un instante para medir
    function pruefenSichtbar() {
      var offen = document.body.classList.contains('vorschau-offen');
      if (!offen) document.body.classList.add('vorschau-offen');
      var pr = pruefen();
      if (!offen) document.body.classList.toggle('vorschau-offen', false);
      avisenAktualisieren();
      return pr;
    }
    function pruefenSpaeter() { clearTimeout(pruefTimer); pruefTimer = setTimeout(pruefenSichtbar, 250); }

    /* ---------- acciones ---------- */
    function kopieVon(rec) { return { version: 2, formato: rec.formato, lang: rec.lang, id: D.neuId(function () { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }), erstellt: new Date().toISOString(), aktualisiert: new Date().toISOString(), daten: JSON.parse(JSON.stringify(rec.daten)) }; }
    function aktuellerRec() { return D.dokument(R, recId, S, erstellt, new Date().toISOString()); }

    function exportieren() {
      return speichernJetzt().then(function () {
        if (!recId) return;
        var rec = aktuellerRec(), name = exportDatei(R, rec);
        herunterladen(name, JSON.stringify(rec, null, 2));
        meldungStatus(fmtT(T.bib.exportDatei, { name: name }), false);      // una copia parcial no cuenta como respaldo: solo «Alles exportieren» apaga el aviso
        return sicherungAnzeigen();
      });
    }
    function importieren(text) { return speichernJetzt().then(function () { return importierenGuardado(text); }); }
    function importierenGuardado(text) {
      var regs = {}; regs[fmt] = R;
      var res = D.pruefeDatei(text, regs);
      if (!res.ok) { meldungStatus(fmtT(T.bib.importFehler, { grund: importGrund(res) }), true); return Promise.resolve(false); }
      return Promise.all(res.docs.map(function (d) { return dokumentBilder(R, d); })).then(function (docs) {
        return Promise.all(docs.map(function (d) { return store.hole(d.id).then(function (ex) {
          if (ex && ex.aktualisiert === d.aktualisiert) return false;     // la misma copia ya está: no se duplica
          if (ex) { d.id = kopieVon(d).id; }
          return store.setze(d).then(function () { return true; });
        }); })).then(function (neu) {
          zustandMischen(res);
          meldungStatus(docs.length ? importMeldung(neu.filter(Boolean).length, neu.filter(function (x) { return !x; }).length) : T.bib.zustandImportiert, false);
          if (docs.length) location.href = (docs[0].lang !== LANG ? seite(fmt, docs[0].lang) : '') + '?id=' + encodeURIComponent(docs[0].id);
          return true;
        });
      }, function () { meldungStatus(fmtT(T.bib.importFehler, { grund: T.import.wert.replace('{detail}', '') }), true); return false; });
    }
    function rechnungAusOfferte() {
      var RR = REGS.rechnung;
      return dialog({ titel: T.dialog.rechnungTitel, text: T.dialog.rechnungText, knoepfe: [
        { label: T.dialog.rechnungAnzahlung, wert: 'anzahlung', primaer: true }, { label: T.dialog.rechnungRest, wert: 'rest' }, { label: T.dialog.rechnungGesamt, wert: 'gesamt' }, { label: T.akt.abbrechen, wert: null }] }).then(function (art) {
        if (!art) return null;
        return speichernJetzt().then(function () { return store.liste('rechnung'); }).then(function (liste) {
          var nummern = liste.map(function (d) { return d.daten.nummer; }).filter(Boolean);
          var SR = D.rechnungAusOfferte(RR, S, art, {
            RO: R, nummern: nummern, serien: lokal.serienLesen(), merken: lokal.merkenLesen(REGS).rechnung, kunden: lokal.kundenLesen(),
            quelle: recId, hinweisBrutto: T.dialog.rechnungBruttoHinweis
          });
          var id = D.neuId(function () { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }), jetzt = new Date().toISOString();
          lokal.serieVerbrauchen(RR, SR.nummer);                             // la Rechnung queda guardada ya: su número sale de la serie
          var kd = D.kundeAusDokument(RR, SR); if (kd) lokal.kundenEintragen(kd);
          return store.setze(D.dokument(RR, id, SR, jetzt, jetzt)).then(function () { location.href = seite('rechnung', LANG) + '?id=' + encodeURIComponent(id); return id; });
        });
      });
    }
    // Estado de este navegador que viaja con «Alles exportieren»: consecutivos (el mayor gana), clientes y lo habitual (solo completa)
    function zustandMischen(res) {
      if (res.serien) lokal.serienMischen(res.serien);
      if (res.kunden) lokal.kundenMischen(res.kunden);
      if (res.merken) lokal.merkenMischen(REGS, res.merken);
    }
    function standardZuruecksetzen() {
      return dialog({ titel: T.dialog.standardTitel, text: T.dialog.standardText, knoepfe: [{ label: T.dialog.standardKnopf, wert: 'ja', primaer: true }, { label: T.akt.abbrechen, wert: null }] }).then(function (w) {
        if (w !== 'ja') return;
        var ids = R.slots.filter(function (x) { return x.miselia; }).map(function (x) { return x.id; });
        var S0 = D.startwerte(R, { merken: {}, heute: N.heute(), nummern: andereNummern, serien: lokal.serienLesen() });
        lokal.merkenLoeschen(REGS, fmt, ids, R);
        ids.forEach(function (id) { S[id] = S0[id] === undefined ? '' : S0[id]; feldSetzen(id); });
        rendern(); warnungenInline(); planSpeichern();
      });
    }
    // Cambiar de idioma: se guarda lo escrito y se abre la página del otro idioma con el mismo ?id= (al abrirla en el otro emisor, es ↔ resto, la factura pierde su tasa de impuestos y avisa: M15; lo demás solo cambia de formato).
    // En la plantilla en blanco (?leer=1) no se guarda nada y se conserva ?leer=1.
    function spracheWechseln(l) {
      if (l === LANG || N.PUBLICADOS.indexOf(l) < 0) return;
      if (!persistieren) { location.href = seite(fmt, l) + '?leer=1'; return; }
      speichernJetzt().then(function () {
        lokal.spracheSchreiben(l);
        location.href = seite(fmt, l) + (recId ? '?id=' + encodeURIComponent(recId) : '');
      });
    }
    function duplizieren() {
      return speichernJetzt().then(function () {
        if (!recId) return;
        return store.liste(fmt).then(function (liste) {
          var k = D.duplizieren(R, aktuellerRec(), { nummern: liste.map(function (d) { return d.daten[R.nummerSlot]; }).filter(Boolean), serien: lokal.serienLesen() });
          if (R.serie) lokal.serieVerbrauchen(R, k.daten[R.nummerSlot]);
          return store.setze(k).then(function () { location.href = '?id=' + encodeURIComponent(k.id); });
        });
      });
    }
    function neuBeginnen() {
      if (!persistieren) { S = D.startwerte(R, { leer: true }); resetUi(); return; }
      speichernJetzt().then(function () { location.href = location.pathname; });
    }
    function resetUi() { auto = { worten: true }; posSichtbar = D.posAnzahl(R, S); posZeigen = zeilenInhalt(); autoAktualisieren(); fuellen(); rendern(); warnungenInline(); besucht = {}; gehe(0, { fokus: false }); }

    function onClick(e) {
      var lk = e.target.closest && e.target.closest('a[href="' + bib() + '"]');
      if (lk && persistieren && (schmutzig || timer) && !e.defaultPrevented) { e.preventDefault(); speichernJetzt().then(function () { location.href = lk.href; }); return; }
      if (mehrPanel && !mehrPanel.hidden && !(e.target.closest && e.target.closest('.fm-mehr'))) mehrZu(false);
      var b = e.target.closest && e.target.closest('[data-aktion]');
      if (!b) return;
      var a = b.getAttribute('data-aktion');
      if (a !== 'mehr' && b.closest && b.closest('.fm-mehr-panel')) mehrZu(false);
      switch (a) {
        case 'druck-original': drucken('original'); break;
        case 'druck-hell': drucken('hell'); break;
        case 'sprache': spracheWechseln(b.getAttribute('data-sprache')); break;
        case 'neu': neuBeginnen(); break;
        case 'duplizieren': duplizieren(); break;
        case 'standard': standardZuruecksetzen(); break;
        case 'nr-korrigieren':
          var nrEl = $('[data-feld="' + R.nummerSlot + '"]', form);
          if (nrEl) { nrEl.removeAttribute('readonly'); nrEl.removeAttribute('title'); nrEl.focus(); if (nrEl.select) nrEl.select(); }
          b.hidden = true; break;
        case 'export': exportieren(); break;
        case 'import': var inp = $('#importdatei'); if (inp) inp.click(); break;
        case 'rechnung-aus-offerte': rechnungAusOfferte(); break;
        case 'loeschen':
          dialog({ titel: T.dialog.loeschen, text: T.bib.loeschenFrage, knoepfe: [{ label: T.akt.loeschen, wert: 'ja', primaer: true }, { label: T.akt.abbrechen, wert: null }] }).then(function (w) {
            if (w !== 'ja') return;
            clearTimeout(timer); schmutzig = false; try { localStorage.removeItem('miselia.rettung.' + fmt); } catch (x) { /* nada */ }
            (recId ? store.loesche(recId) : Promise.resolve()).then(function () { location.href = bib(); });
          }); break;
        case 'bild-weg': var kk = b.getAttribute('data-key'); S[kk] = ''; bzRuecksetzen(kk); bildUi(); meld(kk, ''); nachAenderung(kk); break;
        case 'bz-modus':
          var bzk = b.getAttribute('data-key'), bzm = b.getAttribute('data-m');
          if (bzm === 'auto') bzRuecksetzen(bzk); else bzSetzen(bzk, { modus: bzm });
          bzAnwenden(bzk); break;
        case 'kalender':
          var kk2 = b.getAttribute('data-key'), kal = $('[data-kal="' + kk2 + '"]', form);
          kal.value = S[kk2] || '';
          if (kal.showPicker) { try { kal.showPicker(); } catch (x) { kal.focus(); } } else { kal.focus(); kal.click(); }
          break;
        case 'wahl':
          var wk = b.getAttribute('data-key'), wv = b.getAttribute('data-wert'), wel = $('[data-feld="' + wk + '"]', form);
          if (typen[wk] === 'd') { var pd = N.parseDatum(wv); S[wk] = pd.ok ? pd.iso : ''; } else S[wk] = wv;
          if (wel) { wel.value = wv; wel.removeAttribute('aria-invalid'); wel.focus(); }
          wahlLoeschen(wk); nachAenderung(wk); break;
        case 'zeile-hinzu':
          var nz = zeigeAnzahl();
          if (nz < R.maxPos) {
            nz++; posZeigen = nz; if (nz > (R.grundPos || 0)) posSichtbar = nz;
            zeilenUi(); rendern(); var ne = $('[data-feld="pos' + nz + '.leistung"]', form); if (ne) ne.focus();
          } break;
        case 'zeile-weg':
          var n = +b.getAttribute('data-nr');
          ['leistung', 'menge', 'preis'].forEach(function (t) { S['pos' + n + '.' + t] = ''; var c = $('[data-feld="pos' + n + '.' + t + '"]', form); if (c) c.value = ''; meld('pos' + n + '.' + t, ''); wahlLoeschen('pos' + n + '.' + t); });
          posZeigen = Math.max(1, n - 1); posSichtbar = Math.max(R.grundPos, n - 1); zeilenUi(); nachAenderung('pos' + n);
          var vz = $('[data-feld="pos' + posZeigen + '.leistung"]', form); if (vz) vz.focus(); break;
        case 'schritt-weiter': weiter(); break;
        case 'schritt-zurueck': gehe(schrittIx - 1); break;
        case 'schritt': gehe(+b.getAttribute('data-nr')); break;
        case 'falte': var fid = b.getAttribute('data-falte'); falteSetzen(fid, !falten[fid].auf); break;
        case 'mehr': mehrUmschalten(); break;
        case 'zeige': zeigeUndFokus(b.getAttribute('data-key')); break;
        case 'worten-neu': auto.worten = true; autoAktualisieren(); rendern(); planSpeichern(); break;
        case 'vorschau': document.body.classList.add('vorschau-offen'); skalieren(); vorschau.scrollTop = 0; vorschauSeite(schrittIx); bzAlle(); break;
        case 'zurueck': document.body.classList.remove('vorschau-offen'); break;
      }
    }
    function sicherungAnzeigen() {
      if (!store || !persistieren) return Promise.resolve();
      return sicherungsHinweis(store).then(function (w) {
        if (!bannerEl) return;
        bannerEl.hidden = !w; bannerEl.textContent = w === 'alt' ? T.app.sicherungAlt : w === 'nie' ? T.app.sicherungNie : '';
      });
    }

    /* ---------- arranque ---------- */
    function starten() {
      baueFormular();
      form.addEventListener('submit', function (e) { e.preventDefault(); });
      form.addEventListener('input', onEvent);
      form.addEventListener('input', function (e) {                    // zoom del encuadre
        var zk = e.target && e.target.getAttribute && e.target.getAttribute('data-bz-zoom');
        if (zk) { bzSetzen(zk, { zoom: N.bild.zahl(e.target.value, N.bild.ZMIN, N.bild.ZMAX, N.bild.ZMIN) }); bzPlan(zk); }
      });
      var bzZiehend = null;                                            // enfoque: clic y arrastre sobre la vista del marco
      form.addEventListener('pointerdown', function (e) {
        var p = e.target.closest && e.target.closest('.bz-pick'); if (!p || p.classList.contains('aus') || (e.button !== undefined && e.button > 0)) return;
        e.preventDefault(); p.focus(); try { p.setPointerCapture(e.pointerId); } catch (x) { /* nada */ }
        bzZiehend = p; bzZiehen(p, e);
      });
      form.addEventListener('pointermove', function (e) { if (bzZiehend) bzZiehen(bzZiehend, e); });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) { form.addEventListener(t, function () { bzZiehend = null; }); });
      form.addEventListener('keydown', function (e) {                  // enfoque con flechas (5 %; con Mayús, 1 %)
        var p = e.target && e.target.classList && e.target.classList.contains('bz-pick') ? e.target : null;
        if (!p || p.classList.contains('aus') || e.ctrlKey || e.altKey || e.metaKey) return;
        var dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!dx && !dy) return;
        e.preventDefault();
        var key = p.getAttribute('data-key'), rd = D.slotPorId(R, key).rahmen, paso = e.shiftKey ? 1 : 5;
        var fx = N.bild.zahl(S[rd.fx], 0, 100, 50) + dx * paso, fy = N.bild.zahl(S[rd.fy], 0, 100, 50) + dy * paso;
        bzSetzen(key, { fx: Math.round(N.bild.zahl(fx, 0, 100, 50)), fy: Math.round(N.bild.zahl(fy, 0, 100, 50)) }); bzAnwenden(key);
      });
      form.addEventListener('change', function (e) {
        var el = e.target;
        if (el.getAttribute && el.getAttribute('data-kal')) {            // calendario auxiliar
          var k = el.getAttribute('data-kal'), t = $('[data-feld="' + k + '"]', form);
          if (el.value) { S[k] = el.value; t.value = N.formatDatum(el.value); meld(k, ''); nachAenderung(k); }
          return;
        }
        if (el.getAttribute && el.getAttribute('data-bild')) {            // imagen
          var bk = el.getAttribute('data-bild'), f = el.files && el.files[0]; el.value = '';
          if (!f) return;
          bildAusDatei(f, bildMax(D.slotPorId(R, bk))).then(function (b) {
            if (b.url.length > D.MAXBILD) { meld(bk, T.app.bildZuGross, true); return; }
            S[bk] = b.url; bzRuecksetzen(bk); meld(bk, ''); bildUi(); nachAenderung(bk); speichernJetzt();
          }, function (err) { meld(bk, err && err.message === 'typ' ? T.app.keinBild : T.app.bildLesefehler, true); });
          return;
        }
        onEvent(e);
      });
      form.addEventListener('focusout', onEvent);
      document.addEventListener('click', onClick);
      // clic en un campo de la hoja = ir a su campo del formulario (en su paso y con el bloque plegado abierto) y escribir ahí
      doc.addEventListener('click', function (e) {
        var t = e.target.closest && e.target.closest('[data-slot]');
        if (nurLesen || !t || (e.target.closest && e.target.closest('a')) || String(window.getSelection && window.getSelection() || '') !== '') return;
        var key = keyVon(t); if (!$('[data-feld="' + key + '"]', form)) return;
        document.body.classList.remove('vorschau-offen');
        zeigeUndFokus(key);
      });
      // al salir (cerrar, recargar, cambiar de pestaña) se guarda lo último que se escribió
      window.addEventListener('pagehide', function () { if (schmutzig) speichernJetzt(); });
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && schmutzig) speichernJetzt(); });
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || $('[data-dialog]')) return;
        if (mehrPanel && !mehrPanel.hidden) { mehrZu(true); return; }
        document.body.classList.remove('vorschau-offen');
      });
      // Enter en un campo de una línea pasa al campo siguiente del paso (y, en el último, al paso siguiente); no envía nada
      form.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
        var el = e.target;
        if (!el || el.tagName !== 'INPUT' || (el.type !== 'text' && el.type !== 'date') || !el.hasAttribute('data-feld')) return;
        e.preventDefault(); enterWeiter(el);
      });
      // la vista previa sigue al campo con el foco (escritorio) y lo marca en la hoja
      form.addEventListener('focusin', function (e) {
        var el = e.target, key = el && el.getAttribute && (el.getAttribute('data-feld') || el.getAttribute('data-bild'));
        if (key) vorschauFolgt(key);
      });
      form.addEventListener('focusout', function (e) { var el = e.target; if (el && el.getAttribute && (el.getAttribute('data-feld') || el.getAttribute('data-bild'))) aktivMarkieren(''); });
      var imp = $('#importdatei');
      if (imp) imp.addEventListener('change', function () {
        var f = imp.files && imp.files[0]; imp.value = ''; if (!f) return;
        lesen(f).then(importieren, function (err) { meldungStatus(fmtT(T.bib.importFehler, { grund: T.import[err.message] || T.import['kein-text'] }), true); });
      });
      setThema(themaStart);
      document.body.classList.toggle('leer', modusLeer);
      fuellen(); rendern(); skalieren(); warnungenInline();
      faltenOeffnen();
      besucht[0] = true; if (recId) schr.forEach(function (st, i) { besucht[i] = true; });
      gehe(startSchritt, { fokus: false, scroll: false, sofort: true });
      if (!persistieren) meldungStatus(T.app.status.leerVorlage, false);
      else meldungStatus(T.app.status.ungespeichert, false);
      sicherungAnzeigen();
      if (nurLesen) $$('a', doc).forEach(function (x) { x.setAttribute('tabindex', '-1'); });          // la vista previa no es un formulario: sus enlaces no entran al orden de tabulación
      var fertig = function () { requestAnimationFrame(function () {
        pruefen(); document.documentElement.setAttribute('data-bereit', '1');
        if (autoDruck && recId) autoDrucken();
      }); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(fertig); else fertig();
    }

    // «Descargar PDF» de la biblioteca: abre el editor con el documento y corre el mismo flujo de «PDF erstellen» (revisiones duras, avisos, diálogo de impresión).
    // Si algo no cabe o falta, el aviso lo dice y se queda aquí para corregirlo; si se imprime, al terminar se vuelve a la biblioteca.
    function autoDrucken() {
      try { history.replaceState(null, '', '?id=' + encodeURIComponent(recId) + hashSchritt()); } catch (x) { /* nada */ }      // recargar no vuelve a imprimir
      druckZurueck = true;
      drucken('original').then(function (r) { if (r !== 'gedruckt') druckZurueck = false; });
    }

    // Imágenes recordadas (p. ej. la foto de la tarjeta del maestro): viven en IndexedDB, nunca en localStorage
    function bilderErinnert(st) {
      var bilder = D.merkenSlots(R).filter(function (sl) { return sl.typ === 'i'; });
      return Promise.all(bilder.map(function (sl) {
        return st.meta('merken.bild.' + fmt + '.' + sl.id).then(function (v) { return [sl.id, (typeof v === 'string' && v.length <= D.MAXBILD && D.RE_BILD.test(v)) ? v : '']; }, function () { return [sl.id, '']; });
      })).then(function (paare) { var m = {}; paare.forEach(function (q) { if (q[1]) m[q[0]] = q[1]; }); return m; });
    }
    function nummernAndere(liste) {
      return liste.filter(function (d) { return d.id !== recId; }).map(function (d) { return d.daten[R.nummerSlot]; }).filter(Boolean);
    }
    function laden() {
      var opening = (persistieren || nurLesen) ? root.Speicher.oeffnen() : Promise.resolve(null);
      return opening.then(function (st) {
        store = st;
        if (!st) return { rec: null, liste: [] };
        var wanted = params.get('id');
        if (nurLesen) return Promise.all([wanted ? st.hole(wanted) : Promise.resolve(null), st.liste(fmt), bilderErinnert(st)]).then(function (r) { return { rec: r[0], liste: r[1], bilder: r[2], wanted: wanted }; });    // solo lee: nada de migraciones ni rescate
        return migrationV1(st, root.Dokumente.slots, [fmt]).then(function (mig) {
          return rettungEinspielen(st, root.Dokumente.slots, [fmt]).then(function () { return mig; });
        }).then(function (mig) {
          return Promise.all([wanted ? st.hole(wanted) : Promise.resolve(null), st.liste(fmt), bilderErinnert(st)]).then(function (r) { return { rec: r[0], liste: r[1], bilder: r[2], mig: mig, wanted: wanted }; });
        });
      });
    }
    laden().then(function (ctx) {
      var rec = ctx.rec && ctx.rec.formato === fmt ? ctx.rec : null, liste = ctx.liste || [];
      kunden = lokal.kundenLesen();
      if (rec) {
        recId = rec.id; erstellt = rec.erstellt; nrVerbraucht = true; S = D.anwenden(R, rec.daten, D.leer(R));
        if (rec.lang !== LANG) { S = D.sprachWechsel(D.ausSprache(R, rec.lang), R, S, rec.daten); spracheGewechselt = true; steuerOffen = D.kreuztEmisor(D.ausSprache(R, rec.lang), R); }       // M15: el documento venía del otro emisor; D.sprachWechsel dejó la tasa vacía
        D.laden(R, S);
      }
      else {
        var gemerkt = lokal.merkenLesen(REGS)[fmt] || {};
        Object.keys(ctx.bilder || {}).forEach(function (k) { gemerkt[k] = ctx.bilder[k]; });
        S = D.startwerte(R, { leer: modusLeer, nummern: liste.map(function (d) { return d.daten[R.nummerSlot]; }).filter(Boolean), serien: lokal.serienLesen(), merken: gemerkt });
      }
      andereNummern = R.nummerSlot ? nummernAndere(liste) : [];
      if (R.kunde) kundeZuletzt = D.kundeFinden(kunden, S[R.kunde.name]);
      schr = D.schritteFuer(R, S);                                   // los pasos con `nurWenn` solo existen mientras falten datos
      var hm = /^#s(\d+)$/.exec(location.hash || '');
      startSchritt = (recId && hm && +hm[1] >= 1 && +hm[1] <= schr.length) ? +hm[1] - 1 : 0;
      if (!recId && location.hash) { try { history.replaceState(null, '', location.pathname + location.search); } catch (x) { /* nada */ } }
      auto.worten = (S.total_worten === undefined) ? false : (S.total_worten === '' || S.total_worten === vorschlagWorten(rechnen()));
      posSichtbar = fmt === 'rechnung' ? D.posAnzahl(R, S) : 0;
      posZeigen = fmt === 'rechnung' ? zeilenInhalt() : 1;
      starten();
      if (spracheGewechselt && persistieren) planSpeichern();        // el documento queda guardado en este idioma (lang)
      if (persistieren) lokal.spracheSchreiben(LANG);                  // la página donde se trabaja es el idioma elegido
      if (ctx.wanted && !rec && persistieren) meldungStatus(T.app.nichtGefunden, true);
      if (ctx.mig && ctx.mig.n) { hinweis(T.app.migriert + (ctx.mig.hinweise.length ? ' ' + fmtT(T.app.migriertHinweis, { liste: ctx.mig.hinweise.join(', ') }) : '')); }
      if (store && store.fluechtig) hinweis(T.app.speicherNichtVerfuegbar);
      if (steuerOffen) hinweis((hinweisEl && !hinweisEl.hidden && hinweisEl.textContent ? hinweisEl.textContent + ' ' : '') + steuerText());
      if (!recId && persistieren) { /* documento nuevo: se guarda con el primer cambio */ }
      else if (recId) meldungStatus(fmtT(store && store.fluechtig ? T.app.status.nurSpeicher : T.app.status.gespeichert, { zeit: hhmm(new Date(rec.aktualisiert)) }), false);
    });

    // hooks para las pruebas (no hay nada secreto: es el mismo estado que ve el usuario)
    Formular.api = {
      R: R, zustand: function () { return S; }, speichern: speichernJetzt, pruefen: pruefen, ansicht: rechnen, drucken: drucken, doPrint: doPrint,
      warnungen: function () { return D.warnungen(R, S, rechnen(), ctxWarn()); },
      dokument: function () { return recId ? aktuellerRec() : D.dokument(R, 'ohne-id-0000', S, new Date().toISOString(), new Date().toISOString()); },
      exportText: function () { return JSON.stringify(recId ? aktuellerRec() : D.dokument(R, 'ohne-id-0000', S, new Date().toISOString(), new Date().toISOString()), null, 2); },
      importText: importieren,
      laden: function (daten) { offen = {}; S = D.anwenden(R, daten, D.leer(R)); D.laden(R, S); if (R.kunde) kundeZuletzt = D.kundeFinden(kunden, S[R.kunde.name]); auto.worten = S.total_worten === ''; posSichtbar = fmt === 'rechnung' ? D.posAnzahl(R, S) : 0; posZeigen = fmt === 'rechnung' ? zeilenInhalt() : 1; autoAktualisieren(); fuellen(); rendern(); warnungenInline(); planSpeichern(); },
      offen: function () { return JSON.parse(JSON.stringify(offen)); },
      store: function () { return store; }, id: function () { return recId; }, posSichtbar: function () { return posSichtbar; },
      setThema: setThema, rendern: rendern, bildBereit: bildBereit,
      zeige: zeige, gehe: gehe, schritt: function () { return schrittIx; }, schrittAnzahl: function () { return schr.length; }
    };
  }

  /* =================================================================
     Migración del borrador v1 (localStorage del prototipo) a la biblioteca. Una vez por formato.
     ================================================================= */
  // Cambios que no alcanzaron a llegar a IndexedDB (cierre o recarga muy rápidos): se pasan a la biblioteca al volver a abrir.
  function rettungEinspielen(store, regs, formate) {
    return Promise.all((formate || Object.keys(regs)).map(function (fmt) {
      var R = regs[fmt], key = 'miselia.rettung.' + fmt, roh = null;
      function weg() { try { localStorage.removeItem(key); } catch (x) { /* nada */ } }
      try { roh = localStorage.getItem(key); } catch (e) { return Promise.resolve(false); }
      if (!roh) return Promise.resolve(false);
      var o; try { o = JSON.parse(roh); } catch (e) { weg(); return Promise.resolve(false); }
      var v = D.validieren(R, o);
      if (!v.ok) { weg(); return Promise.resolve(false); }
      return store.hole(v.doc.id).then(function (ex) {
        if (ex && ex.aktualisiert >= v.doc.aktualisiert) return false;
        if (ex) R.slots.forEach(function (sl) { if (sl.typ === 'i' && !v.doc.daten[sl.id] && ex.daten[sl.id]) v.doc.daten[sl.id] = ex.daten[sl.id]; });
        return store.setze(v.doc).then(function () { return true; });
      }).then(function (r) { weg(); return r; }, function () { return false; });
    }));
  }
  function hinweisText(fmt, x) {          // 'menge:pos2' -> «Menge in Position 2»; 'bild:bild' -> «Bild (Referenzbild)»
    var p = String(x).split(':'), E = T.formate[fmt] && T.formate[fmt].felder;
    if (p[0] === 'menge') return fmtT(T.app.hinweisMenge, { n: (p[1] || '').replace(/\D/g, '') });
    if (p[0] === 'bild') return fmtT(T.app.hinweisBild, { feld: (E && E[p[1]] && E[p[1]].etikett) || p[1] });
    return String(x);
  }
  function migrationV1(store, regs, formate) {
    var res = { n: 0, hinweise: [] };
    var jobs = (formate || Object.keys(regs)).map(function (fmt) {
      var R = regs[fmt], schluessel = R.speicherV1, roh = null;
      try { roh = localStorage.getItem(schluessel); } catch (e) { return Promise.resolve(); }
      if (!roh) return Promise.resolve();
      return store.meta('v1-migriert:' + fmt).then(function (done) {
        if (done) return;
        var o; try { o = JSON.parse(roh); } catch (e) { return store.setzeMeta('v1-migriert:' + fmt, new Date().toISOString()); }
        var m = D.migrierenV1(R, o, { id: D.neuId(function () { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }) });
        if (!m.ok) return store.setzeMeta('v1-migriert:' + fmt, new Date().toISOString());
        var v = D.validieren(R, m.doc);
        if (!v.ok) return store.setzeMeta('v1-migriert:' + fmt, new Date().toISOString());
        return store.setze(v.doc).then(function () { res.n++; res.hinweise = res.hinweise.concat(m.hinweise.map(function (x) { return hinweisText(fmt, x); })); return store.setzeMeta('v1-migriert:' + fmt, new Date().toISOString()); });
      });
    });
    return Promise.all(jobs).then(function () { return res; });
  }

  /* ---------- selector de idioma: banderas de país (SVG propio, sin archivos ni emojis; Windows no pinta los emoji de bandera) ---------- */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) { var e = document.createElementNS(SVGNS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  // Todas miden 24×16 (3:2), igual que la de Colombia. es Colombia: tres franjas horizontales 2:1:1 (amarillo, azul, rojo) · de Suiza: fondo rojo #DA291C con cruz blanca centrada (brazos de 6/32 de ancho y 20/32 de largo, sobre el alto de la caja: 3 × 10) ·
  // fr Francia: tres franjas verticales iguales (azul, blanco, rojo) · it Italia: tres franjas verticales iguales (verde, blanco, rojo) ·
  // en Reino Unido: Union Jack simplificada (fondo azul, aspa blanca, aspa roja con el cambio de lado de San Patricio solo en medias bandas, cruz blanca con cruz roja encima).
  // bcms: mosaico 2×2 en la misma caja (arriba BA y HR, abajo ME y RS; cada cuadrante de 12×8), con cada bandera simplificada a lo que se reconoce en tamaño chico:
  // BA azul con triángulo amarillo y estrellas como puntos · HR rojo, blanco y azul con el escudo como damero · ME rojo con borde dorado y el águila como mancha dorada · RS rojo, azul y blanco.
  // Todos los idiomas de N.BANDERAS llevan bandera (ver sprachSchalter).
  var MOSAIK = [
    ['rect', { x: '0', y: '0', width: '12', height: '8', fill: '#002395' }],
    ['path', { d: 'M3.6 0H8.4V8z', fill: '#FECB00' }],
    ['circle', { cx: '3.31', cy: '1.26', r: '0.42', fill: '#FFFFFF' }],
    ['circle', { cx: '4.27', cy: '2.86', r: '0.42', fill: '#FFFFFF' }],
    ['circle', { cx: '5.23', cy: '4.46', r: '0.42', fill: '#FFFFFF' }],
    ['circle', { cx: '6.19', cy: '6.06', r: '0.42', fill: '#FFFFFF' }],
    ['circle', { cx: '7.12', cy: '7.5', r: '0.42', fill: '#FFFFFF' }],
    ['rect', { x: '12', y: '0', width: '12', height: '2.67', fill: '#FF0000' }],
    ['rect', { x: '12', y: '2.67', width: '12', height: '2.66', fill: '#FFFFFF' }],
    ['rect', { x: '12', y: '5.33', width: '12', height: '2.67', fill: '#171796' }],
    ['rect', { x: '16.6', y: '2.2', width: '2.8', height: '3.6', fill: '#FFFFFF', stroke: '#FF0000', 'stroke-width': '0.4' }],
    ['path', { d: 'M16.6 2.2H18V4h-1.4zM18 4h1.4v1.8H18z', fill: '#FF0000' }],
    ['rect', { x: '0', y: '8', width: '12', height: '8', fill: '#D4AF37' }],
    ['rect', { x: '0.7', y: '8.7', width: '10.6', height: '6.6', fill: '#C40308' }],
    ['path', { d: 'M6 10.2L7.1 11.2L8.9 10.8L8.1 12.2L7.2 13.8L6 13.4L4.8 13.8L3.9 12.2L3.1 10.8L4.9 11.2z', fill: '#D4AF37' }],
    ['rect', { x: '12', y: '8', width: '12', height: '2.67', fill: '#C6363C' }],
    ['rect', { x: '12', y: '10.67', width: '12', height: '2.66', fill: '#0C4076' }],
    ['rect', { x: '12', y: '13.33', width: '12', height: '2.67', fill: '#FFFFFF' }]
  ];
  var UNION_JACK = [
    ['rect', { x: '0', y: '0', width: '60', height: '40', fill: '#012169' }],
    ['path', { d: 'M0,0 L60,40 M60,0 L0,40', stroke: '#FFFFFF', 'stroke-width': '6', fill: 'none' }],
    ['path', { d: 'M30,20 H33.6 L60,37.6 V40 Z M30,20 H26.4 L0,2.4 V0 Z M30,20 V17.6 L56.4,0 H60 Z M30,20 V22.4 L3.6,40 H0 Z', fill: '#C8102E' }],
    ['path', { d: 'M30,0 V40 M0,20 H60', stroke: '#FFFFFF', 'stroke-width': '10', fill: 'none' }],
    ['path', { d: 'M30,0 V40 M0,20 H60', stroke: '#C8102E', 'stroke-width': '6', fill: 'none' }]
  ];
  var FLAGGEN = {
    es: { vb: '0 0 24 16', formen: [['rect', { x: '0', y: '0', width: '24', height: '8', fill: '#FCD116' }], ['rect', { x: '0', y: '8', width: '24', height: '4', fill: '#003893' }], ['rect', { x: '0', y: '12', width: '24', height: '4', fill: '#CE1126' }]] },
    de: { vb: '0 0 24 16', formen: [['rect', { x: '0', y: '0', width: '24', height: '16', fill: '#DA291C' }], ['path', { d: 'M10.5 3h3v3.5H17v3h-3.5V13h-3V9.5H7v-3h3.5z', fill: '#FFFFFF' }]] },
    fr: { vb: '0 0 24 16', formen: [['rect', { x: '0', y: '0', width: '8', height: '16', fill: '#0055A4' }], ['rect', { x: '8', y: '0', width: '8', height: '16', fill: '#FFFFFF' }], ['rect', { x: '16', y: '0', width: '8', height: '16', fill: '#EF4135' }]] },
    it: { vb: '0 0 24 16', formen: [['rect', { x: '0', y: '0', width: '8', height: '16', fill: '#009246' }], ['rect', { x: '8', y: '0', width: '8', height: '16', fill: '#FFFFFF' }], ['rect', { x: '16', y: '0', width: '8', height: '16', fill: '#CE2B37' }]] },
    en: { vb: '0 0 60 40', formen: UNION_JACK },
    bcms: { vb: '0 0 24 16', formen: MOSAIK }
  };
  function flagge(lang) {
    var f = FLAGGEN[lang], s;
    if (!N.BANDERAS[lang] || !f) return null;
    s = svgEl('svg', { viewBox: f.vb, width: '24', height: '16', 'aria-hidden': 'true', focusable: 'false', class: 'fm-flagge-svg' });
    f.formen.forEach(function (x) { s.appendChild(svgEl(x[0], x[1])); });
    return s;
  }
  // Selector compacto: un solo botón con el idioma actual (bandera de país; BCMS, el mosaico de BA, HR, ME y RS) que despliega la lista de los idiomas publicados (N.PUBLICADOS), cada uno con su nombre.
  // aktiv = idioma actual; onWahl(lang) se llama solo al elegir otro. Teclado: Enter, espacio o flecha abajo abren; flechas, Inicio y Fin recorren; Esc cierra y devuelve el foco; Tab cierra. También cierra el clic fuera.
  var spUid = 0;
  // Un nombre con «·» (el del BCMS) se parte solo después de un «·», nunca dentro de una palabra: cada tramo va entero en su propia línea.
  function nameTeile(name) {
    var t = String(name).split(' · '), out = [];
    if (t.length < 2) return [name];
    t.forEach(function (x, i) { if (i) out.push(' '); out.push(h('span', { class: 'fm-sprache-w', text: x + (i < t.length - 1 ? ' ·' : '') })); });
    return out;
  }
  function sprachSchalter(aktiv, onWahl) {
    var TT = root.TEXTE, L = (TT[aktiv] || T).sprache, uid = 'sprache-liste-' + (++spUid);
    var nameAkt = L[aktiv] || N.NOMBRES[aktiv], flAkt = flagge(aktiv);
    var dp = aktiv === 'fr' ? ' : ' : ': ';      // FR-9: en francés, espacio duro antes de los dos puntos («Langue : Français»)
    var box = h('div', { class: 'fm-sprache', 'data-sprache-gruppe': '1' });
    var knopf = h('button', { type: 'button', class: 'fm-sprache-knopf', 'data-aktion': 'sprache-menue', 'data-sprache-aktuell': aktiv, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': uid,
      'aria-label': L.label + dp + nameAkt, title: L.label + dp + nameAkt }, [flAkt || h('span', { class: 'fm-sprache-kurz', text: N.KURZ[aktiv] }), h('span', { class: 'fm-sprache-pfeil', 'aria-hidden': 'true', text: '▾' })]);
    var items = N.PUBLICADOS.map(function (l) {
      var name = L[l] || N.NOMBRES[l], an = l === aktiv, fl = flagge(l);
      var b = h('button', { type: 'button', class: 'fm-sprache-item' + (an ? ' an' : ''), role: 'menuitemradio', 'aria-checked': an ? 'true' : 'false', 'data-aktion': 'sprache', 'data-sprache': l, lang: l === 'bcms' ? N.HTMLLANG.bcms : l, tabindex: '-1',
        'aria-label': name, title: an ? name + ' (' + L.aktiv + ')' : (L.wechselnZu && L.wechselnZu[l]) || fmtT(L.wechseln, { name: name }) },
        [h('span', { class: 'fm-sprache-marke', 'aria-hidden': 'true' }, [fl || h('span', { class: 'fm-sprache-kurz', text: N.KURZ[l] })]), h('span', { class: 'fm-sprache-name' }, nameTeile(name))]);
      b.addEventListener('click', function (e) { e.stopPropagation(); zu(false); if (l !== aktiv) onWahl(l); });
      return b;
    });
    var panel = h('div', { class: 'fm-sprache-panel', id: uid, role: 'menu', 'aria-label': L.label, hidden: true }, items);
    function offen() { return !panel.hidden; }
    function zu(fokus) { if (!offen()) return; panel.hidden = true; knopf.setAttribute('aria-expanded', 'false'); if (fokus) knopf.focus(); }
    function platzieren() {          // dentro de la pantalla, aunque el botón esté pegado al borde
      var cl = knopf.closest('.formular'), vw = Math.min(document.documentElement.clientWidth, cl ? cl.getBoundingClientRect().right : Infinity), dx = 0, r;
      panel.style.left = '0px'; r = panel.getBoundingClientRect();
      if (r.right > vw - 8) dx = vw - 8 - r.right;
      if (r.left + dx < 8) dx = 8 - r.left;
      panel.style.left = dx + 'px';
    }
    function auf(ziel) {
      panel.hidden = false; knopf.setAttribute('aria-expanded', 'true'); platzieren();
      var f = ziel === 'ende' ? items[items.length - 1] : (items.filter(function (x) { return x.classList.contains('an'); })[0] || items[0]);
      f.focus();
    }
    knopf.addEventListener('click', function () { if (offen()) zu(false); else auf(); });
    knopf.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); auf(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); auf('ende'); }
    });
    panel.addEventListener('keydown', function (e) {
      var i = items.indexOf(document.activeElement), n = items.length;
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % n].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + n) % n].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); items[n - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zu(true); }
      else if (e.key === 'Tab') zu(false);
    });
    document.addEventListener('click', function (e) { if (offen() && !box.contains(e.target)) zu(false); });
    box.appendChild(knopf); box.appendChild(panel);
    return box;
  }

  var Formular = {
    setzeSprache: setzeSprache, sprache: function () { return LANG; }, sprachSchalter: sprachSchalter, flagge: flagge, seite: seite, bibliothek: bibliothek, rec: rec, RUTAS: RUTAS,
    h: h, $: $, $$: $$, fmtT: fmtT, dialog: dialog, herunterladen: herunterladen, sicherungsHinweis: sicherungsHinweis, exportDatei: exportDatei,
    lesen: lesen, importGrund: importGrund, importMeldung: importMeldung, rettungEinspielen: rettungEinspielen, dokumentBilder: dokumentBilder, migrationV1: migrationV1, hhmm: hhmm, VERZ: VERZ, bildNormalisieren: bildNormalisieren, bildMax: bildMax
  };
  root.Formular = Formular;
  if (typeof document !== 'undefined' && document.body && document.body.getAttribute('data-formato')) startFormat();
})(typeof window !== 'undefined' ? window : globalThis);
