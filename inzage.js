/*
 * Inzagepagina ("Alleen inzien"), link #i={token}: de overeenkomst, "Zo werkt het" en de Algemene Partnervoorwaarden als
 * afbeeldingen per pagina (door de server gemaakt, met naam en e-mail als watermerk erin). Deze pagina zet er het tijdstip
 * van openen bij (alleen een tekst erover, er wordt niets gewacht). Geen PDF, download, print of tekst om te selecteren. Een schermafdruk is technisch niet te voorkomen;
 * daarvoor is het watermerk.
 */
window.VBInzage = (function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var token = '';
  var info = null;
  var keer = ''; // één keer openen = één registratie
  var STORING = 'De server reageert even niet. Probeer het zo opnieuw.';

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function post(verzoek) {
    var afbreken = typeof AbortController === 'function' ? new AbortController() : null;
    var t = afbreken ? setTimeout(function () { afbreken.abort(); }, 30000) : null;
    return fetch(window.VB_CONFIG.api, {
      method: 'POST', credentials: 'omit', redirect: 'follow', signal: afbreken ? afbreken.signal : undefined,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(verzoek)
    }).then(function (r) { if (!r.ok) throw new Error(STORING); return r.json(); }).then(function (j) {
      clearTimeout(t);
      if (!j || j.status !== 'ok') throw new Error(STORING);
      return j.data;
    }, function () { clearTimeout(t); throw new Error(STORING); });
  }
  function api(actie, extra) { // beide aanroepen zijn veilig te herhalen
    var v = Object.assign({ actie: actie, token: token }, extra);
    return post(v).catch(function () { return post(v); });
  }

  function bericht(titel, tekst) {
    $('inhoud').innerHTML = '<div class="afronden"><h1>' + esc(titel) + '</h1><p>' + esc(tekst) + '</p></div>';
    window.scrollTo(0, 0);
  }
  function ongeldig() {
    info = null;
    bericht('Deze link is niet meer geldig', 'Wil je de stukken nog eens bekijken? Vraag Virtualbite om een nieuwe link.');
  }

  /** Alles wat bewaren, kopiëren of printen start, uit. */
  function blokkeer() {
    document.body.classList.add('inzage');
    ['contextmenu', 'selectstart', 'copy', 'cut', 'dragstart'].forEach(function (t) {
      document.addEventListener(t, function (e) { e.preventDefault(); }, true);
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'c', 'a', 'u'].indexOf(String(e.key).toLowerCase()) !== -1) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  /** Afbeelding op een canvas met het schuine watermerk: naam, e-mail en tijdstip van openen. */
  function teken(vak, beeld) {
    return new Promise(function (klaar, mis) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        var s = c.width / 595; // punten → pixels
        var tekst = info.naam + ' · ' + info.email + ' · geopend ' + info.geopend_op;
        ctx.font = 'bold ' + 15 * s + 'px Helvetica, Arial, sans-serif';
        ctx.fillStyle = 'rgba(90, 90, 90, .17)';
        var breed = ctx.measureText(tekst).width + 40 * s;
        ctx.translate(c.width / 2, c.height / 2);
        ctx.rotate(-35 * Math.PI / 180);
        for (var y = -3; y <= 3; y++) {
          for (var x = -2; x <= 1; x++) ctx.fillText(tekst, x * breed + (y % 2 ? breed / 2 : 0), y * 188 * s);
        }
        vak.textContent = '';
        vak.style.aspectRatio = c.width + ' / ' + c.height;
        vak.appendChild(c);
        if (window.performance && performance.mark) performance.mark(vak.id); // meten: wanneer stond deze pagina er
        klaar();
      };
      img.onerror = function () { mis(new Error(STORING)); };
      img.src = beeld;
    });
  }

  function toon() {
    var html = '<div class="inzage-balk" role="note">Inzage — niet bestemd voor verspreiding</div>' +
      '<h1>Lees rustig mee</h1><p class="sub">Voor ' + esc(info.naam) + '. Deze link werkt tot ' + esc(info.verloopt_op) + '.</p>';
    info.titels.forEach(function (t) {
      html += '<section class="inzage-doc"><h2>' + esc(t[1]) + '</h2>' + info.paginas.map(function (doc, nr) {
        return doc !== t[0] ? '' : '<div class="inzage-pagina" id="iz-' + nr + '" role="img" aria-label="' + esc(t[1]) + ', pagina"></div>';
      }).join('') + '</section>';
    });
    $('inhoud').innerHTML = html;
    window.scrollTo(0, 0);
  }

  function mislukt(nr) {
    var vak = $('iz-' + nr);
    if (info && vak) vak.innerHTML = '<p>Deze pagina kon niet worden geladen. Ververs het scherm om het opnieuw te proberen.</p>';
  }

  /** Zet de pagina's uit één antwoord op het scherm. */
  function plaats(nrs, belofte) {
    return belofte.then(function (r) {
      if (!info) return;
      if (r.status !== 'open') { ongeldig(); return; }
      return Promise.all(nrs.filter(function (nr) { return $('iz-' + nr); }).map(function (nr) {
        return r.beelden[nr] ? teken($('iz-' + nr), r.beelden[nr]).catch(function () { mislukt(nr); }) : mislukt(nr);
      }));
    }, function () { nrs.forEach(mislukt); });
  }

  /** De eerste die lukt telt: Google doet over hetzelfde verzoek soms 1 en soms 3 seconden. */
  function snelste(maak) {
    return new Promise(function (goed, mis) {
      var fouten = 0;
      var fout = function (e) { if (++fouten === 2) maak().then(goed, function () { mis(e); }); }; // allebei mis: nog één keer
      maak().then(goed, fout);
      maak().then(goed, fout);
    });
  }

  /**
   * Meteen bij het laden van dit script (in de <head>, vóór de rest van de pagina): het scherm met pagina 1 en, tegelijk,
   * pagina 2 en 3 (dat verzoek registreert ook het openen).
   */
  var eerste = null;
  var tweede = null;
  function haalOp() {
    var m = /[#&]i=([^&]+)/.exec(location.hash);
    if (!m) return;
    document.documentElement.classList.add('inzage-modus'); // geen laadscherm
    token = decodeURIComponent(m[1]);
    keer = String(Date.now()) + Math.random().toString(36).slice(2);
    eerste = snelste(function () { return post({ actie: 'inzage_start', token: token }); });
    tweede = api('inzage_paginas', { nrs: [1, 2], keer: keer });
    tweede.catch(function () { /* wordt in plaats() getoond */ });
  }

  function start() {
    blokkeer();
    if (!eerste) { ongeldig(); return; }
    eerste.then(function (r) {
      if (r.status !== 'open') { ongeldig(); return; }
      info = r;
      toon();
      return teken($('iz-0'), r.beeld).catch(function () { mislukt(0); }).then(function () {
        plaats([1, 2], tweede);
        // De rest terwijl de partner leest: per drie pagina's, twee verzoeken tegelijk, op volgorde.
        var groepen = [];
        for (var n = 3; n < info.paginas.length; n += 3) groepen.push([n, n + 1, n + 2].filter(function (x) { return x < info.paginas.length; }));
        var rij = function () {
          var nrs = info && groepen.shift();
          if (nrs) plaats(nrs, api('inzage_paginas', { nrs: nrs, keer: keer })).then(rij);
        };
        rij();
        rij();
      });
    }).catch(function (e) { bericht('Even geduld', e.message); });
  }

  haalOp();
  return { start: start };
})();
