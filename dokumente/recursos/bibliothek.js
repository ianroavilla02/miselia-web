/* bibliothek.js · página de entrada de /dokumente: dos columnas. Izquierda, «Documento nuevo» (los tres formatos); derecha, «Sus documentos» (lista guardada en este navegador).
   En cada documento: título (abre el editor), «Vista previa» (capa de solo lectura sobre la biblioteca, con la hoja del editor), «Descargar PDF» (abre el editor con el mismo flujo de «Crear PDF») y «Más» (Duplicar, Exportar, Eliminar).
   Al pie de la columna derecha, más discretos: Exportar todo, Importar y las dos notas de respaldo y consecutivo. En celular, una columna: primero lo nuevo, después los documentos.
   Idioma: el de la página (dokumente/ en alemán, documentos/ en español, etc.; el selector lleva a la biblioteca del otro idioma). Cada documento se abre en SU página de idioma (documentos/oferta/ para lang «es»); un documento nuevo nace en el idioma de la biblioteca.
   Necesita: nucleo.js, daten.js, texte.<idioma>.js, slots/*.js, speicher.js, formular.js (utilidades). */
(function (root) {
  'use strict';
  var F = root.Formular, D = root.Daten, N = root.Nucleo, REGS = root.Dokumente.slots, h = F.h, fmtT = F.fmtT;
  var LANG = F.sprache(), T = root.TEXTE[LANG];
  var REGL = {};                                  // registros por idioma: REGL.es.offerte ...
  N.PUBLICADOS.forEach(function (l) { REGL[l] = {}; Object.keys(REGS).forEach(function (f) { REGL[l][f] = D.fuerSprache(REGS[f], l); }); });
  function sp(d) { return d && N.PUBLICADOS.indexOf(d.lang) >= 0 ? d.lang : 'de'; }                // el idioma de un documento (publicado; si no, alemán)
  function pfad(f, l) { return F.seite(f, l); }  // de esta biblioteca a la página del formato (alemán: /dokumente/…, español: /documentos/…)
  function inSprache(l, fn) { var k = N.SPRACHE; N.setSprache(l); try { return fn(); } finally { N.setSprache(k); } }
  var FORMATE = ['offerte', 'rechnung', 'vorschlag'];
  var MELDUNG_MS = 7000, MELDUNG_WARN_MS = 15000;   // cuánto se queda un mensaje de estado (los avisos, más tiempo)
  var haupt = document.getElementById('haupt'), store = null, docs = [], status, banner, liste, hinweisEl, listeKopf, meldungT = 0;

  function meldung(text, warn) {
    status.textContent = text; status.className = 'bib-status' + (warn ? ' warn' : '');
    clearTimeout(meldungT);
    if (text) meldungT = setTimeout(function () { status.textContent = ''; status.className = 'bib-status'; }, warn ? MELDUNG_WARN_MS : MELDUNG_MS);
  }
  function datumZeit(iso) { var d = new Date(iso); return N.formatDatum(N.datumAusDate ? N.datumAusDate(d) : iso.slice(0, 10)) + ' ' + F.hhmm(d); }
  function titelVon(doc) {
    var l = sp(doc), R = REGL[l][doc.formato], S = D.anwenden(R, doc.daten), wort = root.TEXTE[l].bib.formate[doc.formato].wort, t = D.titel(R, S, wort);
    if (t === wort && R.titelSlots.length) return wort + ' · ' + root.TEXTE[l].bib.ohneTitel;
    return t;
  }
  // el nombre en la lista, sin repetir el tipo (el tipo va en su etiqueta): «OF-2026-0001 – Nombre»
  function titelKurz(doc) {
    var l = sp(doc), R = REGL[l][doc.formato], S = D.anwenden(R, doc.daten);
    var teile = (R.titelSlots || []).map(function (id) { return String(S[id] || '').trim(); }).filter(Boolean);
    if (teile.length) return teile.join(' – ');
    return R.titelSlots.length ? root.TEXTE[l].bib.ohneTitel : root.TEXTE[l].bib.formate[doc.formato].wort;
  }
  function gross(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }          // «cerrar» -> «Cerrar» para el nombre accesible del botón ×
  function neuId() { return D.neuId(function () { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }); }
  // Duplicar: número nuevo de la serie, fechas de hoy y la aceptación vacía (ver Daten.duplizieren); el número copiado sale de la serie enseguida
  function kopie(d) {
    var R = REGL[sp(d)][d.formato], lokal = root.Speicher.lokal;
    var nummern = R.nummerSlot ? docs.filter(function (o) { return o.formato === d.formato; }).map(function (o) { return o.daten[R.nummerSlot]; }).filter(Boolean) : [];
    var k = inSprache(sp(d), function () { return D.duplizieren(R, d, { id: neuId(), nummern: nummern, serien: lokal.serienLesen() }); });
    if (R.serie) lokal.serieVerbrauchen(R, k.daten[R.nummerSlot]);
    return k;
  }

  function sicherung() {
    return F.sicherungsHinweis(store).then(function (w) { banner.hidden = !w; banner.textContent = w === 'alt' ? T.app.sicherungAlt : w === 'nie' ? T.app.sicherungNie : ''; });
  }
  function nachExport() { return store.setzeMeta('letzterExport', new Date().toISOString()).then(sicherung); }

  /* ---------- enlaces de un documento ---------- */
  function editorUrl(d) { return pfad(d.formato, sp(d)) + '?id=' + encodeURIComponent(d.id); }
  function leseUrl(d) { return editorUrl(d) + '&modus=lesen'; }          // la hoja sola, sin formulario y sin guardar nada (formular.js)
  function pdfUrl(d) { return editorUrl(d) + '&drucken=1&zurueck=' + LANG; }             // el editor con el mismo flujo de «Crear PDF»: revisiones duras, aviso y diálogo de impresión

  /* ---------- menú «Más» de cada documento ---------- */
  var menueOffen = null, menueZaehler = 0;     // { knopf, panel }
  function menueZu(fokus) {
    if (!menueOffen) return;
    var m = menueOffen; menueOffen = null;
    m.panel.hidden = true; m.knopf.setAttribute('aria-expanded', 'false');
    if (fokus) m.knopf.focus();
  }
  function menuePunkte(panel) { return Array.prototype.slice.call(panel.querySelectorAll('[role=menuitem]')); }
  function menueAuf(knopf, panel, ziel) {
    menueZu(false);
    panel.hidden = false; knopf.setAttribute('aria-expanded', 'true'); menueOffen = { knopf: knopf, panel: panel };
    var vw = document.documentElement.clientWidth, r;                    // dentro de la pantalla, aunque el botón esté pegado al borde
    panel.style.left = '0px'; r = panel.getBoundingClientRect();
    var dx = 0; if (r.right > vw - 8) dx = vw - 8 - r.right; if (r.left + dx < 8) dx = 8 - r.left;
    panel.style.left = dx + 'px';
    panel.style.top = ''; panel.style.bottom = '';                       // si abajo no cabe y arriba sí, se abre hacia arriba
    r = panel.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 8 && knopf.getBoundingClientRect().top - r.height - 6 > 8) { panel.style.top = 'auto'; panel.style.bottom = 'calc(100% + 6px)'; }
    var p = menuePunkte(panel); (ziel === 'ende' ? p[p.length - 1] : p[0]).focus();
  }
  function menueBauen(d, tit) {
    var uid = 'bib-mehr-' + (++menueZaehler);
    var knopf = h('button', { type: 'button', class: 'fm-btn klein bib-mehr-knopf', 'data-aktion': 'mehr', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': uid, 'aria-label': T.app.mehr + ' · ' + tit },
      [h('span', { text: T.app.mehr }), h('span', { class: 'bib-pfeil', 'aria-hidden': 'true', text: '▾' })]);
    var punkte = [['duplizieren', T.akt.duplizieren], ['export', T.akt.exportieren], ['loeschen', T.akt.loeschen]].map(function (p) {
      return h('button', { type: 'button', role: 'menuitem', class: 'bib-mehr-punkt' + (p[0] === 'loeschen' ? ' loeschen' : ''), 'data-aktion': p[0], tabindex: '-1', text: p[1] });
    });
    var panel = h('div', { class: 'bib-mehr-panel', id: uid, role: 'menu', 'aria-label': T.app.mehr + ' · ' + tit, hidden: true }, punkte);
    knopf.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); menueAuf(knopf, panel); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); menueAuf(knopf, panel, 'ende'); }
    });
    panel.addEventListener('keydown', function (e) {
      var p = menuePunkte(panel), i = p.indexOf(document.activeElement), n = p.length;
      if (e.key === 'ArrowDown') { e.preventDefault(); p[(i + 1) % n].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); p[(i - 1 + n) % n].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); p[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); p[n - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); menueZu(true); }
      else if (e.key === 'Tab') menueZu(false);
    });
    return h('div', { class: 'bib-mehr' }, [knopf, panel]);
  }

  /* ---------- una fila de la lista ---------- */
  function zeile(d) {
    var R = REGL[sp(d)][d.formato], nr = R.nummerSlot ? d.daten[R.nummerSlot] : '', doppelt = nr && docs.some(function (o) { return o.id !== d.id && o.formato === d.formato && o.daten[R.nummerSlot] === nr; });
    var TD = root.TEXTE[sp(d)], wort = TD.bib.formate[d.formato].wort, tit = titelKurz(d), ctx = tit === wort ? wort : wort + ' ' + tit;
    var li = h('li', { class: 'bib-doc', 'data-id': d.id, 'data-formato': d.formato }, [
      h('div', { class: 'bib-doc-kopf' }, [
        h('span', { class: 'bib-badge', text: TD.bib.formate[d.formato].wort }),
        h('span', { class: 'bib-lang', lang: sp(d) === 'bcms' ? N.HTMLLANG.bcms : sp(d), title: TD.sprache[sp(d)], 'aria-label': TD.sprache[sp(d)] }, [F.flagge(sp(d)), h('span', { 'aria-hidden': 'true', text: sp(d).toUpperCase() })]),
        doppelt ? h('span', { class: 'bib-warn', text: T.bib.nummerDoppelt }) : null
      ]),
      h('a', { class: 'bib-doc-titel', href: editorUrl(d), text: tit }),
      h('span', { class: 'bib-doc-zeit', text: fmtT(T.bib.geaendert, { datum: datumZeit(d.aktualisiert) }) }),
      h('div', { class: 'bib-doc-akt' }, [
        h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'vorschau', 'aria-label': T.app.vorschau + ' · ' + ctx, text: T.app.vorschau }),
        h('a', { class: 'fm-btn klein primaer', 'data-pdf': '1', href: pdfUrl(d), 'aria-label': T.bib.pdfLaden + ' · ' + ctx, text: T.bib.pdfLaden }),
        menueBauen(d, ctx)
      ])
    ]);
    return li;
  }
  function zeichnen() {
    menueOffen = null;
    while (liste.firstChild) liste.removeChild(liste.firstChild);
    if (!docs.length) {
      liste.appendChild(h('li', { class: 'bib-leer' }, [
        h('span', { class: 'bib-leer-blatt', 'aria-hidden': 'true' }),
        h('p', { class: 'bib-leer-titel', text: T.bib.leerTitel }),
        h('p', { class: 'bib-leer-text', text: T.bib.leer })
      ]));
      return;
    }
    docs.forEach(function (d) { liste.appendChild(zeile(d)); });
  }
  function neuLaden() { return store.liste().then(function (l) { docs = l; zeichnen(); return sicherung(); }); }

  /* ---------- vista previa: la hoja del editor, de solo lectura, en una capa sobre la biblioteca ---------- */
  var capa = null;     // { fondo, box, ausloeser, zu, ... }
  function vorschauSchliessen(fokus) {
    if (!capa) return;
    var c = capa; capa = null;
    document.removeEventListener('keydown', c.taste, true);
    c.fondo.remove();
    haupt.inert = false; haupt.removeAttribute('aria-hidden'); document.documentElement.classList.remove('bib-vs-offen');
    if (fokus !== false && c.ausloeser && c.ausloeser.isConnected && c.ausloeser.focus) c.ausloeser.focus();
  }
  function vorschauOeffnen(d, ausloeser) {
    vorschauSchliessen(false);
    var wort = root.TEXTE[sp(d)].bib.formate[d.formato].wort, tit = titelKurz(d), ctx = tit === wort ? wort : wort + ' ' + tit, kopfText = T.app.vorschau + ' · ' + ctx;
    var zu = h('button', { type: 'button', class: 'fm-btn klein bib-vs-zu', 'aria-label': gross(T.akt.schliessen), title: gross(T.akt.schliessen) }, [h('span', { 'aria-hidden': 'true', text: '×' })]);
    var offnen = h('a', { class: 'fm-btn klein', href: editorUrl(d), text: T.akt.oeffnen });
    var pdf = h('a', { class: 'fm-btn klein primaer', 'data-pdf': '1', href: pdfUrl(d), text: T.bib.pdfLaden });
    var rahmen = h('iframe', { class: 'bib-vs-rahmen', src: leseUrl(d), title: kopfText });
    var box = h('div', { class: 'bib-vs-box', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'bib-vs-t', tabindex: '-1' }, [
      h('div', { class: 'bib-vs-kopf' }, [h('p', { class: 'bib-vs-titel', id: 'bib-vs-t', text: kopfText }), h('div', { class: 'bib-vs-akt' }, [offnen, pdf, zu])]),
      rahmen
    ]);
    var fondo = h('div', { class: 'bib-vs', 'data-vorschau': '1' }, [box]);
    var ordnung = [offnen, pdf, zu, rahmen];
    function taste(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); vorschauSchliessen(); }
      else if (e.key === 'Tab') {
        var a = document.activeElement, ersto = ordnung[0], letzto = ordnung[ordnung.length - 1];
        if (!box.contains(a)) { e.preventDefault(); ersto.focus(); }
        else if (e.shiftKey && a === ersto) { e.preventDefault(); letzto.focus(); }
        else if (!e.shiftKey && a === letzto) { e.preventDefault(); ersto.focus(); }
      }
    }
    zu.addEventListener('click', function () { vorschauSchliessen(); });
    fondo.addEventListener('click', function (e) { if (e.target === fondo) vorschauSchliessen(); });
    rahmen.addEventListener('load', function () {                      // Esc y Tab también cuentan con el foco dentro de la hoja (misma procedencia: se puede leer)
      try {
        rahmen.contentDocument.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { e.preventDefault(); vorschauSchliessen(); }
          else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); ordnung[0].focus(); }
        });
      } catch (x) { /* sin acceso: queda el cierre con el botón y el clic afuera */ }
    });
    document.addEventListener('keydown', taste, true);
    document.body.appendChild(fondo);
    haupt.inert = true; haupt.setAttribute('aria-hidden', 'true'); document.documentElement.classList.add('bib-vs-offen');
    capa = { fondo: fondo, box: box, ausloeser: ausloeser, taste: taste, rahmen: rahmen };
    zu.focus();
  }

  function dateiImport(text) {
    var res = D.pruefeDatei(text, REGS);
    if (!res.ok) { meldung(fmtT(T.bib.importFehler, { grund: F.importGrund(res) }), true); return Promise.resolve(false); }
    return Promise.all(res.docs.map(function (d) { return F.dokumentBilder(REGS[d.formato], d); })).then(function (liste2) {
      return Promise.all(liste2.map(function (d) { return store.hole(d.id).then(function (ex) {
        if (ex && ex.aktualisiert === d.aktualisiert) return false;      // la misma copia ya está: no se duplica
        if (ex) d.id = neuId();
        return store.setze(d).then(function () { return true; });
      }); }));
    }).then(function (neu) {
      var lokal = root.Speicher.lokal;                                   // el mayor consecutivo gana, los clientes se suman, lo habitual solo se completa
      if (res.serien) lokal.serienMischen(res.serien);
      if (res.kunden) lokal.kundenMischen(res.kunden);
      if (res.merken) lokal.merkenMischen(REGS, res.merken);
      meldung(res.docs.length ? F.importMeldung(neu.filter(Boolean).length, neu.filter(function (x) { return !x; }).length) : T.bib.zustandImportiert, false); return neuLaden(); }, function () { meldung(fmtT(T.bib.importFehler, { grund: T.import.wert.replace('{detail}', '') }), true); });
  }

  function spracheWechseln(l) {
    if (l === LANG) return;
    root.Speicher.lokal.spracheSchreiben(l);
    location.href = F.bibliothek(l);                     // la biblioteca del otro idioma (otra carpeta); los documentos no se tocan
  }

  function aufbauen() {
    haupt.className = 'bib';
    banner = h('p', { class: 'fm-banner', id: 'banner', role: 'status', hidden: true });
    status = h('p', { class: 'bib-status', id: 'status', role: 'status', 'aria-live': 'polite' });
    hinweisEl = h('p', { class: 'bib-status warn', id: 'hinweis', role: 'alert', hidden: true });
    liste = h('ul', { class: 'bib-liste', id: 'liste' });
    var neu = h('ul', { class: 'bib-neu' }, FORMATE.map(function (f, i) {
      var B = T.bib.formate[f];
      return h('li', {}, [h('a', { class: 'dok', href: pfad(f, LANG), 'data-neu': f }, [
        h('span', { class: 'n', text: '0' + (i + 1) }), h('span', { class: 't' }, [B.wort, h('small', { text: B.beschr })]), h('span', { class: 'ar', 'aria-hidden': 'true', text: '›' })])]);
    }));
    var vorl = h('ul', { class: 'bib-vorlagen' });
    FORMATE.forEach(function (f) { var R = REGL[LANG][f]; if (R.vorlage) vorl.appendChild(h('li', {}, [h('a', { class: 'fm-btn klein', target: '_blank', rel: 'noopener', href: F.rec() + 'vorlagen/' + encodeURIComponent(R.vorlage), text: T.akt.vorlage + ' · ' + T.bib.formate[f].wort })])); });
    var imp = h('input', { type: 'file', id: 'importdatei', accept: '.json,application/json', hidden: true, 'aria-label': T.akt.importieren });
    listeKopf = h('h2', { id: 'bib-h-liste', tabindex: '-1', text: T.bib.listeTitel });
    var spalteNeu = h('section', { class: 'bib-sek bib-sek-neu', 'aria-labelledby': 'bib-h-neu' }, [h('h2', { id: 'bib-h-neu', text: T.bib.neuTitel }), neu]);
    var spalteListe = h('section', { class: 'bib-sek bib-sek-liste', 'aria-labelledby': 'bib-h-liste' }, [
      listeKopf, status, liste,
      h('div', { class: 'bib-fuss' }, [
        h('div', { class: 'bib-aktionen' }, [
          h('button', { type: 'button', class: 'fm-link', 'data-aktion': 'alles-export', text: T.akt.alleExportieren }),
          h('button', { type: 'button', class: 'fm-link', 'data-aktion': 'import', text: T.akt.importieren }), imp
        ]),
        h('p', { class: 'privat', text: T.app.privat }),
        h('p', { class: 'privat', text: T.app.nummernHinweis })
      ])
    ]);
    var spalteVorl = vorl.childNodes.length ? h('section', { class: 'bib-sek bib-sek-vorl', 'aria-labelledby': 'bib-h-vorl' }, [h('h2', { id: 'bib-h-vorl', text: T.bib.vorlagenTitel }), vorl]) : null;
    [
      h('div', { class: 'bib-sprache' }, [F.sprachSchalter(LANG, spracheWechseln)]),
      h('header', { class: 'bib-kopf' }, [h('p', { class: 'kopf', text: T.app.name }), h('h1', { text: T.bib.titel }), h('p', { class: 'lead', text: T.bib.lead })]),
      banner, hinweisEl,
      h('div', { class: 'bib-spalten' }, [spalteNeu, spalteListe, spalteVorl])
    ].forEach(function (n) { if (n) haupt.appendChild(n); });

    document.addEventListener('click', function (e) { if (menueOffen && !(e.target.closest && e.target.closest('.bib-mehr'))) menueZu(false); });
    haupt.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-aktion]'); if (!b) return;
      var a = b.getAttribute('data-aktion'), li = b.closest('.bib-doc'), id = li && li.getAttribute('data-id');
      var d = id ? docs.filter(function (x) { return x.id === id; })[0] : null;
      if (a === 'mehr') {
        var pnl = document.getElementById(b.getAttribute('aria-controls'));
        if (menueOffen && menueOffen.knopf === b) menueZu(false); else menueAuf(b, pnl);
        return;
      }
      if (b.closest('.bib-mehr-panel')) menueZu(true);                    // se elige una acción: el menú se cierra y el foco vuelve a «Más»
      if (a === 'import') imp.click();
      else if (a === 'vorschau' && d) vorschauOeffnen(d, b);
      else if (a === 'alles-export') {
        var lokal = root.Speicher.lokal;
        // la copia completa lleva también el estado de este navegador: consecutivos, lista de clientes y lo habitual (para seguir en otro equipo)
        var vorlageDoc = { version: 2, art: 'sammlung', erstellt: new Date().toISOString(), dokumente: docs, serien: lokal.serienLesen(), kunden: lokal.kundenLesen(), merken: lokal.merkenLesen(REGS) };
        F.herunterladen('miselia-dokumente-' + N.heute() + '.json', JSON.stringify(vorlageDoc, null, 2));
        meldung(fmtT(T.bib.exportDatei, { name: 'miselia-dokumente-' + N.heute() + '.json' }), false); nachExport();
      } else if (a === 'export' && d) {
        var name = F.exportDatei(REGL[sp(d)][d.formato], d); F.herunterladen(name, JSON.stringify(d, null, 2)); meldung(fmtT(T.bib.exportDatei, { name: name }), false);
      } else if (a === 'duplizieren' && d) {
        var k = kopie(d);
        store.setze(k).then(function () { meldung(T.bib.dupliziert, false); return neuLaden(); }).then(function () {
          var neuLi = liste.querySelector('[data-id="' + k.id + '"] .bib-doc-titel'); if (neuLi) neuLi.focus();
        });
      } else if (a === 'loeschen' && d) {
        F.dialog({ titel: T.dialog.loeschen, text: fmtT(T.bib.loeschenFrageMit, { titel: titelVon(d) }), knoepfe: [{ label: T.akt.loeschen, wert: 'ja', primaer: true }, { label: T.akt.abbrechen, wert: null }] }).then(function (w) {
          if (w !== 'ja') return;
          store.loesche(d.id).then(function () { meldung(T.bib.geloescht, false); return neuLaden(); }).then(function () { listeKopf.focus(); });   // el foco no se pierde: va al título de la lista
        });
      }
    });
    imp.addEventListener('change', function () {
      var f = imp.files && imp.files[0]; imp.value = ''; if (!f) return;
      F.lesen(f).then(dateiImport, function (err) { meldung(fmtT(T.bib.importFehler, { grund: T.import[err.message] || T.import['kein-text'] }), true); });
    });
  }

  aufbauen();
  document.title = T.app.name + ' · ' + T.bib.titel;
  document.documentElement.setAttribute('lang', N.HTMLLANG[LANG] || 'de-CH');
  root.Speicher.oeffnen().then(function (st) {
    store = st;
    return F.migrationV1(st, REGS).then(function (mig) { return F.rettungEinspielen(st, REGS).then(function () { return mig; }); }).then(function (mig) {
      if (st.fluechtig) { hinweisEl.hidden = false; hinweisEl.textContent = T.app.speicherNichtVerfuegbar; }
      else if (mig.n) { hinweisEl.hidden = false; hinweisEl.textContent = T.app.migriert + (mig.hinweise.length ? ' ' + fmtT(T.app.migriertHinweis, { liste: mig.hinweise.join(', ') }) : ''); }
      return neuLaden();
    });
  }).then(function () { document.documentElement.setAttribute('data-bereit', '1'); });
  root.Bibliothek = { sprache: function () { return LANG; }, docs: function () { return docs; }, store: function () { return store; }, neuLaden: neuLaden };
})(window);
