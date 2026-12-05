/* nucleo.js · funciones puras de los documentos de Miselia (sin DOM, sin red, con pruebas en node --test).
   Números en Rappen (enteros), fechas, cantidad en palabras, IBAN, e-mail. Dos idiomas de presentación: de-CH (por defecto) y es-CO
   (setSprache). Los datos guardados no dependen del idioma: fechas ISO y montos «1234.50»; solo cambia cómo se muestran y se escriben.
   Un solo archivo para navegador y para node: en el navegador queda en window.Nucleo. */
(function (root) {
  'use strict';

  /* ---------------------------------------------------------------
     Constantes
     --------------------------------------------------------------- */
  var APOS = '’';                 // apóstrofo tipográfico de miles: 1’234.50
  var MAXMENGE = 6;                    // cantidad: hasta 6 cifras (999 999); con el precio máximo la línea sigue siendo exacta
  var MAXENT = 9;                      // hasta 9 cifras enteras: las cuentas caben en un double y en BigInt sobra
  // Formato en que se muestran y se escriben las fechas. 'TT.MM.JJJJ' (de-CH) o 'ISO' (JJJJ-MM-TT).
  // Para cambiar el formato de pantalla basta esta constante; internamente siempre se guarda ISO (AAAA-MM-DD).
  var FORMATO_FECHA = 'TT.MM.JJJJ';
  // Presentación por idioma. de: 1’234.50 y TT.MM.JJJJ · es: 1.234,50 y AAAA-MM-DD (el texto guía del PDF aprobado en español imprime AAAA-MM-DD)
  var SPRACHEN = {
    de: { mil: APOS, dez: '.', datum: 'TT.MM.JJJJ' },
    es: { mil: '.', dez: ',', datum: 'ISO' }
  };
  var SPRACHE = 'de';
  function setSprache(l) {
    if (!Object.prototype.hasOwnProperty.call(SPRACHEN, l)) return false;
    SPRACHE = l; FORMATO_FECHA = SPRACHEN[l].datum; Nucleo.FORMATO_FECHA = FORMATO_FECHA; Nucleo.SPRACHE = l;
    return true;
  }

  /* ---------------------------------------------------------------
     Números
     --------------------------------------------------------------- */
  // Descompone un texto en {neg, ip, fp, mehrdeutig, alt} o {fehler}.
  // Acepta 1'234.50 · 1’234.50 · 1 234.50 · 1234,50 · 1.234,50 · 1,234.50.
  // Ambiguo: un único separador (. o ,) seguido de exactamente 3 dígitos y 1 a 3 dígitos delante (2.500, 1,234, 12.345).
  // Una parte entera «0» (0.500) no es ambigua: 0’500 no existe, es decimal.
  function zerlegen(s, opts) {
    opts = opts || {};
    if (s === null || s === undefined) return { fehler: 'leer' };
    if (typeof s === 'number') {
      if (!isFinite(s) || Math.abs(s) >= 1e9) return { fehler: 'gross' };
      s = s.toFixed(6);
    }
    s = String(s).replace(/[\s  '’‘ʼ´`]/g, '');
    if (s === '') return { fehler: 'leer' };
    var neg = false;
    if (s.charAt(0) === '-' || s.charAt(0) === '−') { neg = true; s = s.slice(1); }
    else if (s.charAt(0) === '+') s = s.slice(1);
    if (s === '') return { fehler: 'zeichen' };
    if (!/^[\d.,]+$/.test(s)) return { fehler: 'zeichen' };
    if (!/\d/.test(s)) return { fehler: 'zeichen' };
    var nP = (s.match(/\./g) || []).length, nC = (s.match(/,/g) || []).length;
    var ip, fp = '', mehr = false, alt = null;
    function gruppenOk(teile) {          // 1 a 3 dígitos, luego grupos de exactamente 3
      if (!/^\d{1,3}$/.test(teile[0])) return false;
      for (var i = 1; i < teile.length; i++) if (!/^\d{3}$/.test(teile[i])) return false;
      return true;
    }
    if (nP && nC) {
      var lp = s.lastIndexOf('.'), lc = s.lastIndexOf(','), dec = Math.max(lp, lc), decCh = s.charAt(dec), milCh = decCh === '.' ? ',' : '.';
      var entero = s.slice(0, dec), frac = s.slice(dec + 1);
      if (entero.indexOf(decCh) >= 0 || frac.indexOf(milCh) >= 0 || frac.indexOf(decCh) >= 0) return { fehler: 'format' };
      if (!gruppenOk(entero.split(milCh))) return { fehler: 'format' };
      ip = entero.split(milCh).join(''); fp = frac;
    } else if (nP || nC) {
      var sep = nP ? '.' : ',', n = nP || nC, teile = s.split(sep);
      if (n === 1) {
        ip = teile[0]; fp = teile[1];
        if (ip === '') ip = '0';
        if (opts.mehrdeutig !== false && /^\d{3}$/.test(fp) && /^\d{1,3}$/.test(ip) && ip.replace(/^0+/, '') !== '') {
          mehr = true; alt = { ip: ip + fp, fp: '' };      // lectura A: miles; la lectura B (decimal) queda en ip/fp
        }
      } else {                                              // varios iguales: solo pueden ser miles
        if (!gruppenOk(teile)) return { fehler: 'format' };
        ip = teile.join(''); fp = '';
      }
    } else { ip = s; }
    if (!/^\d+$/.test(ip) || (fp !== '' && !/^\d+$/.test(fp))) return { fehler: 'format' };
    ip = ip.replace(/^0+(?=\d)/, '');
    if (ip.length > MAXENT) return { fehler: 'gross' };
    if (alt && alt.ip.length > MAXENT) alt = null, mehr = false;
    return { neg: neg, ip: ip, fp: fp, mehrdeutig: mehr, alt: alt };
  }

  // {ip, fp} -> entero escalado a 10^d con redondeo comercial (mitad hacia arriba, en valor absoluto)
  function skalieren(z, d) {
    var f = (z.fp + '000000000').slice(0, d);
    var v = Number(z.ip) * Math.pow(10, d) + (f ? Number(f) : 0);
    if (z.fp.length > d && z.fp.charAt(d) >= '5') v += 1;
    return (z.neg && v !== 0) ? -v : v;
  }

  // texto -> entero escalado, tolerante: lo ambiguo se lee como decimal (solo para datos ya normalizados o cuentas)
  function entero(s, d) {
    var z = zerlegen(s, { mehrdeutig: false });
    if (z.fehler) return null;
    return skalieren(z, d);
  }
  function cents(s) { return entero(s, 2); }          // CHF -> Rappen
  function hundredths(s) { return entero(s, 2); }     // 8.1 % -> 810
  function thousandths(s) { return entero(s, 3); }

  function miles(i, mil) { return String(i).replace(/\B(?=(\d{3})+(?!\d))/g, mil); }
  function fmt(c) {                                   // Rappen -> 1’234.50 (de) · 1.234,50 (es)
    if (c === null || c === undefined || typeof c !== 'number' || isNaN(c)) return '';
    var neg = c < 0; c = Math.abs(c);
    var i = Math.floor(c / 100), d = c % 100, L = SPRACHEN[SPRACHE];
    return (neg ? '-' : '') + miles(i, L.mil) + L.dez + (d < 10 ? '0' : '') + d;
  }
  function fmtPlano(c) {                              // Rappen -> 1234.50 (texto normalizado de los datos guardados; no depende del idioma)
    if (c === null || c === undefined || typeof c !== 'number' || isNaN(c)) return '';
    var neg = c < 0; c = Math.abs(c);
    var i = Math.floor(c / 100), d = c % 100;
    return (neg ? '-' : '') + i + '.' + (d < 10 ? '0' : '') + d;
  }
  function pctAnz(plano) {                            // «8.1» (dato) -> lo que se muestra: 8.1 (de) · 8,1 (es)
    return String(plano === null || plano === undefined ? '' : plano).replace('.', SPRACHEN[SPRACHE].dez);
  }
  function fmtPct(s) {                                // 8,10 -> 8.1 ; 19 -> 19
    var h = hundredths(s);
    if (h === null) return '';
    var neg = h < 0; h = Math.abs(h);
    var i = Math.floor(h / 100), d = h % 100, out = String(i);
    if (d) out += '.' + (d < 10 ? '0' + d : String(d)).replace(/0$/, '');
    return (neg ? '-' : '') + out;
  }
  // round(a * b / den), mitad hacia arriba en valor absoluto, con BigInt para no perder precisión
  function mulDiv(a, b, den) {
    var p = BigInt(a) * BigInt(b), d = BigInt(den), neg = p < 0n;
    if (neg) p = -p;
    var q = (p * 2n + d) / (2n * d);
    return Number(neg ? -q : q);
  }

  // Valida lo que escribió el usuario en un campo numérico.
  //  art 'm' monto CHF · 'p' porcentaje · 'n' cantidad entera >= 0
  // -> {status:'leer'|'ok'|'mehrdeutig'|'fehler', wert (Rappen | centésimas | entero), anzeige, optionen, code}
  function analysieren(text, art) {
    art = art || 'm';
    var t = (text === null || text === undefined) ? '' : String(text);
    if (t.trim() === '') return { status: 'leer' };
    if (art === 'n') {
      var q = t.replace(/[\s  '’‘ʼ´`]/g, '');
      if (/^\d+$/.test(q)) {
        var w = Number(q);
        if (String(w).length > MAXMENGE) return { status: 'fehler', code: 'grossMenge' };
        return { status: 'ok', wert: w, anzeige: String(w) };
      }
      if (/^-/.test(q)) return { status: 'fehler', code: 'negativ' };
      if (/[^\d.,]/.test(q)) return { status: 'fehler', code: 'zeichen' };
      return { status: 'fehler', code: 'ganzzahl' };
    }
    var z = zerlegen(t, { mehrdeutig: art === 'm' || art === 'p' });
    if (z.fehler) return { status: 'fehler', code: z.fehler === 'leer' ? 'zeichen' : z.fehler };
    if (art === 'p' && z.neg) return { status: 'fehler', code: 'negativ' };
    if (!z.mehrdeutig && z.fp.length > 2 && /[1-9]/.test(z.fp.slice(2))) return { status: 'fehler', code: 'dezimalen' };
    var main = { neg: z.neg, ip: z.ip, fp: z.fp.slice(0, 3) };      // lectura decimal de un ambiguo: 2.500 -> 2.50, 1.234 -> 1.23, 12.345 -> 12.35
    var v = skalieren(main, 2);
    function anz(x) { return art === 'p' ? pctAnz(fmtPct(fmtPlano(x))) : fmt(x); }
    if (z.mehrdeutig) {
      var a = skalieren({ neg: z.neg, ip: z.alt.ip, fp: '' }, 2);
      return { status: 'mehrdeutig', optionen: [{ wert: a, anzeige: anz(a) }, { wert: v, anzeige: anz(v) }] };
    }
    return { status: 'ok', wert: v, anzeige: anz(v) };
  }

  /* ---------------------------------------------------------------
     Fechas
     --------------------------------------------------------------- */
  function bissextil(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function tageImMonat(y, m) { return [31, bissextil(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function isoOk(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return false;
    var y = +m[1], mo = +m[2], d = +m[3];
    return y >= 1900 && y <= 2199 && mo >= 1 && mo <= 12 && d >= 1 && d <= tageImMonat(y, mo);
  }
  // Entrada tolerante: 4.12.26 · 04-12-2026 · 4/12/2026 · 04.12.2026 · 04122026 · 2026-12-04 -> {ok, iso} | {ok:false, code}
  // Año de dos cifras: no se adivina el siglo. Devuelve las dos lecturas para que la persona elija.
  function zweistellig(d, mo, yy) {
    var a = 2000 + yy, b = 1900 + yy;
    if (mo < 1 || mo > 12 || d < 1 || d > tageImMonat(a, mo)) return { ok: false, code: 'ungueltig' };
    var iso = function (y) { return y + '-' + p2(mo) + '-' + p2(d); };
    return { ok: false, code: 'jahr2', optionen: [iso(a), iso(b)].filter(isoOk) };
  }
  function parseDatum(text) {
    var t = (text === null || text === undefined) ? '' : String(text).trim();
    if (t === '') return { ok: false, code: 'leer' };
    var y, mo, d, m;
    if ((m = /^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})[.\-\/\s]+(\d{1,2})[.\-\/\s]+(\d{4}|\d{2})$/.exec(t))) { d = +m[1]; mo = +m[2]; if (m[3].length === 2) return zweistellig(d, mo, +m[3]); y = +m[3]; }
    else if ((m = /^(\d{2})(\d{2})(\d{4})$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = /^(\d{2})(\d{2})(\d{2})$/.exec(t))) { d = +m[1]; mo = +m[2]; return zweistellig(d, mo, +m[3]); }
    else return { ok: false, code: 'format' };
    if (y < 1900 || y > 2199 || mo < 1 || mo > 12 || d < 1 || d > tageImMonat(y, mo)) return { ok: false, code: 'ungueltig' };
    return { ok: true, iso: y + '-' + p2(mo) + '-' + p2(d) };
  }
  function formatDatum(iso, fmtName) {
    if (!isoOk(iso)) return '';
    return (fmtName || FORMATO_FECHA) === 'ISO' ? iso : iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(0, 4);
  }
  function datumPlatzhalter() { return FORMATO_FECHA === 'ISO' ? (SPRACHE === 'es' ? 'AAAA-MM-DD' : 'JJJJ-MM-TT') : 'TT.MM.JJJJ'; }
  function datumAusDate(dt) { return dt.getFullYear() + '-' + p2(dt.getMonth() + 1) + '-' + p2(dt.getDate()); }
  function heute(jetzt) { return datumAusDate(jetzt || new Date()); }                 // fecha local, no UTC
  function addTage(iso, n) {
    if (!isoOk(iso)) return '';
    var dt = new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n, 12);
    return datumAusDate(dt);
  }
  function tageZwischen(a, b) {                                                      // b - a en días
    if (!isoOk(a) || !isoOk(b)) return null;
    var da = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)), db = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
    return Math.round((db - da) / 86400000);
  }

  /* ---------------------------------------------------------------
     Cantidad en palabras (alemán suizo: «dreissig», «Franken», «Rappen»)
     --------------------------------------------------------------- */
  var EINER = ['', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  var ZEHNER = ['', '', 'zwanzig', 'dreissig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  function unter100(n) {
    if (n < 20) return EINER[n];
    var e = n % 10, z = Math.floor(n / 10);
    return (e ? EINER[e] + 'und' : '') + ZEHNER[z];
  }
  function unter1000(n) {
    var h = Math.floor(n / 100), r = n % 100;
    return (h ? EINER[h] + 'hundert' : '') + (r ? unter100(r) : '');
  }
  function zahlWort(n) {                  // 0 <= n < 10^9, en minúscula; «ein» (no «eins») porque va delante de un sustantivo
    if (n === 0) return 'null';
    var out = [], mio = Math.floor(n / 1000000), rest = n % 1000000;
    if (mio) out.push(mio === 1 ? 'eine Million' : unter1000(mio) + ' Millionen');
    if (rest) {
      var tau = Math.floor(rest / 1000), r = rest % 1000;
      out.push((tau ? unter1000(tau) + 'tausend' : '') + (r ? unter1000(r) : ''));
    }
    return out.join(' ');
  }
  var EINHEITEN = {
    CHF: { eins: 'Franken', mehr: 'Franken', klein1: 'Rappen', kleinN: 'Rappen' },
    EUR: { eins: 'Euro', mehr: 'Euro', klein1: 'Cent', kleinN: 'Cent' },
    USD: { eins: 'US-Dollar', mehr: 'US-Dollar', klein1: 'Cent', kleinN: 'Cent' }
  };
  // c = Rappen (entero, puede ser negativo). Devuelve '' si no es un número válido.
  function inWorten(c, waehrung) {
    if (SPRACHE === 'es') return inPalabras(c, waehrung);
    if (typeof c !== 'number' || !isFinite(c) || Math.abs(c) >= 1e11) return '';
    var code = String(waehrung || 'CHF').trim().toUpperCase() || 'CHF';
    var neg = c < 0; c = Math.abs(c);
    var fr = Math.floor(c / 100), rp = c % 100, u = EINHEITEN[code], s;
    if (u) {
      s = zahlWort(fr) + ' ' + (fr === 1 ? u.eins : u.mehr);
      if (rp) s += ' und ' + zahlWort(rp) + ' ' + (rp === 1 ? u.klein1 : u.kleinN);
    } else {
      s = zahlWort(fr) + ' ' + code + (rp ? ' und ' + p2(rp) + '/100' : '');
    }
    s = s.charAt(0).toUpperCase() + s.slice(1);
    return neg ? 'Minus ' + s.charAt(0).toLowerCase() + s.slice(1) : s;
  }

  /* ---------------------------------------------------------------
     Cantidad en palabras (español: «mil quinientos francos suizos con veinticinco céntimos»)
     --------------------------------------------------------------- */
  var ES_U = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
    'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  var ES_D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  var ES_C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
  function esUnter100(n) {
    if (n < 30) return ES_U[n];
    var e = n % 10, z = Math.floor(n / 10);
    return ES_D[z] + (e ? ' y ' + ES_U[e] : '');
  }
  function esUnter1000(n) {
    if (n === 100) return 'cien';
    var h = Math.floor(n / 100), r = n % 100;
    return (h ? ES_C[h] : '') + (h && r ? ' ' : '') + (r ? esUnter100(r) : '');
  }
  // delante de un sustantivo masculino «uno» pierde la o: un millón, veintiún mil, treinta y un francos
  function esApocope(t) { return t.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un'); }
  function esZahl(n, vorNomen) {                        // 0 <= n < 10^9
    if (n === 0) return 'cero';
    var out = [], mio = Math.floor(n / 1000000), rest = n % 1000000;
    if (mio) out.push(mio === 1 ? 'un millón' : esApocope(esUnter1000(mio)) + ' millones');
    if (rest) {
      var tau = Math.floor(rest / 1000), r = rest % 1000, t = '';
      if (tau) t = tau === 1 ? 'mil' : esApocope(esUnter1000(tau)) + ' mil';
      if (r) t += (t ? ' ' : '') + (vorNomen ? esApocope(esUnter1000(r)) : esUnter1000(r));
      out.push(t);
    }
    if (!rest && mio) out[out.length - 1] += ' de';
    return out.join(' ');
  }
  var ES_EINHEITEN = {
    CHF: { eins: 'franco suizo', mehr: 'francos suizos', klein1: 'céntimo', kleinN: 'céntimos' },
    EUR: { eins: 'euro', mehr: 'euros', klein1: 'céntimo', kleinN: 'céntimos' },
    USD: { eins: 'dólar estadounidense', mehr: 'dólares estadounidenses', klein1: 'centavo', kleinN: 'centavos' }
  };
  function inPalabras(c, waehrung) {
    if (typeof c !== 'number' || !isFinite(c) || Math.abs(c) >= 1e11) return '';
    var code = String(waehrung || 'CHF').trim().toUpperCase() || 'CHF';
    var neg = c < 0; c = Math.abs(c);
    var fr = Math.floor(c / 100), rp = c % 100, u = ES_EINHEITEN[code], s;
    if (u) {
      s = esZahl(fr, true) + ' ' + (fr === 1 ? u.eins : u.mehr);
      if (rp) s += ' con ' + esZahl(rp, true) + ' ' + (rp === 1 ? u.klein1 : u.kleinN);
    } else {
      s = esZahl(fr, true) + ' ' + code + (rp ? ' con ' + p2(rp) + '/100' : '');
    }
    return (neg ? 'Menos ' : '') + (neg ? s : s.charAt(0).toUpperCase() + s.slice(1));
  }

  /* ---------------------------------------------------------------
     IBAN y e-mail
     --------------------------------------------------------------- */
  function ibanNormal(s) { return String(s || '').replace(/[\s ]/g, '').toUpperCase(); }
  function ibanAnzeige(s) { return ibanNormal(s).replace(/(.{4})(?=.)/g, '$1 '); }
  var IBAN_LAENGE = { CH: 21, LI: 21, DE: 22, AT: 20, FR: 27, IT: 27, ES: 24, GB: 22, NL: 18, BE: 16, LU: 20 };
  function ibanMod97(s) {
    var r = s.slice(4) + s.slice(0, 4), rem = 0;
    for (var i = 0; i < r.length; i++) {
      var ch = r.charCodeAt(i), v = ch >= 65 && ch <= 90 ? String(ch - 55) : r.charAt(i);
      for (var j = 0; j < v.length; j++) rem = (rem * 10 + (v.charCodeAt(j) - 48)) % 97;
    }
    return rem;
  }
  // -> {iban:false} si no parece IBAN (p. ej. un número de cuenta), si no {iban:true, gueltig, grund}
  function ibanPruefen(text) {
    var s = ibanNormal(text);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]*$/.test(s)) return { iban: false };
    if (s.length < 15 || s.length > 34) return { iban: true, gueltig: false, grund: 'laenge' };
    var land = s.slice(0, 2);
    if (IBAN_LAENGE[land] && IBAN_LAENGE[land] !== s.length) return { iban: true, gueltig: false, grund: 'laenge' };
    return { iban: true, gueltig: ibanMod97(s) === 1, grund: 'pruefziffer' };
  }
  function emailForm(s) { return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(String(s || '').trim()); }

  var Nucleo;
  Nucleo = {
    APOS: APOS, MAXENT: MAXENT, FORMATO_FECHA: FORMATO_FECHA,
    zerlegen: zerlegen, entero: entero, cents: cents, hundredths: hundredths, thousandths: thousandths,
    SPRACHEN: SPRACHEN, SPRACHE: SPRACHE, setSprache: setSprache, pctAnz: pctAnz, datumPlatzhalter: datumPlatzhalter,
    fmt: fmt, fmtPlano: fmtPlano, fmtPct: fmtPct, mulDiv: mulDiv, analysieren: analysieren,
    MAXMENGE: MAXMENGE, isoOk: isoOk, datumAusDate: datumAusDate, parseDatum: parseDatum, formatDatum: formatDatum, heute: heute, addTage: addTage, tageZwischen: tageZwischen,
    inWorten: inWorten, ibanNormal: ibanNormal, ibanAnzeige: ibanAnzeige, ibanPruefen: ibanPruefen, emailForm: emailForm
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Nucleo; else root.Nucleo = Nucleo;
})(typeof window !== 'undefined' ? window : globalThis);
