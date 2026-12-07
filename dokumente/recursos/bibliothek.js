/* bibliothek.js · página de entrada de /dokumente: lista de documentos guardados en este navegador y los tres formatos.
   Acciones: nuevo (los tres formatos), abrir, duplicar, eliminar (con confirmación), exportar uno o todo, importar (validación estricta).
   Idioma: el de la página (dokumente/ en alemán, documentos/ en español; el selector de banderas lleva a la biblioteca del otro idioma). Cada documento se abre en SU página de idioma (documentos/oferta/ para lang «es»); un documento nuevo nace en el idioma de la biblioteca.
   Necesita: nucleo.js, daten.js, texte.de.js, texte.es.js, slots/*.js, speicher.js, formular.js (utilidades). */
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
  var haupt = document.getElementById('haupt'), store = null, docs = [], status, banner, liste, hinweisEl;

  function meldung(text, warn) { status.textContent = text; status.className = 'bib-status' + (warn ? ' warn' : ''); }
  function datumZeit(iso) { var d = new Date(iso); return N.formatDatum(N.datumAusDate ? N.datumAusDate(d) : iso.slice(0, 10)) + ' ' + F.hhmm(d); }
  function titelVon(doc) {
    var l = sp(doc), R = REGL[l][doc.formato], S = D.anwenden(R, doc.daten), wort = root.TEXTE[l].bib.formate[doc.formato].wort, t = D.titel(R, S, wort);
    if (t === wort && R.titelSlots.length) return wort + ' · ' + root.TEXTE[l].bib.ohneTitel;
    return t;
  }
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

  function zeile(d) {
    var R = REGL[sp(d)][d.formato], nr = R.nummerSlot ? d.daten[R.nummerSlot] : '', doppelt = nr && docs.some(function (o) { return o.id !== d.id && o.formato === d.formato && o.daten[R.nummerSlot] === nr; });
    var verz = pfad(d.formato, sp(d)), TD = root.TEXTE[sp(d)];
    var li = h('li', { class: 'bib-doc', 'data-id': d.id, 'data-formato': d.formato }, [
      h('div', { class: 'bib-doc-kopf' }, [
        h('span', { class: 'bib-badge', text: TD.bib.formate[d.formato].wort }),
        h('span', { class: 'bib-lang', lang: sp(d) === 'bcms' ? N.HTMLLANG.bcms : sp(d), title: TD.sprache[sp(d)], 'aria-label': TD.sprache[sp(d)] }, [F.flagge(sp(d)), h('span', { 'aria-hidden': 'true', text: sp(d).toUpperCase() })]),
        h('a', { class: 'bib-doc-titel', href: verz + '?id=' + encodeURIComponent(d.id), text: titelVon(d) }),
        h('span', { class: 'bib-doc-zeit', text: fmtT(T.bib.geaendert, { datum: datumZeit(d.aktualisiert) }) }),
        doppelt ? h('span', { class: 'bib-warn', text: T.bib.nummerDoppelt }) : null
      ]),
      h('div', { class: 'bib-doc-akt' }, [
        h('a', { class: 'fm-btn klein', href: verz + '?id=' + encodeURIComponent(d.id), text: T.akt.oeffnen }),
        h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'duplizieren', text: T.akt.duplizieren }),
        h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'export', text: T.akt.exportieren }),
        h('button', { type: 'button', class: 'fm-btn klein loeschen', 'data-aktion': 'loeschen', text: T.akt.loeschen })
      ])
    ]);
    return li;
  }
  function zeichnen() {
    while (liste.firstChild) liste.removeChild(liste.firstChild);
    if (!docs.length) { liste.appendChild(h('li', { class: 'bib-leer', text: T.bib.leer })); return; }
    docs.forEach(function (d) { liste.appendChild(zeile(d)); });
  }
  function neuLaden() { return store.liste().then(function (l) { docs = l; zeichnen(); return sicherung(); }); }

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
    [
      h('div', { class: 'bib-sprache' }, [F.sprachSchalter(LANG, spracheWechseln)]),
      h('p', { class: 'kopf', text: T.app.name }), h('h1', { text: T.bib.titel }), h('p', { class: 'lead', text: T.bib.lead }),
      banner, hinweisEl,
      h('h2', { text: T.bib.neuTitel }), neu,
      h('h2', { text: T.bib.listeTitel }), liste,
      h('div', { class: 'bib-aktionen' }, [
        h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'alles-export', text: T.akt.alleExportieren }),
        h('button', { type: 'button', class: 'fm-btn klein', 'data-aktion': 'import', text: T.akt.importieren }), imp
      ]),
      status,
      vorl.childNodes.length ? h('h2', { text: T.bib.vorlagenTitel }) : null, vorl.childNodes.length ? vorl : null,
      h('p', { class: 'privat', text: T.app.privat }),
      h('p', { class: 'privat', text: T.app.nummernHinweis })
    ].forEach(function (n) { if (n) haupt.appendChild(n); });

    haupt.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-aktion]'); if (!b) return;
      var a = b.getAttribute('data-aktion'), li = b.closest('.bib-doc'), id = li && li.getAttribute('data-id');
      var d = id ? docs.filter(function (x) { return x.id === id; })[0] : null;
      if (a === 'import') imp.click();
      else if (a === 'alles-export') {
        var lokal = root.Speicher.lokal;
        // la copia completa lleva también el estado de este navegador: consecutivos, lista de clientes y lo habitual (para seguir en otro equipo)
        var vorlageDoc = { version: 2, art: 'sammlung', erstellt: new Date().toISOString(), dokumente: docs, serien: lokal.serienLesen(), kunden: lokal.kundenLesen(), merken: lokal.merkenLesen(REGS) };
        F.herunterladen('miselia-dokumente-' + N.heute() + '.json', JSON.stringify(vorlageDoc, null, 2));
        meldung(fmtT(T.bib.exportDatei, { name: 'miselia-dokumente-' + N.heute() + '.json' }), false); nachExport();
      } else if (a === 'export' && d) {
        var name = F.exportDatei(REGL[sp(d)][d.formato], d); F.herunterladen(name, JSON.stringify(d, null, 2)); meldung(fmtT(T.bib.exportDatei, { name: name }), false);
      } else if (a === 'duplizieren' && d) {
        store.setze(kopie(d)).then(function () { meldung(T.bib.dupliziert, false); return neuLaden(); });
      } else if (a === 'loeschen' && d) {
        F.dialog({ titel: T.dialog.loeschen, text: fmtT(T.bib.loeschenFrageMit, { titel: titelVon(d) }), knoepfe: [{ label: T.akt.loeschen, wert: 'ja', primaer: true }, { label: T.akt.abbrechen, wert: null }] }).then(function (w) {
          if (w !== 'ja') return;
          store.loesche(d.id).then(function () { meldung(T.bib.geloescht, false); return neuLaden(); });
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
