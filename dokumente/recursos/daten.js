/* daten.js · contrato de datos v2 de los documentos de Miselia (puro, sin DOM): estado del formulario <-> datos guardados,
   validación estricta de lo que se importa, migración del borrador v1, serie de numeración (OF-AAAA-NNNN · RE-AAAA-NNNN), campos automáticos
   editables (fechas, pago), memoria de lo habitual, lista de clientes, duplicar, Rechnung aus Offerte y avisos blandos.
   Estado del formulario S: clave plana -> texto en el formato del idioma activo (m: «1’234.50» en de · «1.234,50» en es, p: «8.1» · «8,1», n: «3», d: ISO, el resto texto).
   Los datos guardados NO dependen del idioma (montos «1234.50», porcentajes «8.1», fechas ISO); `lang` dice en qué idioma se llenó el documento. Las posiciones de la Rechnung son
   «pos1.leistung», «pos1.menge», «pos1.preis». Los datos guardados: {version:2, formato, lang, id, erstellt, aktualisiert, daten:{...}}. */
(function (root) {
  'use strict';
  var N = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./nucleo.js') : root.Nucleo;

  var MAXTEXT = 5000;                       // por campo
  var MAXBILD = 6 * 1024 * 1024;            // caracteres de un data URL
  var MAXDOC = 12 * 1024 * 1024;            // un documento serializado
  var MAXDATEI = 60 * 1024 * 1024;          // un archivo de importación (todo)
  var RE_BILD = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  var RE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{7,63}$/;
  var RE_ZEIT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
  var RE_MONTO = /^-?\d{1,9}(\.\d{1,2})?$/;
  var RE_PCT = /^-?\d{1,3}(\.\d{1,2})?$/;
  var SPRACHEN = N.PUBLICADOS.slice();      // idiomas de los documentos (los únicos valores válidos de `lang`): salen de la configuración única Nucleo.PUBLICADOS
  var TOKENS = ['@heute', '@heute+30', '@naechste', '@faellig'];
  var MAXKUNDEN = 200;                       // lista de clientes: los 200 más recientes
  var MAXSERIE = 999999;                     // consecutivo más alto que se acepta al importar
  var SERIEN = ['offerte', 'rechnung'];      // formatos con serie propia
  var VERBOTEN = ['__proto__', 'constructor', 'prototype'];
  // Decisión pendiente: cómo se factura una Anzahlung/Restzahlung que nace de una Offerte.
  //   'netto'  (variante neta, por defecto): la línea lleva el monto neto y se copia la tasa de la Offerte; la MWST se calcula una sola vez.
  //   'brutto' (variante bruta): la línea lleva el monto con MWST incluida, sin línea de impuesto y con un Hinweis.
  // Cambiar a la B es cambiar esta constante (o ctx.betrag en las pruebas); nada más se toca.
  var RECHNUNG_BETRAG = 'netto';
  // Idiomas del módulo colombiano (cuenta de cobro): ahí la Rechnung desde una Offerte sigue como estaba (la suma de las dos facturas cierra al Rappen y el total en letras se llena al editar).
  // En el módulo suizo la factura cobra exactamente la Anzahlung de la Offerte y nace con su total en letras (COO, 2026-12-07).
  var MODUL_UNVERAENDERT = ['es'];   // módulos cuya Rechnung nace SIN el total en letras calculado (la cuenta de cobro no lo trae al crearse). Los montos ya no dependen de esta lista (M11)

  function eig(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function istObjekt(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }

  /* ---------- registro -> listas ---------- */
  // claves planas del estado y su tipo
  function felder(R) {
    var out = [];
    R.slots.forEach(function (s) {
      if (s.typ === 'c') return;
      if (s.typ === 'pos') {
        out.push({ key: s.id + '.leistung', typ: 't', slot: s.id, extra: !!s.extra }, { key: s.id + '.menge', typ: 'n', slot: s.id, extra: !!s.extra }, { key: s.id + '.preis', typ: 'm', slot: s.id, extra: !!s.extra });
      } else out.push({ key: s.id, typ: s.typ, slot: s.id, extra: !!s.extra });
    });
    return out;
  }
  function ids(R, opts) {                              // ids de campos (typ distinto de c), con pos como una sola id
    opts = opts || {};                                 // mitIntern: false -> sin las claves internas (no están en la plantilla ni en el contrato)
    return R.slots.filter(function (s) { return s.typ !== 'c' && (opts.mitExtra !== false || !s.extra) && (opts.mitIntern !== false || !s.intern); }).map(function (s) { return s.id; });
  }
  function calcIds(R, opts) {
    opts = opts || {};
    return R.slots.filter(function (s) { return s.typ === 'c' && (opts.mitExtra !== false || !s.extra); }).map(function (s) { return s.id; });
  }
  function slotPorId(R, id) { for (var i = 0; i < R.slots.length; i++) if (R.slots[i].id === id) return R.slots[i]; return null; }

  /* ---------- estado ---------- */
  function leer(R) { var S = {}; felder(R).forEach(function (f) { S[f.key] = ''; }); return S; }

  // «30 Tage», «30 días», «30», «30 Tage netto» -> 30 ; si no se puede, null
  function fristTage(text) {
    var m = /^\s*(\d{1,3})(?:\s*(?:Tage|Tagen|Tag|T|días|dias|día|dia|d|jours?|j|giorni|giorno|g|days?|dana|dan)(?![A-Za-z])(?:.*)|\s*)$/i.exec(String(text || ''));
    return m ? +m[1] : null;
  }
  function nummerTeile(s) { var m = /^(.*?)(\d+)(\D*)$/.exec(String(s || '').trim()); return m ? { pre: m[1], num: m[2], post: m[3] } : null; }
  // Siguiente número de la serie: el mayor número final de la lista + 1, con el mismo prefijo y relleno de ceros. Sin lista: 0001.
  function naechsteNummer(liste) {
    var best = null;
    (liste || []).forEach(function (s) {
      var t = nummerTeile(s);
      if (!t) return;
      var v = Number(t.num);
      if (!best || v > best.v || (v === best.v && s > best.s)) best = { v: v, t: t, s: s };
    });
    if (!best) return '0001';
    var n = String(best.v + 1);
    while (n.length < best.t.num.length) n = '0' + n;
    return best.t.pre + n + best.t.post;
  }

  // `veraltet` (opcional en el slot): lo recordado que empieza así ya no es el dato vigente (p. ej. el emisor anterior) y no se reutiliza: el valor inicial manda.
  // Se compara sin importar la escritura: mayúsculas, espacios (también duros y finos), puntos, «°» y «º» no cuentan, y «Nr», «No» y «N» antes de un número son lo mismo
  // («Nr. 127…», «Nr 127…», «N° 127…», «N.º 127…», «N. 127…» y «n127…» se reconocen igual).
  function veraltetNorm(x) { return String(x).toLowerCase().replace(/[\s\u00A0\u202F.\u00B0\u00BA]+/g, '').replace(/^(nr|no|n)(?=\d)/, 'n'); }
  function veraltet(s, v) { if (!s.veraltet || typeof v !== 'string') return false; var n = veraltetNorm(v); return s.veraltet.some(function (a) { var m = veraltetNorm(a); return m !== '' && n.indexOf(m) === 0; }); }

  // `fest` (datos custodiados del emisor: razón social, número de empresa, dirección, correo y la firma de la casa): el valor es el `default` del idioma y nada más.
  // No tiene campo en el formulario, no se recuerda en el navegador y, al abrir un documento guardado o importado, se vuelve a poner aunque el archivo traiga otro.
  function festErzwingen(R, S) {
    if (!R || !S) return S;
    R.slots.forEach(function (s) { if (s.fest && typeof s.default === 'string') S[s.id] = s.default; });
    return S;
  }

  // ctx: {heute: ISO, nummern: [números ya usados en la serie], serien: contador guardado, merken: lo recordado de este formato (validado), leer: plantilla en blanco}
  function startwerte(R, ctx) {
    ctx = ctx || {};
    var S = leer(R), heute = ctx.heute || N.heute(), merken = ctx.leer ? {} : (ctx.merken || {}), spaeter = [];
    R.slots.forEach(function (s) {
      if (s.typ === 'c' || s.typ === 'pos') return;
      var hat = s.default !== undefined, d = s.default, v;
      var mk = s.merken ? merkenKey(R, s) : null;
      if (s.merken && eig(merken, mk)) { v = anzeigeAusWert(s.typ, merken[mk]); if (v !== '' && !veraltet(s, v)) { S[s.id] = tauschText(R, s.id, v); return; } }
      if (!hat) return;
      if (ctx.leer && (TOKENS.indexOf(d) >= 0 || s.leerOhne)) v = '';        // plantilla en blanco: sin fechas ni números propuestos
      else if (d === '@heute') v = heute;
      else if (d === '@heute+30') v = N.addTage(heute, 30);
      else if (d === '@naechste') { spaeter.push(s); return; }
      else if (d === '@faellig') v = '';
      else v = d;
      S[s.id] = v;
    });
    spaeter.forEach(function (s) {                    // el número necesita el año de la fecha de emisión
      if (ctx.leer) { S[s.id] = ''; return; }
      S[s.id] = R.serie ? serieNaechste(R, ctx.serien, ctx.nummern, jahrVon(S[R.serie.datumSlot], heute)) : naechsteNummer(ctx.nummern);
    });
    abgleichen(R, S, { laden: true });
    return S;
  }

  /* ---------- serie de numeración: OF-AAAA-NNNN (Offerte) · RE-AAAA-NNNN (Rechnung) ---------- */
  // El consecutivo vive en este navegador (localStorage «miselia.serie.v1»): {offerte:{jahr,letzte}, rechnung:{jahr,letzte}}.
  // Siguiente = max(contador guardado, mayor número de la biblioteca con ese prefijo y año) + 1; el año nuevo reinicia en 0001.
  // Los números viejos («0042») siguen siendo válidos y no se reescriben: simplemente no cuentan para la serie nueva.
  function jahrVon(iso, heute) { return N.isoOk(iso) ? +iso.slice(0, 4) : +(heute || N.heute()).slice(0, 4); }
  function serieZahl(R, text) {                       // «OF-2026-0007» -> {jahr:2026, n:7} | null
    if (!R || !R.serie) return null;
    var m = new RegExp('^' + R.serie.prefix + '-(\\d{4})-(\\d{4,6})$').exec(String(text === undefined || text === null ? '' : text).trim());
    return m ? { jahr: +m[1], n: +m[2] } : null;
  }
  function serieFormat(R, jahr, n) { var t = String(n); while (t.length < 4) t = '0' + t; return R.serie.prefix + '-' + jahr + '-' + t; }
  function serieNaechste(R, serien, nummern, jahr) {
    var e = serien && istObjekt(serien) && eig(serien, R.serie.art) ? serien[R.serie.art] : null;
    var max = (e && e.jahr === jahr) ? e.letzte : 0;
    (nummern || []).forEach(function (t) { var z = serieZahl(R, t); if (z && z.jahr === jahr && z.n > max) max = z.n; });
    return serieFormat(R, jahr, Math.min(max + 1, MAXSERIE));
  }
  function serieKopie(serien) {
    var out = {};
    SERIEN.forEach(function (a) { if (serien && istObjekt(serien) && eig(serien, a) && istObjekt(serien[a])) out[a] = { jahr: serien[a].jahr, letzte: serien[a].letzte }; });
    return out;
  }
  // Un número consumido nunca vuelve: el contador solo sube. Un año anterior al guardado no lo pisa.
  function serieVerbrauchen(R, serien, text) {
    var out = serieKopie(serien), z = serieZahl(R, text), a = R && R.serie && R.serie.art;
    if (!z || z.n > MAXSERIE) return out;
    var e = out[a];
    if (!e || e.jahr < z.jahr) out[a] = { jahr: z.jahr, letzte: z.n };
    else if (e.jahr === z.jahr && z.n > e.letzte) e.letzte = z.n;
    return out;
  }
  function serienZusammen(x, y) {                    // el mayor valor de cada formato (importar el estado de otro equipo)
    var a = serieKopie(x), b = serieKopie(y), out = {};
    SERIEN.forEach(function (k) {
      var p = a[k], q = b[k];
      if (p && q) out[k] = (q.jahr > p.jahr || (q.jahr === p.jahr && q.letzte > p.letzte)) ? q : p;
      else if (p || q) out[k] = p || q;
    });
    return out;
  }
  // lenient (lo guardado en este navegador): lo inválido se ignora · streng (un archivo que se importa): lo inválido rechaza todo
  function serienPruefen(x, streng) {
    var out = {}, bad = false;
    if (!istObjekt(x)) return { ok: false, serien: out };
    Object.keys(x).forEach(function (k) {
      var e = x[k];
      if (VERBOTEN.indexOf(k) >= 0 || SERIEN.indexOf(k) < 0 || !istObjekt(e)) { bad = true; return; }
      var ks = Object.keys(e);
      if (ks.some(function (q) { return q !== 'jahr' && q !== 'letzte'; }) || !eig(e, 'jahr') || !eig(e, 'letzte')) { bad = true; return; }
      if (typeof e.jahr !== 'number' || typeof e.letzte !== 'number' || !Number.isInteger(e.jahr) || !Number.isInteger(e.letzte) ||
          e.jahr < 1900 || e.jahr > 2199 || e.letzte < 0 || e.letzte > MAXSERIE) { bad = true; return; }
      out[k] = { jahr: e.jahr, letzte: e.letzte };
    });
    return { ok: !(streng && bad), serien: out };
  }

  /* ---------- campos automáticos editables (fechas, pago) ---------- */
  // R.ableitungen: [{id, art}] · art datumPlus (von + tage) · datumFrist (von + días de «frist») · zahlung (Anzahlung / Restbetrag del Total).
  // Mientras la persona no los corrija a mano se recalculan; si los corrige, queda anotado en la clave interna «manuell» y gana lo escrito.
  // Vaciar el campo devuelve el valor automático.
  function manuellListe(R, S) {
    if (!R.manuellSlot) return [];
    var erlaubt = (R.ableitungen || []).map(function (a) { return a.id; }); if (R.serie) erlaubt.push(R.nummerSlot);
    var out = [];
    String(S[R.manuellSlot] || '').split(',').forEach(function (t) { t = t.trim(); if (t && erlaubt.indexOf(t) >= 0 && out.indexOf(t) < 0) out.push(t); });
    return out;
  }
  function istManuell(R, S, id) { return manuellListe(R, S).indexOf(id) >= 0; }
  function setManuell(R, S, id, an) {
    if (!R.manuellSlot) return;
    var l = manuellListe(R, S).filter(function (x) { return x !== id; });
    if (an) l.push(id);
    S[R.manuellSlot] = l.join(',');
  }
  // {anzahlung:'CHF 2’010.66 (50 %)', rest:'CHF 2’010.66', a, t (Rappen)} | null
  function zahlungsTeile(R, S, calc) {
    var Z = R.zahlung; if (!Z) return null;
    calc = calc || R.rechnen(N, S);
    var t = calc[Z.total] ? N.cents(calc[Z.total]) : null, h = N.hundredths(S[Z.pct]);
    if (t === null || h === null || h < 0 || h > 10000) return null;
    var a = N.mulDiv(t, h, 10000);
    return { anzahlung: 'CHF ' + N.fmt(a) + ' (' + N.pctAnz(N.fmtPct(S[Z.pct])) + N.pctSuf() + ')', rest: 'CHF ' + N.fmt(t - a), a: a, t: t };
  }
  function abgeleitetWert(R, S, a, calc) {
    var t;
    switch (a.art) {
      case 'datumPlus': return N.isoOk(S[a.von]) ? N.addTage(S[a.von], a.tage) : '';
      case 'datumFrist': t = fristTage(S[a.frist]); return (t !== null && N.isoOk(S[a.von])) ? N.addTage(S[a.von], t) : '';
      case 'zahlung': var z = zahlungsTeile(R, S, calc); return z ? z[a.teil] : '';
    }
    return '';
  }
  // Recalcula lo automático que la persona no corrigió. opts: {ohne: clave que se está escribiendo (no se pisa), laden: true = al abrir un documento}.
  // Menge = 1 cuando una línea tiene Leistung o precio y la Menge está vacía (solo al editar: abrir un documento viejo no cambia sus totales).
  // -> claves del estado que cambiaron
  function abgleichen(R, S, opts) {
    opts = opts || {};
    var calc = R.rechnen(N, S), geaendert = [], i;
    (R.ableitungen || []).forEach(function (a) {
      if (a.id === opts.ohne || istManuell(R, S, a.id)) return;
      var v = abgeleitetWert(R, S, a, calc);
      if (S[a.id] !== v) { S[a.id] = v; geaendert.push(a.id); }
    });
    if (R.maxPos && !opts.laden) {
      for (i = 1; i <= R.maxPos; i++) {
        var k = 'pos' + i + '.menge';
        if (k !== opts.ohne && String(S[k] || '').trim() === '' && (String(S['pos' + i + '.leistung'] || '').trim() !== '' || String(S['pos' + i + '.preis'] || '').trim() !== '')) { S[k] = '1'; geaendert.push(k); }
      }
    }
    return geaendert;
  }
  // La persona escribió en `key`: ¿es una corrección a mano? (distinto de lo automático y no vacío)
  function bearbeitet(R, S, key) {
    var ab = (R.ableitungen || []).filter(function (a) { return a.id === key; })[0], cur = String(S[key] === undefined ? '' : S[key]);
    if (ab) { setManuell(R, S, key, cur.trim() !== '' && cur !== abgeleitetWert(R, S, ab, null)); return true; }
    if (R.serie && key === R.nummerSlot) { setManuell(R, S, key, cur.trim() !== ''); return true; }
    return false;
  }
  // Al abrir un documento guardado: lo que no coincide con lo automático ya era a mano (también en copias importadas sin la clave interna).
  function laden(R, S) {
    festErzwingen(R, S);
    var calc = R.rechnen(N, S);
    (R.ableitungen || []).forEach(function (a) {
      var cur = String(S[a.id] || '');
      if (cur !== '' && cur !== abgeleitetWert(R, S, a, calc) && !istManuell(R, S, a.id)) setManuell(R, S, a.id, true);
    });
    return abgleichen(R, S, { laden: true });
  }

  /* ---------- memoria de lo habitual (miselia.merken.v1) ---------- */
  // Los slots con `merken` guardan su último valor (no vacío) por formato; es el valor inicial de los documentos nuevos.
  // Se guarda en el formato de los datos (montos «1850.00», porcentajes «8.1»); las imágenes viven aparte (IndexedDB).
  function merkenSlots(R) { return R.slots.filter(function (s) { return s.merken && s.typ !== 'c' && s.typ !== 'pos'; }); }
  /* Lo habitual que depende del emisor (slot con `merkenEmisor`, hoy la dirección del emisor de la Rechnung) se guarda por emisor: «<id>.ch» para el emisor suizo
     (de, fr, it, en, bcms) y «<id>.co» para el colombiano (es, /documentos/). La clave vieja «<id>» (una sola para todos) NO se borra nunca por migración:
     al leer, si parece de un solo emisor se ofrece también a ese; si hay duda no se ofrece a ninguno. */
  function emisorVon(lang) { return lang === 'es' ? 'co' : 'ch'; }
  function merkenKey(R, s) { return s.merkenEmisor ? s.id + '.' + emisorVon(R && R.lang) : s.id; }
  var RE_EMISOR_CO = /(^|[^A-Za-zÀ-ÿ])(Cali|Colombia|Valle|Calle|Cra|Carrera|NIT)(?![A-Za-zÀ-ÿ])|#|(^|[^A-Za-zÀ-ÿ])No\.?\s*\d/i;
  var RE_EMISOR_CH = /(^|[^A-Za-zÀ-ÿ])(Schweiz|Suisse|Svizzera|Switzerland|Z(ü|u|ue)rich)(?![A-Za-zÀ-ÿ])|(^|\D)(CH[- ]?)?\d{4}\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ]/;
  // Rasgos claros de los demás datos que se recuerdan por emisor (titular, banco, IBAN, BIC, firma, número de empresa y plazo). Solo lo inequívoco cuenta; lo demás es duda.
  //   suizo: IBAN «CH…» o «LI…», BIC con país CH o LI, «GmbH», «CHE-000.000.000», plazo en alemán, francés, italiano, inglés o bosnio
  //   colombiano: bancos y cuentas de Colombia, BIC con país CO, la matrícula 1272951, «Miselia Joyas», el titular anterior y plazo en español
  var RE_CH_MEHR = /^\s*(CH|LI)\d{2}|^\s*[A-Z]{4}(CH|LI)[A-Z0-9]{2}([A-Z0-9]{3})?\s*$|(^|[^A-Za-z])GmbH(?![A-Za-z])|CHE-\d{3}\.\d{3}\.\d{3}|^\s*\d+\s*(Tage|jours|giorni|days|dana)(?![A-Za-zÀ-ÿ])/i;
  var RE_CO_MEHR = /(^|[^A-Za-zÀ-ÿ])(Bancolombia|Davivienda|Nequi|Daviplata|Colpatria|Bancoomeva|Banco\s+(de\s+)?(Bogot[áa]|Occidente|Popular|Caja\s+Social|Agrario|AV\s*Villas)|BBVA\s+Colombia|Ita[úu]\s+Colombia|Lulo\s+Bank|Cuenta\s+(de\s+)?(ahorros|corriente)|Cta\.?\s*(de\s+)?(ahorros|corriente)|Miselia\s+Joyas|Ospina)(?![A-Za-zÀ-ÿ])|1272951|^\s*[A-Z]{4}CO[A-Z0-9]{2}([A-Z0-9]{3})?\s*$|^\s*\d+\s*d[ií]as(?![A-Za-zÀ-ÿ])/i;
  // M12 · bancos y billeteras que identifican al emisor. Se buscan sin mayúsculas ni acentos (ohneAkzente: «Zürcher» = «zurcher», «Bogotá» = «bogota»). Solo cuentan nombres inequívocos de un país;
  // un banco que no está en ninguna lista («Banco X», «Banco Santander», una cuenta de solo dígitos, una firma sin forma legal) sigue siendo duda y no se ofrece a ningún emisor.
  //   suizo: bancos cantonales en todas sus formas (Kantonalbank, Banque Cantonale, Banca dello Stato…, y las siglas ZKB BEKB LUKB SGKB BLKB BCGE, y BCV solo como valor completo), UBS, PostFinance, Raiffeisen (no «Raiffeisen Bank International»), Migros Bank, Bank Coop,
  //          Credit Suisse, Valiant, Bank Cler, Julius Bär, Vontobel, Lombard Odier, Pictet, EFG, Swissquote, Bank WIR, Hypothekarbank, Clientis, Neue Aargauer Bank, Bank Linth, TWINT, y del Liechtenstein «LLB AG Bank», «Bank LLB», LGT Bank y VP Bank
  //   colombiano: Bancolombia, Davivienda, Banco de Bogotá, BBVA Colombia, Banco de Occidente, Banco Popular, AV Villas, Scotiabank Colpatria, Banco Caja Social, Banco Agrario, GNB Sudameris, Banco Falabella,
  //          Nequi, Daviplata, Lulo Bank, Nu, Bancoomeva, Bancamía, Banco W, Banco Serfinanza, Banco Finandina, Coopcentral, Citibank Colombia, Movii y RappiPay (Nu y Bold solo como valor completo; Itaú, Pichincha y Mibanco solo si el texto dice «Colombia»)
  var RE_CH_BANK = /kantonal\s*bank|banque\s+cantonale|banca\s+(dello\s+stato|cantonale)|bancastato|cantonal\s+bank|(^|[^a-z0-9])(zkb|bekb|lukb|sgkb|blkb|bcge|ubs|postfinance|post\s+finance|raiffeisen(bank)?(?!\s+bank\s+international)|migros\s*bank|bank\s+coop|banque\s+migros|banca\s+migros|credit\s+suisse|valiant|bank\s+cler|julius\s+ba(e)?r|vontobel|lombard\s+odier|pictet|efg\s+bank|swissquote|bank\s+wir|hypothekarbank|clientis|neue\s+aargauer\s+bank|bank\s+linth|twint|liechtensteinische\s+landesbank|llb(\s+ag)?\s+bank|bank\s+llb(\s+ag)?|lgt\s+(bank|group)|vp\s+bank)(?![a-z0-9])|^\s*(bcv|llb)\s+ag\s*$|^\s*bcv\s*$/;
  var RE_CO_BANK = /(^|[^a-z0-9])(bancolombia|davivienda|davibank|banco\s+(de\s+)?(bogota|occidente|popular|caja\s+social|agrario|av\s*villas|falabella|w|serfinanza|finandina|mundo\s+mujer|gnb\s+sudameris|colpatria)|av\s*villas|bbva\s+colombia|scotiabank\s+colpatria|colpatria|gnb\s+sudameris|nequi|daviplata|lulo\s+bank|nu\s+(bank|colombia)|nubank|bancoomeva|bancamia|coopcentral|citibank\s+colombia|movii|rappipay)(?![a-z0-9])|^\s*(nu|bold)\s*$/;
  function ohneAkzente(v) { return String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  // 'co' · 'ch' · null (duda: lo escrito no se atribuye a ningún emisor)
  function emisorClase(v) {
    if (typeof v !== 'string' || v.trim() === '') return null;
    var nv = ohneAkzente(v);
    var co = RE_EMISOR_CO.test(v) || RE_CO_MEHR.test(v) || RE_CO_BANK.test(nv), ch = RE_EMISOR_CH.test(v) || RE_CH_MEHR.test(v) || RE_CH_BANK.test(nv);
    return co && !ch ? 'co' : (ch && !co ? 'ch' : null);
  }
  // la clave vieja de un slot por emisor, con su valor ya validado -> map con «<id>.ch» o «<id>.co» agregado si el valor parece de uno solo y ese todavía no tiene dato
  // merkenNurNeu (M17, la tasa de impuestos): la clave vieja se conserva pero nunca se atribuye a un emisor por su valor (19 no es «Colombia»): cada emisor empieza vacío una vez
  function merkenMigrieren(R, map) {
    R.slots.forEach(function (s) {
      if (!s.merkenEmisor || s.merkenNurNeu || !eig(map, s.id)) return;
      var k = emisorClase(map[s.id]);
      if (k && !eig(map, s.id + '.' + k)) map[s.id + '.' + k] = map[s.id];
    });
    return map;
  }
  // «Auf Standard zurücksetzen»: borra los ids dados del map (los slots por emisor, solo el del emisor del idioma de R; la clave vieja solo si se había atribuido a ese emisor)
  function merkenLoeschenIn(map, R, ids) {
    var por = {}; R.slots.forEach(function (s) { por[s.id] = s; });
    (ids || []).forEach(function (id) {
      var s = por[id];
      if (s && s.merkenEmisor) {
        var e = emisorVon(R.lang);
        if (!s.merkenNurNeu && eig(map, id) && emisorClase(map[id]) === e) delete map[id];       // la clave vieja de la tasa (merkenNurNeu) no se borra nunca
        delete map[id + '.' + e];
      } else delete map[id];
    });
    return map;
  }
  function merkenSammeln(R, S) {
    var out = {};
    merkenSlots(R).forEach(function (s) {
      if (s.typ === 'i') return;
      var v = wertAusAnzeige(s.typ, S[s.id]);
      if (v !== null && v !== '' && v !== undefined) out[merkenKey(R, s)] = v;
    });
    return out;
  }
  // map crudo -> {id: dato válido}. streng: lo inválido rechaza todo (importación) · lenient: se ignora (lo guardado en este navegador)
  function merkenPruefen(R, map, streng, mitBild) {
    var out = {}, bad = false;
    if (!istObjekt(map)) return { ok: false, map: out };
    var slots = {}; slotsMitSprachen(R).filter(function (s) { return (s.merken || s.merkenBewahren) && s.typ !== 'c' && s.typ !== 'pos'; }).forEach(function (s) { slots[s.id] = s; if (s.merkenEmisor) { slots[s.id + '.ch'] = s; slots[s.id + '.co'] = s; } });
    Object.keys(map).forEach(function (k) {
      if (VERBOTEN.indexOf(k) >= 0 || !eig(slots, k)) { bad = true; return; }
      var s = slots[k];
      if (s.typ === 'i' && !mitBild) { bad = true; return; }
      if (!pruefeWert(s.typ, map[k], R)) { bad = true; return; }
      if (map[k] === null || map[k] === '') return;
      out[k] = map[k];
    });
    return { ok: !(streng && bad), map: out };
  }
  // regs = {formato: R}. raw = lo leído de localStorage (cualquier cosa). -> {formato: {id: dato}}
  function merkenLesen(regs, raw) {
    var out = {};
    Object.keys(regs).forEach(function (f) {
      out[f] = (istObjekt(raw) && eig(raw, f) && istObjekt(raw[f])) ? merkenMigrieren(regs[f], merkenPruefen(regs[f], raw[f], false, false).map) : {};
    });
    return out;
  }
  function merkenAnwenden(R, S, map) {
    if (!map) return;
    merkenSlots(R).forEach(function (s) { var k = merkenKey(R, s); if (eig(map, k)) { var v = anzeigeAusWert(s.typ, map[k]); if (v !== '' && !veraltet(s, v)) S[s.id] = v; } });
  }

  /* ---------- lista de clientes (miselia.kunden.v1): los 200 más recientes, el último primero ---------- */
  var KUNDEN_MAX = { name: 120, adresse: 400, email: 120, ausweis: 80 };
  var KUNDEN_FELDER = ['name', 'adresse', 'email', 'ausweis'];
  function kundeSchluessel(name) { return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function kundeBereinigen(k, streng) {              // -> {name, adresse, email, ausweis} | null
    if (!istObjekt(k)) return null;
    var ks = Object.keys(k);
    if (ks.some(function (q) { return VERBOTEN.indexOf(q) >= 0 || KUNDEN_FELDER.indexOf(q) < 0; })) return null;
    var out = {};
    for (var i = 0; i < KUNDEN_FELDER.length; i++) {
      var f = KUNDEN_FELDER[i], v = eig(k, f) ? k[f] : '';
      if (typeof v !== 'string') return null;
      if (v.length > KUNDEN_MAX[f]) { if (streng) return null; v = v.slice(0, KUNDEN_MAX[f]); }
      out[f] = v;
    }
    out.name = out.name.replace(/\s+/g, ' ').trim();
    return out.name ? out : null;
  }
  function kundenPruefen(arr, streng) {
    var out = [], bad = false, vistos = {};
    if (!Array.isArray(arr)) return { ok: false, kunden: out };
    if (arr.length > MAXKUNDEN) { if (streng) return { ok: false, kunden: out }; arr = arr.slice(0, MAXKUNDEN); }
    arr.forEach(function (k) {
      var c = kundeBereinigen(k, streng);
      if (!c) { bad = true; return; }
      var key = kundeSchluessel(c.name);
      if (eig(vistos, key)) return;
      vistos[key] = true; out.push(c);
    });
    return { ok: !(streng && bad), kunden: out };
  }
  function kundeFinden(liste, name) {
    var key = kundeSchluessel(name); if (!key) return null;
    for (var i = 0; i < (liste || []).length; i++) if (kundeSchluessel(liste[i].name) === key) return liste[i];
    return null;
  }
  // `neu` pasa al primer lugar; lo que ya se sabía del mismo cliente se conserva donde el dato nuevo viene vacío
  function kundenEintragen(liste, neu) {
    var c = kundeBereinigen(neu, false); if (!c) return (liste || []).slice(0, MAXKUNDEN);
    var alt = kundeFinden(liste, c.name), out = [];
    if (alt) KUNDEN_FELDER.forEach(function (f) { if (f !== 'name' && !c[f]) c[f] = alt[f] || ''; });
    out.push(c);
    (liste || []).forEach(function (k) { if (kundeSchluessel(k.name) !== kundeSchluessel(c.name)) out.push(k); });
    return out.slice(0, MAXKUNDEN);
  }
  function kundenZusammen(lokal, fremd) {            // lo de este navegador manda en el orden; los datos que faltan se completan con los del otro equipo
    var out = (lokal || []).map(function (k) { return { name: k.name, adresse: k.adresse, email: k.email, ausweis: k.ausweis }; });
    (fremd || []).forEach(function (k) {
      var alt = kundeFinden(out, k.name);
      if (alt) KUNDEN_FELDER.forEach(function (f) { if (f !== 'name' && !alt[f] && k[f]) alt[f] = k[f]; });
      else out.push({ name: k.name, adresse: k.adresse, email: k.email, ausweis: k.ausweis });
    });
    return out.slice(0, MAXKUNDEN);
  }
  // R.kunde = {name:slot, adresse:slot, email:slot, ausweis:slot}: de dónde sale el cliente de un documento
  function kundeAusDokument(R, S) {
    if (!R.kunde) return null;
    var k = {};
    KUNDEN_FELDER.forEach(function (f) { k[f] = R.kunde[f] ? String(S[R.kunde[f]] || '') : ''; });
    return kundeBereinigen(k, false);
  }
  // elegir un cliente conocido llena sus datos en el documento (solo si el documento los tiene: la Rechnung). -> claves cambiadas
  // Solo pone lo que la lista sí tiene: un dato que falta en la lista nunca borra lo que ya está escrito a mano.
  // `vor` = el cliente de la lista que estaba elegido antes: lo que él había puesto y nadie tocó (el valor sigue igual) se vacía si el cliente nuevo
  // no tiene ese dato, para que la dirección o el Ausweis de una persona no queden en el documento de otra. `k` puede ser null (nombre que no está en la lista).
  function kundeFuellen(R, S, k, vor) {
    var ch = [];
    if (!R.kunde) return ch;
    KUNDEN_FELDER.forEach(function (f) {
      var key = R.kunde[f]; if (f === 'name' || !key) return;
      if (k && k[f]) { if (S[key] !== k[f]) { S[key] = k[f]; ch.push(key); } }
      else if (vor && vor !== k && vor[f] && S[key] === vor[f]) { S[key] = ''; ch.push(key); }
    });
    return ch;
  }

  /* ---------- pasos del formulario guiado ---------- */
  // Los pasos con `nurWenn` solo existen mientras falten datos (p. ej. los de cobro de la primera Rechnung). Cuando ya están guardados,
  // sus campos pasan al bloque plegable indicado (`sonst`), que ya no se abre solo. Devuelve la lista de pasos que se muestran.
  function schritteFuer(R, S) {
    var vacio = function (id) { return String(S && S[id] !== undefined ? S[id] : '').trim() === ''; };
    var aus = [], gestrichen = [];
    (R.schritte || []).forEach(function (st) {
      if (!st.nurWenn) aus.push(st);
      else if (st.nurWenn.fehlt.some(vacio)) aus.push(st);
      else gestrichen.push(st);
    });
    function umbauen(ziel, fn) {
      aus = aus.map(function (x) {
        if (x.id !== ziel.schritt) return x;
        var c = {}; Object.keys(x).forEach(function (k) { c[k] = x[k]; });
        c.items = x.items.map(function (it) { if (it.falte !== ziel.falte) return it; var d = {}; Object.keys(it).forEach(function (k) { d[k] = it[k]; }); return fn(d); });
        return c;
      });
    }
    gestrichen.forEach(function (st) { umbauen(st.nurWenn.sonst, function (d) { d.items = st.items.concat(d.items); return d; }); });
    (R.schritte || []).forEach(function (st) {
      if (st.nurWenn && gestrichen.indexOf(st) < 0) umbauen(st.nurWenn.sonst, function (d) { delete d.pruefe; return d; });
    });
    return aus;
  }

  /* ---------- idiomas ---------- */
  // El registro de cada idioma = el registro base (ids, tipos, pasos) con lo que R.sprachen[lang] sobrescribe: defaults, vorschlag, max, vorlage, hell, worte.
  // Para 'de' (el idioma del registro base) devuelve el mismo objeto. Un idioma desconocido se trata como 'de'.
  function fuerSprache(R, lang) {
    if (!R || lang === R.lang || !R.sprachen || !eig(R.sprachen, lang) || SPRACHEN.indexOf(lang) < 0) return R;
    var o = R.sprachen[lang], out = {};
    Object.keys(R).forEach(function (k) { if (k !== 'sprachen') out[k] = R[k]; });
    out.lang = lang;
    out.sprachen = R.sprachen;
    out.basis = R;
    out.slots = R.slots.map(function (s) {
      var c = s, d = o.defaults && eig(o.defaults, s.id), v = o.vorschlag && eig(o.vorschlag, s.id), m = o.max && eig(o.max, s.id);
      if (!d && !v && !m) return s;
      c = {}; Object.keys(s).forEach(function (k) { c[k] = s[k]; });
      if (d) c.default = o.defaults[s.id];
      if (m) c.max = o.max[s.id];                       // largo máximo propio del idioma (el texto fijo de la hoja en español es más largo)
      if (v) { c.regel = {}; Object.keys(s.regel || {}).forEach(function (k) { c.regel[k] = s.regel[k]; }); c.regel.vorschlag = o.vorschlag[s.id].slice(); }
      return c;
    });
    ['vorlage', 'hell', 'worte', 'ohneSteuer'].forEach(function (k) { if (eig(o, k)) out[k] = o[k]; });
    if (o.slots) out.slots = out.slots.concat(o.slots);                                    // M13: slots que solo existen en este idioma (nurSprache)
    if (typeof o.schritte === 'function') out.schritte = o.schritte(R.schritte);           // M13: pasos propios del idioma
    return out;
  }
  // todos los slots que el formato conoce en algún idioma: los del registro base y los que un idioma agrega por su cuenta. Sirve para no rechazar ni perder
  // datos (documentos importados, lo habitual guardado) de otro idioma al verlos desde un módulo que no los usa.
  function slotsMitSprachen(R) {
    var B = R && R.basis ? R.basis : R, out = R.slots.slice();
    if (B && B.sprachen) Object.keys(B.sprachen).forEach(function (l) {
      (B.sprachen[l].slots || []).concat(B.sprachen[l].slotsAlt || []).forEach(function (s) { if (!out.some(function (x) { return x.id === s.id; })) out.push(s); });
    });
    return out;
  }
  // el registro de otro idioma del mismo formato (para pasar un documento de un idioma a otro)
  function ausSprache(R, lang) { var B = R && R.basis ? R.basis : R; return fuerSprache(B, lang); }
  // texto fijo de un campo (valor inicial o sugerencia) en el idioma `von` -> su equivalente en el idioma de R; lo escrito a mano no se toca
  function tauschText(R, id, v) {
    if (typeof v !== 'string' || v === '') return v;
    var out = v, hier = slotPorId(R, id);
    SPRACHEN.forEach(function (l) {
      if (l === R.lang || out !== v) return;
      var A = ausSprache(R, l), a = slotPorId(A, id);
      if (!a || !hier) return;
      if (typeof a.default === 'string' && TOKENS.indexOf(a.default) < 0 && a.default === v && typeof hier.default === 'string' && a.default !== hier.default) { out = hier.default; return; }
      var va = a.regel && a.regel.vorschlag, vh = hier.regel && hier.regel.vorschlag;
      if (va && vh) { var i = va.indexOf(v); if (i >= 0 && vh[i] !== undefined && va[i] !== vh[i]) out = vh[i]; }
    });
    return out;
  }
  // total en letras que propone el formulario para el estado S (en el idioma activo de N); '' si no hay total o el idioma no tiene total en letras (bosnio-croata-montenegrino-serbio)
  function wortenFuer(R, S) {
    var calc = R.rechnen(N, S), c = calc && calc.total ? N.cents(calc.total) : null;
    return c === null ? '' : N.inWorten(c, S.waehrung);
  }
  // el slot de la tasa de impuestos del formato (Rechnung: steuer_satz · Offerte: mwst_satz); null si no tiene (la Geschäftsvorschlag)
  function satzVon(R) { return R && R.satzSlot && slotPorId(R, R.satzSlot) ? R.satzSlot : null; }
  // ¿el documento pasa de un emisor al otro (es = Colombia, el resto = Suiza)? Solo cuenta en los formatos que llevan tasa (Rechnung y Offerte)
  function kreuztEmisor(RV, RN) { var a = satzVon(RV), b = satzVon(RN); return !!(a && a === b && emisorVon(RV.lang) !== emisorVon(RN.lang)); }
  // pasa el estado S de un documento del idioma de `RV` al de `RN`: los textos fijos (valores iniciales, sugerencias) se cambian; lo escrito a mano queda igual
  // roh (opcional): los datos guardados del documento tal como están, para calcular el total en letras de origen con TODAS sus claves y para saber si venía marcado «no responsable de IVA» (`S` ya llega sin las claves que su idioma no tiene)
  function ohneSatz(S, id) { var c = {}, k; for (k in S) if (eig(S, k)) c[k] = S[k]; c[id] = ''; return c; }
  function sprachWechsel(RV, RN, S, roh) {
    var out = {}, k;
    for (k in S) if (eig(S, k)) out[k] = S[k];
    RV.slots.forEach(function (s) { if (s.nurSprache && s.nurSprache.indexOf(RN.lang) < 0) delete out[s.id]; });       // claves que el idioma nuevo no tiene (hoy solo el selector de IVA de M13, que existe únicamente en español)
    // M15 · M18 · un documento que pasa al otro emisor (Colombia ↔ Suiza) no lleva la tasa del anterior: queda vacía y la persona la revisa (no se inventa una; si la GmbH cobra MWST está abierto con el CFO).
    // Vale en los dos sentidos, en la Rechnung («Sí», «No» al 19 %, factura suiza con su MWST) y en la Offerte. Entre idiomas del mismo emisor no cambia nada. La Geschäftsvorschlag no tiene tasa.
    var keep = N.SPRACHE, wAlt = null;       // el total en letras de origen se calcula antes de vaciar la tasa: es el total que la persona veía
    if (eig(out, 'total_worten') && slotPorId(RN, 'total_worten') && typeof RV.rechnen === 'function' && typeof RN.rechnen === 'function') { N.setSprache(RV.lang); wAlt = wortenFuer(RV, roh ? anwenden(RV, roh, leer(RV)) : S); N.setSprache(keep); }
    var kreuzt = kreuztEmisor(RV, RN), satzId = satzVon(RN);       // M15 · M18: solo se vacía la tasa; steuer_fix (M10) se queda: sin tasa no se aplica y con la misma tasa vuelve a cobrar exacto
    if (RN.ohneSteuer && out[RN.ohneSteuer.flag] === '') { var sf = slotPorId(RN, RN.ohneSteuer.flag); if (sf && typeof sf.default === 'string') out[sf.id] = sf.default; }       // el selector de IVA arranca en «No» al volver a español (CFO); no sigue al documento
    RN.slots.forEach(function (s) {
      if (s.typ === 'c' || s.typ === 'pos' || !eig(out, s.id)) return;
      var v = out[s.id]; if (typeof v !== 'string' || v === '') return;
      var a = slotPorId(RV, s.id);
      if (a && typeof a.default === 'string' && TOKENS.indexOf(a.default) < 0 && a.default === v && typeof s.default === 'string') { out[s.id] = s.default; return; }
      var va = a && a.regel && a.regel.vorschlag, vh = s.regel && s.regel.vorschlag;
      if (va && vh) { var i = va.indexOf(v); if (i >= 0 && vh[i] !== undefined) out[s.id] = vh[i]; }
    });
    festErzwingen(RN, out);                                                  // los datos custodiados del emisor son los del idioma nuevo
    // textos que el propio formulario calculó con números («CHF 2’010.66 (50 %)» ↔ «CHF 2.010,66 (50 %)»): si siguen siendo lo calculado, se recalculan en el idioma nuevo;
    // lo que la persona escribió a mano no se toca
    (RN.ableitungen || []).forEach(function (ab) {
      if (ab.art !== 'zahlung' || !out[ab.id]) return;
      N.setSprache(RV.lang); var alt = abgeleitetWert(RV, out, ab);
      N.setSprache(RN.lang); var neu = abgeleitetWert(RN, kreuzt ? ohneSatz(out, satzId) : out, ab);       // lo derivado se compara con la tasa de origen y se recalcula sin ella
      if (out[ab.id] === alt && neu) { out[ab.id] = neu; if (kreuzt) setManuell(RN, out, ab.id, false); }       // M18 · B1: lo que el formulario recalculó deja de ser «manuell» (si no, al volver a escribir la tasa no se recalcula)
    });
    if (kreuzt) out[satzId] = '';
    // total en letras: si sigue siendo el que el formulario calculó en el idioma de origen, se recalcula en el nuevo (en bosnio-croata-montenegrino-serbio no existe: queda vacío);
    // lo escrito a mano no se toca
    if (eig(out, 'total_worten') && slotPorId(RN, 'total_worten') && typeof RV.rechnen === 'function' && typeof RN.rechnen === 'function') {
      if (wAlt !== null && out.total_worten === wAlt) { N.setSprache(RN.lang); out.total_worten = wortenFuer(RN, out); }
    }
    N.setSprache(keep);
    return out;
  }

  /* ---------- estado <-> datos ---------- */
  function wertAusAnzeige(typ, text) {                  // texto del estado -> dato guardado
    var t = (text === undefined || text === null) ? '' : String(text);
    switch (typ) {
      case 'm': var c = N.cents(t); return c === null ? null : N.fmtPlano(c);
      case 'p': var p = N.fmtPct(t); return p === '' ? null : p;
      case 'n': var q = N.analysieren(t, 'n'); return q.status === 'ok' ? q.wert : null;
      case 'd': return N.isoOk(t) ? t : '';
      case 'r': return (t === 'ja' || t === 'nein') ? t : '';
      case 'i': return (RE_BILD.test(t) && t.length <= MAXBILD) ? t : '';
      default: return t.slice(0, MAXTEXT);
    }
  }
  function anzeigeAusWert(typ, roh) {                   // dato guardado -> texto del estado
    if (roh === null || roh === undefined) return '';
    switch (typ) {
      case 'm': var c = N.cents(roh); return c === null ? '' : N.fmt(c);
      case 'p': return N.pctAnz(N.fmtPct(roh));
      case 'n': return (typeof roh === 'number' && isFinite(roh)) ? String(Math.trunc(roh)) : '';
      case 'd': return (typeof roh === 'string' && N.isoOk(roh)) ? roh : '';
      case 'r': return (roh === 'ja' || roh === 'nein') ? roh : '';
      case 'i': return (typeof roh === 'string' && RE_BILD.test(roh)) ? roh : '';
      default: return typeof roh === 'string' ? roh.slice(0, MAXTEXT) : '';
    }
  }
  function serialisieren(R, S) {
    var d = {}, pos = [], hasPos = false, maxPos = 0;
    R.slots.forEach(function (s) {
      if (s.typ === 'c') return;
      if (s.typ === 'pos') {
        hasPos = true;
        var i = s.nr - 1, leistung = S[s.id + '.leistung'] || '', menge = wertAusAnzeige('n', S[s.id + '.menge']), preis = wertAusAnzeige('m', S[s.id + '.preis']);
        if (leistung || menge !== null || preis !== null) maxPos = Math.max(maxPos, s.nr);
        pos[i] = { leistung: leistung.slice(0, MAXTEXT), menge: menge, preis: preis };
        return;
      }
      d[s.id] = wertAusAnzeige(s.typ, S[s.id]);
    });
    if (hasPos) {
      var n = Math.max(R.grundPos || 4, maxPos);
      d.pos = pos.slice(0, n);
    }
    return d;
  }
  function anwenden(R, daten, S) {
    S = S || leer(R);
    if (!istObjekt(daten)) return S;
    R.slots.forEach(function (s) {
      if (s.typ === 'c') return;
      if (s.typ === 'pos') {
        var p = Array.isArray(daten.pos) ? daten.pos[s.nr - 1] : undefined;
        if (istObjekt(p)) {
          S[s.id + '.leistung'] = anzeigeAusWert('t', p.leistung);
          S[s.id + '.menge'] = anzeigeAusWert('n', p.menge);
          S[s.id + '.preis'] = anzeigeAusWert('m', p.preis);
        }
        return;
      }
      if (eig(daten, s.id)) S[s.id] = anzeigeAusWert(s.typ, daten[s.id]);
    });
    return festErzwingen(R, S);
  }
  // filas de posición usadas (para saber cuántas líneas mostrar en la Rechnung)
  function posAnzahl(R, S) {
    var n = R.grundPos || 4;
    for (var i = 1; i <= (R.maxPos || 0); i++) if (S[('pos' + i) + '.leistung'] || S['pos' + i + '.menge'] || S['pos' + i + '.preis']) n = Math.max(n, i);
    return n;
  }

  /* ---------- id y registro del documento ---------- */
  function neuId(zufall) {
    zufall = zufall || function () { return Math.random(); };
    var s = '', h = '0123456789abcdef';
    for (var i = 0; i < 32; i++) { s += h.charAt(Math.floor(zufall() * 16)); if (i === 7 || i === 11 || i === 15 || i === 19) s += '-'; }
    return s;
  }
  function dokument(R, id, S, erstellt, aktualisiert) {
    return { version: 2, formato: R.formato, lang: R.lang, id: id, erstellt: erstellt, aktualisiert: aktualisiert, daten: serialisieren(R, S) };
  }

  /* ---------- validación estricta (importación) ---------- */
  function pruefeWert(typ, v, R) {
    switch (typ) {
      case 't': case 'a': case 's': return typeof v === 'string' && v.length <= MAXTEXT;
      case 'd': return v === '' || (typeof v === 'string' && N.isoOk(v));
      case 'm': return v === null || (typeof v === 'string' && RE_MONTO.test(v));
      case 'p': return v === null || (typeof v === 'string' && RE_PCT.test(v));
      case 'n': return v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 999999999);
      case 'r': return v === '' || v === 'ja' || v === 'nein';
      case 'i': return v === '' || (typeof v === 'string' && v.length <= MAXBILD && RE_BILD.test(v));
    }
    return false;
  }
  // -> {ok:true, doc} | {ok:false, fehler:'code', detail}
  function validieren(R, obj) {
    function f(code, detail) { return { ok: false, fehler: code, detail: detail || '' }; }
    if (!istObjekt(obj)) return f('kein-objekt');
    if (eig(obj, '__proto__') || eig(obj, 'constructor') || eig(obj, 'prototype')) return f('verboten');
    if (obj.version !== 2) return f('version');
    if (obj.formato !== R.formato) return f('formato');
    if (typeof obj.lang !== 'string' || SPRACHEN.indexOf(obj.lang) < 0) return f('lang');
    if (typeof obj.id !== 'string' || !RE_ID.test(obj.id)) return f('id');
    if (typeof obj.erstellt !== 'string' || !RE_ZEIT.test(obj.erstellt) || typeof obj.aktualisiert !== 'string' || !RE_ZEIT.test(obj.aktualisiert)) return f('zeit');
    var bekannt = Object.keys(obj).filter(function (k) { return ['version', 'formato', 'lang', 'id', 'erstellt', 'aktualisiert', 'daten'].indexOf(k) < 0; });
    if (bekannt.length) return f('unbekannt', bekannt[0].slice(0, 40));
    var d = obj.daten;
    if (!istObjekt(d)) return f('daten');
    if (eig(d, '__proto__') || eig(d, 'constructor') || eig(d, 'prototype')) return f('verboten');
    var erlaubt = {}, hatPos = false, nurId = {};
    slotsMitSprachen(R).forEach(function (s) { if (s.typ === 'pos') hatPos = true; else if (s.typ !== 'c') { erlaubt[s.id] = s.typ; if (s.regel && s.regel.id) nurId[s.id] = true; } });
    var keys = Object.keys(d), clean = {}, i;
    for (i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k === 'pos' && hatPos) continue;
      if (!eig(erlaubt, k)) return f('unbekannt', k.slice(0, 40));
      if (!pruefeWert(erlaubt[k], d[k], R)) return f('wert', k);
      if (eig(nurId, k) && d[k] !== '' && !RE_ID.test(d[k])) return f('wert', k);        // referencia a otro documento: solo un id válido
      clean[k] = d[k];
    }
    if (hatPos && eig(d, 'pos')) {
      if (!Array.isArray(d.pos) || d.pos.length > (R.maxPos || 6)) return f('wert', 'pos');
      var pos = [];
      for (i = 0; i < d.pos.length; i++) {
        var p = d.pos[i];
        if (!istObjekt(p) || eig(p, '__proto__')) return f('wert', 'pos');
        var pk = Object.keys(p);
        for (var j = 0; j < pk.length; j++) if (['leistung', 'menge', 'preis'].indexOf(pk[j]) < 0) return f('unbekannt', 'pos.' + pk[j].slice(0, 20));
        if (!pruefeWert('t', p.leistung === undefined ? '' : p.leistung) || !pruefeWert('n', p.menge === undefined ? null : p.menge) || !pruefeWert('m', p.preis === undefined ? null : p.preis)) return f('wert', 'pos.' + i);
        pos.push({ leistung: p.leistung === undefined ? '' : p.leistung, menge: p.menge === undefined ? null : p.menge, preis: p.preis === undefined ? null : p.preis });
      }
      clean.pos = pos;
    }
    return { ok: true, doc: { version: 2, formato: obj.formato, lang: obj.lang, id: obj.id, erstellt: obj.erstellt, aktualisiert: obj.aktualisiert, daten: clean } };
  }
  // Archivo de importación: un documento, o {version:2, art:'sammlung', dokumente:[...]}. regs = {formato: R}
  // -> {ok:true, docs:[doc...]} | {ok:false, fehler, detail}
  function pruefeDatei(text, regs) {
    if (typeof text !== 'string') return { ok: false, fehler: 'kein-text' };
    if (text.length > MAXDATEI) return { ok: false, fehler: 'zu-gross' };
    var o;
    try { o = JSON.parse(text); } catch (e) { return { ok: false, fehler: 'json' }; }
    if (!istObjekt(o)) return { ok: false, fehler: 'kein-objekt' };
    var liste, extra = {};
    if (o.art === 'sammlung') {
      if (o.version !== 2 || !Array.isArray(o.dokumente) || o.dokumente.length > 2000) return { ok: false, fehler: 'sammlung' };
      if (VERBOTEN.some(function (k) { return eig(o, k); })) return { ok: false, fehler: 'verboten' };
      liste = o.dokumente;
      // estado de este navegador que viaja con la copia completa: consecutivos, lista de clientes y lo habitual
      if (eig(o, 'serien')) { var sv = serienPruefen(o.serien, true); if (!sv.ok) return { ok: false, fehler: 'serien' }; extra.serien = sv.serien; }
      if (eig(o, 'kunden')) { var kv = kundenPruefen(o.kunden, true); if (!kv.ok) return { ok: false, fehler: 'kunden' }; extra.kunden = kv.kunden; }
      if (eig(o, 'merken')) {
        if (!istObjekt(o.merken)) return { ok: false, fehler: 'merken' };
        var mk = {}, mks = Object.keys(o.merken);
        for (var q = 0; q < mks.length; q++) {
          var fm = mks[q];
          if (VERBOTEN.indexOf(fm) >= 0 || !eig(regs, fm) || !istObjekt(o.merken[fm])) return { ok: false, fehler: 'merken' };
          var mv = merkenPruefen(regs[fm], o.merken[fm], true, false);
          if (!mv.ok) return { ok: false, fehler: 'merken' };
          mk[fm] = mv.map;
        }
        extra.merken = mk;
      }
    } else liste = [o];
    var docs = [];
    for (var i = 0; i < liste.length; i++) {
      var d = liste[i];
      if (!istObjekt(d)) return { ok: false, fehler: 'kein-objekt', detail: String(i) };
      if (d.version === 1) {                           // exportación del prototipo
        var R1 = regs[d.formato === 'vorschlag' ? 'vorschlag' : d.formato];
        if (!R1) return { ok: false, fehler: 'formato', detail: String(i) };
        var mg = migrierenV1(R1, d, {});
        if (!mg.ok) return { ok: false, fehler: mg.fehler, detail: String(i) };
        d = mg.doc; liste[i] = d;
      }
      var R = (typeof d.formato === 'string' && eig(regs, d.formato)) ? regs[d.formato] : null;
      if (!R) return { ok: false, fehler: 'formato', detail: String(i) };
      var v = validieren(R, d);
      if (!v.ok) return { ok: false, fehler: v.fehler, detail: (liste.length > 1 ? i + ': ' : '') + (v.detail || '') };
      docs.push(v.doc);
    }
    return { ok: true, docs: docs, sammlung: o.art === 'sammlung', serien: extra.serien, kunden: extra.kunden, merken: extra.merken };
  }

  /* ---------- migración del borrador v1 (prototipo) ---------- */
  // v1: {version:1, formato, actualizado, daten:{ montos y porcentajes como número, pos = arreglo de 4 }}
  // ctx: {id, jetzt}. -> {ok:true, doc, hinweise:[]} | {ok:false, fehler}
  function migrierenV1(R, v1, ctx) {
    ctx = ctx || {};
    if (!istObjekt(v1) || v1.version !== 1 || v1.formato !== R.formato || !istObjekt(v1.daten)) return { ok: false, fehler: 'v1' };
    var hinweise = [], S = leer(R), d = v1.daten;
    R.slots.forEach(function (s) {
      if (s.typ === 'c') return;
      if (s.typ === 'pos') {
        var p = Array.isArray(d.pos) ? d.pos[s.nr - 1] : null;
        if (!istObjekt(p)) return;
        S[s.id + '.leistung'] = anzeigeAusWert('t', typeof p.leistung === 'string' ? p.leistung : '');
        var q = N.thousandths(p.menge);
        if (p.menge !== null && p.menge !== undefined && p.menge !== '') {
          if (q !== null && q >= 0 && q % 1000 === 0) S[s.id + '.menge'] = String(q / 1000);
          else hinweise.push('menge:' + s.id);
        }
        S[s.id + '.preis'] = anzeigeAusWert('m', p.preis);
        return;
      }
      if (!eig(d, s.id)) return;
      var v = d[s.id];
      if (s.typ === 'i' && typeof v === 'string' && v && !RE_BILD.test(v)) { hinweise.push('bild:' + s.id); return; }
      S[s.id] = anzeigeAusWert(s.typ, s.typ === 'm' && typeof v === 'number' ? v : v);
    });
    var jetzt = ctx.jetzt || new Date().toISOString();
    var akt = (typeof v1.actualizado === 'string' && RE_ZEIT.test(v1.actualizado)) ? v1.actualizado : jetzt;
    var doc = dokument(R, ctx.id || neuId(), S, akt, akt);
    return { ok: true, doc: doc, hinweise: hinweise };
  }

  /* ---------- Rechnung aus Offerte ---------- */
  // El monto de una Anzahlung o Restzahlung sale del TOTAL de la Offerte (que ya trae la MWST). Con la variante «netto» la línea lleva
  // el neto que, sumado a la MWST de la propia Rechnung, da ese monto: así Anzahlung + Restzahlung = Total de la Offerte y la MWST se cobra una vez.
  function bruttoVon(p, h) { return p + (h === null ? 0 : N.mulDiv(p, h, 10000)); }          // lo que da una línea de precio p en la Rechnung
  // M10: el neto p tal que p + MWST(p) = x; si x no es alcanzable al Rappen (con 8.1 % cae en ~7 % de los montos: el bruto salta de x - 1 a x + 1, un empate), el neto de abajo,
  // el que queda en x - 1. Nunca se factura de más. Es el respaldo de nettoAbgeleitet.
  function nettoUnten(x, h) {
    if (h === null || h === 0) return { p: x, exakt: true };
    var p0 = N.mulDiv(x, 10000, 10000 + h), best = null;
    for (var d = -3; d <= 3; d++) {
      var p = p0 + d, b = bruttoVon(p, h);
      if (b === x) return { p: p, exakt: true };
      if (b < x && (best === null || p > best)) best = p;
    }
    return { p: best, exakt: false };
  }
  // M10: la factura cobra exactamente `x` (el monto de la Offerte). Neto = ROUND(x ÷ (1 + tasa), 2) y MWST = x - neto. La Rechnung calcula MWST = ROUND(neto × tasa): casi siempre da lo mismo; cuando difiere
  // (1 Rappen, ~7 % de los montos con 8.1 %) se guarda en `fix` («neto|tasa|MWST», clave interna steuer_fix) y la Rechnung usa esa MWST mientras el neto y la tasa sigan siendo esos.
  // Si por alguna razón la diferencia pasara de 1 Rappen no se deriva nada: queda el neto de abajo (nettoUnten) y nunca se factura de más.
  function nettoAbgeleitet(x, h) {
    if (h === null || h === 0) return { p: x, fix: '', exakt: true };
    var u;
    if (x < 0) { u = nettoUnten(x, h); return { p: u.p, fix: '', exakt: u.exakt }; }
    var p = N.mulDiv(x, 10000, 10000 + h), st = x - p, norm = N.mulDiv(p, h, 10000);
    if (st === norm) return { p: p, fix: '', exakt: true };
    if (Math.abs(st - norm) === 1) return { p: p, fix: p + '|' + h + '|' + st, exakt: true };
    u = nettoUnten(x, h); return { p: u.p, fix: '', exakt: u.exakt };
  }
  // M13: en una cuenta que nació de una Oferta (quelle) con una sola posición de cantidad 1, cambiar «No soy responsable de IVA» no cambia lo que se cobra: el total queda igual.
  // «Sí» → la posición lleva el total de antes (neto = total, sin impuesto). «No» → el total de antes se separa en neto e impuesto con la fórmula de M11 (nettoAbgeleitet y, si hace falta, steuer_fix).
  // vorher = total en centavos ANTES del cambio (null si no había). Devuelve true si tocó la posición. Una cuenta hecha a mano (sin quelle) o con más posiciones no se toca.
  function ohneSteuerUmschalten(R, S, vorher) {
    if (!R.ohneSteuer || !S.quelle || vorher === null || vorher === undefined || S['pos1.menge'] !== '1') return false;
    for (var i = 2; i <= (R.maxPos || 0); i++) if (S['pos' + i + '.leistung'] || S['pos' + i + '.menge'] || S['pos' + i + '.preis']) return false;
    if (S[R.ohneSteuer.flag] === R.ohneSteuer.wert) { S['pos1.preis'] = N.fmt(vorher); if (eig(S, 'steuer_fix')) S.steuer_fix = ''; return true; }
    var h = String(S.steuer_satz || '').trim() !== '' ? N.hundredths(S.steuer_satz) : null;
    var u = nettoAbgeleitet(vorher, h); S['pos1.preis'] = N.fmt(u.p); if (eig(S, 'steuer_fix')) S.steuer_fix = u.fix || ''; return true;
  }
  // Anzahlung a y Rest (t - a) como dos Rechnungen netto. M8 + M10: cada factura sale de su monto del Total de la Offerte, neto = ROUND(monto ÷ (1 + tasa), 2) o el vecino que da el monto exacto (nettoUnten);
  // si el monto no es alcanzable al Rappen (la factura calcula MWST = ROUND(neto × tasa), no hay otro neto), se factura el de abajo y nunca de más. Entonces exakt = false y la suma queda a 1 o 2 Rappen
  // por debajo del Total. M11: igual en la cuenta de cobro en español (el anticipo y el saldo usan la misma fórmula, así que las sumas de neto y de IVA de los dos documentos cuadran).
  function zahlungsPaar(t, a, h) {
    if (h === null || h === 0) return { p1: a, p2: t - a, exakt: true };
    var u1 = nettoAbgeleitet(a, h), u2 = nettoAbgeleitet(t - a, h);
    return { p1: u1.p, p2: u2.p, f1: u1.fix, f2: u2.fix, exakt: u1.exakt && u2.exakt };     // M10: cada factura cobra su monto exacto
  }
  // «CHF 2’010.66 (50 %)» · «2010.66 CHF» · «2’010.66 bis 10.12.2026» -> Rappen; «50 % bei Bestellung» o «bei Übergabe» -> null (no es un monto)
  function betragAusText(text) {
    var m = /^\s*(?:CHF\s*)?(\d[\d’'.,\u202F\u00A0]*\d|\d)(?!\s*%)(?:\s*CHF)?(?=$|[\s(,;])/i.exec(String(text || ''));
    if (!m) return null;
    var a = N.analysieren(m[1], 'm');
    return a.status === 'ok' ? a.wert : null;
  }
  // Lo que cada Rechnung de una Offerte debe llevar. betrag: 'netto' | 'brutto'.
  // -> {t, z, steuer_satz, anzahlung:{preis}|null, rest:{preis}|null, gesamt:{preis}|null, exakt, hinweisBrutto}  (preis en Rappen de la línea 1)
  function rechnungsPlan(RO, SO, betrag) {
    betrag = betrag || RECHNUNG_BETRAG;
    var calc = RO.rechnen(N, SO), t = calc.total ? N.cents(calc.total) : null, z = calc.zwischensumme ? N.cents(calc.zwischensumme) : null;
    var h = SO.mwst_satz !== undefined && String(SO.mwst_satz).trim() !== '' ? N.hundredths(SO.mwst_satz) : null;
    var teile = zahlungsTeile(RO, SO, calc);
    var a = betragAusText(SO.anzahlung);                                  // lo escrito a mano gana…
    if (a === null && teile) a = teile.a;                                  // …y si no, el porcentaje
    var rest = (a !== null && t !== null) ? t - a : betragAusText(SO.restbetrag);
    if (a === null && rest !== null && t !== null) a = t - rest;
    var netto = nettoAbgeleitet;                                                    // M10 · M11: cada factura cobra exactamente su monto, en todos los idiomas
    var out = { t: t, z: z, anzahlung: null, rest: null, gesamt: null, exakt: true, hinweisBrutto: betrag === 'brutto' && h !== null };
    if (betrag === 'brutto') {
      out.steuer_satz = '';
      if (a !== null) out.anzahlung = { preis: a };
      if (rest !== null) out.rest = { preis: rest };
      if (t !== null) out.gesamt = { preis: t };
      return out;
    }
    out.steuer_satz = SO.mwst_satz === undefined ? '' : String(SO.mwst_satz);
    if (t !== null && a !== null && rest !== null) {
      var par = zahlungsPaar(t, a, h);
      out.anzahlung = { preis: par.p1, fix: par.f1 || '' }; out.rest = { preis: par.p2, fix: par.f2 || '' }; out.exakt = par.exakt;
    } else if (a !== null) { var na = netto(a, h); out.anzahlung = { preis: na.p, fix: na.fix }; }
    else if (rest !== null) { var nr = netto(rest, h); out.rest = { preis: nr.p, fix: nr.fix }; }
    if (z !== null) out.gesamt = { preis: z };                              // la Offerte calcula su Total como neto + MWST: el neto es el neto
    else if (t !== null) { var ng = netto(t, h); out.gesamt = { preis: ng.p, fix: ng.fix }; }
    return out;
  }
  // Offerte-S -> Rechnung-S. art: 'anzahlung' | 'rest' | 'gesamt'.
  // ctx: {RO (registro de la Offerte), betrag, heute, nummern, serien, merken, kunden, quelle (id de la Offerte), hinweisBrutto (texto con {satz})}
  function rechnungAusOfferte(RR, SO, art, ctx) {
    ctx = ctx || {};
    var S = startwerte(RR, ctx);
    S.kunde_name = SO.fuer || '';
    var k = kundeFinden(ctx.kunden, S.kunde_name);
    if (k) kundeFuellen(RR, S, k);
    S.charge = SO.p08_fertigung || '';
    var W = RR.worte || { anzahlung: 'Anfangsbetrag', rest: 'Restbetrag', gesamt: 'Gesamtzahlung' };
    S.zahlung = art === 'rest' ? W.rest : (art === 'gesamt' ? W.gesamt : W.anzahlung);
    S['pos1.leistung'] = SO.p01_name || '';
    S['pos1.menge'] = '1';
    S.design_datum = N.isoOk(SO.annahme_datum) ? SO.annahme_datum : '';       // la aceptación de la Offerte incluye el Entwurf
    if (RR.manuellSlot && eig(S, 'quelle')) S.quelle = ctx.quelle && RE_ID.test(ctx.quelle) ? ctx.quelle : '';
    if (ctx.RO) {
      var plan = rechnungsPlan(ctx.RO, SO, ctx.betrag), p = plan[art === 'rest' ? 'rest' : (art === 'gesamt' ? 'gesamt' : 'anzahlung')];
      S.steuer_satz = plan.steuer_satz;
      if (p) S['pos1.preis'] = N.fmt(p.preis);
      if (eig(S, 'steuer_fix')) S.steuer_fix = p && p.fix ? p.fix : '';                                  // M10 · M11
      if (plan.hinweisBrutto && ctx.hinweisBrutto) {
        var zusatz = ctx.hinweisBrutto.replace('{satz}', N.pctAnz(N.fmtPct(SO.mwst_satz)));
        S.hinweis = S.hinweis ? S.hinweis + '\n' + zusatz : zusatz;
      }
    } else S.steuer_satz = SO.mwst_satz || '';
    abgleichen(RR, S, { laden: true });
    if (MODUL_UNVERAENDERT.indexOf(RR.lang) < 0 && slotPorId(RR, 'total_worten') && typeof RR.rechnen === 'function') {      // nace con el total en letras, en el idioma del documento
      var vorher = N.SPRACHE; N.setSprache(RR.lang); S.total_worten = wortenFuer(RR, S); N.setSprache(vorher);
    }
    return S;
  }

  /* ---------- duplicar ---------- */
  // Copia de un documento: número nuevo de la serie, fechas de hoy (lo automático se recalcula) y la aceptación (annahme_*) vacía.
  // ctx: {id, jetzt, heute, nummern, serien}. -> documento nuevo (el contador se consume afuera, con el número que trae)
  function duplizieren(R, doc, ctx) {
    ctx = ctx || {};
    var heute = ctx.heute || N.heute(), jetzt = ctx.jetzt || new Date().toISOString();
    var S = anwenden(R, doc.daten, leer(R)), alt = R.nummerSlot ? String(S[R.nummerSlot] || '') : '';
    R.slots.forEach(function (s) {
      if (s.default === '@heute' && s.typ === 'd') S[s.id] = heute;
      if (s.kopieLeer) S[s.id] = '';
      if (alt && s.regel && s.regel.gleichWie === R.nummerSlot && S[s.id] === alt) S[s.id] = '';
    });
    (R.ableitungen || []).forEach(function (a) { if (a.art === 'datumPlus' || a.art === 'datumFrist') setManuell(R, S, a.id, false); });
    if (R.serie) {
      setManuell(R, S, R.nummerSlot, false);
      S[R.nummerSlot] = serieNaechste(R, ctx.serien, ctx.nummern, jahrVon(S[R.serie.datumSlot], heute));
    }
    abgleichen(R, S, { laden: true });
    return dokument(R, ctx.id || neuId(), S, jetzt, jetzt);
  }

  /* ---------- avisos blandos ---------- */
  // -> [{slot, code, art:'pflicht'|'hinweis'}]; ctx: {rechnen: calc, nummern: [números de otros documentos del mismo formato]}
  function warnungen(R, S, calc, ctx) {
    ctx = ctx || {}; calc = calc || {};
    var w = [];
    (R.pflicht || []).forEach(function (id) {
      var s = slotPorId(R, id), leer_ = s && s.typ === 'c' ? !(calc[id] || '') : !String(S[id] || '').trim();
      if (leer_) w.push({ slot: id, code: 'fehlt', art: 'pflicht' });
    });
    R.slots.forEach(function (s) {
      var r = s.regel || {}, v = S[s.id];
      if (r.nichtVor && N.isoOk(v) && N.isoOk(S[r.nichtVor]) && v < S[r.nichtVor]) w.push({ slot: s.id, code: 'datumVor', art: 'hinweis', bezug: r.nichtVor });
      if (r.email && String(v || '').trim() && !N.emailForm(v)) w.push({ slot: s.id, code: 'email', art: 'hinweis' });
      if (r.iban) { var ib = N.ibanPruefen(v); if (ib.iban && !ib.gueltig) w.push({ slot: s.id, code: 'iban', art: 'hinweis' }); }
      if (r.waehrung && String(v || '').trim() && !/^[A-Za-z]{3}$/.test(String(v).trim())) w.push({ slot: s.id, code: 'waehrung', art: 'hinweis' });
      if (r.handle && String(v || '').trim() && !/^@?[A-Za-z0-9._]{1,30}$/.test(String(v).trim())) w.push({ slot: s.id, code: 'handle', art: 'hinweis' });
      if (s.typ === 'p' && !s.intern && v !== '' && v !== undefined) {
        var h = N.hundredths(v);
        if (h !== null && (h < (r.min === undefined ? 0 : r.min * 100) || h > (r.max === undefined ? 100 : r.max) * 100)) w.push({ slot: s.id, code: 'bereich', art: 'hinweis' });
      }
    });
    // tarjeta de maestro totalmente vacía (aviso blando, no bloquea)
    if (R.karte && R.karte.length && R.karte.every(function (id) { return !String(S[id] || '').trim(); })) w.push({ slot: R.karte[0], code: 'meisterLeer', art: 'hinweis' });
    // H10: montos negativos (se aceptan, pero se avisa)
    felder(R).forEach(function (f) {
      if (f.typ === 'm' && /^-/.test(String(S[f.key] || '').trim()) && N.cents(S[f.key])) w.push({ slot: f.slot, code: 'negativ', art: 'hinweis' });
    });
    // H8: una cuenta que no cabe con exactitud no se imprime
    if (calc.gross) w.push({ slot: 'total', code: 'zuGross', art: 'fehler' });
    if (R.nummerSlot && ctx.nummern && String(S[R.nummerSlot] || '').trim() && ctx.nummern.indexOf(String(S[R.nummerSlot]).trim()) >= 0) w.push({ slot: R.nummerSlot, code: 'nummerDoppelt', art: 'hinweis' });
    // el año del número de la serie es el de la fecha de emisión
    if (R.serie) {
      var zn = serieZahl(R, S[R.nummerSlot]);
      if (zn && N.isoOk(S[R.serie.datumSlot]) && zn.jahr !== +S[R.serie.datumSlot].slice(0, 4)) w.push({ slot: R.nummerSlot, code: 'nummerJahr', art: 'hinweis' });
    }
    // Anzahlung y Restbetrag escritos a mano que no suman el Total
    if (R.zahlung) {
      var za = betragAusText(S[R.zahlung.anzahlung]), zr = betragAusText(S[R.zahlung.rest]), zt = calc[R.zahlung.total] ? N.cents(calc[R.zahlung.total]) : null;
      if (za !== null && zr !== null && zt !== null && za + zr !== zt) w.push({ slot: R.zahlung.anzahlung, code: 'zahlungSumme', art: 'hinweis' });
    }
    return w;
  }

  // «Offerte 0042 – Name»; wort = el nombre del documento (texte)
  function titel(R, S, wort) {
    var t = wort;
    (R.titelSlots || []).forEach(function (id, i) {
      var v = String(S[id] || '').trim();
      if (v) t += (i === 0 ? ' ' : ' – ') + v;
    });
    return t;
  }
  function dateiname(R, S, wort) { return titel(R, S, wort).replace(/[\\\/:*?"<>|]+/g, '-'); }

  var Daten = {
    MAXTEXT: MAXTEXT, MAXBILD: MAXBILD, MAXDOC: MAXDOC, MAXDATEI: MAXDATEI, RE_BILD: RE_BILD,
    SPRACHEN: SPRACHEN, fuerSprache: fuerSprache, ausSprache: ausSprache, sprachWechsel: sprachWechsel, kreuztEmisor: kreuztEmisor, satzVon: satzVon, wortenFuer: wortenFuer, tauschText: tauschText,
    felder: felder, ids: ids, calcIds: calcIds, slotPorId: slotPorId, leer: leer, startwerte: startwerte, fristTage: fristTage, naechsteNummer: naechsteNummer,
    serialisieren: serialisieren, anwenden: anwenden, posAnzahl: posAnzahl, ohneSteuerUmschalten: ohneSteuerUmschalten, wertAusAnzeige: wertAusAnzeige, anzeigeAusWert: anzeigeAusWert,
    neuId: neuId, dokument: dokument, validieren: validieren, pruefeDatei: pruefeDatei, migrierenV1: migrierenV1,
    rechnungAusOfferte: rechnungAusOfferte, rechnungsPlan: rechnungsPlan, betragAusText: betragAusText, duplizieren: duplizieren,
    warnungen: warnungen, titel: titel, dateiname: dateiname,
    RECHNUNG_BETRAG: RECHNUNG_BETRAG, MAXKUNDEN: MAXKUNDEN, MAXSERIE: MAXSERIE,
    jahrVon: jahrVon, serieZahl: serieZahl, serieFormat: serieFormat, serieNaechste: serieNaechste, serieVerbrauchen: serieVerbrauchen, serienZusammen: serienZusammen, serienPruefen: serienPruefen,
    manuellListe: manuellListe, istManuell: istManuell, setManuell: setManuell, abgleichen: abgleichen, bearbeitet: bearbeitet, laden: laden, zahlungsTeile: zahlungsTeile,
    merkenSlots: merkenSlots, veraltet: veraltet, emisorVon: emisorVon, emisorClase: emisorClase, merkenKey: merkenKey, merkenLoeschenIn: merkenLoeschenIn, merkenSammeln: merkenSammeln, merkenPruefen: merkenPruefen, merkenLesen: merkenLesen, merkenAnwenden: merkenAnwenden,
    kundeSchluessel: kundeSchluessel, kundenPruefen: kundenPruefen, kundeFinden: kundeFinden, kundenEintragen: kundenEintragen, kundenZusammen: kundenZusammen, kundeAusDokument: kundeAusDokument, kundeFuellen: kundeFuellen, schritteFuer: schritteFuer
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Daten; else root.Daten = Daten;
})(typeof window !== 'undefined' ? window : globalThis);
