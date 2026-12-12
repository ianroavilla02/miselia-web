/* slots/offerte.js · registro de slots de la Offerte (única fuente de verdad: formulario, plantilla, cuentas y pruebas salen de aquí).
   Los ids no cambian con el idioma; los rótulos viven en texte.<lang>.js. Los ids son el contrato de datos v2: no se renombran.
   Tipos: t texto · a texto largo · d fecha · m monto CHF · p porcentaje · n cantidad · r Ja/Nein · i imagen · s lista (texto con sugerencias) · c calculado.
   default: valor inicial; '@heute' = hoy · '@heute+30' = hoy + 30 días · '@naechste' = siguiente número de la serie.
   leerOhne: el valor inicial no aparece en la plantilla en blanco (el aprobado muestra el texto guía).
   regel:   pflicht (aviso al imprimir si falta) · nichtVor (fecha no anterior a otro slot) · min/max (porcentaje) · email · vorschlag (sugerencias)
            · gleichWie (vacío = copia de otro slot).
   merken:  el último valor escrito se recuerda en este navegador y es el valor inicial de los documentos nuevos.
   fest:    dato custodiado del emisor (razón social, número de empresa, dirección, correo, firma de la casa): constante por idioma, sin campo en el formulario, nunca recordado y vuelto a poner al abrir o importar un documento (daten.js · festErzwingen).
   miselia: pertenece al bloque «Angaben von Miselia» (datos fijos o habituales de la casa; «Auf Standard zurücksetzen»).
   kopieLeer: queda vacío al duplicar el documento (la aceptación se firma de nuevo).
   intern:  clave que no se imprime (no existe en la plantilla): guarda un hecho del documento. No es parte del inventario del contrato.
   schritte: pasos del formulario guiado (el formulario se genera de aquí; cada campo del formulario aparece en exactamente un paso).
            item = id de slot · {zwei:[ids]} (dos columnas) · {gruppe, items} (recuadro con título) · {falte, items, pruefe?, oeffnetBei?, keinAuto?, standard?} (bloque plegable)
            · {chips:[ids], items} (fila de «Automatisch ausgefüllt» con «ändern» que abre los campos) · {zusammenfassung:[{id, felder, ziel}]} · {avisen:true} · {aktionen:true} · {note}.
            seite: hoja de la vista previa a la que salta el paso. pruefen: último paso (revisión).
   ableitungen: campos automáticos editables (art: datumPlus · zahlung). Si la persona los corrige a mano, el hecho queda en la clave interna «manuell».
   idiomas: R.sprachen = {es: {...}} sobrescribe por idioma lo que NO es un id: valores iniciales (defaults), sugerencias (vorschlag), el PDF «a mano» (vorlage, hell), el largo máximo de un campo (max) y
            las palabras de los pagos (worte). Los ids, los tipos y los pasos son los mismos en todos los idiomas. Daten.fuerSprache(R, lang) devuelve el registro del idioma. */
