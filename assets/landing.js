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

  var revealItems = document.querySelectorAll('.reveal');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (revealItems.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      revealItems.forEach(function (el) { el.classList.add('is-visible'); });
    } else {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -10% 0px', threshold: 0 });

      revealItems.forEach(function (el) { observer.observe(el); });
    }
  }

  window.__qrRevealReady = true;

  if (!reduceMotion) {
    var progress = document.querySelector('.scroll-progress span');
    var heroVisual = document.querySelector('.hero-visual');
    var ticking = false;

    var onScroll = function () {
      if (progress) {
        var max = document.documentElement.scrollHeight - window.innerHeight;
        progress.style.width = (max > 0 ? Math.min(1, window.scrollY / max) * 100 : 0) + '%';
      }
      if (heroVisual) {
        var rect = heroVisual.getBoundingClientRect();
        var centre = rect.top + rect.height / 2;
        var shift = (window.innerHeight / 2 - centre) * 0.05;
        heroVisual.style.transform = 'translateY(' + Math.max(-26, Math.min(26, shift)).toFixed(1) + 'px)';
      }
      ticking = false;
    };

    var requestTick = function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(onScroll);
    };

    window.addEventListener('scroll', requestTick, { passive: true });
    window.addEventListener('resize', requestTick);
    onScroll();
  }

  var video = document.querySelector('.phone-video');
  if (video) {
    if (reduceMotion) {
      video.removeAttribute('autoplay');
      video.pause();
    } else {
      var play = video.play();
      if (play && typeof play.catch === 'function') play.catch(function () {});
    }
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
