/*
 * Inzagepagina ("Alleen inzien"), link #i={token}: de overeenkomst, "Zo werkt het" en de Algemene Partnervoorwaarden als
 * afbeeldingen per pagina (door de server gemaakt, met naam en e-mail als watermerk erin). Deze pagina zet er het tijdstip
 * van openen bij. Geen PDF, download, print of tekst om te selecteren. Een schermafdruk is technisch niet te voorkomen;
 * daarvoor is het watermerk.
 */
window.VBInzage = (function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var token = '';
  var info = null;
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
        klaar();
      };
      img.onerror = function () { mis(new Error(STORING)); };
      img.src = beeld;
    });
  }

  function laadPagina(nr) {
    var vak = $('iz-' + nr);
    return api('inzage_pagina', { nr: nr }).then(function (r) {
      if (!info) return;
      if (r.status !== 'open') { ongeldig(); return; }
      return teken(vak, r.beeld);
    }).catch(function () {
      if (info && vak) vak.innerHTML = '<p>Deze pagina kon niet worden geladen. Ververs het scherm om het opnieuw te proberen.</p>';
    });
  }

  function toon() {
    var html = '<div class="inzage-balk" role="note">Inzage — niet bestemd voor verspreiding</div>' +
      '<h1>Lees rustig mee</h1><p class="sub">Voor ' + esc(info.naam) + '. Deze link werkt tot ' + esc(info.verloopt_op) + '.</p>';
    info.titels.forEach(function (t) {
      html += '<section class="inzage-doc"><h2>' + esc(t[1]) + '</h2>' + info.paginas.map(function (doc, nr) {
        return doc !== t[0] ? '' : '<div class="inzage-pagina" id="iz-' + nr + '" role="img" aria-label="' + esc(t[1]) +
          ', pagina"><p>Pagina wordt geladen…</p></div>';
      }).join('') + '</section>';
    });
    $('inhoud').innerHTML = html;
    window.scrollTo(0, 0);
    // Drie tegelijk, op volgorde.
    var volgende = 0;
    (function rij() {
      if (!info || volgende >= info.paginas.length) return;
      laadPagina(volgende++).then(rij);
      if (volgende < 3) rij();
    })();
  }

  function start(t) {
    token = t;
    blokkeer();
    var keer = String(Date.now()) + Math.random().toString(36).slice(2);
    api('inzage_start', { keer: keer }).then(function (r) {
      if (r.status !== 'open') { ongeldig(); return; }
      info = r;
      toon();
    }).catch(function (e) { bericht('Even geduld', e.message); });
  }

  return { start: start };
})();