(function (root) {
  'use strict';
  var slots = [
    // ---- Seite 1 ----
    { id: 'nr', abschnitt: 1, seite: 1, typ: 't', default: '@naechste', regel: { pflicht: true } },
    // max 28 (weich = solo guía del contador, no corta lo que se escribe o se pega): medido con OF-2026-9999 y nombres reales de letras anchas
    // (p. ej. «Dr. med. Wilhelm Wymann-Mumenthaler» cabe hasta 29 caracteres); en MAYÚSCULAS caben menos (unos 23). Quien manda es el aviso en vivo
    // que mide la caja de la portada («zu lang») y el bloqueo del PDF cuando no cabe.
    { id: 'fuer', abschnitt: 1, seite: 1, typ: 't', max: 28, weich: true, regel: { pflicht: true } },
    { id: 'ausgestellt', abschnitt: 1, seite: 1, typ: 'd', default: '@heute', zwei: true },
    { id: 'gueltig', abschnitt: 1, seite: 1, typ: 'd', default: '@heute+30', zwei: true, regel: { nichtVor: 'ausgestellt' } },
    { id: 'kontakt', abschnitt: 1, seite: 1, typ: 'a', miselia: true, default: 'miselia@miseliaschmuck.com · 0786656743' },
    // ---- Seite 2 ----
    // Referenzbild: el ancho impreso de la imagen es 63,7 mm (5 mm de margen a cada lado dentro del marco de la hoja 2). El alto sale de la caja real de la hoja, que cambia con el texto y con «hell» (98 a 117 mm); `h: 99` es solo el valor de respaldo mientras no se mide. Con imagen cargada se encuadra con los ajustes de abajo.
    { id: 'bild', abschnitt: 2, seite: 2, typ: 'i', rahmen: { w: 63.7, h: 99, form: 'vertical', modus: 'bild_modus', fx: 'bild_fx', fy: 'bild_fy', zoom: 'bild_zoom' } },
    // Encuadre de la imagen (claves internas, no se imprimen): modo '' = automático · 'llenar' · 'completa'; punto de enfoque fx, fy y zoom en %.
    { id: 'bild_modus', typ: 't', intern: true, default: '' },
    { id: 'bild_fx', typ: 'p', intern: true, default: '50' },
    { id: 'bild_fy', typ: 'p', intern: true, default: '50' },
    { id: 'bild_zoom', typ: 'p', intern: true, default: '100' },
    { id: 'p01_name', abschnitt: 2, seite: 2, typ: 't' },
    { id: 'p02_linie', abschnitt: 2, seite: 2, typ: 's', regel: { vorschlag: ['Kollektion', 'nach Mass', 'individualisierbar', 'Unikat'] } },
    { id: 'p03_beschreibung', abschnitt: 2, seite: 2, typ: 'a' },
    { id: 'p04_gold', abschnitt: 2, seite: 2, typ: 't' },
    { id: 'p05_silber', abschnitt: 2, seite: 2, typ: 't' },
    { id: 'p06_smaragd', abschnitt: 2, seite: 2, typ: 't' },
    { id: 'p07_masse', abschnitt: 2, seite: 2, typ: 't' },
    { id: 'p08_fertigung', abschnitt: 2, seite: 2, typ: 't' },
    { id: 'p09_uebergabe', abschnitt: 2, seite: 2, typ: 't', merken: true },
    { id: 'entwurf_wert', abschnitt: 2, gruppe: 'entwurf', seite: 2, typ: 't', merken: true },
    { id: 'entwurf_abzug', abschnitt: 2, gruppe: 'entwurf', seite: 2, typ: 'r', merken: true },
    // El porcentaje de la Anzahlung es política de Miselia y no está escrita: sin valor inicial; se escribe una vez y se recuerda.
    { id: 'anzahlung_pct', abschnitt: 2, gruppe: 'zahlung', seite: 2, typ: 'p', intern: true, merken: true, regel: { min: 0, max: 100 } },
    { id: 'anzahlung', abschnitt: 2, gruppe: 'zahlung', seite: 2, typ: 't' },
    { id: 'restbetrag', abschnitt: 2, gruppe: 'zahlung', seite: 2, typ: 't' },
    { id: 'zahlungsart', abschnitt: 2, gruppe: 'zahlung', seite: 2, typ: 't', merken: true },
    // Texto aprobado del Geschäftsvorschlag (garantía de 24 meses). El camino de reclamo no está escrito: lo agrega la persona.
    { id: 'garantie', abschnitt: 2, seite: 2, typ: 'a', leerOhne: true, default: 'Garantie von 24 Monaten: Herstellung, Montage, Lötung, Fassung, Verschlüsse und Veredelung.' },
    // ---- Seite 3 ----
    { id: 'b01', abschnitt: 3, seite: 3, typ: 'm', zeile: '01' },
    { id: 'b02', abschnitt: 3, seite: 3, typ: 'm', zeile: '02' },
    { id: 'b03', abschnitt: 3, seite: 3, typ: 'm', zeile: '03' },
    { id: 'b04', abschnitt: 3, seite: 3, typ: 'm', zeile: '04' },
    { id: 'b05', abschnitt: 3, seite: 3, typ: 'm', zeile: '05' },
    { id: 'b06', abschnitt: 3, seite: 3, typ: 'm', zeile: '06' },
    { id: 'b07', abschnitt: 3, seite: 3, typ: 'm', zeile: '07', merken: true },
    { id: 'b08', abschnitt: 3, seite: 3, typ: 'm', zeile: '08', merken: true },
    { id: 'zwischensumme', abschnitt: 3, seite: 3, typ: 'c' },
    { id: 'mwst_satz', abschnitt: 3, seite: 3, typ: 'p', merken: true, merkenEmisor: true, merkenNurNeu: true, regel: { min: 0, max: 100 } },       // M17: cada emisor recuerda su tasa; la clave vieja «mwst_satz» se conserva sin leerse
    { id: 'mwst', abschnitt: 3, seite: 3, typ: 'c' },
    { id: 'total', abschnitt: 3, seite: 3, typ: 'c', regel: { pflicht: true }, gross: true },
    // ---- Annahme (Seite 3) ----
    { id: 'aussteller_name', abschnitt: 'annahme', gruppe: 'aussteller', seite: 3, typ: 't', fest: true, default: 'MISELIA GmbH' },
    { id: 'aussteller_steuernr', abschnitt: 'annahme', gruppe: 'aussteller', seite: 3, typ: 't', fest: true, default: 'Firmennummer CHE-483.014.160, Gesellschaft mit beschränkter Haftung (GmbH)' },
    { id: 'annahme_name', abschnitt: 'annahme', gruppe: 'annahme', seite: 3, typ: 't', zwei: true, kopieLeer: true, regel: { gleichWie: 'fuer' } },
    { id: 'annahme_datum', abschnitt: 'annahme', gruppe: 'annahme', seite: 3, typ: 'd', zwei: true, kopieLeer: true },
    // ---- Claves internas (no se imprimen) ----
    { id: 'manuell', typ: 't', intern: true }          // ids de los campos automáticos que la persona corrigió a mano, separados por coma
  ];

  var R = {
    formato: 'offerte', version: 2, lang: 'de',
    speicherV1: 'miselia.offerte.de.v1',          // borrador del prototipo (localStorage), se migra una vez
    seiten: 3, seitenSel: '.page',
    satzSlot: 'mwst_satz',                        // la tasa de impuestos del formato: al cambiar de emisor por idioma se vacía (M18)
    nummerSlot: 'nr',                             // la serie de numeración
    serie: { art: 'offerte', prefix: 'OF', datumSlot: 'ausgestellt' },       // OF-AAAA-NNNN; el año es el de la fecha de emisión
    titelSlots: ['nr', 'fuer'],                   // «Offerte 0042 – Nombre»
    pflicht: ['nr', 'fuer', 'p01_name', 'total'], // faltan al imprimir -> lista y «Trotzdem drucken»
    abschnitte: [1, 2, 3, 'annahme'],
    schritte: [
      { id: 'kunde', seite: 1, items: ['fuer', { chips: ['nr', 'ausgestellt', 'gueltig'], items: ['nr', { zwei: ['ausgestellt', 'gueltig'] }] }] },
      { id: 'stueck', seite: 2, items: ['bild', 'p01_name', 'p02_linie', 'p03_beschreibung',
        { falte: 'material', oeffnetBei: ['p04_gold', 'p05_silber', 'p06_smaragd', 'p07_masse', 'p08_fertigung'],
          items: ['p04_gold', 'p05_silber', 'p06_smaragd', 'p07_masse', 'p08_fertigung', 'p09_uebergabe', { gruppe: 'entwurf', items: ['entwurf_wert', 'entwurf_abzug'] }] }] },
      { id: 'preis', seite: 3, items: ['b01', 'b02', 'b03', 'b04', 'b05', 'b06', 'b07', 'b08', 'zwischensumme', { zwei: ['mwst_satz', 'mwst'] }, 'total',
        { gruppe: 'zahlung', items: [{ zwei: ['anzahlung_pct', 'zahlungsart'] }, { zwei: ['anzahlung', 'restbetrag'] }] },
        { falte: 'garantie', pruefe: ['garantie'], keinAuto: true, items: ['garantie'] }] },
      { id: 'pruefen', seite: 3, pruefen: true, items: [
        { zusammenfassung: [
          { id: 'kunde', felder: ['fuer'], ziel: 'fuer' },
          { id: 'beleg', felder: ['nr', 'ausgestellt', 'gueltig'], ziel: 'nr' },
          { id: 'stueck', felder: ['p01_name', 'p02_linie'], ziel: 'p01_name' },
          { id: 'preis', felder: ['total'], ziel: 'b01' },
          { id: 'zahlung', felder: ['anzahlung', 'restbetrag'], ziel: 'anzahlung_pct' },
          { id: 'gemerkt', felder: ['mwst_satz', 'anzahlung_pct', 'zahlungsart'], ziel: 'mwst_satz' }] },
        { falte: 'miselia', pruefe: ['kontakt'], standard: true, items: ['kontakt'] },
        { falte: 'annahme', items: [{ zwei: ['annahme_name', 'annahme_datum'] }, { note: 'annahme' }] },
        { avisen: true }, { aktionen: true }] }
    ],
    ziele: { total: 'b01' },                       // un campo calculado que falta se corrige en este campo
    hell: true,                                   // existe la versión «hell» (para imprimir y escribir a mano)
    vorlage: 'MISELIA - OFFERTE SCHMUCK (FORMATO A MANO) - DE.pdf',
    slots: slots,
    manuellSlot: 'manuell',
    kunde: { name: 'fuer' },                      // la lista de clientes se alimenta con el nombre
    zahlung: { pct: 'anzahlung_pct', anzahlung: 'anzahlung', rest: 'restbetrag', total: 'total' },
    ableitungen: [
      { id: 'gueltig', art: 'datumPlus', von: 'ausgestellt', tage: 30 },        // validez: emisión + 30 días
      { id: 'anzahlung', art: 'zahlung', teil: 'anzahlung' },                   // «CHF 2’010.66 (50 %)»
      { id: 'restbetrag', art: 'zahlung', teil: 'rest' }                        // «CHF 2’010.66» = Total - Anzahlung
    ],
    // Zwischensumme = b01..b08 · MWST = Zwischensumme × Satz / 100 · Total = Zwischensumme + MWST. Redondeo comercial a 2 decimales.
    rechnen: function (N, S) {
      var summe = 0, irgend = false, i, c;
      for (i = 1; i <= 8; i++) { c = N.cents(S['b0' + i]); if (c !== null) { summe += c; irgend = true; } }
      if (!irgend) return { zwischensumme: '', mwst: '', total: '' };
      var h = N.hundredths(S.mwst_satz), m = (h === null) ? null : N.mulDiv(summe, h, 10000);
      return { zwischensumme: N.fmt(summe), mwst: m === null ? '' : N.fmt(m), total: N.fmt(summe + (m || 0)) };
    }
  };
  // Español: textos del PDF aprobado en español (COTIZACION JOYA). Sin «a mano» ni versión clara: ese PDF no existe en español (no se inventa).
  R.sprachen = {
    es: {
      vorlage: null, hell: false,
      max: { fuer: 24 },       // «Cotización N.º OF-2026-9999 · para» ocupa más que el texto en alemán: con 26 caracteres el nombre ya no cabe (medido)
      defaults: {
        garantie: 'Garantía de 24 meses: fabricación, montaje, soldadura, engaste, cierres y acabados.',
        aussteller_name: 'MISELIA GmbH',
        aussteller_steuernr: 'Número de empresa CHE-483.014.160, sociedad de responsabilidad limitada'       // HIPÓTESIS de traducción: espejo del francés; revisar con hablante nativo
      },
      vorschlag: { p02_linie: ['Colección', 'A su medida', 'Customizable', 'Pieza única'] }
    },
    fr: {
      vorlage: null, hell: false,
      defaults: {
        garantie: 'Garantie de 24\u00A0mois\u00A0: fabrication, montage, soudure, sertissage, fermoirs et finitions.',
        aussteller_name: 'MISELIA GmbH',
        aussteller_steuernr: 'Numéro d’entreprise CHE-483.014.160, société à responsabilité limitée',
        kontakt: 'miselia@miseliaschmuck.com · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: { p02_linie: ['Collection', 'Sur mesure', 'Personnalisable', 'Pièce unique'] }
    },
    it: {
      vorlage: null, hell: false,
      max: { fuer: 26 },
      defaults: {
        garantie: 'Garanzia di 24\u00A0mesi: fabbricazione, montaggio, saldatura, incastonatura, chiusure e finiture.',
        aussteller_name: 'MISELIA GmbH',
        aussteller_steuernr: 'Numero d’impresa CHE-483.014.160, società a garanzia limitata',
        kontakt: 'miselia@miseliaschmuck.com · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: { p02_linie: ['Collezione', 'Su misura', 'Personalizzabile', 'Pezzo unico'] }
    },
    en: {
      vorlage: null, hell: false,
      max: { fuer: 26 },
      defaults: {
        garantie: 'Guarantee of 24\u00A0months: manufacture, assembly, soldering, setting, clasps and finishing.',
        aussteller_name: 'MISELIA GmbH',
        aussteller_steuernr: 'Company number CHE-483.014.160, limited liability company',
        kontakt: 'miselia@miseliaschmuck.com · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: { p02_linie: ['Collection', 'Bespoke', 'Customisable', 'Unique piece'] }
    },
    bcms: {
      vorlage: null, hell: false,
      defaults: {
        garantie: 'Garancija od 24\u00A0mjeseca: izrada, montaža, lemljenje, ugradnja kamenja, kopče i završna obrada.',
        aussteller_name: 'MISELIA GmbH',
        aussteller_steuernr: 'Broj poslovnog subjekta CHE-483.014.160, društvo s ograničenom odgovornošću',
        kontakt: 'miselia@miseliaschmuck.com · 078\u00A0665\u00A067\u00A043'
      },
      vorschlag: { p02_linie: ['Kolekcija', 'Po mjeri', 'Prilagodljivo', 'Unikat'] }
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  else { root.Dokumente = root.Dokumente || { slots: {} }; root.Dokumente.slots.offerte = R; }
})(typeof window !== 'undefined' ? window : globalThis);
