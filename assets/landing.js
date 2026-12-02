(function () {
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('siteNav');
  var year = document.getElementById('year');
  var demoUrl = 'https://qr.mantraastudio.com/#lakeside-cafe-table-1';

  if (year) year.textContent = String(new Date().getFullYear());

  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    nav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  var canvas = document.getElementById('demoQr');
  if (!canvas) return;

  function fallback() {
    canvas.hidden = true;
    var note = document.createElement('p');
    note.className = 'qr-fallback';
    note.textContent = 'Open the demo menu';
    canvas.parentNode.insertBefore(note, canvas.nextSibling);
  }

  if (typeof QRCode === 'undefined') {
    fallback();
    return;
  }

  QRCode.toCanvas(canvas, demoUrl, {
    width: 164,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#101c18',
      light: '#fffdf8'
    }
  }, function (error) {
    if (error) fallback();
  });
})();
