/* slots/rechnung.js · registro de slots de la Rechnung (única fuente de verdad). Ver slots/offerte.js para la leyenda de tipos.
   pos1..pos6: posición = {leistung t, menge n, preis m}; en los datos guardados viven en el arreglo `pos` (como en el contrato v1).
   pos5 y pos6 (extra: true) existen solo si se usa «Zeile hinzufügen»: con 4 líneas o menos el diseño aprobado no cambia.
   Banderas (leyenda completa en slots/offerte.js): merken · miselia · intern · gleichWie · ableitungen · sprachen (valores por idioma).
   worte: las palabras de «Welche Zahlung?» al crear una Rechnung desde una Offerte (por idioma). */
(function (root) {
  'use strict';
  // Unterschrift: texto de «firma» y «steuer_id» al pie. 'kurz' = los textos cortos de los PDF aprobados (se pueden cambiar);
  // 'lang' = copia el texto largo del bloque Aussteller (ocupa dos líneas cada uno y cambia la caja de la firma).
  var FIRMA_STIL = 'kurz';
  var slots = [
    // ---- Rechnung ----
    { id: 'nummer', abschnitt: 'kopf', seite: 1, typ: 't', default: '@naechste', regel: { pflicht: true } },
    { id: 'datum', abschnitt: 'kopf', seite: 1, typ: 'd', default: '@heute', zwei: true },
    { id: 'faellig', abschnitt: 'kopf', seite: 1, typ: 'd', zwei: true, regel: { nichtVor: 'datum' } },
    // ---- Aussteller ----
    // Datos custodiados del emisor (fest): constantes por idioma, sin campo en el formulario, nunca recordados ni editables (ver daten.js · festErzwingen).
    // La dirección es la misma en los seis idiomas; la razón social y el número de empresa los escribe cada idioma en `sprachen[lang].defaults`.
    // merkenBewahren: lo que este navegador ya tenía guardado de la dirección («aussteller_adresse.ch/.co») se conserva tal cual, pero ya no se lee ni se escribe.
    { id: 'aussteller_firma', abschnitt: 'aussteller', seite: 1, typ: 't', fest: true, default: 'MISELIA GmbH' },
    { id: 'aussteller_steuernr', abschnitt: 'aussteller', seite: 1, typ: 't', fest: true, default: 'Firmennummer CHE-483.014.160, Gesellschaft mit beschränkter Haftung (GmbH)' },
    { id: 'aussteller_adresse', abschnitt: 'aussteller', seite: 1, typ: 'a', fest: true, merkenBewahren: true, merkenEmisor: true, default: 'Dorflindenstrasse 6, 8050 Zürich' },
    { id: 'aussteller_email', abschnitt: 'aussteller', seite: 1, typ: 't', fest: true, leerOhne: true, default: 'miselia@miseliaschmuck.com', regel: { email: true } },
    // ---- Genossenschaftskunde ----
    { id: 'kunde_name', abschnitt: 'kunde', seite: 1, typ: 't', regel: { pflicht: true } },
    { id: 'kunde_ausweis', abschnitt: 'kunde', seite: 1, typ: 't' },
    { id: 'kunde_adresse', abschnitt: 'kunde', seite: 1, typ: 'a' },
    { id: 'kunde_email', abschnitt: 'kunde', seite: 1, typ: 't', regel: { email: true } },
    // ---- Kaufvertrag ----
    { id: 'vertrag', abschnitt: 'vertrag', seite: 1, typ: 't' },
    { id: 'zahlung', abschnitt: 'vertrag', seite: 1, typ: 's', regel: { vorschlag: ['Anzahlung', 'Restzahlung', 'Gesamtzahlung'] } },
    { id: 'design_datum', abschnitt: 'vertrag', seite: 1, typ: 'd', zwei: true },
    { id: 'charge', abschnitt: 'vertrag', seite: 1, typ: 't', zwei: true },
    // ---- Details ----
    { id: 'pos1', abschnitt: 'details', seite: 1, typ: 'pos', nr: 1, teile: ['leistung', 'menge', 'preis'] },
    { id: 'zeile1', abschnitt: 'details', seite: 1, typ: 'c', zu: 'pos1' },
    { id: 'pos2', abschnitt: 'details', seite: 1, typ: 'pos', nr: 2, teile: ['leistung', 'menge', 'preis'] },
    { id: 'zeile2', abschnitt: 'details', seite: 1, typ: 'c', zu: 'pos2' },
    { id: 'pos3', abschnitt: 'details', seite: 1, typ: 'pos', nr: 3, teile: ['leistung', 'menge', 'preis'] },
    { id: 'zeile3', abschnitt: 'details', seite: 1, typ: 'c', zu: 'pos3' },
    { id: 'pos4', abschnitt: 'details', seite: 1, typ: 'pos', nr: 4, teile: ['leistung', 'menge', 'preis'] },
    { id: 'zeile4', abschnitt: 'details', seite: 1, typ: 'c', zu: 'pos4' },
    { id: 'pos5', abschnitt: 'details', seite: 1, typ: 'pos', nr: 5, extra: true, teile: ['leistung', 'menge', 'preis'] },
    { id: 'zeile5', abschnitt: 'details', seite: 1, typ: 'c', zu: 'pos5', extra: true },
    { id: 'pos6', abschnitt: 'details', seite: 1, typ: 'pos', nr: 6, extra: true, teile: ['leistung', 'menge', 'preis'] },
    { id: 'zeile6', abschnitt: 'details', seite: 1, typ: 'c', zu: 'pos6', extra: true },
    { id: 'zwischensumme', abschnitt: 'details', seite: 1, typ: 'c' },
    { id: 'steuer_satz', abschnitt: 'details', seite: 1, typ: 'p', zwei: true, merken: true, merkenEmisor: true, merkenNurNeu: true, regel: { min: 0, max: 100 } },       // M17: cada emisor recuerda su tasa; la clave vieja «steuer_satz» se conserva sin leerse
    { id: 'waehrung', abschnitt: 'details', seite: 1, typ: 't', default: 'CHF', leerOhne: true, zwei: true, regel: { waehrung: true } },
    { id: 'steuer', abschnitt: 'details', seite: 1, typ: 'c' },
    { id: 'total', abschnitt: 'details', seite: 1, typ: 'c', gross: true, regel: { pflicht: true } },
    { id: 'total_worten', abschnitt: 'details', seite: 1, typ: 't', regel: { inWorten: true } },
    // ---- Zahlungsart ----
    { id: 'konto_inhaber', abschnitt: 'zahlungsart', seite: 1, typ: 't', miselia: true, merken: true, merkenEmisor: true },
    { id: 'bank', abschnitt: 'zahlungsart', seite: 1, typ: 't', miselia: true, merken: true, merkenEmisor: true },
    { id: 'iban', abschnitt: 'zahlungsart', seite: 1, typ: 't', miselia: true, merken: true, merkenEmisor: true, regel: { iban: true } },
    { id: 'bic', abschnitt: 'zahlungsart', seite: 1, typ: 't', miselia: true, merken: true, merkenEmisor: true },
    { id: 'referenz', abschnitt: 'zahlungsart', seite: 1, typ: 't', regel: { gleichWie: 'nummer' } },
    // ---- Zahlungsbedingungen ----
    // Plazo: «30 Tage» por defecto (editable, se recuerda el último). El Fälligkeitsdatum sale de datum + los días de este campo.
    { id: 'frist', abschnitt: 'bedingungen', seite: 1, typ: 's', default: '30 Tage', leerOhne: true, merken: true, merkenEmisor: true, regel: { vorschlag: ['10 Tage', '20 Tage', '30 Tage'] } },
    { id: 'hinweis', abschnitt: 'bedingungen', seite: 1, typ: 'a', miselia: true, merken: true },
    // ---- Unterschrift ----
    { id: 'unterz_name', abschnitt: 'unterschrift', seite: 1, typ: 't', miselia: true, merken: true },
    FIRMA_STIL === 'lang'
      ? { id: 'firma', abschnitt: 'unterschrift', seite: 1, typ: 't', zwei: true, fest: true, regel: { gleichWie: 'aussteller_firma' } }
      : { id: 'firma', abschnitt: 'unterschrift', seite: 1, typ: 't', zwei: true, fest: true, merkenBewahren: true, merkenEmisor: true, default: 'MISELIA GmbH' },
    FIRMA_STIL === 'lang'
      ? { id: 'steuer_id', abschnitt: 'unterschrift', seite: 1, typ: 't', zwei: true, fest: true, regel: { gleichWie: 'aussteller_steuernr' } }
      : { id: 'steuer_id', abschnitt: 'unterschrift', seite: 1, typ: 't', zwei: true, fest: true, merkenBewahren: true, merkenEmisor: true, default: 'CHE-483.014.160' },
    // ---- Claves internas (no se imprimen) ----
    { id: 'quelle', typ: 't', intern: true, regel: { id: true } },     // id de la Offerte de la que nació esta Rechnung (vacío si es suelta)
    { id: 'manuell', typ: 't', intern: true },                         // ids de los campos automáticos que la persona corrigió a mano
    // M10: la Rechnung nacida de una Offerte cobra exactamente su monto aunque con la MWST de 8.1 % ese monto no sea alcanzable al Rappen. Guarda «neto|tasa en centésimas|MWST en Rappen» (p. ej. 252499|810|20453)
    // y `rechnen` usa esa MWST solo mientras el neto y la tasa sigan siendo esos y la diferencia con ROUND(neto × tasa) sea de 1 Rappen; si la persona cambia el precio o la tasa, deja de valer sola. Existe en todos los idiomas (M11).
    { id: 'steuer_fix', typ: 't', intern: true }
  ];

  var MAXPOS = 6;
  var R = {
    formato: 'rechnung', version: 2, lang: 'de',
    speicherV1: 'miselia.rechnung.de.v1',
    seiten: 1, seitenSel: '.page',
    nummerSlot: 'nummer',
    satzSlot: 'steuer_satz',                      // la tasa de impuestos del formato: al cambiar de emisor por idioma se vacía (M15)
    serie: { art: 'rechnung', prefix: 'RE', datumSlot: 'datum' },        // RE-AAAA-NNNN
    titelSlots: ['nummer', 'kunde_name'],
    pflicht: ['nummer', 'kunde_name', 'iban', 'total'],
    abschnitte: ['kopf', 'aussteller', 'kunde', 'vertrag', 'details', 'zahlungsart', 'bedingungen', 'unterschrift'],
    schritte: [
      { id: 'kunde', seite: 1, items: ['kunde_name', 'kunde_adresse', 'kunde_email', 'kunde_ausweis',
        { chips: ['nummer', 'datum', 'faellig', 'frist'], items: ['nummer', { zwei: ['datum', 'faellig'] }, 'frist'] }] },
      { id: 'leistung', seite: 1, items: [{ zwei: ['zahlung', 'charge'] }, { falte: 'weitere', items: ['design_datum', 'vertrag'] },
        'pos1', 'pos2', 'pos3', 'pos4', 'pos5', 'pos6',
        'zwischensumme', { zwei: ['steuer_satz', 'waehrung'] }, 'steuer', 'total', 'total_worten'] },
      // Zahlungsangaben: si banco, IBAN o firmante no están guardados, tienen su propio paso (nurWenn); si ya están, viajan plegados
      // dentro de «Angaben von Miselia» de la revisión (daten.js: schritteFuer).
      { id: 'zahlung', seite: 1, nurWenn: { fehlt: ['konto_inhaber', 'bank', 'iban', 'bic', 'unterz_name'], sonst: { schritt: 'pruefen', falte: 'miselia' } },
        items: [{ zwei: ['konto_inhaber', 'bank'] }, 'iban', 'bic', 'unterz_name'] },
      { id: 'pruefen', seite: 1, pruefen: true, items: [
        { zusammenfassung: [
          { id: 'kunde', felder: ['kunde_name'], ziel: 'kunde_name' },
          { id: 'beleg', felder: ['nummer', 'datum', 'faellig'], ziel: 'nummer' },
          { id: 'leistung', felder: ['pos1.leistung', 'zahlung'], ziel: 'pos1.leistung' },
          { id: 'preis', felder: ['total'], ziel: 'pos1.preis' },
          { id: 'konto', felder: ['iban', 'bank'], ziel: 'iban' }] },
        { falte: 'miselia', pruefe: ['konto_inhaber', 'bank', 'iban', 'bic', 'unterz_name'], standard: true,
          items: ['hinweis', 'referenz'] },
        { avisen: true }, { aktionen: true }] }
    ],
    ziele: { total: 'pos1.preis' },
    hell: true,
    vorlage: 'MISELIA - RECHNUNG (FORMATO A MANO) - DE.pdf',
    worte: { anzahlung: 'Anzahlung', rest: 'Restzahlung', gesamt: 'Gesamtzahlung' },
    maxPos: MAXPOS, grundPos: 4,
    slots: slots,
    manuellSlot: 'manuell',
    kunde: { name: 'kunde_name', adresse: 'kunde_adresse', email: 'kunde_email', ausweis: 'kunde_ausweis' },   // lista de clientes: elegir uno llena estos campos
    ableitungen: [{ id: 'faellig', art: 'datumFrist', von: 'datum', frist: 'frist' }],      // vencimiento: datum + días de «frist»
    // Total de fila = Menge × Einzelpreis · Zwischensumme = suma de filas · Steuern = Zwischensumme × Satz / 100 · Total = Zwischensumme + Steuern
    // Tope (H8): ninguna línea ni la suma pasan de 999 999 999.99 (99 999 999 999 Rappen); más allá no hay cuenta exacta y se avisa (out.gross).
    rechnen: function (N, S) {
      var out = {}, summe = 0, irgend = false, i, TOPE = 99999999999;
      for (i = 1; i <= MAXPOS; i++) {
        var m = N.entero(S['pos' + i + '.menge'], 3), p = N.cents(S['pos' + i + '.preis']);
        if (m !== null && p !== null) {
          var t = N.mulDiv(m, p, 1000);
          if (Math.abs(t) > TOPE) { out.gross = true; out['zeile' + i] = ''; continue; }
          out['zeile' + i] = N.fmt(t); summe += t; irgend = true;
        } else out['zeile' + i] = '';
      }
      if (Math.abs(summe) > TOPE) out.gross = true;
      if (out.gross || !irgend) { out.zwischensumme = ''; out.steuer = ''; out.total = ''; return out; }
      if (S.ohne_iva === 'ja') { out.zwischensumme = N.fmt(summe); out.steuer = ''; out.total = N.fmt(summe); return out; }       // M13 (cuenta de cobro en español): quien no es responsable de IVA cobra el total, sin cálculo de impuesto
      var h = N.hundredths(S.steuer_satz), st = (h === null) ? null : N.mulDiv(summe, h, 10000);
      if (st !== null && typeof S.steuer_fix === 'string' && S.steuer_fix) {                               // M10: MWST derivada del monto (ver el slot steuer_fix)
        var fx = /^(\d{1,12})\|(\d{1,5})\|(\d{1,12})$/.exec(S.steuer_fix);
        if (fx && +fx[1] === summe && +fx[2] === h && Math.abs(+fx[3] - st) === 1) st = +fx[3];
      }
      out.zwischensumme = N.fmt(summe);
      out.steuer = st === null ? '' : N.fmt(st);
      out.total = N.fmt(summe + (st || 0));
      return out;
    }
  };
  // Español: textos de la CUENTA DE COBRO aprobada en español (la versión de 2026-11-14). Sin «a mano» ni versión clara (no existen en español).
  R.sprachen = {
    es: {
      vorlage: null, hell: false,
      worte: { anzahlung: 'Importe inicial', rest: 'Saldo', gesamt: 'Pago total' },
      defaults: {
        aussteller_firma: 'MISELIA GmbH',
        aussteller_steuernr: 'Número de empresa CHE-483.014.160, sociedad de responsabilidad limitada',       // HIPÓTESIS de traducción: espejo del francés; revisar con hablante nativo
        frist: '30 días',
        firma: 'MISELIA GmbH',
        steuer_id: 'CHE-483.014.160'
      },
      vorschlag: { zahlung: ['Importe inicial', 'Saldo', 'Pago total'], frist: ['10 días', '20 días', '30 días'] },
      // M13: quien emite la cuenta de cobro puede declarar que no es responsable de IVA. Entonces «Subtotal» e «Impuestos (si aplica)» salen del formulario, del documento y del PDF, el total es el
      // valor de las posiciones y bajo el total dice «No responsable de IVA.». Es una declaración de quien emite: cada cuenta nueva empieza en «No» y nunca se rellena desde lo recordado.
      // merkenBewahren: si «ohne_iva.co» ya estaba guardado (versión anterior) se conserva tal cual, pero no se lee ni se escribe más. Solo existe en español: los módulos suizos no lo tienen.
      slots: [{ id: 'ohne_iva', abschnitt: 'details', seite: 1, typ: 'r', zweiWege: true, nurSprache: ['es'], default: 'nein', merkenBewahren: true, merkenEmisor: true }],
      ohneSteuer: { flag: 'ohne_iva', wert: 'ja' },
      schritte: function (basis) {
        return basis.map(function (st) {
          if (st.id !== 'leistung') return st;
          var c = {}; Object.keys(st).forEach(function (k) { c[k] = st[k]; });
          c.items = [];
          st.items.forEach(function (it) { if (it && it.zwei && it.zwei[0] === 'steuer_satz') c.items.push('ohne_iva'); c.items.push(it); });
          return c;
        });
      }
    },
    fr: {
      vorlage: null, hell: false,
      worte: { anzahlung: 'Acompte', rest: 'Solde', gesamt: 'Paiement intégral' },
      defaults: {
        aussteller_firma: 'MISELIA GmbH',
        aussteller_steuernr: 'Numéro d’entreprise CHE-483.014.160, société à responsabilité limitée',
        frist: '30\u00A0jours',
        firma: 'MISELIA GmbH',
        steuer_id: 'CHE-483.014.160'
      },
      vorschlag: { zahlung: ['Acompte', 'Solde', 'Paiement intégral'], frist: ['10\u00A0jours', '20\u00A0jours', '30\u00A0jours'] }
    },
    it: {
      vorlage: null, hell: false,
      worte: { anzahlung: 'Acconto', rest: 'Saldo', gesamt: 'Pagamento totale' },
      defaults: {
        aussteller_firma: 'MISELIA GmbH',
        aussteller_steuernr: 'Numero d’impresa CHE-483.014.160, società a garanzia limitata',
        frist: '30\u00A0giorni',
        firma: 'MISELIA GmbH',
        steuer_id: 'CHE-483.014.160'
      },
      vorschlag: { zahlung: ['Acconto', 'Saldo', 'Pagamento totale'], frist: ['10\u00A0giorni', '20\u00A0giorni', '30\u00A0giorni'] }
    },
    en: {
      vorlage: null, hell: false,
      worte: { anzahlung: 'Deposit', rest: 'Balance', gesamt: 'Full payment' },
      defaults: {
        aussteller_firma: 'MISELIA GmbH',
        aussteller_steuernr: 'Company number CHE-483.014.160, limited liability company',
        frist: '30\u00A0days',
        firma: 'MISELIA GmbH',
        steuer_id: 'CHE-483.014.160'
      },
      vorschlag: { zahlung: ['Deposit', 'Balance', 'Full payment'], frist: ['10\u00A0days', '20\u00A0days', '30\u00A0days'] }
    },
    bcms: {
      vorlage: null, hell: false,
      worte: { anzahlung: 'Početni iznos', rest: 'Preostali iznos', gesamt: 'Ukupno plaćanje' },
      defaults: {
        aussteller_firma: 'MISELIA GmbH',
        aussteller_steuernr: 'Broj poslovnog subjekta CHE-483.014.160, društvo s ograničenom odgovornošću',
        frist: '30\u00A0dana',
        firma: 'MISELIA GmbH',
        steuer_id: 'CHE-483.014.160'
      },
      vorschlag: { zahlung: ['Početni iznos', 'Preostali iznos', 'Ukupno plaćanje'], frist: ['10\u00A0dana', '20\u00A0dana', '30\u00A0dana'] }
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  else { root.Dokumente = root.Dokumente || { slots: {} }; root.Dokumente.slots.rechnung = R; }
})(typeof window !== 'undefined' ? window : globalThis);
