/* slots/geschaeftsvorschlag.js · registro de slots del Geschäftsvorschlag (única fuente de verdad). Ver slots/offerte.js para la leyenda de tipos.
   Cada slot que aparece más de una vez en el documento (telefon, email, web) se escribe una vez y se propaga a todas sus apariciones.
   Las condiciones del contrato (24 meses de garantía, 30/15/7 días, 25 % de plata, 750, 10 años, «Miselia GmbH») NO son slots:
   citan cláusulas del contrato MTC en el pie de cada hoja y quedan fijas. */
(function (root) {
  'use strict';
  var slots = [
    { id: 'telefon', abschnitt: 'kontakt', seite: 1, typ: 't', miselia: true, default: 'MSA · 078\u00A0665\u00A067\u00A043' },
    { id: 'email', abschnitt: 'kontakt', seite: 1, typ: 't', miselia: true, default: 'miselia@miseliaschmuck.com', regel: { email: true } },
    { id: 'web', abschnitt: 'kontakt', seite: 1, typ: 't', miselia: true, default: 'miseliaschmuck.com' },
    // Tarjeta del maestro: sin valores iniciales (los datos de una persona real los carga quien usa el módulo; quedan solo en su navegador).
    // max = tope de caracteres: la tarjeta de la hoja 4 tiene lugar para unas 200 letras sin empujar las secciones de abajo.
    { id: 'meister_name', abschnitt: 'meister', seite: 4, typ: 't', merken: true, max: 40 },
    { id: 'meister_handle', abschnitt: 'meister', seite: 4, typ: 't', merken: true, max: 60, regel: { handle: true } },
    { id: 'meister_email', abschnitt: 'meister', seite: 4, typ: 't', merken: true, max: 60, regel: { email: true } },
    { id: 'meister_text', abschnitt: 'meister', seite: 4, typ: 'a', merken: true, max: 200 },
    // '' = sin foto (círculo vacío); otro valor = imagen elegida (data:image/jpeg|png|webp)
    { id: 'meister_foto', abschnitt: 'meister', seite: 4, typ: 'i', merken: true, rahmen: { w: 20.1, h: 20.1, form: 'redondo', modus: 'meister_foto_modus', fx: 'meister_foto_fx', fy: 'meister_foto_fy', zoom: 'meister_foto_zoom' } },
    // Encuadre de la foto (claves internas, no se imprimen): modo '' = automático · 'llenar' · 'completa'; punto de enfoque fx, fy y zoom en %. El círculo mide 84 px y la foto queda 3 px dentro del anillo (inset:3px en el CSS).
    { id: 'meister_foto_modus', typ: 't', intern: true, merken: true, default: '' },
    { id: 'meister_foto_fx', typ: 'p', intern: true, merken: true, default: '50' },
    { id: 'meister_foto_fy', typ: 'p', intern: true, merken: true, default: '50' },
    { id: 'meister_foto_zoom', typ: 'p', intern: true, merken: true, default: '100' }
  ];
  var R = {
    formato: 'vorschlag', version: 2, lang: 'de',
    speicherV1: 'miselia.vorschlag.de.v1',
    seiten: 8, seitenSel: '.hoja',
    nummerSlot: null,
    ableitungen: [],
    titelSlots: [],
    pflicht: [],
    karte: ['meister_name', 'meister_handle', 'meister_email', 'meister_text', 'meister_foto'],   // si todos están vacíos, la tarjeta de la hoja 4 sale vacía: aviso blando al imprimir
    abschnitte: ['kontakt', 'meister'],
    schritte: [
      { id: 'meister', seite: 4, items: [{ note: 'meister' }, 'meister_name', 'meister_handle', 'meister_email', 'meister_text', 'meister_foto'] },
      { id: 'pruefen', seite: 1, pruefen: true, items: [
        { zusammenfassung: [{ id: 'meister', felder: ['meister_name', 'meister_handle'], ziel: 'meister_name' }] },
        { falte: 'miselia', pruefe: ['telefon', 'email', 'web'], standard: true, items: [{ note: 'kontakt' }, 'telefon', 'email', 'web'] },
        { avisen: true }, { aktionen: true }] }
    ],
    ziele: {},
    hell: false,
    vorlage: null,
    slots: slots,
    rechnen: function () { return {}; }
  };
  // Español: la hoja 4 lleva la misma tarjeta vacía que el alemán. El teléfono del alemán va agrupado a la suiza (H8, 2026-12-07); el español conserva el suyo sin cambio.
  R.sprachen = {
    es: { vorlage: null, hell: false, defaults: { telefon: 'MSA · 0786656743' }, vorschlag: {} },
    fr: {
      vorlage: null, hell: false,
      defaults: {
        telefon: 'MSA · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: {}
    },
    it: {
      vorlage: null, hell: false,
      defaults: {
        telefon: 'MSA · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: { }
    },
    en: {
      vorlage: null, hell: false,
      defaults: {
        telefon: 'MSA · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: {}
    },
    bcms: {
      vorlage: null, hell: false,
      defaults: {
        telefon: 'MSA · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: {}
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  else { root.Dokumente = root.Dokumente || { slots: {} }; root.Dokumente.slots.vorschlag = R; }
})(typeof window !== 'undefined' ? window : globalThis);
