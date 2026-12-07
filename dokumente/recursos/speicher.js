/* speicher.js · biblioteca de documentos en IndexedDB (varios documentos; las imágenes no caben en los 5 MB de localStorage).
   Sin servidor: todo queda en este navegador. Si IndexedDB no existe (algunos modos privados) cae a memoria y avisa (fluechtig = true).
   API (todo devuelve promesas): liste(formato?) · hole(id) · setze(doc) · loesche(id) · meta(k) · setzeMeta(k, v) · persistent()
   Además, el estado pequeño de este navegador vive en localStorage (síncrono, validado al leer: un JSON dañado nunca rompe nada):
     miselia.serie.v1   consecutivos {offerte:{jahr,letzte}, rechnung:{...}}
     miselia.merken.v1  lo habitual por formato {offerte:{id: dato}, ...} (sin imágenes: esas van en IndexedDB, meta «merken.bild.<formato>.<id>»)
     miselia.kunden.v1  lista de clientes (los 200 más recientes)
     miselia.sprache    idioma elegido: uno de los idiomas publicados (Nucleo.PUBLICADOS; texto plano; cualquier otro valor se ignora y vale «de»)
   Si el navegador no deja escribir (ventana privada) el estado se mantiene en memoria mientras la página esté abierta. */
(function (root) {
  'use strict';
  var DB = 'miselia-dokumente', STORE = 'dokumente', META = 'meta';

  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function tx(done) { return new Promise(function (res, rej) { done.oncomplete = res; done.onabort = function () { rej(done.error || new Error('abgebrochen')); }; done.onerror = function () { rej(done.error); }; }); }

  function ausIdb(db) {
    function holeStore(modus, namen) { var t = db.transaction(namen || [STORE], modus); return { t: t, s: t.objectStore((namen || [STORE])[0]) }; }
    return {
      fluechtig: false,
      liste: function (formato) {
        var x = holeStore('readonly');
        var r = formato ? x.s.index('formato').getAll(formato) : x.s.getAll();
        return req(r).then(function (l) { return l.sort(function (a, b) { return a.aktualisiert < b.aktualisiert ? 1 : a.aktualisiert > b.aktualisiert ? -1 : 0; }); });
      },
      hole: function (id) { return req(holeStore('readonly').s.get(id)).then(function (d) { return d || null; }); },
      setze: function (doc) { try { var x = holeStore('readwrite'); x.s.put(doc); return tx(x.t); } catch (e) { return Promise.reject(e); } },
      loesche: function (id) { try { var x = holeStore('readwrite'); x.s.delete(id); return tx(x.t); } catch (e) { return Promise.reject(e); } },
      meta: function (k) { return req(holeStore('readonly', [META]).s.get(k)).then(function (r) { return r ? r.v : null; }); },
      setzeMeta: function (k, v) { try { var x = holeStore('readwrite', [META]); x.s.put({ k: k, v: v }); return tx(x.t); } catch (e) { return Promise.reject(e); } },
      persistent: function () {
        try { if (root.navigator && root.navigator.storage && root.navigator.storage.persist) return root.navigator.storage.persist().catch(function () { return false; }); } catch (e) { /* nada */ }
        return Promise.resolve(false);
      }
    };
  }

  function ausSpeicher() {                 // respaldo en memoria (no persiste)
    var docs = {}, meta = {};
    function kopie(o) { return o === null || o === undefined ? o : JSON.parse(JSON.stringify(o)); }
    return {
      fluechtig: true,
      liste: function (formato) { return Promise.resolve(Object.keys(docs).map(function (k) { return kopie(docs[k]); }).filter(function (d) { return !formato || d.formato === formato; }).sort(function (a, b) { return a.aktualisiert < b.aktualisiert ? 1 : -1; })); },
      hole: function (id) { return Promise.resolve(docs[id] ? kopie(docs[id]) : null); },
      setze: function (doc) { docs[doc.id] = kopie(doc); return Promise.resolve(); },
      loesche: function (id) { delete docs[id]; return Promise.resolve(); },
      meta: function (k) { return Promise.resolve(meta[k] === undefined ? null : meta[k]); },
      setzeMeta: function (k, v) { meta[k] = v; return Promise.resolve(); },
      persistent: function () { return Promise.resolve(false); }
    };
  }

  function oeffnen() {
    return new Promise(function (res) {
      if (!root.indexedDB) { res(ausSpeicher()); return; }
      var r;
      try { r = root.indexedDB.open(DB, 1); } catch (e) { res(ausSpeicher()); return; }
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('formato', 'formato');
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'k' });
      };
      r.onsuccess = function () { res(ausIdb(r.result)); };
      r.onerror = function () { res(ausSpeicher()); };
      r.onblocked = function () { res(ausSpeicher()); };
    });
  }

  /* ---------- estado pequeño en localStorage ---------- */
  var KEY = { serien: 'miselia.serie.v1', merken: 'miselia.merken.v1', kunden: 'miselia.kunden.v1', sprache: 'miselia.sprache' };
  var mem = {};
  function lsLesen(k) {
    var roh = null;
    try { roh = root.localStorage.getItem(k); } catch (e) { return eig(mem, k) ? mem[k] : null; }
    if (!roh) return eig(mem, k) ? mem[k] : null;
    try { return JSON.parse(roh); } catch (e) { return null; }               // dañado: se ignora (y se reescribe en el próximo guardado)
  }
  function lsSchreiben(k, v) { mem[k] = v; try { root.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function eig(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  var D = function () { return root.Daten; };
  var FORMATE = ['offerte', 'rechnung', 'vorschlag'];
  // Lo recordado de los formatos que esta página conoce (validado) más, tal cual, lo de los demás formatos: guardar aquí no borra lo de allá.
  function merkenBasis(regs) {
    var raw = lsLesen(KEY.merken), out = D().merkenLesen(regs, raw);
    FORMATE.forEach(function (f) { if (!regs[f] && raw && typeof raw === 'object' && eig(raw, f) && raw[f] && typeof raw[f] === 'object') out[f] = raw[f]; });
    return out;
  }

  // idioma elegido: texto plano, uno de los idiomas publicados (Nucleo.PUBLICADOS; sin Nucleo, de y es). Cualquier otra cosa (valor ajeno, JSON dañado) vale 'de'. Sin red: solo localStorage.
  function sprachenOk() { return (root.Nucleo && root.Nucleo.PUBLICADOS) || ['de', 'es']; }
  function sprachGueltig(l) { var L = sprachenOk(); return typeof l === 'string' && L.indexOf(l) >= 0; }
  function spracheLesen() {
    var v = null;
    try { v = root.localStorage.getItem(KEY.sprache); } catch (e) { v = eig(mem, KEY.sprache) ? mem[KEY.sprache] : null; }
    if (v === null || v === undefined) v = eig(mem, KEY.sprache) ? mem[KEY.sprache] : null;
    return sprachGueltig(v) ? v : 'de';
  }
  function spracheSchreiben(l) {
    if (!sprachGueltig(l)) return false;
    mem[KEY.sprache] = l;
    try { root.localStorage.setItem(KEY.sprache, l); return true; } catch (e) { return false; }
  }

  var lokal = {
    KEY: KEY,
    spracheLesen: spracheLesen, spracheSchreiben: spracheSchreiben,
    serienLesen: function () { return D().serienPruefen(lsLesen(KEY.serien), false).serien; },
    // un número consumido no vuelve nunca: se guarda el mayor entre lo que había y lo nuevo (otra pestaña pudo avanzar el contador)
    serieVerbrauchen: function (R, nummer) {
      var neu = D().serieVerbrauchen(R, this.serienLesen(), nummer);
      lsSchreiben(KEY.serien, neu); return neu;
    },
    serienMischen: function (fremd) { var neu = D().serienZusammen(this.serienLesen(), fremd); lsSchreiben(KEY.serien, neu); return neu; },
    merkenLesen: function (regs) { return D().merkenLesen(regs, lsLesen(KEY.merken)); },
    merkenSchreiben: function (regs, fmt, map) {          // solo cambia el formato dado; lo vacío no borra lo recordado
      var alle = merkenBasis(regs), akt = alle[fmt] || {};
      Object.keys(map).forEach(function (k) { akt[k] = map[k]; });
      alle[fmt] = akt; lsSchreiben(KEY.merken, alle); return alle;
    },
    merkenMischen: function (regs, fremd) {               // importar: solo se completa lo que aquí todavía no se recuerda
      var alle = merkenBasis(regs);
      Object.keys(fremd || {}).forEach(function (f) { if (!regs[f]) return; alle[f] = alle[f] || {}; Object.keys(fremd[f]).forEach(function (k) { if (!eig(alle[f], k)) alle[f][k] = fremd[f][k]; }); });
      lsSchreiben(KEY.merken, alle); return alle;
    },
    merkenLoeschen: function (regs, fmt, ids, R) {        // «Auf Standard zurücksetzen» (con R, los slots por emisor solo borran el del emisor de ese idioma)
      var alle = merkenBasis(regs);
      if (alle[fmt] && R && D().merkenLoeschenIn) D().merkenLoeschenIn(alle[fmt], R, ids);
      else (ids || []).forEach(function (id) { if (alle[fmt]) delete alle[fmt][id]; });
      lsSchreiben(KEY.merken, alle); return alle;
    },
    kundenLesen: function () { return D().kundenPruefen(lsLesen(KEY.kunden), false).kunden; },
    kundenEintragen: function (k) { var neu = D().kundenEintragen(this.kundenLesen(), k); lsSchreiben(KEY.kunden, neu); return neu; },
    kundenMischen: function (fremd) { var neu = D().kundenZusammen(this.kundenLesen(), fremd); lsSchreiben(KEY.kunden, neu); return neu; }
  };

  root.Speicher = { oeffnen: oeffnen, DB: DB, lokal: lokal };
})(typeof window !== 'undefined' ? window : globalThis);
